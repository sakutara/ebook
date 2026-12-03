## 1. Foundations (wave 1, all independent)

- [x] 1.1 Icon `report`: commit the SVG together with its name
  - Scenarios: error-report.icon.name
  - Files: src/ui/icons/svg/report.svg, src/ui/icons/Icon.tsx, tests/unit/icons.test.tsx
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/unit/icons.test.tsx`
  - Depends: —
  - UI: icon `report` (ui.md W1, W2)
  - Done when: `'report'` is in `ICON_NAMES` and `src/ui/icons/svg/report.svg` is committed in the same commit. The SA's file is uncommitted on main, so the dev creates it with EXACTLY this content (the only allowed edit under `src/ui/icons/`; SA-only otherwise):
    ```
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M5.5 4.5c4-2 8.5 2 13 0v10c-4.5 2-9-2-13 0z" fill="currentColor" fill-opacity=".18" stroke="none"/><path d="M5.5 21V4.5c4-2 8.5 2 13 0v10c-4.5 2-9-2-13 0"/><path d="M12 7.2v2"/><circle cx="12" cy="11.6" r=".9" fill="currentColor" stroke="none"/>
    </svg>
    ```

- [x] 1.2 Report form config and `.env.example`
  - Scenarios: error-report.config.read, error-report.entry.unconfigured (config part)
  - Files: src/config.ts, tests/unit/config.test.ts, .env.example
  - Test: `npx vitest run tests/unit/config.test.ts`
  - Depends: —
  - UI: —
  - Done when: `getReportFormConfig(env?)` and `ReportFormConfig` exist as in design §1, tested with injected env only (never ambient); `.env.example` lists the four `VITE_REPORT_*` names, empty, with comments. No real value is written anywhere (the orchestrator adds them to `.env.local`).

- [x] 1.3 No test can reach the real form
  - Scenarios: error-report.config.isolated, error-report.config.test-values
  - Files: playwright.config.ts, tests/setup.ts, tests/e2e/r2-mock.ts, tests/unit/no-real-form.test.ts
  - Test: `npx vitest run tests/unit/no-real-form.test.ts && npx tsc -b`
  - Depends: —
  - UI: —
  - Done when: Playwright `webServer.env` sets `VITE_REPORT_FORM_ID=test-report-form`, `VITE_REPORT_ENTRY_BOOK=444`, `VITE_REPORT_ENTRY_CHAPTER=555`, `VITE_REPORT_ENTRY_CONTENT=666`; `tests/setup.ts` wraps `globalThis.fetch` so any URL containing `docs.google.com` throws unless a test replaced fetch itself; `mockR2` aborts `https://docs.google.com/**` at context level (a test may override the route to record and fulfil). The unit test proves the guard throws and that an injected fetch still works.

- [x] 1.4 Report outbox repo (no Dexie bump)
  - Scenarios: error-report.send.clean, error-report.send.missing, error-report.send.throttle, error-report.send.busy, error-report.send.write-failure, error-report.send.offline
  - Files: src/reports/report-repo.ts, tests/unit/report-repo.test.ts
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/unit/report-repo.test.ts`
  - Depends: —
  - UI: —
  - Done when: `submitReport`, `reportState`, `REPORT_THROTTLE_MS` as in design §2: one `rw` transaction on `settings`+`outbox` (throttle re-check, `errorReport.lastAt`, enqueue `errorReports`/`errorReport.submit`); cleaning rules; future last-time does not throttle; no new table.

- [x] 1.5 Nest-safe `useBackClose`
  - Scenarios: error-report.layers.back.nested, error-report.layers.back.regression
  - Files: src/ui/useBackClose.ts, tests/unit/use-back-close.test.tsx, tests/unit/router-back.test.tsx
  - Test: `npx vitest run tests/unit/use-back-close.test.tsx tests/unit/router-back.test.tsx tests/unit/settings.test.tsx tests/unit/library.test.tsx tests/unit/reader-page.test.tsx`
  - Depends: —
  - UI: —
  - Done when: depth rule of design §5 (`overlayDepth`, `overlay: true` kept for `navigate`); new tests: inner overlay closing itself leaves the outer open, popstate to shallower depth closes, cleanup calls `history.back()` only at own depth; regression tests for each existing user (FilterPanel, Settings confirm, BookSheet, reader sheets) show open → Back and open → in-page close leave no extra history entry. Existing tests unchanged and green. Unit tests only; e2e back tests run in the later e2e tasks and at QA.

- [x] 1.6 `readEpubToc` for saved books
  - Scenarios: error-report.chapters.saved, error-report.chapters.corrupt, error-report.chapters.no-download (reader part), error-report.select.nested-toc (flatten)
  - Files: src/reader/epub-toc.ts, tests/unit/epub-toc.test.ts
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/unit/epub-toc.test.ts`
  - Depends: —
  - UI: —
  - Done when: `readEpubToc(blob): Promise<TocEntry[]>` follows design §3 (dynamic import like `deployer/src/epub-meta.ts`, `.toc` only, zip reader closed) and NEVER rejects: corrupt blob, unreadable zip or missing TOC gives `[]`; tests on the generated fixtures (entries = chapters), a corrupt blob, a non-zip blob and a zip with no TOC (all `[]`, promise resolves).

