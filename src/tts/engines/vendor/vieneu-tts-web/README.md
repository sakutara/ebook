# Vendored: vieneu-tts-web

Pinned copy of the VieNeu-TTS browser port. Never edit the files in this folder by hand.
A refresh replaces them with a new build of the pinned release.

## Pin

- repo: https://github.com/webdev-toanpham/vieneu-tts-web
- tag: v0.5.0
- commit: c085c1d
- date: 2026-12-12

## Contents

- `dist/` — built JS (`index.js`, `worker.js`, `prefill-worker.js`, `helper.js`, `chunks/`),
  `*.d.ts` type declarations, and `dist/sea_g2p_bg.wasm` (3.4 MB). The wasm stays next to
  the worker, as upstream does (the worker loads it relative to `import.meta.url`).
- `LICENSE` and `NOTICE` — copied from the upstream clone (the sea-g2p license text is
  identical to `LICENSE`, so no separate file is kept).

## Refresh steps

1. `git clone https://github.com/webdev-toanpham/vieneu-tts-web <clone>`
2. `cd <clone> && git checkout c085c1d` (or the new tag's commit)
3. `npm ci`
4. `node scripts/build.mjs`
5. `tsc -p tsconfig.build.json`
6. Copy `dist/`, `LICENSE` and `NOTICE` from the clone into this folder, replacing the old ones
   (`cp -R <clone>/dist <this folder>/`), then update the pin above.
7. Run `npx vitest run tests/unit/vieneu-vendor.test.ts && npx tsc -b`.
