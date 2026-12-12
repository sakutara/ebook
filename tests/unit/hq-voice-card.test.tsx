import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/preact'
import { HqVoiceCard, type HqActions } from '../../src/ui/audio/HqVoiceCard'
import type { HqSnapshot } from '../../src/tts/hq-controller'

afterEach(cleanup)

const MB = 1048576
function acts(): HqActions {
  return { accept: vi.fn(), cancel: vi.fn(), later: vi.fn(), retry: vi.fn(), remove: vi.fn() }
}
function show(s: HqSnapshot, a = acts()) {
  const r = render(<HqVoiceCard snapshot={s} actions={a} />)
  return { a, ...r }
}

describe('HqVoiceCard', () => {
  it('audiobook.hq.offer: size, Wi-Fi hint, nothing starts until Tải ngay; Để sau hides', () => {
    const { a } = show({ kind: 'offer', metered: false })
    expect(screen.getByText('Giọng đọc chất lượng cao')).toBeTruthy()
    expect(screen.getByText(/272 MB/)).toBeTruthy()
    expect(screen.getByText(/Wi-Fi/)).toBeTruthy()
    expect(screen.getByText('Trong lúc tải vẫn nghe giọng hiện tại.')).toBeTruthy()
    expect(a.accept).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Tải ngay/ }))
    expect(a.accept).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: /Để sau/ }))
    expect(a.later).toHaveBeenCalledTimes(1)
  })

  it('audiobook.hq.offer: metered adds the mobile data note', () => {
    show({ kind: 'offer', metered: true })
    expect(screen.getByText(/Bạn đang dùng dữ liệu di động\./)).toBeTruthy()
  })

  it('audiobook.hq.offer: hidden renders nothing (W3h)', () => {
    const { container } = show({ kind: 'hidden', metered: false })
    expect(container.innerHTML).toBe('')
  })

  it('audiobook.hq.download: progress text, progressbar and Huỷ', () => {
    const { a } = show({ kind: 'loading', metered: false, done: 130 * MB, total: 272 * MB })
    expect(screen.getByText(/Đang tải… 48% \(130 \/ 272 MB\)/)).toBeTruthy()
    const bar = screen.getByRole('progressbar')
    expect(bar.getAttribute('aria-valuenow')).toBe('48')
    fireEvent.click(screen.getByRole('button', { name: /Huỷ/ }))
    expect(a.cancel).toHaveBeenCalledTimes(1)
  })

  it('audiobook.hq.download: live region is polite and throttled to 10% steps', () => {
    const s = (p: number): HqSnapshot => ({ kind: 'loading', metered: false, done: p * MB, total: 100 * MB })
    const { rerender } = render(<HqVoiceCard snapshot={s(41)} actions={acts()} />)
    const live = () => document.querySelector('[aria-live="polite"]')!
    expect(live().textContent).toContain('40%')
    rerender(<HqVoiceCard snapshot={s(47)} actions={acts()} />)
    expect(live().textContent).toContain('40%')
    rerender(<HqVoiceCard snapshot={s(52)} actions={acts()} />)
    expect(live().textContent).toContain('50%')
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('52')
  })

  it('audiobook.motion.m1: fill is scaleX with --dur-base, no transition under reduced motion', () => {
    show({ kind: 'loading', metered: false, done: 50 * MB, total: 100 * MB })
    const fill = screen.getByRole('progressbar').firstElementChild as HTMLElement
    expect(fill.style.transform).toBe('scaleX(0.5)')
    expect(fill.className).toContain('origin-left')
    expect(fill.className).toContain('duration-(--dur-base)')
    expect(fill.className).toContain('ease-(--ease-in-out)')
    expect(fill.className).toContain('motion-reduce:transition-none')
    expect(fill.style.width).toBe('')
  })

  it('audiobook.hq.download: paused offers Tiếp tục tải', () => {
    const { a } = show({ kind: 'paused', metered: false, done: 10 * MB, total: 272 * MB, why: 'cancelled' })
    expect(screen.getByText('Tải bị gián đoạn.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục tải/ }))
    expect(a.accept).toHaveBeenCalledTimes(1)
  })

  it('audiobook.hq.download.integrity: error, offline and no-space texts', () => {
    show({ kind: 'paused', metered: false, done: 0, total: 272 * MB, why: 'offline' })
    expect(screen.getByText('Cần mạng để tải. Giọng hiện tại vẫn dùng được.')).toBeTruthy()
    cleanup()
    show({ kind: 'paused', metered: false, done: 0, total: 272 * MB, why: 'no-space' })
    expect(screen.getByText('Không đủ dung lượng trống (cần ~272 MB).')).toBeTruthy()
    cleanup()
    show({ kind: 'paused', metered: false, done: 0, total: 272 * MB, why: 'error' })
    expect(screen.getByText('Tải bị gián đoạn.')).toBeTruthy()
  })

  it('audiobook.hq.download: checking and ready texts', () => {
    show({ kind: 'checking', metered: false })
    expect(screen.getByText('Đang kiểm tra tốc độ máy…')).toBeTruthy()
    cleanup()
    show({ kind: 'ready', metered: false })
    expect(screen.getByText('Đã sẵn sàng — chuyển giọng từ câu tiếp theo.')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Xoá/ })).toBeTruthy()
  })

  it('audiobook.hq.weak: no download button; after probe offers delete and retry', () => {
    const t = 'Máy này chưa đủ mạnh cho giọng chất lượng cao, tiếp tục dùng giọng hiện tại.'
    show({ kind: 'weak', metered: false, why: 'slow' })
    expect(screen.getByText(t)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    cleanup()
    const { a } = show({ kind: 'weak-after-probe', metered: false })
    expect(screen.getByText(t)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Thử lại kiểm tra/ }))
    expect(a.retry).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /Xoá để giải phóng 272 MB/ })).toBeTruthy()
  })

  it('audiobook.hq.delete: inline confirm focuses the confirm button first; Không cancels', () => {
    const { a } = show({ kind: 'ready', metered: false })
    fireEvent.click(screen.getByRole('button', { name: /Xoá/ }))
    expect(screen.getByText('Xoá giọng chất lượng cao (272 MB)? Sẽ dùng giọng dự phòng.')).toBeTruthy()
    const ok = screen.getByRole('button', { name: 'Xoá' })
    expect(document.activeElement).toBe(ok)
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Không' }))
    expect(a.remove).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Xoá/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Xoá' }))
    expect(a.remove).toHaveBeenCalledTimes(1)
  })

  it('audiobook.hq.layout.narrow: stacked, wrapping, no fixed widths', () => {
    show({ kind: 'offer', metered: true })
    const card = screen.getByRole('group', { name: 'Giọng đọc chất lượng cao' })
    expect(card.className).toContain('flex-col')
    expect(card.className).toContain('min-w-0')
    const row = screen.getByRole('button', { name: /Tải ngay/ }).parentElement!
    expect(row.className).toContain('flex-wrap')
  })

  it('audiobook.hq.layout.wide: same card fills the panel with sm: padding', () => {
    show({ kind: 'offer', metered: false })
    const card = screen.getByRole('group', { name: 'Giọng đọc chất lượng cao' })
    expect(card.className).toContain('sm:p-5')
    expect(card.className).not.toMatch(/(^|\s)w-\d/)
  })
})
