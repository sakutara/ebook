# Design — add-site-analytics

Read first: [0013](/knowledge/decisions/0013-anonymous-site-analytics-d1.md) (verified by the owner
2026-12-08), [0012](/knowledge/decisions/0012-anonymous-listen-stats-d1.md),
[0009](/knowledge/decisions/0009-anonymous-read-counter-d1.md). UI detail for the deployer: `ui.md`.
Scope = phase 1 of `proposal.md` (AC1–AC12, AC14–AC20). Phase 2 items are only kept possible.

## Context

- Routing: `src/router.ts` — `route` signal (`library | read | book | settings | request`),
  changed by `navigate`, `hashchange`, `popstate`. Book popup = `BookSheet` opened by
  `LibraryPage` (`sheetId` state) or by the `book` route (shared link). Donate = `DonateDialog`
  opened from `src/app.tsx`.
- Downloads: `src/cache/book-cache.ts` `downloadCounted()` is the single path for user-started
  downloads (library "Tải" with `AbortController` → Huỷ tải, and reader opening an unsaved or
  stale book). Background `refreshStale` uses `download(…, count=false)`. Today every non-404
  `SourceError` becomes `CacheError('network')` (line 107); quota is `CacheError('quota')`.
- Reader: `src/ui/reader/ReaderPage.tsx` — `getFile` failure → `CacheError.kind` view (276–285),
  EPUB parse failure → view `'network'` after deleting the copy (299–309), any other throw →
  `'network'` (349–353). These views stay unchanged (AC5); only the stats call is added.
- Listen stats pattern: `src/stats/listen-queue.ts` (Dexie `listenQueue`, own sender, backoff,
  beacon), Worker `worker/src/listens.ts` + `POST /listens`, admin `GET /admin/listen-stats`,
  deployer `deployer/src/ui/StatsTab.tsx` + `deployer/src/listen-summary.ts`. Dexie is at v7.
- Worker entry `worker/src/index.ts` has only `fetch`; `wrangler.toml` has no `[triggers]`.
- Site is GitHub Pages; DNS for `fiddle.vn` is not on Cloudflare (`ebook.fiddle.vn` CNAME →
  `sakutara.github.io`, NS `vclouddns.vn`), so Web Analytics cannot be auto-injected — it needs
  the JS snippet. No CSP exists (no meta tag in `index.html`, Pages sets none).

## Goals / Non-goals

Goals: count page views, book opens, downloads started/succeeded/failed with reason, open
failures with reason, app errors, and device-side user flags; deliver offline-first and
anonymously in pre-aggregated form; aggregate per Vietnam day in D1; keep 1 year; show the
owner a dashboard (overview + users/retention); turn on Cloudflare Web Analytics.

Non-goals: identifiers of any kind; exactly-once delivery; hourly data, search, CSV (phase 2);
reading time; any reader-visible number; changes to `read_counts`/`listen_stats`.

## Decisions (summary; recorded in 0013)

| question | answer |
|---|---|
| store | D1 `tu-truyen-counts`, new table `site_stats` `WITHOUT ROWID`, migration `0003` |
| ingest path | **`POST /tally`** — neutral word, not matched by common ad-block patterns (`/analytics`, `/track`, `/collect`, `/beacon`, `/stats`, `/metrics`, `/event`, `/log`, `/pixel`, `/telemetry`) |
| day | **Asia/Ho_Chi_Minh** calendar day of the event: `vnDay(ms) = new Date(ms + 7h).toISOString().slice(0,10)` (fixed UTC+7, no DST, no `Intl` needed); same for ISO week/month |
| aggregation | on the device: Dexie table keyed `(day, event, book, dim)` with a count `n`; the Worker adds `n` |
| users | device keeps `{first, day, week, month}` only; emits `user.*` counts once per day/week/month; no id leaves the device |
| WAU / MAU | calendar ISO week (Mon–Sun, VN) / calendar month — not sliding windows (sliding needs ids) |
| retention | weekly cohorts: `user.week` carries the cohort ISO week of first seen as `dim` |
| retention of data | daily Cron Trigger deletes rows older than VN today − 365 days; admin read clamps to that |
| reuse listen code? | no shared files changed; `site-queue` copies the listen-queue sender rules (TL may extract a helper later in its own change) |
| Web Analytics | build-time injection of the beacon `<script>` into the reader app's `index.html` only when `VITE_CF_BEACON_TOKEN` is set; deployer never gets it |

