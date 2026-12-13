import { useEffect, useRef, useState } from 'preact/hooks'
import type { AppDB } from '../../db/db'
import type { ReaderAdapter } from '../../reader/adapter'
import { createListenRecorder, type ListenRecorder } from '../../stats/listen-recorder'
import type { ListenQueue } from '../../stats/listen-queue'
import type { ListenMeta } from '../../tts/listen-session'
import { createAudioOut, type AudioOut } from '../../tts/audio-out'
import { createBookText, type ReaderBookText } from '../../tts/book-text'
import { getR2Config } from '../../config'
import { chooseEngine } from '../../tts/engine-choice'
import { createEngineStore, type EngineStore } from '../../tts/engines'
import { isBetaDevice } from '../../tts/hq-beta'
import type { HqController } from '../../tts/hq-controller'
import type { EngineInputs, PackState } from '../../tts/hq-types'
import {
  assignCharacterVoices,
  loadBookVoices,
  resetBookNarrator,
  resetCharacterVoices,
  setCharacterVoice,
  voiceFor,
  type BookVoicesV1,
} from '../../tts/book-voices'
import { loadBookGlossary, resolveCharacter, type Glossary } from '../../tts/glossary'
import { setHighlight } from '../../tts/highlight'
import { createPlayer, type Player, type PlayerState, type Pos } from '../../tts/player'
import { DEFAULT_AUDIO_PREFS, engineOf, loadAudioPrefs } from '../../tts/prefs'
import { indexAtRange, rangeOf } from '../../tts/segment'
import type { EngineName } from '../../tts/types'
import { loadProbe, saveProbe, staticGate } from '../../tts/vieneu-probe'
import { packState, vieneuUrls, VIENEU_CACHE } from '../../tts/vieneu-pack'
import { BUILTIN_VOICE_CATALOG } from '../../tts/voice-catalog-default'
import { createVoiceCatalogRepo } from '../../tts/voice-catalog-repo'
import type { VoiceCatalog } from '../../tts/voice-catalog'
import { packReady } from '../../tts/voice-pack'
import { useLiveQuery } from '../useLiveQuery'

interface Session {
  player: Player
  out: AudioOut
  store: EngineStore
  text: ReaderBookText
  /** Catalog and per-book data `voiceFor` reads; loaded once at the start of the session. */
  voices: { cat: VoiceCatalog; book: BookVoicesV1; genres: string[]; glossary: Glossary | null }
}

export interface Listen {
  state: PlayerState
  active: boolean
  /** The engine speaking now; null before the first sentence. */
  engine: EngineName | null
  /** Counts the automatic switches (upgrade, fallback); 0 until the first. */
  switchSeq: number
  /** 'hot': Turbo fell back because the phone slowed it down (heat). */
  switchReason: 'upgrade' | 'fallback' | 'hot' | null
  /** The page follows the voice; off once the reader turns a page themselves. */
  following: boolean
  /** Starts (or moves) reading to the page on screen. Call from a user gesture. */
  startHere(): void
  /** The book narrator changed in the voice sheet: re-read it; applies from the next sentence. */
  voicesChanged(): Promise<void>
  toggle(): void
  pause(): void
  skip(delta: number): void
  skipChapter(delta: 1 | -1): void
  /** Back to the sentence being read. */
  locate(): void
  stop(): void
  /** The reader moved on their own. */
  leave(): void
  glossary: Glossary | null
  catalog: VoiceCatalog
  characterVoices: Record<string, string>
  onChangeCharacterVoice(name: string, voiceId: string): Promise<void>
  onResetVoices(): Promise<void>
  activeSpeaker: { name: string; voiceLabel: string } | null
}

const IDLE: PlayerState = { status: 'idle', pos: null, utterance: null }

/** Set once by main.tsx; null when no R2 base url is configured (the recorder then does nothing). */
let listenQueue: ListenQueue | null = null

export function setListenQueue(q: ListenQueue | null): void {
  listenQueue = q
}

/** Set once by main.tsx; the controller that runs the high-quality voice download and probe. */
let hqController: HqController | null = null

export function setHqController(c: HqController | null): void {
  hqController = c
}

const EMPTY_BOOK: BookVoicesV1 = { v: 1, characters: {}, userSet: [] }

async function catalogOf(db: AppDB, r2Base: string | null): Promise<VoiceCatalog> {
  try {
    const presets = new Set<string>()
    try {
      const v = await import('../../tts/engines/vendor/vieneu-tts-web/dist/index.js')
      for (const x of await v.listVoices()) presets.add(x.name)
    } catch {
      // No preset list: the stored catalog cannot be checked, the built-in one is used.
    }
    return await createVoiceCatalogRepo({ db, baseUrl: r2Base, presets }).current()
  } catch {
    return BUILTIN_VOICE_CATALOG
  }
}

