// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import {
  CHUNK_BYTES,
  VIENEU_BYTES,
  VIENEU_CACHE,
  VIENEU_FILES,
  deleteVieneu,
  downloadVieneu,
  packState,
  vieneuUrls,
  type PackDeps,
} from '../../src/tts/vieneu-pack'
import type { PackState } from '../../src/tts/hq-types'

const MiB = 1024 * 1024
const BASE = 'https://r2.test'

class FakeCache {
  m = new Map<string, Response>()
  async match(u: string) {
    const r = this.m.get(u)
    return r ? r.clone() : undefined
  }
  async put(u: string, r: Response) {
    this.m.set(u, r)
  }
  async delete(u: string) {
    return this.m.delete(u)
  }
  async keys() {
    return [...this.m.keys()].map((url) => ({ url }) as Request)
  }
}
class FakeCaches {
  c = new Map<string, FakeCache>()
  async open(n: string) {
    if (!this.c.has(n)) this.c.set(n, new FakeCache())
    return this.c.get(n)!
  }
  async delete(n: string) {
    return this.c.delete(n)
  }
  async has(n: string) {
    return this.c.has(n)
  }
}

const hex = async (b: Uint8Array) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('')

async function setup(opts: { sizes?: number[] } = {}) {
  const sizes = opts.sizes ?? [20 * MiB, 1000]
  const names = ['dictionary', 'heads'] as const
  const data = sizes.map((n, i) => {
    const d = new Uint8Array(n)
    for (let k = 0; k < n; k += 4099) d[k] = (k + i) % 251
    return d
  })
  const files = await Promise.all(
    sizes.map(async (size, i) => ({ name: names[i] as never, key: `tts/vieneu-v1/f${i}.bin`, size, sha256: await hex(data[i]) })),
  )
  const caches = new FakeCaches()
  const settings = new Map<string, unknown>()
  const log: { url: string; range: string }[] = []
  let inflight = 0
  let maxInflight = 0
  const behave: { fetch?: (url: string, range: string, n: number) => Response | Promise<Response> | 'throw' } = {}
  let n = 0
  const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
    const range = new Headers(init?.headers).get('range') ?? ''
    if (url.endsWith('.wasm')) return new Response(new Uint8Array(3))
    log.push({ url, range })
    n++
    if (behave.fetch) {
      const r = behave.fetch(url, range, n)
      if (r === 'throw') throw new TypeError('network')
      if (r) return r
    }
    inflight++
    maxInflight = Math.max(maxInflight, inflight)
    await new Promise((r) => setTimeout(r, 2))
    inflight--
    const idx = files.findIndex((f) => url.endsWith(f.key))
    const [a, b] = range.replace('bytes=', '').split('-').map(Number)
    return new Response(data[idx].slice(a, b + 1), {
      status: 206,
      headers: { 'content-range': `bytes ${a}-${b}/${files[idx].size}` },
    })
  })
  const sleeps: number[] = []
  const persist = vi.fn(async () => true)
  const deps: PackDeps = {
    fetch: fetchFn as never,
    caches: caches as never,
    estimate: async () => ({ quota: 10_000 * MiB, usage: 0 }),
    persist,
    isOnline: () => true,
    sleep: async (ms) => {
      sleeps.push(ms)
    },
    files,
    store: {
      settings: {
        get: async (k: string) => (settings.has(k) ? { value: settings.get(k) } : undefined),
        put: async (r: { key: string; value: unknown }) => void settings.set(r.key, r.value),
        delete: async (k: string) => void settings.delete(k),
      },
    },
    wasmUrl: 'https://app.test/sea_g2p_bg.wasm',
  }
  const states: PackState[] = []
  const run = () => downloadVieneu(BASE, (s) => states.push(s), deps)
  return { deps, files, data, caches, settings, log, sleeps, persist, states, run, behave, maxInflight: () => maxInflight, fetchFn }
}

