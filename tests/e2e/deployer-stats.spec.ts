import { expect, test, type Locator, type Page, type Route } from '@playwright/test'
import { isoWeek } from '../../src/stats/site-model'

/** Local deployer (vite.deployer.config.ts), not the PWA on 4173. */
const DEPLOYER = 'http://localhost:5174/'
const DEPLOYER_ORIGIN = 'http://localhost:5174'
const R2 = 'https://r2.test'
const TOKEN = 'test-token'

const CORS = {
  'Access-Control-Allow-Origin': DEPLOYER_ORIGIN,
  'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-Match',
  'Access-Control-Max-Age': '600',
}

const pad = (n: number) => String(n).padStart(2, '0')
const TODAY = (() => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
})()
function daysBefore(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y!, m! - 1, d! - n)).toISOString().slice(0, 10)
}

const ROWS = [
  { day: TODAY, book: 'pham-nhan-tu-tien', engine: 'tinyvoca', music: 1, jingle: 0, sessions: 1200, minutes: 9000 },
  { day: TODAY, book: 'sach-mau', engine: 'system', music: 0, jingle: 1, sessions: 34, minutes: 300 },
]

type Answer = { status: number; body?: unknown; hold?: Promise<void> }

interface StatsMock {
  /** `from`/`to` of every `GET /admin/listen-stats` request, in order. */
  readonly requests: { from: string | null; to: string | null }[]
  /** What the next and later stats requests answer. */
  answer: Answer
  /** `from`/`to` of every `GET /admin/site-stats` request, in order. */
  readonly siteRequests: { from: string | null; to: string | null }[]
  /** Holds the next `GET /admin/site-stats` answer only (consumed by that request). */
  siteHold: Promise<void> | null
  /** Scale of the pv counts in the next site-stats answers (captured when the request arrives). */
  siteScale: number
  /** Site-stats answers delivered so far. */
  siteServed: number
}

/** Mock of the Worker on https://r2.test: connection check plus `GET /admin/listen-stats` and `GET /admin/site-stats`. */
async function mockStats(page: Page): Promise<StatsMock> {
  const mock: StatsMock = {
    requests: [],
    answer: { status: 200, body: undefined },
    siteRequests: [],
    siteHold: null,
    siteScale: 1,
    siteServed: 0,
  }

  const reply = (route: Route, status: number, body?: unknown) =>
    route.fulfill({
      status,
      headers: CORS,
      ...(body === undefined ? {} : { contentType: 'application/json', body: JSON.stringify(body) }),
    })

  await page.route(`${R2}/**`, async (route, request) => {
    const url = new URL(request.url())
    if (request.method() === 'OPTIONS') return reply(route, 204)
    if (!url.pathname.startsWith('/admin/')) return reply(route, 404)
    if (request.headers()['authorization'] !== `Bearer ${TOKEN}`) return reply(route, 401, { error: 'unauthorized' })

    if (url.pathname === '/admin/list') return reply(route, 200, { objects: [] })
    if (url.pathname === '/admin/listen-stats') {
      const from = url.searchParams.get('from')
      const to = url.searchParams.get('to')
      mock.requests.push({ from, to })
      const answer = mock.answer
      if (answer.hold) await answer.hold
      if (answer.body === undefined) {
        return reply(route, answer.status, { error: 'x' })
      }
      return reply(route, answer.status, answer.body)
    }
    if (url.pathname === '/admin/site-stats') {
      const from = url.searchParams.get('from') ?? daysBefore(TODAY, 29)
      const to = url.searchParams.get('to') ?? TODAY
      mock.siteRequests.push({ from, to })
      const body = siteBody(from, to, mock.siteScale)
      const hold = mock.siteHold
      mock.siteHold = null
      if (hold) await hold
      mock.siteServed += 1
      return reply(route, 200, body)
    }
    return reply(route, 404)
  })

  return mock
}

/** Stats body for the requested window, echoing from/to like the Worker does. */
function statsBody(from: string | null, to: string | null, rows = ROWS) {
  return { from: from ?? daysBefore(TODAY, 29), to: to ?? TODAY, rows }
}

/** Inclusive day count of `from..to`. */
function daySpan(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number)
  const [ty, tm, td] = to.split('-').map(Number)
  return Math.round((Date.UTC(ty!, tm! - 1, td!) - Date.UTC(fy!, fm! - 1, fd!)) / 86_400_000) + 1
}

