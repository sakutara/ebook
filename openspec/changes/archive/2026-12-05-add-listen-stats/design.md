# Design — add-listen-stats

Read first: [0012](/knowledge/decisions/0012-anonymous-listen-stats-d1.md) (draft until the owner
verifies), [0009](/knowledge/decisions/0009-anonymous-read-counter-d1.md),
[0010](/knowledge/decisions/0010-on-device-tts.md). UI detail for the deployer tab: `ui.md`.

## Context

The TTS player (`src/tts/player.ts`) reports `PlayerStatus` (`idle | loading | playing |
paused | error`) through `onState`; `src/ui/reader/useListen.ts` owns the player session and
ends it in `stop()` (stop button, end of book, `useEffect(() => stop, [p.bookId])`). Audio
prefs (`src/tts/prefs.ts`): `voice` (`tinyvoca:N` | `system:…`), `music`/`jingle` track ids
(`''` = none) and their volumes. The Worker (`worker/src/handler.ts`) is pure with injected
bindings; D1 `COUNTS` holds `read_counts` (`worker/migrations/0001_read_counts.sql`). The app
outbox (`src/sync/*`) drains through Google-Form adapters and drives the visible `SyncBadge`.
Dexie is at v6 (`src/db/db.ts`). The deployer talks to `/admin/*` with a Bearer token
(`deployer/src/admin-client.ts`), tabs in `deployer/src/app.tsx`.

## Goals / Non-goals

Goals: AC1–AC12 of `proposal.md` — count played-audio sessions on the device, deliver them
offline-first and anonymously, aggregate per day in D1, show a summary to the owner only.

Non-goals: anything visible to readers; identity of any kind; exactly-once delivery; rate
limiting; retention/cleanup jobs.

## Decisions (summary; recorded in 0012)

| question | answer |
|---|---|
| reuse `src/sync` outbox? | **No — new Dexie table `listenQueue` + own sender.** The outbox feeds `SyncBadge` (pending/“Ngoại tuyến · N chờ”) → would show stats to readers (breaks AC10); `sync-engine` stops a flush on the first failed op, so a 503 from `/listens` would stall story requests / error reports and set `syncStatus.error`; stats need drop rules (age, cap) that user data must never get. |
| day | device-local `YYYY-MM-DD` of the session's first played moment |
| engine | engine of the voice at the first played moment (`engineOf(prefs.voice)`) |
| music / jingle | `true` if on (`track !== '' && volume > 0`) at **any** played moment of the session |
| delivery | at-least-once via queue (a lost response may double-count one batch); beacon path is at-most-once. Accepted for internal stats. |
| server shape | aggregate rows keyed `(day, book_id, engine, music, jingle)` → `sessions`, `minutes` |
| endpoint origin | same Worker / `VITE_R2_BASE_URL`; no R2 base → recording is off (no queue writes) |

## Module boundaries (TL splits on these)

| part | files | owns |
|---|---|---|
| A. session machine (pure) | `src/tts/listen-session.ts` | time accounting, 30 s / 10 min / 600 min rules, record building |
| B. queue + sender | `src/stats/listen-queue.ts` (new folder) | Dexie `listenQueue` add/drop/cap, `flush()` with backoff, `beacon()` |
| C. recorder glue | `src/stats/listen-recorder.ts`, edits in `src/ui/reader/useListen.ts`, `src/main.tsx` | feeds A from player status/prefs, 10-min timer, `pagehide`, hands records to B |
| D. Dexie v7 | `src/db/db.ts` (new `version(7)` block only) | table `listenQueue` |
| E. Worker ingest + admin read | `worker/src/listens.ts` (pure), `worker/src/handler.ts` (routing), `worker/migrations/0002_listen_stats.sql` | parse/validate/aggregate, D1 upsert, admin query |
| F. deployer | `deployer/src/admin-client.ts` (`listenStats`), `deployer/src/listen-summary.ts` (pure), `deployer/src/ui/StatsTab.tsx`, `deployer/src/app.tsx` (third tab) | fetch, summarise, render |

Order: E first (deployable alone), D → A → B → C, F any time after E. A, E, F have no shared files.

## Contracts

