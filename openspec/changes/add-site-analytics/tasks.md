# Tasks — add-site-analytics

Phase 1 (AC1–AC12, AC14–AC20) is fully planned. Phase 2 (AC13, AC21) is listed at the end and
is BLOCKED: design.md/specs cover P1 only.

Test conventions: app unit `tests/unit/`, worker `tests/worker/` (fake D1 in `tests/worker/fake-d1.ts`),
deployer `tests/deployer/`, e2e `tests/e2e/`. Fresh worktree: `node scripts/make-fixtures.mjs` once.
Deploy order (not a task): migration 0003 → Worker (+ cron) → app. Beacon injected only when
`VITE_CF_BEACON_TOKEN` is set. Failure reasons are added at the existing catch sites only — reader error
views do not change (AC5).

Waves (suggested; the TL loop is the authority):
- A: 1.1, 2.1, 2.2, 5.1, 5.2, 6.1
- B: 1.2, 1.3, 1.5, 2.3, 2.4, 6.2, 6.4, 6.5
- C: 1.4, 2.5, 6.3, 6.6
- D: 2.6, 6.7
- E: 3.1, 6.8
- F: 4.1, 4.2, 3.2, 3.3
- G: 7.1, 7.2

## 1. Worker (F)
- [x] 1.1 Ingest parser, store, prune, migration 0003, fake D1
  - Scenarios: worker.tally.validation, worker.tally.day-window, worker.tally.no-ident, worker.prune.cutoff
  - Files: worker/src/tally.ts, worker/migrations/0003_site_stats.sql, tests/worker/fake-d1.ts, tests/worker/tally.test.ts
  - Test: `npx vitest run tests/worker/tally.test.ts tests/worker/listens.test.ts tests/worker/counter.test.ts`
  - Depends: —
  - UI: —
  - Done when: `parseTally`, `siteStore.add/prune`, `vnToday`, `RETAIN_DAYS` pass; fake D1 supports the site_stats upsert and delete; listen/counter tests still green
- [x] 1.2 POST /tally route
  - Scenarios: worker.tally.ok, worker.tally.limits, worker.tally.cors, worker.tally.unbound
  - Files: worker/src/handler.ts, tests/worker/tally-route.test.ts
  - Test: `npx vitest run tests/worker && npm run worker:typecheck`
  - Depends: 1.1
  - UI: —
  - Done when: `/tally` matched in `handle()` next to `/listens`; 200/400/405/413/503, CORS and OPTIONS 204 as specified; the write is awaited; nothing logged, no IP/UA read
- [x] 1.3 Admin read query (siteStore.read) and range rules
  - Scenarios: worker.admin.site-stats.body, worker.admin.site-stats.clamp, worker.admin.site-stats.bad-range
  - Files: worker/src/tally.ts, tests/worker/fake-d1.ts, tests/worker/site-read.test.ts
  - Test: `npx vitest run tests/worker/site-read.test.ts tests/worker/tally.test.ts`
  - Depends: 1.1
  - UI: —
  - Done when: `read()` returns days/books/cohorts/firstDay/prev per contract; clamp to 365 days, prev null when prevFrom < retainedFrom, span > 366 / from > to / to < retainedFrom rejected
- [x] 1.4 GET /admin/site-stats route
  - Scenarios: worker.admin.site-stats.auth, worker.admin.site-stats.defaults, worker.admin.site-stats.unbound, worker.admin.site-stats.bad-range
  - Files: worker/src/handler.ts, tests/worker/admin-site-stats.test.ts
  - Test: `npx vitest run tests/worker && npm run worker:typecheck`
  - Depends: 1.3 (and 1.2 merged: same handler.ts)
  - UI: —
  - Done when: route inside `handleAdmin` after auth like `/admin/listen-stats`; defaults to = VN today, from = to − 29; 400/503 as specified; existing admin tests green
- [x] 1.5 Scheduled prune + cron trigger
  - Scenarios: worker.prune.unbound, worker.prune.cutoff
  - Files: worker/src/index.ts, worker/wrangler.toml, tests/worker/scheduled.test.ts
  - Test: `npx vitest run tests/worker && npm run worker:typecheck`
  - Depends: 1.1
  - UI: —
  - Done when: `scheduled` calls `ctx.waitUntil(prune)`; unbound `COUNTS` is a no-op; `[triggers] crons = ["10 20 * * *"]`; index.ts stays the only Cloudflare-globals file (handler stays pure)

