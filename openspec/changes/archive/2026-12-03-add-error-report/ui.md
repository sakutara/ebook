# UI — add-error-report

Wireframes: `proposal.md`. Style: existing "Paper & Ink" (`src/styles/app.css`); ui-ux-pro-max UX rules applied:
focus moved into the dialog, trapped and returned; visible focus ring; suggestions while typing.

## Screens

### W1 Book popup button (AC1, AC8)
`<BookSheet>` (existing): the header's right side becomes a column: `<IconButton icon="close" label="Đóng">` over
`<IconButton icon="report" label="Báo lỗi">`, both 44×44, `text-ink-muted` for report. Same narrow and wide. Enabled offline too.

### W2 Reader button (AC2, AC8)
`<ReaderChrome>` (existing): `<IconButton icon="report" label="Báo lỗi">` between listen and typography. Ready view only.

### W3 `<ReportDialog>` (new) + `<Combobox>` (new) (AC1–AC7)
Narrow (375) — card at the top so the on-screen keyboard does not cover it:
```
┌───────────────────────────────┐ inset-x-2, top max(.5rem,safe-area)
│ Báo lỗi truyện            [×] │ max-h calc(100dvh - 1rem), body scrolls
│ Tên truyện                    │
│ [Phàm Nhân Tu Tiên          ] │
│ Chương                        │
│ [File hỏng                  ] │
│ ┌───────────────────────────┐ │ list in flow, max-h 14rem, scrolls
│ │ File hỏng                 │ │ pinned: first, sticky, border-b border-line
│ │ Chương 12: Đại chiến      │ │ options min-h-11
│ └───────────────────────────┘ │
│ Nội dung báo lỗi (tùy chọn)   │
│ [                           ] │ textarea 4 rows, maxLength 2000
│ [➤ Xác nhận gửi             ] │
└───────────────────────────────┘
```
Wide (1280): same content, centred, `max-w-lg`, max-h 90dvh; submit button right-aligned.
Tokens: backdrop `bg-black/50 z-[60]`; card `bg-surface text-ink border-line rounded-3xl shadow-float p-5`; inputs `field text-fluid-base`
(≥ 16 px); labels `text-fluid-sm font-semibold`; hints `text-ink-muted`; errors `text-danger`; active option `bg-surface-2`,
selected option `text-accent font-semibold` + `confirm` icon. Toast `z-[70]`.
In the reader the card uses app tokens like the other sheets, not the reader theme.

Dialog: `role="dialog" aria-modal="true" aria-labelledby`, root `tabIndex=-1`. Initial focus: the dialog root (no keyboard pops up).
Focus order: Đóng → Tên truyện → Chương → Nội dung → Xác nhận gửi (wraps). Honeypot is outside the tab order and `aria-hidden`.
Submit: `IconTextButton icon="send" label="Xác nhận gửi" variant="primary"`. Missing field: error under the field
(`role="alert"`, `aria-invalid`, `aria-describedby`), focus moves to the first one.

**Combobox contract**: `<input role="combobox" autocomplete="off" aria-autocomplete="list" aria-expanded aria-controls aria-activedescendant>` + `<ul role="listbox">`.
Opens on click, typing or ↓ — not on focus alone. On open the text is selected so typing replaces it. ↑/↓ move, Enter picks
(never submits while open), Esc closes the list only, Tab/blur closes. Leaving without picking restores the selected label
(or empty). Tapping an option: `pointerdown` prevented, pick on click. Result count announced politely.
"File hỏng" is an ordinary `role="option"` in the same listbox, `sticky top-0 bg-surface` (`bg-surface-2` when active),
divided from the chapters by `border-b border-line`; included in the result count. Placeholder when empty: "Tìm và chọn chương".
Book option: title, author below in `text-fluid-sm text-ink-muted`.

States: W3a chapter field enabled, list holds "File hỏng" only, hint "Đang đọc mục lục…" (`role="status"`) · W3b "Không tìm thấy" · W3c errors above ·
W3d hint above the button "Đang ngoại tuyến — báo lỗi sẽ được gửi khi có mạng" · W3e same combobox with `allowFree`, placeholder "Nhập chương": the list holds "File hỏng" only (hidden when the text does not match; no "Không tìm thấy"), typed text is kept on blur; Enter keeps the text unless the option is active; hint "Chưa có danh sách chương: nhập chương hoặc chọn File hỏng" ·
W3f throttle message above the button · no book chosen: chapter disabled, hint "Chọn truyện trước" ·
count-based list: hint "Truyện chưa lưu trên máy: chọn theo số thứ tự chương".

## Motion
| id | trigger | element | property: from → to | duration | easing | delay / stagger | interrupt | reduced motion | intent |
|---|---|---|---|---|---|---|---|---|---|
| — | none: the form and list appear at once, like the existing sheets | | | | | | | | |

New motion tokens in this change: —
