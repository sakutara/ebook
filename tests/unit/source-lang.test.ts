import { describe, expect, it } from 'vitest'
import type { Book } from '../../src/db/db'
import { sourceLangKey, sourceLangLabel } from '../../src/domain/source-lang'
import { buildCards, sourceLangOptions } from '../../src/ui/library/library-model'

function book(id: string, sourceLang?: string): Book {
  return {
    id,
    name: `${id}.epub`,
    title: id,
    normTitle: id,
    author: 'A',
    normAuthor: 'a',
    genres: ['Văn Học'],
    description: '',
    sourceLang,
    size: 100,
    modifiedTime: 1,
    md5: 'm1',
    inDrive: 1,
    lastSeenAt: 1,
    updatedAt: 1,
  }
}

describe('sourceLang domain & library filter', () => {
  it('normalises ISO codes and maps Vietnamese labels', () => {
    expect(sourceLangKey('zh-CN')).toBe('zh')
    expect(sourceLangKey(' EN ')).toBe('en')
    expect(sourceLangKey('')).toBe('')
    expect(sourceLangKey(undefined)).toBe('')
    expect(sourceLangLabel('zh')).toBe('Tiếng Trung')
    expect(sourceLangLabel('en')).toBe('Tiếng Anh')
    expect(sourceLangLabel('ja')).toBe('Tiếng Nhật')
    expect(sourceLangLabel('th')).toBe('Tiếng Thái')
    expect(sourceLangLabel('sv')).toBe('Tiếng Thụy Điển')
    expect(sourceLangLabel('xx')).toBe('XX')
  })

  it('sourceLangOptions counts and sorts by frequency desc, skipping missing values', () => {
    const books = [book('a', 'zh'), book('b', 'zh'), book('c', 'en'), book('d')]
    expect(sourceLangOptions(books, new Set())).toEqual([
      { value: 'zh', label: 'Tiếng Trung', count: 2 },
      { value: 'en', label: 'Tiếng Anh', count: 1 },
    ])
  })

  it('buildCards filters by sourceLang and ignores unknown values', () => {
    const books = [book('a', 'zh'), book('b', 'en'), book('c', 'ja')]
    const enOnly = buildCards(books, [], [], { q: '', saved: false, genre: '', sourceLang: 'en', author: '' })
    expect(enOnly.map((c) => c.book.id)).toEqual(['b'])
    const unknown = buildCards(books, [], [], { q: '', saved: false, genre: '', sourceLang: 'fr', author: '' })
    expect(unknown.map((c) => c.book.id)).toEqual(['a', 'b', 'c'])
  })
})
