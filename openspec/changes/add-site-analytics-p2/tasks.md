# Tasks — add-site-analytics-p2

Base: main@72e33c4 (P1 archived, not deployed). Test conventions: app unit `tests/unit/`, worker
`tests/worker/` (fake D1 in `tests/worker/fake-d1.ts`), deployer `tests/deployer/`, e2e `tests/e2e/`.
Fresh worktree: replace the symlinked node_modules with `npm ci`, then `node scripts/make-fixtures.mjs`.
Worktree ids suggested: `p<n>-<m>` for task n.m (never reuse the P1 `sa*` ids).

Cross-cutting rules
- Deploy order (not a task): Worker (section 1) before the app; no migration (decision 0014 verified).
- `guardTerm` exists twice (app `src/stats/site-model.ts`, Worker `worker/src/tally.ts`) and BOTH test
  files read ONE shared case table `tests/shared/guard-term-cases.json` (created in 1.1; not under
  `tests/fixtures/`, which `make-fixtures.mjs` regenerates). Format: `[{ "raw": string, "want": string }]`.
- Search watcher needs a query-only matcher that ignores genre/author/saved filters (task 4.3).
- P1 numbers and views must not change: P1 tests stay green in every task.
- Every UI task carries its own motion rows (tokens only, opacity/transform/colour, motion-reduce).

Waves (suggested; the TL loop is the authority)
- A: 1.1, 2.1, 4.1, 4.3, 5.1, 6.1
- B: 1.2, 2.2, 5.2, 6.2
- C: 3.1, 5.3, 6.3, 6.4
- D: 3.2, 5.4, 6.5, 6.6
- E: 4.2, 4.4, 4.5, 6.7
- F: 7.1, 7.2

## 1. Worker
- [x] 1.1 Worker: new event shapes, `guardTerm`, shared case table
  - Scenarios: worker.tally.p2-accept, worker.tally.p2-reject, worker.tally.p2-guard-mismatch, worker.tally.p2-term-cap
  - Files: worker/src/tally.ts, tests/shared/guard-term-cases.json, tests/worker/tally-p2.test.ts
  - Test: `npx vitest run tests/worker`
  - Depends: —
  - UI: —
  - Done when: `SHAPES` accepts pv.hour (00–23), pv.offline, view, user.mode (standalone|browser), user.ver (VERSION_RE), search, search.zero (dim '' or guardTerm(dim)===dim, max 5 non-empty-dim items per request, extras rejected), request, report; a mismatching or forged term is rejected per item; `guardTerm` per design (0014) lives in tally.ts and is exercised against the shared table (≥ 20 cases: email, URL, domain token, phone, "chương 123", 41 chars, 7 words, 21-char word, 1 char, Vietnamese title kept with diacritics, punctuation collapse, mixed case); P1 tally tests green
- [x] 1.2 Worker: admin read adds hours, terms, listens; `days` change
  - Scenarios: worker.admin.site-stats.p2-hours, worker.admin.site-stats.p2-terms, worker.admin.site-stats.p2-days, worker.admin.site-stats.p2-listens
  - Files: worker/src/tally.ts, tests/worker/fake-d1.ts, tests/worker/site-read-p2.test.ts
  - Test: `npx vitest run tests/worker && npm run worker:typecheck`
  - Depends: 1.1
  - UI: —
  - Done when: `SiteStatsBody` gains `hours` (weekday 0=Sunday via strftime, hour, n over [from,to]), `terms` (search.zero dim ≠ '', top 100 by n desc then term asc), `listens` (SUM sessions by book from listen_stats over [from,to]); P1 `days` excludes `pv.hour` and sums `search.zero` with dim ''; all in the same `db.batch`; fake D1 supports the new SELECTs; the P1 MAU window (days lower bound = month of `to`) and `books`/`cohorts` unchanged; P1 read tests green

## 2. App model
- [x] 2.1 Model: hour, version regex, term guard
  - Scenarios: site-analytics.p2.hour, site-analytics.p2.hour-midnight, site-analytics.p2.guard-drop, site-analytics.p2.guard-keep, site-analytics.p2.guard-length
  - Files: src/stats/site-model.ts, tests/unit/site-model-p2.test.ts
  - Test: `npx vitest run tests/unit/site-model.test.ts tests/unit/site-model-p2.test.ts tests/unit/site-model-reasons.test.ts`
  - Depends: 1.1 (shared case table must exist)
  - UI: —
  - Done when: new `SiteEvent` members, `AppMode`, `vnHour` (16:59/17:00 UTC → 23/00), `VERSION_RE`, `guardTerm` identical in behaviour to the Worker copy and run over `tests/shared/guard-term-cases.json`; P1 model tests green
