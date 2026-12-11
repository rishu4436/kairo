# KAIRO

KAIRO is a native Android Solana app under development. It has five tabs: Home, Markets, Trade, Wealth and Portfolio. Demo and Live are the two public modes. EVE is an assistant panel, not a tab.

The official Solana Mobile wallet template is preserved in the initial commit. Current source includes a PostgreSQL Demo spot ledger, backend-only CoinGecko prices and candles, read-only Live wallet balances, price alerts, deterministic EVE answers, analytics and Wealth calculations. Live trading and real-fund broadcasts are disabled. See [development status](docs/STATUS.md) for evidence and unfinished acceptance checks.

## Local development

Use Node 24, Docker, JDK 21 and an Android SDK. The Android app requires a development client; Expo Go cannot load its native wallet modules.

```bash
npm ci
npm ci --prefix packages/analytics
npm ci --prefix apps/api
scripts/dev-services up
npm start --prefix apps/api
```

The API listens on `127.0.0.1:3100` locally. In another terminal, run `npx expo start --dev-client --port 19000`, then build and install with `npm run android`. The emulator uses `http://10.0.2.2:3100` as its development API address. For a physical device or distributable build, configure `EXPO_PUBLIC_API_URL` with an HTTPS API origin before bundling.

Set `COINGECKO_PRO_API_KEY` only in server or cloud secret settings. It is never an `EXPO_PUBLIC_` variable. `SOLANA_RPC_URL` is a server-side HTTPS mainnet RPC endpoint for read-only Live balances. The API reports missing provider configuration instead of inventing market or wallet data. See [.env.example](.env.example) for variable names; do not commit values.

For a phone-accessible API, use the tested [Render container and deployment guide](docs/RENDER-DEPLOY.md). The current ARM64 phone preview has no API URL embedded; a new APK must be built with the deployed HTTPS origin before Markets, Demo, or EVE can reach the backend.

The alert worker is optional for local price notifications. Install its dependencies with `npm ci --prefix apps/worker`, then run `npm start --prefix apps/worker` while the API and data services are running.

## Checks

```bash
npx tsc --noEmit
npm run lint:check
npm test --prefix packages/analytics
npm test --prefix packages/eve
npm test --prefix packages/wealth
npm run typecheck --prefix apps/api
npm test --prefix apps/api
npm test --prefix packages/demo-engine
npm test --prefix apps/worker
```

The Demo ledger tests need the local PostgreSQL service. `scripts/dev-services check` verifies PostgreSQL and Redis after startup. Android wallet connect, sign, cancel, reconnect and Seeker checks require a compatible device or wallet emulator; source checks do not establish those results.

## Source and scope

- [Template provenance](docs/PROVENANCE.md)
- [Build package](docs/build-package/MASTER-BUILD-PROMPT.md)
- [Acceptance criteria](docs/build-package/testing/ACCEPTANCE-CRITERIA.md)
- [Wallet testing procedure](docs/WALLET-BASELINE.md)
- [Cloud workspace startup](docs/CLOUD-STARTUP.md)

Real fund execution requires separate provider validation, transaction checks, device proof and explicit approval. The wallet tools currently expose connection and signing checks without transaction broadcast.
