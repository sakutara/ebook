## ADDED Requirements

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
