import type { AppDB } from '../db/db'
import type { VoiceAge, VoiceGender } from './voice-catalog'

export const GLOSSARY_TTL_MS = 24 * 60 * 60 * 1000
const MAX_CHARACTERS = 500
const MAX_NAME_LENGTH = 80
const MAX_ALIASES = 10

const VALID_GENDERS = new Set<string>(['male', 'female'])
const VALID_AGES = new Set<string>(['young', 'old'])

export interface GlossaryCharacter {
  name: string
  aliases: string[]
  gender: VoiceGender
  age?: VoiceAge
}

export interface Glossary {
  version: 1
  characters: GlossaryCharacter[]
}

export interface StoredGlossary {
  body: Glossary | null
  fetchedAt: number
}

export function glossarySettingKey(slug: string): string {
  return `tts.glossary.${slug}`
}

function normalizeText(value: string): string {
  return value.trim().normalize('NFC')
}

function parseCharacter(raw: unknown): GlossaryCharacter | null {
  if (!raw || typeof raw !== 'object') return null
  const entry = raw as Record<string, unknown>

  if (typeof entry.name !== 'string') return null
  const name = normalizeText(entry.name)
  if (name.length === 0 || name.length > MAX_NAME_LENGTH) return null

  if (typeof entry.gender !== 'string' || !VALID_GENDERS.has(entry.gender)) return null
  const gender = entry.gender as VoiceGender

  let age: VoiceAge | undefined
  if (entry.age !== undefined) {
    if (typeof entry.age !== 'string' || !VALID_AGES.has(entry.age)) return null
    age = entry.age as VoiceAge
  }

  const aliases: string[] = []
  if (Array.isArray(entry.aliases)) {
    for (const item of entry.aliases) {
      if (aliases.length >= MAX_ALIASES) break
      if (typeof item !== 'string') continue
      const normalized = normalizeText(item)
      if (normalized.length > 0 && normalized.length <= MAX_NAME_LENGTH) {
        aliases.push(normalized)
      }
    }
  }

  return { name, aliases, gender, age }
}

/**
 * Parses and validates a voice glossary (JSON string or object).
 * Returns null if the root object or JSON is malformed.
 */
export function parseGlossary(raw: unknown): Glossary | null {
  let data: unknown = raw
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw)
    } catch {
      return null
    }
  }

  if (!data || typeof data !== 'object') return null
  const root = data as Record<string, unknown>
  if (root.version !== 1 || !Array.isArray(root.characters)) return null

  const characters: GlossaryCharacter[] = []
  for (const item of root.characters) {
    if (characters.length >= MAX_CHARACTERS) break
    const parsed = parseCharacter(item)
    if (parsed) characters.push(parsed)
  }

  return { version: 1, characters }
}

/**
 * Matches a speaker string (after trim + Unicode NFC) against canonical names
 * or aliases, returning the canonical character entry or null.
 */
export function resolveCharacter(
  glossary: Glossary | null,
  speaker: string | undefined,
): GlossaryCharacter | null {
  if (!glossary || !speaker) return null
  const target = normalizeText(speaker)
  if (!target) return null

  for (const character of glossary.characters) {
    if (character.name === target || character.aliases.includes(target)) {
      return character
    }
  }
  return null
}

export interface LoadBookGlossaryOpts {
  slug: string
  db?: AppDB
  readEmbeddedText?: () => Promise<string | null>
  fetchR2Text?: () => Promise<string | null>
  now?: () => number
}

/**
 * Loads a book's voice glossary using ADR 0016 embedded-first precedence:
 * 1. Embedded EPUB `voice_glossary.json` via `readEmbeddedText()` (offline-first).
 * 2. Cached `tts.glossary.<slug>` (24h TTL) or R2 `books/<slug>/voice_glossary.json`.
 * 3. Falls back to stale cache if offline, or `null` on 404/malformed.
 */
export async function loadBookGlossary(opts: LoadBookGlossaryOpts): Promise<Glossary | null> {
  const { slug, db, readEmbeddedText, fetchR2Text } = opts
  const now = opts.now ?? Date.now

  if (readEmbeddedText) {
    try {
      const embeddedRaw = await readEmbeddedText()
      if (embeddedRaw !== null) {
        const embedded = parseGlossary(embeddedRaw)
        if (embedded) return embedded
      }
    } catch {
      // Ignore embedded read errors and fall back to R2/cache.
    }
  }

  const key = glossarySettingKey(slug)
  let stored: StoredGlossary | null = null
  if (db) {
    const row = await db.settings.get(key)
    stored = (row?.value as StoredGlossary | undefined) ?? null
    if (stored && now() - stored.fetchedAt < GLOSSARY_TTL_MS) {
      return stored.body ? parseGlossary(stored.body) : null
    }
  }

  if (fetchR2Text) {
    try {
      const r2Raw = await fetchR2Text()
      if (r2Raw === null) {
        if (db) {
          await db.settings.put({ key, value: { body: null, fetchedAt: now() }, updatedAt: now() })
        }
        return null
      }
      const parsed = parseGlossary(r2Raw)
      if (parsed) {
        if (db) {
          await db.settings.put({ key, value: { body: parsed, fetchedAt: now() }, updatedAt: now() })
        }
        return parsed
      }
    } catch {
      // Offline or network error: fall back to stale stored copy if available.
    }
  }

  return stored?.body ? parseGlossary(stored.body) : null
}
