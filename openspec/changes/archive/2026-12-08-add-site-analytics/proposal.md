# Site analytics: visits, reads, downloads, failures and traffic over time (internal only)

> PO BR, 2026-12-08, from the owner's request: "Anh muốn theo dõi số lượt xem trang, đọc truyện,
> tải truyện, số lượt tải truyện thành công, số lượt xem lỗi, tải lỗi, traffic theo thời gian và
> tất cả mọi thứ liên quan tới thống kê khác". Owner approved 2026-12-08 ("duyệt theo đề xuất,
> unique users vào P1"); answers recorded under "Owner answers". Decision 0013 option A verified. Business verdict: **feasible-if**.

## Why
- **Problem**: the owner sees only three numbers today: all-time `reads(book)` (completed
  reader-started EPUB downloads, no dates — decision 0009), listen sessions per day (0012), and
  individual error reports readers choose to send (add-error-report). He cannot answer: how many
  people come to the site per day, how many open a book vs. download it, how many downloads
  fail, which screens break, whether traffic grows.
- **Who**: the owner only (decide what to translate next, spot broken books/outages, see growth).
- **Evidence**: owner request 2026-12-08; read counter has no time axis; failed downloads and
  failed opens are invisible (only reported if a reader presses "Báo lỗi").
- **Constraint carried over**: aggregate counts only, no account, no user/device id, no IP/UA
  stored (owner choice for read counter and listen stats). Readers never see these stats.

## What Changes
Counted events, per day (device-local date), per book where it applies, aggregated on the Worker
in D1 exactly like listen stats (queued offline on the device, sent later, swallowed errors):

Day boundary for every count: Asia/Ho_Chi_Minh. Daily numbers are kept 1 year.

**Must (phase 1)**
- **Page view** (`lượt xem trang`): every screen change counts 1 — app open, library, book
  popup, reader, request page, donate page.
- **Users** (approximate unique users): the device remembers only its own first-seen date and
  active days and sends pre-counted flags — active today (once per day), new vs. returning,
  first active this week / month, cohort = ISO week of first seen. No identifier ever leaves
  the device. Metrics: DAU / WAU / MAU, new vs. returning, weekly cohort retention (week
  1/2/4…). Approximate by nature: cleared storage = new user, two browsers = two users.
- **Cloudflare Web Analytics** turned on (configuration only) for referrer, country, device.
- **Book opened** (`lượt đọc`): reader opened on a book (from cache or network) — separate from
  the existing all-time read counter, which stays unchanged.
- **Download started / succeeded / failed** (`lượt tải`, `tải thành công`, `tải lỗi`), failure
  split by coarse reason: offline/network, server (4xx/5xx), cancelled, storage full, other.
- **Open failed** (`lượt xem lỗi`): the reader could not render a book (corrupt EPUB, missing
  chapter), with coarse reason; plus a count of uncaught app errors per day.
- **Owner dashboard** in the deployer **Thống kê** tab (extends the existing tab): totals,
  daily traffic chart, funnel, users/retention panel, failure table, top books — any range
  ≤ 366 days. A link to the Cloudflare Web Analytics page for referrer/country/device.

**Should (phase 2)**
- Traffic by hour of day (Vietnam time) and by day of week.
- Installed PWA vs. browser tab; online vs. offline at the moment of the event; app version.
- Search: number of searches and of zero-result searches (counts only), plus the words of
  zero-result searches with their counts.
- Story requests and error reports ("Báo lỗi") shown as daily counts.
- Combined top books table: views, opens, downloads, listens, failures.
- CSV export of the chosen range.

**Later (only if owner asks)**
- Reading time / chapter progress, alerts (e.g. e-mail when failures spike), linking a
  book's error reports to its stats.

## Out of scope
- Any statistic shown to readers; changes to the "lượt đọc" card number or hot row.
- Per-person or per-device history, IP, user agent, fingerprinting, cookies for tracking.
- Third-party trackers (Google Analytics etc.); Cloudflare Web Analytics is the only one.
- Age, gender or any demographic data.
- Daily numbers older than 1 year.
- Back-filling numbers before release (the all-time read counter keeps its history).
- Real-time (live) view; numbers may lag by minutes/hours due to offline queueing.

