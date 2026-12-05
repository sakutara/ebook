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
import { setListenQueue } from './ui/reader/useListen'
import { initPWA } from './pwa'
import { startRouter } from './router'
import { getServices } from './services'
import { ReaderPage } from './ui/reader/ReaderPage'
import { RequestPage } from './ui/request/RequestPage'
import { showToast } from './ui/toast-store'
import { goBack } from './router'
import { LibraryPage } from './ui/library/LibraryPage'
import { SettingsPage } from './ui/settings/SettingsPage'

initPWA()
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
startRouter()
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
