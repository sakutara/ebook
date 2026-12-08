import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, within, fireEvent } from '@testing-library/preact'
import { App } from '../../deployer/src/app'
import { AdminError, type AdminClient } from '../../deployer/src/admin-client'
import { StatsTab } from '../../deployer/src/ui/StatsTab'
import type { ListenRow, ListenStats, SiteStatsBody } from '../../deployer/src/types'
import { isoWeek } from '../../src/stats/site-model'
import { fakeWorker, makeStore, metadata, BASE, restoreOnline, setOnline } from './ui-fakes'

afterEach(() => {
  cleanup()
  restoreOnline()
})

/** Class tokens of the element, e.g. ["grid", "lg:grid-cols-2"]. */
const tokens = (el: Element): string[] => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

const TODAY = (() => {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
})()

function daysBefore(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10)
}

const ROWS: ListenRow[] = [
  { day: TODAY, book: 'pham', engine: 'tinyvoca', music: 1, jingle: 0, sessions: 1200, minutes: 9000 },
  { day: TODAY, book: 'sach', engine: 'system', music: 0, jingle: 1, sessions: 34, minutes: 300 },
]

function body(rows: ListenRow[] = ROWS, from = daysBefore(TODAY, 29), to = TODAY): ListenStats {
  return { from, to, rows }
}

/** Connected store plus a Worker client whose `listenStats` is the given fake. */
async function connectedStore(
  listenStats: AdminClient['listenStats'],
  siteStats: AdminClient['siteStats'] = async () => siteBody([]),
) {
  const worker = fakeWorker()
  const store = makeStore(worker)
  await store.connect()
  const client: AdminClient = { ...worker.client, listenStats, siteStats }
  return { store, client, createClient: () => client }
}

/** `/admin/site-stats` body for the last 30 days: 420 active users today, 1 630 this ISO week, 4 900 this month. */
function siteBody(days: SiteStatsBody['days'] = [{ day: TODAY, event: 'user.active', dim: '', n: 420 }]): SiteStatsBody {
  return {
    from: daysBefore(TODAY, 29),
    to: TODAY,
    retainedFrom: daysBefore(TODAY, 60),
    firstDay: daysBefore(TODAY, 29),
    prev: null,
    days: [
      ...days,
      { day: TODAY, event: 'user.month', dim: '', n: 4900 },
    ],
    books: [],
    cohorts: [{ day: TODAY, cohort: isoWeek(TODAY), n: 1630 }],
    hours: [],
    terms: [],
    listens: [],
  }
}

/** Opens the Nghe section of the Thống kê shell. */
const openListen = () => fireEvent.click(screen.getByRole('tab', { name: 'Nghe' }))