- [x] 1.7 Reader reports `tocHref`
  - Scenarios: error-report.prefill.reader (data part)
  - Files: src/reader/adapter.ts, src/reader/foliate-adapter.ts, tests/unit/reader-page.test.tsx
  - Test: `npx vitest run tests/unit/reader-page.test.tsx`
  - Depends: —
  - UI: —
  - Done when: `onRelocate` payload has optional `tocHref` from foliate `detail.tocItem.href`; existing relocate users unchanged; a test asserts the field is passed through.

- [x] 1.8 `Combobox` component
  - Scenarios: error-report.select.search, error-report.select.listed-only, error-report.select.keyboard, error-report.select.large-list, error-report.chapters.manual, error-report.broken.pinned, error-report.layers.esc (list part)
  - Files: src/ui/report/Combobox.tsx, tests/unit/combobox.test.tsx
  - Test: `npx vitest run tests/unit/combobox.test.tsx`
  - Depends: —
  - UI: W3 Combobox contract, W3b; no motion (ui.md motion table has no rows)
  - Done when: contract of ui.md exactly (roles/aria, open on click/typing/down arrow only, select text on open, Enter picks and never submits, Esc closes list with `stopPropagation`, Tab/blur closes, restore label, `pointerdown` prevented and pick on click, polite count); generic over item type; optional `pinned` first option rendered sticky outside the 100-window (`sticky top-0 bg-surface`, `bg-surface-2` when active, `border-b border-line`); `allowFree` mode per ui.md W3e (trimmed text kept on blur, Enter keeps text unless an option is active, no "Không tìm thấy", text equal to the pinned option ignoring accents and case selects it); renders ≤ 100 options with "Còn N mục — gõ để tìm"; tokens only, `min-h-11` options, no animation.

## 2. Logic on top of foundations (wave 2)

- [x] 2.1 Error report adapter and shared POST helper, wired in main
  - Scenarios: error-report.send.online, error-report.send.empty-content, error-report.send.failure-keeps, error-report.send.resync, error-report.send.reuse
  - Files: src/sync/form-adapter.ts, src/main.tsx, tests/unit/form-adapter.test.ts
  - Test: `npx vitest run tests/unit/form-adapter.test.ts tests/unit/sync-engine.test.ts tests/unit/request-repo.test.ts`
  - Depends: 1.2
  - UI: —
  - Done when: one internal POST helper used by both adapters, story-request tests untouched and green; `createErrorReportAdapter(cfg, fetchFn?)` posts exact body (test asserts it), omits empty content, keeps the op on failure, null config acknowledges nothing posted per existing routing rule; `src/main.tsx` routes `errorReport.submit` through the routing adapter. All tests inject `fetch`.

