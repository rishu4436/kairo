import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { Pool, PoolClient } from 'pg'
import { amount, DECIMALS, DemoError, INITIAL_USDC, priceSpot, USDC_MINT } from './pricing.ts'
import type { DemoRequest, MarketData, QuoteRequest } from './pricing.ts'

export { DemoError, SOL_MINT, USDC_MINT } from './pricing.ts'
export type { DemoRequest, MarketData, QuoteRequest } from './pricing.ts'

export interface DemoCommand extends DemoRequest {
  idempotencyKey: string
}
export interface FillRequest extends DemoCommand {
  quoteId: string
  minOutputBaseUnits: string
}
interface AccountRow {
  id: string
  epoch: number
}
export interface DemoBalance {
  mint: string
  decimals: number
  amountBaseUnits: string
}
export interface DemoAccount extends AccountRow {
  mode: 'DEMO'
  balances: DemoBalance[]
}
export interface DemoQuote extends ReturnType<typeof priceSpot> {
  quoteId: string
  epoch: number
  mode: 'DEMO'
}
export interface DemoReceipt {
  receiptId: string
  type: 'SEED' | 'SPOT_FILL' | 'RESET'
  mode: 'DEMO'
  status: 'SIMULATED'
  epoch: number
  createdAt: string
  entries: { mint: string; deltaBaseUnits: string; balanceBaseUnits: string }[]
  quote?: DemoQuote
}

const sha256 = (text: string) => createHash('sha256').update(text).digest()
const uuidPattern = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i

async function transaction<T>(pool: Pool, operation: (db: PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const result = await operation(db)
    await db.query('COMMIT')
    return result
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  } finally {
    db.release()
  }
}

