CREATE TABLE IF NOT EXISTS sync_runs (
  id TEXT PRIMARY KEY, started_at INTEGER NOT NULL, finished_at INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ok','failed','unconfigured')),
  message TEXT NOT NULL, payload TEXT
);
CREATE INDEX IF NOT EXISTS sync_runs_time ON sync_runs(started_at DESC);
CREATE INDEX IF NOT EXISTS sync_runs_status_time ON sync_runs(status,started_at DESC);
CREATE TABLE IF NOT EXISTS price_history (
  product_id TEXT NOT NULL, shop TEXT NOT NULL, variant_key TEXT NOT NULL,
  channel_key TEXT NOT NULL, observed_at TEXT NOT NULL, price REAL NOT NULL,
  stock TEXT NOT NULL, url TEXT NOT NULL, variant TEXT NOT NULL, channel TEXT NOT NULL,
  PRIMARY KEY(product_id,shop,variant_key,channel_key,observed_at)
);
CREATE INDEX IF NOT EXISTS price_history_time ON price_history(observed_at);
