# site-analytics Specification

## Purpose

The app counts page views, book opens, downloads and failures with reasons, uncaught app errors and identifier-free user flags per Asia/Ho_Chi_Minh day, pre-aggregates them in Dexie `siteQueue` and sends them to the Worker `POST /tally`; D1 `site_stats` keeps them 1 year and the owner sees an overview, users and weekly retention in the deployer Thống kê tab. Cloudflare Web Analytics covers referrer, country and device. Readers see nothing (knowledge/domain/site-analytics.md, decision 0013).

## Requirements

### Requirement: Days are Vietnam calendar days
Every count SHALL be filed under the Asia/Ho_Chi_Minh (UTC+7, no DST) calendar day of the moment it happened, computed on the device by `vnDay(ms)`; ISO weeks (Monday start) and months derive from that day.

#### Scenario: site-analytics.day.boundary
- **WHEN** one page view happens at 23:30 and another at 00:30 the next day, Vietnam time
- **THEN** they are counted on two different days

#### Scenario: site-analytics.day.iso-week
- **WHEN** `isoWeek` is asked for 2026-12-28 and for 2027-01-04
- **THEN** it returns `2026-W53` and `2027-W01`

### Requirement: Page views count every screen change
The app SHALL count one `pv` with the screen as `dim` on app start, on every route change (`library`, `read`, `book`, `settings`, `request`), when a book popup is opened by a tap in the library (`book`) and when the donate dialog opens (`donate`). Closing an overlay SHALL NOT count, and a `book` route that opens the popup SHALL count once.

#### Scenario: site-analytics.pv.flow
- **WHEN** the app starts on the library, the user opens a book popup, opens the reader, goes back to the library and reloads
- **THEN** today's counts are `pv library` 3, `pv book` 1, `pv read` 1

#### Scenario: site-analytics.pv.shared-link
- **WHEN** the app starts on `#/truyen/<slug>` and the popup opens
- **THEN** exactly one `pv book` is counted

### Requirement: Book opens and open failures are counted with a reason
The reader SHALL count `open` for the book when its view becomes ready (from the device or the network), and `open.fail` with reason `offline`, `download`, `not-found`, `corrupt` or `other` where it shows its error view. The reader's views and texts SHALL stay unchanged.

#### Scenario: site-analytics.open.ok
- **WHEN** a saved book is opened in the reader
- **THEN** one `open` is counted for that book and day

#### Scenario: site-analytics.open.corrupt
- **WHEN** the stored EPUB cannot be parsed
- **THEN** one `open.fail` with reason `corrupt` is counted and the existing error view is shown

#### Scenario: site-analytics.open.offline
- **WHEN** an unsaved book is opened while offline
- **THEN** one `open.fail` with reason `offline` is counted and no download is counted

### Requirement: Downloads are counted with a failure reason
User-started downloads (`downloadCounted`) SHALL count `dl.start` before the fetch, `dl.ok` once the file is stored, and `dl.fail` with reason `offline`, `network`, `not-found`, `server`, `http`, `invalid`, `cancelled`, `quota` or `other`; the original error SHALL be rethrown unchanged. Background refresh of stale copies SHALL count nothing.

#### Scenario: site-analytics.dl.ok
- **WHEN** an unsaved book is downloaded successfully
- **THEN** `dl.start` 1 and `dl.ok` 1 are counted for that book and day

#### Scenario: site-analytics.dl.reasons
- **WHEN** a download fails by going offline mid-stream, by Huỷ tải, by HTTP 500, or by a quota error on store
- **THEN** `dl.fail` is counted with reason `offline` or `network`, `cancelled`, `server`, and `quota` respectively

#### Scenario: site-analytics.dl.refresh-silent
- **WHEN** `refreshStale` re-downloads a stale book
- **THEN** no download count is made

### Requirement: Uncaught app errors are counted
The app SHALL count `app.error` for each `window` `error` and `unhandledrejection`, at most 20 per page load, storing no message.

#### Scenario: site-analytics.app-error.cap
- **WHEN** 25 uncaught errors happen in one page load
- **THEN** `app.error` is 20 and no error text is queued

### Requirement: User flags are pre-counted on the device without an identifier
The device SHALL keep only `stats.user = { first, day, week, month }` (dates) and, on the first activity of a Vietnam day, count `user.active`; on the first activity ever `user.new`; on the first activity of an ISO week `user.week` with `dim` = ISO week of `first`; on the first activity of a month `user.month`. No identifier SHALL be generated, stored or sent. A clock earlier than `stats.user.day` SHALL count nothing.

