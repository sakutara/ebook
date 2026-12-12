# Tasks: add-vieneu-voices

Task ids are `vn1-*` (P1), `vn2-*` (P2), `vn3-*` (P3), unique across the repo. Module letters (A..Q)
refer to the table in `design.md` "Module boundaries".

Rules for every task:
- Strict TDD. Test names contain the scenario ids. `Files` lists every file the task may create or edit; nothing else.
- `Model` is only given when the default (Haiku) is not enough; the TL starts those on Sonnet.
- Test commands run in the task worktree after `node scripts/make-fixtures.mjs` (and `npm ci`, see profile).
- e2e = `npx playwright test <file>`; it rebuilds `docs/`, so afterwards `git checkout -- docs` and delete untracked `docs/assets/*` (profile rule).
- Nobody edits `src/tts/engines/vendor/vieneu-tts-web/**` after vn1-1.
- Deploy order for the release (owner): model files to R2, then Worker (vn1-6, vn1-7), then the app. See "Owner actions".

## Waves and lanes (max 4 devs)

| wave | tasks that can run in parallel |
|---|---|
| W1 | vn1-1, vn1-3, vn1-6, vn1-11 (then vn1-9 as soon as a lane frees) |
| W2 | vn1-2, vn1-4, vn1-7, vn1-8, vn1-9, vn1-12 (after vn1-2), vn1-13, vn1-15, vn1-19, vn1-22 (after vn1-11 and vn1-10) |
| W3 | vn1-5, vn1-10, vn1-14, vn1-16, vn1-17, vn1-18, vn1-20, vn2-1, vn2-2 |
| W4 | vn1-21, vn1-23, vn1-25, vn1-27, vn1-31, vn2-3, vn2-4 |
| W5 | vn1-24, vn1-26, vn1-29, vn2-5, vn3-1, vn3-2, vn3-4 |
| W6 | vn1-28, vn1-30, vn1-32, vn2-6, vn2-7, vn3-3 |
| W7 | vn1-33 (release P1), vn3-5, vn3-6, vn3-7, vn3-8, vn3-9 |

Natural lanes: **A** engine (vn1-1, 13, 16, 23) · **B** player (vn1-3, 19, 20, 21, 24) · **C** reader follow and audio-out
(vn1-11, 9, 10, 22, 31) · **D** worker, stats, catalog (vn1-6, 7, 8, 4, 5, 18) · **E** UI (vn1-25, 26, 27, 28) · P2 fills lane D when P1 backend work is done.

Critical path: vn1-3 → vn1-19 → vn1-20 → vn1-21 → vn1-24 → vn1-28 → vn1-30 → vn1-33 (8 serial tasks; the player tasks
need Sonnet). The owner device test (AC17) comes after vn1-33 and gates `rollout: on`.

The page-follow fix (vn1-11, vn1-10a, vn1-22, vn1-31, release vn1-pf) ships first as patch 1.2.1 (owner, gate plan). Carve-out: `AudioOut.clipProgress` moved from vn1-10 to the new vn1-10a so vn1-22 no longer depends on the Turbo audio work; vn1-10 now depends on vn1-9 and vn1-10a.

---

## P1: Turbo engine, switching, built-in catalog, page follows the voice

### Foundations

- [x] vn1-1 Vendor the pinned port (A)
  - Scenarios: — (supports audiobook.hq.*)
  - Files: `src/tts/engines/vendor/vieneu-tts-web/**` (built `dist/` JS, `sea_g2p_bg.wasm`, `LICENSE`, `NOTICE`, `README.md` with repo, tag v0.5.0, commit c085c1d, date, refresh steps), `tests/unit/vieneu-vendor.test.ts`
  - Test: `npx vitest run tests/unit/vieneu-vendor.test.ts && npx tsc -b`
  - Depends: —
  - UI: —
  - Done when: the vendored module imports under vitest (exports `VieneuTTS`, `MODEL_FILES`, preset list, `supportIssue`), `tsc -b` is green, the README pins the commit, and no file of the folder is edited by hand. The dev copies from a pinned clone of the upstream repo (the TL provides the clone path; devs do not need network). No new npm dependency.

- [x] vn1-2 Model manifest and owner script (O)
  - Scenarios: — (supports audiobook.hq.download.integrity)
  - Files: `scripts/tts-pack.mjs`, `src/tts/vieneu-manifest.ts`, `tests/unit/vieneu-manifest.test.ts`
  - Test: `npx vitest run tests/unit/vieneu-manifest.test.ts && node scripts/tts-pack.mjs --help`
  - Depends: vn1-1
  - UI: —
  - Done when: the manifest has the 8 files with R2 key `tts/vieneu-v1/<name>`, size and sha256 (total 271 806 804 bytes); the script fetches the pinned files, checks size and sha256, and prints the `wrangler r2 object put` lines; it never runs wrangler. The real sha256 values are filled by the owner or TL once (script run needs network); the unit test checks the sizes sum and the shape.
  - Note: needs network once to compute sha256. The TL runs `node scripts/tts-pack.mjs --write-manifest` in the main checkout and hands the result to the dev, or the dev leaves them as `TODO-OWNER` and the TL fills them before merge.

- [x] vn1-3 Shared types and prefs
  - Scenarios: audiobook.switch.tiny-choices (prefs part)
  - Files: `src/tts/types.ts` (`EngineName`, `Voice.engine`, `Utterance.speaker?` is P3), `src/tts/hq-types.ts` (`PackState`, `Gate`, `EngineInputs`, `VieneuFileName`), `src/tts/prefs.ts` (`hq: boolean`, default true, `cleanAudioPrefs`), `tests/unit/tts-prefs.test.ts`
  - Test: `npx vitest run tests/unit/tts-prefs.test.ts && npx tsc -b`
  - Depends: —
  - UI: —
  - Done when: `EngineName = 'vieneu' | 'tinyvoca' | 'system'`; old stored prefs without `hq` load with `hq: true`; the voice regex still only accepts `tinyvoca:[0-2]` and `system:.+`; the whole app still typechecks.

