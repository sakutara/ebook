import { useEffect, useRef } from 'preact/hooks'

/** Depth of the overlay entry on top (0 when the entry is not an overlay). */
function depthOf(s: unknown): number {
  if (typeof s !== 'object' || s === null) return 0
  const d = (s as { overlayDepth?: unknown }).overlayDepth
  return typeof d === 'number' ? d : 0
}

/**
 * Lets the system back button (Android back, browser back, iOS swipe) close an overlay instead of
 * leaving the page. While `open`, one history entry marked `overlay` sits on top; going back pops
 * it and calls `close`. Overlays nest: each takes `depth = overlayDepth on top + 1`, and a popstate
 * closes it only when the entry now on top is shallower. Closing in-page removes its own entry
 * (only when it is still on top), unless a navigation already replaced it (see `navigate`).
 */
export function useBackClose(open: boolean, close: () => void): void {
  const closeRef = useRef(close)
  closeRef.current = close

  useEffect(() => {
    if (!open) return
    const prev: unknown = history.state
    const base = typeof prev === 'object' && prev !== null ? prev : {}
    const depth = depthOf(prev) + 1
    history.pushState({ ...base, overlay: true, overlayDepth: depth }, '')
    let pushed = true
    const onPop = (e: PopStateEvent) => {
      if (!pushed) return
      if (depthOf(e.state) >= depth) return
      pushed = false
      closeRef.current()
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      if (!pushed) return
      pushed = false
      const s: unknown = history.state
      // Still our entry on top: drop it. A navigation that replaced it needs nothing.
      const ours = typeof s === 'object' && s !== null && (s as { overlay?: boolean }).overlay === true
      if (ours && depthOf(s) === depth) history.back()
    }
  }, [open])
}
