import { Decimal } from 'decimal.js'

// A position can contain a u64 token amount and an 18-decimal USD mark.
const D = Decimal.clone({ precision: 80, rounding: Decimal.ROUND_HALF_EVEN })
export type Mode = 'DEMO' | 'LIVE'
export type Kind = 'spot' | 'savings' | 'borrow' | 'staking' | 'vault' | 'rwa' | 'perpEquity'
export type Scope = { mode: Mode; accountId: string; epoch: number | null }
export type Observation = { source: string; sourceUrl?: string; asOf: string; expiresAt: string }
export type Price = Observation & { usd: string }
export type Position = {
  id: string
  scope: Scope
  mint: string
  symbol: string
  kind: Kind
  units: string
  decimals: number
  price: Price | null
  costBasisUsd?: string | null
  representedBy?: string
}
export function decimal(value: string) {
  if (typeof value !== 'string' || !/^-?(?:0|[1-9]\d{0,39})(?:\.\d{1,30})?$/.test(value)) {
    throw new Error('Enter a decimal amount with up to 40 integer and 30 fractional digits.')
  }
  return new D(value)
}
function magnitude(value: string) {
  const n = decimal(value)
  if (n.isNegative() && !n.isZero()) throw new Error('Enter a positive amount or zero.')
  return n
}
function checkTime(now: number) {
  if (!Number.isFinite(now)) throw new Error('Missing valuation timestamp.')
}
export function current(obs: Observation, now: number) {
  checkTime(now)
  const asOf = Date.parse(obs.asOf)
  const expiresAt = Date.parse(obs.expiresAt)
  return Boolean(obs.source.trim()) && Number.isFinite(asOf) && Number.isFinite(expiresAt) &&
    asOf <= now && expiresAt > now && expiresAt > asOf
}
function checkDecimals(decimals: number) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 30) throw new Error('Unsupported asset precision.')
}
function sameScope(left: Scope, right: Scope) {
  return left.mode === right.mode && left.accountId === right.accountId && left.epoch === right.epoch
}
function assertScope(scope: Scope) {
  if (!scope.accountId || (scope.mode === 'DEMO' ? !Number.isSafeInteger(scope.epoch) || scope.epoch! < 0 :
    scope.mode !== 'LIVE' || scope.epoch !== null)) throw new Error('Invalid financial account scope.')
}
export function fromBaseUnits(units: string, decimals: number) {
  checkDecimals(decimals)
  if (!/^(0|[1-9]\d{0,39})$/.test(units)) throw new Error('Invalid integer token amount.')
  return new D(units).div(new D(10).pow(decimals)).toFixed()
}
export type ValuedPosition = { position: Position; signedUsd: string | null; unrealizedPnlUsd: string | null }
export function valuePortfolio(scope: Scope, holdings: Position[], now: number) {
  checkTime(now)
  assertScope(scope)
  const index = new Map(holdings.map((p) => [p.id, p]))
  if (index.size !== holdings.length) throw new Error('Duplicate portfolio position.')
  const rows: ValuedPosition[] = []
  let grossAssets = new D(0), debts = new D(0), net = new D(0), missing = 0
  let deposited = new D(0), unpricedDeposits = 0, unpricedDebts = 0
  for (const p of holdings) {
    if (!p.id || !p.mint || !p.symbol || !sameScope(p.scope, scope)) throw new Error('Position scope or identity mismatch.')
    checkDecimals(p.decimals)
    const units = p.kind === 'perpEquity' ? decimal(p.units) : magnitude(p.units)
    if (units.decimalPlaces() > p.decimals) throw new Error('Quantity exceeds token precision.')
    if (p.representedBy) {
      const primary = index.get(p.representedBy)
      if (!primary || primary === p || primary.representedBy || !sameScope(primary.scope, scope)) {
        throw new Error('Unresolved receipt-token mapping.')
      }
      continue
    }
    if (units.isZero()) continue
    const isDeposit = p.kind === 'savings' || p.kind === 'staking' || p.kind === 'vault'
    const mark = p.price && current(p.price, now) ? magnitude(p.price.usd) : null
    const signed = mark === null ? null : units.mul(mark).mul(p.kind === 'borrow' ? -1 : 1)
    let unrealized: string | null = null
    if (signed !== null) {
      net = net.add(signed)
      if (signed.isPositive()) grossAssets = grossAssets.add(signed)
      if (signed.isNegative()) debts = debts.add(signed.abs())
      if (isDeposit) deposited = deposited.add(signed)
      if (p.costBasisUsd != null && p.kind !== 'borrow' && p.kind !== 'perpEquity') {
        unrealized = signed.sub(magnitude(p.costBasisUsd)).toFixed()
      }
    } else {
      missing++
      if (isDeposit) unpricedDeposits++
      if (p.kind === 'borrow' || units.isNegative()) unpricedDebts++
    }
    rows.push({ position: p, signedUsd: signed?.toFixed() ?? null, unrealizedPnlUsd: unrealized })
  }
  return { rows, missing, pricedNetUsd: net.toFixed(), netWorthUsd: missing ? null : net.toFixed(),
    grossPricedAssetsUsd: grossAssets.toFixed(), depositedUsd: unpricedDeposits ? null : deposited.toFixed(),
    debtUsd: unpricedDebts ? null : debts.toFixed() }
}