## Events (P1)

| event | book | dim | when (device) |
|---|---|---|---|
| `pv` | `''` | screen: `library` `book` `read` `request` `settings` `donate` | every screen change (below) |
| `open` | slug | `''` | reader view reaches `ready` for the book (once per load/retry) |
| `open.fail` | slug | `offline` `download` `not-found` `corrupt` `other` | reader shows its error view |
| `dl.start` | slug | `''` | `downloadCounted` begins the fetch |
| `dl.ok` | slug | `''` | file stored (after `bumpReadCount`) |
| `dl.fail` | slug | `offline` `network` `not-found` `server` `http` `invalid` `cancelled` `quota` `other` | `downloadCounted` throws |
| `app.error` | `''` | `''` | `window` `error` / `unhandledrejection` (≤ 20 per page load) |
| `user.active` | `''` | `''` | first activity of the VN day |
| `user.new` | `''` | `''` | first activity ever (no stored state) |
| `user.week` | `''` | cohort `YYYY-Www` (ISO week of `first`) | first activity of the ISO week |
| `user.month` | `''` | `''` | first activity of the month |

Screen changes counted (AC1): app start (current route), every `route` change
(`library`/`read`→`read`/`book`/`settings`/`request`), a `BookSheet` opened by a tap in the
library (`book`), `DonateDialog` opened (`donate`). Closing an overlay does not count. A
`book` route that opens the popup is counted once by the route, not again by the sheet.

Reasons (download), at the `downloadCounted` catch: `AbortError` → `cancelled` (rethrown as
today); `SourceError` kind `not-found|server|http|invalid` → same name; `SourceError('network')`
→ `offline` if `online()` is false at that moment else `network`; store `QuotaExceededError` →
`quota`; anything else → `other`. CORS failures are a `TypeError` like network loss and are
counted as `network` (browsers do not expose the difference).
Reasons (open): `CacheError('offline')` → `offline`; `'not-found'` → `not-found`; other
`CacheError` (download failed) → `download` (the `dl.fail` row holds the detail); `a.open`
throws → `corrupt`; the outer `run().catch` → `other`.
Dashboard groups (labels): Mất mạng = offline+network · Máy chủ = server+http+not-found+invalid
· Huỷ = cancelled · Hết bộ nhớ = quota · Khác = other (+ `download`, `corrupt` shown by name in
the open-failure column).

### User flags (AC15–AC18)

State in Dexie `settings` row `key: 'stats.user'`, `value: { first: 'YYYY-MM-DD', day, week:
'YYYY-Www', month: 'YYYY-MM' }` — dates only, no id, no list of days. `touch(now)` runs in one
`rw` transaction over `settings` + `siteQueue`:
```
today = vnDay(now); s = settings['stats.user']
if s && today <= s.day → return                          // once per day; clock moved back → nothing
if !s → first = today, count user.new
count user.active (day today)
if !s || isoWeek(today) != s.week → count user.week (dim isoWeek(first))
if !s || month(today)  != s.month → count user.month
save { first, day: today, week: isoWeek(today), month: month(today) }
```
Called before every `pv` and on `visibilitychange → visible` (covers a tab open past
midnight). An in-memory `lastDay` avoids an IndexedDB read on each page view.

Derived metrics (deployer, pure):
- **DAU(d)** = Σ `user.active` on d. **New(d)** = Σ `user.new` on d; **Returning(d)** = DAU − New.
- **WAU(w)** = Σ `user.week` (all dims) over the days of ISO week w. **MAU(m)** = Σ `user.month`
  over the days of month m. Tiles show the week/month containing `to` (partial if current).
- **Cohort size(C)** = Σ `user.week` with dim C over days in week C (= new users of week C).
  **Retention(C, k)** = Σ `user.week` dim C over days in week C+k ÷ size(C), k ∈ {1, 2, 4, 8};
  "—" when week C+k has not ended (VN) or is outside the returned rows.
