import { describe, expect, it, vi } from 'vitest'
import type { AudioOut } from '../../src/tts/audio-out'
import { createPlayer, type PlayerState } from '../../src/tts/player'
import { cleanAudioPrefs, DEFAULT_AUDIO_PREFS, type AudioPrefs } from '../../src/tts/prefs'
import { prosodyFor } from '../../src/tts/prosody'
import type { BufferEngine, SpeakParams, Utterance } from '../../src/tts/types'
import { EngineFailure } from '../../src/tts/engines/vieneu'
import g2p from '../../src/tts/engines/vendor/tinyvoca-g2p.js'

const node = document.createTextNode('x')
const utt = (text: string, extra: Partial<Utterance> = {}): Utterance => ({
  text,
  start: { node, offset: 0 },
  end: { node, offset: 1 },
  pause: 'sentence',
  heading: false,
  dialogue: false,
  chapterStart: false,
  ...extra,
})

const BOOK = [
  [utt('c1', { chapterStart: true }), utt('a1'), utt('a2')],
  [], // a cover: nothing to read
  [utt('c2', { chapterStart: true }), utt('b1')],
]

function setup(prefs: Partial<AudioPrefs> = {}, book = BOOK, synth?: BufferEngine['synth']) {
  const log: string[] = []
  const states: PlayerState[] = []
  let release: (() => void) | null = null
  const hold = (): Promise<void> =>
    new Promise((resolve) => {
      release = () => {
        release = null
        resolve()
      }
    })
  const out: AudioOut = {
    unlock: () => {},
    playVoice: (pcm) => {
      log.push(`say ${String.fromCharCode(...pcm.samples)}`)
      return hold()
    },
    wait: async () => {},
    playJingle: async (id) => void log.push(`jingle ${id}`),
    setMusic: async (id) => void log.push(`music ${id}`),
    fadeMusic: (up) => void log.push(up ? 'fade in' : 'fade out'),
    setVolumes: () => {},
    stopClip: () => release?.(),
    pause: () => void log.push('pause'),
    resume: () => {},
    close: () => {},
  }
  const params: SpeakParams[] = []
  const engine: BufferEngine = {
    kind: 'buffer',
    synth:
      synth ??
      (async (text, p) => {
        params.push(p)
        return { samples: Float32Array.from(text, (c) => c.charCodeAt(0)), sampleRate: 24000 }
      }),
    flush: vi.fn(),
  }
  const player = createPlayer({
    text: { sectionCount: () => book.length, utterances: async (i) => book[i] },
    out,
    prefs: { ...DEFAULT_AUDIO_PREFS, ...prefs },
    engineFor: async () => engine,
    onState: (s) => states.push(s),
  })
  const settle = () => new Promise((r) => setTimeout(r, 5))
  const said = () => log.filter((l) => l.startsWith('say ')).map((l) => l.slice(4))
  const end = async () => {
    release?.()
    await settle()
  }
  return { player, log, said, states, settle, end, params, last: () => states.at(-1) as PlayerState }
}

