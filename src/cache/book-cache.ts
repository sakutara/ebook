import type { AppDB, Book, BookFile } from '../db/db'
import { SourceError, type BookSource } from '../source/r2-source'
import { requestPersistence } from '../data/backup'
import { bumpReadCount } from '../catalog/read-counts'
import { downloadReason, type DlReason } from '../stats/site-model'
import type { SiteStats } from '../stats/site-stats'

export type CacheErrorKind = 'offline' | 'network' | 'quota' | 'not-found'

export class CacheError extends Error {
  readonly kind: CacheErrorKind
  /** Download-analytics reason (site-analytics "Reasons (download)"), set when a download fails. */
  reason?: DlReason

  constructor(kind: CacheErrorKind, message?: string) {
    super(message ?? kind)
    this.name = 'CacheError'
    this.kind = kind
  }
}

function withReason(e: CacheError, reason: DlReason): CacheError {
  e.reason = reason
  return e
}

export interface GetResult {
  blob: Blob
  md5: string
  usedOld: boolean
}

export interface CacheDeps {
  db: AppDB
  source: BookSource | null
  online?: () => boolean
  now?: () => number
  persist?: () => Promise<boolean>
  /** Site-analytics sink for user-started downloads; absent means nothing is counted. */
  stats?: Pick<SiteStats, 'download'>
}

const PERSIST_KEY = 'storage.persistRequested'
const defaultOnline = () => navigator.onLine

/** A cached copy is stale when the catalog has a newer version of the book. */
export function isStale(book: Book | undefined, file: BookFile): boolean {
  return (
    !!book &&
    book.inDrive === 1 &&
    !!book.md5 &&
    book.md5 !== file.md5 &&
    book.modifiedTime > file.modifiedTime
  )
}

function isAbortError(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { name?: unknown }).name === 'AbortError'
}

function isQuotaError(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { name?: unknown }).name === 'QuotaExceededError'
}

/** Ask for persistent storage once per session, unless it was already requested. */
let persistAsked = false
async function requestPersistOnce(deps: CacheDeps): Promise<void> {
  if (persistAsked) return
  persistAsked = true
  if (await deps.db.settings.get(PERSIST_KEY)) return
  try {
    await (deps.persist ?? requestPersistence)()
  } catch {
    // Best effort: a failed persist request must not fail the store.
  }
  await deps.db.settings.put({
    key: PERSIST_KEY,
    value: true,
    updatedAt: (deps.now ?? Date.now)(),
  })
}

export async function storeBookFile(deps: CacheDeps, book: Book, blob: Blob): Promise<BookFile> {
  const t = (deps.now ?? Date.now)()
  const row: BookFile = {
    bookId: book.id,
    blob,
    size: blob.size,
    md5: book.md5,
    modifiedTime: book.modifiedTime,
    cachedAt: t,
    lastOpenedAt: t,
  }
  try {
    await deps.db.bookFiles.put(row)
  } catch (e) {
    if (isQuotaError(e)) throw withReason(new CacheError('quota'), 'quota')
    throw e
  }
  await requestPersistOnce(deps)
  return row
}

/** Download a book through the source and store it; maps failures to CacheError kinds. */
async function download(
  deps: CacheDeps,
  source: BookSource,
  book: Book,
  opts: { onProgress?: (pct: number | null) => void; signal?: AbortSignal } = {},
  count: boolean,
): Promise<BookFile> {
  let blob: Blob
  try {
    blob = await source.fetchBook(book, { onProgress: opts.onProgress, signal: opts.signal, count })
  } catch (e) {
    if (isAbortError(e)) throw e
    const reason = downloadReason(e, (deps.online ?? defaultOnline)())
    if (e instanceof SourceError && e.kind === 'not-found') throw withReason(new CacheError('not-found'), reason)
    throw withReason(new CacheError('network'), reason)
  }
  return storeBookFile(deps, book, blob)
}

