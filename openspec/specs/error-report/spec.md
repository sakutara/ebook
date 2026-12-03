# error-report Specification

## Purpose

Readers report an error in a chapter of a book (or a broken file) from the book popup or the reader; the report goes to the owner's Google Form through the outbox (knowledge/domain/error-report.md, decision 0011).

## Requirements

### Requirement: Report button in the book popup and the reader
The app SHALL show an icon button "Báo lỗi" in the book popup and in the reader's top bar when the report form is configured, and SHALL show neither when it is not.

#### Scenario: error-report.entry.popup
- **WHEN** the reader opens a book popup in the library
- **THEN** a "Báo lỗi" button is in the popup header, also while offline

#### Scenario: error-report.entry.reader
- **WHEN** a book is open in the reader and the top bar is shown
- **THEN** a "Báo lỗi" button sits between listen and typography; it is absent while the book is loading or failed

#### Scenario: error-report.entry.unconfigured
- **WHEN** the form id or an entry id for book or chapter is not configured
- **THEN** neither button is rendered and no report can be created

#### Scenario: error-report.entry.layout.narrow
- **WHEN** the viewport is 375 px wide
- **THEN** the reader top bar with five buttons does not overflow horizontally, every button is at least 44 px and the title is truncated

#### Scenario: error-report.entry.layout.wide
- **WHEN** the viewport is 1280 px wide
- **THEN** both buttons are shown in the popup header and the reader top bar without overlap

#### Scenario: error-report.icon.name
- **WHEN** the icon set is listed
- **THEN** `report` is in the icon names and has a matching SVG file

### Requirement: Book and chapter are prefilled and changeable
The form SHALL open with the book (and, from the reader, the chapter on screen) filled, and the reader SHALL be able to change both.

#### Scenario: error-report.prefill.popup
- **WHEN** the form is opened from a book popup
- **THEN** the book is filled and the chapter is "File hỏng", so the report can be sent as is

#### Scenario: error-report.prefill.reader
- **WHEN** the form is opened from the reader
- **THEN** the open book and the chapter on screen are filled

#### Scenario: error-report.prefill.reader.nochapter
- **WHEN** the form is opened from a page that belongs to no chapter
- **THEN** the chapter starts empty and required, and "File hỏng" is still listed

#### Scenario: error-report.prefill.snapshot
- **WHEN** the page or audio position changes while the form is open
- **THEN** the filled book and chapter do not change

### Requirement: Quick search and select
"Tên truyện" and "Chương" SHALL be search boxes over known items, and only a listed item SHALL be sendable.

#### Scenario: error-report.select.search
- **WHEN** the reader types in a box
- **THEN** the list filters ignoring accents and case

#### Scenario: error-report.select.rank
- **WHEN** the query is "12" over chapters "Chương 112" and "Chương 12"
- **THEN** "Chương 12" is listed before "Chương 112"

#### Scenario: error-report.select.listed-only
- **WHEN** the typed text is not a listed item and the reader leaves the box
- **THEN** the previously selected label (or empty) is restored and the text is never sent, except in the free-text case of error-report.chapters.manual

#### Scenario: error-report.select.book-change
- **WHEN** another book is chosen
- **THEN** the chapter query and error are cleared and that book's chapters load; the chapter becomes "File hỏng" when opened from the popup and empty when opened from the reader; choosing the same book changes nothing

#### Scenario: error-report.select.books-scope
- **WHEN** the book list is built
- **THEN** it holds books in the drive or saved on the device, sorted by normalised title, without reading file blobs

#### Scenario: error-report.select.duplicate-titles
- **WHEN** two listed books share a normalised title
- **THEN** the sent value is "<title> — <author>" for both

#### Scenario: error-report.select.nested-toc
- **WHEN** the table of contents is nested or has repeated or blank labels
- **THEN** it is flattened depth-first, nested labels read "Parent › Child", blank labels are skipped and equal labels stay distinct options

#### Scenario: error-report.select.keyboard
- **WHEN** the reader uses the arrows, Enter, Tab and Esc in a box
- **THEN** the list opens on click, typing or the down arrow, arrows move, Enter picks without submitting, Tab closes and Esc closes only the list

