---
type: Decision
title: 0015 VieNeu-TTS v3 Turbo on device, TinyVoca as fallback
description: Amends 0010 — adds VieNeu v3 Turbo (vendored vieneu-tts-web port, model on R2 via the Worker tts/ route) as the high-quality engine, keeps TinyVoca as fallback, no COOP/COEP, owner-curated voice catalog on R2 with a built-in default and a rollout switch; amends 0012 with engine value vieneu.
tags: [audiobook, tts, r2, worker, decision]
status: draft
generated: { by: claude-opus-5-5, at: 2026-12-11T16:00:00+07:00 }
---

# Context

[0010](/decisions/0010-on-device-tts.md) chose TinyVoca and rejected VieNeu Turbo as "too
slow". That verdict was based on ONNX Runtime with a single thread.

The owner now wants near-studio quality without a backend ([0001](/decisions/0001-no-backend-local-first.md)).
A browser port, `vieneu-tts-web` v0.5.0, runs Turbo on its own WASM SIMD kernels. The SA's
measurements are in `openspec/changes/add-vieneu-voices/feasibility.md`:
- On an M4 in Chrome, not isolated: RTF 0.11, or 0.18 with Safari's plain SIMD kernels.
- On the M4's efficiency cores (a stand-in for a phone): RTF 0.55–0.88.
- Upstream reports RTF 0.31 on an iPhone.

The download is about 272 MB. Model, preset voices, port, phonemizer and codec are all
Apache-2.0, and the model card states that the preset speakers consented.

# Decision

1. **Engine `vieneu`.** VieNeu-TTS v3 Turbo runs on the device through `vieneu-tts-web`
   v0.5.0 (commit c085c1d).
   - The port's built files are **vendored** in `src/tts/engines/vendor/vieneu-tts-web/` with
     its LICENSE and NOTICE, and pinned. It is not an npm dependency.
   - It runs on one thread. The model is never precached.
2. **TinyVoca stays** as the fallback. It is used before and during the download, after a
   refusal or deletion, on devices that fail the gate, and when Turbo fails mid-session.
   Switching happens at sentence boundaries and keeps the reading position.
3. **Model files are served by our Worker from R2** under `tts/vieneu-v<n>/`. They are public,
   support Range requests, are immutable, and are versioned by path.
   - The owner uploads them with wrangler, because the 104 MB backbone exceeds both GitHub's
     100 MB file limit and the Worker's request-body limit.
   - This amends 0010's "files from the app's own origin" for this engine only.
   - The app downloads in 8 MiB Range chunks, which can resume, then hands each assembled file
     to the port's Cache Storage bucket.
4. **No COOP/COEP.**
   - Isolation gives almost no speed for this port.
   - Under `require-corp`, the no-cors Google Form posts (0007, 0011) would reject after
     arriving, and the outbox would resend them as duplicates.
   - Covers from R2 have no CORP header and would be blocked.
5. **Device gate.**
   - Static: WASM SIMD, module workers, and `deviceMemory ≥ 3` where the browser reports it.
   - Before the offer: a hint from TinyVoca's own speed on the device (RTF > 0.5 means the
     download is not offered).
   - After the download: a probe that requires Turbo RTF ≤ 0.8.
   - The owner's real-device test may retune these thresholds. Reference phones (owner,
     2026-12-11): Samsung Galaxy S26 Ultra and iPhone 14. Both are high-end, so the
     thresholds stay estimates for mid-range phones; the probe and the runtime fallback guard
     those.
6. **Voice catalog.**
   - The owner curates `tts/voice-catalog.json` on R2 (version 1). It tags each preset with
     gender, age and role, and maps genres to narrator voices. It is published from the
     deployer.
   - The app validates it against the vendored preset list and falls back to its stored copy,
     then to a built-in default.
   - The catalog's `rollout` (`beta` or `on`) gates the public release on the owner's
     real-device test.
7. **Per-book voices.**
   - The narrator comes from the genre unless the reader picks one.
   - Dialogue (`data-character` + `books/<slug>/voice_glossary.json`) gets a random voice once
     per character from the matching gender and age group.
   - Both live in device `settings` (`audio.book.<slug>`), never on a server.
8. **Voice changes apply from the next sentence on every engine** (owner, 2026-12-11: "Bất kể
   model nào, chỉ đọc câu tiếp theo."). The sentence being spoken is never restarted; this
   replaces today's restart of the current sentence (`src/tts/player.ts` `setPrefs`).
9. **Release defaults** (SA recommendations, owner did not object at the EA gate): TinyVoca's
   pack keeps its one-tap confirm; P1 ships the time stretch for the reader's speed on Turbo;
   P1 ships `rollout: beta` until the owner's device test passes.
10. **Listen stats** ([0012](/decisions/0012-anonymous-listen-stats-d1.md)) accept the engine
   value `vieneu`. No schema change. The Worker is deployed before the app.

# Consequences

- **Readers:** an optional download of about 272 MB. Expect 350–500 MB of memory while it
  plays and about 10× TinyVoca's CPU and battery use. The reader's speed setting on Turbo
  needs a time stretch in the app.
- **Repo:** about 4.7 MB of vendored code. App precache: about 1.6 MB more JS. The 3.4 MB g2p
  wasm is runtime-cached once the pack is downloaded.
- **Owner:**
  - uploads the model with wrangler;
  - publishes the catalog;
  - runs the device test before `rollout: on`.
- **Upgrading the port or model** is deliberate: a new vendored copy, a new `vieneu-v<n>` R2
  path, and new cache names.
- **Still unverified:** listening with the screen locked on iOS and Android, as for TinyVoca.
  The release gate covers it.

# Amendment

- 2026-12-14 (v1.5.0), lighter Turbo on phones (owner asked; Nano was rejected again, because
  the port is Turbo-only and Nano measured RTF ≈ 1.25 on an M4 in 0010):
  - **Merged renders.** Up to 4 neighbouring Turbo sentences (same section and voice, plain
    sentence ends, ≤ 180 characters together) go to the port in one call, saving its fixed cost
    of about 0.5–1.4 s per call on a phone. The render is cut back into one clip per sentence at
    the model's own pauses (`src/tts/split-pcm.ts`), so highlighting, pause and skip stay per
    sentence. The first, streamed sentence is never merged.
  - **Less wasted work.** The look-ahead starts at 10 s of estimated audio and grows to 20 s once
    60 s have played. Renders dropped by a voice or speed change are cancelled.
  - **Idle release.** After 5 minutes paused (1 minute while the page is hidden), Turbo is freed
    (350–500 MB). Resuming loads it from the cache and restarts the current sentence.
  - **Heat fallback.** The engine's RTF is now the port's own compute time (`stats.ms - idleMs`)
    weighted by audio length, not wall time that included waiting behind earlier sentences. If
    it stays above 0.95 for 4 Turbo sentences in a row, the session falls back to TinyVoca with a
    "máy đang nóng" notice. Unlike an underrun, this does not record the probe as `slow`.
  - **Battery saver** (`audio.prefs.hqSaver`, off by default): with Turbo on, narration uses the
    built-in voice and only dialogue uses Turbo. Needs the TinyVoca pack, which is checked only
    once the saver is on.
