---
type: Data Store
title: audioTracks table
description: Background music and chapter sounds the reader added on this device. Not exported, not synced.
tags: [audiobook, dexie]
status: stable
generated: { by: claude-opus-5-5, at: 2026-12-03T07:00:00+07:00 }
---

# Schema (Dexie v6)

| field | type | notes |
|---|---|---|
| id | string | primary key (uuid) |
| kind | 'music' \| 'jingle' | index |
| name | string | file name without extension |
| blob | Blob | at most 25 MB (music) or 3 MB (jingle) |
| size | number | bytes |
| createdAt | number | index |

Choices and volumes live in `settings` under `audio.prefs` (`src/tts/prefs.ts`). Built-in sounds
(`builtin:*`, `src/tts/sounds.ts`) are not stored.
