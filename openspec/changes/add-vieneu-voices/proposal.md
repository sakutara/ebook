# add-vieneu-voices

## Why

Listening is now the main way people use the app: 21 listen sessions, ~995 minutes between 08–11/12 (listen stats, decision 0012), almost all on the built-in on-device voice (system voice 2/21). The current voice (TinyVoca, decision 0010) is understandable but flat and stays as the fallback; the owner wants quality "toward ElevenLabs" and one voice that fits the story (a warm low male voice for horror, a clear female voice for romance). The owner chose **on-device VieNeu-TTS v3 Turbo** and rejected server pre-rendering (keeps decision 0001: no backend, no per-minute cost). Decision 0010 measured Turbo as "too slow" single-threaded, so the business value depends on the SA making it play without gaps on ordinary phones.

## What Changes

- **Two engines.** VieNeu-TTS v3 Turbo is the high-quality voice, running on the reader's device. Its pack (~270 MB) is served from our R2 (Worker `tts/` route) and downloaded in resumable chunks after the reader agrees. **TinyVoca stays as the fallback**: used before and during the download, when the reader declines or deletes the pack, on devices that fail the speed/memory check, and when Turbo fails while playing.
- **Owner-curated voice catalog.** An internal tool in the deployer (next to the "Thống kê" tab) lists every Turbo preset with a sample to play. For each voice the owner sets gender (nam/nữ), age (trẻ/già) and role (kể chuyện / thoại / cả hai), and maps each genre to a narrator voice. The tool publishes a catalog file to R2. The app reads it, so voice groups and genre defaults change without an app release. If the file is missing or broken, the app uses a built-in default catalog. Owner hint: Mai Anh and Ngọc Huyền may count as "nữ già".
- **Narration** (all non-dialogue text) uses the narrator voice the catalog maps to the book's genre. It is not random. The reader can change it, and the choice is saved per book.
- **Dialogue.** The translation pipeline marks spoken lines in the EPUB with `data-character`. Block form: `<p data-character="Trần Mộ">"Ồ thế à?"</p>`. For a line inside a mixed paragraph, a `<span data-character="X">` wraps exactly the quoted text, quote marks included. The app looks the name up in `books/<slug>/voice_glossary.json`. It then gives the character a voice picked at random **once per character** from the catalog voices with role thoại that match the character's gender+age. The choice is saved per book, so the same voice is used on every replay. Dialogue voices do not depend on genre.
- No markup, no glossary, an unknown name, or no catalog voice matching the gender+age: the line is read with the narrator voice.
- Users can change a book's narrator voice and any character's voice. Choices are saved **per book** on the device.

## Out of scope

- Server-side rendering / MP3 downloads; user voice cloning; making new presets.
- Producing EPUB markup and glossaries (translation pipeline).
- Guessing speakers from text without markup.

## Acceptance criteria

Engine and download
1. AC1 — The first time the player opens, TinyVoca starts at once. A download offer shows the pack size (~270 MB) and a Wi-Fi hint. Nothing large downloads without a tap.
2. AC2 — The download shows progress, can be cancelled, and resumes where it stopped on retry. TinyVoca keeps playing meanwhile.
3. AC3 — Once downloaded, Turbo works offline and is not downloaded again.
4. AC4 — A device that fails the speed/memory check is not offered the download (or is told after the check) and keeps TinyVoca, with a short explanation.

Switching between engines
5. AC5 — When the download finishes during playback, the switch to Turbo happens at the next sentence boundary. No sentence is cut, repeated or skipped, and the reading position is kept. The player briefly shows "Đã chuyển sang giọng chất lượng cao".
6. AC6 — If Turbo fails mid-chapter (error, out of memory, too slow to keep up), playback continues with TinyVoca from the sentence that failed, at a sentence boundary, without losing position. The reader sees "Đã chuyển sang giọng dự phòng". Turbo is tried again on the next play session, not silently mid-chapter.
7. AC7 — When the reader deletes the pack or turns Turbo off, playback continues with TinyVoca from the current sentence.
8. AC8 — Voice choices while on TinyVoca: the per-book Turbo choices stay saved and untouched, and come back when Turbo is active again. Narration uses the reader's TinyVoca voice (one of its 3 female voices). Dialogue uses the existing `dialogueVoice` setting if set, otherwise the narrator voice. Character voices are not shown as editable on TinyVoca.

