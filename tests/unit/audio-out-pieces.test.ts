import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAudioOut } from '../../src/tts/audio-out'

let now = 0
type Src = { buffer: { length: number } | null; onended: (() => void) | null; startAt: number | null; stopped: boolean }
let sources: Src[] = []

class FakeCtx {
  state = 'running'
  destination = {}
  onstatechange: (() => void) | null = null
  get currentTime() {
    return now
  }
  createGain() {
    return { gain: { value: 1 }, connect: (n: unknown) => n }
  }
  createBuffer(_c: number, length: number, rate: number) {
    return { length, sampleRate: rate, getChannelData: () => new Float32Array(length) }
  }
  createBufferSource() {
    const s: Src & { connect: () => void; start: (w?: number) => void; stop: () => void } = {
      buffer: null,
      onended: null,
      startAt: null,
      stopped: false,
      connect: () => {},
      start: (w?: number) => {
        s.startAt = w ?? 0
      },
      stop: () => {
        s.stopped = true
      },
    }
    sources.push(s)
    return s
  }
  resume = vi.fn(async () => {})
  suspend = vi.fn(async () => {})
  close = vi.fn(async () => {})
}

beforeEach(() => {
  now = 0
  sources = []
  vi.stubGlobal('AudioContext', FakeCtx)
  vi.stubGlobal(
    'Audio',
    class {
      loop = false
      play = async () => {}
      pause() {}
      removeAttribute() {}
    },
  )
})
afterEach(() => vi.unstubAllGlobals())

const db = {} as never
const piece = (s: number) => ({ samples: new Float32Array(24000 * s), sampleRate: 24000 })

describe('audiobook.hq.speed stretch in the playback path', () => {
  it('audiobook.hq.speed: rate != 1 with stretch shortens the buffer', () => {
    const out = createAudioOut(db)
    void out.playVoice(piece(2), 0, { rate: 2, stretch: true })
    expect(sources[0].buffer!.length).toBeLessThan(24000 * 1.2)
    expect(sources[0].buffer!.length).toBeGreaterThan(24000 * 0.8)
  })
  it('audiobook.hq.speed: no stretch without the flag or at rate 1', () => {
    const out = createAudioOut(db)
    void out.playVoice(piece(2), 0, { rate: 2 })
    void out.playVoice(piece(2), 0, { rate: 1, stretch: true })
    void out.playVoice(piece(2), 0)
    for (const s of sources) expect(s.buffer!.length).toBe(48000)
  })
})

describe('audiobook.follow.paused streamed pieces', () => {
  it('schedules pieces back to back with a 0.3 s lead', () => {
    const out = createAudioOut(db)
    const h = out.playVoicePieces()
    now = 1
    h.push(piece(1))
    h.push(piece(0.5))
    h.push(piece(1))
    expect(sources.map((s) => s.startAt)).toEqual([1.3, 2.3, 2.8])
  })

  it('a late piece starts at the clock, not in the past', () => {
    const out = createAudioOut(db)
    const h = out.playVoicePieces()
    h.push(piece(1))
    now = 5
    h.push(piece(1))
    expect(sources[1].startAt).toBe(5)
  })

  it('audiobook.follow.paused: clipProgress is null for piece-streamed clips', async () => {
    const out = createAudioOut(db)
    const h = out.playVoicePieces()
    h.push(piece(1))
    expect(out.clipProgress()).toBeNull()
    now = 0.8
    expect(out.clipProgress()).toBeNull()
    const done = h.finish(0.2)
    sources[sources.length - 1].onended?.()
    await done
    expect(out.clipProgress()).toBeNull()
  })

  it('finish resolves after the gap source ends; stopClip cuts every piece', async () => {
    const out = createAudioOut(db)
    const h = out.playVoicePieces()
    h.push(piece(1))
    h.push(piece(1))
    const done = h.finish(0.2)
    expect(sources[2].startAt).toBe(2.3)
    out.stopClip()
    await done
    expect(sources.every((s) => s.stopped)).toBe(true)
  })
})
