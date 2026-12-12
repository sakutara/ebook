import type { AppDB } from '../db/db'
import { narratorFor, type VoiceCatalog } from './voice-catalog'
import type { AudioPrefs } from './prefs'
import type { EngineName, Utterance } from './types'

/** Per-book voice choices, stored under `settings['audio.book.<slug>']` (device only). */
export interface BookVoicesV1 {
  v: 1
  /** Catalog voice id chosen by the reader; absent = genre default. */
  narrator?: string
  /** Glossary canonical name → voice id (character voices, P3; not handled here). */
  characters: Record<string, string>
  /** Character names whose voice the reader chose (P3; not handled here). */
  userSet: string[]
}

export interface VoiceContext {
  engine: EngineName
  prefs: AudioPrefs
  cat: VoiceCatalog
  book: BookVoicesV1
  genres: string[]
}

const EMPTY: BookVoicesV1 = { v: 1, characters: {}, userSet: [] }

export const bookVoicesKey = (slug: string): string => `audio.book.${slug}`

function clean(raw: unknown): BookVoicesV1 {
  const p = (raw ?? {}) as Partial<BookVoicesV1>
  const narrator = typeof p.narrator === 'string' && p.narrator !== '' ? p.narrator : undefined
  const characters: Record<string, string> = {}
  if (typeof p.characters === 'object' && p.characters !== null) {
    for (const [name, id] of Object.entries(p.characters)) if (typeof id === 'string') characters[name] = id
  }
  const userSet = Array.isArray(p.userSet) ? p.userSet.filter((n): n is string => typeof n === 'string') : []
  return narrator === undefined
    ? { v: 1, characters, userSet }
    : { v: 1, narrator, characters, userSet }
}

export async function loadBookVoices(db: AppDB, slug: string): Promise<BookVoicesV1> {
  const row = await db.settings.get(bookVoicesKey(slug))
  return row ? clean(row.value) : { ...EMPTY, characters: {}, userSet: [] }
}

/** Device preference, like the reader's and the audio prefs: no outbox op. */
export async function setBookNarrator(db: AppDB, slug: string, voiceId: string): Promise<void> {
  const cur = await loadBookVoices(db, slug)
  await db.settings.put({
    key: bookVoicesKey(slug),
    value: clean({ ...cur, narrator: voiceId }),
    updatedAt: Date.now(),
  })
}

/** "Về mặc định": removes the narrator choice only; other fields stay. */
export async function resetBookNarrator(db: AppDB, slug: string): Promise<void> {
  const cur = await loadBookVoices(db, slug)
  await db.settings.put({
    key: bookVoicesKey(slug),
    value: clean({ ...cur, narrator: undefined }),
    updatedAt: Date.now(),
  })
}

/** The voice the reader's settings pick for an utterance (TinyVoca and system engines). */
export function deviceVoiceFor(u: Utterance, prefs: AudioPrefs): string {
  return u.dialogue && prefs.dialogueVoice ? prefs.dialogueVoice : prefs.voice
}

/**
 * The voice for one utterance. Only Turbo (`vieneu`) reads the book's narrator; every other
 * engine gets exactly the reader's settings choice, and per-book data is not touched.
 */
export function voiceFor(u: Utterance, ctx: VoiceContext): string {
  if (ctx.engine !== 'vieneu') return deviceVoiceFor(u, ctx.prefs)
  const { narrator } = ctx.book
  if (narrator !== undefined && ctx.cat.voices.some((v) => v.id === narrator && v.roles.includes('narrator'))) {
    return narrator
  }
  return narratorFor(ctx.cat, ctx.genres)
}