describe('listen-stats tab', () => {
  it('listen-stats.tab.render: tiles, engine split, both captioned tables and vi-VN grouping for the last 30 days', async () => {
    const listenStats = vi.fn(async () => body())
    const { store, createClient } = await connectedStore(listenStats)
    store.catalog.value = [metadata('pham', 'Phàm Nhân Tu Tiên')]
    render(<StatsTab store={store} createClient={createClient} />)

    openListen()
    await screen.findByText(/Engine: TinyVoca/)
    expect(listenStats).toHaveBeenCalledWith(daysBefore(TODAY, 29), TODAY)
    const tiles = document.querySelector('dl')!
    expect(within(tiles).getByText('1.234')).toBeInTheDocument()
    expect(within(tiles).getByText('9.300')).toBeInTheDocument()
    expect(within(tiles).getByText('97 %')).toBeInTheDocument()
    expect(within(tiles).getByText('3 %')).toBeInTheDocument()
    expect(screen.getByText('Engine: TinyVoca 97 % · Hệ thống 3 %')).toBeInTheDocument()

    const perDay = screen.getByRole('table', { name: 'Phiên nghe theo ngày' })
    expect(within(perDay).getByText('1.234')).toBeInTheDocument()
    const top = screen.getByRole('table', { name: '10 truyện nghe nhiều nhất' })
    expect(within(top).getByText('1. Phàm Nhân Tu Tiên')).toBeInTheDocument()
    expect(within(top).getByText('2. sach')).toBeInTheDocument()
  })

  it('listen-stats.tab.render: opens on Tổng quan with the overview and users slots and makes no listen request', async () => {
    const listenStats = vi.fn(async () => body())
    const { store, createClient } = await connectedStore(listenStats)
    render(<StatsTab store={store} createClient={createClient} />)

    expect(screen.getByRole('tab', { name: 'Tổng quan' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Nghe' })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByTestId('overview-slot')).toBeInTheDocument()
    expect(screen.getByTestId('users-slot')).toBeInTheDocument()
    expect(screen.getByRole('tablist', { name: 'Phần thống kê' })).toBeInTheDocument()
    expect(listenStats).not.toHaveBeenCalled()
  })

  it('listen-stats.tab.render: the section switch moves between tabs with the arrow keys and loads Nghe', async () => {
    const listenStats = vi.fn(async () => body())
    const { store, createClient } = await connectedStore(listenStats)
    render(<StatsTab store={store} createClient={createClient} />)

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Tổng quan' }), { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Nghe' })).toHaveAttribute('aria-selected', 'true')
    await screen.findByText(/Engine: TinyVoca/)
    expect(listenStats).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Nghe' }), { key: 'ArrowLeft' })
    expect(screen.getByRole('tab', { name: 'Tổng quan' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByTestId('overview-slot')).toBeInTheDocument()
  })

  it('listen-stats.tab.shared-range: 7 ngày picked in Tổng quan is the range the Nghe section loads', async () => {
    const listenStats = vi.fn(async () => body([], daysBefore(TODAY, 6), TODAY))
    const { store, createClient } = await connectedStore(listenStats)
    render(<StatsTab store={store} createClient={createClient} />)

    fireEvent.click(screen.getByRole('button', { name: '7 ngày' }))
    expect(listenStats).not.toHaveBeenCalled()
    openListen()
    await screen.findByText('Chưa có phiên nghe nào trong khoảng này')
    expect(listenStats).toHaveBeenCalledTimes(1)
    expect(listenStats).toHaveBeenCalledWith(daysBefore(TODAY, 6), TODAY)
  })

  it('listen-stats.tab.not-connected: shows the connect hint and makes no request', () => {
    const listenStats = vi.fn(async () => body())
    const worker = fakeWorker()
    const store = makeStore(worker)
    const createClient = () => ({ ...worker.client, listenStats })
    render(<StatsTab store={store} createClient={createClient} />)

    expect(screen.getByText('Kết nối Worker để xem thống kê')).toBeInTheDocument()
    openListen()
    expect(screen.getByText('Kết nối Worker để xem thống kê')).toBeInTheDocument()
    expect(listenStats).not.toHaveBeenCalled()
  })

  it('listen-stats.tab.loading: tiles show "…", the submit button is disabled and the panel is aria-busy', async () => {
    let answer!: (b: ListenStats) => void
    const listenStats = vi.fn(() => new Promise<ListenStats>((r) => (answer = r)))
    const { store, createClient } = await connectedStore(listenStats)
    const { container } = render(<StatsTab store={store} createClient={createClient} />)

    openListen()
    expect(screen.getAllByText('…')).toHaveLength(4)
    fireEvent.click(screen.getByRole('button', { name: 'Tuỳ chọn' }))
    expect(screen.getByRole('button', { name: 'Xem' })).toBeDisabled()
    expect(container.querySelector('[aria-busy]')).toHaveAttribute('aria-busy', 'true')

    answer(body())
    await screen.findByText(/Engine: TinyVoca/)
    expect(container.querySelector('[aria-busy]')).toHaveAttribute('aria-busy', 'false')
    expect(screen.getByRole('button', { name: 'Xem' })).not.toBeDisabled()
  })

  it('listen-stats.tab.empty: says there are no sessions, tiles are 0 and tables are hidden', async () => {
    const { store, createClient } = await connectedStore(async () => body([]))
    render(<StatsTab store={store} createClient={createClient} />)

    openListen()
    expect(await screen.findByText('Chưa có phiên nghe nào trong khoảng này')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getAllByText('0')).not.toHaveLength(0)
  })

  it.each([
    ['auth', new AdminError('auth', 401), 'Sai mã quản trị'],
    ['503', new AdminError('http', 503), 'Thống kê chưa sẵn sàng (D1)'],
    ['400', new AdminError('http', 400), 'Khoảng ngày không hợp lệ (tối đa 366 ngày)'],
    ['network', new AdminError('network'), 'Không kết nối được Worker'],
  ])('listen-stats.tab.error: %s shows its message', async (_name, err, text) => {
    const { store, createClient } = await connectedStore(async () => {
      throw err
    })
    render(<StatsTab store={store} createClient={createClient} />)

    openListen()
    expect(await screen.findByRole('alert')).toHaveTextContent(text)
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('listen-stats.tab.error.invalid-range: a range over 366 days or from after to shows the message and sends no request', async () => {
    const listenStats = vi.fn(async () => body())
    const { store, createClient } = await connectedStore(listenStats)
    render(<StatsTab store={store} createClient={createClient} />)

    fireEvent.click(screen.getByRole('button', { name: 'Tuỳ chọn' }))
    fireEvent.input(screen.getByLabelText('Từ ngày'), { target: { value: daysBefore(TODAY, 400) } })
    fireEvent.input(screen.getByLabelText('Đến ngày'), { target: { value: TODAY } })
    fireEvent.click(screen.getByRole('button', { name: 'Xem' }))
    expect(screen.getByText('Khoảng ngày không hợp lệ (tối đa 366 ngày)')).toBeInTheDocument()

    fireEvent.input(screen.getByLabelText('Từ ngày'), { target: { value: TODAY } })
    fireEvent.input(screen.getByLabelText('Đến ngày'), { target: { value: daysBefore(TODAY, 1) } })
    fireEvent.click(screen.getByRole('button', { name: 'Xem' }))
    expect(screen.getByText('Khoảng ngày không hợp lệ (tối đa 366 ngày)')).toBeInTheDocument()
    expect(listenStats).not.toHaveBeenCalled()
  })

  it('listen-stats.tab.layout.narrow: tiles are 2 by 2 below 640 px, controls are 44 px high, no wide-only classes', async () => {
    const { store, createClient } = await connectedStore(async () => body())
    const { container } = render(<StatsTab store={store} createClient={createClient} />)
    openListen()
    await screen.findByText(/Engine: TinyVoca/)
    fireEvent.click(screen.getByRole('button', { name: 'Tuỳ chọn' }))

    const tiles = document.querySelector('dl')!
    expect(tokens(tiles)).toContain('grid-cols-2')
    expect(tokens(tiles)).not.toContain('grid-cols-4')
    const tables = container.querySelector('.lg\\:grid-cols-2')!
    expect(tokens(tables).some((t) => t.startsWith('lg:grid-cols-'))).toBe(true)
    expect(tokens(tables).some((t) => /^grid-cols-/.test(t))).toBe(false)
    expect(tokens(screen.getByRole('button', { name: 'Xem' }))).toContain('min-h-11')
    expect(tokens(screen.getByLabelText('Từ ngày'))).toContain('min-h-11')
    for (const tab of screen.getAllByRole('tab')) expect(tokens(tab)).toContain('min-h-11')
  })

  it('listen-stats.tab.layout.wide: tiles are 4 in a row from 640 px and the tables sit side by side from 1024 px', async () => {
    const { store, createClient } = await connectedStore(async () => body())
    const { container } = render(<StatsTab store={store} createClient={createClient} />)
    openListen()
    await screen.findByText(/Engine: TinyVoca/)

    const tiles = document.querySelector('dl')!
    expect(tokens(tiles)).toContain('sm:grid-cols-4')
    const tables = container.querySelector('.lg\\:grid-cols-2')!
    expect(tokens(tables)).toContain('lg:grid-cols-2')
  })

  it('listen-stats.motion.m1: tab and preset buttons change colour only (transition-colors, --dur-fast, --ease-out, no raw ms)', async () => {
    const { store, createClient } = await connectedStore(async () => body())
    render(<StatsTab store={store} createClient={createClient} />)
    openListen()
    await screen.findByText(/Engine: TinyVoca/)

    for (const el of [...screen.getAllByRole('tab'), ...['7 ngày', '30 ngày', '90 ngày'].map((n) => screen.getByRole('button', { name: n }))]) {
      const t = tokens(el)
      expect(t).toContain('transition-colors')
      expect(t).toContain('duration-(--dur-fast)')
      expect(t).toContain('ease-(--ease-out)')
      expect(t.some((c) => /\[\d+m?s\]/.test(c) || c.startsWith('transition-all') || c === 'duration-100' || c === 'duration-150')).toBe(false)
    }
  })

  it('listen-stats.tab.render: the Thống kê tab opens the stats panel from the deployer page', async () => {
    const worker = fakeWorker()
    const store = makeStore(worker)
    render(<App store={store} />)

    fireEvent.click(screen.getByRole('tab', { name: 'Thống kê' }))
    expect(screen.getByRole('tabpanel', { name: 'Thống kê' })).toBeInTheDocument()
    expect(screen.getByText('Kết nối Worker để xem thống kê')).toBeInTheDocument()
  })
})

describe('overview and users in the shell', () => {
  it('site-analytics.dashboard.overview: opening Tổng quan sends exactly one site-stats request and the Người dùng tiles render from it', async () => {
    const siteStats = vi.fn(async () => siteBody())
    const { store, createClient } = await connectedStore(async () => body(), siteStats)
    render(<StatsTab store={store} createClient={createClient} />)

    expect(await within(screen.getByTestId('tile-dau')).findByText('420')).toBeInTheDocument()
    expect(siteStats).toHaveBeenCalledTimes(1)
    expect(siteStats).toHaveBeenCalledWith(daysBefore(TODAY, 29), TODAY)
    expect(within(screen.getByTestId('tile-dau')).getByText('420')).toBeInTheDocument()
    expect(within(screen.getByTestId('tile-wau')).getByText('1.630')).toBeInTheDocument()
    expect(within(screen.getByTestId('tile-mau')).getByText('4.900')).toBeInTheDocument()
  })

  it('site-analytics.users.tiles: the Người dùng panel sits under the overview tiles and before the traffic chart', async () => {
    const { store, createClient } = await connectedStore(async () => body(), async () => siteBody())
    render(<StatsTab store={store} createClient={createClient} />)

    const tiles = await screen.findByTestId('tiles')
    const users = screen.getByTestId('users-panel')
    const chart = screen.getByTestId('overview-chart')
    expect(tiles.compareDocumentPosition(users) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(users.compareDocumentPosition(chart) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('site-analytics.dashboard.offline: offline at mount disables the range chips, Tuỳ chọn and the section switch and sends no request', async () => {
    setOnline(false)
    const siteStats = vi.fn(async () => siteBody())
    const { store, createClient } = await connectedStore(async () => body(), siteStats)
    render(<StatsTab store={store} createClient={createClient} />)

    expect(screen.getByRole('button', { name: '7 ngày' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '30 ngày' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Tuỳ chọn' })).toBeDisabled()
    expect(screen.getByRole('tab', { name: 'Tổng quan' })).toBeDisabled()
    expect(screen.getByRole('tab', { name: 'Nghe' })).toBeDisabled()
    expect(await screen.findByRole('alert')).toHaveTextContent('Đang ngoại tuyến')
    expect(siteStats).not.toHaveBeenCalled()
  })

  it('site-analytics.dashboard.offline: going offline with the custom range open disables its inputs and Xem', async () => {
    const { store, createClient } = await connectedStore(async () => body(), async () => siteBody())
    render(<StatsTab store={store} createClient={createClient} />)
    await screen.findByTestId('tiles')

    fireEvent.click(screen.getByRole('button', { name: 'Tuỳ chọn' }))
    expect(screen.getByLabelText('Từ ngày')).not.toBeDisabled()

    setOnline(false)
    fireEvent(window, new Event('offline'))
    expect(screen.getByLabelText('Từ ngày')).toBeDisabled()
    expect(screen.getByLabelText('Đến ngày')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Xem' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '7 ngày' })).toBeDisabled()
    expect(screen.getByRole('tab', { name: 'Nghe' })).toBeDisabled()
  })
})