- [x] 2.2 Model: `userTouch` adds user.mode and user.ver
  - Scenarios: site-analytics.p2.mode, site-analytics.p2.bad-version
  - Files: src/stats/site-model.ts, tests/unit/site-model-user-p2.test.ts
  - Test: `npx vitest run tests/unit/site-model.test.ts tests/unit/site-model-user-p2.test.ts`
  - Depends: 2.1
  - UI: —
  - Done when: `userTouch(s, now, ctx?)` with ctx counts user.mode (dim mode) and user.ver (dim version, only when VERSION_RE matches) together with user.active, once per device-day; without ctx unchanged; clock-back and same-day paths unchanged

## 3. Recorder
- [x] 3.1 Recorder: pv.hour, pv.offline, user ctx
  - Scenarios: site-analytics.p2.hour, site-analytics.p2.offline-pv, site-analytics.p2.mode
  - Files: src/stats/site-stats.ts, tests/unit/site-stats-p2.test.ts
  - Test: `npx vitest run tests/unit/site-stats.test.ts tests/unit/site-stats-p2.test.ts`
  - Depends: 2.2
  - UI: —
  - Done when: `createSiteStats(q, now, readUser, ctx?)` where `ctx()` returns `{ mode, version, online }`; `pageView` also counts `pv.hour` (vnHour of now) and `pv.offline` when `online` is false; `touch` passes mode/version to `userTouch`; no ctx → P1 behaviour exactly; every method still fire-and-forget and exception-safe
- [x] 3.2 Recorder: view, search, request, report methods
  - Scenarios: site-analytics.p2.view, site-analytics.p2.search-zero, site-analytics.p2.request, site-analytics.p2.report
  - Files: src/stats/site-stats.ts, tests/unit/site-stats-p2-events.test.ts
  - Test: `npx vitest run tests/unit/site-stats.test.ts tests/unit/site-stats-p2.test.ts tests/unit/site-stats-p2-events.test.ts`
  - Depends: 3.1
  - UI: —
  - Done when: `bookViewed(slug)` → `view` (non-slug ignored); `searched(raw, zero)` → `search` and, when zero, `search.zero` with dim `guardTerm(raw)` ('' when rejected); `requestSent()` → `request`; `reportSent()` → `report`; no-op default singleton has the new methods

## 4. App hooks
- [x] 4.1 Search watcher (pure, injectable timer)
  - Scenarios: site-analytics.p2.search-settle, site-analytics.p2.search-dedupe
  - Files: src/ui/library/search-stats.ts, tests/unit/search-stats.test.ts
  - Test: `npx vitest run tests/unit/search-stats.test.ts`
  - Depends: —
  - UI: —
  - Done when: `SEARCH_SETTLE_MS = 1500`, `createSearchWatcher({ onSettled, setTimer?, clearTimer? })` per contract: `change` restarts the timer, `flush` settles now (blur / result opened), same normalised query reported once per watcher, '' never reported, `dispose` clears the timer
- [x] 4.2 `main.tsx`: ctx and `view` on the book route
  - Scenarios: site-analytics.p2.mode, site-analytics.p2.view, site-analytics.p2.offline-pv
  - Files: src/main.tsx, tests/unit/site-main-p2.test.tsx
  - Test: `npx vitest run tests/unit/site-main-wiring.test.tsx tests/unit/site-main-p2.test.tsx tests/unit/app.test.tsx`
  - Depends: 3.2
  - UI: —
  - Done when: `createSiteStats` gets ctx = standalone (matchMedia display-mode standalone/fullscreen or `navigator.standalone`), `APP_VERSION`, `navigator.onLine`; the `book` route also calls `bookViewed(id)` once per route change (deduped with the existing key); without R2 nothing changes; P1 wiring tests green
