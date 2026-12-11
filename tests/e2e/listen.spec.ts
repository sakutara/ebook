import { expect, test, type Page } from '@playwright/test'
import { mockR2 } from './r2-mock'
import { BOOK_ID, TITLE, chapterOf, goToTocEntry, openFromLibrary, overlaySettled, pageNo, pressNext, pressNextSoon, pressPrev, showChrome, touchTapTextArea, waitForReady } from './reader-helpers'

const FILES = [{ id: BOOK_ID, title: TITLE, fixture: 'book-v1.epub' }]

test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } })

/** Text of the highlighted sentence, or ''. */
const spoken = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const view = document.querySelector('foliate-view') as unknown as { renderer: { getContents(): { doc: Document }[] } }
    const win = view.renderer.getContents()[0]?.doc.defaultView as unknown as { CSS: { highlights: Map<string, Set<Range>> } }
    const h = win?.CSS.highlights.get('tts')
    return h ? [...h].map((r) => r.toString()).join('') : ''
  })

async function download(page: Page): Promise<void> {
  await showChrome(page)
  await page.getByRole('button', { name: 'Nghe từ trang này' }).click()
  const sheet = page.getByRole('dialog', { name: 'Nghe truyện' })
  await sheet.getByRole('button', { name: 'Tải giọng đọc' }).click()
  await sheet.getByRole('button', { name: 'Đồng ý tải' }).click()
  await expect(sheet.getByText(/Đã tải bộ giọng đọc/)).toBeVisible({ timeout: 30000 })
  await sheet.getByRole('button', { name: 'Đóng' }).click()
  await overlaySettled(page)
}

async function listen(page: Page): Promise<void> {
  await showChrome(page)
  await page.getByRole('button', { name: 'Nghe từ trang này' }).click()
  await expect.poll(() => spoken(page), { timeout: 30000 }).not.toBe('')
}

