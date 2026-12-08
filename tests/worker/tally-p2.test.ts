// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { guardTerm, parseTally, siteStore } from '../../worker/src/tally'
import { FakeD1 } from './fake-d1'
import cases from '../shared/guard-term-cases.json'

// 2026-12-08 12:00 UTC = 2026-12-08 19:00 Vietnam
const NOW = Date.UTC(2026, 11, 8, 12)

function item(overrides: Record<string, unknown> = {}) {
  return { day: '2026-12-08', event: 'pv', book: '', dim: 'library', n: 1, ...overrides }
}

function body(counts: unknown[]): string {
  return JSON.stringify({ v: 1, counts })
}

describe('phase-2 events', () => {
  it('worker.tally.p2-accept: one valid item of each new event is accepted and stored', async () => {
    const counts = [
      item({ event: 'pv.hour', dim: '20' }),
      item({ event: 'pv.offline', dim: '' }),
      item({ event: 'view', book: 'dam-ky', dim: '' }),
      item({ event: 'user.mode', dim: 'browser' }),
      item({ event: 'user.ver', dim: '1.2.3' }),
      item({ event: 'search', dim: '' }),
      item({ event: 'search.zero', dim: 'tiên nghịch' }),
      item({ event: 'request', dim: '' }),
      item({ event: 'report', dim: '' }),
    ]
    const out = parseTally(body(counts), NOW)
    expect(out).not.toBe('bad')
    if (out === 'bad') return
    expect(out.rejected).toBe(0)
    expect(out.rows.map((r) => r.event)).toEqual([
      'pv.hour',
      'pv.offline',
      'view',
      'user.mode',
      'user.ver',
      'search',
      'search.zero',
      'request',
      'report',
    ])
    const db = new FakeD1()
    await siteStore(db).add(out.rows, NOW)
    expect(db.peekSite()).toHaveLength(9)
  })

  it.each([
    ['pv.hour 24', { event: 'pv.hour', dim: '24' }],
    ['pv.hour one digit', { event: 'pv.hour', dim: '5' }],
    ['pv.hour with a book', { event: 'pv.hour', book: 'dam-ky', dim: '20' }],
    ['pv.offline with a dim', { event: 'pv.offline', dim: 'x' }],
    ['user.mode tablet', { event: 'user.mode', dim: 'tablet' }],
    ['user.mode empty', { event: 'user.mode', dim: '' }],
    ['user.ver 1.0', { event: 'user.ver', dim: '1.0' }],
    ['user.ver 1.2.3.4', { event: 'user.ver', dim: '1.2.3.4' }],
    ['view without slug', { event: 'view', book: '', dim: '' }],
    ['view with a dim', { event: 'view', book: 'dam-ky', dim: 'library' }],
    ['search with a dim', { event: 'search', dim: 'x' }],
    ['search.zero 0912345678', { event: 'search.zero', dim: '0912345678' }],
    ['search.zero with a book', { event: 'search.zero', book: 'dam-ky', dim: '' }],
    ['request with a book', { event: 'request', book: 'dam-ky', dim: '' }],
    ['report with a dim', { event: 'report', dim: 'library' }],
  ])('worker.tally.p2-reject: rejects %s', (_name, overrides) => {
    expect(parseTally(body([item(overrides)]), NOW)).toEqual({ rows: [], rejected: 1 })
  })
})

describe('guardTerm', () => {
  it('worker.tally.p2-guard-mismatch: the shared case table has at least 20 cases', () => {
    expect(cases.length).toBeGreaterThanOrEqual(20)
  })

  it.each(cases.map((c) => [c.raw, c.want]))(
    'worker.tally.p2-guard-mismatch: guardTerm(%j) is %j',
    (raw, want) => {
      expect(guardTerm(raw)).toBe(want)
    },
  )
})

describe('search.zero dim guard on the Worker', () => {
  it('worker.tally.p2-guard-mismatch: a dim that guardTerm would change is rejected', () => {
    const out = parseTally(body([item({ event: 'search.zero', dim: 'Tiên Nghịch' })]), NOW)
    expect(out).toEqual({ rows: [], rejected: 1 })
  })

  it('worker.tally.p2-guard-mismatch: a mismatching item is rejected while the valid ones are kept', () => {
    const out = parseTally(
      body([
        item({ event: 'search.zero', dim: 'Tiên Nghịch' }),
        item({ event: 'search.zero', dim: 'tiên nghịch' }),
        item({ event: 'search.zero', dim: '' }),
      ]),
      NOW,
    )
    expect(out).toEqual({
      rows: [
        { day: '2026-12-08', event: 'search.zero', book: '', dim: 'tiên nghịch', n: 1 },
        { day: '2026-12-08', event: 'search.zero', book: '', dim: '', n: 1 },
      ],
      rejected: 1,
    })
  })
})

describe('search.zero cap per request', () => {
  const terms = [
    'truyện một',
    'truyện hai',
    'truyện ba',
    'truyện bốn',
    'truyện năm',
    'truyện sáu',
    'truyện bảy',
  ]

  it('worker.tally.p2-term-cap: 7 non-empty terms give 5 accepted and 2 rejected', () => {
    const out = parseTally(body(terms.map((dim) => item({ event: 'search.zero', dim }))), NOW)
    expect(out).not.toBe('bad')
    if (out === 'bad') return
    expect(out.rows.map((r) => r.dim)).toEqual(terms.slice(0, 5))
    expect(out.rejected).toBe(2)
  })

  it('worker.tally.p2-term-cap: items with an empty dim do not count toward the cap', () => {
    const empties = Array.from({ length: 7 }, () => item({ event: 'search.zero', dim: '' }))
    const withTerms = terms.slice(0, 5).map((dim) => item({ event: 'search.zero', dim }))
    const out = parseTally(body([...empties, ...withTerms]), NOW)
    expect(out).not.toBe('bad')
    if (out === 'bad') return
    expect(out.rows).toHaveLength(12)
    expect(out.rejected).toBe(0)
  })
})
