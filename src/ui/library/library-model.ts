import type { Book, BookFile, Progress } from '../../db/db'
import { isStale } from '../../cache/book-cache'
import { matchesQuery } from '../../domain/title'
import { genreKey } from '../../domain/genre'
import { sourceLangKey, sourceLangLabel } from '../../domain/source-lang'
import { HOT_LIMIT } from '../../domain/read-count'

export interface CardModel {
  book: Book
  cached: boolean
  stale: boolean
  localOnly: boolean
  fraction?: number
  /** Shown read count; undefined when the device never fetched counts. */
  reads?: number
}

export interface CardFilters {
  q: string
  saved: boolean
  /** Genre key (see genreKey); '' = all. */
  genre: string
  /** Source language key (see sourceLangKey); '' = all. */
  sourceLang?: string
  /** normAuthor; '' = all. */
  author: string
  /** Default 'newest'. */
  sort?: SortMode
}

export type SortMode = 'newest' | 'az' | 'reads'

export const DAY_MS = 24 * 60 * 60 * 1000
export const WEEK_MS = 7 * DAY_MS

export interface Option {
  value: string
  label: string
  count: number
}

type FileMeta = Pick<BookFile, 'bookId' | 'md5' | 'modifiedTime'>

/** A book is visible when it is still in Drive or has a cached file. */
function isListable(book: Book, cachedIds: Set<string>): boolean {
  return cachedIds.has(book.id) || book.inDrive === 1
}

/** Genre options: most books first; ties by key. Empty genres are omitted. */
export function genreOptions(books: Book[], cachedIds: Set<string>): Option[] {
  const counts = new Map<string, { label: string; count: number }>()
  for (const book of books) {
    if (!isListable(book, cachedIds)) continue
    const seenInBook = new Set<string>()
    for (const name of book.genres) {
      const key = genreKey(name)
      if (key === '' || seenInBook.has(key)) continue
      seenInBook.add(key)
      const entry = counts.get(key)
      if (entry) entry.count += 1
      else counts.set(key, { label: name, count: 1 })
    }
  }
  return [...counts.entries()]
    .map(([value, e]) => ({ value, label: e.label, count: e.count }))
    .sort((x, y) => y.count - x.count || (x.value < y.value ? -1 : x.value > y.value ? 1 : 0))
}

/** Source language options: most books first; ties by key. Missing sourceLang is omitted. */
export function sourceLangOptions(books: Book[], cachedIds: Set<string>): Option[] {
  const counts = new Map<string, number>()
  for (const book of books) {
    if (!isListable(book, cachedIds)) continue
    const key = sourceLangKey(book.sourceLang)
    if (key === '') continue
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, label: sourceLangLabel(value), count }))
    .sort((x, y) => y.count - x.count || (x.value < y.value ? -1 : x.value > y.value ? 1 : 0))
}

/** Author options: non-empty normAuthor values among listable books, most books first; ties by value. */
export function authorOptions(books: Book[], cachedIds: Set<string>): Option[] {
  const byValue = new Map<string, { label: string; count: number }>()
  for (const book of books) {
    if (!isListable(book, cachedIds) || book.normAuthor === '') continue
    const entry = byValue.get(book.normAuthor)
    if (entry) entry.count += 1
    else byValue.set(book.normAuthor, { label: book.author, count: 1 })
  }
  return [...byValue.entries()]
    .map(([value, e]) => ({ value, label: e.label, count: e.count }))
    .sort((x, y) => y.count - x.count || (x.value < y.value ? -1 : x.value > y.value ? 1 : 0))
}

/** The one query matcher: normTitle + normAuthor against the query tokens (empty query matches all). */
export function bookMatchesQuery(book: Pick<Book, 'normTitle' | 'normAuthor'>, query: string): boolean {
  return matchesQuery(`${book.normTitle} ${book.normAuthor}`, query)
}

/**
 * Number of catalog books (inDrive === 1; local-only copies are not counted) matching the query text only.
 * Ignores genre, author and saved filters.
 */
export function countQueryMatches(
  books: Pick<Book, 'normTitle' | 'normAuthor' | 'inDrive'>[],
  query: string,
): number {
  return books.filter((b) => b.inDrive === 1 && bookMatchesQuery(b, query)).length
}

