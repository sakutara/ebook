import type { AppDB, SiteQueueRow } from '../db/db'
import { queueKey, vnDay, type SiteCount, type UserState } from './site-model'

/** Server window: rows older than VN today minus this many days are dropped (design.md, Sender rules). */
export const SITE_DAY_PAST = 2
/** Hard cap on queued rows; oldest days are dropped first. */
export const SITE_MAX_ROWS = 2000
const DAY_MS = 24 * 60 * 60 * 1000
/** Rows per POST (server limit 50). */
const BATCH = 50
/** Per-row n sent in one POST; the rest stays queued. */
const WIRE_N_CAP = 1000
const BACKOFF_FIRST_MS = 60_000
const BACKOFF_MAX_MS = 30 * 60_000
/** Periodic flush while visible and rows exist. */
const TICK_MS = 5 * 60_000

interface SiteLocks {
  request(name: string, opts: { ifAvailable: true }, cb: (l: unknown) => Promise<void>): Promise<void>
}

export interface SiteQueueDeps {
  db: AppDB
  /** `${r2Base}/tally` */
  endpoint: string
  fetch?: typeof fetch
  sendBeacon?: (url: string, data: Blob) => boolean
  now?: () => number
  online?: () => boolean
  /** Omitted: navigator.locks when present. null: no lock (single tab). */
  locks?: SiteLocks | null
}

export interface SiteQueue {
  /** One rw tx: n += item.n per key; writes stats.user when given. Callers fire-and-forget with `void`. */
  count(items: SiteCount[], user?: UserState): Promise<void>
  /** Single-flight, never throws. Keeps rows on 404/5xx/network with backoff; sends nothing offline. */
  flush(): Promise<void>
  /** pagehide path: ≤ 50 rows via sendBeacon; subtracted only when the browser answers true. */
  beacon(): void
  /** flush once; online and visible flush; every 5 min while visible with rows. */
  start(): void
  /** Clears the timer and the listeners. */
  stop(): void
}

