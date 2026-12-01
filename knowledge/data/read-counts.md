---
type: Data Store
title: readCounts (settings row) and D1 read_counts
description: Server table of per-book download totals in Cloudflare D1 and the device copy kept as one row of the Dexie settings table.
tags: [counter, d1, dexie, settings]
status: stable
generated: { by: claude-opus-5-5, at: 2026-12-01T10:00:00+07:00 }
---

# Server: D1 `tu-truyen-counts`, table `read_counts`

Migration `worker/migrations/0001_read_counts.sql` (applied by the owner with wrangler):

```sql
CREATE TABLE IF NOT EXISTS read_counts (
  book_id    TEXT PRIMARY KEY,           -- slug, same as the R2 folder
  n          INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL            -- epoch ms of the last increment
);
```

Increment: `INSERT INTO read_counts (book_id, n, updated_at) VALUES (?1, 1, ?2)
ON CONFLICT(book_id) DO UPDATE SET n = n + 1, updated_at = ?2`.
Read: `SELECT book_id, n FROM read_counts WHERE n > 0`.
Rows are never deleted by the app or the deployer. New migrations get the next number; never
edit an applied one.

# Device: Dexie `settings` row `readCounts`

No schema change (Dexie stays v5): `settings` is keyed by `key`, the value is free-form.

```ts
interface ReadCountsValue {
  fetchedAt: number                         // epoch ms of the last good counts.json
  counts: Record<string, number>            // slug -> n (only n > 0)
  bumps: Record<string, { n: number; at: number }>  // local +1 after a download; n = value shown
}
```

- Shown count = `max(counts[id] ?? 0, bumps[id]?.n ?? 0)`; a bump is dropped when
  `counts[id] >= bump.n` or `now - at > 10 min`.
- Not exported by `src/data/backup.ts` (cache, not user data) and not synced via the outbox.
- Deleting all saved books or app data does not need to clear it.
