# Tasks: add-dialogue-voice-settings

## Task 1 — Global HQ Dialogue Voice Prefs, Precedence & Live Update (TDD)
- [x] 1.1 Add `HqDialogueGroup = 'male_young' | 'female_young' | 'male_old' | 'female_old'` and `hqDialogueVoices?: Partial<Record<HqDialogueGroup, string>>` to `AudioPrefs` in `src/tts/prefs.ts`, validating/cleaning entries in `cleanAudioPrefs`.
- [x] 1.2 Update `voiceFor(u, ctx)` in `src/tts/book-voices.ts` for `ctx.engine === 'vieneu'` to follow precedence: (1) manual per-book override (`book.userSet.includes(char.name)` -> `book.characters[char.name]` in catalog), (2) global group override (`prefs.hqDialogueVoices?.[groupKey]` non-empty and in catalog), (3) auto-assigned per-character voice (`book.characters[char.name]` in catalog), (4) book narrator voice.
- [x] 1.3 Update `player.setPrefs(next)` in `src/tts/player.ts` (and/or `src/ui/reader/useListen.ts`) so changes to `hqDialogueVoices` during active playback trigger `requeue?.()` / `voicesChanged()` from the next sentence without restarting the current sentence.
- [x] 1.4 Add/update unit tests for `audiobook.settings.dialogue-precedence` and `audiobook.settings.dialogue-offline` in `tests/unit/prefs.test.ts`, `tests/unit/book-voices.test.ts`, `tests/unit/tts-player.test.ts`, and `tests/unit/use-listen-dialogue.test.tsx`.
  - **Verify:** `npx vitest run tests/unit/prefs.test.ts tests/unit/book-voices.test.ts tests/unit/tts-player.test.ts tests/unit/use-listen-dialogue.test.tsx`

## Task 2 — AudioPanel Dialogue Group UI, AudioSheet Shortcut & Version Bump (TDD)
- [x] 2.1 In `src/ui/audio/AudioPanel.tsx`, when `hqInUse` is true, load the active voice catalog (`createVoiceCatalogRepo` with `BUILTIN_VOICE_CATALOG` fallback) and render a "Giọng lời thoại" section with 4 group selectors (**Nam trẻ**, **Nữ trẻ**, **Nam già**, **Nữ già**), default `""` ("Tự động (ngẫu nhiên theo nhân vật)"), matching `dialoguePool(catalog, gender, age)` options, `<optgroup label="Giọng khác">` for remaining dialogue voices, and a "Nghe" preview button (disabled when `""` is selected).
- [x] 2.2 In `src/ui/reader/AudioSheet.tsx` and `src/ui/reader/ReaderPage.tsx`, add optional `onOpenBookVoices?: () => void` prop on `AudioSheet`, render the "Giọng đọc cho truyện này" / "Chỉnh giọng kể & nhân vật" action button that closes `AudioSheet` and invokes `onOpenBookVoices`, and wire `onOpenBookVoices={() => setSheet('voice')}` in `ReaderPage.tsx`.
- [x] 2.3 Bump `package.json` version `1.4.0` -> `1.4.1` and add a Vietnamese changelog entry for `1.4.1` in `src/changelog.ts`.
- [x] 2.4 Add/update unit tests for `audiobook.settings.dialogue-groups`, `audiobook.settings.reader-book-voices-shortcut`, `audiobook.settings.layout.narrow`, and `audiobook.settings.layout.wide` in `tests/unit/audio-panel-hq.test.tsx` and `tests/unit/reader-page.test.tsx`.
  - **Verify:** `npx vitest run tests/unit/audio-panel-hq.test.tsx tests/unit/reader-page.test.tsx && npm run test`
