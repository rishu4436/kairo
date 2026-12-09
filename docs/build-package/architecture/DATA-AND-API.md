# Technical architecture, data model and API contracts

## Components
`apps/mobile` native Expo + RN official template, native wallet/provider and typed client; `apps/api` Fastify, validated REST/OpenAPI, auth, quote and financial services; `apps/worker` durable queue for market ingest, alerts, demo fills, reconciliation and backtests; `apps/admin` separately authenticated admin web (not consumer). PostgreSQL authoritative state, Redis cache/queue/limiter, object storage for approved exports. Shared packages domain, schemas, adapter interfaces, financial calculations, design tokens, test fixtures. Use immutable transaction events + idempotency. Infrastructure as code for staging/production, no raw secret imports in app. TLS and secure storage; server independent auth and mode gates. Native MWA authorization/signing only in app/wallet; no private key in server. Live broadcast via vetted adapter and user-signed exact message. Live UI preview not evidence of transaction. CI local fixtures, test DB, no mainnet spend.

## Relational model (logical; implement migrations and constraints)
All IDs UUID unless chain/external key; timestamps UTC; amount fields decimal strings at boundaries, integer base unit or fixed precision numeric in DB. Account-scoped rows indexed by user, wallet, mode; foreign keys, unique event keys, cursor pagination. Data classified public market vs personal vs security-critical. Never store wallet private key.

| Table | Key fields / constraints |
|---|---|
| users | id, locale, theme, regionEligibilityState, preferences, createdAt, deletedAt |
| wallet_links | userId, chain, address, kind OWNED/WATCH_ONLY/EMBEDDED, provider, verifiedAt, revokedAt; unique user/chain/address |
| auth_challenges | nonceHash, address, domain, intent, expiresAt, usedAt; unique nonce |
| sessions | userId, deviceId, refreshHash, expiry, revokedAt, rotatedFrom; no plaintext token |
| user_preferences | privacy, selectedMode, activeWalletId, notification prefs; no demo/live mixing |
| asset_registry | chain, mint, decimals, tokenProgram, coinGeckoId, issuer, assetType, verifiedSource, verifiedAt; unique chain/mint |
| provider_capabilities | provider, capability, network, region, status, verification evidence, updatedAt |
| market_snapshots | assetId, provider, asOf, observedAt, price, volume, liquidity, metadata, freshness |
| price_candles | asset/pool/venue, timeframe, openTime, OHLCV, source, closed; unique series/time |
| wallet_snapshots | user/wallet/mode, asOf, value, liabilities, coverage, method |
| holdings/positions | user, wallet, mode, asset/venue, externalId, amount, costBasis?, state, asOf |
| intents | userId, walletId, mode, type, paramsHash, quoteId, status, expiresAt, consent, idempotency key |
| quotes | intentId, adapter, source, exact amounts, fees, route, expiry, messageHash, requestId |
| transactions | intentId, mode, network, signature (unique if live), simulatedId (demo only), messageHash, status, slot, confirmedAt, failure |
| transaction_events | transactionId, eventType, sourceEventId unique, timestamp, payload redacted |
| orders | wallet/mode, venueOrderId or demoId, type, original/filled amount, locked, state, expiry, revision |
| demo_accounts | userOrGuestId, ledgerEpoch, startingAmount 10000 USDC virtual, version |
| demo_entries | demoAccount, eventId, ledgerEpoch, asset, debit/credit, bucket, amount, ref; append-only; balanced invariants |
| demo_positions | account/epoch, simulatedId, asset, margin/debt/shares, fees/funding, modelVersion |
| watchlists/follows | user, asset or public address, createdAt, rule preferences |
| alert_rules | user, mode, target, threshold, window, channel, quietHours, enabled, cooldown |
| alert_events | ruleId, eventKey unique, source, before/after, severity, createdAt, readAt |
| device_tokens | user/session, token encrypted/controlled, enabled, updatedAt, revokedAt |
| strategy_jobs | user, mode, inputsHash, dataFingerprint, status, assumptions, results, createdAt |
| journal_entries | user, mode, eventId, notes/tags, user consent; no public by default |
| assistant_threads/messages | user, mode, context scope, consent/retention, structured response/source refs |
| draft_actions | user, mode, contextHash, typed params, expiry, never signing credential |
| automation_policies | user, wallet, mode, allowed mints/venues, limits, expiry, revocation, authorization ref |
| automation_events | policyId, sourceSignature/idempotency key, amount, state, evidence, audit |
| reward_events | user, sourceEventKey unique, points, ruleVersion, reversal reference |
| referrals | inviter, invitee, consent, qualifiedAt, abuseState; one eligible referrer |
| payment_requests | user, recipient, mint, amount, reference, expiry, status, confirmed signature |
| feature_flags | provider/module/asset/region/env, enabled, reason, approvals, revision |
| admin_audit | actor, permission, action, target, before/after redacted, timestamp, requestId |
| api_usage | provider, endpoint class, cached, credits estimate, responseStatus, duration, timestamp |
| support_tickets | user, summary, traceId, consent, status, assigned, redacted info |

Use nullable unknowns not zero defaults for missing financial data. User deletion disables workers, revokes sessions, deletes personal data by retention policy; retain only legally required redacted audit. Use database RLS or equivalent object-level auth in service + tests; never rely solely on client filters.

