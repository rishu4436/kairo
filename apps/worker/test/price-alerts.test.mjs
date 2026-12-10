import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { DemoEngine } from '../../../packages/demo-engine/src/index.ts'
import { migrateProtection, savePreference, observePrice } from '../../../packages/protection/store.mjs'
import { loadConfig } from '../../api/src/config.ts'
import { pollAlerts } from '../src/price-alerts.mjs'

test('persists only fresh threshold crossings, including parallel replay and reset', async () => {
  const pool = new pg.Pool({connectionString:loadConfig().databaseUrl})
  const demo = new DemoEngine(pool)
  const suffix = randomUUID()
  let guest
  let other
  try {
    await demo.migrate()
    await migrateProtection(pool)
    guest = await demo.createGuest()
    other = await demo.createGuest()
    const owner = guest.account.id
    const asset = 'integration-' + suffix
    const rule = {direction:'above',threshold:'100.000000000000000007'}
    const created = await Promise.all([savePreference(pool,owner,asset,rule),savePreference(pool,owner,asset,rule)])
    assert.equal(created[0].id,created[1].id)
    const time = new Date(Date.now() - 30_000)
    assert.equal(await observePrice(pool,asset,'99',time.toISOString()),0)
    const crossed = new Date(time.getTime()+5000).toISOString()
    const runs = await Promise.all([observePrice(pool,asset,'100.000000000000000008',crossed),observePrice(pool,asset,'100.000000000000000008',crossed)])
    assert.equal(runs[0]+runs[1],1)
    assert.equal(await observePrice(pool,asset,'1',time.toISOString()),0)
    assert.equal(await observePrice(pool,asset,'1',new Date(Date.now()-130_000).toISOString()),0)
    assert.equal(await observePrice(pool,asset,'1',new Date(Date.now()+130_000).toISOString()),0)
    const query = 'SELECT account_id,price::text,previous_price::text FROM demo_price_notifications WHERE asset=$1'
    const {rows} = await pool.query(query,[asset])
    assert.deepEqual(rows,[{account_id:owner,price:'100.000000000000000008',previous_price:'99'}])
    assert.equal(await observePrice(pool,asset,'99',new Date(time.getTime()+10_000).toISOString()),0)
    await demo.reset(guest.token,{mode:'DEMO',expectedEpoch:guest.account.epoch,idempotencyKey:'reset-worker-test'})
    assert.equal(await observePrice(pool,asset,'110',new Date(time.getTime()+15_000).toISOString()),0)
    assert.equal((await pool.query(query,[asset])).rowCount,1)
    const result = await pollAlerts(pool,'http://localhost',asset.slice(0,-1), async () => new Response('Unavailable',{status:503}))
    assert.equal(result.observed,0)
    assert.equal(result.notified,0)
  } finally {
    for (const entry of [guest,other]) if (entry) await demo.revoke(entry.token)
    await pool.end()
  }
})