- [x] 2.2 Report options: books, chapters, search, count labels
  - Scenarios: error-report.select.rank, error-report.select.books-scope, error-report.select.duplicate-titles, error-report.select.nested-toc, error-report.select.large-list, error-report.chapters.open-book, error-report.chapters.saved, error-report.chapters.count, error-report.chapters.manual, error-report.chapters.no-download, error-report.chapters.race, error-report.chapters.corrupt, error-report.prefill.reader.nochapter, error-report.broken.pinned, error-report.broken.send
  - Files: src/reports/report-options.ts, src/reports/count-labels.ts, tests/unit/report-options.test.ts
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/unit/report-options.test.ts`
  - Depends: 1.6
  - UI: —
  - Done when: pure functions per design §3: `listReportBooks` (primary keys only, never blobs), `loadChapterOptions(db, bookId, openToc?)` with the source order of the table and a load-token helper, `rankOptions` (whole-word before substring, 4221 items, labels normalised once), `matchCurrentChapter(options, {href,label})`, `BROKEN_FILE = 'File hỏng'` and the `broken-file` option, prepended by a helper that leaves chapter indices and the count untouched; searched like any option (first when it matches, hidden otherwise); tests: exact sent value, pinned with 0, 1 and 4221 chapters, and for a corrupt blob (`[]` falls to count, then to no chapters). The "Chương n" decision is isolated in `count-labels.ts` (`countLabel(n: number): string`, default `Chương ${n}`); no other file builds that text, so the owner's answer changes one function and its test. Never calls `getBookFile` or the network (test asserts a fetch spy is untouched).

## 3. Dialog (wave 3)

- [x] 3.1 `ReportDialog`
  - Scenarios: error-report.prefill.popup, error-report.prefill.reader, error-report.prefill.reader.nochapter, error-report.prefill.snapshot, error-report.select.book-change, error-report.chapters.loading, error-report.chapters.race, error-report.chapters.manual, error-report.chapters.corrupt, error-report.broken.send, error-report.broken.pinned, error-report.broken.reader-keeps, error-report.send.online, error-report.send.missing, error-report.send.throttle, error-report.send.honeypot, error-report.send.busy, error-report.send.write-failure, error-report.send.offline, error-report.send.failure-keeps, error-report.layers.esc, error-report.layers.focus, error-report.dialog.layout.narrow, error-report.dialog.layout.wide
  - Files: src/ui/report/ReportDialog.tsx, tests/unit/report-dialog.test.tsx
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/unit/report-dialog.test.tsx`
  - Depends: 1.1, 1.4, 1.8, 2.1, 2.2
  - UI: W3, W3a (field enabled), W3a–W3f, W3e allowFree, no-book hint, count-hint; motion none
  - Done when: props (incl. `defaultBroken: boolean`, popup true) and behaviour of design §3–§6 and ui.md W3: popup opens with "File hỏng" and book change resets to it; reader keeps the current chapter, clears on book change, and starts empty without a current chapter (required, refusal "Chọn chương"); chapter field enabled once a book is chosen, "File hỏng" only while the TOC loads, chapters appended without touching selection or query; no-list case uses the Combobox `allowFree` (W3e) instead of a plain input; prefill and reset on book change, toast texts via a `onResult` callback or `Toast` as the host provides (state which), inline errors with `role="alert"`/`aria-invalid`/`aria-describedby`, focus to first invalid field, honeypot outside tab order and `aria-hidden`, `busy` guard, `await flush()` errors swallowed, focus on dialog root, Tab trap, backdrop tap does not close, window Esc listener closes the form and calls `stopImmediatePropagation` (not when the list is open), `z-[60]`, narrow/wide classes per ui.md. Tests inject config and `fetch`; layout scenarios asserted on classes plus the e2e tasks.

## 4. Hosts (waves 4 and 5; sequential, they share `main.tsx`)

