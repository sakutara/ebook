import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { ReportFormConfig } from '../../config'
import type { AppDB } from '../../db/db'
import {
  BROKEN_FILE,
  BROKEN_ID,
  createLoadToken,
  listReportBooks,
  loadChapterOptions,
  matchCurrentChapter,
  type ChapterOptions,
  type ChapterSource,
  type ReportBook,
  type ReportOption,
} from '../../reports/report-options'
import { reportState, submitReport, type ReportResult } from '../../reports/report-repo'
import type { TocEntry } from '../reader/TocPanel'
import { IconButton, IconTextButton } from '../icons/Icon'
import { Combobox, type Choice } from './Combobox'
import { siteStats } from '../../stats/site-stats'

/**
 * Outcome of a confirmed report, passed to `onResult`. The host shows it with the existing Toast
 * (`showToast(REPORT_TOAST[outcome])`); the texts live here so they are defined once.
 */
export type ReportOutcome = 'sent' | 'offline' | 'queued'

export const REPORT_TOAST: Record<ReportOutcome, string> = {
  sent: 'Đã gửi báo lỗi',
  offline: 'Đã lưu báo lỗi, sẽ gửi khi có mạng',
  queued: 'Chưa gửi được, sẽ tự gửi lại',
}

export interface ReportDialogProps {
  db: AppDB
  formConfig: ReportFormConfig | null
  /** Pushes the outbox (the host's sync engine flush). Errors are swallowed here. */
  flush: () => Promise<void>
  /** Snapshot taken when the form opens. `chapter` is the chapter on screen (reader only). */
  initial: { bookId?: string; chapter?: { href?: string; label: string } }
  /** Popup: true, so the chapter starts and resets to "File hỏng". Reader: false. */
  defaultBroken: boolean
  /** The open book's table of contents (reader), so no second parse is needed. */
  openToc?: { bookId: string; toc: TocEntry[] }
  onClose: () => void
  onResult: (outcome: ReportOutcome) => void
}

const BROKEN: ReportOption = { id: BROKEN_ID, label: BROKEN_FILE, value: BROKEN_FILE }
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), textarea:not([disabled])'

interface Loaded {
  bookId: string
  source: ChapterSource
  options: ReportOption[]
}

function throttleText(waitSeconds: number): string {
  return `Vui lòng đợi ${waitSeconds} giây rồi gửi tiếp`
}

/** Sets or clears aria-invalid and aria-describedby on a Combobox input (the component has no aria props). */
function markInvalid(id: string, errId: string | null): void {
  const el = document.getElementById(id)
  if (!el) return
  if (errId) {
    el.setAttribute('aria-invalid', 'true')
    el.setAttribute('aria-describedby', errId)
  } else {
    el.removeAttribute('aria-invalid')
    el.removeAttribute('aria-describedby')
  }
}

function focusField(id: string): void {
  document.getElementById(id)?.focus()
}

async function outcomeOf(db: AppDB, opId: string): Promise<ReportOutcome> {
  const state = await reportState(db, opId).catch(() => 'waiting' as const)
  if (state === 'sent') return 'sent'
  return navigator.onLine ? 'queued' : 'offline'
}

