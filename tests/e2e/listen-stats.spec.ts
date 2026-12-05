import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test'
import { mockR2 } from './r2-mock'
import { BOOK_ID, TITLE, bookCard, openFromLibrary, waitForReady } from './reader-helpers'

const LISTENS = 'https://r2.test/listens'
const CORS = { 'Access-Control-Allow-Origin': '*' }
const CACHED = { id: BOOK_ID, title: TITLE, fixture: 'book-v1.epub' }

interface Sent {
  method: string
  contentType: string
  body: string
}

/** Answers every /listens request with `status` and records it. Registered after mockR2 so it wins. */
async function mockListens(context: BrowserContext, status = 200): Promise<Sent[]> {
  const sent: Sent[] = []
  await context.route(LISTENS, async (route: Route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') {
      await route.fulfill({
        status: 204,
        headers: { ...CORS, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type' },
      })
      return
    }
    sent.push({
      method: req.method(),
      contentType: req.headers()['content-type'] ?? '',
      body: req.postData() ?? '',
    })
    await route.fulfill({
      status,
      headers: CORS,
      contentType: 'application/json',
      body: status === 200 ? JSON.stringify({ accepted: 1, rejected: 0 }) : JSON.stringify({ error: 'unavailable' }),
    })
  })
  return sent
}

/** Adds one listenQueue row (today, device-local) to the app's Dexie database. The app must have created it already. */
async function seedQueue(page: Page, count = 1): Promise<void> {
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve, reject) => {
        const pad = (x: number) => String(x).padStart(2, '0')
        const d = new Date()
        const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
        const open = indexedDB.open('ebook')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction('listenQueue', 'readwrite')
          const store = tx.objectStore('listenQueue')
          for (let i = 0; i < n; i++) {
            store.add({
              book: 'sach-mau',
              day,
              engine: 'tinyvoca',
              minutes: 12,
              music: true,
              jingle: false,
              createdAt: Date.now(),
            })
          }
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      }),
    count,
  )
}

async function queueCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('ebook')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const req = db.transaction('listenQueue', 'readonly').objectStore('listenQueue').count()
          req.onsuccess = () => {
            db.close()
            resolve(req.result)
          }
          req.onerror = () => reject(req.error)
        }
      }),
  )
}

const badge = (page: Page) => page.getByRole('status', { name: 'Sync status' })

/** Opens the app once so its database exists. */
async function openApp(page: Page): Promise<void> {
  await page.goto('./')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
}

test.describe('listen stats', () => {
  test('listen-stats.flush.online: a queued row is sent once as text/plain on app start and then removed', async ({ page, context }) => {
    await mockR2(context, { books: [] })
    const sent = await mockListens(context, 200)
    await openApp(page)
    await seedQueue(page, 1)
    await page.reload()

    await expect.poll(() => sent.length, { timeout: 15000 }).toBe(1)
    expect(sent[0].method).toBe('POST')
    expect(sent[0].contentType.startsWith('text/plain')).toBe(true)
    const wire = JSON.parse(sent[0].body) as { v: number; sessions: { book: string; minutes: number }[] }
    expect(wire.v).toBe(1)
    expect(wire.sessions).toEqual([expect.objectContaining({ book: 'sach-mau', minutes: 12 })])
    await expect.poll(() => queueCount(page)).toBe(0)
  })

  test('listen-stats.queue.offline-keep: offline start sends nothing and keeps the row; back online sends it', async ({ page, context }) => {
    await mockR2(context, { books: [] })
    const sent = await mockListens(context, 200)
    await openApp(page)
    await seedQueue(page, 1)
    await context.setOffline(true)
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    // The start flush has run by the time the shell is up; a short settle keeps the negative check honest.
    await page.waitForTimeout(500)
    expect(sent.length).toBe(0)
    expect(await queueCount(page)).toBe(1)

    await context.setOffline(false)
    await expect.poll(() => sent.length, { timeout: 15000 }).toBe(1)
    await expect.poll(() => queueCount(page)).toBe(0)
  })

  test('listen-stats.reader.silent: a 503 from /listens shows nothing and the reader still opens', async ({ page, context }) => {
    await mockR2(context, { books: [CACHED] })
    const sent = await mockListens(context, 503)
    await openApp(page)
    const before = await badge(page).textContent()

    await seedQueue(page, 1)
    await page.reload()
    await expect.poll(() => sent.length, { timeout: 15000 }).toBe(1)

    await expect(badge(page)).toHaveText(before ?? '')
    await expect(page.getByRole('alert')).toHaveCount(0)
    // The row stays queued for a later retry.
    expect(await queueCount(page)).toBe(1)

    await openFromLibrary(page, bookCard(page), CACHED.id)
    await waitForReady(page)
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('listen-stats.no-public-ui: the sync badge text is unchanged with rows queued', async ({ page, context }) => {
    await mockR2(context, { books: [] })
    await mockListens(context, 503)
    await openApp(page)
    await context.setOffline(true)
    await page.reload()
    await expect(badge(page)).toContainText('Ngoại tuyến')
    const before = await badge(page).textContent()

    await seedQueue(page, 3)
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await queueCount(page)).toBe(3)
    await expect(badge(page)).toHaveText(before ?? '')
  })
})
