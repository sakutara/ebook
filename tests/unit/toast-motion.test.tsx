import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/preact'
import { Toast } from '../../src/ui/Toast'
import { showToast, toast } from '../../src/ui/toast-store'

beforeEach(() => {
  vi.useFakeTimers()
  toast.value = null
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  toast.value = null
})

const el = () => document.querySelector('[role="status"]') as HTMLElement | null

describe('audiobook.motion.m2a toast enter and exit', () => {
  it('audiobook.motion.m2a enters from opacity 0 and translateY to the shown state with base tokens', () => {
    render(<Toast />)
    act(() => showToast('Đã chuyển sang giọng chất lượng cao', 5000))
    expect(el()).not.toBeNull()
    act(() => void vi.advanceTimersByTime(50))
    const c = el()!.className
    expect(c).toContain('opacity-100')
    expect(c).toContain('translate-y-0')
    expect(c).toContain('duration-(--dur-base)')
    expect(c).toContain('ease-(--ease-out)')
    expect(c).toContain('transition-[opacity,transform]')
  })

  it('audiobook.motion.m2a exit fades with fast/ease-in tokens then unmounts', () => {
    render(<Toast />)
    act(() => showToast('x', 1000))
    act(() => void vi.advanceTimersByTime(50))
    act(() => void vi.advanceTimersByTime(1000))
    expect(el()).not.toBeNull()
    expect(el()!.className).toContain('opacity-0')
    expect(el()!.className).toContain('duration-(--dur-fast)')
    expect(el()!.className).toContain('ease-(--ease-in)')
    act(() => void vi.advanceTimersByTime(200))
    expect(el()).toBeNull()
  })

  it('audiobook.motion.m2a reduced motion keeps opacity only (no translate, fast duration)', () => {
    render(<Toast />)
    act(() => showToast('x', 5000))
    act(() => void vi.advanceTimersByTime(50))
    const c = el()!.className
    expect(c).toContain('motion-reduce:translate-y-0')
    expect(c).toContain('motion-reduce:duration-(--dur-fast)')
  })

  it('audiobook.motion.m2a a new toast replaces the old text without leaving', () => {
    render(<Toast />)
    act(() => showToast('một', 5000))
    act(() => void vi.advanceTimersByTime(50))
    act(() => showToast('hai', 5000))
    act(() => void vi.advanceTimersByTime(50))
    expect(el()!.textContent).toContain('hai')
    expect(el()!.className).toContain('opacity-100')
  })
})
