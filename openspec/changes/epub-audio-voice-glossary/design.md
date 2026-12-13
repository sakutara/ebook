# System Design: epub-audio-voice-glossary

## 1. Overview & Architectural Goals

This design specifies how the translation pipeline (`/Users/sakutara/Chinese Book/scripts/`) produces multi-voice audiobook metadata (`data-character` XHTML markup and `voice_glossary.json`) in parallel with translation, packages `voice_glossary.json` directly inside EPUB 3.0 archives, backfills legacy translated EPUBs with a strict 0-diff Vietnamese text guarantee, and aligns the reader loading contract in **Tủ Truyện** (`/Users/sakutara/Work/ebook`).

Key architectural goals:
1. **Single-pass parallel annotation:** Emit speaker tags and character voice metadata during the existing batch translation pass (Single-Turn Hydrogen Low, Sonnet 5.5, Claude CLI, DeepSeek refused) with minimal output token overhead.
2. **Self-contained EPUB 3.0:** Embed `OEBPS/voice_glossary.json` inside the `.epub` archive so offline and local-only books work out of the box without R2 drift.
3. **Post-production safety:** Keep `failsafe_repair.py`, `review_and_edit_book.py`, `cjk_zero_fix.py`, `glossary_sync.py`, `replace_in_epub.py`, `qa_check.py`, and `package_epub.py` 100% safe against tag corruption or HTML double-escaping.
4. **0-diff legacy backfill:** Annotate already-translated EPUBs without re-translating or modifying a single character of Vietnamese prose, with per-book token cost logging and explicit operator targeting.

---

## 2. Decisions Answering SA Questions

### Q1: Embedded `voice_glossary.json` in EPUB 3.0 & `foliate-js` Loading

- **Canonical Archive Path:** `OEBPS/voice_glossary.json`
- **Manifest Declaration (`OEBPS/content.opf`):**
  ```xml
  <item id="voice-glossary" href="voice_glossary.json" media-type="application/json"/>
  ```
  Excluded from `<spine>` (non-spine auxiliary resource).
- **EPUB 3.0 & Third-Party Reader Safety:**
  - EPUB 3.0 permits non-spine auxiliary resources in `<manifest>` with `media-type="application/json"`.
  - `package_epub.py:verify_epub()` validates `<spine>` itemrefs against `<manifest>` and ZIP entries; we extend `verify_epub()` so that if `id="voice-glossary"` is present in `<manifest>`, it also verifies `OEBPS/voice_glossary.json` exists in the ZIP, is non-empty, and parses as valid UTF-8 JSON with `version === 1`.
  - Third-party readers (Apple Books, Kindle, Kobo, Thorium, KOReader) ignore non-spine JSON manifest items and render `<p data-character="...">` / `<span data-character="...">` as ordinary paragraphs/spans with zero visual artifacts.
- **`foliate-js` Reading Mechanism (`/Users/sakutara/Work/ebook`):**
  - Verified against `node_modules/foliate-js/epub.js`: `view.book` exposes `view.book.resources.manifest` (with resolved `href` values) and `await view.book.loadText(uri)` (reads any ZIP entry as UTF-8 text).
  - `ReaderAdapter` (`src/reader/adapter.ts` / `foliate-adapter.ts`) exposes an optional `loadVoiceGlossary(): Promise<string | null>` method that:
    1. Searches `view.book?.resources?.manifest` for `item.id === 'voice-glossary'` or `item.href === 'OEBPS/voice_glossary.json'` or `item.href.endsWith('/voice_glossary.json')`.
    2. Falls back to probing `'OEBPS/voice_glossary.json'` directly if not listed in manifest.
    3. Calls `await view.book.loadText(href)` and returns the raw JSON string (or `null` if absent/unreadable).
- **Precedence & Fallback Rule (Embedded vs. R2):**
  1. **Embedded EPUB `OEBPS/voice_glossary.json` (Primary):** Checked first when a book is opened. Requires zero network requests, works identically offline and for local-only EPUBs, and guarantees 1:1 alignment with the EPUB's `data-character` attributes.
  2. **R2 `books/<slug>/voice_glossary.json` (Fallback):** Used only when the EPUB does not contain a valid embedded `voice_glossary.json` (backward compatibility for legacy EPUBs or R2-hosted books without embedded glossaries), cached in `settings['tts.glossary.<slug>']` with 24h TTL as defined in `add-vieneu-voices`.
  3. **Null (Narrator Fallback):** If neither source yields a valid glossary, all lines fall back to the narrator voice with no error.

See ADR: `/knowledge/decisions/0016-epub-embedded-voice-glossary.md`.

---

### Q2: Parallel Translation Intermediate Format & Prompt Design