/**
 * `GET /admin/site-stats` body for `from..to`, shaped like the Worker's SiteStatsBody: every day
 * has pv 100 × scale, the previous period pv 50 per day (compare line +100 % at scale 1), user rows
 * for the DAU/MAU tiles and a two-week cohort (280 → 112 = 40 %).
 */
function siteBody(from: string, to: string, scale: number) {
  const n = daySpan(from, to)
  const prevTo = daysBefore(from, 1)
  const prevFrom = daysBefore(from, n)
  const days: { day: string; event: string; dim: string; n: number }[] = []
  for (let i = 0; i < n; i++) {
    const day = daysBefore(to, n - 1 - i)
    days.push(
      { day, event: 'pv', dim: '', n: 100 * scale },
      { day, event: 'open', dim: '', n: 40 },
      { day, event: 'dl.start', dim: '', n: 20 },
      { day, event: 'dl.ok', dim: '', n: 18 },
      { day, event: 'dl.fail', dim: 'network', n: 2 },
      { day, event: 'open.fail', dim: 'corrupt', n: 3 },
      { day, event: 'user.active', dim: '', n: 60 },
      { day, event: 'user.new', dim: '', n: 20 },
    )
  }
  for (let i = 0; i < n; i++) days.push({ day: daysBefore(prevTo, n - 1 - i), event: 'pv', dim: '', n: 50 })
  days.push({ day: to, event: 'user.month', dim: '', n: 4900 })
  const books = [
    { book: 'pham-nhan-tu-tien', event: 'open', dim: '', n: 40 * n },
    { book: 'pham-nhan-tu-tien', event: 'dl.start', dim: '', n: 20 * n },
    { book: 'pham-nhan-tu-tien', event: 'dl.fail', dim: 'network', n: 2 * n },
    { book: 'khac-slug', event: 'open.fail', dim: 'corrupt', n: 3 * n },
  ]
  const prevWeek = isoWeek(daysBefore(to, 7))
  const cohorts = [
    { day: daysBefore(to, 7), cohort: prevWeek, n: 280 },
    { day: to, cohort: prevWeek, n: 112 },
    { day: to, cohort: isoWeek(to), n: 350 },
  ]
  return {
    from,
    to,
    retainedFrom: daysBefore(TODAY, 400),
    firstDay: daysBefore(TODAY, 60),
    prev: { from: prevFrom, to: prevTo },
    days,
    books,
    cohorts,
    hours: [],
    terms: [],
    listens: [],
  }
}

async function openConnected(page: Page): Promise<void> {
  await page.goto(DEPLOYER)
  await page.getByLabel('Địa chỉ Worker').fill(R2)
  await page.getByLabel('Mã quản trị').fill(TOKEN)
  await page.getByRole('button', { name: 'Kết nối' }).click()
  await expect(page.getByText('Đã kết nối · 0 truyện')).toBeVisible()
}

async function openStats(page: Page): Promise<void> {
  await page.getByRole('tab', { name: 'Thống kê' }).click()
  await expect(page.getByRole('tabpanel', { name: 'Thống kê' })).toBeVisible()
  // The tab opens on Tổng quan since add-site-analytics; these specs cover the Nghe section.
  await page.getByRole('tab', { name: 'Nghe', exact: true }).click()
}

/** Computed transition of an element: property list, duration list, timing list and colours. */
async function motionOf(loc: Locator) {
  return loc.evaluate((el) => {
    const s = getComputedStyle(el)
    return {
      property: s.transitionProperty,
      duration: s.transitionDuration,
      timing: s.transitionTimingFunction,
      color: s.color,
      background: s.backgroundColor,
    }
  })
}

/** Every transitioned property must be a colour property (M1: colour change only, no movement). */
function expectColourOnly(property: string): void {
  const list = property.split(',').map((p) => p.trim())
  expect(list.length).toBeGreaterThan(0)
  for (const p of list) {
    expect(p, `transition-property "${p}" is not colour-only`).toMatch(/color$|^fill$|^stroke$|^--tw-gradient-/)
  }
}

/** Longest transition duration in milliseconds from a computed `transition-duration` list. */
function maxDurationMs(duration: string): number {
  return Math.max(
    ...duration.split(',').map((d) => {
      const v = d.trim()
      const n = parseFloat(v)
      return v.endsWith('ms') ? n : n * 1000
    }),
  )
}

