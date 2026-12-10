# Cloud workspace startup

Use the existing `/workspace/kairo` checkout. Cloud environment refreshes retain files but stop local processes.

1. From `/workspace/kairo`, run `scripts/dev-services up`. Its PostgreSQL transaction must return `postgres_ok = 1`, and Redis must return `PONG`.
2. Start the API in a long-lived terminal with `cd /workspace/kairo/apps/api && npm start`. Confirm `curl --noproxy '*' -fsS http://127.0.0.1:3100/v1/ready` returns ready database and cache.
3. The CoinGecko credential is a cloud secret named `COINGECKO_PRO_API_KEY`, allowed only for `pro-api.coingecko.com`. Check its presence without printing its value. To verify market access, request `/v1/markets?ids=solana,usd-coin` through the local API and inspect status, source and freshness. `SOLANA_RPC_URL` is a separate server-side HTTPS mainnet endpoint needed for read-only Live wallet balances.
4. For Android development, run `npx expo start --dev-client --localhost --port 19000`. With an emulator, run `adb reverse tcp:19000 tcp:19000`. The debug APK needs Metro; it is not a standalone release build. This cloud computer has no KVM, so a software emulator may be too slow for reliable launch or wallet signing evidence.
5. After code changes, run `npx tsc --noEmit`, `npm run lint:check`, and relevant package tests. See [development status](STATUS.md) for exact acceptance evidence.

The cloud environment draft could not accept these instructions after publication. This file records the tested startup procedure; it does not automatically start services in future cloud tasks.
