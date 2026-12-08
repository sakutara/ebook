import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within, cleanup, act } from '@testing-library/preact'
import { AppDB, type Book } from '../../src/db/db'
import { normalize } from '../../src/domain/title'
import { catalogStatus } from '../../src/catalog/catalog-sync'
import { syncStatus } from '../../src/sync/sync-engine'
import { LibraryPage } from '../../src/ui/library/LibraryPage'
import { query, filter, genre, author, sort, listPages } from '../../src/ui/library/library-state'
import { toast } from '../../src/ui/toast-store'
import { setSiteStats, type SiteStats } from '../../src/stats/site-stats'
import { SEARCH_SETTLE_MS } from '../../src/ui/library/search-stats'
import type { BookSource } from '../../src/source/r2-source'
import { genreKey } from '../../src/domain/genre'

let db: AppDB
let stats: { [K in keyof SiteStats]: ReturnType<typeof vi.fn> }

beforeEach(() => {
  db = new AppDB(`site-search-wiring-${crypto.randomUUID()}`)
  query.value = ''
  filter.value = 'all'
  genre.value = ''
  author.value = ''
  sort.value = 'newest'
  listPages.clear()
  toast.value = null
  catalogStatus.value = { state: 'idle' }
  syncStatus.value = { ...syncStatus.value, online: true }
  location.hash = ''
  localStorage.clear()
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  stats = {
    pageView: vi.fn(),
    opened: vi.fn(),
    openFailed: vi.fn(),
    download: vi.fn(),
    appError: vi.fn(),
    touch: vi.fn(),
    bookViewed: vi.fn(),
    searched: vi.fn(),
  }
  setSiteStats(stats as unknown as SiteStats)
})

afterEach(async () => {
  vi.useRealTimers()
  setSiteStats(null)
  cleanup()
  vi.restoreAllMocks()
  db.close()
  await db.delete()
})

function book(id: string, title: string, genres: string[] = []): Book {
  return {
    id,
    name: `${title}.epub`,
    title,
    normTitle: normalize(title),
    author: '',
    normAuthor: '',
    genres,
    description: '',
    size: 10,
    modifiedTime: 100,
    md5: `md5-${id}`,
    inDrive: 1,
    lastSeenAt: 1,
    updatedAt: 1,
  }
}

function makeServices() {
  const source = {
    fetchBook: vi.fn(async () => new Blob(['epub'], { type: 'application/epub+zip' })),
    coverUrl: (b: { id: string; md5: string }) => `https://r2.test/books/${b.id}/cover.jpg?v=${b.md5}`,
  } as unknown as BookSource
  return {
    db,
    source,
    config: { baseUrl: 'https://r2.test' },
    catalogSync: { sync: vi.fn(async () => {}) } as any,
  }
}

const cover = (title: string) =>
  within(screen.getByRole('article', { name: title })).getByRole('button', { name: `Mở ${title}` })
const searchInput = () => screen.getByRole('searchbox', { name: 'Tìm truyện' })

/** Renders the page on real timers, then switches to fake timers before any search is typed. */
async function renderWithCatalog(books: Book[]) {
  await db.books.bulkPut(books)
  render(<LibraryPage services={makeServices() as any} />)
  await screen.findByRole('article', { name: books[0].title })
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
}

/** Types into the search field and lets the field publish its text (150 ms debounce). */
function type(text: string) {
  fireEvent.input(searchInput(), { target: { value: text } })
  act(() => {
    vi.advanceTimersByTime(150)
  })
}

