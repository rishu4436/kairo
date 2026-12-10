import assert from 'node:assert/strict'
import test from 'node:test'
import type {Redis} from 'ioredis'
import {Markets} from '../src/markets.ts'
import {ApiError} from '../src/errors.ts'

class Cache {
  values=new Map<string,string>()
  async get(key:string){return this.values.get(key)??null}
  async exists(key:string){return Number(this.values.has(key))}
  async set(key:string,value:string,...options:string[]){
    if(options.includes('NX')&&this.values.has(key))return null
    this.values.set(key,value)
    return 'OK'
  }
  async eval(_script:string,count:number,...args:(string|number)[]){
    if(count===1){const [key,nonce]=args as string[]
      if(this.values.get(key)===nonce){this.values.delete(key);return 1}
      return 0
    }
    const [minute,month,rpm,credits]=args
    if(Number(this.values.get(String(minute))??'0')>=Number(rpm)||Number(this.values.get(String(month))??'0')>=Number(credits))return 0
    for(const key of [String(minute),String(month)])this.values.set(key,String(Number(this.values.get(key)??'0')+1))
    return 1
  }
}
const row=()=>({id:'solana',name:'Solana',symbol:'sol',current_price:59.69,market_cap:200000,
  total_volume:5000,price_change_percentage_24h:-1.25,last_updated:new Date().toISOString()})
const config={key:'fixture-key',requestsPerMinute:10,monthlyCredits:100}
function service(fetcher:typeof fetch,settings:typeof config=config){
  return new Markets(new Cache() as unknown as Redis,settings,fetcher)
}
async function fails(promise:Promise<unknown>,code:string,status:number){
  await assert.rejects(promise,error=>error instanceof ApiError&&error.code===code&&error.statusCode===status)
}

test('authenticated market response keeps source, freshness and decimal text',async()=>{
  let calls=0
  const markets=service(async (url,options)=>{
    calls++
    assert.equal(new URL(String(url)).hostname,'pro-api.coingecko.com')
    assert.equal(new Headers(options?.headers).get('x-cg-pro-api-key'),'fixture-key')
    return Response.json([row()])
  })
  const first=await markets.listings(1,['solana'])
  const second=await markets.listings(1,['solana'])
  assert.equal(first.source,'CoinGecko')
  assert.equal(first.sourceUrl,'https://www.coingecko.com/')
  assert.equal(first.freshness,'fresh')
  assert.equal(first.items[0].priceUsd,'59.69')
  assert.equal(second.items[0].id,'solana')
  assert.equal(calls,1)
})

test('missing credential does not call the provider',async()=>{
  const markets=service(async()=>{throw new Error('unexpected provider request')},{...config,key:''})
  await fails(markets.listings(1,['solana']),'MISSING_CREDENTIAL',503)
})

test('provider auth, plan, and rate responses are typed',async()=>{
  for(const [status,code,http] of [[401,'PROVIDER_ACCESS',503],[403,'PROVIDER_ACCESS',503],[429,'PROVIDER_RATE_LIMIT',429]] as const){
    const markets=service(async()=>new Response(null,{status}))
    await fails(markets.listings(1,['solana']),code,http)
  }
})

test('invalid provider records and transport failures are never displayed as prices',async()=>{
  await fails(service(async()=>Response.json([{...row(),current_price:-1}])).listings(1,['solana']),'INVALID_PROVIDER_DATA',502)
  await fails(service(async()=>new Response('invalid json')).listings(1,['solana']),'INVALID_PROVIDER_DATA',502)
  await fails(service(async()=>{throw new Error('timeout')}).listings(1,['solana']),'PROVIDER_UNAVAILABLE',503)
})

test('global request budget stops a second distinct upstream query',async()=>{
  let calls=0
  const markets=service(async()=>{calls++;return Response.json([row()])},{...config,requestsPerMinute:1})
  await markets.listings(1,['solana'])
  await fails(markets.listings(2,['solana']),'PROVIDER_BUDGET',429)
  assert.equal(calls,1)
})

test('concurrent identical requests share one upstream call',async()=>{
  let calls=0
  const markets=service(async()=>{
    calls++
    await new Promise(resolve=>setTimeout(resolve,30))
    return Response.json([row()])
  })
  const [a,b]=await Promise.all([markets.listings(1,['solana']),markets.listings(1,['solana'])])
  assert.equal(a.items[0].id,b.items[0].id)
  assert.equal(calls,1)
})

test('provider outage marks a prior observation stale and never upgrades its freshness',async()=>{
  const cache=new Cache()
  let calls=0
  const markets=new Markets(cache as unknown as Redis,config,async()=>{
    calls++
    return calls===1?Response.json([row()]):new Response(null,{status:503})
  })
  assert.equal((await markets.listings(1,['solana'])).freshness,'fresh')
  const key=[...cache.values.keys()].find(key=>key.startsWith('kairo:cg:v1:data:'))!
  const cached=JSON.parse(cache.values.get(key)!) as {observedAt:string}
  cached.observedAt=new Date(Date.now()-60_000).toISOString()
  cache.values.set(key,JSON.stringify(cached))
  const fallback=await markets.listings(1,['solana'])
  assert.equal(fallback.freshness,'stale')
  assert.equal(fallback.items[0].id,'solana')
  assert.equal(calls,2)
})
