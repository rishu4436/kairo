import { requireOptionalNativeModule } from 'expo'

export type Mode = 'DEMO' | 'LIVE'
export type ThemeName = 'dark' | 'light'
export const SOL = 'So11111111111111111111111111111111111111112'
export const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const assets = [
  { id: 'usd-coin', symbol: 'USDC', mint: USDC, decimals: 6 },
  { id: 'solana', symbol: 'SOL', mint: SOL, decimals: 9 },
] as const

export type Market = {
  id: string; name: string; symbol: string; priceUsd: string | null; change24hPct: string | null
  volume24hUsd: string | null; marketCapUsd: string | null; asOf: string | null
}
export type Feed<T> = {
  items: T[]; source: string; sourceUrl: string; attribution: string; observedAt: string
  freshness: string; nextPage?: number | null
}
export type Candle = { time: string; open: string; high: string; low: string; close: string }
export type Balance = { mint: string; decimals: number; amountBaseUnits: string }
export type Account = { mode: 'DEMO'; id: string; epoch: number; balances: Balance[] }
export type Quote = {
  quoteId: string; mode: 'DEMO'; epoch: number; inputMint: string; outputMint: string
  amountBaseUnits: string; outputBaseUnits: string; minOutputBaseUnits: string; expiresAt: string
  grossOutputBaseUnits: string; feeBaseUnits: string; impactBaseUnits: string
}
export type Receipt = { receiptId: string; status: 'SIMULATED'; type: string; createdAt: string }
type Secure = {
  getValueWithKeyAsync(key: string, options: object): Promise<string | null>
  setValueWithKeyAsync(value: string, key: string, options: object): Promise<void>
}
const store = requireOptionalNativeModule<Secure>('ExpoSecureStore')
export const hasSecureStorage = !!store
const origin = process.env.EXPO_PUBLIC_API_URL ?? (__DEV__ ? 'http://127.0.0.1:3100' : '')
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) { super(message) }
}

function validatedOrigin() {
  if (!origin) throw new Error('This build needs a Kairo API address.')
  const url = new URL(origin)
  const local = __DEV__ && ['localhost', '127.0.0.1', '10.0.2.2'].includes(url.hostname)
  if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('The Kairo API address is invalid.')
  }
  return url.origin
}

export async function api<T>(path: string, options: { token?: string; body?: unknown; signal?: AbortSignal; method?: 'DELETE' } = {}): Promise<T> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  options.signal?.addEventListener('abort', abort)
  if (options.signal?.aborted) controller.abort()
  const timeout = setTimeout(abort, 20000)
  try {
    const response = await fetch(validatedOrigin() + '/v1' + path, {
      method: options.method ?? (options.body === undefined ? 'GET' : 'POST'),
      headers: {
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(options.token ? { Authorization: 'Bearer ' + options.token } : {}),
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      signal: controller.signal,
    })
    const payload = await response.json().catch(() => null)
    if (!response.ok) {
      throw new ApiError(payload?.error?.message || 'The Kairo service could not complete the request.', response.status, payload?.error?.code || 'SERVICE_ERROR')
    }
    if (!payload || !('data' in payload)) throw new Error('The Kairo service returned an unreadable result.')
    return payload.data as T
  } finally {
    clearTimeout(timeout)
    options.signal?.removeEventListener('abort', abort)
  }
}

let session: Promise<string> | undefined
export function getDemoToken(): Promise<string> {
  if (!session) {
    session = (async () => {
      const key = 'kairo.demo.guest.v1'
      const keyOptions = { keychainService: 'kairo.demo.' + validatedOrigin().replace(/[^a-zA-Z0-9]/g, '_') }
      const current = await store?.getValueWithKeyAsync(key, keyOptions)
      if (current) return current
      const {token} = await api<{token: string}>('/demo/guest', {body: {}})
      if (!token) throw new Error('Demo session could not be created.')
      await store?.setValueWithKeyAsync(token, key, keyOptions)
      return token
    })().catch((error: unknown) => { session = undefined; throw error })
  }
  return session
}

export async function demo<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  return api<T>('/demo/' + path, { token: await getDemoToken(), body, signal })
}
export function amountUnits(input: string, decimals: number): string | null {
  if (input.length > 64 || !/^\d+(\.\d+)?$/.test(input)) return null
  const [whole, fraction = ''] = input.split('.')
  if (fraction.length > decimals) return null
  const raw = (whole + fraction.padEnd(decimals, '0')).replace(/^0+(?=\d)/, '')
  return raw === '0' ? null : raw
}
export function units(raw: string, decimals: number): string {
  if (!/^\d+$/.test(raw) || !Number.isInteger(decimals) || decimals < 0 || decimals > 30) return 'Unavailable'
  if (decimals === 0) return raw
  const padded = raw.padStart(decimals + 1, '0')
  const frac = padded.slice(-decimals).replace(/0+$/, '')
  return padded.slice(0, -decimals) + (frac ? '.' + frac : '')
}
export function money(value: string | null | undefined, compact = false) {
  if (value == null || value === '' || !Number.isFinite(Number(value))) return '—'
  const n = Number(value)
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: compact ? 'compact' : 'standard', maximumFractionDigits: n > 0 && n < 0.01 ? 8 : 2 }).format(n)
}
export function percent(value: string | null | undefined) {
  if (value == null || value === '' || !Number.isFinite(Number(value))) return '—'
  return (Number(value) > 0 ? '+' : '') + Number(value).toFixed(2) + '%'
}
export function errorText(error: unknown) {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error && error.name === 'AbortError') return 'Request timed out. Pull down to retry.'
  if (error instanceof Error && /network|fetch/i.test(error.message)) return 'Kairo is offline. Check your connection and retry.'
  return error instanceof Error ? error.message : 'Unable to load this data.'
}
