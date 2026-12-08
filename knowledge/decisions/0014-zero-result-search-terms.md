---
type: Decision
title: 0014 Guarded zero-result search terms and phase-2 site dimensions
description: Amends 0013's "no free text" rule for one case — the normalised words of searches that found no book, after a privacy guard, kept 1 year — and allows the low-cardinality dimensions hour, install mode and app version in site_stats.
tags: [stats, analytics, privacy, search, d1]
status: draft
generated: { by: claude-opus-5-5, at: 2026-12-08T18:00:00+07:00 }
---

# Context

[0013](/decisions/0013-anonymous-site-analytics-d1.md) stores only aggregate counts and says no
URL or free text is stored, and that storing search words needs a new or amended decision. The
owner (OQ7, 2026-12-08) wants the words of searches that found nothing, to learn which books
readers look for; and phase 2 adds hour, install mode and app version
(`openspec/changes/add-site-analytics-p2/`). Search words are typed by readers and may contain
personal data (emails, phone numbers, names).

| option | fit |
|---|---|
| **A. Store guarded terms in `site_stats.dim` of `search.zero`, same prune** | no new table; guard on device and Worker; 1-year retention like everything else |
| B. Counts only, no words | safest, but misses the owner's goal |
| C. Hash the terms | the owner cannot read a hash; rejected |
| D. Send terms to the owner's Google Form (like requests) | a second free-text channel outside D1, no aggregation, kept forever in the Sheet; rejected |

# Decision (proposed: A — owner to verify)

- `search.zero` may carry `dim = guardTerm(raw)`: NFC, lower-case, non-letter/digit characters to
  spaces, collapsed; dropped to `''` when it has `@`, `://`, `www.`, a domain-like token, **3 or
  more digits**, more than 6 words, a word over 20 characters, or < 2 / > 40 characters. The
  Worker re-runs the guard and rejects any dim that is not already guarded; ≤ 5 terms per request.
- Only zero-result searches carry words; successful searches are counts only.
- Terms are pruned with all `site_stats` rows after 365 days; never shown to readers; the
  dashboard hides terms seen once unless the owner asks.
- Low-cardinality dims are allowed without further decision: Vietnam hour (`pv.hour`), install
  mode `standalone|browser` and app version `x.y.z` (`user.mode`, `user.ver`, once per active
  device-day). Still no id, IP, UA, URL or other free text.

# Consequences

- Names or other personal words without digits/emails can still be stored (the guard cannot
  detect them); accepted by the owner when verifying, or option B is taken.
- Spam terms can be posted by scripts; mitigated by the per-request cap, the ≥ 2 default view and
  a rate-limit rule on `/tally`.
- Any further free text (e.g. successful search words, report text) needs another decision.
