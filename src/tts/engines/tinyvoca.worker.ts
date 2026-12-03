import * as ort from 'onnxruntime-web/wasm'
import g2p from './vendor/tinyvoca-g2p.js'
import type { SpeakParams } from '../types'

export type ToWorker =
  | { type: 'init'; model: ArrayBuffer; wasm: ArrayBuffer; lexicon: string }
  | { type: 'synth'; id: number; text: string; params: SpeakParams }
  | { type: 'flush' }

export type FromWorker =
  | { type: 'ready' }
  | { type: 'audio'; id: number; samples: Float32Array; sampleRate: number }
  | { type: 'error'; id?: number; message: string }

const SAMPLE_RATE = 24000
let session: ort.InferenceSession | null = null
/** Requests up to this id were dropped by a flush. */
let dropped = -1
let lastId = -1

const post = (m: FromWorker, transfer: Transferable[] = []): void =>
  (self as unknown as { postMessage(m: FromWorker, t: Transferable[]): void }).postMessage(m, transfer)

const ints = (a: number[]): ort.Tensor => new ort.Tensor('int64', BigInt64Array.from(a, (v) => BigInt(v)), [1, a.length])
const float1 = (v: number): ort.Tensor => new ort.Tensor('float32', Float32Array.of(v), [1])

async function init(m: Extract<ToWorker, { type: 'init' }>): Promise<void> {
  // GitHub Pages sends no COOP/COEP headers, so there is no SharedArrayBuffer: one thread.
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmBinary = m.wasm
  g2p.setEnglishLexicon(m.lexicon)
  session = await ort.InferenceSession.create(m.model, {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'basic',
  })
  post({ type: 'ready' })
}

async function synth(id: number, text: string, p: SpeakParams): Promise<void> {
  if (!session) throw new Error('not ready')
  const utt = g2p.phonemize(text)
  const n = utt.phonemeIds.length
  if (n === 0) {
    post({ type: 'audio', id, samples: new Float32Array(0), sampleRate: SAMPLE_RATE })
    return
  }
  const out = await session.run({
    phoneme_ids: ints(utt.phonemeIds),
    tone_ids: ints(utt.toneIds),
    syl_pos: ints(utt.sylPos),
    voice_id: new ort.Tensor('int64', BigInt64Array.of(BigInt(Number(p.voice.split(':')[1]) || 0)), [1]),
    speed: float1(p.rate),
    pitch_shift: float1(p.pitch),
    pause: float1(p.pause),
    stress: new ort.Tensor('float32', Float32Array.from(g2p.stressFeatures(utt, 1)), [1, n, 3]),
  })
  const samples = new Float32Array(out.audio.data as Float32Array)
  let peak = 0
  for (const v of samples) peak = Math.max(peak, Math.abs(v))
  if (peak > 0.98) for (let i = 0; i < samples.length; i++) samples[i] *= 0.98 / peak
  for (const t of Object.values(out)) t.dispose()
  post({ type: 'audio', id, samples, sampleRate: SAMPLE_RATE }, [samples.buffer])
}

// One at a time: a session cannot run two inferences at once.
let chain: Promise<void> = Promise.resolve()

self.onmessage = (e: MessageEvent<ToWorker>): void => {
  const m = e.data
  if (m.type === 'flush') {
    dropped = lastId
    return
  }
  if (m.type === 'synth') lastId = m.id
  chain = chain.then(async () => {
    const id = m.type === 'synth' ? m.id : undefined
    try {
      if (m.type === 'init') await init(m)
      else if (m.id > dropped) await synth(m.id, m.text, m.params)
    } catch (err) {
      post({ type: 'error', id, message: err instanceof Error ? err.message : String(err) })
    }
  })
}
