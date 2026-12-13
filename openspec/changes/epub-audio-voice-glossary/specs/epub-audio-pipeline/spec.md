## ADDED Requirements

### Requirement: Parallel dialogue speaker tagging during translation
During batch translation across all tiers and source languages, the pipeline SHALL emit lightweight speaker markers (`{{@Name}}` for block dialogue, `{{@Name|“...”}}` for inline dialogue) in parallel with Vietnamese prose while preserving 1-to-1 source paragraph counts. Narration, thoughts, and uncertain speakers SHALL remain unmarked, and `--no-audio-tags` SHALL allow opting out.

#### Scenario: epub-audio-pipeline.tagging.block-and-inline
- **WHEN** a batch contains a dialogue-only paragraph for character `Trần Mộ` and a mixed narration+dialogue paragraph for `Lý Thanh`
- **THEN** the intermediate batch output emits `{{@Trần Mộ}}“...”` for the block line and `... {{@Lý Thanh|“...”}} ...` for the inline line while keeping the exact source paragraph count

#### Scenario: epub-audio-pipeline.tagging.uncertain-fallback
- **WHEN** a paragraph contains narration, silent internal thoughts, or dialogue whose speaker is ambiguous
- **THEN** no `{{@...}}` marker is emitted and the paragraph remains plain text

#### Scenario: epub-audio-pipeline.tagging.opt-out
- **WHEN** translation is invoked with `--no-audio-tags`
- **THEN** prompts omit audio tagging instructions and output contains no speaker markers

### Requirement: Deterministic cross-batch voice glossary merge and sync
Each batch SHALL emit a `voice_glossary_delta` (`name`, `gender`, `age`, `aliases`). Consolidation SHALL normalize names with NFC, align with `glossary_<book>.json`, deduplicate aliases deterministically, resolve `gender`/`age` conflicts by majority vote (latest batch tie-breaker), and cap `voice_glossary.json` (`version: 1`) at 500 characters. `glossary_sync.py` and `replace_in_epub.py` SHALL keep names synced across tags and glossary.

#### Scenario: epub-audio-pipeline.merge.deterministic
- **WHEN** parallel batches emit overlapping characters with aliases and conflicting `gender` or `age` guesses
- **THEN** merging produces a single deduplicated entry aligned with `glossary_<book>.json` whose `gender`/`age` follows majority vote (latest batch on tie) and valid enum values

#### Scenario: epub-audio-pipeline.sync.rename
- **WHEN** `glossary_sync.py` or `replace_in_epub.py` renames character `Tư Nam` to `Ti Nam`
- **THEN** prose text, `data-character` / `{{@...}}` attributes, and `voice_glossary.json` (both workspace and embedded `OEBPS/voice_glossary.json`) are updated in sync

### Requirement: Post-production preservation, EPUB 3.0 embedding, and 0-token QA
Post-production scripts (`failsafe_repair.py`, `review_and_edit_book.py`, `cjk_zero_fix.py`) SHALL preserve `{{@...}}` markers intact. `package_epub.py` SHALL render escaped `<p data-character>` / `<span data-character>` XHTML, embed `OEBPS/voice_glossary.json` in `<manifest>` (non-spine), and pass `verify_epub()`. `qa_check.py` SHALL run 0-token checks for missing speakers, invalid enums, and malformed markers.

#### Scenario: epub-audio-pipeline.postprod.preserve
- **WHEN** `review_and_edit_book.py` and `cjk_zero_fix.py` process annotated paragraphs
- **THEN** all valid `{{@...}}` markers survive intact and punctuation/CJK fixes apply only to prose text

#### Scenario: epub-audio-pipeline.package.embed-and-escape
- **WHEN** `package_epub.py` builds an EPUB with annotated chapters and `voice_glossary.json`
- **THEN** chapter XHTML uses valid `<p data-character="...">` and `<span data-character="...">` with escaped special characters, `OEBPS/voice_glossary.json` is declared in `<manifest>` (not `<spine>`), and `verify_epub()` succeeds

#### Scenario: epub-audio-pipeline.qa.zero-token
- **WHEN** `qa_check.py` inspects chapters with an unlisted speaker name, invalid `gender`, or unclosed `{{@` marker
- **THEN** `qa_check.py` reports structured audio QA flags without calling any LLM

### Requirement: Three-location script synchronization
Every new or modified script in `/Users/sakutara/Chinese Book/scripts/` and updated `SKILL.md` SHALL be synchronized byte-for-byte to `/Users/sakutara/Chinese Book/.agents/skills/translate-chinese-epub/` and `~/.gemini/antigravity/skills/translate-chinese-epub/`.

#### Scenario: epub-audio-pipeline.sync.three-locations
- **WHEN** pipeline scripts and `SKILL.md` are finalized
- **THEN** all three skill locations contain identical copies of every new and modified file
