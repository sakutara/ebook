# Design — add-error-report

Vocabulary: /knowledge/domain/error-report.md. Decisions 0007, 0011 (draft). UI: `ui.md`.

## Facts checked (2026-12-03)
- Live form (GET only): one page, fields `1344153239` book (required), `961734574` chapter (required),
  `633734950` content (optional); no sign-in and no e-mail field in the public page data.
- Live catalog: 133 books, all with `chapters` (1…4221); it has a count only, **no chapter titles**. Two
  books share a title (different authors). 7 sampled EPUBs: TOC entries = `chapters` exactly, while the
  number printed in a label can differ from its position ("Tiết 1", "Chương 2: … Chương 1").
- Dexie `books.chapters` mirrors the count; no table stores chapter titles. `bookFiles.blob` is the
  whole EPUB, so titles of saved books can be read offline from its nav/NCX.
- `useBackClose` is not nest-safe: any `popstate`, including the one made by an inner overlay closing
  itself, closes the outer overlay. `BookSheet` and `ReaderPage` listen for Esc on `window`.

## 1. Config — `src/config.ts`
```ts
export interface ReportFormConfig { formId: string; entryBook: string; entryChapter: string; entryContent?: string }
export function getReportFormConfig(env?): ReportFormConfig | null // null unless formId, book, chapter are set
```
| var | value |
|---|---|
| `VITE_REPORT_FORM_ID` | `1FAIpQLSeHl41N1wHJFT5kRHN0d7Y95hAtE23fS_bmlRSdKT8-ZKHKQQ` |
| `VITE_REPORT_ENTRY_BOOK` | `1344153239` |
| `VITE_REPORT_ENTRY_CHAPTER` | `961734574` |
| `VITE_REPORT_ENTRY_CONTENT` | `633734950` |

Public values, not secrets. `.env.example` gets the four names with comments, empty like the others.
Real values: the orchestrator appends them to the main working tree's git-ignored `.env.local` **after
the merge to main**; the next local `npm run build` (autobuild / pre-commit on main) inlines them into
`docs/`. Worktrees have no `.env.local`, so nothing there can reach the real form.
`playwright.config.ts` sets all four to test values (`test-report-form`, `444`, `555`, `666`): shell env
wins over `.env.local`, so e2e never builds the real id.

## 2. Reuse vs. new
| part | decision |
|---|---|
| POST (`no-cors`, urlencoded) | reuse: extract one internal helper in `src/sync/form-adapter.ts` used by both adapters; story-request behaviour and tests unchanged |
| outbox, sync engine, routing adapter | reuse; new op type `errorReport.submit` routed in `src/main.tsx` |
| Dexie table | **none, no schema bump**: no history is shown, so the outbox op payload is the whole record |
| throttle | same rule, 10 s per device, local; last time in `settings` key `errorReport.lastAt` (a future time does not throttle) |
| honeypot | reuse: hidden `website` input; filled → pretend success, write nothing |
| dedup, title-case, accent warning | not reused: titles come from a list, and repeated reports on one chapter are legitimate |
| Sheet dedupe script | does not apply to this form's sheet |

```ts
// src/reports/report-repo.ts
export const REPORT_THROTTLE_MS = 10_000
export interface ReportInput { book: string; chapter: string; content: string }
export type ReportResult = { kind: 'saved'; opId: string } | { kind: 'missing-book' }
  | { kind: 'missing-chapter' } | { kind: 'too-soon'; waitSeconds: number }
export function submitReport(db: AppDB, input: ReportInput, at?: number): Promise<ReportResult>
export function reportState(db: AppDB, opId: string): Promise<'sent' | 'waiting'> // op gone = sent
// src/sync/form-adapter.ts
export function createErrorReportAdapter(cfg: ReportFormConfig | null, fetchFn?: typeof fetch): SyncAdapter
```
One `rw` transaction on `settings` + `outbox`: re-check throttle, put `errorReport.lastAt`, `enqueue`
(`entity: 'errorReports'`, `entityId: newId()`, payload = cleaned input). Cleaning: NFC, drop control/format
characters, trim; book/chapter single-line ≤ 300; content keeps newlines, ≤ 2000. Empty content: the
entry is omitted from the POST. No `markSent` step.

