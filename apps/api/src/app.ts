import Fastify, {type FastifyError,type FastifyRequest} from 'fastify'
import rateLimit from '@fastify/rate-limit'
import swagger from '@fastify/swagger'
import { Redis } from 'ioredis'
import pg from 'pg'
import {DemoEngine, DemoError, SOL_MINT, USDC_MINT} from '@kairo/demo-engine'
import type {Config} from './config.ts'
import {ApiError} from './errors.ts'
import {Markets} from './markets.ts'
import {registerProtection} from '../../../packages/protection/routes.mjs'
import {registerSolanaRead} from '../../../packages/solana-read/routes.mjs'
import {registerAnalytics} from './analytics.ts'
import {EveError} from '../../../packages/eve/index.mjs'
import {registerEve} from './eve.ts'

const uuid = {type:'string',format:'uuid'}
const uint = {type:'string',pattern:'^[1-9][0-9]{0,37}$'}
const assetId = {type:'string',pattern:'^[a-z0-9][a-z0-9._-]{0,95}$'}
const epochFields = {mode:{type:'string',const:'DEMO'},expectedEpoch:{type:'integer',minimum:0,maximum:2147483647}}
const mint = {type:'string',enum:[SOL_MINT,USDC_MINT]}
const auth = [{guest:[]}]
const secure = {security:auth}
const object = (properties:Record<string,unknown>, required:string[] = Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required})
const quoteSchema=object({...epochFields,inputMint:mint,outputMint:mint,amountBaseUnits:uint,slippageBps:{type:'integer',minimum:0,maximum:1000}})
const fillSchema=object({...epochFields,quoteId:uuid,idempotencyKey:{type:'string',minLength:1,maxLength:128},minOutputBaseUnits:uint})
const resetSchema=object({...epochFields,idempotencyKey:{type:'string',minLength:1,maxLength:128}})
const queryMarkets=object({
  page:{type:'integer',minimum:1,maximum:100},
  ids:{type:'string',pattern:'^[a-z0-9][a-z0-9._-]{0,95}(,[a-z0-9][a-z0-9._-]{0,95}){0,49}$'}
},[])
type Epoch={mode:'DEMO';expectedEpoch:number}
type Quote=Epoch & {inputMint:string;outputMint:string;amountBaseUnits:string;slippageBps:number}
type Fill=Epoch & {idempotencyKey:string;quoteId:string;minOutputBaseUnits:string}
type Reset=Epoch & {idempotencyKey:string}
export function token(req:FastifyRequest) {
  const header=req.headers.authorization
  if (!header || !/^Bearer [A-Za-z0-9_:.=-]{20,256}$/i.test(header)) throw new ApiError(401,'UNAUTHORIZED','A valid guest bearer token is required.')
  return header.slice(7)
}

