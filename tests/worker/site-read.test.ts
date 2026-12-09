import { describe, expect, it } from 'vitest'
import { FakeD1 } from './fake-d1'
import { RETAIN_DAYS, resolveSiteRange, siteStore, type SiteRow } from '../../worker/src/tally'

// Fixed clock: 2026-12-08 12:00 UTC = 2026-12-08 19:00 in Vietnam.
const NOW = Date.parse('2026-12-08T12:00:00Z')

function row(day: string, event: string, book: string, dim: string, n: number): SiteRow {
  return { day, event, book, dim, n }
}

async function seeded(rows: SiteRow[]): Promise<FakeD1> {
  const db = new FakeD1()
  await siteStore(db).add(rows, NOW)
  return db
}

describe('resolveSiteRange', () => {
  it('worker.admin.site-stats.defaults: to is Vietnam today, from is 29 days before, prev is the 30 days before that', () => {
    const r = resolveSiteRange({}, NOW)
    expect(r).toEqual({
      from: '2026-11-09',
      to: '2026-12-08',
      prevFrom: '2026-10-10',
      cohortTo: '2026-12-08',
      prev: { from: '2026-10-10', to: '2026-11-08' },
      retainedFrom: '2025-12-08',
    })
  })

  it('worker.admin.site-stats.clamp: from older than retention is clamped to retainedFrom and prev is null', () => {
    const r = resolveSiteRange({ from: '2025-11-03', to: '2026-12-08' }, NOW)
    expect(r).not.toBe('bad')
    if (r === 'bad') return
    expect(r.from).toBe('2025-12-08')
    expect(r.retainedFrom).toBe('2025-12-08')
    expect(r.prev).toBeNull()
  })

  it('worker.admin.site-stats.bad-range: from after to, span over 366 days, to before retention, bad date are rejected', () => {
    expect(resolveSiteRange({ from: '2026-12-02', to: '2026-12-01' }, NOW)).toBe('bad')
    expect(resolveSiteRange({ from: '2026-01-01', to: '2027-01-02' }, NOW)).toBe('bad')
    expect(resolveSiteRange({ from: '2025-11-01', to: '2025-12-07' }, NOW)).toBe('bad')
    expect(resolveSiteRange({ from: '2026-13-01', to: '2026-12-08' }, NOW)).toBe('bad')
    expect(resolveSiteRange({ to: 'today' }, NOW)).toBe('bad')
  })

  it('worker.admin.site-stats.bad-range: a 366-day span at the retention edge is accepted', () => {
    const r = resolveSiteRange({ from: '2025-12-08', to: '2026-12-08' }, NOW)
    expect(r).not.toBe('bad')
    if (r === 'bad') return
    expect(r.prev).toBeNull()
  })

  it('worker.admin.site-stats.defaults: the retention window is RETAIN_DAYS back from Vietnam today', () => {
    expect(RETAIN_DAYS).toBe(365)
  })
})

