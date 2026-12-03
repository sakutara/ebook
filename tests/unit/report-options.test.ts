import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AppDB, type Book } from '../../src/db/db'
import { normalize } from '../../src/domain/title'
import { countLabel } from '../../src/reports/count-labels'
import {
  BROKEN_FILE,
  BROKEN_ID,
  OPTION_WINDOW,
  createLoadToken,
  flattenToc,
  listReportBooks,
  loadChapterOptions,
  matchCurrentChapter,
  rankOptions,
  windowOptions,
  withBrokenFile,
} from '../../src/reports/report-options'
import type { TocEntry } from '../../src/ui/reader/TocPanel'

const fixturePath = (name: string) => resolve(dirname(fileURLToPath(import.meta.url)), '../../tests/fixtures', name)

let db: AppDB

function book(id: string, title: string, over: Partial<Book> = {}): Book {
  return {
    id, name: `${title}.epub`, title, normTitle: normalize(title), author: 'Tác giả', normAuthor: 'tac gia',
    genres: [], description: '', size: 1, modifiedTime: 0, md5: 'm', inDrive: 1, lastSeenAt: 0, updatedAt: 0,
    ...over,
  }
}

async function saveFile(bookId: string, blob: Blob, lastOpenedAt = 0) {
  await db.bookFiles.put({ bookId, blob, size: blob.size, md5: 'm', modifiedTime: 0, cachedAt: 0, lastOpenedAt })
}

function countOpts(n: number) {
  return Array.from({ length: n }, (_, i) => ({ id: String(i + 1), label: countLabel(i + 1), value: countLabel(i + 1) }))
}

beforeEach(async () => {
  db = new AppDB(`t-${crypto.randomUUID()}`)
  await db.open()
})

afterEach(() => {
  vi.restoreAllMocks()
  db.close()
})

describe('report options: books', () => {
  it('error-report.select.books-scope: lists drive and saved books sorted by normalised title, without reading blobs', async () => {
    await db.books.bulkPut([
      book('b1', 'Zebra'),
      book('b2', 'Alpha', { inDrive: 0 }),
      book('b3', 'Beta', { inDrive: 0 }),
      book('b4', 'Mango', { inDrive: 0 }),
    ])
    await saveFile('b3', new Blob(['x']))
    const getSpy = vi.spyOn(db.bookFiles, 'get')
    const toArraySpy = vi.spyOn(db.bookFiles, 'toArray')

    const list = await listReportBooks(db)

    expect(list.map((b) => b.id)).toEqual(['b3', 'b1'])
    expect(getSpy).not.toHaveBeenCalled()
    expect(toArraySpy).not.toHaveBeenCalled()
  })

  it('error-report.select.duplicate-titles: two books with one normalised title get "<title> — <author>"', async () => {
    await db.books.bulkPut([
      book('a', 'Phàm Nhân', { author: 'Nhĩ Căn' }),
      book('b', 'Phàm nhân', { author: 'Vong Ngữ' }),
      book('c', 'Solo'),
    ])

    const list = await listReportBooks(db)

    expect(list.find((b) => b.id === 'a')?.value).toBe('Phàm Nhân — Nhĩ Căn')
    expect(list.find((b) => b.id === 'b')?.value).toBe('Phàm nhân — Vong Ngữ')
    expect(list.find((b) => b.id === 'c')?.value).toBe('Solo')
  })
})