export async function buildApp(config:Config,fetcher:typeof fetch=fetch,keyPrefix='') {
  const redis=new Redis(config.redisUrl,{keyPrefix,maxRetriesPerRequest:1,connectTimeout:3000,commandTimeout:3000,lazyConnect:true})
  redis.on('error',()=>{/* Client errors are reported through typed HTTP responses and readiness. */})
  const pool=new pg.Pool({connectionString:config.databaseUrl,max:10,connectionTimeoutMillis:5000})
  pool.on('error',()=>{console.error('A database connection was lost.')})
  const demo=new DemoEngine(pool)
  const markets=new Markets(redis,config,fetcher)
  const app=Fastify({logger:false,bodyLimit:16*1024,requestTimeout:20_000,ajv:{customOptions:{removeAdditional:false}}})
  const envlp=<T>(req:FastifyRequest,data:T)=>({requestId:req.id,data})
  app.addHook('onClose',async()=>{redis.disconnect(); await pool.end()})
  app.addHook('onSend',async(req,reply)=>{
    reply.header('x-request-id',req.id)
    reply.header('cache-control','no-store')
    reply.header('x-content-type-options','nosniff')
  })
  try {
    await redis.connect()
    await demo.migrate()
    await app.register(swagger,{openapi:{openapi:'3.1.0',info:{title:'KAIRO API',version:'0.1.0'},
      components:{securitySchemes:{guest:{type:'http',scheme:'bearer'}}}}})
    await app.register(rateLimit,{max:120,timeWindow:'1 minute',redis,nameSpace:'kairo:ingress:',skipOnError:false})
    app.setErrorHandler((e:FastifyError,req,reply)=>{
      if (e instanceof DemoError || e instanceof ApiError || e instanceof EveError || (['LIMIT_REACHED','INVALID_REQUEST','UNAUTHORIZED'].includes(e.code) && e.statusCode && [400,401,409].includes(e.statusCode))) {
        reply.status(e.statusCode ?? 503).send({requestId:req.id,error:{code:e.code,message:e.message}})
      } else if (e.statusCode===429) {
        reply.status(429).send({requestId:req.id,error:{code:'REQUEST_LIMIT',message:'Too many requests. Retry shortly.'}})
      } else if (e.statusCode && e.statusCode>=400 && e.statusCode<500) {
        reply.status(e.statusCode ?? 503).send({requestId:req.id,error:{code:'INVALID_REQUEST',message:'The request does not match this endpoint.'}})
      } else {
        reply.status(503).send({requestId:req.id,error:{code:'SERVICE_UNAVAILABLE',message:'A required service is unavailable.'}})
      }
    })
    app.setNotFoundHandler((req,reply)=>reply.code(404).send({requestId:req.id,error:{code:'NOT_FOUND',message:'Unknown endpoint.'}}))
    app.get('/v1/health',async req=>envlp(req,{status:'ok'}))
    app.get('/v1/ready',async req=>{
      await Promise.all([pool.query('SELECT 1'),redis.ping()])
      return envlp(req,{database:'ready',cache:'ready'})
    })
    app.get('/v1/capabilities',async req=>envlp(req,{
      markets:{provider:'CoinGecko',credentialConfigured:Boolean(config.key),coverage:'Provider access verified per request'},
      demo:{startingAsset:'USDC',startingBaseUnits:'10000000000',spotMints:[SOL_MINT,USDC_MINT]},
      live:{executionEnabled:false}
    }))
    app.get('/v1/openapi.json',{schema:{hide:true}},async()=>app.swagger())
    app.get<{Querystring:{page?:number;ids?:string}}>('/v1/markets',{schema:{querystring:queryMarkets}},async req=>{
      if (req.query.ids && req.query.page && req.query.page!==1) throw new ApiError(400,'INVALID_PAGE','Use page one when requesting specific asset IDs.')
      return envlp(req,await markets.listings(req.query.page??1,req.query.ids?.split(',')))
    })
    const assetParams=object({id:assetId})
    app.get<{Params:{id:string}}>('/v1/markets/:id',{schema:{params:assetParams}},async req=>{
      const {items,nextPage:_,...meta}=await markets.listings(1,[req.params.id])
      const item=items.find(a=>a.id===req.params.id)
      if (!item) throw new ApiError(404,'ASSET_UNAVAILABLE','CoinGecko has no market record for this asset.')
      return envlp(req,{item,...meta})
    })
    app.get<{Params:{id:string};Querystring:{days?:number}}>('/v1/markets/:id/candles',{
      schema:{params:assetParams,querystring:object({days:{type:'integer',enum:[1,7,14,30,90,180,365]}},[])}
    },async req=>envlp(req,await markets.candles(req.params.id,req.query.days??7)))
    app.post('/v1/demo/guest',{config:{rateLimit:{max:8,timeWindow:'1 minute'}}},async(req,reply)=>{
      const result=await demo.createGuest()
      reply.code(201)
      return envlp(req,result)
    })
    app.get('/v1/demo/account',{schema:secure},async req=>envlp(req,await demo.account(token(req))))
    app.get<{Querystring:{before?:string;limit?:number}}>('/v1/demo/history',{
      schema:{...secure,querystring:object({before:{type:'string',maxLength:256},limit:{type:'integer',minimum:1,maximum:100}},[])}
    },async req=>envlp(req,await demo.history(token(req),req.query)))
    app.post<{Body:Quote}>('/v1/demo/quote',{schema:{...secure,body:quoteSchema}},async req=>{
      const bearer=token(req)
      await demo.account(bearer)
      const order=req.body
      if (order.inputMint===order.outputMint) throw new ApiError(400,'UNSUPPORTED_PAIR','Choose two different supported assets.')
      const data=await markets.listings(1,['solana','usd-coin'])
      if (data.freshness!=='fresh') throw new ApiError(409,'STALE_MARKET_DATA','A fresh market observation is required to simulate a fill.')
      function price(mint:string) {
        const row=data.items.find(a=>a.id===(mint===SOL_MINT?'solana':'usd-coin'))
        if (!row?.priceUsd || !row.asOf) throw new ApiError(503,'MISSING_MARKET_DATA','A current price is required for each asset.')
        return {mint,usdPrice:row.priceUsd,asOf:row.asOf}
      }
      return envlp(req,await demo.quote(bearer,order,{kind:'reference',source:'CoinGecko',sourceUrl:data.sourceUrl,
        observedAt:data.observedAt,input:price(order.inputMint),output:price(order.outputMint)}))
    })
    app.post<{Body:Fill}>('/v1/demo/fill',{schema:{...secure,body:fillSchema}},async req=>envlp(req,await demo.fill(token(req),req.body)))
    app.post<{Body:Reset}>('/v1/demo/reset',{schema:{...secure,body:resetSchema}},async req=>envlp(req,await demo.reset(token(req),req.body)))
    app.post('/v1/auth/logout',{schema:secure},async(req,reply)=>{await demo.revoke(token(req));return reply.code(204).send()})
    await registerProtection(app,{pool,authenticate:async (req:FastifyRequest)=>(await demo.account(token(req))).id})
    await registerEve(app,demo,markets,token)
    await registerSolanaRead(app,{rpcUrl:process.env.SOLANA_RPC_URL})
    registerAnalytics(app,markets)
    return {app,pool,redis,markets,demo}
  } catch(e) {
    await app.close()
    throw e
  }
}
