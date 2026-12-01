# Design — add-read-counter

Read first: [0009](/knowledge/decisions/0009-anonymous-read-counter-d1.md) (draft until the owner
verifies), [Read count](/knowledge/domain/read-count.md), [readCounts / read_counts](/knowledge/data/read-counts.md),
[R2 source](/knowledge/domain/r2-source.md) (Worker API), [Library grid](/knowledge/ui/library.md),
[Motion](/knowledge/ui/motion.md). UI detail: `ui.md` in this folder.

## Context

The library has no popularity signal. The owner wants a per-book "lượt đọc" total kept in a
Cloudflare database, counted from EPUB downloads only, shown on cards, usable as an order and
as a "10 truyện hot nhất" row. Today the Worker (`worker/src/handler.ts`) only serves R2
objects; the app keeps everything in Dexie v5. Library lists already page 50 at a time
(`src/ui/library/useIncrementalList.ts`); sort is the "Sắp xếp" radiogroup in
`src/ui/library/FilterPanel.tsx`.

## Goals / Non-goals

Goals: count completed reader-started downloads in D1 (AC1–AC4); serve all counts in one
cacheable request; show, sort and rank by them offline from the last copy (AC5–AC10); never
affect reading/downloading (AC11); `robots.txt` (AC12); both layouts (AC13).

Non-goals: unique readers, rate limits or anti-fraud, time windows, counts in the reader, the
book popup or the deployer, back-filling, deleting counts of removed books, changing
`catalog.json` or the deployer, changing paging.

## Decisions (summary; record in 0009)

| question | answer |
|---|---|
| store | D1 `tu-truyen-counts`, binding `COUNTS` (KV loses increments, DO is heavier) |
| how counts reach the app | separate `GET /counts.json`, edge-cached 300 s; `catalog.json` untouched |
| when a download counts | Worker side, when the `200` body stream of an EPUB GET with `r=1` finishes |
| Range / HEAD / 304 / errors | never count; edge-cache hits with `r=1` do count (the Worker runs on hits) |
| repeats on one device | count (owner Q-O2): counted fetches use `cache: 'no-store'`, so the browser HTTP cache can't swallow them — the BR's "known limitation" goes away |
| background refresh (`refreshStale`) | not counted: no `r=1` (AC3) |
| abuse | none beyond `r=1`; inflation accepted (Q-O7) |
| local store | `settings` row `readCounts`; **no Dexie v6** (sorting is in memory) |
| reshuffle (M2) | order/membership from a rank snapshot; live numbers update in place |

## Module boundaries (TL splits tasks on these lines)

| part | files | owner role |
|---|---|---|
| W1 Worker counter | `worker/src/counter.ts` (new, pure), `worker/src/handler.ts`, `worker/migrations/0001_read_counts.sql` (new), `worker/wrangler.toml`, `tests/worker/fake-d1.ts` (new), `tests/worker/counter.test.ts` (new), `tests/worker/public.test.ts` | dev |
| A1 Source + local store | `src/source/r2-source.ts`, `src/catalog/read-counts.ts` (new), `src/domain/read-count.ts` (new, formatting/ranking), `src/services.ts`, `src/cache/book-cache.ts`; tests in `tests/unit/` | dev |
| A2 Card count line | `src/ui/library/BookCard.tsx`, `src/ui/library/library-model.ts` (`reads` on `CardModel`), `src/ui/library/LibraryPage.tsx` (pass counts) | dev |
| A3 Order + hot row | `src/ui/library/library-model.ts` (`SortMode 'reads'`, `hotCards`), `src/ui/library/library-state.ts`, `src/ui/library/FilterPanel.tsx`, `src/ui/library/LibraryPage.tsx` (hot row, rank snapshot), `src/ui/library/HotRow.tsx` (new) | dev |
| E2E | `tests/e2e/r2-mock.ts` (serve `/counts.json`, record `r=1`), `tests/e2e/library.spec.ts` or new `tests/e2e/read-counter.spec.ts` | dev/QA |
| Chore | `public/robots.txt` (new) | dev |
| Owner by hand | `wrangler d1 create`, paste `database_id`, `d1 migrations apply --remote`, `worker:deploy` ([playbook](/knowledge/playbooks/deploy-r2-worker.md)) | owner |

A2 and A3 both touch `LibraryPage.tsx` and `library-model.ts`: run them in sequence (A2 first).
Phases: P1 = W1 + Chore (+ owner steps), P2 = A1 + A2, P3 = A3.

## Data model and migration

