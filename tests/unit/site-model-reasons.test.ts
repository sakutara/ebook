import { describe, expect, it } from 'vitest'
import { downloadReason, formatOpenDetail, guardFailDetail, openReason } from '../../src/stats/site-model'

// Errors are detected structurally (name / kind), so these fakes mirror the real classes.
const named = (name: string, kind?: string, message = name): Error => {
  const e = new Error(message) as Error & { kind?: string }
  e.name = name
  if (kind !== undefined) e.kind = kind
  return e
}

describe('site-analytics.dl.reasons', () => {
  it('site-analytics.dl.reasons: AbortError maps to cancelled', () => {
    expect(downloadReason(named('AbortError'), true)).toBe('cancelled')
  })

  it('site-analytics.dl.reasons: SourceError not-found, server, http, invalid keep their kind', () => {
    expect(downloadReason(named('SourceError', 'not-found'), true)).toBe('not-found')
    expect(downloadReason(named('SourceError', 'server'), true)).toBe('server')
    expect(downloadReason(named('SourceError', 'http'), false)).toBe('http')
    expect(downloadReason(named('SourceError', 'invalid'), true)).toBe('invalid')
  })

  it('site-analytics.dl.reasons: SourceError network is offline when navigator is offline', () => {
    expect(downloadReason(named('SourceError', 'network'), false)).toBe('offline')
  })

  it('site-analytics.dl.reasons: SourceError network is network when online', () => {
    expect(downloadReason(named('SourceError', 'network'), true)).toBe('network')
  })

  it('site-analytics.dl.reasons: QuotaExceededError maps to quota', () => {
    expect(downloadReason(named('QuotaExceededError'), true)).toBe('quota')
  })

  it('site-analytics.dl.reasons: anything else maps to other, including non-errors', () => {
    expect(downloadReason(new Error('boom'), true)).toBe('other')
    expect(downloadReason('string failure', false)).toBe('other')
    expect(downloadReason(undefined, true)).toBe('other')
  })
})

describe('site-analytics.open.corrupt / site-analytics.open.offline', () => {
  it('site-analytics.open.offline: CacheError offline in get stage maps to offline', () => {
    expect(openReason('get', named('CacheError', 'offline'))).toBe('offline')
  })

  it('site-analytics.open.offline: CacheError not-found in get stage maps to not-found', () => {
    expect(openReason('get', named('CacheError', 'not-found'))).toBe('not-found')
  })

  it('site-analytics.dl.reasons: CacheError network maps to download and quota maps to quota', () => {
    expect(openReason('get', named('CacheError', 'network'))).toBe('download')
    expect(openReason('get', named('CacheError', 'quota'))).toBe('quota')
  })

  it('openReason distinguishes quota, idb, adapter, and restore stages', () => {
    expect(openReason('get', named('QuotaExceededError'))).toBe('quota')
    expect(openReason('db', named('DatabaseClosedError'))).toBe('idb')
    expect(openReason('get', named('InvalidStateError', undefined, 'IDBDatabase closing'))).toBe('idb')
    expect(openReason('adapter', new Error('engine down'))).toBe('adapter')
    expect(openReason('restore', new Error('bad cfi'))).toBe('restore')
  })

  it('site-analytics.open.corrupt: non-CacheError in get stage maps to other', () => {
    expect(openReason('get', new Error('x'))).toBe('other')
  })

  it('site-analytics.open.corrupt: parse stage maps to corrupt whatever the error', () => {
    expect(openReason('parse', new Error('bad zip'))).toBe('corrupt')
    expect(openReason('parse', named('CacheError', 'offline'))).toBe('corrupt')
    expect(openReason('parse', 'not an error')).toBe('corrupt')
  })

  it('site-analytics.open.corrupt: other stage maps to other', () => {
    expect(openReason('other', new Error('x'))).toBe('other')
    expect(openReason('other', named('CacheError', 'offline'))).toBe('other')
  })
})

describe('site-analytics.dl.reasons: raw TypeError (fetch/CORS failure)', () => {
  it('is network when online and offline when not', () => {
    expect(downloadReason(new TypeError('Failed to fetch'), true)).toBe('network')
    expect(downloadReason(new TypeError('Failed to fetch'), false)).toBe('offline')
  })
})

describe('formatOpenDetail & guardFailDetail', () => {
  it('formats stage:ErrorName:message and strips URLs, emails, CFIs, and long hashes', () => {
    expect(formatOpenDetail('parse', new TypeError('Cannot read properties of undefined'))).toBe(
      'parse:TypeError:Cannot read properties of undefined',
    )
    expect(formatOpenDetail('get', named('CacheError', 'network', 'network'))).toBe(
      'get:CacheError(network):network',
    )
    const dirty = new Error(
      'Failed https://example.com/a/b?token=123 for user@example.com at epubcfi(/6/4!/4/2) 0123456789abcdef0123',
    )
    const out = formatOpenDetail('restore', dirty)
    expect(out).not.toContain('https://')
    expect(out).not.toContain('@')
    expect(out).not.toContain('epubcfi(')
    expect(out).not.toContain('0123456789abcdef')
    expect(out.startsWith('restore:Error:')).toBe(true)
  })

  it('guardFailDetail caps length at 120 and returns empty for empty input', () => {
    expect(guardFailDetail('   ')).toBe('')
    expect(guardFailDetail('z'.repeat(200)).length).toBe(120)
  })
})
