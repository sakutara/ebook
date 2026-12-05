---
type: Data Store
title: listenQueue (Dexie v7) and D1 listen_stats
description: Device queue of finished listen-session records waiting to be sent, and the server table of per-day anonymous listen aggregates in Cloudflare D1.
tags: [stats, audiobook, dexie, d1]
status: stable
generated: { by: claude-opus-5-5, at: 2026-12-05T14:00:00+07:00 }
---

Concept: [Listen stats](/domain/listen-stats.md). Decision: [0012](/decisions/0012-anonymous-listen-stats-d1.md).

# Device: Dexie `listenQueue` (schema v7)

`src/db/db.ts` `version(7)` repeats the v6 stores and adds `listenQueue: '++seq, day'`; no
upgrade function (new empty table). Old `version()` blocks untouched.

```ts
// row = ListenRecord (src/tts/listen-session.ts) & { seq?: number; createdAt: number }
{ book: string /* slug */; day: string /* YYYY-MM-DD device-local */
  engine: 'tinyvoca' | 'system'; minutes: number /* 1..600 */
  music: boolean; jingle: boolean; seq?: number; createdAt: number }
```

- Written and drained only by `src/stats/listen-queue.ts` (not the outbox `src/sync/*`).
- Cap 500 rows: `add()` drops the oldest beyond it. Before each send, rows with `day` older
  than device-today − 2 are deleted (the Worker would reject them).
- Sent oldest first, ≤ 50 per `POST /listens`; 2xx/400/413 delete the sent rows; 404/5xx/network
  keep them (backoff 1 → 30 min, in memory).
- Not exported by `src/data/backup.ts`, never written to `syncStatus`, never shown to the reader.
- No `VITE_R2_BASE_URL` → the queue is not created; no rows are written.

# Server: D1 `tu-truyen-counts`, table `listen_stats`

Migration `worker/migrations/0002_listen_stats.sql` (applied by the owner before the Worker gets
traffic: [Deploy the R2 Worker](/playbooks/deploy-r2-worker.md)). Same database as
[read_counts](/data/read-counts.md); `read_counts` is untouched.

```sql
CREATE TABLE IF NOT EXISTS listen_stats (
  day TEXT NOT NULL, book_id TEXT NOT NULL, engine TEXT NOT NULL,
  music INTEGER NOT NULL, jingle INTEGER NOT NULL,
  sessions INTEGER NOT NULL DEFAULT 0, minutes INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (day, book_id, engine, music, jingle)
);
```

- Write (`worker/src/listens.ts` `listenStore.add`): rows grouped by key, one `db.batch` of
  `INSERT … ON CONFLICT(...) DO UPDATE SET sessions = sessions + excluded.sessions,
  minutes = minutes + excluded.minutes, updated_at = excluded.updated_at`.
- Read (`listenStore.range`): `WHERE day BETWEEN ?1 AND ?2 ORDER BY day, book_id`.
- No ids, IPs or user agents are stored. Rows are never deleted (no retention job).
