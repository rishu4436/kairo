import type {FastifyInstance,FastifyRequest} from 'fastify'
import {USDC_MINT,type DemoEngine} from '@kairo/demo-engine'
import {answerEve,EveDrafts,validateEveQuery,type EveQuery,type Market,type Scope} from '../../../packages/eve/index.mjs'
import {ApiError} from './errors.ts'
import type {Markets} from './markets.ts'

export async function registerEve(app:FastifyInstance,demo:DemoEngine,markets:Markets,bearer:(req:FastifyRequest)=>string) {
  const drafts=new EveDrafts()
  async function context(req:FastifyRequest,mode:'DEMO'|'LIVE') {
    if (mode==='DEMO' && req.headers.authorization) {
      const account=await demo.account(bearer(req))
      const scope:Scope={mode,access:'GUEST',accountId:account.id,subjectId:account.id+'/'+account.epoch}
      return {scope,account}
    }
    const scope:Scope={mode,access:'PUBLIC',accountId:null,subjectId:null}
    return {scope,account:null}
  }
  const queryBody={type:'object',additionalProperties:false,required:['mode','text'],properties:{
    mode:{enum:['DEMO','LIVE']},text:{type:'string',minLength:1,maxLength:1024},locale:{enum:['en','hi']},
    timeframe:{enum:['24h']},assetId:{type:'string',pattern:'^[a-z0-9][a-z0-9._-]{0,95}$'},
    draft:{type:'object',additionalProperties:false,required:['from','to','amount'],properties:{from:{enum:['USDC']},to:{enum:['SOL']},amount:{type:'string',maxLength:40}}}
  }}
  app.post<{Body:EveQuery}>('/v1/eve/query',{schema:{body:queryBody}},async req=>{
    const query=validateEveQuery(req.body)
    const {scope,account}=await context(req,query.mode)
    let market:Market|null=null
    if (query.action==='stress'||query.action==='market') {
      const id=query.assetId??'solana'
      try {
        const result=await markets.listings(1,[id])
        const row=result.items.find(a=>a.id===id)
        if (row?.priceUsd && row.asOf) market={assetId:row.id,symbol:row.symbol,priceUsd:row.priceUsd,
          change24hPct:row.change24hPct,asOf:row.asOf,source:'CoinGecko',sourceUrl:result.sourceUrl}
      } catch(e) { if (!(e instanceof ApiError)) throw e }
    }
    const balance=account?.balances.find(b=>b.mint===USDC_MINT)
    const cash=(balance?.amountBaseUnits??'0').padStart(7,'0')
    const portfolio=account?{mode:account.mode,subjectId:scope.subjectId!,accountId:account.id,
      cashUsdc:cash.slice(0,-6)+'.'+cash.slice(-6),asOf:new Date().toISOString(),assetCount:account.balances.length}:null
    return {requestId:req.id,data:answerEve({query:req.body,scope,portfolio,market,drafts})}
  })
  app.get<{Params:{id:string}}>('/v1/eve/drafts/:id',{schema:{params:{type:'object',properties:{id:{type:'string',format:'uuid'}},required:['id']}}},async req=>{
    const {scope}=await context(req,'DEMO')
    return {requestId:req.id,data:drafts.review(req.params.id,scope)}
  })
}
