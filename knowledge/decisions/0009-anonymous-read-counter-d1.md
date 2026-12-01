---
type: Decision
title: 0009 Anonymous per-book read counter in Cloudflare D1
description: One server-side store is allowed — per-book download totals in a D1 database bound to the book Worker; narrows 0001 and extends 0008. No user or device data leaves the device.
tags: [worker, d1, counter, backend]
status: stable
generated: { by: claude-opus-5-5, at: 2026-12-01T10:00:00+07:00 }
verified:
  - { by: human:owner, at: 2026-12-01T12:00:00+07:00 }
---

# Context

The owner (2026-12-01, `add-read-counter`) wants a public "lượt đọc" count per book, stored in a
Cloudflare database and counted from EPUB downloads only. [0001](/decisions/0001-no-backend-local-first.md)
forbids a server database; [0008](/decisions/0008-r2-worker-book-source.md) allows only the R2
bucket and the Worker that serves it.

Options weighed (Cloudflare free tier):

| store | fit |
|---|---|
| **D1** (SQLite) | atomic `n = n + 1`; 100k writes/day, 5M row reads/day, 5 GB; one SELECT returns all counts |
| KV | 1k writes/day; read-modify-write loses concurrent increments — rejected |
| Durable Object | atomic, but one more class, migrations and binding for a single integer per book — rejected as heavier |

# Decision

- **One exception to 0001**: a D1 database `tu-truyen-counts`, binding `COUNTS` on the
  `tu-truyen` Worker, table `read_counts(book_id TEXT PRIMARY KEY, n INTEGER, updated_at INTEGER)`.
  It holds anonymous aggregate totals only. No user id, device id, IP or user agent is
  stored or logged. Everything a reader owns (positions, files, requests) stays on the device.
- **What counts** (in the Worker, not by an app call): a `GET` of `books/<slug>/<slug>.epub`
  carrying `r=1`, answered `200` (from R2 or the edge cache), whose body stream finished.
  HEAD, 304, 206/Range, 4xx/5xx, a cancelled stream, catalog, metadata and cover requests never
  count. The app adds `r=1` only to downloads a reader started (Đọc, Tải, reader deep link) and
  fetches them with `cache: 'no-store'`, so a repeat download on the same device reaches the
  Worker and counts; background refreshes of stale copies don't carry `r=1`.
- **Serving counts** (extends 0008): public `GET /counts.json` → `{ "schema": 1, "counts": { "<slug>": n } }`
  (only n > 0), `Cache-Control: public, max-age=300`, stored in the edge cache for 300 s.
  `catalog.json` is unchanged: the deployer stays its only writer.
- **Best effort**: counter failures never change a download response (increment runs in
  `ctx.waitUntil`, errors are swallowed). Counts can be inflated by scripts; accepted by the owner
  (BR answer Q-O7). No rate limit, no per-IP dedupe (carrier-grade NAT would undercount).
- **Cost guard**: one D1 write per completed download; at most one D1 read of all rows per
  5 minutes per edge location. The real ceiling is the Workers free tier (100k requests/day,
  shared with catalog and covers).

# Consequences

- The owner sets up D1 by hand once ([Deploy the R2 Worker](/playbooks/deploy-r2-worker.md)).
  The Worker must be deployed (with the binding) before the app release that reads `counts.json`.
- If `COUNTS` is unbound or D1 fails, downloads work as before; `counts.json` answers 503 and the
  app keeps its last counts ([Read count](/domain/read-count.md)).
- A deleted book's row stays in D1; the app ignores ids not in the catalog. A slug reused later
  inherits the old total (accepted; cleanup is out of scope).
- Any further server-side store needs its own decision.
