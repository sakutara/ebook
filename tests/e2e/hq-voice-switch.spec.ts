import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { mockR2, type R2MockController } from './r2-mock'
import { BOOK_ID, TITLE, bookEntry, openFromLibrary, overlaySettled, showChrome } from './reader-helpers'

const SECOND_ID = 'sach-hai'
const SECOND_TITLE = 'Sách Hai'
const FILES = [
  { id: BOOK_ID, title: TITLE, fixture: 'book-v1.epub', genres: ['Kinh dị'] },
  { id: SECOND_ID, title: SECOND_TITLE, fixture: 'book-v1.epub', genres: ['Không có thể loại'] },
]

test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } })

/** Rollout on, so no beta link is needed. Default narrator Thiện Minh; Kinh dị books get Đức Trí (as in the built-in catalog). */
const CATALOG = {
  version: 1,
  updatedAt: '2026-12-01T00:00:00.000Z',
  model: 'vieneu-v3-turbo',
  rollout: 'on',
  voices: [
    { id: 'thien-minh', preset: 'Thiện Minh', gender: 'male', age: 'young', roles: ['narrator'] },
    { id: 'duc-tri', preset: 'Đức Trí', gender: 'male', age: 'old', roles: ['narrator'] },
    { id: 'quynh-anh', preset: 'Quỳnh Anh', gender: 'female', age: 'young', roles: ['narrator'] },
  ],
  narrators: { default: 'thien-minh', genres: { 'Kinh dị': 'duc-tri' } },
}

interface Fake {
  voices: string[]
  texts: string[]
  failAlways: boolean
  failNext: boolean
  latencyMs: number
}
type W = { __fakeVieneu?: Fake; __ttsPlayed?: number[] }

/** Voice of each real synth; the engine's own warm-up and probe calls (`vieneu:` ids) are left out. */
const fakeVoices = (page: Page): Promise<string[]> =>
  page.evaluate(() => [...((window as unknown as W).__fakeVieneu?.voices ?? [])].filter((v) => !v.startsWith('vieneu:')))
const fakeTexts = (page: Page): Promise<string[]> => page.evaluate(() => [...((window as unknown as W).__fakeVieneu?.texts ?? [])])
const played = (page: Page): Promise<number[]> => page.evaluate(() => [...((window as unknown as W).__ttsPlayed ?? [])])

/** Every sentence index plays once, in order (a new chapter starts again from 0). */
function expectInOrder(seq: number[]): void {
  for (let i = 1; i < seq.length; i++) {
    const ok = seq[i] === seq[i - 1] + 1 || seq[i] === 0
    expect(ok, `index ${seq[i]} after ${seq[i - 1]} in ${JSON.stringify(seq)}`).toBe(true)
  }
}

/** Text of the highlighted sentence, or ''. */
const spoken = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const view = document.querySelector('foliate-view') as unknown as { renderer: { getContents(): { doc: Document }[] } }
    const win = view.renderer.getContents()[0]?.doc.defaultView as unknown as { CSS: { highlights: Map<string, Set<Range>> } }
    const h = win?.CSS.highlights.get('tts')
    return h ? [...h].map((r) => r.toString()).join('') : ''
  })

const chip = (page: Page): Locator => page.getByRole('button', { name: /^Giọng đọc: / })
const sheet = (page: Page): Locator => page.getByRole('dialog', { name: 'Giọng đọc cho truyện này' })
const hqCard = (page: Page): Locator => sheet(page).getByRole('group', { name: 'Giọng đọc chất lượng cao' })
const toastOf = (page: Page, text: string): Locator => page.locator('[role="status"][aria-live]').filter({ hasText: text })
const UPGRADE = 'Đã chuyển sang giọng chất lượng cao'
const FALLBACK = 'Đã chuyển sang giọng dự phòng'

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

