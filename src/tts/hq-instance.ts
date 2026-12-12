import { APP_VERSION } from '../changelog'
import { getR2Config } from '../config'
import { db } from '../db/db'
import { createEngineStore } from './engines'
import type { VieneuInit } from './engines/vieneu'
import { createHqController, createHqDeps, type HqController } from './hq-controller'
import { BUILTIN_VOICE_CATALOG } from './voice-catalog-default'
import { createVoiceCatalogRepo } from './voice-catalog-repo'
import { vieneuUrls, VIENEU_CACHE } from './vieneu-pack'

/** True on mobile data or when the device asks to save data (Network Information API, where supported). */
export function onMetered(): boolean {
  const c = (navigator as Navigator & { connection?: { type?: string; saveData?: boolean } }).connection
  return !!c && (c.type === 'cellular' || c.saveData === true)
}

/** Where the Turbo pack is and how to start it: the one provider the probe, the session and previews share. */
export async function vieneuProvider(): Promise<VieneuInit> {
  const r2Base = getR2Config()?.baseUrl ?? ''
  if (!r2Base) throw new Error('Chưa có địa chỉ gói giọng chất lượng cao')
  const nav = navigator as Navigator & { deviceMemory?: number }
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  return {
    files: vieneuUrls(r2Base),
    cacheName: VIENEU_CACHE,
    prefillWorker: !coarse || (nav.deviceMemory ?? 0) >= 6,
  }
}

let instance: HqController | null = null

/** The one controller shared by the audio panel, the reader sheet and the listening session. */
export function getHqController(): HqController {
  if (!instance) {
    const r2Base = getR2Config()?.baseUrl ?? ''
    instance = createHqController(
      createHqDeps({
        db,
        engines: createEngineStore({ vieneu: vieneuProvider }),
        catalog: createVoiceCatalogRepo({ db, baseUrl: r2Base || null, presets: new Set(BUILTIN_VOICE_CATALOG.voices.map((v) => v.preset)) }),
        r2Base,
        appVersion: APP_VERSION,
        metered: onMetered,
      }),
    )
  }
  return instance
}