- [x] 4.1 Library host: popup button, dialog, toast above
  - Scenarios: error-report.entry.popup, error-report.entry.unconfigured, error-report.entry.layout.narrow, error-report.entry.layout.wide, error-report.layers.toast, error-report.layers.back, error-report.layers.esc, error-report.layers.focus
  - Files: src/ui/library/BookSheet.tsx, src/ui/library/LibraryPage.tsx, src/ui/Toast.tsx, src/main.tsx, tests/unit/library.test.tsx
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/unit/library.test.tsx tests/unit/app.test.tsx`
  - Depends: 1.5, 3.1
  - UI: W1, W3; Toast `z-40` to `z-[70]`
  - Done when: `BookSheet` header has the `close` over `report` column (both 44x44) when `onReport` is given, and `covered` makes it ignore Esc and not re-run its focus effect; `LibraryPage` owns `reportId`, renders `ReportDialog` as sibling after `BookSheet`, own back hook at depth; focus returns to the "Báo lỗi" button on close; `main.tsx` passes `report?: { formConfig, flush }` to `LibraryPage` only (absent config means no button); Toast `z-[70]`.

- [x] 4.2 Reader host: top bar button, dialog, key lock
  - Scenarios: error-report.entry.reader, error-report.entry.unconfigured, error-report.entry.layout.narrow, error-report.entry.layout.wide, error-report.prefill.reader, error-report.prefill.snapshot, error-report.layers.no-pageturn, error-report.layers.esc, error-report.layers.back
  - Files: src/ui/reader/ReaderPage.tsx, src/ui/reader/ReaderChrome.tsx, src/main.tsx, tests/unit/reader-page.test.tsx
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/unit/reader-page.test.tsx tests/unit/app.test.tsx`
  - Depends: 1.5, 1.7, 3.1, 4.1
  - UI: W2, W3; motion none
  - Done when: `'report'` joins `Sheet`; `ReaderChrome` takes `onReport?` (ready view only), button between listen and typography; opening clears the intro timer and blurs the opener; snapshot of book, toc and current chapter (via `tocHref` match) taken on open; `onKey` (window and iframes) and Esc return early while `sheet === 'report'` through a ref; reader Esc does not close the sheet the dialog covers; existing sheet back hook covers the form; on close the opener is not focused; `main.tsx` passes `report` to `ReaderPage`. Five buttons fit at 375 px with a truncated title (class-level check).

## 5. End-to-end (wave 6; the two specs share no files)

- [x] 5.1 E2E: library flow, offline resend, layering in the popup
  - Scenarios: error-report.entry.popup, error-report.entry.unconfigured, error-report.entry.layout.narrow, error-report.entry.layout.wide, error-report.icon.name, error-report.prefill.popup, error-report.broken.send, error-report.broken.pinned, error-report.chapters.manual, error-report.chapters.loading, error-report.select.search, error-report.select.book-change, error-report.chapters.count, error-report.chapters.saved, error-report.chapters.no-download, error-report.send.online, error-report.send.offline, error-report.send.resync, error-report.layers.esc, error-report.layers.back, error-report.layers.toast, error-report.layers.focus, error-report.dialog.layout.narrow, error-report.dialog.layout.wide, error-report.config.isolated, error-report.config.test-values
  - Files: tests/e2e/report-library.spec.ts
  - Test: `npx playwright test tests/e2e/report-library.spec.ts` (QA runs it under the machine-wide e2e lock, then the full `npm run test:e2e`)
  - Depends: 4.1, 1.3
  - UI: W1, W3 states
  - Done when: both projects (375 and 1280) pass; popup opens with "File hỏng" and sends it as is, the POST chapter entry is exactly `File hỏng`; book change resets to it; "File hỏng" stays first while a large TOC loads and is selectable; a book with no count or TOC accepts typed text and "File hỏng"; the docs.google.com route is overridden per test to record and fulfil; the offline test shows exactly one POST after reconnect and after reload; no request to the real form id; a book not saved shows the count hint and no book-file request. Existing back e2e (library, filter, settings) still green.

- [x] 5.2 E2E: reader flow and key lock
  - Scenarios: error-report.entry.reader, error-report.entry.layout.narrow, error-report.entry.layout.wide, error-report.prefill.reader, error-report.prefill.reader.nochapter, error-report.broken.reader-keeps, error-report.broken.send, error-report.select.book-change, error-report.layers.no-pageturn, error-report.layers.esc, error-report.layers.back, error-report.layers.toast, error-report.dialog.layout.narrow, error-report.dialog.layout.wide
  - Files: tests/e2e/report-reader.spec.ts
  - Test: `npx playwright test tests/e2e/report-reader.spec.ts` (QA runs it under the machine-wide e2e lock, then the full `npm run test:e2e`)
  - Depends: 4.2, 1.3
  - UI: W2, W3
  - Done when: both projects pass; book and chapter prefilled from the page on screen, book change clears the chapter, with no current chapter it starts empty and sending is refused until a chapter or "File hỏng" is chosen, "File hỏng" sent exactly; arrows and taps outside the card turn no page while open and do after close; Esc closes list, then form, then nothing else; Back layering; the five-button bar at 375 px has no horizontal overflow and keeps 44 px targets; no request to the real form.

