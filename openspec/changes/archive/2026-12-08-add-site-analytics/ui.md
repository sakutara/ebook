# UI — add-site-analytics

BR wireframes: `proposal.md` → `## Wireframes` (S1, S1b, S2–S6). Rules:
`~/.claude/skills/orchestra/references/wireframes-motion.md`. Style: existing deployer tokens and
patterns (`deployer/src/ui/StatsTab.tsx`, `PublishedTab.tsx`); dashboard choices:
`knowledge/ui/stats-dashboard.md`; motion tokens: `knowledge/ui/motion.md`. Reader app: **no UI
change** (S6, AC7). Phase 2 controls (`[Giờ]`, `[CSV]`) are not rendered in P1.

## Screens

### W1 Thống kê shell — range bar + section switch (AC8, AC14)
Components: `StatsTab` (existing, becomes the shell) · range bar (presets `7 ngày` `30 ngày`
`90 ngày` `Tuỳ chọn` + two native `<input type="date">` shown when Tuỳ chọn is active, submit
`Xem`) · section switch `[Tổng quan] [Nghe]` (`role="tablist"`, two `role="tab"` buttons) ·
`SiteOverview` + `UsersPanel` (Tổng quan) · `ListenSection` (Nghe = today's listen view
without its own range form; same tiles, tables, texts).
The range is shared: changing it reloads the visible section only; the other loads on switch.

Narrow (375):
```
[Tải lên][Đã đăng][Thống kê]                 ← existing tabs
Thống kê
[Tổng quan][Nghe]                            ← section switch, min-h-11
[7 ngày][30 ngày][90 ngày][Tuỳ chọn]         ← chips wrap, min-h-11
(Tuỳ chọn:) Từ [01/11/2026] Đến [30/11/2026] [Xem]
01/11/2026 – 30/11/2026                      ← current range, text-ink-muted
… section content (W2/W3 or Nghe) …
```
Wide (1280): one header row: title + section switch left, chips + inputs right
(`lg:flex lg:justify-between`); content `max-w-6xl`.
Tokens: chips/inputs reuse `BUTTON`, `BUTTON_ON/OFF`, `INPUT`, `CARD` from `StatsTab.tsx`;
`gap-4`, `p-4`; numbers `tabular-nums`, `toLocaleString('vi-VN')`; dates `dd/MM/yyyy`.
Focus order: section switch (arrow keys move between tabs) → preset chips → (Từ → Đến → Xem)
→ section content. Accessible names: tablist "Phần thống kê"; chips are `aria-pressed`;
inputs "Từ ngày"/"Đến ngày".
States: not connected → "Kết nối Worker để xem thống kê" (no request, as today) · custom range
> 366 days or from > to → inline "Khoảng ngày không hợp lệ (tối đa 366 ngày)", no request.

### W2 Tổng quan — overview (S1; AC8–AC11)
Components: `SiteOverview` (new) · 6 tiles (`<dl>`) · compare line · `LineChart` (new, inline
SVG, no library) with measure switch · funnel · failure table · top failing books table · top
books table with `[Mở|Tải]` switch · day table (`<table>`, caption).

Narrow (375):
```
┌ tiles 2 columns × 3 rows ─────────────┐
│ Lượt xem trang 12.340 │ Mở truyện 3.210 │
│ Tải 1.050             │ Tải OK 998 · 95 %│
│ Tải lỗi 52            │ Xem lỗi 7        │
└───────────────────────────────────────┘
▲ 12 % lượt xem so với kỳ trước (01/10–31/10)   ← compare line (M2); ▼ for drop; "—" if no prev
Traffic theo ngày   [Xem trang][Mở][Tải][Lỗi]   ← measure chips, wrap
┌ chart h-48, full width ───────────────┐
│ 600 ┤      ╱╲                          │  3 gridlines + labels
│ 300 ┤ ╱╲╱╱  ╲╱╲                        │
│   0 ┼──────────────── 01/11 … 30/11    │  first / middle / last date labels
└───────────────────────────────────────┘
Ngày 15/11: 540 lượt xem                       ← readout of highlighted point (aria-live polite)
Phễu  Xem trang 12.340 → Mở 3.210 (26 %) → Tải 1.050 → OK 998 (95 %)   ← wraps per step
Lỗi theo lý do (table)         Lý do | Tải lỗi | Xem lỗi
Truyện lỗi nhiều nhất (table)  # | Truyện | Tải lỗi | Xem lỗi
Top truyện [Mở][Tải] (table)   # | Truyện | số
Bảng theo ngày (table, overflow-x-auto)  Ngày | Xem | Mở | Tải | OK | Tải lỗi | Xem lỗi
```
Wide (1280): tiles in one row (`lg:grid-cols-6`); chart full width `h-64`; funnel one line;
failure tables side by side (`lg:grid-cols-2`); top books + day table side by side
(`lg:grid-cols-2`, day table left, `max-h-[28rem] overflow-y-auto`).

