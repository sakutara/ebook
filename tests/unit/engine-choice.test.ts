import { describe, it, expect } from 'vitest'
import { chooseEngine } from '../../src/tts/engine-choice'
import type { EngineInputs } from '../../src/tts/hq-types'

/** Inputs where the high-quality voice is allowed on every condition. */
const READY: EngineInputs = {
  rollout: 'on',
  beta: false,
  hq: true,
  pack: { s: 'ready' },
  gate: { ok: true },
  probe: 'pass',
  disabledThisSession: false,
  fallback: 'tinyvoca',
}

describe('engine choice (E, pure)', () => {
  it('chooseEngine: all conditions met picks vieneu', () => {
    expect(chooseEngine(READY)).toBe('vieneu')
  })

  it('audiobook.rollout.beta: rollout beta without the beta flag falls back', () => {
    const i: EngineInputs = { ...READY, rollout: 'beta', beta: false }
    expect(chooseEngine(i)).toBe('tinyvoca')
  })

  it('audiobook.rollout.beta: rollout beta with the beta flag picks vieneu', () => {
    const i: EngineInputs = { ...READY, rollout: 'beta', beta: true }
    expect(chooseEngine(i)).toBe('vieneu')
  })

  it('audiobook.rollout.beta: beta flag does not matter when rollout is on', () => {
    expect(chooseEngine({ ...READY, rollout: 'on', beta: false })).toBe('vieneu')
    expect(chooseEngine({ ...READY, rollout: 'on', beta: true })).toBe('vieneu')
  })

  it('audiobook.rollout.on: rollout on offers vieneu to every device that passes', () => {
    expect(chooseEngine({ ...READY, rollout: 'on', beta: false })).toBe('vieneu')
  })

  it('audiobook.rollout.on: rollout on without a passing check still falls back', () => {
    expect(chooseEngine({ ...READY, rollout: 'on', probe: null })).toBe('tinyvoca')
  })

  it('audiobook.switch.fallback: a session disable falls back to the fallback engine', () => {
    expect(chooseEngine({ ...READY, disabledThisSession: true })).toBe('tinyvoca')
  })

  it('audiobook.switch.fallback: a session disable is not cleared by other passing inputs', () => {
    expect(chooseEngine({ ...READY, disabledThisSession: true, rollout: 'on', beta: true })).toBe('tinyvoca')
  })

  it('audiobook.switch.fallback: the fallback engine is returned as given (system)', () => {
    expect(chooseEngine({ ...READY, disabledThisSession: true, fallback: 'system' })).toBe('system')
  })

  it('chooseEngine: no hq voice falls back', () => {
    expect(chooseEngine({ ...READY, hq: false })).toBe('tinyvoca')
  })

  it('chooseEngine: pack absent falls back', () => {
    expect(chooseEngine({ ...READY, pack: { s: 'absent' } })).toBe('tinyvoca')
  })

  it('chooseEngine: pack downloading falls back', () => {
    expect(chooseEngine({ ...READY, pack: { s: 'downloading', done: 1, total: 2 } })).toBe('tinyvoca')
  })

  it('chooseEngine: pack paused falls back', () => {
    expect(
      chooseEngine({ ...READY, pack: { s: 'paused', done: 1, total: 2, why: 'offline' } }),
    ).toBe('tinyvoca')
  })

  it('chooseEngine: gate failing falls back for every reason', () => {
    for (const why of ['unsupported', 'memory', 'slow'] as const) {
      expect(chooseEngine({ ...READY, gate: { ok: false, why } })).toBe('tinyvoca')
    }
  })

  it('chooseEngine: probe slow or missing falls back', () => {
    expect(chooseEngine({ ...READY, probe: 'slow' })).toBe('tinyvoca')
    expect(chooseEngine({ ...READY, probe: null })).toBe('tinyvoca')
  })

  it('chooseEngine: the fallback engine follows the input (tinyvoca or system)', () => {
    expect(chooseEngine({ ...READY, hq: false, fallback: 'tinyvoca' })).toBe('tinyvoca')
    expect(chooseEngine({ ...READY, hq: false, fallback: 'system' })).toBe('system')
  })

  it('chooseEngine: full truth table matches the rule for every input combination', () => {
    const rollouts = ['beta', 'on'] as const
    const packs = [{ s: 'absent' }, { s: 'ready' }, { s: 'downloading', done: 0, total: 1 }] as const
    const gates = [{ ok: true }, { ok: false, why: 'memory' }] as const
    const probes = ['pass', 'slow', null] as const
    const fallbacks = ['tinyvoca', 'system'] as const
    for (const rollout of rollouts)
      for (const beta of [true, false])
        for (const hq of [true, false])
          for (const pack of packs)
            for (const gate of gates)
              for (const probe of probes)
                for (const disabledThisSession of [true, false])
                  for (const fallback of fallbacks) {
                    const i: EngineInputs = {
                      rollout,
                      beta,
                      hq,
                      pack: pack as EngineInputs['pack'],
                      gate: gate as EngineInputs['gate'],
                      probe,
                      disabledThisSession,
                      fallback,
                    }
                    const allowed =
                      (rollout === 'on' || beta) &&
                      hq &&
                      pack.s === 'ready' &&
                      gate.ok &&
                      probe === 'pass' &&
                      !disabledThisSession
                    expect(chooseEngine(i)).toBe(allowed ? 'vieneu' : fallback)
                  }
  })
})
