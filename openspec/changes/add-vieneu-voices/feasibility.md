# add-vieneu-voices — SA feasibility (round 1)

SA, 2026-12-11, main@050bb7f. I measured on this machine (Apple M4, 10 cores, 16 GB, macOS) with
Playwright Chromium (Chrome for Testing build 1255). The run used the browser port
`webdev-toanpham/vieneu-tts-web` at commit c085c1d (v0.5.0), with its `demo/bench.html`, on the
"long" text (about 18–19 s of speech) and with the model already cached. The raw results and the
harness stay outside git, in the SA's scratch directory.

## Verdict: **feasible-if**

1. **No cross-origin isolation in P1.** We do not need it (§3), and with `require-corp` the
   Google Form submissions would break.
2. **Model files hosted on R2 behind the Worker** (new public prefix `tts/**`), or pinned on
   Hugging Face if the owner accepts it. They cannot ship from GitHub Pages: the backbone file is
   104 MB, and GitHub limits a file to 100 MB. Decision 0010 ("files from the app's own origin")
   must be amended.
3. **Device gate.** The app measures speed on the device itself (on the preview, or on the first
   sentences). It keeps the new voice only when RTF ≤ 0.8 and the browser has WASM SIMD, module
   workers and ≥ 3 GB `deviceMemory` where the browser reports it. Otherwise it stays on TinyVoca
   (AC4).
4. **Real-device test before the EA is frozen** (owner, about 30 min). On a 4 GB iPhone
   (12/13-class) and a mid-range Android (Snapdragon 6/7-gen or Helio G99), check RTF, time to
   first audio, screen lock, heat and battery. This is the same gap as add-audiobook-tts
   task 1.7, which is still open.
5. **Voice groups.** "Giọng nữ già" (and possibly "nam già") has no matching preset (§2). The
   owner either renames or merges groups, or allows presets made offline from licensed clips,
   which the BR currently puts out of scope.
6. The port is pinned or vendored (Apache-2.0, NOTICE kept). Listen stats need a Worker update
   and a deployer update (§5).

## 1. Turbo speed

| setup (Chromium, M4) | RTF | first audio | load (cached) | renderer RSS peak* |
|---|---|---|---|---|
| isolated, 4 threads, relaxed SIMD | 0.10 | 0.24 s | 0.75 s | 1.19 GB |
| isolated, 2 threads, relaxed SIMD | 0.11 | 0.26 s | 0.72 s | 1.14 GB |
| not isolated, relaxed SIMD | 0.11 | 0.34 s | 0.83 s | 0.98 GB |
| not isolated, plain SIMD (what Safari/iPhone runs) | 0.18 | 0.61 s | 0.70 s | 1.17 GB |
| isolated, 2 threads, plain SIMD | 0.16 | 0.40 s | 0.73 s | 1.17 GB |
| **E-cores only** (`taskpolicy -c background`), not isolated, plain SIMD | **0.55** | 2.1 s | 3.7 s | 0.79 GB |
| E-cores, not isolated, plain, prompts read in the model's worker (`prefillWorker:false`) | 0.66 | 1.4 s | 2.9 s | 0.81 GB |
| E-cores, isolated, 2 threads, plain | 0.88 | 2.1 s | 3.4 s | 1.10 GB |
| E-cores, not isolated, relaxed | 0.68 | 2.1 s | 3.6 s | 0.88 GB |
| E-cores, short sentence (2.2 s of speech) | 1.19 | 1.5 s | — | 0.82 GB |

\* RSS summed over all renderer processes (page plus workers), sampled every 300 ms. The port
itself reports about 350 MB of WASM memory with `prefillWorker:false` and about 500 MB with the
default. The first download of about 272 MB took 13 s here, from Hugging Face over fast Wi-Fi.

- I could not get CDP CPU throttling to slow the workers: at 3× and 4× the RTF did not change,
  so those runs are not in the table. Instead I used the M4's efficiency cores as a stand-in for
  a mid-range phone.
- **WebGPU was not measured.** The port does not use ONNX Runtime, so it has no WebGPU path. With
  the official ONNX export, the int8 graph's quantised matmuls would need ORT-web's WebGPU EP.
  Decision 0010 already recorded no result after 65 s on WebGPU with VieNeu Nano. WebGPU is not
  needed, given the numbers above.
