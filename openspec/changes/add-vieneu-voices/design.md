# Design: add-vieneu-voices

Read these first: `proposal.md` (AC1–AC17, P1–P3) and `feasibility.md` (measurements and the
COOP/COEP analysis). Decision [0015](/knowledge/decisions/0015-vieneu-turbo-on-device.md) is a
**draft until the owner verifies it**; it amends 0010 and 0012. The UI is in `ui.md`.
Baseline is main@050bb7f, v1.2.0.

## Context (code this change extends)

- `src/tts/types.ts`: `Engine` is either a `BufferEngine` (`synth → Pcm`) or a `LiveEngine`;
  `Voice.engine` is `'tinyvoca' | 'system'`.
- `src/tts/engines/index.ts`: `createEngineStore().engineFor(name)` loads TinyVoca lazily.
- `src/tts/engines/tinyvoca*.ts`: ORT WASM, 1 thread. Its pack is `src/tts/voice-pack.ts`
  (27 MB, own origin, Cache Storage `tts-voice-pack`, one confirm tap).
- `src/tts/player.ts`:
  - `run(from)` resolves **one** engine per run and renders `AHEAD = 4` sentences ahead.
  - `setPrefs()` stops (`halt()`) and **restarts the current sentence** when the voice changes.
  - After `MAX_FAILURES = 3` failures the player goes to the `error` state.
- `src/tts/prosody.ts` picks `prefs.voice` / `prefs.dialogueVoice` per utterance.
- `src/tts/prefs.ts`: `settings['audio.prefs']`; the voice regex is
  `^(tinyvoca:[0-2]|system:.+)$`.
- `src/tts/segment.ts` builds `Utterance { text, start{node,offset}, end, pause, heading, dialogue,
  chapterStart }`. It is deterministic for the same markup, and `splitDialogue` uses quote/dash
  heuristics.
- `src/ui/reader/useListen.ts`:
  - The session wiring checks `packReady()` before TinyVoca plays, and calls `onNeedVoice()` if
    the pack is missing.
  - `metaOf()` derives the listen-stats engine from the prefs.
- `src/ui/audio/AudioPanel.tsx` is used by both the reader's `AudioSheet.tsx` and Settings. It
  holds the global voice, style, music and jingle controls and the TinyVoca pack download.
  `src/ui/reader/ListenBar.tsx` has a status line with `aria-live`.
- Stats:
  - `src/tts/listen-session.ts` (`ListenEngine`) and `src/stats/listen-recorder.ts`.
  - `worker/src/listens.ts:73` silently **drops** rows whose engine is not `tinyvoca` or
    `system` (they count as `rejected`).
  - `deployer/src/listen-summary.ts` and `ui/ListenSection.tsx` sum the engines.
- `worker/src/handler.ts`:
  - Public keys are `catalog.json`, `counts.json` and `books/**`.
  - Range requests are served **only for `.epub`**.
  - `ADMIN_KEY` allows `catalog.json` and `books/<slug>/{cover.jpg,metadata.json,<slug>.epub}`.
  - `cacheControlFor`: keys with `?v=` are immutable; other keys get 300 s.

## Goals / Non-goals

Goals:
- P1:
  - Turbo runs on the device, using a pinned, vendored port.
  - The opt-in pack (~272 MB) comes from R2 and downloads in resumable chunks.
  - A speed/memory probe decides whether the device can use Turbo.
  - Engines switch at sentence boundaries both ways, with TinyVoca as the fallback.
  - A built-in voice catalog sets the genre narrator; the reader can pick a narrator per book.
  - Listen stats record the `vieneu` engine.
  - A rollout switch makes the owner's real-device gate possible.
- P2: the deployer's "Giọng đọc" tab edits `tts/voice-catalog.json` on R2 and publishes it.
- P3: `data-character` dialogue voices, assigned at random per character, stored per book,
  with a character picker.

Non-goals:
- COOP/COEP, multithreading and WebGPU.
- Cloning, new presets, server rendering.
- Producing glossaries or markup (the translation pipeline does that).
- Guessing speakers from unmarked text.
- Pitch, "expressive" and dialogue-pitch shading on Turbo (the model carries its own prosody).

## Decisions (summary; the record is 0015)

1. **Engine:** VieNeu-TTS v3 Turbo through the vendored `vieneu-tts-web` v0.5.0 (commit c085c1d),
   its own WASM SIMD kernels, not isolated, threads 1. Engine name: **`vieneu`**.
2. **Fallback chain:** `vieneu` → the reader's `prefs.voice` engine (`tinyvoca`, or `system` if
   the reader chose it) → `onNeedVoice()`, which offers TinyVoca's 27 MB pack.
3. **Model hosting:** the 8 model files (271,806,804 bytes) live under R2
   `tts/vieneu-v1/<file>`. The Worker serves `tts/**` publicly with Range support. The **owner**
   uploads them with `wrangler r2 object put`, because the 104 MB backbone exceeds the Worker's
   100 MB request-body limit.
4. **No cross-origin isolation** (feasibility §3): it would duplicate Google Form posts and block
   covers.
5. **Voice catalog:** the app reads `tts/voice-catalog.json` from R2, validates it against the
   vendored preset list, and otherwise uses a built-in default. The catalog also carries
   **`rollout`**, the release gate (AC17).
6. **Per-book choices** live in `settings['audio.book.<slug>']`. No Dexie migration (schema
   stays v8).
7. **Voice changes never restart the spoken sentence**, on any engine (owner Q6, E4).
8. **The page follows the sentence that is playing**; a tap that does not change the page is
   not a page turn, and following resumes when the reader returns to the playing page (Q;
   a reader-behaviour fix, recorded here and in the `audiobook` spec, not in 0015).

## Module boundaries (the TL splits tasks on these lines)

