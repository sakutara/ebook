import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, within, fireEvent } from '@testing-library/preact'
import { BooksTable, type BooksTableProps } from '../../deployer/src/ui/BooksTable'
import type { CombinedBookRow } from '../../deployer/src/site-summary'

afterEach(() => {
  cleanup()
})

/** Class tokens of the element, e.g. ["grid", "lg:grid-cols-3"]. */
const tokens = (el: Element): string[] => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

const row = (book: string, over: Partial<CombinedBookRow> = {}): CombinedBookRow => ({
  book,
  title: `Truyện ${book}`,
  views: 0,
  opens: 0,
  downloads: 0,
  listens: 0,
  failures: 0,
  ...over,
})

/** Three books: default order (opens desc, ties by slug asc) is b, a, c. */
const BOOKS: CombinedBookRow[] = [
  row('a', { views: 5, opens: 3, downloads: 1, listens: 2, failures: 0 }),
  row('b', { views: 9, opens: 7, downloads: 4, listens: 0, failures: 2 }),
  row('c', { views: 1, opens: 3, downloads: 0, listens: 8, failures: 6 }),
]

const PROPS: BooksTableProps = {
  books: BOOKS,
  empty: false,
  loading: false,
  error: null,
  online: true,
}

function renderTable(over: Partial<BooksTableProps> = {}) {
  return render(<BooksTable {...PROPS} {...over} />)
}

/** Header button for a column, by its visible label. */
const sortButton = (label: string) => screen.getByRole('button', { name: `Sắp xếp theo ${label}` })

/** The th that holds the header button for a column. */
const sortHeader = (label: string) => sortButton(label).closest('th') as HTMLElement

/** Book cells (first column) of the body rows, in display order. */
function titleCells(): string[] {
  const table = screen.getByRole('table')
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((tr) => tr.querySelectorAll('td')[0]?.textContent ?? '')
}

