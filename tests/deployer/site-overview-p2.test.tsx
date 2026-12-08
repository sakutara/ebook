import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, within, fireEvent } from '@testing-library/preact'
import type { AdminClient } from '../../deployer/src/admin-client'
import { SiteOverview } from '../../deployer/src/ui/SiteOverview'
import type { SiteDayRow, SiteStatsBody, SiteHourRow } from '../../deployer/src/types'
import { fakeWorker, makeStore, metadata, restoreOnline } from './ui-fakes'

afterEach(() => {
  cleanup()
  restoreOnline()
})

/** Class tokens of the element, e.g. ["grid", "lg:grid-cols-6"]. */
const tokens = (el: Element): string[] => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

const FROM = '2026-11-01'
const TO = '2026-11-30'

/** Day 2026-11-15: P1 counts plus the P2 inbox and search events the day table now shows. */
const DAYS: SiteDayRow[] = [
  { day: '2026-11-15', event: 'pv', dim: '', n: 12340 },
  { day: '2026-11-15', event: 'open', dim: '', n: 3210 },
  { day: '2026-11-15', event: 'dl.start', dim: '', n: 1050 },
  { day: '2026-11-15', event: 'dl.ok', dim: '', n: 998 },
  { day: '2026-11-15', event: 'dl.fail', dim: 'network', n: 52 },
  { day: '2026-11-15', event: 'open.fail', dim: 'offline', n: 7 },
  { day: '2026-11-15', event: 'search', dim: '', n: 41 },
  { day: '2026-11-15', event: 'search.zero', dim: '', n: 9 },
  { day: '2026-11-15', event: 'request', dim: '', n: 4 },
  { day: '2026-11-15', event: 'report', dim: '', n: 2 },
  { day: '2026-10-15', event: 'pv', dim: '', n: 11000 },
]

/** Hour rows: 20:00 has 5 460 views over the 30 days of November (182 per day); 09:00 has 1 500 (50). */
const HOURS: SiteHourRow[] = [
  { wd: 1, hour: '20', n: 3000 },
  { wd: 2, hour: '20', n: 2460 },
  { wd: 3, hour: '09', n: 1500 },
]

function body(over: Partial<SiteStatsBody> = {}): SiteStatsBody {
  return {
    from: FROM,
    to: TO,
    retainedFrom: '2026-09-01',
    firstDay: '2026-09-01',
    prev: { from: '2026-10-01', to: '2026-10-31' },
    days: DAYS,
    books: [],
    cohorts: [],
    hours: HOURS,
    terms: [],
    listens: [],
    ...over,
  }
}

/** Connected store (catalog: pham, sach) plus a Worker client whose `siteStats` returns `b`. */
async function setup(b: SiteStatsBody) {
  const worker = fakeWorker({ books: [metadata('pham', 'Phàm Nhân'), metadata('sach', 'Sách')] })
  const store = makeStore(worker)
  await store.connect()
  const client: AdminClient = { ...worker.client, siteStats: async () => b }
  return { store, client }
}

async function renderOverview(b: SiteStatsBody = body()) {
  const { store, client } = await setup(b)
  render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)
  await screen.findByTestId('overview-body')
}

