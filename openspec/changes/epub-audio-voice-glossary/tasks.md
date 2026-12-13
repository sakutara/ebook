# Tasks: epub-audio-voice-glossary

## Scope & Environment Notes

- **Implementation repo:** `/Users/sakutara/Chinese Book/scripts/` and `/Users/sakutara/Chinese Book/tests/` (**not a git repository** — strict disjoint file ownership per wave is mandatory).
- **Spec-only capability (`audiobook`):** Per `design.md` (Q4), `/Users/sakutara/Work/ebook/openspec/changes/epub-audio-voice-glossary/specs/audiobook/spec.md` (`audiobook.glossary.embedded-primary`, `audiobook.glossary.embedded-offline`, `audiobook.glossary.r2-fallback`, `audiobook.glossary.none-fallback`) is **spec-only** in this change; TypeScript/UI implementation and Playwright E2E tests are deferred to `add-vieneu-voices` P3.
- **TDD & PR Evidence:** Every task follows strict RED -> GREEN -> REFACTOR with exact `<scenario-id>` strings in test names and RED/GREEN command output recorded in `.swarm/prs/<task-id>.md` (relative to `/Users/sakutara/Work/ebook`).
- **Test Runner:** `python3 -m pytest` (verified `pytest 8.4.2` in environment).

---

## Wave 1 — Foundation Modules (Parallel, Disjoint Files)

- [x] **T1:** Implement `audio_tag_utils.py` (markers, masking, XHTML rendering, speaker helpers)
- **Wave:** Wave 1
- **Depends:** none
- **Scenarios:** `epub-audio-pipeline.tagging.block-and-inline`, `epub-audio-pipeline.tagging.uncertain-fallback`, `epub-audio-pipeline.package.embed-and-escape`
- **Files:**
  - `/Users/sakutara/Chinese Book/scripts/audio_tag_utils.py`
  - `/Users/sakutara/Chinese Book/tests/test_audio_tag_utils.py`
- **Test command:** `python3 -m pytest "/Users/sakutara/Chinese Book/tests/test_audio_tag_utils.py" -v`
- **Done when:**
  - `audio_tag_utils.py` provides zero-dependency helpers: `strip_audio_tags`, `mask_audio_tags`, `unmask_audio_tags`, `render_paragraph_xhtml`, `extract_speakers`, `rename_speakers`, and `parse_voice_characters_block`.
  - Block markers (`{{@Name}}“...”`) render to `<p data-character="...">...</p>` and inline markers (`{{@Name|“...”}}`) render to `<span data-character="...">...</span>` inside `<p>...</p>`, with proper HTML attribute/text escaping (`&`, `"`, `<`, `>`).
  - Malformed or unclosed `{{@` fragments deterministically strip to plain text (returning a warning flag) and never emit invalid XHTML.
  - All tests in `test_audio_tag_utils.py` pass with TDD RED -> GREEN evidence in `.swarm/prs/T1.md`.

- [x] **T2:** Implement `voice_glossary_manager.py` (NFC normalization, Union-Find merge, voting, schema)
- **Wave:** Wave 1
- **Depends:** none
- **Scenarios:** `epub-audio-pipeline.merge.deterministic`
- **Files:**
  - `/Users/sakutara/Chinese Book/scripts/voice_glossary_manager.py`
  - `/Users/sakutara/Chinese Book/tests/test_voice_glossary_manager.py`
- **Test command:** `python3 -m pytest "/Users/sakutara/Chinese Book/tests/test_voice_glossary_manager.py" -v`
- **Done when:**
  - `voice_glossary_manager.py` normalizes `name` and `aliases` (trim + Unicode NFC, `name` 1–80 chars, `aliases` <= 10), aligns canonical names with `glossary_<book>.json` (`characters` category), and merges batch deltas via Union-Find alias-graph deduplication.
  - Canonical name selection follows: (1) present in `glossary_<book>.json`, (2) highest batch frequency, (3) longest name, (4) lexicographical order.
  - `gender` (`male` | `female`) and `age` (`young` | `old`) resolve by majority vote across batches with highest-batch-index tie-breaker (`age` defaults to `"young"` if tied/missing; invalid enum values are dropped).
  - Output conforms to `{"version": 1, "characters": [...]}` sorted by Unicode code point and capped at 500 characters, with `load_voice_glossary`, `save_voice_glossary`, and `rename_in_voice_glossary` helpers.
  - All tests in `test_voice_glossary_manager.py` pass with TDD RED -> GREEN evidence in `.swarm/prs/T2.md`.

