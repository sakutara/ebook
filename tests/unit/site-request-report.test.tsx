import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/preact'
import { AppDB, type Book } from '../../src/db/db'
import { submitRequest } from '../../src/requests/request-repo'
import { normalize } from '../../src/domain/title'
import type { RequestFormConfig, ReportFormConfig } from '../../src/config'
import { RequestPage } from '../../src/ui/request/RequestPage'
import { ReportDialog, type ReportDialogProps } from '../../src/ui/report/ReportDialog'
import { setSiteStats, type SiteStats } from '../../src/stats/site-stats'
import { setOnline } from '../setup'

vi.mock('../../src/requests/request-repo', async (orig) => {
  const m = await orig<typeof import('../../src/requests/request-repo')>()
  return { ...m, submitRequest: vi.fn(m.submitRequest) }
})

const REQ_CFG: RequestFormConfig = { formId: 'test-form', entryTitle: '111', entryAuthor: '222', entryKey: '333' }
const REP_CFG: ReportFormConfig = { formId: 'test-form', entryBook: '111', entryChapter: '222', entryContent: '333' }

let db: AppDB
let stats: { [K in keyof SiteStats]: ReturnType<typeof vi.fn> }

beforeEach(() => {
  db = new AppDB(`site-request-report-${crypto.randomUUID()}`)
  setOnline(true)
  stats = {
    pageView: vi.fn(),
    bookViewed: vi.fn(),
    searched: vi.fn(),
    opened: vi.fn(),
    openFailed: vi.fn(),
    download: vi.fn(),
    appError: vi.fn(),
    touch: vi.fn(),
    requestSent: vi.fn(),
    reportSent: vi.fn(),
  }
  setSiteStats(stats as unknown as SiteStats)
})

