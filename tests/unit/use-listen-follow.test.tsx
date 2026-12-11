import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, act, cleanup, waitFor } from '@testing-library/preact'
import { AppDB } from '../../src/db/db'
import { useListen, type Listen } from '../../src/ui/reader/useListen'
import type { PlayerState } from '../../src/tts/player'
import type { ReaderAdapter, RelocateInfo } from '../../src/reader/adapter'
import { createAudioOut } from '../../src/tts/audio-out'
import { createBookText } from '../../src/tts/book-text'

vi.mock('foliate-js/view.js', () => ({}))
vi.mock('../../src/tts/player', () => ({ createPlayer: vi.fn() }))
vi.mock('../../src/tts/audio-out', () => ({ createAudioOut: vi.fn() }))
vi.mock('../../src/tts/engines', () => ({
  createEngineStore: vi.fn(() => ({ engineFor: vi.fn(), destroy: vi.fn() })),
}))
vi.mock('../../src/tts/book-text', () => ({ createBookText: vi.fn() }))
vi.mock('../../src/tts/voice-pack', () => ({ packReady: vi.fn(async () => true) }))

const player = await import('../../src/tts/player')

let db: AppDB
let onState: ((st: PlayerState) => void) | undefined
let latest: Listen | undefined
let relocate: ((i: RelocateInfo) => void) | undefined
let progress: number | null
let doc: Document
let text: Text
let visibleRange: Range | null
const goToRange = vi.fn(async () => {})
const adapter = {
  current: {
    visible: () => ({ index: 0, doc, range: visibleRange }),
    onRelocate: (cb: (i: RelocateInfo) => void) => {
      relocate = cb
      return () => {}
    },
    goToRange,
  } as unknown as ReaderAdapter,
}

// "AAAAAAAAAA" (first page) + "BBBBBBBBBB" (second page); sentence 0 = 0..10, 1 = 5..20 (crosses), 2 = 12..20
const units = () => [
  { start: { node: text, offset: 0 }, end: { node: text, offset: 10 } },
  { start: { node: text, offset: 5 }, end: { node: text, offset: 20 } },
  { start: { node: text, offset: 12 }, end: { node: text, offset: 20 } },
]

function view(from: number, to: number): void {
  visibleRange = doc.createRange()
  visibleRange.setStart(text, from)
  visibleRange.setEnd(text, to)
}

function Harness() {
  latest = useListen({ db, adapter, bookId: 'b1', title: 'T', chapter: 'C', onNeedVoice: () => {} })
  return null
}

async function startReading(): Promise<void> {
  act(() => latest!.startHere())
  await waitFor(() => expect(onState).toBeDefined())
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
}

function emit(status: PlayerState['status'], index: number | null): void {
  act(() => onState!({ status, pos: index === null ? null : { section: 0, index }, utterance: null }))
}

beforeEach(() => {
  db = new AppDB(`use-listen-follow-${crypto.randomUUID()}`)
  onState = undefined
  latest = undefined
  relocate = undefined
  progress = 0
  doc = document.implementation.createHTMLDocument('x')
  text = doc.createTextNode('A'.repeat(10) + 'B'.repeat(10))
  doc.body.appendChild(text)
  view(0, 10)
  goToRange.mockClear()
  vi.mocked(createAudioOut).mockImplementation(
    () => ({ unlock: vi.fn(), close: vi.fn(), clipProgress: () => progress }) as unknown as ReturnType<typeof createAudioOut>,
  )
  vi.mocked(createBookText).mockImplementation(
    () => ({ fromRendered: () => units() }) as unknown as ReturnType<typeof createBookText>,
  )
  vi.mocked(player.createPlayer).mockImplementation((deps) => {
    onState = deps.onState
    return { start: vi.fn(), stop: vi.fn(), pause: vi.fn(), toggle: vi.fn(), skip: vi.fn(), skipChapter: vi.fn(), setPrefs: vi.fn() } as unknown as ReturnType<typeof player.createPlayer>
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  db.close()
})

const move = (byUser: boolean): void => act(() => relocate!({ byUser } as RelocateInfo))

describe('use-listen follow', () => {
  it('audiobook.follow.page: a relocate with byUser false keeps following', async () => {
    render(<Harness />)
    await startReading()
    emit('playing', 0)
    move(false)
    expect(latest!.following).toBe(true)
  })

  it('audiobook.follow.page: a user move away turns following off, back onto the sentence resumes it', async () => {
    render(<Harness />)
    await startReading()
    emit('playing', 0)
    view(10, 20)
    move(true)
    expect(latest!.following).toBe(false)
    view(0, 10)
    move(true)
    expect(latest!.following).toBe(true)
  })

  it('audiobook.follow.page: pos on screen gives no goToRange, off screen gives one', async () => {
    render(<Harness />)
    await startReading()
    emit('playing', 0)
    expect(goToRange).not.toHaveBeenCalled()
    emit('playing', 2)
    expect(goToRange).toHaveBeenCalledTimes(1)
  })

  it('audiobook.follow.split: a sentence crossing the page end turns once when clipProgress passes the split', async () => {
    render(<Harness />)
    await startReading()
    emit('playing', 1) // 5 of 15 chars on this page: split 1/3
    progress = 0.2
    act(() => void vi.advanceTimersByTime(250))
    expect(goToRange).not.toHaveBeenCalled()
    progress = 0.4
    act(() => void vi.advanceTimersByTime(250))
    expect(goToRange).toHaveBeenCalledTimes(1)
    const pick = goToRange.mock.calls[0] as unknown as [number, (d: Document) => Range]
    const r = pick[1](doc)
    expect([r.startContainer, r.startOffset]).toEqual([text, 10])
    act(() => void vi.advanceTimersByTime(1000))
    expect(goToRange).toHaveBeenCalledTimes(1)
  })

  it('audiobook.follow.paused: no turn while paused, then it goes on after resume', async () => {
    render(<Harness />)
    await startReading()
    emit('playing', 1)
    emit('paused', 1)
    progress = 0.9
    act(() => void vi.advanceTimersByTime(1000))
    expect(goToRange).not.toHaveBeenCalled()
    emit('playing', null)
    act(() => void vi.advanceTimersByTime(250))
    expect(goToRange).toHaveBeenCalledTimes(1)
  })

  it('audiobook.follow.split: no turn when not following', async () => {
    render(<Harness />)
    await startReading()
    emit('playing', 1)
    view(10, 20)
    move(true)
    progress = 0.9
    act(() => void vi.advanceTimersByTime(1000))
    expect(goToRange).not.toHaveBeenCalled()
  })

  it('audiobook.follow.split: no turn when clipProgress is null', async () => {
    render(<Harness />)
    await startReading()
    emit('playing', 1)
    progress = null
    act(() => void vi.advanceTimersByTime(1000))
    progress = 0.9
    act(() => void vi.advanceTimersByTime(1000))
    expect(goToRange).not.toHaveBeenCalled()
  })

  it('audiobook.follow.tap: a relocate that is not a user move leaves following on', async () => {
    render(<Harness />)
    await startReading()
    emit('playing', 1)
    move(false)
    expect(latest!.following).toBe(true)
  })
})
