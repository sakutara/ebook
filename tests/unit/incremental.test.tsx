import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, act, cleanup } from '@testing-library/preact'
import { ioInstances, triggerIntersect } from '../setup'
import { useIncrementalList, type PageMemory } from '../../src/ui/library/useIncrementalList'

function Grid({ items, resetKey = '', memoryId, horizontal }: {
  items: number[]; resetKey?: string; memoryId?: string; horizontal?: boolean
}) {
  const { visible, sentinelRef } = useIncrementalList(items, { resetKey, memory, memoryId, horizontal })
  return (
    <div>
      <ul>
        {visible.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
      <div data-testid="sentinel" ref={sentinelRef} />
    </div>
  )
}

const memory: PageMemory = new Map()

const range = (n: number) => Array.from({ length: n }, (_, i) => i)

beforeEach(() => {
  ioInstances.length = 0
  memory.clear()
})

afterEach(() => {
  cleanup()
  ioInstances.length = 0
})

describe('library.grid.incremental', () => {
  const count = (c: Element) => c.querySelectorAll('li').length
  const more = () => act(() => triggerIntersect(screen.getByTestId('sentinel')))

  it('library.grid.incremental: 130 items render 50, 100, 130 as the sentinel intersects', () => {
    const { container } = render(<Grid items={range(130)} />)
    expect(count(container)).toBe(50)
    more()
    expect(count(container)).toBe(100)
    more()
    expect(count(container)).toBe(130)
    // Nothing more to reveal: stays at 130.
    more()
    expect(count(container)).toBe(130)
  })

  it('library.grid.incremental: new data with the same reset key keeps the loaded pages', () => {
    const items = range(130)
    const { container, rerender } = render(<Grid items={items} />)
    more()
    rerender(<Grid items={[...items]} />)
    expect(count(container)).toBe(100)
  })

  it('library.grid.incremental: a new reset key reloads the first 50, also when returning to an old key', () => {
    const items = range(130)
    const { container, rerender } = render(<Grid items={items} resetKey="a" />)
    more()
    rerender(<Grid items={items} resetKey="b" />)
    expect(count(container)).toBe(50)
    rerender(<Grid items={items} resetKey="a" />)
    expect(count(container)).toBe(50)
  })

  it('library.grid.incremental: a remount restores the loaded pages only for the same reset key', () => {
    const items = range(130)
    const first = render(<Grid items={items} resetKey="a" memoryId="main" />)
    more()
    first.unmount()
    const again = render(<Grid items={items} resetKey="a" memoryId="main" />)
    expect(count(again.container)).toBe(100)
    again.unmount()
    const other = render(<Grid items={items} resetKey="b" memoryId="main" />)
    expect(count(other.container)).toBe(50)
  })

  it('library.grid.incremental: observes the sentinel with a 600px rootMargin', () => {
    render(<Grid items={range(60)} />)
    const sentinel = screen.getByTestId('sentinel')
    const entry = ioInstances.find((i) => i.els.has(sentinel))
    expect(entry?.options?.rootMargin).toBe('600px')
    expect(entry?.options?.root ?? null).toBeNull()
  })

  it('library.grid.incremental: a horizontal list observes against its scroll container', () => {
    render(<Grid items={range(60)} horizontal />)
    const sentinel = screen.getByTestId('sentinel')
    const entry = ioInstances.find((i) => i.els.has(sentinel))
    expect(entry?.options?.root).toBe(sentinel.parentElement)
    expect(entry?.options?.rootMargin).toBe('0px 600px')
  })
})
