import { describe, it, expect } from 'vitest'
import {
  staticGate,
  predictedSlow,
  probe,
  shouldProbe,
  saveProbe,
  loadProbe,
  TURBO_RTF_MAX,
  TINY_RTF_MAX,
  PROBE_KEY,
  type ProbeRecord,
  type ProbeStore,
} from '../../src/tts/vieneu-probe'
import type { VieneuEngine } from '../../src/tts/engines/vieneu'
import type { Pcm, SpeakParams } from '../../src/tts/types'

const SIMD_ON = { simd: true, moduleWorkers: true }

describe('audiobook.hq.weak: static device gate', () => {
  it('audiobook.hq.weak: a capable device passes', () => {
    expect(staticGate({ ...SIMD_ON, deviceMemory: 8 })).toEqual({ ok: true })
  })

  it('audiobook.hq.weak: no WASM SIMD is unsupported', () => {
    expect(staticGate({ simd: false, moduleWorkers: true, deviceMemory: 8 })).toEqual({
      ok: false,
      why: 'unsupported',
    })
  })

  it('audiobook.hq.weak: no module workers is unsupported', () => {
    expect(staticGate({ simd: true, moduleWorkers: false, deviceMemory: 8 })).toEqual({
      ok: false,
      why: 'unsupported',
    })
  })

  it('audiobook.hq.weak: deviceMemory below 3 fails on memory', () => {
    expect(staticGate({ ...SIMD_ON, deviceMemory: 2 })).toEqual({ ok: false, why: 'memory' })
    expect(staticGate({ ...SIMD_ON, deviceMemory: 0.5 })).toEqual({ ok: false, why: 'memory' })
  })

  it('audiobook.hq.weak: deviceMemory of exactly 3 passes', () => {
    expect(staticGate({ ...SIMD_ON, deviceMemory: 3 })).toEqual({ ok: true })
  })

  it('audiobook.hq.weak: iOS, which reports no deviceMemory, passes', () => {
    expect(staticGate({ ...SIMD_ON, deviceMemory: undefined })).toEqual({ ok: true })
  })
})

describe('audiobook.hq.weak: TinyVoca speed hint', () => {
  it('audiobook.hq.weak: TINY_RTF_MAX is 0.5', () => {
    expect(TINY_RTF_MAX).toBe(0.5)
  })

  it('audiobook.hq.weak: tiny RTF of 0.5 is not slow', () => {
    expect(predictedSlow(0.5)).toBe(false)
  })

  it('audiobook.hq.weak: tiny RTF above 0.5 predicts slow', () => {
    expect(predictedSlow(0.51)).toBe(true)
  })

  it('audiobook.hq.weak: unknown TinyVoca RTF (never played) shows the offer', () => {
    expect(predictedSlow(null)).toBe(false)
  })
})

/** Fake engine: each synth call costs `costMs` of compute and yields 1 s of audio. */
function fakeEngine(costMs: number[]): { engine: VieneuEngine; calls: string[]; clock: () => number } {
  let now = 0
  const calls: string[] = []
  let i = 0
  const engine: VieneuEngine = {
    kind: 'buffer',
    async synth(text: string, _p: SpeakParams, opt?: { onPiece?: (pcm: Pcm) => void }) {
      calls.push(text)
      const cost = costMs[i++] ?? costMs[costMs.length - 1]
      now += cost / 2
      opt?.onPiece?.({ samples: new Float32Array(24000), sampleRate: 48000 })
      now += cost / 2
      return { samples: new Float32Array(48000), sampleRate: 48000 }
    },
    rtf: () => null,
    destroy: () => {},
  }
  return { engine, calls, clock: () => now }
}

