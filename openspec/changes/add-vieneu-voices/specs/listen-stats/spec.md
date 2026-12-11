## MODIFIED Requirements

### Requirement: A listen session counts after 30 s of played audio
The app SHALL count only audio-playing time. A session SHALL produce a record only at 30 000 ms played or more, with `minutes = min(600, ceil(playedMs / 60 000))`, the book slug, the local day, and music / jingle true if on at any played moment. The record's engine (`tinyvoca`, `system` or `vieneu`) is that of the first played moment, and a change of playing engine SHALL close the session and open a new one. A non-slug book id SHALL produce no record.

#### Scenario: listen-stats.session.record
- **WHEN** audio plays for 5 min 10 s with the tinyvoca voice, music on, jingle off, then the session ends
- **THEN** one record is returned with minutes 6, engine `tinyvoca`, music true, jingle false and the local day of the start

#### Scenario: listen-stats.session.short
- **WHEN** less than 30 s of audio played in total, even across long pauses
- **THEN** ending the session returns no record

#### Scenario: listen-stats.session.cap
- **WHEN** a session has played more than 600 minutes
- **THEN** its record has minutes 600

#### Scenario: listen-stats.session.music-any
- **WHEN** music is off at the first played moment and on at a later played moment
- **THEN** the record has music true

#### Scenario: listen-stats.session.engine-first
- **WHEN** the playing engine changes from `tinyvoca` to `vieneu` after 3 minutes
- **THEN** the first record keeps engine `tinyvoca` and its own minutes, and the next played audio opens a new session with engine `vieneu`

#### Scenario: listen-stats.session.engine-vieneu
- **WHEN** audio plays for 2 minutes with the high-quality voice
- **THEN** one record is returned with engine `vieneu`

#### Scenario: listen-stats.session.non-slug
- **WHEN** the book id is not a catalog slug
- **THEN** no record is produced

## ADDED Requirements

### Requirement: The deployer lists the high-quality engine in the engine split
The deployer SHALL count and label the engine `vieneu` as "VieNeu" in the listen summary and the "Nghe" section, next to the existing engines.

#### Scenario: listen-stats.summary.vieneu
- **WHEN** rows include engine `vieneu`
- **THEN** the engine split counts its sessions and the tab shows the label "VieNeu"
