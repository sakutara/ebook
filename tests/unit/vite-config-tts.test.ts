// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { workboxOptions } from '../../vite.config'

type RuntimeEntry = {
  urlPattern: (ctx: { url: URL }) => boolean
  handler: string
  options: { cacheName: string; expiration?: { maxEntries?: number } }
}

const MB = 1024 * 1024
const WASM_URL = 'https://ebook.fiddle.vn/assets/sea_g2p_bg-BEZCYXUr.wasm'
const OTHER_WASM_URL = 'https://ebook.fiddle.vn/assets/ort-wasm-simd-threaded-Cpm-ox6i.wasm'

function ttsEngineEntry(): RuntimeEntry {
  const found = (workboxOptions.runtimeCaching as RuntimeEntry[]).find((e) => e.options.cacheName === 'tts-engine')
  if (!found) throw new Error('no runtimeCaching entry named tts-engine')
  return found
}

// Workbox runs the urlPattern functions inside the service worker, where `self` is the worker global.
const globals = globalThis as unknown as { self?: { location: { origin: string } } }
let hadSelf = false
beforeAll(() => {
  hadSelf = 'self' in globals
  globals.self = { location: { origin: 'https://ebook.fiddle.vn' } }
})
afterAll(() => {
  if (!hadSelf) delete globals.self
})

describe('audiobook.hq.offline', () => {
  it('audiobook.hq.offline: the vendored g2p wasm is not in the precache list', () => {
    expect(workboxOptions.globPatterns.some((p) => p.includes('wasm'))).toBe(false)
    expect(workboxOptions.globIgnores).toContain('**/*.wasm')
  })

  it('audiobook.hq.offline: every precached file stays at most 3 MB', () => {
    expect(workboxOptions.maximumFileSizeToCacheInBytes).toBe(3 * MB)
  })

  it('audiobook.hq.offline: tts-engine runtime cache is CacheFirst', () => {
    expect(ttsEngineEntry().handler).toBe('CacheFirst')
  })

  it('audiobook.hq.offline: tts-engine runtime cache matches the vendored sea_g2p wasm only', () => {
    const entry = ttsEngineEntry()
    expect(entry.urlPattern({ url: new URL(WASM_URL) })).toBe(true)
    expect(entry.urlPattern({ url: new URL('https://ebook.fiddle.vn/app/assets/sea_g2p_bg-BEZCYXUr.wasm') })).toBe(true)
    expect(entry.urlPattern({ url: new URL(OTHER_WASM_URL) })).toBe(false)
  })
})
