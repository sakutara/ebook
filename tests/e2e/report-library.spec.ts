import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test, expect, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { mockR2, type MockBook } from './r2-mock'

/** Library-side error report: popup entry, prefill, chapter sources, send (online, offline, resync), layering, layout. */

const DPK = 'Đấu Phá Thương Khung'
const DPK_ID = 'dau-pha-thuong-khung'
const TRUYEN_1 = 'Truyện số 1'
const TRUYEN_2 = 'Truyện số 2'
const FORM_URL = 'https://docs.google.com/forms/d/e/test-report-form/formResponse'
const FORM_GLOB = 'https://docs.google.com/forms/**'
const CATALOG_URL = 'https://r2.test/catalog.json'
const CORS_HEADERS = { 'Access-Control-Allow-Origin': '*' }
const BROKEN = 'File hỏng'
const DEFAULT_UPDATED_AT = '2026-11-01T00:00:00.000Z'
const HINT_COUNT = 'Truyện chưa lưu trên máy: chọn theo số thứ tự chương'
const HINT_OFFLINE = 'Đang ngoại tuyến — báo lỗi sẽ được gửi khi có mạng'
const TOAST_SENT = 'Đã gửi báo lỗi'
const TOAST_OFFLINE = 'Đã lưu báo lỗi, sẽ gửi khi có mạng'

/** Books in the mocked catalog. `chapters` is the catalog count (absent = no count). */
const BOOKS: Array<MockBook & { chapters?: number }> = [
  { id: DPK_ID, title: DPK, author: 'Thiên Tàm Thổ Đậu', genres: ['Huyền huyễn'], chapters: 4221 },
  { id: 'truyen-so-1', title: TRUYEN_1, author: 'Nhĩ Căn', genres: ['Tiên hiệp'] },
  { id: 'truyen-so-2', title: TRUYEN_2, author: 'Vong Ngữ', genres: ['Khoa huyễn'], chapters: 12 },
]

const FIXTURE_PATH = fileURLToPath(new URL('../fixtures/book-v1.epub', import.meta.url))
const SVG_PATH = fileURLToPath(new URL('../../src/ui/icons/svg/report.svg', import.meta.url))

/** Catalog entries in the shape the app reads, with `chapters` where the book has a count. */
function catalogBody(): string {
  const size = readFileSync(FIXTURE_PATH).length
  const books = BOOKS.map((b) => ({
    id: b.id,
    title: b.title,
    author: b.author ?? '',
    genres: b.genres ?? [],
    description: '',
    epub: `${b.id}.epub`,
    size,
    md5: createHash('md5').update(`${b.id}:book-v1.epub`).digest('hex'),
    updatedAt: DEFAULT_UPDATED_AT,
    ...(b.chapters !== undefined ? { chapters: b.chapters } : {}),
  }))
  return JSON.stringify({ schema: 1, generatedAt: DEFAULT_UPDATED_AT, books })
}

interface Setup {
  r2: Awaited<ReturnType<typeof mockR2>>
  posts: Array<{ url: string; body: URLSearchParams }>
}

/**
 * Mocks R2 with BOOKS and records every POST to the report form. Registered after mockR2 so these
 * routes win over its docs.google.com abort (last route wins).
 */
async function setup(context: BrowserContext): Promise<Setup> {
  const r2 = await mockR2(context, { books: BOOKS })
  await context.route(CATALOG_URL, (route) =>
    route.fulfill({
      status: 200,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: catalogBody(),
    }),
  )
  const posts: Array<{ url: string; body: URLSearchParams }> = []
  await context.route(FORM_GLOB, async (route) => {
    const request = route.request()
    if (request.method() === 'POST') posts.push({ url: request.url(), body: new URLSearchParams(request.postData() ?? '') })
    await route.fulfill({ status: 200, body: '' })
  })
  return { r2, posts }
}

function card(page: Page, title = DPK): Locator {
  return page.getByRole('article', { name: title })
}

/** Opens the book popup from a fresh library load and returns the popup dialog. */
async function openPopup(page: Page, title = DPK): Promise<Locator> {
  await page.goto('./')
  await expect(card(page, title)).toBeVisible()
  await card(page, title).getByRole('button', { name: `Mở ${title}`, exact: true }).click()
  const sheet = page.getByRole('dialog', { name: title, exact: true })
  await expect(sheet).toBeVisible()
  return sheet
}

