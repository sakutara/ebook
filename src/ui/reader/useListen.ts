import { useEffect, useRef, useState } from 'preact/hooks'
import type { AppDB } from '../../db/db'
import type { ReaderAdapter } from '../../reader/adapter'
import { createListenRecorder, type ListenRecorder } from '../../stats/listen-recorder'
import type { ListenQueue } from '../../stats/listen-queue'
import type { ListenMeta } from '../../tts/listen-session'
import { createAudioOut, type AudioOut } from '../../tts/audio-out'
import { createBookText, type ReaderBookText } from '../../tts/book-text'
import { createEngineStore, type EngineStore } from '../../tts/engines'
import { setHighlight } from '../../tts/highlight'
import { createPlayer, type Player, type PlayerState, type Pos } from '../../tts/player'
import { DEFAULT_AUDIO_PREFS, engineOf, loadAudioPrefs } from '../../tts/prefs'
import { indexAtRange, rangeOf } from '../../tts/segment'
import { packReady } from '../../tts/voice-pack'
import { useLiveQuery } from '../useLiveQuery'

interface Session {
  player: Player
  out: AudioOut
  store: EngineStore
  text: ReaderBookText
}

export interface Listen {
  state: PlayerState
  active: boolean
  /** The page follows the voice; off once the reader turns a page themselves. */
  following: boolean
  /** Starts (or moves) reading to the page on screen. Call from a user gesture. */
  startHere(): void
  toggle(): void
  pause(): void
  skip(delta: number): void
  skipChapter(delta: 1 | -1): void
  /** Back to the sentence being read. */
  locate(): void
  stop(): void
  /** The reader moved on their own. */
  leave(): void
}

const IDLE: PlayerState = { status: 'idle', pos: null, utterance: null }

/** Set once by main.tsx; null when no R2 base url is configured (the recorder then does nothing). */
let listenQueue: ListenQueue | null = null

export function setListenQueue(q: ListenQueue | null): void {
  listenQueue = q
}

