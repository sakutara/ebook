import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppDB } from '../../src/db/db'
import type { SiteQueueRow } from '../../src/db/db'
import { createSiteQueue } from '../../src/stats/site-queue'
import type { SiteQueue } from '../../src/stats/site-queue'
import type { SiteCount } from '../../src/stats/site-model'

const DAY = 24 * 60 * 60 * 1000
// 2026-12-05 12:00 in Vietnam (UTC+7)
const NOW = Date.UTC(2026, 11, 5, 5)
const ENDPOINT = 'https://r2.test/tally'

let db: AppDB

beforeEach(() => {
  db = new AppDB('sqf-' + crypto.randomUUID())
})

afterEach(async () => {
  db.close()
  await db.delete()
})

interface Call {
  url: string
  body: { v: number; counts: Array<{ day: string; event: string; book: string; dim: string; n: number }> }
  contentType: string | undefined
}

type Responder = (call: Call) => Promise<Response>

interface Harness {
  q: SiteQueue
  calls: Call[]
  clock: { t: number }
  setResponder(r: Responder): void
  online: { value: boolean }
}

function harness(opts: { locks?: unknown; responder?: Responder } = {}): Harness {
  const calls: Call[] = []
  const clock = { t: NOW }
  const online = { value: true }
  let responder: Responder = opts.responder ?? (async () => new Response(null, { status: 200 }))
  const fetchStub = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const headers = init?.headers as Record<string, string> | undefined
    const call: Call = {
      url: String(input),
      body: JSON.parse(String(init?.body)) as Call['body'],
      contentType: headers?.['Content-Type'],
    }
    calls.push(call)
    return responder(call)
  }
  const q = createSiteQueue({
    db,
    endpoint: ENDPOINT,
    fetch: fetchStub as typeof fetch,
    now: () => clock.t,
    online: () => online.value,
    locks: (opts.locks ?? null) as null,
  })
  return {
    q,
    calls,
    clock,
    online,
    setResponder(r) {
      responder = r
    },
  }
}

function row(
  day: string,
  n = 1,
  event = 'pv',
  book = '',
  dim = 'library',
): SiteQueueRow {
  return { key: `${day}|${event}|${book}|${dim}`, day, event, book, dim, n }
}

function sc(day: string, n = 1, event = 'pv', book = '', dim = 'library'): SiteCount {
  return { day, event, book, dim, n }
}

const ok = async () => new Response(null, { status: 200 })
const status = (s: number) => async () => new Response(null, { status: s })

describe('site-analytics.flush.online', () => {
  it('site-analytics.flush.online: one POST /tally, text/plain body v1, oldest day first, sent rows leave the queue', async () => {
    await db.siteQueue.bulkPut([row('2026-12-04', 2), row('2026-12-03', 1, 'open', 'book-a', '')])
    const h = harness()

    await h.q.flush()

    expect(h.calls).toHaveLength(1)
    expect(h.calls[0]!.url).toBe(ENDPOINT)
    expect(h.calls[0]!.contentType).toBe('text/plain;charset=UTF-8')
    expect(h.calls[0]!.body).toEqual({
      v: 1,
      counts: [
        { day: '2026-12-03', event: 'open', book: 'book-a', dim: '', n: 1 },
        { day: '2026-12-04', event: 'pv', book: '', dim: 'library', n: 2 },
      ],
    })
    expect(await db.siteQueue.count()).toBe(0)
  })

  it('site-analytics.flush.online: at most 50 rows per POST and n capped at 1000 per row', async () => {
    const rows: SiteQueueRow[] = [row('2026-12-04', 1500)]
    for (let i = 0; i < 60; i++) rows.push(row('2026-12-05', 1, 'open', `book-${i}`, ''))
    await db.siteQueue.bulkPut(rows)
    const h = harness()

    await h.q.flush()
    expect(h.calls).toHaveLength(1)
    expect(h.calls[0]!.body.counts).toHaveLength(50)
    expect(h.calls[0]!.body.counts[0]).toEqual({ day: '2026-12-04', event: 'pv', book: '', dim: 'library', n: 1000 })
    // the 500 over the cap and the 11 open rows not sent stay queued for the next flush
    expect(await db.siteQueue.count()).toBe(12)

    await h.q.flush()
    expect(h.calls).toHaveLength(2)
    // 11 open rows plus the 500 left of the capped row
    expect(h.calls[1]!.body.counts).toHaveLength(12)
    expect(h.calls[1]!.body.counts[0]).toEqual({ day: '2026-12-04', event: 'pv', book: '', dim: 'library', n: 500 })
    expect(await db.siteQueue.count()).toBe(0)
  })

  it('site-analytics.flush.online: offline makes no request and keeps the rows', async () => {
    await db.siteQueue.bulkPut([row('2026-12-05', 3)])
    const h = harness()
    h.online.value = false

    await h.q.flush()

    expect(h.calls).toHaveLength(0)
    expect((await db.siteQueue.toArray()).map((r) => r.n)).toEqual([3])
  })
})

describe('site-analytics.queue.subtract', () => {
  it('site-analytics.queue.subtract: a pv counted while the 200 is pending leaves n 1', async () => {
    await db.siteQueue.bulkPut([row('2026-12-05', 3)])
    const h = harness({
      responder: async () => {
        if (h.calls.length === 1) await h.q.count([sc('2026-12-05')])
        return new Response(null, { status: 200 })
      },
    })

    await h.q.flush()

    expect(h.calls).toHaveLength(1)
    expect(h.calls[0]!.body.counts).toEqual([{ day: '2026-12-05', event: 'pv', book: '', dim: 'library', n: 3 }])
    const rows = await db.siteQueue.toArray()
    expect(rows.map((r) => r.n)).toEqual([1])
  })
})

