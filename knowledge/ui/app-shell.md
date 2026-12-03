---
type: UI Pattern
title: App shell layout
description: Mobile-first shell with bottom tab bar, switching to a side nav and two panes on large screens.
status: stable
generated: { by: claude-opus-5-5, at: 2026-11-23T04:39:36Z }
---

# Rules

- < 1024 px: sticky top bar, bottom tab bar (safe-area padded), single column.
- ≥ 1024 px (`lg`): side nav, list/detail two panes, content max-width 80rem.
- Sizes use fluid tokens (`text-fluid-*`, `px-gutter`) from `src/styles/app.css`.
- Touch targets ≥ 44 px; `min-h-dvh`; dark mode via `dark:`.

# Overlay history (`src/ui/useBackClose.ts`)

- Each open overlay pushes one history entry `{ overlay: true, overlayDepth }`, depth = depth on top + 1. A `popstate` closes
  an overlay only when the entry now on top is shallower; an in-page close removes only its own entry. Overlays may nest.
- The in-page close calls `history.back()`, which finishes later. Code and tests must not navigate or reload in between:
  Chromium cancels that navigation (`net::ERR_ABORTED`, proven 2026-12-03 with and without a service worker).
- E2E: wait with `overlaySettled(page, depth)` after an in-page close and before `reload`/`goto`; depth is 1 when the popup
  stays open under a closed dialog.
