import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { ListenBar } from '../../src/ui/reader/ListenBar'
import type { Listen } from '../../src/ui/reader/useListen'

const listen = (status: 'playing' | 'loading' | 'idle' = 'playing'): Listen => ({
  state: { status, pos: null, utterance: null },
  active: true,
  following: true,
  startHere: vi.fn(),
  toggle: vi.fn(),
  pause: vi.fn(),
  skip: vi.fn(),
  skipChapter: vi.fn(),
  locate: vi.fn(),
  stop: vi.fn(),
  leave: vi.fn(),
})

const voice = (over: Partial<{ name: string; isDefault: boolean }> = {}) => ({
  name: 'Thiện Minh',
  isDefault: true,
  onOpen: vi.fn(),
  ...over,
})

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('audiobook.narrator.genre chip', () => {
  it('audiobook.narrator.genre chip is a dialog button with the design name and min-h-11', () => {
    const v = voice()
    render(<ListenBar listen={listen()} onSettings={() => {}} voice={v} />)
    const chip = screen.getByRole('button', { name: 'Giọng đọc: Thiện Minh, mặc định theo thể loại' })
    expect(chip.getAttribute('aria-haspopup')).toBe('dialog')
    expect(chip.className).toContain('min-h-11')
    expect(chip.textContent).toContain('Thiện Minh · mặc định')
    fireEvent.click(chip)
    expect(v.onOpen).toHaveBeenCalledTimes(1)
  })

  it('audiobook.narrator.genre non-default voice has no "mặc định"', () => {
    render(<ListenBar listen={listen()} onSettings={() => {}} voice={voice({ name: 'Quỳnh Anh', isDefault: false })} />)
    const chip = screen.getByRole('button', { name: 'Giọng đọc: Quỳnh Anh' })
    expect(chip.textContent).not.toContain('mặc định')
  })

  it('audiobook.narrator.genre without a voice prop there is no chip', () => {
    render(<ListenBar listen={listen()} onSettings={() => {}} />)
    expect(screen.queryByRole('button', { name: /Giọng đọc:/ })).toBeNull()
  })
})

describe('audiobook.switch badge', () => {
  it('audiobook.switch.upgrade shows HQ with its label', () => {
    render(<ListenBar listen={listen()} onSettings={() => {}} voice={voice()} engineBadge="hq" />)
    const b = screen.getByLabelText('Giọng chất lượng cao')
    expect(b.textContent).toBe('HQ')
  })

  it('audiobook.switch.fallback shows Dự phòng', () => {
    render(<ListenBar listen={listen()} onSettings={() => {}} voice={voice()} engineBadge="fallback" />)
    expect(screen.getByText('Dự phòng')).toBeTruthy()
  })

  it('audiobook.switch.fallback plain TinyVoca shows no badge', () => {
    render(<ListenBar listen={listen()} onSettings={() => {}} voice={voice()} engineBadge={null} />)
    expect(screen.queryByText('HQ')).toBeNull()
    expect(screen.queryByText('Dự phòng')).toBeNull()
  })

  it('audiobook.switch.upgrade status line keeps aria-live polite', () => {
    render(<ListenBar listen={listen('loading')} onSettings={() => {}} voice={voice()} />)
    const s = screen.getByRole('status')
    expect(s.getAttribute('aria-live')).toBe('polite')
    expect(s.textContent).toContain('Đang chuẩn bị giọng đọc')
  })
})

describe('audiobook.motion.m2b chip ring', () => {
  const ring = () => document.querySelector('[data-ring]') as HTMLElement
  const rerender = (r: ReturnType<typeof render>, seq: number) =>
    r.rerender(<ListenBar listen={listen()} onSettings={() => {}} voice={voice()} engineBadge="hq" switchSeq={seq} />)

  it('audiobook.motion.m2b ring is off at first, on at a switch, off after 1200 ms plus the exit', () => {
    const r = render(<ListenBar listen={listen()} onSettings={() => {}} voice={voice()} engineBadge={null} switchSeq={0} />)
    expect(ring().className).toContain('opacity-0')
    act(() => rerender(r, 1))
    expect(ring().className).toContain('opacity-100')
    expect(ring().className).toContain('motion-reduce:hidden')
    act(() => void vi.advanceTimersByTime(1100))
    expect(ring().className).toContain('opacity-100')
    act(() => void vi.advanceTimersByTime(150))
    expect(ring().className).toContain('opacity-0')
  })

  it('audiobook.motion.m2b a new switch restarts the hold', () => {
    const r = render(<ListenBar listen={listen()} onSettings={() => {}} voice={voice()} engineBadge={null} switchSeq={0} />)
    act(() => rerender(r, 1))
    act(() => void vi.advanceTimersByTime(1000))
    act(() => rerender(r, 2))
    act(() => void vi.advanceTimersByTime(1000))
    expect(ring().className).toContain('opacity-100')
    act(() => void vi.advanceTimersByTime(250))
    expect(ring().className).toContain('opacity-0')
  })
})
