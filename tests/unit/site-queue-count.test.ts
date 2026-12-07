import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppDB } from '../../src/db/db'
import type { SiteQueueRow } from '../../src/db/db'
import { createSiteQueue } from '../../src/stats/site-queue'
import type { SiteCount, UserState } from '../../src/stats/site-model'
import type { OutboxOp } from '../../src/sync/outbox'

const DAY = 24 * 60 * 60 * 1000
// 2026-12-05 12:00 in Vietnam (UTC+7)
const NOW = Date.UTC(2026, 11, 5, 5)

let db: AppDB

beforeEach(() => {
  db = new AppDB('sq-' + crypto.randomUUID())
})

afterEach(async () => {
  db.close()
  await db.delete()
})

function sc(day: string, n = 1, event = 'pv', book = '', dim = 'library'): SiteCount {
  return { day, event, book, dim, n }
}

function make(now = NOW) {
  return createSiteQueue({
    db,
    endpoint: 'https://r2.test/tally',
    now: () => now,
    online: () => true,
    locks: null,
  })
}

describe('site-analytics.queue count (contract B)', () => {
  it('site-analytics.queue.aggregate: three pv library on one day make one row with n 3', async () => {
    const q = make()
    await q.count([sc('2026-12-05')])
    await q.count([sc('2026-12-05')])
    await q.count([sc('2026-12-05')])

    const rows = await db.siteQueue.toArray()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toEqual({
      key: '2026-12-05|pv||library',
      day: '2026-12-05',
      event: 'pv',
      book: '',
      dim: 'library',
      n: 3,
    })
  })

  it('site-analytics.queue.aggregate: one call adds n per key, distinct keys stay distinct', async () => {
    const q = make()
    await q.count([
      sc('2026-12-05', 2),
      sc('2026-12-05', 1),
      sc('2026-12-05', 4, 'open', 'book-a', ''),
    ])

    const rows = await db.siteQueue.orderBy('key').toArray()
    expect(rows.map((r) => [r.key, r.n])).toEqual([
      ['2026-12-05|open|book-a|', 4],
      ['2026-12-05|pv||library', 3],
    ])
  })

  it('site-analytics.queue.aggregate: a given user is written to stats.user in the same call', async () => {
    const q = make()
    const user: UserState = { first: '2026-11-20', day: '2026-12-05', week: '2026-W49', month: '2026-12' }
    await q.count([sc('2026-12-05'), sc('2026-12-05', 1, 'user.active', '', '')], user)

    const setting = await db.settings.get('stats.user')
    expect(setting).toMatchObject({ key: 'stats.user', value: user })
    expect(await db.siteQueue.count()).toBe(2)
  })

  it('site-analytics.queue.aggregate: without a user, stats.user is not written', async () => {
    const q = make()
    await q.count([sc('2026-12-05')])
    expect(await db.settings.get('stats.user')).toBeUndefined()
  })

  it('site-analytics.queue.aggregate: never touches outbox or syncStatus', async () => {
    const op: OutboxOp = {
      id: 'op-1',
      type: 'bookmark.upsert',
      entity: 'progress',
      entityId: 'p1',
      payload: {},
      createdAt: NOW,
      attempts: 0,
    }
    await db.outbox.put(op)
    await db.settings.put({ key: 'syncStatus', value: { state: 'idle' }, updatedAt: NOW })
    const before = {
      outbox: await db.outbox.toArray(),
      sync: await db.settings.get('syncStatus'),
    }

    const q = make()
    await q.count([sc('2026-12-05', 5)], { first: '2026-12-05', day: '2026-12-05', week: '2026-W49', month: '2026-12' })

    expect(await db.outbox.toArray()).toEqual(before.outbox)
    expect(await db.settings.get('syncStatus')).toEqual(before.sync)
  })

  it('site-analytics.queue.cap: above 2 000 rows the oldest day loses rows first, newer days stay whole', async () => {
    const q = make()
    const items: SiteCount[] = []
    for (let i = 0; i < 1000; i++) items.push(sc('2026-12-03', 1, 'open', `b${i}`, ''))
    for (let i = 0; i < 1000; i++) items.push(sc('2026-12-04', 1, 'open', `b${i}`, ''))
    for (let i = 0; i < 500; i++) items.push(sc('2026-12-05', 1, 'open', `b${i}`, ''))
    await q.count(items)

    const rows: SiteQueueRow[] = await db.siteQueue.toArray()
    expect(rows).toHaveLength(2000)
    const byDay = (d: string) => rows.filter((r) => r.day === d).length
    expect(byDay('2026-12-03')).toBe(500)
    expect(byDay('2026-12-04')).toBe(1000)
    expect(byDay('2026-12-05')).toBe(500)
  })

  it('site-analytics.queue.cap: at or below 2 000 rows nothing is dropped', async () => {
    const q = make()
    const items: SiteCount[] = []
    for (let i = 0; i < 2000; i++) items.push(sc('2026-12-05', 1, 'open', `b${i}`, ''))
    await q.count(items)
    expect(await db.siteQueue.count()).toBe(2000)
  })

  it('site-analytics.queue.stale-drop: rows older than VN today minus 2 are deleted on count, the window day is kept', async () => {
    const seed = (day: string): SiteQueueRow => ({ key: `${day}|pv||library`, day, event: 'pv', book: '', dim: 'library', n: 7 })
    await db.siteQueue.bulkPut([seed('2026-12-01'), seed('2026-12-02'), seed('2026-12-03')])

    const q = make()
    await q.count([sc('2026-12-05')])

    const days = (await db.siteQueue.toArray()).map((r) => r.day).sort()
    expect(days).toEqual(['2026-12-03', '2026-12-05'])
  })

  it('site-analytics.queue.stale-drop: the window is measured in Vietnam days, not UTC', async () => {
    // 2026-12-05 06:30 in Vietnam is still 2026-12-04 in UTC; the window floor is 2026-12-03.
    const early = Date.UTC(2026, 11, 4, 23, 30)
    await db.siteQueue.put({ key: '2026-12-02|pv||library', day: '2026-12-02', event: 'pv', book: '', dim: 'library', n: 1 })
    const q = make(early)
    await q.count([sc('2026-12-04')])
    expect((await db.siteQueue.toArray()).map((r) => r.day).sort()).toEqual(['2026-12-04'])
  })
})
