# Tasks — add-read-counter

Rules for every task: strict TDD; task worktrees never edit, stage or commit `docs/` (after e2e:
`git checkout -- docs` and delete new untracked `docs/assets/*`); never run wrangler; keep the
`database_id` placeholder; Worker tests use a fake D1; no new dependencies. Pre-existing
reader/resume e2e failures do not gate.

## 1. Worker (P1)

- [x] 1.1 D1 counter module, migration, binding, fake D1
  - Scenarios: worker.count.download, worker.count.cancel (unit level on `countOnComplete`/`d1Counter`)
  - Files: worker/src/counter.ts, worker/migrations/0001_read_counts.sql, worker/wrangler.toml, tests/worker/fake-d1.ts, tests/worker/counter.test.ts
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/worker/counter.test.ts && npm run worker:typecheck`
  - Depends: —
  - UI: —
  - Done when: `d1Counter` increments/reads (only n > 0), `countOnComplete` calls `onDone` once only when the stream is read to the end; migration per knowledge/data/read-counts.md; `[[d1_databases]]` added with placeholder `database_id`.

- [ ] 1.2 Handler: count `r=1` downloads and serve `/counts.json`
  - Scenarios: worker.count.download, worker.count.cancel, worker.count.edge-hit, worker.count.no-flag, worker.count.range, worker.count.head, worker.count.not-modified, worker.count.not-found, worker.count.cover, worker.count.d1-error, worker.count.unbound, worker.counts.json, worker.counts.cached, worker.counts.unbound
  - Files: worker/src/handler.ts, tests/worker/public.test.ts
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/worker && npm run worker:typecheck`
  - Depends: 1.1
  - UI: —
  - Done when: all listed scenarios pass; `cache.put` uses the clone taken before wrapping; existing worker tests unchanged and green.

- [ ] 1.3 robots.txt
  - Scenarios: app-shell.robots
  - Files: public/robots.txt, tests/unit/robots.test.ts
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/unit/robots.test.ts`
  - Depends: —
  - UI: —
  - Done when: file contains `User-agent: *` and `Allow: /`; the unit test reads it (the served-URL check is in 5.1).

## 2. App data (P2)

- [x] 2.1 Source: counted downloads and `fetchCounts`
  - Scenarios: catalog.count.user-download, catalog.read-counts.unavailable
  - Files: src/source/r2-source.ts, tests/unit/r2-source.test.ts
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/unit/r2-source.test.ts && npx tsc -b`
  - Depends: —
  - UI: —
  - Done when: `epubUrl`/`fetchBook` add `r=1` (and `cache: 'no-store'` on fetch) only with `count: true`; `fetchCounts` keeps finite ints > 0 and throws `SourceError` on non-200/bad JSON.

- [x] 2.2 Format and constants
  - Scenarios: library.read-count.format
  - Files: src/domain/read-count.ts, tests/unit/read-count.test.ts
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/unit/read-count.test.ts`
  - Depends: —
  - UI: —
  - Done when: `formatReads(1234) === "1.234 lượt đọc"` (no Intl), `HOT_LIMIT = 10`.

- [x] 2.3 Local read-count store
  - Scenarios: catalog.read-counts.fetch, catalog.read-counts.offline, catalog.read-counts.resync, catalog.read-counts.never-fetched, catalog.read-counts.unavailable, catalog.read-counts.bump, catalog.read-counts.bump-expiry
  - Files: src/catalog/read-counts.ts, tests/unit/read-counts.test.ts
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/unit/read-counts.test.ts && npx tsc -b`
  - Depends: 2.1
  - UI: —
  - Done when: `refreshReadCounts`, `bumpReadCount` never throw; `shownCounts` merges bumps for 10 min and returns undefined when never fetched; no Dexie version change.

- [x] 2.4 Wire downloads and sync
  - Scenarios: catalog.count.user-download, catalog.count.background-refresh, catalog.count.cancel, catalog.count.offline, catalog.count.resync, library.read-count.download
  - Files: src/cache/book-cache.ts, src/services.ts, tests/unit/book-cache.test.ts
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/unit/book-cache.test.ts && npx tsc -b`
  - Depends: 2.1, 2.3
  - UI: —
  - Done when: `getBookFile` counts and bumps after the blob is stored; `runRefresh` does neither; abort/failure bumps nothing; `onSynced` also calls `refreshReadCounts`; catalog sync status untouched.

## 3. Card count line (P2)

- [x] 3.1 CardModel reads and count line
  - Scenarios: library.read-count.zero, library.read-count.never-fetched, library.read-count.format, library.read-count.layout.narrow, library.read-count.layout.wide (unit level)
  - Files: src/ui/library/library-model.ts, src/ui/library/BookCard.tsx, tests/unit/library-model.test.ts, tests/unit/book-card.test.tsx
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/unit/library-model.test.ts tests/unit/book-card.test.tsx && npx tsc -b`
  - Depends: 2.2
  - UI: W1 (card count line), W4
  - Done when: `buildCards(..., counts?)` sets `reads` from `counts.shown`; card shows the line only when > 0 (`text-xs tabular-nums text-ink-muted truncate`) and grows the text-block min-height only when the device has counts.

