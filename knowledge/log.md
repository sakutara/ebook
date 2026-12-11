# Log

## 2026-11-23

- add-donate-and-story-request: implemented (tasks 1.1–4.2; 316 unit, 94 e2e, all scenarios covered). Review fixes: dedup check runs before the no-accent warning; request page two columns only from xl; custom amount input autofocus; toast raised above the donate banner. Not archived yet (add-ebook-library-reader must be archived first so app-shell has a base spec)

- add-donate-and-story-request: spec approved by owner (incl. VITE_DONATE_NOTE, default `donate token dich truyen`); added decision 0007, domain/{donation,story-request}.md, data/story-requests.md; icons donate/copy/send/request drawn

- add-ebook-library-reader: implemented (tasks 0.1–7.5, 8.1 gates green: 211 unit, 72 e2e, 90/90 scenarios covered); reading-position.md updated for precise snippet location (added during e2e: repeated phrases picked the wrong paragraph)

- add-ebook-library-reader: spec approved by owner (rev 2, icon-first); knowledge docs for the change moved to stable

- add-ebook-library-reader (rev 2): owner asked for icon-first CTAs with AI-drawn icons → added ui/icons.md, decision 0006, src/ui/icons/svg/ (27 icons); updated ui/library.md, ui/reader.md

- add-ebook-library-reader: added domain/{drive-source,book,reading-position}.md, data/{books,book-files,covers,progress}.md, decisions 0002–0005, ui/{library,reader}.md; updated product/overview.md, playbooks/deploy.md
- bootstrap: created knowledge bundle (product overview, decision 0001, app shell, deploy playbook)

## 2026-11-23 — R2 + Worker
- Owner chose Cloudflare R2 behind a Worker as the book source ([0008](/decisions/0008-r2-worker-book-source.md)); Drive docs deprecated.
- Added [R2 source](/domain/r2-source.md), [Genre](/domain/genre.md), [Deploy the R2 Worker](/playbooks/deploy-r2-worker.md).
- Changes `move-books-to-r2` (implementing) and `add-r2-deployer` (planned, awaiting approval).

## 2026-11-24 — R2 deployer
- `add-r2-deployer` implemented: local page `npm run deployer` (port 5174) parses EPUBs in the browser, generates covers when missing, guards against overwriting another book's slug, uploads 3 files per book and merges `catalog.json` with If-Match.
- Verified end to end against `wrangler dev` (local R2): upload → catalog → library shows the new book.
- Playbook: [Publish books](/playbooks/publish-books.md).

## 2026-11-24 — Story request hardening
- Owner asked to protect the request form from floods; CSRF ruled out. `harden-story-request`:
  title-only key (Dexie v5 re-key), 10 s throttle, honeypot, Sheet dedupe Apps Script.
- Updated [Story request](/domain/story-request.md), [storyRequests](/data/story-requests.md),
  decision [0007](/decisions/0007-google-form-write-only-sink.md); added
  [Sheet de-duplication](/playbooks/sheet-dedupe.md).

## 2026-11-27 — Collapsible TOC
- The wide-screen TOC side panel can be hidden and shown; the choice is remembered ([Reader](/ui/reader.md)).

## 2026-11-28 — Recent rows never empty the main list
- If "Truyện mới trong ngày" / "trong tuần" would leave "Tất cả truyện" empty, the week row is dropped first, then the day row; their books are listed in the main list, newest upload first. Books in "Đọc tiếp" do not count towards the main list.

## 2026-12-01 — Library pages of 50
- Day, week and "Tất cả truyện" lists load 50 books, then 50 more on scroll; "Tất cả truyện" shows its total. Search, filter and order changes reload from the first 50 ([Library grid](/ui/library.md), decision [0005](/decisions/0005-full-catalog-local-search.md)).

## 2026-12-01 — Orchestra discovery
- Orchestra installed; project profile in `.claude/orchestra.md`. Wrote [As-is architecture](/product/architecture.md) with known debt (no archived specs, stale gh-pages notes, missing robots.txt, failing reader/resume e2e).
- Owner decisions: reader/resume e2e failures are non-gating debt; robots.txt to be added in `add-read-counter`; autobuild may rewrite `docs/` on main, worktree agents never touch it; [deploy playbook](/playbooks/deploy.md) corrected (docs/ on main, not gh-pages).

## 2026-12-01 — EA add-read-counter
- Decision [0009](/decisions/0009-anonymous-read-counter-d1.md) (draft): anonymous per-book read totals in D1, counted by the Worker on finished `r=1` EPUB downloads, served as `/counts.json`; narrows 0001, extends 0008.
- Added [Read count](/domain/read-count.md), [readCounts / read_counts](/data/read-counts.md), [Motion](/ui/motion.md); updated [R2 source](/domain/r2-source.md), [Library grid](/ui/library.md), [Deploy the R2 Worker](/playbooks/deploy-r2-worker.md) (owner D1 steps).