| # | part | files (new = N) | phase |
|---|---|---|---|
| A | Vendored engine | N `src/tts/engines/vendor/vieneu-tts-web/**` (the port's built `dist/` JS, `sea_g2p_bg.wasm`, its `LICENSE` and `NOTICE`; we copy it as-is and never edit it) + N `src/tts/engines/vendor/vieneu-tts-web/README.md` (pin: repo, tag, commit, date, how to refresh) | P1 |
| B | Turbo engine adapter | N `src/tts/engines/vieneu.ts` (`createVieneu`), `src/tts/engines/index.ts`, `src/tts/types.ts` | P1 |
| C | Pack downloader | N `src/tts/vieneu-pack.ts` (files, chunked Range download, assembly, ready/delete) | P1 |
| D | Probe and device gate | N `src/tts/vieneu-probe.ts` | P1 |
| E | Engine selection and switching | `src/tts/player.ts`, N `src/tts/engine-choice.ts` (pure), `src/ui/reader/useListen.ts` | P1 |
| F | Voice catalog | N `src/tts/voice-catalog.ts` (types, `parseVoiceCatalog`, resolution), N `src/tts/voice-catalog-default.ts`, N `src/tts/voice-catalog-repo.ts` (fetch/store) | P1 (contract shared with P2) |
| G | Per-book voices | N `src/tts/book-voices.ts` (settings key, narrator resolution, P3 assignment), `src/tts/prosody.ts` (voice comes from a resolver) | P1 narrator, P3 characters |
| H | Time stretch (reader's speed on Turbo) | N `src/tts/time-stretch.ts` (pure WSOLA), `src/tts/audio-out.ts` | P1 (decided Q3) |
| I | Reader UI | `src/ui/audio/AudioPanel.tsx` (global "Giọng chất lượng cao" section), N `src/ui/audio/HqVoiceCard.tsx` (W3), N `src/ui/reader/BookVoiceSheet.tsx` (W2), `src/ui/reader/ListenBar.tsx` (chip, speaker label), `src/ui/reader/AudioSheet.tsx`, `src/ui/reader/ReaderPage.tsx` (wiring) | P1 (P3 character rows) |
| J | Listen stats | `src/tts/listen-session.ts`, `src/stats/listen-recorder.ts`, `worker/src/listens.ts`, `deployer/src/types.ts`, `deployer/src/listen-summary.ts`, `deployer/src/ui/ListenSection.tsx` | P1 |
| K | Worker routes | `worker/src/handler.ts` (`isPublicKey`, Range for `tts/`, `cacheControlFor`, `contentTypeFor`, `ADMIN_KEY`) | P1 (`tts/` read), P2 (catalog PUT), P3 (glossary PUT) |
| L | Build/SW | `vite.config.ts` (runtime cache `tts-engine` for the vendored wasm; precache stays ≤ 3 MB per file), `playwright.config.ts` (`VITE_TTS_FAKE_VIENEU`) | P1 |
| M | Deployer catalog tool | N `deployer/src/voice-catalog-edit.ts` (pure model), N `deployer/src/ui/VoicesTab.tsx`, `deployer/src/app.tsx` (tab `voices`) | P2 |
| N | Glossary and markup | N `src/tts/glossary.ts` (`parseGlossary`, fetch/store), `src/tts/segment.ts` (`speaker`), `src/tts/types.ts` | P3 |
| O | Owner tooling and playbook | N `scripts/tts-pack.mjs` (fetches the pinned files from HF/GitHub, checks sizes and sha256, prints the `wrangler r2 object put` lines; never runs wrangler itself); playbook text is the SA's job (`knowledge/playbooks/deploy-r2-worker.md`) | P1 |
| Q | Page follows the spoken sentence (see that section) | `src/reader/foliate-adapter.ts` (real-move check), N `src/reader/relocate-move.ts` (pure), `src/ui/reader/useListen.ts` (auto-resume, mid-sentence turn), `src/tts/audio-out.ts` (`clipProgress()`), `src/tts/player.ts` (emit contract only) | P1 |
| P | Release | `package.json` (minor bump), `src/changelog.ts` (top entry) | last task of P1 and P3 |

A dev never edits A; it is refreshed only by copying a new pinned release. Vendoring follows
decision 0010 (TinyVoca's G2P is vendored the same way). It is not an npm dependency: the GitHub
install builds with rolldown during `npm ci`.

## Contracts

### B. Engine adapter (`src/tts/engines/vieneu.ts`)

```ts
export type EngineName = 'vieneu' | 'tinyvoca' | 'system'            // types.ts; Voice.engine: EngineName
export interface Pcm { samples: Float32Array; sampleRate: number }    // unchanged (Turbo: 48000)
export interface BufferEngine {
  kind: 'buffer'
  synth(text: string, p: SpeakParams, opt?: { onPiece?: (pcm: Pcm) => void; signal?: AbortSignal }): Promise<Pcm>
  flush(): void
  /** Turbo only: seconds of compute per second of audio over the last N sentences (for D/E). */
  rtf?(): number | null
}
export interface VieneuEngine extends BufferEngine { destroy(): void }
export function createVieneu(o: {
  files: Record<VieneuFileName, string>   // R2 URLs from vieneu-pack.ts
  cacheName: string                       // = VIENEU_CACHE (C)
  prefillWorker: boolean                  // false on coarse-pointer devices unless deviceMemory ≥ 6
}): Promise<VieneuEngine>
```

- `SpeakParams.voice` is `vieneu:<catalogId>`. The adapter maps it to the port's preset name
  through the catalog's `preset` field; an unknown id uses the catalog default narrator.
- `rate`, `pitch` and `pause` are ignored by the model. `rate` is applied by H.
- `synth` calls `VieneuTTS.synthesize(text, { voice, signal, onAudio })`. It does **not** set
  `realtime`: the player paces rendering itself (E).
- Errors are mapped as follows. The worker `error` event, a rejected `load()`, or a
  `RangeError` / `WebAssembly.RuntimeError` ("out of memory") → `EngineFailure` with
  `kind: 'crash'`. An abort → `Flushed` (as TinyVoca does today).
- `engines/index.ts`: `engineFor('vieneu')` creates at most one instance per store, and
  `release(name)` disposes it (frees about 350–500 MB).

### C. Pack downloader (`src/tts/vieneu-pack.ts`)

```ts
export const VIENEU_CACHE = 'vieneu-pack-v1'           // the port's own cache bucket (cacheName)
const PARTS_CACHE = 'vieneu-parts-v1'                    // chunk store while downloading
export const VIENEU_FILES: { name: VieneuFileName; key: string; size: number; sha256: string }[]
// key = `tts/vieneu-v1/<port file name>`; sizes = the port's MODEL_FILES; sha256 from scripts/tts-pack.mjs
export const VIENEU_BYTES = 271_806_804
export type PackState =
  | { s: 'absent' } | { s: 'ready' }
  | { s: 'downloading'; done: number; total: number }
  | { s: 'paused'; done: number; total: number; why: 'offline' | 'cancelled' | 'error' | 'no-space' }
export function vieneuUrls(r2Base: string): Record<VieneuFileName, string>
export async function packState(): Promise<PackState>            // cheap: no 100 MB reads
export function downloadVieneu(r2Base: string, onState: (s: PackState) => void): { cancel(): void; done: Promise<PackState> }
export async function deleteVieneu(): Promise<void>               // both caches + settings marker
```

Algorithm:
- **Space check.** Before downloading, `navigator.storage.estimate()`: require
  `quota − usage ≥ remaining bytes × 1.3 + 50 MB`. If not → `paused/no-space`.
- **Chunks.** Fixed 8 MiB per chunk (`bytes=a-b`), keyed `${url}#${index}` in `PARTS_CACHE`.
  At most 2 requests in flight. A response must be `206` with
  `Content-Range: bytes a-b/size`, where `size` matches; otherwise it counts as an error.
- **Resume.** On start, chunks already in `PARTS_CACHE` are skipped and counted as done. After a
  cut, the download continues from the first missing chunk (AC2). A retry of the same chunk
  backs off 1 s, 4 s, 16 s, then goes to `paused/error`. `navigator.onLine === false` or a
  `TypeError` from fetch → `paused/offline`.
- **Assembly.** When a file's chunks are complete, build
  `new Blob(parts)` → sha256 (`crypto.subtle.digest` over `arrayBuffer()`, one file at a time).
  On a mismatch, drop that file's chunks and go to `error`. On a match,
  `cache.put(fileUrl, new Response(blob, { headers: { 'content-length': size } }))` into
  `VIENEU_CACHE`, then delete the chunks.
  The port then finds the file through `cache.match(url)` with the right size, which it checks
  (`worker.ts` `download()`), and makes no network request.
- **Completion.** After the last file: `navigator.storage.persist()`, then warm the `tts-engine`
  runtime cache (L) by fetching the vendored `sea_g2p_bg.wasm` URL (imported with `?url`), then
  `settings['tts.vieneu.pack'] = { v: 1, readyAt }`. `packState()` = this marker plus a
  `cache.match` per file (headers only).
- **Delete.** `deleteVieneu()` deletes `VIENEU_CACHE`, `PARTS_CACHE`, the marker and the
  `tts-engine` entry. TinyVoca's pack is untouched.

### D. Probe (`src/tts/vieneu-probe.ts`)

```ts
export type Gate = { ok: true } | { ok: false; why: 'unsupported' | 'memory' | 'slow' }
export function staticGate(env?: { deviceMemory?: number; simd: boolean; moduleWorkers: boolean }): Gate
export function predictedSlow(tinyRtf: number | null): boolean           // tinyRtf > TINY_RTF_MAX
export async function probe(engine: VieneuEngine): Promise<{ rtf: number; firstAudioMs: number }>
export const TURBO_RTF_MAX = 0.8, TINY_RTF_MAX = 0.5   // constants; the owner's device test may retune (AC17)
// settings['tts.vieneu.probe'] = { rtf, firstAudioMs, at, appVersion, result: 'pass' | 'slow' }
```

1. **Before the offer (AC4)**, `staticGate`: the port's `supportIssue()` must be `null` (WASM
   SIMD, module workers, `deviceMemory ≥ 2` where reported). In addition we require
   `deviceMemory ≥ 3` where reported; iOS does not report it, so iOS passes this check.
2. **Cheap speed hint.** The player records TinyVoca's RTF on this device (compute ms ÷ audio
   ms, median of the last 20 sentences) in `settings['tts.tiny.rtf']`. If it is `> 0.5`, the
   offer is replaced by "weak device" (W3 weak).
   - Reasoning: on the M4, TinyVoca runs at 0.12 and Turbo with plain SIMD at 0.18, a ratio of
     about 1.5. So 0.5 corresponds to about 0.75 for Turbo.
   - The threshold is a starting value; the owner's device test confirms or retunes it.
   - Unknown (TinyVoca never played) means the offer is shown.
3. **Definitive probe**, once after the download and again when the app's minor version
   changes:
   - Load the engine, render one warm-up sentence, then two calibration sentences with the
     default narrator (about 8 s of speech).
   - Pass if RTF ≤ `TURBO_RTF_MAX`.
   - On failure: W3 "weak" after download. The pack is kept but not used, and the sheet offers
     [Xoá để giải phóng 272 MB]. AC4 ("or is told after the check").
4. **Runtime too slow** (AC6): see E. It writes `result: 'slow'`. The device is then re-probed
   only on the next app minor version or when the reader taps "Thử lại giọng chất lượng cao".

### E. Engine selection and switching

`src/tts/engine-choice.ts` (pure):

```ts
export interface EngineInputs { rollout: 'beta' | 'on'; beta: boolean; hq: boolean; pack: PackState;
  gate: Gate; probe: 'pass' | 'slow' | null; disabledThisSession: boolean; fallback: 'tinyvoca' | 'system' }
export function chooseEngine(i: EngineInputs): EngineName
// 'vieneu' iff (rollout === 'on' || beta) && hq && pack.s === 'ready' && gate.ok && probe === 'pass' && !disabledThisSession
// otherwise i.fallback (= engineOf(prefs.voice))
```

Player changes (`src/tts/player.ts`); the public API is unchanged except for the additions:

```ts
interface PlayerDeps {
  /** replaces prefs-based voice choice */
  voiceFor(u: Utterance, engine: EngineName): string
  engineFor(name: EngineName): Promise<Engine>
  /** new */
  onEngine(e: { name: EngineName; reason: 'start' | 'upgrade' | 'fallback' | 'user' }): void
}
interface Player {
  /** new: change engine at the next sentence boundary */
  useEngine(name: EngineName, reason: 'upgrade' | 'fallback' | 'user'): void
  /** new: voice/catalog change → re-render what has not started */
  voicesChanged(): void
}
```

Queue model: each queued item records the engine and voice it was rendered with
(`{ item, engine: EngineName, voice: string, pcm }`). Lookahead is counted in **seconds**:

- TinyVoca keeps `AHEAD = 4` sentences.
- Turbo keeps **≥ 20 s and ≤ 60 s** of rendered audio, estimated from syllables. This rides
  over short background throttles and is the battery cap.
- Rendering is sequential per engine, as today.

1. **Upgrade** (AC5: the download finished, or the probe passed during playback): `useEngine('vieneu', 'upgrade')`.
   - Pre-load: `engineFor('vieneu')` starts while the current engine keeps playing and filling.
   - When it resolves, the new engine renders the queue's **not-yet-playing** items in order,
     starting with the item after the one playing. The old renders stay as a bridge.
   - At each sentence boundary the player plays item *k*'s new render if it has resolved;
     otherwise it plays the old one. From the first new render played onward, only new renders
     are used: no flip-flopping, nothing cut, repeated or skipped.
   - Then: `flush()` + `release('tinyvoca')`, `onEngine({ name: 'vieneu', reason: 'upgrade' })`
     → toast "Đã chuyển sang giọng chất lượng cao" (M2).
   - If the pre-load fails, it is logged as a fallback and the current engine continues.
2. **Fallback** (AC6). Triggers:
   - a Turbo `EngineFailure` (crash or out of memory);
   - two failed sentences in a row;
   - **underrun**: twice within 60 s, the next item's render is still pending when the current
     clip has ended, and the wait exceeds 1.5 s.

   Action:
   - `disabledThisSession = true` (until `stop()` or leaving the book).
   - The **failed or pending item** is re-rendered with the fallback engine, then playback
     continues. The position is the item's own, so nothing is skipped and nothing that already
     played is repeated.
   - Queued Turbo renders that have resolved and lie *before* the failed item still play (they
     are already in order); the rest are dropped.
   - `release('vieneu')`, toast "Đã chuyển sang giọng dự phòng".
   - A `slow` trigger writes the probe result `slow`.
   - If the fallback engine cannot start (TinyVoca pack missing, no system voice), the player
     pauses at that item and `useListen` calls `onNeedVoice()`. That opens the TinyVoca
     download, which has the same one-tap confirm as today.
3. **User switch** (AC7: delete the pack or turn "Giọng chất lượng cao" off):
   `useEngine(fallback, 'user')`. Per AC7 it is **immediate** at the current sentence: the clip
   stops and the current sentence restarts with the fallback once it has loaded.
4. **Voice change** (AC13: narrator or character changed, or a new catalog arrives; also the
   global TinyVoca/system voice, speed, pitch and style in `audio.prefs`):
   `voicesChanged()` drops and re-renders the queued items not yet playing. The current clip
   finishes, so the change applies from the next sentence.
   - **Decided (owner Q6, gate EA): on every engine** (Turbo, TinyVoca, system) the change
     applies from the next sentence; the sentence being spoken is **never restarted**.
   - `setPrefs` no longer calls `halt()` for any of `voice`, `dialogueVoice`, `rate`, `pitch`,
     `expressive`, on any engine. It stores the prefs and calls `voicesChanged()`. One rule for
     all voice-shaping keys, so speed and style behave like the voice.
   - Paused with a suspended clip: resume finishes that clip, the next sentence uses the new
     settings. Paused while loading (nothing audible yet): the re-run renders with the new
     settings, which is not a restart of anything heard.
   - A system (live) voice speaks one sentence at a time, so "next sentence" is natural there.
   - Tests this changes: `tests/unit/tts-player.test.ts` "audiobook.voice.change: a new voice or
     speed is heard from the current sentence" (today expects `['a1', 'a1']`; becomes `a1`
     once, then `a2` with the new voice; the paused-speed half expects the resumed clip, not a
     re-render). The main spec scenario `audiobook.voice.change`
     (`openspec/specs/audiobook/spec.md:38–40`, "the current sentence is read again") is
     **MODIFIED** in this change's delta spec to "applies from the next sentence". No e2e test
     asserts the restart today.
