---
type: Architecture
title: As-is architecture
description: Modules, data stores, key flows, cross-origin requests, TTS internals, tests, known debt and work in progress of Tủ truyện Fiddle as of 2026-12-11 (main@050bb7f, v1.2.0), each fact pointing at a file.
tags: [architecture, as-is]
status: draft
generated: { by: claude-opus-5-5, at: 2026-12-11T10:00:00+07:00 }
---

# Parts

| part | where | runs on |
|---|---|---|
| Reader PWA | `src/`, `index.html`, `vite.config.ts` | GitHub Pages, `main /docs`, https://ebook.fiddle.vn/ (version from `package.json`, 1.2.0, injected as `__APP_VERSION__`) |
| Book Worker | `worker/src/handler.ts` (pure, routing), `worker/src/counter.ts`, `worker/src/listens.ts`, `worker/src/tally.ts`, `worker/src/index.ts` (CF glue: `fetch` + `scheduled` prune, cron `10 20 * * *`), `worker/wrangler.toml`, `worker/migrations/0001..0003` | Cloudflare Worker `tu-truyen` on custom domain **https://r2.fiddle.vn** (`wrangler.toml` `routes`, since v1.1.1), R2 bucket `tu-truyen` (binding `BOOKS`), D1 `tu-truyen-counts` (binding `COUNTS`) |
| Deployer | `deployer/`, `vite.deployer.config.ts`; tabs Tải lên / Đã đăng / Thống kê (`deployer/src/app.tsx`; open-failure details in `deployer/src/ui/SiteOverview.tsx`, `deployer/src/site-summary.ts`) | owner's machine only, `npm run deployer` on http://localhost:5174 |
| Apps Script | `scripts/apps-script/` | Google Sheet behind the story-request Form ([playbook](/playbooks/sheet-dedupe.md)) |

# Reader PWA modules (`src/`)

- `main.tsx`, `app.tsx`, `router.ts` (hash routes: library, `read/<id>`, `book/<id>` or `truyen/<id>`, settings, request, `policy` — `src/ui/policy/PolicyPage.tsx`, no page view counted), `pwa.ts` (SW prompt), `services.ts` (wiring), `config.ts` (`VITE_*` env), `changelog.ts` ("Có gì mới" popup).
- `source/r2-source.ts` — Worker client: `catalog.json` (entries may carry `sourceLang`), `counts.json`, cover and EPUB URLs (`?v=<md5>`).
- `catalog/` — catalog sync into Dexie `books` ([decision 0005](/decisions/0005-full-catalog-local-search.md)); `read-counts.ts`.
- `cache/book-cache.ts` — EPUB blobs in `bookFiles`; both "Đọc" and "Tải" fetch the EPUB through the Worker.
- `reader/` — foliate-js adapter ([0003](/decisions/0003-foliate-js-reader.md); renders each section in a sandboxed `iframe` `allow-same-origin allow-scripts`, `node_modules/foliate-js/paginator.js`), prefs, restore, media keys, wake lock.
- `progress/` — layered anchor, save scheduler ([Reading position](/domain/reading-position.md)).
- `requests/`, `donate/` — story requests (outbox → Google Form, [0007](/decisions/0007-google-form-write-only-sink.md); optional email field `VITE_REQUEST_ENTRY_EMAIL`, since v1.2.0, [Story request](/domain/story-request.md)), VietQR (QR drawn locally, `donate/qr-png.ts`, `qrcode-generator`).
- `tts/` — on-device TTS ([0010](/decisions/0010-on-device-tts.md)); see "TTS internals" below.
- `stats/` — `listen-queue.ts`, `listen-recorder.ts` ([Listen stats](/domain/listen-stats.md), [0012](/decisions/0012-anonymous-listen-stats-d1.md)); `site-model.ts` (incl. open-failure stages `db|get|adapter|parse|prefs|restore|other`, reasons and guarded `open.fail.detail` signatures), `site-queue.ts`, `site-stats.ts` (singleton `siteStats()`) ([Site analytics](/domain/site-analytics.md), [0013](/decisions/0013-anonymous-site-analytics-d1.md), [0014](/decisions/0014-zero-result-search-terms.md)).
- `sync/` — outbox + sync engine; adapters local-only and form (`sync/form-adapter.ts`) ([0001](/decisions/0001-no-backend-local-first.md)).
- `data/backup.ts` — JSON export/import. `domain/` — slug, title, genre, file-name rules, `source-lang.ts` (country labels for the "Quốc Gia" filter), `in-app-browser.ts` (Facebook/Messenger UA → `src/ui/FacebookNotice.tsx`).
- `ui/` — `library/` (LibraryPage, BookSheet, FilterPanel with collapsible searchable lists, 50-per-page `useIncrementalList.ts`), `reader/` (ReaderPage, `useListen.ts`, `ListenBar.tsx`, `AudioSheet.tsx`), `audio/AudioPanel.tsx`, `settings/`, `request/`, `donate/`, `policy/`, `icons/`.

