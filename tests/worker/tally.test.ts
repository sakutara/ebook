// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { RETAIN_DAYS, parseTally, siteStore, vnToday } from '../../worker/src/tally'
import { FakeD1 } from './fake-d1'

// 2026-12-08 12:00 UTC = 2026-12-08 19:00 Vietnam
const NOW = Date.UTC(2026, 11, 8, 12)

function item(overrides: Record<string, unknown> = {}) {
  return { day: '2026-12-08', event: 'pv', book: '', dim: 'library', n: 1, ...overrides }
}

function body(counts: unknown[]): string {
  return JSON.stringify({ v: 1, counts })
}

describe('vnToday', () => {
  it('worker.tally.day-window: the Vietnam date is used, not the UTC date', () => {
    // 2026-12-07 17:30 UTC is already 2026-12-08 00:30 in Vietnam
    expect(vnToday(Date.UTC(2026, 11, 7, 17, 30))).toBe('2026-12-08')
    expect(vnToday(NOW)).toBe('2026-12-08')
  })

  it('RETAIN_DAYS is 365', () => {
    expect(RETAIN_DAYS).toBe(365)
  })
})

describe('parseTally', () => {
  it('worker.tally.validation: a valid item becomes one row with its n', () => {
    expect(parseTally(body([item({ n: 3 })]), NOW)).toEqual({
      rows: [{ day: '2026-12-08', event: 'pv', book: '', dim: 'library', n: 3 }],
      rejected: 0,
    })
  })

  it.each([
    ['unknown event', { event: 'click' }],
    ['pv with a book', { event: 'pv', book: 'dam-ky' }],
    ['pv with a dim outside the screens', { event: 'pv', dim: 'admin' }],
    ['dl.fail with reason foo', { event: 'dl.fail', book: 'dam-ky', dim: 'foo' }],
    ['open without a book', { event: 'open', book: '', dim: '' }],
    ['open with a bad slug', { event: 'open', book: 'Dam Ky', dim: '' }],
    ['n 0', { n: 0 }],
    ['n 1001', { n: 1001 }],
    ['n 1.5', { n: 1.5 }],
    ['user.week cohort after the day week', { event: 'user.week', book: '', dim: '2026-W51' }],
    ['user.week with a non-ISO cohort', { event: 'user.week', book: '', dim: '2026-50' }],
    ['app.error with a dim', { event: 'app.error', book: '', dim: 'window' }],
  ])('worker.tally.validation: rejects %s', (_name, overrides) => {
    expect(parseTally(body([item(overrides)]), NOW)).toEqual({ rows: [], rejected: 1 })
  })

  it('worker.tally.validation: a user.week cohort of the same week is accepted', () => {
    const out = parseTally(body([item({ event: 'user.week', book: '', dim: '2026-W50' })]), NOW)
    expect(out).toEqual({
      rows: [{ day: '2026-12-08', event: 'user.week', book: '', dim: '2026-W50', n: 1 }],
      rejected: 0,
    })
  })

  it('worker.tally.validation: valid items in the same body are kept when others are rejected', () => {
    const out = parseTally(body([item({ n: 2 }), item({ event: 'click' }), item({ n: 0 })]), NOW)
    expect(out).toEqual({
      rows: [{ day: '2026-12-08', event: 'pv', book: '', dim: 'library', n: 2 }],
      rejected: 2,
    })
  })

  it('worker.tally.limits: non-JSON, 0 items and 51 items are bad', () => {
    expect(parseTally('not json', NOW)).toBe('bad')
    expect(parseTally(body([]), NOW)).toBe('bad')
    expect(parseTally(body(Array.from({ length: 51 }, () => item())), NOW)).toBe('bad')
  })

  it('worker.tally.day-window: 2 days before and after are accepted, 3 days before and after are rejected', () => {
    const days = ['2026-12-05', '2026-12-06', '2026-12-10', '2026-12-11']
    const out = parseTally(body(days.map((day) => item({ day }))), NOW)
    expect(out.rows.map((r) => r.day)).toEqual(['2026-12-06', '2026-12-10'])
    expect(out.rejected).toBe(2)
  })

  it('worker.tally.day-window: a day that is not a real calendar date is rejected', () => {
    expect(parseTally(body([item({ day: '2026-02-30' })]), NOW)).toEqual({ rows: [], rejected: 1 })
  })
})

describe('siteStore.add', () => {
  it('worker.tally.ok: items with the same key are summed into one row in one batch', async () => {
    const db = new FakeD1()
    const store = siteStore(db)
    await store.add(
      [
        { day: '2026-12-08', event: 'pv', book: '', dim: 'library', n: 2 },
        { day: '2026-12-08', event: 'pv', book: '', dim: 'library', n: 3 },
      ],
      NOW,
    )
    expect(db.batchCount).toBe(1)
    expect(db.peekSite()).toEqual([
      { day: '2026-12-08', event: 'pv', book_id: '', dim: 'library', n: 5, updated_at: NOW },
    ])
  })

  it('worker.tally.ok: a second add grows the stored n', async () => {
    const db = new FakeD1()
    const store = siteStore(db)
    const row = { day: '2026-12-08', event: 'open', book: 'dam-ky', dim: '', n: 1 }
    await store.add([row], NOW)
    await store.add([{ ...row, n: 4 }], NOW + 1000)
    expect(db.peekSite()).toEqual([
      { day: '2026-12-08', event: 'open', book_id: 'dam-ky', dim: '', n: 5, updated_at: NOW + 1000 },
    ])
  })

  it('worker.tally.no-ident: a stored row holds only day, event, book_id, dim, n and updated_at', async () => {
    const db = new FakeD1()
    await siteStore(db).add([{ day: '2026-12-08', event: 'app.error', book: '', dim: '', n: 1 }], NOW)
    const [stored] = db.peekSite()
    expect(Object.keys(stored).sort()).toEqual(['book_id', 'day', 'dim', 'event', 'n', 'updated_at'])
  })

  it('worker.tally.unbound: a failing batch stores nothing and rejects', async () => {
    const db = new FakeD1()
    db.failWith = new Error('D1 down')
    await expect(
      siteStore(db).add([{ day: '2026-12-08', event: 'pv', book: '', dim: 'library', n: 1 }], NOW),
    ).rejects.toThrow('D1 down')
    db.failWith = null
    expect(db.peekSite()).toEqual([])
  })

  it('adds nothing and runs no batch for an empty list', async () => {
    const db = new FakeD1()
    await siteStore(db).add([], NOW)
    expect(db.batchCount).toBe(0)
  })
})

describe('siteStore.prune', () => {
  it('worker.prune.cutoff: the row 366 days old is deleted, the row 365 days old stays', async () => {
    const db = new FakeD1()
    const store = siteStore(db)
    await store.add(
      [
        { day: '2025-12-07', event: 'pv', book: '', dim: 'library', n: 1 },
        { day: '2025-12-08', event: 'pv', book: '', dim: 'library', n: 1 },
      ],
      NOW,
    )
    expect(await store.prune(NOW)).toBe(1)
    expect(db.peekSite().map((r) => r.day)).toEqual(['2025-12-08'])
  })

  it('worker.prune.cutoff: returns 0 when nothing is old enough', async () => {
    const db = new FakeD1()
    const store = siteStore(db)
    await store.add([{ day: '2026-12-08', event: 'pv', book: '', dim: 'library', n: 1 }], NOW)
    expect(await store.prune(NOW)).toBe(0)
    expect(db.peekSite()).toHaveLength(1)
  })
})
