import type { AppDB, SiteQueueRow } from '../db/db'
import { queueKey, vnDay, type SiteCount, type UserState } from './site-model'

/** Server window: rows older than VN today minus this many days are dropped (design.md, Sender rules). */
export const SITE_DAY_PAST = 2
/** Hard cap on queued rows; oldest days are dropped first. */
export const SITE_MAX_ROWS = 2000
const DAY_MS = 24 * 60 * 60 * 1000

export interface SiteQueueDeps {
  db: AppDB
  /** `${r2Base}/tally` */
  endpoint: string
  fetch?: typeof fetch
  sendBeacon?: (url: string, data: Blob) => boolean
  now?: () => number
  online?: () => boolean
  locks?: {
    request(name: string, opts: { ifAvailable: true }, cb: (l: unknown) => Promise<void>): Promise<void>
  } | null
}

export interface SiteQueue {
  /** One rw tx: n += item.n per key; writes stats.user when given. Callers fire-and-forget with `void`. */
  count(items: SiteCount[], user?: UserState): Promise<void>
  /** Single-flight, never throws. Not implemented yet (task 2.5). */
  flush(): Promise<void>
  /** pagehide path. Not implemented yet (task 2.6). */
  beacon(): void
  /** Not implemented yet (task 2.6). */
  start(): void
  stop(): void
}

export function createSiteQueue(deps: SiteQueueDeps): SiteQueue {
  const { db } = deps
  const now = deps.now ?? (() => Date.now())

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

  return {
    count,
    async flush(): Promise<void> {},
    beacon(): void {},
    start(): void {},
    stop(): void {},
  }
}
