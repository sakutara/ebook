import type { AppDB } from '../db/db'
import type { BookSource } from '../source/r2-source'

/** Settings row key holding the device copy of the read counts (cache, not user data). */
export const READ_COUNTS_KEY = 'readCounts'

/** A local +1 lasts this long, unless the server value reaches it first. */
const BUMP_TTL_MS = 10 * 60 * 1000

export interface ReadCountsValue {
  /** epoch ms of the last good counts.json; 0 means never fetched */
  fetchedAt: number
  /** slug -> n (only n > 0) */
  counts: Record<string, number>
  /** local +1 after a download; n = value shown */
  bumps: Record<string, { n: number; at: number }>
}

/** Keeps only bumps still in effect: not expired and not yet matched by the server. */
function liveBumps(
  bumps: ReadCountsValue['bumps'],
  counts: Record<string, number>,
  now: number,
): ReadCountsValue['bumps'] {
  const out: ReadCountsValue['bumps'] = {}
  for (const [id, b] of Object.entries(bumps)) {
    if (now - b.at > BUMP_TTL_MS) continue
    if ((counts[id] ?? 0) >= b.n) continue
    out[id] = b
  }
  return out
}

/**
 * Fetches counts.json and stores it. Silent: offline, no source, or any failure keeps the
 * stored value. Never throws.
 */
export async function refreshReadCounts(deps: {
  db: AppDB
  source: BookSource | null
  now?: () => number
}): Promise<void> {
  try {
    const { db, source } = deps
    if (source === null) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return
    const now = deps.now ?? Date.now

    const counts = await source.fetchCounts()
    const t = now()
    await db.transaction('rw', db.settings, async () => {
      const row = await db.settings.get(READ_COUNTS_KEY)
      const prev = row?.value as ReadCountsValue | undefined
      const value: ReadCountsValue = {
        fetchedAt: t,
        counts,
        bumps: liveBumps(prev?.bumps ?? {}, counts, t),
      }
      await db.settings.put({ key: READ_COUNTS_KEY, value, updatedAt: t })
    })
  } catch {
    // Silent by design: the stored value stays and the catalog status is untouched.
  }
}

/**
 * Records a local +1 for a book right after a counted download. The bump value is the count
 * shown at this moment plus one. Never throws.
 */
export async function bumpReadCount(db: AppDB, bookId: string, now: number = Date.now()): Promise<void> {
  try {
    await db.transaction('rw', db.settings, async () => {
      const row = await db.settings.get(READ_COUNTS_KEY)
      const prev = row?.value as ReadCountsValue | undefined
      const counts = prev?.counts ?? {}
      const bumps = liveBumps(prev?.bumps ?? {}, counts, now)
      const shownNow = Math.max(counts[bookId] ?? 0, bumps[bookId]?.n ?? 0)
      bumps[bookId] = { n: shownNow + 1, at: now }
      const value: ReadCountsValue = { fetchedAt: prev?.fetchedAt ?? 0, counts, bumps }
      await db.settings.put({ key: READ_COUNTS_KEY, value, updatedAt: now })
    })
  } catch {
    // Never throws: a missing bump only hides a +1 locally.
  }
}

/**
 * Counts to show: server counts merged with live bumps (max per book).
 * Returns undefined when counts were never fetched.
 */
export function shownCounts(
  v: ReadCountsValue | undefined,
  now: number,
): Record<string, number> | undefined {
  if (v === undefined || v.fetchedAt <= 0) return undefined
  const out: Record<string, number> = { ...v.counts }
  for (const [id, b] of Object.entries(liveBumps(v.bumps, v.counts, now))) {
    out[id] = Math.max(out[id] ?? 0, b.n)
  }
  return out
}
