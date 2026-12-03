import type { JSX } from 'preact'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, act } from '@testing-library/preact'
import { useState } from 'preact/hooks'
import { goBack, navigate, route } from '../../src/router'
import { useBackClose } from '../../src/ui/useBackClose'
import { FilterPanel } from '../../src/ui/library/FilterPanel'
import { BookSheet } from '../../src/ui/library/BookSheet'
import type { CardModel } from '../../src/ui/library/library-model'
import type { Book } from '../../src/db/db'
import { ConfirmDialog } from '../../src/ui/settings/SettingsPage'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  history.replaceState(null, '', '#/')
})

describe('app-shell.back', () => {
  it('app-shell.back: after navigate, goBack steps back in history instead of pushing the library', () => {
    history.replaceState(null, '', '#/')
    navigate('#/read/a')
    expect(route.value).toEqual({ name: 'read', id: 'a' })
    const back = vi.spyOn(history, 'back').mockImplementation(() => {})
    const before = history.length
    goBack('#/')
    expect(back).toHaveBeenCalledTimes(1)
    expect(history.length).toBe(before)
  })

  it('app-shell.back: opened directly (no in-app entry), goBack replaces the entry with the library', () => {
    history.replaceState(null, '', '#/read/a')
    const back = vi.spyOn(history, 'back').mockImplementation(() => {})
    const before = history.length
    goBack('#/')
    expect(back).not.toHaveBeenCalled()
    expect(location.hash).toBe('#/')
    expect(route.value).toEqual({ name: 'library' })
    expect(history.length).toBe(before)
  })

  it('app-shell.back: navigating while an overlay is open replaces the overlay entry', () => {
    history.replaceState({ overlay: true }, '', '#/')
    const before = history.length
    navigate('#/read/b')
    expect(history.length).toBe(before)
    expect(history.state).toEqual({ inApp: true })
  })
})

function Sheet() {
  const [open, setOpen] = useState(true)
  useBackClose(open, () => setOpen(false))
  return open ? <div role="dialog">sheet</div> : null
}

describe('app-shell.back.overlay', () => {
  it('app-shell.back.overlay: an open overlay pushes an entry and the back button closes it', () => {
    history.replaceState(null, '', '#/')
    const before = history.length
    const { queryByRole } = render(<Sheet />)
    expect(history.length).toBe(before + 1)
    expect(history.state).toMatchObject({ overlay: true })
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(queryByRole('dialog')).toBeNull()
  })
})

/** Simulates the browser traversing to an entry with `state` (as Back does). */
function popTo(state: unknown): void {
  history.replaceState(state, '', '#/')
  act(() => {
    window.dispatchEvent(new PopStateEvent('popstate', { state }))
  })
}

// error-report.layers.back.regression: the existing overlays keep their Back and in-page close behaviour.
const book: Book = {
  id: 'a', name: 'a.epub', title: 'A', normTitle: 'a', author: 'X', normAuthor: 'x', genres: [],
  description: '', size: 1048576, modifiedTime: 0, md5: 'm', inDrive: 1, lastSeenAt: 0, updatedAt: 0,
}
const card: CardModel = { book, cached: false, stale: false, localOnly: false }
const filterOptions = [{ value: 'all', label: 'All', count: 1 }]

function Toggle(p: { children: (open: boolean, close: () => void) => preact.JSX.Element }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" data-testid="open" onClick={() => setOpen(true)} />
      <button type="button" data-testid="close" onClick={() => setOpen(false)} />
      <span data-testid="state">{open ? 'open' : 'closed'}</span>
      {p.children(open, () => setOpen(false))}
    </>
  )
}

const overlays: Array<{ name: string; mount: () => preact.JSX.Element }> = [
  {
    name: 'FilterPanel',
    mount: () => (
      <Toggle>
        {(open, close) => (
          <FilterPanel authors={filterOptions} authorValue="" genres={filterOptions} genreValue=""
            resultCount={1} open={open} onClose={close} />
        )}
      </Toggle>
    ),
  },
  {
    name: 'Settings confirm',
    mount: () => (
      <Toggle>
        {(open, close) => (
          <ConfirmDialog open={open} message="m" confirmLabel="ok" onConfirm={close} onCancel={close} />
        )}
      </Toggle>
    ),
  },
  {
    name: 'BookSheet',
    mount: () => (
      <Toggle>
        {(open, close) => open ? (
          <BookSheet card={card} online onRead={close} onDownload={close} onRemoveSaved={close}
            onShare={close} onClose={close} />
        ) : null}
      </Toggle>
    ),
  },
  {
    name: 'reader sheet',
    mount: () => <ReaderSheetHarness />,
  },
]

/** Same hook call as ReaderPage: one `sheet` state drives the overlay. */
function ReaderSheetHarness() {
  const [sheet, setSheet] = useState<'toc' | null>(null)
  useBackClose(sheet !== null, () => setSheet(null))
  return (
    <>
      <button type="button" data-testid="open" onClick={() => setSheet('toc')} />
      <button type="button" data-testid="close" onClick={() => setSheet(null)} />
      <span data-testid="state">{sheet === 'toc' ? 'open' : 'closed'}</span>
    </>
  )
}

describe('error-report.layers.back.regression', () => {
  for (const o of overlays) {
    it(`error-report.layers.back.regression: ${o.name} open then Back leaves no extra history entry`, () => {
      const push = vi.spyOn(history, 'pushState')
      const back = vi.spyOn(history, 'back').mockImplementation(() => {})
      const { getByTestId } = render(o.mount())
      act(() => getByTestId('open').click())
      expect(push).toHaveBeenCalledTimes(1)
      expect(getByTestId('state').textContent).toBe('open')
      popTo(null)
      expect(getByTestId('state').textContent).toBe('closed')
      expect(back).not.toHaveBeenCalled()
      expect(push).toHaveBeenCalledTimes(1)
    })

    it(`error-report.layers.back.regression: ${o.name} open then in-page close removes its entry once`, () => {
      const push = vi.spyOn(history, 'pushState')
      const back = vi.spyOn(history, 'back').mockImplementation(() => {})
      const { getByTestId } = render(o.mount())
      act(() => getByTestId('open').click())
      expect(push).toHaveBeenCalledTimes(1)
      act(() => getByTestId('close').click())
      expect(getByTestId('state').textContent).toBe('closed')
      expect(back).toHaveBeenCalledTimes(1)
      expect(push).toHaveBeenCalledTimes(1)
    })
  }
})
