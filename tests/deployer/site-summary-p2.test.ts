import { describe, expect, it } from 'vitest'
import { summarizeSite } from '../../deployer/src/site-summary'
import type { SiteDayRow, SiteStatsBody, SiteTermRow } from '../../deployer/src/types'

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

const TODAY = '2026-12-08'

describe('site-analytics.p2.device', () => {
  it('site-analytics.p2.device standaloneShare is Σ user.mode standalone ÷ Σ user.mode, offlineShare is Σ pv.offline ÷ Σ pv', () => {
    // Spec example: standalone 38, browser 62, pv 1000, pv.offline 60.
    const b = body({
      days: [
        day('2026-12-01', 'user.mode', 'standalone', 20),
        day('2026-12-02', 'user.mode', 'standalone', 18),
        day('2026-12-01', 'user.mode', 'browser', 40),
        day('2026-12-03', 'user.mode', 'browser', 22),
        day('2026-12-01', 'pv', 'library', 600),
        day('2026-12-02', 'pv', 'read', 400),
        day('2026-12-01', 'pv.offline', '', 35),
        day('2026-12-02', 'pv.offline', '', 25),
      ],
    })
    const { device } = summarizeSite(b, new Map(), TODAY)
    expect(device.standaloneShare).toBeCloseTo(0.38, 10)
    expect(device.offlineShare).toBeCloseTo(0.06, 10)
  })

  it('site-analytics.p2.device shares are null when the denominator is 0', () => {
    const b = body({ days: [day('2026-12-01', 'open', '', 3)] })
    const { device } = summarizeSite(b, new Map(), TODAY)
    expect(device.standaloneShare).toBeNull()
    expect(device.offlineShare).toBeNull()
    expect(device.versions).toEqual([])
  })

  it('site-analytics.p2.device rows outside [from, to] are ignored', () => {
    const b = body({
      days: [
        day('2026-11-30', 'user.mode', 'standalone', 99),
        day('2026-11-30', 'pv', 'library', 99),
        day('2026-11-30', 'pv.offline', '', 99),
        day('2026-12-01', 'user.mode', 'browser', 4),
        day('2026-12-01', 'pv', 'library', 8),
      ],
    })
    const { device } = summarizeSite(b, new Map(), TODAY)
    expect(device.standaloneShare).toBe(0)
    expect(device.offlineShare).toBe(0)
  })

  it('site-analytics.p2.device versions are the top 5 by share of Σ user.ver, then "khác" for the rest', () => {
    const counts: [string, number][] = [
      ['1.0.0', 50],
      ['1.0.1', 20],
      ['1.1.0', 15],
      ['1.2.0', 10],
      ['2.0.0', 3],
      ['0.9.0', 1],
      ['0.8.0', 1],
    ]
    const b = body({
      days: counts.map(([v, n], i) => day(`2026-12-0${(i % 3) + 1}`, 'user.ver', v, n)),
    })
    const { versions } = summarizeSite(b, new Map(), TODAY).device
    const total = 100
    expect(versions).toEqual([
      { version: '1.0.0', share: 50 / total },
      { version: '1.0.1', share: 20 / total },
      { version: '1.1.0', share: 15 / total },
      { version: '1.2.0', share: 10 / total },
      { version: '2.0.0', share: 3 / total },
      { version: 'khác', share: 2 / total },
    ])
  })

  it('site-analytics.p2.device versions sum the same version over days and omit "khác" when there are 5 or fewer', () => {
    const b = body({
      days: [
        day('2026-12-01', 'user.ver', '1.0.0', 2),
        day('2026-12-02', 'user.ver', '1.0.0', 1),
        day('2026-12-02', 'user.ver', '1.0.1', 1),
      ],
    })
    const { versions } = summarizeSite(b, new Map(), TODAY).device
    expect(versions).toEqual([
      { version: '1.0.0', share: 0.75 },
      { version: '1.0.1', share: 0.25 },
    ])
  })
})