# TTS internals (`src/tts/`)

| file | role |
|---|---|
| `types.ts` | `Engine = BufferEngine (synth → Pcm) \| LiveEngine (speak)`; `Voice.engine: 'tinyvoca' \| 'system'`; voice ids `<engine>:<id>` |
| `engines/index.ts` | `createEngineStore().engineFor(engine)` — `'system'` else lazily one TinyVoca |
| `engines/tinyvoca.ts` + `tinyvoca.worker.ts` | module Web Worker (`new Worker(new URL(...), {type:'module'})`), `onnxruntime-web/wasm`, `numThreads = 1` because Pages sends no COOP/COEP (no SharedArrayBuffer); model/wasm/lexicon transferred in by `postMessage`; vendored G2P `engines/vendor/tinyvoca-g2p.js`; 3 voices `TINYVOCA_VOICES`, 24 kHz |
| `engines/system.ts` | Web Speech API, Vietnamese `localService` voices only |
| `voice-pack.ts` | Cache Storage `tts-voice-pack`: `public/tts/tiny-voca-vi-0.2.2.onnx` (14.3 MB), `public/tts/en-lexicon-0.2.2.txt`, ort `ort-wasm-simd-threaded.wasm` (~13.5 MB, `?url` import); downloaded on demand, same-origin, not precached; `packReady/downloadPack/deletePack/readPack`, `navigator.storage.persist()` |
| `prefs.ts` | `settings['audio.prefs']`; voice validated by regex `^(tinyvoca:[0-2]\|system:.+)$`, default `tinyvoca:1` |
| `player.ts`, `audio-out.ts`, `segment.ts`, `prosody.ts`, `book-text.ts`, `highlight.ts`, `sounds.ts`, `track-repo.ts` | playback (AudioContext + `<audio>` holder), sentence segmentation, music/jingle mixing, Dexie `audioTracks` |
| `listen-session.ts` | `ListenEngine = 'tinyvoca' \| 'system'` (listen stats dimension) |

Engine names are hard-coded in: `types.ts`, `prefs.ts` (regex), `listen-session.ts`, `ui/reader/useListen.ts` (lines ~77, ~178 pack check), `ui/audio/AudioPanel.tsx` (voice list, pack download UI), and the Worker's listen-stats validation (`worker/src/listens.ts:73` rejects any other engine) and D1 `listen_stats.engine`. Build: `vite.config.ts` `worker.format 'es'`, `optimizeDeps.exclude ['foliate-js','onnxruntime-web']`; Workbox precache limit 3 MB and glob `js,css,html,svg,png,webp,woff2,json` (so `.onnx`/`.wasm`/`.txt` are not precached). Tests: `tests/unit/tts-player.test.ts`, `tts-segment.test.ts`, `audio-library.test.tsx`, `listen-*.test.ts`; e2e `tests/e2e/listen.spec.ts`, `listen-stats.spec.ts`.

