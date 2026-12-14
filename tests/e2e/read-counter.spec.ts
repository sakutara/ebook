import { expect, test, type Locator, type Page } from '@playwright/test'
import { epubPath, makeLibrary, mockR2, type MockCounts } from './r2-mock'
import { marker, tapRead, waitForReady } from './reader-helpers'

const HOT = 'Truyện hot'
const DPK_ID = 'dau-pha-thuong-khung'

/** Reads per book, all distinct so the order is unambiguous. Twelve books, ten shown in the hot row. */
const COUNTS: MockCounts = {
  'truyen-so-1': 120,
  'truyen-so-2': 950,
  'truyen-so-3': 40,
  'truyen-so-4': 610,
  'truyen-so-5': 15,
  'truyen-so-6': 300,
  'truyen-so-7': 88,
  'truyen-so-8': 430,
  'truyen-so-9': 7,
  'truyen-so-10': 201,
  'truyen-so-11': 66,
  [DPK_ID]: 720,
}

/** Ids of the counted books, highest first. */
const RANKED_IDS = Object.entries(COUNTS)
  .sort((a, b) => b[1] - a[1])
  .map(([id]) => id)

/** Title to id for the mock library, to map the cards on screen back to their counts. */
const ID_OF_TITLE = new Map(makeLibrary(120).map((b) => [b.title, b.id]))

function card(page: Page, title: string): Locator {
  return page.getByRole('article', { name: title, exact: true })
}

function hotRow(page: Page): Locator {
  return page.getByRole('region', { name: HOT, exact: true })
}

/** Book ids of the hot row items, in DOM order. */
async function hotIds(page: Page): Promise<string[]> {
  return hotRow(page)
    .locator('button[data-book-id]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-book-id') ?? ''))
}

/** Titles of the main grid cards, in DOM order. */
async function gridTitles(page: Page): Promise<string[]> {
  return page.locator('article').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''))
}

/** Below xl the filters live in a drawer; open it when the toggle is shown. */
async function openFilters(page: Page): Promise<void> {
  const toggle = page.getByRole('button', { name: 'Mở bộ lọc' })
  if (await toggle.isVisible()) await toggle.click()
}

async function noHorizontalOverflow(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
}

test('library.read-count.layout.narrow / library.read-count.layout.wide: count lines and the hot row show with no horizontal page overflow', async ({ page, context }) => {
  await mockR2(context, { books: makeLibrary(30), counts: COUNTS })
  await page.goto('./')

  // Hot books are listed only in the hot row; Truyện số 5 (15) is just outside the top 10.
  await expect(card(page, 'Truyện số 2')).toHaveCount(0)
  await expect(card(page, 'Truyện số 5').getByText('15 lượt đọc')).toBeVisible()
  await expect(hotRow(page)).toBeVisible()
  await expect(hotRow(page).getByRole('button', { name: 'Hạng 1: Truyện số 2, 950 lượt đọc' })).toBeVisible()
  expect(await noHorizontalOverflow(page)).toBe(true)
})

test('library.hot.filter: a genre filter limits the hot row to the filtered books, ranked by count; list totals are unchanged', async ({ page, context }) => {
  await mockR2(context, { books: makeLibrary(30), counts: COUNTS })
  await page.goto('./')
  await expect(hotRow(page)).toBeVisible()
  await openFilters(page)
  await page.getByRole('button', { name: 'Thể loại' }).click()

  await page.getByRole('radio', { name: /^Tiên hiệp \d+$/ }).click()
  await expect(page.getByRole('article')).toHaveCount(6)

  // Tiên hiệp in the mock is truyen-so-1, 4, 7, 10, ...; of those, 1, 4, 7 and 10 have counts.
  expect(await hotIds(page)).toEqual(['truyen-so-4', 'truyen-so-10', 'truyen-so-1', 'truyen-so-7'])
})

test('library.sort.reads: "Đọc nhiều" orders the main list by count, highest first, and restarts at 50', async ({ page, context }) => {
  await mockR2(context, { books: makeLibrary(120), counts: COUNTS })
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Tất cả truyện (111)' })).toBeVisible()

  // Load the second page first so the restart to 50 is observable.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect(page.locator('article')).toHaveCount(100)

  await openFilters(page)
  await page.getByRole('radio', { name: 'Đọc nhiều', exact: true }).click()
  await expect(page.locator('article')).toHaveCount(50)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)

  const ids = (await gridTitles(page)).map((t) => ID_OF_TITLE.get(t) ?? t)
  // The ten hottest books are in the hot row only; the other counted books lead the list in count order.
  expect(ids.slice(0, RANKED_IDS.length - 10)).toEqual(RANKED_IDS.slice(10))
  for (const id of RANKED_IDS.slice(0, 10)) expect(ids).not.toContain(id)
})