- Accuracy (shown as the note in S1b): cleared storage = new user; two browsers = two users;
  offline > 2 days drops that day's flags; ad blockers/JS off not counted.

## Module boundaries (TL splits on these)

| part | files | owns |
|---|---|---|
| A. model (pure) | `src/stats/site-model.ts` (new) | event/dim types and enums, `vnDay`, `isoWeek`, `monthOf`, `queueKey`, `userTouch(state, now)` → `{ state, counts }`, `downloadReason(e, online)`, `openReason(stage, e)` |
| B. queue + sender | `src/stats/site-queue.ts` (new) | Dexie `siteQueue` increment, drop stale/cap, `flush()` single-flight + backoff + `navigator.locks`, `beacon()`, `start/stop` |
| C. recorder + wiring | `src/stats/site-stats.ts` (new singleton + `setSiteStats`), edits: `src/main.tsx` (create/start, route effect, error listeners, visibility), `src/app.tsx` (donate `pv`), `src/ui/library/LibraryPage.tsx` (tap-opened sheet `pv`) | turns app moments into counts |
| D. cache + reader hooks | `src/cache/book-cache.ts` (`CacheDeps.stats?`, `CacheError.reason?`, emits in `downloadCounted`), `src/services.ts` (passes the sink), `src/ui/reader/ReaderPage.tsx` (open / open.fail at the existing catch sites) | download and open events with reasons |
| E. Dexie v8 | `src/db/db.ts` (new `version(8)` block only) | table `siteQueue` |
| F. Worker | `worker/src/tally.ts` (new, pure), `worker/src/handler.ts` (route `/tally`, `/admin/site-stats`), `worker/src/index.ts` (`scheduled`), `worker/wrangler.toml` (`[triggers]`), `worker/migrations/0003_site_stats.sql` | validate, upsert, admin query, prune |
| G. deployer | `deployer/src/types.ts`, `deployer/src/admin-client.ts` (`siteStats`), `deployer/src/site-summary.ts` (new, pure), `deployer/src/ui/StatsTab.tsx` (shell: range bar + section switch), `deployer/src/ui/ListenSection.tsx` (current listen body moved), `deployer/src/ui/SiteOverview.tsx`, `deployer/src/ui/UsersPanel.tsx`, `deployer/src/ui/LineChart.tsx` (new) | fetch, derive, render (ui.md) |
| H. Web Analytics + tokens | `vite.config.ts` (`transformIndexHtml` plugin), `.env.example`, `src/styles/app.css` (`@theme` motion tokens) | beacon injection; motion tokens used by G |

