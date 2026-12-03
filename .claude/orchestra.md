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
- Local-first: user data only in IndexedDB via Dexie (`src/db/db.ts`, db `ebook`, schema v5).
  Decision `knowledge/decisions/0001-no-backend-local-first.md` — no server database, narrowed
  by 0008 (R2 Worker, `worker/`) and 0009 (anonymous per-book read counter in D1, draft). Any other server-side store needs its own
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

## Commands (run from the repo root or a worktree)
| purpose | command |
|---|---|
| install deps | `npm ci` (`prepare` sets `core.hooksPath .githooks`) |
| typecheck | `npx tsc -b` (app + node configs) and `npm run worker:typecheck` |
| unit tests (all) | `npm test` (vitest; `pretest` regenerates `tests/fixtures/` via `scripts/make-fixtures.mjs`) — 648 tests, 63 files, ~6 s |
| unit tests, capped workers | `node scripts/make-fixtures.mjs && npx vitest run --maxWorkers=2` |
| single test file | `npx vitest run <file>` (fixtures must exist: run `node scripts/make-fixtures.mjs` once in a fresh worktree) |
| lint | none (no linter configured) |
| e2e | `npm run test:e2e` (Playwright, projects `mobile` 375x812 and `desktop` 1280x800) |
| e2e ports | 4173 (app: `npm run build` + `vite preview`), 5174 (deployer dev server); both `reuseExistingServer: false` — stop a running `npm run deployer` first |
| build | `npm run build` → `docs/` (tsc -b, vite build, `scripts/postbuild.mjs` writes `docs/404.html`, `docs/.nojekyll`) |
| main check (after each merge) | read `.autobuild/status.json` (post-merge hook runs orchestra autobuild: npm test, openspec validate --all --strict, OKF check, build); by hand: `npm test && npx tsc -b && npm run worker:typecheck && npx openspec validate --all --strict && npm run check:okf` |
| deploy | app: `npm run deploy` (test + build) then commit on `main` (pre-commit rebuilds and stages `docs/`) and `git push origin main`; worker: `npm run worker:typecheck && npx vitest run tests/worker && npm run worker:deploy` |
| OKF check | `npm run check:okf` |
| spec validate | `npx openspec validate <id> --strict` / `--all --strict` |

## Artifacts (where each role writes)
| artifact | path | validate |
|---|---|---|
| BR (PO) | `openspec/changes/<id>/proposal.md` | `npx openspec validate <id> --strict` |
| phases / roadmap (PO) | `.orchestra/state.md` (git-ignored) | — |
| EA (SA) | `openspec/changes/<id>/design.md` (+ `ui.md` for UI changes) | `npx openspec validate <id> --strict` |
| decisions (SA) | `knowledge/decisions/NNNN-<slug>.md` (next: 0011) | `npm run check:okf` |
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

## Known debt (owner, 2026-12-01)
- Five older OpenSpec changes stay unarchived in `openspec/changes/`. Main specs hold `sync` and,
  since add-read-counter (archived 2026-12-01), read-counter-only `app-shell`, `catalog`, `library`,
  `worker`; the old changes' MODIFIED deltas target requirements not in them, so archive refuses
  them. New changes: deltas against these capabilities may only MODIFY requirements that exist
  there; otherwise ADD. Owner has not decided; leave as is.
- Owner-pending: D1 setup + Worker deploy for the read counter (`knowledge/playbooks/deploy-r2-worker.md`).
- Owner-pending: add-audiobook-tts task 1.7 (listen to the voices; real Android + iPhone test: screen lock, speed, heat). Archived 2026-12-03 with it open.

## Test conventions
- Scenario IDs `<capability>.<behavior>.<variant>`; test names contain them (`openspec/config.yaml`).
- Data-writing requirements need `.offline` and `.resync` scenarios; UI requirements need
  `.layout.narrow` and `.layout.wide`.
- Unit: vitest + jsdom + fake-indexeddb + @testing-library/preact (`tests/setup.ts`); app tests in
  `tests/unit/`, deployer in `tests/deployer/`, Worker in `tests/worker/` (fake bucket).
- E2E (`tests/e2e/`) for anything under `src/ui/**`, routing, service worker/offline, or the
  deployer UI. R2 is mocked by `tests/e2e/r2-mock.ts` (`VITE_R2_BASE_URL=https://r2.test`).
- Known debt (owner, 2026-12-01): failing e2e in `tests/e2e/reader.spec.ts` and
  `tests/e2e/resume.spec.ts` (22 reported) are pre-existing on `main` and do NOT gate merges. Any
  other e2e failure does. (Count unverified: port 5174 was held by the owner's deployer.)
- docs/ rule (owner, 2026-12-01): autobuild after a merge to `main` overwrites `docs/` in the main
  working tree — intended, `vite.config.ts` keeps `outDir: 'docs'` (OUT_DIR is ignored on purpose).
  Agents in task worktrees (TL/dev/QA) never edit, stage or commit `docs/`. `npm run test:e2e`
  rebuilds `docs/` with the test env (`r2.test`); after it, restore the worktree with
  `git checkout -- docs` and delete the new untracked `docs/assets/*` before committing.

## Deploy
- how: build locally into `docs/`; `.githooks/pre-commit` runs `npm run build` and `git add docs`
  on every commit to `main` (abort on failure). Push `main`; GitHub Pages serves `main /docs`.
  Custom domain via `CNAME` (repo root) and `public/CNAME` → `docs/CNAME`. `docs/.nojekyll` and
  `docs/404.html` from postbuild. `docs/robots.txt` missing — owner approved adding it as a dev
  task in `add-read-counter`'s plan (TL: `public/robots.txt`, allow all crawlers).
  Only `main` may be pushed (`.githooks/pre-push`).
- Worker: `npm run worker:deploy` (wrangler, `worker/wrangler.toml`, name `tu-truyen`, R2 binding
  `BOOKS` → bucket `tu-truyen`, D1 binding `COUNTS` → `tu-truyen-counts` (from add-read-counter, decision 0009), var `ADMIN_ORIGINS=http://localhost:5174`, secret `ADMIN_TOKEN`).
  Deploy the Worker before an app release that depends on new Worker routes.
  Owner-only, by hand (agents never run wrangler against production): `wrangler d1 create`,
  pasting `database_id` into `worker/wrangler.toml`, `wrangler d1 migrations apply --remote`,
  `wrangler secret put`, `npm run worker:deploy` — steps in `knowledge/playbooks/deploy-r2-worker.md`.
- playbook: `knowledge/playbooks/deploy.md`,
  `knowledge/playbooks/deploy-r2-worker.md`, `knowledge/playbooks/publish-books.md`
- site URL to check: https://ebook.fiddle.vn/ (SW active, library loads from the Worker)
- preconditions: `npm test` green, owner confirms, `.env.local` has the production
  `VITE_R2_BASE_URL` and donate/request vars (template `.env.example`); `wrangler login` for Worker.
