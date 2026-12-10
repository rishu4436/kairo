import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js'
import { AnalyticsInputError, D, decimal, integer, out, prepare, sourceOf } from './history.ts'
import type { Dec, History } from './history.ts'
import { Mean } from './indicators.ts'

export interface BacktestConfig {
  initialCash: string
  fastPeriod: number
  slowPeriod: number
  feeBps: number
  slippageBps: number
}

export interface ModelTrade {
  timeMs: number
  signalClosedAtMs: number
  side: 'buy' | 'sell'
  price: string
  quantity: string
  gross: string
  fee: string
}

export interface EquityPoint {
  timeMs: number
  equity: string
  benchmark: string
}

function hash(data: unknown) {
  return bytesToHex(sha256(utf8ToBytes(JSON.stringify(data))))
}

export function runBacktest(history: History, config: BacktestConfig) {
  integer(config.slowPeriod, 'slowPeriod', 2, 500)
  integer(config.fastPeriod, 'fastPeriod', 1, config.slowPeriod - 1)
  integer(config.feeBps, 'feeBps', 0, 9999)
  integer(config.slippageBps, 'slippageBps', 0, 9999)
  const initial = decimal(config.initialCash, 'initialCash')
  if (initial.isZero()) throw new AnalyticsInputError('Initial cash must be positive')
  const { coverage, bars } = prepare(history)
  const datasetFingerprint = hash([
    history.assetId, history.currency, history.source, history.startMs, history.endMs, history.intervalMs,
    bars.map(b => [b.timeMs, b.open.toFixed(), b.high.toFixed(), b.low.toFixed(), b.close.toFixed(), b.volume?.toFixed() ?? null]),
  ])
  const modelVersion = 'spot-sma-long-only-v1'
  const inputFingerprint = hash([datasetFingerprint, modelVersion, initial.toFixed(), config.fastPeriod,
    config.slowPeriod, config.feeBps, config.slippageBps])
  const base = { ...sourceOf(history), coverage, modelVersion, datasetFingerprint, inputFingerprint, assumptions: { ...config } }
  if (!coverage.complete || bars.length <= config.slowPeriod) {
    return { ...base, status: 'unavailable' as const,
      reason: coverage.complete ? 'INSUFFICIENT_HISTORY' as const : 'INCOMPLETE_HISTORY' as const }
  }

  const fast = new Mean(config.fastPeriod)
  const slow = new Mean(config.slowPeriod)
  const feeRate = new D(config.feeBps).div(10000)
  const slip = new D(config.slippageBps).div(10000)
  function purchase(cash: Dec, open: Dec) {
    const price = open.times(slip.plus(1))
    const quantity = cash.div(price.times(feeRate.plus(1))).toDecimalPlaces(18, D.ROUND_DOWN)
    const gross = quantity.times(price)
    const fee = gross.times(feeRate)
    return { price, quantity, gross, fee, remainingCash: cash.minus(gross.plus(fee)) }
  }

  const benchmark = purchase(initial, bars[0].open)
  const trades: ModelTrade[] = []
  const curve: EquityPoint[] = []
  let cash = initial
  let quantity = new D(0)
  let holdingCost = new D(0)
  let realized = new D(0)
  let fees = new D(0)
  let grossTurnover = new D(0)
  let peak = initial
  let maxDrawdown = new D(0)
  let equity = initial
  let desired: boolean | null = null

  for (const bar of bars) {
    // The signal was calculated at the prior close. This open is the first modeled fill.
    if (desired === true && quantity.isZero()) {
      const buy = purchase(cash, bar.open)
      if (buy.quantity.gt(0)) {
        quantity = buy.quantity
        holdingCost = buy.gross.plus(buy.fee)
        cash = buy.remainingCash
        fees = fees.plus(buy.fee)
        grossTurnover = grossTurnover.plus(buy.gross)
        trades.push({ timeMs: bar.timeMs, signalClosedAtMs: bar.timeMs, side: 'buy',
          price: out(buy.price), quantity: out(quantity), gross: out(buy.gross), fee: out(buy.fee) })
      }
    } else if (desired === false && quantity.gt(0)) {
      const price = bar.open.times(new D(1).minus(slip))
      const gross = quantity.times(price)
      const fee = gross.times(feeRate)
      const proceeds = gross.minus(fee)
      cash = cash.plus(proceeds)
      realized = realized.plus(proceeds.minus(holdingCost))
      fees = fees.plus(fee)
      grossTurnover = grossTurnover.plus(gross)
      trades.push({ timeMs: bar.timeMs, signalClosedAtMs: bar.timeMs, side: 'sell',
        price: out(price), quantity: out(quantity), gross: out(gross), fee: out(fee) })
      quantity = new D(0)
      holdingCost = new D(0)
    }

    equity = cash.plus(quantity.times(bar.close))
    peak = D.max(peak, equity)
    maxDrawdown = D.max(maxDrawdown, peak.minus(equity).div(peak))
    curve.push({ timeMs: bar.timeMs + history.intervalMs, equity: out(equity),
      benchmark: out(benchmark.remainingCash.plus(benchmark.quantity.times(bar.close))) })
    const fastValue = fast.add(bar.close)
    const slowValue = slow.add(bar.close)
    desired = fastValue && slowValue ? fastValue.gt(slowValue) : null
  }
  return { ...base, status: 'complete' as const, curve, trades, summary: {
    endingEquity: out(equity), cash: out(cash), assetQuantity: out(quantity), totalFees: out(fees),
    realizedPnl: out(realized), unrealizedPnl: out(equity.minus(cash).minus(holdingCost)),
    returnRatio: out(equity.div(initial).minus(1)), maxDrawdownRatio: out(maxDrawdown),
    grossTurnoverOverInitialEquity: out(grossTurnover.div(initial)),
    benchmarkReturnRatio: out(benchmark.remainingCash.plus(benchmark.quantity.times(bars[bars.length - 1].close)).div(initial).minus(1)),
  } }
}