- [x] 4.3 Query-only catalog matcher
  - Scenarios: site-analytics.p2.search-zero (matcher part)
  - Files: src/ui/library/library-model.ts, tests/unit/library-query-match.test.ts
  - Test: `npx vitest run tests/unit/library-query-match.test.ts tests/unit/library-model.test.ts tests/unit/library.test.tsx`
  - Depends: —
  - UI: —
  - Done when: an exported pure `countQueryMatches(books, query)` uses exactly the matcher `LibraryPage` applies for the query text (same normalisation, diacritics) but ignores genre/author/saved filters; the existing list filtering is refactored to share it without behaviour change (library tests green); empty list returns 0
- [x] 4.4 LibraryPage: tap `view` and settled-search stats
  - Scenarios: site-analytics.p2.view, site-analytics.p2.search-zero, site-analytics.p2.search-settle
  - Files: src/ui/library/LibraryPage.tsx, tests/unit/site-search-wiring.test.tsx, tests/unit/site-pv-overlays.test.tsx (TL: 2-line mock addition for the new SiteStats methods)
  - Test: `npx vitest run tests/unit/site-search-wiring.test.tsx tests/unit/site-pv-overlays.test.tsx tests/unit/library.test.tsx`
  - Depends: 3.2 (4.1, 4.3 merged)
  - UI: —
  - Done when: a tap-opened sheet calls `bookViewed(slug)`; one watcher per page; `query` changes call `change`, blur and result open call `flush`; `onSettled` calls `searched(raw, countQueryMatches(catalog, raw) === 0)` only when the catalog has loaded and is non-empty; filters never affect the zero decision; no visible UI change
- [x] 4.5 Request and report counts
  - Scenarios: site-analytics.p2.request, site-analytics.p2.report
  - Files: src/ui/request/RequestPage.tsx, src/ui/report/ReportDialog.tsx, tests/unit/site-request-report.test.tsx
  - Test: `npx vitest run tests/unit/site-request-report.test.tsx tests/unit/request-page.test.tsx tests/unit/report-dialog.test.tsx`
  - Depends: 3.2
  - UI: —
  - Done when: `requestSent()` / `reportSent()` run only when `submitRequest` / `submitReport` return `saved`; not on duplicate, too-soon, empty, missing-*; the screens' behaviour and texts unchanged; existing request/report tests green

## 5. Deployer data
- [x] 5.1 Types and time summary
  - Scenarios: site-analytics.p2.by-hour, site-analytics.p2.by-weekday
  - Files: deployer/src/types.ts, deployer/src/site-summary.ts, tests/deployer/site-summary-time.test.ts, tests/deployer/site-summary.test.ts, tests/deployer/site-summary-users.test.ts, tests/deployer/site-overview.test.tsx, tests/deployer/stats-motion.test.tsx, tests/deployer/ui-stats.test.tsx, tests/e2e/deployer-stats.spec.ts (TL: fixture additions hours/terms/listens: [])
  - Test: `npx vitest run tests/deployer/site-summary.test.ts tests/deployer/site-summary-users.test.ts tests/deployer/site-summary-time.test.ts`
  - Depends: —
  - UI: —
  - Done when: deployer `SiteStatsBody` mirrors the Worker (hours, terms, listens; comment points at worker/src/tally.ts); `summarizeSite` adds `time.byHour` (24 entries, Σ ÷ days in range) and `time.byWeekday` (Monday first, labels T2…CN, Σ pv ÷ count of that weekday in the range, uneven ranges tested); `pv.hour` rows never double-count into totals; P1 summary tests green
- [x] 5.2 Device, search, inbox, series additions
  - Scenarios: site-analytics.p2.device, site-analytics.p2.terms, site-analytics.p2.terms-text
  - Files: deployer/src/site-summary.ts, tests/deployer/site-summary-p2.test.ts, tests/deployer/site-summary.test.ts (TL: P1 series expectation gains the four new zero fields)
  - Test: `npx vitest run tests/deployer/site-summary.test.ts tests/deployer/site-summary-p2.test.ts`
  - Depends: 5.1
  - UI: —
  - Done when: `device` (standaloneShare, offlineShare = pv.offline ÷ pv, versions top 5 + "khác", null shares on zero denominators), `search` (searches, zero, zeroRate, terms top 50 with count ≥ 2 by default plus the full list for the "hiện cả từ chỉ có 1 lượt" toggle), `inbox` totals, and `series` entries gain requests/reports/searches/zero; P1 fields unchanged
