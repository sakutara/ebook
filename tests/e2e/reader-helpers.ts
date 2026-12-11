import { expect, type Locator, type Page } from '@playwright/test'

export const BOOK_ID = 'sach-mau'
export const TITLE = 'Sách Mẫu'

/**
 * The loading overlay covers the text area until the book is open and the position restored.
 * The toast is also a role=status region but carries aria-live, and it must not hold this wait.
 */
export async function waitForReady(page: Page): Promise<void> {
  await expect(page.locator('[role="status"]:not([aria-live])')).toHaveCount(0)
  await expect.poll(() => marker(page)).not.toBeNull()
  // First book on this device: a tap-zone hint covers the page until it is tapped.
  const hint = page.getByRole('button', { name: 'Đã hiểu cách lật trang' })
  if (await hint.isVisible()) await hint.click()
  // The controls show for a moment when the book opens; start every test with them hidden.
  if (await chromeVisible(page)) await toggleChrome(page)
  await expect(page.getByRole('slider', { name: 'Vị trí trong truyện' })).toHaveCount(0)
}

/** Library: the card for a title (defaults to the first card named TITLE). */
export function bookCard(page: Page, title = TITLE): Locator {
  return page.getByRole('article', { name: title })
}

/**
 * Waits until the history entry carries the given overlay depth (0 = no overlay open). Closing an
 * overlay runs history.back() asynchronously; a reload or goto issued before it settles is
 * cancelled by Chromium (net::ERR_ABORTED).
 */
export async function overlaySettled(page: Page, depth = 0): Promise<void> {
  await page.waitForFunction((d) => ((history.state as { overlayDepth?: number } | null)?.overlayDepth ?? 0) === d, depth)
}

/** Opens the book from a fresh library load. */
export async function openFromLibrary(page: Page, card: Locator = bookEntry(page), bookId = BOOK_ID): Promise<void> {
  await page.goto('./')
  await openBook(page, card, bookId)
}

/**
 * The book wherever the library shows it: its card in "Tất cả truyện", or its item in the
 * "Đọc tiếp" row once it has reading progress (a book in that row is left out of the other lists).
 */
export function bookEntry(page: Page, title = TITLE): Locator {
  return bookCard(page, title).or(page.getByRole('button', { name: `Đọc tiếp ${title}`, exact: true }))
}

/** Taps a library card's cover (or a "Đọc tiếp" item), then "Đọc" in the sheet that opens. */
export async function tapRead(page: Page, card: Locator): Promise<void> {
  await openSheet(card)
  await page.getByRole('dialog').getByRole('button', { name: /^Đọc/ }).click()
}

/** Opens the book sheet from a library card or a "Đọc tiếp" item. */
export async function openSheet(card: Locator): Promise<void> {
  const cover = card.locator('[data-cover]')
  if ((await cover.count()) > 0) await cover.click()
  else await card.click()
}

/** Opens the book sheet, waits for its status line to match, and closes it again. */
export async function expectSheetStatus(page: Page, card: Locator, status: RegExp | string): Promise<void> {
  await openSheet(card)
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText(status)
  await dialog.getByRole('button', { name: 'Đóng' }).click()
  await expect(dialog).toHaveCount(0)
  await overlaySettled(page)
}

/** Opens a library card that is already on screen through its sheet, then waits for the reader to be ready. */
export async function openBook(page: Page, card: Locator = bookEntry(page), bookId = BOOK_ID): Promise<void> {
  await expect(card).toBeVisible()
  await tapRead(page, card)
  await expect(page).toHaveURL(new RegExp(`#/read/${bookId}$`))
  await waitForReady(page)
}

/** Text area = the foliate-view element that hosts the paginator. */
export async function tapTextArea(page: Page, fx: number): Promise<void> {
  const box = await page.locator('foliate-view').boundingBox()
  if (!box) throw new Error('foliate-view has no bounding box')
  await page.mouse.click(box.x + box.width * fx, box.y + box.height / 2)
}

/** Touch tap (touchstart + touchend) in the text area; needs a touch-capable context (mobile project). */
export async function touchTapTextArea(page: Page, fx: number): Promise<void> {
  const box = await page.locator('foliate-view').boundingBox()
  if (!box) throw new Error('foliate-view has no bounding box')
  await page.touchscreen.tap(box.x + box.width * fx, box.y + box.height / 2)
}

/** Page index inside the current section, as the paginator reports it. */
export async function pageNo(page: Page): Promise<number> {
  return page.evaluate(() => (document.querySelector('foliate-view') as unknown as { renderer: { page: number } }).renderer.page)
}

export function backButton(page: Page) {
  return page.getByRole('button', { name: 'Về thư viện' })
}

