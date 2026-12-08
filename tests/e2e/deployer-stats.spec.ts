import { expect, test, type Download, type Locator, type Page, type Route } from '@playwright/test'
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
  /** When true, site-stats answers add the P2 rows (hours, terms, listens, device, search, books). */
  siteP2: boolean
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
    siteP2: false,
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
      const base = siteBody(from, to, mock.siteScale)
      const body = mock.siteP2 ? withP2(base, from, to) : base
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

/** Book slugs of the P2 mock: `khac-slug` is not in the catalog; `slug-listen-only` has listens only. */
const P2_BOOK_ROWS = [
  { book: 'pham-nhan-tu-tien', event: 'view', dim: '', n: 900 },
  { book: 'pham-nhan-tu-tien', event: 'dl.ok', dim: '', n: 540 },
  { book: 'sach-mau', event: 'view', dim: '', n: 1200 },
  { book: 'sach-mau', event: 'open', dim: '', n: 5 },
]

/**
 * Adds the P2 rows to a `siteBody` answer (additive: the P1 numbers stay as they are). Per day: pv.offline 6
 * of 100 pv, standalone 38 of 100 user.mode, three versions, 70 searches of which 10 zero, 2 requests, 1 report.
 * Hours: every weekday × hour has pv.hour rows. The listen-only slug has no other event.
 */
