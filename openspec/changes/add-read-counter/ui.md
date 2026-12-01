# UI — add-read-counter

BR wireframes: `proposal.md` → `## Wireframes`. Rules: `~/.claude/skills/orchestra/references/wireframes-motion.md`.
Style/palette/type: `knowledge/ui/` (Paper & Ink tokens in `src/styles/app.css`) · motion tokens: `knowledge/ui/motion.md`.
No new icons, colours or type styles. Follows the real library UI: sort is the "Sắp xếp"
radiogroup inside `FilterPanel` (drawer below `xl`, sticky right column from `xl`), lists page
50 at a time via `useIncrementalList`, recent rows are the sideways-row pattern.

## Screens

### W1 Library, online, with counts (AC5, AC7, AC9, AC13)
Components: `LibraryPage` (existing) · `HotRow` (new, `src/ui/library/HotRow.tsx`) · `BookCard` (existing, + count line) · `CoverImage` (existing)
Narrow (375):
```
+-------------------------------------+
| [ Tìm truyện…            ][⟳][≡•]  |   ≡ = "Mở bộ lọc" (sort lives in the drawer)
| Cập nhật lúc 09:12                  |
| Đọc tiếp (3)                        |
| [cov][cov][cov|→                    |
| 10 truyện hot nhất                  |   h2, text-fluid-lg semibold, no "(N)"
| [#1 ][#2 ][#3 |→   (snap-x row)     |   item = w-28: cover + rank pill top-start
|  Title Title Title                  |   line-clamp-2 text-fluid-sm medium
|  1.234 lượt đọc                     |   text-xs tabular-nums text-ink-muted
| Truyện mới trong ngày (N)           |
| [cov][cov][cov|→                    |
| Truyện mới trong tuần (N)           |
| Tất cả truyện (N)                   |
| +-------------+ +-------------+     |
| | cover       | | cover       |     |
| | Title (2 l.)| | Title       |     |
| | Author      | | Author      |     |
| | 1.234 lượt đọc| | (reserved)  |   |   0 → empty reserved line
| +-------------+ +-------------+     |
+-------------------------------------+
```
Wide (1280):
```
+------------------------------------------------------------+-----------------+
| [ Tìm truyện…                                    ][⟳]      | Bộ lọc column   |
| Đọc tiếp (3)  [cov][cov][cov][cov] …                       | (Tất cả|Đã lưu) |
| 10 truyện hot nhất                                         | Sắp xếp         |
| [#1][#2][#3][#4][#5][#6][#7][#8] → (w-32 items, scrolls)   | (Mới nhất|A-Z|  |
| Truyện mới trong ngày (N) …                                |  Đọc nhiều)     |
| Tất cả truyện (N)                                          | Tác giả …       |
| [card][card][card][card][card][card]  (auto-fill 9rem)     | Thể loại …      |
+------------------------------------------------------------+-----------------+
```
Tokens: row `-mx-gutter flex snap-x gap-3 overflow-x-auto px-gutter pb-1 [scrollbar-width:thin]` (same as recent rows);
item `w-28 shrink-0 snap-start sm:w-32`; rank pill `absolute start-1.5 top-1.5 rounded-full bg-accent px-2 py-0.5 text-[0.7rem] font-semibold tabular-nums text-on-accent shadow-cover`;
count line `text-xs tabular-nums text-ink-muted truncate`; card text block min-height grows from
`calc(2lh+1.375rem)` to `calc(2lh+2.5rem)` (+ 1rem line + 0.125rem gap) only when the device has counts. Colour roles: accent, on-accent, ink-muted.
Focus order: search → refresh → filters button (narrow) → Đọc tiếp items → hot items #1…#n → day row → week row → grid → (wide) filter column.
Accessible names: section `aria-labelledby="hot-heading"`; item button `aria-label="Hạng {i}: {title}, {n} lượt đọc"`, opens the book sheet like the recent rows (`data-book-id` set); rank pill and count text `aria-hidden` inside the labelled button. Card count line is plain text (no live region, no `role=status`).
States: W1a empty (no filtered book with n > 0) → section not rendered, no message · W1b loading → see W5 · W1c offline → W3 · W1d error (`counts.json` fails) → last counts, nothing shown about the error.

### W2 Order picker (AC6)
Components: `FilterPanel` (existing) — `SORTS` gets `{ value: 'reads', label: 'Đọc nhiều' }` as the third radio.
Narrow (375, drawer `min(20rem,88vw)`):
```
| Sắp xếp                         |
| ( Mới nhất | A-Z | Đọc nhiều )  |   segmented, one line, flex-1 each
```
Wide (1280, column 17rem): same control.
Tokens: radio buttons switch `px-3` → `px-2` and add `whitespace-nowrap` so three fit in 17 rem; nothing else changes.
Focus order: unchanged (arrow keys move within the radiogroup as today). Accessible names: radiogroup "Sắp xếp", radios by label.
States: choosing "Đọc nhiều" resets lists to 50 and scrolls to top (existing `listKey` behaviour). Without counts it orders newest first.

### W3 Offline, counts known (AC10)
Same as W1; uncached cards dimmed as today; numbers and hot row from the stored `readCounts`.

### W4 Offline / first run, counts never fetched (AC10, AC11)
Same as today's library: no count lines (no reserved height), no hot row; "Đọc nhiều" behaves as "Mới nhất".

### W5 Loading (AC9)
While the Dexie queries are not delivered (`!loaded`) and the device already has `readCounts`
with at least one n > 0: a hot-row skeleton of 4 items (`aspect-[2/3] animate-pulse rounded-md bg-surface-2 motion-reduce:animate-none`, `aria-hidden`) under the heading. After load: row or nothing.

### W6 Download progress (AC1, AC2, AC4, AC5)
`BookCard` overlay unchanged ("Đang tải N%", Huỷ tải). On success the card (and hot item, if
listed) shows n + 1 in place; on cancel/failure nothing changes.

### W7 Filter active (AC8)
Same as W1 minus Đọc tiếp and recent rows (hidden by filters as today): the hot row is the first
section, listing up to 10 of the filtered books by count; fewer if fewer have counts; absent if none.
Headings and totals of other sections and "N truyện phù hợp" are unchanged by the row.

## Motion

| id | trigger | element | property: from → to | duration | easing | delay / stagger | interrupt | reduced motion | intent |
|---|---|---|---|---|---|---|---|---|---|
| M1 | swipe / wheel / shift-scroll on the hot row | `HotRow` `<ul>` | native `scroll-left`, `snap-x` + `snap-start` per item; last visible item cut at the edge as the cue | native (no token) | native | — | native (finger wins) | same (native scroll is not animation) | BR M1, AC7 |
| M2 | background count refresh or local +1 | count text on cards and hot items | text swaps in place; order and membership held by the rank snapshot | none (instant) | — | — | n/a | same | BR M2, AC5 |
| M2.1 | new view / filter / order / refresh-button sync done | hot row and "Đọc nhiều" grid | re-render in the new order, no transition (as lists do today on a filter change) | none | — | — | n/a | same | BR M2, AC6 |

New motion tokens in this change: — (`knowledge/ui/motion.md` created; no animation added, so `app.css` gets no tokens in this change).