/**
 * Presses "Báo lỗi" in the open popup and returns the report dialog once the prefilled book is shown.
 * The book is applied after the dialog appears and remounts the chapter box, so acting on the chapter
 * before this settles can hit a detached node.
 */
async function openReport(page: Page, book = DPK): Promise<Locator> {
  await page.getByRole('button', { name: 'Báo lỗi', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Báo lỗi truyện', exact: true })
  await expect(dialog).toBeVisible()
  await expect(bookBox(dialog)).toHaveValue(book)
  return dialog
}

/** Live font size of a report field, read from the current node; 0 while the node is missing. */
async function fontSize(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel)
    return el ? parseFloat(getComputedStyle(el).fontSize) : 0
  }, selector)
}

/** Waits until the history entry carries the given overlay depth, so a Back press hits a pushed layer. */
async function waitForOverlayDepth(page: Page, depth: number): Promise<void> {
  await page.waitForFunction(
    (d) => (history.state as { overlayDepth?: unknown } | null)?.overlayDepth === d,
    depth,
  )
}

function bookBox(dialog: Locator): Locator {
  return dialog.getByRole('combobox', { name: 'Tên truyện', exact: true })
}

function chapterBox(dialog: Locator): Locator {
  return dialog.getByRole('combobox', { name: 'Chương', exact: true })
}

/** Downloads a book from the popup and waits until the card shows it as saved. */
async function saveBook(page: Page, title = DPK): Promise<void> {
  const sheet = await openPopup(page, title)
  await sheet.getByRole('button', { name: 'Tải tệp EPUB về máy', exact: true }).click()
  await expect(card(page, title).getByLabel('Đã lưu')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)
}