5. **First audio** (AC17 "no gaps", BR "≤ ~3 s"):
   - For the first Turbo item after `start` or a jump, the player passes `onPiece` and plays
     pieces as they arrive (`out.playVoicePieces`: AudioBufferSourceNodes scheduled back to
     back on the context clock, 0.3 s lead).
   - Later items are whole renders.
   - E-core proxy (feasibility §1): first audio about 1.4–2.1 s.

`useListen.ts`:
- It builds `EngineInputs` from the stored prefs, pack, probe, rollout and beta (see F/G).
- It calls `player.useEngine(...)` when `packState()` turns `ready` during a session; the
  download runs in the panel and `useListen` subscribes to it.
- `metaOf()` uses the **playing** engine (`onEngine`), not the prefs.
- The `packReady()` check before start applies only when the chosen engine is `tinyvoca`.

### F. Voice catalog

R2 key **`tts/voice-catalog.json`**. It is public through the Worker with `max-age=300` and
an ETag. The owner publishes it with the P2 deployer tab (admin `PUT`).

```ts
export interface VoiceCatalogV1 {
  version: 1
  updatedAt: string                         // ISO, set by the deployer
  model: 'vieneu-v3-turbo'
  rollout?: 'beta' | 'on'                   // default 'on' when absent
  voices: {
    id: string                              // /^[a-z0-9-]{1,40}$/, unique, stable (ascii slug of the preset name)
    preset: string                          // the port's preset name, must exist in the vendored voices list
    gender: 'male' | 'female'
    age: 'young' | 'old'
    roles: ('narrator' | 'dialogue')[]      // non-empty, no duplicates
  }[]                                       // 1..100
  narrators: { default: string; genres: Record<string, string> }  // genre (canonical name) → voice id
}
export interface VoiceCatalog extends VoiceCatalogV1 { source: 'r2' | 'stored' | 'builtin' }
export function parseVoiceCatalog(raw: unknown, presets: ReadonlySet<string>): VoiceCatalogV1 | null
export function narratorFor(cat: VoiceCatalog, genres: string[]): string        // AC9
export function dialoguePool(cat: VoiceCatalog, gender: 'male' | 'female', age?: 'young' | 'old'): string[]
```

