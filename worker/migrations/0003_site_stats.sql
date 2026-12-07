-- Per-day anonymous site counts (decision 0013). No ids, IPs, user agents, URLs or free text.
CREATE TABLE IF NOT EXISTS site_stats (
  day        TEXT    NOT NULL,   -- YYYY-MM-DD, Asia/Ho_Chi_Minh day of the event (device clock)
  event      TEXT    NOT NULL,   -- pv | open | open.fail | dl.start | dl.ok | dl.fail | app.error | user.*
  book_id    TEXT    NOT NULL,   -- slug, '' for site-wide events
  dim        TEXT    NOT NULL,   -- screen | failure reason | cohort ISO week | ''
  n          INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,   -- epoch ms of the last add
  PRIMARY KEY (day, event, book_id, dim)
) WITHOUT ROWID;
