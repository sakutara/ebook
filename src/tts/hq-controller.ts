import type { AppDB } from '../db/db'
import type { EngineStore } from './engines'
import type { VieneuEngine } from './engines/vieneu'
import { hqOffered, isBetaDevice } from './hq-beta'
import type { Gate, PackState } from './hq-types'
import type { VoiceCatalogRepo } from './voice-catalog-repo'
import { deleteVieneu, downloadVieneu, packState } from './vieneu-pack'
import {
  loadProbe,
  predictedSlow,
  probe,
  saveProbe,
  shouldProbe,
  staticGate,
  type ProbeOutcome,
  type ProbeRecord,
} from './vieneu-probe'

/** settings key written by the player: TinyVoca's real-time factor on this device. */
export const TINY_RTF_KEY = 'tts.tiny.rtf'

/** What the UI shows for the high-quality voice. */
export type HqSnapshot =
  | { kind: 'hidden'; metered: boolean }
  | { kind: 'offer'; metered: boolean }
  | { kind: 'loading'; metered: boolean; done: number; total: number }
  | { kind: 'paused'; metered: boolean; done: number; total: number; why: 'offline' | 'cancelled' | 'error' | 'no-space' }
  | { kind: 'checking'; metered: boolean }
  | { kind: 'ready'; metered: boolean }
  | { kind: 'weak'; metered: boolean; why: 'unsupported' | 'memory' | 'slow' }
  | { kind: 'weak-after-probe'; metered: boolean }

export interface HqDeps {
  r2Base: string
  appVersion: string
  /** The app's existing metered-connection helper (passed in, not copied). */
  metered: () => boolean
  rollout: () => Promise<'beta' | 'on' | undefined>
  isBeta: () => Promise<boolean>
  gate: () => Gate
  tinyRtf: () => Promise<number | null>
  packState: () => Promise<PackState>
  download: (r2Base: string, onState: (s: PackState) => void) => { cancel(): void; done: Promise<PackState> }
  deletePack: () => Promise<void>
  loadProbe: () => Promise<ProbeRecord | null>
  saveProbe: (r: ProbeRecord) => Promise<void>
  runProbe: (engine: VieneuEngine) => Promise<ProbeOutcome>
  engine: () => Promise<VieneuEngine>
  release: () => void
  now: () => number
}

export interface HqController {
  subscribe(fn: () => void): () => void
  getSnapshot(): HqSnapshot
  /** Reads rollout, device, pack and probe record, and sets the first state. */
  init(): Promise<void>
  /** "Tải ngay" / "Tiếp tục tải". */
  accept(): void
  cancel(): void
  /** "Để sau": hidden for this session. */
  later(): void
  /** "Thử lại": probe again. */
  retry(): Promise<void>
  /** Deletes the pack. */
  remove(): Promise<void>
  destroy(): void
}

export function createHqController(d: HqDeps): HqController {
  const listeners = new Set<() => void>()
  let snap: HqSnapshot = { kind: 'hidden', metered: false }
  let dismissed = false
  let job: { cancel(): void } | null = null
  let destroyed = false

  const set = (s: DistributiveOmit<HqSnapshot, 'metered'>) => {
    snap = { ...s, metered: d.metered() } as HqSnapshot
    for (const l of [...listeners]) l()
  }

  async function runProbe(force: boolean): Promise<void> {
    const stored = await d.loadProbe()
    if (!shouldProbe(stored, d.appVersion, force) && stored) {
      set({ kind: stored.result === 'pass' ? 'ready' : 'weak-after-probe' })
      return
    }
    set({ kind: 'checking' })
    try {
      const out = await d.runProbe(await d.engine())
      await d.saveProbe({ ...out, at: d.now(), appVersion: d.appVersion })
      if (destroyed) return
      if (out.result === 'pass') set({ kind: 'ready' })
      else {
        d.release()
        set({ kind: 'weak-after-probe' })
      }
    } catch {
      d.release()
      if (!destroyed) set({ kind: 'weak-after-probe' })
    }
  }

  function startDownload() {
    const h = d.download(d.r2Base, (s) => {
      if (s.s === 'downloading') set({ kind: 'loading', done: s.done, total: s.total })
    })
    job = h
    set({ kind: 'loading', done: 0, total: 0 })
    void h.done.then(async (s) => {
      if (job !== h || destroyed) return
      job = null
      if (s.s === 'ready') await runProbe(true)
      else if (s.s === 'paused') set({ kind: 'paused', done: s.done, total: s.total, why: s.why })
      else set({ kind: 'offer' })
    })
  }

  return {
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    getSnapshot: () => snap,
    async init() {
      if (!hqOffered(await d.rollout(), await d.isBeta())) return set({ kind: 'hidden' })
      const gate = d.gate()
      if (!gate.ok) return set({ kind: 'weak', why: gate.why })
      const pack = await d.packState()
      if (pack.s === 'ready') return runProbe(false)
      if (pack.s === 'paused') return set({ kind: 'paused', done: pack.done, total: pack.total, why: pack.why })
      if (predictedSlow(await d.tinyRtf())) return set({ kind: 'weak', why: 'slow' })
      set({ kind: dismissed ? 'hidden' : 'offer' })
    },
    accept() {
      if (snap.kind === 'offer' || snap.kind === 'paused') startDownload()
    },
    cancel() {
      job?.cancel()
    },
    later() {
      dismissed = true
      set({ kind: 'hidden' })
    },
    retry: () => runProbe(true),
    async remove() {
      d.release()
      await d.deletePack()
      await this.init()
    },
    destroy() {
      destroyed = true
      job?.cancel()
      listeners.clear()
    },
  }
}

type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never

/** Wires the real pack, probe, catalog and engine store into the controller. */
export function createHqDeps(o: {
  db: AppDB
  engines: EngineStore
  catalog: VoiceCatalogRepo
  r2Base: string
  appVersion: string
  metered: () => boolean
}): HqDeps {
  const { db } = o
  return {
    r2Base: o.r2Base,
    appVersion: o.appVersion,
    metered: o.metered,
    rollout: async () => {
      // Pick up a newer catalog first (10-minute freshness; offline or 404 keeps the stored one), but never wait long.
      await Promise.race([o.catalog.refresh().catch(() => {}), new Promise<void>((r) => setTimeout(r, 3000))])
      return (await o.catalog.current()).rollout
    },
    isBeta: () => isBetaDevice(db),
    gate: () => staticGate(),
    tinyRtf: async () => {
      const v = (await db.settings.get(TINY_RTF_KEY))?.value
      return typeof v === 'number' ? v : null
    },
    packState: () => packState({}, o.r2Base),
    download: (base, onState) => downloadVieneu(base, onState),
    deletePack: () => deleteVieneu(),
    loadProbe: () => loadProbe(db),
    saveProbe: (r) => saveProbe(db, r),
    runProbe: (e) => probe(e),
    engine: async () => (await o.engines.engineFor('vieneu')) as VieneuEngine,
    release: () => o.engines.release('vieneu'),
    now: Date.now,
  }
}