## Acceptance criteria
1. AC1 — Opening the app on the library counts one page view for today; opening a book popup,
   the reader, the request page and going back to the library each count one more; reloading
   counts again.
2. AC2 — Opening a book in the reader counts one "book opened" for that book and day, whether
   the book came from the device or the network.
3. AC3 — Downloading a book that is not saved counts one "download started" and, when it
   finishes, one "download succeeded" for that book and day.
4. AC4 — A download cut by going offline counts one "download failed" with reason network;
   pressing Huỷ tải counts reason cancelled; a server error counts reason server.
5. AC5 — A book that cannot be displayed in the reader counts one "open failed" for that book
   and day with a reason; the reader still sees the existing error screen unchanged.
6. AC6 — Events made while offline appear in the dashboard after the device is back online
   (within the same retention window as listen stats: up to 2 days late).
7. AC7 — A reader never sees any statistic or extra message; a failing stats upload never
   blocks reading, downloading, story requests or error reports.
8. AC8 — In the deployer Thống kê tab the owner picks a range (default last 30 days) and sees
   totals for page views, book opens, downloads started/succeeded/failed, open failures, and the
   download success rate in %.
9. AC9 — The owner sees a traffic chart over time (per day; per hour if phase 2) and can switch
   the measure (views / opens / downloads / failures).
10. AC10 — The owner sees a failure table by reason and the top 10 books by failures, so a
    broken book is visible without any reader report.
11. AC11 — The owner sees top 10 books by opens and by downloads in the range.
12. AC12 — Nothing stored identifies a person: inspecting the stored data shows only date,
    book, event type, reason and counts.
13. AC13 — (phase 2) The owner sees hour-of-day / weekday traffic, installed-app share, and
    zero-result search count; can download the range as CSV.
14. AC14 — Existing listen stats in the same tab keep working unchanged.
15. AC15 — Using the app several times on one day on one device adds 1 to that day's active
    users; using it the next day adds 1 to the next day and counts as returning; a first-ever
    visit counts as new. WAU/MAU count the device once per week/month.
16. AC16 — In Thống kê the owner sees DAU, WAU, MAU, new vs. returning per day, and a weekly
    cohort table (share of each first-seen week still active in week 1, 2, 4…).
17. AC17 — Clearing site data makes the device count as a new user (accepted); inspecting what
    the device sends shows only flags and dates, never an id.
18. AC18 — A day's activity at 23:30 and 00:30 Vietnam time falls on two different days.
19. AC19 — Data older than 1 year is no longer shown or kept.
20. AC20 — The Cloudflare Web Analytics page shows referrer, country and device for the site;
    the Thống kê tab links to it.
21. AC21 — (phase 2) The owner sees zero-result search words with counts, and daily counts of
    story requests and error reports.

## Wireframes
Deployer → tab **Thống kê** (owner only, after admin token). Flow: tab opens on "Tổng quan"
(last 30 days) → owner changes range or measure → tables below update; "Nghe" section is the
existing listen-stats view, moved below.

