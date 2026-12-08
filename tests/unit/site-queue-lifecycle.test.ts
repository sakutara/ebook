import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppDB } from '../../src/db/db'
import type { SiteQueueRow } from '../../src/db/db'
import { createSiteQueue } from '../../src/stats/site-queue'
import type { SiteQueue } from '../../src/stats/site-queue'
import type { SiteCount } from '../../src/stats/site-model'

const DAY = 24 * 60 * 60 * 1000
const MIN = 60_000
// 2026-12-05 12:00 in Vietnam (UTC+7)
const NOW = Date.UTC(2026, 11, 5, 5)
const DAY_KEY = '2026-12-05'
const ENDPOINT = 'https://r2.test/tally'

let db: AppDB
let made: SiteQueue[] = []

beforeEach(() => {
  db = new AppDB('sqlc-' + crypto.randomUUID())
  made = []
})

afterEach(async () => {
  for (const q of made) q.stop()
  vi.useRealTimers()
  setVisibility('visible')
  db.close()
  await db.delete()
})

interface Body {
  v: number
  counts: Array<{ day: string; event: string; book: string; dim: string; n: number }>
}

interface Harness {
  q: SiteQueue
  fetch: ReturnType<typeof vi.fn>
  beacon: ReturnType<typeof vi.fn>
  online: { value: boolean }
  clock: { t: number }
}

function harness(opts: { beacon?: (url: string, data: Blob) => boolean; locks?: unknown } = {}): Harness {
  const online = { value: true }
  const clock = { t: NOW }
  const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 200 }))
  const beacon = vi.fn(opts.beacon ?? ((_url: string, _data: Blob) => true))
  const q = createSiteQueue({
    db,
    endpoint: ENDPOINT,
    fetch: fetch as unknown as typeof globalThis.fetch,
    sendBeacon: beacon,
    now: () => clock.t,
    online: () => online.value,
    locks: (opts.locks ?? null) as null,
  })
  made.push(q)
  return { q, fetch, beacon, online, clock }
}

function row(day: string, n = 1, book = '', event = 'pv', dim = 'library'): SiteQueueRow {
  return { key: `${day}|${event}|${book}|${dim}`, day, event, book, dim, n }
}

function sc(day: string, n = 1, event = 'pv', book = '', dim = 'library'): SiteCount {
  return { day, event, book, dim, n }
}

async function seed(rows: SiteQueueRow[]): Promise<void> {
  await db.siteQueue.bulkPut(rows)
}

function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })
}

function bodyOf(init: RequestInit | undefined): Body {
  return JSON.parse(String(init?.body)) as Body
}

function setVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
}

/** Lets the one-time start() flush finish reading the (empty) queue before a test seeds rows. */
function settle(): Promise<void> {
  return new Promise((r) => setTimeout(r, 20))
}