export function createSiteQueue(deps: SiteQueueDeps): SiteQueue {
  const { db } = deps
  const now = deps.now ?? (() => Date.now())
  const fetchFn: typeof fetch = deps.fetch ?? ((input, init) => globalThis.fetch(input, init))
  const online = deps.online ?? (() => (typeof navigator !== 'undefined' ? navigator.onLine : true))
  const sendBeacon =
    deps.sendBeacon ??
    (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function'
      ? (url: string, data: Blob) => navigator.sendBeacon(url, data)
      : undefined)

  let listening = false
  let timer: ReturnType<typeof setInterval> | null = null

  async function count(items: SiteCount[], user?: UserState): Promise<void> {
    await db.transaction('rw', db.siteQueue, db.settings, async () => {
      for (const item of items) {
        const key = queueKey(item)
        const existing = await db.siteQueue.get(key)
        const row: SiteQueueRow = existing
          ? { ...existing, n: existing.n + item.n }
          : { key, day: item.day, event: item.event, book: item.book, dim: item.dim, n: item.n }
        await db.siteQueue.put(row)
      }
      if (user) {
        await db.settings.put({ key: 'stats.user', value: user, updatedAt: now() })
      }
      await dropStale()
      await dropOverCap()
    })
  }

  /** Rows older than VN today minus SITE_DAY_PAST are useless to the server. */
  async function dropStale(): Promise<void> {
    const floor = vnDay(now() - SITE_DAY_PAST * DAY_MS)
    await db.siteQueue.where('day').below(floor).delete()
  }

  /** Keeps at most SITE_MAX_ROWS rows, removing the oldest days first. */
  async function dropOverCap(): Promise<void> {
    const excess = (await db.siteQueue.count()) - SITE_MAX_ROWS
    if (excess <= 0) return
    const keys = await db.siteQueue.orderBy('day').limit(excess).primaryKeys()
    await db.siteQueue.bulkDelete(keys)
  }

  let inFlight: Promise<void> | null = null
  let delay = 0
  let nextAt = 0

  function fail(): void {
    delay = delay === 0 ? BACKOFF_FIRST_MS : Math.min(delay * 2, BACKOFF_MAX_MS)
    nextAt = now() + delay
  }

  function succeed(): void {
    delay = 0
    nextAt = 0
  }

  /** Wire body shared by flush and beacon. */
  function payload(batch: SiteQueueRow[]): string {
    const counts = batch.map((r) => ({ day: r.day, event: r.event, book: r.book, dim: r.dim, n: Math.min(r.n, WIRE_N_CAP) }))
    return JSON.stringify({ v: 1, counts })
  }

  /** Returns 'ok' (2xx), 'drop' (400/413) or 'keep' (404, 5xx, network). */
  async function send(batch: SiteQueueRow[]): Promise<'ok' | 'drop' | 'keep'> {
    try {
      const res = await fetchFn(deps.endpoint, {
        method: 'POST',
        body: payload(batch),
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      })
      if (res.ok) return 'ok'
      if (res.status === 400 || res.status === 413) return 'drop'
      return 'keep'
    } catch {
      return 'keep'
    }
  }

  /** Subtracts what was sent; increments made while the request was pending survive. */
  async function subtract(batch: SiteQueueRow[]): Promise<void> {
    await db.transaction('rw', db.siteQueue, async () => {
      for (const sent of batch) {
        const sentN = Math.min(sent.n, WIRE_N_CAP)
        const cur = await db.siteQueue.get(sent.key)
        if (!cur) continue
        const left = cur.n - sentN
        if (left > 0) await db.siteQueue.put({ ...cur, n: left })
        else await db.siteQueue.delete(sent.key)
      }
    })
  }

  async function run(): Promise<void> {
    try {
      await dropStale()
      if (!online()) return
      if (now() < nextAt) return
      await dropStale()
      const batch = await db.siteQueue.orderBy('day').limit(BATCH).toArray()
      if (batch.length === 0) return
      const outcome = await send(batch)
      if (outcome === 'keep') {
        fail()
        return
      }
      succeed()
      if (outcome === 'ok') await subtract(batch)
      else await db.siteQueue.bulkDelete(batch.map((r) => r.key))
    } catch {
      // Best effort: never surfaces to readers.
    }
  }

  async function withLock(work: () => Promise<void>): Promise<void> {
    const locks = deps.locks !== undefined ? deps.locks : defaultLocks()
    if (!locks) return work()
    try {
      await locks.request('site-tally', { ifAvailable: true }, async (lock) => {
        if (lock === null) return // another tab is flushing
        await work()
      })
    } catch {
      // Best effort.
    }
  }

  function flush(): Promise<void> {
    if (!inFlight) {
      inFlight = withLock(run).finally(() => {
        inFlight = null
      })
    }
    return inFlight
  }

  function isVisible(): boolean {
    return typeof document !== 'undefined' && document.visibilityState === 'visible'
  }

  /** Beacon: ≤ 50 rows; subtracted only on true (at-most-once: lost if the browser drops it). */
  function beacon(): void {
    void (async () => {
      try {
        if (!sendBeacon) return
        const batch = await db.siteQueue.orderBy('day').limit(BATCH).toArray()
        if (batch.length === 0) return
        const blob = new Blob([payload(batch)], { type: 'text/plain;charset=UTF-8' })
        if (sendBeacon(deps.endpoint, blob) === true) await subtract(batch)
      } catch {
        // Best effort: pagehide must never throw.
      }
    })()
  }

  /** Periodic tick: flushes only while visible and rows exist. */
  async function tick(): Promise<void> {
    try {
      if (!isVisible()) return
      if ((await db.siteQueue.count()) > 0) await flush()
    } catch {
      // Best effort.
    }
  }

  const onOnline = (): void => {
    void flush()
  }
  const onVisible = (): void => {
    if (isVisible()) void flush()
  }

  return {
    count,
    flush,
    beacon,
    start(): void {
      if (!listening) {
        listening = true
        globalThis.addEventListener('online', onOnline)
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible)
        timer = setInterval(() => void tick(), TICK_MS)
      }
      void flush()
    },
    stop(): void {
      if (!listening) return
      listening = false
      if (timer !== null) clearInterval(timer)
      timer = null
      globalThis.removeEventListener('online', onOnline)
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible)
    },
  }
}

function defaultLocks(): SiteLocks | null {
  if (typeof navigator === 'undefined') return null
  return (navigator as unknown as { locks?: SiteLocks }).locks ?? null
}
