import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { mockR2, type R2MockController } from './r2-mock'
import { BOOK_ID, TITLE, openFromLibrary, overlaySettled, showChrome, waitForReady } from './reader-helpers'

const FILES = [{ id: BOOK_ID, title: TITLE, fixture: 'book-v1.epub' }]

test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } })

/** A catalog the owner could publish: one narrator from the vendored presets. */
const catalog = (rollout?: 'beta' | 'on') => ({
  version: 1,
  updatedAt: '2026-12-01T00:00:00.000Z',
  model: 'vieneu-v3-turbo',
  ...(rollout ? { rollout } : {}),
  voices: [{ id: 'thien-minh', preset: 'Thiện Minh', gender: 'male', age: 'young', roles: ['narrator'] }],
  narrators: { default: 'thien-minh', genres: {} },
})

const card = (page: Page): Locator => page.getByRole('group', { name: 'Giọng đọc chất lượng cao' })

async function setup(context: BrowserContext, voiceCatalog?: unknown): Promise<R2MockController> {
  const r2 = await mockR2(context, { books: FILES })
  if (voiceCatalog !== undefined) r2.setVoiceCatalog(voiceCatalog)
  return r2
}

/** Settings page; `beta` opens it with the beta link (the flag is stored, the parameter removed). */
async function openSettings(page: Page, beta = false): Promise<void> {
  await page.goto(beta ? '/?hq-beta=1' : '/')
  await page.getByRole('link', { name: 'Cài đặt' }).filter({ visible: true }).click()
  await expect(page.getByRole('heading', { name: 'Cài đặt' }).first()).toBeVisible()
}

/** Offer -> download (one pack request cut once) -> resume -> ready. */
async function downloadWithCut(page: Page): Promise<void> {
  let cut = 0
  await page.route('https://r2.test/tts/vieneu-v1/**', async (route) => {
    if (route.request().url().endsWith('vieneu_backbone_shared.data') && cut === 0) {
      cut++
      await route.abort('connectionreset')
      return
    }
    await route.fallback()
  })
  const c = card(page)
  await c.getByRole('button', { name: 'Tải ngay' }).click()
  await expect(c.getByText(/Cần mạng để tải/)).toBeVisible({ timeout: 30000 })
  expect(cut).toBe(1)
  await c.getByRole('button', { name: 'Tiếp tục tải' }).click()
  await expect(c.getByText(/Đã sẵn sàng/)).toBeVisible({ timeout: 30000 })
}

/** Makes the stored catalog look older than its freshness window (no sleeping). */
async function ageCatalog(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<boolean>((resolve) => {
            const open = indexedDB.open('ebook')
            open.onerror = () => resolve(false)
            open.onsuccess = () => {
              const idb = open.result
              const get = idb.transaction('settings').objectStore('settings').get('tts.voiceCatalog')
              get.onsuccess = () => {
                idb.close()
                resolve(Boolean(get.result))
              }
              get.onerror = () => {
                idb.close()
                resolve(false)
              }
            }
          }),
      ),
    )
    .toBe(true)
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('ebook')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const idb = open.result
          const store = idb.transaction('settings', 'readwrite').objectStore('settings')
          const get = store.get('tts.voiceCatalog')
          get.onsuccess = () => {
            const row = get.result as { value: { fetchedAt: number } } | undefined
            if (!row) return reject(new Error('no stored catalog'))
            row.value.fetchedAt = 0
            store.put(row).onsuccess = () => {
              idb.close()
              resolve()
            }
          }
        }
      }),
  )
}

