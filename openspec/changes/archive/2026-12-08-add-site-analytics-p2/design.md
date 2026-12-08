# Design — add-site-analytics-p2

Builds on phase 1 as merged on local `main` @72e33c4 (not deployed yet). Read first:
[0013](/knowledge/decisions/0013-anonymous-site-analytics-d1.md) (stable),
[0014](/knowledge/decisions/0014-zero-result-search-terms.md) (**draft — owner verifies**),
`openspec/changes/archive/2026-12-08-add-site-analytics/design.md` (P1 contracts),
[Site analytics](/knowledge/domain/site-analytics.md). UI: `ui.md`.

## Context (P1 code this change extends)

- Device: `src/stats/site-model.ts` (`SiteEvent`, `userTouch`, `vnDay`), `src/stats/site-stats.ts`
  (`SiteStats` singleton, no-op default), `src/stats/site-queue.ts` (Dexie `siteQueue`, `POST
  /tally`). Page views from the route effect in `src/main.tsx:68`, the tap-opened sheet in
  `src/ui/library/LibraryPage.tsx:400`, donate in `src/ui/donate/DonateBanner.tsx:33`.
- Search: `src/ui/library/SearchBar.tsx` publishes `query` (`library-state.ts`) after 150 ms;
  `LibraryPage.tsx` filters the catalog from `query.value` (line 143).
- Requests: `submitRequest` → `{ kind: 'saved' | … }` (`src/requests/request-repo.ts`), called in
  `src/ui/request/RequestPage.tsx:117`. Reports: `submitReport` → `{ kind: 'saved' | … }`
  (`src/reports/report-repo.ts`), called in `src/ui/report/ReportDialog.tsx:223`.
- App version: `APP_VERSION` (`src/changelog.ts`, from `package.json` via `__APP_VERSION__`).
- Worker: `worker/src/tally.ts` (`SHAPES` map of event → book/dim rule, `parseTally`,
  `siteStore.read` → `SiteStatsBody { days, books, cohorts, … }`), `handler.ts` routes.
  `listen_stats` (0012) holds per-book listen sessions.
- Deployer: `deployer/src/site-summary.ts` (`summarizeSite`), `deployer/src/ui/{StatsTab,
  SiteOverview,UsersPanel,LineChart}.tsx`. No CSV code exists.

## Goals / Non-goals

Goals: AC13, AC21 — hour-of-day and weekday traffic, installed-app share, online/offline page
views, app versions, search and zero-result counts with guarded zero-result terms, daily story
requests and error reports, combined top-books table, CSV export.
Non-goals: words of successful searches; linking reports to books (P3); reading time; alerts;
any new table, route or Dexie version; changing P1 numbers.

## Decisions

| question | answer |
|---|---|
| new table for hours? | **No — same `site_stats` table**, event `pv.hour`, `dim` = `'00'…'23'` (Vietnam hour), `book_id ''`. At most 24 rows/day; same upsert, prune, index and migration. A separate table would need migration 0004, a second upsert path and a second prune for the same 24 rows/day. |
| weekday | derived in the deployer from daily `pv` (no new data); hour × weekday derived from `pv.hour` per day (Worker groups by `strftime('%w', day)`) |
| transport | same `POST /tally`, same `siteQueue`, same caps; Worker `SHAPES` gets the new events |
| installed share | `user.mode` with `dim` `standalone` \| `browser`, counted **with `user.active`** (once per device-day) → share of active devices |
| online/offline | `pv.offline` (book `''`, dim `''`) counted with each page view made while `navigator.onLine === false`; online = `pv` − `pv.offline` |
| app version | `user.ver` with `dim` = `APP_VERSION` (`^\d{1,3}\.\d{1,3}\.\d{1,3}$`), counted with `user.active` |
| search | `search` (dim `''`) per settled search; `search.zero` with `dim` = guarded term or `''` |
| zero-result terms | stored only after the guard below — free text, so **decision 0014** (draft) amends 0013's "no free text" |
| requests / reports | `request` and `report` (book `''`, dim `''`), counted on the device when `submit*` returns `saved` (Google Form gives no answer to count server-side, 0007/0011) |
| per-book views | `view` (book slug, dim `''`) when a book popup opens (tap or shared link), next to the existing `pv book` |
| combined top books | admin read adds per-book listen sessions from `listen_stats` over the same days |
| CSV | built in the deployer from data already loaded; no server route |

## Events added (P2)

