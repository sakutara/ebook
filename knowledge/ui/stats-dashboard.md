---
type: UI Pattern
title: Owner stats dashboard (deployer Thống kê)
description: Layout, chart, colour-scale and accessibility choices for the deployer Thống kê tab (Tổng quan, Người dùng, Nghe) so devs build charts the same way.
tags: [ui, deployer, stats, charts]
status: stable
generated: { by: claude-opus-5-5, at: 2026-12-08T14:00:00+07:00 }
---

Source change: `openspec/changes/archive/2026-12-08-add-site-analytics/ui.md`. Code: `deployer/src/ui/{StatsTab,SiteOverview,UsersPanel,LineChart,ListenSection}.tsx`. Motion: [Motion tokens](/ui/motion.md).

# Choices (ui-ux-pro-max chart guidance: trend over time → line chart; never colour alone)
- **Charts are hand-written inline SVG** (`deployer/src/ui/LineChart.tsx`), no chart library:
  ≤ 366 points, deployer bundle stays small. Line `stroke-accent` 2 px, area `fill-accent/15`,
  gridlines `stroke-line`, labels `text-ink-muted text-xs`, 3 gridlines, first/middle/last date.
- **Text alternative**: every chart has a table with the same numbers (day table; hidden table for
  the new/returning bars). Chart is one focus stop; ←/→/Home/End move the highlighted day; a
  polite live readout names day and value.
- **Series split not by colour alone**: new users = `fill-accent/35` + diagonal hatch pattern,
  returning = solid `fill-accent`; trend ▲/▼ glyph + `sr-only` word, ▲ `text-accent`, ▼ `text-danger`.
- **Cohort heat scale** (5 steps, % always printed): ≥ 50 % `bg-accent/70 text-on-accent`,
  35–49 % `bg-accent/50 text-on-accent`, 20–34 % `bg-accent/35`, 10–19 % `bg-accent/20`,
  < 10 % `bg-accent/10`; unknown "—" `text-ink-muted` no fill.
- Numbers `tabular-nums`, `toLocaleString('vi-VN')`; dates `dd/MM/yyyy`; ISO weeks `YYYY-Www`.
- Reloads keep the old numbers dimmed (`opacity-60`) instead of blanking; first load shows "…".
- Controls ≥ 44 px (`min-h-11`); presets are `aria-pressed` chips; sections are a tablist.

# Phase 2 additions (shipped; `openspec/changes/archive/2026-12-08-add-site-analytics-p2/ui.md`)
Code: `deployer/src/ui/{BarChart,TimePanel,DevicePanel,SearchPanel,BooksTable}.tsx`, `deployer/src/csv.ts`.
- Bars (`BarChart.tsx`) follow the line-chart rules: inline SVG, one focus stop, ←/→ readout.
- Hour × weekday grid reuses the cohort heat scale; values in `sr-only`/`title`.
- Sortable tables: header buttons with `aria-sort`; rows reorder instantly on click, never animated;
  ties by slug. Combined books table: 20 rows + "Xem thêm".
- Hour bar chart labels every hour; "Tải CSV" buttons sit below their tables.
- Reader-typed text (search terms) is rendered as text nodes only.
- CSV: built client-side, UTF-8 BOM, CRLF, formula-injection prefix `'`.