- [x] 1.6 Admin days window covers the month of `to` (MAU)
  - Scenarios: worker.admin.site-stats.body (days window)
  - Files: worker/src/tally.ts, tests/worker/site-read.test.ts
  - Test: `npx vitest run tests/worker`
  - Depends: 1.3
  - UI: —
  - Done when: the `days` query lower bound is min(prev?.from ?? from, first day of the VN month of `to`, clamped to retainedFrom) so MAU/WAU of the period containing `to` are complete for short ranges; `books` and `cohorts` windows unchanged; deployer summaries already filter by their own ranges (TL added after QA of 6.3: ranges < 31 days undercounted MAU)

## 2. App model, Dexie, queue (A, B, E)
- [x] 2.1 Dexie v8 `siteQueue`
  - Scenarios: site-analytics.queue.aggregate (table only)
  - Files: src/db/db.ts, tests/unit/site-db-v8.test.ts
  - Test: `npx vitest run tests/unit/site-db-v8.test.ts tests/unit/listen-db-v7.test.ts tests/unit/db.v5.test.ts`
  - Depends: —
  - UI: —
  - Done when: only a new `version(8)` block (v7 stores repeated + `siteQueue: 'key, day'`, no upgrade); v7 data survives opening at v8; old blocks untouched
- [x] 2.2 Model: days, weeks, queue key, user flags
  - Scenarios: site-analytics.day.boundary, site-analytics.day.iso-week, site-analytics.users.same-day, site-analytics.users.new-then-returning, site-analytics.users.cohort, site-analytics.users.cleared
  - Files: src/stats/site-model.ts, tests/unit/site-model.test.ts
  - Test: `npx vitest run tests/unit/site-model.test.ts`
  - Depends: —
  - UI: —
  - Done when: `vnDay` (16:59/17:00 UTC), `isoWeek` (2026-12-28 → 2026-W53, 2027-01-04 → 2027-W01), `monthOf`, `queueKey`, types/enums, `BOOK_SLUG`, `userTouch` (first / same day / next day / new week / new month / clock back → null) pass; no I/O
- [x] 2.3 Model: failure reasons
  - Scenarios: site-analytics.dl.reasons, site-analytics.open.corrupt, site-analytics.open.offline
  - Files: src/stats/site-model.ts, tests/unit/site-model-reasons.test.ts
  - Test: `npx vitest run tests/unit/site-model.test.ts tests/unit/site-model-reasons.test.ts`
  - Depends: 2.2
  - UI: —
  - Done when: `downloadReason(e, online)` maps AbortError, SourceError kinds, network offline/online split, QuotaExceededError, other; open-reason helper maps CacheError kinds / corrupt / other per design
- [x] 2.4 Queue: count (aggregate, cap, stale drop)
  - Scenarios: site-analytics.queue.aggregate, site-analytics.queue.cap, site-analytics.queue.stale-drop
  - Files: src/stats/site-queue.ts, tests/unit/site-queue-count.test.ts
  - Test: `npx vitest run tests/unit/site-queue-count.test.ts`
  - Depends: 2.2 (2.1 merged)
  - UI: —
  - Done when: `count()` adds n per key in one rw tx, writes `stats.user` in the same tx when given, keeps ≤ 2 000 rows (oldest days dropped), drops rows older than VN today − 2; never touches `outbox`/`syncStatus`
- [x] 2.5 Queue: flush (send, subtract, errors, backoff, lock)
  - Scenarios: site-analytics.queue.subtract, site-analytics.queue.keep-on-error, site-analytics.queue.drop-on-400, site-analytics.queue.one-tab
  - Files: src/stats/site-queue.ts, tests/unit/site-queue-flush.test.ts
  - Test: `npx vitest run tests/unit/site-queue-count.test.ts tests/unit/site-queue-flush.test.ts`
  - Depends: 2.4
  - UI: —
  - Done when: ≤ 50 rows oldest day first, `text/plain;charset=UTF-8` body `{"v":1,"counts":[…]}`, n capped 1000; 2xx subtracts (increments made meanwhile survive); 400/413 deletes; 404/5xx/network keep with 1→30 min backoff reset on success; `navigator.locks` `'site-tally'` ifAvailable skips; single-flight; never throws
- [x] 2.6 Queue: beacon, start/stop
  - Scenarios: site-analytics.queue.subtract (beacon path), site-analytics.queue.one-tab
  - Files: src/stats/site-queue.ts, tests/unit/site-queue-lifecycle.test.ts
  - Test: `npx vitest run tests/unit/site-queue-count.test.ts tests/unit/site-queue-flush.test.ts tests/unit/site-queue-lifecycle.test.ts`
  - Depends: 2.5
  - UI: —
  - Done when: `beacon()` sends ≤ 50 rows and subtracts them only on `true`; `start()` flushes once, flushes on online/visible and every 5 min while visible with rows; `stop()` clears timers/listeners

