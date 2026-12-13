import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/preact'
import { ListenBar } from '../../src/ui/reader/ListenBar'
import type { Listen } from '../../src/ui/reader/useListen'

const listen = (): Listen => ({
  state: { status: 'playing', pos: null, utterance: null },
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

afterEach(() => {
  cleanup()
})

describe('audiobook.motion.m3 ListenBar speaker line', () => {
  it('audiobook.motion.m3: renders "<character> · <voice>" with aria-live="off" and empty:hidden when activeSpeaker is set', () => {
    const { container, rerender } = render(
      <ListenBar listen={listen()} onSettings={() => {}} activeSpeaker={{ name: 'Trần Mộ', voiceLabel: 'Hải Đăng' }} />,
    )

    const line = screen.getByText('Trần Mộ · Hải Đăng')
    expect(line.tagName).toBe('P')
    expect(line.getAttribute('aria-live')).toBe('off')
    expect(line.className).toContain('empty:hidden')
    expect(line.className).toContain('duration-(--dur-fast)')
    expect(line.className).toContain('motion-reduce:transition-opacity')

    rerender(<ListenBar listen={listen()} onSettings={() => {}} activeSpeaker={null} />)
    const emptyLine = container.querySelector('p[aria-live="off"]')
    expect(emptyLine?.textContent).toBe('')
  })

  it('audiobook.motion.m3: restarts enter transition when activeSpeaker changes', () => {
    const { rerender } = render(
      <ListenBar listen={listen()} onSettings={() => {}} activeSpeaker={{ name: 'Trần Mộ', voiceLabel: 'Hải Đăng' }} />,
    )
    const first = screen.getByText('Trần Mộ · Hải Đăng')
    expect(first.className).toContain('opacity-0')
    expect(first.className).toContain('translate-y-1')

    rerender(
      <ListenBar listen={listen()} onSettings={() => {}} activeSpeaker={{ name: 'Vân Nhi', voiceLabel: 'Minh Ngọc' }} />,
    )
    const second = screen.getByText('Vân Nhi · Minh Ngọc')
    expect(second.className).toContain('opacity-0')
    expect(second.className).toContain('translate-y-1')
  })
})