describe('site-analytics.p2.terms', () => {
  it('site-analytics.p2.terms lists only terms with count ≥ 2 by default, capped at 50', () => {
    const terms: SiteTermRow[] = [
      { term: 'tiên nghịch', n: 41 },
      { term: 'abc', n: 1 },
      { term: 'xyz', n: 2 },
    ]
    const { search } = summarizeSite(body({ terms }), new Map(), TODAY)
    expect(search.terms).toEqual([
      { term: 'tiên nghịch', n: 41 },
      { term: 'xyz', n: 2 },
    ])
  })

  it('site-analytics.p2.terms allTerms keeps the single-count terms (the "hiện cả" toggle), capped at 50', () => {
    const terms: SiteTermRow[] = [
      { term: 'tiên nghịch', n: 41 },
      { term: 'abc', n: 1 },
    ]
    const { search } = summarizeSite(body({ terms }), new Map(), TODAY)
    expect(search.allTerms).toEqual([
      { term: 'tiên nghịch', n: 41 },
      { term: 'abc', n: 1 },
    ])
  })

  it('site-analytics.p2.terms default list and toggle list are both capped at 50 entries', () => {
    const terms: SiteTermRow[] = Array.from({ length: 60 }, (_, i) => ({
      term: `từ ${String(i).padStart(2, '0')}`,
      n: 60 - i,
    }))
    const { search } = summarizeSite(body({ terms }), new Map(), TODAY)
    expect(search.terms).toHaveLength(50)
    expect(search.allTerms).toHaveLength(50)
    expect(search.terms[0]).toEqual({ term: 'từ 00', n: 60 })
  })

  it('site-analytics.p2.terms searches, zero, zeroRate sum search and search.zero over the range', () => {
    const b = body({
      days: [
        day('2026-11-30', 'search', '', 99),
        day('2026-12-01', 'search', '', 8),
        day('2026-12-02', 'search', '', 2),
        day('2026-12-01', 'search.zero', '', 3),
        day('2026-12-03', 'search.zero', '', 1),
      ],
    })
    const { search } = summarizeSite(b, new Map(), TODAY)
    expect(search.searches).toBe(10)
    expect(search.zero).toBe(4)
    expect(search.zeroRate).toBeCloseTo(0.4, 10)
  })

  it('site-analytics.p2.terms zeroRate is null when there are no searches', () => {
    const { search } = summarizeSite(body(), new Map(), TODAY)
    expect(search.searches).toBe(0)
    expect(search.zeroRate).toBeNull()
  })
})

describe('site-analytics.p2.terms-text', () => {
  it('site-analytics.p2.terms-text terms are carried as plain strings, never parsed as markup', () => {
    const terms: SiteTermRow[] = [{ term: '<b>tiên</b> nghịch', n: 5 }]
    const { search } = summarizeSite(body({ terms }), new Map(), TODAY)
    expect(search.terms).toEqual([{ term: '<b>tiên</b> nghịch', n: 5 }])
  })
})

describe('site-analytics.p2.inbox', () => {
  it('site-analytics.p2.inbox totals count requests and reports in [from, to]', () => {
    const b = body({
      days: [
        day('2026-11-30', 'request', '', 9),
        day('2026-12-01', 'request', '', 1),
        day('2026-12-03', 'request', '', 2),
        day('2026-12-02', 'report', '', 4),
      ],
    })
    expect(summarizeSite(b, new Map(), TODAY).inbox).toEqual({ requests: 3, reports: 4 })
  })

  it('site-analytics.p2.inbox series entries gain requests, reports, searches and zero per day, P1 fields unchanged', () => {
    const b = body({
      days: [
        day('2026-12-01', 'pv', 'library', 4),
        day('2026-12-01', 'request', '', 1),
        day('2026-12-01', 'search', '', 5),
        day('2026-12-01', 'search.zero', 'tiên nghịch', 2),
        day('2026-12-03', 'report', '', 3),
      ],
    })
    const s = summarizeSite(b, new Map(), TODAY)
    expect(s.series).toEqual([
      {
        day: '2026-12-01', pv: 4, open: 0, dl: 0, fail: 0, requests: 1, reports: 0, searches: 5, zero: 2,
        dlOk: 0, dlFail: 0, openFail: 0, appError: 0, dau: 0,
      },
      {
        day: '2026-12-02', pv: 0, open: 0, dl: 0, fail: 0, requests: 0, reports: 0, searches: 0, zero: 0,
        dlOk: 0, dlFail: 0, openFail: 0, appError: 0, dau: 0,
      },
      {
        day: '2026-12-03', pv: 0, open: 0, dl: 0, fail: 0, requests: 0, reports: 3, searches: 0, zero: 0,
        dlOk: 0, dlFail: 0, openFail: 0, appError: 0, dau: 0,
      },
    ])
  })
})
