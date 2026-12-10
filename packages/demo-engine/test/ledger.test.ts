import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { Pool } from 'pg'
import { DemoEngine, DemoError, SOL_MINT, USDC_MINT } from '../src/index.ts'
import type { ReferenceMarketData, QuoteRequest } from '../src/pricing.ts'

const schema = 'demo_test_' + randomUUID().replaceAll('-', '')
let admin: Pool
let pool: Pool
let engine: DemoEngine
let schemaCreated = false

before(async () => {
  const stateDir = process.env.KAIRO_DEV_STATE ?? join(process.env.XDG_STATE_HOME ?? join(homedir(), '.local', 'state'), 'kairo', 'dev')
  const config = process.env.TEST_DATABASE_URL ? { connectionString: process.env.TEST_DATABASE_URL } : {
    host: '127.0.0.1', port: 55432, database: 'kairo', user: 'kairo',
    password: (await readFile(join(stateDir, 'postgres-password'), 'utf8')).trim(),
  }
  admin = new Pool(config)
  await admin.query('CREATE SCHEMA ' + schema)
  schemaCreated = true
  pool = new Pool({ ...config, options: '-c search_path=' + schema, max: 10 })
  engine = new DemoEngine(pool)
  await Promise.all([engine.migrate(), engine.migrate()])
})

after(async () => {
  await pool?.end()
  if (schemaCreated) await admin.query('DROP SCHEMA ' + schema + ' CASCADE')
  await admin?.end()
})

const order: QuoteRequest = { mode: 'DEMO', expectedEpoch: 1, inputMint: USDC_MINT, outputMint: SOL_MINT, amountBaseUnits: '100000000', slippageBps: 50 }
const reset = { mode: 'DEMO' as const, expectedEpoch: 1, idempotencyKey: 'reset' }
const expectError = (code: string) => (err: unknown) => err instanceof DemoError && err.code === code
// Deterministic fixtures only. Neither this source nor the synthetic rates are used by production callers.
function fixture(request = order, asOf = new Date().toISOString()): ReferenceMarketData {
  return {
    kind: 'reference', source: 'CoinGecko', sourceUrl: 'https://www.coingecko.com/en/coins/solana',
    observedAt: asOf,
    input: { mint: request.inputMint, usdPrice: request.inputMint === USDC_MINT ? '0.99' : '150', asOf },
    output: { mint: request.outputMint, usdPrice: request.outputMint === SOL_MINT ? '150' : '0.99', asOf },
  }
}

async function fillArgs(token: string, request = order) {
  const q = await engine.quote(token, request, fixture(request))
  return { mode: 'DEMO' as const, expectedEpoch: request.expectedEpoch, quoteId: q.quoteId, minOutputBaseUnits: q.minOutputBaseUnits, idempotencyKey: randomUUID() }
}

test('creates separately authenticated guests with only 10,000 virtual USDC; tokens stored hashed; revoke denies future reads and writes', async () => {
  const a = await engine.createGuest()
  const b = await engine.createGuest()
  assert.deepEqual(a.account.balances, [{ mint: USDC_MINT, decimals: 6, amountBaseUnits: '10000000000' }])
  assert.equal(a.account.mode, 'DEMO')
  const stored = await pool.query('SELECT token_hash FROM demo_accounts WHERE id=$1', [a.account.id])
  assert.equal(stored.rows[0].token_hash.length, 32)
  assert.notEqual(a.token, b.token)
  await assert.rejects(engine.account(b.account.id), expectError('UNAUTHORIZED'))
  await engine.revoke(a.token)
  await assert.rejects(engine.account(a.token), expectError('UNAUTHORIZED'))
  await assert.rejects(engine.quote(a.token, order, fixture()), expectError('UNAUTHORIZED'))
  assert.deepEqual(await engine.account(b.token), b.account)
})

test('reference quote preserves actual USDC/USD basis, integer output, modeled costs, freshness and source', async () => {
  const { token } = await engine.createGuest()
  const data = fixture()
  const q = await engine.quote(token, order, data)
  assert.equal(q.grossOutputBaseUnits, '660000000')
  assert.equal(q.impactBaseUnits, '330000')
  assert.equal(q.feeBaseUnits, '659670')
  assert.equal(q.outputBaseUnits, '659010330')
  assert.deepEqual(q.marketData, data)
  assert.ok(BigInt(q.minOutputBaseUnits) <= BigInt(q.outputBaseUnits))
  const receipt = await engine.fill(token, { ...order, quoteId: q.quoteId, minOutputBaseUnits: q.minOutputBaseUnits, idempotencyKey: 'first' })
  assert.deepEqual(receipt.quote, q)
  assert.deepEqual((await engine.account(token)).balances, [
    { mint: USDC_MINT, decimals: 6, amountBaseUnits: '9900000000' },
    { mint: SOL_MINT, decimals: 9, amountBaseUnits: q.outputBaseUnits },
  ])
})