describe('audiobook.hq.weak: definitive probe', () => {
  it('audiobook.hq.weak: TURBO_RTF_MAX is 0.8', () => {
    expect(TURBO_RTF_MAX).toBe(0.8)
  })

  it('audiobook.hq.weak: warm-up plus two calibration sentences, RTF 0.5 passes', async () => {
    // warm-up 9999 ms (ignored), then 500 ms and 500 ms for 1 s of audio each
    const { engine, calls, clock } = fakeEngine([9999, 500, 500])
    const r = await probe(engine, clock)
    expect(calls).toHaveLength(3)
    expect(r.rtf).toBeCloseTo(0.5, 5)
    expect(r.result).toBe('pass')
    expect(r.firstAudioMs).toBeCloseTo(250, 5)
  })

  it('audiobook.hq.weak: probe writes tts.vieneu.probe when given a store', async () => {
    const { engine, clock } = fakeEngine([0, 500, 500])
    const store = memStore()
    const r = await probe(engine, clock, { store, appVersion: '1.3.0', now: () => 77 })
    expect(store.rows.get('tts.vieneu.probe')?.value).toEqual({
      rtf: r.rtf,
      firstAudioMs: r.firstAudioMs,
      result: 'pass',
      at: 77,
      appVersion: '1.3.0',
    })
  })

  it('audiobook.hq.weak: RTF exactly at TURBO_RTF_MAX passes', async () => {
    const { engine, clock } = fakeEngine([0, 800, 800])
    const r = await probe(engine, clock)
    expect(r.rtf).toBeCloseTo(0.8, 5)
    expect(r.result).toBe('pass')
  })

  it('audiobook.hq.weak: RTF above TURBO_RTF_MAX fails (weak)', async () => {
    const { engine, clock } = fakeEngine([0, 1000, 1000])
    const r = await probe(engine, clock)
    expect(r.rtf).toBeCloseTo(1, 5)
    expect(r.result).toBe('slow')
  })
})

describe('audiobook.hq.weak: re-probe rules', () => {
  const rec: ProbeRecord = {
    rtf: 0.5,
    firstAudioMs: 400,
    at: 1,
    appVersion: '1.4.0',
    result: 'pass',
  }

  it('audiobook.hq.weak: no stored probe means probe', () => {
    expect(shouldProbe(null, '1.4.0', false)).toBe(true)
  })

  it('audiobook.hq.weak: same minor version (patch change) does not re-probe', () => {
    expect(shouldProbe(rec, '1.4.7', false)).toBe(false)
  })

  it('audiobook.hq.weak: minor version change re-probes', () => {
    expect(shouldProbe(rec, '1.5.0', false)).toBe(true)
  })

  it('audiobook.hq.weak: major version change re-probes', () => {
    expect(shouldProbe(rec, '2.4.0', false)).toBe(true)
  })

  it('audiobook.hq.weak: "Thử lại" forces a re-probe', () => {
    expect(shouldProbe(rec, '1.4.0', true)).toBe(true)
  })
})

function memStore(): ProbeStore & { rows: Map<string, { value: unknown; updatedAt: number }> } {
  const rows = new Map<string, { value: unknown; updatedAt: number }>()
  return {
    rows,
    settings: {
      get: async (key: string) => {
        const r = rows.get(key)
        return r === undefined ? undefined : { key, ...r }
      },
      put: async (row: { key: string; value: unknown; updatedAt: number }) => {
        rows.set(row.key, { value: row.value, updatedAt: row.updatedAt })
        return row.key
      },
    },
  }
}

describe('audiobook.hq.weak: probe storage', () => {
  it('audiobook.hq.weak: probe result is written to tts.vieneu.probe', async () => {
    expect(PROBE_KEY).toBe('tts.vieneu.probe')
    const store = memStore()
    await saveProbe(store, { rtf: 0.7, firstAudioMs: 300, at: 5, appVersion: '1.4.0', result: 'pass' })
    expect(store.rows.get('tts.vieneu.probe')?.value).toEqual({
      rtf: 0.7,
      firstAudioMs: 300,
      at: 5,
      appVersion: '1.4.0',
      result: 'pass',
    })
    expect(await loadProbe(store)).toEqual({
      rtf: 0.7,
      firstAudioMs: 300,
      at: 5,
      appVersion: '1.4.0',
      result: 'pass',
    })
  })

  it('audiobook.hq.weak: nothing stored loads as null', async () => {
    expect(await loadProbe(memStore())).toBeNull()
  })
})
