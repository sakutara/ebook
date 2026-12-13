const RELOAD_KEY = 'ebook.chunkReloadAt'
const RELOAD_COOLDOWN_MS = 15_000

const CHUNK_ERR_RE =
  /importing a module script failed|failed to fetch dynamically imported module|error loading dynamically imported module|loading chunk|loading css chunk/i

/** True when `err` looks like a stale hashed JS/CSS chunk failing to load after a new deploy. */
export function isChunkLoadError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const name = typeof (err as { name?: unknown }).name === 'string' ? (err as { name: string }).name : ''
  const msg = typeof (err as { message?: unknown }).message === 'string' ? (err as { message: string }).message : ''
  if (name === 'ChunkLoadError') return true
  return CHUNK_ERR_RE.test(msg)
}

export interface ChunkReloadDeps {
  online?: () => boolean
  now?: () => number
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
  reload?: () => void
}

/**
 * Reloads the page once when a stale dynamic import fails after a deploy, guarded by a
 * short sessionStorage cooldown so an offline or genuinely broken deploy never loops.
 * Returns `true` if a reload was triggered.
 */
export function reloadOnceForChunkError(deps: ChunkReloadDeps = {}): boolean {
  const online = deps.online ?? (() => typeof navigator === 'undefined' || navigator.onLine)
  if (!online()) return false
  const now = (deps.now ?? Date.now)()
  let storage: Pick<Storage, 'getItem' | 'setItem'> | null = null
  if (deps.storage !== undefined) {
    storage = deps.storage
  } else {
    try {
      storage = window.sessionStorage
    } catch {
      storage = null
    }
  }
  try {
    const prev = Number(storage?.getItem(RELOAD_KEY) ?? '0')
    if (Number.isFinite(prev) && prev > 0 && now - prev < RELOAD_COOLDOWN_MS) return false
    storage?.setItem(RELOAD_KEY, String(now))
  } catch {
    return false
  }
  const reload = deps.reload ?? (() => window.location.reload())
  reload()
  return true
}
