import { describe, expect, it } from 'vitest'
import { summarizeSite } from '../../deployer/src/site-summary'
import type { SiteCohortRow, SiteDayRow, SiteStatsBody } from '../../deployer/src/types'

function day(d: string, event: string, n: number, dim = ''): SiteDayRow {
  return { day: d, event, dim, n }
}

function cohort(d: string, c: string, n: number): SiteCohortRow {
  return { day: d, cohort: c, n }
}

function body(over: Partial<SiteStatsBody> = {}): SiteStatsBody {
  return {
    from: '2026-12-01',
    to: '2026-12-03',
    retainedFrom: '2025-12-08',
    firstDay: '2025-12-08',
    prev: null,
    days: [],
    books: [],
    cohorts: [],
    hours: [],
    terms: [],
    listens: [],
    ...over,
  }
}

const NO_TITLES = new Map<string, string>()

describe('site-analytics.users.tiles', () => {
  it('site-analytics.users.tiles DAU is user.active on the range end day', () => {
    const s = summarizeSite(
      body({
        days: [
          day('2026-12-03', 'user.active', 420),
          day('2026-12-02', 'user.active', 999),
        ],
      }),
      NO_TITLES,
      '2026-12-03',
    )
    expect(s.users.dau).toBe(420)
  })

  it('site-analytics.users.tiles WAU sums user.week over all dims in the ISO week containing to', () => {
    // 2026-12-03 is a Thursday: ISO week 2026-W49 is Mon 11-30 .. Sun 12-06.
    const s = summarizeSite(
      body({
        cohorts: [
          cohort('2026-11-30', '2026-W45', 600),
          cohort('2026-12-02', '2026-W49', 700),
          cohort('2026-12-02', '2026-W45', 330),
          cohort('2026-11-29', '2026-W45', 5000), // Sunday of W48: other week
        ],
      }),
      NO_TITLES,
      '2026-12-03',
    )
    expect(s.users.wau).toBe(600 + 700 + 330)
  })

  it('site-analytics.users.tiles MAU sums user.month over the calendar month containing to', () => {
    const s = summarizeSite(
      body({
        days: [
          day('2026-12-01', 'user.month', 1000),
          day('2026-12-03', 'user.month', 3900),
          day('2026-11-30', 'user.month', 7777),
        ],
      }),
      NO_TITLES,
      '2026-12-03',
    )
    expect(s.users.mau).toBe(4900)
  })

  it('site-analytics.users.tiles newShare is user.new / DAU on the range end day, null when DAU is 0', () => {
    const withUsers = summarizeSite(
      body({
        days: [
          day('2026-12-03', 'user.active', 400),
          day('2026-12-03', 'user.new', 100),
        ],
      }),
      NO_TITLES,
      '2026-12-03',
    )
    expect(withUsers.users.newShare).toBe(0.25)

    const none = summarizeSite(body(), NO_TITLES, '2026-12-03')
    expect(none.users.newShare).toBeNull()
  })

  it('site-analytics.users.tiles daily has every day in [from, to] with new and returning = max(0, dau - new)', () => {
    const s = summarizeSite(
      body({
        from: '2026-12-01',
        to: '2026-12-03',
        days: [
          day('2026-12-01', 'user.active', 10),
          day('2026-12-01', 'user.new', 4),
          day('2026-12-03', 'user.active', 3),
          day('2026-12-03', 'user.new', 5), // new > dau → returning 0
          day('2026-11-30', 'user.active', 50), // outside range
        ],
      }),
      NO_TITLES,
      '2026-12-03',
    )
    expect(s.users.daily).toEqual([
      { day: '2026-12-01', new: 4, returning: 6 },
      { day: '2026-12-02', new: 0, returning: 0 },
      { day: '2026-12-03', new: 5, returning: 0 },
    ])
  })
})

