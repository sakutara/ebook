# UI — add-listen-stats

No PO wireframes (owner-approved scope, see `proposal.md`). Only the deployer changes; the
reader app gets **no** UI (AC10). Rules: `~/.claude/skills/orchestra/references/wireframes-motion.md`.
Style: reuse the deployer's existing tokens and patterns (`deployer/src/app.tsx`,
`deployer/src/ui/PublishedTab.tsx`) · motion tokens: `knowledge/ui/motion.md`.

## Screens

### W1 Deployer tab "Thống kê" (AC11, AC12)
Components: tab button in `deployer/src/app.tsx` `TABS` (existing pattern, id `stats`, label
"Thống kê") · `StatsTab` (new, `deployer/src/ui/StatsTab.tsx`) · native `<input type="date">` ×2 ·
`<table>` ×2 (semantic, `<caption class="sr-only">`).

Narrow (375):
```
[Tải lên][Đã đăng][Thống kê]          ← tablist wraps if needed, min-h-11
┌ Khoảng ngày ─────────────────────┐
│ Từ [2026-11-06]  Đến [2026-12-05]│  inputs stack 2 columns, min-h-11
│ [7 ngày] [30 ngày] [Xem]         │  preset chips + submit
└──────────────────────────────────┘
┌ 4 stat tiles, 2×2 grid ──────────┐
│ Phiên 1.234   │ Phút 9.876       │
│ Nhạc nền 42 % │ Chuông 80 %      │
└──────────────────────────────────┘
Engine: TinyVoca 70 % · Hệ thống 30 %
Theo ngày  (table, overflow-x-auto)
 Ngày        Phiên   Phút
 05/12/2026     31    240
 …
Top 10 truyện (by minutes)
 1. Tên truyện (slug if no title)   Phút 300 · Phiên 25
 …
```
Wide (1280): same column inside the existing right pane; tiles become 4 in one row
(`sm:grid-cols-4`); the two tables sit side by side (`lg:grid-cols-2`), per-day left.

Tokens: spacing `gap-4`/`p-4` as PublishedTab; numbers `tabular-nums`, Vietnamese grouping
(`toLocaleString('vi-VN')` → "1.234"); dates shown `dd/MM/yyyy`, sent ISO; colour roles
`bg-surface-2`, `border-line`, `text-ink`, `text-ink-muted`, `bg-accent`/`text-on-accent` for
the active preset; error text uses the deployer's existing error style.
Focus order: tablist → Từ → Đến → 7 ngày → 30 ngày → Xem → tables (not focusable).
Accessible names: inputs labelled "Từ ngày" / "Đến ngày"; tables captioned "Phiên nghe theo
ngày" / "10 truyện nghe nhiều nhất"; tiles are `<dl>` (term + value).
States: W1a not connected → "Kết nối Worker để xem thống kê" (no request) · W1b loading →
tiles show "…", button disabled, `aria-busy` on the panel · W1c empty range → "Chưa có phiên
nghe nào trong khoảng này" (tiles 0, tables hidden) · W1d error: 401 → existing auth message
from `AdminError('auth')`, 503 → "Thống kê chưa sẵn sàng (D1)", 400 → "Khoảng ngày không hợp
lệ (tối đa 366 ngày)", network → "Không kết nối được Worker" · default load on first open of
the tab: last 30 days.

## Motion

| id | trigger | element | property: from → to | duration | easing | delay / stagger | interrupt | reduced motion | intent |
|---|---|---|---|---|---|---|---|---|---|
| M1 | tab change / preset press | tab and chip buttons | colour (existing `transition-colors`) | as existing deployer tabs: `duration-150` (Tailwind default 150ms for `transition-colors`) | as existing deployer tabs (Tailwind default `transition-colors` easing) | — | restarts | colour change only, same | AC11 |

New motion tokens in this change: — . The `--dur-*`/`--ease-*` tokens in `knowledge/ui/motion.md`
are not yet in `src/styles/app.css` `@theme`; M1 therefore follows the existing deployer tabs
(`deployer/src/app.tsx` tab buttons: `transition-colors duration-150`; `StatsTab` buttons:
`transition-colors`, Tailwind default 150ms). Values match `--dur-fast` (150ms) once the tokens land.
