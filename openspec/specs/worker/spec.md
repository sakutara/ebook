# worker Specification

## Purpose

The Cloudflare Worker `tu-truyen` in `worker/` that serves the R2 bucket. Holds the read counter: counting completed `r=1` EPUB downloads in D1 and serving `/counts.json` (decision 0009). Older Worker routes are still in unarchived changes (see knowledge/domain/r2-source.md).

## Requirements

### Requirement: Worker counts completed EPUB downloads
The Worker SHALL add 1 to a book's counter in D1 (binding `COUNTS`) when the `200` body stream of a `GET books/<slug>/<slug>.epub?r=1` finishes. HEAD, Range (206), 304, errors, catalog, metadata and cover requests, requests without `r=1`, and streams cancelled or failed before the end SHALL NOT count. An edge-cache hit with `r=1` SHALL count. A D1 failure or an unbound `COUNTS` SHALL NOT change the download response.

#### Scenario: worker.count.download
- **WHEN** a client reads a full `GET /books/a/a.epub?r=1` response to the end
- **THEN** the counter of `a` is raised by 1

#### Scenario: worker.count.cancel
- **WHEN** the client cancels the body before the end
- **THEN** no counter changes

#### Scenario: worker.count.edge-hit
- **WHEN** the same request is answered from the edge cache and read to the end
- **THEN** the counter is raised by 1

#### Scenario: worker.count.no-flag
- **WHEN** `GET /books/a/a.epub` is read to the end without `r=1`
- **THEN** no counter changes

#### Scenario: worker.count.range
- **WHEN** a Range request with `r=1` is answered `206`
- **THEN** no counter changes

#### Scenario: worker.count.head
- **WHEN** `HEAD /books/a/a.epub?r=1` is sent
- **THEN** no counter changes

#### Scenario: worker.count.not-modified
- **WHEN** a conditional request with `r=1` is answered `304`
- **THEN** no counter changes

#### Scenario: worker.count.not-found
- **WHEN** `GET /books/missing/missing.epub?r=1` answers `404`
- **THEN** no counter changes

#### Scenario: worker.count.cover
- **WHEN** a cover, `catalog.json` or metadata object is fetched with `r=1`
- **THEN** no counter changes

#### Scenario: worker.count.d1-error
- **WHEN** D1 rejects the increment
- **THEN** the download still answers `200` with the full body

#### Scenario: worker.count.unbound
- **WHEN** `COUNTS` is not bound and an EPUB is downloaded with `r=1`
- **THEN** the download answers `200` unchanged

### Requirement: Worker serves all counts in one cacheable request
`GET /counts.json` SHALL answer `200 {"schema":1,"counts":{"<slug>":n}}` with only `n > 0`, `Content-Type: application/json; charset=utf-8`, `Cache-Control: public, max-age=300`, CORS `*`, edge-cached. `COUNTS` unbound or throwing SHALL answer `503` with `Cache-Control: no-store` and CORS `*`.

#### Scenario: worker.counts.json
- **WHEN** `GET /counts.json` is requested and D1 holds counts for two books and a zero row
- **THEN** the body lists the two books only and carries the headers above

#### Scenario: worker.counts.cached
- **WHEN** `/counts.json` is requested twice
- **THEN** D1 is read once

#### Scenario: worker.counts.unbound
- **WHEN** `COUNTS` is unbound
- **THEN** the answer is `503` with `no-store`

### Requirement: Worker ingests listen sessions
The Worker SHALL accept `POST /listens` (before the public-key check) with a `text/plain` JSON body `{ v: 1, sessions }` of 1 to 50 items, and add valid items to D1 table `listen_stats` (migration `0002_listen_stats.sql`) keyed `(day, book_id, engine, music, jingle)` by one awaited `batch` of upserts. Day limits are constants `LISTEN_DAY_PAST` and `LISTEN_DAY_FUTURE` (2, 2). It SHALL store and log no IP, user agent or identifier.

#### Scenario: worker.listens.ok
- **WHEN** a valid batch of 2 items with the same key is posted
- **THEN** the answer is 200 `{ accepted: 2, rejected: 0 }` and one row holds summed sessions and minutes, adding to any existing row

#### Scenario: worker.listens.partial
- **WHEN** a batch has one valid and one invalid item
- **THEN** the answer is 200 `{ accepted: 1, rejected: 1 }` and only the valid item is stored

#### Scenario: worker.listens.day-window
- **WHEN** an item's day is 3 days before or 3 days after the UTC date
- **THEN** it is rejected, while 2 days before and 2 days after are accepted

#### Scenario: worker.listens.validation
- **WHEN** items have a bad slug, unknown engine, minutes 0, 601 or 1.5, or non-boolean flags
- **THEN** each is rejected

