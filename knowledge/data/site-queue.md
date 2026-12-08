---
type: Data Store
title: siteQueue (Dexie v8), stats.user and D1 site_stats
description: Device queue of pre-aggregated site counts waiting to be sent, the device's user-flag dates, and the server table of per-Vietnam-day anonymous site counts in Cloudflare D1 (1-year retention).
tags: [stats, analytics, dexie, d1]
status: stable
generated: { by: claude-opus-5-5, at: 2026-12-08T14:00:00+07:00 }
---

Concept: [Site analytics](/domain/site-analytics.md). Decision: [0013](/decisions/0013-anonymous-site-analytics-d1.md).

# Device
- Dexie `version(8)` adds `siteQueue: 'key, day'`; row `{ key, day, event, book, dim, n }`,
  `key = day|event|book|dim`. Incremented in place; after a 2xx the sent `n` is subtracted (row
  deleted at 0); 400/413 delete; rows older than Vietnam today − 2 dropped; ≤ 2 000 rows.
- `settings` row `stats.user` → `{ first, day, week, month }` (dates, no id). Written in the same
  transaction as the `user.*` counts.
- Not part of the backup/export, the outbox or `syncStatus`.

# Server (D1 `tu-truyen-counts`, migration `worker/migrations/0003_site_stats.sql`)
```sql
CREATE TABLE site_stats (day TEXT, event TEXT, book_id TEXT, dim TEXT, n INTEGER, updated_at INTEGER,
  PRIMARY KEY (day, event, book_id, dim)) WITHOUT ROWID;
```
Upsert adds `n`. One upsert ≈ 1 row written (no secondary index). Range reads use the PK prefix
`day`. Cron `10 20 * * *` UTC deletes `day < Vietnam today − 365`. Steady size ≈ a few MB.