- [x] 5.3 E2E hardening: settle the report dialog before measuring (added by TL; repairs a flaky test of approved scenarios, no new scope)
  - Scenarios: error-report.dialog.layout.narrow, error-report.dialog.layout.wide, error-report.prefill.reader
  - Files: tests/e2e/report-library.spec.ts, tests/e2e/report-reader.spec.ts
  - Test: `npx playwright test tests/e2e/report-library.spec.ts tests/e2e/report-reader.spec.ts`
  - Depends: 5.1, 5.2
  - UI: —
  - Done when: the specs wait for the prefilled book before reading or acting on the chapter field; no retries, assertions unchanged.

- [ ] 5.4 Prefilled book no longer remounts or wipes the chapter box (added by TL; defect fix against approved prefill and book-change behaviour, no new scope)
  - Scenarios: error-report.prefill.popup, error-report.prefill.reader, error-report.select.book-change
  - Files: src/ui/report/ReportDialog.tsx, tests/unit/report-dialog.test.tsx
  - Test: `npx vitest run tests/unit/report-dialog.test.tsx`
  - Depends: 5.3
  - UI: W3
  - Done when: applying the prefilled book keeps the chapter input element, query, errors and choice; only a user book pick resets and remounts.

- [ ] 5.5 Reader chrome stays shown once the book is ready (flake cause B; added by TL, fixes a defect that made e2e flaky)
  - Scenarios: error-report.entry.reader
  - Files: src/ui/reader/ReaderPage.tsx, tests/unit/reader-page.test.tsx, tests/e2e/reader.spec.ts
  - Test: `npx vitest run tests/unit/reader-page.test.tsx`
  - Depends: 5.4
  - UI: W2
  - Done when: the effect that shows the chrome when the view is ready runs as a layout effect (no frame without bars; showChrome cannot toggle them off); a unit test that fails on the old useEffect; reader.toc.collapse waits for the reader to be ready after the reload. Reference: .orchestra/runs/add-error-report/flake-fix.patch (verify, do not trust).

- [ ] 5.6 E2E waits for the history entry of a closing overlay (flake cause A; tests only)
  - Scenarios: error-report.layers.back, error-report.send.resync
  - Files: tests/e2e/reader-helpers.ts, tests/e2e/icons.spec.ts, tests/e2e/listen.spec.ts, tests/e2e/report-library.spec.ts
  - Test: `npx playwright test tests/e2e/icons.spec.ts tests/e2e/listen.spec.ts tests/e2e/report-library.spec.ts`
  - Depends: 5.4
  - UI: —
  - Done when: closing an overlay runs history.back() asynchronously and a reload or goto before it settles is cancelled (ERR_ABORTED); `overlaySettled(page, depth = 0)` in reader-helpers is used in listen download(), icons after the drawer closes and expectSheetStatus, and `waitForOverlayDepth(page, 1)` precedes the send.resync reload. No retries, no sleeps. Reference: flake-fix.patch.

## Waves
1: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8 (no file overlap; run up to the capacity limit)
2: 2.1 (after 1.2), 2.2 (after 1.6)
3: 3.1 (after 1.1, 1.4, 1.8, 2.1, 2.2)
4: 4.1 (after 1.5, 3.1)   5: 4.2 (after 1.7, 4.1)
6: 5.1 (after 4.1), 5.2 (after 4.2)

## Orchestrator, not devs
- After the merge to main: append the four real `VITE_REPORT_*` values (design §1) to the main working tree's `.env.local`, rebuild, send one real test report (owner question).
- Owner open question: wording of "Chương n" for unsaved books; default `Chương ${n}` lives only in `src/reports/count-labels.ts` (task 2.2).
