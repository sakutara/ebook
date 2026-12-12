import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// main.tsx runs app side effects on import (render, sync engine, PWA, catalog). Those modules
// are replaced here; the router, site stats, site queue and Dexie db stay real.
const cfg = vi.hoisted(() => ({ r2: null as { baseUrl: string } | null }))

vi.mock('../../src/polyfills', () => ({}))
vi.mock('../../src/styles/app.css', () => ({}))
vi.mock('../../src/app', () => ({ App: () => null }))
vi.mock('../../src/config', () => ({
  getR2Config: () => cfg.r2,
  getDonateConfig: () => null,
  getReportFormConfig: () => null,
  getRequestFormConfig: () => null,
}))
vi.mock('../../src/sync/form-adapter', () => ({
  createErrorReportAdapter: () => ({}),
  createFormAdapter: () => ({}),
  createRoutingAdapter: () => ({}),
}))
vi.mock('../../src/sync/adapters', () => ({ localOnlyAdapter: {} }))
vi.mock('../../src/sync/sync-engine', () => ({
  createSyncEngine: () => ({ start: () => {}, flush: () => Promise.resolve() }),
}))
vi.mock('../../src/stats/listen-queue', () => ({ createListenQueue: () => ({ start: () => {} }) }))
vi.mock('../../src/ui/reader/useListen', () => ({ setListenQueue: () => {}, setHqController: () => {} }))
vi.mock('../../src/tts/hq-instance', () => ({ getHqController: () => ({}) }))
vi.mock('../../src/pwa', () => ({ initPWA: () => {} }))
vi.mock('../../src/services', () => ({
  getServices: () => ({ db: null, cacheDeps: {}, catalogSync: { start: () => Promise.resolve() } }),
}))
vi.mock('../../src/ui/reader/ReaderPage', () => ({ ReaderPage: () => null }))
vi.mock('../../src/ui/request/RequestPage', () => ({ RequestPage: () => null }))
vi.mock('../../src/ui/library/LibraryPage', () => ({ LibraryPage: () => null }))
vi.mock('../../src/ui/settings/SettingsPage', () => ({ SettingsPage: () => null }))
vi.mock('../../src/ui/toast-store', () => ({ showToast: () => {} }))

type Recorded = [EventTarget, string, EventListenerOrEventListenerObject]
let added: Recorded[] = []
const spies: { mockRestore(): void }[] = []

/** Records every listener main.tsx adds to the global targets, so each test can remove them. */
function recordOn(target: EventTarget): void {
  const orig = target.addEventListener.bind(target)
  const spy = vi.spyOn(target, 'addEventListener').mockImplementation((type, listener, opts) => {
    if (listener) added.push([target, type, listener])
    orig(type, listener, opts)
  })
  spies.push(spy)
}

beforeEach(() => {
  added = []
  recordOn(window)
  if (globalThis !== window) recordOn(globalThis as unknown as EventTarget)
  recordOn(document)
  const div = document.createElement('div')
  div.id = 'app'
  document.body.appendChild(div)
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })))
  Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: vi.fn(() => true) })
})

afterEach(() => {
  dropListeners()
  for (const spy of spies.splice(0)) spy.mockRestore()
  vi.unstubAllGlobals()
  delete (navigator as unknown as { sendBeacon?: unknown }).sendBeacon
  delete (document as unknown as { visibilityState?: unknown }).visibilityState
  document.getElementById('app')?.remove()
  history.replaceState(null, '', '#/')
  cfg.r2 = null
})

/** Removes the listeners the previous main.tsx load added, so stale recorders cannot count. */
function dropListeners(): void {
  for (const [t, type, l] of added) t.removeEventListener(type, l)
  added = []
}

/** Fresh module graph, then main.tsx imported as the app would load it. */
async function boot(hash: string, r2: boolean) {
  dropListeners()
  vi.resetModules()
  cfg.r2 = r2 ? { baseUrl: 'https://r2.test' } : null
  history.replaceState(null, '', hash)
  const { db } = await import('../../src/db/db')
  await db.siteQueue.clear()
  await db.settings.clear()
  await import('../../src/main')
  const { siteStats } = await import('../../src/stats/site-stats')
  return { db, siteStats }
}

/** The pv rows only; touch() also writes user.* flag rows to the same queue. */
async function pvRows(db: { siteQueue: { toArray(): Promise<{ event: string; dim: string; n: number }[]> } }) {
  return (await db.siteQueue.toArray()).filter((r) => r.event === 'pv')
}