describe('site-analytics.queue.keep-on-error', () => {
  it.each([
    ['503', status(503)],
    ['404', status(404)],
    ['network failure', async () => { throw new TypeError('Failed to fetch') }],
  ])('site-analytics.queue.keep-on-error: %s keeps the rows', async (_name, responder) => {
    await db.siteQueue.bulkPut([row('2026-12-05', 3)])
    const h = harness({ responder })

    await h.q.flush()

    expect(h.calls).toHaveLength(1)
    expect((await db.siteQueue.toArray()).map((r) => r.n)).toEqual([3])
  })

  it('site-analytics.queue.keep-on-error: the next attempt waits at least 1 minute, then backs off 1 to 30 min', async () => {
    await db.siteQueue.bulkPut([row('2026-12-05', 3)])
    const h = harness({ responder: status(503) })
    const T0 = h.clock.t

    await h.q.flush() // t0: fails, next at t0+60s
    await h.q.flush() // same instant: no request
    expect(h.calls).toHaveLength(1)

    h.clock.t = T0 + 60_000
    await h.q.flush() // fails again, delay doubles to 120s, next at t0+180s
    expect(h.calls).toHaveLength(2)

    h.clock.t = T0 + 120_000
    await h.q.flush() // still waiting
    expect(h.calls).toHaveLength(2)

    h.clock.t = T0 + 180_000
    h.setResponder(ok)
    await h.q.flush() // success resets backoff, queue drained
    expect(h.calls).toHaveLength(3)
    expect(await db.siteQueue.count()).toBe(0)

    await db.siteQueue.bulkPut([row('2026-12-05', 1)])
    h.setResponder(status(500))
    await h.q.flush() // fails: backoff restarts at 1 minute, not 4
    expect(h.calls).toHaveLength(4)
    h.clock.t += 60_000
    await h.q.flush()
    expect(h.calls).toHaveLength(5)
  })

  it('site-analytics.queue.keep-on-error: never throws when the database is unavailable', async () => {
    await db.siteQueue.bulkPut([row('2026-12-05', 3)])
    const h = harness()
    db.close()

    await expect(h.q.flush()).resolves.toBeUndefined()
    expect(h.calls).toHaveLength(0)
  })
})

describe('site-analytics.queue.drop-on-400', () => {
  it.each([400, 413])('site-analytics.queue.drop-on-400: %i deletes the sent rows', async (s) => {
    await db.siteQueue.bulkPut([row('2026-12-05', 3), row('2026-12-04', 2, 'open', 'book-a', '')])
    const h = harness({ responder: status(s) })

    await h.q.flush()

    expect(h.calls).toHaveLength(1)
    expect(await db.siteQueue.count()).toBe(0)
    // dropped rows do not back off: a new row is sent at once
    await db.siteQueue.bulkPut([row('2026-12-05', 1)])
    await h.q.flush()
    expect(h.calls).toHaveLength(2)
  })
})

describe('site-analytics.queue.one-tab', () => {
  interface FakeLocks {
    request(name: string, opts: { ifAvailable: true }, cb: (l: unknown) => Promise<void>): Promise<void>
  }
  // Shared lock manager for two "tabs": ifAvailable callers get null while the lock is held.
  function sharedLocks(): FakeLocks {
    const state = { held: false }
    return {
      async request(_name, opts, cb) {
        if (state.held && opts.ifAvailable) {
          await cb(null)
          return
        }
        state.held = true
        try {
          await cb({})
        } finally {
          state.held = false
        }
      },
    }
  }

  it('site-analytics.queue.one-tab: two tabs flushing at once send one request', async () => {
    await db.siteQueue.bulkPut([row('2026-12-05', 3)])
    const locks = sharedLocks()
    const tabA = harness({ locks })
    const tabB = createSiteQueue({
      db,
      endpoint: ENDPOINT,
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        tabA.calls.push({
          url: String(input),
          body: JSON.parse(String(init?.body)) as Call['body'],
          contentType: undefined,
        })
        return new Response(null, { status: 200 })
      }) as typeof fetch,
      now: () => NOW,
      online: () => true,
      locks,
    })

    await Promise.all([tabA.q.flush(), tabB.flush()])

    expect(tabA.calls).toHaveLength(1)
    expect(await db.siteQueue.count()).toBe(0)
  })

  it('site-analytics.queue.one-tab: concurrent flushes in one tab share a single request', async () => {
    await db.siteQueue.bulkPut([row('2026-12-05', 3)])
    const h = harness()

    await Promise.all([h.q.flush(), h.q.flush()])

    expect(h.calls).toHaveLength(1)
  })
})

describe('site-analytics.queue.stale-drop', () => {
  it('site-analytics.queue.stale-drop: rows 3 days before Vietnam today are deleted without a request', async () => {
    await db.siteQueue.bulkPut([row('2026-12-02', 4), row('2026-12-03', 1)])
    const h = harness()

    await h.q.flush()

    expect(h.calls).toHaveLength(1)
    expect(h.calls[0]!.body.counts.map((c) => c.day)).toEqual(['2026-12-03'])
    expect(await db.siteQueue.count()).toBe(0)
  })

  it('site-analytics.queue.stale-drop: rows that went stale while queued are re-checked at flush time', async () => {
    await db.siteQueue.bulkPut([row('2026-12-04', 2)])
    const h = harness({ responder: status(503) })
    h.clock.t = NOW + 2 * DAY // Vietnam today is 2026-12-07; 2026-12-04 is now 3 days old

    await h.q.flush()

    expect(h.calls).toHaveLength(0)
    expect(await db.siteQueue.count()).toBe(0)
  })
})
