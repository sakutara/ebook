import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'

/**
 * Files the built-in voices need, kept in Cache Storage. Downloaded only when a reader asks,
 * so they are not part of the service worker's precache.
 */
const CACHE = 'tts-voice-pack'
const BASE = import.meta.env.BASE_URL

interface PackFile {
  key: 'model' | 'lexicon' | 'wasm'
  url: string
  bytes: number
  /** Exact size expected; a wrong page served in its place (SPA fallback) is refused. */
  exact: boolean
}

const FILES: PackFile[] = [
  { key: 'model', url: `${BASE}tts/tiny-voca-vi-0.2.2.onnx`, bytes: 14328012, exact: true },
  { key: 'lexicon', url: `${BASE}tts/en-lexicon-0.2.2.txt`, bytes: 750522, exact: true },
  { key: 'wasm', url: ortWasmUrl, bytes: 13479978, exact: false },
]

export const PACK_BYTES = FILES.reduce((n, f) => n + f.bytes, 0)

const abs = (url: string): string => new URL(url, location.href).href

export async function packReady(): Promise<boolean> {
  if (typeof caches === 'undefined') return false
  try {
    const cache = await caches.open(CACHE)
    const hits = await Promise.all(FILES.map((f) => cache.match(abs(f.url))))
    return hits.every(Boolean)
  } catch {
    return false
  }
}

async function fetchFile(f: PackFile, onBytes: (n: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const res = await fetch(abs(f.url))
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
  const parts: Uint8Array<ArrayBuffer>[] = []
  const reader = res.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    onBytes(value.length)
  }
  const data = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    data.set(p, at)
    at += p.length
  }
  const wrongWasm = f.key === 'wasm' && !(data[0] === 0 && data[1] === 0x61 && data[2] === 0x73 && data[3] === 0x6d)
  if ((f.exact && data.length !== f.bytes) || wrongWasm) throw new Error('Tệp giọng đọc tải về không đúng')
  return data
}

let running: Promise<void> | null = null
const listeners = new Set<(fraction: number) => void>()

/** Downloads what is missing. Concurrent callers share one download. */
export function downloadPack(onProgress?: (fraction: number) => void): Promise<void> {
  if (onProgress) listeners.add(onProgress)
  running ??= (async () => {
    const cache = await caches.open(CACHE)
    let got = 0
    const add = (n: number): void => {
      got += n
      for (const cb of listeners) cb(Math.min(1, got / PACK_BYTES))
    }
    for (const f of FILES) {
      const key = abs(f.url)
      if (await cache.match(key)) {
        add(f.bytes)
        continue
      }
      const data = await fetchFile(f, add)
      await cache.put(key, new Response(data, { headers: { 'content-type': 'application/octet-stream' } }))
    }
    // Files of an older version are no longer reachable: free their space.
    const wanted = new Set(FILES.map((f) => abs(f.url)))
    for (const req of await cache.keys()) if (!wanted.has(req.url)) await cache.delete(req)
    await navigator.storage?.persist?.().catch(() => false)
  })().finally(() => {
    running = null
    listeners.clear()
  })
  return running
}

export async function deletePack(): Promise<void> {
  await caches.delete(CACHE)
}

export async function readPack(): Promise<{ model: ArrayBuffer; wasm: ArrayBuffer; lexicon: string }> {
  const cache = await caches.open(CACHE)
  const get = async (key: PackFile['key']): Promise<Response> => {
    const f = FILES.find((x) => x.key === key) as PackFile
    const res = await cache.match(abs(f.url))
    if (!res) throw new Error('Chưa tải giọng đọc')
    return res
  }
  const [model, wasm, lexicon] = await Promise.all([
    get('model').then((r) => r.arrayBuffer()),
    get('wasm').then((r) => r.arrayBuffer()),
    get('lexicon').then((r) => r.text()),
  ])
  return { model, wasm, lexicon }
}
