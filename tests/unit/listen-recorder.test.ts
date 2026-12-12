import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createListenRecorder } from '../../src/stats/listen-recorder'
import type { ListenQueue } from '../../src/stats/listen-queue'
import { MAX_PAUSE_MS, type ListenMeta, type ListenRecord } from '../../src/tts/listen-session'

const T0 = new Date(2026, 11, 5, 12, 0, 0).getTime()
const MIN = 60_000
const TINY: ListenMeta = { book: 'truyen-a', engine: 'tinyvoca', music: true, jingle: false }
const OTHER: ListenMeta = { book: 'truyen-b', engine: 'tinyvoca', music: false, jingle: false }

function fakeQueue() {
  const calls: string[] = []
  const queue = {
    add: vi.fn(async (_r: ListenRecord) => {
      calls.push('add')
    }),
    flush: vi.fn(async () => {
      calls.push('flush')
    }),
    beacon: vi.fn((_r: ListenRecord) => true),
    start: vi.fn(),
    stop: vi.fn(),
  }
  return { queue: queue as unknown as ListenQueue & typeof queue, calls, raw: queue }
}

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
}

// Timers are faked, so drain microtasks instead of waiting on setTimeout.
async function flushPromises() {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}

let clock: number

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(T0)
  clock = T0
  setVisibility('visible')
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** Advances both the fake clock and the fake timers. */
function advance(ms: number) {
  vi.advanceTimersByTime(ms)
  clock = Date.now()
}