```ts
// A — src/tts/listen-session.ts (no timers, no DOM, no Dexie; `now` = epoch ms injected)
export type ListenEngine = 'tinyvoca' | 'system'
export interface ListenMeta { book: string; engine: ListenEngine; music: boolean; jingle: boolean }
export interface ListenRecord {
  book: string; day: string /* YYYY-MM-DD local */; engine: ListenEngine
  minutes: number /* 1..600 */; music: boolean; jingle: boolean
}
export const MIN_PLAYED_MS = 30_000
export const MAX_PAUSE_MS = 10 * 60_000
export const MAX_MINUTES = 600
export interface ListenSession {
  /** Audio is playing now. Returns the record of a session closed by a > 10 min pause, if it counted. */
  playing(now: number, meta: ListenMeta): ListenRecord | null
  /** Audio not playing (paused, loading, error). Idempotent. */
  halted(now: number): void
  /** Closes the session if halted for > MAX_PAUSE_MS. */
  tick(now: number): ListenRecord | null
  /** Ends the session (stop, end of book, leave, pagehide). Returns its record if it counted. */
  end(now: number): ListenRecord | null
}
export function createListenSession(localDay?: (ms: number) => string): ListenSession
```
Rules: played time accrues only between `playing` and the next `halted`/`end`/`tick`-close;
the pause test uses the time since `halted` (a session closed by a long pause ends at the
`halted` moment). `playing` while already playing only refreshes `music`/`jingle` (OR). A record
exists only when played ≥ 30 000 ms; `minutes = min(600, ceil(playedMs / 60_000))`. After
`end` or a close, the next `playing` opens a new session. `book` must be the catalog slug
(`Book.id`); a non-slug id (pre-v4 Drive id) produces no record.

```ts
// B — src/stats/listen-queue.ts
export interface ListenQueueDeps {
  db: AppDB; endpoint: string /* `${r2Base}/listens` */
  fetch?: typeof fetch; sendBeacon?: (url: string, data: Blob) => boolean
  now?: () => number; online?: () => boolean
}
export interface ListenQueue {
  add(r: ListenRecord): Promise<void>      // drops oldest beyond 500 rows
  flush(): Promise<void>                   // single-flight; never throws
  /** pagehide path: true = handed to the browser, caller must not also add(). */
  beacon(r: ListenRecord): boolean
  start(): void; stop(): void               // online / visibilitychange(visible) → flush; start() flushes once
}
// D — Dexie v7: listenQueue: '++seq, day'  rows: ListenRecord & { seq?: number; createdAt: number }
```
Sender rules: before each batch delete rows whose `day` is older than device-today − 2
(the server would reject them); send oldest first, ≤ 50 per request, `fetch(endpoint,
{ method: 'POST', body: JSON, headers: { 'Content-Type': 'text/plain;charset=UTF-8' } })`.
2xx or 400/413 → delete the sent rows (400/413 can never succeed). 404, 5xx, network error →
keep, stop, retry after 1 min doubling to 30 min (in memory; reset on success). Nothing is
written to `syncStatus`, nothing shown, errors swallowed (dev builds may `console.debug`).

```ts
// C — src/stats/listen-recorder.ts
export interface ListenRecorder {
  status(s: PlayerStatus, meta: ListenMeta, now?: number): void // 'playing' → playing(); 'idle' → end(); else halted()
  end(now?: number): void
  dispose(): void
}
export function createListenRecorder(queue: ListenQueue | null): ListenRecorder
```
The recorder sets a `MAX_PAUSE_MS + 1 s` timer on halt (cleared on play) that calls `tick`,
listens to `window` `pagehide` (→ `end`; record goes to `queue.beacon`, falling back to
`queue.add` when it returns false), and on `visibilitychange` visible calls `tick`. Records
from `playing`/`tick`/`end` (non-pagehide) go to `queue.add` then `queue.flush`. `queue ===
null` (no R2 base) → no-op. `useListen` creates one recorder per hook instance, calls
`status()` from `onState` with meta built from `p.bookId` + `prefsRef.current`, calls `end()`
in `stop()`, and `dispose()` on unmount. `main.tsx` builds the queue from `getR2Config()` and
calls `start()` next to `engine.start()`.

