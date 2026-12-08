import { expect, test, type Page } from '@playwright/test'
import { mockR2, type R2MockController } from './r2-mock'
import { BOOK_ID, TITLE, bookCard, openFromLibrary, waitForReady } from './reader-helpers'

const CACHED = { id: BOOK_ID, title: TITLE, fixture: 'book-v1.epub' }

interface Tally {
  v: number
  counts: { day: string; event: string; book: string; dim: string; n: number }[]
}

/** Today's date in Vietnam (UTC+7), as the app's vnDay computes it. Not asserted as a literal. */
function vnToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

/** Rows left in the app's siteQueue store. */
async function siteQueueCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('ebook')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const req = db.transaction('siteQueue', 'readonly').objectStore('siteQueue').count()
          req.onsuccess = () => {
            db.close()
            resolve(req.result)
          }
          req.onerror = () => reject(req.error)
        }
      }),
  )
}

/** Opens the app once so its database and service worker exist; waits for the library heading. */
async function openApp(page: Page): Promise<void> {
  await page.goto('./')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
}

function parseTally(r2: R2MockController, index: number): Tally {
  return JSON.parse(r2.tallies[index].body) as Tally
}

test.describe('site analytics', () => {
  test('site-analytics.flush.online: app start online sends one text/plain POST /tally with pv library and user.active, then the rows leave the queue', async ({ page, context }) => {
    const r2 = await mockR2(context, { books: [], tally: 'ok' })
    await openApp(page)

    await expect.poll(() => r2.tallies.length, { timeout: 15000 }).toBeGreaterThanOrEqual(1)
    await page.waitForTimeout(500)
    expect(r2.tallies.length).toBe(1)
    expect(r2.count('/tally')).toBe(1)
    expect(r2.tallies[0].contentType.startsWith('text/plain')).toBe(true)

    const wire = parseTally(r2, 0)
    expect(wire.v).toBe(1)
    const today = vnToday()
    expect(wire.counts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ day: today, event: 'pv', book: '', dim: 'library', n: 1 }),
        expect.objectContaining({ day: today, event: 'user.active', book: '', dim: '', n: 1 }),
        expect.objectContaining({ day: today, event: 'pv.hour', book: '', dim: expect.stringMatching(/^\d{2}$/), n: 1 }),
      ]),
    )
    await expect.poll(() => siteQueueCount(page)).toBe(0)
  })

  test('site-analytics.flush.online: offline start sends nothing and keeps the rows; going online sends them', async ({ page, context }) => {
    const r2 = await mockR2(context, { books: [], tally: 'ok' })
    await openApp(page)
    await expect.poll(() => r2.tallies.length, { timeout: 15000 }).toBeGreaterThanOrEqual(1)
    await expect.poll(() => siteQueueCount(page)).toBe(0)
    const sentOnline = r2.tallies.length

    await context.setOffline(true)
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect.poll(() => siteQueueCount(page), { timeout: 15000 }).toBeGreaterThan(0)
    await page.waitForTimeout(500)
    expect(r2.tallies.length).toBe(sentOnline)

    await context.setOffline(false)
    // The browser fires `online` when the network returns; dispatched here so the test does not depend on that timing.
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect.poll(() => r2.tallies.length, { timeout: 15000 }).toBeGreaterThan(sentOnline)
    const wire = parseTally(r2, sentOnline)
    expect(wire.counts).toEqual(
      expect.arrayContaining([expect.objectContaining({ event: 'pv', dim: 'library', day: vnToday() })]),
    )
    await expect.poll(() => siteQueueCount(page)).toBe(0)
  })

  test('site-analytics.no-public-ui: with rows queued and /tally answering 503, library and reader screens show no statistics', async ({ page, context }) => {
    const r2 = await mockR2(context, { books: [CACHED], tally: 'unavailable' })
    await openApp(page)
    await expect(bookCard(page)).toBeVisible()

    // Rows are really queued (the 503 keeps them), so the screens are checked with pending stats.
    await expect.poll(() => siteQueueCount(page), { timeout: 15000 }).toBeGreaterThan(0)
    expect(r2.count('/tally')).toBeGreaterThanOrEqual(1)

    const libraryText = await page.locator('body').innerText()
    expect(libraryText).not.toMatch(/thống kê|tally|lượt xem|người dùng/i)
    await expect(page.getByText(/thống kê/i)).toHaveCount(0)

    await openFromLibrary(page, bookCard(page), CACHED.id)
    await waitForReady(page)
    const readerText = await page.locator('body').innerText()
    expect(readerText).not.toMatch(/thống kê|tally|lượt xem|người dùng/i)
    await expect(page.getByText(/thống kê/i)).toHaveCount(0)
  })

  test('site-analytics.p2.search-zero: a settled missing-title search posts one search and one search.zero with the guarded term', async ({ page, context }) => {
    const r2 = await mockR2(context, { books: [CACHED], tally: 'ok' })
    await openApp(page)
    await expect(bookCard(page)).toBeVisible()
    await expect.poll(() => siteQueueCount(page), { timeout: 15000 }).toBe(0)

    const before = r2.tallies.length
    await searchFor(page, 'tiên nghịch')
    await page.waitForTimeout(SETTLE_WAIT_MS)
    await flushNow(page)
    await expect.poll(() => r2.tallies.length, { timeout: 15000 }).toBeGreaterThan(before)

    const posted = postedCounts(r2, before)
    expect(sumN(posted, 'search')).toBe(1)
    expect(posted.filter((c) => c.event === 'search.zero')).toEqual([
      expect.objectContaining({ event: 'search.zero', book: '', dim: 'tiên nghịch', n: 1 }),
    ])
    await expect.poll(() => siteQueueCount(page)).toBe(0)
    await expectNoStatsText(page)
  })

  test('site-analytics.p2.search-zero: a phone-like or 3+ digit missing query sends search.zero with dim empty', async ({ page, context }) => {
    const r2 = await mockR2(context, { books: [CACHED], tally: 'ok' })
    await openApp(page)
    await expect(bookCard(page)).toBeVisible()
    await expect.poll(() => siteQueueCount(page), { timeout: 15000 }).toBe(0)

    for (const query of ['0912 345 678', 'chương 123']) {
      const before = r2.tallies.length
      await searchFor(page, query)
      await page.waitForTimeout(SETTLE_WAIT_MS)
      await flushNow(page)
      await expect.poll(() => r2.tallies.length, { timeout: 15000 }).toBeGreaterThan(before)
      const zero = postedCounts(r2, before).filter((c) => c.event === 'search.zero')
      expect(zero).toEqual([expect.objectContaining({ event: 'search.zero', dim: '', n: 1 })])
    }
  })

  test('site-analytics.p2.search-settle: two settled queries count search 2 and each zero term once', async ({ page, context }) => {
    const r2 = await mockR2(context, { books: [CACHED], tally: 'ok' })
    await openApp(page)
    await expect(bookCard(page)).toBeVisible()
    await expect.poll(() => siteQueueCount(page), { timeout: 15000 }).toBe(0)

    const before = r2.tallies.length
    await searchFor(page, 'tiên')
    await page.waitForTimeout(SETTLE_WAIT_MS)
    await searchFor(page, 'tiên nghịch')
    await page.waitForTimeout(SETTLE_WAIT_MS)
    await flushNow(page)
    await expect.poll(() => r2.tallies.length, { timeout: 15000 }).toBeGreaterThan(before)

    const posted = postedCounts(r2, before)
    expect(sumN(posted, 'search')).toBe(2)
    expect(posted.filter((c) => c.event === 'search.zero').map((c) => c.dim).sort()).toEqual(['tiên', 'tiên nghịch'])
  })

  test('site-analytics.p2.search-zero: an existing-title search sends search and no search.zero', async ({ page, context }) => {
    const r2 = await mockR2(context, { books: [CACHED], tally: 'ok' })
    await openApp(page)
    await expect(bookCard(page)).toBeVisible()
    await expect.poll(() => siteQueueCount(page), { timeout: 15000 }).toBe(0)

    const before = r2.tallies.length
    await searchFor(page, 'Sách Mẫu')
    await page.waitForTimeout(SETTLE_WAIT_MS)
    await flushNow(page)
    await expect.poll(() => r2.tallies.length, { timeout: 15000 }).toBeGreaterThan(before)

    const posted = postedCounts(r2, before)
    expect(sumN(posted, 'search')).toBe(1)
    expect(posted.some((c) => c.event === 'search.zero')).toBe(false)
  })

  test('site-analytics.p2.search-settle: typing then clearing inside the settle window sends nothing', async ({ page, context }) => {
    const r2 = await mockR2(context, { books: [CACHED], tally: 'ok' })
    await openApp(page)
    await expect(bookCard(page)).toBeVisible()
    await expect.poll(() => siteQueueCount(page), { timeout: 15000 }).toBe(0)

    const before = r2.tallies.length
    await searchFor(page, 'tiên nghịch')
    await page.waitForTimeout(300)
    await searchFor(page, '')
    await page.waitForTimeout(SETTLE_WAIT_MS)
    await flushNow(page)
    await page.waitForTimeout(500)
    expect(postedCounts(r2, before).filter((c) => c.event.startsWith('search'))).toEqual([])
    await expectNoStatsText(page)
  })
})

/** Types into the library search field (replaces its text, one input event). */
async function searchFor(page: Page, text: string): Promise<void> {
  await page.getByRole('searchbox', { name: 'Tìm truyện' }).fill(text)
}

/** `online` is dispatched so the queue flushes now instead of on the 5-minute tick. */
async function flushNow(page: Page): Promise<void> {
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
}

/** Counts in the POST /tally bodies from index `from` on. */
function postedCounts(r2: R2MockController, from: number): Tally['counts'] {
  return r2.tallies.slice(from).flatMap((_, i) => parseTally(r2, from + i).counts)
}

function sumN(counts: Tally['counts'], event: string): number {
  return counts.filter((c) => c.event === event).reduce((total, c) => total + c.n, 0)
}

/** The library shows no statistics text, whatever is queued. */
async function expectNoStatsText(page: Page): Promise<void> {
  const text = await page.locator('body').innerText()
  expect(text).not.toMatch(/thống kê|tally|lượt xem|người dùng|search\.zero/i)
}

/** Wait after typing: the settle window is 1 500 ms, plus the 150 ms field debounce, with margin. */
const SETTLE_WAIT_MS = 2500
