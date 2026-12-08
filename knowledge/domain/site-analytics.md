---
type: Domain Concept
title: Site analytics ("thống kê trang")
description: What is counted (page views, book opens, downloads, failures, app errors, user flags), on which Vietnam day, how DAU/WAU/MAU and weekly retention are derived without any identifier, and where the owner sees it.
tags: [stats, analytics, worker, deployer]
status: stable
generated: { by: claude-opus-5-5, at: 2026-12-08T14:00:00+07:00 }
---

Decision: [0013](/decisions/0013-anonymous-site-analytics-d1.md). Spec: `openspec/specs/site-analytics/spec.md`, `openspec/specs/worker/spec.md`; design:
`openspec/changes/archive/2026-12-08-add-site-analytics/design.md`. Phase 2 design: `openspec/changes/archive/2026-12-08-add-site-analytics-p2/design.md`. Store: [siteQueue / site_stats](/data/site-queue.md). UI:
[Stats dashboard](/ui/stats-dashboard.md).

# Day
Asia/Ho_Chi_Minh calendar day (`vnDay(ms) = new Date(ms + 7h).toISOString().slice(0, 10)`), from
the device clock at the moment of the event. ISO week (Monday start, `YYYY-Www`) and month derive
from that day. Listen stats ([Listen stats](/domain/listen-stats.md)) keep the device-local day.

# Events (phase 1)
| event | book | dim |
|---|---|---|
| `pv` page view: app start, every route change, tap-opened book popup, donate dialog (`DonateBanner.tsx`) | `''` | screen |
| `open` reader ready | slug | `''` |
| `open.fail` reader error view | slug | offline, download, not-found, corrupt, other |
| `dl.start` / `dl.ok` user-started download (not stale refresh) | slug | `''` |
| `dl.fail` | slug | offline, network, not-found, server, http, invalid, cancelled, quota, other |
| `app.error` uncaught error/rejection, ≤ 20 per page load | `''` | `''` |
| `user.active` / `user.new` / `user.month` | `''` | `''` |
| `user.week` | `''` | cohort = ISO week of first seen |
CORS failures look like network loss in browsers and count as `network`.
Dashboard failure groups: Mất mạng (offline, network) · Máy chủ (server, http, not-found,
invalid) · Huỷ · Hết bộ nhớ · Khác.

# Users without an identifier
The device keeps `settings['stats.user'] = { first, day, week, month }` (dates only). On the
first activity of a new day it counts `user.active`; first ever `user.new`; new ISO week
`user.week` (cohort dim); new month `user.month`. A clock moved back counts nothing.
- DAU = Σ `user.active` per day; returning = DAU − new.
- WAU = Σ `user.week` over an ISO week; MAU = Σ `user.month` over a month (calendar, not sliding).
  The admin read always returns the whole Vietnam month of `to`, so MAU is complete for short ranges.
- Retention(C, k) = Σ `user.week` dim C in week C+k ÷ Σ in week C; k = 1, 2, 4, 8; "—" until
  week C+k has ended.
Approximate: cleared storage or private windows = new user; two browsers = two users; Safari
tabs may lose storage after 7 days without visits; offline > 2 days loses those flags.

# Delivery and keeping
Pre-aggregated rows in Dexie `siteQueue`, `POST /tally`, Worker adds `n` into D1 `site_stats`.
Rows older than Vietnam today − 365 are deleted by a daily Worker cron. Readers never see any of it.

# Outside our store
Referrer, country and device come from Cloudflare Web Analytics (beacon, token
`VITE_CF_BEACON_TOKEN`); the Thống kê tab links to its dashboard.

# Phase 2 (built and archived 2026-12-08 — `openspec/changes/archive/2026-12-08-add-site-analytics-p2/`)
New events through the same `/tally` and `site_stats` (no migration, no Dexie change):
`pv.hour` (dim Vietnam hour, with every `pv`), `pv.offline`, `view` (per-book popup opens),
`user.mode` (`standalone|browser`) and `user.ver` (app version) with `user.active`, `search` (settled
query: unchanged 1.5 s, distinct per page load), `search.zero` (query matches no catalog book,
filters ignored, published books only (`inDrive === 1`, `countQueryMatches` in `src/ui/library/library-model.ts`); dim = guarded term or `''`, [0014](/decisions/0014-zero-result-search-terms.md)),
`request` / `report` (submit returned `saved`). Weekday traffic is derived from daily `pv`.
