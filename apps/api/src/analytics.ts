import type {FastifyInstance} from 'fastify'
import {AnalyticsInputError,calculateIndicators,runBacktest,type History,type BacktestConfig} from '@kairo/analytics'
import type {Markets} from './markets.ts'
import {ApiError} from './errors.ts'

const dayMs=86_400_000
const daysSchema={type:'integer',enum:[1,7,14,30,90,180,365]}
const idSchema={type:'string',pattern:'^[a-z0-9][a-z0-9._-]{0,95}$'}
function historyFor(id:string,days:number,snapshot:Awaited<ReturnType<Markets['candles']>>):History {
  // CoinGecko's automatic OHLC ranges are 30 minutes, four hours, and four days.
  // Its timestamp identifies the closing edge. Anchor the grid to an actual close.
  const intervalMs=days<=2?dayMs/48:days<=30?dayMs/6:4*dayMs
  const first=snapshot.items[0]
  if (!first) throw new ApiError(422,'INSUFFICIENT_HISTORY','No closed candles are available for this range.')
  const asOfMs=Date.parse(snapshot.observedAt)
  const anchor=Date.parse(first.time)
  const endMs=anchor+Math.floor((asOfMs-anchor)/intervalMs)*intervalMs
  const startMs=endMs-Math.floor(days*dayMs/intervalMs)*intervalMs
  const candles=snapshot.items.map(c=>({timeMs:Date.parse(c.time)-intervalMs,open:c.open,high:c.high,low:c.low,close:c.close}))
  if (candles.some(c=>(c.timeMs-startMs)%intervalMs!==0)) throw new ApiError(422,'UNSUPPORTED_CANDLE_GRID','The source returned an unexpected candle interval.')
  return {assetId:id,currency:'USD',source:snapshot.source,intervalMs,startMs,endMs,asOfMs,candles}
}
export function registerAnalytics(app:FastifyInstance,markets:Markets) {
  const configSchema={type:'object',additionalProperties:false,required:['initialCash','fastPeriod','slowPeriod','feeBps','slippageBps'],properties:{
    initialCash:{type:'string',pattern:'^(?:0|[1-9][0-9]{0,14})(?:\\.[0-9]{1,8})?$'},fastPeriod:{type:'integer',minimum:1,maximum:500},
    slowPeriod:{type:'integer',minimum:2,maximum:500},feeBps:{type:'integer',minimum:0,maximum:1000},slippageBps:{type:'integer',minimum:0,maximum:1000}
  }}
  app.get<{Params:{id:string};Querystring:{days?:number}}>('/v1/markets/:id/indicators',{
    schema:{params:{type:'object',properties:{id:idSchema},required:['id']},querystring:{type:'object',additionalProperties:false,properties:{days:daysSchema}}}
  },async req=>{
    const days=req.query.days??30
    const snapshot=await markets.candles(req.params.id,days)
    try {
      const result=calculateIndicators(historyFor(req.params.id,days,snapshot))
      return {requestId:req.id,data:{...result,attribution:snapshot.attribution,sourceUrl:snapshot.sourceUrl,freshness:snapshot.freshness}}
    } catch(e) {
      if (e instanceof AnalyticsInputError) throw new ApiError(422,'INSUFFICIENT_HISTORY','Source data cannot support indicators for this interval.')
      throw e
    }
  })
  app.post<{Body:{assetId:string;days:number;config:BacktestConfig}}>('/v1/backtests',{
    config:{rateLimit:{max:10,timeWindow:'1 minute'}},
    schema:{body:{type:'object',additionalProperties:false,properties:{assetId:idSchema,days:daysSchema,config:configSchema},required:['assetId','days','config']}}
  },async req=>{
    const {assetId,days,config}=req.body
    const snapshot=await markets.candles(assetId,days)
    try {
      const result=runBacktest(historyFor(assetId,days,snapshot),config)
      return {requestId:req.id,data:{...result,attribution:snapshot.attribution,sourceUrl:snapshot.sourceUrl,freshness:snapshot.freshness}}
    } catch(e) {
      if (e instanceof AnalyticsInputError) throw new ApiError(422,'INVALID_BACKTEST',e.message)
      throw e
    }
  })
}