describe('site-analytics.users.retention', () => {
  // Weeks: W45 = Mon 11-02 .. Sun 11-08, W46 = 11-09 .. 11-15, W47 = 11-16 .. 11-22.
  const today = '2026-11-18' // in W47, so W46 has ended and W47 has not

  it('site-analytics.users.retention cohort row shows size from its own week and "—" for weeks not ended', () => {
    const s = summarizeSite(
      body({
        from: '2026-11-16',
        to: '2026-11-18',
        cohorts: [
          cohort('2026-11-03', '2026-W45', 280),
          cohort('2026-11-10', '2026-W45', 112),
        ],
      }),
      NO_TITLES,
      today,
    )
    expect(s.cohorts).toEqual([
      { week: '2026-W45', size: 280, ret: { 1: 112 / 280, 2: null, 4: null, 8: null } },
    ])
  })

  it('site-analytics.users.retention ret stays null for weeks C+k that have not ended by today', () => {
    // Today is Wed 2026-11-18 (inside W47). Cohort W45 has rows, but W53 (k=8) has not ended.
    const s = summarizeSite(
      body({
        from: '2026-11-02',
        to: '2026-11-18',
        cohorts: [cohort('2026-11-03', '2026-W45', 10)],
      }),
      NO_TITLES,
      '2026-11-18',
    )
    expect(s.cohorts[0]!.ret[8]).toBeNull()
  })

  it('site-analytics.users.retention lists cohorts newest first and skips cohorts with size 0', () => {
    const s = summarizeSite(
      body({
        from: '2026-11-02',
        to: '2026-12-06',
        cohorts: [
          cohort('2026-11-03', '2026-W45', 20),
          cohort('2026-11-17', '2026-W47', 30),
          // W44 is not in the range: its own-week rows are absent, so size 0 → omitted
          cohort('2026-11-03', '2026-W44', 99),
        ],
      }),
      NO_TITLES,
      '2026-12-07',
    )
    expect(s.cohorts.map((c) => c.week)).toEqual(['2026-W47', '2026-W45'])
    expect(s.cohorts[0]!.size).toBe(30)
  })

  it('site-analytics.users.retention ret null when week C+k lies past the returned rows (to + 63)', () => {
    // to = Thu 2026-12-03 → rows end 2027-02-04. Cohort W50 (Mon 12-07) has own-week rows.
    // W58 (k=8) is Mon 2027-02-01 .. Sun 2027-02-07: ended by 2027-03-01 but partly past the rows.
    const s = summarizeSite(
      body({
        from: '2026-12-01',
        to: '2026-12-03',
        cohorts: [
          cohort('2026-12-08', '2026-W50', 50),
          cohort('2027-02-02', '2026-W50', 5),
        ],
      }),
      NO_TITLES,
      '2027-03-01',
    )
    // k=1,2,4 are ended and fully inside the rows (no returns there → 0); k=8 is cut by the rows end.
    expect(s.cohorts[0]!.ret).toEqual({ 1: 0, 2: 0, 4: 0, 8: null })
  })

  it('site-analytics.users.retention ret k counts user.week of the cohort in week C+k over size', () => {
    // W45 size 100. W46 (k=1) 40 → 0.4. W49 (k=4) 25 → 0.25. W53 (k=8) 10 → 0.1.
    const s = summarizeSite(
      body({
        from: '2026-11-02',
        to: '2027-01-10',
        cohorts: [
          cohort('2026-11-02', '2026-W45', 100),
          cohort('2026-11-10', '2026-W45', 40),
          cohort('2026-11-30', '2026-W45', 25),
          cohort('2026-12-29', '2026-W45', 10),
        ],
      }),
      NO_TITLES,
      '2027-02-01',
    )
    const c = s.cohorts.find((x) => x.week === '2026-W45')!
    // W47 (k=2) has ended by 2027-02-01 and has no returns in the data → 0, not "—".
    expect(c.ret).toEqual({ 1: 0.4, 2: 0, 4: 0.25, 8: 0.1 })
  })
})
