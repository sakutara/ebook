import type { AppDB } from '../db/db'
import { dialoguePool, narratorFor, type VoiceCatalog } from './voice-catalog'
import { resolveCharacter, type Glossary } from './glossary'
import type { AudioPrefs, HqDialogueGroup } from './prefs'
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
  glossary?: Glossary | null
  /**
   * Battery saver in force (the reader turned it on and the built-in voice is ready): narration
   * goes to the built-in voice, only dialogue is voiced by Turbo.
   */
  saver?: boolean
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
 * The voice for one utterance. Only Turbo (`vieneu`) reads the book's narrator and
 * per-character voices; every other engine gets the reader's settings choice.
 */
export function voiceFor(u: Utterance, ctx: VoiceContext): string {
  if (ctx.engine !== 'vieneu') return deviceVoiceFor(u, ctx.prefs)
  if (ctx.saver && !u.dialogue && !u.speaker) return deviceVoiceFor(u, ctx.prefs)

  if (u.speaker && ctx.glossary) {
    const char = resolveCharacter(ctx.glossary, u.speaker)
    if (char) {
      const assigned = ctx.book.characters[char.name]
      // 1. Manual per-book character override
      if (ctx.book.userSet.includes(char.name) && assigned && ctx.cat.voices.some((v) => v.id === assigned)) {
        return assigned
      }
      // 2. Global group override
      const groupKey = `${char.gender}_${char.age}` as HqDialogueGroup
      const globalVoice = ctx.prefs.hqDialogueVoices?.[groupKey]
      if (globalVoice && ctx.cat.voices.some((v) => v.id === globalVoice)) {
        return globalVoice
      }
      // 3. Auto-assigned per-character voice
      if (assigned && ctx.cat.voices.some((v) => v.id === assigned)) {
        return assigned
      }
    }
  }

  const { narrator } = ctx.book
  if (narrator !== undefined && ctx.cat.voices.some((v) => v.id === narrator && v.roles.includes('narrator'))) {
    return narrator
  }
  return narratorFor(ctx.cat, ctx.genres)
}

/** Assigns a character's voice manually and records it in `userSet`. */
export async function setCharacterVoice(
  db: AppDB,
  slug: string,
  characterName: string,
  voiceId: string,
): Promise<void> {
  const cur = await loadBookVoices(db, slug)
  const userSet = cur.userSet.includes(characterName) ? cur.userSet : [...cur.userSet, characterName]
  await db.settings.put({
    key: bookVoicesKey(slug),
    value: clean({ ...cur, characters: { ...cur.characters, [characterName]: voiceId }, userSet }),
    updatedAt: Date.now(),
  })
}

/** "Về mặc định": clears only manually chosen character voices (`userSet`) so they can be re-picked. */
export async function resetCharacterVoices(db: AppDB, slug: string): Promise<void> {
  const cur = await loadBookVoices(db, slug)
  if (cur.userSet.length === 0) return
  const characters = { ...cur.characters }
  for (const name of cur.userSet) {
    delete characters[name]
  }
  await db.settings.put({
    key: bookVoicesKey(slug),
    value: clean({ ...cur, characters, userSet: [] }),
    updatedAt: Date.now(),
  })
}

export interface AssignCharacterVoicesOpts {
  db: AppDB
  slug: string
  cat: VoiceCatalog
  glossary: Glossary
  genres: string[]
  rand?: () => number
}

/**
 * Assigns dialogue voices to glossary characters (sorted by name) that do not yet
 * have a valid voice in `cat`, preferring voices not used by the narrator or other characters.
 */
export async function assignCharacterVoices(opts: AssignCharacterVoicesOpts): Promise<BookVoicesV1> {
  const { db, slug, cat, glossary, genres } = opts
  const rand = opts.rand ?? Math.random
  const cur = await loadBookVoices(db, slug)

  const narratorId =
    cur.narrator !== undefined && cat.voices.some((v) => v.id === cur.narrator && v.roles.includes('narrator'))
      ? cur.narrator
      : narratorFor(cat, genres)

  const used = new Set<string>([narratorId])
  const validIds = new Set(cat.voices.map((v) => v.id))
  const sorted = [...glossary.characters].sort((a, b) => a.name.localeCompare(b.name))

  const nextCharacters: Record<string, string> = { ...cur.characters }
  let changed = false

  for (const char of sorted) {
    const existing = nextCharacters[char.name]
    if (existing && validIds.has(existing)) {
      used.add(existing)
    }
  }

  for (const char of sorted) {
    const existing = nextCharacters[char.name]
    if (existing && validIds.has(existing)) continue

    const pool = dialoguePool(cat, char.gender, char.age)
    if (pool.length === 0) continue

    const available = pool.filter((id) => !used.has(id))
    const candidates = available.length > 0 ? available : pool
    const idx = Math.min(candidates.length - 1, Math.floor(rand() * candidates.length))
    const picked = candidates[idx]
    nextCharacters[char.name] = picked
    used.add(picked)
    changed = true
  }

  const updated = clean({ ...cur, characters: nextCharacters })
  if (changed) {
    await db.settings.put({
      key: bookVoicesKey(slug),
      value: updated,
      updatedAt: Date.now(),
    })
  }
  return updated
}
