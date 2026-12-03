import type { BufferEngine, Pcm, SpeakParams, Voice } from '../types'
import { readPack } from '../voice-pack'
import type { FromWorker, ToWorker } from './tinyvoca.worker'

export const TINYVOCA_VOICES: Voice[] = [
  { id: 'tinyvoca:1', name: 'Quỳnh Anh', description: 'Nữ miền Bắc, giọng kể chuyện', engine: 'tinyvoca' },
  { id: 'tinyvoca:2', name: 'Trúc Ly', description: 'Nữ miền Bắc, trẻ và nhanh', engine: 'tinyvoca' },
  { id: 'tinyvoca:0', name: 'Mai Anh', description: 'Nữ miền Bắc, giọng đọc tin', engine: 'tinyvoca' },
]

export class Flushed extends Error {}

export interface TinyVoca extends BufferEngine {
  destroy(): void
}

/** Starts the worker and loads the model (about two seconds on a laptop). Needs the voice pack. */
export async function createTinyVoca(): Promise<TinyVoca> {
  const pack = await readPack()
  const worker = new Worker(new URL('./tinyvoca.worker.ts', import.meta.url), { type: 'module' })
  const send = (m: ToWorker, t: Transferable[] = []): void => worker.postMessage(m, t)
  const waiting = new Map<number, { resolve: (p: Pcm) => void; reject: (e: Error) => void }>()
  let nextId = 0
  let dead: Error | null = null

  const failAll = (e: Error): void => {
    for (const w of waiting.values()) w.reject(e)
    waiting.clear()
  }

  await new Promise<void>((resolve, reject) => {
    worker.onerror = (e) => {
      dead = new Error(e.message || 'Bộ đọc không khởi động được')
      reject(dead)
      failAll(dead)
    }
    worker.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data
      if (m.type === 'ready') resolve()
      else if (m.type === 'audio') {
        waiting.get(m.id)?.resolve({ samples: m.samples, sampleRate: m.sampleRate })
        waiting.delete(m.id)
      } else if (m.id === undefined) reject(new Error(m.message))
      else {
        waiting.get(m.id)?.reject(new Error(m.message))
        waiting.delete(m.id)
      }
    }
    send({ type: 'init', ...pack }, [pack.model, pack.wasm])
  }).catch((e) => {
    worker.terminate()
    throw e
  })

  return {
    kind: 'buffer',
    synth(text: string, params: SpeakParams): Promise<Pcm> {
      if (dead) return Promise.reject(dead)
      const id = nextId++
      return new Promise((resolve, reject) => {
        waiting.set(id, { resolve, reject })
        send({ type: 'synth', id, text, params })
      })
    },
    flush() {
      send({ type: 'flush' })
      failAll(new Flushed())
    },
    destroy() {
      worker.terminate()
      failAll(new Flushed())
    },
  }
}
