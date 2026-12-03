import { test, expect, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { mockR2 } from './r2-mock'
import {
  BOOK_ID,
  TITLE,
  bookCard,
  chapterOf,
  goToTocEntry,
  marker,
  markerKey,
  openFromLibrary,
  pressNext,
  showChrome,
  tapRead,
  waitForReady,
} from './reader-helpers'

/** Reader-side error report: entry button, prefill, chapter select, send, layering, layout. */

const TRUYEN_1 = 'Truyện số 1'
const BROKEN = 'File hỏng'
const FORM_URL = 'https://docs.google.com/forms/d/e/test-report-form/formResponse'
const FORM_GLOB = 'https://docs.google.com/forms/**'
const TOAST_SENT = 'Đã gửi báo lỗi'
const CHAPTER_5 = 'Chương 5'
const DIALOG = 'Báo lỗi truyện'

/** Two books in the catalog: the open one (sach-mau) and a second one for the book-change case. */
const FILES = [
  { id: BOOK_ID, title: TITLE, fixture: 'book-v1.epub' },
  { id: 'truyen-so-1', title: TRUYEN_1, fixture: 'book-v1.epub' },
]

interface Setup {
  r2: Awaited<ReturnType<typeof mockR2>>
  posts: Array<{ url: string; body: URLSearchParams }>
}

/**
 * Mocks R2 with FILES and records every POST to the report form. The form recorder is registered
 * after mockR2 so it wins over the docs.google.com abort (last route wins).
 */
async function setup(context: BrowserContext, books = FILES): Promise<Setup> {
  const r2 = await mockR2(context, { books })
  const posts: Array<{ url: string; body: URLSearchParams }> = []
  await context.route(FORM_GLOB, async (route) => {
    const request = route.request()
    if (request.method() === 'POST') posts.push({ url: request.url(), body: new URLSearchParams(request.postData() ?? '') })
    await route.fulfill({ status: 200, body: '' })
  })
  return { r2, posts }
}

function reportButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Báo lỗi', exact: true })
}

function reportDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: DIALOG, exact: true })
}

function bookBox(dialog: Locator): Locator {
  return dialog.getByRole('combobox', { name: 'Tên truyện', exact: true })
}

function chapterBox(dialog: Locator): Locator {
  return dialog.getByRole('combobox', { name: 'Chương', exact: true })
}

/** Current overlay depth stored in the history entry (0 when no overlay is open). */
async function overlayDepth(page: Page): Promise<number> {
  return page.evaluate(() => {
    const d = (history.state as { overlayDepth?: unknown } | null)?.overlayDepth
    return typeof d === 'number' ? d : 0
  })
}

/**
 * Opens the report form from the reader's top bar and returns the dialog once the prefilled book (and,
 * when given, the chapter) is shown. The book is applied after the dialog appears and remounts the
 * chapter box, so acting on the chapter before this settles can hit a detached node.
 */
async function openReport(page: Page, chapter?: string): Promise<Locator> {
  await showChrome(page)
  await reportButton(page).click()
  const dialog = reportDialog(page)
  await expect(dialog).toBeVisible()
  await expect(bookBox(dialog)).toHaveValue(TITLE)
  if (chapter !== undefined) await expect(chapterBox(dialog)).toHaveValue(chapter)
  return dialog
}

/** Live font size of a report field, read from the current node; 0 while the node is missing. */
async function fontSize(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel)
    return el ? parseFloat(getComputedStyle(el).fontSize) : 0
  }, selector)
}

/** Reader at chapter 5 (via the table of contents), controls hidden, ready for a report. */
async function readerAtChapter5(page: Page): Promise<void> {
  await openFromLibrary(page)
  await goToTocEntry(page, CHAPTER_5)
  await expect.poll(() => chapterOf(page)).toBe(5)
}

test('error-report.entry.reader: the top bar has "Báo lỗi" between listen and typography, shown only once the book is ready', async ({ page, context }) => {
  await setup(context, [{ ...FILES[0], delayMs: 3000 }, FILES[1]])
  await page.goto('./')
  await tapRead(page, bookCard(page))
  await expect(page).toHaveURL(new RegExp(`#/read/${BOOK_ID}$`))
  // The book file is held for 3 s: the reader is not ready, so the button is not offered yet.
  await expect(reportButton(page)).toHaveCount(0)

  await waitForReady(page)
  await showChrome(page)
  const listen = page.getByRole('button', { name: 'Nghe từ trang này', exact: true })
  const typography = page.getByRole('button', { name: 'Tuỳ chỉnh chữ', exact: true })
  const lb = await listen.boundingBox()
  const rb = await reportButton(page).boundingBox()
  const tb = await typography.boundingBox()
  if (!lb || !rb || !tb) throw new Error('top bar buttons have no bounding box')
  expect(lb.x, 'listen is left of report').toBeLessThan(rb.x)
  expect(rb.x, 'report is left of typography').toBeLessThan(tb.x)
})

