---
type: Architecture
title: As-is architecture
description: Modules, data stores, key flows, tests, known debt and work in progress of Tủ truyện Fiddle as of 2026-12-05, each fact pointing at a file.
tags: [architecture, as-is]
status: draft
generated: { by: claude-opus-5-5, at: 2026-12-01T08:30:00+07:00 }
---

# Parts

| part | where | runs on |
|---|---|---|
| Reader PWA | `src/`, `index.html`, `vite.config.ts` | GitHub Pages, `main /docs`, https://ebook.fiddle.vn/ |
| Book Worker | `worker/src/handler.ts` (pure, routing), `worker/src/counter.ts`, `worker/src/listens.ts`, `worker/src/index.ts` (CF glue), `worker/wrangler.toml`, `worker/migrations/` | Cloudflare Worker `tu-truyen`, R2 bucket `tu-truyen` (binding `BOOKS`), D1 `tu-truyen-counts` (binding `COUNTS`) |
| Deployer | `deployer/`, `vite.deployer.config.ts`; tabs Tải lên / Đã đăng / Thống kê (`deployer/src/app.tsx`) | owner's machine only, `npm run deployer` on http://localhost:5174 |
| Apps Script | `scripts/apps-script/` | Google Sheet behind the story-request Form ([playbook](/playbooks/sheet-dedupe.md)) |

# Reader PWA modules (`src/`)

- `main.tsx`, `app.tsx`, `router.ts` (hash routes: library, `read/<id>`, `book/<id>`, settings, request), `pwa.ts` (SW prompt), `services.ts` (wiring), `config.ts` (`VITE_*` env).
- `source/r2-source.ts` — Worker client: `catalog.json`, cover and EPUB URLs (`?v=<md5>`).
- `catalog/` — catalog sync into Dexie `books` ([decision 0005](/decisions/0005-full-catalog-local-search.md)).
- `cache/book-cache.ts` — EPUB blobs in `bookFiles`; both "Đọc" and "Tải" fetch the EPUB through the Worker.
- `reader/` — foliate-js adapter ([0003](/decisions/0003-foliate-js-reader.md)), prefs, restore, media keys, wake lock.
- `progress/` — layered anchor, save scheduler ([Reading position](/domain/reading-position.md)).
- `requests/`, `donate/` — story requests (outbox → Google Form, [0007](/decisions/0007-google-form-write-only-sink.md)), VietQR.
- `tts/` — on-device TTS player ([0010](/decisions/0010-on-device-tts.md)); `tts/listen-session.ts` pure listen-session machine. `stats/` — `listen-queue.ts`, `listen-recorder.ts` ([Listen stats](/domain/listen-stats.md), [0012](/decisions/0012-anonymous-listen-stats-d1.md)).
- `sync/` — outbox + sync engine; adapters local-only and form ([0001](/decisions/0001-no-backend-local-first.md)).
- `data/backup.ts` — JSON export/import. `domain/` — slug, title, genre, file-name rules.
- `ui/` — `library/` (LibraryPage, BookSheet, FilterPanel, 50-per-page `useIncrementalList.ts`), `reader/`, `settings/`, `request/`, `donate/`, `icons/`.

# Data stores

- IndexedDB `ebook`, Dexie schema **v7** (`src/db/db.ts`): `settings`, `outbox`, `books`, `bookFiles`, `progress`, `storyRequests`, `audioTracks` (v6), `listenQueue` (v7); `covers` dropped in v4. Docs: [books](/data/books.md), [bookFiles](/data/book-files.md), [progress](/data/progress.md), [storyRequests](/data/story-requests.md), [audioTracks](/data/audio-tracks.md), [listenQueue](/data/listen-queue.md).
- R2 bucket: `catalog.json`, `books/<slug>/{metadata.json,cover.jpg,<slug>.epub}` ([R2 source](/domain/r2-source.md)). D1 `tu-truyen-counts`: `read_counts` ([0009](/decisions/0009-anonymous-read-counter-d1.md), [doc](/data/read-counts.md)), `listen_stats` (migration 0002, [0012](/decisions/0012-anonymous-listen-stats-d1.md), [doc](/data/listen-queue.md)).