Voices
9. AC9 — A book with no saved choice is narrated by the catalog's narrator for its first mapped genre, or the catalog's default narrator. The picker shows "Mặc định theo thể loại".
10. AC10 — A paragraph or span marked `data-character="X"`, with X found in the glossary, is read in X's voice. Every line of X uses the same voice, also after reload and across chapters. Narration around a span keeps the narrator voice.
11. AC11 — Different characters get different voices while the matching group still has unused voices.
12. AC12 — Unmarked text, a missing or malformed glossary, an unknown name, or an empty matching group falls back to the narrator voice, with no error shown.
13. AC13 — The reader can preview and change the narrator voice and any character's voice. On any engine (Turbo, TinyVoca, system voice) a voice change applies from the next sentence; the sentence being heard is never restarted. The choice is saved for that book only. "Về mặc định" restores the defaults. (Owner decision at gate EA. The SA applies the same rule to speed, pitch and style changes; the owner may override this at gate plan.)

Catalog tool (owner)
14. AC14 — In the deployer the owner sees every Turbo preset with a playable sample. The owner can set gender, age and role per voice and a narrator voice per genre, then publish. Readers get the new catalog without an app release (on next load).
15. AC15 — With no catalog on R2, the app works with the built-in default catalog. A voice that the published catalog removes, but that a reader had chosen, falls back to the current default.

Stats and release
16. AC16 — Listen stats record which engine played: the Turbo engine name is added to the worker allow-list, and TinyVoca still counts.
17. AC17 — **Release gate:** the owner runs a real-device test on the reference phones Samsung Galaxy S26 Ultra and iPhone 14 (both high-end, so a pass does not prove mid-range phones; AC4 and AC6 cover weaker devices) before release. The test is a full chapter on Turbo with the screen locked, then checks for heat, battery drain, no gaps, and fallback to TinyVoca. Release only if it passes.

Reading page follows the voice (owner scope, gate EA)
18. AC18 — While listening, the reader page turns by itself to the page holding the sentence being heard, including when a sentence runs onto the next page. A tap that does not turn the page (for example showing or hiding the menu) never stops this following. When the reader turns the page themselves, following stops and the existing "Về chỗ đang đọc" / "Đọc từ trang này" buttons appear; following resumes when the reader goes back to the page being read (by either button or by turning back). This works the same on Turbo, TinyVoca and the system voice.

## voice_glossary contract (accepted)

Path `books/<slug>/voice_glossary.json`:

```json
{ "version": 1,
  "characters": [ { "name": "Trần Mộ", "aliases": ["Mộ ca"], "gender": "male", "age": "young" } ] }
```

`gender` is male or female; `age` is young or old. `name` and `aliases` match `data-character` exactly, after trimming. Voice assignments live on the device, not in this file.

## Wireframes

W1 — Player (AC5, AC6, AC9, AC13)
```
+--------------------------------------+
| < Chương 12: Đêm trăng               |
|  ...text, current sentence highlit.. |
|  "Ồ thế à?"   ← Trần Mộ (Hải Đăng)   |
|--------------------------------------|
|  [|<]   [ > ]   [>|]     1.0x        |
|  Giọng: [Kể chuyện · mặc định  v]    |
|  Chất lượng cao ✓  | (or) Giọng dự phòng |
+--------------------------------------+
 toast: "Đã chuyển sang giọng chất lượng cao" / "Đã chuyển sang giọng dự phòng"
```
W2 — Voice sheet, per book (AC8, AC9, AC13)
```
+--------------------------------------+
| Giọng đọc cho truyện này         [x] |
| Người kể chuyện                      |
|  [Giọng A · mặc định: Kinh dị v][Nghe]|
| Nhân vật                             |
|  Trần Mộ   nam trẻ  [Hải Đăng  v][Nghe]|
|  Lâm Nhi   nữ trẻ   [Giọng B   v][Nghe]|
| [Về mặc định]                        |
| Giọng chất lượng cao: đã tải [Xoá]   |
+--------------------------------------+
 no glossary: "Truyện chưa có danh sách nhân vật — lời thoại đọc bằng giọng kể chuyện."
 TinyVoca:    narrator = 3 TinyVoca voices; character rows hidden; note "Tải giọng chất lượng cao để chọn giọng nhân vật."
```
W3 — Download offer (AC1–AC4)
```
+--------------------------------------+
| Giọng đọc chất lượng cao             |
| Tải một lần ~270 MB, nên dùng Wi-Fi. |
| Trong lúc tải vẫn nghe giọng hiện tại.|
| [Tải ngay]        [Để sau]           |
+--------------------------------------+
 loading:  Đang tải... [=====-----] 48%  [Huỷ]
 error:    Tải bị gián đoạn. [Tiếp tục tải]
 offline:  Cần mạng để tải. Giọng hiện tại vẫn dùng được.
 weak dev: Máy này chưa đủ mạnh, tiếp tục dùng giọng hiện tại.
 success:  Đã sẵn sàng — chuyển giọng từ câu tiếp theo.
```
W4 — Deployer "Giọng đọc" tab (AC14, AC15)
```
+------------------------------------------------------+
| Thống kê | Giọng đọc                                  |
| Voice        Mẫu   Giới   Tuổi   Vai                  |
| Mai Anh      [>]   [nữ v] [già v] [kể chuyện+thoại v] |
| Hải Đăng     [>]   [nam v][trẻ v] [thoại v]           |
| ... (all presets)                                    |
| Thể loại → Người kể chuyện                           |
| Kinh dị      [Giọng ... v]                           |
| Ngôn tình    [Giọng ... v]                           |
| (mặc định)   [Giọng ... v]                           |
| [Xuất bản lên R2]   Lần xuất bản cuối: 11/12 10:20   |
+------------------------------------------------------+
 states: loading presets · publish error [Thử lại] · published ✓
```
Flow: W1 → voice chip → W2 (W3 if pack missing and device eligible) → preview/choose → W1. Owner: deployer → W4 → publish → readers pick it up on next load.

