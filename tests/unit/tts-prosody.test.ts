import { describe, it, expect } from 'vitest'
import { prosodyFor } from '../../src/tts/prosody'
import { DEFAULT_AUDIO_PREFS, type AudioPrefs } from '../../src/tts/prefs'
import type { Utterance } from '../../src/tts/types'

const PREFS: AudioPrefs = { ...DEFAULT_AUDIO_PREFS, voice: 'tinyvoca:1', dialogueVoice: 'tinyvoca:2', rate: 1, pitch: 0 }

function utt(text: string, extra: Partial<Utterance> = {}): Utterance {
  const node = document.createTextNode(text)
  return {
    text,
    start: { node, offset: 0 },
    end: { node, offset: text.length },
    pause: 'sentence',
    heading: false,
    dialogue: false,
    chapterStart: false,
    ...extra,
  }
}

describe('audiobook.narrator.choice (prosody part)', () => {
  it('audiobook.narrator.choice: prosody takes the voice given by the resolver', () => {
    expect(prosodyFor(utt('Nắng.'), PREFS, 'thien-minh').voice).toBe('thien-minh')
    expect(prosodyFor(utt('Nắng.'), PREFS, 'mai-anh').voice).toBe('mai-anh')
  })

  it('audiobook.narrator.choice: without a resolver voice the reader’s own choice is used', () => {
    expect(prosodyFor(utt('Nắng.'), PREFS).voice).toBe('tinyvoca:1')
    expect(prosodyFor(utt('“Ai đó?”', { dialogue: true }), PREFS).voice).toBe('tinyvoca:2')
  })

  it('audiobook.narrator.choice: the resolver voice does not change rate, pitch or gap', () => {
    const u = utt('Nắng.')
    const a = prosodyFor(u, PREFS)
    const b = prosodyFor(u, PREFS, 'mai-anh')
    expect(b.rate).toBe(a.rate)
    expect(b.pitch).toBe(a.pitch)
    expect(b.pause).toBe(a.pause)
    expect(b.gapSeconds).toBe(a.gapSeconds)
  })

  it('audiobook.narrator.choice: rate, pitch and gap are kept as before (expressive on)', () => {
    const plain = prosodyFor(utt('Trời mưa.'), PREFS, 'thien-minh')
    expect(plain.rate).toBe(1)
    expect(plain.pitch).toBe(0)
    expect(plain.gapSeconds).toBeCloseTo(0.28, 5)
    const excited = prosodyFor(utt('Dừng lại!'), PREFS, 'thien-minh')
    expect(excited.rate).toBeCloseTo(1.04, 5)
    expect(excited.pitch).toBeCloseTo(0.6, 5)
  })

  it('audiobook.narrator.choice: rate is clamped to 0.7–1.5 and gap is divided by the reader speed', () => {
    const fast = prosodyFor(utt('Trời mưa.'), { ...PREFS, rate: 1.5, expressive: false }, 'thien-minh')
    expect(fast.rate).toBe(1.5)
    expect(fast.gapSeconds).toBeCloseTo(0.28 / 1.5, 5)
  })
})