test('error-report.entry.popup: the popup header has a "Báo lỗi" button, also while offline', async ({ page, context }) => {
  await setup(context)
  await openPopup(page)
  await expect(page.getByRole('button', { name: 'Báo lỗi', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.evaluate(() => navigator.serviceWorker.ready)

  await context.setOffline(true)
  await openPopup(page)
  await expect(page.getByRole('button', { name: 'Báo lỗi', exact: true })).toBeVisible()
})

test('error-report.icon.name: the report icon exists and renders in the popup button', async ({ page, context }) => {
  await setup(context)
  expect(existsSync(SVG_PATH), 'report.svg exists').toBe(true)
  await openPopup(page)
  const button = page.getByRole('button', { name: 'Báo lỗi', exact: true })
  await expect(button.locator('svg')).toHaveCount(1)
})

test('error-report.entry.unconfigured: a configured build shows the button; the unconfigured branch is unit-tested', async ({ page, context }) => {
  // The e2e build always has the test form values, so the button is present. A build without
  // the values is covered by the config and LibraryPage unit tests (config.read, no report prop).
  await setup(context)
  await openPopup(page)
  await expect(page.getByRole('button', { name: 'Báo lỗi', exact: true })).toHaveCount(1)
})

test('error-report.entry.layout.narrow / error-report.entry.layout.wide: header buttons fit, are at least 44 px on mobile, and do not overlap', async ({ page, context }, info) => {
  await setup(context)
  const sheet = await openPopup(page)
  const report = page.getByRole('button', { name: 'Báo lỗi', exact: true })
  const close = sheet.getByRole('button', { name: 'Đóng', exact: true })
  await expect(report).toBeVisible()
  const rb = await report.boundingBox()
  const cb = await close.boundingBox()
  if (!rb || !cb) throw new Error('header buttons have no bounding box')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

  if (info.project.name === 'mobile') {
    expect(rb.width, 'report button width').toBeGreaterThanOrEqual(44)
    expect(rb.height, 'report button height').toBeGreaterThanOrEqual(44)
  } else {
    const overlap = rb.x < cb.x + cb.width && cb.x < rb.x + rb.width && rb.y < cb.y + cb.height && cb.y < rb.y + rb.height
    expect(overlap, 'header buttons do not overlap').toBe(false)
  }
})

test('error-report.prefill.popup: the book is filled and the chapter is "File hỏng"', async ({ page, context }) => {
  await setup(context)
  await openPopup(page)
  const dialog = await openReport(page)
  await expect(bookBox(dialog)).toHaveValue(DPK)
  await expect(chapterBox(dialog)).toHaveValue(BROKEN)
})

test('error-report.broken.send: "File hỏng" is sent as the chapter entry, exactly as it is', async ({ page, context }) => {
  const { posts } = await setup(context)
  await openPopup(page)
  const dialog = await openReport(page)
  await dialog.getByRole('button', { name: 'Xác nhận gửi', exact: true }).click()

  await expect.poll(() => posts.length).toBe(1)
  expect(posts[0].url).toBe(FORM_URL)
  expect(posts[0].body.get('entry.444')).toBe(DPK)
  expect(posts[0].body.get('entry.555')).toBe(BROKEN)
  expect(posts[0].body.has('entry.666'), 'empty content is omitted').toBe(false)
})

test('error-report.broken.pinned: "File hỏng" is the first option of a 4221-chapter list and hides when the query does not match', async ({ page, context }) => {
  await setup(context)
  await openPopup(page)
  const dialog = await openReport(page)
  const chapter = chapterBox(dialog)
  await chapter.click()
  const options = page.getByRole('listbox', { name: 'Chương', exact: true }).getByRole('option')
  await expect(options.first()).toHaveText(BROKEN)
  expect(await options.count(), 'at most 100 numbered options plus File hỏng').toBeLessThanOrEqual(101)

  await chapter.fill('Chương 12')
  await expect(page.getByRole('option', { name: BROKEN, exact: true })).toHaveCount(0)
  await expect(page.getByRole('option', { name: 'Chương 12', exact: true })).toBeVisible()
})

test('error-report.chapters.manual: a book with no count takes free text and sends it', async ({ page, context }) => {
  const { posts } = await setup(context)
  await openPopup(page, TRUYEN_1)
  const dialog = await openReport(page, TRUYEN_1)
  const chapter = chapterBox(dialog)
  await expect(chapter).toHaveAttribute('placeholder', 'Nhập chương')
  await chapter.fill('Chương tùy ý')
  await chapter.blur()
  await expect(page.getByRole('option', { name: BROKEN, exact: true })).toHaveCount(0)
  await expect(page.getByText('Không tìm thấy', { exact: true })).toHaveCount(0)

  await dialog.getByRole('button', { name: 'Xác nhận gửi', exact: true }).click()
  await expect.poll(() => posts.length).toBe(1)
  expect(posts[0].body.get('entry.444')).toBe(TRUYEN_1)
  expect(posts[0].body.get('entry.555')).toBe('Chương tùy ý')
})

test('error-report.chapters.loading: the chapter box stays enabled and lists "File hỏng" first while a table of contents is read', async ({ page, context }) => {
  // Reading a saved TOC is fast in e2e, so this checks the state the box shows right after a book change.
  await setup(context)
  await openPopup(page)
  const dialog = await openReport(page)
  await bookBox(dialog).click()
  await page.getByRole('option', { name: new RegExp(TRUYEN_2) }).click()
  await expect(chapterBox(dialog)).toBeEnabled()
  await chapterBox(dialog).click()
  await expect(page.getByRole('option', { name: BROKEN, exact: true }).first()).toBeVisible()
})

test('error-report.chapters.count: an unsaved book lists positions with the count hint and makes no book-file request', async ({ page, context }) => {
  const { r2 } = await setup(context)
  await openPopup(page)
  const dialog = await openReport(page)
  await expect(dialog.getByText(HINT_COUNT, { exact: true })).toBeVisible()
  await chapterBox(dialog).click()
  await expect(page.getByRole('option', { name: 'Chương 1', exact: true })).toBeVisible()
  expect(r2.count('.epub'), 'no book file requested').toBe(0)
})

test('error-report.chapters.no-download: opening the report for an unsaved book never requests the book file', async ({ page, context }) => {
  const { r2 } = await setup(context)
  await openPopup(page, TRUYEN_2)
  const dialog = await openReport(page, TRUYEN_2)
  await bookBox(dialog).click()
  await page.getByRole('option', { name: new RegExp(DPK) }).click()
  await expect(dialog.getByText(HINT_COUNT, { exact: true })).toBeVisible()
  expect(r2.count('.epub'), 'no book file requested').toBe(0)
})

test('error-report.chapters.saved: a saved book lists its table of contents, not the count', async ({ page, context }) => {
  await setup(context)
  await saveBook(page)
  await openPopup(page)
  const dialog = await openReport(page)
  await expect(dialog.getByText(HINT_COUNT, { exact: true })).toHaveCount(0)
  await chapterBox(dialog).click()
  const options = page.getByRole('listbox', { name: 'Chương', exact: true }).getByRole('option')
  await expect(options).toHaveCount(11)
  await expect(page.getByRole('option', { name: 'Chương 10', exact: true })).toBeVisible()
  await expect(page.getByRole('option', { name: 'Chương 11', exact: true })).toHaveCount(0)
})

test('error-report.select.search: typing filters the chapter list ignoring accents and case', async ({ page, context }) => {
  await setup(context)
  await openPopup(page)
  const dialog = await openReport(page)
  await chapterBox(dialog).fill('chuong 12')
  await expect(page.getByRole('option', { name: 'Chương 12', exact: true })).toBeVisible()
  await expect(page.getByRole('option', { name: 'Chương 1', exact: true })).toHaveCount(0)
})

test('error-report.select.book-change: choosing another book resets the chapter to "File hỏng"', async ({ page, context }) => {
  await setup(context)
  await openPopup(page)
  const dialog = await openReport(page)
  await chapterBox(dialog).fill('Chương 5')
  await chapterBox(dialog).blur()
  await bookBox(dialog).click()
  await page.getByRole('option', { name: new RegExp(TRUYEN_2) }).click()
  await expect(bookBox(dialog)).toHaveValue(TRUYEN_2)
  await expect(chapterBox(dialog)).toHaveValue(BROKEN)
})

test('error-report.send.online: one POST with book, chapter and content, the form closes and the toast says it was sent', async ({ page, context }) => {
  const { posts } = await setup(context)
  const sheet = await openPopup(page)
  const dialog = await openReport(page)
  await dialog.getByLabel('Nội dung báo lỗi (tùy chọn)').fill('Trang 3 bị lỗi')
  await dialog.getByRole('button', { name: 'Xác nhận gửi', exact: true }).click()

  await expect(page.getByText(TOAST_SENT, { exact: true })).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Báo lỗi truyện', exact: true })).toHaveCount(0)
  await expect(sheet).toBeVisible()
  await expect.poll(() => posts.length).toBe(1)
  // config.test-values: the POST goes to the test form and the test entries 444, 555, 666.
  expect(posts[0].url).toBe(FORM_URL)
  expect(posts[0].body.get('entry.444')).toBe(DPK)
  expect(posts[0].body.get('entry.555')).toBe(BROKEN)
  expect(posts[0].body.get('entry.666')).toBe('Trang 3 bị lỗi')
  expect(posts).toHaveLength(1)
})

test('error-report.config.isolated: a docs.google.com request that is not stubbed is aborted', async ({ page, context }) => {
  await mockR2(context, { books: BOOKS })
  await page.goto('./')
  const outcome = await page.evaluate(async () => {
    try {
      await fetch('https://docs.google.com/forms/d/e/unstubbed/formResponse', { method: 'POST', mode: 'no-cors', body: 'a=b' })
      return 'sent'
    } catch {
      return 'aborted'
    }
  })
  expect(outcome).toBe('aborted')
})

test('error-report.send.offline: offline submit shows the hint, closes the form, toasts "saved" and posts nothing', async ({ page, context }) => {
  const { posts } = await setup(context)
  await page.goto('./')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await openPopup(page)
  await context.setOffline(true)
  const dialog = await openReport(page)
  await expect(dialog.getByText(HINT_OFFLINE, { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Xác nhận gửi', exact: true }).click()

  await expect(page.getByText(TOAST_OFFLINE, { exact: true })).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Báo lỗi truyện', exact: true })).toHaveCount(0)
  expect(posts, 'no POST while offline').toHaveLength(0)
})

test('error-report.send.resync: after reconnecting, the offline report is posted exactly once and the outbox empties', async ({ page, context }) => {
  const { posts } = await setup(context)
  await page.goto('./')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await openPopup(page)
  await context.setOffline(true)
  const dialog = await openReport(page)
  await dialog.getByRole('button', { name: 'Xác nhận gửi', exact: true }).click()
  await expect(page.getByText(TOAST_OFFLINE, { exact: true })).toBeVisible()
  expect(posts).toHaveLength(0)

  await context.setOffline(false)
  await expect.poll(() => posts.length).toBe(1)
  await page.waitForTimeout(1000)
  expect(posts, 'still exactly one POST').toHaveLength(1)
  expect(posts[0].body.get('entry.555')).toBe(BROKEN)
})

test('error-report.send.resync: after a reload the offline report is posted exactly once once back online', async ({ page, context }) => {
  const { posts } = await setup(context)
  await page.goto('./')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await openPopup(page)
  await context.setOffline(true)
  const dialog = await openReport(page)
  await dialog.getByRole('button', { name: 'Xác nhận gửi', exact: true }).click()
  await expect(page.getByText(TOAST_OFFLINE, { exact: true })).toBeVisible()

  await waitForOverlayDepth(page, 1)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(card(page)).toBeVisible()
  expect(posts, 'no POST after reload while offline').toHaveLength(0)
  await context.setOffline(false)
  await expect.poll(() => posts.length).toBe(1)
  await page.waitForTimeout(1000)
  expect(posts, 'still exactly one POST').toHaveLength(1)
})

test('error-report.layers.esc: Esc closes the open list first, then only the form; the popup stays', async ({ page, context }) => {
  await setup(context)
  const sheet = await openPopup(page)
  const dialog = await openReport(page)
  await chapterBox(dialog).click()
  const list = page.getByRole('listbox', { name: 'Chương', exact: true })
  await expect(list).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
  await expect(dialog).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Báo lỗi truyện', exact: true })).toHaveCount(0)
  await expect(sheet).toBeVisible()
})

test('error-report.layers.back: Back closes only the form, a second Back closes the popup', async ({ page, context }) => {
  await setup(context)
  const sheet = await openPopup(page)
  await openReport(page)
  await waitForOverlayDepth(page, 2)

  await page.goBack()
  await expect(page.getByRole('dialog', { name: 'Báo lỗi truyện', exact: true })).toHaveCount(0)
  await expect(sheet).toBeVisible()
  await waitForOverlayDepth(page, 1)

  await page.goBack()
  await expect(sheet).toHaveCount(0)
})

test('error-report.layers.toast: the result toast is visible above the still-open popup', async ({ page, context }) => {
  await setup(context)
  const sheet = await openPopup(page)
  const dialog = await openReport(page)
  await dialog.getByRole('button', { name: 'Xác nhận gửi', exact: true }).click()

  const toast = page.locator('[role="status"][aria-live="polite"]', { hasText: TOAST_SENT })
  await expect(toast).toBeVisible()
  await expect(sheet).toBeVisible()
  const covered = await toast.evaluate((el) => {
    const box = el.getBoundingClientRect()
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
    return !el.contains(hit)
  })
  expect(covered, 'toast is not covered by the popup').toBe(false)
})

test('error-report.layers.focus: focus enters the dialog, Tab stays inside it, and closing returns focus to the popup "Báo lỗi" button', async ({ page, context }) => {
  await setup(context)
  await openPopup(page)
  const dialog = await openReport(page)
  await expect(dialog).toBeFocused()

  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab')
    const inside = await dialog.evaluate((el) => el.contains(document.activeElement))
    expect(inside, `focus stays in the dialog after Tab ${i + 1}`).toBe(true)
  }

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Báo lỗi', exact: true })).toBeFocused()
})

test('error-report.dialog.layout.narrow / error-report.dialog.layout.wide: the card fits the viewport on mobile and is centred with a right-aligned submit on desktop', async ({ page, context }, info) => {
  await setup(context)
  await openPopup(page)
  const dialog = await openReport(page)
  const box = await dialog.boundingBox()
  const vw = page.viewportSize()!.width
  if (!box) throw new Error('dialog has no bounding box')

  if (info.project.name === 'mobile') {
    expect(box.x, 'inset from the left edge').toBeGreaterThanOrEqual(4)
    expect(box.x + box.width, 'inset from the right edge').toBeLessThanOrEqual(vw - 4)
    expect(box.y, 'card sits at the top').toBeLessThanOrEqual(16)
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
