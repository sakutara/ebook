// Site-analytics recorder (design.md, Contract C). Turns app moments into queued counts.
// Every method is fire-and-forget and never throws; the default singleton is a no-op.

import type { SiteQueue } from './site-queue'
import {
  BOOK_SLUG,
  guardFailDetail,
  guardTerm,
  userTouch,
  vnDay,
  vnHour,
  type AppMode,
  type DlReason,
  type OpenReason,
  type Screen,
  type SiteCount,
  type SiteEvent,
  type UserState,
} from './site-model'

export interface SiteStats {
  pageView(screen: Screen): void
  opened(book: string): void
  openFailed(book: string, reason: OpenReason, detail?: string): void
  download(kind: 'start' | 'ok' | 'fail', book: string, reason?: DlReason): void
  appError(): void
  touch(): void // user flags (also called inside pageView)
  bookViewed(slug: string): void
  searched(raw: string, zero: boolean): void
  requestSent(): void
  reportSent(): void
}

/** Reads the stored `stats.user` state; absent or failing means null (no stored state). */
export type UserReader = () => Promise<UserState | null>

/** P2 context read at each call: install mode, app version, and network state (`navigator.onLine`). */
export interface SiteCtx {
  mode: AppMode
  version: string
  online: boolean
}
export type CtxReader = () => SiteCtx

/** Per page load (design.md, "app.error … ≤ 20 per page load"). */
const APP_ERROR_CAP = 20

const NOOP: SiteStats = {
  pageView() {},
  opened() {},
  openFailed() {},
  download() {},
  appError() {},
  touch() {},
  bookViewed() {},
  searched() {},
  requestSent() {},
  reportSent() {},
}

let current: SiteStats = NOOP

export function setSiteStats(s: SiteStats | null): void {
  current = s ?? NOOP
}

export function siteStats(): SiteStats {
  return current
}

export function createSiteStats(
  q: SiteQueue,
  now: () => number = () => Date.now(),
  readUser?: UserReader,
  ctx?: CtxReader,
): SiteStats {
  let lastDay: string | null = null
  let userDone: Promise<void> = Promise.resolve()
  let errors = 0

  const item = (event: SiteEvent, book: string, dim: string): SiteCount => ({
    day: vnDay(now()),
    event,
    book,
    dim,
    n: 1,
  })

  /** Sends counts, never rejects. Writes user state only when given. */
  function send(items: SiteCount[], user?: UserState): Promise<void> {
    try {
      const p = user ? q.count(items, user) : q.count(items)
      return Promise.resolve(p).then(
        () => undefined,
        () => undefined,
      )
    } catch {
      return Promise.resolve()
    }
  }

  /** Reads ctx; a throwing ctx is ignored (P1 behaviour). */
  function readCtx(): SiteCtx | undefined {
    try {
      return ctx ? ctx() : undefined
    } catch {
      return undefined
    }
  }

  /** Once per VN day per page load: reads the stored state, counts user flags, saves them. */
  async function doTouch(today: string, c: SiteCtx | undefined): Promise<void> {
    try {
      // A failing read aborts the touch (retried later today); it must not look like "no state".
      const s = readUser ? await readUser() : null
      const r = userTouch(s, now(), c ? { mode: c.mode, version: c.version } : undefined)
      if (r) await q.count(r.counts, r.state)
    } catch {
      // Best effort: a failed touch is retried on the next call that day.
      if (lastDay === today) lastDay = null
    }
  }

  /** Returns the chain that completes the user-flag write for today (already started or done). */
  function touchNow(c: SiteCtx | undefined): Promise<void> {
    const today = vnDay(now())
    if (today !== lastDay) {
      lastDay = today
      userDone = doTouch(today, c)
    }
    return userDone
  }

  function guard(fn: () => void): void {
    try {
      fn()
    } catch {
      // Never surfaces to readers.
    }
  }

  return {
    pageView(screen) {
      guard(() => {
        const c = readCtx()
        const ready = touchNow(c)
        const at = now()
        const items = [item('pv', '', screen)]
        if (c) {
          items.push({ day: vnDay(at), event: 'pv.hour', book: '', dim: vnHour(at), n: 1 })
          if (c.online === false) items.push(item('pv.offline', '', ''))
        }
        void ready.then(() => send(items))
      })
    },
    opened(book) {
      guard(() => {
        if (BOOK_SLUG.test(book)) void send([item('open', book, '')])
      })
    },
    openFailed(book, reason, detail) {
      guard(() => {
        if (!BOOK_SLUG.test(book)) return
        const items: SiteCount[] = [item('open.fail', book, reason)]
        const cleanDetail = detail ? guardFailDetail(detail) : ''
        if (cleanDetail) items.push(item('open.fail.detail', book, cleanDetail))
        void send(items)
      })
    },
    download(kind, book, reason) {
      guard(() => {
        if (!BOOK_SLUG.test(book)) return
        if (kind === 'start') void send([item('dl.start', book, '')])
        else if (kind === 'ok') void send([item('dl.ok', book, '')])
        else void send([item('dl.fail', book, reason ?? 'other')])
      })
    },
    appError() {
      guard(() => {
        if (errors >= APP_ERROR_CAP) return
        errors++
        void send([item('app.error', '', '')])
      })
    },
    touch() {
      guard(() => {
        void touchNow(readCtx())
      })
    },
    bookViewed(slug) {
      guard(() => {
        if (BOOK_SLUG.test(slug)) void send([item('view', slug, '')])
      })
    },
    searched(raw, zero) {
      guard(() => {
        const items = [item('search', '', '')]
        if (zero) items.push(item('search.zero', '', guardTerm(raw)))
        void send(items)
      })
    },
    requestSent() {
      guard(() => {
        void send([item('request', '', '')])
      })
    },
    reportSent() {
      guard(() => {
        void send([item('report', '', '')])
      })
    },
  }
}
