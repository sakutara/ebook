## ADDED Requirements

### Requirement: The deployer has a Giọng đọc tab to curate voices
The deployer SHALL show a tab "Giọng đọc" after "Thống kê" where the owner hears a sample of every voice preset, sets its gender, age and role, maps a narrator to each genre, and publishes `tts/voice-catalog.json` to R2 with `If-Match` on the loaded ETag. Publishing SHALL be disabled while the catalog check reports problems.

#### Scenario: deployer.voices.tab
- **WHEN** the owner opens "Giọng đọc" with a valid token
- **THEN** every preset is a row with gender, age and role, the genre table is shown, and the first sample use asks once before downloading the model

#### Scenario: deployer.voices.tag
- **WHEN** the owner sets Mai Anh to nữ, già and both roles and maps Kinh dị to Đức Trí
- **THEN** the draft holds those values and the genre list offers only voices with the narrator role

#### Scenario: deployer.voices.problems
- **WHEN** a voice has no role or a mapped narrator loses its narrator role
- **THEN** the problem is listed with a link to the row and publishing is disabled

#### Scenario: deployer.voices.publish
- **WHEN** the owner publishes a valid draft
- **THEN** the catalog is sent by PUT with `If-Match`, "Đã xuất bản" shows with the time, and an error offers a retry

#### Scenario: deployer.voices.conflict
- **WHEN** the PUT answers 412
- **THEN** "Có bản mới hơn trên R2" shows with a reload button and nothing is overwritten

#### Scenario: deployer.voices.default
- **WHEN** R2 has no catalog
- **THEN** the draft starts from the built-in default with the note that it is in use

#### Scenario: deployer.voices.not-connected
- **WHEN** the Worker is not connected
- **THEN** the tab shows the same connect panel as the other admin tabs

#### Scenario: deployer.voices.layout.narrow
- **WHEN** the viewport is narrow
- **THEN** each voice is a card and the genre table stacks label above select without overflow

#### Scenario: deployer.voices.layout.wide
- **WHEN** the viewport is wide
- **THEN** voices are table rows with the samples, gender, age and role on one line

#### Scenario: deployer.motion.m4
- **WHEN** a sample button is pressed
- **THEN** its icon changes between play and pause with a short fade, and with reduced motion the icon swaps without fading