---

## Wave 2 — Translation Tiers, Post-Production Preservation & Legacy Backfill (Parallel, Disjoint Files)

- [x] **T3:** Parallel audio tagging in `translation_prompts.py`, `agy_single_turn_workflow.py`, and `epub_batch_helper.py`
- **Wave:** Wave 2
- **Depends:** T1, T2
- **Scenarios:** `epub-audio-pipeline.tagging.block-and-inline`, `epub-audio-pipeline.tagging.uncertain-fallback`, `epub-audio-pipeline.tagging.opt-out`
- **Files:**
  - `/Users/sakutara/Chinese Book/scripts/translation_prompts.py`
  - `/Users/sakutara/Chinese Book/scripts/agy_single_turn_workflow.py`
  - `/Users/sakutara/Chinese Book/scripts/epub_batch_helper.py`
  - `/Users/sakutara/Chinese Book/tests/test_translation_audio_tags.py`
- **Test command:** `python3 -m pytest "/Users/sakutara/Chinese Book/tests/test_translation_audio_tags.py" -v`
- **Done when:**
  - Prompt builders and Single-Turn workflow support `--audio-tags` / `--no-audio-tags` (default enabled; `--no-audio-tags` omits tagging instructions and emits plain text).
  - Single-Turn schema supports optional `voice_characters` field, parses `voice_glossary_delta` into `batch_XXX.json`, and preserves 1-to-1 source paragraph counts.
  - `epub_batch_helper.py` validates batches without failing on `{{@...}}` markers and consolidates `voice_glossary.json` when packaging.
  - All tests in `test_translation_audio_tags.py` pass with TDD RED -> GREEN evidence in `.swarm/prs/T3.md`.

- [x] **T4:** Parallel audio tagging in fallback tiers (`claude_cli_translate.py`, `direct_api_or_cluster_translate.py`)
- **Wave:** Wave 2
- **Depends:** T1, T2
- **Scenarios:** `epub-audio-pipeline.tagging.block-and-inline`, `epub-audio-pipeline.tagging.opt-out`
- **Files:**
  - `/Users/sakutara/Chinese Book/scripts/claude_cli_translate.py`
  - `/Users/sakutara/Chinese Book/scripts/direct_api_or_cluster_translate.py`
  - `/Users/sakutara/Chinese Book/tests/test_fallback_tiers_audio_tags.py`
- **Test command:** `python3 -m pytest "/Users/sakutara/Chinese Book/tests/test_fallback_tiers_audio_tags.py" -v`
- **Done when:**
  - Both scripts support `--audio-tags` / `--no-audio-tags` (default enabled), parse `=== VOICE_GLOSSARY ===` fenced blocks from model output, and store `voice_glossary_delta` in `batch_XXX.json` while keeping 1-to-1 paragraph alignment.
  - Quality/length checks strip `{{@...}}` markers via `strip_audio_tags` before comparing against source text.
  - All tests in `test_fallback_tiers_audio_tags.py` pass with TDD RED -> GREEN evidence in `.swarm/prs/T4.md`.

- [x] **T5:** Preserve `{{@...}}` markers in post-production (`failsafe_repair.py`, `review_and_edit_book.py`, `cjk_zero_fix.py`)
- **Wave:** Wave 2
- **Depends:** T1
- **Scenarios:** `epub-audio-pipeline.postprod.preserve`
- **Files:**
  - `/Users/sakutara/Chinese Book/scripts/failsafe_repair.py`
  - `/Users/sakutara/Chinese Book/scripts/review_and_edit_book.py`
  - `/Users/sakutara/Chinese Book/scripts/cjk_zero_fix.py`
  - `/Users/sakutara/Chinese Book/tests/test_postprod_audio_preserve.py`
