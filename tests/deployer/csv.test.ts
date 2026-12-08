import { describe, expect, it, vi } from 'vitest'
import {
  booksCsv,
  booksCsvName,
  dayCsv,
  dayCsvName,
  downloadCsv,
  toCsv,
} from '../../deployer/src/csv'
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

const BOM = '﻿'

describe('site-analytics.p2.csv-escape', () => {
  it('site-analytics.p2.csv-escape toCsv starts with the UTF-8 BOM and ends every record with CRLF', () => {
    expect(toCsv([['a', 'b'], ['1', '2']])).toBe(`${BOM}a,b\r\n1,2\r\n`)
  })

  it('site-analytics.p2.csv-escape quotes cells with comma, quote, CR or LF and doubles the quotes', () => {
    const out = toCsv([['x,y', 'say "hi"', 'line1\nline2', 'a\rb']])
    expect(out).toBe(`${BOM}"x,y","say ""hi""","line1\nline2","a\rb"\r\n`)
  })

  it('site-analytics.p2.csv-escape prefixes a text cell starting with = + - or @ with an apostrophe', () => {
    const out = toCsv([['=SUM(A1)', '+1', '-x', '@cmd', 'plain']])
    expect(out).toBe(`${BOM}'=SUM(A1),'+1,'-x,'@cmd,plain\r\n`)
  })

  it('site-analytics.p2.csv-escape a prefixed text cell with a comma is prefixed then quoted', () => {
    expect(toCsv([['=a,b']])).toBe(`${BOM}"'=a,b"\r\n`)
  })

  it('site-analytics.p2.csv-escape numbers are written plainly, negative numbers without apostrophe', () => {
    expect(toCsv([[-3, 0, 1.5]])).toBe(`${BOM}-3,0,1.5\r\n`)
  })

  it('site-analytics.p2.csv-escape a book title with a comma and a leading = is quoted and prefixed', () => {
    const s = summarizeSite(
      body({
        from: '2026-12-01',
        to: '2026-12-01',
        books: [{ book: 'b1', event: 'open', dim: '', n: 2 }],
      }),
      new Map([['b1', '=Truyện, tập 1']]),
      '2026-12-08',
    )
    const lines = booksCsv(s).split('\r\n')
    expect(lines[1]).toBe(`"'=Truyện, tập 1",b1,0,2,0,0,0`)
  })
})

describe('site-analytics.p2.csv-day', () => {
  it('site-analytics.p2.csv-day dayCsv header is the Vietnamese column set in order', () => {
    const s = summarizeSite(body({ from: '2026-12-01', to: '2026-12-01' }), new Map(), '2026-12-08')
    const header = dayCsv(s).split('\r\n')[0]
    expect(header).toBe(
      `${BOM}Ngày,Xem trang,Mở,Tải,Tải OK,Tải lỗi,Xem lỗi,Lỗi app,DAU,Mới,Quay lại,Tìm kiếm,Không thấy,Yêu cầu,Báo lỗi`,
    )
  })

  it('site-analytics.p2.csv-day a 30-day range gives 30 data rows including requests and reports', () => {
    const s = summarizeSite(
      body({
        from: '2026-11-01',
        to: '2026-11-30',
        prev: null,
        days: [
          day('2026-11-05', 'request', '', 2),
          day('2026-11-06', 'report', '', 4),
          day('2026-11-06', 'pv', 'library', 9),
        ],
      }),
      new Map(),
      '2026-12-08',
    )
    const lines = dayCsv(s).split('\r\n').filter((l) => l !== '')
    expect(lines).toHaveLength(31)
    expect(lines[5]).toBe('2026-11-05,0,0,0,0,0,0,0,0,0,0,0,0,2,0')
    expect(lines[6]).toBe('2026-11-06,9,0,0,0,0,0,0,0,0,0,0,0,0,4')
  })

  it('site-analytics.p2.csv-day Mới and Quay lại come from users.daily by day, a missing day gives 0', () => {
    const s = summarizeSite(
      body({
        from: '2026-12-01',
        to: '2026-12-02',
        days: [
          day('2026-12-01', 'user.active', '', 5),
          day('2026-12-01', 'user.new', '', 2),
          day('2026-12-02', 'user.active', '', 4),
        ],
      }),
      new Map(),
      '2026-12-08',
    )
    const lines = dayCsv(s).split('\r\n')
    expect(lines[1]).toBe('2026-12-01,0,0,0,0,0,0,0,5,2,3,0,0,0,0')
    expect(lines[2]).toBe('2026-12-02,0,0,0,0,0,0,0,4,0,4,0,0,0,0')
  })

  it('site-analytics.p2.csv-day DAU column is the series dau and dl/app/open-fail columns follow the series', () => {
    const s = summarizeSite(
      body({
        from: '2026-12-01',
        to: '2026-12-01',
        days: [
          day('2026-12-01', 'pv', 'library', 10),
          day('2026-12-01', 'open', '', 3),
          day('2026-12-01', 'dl.start', '', 4),
          day('2026-12-01', 'dl.ok', '', 3),
          day('2026-12-01', 'dl.fail', 'network', 1),
          day('2026-12-01', 'open.fail', 'offline', 2),
          day('2026-12-01', 'app.error', '', 6),
          day('2026-12-01', 'search', '', 7),
          day('2026-12-01', 'search.zero', 'x', 1),
          day('2026-12-01', 'user.active', '', 8),
        ],
      }),
      new Map(),
      '2026-12-08',
    )
    const lines = dayCsv(s).split('\r\n')
    expect(lines[1]).toBe('2026-12-01,10,3,4,3,1,2,6,8,0,8,7,1,0,0')
  })
})