Validation (pure; **item-level drop, file-level fallback**):
- **File level:** `version === 1` and `model` matches, else `null`.
- **Voices:** a voice with an unknown `preset`, a bad enum or an empty `roles` is dropped; a
  duplicate id keeps the first.
- **Genres:** a genre entry pointing at a missing or non-narrator voice is dropped. Genre keys
  are compared with `genreKey()` (`src/domain/genre.ts`).
- **Default narrator:** if `narrators.default` is invalid, the first narrator voice is used.
  With no narrator voice at all → `null`.
- **Result:** `null` → the stored copy, then the built-in (AC15). The app never shows an error
  for this.

`narratorFor(cat, genres)` returns the narrator of the first of the book's genres (in
`books.genres` order) found in `narrators.genres`, else `narrators.default` (AC9).

Repo (`voice-catalog-repo.ts`):
- At app start (after the catalog sync, non-blocking) and when W2 opens, if the stored copy is
  more than 10 min old: `GET ${r2}/tts/voice-catalog.json` with `If-None-Match`.
- A `200` that parses is stored in `settings['tts.voiceCatalog'] = { body, etag, fetchedAt }`.
  A `304` refreshes `fetchedAt`.
- 404, offline, or an unparseable file: keep the stored copy, else the built-in.
- So readers get a new catalog on their next app start or the next time they open the sheet
  (AC14), with no release. A catalog arriving during playback triggers `voicesChanged()`.

**Built-in default** (`voice-catalog-default.ts`, `rollout: 'beta'` in the P1 release). This is
the SA's proposal from the port's metadata; the owner overrides it in P2:

| role | male young | male old | female young | female old |
|---|---|---|---|---|
| narrator | thien-minh, thai-son, thanh-binh | duc-tri, thien-tam-duc | quynh-anh, ngoc-linh, kim-thanh, thuc-doan, my-duyen | mai-anh |
| dialogue | hai-dang, adam-bua, quoc-tuan, quang-son, minh-duc, minh-triet | adam, pham-tuyen, xuan-vinh | truc-ly, doan-trang, ngoc-tran, thuy-dung | mai-anh, ngoc-huyen |

Genres → narrator:
- Kinh dị, Linh dị, Trinh thám, Huyền nghi → `duc-tri`
- Ngôn tình, Đam mỹ, Bách hợp, Thanh xuân → `quynh-anh`
- Tiên hiệp, Huyền huyễn, Kiếm hiệp, Võ hiệp, Lịch sử, Quân sự → `thien-minh`
- Khoa huyễn, Đô thị, Hệ thống, Võng du → `thai-son`
- Gia đấu, Cung đấu, Điền văn, Cổ đại → `ngoc-linh`
- default → `thien-minh`

Ids are the ASCII slugs of the 25 preset names (`slugify` from `src/domain/slug.ts`).

**Rollout (AC17).**
- `'beta'`: Turbo is offered only on devices where `settings['tts.beta'] === true`. The flag is
  set by opening `https://ebook.fiddle.vn/?hq-beta=1`; `main.tsx` reads `location.search` once,
  stores the flag and removes the parameter.
- `'on'`: Turbo is offered to everyone.
- The P1 release ships `'beta'` built in. After the owner's device test passes, the owner
  publishes a catalog with `rollout: 'on'` (or a patch release flips the built-in).

### G. Per-book voices (`src/tts/book-voices.ts`)

```ts
// settings['audio.book.<slug>']
export interface BookVoicesV1 {
  v: 1
  narrator?: string                     // catalog voice id chosen by the reader; absent = genre default
  characters: Record<string, string>    // glossary canonical name → voice id (P3)
  userSet: string[]                     // character names whose voice the reader chose (P3)
}
export function voiceFor(u: Utterance, ctx: { engine: EngineName; prefs: AudioPrefs; cat: VoiceCatalog;
  book: BookVoicesV1; genres: string[]; glossary: Glossary | null }): string
```

`voiceFor` is pure and replaces the voice choice in `prosody.ts` (prosody keeps rate, pitch and
gap).

- **Turbo:**
  1. If `u.speaker` resolves to a glossary character with an assigned voice that is still in
     the catalog → that voice.
  2. Otherwise, the narrator: `book.narrator` if it is still in the catalog with role narrator,
     else `narratorFor(cat, genres)` (AC9, AC15).