- **Mid-range phone estimates.**
  - From my M4 runs: the plain-SIMD RTF of 0.18 at 2–4× slower gives **RTF 0.35–0.7** and a
    first audio of 1.2–2.5 s. The E-core proxy (0.55–0.88) falls in that band.
  - Upstream measurements (port README, not mine): an iPhone (Safari 26.5) at RTF 0.31 with
    first audio at 0.86 s; an M4 slowed to a quarter as a "low-end Android" stand-in at RTF 0.61
    with first audio at 2.6 s.
  - The **fixed cost per chunk** of about 0.5–1.4 s means a short sentence on its own can exceed
    RTF 1. Only the average over several sentences stays below 1.
- **Gap-free playback is realistic at RTF ≤ ~0.8** with the existing synth-ahead queue
  (`src/tts/player.ts`, `AHEAD = 4` sentences).
  - The first sentence should be streamed with the port's `onAudio` pieces, not as a whole
    buffer. That keeps first audio within 3 s (AC4).
  - Synthesis should be capped about 30–60 s ahead of playback, as the port's `realtime` option
    does, to spare the battery.
  - Caching rendered audio is not needed for gap-free play. At 48 kHz float32 it costs about
    11 MB per minute, so if it is ever used, store 24 kHz int16 instead (about 2.9 MB per minute).
- **Battery.** Upstream reports about 0.64 s of CPU time per second of speech on an iPhone. That
  is about 10× TinyVoca, so a 1-hour listen keeps two cores about two-thirds busy. Heat and
  battery are the main product risk, alongside screen lock (§4).
- **Licences.** Model weights, ONNX exports and preset voices: Apache-2.0. The model card says
  the preset speakers consented to AI training and synthesis, and allows commercial use. Port,
  sea-g2p and the MOSS-Audio-Tokenizer-Nano codec: Apache-2.0. Keep the NOTICE files. The port is
  "experimental", has one maintainer and is not on npm (install by tag, or vendor it, as was
  done for TinyVoca's G2P).

## 2. Preset voices and the five groups

The port ships 25 presets; the model card lists 23 for SDK 3.7.1. The metadata gives gender,
region and style only (`src/assets/voices.json` in the port). **None of them has an age.** I
rendered one horror-style sentence per preset and measured the median pitch (F0); pitch is only
a proxy for age.

| style | male (median F0, Hz) | female (median F0, Hz) |
|---|---|---|
| kể chuyện / đọc truyện | Đức Trí (Nam, 106), Thiền Tâm Đức (Bắc, 117), Thiện Minh (Bắc, 124), Thái Sơn (Nam, 128), Thanh Bình (Bắc, 191) | Ngọc Linh (Bắc, 200), Quỳnh Anh (Bắc, 219), Kim Thanh (Nam, 232), Thục Đoan (Nam, 242), Mỹ Duyên (Nam, 246) |
| tự nhiên | Adam (Nam, 95), Phạm Tuyên (Bắc, 110), Xuân Vĩnh (Bắc, 114), Quang Sơn (Trung, 144), Hải Đăng (Bắc, 158; the default), Adam bựa (Bắc, 167), Quốc Tuấn (Bắc, 168) | Ngọc Trân (Trung, 211), Ngọc Huyền (Bắc, 216), Đoan Trang (Bắc, 242), Trúc Ly (Bắc, 262) |
| tin tức | Minh Đức (Bắc, 157), Minh Triết (Nam, 157) | Mai Anh (Bắc, 208), Thùy Dung (Nam, 222) |

- Candidates for "nam già" (warm, low): Adam, Đức Trí, Phạm Tuyên, Xuân Vĩnh, Thiền Tâm Đức.
  Whether they *sound* old needs the owner's ears. I have one WAV per preset for that: 25
  files rendered in this session, available on request. They are not in the repo.
- **No female preset is clearly elderly**: all are adult reading voices, F0 200–262 Hz.
  "Giọng nữ già" will most likely be empty or a relabelled mature-sounding voice such as Ngọc
  Linh or Mai Anh.
- **Cloning to fill the gap.**
  - VieNeu clones from a 3–8 s clip, but only in its Python SDK; the port cannot clone in the
    browser.
  - A new preset can be made **offline** on the owner's machine (192-d `speaker_emb` + reference
    `codes`) and added as one more voices-table entry. That needs a small fork or upstream PR to
    the port, plus a clip whose speaker gave written consent for synthetic use. The model card
    warns that consent for cloned voices is the user's responsibility.
  - This conflicts with the BR's out-of-scope "Voice cloning", so the owner decides. The
    alternative is four groups, or "nữ già" mapped to a mature narrator voice.