- **Test command:** `python3 -m pytest "/Users/sakutara/Chinese Book/tests/test_postprod_audio_preserve.py" -v`
- **Done when:**
  - `review_and_edit_book.py` and `cjk_zero_fix.py` mask `{{@...}}` markers with `mask_audio_tags`/`unmask_audio_tags` before punctuation/CJK regex passes so speaker names and marker delimiters are never modified.
  - `failsafe_repair.py` uses `strip_audio_tags` for length/CJK checks and preserves `{{@...}}` markers during zero-token cleanup and repair application.
  - All tests in `test_postprod_audio_preserve.py` pass with TDD RED -> GREEN evidence in `.swarm/prs/T5.md`.

- [x] **T6:** Implement legacy EPUB backfill (`backfill_audio_tags.py`)
- **Wave:** Wave 2
- **Depends:** T1, T2
- **Scenarios:** `epub-audio-backfill.zerodiff.pass`, `epub-audio-backfill.zerodiff.abort-on-diff`, `epub-audio-backfill.logging.exact-and-estimated`, `epub-audio-backfill.targeting.explicit-required`, `epub-audio-backfill.targeting.start-from-and-resume`
- **Files:**
  - `/Users/sakutara/Chinese Book/scripts/backfill_audio_tags.py`
  - `/Users/sakutara/Chinese Book/tests/test_backfill_audio_tags.py`
- **Test command:** `python3 -m pytest "/Users/sakutara/Chinese Book/tests/test_backfill_audio_tags.py" -v`
- **Done when:**
  - Enforces explicit targeting (`--book`, `--books`, or `--dir` + `--start-from`, optional `--limit`); exits with code 2 and usage instructions when no target is provided.
  - Persists chapter-level progress and token counters in `workspace/<slug>/backfill_audio_state.json` and resumes from the first unfinished chapter without re-querying completed chapters.
  - Uses compact `(p, q | "block", s)` + `characters` JSON mapping from LLM, injects `data-character` into original XHTML, embeds `OEBPS/voice_glossary.json` in `content.opf` manifest (non-spine), and enforces the 0-diff plain-text gate + `verify_epub()` before writing (aborting non-zero with original EPUB untouched on any diff).
  - Appends structured JSONL log (`logs/backfill_audio_tags.jsonl` or `--log-file`) with all required fields and `token_source` set accurately to `"exact"` or `"estimated"`.
  - All tests in `test_backfill_audio_tags.py` pass with mocked LLM responses and TDD RED -> GREEN evidence in `.swarm/prs/T6.md`.

---

## Wave 3 — EPUB Packaging, Name Sync & 0-Token QA (Parallel, Disjoint Files)

- [x] **T7:** Update `package_epub.py` for XHTML `data-character` rendering and `OEBPS/voice_glossary.json` embedding
- **Wave:** Wave 3
- **Depends:** T1, T2
- **Scenarios:** `epub-audio-pipeline.package.embed-and-escape`
- **Files:**
  - `/Users/sakutara/Chinese Book/scripts/package_epub.py`
  - `/Users/sakutara/Chinese Book/tests/test_package_epub_audio.py`
- **Test command:** `python3 -m pytest "/Users/sakutara/Chinese Book/tests/test_package_epub_audio.py" -v`
- **Done when:**
  - `make_chapter_xhtml` renders block and inline `{{@...}}` markers via `render_paragraph_xhtml` with proper escaping.
  - `build_epub` embeds `OEBPS/voice_glossary.json` when present (declared in `content.opf` `<manifest>` as `<item id="voice-glossary" href="voice_glossary.json" media-type="application/json"/>`, excluded from `<spine>`).
  - `verify_epub()` validates `OEBPS/voice_glossary.json` whenever `id="voice-glossary"` is in `<manifest>` (exists in ZIP, non-empty, valid UTF-8 JSON with `version == 1`).
  - All tests in `test_package_epub_audio.py` pass with TDD RED -> GREEN evidence in `.swarm/prs/T7.md`.

