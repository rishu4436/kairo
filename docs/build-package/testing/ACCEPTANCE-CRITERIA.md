# Acceptance and testing gates

All checklist items require actual evidence, not a promise. Use `docs/STATUS.md` with ID, status, commit, environment, exact command, output path, timestamp and caveat. Coverage targets and budgets are proposed engineering targets, not test results. Test in CI with unit/integration, deterministic provider fixtures, local emulator/Fake Wallet, native Maestro flows and real Android device. Protect test credentials. Local Devnet/fork and dry run internal only. No real transaction in automated suite.

| ID | Acceptance test / pass condition |
|---|---|
| A01 | Initial Git commit official `npx solana-mobile@latest create` template documented; unmodified baseline builds. |
| A02 | Native Android APK installs/launches without browser shell; real native screen navigation. |
| A03 | MWA connect, cancel, disconnect, reconnect, signMessage and signTransaction on compatible Android/Fake Wallet, proof captured, network labeled. |
| A04 | Seeker Connect fallback tested; real Seeker/Genesis Token hardware test or clearly disclosed missing device. |
| A05 | Brand asset matches supplied ribbon K; EVE consistent; 5 tabs Home/Markets/Trade/Wealth/Portfolio, exactly two public modes. |
| A06 | Demo seed 10,000 virtual USDC; no wallet required; reset does not touch live state. Real market data with attribution. |
| A07 | Mode-switch race, logout, wallet-switch, deep links and account isolation; no demo/live bleed. |
| A08 | Real CoinGecko authenticated API proof redacted; markets, candles, pools, wallets and plan-gated coverage; no fabricated fallback. |
| A09 | Audit every CoinGecko display including EVE, charts, wallet and widgets, linked correct attribution. |
| A10 | Test 401/403/429/timeouts/malformed payload/stale data; global budget, cache, dedup and limiter work. |
| A11 | Secrets scan Git history, APK decompile/Hermes bundle, logs and release artifacts; no key. Any leak blocks release and requires rotation. |
| A12 | Search duplicate tickers/malicious metadata/invalid mints; validate actual chain identity and decimals. |
| A13 | Indicator golden datasets, missing/duplicate candles, incomplete timeframe, no future lookahead. |
| A14 | PnL/portfolio invariants: unknown cost, transfers, receipts, liabilities, no double count; benchmark timestamps match. |
| A15 | Spot native quote→review→sign→reconcile; insufficient balance, expired quote, rejection, RPC outage, unknown status, duplicate submission. Live requires authorized small mainnet proof. |
| A16 | Transaction validator rejects unexpected signer, recipient, extra instruction, transfer, program, ALT, changed message or chain. |
| A17 | Orders and recurring: create/cancel/partial fill/expiry/return funds and state reconciliation against verified venue; otherwise disabled. |
| A18 | Perps: funding interval, fee, margin, liquidation model, adverse oracle, opening and closing/keeper lifecycle; never enable without close proof. |
| A19 | Lending: shares, supply/withdraw; borrow/repay/collateral, stale oracle/health, liquidity, rate variability and recovery. |
| A20 | Staking/vault: eligible asset, rate, delay, deposit and exit, no double counting. |
| A21 | RWA issuer/mint/rights and region verified; stale reference unavailable; no ineligible route. |
| A22 | Position-size exit quote, no route, aggregate indicative warning; stress test without broadcast. |
| A23 | Wallet research and manual mirror: source signature, price changes, ambiguous transfers, PnL methodology, watch-only cannot execute. |
| A24 | Automation: opt-in limits, duplicate source events, revoke/expiry/pause and adverse scenario; paper only if no verified live scope. |
| A25 | EVE answer uses source/as-of, exact current context, deterministic calculation, no unsupported recommendation, injection and cross-user tests, no signing tool. |
| A26 | EVE draft requires explicit user review; mic permission, voice fallback, no hidden recording. |
| A27 | Real push delivery and quiet hours; alert evidence/dedup; notification deep link cannot broadcast; logout revokes token. |
| A28 | Android share/QR: malformed schemes/addresses/link injection, permission deny, paste fallback, no automatic action. |
| A29 | Native widgets: refresh timestamp, hidden balance, correct deep link, logout clears private data. |
| A30 | Payments send/receive/request verification, duplicate/under/overpayment, address book. Real fund test approved separately. |
| A31 | Bridge/ramp/gasless: actual supported route, fees, region, return/cancel/recovery; unavailable routes disabled. |
| A32 | Demo ledger property tests (balance/reserves, idempotency, concurrent fills, reset, debt, simulated liquidation/funding), no negative unexplained balances. |
| A33 | Backtest reproducibility, no lookahead, costs/fees, partial coverage, missing history, comparison and export. |
| A34 | Rewards/referrals: idempotency, self-referral, abuse, reversal audit, no token promise. |
| A35 | Auth replay/expiry/revocation, object-level auth, session rotation, Keystore, biometrics; no backend key. |
| A36 | Admin MFA/RBAC, flag approval/audit, no arbitrary transfer, incident kill switch and restore. |
| A37 | Native layout: small/large screens, light/dark, Hindi/English, font scaling, TalkBack, reduced motion, keyboard, Android back. |
| A38 | Performance: startup, scroll, chart frames, cache hit, memory/battery, network recovery; measure on real mid-range Android, document device. Target responsive UI/60fps where supported, no hard claim. |
| A39 | Real APK signed/verified, clean install and upgrade, public URL/hash, backend health/TLS, DB migrations/backups, monitoring. |
| A40 | Public repo, README/setup/env.example, provenance, actual screenshots 2–4, max 3-minute demo, real wallet flow and API evidence, track/eligibility rules. |

## Real-fund gates
Per module: docs and capability evidence → unit/integration → wallet emulator/device → local simulation/fork where possible → mainnet dry run (internal) → human-approved controlled test with dedicated wallet, small cap and allowlisted mint/program → confirm chain and venue state/exit → security review → explicit feature flag approval → beta → public. Never spend during agent work without explicit human approval. Use read-only public mainnet addresses to test analytics. A missing credential, hardware, region, protocol minimum, or provider permission is a blocker, not failed proof of concept to hide. Record exact remaining test. No simulated results in actual live receipts or demo video claims. No blanket "all passed" unless logs exist.

## Suggested commands (adapt to actual scripts)
`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration`, `pnpm test:mobile`, `adb devices`, `adb install -r <apk>`, `maestro test .maestro`, `apksigner verify --verbose <apk>`, `gitleaks git`, `gitleaks dir`, inspect APK via jadx/apktool and secret pattern scanning (never echo real key). Validate actual package manager/script names and test tools; don't claim these scripts exist before implementing.