```ts
// E — wire format (POST /listens, body text/plain, ≤ 16 KiB)
{ "v": 1, "sessions": [ { "book": "slug", "day": "2026-12-05", "engine": "tinyvoca",
                          "minutes": 12, "music": true, "jingle": false } ] }   // 1..50 items
// 200 → { "accepted": n, "rejected": m }; 400 bad JSON/shape/0 or >50 items; 413 too big;
// 405 other method; 503 COUNTS unbound or D1 error. All with Access-Control-Allow-Origin: *.
// OPTIONS → 204 (Allow-Methods: POST, OPTIONS; Allow-Headers: Content-Type) for safety.

// worker/src/listens.ts
export interface D1BatchLike extends D1Like { batch(stmts: unknown[]): Promise<unknown> }
export function parseListens(body: string, nowMs: number): { rows: ListenRow[]; rejected: number } | 'bad'
export function listenStore(db: D1BatchLike): {
  add(rows: ListenRow[], nowMs: number): Promise<void>   // groups by key, one db.batch of upserts
  range(from: string, to: string): Promise<ListenRow[]>
}
export interface ListenRow { day: string; book: string; engine: 'tinyvoca' | 'system'
                             music: 0 | 1; jingle: 0 | 1; sessions: number; minutes: number }
```
Validation per item (invalid items counted in `rejected`, valid ones stored): `book` matches
`^[a-z0-9]+(?:-[a-z0-9]+)*$` and ≤ 120 chars; `day` is a real calendar date within
[UTC today − 2, UTC today + 2]; `engine` ∈ {tinyvoca, system}; `minutes` integer 1–600;
`music`/`jingle` booleans; extra keys ignored. Size: reject on `Content-Length` > 16384, and
again if the read text exceeds it. The write is awaited (not `waitUntil`) so 503 is truthful.
Routing: `/listens` is matched in `handle()` before `isPublicKey`; `/admin/listen-stats` is
matched inside `handleAdmin` after auth, before the `ADMIN_KEY` parse (GET only, else 405).

```
GET /admin/listen-stats?from=YYYY-MM-DD&to=YYYY-MM-DD   (Bearer, ADMIN_ORIGINS CORS as today)
  defaults: to = UTC today, from = to − 29 days; from > to or span > 366 days or bad date → 400
  200 → { "from": "...", "to": "...", "rows": ListenRow[] }  ordered by day, book
  503 → COUNTS unbound / D1 error
```

```ts
// F — deployer
AdminClient.listenStats(from?: string, to?: string): Promise<{ from: string; to: string; rows: ListenRow[] }>
// deployer/src/listen-summary.ts (pure)
export function summarize(rows: ListenRow[], titles: Map<string, string>): {
  totals: { sessions: number; minutes: number; musicRatio: number; jingleRatio: number
            engines: Record<'tinyvoca' | 'system', number> }      // ratios by sessions, 0 when none
  perDay: { day: string; sessions: number; minutes: number }[]   // every day in range, zeros filled
  topBooks: { book: string; title: string | null; sessions: number; minutes: number }[] // 10, by minutes desc, ties sessions desc, then slug
}
```

## Data model + migration

`worker/migrations/0002_listen_stats.sql`:
```sql
-- Per-day anonymous listen-session aggregates (decision 0012). No ids, IPs or user agents.
CREATE TABLE IF NOT EXISTS listen_stats (
  day        TEXT    NOT NULL,            -- YYYY-MM-DD, device-local date of the session start
  book_id    TEXT    NOT NULL,            -- slug
  engine     TEXT    NOT NULL,            -- 'tinyvoca' | 'system'
  music      INTEGER NOT NULL,            -- 0 | 1
  jingle     INTEGER NOT NULL,            -- 0 | 1
  sessions   INTEGER NOT NULL DEFAULT 0,
  minutes    INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,            -- epoch ms of the last add
  PRIMARY KEY (day, book_id, engine, music, jingle)
);
```
Upsert: `INSERT … VALUES (?1…?8) ON CONFLICT(day, book_id, engine, music, jingle) DO UPDATE SET
sessions = sessions + excluded.sessions, minutes = minutes + excluded.minutes, updated_at =
excluded.updated_at`. Range read: `SELECT … WHERE day BETWEEN ?1 AND ?2 ORDER BY day, book_id`
(PK prefix index on `day`). `read_counts` untouched. Applied by the owner:
`npx wrangler d1 migrations apply tu-truyen-counts --remote` (from `worker/`).

Dexie: `version(7)` repeats the v6 stores and adds `listenQueue: '++seq, day'`; no upgrade
function (new empty table). Old blocks are not edited.

## Failure / offline behaviour

