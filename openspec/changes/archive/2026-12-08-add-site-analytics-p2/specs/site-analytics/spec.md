## ADDED Requirements

### Requirement: Page views carry the Vietnam hour and network state
With every `pv` the app SHALL also count `pv.hour` with `dim` = the Vietnam hour `00`–`23` of the event, and `pv.offline` when `navigator.onLine` is false at that moment.

#### Scenario: site-analytics.p2.hour
- **WHEN** a page view happens at 13:05 UTC
- **THEN** `pv.hour` with dim `20` is counted on that Vietnam day next to the `pv`

#### Scenario: site-analytics.p2.hour-midnight
- **WHEN** page views happen at 16:59 and 17:00 UTC
- **THEN** they count `pv.hour` `23` on one Vietnam day and `00` on the next

#### Scenario: site-analytics.p2.offline-pv
- **WHEN** a screen is shown while the device is offline
- **THEN** `pv` and `pv.offline` are both counted

### Requirement: Active devices report install mode and app version once per day
When `user.active` is counted, the app SHALL also count `user.mode` with `dim` `standalone` or `browser` (display-mode standalone or fullscreen, or iOS `navigator.standalone`) and `user.ver` with `dim` = `APP_VERSION` when it matches `^\d{1,3}\.\d{1,3}\.\d{1,3}$`.

#### Scenario: site-analytics.p2.mode
- **WHEN** the installed app is used twice on one day
- **THEN** `user.mode` `standalone` and `user.ver` with the app version are each counted once that day

#### Scenario: site-analytics.p2.bad-version
- **WHEN** `APP_VERSION` is `dev`
- **THEN** `user.mode` is counted and `user.ver` is not

### Requirement: Book popups count per-book views
Opening a book popup, by a tap in the library or by the `book` route, SHALL count `view` for that book slug once per opening, next to the existing `pv book`.

#### Scenario: site-analytics.p2.view
- **WHEN** the popup of book `truyen-a` is opened by a tap and later by a shared link
- **THEN** `view` for `truyen-a` is 2 that day

### Requirement: Settled searches and zero results are counted
The library SHALL count `search` for each settled query (non-empty, unchanged 1 500 ms, or flushed by blur or opening a result; distinct per page load) and `search.zero` when that query matches no catalog book ignoring filters. Nothing SHALL be counted before the catalog has loaded.

#### Scenario: site-analytics.p2.search-settle
- **WHEN** the user types "tiên", waits 2 s, types "tiên nghịch" and waits 2 s
- **THEN** `search` is 2

#### Scenario: site-analytics.p2.search-dedupe
- **WHEN** the same query settles twice in one page load
- **THEN** `search` is counted once

#### Scenario: site-analytics.p2.search-zero
- **WHEN** a settled query matches no catalog book while a genre filter is on
- **THEN** `search` and `search.zero` are counted; a query that matches a book hidden only by the filter counts no `search.zero`

### Requirement: Zero-result terms pass the privacy guard
`search.zero` SHALL carry as `dim` the result of `guardTerm(raw)`: empty when the text has `@`, `://`, `www.` or a domain-like token, 3 or more digits, more than 6 words, a word over 20 characters, or fewer than 2 or more than 40 characters after normalisation (NFC, lower-case, non-letters/digits to spaces, collapsed). Kept terms keep diacritics.

#### Scenario: site-analytics.p2.guard-drop
- **WHEN** zero-result queries are "ban@mail.com", "0912 345 678", "chương 123" and "xem tai www.abc.vn"
- **THEN** each counts `search.zero` with dim `''`

#### Scenario: site-analytics.p2.guard-keep
- **WHEN** the zero-result query is "  Tiên Nghịch!! "
- **THEN** `search.zero` has dim `tiên nghịch`

#### Scenario: site-analytics.p2.guard-length
- **WHEN** the normalised query has 41 characters or 7 words
- **THEN** the dim is `''`

### Requirement: Story requests and error reports are counted per day
The app SHALL count `request` when `submitRequest` returns `saved` and `report` when `submitReport` returns `saved`; other results SHALL count nothing.

#### Scenario: site-analytics.p2.request
- **WHEN** a story request is saved, then a duplicate and a too-soon request follow
- **THEN** `request` is 1