- [x] vn1-4 Voice catalog core (F)
  - Scenarios: audiobook.catalog.drop, audiobook.catalog.removed, audiobook.narrator.genre, audiobook.narrator.default, audiobook.catalog.builtin (default part)
  - Files: `src/tts/voice-catalog.ts`, `src/tts/voice-catalog-default.ts`, `tests/unit/voice-catalog.test.ts`
  - Test: `npx vitest run tests/unit/voice-catalog.test.ts`
  - Depends: vn1-1
  - UI: —
  - Done when: `parseVoiceCatalog` (item drops, file fallback, duplicate ids, default narrator repair), `narratorFor` (first mapped genre in book order, else default), `dialoguePool`, and the built-in catalog (design F table, `rollout: 'beta'`, ids = slugs of the 25 presets) are tested; the built-in passes `parseVoiceCatalog` against the vendored preset set.

- [x] vn1-5 Catalog repo and beta flag (F)
  - Scenarios: audiobook.catalog.refresh, audiobook.catalog.builtin, audiobook.rollout.flag, audiobook.rollout.beta
  - Files: `src/tts/voice-catalog-repo.ts`, `src/tts/hq-beta.ts`, `src/main.tsx`, `tests/unit/voice-catalog-repo.test.ts`, `tests/unit/hq-beta.test.ts`
  - Test: `npx vitest run tests/unit/voice-catalog-repo.test.ts tests/unit/hq-beta.test.ts`
  - Depends: vn1-4
  - UI: —
  - Done when: GET with `If-None-Match`, 200 stored, 304 refreshes `fetchedAt`, 404/offline/invalid keep the stored copy else the built-in, 10-minute freshness; `?hq-beta=1` is stored in `settings['tts.beta']` and removed from the URL once at start; a catalog arriving fires a change callback.

- [x] vn1-6 Worker: `tts/` public read with Range and cache (K)
  - Scenarios: worker.tts.public, worker.tts.range, worker.tts.cache, worker.tts.model-not-admin
  - Files: `worker/src/handler.ts`, `tests/worker/tts-routes.test.ts`
  - Test: `npm run worker:typecheck && npx vitest run tests/worker`
  - Depends: —
  - UI: —
  - Done when: `isPublicKey` includes `tts/`; `rangeable(key)` covers `.epub` and `tts/vieneu-*/**` (206/416); `tts/vieneu-v<n>/**` is immutable one year, `tts/voice-catalog.json` is `max-age=300` with ETag; `contentTypeFor` handles `.onnx`/`.wasm`/`.json`/`.bin`; admin PUT to a `tts/vieneu-*` key is rejected; all existing worker tests stay green.

- [x] vn1-7 Stats: Worker and deployer accept and show `vieneu` (J)
  - Scenarios: worker.listens.vieneu, listen-stats.summary.vieneu
  - Files: `worker/src/listens.ts`, `deployer/src/types.ts`, `deployer/src/listen-summary.ts`, `deployer/src/ui/ListenSection.tsx`, `tests/worker/listens.test.ts`, `tests/deployer/listen-summary.test.ts`
  - Test: `npm run worker:typecheck && npx vitest run tests/worker/listens.test.ts tests/deployer/listen-summary.test.ts`
  - Depends: —
  - UI: — (label only; no layout change)
  - Done when: `vieneu` is accepted and stored, `tinyvoca` and `system` still accepted, `other` rejected, no migration; the engine split and the "Nghe" tab show "VieNeu".
  - Deploy: this is a Worker change; the Worker is deployed before the app (design J).

- [x] vn1-8 Stats: app side engine split (J)
  - Scenarios: listen-stats.session.engine-first, listen-stats.session.engine-vieneu
  - Files: `src/tts/listen-session.ts`, `src/stats/listen-recorder.ts`, `tests/unit/listen-session.test.ts`, `tests/unit/listen-recorder.test.ts`
  - Test: `npx vitest run tests/unit/listen-session.test.ts tests/unit/listen-recorder.test.ts`
  - Depends: vn1-3
  - UI: —
  - Done when: `ListenEngine` includes `vieneu`; `playing(now, meta)` closes the open session and opens a new one when `meta.engine` changes, each record has its own minutes; existing scenarios (record, short, cap, music-any, non-slug, pause) stay green.

- [x] vn1-9 Time stretch (H)
  - Scenarios: audiobook.hq.speed (unit part)
  - Files: `src/tts/time-stretch.ts`, `tests/unit/time-stretch.test.ts`
  - Test: `npx vitest run tests/unit/time-stretch.test.ts`
  - Depends: —
  - UI: —
  - Done when: pure WSOLA over `Float32Array`; output length is about input length divided by rate for rates 0.7 to 1.5; rate 1 is the identity (same samples); no NaN; 48 kHz and 22.05 kHz inputs.

- [x] vn1-10a Audio out: clip progress (Q; carved out of vn1-10 so the page-follow patch stands alone)
  - Scenarios: audiobook.follow.paused (clipProgress part), audiobook.follow.split (clock part)
  - Files: `src/tts/audio-out.ts`, `tests/unit/audio-out-progress.test.ts`
  - Test: `npx vitest run tests/unit/audio-out-progress.test.ts tests/unit/tts-player.test.ts`
  - Depends: —
  - UI: —
  - Done when: `AudioOut.clipProgress(): number | null` returns the share 0..1 of the current voice clip already played (voice samples only, without the trailing gap), from `ctx.currentTime` against the clip's start; it freezes while the context is suspended (pause) and resumes from there; it is `null` when no voice clip is playing (silence/wait, jingle, between clips, closed). Engine-agnostic: no stretch, no pieces. Existing player tests still pass.
  - Model: sonnet (fake `AudioContext` timing).

- [x] vn1-10 Audio out: stretch, streamed pieces (H, Q)
  - Scenarios: audiobook.hq.speed, audiobook.follow.paused (null for piece-streamed clips)
  - Files: `src/tts/audio-out.ts`, `tests/unit/audio-out-progress.test.ts`, `tests/unit/audio-out-pieces.test.ts`
  - Test: `npx vitest run tests/unit/audio-out-progress.test.ts tests/unit/audio-out-pieces.test.ts tests/unit/tts-player.test.ts`
  - Depends: vn1-9, vn1-10a
  - UI: —
  - Done when: `clipProgress()` (from vn1-10a) is `null` for piece-streamed clips; `playVoicePieces` schedules pieces back to back with a 0.3 s lead; the existing playback path applies the stretch when `rate != 1` for the buffer engine named by a flag argument (no engine change here); existing player tests still pass.
  - Model: sonnet (fake `AudioContext` timing).