| situation | behaviour |
|---|---|
| offline | records stay in `listenQueue`; flush on `online`, visible, app start |
| Worker old (404) / `COUNTS` unbound or D1 down (503) / network | rows kept, backoff 1→30 min |
| offline > 2 days | rows older than today − 2 dropped before sending (server window) |
| queue > 500 rows | oldest dropped on `add` |
| app killed without `pagehide` (OS kill, crash) | the running session is lost (accepted; no checkpointing) |
| `pagehide` online | beacon with the one just-ended record; queued backlog waits for next start |
| `pagehide` and beacon refused / missing | `add()` best effort (IndexedDB may not finish) |
| IndexedDB unavailable / quota | `add` fails silently; listening unaffected |
| no `VITE_R2_BASE_URL` | recorder no-op, no table writes |
Any exception inside recorder/queue is caught; the player and reader never see it.

## Privacy

Body holds only the six fields. Worker adds no `console.log` of requests, no IP/UA/CF headers
read on this route; aggregate rows cannot be tied to a session. Cloudflare itself sees the IP
of every request (as for book downloads) — not stored by us. `fetch` sends no credentials
cross-origin (default `same-origin`); `sendBeacon` would send cookies, but the Worker sets none.

## Risks (for the TL / owner)

1. **Spam / write quota**: `/listens` is public and unauthenticated like 0009's counter. A
   script can inflate stats and burn D1 free writes (100k/day, ≤ 50 upserts per request),
   which are **shared with the read counter**. Mitigation available without code: a
   Cloudflare rate-limiting rule on `/listens` (owner, dashboard). Owner question Q1.
2. **±2-day window** drops sessions of readers offline longer than 2 days (they listen offline
   by design). Widening to e.g. −7/+1 costs nothing server-side. Owner question Q2.
3. **Double count** when a POST commits but the response is lost (one batch, ≤ 50 sessions);
   **lost sessions** on OS kill without `pagehide` (iOS). Both accepted for internal use.
4. `playing` status is set per utterance; on `system` engine the status may read `playing`
   while the OS speech queue is stalled — minutes may slightly over-count. Accepted.
5. Background timers are throttled on mobile; the 10-min close is also evaluated lazily on
   the next `playing`/visible, so correctness does not depend on the timer.
6. Deploy order: app before Worker → 404s are kept and retried (no data loss within 2 days),
   so a wrong order is recoverable, but migration 0002 must be applied before the Worker
   receives traffic or every POST is 503.

## Test strategy

Scenario IDs (TL writes them into `specs/listen-stats/spec.md` and a `worker` delta):
- Unit (vitest) A: `listen-stats.session.threshold` (29.9 s → none, 30 s → 1 min),
  `.pause-continues` (≤ 10 min), `.pause-splits` (> 10 min, lazy and tick), `.loading-not-counted`,
  `.cap-600`, `.music-any`, `.day-local-start`, `.non-slug-ignored`.
- Unit B (fake-indexeddb, fake fetch/beacon): `listen-stats.queue.offline-keeps`,
  `.flush-deletes-on-200`, `.drops-on-400`, `.keeps-on-503-404-network` + backoff,
  `.drops-stale-day`, `.cap-500`, `.batch-50`, `.text-plain-no-preflight` (header asserted),
  `.beacon-fallback-add`, `.no-sync-badge` (outbox/`syncStatus` untouched).
- Unit C (fake timers): `listen-stats.recorder.pagehide-beacon`, `.leave-book-ends`,
  `.idle-ends`, `.no-r2-noop`.
- Worker (`tests/worker/`, fake D1 with `batch`): `worker.listens.accept`, `.reject-items`
  (slug, day ±2, engine, minutes), `.bad-body-400`, `.too-large-413`, `.method-405`,
  `.unbound-503`, `.d1-error-503`, `.aggregates-upsert`, `.no-ident-stored`;
  `worker.admin.listen-stats.auth-401`, `.range`, `.bad-range-400`, `.unbound-503`;
  existing read-counter/admin tests stay green.
- Deployer unit: `summarize` (zeros filled, ratios, top-10 ties, unknown slug title null),
  `admin-client.listenStats` (401 → auth error).
- **E2E** (needed: `src/ui/**` + deployer UI): `listen-stats.flush.online` — seed one
  `listenQueue` row, start the app, assert one `POST r2.test/listens` with `text/plain` and
  the row gone; offline start → no request; `listen-stats.no-public-ui` — sync badge text
  unchanged with rows queued; `deployer.stats.layout.narrow` / `.wide` — mocked
  `/admin/listen-stats` renders totals, per-day table, top books. Add `/listens` and
  `/admin/listen-stats` to `tests/e2e/r2-mock.ts`. A real 30 s listen is covered by unit
  tests, not e2e (would need Playwright clock across the TTS pipeline).
