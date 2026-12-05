// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { handle, type Env } from '../../worker/src/handler'
import { listenStore } from '../../worker/src/listens'
import { FakeBucket, FakeCache, makeCtx } from './fake-bucket'
import { FakeD1 } from './fake-d1'

const ORIGIN = 'https://ebook.test'
const URL_LISTENS = `${ORIGIN}/listens`

function setup(withCounts = true) {
  const bucket = new FakeBucket()
  const cache = new FakeCache()
  const { ctx } = makeCtx()
  const db = new FakeD1()
  const env: Env = {
    BOOKS: bucket,
    ADMIN_TOKEN: 'test-token',
    ADMIN_ORIGINS: 'http://localhost:5174',
    ...(withCounts ? { COUNTS: db } : {}),
  }
  const send = (init?: RequestInit) => handle(new Request(URL_LISTENS, init), env, ctx, cache)
  return { db, send }
}

const today = (offsetDays = 0): string => {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + offsetDays)
  return d.toISOString().slice(0, 10)
}

const session = (over: Record<string, unknown> = {}) => ({
  book: 'mot-cuon',
  day: today(),
  engine: 'tinyvoca',
  minutes: 12,
  music: true,
  jingle: false,
  ...over,
})

const post = (body: unknown): RequestInit => ({
  method: 'POST',
  body: typeof body === 'string' ? body : JSON.stringify(body),
  headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
})

async function storedRows(db: FakeD1) {
  return listenStore(db).range('2000-01-01', '2100-01-01')
}

describe('worker listens route', () => {
  it('worker.listens.ok: a valid batch answers 200 with accepted and rejected counts', async () => {
    const { db, send } = setup()

    const res = await send(post({ v: 1, sessions: [session(), session()] }))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ accepted: 2, rejected: 0 })
    const rows = await storedRows(db)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ book: 'mot-cuon', sessions: 2, minutes: 24 })
  })

  it('worker.listens.partial: one valid and one invalid item answers 200 and stores only the valid one', async () => {
    const { db, send } = setup()

    const res = await send(post({ v: 1, sessions: [session(), session({ book: 'Bad Slug' })] }))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ accepted: 1, rejected: 1 })
    const rows = await storedRows(db)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ book: 'mot-cuon', sessions: 1, minutes: 12 })
  })

  it('worker.listens.bad-body: non-JSON, missing sessions, 0 items and 51 items answer 400 and store nothing', async () => {
    const { db, send } = setup()
    const bodies: unknown[] = [
      'not json{',
      { v: 1 },
      { v: 1, sessions: [] },
      { v: 1, sessions: Array.from({ length: 51 }, () => session()) },
    ]

    for (const body of bodies) {
      const res = await send(post(body))
      expect(res.status).toBe(400)
    }

    expect(db.batchCount).toBe(0)
    expect(db.log).toHaveLength(0)
  })

  it('worker.listens.too-big: a body over 16 384 bytes answers 413 and stores nothing', async () => {
    const { db, send } = setup()
    const padded = JSON.stringify({ v: 1, sessions: [session()] }) + ' '.repeat(16_385)

    const res = await send(post(padded))

    expect(res.status).toBe(413)
    expect(db.batchCount).toBe(0)
  })

  it('worker.listens.too-big: a declared Content-Length over 16 384 bytes answers 413', async () => {
    const { db, send } = setup()
    const body = JSON.stringify({ v: 1, sessions: [session()] })

    const res = await send({
      method: 'POST',
      body,
      headers: { 'Content-Type': 'text/plain;charset=UTF-8', 'Content-Length': '16385' },
    })

    expect(res.status).toBe(413)
    expect(db.batchCount).toBe(0)
  })

  it('worker.listens.method: GET and PUT answer 405 with Allow, OPTIONS answers 204 with the allowed method and header', async () => {
    const { send } = setup()

    for (const method of ['GET', 'PUT']) {
      const res = await send({ method })
      expect(res.status).toBe(405)
      expect(res.headers.get('Allow')).toBe('POST, OPTIONS')
    }

    const opt = await send({ method: 'OPTIONS' })
    expect(opt.status).toBe(204)
    expect(opt.headers.get('Access-Control-Allow-Methods')).toBe('POST, OPTIONS')
    expect(opt.headers.get('Access-Control-Allow-Headers')).toBe('Content-Type')
  })

  it('worker.listens.unbound: with COUNTS unbound the answer is 503', async () => {
    const { send } = setup(false)

    const res = await send(post({ v: 1, sessions: [session()] }))

    expect(res.status).toBe(503)
  })

  it('worker.listens.d1-fail: a failing D1 batch answers 503 after the write was attempted', async () => {
    const { db, send } = setup()
    db.failWith = new Error('D1 down')

    const res = await send(post({ v: 1, sessions: [session()] }))

    expect(res.status).toBe(503)
    expect(db.batchCount).toBe(1)
    db.failWith = null
    expect(await storedRows(db)).toHaveLength(0)
  })

  it('worker.listens.cors: every answer carries Access-Control-Allow-Origin *', async () => {
    const { send } = setup()
    const responses = [
      await send(post({ v: 1, sessions: [session()] })),
      await send(post('nope')),
      await send({ method: 'GET' }),
      await send({ method: 'OPTIONS' }),
      await send({ method: 'POST', body: 'x'.repeat(16_385) }),
    ]

    for (const res of responses) {
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*')
    }
  })
})