## 3. COOP/COEP

- **Not needed.** Isolation barely changes speed (relaxed SIMD 0.10 vs 0.11, plain SIMD 0.16 vs
  0.18), and on weak cores it made things *worse* (E-cores: 0.88 isolated vs 0.55 not), because
  extra threads compete for the same few cores. Since v0.4.0 the port runs without isolation.
- **If ever wanted, the mechanism exists.** ebook.fiddle.vn is proxied by Cloudflare: the
  response headers include `server: cloudflare`, `cf-ray` and `x-github-request-id`. So a
  Cloudflare response-header Transform Rule could set COOP/COEP without a service-worker hack.
  A SW-injection hack would be harder: Workbox `generateSW` cannot add headers to navigations,
  and a first visit needs a reload.
- **What breaks under `require-corp`**, with the headers checked 2026-12-11:

  | request | result |
  |---|---|
  | Google Forms `fetch` with `mode:'no-cors'` (`src/sync/form-adapter.ts`) | The response has no CORP header, so the response is blocked and the fetch **rejects after Google has already received the POST**. The outbox keeps the op and resends it, which gives **duplicate story requests and error reports** (decisions 0007, 0011). This is not acceptable to the PO. |
  | Covers `<img>` from r2.fiddle.vn | Blocked: the image has no `crossorigin` attribute and the Worker sends no CORP header. Needs `Cross-Origin-Resource-Policy: cross-origin` on the Worker. Covers already cached as opaque responses would fail. |
  | CF beacon script | OK: it sends `cross-origin-resource-policy: cross-origin`. |
  | R2 JSON, EPUBs, `/listens`, `/tally`, `sendBeacon` | OK: CORS `*`. |
  | foliate-js iframes | The iframes are blob/srcdoc and should inherit COEP. Unverified. |

- `COEP: credentialless` would let both the Forms post and the covers through, but Safari does
  not support it, as far as I know. On iOS that would mean either no isolation or broken Forms.
  This confirms: no isolation in P1.

## 4. About 272 MB on an iOS PWA

- **Storage quota and eviction.**
  - WebKit (Safari 17+) gives an origin up to about 60% of the disk in Safari and in
    home-screen apps; the whole browser is capped at about 80%.
  - `navigator.storage.persist()` is honoured, and `src/tts/voice-pack.ts` already calls it.
  - In a Safari *tab*, the 7-day no-interaction rule can wipe script-writable storage, Cache API
    included, so the 272 MB would have to download again. Home-screen apps are exempt. The
    download offer should therefore recommend installing the app.
  - Check `navigator.storage.estimate()` before downloading, with about 600 MB of headroom.
- **Resumable download.**
  - Hugging Face (through a 302 to its CDN), raw.githubusercontent and the R2 Worker all answer
    `Range` with 206 and send CORS headers. R2 does this already for EPUBs.
  - The port downloads each of its 8 files whole, so a cut in the 104 MB backbone starts that
    file over. Before the port loads, it only looks for a same-size entry under the file's URL
    in its own cache bucket (`caches.open(cacheName)`, then `cache.match(url)`).
  - So our own downloader can fetch 8 MB ranges into IndexedDB or Cache, resume after a cut,
    assemble each file and place it in the port's cache under the same URL. The port then loads
    straight from the cache.
  - iOS has no Background Fetch, so the download only runs while the app is in the foreground.
    Chunked resume is therefore essential (AC2).
- **Memory.**
  - About 350 MB with `prefillWorker:false`, which the port picks automatically on devices
    reporting under 4 GB.
  - Never keep TinyVoca and VieNeu loaded together: dispose of the old engine after a switch.
  - The port's README says it ran on an iPhone in Safari 26.5. That is upstream's claim; I have
    not checked it on a 4 GB iPhone.