- D1: `worker/migrations/0001_read_counts.sql` — schema in [read-counts](/knowledge/data/read-counts.md).
- `worker/wrangler.toml` gains:

```toml
[[d1_databases]]
binding = "COUNTS"
database_name = "tu-truyen-counts"
database_id = "REPLACE_WITH_ID_FROM_wrangler_d1_create"   # owner fills in after `wrangler d1 create`
migrations_dir = "migrations"
```

- Dexie: unchanged schema (v5). New `settings` row `readCounts` (`ReadCountsValue`, see data doc).
  Not in backup export, not in the outbox.

## Contracts

### Worker (`worker/src/counter.ts`, no Cloudflare globals)

```ts
/** Structural subset of D1Database. */
export interface D1Like {
  prepare(sql: string): { bind(...v: unknown[]): { run(): Promise<unknown>; all<T>(): Promise<{ results: T[] }> } }
}
export interface CounterStore {
  increment(bookId: string, now: number): Promise<void>
  all(): Promise<Record<string, number>>   // only n > 0
}
export function d1Counter(db: D1Like): CounterStore
/** Passes `body` through; calls `onDone` once only if the stream is read to the end (not on cancel/error). */
export function countOnComplete(body: ReadableStream<Uint8Array>, onDone: () => void): ReadableStream<Uint8Array>
```

### Worker (`worker/src/handler.ts`)

- `Env` gains `COUNTS?: D1Like` (optional: existing tests and an unbound deploy keep working).
- `isPublicKey` adds `counts.json`. `GET/HEAD /counts.json`: edge cache (`cache.match` on
  `${url.origin}/counts.json`), miss → `d1Counter(env.COUNTS).all()` →
  `200 {"schema":1,"counts":{…}}`, `Content-Type: application/json; charset=utf-8`,
  `Cache-Control: public, max-age=300`, CORS `*`, then `cache.put`. `COUNTS` missing or throws →
  `503`, `Cache-Control: no-store`, CORS `*`. OPTIONS/405 like the other public keys.
- Counting in `publicGet`, after the response is known (edge hit or `serveObject`):
  counted iff `req.method === 'GET'`, `url.searchParams.get('r') === '1'`, key matches
  `books/<slug>/<slug>.epub`, `res.status === 200`, `env.COUNTS` set. Then return
  `new Response(countOnComplete(res.body, () => ctx.waitUntil(store.increment(slug, Date.now()).catch(() => {}))), res)`.
  `cache.put` keeps using `res.clone()` taken **before** wrapping. `r=1` with `download=1`
  follows the same rule. Everything else is unchanged.

### App

```ts
// src/source/r2-source.ts — BookSource
epubUrl(b, opts?: { count?: boolean }): string          // count → appends `&r=1`
fetchBook(b, opts?: { onProgress?; signal?; count?: boolean }): Promise<Blob>  // count → `&r=1` + cache: 'no-store'
fetchCounts(): Promise<Record<string, number>>          // GET `${base}/counts.json`, cache 'no-cache';
                                                        // non-200 / bad JSON → SourceError; keeps only finite ints > 0

// src/catalog/read-counts.ts
export const READ_COUNTS_KEY = 'readCounts'
export interface ReadCountsValue { fetchedAt: number; counts: Record<string, number>; bumps: Record<string, { n: number; at: number }> }
export async function refreshReadCounts(deps: { db: AppDB; source: BookSource | null; now?: () => number }): Promise<void>  // never throws
export async function bumpReadCount(db: AppDB, bookId: string, now?: number): Promise<void>  // never throws
export function shownCounts(v: ReadCountsValue | undefined, now: number): Record<string, number> | undefined  // undefined = never fetched

// src/domain/read-count.ts
export function formatReads(n: number): string          // 1234 → "1.234 lượt đọc"; pure, no Intl
export const HOT_LIMIT = 10
```

- `src/cache/book-cache.ts`: `download()` gets `count: boolean`; `getBookFile` passes `true`
  and, after the blob is stored, `await bumpReadCount(db, id)`; `runRefresh` passes `false`.
- `src/services.ts`: `onSynced: () => { void refreshStale(cacheDeps); void refreshReadCounts({ db, source }) }`.
  Catalog sync code and its error status are untouched (AC11).
- `src/ui/library/library-model.ts`: `CardModel.reads?: number`; `SortMode = 'newest' | 'az' | 'reads'`;
  `buildCards(books, files, progress, filters, counts?: { shown?: Record<string, number>; rank?: Record<string, number> })`
  — `reads` from `shown`, the `'reads'` order from `rank` (n desc, `modifiedTime` desc, title, id);
  `hotCards(cards: CardModel[], rank: Record<string, number> | undefined, limit = HOT_LIMIT): CardModel[]`
  — rank > 0, same tie-break, at most `limit`.
