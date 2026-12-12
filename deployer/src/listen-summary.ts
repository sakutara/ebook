import type { ListenRow } from './types'

/** Pure summary of `GET /admin/listen-stats` rows (design contract F). */
export interface ListenSummary {
  totals: {
    sessions: number
    minutes: number
    /** Share of sessions with music on; 0 when there are no sessions. */
    musicRatio: number
    /** Share of sessions with a jingle on; 0 when there are no sessions. */
    jingleRatio: number
    engines: Record<'tinyvoca' | 'system' | 'vieneu', number>
  }
  /** Every day of the range (or first..last row day when no range), zero-filled. */
  perDay: { day: string; sessions: number; minutes: number }[]
  /** Top 10 books by minutes desc, ties by sessions desc, then slug asc. */
  topBooks: { book: string; title: string | null; sessions: number; minutes: number }[]
}

const TOP_N = 10

function nextDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/** `range` (the response's from/to) zero-fills the whole window; without it only first..last row day. */
export function summarize(rows: ListenRow[], titles: Map<string, string>, range?: { from: string; to: string }): ListenSummary {
  let sessions = 0
  let minutes = 0
  let musicSessions = 0
  let jingleSessions = 0
  const engines: Record<'tinyvoca' | 'system' | 'vieneu', number> = { tinyvoca: 0, system: 0, vieneu: 0 }
  const byDay = new Map<string, { sessions: number; minutes: number }>()
  const byBook = new Map<string, { sessions: number; minutes: number }>()

  for (const r of rows) {
    sessions += r.sessions
    minutes += r.minutes
    if (r.music === 1) musicSessions += r.sessions
    if (r.jingle === 1) jingleSessions += r.sessions
    engines[r.engine] += r.sessions

    const d = byDay.get(r.day) ?? { sessions: 0, minutes: 0 }
    d.sessions += r.sessions
    d.minutes += r.minutes
    byDay.set(r.day, d)

    const b = byBook.get(r.book) ?? { sessions: 0, minutes: 0 }
    b.sessions += r.sessions
    b.minutes += r.minutes
    byBook.set(r.book, b)
  }

  const perDay: ListenSummary['perDay'] = []
  const days = [...byDay.keys()].sort()
  const first = range?.from ?? days[0]
  const last = range?.to ?? days[days.length - 1]
  if (first !== undefined && last !== undefined) {
    for (let day = first; day <= last; day = nextDay(day)) {
      const d = byDay.get(day)
      perDay.push({ day, sessions: d?.sessions ?? 0, minutes: d?.minutes ?? 0 })
    }
  }

  const topBooks = [...byBook.entries()]
    .sort(([slugA, a], [slugB, b]) => b.minutes - a.minutes || b.sessions - a.sessions || (slugA < slugB ? -1 : slugA > slugB ? 1 : 0))
    .slice(0, TOP_N)
    .map(([book, v]) => ({ book, title: titles.get(book) ?? null, sessions: v.sessions, minutes: v.minutes }))

  return {
    totals: {
      sessions,
      minutes,
      musicRatio: sessions === 0 ? 0 : musicSessions / sessions,
      jingleRatio: sessions === 0 ? 0 : jingleSessions / sessions,
      engines,
    },
    perDay,
    topBooks,
  }
}
