-- Per-book download totals (decision 0009). Rows are never deleted by the app or the deployer.
CREATE TABLE IF NOT EXISTS read_counts (
  book_id    TEXT PRIMARY KEY,           -- slug, same as the R2 folder
  n          INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL            -- epoch ms of the last increment
);
