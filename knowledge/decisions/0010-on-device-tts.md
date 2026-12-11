---
type: Decision
title: 0010 On-device Vietnamese TTS
description: TinyVoca-Vi in an ONNX WASM worker as the built-in voice, device voices as fallback, files downloaded on request from the app's own origin.
tags: [audiobook, tts, onnx]
status: stable
generated: { by: claude-opus-5-5, at: 2026-12-03T07:00:00+07:00 }
verified:
  - { by: human:owner, at: 2026-12-03T09:30:00+07:00 }
---

# Context

The owner wants machine reading on the reader's device, mainly Vietnamese, natural, real time, in
the PWA (see [0001](/decisions/0001-no-backend-local-first.md)). GitHub Pages sends no COOP/COEP,
so WASM runs on one thread.

Candidates (sizes from Hugging Face; speed measured in Chrome on an Apple M4, 2026-12-03):

| voice | files | licence | speed | outcome |
|---|---|---|---|---|
| **TinyVoca-Vi 0.2.2** | 14 MB | Apache-2.0 | 14.6 s of audio in 1.7 s, 1 thread | chosen |
| VieNeu v3 Nano (LightVoice) | ~190 MB | Apache-2.0 | 9.6 s in 12 s (8 steps) to 32 s (16 steps, first run), multi-threaded WASM; WebGPU gave no result in 65 s | too slow |
| VieNeu v3 Turbo | ~290 MB | Apache-2.0 | upstream: ~3x slower than Nano | too slow |
| Supertonic 3, KorvaTTS | ~400 MB | OpenRAIL; Apache-2.0 | not measured | too big for phones |
| Trà Đá 10M | 13–25 MB | weights CC BY-NC-SA | not measured | non-commercial |
| Device voices | 0 | — | — | fallback: quality varies, some devices have none, cannot be mixed |

# Decision

- TinyVoca-Vi (owner, 2026-12-03) with `onnxruntime-web` 1.27.0; device voices as fallback.
- Files are served from the app's own origin (`public/tts/`), not from Hugging Face, and are
  downloaded into Cache Storage only after the reader confirms the size (owner, 2026-12-03, to
  spare bandwidth; a warning is added on mobile data or data-saver); never precached.
- The text front-end is vendored (`src/tts/engines/vendor/`), pinned to a commit.
- Music and chapter sounds: built-in ones are synthesised; readers may add their own files, kept in
  [audioTracks](/data/audio-tracks.md).

# Consequences

- Three Northern female voices. The model is young (published 2026-11-29): its files are pinned in
  the repo, and another model is one new engine.
- Repo and deploy grow by about 28 MB.
- Playback with a locked screen on iOS is unverified.

# Amendment

- 2026-12-11: [0015](/decisions/0015-vieneu-turbo-on-device.md) (draft) adds VieNeu v3 Turbo as the high-quality engine served from R2; TinyVoca stays as fallback.
