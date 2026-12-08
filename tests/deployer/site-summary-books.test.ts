import { describe, expect, it } from 'vitest'
import { sortCombinedBooks, summarizeSite } from '../../deployer/src/site-summary'
import type { CombinedBookRow, BookSortKey } from '../../deployer/src/site-summary'
import type { SiteBookRow, SiteListenRow, SiteStatsBody } from '../../deployer/src/types'

function book(b: string, event: string, dim: string, n: number): SiteBookRow {
  return { book: b, event, dim, n }
}

function listen(b: string, sessions: number): SiteListenRow {
  return { book: b, sessions }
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

function row(over: Partial<CombinedBookRow> & { book: string }): CombinedBookRow {
  return { title: null, views: 0, opens: 0, downloads: 0, listens: 0, failures: 0, ...over }
}

describe('site-analytics.p2.books', () => {
  it('site-analytics.p2.books combines views, opens, downloads (dl.ok only), listens and failures per book', () => {
    const b = body({
      books: [
        book('truyen-a', 'view', '', 7),
        book('truyen-a', 'open', '', 5),
        book('truyen-a', 'dl.start', '', 9),
        book('truyen-a', 'dl.ok', '', 4),
        book('truyen-a', 'dl.fail', 'network', 2),
        book('truyen-a', 'open.fail', 'download', 1),
      ],
      listens: [listen('truyen-a', 3)],
    })
    const { books } = summarizeSite(b, new Map([['truyen-a', 'Truyện A']]), TODAY)
    expect(books).toEqual([
      { book: 'truyen-a', title: 'Truyện A', views: 7, opens: 5, downloads: 4, listens: 3, failures: 3 },
    ])
  })

  it('site-analytics.p2.books a listen-only book appears with 0 views, opens, downloads and failures', () => {
    const b = body({ listens: [listen('truyen-b', 6)] })
    const { books } = summarizeSite(b, new Map([['truyen-b', 'Truyện B']]), TODAY)
    expect(books).toEqual([
      { book: 'truyen-b', title: 'Truyện B', views: 0, opens: 0, downloads: 0, listens: 6, failures: 0 },
    ])
  })

  it('site-analytics.p2.books a book with only dl.start (no counted event) is left out', () => {
    const b = body({ books: [book('truyen-c', 'dl.start', '', 4)] })
    const { books } = summarizeSite(b, new Map(), TODAY)
    expect(books).toEqual([])
  })

  it('site-analytics.p2.books an unknown slug gets title null', () => {
    const b = body({ books: [book('ghost', 'view', '', 2)] })
    const { books } = summarizeSite(b, new Map(), TODAY)
    expect(books).toEqual([
      { book: 'ghost', title: null, views: 2, opens: 0, downloads: 0, listens: 0, failures: 0 },
    ])
  })

  it('site-analytics.p2.books default order is opens desc, ties by slug asc', () => {
    const b = body({
      books: [
        book('zeta', 'open', '', 5),
        book('alpha', 'open', '', 5),
        book('mid', 'open', '', 9),
        book('low', 'view', '', 100),
      ],
    })
    const { books } = summarizeSite(b, new Map(), TODAY)
    expect(books.map((r) => r.book)).toEqual(['mid', 'alpha', 'zeta', 'low'])
  })

  it('site-analytics.p2.books sums rows of the same book across dims', () => {
    const b = body({
      books: [
        book('truyen-d', 'dl.fail', 'network', 2),
        book('truyen-d', 'dl.fail', 'server', 3),
        book('truyen-d', 'open.fail', 'other', 1),
      ],
    })
    const { books } = summarizeSite(b, new Map(), TODAY)
    expect(books[0]).toMatchObject({ book: 'truyen-d', failures: 6 })
  })
})

describe('site-analytics.p2.books-sort', () => {
  const rows: CombinedBookRow[] = [
    row({ book: 'c', title: 'C', views: 10, opens: 4, downloads: 1, listens: 2, failures: 3 }),
    row({ book: 'a', title: 'A', views: 30, opens: 4, downloads: 9, listens: 0, failures: 1 }),
    row({ book: 'b', title: null, views: 20, opens: 8, downloads: 2, listens: 5, failures: 3 }),
  ]

  it('site-analytics.p2.books-sort sorts by failures descending, then ascending, ties by slug', () => {
    const desc = sortCombinedBooks(rows, 'failures', 'desc').map((r) => r.book)
    expect(desc).toEqual(['b', 'c', 'a'])
    const asc = sortCombinedBooks(rows, 'failures', 'asc').map((r) => r.book)
    expect(asc).toEqual(['a', 'b', 'c'])
  })

  it('site-analytics.p2.books-sort sorts by each column', () => {
    const cases: [BookSortKey, string[]][] = [
      ['views', ['a', 'b', 'c']],
      ['opens', ['b', 'a', 'c']],
      ['downloads', ['a', 'b', 'c']],
      ['listens', ['b', 'c', 'a']],
    ]
    for (const [key, order] of cases) {
      expect(sortCombinedBooks(rows, key, 'desc').map((r) => r.book)).toEqual(order)
    }
  })

  it('site-analytics.p2.books-sort is pure: input array and rows are not mutated', () => {
    const input = rows.map((r) => ({ ...r }))
    const snapshot = JSON.stringify(input)
    const out = sortCombinedBooks(input, 'views', 'asc')
    expect(JSON.stringify(input)).toBe(snapshot)
    expect(out).not.toBe(input)
    expect(input.map((r) => r.book)).toEqual(['c', 'a', 'b'])
  })

  it('site-analytics.p2.books-sort returns an empty array for no rows', () => {
    expect(sortCombinedBooks([], 'opens', 'desc')).toEqual([])
  })
})
