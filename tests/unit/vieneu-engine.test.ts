import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const state = {
    instances: [] as Array<{ opts: unknown; dispose: ReturnType<typeof vi.fn> }>,
    loadError: null as unknown,
    synth: null as null | ((text: string, o: { voice?: string; signal?: AbortSignal; onAudio?: (a: Float32Array) => void }) => Promise<unknown>),
    calls: [] as Array<{ text: string; voice?: string }>,
  }
  return state
})

vi.mock('../../src/tts/engines/vendor/vieneu-tts-web/dist/index.js', () => ({
  VieneuTTS: class {
    dispose = vi.fn()
    constructor(public opts: unknown) {
      h.instances.push(this)
    }
    async load() {
      if (h.loadError) throw h.loadError
    }
    async synthesize(text: string, o: { voice?: string; signal?: AbortSignal; onAudio?: (a: Float32Array) => void }) {
      h.calls.push({ text, voice: o.voice })
      if (h.synth) return h.synth(text, o)
      return { audio: new Float32Array(48000), sampleRate: 48000, stats: {} }
    }
  },
}))

import { createVieneu, EngineFailure } from '../../src/tts/engines/vieneu'
import { Flushed } from '../../src/tts/engines/tinyvoca'
import { createEngineStore } from '../../src/tts/engines'
import { BUILTIN_VOICE_CATALOG } from '../../src/tts/voice-catalog-default'
import type { VieneuFileName } from '../../src/tts/hq-types'

const files = {} as Record<VieneuFileName, string>
const opts = { files, cacheName: 'c', prefillWorker: false }
const P = { voice: 'vieneu:thien-minh', rate: 1, pitch: 0, pause: 1 }

beforeEach(() => {
  h.instances.length = 0
  h.calls.length = 0
  h.loadError = null
  h.synth = null
})

describe('vn1-13 vieneu adapter', () => {
  it('audiobook.hq.offline: createVieneu returns a BufferEngine over the cached files', async () => {
    const e = await createVieneu(opts)
    expect(e.kind).toBe('buffer')
    for (const k of ['synth', 'flush', 'rtf', 'destroy'] as const) expect(typeof e[k]).toBe('function')
    expect(h.instances[0].opts).toMatchObject({ cacheName: 'c', prefillWorker: false, files })
    expect(e.rtf()).toBeNull()
    const pcm = await e.synth('xin chào', P)
    expect(pcm.sampleRate).toBe(48000)
    expect(e.rtf()).not.toBeNull()
  })

  it('audiobook.hq.offline: vieneu:<id> maps to the catalog preset; unknown uses the default narrator', async () => {
    const e = await createVieneu(opts)
    const cat = BUILTIN_VOICE_CATALOG
    const preset = (id: string) => cat.voices.find((v) => v.id === id)!.preset
    await e.synth('a', { ...P, voice: 'vieneu:ngoc-huyen' })
    await e.synth('b', { ...P, voice: 'vieneu:nope' })
    expect(h.calls[0].voice).toBe(preset('ngoc-huyen'))
    expect(h.calls[1].voice).toBe(preset(cat.narrators.default))
  })

  it('audiobook.hq.offline: onPiece receives pieces at 48 kHz', async () => {
    h.synth = async (_t, o) => {
      o.onAudio?.(new Float32Array(3))
      return { audio: new Float32Array(3), sampleRate: 48000, stats: {} }
    }
    const e = await createVieneu(opts)
    const pieces: number[] = []
    await e.synth('x', P, { onPiece: (p) => pieces.push(p.samples.length) })
    expect(pieces).toEqual([3])
  })

  it('audiobook.switch.fallback: rejected load() maps to crash', async () => {
    h.loadError = new Error('download failed')
    await expect(createVieneu(opts)).rejects.toMatchObject({ name: 'EngineFailure', kind: 'crash' })
    expect(h.instances[0].dispose).toHaveBeenCalled()
  })

  it.each([
    ['worker error', new Error('worker error')],
    ['RangeError', new RangeError('Array buffer allocation failed')],
    ['wasm out of memory', new Error('RuntimeError: out of memory')],
  ])('audiobook.switch.fallback: %s maps to crash', async (_n, err) => {
    const e = await createVieneu(opts)
    h.synth = () => Promise.reject(err)
    const r = await e.synth('x', P).catch((x) => x)
    expect(r).toBeInstanceOf(EngineFailure)
    expect(r.kind).toBe('crash')
  })

  it('audiobook.switch.fallback: abort maps to Flushed, flush aborts in-flight work', async () => {
    const e = await createVieneu(opts)
    h.synth = (_t, o) =>
      new Promise((_res, rej) => o.signal!.addEventListener('abort', () => rej(new DOMException('x', 'AbortError'))))
    const p = e.synth('x', P)
    e.flush()
    await expect(p).rejects.toBeInstanceOf(Flushed)
    const ctl = new AbortController()
    const q = e.synth('y', P, { signal: ctl.signal })
    ctl.abort()
    await expect(q).rejects.toBeInstanceOf(Flushed)
  })

  it('audiobook.hq.offline: engineFor(vieneu) creates one instance, release destroys it', async () => {
    const store = createEngineStore({ vieneu: async () => opts })
    const [a, b] = await Promise.all([store.engineFor('vieneu'), store.engineFor('vieneu')])
    expect(a).toBe(b)
    expect(h.instances).toHaveLength(1)
    store.release('vieneu')
    await Promise.resolve()
    await Promise.resolve()
    expect(h.instances[0].dispose).toHaveBeenCalled()
    await store.engineFor('vieneu')
    expect(h.instances).toHaveLength(2)
  })
})
