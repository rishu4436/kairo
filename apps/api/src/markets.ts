import { randomUUID } from 'node:crypto'
import { Redis } from 'ioredis'
import { parse } from 'lossless-json'
import { ApiError } from './errors.ts'
import type { Config } from './config.ts'

const provider = 'https://pro-api.coingecko.com/api/v3/'
const attribution = 'Data provided by CoinGecko'
const sourceUrl = 'https://www.coingecko.com/'
const freshnessMs = 120_000
const maxBytes = 2_000_000
const cachePrefix = 'kairo:cg:v1:'

function malformed(): never {
  throw new ApiError(502, 'INVALID_PROVIDER_DATA', 'CoinGecko returned incomplete or invalid data.')
}
function record(value: unknown): Record<string, unknown> {
  if (!value || Array.isArray(value) || typeof value !== 'object') malformed()
  return value as Record<string, unknown>
}
function str(value: unknown, max = 170): string {
  if (typeof value !== 'string' || !value || value.length > max) malformed()
  return value
}
function decimal(value: unknown, nonnegative = false): string {
  const n = str(value, 128)
  if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(n) || !Number.isFinite(Number(n)) || (nonnegative && Number(n) < 0)) malformed()
  // Expand JSON scientific notation without converting the financial value to binary floating point.
  if (!/[eE]/.test(n)) return n
  const [coefficient, exponent] = n.toLowerCase().split('e')
  const [whole, fraction = ''] = coefficient.replace('-','').split('.')
  const point = whole.length + Number(exponent)
  if (Math.abs(point) > 160) malformed()
  const digits = whole + fraction
  const expanded = point <= 0 ? '0.' + '0'.repeat(-point) + digits : point >= digits.length ? digits.padEnd(point,'0') : digits.slice(0,point) + '.' + digits.slice(point)
  return (coefficient.startsWith('-') ? '-' : '') + expanded.replace(/^0+(?=\d)/,'')
}
function optional(value: unknown, nonnegative = false): string | null {
  return value == null ? null : decimal(value, nonnegative)
}
function iso(value: unknown) {
  const t = Date.parse(str(value,64))
  if (!Number.isFinite(t) || t < 0 || t > Date.now() + 30_000) malformed()
  return new Date(t).toISOString()
}
function asset(value: unknown) {
  const a = record(value)
  return { id:str(a.id), name:str(a.name), symbol:str(a.symbol).toUpperCase(), priceUsd:optional(a.current_price,true),
    marketCapUsd:optional(a.market_cap,true), volume24hUsd:optional(a.total_volume,true),
    change24hPct:optional(a.price_change_percentage_24h), asOf:a.last_updated == null ? null : iso(a.last_updated) }
}
export type Market = ReturnType<typeof asset>
export type Candle = {time:string; open:string; high:string; low:string; close:string}
type Cached<T> = {items:T[]; observedAt:string}
type Snapshot<T> = Cached<T> & {source:string; sourceUrl:string; attribution:string; freshness:'fresh'|'stale'}

const reserveBudget = `
local m = tonumber(redis.call('GET', KEYS[1]) or '0')
local c = tonumber(redis.call('GET', KEYS[2]) or '0')
if m >= tonumber(ARGV[1]) or c >= tonumber(ARGV[2]) then return 0 end
redis.call('INCR', KEYS[1]); redis.call('EXPIRE', KEYS[1], 120)
redis.call('INCR', KEYS[2]); redis.call('EXPIRE', KEYS[2], 2764800)
return 1`
const unlock = "if redis.call('GET',KEYS[1]) == ARGV[1] then return redis.call('DEL',KEYS[1]) else return 0 end"

