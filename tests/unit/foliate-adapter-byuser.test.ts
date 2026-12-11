import { describe, it, expect, vi } from 'vitest'
import { createFoliateAdapter } from '../../src/reader/foliate-adapter'

vi.mock('foliate-js/view.js', () => ({}))

// Fake foliate-view: the adapter only touches open(), renderer, book and the relocate events.
async function setup() {
  const container = document.createElement('div')
  document.body.append(container)
  const adapter = await createFoliateAdapter(container)
  const view = container.querySelector('foliate-view') as HTMLElement & { open: unknown; renderer: EventTarget }
  const renderer = document.createElement('div') as unknown as EventTarget
  view.open = async () => {}
  ;(view as unknown as { renderer: EventTarget }).renderer = renderer
  await adapter.open(new File([''], 'b.epub'))
  const seen: { byUser?: boolean; page?: number }[] = []
  adapter.onRelocate((info) => seen.push({ byUser: info.byUser, page: info.page }))
  const renderEvent = (detail: Record<string, unknown>) => {
    renderer.dispatchEvent(new CustomEvent('relocate', { detail }))
    view.dispatchEvent(new CustomEvent('relocate', { detail: { cfi: 'c' } }))
    return new Promise<void>((resolve) => queueMicrotask(() => queueMicrotask(resolve)))
  }
  return { renderEvent, seen }
}

describe('audiobook.follow.tap: adapter byUser after a relocate', () => {
  it('audiobook.follow.tap a snap on the same page does not set byUser', async () => {
    const { renderEvent, seen } = await setup()
    await renderEvent({ reason: 'page', index: 1, fraction: 0.2, size: 0.25 })
    await renderEvent({ reason: 'snap', index: 1, fraction: 0.2, size: 0.25 })
    expect(seen.at(-1)?.byUser).toBe(false)
  })

  it('audiobook.follow.tap a snap onto another page sets byUser', async () => {
    const { renderEvent, seen } = await setup()
    await renderEvent({ reason: 'page', index: 1, fraction: 0.2, size: 0.25 })
    await renderEvent({ reason: 'snap', index: 1, fraction: 0.45, size: 0.25 })
    expect(seen.at(-1)?.byUser).toBe(true)
  })
})

describe('audiobook.follow.page: adapter byUser follows the reader turn', () => {
  it('audiobook.follow.page a page turn sets byUser and keeps the page number', async () => {
    const { renderEvent, seen } = await setup()
    await renderEvent({ reason: 'navigation', index: 1, fraction: 0, size: 0.25 })
    await renderEvent({ reason: 'page', index: 1, fraction: 0.25, size: 0.25 })
    expect(seen.at(-1)).toEqual({ byUser: true, page: 2 })
  })

  it('audiobook.follow.page a navigation (voice) move does not set byUser', async () => {
    const { renderEvent, seen } = await setup()
    await renderEvent({ reason: 'page', index: 1, fraction: 0, size: 0.25 })
    await renderEvent({ reason: 'navigation', index: 1, fraction: 0.5, size: 0.25 })
    expect(seen.at(-1)?.byUser).toBe(false)
  })
})
