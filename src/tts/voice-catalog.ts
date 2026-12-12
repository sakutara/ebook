import { genreKey } from '../domain/genre'

export type VoiceRole = 'narrator' | 'dialogue'
export type VoiceGender = 'male' | 'female'
export type VoiceAge = 'young' | 'old'

export interface VoiceEntry {
  /** /^[a-z0-9-]{1,40}$/, unique, stable (ascii slug of the preset name). */
  id: string
  /** The port's preset name; must exist in the vendored voices list. */
  preset: string
  gender: VoiceGender
  age: VoiceAge
  /** Non-empty, no duplicates. */
  roles: VoiceRole[]
}

/** The catalog file as published to R2 (`tts/voice-catalog.json`). */
export interface VoiceCatalogV1 {
  version: 1
  updatedAt: string
  model: 'vieneu-v3-turbo'
  /** Absent means 'on'. */
  rollout?: 'beta' | 'on'
  /** 1..100 entries. */
  voices: VoiceEntry[]
  /** genre (canonical name) → voice id. */
  narrators: { default: string; genres: Record<string, string> }
}

export interface VoiceCatalog extends VoiceCatalogV1 {
  source: 'r2' | 'stored' | 'builtin'
}

const MODEL = 'vieneu-v3-turbo'
const ID_PATTERN = /^[a-z0-9-]{1,40}$/
const ROLLOUTS = ['beta', 'on'] as const
const GENDERS = ['male', 'female'] as const
const AGES = ['young', 'old'] as const
const ROLES = ['narrator', 'dialogue'] as const
const MAX_VOICES = 100

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (list as readonly string[]).includes(value)
}

/** One voice entry, or null when any of its fields is bad. */
function parseVoice(raw: unknown, presets: ReadonlySet<string>): VoiceEntry | null {
  if (!isRecord(raw)) return null
  const { id, preset, gender, age, roles } = raw
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) return null
  if (typeof preset !== 'string' || !presets.has(preset)) return null
  if (!isOneOf(GENDERS, gender) || !isOneOf(AGES, age)) return null
  if (!Array.isArray(roles) || roles.length === 0) return null
  const parsedRoles: VoiceRole[] = []
  for (const role of roles) {
    if (!isOneOf(ROLES, role) || parsedRoles.includes(role)) return null
    parsedRoles.push(role)
  }
  return { id, preset, gender, age, roles: parsedRoles }
}

/**
 * Validates a catalog file. Item-level drop, file-level fallback: a bad voice or genre is
 * dropped, a bad file gives null (the caller then uses the stored copy, then the built-in).
 */
export function parseVoiceCatalog(raw: unknown, presets: ReadonlySet<string>): VoiceCatalogV1 | null {
  if (!isRecord(raw)) return null
  if (raw.version !== 1 || raw.model !== MODEL) return null
  if (typeof raw.updatedAt !== 'string') return null
  if (raw.rollout !== undefined && !isOneOf(ROLLOUTS, raw.rollout)) return null
  if (!Array.isArray(raw.voices) || raw.voices.length < 1 || raw.voices.length > MAX_VOICES) return null

  const voices: VoiceEntry[] = []
  const seenIds = new Set<string>()
  for (const item of raw.voices as unknown[]) {
    const voice = parseVoice(item, presets)
    if (voice === null || seenIds.has(voice.id)) continue
    seenIds.add(voice.id)
    voices.push(voice)
  }

  const isNarrator = (id: unknown): id is string =>
    typeof id === 'string' && voices.some((v) => v.id === id && v.roles.includes('narrator'))

  const narrators = isRecord(raw.narrators) ? raw.narrators : {}
  const rawGenres = isRecord(narrators.genres) ? narrators.genres : {}
  const genres: Record<string, string> = {}
  const seenKeys = new Set<string>()
  for (const [genre, voiceId] of Object.entries(rawGenres)) {
    if (!isNarrator(voiceId)) continue
    const key = genreKey(genre)
    if (seenKeys.has(key)) continue
    seenKeys.add(key)
    genres[genre] = voiceId
  }

  const firstNarrator = voices.find((v) => v.roles.includes('narrator'))
  const defaultNarrator = isNarrator(narrators.default) ? narrators.default : firstNarrator?.id
  if (defaultNarrator === undefined) return null

  const result: VoiceCatalogV1 = {
    version: 1,
    updatedAt: raw.updatedAt,
    model: MODEL,
    voices,
    narrators: { default: defaultNarrator, genres },
  }
  if (raw.rollout !== undefined && isOneOf(ROLLOUTS, raw.rollout)) result.rollout = raw.rollout
  return result
}

/** The narrator of the first of the book's genres (book order) that the catalog maps; else the default. */
export function narratorFor(cat: VoiceCatalog, genres: string[]): string {
  const mapped = new Map<string, string>()
  for (const [genre, voiceId] of Object.entries(cat.narrators.genres)) {
    mapped.set(genreKey(genre), voiceId)
  }
  for (const genre of genres) {
    const voiceId = mapped.get(genreKey(genre))
    if (voiceId !== undefined) return voiceId
  }
  return cat.narrators.default
}

/** Ids of the dialogue voices of a gender (and age, when given), in catalog order. */
export function dialoguePool(cat: VoiceCatalog, gender: VoiceGender, age?: VoiceAge): string[] {
  return cat.voices
    .filter((v) => v.roles.includes('dialogue') && v.gender === gender && (age === undefined || v.age === age))
    .map((v) => v.id)
}
