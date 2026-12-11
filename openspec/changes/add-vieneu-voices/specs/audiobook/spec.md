## MODIFIED Requirements

### Requirement: Page follows the voice
The sentence being read SHALL be highlighted and its page SHALL turn to follow the voice on every engine, including mid-sentence when a sentence runs onto the next page. A tap that does not change the page SHALL never stop following; a page turn by the reader SHALL stop it, and it SHALL resume when the page being read is on screen again.

#### Scenario: audiobook.follow.page
- **WHEN** the reader turns a page or picks a chapter while listening, and then returns to the page being read by a button or by turning back
- **THEN** the page stays where the reader put it and the buttons go back to the voice or restart it from this page, and once the page being read is on screen again the page follows the voice and the buttons disappear

#### Scenario: audiobook.follow.turn
- **WHEN** a chapter of at least 3 pages is read aloud with no input from the reader
- **THEN** the shown page number increases as the voice moves on

#### Scenario: audiobook.follow.tap
- **WHEN** the reader touches the middle of the page to show or hide the menu while listening
- **THEN** the page keeps following the voice and the buttons that go back to the voice never appear

#### Scenario: audiobook.follow.split
- **WHEN** a sentence starts on the shown page and ends on the next page
- **THEN** the page turns once, when the voice has reached the part of the sentence on the next page, and not before the voice starts the sentence

#### Scenario: audiobook.follow.paused
- **WHEN** playback is paused, or following is off, or the length of the clip is not known
- **THEN** no page turn is made in the middle of a sentence

### Requirement: Voices are managed on the device
Voices SHALL run on the device; their files SHALL be downloaded only on request and be removable. A change of voice, speed, pitch or style while listening SHALL be heard from the next sentence on every engine, and the sentence being heard SHALL never be restarted.

#### Scenario: audiobook.manage.panel
- **WHEN** the voice files are missing
- **THEN** the panel states the size and downloads only after the reader confirms, warning on mobile data or data-saver

#### Scenario: audiobook.voice.change
- **WHEN** voice, speed, pitch or style changes while listening, on any engine
- **THEN** the sentence being heard finishes with the old settings and the next sentence is read with the new settings

#### Scenario: audiobook.voice.change.paused
- **WHEN** a setting changes while playback is paused with a clip not finished
- **THEN** resuming finishes that clip and the next sentence uses the new settings

#### Scenario: audiobook.manage.layout.narrow
- **WHEN** the viewport is narrow
- **THEN** the panel is a bottom sheet without horizontal overflow

#### Scenario: audiobook.manage.layout.wide
- **WHEN** the viewport is wide
- **THEN** the panel is a floating card

## ADDED Requirements

### Requirement: High-quality voice is an opt-in download from R2
The app SHALL offer the high-quality voice (VieNeu-TTS v3 Turbo, on the device) with its size (about 272 MB) and a Wi-Fi hint, and SHALL download nothing large before the reader agrees. The built-in voice SHALL keep playing during the download. The download SHALL show progress, be cancellable, resume where it stopped, and then work offline. A device that fails the speed or memory check SHALL keep the built-in voice with a short explanation.

#### Scenario: audiobook.hq.offer
- **WHEN** the player opens on a device that passes the static check and the pack is missing
- **THEN** the built-in voice plays, an offer shows the size and a Wi-Fi hint, and nothing downloads until the reader taps "Tải ngay"

#### Scenario: audiobook.hq.download
- **WHEN** the reader agrees, and the connection is cut after some chunks
- **THEN** progress and a cancel button are shown while the built-in voice keeps playing, and "Tiếp tục tải" continues from the first missing chunk

#### Scenario: audiobook.hq.download.integrity
- **WHEN** a chunk answer is not 206, a file size or checksum does not match, or there is not enough space
- **THEN** the download pauses with an error that names the cause, the files already stored are kept, and a retry fetches only what is missing

#### Scenario: audiobook.hq.offline
- **WHEN** the pack is downloaded and the device is offline
- **THEN** a saved book is read with the high-quality voice and nothing is downloaded again

#### Scenario: audiobook.hq.weak
- **WHEN** the static check fails, the built-in voice was measured too slow for the device, or the speed probe after the download fails
- **THEN** the download is not offered, or the pack is kept unused with an option to delete it, and the built-in voice is used with a short explanation

#### Scenario: audiobook.hq.delete
- **WHEN** the reader confirms deleting the pack
- **THEN** both caches and the marker are removed, the built-in voice's pack is untouched and playback continues with the built-in voice from the current sentence

#### Scenario: audiobook.hq.speed
- **WHEN** the reader's speed is between 0.7x and 1.5x on the high-quality voice
- **THEN** the audio length follows the speed without changing the pitch