/**
 * Builds the library cards. A book is visible when it is still in Drive or has a cached file.
 * Sorted newest first by default, or by normTitle. Search runs over normTitle + normAuthor; genre and author filter values
 * without a matching option are ignored (treated as all).
 */
export function buildCards(
  books: Book[],
  files: FileMeta[],
  progress: Pick<Progress, 'bookId' | 'fraction' | 'deleted'>[],
  filters: CardFilters,
  counts?: { shown?: Record<string, number>; rank?: Record<string, number> },
): CardModel[] {
  const fileById = new Map(files.map((x) => [x.bookId, x]))
  const cachedIds = new Set(fileById.keys())
  const fractionById = new Map(
    progress.filter((p) => p.deleted === 0).map((p) => [p.bookId, p.fraction] as const),
  )
  const genre = genreOptions(books, cachedIds).some((o) => o.value === filters.genre) ? filters.genre : ''
  const langFilter = filters.sourceLang ?? ''
  const lang = sourceLangOptions(books, cachedIds).some((o) => o.value === langFilter) ? langFilter : ''
  const author = authorOptions(books, cachedIds).some((o) => o.value === filters.author) ? filters.author : ''

  return books
    .map((book) => {
      const file = fileById.get(book.id)
      const cached = file !== undefined
      // isStale only reads md5 and modifiedTime, so the file projection is sufficient.
      const stale = cached && isStale(book, file as BookFile)
      return {
        book,
        cached,
        stale,
        localOnly: book.inDrive === 0,
        fraction: fractionById.get(book.id),
        reads: counts?.shown === undefined ? undefined : (counts.shown[book.id] ?? 0),
      }
    })
    .filter((c) => c.cached || c.book.inDrive === 1)
    .filter((c) => !filters.saved || c.cached)
    .filter((c) => genre === '' || c.book.genres.some((g) => genreKey(g) === genre))
    .filter((c) => lang === '' || sourceLangKey(c.book.sourceLang) === lang)
    .filter((c) => author === '' || c.book.normAuthor === author)
    .filter((c) => bookMatchesQuery(c.book, filters.q))
    .sort((a, b) => compareCards(a, b, filters.sort ?? 'newest', counts?.rank))
}

/**
 * 'newest': latest EPUB time (modifiedTime) first; 'az': by normTitle; 'reads': rank desc, then newest.
 * Ties fall back to title, then id. Without a rank, 'reads' orders like 'newest'.
 */
function compareCards(a: CardModel, b: CardModel, sort: SortMode, rank?: Record<string, number>): number {
  const byTitle = a.book.normTitle.localeCompare(b.book.normTitle) || a.book.id.localeCompare(b.book.id)
  if (sort === 'az') return byTitle
  const byNewest = b.book.modifiedTime - a.book.modifiedTime || byTitle
  if (sort === 'reads') return (rank?.[b.book.id] ?? 0) - (rank?.[a.book.id] ?? 0) || byNewest
  return byNewest
}

/**
 * The "Truyện hot" row: cards with rank > 0, highest rank first, ties newest first then title, id.
 * At most `limit` cards. An undefined rank gives an empty list.
 */
export function hotCards(
  cards: CardModel[],
  rank: Record<string, number> | undefined,
  limit = HOT_LIMIT,
): CardModel[] {
  if (rank === undefined) return []
  return cards
    .filter((c) => (rank[c.book.id] ?? 0) > 0)
    .sort((a, b) => compareCards(a, b, 'reads', rank))
    .slice(0, limit)
}

/** Splits cards (already sorted newest first) into those added within a day and, separately, within a week. */
export function splitRecent(cards: CardModel[], now: number): { day: CardModel[]; week: CardModel[] } {
  const day: CardModel[] = []
  const week: CardModel[] = []
  for (const c of cards) {
    const age = now - c.book.modifiedTime
    if (c.book.modifiedTime <= 0 || age > WEEK_MS) continue
    if (age <= DAY_MS) day.push(c)
    else week.push(c)
  }
  const byTime = (a: CardModel, b: CardModel) => b.book.modifiedTime - a.book.modifiedTime
  return { day: day.sort(byTime), week: week.sort(byTime) }
}