- **TinyVoca or system (AC8):** `u.dialogue && prefs.dialogueVoice ? prefs.dialogueVoice :
  prefs.voice`, exactly as today. The per-book Turbo choices are never read or written.
- "Về mặc định" (AC13): deletes `narrator`, and every name in `userSet` gets a fresh automatic
  pick (step 3 below). Automatic picks the reader never touched stay.

### N. Glossary and markup (P3)

- **Markup:** `<p data-character="Trần Mộ">"…"</p>`, or an inline
  `<span data-character="X">"…"</span>` wrapping exactly the quoted text, quote marks included.
- **Segmenter:** `segment.ts` adds `speaker?: string` =
  `u.start.node.parentElement?.closest('[data-character]')?.getAttribute('data-character')?.trim()`.
  - Any utterance with a speaker gets `dialogue: true`.
  - `span` is not a block, so utterance indexes do not change and saved positions stay valid.
  - A bare `character` attribute is **not** read: the contract is `data-character`, and the
    pipeline produces EPUB 3.
- **Glossary contract** (proposal "accepted"): `books/<slug>/voice_glossary.json`,
  `{ version: 1, characters: [{ name, aliases?, gender, age? }] }`.
- `parseGlossary(raw)`:
  - version 1, ≤ 500 characters;
  - `name` 1–80 chars after trim; `aliases` ≤ 10;
  - gender `male | female`, age `young | old` or absent;
  - bad items are dropped, a bad file → `null` (AC12).
- **Matching:** `data-character` matches `name` or one of its `aliases` after **trim + NFC
  normalisation**. NFC is added because Vietnamese text can come composed or decomposed. An
  alias resolves to its character's canonical `name`.
- **Fetch:** when a Turbo session starts for the book, `GET ${r2}/books/<slug>/voice_glossary.json`
  (`no-cache`), at most once per 24 h per book.
  - Stored in `settings['tts.glossary.<slug>'] = { body | null, fetchedAt }`, so it works
    offline.
  - 404 → `null`, stored, so no refetch for 24 h.
- **Assignment** (AC10, AC11), on the first Turbo session with a glossary, then for any new
  name:
  1. Go through the characters sorted by `name`.
  2. For each one without a voice still in the catalog: `pool = dialoguePool(cat, gender, age)`
     minus the voices already used in this book (other characters and the narrator).
  3. Pick at random from what is left; if nothing is left, pick at random from the whole pool.
     An empty pool → no assignment, and the line uses the narrator (AC12).
  4. Store the result immediately.

  The random source is injected (`rand: () => number`) for tests.

### J. Listen stats

- `ListenEngine = 'tinyvoca' | 'system' | 'vieneu'`.
- `listen-session.ts`: `playing(now, meta)` closes the open session and opens a new one when
  `meta.engine` differs from the open session's engine, so minutes are attributed to each
  engine. The returned record is queued as today.
- `worker/src/listens.ts:73` allows `vieneu`. D1 `listen_stats.engine` is TEXT with no CHECK
  constraint, so **no migration**.
- Deployer: the `engines` record gains `vieneu`; the label reads "VieNeu".
- **Deploy order:** the Worker goes first. An older Worker silently drops `vieneu` rows (they
  count as `rejected` and the device deletes the batch).

### K. Worker routes

- `isPublicKey`: adds `key.startsWith('tts/')`.
- Range (206/416) is served for `.epub` **and** `tts/vieneu-*/**`. The rule becomes
  `rangeable(key)`.
- `cacheControlFor`:
  - `tts/vieneu-v<n>/**` → `public, max-age=31536000, immutable` (the path is versioned);
  - `tts/voice-catalog.json` → `public, max-age=300`.

  Edge cache: only full GETs with `?v=` are cached, as today. Range GETs go to R2 (about 34
  Class B reads per pack download).
- `ADMIN_KEY` adds `tts/voice-catalog.json` (P2) and
  `books/<slug>/voice_glossary.json` (P3). The model files are **not** admin-writable; the
  owner uses wrangler.

### M. Deployer "Giọng đọc" tab (P2)

- `voice-catalog-edit.ts` (pure):
  - `fromCatalog(catalog | null, presets)` gives the draft: every vendored preset becomes a
    row, missing ones get their tags from the built-in default.
  - `setVoice(draft, id, patch)`, `setGenre(draft, genre, voiceId | null)`.
  - `validate(draft) → { ok, problems[] }` uses the same `parseVoiceCatalog`.
  - `toCatalog(draft, now) → VoiceCatalogV1`.
- Genres listed: union of `KNOWN_GENRES`, the genres in the published `catalog.json`, and keys
  already present.
- Samples: the deployer runs the same vendored engine in the owner's browser, with the model
  files from R2 (cached once). It renders the two sample lines from `feasibility.md` round 2 on
  demand.
- Publishing is `PUT /admin/tts/voice-catalog.json` with `If-Match` against the loaded ETag, so
  two tabs cannot overwrite each other silently. A 412 shows "Có bản mới hơn — tải lại".

### Q. Page follows the spoken sentence (P1)

Owner, gate EA (verbatim): "Xử lý luôn chuyện trang không lật theo giọng đọc trong epic này".
The PO adds the matching AC (page-follow, AC18). It ships in **P1**: it does not depend on
Turbo, it fixes a defect every listener hits today, and the engine-switching work in E touches
the same `onState` path, so testing both together is cheaper than twice.

**How following works today** (main@050bb7f):
- The player emits `onState({ status: 'playing', pos })` once per sentence, right before its
  clip starts (`src/tts/player.ts:148`). `useListen.onState` calls `show()`
  (`src/ui/reader/useListen.ts:153–156`).
- `show()` (`useListen.ts:99–127`): if `followRef` is off, it only re-marks. Otherwise, if the
  sentence's **start** is inside the visible page range (`adapter.visible().range`, i.e.
  foliate's `lastLocation.range`, `src/reader/foliate-adapter.ts:210–215`), it marks; else it
  calls `adapter.goToRange(section, pick)` with a one-character range at the sentence start.
- `goToRange` → `renderer.goTo({ index, anchor })` → `#display` → public `scrollToAnchor`
  → relocate reason `'navigation'` (`node_modules/foliate-js/paginator.js:953–954, 1032`).
  That reason is not a user reason, so following stays on. Chapter crossings take the same
  path with a new `index` (section load, then anchor).
- Following turns **off** when a relocate arrives with `byUser`
  (`useListen.ts:212–217`). The adapter sets `byUser` from the renderer's reason:
  `USER_REASONS = ['page', 'snap', 'scroll']` (`foliate-adapter.ts:38, 116`). It turns back
  on with "Về chỗ đang đọc" (`locate`), "Đọc từ trang này" (`startHere`), sentence and chapter
  skips (`useListen.ts:263–274`); `seek` and TOC picks call `leave()` (`ReaderPage.tsx:418–429`).
- The reader is **paginated only**: `renderer.setAttribute('flow', 'paginated')`
  (`foliate-adapter.ts:118`); there is no scroll-mode setting (`src/reader/prefs.ts`). The
  scroll-flow paths of foliate (`paginator.js:552–557`, debounced `'scroll'`) never run.