export function useListen(p: {
  db: AppDB
  adapter: { current: ReaderAdapter | null }
  bookId: string
  title: string
  chapter: string
  /** The chosen voice has to be downloaded first. */
  onNeedVoice: () => void
}): Listen {
  const { db } = p
  const [state, setState] = useState<PlayerState>(IDLE)
  const [following, setFollowing] = useState(true)
  const [active, setActive] = useState(false)
  const followRef = useRef(true)
  const posRef = useRef<Pos | null>(null)
  const session = useRef<Session | null>(null)
  const starting = useRef(false)
  const prefs = useLiveQuery(() => loadAudioPrefs(db), [db], DEFAULT_AUDIO_PREFS)
  const prefsRef = useRef(prefs)
  prefsRef.current = prefs
  // One recorder per hook instance; it never throws and never touches the reader.
  const [recorder] = useState<ListenRecorder>(() => createListenRecorder(listenQueue))
  const metaOf = (): ListenMeta => {
    const a = prefsRef.current
    return {
      book: p.bookId,
      engine: engineOf(a.voice) === 'system' ? 'system' : 'tinyvoca',
      music: a.music !== '',
      jingle: a.jingle !== '',
    }
  }

  useEffect(() => session.current?.player.setPrefs(prefs), [prefs])

  const statusRef = useRef<PlayerState['status']>('idle')
  // A sentence that runs past the visible page: turn when the clip passes `split`.
  const pendingRef = useRef<{ split: number; goTo: () => void } | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const clearTimer = (): void => {
    if (timerRef.current !== null) clearInterval(timerRef.current)
    timerRef.current = null
  }

  /** One timer, alive only while a split is pending, the voice plays and the page follows. */
  const syncTimer = (): void => {
    const pend = pendingRef.current
    if (!pend || !followRef.current || statusRef.current !== 'playing' || !session.current) {
      clearTimer()
      return
    }
    if (timerRef.current !== null) return
    timerRef.current = setInterval(() => {
      const cur = pendingRef.current
      const prog = session.current?.out.clipProgress()
      if (!cur || prog === null || prog === undefined) {
        pendingRef.current = null
        clearTimer()
        return
      }
      if (prog >= cur.split) {
        pendingRef.current = null
        clearTimer()
        cur.goTo()
      }
    }, 250)
  }

  const setFollow = (on: boolean): void => {
    followRef.current = on
    setFollowing(on)
    syncTimer()
  }

  const mark = (): void => {
    const v = p.adapter.current?.visible()
    const s = session.current
    const pos = posRef.current
    if (!v || !s) return
    const u = pos && v.index === pos.section ? s.text.fromRendered(v.index, v.doc)[pos.index] : undefined
    setHighlight(v.doc, u ? rangeOf(u) : null)
  }

  const show = (): void => {
    const a = p.adapter.current
    const s = session.current
    const pos = posRef.current
    if (!a || !s || !pos) return
    if (!followRef.current) {
      mark()
      return
    }
    pendingRef.current = null
    const v = a.visible()
    if (v?.index === pos.section && v.range) {
      const u = s.text.fromRendered(v.index, v.doc)[pos.index]
      if (u && v.range.isPointInRange(u.start.node, u.start.offset)) {
        mark()
        const vr = v.range
        if (!vr.isPointInRange(u.end.node, u.end.offset)) {
          const whole = rangeOf(u)
          const inside = whole.cloneRange()
          inside.setEnd(vr.endContainer, vr.endOffset)
          const total = whole.toString().length
          if (total > 0) {
            const next = vr.cloneRange()
            next.collapse(false)
            const c = next.startContainer
            if (c.nodeType === 3) next.setEnd(c, Math.min(next.startOffset + 1, (c as Text).length))
            pendingRef.current = {
              split: inside.toString().length / total,
              goTo: () => {
                void a.goToRange(pos.section, () => next).catch(() => {})
              },
            }
          }
        }
        syncTimer()
        return
      }
    }
    syncTimer()
    void a
      .goToRange(pos.section, (doc) => {
        const u = s.text.fromRendered(pos.section, doc)[pos.index]
        if (!u) return 0
        // One character is enough to pick the page, and it never spans two of them.
        const r = rangeOf(u)
        r.setEnd(u.start.node, Math.min(u.start.offset + 1, u.start.node.length))
        return r
      })
      .then(mark)
      .catch(() => {})
  }

  const stop = (): void => {
    recorder.end()
    const s = session.current
    session.current = null
    posRef.current = null
    pendingRef.current = null
    statusRef.current = 'idle'
    clearTimer()
    const v = p.adapter.current?.visible?.()
    if (v) setHighlight(v.doc, null)
    if (!s) return
    s.player.stop()
    s.out.close()
    s.store.destroy()
    setActive(false)
    setState(IDLE)
  }

  const onState = (st: PlayerState): void => {
    if (!session.current) return
    recorder.status(st.status, metaOf())
    if (st.status === 'idle') {
      // The end of the book.
      stop()
      return
    }
    setState(st)
    statusRef.current = st.status
    if (st.pos) {
      posRef.current = st.pos
      if (st.status === 'playing') show()
      else syncTimer()
    } else syncTimer()
  }

  const startHere = (): void => {
    const a = p.adapter.current
    if (!a || starting.current) return
    const pageStart = (text: ReaderBookText): Pos => {
      const v = a.visible()
      if (!v) return { section: 0, index: 0 }
      return { section: v.index, index: v.range ? indexAtRange(text.fromRendered(v.index, v.doc), v.range) : 0 }
    }
    setFollow(true)
    const running = session.current
    if (running) {
      running.player.start(pageStart(running.text))
      return
    }
    starting.current = true
    // Sound must be unlocked inside the tap, before anything is awaited.
    const out = createAudioOut(db, () => session.current?.player.pause())
    out.unlock()
    void (async () => {
      const ok = engineOf(prefsRef.current.voice) !== 'tinyvoca' || (await packReady())
      if (!ok || p.adapter.current !== a) {
        out.close()
        if (!ok) p.onNeedVoice()
        return
      }
      const store = createEngineStore()
      const text = createBookText(a)
      const player = createPlayer({ text, out, prefs: prefsRef.current, engineFor: (e) => store.engineFor(e), onState })
      session.current = { player, out, store, text }
      setActive(true)
      player.start(pageStart(text))
    })().finally(() => {
      starting.current = false
    })
  }

  // Leaving the book ends the session.
  useEffect(() => stop, [p.bookId])

  // Unmount: flush and detach the recorder's listeners.
  useEffect(() => () => recorder.dispose(), [recorder])

  // The page may not have kept up while the app was in the background.
  useEffect(() => {
    if (!active) return
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') show()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [active])

  // Reader moved: keep the mark, stop following when it was the reader's doing.
  useEffect(() => {
    if (!active) return
    return p.adapter.current?.onRelocate((info) => {
      if (info.byUser) {
        const v = p.adapter.current?.visible()
        const s = session.current
        const pos = posRef.current
        const u = v && s && pos && v.index === pos.section && v.range ? s.text.fromRendered(v.index, v.doc)[pos.index] : undefined
        const on = !!u && !!v?.range && v.range.isPointInRange(u.start.node, u.start.offset)
        setFollow(on)
        if (on) show()
      }
      mark()
    })
  }, [active])

  // Lock screen and headset buttons.
  useEffect(() => {
    const ms = typeof navigator === 'undefined' ? undefined : navigator.mediaSession
    if (!active || !ms) return
    const player = (): Player | undefined => session.current?.player
    const handlers: [MediaSessionAction, () => void][] = [
      ['play', () => player()?.toggle()],
      ['pause', () => player()?.pause()],
      ['stop', () => player()?.pause()],
      ['seekbackward', () => player()?.skip(-1)],
      ['seekforward', () => player()?.skip(1)],
      ['previoustrack', () => player()?.skipChapter(-1)],
      ['nexttrack', () => player()?.skipChapter(1)],
    ]
    const set = (a: MediaSessionAction, h: (() => void) | null): void => {
      try {
        ms.setActionHandler(a, h)
      } catch {
        // Action unsupported on this browser.
      }
    }
    for (const [a, h] of handlers) set(a, h)
    return () => {
      for (const [a] of handlers) set(a, null)
      ms.metadata = null
      ms.playbackState = 'none'
    }
  }, [active])

  useEffect(() => {
    const ms = typeof navigator === 'undefined' ? undefined : navigator.mediaSession
    if (!active || !ms) return
    ms.metadata = new MediaMetadata({ title: p.chapter || p.title || 'Đang nghe', artist: p.title, album: 'Tủ truyện Fiddle' })
    ms.playbackState = state.status === 'paused' ? 'paused' : 'playing'
  }, [active, p.title, p.chapter, state.status])

  return {
    state,
    active,
    following,
    startHere,
    toggle: () => session.current?.player.toggle(),
    pause: () => session.current?.player.pause(),
    skip: (d) => {
      setFollow(true)
      session.current?.player.skip(d)
    },
    skipChapter: (d) => {
      setFollow(true)
      session.current?.player.skipChapter(d)
    },
    locate: () => {
      setFollow(true)
      show()
    },
    stop,
    leave: () => {
      if (session.current) setFollow(false)
    },
  }
}
