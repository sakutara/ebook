import type { VieneuFileName } from '../hq-types'
import type { BufferEngine, Pcm, SpeakParams } from '../types'
import { BUILTIN_VOICE_CATALOG } from '../voice-catalog-default'
import type { VoiceCatalog } from '../voice-catalog'
import { Flushed } from './tinyvoca'
import { VieneuTTS } from './vendor/vieneu-tts-web/dist/index.js'

/** The engine broke (worker error, failed load, out of memory); the player falls back. */
export class EngineFailure extends Error {
  readonly kind = 'crash'
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'EngineFailure'
  }
}

export interface VieneuSynthOptions {
  /** Each piece of audio as soon as it is generated (first-audio latency). */
  onPiece?: (pcm: Pcm) => void
  signal?: AbortSignal
}

export interface VieneuEngine extends BufferEngine {
  synth(text: string, p: SpeakParams, opt?: VieneuSynthOptions): Promise<Pcm>
  /** Seconds of compute per second of audio over the last sentences; null before the first. */
  rtf(): number | null
  destroy(): void
}

export interface VieneuInit {
  /** R2 URLs of the pack files (from vieneu-pack.ts). */
  files: Record<VieneuFileName, string>
  /** Cache API bucket the pack lives in (VIENEU_CACHE). */
  cacheName: string
  /** False on coarse-pointer devices unless deviceMemory >= 6. */
  prefillWorker: boolean
  /** Voice catalog for id to preset lookup; defaults to the built-in one. */
  catalog?: () => VoiceCatalog
}

const SAMPLE_RATE = 48000
const RTF_WINDOW = 5

function isAbort(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { name?: unknown }).name === 'AbortError'
}

function toFailure(e: unknown): EngineFailure {
  if (e instanceof EngineFailure) return e
  const msg = e instanceof Error ? e.message : String(e)
  const oom = e instanceof RangeError || /out of memory/i.test(msg)
  return new EngineFailure(oom ? 'Hết bộ nhớ khi đọc' : msg || 'Bộ đọc gặp lỗi', { cause: e })
}

/** Loads the Turbo model in its own worker. Needs the downloaded pack. */
export async function createVieneu(o: VieneuInit): Promise<VieneuEngine> {
  const tts = new VieneuTTS({ files: o.files, cacheName: o.cacheName, prefillWorker: o.prefillWorker })
  try {
    await tts.load()
  } catch (e) {
    tts.dispose()
    throw toFailure(e)
  }

  const inflight = new Set<AbortController>()
  const samples: { compute: number; audio: number }[] = [] // the last sentences

  const presetOf = (voice: string): string => {
    const cat = o.catalog?.() ?? BUILTIN_VOICE_CATALOG
    const id = voice.startsWith('vieneu:') ? voice.slice('vieneu:'.length) : voice
    const entry = cat.voices.find((v) => v.id === id) ?? cat.voices.find((v) => v.id === cat.narrators.default)
    return entry?.preset ?? ''
  }

  return {
    kind: 'buffer',
    async synth(text, p, opt) {
      const ctl = new AbortController()
      inflight.add(ctl)
      const outer = opt?.signal
      const onOuter = (): void => ctl.abort()
      if (outer?.aborted) ctl.abort()
      else outer?.addEventListener('abort', onOuter, { once: true })
      const t0 = performance.now()
      try {
        const sp = await tts.synthesize(text, {
          voice: presetOf(p.voice) || undefined,
          signal: ctl.signal,
          onAudio: opt?.onPiece ? (a) => opt.onPiece!({ samples: a, sampleRate: SAMPLE_RATE }) : undefined,
        })
        const secs = sp.audio.length / sp.sampleRate
        if (secs > 0) {
          // The port's own time for this sentence (not the wait behind earlier ones, nor pacing).
          const st = sp.stats as { ms?: number; idleMs?: number } | undefined
          const ms = typeof st?.ms === 'number' ? st.ms - (st.idleMs ?? 0) : performance.now() - t0
          samples.push({ compute: ms / 1000, audio: secs })
          if (samples.length > RTF_WINDOW) samples.shift()
        }
        return { samples: sp.audio, sampleRate: sp.sampleRate }
      } catch (e) {
        if (ctl.signal.aborted || isAbort(e)) throw new Flushed()
        throw toFailure(e)
      } finally {
        inflight.delete(ctl)
        outer?.removeEventListener('abort', onOuter)
      }
    },
    flush() {
      for (const c of inflight) c.abort()
    },
    rtf() {
      if (!samples.length) return null
      // Weighted by audio length, so one short sentence's fixed cost does not dominate.
      const c = samples.reduce((n, x) => n + x.compute, 0)
      const a = samples.reduce((n, x) => n + x.audio, 0)
      return a > 0 ? c / a : null
    },
    destroy() {
      for (const c of inflight) c.abort()
      tts.dispose()
    },
  }
}
