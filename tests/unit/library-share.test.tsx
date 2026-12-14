import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/preact'
import { AppDB, type Book } from '../../src/db/db'
import { normalize } from '../../src/domain/title'
import { navigate, parseHash } from '../../src/router'
import { author, clearFilters, filter, genre, listPages, query, sort, sourceLang } from '../../src/ui/library/library-state'
import { filterHash, parseFilterLink, filterShareText } from '../../src/ui/library/filter-link'
import { LibraryPage } from '../../src/ui/library/LibraryPage'
import { toast } from '../../src/ui/toast-store'

let db: AppDB

beforeEach(() => {
  db = new AppDB(`library-share-test-${crypto.randomUUID()}`)
  clearFilters()
  filter.value = 'all'
  sort.value = 'newest'
  listPages.clear()
  toast.value = null
  navigate('#/', { replace: true })
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  db.close()
  await db.delete()
})

function book(id: string, title: string, over: Partial<Book> = {}): Book {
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
    ...over,
  }
}

const books = [
  book('a', 'Tiên Nghịch', { author: 'Nhĩ Căn', normAuthor: normalize('Nhĩ Căn'), genres: ['Tiên hiệp'] }),
  book('b', 'Đấu Phá', { author: 'Thổ Đậu', normAuthor: normalize('Thổ Đậu'), genres: ['Huyền huyễn'] }),
]

function renderPage() {
  const services = { db, source: null, config: null, catalogSync: { sync: vi.fn(async () => {}) } }
  return render(<LibraryPage services={services as never} />)
}

const none = { q: '', genre: '', sourceLang: '', author: '', sort: 'newest' as const }

describe('library.share.link', () => {
  const read = (hash: string) => {
    const route = parseHash(hash)
    return route.name === 'filtered' ? parseFilterLink(route.link) : route.name
  }

  it('gives a single filter a friendly path', () => {
    const cases = [
      [{ ...none, author: 'ma ba dung' }, '#/tac-gia/ma-ba-dung'],
      [{ ...none, genre: 'kinh di' }, '#/the-loai/kinh-di'],
      [{ ...none, sourceLang: 'zh' }, '#/nguon/zh'],
      [{ ...none, q: 'tiên & nghịch-2?' }, `#/tim-kiem/${encodeURIComponent('tiên & nghịch-2?')}`],
      [{ ...none, genre: 'kinh di', sort: 'az' as const }, '#/the-loai/kinh-di?xep=az'],
    ] as const
    for (const [state, hash] of cases) {
      expect(filterHash(state)).toBe(hash)
      expect(read(hash)).toEqual(state)
    }
  })

  it('reads a path the browser has percent-encoded', () => {
    expect(read(`#/tac-gia/${encodeURIComponent('耳根')}`)).toEqual({ ...none, author: '耳根' })
    expect(read('#/tim-kiem/100%')).toEqual({ ...none, q: '100%' })
  })

  it('uses query parameters for two or more filters', () => {
    const state = { q: 'tiên & nghịch', genre: 'tien hiep', sourceLang: 'zh', author: 'nhi can', sort: 'az' as const }
    expect(filterHash({ ...none, author: 'nhi can', genre: 'tien hiep' })).toBe('#/loc?theloai=tien+hiep&tacgia=nhi+can')
    expect(read(filterHash(state))).toEqual(state)
  })

  it('falls back on an unknown sort', () => {
    expect(read('#/loc?xep=bogus&theloai=x')).toEqual({ ...none, genre: 'x' })
  })

  it('describes the list by its labels', () => {
    expect(filterShareText({ q: 'kiếm', author: 'Nhĩ Căn', genre: 'Tiên hiệp', sourceLang: '' })).toBe(
      'Danh sách truyện · Tác giả: Nhĩ Căn · Thể loại: Tiên hiệp · Từ khoá: «kiếm»',
    )
  })
})

describe('library.share.open', () => {
  it('applies the linked filters, replaces old ones and leaves the hash at the library', async () => {
    await db.books.bulkPut(books)
    query.value = 'đấu'
    filter.value = 'saved'
    navigate(filterHash({ ...none, author: normalize('Nhĩ Căn') }), { replace: true })
    renderPage()
    await screen.findByText('1 truyện phù hợp')
    expect(author.value).toBe(normalize('Nhĩ Căn'))
    expect(query.value).toBe('')
    expect(filter.value).toBe('all')
    expect(location.hash).toBe('#/')
  })
})

describe('library.share.button', () => {
  it('shares a link to the current filters', async () => {
    await db.books.bulkPut(books)
    const share = vi.fn(async (_data: ShareData) => {})
    vi.stubGlobal('navigator', { ...navigator, share })
    genre.value = 'tien hiep'
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Chia sẻ' }))
    await waitFor(() => expect(share).toHaveBeenCalled())
    const data = share.mock.calls[0]![0]
    expect(data.text).toBe('Danh sách truyện · Thể loại: Tiên hiệp')
    expect(new URL(data.url!).hash).toBe('#/the-loai/tien-hiep')
  })

  it('copies the link when the device has no share sheet', async () => {
    await db.books.bulkPut(books)
    const writeText = vi.fn(async (_text: string) => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    query.value = 'tien'
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Chia sẻ' }))
    await waitFor(() => expect(toast.value?.text).toBe('Đã chép liên kết danh sách'))
    expect(writeText.mock.calls[0]![0]).toContain('#/tim-kiem/tien')
  })

  it('is not offered without filters', async () => {
    await db.books.bulkPut(books)
    renderPage()
    await screen.findByText('Tất cả truyện (2)')
    expect(screen.queryByRole('button', { name: 'Chia sẻ' })).toBeNull()
  })
})
