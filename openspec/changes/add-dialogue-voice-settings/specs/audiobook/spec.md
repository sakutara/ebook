## ADDED Requirements

### Requirement: Global High-Quality Dialogue Voice Settings
When High-Quality Voice (`hqInUse`) is active, `AudioPanel` SHALL render a "Giọng lời thoại" section with 4 character-group selectors (`male_young`, `female_young`, `male_old`, `female_old`), each offering an automatic default, matching and other catalog dialogue voices, and an on-device voice preview control.

#### Scenario: audiobook.settings.dialogue-groups
- **WHEN** `hqInUse` is true in `AudioPanel`
- **THEN** a "Giọng lời thoại" section is displayed with 4 selectors labeled **Nam trẻ** (`male_young`), **Nữ trẻ** (`female_young`), **Nam già** (`male_old`), and **Nữ già** (`female_old`)
- **AND** each selector has `""` ("Tự động (ngẫu nhiên theo nhân vật)") as its first option, followed by matching `dialoguePool(catalog, gender, age)` voices and an `<optgroup label="Giọng khác">` containing remaining dialogue voices from the active voice catalog
- **AND** each selector has a "Nghe" preview button that synthesizes a sample of the selected voice and is disabled when `"Tự động"` is selected.

#### Scenario: audiobook.settings.dialogue-precedence
- **WHEN** `voiceFor(u, ctx)` resolves a dialogue utterance for a glossary character on the `vieneu` engine
- **THEN** it SHALL resolve in strict precedence: (1) manual per-book character override (`book.userSet.includes(char.name)` with `book.characters[char.name]` in catalog), (2) global group override (`prefs.hqDialogueVoices?.[groupKey]` non-empty and in catalog), (3) auto-assigned per-character voice (`book.characters[char.name]` in catalog), and (4) book narrator voice
- **AND** changing `hqDialogueVoices` while listening SHALL trigger `voicesChanged()` / `requeue()` so the updated voice applies from the next sentence without restarting the current sentence.

#### Scenario: audiobook.settings.dialogue-offline
- **WHEN** the user updates `hqDialogueVoices` while offline
- **THEN** the preferences SHALL persist in IndexedDB `settings` (`audio.prefs`) via `saveAudioPrefs` and survive reload without network access
- **AND** the voice catalog options SHALL load from the stored/cached catalog or `BUILTIN_VOICE_CATALOG` fallback.

### Requirement: Reader Audio Sheet Book Voices Shortcut
`AudioSheet` SHALL accept an optional `onOpenBookVoices` callback to let readers jump directly from Reader audio settings to per-book narrator and character voice settings (`BookVoiceSheet`).

#### Scenario: audiobook.settings.reader-book-voices-shortcut
- **WHEN** `AudioSheet` is rendered with `onOpenBookVoices` (such as from `ReaderPage`)
- **THEN** it renders an action button ("Giọng đọc cho truyện này" / "Chỉnh giọng kể & nhân vật")
- **AND** clicking the button closes `AudioSheet` and invokes `onOpenBookVoices` to open `BookVoiceSheet`.

### Requirement: Responsive Layout for Dialogue Voice Settings
The dialogue voice settings section and Reader `AudioSheet` shortcut SHALL remain usable without horizontal overflow on both narrow mobile viewports and wide desktop viewports.

#### Scenario: audiobook.settings.layout.narrow
- **WHEN** `AudioPanel` or `AudioSheet` with the dialogue voice settings and shortcut is rendered on a narrow mobile viewport
- **THEN** all 4 group selectors, "Nghe" preview buttons, and the book-voices shortcut wrap/stack cleanly inside the scrollable container without horizontal overflow.

#### Scenario: audiobook.settings.layout.wide
- **WHEN** `AudioPanel` or `AudioSheet` with the dialogue voice settings and shortcut is rendered on a wide desktop viewport
- **THEN** the controls align cleanly inside the settings layout or floating `AudioSheet` card (`lg:w-96`) without clipping or overflow.
