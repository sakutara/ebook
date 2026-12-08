import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/preact'
import { TimePanel, type TimePanelProps } from '../../deployer/src/ui/TimePanel'
import type { SiteSummary } from '../../deployer/src/site-summary'
import type { SiteHourRow } from '../../deployer/src/types'

afterEach(() => {
  cleanup()
})

/** Class tokens of the element, e.g. ["grid", "lg:grid-cols-4"]. */
const tokens = (el: Element): string[] => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

type Weekday = SiteSummary['time']['byWeekday']

/** Monday first, as `summarizeSite` returns it. T2 = 410 is the two-Mondays example of the spec. */
const WEEKDAY: Weekday = [
  { wd: 1, label: 'T2', avg: 410 },
  { wd: 2, label: 'T3', avg: 380 },
  { wd: 3, label: 'T4', avg: 395 },
  { wd: 4, label: 'T5', avg: 420 },
  { wd: 5, label: 'T6', avg: 470 },
  { wd: 6, label: 'T7', avg: 520 },
  { wd: 0, label: 'CN', avg: 540 },
]

/** Raw `body.hours` rows: Σ pv.hour by weekday (0 = Sunday). Only a few cells are present; the rest are 0. */
const HOURS: SiteHourRow[] = [
  { wd: 1, hour: '09', n: 100 },
  { wd: 1, hour: '21', n: 50 },
  { wd: 0, hour: '20', n: 200 },
]

const PROPS: TimePanelProps = {
  weekday: WEEKDAY,
  hours: HOURS,
  empty: false,
  loading: false,
  error: null,
  online: true,
}

function renderPanel(over: Partial<TimePanelProps> = {}) {
  return render(<TimePanel {...PROPS} {...over} />)
}

