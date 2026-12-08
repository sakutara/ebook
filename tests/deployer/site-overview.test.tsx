import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, within, fireEvent, waitFor } from '@testing-library/preact'
import { AdminError, type AdminClient } from '../../deployer/src/admin-client'
import { SiteOverview } from '../../deployer/src/ui/SiteOverview'
import type { SiteDayRow, SiteBookRow, SiteStatsBody } from '../../deployer/src/types'
import { fakeWorker, makeStore, metadata, restoreOnline, setOnline } from './ui-fakes'
import type { SiteSummary } from '../../deployer/src/site-summary'
import type { OverviewState } from '../../deployer/src/ui/SiteOverview'

afterEach(() => {
  cleanup()
  restoreOnline()
})

/** Class tokens of the element, e.g. ["grid", "lg:grid-cols-6"]. */
const tokens = (el: Element): string[] => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

const FROM = '2026-11-01'
const TO = '2026-11-30'

/** Current period rows: 12 340 page views, 3 210 opens, 1 050 download starts, 998 ok, 52 failed, 7 open failures. */
const DAYS: SiteDayRow[] = [
  { day: '2026-11-15', event: 'pv', dim: '', n: 12340 },
  { day: '2026-11-15', event: 'open', dim: '', n: 3210 },
  { day: '2026-11-15', event: 'dl.start', dim: '', n: 1050 },
  { day: '2026-11-15', event: 'dl.ok', dim: '', n: 998 },
  { day: '2026-11-15', event: 'dl.fail', dim: 'offline', n: 10 },
  { day: '2026-11-15', event: 'dl.fail', dim: 'network', n: 21 },
  { day: '2026-11-15', event: 'dl.fail', dim: 'server', n: 12 },
  { day: '2026-11-15', event: 'dl.fail', dim: 'cancelled', n: 6 },
  { day: '2026-11-15', event: 'dl.fail', dim: 'quota', n: 3 },
  { day: '2026-11-15', event: 'open.fail', dim: 'offline', n: 7 },
  // Previous period (2026-10-01 .. 2026-10-31): 11 000 page views.
  { day: '2026-10-15', event: 'pv', dim: '', n: 11000 },
]

const BOOKS: SiteBookRow[] = [
  { book: 'pham', event: 'open', dim: '', n: 2000 },
  { book: 'pham', event: 'dl.start', dim: '', n: 800 },
  { book: 'pham', event: 'dl.fail', dim: 'network', n: 20 },
  { book: 'sach', event: 'open', dim: '', n: 1210 },
  { book: 'sach', event: 'dl.start', dim: '', n: 250 },
  { book: 'sach', event: 'dl.fail', dim: 'server', n: 3 },
  { book: 'la-bi-an', event: 'open', dim: '', n: 300 },
  { book: 'la-bi-an', event: 'open.fail', dim: 'offline', n: 4 },
]

function body(over: Partial<SiteStatsBody> = {}): SiteStatsBody {
  return {
    from: FROM,
    to: TO,
    retainedFrom: '2026-09-01',
    firstDay: '2026-09-01',
    prev: { from: '2026-10-01', to: '2026-10-31' },
    days: DAYS,
    books: BOOKS,
    cohorts: [],
    hours: [],
    terms: [],
    listens: [],
    ...over,
  }
}

/** Connected store (catalog: pham, sach) plus a Worker client whose `siteStats` is the given fake. */
async function setup(siteStats: AdminClient['siteStats']) {
  const worker = fakeWorker({ books: [metadata('pham', 'Phạm Nhân'), metadata('sach', 'Sách Mới')] })
  const store = makeStore(worker)
  await store.connect()
  const client: AdminClient = { ...worker.client, siteStats }
  return { store, client }
}

const ok = (b: SiteStatsBody = body()) => async () => b

