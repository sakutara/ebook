import { describe, expect, it } from 'vitest'
import { VERSION_RE, guardTerm, vnHour, type AppMode, type SiteEvent } from '../../src/stats/site-model'
import cases from '../shared/guard-term-cases.json'

const utc = (y: number, m: number, d: number, h = 0, min = 0) => Date.UTC(y, m - 1, d, h, min)

describe('site-analytics.p2.hour', () => {
  it('site-analytics.p2.hour: 13:05 UTC is hour 20 in Vietnam', () => {
    expect(vnHour(utc(2026, 12, 8, 13, 5))).toBe('20')
  })
})

describe('site-analytics.p2.hour-midnight', () => {
  it('site-analytics.p2.hour-midnight: 16:59 UTC is hour 23 and 17:00 UTC is hour 00', () => {
    expect(vnHour(utc(2026, 12, 8, 16, 59))).toBe('23')
    expect(vnHour(utc(2026, 12, 8, 17, 0))).toBe('00')
  })
})

describe('site-analytics.p2.version', () => {
  it('site-analytics.p2.bad-version: accepts x.y.z and rejects dev', () => {
    expect(VERSION_RE.test('1.0.1')).toBe(true)
    expect(VERSION_RE.test('123.45.6')).toBe(true)
    expect(VERSION_RE.test('dev')).toBe(false)
    expect(VERSION_RE.test('1.0')).toBe(false)
    expect(VERSION_RE.test('1.0.1234')).toBe(false)
  })
})

describe('site-analytics.p2.model-types', () => {
  it('site-analytics.p2.mode: AppMode and SiteEvent members compile', () => {
    const mode: AppMode = 'standalone'
    const events: SiteEvent[] = [
      'pv.hour', 'pv.offline', 'view', 'user.mode', 'user.ver',
      'search', 'search.zero', 'request', 'report',
    ]
    expect(mode).toBe('standalone')
    expect(events).toHaveLength(9)
  })
})

describe('site-analytics.p2.guard-drop', () => {
  it('site-analytics.p2.guard-drop: email, phone, chapter number and domain-like queries are rejected', () => {
    expect(guardTerm('ban@mail.com')).toBe('')
    expect(guardTerm('0912 345 678')).toBe('')
    expect(guardTerm('chương 123')).toBe('')
    expect(guardTerm('xem tai www.abc.vn')).toBe('')
  })
})

describe('site-analytics.p2.guard-keep', () => {
  it('site-analytics.p2.guard-keep: normalises and keeps diacritics', () => {
    expect(guardTerm('  Tiên Nghịch!! ')).toBe('tiên nghịch')
  })
})

describe('site-analytics.p2.guard-length', () => {
  it('site-analytics.p2.guard-length: 41 characters or 7 words are rejected', () => {
    expect(guardTerm('a'.repeat(20) + ' ' + 'b'.repeat(20))).toBe('')
    expect(guardTerm('a'.repeat(20) + ' ' + 'b'.repeat(19))).toBe('a'.repeat(20) + ' ' + 'b'.repeat(19))
    expect(guardTerm('một hai ba bốn năm sáu bảy')).toBe('')
  })
})

describe('site-analytics.p2.guard-table', () => {
  it.each(cases as { raw: string; want: string }[])(
    'site-analytics.p2.guard-table: guardTerm(%j) is %j',
    ({ raw, want }) => {
      expect(guardTerm(raw)).toBe(want)
    },
  )
})
