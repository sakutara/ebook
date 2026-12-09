import { describe, expect, it } from 'vitest'
import { summarizeSite } from '../../deployer/src/site-summary'
import type { SiteBookRow, SiteDayRow, SiteStatsBody } from '../../deployer/src/types'

function day(d: string, event: string, dim: string, n: number): SiteDayRow {
  return { day: d, event, dim, n }
}

function book(b: string, event: string, dim: string, n: number): SiteBookRow {
  return { book: b, event, dim, n }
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

describe('site-analytics.dashboard.overview', () => {
  it('site-analytics.dashboard.overview totals count only rows in [from, to], dlRate is dlOk / dlStart', () => {
    const b = body({
      days: [
        day('2026-11-30', 'pv', 'library', 999), // previous day of range: excluded
        day('2026-12-01', 'pv', 'library', 10),
        day('2026-12-01', 'pv', 'read', 5),
        day('2026-12-01', 'open', '', 4),
        day('2026-12-02', 'dl.start', '', 8),
        day('2026-12-02', 'dl.ok', '', 6),
        day('2026-12-02', 'dl.fail', 'network', 2),
        day('2026-12-03', 'open.fail', 'offline', 1),
        day('2026-12-03', 'app.error', '', 3),
      ],
    })
    const s = summarizeSite(b, new Map(), '2026-12-08')
    expect(s.totals).toEqual({
      pv: 15,
      open: 4,
      dlStart: 8,
      dlOk: 6,
      dlFail: 2,
      openFail: 1,
      appError: 3,
      dlRate: 6 / 8,
    })
  })

  it('site-analytics.dashboard.overview dlRate is null when there are no download starts', () => {
    const b = body({ days: [day('2026-12-01', 'pv', '', 2), day('2026-12-02', 'dl.ok', '', 1)] })
    const s = summarizeSite(b, new Map(), '2026-12-08')
    expect(s.totals.dlRate).toBeNull()
  })

  it('site-analytics.dashboard.overview series has every day from→to inclusive, zero-filled, with pv/open/dl/fail', () => {
    const b = body({
      days: [
        day('2026-12-01', 'pv', 'library', 4),
        day('2026-12-01', 'open', '', 2),
        day('2026-12-03', 'dl.start', '', 3),
        day('2026-12-03', 'dl.fail', 'server', 1),
        day('2026-12-03', 'open.fail', 'corrupt', 2),
      ],
    })
    const s = summarizeSite(b, new Map(), '2026-12-08')
    expect(s.series).toEqual([
      {
        day: '2026-12-01', pv: 4, open: 2, dl: 0, fail: 0, requests: 0, reports: 0, searches: 0, zero: 0,
        dlOk: 0, dlFail: 0, openFail: 0, appError: 0, dau: 0,
      },
      {
        day: '2026-12-02', pv: 0, open: 0, dl: 0, fail: 0, requests: 0, reports: 0, searches: 0, zero: 0,
        dlOk: 0, dlFail: 0, openFail: 0, appError: 0, dau: 0,
      },
      {
        day: '2026-12-03', pv: 0, open: 0, dl: 3, fail: 3, requests: 0, reports: 0, searches: 0, zero: 0,
        dlOk: 0, dlFail: 1, openFail: 2, appError: 0, dau: 0,
      },
    ])
  })

  it('site-analytics.p2.csv-day series entries carry per-day dlOk, dlFail, openFail, appError and dau', () => {
    const b = body({
      days: [
        day('2026-12-01', 'dl.ok', '', 4),
        day('2026-12-01', 'dl.fail', 'network', 1),
        day('2026-12-01', 'app.error', '', 2),
        day('2026-12-01', 'user.active', '', 7),
        day('2026-12-02', 'open.fail', 'offline', 3),
        day('2026-12-02', 'user.active', '', 5),
        day('2026-12-02', 'user.active', '', 1),
        day('2026-12-08', 'user.active', '', 99), // outside the range: not in series
      ],
    })
    const s = summarizeSite(b, new Map(), '2026-12-08')
    expect(s.series.map((r) => [r.day, r.dlOk, r.dlFail, r.openFail, r.appError, r.dau])).toEqual([
      ['2026-12-01', 4, 1, 0, 2, 7],
      ['2026-12-02', 0, 0, 3, 0, 6],
      ['2026-12-03', 0, 0, 0, 0, 0],
    ])
  })

  it('site-analytics.dashboard.overview funnel is pv, open, dlStart, dlOk', () => {
    const b = body({
      days: [
        day('2026-12-01', 'pv', '', 100),
        day('2026-12-01', 'open', '', 30),
        day('2026-12-01', 'dl.start', '', 20),
        day('2026-12-01', 'dl.ok', '', 19),
      ],
    })
    expect(summarizeSite(b, new Map(), '2026-12-08').funnel).toEqual([100, 30, 20, 19])
  })

  it('site-analytics.dashboard.overview topOpen and topDownload list 10 books, ties by slug, titles from map', () => {
    const rows: SiteBookRow[] = []
    for (const slug of ['k', 'a', 'h', 'c', 'e', 'g', 'b', 'j', 'd', 'f', 'i']) {
      rows.push(book(slug, 'open', '', 5))
    }
    rows.push(book('z', 'open', '', 50))
    rows.push(book('a', 'dl.start', '', 2))
    rows.push(book('b', 'dl.start', '', 9))
    const titles = new Map([['z', 'Zeta']])
    const s = summarizeSite(body({ books: rows }), titles, '2026-12-08')
    expect(s.topOpen).toHaveLength(10)
    expect(s.topOpen[0]).toEqual({ book: 'z', title: 'Zeta', n: 50 })
    expect(s.topOpen.slice(1).map((r) => r.book)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'])
    expect(s.topOpen[1].title).toBeNull()
    expect(s.topDownload).toEqual([
      { book: 'b', title: null, n: 9 },
      { book: 'a', title: null, n: 2 },
    ])
  })
})

describe('site-analytics.dashboard.compare', () => {
  it('site-analytics.dashboard.compare prevTotals sums only rows in the previous range', () => {
    const b = body({
      days: [
        day('2026-11-27', 'pv', '', 777), // before prev.from: excluded
        day('2026-11-28', 'pv', '', 11000),
        day('2026-12-01', 'pv', '', 12340),
      ],
    })
    const s = summarizeSite(b, new Map(), '2026-12-08')
    expect(s.prevTotals?.pv).toBe(11000)
    expect(s.totals.pv).toBe(12340)
  })

  it('site-analytics.dashboard.compare prevTotals is null when body.prev is null', () => {
    const s = summarizeSite(body({ prev: null, days: [day('2026-12-01', 'pv', '', 1)] }), new Map(), '2026-12-08')
    expect(s.prevTotals).toBeNull()
  })
})

describe('site-analytics.dashboard.failures', () => {
  it('site-analytics.dashboard.failures groups download reasons into Mất mạng, Máy chủ, Huỷ, Hết bộ nhớ, Khác', () => {
    const b = body({
      days: [
        day('2026-12-01', 'dl.fail', 'offline', 10),
        day('2026-12-01', 'dl.fail', 'network', 21),
        day('2026-12-02', 'dl.fail', 'server', 12),
        day('2026-12-02', 'dl.fail', 'cancelled', 6),
        day('2026-12-02', 'dl.fail', 'quota', 3),
        day('2026-12-02', 'dl.fail', 'other', 4),
      ],
    })
    const s = summarizeSite(b, new Map(), '2026-12-08')
    expect(s.failReasons).toEqual([
      { group: 'Mất mạng', dl: 31, open: 0 },
      { group: 'Máy chủ', dl: 12, open: 0 },
      { group: 'File lỗi / Hỏng', dl: 0, open: 0 },
      { group: 'Trình đọc / Bộ nhớ đệm', dl: 0, open: 0 },
      { group: 'Huỷ', dl: 6, open: 0 },
      { group: 'Hết bộ nhớ', dl: 3, open: 0 },
      { group: 'Khác', dl: 4, open: 0 },
    ])
  })

  it('site-analytics.dashboard.failures open column separates corrupt, download, quota, and reader/cache errors', () => {
    const b = body({
      days: [
        day('2026-12-01', 'open.fail', 'offline', 2),
        day('2026-12-01', 'open.fail', 'not-found', 3),
        day('2026-12-01', 'open.fail', 'download', 4),
        day('2026-12-01', 'open.fail', 'corrupt', 5),
        day('2026-12-01', 'open.fail', 'quota', 1),
        day('2026-12-01', 'open.fail', 'idb', 2),
        day('2026-12-01', 'open.fail', 'adapter', 3),
        day('2026-12-01', 'open.fail', 'restore', 1),
        day('2026-12-01', 'open.fail', 'other', 6),
      ],
    })
    const s = summarizeSite(b, new Map(), '2026-12-08')
    expect(s.failReasons.find((g) => g.group === 'Mất mạng')).toEqual({ group: 'Mất mạng', dl: 0, open: 6 })
    expect(s.failReasons.find((g) => g.group === 'Máy chủ')).toEqual({ group: 'Máy chủ', dl: 0, open: 3 })
    expect(s.failReasons.find((g) => g.group === 'File lỗi / Hỏng')).toEqual({ group: 'File lỗi / Hỏng', dl: 0, open: 5 })
    expect(s.failReasons.find((g) => g.group === 'Trình đọc / Bộ nhớ đệm')).toEqual({ group: 'Trình đọc / Bộ nhớ đệm', dl: 0, open: 6 })
    expect(s.failReasons.find((g) => g.group === 'Hết bộ nhớ')).toEqual({ group: 'Hết bộ nhớ', dl: 0, open: 1 })
    expect(s.failReasons.find((g) => g.group === 'Khác')).toEqual({ group: 'Khác', dl: 0, open: 6 })
  })

  it('site-analytics.dashboard.failures openFailDetails maps titles and sorts by count desc', () => {
    const b = body({
      openFailDetails: [
        { book: 'b', detail: 'adapter:Error:engine down', n: 2 },
        { book: 'a', detail: 'parse:Error:Invalid zip', n: 5 },
      ],
    })
    const s = summarizeSite(b, new Map([['a', 'Alpha']]), '2026-12-08')
    expect(s.openFailDetails).toEqual([
      { book: 'a', title: 'Alpha', detail: 'parse:Error:Invalid zip', n: 5 },
      { book: 'b', title: null, detail: 'adapter:Error:engine down', n: 2 },
    ])
  })

  it('site-analytics.dashboard.failures topFailing sums dl and open failures per book, 10 rows, ties by slug', () => {
    const b = body({
      books: [
        book('b', 'dl.fail', 'network', 4),
        book('b', 'open.fail', 'download', 1),
        book('a', 'dl.fail', 'server', 5),
        book('c', 'open.fail', 'other', 1),
      ],
    })
    const s = summarizeSite(b, new Map([['a', 'Alpha']]), '2026-12-08')
    expect(s.topFailing).toEqual([
      { book: 'a', title: 'Alpha', dlFail: 5, openFail: 0 },
      { book: 'b', title: null, dlFail: 4, openFail: 1 },
      { book: 'c', title: null, dlFail: 0, openFail: 1 },
    ])
  })
})

describe('site-analytics.dashboard.unknown-slug', () => {
  it('site-analytics.dashboard.unknown-slug a slug missing from titles gets title null', () => {
    const s = summarizeSite(body({ books: [book('ghost', 'open', '', 1)] }), new Map(), '2026-12-08')
    expect(s.topOpen).toEqual([{ book: 'ghost', title: null, n: 1 }])
  })
})