- [x] vn1-11 Reader: only real moves count as the reader's page turn (Q fix 1)
  - Scenarios: audiobook.follow.tap (unit part), audiobook.follow.page (unit part)
  - Files: `src/reader/relocate-move.ts`, `src/reader/foliate-adapter.ts`, `tests/unit/relocate-move.test.ts`, `tests/unit/foliate-adapter-byuser.test.ts`
  - Test: `npx vitest run tests/unit/relocate-move.test.ts tests/unit/foliate-adapter-byuser.test.ts`
  - Depends: —
  - UI: — (behaviour)
  - Done when: `isUserMove(prev, next, reason)` matches design Q (snap to the same page false; snap to another page or section true; `page` true; `navigation`, `anchor`, `selection` false; the fraction branch without `page`); the adapter's relocate listener keeps the previous location and sets `byUser` from `isUserMove`; nothing else in the adapter changes.

### Engine, pack, probe, selection

- [x] vn1-12 Pack downloader (C)
  - Scenarios: audiobook.hq.download, audiobook.hq.download.integrity, audiobook.hq.offline (state part), audiobook.hq.delete (data part)
  - Files: `src/tts/vieneu-pack.ts`, `tests/unit/vieneu-pack.test.ts`
  - Test: `npx vitest run tests/unit/vieneu-pack.test.ts`
  - Depends: vn1-2, vn1-3
  - UI: —
  - Done when (fake fetch and Cache): 8 MiB chunks, 2 in flight, only 206 with a matching `Content-Range`; a cut after chunk k resumes at k (`.offline` and `.resync` variants as test names); backoff 1 s, 4 s, 16 s then `paused/error`; offline gives `paused/offline`; no-space check (`quota - usage >= remaining x 1.3 + 50 MB`); sha mismatch drops that file's chunks; assembly puts exactly `size` bytes under the port URL in `vieneu-pack-v1`; completion calls `persist()`, warms the wasm runtime cache and writes `tts.vieneu.pack`; `packState()` is cheap; `deleteVieneu()` clears both caches, the marker and the `tts-engine` entry and leaves TinyVoca's pack alone.
  - Model: sonnet.

- [x] vn1-13 Turbo engine adapter (B)
  - Scenarios: audiobook.switch.fallback (error mapping), audiobook.hq.offline (engine part)
  - Files: `src/tts/engines/vieneu.ts`, `src/tts/engines/index.ts`, `tests/unit/vieneu-engine.test.ts`
  - Test: `npx vitest run tests/unit/vieneu-engine.test.ts tests/unit/tts-player.test.ts`
  - Depends: vn1-1, vn1-3
  - UI: —
  - Done when: with the vendored module mocked, `createVieneu` returns a `BufferEngine` with `synth`, `flush`, `rtf`, `destroy`; `vieneu:<id>` maps to the preset by catalog (unknown id uses the default narrator); worker `error`, rejected `load()`, `RangeError` and wasm out-of-memory map to `EngineFailure{kind:'crash'}`, abort to `Flushed`; `engineFor('vieneu')` creates at most one instance and `release('vieneu')` destroys it; TinyVoca behaviour is untouched.
  - Model: sonnet.

- [x] vn1-14 Fake Turbo engine and e2e mocks (E2E harness)
  - Scenarios: — (supports every hq e2e)
  - Files: `src/tts/engines/vieneu-fake.ts`, `src/tts/engines/index.ts`, `playwright.config.ts`, `tests/e2e/r2-mock.ts`, `tests/unit/vieneu-fake.test.ts`
  - Test: `npx vitest run tests/unit/vieneu-fake.test.ts && npm run build`
  - Depends: vn1-13
  - UI: —
  - Done when: with `VITE_TTS_FAKE_VIENEU=1`, `engineFor('vieneu')` returns a fake that renders tones proportional to text length with latency and failure set through `window.__fakeVieneu` and records voice ids; the flag is inlined false and dead-code-removed in a production build (the build contains no fake); `mockR2` serves small dummy `tts/vieneu-v1/*` files with Range support and a test-only manifest (sizes, sha256) selected by the same flag; `playwright.config.ts` sets the flag. Build output restored afterwards (`git checkout -- docs`).

- [x] vn1-15 Build: runtime cache for the vendored wasm (L)
  - Scenarios: audiobook.hq.offline (runtime part)
  - Files: `vite.config.ts`, `tests/unit/vite-config-tts.test.ts`
  - Test: `npx vitest run tests/unit/vite-config-tts.test.ts && npm run build && node -e "const s=require('fs').readFileSync('docs/sw.js','utf8');if(!s.includes('tts-engine'))process.exit(1)"; git checkout -- docs`
  - Depends: vn1-1
  - UI: —
  - Done when: Workbox has a `tts-engine` runtime cache (CacheFirst) for the vendored `sea_g2p_bg.wasm`; the 3.4 MB wasm is NOT in the precache list; every precached file stays at most 3 MB; the precache size growth is reported in the PR (design risk 7, about 1.3 MB JS plus 0.3 MB voices).

- [x] vn1-16 Probe and device gate (D)
  - Scenarios: audiobook.hq.weak
  - Files: `src/tts/vieneu-probe.ts`, `tests/unit/vieneu-probe.test.ts`
  - Test: `npx vitest run tests/unit/vieneu-probe.test.ts`
  - Depends: vn1-13
  - UI: —
  - Done when: `staticGate` matrix (SIMD, module workers, `deviceMemory` < 3 fails, iOS without `deviceMemory` passes); `predictedSlow(tinyRtf)` at 0.5; `probe(engine)` (warm-up plus two calibration sentences, pass at RTF <= 0.8) writes `tts.vieneu.probe`; re-probe when the minor version changes or on "Thử lại"; unknown TinyVoca RTF shows the offer.

- [x] vn1-17 Engine choice (E, pure)
  - Scenarios: audiobook.rollout.beta, audiobook.rollout.on, audiobook.switch.fallback (session disable)
  - Files: `src/tts/engine-choice.ts`, `tests/unit/engine-choice.test.ts`
  - Test: `npx vitest run tests/unit/engine-choice.test.ts`
  - Depends: vn1-3
  - UI: —
  - Done when: `chooseEngine` truth table is covered: `vieneu` only if (rollout on or beta) and `hq` and pack ready and gate ok and probe pass and not disabled this session; otherwise the fallback engine of `prefs.voice`.