Tokens: tiles `CARD`, value `text-fluid-xl font-semibold tabular-nums text-ink`, label
`text-fluid-sm text-ink-muted`; compare ▲ uses `text-accent`, ▼ `text-danger`, always with the
arrow glyph and a word ("tăng"/"giảm" in `sr-only`) — not colour alone. Chart: line
`stroke-accent` 2 px, area fill `fill-accent/15`, gridlines `stroke-line`, axis text
`text-ink-muted text-xs`; highlight = vertical line `stroke-ink-muted` + 4 px dot `fill-accent`.
Unknown slugs: title "khác (slug)"; book titles from the deployer catalog, slug when missing.
Focus order: compare line (not focusable) → measure chips → chart (`tabindex=0`,
`role="img"`-group with `aria-label="Biểu đồ <measure> theo ngày"`; ←/→ move the highlighted
day, Home/End first/last) → top books switch → tables (not focusable).
Accessible names: tables captioned "Lỗi theo lý do", "10 truyện lỗi nhiều nhất", "10 truyện mở
nhiều nhất"/"10 truyện tải nhiều nhất", "Số liệu theo ngày". The day table is the chart's
text alternative.
Interaction: pointer move / tap on the chart highlights the nearest day (M3) and its day-table
row (`bg-surface` + left border `border-accent`); click/Enter on the chart scrolls that row
into view (`block: 'nearest'`, instant).
States: W2a loading first time → tiles "…", chart `bg-line/40` placeholder, `aria-busy` (S2) ·
W2b reloading → previous numbers stay, dimmed (M1), `aria-busy` · W2c empty → tiles 0, chart
and tables replaced by "Chưa có số liệu trong khoảng này. Số liệu bắt đầu từ ngày <firstDay
dd/MM/yyyy>." (or "Chưa có số liệu nào." when `firstDay` null) (S3) · W2d error → banner "Không
tải được thống kê — kiểm tra mạng hoặc mã quản trị. [Thử lại]"; last numbers stay, greyed
(`opacity-60`); 401 keeps the existing auth message, 503 "Thống kê chưa sẵn sàng (D1)" (S4) ·
W2e deployer offline (`navigator.onLine` false / `offline` event) → banner "Đang ngoại tuyến"
+ [Thử lại]; chips, inputs, section switch disabled (S5).

### W3 Người dùng (ước tính) — users panel (S1b; AC15–AC17, AC20)
Placed under the W2 tiles, before the traffic chart. Components: `UsersPanel` (new) · 4 tiles
· stacked bar chart (inline SVG) · cohort table · note with external link.

