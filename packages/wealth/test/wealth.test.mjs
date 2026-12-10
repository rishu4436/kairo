import assert from 'node:assert/strict'
import test from 'node:test'
import {valuePortfolio, projectCapital, exitRequest, evaluateExit, comparableRates} from '../index.ts'

const now = Date.parse('2026-12-10T12:00:00Z')
const scope = {mode:'DEMO',accountId:'guest-a',epoch:2}
const observation = {source:'CoinGecko',asOf:'2026-12-10T11:59:00Z',expiresAt:'2026-12-10T12:01:00Z'}
const position = (id,kind,units,usd) => ({id,scope,mint:id,symbol:id,kind,units,decimals:6,
  price:usd == null ? null : {...observation,usd}})

test('portfolio keeps debts signed and unknown marks out of net worth', () => {
  const holdings = [position('asset','spot','10','2'),position('debt','borrow','3','2')]
  assert.equal(valuePortfolio(scope,holdings,now).netWorthUsd,'14')
  assert.equal(valuePortfolio(scope,holdings,now).debtUsd,'6')
  const unknown = valuePortfolio(scope,[...holdings,position('unpriced','spot','1',null)],now)
  assert.equal(unknown.netWorthUsd,null)
  assert.equal(unknown.pricedNetUsd,'14')
  assert.throws(()=>valuePortfolio({...scope,accountId:'guest-b'},holdings,now),/scope/i)
})

test('receipt positions do not double count their underlying asset', () => {
  const primary=position('deposit','savings','5','1')
  const receipt={...position('receipt','spot','5','1'),representedBy:'deposit'}
  assert.equal(valuePortfolio(scope,[primary,receipt],now).netWorthUsd,'5')
  assert.throws(()=>valuePortfolio(scope,[receipt],now),/receipt/i)
})

test('exit estimate requires matching size, scope and current quote', () => {
  const request=exitRequest(position('asset','spot','1.5','2'),50)
  assert.equal(request.inputBaseUnits,'750000')
  const quote={...request,outputMint:'USDC',outputSymbol:'USDC',outputDecimals:6,
    outputBaseUnits:'1500000',minOutputBaseUnits:'1480000',fees:'0.01',observation}
  assert.equal(evaluateExit(request,quote,'USDC',now).minimum,'1.48')
  assert.throws(()=>evaluateExit(request,{...quote,inputBaseUnits:'1'},'USDC',now),/match/i)
  assert.throws(()=>evaluateExit(request,quote,'USDC',now+60_000),/expired/i)
})

test('rate comparison only accepts like products with fresh observations', () => {
  const left={id:'a',venue:'A',kind:'savings',mint:'USDC',symbol:'USDC',annualRatePct:'5.2',basis:'APY',
    liquidityUnits:null,exitDelay:null,fees:null,risks:[],observation}
  const right={...left,id:'b',venue:'B',annualRatePct:'4.75'}
  assert.equal(comparableRates(left,right,now).differencePercentagePoints,'0.45')
  assert.throws(()=>comparableRates(left,{...right,basis:'APR'},now),/same product/i)
  assert.throws(()=>comparableRates(left,right,now+60_000),/Fresh observations/i)
})

test('capital scenarios expose the input assumptions without implying a quoted yield', () => {
  const result=projectCapital({principal:'1000',days:365,annualRatePct:'10',basis:'APR',fee:'5',assetShockPct:'-20',side:'supply'})
  assert.equal(result.scenarioValueUsd,'875.000000')
  assert.throws(()=>projectCapital({principal:'1000',days:365,annualRatePct:'-1',basis:'APR',fee:'0',assetShockPct:'0',side:'borrow'}),/rate/i)
})
