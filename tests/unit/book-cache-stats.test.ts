import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppDB, type Book } from '../../src/db/db'
import { SourceError, type BookSource } from '../../src/source/r2-source'
import { CacheError, getBookFile, refreshStale, type CacheDeps } from '../../src/cache/book-cache'
import { READ_COUNTS_KEY, type ReadCountsValue } from '../../src/catalog/read-counts'
import type { DlReason } from '../../src/stats/site-model'

const NOW = 1_700_000_000_000
const T = 1_600_000_000_000

let db: AppDB

beforeEach(() => {
  db = new AppDB('t-' + crypto.randomUUID())
})

afterEach(async () => {
  vi.restoreAllMocks()
  await db.delete()
})

function book(id: string, over: Partial<Book> = {}): Book {
  return {
    id,
    name: `${id}.epub`,
    title: id,
    normTitle: id,
    author: '',
    normAuthor: '',
    genres: [],
    description: '',
    size: 1_000,
    modifiedTime: T,
    md5: 'm1',
    inDrive: 1,
    lastSeenAt: NOW,
    updatedAt: NOW,
    ...over,
  }
}

type Call = { kind: 'start' | 'ok' | 'fail'; book: string; reason?: DlReason }

interface Sink {
  download: (kind: 'start' | 'ok' | 'fail', book: string, reason?: DlReason) => void
}

/** Records every stats call; `log` interleaves stats calls with fetches to check ordering. */
function makeSink(log: string[]): { sink: Sink; calls: Call[] } {
  const calls: Call[] = []
  const sink: Sink = {
    download(kind, b, reason) {
      calls.push({ kind, book: b, reason })
      log.push(`stats:${kind}`)
    },
  }
  return { sink, calls }
}

/** Fake source: logs each fetch, then fails with `fail` (if given) or returns a blob. */
function makeSource(log: string[], fail?: () => Error): BookSource {
  const fetchBook: BookSource['fetchBook'] = async (b) => {
    log.push('fetch')
    await Promise.resolve()
    if (fail) throw fail()
    return new Blob([new Uint8Array(b.size)])
  }
  return { fetchCatalog: async () => [], coverUrl: () => '', epubUrl: () => '', fetchBook } as BookSource
}

function makeDeps(source: BookSource | null, sink: Sink, over: Partial<CacheDeps> = {}): CacheDeps {
  return {
    db,
    source,
    online: () => true,
    now: () => NOW,
    persist: async () => true,
    stats: sink,
    ...over,
  }
}

async function failure(p: Promise<unknown>): Promise<unknown> {
  return p.then(
    () => {
      throw new Error('expected rejection')
    },
    (e: unknown) => e,
  )
}

describe('site-analytics.dl.ok: user-started download counts start then ok', () => {
  it('site-analytics.dl.ok: emits start before the fetch and ok after the local read-count bump', async () => {
    await db.books.put(book('a'))
    const log: string[] = []
    const { sink, calls } = makeSink(log)
    const source = makeSource(log)
    const okSeen: { bumped: boolean } = { bumped: false }
    let okRead: Promise<void> = Promise.resolve()
    const realDownload = sink.download
    sink.download = (kind, b, reason) => {
      if (kind === 'ok') {
        // bumpReadCount must already have written the local bump when ok is emitted.
        okRead = db.settings.get(READ_COUNTS_KEY).then((row) => {
          const v = row?.value as ReadCountsValue | undefined
          okSeen.bumped = v?.bumps?.a !== undefined
        })
      }
      realDownload(kind, b, reason)
    }

    const res = await getBookFile(makeDeps(source, sink), 'a')

    expect(res.blob.size).toBe(1_000)
    expect(calls).toEqual([
      { kind: 'start', book: 'a', reason: undefined },
      { kind: 'ok', book: 'a', reason: undefined },
    ])
    expect(log).toEqual(['stats:start', 'fetch', 'stats:ok'])
    await okRead
    expect(okSeen.bumped).toBe(true)
  })
})