| event | book | dim | when (device) |
|---|---|---|---|
| `pv.hour` | `''` | `00`–`23` | with every `pv`, hour of the event at UTC+7 |
| `pv.offline` | `''` | `''` | with a `pv` while `navigator.onLine` is false |
| `view` | slug | `''` | `BookSheet` opened (tap: `LibraryPage.tsx:400`; `book` route: the route effect) |
| `user.mode` | `''` | `standalone` \| `browser` | with `user.active` |
| `user.ver` | `''` | version | with `user.active` |
| `search` | `''` | `''` | a settled search (below) |
| `search.zero` | `''` | guarded term or `''` | a settled search whose query matches no catalog book |
| `request` | `''` | `''` | `submitRequest` → `saved` |
| `report` | `''` | `''` | `submitReport` → `saved` |

**Settled search**: `query` non-empty after normalisation, unchanged for 1 500 ms (or the field
loses focus / the user opens a result), and different from the last counted settled query of this
page load. Matching ignores the genre/author/saved filters (it asks "is the book in the
catalog?"), using the same matcher `LibraryPage` uses for the query (`countQueryMatches`, which counts only
published books, `inDrive === 1` — local-only books never make a search non-zero). Not counted before the
catalog has loaded at least once (empty catalog → not a zero result).

**Standalone**: `matchMedia('(display-mode: standalone)').matches ||
matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true` (iOS).

### Zero-result term guard (0014) — `guardTerm(raw): string` in `site-model.ts`, mirrored in the Worker

1. Reject → `''` if the raw text contains `@`, `://`, `www.`, or a domain-like `\.\w{2,}\b` token.
2. Normalise: Unicode NFC, lower-case (`vi`), replace every character that is not a letter
   (`\p{L}`), combining mark (`\p{M}`), digit or space with a space, collapse spaces, trim.
3. Reject → `''` if it contains **3 or more digits** (phones, ids, dates, card/account numbers,
   chapter numbers), if it has more than 6 words, if any word is longer than 20 characters, or
   if its length is < 2 or > 40 code points.
4. Otherwise the term is the normalised text (diacritics kept, so Vietnamese titles stay
   readable).
The Worker applies the same function to `search.zero` dims and rejects the item when the result
differs from the sent dim (an old or forged client cannot bypass it). Terms live in the same rows
and are pruned with them after 365 days. The dashboard shows at most the top 50 terms of the
range, and only terms with total count ≥ 2 unless the owner ticks "hiện cả từ chỉ có 1 lượt"
(a one-off typo or private phrase is not shown by default; it is still stored, then pruned).

## Module boundaries (TL splits on these)

| part | files | owns |
|---|---|---|
| A. model (pure) | `src/stats/site-model.ts` | new `SiteEvent` members, `vnHour(ms)`, `guardTerm(raw)`, `userTouch(s, now, ctx)` with `ctx = { mode, version }` adding `user.mode`/`user.ver` |
| B. recorder | `src/stats/site-stats.ts` | `pageView` also counts `pv.hour` and `pv.offline`; new methods below |
| C. app hooks | `src/main.tsx` (mode/version ctx, `book` route → `view`), `src/ui/library/LibraryPage.tsx` (`view` on tap, settled-search watcher), `src/ui/library/search-stats.ts` (new, pure settle logic + timer), `src/ui/request/RequestPage.tsx`, `src/ui/report/ReportDialog.tsx` | calls into B |
| D. Worker | `worker/src/tally.ts` (`SHAPES`, `guardTerm` copy, `read` additions), `worker/src/handler.ts` only if the body type moves | validation + admin read |
| E. deployer data | `deployer/src/types.ts`, `deployer/src/site-summary.ts` (new fields), `deployer/src/csv.ts` (new, pure) | derive + CSV |
| F. deployer UI | `deployer/src/ui/SiteOverview.tsx` (Ngày\|Giờ, combined books, CSV buttons, request/report columns), `deployer/src/ui/TimePanel.tsx` (new: hour + weekday bars), `deployer/src/ui/DevicePanel.tsx` (new: install share, offline share, versions), `deployer/src/ui/SearchPanel.tsx` (new), `deployer/src/ui/BarChart.tsx` (new) | ui.md W1–W5 |

Shipped deviations (2026-12-08): task 6.7 replaced the P1 top-10 table by `BooksTable.tsx`
(20 rows + "Xem thêm") and fixed a `TimePanel` overflow; ties sort by slug; hour axis labels
every hour; CSV buttons sit below the tables.

Order: D first (an old Worker rejects unknown events item by item — 200 with `rejected`, so a P2
app on a P1 Worker loses only the new counts; deploy D before the app). A → B → C. E after D's
contract, F after E. `guardTerm` is a copied pure function in `site-model.ts` and `tally.ts`
with one shared test-vector file `tests/fixtures-static/guard-term-cases.json` (TL may place it).

## Contracts

