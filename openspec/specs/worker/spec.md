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