test.describe('deployer stats tab', () => {
  test('listen-stats.tab.render: tiles, engine split and both tables for the last 30 days', async ({ page }) => {
    const mock = await mockStats(page)
    mock.answer = { status: 200, body: statsBody(null, null) }
    await openConnected(page)
    await openStats(page)

    await expect(page.getByText('Engine: TinyVoca 97 % · Hệ thống 3 %')).toBeVisible()
    const tiles = page.locator('dl')
    await expect(tiles.getByText('1.234', { exact: true })).toBeVisible()
    await expect(tiles.getByText('9.300', { exact: true })).toBeVisible()
    await expect(page.getByRole('table', { name: 'Phiên nghe theo ngày' })).toBeVisible()
    await expect(page.getByRole('table', { name: '10 truyện nghe nhiều nhất' }).getByText('1. pham-nhan-tu-tien')).toBeVisible()

    expect(mock.requests).toEqual([{ from: daysBefore(TODAY, 29), to: TODAY }])
    await expect(page.getByRole('button', { name: '30 ngày' })).toHaveAttribute('aria-pressed', 'true')

    await page.getByRole('button', { name: '7 ngày' }).click()
    await expect(page.getByRole('button', { name: '7 ngày' })).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => mock.requests.at(-1)).toEqual({ from: daysBefore(TODAY, 6), to: TODAY })
  })

  test('listen-stats.tab.not-connected: the connect hint is shown and no stats request is made', async ({ page }) => {
    const mock = await mockStats(page)
    await page.goto(DEPLOYER)
    await openStats(page)

    await expect(page.getByText('Kết nối Worker để xem thống kê')).toBeVisible()
    expect(mock.requests).toEqual([])
  })

  test('listen-stats.tab.loading: tiles show "…", the button is disabled and the panel is busy', async ({ page }) => {
    const mock = await mockStats(page)
    let release!: () => void
    mock.answer = { status: 200, body: statsBody(null, null), hold: new Promise<void>((r) => (release = r)) }
    await openConnected(page)
    await openStats(page)

    await expect(page.locator('[aria-busy="true"]')).toBeVisible()
    await expect(page.getByText('…').first()).toBeVisible()
    // Xem only exists in the Tuỳ chọn view; while loading the range controls are disabled.
    await expect(page.getByRole('button', { name: 'Tuỳ chọn' })).toBeDisabled()
    await expect(page.getByRole('button', { name: '7 ngày' })).toBeDisabled()

    release()
    await expect(page.getByText('Engine: TinyVoca 97 % · Hệ thống 3 %')).toBeVisible()
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0)
  })

  test('listen-stats.tab.empty: the empty message shows and the tables are hidden', async ({ page }) => {
    const mock = await mockStats(page)
    mock.answer = { status: 200, body: statsBody(null, null, []) }
    await openConnected(page)
    await openStats(page)

    await expect(page.getByText('Chưa có phiên nghe nào trong khoảng này')).toBeVisible()
    await expect(page.getByRole('table')).toHaveCount(0)
  })

  test('listen-stats.tab.error: a 503 from the Worker shows the D1 not-ready message', async ({ page }) => {
    const mock = await mockStats(page)
    mock.answer = { status: 503 }
    await openConnected(page)
    await openStats(page)

    await expect(page.getByRole('alert')).toHaveText('Thống kê chưa sẵn sàng (D1)')
  })

  test('listen-stats.tab.layout.narrow: tiles 2 by 2, controls 44 px high and no horizontal page scroll at 375 px', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'the narrow layout runs on the mobile project (375 px)')
    const mock = await mockStats(page)
    mock.answer = { status: 200, body: statsBody(null, null) }
    await openConnected(page)
    await openStats(page)
    await expect(page.getByText('Engine: TinyVoca 97 % · Hệ thống 3 %')).toBeVisible()

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)

    const cards = await page.locator('dl > div').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top))
    expect(cards).toHaveLength(4)
    expect(cards[0]).toBeCloseTo(cards[1]!, 0)
    expect(cards[2]).toBeGreaterThan(cards[0]! + 10)

    await page.getByRole('button', { name: 'Tuỳ chọn' }).click()
    for (const control of [
      page.getByLabel('Từ ngày'),
      page.getByLabel('Đến ngày'),
      page.getByRole('button', { name: '7 ngày' }),
      page.getByRole('button', { name: 'Xem' }),
    ]) {
      const box = await control.boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    }
  })

  test('listen-stats.tab.layout.wide: four tiles in one row and the two tables side by side at 1280 px', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the wide layout runs on the desktop project (1280 px)')
    const mock = await mockStats(page)
    mock.answer = { status: 200, body: statsBody(null, null) }
    await openConnected(page)
    await openStats(page)
    await expect(page.getByText('Engine: TinyVoca 97 % · Hệ thống 3 %')).toBeVisible()

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)

    const cards = await page.locator('dl > div').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top))
    expect(Math.max(...cards) - Math.min(...cards)).toBeLessThan(2)

    const perDay = await page.getByRole('table', { name: 'Phiên nghe theo ngày' }).boundingBox()
    const top = await page.getByRole('table', { name: '10 truyện nghe nhiều nhất' }).boundingBox()
    expect(perDay!.x).toBeLessThan(top!.x)
    expect(Math.abs(perDay!.y - top!.y)).toBeLessThan(2)
  })

  test('listen-stats.motion.m1: tab and preset change colour only (<= 150 ms), same under reduced motion, hover and press change colour', async ({
    page,
  }) => {
    const mock = await mockStats(page)
    mock.answer = { status: 200, body: statsBody(null, null) }
    await openConnected(page)
    await openStats(page)

    const tab = page.getByRole('tab', { name: 'Thống kê' })
    const idleTab = page.locator('[role="tab"][aria-selected="false"]').first()
    const chip = page.getByRole('button', { name: '7 ngày' })
    const activeChip = page.getByRole('button', { name: '30 ngày' })

    for (const reducedMotion of ['no-preference', 'reduce'] as const) {
      await page.emulateMedia({ reducedMotion })
      for (const el of [tab, chip]) {
        const m = await motionOf(el)
        expectColourOnly(m.property)
        expect(m.property).not.toMatch(/\ball\b|transform|width|height|top|left|margin|padding|opacity/)
        expect(maxDurationMs(m.duration)).toBeLessThanOrEqual(150)
        expect(m.timing).toMatch(/^(cubic-bezier|ease)/)
      }
    }

    // Hover only exists on pointers that hover (the mobile project emulates a touch device, where
    // the hover colour never applies); there the press check below still covers the colour change.
    const canHover = await page.evaluate(() => matchMedia('(hover: hover)').matches)
    if (canHover) {
      // Hover on an idle tab changes its text colour (hover:text-ink).
      const idleBefore = (await motionOf(idleTab)).color
      await idleTab.hover()
      await expect.poll(async () => (await motionOf(idleTab)).color).not.toBe(idleBefore)

      // Hover on the idle preset chip changes its text colour.
      const chipBefore = (await motionOf(chip)).color
      await chip.hover()
      await expect.poll(async () => (await motionOf(chip)).color).not.toBe(chipBefore)
    }

    // Press on the preset chip changes its background colour (it becomes the active chip).
    const chipBg = (await motionOf(chip)).background
    await chip.click()
    await expect.poll(async () => (await motionOf(chip)).background).not.toBe(chipBg)
    await expect(chip).toHaveAttribute('aria-pressed', 'true')

    // Same colour-only press under reduced motion.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const activeBg = (await motionOf(activeChip)).background
    await activeChip.click()
    await expect.poll(async () => (await motionOf(activeChip)).background).not.toBe(activeBg)
    const reduced = await motionOf(activeChip)
    expectColourOnly(reduced.property)
    expect(maxDurationMs(reduced.duration)).toBeLessThanOrEqual(150)
  })
})

