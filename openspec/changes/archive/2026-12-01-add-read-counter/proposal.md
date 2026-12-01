# Add a per-book read counter ("lượt đọc"), a "Truyện đọc nhiều" order and a "10 truyện hot nhất" row

## Why
Readers have no signal of what other readers like: the library only orders by newest or A-Z.
The owner (request 2026-12-01) wants a public read counter per book, stored in Cloudflare,
counted from EPUB downloads (not metadata/catalog loads), shown on every card, usable to
order the library, and a "10 truyện hot nhất" row near the top. Evidence: owner request only;
no usage data exists today (that is the gap). Vocabulary: [Book](/knowledge/domain/book.md),
[R2 source](/knowledge/domain/r2-source.md). Decision 0001 forbids a server database; the SA
must narrow it in a new decision (next: 0009) before any work starts.

## What Changes
- **Counting**: every completed EPUB download through the Worker (first **Đọc** on a device
  or **Tải**) adds 1 to that book's counter, stored in a Cloudflare database. Repeats by the
  same device count; no per-device/IP limit; counts are best-effort (bot inflation accepted).
  Catalog, metadata and cover loads never count. Cancelled (**Huỷ tải**) or failed downloads
  never count. Known limitation: a re-download served from the browser cache never reaches
  the Worker and is not counted.
- **Card**: under the author line, "<N> lượt đọc" (Vietnamese thousands separator, e.g.
  "1.234 lượt đọc"); hidden when the count is 0. After a completed download the device shows
  +1 at once; the real number replaces it on the next refresh.
- **Order "Đọc nhiều"**: a third order next to Mới nhất / A-Z ; highest count first,
  ties by newest. Combines with search, Đã lưu, genre, author like the other orders.
- **Row "10 truyện hot nhất"**: horizontal row of the 10 highest all-time-count books within
  the active search / Đã lưu / genre / author filters, placed under
  "Đọc tiếp" and above "Truyện mới trong ngày". Not part of, and not deducted from, the
  50-per-page lists; a book may appear both here and in the lists. Hidden when no book in the
  filtered set has a count > 0 (and no "no results" message of its own).
- **Offline**: the last known counts are kept on the device and shown; the row and the order
  still work on those values.
- **Chore**: `public/robots.txt` allowing all crawlers (owner-approved).

## Out of scope
- Unique-reader counting, per-user history, accounts, anti-fraud beyond what SA deems minimal.
- Counts per chapter, reading time, ratings, "hot this week" windows.
- Showing counts in the reader or in the deployer app.
- Back-filling counts for downloads that happened before release (all start at 0).

## Acceptance criteria
1. AC1 — Online, tapping **Tải** on a book never downloaded on this device and letting it
   finish raises that book's "lượt đọc" by 1 (visible after the next library refresh).
2. AC2 — Online, the first **Đọc** of an uncached book raises its count by 1; reopening the
   same, now cached-in-app, book does not raise it. A download repeated after the book was
   removed from the device counts again.
3. AC3 — Opening the app, refreshing the library, scrolling, or loading covers never changes any count.
4. AC4 — Cancelling a download with **Huỷ tải**, or a download that fails, does not raise the count.
5. AC5 — Every card with a count > 0 shows "<N> lượt đọc" under the author line ("." as
   thousands separator); a card with 0 shows no line. Right after a completed download this
   device shows the count +1 until the next refresh.
6. AC6 — Choosing "Đọc nhiều" orders the main list by count, highest first (ties: newest first),
   restarts at 50 and scrolls to top, like the other orders; it combines with search/filters.
7. AC7 — The "10 truyện hot nhất" row shows at most 10 books, highest count first, sits under
   "Đọc tiếp" and above "Truyện mới trong ngày"; heading and list totals of the other sections
   are unchanged by it.
8. AC8 — With search / Đã lưu / genre / author active, the hot row shows the top 10 (by
   all-time count) of the filtered books only; changing a filter updates the row and does
   not change how many items the 50-per-page lists load.
9. AC9 — When no book in the filtered set has a count > 0, the hot row is not shown.
10. AC10 — Offline, cards, the hot row and the "Đọc nhiều" order use the last counts the device
    saw; a device that never saw counts shows no "lượt đọc" line and no hot row.
