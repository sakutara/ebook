# app-shell Specification

## Purpose

The static shell published at https://ebook.fiddle.vn/ from `docs/` on `main`: files served beside the app such as `robots.txt`. Only requirements archived since add-read-counter live here; older app-shell behaviour is still in unarchived changes (see knowledge/ui/app-shell.md).

## Requirements

### Requirement: robots.txt allows all crawlers
The site SHALL serve `/robots.txt` from `public/robots.txt` allowing all crawlers.

#### Scenario: app-shell.robots
- **WHEN** `/robots.txt` is requested
- **THEN** it answers `200` with `User-agent: *` and `Allow: /`