# Service worker / PWA (`vite.config.ts`)

- `vite-plugin-pwa`, `registerType: 'prompt'` (`src/pwa.ts`), `navigateFallback: 'index.html'`, precache per glob above.
- One runtime cache: `covers` (CacheFirst, cross-origin `/books/<slug>/cover.jpg`, 3000 entries, 1 year, opaque allowed).
- No response-header control: GitHub Pages serves `docs/` with its own headers; `index.html` has no CSP/COOP/COEP meta.

# Cross-origin requests made by the reader app

| target | what | how | file |
|---|---|---|---|
| `https://r2.fiddle.vn` (`VITE_R2_BASE_URL`) | `catalog.json`, `counts.json` | `fetch`, CORS (`Access-Control-Allow-Origin: *`) | `src/source/r2-source.ts`, `src/catalog/read-counts.ts` |
| same | `books/<slug>/<name>.epub?v=` (Range, `?download=1`) | `fetch`, CORS | `src/source/r2-source.ts`, `src/cache/book-cache.ts` |
| same | `books/<slug>/cover.jpg` | `<img>` without `crossorigin` (no-cors), SW `covers` cache | `src/ui/library/CoverImage.tsx`, `vite.config.ts` |
| same | `POST /listens`, `POST /tally` | `fetch` JSON (CORS preflight) + `navigator.sendBeacon` on pagehide | `src/stats/listen-queue.ts`, `src/stats/site-queue.ts`, endpoints built in `src/main.tsx` |
| `https://docs.google.com/forms/d/e/<id>/formResponse` | story request, error report | `fetch` `mode: 'no-cors'` POST | `src/sync/form-adapter.ts` |
| `https://static.cloudflareinsights.com/beacon.min.js` | CF Web Analytics script (+ its own beacon POSTs to Cloudflare) | `<script defer>` injected at build only if `VITE_CF_BEACON_TOKEN` | `vite.config.ts` `cfBeaconPlugin` |

Nothing else: TTS pack, fonts, icons and foliate-js are same-origin; QR is generated locally; share uses `navigator.share`. The Worker sends no `Cross-Origin-Resource-Policy` header (`worker/src/handler.ts` `CORS_PUBLIC`). Admin routes (`/admin/**`, origin `ADMIN_ORIGINS`) are deployer-only.

# Data stores

- IndexedDB `ebook`, Dexie schema **v8** (`src/db/db.ts`): `settings`, `outbox`, `books` (optional `sourceLang`, no schema bump), `bookFiles`, `progress`, `storyRequests`, `audioTracks` (v6), `listenQueue` (v7), `siteQueue` (v8; `settings['stats.user']` dates); `covers` dropped in v4. Docs: [books](/data/books.md), [bookFiles](/data/book-files.md), [progress](/data/progress.md), [storyRequests](/data/story-requests.md), [audioTracks](/data/audio-tracks.md), [listenQueue](/data/listen-queue.md), [siteQueue](/data/site-queue.md).
- Cache Storage: Workbox precache, `covers`, `tts-voice-pack`.
- R2 bucket: `catalog.json`, `books/<slug>/{metadata.json,cover.jpg,<slug>.epub}` ([R2 source](/domain/r2-source.md)). D1 `tu-truyen-counts`: `read_counts` ([0009](/decisions/0009-anonymous-read-counter-d1.md), [doc](/data/read-counts.md)), `listen_stats` (migration 0002, [0012](/decisions/0012-anonymous-listen-stats-d1.md)), `site_stats` (migration 0003, kept 365 days, [0013](/decisions/0013-anonymous-site-analytics-d1.md); event `open.fail.detail` stored there, no new migration).

# Worker API (`worker/src/handler.ts`)

