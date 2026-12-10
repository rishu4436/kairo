import assert from 'node:assert/strict'
import test from 'node:test'
import { AnalyticsInputError, calculateIndicators, compareSeries, portfolioPerformance, runBacktest } from '../dist/index.js'

const step = 60_000
const prices = (...values) => values.map((close, i) => makeBar(i, close, close))
function makeBar(i, open, close) {
  return { timeMs: i * step, open: String(open), high: String(Math.max(open, close)), low: String(Math.min(open, close)), close: String(close), volume: '20' }
}
function history(candles, changes = {}) {
  return { assetId: 'synthetic-asset', currency: 'USD', source: 'synthetic-test', intervalMs: step,
    startMs: 0, endMs: candles.length * step, asOfMs: candles.length * step, candles, ...changes }
}
const config = { fastPeriod: 1, slowPeriod: 2, initialCash: '100', feeBps: 0, slippageBps: 0 }
const closeTo = (actual, expected, precision = 1e-8) => assert.ok(
  actual !== null && Math.abs(Number(actual) - expected) < precision, `expected ${actual} near ${expected}`)

test('golden values for a linear series and SMA-seeded MACD', () => {
  const candles = prices(...Array.from({ length: 201 }, (_, i) => i + 1))
  const {points, coverage} = calculateIndicators(history(candles))
  assert.equal(coverage.complete, true)
  assert.equal(points[18].sma20, null)
  assert.equal(points[19].sma20, '10.5')
  assert.equal(points[200].ema200, '101.5')
  assert.equal(points[200].sma50, '176.5')
  assert.equal(points[199].ema20, '190.5')
  assert.equal(points[13].rsi14, null)
  assert.equal(points[14].rsi14, '100')
  closeTo(points[13].atr14, 13/14)
  closeTo(points[19].bollinger.upper, 10.5 + 2*Math.sqrt(33.25))
  assert.deepEqual(points[25].macd, {line:'7', signal:null, histogram:null})
  assert.deepEqual(points[33].macd, {line:'7', signal:'7', histogram:'0'})
  assert.equal(points[20].relativeVolume20,'1')
})
test('Wilder RSI matches its 14-change seed and later recurrence', () => {
  const candles=prices(44.34,44.09,44.15,43.61,44.33,44.83,45.1,45.42,45.84,46.08,45.89,46.03,45.61,46.28,46.28,46)
  const { points } = calculateIndicators(history(candles))
  closeTo(points[14].rsi14, 70.464135021097)
  closeTo(points[15].rsi14, 66.249618553555)
})
test('flat series gives neutral RSI and missing volume restarts only volume warmup', () => {
  const candles = prices(...Array(42).fill(2))
  candles[20].volume = null
  const { points } = calculateIndicators(history(candles))
  assert.equal(points[19].rsi14, '50')
  assert.deepEqual(points[19].bollinger, {middle:'2',lower:'2',upper:'2'})
  assert.equal(points[20].ema20, '2')
  assert.equal(points[39].meanVolume20, null)
  assert.equal(points[40].meanVolume20, '20')
})
test('duplicates canonicalized, conflict discarded, gap resets signal history', () => {
  const candles = prices(...Array.from({ length: 40 }, (_, i) => 1+i))
  const clean = history(candles)
  const noisy = history([...candles].reverse().concat({...candles[15], volume:'20.0'}), {endMs:clean.endMs, asOfMs:clean.asOfMs})
  assert.deepEqual(calculateIndicators(noisy).points, calculateIndicators(clean).points)
  assert.equal(calculateIndicators(noisy).coverage.duplicateBars, 1)
  const corrupt = {...noisy, candles:[...noisy.candles, makeBar(15,42,42)]}
  const result = calculateIndicators(corrupt)
  assert.deepEqual(result.coverage.conflictingTimestamps, [15*step])
  assert.equal(result.coverage.missingBars, 1)
  assert.equal(result.points.find(p => p.timeMs===34*step).sma20,null)
  assert.equal(result.points.find(p => p.timeMs===35*step).sma20,'26.5')
})
test('forming and future bars excluded even with extreme prices', () => {
  const h=history(prices(1,3,5,1000), {asOfMs: 3.5*step})
  const r=calculateIndicators(h)
  assert.equal(r.coverage.pendingBars,1)
  assert.equal(r.coverage.missingBars,0)
  assert.equal(r.points.at(-1).timeMs,2*step)
  assert.equal(runBacktest(h,config).reason,'INCOMPLETE_HISTORY')
})
test('invalid grid, OHLC envelopes, decimal input and oversized requests reject', () => {
  const a = prices(1,2,3)
  for (const candle of [{...a[0], timeMs: 1}, {...a[0],low:'2'}, {...a[0],volume:'-1'}, {...a[0],close:3}]) {
    assert.throws(()=>calculateIndicators(history([candle,...a.slice(1)])), AnalyticsInputError)
  }
  assert.throws(()=>calculateIndicators(history(a,{endMs:10001*step})), AnalyticsInputError)
})
test('pivot levels appear only after confirmation and never span missing bars', () => {
  const h=history(prices(2,3,5,3,2,3,5,3,2))
  const r=calculateIndicators(h)
  assert.deepEqual(r.levels.find(l=>l.type==='resistance'),{type:'resistance',low:'5',high:'5',touches:2,asOfMs:9*step})
  assert.deepEqual(calculateIndicators({...h,asOfMs:4*step}).levels,[])
  const gapped=calculateIndicators({...h,candles:h.candles.filter(x=>x.timeMs!==1*step)})
  assert.equal(gapped.levels.find(l=>l.type==='resistance').touches,1)
})
test('signal executes at following open, successive fills exhaust neither cash nor unowned shares', () => {
  const h=history([makeBar(0,1,1),makeBar(1,1,3),makeBar(2,10,5),makeBar(3,2,2),makeBar(4,1,1)])
  const r=runBacktest(h,config)
  assert.equal(r.status,'complete')
  assert.deepEqual(r.trades.map(t=>[t.timeMs,t.side,t.price,t.quantity]),[[2*step,'buy','10','10'],[4*step,'sell','1','10']])
  assert.equal(r.summary.realizedPnl,'-90')
  assert.equal(r.summary.cash,'10')
  assert.equal(r.summary.maxDrawdownRatio,'0.9')
  assert.equal(r.summary.benchmarkReturnRatio,'0')
  const marked=runBacktest({...h,endMs:3*step,asOfMs:3*step},config)
  assert.deepEqual(marked.trades,r.trades.slice(0,1))
  assert.deepEqual(marked.curve,r.curve.slice(0,3))
  assert.equal(marked.summary.unrealizedPnl,'-50')
})
test('fees are paid at entry and exit and slippage worsens both sides', () => {
  const h=history([makeBar(0,100,100),makeBar(1,100,110),makeBar(2,100,90),makeBar(3,150,150)])
  const r=runBacktest(h,{...config,initialCash:'101',feeBps:100})
  assert.equal(r.trades[0].quantity,'1')
  assert.equal(r.summary.totalFees,'2.5')
  assert.equal(r.summary.endingEquity,'148.5')
  assert.equal(r.summary.realizedPnl,'47.5')
  const slip=runBacktest(h,{...config,slippageBps:100})
  assert.equal(slip.trades[0].price,'101')
  assert.equal(slip.trades[1].price,'148.5')
  assert.ok(slip.trades.every(t=>Number(t.quantity)>0))
})
test('fingerprints reproducible across ordering and formatting and sensitive to data and strategy changes', () => {
  const h=history(prices(1,2,3,4))
  const r=runBacktest(h,config)
  const reordered=runBacktest({...h,candles:[...h.candles].reverse()},config)
  assert.deepEqual(r,reordered)
  const other=runBacktest(h,{...config,initialCash:'75'})
  assert.notEqual(other.inputFingerprint,r.inputFingerprint)
  assert.equal(other.datasetFingerprint,r.datasetFingerprint)
  assert.equal(runBacktest(h,{...config,initialCash:'100.00'}).inputFingerprint,r.inputFingerprint)
  assert.notEqual(runBacktest(history(prices(1,2,3,5)),config).datasetFingerprint,r.datasetFingerprint)
  const missing = runBacktest({...h,candles:h.candles.slice(1)},config)
  assert.equal(missing.reason, 'INCOMPLETE_HISTORY')
  assert.equal('trades' in missing,false)
  assert.equal(runBacktest(history(prices(1,2)),config).reason,'INSUFFICIENT_HISTORY')
})
test('compares common timestamps and currencies with matched baselines and sample volatility', () => {
  const a=history(prices(10,20,10))
  const b=history(prices(5,5,5),{assetId:'other'})
  const r=compareSeries(a,b)
  assert.deepEqual(r.normalized.map(x=>[x.left,x.right]),[['100','100'],['200','100'],['100','100']])
  assert.equal(r.leftStats.maxDrawdownRatio,'0.5')
  closeTo(r.leftStats.volatilityPerBar,Math.sqrt(2)*Math.log(2))
  assert.equal(compareSeries(a,{...b,candles:b.candles.slice(1)}).status,'unavailable')
  assert.throws(()=>compareSeries(a,{...b,currency:'EUR'}),AnalyticsInputError)
  assert.throws(()=>compareSeries(a,{...b,endMs:2*step}),AnalyticsInputError)
})
test('portfolio excludes external flows from PnL and chain-links successive subperiod returns', () => {
  const input={currency:'USD',flowsComplete:true,snapshots:[
    {timeMs:0,valueBeforeFlow:'0',externalFlow:'100'},
    {timeMs:5,valueBeforeFlow:'110',externalFlow:'100'},
    {timeMs:10,valueBeforeFlow:'189',externalFlow:'-10'}]}
  const r=portfolioPerformance(input)
  assert.equal(r.pnl,'-11')
  assert.equal(r.subsequentExternalFlows,'90')
  assert.equal(r.timeWeightedReturnRatio,'-0.01')
  assert.equal(r.curve[2].afterFlowValue,'179')
  assert.equal(portfolioPerformance({...input,flowsComplete:false}).status,'unavailable')
  assert.throws(()=>portfolioPerformance({...input,snapshots:[...input.snapshots].reverse()}),AnalyticsInputError)
})
test('zero starting capital leaves relative performance unknown; net PnL stays exact', () => {
  const r=portfolioPerformance({currency:'USD',flowsComplete:true,snapshots:[
    {timeMs:0,valueBeforeFlow:'0',externalFlow:'0'},
    {timeMs:1,valueBeforeFlow:'0',externalFlow:'9007199254740993.000001'},
    {timeMs:2,valueBeforeFlow:'9007199254740993.000002',externalFlow:'0'}]})
  assert.equal(r.pnl,'0.000001')
  assert.equal(r.timeWeightedReturnRatio,null)
})
