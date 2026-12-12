// Pure listen-session ingest for the book Worker (decision 0012). No Cloudflare globals: the D1
// binding is injected as a structural subset, so the same code runs under Vitest with a fake.
// Stores only day, book slug, engine, music/jingle flags and summed sessions and minutes.

import type { D1Like } from './counter'

/** Oldest accepted session day, in UTC days before today. */
export const LISTEN_DAY_PAST = 2
/** Latest accepted session day, in UTC days after today. */
export const LISTEN_DAY_FUTURE = 2

const MAX_SESSIONS = 50
const MAX_MINUTES = 600
const MAX_BOOK_LENGTH = 120
const BOOK_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 86_400_000

export interface D1BatchLike extends D1Like {
  batch(stmts: unknown[]): Promise<unknown>
}

export interface ListenRow {
  day: string
  book: string
  engine: 'tinyvoca' | 'system' | 'vieneu'
  music: 0 | 1
  jingle: 0 | 1
  sessions: number
  minutes: number
}

export interface ListenStore {
  /** Adds rows into listen_stats; rows with the same key are summed in one D1 batch. */
  add(rows: ListenRow[], nowMs: number): Promise<void>
  /** Rows with day in [from, to] (inclusive), ordered by day then book. */
  range(from: string, to: string): Promise<ListenRow[]>
}

const UPSERT_SQL =
  'INSERT INTO listen_stats (day, book_id, engine, music, jingle, sessions, minutes, updated_at) ' +
  'VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8) ' +
  'ON CONFLICT(day, book_id, engine, music, jingle) DO UPDATE SET ' +
  'sessions = sessions + excluded.sessions, minutes = minutes + excluded.minutes, ' +
  'updated_at = excluded.updated_at'
const RANGE_SQL =
  'SELECT day, book_id, engine, music, jingle, sessions, minutes FROM listen_stats ' +
  'WHERE day BETWEEN ?1 AND ?2 ORDER BY day, book_id'

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function utcTodayMs(nowMs: number): number {
  const d = new Date(nowMs)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
}

/** True when `day` is a real calendar date within the accepted window around the UTC date. */
function inDayWindow(day: string, nowMs: number): boolean {
  if (!DAY_RE.test(day)) return false
  const t = Date.parse(`${day}T00:00:00Z`)
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== day) return false
  const diff = Math.round((t - utcTodayMs(nowMs)) / DAY_MS)
  return diff >= -LISTEN_DAY_PAST && diff <= LISTEN_DAY_FUTURE
}

function toRow(item: unknown, nowMs: number): ListenRow | null {
  if (!isRecord(item)) return null
  const { book, day, engine, minutes, music, jingle } = item
  if (typeof book !== 'string' || book.length > MAX_BOOK_LENGTH || !BOOK_RE.test(book)) return null
  if (typeof day !== 'string' || !inDayWindow(day, nowMs)) return null
  if (engine !== 'tinyvoca' && engine !== 'system' && engine !== 'vieneu') return null
  if (typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES) {
    return null
  }
  if (typeof music !== 'boolean' || typeof jingle !== 'boolean') return null
  return {
    day,
    book,
    engine,
    music: music ? 1 : 0,
    jingle: jingle ? 1 : 0,
    sessions: 1,
    minutes,
  }
}

/**
 * Parses a `{ v, sessions }` body. 'bad' when the JSON, the shape or the item count (1..50) is
 * wrong; otherwise the valid items as rows and the number of invalid ones.
 */
export function parseListens(
  body: string,
  nowMs: number,
): { rows: ListenRow[]; rejected: number } | 'bad' {
  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    return 'bad'
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.sessions)) return 'bad'
  const items = parsed.sessions
  if (items.length < 1 || items.length > MAX_SESSIONS) return 'bad'

  const rows: ListenRow[] = []
  let rejected = 0
  for (const item of items) {
    const row = toRow(item, nowMs)
    if (row) rows.push(row)
    else rejected += 1
  }
  return { rows, rejected }
}

export function listenStore(db: D1BatchLike): ListenStore {
  return {
    async add(rows, nowMs) {
      const groups = new Map<string, ListenRow>()
      for (const r of rows) {
        const key = [r.day, r.book, r.engine, r.music, r.jingle].join('|')
        const g = groups.get(key)
        if (g) {
          g.sessions += r.sessions
          g.minutes += r.minutes
        } else {
          groups.set(key, { ...r })
        }
      }
      if (groups.size === 0) return
      const stmts = [...groups.values()].map((g) =>
        db
          .prepare(UPSERT_SQL)
          .bind(g.day, g.book, g.engine, g.music, g.jingle, g.sessions, g.minutes, nowMs),
      )
      await db.batch(stmts)
    },
    async range(from, to) {
      const { results } = await db
        .prepare(RANGE_SQL)
        .bind(from, to)
        .all<{
          day: string
          book_id: string
          engine: 'tinyvoca' | 'system' | 'vieneu'
          music: 0 | 1
          jingle: 0 | 1
          sessions: number
          minutes: number
        }>()
      return results.map((r) => ({
        day: r.day,
        book: r.book_id,
        engine: r.engine,
        music: r.music,
        jingle: r.jingle,
        sessions: r.sessions,
        minutes: r.minutes,
      }))
    },
  }
}
