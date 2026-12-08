import { describe, expect, it } from 'vitest'
import { summarizeSite } from '../../deployer/src/site-summary'
import type { SiteDayRow, SiteStatsBody } from '../../deployer/src/types'

function day(d: string, event: string, dim: string, n: number): SiteDayRow {
  return { day: d, event, dim, n }
}

function body(over: Partial<SiteStatsBody> = {}): SiteStatsBody {
  return {
    from: '2026-12-01',
    to: '2026-12-03',
    retainedFrom: '2025-12-08',
    firstDay: '2025-12-08',
    prev: { from: '2026-11-28', to: '2026-11-30' },
    days: [],
    books: [],
    cohorts: [],
    hours: [],
    terms: [],
    listens: [],
    ...over,
  }
}

describe('site-analytics.p2.by-hour', () => {
  it('site-analytics.p2.by-hour byHour has 24 entries, each Σ pv.hour over the range ÷ days in range', () => {
    // Range 2026-12-01..2026-12-03 = 3 days.
    const b = body({
      hours: [
        { wd: 2, hour: '09', n: 20 },
        { wd: 3, hour: '09', n: 10 },
        { wd: 0, hour: '23', n: 6 },
      ],
    })
    const { byHour } = summarizeSite(b, new Map(), '2026-12-08').time
    expect(byHour).toHaveLength(24)
    expect(byHour[0]).toEqual({ hour: '00', avg: 0 })
    expect(byHour[9]).toEqual({ hour: '09', avg: 10 })
    expect(byHour[23]).toEqual({ hour: '23', avg: 2 })
    expect(byHour.map((r) => r.hour)).toEqual(Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0')))
  })

  it('site-analytics.p2.by-hour pv.hour rows never double-count into totals or series', () => {
    const plain = body({ days: [day('2026-12-01', 'pv', 'library', 4)] })
    const withHour = body({
      days: [day('2026-12-01', 'pv', 'library', 4), day('2026-12-01', 'pv.hour', '09', 50)],
    })
    const a = summarizeSite(plain, new Map(), '2026-12-08')
    const b = summarizeSite(withHour, new Map(), '2026-12-08')
    expect(b.totals).toEqual(a.totals)
    expect(b.funnel).toEqual(a.funnel)
    expect(b.series).toEqual(a.series)
    expect(b.totals.pv).toBe(4)
  })
})

describe('site-analytics.p2.by-weekday', () => {
  it('site-analytics.p2.by-weekday byWeekday is Monday first with labels T2…CN', () => {
    const s = summarizeSite(body(), new Map(), '2026-12-08')
    expect(s.time.byWeekday.map((r) => [r.wd, r.label])).toEqual([
      [1, 'T2'],
      [2, 'T3'],
      [3, 'T4'],
      [4, 'T5'],
      [5, 'T6'],
      [6, 'T7'],
      [0, 'CN'],
    ])
  })

  it('site-analytics.p2.by-weekday two Mondays with 400 and 420 page views give T2 avg 410 over a 10-day range', () => {
    // 2026-11-30 is a Monday; range 11-30..12-09 has two Mondays (11-30, 12-07).
    const b = body({
      from: '2026-11-30',
      to: '2026-12-09',
      days: [
        day('2026-11-30', 'pv', 'library', 400),
        day('2026-12-07', 'pv', 'library', 420),
        day('2026-12-01', 'pv', 'library', 10),
        day('2026-12-08', 'pv', 'library', 30),
        day('2026-12-02', 'pv', 'library', 5),
        day('2026-12-09', 'pv', 'library', 7),
        day('2026-12-03', 'pv', 'library', 3),
        day('2026-12-04', 'pv', 'library', 2),
        day('2026-12-05', 'pv', 'library', 1),
        day('2026-12-06', 'pv', 'library', 0),
      ],
    })
    const { byWeekday } = summarizeSite(b, new Map(), '2026-12-10').time
    const avg = Object.fromEntries(byWeekday.map((r) => [r.label, r.avg]))
    expect(avg.T2).toBe(410)
    // Uneven range: Tuesday has 2 days (12-01 and 12-08), Wednesday 2 (12-02 and 12-09),
    // Thursday, Friday, Saturday and Sunday 1 each.
    expect(avg.T3).toBe(20) // (10 + 30) / 2
    expect(avg.T4).toBe(6) // (5 + 7) / 2
    expect(avg.T5).toBe(3)
    expect(avg.T6).toBe(2)
    expect(avg.T7).toBe(1)
    expect(avg.CN).toBe(0)
  })

  it('site-analytics.p2.by-weekday a weekday absent from a short range gives avg 0 without dividing by zero', () => {
    // 2026-12-01 (Tue) .. 2026-12-03 (Thu): no Monday in range.
    const b = body({ days: [day('2026-12-01', 'pv', '', 8)] })
    const { byWeekday } = summarizeSite(b, new Map(), '2026-12-08').time
    expect(byWeekday.find((r) => r.label === 'T2')).toEqual({ wd: 1, label: 'T2', avg: 0 })
    expect(byWeekday.find((r) => r.label === 'T3')).toEqual({ wd: 2, label: 'T3', avg: 8 })
  })
})
