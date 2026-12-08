# Site analytics phase 2: hourly/weekday traffic, install share, search, requests/reports, CSV (internal only)

> Split from `add-site-analytics` (archived 2026-12-08 after phase 1 shipped, main@051fbe4) so that
> phase 1 could be archived. BR by the PO, owner-approved 2026-12-08 ("duyệt theo đề xuất") as the
> "Should" list. Business verdict carried over: **feasible-if** (needs an EA; not designed yet).
> Original BR, wireframes and SA feasibility: `openspec/changes/archive/2026-12-08-add-site-analytics/proposal.md`.

## Why
- Phase 1 gives the owner daily traffic, funnel, failures, users and retention. He also asked for
  "tất cả mọi thứ liên quan tới thống kê khác": when people read (hour/weekday), how many use the
  installed app, what they search for and do not find, and how many requests/reports arrive.
- **Constraint carried over** ([0013](../../../knowledge/decisions/0013-anonymous-site-analytics-d1.md)):
  aggregate counts only, no identifier, Vietnam day, 1-year retention, readers never see stats.

## What Changes (Should list of the original BR)
- Traffic by hour of day (Asia/Ho_Chi_Minh) and by day of week.
- Installed PWA vs. browser tab; online vs. offline at the moment of the event; app version.
- Search: number of searches and of zero-result searches (counts only), plus the words of
  zero-result searches with their counts.
- Story requests and error reports ("Báo lỗi") shown as daily counts.
- Combined top books table: views, opens, downloads, listens, failures.
- CSV export of the chosen range.

## Out of scope
- Everything out of scope in phase 1 (per-person data, IP/UA, cookies, other trackers,
  demographics, > 1 year, live view); reading time, alerts, linking reports to stats (P3).
- Words of searches that found results.

## Acceptance criteria (IDs kept from the original BR)
1. AC13 — The owner sees hour-of-day / weekday traffic, installed-app share, and zero-result
   search count; can download the range as CSV.
2. AC21 — The owner sees zero-result search words with counts, and daily counts of story
   requests and error reports.

## Wireframes
S1 of the original BR: the `[Ngày|Giờ]` switch above the traffic chart and the `[CSV]` button on
the day table (hidden in phase 1). Panels for weekday, install share, search and
requests/reports are to be drawn by the PO before the EA.

## Owner answers that apply (2026-12-08)
- OQ4 Hourly in P2; day/hour boundary Asia/Ho_Chi_Minh.
- OQ7 Search counts only, plus the words of zero-result searches.
- OQ9 Error reports shown as daily counts (no linking to a book's stats).
- OQ3 Daily numbers kept 1 year (applies to any new table).

## Questions for SA (EA)
- Hourly bucket: separate site-wide table vs. an hour column; write-budget impact.
- Zero-result search words are free text: normalisation, length cap, abuse/PII filter, and an
  amendment to decision 0013 before any word is stored.
- Story requests / error reports go to Google Forms (0007/0011), not D1: count them on the device
  as events, or read the Sheets.
- Combined top books needs listen_stats + site_stats in one admin response.

## Phases
- **P2 (deployable)**: all of the above, depends on phase 1 (shipped).
