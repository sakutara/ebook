# Tasks — add-listen-stats

Constants that may change after the owner's answers live in one place each: Worker
`LISTEN_DAY_PAST` / `LISTEN_DAY_FUTURE` (`worker/src/listens.ts`, default 2 / 2), app
`LISTEN_DAY_PAST` (`src/stats/listen-queue.ts`, default 2). Changing -7/+1 is a one-line edit.
Deploy order (not a task): migration `0002` applied (`wrangler d1 migrations apply`, owner/devops) and
Worker deployed before the app release. Optional Cloudflare rate-limit rule on `/listens` is a
dashboard step, no code (playbook note for the SA).

## 1. Worker
- [x] 1.1 Ingest module, migration, D1 fake batch
  - Scenarios: worker.listens.validation, worker.listens.day-window, worker.listens.ok, worker.listens.no-identity
  - Files: worker/src/listens.ts, worker/migrations/0002_listen_stats.sql, tests/worker/fake-d1.ts, tests/worker/listens.test.ts
  - Test: `npx vitest run tests/worker/listens.test.ts tests/worker/counter.test.ts`
  - Depends: —
  - UI: —
  - Done when: `parseListens`/`listenStore` pass; fake D1 supports `batch()` and the listen_stats upsert; existing counter tests still green
- [x] 1.2 POST /listens route
  - Scenarios: worker.listens.partial, worker.listens.bad-body, worker.listens.too-big, worker.listens.method, worker.listens.unbound, worker.listens.d1-fail, worker.listens.cors
  - Files: worker/src/handler.ts, tests/worker/listens-route.test.ts
  - Test: `npx vitest run tests/worker`
  - Depends: 1.1
  - UI: —
  - Done when: `/listens` is matched in `handle()` before `isPublicKey`; all statuses and CORS as specified; the write is awaited
- [ ] 1.3 GET /admin/listen-stats
  - Scenarios: worker.admin.listen-stats.ok, worker.admin.listen-stats.defaults, worker.admin.listen-stats.bad-range, worker.admin.listen-stats.auth, worker.admin.listen-stats.method, worker.admin.listen-stats.unbound, worker.admin.listen-stats.before-key
  - Files: worker/src/handler.ts, tests/worker/admin-listen-stats.test.ts
  - Test: `npx vitest run tests/worker && npm run worker:typecheck`
  - Depends: 1.2
  - UI: —
  - Done when: the route sits inside `handleAdmin` after auth and BEFORE the `ADMIN_KEY` check; existing admin tests green

## 2. App core (pure)
- [ ] 2.1 Dexie v7 listenQueue
  - Scenarios: listen-stats.db.v7
  - Files: src/db/db.ts, tests/unit/listen-db-v7.test.ts
  - Test: `npx vitest run tests/unit/listen-db-v7.test.ts tests/unit/db.v5.test.ts`
  - Depends: —
  - UI: —
  - Done when: only a new `version(7)` block is added (old blocks untouched); v6 data survives the upgrade
- [x] 2.2 Listen session machine
  - Scenarios: listen-stats.session.record, listen-stats.session.short, listen-stats.session.cap, listen-stats.session.music-any, listen-stats.session.engine-first, listen-stats.session.non-slug, listen-stats.session.pause-resume, listen-stats.session.pause-long
  - Files: src/tts/listen-session.ts, tests/unit/listen-session.test.ts
  - Test: `npx vitest run tests/unit/listen-session.test.ts`
  - Depends: —
  - UI: —
  - Done when: contract A of design.md holds with injected `now`, no timers or DOM

## 3. App delivery
- [ ] 3.1 Queue and sender
  - Scenarios: listen-stats.queue.offline-keep, listen-stats.queue.flush-ok, listen-stats.queue.bad-request, listen-stats.queue.server-error, listen-stats.queue.drop-old, listen-stats.queue.cap, listen-stats.queue.single-flight, listen-stats.queue.beacon, listen-stats.queue.beacon-fallback, listen-stats.queue.no-identity
  - Files: src/stats/listen-queue.ts, tests/unit/listen-queue.test.ts
  - Test: `npx vitest run tests/unit/listen-queue.test.ts`
  - Depends: 2.1
  - UI: —
  - Done when: contract B holds with injected fetch/beacon/now/online; exports `LISTEN_DAY_PAST`; never touches `syncStatus`
- [ ] 3.2 Recorder
  - Scenarios: listen-stats.recorder.triggers, listen-stats.queue.no-r2
  - Files: src/stats/listen-recorder.ts, tests/unit/listen-recorder.test.ts
  - Test: `npx vitest run tests/unit/listen-recorder.test.ts`
  - Depends: 2.2, 3.1
  - UI: —
  - Done when: status mapping, pause timer, pagehide beacon-then-add, visibility tick and `queue === null` no-op work with fake timers
  - Note: two unmerged deps — becomes ready once one is merged and the other is in its PR
- [ ] 3.3 Wire into useListen and main
  - Scenarios: listen-stats.reader.silent, listen-stats.queue.no-r2
  - Files: src/ui/reader/useListen.ts, src/main.tsx, tests/unit/use-listen-stats.test.tsx, tests/e2e/listen-stats.spec.ts
  - Test: `npx vitest run tests/unit/use-listen-stats.test.tsx && npx playwright test tests/e2e/listen-stats.spec.ts`
  - Depends: 3.2
  - UI: — (no UI; AC10: sync badge and reader unchanged, also when `/listens` answers 503)
  - Done when: one recorder per hook, `end()` in stop, `dispose()` on unmount, queue built from `getR2Config()` and started next to `engine.start()`; e2e proves a 503 shows nothing

## 4. Deployer
- [ ] 4.1 Admin client listenStats
  - Scenarios: listen-stats.client.fetch
  - Files: deployer/src/admin-client.ts, deployer/src/types.ts, tests/deployer/admin-client.test.ts
  - Test: `npx vitest run tests/deployer/admin-client.test.ts`
  - Depends: —
  - UI: —
  - Done when: GET with Bearer, query string, typed result, 401 maps to `AdminError('auth')`
- [ ] 4.2 Summary (pure)
  - Scenarios: listen-stats.summary.totals, listen-stats.summary.per-day, listen-stats.summary.top, listen-stats.summary.empty
  - Files: deployer/src/listen-summary.ts, tests/deployer/listen-summary.test.ts
  - Test: `npx vitest run tests/deployer/listen-summary.test.ts`
  - Depends: —
  - UI: —
  - Done when: `summarize` matches contract F including ordering and zero fill
- [ ] 4.3 Thống kê tab
  - Scenarios: listen-stats.tab.render, listen-stats.tab.not-connected, listen-stats.tab.loading, listen-stats.tab.empty, listen-stats.tab.error, listen-stats.tab.layout, listen-stats.motion.m1
  - Files: deployer/src/ui/StatsTab.tsx, deployer/src/app.tsx, tests/deployer/ui-stats.test.tsx, tests/e2e/deployer-stats.spec.ts
  - Test: `npx vitest run tests/deployer/ui-stats.test.tsx && npx playwright test tests/e2e/deployer-stats.spec.ts`
  - Depends: 4.1, 4.2
  - UI: W1, W1a, W1b, W1c, W1d; motion M1
  - Done when: tab per ui.md at 375 and 1280, tokens only (no raw ms/easing), `transition-colors` as existing tabs, existing deployer e2e still green
  - Note: two unmerged deps — becomes ready once one is merged and the other is in its PR
