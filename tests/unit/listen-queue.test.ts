import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppDB } from '../../src/db/db'
import { createListenQueue, LISTEN_DAY_PAST } from '../../src/stats/listen-queue'
import type { ListenRecord } from '../../src/tts/listen-session'

const ENDPOINT = 'https://r2.test/listens'
const CT = 'text/plain;charset=UTF-8'
const NOON_DEC5 = new Date(2026, 11, 5, 12).getTime()
const MIN = 60_000

let db: AppDB
let clock: number
let online: boolean

type Sent = { v: number; sessions: Array<Record<string, unknown>> }

function ok(status = 200) {
  return vi.fn(async (_url: string, _init?: RequestInit) => new Response(null, { status }))
}

function sentBodies(f: { mock: { calls: unknown[][] } }): Sent[] {
  return f.mock.calls.map((c) => {
    const init = c[1] as RequestInit | undefined
    return JSON.parse(String(init?.body)) as Sent
  })
}

function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })
}

function rec(i: number, day = '2026-12-05'): ListenRecord {
  return {
    book: `book-${i}`,
    day,
    engine: 'tinyvoca',
    minutes: 1 + (i % 600),
    music: i % 2 === 0,
    jingle: false,
  }
}

function make(
  fetchFn: typeof fetch,
  sendBeacon?: (url: string, data: Blob) => boolean,
) {
  return createListenQueue({
    db,
    endpoint: ENDPOINT,
    fetch: fetchFn,
    sendBeacon,
    now: () => clock,
    online: () => online,
  })
}

async function rowCount(): Promise<number> {
  return db.table('listenQueue').count()
}

beforeEach(() => {
  db = new AppDB('lq-' + crypto.randomUUID())
  clock = NOON_DEC5
  online = true
})

afterEach(async () => {
  db.close()
  await db.delete()
})