#### Scenario: site-analytics.users.same-day
- **WHEN** the app is used three times on one day on one device
- **THEN** `user.active` for that day is 1

#### Scenario: site-analytics.users.new-then-returning
- **WHEN** a device with no `stats.user` uses the app on day 1 and again on day 2 of the same week
- **THEN** day 1 has `user.active` 1, `user.new` 1, `user.week` 1, `user.month` 1, and day 2 has only `user.active` 1

#### Scenario: site-analytics.users.cohort
- **WHEN** a device first seen in 2026-W45 is first active in 2026-W47
- **THEN** `user.week` with `dim` `2026-W45` is counted on that day

#### Scenario: site-analytics.users.cleared
- **WHEN** site data is cleared and the app is used again
- **THEN** it counts as `user.new`, and the request body contains only day, event, book, dim and n

### Requirement: Counts are queued pre-aggregated and sent anonymously
Counts SHALL be kept in Dexie `siteQueue` (v8) as one row per `(day, event, book, dim)` with `n` incremented in place, and sent to `POST <R2 base>/tally` as `text/plain` JSON, at most 50 rows per request, on start, `online`, visible, every 5 minutes while rows wait, and by beacon on `pagehide`. Retry, drop and cap rules are those of design.md (sender rules). Without an R2 base nothing is queued.

#### Scenario: site-analytics.queue.aggregate
- **WHEN** three `pv library` happen on one day while offline
- **THEN** `siteQueue` holds one row with `n` 3

#### Scenario: site-analytics.queue.subtract
- **WHEN** a row with `n` 3 is sent and one more page view of the same key happens before the 200 arrives
- **THEN** the row remains with `n` 1

#### Scenario: site-analytics.queue.keep-on-error
- **WHEN** the POST answers 503, 404 or fails on the network
- **THEN** rows are kept and the next attempt waits at least 1 minute

#### Scenario: site-analytics.queue.drop-on-400
- **WHEN** the POST answers 400 or 413
- **THEN** the sent rows are deleted

#### Scenario: site-analytics.queue.cap
- **WHEN** a count would make the queue exceed 2 000 rows
- **THEN** rows of the oldest days are dropped first

#### Scenario: site-analytics.queue.one-tab
- **WHEN** two tabs flush at the same time and the Locks API exists
- **THEN** only one request is sent

#### Scenario: site-analytics.queue.stale-drop
- **WHEN** a row's day is 3 days before Vietnam today at flush time
- **THEN** it is deleted without being sent

#### Scenario: site-analytics.flush.online
- **WHEN** the app starts online with an R2 base
- **THEN** one `POST /tally` with `Content-Type: text/plain;charset=UTF-8` carries `pv library` and `user.active`, and the sent rows leave the queue

### Requirement: Readers never see site statistics
No count, queue state or stats error SHALL appear on any reader screen, in the sync badge, in toasts, in `outbox` or `syncStatus`; a failing upload SHALL never block reading, downloading, story requests or error reports.

#### Scenario: site-analytics.no-public-ui
- **WHEN** rows are queued and `/tally` answers 503
- **THEN** reader screens and the sync badge look the same as without the feature and `outbox` is unchanged

### Requirement: The owner sees the overview in the Thống kê tab
The deployer Thống kê tab SHALL have sections "Tổng quan" and "Nghe" with a shared range (presets 7, 30, 90 days, Tuỳ chọn; default 30 days; span ≤ 366 days). Tổng quan SHALL show the tiles, compare line, daily chart with measure switch, funnel, failure tables, top books and day table of `ui.md` W2, handle states S2 to S5, and work at 375 px and 1280 px.

#### Scenario: site-analytics.dashboard.overview
- **WHEN** the tab opens with a valid token and data
- **THEN** the six tiles, success rate in %, chart, funnel, failure tables, top books and day table show the last 30 days with Vietnamese number grouping

#### Scenario: site-analytics.dashboard.compare
- **WHEN** the previous period of equal length is within retention and had 11 000 page views against 12 340 now
- **THEN** the compare line reads "▲ 12 %" against that period; when it is outside retention it reads "—"

#### Scenario: site-analytics.dashboard.failures
- **WHEN** the range has `dl.fail` with reasons offline 10, network 21, server 12, cancelled 6, quota 3
- **THEN** the failure table shows Mất mạng 31, Máy chủ 12, Huỷ 6, Hết bộ nhớ 3 and top failing books are listed

#### Scenario: site-analytics.dashboard.measure
- **WHEN** the owner presses "Tải" above the chart
- **THEN** the chart shows downloads per day and the readout names the measure

