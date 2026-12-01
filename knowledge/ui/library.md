---
type: UI Pattern
title: Library grid
description: Cover grid with search, genre and author filters, R2 covers, download progress, badges and Đọc/Tải actions, incrementally rendered.
tags: [library, ui]
status: stable
generated: { by: claude-opus-5-5, at: 2026-11-23T04:50:00Z }
verified:
  - { by: human:owner, at: 2026-11-23T06:00:00Z }
---

# Layout

- Search field under the top bar (`type=search`, placeholder "Tìm truyện…"; matches title and author).
- Row 1: filter segment "Tất cả" / "Đã lưu" (icon + label), last-sync time, refresh.
- Row 2: genre chips (radiogroup "Thể loại": "Tất cả thể loại", Tiên hiệp, Huyền huyễn, Khoa huyễn, then others, each with a count) and the "Tác giả" select. On phones the chips scroll sideways inside their own row and the select is full width; from 768 px chips wrap and the select (14 rem) sits on their right. "Xoá bộ lọc" appears when search, genre or author is active.
- Grid only (the list layout was removed in move-books-to-r2): 2 columns at 360 px, `repeat(auto-fill, minmax(9rem, 1fr))` above, ≥ 6 columns at 1280 px.
- Card: cover (aspect 2/3) = `cover.jpg` from R2 for every book in the catalog, loaded lazily by the browser and cached by the service worker; until it loads, or when it is missing, a placeholder with the title on a colour from normTitle. Title (2 lines), author (1 line), badges, reading-progress bar + "%", and two icon-only buttons ≥ 44 px: **Đọc** (`read`) and **Tải** (`download`). Tapping the cover = Đọc.
- While an EPUB downloads (Đọc or Tải on an uncached book) the two buttons are replaced by a progress bar "Đang tải N%" (indeterminate "Đang tải…" when the size is unknown) and an icon-only **Huỷ tải** (`close`).
- Paging: the day row, the week row (sideways scroll) and the main grid load 50 at a time. Headings
  "Truyện mới trong ngày (N)", "… trong tuần (N)", "Tất cả truyện (N)" and genre / author counts are totals.
  A new search, filter or order restarts every list at 50 and scrolls to the top; returning from the
  reader keeps the loaded pages.
- Offline: cards that are not cached are dimmed, **Đọc** shows the `cloud-off` icon, disabled, aria-label "Cần mạng để đọc";
  **Tải** stays enabled only for cached books.
- Order ("Sắp xếp" radiogroup in the filter panel — drawer below `xl`, right column from `xl`):
  "Mới nhất", "A-Z", "Đọc nhiều" (`add-read-counter`). "Đọc nhiều" = [read count](/domain/read-count.md) desc, ties newest.
- Read count: cards with a count > 0 show `"<n> lượt đọc"` (`1.234`) under the author line, `text-xs tabular-nums text-ink-muted`.
  Once the device has counts, the card text block reserves that line on every card so rows stay aligned. Not a live region.
- "10 truyện hot nhất" row: under "Đọc tiếp", above "Truyện mới trong ngày"; same sideways-row item as the recent rows
  (`w-28 sm:w-32`, snap) plus a rank pill `#1`…`#10` on the cover and the count line. Up to 10 items, no paging, follows
  the active search / Đã lưu / genre / author (also shown when filters hide the other rows), hidden when no matching book has a
  count > 0. Books shown in "Đọc tiếp" are left out before the top 10 is picked (owner, 2026-12-01). Books in the row are left out of "Truyện mới trong ngày/tuần" and "Tất cả truyện" (owner, 2026-12-01), so those totals exclude them. The 50-per-page size is unchanged. Order and membership change only on a new view, filter, order or refresh tap.
- Empty states: no config → setup notice; no results → "Không tìm thấy truyện nào"; first
  sync in progress → skeleton cards.