describe('site overview P2 (Tổng quan: Ngày | Giờ)', () => {
  it('site-analytics.p2.by-hour: Giờ shows 24 hour bars, the peak readout and keeps Xem trang as the only measure', async () => {
    await renderOverview()

    const day = screen.getByRole('button', { name: 'Ngày' })
    const hour = screen.getByRole('button', { name: 'Giờ' })
    expect(day).toHaveAttribute('aria-pressed', 'true')
    expect(hour).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(hour)

    expect(screen.getByRole('button', { name: 'Giờ' })).toHaveAttribute('aria-pressed', 'true')
    const chart = screen.getByRole('group', { name: 'Lượt xem trung bình theo giờ' })
    expect(chart.querySelectorAll('rect[data-bar]')).toHaveLength(24)
    expect(within(chart).getByText('20: 182')).toBeInTheDocument()
    expect(within(chart).getByText('09: 50')).toBeInTheDocument()
    expect(screen.getByText('Trung bình mỗi ngày · cao nhất 20:00–21:00 (182 lượt)')).toBeInTheDocument()

    expect(screen.getByRole('button', { name: 'Xem trang' })).toHaveAttribute('aria-pressed', 'true')
    for (const label of ['Mở', 'Tải', 'Lỗi']) {
      const chip = screen.getByRole('button', { name: label })
      expect(chip).toBeDisabled()
      expect(chip).toHaveAttribute('title', 'Theo giờ chỉ có lượt xem trang')
      const describedBy = chip.getAttribute('aria-describedby')!
      expect(document.getElementById(describedBy)).toHaveTextContent('Theo giờ chỉ có lượt xem trang')
    }

    fireEvent.click(screen.getByRole('button', { name: 'Ngày' }))
    expect(screen.getByRole('button', { name: 'Mở' })).toBeEnabled()
    expect(screen.getByTestId('overview-chart')).toBeInTheDocument()
  })

  it('site-analytics.p2.by-hour.empty: no hour rows shows the start-date message instead of bars', async () => {
    await renderOverview(body({ hours: [] }))

    fireEvent.click(screen.getByRole('button', { name: 'Giờ' }))

    expect(screen.getByText('Chưa có số liệu theo giờ trước ngày 01/09/2026')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Lượt xem trung bình theo giờ' })).toBeNull()
  })

  it('site-analytics.p2.motion-switch: the Ngày chart fades out in --dur-fast and the Giờ chart fades in over --dur-base', async () => {
    await renderOverview()

    fireEvent.click(screen.getByRole('button', { name: 'Giờ' }))

    const dayWrap = screen.getByTestId('overview-chart')
    const hourWrap = screen.getByTestId('overview-chart-hour')
    expect(tokens(dayWrap)).toEqual(expect.arrayContaining(['opacity-0', 'duration-(--dur-fast)', 'ease-(--ease-in)', 'motion-reduce:transition-none']))
    expect(dayWrap).toHaveAttribute('aria-hidden', 'true')
    expect(dayWrap).toHaveAttribute('inert')
    expect(tokens(hourWrap)).toEqual(expect.arrayContaining(['opacity-100', 'duration-(--dur-base)', 'ease-(--ease-out)', 'motion-reduce:transition-none']))
    expect(hourWrap).not.toHaveAttribute('aria-hidden')
    expect(hourWrap).not.toHaveAttribute('inert')
  })

  it('site-analytics.p2.motion-switch.reduce: the day chart keeps the reduced-motion instant swap', async () => {
    await renderOverview()

    const dayWrap = screen.getByTestId('overview-chart')
    expect(tokens(dayWrap)).toEqual(expect.arrayContaining(['opacity-100', 'motion-reduce:transition-none']))
    expect(dayWrap).not.toHaveAttribute('inert')
  })

  it('site-analytics.p2.day-table: the day table gains Tìm, Không thấy, Yêu cầu and Báo lỗi after the P1 columns', async () => {
    await renderOverview()

    const table = screen.getByRole('table', { name: 'Số liệu theo ngày' })
    for (const name of ['Tìm', 'Không thấy', 'Yêu cầu', 'Báo lỗi']) {
      expect(within(table).getByRole('columnheader', { name })).toBeInTheDocument()
    }
    const cells = within(screen.getByTestId('day-row-2026-11-15')).getAllByRole('cell')
    expect(cells).toHaveLength(11)
    expect(cells[7]).toHaveTextContent('41')
    expect(cells[8]).toHaveTextContent('9')
    expect(cells[9]).toHaveTextContent('4')
    expect(cells[10]).toHaveTextContent('2')
  })

  it('site-analytics.p2.day-table.zero: days without search or inbox rows show 0 in the new columns', async () => {
    await renderOverview()

    const cells = within(screen.getByTestId('day-row-2026-11-14')).queryAllByRole('cell')
    expect(cells).toHaveLength(11)
    expect(cells[7]).toHaveTextContent('0')
    expect(cells[10]).toHaveTextContent('0')
  })
})