function fireVisibility(): void {
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('site-analytics.queue.subtract (beacon path)', () => {
  it('site-analytics.queue.subtract: beacon sends the rows as a text/plain v1 body, same shape as flush', async () => {
    const h = harness()
    await seed([row(DAY_KEY, 3, 'book-1')])
    h.q.beacon()
    await vi.waitFor(() => expect(h.beacon).toHaveBeenCalledTimes(1))
    const [url, blob] = h.beacon.mock.calls[0] as [string, Blob]
    expect(url).toBe(ENDPOINT)
    expect(blob.type).toBe('text/plain;charset=utf-8')
    expect(JSON.parse(await readBlob(blob))).toEqual({
      v: 1,
      counts: [{ day: DAY_KEY, event: 'pv', book: 'book-1', dim: 'library', n: 3 }],
    })
  })

  it('site-analytics.queue.subtract: beacon sends at most 50 rows', async () => {
    const h = harness()
    const rows = Array.from({ length: 60 }, (_, i) => row(DAY_KEY, 1, `book-${i}`))
    await seed(rows)
    h.q.beacon()
    await vi.waitFor(() => expect(h.beacon).toHaveBeenCalledTimes(1))
    const [, blob] = h.beacon.mock.calls[0] as [string, Blob]
    const body = JSON.parse(await readBlob(blob)) as Body
    expect(body.counts).toHaveLength(50)
  })

  it('site-analytics.queue.subtract: accepted beacon removes the sent rows', async () => {
    const h = harness({ beacon: () => true })
    await seed([row(DAY_KEY, 3)])
    h.q.beacon()
    await vi.waitFor(async () => expect(await db.siteQueue.count()).toBe(0))
  })

  it('site-analytics.queue.subtract: refused beacon (false) keeps the rows unchanged', async () => {
    const h = harness({ beacon: () => false })
    await seed([row(DAY_KEY, 3)])
    h.q.beacon()
    await vi.waitFor(() => expect(h.beacon).toHaveBeenCalledTimes(1))
    await new Promise((r) => setTimeout(r, 20))
    expect(await db.siteQueue.get(`${DAY_KEY}|pv||library`)).toMatchObject({ n: 3 })
  })

  it('site-analytics.queue.subtract: a pv counted while the beacon is handed over leaves n 1', async () => {
    let q!: SiteQueue
    const h = harness({
      beacon: () => {
        void q.count([sc(DAY_KEY, 1)])
        return true
      },
    })
    q = h.q
    await seed([row(DAY_KEY, 3)])
    q.beacon()
    await vi.waitFor(async () => expect((await db.siteQueue.get(`${DAY_KEY}|pv||library`))?.n).toBe(1))
  })

  it('site-analytics.queue.subtract: beacon with an empty queue sends nothing', async () => {
    const h = harness()
    h.q.beacon()
    await new Promise((r) => setTimeout(r, 20))
    expect(h.beacon).not.toHaveBeenCalled()
  })
})

describe('site-analytics.queue.one-tab (lifecycle flushes)', () => {
  it('site-analytics.queue.one-tab: a start-triggered flush sends nothing while another tab holds the lock', async () => {
    const locks = { request: vi.fn(async (_n: string, _o: unknown, cb: (l: unknown) => Promise<void>) => cb(null)) }
    const h = harness({ locks })
    await seed([row(DAY_KEY, 1)])
    h.q.start()
    await vi.waitFor(() => expect(locks.request).toHaveBeenCalledTimes(1))
    expect(h.fetch).not.toHaveBeenCalled()
    expect(await db.siteQueue.count()).toBe(1)
  })
})

describe('site-analytics.lifecycle: start() and stop()', () => {
  it('site-analytics.flush.online: start() flushes once', async () => {
    const h = harness()
    await seed([row(DAY_KEY, 1)])
    h.q.start()
    await vi.waitFor(() => expect(h.fetch).toHaveBeenCalledTimes(1))
    await vi.waitFor(async () => expect(await db.siteQueue.count()).toBe(0))
  })

  it('site-analytics.flush.online: the online event flushes, offline start sends nothing', async () => {
    const h = harness()
    h.online.value = false
    await seed([row(DAY_KEY, 1)])
    h.q.start()
    await new Promise((r) => setTimeout(r, 20))
    expect(h.fetch).not.toHaveBeenCalled()
    h.online.value = true
    globalThis.dispatchEvent(new Event('online'))
    await vi.waitFor(() => expect(h.fetch).toHaveBeenCalledTimes(1))
  })

  it('site-analytics.flush.online: becoming visible flushes, hidden does not', async () => {
    const h = harness()
    setVisibility('hidden')
    h.q.start()
    await settle()
    await seed([row(DAY_KEY, 1)])
    fireVisibility()
    await new Promise((r) => setTimeout(r, 20))
    expect(h.fetch).not.toHaveBeenCalled()
    setVisibility('visible')
    fireVisibility()
    await vi.waitFor(() => expect(h.fetch).toHaveBeenCalledTimes(1))
  })

  it('site-analytics.flush.online: the 5-minute tick flushes while visible with rows', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const h = harness()
    setVisibility('visible')
    h.q.start()
    await new Promise((r) => setTimeout(r, 20))
    expect(h.fetch).not.toHaveBeenCalled() // start flush with no rows sends nothing
    await seed([row(DAY_KEY, 1)])
    vi.advanceTimersByTime(5 * MIN)
    await vi.waitFor(() => expect(h.fetch).toHaveBeenCalledTimes(1))
  })

  it('site-analytics.flush.online: the 5-minute tick does nothing while hidden or with no rows', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const h = harness()
    setVisibility('hidden')
    h.q.start()
    await settle()
    await seed([row(DAY_KEY, 1)])
    vi.advanceTimersByTime(5 * MIN)
    await new Promise((r) => setTimeout(r, 20))
    expect(h.fetch).not.toHaveBeenCalled()
    setVisibility('visible')
    await db.siteQueue.clear()
    vi.advanceTimersByTime(5 * MIN)
    await new Promise((r) => setTimeout(r, 20))
    expect(h.fetch).not.toHaveBeenCalled()
  })

  it('site-analytics.flush.online: leftover rows wait for the next tick, no tight loop', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const h = harness()
    setVisibility('visible')
    await seed(Array.from({ length: 60 }, (_, i) => row(DAY_KEY, 1, `book-${i}`)))
    h.q.start()
    await vi.waitFor(() => expect(h.fetch).toHaveBeenCalledTimes(1))
    await vi.waitFor(async () => expect(await db.siteQueue.count()).toBe(10))
    await new Promise((r) => setTimeout(r, 20))
    expect(h.fetch).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(5 * MIN)
    await vi.waitFor(() => expect(h.fetch).toHaveBeenCalledTimes(2))
    await vi.waitFor(async () => expect(await db.siteQueue.count()).toBe(0))
  })

  it('site-analytics.flush.online: stop() clears the timer and both listeners', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const h = harness()
    setVisibility('visible')
    h.q.start()
    await settle()
    h.q.stop()
    await seed([row(DAY_KEY, 1)])
    vi.advanceTimersByTime(5 * MIN)
    globalThis.dispatchEvent(new Event('online'))
    fireVisibility()
    await new Promise((r) => setTimeout(r, 20))
    expect(h.fetch).not.toHaveBeenCalled()
  })
})
