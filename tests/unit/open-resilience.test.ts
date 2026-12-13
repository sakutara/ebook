import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { AppDB, type Book } from '../../src/db/db'
import { getBookFile, storeBookFile, type CacheDeps } from '../../src/cache/book-cache'
import type { BookSource } from '../../src/source/r2-source'
import { isChunkLoadError, reloadOnceForChunkError } from '../../src/util/chunk-reload'

describe('chunk-reload', () => {
  it('detects Safari, Chrome, and Firefox dynamic import errors', () => {
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/a.js'))).toBe(true)
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module: https://x/a.js'))).toBe(true)
    expect(isChunkLoadError(new Error('End of central directory not found'))).toBe(false)
  })

  it('reloads once and enforces cooldown to prevent loops', () => {
    const map = new Map<string, string>()
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    }
    const reload = vi.fn()
    let t = 100_000

    expect(reloadOnceForChunkError({ online: () => false, now: () => t, storage, reload })).toBe(false)
    expect(reload).not.toHaveBeenCalled()

    expect(reloadOnceForChunkError({ online: () => true, now: () => t, storage, reload })).toBe(true)
    expect(reload).toHaveBeenCalledTimes(1)

    // Within 15s cooldown: blocked
    t += 5_000
    expect(reloadOnceForChunkError({ online: () => true, now: () => t, storage, reload })).toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)

    // After 15s cooldown: allowed again
    t += 15_000
    expect(reloadOnceForChunkError({ online: () => true, now: () => t, storage, reload })).toBe(true)
    expect(reload).toHaveBeenCalledTimes(2)
  })
})

describe('book-cache Safari IDB Blob hardening', () => {
  let db: AppDB

  beforeEach(() => {
    db = new AppDB(`resilience-${crypto.randomUUID()}`)
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    await db.delete()
  })

  function book(id = 'a'): Book {
    return {
      id,
      name: `${id}.epub`,
      title: id,
      normTitle: id,
      author: '',
      normAuthor: '',
      genres: [],
      description: '',
      size: 64,
      modifiedTime: 1000,
      md5: 'm1',
      inDrive: 1,
      lastSeenAt: 1000,
      updatedAt: 1000,
    }
  }

  it('stores newly cached books as inline ArrayBuffer instead of Blob', async () => {
    const b = book('a')
    await db.books.put(b)
    const deps: CacheDeps = { db, source: null, online: () => true, now: () => 2000, persist: async () => true }

    await storeBookFile(deps, b, new Blob([new Uint8Array([1, 2, 3, 4])]))
    const row = await db.bookFiles.get('a')
    expect(Object.prototype.toString.call(row?.blob)).toBe('[object ArrayBuffer]')
    expect((row?.blob as ArrayBuffer).byteLength).toBe(4)

    const res = await getBookFile(deps, 'a')
    expect(res.blob).toBeInstanceOf(Blob)
    expect(res.blob.size).toBe(4)
  })

  it('migrates legacy Blob rows to ArrayBuffer on open', async () => {
    const b = book('a')
    await db.books.put(b)
    await db.bookFiles.put({
      bookId: 'a',
      blob: new Uint8Array([1]).buffer,
      size: 3,
      md5: 'm1',
      modifiedTime: 1000,
      cachedAt: 1000,
      lastOpenedAt: 1000,
    })
    // Simulate a real browser returning a legacy Blob from IndexedDB
    const legacyBlob = new Blob([new Uint8Array([5, 6, 7])])
    vi.spyOn(db.bookFiles, 'get').mockResolvedValueOnce({
      bookId: 'a',
      blob: legacyBlob,
      size: 3,
      md5: 'm1',
      modifiedTime: 1000,
      cachedAt: 1000,
      lastOpenedAt: 1000,
    })
    const deps: CacheDeps = { db, source: null, online: () => false, now: () => 3000, persist: async () => true }

    const res = await getBookFile(deps, 'a')
    expect(res.blob.size).toBe(3)
    const row = await db.bookFiles.get('a')
    expect(Object.prototype.toString.call(row?.blob)).toBe('[object ArrayBuffer]')
    expect((row?.blob as ArrayBuffer).byteLength).toBe(3)
  })

  it('auto-recovers when a legacy cached Blob throws Safari NotFoundError', async () => {
    const b = book('a')
    await db.books.put(b)
    const brokenBlob = new Blob([new Uint8Array([1, 2, 3])])
    vi.spyOn(db.bookFiles, 'get').mockResolvedValueOnce({
      bookId: 'a',
      blob: {
        arrayBuffer: () => Promise.reject(new DOMException('The object can not be found here.', 'NotFoundError')),
      } as unknown as Blob,
      size: brokenBlob.size,
      md5: 'm1',
      modifiedTime: 1000,
      cachedAt: 1000,
      lastOpenedAt: 1000,
    })

    const fetchBook = vi.fn(async () => new Blob([new Uint8Array([9, 8, 7, 6])]))
    const source = {
      fetchCatalog: async () => [],
      coverUrl: () => '',
      epubUrl: () => '',
      fetchBook,
      fetchCounts: async () => ({}),
    } as BookSource
    const deps: CacheDeps = { db, source, online: () => true, now: () => 4000, persist: async () => true }

    const res = await getBookFile(deps, 'a')
    expect(fetchBook).toHaveBeenCalledTimes(1)
    expect(res.blob.size).toBe(4)
    expect(Object.prototype.toString.call((await db.bookFiles.get('a'))?.blob)).toBe('[object ArrayBuffer]')
  })
})