#### Scenario: worker.listens.bad-body
- **WHEN** the body is not JSON, has no `sessions`, or has 0 or 51 items
- **THEN** the answer is 400 and nothing is stored

#### Scenario: worker.listens.too-big
- **WHEN** the Content-Length or the read body exceeds 16 384 bytes
- **THEN** the answer is 413

#### Scenario: worker.listens.method
- **WHEN** the method is GET or PUT
- **THEN** the answer is 405; OPTIONS gives 204 with the allowed method and header

#### Scenario: worker.listens.unbound
- **WHEN** `COUNTS` is unbound
- **THEN** the answer is 503

#### Scenario: worker.listens.d1-fail
- **WHEN** the D1 batch throws
- **THEN** the answer is 503 after the write was attempted

#### Scenario: worker.listens.cors
- **WHEN** any answer is sent
- **THEN** it has `Access-Control-Allow-Origin: *`

#### Scenario: worker.listens.no-identity
- **WHEN** a batch is stored
- **THEN** the table row and the bound values contain only day, book, engine, flags, sessions and minutes

### Requirement: Admin reads listen stats
`GET /admin/listen-stats?from=&to=` SHALL be handled inside `handleAdmin` after Bearer authentication and before the `ADMIN_KEY` check, with the existing admin CORS. Defaults: `to` = UTC today, `from` = `to` minus 29 days. `from` after `to`, a span over 366 days or a bad date SHALL give 400; other methods 405; unbound `COUNTS` or a D1 error 503. A 200 body is `{ from, to, rows }` ordered by day then book.

#### Scenario: worker.admin.listen-stats.ok
- **WHEN** an authenticated GET with a range is made
- **THEN** the answer is 200 with the rows in range ordered by day, book

#### Scenario: worker.admin.listen-stats.defaults
- **WHEN** from and to are omitted
- **THEN** the range is the last 30 days ending at the UTC date

#### Scenario: worker.admin.listen-stats.bad-range
- **WHEN** from is after to, the span exceeds 366 days or a date is invalid
- **THEN** the answer is 400

#### Scenario: worker.admin.listen-stats.auth
- **WHEN** the Bearer token is missing or wrong
- **THEN** the answer is the existing 401

#### Scenario: worker.admin.listen-stats.method
- **WHEN** the method is POST
- **THEN** the answer is 405

#### Scenario: worker.admin.listen-stats.unbound
- **WHEN** `COUNTS` is unbound or D1 fails
- **THEN** the answer is 503

#### Scenario: worker.admin.listen-stats.before-key
- **WHEN** the path is `/admin/listen-stats`
- **THEN** it is routed to the stats handler and not rejected as a bad `ADMIN_KEY`

### Requirement: Worker ingests site counts
The Worker SHALL accept `POST /tally` (before the public-key check) with a `text/plain` JSON body `{ v: 1, counts }` of 1 to 50 items `{ day, event, book, dim, n }` and add valid items to D1 `site_stats` (migration `0003_site_stats.sql`, `WITHOUT ROWID`, key `(day, event, book_id, dim)`) by one awaited `batch` of upserts adding `n`. Item rules are in design.md. It SHALL store and log no IP, user agent or identifier.

#### Scenario: worker.tally.ok
- **WHEN** two items with the same key and `n` 2 and 3 are posted
- **THEN** the answer is 200 `{ accepted: 2, rejected: 0 }` and the row's `n` grows by 5

#### Scenario: worker.tally.validation
- **WHEN** items have an unknown event, a `pv` with a book, a `dl.fail` with reason `foo`, `n` 0, 1001 or 1.5, a bad slug, or a `user.week` cohort after the day's week
- **THEN** each is rejected and valid items in the same batch are stored

#### Scenario: worker.tally.day-window
- **WHEN** an item's day is 3 days before or 3 days after the Vietnam date
- **THEN** it is rejected, while 2 days before and 2 days after are accepted

#### Scenario: worker.tally.limits
- **WHEN** the body is not JSON, has 0 or 51 items, is over 16 KiB, or uses GET
- **THEN** the answer is 400, 400, 413 or 405 respectively

#### Scenario: worker.tally.cors
- **WHEN** any answer is sent, or an OPTIONS request arrives
- **THEN** it carries `Access-Control-Allow-Origin: *`, and OPTIONS answers 204

#### Scenario: worker.tally.no-ident
- **WHEN** a batch is stored
- **THEN** rows hold only day, event, book_id, dim, n and updated_at, and nothing is logged

#### Scenario: worker.tally.unbound
- **WHEN** `COUNTS` is unbound or the batch throws
- **THEN** the answer is 503 and nothing is stored