test.describe('hq voice', () => {
  test.setTimeout(90000)

  test('audiobook.hq.offer: beta device sees the offer with size and Wi-Fi advice', async ({ page, context }) => {
    await setup(context)
    await openSettings(page, true)
    const c = card(page)
    await expect(c.getByText(/Tải một lần/)).toBeVisible()
    await expect(c.getByRole('button', { name: 'Tải ngay' })).toBeVisible()
    await expect(c.getByRole('button', { name: 'Để sau' })).toBeVisible()
  })

  test('audiobook.hq.download: cut mid-way, resume, then ready', async ({ page, context }) => {
    await setup(context)
    await openSettings(page, true)
    await downloadWithCut(page)
    await expect(card(page).getByRole('button', { name: 'Xoá' })).toBeVisible()
  })

  test('audiobook.hq.offline: with the pack ready and no network, Turbo reads the book', async ({ page, context }) => {
    await setup(context)
    await openFromLibrary(page)
    await waitForReady(page)
    await page.evaluate(() => navigator.serviceWorker.ready)
    await openSettings(page, true)
    await downloadWithCut(page)
    await context.setOffline(true)
    await page.reload()
    await page.getByRole('link', { name: 'Cài đặt' }).filter({ visible: true }).click()
    await expect(card(page).getByText(/Đã sẵn sàng/)).toBeVisible()
    await expect(card(page).getByRole('button', { name: 'Tải ngay' })).toHaveCount(0)

    await page.goto('/')
    await openFromLibrary(page)
    await waitForReady(page)
    await showChrome(page)
    await page.getByRole('button', { name: 'Nghe từ trang này' }).click()
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __fakeVieneu?: { voices: string[] } }).__fakeVieneu?.voices.length ?? 0), { timeout: 30000 })
      .toBeGreaterThan(0)
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __ttsPlayed?: number[] }).__ttsPlayed?.length ?? 0), { timeout: 30000 })
      .toBeGreaterThan(1)
  })

  test('audiobook.hq.delete: removing the pack asks first, then the offer comes back', async ({ page, context }) => {
    await setup(context)
    await openSettings(page, true)
    await downloadWithCut(page)
    const c = card(page)
    await c.getByRole('button', { name: 'Xoá' }).click()
    await expect(c.getByText(/Sẽ dùng giọng dự phòng/)).toBeVisible()
    await c.getByRole('button', { name: 'Xoá', exact: true }).click()
    await expect(c.getByRole('button', { name: 'Tải ngay' })).toBeVisible()
  })

  test('audiobook.rollout.beta: beta hides the offer unless ?hq-beta=1', async ({ page, context }) => {
    await setup(context, catalog('beta'))
    await openSettings(page)
    await expect(page.getByRole('heading', { name: 'Âm thanh' }).or(page.getByText('Giọng đọc').first()).first()).toBeVisible()
    await expect(card(page)).toHaveCount(0)
    await openSettings(page, true)
    await expect(card(page).getByRole('button', { name: 'Tải ngay' })).toBeVisible()
  })

  test('audiobook.rollout.flag: the beta flag is kept without the parameter', async ({ page, context }) => {
    await setup(context)
    await page.goto('/?hq-beta=1')
    await expect(page).not.toHaveURL(/hq-beta/)
    await openSettings(page)
    await expect(card(page).getByRole('button', { name: 'Tải ngay' })).toBeVisible()
  })

  test('audiobook.catalog.builtin: no catalog on R2 uses the built-in (beta)', async ({ page, context }) => {
    await setup(context)
    await openSettings(page)
    await expect(card(page)).toHaveCount(0)
    await openSettings(page, true)
    await expect(card(page).getByRole('button', { name: 'Tải ngay' })).toBeVisible()
  })

  test('audiobook.rollout.on: an R2 catalog with rollout on shows the offer without the beta link', async ({ page, context }) => {
    await setup(context, catalog('on'))
    await openSettings(page)
    await expect(card(page).getByRole('button', { name: 'Tải ngay' })).toBeVisible()
  })

  test('audiobook.catalog.refresh: a changed catalog is picked up after the freshness window', async ({ page, context }) => {
    const r2 = await setup(context, catalog('beta'))
    await openSettings(page)
    await expect(page.getByText('Giọng đọc').first()).toBeVisible()
    await expect(card(page)).toHaveCount(0)
    r2.setVoiceCatalog(catalog('on'))
    await ageCatalog(page)
    await page.reload()
    await page.getByRole('link', { name: 'Cài đặt' }).filter({ visible: true }).click()
    await expect(card(page).getByRole('button', { name: 'Tải ngay' })).toBeVisible()
  })

  test('audiobook.hq.layout.narrow / audiobook.hq.layout.wide: the card fits and buttons are touchable', async ({ page, context }, info) => {
    await setup(context)
    await openSettings(page, true)
    const c = card(page)
    await expect(c.getByRole('button', { name: 'Tải ngay' })).toBeVisible()
    await page.screenshot({ path: info.outputPath('offer.png') })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    for (const name of ['Tải ngay', 'Để sau']) {
      const box = await c.getByRole('button', { name }).boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    }
    const cb = await c.boundingBox()
    expect((cb?.x ?? 0) + (cb?.width ?? 0)).toBeLessThanOrEqual(page.viewportSize()!.width)
    await overlaySettled(page)
  })
})
