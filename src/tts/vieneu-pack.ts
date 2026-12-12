import wasmAssetUrl from './engines/vendor/vieneu-tts-web/dist/sea_g2p_bg.wasm?url'
import type { PackState, VieneuFileName } from './hq-types'
import { VIENEU_MANIFEST } from './vieneu-manifest'

/** The port's own cache bucket (its `cacheName`). */
export const VIENEU_CACHE = 'vieneu-pack-v1'
const PARTS_CACHE = 'vieneu-parts-v1'
const ENGINE_CACHE = 'tts-engine'
const MARKER_KEY = 'tts.vieneu.pack'
export const CHUNK_BYTES = 8 * 1024 * 1024
const IN_FLIGHT = 2
const BACKOFF_MS = [1000, 4000, 16000]

export interface VieneuFile {
  name: VieneuFileName
  key: string
  size: number
  sha256: string
}

export const VIENEU_FILES: VieneuFile[] = (Object.keys(VIENEU_MANIFEST) as VieneuFileName[]).map((name) => ({
  name,
  ...VIENEU_MANIFEST[name],
}))
export const VIENEU_BYTES = VIENEU_FILES.reduce((n, f) => n + f.size, 0)

/** Injectable environment (tests). Defaults are the browser's. */
export interface PackDeps {
  fetch?: typeof fetch
  caches?: CacheStorage
  estimate?: () => Promise<{ quota?: number; usage?: number }>
  persist?: () => Promise<boolean>
  isOnline?: () => boolean
  sleep?: (ms: number) => Promise<void>
  files?: VieneuFile[]
  wasmUrl?: string
  store?: PackStore
}

export interface PackStore {
  settings: {
    get(key: string): Promise<{ value?: unknown } | undefined>
    put(row: { key: string; value: unknown; updatedAt: number }): Promise<unknown>
    delete(key: string): Promise<unknown>
  }
}

export function vieneuUrls(r2Base: string): Record<VieneuFileName, string> {
  const base = r2Base.replace(/\/+$/, '')
  const out = {} as Record<VieneuFileName, string>
  for (const f of VIENEU_FILES) out[f.name] = `${base}/${f.key}`
  return out
}

async function getStore(d: PackDeps): Promise<PackStore> {
  if (d.store) return d.store
  return (await import('../db/db')).db as unknown as PackStore
}

const partUrl = (url: string, i: number) => `${url}?part=${i}`
const chunkCount = (size: number) => Math.ceil(size / CHUNK_BYTES)
const chunkLen = (size: number, i: number) => Math.min(CHUNK_BYTES, size - i * CHUNK_BYTES)

function urlsOf(base: string, files: VieneuFile[]): string[] {
  const b = base.replace(/\/+$/, '')
  return files.map((f) => `${b}/${f.key}`)
}

async function hasFile(cache: Cache, url: string, size: number): Promise<boolean> {
  const r = await cache.match(url)
  return !!r && r.headers.get('content-length') === String(size)
}

/** Cheap: the marker plus a headers-only `match` per file; no body is read. */
export async function packState(deps: PackDeps = {}, r2Base = ''): Promise<PackState> {
  const files = deps.files ?? VIENEU_FILES
  const cs = deps.caches ?? caches
  try {
    const marker = (await (await getStore(deps)).settings.get(MARKER_KEY))?.value
    if (marker) {
      const cache = await cs.open(VIENEU_CACHE)
      const urls = r2Base ? urlsOf(r2Base, files) : null
      const keys = urls ? null : (await cache.keys()).map((k) => k.url)
      for (let i = 0; i < files.length; i++) {
        const f = files[i]
        const ok = urls
          ? await hasFile(cache, urls[i], f.size)
          : !!keys?.some((k) => k.endsWith(f.key)) &&
            (await hasFile(cache, keys!.find((k) => k.endsWith(f.key))!, f.size))
        if (!ok) return { s: 'absent' }
      }
      return { s: 'ready' }
    }
    if (await cs.has(PARTS_CACHE)) {
      const parts = await cs.open(PARTS_CACHE)
      const keys = (await parts.keys()).map((k) => k.url)
      if (keys.length > 0) {
        let done = 0
        for (const k of keys) {
          const m = /^(.*)\?part=(\d+)$/.exec(k)
          const f = m && files.find((x) => m[1].endsWith(x.key))
          if (f && m) done += chunkLen(f.size, Number(m[2]))
        }
        return { s: 'paused', done, total: files.reduce((n, f) => n + f.size, 0), why: 'cancelled' }
      }
    }
  } catch {
    /* storage unavailable */
  }
  return { s: 'absent' }
}

class StopError extends Error {
  why: 'offline' | 'cancelled' | 'error' | 'no-space'
  constructor(why: 'offline' | 'cancelled' | 'error' | 'no-space') {
    super(why)
    this.why = why
  }
}