describe('siteStore.read', () => {
  const rows: SiteRow[] = [
    row('2026-10-01', 'pv', '', 'library', 99), // before prev: only firstDay sees it
    row('2026-10-10', 'pv', '', 'library', 5), // prev period
    row('2026-11-02', 'user.week', '', '2026-W40', 50), // before monday(from): not a cohort row
    row('2026-11-09', 'pv', '', 'library', 3),
    row('2026-11-09', 'pv', '', 'book', 2),
    row('2026-11-09', 'open', 'alpha', '', 4),
    row('2026-11-09', 'open', 'beta', '', 1),
    row('2026-12-01', 'open', 'alpha', '', 2),
    row('2026-12-01', 'open.fail', 'alpha', 'offline', 1),
    row('2026-12-01', 'user.week', '', '2026-W40', 7),
    row('2026-12-02', 'app.error', '', '', 2),
    row('2026-12-05', 'user.week', '', '2026-W49', 1),
  ]

  it('worker.admin.site-stats.body: days sums over books for prev plus range, books excludes site-wide rows, cohorts holds user.week only', async () => {
    const db = await seeded(rows)
    const range = resolveSiteRange({ from: '2026-11-09', to: '2026-12-08' }, NOW)
    if (range === 'bad') throw new Error('range should be accepted')
    const body = await siteStore(db).read(range)

    expect(body).toMatchObject({
      from: '2026-11-09',
      to: '2026-12-08',
      retainedFrom: '2025-12-08',
      firstDay: '2026-10-01',
      prev: { from: '2026-10-10', to: '2026-11-08' },
    })
    expect(body.days).toHaveLength(10)
    expect(body.days).toEqual(
      expect.arrayContaining([
        { day: '2026-10-10', event: 'pv', dim: 'library', n: 5 },
        { day: '2026-11-02', event: 'user.week', dim: '2026-W40', n: 50 },
        { day: '2026-11-09', event: 'pv', dim: 'library', n: 3 },
        { day: '2026-11-09', event: 'pv', dim: 'book', n: 2 },
        { day: '2026-11-09', event: 'open', dim: '', n: 5 },
        { day: '2026-12-01', event: 'open', dim: '', n: 2 },
        { day: '2026-12-01', event: 'open.fail', dim: 'offline', n: 1 },
        { day: '2026-12-01', event: 'user.week', dim: '2026-W40', n: 7 },
        { day: '2026-12-02', event: 'app.error', dim: '', n: 2 },
        { day: '2026-12-05', event: 'user.week', dim: '2026-W49', n: 1 },
      ]),
    )
    expect(body.days.some((d) => d.day === '2026-10-01')).toBe(false)

    expect(body.books).toHaveLength(3)
    expect(body.books).toEqual(
      expect.arrayContaining([
        { book: 'alpha', event: 'open', dim: '', n: 6 },
        { book: 'beta', event: 'open', dim: '', n: 1 },
        { book: 'alpha', event: 'open.fail', dim: 'offline', n: 1 },
      ]),
    )

    expect(body.cohorts).toHaveLength(2)
    expect(body.cohorts).toEqual(
      expect.arrayContaining([
        { day: '2026-12-01', cohort: '2026-W40', n: 7 },
        { day: '2026-12-05', cohort: '2026-W49', n: 1 },
      ]),
    )
  })

  it('worker.admin.site-stats.body: the four contract queries run in one db.batch', async () => {
    const db = await seeded(rows)
    const range = resolveSiteRange({ from: '2026-11-09', to: '2026-12-08' }, NOW)
    if (range === 'bad') throw new Error('range should be accepted')
    const before = db.batchCount
    await siteStore(db).read(range)
    expect(db.batchCount - before).toBe(1)
  })

  it('worker.admin.site-stats.body: an empty table gives null firstDay and empty lists', async () => {
    const db = new FakeD1()
    const range = resolveSiteRange({ from: '2026-11-09', to: '2026-12-08' }, NOW)
    if (range === 'bad') throw new Error('range should be accepted')
    const body = await siteStore(db).read(range)
    expect(body).toEqual({
      from: '2026-11-09',
      to: '2026-12-08',
      retainedFrom: '2025-12-08',
      firstDay: null,
      prev: { from: '2026-10-10', to: '2026-11-08' },
      days: [],
      books: [],
      cohorts: [],
      hours: [],
      terms: [],
      listens: [],
      openFailDetails: [],
    })
  })

  it('worker.admin.site-stats.body (days window): a short range reads from the first day of the month of to, so MAU of that month is complete', async () => {
    const db = await seeded([
      row('2026-11-30', 'user.month', '', '', 9), // previous month: outside the window
      row('2026-12-01', 'user.month', '', '', 4), // first day of the month of to: inside
      row('2026-12-07', 'user.month', '', '', 2),
    ])
    const range = resolveSiteRange({ from: '2026-12-06', to: '2026-12-08' }, NOW)
    if (range === 'bad') throw new Error('range should be accepted')
    const body = await siteStore(db).read(range)
    expect(body.from).toBe('2026-12-06')
    expect(body.to).toBe('2026-12-08')
    expect(body.prev).toEqual({ from: '2026-12-03', to: '2026-12-05' })
    expect(body.days).toEqual(
      expect.arrayContaining([
        { day: '2026-12-01', event: 'user.month', dim: '', n: 4 },
        { day: '2026-12-07', event: 'user.month', dim: '', n: 2 },
      ]),
    )
    expect(body.days.some((d) => d.day === '2026-11-30')).toBe(false)
  })

  it('worker.admin.site-stats.body (days window): the days lower bound never goes below retainedFrom', async () => {
    const db = await seeded([
      row('2025-12-07', 'user.month', '', '', 4), // before retainedFrom: outside the read
      row('2025-12-08', 'user.month', '', '', 6),
    ])
    const range = resolveSiteRange({ from: '2025-12-09', to: '2025-12-10' }, NOW)
    if (range === 'bad') throw new Error('range should be accepted')
    expect(range.retainedFrom).toBe('2025-12-08')
    const body = await siteStore(db).read(range)
    expect(body.days).toEqual([{ day: '2025-12-08', event: 'user.month', dim: '', n: 6 }])
  })

  it('worker.admin.site-stats.clamp: a clamped range with prev null reads from retainedFrom', async () => {
    const db = await seeded([
      row('2025-12-07', 'pv', '', 'library', 4), // before retainedFrom: outside the read
      row('2025-12-08', 'pv', '', 'library', 6),
    ])
    const range = resolveSiteRange({ from: '2025-11-03', to: '2026-12-08' }, NOW)
    if (range === 'bad') throw new Error('range should be accepted')
    const body = await siteStore(db).read(range)
    expect(body.from).toBe('2025-12-08')
    expect(body.prev).toBeNull()
    expect(body.days).toEqual([{ day: '2025-12-08', event: 'pv', dim: 'library', n: 6 }])
  })

  it('open.fail.detail rows are returned in openFailDetails and excluded from days and books', async () => {
    const db = await seeded([
      row('2026-12-01', 'open.fail', 'alpha', 'corrupt', 2),
      row('2026-12-01', 'open.fail.detail', 'alpha', 'parse:Error:Invalid zip', 2),
      row('2026-12-02', 'open.fail.detail', 'alpha', 'parse:Error:Invalid zip', 3),
      row('2026-12-02', 'open.fail.detail', 'beta', 'adapter:TypeError:boom', 1),
    ])
    const range = resolveSiteRange({ from: '2026-11-09', to: '2026-12-08' }, NOW)
    if (range === 'bad') throw new Error('range should be accepted')
    const body = await siteStore(db).read(range)
    expect(body.days).toEqual([{ day: '2026-12-01', event: 'open.fail', dim: 'corrupt', n: 2 }])
    expect(body.books).toEqual([{ book: 'alpha', event: 'open.fail', dim: 'corrupt', n: 2 }])
    expect(body.openFailDetails).toEqual([
      { book: 'alpha', detail: 'parse:Error:Invalid zip', n: 5 },
      { book: 'beta', detail: 'adapter:TypeError:boom', n: 1 },
    ])
  })
})
