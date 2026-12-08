import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { render, screen, cleanup, within, fireEvent, waitFor } from '@testing-library/preact'
import type { AdminClient } from '../../deployer/src/admin-client'
import { SiteOverview } from '../../deployer/src/ui/SiteOverview'
import { UsersPanel, type UsersPanelProps } from '../../deployer/src/ui/UsersPanel'
import { LineChart } from '../../deployer/src/ui/LineChart'
import { StatsTab } from '../../deployer/src/ui/StatsTab'
import type { SiteDayRow, SiteStatsBody, ListenStats } from '../../deployer/src/types'
import type { SiteSummary } from '../../deployer/src/site-summary'
import { fakeWorker, makeStore, metadata } from './ui-fakes'

afterEach(() => {
  cleanup()
})

/** Class tokens of the element, e.g. ["grid", "lg:grid-cols-6"]. */
const tokens = (el: Element): string[] => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

/** Every class token must be one of these motion forms (ui.md tokens only, transform/opacity/colour only). */
const DUR = /^(motion-reduce:)?duration-\(--dur-(instant|fast|base|slow)\)$/
const EASE = /^(motion-reduce:)?ease-\(--ease-(out|in|in-out)\)$/

const FROM = '2026-11-01'
const TO = '2026-11-30'

const DAYS: SiteDayRow[] = [
  { day: '2026-11-15', event: 'pv', dim: '', n: 12340 },
  { day: '2026-11-15', event: 'open', dim: '', n: 3210 },
  { day: '2026-11-15', event: 'dl.start', dim: '', n: 1050 },
  { day: '2026-11-15', event: 'dl.ok', dim: '', n: 998 },
  { day: '2026-11-15', event: 'dl.fail', dim: 'network', n: 52 },
  { day: '2026-11-15', event: 'open.fail', dim: 'offline', n: 7 },
  { day: '2026-10-15', event: 'pv', dim: '', n: 11000 },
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
    hours: [],
    terms: [],
    listens: [],
    ...over,
  }
}

/** Same body with the page views and open failures of 15/11 changed (two changed tiles). */
const CHANGED = body({
  days: DAYS.map((r) =>
    r.day === '2026-11-15' && r.event === 'pv'
      ? { ...r, n: 13000 }
      : r.day === '2026-11-15' && r.event === 'open.fail'
        ? { ...r, n: 9 }
        : r,
  ),
})

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

/** Connected store plus a client whose `siteStats` answers with `first`, then with the gate. */
async function overviewSetup(first: SiteStatsBody) {
  const gate = deferred<SiteStatsBody>()
  let calls = 0
  const siteStats = async () => {
    calls += 1
    return calls === 1 ? first : gate.promise
  }
  const worker = fakeWorker({ books: [metadata('pham', 'Phạm Nhân')] })
  const store = makeStore(worker)
  await store.connect()
  const client: AdminClient = { ...worker.client, siteStats }
  return { store, client, gate }
}