**Root cause 1 (main): every touch on the page counts as "the reader turned the page".**
- foliate's `#onTouchEnd` calls `snap(vx, vy)` after **every** touch, including a plain tap
  with no movement (`paginator.js:889–899`).
- `snap()` → `#scrollToPage(samePage, 'snap')`; the position is unchanged, so `#scrollTo`
  goes straight to `#afterScroll('snap')` (`paginator.js:842, 929–932`), which dispatches
  `relocate` with reason `'snap'` (`paginator.js:987–1004`).
- The adapter maps `'snap'` to `byUser: true` (`foliate-adapter.ts:116`) → `useListen`
  turns following off (`useListen.ts:215`).
- On a phone the reader taps the middle of the page to show or hide the menu
  (`ReaderPage.tsx:239–241`) and to reach the player. The first such tap after listening
  starts silently stops following: the voice moves on, the page stays, and only the small
  "Về chỗ đang đọc" button hints at why. That matches the owner's report.
- Why tests missed it: every e2e tap uses `page.mouse.click` (`tests/e2e/reader-helpers.ts:81–85`),
  even in the `mobile` (Pixel 7, touch-capable) project, so `touchend` never fires. No unit
  test covers the adapter's `byUser` mapping, and `audiobook.follow.page`
  (`tests/e2e/listen.spec.ts:82–104`) only checks chapter skips and keyboard turns. No past
  commit touched this (`git log -- src/ui/reader/useListen.ts src/reader/foliate-adapter.ts`).

**Root cause 2 (secondary): a sentence that runs onto the next page.**
`show()` tests only the sentence **start** (`useListen.ts:111`). When a sentence starts at the
bottom of page N and ends on N+1, the voice reads N+1's text while N is shown; the page turns
only when the next sentence starts. With long Vietnamese sentences this is a visible lag on
roughly every page.

Checked and **not** a cause:
- Chapter boundaries: a reader's tap/key turn past the last page first scrolls to the trailing
  blank page with reason `'page'` (`paginator.js:1081–1083`), so it is seen as the reader's
  move; the voice crossing a chapter goes through `goToRange` with the new index (covered by
  `audiobook.follow.page`).
- Media keys: while listening they drive the player, not the page (`ReaderPage.tsx:149`;
  `useListen.ts:221–247`), and next/previous track already re-enable following.
- Background: on return `visibilitychange` calls `show()` (`useListen.ts:202–209`).

**Fix.**
1. **Count only real moves** (`src/reader/foliate-adapter.ts` + N `src/reader/relocate-move.ts`,
   pure):
   ```ts
   export interface PagePos { index: number; page?: number; fraction: number }
   /** True when the reader's own gesture changed the section or the page. */
   export function isUserMove(prev: PagePos, next: PagePos, reason: string | undefined): boolean
   // USER_REASONS.includes(reason) && (next.index !== prev.index
   //   || (next.page !== undefined ? next.page !== prev.page : Math.abs(next.fraction - prev.fraction) > 1e-3))
   ```
   The renderer listener keeps the previous `last` and sets
   `byUser = isUserMove(prevLast, newLast, reason)`. A tap, a long press or a small drag that
   snaps back to the same page is no longer a page turn. `byUser` has no other consumer
   (`grep byUser src`), so nothing else changes. The fraction branch keeps the rule correct if
   a scroll flow is ever added.
2. **Turn mid-sentence when the voice reaches the page end** (`useListen.ts`,
   `src/tts/audio-out.ts`):
   - `AudioOut.clipProgress(): number | null` — share (0..1) of the current voice clip already
     played, from `ctx.currentTime` against the clip's start and length. It freezes while the
     context is suspended (pause) and returns `null` for piece-streamed clips (first Turbo
     item, length unknown) and live engines.
   - In `show()`, when following and the sentence starts on the visible page but ends after it:
     `split = chars of the sentence inside the visible range / chars of the sentence` (from
     `Range.toString()` lengths). `useListen` then polls `clipProgress()` every 250 ms (one
     timer, only while such a split is pending, status `playing` and following). When it passes
     `split`, it calls `goToRange` with the first character after the visible range.
   - The poll is cleared on a new `pos`, pause, stop, follow off or `clipProgress() === null`
     (then the page turns at the next sentence, as today). Speaking speed is uniform enough per
     sentence for a character-share estimate; turning a moment early is fine, late is what the
     owner noticed.
