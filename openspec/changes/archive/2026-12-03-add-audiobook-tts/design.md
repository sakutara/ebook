## Context

GitHub Pages sends no COOP/COEP headers, so WASM has one thread. Phones are the main target. Text must stay on the device.

## Decisions

Voice choice and measurements: `knowledge/decisions/0010-on-device-tts.md`.

- `src/tts/segment.ts` builds utterances from a section document. It is deterministic, so the detached document (read ahead, also in the background) and the rendered one (highlight) line up by index.
- `src/tts/player.ts` renders four utterances ahead and is free of browser APIs; `audio-out.ts` owns Web Audio. Timing uses the audio clock, because page timers are throttled in the background.
- Engines are `buffer` (samples we can queue and mix) or `live` (device voices). A further voice model is a new `buffer` engine.
- Music goes through its own gain and fades out for the chapter sound. Long user music streams through a media element; chapter sounds are decoded and cut at 15 s.
- Voice files live in Cache Storage (`tts-voice-pack`), checked by size, removable.

## Risks

- iOS may suspend Web Audio in an installed PWA when the screen locks; needs a test on real devices. A silent media element, `audioSession.type = 'playback'` and the reader's wake lock reduce it.
- Three voices, all Northern and female; style tags and male voices need another engine.
