# Orchestra project profile

Every orchestra agent reads this file first. It is the ONLY place for project-specific facts:
the agents and the default stack (`~/.claude/skills/orchestra/references/pwa-stack.md`) are
generic. Write here only what is specific to this project or overrides a default (with the
decision that allows it). The SA fills it in during discovery; the owner approves it.

## Project
- name: Tủ truyện Fiddle (package name `app`; repo `ebook`)
- what it is / who uses it: Vietnamese EPUB library PWA. Readers browse a catalog served from a
  Cloudflare R2 bucket via a Worker, download EPUBs or read them in-app (foliate-js), offline,
  with resume; donate (VietQR) and story requests (Google Form). The owner publishes books with
  a local deployer app. See `knowledge/product/overview.md`, `knowledge/product/architecture.md`.
- status: running (since 2026-11-23, live at https://ebook.fiddle.vn/)

## Stack and hard constraints
- Preact 11 + `@preact/signals`, Vite 8, TypeScript strict (tsc 7), Tailwind v4, Dexie 4,
  vite-plugin-pwa (Workbox, `registerType: 'prompt'`), hash routing (`src/router.ts`).
- Local-first: user data only in IndexedDB via Dexie (`src/db/db.ts`, db `ebook`, schema v8).
  Decision `knowledge/decisions/0001-no-backend-local-first.md` — no server database, narrowed
  by 0008 (R2 Worker, `worker/`) and 0009 (anonymous per-book read counter in D1) 0012 (anonymous per-day listen stats in the same D1), 0013/0014 (anonymous site analytics in the same D1). Any other server-side store needs its own
  decision first.
- Writes go through the outbox (`src/sync/outbox.ts`, `sync-engine.ts`); offline-first.
- Dexie: never edit an old `version()` block; add `version(n+1)` + `.upgrade()` and record it in
  `knowledge/data/<table>.md`.
- Mobile-first Tailwind; wide layout from `lg`. Icon-first actions (decision 0006, `knowledge/ui/icons.md`).
- Worker code stays pure: `worker/src/handler.ts` takes injected bucket/cache, tested with
  fakes in `tests/worker/`; `worker/src/index.ts` is the only Cloudflare-globals file.
- `VITE_*` vars are inlined into the public build — no secrets there. `R2_SECRET` (deployer
  only) and the Worker `ADMIN_TOKEN` secret must never reach `src/` or `docs/`.
- No new dependencies unless the task names them.
- Hosting is GitHub Pages: no control over response headers, so no COOP/COEP (no `crossOriginIsolated`,
  no SharedArrayBuffer; ort runs `numThreads = 1`, `src/tts/engines/tinyvoca.worker.ts`). Every
  cross-origin request the app makes is listed in `knowledge/product/architecture.md`.
- Versioning: `package.json` `version` is the app version (`__APP_VERSION__`). Feature = minor bump +
  new top entry in `src/changelog.ts`; fix = patch (`node scripts/bump-version.mjs patch|minor`;
  rule `.agents/rules/webapp-version.md`, skill `.agents/skills/webapp/SKILL.md`).

## Commands (run from the repo root or a worktree)
| purpose | command |
|---|---|
| install deps | `npm ci` (`prepare` sets `core.hooksPath .githooks`) |
| typecheck | `npx tsc -b` (app + node configs) and `npm run worker:typecheck` |
| unit tests (all) | `npm test` (vitest; `pretest` regenerates `tests/fixtures/` via `scripts/make-fixtures.mjs`) — 1642 tests, 140 files (2026-12-11, main@050bb7f) |
| unit tests, capped workers | `node scripts/make-fixtures.mjs && npx vitest run --maxWorkers=2` |
| single test file | `npx vitest run <file>` (fixtures must exist: run `node scripts/make-fixtures.mjs` once in a fresh worktree) |
| lint | none (no linter configured) |
| e2e | `npm run test:e2e` (Playwright, projects `mobile` 375x812 and `desktop` 1280x800) |
| e2e ports | 4173 (app: `npm run build` + `vite preview`), 5174 (deployer dev server); both `reuseExistingServer: false` — stop a running `npm run deployer` first |
| build | `npm run build` → `docs/` (tsc -b, vite build, `scripts/postbuild.mjs` writes `docs/404.html`, `docs/.nojekyll`) |
| main check (after each merge) | read `.autobuild/status.json` (post-merge hook runs orchestra autobuild: npm test, openspec validate --all --strict, OKF check, build); by hand: `npm test && npx tsc -b && npm run worker:typecheck && npx openspec validate --all --strict && npm run check:okf` |
| deploy | app: `npm run deploy` (test + build) then commit on `main` (pre-commit auto-bumps patch if `src/` staged and version unchanged, rebuilds and stages `docs/`) and `git push origin main`; worker: `npm run worker:typecheck && npx vitest run tests/worker && npm run worker:deploy` |
| OKF check | `npm run check:okf` |
| spec validate | `npx openspec validate <id> --strict` / `--all --strict` |

## Artifacts (where each role writes)
| artifact | path | validate |
|---|---|---|
| BR (PO) | `openspec/changes/<id>/proposal.md` | `npx openspec validate <id> --strict` |
| phases / roadmap (PO) | `.orchestra/state.md` (git-ignored) | — |
| EA (SA) | `openspec/changes/<id>/design.md` (+ `ui.md` for UI changes) | `npx openspec validate <id> --strict` |
| decisions (SA) | `knowledge/decisions/NNNN-<slug>.md` (next: 0016) | `npm run check:okf` |
| knowledge base (SA) | `knowledge/` (OKF 0.2, index `knowledge/index.md`, log `knowledge/log.md`) | `npm run check:okf` |
| specs (TL) | `openspec/changes/<id>/specs/<capability>/spec.md` | `npx openspec validate <id> --strict` |
| tasks (TL) | `openspec/changes/<id>/tasks.md` (each task: Scenarios, Files, Test command, Done when) | — |
| archive / main specs (SA) | `npx openspec archive <id>` → `openspec/specs/`, `openspec/changes/archive/` | `npx openspec validate --all --strict` |

## Ownership
- SA-only paths (devs never edit): `knowledge/**`, `openspec/specs/**`, `openspec/config.yaml`,
  `openspec/changes/<id>/{design.md,ui.md}`, `src/ui/icons/**` (SVG set), `.claude/orchestra.md`.
- never edit (anyone): `docs/**` by hand (build output, written only by `npm run build` /
  pre-commit on main); `tests/fixtures/**` (generated, git-ignored); old Dexie `version()` blocks;
  `.githooks/*` without owner approval.
- secrets / files never to commit: `.env.local` (and any `*.local`), `worker/.dev.vars`,
  `.wrangler/`, the `ADMIN_TOKEN` / `R2_SECRET` values; `.orchestra/`, `.autobuild/`,
  `.claude/worktrees/` (git-ignored). Task branches/worktrees must never commit `docs/`.

## Known debt (owner, 2026-12-01; refreshed 2026-12-11)
- Five older OpenSpec changes stay unarchived in `openspec/changes/`. Main specs (`openspec/specs/`): app-shell,
  audiobook, catalog, error-report, library, listen-stats, site-analytics, sync, worker (partial for the old capabilities); the old changes' MODIFIED deltas target requirements not in them, so archive refuses
  them. New changes: deltas against these capabilities may only MODIFY requirements that exist
  there; otherwise ADD. Owner has not decided; leave as is.
- D1 migrations 0002–0003 applied and Worker deployed on custom domain `r2.fiddle.vn` (commit messages 879bc09, a54ba1e; unverified by SA).
- add-error-report (archived 2026-12-03): `ReportDialog` sets `aria-invalid`/`aria-describedby` on the Combobox input by a DOM
  effect (the component has no such props). Some Esc/focus unit guards also pass on the old code, so they do not prove the
  fix; the e2e layering tests do.
- Owner-pending: after deploy, send one real error report and confirm it reaches the form (the app cannot see a rejected POST).
- add-listen-stats (archived 2026-12-05): `src/changelog.ts` shows the 1.0.0 notes under "Phiên bản 1.0.1" (not fixed).
  Motion tokens of `knowledge/ui/motion.md` are not in `src/styles/app.css` `@theme`; ui.md follows existing classes (`duration-150`).
- 13 commits after 75b367f (policy page, Facebook notice, open-failure tracker, `sourceLang` filter, request email,
  R2 domain, version tooling) landed on `main` directly without change folders/specs; details in architecture.md.
- Pre-commit auto-bump fires only on commits made on `main`; merge commits and fast-forwards run no pre-commit, so a
  merged change must carry its own version bump (+ changelog entry for a feature) — TL puts it in tasks.
- Owner-pending: add-audiobook-tts task 1.7 (listen to the voices; real Android + iPhone test: screen lock, speed, heat). Archived 2026-12-03 with it open.

## Test conventions
- Scenario IDs `<capability>.<behavior>.<variant>`; test names contain them (`openspec/config.yaml`).
- Data-writing requirements need `.offline` and `.resync` scenarios; UI requirements need
  `.layout.narrow` and `.layout.wide`.
- Unit: vitest + jsdom + fake-indexeddb + @testing-library/preact (`tests/setup.ts`); app tests in
  `tests/unit/`, deployer in `tests/deployer/`, Worker in `tests/worker/` (fake bucket).
- E2E (`tests/e2e/`) for anything under `src/ui/**`, routing, service worker/offline, or the
  deployer UI. R2 is mocked by `tests/e2e/r2-mock.ts` (`VITE_R2_BASE_URL=https://r2.test`).
- E2E last full run on main 2026-12-08 (add-site-analytics-p2: 271 passed; `report-library.spec.ts:139` mobile flaky); not re-run at the 2026-12-11 refresh. Any e2e failure gates merges.
- Overlay history: closing an overlay in-page calls `history.back()`, which is asynchronous; Chromium aborts a
  `page.reload`/`goto` issued before it lands (ERR_ABORTED). After an in-page close, wait with `overlaySettled(page, depth)`
  (`tests/e2e/reader-helpers.ts`) before navigating. Details: `knowledge/ui/app-shell.md`. Never retry-mask.
- No test reaches the real Google Forms: `tests/setup.ts` and `mockR2` block docs.google.com; register recorders after `mockR2`;
  `playwright.config.ts` sets test `VITE_REQUEST_*` / `VITE_REPORT_*` (Vite also reads `.env.local`).
- Worktrees: `wt.sh` symlinks `node_modules` to the main checkout, and Vite then refuses the onnxruntime wasm outside the
  root (settings, reader-page, app suites fail to load). Remove the link (`rm node_modules`, never `rm -rf node_modules/`)
  and run `npm ci` in the worktree.
- docs/ rule (owner, 2026-12-01): autobuild after a merge to `main` overwrites `docs/` in the main
  working tree — intended, `vite.config.ts` keeps `outDir: 'docs'` (OUT_DIR is ignored on purpose).
  Agents in task worktrees (TL/dev/QA) never edit, stage or commit `docs/`. `npm run test:e2e`
  rebuilds `docs/` with the test env (`r2.test`); after it, restore the worktree with
  `git checkout -- docs` and delete the new untracked `docs/assets/*` before committing.

## Deploy
- how: build locally into `docs/`; `.githooks/pre-commit` on every commit to `main`: if `src/` is staged and
  `package.json` version equals HEAD's, runs `scripts/bump-version.mjs patch` and stages `package.json`; then
  `npm run build` and `git add docs` (abort on failure). Push `main`; GitHub Pages serves `main /docs`.
  Custom domain via `CNAME` (repo root) and `public/CNAME` → `docs/CNAME`. `docs/.nojekyll` and
  `docs/404.html` from postbuild. `public/robots.txt` → `docs/robots.txt`.
  Only `main` may be pushed (`.githooks/pre-push`).
- Worker: `npm run worker:deploy` (wrangler, `worker/wrangler.toml`, name `tu-truyen`, R2 binding
  `BOOKS` → bucket `tu-truyen`, D1 binding `COUNTS` → `tu-truyen-counts` (from add-read-counter, decision 0009), var `ADMIN_ORIGINS=http://localhost:5174`, secret `ADMIN_TOKEN`, custom domain `routes = r2.fiddle.vn`, cron prune `10 20 * * *`).
  Deploy the Worker before an app release that depends on new Worker routes.
  Owner-only, by hand (agents never run wrangler against production): `wrangler d1 create`,
  pasting `database_id` into `worker/wrangler.toml`, `wrangler d1 migrations apply --remote`,
  `wrangler secret put`, `npm run worker:deploy` — steps in `knowledge/playbooks/deploy-r2-worker.md`.
- playbook: `knowledge/playbooks/deploy.md`,
  `knowledge/playbooks/deploy-r2-worker.md`, `knowledge/playbooks/publish-books.md`
- site URL to check: https://ebook.fiddle.vn/ (SW active, library loads from https://r2.fiddle.vn)
- preconditions: `npm test` green, owner confirms; `VITE_R2_BASE_URL=https://r2.fiddle.vn` is committed in
  `.env.production`; `.env.local` has donate/request vars (incl. optional `VITE_REQUEST_ENTRY_EMAIL`), `VITE_CF_BEACON_TOKEN` and the four `VITE_REPORT_*` vars (form id, book, chapter, content; without them the report buttons are hidden) (template `.env.example`); `wrangler login` for Worker.
