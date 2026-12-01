# library Specification

## Purpose

The library screen: cards, orders and rows built from the local catalog. Holds the read count line, the "Đọc nhiều" order and the "10 truyện hot nhất" row. Older library behaviour (grid, filters, paging) is still in unarchived changes (see knowledge/ui/library.md).

## Requirements

### Requirement: Card shows the read count
A card whose count is greater than 0 SHALL show "<N> lượt đọc" under the author line with "." as thousands separator (1234 → "1.234 lượt đọc"). A count of 0 SHALL show no line but keep the line's height reserved (equal card heights); a device that never fetched counts SHALL show no line and reserve no height.

#### Scenario: library.read-count.format
- **WHEN** a book has 1234 reads
- **THEN** its card shows "1.234 lượt đọc"

#### Scenario: library.read-count.zero
- **WHEN** a book has 0 reads
- **THEN** its card has no count line and the line height stays reserved

#### Scenario: library.read-count.never-fetched
- **WHEN** the device never fetched counts
- **THEN** no card shows a count line and no hot row is shown

#### Scenario: library.read-count.offline
- **WHEN** the device is offline with stored counts
- **THEN** cards show the stored numbers

#### Scenario: library.read-count.download
- **WHEN** a counted download completes
- **THEN** the card shows the count + 1 at once and **Tải** requests carry `r=1`

#### Scenario: library.read-count.unavailable
- **WHEN** `/counts.json` answers `503`
- **THEN** library, reading and downloading work as before

#### Scenario: library.read-count.layout.narrow
- **WHEN** the library is shown at 375 px with counts
- **THEN** the count line and hot row show without horizontal page overflow

#### Scenario: library.read-count.layout.wide
- **WHEN** the library is shown at 1280 px with counts
- **THEN** the count line and hot row show without horizontal page overflow

### Requirement: Order "Đọc nhiều"
The "Sắp xếp" radiogroup SHALL offer "Mới nhất", "A-Z" and "Đọc nhiều". "Đọc nhiều" SHALL order the main list by count descending, ties by newest, restart the list at 50 and scroll to top. Without counts it orders like "Mới nhất". It combines with search, Đã lưu, genre and author.

#### Scenario: library.sort.reads
- **WHEN** the reader picks "Đọc nhiều"
- **THEN** the main list is ordered by count desc, ties newest first, and restarts at 50

#### Scenario: library.sort.reads.no-counts
- **WHEN** counts are unknown and "Đọc nhiều" is picked
- **THEN** the order equals "Mới nhất"

#### Scenario: library.sort.reads.filters
- **WHEN** a genre filter is active with "Đọc nhiều"
- **THEN** only that genre's books show, ordered by count

#### Scenario: library.sort.reads.layout.narrow
- **WHEN** the drawer is open at 375 px
- **THEN** the three options fit on one line

#### Scenario: library.sort.reads.layout.wide
- **WHEN** the filter column shows at 1280 px
- **THEN** the three options fit on one line

### Requirement: Row "10 truyện hot nhất"
The library SHALL show a row "10 truyện hot nhất" under "Đọc tiếp" and above "Truyện mới trong ngày" with at most 10 filtered books having count > 0, highest first, outside the 50-per-page lists and excluding books shown in "Đọc tiếp". It is hidden when no filtered book has a count.

#### Scenario: library.hot.top10
- **WHEN** 12 books have counts
- **THEN** the row shows the 10 highest, #1 first, with ties newest first

#### Scenario: library.hot.position
- **WHEN** "Đọc tiếp" and recent rows exist
- **THEN** the row sits between them

#### Scenario: library.hot.filter
- **WHEN** a genre, author, Đã lưu or search filter is active
- **THEN** the row lists up to 10 filtered books by count and list totals are unchanged

#### Scenario: library.hot.exclude-continue
- **WHEN** a book is shown in "Đọc tiếp"
- **THEN** it is not in the hot row, which lists the top 10 by count of the remaining filtered books

#### Scenario: library.hot.empty
- **WHEN** no filtered book has count > 0
- **THEN** the row is not rendered

### Requirement: Hot row stays stable
The hot row items SHALL open the book sheet and carry `aria-label="Hạng {i}: {title}, {n} lượt đọc"`. Order and membership SHALL come from a rank snapshot taken on mount, filter or order change and refresh-button sync; live numbers update in place.

#### Scenario: library.hot.no-reshuffle
- **WHEN** a background count update arrives
- **THEN** numbers change in place and the row order and membership stay

#### Scenario: library.hot.loading
- **WHEN** Dexie queries are pending and stored counts have one n > 0
- **THEN** a 4-item skeleton shows under the heading

#### Scenario: library.hot.offline
- **WHEN** the device is offline with stored counts
- **THEN** the row shows from the stored counts

#### Scenario: library.hot.layout.narrow
- **WHEN** shown at 375 px
- **THEN** the row scrolls sideways with snap and the page does not overflow

#### Scenario: library.hot.layout.wide
- **WHEN** shown at 1280 px
- **THEN** the row scrolls sideways and the page does not overflow

#### Scenario: library.motion.M1
- **WHEN** the reader swipes, wheels or shift-scrolls the hot row
- **THEN** it scrolls natively with snap-x and the last item is cut at the edge; reduced motion: same

#### Scenario: library.motion.M2
- **WHEN** a background refresh or local +1 changes a count
- **THEN** the text swaps in place instantly and order and membership stay; reduced motion: same

#### Scenario: library.motion.M2.1
- **WHEN** a new view, filter, order or refresh-button sync completes
- **THEN** the row and "Đọc nhiều" grid re-render in the new order with no transition; reduced motion: same