## 3. Recorder and wiring (C)
- [x] 3.1 Recorder singleton `site-stats.ts`
  - Scenarios: site-analytics.app-error.cap, site-analytics.users.same-day, site-analytics.users.new-then-returning, site-analytics.open.ok, site-analytics.dl.ok
  - Files: src/stats/site-stats.ts, tests/unit/site-stats.test.ts
  - Test: `npx vitest run tests/unit/site-stats.test.ts`
  - Depends: 2.6 (2.3 merged)
  - UI: —
  - Done when: `setSiteStats`/`siteStats()` no-op default, `createSiteStats(q, now)` per contract; `pageView` calls `touch` first; in-memory lastDay avoids repeat reads; `appError` capped at 20 per load; non-slug books ignored; every method fire-and-forget and exception-safe
- [x] 3.2 `main.tsx` wiring
  - Scenarios: site-analytics.pv.flow, site-analytics.pv.shared-link, site-analytics.app-error.cap
  - Files: src/main.tsx, tests/unit/site-main-wiring.test.tsx
  - Test: `npx vitest run tests/unit/site-main-wiring.test.tsx tests/unit/app.test.tsx`
  - Depends: 3.1
  - UI: —
  - Done when: only when `getR2Config()` is set: queue + stats created, `setSiteStats`, `start()`, route effect after `startRouter()`, `error`/`unhandledrejection` → `appError`, `pagehide` → `beacon()`, `visibilitychange` visible → `touch()`; without R2 nothing is queued; `book` route counted once
- [x] 3.3 Donate and library-sheet page views
  - Scenarios: site-analytics.pv.flow
  - Files: src/ui/donate/DonateBanner.tsx, src/ui/library/LibraryPage.tsx, tests/unit/site-pv-overlays.test.tsx, tests/unit/site-pv-donate.test.tsx (TL: donate opens in DonateBanner, not app.tsx)
  - Test: `npx vitest run tests/unit/site-pv-overlays.test.tsx tests/unit/library.test.tsx tests/unit/donate-dialog.test.tsx`
  - Depends: 3.1
  - UI: —
  - Done when: opening DonateDialog counts `donate`; a tap-opened BookSheet counts `book`; closing counts nothing; a sheet opened by the `book` route is not counted twice

## 4. Cache and reader hooks (D)
- [x] 4.1 Download events with reasons
  - Scenarios: site-analytics.dl.ok, site-analytics.dl.reasons, site-analytics.dl.refresh-silent
  - Files: src/cache/book-cache.ts, src/services.ts, tests/unit/book-cache-stats.test.ts
  - Test: `npx vitest run tests/unit/book-cache-stats.test.ts tests/unit/book-cache.test.ts tests/unit/read-count.test.ts`
  - Depends: 3.1
  - UI: —
  - Done when: `downloadCounted` emits start before fetch, ok after `bumpReadCount`, fail with `downloadReason` then rethrows unchanged; `CacheError.reason` set; `download(…, false)` emits nothing; `CacheErrorKind` and thrown errors unchanged
- [x] 4.2 Reader open / open.fail
  - Scenarios: site-analytics.open.ok, site-analytics.open.corrupt, site-analytics.open.offline
  - Files: src/ui/reader/ReaderPage.tsx, tests/unit/reader-stats.test.tsx
  - Test: `npx vitest run tests/unit/reader-stats.test.tsx tests/unit/reader-page.test.tsx`
  - Depends: 3.1 (2.3 merged)
  - UI: —
  - Done when: `opened(slug)` when the view reaches ready; `openFailed` with reason at the three existing catch sites; every existing error view and message unchanged (reader-page tests green)

## 5. Beacon and motion tokens (H)
- [x] 5.1 Cloudflare Web Analytics injection
  - Scenarios: site-analytics.cfwa.token, site-analytics.cfwa.absent
  - Files: vite.config.ts, .env.example, tests/unit/cf-beacon.test.ts
  - Test: `npx vitest run tests/unit/cf-beacon.test.ts`
  - Depends: —
  - UI: —
  - Done when: `transformIndexHtml` plugin appends the deferred beacon script with the token only when `VITE_CF_BEACON_TOKEN` is set, never in the deployer build; `.env.example` documents it
