# Canonical native screen specifications

Build responsive screens in dp, not pixel-perfect fixed device dimensions. Reference canvas 390×844 logical dp, safe area top/bottom from Android. At widths below 360 wrap labels, scroll tabs and put detail rows on separate lines, not tiny text. Support landscape where reasonable, font scaling, talkback and reduced motion. Every data screen has loading/skeleton, refresh, empty, error, offline, stale and unavailable states. Every financial action has review and confirmation/result, no single-tap broadcast. Add accessibility labels to charts, changes, icon-only actions, toggles. Long lists virtualized, filter/search sticky. CoinGecko attribution visible adjacent to relevant data and accessible link. Mode label Demo or Live near balance and confirmation. Price and balance examples in visual assets are illustrative only.

## Navigation graph
Root: Splash → Onboarding → Explore/Demo or Live connect → Main tabs. Auth sheets available from all tabs. Tabs keep independent native stacks. Home → Notifications, EVE, Account, Search, Pay/Receive, Activity. Markets → Market category → Asset detail → Trade/Wealth/Compare; Radar → Wallet details → Follow/Review trade. Trade → Spot/Perps/Orders → Review → Wallet → Receipt. Wealth → Savings/Borrow/Staking/Vault/Compare → Opportunity → Review → Wallet → Position. Portfolio → Account selector/Assets/Positions/History → Detail → Protect/Journal/Export. Global EVE sheet → full chat → source/asset/draft intent routes. Rewards, Strategy Lab, Security Center, Support and Settings reachable via profile or relevant shortcuts. Native back button closes modal first, then stack; auth handoff restores route. Deep links validate allowlist, never initiate payment or sign.

## Screen inventory and contracts

