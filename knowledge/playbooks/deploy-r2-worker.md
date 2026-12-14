---
type: Playbook
title: Deploy the R2 Worker
description: One-time Cloudflare setup (bucket, D1 counter database, Worker, secret) and how to redeploy the Worker that serves the books and counts downloads.
tags: [r2, worker, d1, deploy]
status: draft
generated: { by: claude-opus-5-5, at: 2026-12-01T10:00:00+07:00 }
---

Steps marked **(owner)** run against the live Cloudflare account and are done by the owner by
hand; agents never run `wrangler` against production.

> **Pending owner action (add-read-counter, merged 2026-12-01):** the read counter does not run
> until the owner does, in this order: (1) `npx wrangler d1 create tu-truyen-counts`,
> (2) paste the `database_id` into `worker/wrangler.toml` (now `REPLACE_WITH_ID_FROM_wrangler_d1_create`;
> `worker:deploy` fails until then), (3) `npx wrangler d1 migrations apply tu-truyen-counts --remote -c worker/wrangler.toml`,
> (4) `npm run worker:deploy`, (5) only then push `main` (app release). Details below.

# One-time setup (owner)

1. Create a free Cloudflare account; enable R2 in the dashboard (a card is required, the free tier is not charged).
2. `npx wrangler login`
3. `npx wrangler r2 bucket create tu-truyen`
4. Generate a long random token (`openssl rand -hex 32`) and store it: `npx wrangler secret put ADMIN_TOKEN -c worker/wrangler.toml`
5. `npm run worker:deploy` → note the URL `https://tu-truyen.<account>.workers.dev`.
6. Put that URL in `.env.local` as `VITE_R2_BASE_URL=…`, rebuild and deploy the app ([Deploy](/playbooks/deploy.md)).
7. Optional: in `worker/wrangler.toml` set `ADMIN_ORIGINS` to the origins allowed to write (`http://localhost:5174,https://ebook.fiddle.vn`: the local and the published deployer), then redeploy.

# Read counter database (owner, once — `add-read-counter`, [0009](/decisions/0009-anonymous-read-counter-d1.md))

1. `npx wrangler d1 create tu-truyen-counts` → copy the printed `database_id`.
2. In `worker/wrangler.toml`, replace the placeholder in the `[[d1_databases]]` block
   (`binding = "COUNTS"`, `database_name = "tu-truyen-counts"`, `migrations_dir = "migrations"`)
   with that `database_id` (not a secret; commit it on `main`).
3. `npx wrangler d1 migrations apply tu-truyen-counts --remote -c worker/wrangler.toml`
   (applies `worker/migrations/0001_read_counts.sql`).
4. Check: `npx wrangler d1 execute tu-truyen-counts --remote -c worker/wrangler.toml --command "SELECT count(*) FROM read_counts"` → 0.
5. Redeploy the Worker (below) **before** releasing the app that reads `counts.json`.

A new migration later: add `worker/migrations/NNNN_<name>.sql`, then repeat step 3. Never edit an applied migration.

# Listen stats (owner, once — `add-listen-stats`, [0012](/decisions/0012-anonymous-listen-stats-d1.md))

1. After the change is merged, apply migration 0002 **before** the new Worker gets traffic:
   `npx wrangler d1 migrations apply tu-truyen-counts --remote -c worker/wrangler.toml`
   (applies `worker/migrations/0002_listen_stats.sql`).
2. Check: `npx wrangler d1 execute tu-truyen-counts --remote -c worker/wrangler.toml --command "SELECT count(*) FROM listen_stats"` → 0.
3. Redeploy the Worker (below), then release the app. An app on an old Worker keeps its queued records and retries.
4. **Optional (no code):** if `/listens` gets abused, add a Cloudflare dashboard rate-limiting
   rule (Security → WAF → Rate limiting rules) matching `http.request.method eq "POST"` and
   URI path `/listens`, e.g. a few requests per 10 s per IP, action Block. Only possible on a
   custom domain zone (not on `*.workers.dev`); skip it unless inflated stats show up.

# Site analytics (owner, once — `add-site-analytics`, [0013](/decisions/0013-anonymous-site-analytics-d1.md))

1. After the change is merged, apply migration 0003 **before** the new Worker gets traffic:
   `npx wrangler d1 migrations apply tu-truyen-counts --remote -c worker/wrangler.toml`
   (applies `worker/migrations/0003_site_stats.sql`).
2. Redeploy the Worker (below); the deploy also registers the daily Cron Trigger
   (`10 20 * * *` UTC = 03:10 Vietnam) that deletes `site_stats` rows older than 365 days.
   Check it under Workers → tu-truyen → Settings → Triggers.
3. Cloudflare Web Analytics: dashboard → Web Analytics → Add a site → `ebook.fiddle.vn` →
   manual JS snippet (the domain is not on Cloudflare DNS) → copy the token into `.env.local`
   as `VITE_CF_BEACON_TOKEN=…` (public value, not a secret) → rebuild and publish the app.
4. Release the app. An app on an old Worker keeps its queue (≤ 2 days) and retries.
5. **Optional:** if abused, widen the listen-stats rate-limiting rule to URI path in
   `{"/listens" "/tally"}`.

# Redeploy after Worker changes (owner)

`npm run worker:typecheck && npx vitest run tests/worker && npm run worker:deploy`

# Check

- `curl -I $VITE_R2_BASE_URL/catalog.json` → 200 (or 404 before the first upload), `access-control-allow-origin: *`.
- `curl -X PUT $VITE_R2_BASE_URL/admin/catalog.json` → 401.
- `curl -s $VITE_R2_BASE_URL/counts.json` → `{"schema":1,"counts":{…}}` (503 = D1 binding missing).
- Download a book once in the app, wait ≥ 5 minutes (edge cache), `counts.json` shows it +1.
- `curl -s -X POST -H 'content-type: text/plain' -d '[]' $VITE_R2_BASE_URL/listens` → not 404 (503 = D1 binding missing).
- `curl -s -X POST -H 'content-type: text/plain' -d '[]' $VITE_R2_BASE_URL/tally` → 400 (503 = D1 binding missing; 404 = old Worker).

Never commit the token. Rotating it = step 4 of the one-time setup again.

# High-quality voice pack (add-vieneu-voices, owner, before the P1 app release)

Order: model files → Worker deploy (`tts/` route + `vieneu` listen engine) → app release
(built-in catalog `rollout: beta`) → device test (AC17) → catalog `rollout: on`. Decision
[0015](/decisions/0015-vieneu-turbo-on-device.md).

1. `node scripts/tts-pack.mjs <download dir>` fetches the 8 pinned files (~272 MB), checks
   their sizes and sha256, and prints one `wrangler r2 object put tu-truyen/tts/vieneu-v1/<file>
   --file <path> --remote` line per file. Run those lines by hand. Agents never run them.
2. Redeploy the Worker (above). Check: `curl -sI -H 'Range: bytes=0-99'
   $VITE_R2_BASE_URL/tts/vieneu-v1/vieneu_prefill.onnx` → `206`, `content-range: bytes
   0-99/1090823`, `access-control-allow-origin: *`.
3. Release the app. On each reference phone, open `https://ebook.fiddle.vn/?hq-beta=1`. Download
   the voice, then run the device test (`openspec/changes/add-vieneu-voices/design.md`, "Version
   and release").
4. If the test passes, publish the catalog with "Phát hành cho mọi người" (deployer "Giọng đọc"
   tab). Before P2 exists, put a catalog file with `wrangler r2 object put
   tu-truyen/tts/voice-catalog.json`.