test('error-report.entry.layout.narrow / error-report.entry.layout.wide: the reader top bar fits, is at least 44 px on mobile, and buttons do not overlap', async ({ page, context }, info) => {
  await setup(context)
  await openFromLibrary(page)
  await showChrome(page)
  const names = ['Về thư viện', 'Mục lục', 'Nghe từ trang này', 'Báo lỗi', 'Tuỳ chỉnh chữ']
  const boxes: Array<{ x: number; y: number; width: number; height: number }> = []
  // "Mục lục" is hidden from lg up (the table of contents aside is shown there instead).
  const shown = info.project.name === 'mobile' ? names : names.filter((n) => n !== 'Mục lục')
  for (const name of shown) {
    const button = page.getByRole('button', { name, exact: true })
    await expect(button, `${name} visible`).toBeVisible()
    const box = await button.boundingBox()
    if (!box) throw new Error(`${name} has no bounding box`)
    boxes.push(box)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

  if (info.project.name === 'mobile') {
    const vw = page.viewportSize()!.width
    for (const [i, b] of boxes.entries()) {
      expect(b.width, `${shown[i]} width`).toBeGreaterThanOrEqual(44)
      expect(b.height, `${shown[i]} height`).toBeGreaterThanOrEqual(44)
      expect(b.x >= 0 && b.x + b.width <= vw, `${shown[i]} inside the viewport`).toBe(true)
    }
  } else {
    const report = boxes[shown.indexOf('Báo lỗi')]
    for (const [i, b] of boxes.entries()) {
      if (shown[i] === 'Báo lỗi') continue
      const overlap = report.x < b.x + b.width && b.x < report.x + report.width && report.y < b.y + b.height && b.y < report.y + report.height
      expect(overlap, `report does not overlap ${shown[i]}`).toBe(false)
    }
  }
})

test('error-report.prefill.reader: the open book and the chapter on screen are filled', async ({ page, context }) => {
  await setup(context)
  await readerAtChapter5(page)
  const dialog = await openReport(page)
  await expect(bookBox(dialog)).toHaveValue(TITLE)
  await expect(chapterBox(dialog)).toHaveValue(CHAPTER_5)
})

test('error-report.broken.reader-keeps: the chapter on screen stays selected and "File hỏng" can still be chosen', async ({ page, context }) => {
  const { posts } = await setup(context)
  await readerAtChapter5(page)
  const dialog = await openReport(page, CHAPTER_5)

  await chapterBox(dialog).click()
  await page.getByRole('option', { name: BROKEN, exact: true }).click()
  await expect(chapterBox(dialog)).toHaveValue(BROKEN)
  await dialog.getByRole('button', { name: 'Xác nhận gửi', exact: true }).click()
  await expect.poll(() => posts.length).toBe(1)
  expect(posts[0].body.get('entry.555')).toBe(BROKEN)
})

test('error-report.prefill.reader.nochapter: a book change leaves the chapter empty, sending is refused until a chapter or "File hỏng" is chosen', async ({ page, context }) => {
  const { posts } = await setup(context)
  await readerAtChapter5(page)
  const dialog = await openReport(page, CHAPTER_5)
  await bookBox(dialog).click()
  await page.getByRole('option', { name: new RegExp(TRUYEN_1) }).click()
  await expect(bookBox(dialog)).toHaveValue(TRUYEN_1)
  await expect(chapterBox(dialog)).toHaveValue('')

  await dialog.getByRole('button', { name: 'Xác nhận gửi', exact: true }).click()
  await expect(dialog.getByText('Chọn chương', { exact: true })).toBeVisible()
  expect(posts, 'nothing posted without a chapter').toHaveLength(0)

  await chapterBox(dialog).click()
  await page.getByRole('option', { name: BROKEN, exact: true }).click()
  await dialog.getByRole('button', { name: 'Xác nhận gửi', exact: true }).click()
  await expect(page.getByText(TOAST_SENT, { exact: true })).toBeVisible()
  await expect.poll(() => posts.length).toBe(1)
  expect(posts[0].body.get('entry.444')).toBe(TRUYEN_1)
  expect(posts[0].body.get('entry.555')).toBe(BROKEN)
})

test('error-report.select.book-change: choosing another book in the reader clears the chapter', async ({ page, context }) => {
  await setup(context)
  await readerAtChapter5(page)
  const dialog = await openReport(page, CHAPTER_5)
  await bookBox(dialog).click()
  await page.getByRole('option', { name: new RegExp(TRUYEN_1) }).click()
  await expect(bookBox(dialog)).toHaveValue(TRUYEN_1)
  await expect(chapterBox(dialog)).toHaveValue('')
})

test('error-report.broken.send: "File hỏng" is sent as the chapter entry, exactly as it is, with the open book', async ({ page, context }) => {
  const { posts } = await setup(context)
  await readerAtChapter5(page)
  const dialog = await openReport(page, CHAPTER_5)
  await chapterBox(dialog).click()
  await page.getByRole('option', { name: BROKEN, exact: true }).click()
  await dialog.getByRole('button', { name: 'Xác nhận gửi', exact: true }).click()

  await expect.poll(() => posts.length).toBe(1)
  expect(posts[0].url).toBe(FORM_URL)
  expect(posts[0].body.get('entry.444')).toBe(TITLE)
  expect(posts[0].body.get('entry.555')).toBe(BROKEN)
  expect(posts[0].body.has('entry.666'), 'empty content is omitted').toBe(false)
})

test('error-report.layers.no-pageturn: with the form open, arrows and taps outside the card turn no page; after it closes they do', async ({ page, context }) => {
  await setup(context)
  await openFromLibrary(page)
  const dialog = await openReport(page)
  const before = await markerKey(page)
  expect(before).not.toBeNull()

  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  const vp = page.viewportSize()!
  // Bottom-left corner: outside the card on both viewport classes.
  await page.mouse.click(4, vp.height - 4)
  await expect(dialog).toBeVisible()
  expect(await markerKey(page), 'no page turned while the form is open').toBe(before)

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await pressNext(page)
  await expect.poll(() => markerKey(page)).not.toBe(before)
})

test('error-report.layers.esc: Esc closes the open list first, then only the form; a third Esc changes nothing in the reader', async ({ page, context }) => {
  await setup(context)
  await openFromLibrary(page)
  const dialog = await openReport(page)
  await chapterBox(dialog).click()
  const list = page.getByRole('listbox', { name: 'Chương', exact: true })
  await expect(list).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
  await expect(dialog).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  const key = await markerKey(page)
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(new RegExp(`#/read/${BOOK_ID}$`))
  expect(await markerKey(page)).toBe(key)
})

test('error-report.layers.back: Back closes only the form and the reader stays open', async ({ page, context }) => {
  await setup(context)
  await openFromLibrary(page)
  const base = await overlayDepth(page)
  await openReport(page)
  await expect.poll(() => overlayDepth(page)).toBe(base + 1)

  await page.goBack()
  await expect(reportDialog(page)).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`#/read/${BOOK_ID}$`))
  await expect.poll(() => overlayDepth(page)).toBe(base)
})