#### Why NOT raw HTML inside `batch_*.json`?
Emitting raw `<p data-character="Trần Mộ">...</p>` and `<span data-character="Trần Mộ">...</span>` directly in the Flat Numbered-Line Schema (`[0]..[N-1]`) would:
- Cost ~12–16 output tokens per dialogue line.
- Risk HTML escaping collisions in `package_epub.py` (`html.escape(p)`).
- Risk corruption by regexes in `review_and_edit_book.py` and `cjk_zero_fix.py`.

#### Lightweight Intermediate Marker Syntax (`audio_tag_utils.py`)
Inside `batch_*.json` paragraphs and Single-Turn numbered lines (`[0]..[N-1]`):
- **Block dialogue** (entire paragraph is spoken by one character `X`):
  ```text
  [12] {{@Trần Mộ}}“Ồ thế à?”
  ```
- **Inline dialogue** (mixed narration + dialogue in one paragraph):
  ```text
  [13] Hắn cười: {{@Trần Mộ|“Ồ thế à?”}} rồi bỏ đi.
  ```
- **Multiple speakers in one paragraph:**
  ```text
  [14] {{@Trần Mộ|“Đi thôi.”}} Hắn quay sang, {{@Lý Thanh|“Đợi đã!”}}
  ```
- **Narration, silent internal thoughts, or uncertain speaker:** No marker (plain text).

Token overhead: ~3–5 tokens per tagged dialogue line (60%+ cheaper than raw HTML).

#### Batch-End `voice_glossary` Delta Emission
- **Single-Turn structured JSON (`agy_single_turn_workflow.py`):** Add optional schema field `voice_characters` (string of newline-separated compact records):
  ```text
  Trần Mộ | male | young | Mộ ca
  Lý Thanh | female | young | Thanh nhi
  ```
- **Plain-text / CLI / API tiers (`claude_cli_translate.py`, `direct_api_or_cluster_translate.py`):** Append a fenced section after the last chapter:
  ```text
  === VOICE_GLOSSARY ===
  Trần Mộ | male | young | Mộ ca
  Lý Thanh | female | young | Thanh nhi
  ```
- **Feature Flag:** Controlled by `--audio-tags` / `--no-audio-tags` (default: enabled for new runs; `--no-audio-tags` emits legacy plain text with zero prompt overhead).

#### Post-Production & Packaging Pipeline Safety
A shared zero-dependency helper module `/Users/sakutara/Chinese Book/scripts/audio_tag_utils.py` provides:
- `strip_audio_tags(text: str) -> str`: Returns pure Vietnamese plain text (used by `qa_check.py` for CJK/length checks, `review_and_edit_book.py` for length comparisons, and 0-diff verification).
- `mask_audio_tags(text: str) -> tuple[str, list[str]]` and `unmask_audio_tags(text: str, tokens: list[str]) -> str`: Protects `{{@...}}` markers during `review_and_edit_book.py` punctuation/regex passes and `cjk_zero_fix.py` cleanup so speaker names and delimiters are never mangled.
- `render_paragraph_xhtml(paragraph: str) -> str`: Called by `package_epub.py:make_chapter_xhtml()`:
  - If `paragraph` matches `^\{\{@([^|{}]+)\}\}(.*)$` (block form): emits `<p data-character="{esc_attr(name)}">{esc_text(body)}</p>`.
  - Otherwise, splits on `\{\{@([^|{}]+)\|([^{}]+)\}\}` (inline form): escapes narration segments with `html.escape(seg)` and wraps matched dialogue segments in `<span data-character="{esc_attr(name)}">{esc_text(quote)}</span>`, wrapped in `<p>...</p>`.
  - Any malformed/unclosed `{{@` fragment is deterministically stripped to plain text (logged as a QA warning) so `package_epub.py` NEVER emits invalid XHTML.
- `extract_speakers(text: str) -> list[str]`: Extracts all speaker names from a paragraph for `qa_check.py` and `voice_glossary` reconciliation.
- `rename_speakers(text: str, pairs: list[tuple[str, str]]) -> str`: Updates speaker names inside `{{@...}}` markers when `glossary_sync.py` or `replace_in_epub.py` renames a character.
- `replace_in_epub.py`: Extend `TEXT_RE` to include `OEBPS/voice_glossary.json` so renaming a character updates XHTML prose, `data-character="..."` attributes, and embedded `OEBPS/voice_glossary.json` in one pass.

---

### Q3: Deterministic Cross-Batch `voice_glossary` Merge & Reconciliation

When parallel translators (`translator-1..10`) process independent batches, each batch saves its parsed `voice_glossary_delta` inside `batch_XXX.json` (key: `"voice_glossary_delta": [{"name": ..., "gender": ..., "age": ..., "aliases": [...]}]`).

