import { normalize } from '../../domain/title'

/** A search counts as settled after the query is unchanged for this long. */
export const SEARCH_SETTLE_MS = 1500

/**
 * Settled-search watcher (pure; timers are injected).
 * `change` restarts the settle timer, `flush` settles now (blur / result opened),
 * `dispose` clears the timer. The same normalised query is reported once per watcher;
 * text that normalises to '' is never reported.
 */
export function createSearchWatcher(deps: {
  onSettled(raw: string): void
  setTimer?: typeof setTimeout
  clearTimer?: typeof clearTimeout
}): { change(raw: string): void; flush(): void; dispose(): void } {
  const setTimer = deps.setTimer ?? setTimeout
  const clearTimer = deps.clearTimer ?? clearTimeout
  const reported = new Set<string>()
  let pendingRaw: string | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  function cancel(): void {
    if (timer !== undefined) clearTimer(timer)
    timer = undefined
  }

  function settle(): void {
    cancel()
    const raw = pendingRaw
    pendingRaw = undefined
    if (raw === undefined) return
    const key = normalize(raw)
    if (key === '' || reported.has(key)) return
    reported.add(key)
    deps.onSettled(raw)
  }

  return {
    change(raw: string): void {
      pendingRaw = raw
      cancel()
      timer = setTimer(settle, SEARCH_SETTLE_MS)
    },
    flush(): void {
      if (pendingRaw === undefined) return
      settle()
    },
    dispose(): void {
      cancel()
      pendingRaw = undefined
    },
  }
}
