# epub-audio-voice-glossary

## Why

Multi-voice character audiobook playback (`add-vieneu-voices`, P3) in the **Tủ Truyện** app (`/Users/sakutara/Work/ebook`) only delivers value when input `.epub` files carry two layers of metadata:
1. `data-character` attributes attached directly to spoken dialogue in each chapter's HTML so the reader knows who speaks each line.
2. A `voice_glossary` listing each speaking character (`name`, `aliases`, `gender`, `age`) so the reader can automatically assign matching voices from the voice catalog and let listeners customize character voices.

Currently, the translation pipeline (`/Users/sakutara/Chinese Book/scripts/`) only outputs plain paragraphs (`<p>...</p>`) and a proper-noun glossary (`glossary_<book>.json`), without `data-character` markup or `voice_glossary`. Running a separate LLM pass over an entire newly translated book afterward would waste tokens; therefore, **both outputs must be produced in parallel during translation**.

In addition, managing two separate files per book (`.epub` + `voice_glossary.json`) risks version drift during storage, offline sharing, and R2 publishing. We should evaluate and prioritize **embedding `voice_glossary.json` directly inside the `.epub` archive** (and syncing the contract on both sides, including `/Users/sakutara/Work/ebook` specs), so a single `.epub` file carries everything needed for both reading and multi-voice listening.

Finally, the owner also wants a **non-retranslating backfill workflow** for previously translated books so existing EPUBs can gain `data-character` and `voice_glossary.json` without altering a single character of the Vietnamese text, with full per-book token cost logging and explicit book selection.

## Users

- **Translator / Pipeline Operator (Owner & Translation Swarm):** Runs `/Users/sakutara/Chinese Book/scripts/` (Hydrogen Low, Sonnet 5.5, Claude CLI, DeepSeek refused) across multiple source languages (`zh`, `en`, `ja`, `ko`, `fr`, `sv`, `es`, etc.). Needs the pipeline to emit `data-character` and `voice_glossary` in parallel during translation without inflating token cost or breaking existing repair/editorial/QA stages, output a single self-contained `.epub`, and support controlled, resumable backfill for legacy EPUBs with token cost visibility.
- **Listener on Tủ Truyện (`/Users/sakutara/Work/ebook`):** Reads and listens offline/online on mobile and desktop. Needs newly translated and backfilled books to automatically use gender/age-appropriate character voices for dialogue, work for both R2-hosted and local-only `.epub` files, and render cleanly in third-party EPUB readers.

## What Changes

