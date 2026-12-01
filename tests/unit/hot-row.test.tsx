import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, within, fireEvent, cleanup } from '@testing-library/preact'
import type { Book } from '../../src/db/db'
import { normalize } from '../../src/domain/title'
import { HotRow } from '../../src/ui/library/HotRow'
import type { CardModel } from '../../src/ui/library/library-model'

afterEach(() => {
  cleanup()
})

function book(title: string, over: Partial<Book> = {}): Book {
  return {
    id: `id-${title}`,
    name: `${title}.epub`,
    title,
    normTitle: normalize(title),
    author: '',
    normAuthor: '',
    genres: [],
    description: '',
    size: 2_000_000,
    modifiedTime: 100,
    md5: `md5-${title}`,
    inDrive: 1,
    lastSeenAt: 1,
    updatedAt: 1,
    ...over,
  }
}

function model(title: string, reads: number | undefined): CardModel {
  return { book: book(title), cached: false, stale: false, localOnly: false, reads }
}

describe('HotRow', () => {
  it('library.hot.layout.narrow: section is labelled by the heading, items are snap items w-28 sm:w-32', () => {
    const cards = [model('Alpha', 1234), model('Beta', 56)]
    const { container } = render(<HotRow cards={cards} onOpen={vi.fn()} />)

    const section = container.querySelector('section')
    expect(section).not.toBeNull()
    expect(section!.getAttribute('aria-labelledby')).toBe('hot-heading')
    const heading = screen.getByRole('heading', { level: 2, name: '10 truyện hot nhất' })
    expect(heading.id).toBe('hot-heading')

    const list = within(section!).getByRole('list')
    expect(list.className).toContain('snap-x')
    expect(list.className).toContain('overflow-x-auto')
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    for (const li of items) {
      expect(li.className).toContain('w-28')
      expect(li.className).toContain('shrink-0')
      expect(li.className).toContain('snap-start')
      expect(li.className).toContain('sm:w-32')
    }
  })

  it('library.hot.layout.wide: heading has no count and the row scrolls sideways', () => {
    const cards = [model('Alpha', 1234)]
    const { container } = render(<HotRow cards={cards} onOpen={vi.fn()} />)

    expect(screen.queryByText(/\(\d+\)/)).toBeNull()
    const list = container.querySelector('ul')!
    expect(list.className).toContain('overflow-x-auto')
    expect(list.className).toContain('snap-x')
  })

  it('library.hot.loading: shows the heading and a 4-item aria-hidden skeleton', () => {
    const { container } = render(<HotRow cards={[]} onOpen={vi.fn()} loading />)

    screen.getByRole('heading', { level: 2, name: '10 truyện hot nhất' })
    const skeletons = container.querySelectorAll('ul > li')
    expect(skeletons).toHaveLength(4)
    skeletons.forEach((li) => {
      expect(li.className).toContain('w-28')
      expect(li.className).toContain('sm:w-32')
      expect(li.getAttribute('aria-hidden')).toBe('true')
      const block = li.firstElementChild as HTMLElement
      expect(block.className).toContain('aspect-[2/3]')
      expect(block.className).toContain('animate-pulse')
      expect(block.className).toContain('rounded-md')
      expect(block.className).toContain('bg-surface-2')
      expect(block.className).toContain('motion-reduce:animate-none')
      expect(block.getAttribute('aria-hidden')).toBe('true')
    })
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('library.hot.loading: renders nothing for an empty, not-loading list', () => {
    const { container } = render(<HotRow cards={[]} onOpen={vi.fn()} />)
    expect(container.innerHTML).toBe('')
  })

  it('library.hot.top10: shows at most 10 items in the given order', () => {
    const cards = Array.from({ length: 12 }, (_, i) => model(`Book ${i}`, 100 - i))
    const { container } = render(<HotRow cards={cards} onOpen={vi.fn()} />)
    const items = container.querySelectorAll('li')
    expect(items).toHaveLength(10)
    expect(screen.getByRole('button', { name: /^Hạng 1: Book 0,/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Hạng 10: Book 9,/ })).toBeTruthy()
  })

  it('library.hot.position: item carries data-book-id and an accessible name with rank and reads', () => {
    const cards = [model('Alpha', 1234), model('Beta', 56)]
    const { container } = render(<HotRow cards={cards} onOpen={vi.fn()} />)

    const first = screen.getByRole('button', { name: 'Hạng 1: Alpha, 1.234 lượt đọc' })
    expect(first.getAttribute('data-book-id')).toBe('id-Alpha')
    const second = screen.getByRole('button', { name: 'Hạng 2: Beta, 56 lượt đọc' })
    expect(second.getAttribute('data-book-id')).toBe('id-Beta')
    expect(container.querySelectorAll('[data-book-id]')).toHaveLength(2)
  })

  it('library.hot.position: rank pill and count text are aria-hidden inside the labelled button', () => {
    const cards = [model('Alpha', 1234)]
    render(<HotRow cards={cards} onOpen={vi.fn()} />)

    const btn = screen.getByRole('button', { name: 'Hạng 1: Alpha, 1.234 lượt đọc' })
    const pill = within(btn).getByText('1')
    expect(pill.closest('[aria-hidden="true"]')).not.toBeNull()
    const count = within(btn).getByText('1.234 lượt đọc')
    expect(count.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(count.className).toContain('tabular-nums')
    expect(count.className).toContain('text-ink-muted')
  })

  it('library.hot.filter: clicking an item calls onOpen with that card', () => {
    const onOpen = vi.fn()
    const cards = [model('Alpha', 1234), model('Beta', 56)]
    render(<HotRow cards={cards} onOpen={onOpen} />)

    fireEvent.click(screen.getByRole('button', { name: 'Hạng 2: Beta, 56 lượt đọc' }))
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onOpen.mock.calls[0][0].book.title).toBe('Beta')
  })

  it('library.motion.M1: no transition or animation classes on the row or items', () => {
    const cards = [model('Alpha', 1234)]
    const { container } = render(<HotRow cards={cards} onOpen={vi.fn()} />)
    const classes = Array.from(container.querySelectorAll('*')).map((el) => el.getAttribute('class') ?? '')
    for (const c of classes) {
      expect(c).not.toMatch(/(^|\s)transition/)
      expect(c).not.toMatch(/(^|\s)animate-/)
    }
    expect(container.querySelector('ul')!.className).toContain('snap-x')
  })

  it('library.motion.M1: an empty list after filtering to count > 0 renders nothing', () => {
    const { container } = render(<HotRow cards={[model('Alpha', 0), model('Beta', undefined)]} onOpen={vi.fn()} />)
    expect(container.innerHTML).toBe('')
  })
})
