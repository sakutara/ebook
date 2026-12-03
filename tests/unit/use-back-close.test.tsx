import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, act } from '@testing-library/preact'
import { useState } from 'preact/hooks'
import { useBackClose } from '../../src/ui/useBackClose'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  history.replaceState(null, '', '#/')
})

/** Simulates the browser traversing to an entry with `state` (as Back does). */
function popTo(state: unknown): void {
  history.replaceState(state, '', '#/')
  act(() => {
    window.dispatchEvent(new PopStateEvent('popstate', { state }))
  })
}

function Layers(p: { outer: boolean; inner: boolean; onOuter?: () => void; onInner?: () => void }) {
  const [outer, setOuter] = useState(p.outer)
  const [inner, setInner] = useState(p.inner)
  useBackClose(outer, () => {
    setOuter(false)
    p.onOuter?.()
  })
  useBackClose(inner, () => {
    setInner(false)
    p.onInner?.()
  })
  return (
    <>
      {outer && <div role="dialog" aria-label="outer" />}
      {inner && <div role="dialog" aria-label="inner" />}
      <button type="button" onClick={() => setInner(false)}>close inner</button>
    </>
  )
}

describe('error-report.layers.back.nested', () => {
  it('error-report.layers.back.nested: an inner overlay closing itself removes its entry and leaves the outer open', () => {
    const back = vi.spyOn(history, 'back').mockImplementation(() => {})
    const { queryByRole, getByText } = render(<Layers outer inner />)
    // Outer pushed depth 1, inner pushed depth 2 on top of it.
    expect(history.state).toMatchObject({ overlay: true, overlayDepth: 2 })
    act(() => {
      getByText('close inner').click()
    })
    // The inner entry (depth 2) is on top, so its cleanup drops it.
    expect(back).toHaveBeenCalledTimes(1)
    expect(queryByRole('dialog', { name: 'inner' })).toBeNull()
    expect(queryByRole('dialog', { name: 'outer' })).not.toBeNull()
  })

  it('error-report.layers.back.nested: a popstate to a shallower depth closes only the deeper overlay', () => {
    vi.spyOn(history, 'back').mockImplementation(() => {})
    const { queryByRole } = render(<Layers outer inner />)
    expect(history.state).toMatchObject({ overlayDepth: 2 })
    popTo({ overlay: true, overlayDepth: 1 })
    expect(queryByRole('dialog', { name: 'inner' })).toBeNull()
    expect(queryByRole('dialog', { name: 'outer' })).not.toBeNull()
  })

  it('error-report.layers.back.nested: a popstate past every overlay closes both', () => {
    vi.spyOn(history, 'back').mockImplementation(() => {})
    const { queryByRole } = render(<Layers outer inner />)
    popTo({ overlay: true, overlayDepth: 1 })
    popTo(null)
    expect(queryByRole('dialog', { name: 'outer' })).toBeNull()
    expect(queryByRole('dialog', { name: 'inner' })).toBeNull()
  })

  it('error-report.layers.back.nested: cleanup calls history.back only at its own depth', () => {
    const back = vi.spyOn(history, 'back').mockImplementation(() => {})
    const outer = render(<Layers outer inner={false} />)
    const inner = render(<Layers outer={false} inner />)
    expect(history.state).toMatchObject({ overlayDepth: 2 })
    // Unmounting the outer one while the inner entry is on top must not pop the inner entry.
    act(() => outer.unmount())
    expect(back).not.toHaveBeenCalled()
    // The inner overlay is at its own depth on top, so its cleanup pops it.
    act(() => inner.unmount())
    expect(back).toHaveBeenCalledTimes(1)
  })
})