export class Markets {
  private redis: Redis
  private config: Pick<Config,'key'|'monthlyCredits'|'requestsPerMinute'>
  private fetcher: typeof fetch
  constructor(redis: Redis, config: Pick<Config,'key'|'monthlyCredits'|'requestsPerMinute'>, fetcher: typeof fetch = fetch) {
    this.redis = redis
    this.config = config
    this.fetcher = fetcher
  }
  private async request(path: string): Promise<unknown> {
    if (!this.config.key) throw new ApiError(503,'MISSING_CREDENTIAL','CoinGecko market data is unavailable until server authentication is configured.')
    const t = new Date()
    const allowed = await this.redis.eval(reserveBudget, 2,
      cachePrefix+'minute:'+Math.floor(+t/60_000), cachePrefix+'month:'+t.toISOString().slice(0,7),
      this.config.requestsPerMinute, this.config.monthlyCredits)
    if (!allowed) throw new ApiError(429,'PROVIDER_BUDGET','The configured CoinGecko request budget has been reached.')
    try {
      const response = await this.fetcher(provider+path, {headers:{'x-cg-pro-api-key':this.config.key,accept:'application/json'}, redirect:'error',signal:AbortSignal.timeout(8000)})
      if (!response.ok) {
        await response.body?.cancel()
        if (response.status === 429) throw new ApiError(429,'PROVIDER_RATE_LIMIT','CoinGecko has temporarily rate limited this capability.')
        if ([401,403].includes(response.status)) throw new ApiError(503,'PROVIDER_ACCESS','CoinGecko authentication or plan access is unavailable.')
        if (response.status === 404) throw new ApiError(404,'ASSET_UNAVAILABLE','CoinGecko has no data for this asset.')
        throw new ApiError(502,'PROVIDER_UNAVAILABLE','CoinGecko is currently unavailable.')
      }
      if (!response.body) malformed()
      const reader = response.body.getReader()
      const chunks:Uint8Array[] = []
      let bytes=0
      for (;;) {
        const {done,value} = await reader.read()
        if (done) break
        bytes += value.byteLength
        if (bytes>maxBytes) {await reader.cancel(); malformed()}
        chunks.push(value)
      }
      try { return parse(Buffer.concat(chunks).toString('utf8'), undefined, value => value) }
      catch { malformed() }
    } catch (e) {
      if (e instanceof ApiError) throw e
      throw new ApiError(503,'PROVIDER_UNAVAILABLE','CoinGecko could not be reached.')
    }
  }
  private async data<T>(path:string, ttlSeconds:number, map:(item:unknown)=>T):Promise<Snapshot<T>> {
    const key = cachePrefix+'data:'+path
    function decorate(c:Cached<T>,stale:boolean):Snapshot<T> {
      return {...c,source:'CoinGecko',sourceUrl,attribution,freshness:stale?'stale':'fresh'}
    }
    const read = async ():Promise<Cached<T>|null> => {
      const raw = await this.redis.get(key)
      return raw ? JSON.parse(raw) as Cached<T> : null
    }
    let cached=await read()
    if (cached && Date.now()-Date.parse(cached.observedAt)<ttlSeconds*1000) return decorate(cached,false)
    const lockKey=key+':lock'
    const nonce=randomUUID()
    const acquired=await this.redis.set(lockKey,nonce,'PX',12000,'NX')
    if (!acquired) {
      if (cached) return decorate(cached,true)
      for (let i=0;i<45;i++) {
        await new Promise(resolve=>setTimeout(resolve,200))
        cached=await read()
        if (cached) return decorate(cached,Date.now()-Date.parse(cached.observedAt)>=ttlSeconds*1000)
        if (!(await this.redis.exists(lockKey))) break
      }
      throw new ApiError(503,'REFRESH_PENDING','Market data is temporarily unavailable. Retry shortly.')
    }
    try {
      const raw=await this.request(path)
      if (!Array.isArray(raw) || raw.length>10000) malformed()
      const next={items:raw.map(map),observedAt:new Date().toISOString()}
      await this.redis.set(key,JSON.stringify(next),'EX',ttlSeconds*10)
      return decorate(next,false)
    } catch (e) {
      if (cached && e instanceof ApiError) return decorate(cached,true)
      throw e
    } finally {await this.redis.eval(unlock,1,lockKey,nonce)}
  }
  async listings(page:number,ids?:string[]) {
    const params = new URLSearchParams({vs_currency:'usd',order:'market_cap_desc',per_page:ids?String(ids.length):'30',page:String(page),sparkline:'false'})
    if (ids) params.set('ids',[...new Set(ids)].sort().join(','))
    const snapshot=await this.data('coins/markets?'+params,45,asset)
    return {...snapshot,freshness:snapshot.freshness==='stale'||snapshot.items.some(a=>!a.asOf||Date.now()-Date.parse(a.asOf)>freshnessMs)?'stale' as const:'fresh' as const,
      nextPage:ids||snapshot.items.length<30||page===100?null:page+1}
  }
  async candles(id:string, days:number) {
    const result = await this.data('coins/'+encodeURIComponent(id)+'/ohlc?vs_currency=usd&days='+days,120,(raw):Candle=>{
      if (!Array.isArray(raw)||raw.length!==5) malformed()
      const ms=Number(raw[0])
      if (!Number.isSafeInteger(ms)||ms<=0||ms>Date.now()+30000) malformed()
      const [open,high,low,close]=raw.slice(1).map(p=>decimal(p,true))
      if (Number(high)<Math.max(Number(open),Number(low),Number(close))||Number(low)>Math.min(Number(open),Number(close))) malformed()
      return {time:new Date(ms).toISOString(),open,high,low,close}
    })
    const sorted = [...new Map(result.items.map(c=>[c.time,c])).values()].sort((a,b)=>a.time.localeCompare(b.time))
    return {...result,items:sorted}
  }
}