### Requirement: Admin reads site stats
The Worker SHALL serve `GET /admin/site-stats?from=&to=` behind the admin token and origin list, returning `from`, `to`, `retainedFrom`, `firstDay`, `prev`, `days`, `books` and `cohorts` as defined in design.md, with defaults to = Vietnam today and from = to − 29, retention clamp to Vietnam today − 365, span ≤ 366 days, and 503 when `COUNTS` is unbound or D1 fails.

#### Scenario: worker.admin.site-stats.auth
- **WHEN** the request has no or a wrong token
- **THEN** the answer is 401 as for other admin routes

#### Scenario: worker.admin.site-stats.defaults
- **WHEN** no range is given
- **THEN** `to` is the Vietnam date and `from` is 29 days before it

#### Scenario: worker.admin.site-stats.clamp
- **WHEN** `from` is 400 days ago and `to` is today
- **THEN** `from` is returned as `retainedFrom` and `prev` is null

#### Scenario: worker.admin.site-stats.body
- **WHEN** a 30-day range with data is asked
- **THEN** `days` covers the previous 30 days, the range and at least the Vietnam month of `to` (from `retainedFrom` at most), summed over books, `books` covers only the range without site-wide rows, and `cohorts` holds only `user.week` sums by day and cohort

#### Scenario: worker.admin.site-stats.unbound
- **WHEN** `COUNTS` is unbound
- **THEN** the answer is 503

#### Scenario: worker.admin.site-stats.bad-range
- **WHEN** `from` > `to` or the span is 367 days
- **THEN** the answer is 400

### Requirement: Site stats are kept one year
A daily Cron Trigger (`10 20 * * *` UTC) SHALL delete `site_stats` rows with `day` before Vietnam today − 365; with `COUNTS` unbound it SHALL do nothing. `read_counts` and `listen_stats` SHALL NOT be pruned.

#### Scenario: worker.prune.cutoff
- **WHEN** the scheduled handler runs with rows 366 and 365 days old
- **THEN** the 366-day-old row is deleted and the 365-day-old row stays

#### Scenario: worker.prune.unbound
- **WHEN** the scheduled handler runs without `COUNTS`
- **THEN** it finishes without error

### Requirement: Worker accepts phase-2 site events
`POST /tally` SHALL also accept `pv.hour` (dim `00`–`23`), `pv.offline`, `search`, `request`, `report` (book and dim empty), `view` (slug, dim empty), `user.mode` (dim `standalone`|`browser`), `user.ver` (dim version `^\d{1,3}\.\d{1,3}\.\d{1,3}$`) and `search.zero` (dim empty or equal to `guardTerm(dim)`), at most 5 `search.zero` items with a non-empty dim per request. P1 limits stay.

#### Scenario: worker.tally.p2-accept
- **WHEN** one valid item of each new event is posted
- **THEN** all are accepted and stored in `site_stats`

#### Scenario: worker.tally.p2-reject
- **WHEN** items have hour `24`, mode `tablet`, version `1.0`, a `view` without slug, or a `search.zero` dim `0912345678`
- **THEN** each is rejected

#### Scenario: worker.tally.p2-guard-mismatch
- **WHEN** a `search.zero` dim is `Tiên Nghịch` (not normalised)
- **THEN** it is rejected because `guardTerm` returns `tiên nghịch`

#### Scenario: worker.tally.p2-term-cap
- **WHEN** a request carries 7 `search.zero` items with non-empty dims
- **THEN** 5 are accepted and 2 rejected

### Requirement: Admin site stats include phase-2 aggregates
`GET /admin/site-stats` SHALL add `hours` (Σ `pv.hour` by weekday and hour over the range), `terms` (Σ `search.zero` by non-empty dim over the range, top 100 by count then term) and `listens` (Σ `listen_stats.sessions` by book over the range); `days` SHALL exclude `pv.hour` and sum `search.zero` under dim `''`.

#### Scenario: worker.admin.site-stats.p2-hours
- **WHEN** `pv.hour` rows exist on a Monday at hours 20 and 21
- **THEN** `hours` holds `{ wd: 1, hour: "20" }` and `{ wd: 1, hour: "21" }` with their sums

#### Scenario: worker.admin.site-stats.p2-terms
- **WHEN** 120 distinct terms exist in the range
- **THEN** `terms` has 100 items ordered by count descending, then term

#### Scenario: worker.admin.site-stats.p2-days
- **WHEN** the range has `pv.hour` rows and `search.zero` rows with three terms
- **THEN** `days` has no `pv.hour` rows and one `search.zero` row per day with dim `''`

#### Scenario: worker.admin.site-stats.p2-listens
- **WHEN** `listen_stats` has sessions for a book in the range
- **THEN** `listens` returns that book's summed sessions
