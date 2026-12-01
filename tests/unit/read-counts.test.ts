import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppDB } from '../../src/db/db'
import {
  READ_COUNTS_KEY,
  bumpReadCount,
  refreshReadCounts,
  shownCounts,
  type ReadCountsValue,
} from '../../src/catalog/read-counts'
import { SourceError, type BookSource } from '../../src/source/r2-source'
import { setOnline } from '../setup'

let db: AppDB

const MIN = 60_000

async function stored(): Promise<ReadCountsValue | undefined> {
  const row = await db.settings.get(READ_COUNTS_KEY)
  return row?.value as ReadCountsValue | undefined
}

async function seed(value: ReadCountsValue): Promise<void> {
  await db.settings.put({ key: READ_COUNTS_KEY, value, updatedAt: 0 })
}

function fakeSource(counts: () => Promise<Record<string, number>>): BookSource & { fetchCounts: ReturnType<typeof vi.fn> } {
  const fetchCounts = vi.fn(counts)
  return {
    fetchCatalog: vi.fn(),
    coverUrl: vi.fn(),
    epubUrl: vi.fn(),
    fetchBook: vi.fn(),
    fetchCounts,
  } as unknown as BookSource & { fetchCounts: ReturnType<typeof vi.fn> }
}

beforeEach(async () => {
  db = new AppDB(`read-counts-${Math.random().toString(36).slice(2)}`)
  await db.open()
  setOnline(true)
})

afterEach(async () => {
  setOnline(true)
  db.close()
  await db.delete()
})

describe('catalog.read-counts.fetch', () => {
  it('catalog.read-counts.fetch: refresh stores server counts and sets fetchedAt', async () => {
    const source = fakeSource(async () => ({ 'dau-pha': 5, 'bach-long': 2 }))
    await refreshReadCounts({ db, source, now: () => 1000 })

    const v = await stored()
    expect(v?.counts).toEqual({ 'dau-pha': 5, 'bach-long': 2 })
    expect(v?.fetchedAt).toBe(1000)
    expect(v?.bumps).toEqual({})
  })
})

describe('catalog.read-counts.offline', () => {
  it('catalog.read-counts.offline: offline refresh makes no request and keeps stored numbers', async () => {
    await seed({ fetchedAt: 1, counts: { a: 7 }, bumps: {} })
    const source = fakeSource(async () => ({ a: 99 }))
    setOnline(false)

    await refreshReadCounts({ db, source, now: () => 2 })

    expect(source.fetchCounts).not.toHaveBeenCalled()
    expect((await stored())?.counts).toEqual({ a: 7 })
    expect(shownCounts(await stored(), 2)).toEqual({ a: 7 })
  })

  it('catalog.read-counts.offline: null source does nothing and does not throw', async () => {
    await expect(refreshReadCounts({ db, source: null })).resolves.toBeUndefined()
    expect(await stored()).toBeUndefined()
  })
})

describe('catalog.read-counts.resync', () => {
  it('catalog.read-counts.resync: a completed sync replaces stored counts with new server numbers', async () => {
    await seed({ fetchedAt: 1, counts: { a: 7, gone: 3 }, bumps: {} })
    const source = fakeSource(async () => ({ a: 8 }))

    await refreshReadCounts({ db, source, now: () => 500 })

    const v = await stored()
    expect(v?.counts).toEqual({ a: 8 })
    expect(v?.fetchedAt).toBe(500)
  })
})

describe('catalog.read-counts.never-fetched', () => {
  it('catalog.read-counts.never-fetched: shownCounts is undefined when counts were never fetched', async () => {
    expect(shownCounts(await stored(), 0)).toBeUndefined()
  })

  it('catalog.read-counts.never-fetched: a failed first fetch leaves no row behind', async () => {
    const source = fakeSource(async () => {
      throw new SourceError('server', 503)
    })
    await refreshReadCounts({ db, source })
    expect(shownCounts(await stored(), 0)).toBeUndefined()
  })
})

