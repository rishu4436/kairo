export function registerProtection<App, Pool, Request>(
  app: App,
  options: { pool: Pool; authenticate: (request: Request) => Promise<string> }
): Promise<void>
