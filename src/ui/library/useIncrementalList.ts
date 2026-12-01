import { useCallback, useEffect, useRef, useState } from 'preact/hooks'

/** Books shown per page in every library list. */
export const PAGE_SIZE = 50

export interface Page {
  /** The reset key the count belongs to. */
  key: string
  count: number
}

/** Loaded page counts by list id, so they outlive the component. */
export type PageMemory = Map<string, Page>

export interface IncrementalListOptions {
  step?: number
  /** The list goes back to its first page when this changes. New `items` alone keep the loaded pages. */
  resetKey?: string
  /** With `memoryId`, the loaded count is restored on remount if the reset key still matches. */
  memory?: PageMemory
  memoryId?: string
  /** A sideways-scrolling row: the sentinel is observed against its parent, the scroll container. */
  horizontal?: boolean
}

/**
 * Reveals `items` in pages of `step`. A callback ref (`sentinelRef`) is attached to a
 * sentinel element; each time it comes within 600px of the viewport (or of the row's
 * visible area) the visible count grows by `step`, capped at `items.length`.
 */
export function useIncrementalList<T>(
  items: T[],
  { step = PAGE_SIZE, resetKey = '', memory, memoryId, horizontal = false }: IncrementalListOptions = {},
): { visible: T[]; sentinelRef: (el: Element | null) => void; hasMore: boolean } {
  const page = useRef<Page | undefined>(undefined)
  page.current ??= memoryId === undefined ? undefined : memory?.get(memoryId)
  if (page.current?.key !== resetKey) page.current = { key: resetKey, count: step }
  if (memoryId !== undefined) memory?.set(memoryId, page.current)

  const total = items.length
  const totalRef = useRef(total)
  totalRef.current = total

  const [, setRevision] = useState(0)
  const observer = useRef<IntersectionObserver | null>(null)

  useEffect(() => {
    return () => {
      observer.current?.disconnect()
      observer.current = null
    }
  }, [])

  const { count } = page.current
  // A new callback after each page re-observes the sentinel, so one that is still in range fires again.
  const sentinelRef = useCallback(
    (el: Element | null) => {
      observer.current?.disconnect()
      observer.current = null
      if (!el) return
      const obs = new IntersectionObserver(
        (entries) => {
          const now = page.current
          if (!now || !entries.some((e) => e.isIntersecting) || now.count >= totalRef.current) return
          page.current = { key: now.key, count: now.count + step }
          setRevision((n) => n + 1)
        },
        horizontal ? { root: el.parentElement, rootMargin: '0px 600px' } : { rootMargin: '600px' },
      )
      obs.observe(el)
      observer.current = obs
    },
    [step, horizontal, count, resetKey],
  )

  return {
    visible: items.slice(0, count),
    sentinelRef,
    hasMore: count < total,
  }
}
