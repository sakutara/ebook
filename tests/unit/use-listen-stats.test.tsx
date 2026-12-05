import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, act, cleanup, waitFor } from '@testing-library/preact'
import { AppDB } from '../../src/db/db'
import { useListen, setListenQueue, type Listen } from '../../src/ui/reader/useListen'
import { createListenRecorder, type ListenRecorder } from '../../src/stats/listen-recorder'
import { createListenQueue } from '../../src/stats/listen-queue'
import type { PlayerState } from '../../src/tts/player'
import type { ReaderAdapter } from '../../src/reader/adapter'

vi.mock('foliate-js/view.js', () => ({}))

vi.mock('../../src/stats/listen-recorder', async (orig) => {
  const actual = await orig<typeof import('../../src/stats/listen-recorder')>()
  return { ...actual, createListenRecorder: vi.fn(actual.createListenRecorder) }
})

vi.mock('../../src/tts/player', () => ({ createPlayer: vi.fn() }))
vi.mock('../../src/tts/audio-out', () => ({
  createAudioOut: vi.fn(() => ({ unlock: vi.fn(), close: vi.fn() })),
}))
vi.mock('../../src/tts/engines', () => ({
  createEngineStore: vi.fn(() => ({ engineFor: vi.fn(), destroy: vi.fn() })),
}))
vi.mock('../../src/tts/book-text', () => ({
  createBookText: vi.fn(() => ({ fromRendered: vi.fn(() => []) })),
}))
vi.mock('../../src/tts/voice-pack', () => ({ packReady: vi.fn(async () => true) }))

const player = await import('../../src/tts/player')

interface FakePlayer {
  start: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
  pause: ReturnType<typeof vi.fn>
  toggle: ReturnType<typeof vi.fn>
  skip: ReturnType<typeof vi.fn>
  skipChapter: ReturnType<typeof vi.fn>
  setPrefs: ReturnType<typeof vi.fn>
}

let db: AppDB
let onState: ((st: PlayerState) => void) | undefined
let fakePlayer: FakePlayer
let fakeRecorder: { status: ReturnType<typeof vi.fn>; end: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> }
let latest: Listen | undefined
const adapter = {
  current: {
    visible: () => null,
    onRelocate: () => () => {},
    goToRange: vi.fn(async () => {}),
  } as unknown as ReaderAdapter,
}

function Harness(props: { bookId: string }) {
  const l = useListen({
    db,
    adapter,
    bookId: props.bookId,
    title: 'Sách mẫu',
    chapter: 'Chương 1',
    onNeedVoice: () => {},
  })
  latest = l
  return null
}

/** Starts reading and waits until the player has been built and handed its onState. */
async function startReading(): Promise<void> {
  act(() => latest!.startHere())
  await waitFor(() => expect(onState).toBeDefined())
}

function emit(status: PlayerState['status']): void {
  act(() => onState!({ status, pos: null, utterance: null }))
}

beforeEach(() => {
  db = new AppDB(`use-listen-stats-${crypto.randomUUID()}`)
  onState = undefined
  latest = undefined
  fakePlayer = {
    start: vi.fn(),
    stop: vi.fn(),
    pause: vi.fn(),
    toggle: vi.fn(),
    skip: vi.fn(),
    skipChapter: vi.fn(),
    setPrefs: vi.fn(),
  }
  fakeRecorder = { status: vi.fn(), end: vi.fn(), dispose: vi.fn() }
  vi.mocked(player.createPlayer).mockImplementation((deps) => {
    onState = deps.onState
    return fakePlayer as unknown as ReturnType<typeof player.createPlayer>
  })
  vi.mocked(createListenRecorder).mockImplementation(() => fakeRecorder as unknown as ListenRecorder)
  setListenQueue(null)
})

afterEach(() => {
  cleanup()
  setListenQueue(null)
  vi.restoreAllMocks()
  db.close()
})

describe('use-listen-stats wiring', () => {
  it('listen-stats.recorder.triggers: one recorder per hook instance, shared across re-renders', () => {
    const queue = { add: vi.fn(), flush: vi.fn(), beacon: vi.fn(), start: vi.fn(), stop: vi.fn() }
    setListenQueue(queue)
    const { rerender } = render(<Harness bookId="b1" />)
    rerender(<Harness bookId="b1" />)
    rerender(<Harness bookId="b1" />)
    expect(createListenRecorder).toHaveBeenCalledTimes(1)
    expect(createListenRecorder).toHaveBeenCalledWith(queue)
  })

  it('listen-stats.queue.no-r2: with no queue the recorder is built with null', () => {
    render(<Harness bookId="b1" />)
    expect(createListenRecorder).toHaveBeenCalledWith(null)
  })

  it('listen-stats.recorder.triggers: player states go to status() with the book and prefs as meta', async () => {
    render(<Harness bookId="sach-mau" />)
    await startReading()
    emit('playing')
    expect(fakeRecorder.status).toHaveBeenLastCalledWith('playing', {
      book: 'sach-mau',
      engine: 'tinyvoca',
      music: false,
      jingle: true,
    })
    emit('paused')
    expect(fakeRecorder.status).toHaveBeenLastCalledWith('paused', expect.objectContaining({ book: 'sach-mau' }))
  })

  it('listen-stats.recorder.triggers: stop() ends the recorder, unmount disposes it', async () => {
    const { unmount } = render(<Harness bookId="b1" />)
    await startReading()
    act(() => latest!.stop())
    expect(fakeRecorder.end).toHaveBeenCalled()
    expect(fakeRecorder.dispose).not.toHaveBeenCalled()
    // Effects are registered after the first paint; let it happen before unmounting.
    await new Promise((r) => setTimeout(r, 20))
    unmount()
    // Passive effect cleanups run after paint.
    await waitFor(() => expect(fakeRecorder.dispose).toHaveBeenCalledTimes(1))
  })

  it('listen-stats.reader.silent: a 503 from /listens leaves the reader state and playback unchanged', async () => {
    let clock = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => clock)
    const fetchFn = vi.fn(async () => new Response('', { status: 503 }))
    const queue = createListenQueue({
      db,
      endpoint: 'https://r2.test/listens',
      fetch: fetchFn as unknown as typeof fetch,
      online: () => true,
    })
    setListenQueue(queue)
    // The real recorder: a 60 s listen is a record, the 503 must not reach the reader.
    const actual = await vi.importActual<typeof import('../../src/stats/listen-recorder')>(
      '../../src/stats/listen-recorder',
    )
    vi.mocked(createListenRecorder).mockImplementation(actual.createListenRecorder)

    render(<Harness bookId="b1" />)
    await startReading()
    emit('playing')
    clock += 60_000
    act(() => latest!.stop())
    await waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(1))
    expect(latest!.state.status).toBe('idle')
    expect(latest!.active).toBe(false)
    expect(fakePlayer.stop).toHaveBeenCalled()
  })
})