S1 Tổng quan — success (AC8, AC9, AC10, AC11, AC14)
```
+--------------------------------------------------------------+
| Thống kê   [Tổng quan] [Nghe]       Từ [01/11] Đến [30/11] ▾ |
|              [7 ngày] [30 ngày] [90 ngày] [Tuỳ chọn]          |
+--------------------------------------------------------------+
| Lượt xem trang | Mở truyện | Tải    | Tải OK  | Tải lỗi | Xem lỗi |
|   12.340       |  3.210    | 1.050  | 998 95% |  52     |  7      |
|   ▲ 12% vs kỳ trước ...                                       |
+--------------------------------------------------------------+
| Traffic theo thời gian   ( Xem trang | Mở | Tải | Lỗi )  [Ngày|Giờ]|
|  600|        _/\_                                             |
|  300|  __/\_/    \__/\___                                     |
|    0+------------------------------- 01/11 ........ 30/11     |
+--------------------------------------------------------------+
| Phễu: Xem trang 12.340 → Mở truyện 3.210 → Tải 1.050 → OK 998 |
+--------------------------------------------------------------+
| Lỗi theo lý do            | Truyện lỗi nhiều nhất            |
| Mất mạng        31        | 1. Truyện A   tải lỗi 12  xem lỗi 3 |
| Máy chủ         12        | 2. Truyện B   tải lỗi 5            |
| Huỷ              6        | ...                               |
| Hết bộ nhớ       3        |                                   |
+--------------------------------------------------------------+
| Top truyện  (Mở | Tải)                                        |
| 1. Truyện C  540  | 2. Truyện D 410 | ...                     |
+--------------------------------------------------------------+
| Bảng theo ngày  ngày | xem | mở | tải | OK | lỗi | xem lỗi   [CSV]|
+--------------------------------------------------------------+
```
S1b Người dùng panel — success, below the tiles of S1 (AC15, AC16, AC17, AC20)
```
+--------------------------------------------------------------+
| Người dùng (ước tính)                                        |
| DAU hôm nay 420 | WAU 1.630 | MAU 4.900 | Mới 35% / Quay lại 65% |
|  Mới vs quay lại theo ngày                                    |
|  400| ▒▒ ▒▒ ▒▒ ▒▒   ▒ = mới  █ = quay lại                         |
|     | ██ ██ ██ ██                                             |
|    0+---------------- 01/11 ....... 30/11                     |
+--------------------------------------------------------------+
| Giữ chân theo tuần  (tuần đầu tiên → còn hoạt động)            |
| Tuần đầu  | Mới | Tuần 1 | Tuần 2 | Tuần 4 | Tuần 8          |
| 2026-W44  | 310 |  42%   |  30%   |  21%   |  —              |
| 2026-W45  | 280 |  40%   |  28%   |   —    |                 |
| 2026-W46  | 350 |  45%   |   —    |        |                 |
+--------------------------------------------------------------+
| Ghi chú: số ước tính — xoá dữ liệu trình duyệt = người mới,   |
| 2 trình duyệt = 2 người.  Nguồn truy cập / quốc gia / thiết bị: |
| [Mở Cloudflare Web Analytics ↗]                               |
+--------------------------------------------------------------+
```
Empty cohort cells show "—" (week not reached yet). Loading/empty/error/offline follow S2–S5.

S2 Loading (AC8): same layout, number tiles show "…", chart area grey placeholder; range
controls stay usable.

S3 Empty — no data in range (AC8): tiles show 0, chart replaced by "Chưa có số liệu trong khoảng
này. Số liệu bắt đầu từ ngày phát hành <date>."

S4 Error — Worker unreachable or token wrong (AC8): banner "Không tải được thống kê — kiểm tra
mạng hoặc mã quản trị. [Thử lại]"; last loaded numbers (if any) stay visible, greyed.

S5 Offline (deployer offline): banner "Đang ngoại tuyến"; range controls disabled; [Thử lại].

S6 Reader app (AC7): no change on any reader screen — no wireframe.

Motion intent
- M1 When the range or measure changes, the numbers and chart move from old to new values so
  the owner notices what changed, not a blank flash.
- M2 The "vs kỳ trước" arrow appears after the numbers settle so the owner reads the trend as
  a second, separate fact.
- M4 A cohort cell's shade gets lighter as the share drops, so the owner sees where users
  stop coming back without reading every number.
- M3 Hovering/tapping a chart point highlights that day and its row in the day table, so the
  owner links the spike to the exact numbers.

## Impact
- Capabilities: new `site-analytics` (events, aggregation, dashboard); `worker` (new public
  ingest endpoint + admin read endpoint, new D1 table and migration `0003`); `listen-stats`
  dashboard placement (moved under tab section "Nghe"); deployer Thống kê tab.
- Data: device-side event queue (like listenQueue); D1 per-day aggregate table keyed by
  day × event × book × reason; shared D1 write quota with read counter and listens.
- Decisions: needs a new decision extending 0009/0012 (another anonymous server-side store).
- Unchanged: all-time read counter, counts.json, card numbers, error report flow.

## Business feasibility
**feasible-if** (conditions met 2026-12-08): (a) unique users only as device-side pre-counted
flags, no identifier sent (owner chose this in P1), (b) owner accepts numbers are approximate (offline loss, PWA served from cache, ad
blockers, no counting of visitors who leave before the app loads), (c) phase 1 limited to the
Must list. Value is high for a solo owner: failed downloads/opens are today invisible.
Smallest valuable scope = phase 1. Not worth it: building own referrer/geo tracking — Cloudflare
Web Analytics gives that free (enabled in P1).

