// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { handle, type Env } from '../../worker/src/handler'
import { vnToday } from '../../worker/src/tally'
import { FakeBucket, FakeCache, makeCtx } from './fake-bucket'
import { FakeD1 } from './fake-d1'

const ORIGIN = 'https://ebook.test'
const URL_TALLY = `${ORIGIN}/tally`

function setup(withCounts = true, db: FakeD1 = new FakeD1()) {
  const bucket = new FakeBucket()
  const cache = new FakeCache()
  const { ctx } = makeCtx()
  const env: Env = {
    BOOKS: bucket,
    ADMIN_TOKEN: 'test-token',
    ADMIN_ORIGINS: 'http://localhost:5174',
    ...(withCounts ? { COUNTS: db } : {}),
  }
  const send = (init?: RequestInit) => handle(new Request(URL_TALLY, init), env, ctx, cache)
  return { db, send }
}

const item = (over: Record<string, unknown> = {}) => ({
  day: vnToday(Date.now()),
  event: 'open',
  book: 'mot-cuon',
  dim: '',
  n: 1,
  ...over,
})

const post = (body: unknown): RequestInit => ({
  method: 'POST',
  body: typeof body === 'string' ? body : JSON.stringify(body),
  headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
})

describe('worker tally route', () => {
  it('worker.tally.ok: two items with the same key and n 2 and 3 answer 200 and the row grows by 5', async () => {
    const { db, send } = setup()

    const res = await send(post({ v: 1, counts: [item({ n: 2 }), item({ n: 3 })] }))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ accepted: 2, rejected: 0 })
    const rows = db.peekSite()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ event: 'open', book_id: 'mot-cuon', n: 5 })
  })

  it('worker.tally.limits: a non-JSON body, 0 items and 51 items answer 400 and store nothing', async () => {
    const { db, send } = setup()
    const bodies: unknown[] = [
      'not json{',
      { v: 1 },
      { v: 1, counts: [] },
      { v: 1, counts: Array.from({ length: 51 }, () => item()) },
    ]

    for (const body of bodies) {
      const res = await send(post(body))
      expect(res.status).toBe(400)
    }

    expect(db.batchCount).toBe(0)
    expect(db.peekSite()).toHaveLength(0)
  })

  it('worker.tally.limits: a body over 16 384 bytes answers 413 and stores nothing', async () => {
    const { db, send } = setup()
    const padded = JSON.stringify({ v: 1, counts: [item()] }) + ' '.repeat(16_385)

    const res = await send(post(padded))

    expect(res.status).toBe(413)
    expect(db.batchCount).toBe(0)
  })

  it('worker.tally.limits: a declared Content-Length over 16 384 bytes answers 413', async () => {
    const { db, send } = setup()

    const res = await send({
      method: 'POST',
      body: JSON.stringify({ v: 1, counts: [item()] }),
      headers: { 'Content-Type': 'text/plain;charset=UTF-8', 'Content-Length': '16385' },
    })

    expect(res.status).toBe(413)
    expect(db.batchCount).toBe(0)
  })

  it('worker.tally.limits: GET and PUT answer 405 with Allow', async () => {
    const { send } = setup()

    for (const method of ['GET', 'PUT']) {
      const res = await send({ method })
      expect(res.status).toBe(405)
      expect(res.headers.get('Allow')).toBe('POST, OPTIONS')
    }
  })

  it('worker.tally.cors: every answer carries Access-Control-Allow-Origin * and OPTIONS answers 204', async () => {
    const { send } = setup()

    const ok = await send(post({ v: 1, counts: [item()] }))
    const bad = await send(post('not json{'))
    const method = await send({ method: 'PUT' })
    const opt = await send({ method: 'OPTIONS' })

    for (const res of [ok, bad, method]) {
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*')
    }
    expect(opt.status).toBe(204)
    expect(opt.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect(opt.headers.get('Access-Control-Allow-Methods')).toBe('POST, OPTIONS')
    expect(opt.headers.get('Access-Control-Allow-Headers')).toBe('Content-Type')
  })

  it('worker.tally.unbound: with COUNTS unbound the answer is 503', async () => {
    const { send } = setup(false)

    const res = await send(post({ v: 1, counts: [item()] }))

    expect(res.status).toBe(503)
  })

  it('worker.tally.unbound: when the batch throws the answer is 503 and nothing is stored', async () => {
    const db = new FakeD1()
    const broken = Object.create(db) as FakeD1
    broken.batch = async () => {
      throw new Error('D1 down')
    }
    const { send } = setup(true, broken)

    const res = await send(post({ v: 1, counts: [item()] }))

    expect(res.status).toBe(503)
    expect(db.peekSite()).toHaveLength(0)
  })
})
