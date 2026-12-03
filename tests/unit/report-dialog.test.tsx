import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/preact'
import { AppDB, type Book } from '../../src/db/db'
import { normalize } from '../../src/domain/title'
import type { ReportFormConfig } from '../../src/config'
import { createErrorReportAdapter } from '../../src/sync/form-adapter'
import { createSyncEngine } from '../../src/sync/sync-engine'
import type { ChapterOptions } from '../../src/reports/report-options'
import { ReportDialog, REPORT_TOAST, type ReportDialogProps } from '../../src/ui/report/ReportDialog'
import type { TocEntry } from '../../src/ui/reader/TocPanel'
import { setOnline } from '../setup'

const CFG: ReportFormConfig = { formId: 'test-form', entryBook: '111', entryChapter: '222', entryContent: '333' }
const TOC: TocEntry[] = [
  { label: 'Chương 1', href: 'c1.xhtml' },
  { label: 'Chương 2: Gặp', href: 'c2.xhtml' },
]

// Lets a test replace loadChapterOptions with deferred stubs; unset, the real loader runs.
const loads = vi.hoisted(() => ({
  next: null as null | ((db: unknown, bookId: string) => Promise<ChapterOptions>),
}))

// Lets a test hold the book list back (listReportBooks) until it releases it.
const books = vi.hoisted(() => ({
  next: null as null | ((db: unknown) => Promise<unknown[]>),
}))

vi.mock('../../src/reports/report-options', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/reports/report-options')>()
  return {
    ...actual,
    listReportBooks: (db: AppDB) => (books.next ? books.next(db) : actual.listReportBooks(db)),
    loadChapterOptions: (db: AppDB, bookId: string, openToc?: TocEntry[]) =>
      loads.next ? loads.next(db, bookId) : actual.loadChapterOptions(db, bookId, openToc),
  }
})

let db: AppDB

beforeEach(() => {
  loads.next = null
  books.next = null
  // Fresh database per test: unique name, so fake-indexeddb state never leaks between tests.
  db = new AppDB(`report-dialog-test-${crypto.randomUUID()}`)
  setOnline(true)
})

afterEach(async () => {
  // Let in-flight Dexie reads from the last action settle before the database is closed.
  await new Promise((resolve) => setTimeout(resolve, 20))
  cleanup()
  db.close()
  await db.delete()
})

function book(id: string, title: string, over: Partial<Book> = {}): Book {
  return {
    id,
    name: `${title}.epub`,
    title,
    normTitle: normalize(title),
    author: 'Tác giả',
    normAuthor: 'tac gia',
    genres: [],
    description: '',
    size: 1,
    modifiedTime: 1,
    md5: 'm',
    inDrive: 1,
    lastSeenAt: 1,
    updatedAt: 1,
    ...over,
  }
}

/** Stands in for the sync engine with the real error-report adapter and an injected fetch. */
function engineFlush(fetchFn: typeof fetch) {
  const engine = createSyncEngine(db, createErrorReportAdapter(CFG, fetchFn))
  return () => engine.flush()
}

async function renderDialog(over: Partial<ReportDialogProps> = {}) {
  const fetchFn = vi.fn<typeof fetch>(async () => new Response(null))
  const flush = over.flush ?? vi.fn(engineFlush(fetchFn))
  const onClose = vi.fn()
  const onResult = vi.fn()
  const props: ReportDialogProps = {
    db,
    formConfig: CFG,
    flush,
    initial: {},
    defaultBroken: true,
    onClose,
    onResult,
    ...over,
    flush,
  }
  const utils = render(<ReportDialog {...props} />)
  // The book list and a pre-chosen book load from IndexedDB after the first render.
  await new Promise((resolve) => setTimeout(resolve, 30))
  return { ...utils, props, flush, fetchFn, onClose, onResult }
}

function box(label: string): HTMLInputElement {
  return screen.getByRole('combobox', { name: label }) as HTMLInputElement
}