describe('constants', () => {
  it('audiobook.hq.download: manifest totals and chunk size', () => {
    expect(CHUNK_BYTES).toBe(8 * MiB)
    expect(VIENEU_FILES.reduce((s, f) => s + f.size, 0)).toBe(VIENEU_BYTES)
    expect(VIENEU_BYTES).toBe(271_806_804)
    expect(Object.keys(vieneuUrls(BASE))).toHaveLength(8)
  })
})

describe('download', () => {
  it('audiobook.hq.download: 8 MiB ranged chunks, 2 in flight, assembles exact size, persists, warms, writes marker', async () => {
    const t = await setup()
    const h = t.run()
    const end = await h.done
    expect(end).toEqual({ s: 'ready' })
    expect(t.log.map((l) => l.range)).toEqual(
      expect.arrayContaining([`bytes=0-${8 * MiB - 1}`, `bytes=${8 * MiB}-${16 * MiB - 1}`, `bytes=${16 * MiB}-${20 * MiB - 1}`, 'bytes=0-999']),
    )
    expect(t.log).toHaveLength(4)
    expect(t.maxInflight()).toBeLessThanOrEqual(2)
    expect(t.maxInflight()).toBe(2)
    const c = await t.caches.open(VIENEU_CACHE)
    const r = await c.match(`${BASE}/${t.files[0].key}`)
    expect((await r!.arrayBuffer()).byteLength).toBe(20 * MiB)
    expect(r!.headers.get('content-length')).toBe(String(20 * MiB))
    expect(t.persist).toHaveBeenCalled()
    expect(await t.caches.has('tts-engine')).toBe(true)
    expect(t.settings.get('tts.vieneu.pack')).toMatchObject({ v: 1 })
    expect(await t.caches.has('vieneu-parts-v1')).toBe(true)
    expect((await (await t.caches.open('vieneu-parts-v1')).keys()).length).toBe(0)
    expect(t.states.some((s) => s.s === 'downloading')).toBe(true)
    expect(await packState(t.deps)).toEqual({ s: 'ready' })
  })

  it('audiobook.hq.download: a 200 or mismatching Content-Range counts as an error', async () => {
    const t = await setup({ sizes: [1000, 10] })
    t.behave.fetch = () => new Response(new Uint8Array(1000), { status: 200 })
    expect(await t.run().done).toMatchObject({ s: 'paused', why: 'error' })
    const t2 = await setup({ sizes: [1000, 10] })
    t2.behave.fetch = () =>
      new Response(new Uint8Array(1000), { status: 206, headers: { 'content-range': 'bytes 0-999/5000' } })
    expect(await t2.run().done).toMatchObject({ s: 'paused', why: 'error' })
  })

  it('audiobook.hq.download: backoff 1 s, 4 s, 16 s then paused/error', async () => {
    const t = await setup({ sizes: [1000, 10] })
    t.behave.fetch = () => new Response('x', { status: 503 })
    const end = await t.run().done
    expect(t.sleeps).toEqual([1000, 4000, 16000])
    expect(end).toMatchObject({ s: 'paused', why: 'error' })
  })

  it('audiobook.hq.offline: a cut (TypeError) pauses offline and resumes at the chunk', async () => {
    const t = await setup()
    t.behave.fetch = (_u, range, n) => (n >= 3 ? 'throw' : (undefined as never))
    const end = await t.run().done
    expect(end).toMatchObject({ s: 'paused', why: 'offline' })
    const parts = await (await t.caches.open('vieneu-parts-v1')).keys()
    expect(parts.length).toBe(2)
    expect(await packState(t.deps)).toMatchObject({ s: 'paused' })
    t.behave.fetch = undefined
    t.log.length = 0
    expect(await t.run().done).toEqual({ s: 'ready' })
    expect(t.log).toHaveLength(2)
  })

  it('audiobook.hq.offline: navigator offline gives paused/offline without fetching', async () => {
    const t = await setup()
    t.deps.isOnline = () => false
    expect(await t.run().done).toMatchObject({ s: 'paused', why: 'offline' })
    expect(t.log).toHaveLength(0)
  })

  it('audiobook.hq.resync: resumes at the first missing chunk after a failure', async () => {
    const t = await setup()
    t.behave.fetch = (_u, range) => (range.startsWith(`bytes=${8 * MiB}-`) ? new Response('x', { status: 500 }) : (undefined as never))
    expect(await t.run().done).toMatchObject({ s: 'paused', why: 'error' })
    t.behave.fetch = undefined
    t.log.length = 0
    expect(await t.run().done).toEqual({ s: 'ready' })
    expect(t.log.map((l) => l.range)).not.toContain(`bytes=0-${8 * MiB - 1}`)
  })

  it('audiobook.hq.download: no-space check quota - usage >= remaining x 1.3 + 50 MB', async () => {
    const t = await setup({ sizes: [100 * MiB, 10] })
    const need = (100 * MiB + 10) * 1.3 + 50e6
    t.deps.estimate = async () => ({ quota: need - 1, usage: 0 })
    expect(await t.run().done).toMatchObject({ s: 'paused', why: 'no-space' })
    expect(t.log).toHaveLength(0)
    t.deps.estimate = async () => ({ quota: need + 1, usage: 0 })
    t.behave.fetch = () => new Response('x', { status: 500 })
    expect(await t.run().done).toMatchObject({ why: 'error' })
  })

  it('audiobook.hq.download.integrity: sha mismatch drops that file chunks and errors', async () => {
    const t = await setup({ sizes: [1000, 10] })
    t.files[0].sha256 = '0'.repeat(64)
    const end = await t.run().done
    expect(end).toMatchObject({ s: 'paused', why: 'error' })
    const parts = await (await t.caches.open('vieneu-parts-v1')).keys()
    expect(parts.filter((k) => k.url.includes('f0.bin'))).toHaveLength(0)
    expect(await (await t.caches.open(VIENEU_CACHE)).match(`${BASE}/${t.files[0].key}`)).toBeUndefined()
    expect(t.settings.has('tts.vieneu.pack')).toBe(false)
  })

  it('audiobook.hq.download: cancel pauses as cancelled', async () => {
    const t = await setup()
    const h = t.run()
    h.cancel()
    expect(await h.done).toMatchObject({ s: 'paused', why: 'cancelled' })
  })
})

