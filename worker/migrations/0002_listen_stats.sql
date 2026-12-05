-- Per-day anonymous listen-session aggregates (decision 0012). No ids, IPs or user agents.
CREATE TABLE IF NOT EXISTS listen_stats (
  day        TEXT    NOT NULL,            -- YYYY-MM-DD, device-local date of the session start
  book_id    TEXT    NOT NULL,            -- slug
  engine     TEXT    NOT NULL,            -- 'tinyvoca' | 'system'
  music      INTEGER NOT NULL,            -- 0 | 1
  jingle     INTEGER NOT NULL,            -- 0 | 1
  sessions   INTEGER NOT NULL DEFAULT 0,
  minutes    INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,            -- epoch ms of the last add
  PRIMARY KEY (day, book_id, engine, music, jingle)
);