async function authorize(db: PoolClient, token: string): Promise<AccountRow> {
  if (typeof token !== 'string' || !/^demo_[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new DemoError(401, 'UNAUTHORIZED', 'A valid Demo guest session is required.')
  }
  // Serialize reads of epoch plus balances/history with fills, resets and revocations.
  const { rows } = await db.query<AccountRow>(
    'SELECT id, epoch FROM demo_accounts WHERE token_hash = $1 AND revoked_at IS NULL FOR UPDATE',
    [sha256(token)],
  )
  if (!rows[0]) throw new DemoError(401, 'UNAUTHORIZED', 'The Demo guest session is unavailable.')
  return rows[0]
}

function checkScope(request: DemoRequest) {
  if (request.mode !== 'DEMO') throw new DemoError(400, 'MODE_MISMATCH', 'The Demo ledger requires DEMO mode.')
  if (!Number.isSafeInteger(request.expectedEpoch) || request.expectedEpoch < 1) {
    throw new DemoError(400, 'INVALID_EPOCH', 'Use the current Demo account epoch.')
  }
}

function checkEpoch(owner: AccountRow, request: DemoRequest) {
  if (owner.epoch !== request.expectedEpoch) {
    throw new DemoError(409, 'STALE_EPOCH', 'The Demo account has been reset. Refresh before continuing.')
  }
}

function commandFingerprint(request: DemoCommand, fields: unknown[]) {
  checkScope(request)
  if (typeof request.idempotencyKey !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(request.idempotencyKey)) {
    throw new DemoError(400, 'INVALID_IDEMPOTENCY_KEY', 'A stable request key of 1–128 characters is required.')
  }
  return sha256(JSON.stringify([request.expectedEpoch, ...fields])).toString('hex')
}

async function replay(db: PoolClient, owner: AccountRow, key: string, fingerprint: string) {
  const result = await db.query<{ fingerprint: string; receipt: DemoReceipt }>(
    'SELECT fingerprint, receipt FROM demo_events WHERE account_id = $1 AND command_key = $2',
    [owner.id, key],
  )
  const prior = result.rows[0]
  if (prior && prior.fingerprint !== fingerprint) {
    throw new DemoError(409, 'IDEMPOTENCY_CONFLICT', 'This request key is already bound to another action.')
  }
  return prior?.receipt
}

async function snapshot(db: PoolClient, owner: AccountRow): Promise<DemoAccount> {
  const { rows } = await db.query<{ mint: string; amount: string }>(
    'SELECT mint, amount::text FROM demo_balances WHERE account_id = $1 AND epoch = $2 ORDER BY mint',
    [owner.id, owner.epoch],
  )
  return {
    ...owner, mode: 'DEMO',
    balances: rows.map(({ mint, amount }) => ({ mint, decimals: DECIMALS.get(mint)!, amountBaseUnits: amount })),
  }
}

async function event(
  db: PoolClient, owner: AccountRow, key: string, fingerprint: string,
  type: DemoReceipt['type'], entries: DemoReceipt['entries'], quote?: DemoQuote,
): Promise<DemoReceipt> {
  const id = randomUUID()
  const { rows } = await db.query<{ now: Date }>('SELECT clock_timestamp() AS now')
  const receipt: DemoReceipt = {
    receiptId: 'demo_' + id, mode: 'DEMO', status: 'SIMULATED', type,
    epoch: owner.epoch, createdAt: rows[0]!.now.toISOString(), entries, ...(quote ? { quote } : {}),
  }
  await db.query(
    'INSERT INTO demo_events(id, account_id, epoch, command_key, fingerprint, quote_id, receipt) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [id, owner.id, owner.epoch, key, fingerprint, quote?.quoteId ?? null, receipt],
  )
  for (const entry of entries) {
    await db.query('INSERT INTO demo_entries(event_id, mint, delta, balance_after) VALUES ($1,$2,$3,$4)', [
      id, entry.mint, entry.deltaBaseUnits, entry.balanceBaseUnits,
    ])
  }
  return receipt
}

async function seed(db: PoolClient, owner: AccountRow, key: string, fingerprint: string, type: 'SEED' | 'RESET') {
  await db.query('INSERT INTO demo_balances(account_id,epoch,mint,amount) VALUES ($1,$2,$3,$4)', [
    owner.id, owner.epoch, USDC_MINT, INITIAL_USDC,
  ])
  return event(db, owner, key, fingerprint, type, [
    { mint: USDC_MINT, deltaBaseUnits: INITIAL_USDC, balanceBaseUnits: INITIAL_USDC },
  ])
}

export class DemoEngine {
  private readonly pool: Pool
  constructor(pool: Pool) {
    this.pool = pool
  }
  async migrate() {
    const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8')
    await transaction(this.pool, async (db) => {
      await db.query("SELECT pg_advisory_xact_lock(hashtext('kairo:demo:schema'))")
      await db.query(schema)
    })
  }
  async createGuest(): Promise<{ token: string; account: DemoAccount }> {
    const token = 'demo_' + randomBytes(32).toString('base64url')
    return transaction(this.pool, async (db) => {
      const owner = { id: randomUUID(), epoch: 1 }
      await db.query('INSERT INTO demo_accounts(id,token_hash) VALUES ($1,$2)', [owner.id, sha256(token)])
      await seed(db, owner, '!seed', 'seed', 'SEED')
      return { token, account: await snapshot(db, owner) }
    })
  }
  async account(token: string) {
    return transaction(this.pool, async (db) => snapshot(db, await authorize(db, token)))
  }
  async revoke(token: string) {
    await transaction(this.pool, async (db) => {
      const owner = await authorize(db, token)
      await db.query('UPDATE demo_accounts SET revoked_at=clock_timestamp() WHERE id=$1', [owner.id])
    })
  }
  async history(token: string, options: { before?: string; limit?: number } = {}) {
    const limit = options.limit ?? 50
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new DemoError(400, 'INVALID_LIMIT', 'Request between 1 and 100 receipts.')
    }
    const before = options.before
    if (before !== undefined && (typeof before !== 'string' || !/^[1-9]\d{0,18}$/.test(before) || BigInt(before) > 9223372036854775807n)) {
      throw new DemoError(400, 'INVALID_CURSOR', 'Invalid Demo history cursor.')
    }
    return transaction(this.pool, async (db) => {
      const owner = await authorize(db, token)
      const { rows } = await db.query<{ sequence: string; receipt: DemoReceipt }>(
        `SELECT sequence, receipt FROM demo_events
         WHERE account_id=$1 AND epoch=$2 AND ($3::bigint IS NULL OR sequence < $3)
         ORDER BY sequence DESC LIMIT $4`, [owner.id, owner.epoch, before ?? null, limit + 1],
      )
      const page = rows.slice(0, limit)
      return { events: page.map((row) => row.receipt), nextCursor: rows.length > limit ? page.at(-1)!.sequence : null }
    })
  }
  async quote(token: string, request: QuoteRequest, marketData: MarketData): Promise<DemoQuote> {
    checkScope(request)
    return transaction(this.pool, async (db) => {
      const owner = await authorize(db, token)
      checkEpoch(owner, request)
      const { rows } = await db.query<{ now: Date }>('SELECT clock_timestamp() AS now')
      const details: DemoQuote = {
        ...priceSpot(request, marketData, rows[0]!.now.getTime()),
        mode: 'DEMO', epoch: owner.epoch, quoteId: randomUUID(),
      }
      await db.query('INSERT INTO demo_quotes(id,account_id,epoch,details,expires_at) VALUES ($1,$2,$3,$4,$5)',
        [details.quoteId, owner.id, owner.epoch, details, details.expiresAt])
      return details
    })
  }
  async fill(token: string, request: FillRequest): Promise<DemoReceipt> {
    const fingerprint = commandFingerprint(request, ['SPOT_FILL', request.quoteId, request.minOutputBaseUnits])
    amount(request.minOutputBaseUnits)
    if (typeof request.quoteId !== 'string' || !uuidPattern.test(request.quoteId)) {
      throw new DemoError(400, 'INVALID_QUOTE', 'A reviewed Demo quote ID is required.')
    }
    return transaction(this.pool, async (db) => {
      const owner = await authorize(db, token)
      checkEpoch(owner, request)
      const prior = await replay(db, owner, request.idempotencyKey, fingerprint)
      if (prior) return prior
      const { rows } = await db.query<{ details: DemoQuote; expired: boolean; used: boolean }>(
        `SELECT q.details, q.expires_at <= clock_timestamp() AS expired,
                EXISTS (SELECT 1 FROM demo_events WHERE quote_id=q.id) AS used
         FROM demo_quotes q WHERE q.account_id=$1 AND q.epoch=$2 AND q.id=$3`,
        [owner.id, owner.epoch, request.quoteId],
      )
      if (!rows[0]) throw new DemoError(404, 'QUOTE_NOT_FOUND', 'Quote unavailable for this Demo account.')
      if (rows[0].used) throw new DemoError(409, 'QUOTE_USED', 'This Demo quote was already filled.')
      if (rows[0].expired) throw new DemoError(409, 'QUOTE_EXPIRED', 'Refresh the expired Demo quote.')
      const quote = rows[0].details
      if (request.minOutputBaseUnits !== quote.minOutputBaseUnits) {
        throw new DemoError(409, 'REVIEW_MISMATCH', 'The minimum must match the reviewed quote.')
      }
      const debit = await db.query<{ amount: string }>(
        `UPDATE demo_balances SET amount=amount-$4::numeric WHERE account_id=$1 AND epoch=$2 AND mint=$3
         AND amount >= $4 RETURNING amount::text`, [owner.id, owner.epoch, quote.inputMint, quote.amountBaseUnits],
      )
      if (!debit.rows[0]) throw new DemoError(409, 'INSUFFICIENT_BALANCE', 'Insufficient virtual funds.')
      const credit = await db.query<{ amount: string }>(
        `INSERT INTO demo_balances(account_id,epoch,mint,amount) VALUES ($1,$2,$3,$4)
         ON CONFLICT (account_id,epoch,mint) DO UPDATE SET amount=demo_balances.amount+excluded.amount
         RETURNING amount::text`, [owner.id, owner.epoch, quote.outputMint, quote.outputBaseUnits],
      )
      return event(db, owner, request.idempotencyKey, fingerprint, 'SPOT_FILL', [
        { mint: quote.inputMint, deltaBaseUnits: '-' + quote.amountBaseUnits, balanceBaseUnits: debit.rows[0].amount },
        { mint: quote.outputMint, deltaBaseUnits: quote.outputBaseUnits, balanceBaseUnits: credit.rows[0]!.amount },
      ], quote)
    })
  }
  async reset(token: string, request: DemoCommand): Promise<DemoReceipt> {
    const fingerprint = commandFingerprint(request, ['RESET'])
    return transaction(this.pool, async (db) => {
      const owner = await authorize(db, token)
      const prior = await replay(db, owner, request.idempotencyKey, fingerprint)
      if (prior) return prior
      checkEpoch(owner, request)
      // Reset is the explicit destructive Demo action. Discard its private trading history.
      await db.query('DELETE FROM demo_entries USING demo_events e WHERE event_id=e.id AND e.account_id=$1', [owner.id])
      await db.query('DELETE FROM demo_events WHERE account_id=$1', [owner.id])
      await db.query('DELETE FROM demo_quotes WHERE account_id=$1', [owner.id])
      await db.query('DELETE FROM demo_balances WHERE account_id=$1', [owner.id])
      const next = await db.query<AccountRow>('UPDATE demo_accounts SET epoch=epoch+1 WHERE id=$1 RETURNING id,epoch', [owner.id])
      return seed(db, next.rows[0]!, request.idempotencyKey, fingerprint, 'RESET')
    })
  }
}
