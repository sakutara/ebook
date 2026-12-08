import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, within, fireEvent, waitFor } from '@testing-library/preact'
import { AdminError, type AdminClient } from '../../deployer/src/admin-client'
import { SiteOverview } from '../../deployer/src/ui/SiteOverview'
import type { SiteDayRow, SiteStatsBody } from '../../deployer/src/types'
import { downloadCsv } from '../../deployer/src/csv'
import { fakeWorker, makeStore, metadata, restoreOnline, setOnline } from './ui-fakes'

vi.mock('../../deployer/src/csv', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../deployer/src/csv')>()
  return { ...actual, downloadCsv: vi.fn() }
})

afterEach(() => {
  cleanup()
  restoreOnline()
})

beforeEach(() => {
  vi.mocked(downloadCsv).mockClear()
})

/** Class tokens of the element, e.g. ["grid", "lg:grid-cols-6"]. */
const tokens = (el: Element): string[] => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

const FROM = '2026-11-01'
const TO = '2026-11-30'

const DAYS: SiteDayRow[] = [
  { day: '2026-11-15', event: 'pv', dim: '', n: 12340 },
  { day: '2026-11-15', event: 'open', dim: '', n: 3210 },
  { day: '2026-11-15', event: 'dl.start', dim: '', n: 1050 },
  { day: '2026-11-15', event: 'dl.ok', dim: '', n: 998 },
  { day: '2026-11-15', event: 'dl.fail', dim: 'network', n: 21 },
  { day: '2026-11-15', event: 'open.fail', dim: 'offline', n: 7 },
  { day: '2026-11-15', event: 'request', dim: '', n: 18 },
  { day: '2026-11-15', event: 'report', dim: '', n: 5 },
  { day: '2026-11-15', event: 'pv.hour', dim: '', n: 0 },
]

function body(over: Partial<SiteStatsBody> = {}): SiteStatsBody {
  return {
    from: FROM,
    to: TO,
    retainedFrom: '2026-09-01',
    firstDay: '2026-09-01',
    prev: null,
    days: DAYS,
    books: [
      { book: 'pham', event: 'open', dim: '', n: 2000 },
      { book: 'pham', event: 'dl.ok', dim: '', n: 800 },
      { book: 'sach', event: 'open', dim: '', n: 1210 },
    ],
    cohorts: [],
    hours: [
      { wd: 1, hour: '20', n: 410 },
      { wd: 0, hour: '21', n: 540 },
    ],
    terms: [],
    listens: [],
    ...over,
  }
}

/** Connected store (catalog: pham, sach) plus a Worker client whose `siteStats` is the given fake. */
async function setup(siteStats: AdminClient['siteStats'], titles = ['Phạm Nhân', 'Sách Mới']) {
  const worker = fakeWorker({ books: [metadata('pham', titles[0]!), metadata('sach', titles[1]!)] })
  const store = makeStore(worker)
  await store.connect()
  const client: AdminClient = { ...worker.client, siteStats }
  return { store, client }
}

const ok = (b: SiteStatsBody = body()) => async () => b

/** Click the named CSV button and return the captured download (name, text). */
function lastDownload(): [string, string] {
  const calls = vi.mocked(downloadCsv).mock.calls
  expect(calls.length).toBeGreaterThan(0)
  return calls[calls.length - 1] as [string, string]
}

