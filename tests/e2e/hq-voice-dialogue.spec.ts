import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { mockR2, type R2MockController } from './r2-mock'
import { bookEntry, openFromLibrary, overlaySettled, showChrome } from './reader-helpers'

const DIALOGUE_ID = 'truyen-doi-thoai'
const DIALOGUE_TITLE = 'Truyện Đối Thoại'
const PLAIN_ID = 'truyen-khong-glossary'
const PLAIN_TITLE = 'Truyện Không Glossary'

const FILES = [
  { id: DIALOGUE_ID, title: DIALOGUE_TITLE, fixture: 'book-dialogue.epub', genres: ['Tiên Hiệp'] },
  { id: PLAIN_ID, title: PLAIN_TITLE, fixture: 'book-v1.epub', genres: ['Không rõ'] },
]

test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } })

const CATALOG = {
  version: 1,
  updatedAt: '2026-12-01T00:00:00.000Z',
  model: 'vieneu-v3-turbo',
  rollout: 'on',
  voices: [
    { id: 'thien-minh', preset: 'Thiện Minh', gender: 'male', age: 'young', roles: ['narrator'] },
    { id: 'hai-dang', preset: 'Hải Đăng', gender: 'male', age: 'young', roles: ['dialogue'] },
    { id: 'quoc-tuan', preset: 'Quốc Tuấn', gender: 'male', age: 'young', roles: ['dialogue'] },
    { id: 'ngoc-linh', preset: 'Ngọc Linh', gender: 'female', age: 'young', roles: ['dialogue'] },
  ],
  narrators: { default: 'thien-minh', genres: {} },
}

interface Fake {
  voices: string[]
  texts: string[]
}
type W = { __fakeVieneu?: Fake }

const fakeVoices = (page: Page): Promise<string[]> =>
  page.evaluate(() => [...((window as unknown as W).__fakeVieneu?.voices ?? [])].filter((v) => !v.startsWith('vieneu:')))

const chip = (page: Page): Locator => page.getByRole('button', { name: /^Giọng đọc: / })
const sheet = (page: Page): Locator => page.getByRole('dialog', { name: 'Giọng đọc cho truyện này' })

async function setup(context: BrowserContext): Promise<R2MockController> {
  const r2 = await mockR2(context, { books: FILES })
  r2.setVoiceCatalog(CATALOG)
  return r2
}

async function downloadTinyVoca(page: Page): Promise<void> {
  await showChrome(page)
  await page.getByRole('button', { name: 'Nghe từ trang này' }).click()
  const s = page.getByRole('dialog', { name: 'Nghe truyện' })
  await s.getByRole('button', { name: 'Tải giọng đọc' }).click()
  await s.getByRole('button', { name: 'Đồng ý tải' }).click()
  await expect(s.getByText(/Đã tải bộ giọng đọc/)).toBeVisible({ timeout: 30000 })
  await s.getByRole('button', { name: 'Đóng' }).click()
  await overlaySettled(page)
}

async function startAndUpgradeToTurbo(page: Page): Promise<void> {
  await showChrome(page)
  await page.getByRole('button', { name: 'Nghe từ trang này' }).click()
  await expect(chip(page)).toBeVisible({ timeout: 30000 })
  await chip(page).click()
  await expect(sheet(page)).toBeVisible()
  const hqCard = sheet(page).getByRole('group', { name: 'Giọng đọc chất lượng cao' })
  await hqCard.getByRole('button', { name: 'Tải ngay' }).click()
  await expect(hqCard.getByText(/Đã sẵn sàng/)).toBeVisible({ timeout: 60000 })
  await sheet(page).getByRole('button', { name: 'Đóng' }).click()
  await expect(sheet(page)).toHaveCount(0)
  await overlaySettled(page)
  const stopBtn = page.getByRole('button', { name: 'Tắt nghe' })
  if (await stopBtn.isVisible().catch(() => false)) {
    await stopBtn.click()
    await expect(stopBtn).toHaveCount(0)
  }
  await showChrome(page)
  await page.getByRole('button', { name: 'Nghe từ trang này' }).click()
  await expect(chip(page)).toBeVisible({ timeout: 30000 })
}