- [x] vn1-18 Per-book narrator voices (G, P1 part)
  - Scenarios: audiobook.narrator.genre, audiobook.narrator.choice, audiobook.narrator.reset, audiobook.narrator.default, audiobook.switch.tiny-choices, audiobook.book.offline, audiobook.book.resync, audiobook.catalog.removed
  - Files: `src/tts/book-voices.ts`, `src/tts/prosody.ts`, `tests/unit/book-voices.test.ts`, `tests/unit/tts-prosody.test.ts`
  - Test: `npx vitest run tests/unit/book-voices.test.ts tests/unit/tts-prosody.test.ts`
  - Depends: vn1-3, vn1-4
  - UI: —
  - Done when: `audio.book.<slug>` read/write; `voiceFor` on Turbo returns the book's narrator if still a catalog narrator else the genre narrator; on TinyVoca or system returns exactly today's `dialogueVoice`/`voice` choice and never reads or writes per-book data; reset deletes `narrator`; backup round trip keeps the key; `prosody.ts` takes its voice from the resolver and keeps rate, pitch and gap. Character handling is left to vn3-3.

### Player (sequential chain, one dev at a time; all Sonnet)

- [x] vn1-19 Player: voice changes never restart the sentence; emit contract
  - Scenarios: audiobook.voice.change, audiobook.voice.change.paused, audiobook.follow.page (emit contract)
  - Files: `src/tts/player.ts`, `tests/unit/tts-player.test.ts`
  - Test: `npx vitest run tests/unit/tts-player.test.ts tests/unit/tts-prosody.test.ts`
  - Depends: vn1-3, vn1-18
  - UI: —
  - Done when: `PlayerDeps.voiceFor(u, engine)` replaces the prefs voice choice (default dep keeps today's result); every queue item stores `{engine, voice, pcm}`; `setPrefs` no longer calls `halt()` for voice, dialogueVoice, rate, pitch, expressive (any engine) and calls the new `voicesChanged()` which drops and re-renders items not yet playing; the existing test "audiobook.voice.change" is rewritten per design E4 (a1 once, then a2 with the new voice; the paused-speed half expects the resumed clip); `playing` with `pos` is emitted once per item when its audio starts, never for renders, look-ahead or re-renders.
  - Model: sonnet.

- [x] vn1-20 Player: seconds-based look-ahead and upgrade bridge
  - Scenarios: audiobook.switch.upgrade
  - Files: `src/tts/player.ts`, `tests/unit/tts-player.test.ts`
  - Test: `npx vitest run tests/unit/tts-player.test.ts`
  - Depends: vn1-19
  - UI: —
  - Done when: look-ahead is `AHEAD = 4` sentences for TinyVoca and 20 to 60 s of estimated audio for Turbo; `useEngine(name, 'upgrade')` pre-loads while the old engine keeps playing, renders not-yet-playing items with the new engine, plays the new render at the first boundary where it has resolved and never flips back; every index plays once in order with fake engines and delays; `onEngine({name, reason})` fires once; a failed pre-load is logged and playback continues; `pos` is emitted once per index across the bridge.
  - Model: sonnet.

- [x] vn1-21 Player: fallback, user switch, streamed first piece
  - Scenarios: audiobook.switch.fallback, audiobook.switch.underrun, audiobook.switch.user, audiobook.switch.no-fallback
  - Files: `src/tts/player.ts`, `tests/unit/tts-player.test.ts`
  - Test: `npx vitest run tests/unit/tts-player.test.ts tests/unit/audio-out-pieces.test.ts`
  - Depends: vn1-20, vn1-10, vn1-13
  - UI: —
  - Done when: a Turbo crash, two failed sentences in a row, or two underruns within 60 s (wait over 1.5 s) re-render the failed item with the fallback, keep resolved Turbo renders before it, release `vieneu`, set `disabledThisSession`, emit `reason: 'fallback'`, and a slow trigger records `slow`; a fallback that cannot start pauses and signals `onNeedVoice`; `useEngine(fallback, 'user')` restarts the current sentence at once and re-emits the same `pos`; the first Turbo item after start or a jump streams pieces via `onPiece` (then `clipProgress` is `null`); the existing 3-failure `error` state still works for a single engine.
  - Model: sonnet.

### Page follows the voice (reader)

- [x] vn1-22 useListen: auto-resume and mid-sentence turn (Q fix 2)
  - Scenarios: audiobook.follow.page, audiobook.follow.split, audiobook.follow.paused, audiobook.follow.tap (unit part)
  - Files: `src/ui/reader/useListen.ts`, `tests/unit/use-listen-follow.test.tsx`
  - Test: `npx vitest run tests/unit/use-listen-follow.test.tsx tests/unit/use-listen-stats.test.tsx`
  - Depends: vn1-11, vn1-10a
  - UI: reader row only (no new component); the existing away buttons stay and focus moves to play/pause when they disappear on auto-resume
  - Done when: a relocate with `byUser: false` keeps following; a user move away turns following off; a user move back onto the page holding the playing sentence resumes following (`setFollow(true)`); `pos` on screen gives no `goToRange`, off screen gives one; a sentence that crosses the page end turns once when `clipProgress()` passes the split (250 ms poll, one timer); no turn while paused, not following, or when `clipProgress()` is `null`.
  - Model: sonnet.

### Hooks, controller, wiring

- [x] vn1-23 HQ controller: download, probe, state for the UI
  - Scenarios: audiobook.hq.offer, audiobook.hq.download, audiobook.hq.weak, audiobook.rollout.beta, audiobook.rollout.on
  - Files: `src/tts/hq-controller.ts`, `src/ui/audio/useHqVoice.ts`, `tests/unit/hq-controller.test.ts`
  - Test: `npx vitest run tests/unit/hq-controller.test.ts`
  - Depends: vn1-5, vn1-12, vn1-16, vn1-17
  - UI: —
  - Done when: one subscribable store exposes `offer | loading | paused | checking | ready | weak | weak-after-probe | hidden (rollout beta, device not in beta)`; "Để sau" hides for this session; after the last file it runs the probe once; `weak-after-probe` keeps the pack and exposes delete and retry; metered detection reuses the existing helper through an argument (not a copy).

- [x] vn1-24 useListen: engine inputs, upgrade, playing engine
  - Scenarios: audiobook.switch.upgrade, audiobook.switch.fallback, audiobook.switch.user, audiobook.switch.no-fallback, audiobook.hq.offline
  - Files: `src/ui/reader/useListen.ts`, `tests/unit/use-listen-engine.test.tsx`
  - Test: `npx vitest run tests/unit/use-listen-engine.test.tsx tests/unit/use-listen-follow.test.tsx tests/unit/use-listen-stats.test.tsx`
  - Depends: vn1-17, vn1-21, vn1-22, vn1-23, vn1-18, vn1-8
  - UI: —
  - Done when: `useListen` builds `EngineInputs`, passes `voiceFor` and `engineFor`, calls `player.useEngine('vieneu','upgrade')` when the pack turns ready during a session, handles `user` switch on delete or hq off, `metaOf()` uses the playing engine from `onEngine`, `packReady()` is checked only when the chosen engine is `tinyvoca`, `onNeedVoice` opens the TinyVoca offer from a fallback pause; under the fake flag it exposes the played indexes on `window.__ttsPlayed`.
  - Model: sonnet.

### UI

- [x] vn1-25 HQ voice card (W3)
  - Scenarios: audiobook.hq.offer, audiobook.hq.download, audiobook.hq.download.integrity, audiobook.hq.weak, audiobook.hq.delete, audiobook.hq.layout.narrow, audiobook.hq.layout.wide, audiobook.motion.m1
  - Files: `src/ui/audio/HqVoiceCard.tsx`, `src/util/format-bytes.ts`, `src/ui/settings/SettingsPage.tsx`, `tests/unit/hq-voice-card.test.tsx`, `tests/unit/format-bytes.test.ts`
  - Test: `npx vitest run tests/unit/hq-voice-card.test.tsx tests/unit/format-bytes.test.ts tests/unit/settings.test.tsx`
  - Depends: vn1-23
  - UI: W3, W3a to W3h, M1
  - Done when: all W3 states render with the BR texts; progress is a `role="progressbar"` with `aria-valuenow`, a polite live region throttled to 10% steps, and a `scaleX` fill with `--dur-base`, no transition under reduced motion; delete confirm is inline and focuses the confirm button first; `formatBytes` moves from `SettingsPage.tsx:126` to the shared util and Settings keeps working; no new icons.

- [x] vn1-26 Audio panel section "Giọng chất lượng cao"
  - Scenarios: audiobook.hq.offer, audiobook.manage.layout.narrow, audiobook.manage.layout.wide
  - Files: `src/ui/audio/AudioPanel.tsx`, `src/ui/reader/AudioSheet.tsx`, `src/tts/hq-instance.ts` (singleton controller via `createHqDeps`, metered helper passed in), `src/main.tsx` (call `setHqController` from useListen), `tests/unit/audio-panel-hq.test.tsx`
  - Test: `npx vitest run tests/unit/audio-panel-hq.test.tsx`
  - Depends: vn1-25
  - UI: W3 embedded in the panel (Settings and reader sheet)
  - Done when: the section renders `HqVoiceCard` in both hosts; hidden when the rollout says so; the existing TinyVoca download and preview paths are unchanged.

- [x] vn1-27 Book voice sheet, narrator part (W2)
  - Scenarios: audiobook.narrator.genre, audiobook.narrator.choice, audiobook.narrator.reset, audiobook.preview.play, audiobook.switch.tiny-choices, audiobook.voicesheet.layout.narrow, audiobook.voicesheet.layout.wide, audiobook.motion.m4
  - Files: `src/ui/reader/BookVoiceSheet.tsx`, `tests/unit/book-voice-sheet.test.tsx`
  - Test: `npx vitest run tests/unit/book-voice-sheet.test.tsx`
  - Depends: vn1-18, vn1-25, vn1-5
  - UI: W2, W2a, W2c, W2d, W2e, M4
  - Done when: narrator select with "mặc định: <genre>" option; TinyVoca variant lists the 3 voices, writes `prefs.voice`, hides character rows, shows the note; preview toggle with `aria-pressed` and "Đang tạo…" then "Đang nghe thử", one at a time, chapter pauses; HQ switch `role="switch"` writes `prefs.hq`; "Về mặc định" with toast; focus order and Esc as in ui.md; icon fade uses `--dur-instant`, none under reduced motion. Character rows are added by vn3-6.

- [x] vn1-28 Listen bar chip, badge, toast motion, reader wiring (W1)
  - Scenarios: audiobook.switch.upgrade, audiobook.switch.fallback, audiobook.motion.m2a, audiobook.motion.m2b, audiobook.narrator.genre
  - Files: `src/ui/reader/ListenBar.tsx`, `src/ui/Toast.tsx`, `src/ui/reader/ReaderPage.tsx`, `src/ui/reader/useListen.ts` (expose `engine` and `switchSeq`/last switch reason from `onEngine`; nothing else), `tests/unit/listen-bar-chip.test.tsx`, `tests/unit/toast-motion.test.tsx`, `tests/unit/use-listen-engine.test.tsx` (new cases only), `tests/unit/app.test.tsx` (toast exit fade)
  - Test: `npx vitest run tests/unit/listen-bar-chip.test.tsx tests/unit/toast-motion.test.tsx`
  - Depends: vn1-24, vn1-27
  - UI: W1, W1a to W1d, M2a, M2b
  - Done when: the chip (button, `aria-haspopup="dialog"`, accessible name from the design, `min-h-11`) opens W2 and returns focus on close; badge "HQ" or "Dự phòng", nothing on a plain TinyVoca session; the toast enters and exits with the ui.md tokens (opacity only under reduced motion); the chip ring holds about 1.2 s with a timer and restarts on a new switch; the status line keeps `aria-live`.
  - Model: sonnet.

### E2E

- [x] vn1-29 e2e: offer, download, resume, offline, rollout, catalog default
  - Scenarios: audiobook.hq.offer, audiobook.hq.download, audiobook.hq.offline, audiobook.hq.delete, audiobook.hq.layout.narrow, audiobook.hq.layout.wide, audiobook.rollout.beta, audiobook.rollout.flag, audiobook.rollout.on, audiobook.catalog.builtin, audiobook.catalog.refresh
  - Files: `tests/e2e/hq-voice.spec.ts`
  - Test: `npx playwright test tests/e2e/hq-voice.spec.ts`; afterwards `git checkout -- docs`
  - Depends: vn1-14, vn1-26, vn1-24
  - UI: W3 on both projects (mobile 375 and desktop 1280)
  - Done when: offer then download with a cut mid-way then resume then ready; offline replay on Turbo; delete the pack; beta hides the offer unless `?hq-beta=1`; no catalog on R2 uses the built-in; an `on` catalog shows the offer. Includes `.layout.narrow` and `.layout.wide` in test names. All green on both projects with no retries.

- [ ] vn1-30 e2e: engine switching and per-book narrator
  - Scenarios: audiobook.switch.upgrade, audiobook.switch.fallback, audiobook.switch.user, audiobook.narrator.choice, audiobook.narrator.genre, audiobook.voice.change, audiobook.voicesheet.layout.narrow, audiobook.voicesheet.layout.wide, audiobook.motion.m2a, audiobook.motion.m2b, audiobook.motion.m4
  - Files: `tests/e2e/hq-voice-switch.spec.ts`
  - Test: `npx playwright test tests/e2e/hq-voice-switch.spec.ts`; afterwards `git checkout -- docs`
  - Depends: vn1-28, vn1-29
  - UI: W1, W2, M2a, M2b, M4 (reduced-motion variants through `page.emulateMedia({ reducedMotion: 'reduce' })`)
  - Done when: upgrade during playback shows the toast and `window.__ttsPlayed` has no skipped index and the page keeps following; a forced crash shows the fallback toast; deleting the pack continues on TinyVoca from the current sentence; a narrator change in W2 is heard from the next sentence (the fake records the voice ids); reduced-motion outcomes asserted for M2a, M2b and M4.

- [x] vn1-31 e2e: page follows the voice
  - Scenarios: audiobook.follow.turn, audiobook.follow.tap, audiobook.follow.page
  - Files: `tests/e2e/listen.spec.ts`, `tests/e2e/reader-helpers.ts`, `scripts/make-fixtures.mjs` (only if chapter 2 has fewer than 3 pages at 375 px)
  - Test: `npx playwright test tests/e2e/listen.spec.ts`; afterwards `git checkout -- docs`
  - Depends: vn1-22
  - UI: reader at 375 px (mobile project) and desktop
  - Done when: `audiobook.follow.turn` (3+ page chapter, no input, page number increases); `audiobook.follow.tap` (mobile project, `page.touchscreen.tap` helper next to `tapTextArea`: toggling the menu by touch keeps following and "Về chỗ đang đọc" never shows); `audiobook.follow.page` extended (pressing back to the playing page makes both buttons disappear). The dev first measures the page count of the chapter in `book-v1.epub` (40 paragraphs, probably enough) and extends the fixture only if needed; the new tap test is shown to fail on the code before vn1-11 (note the commit used in the PR).
  - Model: sonnet.

- [ ] vn1-32 e2e: real model, local only (not in the merge gate)
  - Scenarios: audiobook.hq.offline (real engine smoke)
  - Files: `tests/e2e/hq-voice-real.spec.ts`
  - Test: `npx playwright test tests/e2e/hq-voice-real.spec.ts` (skipped unless `VIENEU_PACK_DIR` points at a local copy of the 8 files)
  - Depends: vn1-14
  - UI: —
  - Done when: the spec is skipped without the env var (the run reports skipped), and with it synthesises one sentence through the real vendored port and checks non-silent audio. The owner or TL runs it once locally; QA only checks that it skips.

### Release

- [x] vn1-pf Release page-follow patch 1.2.1 (early patch release, before the Turbo work)
  - Scenarios: —
  - Files: `package.json`, `src/changelog.ts`
  - Test: `npx vitest run tests/unit` (changelog and version tests)
  - Depends: vn1-11, vn1-22, vn1-31
  - UI: —
  - Done when: version `1.2.0` becomes `1.2.1` (`node scripts/bump-version.mjs patch`, in the worktree); `src/changelog.ts` has a new top entry "1.2.1" in Vietnamese: the page now follows the voice (a tap on the page no longer stops it, it turns mid-sentence, it comes back when the reader returns to the page being read).

- [ ] vn1-33 Release P1: minor bump and changelog (P)
  - Scenarios: — (release rule, merges do not trigger the auto-bump)
  - Files: `package.json`, `src/changelog.ts`, `tests/unit/changelog-p1.test.ts`
  - Test: `npx vitest run tests/unit/changelog-p1.test.ts && npm test`
  - Depends: vn1-29, vn1-30, vn1-31, vn1-7, vn1-6
  - UI: —
  - Done when: `node scripts/bump-version.mjs minor` gives 1.3.0; a new top entry in `src/changelog.ts` with 2 to 5 Vietnamese bullets (page follows the voice; high-quality voice in beta; per-book narrator; voice changes from the next sentence); the full unit suite, `tsc -b`, `worker:typecheck`, `openspec validate --all --strict` and `check:okf` are green on trunk after the merge.

---

## P2: Deployer "Giọng đọc" tab (can start once vn1-4 is merged; parallel with P1)

- [ ] vn2-1 Worker: admin PUT of the voice catalog with If-Match (K)
  - Scenarios: worker.admin.catalog.put, worker.admin.catalog.conflict
  - Files: `worker/src/handler.ts`, `tests/worker/catalog-put.test.ts`
  - Test: `npm run worker:typecheck && npx vitest run tests/worker`
  - Depends: vn1-6
  - UI: —
  - Done when: `ADMIN_KEY` accepts `tts/voice-catalog.json`; `If-Match` against the stored ETag, 412 on mismatch with nothing stored; the new ETag is returned; model files still not writable.

- [ ] vn2-2 Catalog edit model (M, pure)
  - Scenarios: deployer.voices.tag, deployer.voices.problems, deployer.voices.default
  - Files: `deployer/src/voice-catalog-edit.ts`, `tests/deployer/voice-catalog-edit.test.ts`
  - Test: `npx vitest run tests/deployer/voice-catalog-edit.test.ts`
  - Depends: vn1-4
  - UI: —
  - Done when: `fromCatalog(null|catalog, presets)` has a row per preset (built-in tags for missing ones), `setVoice`, `setGenre`, `validate` reuses `parseVoiceCatalog`, `toCatalog(draft, now)` sets `updatedAt` and `rollout`; genre list is the union of `KNOWN_GENRES`, genres in `catalog.json` and existing keys; a genre select offers only narrator voices.

- [ ] vn2-3 Admin client: get and put the catalog
  - Scenarios: deployer.voices.publish, deployer.voices.conflict
  - Files: `deployer/src/admin-client.ts`, `tests/deployer/admin-client-voices.test.ts`
  - Test: `npx vitest run tests/deployer/admin-client-voices.test.ts tests/deployer/admin-client.test.ts`
  - Depends: vn2-1
  - UI: —
  - Done when: `getVoiceCatalog()` returns body and ETag (null on 404); `putVoiceCatalog(body, etag)` sends `If-Match`, maps 412 to a conflict error and 401 to the existing `AdminError('auth')`.

- [ ] vn2-4 Sample player for the tab
  - Scenarios: deployer.voices.tab (samples), deployer.motion.m4
  - Files: `deployer/src/voice-sample.ts`, `tests/deployer/voice-sample.test.ts`
  - Test: `npx vitest run tests/deployer/voice-sample.test.ts`
  - Depends: vn1-13
  - UI: sample ▶ buttons (state only)
  - Done when: with the engine faked, the first use asks once (callback) before loading the model, renders the two sample lines on demand, only one plays at a time, and the model is cached for the session.
  - Model: sonnet (vendored engine in the deployer bundle; check the deployer build does not break `build-excluded`).

- [ ] vn2-5 VoicesTab UI (W4)
  - Scenarios: deployer.voices.tab, deployer.voices.tag, deployer.voices.problems, deployer.voices.publish, deployer.voices.conflict, deployer.voices.default, deployer.voices.not-connected, deployer.voices.layout.narrow, deployer.voices.layout.wide, deployer.motion.m4
  - Files: `deployer/src/ui/VoicesTab.tsx`, `deployer/src/app.tsx`, `tests/deployer/voices-tab.test.tsx`
  - Test: `npx vitest run tests/deployer/voices-tab.test.tsx`
  - Depends: vn2-2, vn2-3, vn2-4
  - UI: W4, W4a to W4g, M4
  - Done when: all W4 states with the ui.md texts; the rollout checkbox; the problems list links to rows and disables publish; the tab is placed after "Thống kê" with `id="tab-voices"`; uses existing deployer table, select and button classes; no new icons.

- [ ] vn2-6 e2e: deployer voices
  - Scenarios: deployer.voices.tag, deployer.voices.publish, deployer.voices.conflict, deployer.voices.layout.narrow, deployer.voices.layout.wide
  - Files: `tests/e2e/deployer-voices.spec.ts`
  - Test: `npx playwright test tests/e2e/deployer-voices.spec.ts`
  - Depends: vn2-5
  - UI: W4 at 375 and 1280
  - Done when: tagging, a recorded `PUT` with `If-Match`, the 412 path and both layouts pass (the deployer dev server on 5174 must not already be running).

- [ ] vn2-7 Release P2: patch bump
  - Scenarios: —
  - Files: `package.json`
  - Test: `npm test`
  - Depends: vn2-6
  - UI: —
  - Done when: `node scripts/bump-version.mjs patch`; suite green. No changelog entry (no reader-visible feature).

---

## P3: Dialogue voices per character (needs vn1-24 merged and one book with markup and glossary from the pipeline)

- [ ] vn3-1 Glossary parse, fetch, store
  - Scenarios: audiobook.dialogue.fallback, audiobook.dialogue.match, audiobook.dialogue.glossary-offline
  - Files: `src/tts/glossary.ts`, `tests/unit/glossary.test.ts`
  - Test: `npx vitest run tests/unit/glossary.test.ts`
  - Depends: —
  - UI: —
  - Done when: `parseGlossary` limits (500 characters, name 1 to 80, aliases up to 10, gender and age enums, bad items dropped, bad file null); matching by trim plus NFC; aliases resolve to the canonical name; fetch at most once per 24 h per book into `tts.glossary.<slug>`; 404 stored as null; offline uses the stored copy.

- [ ] vn3-2 Segmenter: `speaker`
  - Scenarios: audiobook.dialogue.voice, audiobook.dialogue.indexes
  - Files: `src/tts/segment.ts`, `src/tts/types.ts`, `tests/unit/tts-segment.test.ts`
  - Test: `npx vitest run tests/unit/tts-segment.test.ts`
  - Depends: vn1-3
  - UI: —
  - Done when: `Utterance.speaker` = trimmed `data-character` of the nearest ancestor; block and inline span both work; any utterance with a speaker is `dialogue: true`; utterance indexes are identical with and without markup; a bare `character` attribute is ignored.

- [ ] vn3-3 Per-character voice assignment (G, P3 part)
  - Scenarios: audiobook.dialogue.voice, audiobook.dialogue.distinct, audiobook.dialogue.fallback, audiobook.dialogue.change, audiobook.narrator.reset
  - Files: `src/tts/book-voices.ts`, `tests/unit/book-voices.test.ts`
  - Test: `npx vitest run tests/unit/book-voices.test.ts`
  - Depends: vn1-18, vn3-1, vn3-2
  - UI: —
  - Done when: characters sorted by name; pool = `dialoguePool(gender, age)` minus voices already used (other characters and the narrator); random pick from the rest, else from the whole pool, empty pool no assignment; the random source is injected; the pick is stored at once and stable across reload; `voiceFor` uses the speaker voice if still in the catalog; "Về mặc định" re-picks only names in `userSet`; TinyVoca ignores all of it.

- [ ] vn3-4 Worker: admin PUT of a book glossary
  - Scenarios: worker.admin.glossary.put
  - Files: `worker/src/handler.ts`, `tests/worker/glossary-put.test.ts`
  - Test: `npm run worker:typecheck && npx vitest run tests/worker`
  - Depends: vn2-1
  - UI: —
  - Done when: `ADMIN_KEY` accepts `books/<slug>/voice_glossary.json` with a valid slug and rejects others; public GET already works through `books/**`.

- [ ] vn3-5 useListen: glossary, speaker voices, speaker state
  - Scenarios: audiobook.dialogue.voice, audiobook.dialogue.fallback, audiobook.dialogue.glossary-offline
  - Files: `src/ui/reader/useListen.ts`, `tests/unit/use-listen-dialogue.test.tsx`
  - Test: `npx vitest run tests/unit/use-listen-dialogue.test.tsx tests/unit/use-listen-engine.test.tsx`
  - Depends: vn3-3, vn1-24
  - UI: —
  - Done when: on a Turbo session start the glossary is loaded and assignments made, the player's `voiceFor` resolves speaker voices, `voicesChanged()` fires when the assignment changes, and the hook exposes the playing utterance's speaker (name and voice label) for the bar.
  - Model: sonnet.

- [ ] vn3-6 Book voice sheet: character rows
  - Scenarios: audiobook.dialogue.change, audiobook.dialogue.tiny-hidden, audiobook.dialogue.layout.narrow, audiobook.dialogue.layout.wide
  - Files: `src/ui/reader/BookVoiceSheet.tsx`, `tests/unit/book-voice-sheet.test.tsx`
  - Test: `npx vitest run tests/unit/book-voice-sheet.test.tsx`
  - Depends: vn3-3, vn1-27
  - UI: W2 character rows, W2b
  - Done when: rows sorted by name with "Nam trẻ" style labels; select options are the `dialoguePool`, plus "Giọng khác" below a separator with all dialogue voices; preview per row; W2b note without a glossary; TinyVoca hides the rows with the note.

- [ ] vn3-7 Listen bar: speaker line
  - Scenarios: audiobook.motion.m3
  - Files: `src/ui/reader/ListenBar.tsx`, `tests/unit/listen-bar-speaker.test.tsx`
  - Test: `npx vitest run tests/unit/listen-bar-speaker.test.tsx tests/unit/listen-bar-chip.test.tsx`
  - Depends: vn3-5, vn1-28
  - UI: W1 speaker line, M3
  - Done when: `<p aria-live="off" class="... empty:hidden">` shows "<character> · <voice>" only while the playing utterance has a resolved speaker; opacity and `translateY(4px)` enter with `--dur-fast`; opacity only under reduced motion; a new line replaces the text and restarts.

- [ ] vn3-8 e2e: dialogue voices
  - Scenarios: audiobook.dialogue.voice, audiobook.dialogue.distinct, audiobook.dialogue.fallback, audiobook.dialogue.change, audiobook.dialogue.layout.narrow, audiobook.dialogue.layout.wide, audiobook.motion.m3
  - Files: `scripts/make-fixtures.mjs`, `tests/e2e/r2-mock.ts`, `tests/e2e/hq-voice-dialogue.spec.ts`
  - Test: `npx playwright test tests/e2e/hq-voice-dialogue.spec.ts`; afterwards `git checkout -- docs`
  - Depends: vn3-5, vn3-6, vn3-7, vn1-30
  - UI: W1 speaker line and W2 rows on both layouts
  - Done when: a fixture EPUB with block and inline `data-character` plus a `voice_glossary.json` in `mockR2`; each character's line is spoken with its stored voice (voice ids recorded by the fake); the assignment survives a reload; a missing glossary reads everything with the narrator; reduced-motion for M3.

- [ ] vn3-9 Release P3: minor bump and changelog
  - Scenarios: —
  - Files: `package.json`, `src/changelog.ts`, `tests/unit/changelog-p3.test.ts`
  - Test: `npx vitest run tests/unit/changelog-p3.test.ts && npm test`
  - Depends: vn3-8, vn3-4
  - UI: —
  - Done when: minor bump and a new top entry (2 to 5 Vietnamese bullets: a voice per character, change a character's voice, voices saved per book); full main check green.

---

## Owner actions (not agent work)

1. Before the P1 release: run `node scripts/tts-pack.mjs` and `wrangler r2 object put` the 8 model files to `tts/vieneu-v1/` (the 104 MB backbone exceeds the Worker body limit; agents never run wrangler against production).
2. Deploy the Worker (vn1-6, vn1-7) **before** the app release; an older Worker silently drops `vieneu` rows.
3. Release the app (built-in `rollout: 'beta'`), then run the AC17 device test on production with `?hq-beta=1`: Samsung Galaxy S26 Ultra (Android, Chrome) and iPhone 14 (Safari and installed app). Per phone: a full chapter on Turbo with the screen locked (heat, battery %, gaps), forced fallback (delete the pack mid-chapter; airplane mode during the download), a voice change heard from the next sentence, speed 1.0x and 1.3x, the page turning with the voice including after tapping the menu, probe values recorded in `.orchestra/runs/`.
4. If it passes: publish a catalog with `rollout: 'on'` (P2 tool, or a one-file wrangler put before P2 exists), then a patch release flips the built-in. If it fails: stay on `beta`.
5. P2: tag all 25 presets and map genres to narrators; confirm Mai Anh and Ngọc Huyền as "nữ già" (the built-in already assumes yes).
6. P3: needs the translation pipeline to emit `data-character` and `voice_glossary.json` for at least one book.

## Risks seen in the plan

- The player chain (vn1-19 to vn1-21, vn1-24) is serial and the hardest code; give it Sonnet and expect fix rounds. It sets the schedule.
- vn1-1 and vn1-2 need the upstream clone and network once (copy of the pinned build, real sha256). The TL or owner supplies these; devs do not fetch.
- vn1-14 relies on a build flag removing the fake from production; QA must check the production bundle has no fake.
- Test-file overlaps are serialised by dependency: `tts-player.test.ts` (vn1-19 to vn1-21), `useListen.ts` (vn1-22, vn1-24, vn3-5), `handler.ts` (vn1-6, vn2-1, vn3-4), `ListenBar.tsx` (vn1-28, vn3-7), `BookVoiceSheet.tsx` (vn1-27, vn3-6), `book-voices.ts` (vn1-18, vn3-3), `r2-mock.ts` (vn1-14, vn3-8).
- e2e tasks rebuild `docs/`; each must restore it before committing.
- Probe thresholds (0.8 and 0.5) are estimates and AC17 phones are both high-end (design risk 4).
