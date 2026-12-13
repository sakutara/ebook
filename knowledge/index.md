---
okf_version: "0.2"
---

# Product

* [Overview](product/overview.md) - Tủ Truyện: EPUB library served from Cloudflare R2, offline reading, resume
* [As-is architecture](product/architecture.md) - Modules, stores, Worker API, flows, tests, known debt (2026-12-05)

# Decisions

* [0001 No backend, local-first](decisions/0001-no-backend-local-first.md) - Data lives only in IndexedDB until explicitly changed
* [0002 Drive API key in the build](decisions/0002-drive-api-key-in-build.md) - Superseded by 0008
* [0003 foliate-js reader](decisions/0003-foliate-js-reader.md) - EPUB rendering engine and zip reader
* [0004 Custom domain, root base](decisions/0004-custom-domain-root-base.md) - ebook.fiddle.vn, base "/", CNAME
* [0005 Full catalog, local search](decisions/0005-full-catalog-local-search.md) - What "lazy load" and "quick search" mean here
* [0006 Icon-first, AI-drawn icons](decisions/0006-icon-first-ai-drawn.md) - CTA buttons are icon-only with a custom SVG set
* [0007 Google Form write-only sink](decisions/0007-google-form-write-only-sink.md) - Story requests POSTed to a public Form; no reads back
* [0008 R2 + Worker book source](decisions/0008-r2-worker-book-source.md) - Bucket layout, public/admin Worker, deployer page
* [0009 Anonymous read counter in D1](decisions/0009-anonymous-read-counter-d1.md) - Per-book download totals in Cloudflare D1; narrows 0001
* [0010 On-device TTS](decisions/0010-on-device-tts.md) - TinyVoca-Vi voice in a worker, downloaded after the reader confirms
* [0011 Error report form](decisions/0011-error-report-google-form.md) - Second write-only Google Form; extends 0007
* [0012 Anonymous listen stats in D1](decisions/0012-anonymous-listen-stats-d1.md) - Per-day listen-session aggregates in the same D1, admin-only; extends 0009
* [0013 Anonymous site analytics in D1](decisions/0013-anonymous-site-analytics-d1.md) - Per-Vietnam-day counts + id-less user flags via POST /tally, 1-year retention, Cloudflare Web Analytics; extends 0012
* [0014 Zero-result search terms](decisions/0014-zero-result-search-terms.md) - Guarded zero-result words + hour/mode/version dims in site_stats; amends 0013
* [0015 VieNeu Turbo on device](decisions/0015-vieneu-turbo-on-device.md) - Turbo engine (vendored port, model on R2 tts/), TinyVoca fallback, no COOP/COEP, voice catalog + rollout; amends 0010, 0012 (draft)
* [0016 Embedded voice_glossary.json in EPUB 3.0](decisions/0016-epub-embedded-voice-glossary.md) - OEBPS/voice_glossary.json manifest entry, foliate-js loader, embedded-first precedence with R2 fallback, lightweight translation markers (draft)

# Domain

* [R2 source](domain/r2-source.md) - Bucket layout, metadata/catalog schemas, Worker API
* [Genre](domain/genre.md) - Known genres, aliases from dc:subject, filter rules
* [Drive source](domain/drive-source.md) - Deprecated: the old public Drive folder
* [Book](domain/book.md) - Identity, title normalisation, version, cached/stale/local-only states
* [Reading position](domain/reading-position.md) - Layered anchor that survives cache refresh and edits
* [Donation](domain/donation.md) - VietQR built on device from env bank config, amount and note
* [Read count](domain/read-count.md) - What counts as a read, local copy and bump, display and rank snapshot
* [Story request](domain/story-request.md) - Title/author normalisation to Vietnamese Title Case, dedup key
* [Error report](domain/error-report.md) - Book, chapter and content sent to the owner's form
* [Listen stats](domain/listen-stats.md) - Listen session rules, offline-first anonymous delivery, D1 aggregates, deployer Thống kê tab
* [Site analytics](domain/site-analytics.md) - Events, Vietnam day, DAU/WAU/MAU and cohort retention without ids, 1-year keep

# Data

* [books](data/books.md) - Local catalog mirror of the Drive folder
* [bookFiles](data/book-files.md) - Cached EPUB blobs
* [covers](data/covers.md) - Dropped in v4 (covers come from R2)
* [progress](data/progress.md) - Reading positions (synced via outbox, exported)
* [readCounts / read_counts](data/read-counts.md) - D1 counter table and the device copy in settings
* [storyRequests](data/story-requests.md) - Story requests made on this device (outbox → Google Form, exported)
* [audioTracks](data/audio-tracks.md) - Music and chapter sounds added on this device
* [listenQueue / listen_stats](data/listen-queue.md) - Dexie v7 queue of unsent listen sessions and the D1 per-day aggregate table
* [siteQueue / site_stats](data/site-queue.md) - Dexie v8 pre-aggregated site counts, stats.user dates, D1 per-day table (1-year keep)

# UI

* [App shell layout](ui/app-shell.md) - Mobile bottom bar, PC side nav, fluid tokens
* [Library grid](ui/library.md) - Cover grid, search, badges, Đọc/Tải
* [Reader](ui/reader.md) - Full-screen paginated reader, TOC, typography
* [Motion](ui/motion.md) - Duration/easing tokens and motion rules
* [Stats dashboard](ui/stats-dashboard.md) - Deployer Thống kê: inline SVG charts, text alternatives, cohort heat scale
* [Icon-first actions](ui/icons.md) - IconButton rule, exceptions, the icon set and its labels

# Playbooks

* [Deploy to GitHub Pages](playbooks/deploy.md) - Local build and gh-pages push to ebook.fiddle.vn
* [Deploy the R2 Worker](playbooks/deploy-r2-worker.md) - Cloudflare bucket, D1 counter database, listen-stats migration 0002, optional /listens rate limit, secret, wrangler deploy
* [Sheet de-duplication](playbooks/sheet-dedupe.md) - Install the Apps Script that removes duplicate story requests
* [Publish books](playbooks/publish-books.md) - R2 deployer: upload EPUBs, review metadata, delete, rebuild catalog, Thống kê tab
