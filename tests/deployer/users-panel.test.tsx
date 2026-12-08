import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/preact'
import { UsersPanel, type UsersPanelProps } from '../../deployer/src/ui/UsersPanel'
import type { SiteSummary } from '../../deployer/src/site-summary'

afterEach(() => {
  cleanup()
})

/** Class tokens of the element, e.g. ["grid", "lg:grid-cols-4"]. */
const tokens = (el: Element): string[] => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

type Users = SiteSummary['users']
type Cohorts = SiteSummary['cohorts']

/** Range ends Sunday 29/11/2026 (ISO week 2026-W48); "today" is after the range so nothing is running. */
const USERS: Users = {
  dau: 420,
  wau: 1630,
  mau: 4900,
  newShare: 0.35,
  daily: [
    { day: '2026-11-28', new: 30, returning: 370 },
    { day: '2026-11-29', new: 35, returning: 385 },
  ],
}

const COHORTS: Cohorts = [
  { week: '2026-W46', size: 350, ret: { 1: null, 2: null, 4: null, 8: null } },
  { week: '2026-W45', size: 280, ret: { 1: 0.4, 2: null, 4: null, 8: null } },
]

function props(over: Partial<UsersPanelProps> = {}): UsersPanelProps {
  return {
    users: USERS,
    cohorts: COHORTS,
    to: '2026-11-29',
    today: '2026-12-08',
    empty: false,
    loading: false,
    error: null,
    online: true,
    ...over,
  }
}

