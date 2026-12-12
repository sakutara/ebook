import type { AudioOut } from './audio-out'
import { deviceVoiceFor } from './book-voices'
import { prosodyFor } from './prosody'
import { engineOf, type AudioPrefs } from './prefs'
import type { BookText, Engine, Pcm, Utterance } from './types'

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
  onState(s: PlayerState): void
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
  /** Changes engine at a sentence boundary. Only 'upgrade' is handled here. */
  useEngine(name: string, reason: 'upgrade' | 'fallback' | 'user'): void
  stop(): void
}

/** Sentences rendered ahead of the one being spoken. */
const AHEAD = 4
const MAX_FAILURES = 3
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
      const first0 = upgraded ? upgraded.name : engineOf(prefs.voice)
      const eng = upgraded ? upgraded.eng : await deps.engineFor(first0)
      if (!live()) return
      engine = eng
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
          const pcm = e.kind === 'buffer' ? e.synth(item.u.text, prosodyFor(item.u, prefs, voice)) : null
          // Rejections are handled when the clip's turn comes; never "unhandled" before that.
          pcm?.catch(() => {})
          queue.push({ item, engine: name, voice, eng: e, pcm })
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
        const { pos, u } = next.item
        const { voice, eng: cur } = next
        engine = cur
        const p = prosodyFor(u, prefs, voice)
        if (u.chapterStart && !first && prefs.jingle !== '') {
          out.fadeMusic(false)
          await out.wait(0.6)
          if (!live()) return
          await out.playJingle(prefs.jingle)
          if (!live()) return
          out.fadeMusic(true)
        }
        first = false
        try {
          let pcm: Pcm | null = null
          if (next.pcm) {
            pcm = await next.pcm
            if (!live()) return
          }
          set({ status: suspended ? 'paused' : 'playing', pos, utterance: u })
          if (pcm) await out.playVoice(pcm, p.gapSeconds)
          else if (cur.kind === 'live') {
            await cur.speak(u.text, { ...p, volume: prefs.voiceVolume })
            if (live()) await out.wait(p.gapSeconds)
          }
          failures = 0
        } catch (e) {
          if (!live()) return
          // One sentence that cannot be rendered is skipped; a broken engine is reported.
          if (++failures >= MAX_FAILURES) throw e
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
      if (reason !== 'upgrade') return
      if (upgraded?.name === name) return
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
      const voiceChanged = (['voice', 'dialogueVoice', 'rate', 'pitch', 'expressive'] as const).some((k) => old[k] !== next[k])
      if (!voiceChanged) return
      // The sentence being spoken is never restarted: queued ones are re-rendered.
      requeue?.()
    },
    stop() {
      halt()
      upgraded = null
      set({ status: 'idle', utterance: null, pos: null })
    },
  }
}