#### Scenario: error-report.select.large-list
- **WHEN** a book has 4221 chapters
- **THEN** at most 100 options are rendered and the box shows how many remain

### Requirement: Chapter source
The chapters offered SHALL come from data already on the device and SHALL NOT cause a book download.

#### Scenario: error-report.chapters.open-book
- **WHEN** the book is open in the reader
- **THEN** the reader's own table of contents is used with no second parse

#### Scenario: error-report.chapters.saved
- **WHEN** the book is saved on the device but not open
- **THEN** its table of contents is read from the stored file and the zip reader is closed; a corrupt or empty one falls back to the count

#### Scenario: error-report.chapters.count
- **WHEN** the book is not saved and the catalog has a chapter count N
- **THEN** the options are positions 1 to N, labelled by one isolated labelling function, and a hint says to choose by chapter order

#### Scenario: error-report.chapters.manual
- **WHEN** neither a table of contents nor a count exists
- **THEN** the chapter box allows free text ("Nhập chương", at most 300 characters, trimmed text kept on blur) next to the listed "File hỏng"; the list shows only "File hỏng", hidden when the text does not match and with no "Không tìm thấy"; typing text equal to "File hỏng" ignoring accents and case selects that option

#### Scenario: error-report.chapters.no-download
- **WHEN** chapters are loaded for any book
- **THEN** no network request for the book file is made and its last-opened time is not changed

#### Scenario: error-report.chapters.loading
- **WHEN** a table of contents is being read
- **THEN** the chapter box stays enabled and lists only "File hỏng" with the hint "Đang đọc mục lục…"; when the chapters arrive they are appended without changing the selection or the typed query; free text is not accepted meanwhile

#### Scenario: error-report.chapters.corrupt
- **WHEN** a saved book's file is corrupt, unreadable or has no table of contents
- **THEN** reading it never fails the form: the empty result falls back to the count, then to free text, and "File hỏng" stays available

#### Scenario: error-report.chapters.race
- **WHEN** the book changes while an earlier book's chapters are still loading
- **THEN** the late result is dropped

### Requirement: Sending a report
"Xác nhận gửi" SHALL store the report as one outbox operation and post it once to the configured form, online or later.

#### Scenario: error-report.broken.send
- **WHEN** "File hỏng" is the chapter and the reader confirms
- **THEN** the chapter entry of the POST is exactly "File hỏng" and the report is accepted without any other chapter

#### Scenario: error-report.broken.pinned
- **WHEN** the chapter list is shown, searched or has 4221 items or none
- **THEN** "File hỏng" is the first option outside the 100-option window, and it is listed also for a book without chapters or with a corrupt file; it is hidden only when the query does not match it

#### Scenario: error-report.broken.reader-keeps
- **WHEN** the form is opened from the reader on a page inside a chapter
- **THEN** that chapter is selected, not "File hỏng", and "File hỏng" can still be chosen

#### Scenario: error-report.send.online
- **WHEN** the reader confirms online with book, chapter and content
- **THEN** exactly one POST (no-cors, urlencoded) with the three configured entries is made, the form closes and the toast says "Đã gửi báo lỗi"

#### Scenario: error-report.send.empty-content
- **WHEN** the content is empty
- **THEN** it is accepted and the content entry is omitted from the POST

#### Scenario: error-report.send.clean
- **WHEN** the text has control or format characters, extra spaces or is too long
- **THEN** it is NFC-normalised, cleaned and trimmed, book and chapter are single-line up to 300 characters and content up to 2000 with newlines kept

#### Scenario: error-report.send.missing
- **WHEN** the book or chapter is missing
- **THEN** the message "Chọn truyện" or "Chọn chương" (reader without a chapter, or free-text box emptied) appears at that field, focus goes to the first one and nothing is stored

#### Scenario: error-report.send.throttle
- **WHEN** a second report is sent within 10 seconds on this device
- **THEN** it is refused with "Vui lòng đợi N giây rồi gửi tiếp" and the form keeps its text; a last-sent time in the future does not throttle

