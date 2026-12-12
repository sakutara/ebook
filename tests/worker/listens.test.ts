// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { LISTEN_DAY_FUTURE, LISTEN_DAY_PAST, listenStore, parseListens } from '../../worker/src/listens'
import { FakeD1 } from './fake-d1'

// 2026-12-05 12:00 UTC
const NOW = Date.UTC(2026, 11, 5, 12)

function session(overrides: Record<string, unknown> = {}) {
  return {
    book: 'dam-ky',
    day: '2026-12-05',
    engine: 'tinyvoca',
    minutes: 12,
    music: true,
    jingle: false,
    ...overrides,
  }
}

function body(sessions: unknown[]): string {
  return JSON.stringify({ v: 1, sessions })
}

describe('parseListens', () => {
  it('worker.listens.ok: a valid item becomes one row with sessions 1 and its minutes', () => {
    const out = parseListens(body([session()]), NOW)
    expect(out).toEqual({
      rows: [
        {
          day: '2026-12-05',
          book: 'dam-ky',
          engine: 'tinyvoca',
          music: 1,
          jingle: 0,
          sessions: 1,
          minutes: 12,
        },
      ],
      rejected: 0,
    })
  })

  it('worker.listens.partial: one valid and one invalid item gives 1 row and 1 rejected', () => {
    const out = parseListens(body([session(), session({ engine: 'espeak' })]), NOW)
    expect(out).toMatchObject({ rejected: 1 })
    expect(out !== 'bad' && out.rows).toHaveLength(1)
  })

  it('worker.listens.bad-body: non-JSON, missing sessions, 0 items or 51 items is bad', () => {
    expect(parseListens('not json', NOW)).toBe('bad')
    expect(parseListens(JSON.stringify({ v: 1 }), NOW)).toBe('bad')
    expect(parseListens(body([]), NOW)).toBe('bad')
    expect(parseListens(body(Array.from({ length: 51 }, () => session())), NOW)).toBe('bad')
  })

  it('worker.listens.bad-body: 50 items is the largest accepted batch', () => {
    const out = parseListens(body(Array.from({ length: 50 }, () => session())), NOW)
    expect(out !== 'bad' && out.rows).toHaveLength(50)
  })

  it('worker.listens.vieneu: engines vieneu, tinyvoca and system are accepted and kept by engine, other is rejected', () => {
    const out = parseListens(
      body([session({ engine: 'vieneu' }), session({ engine: 'tinyvoca' }), session({ engine: 'system' }), session({ engine: 'other' })]),
      NOW,
    )
    expect(out.rows.map((r) => r.engine)).toEqual(['vieneu', 'tinyvoca', 'system'])
    expect(out.rejected).toBe(1)
  })

  it('worker.listens.validation: each invalid item is rejected', () => {
    const bad: Record<string, unknown>[] = [
      { book: 'Dam Ky' },
      { book: 'dam_ky' },
      { book: '-dam' },
      { book: 'a'.repeat(121) },
      { engine: 'espeak' },
      { minutes: 0 },
      { minutes: 601 },
      { minutes: 1.5 },
      { minutes: '12' },
      { music: 'yes' },
      { jingle: 1 },
      { day: '2026-02-30' },
      { day: '05/12/2026' },
    ]
    for (const overrides of bad) {
      const out = parseListens(body([session(overrides)]), NOW)
      expect(out, JSON.stringify(overrides)).toEqual({ rows: [], rejected: 1 })
    }
  })

  it('worker.listens.validation: the boundary values are accepted', () => {
    const good = [
      { book: 'a' },
      { book: 'a'.repeat(120) },
      { minutes: 1 },
      { minutes: 600 },
      { engine: 'system', music: false, jingle: true },
    ]
    for (const overrides of good) {
      const out = parseListens(body([session(overrides)]), NOW)
      expect(out, JSON.stringify(overrides)).toMatchObject({ rejected: 0 })
    }
  })

  it('worker.listens.day-window: 2 days before and 2 days after are accepted', () => {
    expect(LISTEN_DAY_PAST).toBe(2)
    expect(LISTEN_DAY_FUTURE).toBe(2)
    const out = parseListens(
      body([session({ day: '2026-12-03' }), session({ day: '2026-12-07' })]),
      NOW,
    )
    expect(out).toMatchObject({ rejected: 0 })
    expect(out !== 'bad' && out.rows.map((r) => r.day)).toEqual(['2026-12-03', '2026-12-07'])
  })

  it('worker.listens.day-window: 3 days before and 3 days after are rejected', () => {
    const out = parseListens(
      body([session({ day: '2026-12-02' }), session({ day: '2026-12-08' })]),
      NOW,
    )
    expect(out).toEqual({ rows: [], rejected: 2 })
  })

  it('worker.listens.day-window: the window follows the UTC date, not the local one', () => {
    // 2026-12-05 23:30 UTC is still 2026-12-05 in UTC; the window is 12-03..12-07.
    const late = Date.UTC(2026, 11, 5, 23, 30)
    const out = parseListens(body([session({ day: '2026-12-07' }), session({ day: '2026-12-08' })]), late)
    expect(out).toMatchObject({ rejected: 1 })
    expect(out !== 'bad' && out.rows.map((r) => r.day)).toEqual(['2026-12-07'])
  })

  it('worker.listens.no-identity: extra keys such as ip or user agent are ignored and not kept', () => {
    const out = parseListens(
      body([session({ ip: '1.2.3.4', userAgent: 'Mozilla', id: 'abc', clientId: 'x' })]),
      NOW,
    )
    expect(out !== 'bad' && Object.keys(out.rows[0]).sort()).toEqual(
      ['book', 'day', 'engine', 'jingle', 'minutes', 'music', 'sessions'],
    )
  })
})