- [x] 3.2 LibraryPage passes counts
  - Scenarios: library.read-count.offline, library.read-count.unavailable, library.read-count.download
  - Files: src/ui/library/LibraryPage.tsx, tests/unit/library.test.tsx
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/unit/library.test.tsx && npx tsc -b`
  - Depends: 3.1, 2.3
  - UI: W1, W3, W4, W6
  - Done when: `useLiveQuery` on `readCounts` joins the `loaded` gate; cards show stored numbers; `mainCards`, `recent`, `listKey` and paging untouched.

## 4. Order and hot row (P3)

- [x] 4.1 Model: "reads" order and `hotCards`
  - Scenarios: library.sort.reads, library.sort.reads.no-counts, library.sort.reads.filters, library.hot.top10, library.hot.filter, library.hot.empty
  - Files: src/ui/library/library-model.ts, src/ui/library/library-state.ts, tests/unit/library-model.test.ts, tests/unit/library-state.test.ts
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/unit/library-model.test.ts tests/unit/library-state.test.ts && npx tsc -b`
  - Depends: 3.1
  - UI: W2, W7
  - Done when: `SortMode` has `'reads'`; order by `rank` n desc, `modifiedTime` desc, title, id; no rank = newest; `hotCards` returns rank > 0 only, ≤ `limit` (10); state persists/validates the new mode.

- [x] 4.2 FilterPanel third option
  - Scenarios: library.sort.reads.layout.narrow, library.sort.reads.layout.wide (unit level)
  - Files: src/ui/library/FilterPanel.tsx, tests/unit/library.test.tsx
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/unit/library.test.tsx && npx tsc -b`
  - Depends: 4.1, 3.2
  - UI: W2
  - Done when: `SORTS` has `{ value: 'reads', label: 'Đọc nhiều' }`, radios use `px-2 whitespace-nowrap`; arrow keys still move within the radiogroup.

- [x] 4.3 HotRow component
  - Scenarios: library.hot.loading, library.hot.layout.narrow, library.hot.layout.wide, library.motion.M1
  - Files: src/ui/library/HotRow.tsx, tests/unit/hot-row.test.tsx
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/unit/hot-row.test.tsx && npx tsc -b`
  - Depends: 2.2, 3.1
  - UI: W1, W5; motion M1
  - Done when: section `aria-labelledby="hot-heading"`, h2 "10 truyện hot nhất" without "(N)", `w-28 sm:w-32` snap items, rank pill, item `aria-label="Hạng {i}: {title}, {n} lượt đọc"` with `data-book-id`, opens the sheet; skeleton of 4 items with `motion-reduce:animate-none`; no transitions or JS animation.

- [x] 4.4 LibraryPage: hot row and rank snapshot
  - Scenarios: library.hot.position, library.hot.filter, library.hot.empty, library.hot.no-reshuffle, library.hot.loading, library.hot.offline, library.motion.M2, library.motion.M2.1, library.sort.reads
  - Files: src/ui/library/LibraryPage.tsx, tests/unit/library.test.tsx
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/unit/library.test.tsx && npx tsc -b`
  - Depends: 4.1, 4.2, 4.3
  - UI: W1, W2, W5, W7; motion M2, M2.1
  - Done when: hot row between "Đọc tiếp" and recent rows; hidden when empty; rank snapshot set on mount, `listKey` change, refresh-button sync, and when empty and counts arrive; a background update changes numbers only; 50-per-page totals and headings unchanged.

- [ ] 4.5 Hot row excludes books shown in "Đọc tiếp"
  - Scenarios: library.hot.exclude-continue, library.hot.top10, library.hot.filter
  - Files: src/ui/library/LibraryPage.tsx, tests/unit/library.test.tsx
  - Test: `node scripts/make-fixtures.mjs && npx vitest run tests/unit/library.test.tsx && npx tsc -b`
  - Depends: 4.4
  - UI: W1, W7
  - Done when: books in the "Đọc tiếp" row are removed before `hotCards` picks the top 10 (so the row still has up to 10 others); same rule as the recent rows; the 50-per-page lists and headings are unchanged.

## 5. End to end

- [ ] 5.1 E2E for counts, order, hot row, robots
  - Scenarios: library.read-count.layout.narrow, library.read-count.layout.wide, library.hot.filter, library.sort.reads, library.read-count.offline, library.read-count.download, library.read-count.unavailable, app-shell.robots, library.motion.M1
  - Files: tests/e2e/r2-mock.ts, tests/e2e/read-counter.spec.ts
  - Test: `npm run test:e2e -- tests/e2e/read-counter.spec.ts` then `git checkout -- docs` and remove new untracked `docs/assets/*`
  - Depends: 4.5, 1.3
  - UI: W1-W7; motion M1
  - Done when: mock serves `/counts.json` (switchable 503) and records `r=1`; both projects (mobile 375, desktop 1280) pass with no horizontal page overflow; `/robots.txt` served; `library.motion.M1` checks `scroll-snap` and sideways scroll, with reduced motion emulated.
