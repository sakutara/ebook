import { afterEach, describe, it, expect, vi } from 'vitest'
import { createSiteStats, setSiteStats, siteStats, type SiteStats } from '../../src/stats/site-stats'
import type { SiteQueue } from '../../src/stats/site-queue'
import type { SiteCount, UserState } from '../../src/stats/site-model'

// 2026-12-08 10:00 Vietnam time (UTC+7) is 03:00 UTC.
const DAY1 = Date.UTC(2026, 11, 8, 3, 0, 0)
const DAY2 = Date.UTC(2026, 11, 9, 3, 0, 0)

interface Fake {
  q: SiteQueue
  items: () => SiteCount[]
  stored: () => UserState | undefined
}

function fakeQueue(): Fake {
  const all: SiteCount[] = []
  let user: UserState | undefined
  const q: SiteQueue = {
    count: vi.fn(async (items: SiteCount[], u?: UserState) => {
      all.push(...items)
      if (u) user = u
    }),
    flush: vi.fn(async () => {}),
    beacon: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  }
  return { q, items: () => all, stored: () => user }
}

function clock(start: number) {
  let t = start
  return { now: () => t, set: (v: number) => { t = v } }
}

/** Lets queued microtasks (touch chain, then counts) run. */
const settle = () => new Promise<void>((r) => setTimeout(r, 0))

afterEach(() => {
  setSiteStats(null)
})

describe('site-analytics: singleton', () => {
  it('site-analytics.singleton: default siteStats() is a no-op that never throws', () => {
    const s = siteStats()
    expect(() => {
      s.pageView('library')
      s.opened('book-a')
      s.openFailed('book-a', 'offline')
      s.download('start', 'book-a')
      s.appError()
      s.touch()
    }).not.toThrow()
  })

  it('site-analytics.singleton: setSiteStats replaces and null restores the no-op', () => {
    const fake = fakeQueue()
    const real = createSiteStats(fake.q, () => DAY1)
    setSiteStats(real)
    expect(siteStats()).toBe(real)
    setSiteStats(null)
    expect(siteStats()).not.toBe(real)
  })
})

describe('site-analytics.pv: pageView', () => {
  it('site-analytics.pv: counts pv with the screen as dim for today', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1)
    s.pageView('settings')
    await settle()
    expect(fake.items()).toContainEqual({ day: '2026-12-08', event: 'pv', book: '', dim: 'settings', n: 1 })
  })

  it('site-analytics.pv: touch runs before the pv is counted', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1)
    s.pageView('library')
    await settle()
    const calls = vi.mocked(fake.q.count).mock.calls
    expect(calls[0]?.[0]).toContainEqual(expect.objectContaining({ event: 'user.new' }))
    expect(calls[1]?.[0]).toEqual([expect.objectContaining({ event: 'pv', dim: 'library' })])
  })
})

describe('site-analytics.users: user flags', () => {
  it('site-analytics.users.same-day: three uses on one day count user.active once', async () => {
    const fake = fakeQueue()
    const readUser = vi.fn(async () => fake.stored() ?? null)
    const s = createSiteStats(fake.q, () => DAY1, readUser)
    s.pageView('library')
    s.pageView('book')
    s.touch()
    await settle()
    const active = fake.items().filter((i) => i.event === 'user.active')
    expect(active).toEqual([{ day: '2026-12-08', event: 'user.active', book: '', dim: '', n: 1 }])
  })

  it('site-analytics.users.same-day: an in-memory lastDay avoids a repeat read on the same day', async () => {
    const fake = fakeQueue()
    const readUser = vi.fn(async () => fake.stored() ?? null)
    const s = createSiteStats(fake.q, () => DAY1, readUser)
    s.pageView('library')
    s.pageView('book')
    s.touch()
    await settle()
    expect(readUser).toHaveBeenCalledTimes(1)
  })

  it('site-analytics.users.new-then-returning: day 1 counts new, week, month and active', async () => {
    const fake = fakeQueue()
    const readUser = vi.fn(async () => fake.stored() ?? null)
    const c = clock(DAY1)
    const s = createSiteStats(fake.q, c.now, readUser)
    s.pageView('library')
    await settle()
    const day1 = fake.items().map((i) => `${i.day}|${i.event}|${i.dim}|${i.n}`)
    expect(day1).toEqual(expect.arrayContaining([
      '2026-12-08|user.new||1',
      '2026-12-08|user.active||1',
      '2026-12-08|user.week|2026-W50|1',
      '2026-12-08|user.month||1',
    ]))
    expect(fake.stored()).toEqual({ first: '2026-12-08', day: '2026-12-08', week: '2026-W50', month: '2026-12' })
  })

  it('site-analytics.users.new-then-returning: day 2 in the same week has only user.active', async () => {
    const fake = fakeQueue()
    const readUser = vi.fn(async () => fake.stored() ?? null)
    const c = clock(DAY1)
    const s = createSiteStats(fake.q, c.now, readUser)
    s.pageView('library')
    await settle()
    const before = fake.items().length
    c.set(DAY2)
    s.pageView('library')
    await settle()
    const day2 = fake.items().slice(before).filter((i) => i.day === '2026-12-09')
    expect(day2.map((i) => i.event).sort()).toEqual(['pv', 'user.active'])
    expect(day2).toContainEqual(expect.objectContaining({ event: 'user.active', n: 1 }))
    expect(day2.some((i) => i.event === 'user.new' || i.event === 'user.week' || i.event === 'user.month')).toBe(false)
  })

  it('site-analytics.users.new-then-returning: no reader means state is treated as null', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1)
    s.touch()
    await settle()
    expect(fake.items().map((i) => i.event)).toContain('user.new')
  })
})

