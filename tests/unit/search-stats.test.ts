import { describe, it, expect, vi } from 'vitest'
import { SEARCH_SETTLE_MS, createSearchWatcher } from '../../src/ui/library/search-stats'

/** Fake timer: callbacks fire only when the test advances the clock. */
function fakeTimers() {
  let now = 0
  let nextId = 1
  const pending = new Map<number, { at: number; fn: () => void }>()
  const setTimer = ((fn: () => void, ms: number) => {
    const id = nextId++
    pending.set(id, { at: now + ms, fn })
    return id as unknown as ReturnType<typeof setTimeout>
  }) as unknown as typeof setTimeout
  const clearTimer = ((id: number) => {
    pending.delete(id)
  }) as unknown as typeof clearTimeout
  function advance(ms: number): void {
    const end = now + ms
    for (;;) {
      const due = [...pending.entries()]
        .filter(([, t]) => t.at <= end)
        .sort((a, b) => a[1].at - b[1].at)[0]
      if (!due) break
      pending.delete(due[0])
      now = due[1].at
      due[1].fn()
    }
    now = end
  }
  return { setTimer, clearTimer, advance, count: () => pending.size }
}

describe('site-analytics.p2.search-settle', () => {
  it('site-analytics.p2.search-settle: SEARCH_SETTLE_MS is 1500', () => {
    expect(SEARCH_SETTLE_MS).toBe(1500)
  })

  it('site-analytics.p2.search-settle: a query settles after 1500 ms without change', () => {
    const t = fakeTimers()
    const onSettled = vi.fn()
    const w = createSearchWatcher({ onSettled, setTimer: t.setTimer, clearTimer: t.clearTimer })
    w.change('tiên')
    t.advance(1499)
    expect(onSettled).not.toHaveBeenCalled()
    t.advance(1)
    expect(onSettled).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledWith('tiên')
  })

  it('site-analytics.p2.search-settle: typing restarts the timer; only the last text settles', () => {
    const t = fakeTimers()
    const onSettled = vi.fn()
    const w = createSearchWatcher({ onSettled, setTimer: t.setTimer, clearTimer: t.clearTimer })
    w.change('tiên')
    t.advance(2000)
    expect(onSettled).toHaveBeenCalledTimes(1)
    w.change('tiên nghịch')
    t.advance(2000)
    expect(onSettled).toHaveBeenCalledTimes(2)
    expect(onSettled).toHaveBeenLastCalledWith('tiên nghịch')
  })

  it('site-analytics.p2.search-settle: a change before 1500 ms keeps the earlier text from settling', () => {
    const t = fakeTimers()
    const onSettled = vi.fn()
    const w = createSearchWatcher({ onSettled, setTimer: t.setTimer, clearTimer: t.clearTimer })
    w.change('a')
    t.advance(1000)
    w.change('ab')
    t.advance(1000)
    expect(onSettled).not.toHaveBeenCalled()
    t.advance(500)
    expect(onSettled).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledWith('ab')
    expect(t.count()).toBe(0)
  })

  it('site-analytics.p2.search-settle: flush settles the pending text now and cancels its timer', () => {
    const t = fakeTimers()
    const onSettled = vi.fn()
    const w = createSearchWatcher({ onSettled, setTimer: t.setTimer, clearTimer: t.clearTimer })
    w.change('tiên')
    w.flush()
    expect(onSettled).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledWith('tiên')
    expect(t.count()).toBe(0)
    t.advance(5000)
    expect(onSettled).toHaveBeenCalledTimes(1)
  })

  it('site-analytics.p2.search-settle: flush with nothing pending does nothing', () => {
    const t = fakeTimers()
    const onSettled = vi.fn()
    const w = createSearchWatcher({ onSettled, setTimer: t.setTimer, clearTimer: t.clearTimer })
    w.flush()
    expect(onSettled).not.toHaveBeenCalled()
    w.change('tiên')
    w.flush()
    w.flush()
    expect(onSettled).toHaveBeenCalledTimes(1)
  })

  it('site-analytics.p2.search-settle: onSettled receives the raw text of the last change', () => {
    const t = fakeTimers()
    const onSettled = vi.fn()
    const w = createSearchWatcher({ onSettled, setTimer: t.setTimer, clearTimer: t.clearTimer })
    w.change('  Tiên   Nghịch ')
    w.flush()
    expect(onSettled).toHaveBeenCalledWith('  Tiên   Nghịch ')
  })

  it('site-analytics.p2.search-settle: dispose clears a pending timer and reports nothing', () => {
    const t = fakeTimers()
    const onSettled = vi.fn()
    const w = createSearchWatcher({ onSettled, setTimer: t.setTimer, clearTimer: t.clearTimer })
    w.change('tiên')
    w.dispose()
    expect(t.count()).toBe(0)
    t.advance(5000)
    w.flush()
    expect(onSettled).not.toHaveBeenCalled()
  })
})

describe('site-analytics.p2.search-dedupe', () => {
  it('site-analytics.p2.search-dedupe: the same normalised query is reported once per watcher', () => {
    const t = fakeTimers()
    const onSettled = vi.fn()
    const w = createSearchWatcher({ onSettled, setTimer: t.setTimer, clearTimer: t.clearTimer })
    w.change('tiên')
    w.flush()
    w.change('Tien ')
    w.flush()
    w.change('tiên')
    t.advance(SEARCH_SETTLE_MS)
    expect(onSettled).toHaveBeenCalledTimes(1)
  })

  it('site-analytics.p2.search-dedupe: a return to an earlier query is not counted again', () => {
    const t = fakeTimers()
    const onSettled = vi.fn()
    const w = createSearchWatcher({ onSettled, setTimer: t.setTimer, clearTimer: t.clearTimer })
    w.change('a')
    w.flush()
    w.change('b')
    w.flush()
    w.change('a')
    w.flush()
    expect(onSettled.mock.calls.map((c) => c[0])).toEqual(['a', 'b'])
  })

  it('site-analytics.p2.search-dedupe: empty or whitespace-only text is never reported', () => {
    const t = fakeTimers()
    const onSettled = vi.fn()
    const w = createSearchWatcher({ onSettled, setTimer: t.setTimer, clearTimer: t.clearTimer })
    w.change('')
    w.flush()
    w.change('   ')
    w.flush()
    t.advance(SEARCH_SETTLE_MS)
    expect(onSettled).not.toHaveBeenCalled()
  })
})
