## ADDED Requirements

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
