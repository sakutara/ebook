import { isSlug } from '../domain/slug'

export type ListenEngine = 'tinyvoca' | 'system' | 'vieneu'

export interface ListenMeta {
  book: string
  engine: ListenEngine
  music: boolean
  jingle: boolean
}

export interface ListenRecord {
  book: string
  /** YYYY-MM-DD, device-local day of the first played moment. */
  day: string
  engine: ListenEngine
  /** 1..600. */
  minutes: number
  music: boolean
  jingle: boolean
}

export const MIN_PLAYED_MS = 30_000
export const MAX_PAUSE_MS = 10 * 60_000
export const MAX_MINUTES = 600

export interface ListenSession {
  /**
   * Audio is playing now. Returns the record of the open session if it was closed by a > 10 min pause
   * or by a change of engine (the new engine opens a new session), if it counted.
   */
  playing(now: number, meta: ListenMeta): ListenRecord | null
  /** Audio not playing (paused, loading, error). Idempotent. */
  halted(now: number): void
  /** Closes the session if halted for > MAX_PAUSE_MS. */
  tick(now: number): ListenRecord | null
  /** Ends the session (stop, end of book, leave, pagehide). Returns its record if it counted. */
  end(now: number): ListenRecord | null
}

interface Open {
  book: string
  day: string
  engine: ListenEngine
  music: boolean
  jingle: boolean
  playedMs: number
  /** Start of the current playing stretch, null while halted. */
  playingSince: number | null
  /** Moment of the current halt, null while playing. */
  haltedAt: number | null
}

function dayOf(ms: number): string {
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function openAt(now: number, localDay: (ms: number) => string, meta: ListenMeta): Open {
  return {
    book: meta.book,
    day: localDay(now),
    engine: meta.engine,
    music: meta.music,
    jingle: meta.jingle,
    playedMs: 0,
    playingSince: now,
    haltedAt: null,
  }
}

function accrue(s: Open, at: number): void {
  if (s.playingSince !== null) {
    s.playedMs += at - s.playingSince
    s.playingSince = null
  }
}

function recordOf(s: Open): ListenRecord | null {
  if (!isSlug(s.book) || s.playedMs < MIN_PLAYED_MS) return null
  return {
    book: s.book,
    day: s.day,
    engine: s.engine,
    minutes: Math.min(MAX_MINUTES, Math.ceil(s.playedMs / 60_000)),
    music: s.music,
    jingle: s.jingle,
  }
}

export function createListenSession(localDay: (ms: number) => string = dayOf): ListenSession {
  let cur: Open | null = null

  function close(s: Open): ListenRecord | null {
    cur = null
    return recordOf(s)
  }

  return {
    playing(now, meta) {
      const s = cur
      if (s === null) {
        cur = openAt(now, localDay, meta)
        return null
      }
      if (s.engine !== meta.engine) {
        // a new engine gets its own session and its own minutes
        accrue(s, now)
        const rec = close(s)
        cur = openAt(now, localDay, meta)
        return rec
      }
      if (s.haltedAt === null) {
        // already playing: only the flags are refreshed
        s.music ||= meta.music
        s.jingle ||= meta.jingle
        return null
      }
      if (now - s.haltedAt > MAX_PAUSE_MS) {
        const rec = close(s)
        cur = openAt(now, localDay, meta)
        return rec
      }
      s.haltedAt = null
      s.playingSince = now
      s.music ||= meta.music
      s.jingle ||= meta.jingle
      return null
    },

    halted(now) {
      const s = cur
      if (s === null || s.haltedAt !== null) return
      accrue(s, now)
      s.haltedAt = now
    },

    tick(now) {
      const s = cur
      if (s === null || s.haltedAt === null || now - s.haltedAt <= MAX_PAUSE_MS) return null
      return close(s)
    },

    end(now) {
      const s = cur
      if (s === null) return null
      accrue(s, now)
      return close(s)
    },
  }
}
