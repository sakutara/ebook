import { describe, expect, it } from 'vitest'
import {
  createListenSession,
  MAX_PAUSE_MS,
  type ListenMeta,
} from '../../src/tts/listen-session'

const DAY = '2026-12-05'
const localDay = () => DAY
const T0 = new Date(2026, 11, 5, 10, 0, 0).getTime()
const SEC = 1000
const MIN = 60 * SEC
const TINY: ListenMeta = { book: 'truyen-a', engine: 'tinyvoca', music: true, jingle: false }

describe('listen-stats.session.record', () => {
  it('listen-stats.session.record: 5 min 10 s played gives one record with minutes 6', () => {
    const s = createListenSession(localDay)
    expect(s.playing(T0, TINY)).toBeNull()
    expect(s.end(T0 + 5 * MIN + 10 * SEC)).toEqual({
      book: 'truyen-a',
      day: DAY,
      engine: 'tinyvoca',
      minutes: 6,
      music: true,
      jingle: false,
    })
  })

  it('listen-stats.session.record: exactly 30 s played counts as 1 minute', () => {
    const s = createListenSession(localDay)
    s.playing(T0, TINY)
    expect(s.end(T0 + 30 * SEC)?.minutes).toBe(1)
  })

  it('listen-stats.session.record: day is the local day of the first played moment', () => {
    const s = createListenSession()
    const late = new Date(2026, 11, 5, 23, 59, 40).getTime()
    s.playing(late, TINY)
    const rec = s.end(late + 60 * SEC)
    expect(rec?.day).toBe('2026-12-05')
  })

  it('listen-stats.session.record: after end the next play opens a new session', () => {
    const s = createListenSession(localDay)
    s.playing(T0, TINY)
    s.end(T0 + 2 * MIN)
    s.playing(T0 + 3 * MIN, { ...TINY, engine: 'system' })
    const rec = s.end(T0 + 5 * MIN)
    expect(rec).toEqual({
      book: 'truyen-a',
      day: DAY,
      engine: 'system',
      minutes: 2,
      music: true,
      jingle: false,
    })
  })
})

describe('listen-stats.session.short', () => {
  it('listen-stats.session.short: 29 999 ms in total gives no record, even across pauses', () => {
    const s = createListenSession(localDay)
    s.playing(T0, TINY)
    s.halted(T0 + 10 * SEC)
    s.playing(T0 + 1 * MIN, TINY)
    s.halted(T0 + 1 * MIN + 19_999)
    expect(s.end(T0 + 2 * MIN)).toBeNull()
  })

  it('listen-stats.session.short: loading or error without audio playing never counts', () => {
    const s = createListenSession(localDay)
    s.halted(T0)
    s.halted(T0 + 5 * MIN)
    expect(s.end(T0 + 10 * MIN)).toBeNull()
  })
})

describe('listen-stats.session.cap', () => {
  it('listen-stats.session.cap: more than 600 minutes played gives minutes 600', () => {
    const s = createListenSession(localDay)
    s.playing(T0, TINY)
    expect(s.end(T0 + 601 * MIN)?.minutes).toBe(600)
  })
})

describe('listen-stats.session.music-any', () => {
  it('listen-stats.session.music-any: music off at the first played moment, on later, gives music true', () => {
    const s = createListenSession(localDay)
    s.playing(T0, { ...TINY, music: false })
    s.playing(T0 + 1 * MIN, { ...TINY, music: true })
    expect(s.end(T0 + 2 * MIN)?.music).toBe(true)
  })

  it('listen-stats.session.music-any: jingle is also true if on at any played moment', () => {
    const s = createListenSession(localDay)
    s.playing(T0, { ...TINY, jingle: false })
    s.halted(T0 + 1 * MIN)
    s.playing(T0 + 2 * MIN, { ...TINY, jingle: true })
    expect(s.end(T0 + 3 * MIN)?.jingle).toBe(true)
  })
})

