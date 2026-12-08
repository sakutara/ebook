---
type: UI Pattern
title: Motion tokens and rules
description: Duration and easing tokens every animation must use, plus the house motion rules (transform/opacity only, reduced motion, interruptible).
tags: [ui, motion]
status: draft
generated: { by: claude-opus-5-5, at: 2026-12-01T10:00:00+07:00 }
---

# Tokens

Home: `@theme` in `src/styles/app.css` — added by `add-site-analytics` (2026-12-08, first change to use
them; usage `duration-(--dur-fast) ease-(--ease-out)`). Defining `--ease-out`/`--ease-in` there
replaces Tailwind's default `ease-out`/`ease-in` curves app-wide (intended). Older code still
uses raw `duration-150/200/300` until touched.

| token | value | use |
|---|---|---|
| `--dur-instant` | 100ms | press, toggle, chip |
| `--dur-fast` | 150ms | small element in/out; colour state changes |
| `--dur-base` | 200ms | card, snackbar, sheet/drawer exit |
| `--dur-slow` | 300ms | sheet/modal/page enter — the ceiling |
| `--ease-out` | cubic-bezier(0.2, 0, 0, 1) | enter |
| `--ease-in` | cubic-bezier(0.4, 0, 1, 1) | exit |
| `--ease-in-out` | cubic-bezier(0.4, 0, 0.2, 1) | move on screen |

# Rules

- Animate `transform` and `opacity` only; size changes via FLIP. `transition-colors` ≤ `--dur-fast` for hover/press/focus.
- Exit faster than enter; stagger ≤ 40 ms per item, ≤ 6 items.
- Every animation has a `motion-reduce:` behaviour: no movement, at most opacity ≤ `--dur-fast`.
  `src/styles/app.css` already clamps all durations under `prefers-reduced-motion: reduce`.
- Interruptible, never blocks input, never the only carrier of meaning.
- Lists never reorder under the reader's finger: data refreshes update values in place; order
  changes wait for a reader action or a new view ([Read count](/domain/read-count.md)).
- Horizontal rows scroll natively with `snap-x`/`snap-start`; no scripted scrolling or autoplay.