function withP2(base: ReturnType<typeof siteBody>, from: string, to: string): ReturnType<typeof siteBody> {
  const n = daySpan(from, to)
  const days = [...base.days]
  for (let i = 0; i < n; i++) {
    const day = daysBefore(to, n - 1 - i)
    days.push(
      { day, event: 'pv.offline', dim: '', n: 6 },
      { day, event: 'user.mode', dim: 'standalone', n: 38 },
      { day, event: 'user.mode', dim: 'browser', n: 62 },
      { day, event: 'user.ver', dim: '1.1.0', n: 72 },
      { day, event: 'user.ver', dim: '1.0.1', n: 25 },
      { day, event: 'user.ver', dim: '0.9.0', n: 3 },
      { day, event: 'search', dim: '', n: 70 },
      { day, event: 'search.zero', dim: '', n: 10 },
      { day, event: 'request', dim: '', n: 2 },
      { day, event: 'report', dim: '', n: 1 },
    )
  }
  const hours: { wd: number; hour: string; n: number }[] = []
  for (let wd = 0; wd < 7; wd++) for (let h = 0; h < 24; h++) hours.push({ wd, hour: pad(h), n: 1 + h })
  return {
    ...base,
    days,
    books: [...base.books, ...P2_BOOK_ROWS],
    hours,
    terms: [
      { term: 'tiên nghịch', n: 41 },
      { term: 'đấu phá thương khung', n: 27 },
    ],
    listens: [
      { book: 'pham-nhan-tu-tien', sessions: 12 },
      { book: 'slug-listen-only', sessions: 7 },
    ],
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

const DAY_HEADER_LINE = 'Ngày,Xem trang,Mở,Tải,Tải OK,Tải lỗi,Xem lỗi,Lỗi app,DAU,Mới,Quay lại,Tìm kiếm,Không thấy,Yêu cầu,Báo lỗi'
const BOOKS_HEADER_LINE = 'Truyện,Slug,Xem,Mở,Tải,Nghe,Lỗi'
const BOM_BYTES = [0xef, 0xbb, 0xbf]
const P2_PANELS = ['time-panel', 'device-panel', 'search-panel', 'books-table']

/** Every byte of a download, read from its stream. */
async function readDownload(download: Download): Promise<Buffer> {
  const stream = await download.createReadStream()
  if (!stream) throw new Error(`download did not complete: ${await download.failure()}`)
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(Buffer.from(chunk))
  return Buffer.concat(chunks)
}

/** Lines of a CSV download after the BOM; CRLF after every record, so the last element is empty. */
function csvLines(bytes: Buffer): string[] {
  const lines = bytes.subarray(3).toString('utf8').split('\r\n')
  expect(lines.pop()).toBe('')
  return lines
}

/** Bounding boxes of the named test ids, for "nothing moved" checks. */
async function boxesOf(page: Page, ids: string[]) {
  return Promise.all(ids.map(async (id) => ({ id, box: await page.getByTestId(id).boundingBox() })))
}

/** Elements inside `root` with a non-identity transform or translate (the hatch pattern is a static fill). */
async function movingIn(root: Locator) {
  return root.evaluate((el) =>
    Array.from(el.querySelectorAll<HTMLElement>('*'))
      .filter((e) => e.closest('pattern') === null)
      .map((e) => {
        const s = getComputedStyle(e)
        return { tag: e.tagName, transform: s.transform, translate: s.translate }
      })
      .filter(
        (v) =>
          (v.transform !== 'none' && v.transform !== 'matrix(1, 0, 0, 1, 0, 0)') ||
          (v.translate !== 'none' && v.translate !== '0px 0px' && v.translate !== '0px'),
      ),
  )
}

test.describe('deployer stats P2 dashboard', () => {
  test('site-analytics.p2.layout.narrow: time, device, search panels and the books table fit 375 px with 44 px controls', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'the narrow layout runs on the mobile project (375 px)')
    const mock = await mockStats(page)
    mock.siteP2 = true
    await openOverview(page)
    for (const id of P2_PANELS) await expect(page.getByTestId(id)).toBeVisible()

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)

    const controls: Locator[] = [
      page.getByRole('button', { name: 'Ngày', exact: true }),
      page.getByRole('button', { name: 'Giờ', exact: true }),
      page.getByTestId('csv-day'),
      page.getByTestId('csv-books'),
      ...(await page.getByTestId('books-table').getByRole('button', { name: /^Sắp xếp theo / }).all()),
    ]
    expect(controls).toHaveLength(9)
    for (const control of controls) {
      const box = await control.boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    }
  })

  test('site-analytics.p2.layout.wide: panels side by side without a page scroll at 1280 px', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the wide layout runs on the desktop project (1280 px)')
    const mock = await mockStats(page)
    mock.siteP2 = true
    await openOverview(page)
    for (const id of P2_PANELS) await expect(page.getByTestId(id)).toBeVisible()

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)

    const weekday = await page.getByTestId('time-weekday').boundingBox()
    const grid = await page.getByTestId('time-grid').boundingBox()
    expect(weekday!.x).toBeLessThan(grid!.x)
    expect(Math.abs(weekday!.y - grid!.y)).toBeLessThan(2)

    const searchTiles = await page.getByTestId('search-tiles').boundingBox()
    const searchTerms = await page.getByTestId('search-terms').boundingBox()
    expect(searchTiles!.x).toBeLessThan(searchTerms!.x)

    const devices = await page
      .getByTestId('device-split')
      .locator(':scope > *')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top))
    expect(devices).toHaveLength(3)
    expect(Math.max(...devices) - Math.min(...devices)).toBeLessThan(2)
  })

  test('site-analytics.p2.csv-day: the day CSV and the books CSV download with BOM, Vietnamese header and the range name', async ({
    page,
  }) => {
    const mock = await mockStats(page)
    mock.siteP2 = true
    await openOverview(page)
    const from = daysBefore(TODAY, 29)

    const [dayDownload] = await Promise.all([page.waitForEvent('download'), page.getByTestId('csv-day').click()])
    expect(dayDownload.suggestedFilename()).toBe(`thong-ke-ngay_${from}_${TODAY}.csv`)
    const day = await readDownload(dayDownload)
    expect([...day.subarray(0, 3)]).toEqual(BOM_BYTES)
    const dayLines = csvLines(day)
    expect(dayLines[0]).toBe(DAY_HEADER_LINE)
    expect(dayLines).toHaveLength(31)
    const last = dayLines.at(-1)!.split(',')
    expect(last.slice(0, 3)).toEqual([TODAY, '100', '40'])
    // Yêu cầu and Báo lỗi are the last two columns (requests 2, reports 1 per day in the P2 mock).
    expect(last.slice(13)).toEqual(['2', '1'])

    const [booksDownload] = await Promise.all([page.waitForEvent('download'), page.getByTestId('csv-books').click()])
    expect(booksDownload.suggestedFilename()).toBe(`thong-ke-truyen_${from}_${TODAY}.csv`)
    const books = await readDownload(booksDownload)
    expect([...books.subarray(0, 3)]).toEqual(BOM_BYTES)
    const bookLines = csvLines(books)
    expect(bookLines[0]).toBe(BOOKS_HEADER_LINE)
    expect(bookLines.slice(1).sort()).toEqual(
      [
        'khác (pham-nhan-tu-tien),pham-nhan-tu-tien,900,1200,540,12,60',
        'khác (sach-mau),sach-mau,1200,5,0,0,0',
        'khác (khac-slug),khac-slug,0,0,0,0,90',
        'khác (slug-listen-only),slug-listen-only,0,0,0,7,0',
      ].sort(),
    )
  })

  test('site-analytics.p2.motion-switch: Giờ fades the day chart out within --dur-fast and the hour chart in over --dur-base', async ({
    page,
  }) => {
    const mock = await mockStats(page)
    mock.siteP2 = true
    await openOverview(page)
    const day = page.getByTestId('overview-chart')
    const hour = page.getByTestId('overview-chart-hour')

    await page.getByRole('button', { name: 'Giờ', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Giờ', exact: true })).toHaveAttribute('aria-pressed', 'true')

    const out = await computedOf(day)
    expect(out.duration).toBe('0.15s')
    expect(out.timing).toMatch(/^cubic-bezier\(0\.4, 0, 1, 1\)/)
    const inn = await computedOf(hour)
    expect(inn.duration).toBe('0.2s')
    expect(inn.timing).toMatch(/^cubic-bezier\(0\.2, 0, 0, 1\)/)

    await expect.poll(async () => Number((await computedOf(day)).opacity)).toBeCloseTo(0, 1)
    await expect.poll(async () => Number((await computedOf(hour)).opacity)).toBeCloseTo(1, 1)
  })

  test('site-analytics.p2.motion-switch reduced: with reduce the switch moves nothing and the new view shows at once', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const mock = await mockStats(page)
    mock.siteP2 = true
    await openOverview(page)
    const ids = ['overview-body', 'overview-chart', 'overview-chart-hour', ...P2_PANELS]
    // Scroll the toggle into view first: the click would otherwise scroll the page and shift every box.
    await page.getByRole('button', { name: 'Giờ', exact: true }).scrollIntoViewIfNeeded()
    const before = await boxesOf(page, ids)

    await page.getByRole('button', { name: 'Giờ', exact: true }).click()
    await expect.poll(async () => Number((await computedOf(page.getByTestId('overview-chart-hour'))).opacity)).toBeCloseTo(1, 1)
    expect(maxDurationMs((await computedOf(page.getByTestId('overview-chart'))).duration)).toBeLessThanOrEqual(150)
    expect(maxDurationMs((await computedOf(page.getByTestId('overview-chart-hour'))).duration)).toBeLessThanOrEqual(150)
    expect(Number((await computedOf(page.getByTestId('overview-chart'))).opacity)).toBeCloseTo(0, 1)

    expect(await boxesOf(page, ids)).toEqual(before)
    expect(await movingIn(page.getByTestId('overview'))).toEqual([])
  })

  test('site-analytics.p2.motion-switch interrupt: Giờ then Ngày at once ends on the day chart', async ({ page }) => {
    const mock = await mockStats(page)
    mock.siteP2 = true
    await openOverview(page)

    await page.getByRole('button', { name: 'Giờ', exact: true }).click()
    await page.getByRole('button', { name: 'Ngày', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Ngày', exact: true })).toHaveAttribute('aria-pressed', 'true')

    const day = page.getByTestId('overview-chart')
    const hour = page.getByTestId('overview-chart-hour')
    await expect.poll(async () => Number((await computedOf(day)).opacity)).toBeCloseTo(1, 1)
    await expect.poll(async () => Number((await computedOf(hour)).opacity)).toBeCloseTo(0, 1)
    await expect(hour).toHaveAttribute('aria-hidden', 'true')
    await expect(day).not.toHaveAttribute('aria-hidden')
  })

  test('site-analytics.p2.motion-sort: a header click reorders the rows at once and no row slot moves, with or without reduced motion', async ({
    page,
  }) => {
    const mock = await mockStats(page)
    mock.siteP2 = true
    await openOverview(page)
    const table = page.getByTestId('books-table')
    const titles = () => table.locator('tbody tr td:first-child').allTextContents()
    // Default sort is Mở desc: pham-nhan-tu-tien (1.200 opens) first.
    await expect.poll(async () => (await titles())[0]).toBe('khác (pham-nhan-tu-tien)')

    for (const [mode, header, first] of [
      ['no-preference', 'Xem', 'khác (sach-mau)'],
      ['reduce', 'Tải', 'khác (pham-nhan-tu-tien)'],
    ] as const) {
      await page.emulateMedia({ reducedMotion: mode })
      // Scroll the header into view first so the click does not scroll the page during sampling.
      await table.getByRole('button', { name: `Sắp xếp theo ${header}`, exact: true }).scrollIntoViewIfNeeded()
      // Sample the row slots (relative to the tbody, so page scroll cannot count) and their transforms
      // for 300 ms, starting before the click.
      const sampled = page.evaluate(
        () =>
          new Promise<{ tops: string[]; transforms: string[] }>((resolve) => {
            const body = () => document.querySelector<HTMLElement>('[data-testid="books-table"] tbody')!
            const rows = () => Array.from(body().querySelectorAll<HTMLElement>('tr'))
            const out = { tops: [] as string[], transforms: [] as string[] }
            const start = performance.now()
            const frame = () => {
              const current = rows()
              const origin = body().getBoundingClientRect().top
              out.tops.push(current.map((r) => (r.getBoundingClientRect().top - origin).toFixed(2)).join(','))
              for (const r of current) out.transforms.push(getComputedStyle(r).transform)
              if (performance.now() - start < 300) requestAnimationFrame(frame)
              else resolve(out)
            }
            frame()
          }),
      )
      await table.getByRole('button', { name: `Sắp xếp theo ${header}`, exact: true }).click()
      await expect.poll(async () => (await titles())[0]).toBe(first)
      const samples = await sampled
      // A wrapped title makes a row taller, so the jump itself changes offsets; what must not happen is
      // an animated walk: the offsets change at most once across all sampled frames (no intermediate state).
      const jumps = samples.tops.slice(1).filter((t, i) => t !== samples.tops[i]).length
      expect(jumps, `row order changed in ${jumps} steps (${mode})`).toBeLessThanOrEqual(1)
      expect(samples.transforms.every((t) => t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)')).toBe(true)
      // M9: the rows themselves declare no transition, so a later change cannot make them glide.
      const rowTransitions = await table
        .locator('tbody tr')
        .evaluateAll((rows) => rows.map((r) => getComputedStyle(r).transitionDuration))
      expect(rowTransitions.every((d) => d.split(',').every((x) => parseFloat(x) < 0.001))).toBe(true)
    }
  })

  test('site-analytics.p2.motion-sort interrupt: three header clicks in a row end on the last header and its order', async ({
    page,
  }) => {
    const mock = await mockStats(page)
    mock.siteP2 = true
    await openOverview(page)
    const table = page.getByTestId('books-table')

    await table.getByRole('button', { name: 'Sắp xếp theo Xem', exact: true }).click()
    await table.getByRole('button', { name: 'Sắp xếp theo Xem', exact: true }).click()
    await table.getByRole('button', { name: 'Sắp xếp theo Tải', exact: true }).click()

    await expect(table.locator('th[aria-sort]')).toHaveCount(1)
    await expect(table.locator('th[aria-sort="descending"]').filter({ hasText: 'Tải' })).toHaveCount(1)
    await expect(table.locator('tbody tr td:first-child').first()).toHaveText('khác (pham-nhan-tu-tien)')

    // Nothing flips back after the last click has settled.
    await page.evaluate(() => new Promise<void>((r) => setTimeout(r, 300)))
    await expect(table.locator('th[aria-sort="descending"]').filter({ hasText: 'Tải' })).toHaveCount(1)
    await expect(table.locator('tbody tr td:first-child').first()).toHaveText('khác (pham-nhan-tu-tien)')
  })
})