test('error-report.layers.toast: the result toast is visible above the reader after a send', async ({ page, context }) => {
  await setup(context)
  await openFromLibrary(page)
  const dialog = await openReport(page)
  await dialog.getByRole('button', { name: 'Xác nhận gửi', exact: true }).click()

  const toast = page.locator('[role="status"][aria-live="polite"]', { hasText: TOAST_SENT })
  await expect(toast).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`#/read/${BOOK_ID}$`))
  const covered = await toast.evaluate((el) => {
    const box = el.getBoundingClientRect()
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
    return !el.contains(hit)
  })
  expect(covered, 'toast is not covered by the reader').toBe(false)
})

test('error-report.dialog.layout.narrow / error-report.dialog.layout.wide: the card fits the viewport in the reader, centred with a right-aligned submit on desktop', async ({ page, context }, info) => {
  await setup(context)
  await openFromLibrary(page)
  const dialog = await openReport(page)
  const box = await dialog.boundingBox()
  const vw = page.viewportSize()!.width
  const vh = page.viewportSize()!.height
  if (!box) throw new Error('dialog has no bounding box')

  if (info.project.name === 'mobile') {
    expect(box.x, 'inset from the left edge').toBeGreaterThanOrEqual(4)
    expect(box.x + box.width, 'inset from the right edge').toBeLessThanOrEqual(vw - 4)
    expect(box.y, 'card sits at the top').toBeLessThanOrEqual(16)
    expect(box.height, 'card fits the viewport height').toBeLessThanOrEqual(vh)
    for (const sel of ['#report-book', '#report-chapter', '#report-content']) {
      await expect.poll(() => fontSize(page, sel), { message: `${sel} text size` }).toBeGreaterThanOrEqual(16)
    }
  } else {
    expect(Math.abs(box.x + box.width / 2 - vw / 2), 'card is centred').toBeLessThanOrEqual(2)
    expect(box.width, 'card max width').toBeLessThanOrEqual(520)
    const submit = await dialog.getByRole('button', { name: 'Xác nhận gửi', exact: true }).boundingBox()
    if (!submit) throw new Error('submit has no bounding box')
    expect(submit.x + submit.width, 'submit is right-aligned').toBeGreaterThanOrEqual(box.x + box.width - 40)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