```ts
// A — src/stats/site-model.ts (additions)
export type SiteEvent = /* P1 */ | 'pv.hour' | 'pv.offline' | 'view' | 'user.mode' | 'user.ver'
  | 'search' | 'search.zero' | 'request' | 'report'
export type AppMode = 'standalone' | 'browser'
export function vnHour(ms: number): string                      // '00'..'23' at UTC+7
export function guardTerm(raw: string): string                  // '' = rejected
export const VERSION_RE: RegExp                                 // /^\d{1,3}\.\d{1,3}\.\d{1,3}$/
export function userTouch(s: UserState | null, now: number,
  ctx?: { mode: AppMode; version: string }): { state: UserState; counts: SiteCount[] } | null
// ctx given → with user.active also user.mode (dim mode) and user.ver (dim version, only if VERSION_RE)

// B — src/stats/site-stats.ts (additions to SiteStats; all fire-and-forget)
  bookViewed(book: string): void
  searched(rawQuery: string, zero: boolean): void   // search, plus search.zero (dim guardTerm(raw)) when zero
  requestSent(): void
  reportSent(): void
// createSiteStats(q, now, readUser, ctx?: () => { mode: AppMode; version: string; online: boolean })

// C — src/ui/library/search-stats.ts (pure + injectable timer)
export const SEARCH_SETTLE_MS = 1500
export function createSearchWatcher(deps: {
  onSettled(raw: string): void; setTimer?: typeof setTimeout; clearTimer?: typeof clearTimeout
}): { change(raw: string): void; flush(): void; dispose(): void }
// change() restarts the timer; flush() (blur / result opened) settles now; the same normalised
// query is reported once per watcher; '' is never reported.
```
`LibraryPage` builds the watcher once; `onSettled(raw)` computes query-only matches over the
loaded catalog and calls `siteStats().searched(raw, matches === 0)` only when the catalog is
loaded and non-empty.

```ts
// D — worker/src/tally.ts
// SHAPES additions: pv.hour {none, hour}, pv.offline {none, empty}, view {slug, empty},
// user.mode {none, mode}, user.ver {none, version}, search {none, empty},
// search.zero {none, term}, request {none, empty}, report {none, empty}
// dim rules: hour = /^(0\d|1\d|2[0-3])$/; mode ∈ {standalone, browser}; version = VERSION_RE;
// term = '' or guardTerm(dim) === dim. Max 5 search.zero items with a non-empty dim per request
// (extra ones rejected). Other limits unchanged (≤ 50 items, n 1–1000, day ± 2, 16 KiB).

export interface SiteStatsBody {         // P1 fields unchanged, plus:
  days: …                               // now excludes pv.hour; search.zero summed with dim ''
  hours: { wd: number /* 0 = Sunday, strftime('%w') */; hour: string; n: number }[] // [from, to]
  terms: { term: string; n: number }[]  // search.zero dim ≠ '', [from, to], top 100 by n desc, term asc
  listens: { book: string; sessions: number }[] // listen_stats SUM(sessions) by book_id, [from, to]
}
```
Added queries in the same `db.batch`:
`SELECT CAST(strftime('%w', day) AS INTEGER) AS wd, dim AS hour, SUM(n) AS n FROM site_stats
WHERE day BETWEEN ?1 AND ?2 AND event = 'pv.hour' GROUP BY wd, hour`;
`SELECT dim AS term, SUM(n) AS n FROM site_stats WHERE day BETWEEN ?1 AND ?2 AND event =
'search.zero' AND dim <> '' GROUP BY dim ORDER BY n DESC, dim LIMIT 100`;
`SELECT book_id AS book, SUM(sessions) AS sessions FROM listen_stats WHERE day BETWEEN ?1 AND ?2
GROUP BY book_id`. The P1 `days` query becomes `… WHERE … AND event <> 'pv.hour' GROUP BY day,
event, CASE WHEN event = 'search.zero' THEN '' ELSE dim END`.

```ts
// E — deployer/src/site-summary.ts (additions to SiteSummary)
  time: { byHour: { hour: string; avg: number }[]            // 24, Σ over range ÷ days in range
          byWeekday: { wd: number; label: 'T2'|'T3'|'T4'|'T5'|'T6'|'T7'|'CN'; avg: number }[] } // Monday first; Σ pv ÷ count of that weekday in range
  device: { standaloneShare: number | null; offlineShare: number | null
            versions: { version: string; share: number }[] }  // share of Σ user.ver, desc, top 5 + "khác"
  search: { searches: number; zero: number; zeroRate: number | null; terms: { term: string; n: number }[] }
  inbox: { requests: number; reports: number }                // totals; per day in series
  series: …                                                   // each day also { requests, reports, searches, zero } and (task 5.4) { dlOk, dlFail, openFail, appError, dau }
  books: { book: string; title: string | null; views: number; opens: number
           downloads: number /* dl.ok */; listens: number; failures: number /* dl.fail + open.fail */ }[] // all books with any count
// deployer/src/csv.ts
export function toCsv(header: string[], rows: (string | number)[][]): string // RFC 4180, CRLF, UTF-8 BOM prefix, quotes when , " CR LF; leading = + - @ prefixed with ' (formula injection)
export function dayCsv(s: SiteSummary): string    // Ngày,Xem trang,Mở,Tải,Tải OK,Tải lỗi,Xem lỗi,Lỗi app,DAU,Mới,Quay lại,Tìm kiếm,Không thấy,Yêu cầu,Báo lỗi
export function booksCsv(s: SiteSummary): string  // Truyện,Slug,Xem,Mở,Tải,Nghe,Lỗi
// file names: thong-ke-ngay_<from>_<to>.csv, thong-ke-truyen_<from>_<to>.csv; download via Blob + <a download>
```