## 2026-12-01 — add-read-counter archived
- Merged on `main` (16 tasks incl. 4.5: hot row leaves out "Đọc tiếp" books); archived to `openspec/changes/archive/2026-12-01-add-read-counter/`, main specs `app-shell`, `catalog`, `library`, `worker` created.
- Decision [0009](/decisions/0009-anonymous-read-counter-d1.md) verified by the owner (stable). Owner D1 + Worker deploy steps pending: [Deploy the R2 Worker](/playbooks/deploy-r2-worker.md).

## 2026-12-03 — add-audiobook-tts
- Decision [0010](/decisions/0010-on-device-tts.md) (stable, owner-approved 2026-12-03; download needs a confirm step): on-device Vietnamese TTS; added [audioTracks](/data/audio-tracks.md) (Dexie v6).

## 2026-12-03 — add-audiobook-tts archived
- Merged on `main` (5b4520c); archived to `openspec/changes/archive/2026-12-03-add-audiobook-tts/`, main spec `audiobook` created (5 requirements).
- Decision [0010](/decisions/0010-on-device-tts.md) confirmed stable, verified by the owner 2026-12-03.
- Owner-pending: task 1.7 (listen to the voices; real Android phone and iPhone test: screen lock, speed, heat) — not done.

## 2026-12-03 — EA add-error-report
- Decision [0011](/decisions/0011-error-report-google-form.md) (draft) and [Error report](/domain/error-report.md): reports go to a second write-only Google Form; icon `report` added to [icons](/ui/icons.md).
- Plan gate: owner approved decision 0011 and "Chương n" for unsaved books, and added the choice "File hỏng" ([Error report](/domain/error-report.md)).

## 2026-12-03 — add-error-report archived
- Merged on `main` (f6f1adb); archived to `openspec/changes/archive/2026-12-03-add-error-report/`, main spec `error-report` created (8 requirements). Rules added: overlay history ([App shell](/ui/app-shell.md)), reader controls ([Reader](/ui/reader.md)).
- Owner-pending: one real test report after deploy.

## 2026-12-03 — UI polish + versioning (1.0.0)
- Library: refresh button smaller with the last-sync time (HH:MM) under it; the "Cập nhật lúc…" line is gone. Book popup: icon-only action row (read, download, share, report | clear history, remove saved).
- Reader: with the menu hidden, a faint bottom line shows "Trang x/y" (page in chapter) and the whole-book %; the menu footer also shows the page.
- Versioning: `package.json` version is the single source (`__APP_VERSION__`). Rule MAJOR.minor.patch = 1.x.x big change · x.1.x new feature · x.x.1 bug fix. Each release adds a newest-first entry to `src/changelog.ts`; the "Có gì mới" popup opens once per version (localStorage `whatsNewSeen`) and from the info button in Settings. Icon `info` added.

## 2026-12-05 — add-listen-stats: decision 0012 verified
- Owner approved the plan and [0012](/decisions/0012-anonymous-listen-stats-d1.md) ("Duyệt hết"); 0012 now stable, day window stays ±2 days (default).
- [Deploy the R2 Worker](/playbooks/deploy-r2-worker.md): new section — apply D1 migration 0002 before the Worker gets traffic; optional dashboard rate-limit rule on `POST /listens`.

## 2026-12-05 — add-listen-stats archived
- Merged on `main` (76acf0d; unit 1020 tests / 89 files, e2e 231 passed); archived to `openspec/changes/archive/2026-12-05-add-listen-stats/`, main spec `listen-stats` created (7 requirements), `worker` +2 requirements (`POST /listens`, `GET /admin/listen-stats`).
- Added [Listen stats](/domain/listen-stats.md), [listenQueue / listen_stats](/data/listen-queue.md) (Dexie v7, D1 migration 0002); updated [As-is architecture](/product/architecture.md), [R2 source](/domain/r2-source.md) (Worker routes), [Publish books](/playbooks/publish-books.md) (Thống kê tab).
- `ui.md` M1 now says "as existing deployer tabs" (`duration-150`): the motion tokens are not in `@theme` yet.
- Debt noted, not fixed: `src/changelog.ts` 1.0.0 notes appear under "Phiên bản 1.0.1".
- Owner-pending: apply D1 migration 0002, then Worker deploy, before the app release.

## 2026-12-08 — add-site-analytics: feasibility
- SA feasibility **feasible-if** written into the change proposal; draft decision [0013](/decisions/0013-anonymous-site-analytics-d1.md) (options A–F, A recommended) awaits owner verification.