describe('listenStore', () => {
  const row = (overrides: Partial<Record<string, unknown>> = {}) => ({
    day: '2026-12-05',
    book: 'dam-ky',
    engine: 'tinyvoca' as const,
    music: 1 as const,
    jingle: 0 as const,
    sessions: 1,
    minutes: 12,
    ...overrides,
  })

  it('worker.listens.ok: two items with the same key make one row with summed sessions and minutes', async () => {
    const db = new FakeD1()
    const store = listenStore(db)
    await store.add([row({ minutes: 5 }), row({ minutes: 7 })], NOW)

    expect(await store.range('2026-12-01', '2026-12-31')).toEqual([
      {
        day: '2026-12-05',
        book: 'dam-ky',
        engine: 'tinyvoca',
        music: 1,
        jingle: 0,
        sessions: 2,
        minutes: 12,
      },
    ])
    expect(db.batchCount).toBe(1)
  })

  it('worker.listens.ok: a later add adds to the existing row', async () => {
    const db = new FakeD1()
    const store = listenStore(db)
    await store.add([row({ minutes: 5 })], NOW)
    await store.add([row({ minutes: 3 })], NOW + 1000)

    const rows = await store.range('2026-12-05', '2026-12-05')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ sessions: 2, minutes: 8 })
  })

  it('worker.listens.ok: rows with different keys stay separate and come back ordered by day, book', async () => {
    const db = new FakeD1()
    const store = listenStore(db)
    await store.add(
      [
        row({ book: 'b-book', day: '2026-12-04' }),
        row({ book: 'a-book', day: '2026-12-05', engine: 'system' }),
        row({ book: 'a-book', day: '2026-12-04' }),
      ],
      NOW,
    )
    const rows = await store.range('2026-12-01', '2026-12-31')
    expect(rows.map((r) => `${r.day} ${r.book} ${r.engine}`)).toEqual([
      '2026-12-04 a-book tinyvoca',
      '2026-12-04 b-book tinyvoca',
      '2026-12-05 a-book system',
    ])
  })

  it('worker.listens.no-identity: the stored statement binds only day, book, engine, flags, sessions, minutes and the timestamp', async () => {
    const db = new FakeD1()
    await listenStore(db).add([row()], NOW)

    const write = db.log.find((l) => l.sql.startsWith('INSERT INTO listen_stats'))
    expect(write).toBeDefined()
    expect(write?.values).toEqual(['2026-12-05', 'dam-ky', 'tinyvoca', 1, 0, 1, 12, NOW])
    expect(write?.sql).not.toMatch(/ip|user|agent|client|identity|token/i)
  })

  it('worker.listens.d1-fail: a failing batch rejects and stores nothing', async () => {
    const db = new FakeD1()
    db.failWith = new Error('D1 down')
    await expect(listenStore(db).add([row()], NOW)).rejects.toThrow('D1 down')
    db.failWith = null
    expect(await listenStore(db).range('2026-12-01', '2026-12-31')).toEqual([])
  })

  it('worker.listens.ok: an empty list does not touch D1', async () => {
    const db = new FakeD1()
    await listenStore(db).add([], NOW)
    expect(db.batchCount).toBe(0)
  })
})
