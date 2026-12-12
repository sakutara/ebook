import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { APP_VERSION } from '../../src/changelog'

// main.tsx runs app side effects on import. Those modules are replaced here, as in
// site-main-wiring.test.tsx; the router, site stats, site queue and Dexie db stay real.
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

function recordOn(target: EventTarget): void {
  const orig = target.addEventListener.bind(target)
  const spy = vi.spyOn(target, 'addEventListener').mockImplementation((type, listener, opts) => {
    if (listener) added.push([target, type, listener])
    orig(type, listener, opts)
  })
  spies.push(spy)
}

/** Stubs `(display-mode: …)` media queries; `standalone` names the one that matches. */
function setDisplayMode(standalone: 'standalone' | 'fullscreen' | null): void {
  window.matchMedia = vi.fn((query: string) => ({
    matches: standalone !== null && query === `(display-mode: ${standalone})`,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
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
  setDisplayMode(null)
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
})

afterEach(() => {
  dropListeners()
  for (const spy of spies.splice(0)) spy.mockRestore()
  vi.unstubAllGlobals()
  delete (navigator as unknown as { sendBeacon?: unknown }).sendBeacon
  delete (navigator as unknown as { standalone?: unknown }).standalone
  delete (window as unknown as { matchMedia?: unknown }).matchMedia
  document.getElementById('app')?.remove()
  history.replaceState(null, '', '#/')
  cfg.r2 = null
})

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

type Row = { event: string; book: string; dim: string; n: number }
async function rowsOf(db: { siteQueue: { toArray(): Promise<Row[]> } }, event: string) {
  return (await db.siteQueue.toArray())
    .filter((r) => r.event === event)
    .map((r) => [r.book, r.dim, r.n])
}

const tick = () => new Promise((r) => setTimeout(r, 20))

describe('site-analytics p2 main.tsx wiring', () => {
  it('site-analytics.p2.mode: installed app used twice in a day counts user.mode standalone and user.ver once', async () => {
    setDisplayMode('standalone')
    const { db } = await boot('#/', true)
    await vi.waitFor(async () => {
      expect(await rowsOf(db, 'user.mode')).toEqual([['', 'standalone', 1]])
    })
    expect(await rowsOf(db, 'user.ver')).toEqual([['', APP_VERSION, 1]])
    history.pushState(null, '', '#/read/abc')
    window.dispatchEvent(new PopStateEvent('popstate'))
    history.pushState(null, '', '#/')
    window.dispatchEvent(new PopStateEvent('popstate'))
    await tick()
    expect(await rowsOf(db, 'user.mode')).toEqual([['', 'standalone', 1]])
    expect(await rowsOf(db, 'user.ver')).toEqual([['', APP_VERSION, 1]])
  })

  it('site-analytics.p2.mode: fullscreen display-mode and iOS navigator.standalone count as standalone', async () => {
    setDisplayMode('fullscreen')
    const { db } = await boot('#/', true)
    await vi.waitFor(async () => {
      expect(await rowsOf(db, 'user.mode')).toEqual([['', 'standalone', 1]])
    })
  })

  it('site-analytics.p2.mode: navigator.standalone true counts standalone', async () => {
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: true })
    const { db } = await boot('#/', true)
    await vi.waitFor(async () => {
      expect(await rowsOf(db, 'user.mode')).toEqual([['', 'standalone', 1]])
    })
  })

  it('site-analytics.p2.mode: a browser tab counts user.mode browser', async () => {
    const { db } = await boot('#/', true)
    await vi.waitFor(async () => {
      expect(await rowsOf(db, 'user.mode')).toEqual([['', 'browser', 1]])
    })
  })

  it('site-analytics.p2.view: a book route counts view once per route change, duplicate events ignored', async () => {
    const { db } = await boot('#/truyen/truyen-a', true)
    await vi.waitFor(async () => {
      expect(await rowsOf(db, 'view')).toEqual([['truyen-a', '', 1]])
    })
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    window.dispatchEvent(new PopStateEvent('popstate'))
    await tick()
    expect(await rowsOf(db, 'view')).toEqual([['truyen-a', '', 1]])
    history.pushState(null, '', '#/')
    window.dispatchEvent(new PopStateEvent('popstate'))
    history.pushState(null, '', '#/truyen/truyen-a')
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    await vi.waitFor(async () => {
      expect(await rowsOf(db, 'view')).toEqual([['truyen-a', '', 2]])
    })
  })

  it('site-analytics.p2.view: a library route counts no view', async () => {
    const { db } = await boot('#/', true)
    await vi.waitFor(async () => {
      expect(await rowsOf(db, 'pv')).toEqual([['', 'library', 1]])
    })
    await tick()
    expect(await rowsOf(db, 'view')).toEqual([])
  })

  it('site-analytics.p2.offline-pv: a screen shown offline counts pv and pv.offline', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    const { db } = await boot('#/', true)
    await vi.waitFor(async () => {
      expect(await rowsOf(db, 'pv')).toEqual([['', 'library', 1]])
    })
    expect(await rowsOf(db, 'pv.offline')).toEqual([['', '', 1]])
  })

  it('site-analytics.p2.offline-pv: a screen shown online counts no pv.offline', async () => {
    const { db } = await boot('#/', true)
    await vi.waitFor(async () => {
      expect(await rowsOf(db, 'pv')).toEqual([['', 'library', 1]])
    })
    await tick()
    expect(await rowsOf(db, 'pv.offline')).toEqual([])
  })
})
