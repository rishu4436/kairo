import { migrateProtection, savePreference, validateAsset } from './store.mjs'

const idParams = { type: 'object', required: ['id'], properties: { id: {type: 'string', format: 'uuid'} } }
const asset = { type: 'string', pattern: '^[a-z0-9][a-z0-9-]{0,99}$' }
const record = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties })

export async function registerProtection(app, {pool, authenticate}) {
  await migrateProtection(pool)
  const register = (method, url, schema, action) => {
    app.route({ method, url: '/v1/' + url, schema, handler: async (request) => {
      const user = await authenticate(request)
      return { data: await action(user, request), requestId: request.id }
    } })
  }
  register('GET', 'watchlist', {}, async (user) => ({
    mode: 'DEMO', items: (await pool.query('SELECT asset FROM demo_watchlist WHERE account_id=$1 ORDER BY created_at,asset', [user])).rows
  }))
  register('POST', 'watchlist', {body: record({asset})}, (user, {body}) => savePreference(pool, user, body.asset))
  register('DELETE', 'watchlist/:asset', {params: record({asset})}, async (user, {params}) => ({
    removed: (await pool.query('DELETE FROM demo_watchlist WHERE account_id=$1 AND asset=$2', [user, validateAsset(params.asset)])).rowCount === 1
  }))
  register('GET', 'alerts', {}, async (user) => ({
    mode: 'DEMO', items: (await pool.query(`SELECT r.id,asset,direction,threshold::text,last_price::text AS "lastPrice",last_as_of AS "lastAsOf"
      FROM demo_price_rules r JOIN demo_accounts a ON r.account_id=a.id AND r.epoch=a.epoch WHERE a.id=$1 ORDER BY asset,direction,threshold`, [user])).rows
  }))
  register('POST', 'alerts', {body: record({asset, direction:{enum:['above','below']}, threshold:{type:'string',maxLength:49}})},
    (user, {body}) => savePreference(pool, user, body.asset, body))
  register('DELETE', 'alerts/:id', {params:idParams}, async (user, {params}) => ({
    removed: (await pool.query('DELETE FROM demo_price_rules WHERE account_id=$1 AND id=$2', [user,params.id])).rowCount === 1
  }))
  register('GET', 'notifications', {querystring:{type:'object',additionalProperties:false,properties:{before:{type:'string',pattern:'^[1-9][0-9]{0,17}$'}}}}, async (user,{query}) => {
    const {rows} = await pool.query(`SELECT n.id::text,asset,direction,threshold::text,previous_price::text AS "previousPrice",
      price::text,as_of AS "asOf",read_at AS "readAt",'CoinGecko' AS source, 'https://www.coingecko.com/' AS "sourceUrl"
      FROM demo_price_notifications n JOIN demo_accounts a ON n.account_id=a.id AND n.epoch=a.epoch
      WHERE a.id=$1 AND ($2::bigint IS NULL OR n.id<$2) ORDER BY n.id DESC LIMIT 51`, [user,query.before ?? null])
    const items=rows.slice(0,50)
    return {mode:'DEMO',items,nextCursor:rows.length>50?items.at(-1).id:null}
  })
  register('POST', 'notifications/:id/read', {params:record({id:{type:'string',pattern:'^[1-9][0-9]{0,17}$'}})}, async (user,{params}) => ({
    read: (await pool.query(`UPDATE demo_price_notifications n SET read_at=COALESCE(read_at,now())
      FROM demo_accounts a WHERE a.id=$1 AND a.id=n.account_id AND a.epoch=n.epoch AND n.id=$2`, [user,params.id])).rowCount === 1
  }))
}
