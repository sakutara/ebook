import type { AudioOut } from './audio-out'
import { deviceVoiceFor } from './book-voices'
import { prosodyFor } from './prosody'
import { engineOf, type AudioPrefs } from './prefs'
import type { BookText, BufferEngine, Engine, Pcm, SpeakParams, Utterance } from './types'

export interface Pos {
  section: number
  index: number
}

export type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error'

export interface PlayerState {
  status: PlayerStatus
  pos: Pos | null
  utterance: Utterance | null
  /** Set with status 'error'. */
  message?: string
}

export interface PlayerDeps {
  text: BookText
  /** Resolves the engine a voice belongs to (may load a model). */
  engineFor(engine: string): Promise<Engine>
  out: AudioOut
  prefs: AudioPrefs
  /** The voice for one utterance on an engine; default is the reader's settings. */
  voiceFor?(u: Utterance, engine: string): string
  /** The engine now speaking changed (once per switch). */
  onEngine?(e: { name: string; reason: 'start' | 'upgrade' | 'fallback' | 'user' }): void
  /** Frees a heavy engine (Turbo, about 350 to 500 MB) once the player has left it. */
  release?(engine: string): void
  /** The fallback engine could not start: the player has paused and the reader must get a voice. */
  onNeedVoice?(): void
  /** An underrun made the fallback happen: record the probe result `slow`. */
  onSlow?(): void
  onState(s: PlayerState): void
}

/** A buffer engine that can hand over audio in pieces while it renders (Turbo). */
interface PieceEngine extends BufferEngine {
  synth(text: string, p: SpeakParams, opt?: { onPiece?: (pcm: Pcm) => void }): Promise<Pcm>
}

export interface Player {
  /** Starts from a position (or the next one that can be read). */
  start(pos: Pos): void
  toggle(): void
  pause(): void
  /** Moves by sentences. */
  skip(delta: number): void
  /** Moves by chapters; back goes to this chapter's start first. */
  skipChapter(delta: 1 | -1): void
  setPrefs(p: AudioPrefs): void
  /** Voice settings or catalog changed: drops and re-renders queued items not yet playing. */
  voicesChanged(): void
  /**
   * 'upgrade' changes engine at a sentence boundary; 'user' restarts the current sentence at
   * once on the named engine. 'fallback' is automatic and ignored here.
   */
  useEngine(name: string, reason: 'upgrade' | 'fallback' | 'user'): void
  /** True after Turbo failed or was too slow in this session (until `stop()`). */
  disabledThisSession(): boolean
  stop(): void
}

/** Sentences rendered ahead of the one being spoken. */
const AHEAD = 4
const MAX_FAILURES = 3
/** Underrun: the next render is still pending this long after the clip ended; twice within the window. */
const UNDERRUN_WAIT_MS = 1500
const UNDERRUN_WINDOW_MS = 60_000
const TURBO = 'vieneu'
class Underrun extends Error {}
const isCrash = (e: unknown): boolean => e instanceof Error && e.name === 'EngineFailure'
/**
 * Turbo look-ahead is counted in seconds of estimated audio: keep at least TURBO_MIN_S
 * queued (rides over short background throttles) and never more than TURBO_MAX_S (battery cap).
 * The estimate is text length over a typical Vietnamese reading rate (about 14 characters
 * per second at speed 1); it is an estimate only.
 */
const TURBO_MIN_S = 20
const TURBO_MAX_S = 60
const CHARS_PER_SECOND = 14
export const estimateSeconds = (text: string, rate: number): number => text.length / CHARS_PER_SECOND / Math.max(0.1, rate)

interface Item {
  pos: Pos
  u: Utterance
}

interface Queued {
  item: Item
  engine: string
  voice: string
  eng: Engine
  pcm: Promise<Pcm> | null
  /** Render by the engine being upgraded to, for an item rendered before it was ready. */
  alt?: Queued
  done?: boolean
  /** Streamed first item: pieces go to this clip as they arrive. */
  sink?: { push(pcm: Pcm): void; finish(gapSeconds: number): Promise<void> }
  pieces?: number
}