- [x] 5.3 Combined books summary
  - Scenarios: site-analytics.p2.books, site-analytics.p2.books-sort
  - Files: deployer/src/site-summary.ts, tests/deployer/site-summary-books.test.ts
  - Test: `npx vitest run tests/deployer/site-summary.test.ts tests/deployer/site-summary-p2.test.ts tests/deployer/site-summary-books.test.ts`
  - Depends: 5.2
  - UI: —
  - Done when: `books` = every book with any count: views, opens, downloads (dl.ok), listens (from `body.listens`), failures (dl.fail + open.fail), title from catalog or null; a listen-only book appears; unknown slug → null title; default order stable (ties by slug); the sort helper used by the UI is pure and covered
- [x] 5.4 CSV
  - Scenarios: site-analytics.p2.csv-day, site-analytics.p2.csv-escape
  - Files: deployer/src/csv.ts, tests/deployer/csv.test.ts, deployer/src/site-summary.ts, tests/deployer/site-summary.test.ts, tests/deployer/site-summary-p2.test.ts (TL: series entries also gain per-day dlOk, dlFail, openFail, appError, dau so dayCsv has its columns; Mới/Quay lại joined from users.daily by day)
  - Test: `npx vitest run tests/deployer/csv.test.ts`
  - Depends: 5.3
  - UI: —
  - Done when: `toCsv` is RFC 4180 (CRLF, UTF-8 BOM, quotes for , " CR LF, a leading = + - @ prefixed with '), `dayCsv` columns per design in Vietnamese (Ngày,Xem trang,Mở,Tải,Tải OK,Tải lỗi,Xem lỗi,Lỗi app,DAU,Mới,Quay lại,Tìm kiếm,Không thấy,Yêu cầu,Báo lỗi), `booksCsv` (Truyện,Slug,Xem,Mở,Tải,Nghe,Lỗi), file-name helpers `thong-ke-ngay_<from>_<to>.csv` / `thong-ke-truyen_…`, a `downloadCsv(name, text)` Blob + `<a download>` helper

## 6. Deployer UI
- [x] 6.1 BarChart (hour bars)
  - Scenarios: site-analytics.p2.by-hour (render)
  - Files: deployer/src/ui/BarChart.tsx, tests/deployer/bar-chart.test.tsx
  - Test: `npx vitest run tests/deployer/bar-chart.test.tsx`
  - Depends: —
  - UI: W2 (bars), M8
  - Done when: SVG bar chart for 24 hours or 7 weekdays with highlight on hover/focus/←→ (fill colour transition with tokens only, `motion-reduce` outcome), readout, accessible text alternative, handles all-zero input; no new dependency
- [x] 6.2 TimePanel (hour + weekday)
  - Scenarios: site-analytics.p2.by-hour, site-analytics.p2.by-weekday
  - Files: deployer/src/ui/TimePanel.tsx, tests/deployer/time-panel.test.tsx
  - Test: `npx vitest run tests/deployer/time-panel.test.tsx`
  - Depends: 5.1, 6.1
  - UI: W2, M7
  - Done when: weekday bars and the hour × weekday heat grid per ui.md from `summary.time` / hours rows, empty/loading/offline states, M7 dim-then-enter on new data with tokens and a reduced-motion outcome; props only, no fetch
- [x] 6.3 DevicePanel
  - Scenarios: site-analytics.p2.device
  - Files: deployer/src/ui/DevicePanel.tsx, tests/deployer/device-panel.test.tsx
  - Test: `npx vitest run tests/deployer/device-panel.test.tsx`
  - Depends: 5.2
  - UI: W3, M7
  - Done when: install share, online/offline share and top-5 versions + "khác" render per ui.md with "—" on null, states and M7 tiles motion; props only
- [x] 6.4 SearchPanel
  - Scenarios: site-analytics.p2.terms, site-analytics.p2.terms-text
  - Files: deployer/src/ui/SearchPanel.tsx, tests/deployer/search-panel.test.tsx
  - Test: `npx vitest run tests/deployer/search-panel.test.tsx`
  - Depends: 5.2
  - UI: W4, M7
  - Done when: tiles (searches, zero, zero rate), top-50 terms table, the "hiện cả từ chỉ có 1 lượt" toggle hidden-by-default behaviour (count ≥ 2), the privacy note text per ui.md, states and M7 motion; props only
- [x] 6.5 Overview: Ngày | Giờ switch and day-table columns
  - Scenarios: site-analytics.p2.by-hour (chart switch), site-analytics.p2.motion-switch
  - Files: deployer/src/ui/SiteOverview.tsx, tests/deployer/site-overview-p2.test.tsx
  - Test: `npx vitest run tests/deployer/site-overview.test.tsx tests/deployer/site-overview-p2.test.tsx`
  - Depends: 5.2 (6.1 merged)
  - UI: W1, W6 (columns), M6
  - Done when: traffic chart has the `[Ngày | Giờ]` switch (hour view from hours rows, day view unchanged), the day table gains Tìm kiếm / Không thấy / Yêu cầu / Báo lỗi columns, M6 cross-fade with tokens and a reduced-motion outcome; P1 overview tests green
- [x] 6.6 BooksTable (combined, sortable)
  - Scenarios: site-analytics.p2.books, site-analytics.p2.books-sort, site-analytics.p2.motion-sort
  - Files: deployer/src/ui/BooksTable.tsx, tests/deployer/books-table.test.tsx
  - Test: `npx vitest run tests/deployer/books-table.test.tsx`
  - Depends: 5.3
  - UI: W5, M9
  - Done when: combined table (Xem, Mở, Tải, Nghe, Lỗi) with header sort (`aria-sort`, keyboard), unknown slug shown as "khác (slug)", top 20 with "Xem thêm" expand per spec + ui.md, M9: no row movement, active arrow colour only; props only
- [x] 6.7 Overview: mount panels, books table, CSV buttons
  - Scenarios: site-analytics.p2.csv-day, site-analytics.p2.csv-escape, site-analytics.p2.by-weekday, site-analytics.p2.device, site-analytics.p2.terms, site-analytics.p2.books
  - Files: deployer/src/ui/SiteOverview.tsx, tests/deployer/site-overview-p2-mount.test.tsx, tests/deployer/site-overview.test.tsx, tests/deployer/stats-motion.test.tsx, deployer/src/ui/TimePanel.tsx (TL: relative on the heat-grid scroll wrapper, sr-only overflow fix; P1 top-10 table is replaced by the combined BooksTable; minimal P1 assertion updates)
  - Test: `npx vitest run tests/deployer`
  - Depends: 5.4, 6.5 (6.2, 6.3, 6.4, 6.6 merged)
  - UI: W1–W6, M10
  - Done when: from ONE fetch the overview renders TimePanel, DevicePanel, SearchPanel and BooksTable in the order of ui.md, and two CSV buttons (day, books) that download the current range via the 5.4 helpers (M10 colour press, tokens); no second request; empty/error/offline states still correct; P1 behaviour intact

## 7. E2E
- [x] 7.1 App e2e: zero-result search
  - Scenarios: site-analytics.p2.search-zero, site-analytics.p2.search-settle
  - Files: tests/e2e/site-analytics.spec.ts, tests/e2e/r2-mock.ts
  - Test: `npx playwright test tests/e2e/site-analytics.spec.ts --project=mobile`
  - Depends: 4.4 (4.2, 4.5 merged)
  - UI: —
  - Done when: typing a missing title and waiting posts one `POST /tally` item `search` and one `search.zero` whose dim is the guarded term; a typed phone-like or 3+ digit query sends `search.zero` with dim ''; `pv.hour` is present in the first flush; the library screen shows no new text; P1 e2e green (mock change additive)
- [ ] 7.2 Deployer e2e: P2 dashboard and CSV
  - Scenarios: site-analytics.p2.csv-day, site-analytics.p2.motion-switch, site-analytics.p2.motion-sort
  - Files: tests/e2e/deployer-stats.spec.ts
  - Test: `npx playwright test tests/e2e/deployer-stats.spec.ts`
  - Depends: 6.7
  - UI: W1–W6, M6, M9, M10
  - Done when: with a mocked P2 body the overview shows time, device, search panels and the combined table at 375 px (no horizontal scroll, 44 px controls) and 1280 px; sorting a header reorders rows without movement; the CSV buttons trigger a `download` event whose content starts with the BOM and header; under reduced motion no element moves; interrupt case passes