describe('site-analytics.p2.csv-day file names and download', () => {
  it('site-analytics.p2.csv-day file names are thong-ke-ngay_<from>_<to>.csv and thong-ke-truyen_<from>_<to>.csv', () => {
    expect(dayCsvName('2026-11-01', '2026-11-30')).toBe('thong-ke-ngay_2026-11-01_2026-11-30.csv')
    expect(booksCsvName('2026-11-01', '2026-11-30')).toBe('thong-ke-truyen_2026-11-01_2026-11-30.csv')
  })

  it('site-analytics.p2.csv-day downloadCsv puts a text/csv Blob behind an anchor with the download name and clicks it', async () => {
    const created: Blob[] = []
    const createObjectURL = vi.fn((b: Blob) => {
      created.push(b)
      return 'blob:stub'
    })
    const revokeObjectURL = vi.fn()
    const original = { createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL }
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
    const clicks: { download: string; href: string }[] = []
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicks.push({ download: this.download, href: this.href })
      })
    try {
      downloadCsv('thong-ke-ngay_2026-11-01_2026-11-30.csv', `${BOM}a,b\r\n`)
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(created).toHaveLength(1)
      expect(created[0].type).toBe('text/csv;charset=utf-8')
      expect(clicks).toEqual([{ download: 'thong-ke-ngay_2026-11-01_2026-11-30.csv', href: 'blob:stub' }])
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:stub')
      expect(document.querySelector('a[download]')).toBeNull()
    } finally {
      click.mockRestore()
      URL.createObjectURL = original.createObjectURL
      URL.revokeObjectURL = original.revokeObjectURL
    }
  })
})

describe('site-analytics.p2.csv-day books CSV', () => {
  it('site-analytics.p2.csv-day booksCsv header and an unknown slug falls back to khác (slug)', () => {
    const s = summarizeSite(
      body({
        from: '2026-12-01',
        to: '2026-12-01',
        books: [
          { book: 'known', event: 'open', dim: '', n: 1 },
          { book: 'gone', event: 'dl.ok', dim: '', n: 2 },
          { book: 'gone', event: 'dl.fail', dim: 'network', n: 3 },
          { book: 'gone', event: 'open.fail', dim: 'offline', n: 4 },
        ],
      }),
      new Map([['known', 'Truyện A']]),
      '2026-12-08',
    )
    const lines = booksCsv(s).split('\r\n')
    expect(lines[0]).toBe(`${BOM}Truyện,Slug,Xem,Mở,Tải,Nghe,Lỗi`)
    expect(lines[1]).toBe('Truyện A,known,0,1,0,0,0')
    expect(lines[2]).toBe('khác (gone),gone,0,0,2,0,7')
  })
})