describe('TimePanel', () => {
  it('site-analytics.p2.by-weekday: the T2 bar shows the average 410 with seven labelled bars', () => {
    const { container } = renderPanel()
    const chart = screen.getByRole('group', { name: 'Lượt xem trung bình theo thứ' })
    const bars = chart.querySelectorAll('[data-bar]')
    expect(bars.length).toBe(7)
    const list = within(chart).getAllByRole('listitem')
    expect(list.map((li) => li.textContent)).toEqual([
      'T2: 410',
      'T3: 380',
      'T4: 395',
      'T5: 420',
      'T6: 470',
      'T7: 520',
      'CN: 540',
    ])
    expect(container.textContent).toContain('T2')
  })

  it('site-analytics.p2.by-hour: the hour × weekday grid has 7 weekday rows and 24 hour columns in Monday-first order', () => {
    renderPanel()
    const grid = screen.getByRole('table', { name: 'Lượt xem theo giờ và thứ' })
    const rows = within(grid).getAllByRole('row')
    // one header row + 7 weekday rows
    expect(rows.length).toBe(8)
    const rowLabels = rows.slice(1).map((r) => r.querySelector('th')?.textContent)
    expect(rowLabels).toEqual(['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'])
    const headers = within(rows[0]).getAllByRole('columnheader')
    // first header is the empty corner, then 00…23
    expect(headers.length).toBe(25)
    expect(headers[1].textContent).toBe('00')
    expect(headers[24].textContent).toBe('23')
  })

  it('site-analytics.p2.by-hour: each cell carries its raw count in sr-only text and title, and the max cell takes the top shade', () => {
    renderPanel()
    const grid = screen.getByRole('table', { name: 'Lượt xem theo giờ và thứ' })
    const rows = within(grid).getAllByRole('row')
    // T2 row (index 1), hour 09 = column 10
    const t2_09 = within(rows[1]).getAllByRole('cell')[9]
    expect(t2_09.getAttribute('title')).toBe('T2 09 h: 100')
    expect(t2_09.querySelector('.sr-only')?.textContent).toBe('100')
    // CN row (index 7), hour 20 = column 21; the max cell (200) takes the top step
    const cnCells = within(rows[7]).getAllByRole('cell')
    expect(cnCells[20].getAttribute('title')).toBe('CN 20 h: 200')
    expect(tokens(cnCells[20])).toContain('bg-accent/70')
    // a 0 cell takes the lowest step
    expect(tokens(cnCells[0])).toContain('bg-accent/10')
  })

  it('site-analytics.p2.by-hour: the grid scroll wrapper is keyboard reachable and the grid is sticky on the weekday column', () => {
    renderPanel()
    const grid = screen.getByRole('table', { name: 'Lượt xem theo giờ và thứ' })
    const scroller = grid.parentElement as HTMLElement
    expect(tokens(scroller)).toContain('overflow-x-auto')
    expect(scroller.getAttribute('tabindex')).toBe('0')
    const rowHeader = within(grid).getAllByRole('rowheader')[0]
    expect(tokens(rowHeader)).toContain('sticky')
  })

  it('site-analytics.p2.by-weekday: empty range shows "Chưa có số liệu" and no chart or grid', () => {
    renderPanel({ empty: true, weekday: WEEKDAY.map((w) => ({ ...w, avg: 0 })), hours: [] })
    expect(screen.getByText('Chưa có số liệu')).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByRole('group', { name: 'Lượt xem trung bình theo thứ' })).toBeNull()
  })

  it('site-analytics.p2.by-weekday: first load shows the placeholder and no chart, section is busy', () => {
    const { container } = renderPanel({ weekday: null, hours: null, loading: true })
    const section = container.querySelector('[data-testid="time-panel"]') as HTMLElement
    expect(section.getAttribute('aria-busy')).toBe('true')
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByRole('group', { name: 'Lượt xem trung bình theo thứ' })).toBeNull()
    expect(container.querySelector('[aria-hidden="true"].bg-line\\/40')).not.toBeNull()
  })

  it('site-analytics.p2.by-weekday: offline dims the kept data instead of blanking it', () => {
    renderPanel({ online: false })
    const body = screen.getByTestId('time-body')
    expect(tokens(body)).toContain('opacity-60')
    expect(screen.getByRole('table', { name: 'Lượt xem theo giờ và thứ' })).toBeTruthy()
  })

  it('site-analytics.p2.by-weekday: an error dims the kept data and does not render its own banner', () => {
    renderPanel({ error: 'Không tải được thống kê — kiểm tra mạng hoặc mã quản trị.' })
    const body = screen.getByTestId('time-body')
    expect(tokens(body)).toContain('opacity-60')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('site-analytics.p2.by-weekday.layout.narrow: one column with weekday bars above the grid', () => {
    renderPanel()
    const split = screen.getByTestId('time-split')
    expect(tokens(split)).toContain('grid')
    expect(tokens(split).some((t) => t.startsWith('lg:grid-cols-'))).toBe(true)
    expect(tokens(split)).not.toContain('grid-cols-2')
  })

  it('site-analytics.p2.by-weekday.layout.wide: weekday bars left and the grid right from lg', () => {
    renderPanel()
    const split = screen.getByTestId('time-split')
    expect(tokens(split)).toContain('lg:grid-cols-[1fr_2fr]')
  })

  it('site-analytics.p2.by-weekday.motion: new data dims the body with the fast opacity token, reduced motion turns it off', () => {
    renderPanel()
    const body = screen.getByTestId('time-body')
    expect(tokens(body)).toContain('transition-opacity')
    expect(tokens(body)).toContain('duration-(--dur-fast)')
    expect(tokens(body)).toContain('ease-(--ease-out)')
    expect(tokens(body)).toContain('motion-reduce:transition-none')
  })

  it('site-analytics.p2.by-hour.motion: heat cells change colour only, with the fast token and a reduced-motion path', () => {
    renderPanel()
    const grid = screen.getByRole('table', { name: 'Lượt xem theo giờ và thứ' })
    const cell = within(grid).getAllByRole('cell')[0]
    expect(tokens(cell)).toContain('transition-colors')
    expect(tokens(cell)).toContain('duration-(--dur-fast)')
    expect(tokens(cell)).toContain('motion-reduce:transition-none')
    expect(tokens(cell).some((t) => t.startsWith('translate-') || t.startsWith('scale-'))).toBe(false)
  })

  it('site-analytics.p2.by-weekday.motion: the first load does not dim-animate the body', () => {
    renderPanel({ weekday: null, hours: null, loading: true })
    expect(screen.queryByTestId('time-body')).toBeNull()
  })

  it('site-analytics.p2.by-weekday: a reload with data on screen dims the kept body', () => {
    renderPanel({ loading: true })
    expect(tokens(screen.getByTestId('time-body'))).toContain('opacity-60')
  })
})
