import { APP_VERSION } from '../changelog'
import { getR2Config } from '../config'
import { db } from '../db/db'
import { createEngineStore } from './engines'
import { createHqController, createHqDeps, type HqController } from './hq-controller'
import { createVoiceCatalogRepo } from './voice-catalog-repo'

/** True on mobile data or when the device asks to save data (Network Information API, where supported). */
export function onMetered(): boolean {
  const c = (navigator as Navigator & { connection?: { type?: string; saveData?: boolean } }).connection
  return !!c && (c.type === 'cellular' || c.saveData === true)
}

let instance: HqController | null = null

/** The one controller shared by the audio panel, the reader sheet and the listening session. */
export function getHqController(): HqController {
  if (!instance) {
    const r2Base = getR2Config()?.baseUrl ?? ''
    instance = createHqController(
      createHqDeps({
        db,
        engines: createEngineStore(),
        catalog: createVoiceCatalogRepo({ db, baseUrl: r2Base || null, presets: new Set<string>() }),
        r2Base,
        appVersion: APP_VERSION,
        metered: onMetered,
      }),
    )
  }
  return instance
}