A deterministic merger module (`/Users/sakutara/Chinese Book/scripts/voice_glossary_manager.py`, integrated with `glossary_manager.py` and `glossary_sync.py`) consolidates all batch deltas into `workspace/<book>/voice_glossary.json`:

1. **Unicode Normalization:** Trim and apply `unicodedata.normalize("NFC", s)` to every `name` and `alias`. Drop empty strings; enforce `name` length 1–80 chars and `aliases` <= 10.
2. **Primary Glossary Alignment:** Load `glossary_<book>.json` (`characters` category). Build a lookup map of canonical Vietnamese character names. If a delta's `name` or any `alias` matches a canonical name in `glossary_<book>.json`, promote the canonical name as `name` and move other variants into `aliases`.
3. **Alias-Graph Deduplication (Union-Find):** Merge any two delta records that share a normalized `name` or `alias` into one character cluster. Choose the canonical `name` by priority: (a) present in `glossary_<book>.json`, (b) highest batch frequency, (c) longest name (full name over short nickname), (d) lexicographical order.
4. **Deterministic `gender` & `age` Conflict Resolution:**
   - Validate enums strictly: `gender` in `{"male", "female"}`, `age` in `{"young", "old"}` (drop invalid values).
   - Count votes across batches (1 vote per batch where the character appears with a valid value).
   - Winner = highest vote count. Tie-breaker = vote from the **highest batch index** (later chapters have fuller narrative context). If still tied or missing: `age` defaults to `"young"`; missing `gender` is flagged by `qa_check.py` (never silently invented as invalid enum).
5. **100% `data-character` Coverage Check:**
   - Scan all chapters' `{{@...}}` tags.
   - If a tag matches a character's `alias` or canonical `name` (NFC-normalized), it is valid.
   - If a tag is missing from `voice_glossary.json`, `qa_check.py` raises an `audio_missing_speaker` flag (0-token check) and `package_epub.py` logs a warning.
6. **Output Schema (`voice_glossary.json`):**
   ```json
   {
     "version": 1,
     "characters": [
       {
         "name": "Trần Mộ",
         "aliases": ["Mộ ca"],
         "gender": "male",
         "age": "young"
       }
     ]
   }
   ```
   Sorted deterministically by `name` (Unicode code point order), capped at 500 characters per the `add-vieneu-voices` contract.

---

### Q4: Implementation Boundary in `/Users/sakutara/Work/ebook`

- **Recommendation:** Keep this change scoped to **OpenSpec delta specs, ADR 0016, and OKF knowledge updates** in `/Users/sakutara/Work/ebook`, while implementing the full translation, packaging, QA, and backfill scripts in `/Users/sakutara/Chinese Book/scripts/`.
- **Rationale:** `add-vieneu-voices` P3 is the active change that implements `src/tts/glossary.ts`, `src/tts/segment.ts`, and `ReaderAdapter` voice glossary loading in `/Users/sakutara/Work/ebook`. Updating the `audiobook` spec contract here avoids cross-change merge conflicts and keeps TypeScript implementation + Playwright E2E tests cleanly inside `add-vieneu-voices` P3.

---

### Q5: Legacy-Book Backfill Architecture (`backfill_audio_tags.py`)

New script: `/Users/sakutara/Chinese Book/scripts/backfill_audio_tags.py` (synced to both skill directories).

#### 1. 0-Diff Vietnamese Text Guarantee (By Construction + Verification Gate)
- **Extraction:** Parse each spine XHTML chapter in the input EPUB. For every `<p>` element (indexed `0..P-1`), locate all quoted dialogue spans (`“...”`, `"..."`, `«...»`, `「...」`) with character offsets `(start, end)` and quote index `0..Q-1`.
- **Compact LLM Request & Response:**
  - Send only chapter paragraphs containing dialogue plus 1–2 surrounding context paragraphs (skipping chapters with zero dialogue at 0 tokens).
  - Prompt the lightweight model (e.g., Hydrogen Low / Gemini Flash / Claude Haiku) to return **ONLY** compact speaker assignments + character metadata:
    ```json
    {
      "assignments": [
        {"p": 12, "q": "block", "s": "Trần Mộ"},
        {"p": 15, "q": 0, "s": "Lý Thanh"}
      ],
      "characters": [
        {"name": "Trần Mộ", "gender": "male", "age": "young", "aliases": []}
      ]
    }
    ```
  - The model **never** echoes back Vietnamese prose, cutting output tokens by ~85–90% and making prose alteration structurally impossible.
- **Deterministic XHTML Injection:**
  - Python injects `data-character="X"` onto `<p>` (for `"block"`) or wraps the exact `(start, end)` quote substring in `<span data-character="X">...</span>` inside the original XHTML.
  - Embeds merged `OEBPS/voice_glossary.json` and adds `<item id="voice-glossary" href="voice_glossary.json" media-type="application/json"/>` to `OEBPS/content.opf`.