test('size-specific provider data binds exact amount and pair, and does not model additional price impact', async () => {
  const { token } = await engine.createGuest()
  const now = new Date().toISOString()
  const route = { kind: 'size-specific' as const, source: 'Test provider', sourceUrl: 'https://example.org', asOf: now, observedAt: now, inputMint: USDC_MINT, outputMint: SOL_MINT, amountBaseUnits: order.amountBaseUnits, outputBaseUnits: '9007199254740993123' }
  const q = await engine.quote(token, order, route)
  assert.equal(q.impactBaseUnits, '0')
  assert.equal(q.outputBaseUnits, (BigInt(route.outputBaseUnits) - (BigInt(route.outputBaseUnits) + 999n) / 1000n).toString())
  await assert.rejects(engine.quote(token, order, { ...route, amountBaseUnits: '1' }), expectError('QUOTE_MISMATCH'))
  await assert.rejects(engine.quote(token, order, { ...route, inputMint: SOL_MINT }), expectError('QUOTE_MISMATCH'))
})

test('rejects mode, noncanonical amount, bad prices, stale data and invalid pairs before writing a quote', async () => {
  const { token, account } = await engine.createGuest()
  for (const bad of ['-1', '0', '01', '01.0', '1e6', '1'.repeat(39)]) {
    await assert.rejects(engine.quote(token, { ...order, amountBaseUnits: bad }, fixture()), expectError('INVALID_AMOUNT'))
  }
  await assert.rejects(engine.quote(token, { ...order, mode: 'LIVE' as 'DEMO' }, fixture()), expectError('MODE_MISMATCH'))
  await assert.rejects(engine.quote(token, { ...order, inputMint: SOL_MINT }, fixture()), expectError('UNSUPPORTED_PAIR'))
  const data = fixture()
  await assert.rejects(engine.quote(token, order, { ...data, input: { ...data.input, usdPrice: '0' } }), expectError('INVALID_PRICE'))
  await assert.rejects(engine.quote(token, order, { ...data, output: { ...data.output, asOf: '2020-01-01T00:00:00Z' } }), expectError('STALE_MARKET_DATA'))
  await assert.rejects(engine.quote(token, order, { ...data, observedAt: new Date(Date.now() + 60_000).toISOString() }), expectError('STALE_MARKET_DATA'))
  assert.equal((await pool.query('SELECT id FROM demo_quotes WHERE account_id=$1', [account.id])).rowCount, 0)
})

test('fills cannot cross guests; expired quotes and changed review bounds leave balances untouched', async () => {
  const a = await engine.createGuest()
  const b = await engine.createGuest()
  const cmd = await fillArgs(a.token)
  await assert.rejects(engine.fill(b.token, cmd), expectError('QUOTE_NOT_FOUND'))
  await assert.rejects(engine.fill(a.token, { ...cmd, minOutputBaseUnits: '1' }), expectError('REVIEW_MISMATCH'))
  await pool.query("UPDATE demo_quotes SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1", [cmd.quoteId])
  await assert.rejects(engine.fill(a.token, cmd), expectError('QUOTE_EXPIRED'))
  assert.deepEqual(await engine.account(a.token), a.account)
  assert.deepEqual(await engine.account(b.token), b.account)
})

test('parallel duplicate fills return one replayable receipt, conflicting payload and changed key are rejected', async () => {
  const { token } = await engine.createGuest()
  const cmd = await fillArgs(token)
  const receipts = await Promise.all(Array.from({ length: 12 }, () => engine.fill(token, cmd)))
  const first = receipts[0]!
  assert.ok(receipts.every((r) => r.receiptId === first.receiptId))
  assert.equal((await engine.history(token)).events.length, 2)
  await pool.query("UPDATE demo_quotes SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1", [cmd.quoteId])
  assert.deepEqual(await engine.fill(token, cmd), first)
  await assert.rejects(engine.fill(token, { ...cmd, minOutputBaseUnits: '2' }), expectError('IDEMPOTENCY_CONFLICT'))
  await assert.rejects(engine.fill(token, { ...cmd, idempotencyKey: 'new-key' }), expectError('QUOTE_USED'))
})

