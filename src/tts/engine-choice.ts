import type { EngineName } from './types'
import type { EngineInputs } from './hq-types'

/**
 * Picks the narrator's engine. 'vieneu' only when the rollout allows it, the reader has the
 * high-quality voice, the pack is ready, the device gate and the speed probe pass, and the
 * voice has not failed in this session. Otherwise the fallback engine of the reader's voice.
 */
export function chooseEngine(i: EngineInputs): EngineName {
  const allowed =
    (i.rollout === 'on' || i.beta) &&
    i.hq &&
    i.pack.s === 'ready' &&
    i.gate.ok &&
    i.probe === 'pass' &&
    !i.disabledThisSession
  return allowed ? 'vieneu' : i.fallback
}