## 3. Books, chapters and "File hỏng" — `src/reports/report-options.ts` (pure), `src/reader/epub-toc.ts`
**Books**: rows with `inDrive === 1`, or an id in `bookFiles` (read **primary keys only**, never blobs),
sorted by `normTitle`. Label = title, second line = author. Sent value = title; when two listed books
have the same `normTitle`, sent value = `<title> — <author>`.

**Chapters** for the selected book, first that yields ≥ 1 item:
| case | source |
|---|---|
| book open in the reader | `ReaderPage`'s `toc` state (`adapter.toc()`), passed in; no second parse |
| saved on the device | `readEpubToc(blob)`: dynamic import of `foliate-js/vendor/zip.js` + `foliate-js/epub.js` (pattern: `deployer/src/epub-meta.ts`), `init()`, `.toc`, close the zip reader; section text is not read |
| not saved (or TOC unreadable/empty) | `Chương 1`…`Chương N` from `books.chapters`; N = position in the book |
| no count either | no chapters: typed text (≤ 300) or "File hỏng" |

`readEpubToc(blob): Promise<TocEntry[]>` never rejects: a corrupt blob, an unreadable zip or a missing TOC gives `[]`.
The caller (dialog) then falls back to the count, then to typed text.

Never download a book for this: it would cost up to 22 MB and could bump the read counter. Do not use
`getBookFile` (it downloads, bumps `lastOpenedAt`); read `db.bookFiles.get(id)` directly.
TOC is flattened depth-first; nested label = `Parent › Child`, parents are items too; blank labels are
skipped. Option id = flat index, so equal labels stay distinct. Sent value = label as shown.

**"File hỏng"** (`BROKEN_FILE = 'File hỏng'`, option id `broken-file`, in `report-options.ts`) is not a chapter: it is
prepended to the options of every case above by the dialog, so chapter indices and the count are unaffected. It is pinned first,
outside the 100-item window, and is searched like any option (hidden when it does not match; first when it does).
Sent value for the chapter entry is exactly `File hỏng`. It is never stored or sent in another form.
Defaults and reset:

| host | on open | after choosing another book |
|---|---|---|
| popup (`defaultBroken`) | "File hỏng" | "File hỏng" |
| reader | current chapter; empty when there is none | empty |

The dialog prop `defaultBroken: boolean` selects the row (popup `true`). The chapter field is enabled as soon as a book is chosen:
while the TOC loads its list is "File hỏng" only; chapters are appended when they arrive, without touching a selection or query.
Typed text (no-list case only): the same Combobox with `allowFree`. The trimmed text is the value on blur; picking the option, or
text whose `normalize()` equals that of "File hỏng", selects the option. Free text is not accepted while loading.

**Current chapter**: `onRelocate` gains `tocHref?: string` (foliate `detail.tocItem.href`) in
`reader/adapter.ts` / `foliate-adapter.ts`. Match `href` + raw label; else the only option with that raw
label; else none. Snapshot when the form opens: audio or page changes behind it do not alter it.

**Book change**: chapter selection is reset per the table above, its query and error cleared, at once; a load token drops late
results from the previous book. Re-choosing the same book changes nothing. Switching back to the book
open in the reader uses its toc again but does not refill the chapter.

**Search**: reuse `normalize`/`matchesQuery`. Items where every query token equals a whole word rank
before substring matches, otherwise list order, so "12" gives "Chương 12" before "Chương 112". Render
≤ 100 options; with an empty query start 10 before the selected item. Show "Còn N mục — gõ để tìm".
Normalise labels once per list (4221 items), not per key.

## 4. UI modules
- `src/ui/report/Combobox.tsx` — generic, controlled; contract in `ui.md`.
- `src/ui/report/ReportDialog.tsx` — props `{ db, formConfig, flush, initial: { bookId?: string; chapter?: { href?: string; label: string } }, defaultBroken: boolean, openToc?: { bookId: string; toc: TocEntry[] }, onClose }`.
- `LibraryPage` owns `reportId` state and renders `ReportDialog` **after** (sibling of) `BookSheet`;
  `BookSheet` gets `onReport?: () => void` and `covered: boolean`. `ReaderPage` adds `'report'` to
  `Sheet`; `ReaderChrome` gets `onReport?`, passed only when `view.kind === 'ready'`. Opening clears the intro timer.
- `main.tsx` passes one `report?: { formConfig, flush }` prop to both pages; absent → no buttons.
- `Toast.tsx`: `z-40` → `z-[70]`, else the result is hidden under the still-open popup (`z-50`).

