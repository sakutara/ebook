import './polyfills'
import { render } from 'preact'
import './styles/app.css'
import { App } from './app'
import { getDonateConfig, getR2Config, getReportFormConfig, getRequestFormConfig } from './config'
import { db } from './db/db'
import { createErrorReportAdapter, createFormAdapter, createRoutingAdapter } from './sync/form-adapter'
import { localOnlyAdapter } from './sync/adapters'
import { createSyncEngine } from './sync/sync-engine'
import { createListenQueue } from './stats/listen-queue'
import { createSiteQueue } from './stats/site-queue'
import { createSiteStats, setSiteStats, siteStats, type CtxReader, type UserReader } from './stats/site-stats'
import { type AppMode, type Screen, type UserState } from './stats/site-model'
import { APP_VERSION } from './changelog'
import { setHqController, setListenQueue } from './ui/reader/useListen'
import { getHqController } from './tts/hq-instance'
import { initPWA } from './pwa'
import { reloadOnceForChunkError } from './util/chunk-reload'
import { route, startRouter, type Route } from './router'
import { effect } from '@preact/signals'
import { getServices } from './services'
import { ReaderPage } from './ui/reader/ReaderPage'
import { RequestPage } from './ui/request/RequestPage'
import { showToast } from './ui/toast-store'
import { goBack } from './router'
import { LibraryPage } from './ui/library/LibraryPage'
import { SettingsPage } from './ui/settings/SettingsPage'
import { captureBetaFlag } from './tts/hq-beta'

initPWA()
window.addEventListener('vite:preloadError', (e) => {
  if (reloadOnceForChunkError()) e.preventDefault()
})
void captureBetaFlag(db)
setHqController(getHqController())
const engine = createSyncEngine(
  db,
  createRoutingAdapter(
    {
      'storyRequest.submit': createFormAdapter(db, getRequestFormConfig()),
      'errorReport.submit': createErrorReportAdapter(getReportFormConfig()),
    },
    localOnlyAdapter,
  ),
)
engine.start()
const r2Config = getR2Config()
const listenQueue = r2Config
  ? createListenQueue({ db, endpoint: `${r2Config.baseUrl}/listens` })
  : null
setListenQueue(listenQueue)
listenQueue?.start()
// Site analytics (design.md, Contract C): counted only when R2 is configured.
const siteQueue = r2Config ? createSiteQueue({ db, endpoint: `${r2Config.baseUrl}/tally` }) : null
const readSiteUser: UserReader = async () => {
  const row = await db.settings.get('stats.user')
  return (row?.value as UserState | undefined) ?? null
}
// Standalone = installed app (display-mode standalone or fullscreen, or iOS navigator.standalone).
function appMode(): AppMode {
  const nav = navigator as Navigator & { standalone?: boolean }
  const displayMode =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches)
  return displayMode || nav.standalone === true ? 'standalone' : 'browser'
}
const readSiteCtx: CtxReader = () => ({ mode: appMode(), version: APP_VERSION, online: navigator.onLine })
setSiteStats(siteQueue ? createSiteStats(siteQueue, undefined, readSiteUser, readSiteCtx) : null)
siteQueue?.start()
startRouter()
if (siteQueue) {
  const SCREEN: Record<Route['name'], Screen | null> = {
    library: 'library',
    read: 'read',
    book: 'book',
    filtered: 'library',
    settings: 'settings',
    request: 'request',
    policy: null,
  }
  // The router listens to both hashchange and popstate, so one navigation can set the same route twice.
  let lastRoute: string | null = null
  effect(() => {
    const r = route.value
    const key = 'id' in r ? `${r.name}/${r.id}` : r.name
    if (key === lastRoute) return
    lastRoute = key
    const screen = SCREEN[r.name]
    if (screen) siteStats().pageView(screen)
    if (r.name === 'book') siteStats().bookViewed(r.id)
  })
  window.addEventListener('error', () => siteStats().appError())
  window.addEventListener('unhandledrejection', () => siteStats().appError())
  window.addEventListener('pagehide', () => siteQueue.beacon())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') siteStats().touch()
  })
}
const services = getServices()
const reportFormConfig = getReportFormConfig()
void services.catalogSync.start()
render(
  <App
    donate={getDonateConfig()}
    pages={{
      library: () => (
        <LibraryPage
          services={services}
          report={reportFormConfig ? { formConfig: reportFormConfig, flush: engine.flush } : undefined}
        />
      ),
      reader: ({ id }: { id: string }) => (
        <ReaderPage
          id={id}
          db={services.db}
          cacheDeps={services.cacheDeps}
          report={reportFormConfig ? { formConfig: reportFormConfig, flush: engine.flush } : undefined}
          onNotice={showToast}
          onBack={() => goBack('#/')}
        />
      ),
      request: () => (
        <RequestPage db={services.db} formConfig={getRequestFormConfig()} flush={engine.flush} />
      ),
      settings: () => (
        <SettingsPage db={services.db} />
      ),
    }}
  />,
  document.getElementById('app')!,
)
