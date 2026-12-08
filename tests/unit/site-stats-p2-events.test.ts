import { afterEach, describe, it, expect, vi } from 'vitest'
import { createSiteStats, setSiteStats, siteStats, type SiteStats } from '../../src/stats/site-stats'
import type { SiteQueue } from '../../src/stats/site-queue'
import type { SiteCount } from '../../src/stats/site-model'

// 2026-12-08 10:00 Vietnam time (UTC+7) is 03:00 UTC.
const DAY1 = Date.UTC(2026, 11, 8, 3, 0, 0)

function fakeQueue() {
  const all: SiteCount[] = []
  const q: SiteQueue = {
    count: vi.fn(async (items: SiteCount[]) => {
      all.push(...items)
    }),
    flush: vi.fn(async () => {}),
    beacon: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  }
  return { q, items: () => all }
}

/** Lets queued microtasks run. */
const settle = () => new Promise<void>((r) => setTimeout(r, 0))

afterEach(() => {
  setSiteStats(null)
})

describe('site-analytics.p2.view: bookViewed counts view for the slug', () => {
  it('site-analytics.p2.view: a slug counts view with the book and dim empty, on the Vietnam day', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1)
    s.bookViewed('truyen-a')
    await settle()
    expect(fake.items()).toEqual([{ day: '2026-12-08', event: 'view', book: 'truyen-a', dim: '', n: 1 }])
  })

  it('site-analytics.p2.view: a non-slug is ignored and counts nothing', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1)
    s.bookViewed('Truyen A/../x')
    s.bookViewed('')
    await settle()
    expect(fake.items()).toEqual([])
    expect(fake.q.count).not.toHaveBeenCalled()
  })
})

describe('site-analytics.p2.search-zero: searched counts search and zero results', () => {
  it('site-analytics.p2.search-zero: a settled query that matches counts search only', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1)
    s.searched('tiên nghịch', false)
    await settle()
    expect(fake.items()).toEqual([{ day: '2026-12-08', event: 'search', book: '', dim: '', n: 1 }])
  })

  it('site-analytics.p2.search-zero: a zero result queues search and search.zero in one call with the guarded term', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1)
    s.searched('  Tiên Nghịch!! ', true)
    await settle()
    expect(fake.q.count).toHaveBeenCalledTimes(1)
    expect(fake.items()).toEqual([
      { day: '2026-12-08', event: 'search', book: '', dim: '', n: 1 },
      { day: '2026-12-08', event: 'search.zero', book: '', dim: 'tiên nghịch', n: 1 },
    ])
  })

  it('site-analytics.p2.search-zero: a rejected zero-result term counts search.zero with dim empty', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1)
    s.searched('ban@mail.com', true)
    s.searched('chương 123', true)
    await settle()
    const zeros = fake.items().filter((i) => i.event === 'search.zero')
    expect(zeros).toEqual([
      { day: '2026-12-08', event: 'search.zero', book: '', dim: '', n: 1 },
      { day: '2026-12-08', event: 'search.zero', book: '', dim: '', n: 1 },
    ])
  })
})

describe('site-analytics.p2.request: requestSent counts request', () => {
  it('site-analytics.p2.request: requestSent counts request once with book and dim empty', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1)
    s.requestSent()
    await settle()
    expect(fake.items()).toEqual([{ day: '2026-12-08', event: 'request', book: '', dim: '', n: 1 }])
  })
})

describe('site-analytics.p2.report: reportSent counts report', () => {
  it('site-analytics.p2.report: reportSent counts report once with book and dim empty', async () => {
    const fake = fakeQueue()
    const s = createSiteStats(fake.q, () => DAY1)
    s.reportSent()
    await settle()
    expect(fake.items()).toEqual([{ day: '2026-12-08', event: 'report', book: '', dim: '', n: 1 }])
  })

  it('site-analytics.p2.report: a queue that throws synchronously never surfaces to the caller', () => {
    const q: SiteQueue = {
      count: vi.fn(() => {
        throw new Error('boom')
      }),
      flush: vi.fn(async () => {}),
      beacon: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    }
    const s: SiteStats = createSiteStats(q, () => DAY1)
    expect(() => {
      s.reportSent()
      s.requestSent()
      s.searched('tiên', true)
      s.bookViewed('truyen-a')
    }).not.toThrow()
  })
})

describe('site-analytics.p2.report: the no-op default has the new methods', () => {
  it('site-analytics.p2.report: siteStats() without a recorder accepts every new method silently', () => {
    setSiteStats(null)
    const s = siteStats()
    expect(() => {
      s.bookViewed('truyen-a')
      s.searched('tiên', true)
      s.requestSent()
      s.reportSent()
    }).not.toThrow()
  })
})
