# catalog Specification

## Purpose

How the device keeps catalog-related data from the Worker: the stored per-book read counts, their refresh after a catalog sync, the local +1 after a download, and which downloads are marked to be counted. Older catalog behaviour is still in unarchived changes (see knowledge/domain/r2-source.md).

## Requirements

### Requirement: Read counts are kept on the device
The app SHALL fetch `/counts.json` after each successful catalog sync and store it in the `settings` row `readCounts` (no Dexie version change). A fetch failure SHALL be silent, keep the last value and not change the catalog sync status. Right after a completed counted download the device SHALL keep a local +1 for that book that a lower server value does not undo for 10 minutes. Counts are not exported and not queued in the outbox.

#### Scenario: catalog.read-counts.fetch
- **WHEN** a catalog sync succeeds and `/counts.json` answers `200`
- **THEN** `readCounts.counts` holds the server numbers and `fetchedAt` is set

#### Scenario: catalog.read-counts.offline
- **WHEN** the device is offline and `readCounts` was stored earlier
- **THEN** no request is made and the stored numbers are used

#### Scenario: catalog.read-counts.resync
- **WHEN** the device comes back online and a sync completes
- **THEN** the stored counts are replaced by the new server numbers

#### Scenario: catalog.read-counts.never-fetched
- **WHEN** counts were never fetched
- **THEN** `shownCounts` is undefined

#### Scenario: catalog.read-counts.unavailable
- **WHEN** `/counts.json` answers `503` or invalid JSON
- **THEN** the stored value is unchanged, nothing is shown to the user and the catalog status is unchanged

#### Scenario: catalog.read-counts.bump
- **WHEN** a counted download completes and the server value is still the old one
- **THEN** the shown count is the old value + 1

#### Scenario: catalog.read-counts.bump-expiry
- **WHEN** a bump is older than 10 minutes or the server value caught up
- **THEN** the shown count is the server value

### Requirement: Only reader-started downloads are counted
The app SHALL send `r=1` and `cache: 'no-store'` only for downloads started by the reader (first **Đọc** or **Tải**), never for background refresh of cached books, catalog, cover or metadata loads. A cancelled or failed download SHALL NOT bump the local count.

#### Scenario: catalog.count.user-download
- **WHEN** the reader downloads an uncached book
- **THEN** the request carries `r=1` and the local count of that book rises by 1 after the blob is stored

#### Scenario: catalog.count.background-refresh
- **WHEN** `refreshStale` re-downloads a cached book
- **THEN** the request has no `r=1` and no bump is made

#### Scenario: catalog.count.cancel
- **WHEN** the reader taps **Huỷ tải**
- **THEN** no bump is made

#### Scenario: catalog.count.offline
- **WHEN** the device is offline and a download fails
- **THEN** no bump is made and reading cached books is unaffected

#### Scenario: catalog.count.resync
- **WHEN** the device is back online and the book is downloaded again
- **THEN** it is counted as a new download