describe('report options: toc and count', () => {
  it('error-report.select.nested-toc: flattens depth-first, joins with " › ", skips blank labels, keeps repeats distinct', () => {
    const toc: TocEntry[] = [
      { label: 'Phần 1', href: 'p1', subitems: [{ label: 'Chương 1', href: 'c1' }, { label: '  ', href: 'blank' }] },
      { label: 'Chương 1', href: 'c1b' },
      { label: '', href: 'x', subitems: [{ label: 'Lồng', href: 'l' }] },
    ]

    const opts = flattenToc(toc)

    expect(opts.map((o) => o.label)).toEqual(['Phần 1', 'Phần 1 › Chương 1', 'Chương 1', 'Lồng'])
    expect(new Set(opts.map((o) => o.id)).size).toBe(opts.length)
    expect(opts[1].value).toBe('Phần 1 › Chương 1')
  })

  it('error-report.select.rank: "12" lists "Chương 12" before "Chương 112"', () => {
    const ranked = rankOptions(countOpts(0).concat([
      { id: 'x', label: 'Chương 112', value: 'Chương 112' },
      { id: 'y', label: 'Chương 12', value: 'Chương 12' },
    ]), '12')

    expect(ranked.map((o) => o.label)).toEqual(['Chương 12', 'Chương 112'])
  })

  it('error-report.select.large-list: 4221 chapters give at most 100 rendered options plus the pinned broken option', () => {
    const all = countOpts(4221)

    const shown = windowOptions(rankOptions(withBrokenFile(all), ''))

    expect(shown).toHaveLength(OPTION_WINDOW + 1)
    expect(shown[0].id).toBe(BROKEN_ID)
    expect(rankOptions(all, '')).toHaveLength(4221)
  })

  it('error-report.chapters.count: uses countLabel for positions 1..N', async () => {
    await db.books.put(book('n', 'Không có file', { chapters: 3 }))

    const res = await loadChapterOptions(db, 'n')

    expect(res.source).toBe('count')
    expect(res.options.map((o) => o.label)).toEqual(['Chương 1', 'Chương 2', 'Chương 3'])
    expect(countLabel(7)).toBe('Chương 7')
  })

  it('error-report.chapters.open-book: an open book uses its own toc without a second parse', async () => {
    await db.books.put(book('o', 'Mở', { chapters: 9 }))
    const getSpy = vi.spyOn(db.bookFiles, 'get')

    const res = await loadChapterOptions(db, 'o', [{ label: 'Một', href: 'h1' }])

    expect(res.source).toBe('toc')
    expect(res.options.map((o) => o.label)).toEqual(['Một'])
    expect(getSpy).not.toHaveBeenCalled()
  })

  it('error-report.chapters.saved: a saved book reads its toc from the stored file', async () => {
    await db.books.put(book('s', 'Đã lưu', { chapters: 1 }))
    // fake-indexeddb does not keep Blob instances in jsdom, so inject the stored record with a real Blob.
    const blob = new Blob([readFileSync(fixturePath('book-v1.epub'))])
    vi.spyOn(db.bookFiles, 'get').mockResolvedValue({ bookId: 's', blob, size: blob.size, md5: 'm', modifiedTime: 0, cachedAt: 0, lastOpenedAt: 0 })

    const res = await loadChapterOptions(db, 's')

    expect(res.source).toBe('toc')
    expect(res.options.length).toBeGreaterThan(0)
  })

  it('error-report.chapters.manual: no toc and no count gives no chapters', async () => {
    await db.books.put(book('m', 'Trống'))

    const res = await loadChapterOptions(db, 'm')

    expect(res).toEqual({ source: 'none', options: [] })
  })

  it('error-report.chapters.no-download: loading never fetches or changes lastOpenedAt', async () => {
    await db.books.put(book('d', 'Tải', { chapters: 2 }))
    await saveFile('d', new Blob([readFileSync(fixturePath('book-v1.epub'))]), 42)
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    await loadChapterOptions(db, 'd')

    expect(fetchSpy).not.toHaveBeenCalled()
    expect((await db.bookFiles.get('d'))?.lastOpenedAt).toBe(42)
  })

  it('error-report.chapters.race: a token from an earlier book is no longer current', () => {
    const token = createLoadToken()
    const first = token.next()
    const second = token.next()

    expect(token.isCurrent(first)).toBe(false)
    expect(token.isCurrent(second)).toBe(true)
  })

  it('error-report.chapters.corrupt: a corrupt file falls back to the count', async () => {
    await db.books.put(book('c', 'Hỏng', { chapters: 5 }))
    await saveFile('c', new Blob(['không phải zip']))

    const res = await loadChapterOptions(db, 'c')

    expect(res.source).toBe('count')
    expect(res.options).toHaveLength(5)
  })

  it('error-report.chapters.corrupt: an empty toc ([]) falls to the count, then to no chapters', async () => {
    await db.books.put(book('e', 'Rỗng', { chapters: 2 }))
    await db.books.put(book('f', 'Rỗng hẳn'))

    expect((await loadChapterOptions(db, 'e', [])).source).toBe('count')
    expect(await loadChapterOptions(db, 'f', [])).toEqual({ source: 'none', options: [] })
  })
})

describe('report options: pinned broken file', () => {
  it('error-report.broken.pinned: pinned with 0, 1 and 4221 chapters, and hidden when the query does not match', () => {
    expect(windowOptions(rankOptions(withBrokenFile([]), ''))).toEqual([
      { id: BROKEN_ID, label: BROKEN_FILE, value: BROKEN_FILE },
    ])

    const one = withBrokenFile(countOpts(1))
    expect(one.map((o) => o.id)).toEqual([BROKEN_ID, '1'])

    const big = windowOptions(rankOptions(withBrokenFile(countOpts(4221)), ''))
    expect(big[0].id).toBe(BROKEN_ID)
    expect(big).toHaveLength(OPTION_WINDOW + 1)

    expect(rankOptions(withBrokenFile(countOpts(3)), 'zzz').map((o) => o.id)).toEqual([])
    expect(rankOptions(withBrokenFile(countOpts(3)), 'hỏng')[0].id).toBe(BROKEN_ID)
  })

  it('error-report.broken.pinned: a corrupt file with a count still lists the pinned option', async () => {
    await db.books.put(book('p', 'Hỏng nhiều', { chapters: 4 }))
    await saveFile('p', new Blob(['hỏng']))

    const res = await loadChapterOptions(db, 'p')
    const opts = withBrokenFile(res.options)

    expect(opts[0].id).toBe(BROKEN_ID)
    expect(opts.slice(1).map((o) => o.id)).toEqual(['1', '2', '3', '4'])
  })

  it('error-report.broken.send: the broken option sends exactly "File hỏng"', () => {
    const [broken] = withBrokenFile([])

    expect(broken.value).toBe('File hỏng')
    expect(BROKEN_FILE).toBe('File hỏng')
  })

  it('error-report.broken.reader-keeps: the open chapter is matched by href and raw label, else by a unique label', () => {
    const opts = flattenToc([
      { label: 'Một', href: 'a' },
      { label: 'Hai', href: 'b' },
      { label: 'Trùng', href: 'c' },
      { label: 'Trùng', href: 'd' },
    ])

    expect(matchCurrentChapter(opts, { href: 'b', label: 'Hai' })?.label).toBe('Hai')
    expect(matchCurrentChapter(opts, { href: 'zz', label: 'Một' })?.label).toBe('Một')
    expect(matchCurrentChapter(opts, { href: 'd', label: 'Trùng' })?.href).toBe('d')
    expect(matchCurrentChapter(opts, { href: 'zz', label: 'Trùng' })).toBeUndefined()
  })

  it('error-report.prefill.reader.nochapter: a page outside any chapter matches nothing', () => {
    const opts = flattenToc([{ label: 'Một', href: 'a' }])

    expect(matchCurrentChapter(opts, { label: '' })).toBeUndefined()
    expect(matchCurrentChapter(withBrokenFile(opts), { label: 'File hỏng' })).toBeUndefined()
  })
})