/** Opens the Thống kê tab on its default section, Tổng quan, and waits for the first load. */
async function openOverview(page: Page): Promise<void> {
  await openConnected(page)
  await page.getByRole('tab', { name: 'Thống kê' }).click()
  await expect(page.getByRole('tabpanel', { name: 'Thống kê' })).toBeVisible()
  await expect(page.getByTestId('tile-pv')).toContainText('3.000')
  await expect(page.getByTestId('compare-line')).toHaveAttribute('data-reveal', 'shown')
}

/** Computed opacity, transition and transform values of an element. */
async function computedOf(loc: Locator) {
  return loc.evaluate((el) => {
    const s = getComputedStyle(el)
    return {
      opacity: s.opacity,
      property: s.transitionProperty,
      duration: s.transitionDuration,
      delay: s.transitionDelay,
      timing: s.transitionTimingFunction,
      transform: s.transform,
      translate: s.translate,
    }
  })
}

test.describe('deployer stats overview', () => {
  test('site-analytics.dashboard.layout.narrow: 2 tile columns, 44 px controls and no page scroll at 375 px', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'the narrow layout runs on the mobile project (375 px)')
    await mockStats(page)
    await openOverview(page)

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)

    const tiles = page.getByTestId('tiles').locator(':scope > div')
    await expect(tiles).toHaveCount(6)
    const tops = await tiles.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top))
    expect(tops[0]).toBeCloseTo(tops[1]!, 0)
    expect(tops[2]).toBeGreaterThan(tops[0]! + 10)
    expect(tops[4]).toBeGreaterThan(tops[2]! + 10)

    const controls: Locator[] = [
      page.getByRole('tab', { name: 'Tổng quan' }),
      page.getByRole('tab', { name: 'Nghe', exact: true }),
      page.getByRole('button', { name: '7 ngày', exact: true }),
      page.getByRole('button', { name: '30 ngày', exact: true }),
      page.getByRole('button', { name: '90 ngày', exact: true }),
      page.getByRole('button', { name: 'Tuỳ chọn', exact: true }),
      ...(await page.getByRole('group', { name: 'Chỉ số biểu đồ' }).getByRole('button').all()),
    ]
    for (const control of controls) {
      const box = await control.boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    }

    await page.getByRole('button', { name: 'Tuỳ chọn', exact: true }).click()
    for (const control of [
      page.getByLabel('Từ ngày'),
      page.getByLabel('Đến ngày'),
      page.getByRole('button', { name: 'Xem', exact: true }),
    ]) {
      const box = await control.boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    }
    const overflowCustom = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflowCustom).toBeLessThanOrEqual(0)
  })

  test('site-analytics.dashboard.layout.wide: 6 tiles in one row and no page scroll at 1280 px', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the wide layout runs on the desktop project (1280 px)')
    await mockStats(page)
    await openOverview(page)

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)

    const tops = await page
      .getByTestId('tiles')
      .locator(':scope > div')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top))
    expect(tops).toHaveLength(6)
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(2)
  })

  test('site-analytics.motion.m1: a range change dims the old values to 0.6, then changed values rise over --dur-base', async ({ page }) => {
    const mock = await mockStats(page)
    await openOverview(page)
    const body = page.getByTestId('overview-body')

    let release!: () => void
    mock.siteHold = new Promise<void>((r) => (release = r))
    await page.getByRole('button', { name: '7 ngày', exact: true }).click()
    await expect.poll(() => mock.siteRequests.length).toBe(2)

    // While the reload is pending the old numbers stay visible, dimmed.
    await expect(page.getByTestId('overview')).toHaveAttribute('aria-busy', 'true')
    await expect(page.getByTestId('tile-pv')).toContainText('3.000')
    await expect.poll(async () => Number((await computedOf(body)).opacity)).toBeCloseTo(0.6, 1)

    release()
    await expect(page.getByTestId('tile-pv')).toContainText('700')
    await expect.poll(async () => Number((await computedOf(body)).opacity)).toBeCloseTo(1, 1)

    const value = page.getByTestId('tile-pv').locator('[data-motion]').first()
    await expect(value).toHaveAttribute('data-motion', 'enter')
    const m = await computedOf(value)
    expect(m.duration).toBe('0.2s')
    expect(m.property).toMatch(/opacity/)
    expect(m.timing).toMatch(/^cubic-bezier\(0\.2, 0, 0, 1\)/)
  })

  test('site-analytics.motion.m2: the compare line shows after --dur-base and is hidden at once when a load starts', async ({ page }) => {
    const mock = await mockStats(page)
    await openOverview(page)
    const line = page.getByTestId('compare-line')

    const shown = await computedOf(line)
    expect(shown.duration).toBe('0.2s')
    expect(shown.delay).toBe('0.2s')
    expect(shown.timing).toMatch(/^cubic-bezier\(0\.2, 0, 0, 1\)/)

    let release!: () => void
    mock.siteHold = new Promise<void>((r) => (release = r))
    await page.getByRole('button', { name: '7 ngày', exact: true }).click()
    await expect(line).toHaveAttribute('data-reveal', 'hidden')
    const hidden = await computedOf(line)
    expect(hidden.opacity).toBe('0')
    expect(hidden.property).toBe('none')

    // Measure from the moment the line is marked shown to the first frame where it is visible.
    const measured = page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const el = document.querySelector('[data-testid="compare-line"]') as HTMLElement
          let shownAt = -1
          const observer = new MutationObserver(() => {
            if (el.dataset.reveal === 'shown' && shownAt < 0) shownAt = performance.now()
          })
          observer.observe(el, { attributes: true, attributeFilter: ['data-reveal'] })
          const tick = () => {
            if (shownAt >= 0 && Number(getComputedStyle(el).opacity) > 0.01) {
              observer.disconnect()
              resolve(performance.now() - shownAt)
            } else {
              requestAnimationFrame(tick)
            }
          }
          tick()
        }),
    )
    release()
    const delayMs = await measured
    // --dur-base is 200 ms; frame timing can only add to it, so allow a small margin below.
    expect(delayMs).toBeGreaterThanOrEqual(150)
    await expect(line).toHaveAttribute('data-reveal', 'shown')
    await expect.poll(async () => Number((await computedOf(line)).opacity)).toBeCloseTo(1, 1)
  })

  test('site-analytics.motion.reduced: with reduce a range change moves nothing and only fades within --dur-fast', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const mock = await mockStats(page)
    await openOverview(page)
    const body = page.getByTestId('overview-body')

    let release!: () => void
    mock.siteHold = new Promise<void>((r) => (release = r))
    await page.getByRole('button', { name: '7 ngày', exact: true }).click()
    await expect.poll(() => mock.siteRequests.length).toBe(2)
    await expect.poll(async () => Number((await computedOf(body)).opacity)).toBeCloseTo(0.6, 1)
    const dim = await computedOf(body)
    expect(dim.property).toMatch(/opacity/)
    expect(maxDurationMs(dim.duration)).toBeLessThanOrEqual(150)

    release()
    await expect(page.getByTestId('tile-pv')).toContainText('700')
    await expect(page.getByTestId('tile-pv').locator('[data-motion]').first()).toHaveAttribute('data-motion', 'enter')
    await expect.poll(async () => Number((await computedOf(body)).opacity)).toBeCloseTo(1, 1)

    const value = await computedOf(page.getByTestId('tile-pv').locator('[data-motion]').first())
    expect(maxDurationMs(value.duration)).toBeLessThanOrEqual(150)
    expect(value.delay).toBe('0s')

    const line = await computedOf(page.getByTestId('compare-line'))
    expect(maxDurationMs(line.duration)).toBeLessThanOrEqual(150)

    // No element is translated or transformed: every computed transform and translate stays at rest.
    const moving = await page.getByTestId('overview').evaluate((root) =>
      // The users chart's hatch <pattern> is a static fill, not an animation: skip it.
      Array.from(root.querySelectorAll<HTMLElement>('*'))
        .filter((el) => el.closest('pattern') === null)
        .map((el) => {
          const s = getComputedStyle(el)
          return { tag: el.tagName, transform: s.transform, translate: s.translate }
        })
        .filter(
          (v) =>
            v.transform !== 'none' && v.transform !== 'matrix(1, 0, 0, 1, 0, 0)' ||
            (v.translate !== 'none' && v.translate !== '0px 0px' && v.translate !== '0px'),
        ),
    )
    expect(moving).toEqual([])
  })

  test('site-analytics.motion.m1 interrupt: a newer load replaces a pending one and the final numbers are the last request', async ({ page }) => {
    const mock = await mockStats(page)
    await openOverview(page)

    let release!: () => void
    mock.siteHold = new Promise<void>((r) => (release = r))
    await page.getByRole('button', { name: '7 ngày', exact: true }).click()
    await expect.poll(() => mock.siteRequests.length).toBe(2)

    // The range controls are disabled while a reload is pending, so no second range change can start.
    for (const name of ['7 ngày', '30 ngày', '90 ngày', 'Tuỳ chọn']) {
      await expect(page.getByRole('button', { name, exact: true })).toBeDisabled()
    }

    // Leaving and re-entering Tổng quan starts a newer load while the first is still held; the
    // newer server state is 1.5x, so a stale answer would show 700 instead of 1.050.
    mock.siteScale = 1.5
    await page.getByRole('tab', { name: 'Nghe', exact: true }).click()
    await page.getByRole('tab', { name: 'Tổng quan' }).click()
    await expect.poll(() => mock.siteRequests.length).toBe(3)
    await expect(page.getByTestId('tile-pv')).toContainText('1.050')

    release()
    await expect.poll(() => mock.siteServed).toBe(3)
    await page.evaluate(() => new Promise<void>((r) => setTimeout(r, 300)))
    await expect(page.getByTestId('tile-pv')).toContainText('1.050')
    await expect(page.getByTestId('tile-pv')).not.toContainText('700')
    expect(mock.siteRequests).toEqual([
      { from: daysBefore(TODAY, 29), to: TODAY },
      { from: daysBefore(TODAY, 6), to: TODAY },
      { from: daysBefore(TODAY, 6), to: TODAY },
    ])
  })
})