#### Scenario: site-analytics.p2.report
- **WHEN** an error report is saved while offline
- **THEN** `report` is 1 and is sent with the other counts later

### Requirement: The owner sees time-of-day and weekday traffic
Tổng quan SHALL offer `[Ngày|Giờ]` on the traffic chart (Giờ = average page views per Vietnam hour over the range, other measures disabled) and a Thời điểm panel with average page views per weekday (T2…CN) and an hour × weekday grid, per `ui.md` W1–W2.

#### Scenario: site-analytics.p2.by-hour
- **WHEN** the owner presses "Giờ"
- **THEN** 24 bars show average page views per hour and the readout names the peak hour

#### Scenario: site-analytics.p2.by-weekday
- **WHEN** a 10-day range has two Mondays with 400 and 420 page views
- **THEN** the T2 bar shows 410

### Requirement: The owner sees device, network and version shares
Tổng quan SHALL show a Thiết bị & mạng panel per `ui.md` W3: installed share = Σ `user.mode standalone` ÷ Σ `user.mode`, offline share = Σ `pv.offline` ÷ Σ `pv`, and the top 5 app versions by share of Σ `user.ver` plus "khác"; "—" when a denominator is 0.

#### Scenario: site-analytics.p2.device
- **WHEN** the range has `user.mode` standalone 38 and browser 62, `pv` 1 000 and `pv.offline` 60
- **THEN** the panel reads 38 % and 6 %

### Requirement: The owner sees searches and zero-result terms
Tổng quan SHALL show a Tìm kiếm panel per `ui.md` W4 with total searches, zero results, zero rate and the zero-result terms (top 50, count ≥ 2 unless "Hiện cả từ chỉ có 1 lượt" is ticked), rendered as text only.

#### Scenario: site-analytics.p2.terms
- **WHEN** terms are `tiên nghịch` 41 and `abc` 1
- **THEN** only `tiên nghịch` is listed until the box is ticked

#### Scenario: site-analytics.p2.terms-text
- **WHEN** a term contains `<b>`-like letters after the guard
- **THEN** it is shown as plain text

### Requirement: The owner sees a combined top-books table
Tổng quan SHALL replace the top-10 opens/downloads table with one sortable table of books with any count in the range — views, opens, downloads (`dl.ok`), listen sessions and failures (`dl.fail` + `open.fail`) — 20 rows then "Xem thêm", default sort by opens, order changing only on a header click (`ui.md` W5).

#### Scenario: site-analytics.p2.books
- **WHEN** a book has only listen sessions in the range
- **THEN** it appears with 0 views, opens, downloads and failures and its sessions under Nghe

#### Scenario: site-analytics.p2.books-sort
- **WHEN** the owner clicks "Lỗi" twice
- **THEN** rows are sorted by failures descending, then ascending, and `aria-sort` follows

### Requirement: The owner can export the range as CSV
The day table and the books table SHALL each have a "Tải CSV" button that downloads, without a server call, an RFC 4180 CSV with a UTF-8 BOM, CRLF lines and Vietnamese headers, named `thong-ke-ngay_<from>_<to>.csv` / `thong-ke-truyen_<from>_<to>.csv`; cells starting with `=`, `+`, `-` or `@` SHALL be prefixed with `'`.

#### Scenario: site-analytics.p2.csv-day
- **WHEN** the owner downloads the day CSV for 01/11–30/11/2026
- **THEN** the file starts with the BOM and the header row and has 30 data rows including requests and reports

#### Scenario: site-analytics.p2.csv-escape
- **WHEN** a title contains a comma, a quote or starts with `=`
- **THEN** it is quoted, the quote doubled, and `=` prefixed with `'`

### Requirement: Phase-2 dashboard motion follows the motion table
The P2 panels SHALL animate only per `ui.md` M6–M10 with `--dur-*`/`--ease-*` tokens; sorting SHALL NOT animate row movement; reduced motion SHALL use at most opacity.

#### Scenario: site-analytics.p2.motion-switch
- **WHEN** the owner switches Ngày to Giờ
- **THEN** the old chart fades out within `--dur-fast` while the new one fades in over `--dur-base`

#### Scenario: site-analytics.p2.motion-sort
- **WHEN** the owner sorts the books table
- **THEN** rows appear in the new order at once with no movement