#### Scenario: audiobook.hq.layout.narrow
- **WHEN** the viewport is narrow
- **THEN** the offer, progress and error states fit without horizontal overflow

#### Scenario: audiobook.hq.layout.wide
- **WHEN** the viewport is wide
- **THEN** the offer, progress and error states show in the right panel

#### Scenario: audiobook.motion.m1
- **WHEN** a download progress event arrives
- **THEN** the progress bar fill moves from its current value to the new one with the base duration, and with reduced motion it jumps to the new value

### Requirement: Engines switch at sentence boundaries with the built-in voice as fallback
Playback SHALL use the high-quality voice only when it is allowed, downloaded, passed the checks and has not failed in this session. Switching SHALL happen at a sentence boundary so that no sentence is cut, repeated or skipped and the position is kept, and the reader SHALL see a short notice of the switch.

#### Scenario: audiobook.switch.upgrade
- **WHEN** the download finishes or the probe passes during playback
- **THEN** the next sentences switch to the high-quality voice at a boundary, every sentence index plays once in order, and "Đã chuyển sang giọng chất lượng cao" shows

#### Scenario: audiobook.switch.fallback
- **WHEN** the high-quality voice crashes, runs out of memory or fails two sentences in a row
- **THEN** the failed sentence and the following ones are read with the built-in voice with no position lost, "Đã chuyển sang giọng dự phòng" shows, and the high-quality voice is tried again only in the next play session

#### Scenario: audiobook.switch.underrun
- **WHEN** twice within 60 seconds the next sentence is still not ready more than 1.5 seconds after the clip ended
- **THEN** the same fallback as for a crash happens and the device is marked slow

#### Scenario: audiobook.switch.user
- **WHEN** the reader deletes the pack or turns the high-quality voice off during playback
- **THEN** the current sentence restarts at once with the built-in voice and playback goes on

#### Scenario: audiobook.switch.no-fallback
- **WHEN** the fallback voice cannot start because its pack is missing
- **THEN** playback pauses at that sentence and the built-in voice download is offered with its one-tap confirm

#### Scenario: audiobook.switch.tiny-choices
- **WHEN** the built-in voice is playing
- **THEN** per-book high-quality choices stay saved and untouched, the narration uses the reader's built-in voice, dialogue uses the dialogue voice setting if set and otherwise the narration voice, and character voices are not shown as editable

#### Scenario: audiobook.motion.m2a
- **WHEN** an engine switch is announced
- **THEN** the notice fades and slides in with the base duration and out with the fast duration, a newer notice replaces the older, and with reduced motion only the opacity changes with the fast duration

#### Scenario: audiobook.motion.m2b
- **WHEN** an engine switch happens
- **THEN** the voice chip shows a ring for about 1.2 seconds, a new switch restarts it from the current opacity, and with reduced motion there is no ring and the badge text carries the meaning

### Requirement: High-quality voice is released in steps
The high-quality voice SHALL be offered according to the rollout field of the voice catalog: `beta` offers it only on devices opened once with the beta link, and `on` offers it to everyone. When the field is absent the value SHALL be `on`; the built-in catalog SHALL say `beta`.

#### Scenario: audiobook.rollout.beta
- **WHEN** the rollout is `beta` and the device was not opened with `?hq-beta=1`
- **THEN** no high-quality voice card or option is shown anywhere

#### Scenario: audiobook.rollout.flag
- **WHEN** the app is opened with `?hq-beta=1`
- **THEN** the flag is stored, the parameter is removed from the address, and the offer is shown on a device that passes the check

#### Scenario: audiobook.rollout.on
- **WHEN** the published catalog says `rollout: on`
- **THEN** the offer is shown on every device that passes the check

### Requirement: Voice catalog is curated by the owner and read from R2
The app SHALL read `tts/voice-catalog.json` from R2 at start and when the voice sheet opens (stored copy older than 10 minutes), so the owner changes voices without an app release. An invalid file SHALL be ignored in favour of the stored copy, then the built-in default catalog, with no error shown.

#### Scenario: audiobook.catalog.refresh
- **WHEN** the owner publishes a new catalog and the reader opens the app or the voice sheet
- **THEN** the new catalog is used from then on, and a catalog arriving during playback changes the voices from the next sentence

#### Scenario: audiobook.catalog.builtin
- **WHEN** there is no catalog on R2, the request fails or the file is not valid
- **THEN** the stored copy is used, or the built-in default catalog when there is none, and no error is shown

#### Scenario: audiobook.catalog.drop
- **WHEN** a voice has an unknown preset, a bad gender or age, or no role, or a genre points at a missing voice
- **THEN** only that item is dropped and the rest of the catalog is used

#### Scenario: audiobook.catalog.removed
- **WHEN** a reader had chosen a voice that the published catalog no longer lists
- **THEN** the book uses the genre default narrator and nothing is rewritten

