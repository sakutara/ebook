import type { Engine, EngineName } from '../types'
import { createSystemEngine } from './system'
import { createTinyVoca, type TinyVoca } from './tinyvoca'
import { createFakeVieneu } from './vieneu-fake'
import { createVieneu, type VieneuEngine, type VieneuInit } from './vieneu'

export interface EngineStore {
  engineFor(engine: string): Promise<Engine>
  /** Frees an engine's memory (Turbo holds about 350-500 MB). The next engineFor starts it again. */
  release(engine: EngineName): void
  destroy(): void
}

export interface EngineStoreOptions {
  /**
   * Where the Turbo pack files are (R2 URLs, cache name, prefill choice). Supplied by the pack
   * downloader (vn1-12); without it `engineFor('vieneu')` rejects.
   */
  vieneu?: () => Promise<VieneuInit>
}

export function createEngineStore(opts: EngineStoreOptions = {}): EngineStore {
  let tiny: Promise<TinyVoca> | null = null
  let turbo: Promise<VieneuEngine> | null = null
  let destroyed = false
  const system = createSystemEngine()

  const startTurbo = (): Promise<VieneuEngine> => {
    if (import.meta.env.VITE_TTS_FAKE_VIENEU === '1') return Promise.resolve(createFakeVieneu())
    if (!opts.vieneu) return Promise.reject(new Error('Chưa có gói giọng chất lượng cao'))
    return opts
      .vieneu()
      .then(createVieneu)
      .then((t) => {
        if (destroyed) t.destroy()
        return t
      })
      .catch((e) => {
        turbo = null // the next try starts over
        throw e
      })
  }

  return {
    engineFor(engine) {
      if (engine === 'system') return Promise.resolve(system)
      if (engine === 'vieneu') return (turbo ??= startTurbo())
      tiny ??= createTinyVoca()
        .then((t) => {
          if (destroyed) t.destroy()
          return t
        })
        .catch((e) => {
          tiny = null // the next try starts over
          throw e
        })
      return tiny
    },
    release(engine) {
      if (engine === 'vieneu') {
        void turbo?.then((t) => t.destroy()).catch(() => {})
        turbo = null
      } else if (engine === 'tinyvoca') {
        void tiny?.then((t) => t.destroy()).catch(() => {})
        tiny = null
      }
    },
    destroy() {
      destroyed = true
      system.flush()
      void tiny?.then((t) => t.destroy()).catch(() => {})
      void turbo?.then((t) => t.destroy()).catch(() => {})
      tiny = null
      turbo = null
    },
  }
}
