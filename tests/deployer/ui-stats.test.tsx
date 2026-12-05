import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, within, fireEvent } from '@testing-library/preact'
import { App } from '../../deployer/src/app'
import { AdminError, type AdminClient } from '../../deployer/src/admin-client'
import { StatsTab } from '../../deployer/src/ui/StatsTab'
import type { ListenRow, ListenStats } from '../../deployer/src/types'
import { fakeWorker, makeStore, metadata, BASE } from './ui-fakes'

afterEach(() => cleanup())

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
async function connectedStore(listenStats: AdminClient['listenStats']) {
  const worker = fakeWorker()
  const store = makeStore(worker)
  await store.connect()
  const client: AdminClient = { ...worker.client, listenStats }
  return { store, client, createClient: () => client }
}

describe('listen-stats tab', () => {
  it('listen-stats.tab.render: tiles, engine split, both captioned tables and vi-VN grouping for the last 30 days', async () => {
    const listenStats = vi.fn(async () => body())
    const { store, createClient } = await connectedStore(listenStats)
    store.catalog.value = [metadata('pham', 'Phàm Nhân Tu Tiên')]
    render(<StatsTab store={store} createClient={createClient} />)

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

  it('listen-stats.tab.not-connected: shows the connect hint and makes no request', () => {
    const listenStats = vi.fn(async () => body())
    const worker = fakeWorker()
    const store = makeStore(worker)
    const createClient = () => ({ ...worker.client, listenStats })
    render(<StatsTab store={store} createClient={createClient} />)

    expect(screen.getByText('Kết nối Worker để xem thống kê')).toBeInTheDocument()
    expect(listenStats).not.toHaveBeenCalled()
  })

  it('listen-stats.tab.loading: tiles show "…", the submit button is disabled and the panel is aria-busy', async () => {
    let answer!: (b: ListenStats) => void
    const listenStats = vi.fn(() => new Promise<ListenStats>((r) => (answer = r)))
    const { store, createClient } = await connectedStore(listenStats)
    const { container } = render(<StatsTab store={store} createClient={createClient} />)

    expect(screen.getAllByText('…')).toHaveLength(4)
    expect(screen.getByRole('button', { name: 'Xem' })).toBeDisabled()
    expect(container.firstElementChild).toHaveAttribute('aria-busy', 'true')

    answer(body())
    await screen.findByText(/Engine: TinyVoca/)
    expect(container.firstElementChild).toHaveAttribute('aria-busy', 'false')
  })

  it('listen-stats.tab.empty: says there are no sessions, tiles are 0 and tables are hidden', async () => {
    const { store, createClient } = await connectedStore(async () => body([]))
    render(<StatsTab store={store} createClient={createClient} />)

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

    expect(await screen.findByRole('alert')).toHaveTextContent(text)
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('listen-stats.tab.layout.narrow: tiles are 2 by 2 below 640 px, controls are 44 px high, no wide-only classes', async () => {
    const { store, createClient } = await connectedStore(async () => body())
    const { container } = render(<StatsTab store={store} createClient={createClient} />)
    await screen.findByText(/Engine: TinyVoca/)

    const tiles = document.querySelector('dl')!
    expect(tokens(tiles)).toContain('grid-cols-2')
    expect(tokens(tiles)).not.toContain('grid-cols-4')
    const tables = container.querySelector('.lg\\:grid-cols-2')!
    expect(tokens(tables).some((t) => t.startsWith('lg:grid-cols-'))).toBe(true)
    expect(tokens(tables).some((t) => /^grid-cols-/.test(t))).toBe(false)
    expect(tokens(screen.getByRole('button', { name: 'Xem' }))).toContain('min-h-11')
    expect(tokens(screen.getByLabelText('Từ ngày'))).toContain('min-h-11')
  })

  it('listen-stats.tab.layout.wide: tiles are 4 in a row from 640 px and the tables sit side by side from 1024 px', async () => {
    const { store, createClient } = await connectedStore(async () => body())
    const { container } = render(<StatsTab store={store} createClient={createClient} />)
    await screen.findByText(/Engine: TinyVoca/)

    const tiles = document.querySelector('dl')!
    expect(tokens(tiles)).toContain('sm:grid-cols-4')
    const tables = container.querySelector('.lg\\:grid-cols-2')!
    expect(tokens(tables)).toContain('lg:grid-cols-2')
  })

  it('listen-stats.motion.m1: tab and preset buttons change colour only, like the existing tabs (transition-colors, no raw ms or easing)', async () => {
    const { store, createClient } = await connectedStore(async () => body())
    render(<StatsTab store={store} createClient={createClient} />)
    await screen.findByText(/Engine: TinyVoca/)

    for (const name of ['7 ngày', '30 ngày']) {
      const t = tokens(screen.getByRole('button', { name }))
      expect(t).toContain('transition-colors')
      expect(t.some((c) => c.startsWith('ease-') || c.startsWith('duration-') || /\[\d+m?s\]/.test(c))).toBe(false)
      expect(t.some((c) => c.startsWith('transition-all') || c.startsWith('duration-1'))).toBe(false)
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
