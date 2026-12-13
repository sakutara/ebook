import { describe, expect, it, vi } from 'vitest'
import type { AudioOut } from '../../src/tts/audio-out'
import { createPlayer, type PlayerState } from '../../src/tts/player'
import { DEFAULT_AUDIO_PREFS } from '../../src/tts/prefs'
import { splitAtPauses } from '../../src/tts/split-pcm'
import type { BufferEngine, Pcm, Utterance } from '../../src/tts/types'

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

const SR = 1000 // 10 samples per 10 ms frame
/** Speech for sentences: sentence i is a block at level (i+1)/10, one sample per character x 10, 200 ms of silence between. */
function speech(texts: string[]): Pcm {
  const parts: number[] = []
  texts.forEach((t, i) => {
    if (i > 0) parts.push(...new Array(200).fill(0))
    parts.push(...new Array(t.length * 10).fill((i + 1) / 10))
  })
  return { samples: Float32Array.from(parts), sampleRate: SR }
}
/** The levels heard in a clip, in order, without repeats. */
const levels = (pcm: Pcm): number[] => {
  const seen: number[] = []
  for (const v of pcm.samples) {
    const l = Math.round(v * 10)
    if (l > 0 && seen.at(-1) !== l) seen.push(l)
  }
  return seen
}

describe('splitAtPauses', () => {
  it('cuts a merged render back into one clip per sentence at the pauses', () => {
    const texts = ['Ừ.', 'Thật sao?', 'Anh nói thật đấy, em tin không?']
    const parts = splitAtPauses(speech(texts), texts)
    expect(parts.map(levels)).toEqual([[1], [2], [3]])
    expect(parts.reduce((n, p) => n + p.samples.length, 0)).toBe(speech(texts).samples.length)
  })

  it('finds the pause even when the characters misjudge the lengths', () => {
    // The first sentence is spoken four times as long as the second, though they have as many characters.
    const pcm = speech(['a'.repeat(40), 'b'.repeat(10)])
    const parts = splitAtPauses(pcm, ['a'.repeat(20), 'b'.repeat(20)])
    expect(parts.map(levels)).toEqual([[1], [2]])
  })

  it('without any pause it still returns one non-empty part per sentence', () => {
    const pcm = { samples: new Float32Array(1000).fill(0.5), sampleRate: SR }
    const parts = splitAtPauses(pcm, ['một', 'hai', 'ba'])
    expect(parts).toHaveLength(3)
    expect(parts.every((p) => p.samples.length > 0)).toBe(true)
  })

  it('one sentence is returned as is', () => {
    const pcm = speech(['x'])
    expect(splitAtPauses(pcm, ['x'])[0]).toBe(pcm)
  })
})