describe('listen-stats.recorder.triggers', () => {
  it('listen-stats.recorder.triggers: playing then idle records a counted session and queues it', async () => {
    const { queue, calls, raw } = fakeQueue()
    const rec = createListenRecorder(queue)
    rec.status('playing', TINY, clock)
    advance(40_000)
    rec.status('idle', TINY, clock)
    await flushPromises()
    expect(raw.add).toHaveBeenCalledTimes(1)
    expect(raw.add.mock.calls[0][0]).toEqual({
      book: 'truyen-a',
      day: '2026-12-05',
      engine: 'tinyvoca',
      minutes: 1,
      music: true,
      jingle: false,
    })
    expect(calls).toEqual(['add', 'flush'])
  })

  it('listen-stats.recorder.triggers: loading, paused and error halt the session without ending it', async () => {
    const { queue, raw } = fakeQueue()
    const rec = createListenRecorder(queue)
    rec.status('playing', TINY, clock)
    advance(20_000)
    rec.status('loading', TINY, clock)
    advance(5_000)
    rec.status('paused', TINY, clock)
    advance(5_000)
    rec.status('error', TINY, clock)
    advance(5_000)
    rec.status('playing', TINY, clock)
    advance(20_000)
    rec.end(clock)
    await flushPromises()
    expect(raw.add).toHaveBeenCalledTimes(1)
    expect(raw.add.mock.calls[0][0].minutes).toBe(1)
  })

  it('listen-stats.recorder.triggers: end() queues the session and flushes after add', async () => {
    const { queue, calls } = fakeQueue()
    const rec = createListenRecorder(queue)
    rec.status('playing', TINY, clock)
    advance(31_000)
    rec.end(clock)
    await flushPromises()
    expect(calls).toEqual(['add', 'flush'])
  })

  it('listen-stats.recorder.triggers: a short session queues nothing', async () => {
    const { queue, raw } = fakeQueue()
    const rec = createListenRecorder(queue)
    rec.status('playing', TINY, clock)
    advance(10_000)
    rec.end(clock)
    await flushPromises()
    expect(raw.add).not.toHaveBeenCalled()
  })

  it('listen-stats.recorder.triggers: pause timer fires one second after MAX_PAUSE_MS and closes the session', async () => {
    const { queue, raw } = fakeQueue()
    const rec = createListenRecorder(queue)
    rec.status('playing', TINY, clock)
    advance(40_000)
    rec.status('paused', TINY, clock)
    advance(MAX_PAUSE_MS + 999)
    await flushPromises()
    expect(raw.add).not.toHaveBeenCalled()
    advance(1)
    await flushPromises()
    expect(raw.add).toHaveBeenCalledTimes(1)
    expect(raw.add.mock.calls[0][0].minutes).toBe(1)
  })

  it('listen-stats.recorder.triggers: resuming before the pause timer clears it and keeps the session', async () => {
    const { queue, raw } = fakeQueue()
    const rec = createListenRecorder(queue)
    rec.status('playing', TINY, clock)
    advance(40_000)
    rec.status('paused', TINY, clock)
    expect(vi.getTimerCount()).toBe(1)
    advance(MAX_PAUSE_MS - MIN)
    rec.status('playing', TINY, clock)
    // play() must clear the pending pause timer, not leave it armed
    expect(vi.getTimerCount()).toBe(0)
    advance(MAX_PAUSE_MS * 2)
    await flushPromises()
    expect(raw.add).not.toHaveBeenCalled()
    rec.end(clock)
    await flushPromises()
    expect(raw.add).toHaveBeenCalledTimes(1)
    // 40 s + 20 min of played time; the 9 min pause is not counted, so 21 minutes
    expect(raw.add.mock.calls[0][0].minutes).toBe(21)
  })

  it('listen-stats.recorder.triggers: a play after a pause longer than MAX_PAUSE_MS queues the old session', async () => {
    const { queue, raw } = fakeQueue()
    const rec = createListenRecorder(queue)
    rec.status('playing', TINY, clock)
    advance(40_000)
    rec.status('paused', TINY, clock)
    // Timer fires first in a real run; simulate the timer being throttled by moving the clock only.
    clock += MAX_PAUSE_MS + MIN
    vi.setSystemTime(clock)
    rec.status('playing', TINY, clock)
    await flushPromises()
    expect(raw.add).toHaveBeenCalledTimes(1)
    expect(raw.add.mock.calls[0][0].minutes).toBe(1)
  })

  it('listen-stats.session.engine-first: an engine change queues the first engine record with its own minutes', async () => {
    const { queue, raw } = fakeQueue()
    const rec = createListenRecorder(queue)
    rec.status('playing', TINY, clock)
    advance(3 * MIN)
    rec.status('playing', { ...TINY, engine: 'vieneu' }, clock)
    await flushPromises()
    expect(raw.add).toHaveBeenCalledTimes(1)
    expect(raw.add.mock.calls[0][0]).toEqual({
      book: 'truyen-a',
      day: '2026-12-05',
      engine: 'tinyvoca',
      minutes: 3,
      music: true,
      jingle: false,
    })
    advance(2 * MIN)
    rec.end(clock)
    await flushPromises()
    expect(raw.add).toHaveBeenCalledTimes(2)
    expect(raw.add.mock.calls[1][0].engine).toBe('vieneu')
    expect(raw.add.mock.calls[1][0].minutes).toBe(2)
  })

  it('listen-stats.recorder.triggers: a book change ends the old session first', async () => {
    const { queue, raw } = fakeQueue()
    const rec = createListenRecorder(queue)
    rec.status('playing', TINY, clock)
    advance(40_000)
    rec.status('playing', OTHER, clock)
    await flushPromises()
    expect(raw.add).toHaveBeenCalledTimes(1)
    expect(raw.add.mock.calls[0][0].book).toBe('truyen-a')
  })

  it('listen-stats.recorder.triggers: visible visibilitychange ticks and queues an overdue pause', async () => {
    const { queue, raw } = fakeQueue()
    const rec = createListenRecorder(queue)
    rec.status('playing', TINY, clock)
    advance(40_000)
    rec.status('paused', TINY, clock)
    // Background tabs can delay timers: move the clock past the limit without firing timers.
    clock += MAX_PAUSE_MS + 5_000
    vi.setSystemTime(clock)
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(raw.add).toHaveBeenCalledTimes(1)
    rec.dispose()
  })

  it('listen-stats.recorder.triggers: visibilitychange while hidden does not tick', async () => {
    const { queue, raw } = fakeQueue()
    const rec = createListenRecorder(queue)
    rec.status('playing', TINY, clock)
    advance(40_000)
    rec.status('paused', TINY, clock)
    clock += MAX_PAUSE_MS + 5_000
    vi.setSystemTime(clock)
    setVisibility('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(raw.add).not.toHaveBeenCalled()
    rec.dispose()
  })

  it('listen-stats.recorder.triggers: pagehide sends the record by beacon and does not add it', async () => {
    const { queue, raw } = fakeQueue()
    const rec = createListenRecorder(queue)
    rec.status('playing', TINY, clock)
    advance(40_000)
    window.dispatchEvent(new Event('pagehide'))
    await flushPromises()
    expect(raw.beacon).toHaveBeenCalledTimes(1)
    expect(raw.beacon.mock.calls[0][0]).toMatchObject({ book: 'truyen-a', minutes: 1 })
    expect(raw.add).not.toHaveBeenCalled()
    expect(raw.flush).not.toHaveBeenCalled()
    rec.dispose()
  })

  it('listen-stats.recorder.triggers: pagehide falls back to add when beacon returns false', async () => {
    const { queue, raw } = fakeQueue()
    raw.beacon.mockReturnValue(false)
    const rec = createListenRecorder(queue)
    rec.status('playing', TINY, clock)
    advance(40_000)
    window.dispatchEvent(new Event('pagehide'))
    await flushPromises()
    expect(raw.beacon).toHaveBeenCalledTimes(1)
    expect(raw.add).toHaveBeenCalledTimes(1)
    rec.dispose()
  })

  it('listen-stats.recorder.triggers: pagehide ends the session so the next play starts a new one', async () => {
    const { queue, raw } = fakeQueue()
    const rec = createListenRecorder(queue)
    rec.status('playing', TINY, clock)
    advance(40_000)
    window.dispatchEvent(new Event('pagehide'))
    rec.status('playing', TINY, clock)
    advance(40_000)
    rec.end(clock)
    await flushPromises()
    expect(raw.beacon).toHaveBeenCalledTimes(1)
    expect(raw.add).toHaveBeenCalledTimes(1)
    rec.dispose()
  })

  it('listen-stats.recorder.triggers: dispose ends the session, queues it and removes the listeners', async () => {
    const { queue, raw } = fakeQueue()
    const rec = createListenRecorder(queue)
    rec.status('playing', TINY, clock)
    advance(40_000)
    rec.dispose()
    await flushPromises()
    expect(raw.add).toHaveBeenCalledTimes(1)
    window.dispatchEvent(new Event('pagehide'))
    expect(raw.beacon).not.toHaveBeenCalled()
  })

  it('listen-stats.recorder.triggers: dispose clears a pending pause timer', async () => {
    const { queue, raw } = fakeQueue()
    const rec = createListenRecorder(queue)
    rec.status('playing', TINY, clock)
    advance(40_000)
    rec.status('paused', TINY, clock)
    expect(vi.getTimerCount()).toBe(1)
    rec.dispose()
    // dispose() must clear the pending pause timer, not just close the session
    expect(vi.getTimerCount()).toBe(0)
    await flushPromises()
    raw.add.mockClear()
    advance(MAX_PAUSE_MS * 2)
    await flushPromises()
    expect(raw.add).not.toHaveBeenCalled()
  })
})

describe('listen-stats.queue.no-r2', () => {
  it('listen-stats.queue.no-r2: with no queue every call is a no-op and adds no listeners', async () => {
    const addSpy = vi.spyOn(window, 'addEventListener')
    const docSpy = vi.spyOn(document, 'addEventListener')
    const rec = createListenRecorder(null)
    expect(addSpy).not.toHaveBeenCalled()
    expect(docSpy).not.toHaveBeenCalled()
    rec.status('playing', TINY, clock)
    advance(40_000)
    rec.status('paused', TINY, clock)
    advance(MAX_PAUSE_MS * 2)
    rec.status('playing', TINY, clock)
    advance(40_000)
    rec.status('idle', TINY, clock)
    window.dispatchEvent(new Event('pagehide'))
    document.dispatchEvent(new Event('visibilitychange'))
    rec.end(clock)
    rec.dispose()
    await flushPromises()
    expect(vi.getTimerCount()).toBe(0)
  })
})
