/** Files of the VieNeu pack: the keys of the vendored port's MODEL_FILES. */
export type VieneuFileName =
  | 'dictionary'
  | 'heads'
  | 'backbone'
  | 'prefill'
  | 'acoustic'
  | 'codecMeta'
  | 'codec'
  | 'codecData'

/** State of the on-device high-quality voice pack. */
export type PackState =
  | { s: 'absent' }
  | { s: 'ready' }
  | { s: 'downloading'; done: number; total: number }
  | { s: 'paused'; done: number; total: number; why: 'offline' | 'cancelled' | 'error' | 'no-space' }

/** Result of the device check for the high-quality voice. */
export type Gate = { ok: true } | { ok: false; why: 'unsupported' | 'memory' | 'slow' }

/** Everything `chooseEngine` needs to pick the narrator's engine. */
export interface EngineInputs {
  rollout: 'beta' | 'on'
  beta: boolean
  hq: boolean
  pack: PackState
  gate: Gate
  probe: 'pass' | 'slow' | null
  disabledThisSession: boolean
  fallback: 'tinyvoca' | 'system'
}