### Requirement: Narration uses the narrator of the book's genre, changeable per book
All text that is not dialogue SHALL be read by the narrator the catalog maps to the first mapped genre of the book, or the catalog's default narrator. The reader SHALL be able to preview and change the narrator, the choice SHALL be saved on this device for that book only, and "Về mặc định" SHALL restore the defaults. The choice SHALL work offline and SHALL travel with a backup.

#### Scenario: audiobook.narrator.genre
- **WHEN** a book with no saved choice is read and its first mapped genre has a narrator in the catalog
- **THEN** that narrator reads it, and the picker shows "Mặc định theo thể loại"

#### Scenario: audiobook.narrator.default
- **WHEN** none of the book's genres is mapped
- **THEN** the catalog's default narrator reads it

#### Scenario: audiobook.narrator.choice
- **WHEN** the reader picks another narrator while the book is read
- **THEN** it is heard from the next sentence, saved for that book only, and other books keep their own narrator

#### Scenario: audiobook.narrator.reset
- **WHEN** the reader taps "Về mặc định"
- **THEN** the narrator choice is removed, the characters the reader had chosen get a fresh automatic voice, and "Đã đặt lại giọng mặc định" shows

#### Scenario: audiobook.book.offline
- **WHEN** the reader changes the voice of a book while offline
- **THEN** the choice is saved on the device and used at once

#### Scenario: audiobook.book.resync
- **WHEN** a backup holding per-book voice choices is restored
- **THEN** the choices come back and are used again

#### Scenario: audiobook.preview.play
- **WHEN** the reader taps "Nghe thử" on a voice
- **THEN** a sample sentence plays with that voice, only one preview plays at a time, the chapter pauses meanwhile, and a failure shows "Không nghe thử được. Thử lại sau."

#### Scenario: audiobook.voicesheet.layout.narrow
- **WHEN** the viewport is narrow
- **THEN** the voice sheet is a bottom sheet without horizontal overflow

#### Scenario: audiobook.voicesheet.layout.wide
- **WHEN** the viewport is wide
- **THEN** the voice sheet is a right panel

#### Scenario: audiobook.motion.m4
- **WHEN** a preview button is pressed
- **THEN** its icon changes between play and pause with a short fade, and with reduced motion the icon swaps without fading

### Requirement: Dialogue lines use a voice per character
A paragraph or span marked `data-character` whose name or alias is in the book's `voice_glossary.json` SHALL be read in that character's voice, chosen at random once per character from the matching dialogue voices and saved per book. Anything else SHALL be read by the narrator with no error. The reader SHALL be able to change any character's voice.

#### Scenario: audiobook.dialogue.voice
- **WHEN** a block or inline `data-character="X"` line is read and X is in the glossary
- **THEN** it is read in X's voice, also after a reload and in another chapter, and the narration around a span keeps the narrator voice

#### Scenario: audiobook.dialogue.distinct
- **WHEN** a book has several characters and the matching group still has unused voices
- **THEN** different characters get different voices

#### Scenario: audiobook.dialogue.fallback
- **WHEN** the text has no marks, the glossary is missing or malformed, the name is unknown, or no voice matches the gender and age
- **THEN** the line is read by the narrator and no error is shown

#### Scenario: audiobook.dialogue.match
- **WHEN** the marked name is an alias, or is written in a different Unicode form or with extra spaces
- **THEN** it resolves to the glossary character

#### Scenario: audiobook.dialogue.indexes
- **WHEN** the same chapter is read with and without marks
- **THEN** the sentence indexes are the same, so saved positions stay valid

#### Scenario: audiobook.dialogue.change
- **WHEN** the reader changes a character's voice
- **THEN** it is heard from the next sentence of that character, saved for that book, and kept by "Về mặc định" only if the reader did not choose it

#### Scenario: audiobook.dialogue.tiny-hidden
- **WHEN** the built-in voice is playing
- **THEN** the character rows are hidden and the sheet says the high-quality voice is needed to choose character voices

#### Scenario: audiobook.dialogue.glossary-offline
- **WHEN** a glossary was fetched earlier and the device is offline, or the server answers 404
- **THEN** the stored copy is used, or no glossary, with no error

#### Scenario: audiobook.dialogue.layout.narrow
- **WHEN** the viewport is narrow
- **THEN** each character row has the voice list and the preview below the name without overflow

#### Scenario: audiobook.dialogue.layout.wide
- **WHEN** the viewport is wide
- **THEN** each character row has the voice list and the preview on one line

#### Scenario: audiobook.motion.m3
- **WHEN** a sentence with a speaker starts playing
- **THEN** the speaker line appears with a short fade and slide, a new line replaces the text, and with reduced motion only the opacity changes