test('library.read-count.offline: stored counts show on the cards and in the hot row after an offline reload', async ({ page, context }) => {
  await mockR2(context, { books: makeLibrary(30), counts: COUNTS })
  // The first load installs the service worker; the reload is the first one it controls.
  await page.goto('./')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await expect(card(page, 'Truyện số 5').getByText('15 lượt đọc')).toBeVisible()
  await expect(hotRow(page)).toBeVisible()
  await page.waitForLoadState('networkidle')

  await context.setOffline(true)
  await page.reload()
  await expect(card(page, 'Truyện số 5').getByText('15 lượt đọc')).toBeVisible()
  await expect(hotRow(page).getByRole('button', { name: 'Hạng 1: Truyện số 2, 950 lượt đọc' })).toBeVisible()
})

test('library.read-count.download: a counted download sends r=1 and the card shows the count plus one at once', async ({ page, context }) => {
  const r2 = await mockR2(context, { books: makeLibrary(30), counts: COUNTS })
  await page.goto('./')
  const c = card(page, 'Truyện số 5')
  await expect(c.getByText('15 lượt đọc')).toBeVisible()

  await c.locator('[data-cover]').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Tải tệp EPUB về máy' }).click()

  await expect(c.getByText('16 lượt đọc')).toBeVisible()
  const counted = r2.requests.filter((u) => {
    const url = new URL(u)
    return url.pathname === epubPath('truyen-so-5') && url.searchParams.get('r') === '1'
  })
  expect(counted).toHaveLength(1)
  expect(r2.requests.filter((u) => new URL(u).searchParams.get('r') === '1')).toHaveLength(1)
})

test('library.read-count.unavailable: with counts.json answering 503 the library, reading and downloading still work', async ({ page, context }) => {
  const r2 = await mockR2(context, { books: makeLibrary(30), counts: 'unavailable' })
  await page.goto('./')

  const c = card(page, 'Truyện số 2')
  await expect(c).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Tất cả truyện (31)' })).toBeVisible()
  await expect(page.getByText(/lượt đọc/)).toHaveCount(0)
  await expect(hotRow(page)).toHaveCount(0)
  expect(r2.count('/counts.json')).toBeGreaterThan(0)

  await c.locator('[data-cover]').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Tải tệp EPUB về máy' }).click()
  await expect(c.getByRole('img', { name: 'Đã lưu' })).toBeVisible()
  expect(r2.count(epubPath('truyen-so-2'))).toBe(1)

  await tapRead(page, c)
  await expect(page).toHaveURL(/#\/read\/truyen-so-2$/)
  await waitForReady(page)
  await expect.poll(() => marker(page)).not.toBeNull()
})

test('app-shell.robots: /robots.txt is served with User-agent * and Allow /', async ({ request }) => {
  const res = await request.get('/robots.txt')
  expect(res.status()).toBe(200)
  const body = await res.text()
  expect(body).toMatch(/^User-agent:\s*\*$/m)
  expect(body).toMatch(/^Allow:\s*\/$/m)
})

test.describe('library.motion.M1 (motion)', () => {
  test('library.motion.M1: the hot row scrolls sideways with scroll-snap-x', async ({ page, context }) => {
    await mockR2(context, { books: makeLibrary(30), counts: COUNTS })
    await page.goto('./')
    await expect(hotRow(page)).toBeVisible()
    await checkHotRowScrolls(page)
  })

  test.describe('reduced motion', () => {
    test.use({ reducedMotion: 'reduce' })

    test('library.motion.M1: with reduced motion the hot row still scrolls sideways with scroll-snap-x', async ({ page, context }) => {
      await mockR2(context, { books: makeLibrary(30), counts: COUNTS })
      await page.goto('./')
      await expect(hotRow(page)).toBeVisible()
      expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true)
      await checkHotRowScrolls(page)
    })
  })
})

/** Shared M1 checks: snap-x on the row, snap-start on items, a real overflow, and a wheel scroll that moves it. */
async function checkHotRowScrolls(page: Page): Promise<void> {
  const list = hotRow(page).locator('ul')
  const style = await list.evaluate((el) => {
    const first = el.querySelector('li') as HTMLElement | null
    return {
      snapType: getComputedStyle(el).scrollSnapType,
      itemAlign: first ? getComputedStyle(first).scrollSnapAlign : '',
      overflows: el.scrollWidth > el.clientWidth,
    }
  })
  expect(style.snapType).toMatch(/^x\b/)
  expect(style.itemAlign).toBe('start')
  expect(style.overflows).toBe(true)

  await list.hover()
  await page.mouse.wheel(600, 0)
  await expect.poll(() => list.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
  expect(await list.evaluate((el) => el.scrollLeft + el.clientWidth < el.scrollWidth)).toBe(true)
  expect(await noHorizontalOverflow(page)).toBe(true)
}
