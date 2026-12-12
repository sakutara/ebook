import type { Gate } from './hq-types'
import type { VieneuEngine } from './engines/vieneu'
import { hasWasmSimd } from './engines/vendor/vieneu-tts-web/dist/index.js'
import { BUILTIN_VOICE_CATALOG } from './voice-catalog-default'
import type { Pcm, SpeakParams } from './types'

/** Estimates (owner): the device test may retune them. Kept as named exports. */
export const TURBO_RTF_MAX = 0.8
export const TINY_RTF_MAX = 0.5

/** Settings key of the definitive probe result (same settings table as the other tts.* keys). */
export const PROBE_KEY = 'tts.vieneu.probe'

export type ProbeResult = 'pass' | 'slow'

export interface ProbeRecord {
  rtf: number
  firstAudioMs: number
  /** When the probe ran (epoch ms). */
  at: number
  /** App version the probe ran on; a minor change re-probes. */
  appVersion: string
  result: ProbeResult
}

/** The part of the app DB the probe uses (AppDB satisfies it). */
export interface ProbeStore {
  settings: {
    get(key: string): Promise<{ value?: unknown } | undefined>
    put(row: { key: string; value: unknown; updatedAt: number }): Promise<unknown>
  }
}

export interface StaticEnv {
  deviceMemory?: number
  simd: boolean
  moduleWorkers: boolean
}

/** Below this much reported memory (GB) the device is refused. Not reported (iOS) passes. */
const MIN_DEVICE_MEMORY = 3

/** Warm-up sentence (not measured), then two calibration sentences (about 8 s of speech). */
const WARM_UP = 'Xin chào.'
const CALIBRATION = [
  'Hôm nay trời đẹp, chúng ta cùng đi dạo quanh hồ nhé.',
  'Ngày xưa có một cô bé sống bên bờ sông nhỏ, ngày nào cũng ra chợ bán rau.',
]

function defaultEnv(): StaticEnv {
  const nav = globalThis.navigator as { deviceMemory?: number } | undefined
  return {
    deviceMemory: nav?.deviceMemory,
    simd: hasWasmSimd(),
    moduleWorkers: typeof Worker !== 'undefined',
  }
}

/** Whether this device may be offered the high-quality voice, before any speed check. */
export function staticGate(env: StaticEnv = defaultEnv()): Gate {
  if (!env.simd || !env.moduleWorkers) return { ok: false, why: 'unsupported' }
  if (env.deviceMemory !== undefined && env.deviceMemory < MIN_DEVICE_MEMORY) {
    return { ok: false, why: 'memory' }
  }
  return { ok: true }
}

/** TinyVoca's RTF on this device says Turbo would be too slow. Unknown (null) is not slow. */
export function predictedSlow(tinyRtf: number | null): boolean {
  return tinyRtf !== null && tinyRtf > TINY_RTF_MAX
}

const minorOf = (v: string): string => v.split('.').slice(0, 2).join('.')

/** Probe again on a minor version change, or when the reader asks ("Thử lại"). */
export function shouldProbe(stored: ProbeRecord | null, appVersion: string, retry: boolean): boolean {
  if (retry || stored === null) return true
  return minorOf(stored.appVersion) !== minorOf(appVersion)
}

export interface ProbeOutcome {
  rtf: number
  firstAudioMs: number
  result: ProbeResult
}

/**
 * Warm-up sentence, then two calibration sentences with the default narrator.
 * RTF = compute ms / audio ms over the calibration sentences. Pass when RTF <= TURBO_RTF_MAX.
 */
export async function probe(
  engine: VieneuEngine,
  clock: () => number = () => performance.now(),
  save?: { store: ProbeStore; appVersion: string; now?: () => number },
): Promise<ProbeOutcome> {
  const voice = `vieneu:${BUILTIN_VOICE_CATALOG.narrators.default}`
  const p: SpeakParams = { voice, rate: 1, pitch: 0, pause: 1 }
  await engine.synth(WARM_UP, p)

  let computeMs = 0
  let audioSec = 0
  let firstAudioMs = 0
  for (let i = 0; i < CALIBRATION.length; i++) {
    const t0 = clock()
    let first: number | null = null
    const pcm: Pcm = await engine.synth(CALIBRATION[i], p, {
      onPiece: () => {
        if (first === null) first = clock()
      },
    })
    const t1 = clock()
    computeMs += t1 - t0
    audioSec += pcm.samples.length / pcm.sampleRate
    if (i === 0) firstAudioMs = (first ?? t1) - t0
  }

  const rtf = audioSec > 0 ? computeMs / 1000 / audioSec : Infinity
  const outcome: ProbeOutcome = { rtf, firstAudioMs, result: rtf <= TURBO_RTF_MAX ? 'pass' : 'slow' }
  if (save) {
    await saveProbe(save.store, { ...outcome, at: (save.now ?? Date.now)(), appVersion: save.appVersion })
  }
  return outcome
}

export async function saveProbe(store: ProbeStore, rec: ProbeRecord): Promise<void> {
  await store.settings.put({ key: PROBE_KEY, value: rec, updatedAt: Date.now() })
}

export async function loadProbe(store: ProbeStore): Promise<ProbeRecord | null> {
  const v = (await store.settings.get(PROBE_KEY))?.value as Partial<ProbeRecord> | undefined
  if (!v || typeof v !== 'object') return null
  if (typeof v.rtf !== 'number' || typeof v.firstAudioMs !== 'number' || typeof v.at !== 'number') return null
  if (typeof v.appVersion !== 'string' || (v.result !== 'pass' && v.result !== 'slow')) return null
  return { rtf: v.rtf, firstAudioMs: v.firstAudioMs, at: v.at, appVersion: v.appVersion, result: v.result }
}
