import type { Engine } from '../types'
import { createSystemEngine } from './system'
import { createTinyVoca, type TinyVoca } from './tinyvoca'

export interface EngineStore {
  engineFor(engine: string): Promise<Engine>
  destroy(): void
}

export function createEngineStore(): EngineStore {
  let tiny: Promise<TinyVoca> | null = null
  let destroyed = false
  const system = createSystemEngine()
  return {
    engineFor(engine) {
      if (engine === 'system') return Promise.resolve(system)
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
    destroy() {
      destroyed = true
      system.flush()
      void tiny?.then((t) => t.destroy()).catch(() => {})
      tiny = null
    },
  }
}