- [x] **T8:** Sync character renames across `glossary_manager.py`, `glossary_sync.py`, and `replace_in_epub.py`
- **Wave:** Wave 3
- **Depends:** T1, T2
- **Scenarios:** `epub-audio-pipeline.sync.rename`
- **Files:**
  - `/Users/sakutara/Chinese Book/scripts/glossary_manager.py`
  - `/Users/sakutara/Chinese Book/scripts/glossary_sync.py`
  - `/Users/sakutara/Chinese Book/scripts/replace_in_epub.py`
  - `/Users/sakutara/Chinese Book/tests/test_glossary_audio_sync.py`
- **Test command:** `python3 -m pytest "/Users/sakutara/Chinese Book/tests/test_glossary_audio_sync.py" -v`
- **Done when:**
  - `glossary_sync.py` updates `{{@...}}` speaker tags in batch files and `voice_glossary.json` alongside prose when renaming characters.
  - `replace_in_epub.py` extends `TEXT_RE` to include `OEBPS/voice_glossary.json` and updates XHTML prose, `data-character="..."` attributes, and embedded `OEBPS/voice_glossary.json` in one pass.
  - `glossary_manager.py` integrates cleanly with `voice_glossary_manager.py` without breaking existing glossary sanitization/validation.
  - All tests in `test_glossary_audio_sync.py` pass with TDD RED -> GREEN evidence in `.swarm/prs/T8.md`.

- [x] **T9:** Add 0-token audio QA checks to `qa_check.py`
- **Wave:** Wave 3
- **Depends:** T1, T2
- **Scenarios:** `epub-audio-pipeline.qa.zero-token`
- **Files:**
  - `/Users/sakutara/Chinese Book/scripts/qa_check.py`
  - `/Users/sakutara/Chinese Book/tests/test_qa_check_audio.py`
- **Test command:** `python3 -m pytest "/Users/sakutara/Chinese Book/tests/test_qa_check_audio.py" -v`
- **Done when:**
  - `qa_check.py` strips `{{@...}}` markers via `strip_audio_tags` before running CJK/length checks.
  - Adds 0-token audio QA checks emitting structured flags for: `audio_missing_speaker` (speaker in `{{@...}}` not resolvable in `voice_glossary.json` by NFC-normalized `name` or `aliases`), `audio_invalid_enum` (`gender` not in `{"male", "female"}` or `age` not in `{"young", "old"}`), and `audio_malformed_tag` (unclosed/malformed `{{@` markers).
  - All tests in `test_qa_check_audio.py` pass with TDD RED -> GREEN evidence in `.swarm/prs/T9.md`.

---

## Wave 4 — Skill Documentation, 3-Location Sync & Full Regression Gate

- [x] **T10:** Update `SKILL.md`, perform 3-location sync, and run full verification gate
- **Wave:** Wave 4
- **Depends:** T1, T2, T3, T4, T5, T6, T7, T8, T9
- **Scenarios:** `epub-audio-pipeline.sync.three-locations`
- **Files:**
  - `/Users/sakutara/Chinese Book/scripts/SKILL.md`
  - `/Users/sakutara/Chinese Book/.agents/skills/translate-chinese-epub/`
  - `/Users/sakutara/.gemini/antigravity/skills/translate-chinese-epub/`
  - `/Users/sakutara/Chinese Book/tests/test_skill_sync.py`
- **Test command:** `python3 -m pytest "/Users/sakutara/Chinese Book/tests" -v && cd "/Users/sakutara/Work/ebook" && npx openspec validate epub-audio-voice-glossary --strict`
- **Done when:**
  - `SKILL.md` documents parallel `data-character` / `voice_glossary.json` generation (`--audio-tags` / `--no-audio-tags`), `OEBPS/voice_glossary.json` embedding, and `backfill_audio_tags.py` usage.
  - Every new/modified script in `/Users/sakutara/Chinese Book/scripts/` and `SKILL.md` is synced byte-for-byte to `/Users/sakutara/Chinese Book/.agents/skills/translate-chinese-epub/` and `~/.gemini/antigravity/skills/translate-chinese-epub/` (and verified by `test_skill_sync.py`).
  - Full Python test suite (`python3 -m pytest "/Users/sakutara/Chinese Book/tests" -v`), `npx openspec validate epub-audio-voice-glossary --strict`, and OKF knowledge check all pass with 0 errors.
