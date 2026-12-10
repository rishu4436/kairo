export function isAddress(value: unknown): value is string
export function registerSolanaRead<App>(app: App, options: { rpcUrl?: string; fetcher?: typeof fetch }): Promise<void>
