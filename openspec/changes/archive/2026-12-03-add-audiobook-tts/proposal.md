## Why

Readers want to listen. Step 1 of the audiobook work is machine reading in Vietnamese, rendered on the reader's own device, in the PWA, offline.

## What Changes

- Read a book aloud from the visible page, following the text: highlight, page turns, sentence and chapter skips, media-session buttons.
- Built-in Vietnamese voices (TinyVoca-Vi, ONNX in a worker), downloaded on request; device voices as the fallback.
- Reading style: speed, pitch, expressive shading, a separate dialogue voice.
- Background music and a chapter sound: built-in ones computed on the device, plus the reader's own files.
- One management panel, in the reader and in Settings.

## Capabilities

### New Capabilities

- `audiobook`: machine reading, voices, music, chapter sounds and their management.

## Impact

- New dependency `onnxruntime-web` 1.27.0 (owner-approved 2026-12-03); `public/tts/` adds about 15 MB and the build about 13 MB of WASM, outside the precache.
- Dexie v6 adds `audioTracks` (device only, not exported). See decision 0010.
