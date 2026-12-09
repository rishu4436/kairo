# Integrations and validation matrix

As of 9 Dec 2026, official documentation links checked for core constraints. This is a selection/verification plan, not proof of authenticated access or provider execution. Read official docs on implementation day, pin versions, inspect OpenAPI and SDK types, verify actual plan rights and account eligibility. All user financial execution must pass live gates.

## Authoritative references
- Track: https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data
- Templates: https://templates.solanamobile.com/ ; https://solana.com/developers/templates/expo-kit-wallet
- Mobile skills: https://github.com/solana-mobile/solana-mobile-skills ; https://docs.solanamobile.com/
- Seeker Connect: https://github.com/solana-mobile/seeker-connect ; https://solana-mobile.github.io/seeker-connect/api/
- CoinGecko: https://docs.coingecko.com/ ; https://www.coingecko.com/en/api ; https://www.coingecko.com/en/api/wallet ; https://brand.coingecko.com/resources/attribution-guide ; https://docs.coingecko.com/llms.txt
- Jupiter: https://developers.jup.ag/docs ; https://developers.jup.ag/docs/swap/order-and-execute ; https://github.com/jup-ag/agent-skills
- Candidates (not verified for our accounts/regions): https://github.com/Kamino-Finance ; https://docs.drift.trade/ ; https://docs.xstocks.fi/ ; https://www.jito.network/ ; https://sanctum.so/ ; https://www.privy.io/ ; https://www.turnkey.com/ ; https://docs.phantom.com/
- Inspiration only: https://dreamcash.money/ ; https://jup.ag/ ; https://dexari.com/ ; https://zerion.io/ ; https://cielo.finance/ ; https://defisaver.com/ . Use public product pages, not proprietary artwork or code.

## CoinGecko core mapping
Use pro API documented base URL and server-only auth. `solana` network ID for onchain endpoints; verify exact path/parameter names from current endpoint index. Explicitly test each capability and HTTP status with key; don't assume plan grants Enterprise or every historical series. Keep a machine-readable capabilities.json with `supported`, `verifiedAt`, `coverage`, `source`, `reason`, `limit` and examples redacted. Cache TTL is proposed upper freshness target, tune to provider frequency/credits. Don't poll faster than needed.

| Capability | API family / known documented route example | User surfaces | Refresh target |
|---|---|---|---|
| Crypto markets | `/coins/markets`, `/simple/price` | Home/Markets/portfolio/compare | 30–90s shared cache |
| Metadata | `/coins/{id}`, search | Asset pages/search | 1–24h |
| History | `/coins/{id}/market_chart`, OHLC | Charts/indicators/backtests | 1–15min depending timeframe |
| Token price & pools | onchain network token price, top pools/token info | Long-tail, risk, token detail | 30–120s |
| Pool candles/trades | onchain pool OHLCV, pool trades | Pro chart/trade feed | shared stream or 30–120s |
| Pool filter | onchain megafilter | Radar | 1–5min, limited pagination |
| Holders/traders | token top holders, holder history, top traders | Distribution, Smart Money | 5–60min |
| Wallet balances/trades/PnL | `/onchain/networks/{network}/wallets/{address}/trades` and documented wallet balance/PnL families | Portfolio/Smart Money/EVE | 30s–5min user-triggered; watch rules slower |
| RWA | dedicated RWA endpoints/registry mappings | RWA markets and research | per feed cadence |
| Derivatives | exchange/ticker and derivatives endpoints | funding/OI where covered | 1–5min |
| News/insights | verify entitlement + source license; supplementary provider if needed | news/calendar/EVE | 5–30min |
| Streaming | official WebSocket channels; webhooks where supported | live prices/trades/candles & alerts | shared subscriptions, validate billing |

