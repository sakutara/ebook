// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { handle, type Env } from '../../worker/src/handler'
import { listenStore, type ListenRow } from '../../worker/src/listens'
import { FakeBucket, FakeCache, makeCtx } from './fake-bucket'
import { FakeD1 } from './fake-d1'

const ORIGIN = 'https://ebook.test'
const ALLOWED = 'http://localhost:5174'
const TOKEN = 'test-token'
const DAY_MS = 86_400_000

function utcDay(offsetDays = 0): string {
  const d = new Date()
  d.setUTCHours(0, 0, 0, 0)
  return new Date(d.getTime() + offsetDays * DAY_MS).toISOString().slice(0, 10)
}

function setup(withCounts = true) {
  const bucket = new FakeBucket()
  const cache = new FakeCache()
  const { ctx } = makeCtx()
  const db = new FakeD1()
  const env: Env = {
    BOOKS: bucket,
    ADMIN_TOKEN: TOKEN,
    ADMIN_ORIGINS: ALLOWED,
    ...(withCounts ? { COUNTS: db } : {}),
  }
  const send = (url: string, init?: RequestInit) =>
    handle(new Request(`${ORIGIN}${url}`, init), env, ctx, cache)
  return { db, send }
}

const authed = (extra: Record<string, string> = {}): RequestInit => ({
  method: 'GET',
  headers: { Authorization: `Bearer ${TOKEN}`, ...extra },
})

const row = (over: Partial<ListenRow> = {}): ListenRow => ({
  day: utcDay(),
  book: 'mot-cuon',
  engine: 'tinyvoca',
  music: 1,
  jingle: 0,
  sessions: 1,
  minutes: 10,
  ...over,
})

describe('worker admin listen-stats', () => {
  it('worker.admin.listen-stats.ok: an authenticated GET answers 200 with the rows in range ordered by day, book', async () => {
    const { db, send } = setup()
    await listenStore(db).add(
      [
        row({ day: utcDay(-2), book: 'zeta' }),
        row({ day: utcDay(-3), book: 'mot-cuon' }),
        row({ day: utcDay(-2), book: 'alpha' }),
        row({ day: utcDay(-10), book: 'outside' }),
      ],
      Date.now(),
    )

    const res = await send(`/admin/listen-stats?from=${utcDay(-5)}&to=${utcDay(0)}`, authed())

    expect(res.status).toBe(200)
    const body = (await res.json()) as { from: string; to: string; rows: ListenRow[] }
    expect(body.from).toBe(utcDay(-5))
    expect(body.to).toBe(utcDay(0))
    expect(body.rows.map((r) => [r.day, r.book])).toEqual([
      [utcDay(-3), 'mot-cuon'],
      [utcDay(-2), 'alpha'],
      [utcDay(-2), 'zeta'],
    ])
    expect(body.rows[0]).toMatchObject({ engine: 'tinyvoca', music: 1, jingle: 0, sessions: 1, minutes: 10 })
  })

  it('worker.admin.listen-stats.defaults: with from and to omitted the range is the last 30 days ending at the UTC date', async () => {
    const { db, send } = setup()
    await listenStore(db).add(
      [row({ day: utcDay(-29), book: 'in-range' }), row({ day: utcDay(-30), book: 'too-old' })],
      Date.now(),
    )

    const res = await send('/admin/listen-stats', authed())

    expect(res.status).toBe(200)
    const body = (await res.json()) as { from: string; to: string; rows: ListenRow[] }
    expect(body.from).toBe(utcDay(-29))
    expect(body.to).toBe(utcDay(0))
    expect(body.rows.map((r) => r.book)).toEqual(['in-range'])
  })

  it('worker.admin.listen-stats.bad-range: from after to, a span over 366 days or an invalid date answers 400', async () => {
    const { send } = setup()

    const reversed = await send(`/admin/listen-stats?from=${utcDay(0)}&to=${utcDay(-1)}`, authed())
    const tooLong = await send(`/admin/listen-stats?from=${utcDay(-367)}&to=${utcDay(0)}`, authed())
    const notADate = await send('/admin/listen-stats?from=2026-13-01&to=2026-12-05', authed())
    const notCalendar = await send('/admin/listen-stats?from=2026-02-30&to=2026-12-05', authed())
    const garbage = await send('/admin/listen-stats?from=yesterday&to=2026-12-05', authed())

    for (const res of [reversed, tooLong, notADate, notCalendar, garbage]) {
      expect(res.status).toBe(400)
      expect(await res.text()).toBe('Bad range')
    }
  })

  it('worker.admin.listen-stats.bad-range: a span of exactly 366 days is accepted', async () => {
    const { send } = setup()

    const res = await send(`/admin/listen-stats?from=${utcDay(-366)}&to=${utcDay(0)}`, authed())

    expect(res.status).toBe(200)
  })

  it('worker.admin.listen-stats.auth: a missing or wrong Bearer token answers 401', async () => {
    const { send } = setup()

    const none = await send('/admin/listen-stats', { method: 'GET' })
    const wrong = await send('/admin/listen-stats', {
      method: 'GET',
      headers: { Authorization: 'Bearer nope' },
    })

    expect(none.status).toBe(401)
    expect(wrong.status).toBe(401)
  })

  it('worker.admin.listen-stats.method: POST answers 405 with Allow GET, OPTIONS', async () => {
    const { send } = setup()

    const post = await send('/admin/listen-stats', { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` } })

    expect(post.status).toBe(405)
    expect(post.headers.get('Allow')).toBe('GET, OPTIONS')
  })

  it('worker.admin.listen-stats.unbound: COUNTS unbound answers 503', async () => {
    const { send } = setup(false)

    const res = await send('/admin/listen-stats', authed())

    expect(res.status).toBe(503)
  })

  it('worker.admin.listen-stats.unbound: a D1 error answers 503', async () => {
    const { db, send } = setup()
    db.failWith = new Error('d1 down')

    const res = await send('/admin/listen-stats', authed())

    expect(res.status).toBe(503)
  })

  it('worker.admin.listen-stats.before-key: the path is routed to the stats handler, not rejected as a bad ADMIN_KEY', async () => {
    const { send } = setup()

    const res = await send('/admin/listen-stats', authed())

    expect(res.status).not.toBe(400)
    expect(res.status).toBe(200)
  })
})