/** The reader controls are up when the position slider in the bottom bar is shown. */
export async function chromeVisible(page: Page): Promise<boolean> {
  return page.getByRole('slider', { name: 'Vị trí trong truyện' }).isVisible()
}

export async function toggleChrome(page: Page): Promise<void> {
  await tapTextArea(page, 0.5)
}

export async function showChrome(page: Page): Promise<void> {
  if (!(await chromeVisible(page))) {
    await toggleChrome(page)
    await expect(page.getByRole('slider', { name: 'Vị trí trong truyện' })).toBeVisible()
  }
}

/** Reads the bottom-bar percentage, showing the chrome for the read and restoring its state. */
export async function percent(page: Page): Promise<number> {
  const wasVisible = await chromeVisible(page)
  if (!wasVisible) await showChrome(page)
  const text = (await page.getByText(/(?:^|· )\d+%$/).textContent()) ?? ''
  const pct = /(\d+)%$/.exec(text.trim())?.[1] ?? ''
  if (!wasVisible) await toggleChrome(page)
  return Number(pct)
}

export interface Marker {
  chapter: number
  /** P for the original text, R for rewritten text (fixture v3). */
  kind: 'P' | 'R'
  para: number
}

/** First C<c>[PR]<n> marker in the current page's visible range, or null. */
export async function marker(page: Page): Promise<Marker | null> {
  return page.evaluate(() => {
    const view = document.querySelector('foliate-view') as unknown as { lastLocation?: { range?: Range } } | null
    const text = view?.lastLocation?.range?.toString() ?? ''
    const m = /C(\d+)([PR])(\d+)/.exec(text)
    return m ? { chapter: Number(m[1]), kind: m[2] as 'P' | 'R', para: Number(m[3]) } : null
  })
}

/** The marker as text, e.g. "C5P18", or null. */
export async function markerKey(page: Page): Promise<string | null> {
  const m = await marker(page)
  return m ? `C${m.chapter}${m.kind}${m.para}` : null
}

export async function chapterOf(page: Page): Promise<number | null> {
  return (await marker(page))?.chapter ?? null
}

export async function frameStyle(page: Page): Promise<{ fontSize: number; bg: string }> {
  return page.evaluate(() => {
    const view = document.querySelector('foliate-view') as unknown as {
      renderer: { getContents(): { doc: Document }[] }
    }
    const doc = view.renderer.getContents()[0].doc
    const cs = doc.defaultView!.getComputedStyle(doc.documentElement)
    return { fontSize: parseFloat(cs.fontSize), bg: cs.backgroundColor }
  })
}

/**
 * Picks a TOC entry. The desktop aside is visible on wide screens unless hidden; on narrow screens the
 * entry lives in the full-screen sheet opened from the chrome.
 */
export async function goToTocEntry(page: Page, label: string): Promise<void> {
  const aside = page.getByRole('complementary', { name: 'Mục lục' })
  if (await aside.isVisible()) {
    await aside.getByRole('button', { name: label, exact: true }).click()
    return
  }
  await showChrome(page)
  await page.getByRole('button', { name: 'Mục lục', exact: true }).click()
  await page.getByRole('dialog', { name: 'Mục lục' }).getByRole('button', { name: label, exact: true }).click()
}

/**
 * One ArrowRight page turn; waits until the visible marker changes. foliate keeps a 100 ms
 * navigation lock after each turn (it starts after the relocate event), so the next press waits
 * for that lock to release; a press inside it is dropped.
 */
export async function pressNext(page: Page): Promise<void> {
  const before = await markerKey(page)
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => markerKey(page)).not.toBe(before)
  await page.waitForTimeout(150)
}

/**
 * One page turn by key that cannot double-move: a press is repeated only while the marker is still
 * unchanged after a short wait (foliate drops a press made inside its navigation lock, and the lock
 * is not observable).
 */
async function pressUntilMoved(page: Page, key: 'ArrowLeft' | 'ArrowRight'): Promise<void> {
  const before = await markerKey(page)
  await expect(async () => {
    if ((await markerKey(page)) === before) await page.keyboard.press(key)
    await expect.poll(() => markerKey(page), { timeout: 400 }).not.toBe(before)
  }).toPass({ timeout: 10000 })
}

/** One ArrowLeft page turn; robust against the navigation lock without a fixed sleep. */
export async function pressPrev(page: Page): Promise<void> {
  await pressUntilMoved(page, 'ArrowLeft')
}

/** One ArrowRight page turn straight after another turn (robust against the navigation lock). */
export async function pressNextSoon(page: Page): Promise<void> {
  await pressUntilMoved(page, 'ArrowRight')
}

/** Leaves the reader through its back button. */
export async function backToLibrary(page: Page): Promise<void> {
  await showChrome(page)
  await backButton(page).click()
  await expect(page).toHaveURL(/\/(#\/)?$/)
}