function wait(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

describe('site-analytics.p2.view (tap-opened popup)', () => {
  it('site-analytics.p2.view: a tap-opened book popup calls bookViewed with its slug', async () => {
    await renderWithCatalog([book('truyen-a', 'Sách A')])
    expect(stats.bookViewed).not.toHaveBeenCalled()

    fireEvent.click(cover('Sách A'))
    expect(screen.getByRole('dialog', { name: 'Sách A' })).toBeInTheDocument()
    expect(stats.bookViewed).toHaveBeenCalledTimes(1)
    expect(stats.bookViewed).toHaveBeenCalledWith('truyen-a')
  })

  it('site-analytics.p2.view: re-rendering with the popup open does not count view again', async () => {
    await renderWithCatalog([book('truyen-a', 'Sách A')])
    fireEvent.click(cover('Sách A'))
    type('sách')
    wait(SEARCH_SETTLE_MS)
    expect(stats.bookViewed).toHaveBeenCalledTimes(1)
  })
})

describe('site-analytics.p2.search-settle (settled searches)', () => {
  it('site-analytics.p2.search-settle: a query counts after it is unchanged for 1500 ms', async () => {
    await renderWithCatalog([book('a', 'Tiên Nghịch')])
    type('tiên')
    wait(SEARCH_SETTLE_MS - 1)
    expect(stats.searched).not.toHaveBeenCalled()
    wait(1)
    expect(stats.searched).toHaveBeenCalledTimes(1)
    expect(stats.searched).toHaveBeenCalledWith('tiên', false)
  })

  it('site-analytics.p2.search-settle: typing on restarts the wait, so two settled queries count twice', async () => {
    await renderWithCatalog([book('a', 'Tiên Nghịch')])
    type('tiên')
    wait(1000)
    type('tiên nghịch')
    wait(1000)
    expect(stats.searched).not.toHaveBeenCalled()
    wait(500)
    expect(stats.searched).toHaveBeenCalledTimes(1)
    expect(stats.searched).toHaveBeenLastCalledWith('tiên nghịch', false)
    type('tiên')
    wait(SEARCH_SETTLE_MS)
    expect(stats.searched).toHaveBeenCalledTimes(2)
    expect(stats.searched).toHaveBeenLastCalledWith('tiên', false)
  })

  it('site-analytics.p2.search-settle: a result opened before the wait ends settles the query now', async () => {
    await renderWithCatalog([book('a', 'Sách A')])
    type('sách')
    fireEvent.click(cover('Sách A'))
    expect(stats.searched).toHaveBeenCalledTimes(1)
    expect(stats.searched).toHaveBeenCalledWith('sách', false)
  })

  it('site-analytics.p2.search-settle: leaving the search field settles the query now', async () => {
    await renderWithCatalog([book('a', 'Sách A')])
    type('sách')
    fireEvent.focusOut(searchInput())
    expect(stats.searched).toHaveBeenCalledTimes(1)
    expect(stats.searched).toHaveBeenCalledWith('sách', false)
  })

  it('site-analytics.p2.search-settle: whitespace-only text is never counted', async () => {
    await renderWithCatalog([book('a', 'Sách A')])
    type('   ')
    wait(SEARCH_SETTLE_MS * 2)
    expect(stats.searched).not.toHaveBeenCalled()
  })
})

describe('site-analytics.p2.search-settle (lifecycle and catalog guard)', () => {
  it('site-analytics.p2.search-settle: unmounting with a pending search counts nothing', async () => {
    await db.books.bulkPut([book('a', 'Sách A')])
    const view = render(<LibraryPage services={makeServices() as any} />)
    await screen.findByRole('article', { name: 'Sách A' })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    type('sách')
    view.unmount()
    wait(SEARCH_SETTLE_MS)
    expect(stats.searched).not.toHaveBeenCalled()
  })

  it('site-analytics.p2.search-settle: a query restored on mount is not counted', async () => {
    query.value = 'sách'
    await db.books.bulkPut([book('a', 'Sách A')])
    render(<LibraryPage services={makeServices() as any} />)
    await screen.findByRole('article', { name: 'Sách A' })
    // Real timers: the settle wait has to elapse for real after the page has mounted.
    await new Promise((r) => setTimeout(r, SEARCH_SETTLE_MS + 100))
    expect(stats.searched).not.toHaveBeenCalled()
  })

  it('site-analytics.p2.search-settle: nothing counts before the catalog has loaded, and a retyped query counts once it has', async () => {
    await db.books.bulkPut([book('a', 'Sách A')])
    render(<LibraryPage services={makeServices() as any} />)
    // Typed before the live book list has loaded.
    await act(async () => {
      query.value = 'sách'
    })
    expect(screen.queryByRole('article', { name: 'Sách A' })).toBeNull()
    fireEvent.focusOut(searchInput())
    expect(stats.searched).not.toHaveBeenCalled()

    await screen.findByRole('article', { name: 'Sách A' })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    type('')
    type('sách')
    wait(SEARCH_SETTLE_MS)
    expect(stats.searched).toHaveBeenCalledTimes(1)
    expect(stats.searched).toHaveBeenCalledWith('sách', false)
  })
})

describe('site-analytics.p2.search-dedupe (one count per query per page load)', () => {
  it('site-analytics.p2.search-dedupe: the same query settling twice counts once', async () => {
    await renderWithCatalog([book('a', 'Sách A')])
    type('sách')
    wait(SEARCH_SETTLE_MS)
    type('sách x')
    type('sách')
    wait(SEARCH_SETTLE_MS)
    expect(stats.searched).toHaveBeenCalledTimes(1)
    expect(stats.searched).toHaveBeenCalledWith('sách', false)
  })
})

describe('site-analytics.p2.search-zero (zero-result searches)', () => {
  it('site-analytics.p2.search-zero: a settled query matching no catalog book counts zero', async () => {
    await renderWithCatalog([book('a', 'Sách A')])
    type('xyz')
    wait(SEARCH_SETTLE_MS)
    expect(stats.searched).toHaveBeenCalledWith('xyz', true)
  })

  it('site-analytics.p2.search-zero: a book hidden only by a filter is not a zero result', async () => {
    await renderWithCatalog([book('a', 'Sách A')])
    // Nothing is saved, so the "saved" filter hides every card.
    filter.value = 'saved'
    await act(async () => {})
    expect(screen.queryByRole('article', { name: 'Sách A' })).toBeNull()
    type('sách a')
    wait(SEARCH_SETTLE_MS)
    expect(stats.searched).toHaveBeenCalledTimes(1)
    expect(stats.searched).toHaveBeenCalledWith('sách a', false)
  })

  it('site-analytics.p2.search-zero: a genre filter hiding a matching book is not a zero result', async () => {
    await renderWithCatalog([book('a', 'Sách A', ['Kiếm Hiệp']), book('b', 'Bạch Y', ['Tiên Hiệp'])])
    genre.value = genreKey('Tiên Hiệp')
    await act(async () => {})
    expect(screen.queryByRole('article', { name: 'Sách A' })).toBeNull()
    expect(screen.getByRole('article', { name: 'Bạch Y' })).toBeInTheDocument()
    // "Sách A" exists in the catalog but the genre filter hides it: a match, not a zero result.
    type('sách a')
    wait(SEARCH_SETTLE_MS)
    expect(stats.searched).toHaveBeenCalledTimes(1)
    expect(stats.searched).toHaveBeenCalledWith('sách a', false)
    // A title absent from the catalog still counts zero while the genre filter is on.
    type('xyz')
    wait(SEARCH_SETTLE_MS)
    expect(stats.searched).toHaveBeenCalledTimes(2)
    expect(stats.searched).toHaveBeenLastCalledWith('xyz', true)
  })

  it('site-analytics.p2.search-zero: an empty catalog counts no search at all', async () => {
    await db.books.bulkPut([])
    render(<LibraryPage services={makeServices() as any} />)
    await screen.findByRole('searchbox', { name: 'Tìm truyện' })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    type('xyz')
    wait(SEARCH_SETTLE_MS)
    expect(stats.searched).not.toHaveBeenCalled()
  })
})
