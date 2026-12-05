import type { AppDB } from '../db/db'
import type { ListenEngine, ListenRecord } from '../tts/listen-session'

/** Rows older than device-today minus this many days are dropped (server window). */
export const LISTEN_DAY_PAST = 2
const MAX_ROWS = 500
const BATCH = 50
const BACKOFF_FIRST_MS = 60_000
const BACKOFF_MAX_MS = 30 * 60_000

export interface ListenQueueRow extends ListenRecord {
  seq?: number
  createdAt: number
}

export interface ListenQueueDeps {
  db: AppDB
  /** `${r2Base}/listens` */
  endpoint: string
  fetch?: typeof fetch
  sendBeacon?: (url: string, data: Blob) => boolean
  now?: () => number
  online?: () => boolean
}

export interface ListenQueue {
  /** Drops the oldest rows beyond 500. Never throws. */
  add(r: ListenRecord): Promise<void>
  /** Single-flight; never throws. */
  flush(): Promise<void>
  /** pagehide path: true = handed to the browser, caller must not also add(). */
  beacon(r: ListenRecord): boolean
  /** start() flushes once; online and visible flush. */
  start(): void
  stop(): void
}

interface WireSession {
  book: string
  day: string
  engine: ListenEngine
  minutes: number
  music: boolean
  jingle: boolean
}

function toWire(r: ListenRecord): WireSession {
  return {
    book: r.book,
    day: r.day,
    engine: r.engine,
    minutes: r.minutes,
    music: r.music,
    jingle: r.jingle,
  }
}

function body(sessions: WireSession[]): string {
  return JSON.stringify({ v: 1, sessions })
}

function localDayOf(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function createListenQueue(deps: ListenQueueDeps): ListenQueue {
  const table = deps.db.table<ListenQueueRow, number>('listenQueue')
  const endpoint = deps.endpoint
  const fetchFn: typeof fetch = deps.fetch ?? ((input, init) => globalThis.fetch(input, init))
  const sendBeacon =
    deps.sendBeacon ??
    (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function'
      ? (url: string, data: Blob) => navigator.sendBeacon(url, data)
      : undefined)
  const now = deps.now ?? (() => Date.now())
  const online = deps.online ?? (() => (typeof navigator !== 'undefined' ? navigator.onLine : true))

  let inFlight: Promise<void> | null = null
  let delay = 0
  let nextAt = 0
  let listening = false

  function fail(): void {
    delay = delay === 0 ? BACKOFF_FIRST_MS : Math.min(delay * 2, BACKOFF_MAX_MS)
    nextAt = now() + delay
  }

  function succeed(): void {
    delay = 0
    nextAt = 0
  }

  async function dropOld(): Promise<void> {
    const d = new Date(now())
    d.setDate(d.getDate() - LISTEN_DAY_PAST)
    await table.where('day').below(localDayOf(d)).delete()
  }

  /** Returns true when the batch is settled (2xx, 400 or 413) and its rows may go. */
  async function send(sessions: WireSession[]): Promise<boolean> {
    let status: number
    try {
      const res = await fetchFn(endpoint, {
        method: 'POST',
        body: body(sessions),
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      })
      status = res.status
      if (res.ok || status === 400 || status === 413) return true
      return false
    } catch {
      return false
    }
  }

  async function run(): Promise<void> {
    try {
      await dropOld()
      if (!online()) return
      if (now() < nextAt) return
      for (;;) {
        const batch = await table.limit(BATCH).toArray()
        if (batch.length === 0) return
        const settled = await send(batch.map(toWire))
        if (!settled) {
          fail()
          return
        }
        succeed()
        const keys = batch.map((r) => r.seq).filter((k): k is number => k !== undefined)
        await table.bulkDelete(keys)
      }
    } catch {
      // Never surfaces: the queue is best effort.
    }
  }

  function flush(): Promise<void> {
    if (!inFlight) {
      inFlight = run().finally(() => {
        inFlight = null
      })
    }
    return inFlight
  }

  const onOnline = (): void => {
    void flush()
  }
  const onVisible = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') void flush()
  }

  return {
    async add(r) {
      try {
        await deps.db.transaction('rw', table, async () => {
          await table.add({ ...toWire(r), createdAt: now() })
          const excess = (await table.count()) - MAX_ROWS
          if (excess > 0) await table.bulkDelete(await table.limit(excess).primaryKeys())
        })
      } catch {
        // IndexedDB unavailable or quota: listening is unaffected.
      }
    },
    flush,
    beacon(r) {
      if (!sendBeacon) return false
      try {
        const blob = new Blob([body([toWire(r)])], { type: 'text/plain;charset=UTF-8' })
        return sendBeacon(endpoint, blob) === true
      } catch {
        return false
      }
    },
    start() {
      if (!listening) {
        listening = true
        globalThis.addEventListener('online', onOnline)
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible)
      }
      void flush()
    },
    stop() {
      if (!listening) return
      listening = false
      globalThis.removeEventListener('online', onOnline)
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible)
    },
  }
}