- Public, CORS `*`, GET/HEAD/OPTIONS: `catalog.json`, `books/**`. EPUB supports Range (206) and `?download=1`. GET with `?v=`, no Range, no `download=1` is edge-cached.
- Public D1 routes: `GET /counts.json`, `POST /listens` (`worker/src/listens.ts`), `POST /tally` (`worker/src/tally.ts`: open reasons incl. `quota|idb|adapter|restore`, ≤ 10 guarded `open.fail.detail` items per request).
- Admin `/admin/**` (bearer `ADMIN_TOKEN`, origins `ADMIN_ORIGINS`): list, `PUT`/`DELETE /admin/<key>`, `GET /admin/listen-stats`, `GET /admin/site-stats` (adds `openFailDetails` top 100).

# Key flows

1. Start → `catalog.json` (no-cache) → Dexie `books` → library grid, local search/filter (genre, Quốc Gia = `sourceLang`)/sort.
2. Đọc/Tải → EPUB GET → `bookFiles` → reader; progress saved locally via outbox. In the Facebook in-app browser a notice replaces it (`FacebookNotice.tsx`).
3. Publish (owner) → deployer parses EPUB, uploads via admin API, rewrites `catalog.json` ([playbook](/playbooks/publish-books.md)).
4. Listen → `useListen` → engine store → player → listen recorder → `listenQueue` → `POST /listens` → D1 → deployer Thống kê.
5. Site analytics → `siteStats()` → `siteQueue` → `POST /tally` → D1 `site_stats` → deployer Thống kê; CF beacon if token set.
6. Release → commit on `main`: `.githooks/pre-commit` auto-bumps the patch version when `src/` is staged and `package.json` version equals HEAD's (`scripts/bump-version.mjs`), then builds into `docs/` and stages it; push. Worker: `npm run worker:deploy` ([playbook](/playbooks/deploy-r2-worker.md)).

# Tests (2026-12-11, main@050bb7f)

- Vitest: 1642 tests in 140 files pass (`npm test`); `npx tsc -b` and `npm run worker:typecheck` clean; `npm run check:okf` 0 errors.
- Playwright: 15 spec files in `tests/e2e/`; last full run 271 passed (2026-12-08); not re-run for this refresh. `report-library.spec.ts:139` (mobile) flaky.

# Known debt

- Five old changes in `openspec/changes/` stay unarchived (MODIFIED deltas target missing requirements); main specs: app-shell, audiobook, catalog, error-report, library, listen-stats, site-analytics, sync, worker.
- The 13 commits after 75b367f (policy page, Facebook notice, open-failure tracker, `sourceLang` filter, request email, R2 domain switch, version tooling) went in without change folders or specs; knowledge has only `domain/story-request.md` and `domain/r2-source.md` (base URL) updated. Not documented: `open.fail.detail` in [Site analytics](/domain/site-analytics.md)/[siteQueue](/data/site-queue.md), `sourceLang` in [books](/data/books.md), policy route in `ui/`.
- `scripts/bump-version.mjs` docstring says it validates `changelog.ts` for minor/major; it does not. The pre-commit auto-bump only fires on commits made on `main` (a `git merge` commit runs no pre-commit; fast-forward runs no hook), so orchestra merges are not auto-bumped. `.agents/rules/webapp-version.md` (Vietnamese) requires a minor bump + `CHANGELOG` entry per feature.
- `knowledge/playbooks/deploy-r2-worker.md` and decision 0008 still describe `*.workers.dev`.
- `npm run test:e2e` overwrites `docs/` with a test build (`r2.test`); post-merge autobuild rewrites `docs/` (intended). No linter.
- Motion tokens only in new code ([Motion](/ui/motion.md)); add-site-analytics(-p2) debt as before: best-effort `pagehide` beacons, first batch may wait 5 min, SW not proven to skip the CF beacon, books-table ties by slug, crowded hour labels, CSV buttons below tables.

# In progress

- Untracked `openspec/changes/add-vieneu-voices/` (proposal only) — fails `openspec validate --all --strict`.
- Owner-pending (unchanged): add-audiobook-tts task 1.7 (real-device voice test); confirm one real error report reaches the form; optional rate-limit rule on `/listens` + `/tally`.
