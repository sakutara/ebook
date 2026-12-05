---
type: Domain Concept
title: Listen stats ("thống kê nghe")
description: What counts as an audiobook listen session, how it is measured on the device, delivered anonymously and offline-first, aggregated per day in D1 and shown to the owner only in the deployer.
tags: [stats, audiobook, worker, deployer]
status: stable
generated: { by: claude-opus-5-5, at: 2026-12-05T14:00:00+07:00 }
---

Decision: [0012](/decisions/0012-anonymous-listen-stats-d1.md). Spec: `openspec/specs/listen-stats/spec.md`,
`openspec/specs/worker/spec.md` (listen requirements). Store: [listenQueue / listen_stats](/data/listen-queue.md).

# Session

- Pure state machine `src/tts/listen-session.ts`: played time accrues only while the TTS player
  status is `playing`. A session **counts** when played ≥ 30 s; `minutes = min(600, ceil(played / 60 s))`.
- A pause > 10 min closes the session (ends at the pause moment); stop, end of book, leaving the
  book or `pagehide` end it. The next `playing` opens a new session.
- `day` = device-local `YYYY-MM-DD` of the first played moment; `engine` (`tinyvoca` | `system`)
  = voice engine at that moment; `music` / `jingle` = on (track set and volume > 0) at any played moment.
- `book` must be the catalog slug; a pre-v4 Drive id produces no record.

# Delivery

- `src/stats/listen-recorder.ts` feeds the session from `useListen` (`src/ui/reader/useListen.ts`)
  status changes, runs the 10-min timer, handles `pagehide` (`navigator.sendBeacon`, fallback
  queue add) and `visibilitychange`. `src/main.tsx` builds the queue from `getR2Config()` and starts it.
- `src/stats/listen-queue.ts` stores records in Dexie and sends them to `POST /listens`
  (body `text/plain`, `{ "v": 1, "sessions": [...] }`, 1–50 items, ≤ 16 KiB). At-least-once via the
  queue (a lost response may double-count one batch); the beacon path is at-most-once.
- Separate from the outbox on purpose: no `SyncBadge` entry, a failing `/listens` never blocks
  story requests or error reports. Errors are swallowed; reader and player never see them.

# Server and owner view

- Worker validates each item (slug, real date within UTC today ± 2 days, engine, minutes 1–600,
  booleans) and upserts valid ones; invalid ones are counted as `rejected`.
- Owner reads `GET /admin/listen-stats?from=&to=` (bearer, default last 30 days, span ≤ 366 days)
  from the deployer tab **Thống kê** (`deployer/src/ui/StatsTab.tsx`, summary in
  `deployer/src/listen-summary.ts`): totals (sessions, minutes, music/jingle ratio, engine split),
  per-day table, top 10 books by minutes.
- Readers see nothing about listen stats anywhere in the app.

# Accepted limits

Public unauthenticated endpoint (spam / D1 write quota shared with the read counter; optional
Cloudflare rate-limit rule), sessions offline > 2 days dropped, sessions lost on OS kill without
`pagehide`, slight over-count on the `system` engine.