### SA technical feasibility (2026-12-08): **feasible-if**
Conditions: (1) owner verifies draft decision
[0013](../../../knowledge/decisions/0013-anonymous-site-analytics-d1.md) (option A); (2) counts
are **pre-aggregated on the device** (never one request or one D1 write per event); (3) failure
reasons are taken at the catch sites (today they are collapsed, see 4); (4) phase 1 = one table,
daily granularity; hourly only in phase 2 in its own small site-wide table.

1. **D1 quota/cost.** Device keeps a Dexie table keyed `(day, event, book, reason)` with a count
   `n` incremented in place; flush = 1 Worker request with ≤ 50 records → ≤ 50 upserts in one
   `batch` (`n = n + excluded.n`). Table `WITHOUT ROWID` with that PK, no secondary index, so one
   upsert ≈ 1 row written. A typical visit makes 2–6 distinct keys and 1–3 flushes → roughly
   5–15 rows written per visit; the 100k rows/day free tier (shared with 0009/0012) holds
   about 7–10k visits/day. Workers free tier (100k requests/day) is shared with book/cover
   delivery; flushes add ~2 per visit. Beyond that, Workers Paid ($5/mo) covers 50M rows
   written/month. Sampling: not needed and it would erase small per-book numbers. Server-side
   batching (KV/Durable Object buffer): not worth it at this volume.
2. **Spam.** Separate route, shared module with `/listens` (slug regex, day window, payload caps,
   `text/plain` no preflight). Extra caps: event and reason are enums, `n` 1–500 per record.
   Origin header can be checked when present but is forgeable. Junk slugs: hide at read time
   by joining with the catalog (no write-time R2 lookup). No IP stored; if inflation happens,
   one Cloudflare rate-limiting rule matching both ingest paths (free plan allows one rule —
   unverified whether one is already used). Use a neutral path (not `/analytics`, `/track`,
   `/collect`, `/beacon`): ad-block lists match those words and would silently drop data.
3. **Served from SW cache.** Not a problem: the app shell from the SW cache still runs the JS,
   and counting happens in the app (screen mount / route change), never in the SW or the
   Worker. Offline events wait in the queue. Limit: the Worker accepts days within ±2 days
   (0012); an offline device that comes back later loses older counts (AC6 matches). Widening
   to e.g. 7 days for this store is a one-constant change if the owner wants. Lost anyway:
   visitors who leave before JS runs, IndexedDB unavailable (fall back to memory + beacon),
   ad blockers. Bots that do not run JS are not counted (good). Multi-tab flush race → rare
   double count; avoid with `navigator.locks` around flush.
4. **Failure reasons.** Today the reason is lost: `src/cache/book-cache.ts:107` turns every
   `SourceError` (server/http/invalid) into `CacheError('network')`, and
   `src/ui/reader/ReaderPage.tsx:308` (EPUB parse failure) and `:349` (any error) show
   `'network'`. EA will add a `reason` to `CacheError` and record at the catch sites, not from
   the view state. Reliable mapping: `aborted-user` (Huỷ tải sets a flag before `abort()`) vs
   `aborted-nav` (left the screen); `offline` (`navigator.onLine` false at start — coarse,
   captive portals report true); `network` (fetch `TypeError`, incl. mid-stream cut; **CORS
   failures are indistinguishable from network by browser design**); `not-found` (404);
   `server` (5xx/429); `http` (other 4xx); `quota` (`QuotaExceededError` on store); `corrupt`
   (foliate `open` throws); `other`. App errors: `error` + `unhandledrejection` counted per day
   only (messages may hold personal data; cross-origin ones are "Script error.").
5. **Day boundary.** Recommend `Asia/Ho_Chi_Minh` computed on the device from the event time
   (`Intl.DateTimeFormat` with `timeZone`), stored with the hour for phase 2. Device-local (as
   0012) is the same for Vietnam devices but shifts readers abroad and makes hour charts mixed;
   server receive time is wrong for queued offline events. Fixed UTC+7, no DST.