test.describe('listen', () => {
  test.setTimeout(90000)

  test('audiobook.play.offline: voice downloads once, then reads and moves on with no network', async ({ page, context }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    // Level of everything sent to the speakers, sampled by the test.
    await page.addInitScript(() => {
      const w = window as unknown as { __peak: number }
      w.__peak = 0
      const orig = AudioNode.prototype.connect as (...a: unknown[]) => unknown
      AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) {
        if (a[0] instanceof AudioDestinationNode) {
          const an = this.context.createAnalyser()
          orig.call(this, an)
          const buf = new Float32Array(an.fftSize)
          setInterval(() => {
            an.getFloatTimeDomainData(buf)
            for (const v of buf) w.__peak = Math.max(w.__peak, Math.abs(v))
          }, 30)
        }
        return orig.apply(this, a)
      } as typeof AudioNode.prototype.connect
    })
    await mockR2(context, { books: FILES })
    await openFromLibrary(page)
    await page.evaluate(() => navigator.serviceWorker.ready)
    await download(page)

    await context.setOffline(true)
    await page.reload()
    await waitForReady(page)
    await listen(page)
    const first = await spoken(page)
    await expect.poll(() => page.evaluate(() => (window as unknown as { __peak: number }).__peak)).toBeGreaterThan(0.05)
    await expect.poll(() => spoken(page), { timeout: 30000 }).not.toBe(first)

    const bar = page.getByRole('group', { name: 'Đang nghe' })
    await bar.getByRole('button', { name: 'Tạm dừng' }).click()
    const at = await spoken(page)
    await page.waitForTimeout(1500)
    expect(await spoken(page)).toBe(at)
    await bar.getByRole('button', { name: 'Đọc tiếp' }).click()
    await expect(bar.getByRole('button', { name: 'Tạm dừng' })).toBeVisible()
    expect(errors).toEqual([])
  })

  test('audiobook.follow.page: chapters skip with the page; turning a page stops following until asked back', async ({ page, context }) => {
    await mockR2(context, { books: FILES })
    await openFromLibrary(page)
    await download(page)
    await goToTocEntry(page, 'Chương 2')
    await expect.poll(() => chapterOf(page)).toBe(2)
    await listen(page)
    await showChrome(page)
    const bar = page.getByRole('group', { name: 'Đang nghe' })
    await bar.getByRole('button', { name: 'Chương sau' }).click()
    await expect.poll(() => chapterOf(page), { timeout: 20000 }).toBe(3)
    await goToTocEntry(page, 'Chương 5')
    await expect.poll(() => chapterOf(page)).toBe(5)
    await page.getByRole('button', { name: 'Về chỗ đang đọc' }).click()
    await expect.poll(() => chapterOf(page)).toBe(3)
    await pressNext(page)
    await expect(page.getByRole('button', { name: 'Về chỗ đang đọc' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Đọc từ trang này' })).toBeVisible()
    // Turning back to the page being read: following resumes and both buttons go away.
    await pressPrev(page)
    await expect(page.getByRole('button', { name: 'Về chỗ đang đọc' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Đọc từ trang này' })).toHaveCount(0)
    await pressNextSoon(page)
    await page.getByRole('button', { name: 'Đọc từ trang này' }).click()
    await expect(page.getByRole('button', { name: 'Về chỗ đang đọc' })).toHaveCount(0)
    await showChrome(page)
    await bar.getByRole('button', { name: 'Tắt nghe' }).click()
    await expect(bar).toHaveCount(0)
    expect(await spoken(page)).toBe('')
  })

  test('audiobook.follow.turn: the page number increases as the voice moves on, with no input', async ({ page, context }) => {
    test.setTimeout(180000)
    await mockR2(context, { books: FILES })
    await openFromLibrary(page)
    await download(page)
    await goToTocEntry(page, 'Chương 2')
    await expect.poll(() => chapterOf(page)).toBe(2)
    const start = await pageNo(page)
    await listen(page)
    await expect.poll(() => pageNo(page), { timeout: 150000 }).toBeGreaterThan(start)
    await expect(page.getByRole('button', { name: 'Về chỗ đang đọc' })).toHaveCount(0)
  })

  test('audiobook.follow.tap: touching the middle to toggle the menu keeps following', async ({ page, context }, info) => {
    test.skip(info.project.name !== 'mobile', 'needs a touch-capable project')
    test.setTimeout(180000)
    await mockR2(context, { books: FILES })
    await openFromLibrary(page)
    await download(page)
    await goToTocEntry(page, 'Chương 2')
    await expect.poll(() => chapterOf(page)).toBe(2)
    await listen(page)
    const locate = page.getByRole('button', { name: 'Về chỗ đang đọc' })
    for (let i = 0; i < 3; i++) {
      const visible = await page.getByRole('slider', { name: 'Vị trí trong truyện' }).isVisible()
      await touchTapTextArea(page, 0.5)
      await expect(page.getByRole('slider', { name: 'Vị trí trong truyện' })).toBeVisible({ visible: !visible })
      await expect(locate).toHaveCount(0)
    }
    const start = await pageNo(page)
    await expect.poll(() => pageNo(page), { timeout: 150000 }).toBeGreaterThan(start)
    await expect(locate).toHaveCount(0)
  })

  test('audiobook.manage.layout.narrow / audiobook.manage.layout.wide: panel and player fit the screen', async ({ page, context }, info) => {
    await mockR2(context, { books: FILES })
    await openFromLibrary(page)
    await download(page)
    await listen(page)
    await showChrome(page)
    await page.screenshot({ path: info.outputPath('player.png') })
    await page.getByRole('button', { name: 'Giọng đọc và nhạc' }).click()
    const sheet = page.getByRole('dialog', { name: 'Nghe truyện' })
    await sheet.getByRole('radio', { name: /Mưa rơi/ }).check()
    await page.screenshot({ path: info.outputPath('panel.png') })
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    expect(fits).toBe(true)
    await sheet.getByRole('button', { name: 'Đóng' }).click()
    await expect(page.getByRole('group', { name: 'Đang nghe' })).toBeVisible()
  })
})