/** Everything `chooseEngine` needs, read from the device. Never throws. */
async function readInputs(db: AppDB, voice: string, hq: boolean, r2Base: string | null, cat: VoiceCatalog): Promise<EngineInputs> {
  const safe = async <T,>(f: () => Promise<T> | T, d: T): Promise<T> => {
    try {
      return await f()
    } catch {
      return d
    }
  }
  const fallback = engineOf(voice) === 'system' ? 'system' : 'tinyvoca'
  return {
    rollout: cat.rollout ?? 'on',
    beta: await safe(() => isBetaDevice(db), false),
    hq,
    pack: await safe<PackState>(() => packState({}, r2Base ?? ''), { s: 'absent' }),
    gate: await safe(() => staticGate(), { ok: false as const, why: 'unsupported' as const }),
    probe: (await safe(() => loadProbe(db), null))?.result ?? null,
    disabledThisSession: false,
    fallback,
  }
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
  const [engine, setEngine] = useState<EngineName | null>(null)
  const [sw, setSw] = useState<{ seq: number; reason: 'upgrade' | 'fallback' | 'hot' | null }>({ seq: 0, reason: null })
  const [active, setActive] = useState(false)
  const [glossary, setGlossary] = useState<Glossary | null>(null)
  const [catalog, setCatalog] = useState<VoiceCatalog>(BUILTIN_VOICE_CATALOG)
  const [characterVoices, setCharacterVoices] = useState<Record<string, string>>({})
  const [activeSpeaker, setActiveSpeaker] = useState<{ name: string; voiceLabel: string } | null>(null)
  const followRef = useRef(true)
  const posRef = useRef<Pos | null>(null)
  const session = useRef<Session | null>(null)
  const starting = useRef(false)
  const prefs = useLiveQuery(() => loadAudioPrefs(db), [db], DEFAULT_AUDIO_PREFS)
  const prefsRef = useRef(prefs)
  prefsRef.current = prefs
  // One recorder per hook instance; it never throws and never touches the reader.
  const [recorder] = useState<ListenRecorder>(() => createListenRecorder(listenQueue))
  /** The engine that is speaking now (from the player's `onEngine`); null before it said. */
  const playingRef = useRef<EngineName | null>(null)
  const lastPlayed = useRef<string | null>(null)
  const metaOf = (): ListenMeta => {
    const a = prefsRef.current
    return {
      book: p.bookId,
      engine: playingRef.current ?? (engineOf(a.voice) === 'system' ? 'system' : 'tinyvoca'),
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
    playingRef.current = null
    setEngine(null)
    lastPlayed.current = null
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
    const curSession = session.current
    if (st.utterance?.speaker && curSession?.voices.glossary && (playingRef.current === 'vieneu' || !playingRef.current)) {
      const char = resolveCharacter(curSession.voices.glossary, st.utterance.speaker)
      const voiceId = char ? curSession.voices.book.characters[char.name] : undefined
      const voice = voiceId ? curSession.voices.cat.voices.find((v) => v.id === voiceId) : undefined
      setActiveSpeaker(char && voice ? { name: char.name, voiceLabel: voice.preset } : null)
    } else {
      setActiveSpeaker(null)
    }
    if (import.meta.env.VITE_TTS_FAKE_VIENEU === '1' && st.status === 'playing' && st.pos) {
      const key = `${st.pos.section}:${st.pos.index}`
      if (lastPlayed.current !== key) {
        lastPlayed.current = key
        const w = window as unknown as { __ttsPlayed?: number[] }
        ;(w.__ttsPlayed ??= []).push(st.pos.index)
      }
    }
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
      const r2Base = getR2Config()?.baseUrl ?? null
      const cat = await catalogOf(db, r2Base)
      setCatalog(cat)
      const bookInitial = await loadBookVoices(db, p.bookId).catch(() => EMPTY_BOOK)
      const genres = (await db.books.get(p.bookId).catch(() => undefined))?.genres ?? []
      const readEmbedded = (a as { readVoiceGlossary?: () => Promise<string | null> }).readVoiceGlossary
      const loadedGlossary = await loadBookGlossary({
        slug: p.bookId,
        db,
        readEmbeddedText: readEmbedded ? () => readEmbedded() : undefined,
        fetchR2Text: r2Base
          ? async () => {
              const res = await fetch(`${r2Base}/books/${p.bookId}/voice_glossary.json`, { cache: 'no-cache' })
              if (res.status === 404) return null
              if (!res.ok) throw new Error(`HTTP ${res.status}`)
              return res.text()
            }
          : undefined,
      }).catch(() => null)
      const book = loadedGlossary
        ? await assignCharacterVoices({ db, slug: p.bookId, cat, glossary: loadedGlossary, genres }).catch(() => bookInitial)
        : bookInitial
      setGlossary(loadedGlossary)
      setCharacterVoices(book.characters)
      const a0 = prefsRef.current
      const chosen = chooseEngine(await readInputs(db, a0.voice, a0.hq, r2Base, cat))
      // The built-in voice pack matters only when that is the voice that will speak.
      const ok = chosen !== 'tinyvoca' || (await packReady())
      // Battery saver needs the built-in voice for the narration; it is checked only once the
      // saver is on (a Turbo start never touches the built-in pack otherwise).
      let tinyReady: boolean | null = chosen === 'tinyvoca' ? ok : null
      const saverOn = (): boolean => {
        if (!prefsRef.current.hqSaver || engineOf(prefsRef.current.voice) !== 'tinyvoca') return false
        if (tinyReady === null) {
          tinyReady = false
          void packReady()
            .then((ready) => {
              tinyReady = ready
              if (ready) session.current?.player.voicesChanged()
            })
            .catch(() => {})
        }
        return tinyReady
      }
      if (!ok || p.adapter.current !== a) {
        out.close()
        if (!ok) p.onNeedVoice()
        return
      }
      const store = createEngineStore({
        vieneu: async () => {
          if (!r2Base) throw new Error('Chưa có địa chỉ gói giọng chất lượng cao')
          const nav = navigator as Navigator & { deviceMemory?: number }
          const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
          return {
            files: vieneuUrls(r2Base),
            cacheName: VIENEU_CACHE,
            prefillWorker: !coarse || (nav.deviceMemory ?? 0) >= 6,
            catalog: () => cat,
          }
        },
      })
      const text = createBookText(a)
      const voices = { cat, book, genres, glossary: loadedGlossary }
      const player = createPlayer({
        text,
        out,
        prefs: prefsRef.current,
        engineFor: (e) => store.engineFor(e),
        voiceFor: (u, e) => {
          const saver = e === 'vieneu' && saverOn()
          return voiceFor(u, { engine: e as EngineName, prefs: prefsRef.current, ...voices, saver })
        },
        onEngine: (e) => {
          playingRef.current = e.name as EngineName
          setEngine(e.name as EngineName)
          if (e.reason === 'upgrade' || e.reason === 'fallback') {
            const reason = e.hot ? 'hot' : e.reason
            setSw((o) => ({ seq: o.seq + 1, reason }))
          }
        },
        release: (e) => store.release(e as EngineName),
        onNeedVoice: () => p.onNeedVoice(),
        onSlow: () => {
          void (async () => {
            const old = await loadProbe(db).catch(() => null)
            await saveProbe(db, {
              rtf: old?.rtf ?? 0,
              firstAudioMs: old?.firstAudioMs ?? 0,
              appVersion: old?.appVersion ?? __APP_VERSION__,
              at: Date.now(),
              result: 'slow',
            })
          })().catch(() => {})
        },
        onState,
      })
      session.current = { player, out, store, text, voices }
      setActive(true)
      if (chosen === 'vieneu') player.useEngine('vieneu', 'user')
      player.start(pageStart(text))
    })().finally(() => {
      starting.current = false
    })
  }

  /** Compares the engine the inputs now choose with the one speaking, and moves the player. */
  const reconcile = (): Promise<void> => reconcileNow().catch(() => {})
  const reconcileNow = async (): Promise<void> => {
    const s = session.current
    if (!s) return
    const a = prefsRef.current
    const r2Base = getR2Config()?.baseUrl ?? null
    const inputs = await readInputs(db, a.voice, a.hq, r2Base, s.voices.cat)
    if (session.current !== s) return
    const want = chooseEngine({ ...inputs, disabledThisSession: s.player.disabledThisSession() })
    const now = playingRef.current
    if (want === 'vieneu' && now !== 'vieneu') s.player.useEngine('vieneu', 'upgrade')
    else if (want !== 'vieneu' && now === 'vieneu') s.player.useEngine(want, 'user')
  }

  // The pack turned ready or was deleted, or the reader flipped "Giọng chất lượng cao".
  useEffect(() => {
    if (!active) return
    void reconcile()
    return hqController?.subscribe(() => void reconcile())
  }, [active, prefs.hq, prefs.voice])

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
    engine,
    switchSeq: sw.seq,
    switchReason: sw.reason,
    following,
    startHere,
    /** The book's narrator changed (voice sheet): re-read it so the next sentence uses it. */
    voicesChanged: async () => {
      const s = session.current
      if (!s) return
      s.voices.book = await loadBookVoices(db, p.bookId).catch(() => EMPTY_BOOK)
      if (session.current === s) s.player.voicesChanged()
    },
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
    glossary,
    catalog,
    characterVoices,
    onChangeCharacterVoice: async (name: string, voiceId: string) => {
      await setCharacterVoice(db, p.bookId, name, voiceId)
      const s = session.current
      const next = await loadBookVoices(db, p.bookId).catch(() => EMPTY_BOOK)
      setCharacterVoices(next.characters)
      if (s) {
        s.voices.book = next
        s.player.voicesChanged()
      }
    },
    onResetVoices: async () => {
      await resetBookNarrator(db, p.bookId)
      await resetCharacterVoices(db, p.bookId)
      const s = session.current
      let next = await loadBookVoices(db, p.bookId).catch(() => EMPTY_BOOK)
      if (s?.voices.glossary) {
        next = await assignCharacterVoices({
          db,
          slug: p.bookId,
          cat: s.voices.cat,
          glossary: s.voices.glossary,
          genres: s.voices.genres,
        }).catch(() => next)
      }
      setCharacterVoices(next.characters)
      if (s) {
        s.voices.book = next
        s.player.voicesChanged()
      }
    },
    activeSpeaker,
  }
}