afterEach(async () => {
  setSiteStats(null)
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

// ---- request page (scenario site-analytics.p2.request) ----

function renderRequestPage() {
  const flush = vi.fn(async () => {})
  render(<RequestPage db={db} formConfig={REQ_CFG} flush={flush} />)
  return { flush }
}

function fillRequest(label: string, value: string) {
  fireEvent.input(screen.getByLabelText(label), { target: { value } })
}

function submitRequestForm() {
  fireEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu' }))
}

describe('site analytics p2: request count', () => {
  it('site-analytics.p2.request.saved: a saved request counts once', async () => {
    renderRequestPage()
    fillRequest('Tên truyện', 'Phàm Nhân Tu Tiên')
    fillRequest('Tác giả (tùy chọn)', 'Vong Ngữ')
    submitRequestForm()
    await waitFor(() => expect(db.storyRequests.count()).resolves.toBe(1))
    await waitFor(() => expect(stats.requestSent).toHaveBeenCalledTimes(1))
  })

  it('site-analytics.p2.request.saved.offline: a request queued offline still counts once', async () => {
    setOnline(false)
    renderRequestPage()
    fillRequest('Tên truyện', 'Đấu Phá Thương Khung')
    submitRequestForm()
    await waitFor(() => expect(db.storyRequests.count()).resolves.toBe(1))
    await waitFor(() => expect(stats.requestSent).toHaveBeenCalledTimes(1))
  })

  it('site-analytics.p2.request.duplicate: a repeated request is not counted', async () => {
    // Seeded 60 s ago so the submit throttle (10 s) does not refuse before the duplicate check.
    await submitRequest(db, { title: 'Phàm Nhân Tu Tiên', author: 'Vong Ngữ' }, Date.now() - 60_000)
    renderRequestPage()
    fillRequest('Tên truyện', 'Phàm Nhân Tu Tiên')
    fillRequest('Tác giả (tùy chọn)', 'Vong Ngữ')
    submitRequestForm()
    expect(await screen.findByText('Bạn đã yêu cầu truyện này')).toBeTruthy()
    expect(stats.requestSent).not.toHaveBeenCalled()
  })

  it('site-analytics.p2.request.too-soon: a request within 10 s is not counted', async () => {
    await submitRequest(db, { title: 'Truyện Đầu', author: '' }, Date.now() - 3000)
    renderRequestPage()
    fillRequest('Tên truyện', 'Truyện Thứ Hai')
    submitRequestForm()
    expect(await screen.findByText(/Vui lòng đợi \d+ giây rồi gửi tiếp/)).toBeTruthy()
    expect(stats.requestSent).not.toHaveBeenCalled()
  })

  it('site-analytics.p2.request.empty: an empty title is not counted', async () => {
    renderRequestPage()
    fillRequest('Tên truyện', ' !!! ')
    submitRequestForm()
    expect(await screen.findByText('Nhập tên truyện')).toBeTruthy()
    expect(stats.requestSent).not.toHaveBeenCalled()
  })

  it('site-analytics.p2.request.in-library: a title already in the library is not counted', async () => {
    await db.books.put(book('b1', 'Đấu Phá Thương Khung'))
    renderRequestPage()
    fillRequest('Tên truyện', 'Đấu Phá Thương Khung')
    submitRequestForm()
    expect(await screen.findByText('Truyện đã có trong thư viện')).toBeTruthy()
    expect(stats.requestSent).not.toHaveBeenCalled()
  })

  it.each([
    ['duplicate', { kind: 'duplicate', existing: {} }, 'Bạn đã yêu cầu truyện này'],
    ['too-soon', { kind: 'too-soon', waitSeconds: 4 }, /Vui lòng đợi \d+ giây rồi gửi tiếp/],
    ['in-library', { kind: 'in-library', bookTitle: 'X' }, 'Truyện đã có trong thư viện'],
  ])('site-analytics.p2.request.race-%s: submitRequest refusing after a passed check is not counted', async (_k, res, text) => {
    vi.mocked(submitRequest).mockResolvedValueOnce(res as never)
    renderRequestPage()
    fillRequest('Tên truyện', 'Truyện Mới Hoàn Toàn')
    submitRequestForm()
    expect(await screen.findByText(text)).toBeTruthy()
    expect(stats.requestSent).not.toHaveBeenCalled()
  })
})

// ---- report dialog (scenario site-analytics.p2.report) ----

async function seedBooks() {
  await db.books.bulkAdd([book('A', 'Phàm Nhân', { chapters: 3 }), book('C', 'Truyện Mới')])
}

async function renderReportDialog(over: Partial<ReportDialogProps> = {}) {
  const flush = vi.fn(async () => {})
  const props: ReportDialogProps = {
    db,
    formConfig: REP_CFG,
    flush,
    initial: {},
    defaultBroken: true,
    onClose: vi.fn(),
    onResult: vi.fn(),
    ...over,
  }
  render(<ReportDialog {...props} />)
  // The book list and a pre-chosen book load from IndexedDB after the first render.
  await new Promise((resolve) => setTimeout(resolve, 30))
  return { props, flush }
}

function reportBox(label: string): HTMLInputElement {
  return screen.getByRole('combobox', { name: label }) as HTMLInputElement
}

function submitReportForm() {
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận gửi' }))
}

describe('site analytics p2: report count', () => {
  it('site-analytics.p2.report.saved: a saved report counts once', async () => {
    await seedBooks()
    const { props } = await renderReportDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    await waitFor(() => expect(reportBox('Chương')).toHaveValue('File hỏng'))
    submitReportForm()
    await waitFor(() => expect(props.onClose).toHaveBeenCalledTimes(1))
    expect(stats.reportSent).toHaveBeenCalledTimes(1)
  })

  it('site-analytics.p2.report.saved.offline: a report kept offline still counts once', async () => {
    setOnline(false)
    await seedBooks()
    const { props } = await renderReportDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    await waitFor(() => expect(reportBox('Chương')).toHaveValue('File hỏng'))
    submitReportForm()
    await waitFor(() => expect(props.onClose).toHaveBeenCalledTimes(1))
    expect(stats.reportSent).toHaveBeenCalledTimes(1)
  })

  it('site-analytics.p2.report.too-soon: a second report within 10 s is not counted again', async () => {
    await seedBooks()
    const { props } = await renderReportDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    await waitFor(() => expect(reportBox('Chương')).toHaveValue('File hỏng'))
    submitReportForm()
    await waitFor(() => expect(props.onClose).toHaveBeenCalledTimes(1))
    expect(stats.reportSent).toHaveBeenCalledTimes(1)

    cleanup()
    const second = await renderReportDialog({ initial: { bookId: 'A' }, defaultBroken: true })
    await waitFor(() => expect(reportBox('Chương')).toHaveValue('File hỏng'))
    submitReportForm()
    expect(await screen.findByText(/Vui lòng đợi \d+ giây rồi gửi tiếp/)).toBeInTheDocument()
    expect(second.props.onClose).not.toHaveBeenCalled()
    expect(stats.reportSent).toHaveBeenCalledTimes(1)
  })

  it('site-analytics.p2.report.missing-book: a report without a book is not counted', async () => {
    await seedBooks()
    const { props } = await renderReportDialog({ defaultBroken: true })
    submitReportForm()
    expect(await screen.findByText('Chọn truyện')).toBeInTheDocument()
    expect(props.onResult).not.toHaveBeenCalled()
    expect(stats.reportSent).not.toHaveBeenCalled()
  })

  it('site-analytics.p2.report.missing-chapter: a report without a chapter is not counted', async () => {
    await seedBooks()
    const { props } = await renderReportDialog({ initial: { bookId: 'A' }, defaultBroken: false })
    await waitFor(() => expect(reportBox('Tên truyện')).toHaveValue('Phàm Nhân'))
    submitReportForm()
    expect(await screen.findByText('Chọn chương')).toBeInTheDocument()
    expect(props.onClose).not.toHaveBeenCalled()
    expect(stats.reportSent).not.toHaveBeenCalled()
  })
})
