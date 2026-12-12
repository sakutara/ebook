import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, act, cleanup, waitFor } from '@testing-library/preact'
import { AppDB } from '../../src/db/db'
import { useListen, setHqController, type Listen } from '../../src/ui/reader/useListen'
import { createListenRecorder, type ListenRecorder } from '../../src/stats/listen-recorder'
import { saveAudioPrefs, DEFAULT_AUDIO_PREFS } from '../../src/tts/prefs'
import { setBookNarrator } from '../../src/tts/book-voices'
import type { PlayerState } from '../../src/tts/player'
import type { ReaderAdapter } from '../../src/reader/adapter'
import type { PackState } from '../../src/tts/hq-types'
import type { HqController } from '../../src/tts/hq-controller'

vi.mock('foliate-js/view.js', () => ({}))

vi.mock('../../src/stats/listen-recorder', async (orig) => {
  const actual = await orig<typeof import('../../src/stats/listen-recorder')>()
  return { ...actual, createListenRecorder: vi.fn(actual.createListenRecorder) }
})
vi.mock('../../src/tts/player', () => ({ createPlayer: vi.fn() }))
vi.mock('../../src/tts/audio-out', () => ({ createAudioOut: vi.fn(() => ({ unlock: vi.fn(), close: vi.fn() })) }))
vi.mock('../../src/tts/engines', () => ({ createEngineStore: vi.fn() }))
vi.mock('../../src/tts/book-text', () => ({ createBookText: vi.fn(() => ({ fromRendered: vi.fn(() => []) })) }))
vi.mock('../../src/tts/voice-pack', () => ({ packReady: vi.fn(async () => true) }))
vi.mock('../../src/tts/voice-catalog-repo', async (orig) => {
  const actual = await orig<typeof import('../../src/tts/voice-catalog-repo')>()
  return { ...actual, createVoiceCatalogRepo: vi.fn() }
})
vi.mock('../../src/tts/vieneu-pack', () => ({
  packState: vi.fn(),
  vieneuUrls: vi.fn(() => ({ backbone: 'https://r2.test/b' })),
  VIENEU_CACHE: 'vieneu-pack-v1',
}))
vi.mock('../../src/tts/vieneu-probe', () => ({
  staticGate: vi.fn(() => ({ ok: true })),
  loadProbe: vi.fn(),
  saveProbe: vi.fn(async () => {}),
}))

const player = await import('../../src/tts/player')
const engines = await import('../../src/tts/engines')
const voicePack = await import('../../src/tts/voice-pack')
const repo = await import('../../src/tts/voice-catalog-repo')
const pack = await import('../../src/tts/vieneu-pack')
const probe = await import('../../src/tts/vieneu-probe')
const { BUILTIN_VOICE_CATALOG } = await import('../../src/tts/voice-catalog-default')

let db: AppDB
let deps: Parameters<typeof player.createPlayer>[0]
let fakePlayer: Record<string, ReturnType<typeof vi.fn>>
let store: { engineFor: ReturnType<typeof vi.fn>; release: ReturnType<typeof vi.fn>; destroy: ReturnType<typeof vi.fn> }
let fakeRecorder: { status: ReturnType<typeof vi.fn>; end: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> }
let latest: Listen | undefined
let packNow: PackState
let listeners: Set<() => void>
let disabled: boolean
const adapter = {
  current: { visible: () => null, onRelocate: () => () => {}, goToRange: vi.fn(async () => {}) } as unknown as ReaderAdapter,
}

function Harness(props: { onNeedVoice?: () => void }) {
  latest = useListen({ db, adapter, bookId: 'sach-mau', title: 'T', chapter: 'C', onNeedVoice: props.onNeedVoice ?? (() => {}) })
  return null
}

const controller = (): HqController =>
  ({
    subscribe: (fn: () => void) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }) as unknown as HqController

async function start(node = <Harness />): Promise<void> {
  render(node)
  act(() => latest!.startHere())
  await waitFor(() => expect(player.createPlayer).toHaveBeenCalled())
}

const emit = (status: PlayerState['status'], index = 0): void =>
  act(() => deps.onState({ status, pos: { section: 0, index }, utterance: null }))

