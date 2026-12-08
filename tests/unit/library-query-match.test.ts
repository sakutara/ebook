import { describe, it, expect } from 'vitest'
import { countQueryMatches } from '../../src/ui/library/library-model'
import { normalize } from '../../src/domain/title'

function book(title: string, author: string, over: { inDrive?: 0 | 1 } = {}) {
  return {
    normTitle: normalize(title),
    normAuthor: normalize(author),
    inDrive: over.inDrive ?? (1 as const),
  }
}

describe('site-analytics.p2.search-zero (matcher)', () => {
  it('site-analytics.p2.search-zero: empty list counts 0', () => {
    expect(countQueryMatches([], 'dau pha')).toBe(0)
  })

  it('site-analytics.p2.search-zero: counts catalog books matching the query, diacritics ignored', () => {
    const books = [
      book('Đấu Phá Thương Khung', 'Thiên Tàm Thổ Đậu'),
      book('Đấu La Đại Lục', 'Đường Gia Tam Thiếu'),
      book('Ánh Trăng', 'Ai Đó'),
    ]
    expect(countQueryMatches(books, 'dau pha')).toBe(1)
    expect(countQueryMatches(books, 'dau')).toBe(2)
    expect(countQueryMatches(books, 'thien tam')).toBe(1)
  })

  it('site-analytics.p2.search-zero: whitespace query matches every catalog book (same as matchesQuery)', () => {
    const books = [book('A', 'X'), book('B', 'Y')]
    expect(countQueryMatches(books, '')).toBe(2)
    expect(countQueryMatches(books, '   ')).toBe(2)
  })

  it('site-analytics.p2.search-zero: local-only copies (inDrive 0) are not catalog books', () => {
    const books = [book('Dấu Vết', 'A', { inDrive: 0 }), book('Dấu Chân', 'B')]
    expect(countQueryMatches(books, 'dau')).toBe(1)
  })

  it('site-analytics.p2.search-zero: matches on author text too', () => {
    const books = [book('Tiểu Thuyết', 'Nguyễn Du')]
    expect(countQueryMatches(books, 'nguyen du')).toBe(1)
    expect(countQueryMatches(books, 'nguyen zzz')).toBe(0)
  })
})