describe('tts player', () => {
  it('audiobook.play.order: reads on across sections, skipping empty ones, then stops', async () => {
    const t = setup({ jingle: '' })
    t.player.start({ section: 0, index: 1 })
    await t.settle()
    for (let i = 0; i < 4; i++) await t.end()
    expect(t.said()).toEqual(['a1', 'a2', 'c2', 'b1'])
    expect(t.last().status).toBe('idle')
    // 'idle' means the end: it must not show up on the way in.
    expect(t.states.slice(0, -1).some((s) => s.status === 'idle')).toBe(false)
  })

  it('audiobook.jingle.between: music fades, the chapter sound plays alone, then reading goes on', async () => {
    const t = setup({ jingle: 'builtin:chuong', music: 'builtin:mua' })
    t.player.start({ section: 0, index: 2 })
    await t.settle()
    await t.end()
    expect(t.log).toEqual(['music builtin:mua', 'fade in', 'say a2', 'fade out', 'jingle builtin:chuong', 'fade in', 'say c2'])
  })

  it('audiobook.jingle.first: no chapter sound when listening starts on a chapter', async () => {
    const t = setup()
    t.player.start({ section: 0, index: 0 })
    await t.settle()
    expect(t.log.some((l) => l.startsWith('jingle'))).toBe(false)
  })

  it('audiobook.play.pause: pausing keeps the place in the sentence', async () => {
    const t = setup()
    t.player.start({ section: 0, index: 0 })
    await t.settle()
    t.player.toggle()
    expect(t.last().status).toBe('paused')
    t.player.toggle()
    expect(t.last().status).toBe('playing')
    expect(t.said()).toEqual(['c1'])
  })

  it('audiobook.play.skip: sentence and chapter skips', async () => {
    const t = setup()
    t.player.start({ section: 0, index: 0 })
    await t.settle()
    t.player.skip(1)
    await t.settle()
    t.player.skipChapter(1)
    await t.settle()
    t.player.skip(-1)
    await t.settle()
    expect(t.said()).toEqual(['c1', 'a1', 'c2', 'a2'])
    t.player.skipChapter(1)
    await t.settle()
    t.player.skipChapter(1) // none left: carries on
    await t.settle()
    expect(t.said().slice(4)).toEqual(['c2', 'c2'])
    t.player.skipChapter(-1)
    await t.settle()
    expect(t.said().at(-1)).toBe('c1')
  })

  it('audiobook.voice.change: a new voice applies from the next sentence, the current one is never restarted', async () => {
    const t = setup()
    t.player.start({ section: 0, index: 1 })
    await t.settle()
    expect(t.said()).toEqual(['a1'])
    t.player.setPrefs({ ...DEFAULT_AUDIO_PREFS, voice: 'tinyvoca:2' })
    await t.settle()
    expect(t.said()).toEqual(['a1'])
    await t.end()
    expect(t.said()).toEqual(['a1', 'a2'])
    expect(t.params.at(-1)?.voice).toBe('tinyvoca:2')
    expect(t.params.some((p) => p.voice === 'tinyvoca:2')).toBe(true)
  })

  it('audiobook.voice.change.paused: a speed change while paused resumes the same clip', async () => {
    const t = setup()
    t.player.start({ section: 0, index: 1 })
    await t.settle()
    t.player.toggle()
    t.player.setPrefs({ ...DEFAULT_AUDIO_PREFS, rate: 1.3 })
    await t.settle()
    expect(t.said()).toEqual(['a1'])
    t.player.toggle()
    await t.settle()
    expect(t.said()).toEqual(['a1'])
    await t.end()
    expect(t.said()).toEqual(['a1', 'a2'])
    expect(t.params.at(-1)?.rate).toBeCloseTo(1.3)
  })

  it('audiobook.follow.page: playing with pos is emitted once per item, never for renders or re-renders', async () => {
    const t = setup({ jingle: '' })
    t.player.start({ section: 0, index: 1 })
    await t.settle()
    expect(t.states.filter((s) => s.status === 'playing').map((s) => s.pos?.index)).toEqual([1])
    t.player.setPrefs({ ...DEFAULT_AUDIO_PREFS, jingle: '', voice: 'tinyvoca:0' })
    await t.settle()
    expect(t.states.filter((s) => s.status === 'playing')).toHaveLength(1)
    await t.end()
    expect(t.states.filter((s) => s.status === 'playing').map((s) => s.pos?.index)).toEqual([1, 2])
  })

  it('audiobook.play.failure: one bad sentence is skipped, a broken voice is reported', async () => {
    const one = setup({}, BOOK, async (text) => {
      if (text === 'a1') throw new Error('x')
      return { samples: Float32Array.from(text, (c) => c.charCodeAt(0)), sampleRate: 1 }
    })
    one.player.start({ section: 0, index: 1 })
    await one.settle()
    expect(one.said()).toEqual(['a2'])
    const all = setup({}, BOOK, async () => {
      throw new Error('hỏng')
    })
    all.player.start({ section: 0, index: 0 })
    await all.settle()
    expect(all.last()).toMatchObject({ status: 'error', message: 'hỏng' })
  })

  it('audiobook.style.prosody: lines are shaded by kind, and dialogue may have its own voice', () => {
    const p: AudioPrefs = { ...DEFAULT_AUDIO_PREFS, dialogueVoice: 'tinyvoca:2' }
    const plain = prosodyFor(utt('Trời mưa.'), p)
    expect(plain).toMatchObject({ voice: 'tinyvoca:1', rate: 1, pitch: 0 })
    expect(prosodyFor(utt('“Ai đó?”', { dialogue: true }), p).pitch).toBeGreaterThan(plain.pitch)
    expect(prosodyFor(utt('“Ai đó?”', { dialogue: true }), p).voice).toBe('tinyvoca:2')
    expect(prosodyFor(utt('Thế rồi…'), p).rate).toBeLessThan(1)
    expect(prosodyFor(utt('Chương 1', { heading: true }), p).gapSeconds).toBeGreaterThan(plain.gapSeconds)
    expect(prosodyFor(utt('Đi!'), { ...p, expressive: false }).pitch).toBe(0)
  })

  it('audiobook.prefs.clean: invalid settings fall back', () => {
    expect(cleanAudioPrefs(undefined)).toEqual(DEFAULT_AUDIO_PREFS)
    expect(cleanAudioPrefs({ voice: 'x', rate: 9, musicVolume: -1 })).toMatchObject({ voice: 'tinyvoca:1', rate: 1.5, musicVolume: 0 })
    expect(cleanAudioPrefs({ voice: 'system:a', dialogueVoice: 'tinyvoca:1' }).dialogueVoice).toBe('')
  })

  it('audiobook.voice.g2p: the vendored front-end reads Vietnamese numbers and returns aligned ids', () => {
    expect(g2p.normalizeText('Chương 12: Gió nổi')).toBe('Chương mười hai: Gió nổi')
    const u = g2p.phonemize('Trời mưa.')
    expect(u.phonemeIds.length).toBeGreaterThan(4)
    expect(u.toneIds).toHaveLength(u.phonemeIds.length)
    expect(g2p.stressFeatures(u, 1)).toHaveLength(u.phonemeIds.length * 3)
  })

  describe('audiobook.switch.upgrade: look-ahead and bridge', () => {
    const sentence = (n: number, len = 14) => `s${n}`.padEnd(len, '.')
    function rig(count: number, opts: { loadMs?: number; synthMs?: number; failLoad?: boolean; len?: number } = {}) {
      const book = [Array.from({ length: count }, (_, i) => utt(sentence(i, opts.len)))]
      const calls = { tinyvoca: 0, vieneu: 0 }
      const mk = (tag: string, name: 'tinyvoca' | 'vieneu', ms: number): BufferEngine => ({
        kind: 'buffer',
        synth: async (text) => {
          calls[name]++
          await new Promise((r) => setTimeout(r, ms))
          return { samples: Float32Array.from(tag + text, (c) => c.charCodeAt(0)), sampleRate: 24000 }
        },
        flush: () => {},
      })
      const engines = { tinyvoca: mk('T', 'tinyvoca', 0), vieneu: mk('V', 'vieneu', opts.synthMs ?? 0) }
      const log: string[] = []
      const states: PlayerState[] = []
      const events: { name: string; reason: string }[] = []
      let release: (() => void) | null = null
      const out = {
        unlock: () => {},
        playVoice: (pcm: { samples: Float32Array }) => {
          log.push(String.fromCharCode(...pcm.samples))
          return new Promise<void>((r) => {
            release = () => {
              release = null
              r()
            }
          })
        },
        playVoicePieces: () => ({
          push: () => {},
          finish: () => new Promise<void>((r) => void (release = () => ((release = null), r()))),
        }),
        wait: async () => {},
        playJingle: async () => {},
        setMusic: async () => {},
        fadeMusic: () => {},
        setVolumes: () => {},
        stopClip: () => release?.(),
        pause: () => {},
        resume: () => {},
        close: () => {},
      } as unknown as AudioOut
      const player = createPlayer({
        text: { sectionCount: () => book.length, utterances: async (i) => book[i] },
        out,
        prefs: { ...DEFAULT_AUDIO_PREFS, jingle: '' },
        engineFor: async (name) => {
          if (name === 'vieneu') {
            await new Promise((r) => setTimeout(r, opts.loadMs ?? 0))
            if (opts.failLoad) throw new Error('no model')
          }
          return engines[name as 'tinyvoca' | 'vieneu']
        },
        voiceFor: (_u, name) => (name === 'vieneu' ? 'vieneu:1' : 'tinyvoca:1'),
        onEngine: (e: { name: string; reason: string }) => events.push(e),
        onState: (s) => states.push(s),
        mergeTurbo: false,
      } as Parameters<typeof createPlayer>[0])
      const tick = async (ms = 8) => {
        release?.()
        await new Promise((r) => setTimeout(r, ms))
      }
      return { player, calls, log, states, events, tick }
    }

    it('audiobook.switch.upgrade: TinyVoca renders 4 sentences ahead, Turbo 10 s of estimated audio at first', async () => {
      const a = rig(80)
      a.player.start({ section: 0, index: 0 })
      await a.tick(30)
      expect(a.calls.tinyvoca).toBeLessThanOrEqual(6)
      a.player.stop()
      const b = rig(80)
      b.player.useEngine('vieneu', 'upgrade')
      await b.tick(30)
      b.player.start({ section: 0, index: 0 })
      await b.tick(60)
      // 14 characters are about 1 s each
      expect(b.calls.vieneu).toBeGreaterThanOrEqual(10)
      expect(b.calls.vieneu).toBeLessThanOrEqual(12)
      b.player.stop()
    })

    it('audiobook.switch.upgrade: the new engine takes over at a boundary, each index plays once in order, never flips back', async () => {
      const t = rig(12, { loadMs: 25, synthMs: 6 })
      t.player.start({ section: 0, index: 0 })
      await t.tick(10)
      t.player.useEngine('vieneu', 'upgrade')
      for (let i = 0; i < 40; i++) await t.tick(10)
      expect(t.log.map((l) => l.slice(1))).toEqual(Array.from({ length: 12 }, (_, i) => sentence(i)))
      const tags = t.log.map((l) => l[0]).join('')
      expect(tags).toMatch(/^T+V+$/)
      expect(tags).toContain('V')
      expect(t.events).toEqual([{ name: 'vieneu', reason: 'upgrade' }])
      const played = t.states.filter((s) => s.status === 'playing' && s.pos).map((s) => s.pos?.index)
      expect(played).toEqual(Array.from({ length: 12 }, (_, i) => i))
    })

    it('audiobook.switch.upgrade: a slow new render is waited for only when it is the one in use; old render plays meanwhile', async () => {
      const t = rig(8, { loadMs: 5, synthMs: 40 })
      t.player.start({ section: 0, index: 0 })
      await t.tick(10)
      t.player.useEngine('vieneu', 'upgrade')
      for (let i = 0; i < 60; i++) await t.tick(10)
      expect(t.log.map((l) => l.slice(1))).toEqual(Array.from({ length: 8 }, (_, i) => sentence(i)))
      expect(t.log.map((l) => l[0]).join('')).toMatch(/^T+V*$/)
      expect(t.events.length).toBeLessThanOrEqual(1)
    })

    it('audiobook.switch.upgrade: a failed pre-load is logged and playback continues with the old engine', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const t = rig(5, { loadMs: 5, failLoad: true })
      t.player.start({ section: 0, index: 0 })
      await t.tick(10)
      t.player.useEngine('vieneu', 'upgrade')
      for (let i = 0; i < 20; i++) await t.tick(10)
      expect(t.log).toEqual(Array.from({ length: 5 }, (_, i) => 'T' + sentence(i)))
      expect(t.events).toEqual([])
      expect(warn).toHaveBeenCalled()
      warn.mockRestore()
    })
  })

  describe('audiobook.switch: fallback, user switch, streamed first piece', () => {
    type Cfg = {
      count?: number
      /** per-index synth behaviour for the Turbo engine */
      turbo?: (i: number, text: string) => Promise<void> | void
      loadFallback?: boolean
    }
    function rig(cfg: Cfg = {}) {
      const count = cfg.count ?? 6
      const book = [Array.from({ length: count }, (_, i) => utt(`s${i}`.padEnd(14, '.')))]
      const idx = (text: string) => Number(text.slice(1).replace(/\./g, ''))
      const log: string[] = []
      const opts: unknown[] = []
      const synthOpts: Record<string, unknown> = {}
      const states: PlayerState[] = []
      const events: { name: string; reason: string }[] = []
      const released: string[] = []
      const notes = { needVoice: 0, slow: 0 }
      let releaseClip: (() => void) | null = null
      const hold = () =>
        new Promise<void>((r) => {
          releaseClip = () => {
            releaseClip = null
            r()
          }
        })
      let streams = 0
      const out = {
        unlock: () => {},
        playVoice: (pcm: { samples: Float32Array }, _gap: number, o?: unknown) => {
          opts.push(o)
          log.push(String.fromCharCode(...pcm.samples))
          return hold()
        },
        playVoicePieces: (o?: unknown) => {
          streams++
          opts.push(o)
          return {
            push: (pcm: { samples: Float32Array }) => void log.push('P' + String.fromCharCode(...pcm.samples)),
            finish: () => hold(),
          }
        },
        wait: async () => {},
        playJingle: async () => {},
        setMusic: async () => {},
        fadeMusic: () => {},
        setVolumes: () => {},
        stopClip: () => releaseClip?.(),
        pause: () => {},
        resume: () => {},
        close: () => {},
      } as unknown as AudioOut
      const pcmOf = (tag: string, text: string) => ({ samples: Float32Array.from(tag + text, (c) => c.charCodeAt(0)), sampleRate: 24000 })
      const turbo = {
        kind: 'buffer',
        synth: async (text: string, _p: unknown, o?: { onPiece?: (p: unknown) => void }) => {
          synthOpts[text] = o
          await cfg.turbo?.(idx(text), text)
          return pcmOf('V', text)
        },
        flush: () => {},
      } as unknown as BufferEngine
      const tiny = { kind: 'buffer', synth: async (text: string) => pcmOf('T', text), flush: () => {} } as unknown as BufferEngine
      const player = createPlayer({
        text: { sectionCount: () => book.length, utterances: async (i) => book[i] },
        out,
        prefs: { ...DEFAULT_AUDIO_PREFS, jingle: '' },
        engineFor: async (name: string) => {
          if (name === 'tinyvoca' && cfg.loadFallback === false) throw new Error('pack missing')
          return name === 'vieneu' ? turbo : tiny
        },
        voiceFor: (_u: Utterance, name: string) => (name === 'vieneu' ? 'vieneu:1' : 'tinyvoca:1'),
        onEngine: (e: { name: string; reason: string }) => events.push(e),
        release: (name: string) => released.push(name),
        onNeedVoice: () => void notes.needVoice++,
        onSlow: () => void notes.slow++,
        onState: (s: PlayerState) => states.push(s),
        mergeTurbo: false,
      } as unknown as Parameters<typeof createPlayer>[0])
      const tick = async (ms = 8) => {
        releaseClip?.()
        await new Promise((r) => setTimeout(r, ms))
      }
      const begin = async () => {
        player.useEngine('vieneu', 'upgrade')
        for (let i = 0; i < 10; i++) await Promise.resolve()
        player.start({ section: 0, index: 0 })
      }
      return { release: () => releaseClip?.(), player, log, opts, synthOpts, states, events, released, notes, tick, begin, streams: () => streams }
    }
    const tags = (log: string[]) => log.map((l) => l.replace(/^P/, '').slice(0, 1) + l.replace(/^P/, '').slice(1, 3))

    it('audiobook.switch.fallback: a Turbo crash re-renders that item with the fallback, then plays on', async () => {
      const t = rig({
        turbo: (i) => {
          if (i === 2) throw new EngineFailure('out of memory')
        },
      })
      await t.begin()
      for (let i = 0; i < 12; i++) await t.tick()
      expect(tags(t.log)).toEqual(['Vs0', 'Vs1', 'Ts2', 'Ts3', 'Ts4', 'Ts5'])
      expect(t.released).toEqual(['vieneu'])
      expect(t.events.at(-1)).toEqual({ name: 'tinyvoca', reason: 'fallback' })
      expect(t.notes.slow).toBe(0)
      expect(t.player.disabledThisSession()).toBe(true)
      t.player.stop()
      expect(t.player.disabledThisSession()).toBe(false)
    })

    it('audiobook.switch.fallback: two failed sentences in a row fall back; one failure is skipped', async () => {
      const t = rig({
        turbo: (i) => {
          if (i === 1 || i === 2) throw new Error('bad sentence')
        },
      })
      await t.begin()
      for (let i = 0; i < 12; i++) await t.tick()
      expect(tags(t.log)).toEqual(['Vs0', 'Ts2', 'Ts3', 'Ts4', 'Ts5'])
      expect(t.released).toEqual(['vieneu'])
      expect(t.events.at(-1)?.reason).toBe('fallback')
    })

    it('audiobook.switch.underrun: two waits over 1.5 s within 60 s fall back and record slow', async () => {
      vi.useFakeTimers()
      try {
        const delay = [0, 2000, 9000, 0, 0, 0]
        const t = rig({ turbo: (i) => new Promise<void>((r) => setTimeout(r, delay[i])) })
        const adv = async (ms: number) => {
          await vi.advanceTimersByTimeAsync(ms)
        }
        await t.begin()
        await adv(10)
        for (let i = 0; i < 40; i++) {
          t.release()
          await adv(500)
        }
        expect(tags(t.log)).toEqual(['Vs0', 'Vs1', 'Ts2', 'Ts3', 'Ts4', 'Ts5'])
        expect(t.notes.slow).toBe(1)
        expect(t.released).toEqual(['vieneu'])
        expect(t.events.at(-1)?.reason).toBe('fallback')
      } finally {
        vi.useRealTimers()
      }
    })

    it('audiobook.switch.underrun: a single slow wait does not fall back', async () => {
      vi.useFakeTimers()
      try {
        const delay = [0, 2000, 0, 0, 0, 0]
        const t = rig({ turbo: (i) => new Promise<void>((r) => setTimeout(r, delay[i])) })
        await t.begin()
        await vi.advanceTimersByTimeAsync(10)
        for (let i = 0; i < 30; i++) {
          t.release()
          await vi.advanceTimersByTimeAsync(500)
        }
        expect(tags(t.log)).toEqual(['Vs0', 'Vs1', 'Vs2', 'Vs3', 'Vs4', 'Vs5'])
        expect(t.released).toEqual([])
        expect(t.notes.slow).toBe(0)
      } finally {
        vi.useRealTimers()
      }
    })

    it('audiobook.switch.no-fallback: a fallback that cannot start pauses at that item and asks for a voice', async () => {
      const t = rig({
        loadFallback: false,
        turbo: (i) => {
          if (i === 2) throw new EngineFailure('crash')
        },
      })
      await t.begin()
      for (let i = 0; i < 12; i++) await t.tick()
      expect(tags(t.log)).toEqual(['Vs0', 'Vs1'])
      expect(t.notes.needVoice).toBe(1)
      expect(t.released).toEqual(['vieneu'])
      const last = t.states.at(-1) as PlayerState
      expect(last.status).toBe('paused')
      expect(last.pos).toEqual({ section: 0, index: 2 })
    })

    it('audiobook.switch.user: switching to the fallback restarts the current sentence at once with the same pos', async () => {
      const t = rig()
      await t.begin()
      await t.tick(10)
      await t.tick()
      await t.tick()
      expect(t.states.at(-1)?.pos?.index).toBe(2)
      const before = t.states.filter((s) => s.status === 'playing' && s.pos?.index === 2).length
      t.player.useEngine('tinyvoca', 'user')
      await new Promise((r) => setTimeout(r, 15))
      expect(tags(t.log).slice(0, 4)).toEqual(['Vs0', 'Vs1', 'Vs2', 'Ts2'])
      const after = t.states.filter((s) => s.status === 'playing' && s.pos?.index === 2).length
      expect(after).toBe(before + 1)
      expect(t.events.at(-1)).toEqual({ name: 'tinyvoca', reason: 'user' })
      for (let i = 0; i < 6; i++) await t.tick()
      expect(tags(t.log).slice(3)).toEqual(['Ts2', 'Ts3', 'Ts4', 'Ts5'])
    })

    it('audiobook.switch.first-piece: the first Turbo item streams pieces; later items are whole renders; a jump streams again', async () => {
      const t = rig()
      await t.begin()
      await t.tick(10)
      expect(t.streams()).toBe(1)
      expect(typeof (t.synthOpts['s0'.padEnd(14, '.')] as { onPiece?: unknown })?.onPiece).toBe('function')
      expect((t.synthOpts['s1'.padEnd(14, '.')] as { onPiece?: unknown } | undefined)?.onPiece).toBeUndefined()
      await t.tick(10)
      expect(t.opts[0]).toMatchObject({ stretch: true })
      expect(t.opts[1]).toMatchObject({ stretch: true })
      t.player.skip(1)
      await new Promise((r) => setTimeout(r, 15))
      expect(t.streams()).toBe(2)
    })

    it('audiobook.switch.single-engine: three failed sentences on one engine still end in the error state', async () => {
      const t = rig({ loadFallback: true })
      // no Turbo: the default (TinyVoca) engine throws on every sentence
      const book = [Array.from({ length: 5 }, (_, i) => utt(`q${i}`))]
      const states: PlayerState[] = []
      const bad = { kind: 'buffer', synth: async () => Promise.reject(new Error('boom')), flush: () => {} } as unknown as BufferEngine
      const out = { unlock() {}, playVoice: async () => {}, wait: async () => {}, playJingle: async () => {}, setMusic: async () => {}, fadeMusic() {}, setVolumes() {}, stopClip() {}, pause() {}, resume() {}, close() {} } as unknown as AudioOut
      const p = createPlayer({
        text: { sectionCount: () => 1, utterances: async () => book[0] },
        out,
        prefs: { ...DEFAULT_AUDIO_PREFS, jingle: '' },
        engineFor: async () => bad,
        onState: (s) => states.push(s),
      })
      p.start({ section: 0, index: 0 })
      await new Promise((r) => setTimeout(r, 20))
      expect(states.at(-1)?.status).toBe('error')
      t.player.stop()
    })

    it('audiobook.settings.dialogue-precedence: setPrefs triggers requeue when hqDialogueVoices changes during playback', async () => {
      const book = [[utt('Một.'), utt('Hai.'), utt('Ba.')]]
      const seenVoices: string[] = []
      let releaseFirst: (() => void) | null = null
      let first = true
      const engine: BufferEngine = {
        kind: 'buffer',
        synth: async (text, p) => {
          seenVoices.push(`${text}:${p.voice}`)
          return { samples: new Float32Array(1), sampleRate: 24000 }
        },
        flush: () => {},
      }
      const out = {
        unlock() {},
        playVoice: () =>
          new Promise<void>((r) => {
            if (first) {
              first = false
              releaseFirst = r
            } else {
              r()
            }
          }),
        wait: async () => {},
        playJingle: async () => {},
        setMusic: async () => {},
        fadeMusic() {},
        setVolumes() {},
        stopClip() {},
        pause() {},
        resume() {},
        close() {},
      } as unknown as AudioOut

      let curPrefs: AudioPrefs = { ...DEFAULT_AUDIO_PREFS, jingle: '', hqDialogueVoices: { male_young: 'thien-minh' } }
      const p = createPlayer({
        text: { sectionCount: () => 1, utterances: async () => book[0] },
        out,
        prefs: curPrefs,
        engineFor: async () => engine,
        onState: () => {},
        voiceFor: () => curPrefs.hqDialogueVoices?.male_young ?? 'thien-minh',
      })
      p.start({ section: 0, index: 0 })
      await new Promise((r) => setTimeout(r, 30))
      const beforeCount = seenVoices.length

      curPrefs = { ...curPrefs, hqDialogueVoices: { male_young: 'hai-dang' } }
      p.setPrefs(curPrefs)
      await new Promise((r) => setTimeout(r, 50))
      expect(seenVoices.slice(beforeCount).some((v) => v.endsWith(':hai-dang'))).toBe(true)

      releaseFirst?.()
      await new Promise((r) => setTimeout(r, 20))
      p.stop()
    })
  })
})
