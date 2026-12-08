import { db as defaultDb, type AppDB } from './db/db'
import { getR2Config, type R2Config } from './config'
import { createCatalogSync } from './catalog/catalog-sync'
import { refreshStale, type CacheDeps } from './cache/book-cache'
import { refreshReadCounts } from './catalog/read-counts'
import { createR2Source, type BookSource } from './source/r2-source'
import { siteStats } from './stats/site-stats'

export interface Services {
  db: AppDB
  config: R2Config | null
  source: BookSource | null
  catalogSync: ReturnType<typeof createCatalogSync>
  cacheDeps: CacheDeps
}

export function createServices(db: AppDB = defaultDb): Services {
  const config = getR2Config()
  const source = config ? createR2Source(config) : null
  // Looked up per call so a recorder installed later (setSiteStats in main.tsx) takes effect.
  const cacheDeps: CacheDeps = {
    db,
    source,
    stats: { download: (kind, book, reason) => siteStats().download(kind, book, reason) },
  }
  const catalogSync = createCatalogSync({
    db,
    source,
    onSynced: () => {
      void refreshStale(cacheDeps)
      void refreshReadCounts({ db, source })
    },
  })
  return { db, config, source, catalogSync, cacheDeps }
}

let singleton: Services | undefined

/** Lazily-built app-wide services. */
export function getServices(): Services {
  singleton ??= createServices(defaultDb)
  return singleton
}