function pickOption(label: string, text: string) {
  fireEvent.click(box(label))
  const list = within(screen.getByRole('listbox', { name: label }))
  fireEvent.click(list.getByRole('option', { name: (n) => n.startsWith(text) }))
}

function submit() {
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận gửi' }))
}

function content(): HTMLTextAreaElement {
  return screen.getByLabelText('Nội dung báo lỗi (tùy chọn)') as HTMLTextAreaElement
}

async function outboxRows() {
  return (await db.outbox.toArray()).filter((op) => op.type === 'errorReport.submit')
}

/** Seeds: A has 3 chapters, B has 2, C has no count, D has 4221 chapters and a corrupt saved file. */
async function seed() {
  await db.books.bulkAdd([
    book('A', 'Phàm Nhân', { chapters: 3 }),
    book('B', 'Đấu Phá', { chapters: 2 }),
    book('C', 'Truyện Mới'),
    book('D', 'Bộ Dài', { chapters: 4221 }),
    book('E', 'Bộ Hỏng', { chapters: 3 }),
  ])
  await db.bookFiles.put({
    bookId: 'E',
    blob: new Blob(['not a zip']),
    size: 8,
    md5: 'm',
    modifiedTime: 1,
    cachedAt: 1,
    lastOpenedAt: 1,
  })
}

