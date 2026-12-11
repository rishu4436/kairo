# Deploy the KAIRO API on Render

The repository contains a tested API container in `Dockerfile.api` and a web-service Blueprint in `render.yaml`. The Blueprint does **not** create paid database or cache resources. Choose a Render plan and confirm any cost before creating resources.

1. In Render, create PostgreSQL and a Redis-compatible Key Value service in the same region. Keep both private to Render. Copy their **internal** connection URLs.
2. Connect `rishu4436/kairo` to Render and create a Blueprint from `render.yaml` on `main`. Set `DATABASE_URL`, `REDIS_URL`, and `COINGECKO_PRO_API_KEY` as secret environment values. The CoinGecko key saved in Codex Cloud is not automatically shared with Render.
3. For read-only Live mainnet balances, add `SOLANA_RPC_URL` as a server-side secret containing a mainnet-beta HTTPS RPC endpoint. Demo and CoinGecko markets work without it. Do not put the RPC URL or CoinGecko key in an `EXPO_PUBLIC_` variable.
4. Deploy the web service. Startup applies the Demo and protection tables. The health check is `/v1/ready`; it returns `database: ready` and `cache: ready` when both connections work.
5. Check `https://YOUR-RENDER-HOST/v1/health`, `/v1/ready`, and `/v1/markets?ids=solana,usd-coin`. The market response must name CoinGecko and report its observation time and freshness. Keep the Render host URL for the Android build.
6. Rebuild the Android APK with `EXPO_PUBLIC_API_URL=https://YOUR-RENDER-HOST`. This is the only public value the app needs. The current phone preview has no API URL, so it cannot reach this service until rebuilt.

The web service uses `HOST=0.0.0.0` and Render's `PORT`. The CoinGecko key remains on the server. The alert worker is a separate process and is not part of this web service. Live transaction broadcasting remains disabled.

The local container check on 11 December 2026 used PostgreSQL 17 and Redis 7.4: `/v1/ready` returned HTTP 200, a fresh CoinGecko market response listed SOL and USDC, and an isolated Demo guest completed a simulated quote and fill. This verifies the container locally; Render deployment and phone API traffic still need their own checks.
