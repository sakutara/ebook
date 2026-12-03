import { test, expect, type Page } from '@playwright/test'
import { epubPath, mockR2, type MockBook, type R2MockController } from './r2-mock'
import {
  BOOK_ID,
  TITLE,
  backToLibrary,
  bookEntry,
  expectSheetStatus,
  chapterOf,
  goToTocEntry,
  marker,
  markerKey,
  openBook,
  openSheet,
  openFromLibrary,
  percent,
  pressNext,
  TITLE as BOOK_TITLE,
} from './reader-helpers'

type Version = Pick<MockBook, 'fixture' | 'md5' | 'updatedAt'>

const V1: Version = { fixture: 'book-v1.epub', md5: 'm1', updatedAt: '2026-11-01T00:00:00.000Z' }
const V2: Version = { fixture: 'book-v2.epub', md5: 'm2', updatedAt: '2026-11-10T00:00:00.000Z' }
const V3: Version = { fixture: 'book-v3.epub', md5: 'm3', updatedAt: '2026-11-10T00:00:00.000Z' }
const V4: Version = { fixture: 'book-v4.epub', md5: 'm4', updatedAt: '2026-11-10T00:00:00.000Z' }

const REFRESH = { name: 'Làm mới', exact: true } as const
const STALE_STATUS = /có bản mới trên máy chủ/
// The book sheet's status line (the book is in "Đọc tiếp", which has no badges).
const SAVED_STATUS = /Đã lưu trên máy/
const LOCAL_ONLY_STATUS = /Chỉ còn trên máy/
const OLD_COPY_TOAST = 'Đang đọc bản cũ — sẽ cập nhật khi có mạng'

function sachMau(version: Version, extra: Partial<MockBook> = {}): MockBook[] {
  return [{ id: BOOK_ID, title: BOOK_TITLE, ...version, ...extra }]
}

/**
 * Chapter 5 from the TOC, then ArrowRight until the page starts at paragraph 15 or later
 * (at most 30 presses). Returns that paragraph number.
 */
async function readChapter5ToParagraph15(page: Page): Promise<number> {
  await goToTocEntry(page, 'Chương 5')
  await expect.poll(() => chapterOf(page)).toBe(5)
  for (let press = 0; ; press++) {
    const m = await marker(page)
    if (m && m.chapter === 5 && m.kind === 'P' && m.para >= 15) return m.para
    if (press === 30) throw new Error('chapter 5 paragraph 15 not reached within 30 presses')
    await pressNext(page)
  }
}

/** Gives the 1 s debounced save time to land, then leaves the reader through its back button. */
async function leaveReader(page: Page): Promise<void> {
  await page.waitForTimeout(1500)
  await backToLibrary(page)
}

/**
 * Taps "Làm mới" and waits until the catalog has seen the new version (a download of the book
 * has started). Optionally waits for that download to finish.
 */
async function refreshCatalog(page: Page, r2: R2MockController, { waitForDownload = true } = {}): Promise<void> {
  const before = r2.count(epubPath(BOOK_ID))
  await page.getByRole('button', REFRESH).click()
  await expect.poll(() => r2.count(epubPath(BOOK_ID))).toBeGreaterThan(before)
  if (waitForDownload) await expectSheetStatus(page, bookEntry(page), SAVED_STATUS)
}