describe('users panel (Người dùng (ước tính))', () => {
  it('site-analytics.users.tiles: DAU, WAU and MAU read 420, 1.630 and 4.900 with new vs returning share', () => {
    render(<UsersPanel {...props()} />)

    expect(within(screen.getByTestId('tile-dau')).getByText('420')).toBeInTheDocument()
    expect(within(screen.getByTestId('tile-wau')).getByText('1.630')).toBeInTheDocument()
    expect(within(screen.getByTestId('tile-mau')).getByText('4.900')).toBeInTheDocument()
    expect(screen.getByTestId('tile-dau')).toHaveTextContent('Hoạt động 29/11')
    expect(screen.getByTestId('tile-wau')).toHaveTextContent('Tuần 48')
    expect(screen.getByTestId('tile-mau')).toHaveTextContent('Tháng 11')
    const share = screen.getByTestId('tile-new-share')
    expect(share).toHaveTextContent('Mới 35 %')
    expect(share).toHaveTextContent('Quay lại 65 %')
  })

  it('site-analytics.users.tiles: week and month tiles carry "(đang chạy)" only while the period has not ended', () => {
    const { unmount } = render(<UsersPanel {...props({ to: '2026-11-25', today: '2026-11-25' })} />)
    expect(screen.getByTestId('tile-wau')).toHaveTextContent('(đang chạy)')
    expect(screen.getByTestId('tile-mau')).toHaveTextContent('(đang chạy)')
    unmount()

    render(<UsersPanel {...props()} />)
    expect(screen.getByTestId('tile-wau')).not.toHaveTextContent('(đang chạy)')
    expect(screen.getByTestId('tile-mau')).not.toHaveTextContent('(đang chạy)')
  })

  it('site-analytics.users.retention: cohort W45 shows size 280, Tuần 1 40 % and "—" for weeks 2, 4 and 8', () => {
    render(<UsersPanel {...props()} />)

    const table = screen.getByRole('table', { name: 'Tỉ lệ quay lại theo tuần đầu tiên' })
    const row = within(table).getByText('2026-W45').closest('tr')!
    expect(row).toHaveTextContent('280')
    expect(within(row).getByTestId('cohort-2026-W45-1')).toHaveTextContent('40 %')
    expect(within(row).getByTestId('cohort-2026-W45-2')).toHaveTextContent('—')
    expect(within(row).getByTestId('cohort-2026-W45-4')).toHaveTextContent('—')
    expect(within(row).getByTestId('cohort-2026-W45-8')).toHaveTextContent('—')
  })

  it('site-analytics.users.retention: cohorts are listed newest first and a cohort without full weeks is all "—"', () => {
    render(<UsersPanel {...props()} />)

    const table = screen.getByRole('table', { name: 'Tỉ lệ quay lại theo tuần đầu tiên' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('2026-W46')
    expect(rows[1]).toHaveTextContent('2026-W45')
    for (const k of [1, 2, 4, 8]) {
      expect(within(rows[0]).getByTestId(`cohort-2026-W46-${k}`)).toHaveTextContent('—')
    }
  })

  it('site-analytics.users.shade: 45 % is a darker accent step than 8 % and both print their %', () => {
    const cohorts: Cohorts = [{ week: '2026-W44', size: 100, ret: { 1: 0.45, 2: 0.08, 4: null, 8: null } }]
    render(<UsersPanel {...props({ cohorts })} />)

    const high = screen.getByTestId('cohort-2026-W44-1')
    const low = screen.getByTestId('cohort-2026-W44-2')
    expect(high).toHaveTextContent('45 %')
    expect(low).toHaveTextContent('8 %')
    expect(tokens(high)).toContain('bg-accent/50')
    expect(tokens(low)).toContain('bg-accent/10')
    expect(high.getAttribute('data-level')).not.toBe(low.getAttribute('data-level'))
    expect(tokens(screen.getByTestId('cohort-2026-W44-4'))).not.toContain('bg-accent/10')
  })

  it('site-analytics.users.shade: discrete steps at 50, 35, 20 and 10 %', () => {
    const cohorts: Cohorts = [
      { week: '2026-W40', size: 10, ret: { 1: 0.5, 2: 0.35, 4: 0.2, 8: 0.1 } },
      { week: '2026-W39', size: 10, ret: { 1: 0.49, 2: 0.34, 4: 0.19, 8: 0.09 } },
    ]
    render(<UsersPanel {...props({ cohorts })} />)

    expect(tokens(screen.getByTestId('cohort-2026-W40-1'))).toContain('bg-accent/70')
    expect(tokens(screen.getByTestId('cohort-2026-W40-2'))).toContain('bg-accent/50')
    expect(tokens(screen.getByTestId('cohort-2026-W40-4'))).toContain('bg-accent/35')
    expect(tokens(screen.getByTestId('cohort-2026-W40-8'))).toContain('bg-accent/20')
    expect(tokens(screen.getByTestId('cohort-2026-W39-1'))).toContain('bg-accent/50')
    expect(tokens(screen.getByTestId('cohort-2026-W39-2'))).toContain('bg-accent/35')
    expect(tokens(screen.getByTestId('cohort-2026-W39-4'))).toContain('bg-accent/20')
    expect(tokens(screen.getByTestId('cohort-2026-W39-8'))).toContain('bg-accent/10')
  })

  it('site-analytics.users.link: estimate note and "Mở Cloudflare Web Analytics" link opening in a new tab', () => {
    render(<UsersPanel {...props()} />)

    expect(screen.getByTestId('users-note')).toHaveTextContent('số ước tính')
    const link = screen.getByRole('link', { name: 'Mở Cloudflare Web Analytics (mở tab mới)' })
    expect(link).toHaveAttribute('href', 'https://dash.cloudflare.com/?to=/:account/web-analytics')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener')
  })

  it('site-analytics.users.link: note and link stay when the range is empty', () => {
    render(<UsersPanel {...props({ empty: true, users: null, cohorts: null })} />)

    expect(screen.getByTestId('users-note')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Mở Cloudflare Web Analytics (mở tab mới)' })).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Người dùng mới và quay lại theo ngày' })).toBeNull()
    expect(screen.queryByRole('table', { name: 'Tỉ lệ quay lại theo tuần đầu tiên' })).toBeNull()
    expect(within(screen.getByTestId('users-tiles')).getByTestId('tile-dau')).toHaveTextContent('0')
  })

  it('site-analytics.dashboard.layout: tiles 2 columns then 4 in a row, cohort and bars side by side on wide screens, link 44 px high', () => {
    render(<UsersPanel {...props()} />)

    const tiles = screen.getByTestId('users-tiles')
    expect(tokens(tiles)).toEqual(expect.arrayContaining(['grid-cols-2', 'lg:grid-cols-4']))
    expect(tokens(screen.getByTestId('users-split'))).toContain('lg:grid-cols-2')
    expect(tokens(screen.getByRole('img', { name: 'Người dùng mới và quay lại theo ngày' }))).toContain('lg:h-64')
    expect(tokens(screen.getByRole('link', { name: 'Mở Cloudflare Web Analytics (mở tab mới)' }))).toContain('min-h-11')
  })

  it('site-analytics.users.tiles: bars are a labelled SVG with a hidden day table of new and returning users', () => {
    render(<UsersPanel {...props()} />)

    expect(screen.getByRole('img', { name: 'Người dùng mới và quay lại theo ngày' })).toBeInTheDocument()
    const dayTable = screen.getByRole('table', { name: 'Người dùng mới và quay lại theo ngày' })
    expect(tokens(dayTable)).toContain('sr-only')
    const row = within(dayTable).getByText('29/11/2026').closest('tr')!
    expect(row).toHaveTextContent('35')
    expect(row).toHaveTextContent('385')
  })

  it('site-analytics.dashboard.layout: loading first load shows placeholders, not zeros; no transition classes', () => {
    render(<UsersPanel {...props({ users: null, cohorts: null, loading: true })} />)

    expect(within(screen.getByTestId('tile-dau')).getByText('…')).toBeInTheDocument()
    expect(screen.getByTestId('users-panel').getAttribute('aria-busy')).toBe('true')
    const all = screen.getByTestId('users-panel').querySelectorAll('[class]')
    for (const el of Array.from(all)) {
      expect(tokens(el).some((t) => t.startsWith('transition') || t.startsWith('animate-'))).toBe(false)
    }
  })

  it('site-analytics.dashboard.error: while error or offline the panel stays visible but dimmed (opacity-60), no banner of its own', () => {
    const { unmount } = render(<UsersPanel {...props({ error: 'Không tải được thống kê — kiểm tra mạng hoặc mã quản trị.' })} />)
    expect(tokens(screen.getByTestId('users-body'))).toContain('opacity-60')
    expect(screen.getByTestId('tile-dau')).toHaveTextContent('420')
    expect(screen.queryByRole('alert')).toBeNull()
    unmount()

    render(<UsersPanel {...props({ online: false })} />)
    expect(tokens(screen.getByTestId('users-body'))).toContain('opacity-60')
  })

  it('site-analytics.dashboard.empty: tiles read 0 and the chart and cohort table are hidden', () => {
    render(<UsersPanel {...props({ empty: true, users: null, cohorts: null })} />)

    expect(within(screen.getByTestId('tile-dau')).getByText('0')).toBeInTheDocument()
    expect(within(screen.getByTestId('tile-wau')).getByText('0')).toBeInTheDocument()
    expect(within(screen.getByTestId('tile-mau')).getByText('0')).toBeInTheDocument()
    expect(screen.queryByTestId('users-chart')).toBeNull()
    expect(screen.queryByRole('table', { name: 'Tỉ lệ quay lại theo tuần đầu tiên' })).toBeNull()
  })
})