6. **366-day queries.** PK starts with `day`, so a range is one index range scan. Estimate:
   ~30 site-wide rows/day + (books touched/day × ~3 events); at 50–200 books/day → 70k–230k rows
   per 366 days; ×2 with previous-period comparison (one query over `[prevFrom, to]`, split in
   the Worker). SQLite does this in tens of ms, but D1 bills **rows read** (5M/day free) →
   ~10–35 full-year dashboard loads/day on free tier. Phase 1: no roll-up; admin response cached
   5 min per range; default 30-day range is cheap. Add a nightly Cron roll-up (`site_monthly`)
   only if rows read become a problem. Storage ~20 MB/year, so "keep forever" (OQ3) is fine.
7. **Decision.** Draft [0013](../../../knowledge/decisions/0013-anonymous-site-analytics-d1.md):
   options A (recommended) – F, status draft.

**Cloudflare Web Analytics (OQ6).** Covers referrer, country, device/browser, page views and
"visits" without cookies or our code (JS beacon; the site is GitHub Pages, so manual snippet
unless the domain is proxied by Cloudflare — unverified). It cannot replace phase 1: no
per-book events, no failure reasons, nothing while offline, blocked by ad blockers, Cloudflare's
own retention/sampling. Use it only for referrer/country if the owner says yes; it is a
third-party script (beacon from `static.cloudflareinsights.com`), so it belongs in 0013.

**Owner-option implications.** OQ1: each screen change ×3–5 page-view writes vs app open only;
popup counted = one more key per book (per-book page views multiply rows). OQ2 yes → a
rotating device id breaks the "no device id" rule, needs its own decision and a distinct-count
store (or use Web Analytics "visits"). OQ3 forever: cheap; roll-up needs a Cron Trigger. OQ4
hourly: only as site-wide table (24 rows × few events/day); per-book hourly is not advised.
OQ5 deployer tab: reuses admin token and origin list; a separate page needs its own auth. OQ7
terms: free text may contain personal data and is unbounded keys → counts only advised; terms
need a new decision. OQ8 "reading minutes": a session tracker like listen stats (bigger, phase
2+). OQ9: reports live in a Google Form/Sheet (0011), not D1 — linking needs the Sheets API or
just a link to the sheet; per-book linking is not cheap.

## Phases
- **P1 (deployable)**: Must events + users flags (DAU/WAU/MAU, new/returning, weekly cohorts)
  + Worker ingest/aggregate (1-year retention, Vietnam day) + Thống kê "Tổng quan" and
  "Người dùng" (S1, S1b, S2–S5) + Cloudflare Web Analytics on. AC1–AC12, AC14–AC20.
- **P2 (deployable)**: Should items (hourly + weekday, install share, search counts and
  zero-result words, requests/reports daily counts, combined top books, CSV). AC13, AC21.
  Depends on P1. **Moved to change `add-site-analytics-p2` at archive (2026-12-08).**
- **P3 (optional)**: Later items, each only after an explicit owner yes.

## Owner answers (2026-12-08)
- OQ1 Every screen change = 1 page view.
- OQ2 Unique users in P1, device-side pre-counted flags, no identifier sent; DAU/WAU/MAU,
  new vs. returning, weekly cohort retention; approximate. Age/gender out of scope.
- OQ3 Keep daily numbers 1 year.
- OQ4 Daily in P1, hourly in P2; day boundary Asia/Ho_Chi_Minh.
- OQ5 Dashboard in the deployer Thống kê tab.
- OQ6 Yes, Cloudflare Web Analytics for referrer/country/device (P1, config only).
- OQ7 Search counts only, plus words of zero-result searches (P2).
- OQ8 "Đọc truyện" = opening a book; reading time stays P3.
- OQ9 Error reports shown as daily counts.
- Decision 0013 option A verified; the ingest path gets a neutral name (SA picks).

## Questions for SA
- D1 write quota/cost with page views (much higher volume than reads/listens): batch on
  device, rate-limit, or sample?
- Spam on a second public unauthenticated ingest endpoint; reuse `/listens` queue/transport?
- Counting page views when the PWA is served from the service-worker cache (must be client-side).
- Reliable classification of download failure reasons (offline vs. abort vs. quota) and
  reader render failures.
- Day boundary: device-local date vs. Vietnam time for hourly charts.
- Previous-period comparison and 366-day queries performance on D1.
