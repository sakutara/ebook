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
