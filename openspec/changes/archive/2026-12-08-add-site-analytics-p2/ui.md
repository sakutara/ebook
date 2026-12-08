# UI — add-site-analytics-p2

BR: `proposal.md` (the PO drew no P2 panels; these screens are the SA's draft from the P1 S1
wireframe's `[Ngày|Giờ]` and `[CSV]` slots — the PO/owner review them at the plan gate). Rules:
`~/.claude/skills/orchestra/references/wireframes-motion.md`. Style: P1 tab
(`deployer/src/ui/SiteOverview.tsx`, `UsersPanel.tsx`) and [Stats dashboard](/knowledge/ui/stats-dashboard.md);
motion tokens: `knowledge/ui/motion.md` (in `@theme` since P1). Reader app: no visible change.

Order inside Tổng quan after this change: tiles → Người dùng (P1) → traffic chart (W1) →
Thời điểm (W2) → funnel (P1) → Thiết bị & mạng (W3) → Tìm kiếm (W4) → failures (P1) → Top
truyện combined (W5) → day table with new columns + CSV (W6).

## Screens

### W1 Traffic chart `[Ngày | Giờ]` (AC13)
Components: existing measure chips + new segmented pair `Ngày` / `Giờ` (`aria-pressed`) ·
`LineChart` (P1) for Ngày · `BarChart` (new, inline SVG) for Giờ.
Narrow (375):
```
Traffic   [Xem trang][Mở][Tải][Lỗi]      [Ngày][Giờ]
┌ Giờ: 24 bars, avg page views per hour (VN) ┐
│ ▁▁▁▁▁▂▃▄▅▅▄▄▅▆▆▅▅▆▇█▇▅▃▂                  │
│ 0 1 2 3 … 21 22 23            (giờ)     │  label on every hour (as shipped)
└────────────────────────────────────────────┘
Trung bình mỗi ngày · cao nhất 20:00–21:00 (182 lượt)     ← readout
```
Giờ only applies to "Xem trang" (hour data is page views only): the other measure chips are
disabled with `title`/`aria-describedby` "Theo giờ chỉ có lượt xem trang".
Wide (1280): same, chart `h-64`.
Tokens: bars `fill-accent`, peak bar `fill-accent` + label above; gridlines `stroke-line`.
Focus: chart `tabindex=0`, ←/→ move the highlighted hour, readout `aria-live="polite"`.
States: as P1 (loading "…", empty, error, offline). Ranges before P2 release show 0 bars with
"Chưa có số liệu theo giờ trước ngày <first pv.hour day>" when no hour rows exist.

### W2 Thời điểm — weekday + hour × weekday (AC13)
Components: `TimePanel` (new): weekday `BarChart` (7 bars T2…CN, avg page views per that
weekday in range) · heat grid 7 × 24 (`<table>`; cell shade = share of the max cell).
Narrow (375):
```
Thời điểm trong tuần
T2 ███████ 410   T3 ██████ 380   T4 ██████ 395   (bars stacked vertically, label + value)
T5 ███████ 420   T6 ████████ 470  T7 █████████ 520  CN █████████ 540
Giờ × thứ (table, overflow-x-auto, sticky first column)
      00 01 … 23
 T2   ░  ░ … ▒
 …
```
Wide (1280): weekday bars left, heat grid right (`lg:grid-cols-[1fr_2fr]`), grid fits without
scroll at ≥ 1024 px.
Tokens: heat cell steps as the P1 cohort scale (5 steps of `bg-accent/10…/70`), value in
`sr-only` + `title`; weekday labels `T2 T3 T4 T5 T6 T7 CN`.
Accessible names: caption "Lượt xem trung bình theo thứ" / "Lượt xem theo giờ và thứ".
States: empty → panel shows "Chưa có số liệu" and no grid.

### W3 Thiết bị & mạng (AC13)
Components: `DevicePanel` (new): 2 tiles + versions list.
Narrow (375):
```
Thiết bị & mạng
┌ Cài như ứng dụng 38 % ┐┌ Xem khi ngoại tuyến 6 % ┐
└───────────────────────┘└─────────────────────────┘
Phiên bản đang dùng  1.1.0 72 % · 1.0.1 25 % · khác 3 %
```
Wide: tiles and versions in one row (`lg:grid-cols-3`).
Notes under tiles (`text-ink-muted text-fluid-sm`): "% thiết bị hoạt động mỗi ngày" /
"% lượt xem trang". Shares null → "—".

### W4 Tìm kiếm (AC13, AC21)
Components: `SearchPanel` (new): 3 tiles · terms table · checkbox.
Narrow (375):
```
Tìm kiếm
┌ Lượt tìm 2.140 ┐┌ Không thấy 312 ┐┌ Tỉ lệ không thấy 15 % ┐
Từ khoá không có kết quả        [ ] Hiện cả từ chỉ có 1 lượt
 #  Từ khoá                 Lượt
 1  tiên nghịch               41
 2  đấu phá thương khung      27
 …  (≤ 50 rows)
Đã lọc email, đường link và dãy số; từ khoá giữ 1 năm.
```
Wide: tiles left column, table right (`lg:grid-cols-[1fr_2fr]`).
Tokens: table as P1 tables; terms are plain text (rendered as text nodes, never HTML).
Focus: checkbox → table (not focusable). Caption "Từ khoá tìm không có kết quả".
States: no terms → "Chưa có từ khoá nào" (or "…chưa có từ nào lặp lại từ 2 lần" when only
single ones exist and the box is unticked).

### W5 Top truyện — combined table (AC13)
Replaces the P1 `[Mở|Tải]` top-10 table. Components: sortable `<table>`, header buttons,
"Xem thêm" button, `[CSV]`.
Narrow (375):
```
Top truyện                       (Tải CSV below the table)
 Truyện        Xem▾  Mở  Tải  Nghe  Lỗi      ← header buttons, aria-sort on the active one
 Truyện C       910  540  410   88    3
 …  20 rows, [Xem thêm 20]                   ← table overflow-x-auto, first column sticky
```
Wide: full table, no scroll.
Rules: default sort Mở desc; click a header → that column desc, again → asc; ties by slug (as shipped).
Order changes only on the owner's click (house rule). Unknown slug "khác (<slug>)".
Accessible names: caption "Top truyện theo <cột>"; header buttons "Sắp xếp theo Xem".

### W6 Day table additions + CSV (AC13, AC21)
Columns appended: `Tìm` · `Không thấy` · `Yêu cầu` · `Báo lỗi`. A "Tải CSV" button **below** the
day table downloads the day CSV; the one below W5 downloads the books CSV (as shipped; the
wireframes show `[CSV]` in the header row). Tiles row gets no new tiles;
requests/reports totals appear as a line under the funnel: "Yêu cầu truyện 18 · Báo lỗi 5".
Buttons: P1 `BUTTON` style, `min-h-11`, label "Tải CSV" (text, deployer exception to icon-only
as P1 buttons); disabled while loading or empty.

## Motion

| id | trigger | element | property: from → to | duration | easing | delay / stagger | interrupt | reduced motion | intent |
|---|---|---|---|---|---|---|---|---|---|
| M6 | `Ngày`/`Giờ` switch, or new data | traffic chart | old chart opacity 1 → 0, new 0 → 1 (cross-fade, as M1c) | old `--dur-fast`, new `--dur-base` | old `--ease-in`, new `--ease-out` | new starts at 0 | latest wins | instant swap | owner sees the view changed, no blank |
| M7 | new data | W2 bars, heat cells, W3/W4 tiles | bars/tiles: as M1a/M1b (dim 0.6 then changed values enter); heat cells: background colour | bars/tiles per M1; cells `--dur-fast` | `--ease-out` | tiles stagger 30 ms, ≤ 6 | newer load jumps to end | opacity only / instant colour | same as P1 M1/M4 |
| M8 | hover / focus / ←→ on hour bars | bar + readout | bar fill colour → `fill-ink`/accent highlight; readout text | `--dur-instant` | `--ease-out` | — | latest wins | instant | link bar to value (as M3) |
| M9 | header sort click | W5 rows | **no movement**: rows re-render in new order at once; active header arrow colour `transition-colors` | `--dur-fast` (colour only) | `--ease-out` | — | restarts | same | order change is an owner action; no animated reorder |
| M10 | CSV press | button | colour (`transition-colors`) | `--dur-fast` | `--ease-out` | — | — | same | press feedback |

New motion tokens in this change: — .
