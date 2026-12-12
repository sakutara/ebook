import type { Pcm, SpeakParams } from '../types'
import { EngineFailure, type VieneuEngine } from './vieneu'

/**
 * e2e stand-in for the Turbo engine (built only with VITE_TTS_FAKE_VIENEU=1).
 * Tests drive it through `window.__fakeVieneu`.
 */
export interface FakeVieneuControl {
  /** Delay before each synth resolves. */
  latencyMs: number
  /** The next synth rejects with an EngineFailure, then this resets to false. */
  failNext: boolean
  /** Every synth rejects with an EngineFailure while true. */
  failAlways: boolean
  /** Voice id of each synth call, in order. */
  voices: string[]
  /** Text of each synth call, in order. */
  texts: string[]
  /** How many times the engine was destroyed. */
  destroyed: number
}

const SAMPLE_RATE = 48000
const SECONDS_PER_CHAR = 0.04
const MIN_SECONDS = 0.1

export function createFakeVieneu(): VieneuEngine {
  const w = window as unknown as { __fakeVieneu?: FakeVieneuControl }
  const ctl: FakeVieneuControl = (w.__fakeVieneu ??= {
    latencyMs: 0,
    failNext: false,
    failAlways: false,
    voices: [],
    texts: [],
    destroyed: 0,
  })
  let flushed = new Set<() => void>()
  const times: number[] = []

  return {
    kind: 'buffer',
    async synth(text: string, p: SpeakParams): Promise<Pcm> {
      ctl.voices.push(p.voice)
      ctl.texts.push(text)
      await new Promise<void>((resolve, reject) => {
        const drop = () => {
          clearTimeout(t)
          flushed.delete(drop)
          reject(new DOMException('flushed', 'AbortError'))
        }
        const t = setTimeout(() => {
          flushed.delete(drop)
          resolve()
        }, ctl.latencyMs)
        flushed.add(drop)
      })
      if (ctl.failAlways || ctl.failNext) {
        ctl.failNext = false
        throw new EngineFailure('Bộ đọc gặp lỗi')
      }
      const seconds = Math.max(MIN_SECONDS, text.length * SECONDS_PER_CHAR) / Math.max(0.1, p.rate)
      const n = Math.round(seconds * SAMPLE_RATE)
      const samples = new Float32Array(n)
      const freq = 220 * 2 ** (p.pitch / 12)
      for (let i = 0; i < n; i++) samples[i] = 0.2 * Math.sin((2 * Math.PI * freq * i) / SAMPLE_RATE)
      times.push(0.01)
      if (times.length > 5) times.shift()
      return { samples, sampleRate: SAMPLE_RATE }
    },
    flush() {
      const pending = [...flushed]
      flushed = new Set()
      for (const d of pending) d()
    },
    rtf: () => (times.length ? 0.01 : null),
    destroy() {
      ctl.destroyed++
      this.flush()
    },
  }
}
