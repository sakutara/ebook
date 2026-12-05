# Record anonymous listen sessions (internal stats only)

> BR substitute: no PO BR. The owner approved the scope directly on 2026-12-05 ("Dùng nội bộ
> trước. Các đề xuất khác OK.") — recorded in `.orchestra/state.md` § add-listen-stats. Written
> by the SA from that agreed scope.

## Why
The audiobook (TTS) feature shipped on 2026-12-03 with no signal of whether anyone uses it,
which engine they pick, how long they listen, or whether background music / the chapter jingle
are turned on. The owner wants that signal for internal decisions, without accounts and
without identifying readers. Decision 0009 allows one server store (the read counter) and says
any further server-side store needs its own decision → [0012](/knowledge/decisions/0012-anonymous-listen-stats-d1.md).

## What Changes
- **Session** (on the device): a listen session starts when audio starts playing in the reader
  and counts only after **≥ 30 s of audio actually played** (playback time, not wall clock;
  loading, paused and error time do not count). It ends on stop, end of book, closing/leaving
  the book, page hide (app closed or put away), or a pause longer than **10 min**; playing
  again after such a pause starts a new session.
- **Record**: one per counted session — book (slug), day (device-local date of the session
  start), engine (`tinyvoca` | `system`), minutes played (rounded up, max 600), music on/off,
  jingle on/off. Nothing else: no user/device id, no IP, no user agent, no position, no voice.
- **Offline-first**: records wait on the device and are sent when online; on page hide the
  just-ended session is sent with a beacon.
- **Server**: the book Worker accepts batches at `POST /listens` and adds them to a per-day
  aggregate table in the existing D1 database (`tu-truyen-counts`, binding `COUNTS`).
- **Admin**: `GET /admin/listen-stats?from=&to=` behind the existing admin token, and a
  **Thống kê** tab in the deployer with a summary: sessions per day, minutes, music-on ratio,
  top books.
- **Deploy order**: Worker + D1 migration `0002` before the app release.

## Out of scope
- Any listen number shown to readers in the app (library, cards, reader, popup).
- Per-user / per-device history, unique listeners, retention cohorts, chapters or positions.
- Anti-fraud and rate limits beyond input validation and a body size cap.
- Back-filling sessions from before the release; deleting old aggregate rows.
- Reading (non-audio) time.

## Acceptance criteria
1. AC1 — Playing a book aloud for ≥ 30 s of audio then pressing stop creates exactly one
   record with that book's slug, today's local date, the engine in use, minutes = ⌈played/60 s⌉,
   and music / jingle on/off as set.
2. AC2 — Playing < 30 s of audio (in total within the session) creates no record, even if the
   session lasted longer in wall-clock time because of pauses or loading.
3. AC3 — Pausing ≤ 10 min and resuming continues the same session; pausing > 10 min ends it,
   and resuming starts a new one (two records if both reach 30 s).
4. AC4 — Closing the book, the end of the book, or hiding/closing the app ends the session;
   a session ≥ 30 s is not lost on page hide while online (beacon) or offline (kept on device).
5. AC5 — Offline, records are kept on the device and sent automatically once the device is
   back online (app start, `online`, or the app becoming visible); a successful send removes them.
6. AC6 — Minutes never exceed 600 for one session.
7. AC7 — Requests carry no user/device id; the Worker stores and logs no IP or user agent;
   the D1 table holds only per-day aggregates (day, book, engine, music, jingle → sessions, minutes).
8. AC8 — `POST /listens` needs no CORS preflight (`text/plain`), accepts ≤ 50 records,
   rejects records with a bad slug, a day outside ±2 days of the server date, an unknown
   engine or minutes outside 1–600, and rejects bodies over the size cap.
9. AC9 — When `COUNTS` is unbound or D1 fails, `POST /listens` answers 503 and the app keeps
   its records for a later retry; listening, reading and downloads are never affected.
10. AC10 — No listen number, pending count or error about listen stats appears anywhere in the
    reader app (the sync badge is unchanged by it).
11. AC11 — The deployer's **Thống kê** tab, with a valid admin token, shows for a chosen date
    range: sessions and minutes per day, total sessions and minutes, music-on ratio, jingle-on
    ratio, engine split, and the top 10 books by minutes (titles from the catalog); a wrong
    token shows the existing auth error.
12. AC12 — The Thống kê tab is usable at 375 px and 1280 px wide.