- `LibraryPage.tsx`: `useLiveQuery` on `db.settings.get(READ_COUNTS_KEY)` joins the `loaded` gate.
  Rank snapshot (`useState`) is set from `shownCounts` on mount, on `listKey` change, when a
  refresh-button sync resolves, and when it is still empty and counts arrive. Hot row =
  `hotCards(cards, rank)` rendered by `HotRow` between "Đọc tiếp" and the recent rows, shown
  whenever it is non-empty (filters included). `mainCards`, `recent`, `continueIds`, `listKey`
  and every `useIncrementalList` call stay as they are.

## Failure and offline behaviour

| situation | behaviour |
|---|---|
| offline | no fetch; last `readCounts` shown; order and hot row use it (AC10) |
| never fetched | `shownCounts` undefined → no count line, no hot row, "Đọc nhiều" = newest order |
| `counts.json` 503 / network error / bad JSON | silent, keep last value, no toast, catalog status unaffected (AC11) |
| D1 down during a download | download unaffected; that read is lost |
| download cancelled / fails | stream not finished → no increment; no local bump (AC4) |
| server total lags (edge cache ≤ 5 min) | bump keeps the shown value from dropping for ≤ 10 min |
| book removed from catalog | its count is ignored (only catalog books are cards) |

## Risks

- **Completion ≠ received**: the Worker sees the stream end when the last bytes leave it; a
  reader cancelling in the last few KB may still count. Accepted (best effort).
- **Owner steps gate P1**: deploying the Worker with the placeholder `database_id` fails.
  The owner runs the D1 steps first; agents never run wrangler against production.
- **Order of release**: Worker first, then app. An app shipped first shows no counts (503 path), no harm.
- **Free tier**: Worker requests (100k/day) are shared with catalog/cover traffic; D1 cost is
  one write per download and ≤ 1 full read per 5 min per edge location.
- **Edge cache key with `r=1`**: counted and uncounted fetches are separate cache entries; one
  extra R2 read per book version. Fine.
- **`cache: 'no-store'`** downloads always come over the network (edge); no device bandwidth saving on repeats. Accepted.
- **Sort segment width**: three options must fit the 17 rem column and the 20 rem drawer (see ui.md).
- **Unarchived specs**: deltas for `library`/`catalog`/`worker` are MODIFIED against specs that
  are not in `openspec/specs/` (known debt); TL writes them as ADDED requirements where no main spec exists.

## Test strategy

- Worker unit (`tests/worker/`, node env, `FakeD1`): `worker.count.download` (full read → +1),
  `.cancel` (reader cancels → 0), `.edge-hit` (+1 on a cached hit), `.no-flag` (no `r=1` → 0),
  `.range` (206 → 0), `.head`, `.not-modified`, `.not-found`, `.cover`, `.catalog` (→ 0),
  `.d1-error` (download still 200), `worker.counts.json` (shape, headers, cached 300 s, n > 0 only),
  `worker.counts.unbound` (503 no-store).
- App unit: `r2-source` (`r=1` + `no-store` only when `count`), `read-counts` (`.offline`,
  `.resync`: refresh after sync replaces counts; bump survives a stale server value; bump expiry),
  `book-cache` (user path bumps, `refreshStale` doesn't, abort doesn't), `library-model`
  (`'reads'` order and ties, `hotCards` with filters, ≤ 10, empty), `formatReads`, `BookCard`
  (line hidden at 0, reserved height), `FilterPanel` (3 options), `LibraryPage` (hot row position,
  hidden when empty, filters apply, paging counts unchanged, no reshuffle on a background update).
- E2E (needed: `src/ui/library/**` changes): `library.read-count.layout.narrow` / `.layout.wide`
  (count line + hot row, no horizontal page overflow at 375 and 1280), `library.hot.filter`,
  `library.sort.reads`, `library.read-count.offline`, `library.read-count.download` (Tải sends
  `r=1`, card shows +1), `library.read-count.unavailable` (`counts.json` 503 → reading works),
  `app-shell.robots` (`/robots.txt` served). Pre-existing reader/resume e2e failures don't gate.
- Worktree rule: e2e rebuilds `docs/`; task worktrees never stage or commit `docs/`
  (`.claude/orchestra.md` → Test conventions).
