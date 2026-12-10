import { Decimal } from 'decimal.js'

export class AnalyticsInputError extends RangeError {}
export const D = Decimal.clone({ precision: 128, rounding: Decimal.ROUND_HALF_EVEN })
export type Dec = Decimal

export function decimal(input: string, label: string, signed = false): Dec {
  const pattern = signed ? /^-?(0|[1-9]\d{0,29})(\.\d{1,24})?$/ : /^(0|[1-9]\d{0,29})(\.\d{1,24})?$/
  if (typeof input !== 'string' || !pattern.test(input)) {
    throw new AnalyticsInputError(`${label} must be a plain decimal string with at most 30 integral and 24 fractional digits`)
  }
  return new D(input)
}

export function out(value: Dec): string {
  const rounded = value.toDecimalPlaces(24)
  return rounded.isZero() ? '0' : rounded.toFixed()
}

export function integer(input: number, label: string, min: number, max: number): void {
  if (!Number.isSafeInteger(input) || input < min || input > max) {
    throw new AnalyticsInputError(`${label} must be an integer between ${min} and ${max}`)
  }
}

export interface Candle {
  timeMs: number
  open: string
  high: string
  low: string
  close: string
  volume?: string | null
}

export interface History {
  assetId: string
  currency: string
  source: string
  intervalMs: number
  startMs: number
  endMs: number
  asOfMs: number
  candles: readonly Candle[]
}

export interface Coverage {
  expectedBars: number
  closedBars: number
  missingBars: number
  pendingBars: number
  duplicateBars: number
  conflictingTimestamps: number[]
  complete: boolean
}

export interface Bar {
  timeMs: number
  open: Dec
  high: Dec
  low: Dec
  close: Dec
  volume: Dec | null
}

export const MAX_BARS = 10_000

export function prepare(history: History): { bars: Bar[]; coverage: Coverage } {
  for (const field of ['assetId', 'currency', 'source'] as const) {
    if (typeof history[field] !== 'string' || !history[field].trim() || history[field].length > 512) {
      throw new AnalyticsInputError(`Invalid ${field}`)
    }
  }
  for (const field of ['startMs', 'endMs', 'asOfMs'] as const) {
    integer(history[field], field, 0, 8_640_000_000_000_000)
  }
  integer(history.intervalMs, 'intervalMs', 1, Number.MAX_SAFE_INTEGER)
  const expectedBars = (history.endMs - history.startMs) / history.intervalMs
  integer(expectedBars, 'number of bars in requested interval', 1, MAX_BARS)
  if (!Array.isArray(history.candles) || history.candles.length > MAX_BARS * 2) {
    throw new AnalyticsInputError('Invalid candle count')
  }
  const completedSlots = Math.max(0, Math.min(expectedBars, Math.floor((history.asOfMs - history.startMs) / history.intervalMs)))
  const byTime = new Map<number, Bar>()
  const conflicts = new Set<number>()
  let duplicateBars = 0
  for (const candle of history.candles) {
    integer(candle.timeMs, 'candle.timeMs', 0, Number.MAX_SAFE_INTEGER)
    const offset = candle.timeMs - history.startMs
    if (offset < 0 || offset >= completedSlots * history.intervalMs) continue
    if (offset % history.intervalMs !== 0) throw new AnalyticsInputError('Candle is off the requested time grid')
    const bar: Bar = {
      timeMs: candle.timeMs,
      open: decimal(candle.open, 'open'),
      high: decimal(candle.high, 'high'),
      low: decimal(candle.low, 'low'),
      close: decimal(candle.close, 'close'),
      volume: candle.volume == null ? null : decimal(candle.volume, 'volume'),
    }
    if (bar.low.isZero() || bar.low.gt(D.min(bar.open, bar.close)) || bar.high.lt(D.max(bar.open, bar.close))) {
      throw new AnalyticsInputError('Invalid OHLC price range')
    }
    const old = byTime.get(bar.timeMs)
    if (old) {
      duplicateBars++
      if (!old.open.eq(bar.open) || !old.high.eq(bar.high) || !old.low.eq(bar.low) ||
        !old.close.eq(bar.close) || old.volume?.toString() !== bar.volume?.toString()) conflicts.add(bar.timeMs)
    } else {
      byTime.set(bar.timeMs, bar)
    }
  }
  for (const time of conflicts) byTime.delete(time)
  const bars = [...byTime.values()].sort((a, b) => a.timeMs - b.timeMs)
  return { bars, coverage: {
    expectedBars, closedBars: bars.length, missingBars: completedSlots - bars.length,
    pendingBars: expectedBars - completedSlots, duplicateBars,
    conflictingTimestamps: [...conflicts].sort((a,b) => a-b), complete: bars.length === expectedBars,
  } }
}

export function sourceOf(history: History) {
  const { assetId, currency, source, startMs, endMs, intervalMs, asOfMs } = history
  return { assetId, currency, source, startMs, endMs, intervalMs, asOfMs }
}