test('distinct concurrent orders cannot double-spend; a failed fill creates no event or balance drift', async () => {
  const { token } = await engine.createGuest()
  const spendAll = { ...order, amountBaseUnits: '10000000000' }
  const cmds = await Promise.all(Array.from({ length: 5 }, () => fillArgs(token, spendAll)))
  const results = await Promise.allSettled(cmds.map((c) => engine.fill(token, c)))
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(results.filter((r) => r.status === 'rejected' && expectError('INSUFFICIENT_BALANCE')(r.reason)).length, 4)
  assert.equal((await engine.account(token)).balances.find((b) => b.mint === USDC_MINT)!.amountBaseUnits, '0')
  assert.equal((await engine.history(token)).events.length, 2)
})

test('a database failure after debit rolls back balances and events, retry succeeds', async () => {
  const { token, account } = await engine.createGuest()
  const cmd = await fillArgs(token)
  const fixtureOwner = account.id
  // Fail only this guest receipt to exercise the rollback after both balance writes.
  await pool.query(`CREATE FUNCTION injected_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.account_id = '${fixtureOwner}' THEN RAISE EXCEPTION 'test failure'; END IF; RETURN NEW; END;
    $$; CREATE TRIGGER injected_failure BEFORE INSERT ON demo_events FOR EACH ROW EXECUTE FUNCTION injected_failure();`)
  try {
    await assert.rejects(engine.fill(token, cmd), /test failure/)
    assert.deepEqual(await engine.account(token), account)
    assert.equal((await engine.history(token)).events.length, 1)
  } finally {
    await pool.query('DROP TRIGGER injected_failure ON demo_events; DROP FUNCTION injected_failure()')
  }
  await engine.fill(token, cmd)
  assert.equal((await engine.history(token)).events.length, 2)
})

test('reset races, idempotency, epoch isolation and private history removal', async () => {
  const a = await engine.createGuest()
  const b = await engine.createGuest()
  const cmd = await fillArgs(a.token)
  const results = await Promise.allSettled([engine.fill(a.token, cmd), engine.reset(a.token, reset), engine.reset(a.token, reset)])
  assert.equal(results[1]?.status, 'fulfilled')
  assert.deepEqual(results[1], results[2])
  const after = await engine.account(a.token)
  assert.equal(after.epoch, 2)
  assert.deepEqual(after.balances, b.account.balances)
  await assert.rejects(engine.fill(a.token, cmd), expectError('STALE_EPOCH'))
  await assert.rejects(engine.reset(a.token, { ...reset, idempotencyKey: 'second' }), expectError('STALE_EPOCH'))
  const page = await engine.history(a.token)
  assert.deepEqual(page.events.map((e) => [e.type, e.epoch]), [['RESET', 2]])
  assert.equal((await pool.query('SELECT id FROM demo_events WHERE account_id=$1 AND epoch=1', [a.account.id])).rowCount, 0)
  assert.deepEqual(await engine.account(b.token), b.account)
})

test('bidirectional trades reconcile balances to append-only deltas and page in descending creation order', async () => {
  const { token, account } = await engine.createGuest()
  const first = await engine.fill(token, await fillArgs(token))
  const reverse = { ...order, inputMint: SOL_MINT, outputMint: USDC_MINT, amountBaseUnits: first.quote!.outputBaseUnits }
  const last = await engine.fill(token, await fillArgs(token, reverse))
  const page = await engine.history(token, { limit: 1 })
  assert.equal(page.events[0]!.receiptId, last.receiptId)
  const remaining = await engine.history(token, { before: page.nextCursor! })
  assert.deepEqual(remaining.events.map((e) => e.type), ['SPOT_FILL', 'SEED'])
  const sums = await pool.query(`SELECT b.mint FROM demo_balances b JOIN (
      SELECT t.mint, sum(t.delta) AS amount FROM demo_entries t JOIN demo_events e ON e.id=t.event_id
      WHERE e.account_id=$1 AND e.epoch=1 GROUP BY t.mint
    ) t USING(mint) WHERE b.account_id=$1 AND (t.amount <> b.amount OR b.amount < 0)`, [account.id])
  assert.equal(sums.rowCount, 0)
  assert.equal((await engine.account(token)).balances.find((b) => b.mint === SOL_MINT)!.amountBaseUnits, '0')
})
