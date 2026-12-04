# AUDIOX V1.3 — Auto Price Sync

Open `public/index.html` for a standalone snapshot preview: 30 models, 20 previously sourced reference offers, 4 stores. No retailer API credentials or live feed included. Illustrations are not product photos. Prices exclude shipping/coupons.

## Cloudflare setup (not yet deployed)
1. Install Node.js 22+; authenticate: `npx wrangler login`.
2. Create D1: `npx wrangler d1 create audiox-db`. Replace `REPLACE_WITH_D1_DATABASE_ID` in `wrangler.jsonc` with the returned database ID. Do not commit credentials.
3. Apply migrations: `npx wrangler d1 migrations apply audiox-db --local` for local tests, and `npx wrangler d1 migrations apply audiox-db --remote` for production.
4. Obtain an authorized HTTPS provider that returns the documented `schema:2` JSON (see `prices.example.json`, which is synthetic only). Configure `PRICE_FEED_URL` and optionally `PRICE_FEED_TOKEN` via Worker secrets (`npx wrangler secret put PRICE_FEED_URL`, `npx wrangler secret put PRICE_FEED_TOKEN`) or dashboard. Use uncommitted `.dev.vars` for local tests.
5. `npx wrangler dev --test-scheduled` for local Worker testing; trigger `http://localhost:8787/__scheduled?cron=0+*+*+*+*` locally. Deploy only when ready: `npx wrangler deploy`. Verify cron, logs, D1 binding, and feed. Cron uses UTC; hourly at minute 0. UI displays Asia/Bangkok time. Next scheduled time is an estimate, not a guarantee of execution.

## Behavior
- Scheduled handler fetches the authorized provider hourly; public GET `/api/prices` reads stored state only (no user-triggered external requests). UI polls D1 through the Worker every 5 minutes or on button click.
- Exact normalized model match; explicit variant, channel, stock, THB, source timestamp and allowlisted retailer URL required. Upstream provider must supply a complete offer snapshot each successful run. Missing offers drop out of the latest provider snapshot (reference snapshots may still display clearly labeled).
- Last successful snapshot is retained if sync fails; logs attempt and last success separately. Source time is never replaced with sync time. Feed records older than 24h are labeled stale and excluded from price comparisons; comparisons also disabled during sync failure/delay. The card minimum includes reference offers and is not a verified current buy price. Stock is provider-reported.
- D1 transaction stores snapshot + deduplicated observation history. Retains 90 days of observations/logs plus last successful snapshot. Same product/shop/variant/channel/source timestamp is one history record; if provider changes price without changing timestamp, history keeps first record. History graph not yet exposed. No auto-import of old reference offers into history.
- Source feed access is not yet implemented for individual stores; an authorized provider and database must be configured to enable real syncing. No deployment was performed.

## Tests
`node --test *.test.mjs` uses Node SQLite in-memory as a D1 adapter and mocked HTTP responses. Tests include model/variant, source validity, repeat observation deduplication, failures, stale sync, no configuration, read-only public API, and out-of-order runs. Real Cloudflare bindings and actual provider still require integration tests.
