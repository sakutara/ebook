---
type: Decision
title: 0013 Anonymous per-day site analytics in Cloudflare D1
description: Third server-side store under 0009/0012 — per-Vietnam-day aggregate counts of page views, book opens, downloads, failures and device-side user flags, pre-aggregated on the device, sent to POST /tally, kept 1 year, readable only through the admin API. No identifier. Plus Cloudflare Web Analytics for referrer/country/device.
tags: [worker, d1, stats, analytics, backend]
status: stable
generated: { by: claude-opus-5-5, at: 2026-12-08T10:00:00+07:00 }
verified:
  - { by: human:owner, at: 2026-12-08T12:00:00+07:00 }
---

# Context

The owner (2026-12-08, `add-site-analytics`) wants internal numbers on page views, book opens,
downloads (started / succeeded / failed), open failures and traffic over time.
[0009](/decisions/0009-anonymous-read-counter-d1.md) and
[0012](/decisions/0012-anonymous-listen-stats-d1.md) each say any further server-side store
needs its own decision. Most of these events happen on the device (pages served from the
service-worker cache, books read from IndexedDB), so the Worker cannot see them; the app must
report them. Page views are far more frequent than downloads or listen sessions, so write
volume and dashboard read cost matter more than in 0012.

Options weighed:

| option | fit |
|---|---|
| **A. Same D1 `tu-truyen-counts`, new aggregate table(s), counts pre-aggregated on the device, new public ingest route** | no new binding; one upsert per distinct key per flush; reuses 0012's transport and validation; keeps any range back to release |
| B. Raw per-event rows in D1, aggregated on read | one write per event (highest quota use), table grows with traffic, timestamps of single events come close to per-person data — against the aggregate-only rule |
| C. Workers Analytics Engine | made for high-volume events, but a new binding, an API token for SQL reads, sampling, and about 3 months retention (unverified) — cannot serve the 366-day range |
| D. Cloudflare Web Analytics only (beacon) | no code, cookie-less; gives views, visits, referrers, countries, devices — but no per-book events, no failure reasons, nothing while offline, blocked by common ad blockers; retention and sampling set by Cloudflare. Fits as a complement for referrer/country (OQ6), not as the store |
| E. Add rows to `listen_stats` / reuse `POST /listens` | mixes two schemas and contracts; any change breaks the other feature — rejected |
| F. Third-party analytics (GA etc.) | out of scope in the BR; data leaves Cloudflare — rejected |

# Decision (option A, verified by the owner 2026-12-08; D added for referrer/country/device)

- **Third exception to [0001](/decisions/0001-no-backend-local-first.md)**: table `site_stats`
  in D1 `tu-truyen-counts` (binding `COUNTS`, migration `worker/migrations/0003_site_stats.sql`),
  `WITHOUT ROWID`, key `(day, event, book_id, dim)` → `n`, `updated_at`. `book_id` is `''` for
  site-wide events. Aggregates only; no user id, device id, session id, IP, user agent, URL or
  free text is sent, stored or logged.
- **Day boundary: Asia/Ho_Chi_Minh** (fixed UTC+7) calendar day of the event, computed on the
  device; ISO weeks (Monday) and months derive from it. Differs from 0012 (device-local day),
  which stays as is.
- **Users without an identifier** (owner, "unique users vào P1"): the device keeps only
  `{first, day, week, month}` dates and sends pre-counted flags `user.active` (once per day),
  `user.new`, `user.week` (dim = ISO week of first seen, for cohorts), `user.month`. DAU/WAU/MAU
  are calendar day/ISO week/month sums; retention by weekly cohort. Approximate by nature.
- **Device**: counts are incremented in place in Dexie `siteQueue` (one row per key); flush on
  start, online, visible, every 5 min while rows wait, and beacon on `pagehide`; after a 2xx the
  sent `n` is subtracted. Best effort: rare double count or loss accepted.
- **Transport: `POST /tally`** on the book Worker — a neutral name chosen so common ad-block
  lists (`/analytics`, `/track`, `/collect`, `/beacon`, `/stats`, `/event`, `/metrics`) do not
  drop it. Body `text/plain` JSON, ≤ 50 records, ≤ 16 KiB, `n` 1–1000, day within Vietnam
  today ± 2; invalid records skipped; 503 when `COUNTS` is unbound or D1 fails.
- **Reading**: only `GET /admin/site-stats` behind the admin token and origin list; shown in the
  deployer Thống kê tab. Nothing shown to readers.
- **Retention: 1 year** — a daily Cron Trigger deletes rows older than Vietnam today − 365; the
  admin read clamps to the same day. `read_counts` and `listen_stats` are not pruned.
- **Cloudflare Web Analytics** (option D, config only): beacon script with the site token
  injected at build when `VITE_CF_BEACON_TOKEN` is set (domain is not proxied by Cloudflare, so
  no automatic setup). Cookie-less; the only third-party script allowed.
- **Cost guard**: one batched request per flush, ≤ 50 upserts; D1 writes share the free-tier
  budget with 0009 and 0012 (estimate in `openspec/changes/add-site-analytics/design.md`).
- **Abuse**: same stance as 0009/0012; caps, catalog filter at read time, and one Cloudflare
  rate-limiting rule covering `/listens` and `/tally` if needed.

# Consequences

- **Implemented** in `add-site-analytics` phase 1 (main@051fbe4, archived 2026-12-08):
  `worker/src/tally.ts`, `worker/migrations/0003_site_stats.sql`, `src/stats/site-*.ts`, deployer
  Thống kê. The admin `days` window also reaches back to the first of the Vietnam month of `to`
  (complete MAU for short ranges).

- The owner applies migration 0003 and deploys the Worker (with its Cron Trigger) before the app release; an app
  talking to an old Worker keeps its queue and retries.
- Numbers are approximate: visitors who leave before the app script runs, blocked storage,
  ad blockers, events older than the accepted day window are lost.
- Rows older than 365 days are deleted by the Worker cron; a longer history or monthly roll-up needs a follow-up change.
- **Amended by [0014](/decisions/0014-zero-result-search-terms.md)** (verified, implemented): guarded zero-result search
  terms and the dims hour, install mode and app version (phase 2).
- Any identifier (even random), storing search words (phase 2 zero-result words extend this
  decision first) or showing any number publicly needs a new or amended decision.
