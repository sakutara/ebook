import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, act } from '@testing-library/preact'
import { AppDB } from '../../src/db/db'
import { DEFAULT_AUDIO_PREFS } from '../../src/tts/prefs'
import { glossarySettingKey } from '../../src/tts/glossary'
import type { ReaderAdapter } from '../../src/reader/adapter'
import type { Utterance } from '../../src/tts/types'

let capturedPlayerOpts: {
  voiceFor: (u: Utterance, engine: string) => string
  onState: (s: { status: string; pos?: { section: number; index: number }; utterance?: Utterance }) => void
  voicesChanged: ReturnType<typeof vi.fn>
} | null = null

vi.mock('../../src/config', () => ({
  getR2Config: () => ({ baseUrl: 'https://r2.example.com' }),
}))

vi.mock('../../src/tts/audio-out', () => ({
  createAudioOut: () => ({
    unlock: vi.fn(),
    close: vi.fn(),
    clipProgress: () => null,
  }),
}))

vi.mock('../../src/tts/book-text', () => ({
  createBookText: () => ({
    sectionCount: () => 1,
    utterances: async () => [],
  }),
}))

vi.mock('../../src/tts/engines', () => ({
  createEngineStore: () => ({
    engineFor: vi.fn(),
    release: vi.fn(),
    close: vi.fn(),
  }),
}))

vi.mock('../../src/tts/engine-choice', () => ({
  chooseEngine: () => 'vieneu',
}))

vi.mock('../../src/tts/voice-pack', () => ({
  packReady: async () => true,
}))

vi.mock('../../src/tts/vieneu-pack', () => ({
  packState: async () => 'ready',
  vieneuUrls: () => ({}),
  VIENEU_CACHE: 'vieneu-v1',
}))

vi.mock('../../src/tts/vieneu-probe', () => ({
  loadProbe: async () => null,
  saveProbe: async () => {},
  staticGate: () => 'ok',
}))

vi.mock('../../src/tts/player', () => ({
  createPlayer: (opts: typeof capturedPlayerOpts & { onState: (s: unknown) => void }) => {
    const voicesChanged = vi.fn()
    capturedPlayerOpts = {
      voiceFor: opts.voiceFor,
      onState: opts.onState as NonNullable<typeof capturedPlayerOpts>['onState'],
      voicesChanged,
    }
    return {
      start: vi.fn(),
      stop: vi.fn(),
      toggle: vi.fn(),
      pause: vi.fn(),
      skip: vi.fn(),
      skipChapter: vi.fn(),
      voicesChanged,
      setPrefs: vi.fn(),
      upgrade: vi.fn(),
      useEngine: vi.fn(),
    }
  },
}))

import { useListen, type Listen } from '../../src/ui/reader/useListen'

function makeUtterance(text: string, speaker?: string): Utterance {
  const node = document.createTextNode(text)
  return {
    text,
    start: { node, offset: 0 },
    end: { node, offset: text.length },
    pause: 'sentence',
    heading: false,
    dialogue: Boolean(speaker),
    chapterStart: false,
    ...(speaker ? { speaker } : {}),
  }
}

function makeAdapter(readVoiceGlossary?: () => Promise<string | null>): ReaderAdapter & { readVoiceGlossary?: () => Promise<string | null> } {
  return {
    open: vi.fn(),
    sections: () => [{ href: 'ch1.xhtml' }],
    toc: () => [],
    goTo: vi.fn(async () => true),
    goToFraction: vi.fn(async () => {}),
    textAt: vi.fn(async () => null),
    findInSection: vi.fn(async () => null),
    next: vi.fn(async () => {}),
    prev: vi.fn(async () => {}),
    setPrefs: vi.fn(),
    onRelocate: () => () => {},
    sectionDocument: vi.fn(async () => null),
    visible: () => ({ index: 0, doc: document, range: null }),
    goToRange: vi.fn(async () => {}),
    destroy: vi.fn(),
    ...(readVoiceGlossary ? { readVoiceGlossary } : {}),
  }
}

let db: AppDB
beforeEach(async () => {
  capturedPlayerOpts = null
  db = new AppDB(`ul-dialogue-${crypto.randomUUID()}`)
  await db.settings.put({
    key: 'audio.prefs',
    value: { ...DEFAULT_AUDIO_PREFS, hq: true },
    updatedAt: Date.now(),
  })
})