describe('site-analytics.dl.reasons: failed user-started download counts fail with a reason', () => {
  it('site-analytics.dl.reasons: network failure while online is reason network and CacheError.reason is set', async () => {
    await db.books.put(book('a'))
    const log: string[] = []
    const { sink, calls } = makeSink(log)
    const err = await failure(
      getBookFile(makeDeps(makeSource(log, () => new SourceError('network')), sink), 'a'),
    )

    expect(err).toBeInstanceOf(CacheError)
    expect((err as CacheError).kind).toBe('network')
    expect((err as CacheError).reason).toBe('network')
    expect(calls).toEqual([
      { kind: 'start', book: 'a', reason: undefined },
      { kind: 'fail', book: 'a', reason: 'network' },
    ])
  })

  it('site-analytics.dl.reasons: going offline mid-stream is reason offline', async () => {
    await db.books.put(book('a'))
    const log: string[] = []
    const { sink, calls } = makeSink(log)
    // Online when the download starts, offline by the time it fails (mid-stream drop).
    let checks = 0
    await failure(
      getBookFile(
        makeDeps(makeSource(log, () => new SourceError('network')), sink, { online: () => ++checks === 1 }),
        'a',
      ),
    )

    expect(calls[1]).toEqual({ kind: 'fail', book: 'a', reason: 'offline' })
  })

  it('site-analytics.dl.reasons: Huy tai (AbortError) is reason cancelled and the AbortError is rethrown unchanged', async () => {
    await db.books.put(book('a'))
    const log: string[] = []
    const { sink, calls } = makeSink(log)
    const original = new DOMException('The operation was aborted.', 'AbortError')
    const err = await failure(getBookFile(makeDeps(makeSource(log, () => original), sink), 'a'))

    expect(err).toBe(original)
    expect(calls[1]).toEqual({ kind: 'fail', book: 'a', reason: 'cancelled' })
  })

  it('site-analytics.dl.reasons: HTTP 500 is reason server', async () => {
    await db.books.put(book('a'))
    const log: string[] = []
    const { sink, calls } = makeSink(log)
    const err = await failure(
      getBookFile(makeDeps(makeSource(log, () => new SourceError('server', 500)), sink), 'a'),
    )

    expect((err as CacheError).kind).toBe('network')
    expect((err as CacheError).reason).toBe('server')
    expect(calls[1]).toEqual({ kind: 'fail', book: 'a', reason: 'server' })
  })

  it('site-analytics.dl.reasons: quota error on store is reason quota', async () => {
    await db.books.put(book('a'))
    const log: string[] = []
    const { sink, calls } = makeSink(log)
    const makeSourceOk = makeSource(log)
    vi.spyOn(db.bookFiles, 'put').mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'))

    const err = await failure(getBookFile(makeDeps(makeSourceOk, sink), 'a'))

    expect((err as CacheError).kind).toBe('quota')
    expect((err as CacheError).reason).toBe('quota')
    expect(calls[1]).toEqual({ kind: 'fail', book: 'a', reason: 'quota' })
  })
})

describe('site-analytics.dl.refresh-silent: background refresh counts nothing', () => {
  it('site-analytics.dl.refresh-silent: refreshStale re-downloads a stale book with no stats calls', async () => {
    await db.books.put(book('a', { md5: 'new', modifiedTime: T + 1 }))
    await db.bookFiles.put({
      bookId: 'a',
      blob: new Blob([new Uint8Array(10)]),
      size: 10,
      md5: 'old',
      modifiedTime: T,
      cachedAt: NOW,
      lastOpenedAt: NOW,
    })
    const log: string[] = []
    const { sink, calls } = makeSink(log)
    const source = makeSource(log)

    await refreshStale(makeDeps(source, sink))

    expect(log).toEqual(['fetch'])
    expect(calls).toEqual([])
  })
})