- **Screen lock and background.** Unverified, with or without this change: iOS may throttle or
  suspend workers while the PWA is locked. The synth-ahead buffer (≥ 30 s) covers short throttles
  but not a full suspension. This is the biggest open risk and belongs in the owner's
  device test (condition 4).

## 5. Engine switch mid-chapter; listen stats

- **Engine switch.**
  - `player.setPrefs()` already stops and restarts at `state.pos` when the voice changes, so the
    reading position is kept.
  - But it restarts the *current* sentence, and while `engineFor()` loads the model the status
    is `loading`. That is about 0.7–3.7 s of silence.
  - To meet AC2/AC7 ("from the next sentence"), the EA needs to: pre-load the new engine
    (`VieneuTTS.load()`) in the background, then swap it in at the next sentence boundary without
    calling `halt()`, and dispose of TinyVoca afterwards.
- **Hard-coded engine names that must change:** `src/tts/types.ts`, `src/tts/prefs.ts` (the
  regex), `src/tts/listen-session.ts`, `src/tts/engines/index.ts`, `src/ui/reader/useListen.ts`
  (around lines 77 and 178), `src/ui/audio/AudioPanel.tsx`, and in the deployer
  `deployer/src/types.ts`, `listen-summary.ts` and `ui/ListenSection.tsx`.
- **Listen stats.**
  - `worker/src/listens.ts:73` rejects any engine other than `tinyvoca` or `system`, so
    sessions with the new voice would be dropped. The **Worker must be deployed before the app**.
  - D1 `listen_stats.engine` is a TEXT column without a CHECK constraint, so a new engine value
    needs no migration.
  - Recording the *group* (AC10) needs one of two things, for the EA (amends decision 0012):
    - a new dimension: migration 0004, which means rebuilding the table because the primary key
      changes;
    - or a composite value such as `vieneu:nam-gia`, which needs no migration.
  - A listen session also fixes its engine when it starts; a mid-session switch should end that
    session and open a new one.

## Answers for the PO (BR "Questions for SA")

- **Speed:** on M4, RTF 0.11 without isolation and 0.18 with Safari's kernels; on a mid-range
  phone, estimated 0.35–0.7. WebGPU is not used.
- **COOP/COEP:** not needed. With `require-corp`, Google Forms would duplicate submissions and
  covers would need a Worker header change.
- **iOS:** quota is fine; a Safari tab risks 7-day eviction; downloads can resume in chunks.
  Screen lock is unverified.
- **Groups:** there is no age metadata and no elderly female voice. Either regroup, or allow
  offline presets made from licensed clips.
- **Engine switch:** feasible at the next sentence with a pre-load. The listen-stats Worker's
  allow-list must change first.

# Round 2 (2026-12-11, after the owner's answers in `.orchestra/state.md`)

## Preset samples for the owner

`.orchestra/runs/add-vieneu-voices/voice-samples/index.html` (git-ignored; 29 MB). Every one of the
25 presets reads the same two lines. One is a narration line (an old man at night, horror tone).
The other is a dialogue line ("Ồ, thế à? …"). The page lists name, gender, region, style and the
median F0 from round 1, and marks the "nam già" candidates. It has note fields for the owner to
write down a group or genre per voice. The model samples randomly, so a re-render sounds slightly
different.

## Dialogue attribution by EPUB markup (owner answer 6)

**Feasible.** It is more reliable than the quote heuristic in `splitDialogue`
(`src/tts/segment.ts`), and it fits the reader without touching foliate-js.

- **Validity.** A bare `character="…"` is well-formed XML, so foliate parses it. But
  **epubcheck rejects it**: it is not an XHTML attribute (RSC-005, "attribute not allowed").
  Two valid forms exist:
  - **`data-character="Trần Mộ"` (recommended).** Valid in EPUB 3 content documents (HTML5
    syntax), readable as `el.dataset.character`, and no namespace to declare in every file.
    It is *not* valid in EPUB 2 (XHTML 1.1).
  - A namespaced custom attribute, e.g. `xmlns:tt="https://ebook.fiddle.vn/ns"` and
    `tt:character="…"`. EPUB 3 allows custom attributes in foreign namespaces. It is more
    verbose, and the pipeline must declare the namespace in every chapter.

  So the pipeline should write `data-character` and produce EPUB 3. The deployer's validity
  checks are unchanged. The app could also read a bare `character` as a fallback, but it should
  not be the contract.
