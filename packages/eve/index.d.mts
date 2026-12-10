export type Mode = 'DEMO' | 'LIVE'
export type Locale = 'en' | 'hi'
export type Scope = {
  mode: Mode
  subjectId: string | null
  accountId: string | null
  access: 'PUBLIC' | 'GUEST' | 'OWNED' | 'WATCH_ONLY'
}
export type SpotInput = { from: 'USDC'; to: 'SOL'; amount: string }
export type EveQuery = {
  mode: Mode
  text: string
  locale?: Locale
  timeframe?: '24h'
  assetId?: string
  draft?: SpotInput
}
export type Action = 'portfolio' | 'market' | 'stress' | 'fees' | 'draft' | 'clarify'
export type ParsedQuery = EveQuery & { action: Action; locale: Locale; timeframe: '24h' }
export type Market = {
  assetId: string
  symbol: string
  priceUsd: string
  change24hPct: string | null
  asOf: string
  freshness?: 'fresh' | 'stale'
  source: 'CoinGecko'
  sourceUrl: string
}
export type Portfolio = {
  mode: Mode
  subjectId: string
  accountId: string
  cashUsdc: string
  assetCount: number
  asOf: string
  totalUsd?: string | null
  unpricedCount?: number
}
export type FeeQuote = {
  mode: Mode
  subjectId: string
  accountId: string
  assetId: string
  asOf: string
  expiresAt: string
  feeAmount: string
  feeUnit: 'SOL' | 'USDC'
  venue: 'Jupiter' | 'Demo ledger'
}
export type Evidence = { id: string; label: string; url?: string; asOf: string }
export type Fact = { text: string; sourceId: string }
export type Calculation = Fact & { formula: string }
export type SpotDraft = {
  id: string
  mode: Mode
  accountId: string
  kind: 'SPOT'
  status: 'DRAFT'
  from: 'USDC'
  to: 'SOL'
  amount: string
  amountBaseUnits: string
  inputMint: string
  outputAsset: 'solana:native'
  expiresAt: string
}
export type EveAnswer = {
  mode: Mode
  summary: string
  facts: Fact[]
  calculations: Calculation[]
  risks: string[]
  sources: Evidence[]
  asOf: string | null
  coverage: 'complete' | 'partial' | 'stale' | 'unavailable' | 'input_required'
  nextActions: ('ASK_PORTFOLIO' | 'ASK_MARKET' | 'REVIEW_DRAFT')[]
  chartAnnotations: { value: string; unit: 'USD'; label: string; asOf: string; sourceId: string }[]
  draftIntentId?: string
  draft?: SpotDraft
}
export class EveError extends Error {
  code: 'INVALID_QUERY' | 'INVALID_EVIDENCE' | 'SCOPE_MISMATCH' | 'DRAFT_UNAVAILABLE' | 'ACCESS_DENIED'
  statusCode: number
}
export class EveDrafts {
  constructor(options?: { limit?: number; ttlMs?: number })
  create(scope: Scope, draft: SpotInput, now?: number): SpotDraft
  review(id: string, scope: Scope, now?: number): SpotDraft
  revoke(scope: Scope): void
}
export function validateEveQuery(input: unknown): ParsedQuery
export function answerEve(input: {
  scope: Scope
  query: EveQuery
  market?: Market | null
  portfolio?: Portfolio | null
  fees?: FeeQuote | null
  drafts?: EveDrafts
  now?: number
}): EveAnswer
