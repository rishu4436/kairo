import { D, out, prepare, sourceOf } from './history.ts'
import type { Bar, Dec, History } from './history.ts'

export class Mean {
  private readonly ring: Dec[] = []
  private index = 0
  private sum = new D(0)
  constructor(private readonly period: number) {}

  add(x: Dec): Dec | null {
    if (this.ring.length === this.period) this.sum = this.sum.minus(this.ring[this.index])
    this.sum = this.sum.plus(x)
    this.ring[this.index] = x
    this.index = (this.index + 1) % this.period
    return this.ring.length === this.period ? this.sum.div(this.period) : null
  }
}

class Smoothed {
  private readonly seed: Mean
  private value: Dec | null = null
  private readonly weight: Dec
  constructor(period: number, wilder = false) {
    this.seed = new Mean(period)
    this.weight = wilder ? new D(1).div(period) : new D(2).div(period + 1)
  }

  add(x: Dec): Dec | null {
    this.value = this.value == null ? this.seed.add(x) : this.value.plus(this.weight.times(x.minus(this.value)))
    return this.value
  }
}

const optional = (v: Dec | null) => v == null ? null : out(v)

class IndicatorState {
  private previous: Bar | null = null
  private readonly sma = [20, 50, 200].map(p => new Mean(p))
  private readonly ema = [20, 50, 200].map(p => new Smoothed(p))
  private readonly squares = new Mean(20)
  private volume = new Mean(20)
  private readonly gains = new Smoothed(14, true)
  private readonly losses = new Smoothed(14, true)
  private readonly ranges = new Smoothed(14, true)
  private readonly fast = new Smoothed(12)
  private readonly slow = new Smoothed(26)
  private readonly signal = new Smoothed(9)

  add(bar: Bar, intervalMs: number) {
    const previous = this.previous
    this.previous = bar
    const [sma20, sma50, sma200] = this.sma.map(m => m.add(bar.close))
    const [ema20, ema50, ema200] = this.ema.map(m => m.add(bar.close))
    const squares = this.squares.add(bar.close.pow(2))
    const width = sma20 && squares && D.max(0, squares.minus(sma20.pow(2))).sqrt().times(2)
    const delta = previous && bar.close.minus(previous.close)
    const gain = delta && this.gains.add(D.max(0, delta))
    const loss = delta && this.losses.add(D.max(0, delta.neg()))
    let rsi14: string | null = null
    if (gain && loss) {
      const change = gain.plus(loss)
      rsi14 = change.isZero() ? '50' : out(gain.div(change).times(100))
    }
    let range = bar.high.minus(bar.low)
    if (previous) range = D.max(range, bar.high.minus(previous.close).abs(), bar.low.minus(previous.close).abs())
    const fast = this.fast.add(bar.close)
    const slow = this.slow.add(bar.close)
    const line = fast && slow && fast.minus(slow)
    const signal = line && this.signal.add(line)

    if (bar.volume == null) this.volume = new Mean(20)
    const meanVolume = bar.volume && this.volume.add(bar.volume)
    return {
      timeMs: bar.timeMs, closedAtMs: bar.timeMs + intervalMs,
      sma20: optional(sma20), sma50: optional(sma50), sma200: optional(sma200),
      ema20: optional(ema20), ema50: optional(ema50), ema200: optional(ema200),
      rsi14, atr14: optional(this.ranges.add(range)),
      macd: line && { line: out(line), signal: optional(signal), histogram: optional(signal && line.minus(signal)) },
      bollinger: sma20 && width && { middle: out(sma20), upper: out(sma20.plus(width)), lower: out(sma20.minus(width)) },
      meanVolume20: optional(meanVolume),
      relativeVolume20: meanVolume && !meanVolume.isZero() && bar.volume ? out(bar.volume.div(meanVolume)) : null,
    }
  }
}

interface Pivot {
  type: 'support' | 'resistance'
  price: Dec
  confirmedAtMs: number
}

function levels(bars: Bar[], intervalMs: number) {
  const pivots: Pivot[] = []
  for (let i = 2; i < bars.length - 2; i++) {
    const window = bars.slice(i - 2, i + 3)
    if (window[4].timeMs - window[0].timeMs !== intervalMs * 4) continue
    const others = [window[0], window[1], window[3], window[4]]
    const center = bars[i]
    const confirmedAtMs = window[4].timeMs + intervalMs
    if (others.every(x => center.high.gt(x.high))) pivots.push({ type: 'resistance', price: center.high, confirmedAtMs })
    if (others.every(x => center.low.lt(x.low))) pivots.push({ type: 'support', price: center.low, confirmedAtMs })
  }
  pivots.sort((a,b) => a.type.localeCompare(b.type) || a.price.cmp(b.price))
  const bands: Array<{ type: Pivot['type']; low: string; high: string; touches: number; asOfMs: number }> = []
  for (const pivot of pivots) {
    const band = bands[bands.length - 1]
    if (band?.type === pivot.type && pivot.price.lte(new D(band.low).times('1.005'))) {
      band.high = out(pivot.price)
      band.touches++
      band.asOfMs = Math.max(band.asOfMs, pivot.confirmedAtMs)
    } else {
      bands.push({ type: pivot.type, low: out(pivot.price), high: out(pivot.price), touches: 1, asOfMs: pivot.confirmedAtMs })
    }
  }
  return bands
}

export function calculateIndicators(history: History) {
  const { bars, coverage } = prepare(history)
  let state = new IndicatorState()
  let lastTime: number | null = null
  const points = bars.map(bar => {
    if (lastTime != null && bar.timeMs - lastTime !== history.intervalMs) state = new IndicatorState()
    lastTime = bar.timeMs
    return state.add(bar, history.intervalMs)
  })
  return { ...sourceOf(history), coverage, points, levels: levels(bars, history.intervalMs) }
}