11. AC11 — If the counter service is unavailable, reading and downloading still work exactly
    as today; only counts are missing or stale.
12. AC12 — https://ebook.fiddle.vn/robots.txt is served and allows all crawlers.
13. AC13 — Narrow (375 px) and wide (1280 px) layouts both show the count line and hot row
    without overflowing the card or the row.

## Wireframes
Flow: Library (row Đọc tiếp → row Hot → day → week → Tất cả) → tap card → Reader (download
counts here) → back → Library (count refreshes on next sync).

W1 — Library, online, with counts (AC5, AC7, AC9, AC13)
```
+-----------------------------------+
| Tủ truyện               [⟳]      |
| [ Tìm truyện…                  ] |
| (Tất cả)(Đã lưu)  Sắp xếp:[Mới nhất v] |
| [Tiên hiệp][Huyền huyễn]… [Tác giả v] |
| Đọc tiếp                          |
| [cov][cov][cov] →                 |
| 10 truyện hot nhất                |
| [#1 ][#2 ][#3 ][#4 ] →  (sideways)|
| Truyện mới trong ngày (N)         |
| ...                               |
| Tất cả truyện (N)                 |
| +-------+ +-------+               |
| | cover | | cover |               |
| | Title | | Title |               |
| | Author| | Author|               |
| |1.234 lượt đọc|  |               |
| | [Đọc][Tải]    |                 |
+-----------------------------------+
```
Hot card = normal card plus a rank marker "#1".."#10".

W2 — Order picker (AC6): options "Mới nhất", "A-Z", "Đọc nhiều". Same control as today.

W3 — Offline, counts known (AC10): same as W1, cards dimmed as today, counts shown as last seen.
W4 — Offline/first run, counts never fetched (AC10, AC11): no "lượt đọc" line, no hot row.
W7 — Filter active, e.g. genre Tiên hiệp (AC8): heading "10 truyện hot nhất" + only Tiên hiệp books;
fewer than 10 if fewer have counts; row gone if none.
W5 — Loading (first sync): hot row shows skeleton cards like the grid; hidden if empty after load (AC9).
W6 — Download progress on a card (AC1, AC2, AC4): unchanged "Đang tải N%" + [Huỷ tải];
after success the card shows count +1 at once (AC5).

Motion intent:
- M1 — The hot row scrolls sideways like the week row, so the reader sees there are more hot books.
- M2 — When a new refresh changes counts, numbers change in place without reshuffling the
  row under the reader's finger; the reader must not lose their place.

## Impact
- Capabilities: worker (MODIFIED: count downloads, serve counts), catalog (MODIFIED: counts
  attached to books), library (MODIFIED: count line, order, hot row), app-shell (robots.txt).
- Data: new server-side counter store (Cloudflare; needs decision 0009 narrowing 0001);
  local cached counts on device (Dexie, new version if stored there).

## Business feasibility
**feasible-if** — high value for discovery, small scope. Conditions: (1) decision 0009 accepts
a public, anonymous, aggregate-only server counter (no user data, so 0001's privacy intent holds);
(2) counts are best-effort and never block reading (AC11). Owner answered all business
questions on 2026-12-01.

SA (technical, feasible-if): a D1 table on the existing Worker; +1 inside the Worker when a
full 200 GET of `books/<id>/*.epub` finishes streaming (HEAD/304/206/404, catalog, metadata,
cover never count; cancelled never counts); counts served by a separate `GET /counts.json`
cached ~5 min; Origin check as best-effort; counts kept locally in settings (no Dexie v6).
Known limitation: browser-cache re-downloads are not counted.

## Phases
- P1 — Worker counts downloads and serves counts; robots.txt. Deployable: counts start accruing.
- P2 — App shows "lượt đọc" on cards + offline cache (AC5, AC10, AC11).
- P3 — "Đọc nhiều" order + "10 truyện hot nhất" row (AC6–AC9). Depends on P1, P2.

## Owner answers (2026-12-01)
- Q-O1: sort "Đọc nhiều" next to Mới nhất / A-Z.
- Q-O2/Q-O7: every completed download counts; no per-IP/device limit; bot inflation accepted.
- Q-O3/Q-O4: hot row = all-time totals within the active filters.
- Q-O5/Q-O6: hide when 0; +1 on the device right after a completed download.
