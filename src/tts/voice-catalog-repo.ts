import type { AppDB } from '../db/db'
import { BUILTIN_VOICE_CATALOG } from './voice-catalog-default'
import { parseVoiceCatalog, type VoiceCatalog } from './voice-catalog'

/** settings key: { body, etag, fetchedAt } (design F). */
export const VOICE_CATALOG_KEY = 'tts.voiceCatalog'
export const CATALOG_PATH = 'tts/voice-catalog.json'
export const CATALOG_FRESH_MS = 10 * 60_000

export interface StoredVoiceCatalog {
  body: unknown
  etag: string | null
  fetchedAt: number
}

export interface VoiceCatalogRepoDeps {
  db: AppDB
  /** R2 Worker base url without trailing slash; null = no remote catalog. */
  baseUrl: string | null
  presets: ReadonlySet<string>
  fetch?: typeof fetch
  now?: () => number
  /** Fired when a 200 with a valid catalog arrives. */
  onChange?: (cat: VoiceCatalog) => void
}

export interface VoiceCatalogRepo {
  /** Stored valid copy, else the built-in catalog. Never throws. */
  current(): Promise<VoiceCatalog>
  /** Fetches when the stored copy is older than 10 minutes (or `force`). Never throws. */
  refresh(opts?: { force?: boolean }): Promise<void>
}

export function createVoiceCatalogRepo(deps: VoiceCatalogRepoDeps): VoiceCatalogRepo {
  const { db, baseUrl, presets } = deps
  const doFetch = deps.fetch ?? ((input, init) => fetch(input, init))
  const now = deps.now ?? Date.now

  async function readStored(): Promise<StoredVoiceCatalog | null> {
    const row = await db.settings.get(VOICE_CATALOG_KEY)
    return (row?.value as StoredVoiceCatalog | undefined) ?? null
  }

  async function writeStored(value: StoredVoiceCatalog): Promise<void> {
    await db.settings.put({ key: VOICE_CATALOG_KEY, value, updatedAt: now() })
  }

  async function current(): Promise<VoiceCatalog> {
    const stored = await readStored()
    const parsed = stored ? parseVoiceCatalog(stored.body, presets) : null
    return parsed ? { ...parsed, source: 'stored' } : BUILTIN_VOICE_CATALOG
  }

  async function refresh(opts: { force?: boolean } = {}): Promise<void> {
    if (baseUrl === null) return
    try {
      const stored = await readStored()
      if (!opts.force && stored && now() - stored.fetchedAt < CATALOG_FRESH_MS) return

      const headers: Record<string, string> = {}
      if (stored?.etag) headers['If-None-Match'] = stored.etag
      const res = await doFetch(`${baseUrl}/${CATALOG_PATH}`, { headers })

      if (res.status === 304) {
        if (stored) await writeStored({ ...stored, fetchedAt: now() })
        return
      }
      if (res.status !== 200) return

      const body: unknown = await res.json()
      const parsed = parseVoiceCatalog(body, presets)
      if (!parsed) return
      await writeStored({ body, etag: res.headers.get('ETag'), fetchedAt: now() })
      deps.onChange?.({ ...parsed, source: 'r2' })
    } catch {
      // Offline or a bad body: the stored copy (or the built-in) stays in use, no error.
    }
  }

  return { current, refresh }
}
