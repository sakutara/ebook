## ADDED Requirements

### Requirement: Embedded voice glossary is loaded from EPUB with R2 fallback
When opening a book for multi-voice playback, the reader SHALL first load `voice_glossary.json` embedded in the `.epub` via `foliate-js` (manifest `id="voice-glossary"`, `href` ending in `voice_glossary.json`, or `OEBPS/voice_glossary.json`). A valid embedded glossary SHALL be used offline without fetching R2. If absent or malformed, the reader SHALL fall back to `books/<slug>/voice_glossary.json` on R2 (or cache), then to the narrator voice with no error.

#### Scenario: audiobook.glossary.embedded-primary
- **WHEN** a book `.epub` contains a valid `OEBPS/voice_glossary.json` declared in `content.opf` manifest (non-spine)
- **THEN** the reader loads the embedded glossary via `foliate-js` without making an R2 network request and uses it for `data-character` voice assignment

#### Scenario: audiobook.glossary.embedded-offline
- **WHEN** a local-only or cached `.epub` with an embedded `OEBPS/voice_glossary.json` is opened while the device is offline
- **THEN** the reader loads the embedded glossary and assigns character voices normally

#### Scenario: audiobook.glossary.r2-fallback
- **WHEN** an `.epub` has `data-character` markup but no embedded `OEBPS/voice_glossary.json` (or an invalid one) and `books/<slug>/voice_glossary.json` exists on R2 or in local cache
- **THEN** the reader falls back to the R2/cached glossary without error

#### Scenario: audiobook.glossary.none-fallback
- **WHEN** an `.epub` has neither a valid embedded `voice_glossary.json` nor an R2/cached glossary
- **THEN** all lines are read by the narrator voice with no error shown