## 2026-12-08 — add-site-analytics: EA
- Owner verified [0013](/decisions/0013-anonymous-site-analytics-d1.md) option A (now stable): Vietnam day (Asia/Ho_Chi_Minh), ingest path `POST /tally`, id-less user flags (DAU/WAU/MAU, weekly cohorts), 1-year retention by Worker cron, Cloudflare Web Analytics via build-time beacon.
- Added [Site analytics](/domain/site-analytics.md), [siteQueue / site_stats](/data/site-queue.md) (Dexie v8, D1 migration 0003), [Stats dashboard](/ui/stats-dashboard.md); [Motion](/ui/motion.md) tokens move into `@theme` with this change; [Deploy the R2 Worker](/playbooks/deploy-r2-worker.md) gets the 0003 + cron + Web Analytics section.

## 2026-12-08 — add-site-analytics archived (phase 1)
- Merged on `main` (051fbe4; unit 1296 tests / 115 files, e2e 247); archived to `openspec/changes/archive/2026-12-08-add-site-analytics/`; main spec `site-analytics` created (12 requirements), `worker` +3 (`POST /tally`, `GET /admin/site-stats`, 1-year prune), `listen-stats` tab requirement modified (sections + shared range).
- [0013](/decisions/0013-anonymous-site-analytics-d1.md) marked implemented; TL addition recorded: admin `days` window covers the Vietnam month of `to` (MAU). [Site analytics](/domain/site-analytics.md), [siteQueue](/data/site-queue.md), [Stats dashboard](/ui/stats-dashboard.md) now stable; [As-is architecture](/product/architecture.md) updated (Dexie v8, `/tally`, cron, tests, debt).
- Phase 2 (AC13, AC21) moved to proposal-only change `openspec/changes/add-site-analytics-p2/` (`skip_specs: true` until its EA adds deltas).
- Debt: pagehide beacon best effort; first batch may wait ≤ 5 min; no test that the SW does not cache the CF beacon; one-off donate-dialog teardown error in autobuild.
- Owner-pending: D1 migration 0003 → Worker deploy (cron) → app release; `VITE_CF_BEACON_TOKEN`; optional rate-limit rule on `/listens` + `/tally`.

## 2026-12-08 — add-site-analytics-p2: EA
- Owner: "Làm P2 luôn đi". Design/ui/spec deltas written in `openspec/changes/add-site-analytics-p2/` (skip_specs removed). Hourly data goes into the same `site_stats` table (event `pv.hour`), not a new table.
- Draft decision [0014](/decisions/0014-zero-result-search-terms.md) amends [0013](/decisions/0013-anonymous-site-analytics-d1.md): guarded zero-result search terms + hour/mode/version dims. Phase 2 notes added to [Site analytics](/domain/site-analytics.md) and [Stats dashboard](/ui/stats-dashboard.md).

## 2026-12-08 — add-site-analytics-p2 archived
- Merged on local `main` (5dffcab; unit 1624 / 137 files, e2e 271); archived to `openspec/changes/archive/2026-12-08-add-site-analytics-p2/`; main spec `site-analytics` +12 requirements, `worker` +2 (phase-2 events, admin `hours`/`terms`/`listens`).
- Owner verified [0014](/decisions/0014-zero-result-search-terms.md) at the EA gate ("Duyệt"); now stable and implemented; [0013](/decisions/0013-anonymous-site-analytics-d1.md) amendment note updated.
- design/ui aligned with what shipped: deployer series per-day dlOk/dlFail/openFail/appError/dau (5.4), `BooksTable` 20 rows + "Xem thêm" (6.7), ties by slug, every-hour labels, CSV buttons below tables, query matches count published books only.
- Debt recorded in [As-is architecture](/product/architecture.md). Owner-pending: deploy Worker (P1 migration 0003 first if not yet) → app.

## 2026-12-11 — discovery refresh (main@050bb7f, v1.2.0)
- [As-is architecture](/product/architecture.md) refreshed for 13 commits after 75b367f: R2 Worker on custom domain `r2.fiddle.vn` (`.env.production`), policy route, Facebook notice, open-failure stages/details, `sourceLang` filter, optional request email, pre-commit patch auto-bump (`scripts/bump-version.mjs`).
- New sections: TTS internals (engine touchpoints), service worker config, full list of cross-origin requests (no COOP/COEP possible on GitHub Pages).
- [R2 source](/domain/r2-source.md) base URL updated. Unit 1642 / 140 files green; tsc, worker typecheck, OKF clean. Next decision id 0015.

## 2026-12-11 — add-vieneu-voices feasibility + EA
- Feasibility (`openspec/changes/add-vieneu-voices/feasibility.md`): Turbo port measured on M4 (RTF 0.11 not isolated, 0.18 plain SIMD, 0.55–0.88 on E-cores); no COOP/COEP (Google Form no-cors would duplicate under require-corp); 25 presets without age; preset samples for the owner in `.orchestra/runs/add-vieneu-voices/voice-samples/`.
- EA: `design.md`, `ui.md`; draft decision [0015](/decisions/0015-vieneu-turbo-on-device.md) amends 0010 and 0012 (notes added there). Next decision id 0016.
