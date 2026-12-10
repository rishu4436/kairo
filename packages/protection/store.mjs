import { readFile } from 'node:fs/promises'

const assetPattern = /^[a-z0-9][a-z0-9-]{0,99}$/
const pricePattern = /^(?:0|[1-9]\d{0,23})(?:\.\d{1,24})?$/
export async function migrateProtection(pool) {
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8')
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query("SELECT pg_advisory_xact_lock(hashtext('kairo:protection:schema'))")
    await client.query(schema)
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
export class ProtectionError extends Error {
  constructor(message, code = 'INVALID_REQUEST', statusCode = 400) {
    super(message)
    this.code = code
    this.statusCode = statusCode
  }
}
function invalid(message, code, statusCode) {
  throw new ProtectionError(message, code, statusCode)
}
export function validateAsset(asset) {
  if (typeof asset !== 'string' || !assetPattern.test(asset)) invalid('Select a valid market asset.')
  return asset
}
function positivePrice(input) {
  return typeof input === 'string' && pricePattern.test(input) && /[1-9]/.test(input)
}
export async function savePreference(pool, accountId, asset, rule) {
  validateAsset(asset)
  if (rule && (!['above', 'below'].includes(rule.direction) || !positivePrice(rule.threshold))) {
    invalid('Enter a positive USD threshold and select above or below.')
  }
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const { rows: [account] } = await client.query(
      'SELECT epoch FROM demo_accounts WHERE id=$1 AND revoked_at IS NULL FOR UPDATE', [accountId])
    if (!account) invalid('Session expired.', 'UNAUTHORIZED', 401)
    const params = rule ? [accountId, asset, account.epoch, rule.direction, rule.threshold] : [accountId, asset]
    const existing = rule
      ? 'SELECT id,asset,direction,threshold::text FROM demo_price_rules WHERE account_id=$1 AND asset=$2 AND epoch=$3 AND direction=$4 AND threshold=$5'
      : 'SELECT asset FROM demo_watchlist WHERE account_id=$1 AND asset=$2'
    let { rows: [value] } = await client.query(existing, params)
    if (!value) {
      const count = rule
        ? await client.query('SELECT count(*)::int AS n FROM demo_price_rules WHERE account_id=$1 AND epoch=$2', [accountId, account.epoch])
        : await client.query('SELECT count(*)::int AS n FROM demo_watchlist WHERE account_id=$1', [accountId])
      if (count.rows[0].n >= 100) invalid('Remove an item before adding another.', 'LIMIT_REACHED', 409)
      const insert = rule
        ? 'INSERT INTO demo_price_rules(account_id,asset,epoch,direction,threshold) VALUES($1,$2,$3,$4,$5) RETURNING id,asset,direction,threshold::text'
        : 'INSERT INTO demo_watchlist(account_id,asset) VALUES($1,$2) RETURNING asset'
      const { rows } = await client.query(insert, params)
      value = rows[0]
    }
    await client.query('COMMIT')
    return value
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

// The worker supplies a validated market snapshot. Only crossings after a baseline create notifications.
export async function observePrice(pool, asset, price, asOf) {
  validateAsset(asset)
  if (!positivePrice(price) || !Number.isFinite(Date.parse(asOf))) invalid('Invalid market observation.')
  const result = await pool.query(`
    WITH previous AS MATERIALIZED (
      SELECT r.* FROM demo_price_rules r JOIN demo_accounts a ON a.id=r.account_id AND a.epoch=r.epoch
      WHERE r.asset=$1 AND a.revoked_at IS NULL
        AND $3::timestamptz BETWEEN statement_timestamp()-interval '2 minutes' AND statement_timestamp()
        AND (r.last_as_of IS NULL OR r.last_as_of < $3::timestamptz)
      ORDER BY r.id FOR UPDATE OF r
    ), updated AS (
      UPDATE demo_price_rules r SET last_price=$2::numeric,last_as_of=$3
      FROM previous p WHERE r.id=p.id
      RETURNING r.*,p.last_price AS previous_price
    )
    INSERT INTO demo_price_notifications(account_id,epoch,rule_id,asset,direction,threshold,previous_price,price,as_of)
    SELECT account_id,epoch,id,asset,direction,threshold,previous_price,last_price,last_as_of
    FROM updated WHERE (direction='above' AND previous_price<threshold AND last_price>=threshold)
      OR (direction='below' AND previous_price>threshold AND last_price<=threshold)
    ON CONFLICT DO NOTHING RETURNING id`, [asset, price, asOf])
  return result.rowCount
}