export type CapitalScenario = {
  principal: string
  days: number
  annualRatePct: string
  basis: 'APR' | 'APY'
  fee: string
  assetShockPct: string
  side: 'supply' | 'borrow'
}
export function projectCapital(input: CapitalScenario) {
  const principal = magnitude(input.principal), fees = magnitude(input.fee)
  const rate = decimal(input.annualRatePct), shock = decimal(input.assetShockPct)
  if (!Number.isSafeInteger(input.days) || input.days < 1 || input.days > 3650) throw new Error('Use 1 through 3,650 days.')
  if (rate.lt(-100) || rate.gt(1000) || (input.side === 'borrow' && rate.lt(0))) throw new Error('Annual rate is outside the scenario range.')
  if (shock.lt(-100) || shock.gt(1000)) throw new Error('Price change must be between −100% and 1,000%.')
  if (input.side !== 'supply' && input.side !== 'borrow') throw new Error('Unknown scenario direction.')
  if (input.basis !== 'APR' && input.basis !== 'APY') throw new Error('Select APR or APY.')
  const years = new D(input.days).div(365)
  const annual = rate.div(100)
  const factor = input.basis === 'APR' ? annual.mul(years).add(1) : annual.add(1).pow(years)
  if (factor.lt(0)) throw new Error('The simple APR would consume more than the principal.')
  const accrued = principal.mul(factor)
  const stressed = accrued.mul(shock.div(100).add(1))
  const total = input.side === 'borrow' ? stressed.add(fees) : stressed.sub(fees)
  // USD model output is rounded only after computing all components.
  return { interestUsd: accrued.sub(principal).toFixed(6), scenarioValueUsd: total.toFixed(6),
    changeUsd: total.sub(principal).toFixed(6), feeUsd: fees.toFixed(6) }
}

export type Opportunity = {
  id: string; venue: string; kind: 'savings' | 'borrow' | 'staking' | 'vault'
  mint: string; symbol: string; annualRatePct: string; basis: 'APR' | 'APY'
  liquidityUnits: string | null; exitDelay: string | null; fees: string | null; risks: string[]
  observation: Observation
}
export function comparableRates(left: Opportunity, right: Opportunity, now: number) {
  if (left.id === right.id) throw new Error('Choose two different opportunities.')
  if (!current(left.observation, now) || !current(right.observation, now)) throw new Error('Fresh observations are required for both rates.')
  if (left.kind !== right.kind || left.mint !== right.mint || left.basis !== right.basis) {
    throw new Error('Compare the same product type, mint and rate basis.')
  }
  return { differencePercentagePoints: decimal(left.annualRatePct).sub(decimal(right.annualRatePct)).toFixed() }
}
export type ExitRequest = { scope: Scope; positionId: string; inputMint: string; inputBaseUnits: string }
export type ExitQuote = ExitRequest & {
  outputMint: string; outputSymbol: string; outputDecimals: number
  outputBaseUnits: string; minOutputBaseUnits: string
  fees: string; observation: Observation
}
export function exitRequest(position: Position, percent: number): ExitRequest {
  assertScope(position.scope)
  if (position.kind !== 'spot' && position.kind !== 'rwa') throw new Error('This position requires a protocol-specific exit.')
  if (![25, 50, 75, 100].includes(percent)) throw new Error('Select 25%, 50%, 75% or 100%.')
  checkDecimals(position.decimals)
  const units = magnitude(position.units)
  if (units.decimalPlaces() > position.decimals) throw new Error('Quantity exceeds token precision.')
  const base = units.mul(new D(10).pow(position.decimals)).mul(percent).div(100).floor()
  if (base.isZero()) throw new Error('This size rounds to zero base units.')
  return { scope: position.scope, positionId: position.id, inputMint: position.mint, inputBaseUnits: base.toFixed() }
}
export function evaluateExit(request: ExitRequest, quote: ExitQuote, expectedOutputMint: string, now: number) {
  assertScope(request.scope)
  if (!sameScope(request.scope, quote.scope) || request.positionId !== quote.positionId ||
    request.inputMint !== quote.inputMint || request.inputBaseUnits !== quote.inputBaseUnits ||
    quote.outputMint !== expectedOutputMint || quote.outputMint === quote.inputMint) throw new Error('Quote does not match the requested position and size.')
  if (!current(quote.observation, now)) throw new Error('Quote expired. Refresh the exit estimate.')
  const estimated = fromBaseUnits(quote.outputBaseUnits, quote.outputDecimals)
  const minimum = fromBaseUnits(quote.minOutputBaseUnits, quote.outputDecimals)
  if (new D(minimum).gt(estimated) || new D(estimated).isZero()) throw new Error('Invalid exit proceeds.')
  return { estimated, minimum, symbol: quote.outputSymbol, fees: quote.fees, expiresAt: quote.observation.expiresAt }
}