3. **Player emit contract** (E; no new code beyond E's queue): `onState({ status: 'playing',
   pos })` fires **once per item when its audio starts** (after its render resolved; for the
   first streamed Turbo item, when the first piece is scheduled). Rendering, look-ahead fills,
   upgrade re-renders, `voicesChanged()` re-renders and fallback re-renders never emit a
   `pos`. So the page follows the sentence actually **playing**, never one being rendered 20–60
   s ahead.
   - Upgrade bridge: whichever engine's render of item k plays, `pos` k is emitted once.
   - Fallback at item k: k was never emitted (its render failed), so k is emitted when the
     fallback render starts.
   - User switch (AC7) restarts the current sentence: the same `pos` is emitted again; `show()`
     finds it on screen and only re-marks.
   - `clipProgress()` always describes the clip on the audio clock, so it follows the same rule.

**Rule when the reader pages away (decided by the SA, owner may override at gate plan):**
- A page turn **by the reader** (tap zones, swipe, arrow/space keys, slider, TOC) stops
  following, as today; the existing "Về chỗ đang đọc" and "Đọc từ trang này" buttons appear.
  Nobody is pulled back while reading ahead or looking back.
- **New: auto-resume.** If the reader's own turns bring the page holding the **playing
  sentence** back on screen, following resumes by itself and the two buttons disappear. In
  `onRelocate`: when `byUser` and the visible range contains the playing sentence's start,
  `setFollow(true)` instead of `false`.
- Following also resumes, as today, on locate, start-here, sentence/chapter skips (bar and
  headset). Play/pause alone does not move the page.
- No timer-based return: a reader who paged ahead on purpose keeps their page.
- A tap that does not change the page never stops following (fix 1).

**Tests.**
- Unit, N `tests/unit/relocate-move.test.ts`: `snap` to the same page → false; `snap` to
  another page or section → true; `page` → true; `navigation`/`anchor`/`selection` → false;
  fraction branch for a missing `page`.
- Unit, N `tests/unit/use-listen-follow.test.tsx` (fake adapter and fake player, like
  `tests/unit/use-listen-stats.test.tsx`): a relocate with `byUser: false` keeps following; a
  user move away shows `following: false`; a user move back onto the playing sentence resumes
  following; `pos` on screen → no `goToRange`; `pos` off screen → one `goToRange`; a sentence
  crossing the page end turns once when `clipProgress` passes the split; no turn while paused,
  when not following, or when `clipProgress` is `null`.
- Unit, `tests/unit/tts-player.test.ts` (extend, with E's fake engines): `playing` with `pos`
  is emitted once per item, in order, at playback start, including across an upgrade bridge and
  a fallback; no `pos` for renders.
- Unit, audio-out (N `tests/unit/audio-out-progress.test.ts` with a fake `AudioContext`):
  progress 0 → 1 over the clip; frozen while suspended; `null` for pieces.
- E2E, `tests/e2e/listen.spec.ts`:
  - N `audiobook.follow.turn`: a fixture chapter of at least 3 pages at 375 px (TL extends
    `scripts/make-fixtures.mjs` if `book-v1.epub` is too short); while listening with no input,
    the shown page number increases.
  - N `audiobook.follow.tap` (mobile project, `page.touchscreen.tap` on the middle, a new
    helper next to `tapTextArea`): toggling the menu by touch keeps following — the "Về chỗ
    đang đọc" button never appears and the page still turns. This is the regression test for
    root cause 1.
  - `audiobook.follow.page` (extend): after `pressNext`, pressing back to the playing page makes
    the two buttons disappear (auto-resume).
  - `tests/e2e/hq-voice.spec.ts`: during the upgrade scenario the page keeps following (fake
    Turbo).
- Spec delta (`audiobook`): MODIFY "Page follows the voice" — add scenarios
  `audiobook.follow.turn`, `audiobook.follow.tap`, and extend `audiobook.follow.page` with the
  auto-resume THEN.

## Data model and migration

- **Dexie: no change** (stays v8). New `settings` keys:

  | key | holds |
  |---|---|
  | `audio.book.<slug>` | per-book voices (G) |
  | `tts.voiceCatalog` | stored catalog copy (F) |
  | `tts.glossary.<slug>` | stored glossary (N) |
  | `tts.vieneu.pack` | pack-ready marker (C) |
  | `tts.vieneu.probe` | probe result (D) |
  | `tts.tiny.rtf` | TinyVoca speed on this device (D) |
  | `tts.beta` | beta flag (F) |

  Document them in `knowledge/data/settings.md` (SA, at archive).
- `AudioPrefs` gains `hq: boolean` (default `true`; `cleanAudioPrefs` fills it in when it is
  missing).
- **Migrating readers whose prefs point at TinyVoca:** nothing is rewritten.
  - `prefs.voice` stays `tinyvoca:N` or `system:…` and becomes the **fallback voice**.
  - Turbo is used only after the reader has downloaded the pack, which needs a tap, so nobody
    hears a new voice unasked.
  - Readers who chose a system voice keep it as their fallback.
  - The voice regex in `prefs.ts` stays as it is: Turbo voices never go into `audio.prefs`, only
    into `audio.book.<slug>`.
- Backup (`src/data/backup.ts`) already exports `settings`. New keys travel with it; the
  catalog and glossary copies are harmless.
- Cache Storage: adds `vieneu-pack-v1`, `vieneu-parts-v1` (transient) and `tts-engine`; keeps
  `tts-voice-pack`.

## Failure / offline behaviour

| situation | behaviour |
|---|---|
| Offline before or while downloading | W3 offline state; the download pauses and resumes from the last chunk on [Tiếp tục tải]; TinyVoca keeps playing (AC2) |
| Not enough space | `paused/no-space`, W3 error text "Không đủ dung lượng (cần ~N MB)"; nothing partial is lost |
| Checksum mismatch | that file's chunks are dropped, `error`; the retry fetches only that file |
| iOS app in the background during a download | the fetches stop; the chunks already stored are kept; the download resumes on [Tiếp tục tải] |
| Safari tab evicts storage after 7 days | `packState()` → `absent`; the offer reappears; the per-book choices (settings) survive only if IndexedDB survived; W3 recommends installing the app |
| Turbo pack ready, offline | Turbo works fully offline (model in Cache Storage, wasm in `tts-engine`, JS precached) (AC3) |
| Catalog or glossary unreachable or invalid | stored copy, else built-in or `null`; no UI error (AC12, AC15) |
| Turbo crash, OOM or underrun mid-chapter | fallback at the failed sentence (E2), toast, session disabled (AC6) |
| Fallback engine unavailable | pause at that sentence and offer the TinyVoca pack (`onNeedVoice`) |
| Old Worker gets `vieneu` rows | rows dropped (prevented by the deploy order) |
| Probe fails after the download | pack kept, unused; W3 weak; [Xoá] offered (AC4) |

## Risks

1. **Screen lock / background on iOS and Android** (unverified, and also open for TinyVoca,
   0010 task 1.7). The 20–60 s render-ahead covers throttling but not a suspended worker. AC17
   is the gate. If it fails: release with `rollout: 'beta'` only, or limit Turbo to foreground
   listening.
2. **Battery and heat:** about 0.6 s of CPU per second of speech on an iPhone (upstream). The
   render-ahead cap of 60 s keeps the work from bunching up. The owner's test measures drain per
   chapter.
3. **Memory:** 350–500 MB for Turbo, plus the reader, plus briefly TinyVoca during an upgrade.
   Phones use `prefillWorker: false`, and TinyVoca is released right after the switch. An OOM
   is handled as a fallback.
4. **Probe thresholds** (0.8 for Turbo, 0.5 for TinyVoca) are estimates. The owner's reference
   phones (Samsung Galaxy S26 Ultra, iPhone 14) are both well above mid-range, so AC17 can
   confirm Turbo on strong phones but **cannot** calibrate the thresholds for weaker ones. On
   weaker phones the static gate, the TinyVoca-RTF hint, the post-download probe and the
   runtime fallback (E2) remain the guard; the probe values that real readers' devices record
   are not reported anywhere (no telemetry is added), so a retune needs a new owner test on a
   cheaper phone if complaints appear.
5. **The port is experimental and has one maintainer.** It is vendored and pinned; an upgrade
   is a deliberate copy with a new `vieneu-v<n>` R2 path and cache names.
6. **Reader speed on Turbo** relies on a WSOLA time stretch (H). It may sound rough above
   1.3×. Decided (Q3): P1 ships it; AC17 listens at 1.0× and 1.3×.
7. **Precache size:** the vendored JS adds about 1.3 MB plus a 0.3 MB voices chunk to every
   install. The 3.4 MB g2p wasm is runtime-cached (L), not precached. The TL checks the build's
   precache list.
8. **First-time TinyVoca:** AC1 "TinyVoca starts at once" still needs TinyVoca's 27 MB pack
   (one tap today, decision 0010). Decided (Q1): the tap stays.
9. **Markup quality (P3):** if a span does not enclose exactly the quotes, the voice switches at
   the wrong point. That is the pipeline's contract; the app does not try to repair it.
10. **Engine switching is the complex part.** It needs strong unit tests with fake engines
    (below) before the UI is built.
11. **Page follow (Q)** changes how foliate touch relocates are read and adds a 250 ms poll
    while a page split is pending. A wrong split estimate turns a page slightly early; the
    poll stops whenever the page is not following.

## Version and release

- Merges into `main` do **not** trigger the pre-commit auto-bump (it fires only on commits made
  on `main`). So the **last task of P1** bumps the minor version (`node scripts/bump-version.mjs
  minor` → 1.3.0) and adds the top `CHANGELOG` entry in `src/changelog.ts`, 2–5 Vietnamese
  bullets.
- P2 touches the Worker, the deployer and `src/tts/voice-catalog.ts`: patch bump.
- P3: minor bump and a changelog entry.
- Release order for P1 (owner, per `knowledge/playbooks/deploy-r2-worker.md`, updated by the SA):
  1. `node scripts/tts-pack.mjs` → `wrangler r2 object put` the 8 files to `tts/vieneu-v1/`.
  2. Worker deploy (`tts/` route and the `vieneu` allow-list).
  3. App release (built-in `rollout: 'beta'`).
  4. **Owner device test (AC17)** on production, with `?hq-beta=1` on the reference phones
     **Samsung Galaxy S26 Ultra (Android, Chrome)** and **iPhone 14 (iOS, Safari and the
     installed app)** (owner, gate EA). On each:
     - a full chapter on Turbo with the screen locked; heat and battery (note % before and
       after); no gaps;
     - forced fallback (delete the pack mid-chapter, and airplane mode during the download);
     - a voice change mid-sentence is heard from the next sentence (Q6);
     - Turbo at speed 1.0× and 1.3× sounds acceptable (Q3, time stretch);
     - the page turns with the voice, including after tapping the menu open and closed (Q);
     - probe values (`tts.vieneu.probe`, `tts.tiny.rtf`) recorded in `.orchestra/runs/`.
     Both phones are high-end, so a pass says nothing about mid-range phones; the thresholds
     stay estimates for those (risk 4).
  5. If it passes: publish a catalog with `rollout: 'on'` (P2 tool, or a one-file wrangler put
     before P2 exists). Then a patch release flips the built-in to `'on'`.
  6. If it fails: stay on `beta`, and record the device results in `.orchestra/runs/`.

## Test strategy

Scenario ids follow `audiobook.*`, `listen-stats.*`, `worker.*` and `deployer.*` (the TL names
them in the specs).

**Unit (vitest)**

| area | file (new = N) | cases |
|---|---|---|
| C | N `tests/unit/vieneu-pack.test.ts` | fake fetch and Cache. A cut after chunk k resumes at k (AC2), checked by the `.offline` and `.resync` variants. A 200 instead of 206 is an error. A wrong total, a sha mismatch, no space and cancel are handled. Assembly puts exactly `size` bytes under the port URL. Delete clears everything. |
| D | N `tests/unit/vieneu-probe.test.ts` | static gate matrix; TinyVoca-RTF hint; probe pass/fail; re-probe on minor version |
| E | N `tests/unit/engine-choice.test.ts` | the whole `chooseEngine` truth table, including rollout and beta |
| E | `tests/unit/tts-player.test.ts` (extend) | Fake engines with controllable delays and failures. An upgrade mid-chapter plays every index exactly once, in order, and switches at a boundary (AC5). A failure at item k re-renders k with the fallback (AC6). An underrun ×2 triggers the fallback. A user switch restarts the current sentence (AC7). `voicesChanged` keeps the current clip and re-renders the next (AC13). `setPrefs` with a new voice, speed, pitch or style never restarts the current sentence, on TinyVoca and system too (Q6; rewrites the existing `audiobook.voice.change` case). `playing`+`pos` emitted once per item at playback start (Q). |
| F | N `tests/unit/voice-catalog.test.ts` | parse, item drops, file fallback, `narratorFor` genre order and default, removed-voice fallback (AC15) |
| G/N | N `tests/unit/book-voices.test.ts` | resolution order; TinyVoca ignores per-book choices (AC8); assignment stable across reload; distinct while the pool lasts (AC11); empty pool → narrator (AC12); reset keeps the automatic picks |
| N | `tests/unit/tts-segment.test.ts` (extend), N `tests/unit/glossary.test.ts` | block and inline `data-character`; indexes identical with or without markup; NFC/alias match; malformed → null |
| H | N `tests/unit/time-stretch.test.ts` | output length ≈ length / rate; rate 1 is the identity |
| J | `tests/unit/listen-session.test.ts` (extend), `tests/worker/listens.test.ts` (extend), `tests/deployer/listen-summary.test.ts` | engine split; `vieneu` accepted; old engines still accepted |
| K | `tests/worker/*.test.ts` | `tts/` public GET, Range 206/416, immutable cache-control, catalog 300 s, `ADMIN_KEY` additions, model keys not admin-writable |
| M | N `tests/deployer/voice-catalog-edit.test.ts` | draft round trip, validate problems, `If-Match` 412 |

**E2E (Playwright)**

- The default suites use a **fake Turbo engine**. `VITE_TTS_FAKE_VIENEU=1` is set in
  `playwright.config.ts`; `engines/index.ts` then returns a fake that renders tones proportional
  to the text length, with configurable latency and failure through `window.__fakeVieneu`. The
  flag is inlined as false in production and dropped from the build.
- `mockR2` serves small dummy `tts/vieneu-v1/*` files, with sizes and sha256 taken from a
  test-only manifest that the flag also selects.
- New `tests/e2e/hq-voice.spec.ts`:
  - offer → download with a cut mid-way → resume → ready (AC1–AC3), mobile and desktop
    (`.layout.narrow` / `.layout.wide`);
  - offline replay with Turbo;
  - upgrade during playback with the toast and no index skipped (the player exposes the played
    indexes on `window.__ttsPlayed` under the flag);
  - forced crash → fallback toast (AC6);
  - delete the pack → TinyVoca from the current sentence (AC7);
  - W2 narrator change applies from the next sentence (AC13);
  - with no catalog on R2 the built-in is used (AC15);
  - catalog `rollout: 'beta'` hides the offer unless `?hq-beta=1` is set.
- P3: a fixture EPUB with block and inline `data-character` and a glossary in `mockR2`. Each
  character's line is spoken with its stored voice (the fake engine records the voice ids), and
  the assignment survives a reload.
- P2: `tests/e2e/deployer-voices.spec.ts` covers tagging, publishing (`PUT` recorded) and the
  412 conflict.
- **Real model, local only:** `tests/e2e/hq-voice-real.spec.ts` is skipped unless
  `VIENEU_PACK_DIR` points at a local copy of the 8 files. It synthesises one sentence through
  the real vendored port. It is not in the merge gate.
- **Not covered by automation:** speed on phones, screen lock, heat, battery. AC17 covers
  these: owner, real devices.

## Owner decisions (gate EA, 2026-12-11)

The owner answered Q5 and Q6 and did not answer Q1–Q4; the SA's recommendations stand as
decisions (orchestrator default, owner informed).

1. **Q1 decided:** TinyVoca's 27 MB pack keeps its one-tap confirm the first time (decision
   0010); no silent download, even on Wi-Fi.
2. **Q2 decided:** the built-in catalog uses the SA's tagging in F (Mai Anh, Ngọc Huyền =
   "nữ già"; Đức Trí, Thiền Tâm Đức = "nam già" narrators) until the owner publishes a catalog
   with the P2 tool.
3. **Q3 decided:** P1 ships the WSOLA time stretch (H), so the reader's speed 0.7–1.5× works on
   Turbo.
4. **Q4 decided:** P1 is released with the built-in `rollout: 'beta'`; Turbo is offered only
   with `?hq-beta=1` until the owner's device test passes, then `rollout: 'on'`.
5. **Q5 answered:** reference phones are Samsung Galaxy S26 Ultra and iPhone 14 (release step
   4, risk 4).
6. **Q6 answered** ("Bất kể model nào, chỉ đọc câu tiếp theo."): on every engine a voice change
   applies from the next sentence; the current sentence is never restarted (E4).
7. **New scope** ("Xử lý luôn chuyện trang không lật theo giọng đọc trong epic này"): section Q,
   in P1. The user-paged-away rule there is the SA's recommendation.
