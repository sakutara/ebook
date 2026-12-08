# listen-stats Specification

## Purpose

The app counts anonymous audiobook listen sessions on the device (≥ 30 s played audio), queues them offline-first in Dexie `listenQueue` and sends them to the Worker `POST /listens`; the owner sees per-day aggregates in the deployer Thống kê tab. Readers see nothing (knowledge/domain/listen-stats.md, decision 0012).

## Requirements

### Requirement: A listen session counts after 30 s of played audio
The app SHALL count only audio-playing time (not loading, pause or error). A session SHALL produce a record only at 30 000 ms played or more (`MIN_PLAYED_MS`), with `minutes = min(600, ceil(playedMs / 60 000))`, the book slug, the device-local day and engine of the first played moment, and music / jingle true if on at any played moment. A non-slug book id SHALL produce no record.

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
- **WHEN** the voice changes engine after the first played moment
- **THEN** the record keeps the engine of the first played moment

#### Scenario: listen-stats.session.non-slug
- **WHEN** the book id is not a catalog slug
- **THEN** no record is produced

### Requirement: Pauses and endings delimit sessions
A pause of at most `MAX_PAUSE_MS` (10 min) SHALL continue the same session. A longer pause SHALL close it at the pause moment and the next play SHALL open a new session. Stop, end of book, leaving or closing the book, and page hide SHALL end the session.

#### Scenario: listen-stats.session.pause-resume
- **WHEN** playback pauses for 10 min or less and resumes
- **THEN** the same session continues and played time accumulates

#### Scenario: listen-stats.session.pause-long
- **WHEN** playback pauses for more than 10 min (detected by `tick` or by the next play)
- **THEN** the session closes with a record (if it counted) and the next play starts a new session

#### Scenario: listen-stats.recorder.triggers
- **WHEN** the player reports idle, the hook calls `end`, the hook unmounts, or the 10 min pause timer fires
- **THEN** the session ends or closes and its record goes to the queue

### Requirement: Records are queued offline-first and sent anonymously
Records SHALL be kept in Dexie table `listenQueue`, apart from the sync outbox, with no UI and no `syncStatus` writes. `flush` SHALL be single-flight, never throw, and send oldest first, at most 50 per `text/plain` POST, on start, `online` and page visible. Success or 400/413 deletes rows; other failures keep them with backoff 1 to 30 min. Stale rows (older than `LISTEN_DAY_PAST` = 2 days) are dropped; at most 500 rows are kept.

#### Scenario: listen-stats.queue.offline-keep
- **WHEN** records are added while offline or the network fails
- **THEN** they stay in `listenQueue` and nothing is shown or written to `syncStatus`

#### Scenario: listen-stats.queue.flush-ok
- **WHEN** flush runs online and the server answers 200
- **THEN** the sent rows are deleted, oldest first, at most 50 per request, with a `text/plain` content type

#### Scenario: listen-stats.queue.bad-request
- **WHEN** the server answers 400 or 413
- **THEN** the sent rows are deleted

#### Scenario: listen-stats.queue.server-error
- **WHEN** the server answers 404, 503 or the request throws
- **THEN** rows are kept and the next attempt waits 1 min, then doubles up to 30 min; a success resets the wait

#### Scenario: listen-stats.queue.drop-old
- **WHEN** a row's day is older than device-today minus 2 days
- **THEN** it is deleted before sending and never sent

#### Scenario: listen-stats.queue.cap
- **WHEN** a 501st row is added
- **THEN** the oldest row is dropped

#### Scenario: listen-stats.queue.single-flight
- **WHEN** flush is called while another flush is running
- **THEN** no second request is started

#### Scenario: listen-stats.queue.beacon
- **WHEN** the page hides with a counted session and `sendBeacon` accepts it
- **THEN** the record is not added to the queue

#### Scenario: listen-stats.queue.beacon-fallback
- **WHEN** `sendBeacon` is missing or returns false
- **THEN** the record is added to `listenQueue`

#### Scenario: listen-stats.queue.no-r2
- **WHEN** no R2 base URL is configured
- **THEN** no queue exists and the recorder does nothing