#### Scenario: error-report.send.honeypot
- **WHEN** the hidden field is filled
- **THEN** success is shown and nothing is stored or posted

#### Scenario: error-report.send.busy
- **WHEN** the button is tapped twice quickly
- **THEN** only one report is stored

#### Scenario: error-report.send.write-failure
- **WHEN** the local write fails
- **THEN** the form stays open with its text and shows "Không lưu được báo lỗi, thử lại"

#### Scenario: error-report.send.offline
- **WHEN** the reader confirms while offline
- **THEN** the report is kept as an outbox operation, the form closes, the toast says "Đã lưu báo lỗi, sẽ gửi khi có mạng", and the form shows the offline hint before sending

#### Scenario: error-report.send.resync
- **WHEN** the network returns after an offline report, including after a reload
- **THEN** the report is posted exactly once and the operation is removed

#### Scenario: error-report.send.failure-keeps
- **WHEN** the POST fails with a network error
- **THEN** the operation stays queued, the toast says "Chưa gửi được, sẽ tự gửi lại", and a later flush sends it

#### Scenario: error-report.send.reuse
- **WHEN** a story request is sent
- **THEN** it behaves and posts exactly as before the shared POST helper was extracted

### Requirement: Layered closing
Esc, Back and "Đóng" SHALL close only the topmost layer, and the host behind SHALL be unchanged.

#### Scenario: error-report.layers.esc
- **WHEN** Esc is pressed with an option list open, then again with only the form open, in the book popup and in the reader
- **THEN** first only the list closes, then only the form closes, and the popup or reader stays as it was

#### Scenario: error-report.layers.back
- **WHEN** Back is used with the form open, and again with an option list open
- **THEN** the topmost layer closes and the layers below stay open

#### Scenario: error-report.layers.back.nested
- **WHEN** an overlay opened on top of another closes itself
- **THEN** its history entry is removed and the outer overlay stays open; only a popstate to a shallower depth closes an overlay

#### Scenario: error-report.layers.back.regression
- **WHEN** the filter panel, the Settings confirm, the book popup or the reader sheets are opened and closed by Back, Esc or their own button
- **THEN** they behave exactly as before, with no extra history entry left

#### Scenario: error-report.layers.no-pageturn
- **WHEN** the form is open in the reader and the reader presses an arrow key or taps or swipes outside the card
- **THEN** no page turns and the form stays open; after it closes the arrow keys turn pages again

#### Scenario: error-report.layers.toast
- **WHEN** a result toast is shown while the book popup is still open
- **THEN** the toast is visible above the popup

#### Scenario: error-report.layers.focus
- **WHEN** the form opens, tabs and closes
- **THEN** focus enters the dialog root, Tab is trapped in it, and on close in the library focus returns to the popup's "Báo lỗi" button

### Requirement: Dialog layout
The report form SHALL be a modal dialog that fits both viewport classes.

#### Scenario: error-report.dialog.layout.narrow
- **WHEN** the viewport is 375 px wide
- **THEN** the card sits at the top with inset margins, its body scrolls within the viewport height and inputs use at least 16 px text

#### Scenario: error-report.dialog.layout.wide
- **WHEN** the viewport is 1280 px wide
- **THEN** the card is centred with a maximum width and the submit button is right-aligned

### Requirement: Tests never reach the real form
Automated tests SHALL use test form values and SHALL NOT send to docs.google.com.

#### Scenario: error-report.config.isolated
- **WHEN** a unit or e2e test makes a request to docs.google.com that it did not stub
- **THEN** the request is rejected (unit: thrown; e2e: aborted) so the test fails

#### Scenario: error-report.config.test-values
- **WHEN** the e2e build is made
- **THEN** the four `VITE_REPORT_*` values are the test values from the Playwright config whatever `.env.local` holds

#### Scenario: error-report.config.read
- **WHEN** the config is read from an injected env
- **THEN** it is null unless form id, book entry and chapter entry are set, and the content entry is optional