describe('BooksTable', () => {
  it('site-analytics.p2.books: a book with only listen sessions shows 0 views, opens, downloads and failures and its sessions under Nghe', () => {
    renderTable({ books: [row('x', { listens: 4 })] })
    const cells = within(screen.getByRole('table'))
      .getAllByRole('row')[1]
      .querySelectorAll('td')
    expect(Array.from(cells).map((td) => td.textContent)).toEqual(['Truyện x', '0', '0', '0', '4', '0'])
  })

  it('site-analytics.p2.books: the columns are Truyện, Xem, Mở, Tải, Nghe, Lỗi, with the header buttons for the sortable ones', () => {
    renderTable()
    const headers = within(screen.getByRole('table'))
      .getAllByRole('columnheader')
      .map((th) => th.textContent?.replace(/[▴▾]/g, '').trim())
    expect(headers).toEqual(['Truyện', 'Xem', 'Mở', 'Tải', 'Nghe', 'Lỗi'])
    for (const label of ['Xem', 'Mở', 'Tải', 'Nghe', 'Lỗi']) {
      expect(sortButton(label).tagName).toBe('BUTTON')
    }
  })

  it('site-analytics.p2.books: default sort is opens descending, ties by slug ascending, with aria-sort on Mở', () => {
    renderTable()
    expect(titleCells()).toEqual(['Truyện b', 'Truyện a', 'Truyện c'])
    expect(sortHeader('Mở').getAttribute('aria-sort')).toBe('descending')
    expect(sortHeader('Xem').hasAttribute('aria-sort')).toBe(false)
    expect(screen.getByText('Top truyện theo Mở')).toBeTruthy()
  })

  it('site-analytics.p2.books-sort: clicking Lỗi sorts by failures descending, then ascending, and aria-sort follows', () => {
    renderTable()
    fireEvent.click(sortButton('Lỗi'))
    expect(titleCells()).toEqual(['Truyện c', 'Truyện b', 'Truyện a'])
    expect(sortHeader('Lỗi').getAttribute('aria-sort')).toBe('descending')
    expect(sortHeader('Mở').hasAttribute('aria-sort')).toBe(false)
    expect(screen.getByText('Top truyện theo Lỗi')).toBeTruthy()

    fireEvent.click(sortButton('Lỗi'))
    expect(titleCells()).toEqual(['Truyện a', 'Truyện b', 'Truyện c'])
    expect(sortHeader('Lỗi').getAttribute('aria-sort')).toBe('ascending')
  })

  it('site-analytics.p2.books-sort: ties are broken by slug ascending in both directions', () => {
    renderTable()
    fireEvent.click(sortButton('Mở'))
    expect(sortHeader('Mở').getAttribute('aria-sort')).toBe('ascending')
    expect(titleCells()).toEqual(['Truyện a', 'Truyện c', 'Truyện b'])
    fireEvent.click(sortButton('Mở'))
    expect(titleCells()).toEqual(['Truyện b', 'Truyện a', 'Truyện c'])
  })

  it('site-analytics.p2.books-sort: a sort button is a native button, so Enter and Space trigger it from the keyboard', () => {
    renderTable()
    const btn = sortButton('Xem')
    expect(btn.tabIndex).toBeGreaterThanOrEqual(0)
    expect(btn.getAttribute('type')).toBe('button')
    // Enter and Space must reach the native button's default action (click), so nothing may cancel them.
    for (const key of ['Enter', ' ']) {
      const notCancelled = fireEvent.keyDown(btn, { key })
      expect(notCancelled).toBe(true)
    }
    fireEvent.click(btn)
    expect(sortHeader('Xem').getAttribute('aria-sort')).toBe('descending')
    expect(titleCells()[0]).toBe('Truyện b')
  })

  it('site-analytics.p2.books: unknown slug (title null) is shown as "khác (slug)"', () => {
    renderTable({ books: [row('zz', { title: null, opens: 9 }), row('a', { opens: 1 })] })
    expect(titleCells()).toEqual(['khác (zz)', 'Truyện a'])
  })

  it('site-analytics.p2.books: titles are text nodes, never HTML', () => {
    renderTable({ books: [row('h', { title: '<b>đậm</b>', opens: 1 })] })
    expect(screen.getByText('<b>đậm</b>')).toBeTruthy()
    expect(screen.getByRole('table').querySelector('b')).toBeNull()
  })

  it('site-analytics.p2.books: the first 20 rows show, then "Xem thêm" with the remaining count reveals the rest', () => {
    const many = Array.from({ length: 25 }, (_, i) => row(`s${String(i).padStart(2, '0')}`, { opens: 100 - i }))
    renderTable({ books: many })
    expect(titleCells()).toHaveLength(20)
    const more = screen.getByRole('button', { name: 'Xem thêm 5' })
    fireEvent.click(more)
    expect(titleCells()).toHaveLength(25)
    expect(screen.queryByRole('button', { name: /Xem thêm/ })).toBeNull()
  })

  it('site-analytics.p2.books: no "Xem thêm" when 20 or fewer books', () => {
    renderTable()
    expect(screen.queryByRole('button', { name: /Xem thêm/ })).toBeNull()
  })

  it('site-analytics.p2.motion-sort: rows are re-rendered in place with no transform or translate and no animated reorder', () => {
    renderTable()
    fireEvent.click(sortButton('Lỗi'))
    const body = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    for (const tr of body) {
      const all = [tr, ...Array.from(tr.querySelectorAll('td'))]
      for (const el of all) {
        const cls = tokens(el).join(' ')
        expect(cls).not.toMatch(/transform|translate|transition-all|transition-transform|layout/)
      }
    }
  })

  it('site-analytics.p2.motion-sort: only the active arrow changes colour, with a colour-only transition and a reduced-motion off switch', () => {
    renderTable()
    const arrow = sortButton('Mở').querySelector('[aria-hidden="true"]') as HTMLElement
    const cls = tokens(arrow)
    expect(cls).toContain('transition-colors')
    expect(cls).toContain('motion-reduce:transition-none')
    expect(cls.some((t) => t.startsWith('duration-(--dur-fast)'))).toBe(true)
    expect(cls.some((t) => t.startsWith('ease-(--ease-out)'))).toBe(true)
    expect(cls).toContain('text-accent')

    const inactive = sortButton('Xem').querySelector('[aria-hidden="true"]') as HTMLElement
    expect(tokens(inactive)).not.toContain('text-accent')
    expect(tokens(inactive)).toContain('transition-colors')
  })

  it('site-analytics.p2.books: header buttons are at least 44 px tall', () => {
    renderTable()
    expect(tokens(sortButton('Mở')).join(' ')).toMatch(/min-h-11/)
  })

  it('site-analytics.p2.books: the table is in a horizontal scroll container with a sticky first column', () => {
    renderTable()
    const table = screen.getByRole('table')
    expect(tokens(table.parentElement as HTMLElement)).toContain('overflow-x-auto')
    expect(tokens(table.querySelector('tbody tr td') as HTMLElement)).toContain('sticky')
  })

  it('site-analytics.p2.books: loading with no data shows the placeholder and no table', () => {
    renderTable({ books: null, loading: true, empty: false })
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getByTestId('books-table').getAttribute('aria-busy')).toBe('true')
  })

  it('site-analytics.p2.books: empty shows "Chưa có số liệu" and no table', () => {
    renderTable({ books: [], empty: true })
    expect(screen.getByText('Chưa có số liệu')).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it.each([
    ['loading', { loading: true }],
    ['error', { error: 'Lỗi mạng' }],
    ['offline', { online: false }],
  ])('site-analytics.p2.books: %s dims the loaded table (M7) and keeps the rows', (_name, over) => {
    renderTable(over)
    const body = screen.getByTestId('books-body')
    expect(tokens(body)).toContain('opacity-60')
    expect(tokens(body)).toContain('transition-opacity')
    expect(tokens(body)).toContain('motion-reduce:transition-none')
    expect(titleCells()).toHaveLength(3)
  })

  it('site-analytics.p2.books: a loaded, online table is not dimmed', () => {
    renderTable()
    expect(tokens(screen.getByTestId('books-body'))).toContain('opacity-100')
  })
})
