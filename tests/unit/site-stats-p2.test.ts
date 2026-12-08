import { afterEach, describe, it, expect, vi } from 'vitest'
import { createSiteStats, setSiteStats, type SiteStats } from '../../src/stats/site-stats'
import type { SiteQueue } from '../../src/stats/site-queue'
import type { SiteCount, UserState } from '../../src/stats/site-model'

// 2026-12-08 10:00 Vietnam time (UTC+7) is 03:00 UTC.
const DAY1 = Date.UTC(2026, 11, 8, 3, 0, 0)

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

const ctxOf = (over: Partial<{ mode: 'standalone' | 'browser'; version: string; online: boolean }> = {}) => () => ({
  mode: 'standalone' as const,
  version: '1.2.3',
  online: true,
  ...over,
})

afterEach(() => {
  setSiteStats(null)
})

describe('site-analytics.p2.hour: pageView counts pv.hour', () => {
  it('site-analytics.p2.hour: a page view at 13:05 UTC counts pv.hour 20 next to the pv', async () => {
    const fake = fakeQueue()
    const s: SiteStats = createSiteStats(fake.q, () => Date.UTC(2026, 11, 8, 13, 5, 0), undefined, ctxOf())
    s.pageView('library')
    await settle()
    expect(fake.items()).toContainEqual({ day: '2026-12-08', event: 'pv.hour', book: '', dim: '20', n: 1 })
    expect(fake.items()).toContainEqual({ day: '2026-12-08', event: 'pv', book: '', dim: 'library', n: 1 })
  })

  it('site-analytics.p2.hour-midnight: 16:59 and 17:00 UTC count hour 23 then 00 on the next Vietnam day', async () => {
    const fake = fakeQueue()
    const c = clock(Date.UTC(2026, 11, 8, 16, 59, 0))
    const s = createSiteStats(fake.q, c.now, undefined, ctxOf())
    s.pageView('library')
    await settle()
    c.set(Date.UTC(2026, 11, 8, 17, 0, 0))
    s.pageView('library')
    await settle()
    const hours = fake.items().filter((i) => i.event === 'pv.hour').map((i) => `${i.day}|${i.dim}`)
    expect(hours).toEqual(['2026-12-08|23', '2026-12-09|00'])
  })

  it('site-analytics.p2.hour: pv and pv.hour are queued in the same count call', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1, undefined, ctxOf())
    s.pageView('book')
    await settle()
    const calls = vi.mocked(fake.q.count).mock.calls
    const pvCall = calls.find((c) => c[0].some((i) => i.event === 'pv'))
    expect(pvCall?.[0]).toEqual([
      expect.objectContaining({ event: 'pv', dim: 'book' }),
      { day: '2026-12-08', event: 'pv.hour', book: '', dim: '10', n: 1 },
    ])
  })
})

describe('site-analytics.p2.offline-pv: pageView counts pv.offline', () => {
  it('site-analytics.p2.offline-pv: a screen shown offline counts pv and pv.offline', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1, undefined, ctxOf({ online: false }))
    s.pageView('read')
    await settle()
    expect(fake.items()).toContainEqual({ day: '2026-12-08', event: 'pv', book: '', dim: 'read', n: 1 })
    expect(fake.items()).toContainEqual({ day: '2026-12-08', event: 'pv.offline', book: '', dim: '', n: 1 })
  })

  it('site-analytics.p2.offline-pv: a screen shown online does not count pv.offline', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1, undefined, ctxOf({ online: true }))
    s.pageView('read')
    await settle()
    expect(fake.items().some((i) => i.event === 'pv.offline')).toBe(false)
  })
})

describe('site-analytics.p2.mode: touch carries install mode and version', () => {
  it('site-analytics.p2.mode: standalone use twice in a day counts user.mode and user.ver once each', async () => {
    const fake = fakeQueue()
    const readUser = vi.fn(async () => fake.stored() ?? null)
    const s = createSiteStats(fake.q, () => DAY1, readUser, ctxOf())
    s.pageView('library')
    s.pageView('book')
    s.touch()
    await settle()
    const items = fake.items()
    expect(items.filter((i) => i.event === 'user.mode')).toEqual([
      { day: '2026-12-08', event: 'user.mode', book: '', dim: 'standalone', n: 1 },
    ])
    expect(items.filter((i) => i.event === 'user.ver')).toEqual([
      { day: '2026-12-08', event: 'user.ver', book: '', dim: '1.2.3', n: 1 },
    ])
  })

  it('site-analytics.p2.bad-version: version dev counts user.mode but not user.ver', async () => {
    const fake = fakeQueue()
    const readUser = vi.fn(async () => fake.stored() ?? null)
    const s = createSiteStats(fake.q, () => DAY1, readUser, ctxOf({ version: 'dev', mode: 'browser' }))
    s.touch()
    await settle()
    const items = fake.items()
    expect(items).toContainEqual({ day: '2026-12-08', event: 'user.mode', book: '', dim: 'browser', n: 1 })
    expect(items.some((i) => i.event === 'user.ver')).toBe(false)
  })
})

describe('site-analytics.p2.ctx: no ctx or a throwing ctx keeps P1 behaviour', () => {
  it('site-analytics.p2.ctx: without ctx a pageView counts only pv and no P2 events', async () => {
    const fake = fakeQueue()
    const readUser = vi.fn(async () => fake.stored() ?? null)
    const s = createSiteStats(fake.q, () => DAY1, readUser)
    s.pageView('library')
    await settle()
    const events = fake.items().map((i) => i.event)
    expect(events).toContain('pv')
    expect(events.some((e) => e === 'pv.hour' || e === 'pv.offline' || e === 'user.mode' || e === 'user.ver')).toBe(false)
    expect(vi.mocked(fake.q.count).mock.calls.find((c) => c[0].some((i) => i.event === 'pv'))?.[0]).toEqual([
      expect.objectContaining({ event: 'pv', dim: 'library' }),
    ])
  })

  it('site-analytics.p2.ctx: a throwing ctx is ignored and the pv is still counted', async () => {
    const fake = fakeQueue()
    const readUser = vi.fn(async () => fake.stored() ?? null)
    const boom = () => {
      throw new Error('no ctx')
    }
    const s = createSiteStats(fake.q, () => DAY1, readUser, boom)
    expect(() => {
      s.pageView('library')
      s.touch()
    }).not.toThrow()
    await settle()
    const events = fake.items().map((i) => i.event)
    expect(events).toContain('pv')
    expect(events).toContain('user.active')
    expect(events.some((e) => e === 'pv.hour' || e === 'pv.offline' || e === 'user.mode' || e === 'user.ver')).toBe(false)
  })

  it('site-analytics.p2.ctx: a failing queue never throws out of pageView with ctx', async () => {
    const fake = fakeQueue()
    vi.mocked(fake.q.count).mockImplementation(() => {
      throw new Error('queue down')
    })
    const s = createSiteStats(fake.q, () => DAY1, undefined, ctxOf({ online: false }))
    expect(() => s.pageView('library')).not.toThrow()
    await settle()
  })
})
