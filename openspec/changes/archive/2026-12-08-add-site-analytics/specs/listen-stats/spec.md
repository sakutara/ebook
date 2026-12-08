## MODIFIED Requirements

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
