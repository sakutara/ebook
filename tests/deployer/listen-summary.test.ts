import { describe, expect, it } from 'vitest'
import { summarize } from '../../deployer/src/listen-summary'
import type { ListenRow } from '../../deployer/src/types'

function row(over: Partial<ListenRow> & Pick<ListenRow, 'day' | 'book'>): ListenRow {
  return { engine: 'tinyvoca', music: 0, jingle: 0, sessions: 1, minutes: 1, ...over }
}

describe('listen-stats.summary', () => {
  it('listen-stats.summary.totals sums sessions and minutes, ratios by sessions, engine split by sessions', () => {
    const rows: ListenRow[] = [
      row({ day: '2026-12-01', book: 'a', engine: 'tinyvoca', music: 1, jingle: 0, sessions: 3, minutes: 10 }),
      row({ day: '2026-12-01', book: 'b', engine: 'system', music: 0, jingle: 1, sessions: 1, minutes: 4 }),
      row({ day: '2026-12-02', book: 'a', engine: 'system', music: 1, jingle: 1, sessions: 2, minutes: 6 }),
    ]
    const s = summarize(rows, new Map())
    expect(s.totals.sessions).toBe(6)
    expect(s.totals.minutes).toBe(20)
    expect(s.totals.musicRatio).toBeCloseTo(5 / 6)
    expect(s.totals.jingleRatio).toBeCloseTo(3 / 6)
    expect(s.totals.engines).toEqual({ tinyvoca: 3, system: 3, vieneu: 0 })
  })

  it('listen-stats.summary.per-day zero-fills the whole requested range, also outside the first and last row day', () => {
    const rows = [row({ day: '2026-12-02', book: 'a', sessions: 1, minutes: 5 })]
    const r = summarize(rows, new Map(), { from: '2026-12-01', to: '2026-12-04' })
    expect(r.perDay).toEqual([
      { day: '2026-12-01', sessions: 0, minutes: 0 },
      { day: '2026-12-02', sessions: 1, minutes: 5 },
      { day: '2026-12-03', sessions: 0, minutes: 0 },
      { day: '2026-12-04', sessions: 0, minutes: 0 },
    ])
  })

  it('listen-stats.summary.per-day fills a day in the range with no rows with zeros', () => {
    const rows: ListenRow[] = [
      row({ day: '2026-12-01', book: 'a', sessions: 2, minutes: 5 }),
      row({ day: '2026-12-03', book: 'a', sessions: 1, minutes: 2 }),
      row({ day: '2026-12-01', book: 'b', sessions: 1, minutes: 3 }),
    ]
    const s = summarize(rows, new Map())
    expect(s.perDay).toEqual([
      { day: '2026-12-01', sessions: 3, minutes: 8 },
      { day: '2026-12-02', sessions: 0, minutes: 0 },
      { day: '2026-12-03', sessions: 1, minutes: 2 },
    ])
  })

  it('listen-stats.summary.top returns only the top 10 by minutes, ties sessions desc then slug, title null when unknown', () => {
    const rows: ListenRow[] = []
    // 12 books, minutes = 10 - i for i<10 (distinct), plus two books that tie
    for (let i = 0; i < 10; i++) rows.push(row({ day: '2026-12-01', book: `b${String(i).padStart(2, '0')}`, minutes: 20 - i, sessions: 1 }))
    rows.push(row({ day: '2026-12-01', book: 'zz', minutes: 1, sessions: 1 }))
    rows.push(row({ day: '2026-12-01', book: 'yy', minutes: 1, sessions: 2 }))
    rows.push(row({ day: '2026-12-02', book: 'b00', minutes: 0, sessions: 0 }))
    const titles = new Map([['b00', 'Bốn']])
    const s = summarize(rows, titles)
    expect(s.topBooks).toHaveLength(10)
    expect(s.topBooks[0]).toEqual({ book: 'b00', title: 'Bốn', sessions: 1, minutes: 20 })
    expect(s.topBooks[1]).toEqual({ book: 'b01', title: null, sessions: 1, minutes: 19 })
    expect(s.topBooks.map((b) => b.book)).not.toContain('zz')
    expect(s.topBooks.map((b) => b.book)).toContain('b09')
  })

  it('listen-stats.summary.top breaks minute ties by sessions desc, then slug asc', () => {
    const rows = [
      row({ day: '2026-12-01', book: 'c', minutes: 5, sessions: 1 }),
      row({ day: '2026-12-01', book: 'a', minutes: 5, sessions: 1 }),
      row({ day: '2026-12-01', book: 'b', minutes: 5, sessions: 4 }),
    ]
    expect(summarize(rows, new Map()).topBooks.map((b) => b.book)).toEqual(['b', 'a', 'c'])
  })

  it('listen-stats.summary.vieneu counts engine vieneu sessions in the engine split', () => {
    const rows: ListenRow[] = [
      row({ day: '2026-12-01', book: 'a', engine: 'vieneu', music: 0, jingle: 0, sessions: 4, minutes: 8 }),
      row({ day: '2026-12-01', book: 'b', engine: 'tinyvoca', music: 0, jingle: 0, sessions: 1, minutes: 2 }),
    ]
    const s = summarize(rows, new Map())
    expect(s.totals.engines).toEqual({ tinyvoca: 1, system: 0, vieneu: 4 })
  })

  it('listen-stats.summary.empty yields zero totals, ratios and engines, and no days or books', () => {
    const s = summarize([], new Map())
    expect(s.totals).toEqual({
      sessions: 0,
      minutes: 0,
      musicRatio: 0,
      jingleRatio: 0,
      engines: { tinyvoca: 0, system: 0, vieneu: 0 },
    })
    expect(s.perDay).toEqual([])
    expect(s.topBooks).toEqual([])
  })
})