test.describe('resume', () => {
  test('progress.resume.same-version: reopening after a reload resumes at the same paragraph', async ({ page, context }) => {
    await mockR2(context, { books: sachMau(V1) })
    await openFromLibrary(page)
    const para = await readChapter5ToParagraph15(page)
    await leaveReader(page)

    await page.reload()
    await openBook(page)
    await expect.poll(() => markerKey(page)).toBe(`C5P${para}`)
  })

  test('progress.resume.after-refresh: after a v2 with one paragraph inserted, the same paragraph is shown', async ({ page, context }) => {
    const r2 = await mockR2(context, { books: sachMau(V1) })
    await openFromLibrary(page)
    const para = await readChapter5ToParagraph15(page)
    const M = `C5P${para}`
    await leaveReader(page)

    r2.setBooks(sachMau(V2))
    await refreshCatalog(page, r2)

    await openBook(page)
    await expect.poll(() => markerKey(page)).toBe(M)
    expect(r2.count(epubPath(BOOK_ID))).toBeGreaterThanOrEqual(2)

    await leaveReader(page)
    await openBook(page)
    await expect.poll(() => markerKey(page)).toBe(M)
  })

  test('progress.resume.ambiguous-snippet: a page starting mid-paragraph in repeated text resumes exactly after a v2 refresh', async ({ page, context }) => {
    const r2 = await mockR2(context, { books: sachMau(V1) })
    await openFromLibrary(page)
    await readChapter5ToParagraph15(page)
    // One more page: the new page starts mid-paragraph, where the filler text repeats in every paragraph.
    await pressNext(page)
    const M = await markerKey(page)
    expect(M).not.toBeNull()
    await leaveReader(page)

    r2.setBooks(sachMau(V2))
    await refreshCatalog(page, r2)

    await openBook(page)
    await expect.poll(() => markerKey(page)).toBe(M)
  })

  test('progress.resume.snippet-gone: when chapter 5 is rewritten, the same chapter and nearby paragraph are shown', async ({ page, context }) => {
    const r2 = await mockR2(context, { books: sachMau(V1) })
    await openFromLibrary(page)
    const para = await readChapter5ToParagraph15(page)
    await leaveReader(page)

    r2.setBooks(sachMau(V3))
    await refreshCatalog(page, r2)

    await openBook(page)
    await expect.poll(() => marker(page)).toMatchObject({ chapter: 5, kind: 'R' })
    const landed = await marker(page)
    expect(landed?.kind).toBe('R')
    expect(Math.abs((landed?.para ?? Number.NaN) - para)).toBeLessThanOrEqual(6)
  })

  test('progress.resume.section-gone: when chapter 5 is removed, the reading percentage stays within 5 points', async ({ page, context }) => {
    const r2 = await mockR2(context, { books: sachMau(V1) })
    await openFromLibrary(page)
    await readChapter5ToParagraph15(page)
    const before = await percent(page)
    await leaveReader(page)

    r2.setBooks(sachMau(V4))
    await refreshCatalog(page, r2)

    await openBook(page)
    const after = await percent(page)
    expect(Math.abs(after - before)).toBeLessThanOrEqual(5)
  })

  test('progress.resume.after-cache-clear: the position survives deleting the cached copy', async ({ page, context }) => {
    const r2 = await mockR2(context, { books: sachMau(V1) })
    await openFromLibrary(page)
    const para = await readChapter5ToParagraph15(page)
    await leaveReader(page)

    await page.getByRole('link', { name: 'Cài đặt' }).filter({ visible: true }).click()
    const clear = page
      .getByRole('button', { name: `Xoá bản lưu: ${TITLE}`, exact: true })
      .filter({ visible: true })
    await clear.click()
    await expect(clear).toHaveCount(0)

    const before = r2.count(epubPath(BOOK_ID))
    await openFromLibrary(page)
    await expect.poll(() => markerKey(page)).toBe(`C5P${para}`)
    expect(r2.count(epubPath(BOOK_ID))).toBe(before + 1)
  })

  test('progress.resume.reuploaded: a file re-uploaded under a new id resumes at the same paragraph', async ({ page, context }) => {
    const r2 = await mockR2(context, { books: sachMau(V1) })
    await openFromLibrary(page)
    const para = await readChapter5ToParagraph15(page)
    await leaveReader(page)

    r2.setBooks([{ id: 'sach-mau-2', title: BOOK_TITLE, ...V1, md5: 'm1b' }])
    await page.getByRole('button', REFRESH).click()
    // Progress follows the title, so both books sit in "Đọc tiếp": b1 (still cached) is local-only, b2 is not.
    const items = page.getByRole('button', { name: `Đọc tiếp ${TITLE}`, exact: true })
    await expect(items).toHaveCount(2)
    const dialog = page.getByRole('dialog')
    const localOnly: boolean[] = []
    for (const i of [0, 1]) {
      await openSheet(items.nth(i))
      localOnly.push(LOCAL_ONLY_STATUS.test(await dialog.innerText()))
      await dialog.getByRole('button', { name: 'Đóng' }).click()
      await expect(dialog).toHaveCount(0)
    }
    expect(localOnly.filter(Boolean)).toHaveLength(1)
    await openBook(page, items.nth(localOnly[0] ? 1 : 0), 'sach-mau-2')
    await expect.poll(() => markerKey(page)).toBe(`C5P${para}`)
  })

  test('cache.stale.open-online: opening right after the catalog sees v2 shows the new chapter 5', async ({ page, context }) => {
    const r2 = await mockR2(context, { books: sachMau(V1) })
    await openFromLibrary(page)
    await expect.poll(() => markerKey(page)).not.toBeNull()
    await backToLibrary(page)

    r2.setBooks(sachMau(V2))
    // Do not wait for the background re-download: opening must fetch v2 itself if needed.
    await refreshCatalog(page, r2, { waitForDownload: false })

    await openBook(page)
    await goToTocEntry(page, 'Chương 5')
    await expect.poll(() => markerKey(page)).toBe('C5P0')
  })

  test('cache.stale.offline: with a stale copy and no network the old copy opens with a notice', async ({ page, context }) => {
    const r2 = await mockR2(context, { books: sachMau(V1) })
    await openFromLibrary(page)
    await expect.poll(() => markerKey(page)).not.toBeNull()
    await backToLibrary(page)

    // Holds the v2 download so the copy stays stale while the network goes away.
    r2.setBooks(sachMau(V2, { delayMs: 5000 }))
    await refreshCatalog(page, r2, { waitForDownload: false })
    await expectSheetStatus(page, bookEntry(page), STALE_STATUS)

    await context.setOffline(true)
    await openBook(page)
    await expect(page.getByText(OLD_COPY_TOAST)).toBeVisible()
    await goToTocEntry(page, 'Chương 5')
    await expect.poll(() => markerKey(page)).toBe('C5P1')
  })

  test('cache.persist.removed-from-drive: a cached book that left the bucket still opens', async ({ page, context }) => {
    const r2 = await mockR2(context, { books: sachMau(V1) })
    await openFromLibrary(page)
    await expect.poll(() => markerKey(page)).not.toBeNull()
    await backToLibrary(page)

    const before = r2.count(epubPath(BOOK_ID))
    r2.setBooks([])
    await page.getByRole('button', REFRESH).click()
    await expectSheetStatus(page, bookEntry(page), LOCAL_ONLY_STATUS)

    await openBook(page)
    await expect.poll(() => marker(page)).not.toBeNull()
    expect(r2.count(epubPath(BOOK_ID))).toBe(before)
    expect(await chapterOf(page)).toBe(1)
  })
})