# Worker API (`worker/src/handler.ts`)

- Public, CORS `*`, GET/HEAD/OPTIONS: `catalog.json`, `books/**`. EPUB supports Range (206) and `?download=1` (attachment name). GET with `?v=`, no Range, no `download=1` is stored in the edge cache — the Worker still runs on a cache hit.
- Public D1 routes: `GET /counts.json` (read counts), `POST /listens` (anonymous listen-session batches, `worker/src/listens.ts`).
- Admin `/admin/**` (bearer `ADMIN_TOKEN`, origins `ADMIN_ORIGINS`): `GET /admin/list`, `PUT`/`DELETE /admin/<key>`, `GET /admin/listen-stats?from=&to=` — used by `deployer/src/admin-client.ts`. Full table: [R2 source](/domain/r2-source.md).

# Key flows

1. Start → `catalog.json` (no-cache) → Dexie `books` → library grid, local search/filter/sort.
2. Đọc/Tải → EPUB GET `books/<id>/<name>?v=<md5>` → `bookFiles` → reader; progress saved locally via outbox.
3. Publish (owner) → deployer parses EPUB, uploads via admin API, rewrites `catalog.json` ([playbook](/playbooks/publish-books.md)).
4. Listen (TTS) → `useListen` → listen recorder → Dexie `listenQueue` → `POST /listens` → D1 `listen_stats` → deployer Thống kê via `GET /admin/listen-stats` ([Listen stats](/domain/listen-stats.md)).
5. Release → commit on `main`; `.githooks/pre-commit` builds into `docs/`; push. Worker: `npm run worker:deploy` ([playbook](/playbooks/deploy-r2-worker.md)).

# Tests (2026-12-05)

- Vitest: 1020 tests in 89 files pass (`tests/unit`, `tests/deployer`, `tests/worker`); `tsc -b` and `worker:typecheck` clean.
- Playwright: 231 passed, 0 failed over 2 projects in `tests/e2e/` (`playwright.config.ts`, add-listen-stats, 2026-12-05); any failure gates merges.

# Known debt

- Only `add-read-counter` is archived: `openspec/specs/` holds `sync` plus read-counter-only `app-shell`, `catalog`, `library`, `worker`; five changes in `openspec/changes/` (`add-ebook-library-reader` 30/31 tasks, task 8.1 open). Their MODIFIED deltas target specs that don't exist, so archive would refuse them.
- Recent features (library sort, recent rows, pages of 50, TOC toggle, wake lock, no text selection, share link) went in without change folders; they live only in `knowledge/ui/*` and `knowledge/log.md`.
- `docs/robots.txt` missing (owner approved; dev task in `add-read-counter`). `npm run test:e2e` overwrites `docs/` with a test-env build (`VITE_R2_BASE_URL=https://r2.test`).
- Post-merge autobuild rewrites `docs/` in the main working tree (`vite.config.ts` ignores `OUT_DIR`) — intended by the owner; worktree agents never touch `docs/`.
- No linter.
- `src/changelog.ts`: the 1.0.0 notes are shown under the header "Phiên bản 1.0.1" (`package.json` version 1.0.1; the popup header uses the app version, not the entry's). Noted at add-listen-stats archive, not fixed.
- Motion tokens `--dur-*`/`--ease-*` ([Motion](/ui/motion.md)) are not yet in `src/styles/app.css` `@theme`; code uses Tailwind `duration-150` etc. add-listen-stats `ui.md` M1 was aligned to that wording at archive.

# In progress

- `add-listen-stats` merged and archived 2026-12-05 (`openspec/changes/archive/2026-12-05-add-listen-stats/`); owner steps pending: D1 migration 0002 + Worker deploy before the app release ([playbook](/playbooks/deploy-r2-worker.md)).
- `add-read-counter` merged and archived 2026-12-01 (`openspec/changes/archive/2026-12-01-add-read-counter/`); decision [0009](/decisions/0009-anonymous-read-counter-d1.md). Worker + D1 owner steps pending ([playbook](/playbooks/deploy-r2-worker.md)).