/** TinyVoca reads from the page: the highlight moves and indexes are recorded. */
async function listenOnTinyVoca(page: Page): Promise<void> {
  await showChrome(page)
  await page.getByRole('button', { name: 'Nghe từ trang này' }).click()
  await expect.poll(() => spoken(page), { timeout: 30000 }).not.toBe('')
  await expect.poll(async () => (await played(page)).length, { timeout: 90000 }).toBeGreaterThan(1)
  await expect(page.getByRole('group', { name: 'Đang nghe' })).toBeVisible()
  await expect(page.getByText('HQ', { exact: true })).toHaveCount(0)
}

async function openVoiceSheet(page: Page): Promise<void> {
  await showChrome(page)
  await chip(page).click()
  await expect(sheet(page)).toBeVisible()
}

async function closeVoiceSheet(page: Page): Promise<void> {
  await sheet(page).getByRole('button', { name: 'Đóng' }).click()
  await expect(sheet(page)).toHaveCount(0)
  await overlaySettled(page)
}

/** Download the high-quality pack from the voice sheet while TinyVoca is playing; Turbo takes over. */
async function upgradeToTurbo(page: Page): Promise<void> {
  await openVoiceSheet(page)
  await hqCard(page).getByRole('button', { name: 'Tải ngay' }).click()
  await expect(hqCard(page).getByText(/Đã sẵn sàng/)).toBeVisible({ timeout: 60000 })
  await expect(toastOf(page, UPGRADE)).toBeVisible({ timeout: 30000 })
  await expect.poll(async () => (await fakeVoices(page)).length, { timeout: 90000 }).toBeGreaterThan(1)
}

/** A book playing on TinyVoca, or on Turbo after the upgrade. */
async function start(page: Page, context: BrowserContext, turbo: boolean): Promise<void> {
  await setup(context)
  await openFromLibrary(page)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await downloadTinyVoca(page)
  await listenOnTinyVoca(page)
  if (turbo) {
    await upgradeToTurbo(page)
    await closeVoiceSheet(page)
    await expect(page.getByText('HQ', { exact: true })).toBeVisible()
  }
}

/** The computed transition duration a token resolves to (the same string the element reports). */
const token = (page: Page, name: string): Promise<string> =>
  page.evaluate((n) => {
    const d = document.createElement('div')
    d.style.transitionDuration = `var(${n})`
    document.body.append(d)
    const v = getComputedStyle(d).transitionDuration
    d.remove()
    return v
  }, name)

