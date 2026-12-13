---
type: Decision
title: Embedded voice_glossary.json inside EPUB 3.0
description: Embed voice_glossary.json at OEBPS/voice_glossary.json in EPUB 3.0 archives with R2 fallback, and use lightweight markers during parallel translation.
tags: [audiobook, epub, tts, voice-glossary, pipeline]
status: draft
generated: { by: gemini-4-neon, at: 2026-12-13T00:15:00Z }
sources:
  - id: change-epub-audio-voice-glossary
    resource: /openspec/changes/epub-audio-voice-glossary/design.md
  - id: spec-audiobook
    resource: /openspec/changes/epub-audio-voice-glossary/specs/audiobook/spec.md
---

# 0016 — Embedded `voice_glossary.json` inside EPUB 3.0

## Context

Multi-voice character audiobook playback ([0015](/decisions/0015-vieneu-turbo-on-device.md)) requires two inputs per book:
1. `data-character` attributes on dialogue `<p>` / `<span>` elements in chapter XHTML.
2. A `voice_glossary.json` (`version: 1`, `characters: [{ name, aliases, gender, age }]`) mapping each character to `gender` and `age`.

Originally, `add-vieneu-voices` assumed `voice_glossary.json` would only live as a separate file on R2 (`books/<slug>/voice_glossary.json`). Storing two separate files per book creates version drift during storage/publishing, breaks multi-voice playback for local-only/sideloaded EPUBs, and requires an extra network request when opening a book.

## Decision

1. **Canonical embedded path:** Package `voice_glossary.json` directly inside the `.epub` archive at `OEBPS/voice_glossary.json` and declare it in `OEBPS/content.opf` under `<manifest>` as:
   ```xml
   <item id="voice-glossary" href="voice_glossary.json" media-type="application/json"/>
   ```
   It MUST NOT be listed in `<spine>`.
2. **Reader loading via `foliate-js`:** Tủ Truyện reads the embedded file via `view.book.loadText(href)` (resolving `href` from `view.book.resources.manifest` by `id="voice-glossary"` or `href` ending in `voice_glossary.json`, with direct fallback to `OEBPS/voice_glossary.json`).
3. **Precedence rule:**
   - **Embedded `OEBPS/voice_glossary.json` first** (offline-first, zero network latency, guaranteed consistency with chapter `data-character` attributes).
   - **R2 `books/<slug>/voice_glossary.json` fallback** only when the EPUB has no valid embedded glossary (preserves backward compatibility with legacy R2 books).
   - **Null fallback** to narrator voice if neither exists or both are malformed.
4. **Translation pipeline intermediate format:** During parallel translation (`batch_*.json`), represent dialogue speakers using lightweight non-HTML markers (`{{@Name}}` for block dialogue, `{{@Name|“...”}}` for inline dialogue) and render them to `<p data-character="...">` / `<span data-character="...">` only at EPUB packaging time (`package_epub.py`). This minimizes token overhead and prevents HTML double-escaping or regex corruption in post-production scripts.

## Consequences

- **Positive:** Every `.epub` is a single self-contained artifact for both reading and multi-voice listening, online or offline, on R2 or sideloaded locally.
- **Positive:** Third-party EPUB readers ignore non-spine JSON manifest items and render `data-character` attributes cleanly.
- **Trade-off:** Updating a book's voice glossary requires updating the `.epub` (e.g. via `replace_in_epub.py` or `package_epub.py`), rather than editing a standalone JSON file on R2, unless the book has no embedded glossary.
