---
type: Architecture
title: As-is architecture
description: Modules, data stores, key flows, tests, known debt and work in progress of Tủ truyện Fiddle as of 2026-12-01, each fact pointing at a file.
tags: [architecture, as-is]
status: draft
generated: { by: claude-opus-5-5, at: 2026-12-01T08:30:00+07:00 }
---

# Parts

| part | where | runs on |
|---|---|---|
| Reader PWA | `src/`, `index.html`, `vite.config.ts` | GitHub Pages, `main /docs`, https://ebook.fiddle.vn/ |
| Book Worker | `worker/src/handler.ts` (pure), `worker/src/index.ts` (CF glue), `worker/wrangler.toml` | Cloudflare Worker `tu-truyen`, R2 bucket `tu-truyen` (binding `BOOKS`) |
| Deployer | `deployer/`, `vite.deployer.config.ts` | owner's machine only, `npm run deployer` on http://localhost:5174 |
| Apps Script | `scripts/apps-script/` | Google Sheet behind the story-request Form ([playbook](/playbooks/sheet-dedupe.md)) |

# Reader PWA modules (`src/`)

- `main.tsx`, `app.tsx`, `router.ts` (hash routes: library, `read/<id>`, `book/<id>`, settings, request), `pwa.ts` (SW prompt), `services.ts` (wiring), `config.ts` (`VITE_*` env).
- `source/r2-source.ts` — Worker client: `catalog.json`, cover and EPUB URLs (`?v=<md5>`).
- `catalog/` — catalog sync into Dexie `books` ([decision 0005](/decisions/0005-full-catalog-local-search.md)).
- `cache/book-cache.ts` — EPUB blobs in `bookFiles`; both "Đọc" and "Tải" fetch the EPUB through the Worker.
- `reader/` — foliate-js adapter ([0003](/decisions/0003-foliate-js-reader.md)), prefs, restore, media keys, wake lock.
- `progress/` — layered anchor, save scheduler ([Reading position](/domain/reading-position.md)).
- `requests/`, `donate/` — story requests (outbox → Google Form, [0007](/decisions/0007-google-form-write-only-sink.md)), VietQR.
- `sync/` — outbox + sync engine; adapters local-only and form ([0001](/decisions/0001-no-backend-local-first.md)).
- `data/backup.ts` — JSON export/import. `domain/` — slug, title, genre, file-name rules.
- `ui/` — `library/` (LibraryPage, BookSheet, FilterPanel, 50-per-page `useIncrementalList.ts`), `reader/`, `settings/`, `request/`, `donate/`, `icons/`.

# Data stores

- IndexedDB `ebook`, Dexie schema **v5** (`src/db/db.ts`): `settings`, `outbox`, `books`, `bookFiles`, `progress`, `storyRequests`; `covers` dropped in v4. Docs: [books](/data/books.md), [bookFiles](/data/book-files.md), [progress](/data/progress.md), [storyRequests](/data/story-requests.md).
- R2 bucket: `catalog.json`, `books/<slug>/{metadata.json,cover.jpg,<slug>.epub}` ([R2 source](/domain/r2-source.md)). No server database exists.

# Worker API (`worker/src/handler.ts`)

- Public, CORS `*`, GET/HEAD/OPTIONS: `catalog.json`, `books/**`. EPUB supports Range (206) and `?download=1` (attachment name). GET with `?v=`, no Range, no `download=1` is stored in the edge cache — the Worker still runs on a cache hit.
- Admin `/admin/**` (bearer `ADMIN_TOKEN`, origins `ADMIN_ORIGINS`): `GET /admin/list`, `PUT`/`DELETE /admin/<key>` — used by `deployer/src/admin-client.ts`.

# Key flows

1. Start → `catalog.json` (no-cache) → Dexie `books` → library grid, local search/filter/sort.
2. Đọc/Tải → EPUB GET `books/<id>/<name>?v=<md5>` → `bookFiles` → reader; progress saved locally via outbox.
3. Publish (owner) → deployer parses EPUB, uploads via admin API, rewrites `catalog.json` ([playbook](/playbooks/publish-books.md)).
4. Release → commit on `main`; `.githooks/pre-commit` builds into `docs/`; push. Worker: `npm run worker:deploy` ([playbook](/playbooks/deploy-r2-worker.md)).

# Tests (2026-12-01)

- Vitest: 648 tests in 63 files pass (`tests/unit`, `tests/deployer`, `tests/worker`); `tsc -b` and `worker:typecheck` clean.
- Playwright: 57 tests × 2 projects in `tests/e2e/` (`playwright.config.ts`). Reader and resume specs fail on `main` (owner reports 22; known debt, does not gate merges).

# Known debt

- Only `add-read-counter` is archived: `openspec/specs/` holds `sync` plus read-counter-only `app-shell`, `catalog`, `library`, `worker`; five changes in `openspec/changes/` (`add-ebook-library-reader` 30/31 tasks, task 8.1 open). Their MODIFIED deltas target specs that don't exist, so archive would refuse them.
- Recent features (library sort, recent rows, pages of 50, TOC toggle, wake lock, no text selection, share link) went in without change folders; they live only in `knowledge/ui/*` and `knowledge/log.md`.
- `docs/robots.txt` missing (owner approved; dev task in `add-read-counter`). `npm run test:e2e` overwrites `docs/` with a test-env build (`VITE_R2_BASE_URL=https://r2.test`).
- Post-merge autobuild rewrites `docs/` in the main working tree (`vite.config.ts` ignores `OUT_DIR`) — intended by the owner; worktree agents never touch `docs/`.
- No linter.

# In progress

- `add-read-counter` merged and archived 2026-12-01 (`openspec/changes/archive/2026-12-01-add-read-counter/`); decision [0009](/decisions/0009-anonymous-read-counter-d1.md). Worker + D1 owner steps pending ([playbook](/playbooks/deploy-r2-worker.md)).
