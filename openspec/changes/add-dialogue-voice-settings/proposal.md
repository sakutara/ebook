# add-dialogue-voice-settings

## Why

When High-Quality Voice (VieNeu Turbo, `hqInUse`) is active, `AudioPanel` currently hides the TinyVoca `Giọng lời thoại` dropdown and provides no global dialogue voice preferences. Readers cannot set preferred default voices per character demographic (young male, young female, old male, old female) across all books, nor can they jump directly from Reader audio settings (`AudioSheet`) to per-book narrator and character voice overrides (`BookVoiceSheet`).

## What

1. **Global Dialogue Voice Settings in `AudioPanel` (when `hqInUse` is true):**
   - Render a "Giọng lời thoại" section with 4 character-group selectors: **Nam trẻ** (`male_young`), **Nữ trẻ** (`female_young`), **Nam già** (`male_old`), **Nữ già** (`female_old`).
   - Each selector includes:
     - First option `""` -> `"Tự động (ngẫu nhiên theo nhân vật)"` (preserves P3 random-per-character assignment).
     - Matching `dialoguePool(catalog, gender, age)` voices, plus an `<optgroup label="Giọng khác">` containing remaining dialogue voices from the active voice catalog (`catalogOf` / `BUILTIN_VOICE_CATALOG`).
     - A preview button ("Nghe") that synthesizes a short sample of the selected voice (disabled when `"Tự động"` is selected).
   - Persist in `AudioPrefs.hqDialogueVoices?: Partial<Record<'male_young' | 'female_young' | 'male_old' | 'female_old', string>>` in IndexedDB `settings`.
   - Resolution precedence in `voiceFor(u, ctx)` on Turbo (`vieneu`):
     1. Manual per-book character override (`book.userSet.includes(char.name)` -> `book.characters[char.name]` if in catalog).
     2. Global group override (`prefs.hqDialogueVoices?.[groupKey]` if non-empty and in catalog).
     3. Auto-assigned per-character voice (`book.characters[char.name]` if in catalog).
     4. Fallback to book narrator voice.
   - Changing `hqDialogueVoices` while listening triggers `voicesChanged()` / `requeue()` so the new voice applies from the next sentence without restarting the current sentence.

2. **Quick-open button in `AudioSheet` (Reader Settings):**
   - Add optional `onOpenBookVoices?: () => void` prop on `AudioSheet` (passed by `ReaderPage.tsx`).
   - When provided, render an action button ("Giọng đọc cho truyện này" / "Chỉnh giọng kể & nhân vật") that closes `AudioSheet` and opens `BookVoiceSheet`.

3. **Versioning:**
   - Patch bump `1.4.0` -> `1.4.1` in `package.json` and add a Vietnamese changelog entry in `src/changelog.ts`.

## Offline Behavior

- All global dialogue group preferences (`AudioPrefs.hqDialogueVoices`) are stored locally in IndexedDB `settings` (`audio.prefs`) and read offline without network access.
- Voice options come from the active local/cached `VoiceCatalog` with `BUILTIN_VOICE_CATALOG` fallback when offline.
- Voice previews run locally on-device using the VieNeu Turbo engine.

## Out of Scope

- Cloud/R2 sync for `hqDialogueVoices` (stays device-only like `AudioPrefs` and `BookVoicesV1`).
- Changing TinyVoca or system-voice dialogue selection behavior when `hqInUse` is false.
- Per-book character extraction or glossary editing.