- [x] 5.2 Motion tokens in `@theme`
  - Scenarios: site-analytics.motion.reduced (tokens + reduced-motion rule)
  - Files: src/styles/app.css, tests/unit/motion-tokens.test.ts
  - Test: `npx vitest run tests/unit/motion-tokens.test.ts && npx tsc -b`
  - Depends: —
  - UI: Motion tokens (`--dur-fast`, `--dur-base`, `--ease-out`, `--ease-in`)
  - Done when: tokens exist exactly as ui.md names them; the 2 existing `ease-out`/`ease-in` usages are listed in the PR with the visual change noted (design risk 4); `prefers-reduced-motion` path defined; app.css is shared by the deployer

## 6. Deployer (G)
- [x] 6.1 Types and admin client
  - Scenarios: site-analytics.dashboard.error (client side)
  - Files: deployer/src/types.ts, deployer/src/admin-client.ts, tests/deployer/admin-client-site.test.ts
  - Test: `npx vitest run tests/deployer/admin-client-site.test.ts`
  - Depends: —
  - UI: —
  - Done when: `SiteStatsBody` type; `AdminClient.siteStats(from?, to?)` calls `/admin/site-stats` with Bearer like `listenStats`; errors surfaced the same way
- [x] 6.2 `summarizeSite`: totals, series, funnel, failures, tops
  - Scenarios: site-analytics.dashboard.overview, site-analytics.dashboard.compare, site-analytics.dashboard.failures, site-analytics.dashboard.unknown-slug
  - Files: deployer/src/site-summary.ts, tests/deployer/site-summary.test.ts
  - Test: `npx vitest run tests/deployer/site-summary.test.ts tests/deployer/listen-summary.test.ts`
  - Depends: 6.1
  - UI: —
  - Done when: totals, prevTotals null rule, zero-filled series, funnel, fail-reason groups, topFailing/topOpen/topDownload (10, ties by slug), unknown slug → "khác", dlRate null on 0 starts
- [x] 6.3 `summarizeSite`: users and cohorts
  - Scenarios: site-analytics.users.tiles, site-analytics.users.retention
  - Files: deployer/src/site-summary.ts, tests/deployer/site-summary-users.test.ts
  - Test: `npx vitest run tests/deployer/site-summary.test.ts tests/deployer/site-summary-users.test.ts`
  - Depends: 6.2
  - UI: —
  - Done when: DAU/New/Returning, WAU/MAU by calendar ISO week/month, newShare, cohort size and retention k∈{1,2,4,8} with "—" (null) when week C+k not ended or outside rows
- [x] 6.4 Stats tab shell + ListenSection extraction
  - Scenarios: listen-stats.tab.render, listen-stats.tab.shared-range, listen-stats.tab.not-connected, listen-stats.tab.loading, listen-stats.tab.empty, listen-stats.tab.error, listen-stats.tab.layout
  - Files: deployer/src/ui/StatsTab.tsx, deployer/src/ui/ListenSection.tsx, tests/deployer/ui-stats.test.tsx, tests/e2e/deployer-stats.spec.ts (TL: existing e2e opens Nghe first and follows the new range controls)
  - Test: `npx vitest run tests/deployer/ui-stats.test.tsx tests/deployer/listen-summary.test.ts`
  - Depends: 6.1
  - UI: W1, W1a, W1b, W1c, W1d
  - Done when: shell shows range bar (7/30/90/Tuỳ chọn, invalid range message) and section switch Tổng quan / Nghe; Nghe body moved unchanged (same texts and numbers, AC14); Tổng quan and Người dùng slots render placeholders for 6.6/6.7
- [x] 6.5 LineChart component
  - Scenarios: site-analytics.dashboard.highlight, site-analytics.dashboard.measure
  - Files: deployer/src/ui/LineChart.tsx, tests/deployer/line-chart.test.tsx
  - Test: `npx vitest run tests/deployer/line-chart.test.tsx`
  - Depends: 5.2
  - UI: W2 chart, M1c, M3
  - Done when: SVG line chart with measure series input, pointer/tap/←→ highlight of day (line + dot) and callback for the matching table row, accessible text alternative; uses motion tokens only
- [x] 6.6 Tổng quan panel
  - Scenarios: site-analytics.dashboard.overview, site-analytics.dashboard.compare, site-analytics.dashboard.failures, site-analytics.dashboard.measure, site-analytics.dashboard.highlight, site-analytics.dashboard.empty, site-analytics.dashboard.error, site-analytics.dashboard.offline, site-analytics.dashboard.unknown-slug
  - Files: deployer/src/ui/SiteOverview.tsx, tests/deployer/site-overview.test.tsx
  - Test: `npx vitest run tests/deployer/site-overview.test.tsx tests/deployer/ui-stats.test.tsx`
  - Depends: 6.2 (6.4, 6.5 merged)
  - UI: W2, W2a–W2d (states)
  - Done when: tiles, compare line, measure chips, chart + day table, funnel, failure reasons, top tables render with Vietnamese number grouping; loading/empty/error/offline states per ui.md; no animation yet