Order: F first (deployable alone, owner applies 0003). E → A → B → C, D (C and D share only
`site-stats.ts`'s interface). G after F's contract. H any time. A, F, G have no shared files.

## Contracts

```ts
// A — src/stats/site-model.ts (pure; `now` = epoch ms)
export type Screen = 'library' | 'book' | 'read' | 'request' | 'settings' | 'donate'
export type DlReason = 'offline' | 'network' | 'not-found' | 'server' | 'http' | 'invalid' | 'cancelled' | 'quota' | 'other'
export type OpenReason = 'offline' | 'download' | 'not-found' | 'corrupt' | 'other'
export type SiteEvent = 'pv' | 'open' | 'open.fail' | 'dl.start' | 'dl.ok' | 'dl.fail'
  | 'app.error' | 'user.active' | 'user.new' | 'user.week' | 'user.month'
export interface SiteCount { day: string; event: SiteEvent; book: string /* '' or slug */; dim: string; n: number }
export interface UserState { first: string; day: string; week: string; month: string }
export function vnDay(ms: number): string                 // YYYY-MM-DD at UTC+7
export function isoWeek(day: string): string              // 'YYYY-Www' (ISO 8601, Monday start)
export function monthOf(day: string): string              // 'YYYY-MM'
export function queueKey(c: Omit<SiteCount, 'n'>): string  // `${day}|${event}|${book}|${dim}`
export function userTouch(s: UserState | null, now: number): { state: UserState; counts: SiteCount[] } | null // null = nothing to do
export function downloadReason(e: unknown, online: boolean): DlReason
export const BOOK_SLUG: RegExp                            // /^[a-z0-9]+(?:-[a-z0-9]+)*$/, ≤ 120
```

```ts
// B — src/stats/site-queue.ts
export interface SiteQueueDeps {
  db: AppDB; endpoint: string /* `${r2Base}/tally` */
  fetch?: typeof fetch; sendBeacon?: (url: string, data: Blob) => boolean
  now?: () => number; online?: () => boolean
  locks?: { request(name: string, opts: { ifAvailable: true }, cb: (l: unknown) => Promise<void>): Promise<void> } | null
}
export interface SiteQueue {
  count(items: SiteCount[], user?: UserState): Promise<void> // one rw tx: n += item.n per key; writes stats.user when given
  flush(): Promise<void>      // single-flight, never throws
  beacon(): void              // pagehide: ≤ 50 rows via sendBeacon; on true subtract them (at-most-once)
  start(): void; stop(): void // start flushes once; online / visible → flush; every 5 min while visible and rows exist
}
// E — Dexie v8: siteQueue: 'key, day'   rows: SiteCount & { key: string }
```
Sender rules: before sending delete rows with `day < vnDay(now) − 2` (server window) and keep
at most 2 000 rows (drop oldest days first on `count`). Send ≤ 50 rows, oldest day first, body
`{"v":1,"counts":[{day,event,book,dim,n}]}` as `text/plain;charset=UTF-8`. 2xx → in one tx
subtract each sent `n` from its row (delete at 0; increments made meanwhile survive). 400/413 →
delete the sent rows. 404/5xx/network → keep, back off 1 → 30 min (memory, reset on success).
Flush runs under `navigator.locks` `'site-tally'` with `ifAvailable` (another tab flushing →
skip). Never touches `outbox`/`syncStatus`; errors swallowed (`console.debug` in dev only).
`n` per row is capped at 1000 when sending (rest stays queued).

```ts
// C — src/stats/site-stats.ts (module singleton; default no-op so tests and no-R2 builds work)
export interface SiteStats {
  pageView(screen: Screen): void
  opened(book: string): void
  openFailed(book: string, reason: OpenReason): void
  download(kind: 'start' | 'ok' | 'fail', book: string, reason?: DlReason): void
  appError(): void
  touch(): void               // user flags (also called inside pageView)
}
export function setSiteStats(s: SiteStats | null): void
export function siteStats(): SiteStats
export function createSiteStats(q: SiteQueue, now?: () => number): SiteStats
```
Every method is fire-and-forget (`void q.count(...)`), ignores non-slug books (pre-v4 ids), and
catches everything. `main.tsx`: when `getR2Config()` is set, create queue + stats, `setSiteStats`,
`queue.start()`, `effect(() => siteStats().pageView(screenOf(route.value)))` after
`startRouter()`, `addEventListener('error'|'unhandledrejection', () => siteStats().appError())`,
`pagehide` → `queue.beacon()`, `visibilitychange` visible → `touch()`.

```ts
// D — src/cache/book-cache.ts
export interface CacheDeps { /* existing */ stats?: Pick<SiteStats, 'download'> }
export class CacheError extends Error { readonly kind: CacheErrorKind; readonly reason?: DlReason }
```
`downloadCounted` emits `start` before the fetch, `ok` after `bumpReadCount`, `fail` with
`downloadReason` in a catch around both steps (then rethrows unchanged). `download(…, false)`
(stale refresh) emits nothing. `CacheErrorKind` and the reader's views are unchanged.

```
// F — wire format: POST /tally  (text/plain JSON, ≤ 16 KiB, 1..50 items)
{ "v": 1, "counts": [ { "day": "2026-12-08", "event": "pv", "book": "", "dim": "library", "n": 3 } ] }
200 → { "accepted": a, "rejected": r }; 400 bad JSON/shape/0 or > 50 items; 413 too big;
405 other method; 503 COUNTS unbound or D1 error. Access-Control-Allow-Origin: *; OPTIONS → 204.
```
Item validation (invalid items → `rejected`, valid stored): `event` in the enum; `book` = `''`
for `pv app.error user.*`, else slug regex ≤ 120; `dim` per the events table (`user.week`: ISO
week regex and `≤ isoWeek(day)`); `day` real date within [VN today − 2, VN today + 2]; `n`
integer 1–1000; extra keys ignored. Body size checked on `Content-Length` and on read. Write
awaited (503 truthful). `/tally` matched in `handle()` next to `/listens`.

```ts
// worker/src/tally.ts
export interface SiteRow { day: string; event: string; book: string; dim: string; n: number }
export function parseTally(body: string, nowMs: number): { rows: SiteRow[]; rejected: number } | 'bad'
export function siteStore(db: D1BatchLike): {
  add(rows: SiteRow[], nowMs: number): Promise<void>        // groups same key, one batch of upserts
  read(q: { from: string; to: string; prevFrom: string; cohortTo: string }): Promise<SiteStatsBody>
  prune(nowMs: number): Promise<number>                    // rows deleted
}
export const RETAIN_DAYS = 365
export function vnToday(nowMs: number): string
```

```
GET /admin/site-stats?from=YYYY-MM-DD&to=YYYY-MM-DD   (Bearer + ADMIN_ORIGINS as today)
  defaults: to = VN today, from = to − 29. retainedFrom = VN today − 365.
  400: bad date, from > to, span > 366 days, to < retainedFrom. from < retainedFrom → clamped.
  prevFrom = from − span (span = to − from + 1); prev period only if prevFrom ≥ retainedFrom,
  else "prev": null.
  200 → {
    "from", "to", "retainedFrom", "firstDay": string | null,          // MIN(day) in table
    "prev": { "from", "to" } | null,
    "days":    [ { "day", "event", "dim", "n" } ],   // Σ over books, day ∈ [max(retainedFrom, min(prev?.from ?? from, 1st of VN month of to)), to] (task 1.6: MAU/WAU complete for short ranges)
    "books":   [ { "book", "event", "dim", "n" } ],  // Σ over days, day ∈ [from, to], book ≠ ''
    "cohorts": [ { "day", "cohort", "n" } ]          // event user.week, day ∈ [monday(from), min(VN today, to + 63)]
  }
  503 → COUNTS unbound / D1 error
```
Queries (one `db.batch`): `SELECT day, event, dim, SUM(n) … WHERE day BETWEEN ?1 AND ?2 GROUP
BY day, event, dim`; `SELECT book_id, event, dim, SUM(n) … WHERE day BETWEEN ?1 AND ?2 AND
book_id <> '' GROUP BY book_id, event, dim`; `SELECT day, dim, SUM(n) … WHERE day BETWEEN ?1 AND
?2 AND event = 'user.week' GROUP BY day, dim`; `SELECT MIN(day) FROM site_stats`.

```ts
// G — deployer/src/site-summary.ts (pure)
export function summarizeSite(body: SiteStatsBody, titles: Map<string, string>, today: string): {
  totals: { pv: number; open: number; dlStart: number; dlOk: number; dlFail: number; openFail: number; appError: number; dlRate: number | null }
  prevTotals: SiteSummary['totals'] | null          // null → compare line hidden
  series: { day: string; pv: number; open: number; dl: number; fail: number }[] // every day, zeros filled
  funnel: [number, number, number, number]          // pv, open, dlStart, dlOk
  failReasons: { group: 'Mất mạng' | 'Máy chủ' | 'Huỷ' | 'Hết bộ nhớ' | 'Khác'; dl: number; open: number }[]
  topFailing: { book: string; title: string | null; dlFail: number; openFail: number }[] // 10
  topOpen: TopRow[]; topDownload: TopRow[]          // 10 each, ties by slug
  users: { dau: number; wau: number; mau: number; newShare: number | null
           daily: { day: string; new: number; returning: number }[] }
  cohorts: { week: string; size: number; ret: Record<1 | 2 | 4 | 8, number | null> }[] // newest first
}
AdminClient.siteStats(from?: string, to?: string): Promise<SiteStatsBody>
```

## Data model + migration

`worker/migrations/0003_site_stats.sql`:
```sql
-- Per-day anonymous site counts (decision 0013). No ids, IPs, user agents, URLs or free text.
CREATE TABLE IF NOT EXISTS site_stats (
  day        TEXT    NOT NULL,   -- YYYY-MM-DD, Asia/Ho_Chi_Minh day of the event (device clock)
  event      TEXT    NOT NULL,   -- pv | open | open.fail | dl.start | dl.ok | dl.fail | app.error | user.*
  book_id    TEXT    NOT NULL,   -- slug, '' for site-wide events
  dim        TEXT    NOT NULL,   -- screen | failure reason | cohort ISO week | ''
  n          INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,   -- epoch ms of the last add
  PRIMARY KEY (day, event, book_id, dim)
) WITHOUT ROWID;
```
Upsert `INSERT … ON CONFLICT(day, event, book_id, dim) DO UPDATE SET n = n + excluded.n,
updated_at = excluded.updated_at`. Prune `DELETE FROM site_stats WHERE day < ?1` (`?1` =
retainedFrom). `read_counts`, `listen_stats` untouched (listen data is not pruned).
`wrangler.toml`: `[triggers] crons = ["10 20 * * *"]` (03:10 VN). `index.ts` adds
`scheduled(_, env, ctx) { ctx.waitUntil(prune(env)) }`; unbound `COUNTS` → no-op.

Dexie `version(8)` repeats the v7 stores and adds `siteQueue: 'key, day'`; no upgrade function.
`settings` row `stats.user` needs no schema change.

## Budget (free tier, shared with 0009/0012)

- **Writes**: `WITHOUT ROWID`, no secondary index → 1 row written per upsert. A visit makes
  ~3–6 `pv` keys, 0–4 `user.*` keys (≤ 4 once per day), 2–6 book keys → first flush of the day
  ~8–14 rows; later flushes only send changed keys (2–5). ≈ 10–20 rows per visit → the
  100k rows/day free limit holds ~5–9k visits/day, minus listens/read counter (~hundreds) and
  the prune (≈ one day's rows, a few hundred to ~2k). The user flags add ≤ 4 rows per device per
  day — the budget still holds. Beyond that: Workers Paid ($5/month, 50M rows written/month).
- **Requests**: ~2–4 `/tally` per visit, against 100k Worker requests/day that also serve every
  cover and book file (covers dominate).
- **Reads** (rows scanned): one dashboard load ≈ rows in [prev.from, to] + [from, to] + cohort
  span. Estimate 50–250 rows/day → 30 days ≈ 6–20k rows; 366 days ≈ 50–200k (prev period mostly
  pruned) — 5M/day free allows ≥ 25 full-year loads/day. No roll-up table in P1.
- **Storage**: ≤ 365 × 250 rows × ~70 B ≈ 6 MB steady state.

## Cloudflare Web Analytics (config only, AC20)

Owner: Cloudflare dashboard → Web Analytics → Add a site → `ebook.fiddle.vn` → "manual JS
snippet" (domain not proxied) → copy the token. Put `VITE_CF_BEACON_TOKEN=<token>` in
`.env.local` (the token is public, not a secret; documented in `.env.example`). Build: a small
`transformIndexHtml` plugin in `vite.config.ts` appends
`<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"…"}'></script>`
to the reader app's `index.html` only when the variable is set (deployer config untouched).
No CSP to change; if one is added later it needs `script-src static.cloudflareinsights.com`
and `connect-src cloudflareinsights.com`. The service worker does not precache or proxy it
(cross-origin, no `runtimeCaching` entry); offline it fails silently. The deployer's Thống kê
tab links to `https://dash.cloudflare.com/?to=/:account/web-analytics`.

## Failure / offline behaviour

| situation | behaviour |
|---|---|
| offline | counts accumulate in `siteQueue` (one row per key); flush on `online`, visible, start, 5-min tick |
| offline > 2 days | rows older than VN today − 2 dropped before sending (incl. user flags) |
| 404 (old Worker) / 503 / network | rows kept, backoff 1 → 30 min |
| response lost after commit | one batch double-counted (≤ 50 keys) — accepted |
| `pagehide` | beacon of ≤ 50 rows, subtracted on `true` (lost if the browser drops it) |
| two tabs | `navigator.locks` lets one tab flush; without Locks API a rare double count |
| IndexedDB unavailable / quota | `count` fails silently; no stats, app unaffected |
| no `VITE_R2_BASE_URL` | `siteStats()` stays the no-op; nothing queued |
| device clock wrong | days outside the window rejected server-side; clock back → no extra user flags |
| D1 prune fails | next night retries; admin read still clamps to 365 days |
Nothing from stats reaches the UI, `outbox`, `syncStatus`, toasts or the sync badge (AC7).

## Privacy (AC12, AC17)

Body has only `day, event, book, dim, n`. The `stats.user` row holds four dates and never
leaves the device; no random id is generated. The Worker logs nothing on `/tally`, reads no
IP/UA/CF headers there. Cloudflare Web Analytics is cookie-less and run by Cloudflare (sees IP
like any request; not stored by us).

## Risks

1. **Abuse**: `/tally` is public like `/listens`; a script can inflate numbers and burn the
   shared write budget (≤ 50 upserts/request). Mitigations: caps, catalog filter at read time
   (unknown slugs shown as "khác"), and a dashboard rate-limiting rule covering `/listens` and
   `/tally` (owner).
2. **Approximate users**: cleared storage, private windows (every session = new), several
   browsers, iOS ITP deleting storage after 7 days without visits (Safari tab, not installed
   PWA) → **inflates "new" and lowers retention on iOS Safari**. Shown in the S1b note.
3. **Previous-period comparison** disappears for ranges whose previous period starts > 365
   days ago (≈ ranges > 182 days) — "—" with a hint.
4. **Motion tokens**: adding `--ease-out`/`--ease-in` to `@theme` overrides Tailwind's defaults
   for the existing `ease-out`/`ease-in` classes (2 usages) — small, intended visual change.
5. **Worker requests**: free 100k/day are shared with covers; `/tally` adds ~3 per visit.
6. **Deploy order**: migration 0003 → Worker (with cron) → app. App first is safe (404 kept
   and retried within 2 days).
7. Hash-route SPA in Web Analytics: page-view paths may all read `/` (unverified); referrer,
   country, device still work — that is all it is used for.

## Test strategy

Scenario IDs are in `specs/*/spec.md` of this change.
- Unit A (vitest): `vnDay` at 16:59/17:00 UTC (AC18), `isoWeek` year edges (2026-12-28 →
  2026-W53, 2027-01-04 → 2027-W01), `userTouch` first/same-day/next-day/new-week/new-month/clock
  back, `downloadReason` per error.
- Unit B (fake-indexeddb, fake fetch/beacon/locks): increment same key, subtract-not-delete,
  400 drops, 404/503/network keep + backoff, stale-day drop, cap 2000, batch 50,
  `text/plain`, lock skip, outbox untouched.
- Unit C/D: page view per route change and tap-opened sheet, no double count for `book`
  route, error listener cap 20, download start/ok/fail/cancelled, refresh emits nothing,
  ReaderPage open/open.fail reasons with views unchanged.
- Worker (`tests/worker/`, fake D1): tally accept/reject/400/413/405/503, upsert adds,
  `user.week` cohort > week rejected, admin auth/defaults/clamp/400/prev null, prune cutoff,
  `scheduled` no-op unbound; listen/read-counter tests stay green.
- Deployer unit: `summarizeSite` (zeros filled, groups, DAU/WAU/MAU, cohort "—" rules, ties),
  `admin-client.siteStats`.
- **E2E** (needed): `site-analytics.flush.online` — app start online → one `POST r2.test/tally`
  with `pv library` and `user.active`; offline start → none, then online → sent;
  `site-analytics.no-public-ui` — nothing new on reader screens; `deployer.stats.overview.narrow`
  / `.wide`, `deployer.stats.users`, `deployer.stats.states` with mocked `/admin/site-stats`;
  listen section still renders (AC14). Add `/tally` and `/admin/site-stats` to
  `tests/e2e/r2-mock.ts`. Web Analytics: unit test of the HTML plugin (with/without token).