beforeEach(async () => {
  vi.stubEnv('VITE_R2_BASE_URL', 'https://r2.test')
  db = new AppDB(`use-listen-engine-${crypto.randomUUID()}`)
  latest = undefined
  listeners = new Set()
  packNow = { s: 'absent' }
  disabled = false
  fakePlayer = {
    start: vi.fn(),
    stop: vi.fn(),
    pause: vi.fn(),
    toggle: vi.fn(),
    skip: vi.fn(),
    skipChapter: vi.fn(),
    setPrefs: vi.fn(),
    useEngine: vi.fn(),
    voicesChanged: vi.fn(),
    disabledThisSession: vi.fn(() => disabled),
  }
  store = { engineFor: vi.fn(), release: vi.fn(), destroy: vi.fn() }
  fakeRecorder = { status: vi.fn(), end: vi.fn(), dispose: vi.fn() }
  vi.mocked(player.createPlayer).mockReset()
  vi.mocked(player.createPlayer).mockImplementation((d) => {
    deps = d
    return fakePlayer as unknown as ReturnType<typeof player.createPlayer>
  })
  vi.mocked(engines.createEngineStore).mockReset()
  vi.mocked(engines.createEngineStore).mockImplementation(() => store as unknown as ReturnType<typeof engines.createEngineStore>)
  vi.mocked(createListenRecorder).mockImplementation(() => fakeRecorder as unknown as ListenRecorder)
  vi.mocked(voicePack.packReady).mockReset()
  vi.mocked(voicePack.packReady).mockResolvedValue(true)
  vi.mocked(repo.createVoiceCatalogRepo).mockImplementation(
    () => ({ current: async () => ({ ...BUILTIN_VOICE_CATALOG, rollout: 'on' as const }), refresh: async () => {} }),
  )
  vi.mocked(pack.packState).mockImplementation(async () => packNow)
  vi.mocked(probe.loadProbe).mockResolvedValue({ rtf: 0.4, firstAudioMs: 900, at: 1, appVersion: '1.0.0', result: 'pass' })
  vi.mocked(probe.saveProbe).mockClear()
  setHqController(null)
})

afterEach(() => {
  cleanup()
  setHqController(null)
  vi.unstubAllEnvs()
  db.close()
})