describe('site-analytics.app-error.cap: appError', () => {
  it('site-analytics.app-error.cap: 25 errors in one load count 20 app.error rows', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1)
    for (let i = 0; i < 25; i++) s.appError()
    await settle()
    const errs = fake.items().filter((i) => i.event === 'app.error')
    expect(errs).toHaveLength(20)
    expect(errs.every((i) => i.book === '' && i.dim === '' && i.n === 1)).toBe(true)
  })

  it('site-analytics.app-error.cap: each createSiteStats call (page load) has its own cap', async () => {
    const fake = fakeQueue()
    const first = createSiteStats(fake.q, () => DAY1)
    for (let i = 0; i < 25; i++) first.appError()
    const second = createSiteStats(fake.q, () => DAY1)
    second.appError()
    await settle()
    expect(fake.items().filter((i) => i.event === 'app.error')).toHaveLength(21)
  })
})

describe('site-analytics.open: opened and openFailed', () => {
  it('site-analytics.open.ok: a saved slug book counts one open for today', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1)
    s.opened('my-book-1')
    await settle()
    expect(fake.items()).toContainEqual({ day: '2026-12-08', event: 'open', book: 'my-book-1', dim: '', n: 1 })
  })

  it('site-analytics.open.ok: a non-slug book id is ignored', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1)
    s.opened('Bad_Id')
    s.opened('')
    s.opened('UPPER')
    await settle()
    expect(fake.items().filter((i) => i.event === 'open')).toHaveLength(0)
  })

  it('site-analytics.open.fail: openFailed counts open.fail with the reason as dim', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1)
    s.openFailed('my-book-1', 'corrupt')
    await settle()
    expect(fake.items()).toContainEqual({ day: '2026-12-08', event: 'open.fail', book: 'my-book-1', dim: 'corrupt', n: 1 })
  })
})

describe('site-analytics.dl: download', () => {
  it('site-analytics.dl.ok: start and ok are each counted once for the book', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1)
    s.download('start', 'my-book-1')
    s.download('ok', 'my-book-1')
    await settle()
    const dl = fake.items().filter((i) => i.event.startsWith('dl.'))
    expect(dl).toEqual([
      { day: '2026-12-08', event: 'dl.start', book: 'my-book-1', dim: '', n: 1 },
      { day: '2026-12-08', event: 'dl.ok', book: 'my-book-1', dim: '', n: 1 },
    ])
  })

  it('site-analytics.dl.reasons: fail carries the reason, defaulting to other', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1)
    s.download('fail', 'my-book-1', 'quota')
    s.download('fail', 'my-book-1')
    await settle()
    expect(fake.items().filter((i) => i.event === 'dl.fail').map((i) => i.dim)).toEqual(['quota', 'other'])
  })

  it('site-analytics.dl.ok: non-slug book is ignored', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1)
    s.download('start', 'legacy_id')
    await settle()
    expect(fake.items().filter((i) => i.event.startsWith('dl.'))).toHaveLength(0)
  })
})

describe('site-analytics: exception safety', () => {
  it('site-analytics.safe: a rejecting queue never makes a method throw', async () => {
    const q: SiteQueue = {
      count: vi.fn(async () => { throw new Error('idb down') }),
      flush: vi.fn(async () => {}),
      beacon: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    }
    const s: SiteStats = createSiteStats(q, () => DAY1)
    expect(() => {
      s.pageView('library')
      s.opened('my-book-1')
      s.openFailed('my-book-1', 'other')
      s.download('ok', 'my-book-1')
      s.appError()
      s.touch()
    }).not.toThrow()
    await settle()
  })

  it('site-analytics.safe: a throwing reader and a throwing clock never throw out', () => {
    const fake = fakeQueue()
    const readUser = vi.fn(() => { throw new Error('boom') })
    const s = createSiteStats(fake.q, () => { throw new Error('clock') }, readUser)
    expect(() => {
      s.pageView('library')
      s.touch()
      s.opened('my-book-1')
    }).not.toThrow()
  })
})