- [x] 6.7 Người dùng panel + Web Analytics link
  - Scenarios: site-analytics.users.tiles, site-analytics.users.retention, site-analytics.users.shade, site-analytics.users.link, site-analytics.dashboard.layout
  - Files: deployer/src/ui/UsersPanel.tsx, tests/deployer/users-panel.test.tsx
  - Test: `npx vitest run tests/deployer/users-panel.test.tsx tests/deployer/ui-stats.test.tsx`
  - Depends: 6.3 (6.4 merged)
  - UI: W3
  - Done when: DAU/WAU/MAU/new-share tiles, new vs returning daily chart/table, cohort table with shaded cells and "—", accuracy note (S1b), link to `https://dash.cloudflare.com/?to=/:account/web-analytics`
- [x] 6.8 Motion M1–M5 on deployer stats
  - Scenarios: site-analytics.motion.m1, site-analytics.motion.m2, site-analytics.motion.reduced, listen-stats.motion.m1
  - Files: deployer/src/ui/SiteOverview.tsx, deployer/src/ui/UsersPanel.tsx, deployer/src/ui/LineChart.tsx, deployer/src/ui/ListenSection.tsx, tests/deployer/stats-motion.test.tsx
  - Test: `npx vitest run tests/deployer/stats-motion.test.tsx tests/deployer`
  - Depends: 6.7 (6.6 merged)
  - UI: M1a, M1b, M1c, M2, M3, M4, M5
  - Done when: transitions use only the duration/easing tokens, animate opacity/transform/colour only (no layout properties), every motion has a `prefers-reduced-motion` no-motion outcome, interruptible; unit test asserts classes/tokens (e2e in 7.2)

- [x] 6.9 Mount Tổng quan and Người dùng in the Stats shell
  - Scenarios: site-analytics.dashboard.overview, site-analytics.dashboard.offline, site-analytics.users.tiles
  - Files: deployer/src/ui/StatsTab.tsx, deployer/src/ui/SiteOverview.tsx, tests/deployer/ui-stats.test.tsx, tests/deployer/site-overview.test.tsx
  - Test: `npx vitest run tests/deployer`
  - Depends: 6.8 (6.6, 6.7 merged)
  - UI: W1, W2e (offline), W3
  - Done when: ONE fetch feeds both panels: SiteOverview gets an `onSummary(summary | null, state)` callback (or the shell lifts the fetch) and the users slot renders `UsersPanel({ users, cohorts, to, today, empty, loading, error, online })` from the same summary (no second request); the shell uses `useOnline()` to disable range chips, inputs and the section switch while offline; busy state is shared; existing Nghe behaviour unchanged (added by the TL: mounting was missing from 6.4-6.7)

## 7. E2E
- [x] 7.1 App e2e: flush and no public UI
  - Scenarios: site-analytics.flush.online, site-analytics.no-public-ui
  - Files: tests/e2e/site-analytics.spec.ts, tests/e2e/r2-mock.ts
  - Test: `npx playwright test tests/e2e/site-analytics.spec.ts --project=mobile`
  - Depends: 3.2 (3.3, 4.1, 4.2 merged)
  - UI: —
  - Done when: online start → one `POST r2.test/tally` with `pv library` and `user.active`; offline start sends none, then online sends; reader/library screens show nothing new (AC7); existing e2e still pass (r2-mock change is additive)
- [x] 7.2 Deployer e2e: overview narrow and motion
  - Scenarios: site-analytics.dashboard.layout, site-analytics.motion.m1, site-analytics.motion.m2, site-analytics.motion.reduced
  - Files: tests/e2e/deployer-stats.spec.ts
  - Test: `npx playwright test tests/e2e/deployer-stats.spec.ts`
  - Depends: 6.9
  - UI: W2, W3, M1, M2
  - Done when: overview usable at 375 px and 1280 px; motions run with tokens and are absent under reduced-motion; interrupt case passes

## Phase 2 — BLOCKED, needs EA
AC13 (hour-of-day / weekday traffic, installed-app share, zero-result search count, CSV) and
AC21 (zero-result search words with counts, daily counts of story requests and error reports)
have no design, contract, specs or ui.md rows. Tasks will be written after the SA adds a P2
design (new events and dims, hourly bucket vs. day table, search/request/report hooks, CSV,
privacy of free-text search words). Do not start from this list.
