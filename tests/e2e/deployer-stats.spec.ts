import { expect, test, type Page, type Route } from '@playwright/test'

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
}

/** Mock of the Worker on https://r2.test: connection check plus `GET /admin/listen-stats`. */
async function mockStats(page: Page): Promise<StatsMock> {
  const mock: StatsMock = {
    requests: [],
    answer: { status: 200, body: undefined },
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
    return reply(route, 404)
  })

  return mock
}

/** Stats body for the requested window, echoing from/to like the Worker does. */
function statsBody(from: string | null, to: string | null, rows = ROWS) {
  return { from: from ?? daysBefore(TODAY, 29), to: to ?? TODAY, rows }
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
    expect(mock.requests.at(-1)).toEqual({ from: daysBefore(TODAY, 6), to: TODAY })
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
    await expect(page.getByRole('button', { name: 'Xem' })).toBeDisabled()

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
})
