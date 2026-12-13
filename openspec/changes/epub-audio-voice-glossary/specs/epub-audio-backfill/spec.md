## ADDED Requirements

### Requirement: Zero-diff legacy EPUB backfill
`backfill_audio_tags.py` SHALL annotate legacy `.epub` files with `data-character` and embedded `OEBPS/voice_glossary.json` without re-translating prose. The LLM SHALL return only compact `(paragraph_index, quote_index | "block", speaker)` mappings and character metadata; Python SHALL inject attributes into original XHTML and MUST pass an automated 0-diff plain-text gate plus `verify_epub()` before writing, aborting on any mismatch.

#### Scenario: epub-audio-backfill.zerodiff.pass
- **WHEN** `backfill_audio_tags.py` annotates a legacy `.epub` with dialogue chapters
- **THEN** the output `.epub` contains `data-character` attributes and embedded `OEBPS/voice_glossary.json`, passes `verify_epub()`, and tag-stripped plain text of every chapter is 100% identical to the input `.epub`

#### Scenario: epub-audio-backfill.zerodiff.abort-on-diff
- **WHEN** a candidate output chapter differs from the input chapter by even one plain-text character
- **THEN** the 0-diff verification gate aborts with a non-zero exit code and leaves the original `.epub` untouched

### Requirement: Per-book structured token cost and tagging log
Every backfill run SHALL append a structured JSONL record per book containing `timestamp`, `book_title`, `slug`, `input_epub`, `output_epub`, `model`, `chapters_total`, `chapters_processed`, `chapters_failed`, `input_tokens`, `output_tokens`, `total_tokens`, `token_source` (`"exact"` or `"estimated"`), `elapsed_seconds`, `dialogue_lines_total`, `dialogue_lines_tagged`, `dialogue_coverage_ratio`, and `characters_count`.

#### Scenario: epub-audio-backfill.logging.exact-and-estimated
- **WHEN** a book backfill completes under a runtime that returns usage metadata (or one that omits it)
- **THEN** a valid JSONL entry is appended with all required fields and `token_source` accurately set to `"exact"` or `"estimated"`

### Requirement: Explicit target selection and chapter-level resumability
The backfill script SHALL require explicit operator targeting via `--book`, `--books`, or `--dir` + `--start-from <name/slug>`, and SHALL exit with an error if invoked without a target (never auto-processing the whole library). Completed chapter assignments and token counters SHALL be persisted to a per-book checkpoint file so interrupted runs resume cleanly without re-spending tokens on completed chapters.

#### Scenario: epub-audio-backfill.targeting.explicit-required
- **WHEN** `backfill_audio_tags.py` is invoked without `--book`, `--books`, or `--start-from`
- **THEN** it exits non-zero with usage instructions and processes zero books

#### Scenario: epub-audio-backfill.targeting.start-from-and-resume
- **WHEN** `backfill_audio_tags.py` is run with `--dir <folder> --start-from <slug>` and interrupted mid-book, then re-run with the same arguments
- **THEN** it starts from the requested book and resumes from the first unfinished chapter without re-querying completed chapters