describe('site overview mounts the P2 panels from one fetch', () => {
  it('site-analytics.p2.by-weekday: Thời điểm mounts from the same fetch with the hour grid and the weekday bars', async () => {
    let calls = 0
    const { store, client } = await setup(async () => {
      calls++
      return body()
    })
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    const time = await screen.findByTestId('time-panel')
    expect(within(time).getByRole('heading', { name: 'Thời điểm' })).toBeInTheDocument()
    expect(within(time).getByRole('table', { name: 'Lượt xem theo giờ và thứ' })).toBeInTheDocument()
    expect(within(time).getByRole('group', { name: 'Lượt xem trung bình theo thứ' })).toBeInTheDocument()
    expect(calls).toBe(1)
  })

  it('site-analytics.p2.by-weekday: the heat grid renders the raw body.hours cells (T2 20 h = 410, CN 21 h = 540)', async () => {
    const { store, client } = await setup(ok(body()))
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    const grid = within(await screen.findByTestId('time-grid'))
    expect(grid.getByTitle('T2 20 h: 410')).toBeInTheDocument()
    expect(grid.getByTitle('CN 21 h: 540')).toBeInTheDocument()
    expect(grid.getByTitle('T2 21 h: 0')).toBeInTheDocument()
  })

  it('site-analytics.p2.device: Thiết bị & mạng reads 38 % installed and 6 % offline from the same fetch', async () => {
    let calls = 0
    const { store, client } = await setup(async () => {
      calls++
      return body({
        days: [
          { day: '2026-11-15', event: 'pv', dim: '', n: 1000 },
          { day: '2026-11-15', event: 'pv.offline', dim: '', n: 60 },
          { day: '2026-11-15', event: 'user.mode', dim: 'standalone', n: 38 },
          { day: '2026-11-15', event: 'user.mode', dim: 'browser', n: 62 },
        ],
      })
    })
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    const device = await screen.findByTestId('device-panel')
    expect(within(device).getByRole('heading', { name: 'Thiết bị & mạng' })).toBeInTheDocument()
    expect(within(screen.getByTestId('tile-standalone')).getByText('38 %')).toBeInTheDocument()
    expect(within(screen.getByTestId('tile-offline')).getByText('6 %')).toBeInTheDocument()
    expect(calls).toBe(1)
  })

  it('site-analytics.p2.terms: Tìm kiếm lists only the terms with two or more hits and renders them as text', async () => {
    const { store, client } = await setup(
      ok(body({ terms: [{ term: 'tiên nghịch', n: 41 }, { term: 'abc', n: 1 }, { term: '<b>x</b>', n: 3 }] })),
    )
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    const search = await screen.findByTestId('search-panel')
    expect(within(search).getByRole('heading', { name: 'Tìm kiếm' })).toBeInTheDocument()
    expect(within(search).getByText('tiên nghịch')).toBeInTheDocument()
    expect(within(search).queryByText('abc')).toBeNull()
    expect(within(search).getByText('<b>x</b>')).toBeInTheDocument()
    expect(search.querySelector('b')).toBeNull()
  })

  it('site-analytics.p2.books: the combined Top truyện table lists a book that has only listen sessions', async () => {
    const { store, client } = await setup(ok(body({ listens: [{ book: 'nghe-rieng', sessions: 7 }] })))
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    const books = await screen.findByTestId('books-table')
    const table = within(books).getByRole('table', { name: 'Top truyện theo Mở' })
    const row = within(table).getByText('khác (nghe-rieng)').closest('tr')!
    expect(row).toHaveTextContent('7')
    expect(within(table).getByText('Phạm Nhân')).toBeInTheDocument()
  })

  it('site-analytics.p2.books: the books CSV button downloads thong-ke-truyen with the range in its name', async () => {
    let calls = 0
    const { store, client } = await setup(async () => {
      calls++
      return body()
    })
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    fireEvent.click(await screen.findByTestId('csv-books'))
    const [name, text] = lastDownload()
    expect(name).toBe('thong-ke-truyen_2026-11-01_2026-11-30.csv')
    expect(text.startsWith('﻿Truyện,Slug,Xem,Mở,Tải,Nghe,Lỗi\r\n')).toBe(true)
    expect(text).toContain('Phạm Nhân,pham,0,2000,800,0,0\r\n')
    expect(calls).toBe(1)
  })

  it('site-analytics.p2.csv-day: the day CSV button downloads the 30-day file with the BOM, header and request and report columns, without a second fetch', async () => {
    let calls = 0
    const { store, client } = await setup(async () => {
      calls++
      return body()
    })
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    const button = await screen.findByTestId('csv-day')
    expect(button).toHaveTextContent('Tải CSV')
    expect(tokens(button)).toEqual(expect.arrayContaining(['min-h-11', 'transition-colors', 'duration-(--dur-fast)', 'ease-(--ease-out)', 'motion-reduce:transition-none']))
    fireEvent.click(button)

    const [name, text] = lastDownload()
    expect(name).toBe('thong-ke-ngay_2026-11-01_2026-11-30.csv')
    expect(text.startsWith('﻿Ngày,Xem trang,Mở,Tải,Tải OK,Tải lỗi,Xem lỗi,Lỗi app,')).toBe(true)
    expect(text.split('\r\n').filter((l) => l.length > 0)).toHaveLength(31)
    expect(text.split('\r\n')[0]).toContain('Yêu cầu,Báo lỗi')
    expect(text).toContain('2026-11-15,12340,3210,1050,998,21,7,')
    expect(calls).toBe(1)
  })

  it('site-analytics.p2.csv-escape: a title with a comma, a quote or a leading = is quoted, doubled and prefixed', async () => {
    const { store, client } = await setup(ok(), ['=Phạm, "Nhân"', 'Sách Mới'])
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    fireEvent.click(await screen.findByTestId('csv-books'))
    const [, text] = lastDownload()
    expect(text).toContain('"\'=Phạm, ""Nhân"""')
  })

  it('site-analytics.p2.request: the inbox line under the funnel reads Yêu cầu truyện 18 · Báo lỗi 5', async () => {
    const { store, client } = await setup(ok())
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    expect(await screen.findByTestId('inbox-line')).toHaveTextContent('Yêu cầu truyện 18 · Báo lỗi 5')
  })

  it('site-analytics.p2.device: panels keep the one-fetch order of ui.md: Thời điểm, funnel, Thiết bị, Tìm kiếm, failures, Top truyện, day table', async () => {
    const { store, client } = await setup(ok())
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    const order = [
      'overview-chart',
      'time-panel',
      'funnel',
      'device-panel',
      'search-panel',
      'failure-grid',
      'books-table',
      'csv-books',
      'csv-day',
    ]
    const nodes = await Promise.all(order.map((id) => screen.findByTestId(id)))
    for (let i = 1; i < nodes.length; i++) {
      expect(nodes[i - 1]!.compareDocumentPosition(nodes[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  it('site-analytics.p2.device: a failed reload dims the new panels like the rest of the overview', async () => {
    let calls = 0
    const { store, client } = await setup(async () => {
      calls++
      if (calls === 1) return body()
      throw new AdminError('network')
    })
    const view = render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)
    await screen.findByTestId('device-body')

    view.rerender(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={1} />)
    await screen.findByRole('alert')
    await waitFor(() => expect(screen.getByTestId('device-body')).toHaveClass('opacity-60'))
    expect(screen.getByTestId('books-body')).toHaveClass('opacity-60')
    expect(screen.getByTestId('time-body')).toHaveClass('opacity-60')
  })

  it('site-analytics.p2.csv-day: the CSV buttons are disabled while a reload is in flight', async () => {
    let calls = 0
    const { store, client } = await setup(async () => {
      calls++
      if (calls === 1) return body()
      return new Promise<SiteStatsBody>(() => {})
    })
    const view = render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)
    await screen.findByTestId('csv-day')

    view.rerender(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={1} />)
    await waitFor(() => expect(screen.getByTestId('overview')).toHaveAttribute('aria-busy', 'true'))
    expect(screen.getByTestId('csv-day')).toBeDisabled()
    expect(screen.getByTestId('csv-books')).toBeDisabled()
  })

  it('site-analytics.p2.csv-day: offline with a loaded range keeps the CSV button usable without a request', async () => {
    const { store, client } = await setup(ok())
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)
    await screen.findByTestId('csv-day')

    setOnline(false)
    fireEvent(window, new Event('offline'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Đang ngoại tuyến')
    fireEvent.click(screen.getByTestId('csv-day'))
    expect(lastDownload()[0]).toBe('thong-ke-ngay_2026-11-01_2026-11-30.csv')
  })
})
