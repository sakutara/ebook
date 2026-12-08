import { describe, expect, it } from 'vitest'
import { FakeD1 } from './fake-d1'
import { listenStore } from '../../worker/src/listens'
import { resolveSiteRange, siteStore, type SiteRow } from '../../worker/src/tally'

// Fixed clock: 2026-12-08 12:00 UTC = 2026-12-08 19:00 in Vietnam (a Tuesday).
const NOW = Date.parse('2026-12-08T12:00:00Z')

function row(day: string, event: string, book: string, dim: string, n: number): SiteRow {
  return { day, event, book, dim, n }
}

async function seeded(rows: SiteRow[]): Promise<FakeD1> {
  const db = new FakeD1()
  await siteStore(db).add(rows, NOW)
  return db
}

function rangeOf(from: string, to: string) {
  const range = resolveSiteRange({ from, to }, NOW)
  if (range === 'bad') throw new Error('range should be accepted')
  return range
}

describe('siteStore.read (phase 2)', () => {
  it('worker.admin.site-stats.p2-hours: pv.hour sums by weekday (0 = Sunday) and hour over the range', async () => {
    // 2026-12-07 is a Monday (wd 1); 2026-12-06 is a Sunday (wd 0) and outside the range below.
    const db = await seeded([
      row('2026-12-07', 'pv.hour', '', '20', 3),
      row('2026-12-07', 'pv.hour', '', '21', 2),
      row('2026-12-07', 'pv.hour', '', '20', 4),
      row('2026-12-01', 'pv.hour', '', '09', 1), // Tuesday
      row('2026-11-30', 'pv.hour', '', '10', 9), // before from: excluded
    ])
    const body = await siteStore(db).read(rangeOf('2026-12-01', '2026-12-08'))

    expect(body.hours).toHaveLength(3)
    expect(body.hours).toEqual(
      expect.arrayContaining([
        { wd: 1, hour: '20', n: 7 },
        { wd: 1, hour: '21', n: 2 },
        { wd: 2, hour: '09', n: 1 },
      ]),
    )
  })

  it('worker.admin.site-stats.p2-terms: 120 distinct terms give 100 items ordered by count desc, then term asc', async () => {
    const rows: SiteRow[] = []
    for (let i = 0; i < 120; i++) {
      const term = `tu ${String(i).padStart(3, '0')}`
      // Counts 1..120 unique per term, so the top 100 are i = 20..119.
      rows.push(row('2026-12-03', 'search.zero', '', term, i + 1))
    }
    rows.push(row('2026-12-04', 'search.zero', '', 'tu 005', 1)) // adds to tu 005 (n=6)
    rows.push(row('2026-12-04', 'search.zero', '', '', 4)) // empty dim: never a term
    rows.push(row('2026-11-01', 'search.zero', '', 'tu cu', 999)) // before from: excluded
    const db = await seeded(rows)
    const body = await siteStore(db).read(rangeOf('2026-12-01', '2026-12-08'))

    expect(body.terms).toHaveLength(100)
    expect(body.terms[0]).toEqual({ term: 'tu 119', n: 120 })
    expect(body.terms[99]).toEqual({ term: 'tu 020', n: 21 })
    expect(body.terms.some((t) => t.term === '')).toBe(false)
    expect(body.terms.some((t) => t.term === 'tu cu')).toBe(false)
    // Count ties break by term ascending.
    const tie = await seeded([
      row('2026-12-03', 'search.zero', '', 'b tie', 2),
      row('2026-12-03', 'search.zero', '', 'a tie', 2),
    ])
    const tied = await siteStore(tie).read(rangeOf('2026-12-01', '2026-12-08'))
    expect(tied.terms).toEqual([
      { term: 'a tie', n: 2 },
      { term: 'b tie', n: 2 },
    ])
  })

  it('worker.admin.site-stats.p2-days: days has no pv.hour rows and one search.zero row per day with dim empty', async () => {
    const db = await seeded([
      row('2026-12-02', 'pv.hour', '', '08', 5),
      row('2026-12-02', 'pv', '', 'library', 2),
      row('2026-12-02', 'search.zero', '', 'tu khoa', 1),
      row('2026-12-02', 'search.zero', '', 'tu khac', 2),
      row('2026-12-02', 'search.zero', '', '', 4),
      row('2026-12-03', 'search.zero', '', 'tu moi', 1),
    ])
    const body = await siteStore(db).read(rangeOf('2026-12-01', '2026-12-08'))

    expect(body.days.some((d) => d.event === 'pv.hour')).toBe(false)
    expect(body.days.filter((d) => d.event === 'search.zero')).toEqual(
      expect.arrayContaining([
        { day: '2026-12-02', event: 'search.zero', dim: '', n: 7 },
        { day: '2026-12-03', event: 'search.zero', dim: '', n: 1 },
      ]),
    )
    expect(body.days.filter((d) => d.event === 'search.zero')).toHaveLength(2)
    expect(body.days).toContainEqual({ day: '2026-12-02', event: 'pv', dim: 'library', n: 2 })
  })

  it('worker.admin.site-stats.p2-listens: listens sums sessions by book over the range', async () => {
    const db = new FakeD1()
    await listenStore(db).add(
      [
        { day: '2026-12-02', book: 'alpha', engine: 'tinyvoca', music: 0, jingle: 0, sessions: 3, minutes: 9 },
        { day: '2026-12-05', book: 'alpha', engine: 'system', music: 1, jingle: 0, sessions: 2, minutes: 4 },
        { day: '2026-12-05', book: 'beta', engine: 'system', music: 0, jingle: 1, sessions: 1, minutes: 1 },
        { day: '2026-11-20', book: 'alpha', engine: 'system', music: 0, jingle: 0, sessions: 50, minutes: 1 },
      ],
      NOW,
    )
    const body = await siteStore(db).read(rangeOf('2026-12-01', '2026-12-08'))

    expect(body.listens).toHaveLength(2)
    expect(body.listens).toEqual(
      expect.arrayContaining([
        { book: 'alpha', sessions: 5 },
        { book: 'beta', sessions: 1 },
      ]),
    )
  })

  it('worker.admin.site-stats.p2-hours: the phase-2 queries still run in one db.batch', async () => {
    const db = await seeded([row('2026-12-07', 'pv.hour', '', '20', 1)])
    const before = db.batchCount
    await siteStore(db).read(rangeOf('2026-12-01', '2026-12-08'))
    expect(db.batchCount - before).toBe(1)
  })
})
