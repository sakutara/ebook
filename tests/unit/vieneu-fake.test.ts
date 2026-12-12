// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEngineStore } from '../../src/tts/engines'
import type { FakeVieneuControl } from '../../src/tts/engines/vieneu-fake'
import type { VieneuEngine } from '../../src/tts/engines/vieneu'

const P = { voice: 'vieneu:a', rate: 1, pitch: 0, pause: 1 }
const ctl = () => (window as unknown as { __fakeVieneu: FakeVieneuControl }).__fakeVieneu

describe('vieneu fake engine (E2E harness)', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_TTS_FAKE_VIENEU', '1')
    delete (window as unknown as { __fakeVieneu?: unknown }).__fakeVieneu
  })
  afterEach(() => vi.unstubAllEnvs())

  it('hq.e2e.harness engineFor(vieneu) returns the fake under the flag, without a pack', async () => {
    const e = (await createEngineStore().engineFor('vieneu')) as VieneuEngine
    expect(e.kind).toBe('buffer')
    expect(ctl().voices).toEqual([])
  })

  it('hq.e2e.harness renders tone length proportional to text and records voice ids', async () => {
    const e = (await createEngineStore().engineFor('vieneu')) as VieneuEngine
    const a = await e.synth('x'.repeat(50), P)
    const b = await e.synth('x'.repeat(100), { ...P, voice: 'vieneu:b' })
    expect(b.samples.length / a.samples.length).toBeCloseTo(2, 1)
    expect(ctl().voices).toEqual(['vieneu:a', 'vieneu:b'])
  })

  it('hq.e2e.harness failNext fails once, failAlways keeps failing', async () => {
    const e = (await createEngineStore().engineFor('vieneu')) as VieneuEngine
    ctl().failNext = true
    await expect(e.synth('xx', P)).rejects.toMatchObject({ name: 'EngineFailure' })
    await expect(e.synth('xx', P)).resolves.toBeTruthy()
    ctl().failAlways = true
    await expect(e.synth('xx', P)).rejects.toMatchObject({ name: 'EngineFailure' })
    await expect(e.synth('xx', P)).rejects.toMatchObject({ name: 'EngineFailure' })
  })

  it('hq.e2e.harness latency delays the result and flush drops pending calls', async () => {
    const e = (await createEngineStore().engineFor('vieneu')) as VieneuEngine
    ctl().latencyMs = 10_000
    const p = e.synth('xx', P)
    const caught = expect(p).rejects.toMatchObject({ name: 'AbortError' })
    e.flush()
    await caught
  })

  it('hq.e2e.harness without the flag engineFor(vieneu) rejects when no pack init is given', async () => {
    vi.stubEnv('VITE_TTS_FAKE_VIENEU', '')
    await expect(createEngineStore().engineFor('vieneu')).rejects.toThrow()
  })
})