## Data model

No migration. `site_stats` gains rows with the new events (same key, same prune). Dexie unchanged
(v8 `siteQueue` rows carry any event). `stats.user` unchanged.

## Budget (free tier 100k rows written/day, shared with 0009/0012)

Added per visit: `pv.hour` 1–2 keys, `view` 0–3, `search`/`search.zero` 0–2, `pv.offline` 0–1;
per device-day once: `user.mode` + `user.ver` 2. → about +4–8 rows on the first flush of a
day, +2–4 later. P1 estimate 10–20 → **14–28 rows per visit ≈ 3.5–7k visits/day** on the free
tier. Terms add at most 5 distinct keys per request. Rows read per dashboard load grow by the
`pv.hour` rows (≤ 24/day, ≈ 9k for a full year) and the terms. Storage stays a few MB.
If the budget gets tight, the first lever is dropping `pv.hour` sends to one per hour per
device (already true: the key is per hour, so many views in one hour are one row per flush).

## Failure / offline behaviour

Same as P1 (queue, backoff, ± 2 days, beacon, locks). New cases:

| situation | behaviour |
|---|---|
| P2 app → P1 Worker | new items rejected one by one (200 `rejected`), P1 items stored; rows deleted as sent (no retry) |
| term rejected by guard | `search.zero` with dim `''` still counts the zero result |
| catalog not loaded / offline search over local catalog | search counted against the local catalog; not counted before the first catalog load |
| CSV in a browser without `download` support | the deployer runs on the owner's desktop browser; no fallback |

## Privacy

New stored values: hour, weekday (derived), mode, app version, guarded zero-result terms. Terms
are the only reader-typed text; the guard removes emails, URLs, any 3+ digit run and long
strings, and the dashboard hides single-occurrence terms by default. Nothing else changes: no
id, no IP/UA, no per-person row. Decision [0014](/knowledge/decisions/0014-zero-result-search-terms.md).

## Risks

1. **Free-text abuse**: a script can post offensive or spam terms (≤ 5 per request); the
   count-≥-2 default view and a rate-limit rule on `/tally` limit it. Owner question Q3.
2. **Names in terms**: a reader could type a person's name; the guard cannot detect names.
   Accepted by 0014 (owner) or terms dropped.
3. **Zero-result definition** ignores filters — a book that exists but is filtered out is not
   a zero result; intended.
4. **Search settle** at 1.5 s may count a half-typed query as zero (e.g. "tien" before
   "tien nghich"); the 'distinct per page load' rule keeps both. Q2 may raise it.
5. Hour comes from the device clock; wrong clocks shift hours, days are still window-checked.
6. Deploy order: Worker (D) before the app; no migration.

## Test strategy

- Unit A: `vnHour` edges (16:59/17:00 UTC → 23/00), `guardTerm` vectors (email, URL, "0912
  345 678", "chương 123", 41 chars, 7 words, Vietnamese title kept with diacritics, mixed
  punctuation), `userTouch` ctx adds mode/version once per day, bad version skipped.
- Unit B/C: `pageView` adds `pv.hour` + `pv.offline`; `bookViewed` on tap and on `book` route;
  search watcher settle/flush/dedupe/empty; zero only with loaded catalog; request/report only on
  `saved` (not on `duplicate`, `too-soon`, `empty`, `missing-*`).
- Worker: new shapes accept/reject, term guard mismatch rejected, > 5 terms rejected, `hours`
  grouping by weekday, `terms` top/order, `listens` sums, `days` excludes `pv.hour` and
  collapses terms; P1 tests stay green.
- Deployer unit: averages per hour/weekday (range with uneven weekdays), shares, versions top 5 +
  khác, combined books merge (listen-only book, unknown slug), `toCsv` escaping, BOM, formula
  prefix.
- **E2E**: `site-analytics.p2.search` — type a missing title, wait, assert one `POST /tally` item
  `search.zero` with the guarded term; `deployer.stats.p2.narrow/.wide` — mocked body renders
  time, device, search panels, combined books, sorting, and CSV download (Playwright
  `download` event, content starts with BOM + header).
