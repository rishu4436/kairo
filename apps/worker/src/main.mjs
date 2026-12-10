import pg from 'pg'
import { setTimeout as wait } from 'node:timers/promises'
import { loadConfig } from '../../api/src/config.ts'
import { pollAlerts } from './price-alerts.mjs'

const pool = new pg.Pool({connectionString:loadConfig().databaseUrl, max:2})
const apiOrigin = process.env.KAIRO_API_ORIGIN || 'http://127.0.0.1:3100'
const stop = new AbortController()
for (const signal of ['SIGTERM','SIGINT']) process.once(signal, () => stop.abort())
let after = ''
try {
  while (!stop.signal.aborted) {
    try {
      const result = await pollAlerts(pool,apiOrigin,after)
      after = result.after
      if (result.notified) console.info('Delivered %d in-app price alerts',result.notified)
    } catch (err) {
      console.error('Price alert poll failed', err.code || err.name)
    }
    await wait(60000,undefined,{signal:stop.signal}).catch(err => { if (err.name!=='AbortError') throw err })
  }
} finally { await pool.end() }