describe('report-dialog', () => {
  it('error-report.prefill.popup: popup opens with the book filled and chapter File hỏng', async () => {
    await seed()
    await renderDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    await waitFor(() => expect(box('Tên truyện')).toHaveValue('Phàm Nhân'))
    expect(box('Chương')).toHaveValue('File hỏng')
    expect(box('Chương')).not.toBeDisabled()
  })

  it('error-report.prefill.reader: reader opens with the open book and the chapter on screen', async () => {
    await seed()
    await renderDialog({
      initial: { bookId: 'A', chapter: { href: 'c2.xhtml', label: 'Chương 2: Gặp' } },
      openToc: { bookId: 'A', toc: TOC },
      defaultBroken: false,
    })
    await waitFor(() => expect(box('Chương')).toHaveValue('Chương 2: Gặp'))
    expect(box('Tên truyện')).toHaveValue('Phàm Nhân')
  })

  it('error-report.prefill.reader.nochapter: reader without a chapter starts empty, required, with File hỏng listed', async () => {
    await seed()
    const { onResult } = await renderDialog({ initial: { bookId: 'A' }, defaultBroken: false })
    await waitFor(() => expect(screen.queryByText('Đang đọc mục lục…')).toBeNull())
    expect(box('Chương')).toHaveValue('')
    fireEvent.click(box('Chương'))
    expect(within(screen.getByRole('listbox', { name: 'Chương' })).getByRole('option', { name: 'File hỏng' })).toBeInTheDocument()
    submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('Chọn chương')
    expect(onResult).not.toHaveBeenCalled()
  })

  it('error-report.prefill.snapshot: a later change of the open chapter does not change the filled chapter', async () => {
    await seed()
    const first: ReportDialogProps = {
      db,
      formConfig: CFG,
      flush: vi.fn(async () => {}),
      initial: { bookId: 'A', chapter: { href: 'c1.xhtml', label: 'Chương 1' } },
      openToc: { bookId: 'A', toc: TOC },
      defaultBroken: false,
      onClose: vi.fn(),
      onResult: vi.fn(),
    }
    const { rerender } = render(<ReportDialog {...first} />)
    await waitFor(() => expect(box('Chương')).toHaveValue('Chương 1'))
    rerender(
      <ReportDialog
        {...first}
        initial={{ bookId: 'A', chapter: { href: 'c2.xhtml', label: 'Chương 2: Gặp' } }}
      />,
    )
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(box('Chương')).toHaveValue('Chương 1')
  })

  it('error-report.select.book-change: popup resets to File hỏng, reader clears, same book changes nothing', async () => {
    await seed()
    const popup = await renderDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    await waitFor(() => expect(box('Chương')).toHaveValue('File hỏng'))
    pickOption('Chương', 'Chương 2')
    expect(box('Chương')).toHaveValue('Chương 2')
    pickOption('Tên truyện', 'Phàm Nhân')
    expect(box('Chương')).toHaveValue('Chương 2')
    pickOption('Tên truyện', 'Đấu Phá')
    await waitFor(() => expect(box('Chương')).toHaveValue('File hỏng'))
    popup.unmount()

    await renderDialog({
      initial: { bookId: 'A', chapter: { href: 'c2.xhtml', label: 'Chương 2: Gặp' } },
      openToc: { bookId: 'A', toc: TOC },
      defaultBroken: false,
    })
    await waitFor(() => expect(box('Chương')).toHaveValue('Chương 2: Gặp'))
    pickOption('Tên truyện', 'Đấu Phá')
    await waitFor(() => expect(box('Tên truyện')).toHaveValue('Đấu Phá'))
    expect(box('Chương')).toHaveValue('')
  })

  it('error-report.chapters.loading: chapter box stays enabled and shows the loading hint until the chapters arrive', async () => {
    await seed()
    await renderDialog({ defaultBroken: true })
    pickOption('Tên truyện', 'Phàm Nhân')
    expect(box('Chương')).not.toBeDisabled()
    expect(screen.getByText('Đang đọc mục lục…')).toBeInTheDocument()
    expect(box('Chương')).toHaveValue('File hỏng')
    await waitFor(() => expect(screen.queryByText('Đang đọc mục lục…')).toBeNull())
    expect(box('Chương')).toHaveValue('File hỏng')
    fireEvent.click(box('Chương'))
    expect(screen.getByRole('option', { name: 'Chương 3' })).toBeInTheDocument()
  })

  it('error-report.chapters.race: A -> B -> A drops the stale first A load (token) and the late B load', async () => {
    await seed()
    const pending: Array<{ bookId: string; resolve: (r: ChapterOptions) => void }> = []
    loads.next = (_db, bookId) =>
      new Promise<ChapterOptions>((resolve) => {
        pending.push({ bookId, resolve })
      })
    await renderDialog({ defaultBroken: true })
    pickOption('Tên truyện', 'Phàm Nhân') // load 1: A, will be stale
    pickOption('Tên truyện', 'Đấu Phá') // load 2: B, will be late
    pickOption('Tên truyện', 'Phàm Nhân') // load 3: A again, current
    expect(pending.map((c) => c.bookId)).toEqual(['A', 'B', 'A'])
    const [staleA, lateB, currentA] = pending
    const chapter = (label: string): ChapterOptions => ({
      source: 'count',
      options: [{ id: label, label, value: label }],
    })
    currentA.resolve(chapter('Chương Hiện Tại'))
    await waitFor(() => expect(screen.queryByText('Đang đọc mục lục…')).toBeNull())
    // Same book id as the current choice, so only the token can drop it.
    staleA.resolve(chapter('Chương Cũ A'))
    lateB.resolve(chapter('Chương Của B'))
    await new Promise((resolve) => setTimeout(resolve, 30))
    fireEvent.click(box('Chương'))
    const options = screen.getAllByRole('option').map((o) => o.textContent)
    expect(options).toContain('Chương Hiện Tại')
    expect(options).not.toContain('Chương Cũ A')
    expect(options).not.toContain('Chương Của B')
  })

  it('error-report.chapters.manual: no list allows free text, kept on blur and sent as typed', async () => {
    await seed()
    const { flush } = await renderDialog({ defaultBroken: true, flush: vi.fn(async () => {}) })
    pickOption('Tên truyện', 'Truyện Mới')
    await waitFor(() => expect(screen.queryByText('Đang đọc mục lục…')).toBeNull())
    fireEvent.input(box('Chương'), { target: { value: 'Chương tự nhập' } })
    fireEvent.blur(box('Chương'))
    expect(box('Chương')).toHaveValue('Chương tự nhập')
    fireEvent.input(box('Chương'), { target: { value: 'file hong' } })
    fireEvent.blur(box('Chương'))
    expect(box('Chương')).toHaveValue('File hỏng')
    fireEvent.input(box('Chương'), { target: { value: 'Chương tự nhập' } })
    fireEvent.blur(box('Chương'))
    submit()
    await waitFor(async () => expect(await outboxRows()).toHaveLength(1))
    const [op] = await outboxRows()
    expect(op.payload).toMatchObject({ book: 'Truyện Mới', chapter: 'Chương tự nhập' })
    await waitFor(() => expect(flush).toHaveBeenCalledTimes(1))
  })

  it('error-report.chapters.corrupt: a corrupt saved file never fails the form and falls back to the count', async () => {
    await seed()
    await renderDialog({ defaultBroken: true })
    pickOption('Tên truyện', 'Bộ Hỏng')
    await waitFor(() => expect(screen.queryByText('Đang đọc mục lục…')).toBeNull())
    fireEvent.click(box('Chương'))
    expect(screen.getByRole('option', { name: 'Chương 3' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'File hỏng' })).toBeInTheDocument()
  })

  it('error-report.broken.send: File hỏng as the chapter is sent as exactly that text', async () => {
    await seed()
    const { fetchFn, onClose, onResult } = await renderDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    await waitFor(() => expect(box('Chương')).toHaveValue('File hỏng'))
    submit()
    await waitFor(() => expect(onResult).toHaveBeenCalledWith('sent'))
    expect(onClose).toHaveBeenCalled()
    const init = fetchFn.mock.calls[0][1]
    expect(new URLSearchParams(String(init?.body)).get('entry.222')).toBe('File hỏng')
  })

  it('error-report.broken.pinned: File hỏng is first and outside the 100-option window, hidden when it does not match', async () => {
    await seed()
    await renderDialog({ defaultBroken: true })
    pickOption('Tên truyện', 'Bộ Dài')
    await waitFor(() => expect(screen.queryByText('Đang đọc mục lục…')).toBeNull())
    fireEvent.click(box('Chương'))
    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(101)
    expect(options[0]).toHaveTextContent('File hỏng')
    expect(screen.getByText('Còn 4121 mục — gõ để tìm')).toBeInTheDocument()
    fireEvent.input(box('Chương'), { target: { value: 'Chương 4' } })
    expect(screen.queryByRole('option', { name: 'File hỏng' })).toBeNull()
  })

  it('error-report.broken.reader-keeps: reader keeps the current chapter and File hỏng can still be chosen', async () => {
    await seed()
    await renderDialog({
      initial: { bookId: 'A', chapter: { href: 'c2.xhtml', label: 'Chương 2: Gặp' } },
      openToc: { bookId: 'A', toc: TOC },
      defaultBroken: false,
    })
    await waitFor(() => expect(box('Chương')).toHaveValue('Chương 2: Gặp'))
    pickOption('Chương', 'File hỏng')
    expect(box('Chương')).toHaveValue('File hỏng')
  })

  it('error-report.send.online: one report with the three entries is queued, sent and the form closes', async () => {
    await seed()
    const { fetchFn, onClose, onResult } = await renderDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    await waitFor(() => expect(box('Chương')).toHaveValue('File hỏng'))
    fireEvent.input(content(), { target: { value: 'Trang 3 sai chính tả' } })
    submit()
    await waitFor(() => expect(onResult).toHaveBeenCalledWith('sent'))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(fetchFn).toHaveBeenCalledTimes(1)
    const init = fetchFn.mock.calls[0][1]
    const body = new URLSearchParams(String(init?.body))
    expect(body.get('entry.111')).toBe('Phàm Nhân')
    expect(body.get('entry.222')).toBe('File hỏng')
    expect(body.get('entry.333')).toBe('Trang 3 sai chính tả')
    expect(REPORT_TOAST.sent).toBe('Đã gửi báo lỗi')
  })

  it('error-report.send.missing: missing book or chapter is refused inline, focus goes to the first, nothing stored', async () => {
    await seed()
    const { onResult } = await renderDialog({ defaultBroken: true })
    submit()
    expect(await screen.findByText('Chọn truyện')).toHaveAttribute('role', 'alert')
    expect(box('Tên truyện')).toHaveAttribute('aria-invalid', 'true')
    expect(document.activeElement).toBe(box('Tên truyện'))
    expect(await outboxRows()).toHaveLength(0)
    expect(onResult).not.toHaveBeenCalled()
  })

  it('error-report.send.throttle: a second report within 10 seconds is refused and the form keeps its text', async () => {
    await seed()
    const { onClose, fetchFn } = await renderDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    await waitFor(() => expect(box('Chương')).toHaveValue('File hỏng'))
    fireEvent.input(content(), { target: { value: 'Lỗi thứ nhất' } })
    submit()
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    fireEvent.input(content(), { target: { value: 'Lỗi thứ hai' } })
    submit()
    expect(await screen.findByText(/Vui lòng đợi \d+ giây rồi gửi tiếp/)).toBeInTheDocument()
    expect(content()).toHaveValue('Lỗi thứ hai')
    expect(fetchFn).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('error-report.send.honeypot: a filled hidden field shows success and stores and posts nothing', async () => {
    await seed()
    const { fetchFn, onClose, onResult } = await renderDialog({ defaultBroken: true })
    const trap = document.querySelector<HTMLInputElement>('input[name="website"]')
    if (!trap) throw new Error('honeypot input missing')
    fireEvent.input(trap, { target: { value: 'http://spam.example' } })
    submit()
    await waitFor(() => expect(onResult).toHaveBeenCalledWith('sent'))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(await outboxRows()).toHaveLength(0)
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('error-report.send.busy: a double tap stores only one report', async () => {
    await seed()
    const { fetchFn, onResult } = await renderDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    await waitFor(() => expect(box('Chương')).toHaveValue('File hỏng'))
    fireEvent.input(content(), { target: { value: 'Một lần' } })
    submit()
    submit()
    await waitFor(() => expect(onResult).toHaveBeenCalledWith('sent'))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(fetchFn).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/Vui lòng đợi/)).toBeNull()
  })

  it('error-report.send.write-failure: a failed local write keeps the form open with its text', async () => {
    await seed()
    const { onClose, onResult } = await renderDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    await waitFor(() => expect(box('Chương')).toHaveValue('File hỏng'))
    fireEvent.input(content(), { target: { value: 'Giữ nguyên' } })
    db.close()
    submit()
    expect(await screen.findByText('Không lưu được báo lỗi, thử lại')).toBeInTheDocument()
    expect(content()).toHaveValue('Giữ nguyên')
    expect(onClose).not.toHaveBeenCalled()
    expect(onResult).not.toHaveBeenCalled()
  })

  it('error-report.send.offline: offline the report is kept, the form closes and the offline hint shows first', async () => {
    await seed()
    setOnline(false)
    const { flush, fetchFn, onClose, onResult } = await renderDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    expect(screen.getByText('Đang ngoại tuyến — báo lỗi sẽ được gửi khi có mạng')).toBeInTheDocument()
    await waitFor(() => expect(box('Chương')).toHaveValue('File hỏng'))
    submit()
    await waitFor(() => expect(onResult).toHaveBeenCalledWith('offline'))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(await outboxRows()).toHaveLength(1)
    expect(flush).not.toHaveBeenCalled()
    expect(fetchFn).not.toHaveBeenCalled()
    expect(REPORT_TOAST.offline).toBe('Đã lưu báo lỗi, sẽ gửi khi có mạng')
  })

  it('error-report.send.failure-keeps: a network error keeps the report queued and reports queued', async () => {
    await seed()
    const fetchFn = vi.fn<typeof fetch>(async () => {
      throw new TypeError('Failed to fetch')
    })
    const flush = engineFlush(fetchFn)
    const onResult = vi.fn()
    const onClose = vi.fn()
    render(
      <ReportDialog
        db={db}
        formConfig={CFG}
        flush={flush}
        initial={{ bookId: 'A' }}
        defaultBroken={true}
        onClose={onClose}
        onResult={onResult}
      />,
    )
    await waitFor(() => expect(box('Tên truyện')).toHaveValue('Phàm Nhân'))
    submit()
    await waitFor(() => expect(onResult).toHaveBeenCalledWith('queued'))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(await outboxRows()).toHaveLength(1)
    expect(REPORT_TOAST.queued).toBe('Chưa gửi được, sẽ tự gửi lại')
  })

  it('error-report.layers.esc: Esc closes only the open list, then only the form', async () => {
    await seed()
    const { onClose } = await renderDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    await waitFor(() => expect(box('Chương')).toHaveValue('File hỏng'))
    fireEvent.click(box('Chương'))
    expect(screen.getByRole('listbox', { name: 'Chương' })).toBeInTheDocument()
    fireEvent.keyDown(box('Chương'), { key: 'Escape' })
    expect(screen.queryByRole('listbox', { name: 'Chương' })).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.keyDown(box('Chương'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('error-report.layers.focus: a backdrop tap does not close the dialog and keeps the typed text', async () => {
    await seed()
    const { onClose } = await renderDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    await waitFor(() => expect(box('Chương')).toHaveValue('File hỏng'))
    fireEvent.input(content(), { target: { value: 'Giữ lại nội dung' } })
    const backdrop = screen.getByRole('dialog').parentElement?.firstElementChild as HTMLElement
    expect(backdrop).toHaveAttribute('aria-hidden', 'true')
    fireEvent.click(backdrop)
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(content()).toHaveValue('Giữ lại nội dung')
  })

  it('error-report.layers.focus: focus enters the dialog root, Tab is trapped in it and the honeypot is out of the tab order', async () => {
    await seed()
    await renderDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('tabindex', '-1')
    expect(document.activeElement).toBe(dialog)
    const submitBtn = screen.getByRole('button', { name: 'Xác nhận gửi' })
    submitBtn.focus()
    fireEvent.keyDown(submitBtn, { key: 'Tab' })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Đóng' }))
    fireEvent.keyDown(screen.getByRole('button', { name: 'Đóng' }), { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(submitBtn)
    const trap = document.querySelector<HTMLInputElement>('input[name="website"]')
    expect(trap?.tabIndex).toBe(-1)
    expect(trap?.closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it('error-report.layers.esc: Esc closes the form whatever element had focus before it opened (window listener, not the opener)', async () => {
    await seed()
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    const { onClose } = await renderDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    expect(document.activeElement).toBe(screen.getByRole('dialog'))
    fireEvent.keyDown(outside, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    outside.remove()
  })

  it('error-report.dialog.layout.narrow: card sits at the top with inset margins, scrolls, and inputs are at least 16 px', async () => {
    await seed()
    await renderDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    const dialog = screen.getByRole('dialog')
    expect(dialog.parentElement?.className).toContain('z-[60]')
    expect(dialog.className).toContain('inset-x-2')
    expect(dialog.className).toContain('top-[max(0.5rem,env(safe-area-inset-top))]')
    expect(dialog.className).toContain('max-h-[calc(100dvh-1rem)]')
    expect(dialog.className).toContain('overflow-y-auto')
    expect(box('Tên truyện').className).toContain('text-fluid-base')
    expect(content().className).toContain('text-fluid-base')
  })

  it('error-report.dialog.layout.wide: card is centred with a maximum width and the submit button is right-aligned', async () => {
    await seed()
    await renderDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    const dialog = screen.getByRole('dialog')
    expect(dialog.className).toContain('lg:max-w-lg')
    expect(dialog.className).toContain('lg:max-h-[90dvh]')
    expect(dialog.className).toContain('lg:m-auto')
    const submitBtn = screen.getByRole('button', { name: 'Xác nhận gửi' })
    expect(submitBtn.parentElement?.className).toContain('lg:items-end')
  })
})

describe('report-dialog: prefill applied late', () => {
  // The real loaders, bypassing the module mock above (the mock routes back to these stubs).
  const realOptions = () => vi.importActual<typeof import('../../src/reports/report-options')>('../../src/reports/report-options')
  /** Holds a promise until `release` is called; the value is produced on release. */
  function hold(): { gate: () => Promise<void>; release: () => void } {
    let open!: () => void
    const p = new Promise<void>((resolve) => {
      open = resolve
    })
    return { gate: () => p, release: open }
  }

  it('error-report.select.book-change: a prefilled book applied late keeps the chapter box element, typed text and focus', async () => {
    await seed()
    const bookGate = hold()
    const chapterGate = hold()
    books.next = async (d) => {
      await bookGate.gate()
      return (await realOptions()).listReportBooks(d as AppDB)
    }
    loads.next = async (d, bookId) => {
      await chapterGate.gate()
      return (await realOptions()).loadChapterOptions(d as AppDB, bookId)
    }
    await renderDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    const el = box('Chương')
    bookGate.release()
    await waitFor(() => expect(box('Tên truyện')).toHaveValue('Phàm Nhân'))
    expect(screen.getByText('Đang đọc mục lục…')).toBeInTheDocument()
    el.focus()
    fireEvent.input(el, { target: { value: 'Chương 2' } })
    chapterGate.release()
    await waitFor(() => expect(screen.queryByText('Đang đọc mục lục…')).toBeNull())
    expect(box('Chương')).toBe(el)
    expect(el).toHaveValue('Chương 2')
    expect(document.activeElement).toBe(el)
  })

  it('error-report.select.book-change: the reader chapter typed while the chapters load is not replaced by the open chapter', async () => {
    await seed()
    const bookGate = hold()
    const chapterGate = hold()
    books.next = async (d) => {
      await bookGate.gate()
      return (await realOptions()).listReportBooks(d as AppDB)
    }
    loads.next = async (d, bookId) => {
      await chapterGate.gate()
      return (await realOptions()).loadChapterOptions(d as AppDB, bookId)
    }
    await renderDialog({
      initial: { bookId: 'A', chapter: { href: 'c2.xhtml', label: 'Chương 2: Gặp' } },
      openToc: { bookId: 'A', toc: TOC },
      defaultBroken: false,
    })
    const el = box('Chương')
    bookGate.release()
    await waitFor(() => expect(box('Tên truyện')).toHaveValue('Phàm Nhân'))
    el.focus()
    fireEvent.input(el, { target: { value: 'Chương 1' } })
    chapterGate.release()
    await waitFor(() => expect(screen.queryByText('Đang đọc mục lục…')).toBeNull())
    expect(box('Chương')).toBe(el)
    expect(el).toHaveValue('Chương 1')
    expect(document.activeElement).toBe(el)
  })

  it('error-report.select.book-change: a refusal shown before the book list arrives survives the prefilled book', async () => {
    await seed()
    const bookGate = hold()
    books.next = async (d) => {
      await bookGate.gate()
      return (await realOptions()).listReportBooks(d as AppDB)
    }
    await renderDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('Chọn truyện')
    bookGate.release()
    await waitFor(() => expect(box('Tên truyện')).toHaveValue('Phàm Nhân'))
    expect(screen.getByRole('alert')).toHaveTextContent('Chọn truyện')
  })

  it('error-report.select.book-change: a user pick of another book remounts a fresh chapter box', async () => {
    await seed()
    await renderDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    await waitFor(() => expect(box('Chương')).toHaveValue('File hỏng'))
    pickOption('Chương', 'Chương 2')
    const el = box('Chương')
    pickOption('Tên truyện', 'Đấu Phá')
    await waitFor(() => expect(box('Chương')).toHaveValue('File hỏng'))
    expect(box('Chương')).not.toBe(el)
  })
})