/** Stores a user-started download and records its local read-count bump once stored. */
async function downloadCounted(
  deps: CacheDeps,
  source: BookSource,
  book: Book,
  opts: { onProgress?: (pct: number | null) => void; signal?: AbortSignal } = {},
): Promise<BookFile> {
  const stats = deps.stats
  stats?.download('start', book.id)
  try {
    const stored = await download(deps, source, book, opts, true)
    await bumpReadCount(deps.db, book.id)
    stats?.download('ok', book.id)
    return stored
  } catch (e) {
    const reason = e instanceof CacheError && e.reason ? e.reason : downloadReason(e, (deps.online ?? defaultOnline)())
    stats?.download('fail', book.id, reason)
    throw e
  }
}

export async function getBookFile(
  deps: CacheDeps,
  bookId: string,
  opts: { onProgress?: (pct: number | null) => void; signal?: AbortSignal } = {},
): Promise<GetResult> {
  const online = deps.online ?? defaultOnline
  const now = deps.now ?? Date.now
  const { db, source } = deps
  const file = await db.bookFiles.get(bookId)
  const book = await db.books.get(bookId)

  const hit = async (f: BookFile, usedOld: boolean): Promise<GetResult> => {
    await db.bookFiles.update(bookId, { lastOpenedAt: now() })
    return { blob: f.blob, md5: f.md5, usedOld }
  }

  if (file) {
    if (!book || !isStale(book, file)) return hit(file, false)
    if (online() && source) {
      try {
        const fresh = await downloadCounted(deps, source, book, opts)
        return { blob: fresh.blob, md5: fresh.md5, usedOld: false }
      } catch {
        // Fall through: keep serving the old copy.
      }
    }
    return hit(file, true)
  }

  if (!online() || !source) throw new CacheError('offline')
  if (!book) throw new CacheError('not-found')
  const stored = await downloadCounted(deps, source, book, opts)
  return { blob: stored.blob, md5: stored.md5, usedOld: false }
}

export async function listStaleIds(db: AppDB): Promise<string[]> {
  const files = await db.bookFiles.toArray()
  const books = await db.books.bulkGet(files.map((f) => f.bookId))
  const ids: string[] = []
  files.forEach((f, i) => {
    if (isStale(books[i], f)) ids.push(f.bookId)
  })
  return ids
}

let refreshing: Promise<void> | null = null

/** Re-download every stale book, one at a time. Concurrent calls share one run. */
export function refreshStale(deps: CacheDeps): Promise<void> {
  if (!refreshing) {
    refreshing = runRefresh(deps).finally(() => {
      refreshing = null
    })
  }
  return refreshing
}

async function runRefresh(deps: CacheDeps): Promise<void> {
  const online = deps.online ?? defaultOnline
  const source = deps.source
  if (!online() || !source) return
  for (const id of await listStaleIds(deps.db)) {
    const book = await deps.db.books.get(id)
    if (!book) continue
    try {
      await download(deps, source, book, {}, false)
    } catch (e) {
      console.warn(`book-cache: refresh failed for ${id}`, e)
    }
  }
}

/** Remove a book's local-only row once its cache is gone and it has no live position. */
async function dropIfLocalOnly(db: AppDB, bookId: string): Promise<void> {
  const b = await db.books.get(bookId)
  if (!b || b.inDrive !== 0) return
  const progress = await db.progress.get(bookId)
  if (progress && progress.deleted === 0) return
  await db.books.delete(bookId)
}

export async function deleteCache(db: AppDB, bookId: string): Promise<void> {
  await db.transaction('rw', db.bookFiles, db.books, db.progress, async () => {
    await db.bookFiles.delete(bookId)
    await dropIfLocalOnly(db, bookId)
  })
}

export async function deleteAllCache(db: AppDB): Promise<void> {
  await db.transaction('rw', db.bookFiles, db.books, db.progress, async () => {
    const ids = (await db.bookFiles.toArray()).map((f) => f.bookId)
    await db.bookFiles.clear()
    for (const id of ids) await dropIfLocalOnly(db, id)
  })
}

export async function cacheStats(
  db: AppDB,
): Promise<{ count: number; bytes: number }> {
  const files = await db.bookFiles.toArray()
  return {
    count: files.length,
    bytes: files.reduce((sum, f) => sum + f.size, 0),
  }
}