Motion intent:
- M1 — Download progress moves steadily so the reader trusts it is working while still listening.
- M2 — An engine switch is announced briefly so the reader understands the voice changed on purpose, not a glitch.
- M3 — The speaker label appears with each dialogue line so a voice change between characters feels deliberate.
- M4 — Preview shows it is playing so the listener knows which voice they hear.

## Phases

- **P1** (deployable): Turbo engine from R2 with opt-in chunked download; TinyVoca fallback with switching (AC1–AC8); page follows the voice (AC18); built-in default catalog; genre narrator; per-book narrator choice; stats; real-device gate (AC17).
- **P2** (deployable): deployer catalog tool + published catalog (AC14–AC15). The owner tags voices and sets genre narrators.
- **P3** (deployable once one book has markup + glossary): `data-character` dialogue voices, random per character, saved per book, character picker (AC10–AC13).

P2 can run in parallel with P1 and only needs the catalog format fixed. P3 depends on P1 and on the pipeline.

## Business feasibility

**feasible-if.** SA verdict is also feasible-if: RTF ~0.1 on M4, estimated 0.35–0.7 on mid-range phones; no COOP/COEP needed, so forms and stats are safe; Apache-2.0 with consenting speakers. TinyVoca as fallback removes the risk of leaving weak devices without listening. Conditions: (a) the owner's real-device test passes (AC17); (b) the owner finishes tagging the catalog and genre narrators before P2/P3 deliver value. The built-in default catalog covers P1.

## Owner decisions (gate EA, 2026-12-11)

- Q1–Q4 unanswered; SA recommendations stand (see design.md "Owner decisions"): TinyVoca keeps its one-tap download confirm; built-in catalog uses the SA's tagging until P2; P1 ships speed 0.7–1.5× on Turbo; P1 releases as beta.
- Q5: reference phones are Galaxy S26 Ultra and iPhone 14 (AC17).
- Q6: voice changes apply from the next sentence on every engine (AC13).
- Added scope: the page follows the spoken sentence (AC18, P1).

## Questions for owner

1. Tag all presets in the catalog tool; confirm whether Mai Anh and Ngọc Huyền count as "nữ già".
2. Set the genre → narrator mapping in the tool (no table in this BR).

## Questions for SA

- Catalog file format, its location on R2 and how often the app re-reads it; the built-in default catalog.
- Speed/memory check criteria; detecting runtime failure and handing over to TinyVoca at a sentence boundary.
- Engine name in the worker/src/listens.ts allow-list; iOS PWA storage eviction for 270 MB.

## Impact

- Capabilities: reader (page follows the spoken sentence); audiobook (Turbo engine added, TinyVoca kept as fallback, engine switching, narrator/dialogue voices); listen stats (engine name); deployer (new "Giọng đọc" catalog tab).
- Data: device storage for the Turbo pack and per-book narrator/character choices; R2 model files (Worker `tts/` route); R2 voice catalog file; optional `books/<slug>/voice_glossary.json`; EPUB `data-character` attribute.
- Decisions touched: 0010 (on-device TTS, extended with a second engine), 0012.