Narrow (375):
```
Người dùng (ước tính)
┌ 2×2 tiles ───────────────────────────┐
│ Hoạt động 30/11 420 │ Tuần 48 1.630    │   DAU of `to` · WAU of ISO week of `to`
│ Tháng 11 4.900      │ Mới 35 % · Quay lại 65 % │
└──────────────────────────────────────┘
Mới và quay lại theo ngày   ▨ mới  █ quay lại   ← legend with the same patterns
┌ bars h-40, one per day ──────────────┐
└──────────────────────────────────────┘
Giữ chân theo tuần (table, overflow-x-auto)
 Tuần đầu │ Mới │ Tuần 1 │ Tuần 2 │ Tuần 4 │ Tuần 8
 2026-W46 │ 350 │  45 %  │   —    │   —    │   —
 2026-W45 │ 280 │  40 %  │  28 %  │   —    │   —
Ghi chú: số ước tính — xoá dữ liệu trình duyệt = người mới, 2 trình duyệt = 2 người,
Safari có thể tự xoá sau 7 ngày không vào.
Nguồn truy cập / quốc gia / thiết bị: [Mở Cloudflare Web Analytics ↗]
```
Wide (1280): tiles one row (`lg:grid-cols-4`); bars and cohort table side by side
(`lg:grid-cols-2`).
Tokens: tiles as W2. Bars: returning `fill-accent`, new `fill-accent/35` + diagonal hatch
`<pattern>` (`stroke-on-accent` 1 px) so the split is not colour alone. Cohort cells (M4): five
shade steps by share — ≥ 50 % `bg-accent/70 text-on-accent`, 35–49 % `bg-accent/50
text-on-accent`, 20–34 % `bg-accent/35 text-ink`, 10–19 % `bg-accent/20 text-ink`, < 10 %
`bg-accent/10 text-ink`; "—" cells `text-ink-muted` no fill; the % is always printed. Cohorts
newest first; "Mới" = cohort size. Partial current week/month tiles get suffix "(đang chạy)".
Focus order: tiles/charts not focusable → cohort table (not focusable) → link.
Accessible names: bar chart `role="img"` `aria-label="Người dùng mới và quay lại theo ngày"`
(day table in W2 does not cover it → a visually hidden `<table>` with day/new/returning
follows the SVG); cohort table caption "Tỉ lệ quay lại theo tuần đầu tiên"; link text
"Mở Cloudflare Web Analytics" + `sr-only` "(mở tab mới)", `target="_blank" rel="noopener"`.
States: share loading/empty/error/offline with W2 (one request); empty → tiles 0, bars and
cohort table hidden, note + link still shown; cohort without full weeks → all cells "—".

## Motion

| id | trigger | element | property: from → to | duration | easing | delay / stagger | interrupt | reduced motion | intent |
|---|---|---|---|---|---|---|---|---|---|
| M1a | reload starts (range/measure change after first load) | W2/W3 tiles, charts, tables | opacity 1 → 0.6 | `--dur-fast` | `--ease-out` | — | data arriving cancels it | same (opacity only) | M1: no blank flash, old values stay visible |
| M1b | new data rendered | each tile value that changed | opacity 0 → 1, translateY 0.25em → 0 | `--dur-base` | `--ease-out` | stagger 30 ms per tile, max 6 | a newer load jumps to end state then restarts | opacity only, `--dur-fast` | M1: owner sees which numbers changed |
| M1c | new data rendered or measure chip pressed | chart: old path / new path | old opacity 1 → 0 (`--dur-fast`, `--ease-in`); new opacity 0 → 1 | new: `--dur-base` | `--ease-out` | new starts at 0 (cross-fade) | newer data replaces both, no queue | instant swap | M1: chart moves to new values, no empty frame |
| M2 | M1b finished (or data rendered when nothing changed) | compare line ▲/▼ | opacity 0 → 1, translateY 4px → 0 | `--dur-base` | `--ease-out` | delay `--dur-base` after data render | a new load hides it at once (opacity 0, no transition) | opacity only, `--dur-fast`, same delay | M2: trend read as a second fact |
| M3 | pointer move / tap / ←→ on chart | highlight line + dot; matching day-table row | dot+line opacity 0 → 1; row background colour | `--dur-instant` (dot/line); row `transition-colors` `--dur-fast` | `--ease-out` | — | follows pointer, latest wins | dot/line appear instantly; row colour same | M3: spike linked to exact numbers |
| M4 | cohort data rendered / range change | cohort cells | background colour old shade → new shade | `--dur-fast` | `--ease-out` | — | restarts | instant colour | M4: shade shows drop-off; % printed too |
| M5 | section switch / chip press | tab and chip buttons | colour (`transition-colors`) | `--dur-fast` | `--ease-out` | — | restarts | same | as listen-stats M1 |

New motion tokens in this change: — (all from `knowledge/ui/motion.md`). This change is the
first to **put them in `@theme`** (`src/styles/app.css`): `--dur-instant/fast/base/slow`,
`--ease-out/in/in-out` with the motion.md values; usage `duration-(--dur-fast)
ease-(--ease-out)`. Defining `--ease-out`/`--ease-in` overrides Tailwind's defaults for the two
existing `ease-out`/`ease-in` classes (intended).