describe('catalog.read-counts.unavailable', () => {
  it('catalog.read-counts.unavailable: a 503 or invalid JSON keeps the stored value and does not throw', async () => {
    await seed({ fetchedAt: 1, counts: { a: 4 }, bumps: {} })

    const busy = fakeSource(async () => {
      throw new SourceError('server', 503)
    })
    await expect(refreshReadCounts({ db, source: busy, now: () => 9 })).resolves.toBeUndefined()

    const broken = fakeSource(async () => {
      throw new SourceError('invalid')
    })
    await expect(refreshReadCounts({ db, source: broken, now: () => 9 })).resolves.toBeUndefined()

    expect(await stored()).toEqual({ fetchedAt: 1, counts: { a: 4 }, bumps: {} })
  })

  it('catalog.read-counts.unavailable: a non-Error rejection is swallowed too', async () => {
    const source = fakeSource(() => Promise.reject('boom'))
    await expect(refreshReadCounts({ db, source })).resolves.toBeUndefined()
  })
})

describe('catalog.read-counts.bump', () => {
  it('catalog.read-counts.bump: after a counted download the shown count is the old server value + 1', async () => {
    await seed({ fetchedAt: 1, counts: { a: 4 }, bumps: {} })

    await bumpReadCount(db, 'a', 1000)

    expect(shownCounts(await stored(), 1000)).toEqual({ a: 5 })
    expect((await stored())?.bumps).toEqual({ a: { n: 5, at: 1000 } })
  })

  it('catalog.read-counts.bump: a bump of a book with no server count shows 1', async () => {
    await seed({ fetchedAt: 1, counts: {}, bumps: {} })
    await bumpReadCount(db, 'new', 1000)
    expect(shownCounts(await stored(), 1000)).toEqual({ new: 1 })
  })

  it('catalog.read-counts.bump: a second bump uses the value already shown', async () => {
    await seed({ fetchedAt: 1, counts: { a: 4 }, bumps: {} })
    await bumpReadCount(db, 'a', 1000)
    await bumpReadCount(db, 'a', 2000)
    expect(shownCounts(await stored(), 2000)).toEqual({ a: 6 })
  })

  it('catalog.read-counts.bump: a refresh with a lower server value does not undo the bump', async () => {
    await seed({ fetchedAt: 1, counts: { a: 4 }, bumps: {} })
    await bumpReadCount(db, 'a', 1000)
    const source = fakeSource(async () => ({ a: 4 }))
    await refreshReadCounts({ db, source, now: () => 2000 })
    expect(shownCounts(await stored(), 2000)).toEqual({ a: 5 })
  })

  it('catalog.read-counts.bump: bumpReadCount never throws', async () => {
    await expect(bumpReadCount(db, 'a', 1)).resolves.toBeUndefined()
    await db.close()
    await expect(bumpReadCount(db, 'a', 2)).resolves.toBeUndefined()
  })
})

describe('catalog.read-counts.bump-expiry', () => {
  it('catalog.read-counts.bump-expiry: a bump older than 10 minutes is dropped', async () => {
    await seed({ fetchedAt: 1, counts: { a: 4 }, bumps: {} })
    await bumpReadCount(db, 'a', 1000)
    expect(shownCounts(await stored(), 1000 + 10 * MIN)).toEqual({ a: 5 })
    expect(shownCounts(await stored(), 1000 + 10 * MIN + 1)).toEqual({ a: 4 })
  })

  it('catalog.read-counts.bump-expiry: a bump is dropped once the server value reaches it', async () => {
    await seed({ fetchedAt: 1, counts: { a: 4 }, bumps: {} })
    await bumpReadCount(db, 'a', 1000)
    const source = fakeSource(async () => ({ a: 5 }))
    await refreshReadCounts({ db, source, now: () => 2000 })
    expect(shownCounts(await stored(), 2000)).toEqual({ a: 5 })
  })

  it('catalog.read-counts.bump-expiry: a server value above the bump wins', async () => {
    await seed({ fetchedAt: 1, counts: { a: 4 }, bumps: {} })
    await bumpReadCount(db, 'a', 1000)
    const source = fakeSource(async () => ({ a: 12 }))
    await refreshReadCounts({ db, source, now: () => 2000 })
    expect(shownCounts(await stored(), 2000)).toEqual({ a: 12 })
  })
})