type Cfg = {
  book: Utterance[]
  rtf?: () => number | null
  idleRelease?: { visibleMs: number; hiddenMs: number }
  voiceFor?: (u: Utterance, name: string) => string
  /** Renders of these texts never finish (until cancelled). */
  pending?: (text: string) => boolean
}
function rig(cfg: Cfg) {
  const book = [cfg.book]
  const played: { pcm: Pcm; gap: number }[] = []
  const calls: { text: string; signal?: AbortSignal }[] = []
  const states: PlayerState[] = []
  const events: { name: string; reason: string; hot?: boolean }[] = []
  const released: string[] = []
  const loads: string[] = []
  const notes = { slow: 0 }
  let releaseClip: (() => void) | null = null
  const hold = () =>
    new Promise<void>((r) => {
      releaseClip = () => {
        releaseClip = null
        r()
      }
    })
  const out = {
    unlock: () => {},
    playVoice: (pcm: Pcm, gap: number) => {
      played.push({ pcm, gap })
      return hold()
    },
    playVoicePieces: () => ({ push: () => {}, finish: () => hold() }),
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
  const turbo = {
    kind: 'buffer',
    synth: async (text: string, _p: unknown, o?: { signal?: AbortSignal }) => {
      calls.push({ text, signal: o?.signal })
      if (cfg.pending?.(text)) {
        await new Promise<void>((_, rej) => o?.signal?.addEventListener('abort', () => rej(new DOMException('x', 'AbortError'))))
      }
      // A render of "A. B." speaks each sentence with a pause between.
      const texts = cfg.book.map((u) => u.text).filter((t) => text.includes(t))
      return speech(texts.length ? texts : [text])
    },
    flush: () => {},
    rtf: cfg.rtf,
  } as unknown as BufferEngine
  const tiny = {
    kind: 'buffer',
    synth: async (text: string) => ({ samples: Float32Array.from(text, () => 0.9), sampleRate: SR }),
    flush: () => {},
  } as unknown as BufferEngine
  const player = createPlayer({
    text: { sectionCount: () => 1, utterances: async () => book[0] },
    out,
    prefs: { ...DEFAULT_AUDIO_PREFS, jingle: '' },
    engineFor: async (name: string) => {
      loads.push(name)
      return name === 'vieneu' ? turbo : tiny
    },
    voiceFor: cfg.voiceFor ?? ((_u: Utterance, name: string) => (name === 'vieneu' ? 'vieneu:1' : 'tinyvoca:1')),
    onEngine: (e) => events.push(e),
    release: (name: string) => released.push(name),
    onSlow: () => void notes.slow++,
    onState: (s: PlayerState) => states.push(s),
    idleRelease: cfg.idleRelease,
  })
  const tick = async (ms = 8) => {
    releaseClip?.()
    await new Promise((r) => setTimeout(r, ms))
  }
  const begin = async () => {
    player.useEngine('vieneu', 'upgrade')
    for (let i = 0; i < 10; i++) await Promise.resolve()
    player.start({ section: 0, index: 0 })
    await new Promise((r) => setTimeout(r, 10))
  }
  return { player, played, calls, states, events, released, loads, notes, tick, begin, release: () => releaseClip?.() }
}

describe('Turbo battery savers', () => {
  it('merges short neighbouring sentences into one render and plays one clip per sentence', async () => {
    const book = [utt('Mở đầu thật dài của chương.'), utt('Ừ.'), utt('Thật sao?'), utt('Đi thôi.'), utt('Ừm.'), utt('Hết.')]
    const t = rig({ book })
    await t.begin()
    for (let i = 0; i < 8; i++) await t.tick()
    // The first sentence streams on its own; the next four go together; the sixth is left.
    expect(t.calls.map((c) => c.text)).toEqual(['Mở đầu thật dài của chương.', 'Ừ. Thật sao? Đi thôi. Ừm.', 'Hết.'])
    const playedIdx = t.states.filter((s) => s.status === 'playing' && s.pos).map((s) => s.pos?.index)
    expect(playedIdx).toEqual([0, 1, 2, 3, 4, 5])
    // Clips 1..4 (played[0..3]) are the four parts, in order; only the group's last gets the gap.
    expect(t.played.slice(0, 4).map((p) => levels(p.pcm))).toEqual([[1], [2], [3], [4]])
    expect(t.played.slice(0, 3).map((p) => p.gap)).toEqual([0, 0, 0])
    expect(t.played[3].gap).toBeGreaterThan(0)
  })

  it('does not merge across a paragraph, a heading, a chapter or a change of voice', async () => {
    const book = [
      utt('Một.'),
      utt('Hai.', { pause: 'paragraph' }),
      utt('Ba.'),
      utt('Bốn.', { chapterStart: true }),
      utt('Năm.', { dialogue: true }),
      utt('Sáu.'),
    ]
    const t = rig({ book, voiceFor: (u, name) => (name !== 'vieneu' ? 'tinyvoca:1' : u.dialogue ? 'vieneu:2' : 'vieneu:1') })
    await t.begin()
    for (let i = 0; i < 8; i++) await t.tick()
    expect(t.calls.map((c) => c.text)).toEqual(['Một.', 'Hai.', 'Ba.', 'Bốn.', 'Năm.', 'Sáu.'])
  })

  it('a voice change cancels the queued Turbo renders that will not be played', async () => {
    const book = Array.from({ length: 12 }, (_, i) => utt(`Câu ${i}.`, { pause: 'paragraph' }))
    const t = rig({ book, pending: (text) => text !== 'Câu 0.' && text !== 'Câu 1.' })
    await t.begin()
    await t.tick()
    const queued = t.calls.filter((c) => c.text !== 'Câu 0.' && c.text !== 'Câu 1.')
    expect(queued.length).toBeGreaterThan(0)
    t.player.setPrefs({ ...DEFAULT_AUDIO_PREFS, jingle: '', rate: 1.2 })
    await new Promise((r) => setTimeout(r, 10))
    expect(queued.every((c) => c.signal?.aborted)).toBe(true)
  })

  it('a long pause releases Turbo; resuming loads it again and restarts the same sentence', async () => {
    vi.useFakeTimers()
    try {
      const book = Array.from({ length: 4 }, (_, i) => utt(`Câu ${i} dài vừa đủ để đứng riêng một mình thôi nhé, thật đấy, đúng là như vậy đó, không gộp đâu nhé bạn ơi, thật mà, dài lắm luôn.`))
      const t = rig({ book, idleRelease: { visibleMs: 1000, hiddenMs: 500 } })
      t.player.useEngine('vieneu', 'upgrade')
      await vi.advanceTimersByTimeAsync(5)
      t.player.start({ section: 0, index: 0 })
      await vi.advanceTimersByTimeAsync(10)
      t.release()
      await vi.advanceTimersByTimeAsync(10)
      const at = t.states.at(-1)?.pos?.index
      expect(at).toBe(1)
      t.player.pause()
      await vi.advanceTimersByTimeAsync(900)
      expect(t.released).toEqual([])
      await vi.advanceTimersByTimeAsync(200)
      expect(t.released).toEqual(['vieneu'])
      const loadsBefore = t.loads.filter((l) => l === 'vieneu').length
      t.player.toggle()
      await vi.advanceTimersByTimeAsync(20)
      expect(t.loads.filter((l) => l === 'vieneu').length).toBe(loadsBefore + 1)
      expect(t.states.at(-1)).toMatchObject({ status: 'playing', pos: { section: 0, index: 1 } })
      expect(t.events.some((e) => e.reason === 'fallback')).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('resuming before the release time keeps the model', async () => {
    vi.useFakeTimers()
    try {
      const t = rig({ book: [utt('Một câu.'), utt('Hai câu.')], idleRelease: { visibleMs: 1000, hiddenMs: 500 } })
      t.player.useEngine('vieneu', 'upgrade')
      await vi.advanceTimersByTimeAsync(5)
      t.player.start({ section: 0, index: 0 })
      await vi.advanceTimersByTimeAsync(10)
      t.player.pause()
      await vi.advanceTimersByTimeAsync(500)
      t.player.toggle()
      await vi.advanceTimersByTimeAsync(2000)
      expect(t.released).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('Turbo that stays too slow (heat) hands over to the fallback without marking the device slow', async () => {
    const book = Array.from({ length: 10 }, (_, i) => utt(`Câu ${i} đủ dài để đứng riêng một mình, không gộp, thật sự là dài lắm luôn đó nha bạn, dài thêm chút nữa nhé, thêm chút.`))
    const t = rig({ book, rtf: () => 1.2 })
    await t.begin()
    for (let i = 0; i < 10; i++) await t.tick()
    expect(t.events.at(-1)).toEqual({ name: 'tinyvoca', reason: 'fallback', hot: true })
    expect(t.released).toEqual(['vieneu'])
    expect(t.notes.slow).toBe(0)
    const idx = t.states.filter((s) => s.status === 'playing' && s.pos).map((s) => s.pos?.index)
    expect(idx.slice(0, 6)).toEqual([0, 1, 2, 3, 4, 5])
  })

  it('a normal RTF never triggers the heat fallback', async () => {
    const book = Array.from({ length: 8 }, (_, i) => utt(`Câu ${i} đủ dài để đứng riêng một mình, không gộp, thật sự là dài lắm luôn đó nha bạn, dài thêm chút nữa nhé, thêm chút.`))
    const t = rig({ book, rtf: () => 0.5 })
    await t.begin()
    for (let i = 0; i < 10; i++) await t.tick()
    expect(t.events.some((e) => e.reason === 'fallback')).toBe(false)
  })
})

describe('battery saver in the player', () => {
  it('narration on the built-in voice and dialogue on Turbo play in order from one queue', async () => {
    const book = [utt('Kể một.'), utt('“Nói một.”', { dialogue: true }), utt('Kể hai.'), utt('“Nói hai.”', { dialogue: true })]
    const t = rig({ book, voiceFor: (u, name) => (name === 'vieneu' && u.dialogue ? 'vieneu:1' : 'tinyvoca:1') })
    await t.begin()
    for (let i = 0; i < 6; i++) await t.tick()
    const idx = t.states.filter((s) => s.status === 'playing' && s.pos).map((s) => s.pos?.index)
    expect(idx).toEqual([0, 1, 2, 3])
    // Only the dialogue went to Turbo.
    expect(t.calls.map((c) => c.text)).toEqual(['“Nói một.”', '“Nói hai.”'])
  })
})
