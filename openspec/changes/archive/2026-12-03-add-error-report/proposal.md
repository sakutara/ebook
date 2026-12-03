# Add "Báo lỗi": report an error in a book to a Google Form

## Why
Owner request (2026-12-03, verbatim): "Thêm tính năng mới cho truyện là nút báo lỗi. Xuất hiện trong
popup truyện hoặc trong trang đọc truyện. Khi nhấn vào sẽ có thể gửi báo lỗi lên Google form. Form
hiện ra dạng popup. Thông tin truyện và chương tự điền, có thể thay đổi dạng quick search and select.
Select theo thông tin có sẵn của danh sách truyện và chương. Nếu nhấn trong giao diện popup của truyện
thì phải điền thông tin chương. Xác nhận để gửi vào form …" (form `1FAIpQLSeHl41N1wHJFT5kRHN0d7Y95hAtE23fS_bmlRSdKT8-ZKHKQQ`).

Owner change at the plan gate (2026-12-03, verbatim): "Thêm 1 mục ngoài danh sách chương là "File hỏng", dùng nó
làm mặc định cho trường hợp báo lỗi từ popup. Sau đó duyệt kế hoạch và triển khai".

## What Changes
- **Entry points**: an icon button "Báo lỗi" in the book popup and in the reader's top bar. Both open
  the same popup form.
- **Prefill**: from the book popup, the book is filled and the chapter is "File hỏng". From the
  reader, the book and the chapter on screen are filled. Both can be changed.
- **Quick search and select**: "Tên truyện" and "Chương" are search boxes over the books and chapters
  the app knows; only a listed item can be chosen (typed chapter only when the book has no list).
- **"File hỏng"**: one extra choice in "Chương", pinned above the chapters and always available, for a broken
  file. Changing the book goes back to "File hỏng" (from the popup) or clears the chapter (from the reader).
- **Nội dung báo lỗi**: optional free text (the form does not require it).
- **Send**: "Xác nhận gửi" sends the three fields to the owner's Google Form.
- **Offline**: the form works offline; the report is kept on the device and sent when the network is
  back. Google gives no readable answer, so "Đã gửi" means "the request left the device".

## Out of scope
A list of sent reports, editing or withdrawing a report, attachments or screenshots, selected text,
reporter contact details, fetching chapter names of books that are not on the device, a new Worker route.

## Acceptance criteria
1. AC1 — Book popup → "Báo lỗi" opens the form with that book filled and the chapter
   "File hỏng"; it can be sent as is, and the form receives exactly "File hỏng" as the chapter.
2. AC2 — Reader → "Báo lỗi" opens the form with the open book and the chapter on screen filled.
   If the page belongs to no chapter (before the first one) the chapter is empty. A chapter is required:
   sending without one is refused with a message at that field and nothing is stored or sent.
3. AC3 — Typing in "Tên truyện" / "Chương" filters without accents or case; text that is not a listed
   item is never sent. Choosing another book loads that book's chapters and sets "Chương" to "File hỏng" (popup) or empty (reader).
4. AC4 — Chapters are the book's own table of contents when the book is open or saved on the device,
   otherwise "Chương 1…N" from the catalog's chapter count. When neither exists the reader types it.
   "File hỏng" is pinned first and selectable in every case, also while chapters load or cannot be read.
5. AC5 — "Nội dung báo lỗi" may be empty.
6. AC6 — Online, "Xác nhận gửi" makes one POST to the configured form with book, chapter and content,
   closes the form and says so. Offline or on a network error the report waits and is sent later, once.
7. AC7 — Esc, Back and "Đóng" close only the topmost thing (option list, then form), leaving the book
   popup or the reader as it was; while the form is open no key or tap turns a page.
8. AC8 — With no form configured, neither button is shown.

## Wireframes

### W1 Nút Báo lỗi trong popup truyện (AC1, AC8)
```
┌──────────────────────────┐
│ [bìa]  Tên truyện     [×]│
│        Tác giả        [⚑]│  [⚑] = Báo lỗi
│        Đã lưu…           │
│ [ Đọc truyện           ] │
└──────────────────────────┘
```
### W2 Nút Báo lỗi trong trang đọc (AC2, AC8)
```
│ ‹  Tên truyện   ☰ 🎧 ⚑ Aa │  thanh trên khi hiện menu
```
### W3 Popup Báo lỗi (AC1–AC7)
```
┌──────────────────────────┐
│ Báo lỗi truyện        [×]│
│ Tên truyện               │
│ [Phàm Nhân Tu Tiên    ⌕] │
│ Chương                   │
│ [File hỏng            ⌕] │  mặc định từ popup; bắt buộc
│   File hỏng              │  luôn ở đầu danh sách
│   Chương 12: …           │  danh sách khi gõ / chạm
│   Chương 112: …          │
│ Nội dung báo lỗi (tùy chọn)
│ [                      ] │
│        [➤ Xác nhận gửi]  │
└──────────────────────────┘
```
States: W3a đang đọc mục lục · W3b không có kết quả · W3c thiếu truyện/chương · W3d offline (lưu, gửi sau) ·
W3e truyện không có danh sách chương (nhập tay, hoặc File hỏng) · W3f gửi quá nhanh (đợi N giây).
Flow: W1/W2 → W3 → gửi hoặc đóng → về lại W1/W2.
Motion intent: none requested.