const tick = () => new Promise((r) => setTimeout(r, 20))

describe('site-analytics main.tsx wiring', () => {
  it('site-analytics.pv.shared-link: a #/truyen/<slug> start counts exactly one pv book', async () => {
    const { db } = await boot('#/truyen/abc-slug', true)
    await vi.waitFor(async () => {
      const rows = await pvRows(db)
      expect(rows.map((r) => [r.event, r.dim, r.n])).toEqual([['pv', 'book', 1]])
    })
    await tick()
    const rows = await pvRows(db)
    expect(rows.map((r) => [r.event, r.dim, r.n])).toEqual([['pv', 'book', 1]])
  })

  it('site-analytics.pv.flow: each route change counts once, duplicate popstate and hashchange are ignored', async () => {
    const { db } = await boot('#/', true)
    await vi.waitFor(async () => {
      const rows = await pvRows(db)
      expect(rows.map((r) => [r.dim, r.n])).toEqual([['library', 1]])
    })
    history.pushState(null, '', '#/read/abc')
    window.dispatchEvent(new PopStateEvent('popstate'))
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    history.pushState(null, '', '#/')
    window.dispatchEvent(new PopStateEvent('popstate'))
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    await vi.waitFor(async () => {
      const pv = (await pvRows(db)).map((r) => [r.dim, r.n]).sort()
      expect(pv).toEqual([
        ['library', 2],
        ['read', 1],
      ])
    })
  })

  it('site-analytics.pv.flow: without R2 nothing is queued', async () => {
    // Control: with R2 the same start queues a pv row, so the empty result below is not vacuous.
    const control = await boot('#/', true)
    await vi.waitFor(async () => {
      expect((await pvRows(control.db)).length).toBe(1)
    })
    await tick()
    // Fresh network stubs, so calls made by the control load do not count.
    const fetchMock = vi.fn(async () => new Response(null, { status: 503 }))
    vi.stubGlobal('fetch', fetchMock)
    const beacon = vi.fn(() => true)
    Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: beacon })
    const { db } = await boot('#/', false)
    window.dispatchEvent(new ErrorEvent('error', { message: 'boom' }))
    window.dispatchEvent(new Event('unhandledrejection'))
    history.pushState(null, '', '#/read/abc')
    window.dispatchEvent(new PopStateEvent('popstate'))
    window.dispatchEvent(new Event('pagehide'))
    await tick()
    expect(await db.siteQueue.count()).toBe(0)
    expect(await db.settings.count()).toBe(0)
    expect(beacon).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('site-analytics.app-error.cap: 25 uncaught errors queue app.error 20 with no error text', async () => {
    const { db } = await boot('#/', true)
    for (let i = 0; i < 15; i++) window.dispatchEvent(new ErrorEvent('error', { message: 'secret text' }))
    for (let i = 0; i < 10; i++) window.dispatchEvent(new Event('unhandledrejection'))
    await vi.waitFor(async () => {
      const row = (await db.siteQueue.toArray()).find((r) => r.event === 'app.error')
      expect(row?.n).toBe(20)
    })
    await tick()
    const rows = await db.siteQueue.toArray()
    const err = rows.filter((r) => r.event === 'app.error')
    expect(err).toHaveLength(1)
    expect(err[0]).toMatchObject({ book: '', dim: '', n: 20 })
    expect(JSON.stringify(rows)).not.toContain('secret text')
  })

  it('site-analytics.pv.flow: pagehide sends the queued rows with sendBeacon to <r2>/tally', async () => {
    const { db } = await boot('#/', true)
    await vi.waitFor(async () => {
      expect((await pvRows(db)).length).toBe(1)
    })
    window.dispatchEvent(new Event('pagehide'))
    await vi.waitFor(() => {
      expect(navigator.sendBeacon).toHaveBeenCalledWith('https://r2.test/tally', expect.any(Blob))
    })
    // The browser accepted the beacon (true), so the sent row is subtracted.
    await vi.waitFor(async () => {
      expect(await db.siteQueue.count()).toBe(0)
    })
  })

  it('site-analytics.pv.flow: visibilitychange to visible calls touch, hidden does not', async () => {
    const { siteStats } = await boot('#/', true)
    const touch = vi.spyOn(siteStats(), 'touch')
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(touch).not.toHaveBeenCalled()
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(touch).toHaveBeenCalledTimes(1)
  })
})
