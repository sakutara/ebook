import { createListenSession, MAX_PAUSE_MS, type ListenMeta, type ListenRecord } from '../tts/listen-session'
import type { PlayerStatus } from '../tts/player'
import type { ListenQueue } from './listen-queue'

export interface ListenRecorder {
  /** 'playing' → playing(); 'idle' → end(); anything else → halted(). */
  status(s: PlayerStatus, meta: ListenMeta, now?: number): void
  end(now?: number): void
  dispose(): void
}

/** Pause timer fires one second after the limit so tick() sees a strictly longer pause. */
const PAUSE_TIMER_MS = MAX_PAUSE_MS + 1_000

/** Queues a record: add, then flush. Never throws. */
function submit(queue: ListenQueue, rec: ListenRecord): void {
  void (async () => {
    try {
      await queue.add(rec)
      await queue.flush()
    } catch {
      // best effort: the queue never surfaces errors
    }
  })()
}

export function createListenRecorder(queue: ListenQueue | null): ListenRecorder {
  if (queue === null) {
    return {
      status() {},
      end() {},
      dispose() {},
    }
  }

  const q: ListenQueue = queue
  const session = createListenSession()
  let book: string | null = null
  let timer: ReturnType<typeof setTimeout> | null = null

  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  function onTimer(): void {
    timer = null
    const rec = session.tick(Date.now())
    if (rec) submit(q, rec)
  }

  function armTimer(): void {
    if (timer === null) timer = setTimeout(onTimer, PAUSE_TIMER_MS)
  }

  function endSession(now: number): ListenRecord | null {
    clearTimer()
    book = null
    return session.end(now)
  }

  function onPagehide(): void {
    const rec = endSession(Date.now())
    if (rec && !q.beacon(rec)) void q.add(rec)
  }

  function onVisibility(): void {
    if (document.visibilityState !== 'visible') return
    const rec = session.tick(Date.now())
    if (rec) submit(q, rec)
  }

  window.addEventListener('pagehide', onPagehide)
  document.addEventListener('visibilitychange', onVisibility)

  return {
    status(s, meta, now = Date.now()) {
      if (s === 'playing') {
        if (book !== null && book !== meta.book) {
          const rec = endSession(now)
          if (rec) submit(q, rec)
        }
        clearTimer()
        book = meta.book
        const rec = session.playing(now, meta)
        if (rec) submit(q, rec)
      } else if (s === 'idle') {
        const rec = endSession(now)
        if (rec) submit(q, rec)
      } else {
        session.halted(now)
        armTimer()
      }
    },

    end(now = Date.now()) {
      const rec = endSession(now)
      if (rec) submit(q, rec)
    },

    dispose() {
      const rec = endSession(Date.now())
      if (rec) submit(q, rec)
      window.removeEventListener('pagehide', onPagehide)
      document.removeEventListener('visibilitychange', onVisibility)
    },
  }
}