## 5. Focus, Esc, Back, gestures
- **Back**: make `useBackClose` nest-safe. Each open overlay takes `depth = (history.state.overlayDepth ?? 0) + 1`
  and pushes `{ overlay: true, overlayDepth: depth }`. `popstate` closes it only if the current state's
  depth (absent = 0) is `< depth`; cleanup calls `history.back()` only if it equals `depth`. `overlay: true` stays for
  `navigate`. In the reader the existing `sheet !== null` hook covers the form; the form adds its own hook
  only in the library (pass `ownBack`, or call the hook in `LibraryPage`).
- **Esc**: open list → close list only (`stopPropagation`). Otherwise the dialog's `window` listener closes
  it and calls `stopImmediatePropagation()`; hosts also ignore Esc while covered (`BookSheet.covered` and
  `ReaderPage` read through a ref). Both are needed: listener order is host first, and Preact may
  re-render between listeners.
- **Reader keys**: `onKey` (window and section iframes) returns early while `sheet === 'report'` (ref:
  the closure is keyed on `[id, attempt]`). The backdrop covers the book, so taps and swipes cannot reach it.
  On close do not focus the opener (as `TocPanel`), so arrow keys turn pages again. Blur it on open.
- **Library**: on close focus returns to the popup's "Báo lỗi" button; `BookSheet` must not re-run its own focus effect.
- Tab is trapped in the dialog. Backdrop tap does **not** close (typed text would be lost).

## 6. Send, offline, failure
`busy` blocks double submit. Saved → close → if online `await flush()` (errors swallowed) → toast:
| situation | toast |
|---|---|
| op gone | `Đã gửi báo lỗi` |
| offline | `Đã lưu báo lỗi, sẽ gửi khi có mạng` |
| online but op still queued | `Chưa gửi được, sẽ tự gửi lại` |

Refusals are inline and keep the form: `Chọn truyện`, `Chọn chương` (`Nhập chương` in the typed case), `Vui lòng đợi N giây rồi gửi tiếp`.
IndexedDB write failure: inline `Không lưu được báo lỗi, thử lại`, text kept. No-cors is opaque: a form that is
closed or whose ids changed looks like success. Retry is the engine's (online, visible, app start); a reload is safe.
Pending reports show in the existing sync badge. Outbox is not exported, so queued reports are not in backups.

## 7. Icon
`report` (flag) — drawn in `src/ui/icons/svg/report.svg`. `tests/unit/icons.test.tsx` requires `'report'`
in `ICON_NAMES` (`src/ui/icons/Icon.tsx`): the first task must add it in the same commit as the SVG.

## 8. Tests
- Never post to the real form. Unit: inject config and `fetch`; Vitest can read `.env.local`, so tests must never
  rely on ambient config. `tests/setup.ts`: default `fetch` guard that throws for `docs.google.com`.
  E2E: test ids above + a context-level abort of `https://docs.google.com/**` in `mockR2`, overridden per test to record and fulfil.
- Unit: config, repo (throttle, cleaning, transaction), adapter (exact body, empty content, failure keeps op),
  options (search rank, duplicate titles, nested/duplicate labels, 4221 items, "File hỏng" pinned and searchable), `readEpubToc` on fixtures and on
  a corrupt blob (`[]`, then count), nested `useBackClose`, Combobox keys, dialog prefill/reset/race.
- E2E (mobile + desktop): popup flow, reader prefill and change, offline → online sends exactly once, unsaved book uses count,
  Esc/Back layering in both hosts, page not turned, layout narrow/wide, icon names.

## 9. Risks
- `useBackClose` is shared by FilterPanel, Settings confirm, BookSheet, reader: existing back e2e must stay green.
- A tab still on the old build would acknowledge `errorReport.submit` through the local-only fallback and drop it
  (shared outbox). Rare, short-lived; accepted. Two tabs flushing together can post twice (existing behaviour).
- The reader top bar holds five buttons on 375 px; the title keeps about 100 px (truncated).
- Large saved EPUBs: opening the zip takes noticeable time on slow phones; loading state W3a, form stays usable.

## Suggested boundaries
(a) config + adapter + repo + wiring; (b) `useBackClose`; (c) epub-toc + options + adapter `tocHref`;
(d) icon + Combobox + ReportDialog; (e) host integration + Toast + e2e. a–c are independent; d needs a, c; e needs all.
