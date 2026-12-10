# KAIRO Demo ledger

The API creates an anonymous guest with a single virtual balance of 10,000 USDC. Clients present the opaque guest token on subsequent requests. PostgreSQL stores its SHA-256 digest. Account data, quotes, simulated receipts and balances belong to that guest and ledger epoch.

To run the PostgreSQL integration suite, start the repository's local services with `scripts/dev-services up` from the project root, then run the following inside this directory.

```sh
npm ci
npm run typecheck
npm test
```

Alternatively set `TEST_DATABASE_URL` to a PostgreSQL database where the role can create schemas. Tests create a unique schema and remove it on completion. Market rates in the tests are synthetic fixtures. The engine receives production market observations exclusively from the server.

## Spot simulation

The supported mints are USDC (6 decimal places) and wrapped SOL (9). Both sides of a reference quote use timestamped CoinGecko USD prices, including the actual USDC price. The reference model estimates impact at 5 basis points, then deducts a 10 basis point simulated fee in the output asset. A size-specific provider observation already incorporates route impact, so only the simulation fee applies. Each receipt contains the precise source payload and cost breakdown. All amounts use integer base units, costs round up, and delivered amounts round down.

Quotes expire after 30 seconds or when their oldest observation reaches 120 seconds, whichever comes first. The client confirms the stored quote ID, minimum receive, account epoch and a stable idempotency key. Fill uses the locked quote, subject to expiry and sufficient funds. A valid retry returns its prior receipt. Concurrent requests serialize per guest against balance, epoch and revocation changes.

Reset advances the epoch, clears this ledger's prior balances, quotes and receipts, and records a new seed. An old fill cannot debit the new balance. Account logout revokes the guest token. The API owns the HTTP authentication boundary and market-data provider access. The engine operates solely on Demo tables.