describe('stats motion (ui.md M1a–M5)', () => {
  it('site-analytics.motion.m1: M1a dims the overview to 0.6 on reload with the old values still shown', async () => {
    const { store, client, gate } = await overviewSetup(body())
    const { rerender } = render(
      <SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />,
    )
    await screen.findByTestId('compare-line')
    const bodyEl = screen.getByTestId('overview-body')
    expect(tokens(bodyEl)).toContain('opacity-100')
    expect(tokens(bodyEl)).toContain('transition-opacity')
    expect(tokens(bodyEl)).toContain('duration-(--dur-fast)')
    expect(tokens(bodyEl)).toContain('ease-(--ease-out)')

    rerender(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={1} />)
    await waitFor(() => expect(screen.getByTestId('overview-body')).toHaveClass('opacity-60'))
    expect(within(screen.getByTestId('tile-pv')).getByText('12.340')).toBeInTheDocument()

    gate.resolve(body())
    await waitFor(() => expect(screen.getByTestId('overview-body')).toHaveClass('opacity-100'))
    expect(screen.getByTestId('overview-body')).not.toHaveClass('opacity-60')
  })

  it('site-analytics.motion.m1: M1b fades changed tile values in with --dur-base, stagger 30 ms per tile capped at 6', async () => {
    const { store, client, gate } = await overviewSetup(body())
    const { rerender } = render(
      <SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />,
    )
    await screen.findByTestId('compare-line')
    const openBefore = within(screen.getByTestId('tile-open')).getByText('3.210')
    rerender(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={1} />)
    gate.resolve(CHANGED)

    const pv = await waitFor(() => {
      const el = within(screen.getByTestId('tile-pv')).getByText('13.000')
      expect(el.dataset.motion).toBe('enter')
      return el
    })
    expect(pv).toHaveClass('opacity-100', 'translate-y-0', 'transition-[opacity,translate]')
    expect(pv).toHaveClass('duration-(--dur-base)', 'ease-(--ease-out)')
    expect(pv.style.transitionDelay).toBe('0ms')

    // open.fail is tile index 5: 5 x 30 ms.
    const openFail = within(screen.getByTestId('tile-open-fail')).getByText('9')
    expect(openFail.dataset.motion).toBe('enter')
    expect(openFail.style.transitionDelay).toBe('150ms')

    // Unchanged value: the same node is kept and not restarted by this update.
    const open = within(screen.getByTestId('tile-open')).getByText('3.210')
    expect(open).toBe(openBefore)
  })

  it('site-analytics.motion.m2: the compare line fades in after a --dur-base delay and is hidden at once on a new load', async () => {
    const { store, client, gate } = await overviewSetup(body())
    const { rerender } = render(
      <SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />,
    )
    await waitFor(() => expect(screen.getByTestId('compare-line').dataset.reveal).toBe('shown'))
    const line = screen.getByTestId('compare-line')
    expect(line).toHaveClass('transition-[opacity,translate]', 'duration-(--dur-base)', 'delay-(--dur-base)')
    expect(line).toHaveClass('ease-(--ease-out)', 'opacity-100', 'translate-y-0')

    rerender(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={1} />)
    await waitFor(() => expect(screen.getByTestId('compare-line').dataset.reveal).toBe('hidden'))
    const hidden = screen.getByTestId('compare-line')
    expect(hidden).toHaveClass('opacity-0', 'translate-y-1', 'transition-none')
    expect(hidden).not.toHaveClass('delay-(--dur-base)')

    gate.resolve(body())
    await waitFor(() => expect(screen.getByTestId('compare-line').dataset.reveal).toBe('shown'))
  })

  it('site-analytics.motion.reduced: reduced motion keeps opacity only at --dur-fast and drops movement and stagger', async () => {
    const { store, client, gate } = await overviewSetup(body())
    const { rerender } = render(
      <SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />,
    )
    await screen.findByTestId('compare-line')
    const openBefore = within(screen.getByTestId('tile-open')).getByText('3.210')
    rerender(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={1} />)
    gate.resolve(CHANGED)

    const pv = await waitFor(() => {
      const el = within(screen.getByTestId('tile-pv')).getByText('13.000')
      expect(el.dataset.motion).toBe('enter')
      return el
    })
    expect(pv).toHaveClass('motion-reduce:duration-(--dur-fast)', 'motion-reduce:delay-0!')

    const line = screen.getByTestId('compare-line')
    expect(line).toHaveClass('motion-reduce:duration-(--dur-fast)')
    expect(line).toHaveClass('motion-reduce:translate-y-0')
    expect(line).toHaveClass('delay-(--dur-base)')

    // Chart cross-fade and highlight are instant swaps under reduced motion (LineChart).
    const chartGroup = screen.getByRole('group', { name: /Biểu đồ/ })
    fireEvent.keyDown(chartGroup, { key: 'ArrowRight' })
    const dot = chartGroup.querySelector('g[data-highlight]')!
    expect(tokens(dot)).toContain('motion-reduce:transition-none')
  })

  it('site-analytics.motion.m3: highlighted day row changes colour with transition-colors --dur-fast', async () => {
    const { store, client } = await overviewSetup(body())
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)
    await screen.findByTestId('compare-line')

    const chartGroup = screen.getByRole('group', { name: /Biểu đồ/ })
    fireEvent.keyDown(chartGroup, { key: 'End' })
    const row = await waitFor(() => {
      const r = screen.getByTestId('day-row-2026-11-30')
      expect(r.dataset.highlighted).toBe('true')
      return r
    })
    expect(row).toHaveClass('transition-colors', 'duration-(--dur-fast)', 'ease-(--ease-out)')
  })

  it('site-analytics.motion.m5: measure and top-book chips change colour only, transition-colors --dur-fast', async () => {
    const { store, client } = await overviewSetup(body())
    render(<SiteOverview client={client} store={store} from={FROM} to={TO} reloadKey={0} />)
    await screen.findByTestId('compare-line')

    const measure = screen.getByRole('button', { name: 'Tải' })
    expect(measure).toHaveClass('transition-colors', 'duration-(--dur-fast)', 'ease-(--ease-out)')
    const topChip = screen.getByRole('button', { name: 'Truyện: Mở' })
    expect(topChip).toHaveClass('transition-colors', 'duration-(--dur-fast)', 'ease-(--ease-out)')
  })

  it('listen-stats.motion.m1: tab buttons change colour only, transition-colors --dur-fast', async () => {
    const worker = fakeWorker()
    const store = makeStore(worker)
    await store.connect()
    const listen: ListenStats = { from: FROM, to: TO, rows: [] }
    const client: AdminClient = { ...worker.client, listenStats: async () => listen, siteStats: async () => body() }
    render(<StatsTab store={store} createClient={() => client} />)

    const tabs = await screen.findAllByRole('tab')
    expect(tabs.length).toBeGreaterThan(0)
    for (const tab of tabs) {
      expect(tab).toHaveClass('transition-colors', 'duration-(--dur-fast)', 'ease-(--ease-out)')
    }
  })

  it('site-analytics.motion.m1: LineChart cross-fades the old path out (--dur-fast, ease-in) and the new one in (--dur-base)', () => {
    const a = [
      { day: '2026-11-01', value: 1 },
      { day: '2026-11-02', value: 3 },
    ]
    const b = [
      { day: '2026-11-01', value: 4 },
      { day: '2026-11-02', value: 2 },
    ]
    const { container, rerender } = render(
      <LineChart series={a} label="Mở" highlightDay={null} onHighlight={() => {}} />,
    )
    rerender(<LineChart series={b} label="Mở" highlightDay={null} onHighlight={() => {}} />)
    const out = container.querySelector('g[data-series="out"]')!
    const inn = container.querySelector('g[data-series="in"]')!
    expect(tokens(out)).toContain('duration-(--dur-fast)')
    expect(tokens(out)).toContain('ease-(--ease-in)')
    expect(tokens(out)).toContain('motion-reduce:transition-none')
    expect(tokens(inn)).toContain('duration-(--dur-base)')
    expect(tokens(inn)).toContain('ease-(--ease-out)')
    expect(tokens(inn)).toContain('motion-reduce:transition-none')
  })

  it('site-analytics.motion.m1: UsersPanel dims on reload, fades changed tiles in and keeps M4 cohort colour transitions', async () => {
    const users: SiteSummary['users'] = {
      dau: 420,
      wau: 1630,
      mau: 4900,
      newShare: 0.35,
      daily: [{ day: '2026-11-29', new: 35, returning: 385 }],
    }
    const cohorts: SiteSummary['cohorts'] = [{ week: '2026-W45', size: 280, ret: { 1: 0.4, 2: null, 4: null, 8: null } }]
    const base: UsersPanelProps = {
      users,
      cohorts,
      to: '2026-11-29',
      today: '2026-12-08',
      empty: false,
      loading: false,
      error: null,
      online: true,
    }
    const { rerender, container } = render(<UsersPanel {...base} />)
    expect(screen.getByTestId('users-body')).toHaveClass('opacity-100', 'transition-opacity', 'duration-(--dur-fast)')

    rerender(<UsersPanel {...base} loading={true} />)
    expect(screen.getByTestId('users-body')).toHaveClass('opacity-60')

    rerender(<UsersPanel {...base} loading={false} users={{ ...users, dau: 500 }} />)
    const dau = await waitFor(() => {
      const el = within(screen.getByTestId('tile-dau')).getByText('500')
      expect(el.dataset.motion).toBe('enter')
      return el
    })
    expect(dau).toHaveClass('duration-(--dur-base)')
    expect(dau.style.transitionDelay).toBe('0ms')

    // M4: the cell shade changes colour with transition-colors --dur-fast.
    const cell = container.querySelector('[data-testid="cohort-2026-W45-1"]')!
    expect(cell).toHaveClass('transition-colors', 'duration-(--dur-fast)', 'ease-(--ease-out)')
    expect(cell).toHaveClass('motion-reduce:transition-none')
    expect(cell.getAttribute('data-level')).toBe('4')
    rerender(
      <UsersPanel
        {...base}
        loading={false}
        users={{ ...users, dau: 500 }}
        cohorts={[{ week: '2026-W45', size: 280, ret: { 1: 0.05, 2: null, 4: null, 8: null } }]}
      />,
    )
    const changed = container.querySelector('[data-testid="cohort-2026-W45-1"]')!
    expect(changed.getAttribute('data-level')).toBe('1')
    expect(changed).toHaveClass('transition-colors', 'duration-(--dur-fast)')
  })

  it('site-analytics.motion.reduced: every duration and easing in the stats motion sources is a token', () => {
    const files = [
      '../../deployer/src/ui/SiteOverview.tsx',
      '../../deployer/src/ui/UsersPanel.tsx',
      '../../deployer/src/ui/LineChart.tsx',
      '../../deployer/src/ui/ListenSection.tsx',
    ]
    for (const f of files) {
      const src = readFileSync(new URL(f, import.meta.url), 'utf8')
      const durs = [...src.matchAll(/(?:motion-reduce:)?duration-[^\s'"`}]+/g)].map((m) => m[0])
      for (const d of durs) expect(d, f).toMatch(DUR)
      const eases = [...src.matchAll(/(?:motion-reduce:)?ease-[^\s'"`}]+/g)].map((m) => m[0])
      for (const e of eases) expect(e, f).toMatch(EASE)
      expect(src, f).not.toMatch(/transition-all/)
      expect(src, f).not.toMatch(/transition-\[[^\]]*(width|height|top|left|margin|padding)/)
    }
  })
})