REST budget Analyst reported 500,000 monthly credits, 500 RPM; actual dashboard and key capabilities authoritative. Reserve credits for interactive wallet research, use batch endpoints, shared caching, global rate limit and credit estimation; alerts at 60/80/95%, degrade noncritical background polling. No public generic API proxy, no raw redistribution, no direct key on mobile. Read actual guide for crypto vs GeckoTerminal/onchain attribution; use linked approved text and appropriate brand assets. Source each derived calculation. A CoinGecko price is not an executable quote or liquidation oracle. Do not fabricate unavailable RWA reference or historical supply/funding.

## Protocol adapter contract
Every adapter implements `id`, `capabilities(ctx)`, `markets(query)`, `positions(wallet)`, `quote(intent)`, `buildOrFetchTransaction(quote)`, `validateMessage(message, intent, quote)`, `simulate`, `submitApproved`, `reconcile`, `cancelOrClose` as applicable. Return supported actions, required approvals, max amount, expiry, fees, rate basis, region, token program, protocol addresses, provenance, freshness. A read-only adapter never exposes execute. Explicit `NOT_SUPPORTED`, `MISSING_CREDENTIAL`, `REGION_RESTRICTED`, `STALE_ORACLE`, `NO_ROUTE`, `VALIDATION_FAILED`, `WALLET_UNAVAILABLE`, `MINIMUM_NOT_MET`, `EXECUTION_DISABLED` typed errors. No generic blind instruction relay. Keep program allowlists per adapter from official deployment registry and version. Never hardcode guessed program IDs/mints. Validate transaction lookup tables, supported versions, fee payer, signer and all transfers/programs; reject unrecognized instructions. If provider co-signs/gasless, honor documented order without invalidating signature, enforce bounds or disable. Reconciliation on chain finality and venue state.

| Domain | Candidate | Required proof before execution |
|---|---|---|
| Spot | Jupiter Swap V2 GET `/swap/v2/order` → user sign → POST `/swap/v2/execute` | fresh order, decoded message, simulation, real test swap both directions + chain receipt |
| Limit/TP/SL | Jupiter Trigger V2 (current documented auth/order types) | create, open, cancel, return funds, actual fill where feasible; inspect vault/escrow custody |
| Recurring | Jupiter Recurring / supported Trigger schedule | create, schedule, cancel, actual execution lifecycle; no server key |
| Perps | Jupiter Perps vs Drift or other verified Solana venue | market/oracle state, collateral, open/modify/close, keeper/co-sign requirements, fees/funding/margin; no unsupported order type |
| Lending | Jupiter Lend, Kamino | actual deposit/withdraw shares, borrow/repay and collateral health, oracle, liquidity |
| Staking | native SOL, Jito/Sanctum routes | stake/mint and exit/redeem lifecycle, reserve and delay |
| RWA | official issuer registry/xStocks and liquidity via Jupiter | exact mint + rights/eligibility, quote, permitted swap and close, reference price separately |
| Vaults | documented established venue | deposit/withdraw, shares, strategy, liquidity/fees and restrictions |
| Wallet | MWA; Seeker Connect; vetted embedded provider | native device authorization, session, cancel/reconnect, sign, recovery (embedded), no backend unilateral control |
| Bridge | vetted supported provider | source/destination token mapping, fees/min receive, source wallet, finality/recovery; test transfer with approval |
| Fiat | regulated provider | eligibility, rate/fees, KYC handoff, success/cancel/return; no sensitive docs in KAIRO |
| Notifications | FCM | permission, device token, real delivery while foreground/background, deep link, logout opt-out |
| Seeker/SKR | official Solana Mobile SDK and registry | compatible device + verified Genesis Token ownership, actual SKR asset identity; real device test needed |
| Copy/rescue automation | verified limited delegation mechanism | opt-in, cryptographic/policy spend bounds, expiry, revoke, pause and adverse scenario; otherwise demo/manual only |

Production protocol discovery must be verified individually. No mandatory custom smart contract; if required, audit and test before live. Fork tools (e.g. Surfpool) and devnet are internal testing only. Mainnet deployment of our app does not mean every execution provider is enabled.