- **foliate-js keeps it.** `epub.js` parses each section with `DOMParser` and serialises it back.
  It only rewrites URL attributes (`src`, `href`, `poster`, `data`, `style`)
  (`node_modules/foliate-js/epub.js` around lines 814–857). Both documents the app reads carry the
  attribute:
  - the detached `section.createDocument()` (`src/reader/foliate-adapter.ts:200`)
  - the rendered iframe document (`book-text.ts` `fromRendered`)
- **How the segmenter reads it.**
  - Each `Utterance` already holds `start.node` (a Text node). The lookup is
    `start.node.parentElement?.closest('[data-character]')`. That needs only a new optional
    `speaker?: string` field in `Utterance` (`src/tts/types.ts`), and `extractUtterances` stays
    deterministic.
  - Block form, `<p data-character="X">"…"</p>`: the whole paragraph is that character's line.
    This is the case the owner showed.
  - Mixed paragraphs need an inline wrapper:
    `<p>Hắn cười: <span data-character="X">"Ồ thế à?"</span> rồi bỏ đi.</p>`. The wrapper must
    enclose exactly the quoted text, quote marks included. Then the dialogue span from
    `splitDialogue` and the attributed span coincide, and the narration around it keeps the
    narrator's voice. If the wrapper and the quotes do not match, the voice changes at the wrong
    point. The pipeline contract should state this rule, and a unit test should cover it.
  - `span` is not in `BLOCKS`, so the text flow and the sentence indexes stay the same. A saved
    listen position is unaffected.
- **Voice lookup.** Match `data-character` against the glossary `characters[].name` and
  `aliases`, after NFC normalisation, trimming and case-folding. That gives gender/age → group →
  voice.
  - Owner answer 2: a voice is picked at random once and stored per book. The EA must settle one
    open point: **one voice per group per book**, or **one voice per character** drawn from the
    group's pool. Per character keeps two young men apart. The owner's example ("đã được gán cho
    voice Hải Đăng") reads like per group.
  - Store the choice per book in `settings` (key `audio.book.<slug>`), so no Dexie migration.
  - VieNeu switches preset per sentence at no extra cost: it is one model, and the preset is
    only the prompt.
- **Fallbacks.** Nothing must break for the reader.
  - No attribute, or no glossary: dialogue found by the quote/dash heuristic is read by the
    narrator's voice, or by a book-level dialogue voice if the EA keeps the current
    `dialogueVoice` idea.
  - Name not in the glossary, or glossary malformed: same as no attribute. Log it as a
    site-stats detail only if the owner wants pipeline feedback.
  - Attribute on an element with no speakable text: ignored.
- **Order.** The pipeline's markup and glossaries come first. P1 can ship the reader side before
  any book has them, because every book without them falls back as above.

## TinyVoca removal (owner answer 3) — decision needed

Removing TinyVoca saves about 28 MB in the repo and simplifies the code. But the app is then left
with no built-in voice in four cases:

- before the 272 MB download finishes (AC1 promises "hears the existing voice immediately");
- after the reader declines the download;
- on devices that fail the gate: RTF > 0.8, no WASM SIMD, or a browser reporting < 2 GB;
- after "Xoá" (AC11).

Today 19 of the 21 measured sessions used TinyVoca. The options for the owner:

| option | effect |
|---|---|
| A. System voices (Web Speech, `src/tts/engines/system.ts`) as the only fallback | Quality varies by device. Some devices have no Vietnamese voice at all, and these voices cannot be mixed with music or jingles. Listening is available at once. |
| B. No audio below the gate | The player shows "Máy này chưa hỗ trợ giọng đọc" or "Cần tải giọng (~272 MB)". Simplest, but readers on weak phones lose listening completely. |
| C. Keep TinyVoca only as a hidden fallback | Not in the picker, used only below the gate and before the download. Keeps the 28 MB and the code. |

The SA recommends A plus B: system voices where the device has a Vietnamese voice, and a clear
message where it has none. AC1, AC2, AC4 and AC11 must then be rewritten by the PO, and decision
0010 is superseded. The reference mid-range phone is still unnamed.
