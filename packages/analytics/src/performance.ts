import { AnalyticsInputError, D, MAX_BARS, decimal, integer, out, prepare, sourceOf } from './history.ts'
import type { History } from './history.ts'

export function compareSeries(left: History, right: History) {
  for (const field of ['currency', 'startMs', 'endMs', 'intervalMs'] as const) {
    if (left[field] !== right[field]) throw new AnalyticsInputError(`Comparison requires matching ${field}`)
  }
  const a = prepare(left)
  const b = prepare(right)
  const base = {
    left: { ...sourceOf(left), coverage: a.coverage },
    right: { ...sourceOf(right), coverage: b.coverage },
  }
  if (!a.coverage.complete || !b.coverage.complete || a.bars.length < 2) {
    return { ...base, status: 'unavailable' as const, reason: 'INSUFFICIENT_COMPARABLE_HISTORY' as const }
  }
  const normalized = a.bars.map((bar, i) => ({
    timeMs: bar.timeMs + left.intervalMs, left: out(bar.close.div(a.bars[0].close).times(100)),
    right: out(b.bars[i].close.div(b.bars[0].close).times(100)),
  }))
  function stats(series: typeof a.bars) {
    let peak = series[0].close
    let drawdown = new D(0)
    let mean = new D(0)
    let sumSquares = new D(0)
    for (let i = 1; i < series.length; i++) {
      const close = series[i].close
      peak = D.max(peak, close)
      drawdown = D.max(drawdown, peak.minus(close).div(peak))
      const change = close.div(series[i - 1].close).ln()
      const delta = change.minus(mean)
      mean = mean.plus(delta.div(i))
      sumSquares = sumSquares.plus(delta.times(change.minus(mean)))
    }
    return {
      returnRatio: out(series[series.length - 1].close.div(series[0].close).minus(1)), maxDrawdownRatio: out(drawdown),
      volatilityPerBar: series.length < 3 ? null : out(D.max(0, sumSquares).div(series.length - 2).sqrt()),
    }
  }
  return { ...base, status: 'complete' as const, normalized, leftStats: stats(a.bars), rightStats: stats(b.bars) }
}

export interface FlowSnapshot {
  timeMs: number
  valueBeforeFlow: string
  externalFlow: string
}

export function portfolioPerformance(input: { currency: string; snapshots: readonly FlowSnapshot[]; flowsComplete: boolean }) {
  if (typeof input.currency !== 'string' || !input.currency.trim()) throw new AnalyticsInputError('Currency is required')
  if (!Array.isArray(input.snapshots) || input.snapshots.length > MAX_BARS) throw new AnalyticsInputError('Invalid snapshot count')
  if (!input.flowsComplete || input.snapshots.length < 2) {
    return { status: 'unavailable' as const, reason: 'INSUFFICIENT_FLOW_HISTORY' as const }
  }
  let previousTime = -1
  let previousAfter = new D(0)
  let growth = new D(1)
  let zeroDenominator = false
  let pnl = new D(0)
  let subsequentFlows = new D(0)
  const curve = input.snapshots.map(point => {
    integer(point.timeMs, 'snapshot.timeMs', 0, 8_640_000_000_000_000)
    if (point.timeMs <= previousTime) throw new AnalyticsInputError('Flow snapshots must be strictly ordered')
    const before = decimal(point.valueBeforeFlow, 'valueBeforeFlow')
    const flow = decimal(point.externalFlow, 'externalFlow', true)
    const after = before.plus(flow)
    if (after.lt(0)) throw new AnalyticsInputError('Flow exceeds portfolio value')
    if (previousTime >= 0) {
      pnl = pnl.plus(before.minus(previousAfter))
      subsequentFlows = subsequentFlows.plus(flow)
      if (previousAfter.isZero()) zeroDenominator = true
      else growth = growth.times(before.div(previousAfter))
    }
    previousTime = point.timeMs
    previousAfter = after
    return { timeMs: point.timeMs, afterFlowValue: out(after), returnRatio: zeroDenominator ? null : out(growth.minus(1)) }
  })
  return { status: 'complete' as const, currency: input.currency, pnl: out(pnl), subsequentExternalFlows: out(subsequentFlows),
    timeWeightedReturnRatio: zeroDenominator ? null : out(growth.minus(1)), curve }
}