describe('listen-stats.queue (contract B)', () => {
  it('listen-stats.queue.offline-keep: offline records stay queued and nothing else is written', async () => {
    online = false
    const f = ok()
    const q = make(f)
    await q.add(rec(1))
    await q.add(rec(2))
    await q.flush()
    expect(f).not.toHaveBeenCalled()
    expect(await rowCount()).toBe(2)
    expect(await db.outbox.count()).toBe(0)
    expect(await db.settings.get('syncStatus')).toBeUndefined()
  })

  it('listen-stats.queue.offline-keep: a thrown network error keeps the rows', async () => {
    const f = vi.fn(async (_url: string, _init?: RequestInit): Promise<Response> => {
      throw new TypeError('Failed to fetch')
    })
    const q = make(f)
    await q.add(rec(1))
    await expect(q.flush()).resolves.toBeUndefined()
    expect(f).toHaveBeenCalledTimes(1)
    expect(await rowCount()).toBe(1)
    expect(await db.settings.get('syncStatus')).toBeUndefined()
  })

  it('listen-stats.queue.flush-ok: oldest first, at most 50 per text/plain POST, sent rows deleted', async () => {
    const f = ok(200)
    const q = make(f)
    for (let i = 0; i < 120; i++) await q.add(rec(i))
    await q.flush()
    expect(f).toHaveBeenCalledTimes(3)
    const sent = sentBodies(f)
    expect(sent.map((b) => b.sessions.length)).toEqual([50, 50, 20])
    expect(sent[0].sessions[0].book).toBe('book-0')
    expect(sent[2].sessions[19].book).toBe('book-119')
    for (const call of f.mock.calls) {
      const init = call[1] as RequestInit
      expect(init.method).toBe('POST')
      expect(init.headers).toEqual({ 'Content-Type': CT })
    }
    expect(await rowCount()).toBe(0)
  })

  it('listen-stats.queue.flush-ok: start() flushes, the online event flushes, stop() removes the listener', async () => {
    const f = ok(200)
    const q = make(f)
    await q.add(rec(1))
    q.start()
    await vi.waitFor(() => expect(f).toHaveBeenCalledTimes(1))
    await q.add(rec(2))
    globalThis.dispatchEvent(new Event('online'))
    await vi.waitFor(() => expect(f).toHaveBeenCalledTimes(2))
    q.stop()
    await q.add(rec(3))
    globalThis.dispatchEvent(new Event('online'))
    await new Promise((r) => setTimeout(r, 20))
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('listen-stats.queue.bad-request: a 400 or 413 answer deletes the sent rows', async () => {
    const f400 = ok(400)
    const q400 = make(f400)
    await q400.add(rec(1))
    await q400.add(rec(2))
    await q400.flush()
    expect(f400).toHaveBeenCalledTimes(1)
    expect(await rowCount()).toBe(0)

    const f413 = ok(413)
    const q413 = make(f413)
    await q413.add(rec(3))
    await q413.flush()
    expect(f413).toHaveBeenCalledTimes(1)
    expect(await rowCount()).toBe(0)
  })

  it('listen-stats.queue.server-error: 404, 503 and thrown errors keep rows; waits 1, 2, 4, 8, 16, then 30 min; success resets', async () => {
    let mode: number | 'throw' = 503
    const f = vi.fn(async (_url: string, _init?: RequestInit): Promise<Response> => {
      if (mode === 'throw') throw new TypeError('Failed to fetch')
      return new Response(null, { status: mode })
    })
    const q = make(f)
    await q.add(rec(1))

    const waits = [1, 2, 4, 8, 16, 30, 30]
    let calls = 0
    for (const w of waits) {
      await q.flush()
      calls++
      expect(f).toHaveBeenCalledTimes(calls)
      clock += w * MIN - 1
      await q.flush()
      expect(f).toHaveBeenCalledTimes(calls)
      clock += 1
    }
    expect(await rowCount()).toBe(1)

    mode = 'throw'
    await q.flush()
    calls++
    expect(f).toHaveBeenCalledTimes(calls)
    expect(await rowCount()).toBe(1)

    mode = 404
    clock += 30 * MIN
    await q.flush()
    calls++
    expect(f).toHaveBeenCalledTimes(calls)

    mode = 200
    clock += 30 * MIN
    await q.flush()
    calls++
    expect(f).toHaveBeenCalledTimes(calls)
    expect(await rowCount()).toBe(0)

    await q.add(rec(2))
    mode = 503
    await q.flush()
    calls++
    clock += MIN
    await q.flush()
    calls++
    expect(f).toHaveBeenCalledTimes(calls)
  })

  it('listen-stats.queue.drop-old: rows older than device-today minus 2 days are deleted and never sent', async () => {
    expect(LISTEN_DAY_PAST).toBe(2)
    const f = ok(200)
    const q = make(f)
    await q.add(rec(1, '2026-12-02'))
    await q.add(rec(2, '2026-12-03'))
    await q.add(rec(3, '2026-12-05'))
    await q.flush()
    const sent = sentBodies(f)
    expect(sent.flatMap((b) => b.sessions.map((s) => s.book))).toEqual(['book-2', 'book-3'])
    expect(await rowCount()).toBe(0)
  })

  it('listen-stats.queue.cap: a 501st row drops the oldest', async () => {
    const q = make(ok())
    for (let i = 1; i <= 501; i++) await q.add(rec(i))
    expect(await rowCount()).toBe(500)
    const first = await db.table('listenQueue').orderBy('seq').first()
    expect(first.book).toBe('book-2')
  })

  it('listen-stats.queue.single-flight: a flush during a running flush starts no second request', async () => {
    let release!: (r: Response) => void
    const f = vi.fn(
      (_url: string, _init?: RequestInit) =>
        new Promise<Response>((res) => {
          release = res
        }),
    )
    const q = make(f)
    await q.add(rec(1))
    const p1 = q.flush()
    await vi.waitFor(() => expect(f).toHaveBeenCalledTimes(1))
    const p2 = q.flush()
    await new Promise((r) => setTimeout(r, 10))
    expect(f).toHaveBeenCalledTimes(1)
    release(new Response(null, { status: 200 }))
    await Promise.all([p1, p2])
    expect(f).toHaveBeenCalledTimes(1)
    expect(await rowCount()).toBe(0)
  })

  it('listen-stats.queue.beacon: an accepted beacon returns true and the record is not queued', async () => {
    const beacon = vi.fn((_url: string, _data: Blob) => true)
    const q = make(ok(), beacon)
    expect(q.beacon(rec(1))).toBe(true)
    expect(beacon).toHaveBeenCalledTimes(1)
    const [url, blob] = beacon.mock.calls[0]
    expect(url).toBe(ENDPOINT)
    expect(blob.type).toBe(CT.toLowerCase()) // Blob lowercases its MIME type
    const body = JSON.parse(await readBlob(blob)) as Sent
    expect(body).toEqual({
      v: 1,
      sessions: [{ book: 'book-1', day: '2026-12-05', engine: 'tinyvoca', minutes: 2, music: false, jingle: false }],
    })
    expect(await rowCount()).toBe(0)
  })

  it('listen-stats.queue.beacon-fallback: refused, missing or throwing beacon returns false so the caller adds', async () => {
    const refused = make(ok(), vi.fn((_url: string, _data: Blob) => false))
    expect(refused.beacon(rec(1))).toBe(false)
    const missing = make(ok(), undefined)
    expect(missing.beacon(rec(1))).toBe(false)
    const throwing = make(ok(), () => {
      throw new Error('boom')
    })
    expect(throwing.beacon(rec(1))).toBe(false)
    expect(await rowCount()).toBe(0)
    await missing.add(rec(1))
    expect(await rowCount()).toBe(1)
  })

  it('listen-stats.queue.no-identity: each sent item has only the six fields', async () => {
    const f = ok(200)
    const q = make(f)
    await q.add(rec(1))
    await q.flush()
    const item = sentBodies(f)[0].sessions[0]
    expect(Object.keys(item).sort()).toEqual(['book', 'day', 'engine', 'jingle', 'minutes', 'music'])
  })
})
