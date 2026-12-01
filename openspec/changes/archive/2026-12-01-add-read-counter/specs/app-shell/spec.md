## ADDED Requirements

### Requirement: robots.txt allows all crawlers
The site SHALL serve `/robots.txt` from `public/robots.txt` allowing all crawlers.

#### Scenario: app-shell.robots
- **WHEN** `/robots.txt` is requested
- **THEN** it answers `200` with `User-agent: *` and `Allow: /`
