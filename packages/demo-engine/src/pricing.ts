// SOL's wrapped mint is the canonical identity for simulated SOL throughout this ledger.
export const SOL_MINT = 'So11111111111111111111111111111111111111112'
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const DECIMALS: ReadonlyMap<string, number> = new Map([[SOL_MINT, 9], [USDC_MINT, 6]])
export const INITIAL_USDC = '10000000000'
const UNIT = 10_000n
const MAX_AMOUNT = 10n ** 38n - 1n
const FRESHNESS_MS = 120_000
const QUOTE_LIFETIME_MS = 30_000
const IMPACT_BPS = 5n
const FEE_BPS = 10n

export class DemoError extends Error {
  code: string
  statusCode: number
  constructor(statusCode: number, code: string, message: string) {
    super(message)
    this.name = 'DemoError'
    this.statusCode = statusCode
    this.code = code
  }
}

export interface DemoRequest {
  mode: 'DEMO'
  expectedEpoch: number
}

export interface QuoteRequest extends DemoRequest {
  inputMint: string
  outputMint: string
  amountBaseUnits: string
  slippageBps: number
}

export interface ReferencePrice {
  mint: string
  usdPrice: string
  asOf: string
}

export interface ReferenceMarketData {
  kind: 'reference'
  source: 'CoinGecko'
  sourceUrl: string
  observedAt: string
  input: ReferencePrice
  output: ReferencePrice
}

export interface SizedMarketData {
  kind: 'size-specific'
  source: string
  sourceUrl: string
  observedAt: string
  asOf: string
  inputMint: string
  outputMint: string
  amountBaseUnits: string
  // Expected route output after any provider / pool fee and quoted price impact.
  outputBaseUnits: string
}

export type MarketData = ReferenceMarketData | SizedMarketData

export function amount(value: unknown): bigint {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,37}$/.test(value)) {
    throw new DemoError(400, 'INVALID_AMOUNT', 'Use a positive base-unit amount with at most 38 digits.')
  }
  return BigInt(value)
}

function fraction(value: string) {
  if (typeof value !== 'string' || !/^(0|[1-9]\d{0,37})(\.\d{1,38})?$/.test(value)) {
    throw new DemoError(422, 'INVALID_PRICE', 'Price must be a positive fixed-point decimal.')
  }
  const [whole, fractional = ''] = value.split('.')
  const numerator = BigInt(whole + fractional)
  if (numerator === 0n) throw new DemoError(422, 'INVALID_PRICE', 'A positive source price is required.')
  return { numerator, denominator: 10n ** BigInt(fractional.length) }
}

function freshTime(value: string, now: number) {
  const time = typeof value === 'string' && /Z$|[+-]\d\d:\d\d$/.test(value) ? Date.parse(value) : NaN
  if (!Number.isFinite(time) || time > now + 5_000 || now - time >= FRESHNESS_MS) {
    throw new DemoError(409, 'STALE_MARKET_DATA', 'A fresh, timestamped market observation is required.')
  }
  return time
}

export function priceSpot(request: QuoteRequest, data: MarketData, now: number) {
  const units = amount(request.amountBaseUnits)
  const inputDecimals = DECIMALS.get(request.inputMint)
  const outputDecimals = DECIMALS.get(request.outputMint)
  if (inputDecimals === undefined || outputDecimals === undefined || request.inputMint === request.outputMint) {
    throw new DemoError(400, 'UNSUPPORTED_PAIR', 'Select a supported pair of distinct mints.')
  }
  if (!Number.isInteger(request.slippageBps) || request.slippageBps < 0 || request.slippageBps > 1_000) {
    throw new DemoError(400, 'INVALID_SLIPPAGE', 'Slippage tolerance must be 0–1000 basis points.')
  }
  if (!data || typeof data.source !== 'string' || !data.source.trim() || !URL.canParse(data.sourceUrl)) {
    throw new DemoError(422, 'INVALID_MARKET_DATA', 'The source must provide an attribution URL.')
  }
  const source = new URL(data.sourceUrl)
  if (source.protocol !== 'https:' || source.search || source.username || source.password) {
    throw new DemoError(422, 'INVALID_MARKET_DATA', 'Use a public HTTPS attribution URL without credentials or query parameters.')
  }
  const observed = freshTime(data.observedAt, now)
  let asOf: number
  let gross: bigint
  let impact = 0n
  if (data.kind === 'reference') {
    if (data.source !== 'CoinGecko' || data.input?.mint !== request.inputMint || data.output?.mint !== request.outputMint) {
      throw new DemoError(422, 'QUOTE_MISMATCH', 'Price observations must match both requested mints.')
    }
    asOf = Math.min(freshTime(data.input.asOf, now), freshTime(data.output.asOf, now))
    const from = fraction(data.input.usdPrice)
    const to = fraction(data.output.usdPrice)
    gross = units * from.numerator * to.denominator * 10n ** BigInt(outputDecimals)
      / (10n ** BigInt(inputDecimals) * from.denominator * to.numerator)
    // Round the modeled costs up and the user's output down to complete base units.
    impact = (gross * IMPACT_BPS + UNIT - 1n) / UNIT
  } else if (data.kind === 'size-specific') {
    if (data.inputMint !== request.inputMint || data.outputMint !== request.outputMint || data.amountBaseUnits !== request.amountBaseUnits) {
      throw new DemoError(422, 'QUOTE_MISMATCH', 'The route must match the exact requested mints and amount.')
    }
    asOf = freshTime(data.asOf, now)
    gross = amount(data.outputBaseUnits)
  } else {
    throw new DemoError(422, 'INVALID_MARKET_DATA', 'Unknown source quote type.')
  }
  const fee = ((gross - impact) * FEE_BPS + UNIT - 1n) / UNIT
  const output = gross - impact - fee
  if (output <= 0n || gross > MAX_AMOUNT) {
    throw new DemoError(422, 'UNREPRESENTABLE_QUOTE', 'The quote is outside the supported precision.')
  }
  const minimum = (output * (UNIT - BigInt(request.slippageBps)) + UNIT - 1n) / UNIT
  return {
    inputMint: request.inputMint, outputMint: request.outputMint, amountBaseUnits: units.toString(),
    grossOutputBaseUnits: gross.toString(), outputBaseUnits: output.toString(), minOutputBaseUnits: minimum.toString(),
    feeBaseUnits: fee.toString(), impactBaseUnits: impact.toString(), feeBps: Number(FEE_BPS),
    modeledImpactBps: data.kind === 'reference' ? Number(IMPACT_BPS) : 0,
    slippageBps: request.slippageBps, model: data.kind === 'reference' ? 'reference-spot-v1' : 'route-spot-v1',
    marketData: data, expiresAt: new Date(Math.min(now + QUOTE_LIFETIME_MS, asOf + FRESHNESS_MS, observed + FRESHNESS_MS)).toISOString(),
  }
}
