import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within, cleanup, act } from '@testing-library/preact'
import { AppDB, type Book } from '../../src/db/db'
import { normalize } from '../../src/domain/title'
import { catalogStatus } from '../../src/catalog/catalog-sync'
import { syncStatus } from '../../src/sync/sync-engine'
import { LibraryPage } from '../../src/ui/library/LibraryPage'
import { query, filter, genre, author, sort, listPages } from '../../src/ui/library/library-state'
import { toast } from '../../src/ui/toast-store'
import { navigate } from '../../src/router'
import { setSiteStats, type SiteStats } from '../../src/stats/site-stats'
import type { BookSource } from '../../src/source/r2-source'

let db: AppDB
let stats: { [K in keyof SiteStats]: ReturnType<typeof vi.fn> }

beforeEach(() => {
  db = new AppDB(`site-pv-overlays-${crypto.randomUUID()}`)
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
    bookViewed: vi.fn(),
    searched: vi.fn(),
    opened: vi.fn(),
    openFailed: vi.fn(),
    download: vi.fn(),
    appError: vi.fn(),
    touch: vi.fn(),
  }
  setSiteStats(stats as unknown as SiteStats)
})

afterEach(async () => {
  setSiteStats(null)
  cleanup()
  vi.restoreAllMocks()
  db.close()
  await db.delete()
})

function book(id: string, title: string): Book {
  return {
    id,
    name: `${title}.epub`,
    title,
    normTitle: normalize(title),
    author: '',
    normAuthor: '',
    genres: [],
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

describe('site-analytics.pv.flow (overlays)', () => {
  it('site-analytics.pv.flow: a tap-opened book popup counts one pv book', async () => {
    await db.books.bulkPut([book('a', 'Sách A')])
    render(<LibraryPage services={makeServices() as any} />)
    await screen.findByRole('article', { name: 'Sách A' })
    expect(stats.pageView).not.toHaveBeenCalled()

    fireEvent.click(cover('Sách A'))
    expect(screen.getByRole('dialog', { name: 'Sách A' })).toBeInTheDocument()
    expect(stats.pageView).toHaveBeenCalledTimes(1)
    expect(stats.pageView).toHaveBeenCalledWith('book')
  })

  it('site-analytics.pv.flow: re-rendering while the popup stays open counts nothing more', async () => {
    await db.books.bulkPut([book('a', 'Sách A')])
    render(<LibraryPage services={makeServices() as any} />)
    await screen.findByRole('article', { name: 'Sách A' })
    fireEvent.click(cover('Sách A'))

    await act(async () => {
      query.value = 'sách'
    })
    await act(async () => {
      query.value = 'sách a'
    })
    expect(screen.getByRole('dialog', { name: 'Sách A' })).toBeInTheDocument()
    expect(stats.pageView).toHaveBeenCalledTimes(1)
  })

  it('site-analytics.pv.flow: closing the popup counts nothing', async () => {
    await db.books.bulkPut([book('a', 'Sách A')])
    render(<LibraryPage services={makeServices() as any} />)
    await screen.findByRole('article', { name: 'Sách A' })
    fireEvent.click(cover('Sách A'))
    expect(stats.pageView).toHaveBeenCalledTimes(1)

    fireEvent.click(within(screen.getByRole('dialog', { name: 'Sách A' })).getByRole('button', { name: 'Đóng' }))
    await act(async () => {
      await new Promise((r) => setTimeout(r, 250))
    })
    expect(screen.queryByRole('dialog', { name: 'Sách A' })).toBeNull()
    expect(stats.pageView).toHaveBeenCalledTimes(1)
  })

  it('site-analytics.pv.flow: opening the popup again after closing counts a second pv book', async () => {
    await db.books.bulkPut([book('a', 'Sách A')])
    render(<LibraryPage services={makeServices() as any} />)
    await screen.findByRole('article', { name: 'Sách A' })
    fireEvent.click(cover('Sách A'))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Sách A' })).getByRole('button', { name: 'Đóng' }))
    await act(async () => {
      await new Promise((r) => setTimeout(r, 250))
    })
    fireEvent.click(cover('Sách A'))
    expect(stats.pageView).toHaveBeenCalledTimes(2)
    expect(stats.pageView.mock.calls.every((c) => c[0] === 'book')).toBe(true)
  })

  it('site-analytics.pv.shared-link: a popup opened by the book route is not counted again by the sheet', async () => {
    await db.books.bulkPut([book('a', 'Sách A')])
    navigate('#/truyen/a')
    render(<LibraryPage services={makeServices() as any} />)
    await screen.findByRole('dialog', { name: 'Sách A' })
    expect(stats.pageView).not.toHaveBeenCalled()
  })
})
