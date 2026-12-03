# audiobook Specification

## Purpose

On-device read-aloud of the open book (built-in TinyVoca-Vi voice downloaded on request, device voices as fallback), with music and chapter sounds kept on this device. Decision: knowledge/decisions/0010-on-device-tts.md.

## Requirements

### Requirement: Read aloud from the page
The reader SHALL read the open book aloud in order from the visible page, across sections, with pause, sentence skip and chapter skip.

#### Scenario: audiobook.play.order
- **WHEN** listening starts on a page
- **THEN** sentences are spoken in book order, sections without text are skipped, and reading stops at the end

#### Scenario: audiobook.play.offline
- **WHEN** the voice has been downloaded and the device is offline
- **THEN** a saved book is read aloud

#### Scenario: audiobook.play.failure
- **WHEN** one sentence cannot be rendered
- **THEN** it is skipped, and three failures in a row are reported

### Requirement: Page follows the voice
The sentence being read SHALL be highlighted and its page shown until the reader moves away.

#### Scenario: audiobook.follow.page
- **WHEN** the reader turns a page or picks a chapter while listening
- **THEN** the page stays there, and buttons go back to the voice or restart it from this page

### Requirement: Voices are managed on the device
Voices SHALL run on the device; their files SHALL be downloaded only on request and be removable.

#### Scenario: audiobook.manage.panel
- **WHEN** the voice files are missing
- **THEN** the panel states the size and downloads only after the reader confirms, warning on mobile data or data-saver

#### Scenario: audiobook.voice.change
- **WHEN** voice, speed, pitch or style changes while listening
- **THEN** the current sentence is read again with the new settings

#### Scenario: audiobook.manage.layout.narrow
- **WHEN** the viewport is narrow
- **THEN** the panel is a bottom sheet without horizontal overflow

#### Scenario: audiobook.manage.layout.wide
- **WHEN** the viewport is wide
- **THEN** the panel is a floating card

### Requirement: Expressive reading
Lines SHALL be shaded by kind (heading, dialogue, question, exclamation, trailing off), and dialogue MAY use its own voice.

#### Scenario: audiobook.style.prosody
- **WHEN** the style switch is on
- **THEN** speed, pitch and pauses differ by kind of line

### Requirement: Music and chapter sounds
Background music SHALL loop under the voice, and between chapters the voice SHALL wait while the chapter sound plays alone.

#### Scenario: audiobook.jingle.between
- **WHEN** reading reaches a new chapter
- **THEN** music fades out, the chapter sound plays, music returns and reading goes on

#### Scenario: audiobook.library.offline
- **WHEN** the reader adds an audio file
- **THEN** it is stored on this device only, outside the outbox and backups

#### Scenario: audiobook.library.delete
- **WHEN** the chosen track is deleted
- **THEN** the choice falls back to none
