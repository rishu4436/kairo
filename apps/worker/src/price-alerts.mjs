import { observePrice } from '../../../packages/protection/store.mjs'

// Lock the polling job across replicas. The store independently deduplicates delivery on retry.
export async function pollAlerts(pool, apiOrigin, after = '', fetcher = fetch) {
  const client = await pool.connect()
  try {
    const {rows:[{acquired}]} = await client.query('SELECT pg_try_advisory_lock(71021305) AS acquired')
    if (!acquired) return {after,observed:0,notified:0}
    try {
      const {rows} = await client.query(`SELECT DISTINCT r.asset FROM demo_price_rules r
        JOIN demo_accounts a ON r.account_id=a.id AND r.epoch=a.epoch
        WHERE a.revoked_at IS NULL AND r.asset>$1 ORDER BY r.asset LIMIT 50`, [after])
      if (!rows.length) return {after:'',observed:0,notified:0}
      const requested = new Set(rows.map(row => row.asset))
      const url = new URL('/v1/markets', apiOrigin)
      url.searchParams.set('ids', Array.from(requested).join(','))
      const response = await fetcher(url, {signal: AbortSignal.timeout(12000),redirect:'error'})
      if (!response.ok) throw new Error('Market API returned HTTP ' + response.status)
      const {data} = await response.json()
      let observed = 0
      let notified = 0
      if (data.freshness === 'fresh' && Array.isArray(data.items)) {
        for (const item of data.items) {
          if (!requested.has(item.id) || !item.asOf || !item.priceUsd) continue
          notified += await observePrice(client,item.id,item.priceUsd,item.asOf)
          observed++
        }
      }
      return {after: rows.length === 50 ? rows.at(-1).asset : '',observed,notified}
    } finally {
      await client.query('SELECT pg_advisory_unlock(71021305)')
    }
  } finally {
    client.release()
  }
}