- **Mandatory 0-Diff Verification Gate:**
  - Before writing/replacing the output EPUB, Python extracts plain text (concatenation of all text nodes after stripping all HTML/XML tags) for every spine chapter in both the original EPUB and the candidate output EPUB.
  - Asserts `len(orig_chapters) == len(new_chapters)` and `orig_plain_text[i] == new_plain_text[i]` for every chapter `i`, plus `verify_epub(candidate_path)`.
  - On ANY mismatch, aborts immediately, preserves the original EPUB untouched, and exits non-zero.

#### 2. Per-Book Token Cost & Tagging Stats Log
Every backfill run appends one JSON line to `logs/backfill_audio_tags.jsonl` (overridable via `--log-file`):
```json
{
  "timestamp": "2026-12-13T00:30:00Z",
  "book_title": "Example Book",
  "slug": "example-book",
  "input_epub": "/path/to/finished/Example Book.epub",
  "output_epub": "/path/to/finished/Example Book.epub",
  "model": "gemini-4-hydrogen-low",
  "chapters_total": 120,
  "chapters_processed": 120,
  "chapters_failed": 0,
  "input_tokens": 185420,
  "output_tokens": 14310,
  "total_tokens": 199730,
  "token_source": "exact",
  "elapsed_seconds": 94.2,
  "dialogue_lines_total": 1840,
  "dialogue_lines_tagged": 1692,
  "dialogue_coverage_ratio": 0.9196,
  "characters_count": 18
}
```
- `token_source`: `"exact"` when usage metadata (`input_tokens`, `output_tokens`) is returned by the API/CLI runtime (reusing `extract_usage()` pattern from `agy_single_turn_workflow.py`); `"estimated"` when the runtime omits usage and `ceil(chars / 4)` is used as fallback.

#### 3. Explicit Operator Targeting & Chapter-Level Resumability
- **Target CLI Flags (at least one required):**
  - `--book <path.epub>`: Process a single EPUB.
  - `--books <p1.epub,p2.epub,...>`: Process an explicit list of EPUBs.
  - `--dir <folder> --start-from <name-or-slug>`: Process EPUBs in `<folder>` sorted lexicographically starting from the first match of `<name-or-slug>` (optionally bounded by `--limit N`).
  - Running with no explicit target flag exits with code 2 and prints usage instructions (never auto-runs the entire library).
- **Resumable Checkpoint:**
  - Persists completed chapter assignments and token counters in `workspace/<slug>/backfill_audio_state.json` after each chapter/batch.
  - Re-running the same command skips completed chapters and resumes from the next pending chapter without re-spending tokens.

---

## 3. Testing & Skill Synchronization Strategy

### Python Unit & Integration Tests (`/Users/sakutara/Chinese Book/tests/`)
Use `pytest` (or `python3 -m unittest discover -s tests`) with deterministic fixtures (no live LLM calls required for CI):
1. `test_audio_tag_utils.py`: Block/inline marker parsing, masking/unmasking through punctuation normalization, XHTML rendering & escaping (`&`, `"`, `<`, `>`), malformed tag fallback, speaker extraction, and renaming.
2. `test_voice_glossary_manager.py`: NFC normalization, `glossary_<book>.json` alignment, alias-graph deduplication, majority-vote + latest-batch tie-breaking for `gender`/`age`, 500-character cap, and schema validation.
3. `test_package_epub_audio.py`: End-to-end packaging with `data-character` + embedded `OEBPS/voice_glossary.json`, `content.opf` manifest check (not in spine), `verify_epub()` pass, and `replace_in_epub.py` updating both XHTML and embedded JSON.
4. `test_qa_check_audio.py`: 0-token QA checks detecting missing speakers, invalid `gender`/`age`, and malformed tags.
5. `test_backfill_audio_tags.py`: Mocked LLM responses verifying 0-diff plain-text gate (both pass and intentional-corruption abort), JSONL token log schema (`exact` vs `estimated`), explicit target enforcement (rejecting empty args), `--start-from` ordering, and checkpoint resume.

### Mandatory 3-Location Skill Sync
Per `/Users/sakutara/Chinese Book/.agents/rules/use-local-scripts.md`:
- Author and test all scripts in `/Users/sakutara/Chinese Book/scripts/`.
- Synchronize all new/modified scripts and updated `SKILL.md` to:
  1. `/Users/sakutara/Chinese Book/.agents/skills/translate-chinese-epub/`
  2. `/Users/sakutara/.gemini/antigravity/skills/translate-chinese-epub/`
- Verify byte-for-byte parity across all 3 locations.