1. **Parallel `data-character` annotation during translation (Translation Pipeline):**
   - During batch translation (Single-Turn workflow and fallback tiers: Sonnet, Claude CLI, DeepSeek refused), the model simultaneously identifies dialogue speakers and emits character markup matching the `add-vieneu-voices` contract:
     - Block form (paragraph containing only one character's dialogue): `<p data-character="Trần Mộ">“Ồ thế à?”</p>`.
     - Inline form (mixed narration + dialogue): `<span data-character="Trần Mộ">“Ồ thế à?”</span>` wrapping exactly the quoted dialogue including quotation marks; surrounding narration remains unmarked.
     - Narration, silent internal thoughts, or dialogue with an uncertain speaker: left unmarked (falls back to narrator voice).
2. **Parallel `voice_glossary` extraction & consolidation across batches/chapters:**
   - In parallel with translation, the pipeline collects speaking character metadata (`name`, `aliases`, `gender`: `male` | `female`, `age`: `young` | `old`) and merges it across all batches/chapters into `voice_glossary.json` (`version: 1`, `characters: [...]`).
   - Normalizes character names to match `glossary_<book>.json` and all `data-character` values 100% (including when names are updated via `glossary_sync.py` or `replace_in_epub.py`).
3. **Preserving `data-character` through post-production & EPUB packaging:**
   - Missing-paragraph repair (`failsafe_repair.py`), editorial review & punctuation normalization (`review_and_edit_book.py`), CJK cleanup & QA (`cjk_zero_fix.py`, `qa_check.py`), proper-noun replacement (`replace_in_epub.py`), and EPUB packaging (`package_epub.py`) must preserve `data-character` intact, avoid double-escaping HTML, and maintain 1-to-1 paragraph alignment with the source.
4. **Embedding `voice_glossary.json` inside `.epub` & syncing the two-sided contract:**
   - Prefer packaging `voice_glossary.json` directly inside the `.epub` archive at a standardized path declared validly in `content.opf` (manifest) without breaking `verify_epub()` or third-party readers.
   - Update the `audiobook` spec in `/Users/sakutara/Work/ebook` (`openspec/changes/add-vieneu-voices/specs/audiobook/spec.md` / delta spec) so the app reads `voice_glossary.json` from inside the `.epub` (via `foliate-js`), while defining clear precedence / backward compatibility if a standalone `books/<slug>/voice_glossary.json` also exists on R2.
5. **Backfill `data-character` & `voice_glossary` for previously translated books (no re-translation):**
   - Provide a dedicated script (using a lightweight agent where needed) that scans chapters of already-translated `.epub` files to annotate `data-character`, build `voice_glossary.json`, and repackage/update the `.epub` while **preserving 100% of the existing Vietnamese text (0-diff plain text)**.
   - Log full token usage and annotation metrics per book (book name/slug, chapter count, input/output/total tokens, elapsed time, dialogue annotation rate, errors/fallbacks).
   - Run only on explicit operator selection (single book, list of books, or `--start-from <name/slug>`), with resumable progress; never batch-process the entire library automatically without explicit direction.
6. **Script synchronization per translation-repo rules:**
   - Synchronize all new/modified scripts from `/Users/sakutara/Chinese Book/scripts/` to `/Users/sakutara/Chinese Book/.agents/skills/translate-chinese-epub/` and `~/.gemini/antigravity/skills/translate-chinese-epub/`, and update `SKILL.md`.

## User Stories & Acceptance Criteria

### US1 — Annotate `data-character` in parallel during translation
As a pipeline operator, I want dialogue lines to be tagged with `data-character` during the batch translation pass so we do not pay for a second full-book LLM pass.

- **AC1 (Contract-compliant HTML output):** In the output EPUB, a dialogue-only paragraph for character `X` is emitted as `<p data-character="X">...</p>`; a mixed narration/dialogue paragraph wraps only the quoted dialogue (including quote marks) in `<span data-character="X">...</span>`; narration carries no `data-character`.
- **AC2 (Safe fallback on uncertainty):** Dialogue with an unclear speaker, narration, and unspoken thoughts are not forced into guesses; unmarked text falls back cleanly to the narrator voice with no error.
- **AC3 (1-to-1 paragraph & sentence index stability):** Adding `data-character` does not alter the 1-to-1 paragraph count between source and translation in `batch_*.json` and does not shift sentence indexes in the reader.
- **AC4 (Multi-tier & multi-language support):** Parallel `data-character` annotation works consistently across the primary Hydrogen Single-Turn tier and fallback tiers (Sonnet / Claude CLI / DeepSeek refused), as well as supported source languages (`zh`, `en`, etc.), with a flag to disable if legacy plain-text output is needed.

### US2 — Build and merge `voice_glossary` in parallel
As a pipeline operator, I want `voice_glossary.json` to be extracted and consolidated automatically across batches so every speaking character has valid gender and age metadata.

- **AC5 (Schema compliance):** `voice_glossary.json` conforms to:
  ```json
  {
    "version": 1,
    "characters": [
      { "name": "Trần Mộ", "aliases": ["Mộ ca"], "gender": "male", "age": "young" }
    ]
  }
  ```
  where `gender` is strictly `"male"` or `"female"`, `age` is strictly `"young"` or `"old"`, `name` is non-empty, and `aliases` is a deduplicated array of strings (may be empty).
- **AC6 (Name consistency with `data-character` and book glossary):** After consolidation/post-processing, every `data-character` value in the EPUB resolves to an entry in `voice_glossary.json` (by `name` or `aliases`, after trimming and Unicode NFC normalization). Renaming a character via `glossary_sync.py` or `replace_in_epub.py` updates both `data-character` attributes and `voice_glossary.json` in sync.
- **AC7 (Deterministic cross-batch merge):** When parallel batches independently encounter the same character (or discover new aliases / clearer gender-age cues in later chapters), the merge step deduplicates deterministically without duplicate names or malformed JSON.

### US3 — Preserve audio metadata through post-production and EPUB packaging
As a pipeline operator, I want repair, editorial review, QA, and packaging scripts to preserve `data-character` and `voice_glossary` without corruption.

- **AC8 (No markup loss in post-production):** Running `failsafe_repair.py`, `review_and_edit_book.py`, `cjk_zero_fix.py`, and `qa_check.py` on annotated translations never strips, breaks, or double-escapes `data-character` attributes or `<span>` tags.
- **AC9 (Well-formed XHTML & EPUB validation):** `package_epub.py` produces well-formed XHTML (properly escaping special characters in both character names and text content) and passes `verify_epub()` with zero errors.
- **AC10 (Zero-token audio QA checks):** `qa_check.py` adds 0-token checks for audio metadata: flagging `data-character` names missing from `voice_glossary`, invalid `gender`/`age` enum values, or mismatched/malformed `<span>` tags.

### US4 — Embed `voice_glossary.json` in `.epub` & sync contract with Tủ Truyện
As a listener and operator, I want a single self-contained `.epub` file carrying `voice_glossary.json` so R2 publishing is simpler and local-only/offline books work out of the box.

- **AC11 (Single-file EPUB packaging):** Subject to SA technical confirmation, `package_epub.py` embeds `voice_glossary.json` inside the `.epub` at a standardized path agreed across both repos, declares it validly in `content.opf` (`<manifest>`, excluded from `<spine>`), and passes `verify_epub()`.
- **AC12 (Synced spec in `/Users/sakutara/Work/ebook`):** The `audiobook` spec in `/Users/sakutara/Work/ebook` is updated to specify reading `voice_glossary.json` from inside the `.epub` (and defines clear precedence/fallback with standalone `books/<slug>/voice_glossary.json` on R2 if retained).
- **AC13 (Backward & third-party reader compatibility):** Legacy EPUBs without `data-character` or `voice_glossary.json` continue to play normally with the narrator voice; new EPUBs render cleanly in third-party EPUB readers (no stray JSON text shown, no layout glitches from `<span>`).

### US5 — Script synchronization
- **AC14 (3-location sync):** Every new or modified script in `/Users/sakutara/Chinese Book/scripts/` is synchronized to `/Users/sakutara/Chinese Book/.agents/skills/translate-chinese-epub/` and `~/.gemini/antigravity/skills/translate-chinese-epub/`, along with updated `SKILL.md`.

### US6 — Backfill `data-character` & `voice_glossary` for previously translated books (no re-translation)
As a pipeline operator, I want a backfill tool that annotates existing translated EPUBs with `data-character` and `voice_glossary.json` without re-translating any text, while logging per-book token costs and letting me choose exactly which book to start from.

- **AC15 (Strict 0-diff Vietnamese text guarantee):** After backfilling a legacy `.epub`, stripping all HTML tags/attributes from every chapter must yield **100% identical (0-diff)** plain text compared to the pre-backfill `.epub`. Chapter count, chapter titles, cover image, and existing EPUB metadata remain unchanged (only `data-character` and `voice_glossary.json` are added). The script must run an automated 0-diff verification gate before writing/overwriting the output EPUB and abort with an error on any text mismatch.
- **AC16 (Per-book token cost & annotation log):** Every backfill run writes a structured log entry (JSON/JSONL) per book containing at minimum: book title/slug, EPUB path, model used, chapters processed, `input_tokens`, `output_tokens`, `total_tokens`, elapsed time, total dialogue lines vs. annotated dialogue lines (annotation rate), character count in `voice_glossary.json`, and any failed/fallback chapters.
- **AC17 (Explicit book selection & resumability):** The backfill tool requires explicit operator targeting (a single book, an explicit list, or `--start-from <name/slug>`) and **never runs across the entire library automatically without explicit instruction**. Progress is persisted per chapter/batch so interrupted runs resume cleanly without re-spending tokens on completed chapters.

## Out of scope

- **Implementing UI or TTS engine code in `/Users/sakutara/Work/ebook`** (already covered by `add-vieneu-voices`; this change only updates the `ebook` spec/contract for reading embedded `voice_glossary.json`, unless SA/Owner explicitly bundles a small reader-loader update).
- **Inferring fine-grained emotion/prosody (happy/angry/sad) or pre-selecting specific TTS voice presets inside `voice_glossary.json`** (preset selection from the catalog remains on-device by `gender` + `age`).
- **Running a separate speaker-attribution ML classifier for unmarked books outside the translation/backfill passes.**

## Questions for SA

1. **Technical feasibility of embedding `voice_glossary.json` in EPUB 3.0 & reading via `foliate-js`:**
   - What is the cleanest canonical path inside `.epub` (e.g., `OEBPS/voice_glossary.json` with `media-type="application/json"` in `<manifest>` and excluded from `<spine>`, vs. `META-INF/voice_glossary.json`) so it stays EPUB 3.0-compliant, passes `verify_epub()` and third-party readers, and is straightforward to read via `foliate-js` in `/Users/sakutara/Work/ebook`?
   - What precedence should the app use if both an embedded `voice_glossary.json` inside `.epub` and a standalone `books/<slug>/voice_glossary.json` on R2 exist (e.g., prefer embedded with R2 fallback, or prefer R2 to allow hotfixes without re-uploading the EPUB)?
2. **Intermediate representation & parallel prompt design for low token overhead and high accuracy:**
   - Inside the Flat Numbered-Line Schema (`[0]..[N-1]`) of the Single-Turn workflow, how should `data-character` be represented inline and how should the batch `voice_glossary` delta be appended so that: (a) output token overhead is minimal, (b) parse/missing-paragraph error rates on Hydrogen Low do not increase, and (c) markup survives `review_and_edit_book.py`, `cjk_zero_fix.py`, and `qa_check.py` safely?
3. **Cross-batch `voice_glossary` merge strategy:**
   - When `translator-1..10` translate independent batches in parallel, the same character may appear across batches with different aliases or conflicting `gender`/`age` guesses (e.g., ambiguous early on, clear later). What deterministic merge and conflict-resolution strategy (voting/confidence, primary-glossary alignment, or lightweight reconciliation) guarantees 100% consistency?
4. **Implementation boundary in `/Users/sakutara/Work/ebook`:**
   - Should this change only update the `ebook` spec/contract (for `add-vieneu-voices` P3 to implement), or also implement the EPUB `voice_glossary.json` loader in `ebook` within this change?
5. **Backfill architecture for legacy books (0-diff text & token logging):**
   - Should the backfill agent return only a compact mapping of `(para_idx, quote_idx) -> character` + `voice_glossary` delta so Python injects `data-character` directly into the original HTML (guaranteeing 0-diff text by construction and minimizing output tokens), rather than having the model echo back full paragraphs?
   - How should `input_tokens`, `output_tokens`, and `total_tokens` be captured accurately per book under the current execution runtime (exact API/CLI usage metadata vs. flagged estimation if a subagent runtime omits usage)?

## Impact

- **Translation Pipeline (`/Users/sakutara/Chinese Book/scripts/`):**
  - `translation_prompts.py`, `agy_single_turn_workflow.py`, `epub_batch_helper.py`, `failsafe_repair.py`, `claude_cli_translate.py`, `direct_api_or_cluster_translate.py` (parallel prompt + output parsing).
  - `glossary_manager.py`, `glossary_sync.py` (`voice_glossary` management, merging, and name sync).
  - `review_and_edit_book.py`, `cjk_zero_fix.py`, `qa_check.py`, `replace_in_epub.py` (preserving and validating `data-character` + `voice_glossary`).
  - `package_epub.py` (emitting XHTML with `data-character`, embedding `voice_glossary.json` in EPUB 3.0, `verify_epub()` validation).
  - New legacy-book backfill script (explicit book targeting / `--start-from`, resumable, 0-diff text verification gate, per-book token cost JSON/JSONL log).
  - Sync to `.agents/skills/translate-chinese-epub/` and `~/.gemini/antigravity/skills/translate-chinese-epub/`.
- **Ebook App (`/Users/sakutara/Work/ebook/`):**
  - Spec contract in `openspec/changes/add-vieneu-voices/specs/audiobook/spec.md` (or delta spec in this change) and related OKF knowledge docs.