export function ReportDialog(p: ReportDialogProps) {
  const { db, defaultBroken } = p
  const [books, setBooks] = useState<ReportBook[]>([])
  const [book, setBook] = useState<ReportBook | null>(null)
  const [gen, setGen] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const resetChapter: Choice<ReportOption> = defaultBroken ? { kind: 'item', item: BROKEN } : null
  const [chapter, setChapter] = useState<Choice<ReportOption>>(resetChapter)
  const [content, setContent] = useState('')
  // Honeypot: hidden from sight and assistive tech. Real users leave it empty.
  const [website, setWebsite] = useState('')
  const [bookErr, setBookErr] = useState<string | null>(null)
  const [chapterErr, setChapterErr] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)

  const busyRef = useRef(false)
  const mountedRef = useRef(true)
  const tokens = useState(() => createLoadToken())[0]
  const touchedRef = useRef(false)
  const pendingInitialRef = useRef<string | null>(p.initial.bookId ?? null)
  const initialChapterRef = useRef(p.initial.chapter)
  const openTocRef = useRef(p.openToc)
  openTocRef.current = p.openToc
  const onCloseRef = useRef(p.onClose)
  onCloseRef.current = p.onClose
  const rootRef = useRef<HTMLDivElement>(null)

  /**
   * Sets the book and starts loading its chapters. A user pick also resets the chapter (remounts the
   * chapter box, clears its query and errors). The prefilled book, applied when the list arrives,
   * leaves the chapter box, its text, focus, errors and any chapter the user already chose as they are.
   */
  function chooseBook(next: ReportBook, prefilled: boolean): void {
    if (book?.id === next.id) return
    setBook(next)
    if (!prefilled) {
      setBookErr(null)
      setChapterErr(null)
      setGen((g) => g + 1)
      setChapter(resetChapter)
      touchedRef.current = false
    }
    setLoaded(null)
    const token = tokens.next()
    const toc = openTocRef.current?.bookId === next.id ? openTocRef.current.toc : undefined
    loadChapterOptions(db, next.id, toc)
      .catch((): ChapterOptions => ({ source: 'none', options: [] }))
      .then((res) => {
        // A late result for an earlier book (or after unmount) is dropped.
        if (!mountedRef.current || !tokens.isCurrent(token)) return
        setLoaded({ bookId: next.id, source: res.source, options: res.options })
        if (pendingInitialRef.current !== next.id) return
        pendingInitialRef.current = null
        const cur = initialChapterRef.current
        if (!cur || touchedRef.current || res.options.length === 0) return
        const match = matchCurrentChapter(res.options, cur)
        if (match) setChapter({ kind: 'item', item: match })
      })
  }

  useEffect(() => {
    mountedRef.current = true
    let live = true
    listReportBooks(db)
      .then((list) => {
        if (!live) return
        setBooks(list)
        const id = pendingInitialRef.current
        const found = id === null ? undefined : list.find((b) => b.id === id)
        if (found) chooseBook(found, true)
        else pendingInitialRef.current = null
      })
      .catch(() => {
        if (live) setBooks([])
      })
    return () => {
      live = false
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  // Layout effect: focus and the Esc listener are in place in the same commit that shows the form.
  // A passive effect runs after paint, so a key pressed right after the form appears would miss it.
  useLayoutEffect(() => {
    rootRef.current?.focus()
    // Esc closes the form. An open option list handles Esc first and stops it from reaching window.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      onCloseRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    markInvalid('report-book', bookErr ? 'report-book-err' : null)
    markInvalid('report-chapter', chapterErr ? 'report-chapter-err' : null)
  })

  function onRootKeyDown(e: KeyboardEvent): void {
    const root = rootRef.current
    if (e.key !== 'Tab' || !root) return
    const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))
    if (items.length === 0) return
    const first = items[0]
    const last = items[items.length - 1]
    const active = document.activeElement
    if (e.shiftKey) {
      if (active === first || active === root) {
        e.preventDefault()
        last.focus()
      }
    } else if (active === last || !root.contains(active)) {
      e.preventDefault()
      first.focus()
    }
  }

  async function send(input: { book: string; chapter: string; content: string }): Promise<void> {
    busyRef.current = true
    setBusy(true)
    setNotice(null)
    try {
      let result: ReportResult
      try {
        result = await submitReport(db, input)
      } catch {
        setNotice('Không lưu được báo lỗi, thử lại')
        return
      }
      if (result.kind === 'too-soon') {
        setNotice(throttleText(result.waitSeconds))
        return
      }
      if (result.kind === 'missing-book') {
        setBookErr('Chọn truyện')
        focusField('report-book')
        return
      }
      if (result.kind === 'missing-chapter') {
        setChapterErr('Chọn chương')
        focusField('report-chapter')
        return
      }
      siteStats().reportSent()
      p.onClose()
      if (navigator.onLine) {
        try {
          await p.flush()
        } catch {
          // The op stays in the outbox; the outcome below reports it as queued.
        }
      }
      p.onResult(await outcomeOf(db, result.opId))
    } finally {
      busyRef.current = false
      if (mountedRef.current) setBusy(false)
    }
  }

  async function submitForm(e: Event): Promise<void> {
    e.preventDefault()
    if (busyRef.current || p.formConfig === null) return
    if (website.trim() !== '') {
      // Looks like a bot: pretend success, write nothing, post nothing.
      p.onResult('sent')
      p.onClose()
      return
    }
    const chapterValue = chapter === null ? null : chapter.kind === 'item' ? chapter.item.value : chapter.text
    if (book === null || chapterValue === null) {
      setBookErr(book === null ? 'Chọn truyện' : null)
      setChapterErr(chapterValue === null ? 'Chọn chương' : null)
      setNotice(null)
      focusField(book === null ? 'report-book' : 'report-chapter')
      return
    }
    await send({ book: book.value, chapter: chapterValue, content })
  }

  const current = loaded !== null && book !== null && loaded.bookId === book.id ? loaded : null
  const loading = book !== null && current === null
  const source = current?.source ?? null
  const options = current?.options ?? []
  const allowFree = source === 'none'

  let hint: string | null = null
  if (book === null) hint = 'Chọn truyện trước'
  else if (loading) hint = 'Đang đọc mục lục…'
  else if (source === 'count') hint = 'Truyện chưa lưu trên máy: chọn theo số thứ tự chương'
  else if (allowFree) hint = 'Chưa có danh sách chương: nhập chương hoặc chọn File hỏng'

  return (
    <div class="fixed inset-0 z-[60]">
      <div class="absolute inset-0 bg-black/50" aria-hidden="true" />
      <div
        ref={rootRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-title"
        tabIndex={-1}
        onKeyDown={onRootKeyDown}
        class="fixed inset-x-2 top-[max(0.5rem,env(safe-area-inset-top))] flex max-h-[calc(100dvh-1rem)] flex-col overflow-y-auto rounded-3xl border border-line bg-surface p-5 text-ink shadow-float outline-none lg:inset-0 lg:m-auto lg:h-fit lg:max-h-[90dvh] lg:w-full lg:max-w-lg"
      >
        <div class="flex items-start justify-between gap-2">
          <h2 id="report-title" class="text-fluid-lg font-semibold">
            Báo lỗi truyện
          </h2>
          <IconButton icon="close" label="Đóng" onClick={() => p.onClose()} />
        </div>

        <form class="mt-3 flex flex-col gap-3" onSubmit={(e) => void submitForm(e)}>
          <div aria-hidden="true" class="absolute -left-[10000px] top-auto h-px w-px overflow-hidden">
            <label for="report-website">Website</label>
            <input
              id="report-website"
              name="website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onInput={(e) => setWebsite(e.currentTarget.value)}
            />
          </div>

          <div class="flex flex-col gap-1">
            <label for="report-book" class="text-fluid-sm font-semibold">
              Tên truyện
            </label>
            <Combobox<ReportBook>
              id="report-book"
              ariaLabel="Tên truyện"
              items={books}
              itemKey={(b) => b.id}
              itemLabel={(b) => b.title}
              itemSub={(b) => b.author}
              value={book === null ? null : { kind: 'item', item: book }}
              onChange={(next) => {
                // A pick made by the user wins over the prefilled book still waiting for the list.
                pendingInitialRef.current = null
                if (next?.kind === 'item') chooseBook(next.item, false)
              }}
            />
            {bookErr && (
              <p id="report-book-err" role="alert" class="text-fluid-sm text-danger">
                {bookErr}
              </p>
            )}
          </div>

          <div class="flex flex-col gap-1">
            <label for="report-chapter" class="text-fluid-sm font-semibold">
              Chương
            </label>
            {/* Typing does not call onChange; the input event marks the chapter as chosen by the user. */}
            <div class="contents" onInput={() => (touchedRef.current = true)}>
              <Combobox<ReportOption>
                key={`chapter-${gen}`}
                id="report-chapter"
                ariaLabel="Chương"
                items={options}
                itemKey={(o) => o.id}
                itemLabel={(o) => o.label}
                pinned={BROKEN}
                value={chapter}
                onChange={(next) => {
                  touchedRef.current = true
                  setChapterErr(null)
                  setChapter(next)
                }}
                allowFree={allowFree}
                placeholder={allowFree ? 'Nhập chương' : 'Tìm và chọn chương'}
                disabled={book === null}
              />
            </div>
            {hint && (
              <p class="text-fluid-sm text-ink-muted" role={loading ? 'status' : undefined}>
                {hint}
              </p>
            )}
            {chapterErr && (
              <p id="report-chapter-err" role="alert" class="text-fluid-sm text-danger">
                {chapterErr}
              </p>
            )}
          </div>

          <div class="flex flex-col gap-1">
            <label for="report-content" class="text-fluid-sm font-semibold">
              Nội dung báo lỗi (tùy chọn)
            </label>
            <textarea
              id="report-content"
              rows={4}
              maxLength={2000}
              class="field text-fluid-base"
              value={content}
              onInput={(e) => setContent(e.currentTarget.value)}
            />
          </div>

          {!online && <p class="text-fluid-sm text-ink-muted">Đang ngoại tuyến — báo lỗi sẽ được gửi khi có mạng</p>}
          {notice && (
            <p role="alert" class="text-fluid-sm text-danger">
              {notice}
            </p>
          )}
          <div class="flex flex-col lg:items-end">
            <IconTextButton
              type="submit"
              icon="send"
              label="Xác nhận gửi"
              variant="primary"
              disabled={busy}
              class="w-full lg:w-auto"
            />
          </div>
        </form>
      </div>
    </div>
  )
}
