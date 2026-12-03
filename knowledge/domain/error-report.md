---
type: Domain Concept
title: Error report (báo lỗi)
description: A reader's report of an error in one chapter of one book, posted to the owner's Google Form.
tags: [error-report, google-form]
status: stable
generated: { by: claude-opus-5-5, at: 2026-12-03T10:00:00+07:00 }
---

# Shape

Entry points: icon `report` in the book popup and the reader's top bar, only when the form is configured.

| field | rule |
|---|---|
| book (required) | title of a known book; ` — author` is added when two known books share a title |
| chapter (required) | table-of-contents label of the open or saved book, else `Chương n` (n = position, 1…catalog count), else typed text; or the extra choice `File hỏng` (exact value, always offered first, not a chapter). Default: `File hỏng` from the popup, current chapter from the reader |
| content (optional) | free text, ≤ 2000 characters |

A report lives only as an `errorReport.submit` outbox op until it is posted; there is no table and
no history. One report per 10 s per device, plus a honeypot. Config: `VITE_REPORT_*`.
Delivery: [0011](/decisions/0011-error-report-google-form.md). Compare [Story request](/domain/story-request.md).

The catalog holds a chapter count, never titles ([R2 source](/domain/r2-source.md)).

Code: `src/reports/` (repo, options), `src/reader/epub-toc.ts`, `src/ui/report/`, adapter in
`src/sync/form-adapter.ts`. Spec: /openspec/specs/error-report/spec.md.