export function createPlayer(deps: PlayerDeps): Player {
  const { text, out } = deps
  let prefs = deps.prefs
  let token = 0
  let engine: Engine | null = null
  /** Paused in the middle of a clip that the audio clock still holds. */
  let suspended = false
  /** Drops and re-renders the queue of the running pass, if any. */
  let requeue: (() => void) | null = null
  /** Set once an upgrade engine has loaded; later runs start on it. Never goes back. */
  let upgraded: { name: string; eng: Engine } | null = null
  /** Hands a loaded engine to the running pass, if any. */
  let bridge: ((name: string, e: Engine) => void) | null = null
  /** Turbo failed or was too slow: no Turbo again until `stop()`. */
  let disabled = false
  /** Engine chosen by the user: runs start on it. */
  let forced: string | null = null
  let userPending = false
  const fallbackName = (): string => engineOf(prefs.voice)
  const voiceOf = (u: Utterance, name: string): string =>
    deps.voiceFor ? deps.voiceFor(u, name) : deviceVoiceFor(u, prefs)
  let state: PlayerState = { status: 'idle', pos: null, utterance: null }

  const set = (s: Partial<PlayerState>): void => {
    state = { ...state, message: undefined, ...s }
    deps.onState(state)
  }

  async function itemAt(pos: Pos): Promise<Item | null> {
    let { section, index } = pos
    while (section >= 0 && section < text.sectionCount()) {
      const list = await text.utterances(section)
      if (index < list.length) return { pos: { section, index: Math.max(0, index) }, u: list[Math.max(0, index)] }
      section++
      index = 0
    }
    return null
  }

  const after = (p: Pos): Pos => ({ section: p.section, index: p.index + 1 })

  async function before(p: Pos): Promise<Pos> {
    if (p.index > 0) return { section: p.section, index: p.index - 1 }
    for (let s = p.section - 1; s >= 0; s--) {
      const n = (await text.utterances(s)).length
      if (n > 0) return { section: s, index: n - 1 }
    }
    return p
  }

  function halt(): void {
    token++
    suspended = false
    requeue = null
    bridge = null
    engine?.flush()
    out.stopClip()
  }

  async function run(from: Pos): Promise<void> {
    const my = ++token
    const live = (): boolean => my === token
    set({ status: 'loading' })
    try {
      const first0 = forced ?? (disabled ? fallbackName() : upgraded ? upgraded.name : engineOf(prefs.voice))
      const eng = !forced && !disabled && upgraded ? upgraded.eng : await deps.engineFor(first0)
      if (!live()) return
      engine = eng
      if (userPending) {
        userPending = false
        deps.onEngine?.({ name: first0, reason: 'user' })
      }
      let streamNext = first0 === TURBO
      const engines = new Map<string, Engine>([[first0, eng]])
      const queue: Queued[] = []
      let tail: Pos | null = from
      let gen = 0
      let target = first0
      let up = null as { name: string; eng: Engine } | null
      let flipped = false
      const secondsQueued = (): number => queue.reduce((n, q) => n + estimateSeconds(q.item.u.text, prefs.rate), 0)
      const wantMore = (): boolean => {
        const kind = (engines.get(target) ?? eng).kind
        if (kind !== 'buffer') return queue.length <= 0
        if (target !== 'vieneu') return queue.length <= AHEAD
        const s = secondsQueued()
        return s < TURBO_MIN_S && s < TURBO_MAX_S
      }
      const fill = async (): Promise<void> => {
        const mine = gen
        while (tail && wantMore()) {
          const item: Item | null = await itemAt(tail)
          if (!live() || mine !== gen) return
          if (!item) {
            tail = null
            return
          }
          const voice = voiceOf(item.u, target)
          const name = engineOf(voice)
          let e = engines.get(name)
          if (!e) {
            e = await deps.engineFor(name)
            if (!live() || mine !== gen) return
            engines.set(name, e)
          }
          tail = after(item.pos)
          const q: Queued = { item, engine: name, voice, eng: e, pcm: null }
          if (e.kind === 'buffer') {
            const params = prosodyFor(item.u, prefs, voice)
            if (name === TURBO) {
              const opt: { onPiece?: (pcm: Pcm) => void } = {}
              if (streamNext) {
                // The first Turbo item after a start or jump plays pieces as they are made.
                streamNext = false
                const sink = out.playVoicePieces({ rate: params.rate, stretch: true })
                q.sink = sink
                q.pieces = 0
                opt.onPiece = (piece) => {
                  q.pieces = (q.pieces ?? 0) + 1
                  sink.push(piece)
                }
              }
              q.pcm = (e as PieceEngine).synth(item.u.text, params, opt)
            } else q.pcm = e.synth(item.u.text, params)
            q.pcm.then(() => void (q.done = true), () => {})
          }
          // Rejections are handled when the clip's turn comes; never "unhandled" before that.
          q.pcm?.catch(() => {})
          queue.push(q)
        }
      }
      const renderNew = (q: Queued, e: Engine): Queued => {
        const voice = voiceOf(q.item.u, up?.name ?? target)
        const pcm = e.kind === 'buffer' ? e.synth(q.item.u.text, prosodyFor(q.item.u, prefs, voice)) : null
        const alt: Queued = { item: q.item, engine: engineOf(voice), voice, eng: e, pcm }
        pcm?.then(() => void (alt.done = true), () => {})
        return alt
      }
      bridge = (name, e) => {
        if (e.kind !== 'buffer' || up || name === target) return
        engines.set(name, e)
        up = { name, eng: e }
        target = name
        for (const q of queue) q.alt = renderNew(q, e)
      }
      out.setVolumes(prefs)
      void out.setMusic(prefs.music)
      out.fadeMusic(true)
      let first = true
      let failures = 0
      let filling = fill()
      requeue = () => {
        gen++
        if (queue.length > 0) tail = queue[0].item.pos
        queue.length = 0
        filling = filling.then(fill)
        filling.catch(() => {})
      }
      let turboFails = 0
      const recentUnderruns: number[] = []
      /** The pending Turbo render, or an Underrun once it has been late twice within a minute. */
      const awaitRender = async (q: Queued, counts: boolean): Promise<Pcm> => {
        if (!q.pcm) throw new Error('no render')
        if (q.done || !counts) return q.pcm
        let timer: ReturnType<typeof setTimeout> | undefined
        const late = new Promise<'late'>((r) => void (timer = setTimeout(() => r('late'), UNDERRUN_WAIT_MS)))
        try {
          const got = await Promise.race([q.pcm, late])
          if (got !== 'late') return got
        } finally {
          clearTimeout(timer)
        }
        const now = Date.now()
        while (recentUnderruns.length > 0 && now - recentUnderruns[0] >= UNDERRUN_WINDOW_MS) recentUnderruns.shift()
        recentUnderruns.push(now)
        if (recentUnderruns.length >= 2) throw new Underrun('Turbo is too slow')
        return q.pcm
      }
      /** Re-renders the failed item on the fallback engine; null when it cannot start (player paused). */
      const toFallback = async (q: Queued, slow: boolean): Promise<Queued | null> => {
        disabled = true
        upgraded = null
        bridge = null
        up = null
        out.stopClip()
        engines.get(TURBO)?.flush()
        engines.delete(TURBO)
        deps.release?.(TURBO)
        if (slow) deps.onSlow?.()
        const name = fallbackName()
        let e: Engine | null = null
        try {
          e = engines.get(name) ?? (await deps.engineFor(name))
        } catch (err) {
          console.warn('fallback engine could not start', err)
        }
        if (!live()) return null
        if (!e) {
          requeue = null
          out.fadeMusic(false)
          out.pause()
          set({ status: 'paused', pos: q.item.pos, utterance: q.item.u })
          deps.onNeedVoice?.()
          return null
        }
        engines.set(name, e)
        target = name
        engine = e
        const voice = voiceOf(q.item.u, name)
        const again: Queued = { item: q.item, engine: engineOf(voice), voice, eng: e, pcm: null }
        if (e.kind === 'buffer') {
          again.pcm = e.synth(q.item.u.text, prosodyFor(q.item.u, prefs, voice))
          again.pcm.catch(() => {})
        }
        // Whatever Turbo had queued after this item is dropped and rendered again.
        gen++
        queue.length = 0
        tail = after(q.item.pos)
        filling = filling.then(fill)
        filling.catch(() => {})
        deps.onEngine?.({ name, reason: 'fallback' })
        return again
      }
      for (;;) {
        if (queue.length === 0) await filling
        if (!live()) return
        let next = queue.shift()
        if (!next) break
        if (up && next.engine !== up.name) {
          // Bridge: the new render plays from the first boundary where it has resolved, then always.
          const alt = next.alt ?? renderNew(next, up.eng)
          if (flipped || alt.done) {
            if (!flipped) {
              flipped = true
              if (engine && engine !== up.eng) engine.flush()
              deps.onEngine?.({ name: up.name, reason: 'upgrade' })
            }
            next = alt
          }
        }
        // Fills run one after another, so utterances are queued in order.
        filling = filling.then(fill)
        filling.catch(() => {})
        if (next.item.u.chapterStart && !first && prefs.jingle !== '') {
          out.fadeMusic(false)
          await out.wait(0.6)
          if (!live()) return
          await out.playJingle(prefs.jingle)
          if (!live()) return
          out.fadeMusic(true)
        }
        const firstOfRun = first
        first = false
        for (;;) {
          const { pos, u } = next.item
          const { voice, eng: cur } = next
          engine = cur
          const p = prosodyFor(u, prefs, voice)
          const turbo = next.engine === TURBO
          try {
            if (next.sink) {
              // Streamed: audible as soon as the first piece arrives.
              set({ status: suspended ? 'paused' : 'playing', pos, utterance: u })
              const whole = await next.pcm
              if (!live()) return
              if (whole && !next.pieces) next.sink.push(whole)
              await next.sink.finish(p.gapSeconds)
            } else {
              let pcm: Pcm | null = null
              if (next.pcm) {
                pcm = await awaitRender(next, turbo && !firstOfRun)
                if (!live()) return
              }
              set({ status: suspended ? 'paused' : 'playing', pos, utterance: u })
              if (pcm) await out.playVoice(pcm, p.gapSeconds, turbo ? { rate: p.rate, stretch: true } : undefined)
              else if (cur.kind === 'live') {
                await cur.speak(u.text, { ...p, volume: prefs.voiceVolume })
                if (live()) await out.wait(p.gapSeconds)
              }
            }
            failures = 0
            if (turbo) turboFails = 0
            break
          } catch (e) {
            if (!live()) return
            if (turbo && !disabled) {
              // A Turbo crash, a second failure in a row, or a second underrun: fall back.
              const slow = e instanceof Underrun
              if (slow || isCrash(e) || ++turboFails >= 2) {
                const again = await toFallback(next, slow)
                if (!again) return
                next = again
                failures = 0
                turboFails = 0
                continue
              }
              break
            }
            // One sentence that cannot be rendered is skipped; a broken engine is reported.
            if (++failures >= MAX_FAILURES) throw e
            break
          }
        }
        if (!live()) return
      }
      requeue = null
      out.fadeMusic(false)
      set({ status: 'idle', utterance: null })
    } catch (e) {
      if (!live()) return
      out.fadeMusic(false)
      set({ status: 'error', message: e instanceof Error ? e.message : String(e) })
    }
  }

  function pause(): void {
    if (state.status !== 'playing' && state.status !== 'loading') return
    if (engine?.kind === 'live' || state.status === 'loading') halt()
    else suspended = true
    out.pause()
    set({ status: 'paused' })
  }

  /** Positions asked for while one is still being looked up are dropped. */
  async function jump(find: () => Promise<Pos | null>): Promise<void> {
    if (!state.pos) return
    halt()
    const my = token
    out.resume()
    const pos = await find()
    if (my === token) await run(pos ?? (state.pos as Pos))
  }

  return {
    start(pos) {
      halt()
      out.unlock()
      out.resume()
      set({ status: 'loading', pos })
      void run(pos)
    },
    toggle() {
      if (state.status === 'playing' || state.status === 'loading') pause()
      else if (suspended) {
        suspended = false
        out.resume()
        set({ status: 'playing' })
      } else if (state.pos) {
        halt()
        out.resume()
        void run(state.pos)
      }
    },
    pause,
    skip(delta) {
      const at = state.pos
      if (at) void jump(() => (delta > 0 ? Promise.resolve(after(at)) : before(at)))
    },
    skipChapter(delta) {
      const at = state.pos
      if (!at) return
      void jump(async () => {
        if (delta === 1) {
          for (let p: Pos | null = after(at); p; ) {
            const item: Item | null = await itemAt(p)
            if (!item) return null
            if (item.u.chapterStart) return item.pos
            p = after(item.pos)
          }
          return null
        }
        // Within the first sentences of a chapter "back" means the previous one.
        let p = at
        for (let i = 0; i < 2; i++) p = await before(p)
        for (;;) {
          const item = await itemAt(p)
          if (!item || item.u.chapterStart) return p
          const b = await before(p)
          if (b.section === p.section && b.index === p.index) return p
          p = b
        }
      })
    },
    voicesChanged() {
      requeue?.()
    },
    useEngine(name, reason) {
      if (reason === 'user') {
        upgraded = null
        bridge = null
        forced = name
        const at = state.pos
        if (!at || state.status === 'idle' || state.status === 'error') {
          deps.onEngine?.({ name, reason: 'user' })
          return
        }
        const wasPaused = state.status === 'paused'
        halt()
        if (wasPaused) {
          deps.onEngine?.({ name, reason: 'user' })
          return
        }
        userPending = true
        out.resume()
        void run(at)
        return
      }
      if (reason !== 'upgrade' || disabled) return
      if (upgraded?.name === name) return
      forced = null
      deps.engineFor(name).then(
        (e) => {
          if (upgraded) return
          upgraded = { name, eng: e }
          if (bridge) bridge(name, e)
          else deps.onEngine?.({ name, reason: 'upgrade' })
        },
        (e) => console.warn('upgrade pre-load failed; keeping the current voice', e),
      )
    },
    setPrefs(next) {
      const old = prefs
      prefs = next
      out.setVolumes(next)
      if (state.status === 'idle' || state.status === 'error') return
      if (old.music !== next.music) void out.setMusic(next.music)
      const hqDialogueChanged = (['male_young', 'female_young', 'male_old', 'female_old'] as const).some(
        (g) => (old.hqDialogueVoices?.[g] ?? '') !== (next.hqDialogueVoices?.[g] ?? ''),
      )
      const voiceChanged =
        hqDialogueChanged ||
        (['voice', 'dialogueVoice', 'rate', 'pitch', 'expressive'] as const).some((k) => old[k] !== next[k])
      if (!voiceChanged) return
      // The sentence being spoken is never restarted: queued ones are re-rendered.
      requeue?.()
    },
    disabledThisSession: () => disabled,
    stop() {
      halt()
      upgraded = null
      disabled = false
      forced = null
      userPending = false
      set({ status: 'idle', utterance: null, pos: null })
    },
  }
}