| ID | Screen | Visible layout and interactions | Required data/actions |
|---|---|---|---|
| O01 | Splash | Ribbon symbol + wordmark centered on midnight, brief native splash | Asset bundled; no network gate |
| O02 | Welcome | EVE hero, headline, Get started, existing wallet, explore | Onboarding, privacy links |
| O03 | Preferences | Beginner/Trader/Investor/DeFi, theme/language, continue | Save editable choices |
| O04 | Mode selection | Two cards only: Demo $10,000 / Live self-custody | Demo seed, Live wallet route |
| O05 | Wallet connect | Seeker option if compatible; MWA chooser; embedded create if vetted; read-only explore | Real MWA authorization/sign-in, errors, recovery |
| O06 | Account manager | Selected wallet, linked wallets, watch-only separate, add/disconnect | Proof of ownership, SIWS, scoped selection |
| H01 | Home | Top logo/account/mode/search/EVE/bell; large net worth & eye; change, chart & range; four quick actions; EVE daily insight; watchlist and positions | Mode-specific balance, sources, watchlist, EVE insight |
| H02 | Search | Search field and recent items; assets/mints/wallets/protocols/news/actions | Validated search, debounce, disambiguation |
| H03 | Notifications | Unread, type, time, severity; event detail evidence; review/simulate | Real rules and delivery, no auto-sign |
| H04 | Activity | Chronological grouped activity, type/mode/wallet/status filters, transaction detail | Verified chain receipts or explicit demo records |
| H05 | Preferences | Theme, language, currency, privacy, security, account, support | Persist and clear on logout |
| M01 | Markets | Search, horizontally scrollable categories, spotlight, watchlists, ranked rows, filters | CoinGecko markets, price/change/volume/market cap |
| M02 | Long-tail Radar | Pool table, filters chips, liquidity/age/volume/holders, sorting | CoinGecko onchain pools/megafilter if entitled |
| M03 | Asset detail | Identity, price, chart/timeframe, overview/onchain/research/position, sticky Buy/Sell | CoinGecko market and pool data; wallet/quote actions |
| M04 | Pro chart | Candles, indicators, drawing/annotation, timeframe, crosshair | Actual candle series, native rendering, deterministic indicators |
| M05 | Pool detail | Pool pair/address/DEX, liquidity, volume, OHLCV, recent trades | Pool data and attribution |
| M06 | Holders/traders | Concentration chart, top rows, history, method and limitations | Verified holder/trader data, known-address labels |
| M07 | Compare | Selected assets, normalized return chart and metric comparisons | Consistent series & timestamps |
| M08 | News | Relevant headlines, source/time, asset filters, external link | Licensed/verified feed, no made-up summaries |
| M09 | Calendar | Date-based event list, upcoming/past filters, source and timezone | Verified event data only |
| M10 | RWA discovery | Stocks/ETFs/commodities, issuer, actual token price and eligibility | Verified mint registry, CoinGecko RWA data |
| M11 | RWA detail | Underlying/token price separate, issuer, terms, hours, price deviation, liquidity | Actual ratio/reference if fresh; eligible action |
| M12 | Stablecoins | Peg, liquidity, availability, changes, risk evidence | CoinGecko and source details |
| M13 | Derivatives markets | Venue, mark/index, funding period, OI, volume, filter | Perps adapter + market data |
| M14 | Smart Money | Wallet search, top trader lists, favorites, follow feed | Public wallet/trader analytics, evidence |
| M15 | Wallet profile | Address, balances, trades, PnL, hold time, win rate, source coverage | CoinGecko wallet/RPC; watch-only no signing |
| M16 | Mirror review | Observed vs current trade, actual quote, amount, slippage, select wallet | Fresh draft intent, manual review |
| M17 | Automation policy | Limits, tokens, venues, expiry, pause/revoke, activity | Paper policy, live only vetted delegated authorization |
| T01 | Trade | Spot/Perps/Orders selectors, Guided/Pro toggle; chart/context and action | Native order UI, current mode |
| T02 | Token picker | Search and balances, chain/mint labels, verify, recent | Asset registry and decimals |
| T03 | Spot form | Pay/receive cards, switch direction, MAX, quote, impact, min receive, Review | Jupiter live quote, typed inputs |
| T04 | Trade review | Mode, wallet, exact asset, fees, amount, route, min receive, warnings, confirm | Intent and transaction validation; explicit user sign |
| T05 | Receipt | Submitted/pending/confirmed/failed, timestamp, signature/explorer or Demo label | Chain/venue reconciliation, retry rules |
| T06 | Limit/TP/SL | Price, expiry, deposit, order type and fee; review | Verified venue capability; cancel/replace |
| T07 | Recurring | Amount, cadence, total, start/end, schedule, cancellation | Verified recurring venue or demo |
| T08 | Orders | Active/history, fills, locks, cancel, filter | Actual state machine |
| T09 | Perps | Market, long/short, leverage, notional, collateral, funding, liquidation, review | Venue-specific margin/risk and oracle |
| T10 | Perps position | PnL, margin, funding paid, TP/SL, close/partial close, history | Real venue lifecycle, pending keeper state |
| T11 | Funding detail | Rate period/history (if available), direction, hold cost scenario | Actual source, assumptions |
| W01 | Wealth | Deposit/borrow summary, Earn/Borrow/Stake/Vault cards, opportunities, positions, simulator | Real protocol data and rate basis |
| W02 | Savings/yield compare | Asset/rate/APY/fees/liquidity/risk, compare | Eligible documented markets |
| W03 | Earn detail | Strategy/pool, amount, deposit/withdraw review, share value | Protocol adapter, actual share and fee preview |
| W04 | Borrow market | Collateral and borrow asset, health preview, available capacity | Actual supported collateral, risk formula |
| W05 | Borrow position | Debt, collateral, rate, oracle, liquidation, add/repay/rescue/withdraw | Fresh state, explicit approval |
| W06 | Staking | Native SOL/LST selection, exchange rate, APY, exit delay | Vetted stake provider |
| W07 | Vaults | Strategy, risks, manager, fees, deposit/withdraw eligibility | Vetted vault adapter |
| W08 | Baskets | Allocation editor, 100% total, drift, per-leg preview | Saved plan; actual execution per verified leg |
| W09 | Capital simulator | Sliders/inputs, allocation chart, interest, stress scenario, assumptions | Deterministic calculation, no broadcast |
| P01 | Portfolio | Net worth, chart, account selector, allocation bar, assets/DeFi/perps/RWA/debt | Actual holdings + positions or isolated Demo ledger |
| P02 | Asset holding | Amount, cost basis coverage, PnL, exit estimate, trade history | Actual market and quotes, no double counting |
| P03 | Exit simulator | 25/50/75/100 or amount, market vs executable value, price impact | Size-specific quote, labeled estimate |
| P04 | Benchmark | Portfolio vs BTC/SOL normalized series, period, cash-flow method | Actual history and method |
| P05 | Journal | Trade list and notes, filters, strategy tags, metrics | Actual event data and user notes |
| P06 | Export/share | Format, range, privacy preview, confirm | CSV/JSON and share cards with redaction |
| A01 | EVE sheet | Small character, context chips, quick questions, input, expand | Context-aware deterministic tools and optional LLM |
| A02 | EVE chat | EVE hero/animation, messages, evidence cards, citations, suggested actions, mic | Sources and timestamps, draft intent only |
| A03 | EVE chart insight | Indicator/level annotations on actual chart, evidence | Calculated levels, not invented |
| S01 | Protect | Alerts, risk evidence, positions health and liquidity | Real rule engine |
| S02 | Alert editor | Asset/wallet, type/threshold, channel, quiet hours, delete | Validated rule and notification consent |
| S03 | Risk detail | Trigger, before/after, sources, fresh quote/review, pause | No direct execution from notification |
| S04 | Security center | Biometrics, sessions, connected wallets, permissions, recovery, pause | Revocation, verified on-chain permissions if supported |
| L01 | Strategy Lab | Strategy templates/custom inputs, date range, assumptions, run | Backtest job, data limits |
| L02 | Backtest result | Equity curve, drawdown, metrics, trades, assumptions, coverage | Reproducible actual model, no lookahead |
| L03 | Paper activity | Simulated strategies, orders, positions, reset | Isolated Demo ledger |
| F01 | Send | Recipient/QR, token/amount, memo, fee, review | Real native sign only in Live |
| F02 | Receive | Address, QR, chain/mint, copy/share | Validated address |
| F03 | Request | Amount/token, expiry, share link/QR, receipt status | Nonexecuting request + real verification |
| F04 | Bridge | Source/dest, asset, fees, min receive, provider, progress/recovery | Verified route and region |
| F05 | Fiat funding | Provider, amount, fees, eligibility, consent and status | Regulated provider handoff if available |
| F06 | Dust | Eligible balances, exclude spam, individual estimates, review | Actual quote, approved batch or per leg |
| R01 | Rewards | XP, rank, activities, referral, terms | Server ledger, no airdrop promise |
| R02 | Seeker | Verification, SKR balances/market, eligible benefits | Mainnet registry, true device check |
| N01 | Widgets setup | Widget preview, balance privacy and refresh status | Native AppWidget, no fake realtime |
| N02 | Share/QR intake | Parsed identity and preview, safe choices | Validate intents, no signing |
| X01 | Support | FAQs, report issue, trace ID, status | Redacted diagnostics and user consent |
| X02 | Privacy & legal | Terms, risk disclosures, region, data export/delete | Actual controls, immutable-chain notice |

## Interaction details and screen geometry
Use header row ~56dp (brand symbol 24dp, avatar 32dp, mode chip 64–80dp, search/bell target 48dp with responsive overflow). Main content gutter 20dp; bottom bar ~64dp + system inset; active tab lavender, inactive muted. Home chart occupies about 104–132dp, performance range below, 4 equal quick action buttons with 48dp target; EVE card 96–124dp; watchlist 56–64dp per row. Markets uses search 48dp then horizontal chips, no huge hero at expense of rows. Asset chart 200–240dp, draggable crosshair; use action footer separate from system nav. Trade cards 104–128dp, no small text; confirm as bottom sheet or full screen depending risk. Wealth card ~104dp, opportunities list with rate and source, not exaggerated yield graphic. Portfolio allocation/metric layout, debts visually distinct. EVE chat hero collapses on scrolling; composer fixed above keyboard with send/mic, citations inline and action drafts separate. Real data labels and market values do not use hard-coded examples. In light theme show same hierarchy, dark wordmark/contrast. Generated reference art has a different icon and EVE tab; do not implement these inconsistencies.
