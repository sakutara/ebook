import type { AppDB } from '../db/db'
import { normalize } from '../domain/title'
import { readEpubToc } from '../reader/epub-toc'
import { toBookBlob } from '../cache/book-cache'
import type { TocEntry } from '../ui/reader/TocPanel'
import { countLabel } from './count-labels'

/** Chapter option shown in the report form. `raw` is the item's own TOC label (for matching the open chapter). */
export interface ReportOption {
  id: string
  label: string
  value: string
  href?: string
  raw?: string
}

export interface ReportBook {
  id: string
  title: string
  author: string
  normTitle: string
  value: string
}

export type ChapterSource = 'toc' | 'count' | 'none'
export interface ChapterOptions {
  source: ChapterSource
  options: ReportOption[]
}

export const BROKEN_FILE = 'File hỏng'
export const BROKEN_ID = 'broken-file'
export const OPTION_WINDOW = 100
const BROKEN_OPTION: ReportOption = { id: BROKEN_ID, label: BROKEN_FILE, value: BROKEN_FILE }

/** Books in the drive or saved on the device; primary keys only for saved files, never blobs. */
export async function listReportBooks(db: AppDB): Promise<ReportBook[]> {
  const [books, savedIds] = await Promise.all([db.books.toArray(), db.bookFiles.toCollection().primaryKeys()])
  const saved = new Set<string>(savedIds as string[])
  const listed = books
    .filter((b) => b.inDrive === 1 || saved.has(b.id))
    .sort((a, b) => (a.normTitle < b.normTitle ? -1 : a.normTitle > b.normTitle ? 1 : 0))
  const counts = new Map<string, number>()
  for (const b of listed) counts.set(b.normTitle, (counts.get(b.normTitle) ?? 0) + 1)
  return listed.map((b) => ({
    id: b.id,
    title: b.title,
    author: b.author,
    normTitle: b.normTitle,
    value: (counts.get(b.normTitle) ?? 0) > 1 ? `${b.title} — ${b.author}` : b.title,
  }))
}

/** Flattens a TOC depth-first: "Parent › Child", blank labels skipped, parents are items; id = flat index. */
export function flattenToc(toc: TocEntry[]): ReportOption[] {
  const out: ReportOption[] = []
  const walk = (items: TocEntry[], prefix: string[]) => {
    for (const item of items) {
      const own = item.label.trim()
      const path = own ? [...prefix, own] : prefix
      if (own) {
        const label = path.join(' › ')
        out.push({ id: String(out.length), label, value: label, href: item.href, raw: item.label })
      }
      if (item.subitems) walk(item.subitems, path)
    }
  }
  walk(toc, [])
  return out
}

function countOptions(n: number): ReportOption[] {
  return Array.from({ length: n }, (_, i) => ({ id: String(i + 1), label: countLabel(i + 1), value: countLabel(i + 1) }))
}

/**
 * Chapters for a book: open-book toc, then the saved file's toc, then positions 1..N from the count,
 * else none. Never downloads; never rejects on a corrupt file.
 */
export async function loadChapterOptions(db: AppDB, bookId: string, openToc?: TocEntry[]): Promise<ChapterOptions> {
  if (openToc) {
    const opts = flattenToc(openToc)
    if (opts.length > 0) return { source: 'toc', options: opts }
  }
  const file = await db.bookFiles.get(bookId)
  if (file) {
    const opts = flattenToc(await readEpubToc(toBookBlob(file.blob)))
    if (opts.length > 0) return { source: 'toc', options: opts }
  }
  const n = (await db.books.get(bookId))?.chapters ?? 0
  if (n >= 1) return { source: 'count', options: countOptions(n) }
  return { source: 'none', options: [] }
}

/** Guards late results: start() returns a token, only the latest token is current. */
export function createLoadToken() {
  let current = 0
  return {
    next(): number {
      current += 1
      return current
    },
    isCurrent(token: number): boolean {
      return token === current
    },
  }
}

/** Prepends the pinned "File hỏng" option; chapter ids and the count are untouched. */
export function withBrokenFile(options: ReportOption[]): ReportOption[] {
  return [BROKEN_OPTION, ...options]
}

/**
 * Filters and ranks by query: every token must be a substring; whole-word matches before substring matches,
 * list order otherwise. "File hỏng" is first whenever it matches. Labels are normalised once per call.
 */
export function rankOptions(options: ReportOption[], query: string): ReportOption[] {
  const tokens = normalize(query).split(' ').filter(Boolean)
  const scored: Array<{ o: ReportOption; score: number; i: number }> = []
  options.forEach((o, i) => {
    if (o.id === BROKEN_ID) {
      if (tokens.length === 0 || tokens.every((t) => normalize(o.label).includes(t))) scored.push({ o, score: -1, i })
      return
    }
    if (tokens.length === 0) {
      scored.push({ o, score: 1, i })
      return
    }
    const norm = normalize(o.label)
    if (!tokens.every((t) => norm.includes(t))) return
    const words = norm.split(' ')
    const whole = tokens.every((t) => words.includes(t))
    scored.push({ o, score: whole ? 0 : 1, i })
  })
  scored.sort((a, b) => a.score - b.score || a.i - b.i)
  return scored.map((s) => s.o)
}

/** Keeps "File hỏng" (if present) and the first OPTION_WINDOW other options. */
export function windowOptions(ranked: ReportOption[]): ReportOption[] {
  const broken = ranked.filter((o) => o.id === BROKEN_ID)
  const rest = ranked.filter((o) => o.id !== BROKEN_ID)
  return [...broken, ...rest.slice(0, OPTION_WINDOW)]
}

/** The open chapter: same href and raw label; else the only option with that raw label; else none. */
export function matchCurrentChapter(
  options: ReportOption[],
  current: { href?: string; label: string },
): ReportOption | undefined {
  const same = options.filter((o) => o.raw === current.label)
  const byHref = same.find((o) => current.href !== undefined && o.href === current.href)
  if (byHref) return byHref
  return same.length === 1 ? same[0] : undefined
}
