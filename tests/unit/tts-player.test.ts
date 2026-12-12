import { describe, expect, it, vi } from 'vitest'
import type { AudioOut } from '../../src/tts/audio-out'
import { createPlayer, type PlayerState } from '../../src/tts/player'
import { cleanAudioPrefs, DEFAULT_AUDIO_PREFS, type AudioPrefs } from '../../src/tts/prefs'
import { prosodyFor } from '../../src/tts/prosody'
import type { BufferEngine, SpeakParams, Utterance } from '../../src/tts/types'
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
})