describe('site overview (Tổng quan)', () => {
  it('site-analytics.dashboard.overview: six tiles, funnel, failure, top and day tables with vi-VN grouping', async () => {
    const { store, client } = await setup(ok())
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    const pv = await screen.findByTestId('tile-pv')
    expect(within(pv).getByText('12.340')).toBeInTheDocument()
    expect(within(screen.getByTestId('tile-open')).getByText('3.210')).toBeInTheDocument()
    expect(within(screen.getByTestId('tile-dl')).getByText('1.050')).toBeInTheDocument()
    expect(within(screen.getByTestId('tile-dl-ok')).getByText('998')).toBeInTheDocument()
    expect(within(screen.getByTestId('tile-dl-ok')).getByText('95 %')).toBeInTheDocument()
    expect(within(screen.getByTestId('tile-dl-fail')).getByText('52')).toBeInTheDocument()
    expect(within(screen.getByTestId('tile-open-fail')).getByText('7')).toBeInTheDocument()

    expect(screen.getByTestId('overview-chart')).toBeInTheDocument()
    expect(screen.getByTestId('funnel')).toHaveTextContent('Xem trang 12.340')
    expect(screen.getByTestId('funnel')).toHaveTextContent('Mở 3.210 (26 %)')
    expect(screen.getByTestId('funnel')).toHaveTextContent('OK 998 (95 %)')

    const dayTable = screen.getByRole('table', { name: 'Số liệu theo ngày' })
    const row = within(dayTable).getByText('15/11/2026').closest('tr')!
    expect(row).toHaveTextContent('12.340')
    expect(row).toHaveTextContent('1.050')
    expect(within(dayTable).getAllByRole('row')).toHaveLength(31)

    expect(screen.getByRole('table', { name: 'Lỗi theo lý do' })).toBeInTheDocument()
    expect(screen.getByRole('table', { name: '10 truyện lỗi nhiều nhất' })).toBeInTheDocument()
    expect(screen.getByRole('table', { name: '10 truyện mở nhiều nhất' })).toBeInTheDocument()
  })

  it('site-analytics.dashboard.compare: ▲ 12 % against the previous period', async () => {
    const { store, client } = await setup(ok())
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    const line = await screen.findByTestId('compare-line')
    expect(line).toHaveTextContent('▲ 12 %')
    expect(line).toHaveTextContent('lượt xem so với kỳ trước (01/10–31/10)')
  })

  it('site-analytics.dashboard.compare: the compare line reads — when the previous period is outside retention', async () => {
    const { store, client } = await setup(ok(body({ prev: null })))
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    const line = await screen.findByTestId('compare-line')
    expect(line).toHaveTextContent('—')
    expect(line).not.toHaveTextContent('▲')
    expect(line).not.toHaveTextContent('▼')
  })

  it('site-analytics.dashboard.failures: reasons grouped as Mất mạng 31, Máy chủ 12, Huỷ 6, Hết bộ nhớ 3 and failing books listed', async () => {
    const { store, client } = await setup(ok())
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    const reasons = await screen.findByRole('table', { name: 'Lỗi theo lý do' })
    const rowFor = (label: string) => within(reasons).getByText(label).closest('tr')!
    expect(rowFor('Mất mạng')).toHaveTextContent('31')
    expect(rowFor('Mất mạng')).toHaveTextContent('7')
    expect(rowFor('Máy chủ')).toHaveTextContent('12')
    expect(rowFor('Huỷ')).toHaveTextContent('6')
    expect(rowFor('Hết bộ nhớ')).toHaveTextContent('3')

    const failing = screen.getByRole('table', { name: '10 truyện lỗi nhiều nhất' })
    expect(within(failing).getByText('Phạm Nhân')).toBeInTheDocument()
    expect(within(failing).getByText('Sách Mới')).toBeInTheDocument()
  })

  it('site-analytics.dashboard.measure: pressing Tải charts downloads per day and the readout names the measure', async () => {
    const { store, client } = await setup(ok())
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    await screen.findByTestId('overview-chart')
    fireEvent.click(screen.getByRole('button', { name: 'Tải' }))
    expect(screen.getByRole('button', { name: 'Tải' })).toHaveAttribute('aria-pressed', 'true')

    const chart = screen.getByRole('group', { name: 'Biểu đồ Tải theo ngày' })
    for (let i = 0; i < 15; i++) fireEvent.keyDown(chart, { key: 'ArrowRight' })
    expect(screen.getByText(/Ngày 15\/11\/2026: 1\.050 · Tải/)).toBeInTheDocument()
  })

  it('site-analytics.dashboard.highlight: ArrowRight moves to the next day and marks its day-table row', async () => {
    const { store, client } = await setup(ok())
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    await screen.findByTestId('overview-chart')
    const chart = screen.getByRole('group', { name: 'Biểu đồ Xem trang theo ngày' })
    for (let i = 0; i < 15; i++) fireEvent.keyDown(chart, { key: 'ArrowRight' })
    const row15 = screen.getByTestId('day-row-2026-11-15')
    expect(row15).toHaveAttribute('data-highlighted', 'true')

    fireEvent.keyDown(chart, { key: 'ArrowRight' })
    expect(screen.getByTestId('day-row-2026-11-16')).toHaveAttribute('data-highlighted', 'true')
    expect(row15).toHaveAttribute('data-highlighted', 'false')
  })

  it('site-analytics.dashboard.empty: tiles show 0 and the start-date message replaces chart and tables', async () => {
    const { store, client } = await setup(ok(body({ days: [], books: [], prev: null, firstDay: '2026-12-10' })))
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    expect(await screen.findByText('Chưa có số liệu trong khoảng này. Số liệu bắt đầu từ ngày 10/12/2026.')).toBeInTheDocument()
    expect(within(screen.getByTestId('tile-pv')).getByText('0')).toBeInTheDocument()
    expect(screen.queryByTestId('overview-chart')).toBeNull()
    expect(screen.queryByRole('table', { name: 'Số liệu theo ngày' })).toBeNull()
  })

  it('site-analytics.dashboard.empty: with no first day the message says there is no data at all', async () => {
    const { store, client } = await setup(ok(body({ days: [], books: [], prev: null, firstDay: null })))
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    expect(await screen.findByText('Chưa có số liệu nào.')).toBeInTheDocument()
  })

  it('site-analytics.dashboard.error: a failed reload shows the banner with Thử lại and keeps the greyed last numbers', async () => {
    let calls = 0
    const { store, client } = await setup(async () => {
      calls++
      if (calls === 1) return body()
      if (calls === 2) throw new AdminError('network')
      return body()
    })
    const view = render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)
    await screen.findByTestId('tile-pv')

    view.rerender(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={1} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Không tải được thống kê — kiểm tra mạng hoặc mã quản trị.',
    )
    expect(screen.getByTestId('overview-body')).toHaveClass('opacity-60')
    expect(within(screen.getByTestId('tile-pv')).getByText('12.340')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(calls).toBe(3)
  })

  it('site-analytics.dashboard.error: a 503 shows the D1 message', async () => {
    const { store, client } = await setup(async () => {
      throw new AdminError('http', 503)
    })
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Thống kê chưa sẵn sàng (D1)')
  })

  it('site-analytics.dashboard.offline: the deployer offline shows Đang ngoại tuyến and makes no request', async () => {
    setOnline(false)
    let calls = 0
    const { store, client } = await setup(async () => {
      calls++
      return body()
    })
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Đang ngoại tuyến')
    expect(calls).toBe(0)
  })

  it('site-analytics.dashboard.offline: going offline while shown switches to the offline banner', async () => {
    const { store, client } = await setup(ok())
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)
    await screen.findByTestId('tile-pv')

    setOnline(false)
    fireEvent(window, new Event('offline'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Đang ngoại tuyến')
  })

  it('site-analytics.dashboard.unknown-slug: a top-books slug missing from the catalog is shown as khác (slug)', async () => {
    const { store, client } = await setup(ok())
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    const opened = await screen.findByRole('table', { name: '10 truyện mở nhiều nhất' })
    expect(within(opened).getByText('khác (la-bi-an)')).toBeInTheDocument()
    expect(within(opened).getByText('Phạm Nhân')).toBeInTheDocument()
  })

  it('site-analytics.dashboard.overview: onSummary reports the loaded summary and the load state to the shell', async () => {
    const { store, client } = await setup(ok())
    const calls: [SiteSummary | null, OverviewState][] = []
    render(
      <SiteOverview
        client={client}
        store={store}
        from={FROM}
        to={TO}
        reloadKey={0}
        onSummary={(summary, state) => calls.push([summary, state])}
      />,
    )

    await waitFor(() => expect(calls[calls.length - 1]![0]).not.toBeNull())
    const [summary, state] = calls[calls.length - 1]!
    expect(summary?.totals.pv).toBe(12340)
    expect(state).toEqual({ loading: false, error: null, empty: false })
    expect(calls.some(([s, st]) => s === null && st.loading)).toBe(true)
  })

  it('site-analytics.dashboard.overview: loading first time shows tiles as … and the panel is aria-busy', async () => {
    const { store, client } = await setup(() => new Promise<SiteStatsBody>(() => {}))
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    const root = await screen.findByTestId('overview')
    expect(root).toHaveAttribute('aria-busy', 'true')
    expect(within(screen.getByTestId('tile-pv')).getByText('…')).toBeInTheDocument()
  })

  it('site-analytics.dashboard.overview: not connected renders nothing and makes no request', () => {
    render(<SiteOverview client={null} store={makeStore(fakeWorker())} from={FROM} to={TO} reloadKey={0} />)

    expect(screen.queryByTestId('tile-pv')).toBeNull()
  })

  it('site-analytics.dashboard.layout.narrow: tiles are 2 columns, chips are 44 px high', async () => {
    const { store, client } = await setup(ok())
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    const tiles = await screen.findByTestId('tiles')
    expect(tokens(tiles)).toEqual(expect.arrayContaining(['grid-cols-2', 'lg:grid-cols-6']))
    for (const chip of screen.getAllByRole('button', { name: /Xem trang|Mở|Tải|Lỗi/ })) {
      expect(tokens(chip)).toContain('min-h-11')
    }
  })

  it('site-analytics.dashboard.layout.wide: failure tables and top and day tables sit side by side from lg', async () => {
    const { store, client } = await setup(ok())
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)

    const failures = await screen.findByTestId('failure-grid')
    expect(tokens(failures)).toEqual(expect.arrayContaining(['grid', 'lg:grid-cols-2']))
    const dayTable = screen.getByRole('table', { name: 'Số liệu theo ngày' })
    expect(tokens(dayTable.parentElement!)).toEqual(expect.arrayContaining(['overflow-x-auto']))
    expect(tokens(screen.getByTestId('top-grid'))).toEqual(expect.arrayContaining(['lg:grid-cols-2']))
  })
})