export function downloadVieneu(
  r2Base: string,
  onState: (s: PackState) => void,
  deps: PackDeps = {},
): { cancel(): void; done: Promise<PackState> } {
  const files = deps.files ?? VIENEU_FILES
  const doFetch = deps.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a))
  const cs = deps.caches ?? caches
  const online = deps.isOnline ?? (() => typeof navigator === 'undefined' || navigator.onLine !== false)
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const urls = urlsOf(r2Base, files)
  const total = files.reduce((n, f) => n + f.size, 0)
  const ac = new AbortController()
  let cancelled = false
  let failure: StopError | null = null
  let done = 0

  const emit = () => onState({ s: 'downloading', done, total })
  const check = () => {
    if (cancelled) throw new StopError('cancelled')
    if (failure) throw failure
  }

  async function fetchChunk(url: string, f: VieneuFile, i: number): Promise<Blob> {
    const a = i * CHUNK_BYTES
    const b = a + chunkLen(f.size, i) - 1
    for (let attempt = 0; ; attempt++) {
      check()
      if (!online()) throw new StopError('offline')
      let ok = false
      try {
        const res = await doFetch(url, { headers: { range: `bytes=${a}-${b}` }, signal: ac.signal })
        ok = res.status === 206 && res.headers.get('content-range') === `bytes ${a}-${b}/${f.size}`
        if (ok) {
          const blob = await res.blob()
          if (blob.size === b - a + 1) return blob
        }
      } catch (e) {
        if (cancelled) throw new StopError('cancelled')
        if (e instanceof TypeError) throw new StopError('offline')
      }
      if (attempt >= BACKOFF_MS.length) throw new StopError('error')
      await sleep(BACKOFF_MS[attempt])
    }
  }

  async function sha256Hex(blob: Blob): Promise<string> {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))
    return [...h].map((x) => x.toString(16).padStart(2, '0')).join('')
  }

  async function run(): Promise<PackState> {
    const final = await cs.open(VIENEU_CACHE)
    const parts = await cs.open(PARTS_CACHE)
    // Count what is already there.
    const missing: number[][] = []
    const complete: boolean[] = []
    for (let k = 0; k < files.length; k++) {
      const f = files[k]
      if (await hasFile(final, urls[k], f.size)) {
        done += f.size
        complete.push(true)
        missing.push([])
        continue
      }
      complete.push(false)
      const m: number[] = []
      for (let i = 0; i < chunkCount(f.size); i++) {
        if (await parts.match(partUrl(urls[k], i))) done += chunkLen(f.size, i)
        else m.push(i)
      }
      missing.push(m)
    }
    const est = await (deps.estimate ?? (() => navigator.storage.estimate()))().catch(() => null)
    if (est && (est.quota ?? 0) - (est.usage ?? 0) < (total - done) * 1.3 + 50e6) {
      throw new StopError('no-space')
    }
    emit()
    for (let k = 0; k < files.length; k++) {
      if (complete[k]) continue
      const f = files[k]
      const queue = [...missing[k]]
      const worker = async () => {
        try {
          for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
            const blob = await fetchChunk(urls[k], f, i)
            await parts.put(partUrl(urls[k], i), new Response(blob))
            done += blob.size
            emit()
          }
        } catch (e) {
          failure ??= e instanceof StopError ? e : new StopError('error')
          throw failure
        }
      }
      const results = await Promise.allSettled(Array.from({ length: IN_FLIGHT }, worker))
      const bad = results.find((r) => r.status === 'rejected')
      if (bad) throw failure ?? new StopError('error')
      check()
      const blobs: Blob[] = []
      for (let i = 0; i < chunkCount(f.size); i++) blobs.push(await (await parts.match(partUrl(urls[k], i)))!.blob())
      const whole = new Blob(blobs)
      if (whole.size !== f.size || (await sha256Hex(whole)) !== f.sha256) {
        for (let i = 0; i < chunkCount(f.size); i++) await parts.delete(partUrl(urls[k], i))
        throw new StopError('error')
      }
      await final.put(urls[k], new Response(whole, { headers: { 'content-length': String(f.size) } }))
      for (let i = 0; i < chunkCount(f.size); i++) await parts.delete(partUrl(urls[k], i))
    }
    try {
      await (deps.persist ?? (() => navigator.storage.persist()))()
    } catch {
      /* best effort */
    }
    try {
      const wasm = deps.wasmUrl ?? new URL(wasmAssetUrl, location.href).href
      const res = await doFetch(wasm)
      if (res.ok) await (await cs.open(ENGINE_CACHE)).put(wasm, res)
    } catch {
      /* the runtime warms itself on first use */
    }
    await (await getStore(deps)).settings.put({ key: MARKER_KEY, value: { v: 1, readyAt: Date.now() }, updatedAt: Date.now() })
    return { s: 'ready' }
  }

  const finish = run().then(
    (s) => {
      onState(s)
      return s
    },
    (e): PackState => {
      const why = e instanceof StopError ? e.why : 'error'
      const s: PackState = { s: 'paused', done, total, why: cancelled ? 'cancelled' : why }
      onState(s)
      return s
    },
  )
  return {
    cancel() {
      cancelled = true
      ac.abort()
    },
    done: finish,
  }
}

/** Both caches, the marker and the engine runtime entry. TinyVoca's pack is untouched. */
export async function deleteVieneu(deps: PackDeps = {}): Promise<void> {
  const cs = deps.caches ?? caches
  await Promise.all([cs.delete(VIENEU_CACHE), cs.delete(PARTS_CACHE), cs.delete(ENGINE_CACHE)])
  await (await getStore(deps)).settings.delete(MARKER_KEY)
}