describe('state and delete', () => {
  it('audiobook.hq.offline: packState is absent with no marker and does not read bodies', async () => {
    const t = await setup()
    expect(await packState(t.deps)).toEqual({ s: 'absent' })
    await t.run().done
    const c = await t.caches.open(VIENEU_CACHE)
    const spy = vi.spyOn(Response.prototype, 'arrayBuffer')
    expect(await packState(t.deps)).toEqual({ s: 'ready' })
    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
    await c.delete(`${BASE}/${t.files[1].key}`)
    expect(await packState(t.deps)).toEqual({ s: 'absent' })
  })

  it('audiobook.hq.delete: clears both caches, marker and tts-engine, leaves TinyVoca', async () => {
    const t = await setup({ sizes: [1000, 10] })
    await t.run().done
    const tiny = await t.caches.open('tts-voice-pack')
    await tiny.put('x', new Response('1'))
    await deleteVieneu(t.deps)
    expect(await t.caches.has(VIENEU_CACHE)).toBe(false)
    expect(await t.caches.has('vieneu-parts-v1')).toBe(false)
    expect(await t.caches.has('tts-engine')).toBe(false)
    expect(t.settings.has('tts.vieneu.pack')).toBe(false)
    expect(await t.caches.has('tts-voice-pack')).toBe(true)
    expect(await packState(t.deps)).toEqual({ s: 'absent' })
  })
})
