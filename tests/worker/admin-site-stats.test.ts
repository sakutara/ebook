// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { handle, type Env } from '../../worker/src/handler'
import { siteStore, type SiteRow, type SiteStatsBody } from '../../worker/src/tally'
import { FakeBucket, FakeCache, makeCtx } from './fake-bucket'
import { FakeD1 } from './fake-d1'

const ORIGIN = 'https://ebook.test'
const ALLOWED = 'http://localhost:5174'
const TOKEN = 'test-token'
const DAY_MS = 86_400_000
const VN_OFFSET_MS = 7 * 3_600_000

/** Vietnam calendar date `offsetDays` from today, YYYY-MM-DD. */
function vnDay(offsetDays = 0): string {
  return new Date(Date.now() + VN_OFFSET_MS + offsetDays * DAY_MS).toISOString().slice(0, 10)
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

const authed = (token = TOKEN): RequestInit => ({
  method: 'GET',
  headers: { Authorization: `Bearer ${token}` },
})

const siteRow = (over: Partial<SiteRow> = {}): SiteRow => ({
  day: vnDay(),
  event: 'book.read',
  book: 'mot-cuon',
  dim: 'web',
  n: 1,
  ...over,
})

describe('worker admin site-stats', () => {
  it('worker.admin.site-stats.auth: a request with no token or a wrong token answers 401', async () => {
    const { send } = setup()

    const none = await send(`/admin/site-stats?from=${vnDay(-1)}&to=${vnDay(0)}`)
    expect(none.status).toBe(401)
    expect(none.headers.get('WWW-Authenticate')).toBe('Bearer')

    const wrong = await send(`/admin/site-stats?from=${vnDay(-1)}&to=${vnDay(0)}`, authed('nope'))
    expect(wrong.status).toBe(401)
  })

  it('worker.admin.site-stats.defaults: with from and to omitted the range ends on the Vietnam date and starts 29 days before it', async () => {
    const { db, send } = setup()
    await siteStore(db).add([siteRow({ day: vnDay(-29), n: 3 }), siteRow({ day: vnDay(0), n: 2 })], Date.now())

    const res = await send('/admin/site-stats', authed())

    expect(res.status).toBe(200)
    const body = (await res.json()) as SiteStatsBody
    expect(body.to).toBe(vnDay(0))
    expect(body.from).toBe(vnDay(-29))
    expect(body.days.map((d) => [d.day, d.n])).toEqual(
      expect.arrayContaining([
        [vnDay(-29), 3],
        [vnDay(0), 2],
      ]),
    )
  })

  it('worker.admin.site-stats.unbound: without COUNTS, or when D1 throws, the answer is 503', async () => {
    const unbound = setup(false)
    const res503 = await unbound.send(`/admin/site-stats?from=${vnDay(-1)}&to=${vnDay(0)}`, authed())
    expect(res503.status).toBe(503)

    const failing = setup()
    failing.db.failWith = new Error('D1 down')
    const res = await failing.send(`/admin/site-stats?from=${vnDay(-1)}&to=${vnDay(0)}`, authed())
    expect(res.status).toBe(503)
  })

  it('worker.admin.site-stats.bad-range: from after to, a malformed date, or a span of 367 days answers 400', async () => {
    const { send } = setup()

    const reversed = await send(`/admin/site-stats?from=${vnDay(0)}&to=${vnDay(-1)}`, authed())
    expect(reversed.status).toBe(400)

    const malformed = await send('/admin/site-stats?from=2026-13-01&to=2026-12-08', authed())
    expect(malformed.status).toBe(400)

    // from is already at the retention floor (today - 365), so the 367-day span is measured to to = today + 1.
    const tooLong = await send(`/admin/site-stats?from=${vnDay(-365)}&to=${vnDay(1)}`, authed())
    expect(tooLong.status).toBe(400)
  })
})
