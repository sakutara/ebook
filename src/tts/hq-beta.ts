import type { AppDB } from '../db/db'

/** settings key: true on a device opened once with ?hq-beta=1. */
export const BETA_KEY = 'tts.beta'
const PARAM = 'hq-beta'

/**
 * Run once at app start. If the address has ?hq-beta=1, stores the beta flag and removes the
 * parameter from the address (the hash is kept). Returns true only when the parameter was seen.
 */
export async function captureBetaFlag(
  db: AppDB,
  loc: Pick<Location, 'href'> = window.location,
  hist: Pick<History, 'replaceState' | 'state'> = window.history,
): Promise<boolean> {
  const url = new URL(loc.href)
  if (url.searchParams.get(PARAM) !== '1') return false
  url.searchParams.delete(PARAM)
  await db.settings.put({ key: BETA_KEY, value: true, updatedAt: Date.now() })
  hist.replaceState(hist.state, '', url.toString())
  return true
}

/** True when this device was opened with the beta link before. */
export async function isBetaDevice(db: AppDB): Promise<boolean> {
  return (await db.settings.get(BETA_KEY))?.value === true
}

/** Turbo is offered when the rollout is 'on' (or absent), or when the rollout is 'beta' on a flagged device. */
export function hqOffered(rollout: 'beta' | 'on' | undefined, betaDevice: boolean): boolean {
  return rollout !== 'beta' || betaDevice
}
