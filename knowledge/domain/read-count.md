---
type: Domain Concept
title: Read count ("lượt đọc")
description: Per-book total of completed reader-started EPUB downloads, counted by the Worker in D1, cached on the device, shown on cards and used by the "Đọc nhiều" order and the "10 truyện hot nhất" row.
tags: [counter, worker, library]
status: stable
generated: { by: claude-opus-5-5, at: 2026-12-01T10:00:00+07:00 }
---

# Meaning

`reads(book)` = number of completed EPUB downloads of that book that a reader started, all
time, all devices. It is not unique readers. Rules: [0009](/decisions/0009-anonymous-read-counter-d1.md).

| event | counts? |
|---|---|
| Đọc on a book not on the device; Tải that fetches; reader opened by link on an uncached book | yes (+1 when the download finishes) |
| Đọc/Tải of a book already saved and current (served from IndexedDB) | no (no network) |
| Đọc of a stale saved book that downloads the new version | yes |
| Background refresh of stale saved books after a catalog sync | no (no `r=1`) |
| Huỷ tải, failed or cut-off download | no |
| catalog.json, metadata, cover, counts.json, HEAD, Range | no |
| Deployer reading an EPUB | no (no `r=1`) |

# On the device

- Last counts from `GET /counts.json` are kept in `settings` key `readCounts`
  ([readCounts](/data/read-counts.md)); no Dexie version change.
- After a reader-started download finishes, the device shows the count + 1 at once (a local
  bump). The bump holds until the server total reaches it, at most 10 minutes, so the number
  never drops back while `counts.json` is still edge-cached.
- A device that never received counts shows no count line and no hot row.
- Counts refresh after every successful catalog sync; a failure is silent and never marks the
  catalog sync as failed.

# Display

- Card line: `"<n> lượt đọc"`, `n` with `.` as the thousands separator (`1.234`); hidden when n = 0.
- "Đọc nhiều" order: n desc, then newest (`modifiedTime` desc), then title, then id.
- "10 truyện hot nhất": the 10 books with the highest n > 0 among the books that match the
  active search / Đã lưu / genre / author, leaving out books shown in "Đọc tiếp"; same tie-break.
- Order and hot-row membership follow a **rank snapshot** taken on library mount, on a new
  search/filter/order, after the refresh button, and when the first counts arrive. Background
  count updates change numbers in place only, so nothing reshuffles under the reader's finger.
