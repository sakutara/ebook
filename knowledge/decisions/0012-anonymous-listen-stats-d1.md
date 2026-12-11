---
type: Decision
title: 0012 Anonymous per-day listen-session stats in Cloudflare D1
description: Second server-side store under 0009 — per-day aggregates of audiobook listen sessions in the same D1 database, sent offline-first by the app, readable only through the admin API. No user or device data.
tags: [worker, d1, stats, audiobook, backend]
status: stable
generated: { by: claude-opus-5-5, at: 2026-12-05T10:00:00+07:00 }
verified:
  - { by: human:owner, at: 2026-12-05T11:49:39+07:00 }
---

# Context

The owner (2026-12-05, `add-listen-stats`) wants internal-only numbers on audiobook use
([0010](/decisions/0010-on-device-tts.md)): how many sessions, how long, which engine, whether
music and the jingle are on, which books. [0009](/decisions/0009-anonymous-read-counter-d1.md)
allows one server store (per-book download totals) and says any further server-side store needs
its own decision. Listening happens on the device, so — unlike downloads — the Worker cannot
observe it; the app must report it.

Options weighed:

| option | fit |
|---|---|
| **Same D1 `tu-truyen-counts`, new table, aggregated per day** | no new binding or setup; atomic upserts; small row count |
| Per-session rows in D1 | idempotent by session id, but keeps one row per listen; the owner chose aggregates |
| Workers Analytics Engine | built for events, but a new binding, SQL API token for reads, sampling — heavier for a few rows a day |
| Third-party analytics | sends data off Cloudflare, cookie/consent concerns — rejected |

# Decision

- **Second exception to [0001](/decisions/0001-no-backend-local-first.md)**: table
  `listen_stats` in the existing D1 database `tu-truyen-counts` (binding `COUNTS`, migration
  `worker/migrations/0002_listen_stats.sql`). Key `(day, book_id, engine, music, jingle)` →
  `sessions`, `minutes`, `updated_at`. Aggregates only; no user id, device id, session id,
  IP or user agent is sent, stored or logged.
- **What a session is** (decided on the device): ≥ 30 s of audio actually played; ends on stop,
  end of book, leaving the book, `pagehide`, or a pause > 10 min. One record per session:
  book slug, device-local day of its start, engine (`tinyvoca` | `system`), minutes
  (⌈played/60 s⌉, max 600), music on/off, jingle on/off.
- **Transport**: public `POST /listens` on the book Worker, body `text/plain` JSON (no CORS
  preflight), ≤ 50 records, ≤ 16 KiB. Invalid records (slug format, day outside ±2 days of
  server UTC date, engine, minutes 1–600) are skipped; 503 when `COUNTS` is unbound or D1
  fails. The app queues records in its own Dexie table (`listenQueue`), not the user-data
  outbox, sends when online and beacons the last session on `pagehide`. Delivery is best
  effort (rare double count or loss accepted).
- **Reading**: only `GET /admin/listen-stats?from=&to=` behind the existing admin token and
  origin list; shown in the deployer's Thống kê tab. Nothing is displayed to readers.
- **Cost guard**: ≤ 50 upserts per request in one `batch`; D1 writes share the free-tier
  budget with [0009](/decisions/0009-anonymous-read-counter-d1.md).
- **Owner verification (2026-12-05, "Duyệt hết")**: plan and decision approved; the accepted
  day window stays **±2 days** of the server UTC date (owner took the default).

# Consequences

- The owner applies migration 0002 and deploys the Worker before the app release
  ([Deploy the R2 Worker](/playbooks/deploy-r2-worker.md)); an app talking to an old Worker
  keeps its records and retries.
- Stats can be inflated by scripts (same stance as 0009); a Cloudflare rate-limiting rule on
  `/listens` is the no-code mitigation if it happens.
- Rows are never deleted by the app or the deployer; cleanup is out of scope.
- Showing any listen number publicly, or storing anything per user/device, needs a new decision.

# Amendment

- 2026-12-11: [0015](/decisions/0015-vieneu-turbo-on-device.md) (draft) adds engine value `vieneu`; no schema change; Worker deploys before the app.
