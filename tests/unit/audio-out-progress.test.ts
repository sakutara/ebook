import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAudioOut } from '../../src/tts/audio-out'

let now = 0
let sources: { onended: (() => void) | null }[] = []

class FakeCtx {
  state = 'running'
  destination = {}
  onstatechange: (() => void) | null = null
  get currentTime() {
    return now
  }
  createGain() {
    const g = { gain: { value: 1 }, connect: (n: unknown) => n }
    return g
  }
  createBuffer(_c: number, length: number, rate: number) {
    return { length, sampleRate: rate, getChannelData: () => new Float32Array(length) }
  }
  createBufferSource() {
    const s = { buffer: null, onended: null as (() => void) | null, connect: () => {}, start: () => {}, stop: () => {} }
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
const pcm = { samples: new Float32Array(24000 * 2), sampleRate: 24000 } // 2 s voice

describe('audiobook.follow.paused / audiobook.follow.split clipProgress', () => {
  it('audiobook.follow.split: share of voice samples played, gap excluded', () => {
    const out = createAudioOut(db)
    void out.playVoice(pcm, 1)
    now = 0.5
    expect(out.clipProgress()).toBeCloseTo(0.25)
    now = 2
    expect(out.clipProgress()).toBe(1)
    now = 2.8 // inside the trailing gap
    expect(out.clipProgress()).toBe(1)
  })

  it('audiobook.follow.paused: freezes while suspended, resumes from there', () => {
    const out = createAudioOut(db)
    void out.playVoice(pcm, 0)
    now = 1
    out.pause() // the real context stops its clock; the fake keeps now still
    expect(out.clipProgress()).toBeCloseTo(0.5)
    out.resume()
    now = 1.5
    expect(out.clipProgress()).toBeCloseTo(0.75)
  })

  it('audiobook.follow.paused: null when nothing plays', async () => {
    const out = createAudioOut(db)
    expect(out.clipProgress()).toBeNull()
    void out.wait(1)
    expect(out.clipProgress()).toBeNull()
    const p = out.playVoice(pcm, 0)
    expect(out.clipProgress()).toBe(0)
    sources[sources.length - 1].onended?.()
    await p
    expect(out.clipProgress()).toBeNull()
    void out.playVoice(pcm, 0)
    out.close()
    expect(out.clipProgress()).toBeNull()
  })
})