describe('listen-stats.session.engine-first', () => {
  it('listen-stats.session.engine-first: an engine change closes the session; the first record keeps its engine and minutes, the next opens vieneu', () => {
    const s = createListenSession(localDay)
    s.playing(T0, TINY)
    expect(s.playing(T0 + 3 * MIN, { ...TINY, engine: 'vieneu' })).toEqual({
      book: 'truyen-a',
      day: DAY,
      engine: 'tinyvoca',
      minutes: 3,
      music: true,
      jingle: false,
    })
    expect(s.end(T0 + 5 * MIN)).toEqual({
      book: 'truyen-a',
      day: DAY,
      engine: 'vieneu',
      minutes: 2,
      music: true,
      jingle: false,
    })
  })

  it('listen-stats.session.engine-first: a change during a short pause closes the halted session at the halt', () => {
    const s = createListenSession(localDay)
    s.playing(T0, TINY)
    s.halted(T0 + 40 * SEC)
    expect(s.playing(T0 + 41 * SEC, { ...TINY, engine: 'system' })?.engine).toBe('tinyvoca')
    expect(s.end(T0 + 81 * SEC)?.engine).toBe('system')
  })
})

describe('listen-stats.session.engine-vieneu', () => {
  it('listen-stats.session.engine-vieneu: 2 min with the high-quality voice gives one record with engine vieneu', () => {
    const s = createListenSession(localDay)
    expect(s.playing(T0, { ...TINY, engine: 'vieneu' })).toBeNull()
    expect(s.end(T0 + 2 * MIN)).toEqual({
      book: 'truyen-a',
      day: DAY,
      engine: 'vieneu',
      minutes: 2,
      music: true,
      jingle: false,
    })
  })
})

describe('listen-stats.session.non-slug', () => {
  it('listen-stats.session.non-slug: a pre-v4 Drive id produces no record', () => {
    const s = createListenSession(localDay)
    s.playing(T0, { ...TINY, book: '1AbCdEfGhIjKlMnOp' })
    expect(s.end(T0 + 10 * MIN)).toBeNull()
  })

  it('listen-stats.session.non-slug: a title with capitals or spaces is not a slug', () => {
    const s = createListenSession(localDay)
    s.playing(T0, { ...TINY, book: 'Truyen A' })
    expect(s.end(T0 + 10 * MIN)).toBeNull()
  })
})

describe('listen-stats.session.pause-resume', () => {
  it('listen-stats.session.pause-resume: a pause of exactly 10 min continues the same session', () => {
    const s = createListenSession(localDay)
    s.playing(T0, TINY)
    s.halted(T0 + 1 * MIN)
    expect(s.tick(T0 + 1 * MIN + MAX_PAUSE_MS)).toBeNull()
    expect(s.playing(T0 + 1 * MIN + MAX_PAUSE_MS, TINY)).toBeNull()
    expect(s.end(T0 + 2 * MIN + MAX_PAUSE_MS)?.minutes).toBe(2)
  })
})

describe('listen-stats.session.pause-long', () => {
  it('listen-stats.session.pause-long: a play after a pause over 10 min closes the session at the halt and opens a new one', () => {
    const s = createListenSession(localDay)
    s.playing(T0, TINY)
    s.halted(T0 + 1 * MIN)
    const rec = s.playing(T0 + 1 * MIN + MAX_PAUSE_MS + 1, TINY)
    expect(rec?.minutes).toBe(1)
    expect(s.end(T0 + 1 * MIN + MAX_PAUSE_MS + 20 * SEC)).toBeNull()
  })

  it('listen-stats.session.pause-long: tick closes a session halted for more than 10 min', () => {
    const s = createListenSession(localDay)
    s.playing(T0, TINY)
    s.halted(T0 + 1 * MIN)
    expect(s.tick(T0 + 1 * MIN + MAX_PAUSE_MS + 1)?.minutes).toBe(1)
    expect(s.end(T0 + 30 * MIN)).toBeNull()
  })

  it('listen-stats.session.pause-long: tick does nothing while audio plays', () => {
    const s = createListenSession(localDay)
    s.playing(T0, TINY)
    expect(s.tick(T0 + 60 * MIN)).toBeNull()
    expect(s.end(T0 + 61 * MIN)?.minutes).toBe(61)
  })

  it('listen-stats.session.pause-long: the pause clock keeps the first halt (halted is idempotent)', () => {
    const s = createListenSession(localDay)
    s.playing(T0, TINY)
    s.halted(T0 + 1 * MIN)
    s.halted(T0 + 9 * MIN)
    expect(s.tick(T0 + 1 * MIN + MAX_PAUSE_MS + 1)?.minutes).toBe(1)
  })

  it('listen-stats.session.pause-long: ending during a long pause counts only the time up to the halt', () => {
    const s = createListenSession(localDay)
    s.playing(T0, TINY)
    s.halted(T0 + 1 * MIN)
    expect(s.end(T0 + 60 * MIN)?.minutes).toBe(1)
  })
})