#### Scenario: site-analytics.dashboard.highlight
- **WHEN** the chart has focus and the owner presses the right arrow
- **THEN** the next day is highlighted and its day-table row is marked

#### Scenario: site-analytics.dashboard.empty
- **WHEN** the range has no rows and `firstDay` is 2026-12-10
- **THEN** tiles show 0 and "Chưa có số liệu trong khoảng này. Số liệu bắt đầu từ ngày 10/12/2026." replaces chart and tables

#### Scenario: site-analytics.dashboard.error
- **WHEN** a reload fails on the network after a successful load
- **THEN** the banner "Không tải được thống kê — kiểm tra mạng hoặc mã quản trị." with [Thử lại] is shown and the last numbers stay, greyed

#### Scenario: site-analytics.dashboard.offline
- **WHEN** the deployer goes offline
- **THEN** "Đang ngoại tuyến" is shown and range controls and section switch are disabled

#### Scenario: site-analytics.dashboard.layout
- **WHEN** Tổng quan is shown at 375 px and 1280 px
- **THEN** there is no horizontal page scroll, tiles are 2 columns then 6 in a row, and controls are at least 44 px high

#### Scenario: site-analytics.dashboard.unknown-slug
- **WHEN** a top-books row has a slug not in the deployer catalog
- **THEN** it is shown as "khác (<slug>)"

### Requirement: The owner sees approximate users and weekly retention
Tổng quan SHALL show a "Người dùng (ước tính)" panel per `ui.md` W3: DAU of the range's last day, WAU of its ISO week, MAU of its month (marked "(đang chạy)" when not ended), new vs returning share and per-day stacked bars, and a cohort table (newest first) with cohort size and retention at weeks 1, 2, 4 and 8, where retention(C, k) = Σ `user.week` with `dim` C in week C+k ÷ Σ in week C, "—" when week C+k has not ended. It SHALL show the accuracy note and a link to Cloudflare Web Analytics.

#### Scenario: site-analytics.users.tiles
- **WHEN** the range ends Sunday 29/11/2026 with `user.active` 420 that day, Σ `user.week` 1 630 in 2026-W48 and Σ `user.month` 4 900 in November
- **THEN** the tiles read 420, 1.630 and 4.900

#### Scenario: site-analytics.users.retention
- **WHEN** cohort 2026-W45 has 280 in W45 and 112 in W46 and the current week is W47
- **THEN** its row shows Mới 280, Tuần 1 40 %, Tuần 2 "—", Tuần 4 "—", Tuần 8 "—"

#### Scenario: site-analytics.users.shade
- **WHEN** cohort cells show 45 % and 8 %
- **THEN** the 45 % cell has a darker accent shade than the 8 % cell and both print their %

#### Scenario: site-analytics.users.link
- **WHEN** the panel is shown
- **THEN** the note about estimates and the link "Mở Cloudflare Web Analytics" opening in a new tab are present

### Requirement: Dashboard motion follows the motion table
Tổng quan SHALL animate only per `ui.md` M1a–M5 using the `--dur-*`/`--ease-*` tokens from `@theme`, transform/opacity/colour only, never blocking input, and with reduced motion SHALL use at most opacity.

#### Scenario: site-analytics.motion.m1
- **WHEN** the range changes after a first load
- **THEN** old values dim to 0.6 instead of disappearing and changed tile values enter with opacity and a 0.25em rise over `--dur-base`

#### Scenario: site-analytics.motion.m2
- **WHEN** new numbers have rendered
- **THEN** the compare line fades in after a `--dur-base` delay, and is hidden at once when another load starts

#### Scenario: site-analytics.motion.reduced
- **WHEN** `prefers-reduced-motion: reduce` is set and the range changes
- **THEN** no element moves; only opacity changes within `--dur-fast`

### Requirement: Cloudflare Web Analytics is enabled by configuration
The reader app build SHALL add the Cloudflare Web Analytics beacon script with the token from `VITE_CF_BEACON_TOKEN` to `index.html` only when that variable is set; the deployer build SHALL never include it; the service worker SHALL not cache it.

#### Scenario: site-analytics.cfwa.token
- **WHEN** the app is built with `VITE_CF_BEACON_TOKEN` set
- **THEN** `index.html` contains one deferred `static.cloudflareinsights.com/beacon.min.js` script with that token

#### Scenario: site-analytics.cfwa.absent
- **WHEN** the variable is empty or the deployer is built
- **THEN** no beacon script is present