test.describe('hq voice switching', () => {
  test.setTimeout(240000)

  test('audiobook.switch.upgrade: download during playback switches at a boundary, nothing skipped, the page follows', async ({ page, context }) => {
    await start(page, context, false)
    const before = (await played(page)).length
    await upgradeToTurbo(page)
    await closeVoiceSheet(page)
    await expect(page.getByText('HQ', { exact: true })).toBeVisible()
    expect(await fakeVoices(page)).toContain('duc-tri')
    const at = await spoken(page)
    await expect.poll(() => spoken(page), { timeout: 30000 }).not.toBe(at)
    await expect.poll(async () => (await played(page)).length, { timeout: 90000 }).toBeGreaterThan(before + 2)
    const seq = await played(page)
    expectInOrder(seq)
    expect(new Set(seq.map((n, i) => `${i}:${n}`)).size).toBe(seq.length)
    await expect(page.getByRole('button', { name: 'Về chỗ đang đọc' })).toHaveCount(0)
  })

  test('audiobook.switch.fallback: a crash moves on to the built-in voice, no position lost', async ({ page, context }) => {
    await start(page, context, true)
    await expect(toastOf(page, UPGRADE)).toHaveCount(0, { timeout: 10000 })
    const crashAt = (await played(page)).length
    await page.evaluate(() => {
      ;(window as unknown as W).__fakeVieneu!.failAlways = true
    })
    await expect(toastOf(page, FALLBACK)).toBeVisible({ timeout: 90000 })
    await expect(page.getByText('Dự phòng', { exact: true })).toBeVisible()
    await expect(page.getByText('HQ', { exact: true })).toHaveCount(0)
    await expect.poll(async () => (await played(page)).length, { timeout: 90000 }).toBeGreaterThan(crashAt + 1)
    expectInOrder(await played(page))
    // The built-in voice keeps moving the highlight.
    const at = await spoken(page)
    await expect.poll(() => spoken(page), { timeout: 30000 }).not.toBe(at)
    await expect(page.getByRole('button', { name: 'Về chỗ đang đọc' })).toHaveCount(0)
  })

  test('audiobook.switch.user: deleting the pack continues on the built-in voice from the current sentence', async ({ page, context }) => {
    await start(page, context, true)
    await openVoiceSheet(page)
    const c = hqCard(page)
    await c.getByRole('button', { name: 'Xoá' }).click()
    await c.getByRole('button', { name: 'Xoá', exact: true }).click()
    await expect(c.getByRole('button', { name: 'Tải ngay' })).toBeVisible()
    await expect(page.getByText('HQ', { exact: true })).toHaveCount(0)
    const synths = (await fakeVoices(page)).length
    const mark = (await played(page)).length
    await expect.poll(async () => (await played(page)).length, { timeout: 90000 }).toBeGreaterThan(mark + 1)
    expect((await fakeVoices(page)).length).toBe(synths)
    expectInOrder(await played(page))
    await expect(page.getByRole('group', { name: 'Đang nghe' })).toBeVisible()
  })

  test('audiobook.switch.user: turning the switch off continues on the built-in voice', async ({ page, context }) => {
    await start(page, context, true)
    await openVoiceSheet(page)
    await sheet(page).getByRole('switch', { name: 'Dùng giọng chất lượng cao' }).click()
    await expect(page.getByText('HQ', { exact: true })).toHaveCount(0)
    const synths = (await fakeVoices(page)).length
    const mark = (await played(page)).length
    await expect.poll(async () => (await played(page)).length, { timeout: 90000 }).toBeGreaterThan(mark + 1)
    expect((await fakeVoices(page)).length).toBe(synths)
    expectInOrder(await played(page))
  })

  test('audiobook.narrator.genre: a book with no saved choice is read by its genre narrator', async ({ page, context }) => {
    await start(page, context, true)
    const voices = await fakeVoices(page)
    expect(voices.every((v) => v === 'duc-tri')).toBe(true)
    await expect(chip(page)).toHaveAccessibleName('Giọng đọc: Đức Trí, mặc định theo thể loại')
    await openVoiceSheet(page)
    const select = sheet(page).getByRole('combobox', { name: 'Người kể chuyện' })
    await expect(select).toHaveValue('')
    await expect(select.locator('option').first()).toHaveText(/Đức Trí — mặc định: Kinh dị/)
  })

  test('audiobook.narrator.choice / audiobook.voice.change: a narrator change is heard from the next sentence, for this book only', async ({ page, context }) => {
    await start(page, context, true)
    await openVoiceSheet(page)
    const markPlayed = (await played(page)).length
    const markSynth = (await fakeVoices(page)).length
    await sheet(page).getByRole('combobox', { name: 'Người kể chuyện' }).selectOption('quynh-anh')
    await expect.poll(async () => (await fakeVoices(page)).slice(markSynth).includes('quynh-anh'), { timeout: 30000 }).toBe(true)
    await expect.poll(async () => (await played(page)).length, { timeout: 90000 }).toBeGreaterThan(markPlayed + 2)
    // One switch: the old voice, then only the new one.
    const voices = await fakeVoices(page)
    const first = voices.indexOf('quynh-anh')
    expect(voices.slice(0, first).every((v) => v === 'duc-tri')).toBe(true)
    expect(voices.slice(first).every((v) => v === 'quynh-anh')).toBe(true)
    // The sentence being heard was not restarted: indexes still go once each, in order.
    expectInOrder(await played(page))
    // Saved for this book only.
    const saved = await page.evaluate(
      (id) =>
        new Promise<unknown>((resolve) => {
          const open = indexedDB.open('ebook')
          open.onsuccess = () => {
            const g = open.result.transaction('settings').objectStore('settings').get(`audio.book.${id}`)
            g.onsuccess = () => resolve((g.result as { value?: { narrator?: string } } | undefined)?.value?.narrator ?? null)
          }
        }),
      BOOK_ID,
    )
    expect(saved).toBe('quynh-anh')
    await closeVoiceSheet(page)
    // The other book keeps its own (the catalog default) narrator.
    await openFromLibrary(page, bookEntry(page, SECOND_TITLE), SECOND_ID)
    await showChrome(page)
    await page.getByRole('button', { name: 'Nghe từ trang này' }).click()
    await expect.poll(async () => (await fakeVoices(page)).length, { timeout: 90000 }).toBeGreaterThan(0)
    expect((await fakeVoices(page)).every((v) => v === 'thien-minh')).toBe(true)
    await expect(chip(page)).toHaveAccessibleName('Giọng đọc: Thiện Minh, mặc định theo thể loại')
  })

  test('audiobook.voice.change: a built-in voice change applies from the next sentence without restarting the current one', async ({ page, context }) => {
    await start(page, context, false)
    await openVoiceSheet(page)
    const select = sheet(page).getByRole('combobox', { name: 'Người kể chuyện' })
    const options = await select.locator('option').evaluateAll((o) => (o as HTMLOptionElement[]).map((x) => x.value))
    const current = await select.inputValue()
    const other = options.find((v) => v !== current)!
    const mark = (await played(page)).length
    await select.selectOption(other)
    await expect.poll(async () => (await played(page)).length, { timeout: 90000 }).toBeGreaterThan(mark + 2)
    expectInOrder(await played(page))
  })

  test('audiobook.voicesheet.layout.narrow / audiobook.voicesheet.layout.wide: bottom sheet on a phone, right panel on a desktop', async ({ page, context }, info) => {
    await start(page, context, true)
    await openVoiceSheet(page)
    await page.screenshot({ path: info.outputPath('voice-sheet.png') })
    const vp = page.viewportSize()!
    const box = (await sheet(page).boundingBox())!
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    expect(await sheet(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(vp.width)
    if (vp.width < 1024) {
      expect(box.x).toBeLessThanOrEqual(1)
      expect(box.width).toBeGreaterThanOrEqual(vp.width - 2)
      expect(box.y + box.height).toBeGreaterThanOrEqual(vp.height - 2)
    } else {
      expect(box.width).toBeLessThanOrEqual(400)
      expect(box.x).toBeGreaterThan(vp.width / 2)
      expect(box.y + box.height).toBeLessThan(vp.height)
    }
    for (const el of [sheet(page).getByRole('combobox', { name: 'Người kể chuyện' }), sheet(page).getByRole('button', { name: 'Nghe thử' })]) {
      expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
  })

  for (const reduced of [false, true]) {
    const mode = reduced ? ' (reduced motion)' : ''

    test(`audiobook.motion.m2a${mode}: the switch notice fades${reduced ? ' only' : ' and slides'} in and out`, async ({ page, context }) => {
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' })
      await start(page, context, false)
      await page.evaluate(() => {
        const rec: { shown: boolean; dur: string; translate: string }[] = []
        ;(window as unknown as { __toastRec: typeof rec }).__toastRec = rec
        new MutationObserver(() => {
          const t = [...document.querySelectorAll('[role="status"][aria-live]')].find((e) => e.textContent?.includes('Đã chuyển sang'))
          if (!t) return
          const cs = getComputedStyle(t)
          const r = { shown: t.classList.contains('opacity-100'), dur: cs.transitionDuration, translate: cs.translate }
          const last = rec[rec.length - 1]
          if (!last || last.shown !== r.shown || last.dur !== r.dur || last.translate !== r.translate) rec.push(r)
        }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
      })
      await upgradeToTurbo(page)
      const t = toastOf(page, UPGRADE)
      await t.getByRole('button', { name: 'Đóng' }).click()
      await expect(t).toHaveCount(0)
      const rec = await page.evaluate(() => (window as unknown as { __toastRec: { shown: boolean; dur: string; translate: string }[] }).__toastRec)
      const base = await token(page, '--dur-base')
      const fast = await token(page, '--dur-fast')
      const enter = rec.find((r) => r.shown)!
      const exit = rec.filter((r) => !r.shown).pop()!
      expect(enter).toBeTruthy()
      expect(exit).toBeTruthy()
      expect(fast).not.toBe('0s')
      expect(exit.dur).toBe(fast)
      if (reduced) {
        expect(enter.dur).toBe(fast)
        for (const r of rec) expect(r.translate).toMatch(/^(none|0px( 0px)*)$/)
      } else {
        expect(base).not.toBe('0s')
        expect(base).not.toBe(fast)
        expect(enter.dur).toBe(base)
        // Starts 8px low and slides up to rest.
        expect(rec[0].translate).toMatch(/8px/)
        expect(enter.translate).toMatch(/^(none|0px( 0px)*)$/)
      }
    })

    test(`audiobook.motion.m2b${mode}: the chip ring ${reduced ? 'is absent and the badge carries the meaning' : 'shows for about 1.2 seconds'}`, async ({ page, context }) => {
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' })
      await start(page, context, false)
      await page.evaluate(() => {
        const el = document.querySelector('[data-ring]')!
        const rec: { t: number; on: boolean; dur: string; display: string }[] = []
        ;(window as unknown as { __ringRec: typeof rec }).__ringRec = rec
        new MutationObserver(() => {
          const cs = getComputedStyle(el)
          rec.push({ t: performance.now(), on: el.classList.contains('opacity-100'), dur: cs.transitionDuration, display: cs.display })
        }).observe(el, { attributes: true, attributeFilter: ['class'] })
      })
      await upgradeToTurbo(page)
      await expect(page.getByText('HQ', { exact: true })).toBeVisible()
      const ring = page.locator('[data-ring]')
      if (reduced) {
        await expect(ring).toHaveCSS('display', 'none')
      } else {
        await expect.poll(async () => (await page.evaluate(() => (window as unknown as { __ringRec: unknown[] }).__ringRec.length)), { timeout: 10000 }).toBeGreaterThanOrEqual(2)
      }
      const rec = await page.evaluate(() => (window as unknown as { __ringRec: { t: number; on: boolean; dur: string; display: string }[] }).__ringRec)
      if (reduced) {
        expect(rec.every((r) => r.display === 'none')).toBe(true)
        return
      }
      const fast = await token(page, '--dur-fast')
      const base = await token(page, '--dur-base')
      const on = rec.find((r) => r.on)!
      const off = rec.filter((r) => !r.on).pop()!
      expect(on.dur).toBe(fast)
      expect(off.dur).toBe(base)
      expect(base).not.toBe('0s')
      expect(off.t - on.t).toBeGreaterThanOrEqual(1100)
      expect(off.t - on.t).toBeLessThanOrEqual(1500)
    })

    test(`audiobook.motion.m4${mode}: the preview icon ${reduced ? 'swaps without fading' : 'crossfades between play and pause'}`, async ({ page, context }) => {
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' })
      await start(page, context, true)
      await openVoiceSheet(page)
      const btn = sheet(page).getByRole('button', { name: 'Nghe thử' })
      const play = btn.locator('[data-icon="play"]')
      const pause = btn.locator('[data-icon="pause"]')
      await expect(play).toHaveCSS('opacity', '1')
      await expect(pause).toHaveCSS('opacity', '0')
      const instant = await token(page, '--dur-instant')
      const dur = await pause.evaluate((e) => getComputedStyle(e).transitionDuration)
      if (reduced) expect(parseFloat(dur)).toBeLessThan(0.001)
      else {
        expect(instant).not.toBe('0s')
        expect(dur).toBe(instant)
      }
      await btn.click()
      const on = sheet(page).getByRole('button', { name: 'Đang nghe thử' })
      await expect(on).toHaveAttribute('aria-pressed', 'true', { timeout: 30000 })
      await expect(pause).toHaveCSS('opacity', '1')
      await expect(play).toHaveCSS('opacity', '0')
      await on.click()
      await expect(sheet(page).getByRole('button', { name: 'Nghe thử' })).toHaveAttribute('aria-pressed', 'false')
      await expect(play).toHaveCSS('opacity', '1')
      await expect(pause).toHaveCSS('opacity', '0')
    })
  }
})