function mountHook(adapter: ReaderAdapter & { readVoiceGlossary?: () => Promise<string | null> }, bookId = 'test-book') {
  let latest!: Listen
  function Harness() {
    latest = useListen({
      db,
      bookId,
      title: 'Test',
      chapter: 'Ch 1',
      adapter: { current: adapter },
      onNeedVoice: vi.fn(),
      recorder: { playing: vi.fn(), paused: vi.fn(), stopped: vi.fn() } as never,
    })
    return null
  }
  render(<Harness />)
  return () => latest
}

describe('vn3-5 useListen dialogue & glossary', () => {
  const embeddedGlossary = JSON.stringify({
    version: 1,
    characters: [{ name: 'Trần Mộ', aliases: ['Mộ ca'], gender: 'male', age: 'young' }],
  })

  it('audiobook.glossary.embedded-primary: loads embedded glossary without fetching R2', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const adapter = makeAdapter(async () => embeddedGlossary)
    const getListen = mountHook(adapter)

    await act(async () => {
      getListen().startHere()
      await new Promise((r) => setTimeout(r, 30))
    })

    expect(getListen().glossary?.characters[0].name).toBe('Trần Mộ')
    expect(getListen().characterVoices['Trần Mộ']).toBeTruthy()
    expect(fetchSpy).not.toHaveBeenCalledWith(expect.stringContaining('voice_glossary.json'), expect.anything())
    fetchSpy.mockRestore()
  })

  it('audiobook.dialogue.voice: resolves speaker voice, exposes activeSpeaker, and updates on change/reset', async () => {
    const adapter = makeAdapter(async () => embeddedGlossary)
    const getListen = mountHook(adapter)

    await act(async () => {
      getListen().startHere()
      await new Promise((r) => setTimeout(r, 30))
    })

    const assigned = getListen().characterVoices['Trần Mộ']
    expect(assigned).toBeTruthy()
    expect(capturedPlayerOpts?.voiceFor(makeUtterance('Chào.', 'Mộ ca'), 'vieneu')).toBe(assigned)

    await act(async () => {
      capturedPlayerOpts?.onState({
        status: 'playing',
        pos: { section: 0, index: 0 },
        utterance: makeUtterance('Chào.', 'Mộ ca'),
      })
    })
    expect(getListen().activeSpeaker).toEqual({ name: 'Trần Mộ', voiceLabel: expect.any(String) })

    await act(async () => {
      await getListen().onChangeCharacterVoice('Trần Mộ', 'hai-dang')
    })
    expect(getListen().characterVoices['Trần Mộ']).toBe('hai-dang')
    expect(capturedPlayerOpts?.voicesChanged).toHaveBeenCalled()

    await act(async () => {
      await getListen().onResetVoices()
    })
    expect(capturedPlayerOpts?.voicesChanged).toHaveBeenCalledTimes(2)
  })

  it('audiobook.dialogue.fallback: activeSpeaker is null for unknown speaker or no glossary', async () => {
    const adapter = makeAdapter(async () => null)
    const getListen = mountHook(adapter)

    await act(async () => {
      getListen().startHere()
      await new Promise((r) => setTimeout(r, 30))
    })

    await act(async () => {
      capturedPlayerOpts?.onState({
        status: 'playing',
        pos: { section: 0, index: 0 },
        utterance: makeUtterance('Chào.', 'Người lạ'),
      })
    })
    expect(getListen().activeSpeaker).toBeNull()
  })

  it('audiobook.dialogue.glossary-offline: uses cached glossary when embedded is absent and R2 fails', async () => {
    await db.settings.put({
      key: glossarySettingKey('offline-book'),
      value: {
        body: { version: 1, characters: [{ name: 'Linh Nhi', gender: 'female', age: 'young' }] },
        fetchedAt: Date.now(),
      },
      updatedAt: Date.now(),
    })
    const adapter = makeAdapter(async () => null)
    const getListen = mountHook(adapter, 'offline-book')

    await act(async () => {
      getListen().startHere()
      await new Promise((r) => setTimeout(r, 30))
    })

    expect(getListen().glossary?.characters[0].name).toBe('Linh Nhi')
  })
})
