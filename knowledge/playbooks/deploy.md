---
type: Playbook
title: Deploy to GitHub Pages
description: Build locally into docs/ on main and push; GitHub Pages serves main /docs.
status: stable
generated: { by: claude-opus-5-5, at: 2026-12-01T09:00:00+07:00 }
---

# Steps

1. `npm run test` (e2e `npm run test:e2e` optional; reader/resume failures are known debt). After e2e, restore `docs/` (`git checkout -- docs`, delete new untracked `docs/assets/*`): e2e builds with test env.
2. `npm run preview` → load, go offline, reload: shell must render.
3. Owner confirms the deploy. `.env.local` holds the production `VITE_*` values.
4. `npm run deploy` (tests → build into `docs/` → postbuild `404.html`/`.nojekyll`).
5. Commit on `main`: `.githooks/pre-commit` rebuilds `docs/` and stages it. `git push origin main` (only `main` may be pushed).
6. Open `https://ebook.fiddle.vn/`: service worker active, library loads from the Worker.

Agents in task worktrees never edit or commit `docs/`; after a merge, autobuild rewrites `docs/` in the main working tree on purpose. Worker changes: [Deploy the R2 Worker](/playbooks/deploy-r2-worker.md) first.