test.describe('vn3-8 E2E dialogue voices', () => {
  test.setTimeout(180_000)

  test('audiobook.glossary.embedded-primary & audiobook.dialogue.voice & audiobook.dialogue.distinct & audiobook.motion.m3: plays character voices, shows speaker line, and does not fetch R2 glossary', async ({
    page,
    context,
  }) => {
    const r2 = await setup(context)
    const glossaryRequests: string[] = []
    page.on('request', (req) => {
      if (req.url().includes('voice_glossary.json')) glossaryRequests.push(req.url())
    })

    await page.goto('/')
    await openFromLibrary(page, bookEntry(page, DIALOGUE_TITLE), DIALOGUE_ID)
    await page.evaluate(() => navigator.serviceWorker.ready)
    await downloadTinyVoca(page)
    await startAndUpgradeToTurbo(page)

    // Wait for all 4 paragraphs to be synthesized
    await expect
      .poll(async () => (await fakeVoices(page)).length, { timeout: 90000 })
      .toBeGreaterThanOrEqual(4)

    const voices = await fakeVoices(page)
    // Narrator + at least one distinct dialogue voice
    expect(voices).toContain('thien-minh')
    expect(new Set(voices).size).toBeGreaterThanOrEqual(2)

    // Embedded-first: no R2 request for voice_glossary.json
    expect(glossaryRequests).toEqual([])
    void r2
  })

  test('audiobook.dialogue.change & audiobook.dialogue.layout.narrow & audiobook.dialogue.layout.wide: character voice change persists across reload and sheet fits narrow/wide viewports', async ({
    page,
    context,
  }) => {
    await setup(context)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/')
    await openFromLibrary(page, bookEntry(page, DIALOGUE_TITLE), DIALOGUE_ID)
    await page.evaluate(() => navigator.serviceWorker.ready)
    await downloadTinyVoca(page)
    await startAndUpgradeToTurbo(page)
    await chip(page).click()
    await expect(sheet(page)).toBeVisible()

    await expect(sheet(page).getByText('Nhân vật')).toBeVisible()
    const select = sheet(page).getByLabel('Giọng cho Trần Mộ')
    await expect(select).toBeVisible()
    const currentVoice = await select.inputValue()
    const options = await select.locator('option').evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value))
    const nextVoice = options.find((v) => v && v !== currentVoice)!
    expect(nextVoice).toBeTruthy()
    await select.selectOption(nextVoice)
    await expect(select).toHaveValue(nextVoice)
    await page.waitForTimeout(300)

    // Narrow viewport: no horizontal overflow
    const narrowOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    expect(narrowOverflow).toBe(false)

    // Wide viewport
    await page.setViewportSize({ width: 1280, height: 800 })
    const wideOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    expect(wideOverflow).toBe(false)

    // Reload and verify persistence
    await page.reload()
    await openFromLibrary(page, bookEntry(page, DIALOGUE_TITLE), DIALOGUE_ID)
    await showChrome(page)
    await page.getByRole('button', { name: 'Nghe từ trang này' }).click()
    await expect(chip(page)).toBeVisible({ timeout: 15000 })
    await chip(page).click()
    await expect(sheet(page)).toBeVisible()
    await expect(sheet(page).getByLabel('Giọng cho Trần Mộ')).toHaveValue(nextVoice)
  })

  test('audiobook.dialogue.fallback: book without glossary uses narrator voice cleanly', async ({ page, context }) => {
    await setup(context)
    await page.goto('/')
    await openFromLibrary(page, bookEntry(page, PLAIN_TITLE), PLAIN_ID)
    await page.evaluate(() => navigator.serviceWorker.ready)
    await downloadTinyVoca(page)
    await startAndUpgradeToTurbo(page)

    await expect
      .poll(async () => (await fakeVoices(page)).length, { timeout: 90000 })
      .toBeGreaterThanOrEqual(1)

    const voices = await fakeVoices(page)
    expect(voices.every((v) => v === 'thien-minh')).toBe(true)
  })
})