describe('use-listen engine wiring', () => {
  it('audiobook.hq.offline: with the pack ready, a book starts on the high-quality voice and the built-in pack is not checked', async () => {
    packNow = { s: 'ready' }
    await start()
    expect(voicePack.packReady).not.toHaveBeenCalled()
    expect(fakePlayer.useEngine).toHaveBeenCalledWith('vieneu', 'user')
    expect(deps.voiceFor).toBeTypeOf('function')
    // The store gets the pack from the cache, no download.
    const opts = vi.mocked(engines.createEngineStore).mock.calls[0][0]!
    await expect(opts.vieneu!()).resolves.toMatchObject({ files: { backbone: 'https://r2.test/b' }, cacheName: 'vieneu-pack-v1' })
  })

  it('audiobook.voice.change: a narrator written in the voice sheet is used from the next sentence of the running session', async () => {
    packNow = { s: 'ready' }
    await start()
    const u = { text: 'Xin chào.', kind: 'narration' } as never
    const before = deps.voiceFor!(u, 'vieneu')
    await setBookNarrator(db, 'sach-mau', 'quynh-anh')
    await act(async () => {
      await latest!.voicesChanged()
    })
    expect(fakePlayer.voicesChanged).toHaveBeenCalledTimes(1)
    expect(deps.voiceFor!(u, 'vieneu')).toMatch(/quynh-anh/)
    expect(before).not.toMatch(/quynh-anh/)
  })

  it('audiobook.hq.offline: packReady() is checked only when the chosen engine is tinyvoca', async () => {
    await start()
    expect(voicePack.packReady).toHaveBeenCalledTimes(1)
    expect(fakePlayer.useEngine).not.toHaveBeenCalled()
  })

  it('audiobook.switch.upgrade: the pack turning ready during a session upgrades at a boundary', async () => {
    const c = controller()
    setHqController(c)
    await start()
    expect(fakePlayer.useEngine).not.toHaveBeenCalled()
    packNow = { s: 'ready' }
    act(() => listeners.forEach((l) => l()))
    await waitFor(() => expect(fakePlayer.useEngine).toHaveBeenCalledWith('vieneu', 'upgrade'))
    expect(fakePlayer.useEngine).toHaveBeenCalledTimes(1)
  })

  it('audiobook.switch.upgrade: no upgrade while the probe has not passed or the voice is off', async () => {
    setHqController(controller())
    await start()
    packNow = { s: 'ready' }
    vi.mocked(probe.loadProbe).mockResolvedValue(null)
    act(() => listeners.forEach((l) => l()))
    await new Promise((r) => setTimeout(r, 20))
    expect(fakePlayer.useEngine).not.toHaveBeenCalled()
  })

  it('audiobook.switch.upgrade: the played engine, not the prefs, goes to the stats meta', async () => {
    await start()
    emit('playing')
    expect(fakeRecorder.status).toHaveBeenLastCalledWith('playing', expect.objectContaining({ engine: 'tinyvoca' }))
    act(() => deps.onEngine!({ name: 'vieneu', reason: 'upgrade' }))
    emit('playing', 1)
    expect(fakeRecorder.status).toHaveBeenLastCalledWith('playing', expect.objectContaining({ engine: 'vieneu' }))
  })

  it('audiobook.switch.fallback: after a fallback the meta follows the engine and Turbo is not tried again', async () => {
    packNow = { s: 'ready' }
    setHqController(controller())
    await start()
    act(() => deps.onEngine!({ name: 'vieneu', reason: 'start' }))
    disabled = true
    act(() => deps.onEngine!({ name: 'tinyvoca', reason: 'fallback' }))
    emit('playing')
    expect(fakeRecorder.status).toHaveBeenLastCalledWith('playing', expect.objectContaining({ engine: 'tinyvoca' }))
    fakePlayer.useEngine.mockClear()
    act(() => listeners.forEach((l) => l()))
    await new Promise((r) => setTimeout(r, 20))
    expect(fakePlayer.useEngine).not.toHaveBeenCalled()
  })

  it('audiobook.switch.fallback: an underrun fallback saves the probe result slow; the heavy engine is released', async () => {
    packNow = { s: 'ready' }
    await start()
    deps.release!('vieneu')
    expect(store.release).toHaveBeenCalledWith('vieneu')
    deps.onSlow!()
    await waitFor(() => expect(probe.saveProbe).toHaveBeenCalledWith(db, expect.objectContaining({ result: 'slow' })))
  })

  it('audiobook.switch.user: turning the high-quality voice off during playback switches now to the built-in voice', async () => {
    packNow = { s: 'ready' }
    await start()
    act(() => deps.onEngine!({ name: 'vieneu', reason: 'user' }))
    fakePlayer.useEngine.mockClear()
    await saveAudioPrefs(db, { ...DEFAULT_AUDIO_PREFS, hq: false })
    await waitFor(() => expect(fakePlayer.useEngine).toHaveBeenCalledWith('tinyvoca', 'user'))
  })

  it('audiobook.switch.user: deleting the pack during playback switches now to the built-in voice', async () => {
    packNow = { s: 'ready' }
    setHqController(controller())
    await start()
    act(() => deps.onEngine!({ name: 'vieneu', reason: 'user' }))
    fakePlayer.useEngine.mockClear()
    packNow = { s: 'absent' }
    act(() => listeners.forEach((l) => l()))
    await waitFor(() => expect(fakePlayer.useEngine).toHaveBeenCalledWith('tinyvoca', 'user'))
  })

  it('audiobook.switch.no-fallback: the player asking for a voice opens the built-in voice offer', async () => {
    const onNeedVoice = vi.fn()
    packNow = { s: 'ready' }
    await start(<Harness onNeedVoice={onNeedVoice} />)
    deps.onNeedVoice!()
    expect(onNeedVoice).toHaveBeenCalledTimes(1)
  })

  it('audiobook.switch.upgrade: under the fake flag the played indexes are on window.__ttsPlayed, once each in order', async () => {
    vi.stubEnv('VITE_TTS_FAKE_VIENEU', '1')
    await start()
    emit('playing', 0)
    emit('playing', 0)
    emit('paused', 0)
    emit('playing', 0)
    emit('playing', 1)
    emit('playing', 2)
    expect((window as unknown as { __ttsPlayed: number[] }).__ttsPlayed).toEqual([0, 1, 2])
  })

  it('audiobook.switch.upgrade: without the flag nothing is exposed', async () => {
    delete (window as unknown as { __ttsPlayed?: number[] }).__ttsPlayed
    await start()
    emit('playing', 0)
    expect((window as unknown as { __ttsPlayed?: number[] }).__ttsPlayed).toBeUndefined()
  })

  it('audiobook.switch.upgrade: engine, switch counter and reason follow onEngine; start and user switches are not announced', async () => {
    await start()
    expect(latest!.engine).toBeNull()
    expect(latest!.switchSeq).toBe(0)
    act(() => deps.onEngine!({ name: 'tinyvoca', reason: 'start' }))
    expect(latest!.engine).toBe('tinyvoca')
    expect(latest!.switchSeq).toBe(0)
    act(() => deps.onEngine!({ name: 'vieneu', reason: 'upgrade' }))
    expect(latest!.engine).toBe('vieneu')
    expect(latest!.switchSeq).toBe(1)
    expect(latest!.switchReason).toBe('upgrade')
    act(() => deps.onEngine!({ name: 'vieneu', reason: 'user' }))
    expect(latest!.switchSeq).toBe(1)
  })

  it('audiobook.switch.fallback: a fallback bumps the counter again with the reason fallback', async () => {
    await start()
    act(() => deps.onEngine!({ name: 'vieneu', reason: 'upgrade' }))
    act(() => deps.onEngine!({ name: 'tinyvoca', reason: 'fallback' }))
    expect(latest!.engine).toBe('tinyvoca')
    expect(latest!.switchSeq).toBe(2)
    expect(latest!.switchReason).toBe('fallback')
  })
})