## Public API (KAIRO-owned, not upstream endpoints)
All `/v1` JSON with validated schemas, typed errors, `requestId`, cursor and `data` envelope. `DataPoint` includes `value`, `unit`, `source`, `sourceUrl`, `asOf`, `observedAt`, `freshness`, `coverage`, `estimate`, `attribution`. Amounts canonical string; `mode` required where scoped. Auth on user data; public market routes rate limited. Exact paths below implementation contracts; generate OpenAPI and client. Do not expose generic proxy.

| Method and route | Contract |
|---|---|
| POST /auth/challenge, /auth/verify, /auth/refresh, /auth/logout | nonce bound to domain/address/chain/intent, signature proof, rotated tokens |
| GET/POST /wallets, DELETE /wallets/:id | verified owned/watch-only links; access proof; no private key |
| GET/PATCH /preferences | user settings, active wallet/mode |
| GET /markets, /markets/search, /markets/:assetId | pagination, validated category/filter/mint, attribution |
| GET /markets/:assetId/candles,pools,holders,traders,news | range and source coverage, stable cursor |
| GET /rwa, /rwa/:assetId, /derivatives, /calendar | metadata, eligibility, source timestamps |
| GET /wallets/:id/portfolio, /activity, /pnl | user scope; mode; separate holdings and protocol liabilities |
| GET /public-wallets/:address/overview,trades,pnl | public watch-only; coverage and rate limits |
| GET /wealth/markets, /wealth/positions, /perps/markets, /perps/positions | adapter data, capability and region gating |
| POST /intents | typed amount/action/wallet/mode; idempotency; no execution |
| POST /intents/:id/quote | exact amount/mint/fees/min receive/expiry/requestId and source |
| POST /intents/:id/prepare | fresh validated quote, message hash/transaction, no signed broadcast; internal dry-run flag server controlled |
| POST /intents/:id/submit | only authorized Live + verified signed exact transaction; mode/flags/hash/expiry/signature/amount/region checks; demo route never uses this |
| GET /intents/:id, /transactions/:id | reconcile actual statuses, errors, receipts |
| POST /orders/:id/cancel | draft and authorization, no blind cancel |
| POST /demo/reset, /demo/intents/:id/fill | mode scoped, atomic virtual ledger, unique events; never broadcasts |
| GET/POST/DELETE /watchlists, /follows, /alerts | scope, rule validation, dedup, consent |
| GET /notifications, POST /notifications/:id/read, POST /devices/push-token | opt-in, redacted payload |
| POST /simulations, POST /backtests, GET /backtests/:id | deterministic results, assumptions, data coverage |
| POST /eve/query, GET /eve/threads, DELETE /eve/threads/:id | allowed tools and context, structured sources and draft action only |
| POST /automation/policies, POST /automation/:id/revoke | consent, limits, expiry, explicit verified live scope or paper only |
| GET /rewards, POST /referrals/claim | validated XP and referral events, anti-abuse |
| POST /payments/requests, GET /payments/requests/:id | nonexecuting reference and observed receipt |
| GET /capabilities, /health, /ready | safe public health/capability summaries, no secrets |
| POST /exports, DELETE /account | consent, redacted data, export scope, revoke jobs |
| /admin/* | separate RBAC/MFA, audit, rate limiting, explicit flag approvals |

Use JSON Schema/Zod discriminated intent union: SPOT, LIMIT_CREATE/CANCEL, RECURRING, PERP_OPEN/CLOSE/MARGIN, LEND_DEPOSIT/WITHDRAW, BORROW/REPAY/COLLATERAL, STAKE/UNSTAKE, SEND, BRIDGE, VAULT, BASKET_LEG. `amountBaseUnits` string of unsigned digits, mint/recipient validated, direction, slippage bps bounded, walletId, mode, client idempotency key. Reject arbitrary instruction/message from client. Server binds message to intent, quote, active wallet and session, prevents replay, verifies signature. For provider-specific signed transactions ensure managed route compatibility; otherwise fail closed. Native client mirrors policy, cannot override backend flags. Status state machine DRAFT→QUOTED→REVIEWED→PREPARED→SIGNED→SUBMITTED→CONFIRMED/FINALIZED; reject/cancel/expired/failed and UNKNOWN_RECONCILE branches, no blind duplicate submission. Demo separate SIMULATED statuses.

## Config and secret handling
Example server env names (blank secret values in `.env.example`): `COINGECKO_PRO_API_KEY`, `JUPITER_API_KEY`, `SOLANA_RPC_URL`, `DATABASE_URL`, `REDIS_URL`, `SESSION_SECRET`, `FCM_CREDENTIALS`, `LLM_API_KEY` optional, embedded provider and bridge/fiat keys if approved, `MAINNET_EXECUTION_ENABLED=false`, per-module flags default false, `COINGECKO_MONTHLY_CREDITS`, `COINGECKO_RATE_LIMIT_RPM`. Actual mainnet RPC config server only if key-bearing. Mobile public build variables only backend HTTPS base URL, app/version, public provider identifiers if SDK requires, chain mainnet-beta. Never put private key in EXPO_PUBLIC env. Server secret manager and rotation. API and worker separate least-privilege keys where permitted; admin RBAC. No raw API response logs containing secret/auth data. DB migration + rollback + backup restoration verified.
