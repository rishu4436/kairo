import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

function integer(value: string | undefined, fallback: number, max: number) {
  const n = Number(value ?? fallback)
  if (!Number.isSafeInteger(n) || n < 1 || n > max) throw new Error('Invalid numeric configuration')
  return n
}

export function loadConfig() {
  const env = process.env
  const localState = env.KAIRO_DEV_STATE ?? join(env.XDG_STATE_HOME ?? join(homedir(), '.local/state'), 'kairo/dev')
  function developmentPassword(name: string) {
    if (env.NODE_ENV === 'production') throw new Error('DATABASE_URL and REDIS_URL are required in production')
    return encodeURIComponent(readFileSync(join(localState, name), 'utf8').trim())
  }
  return {
    databaseUrl: env.DATABASE_URL || 'postgresql://kairo:' + developmentPassword('postgres-password') + '@127.0.0.1:55432/kairo',
    redisUrl: env.REDIS_URL || 'redis://default:' + developmentPassword('redis-password') + '@127.0.0.1:56379',
    port: integer(env.PORT, 3100, 65535),
    host: env.HOST ?? '127.0.0.1',
    key: env.COINGECKO_PRO_API_KEY,
    requestsPerMinute: integer(env.COINGECKO_RATE_LIMIT_RPM, 450, 10000),
    monthlyCredits: integer(env.COINGECKO_MONTHLY_CREDITS, 450000, 100000000)
  }
}
export type Config = ReturnType<typeof loadConfig>