#### Scenario: listen-stats.queue.no-identity
- **WHEN** a batch is sent
- **THEN** each item has only book, day, engine, minutes, music, jingle

### Requirement: The reader shows nothing about listen stats
The reader app SHALL show no listen number, pending count or error about listen stats, and listening, reading and downloads SHALL be unaffected by any stats failure.

#### Scenario: listen-stats.reader.silent
- **WHEN** a session is recorded while the stats endpoint is down
- **THEN** the sync badge and every reader screen are unchanged and playback continues

### Requirement: The deployer summarises listen stats
The deployer SHALL provide `summarize(rows, titles)` returning totals (sessions, minutes, music and jingle ratios by sessions, engine split), a zero-filled per-day series over the range, and the top 10 books by minutes (ties by sessions desc, then slug) with catalog titles or null.

#### Scenario: listen-stats.summary.totals
- **WHEN** rows for two days and two engines are summarised
- **THEN** sessions and minutes are summed, ratios are by sessions and the engine split counts sessions

#### Scenario: listen-stats.summary.per-day
- **WHEN** a day in the range has no rows
- **THEN** the per-day series contains it with zeros

#### Scenario: listen-stats.summary.top
- **WHEN** more than 10 books have rows
- **THEN** only the top 10 by minutes are returned in the stated order, with title null when unknown

#### Scenario: listen-stats.summary.empty
- **WHEN** there are no rows
- **THEN** all totals and ratios are 0

#### Scenario: listen-stats.client.fetch
- **WHEN** `AdminClient.listenStats(from, to)` is called
- **THEN** it sends `GET /admin/listen-stats?from=&to=` with the Bearer token and returns the parsed body, mapping 401 to the existing `AdminError('auth')`

### Requirement: The deployer has a Thống kê tab
The deployer SHALL show a third tab "Thống kê" with sections "Tổng quan" and "Nghe" and a shared range (presets 7, 30, 90 days and Tuỳ chọn). The "Nghe" section SHALL show the four listen tiles, engine split, per-day table and top 10 table with the same texts and numbers as before, load the last 30 days on first open, handle states W1a to W1d, and be usable at 375 px and 1280 px.

#### Scenario: listen-stats.tab.render
- **WHEN** the "Nghe" section opens with a valid token and data
- **THEN** tiles, engine split, both captioned tables and Vietnamese number grouping are shown for the last 30 days

#### Scenario: listen-stats.tab.shared-range
- **WHEN** the owner picks "7 ngày" in Tổng quan and then switches to "Nghe"
- **THEN** the listen view loads the same last 7 days

#### Scenario: listen-stats.tab.not-connected
- **WHEN** the Worker is not connected
- **THEN** "Kết nối Worker để xem thống kê" is shown and no request is made

#### Scenario: listen-stats.tab.loading
- **WHEN** a request is in flight
- **THEN** tiles show "…", the submit button is disabled and the panel has `aria-busy`

#### Scenario: listen-stats.tab.empty
- **WHEN** the range has no rows
- **THEN** "Chưa có phiên nghe nào trong khoảng này" is shown, tiles are 0 and tables are hidden

#### Scenario: listen-stats.tab.error
- **WHEN** the request fails with 401, 503, 400 or a network error
- **THEN** the auth message, "Thống kê chưa sẵn sàng (D1)", "Khoảng ngày không hợp lệ (tối đa 366 ngày)" or "Không kết nối được Worker" is shown respectively

#### Scenario: listen-stats.tab.layout
- **WHEN** the tab is shown at 375 px and at 1280 px
- **THEN** there is no horizontal page scroll, tiles are 2x2 then 4 in a row, and controls are at least 44 px high

#### Scenario: listen-stats.motion.m1
- **WHEN** a tab, section or preset button is pressed
- **THEN** only its colour changes, using `transition-colors` with `--dur-fast` and `--ease-out`
- **AND** with reduced motion the colour change is the same

### Requirement: Listen stats stay out of the reader's sync badge
Dexie v7 SHALL add `listenQueue: '++seq, day'` without changing existing tables or data.

#### Scenario: listen-stats.db.v7
- **WHEN** a v6 database is opened
- **THEN** existing data is intact and `listenQueue` exists
