---
type: Decision
title: 0011 Error reports use a second write-only Google Form
description: Extends 0007 to error reports; outbox-only storage and no book downloads for chapter names.
tags: [backend, sync, error-report]
status: stable
generated: { by: claude-opus-5-5, at: 2026-12-03T10:00:00+07:00 }
verified:
  - { by: human:owner, at: 2026-12-03T12:00:00+07:00 }
---

# Context

The owner asked (2026-12-03) for error reports in an existing Google Form. [0007](/decisions/0007-google-form-write-only-sink.md)
allows only story requests.

# Decision

- 0007's rules (write-only, `no-cors`, outbox, opaque result) also cover [Error reports](/domain/error-report.md),
  with a separate form configured by `VITE_REPORT_*` (public values).
- A report is stored only as its outbox op: no Dexie table, no history, no dedup.
- Chapter names come from data already on the device; books are never downloaded for them.

# Consequences

- A form that is closed or changed still looks like a successful send.
- Books that are not saved offer chapter positions ("Chương n"), not names (owner-approved).
