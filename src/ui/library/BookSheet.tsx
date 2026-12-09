import { useEffect, useRef } from 'preact/hooks'
import { isFacebookBrowser } from '../../domain/in-app-browser'
import { sourceLangLabel } from '../../domain/source-lang'
import { FacebookNotice } from '../FacebookNotice'
import { Icon, IconButton } from '../icons/Icon'
import { useBackClose } from '../useBackClose'
import { CoverImage } from './CoverImage'
import type { CardModel } from './library-model'

export interface BookSheetProps {
  card: CardModel
  /** False when the device is offline or no source is configured. */
  online: boolean
  coverUrl?: string
  onRead: () => void
  onDownload: () => void
  /** Removes the saved copy (with undo). Only offered for saved books. */
  onRemoveSaved: () => void
  onShare: () => void
  /** Clears this book's reading position (with undo). Only offered when the book has one. */
  onClearHistory?: () => void
  onClose: () => void
  /** Opens the error report for this book. Absent when no report form is configured (no button). */
  onReport?: () => void
  /** True while the report form sits on top: Esc is ignored and focus is left alone. */
  covered?: boolean
}

const MB_BYTES = 1048576

function sizeText(bytes: number): string {
  return `${(bytes / MB_BYTES).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB`
}

/**
 * The choice shown after tapping a cover: read the book, or download its EPUB file.
 * A bottom sheet on phones, a centred card from md. Back, Escape and the backdrop close it.
 */
export function BookSheet(p: BookSheetProps) {
  const { book, cached, stale, localOnly, fraction } = p.card
  const blocked = isFacebookBrowser()
  const canRead = p.online || cached
  const canDownload = p.online || cached
  const pct = fraction === undefined ? undefined : Math.round(fraction * 100)
  const actions = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  // Read through refs so the listeners below never need re-registering when `covered` changes.
  const coveredRef = useRef(p.covered ?? false)
  coveredRef.current = p.covered ?? false
  const onCloseRef = useRef(p.onClose)
  onCloseRef.current = p.onClose
  const wasCovered = useRef(coveredRef.current)

  useBackClose(true, p.onClose)

  useEffect(() => {
    actions.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !coveredRef.current) onCloseRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Phones: drag the sheet down to close it. Only starts when the touch begins with every
  // scrollable part of the sheet at its top, so scrolling the description still works.
  useEffect(() => {
    const el = dialog.current
    if (!el) return
    let active = false
    let dragging = false
    let startX = 0
    let startY = 0
    let startT = 0
    let dy = 0
    const isPhone = () => window.matchMedia?.('(max-width: 767px)').matches ?? false
    const scrolledAway = (target: EventTarget | null) => {
      for (let n = target instanceof Element ? target : null; n && n !== el; n = n.parentElement) {
        if (n.scrollTop > 0) return true
      }
      return false
    }
    const snapBack = () => {
      el.style.transition = 'transform 200ms ease-out'
      el.style.transform = ''
    }
    const onStart = (e: TouchEvent) => {
      active = isPhone() && e.touches.length === 1 && !scrolledAway(e.target)
      if (!active) return
      startX = e.touches[0].clientX
      startY = e.touches[0].clientY
      startT = e.timeStamp
      dy = 0
      dragging = false
    }
    const onMove = (e: TouchEvent) => {
      if (!active) return
      const dx = e.touches[0].clientX - startX
      dy = e.touches[0].clientY - startY
      if (!dragging) {
        if (dy < -8 || (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy))) {
          active = false
          return
        }
        if (dy < 8) return
        dragging = true
        el.style.transition = 'none'
      }
      el.style.transform = `translateY(${Math.max(0, dy)}px)`
    }
    const onEnd = (e: TouchEvent) => {
      if (!active) return
      active = false
      if (!dragging) return
      dragging = false
      const velocity = dy / Math.max(1, e.timeStamp - startT)
      if (dy > 120 || (dy > 40 && velocity > 0.6)) {
        el.style.transition = 'transform 180ms ease-in'
        el.style.transform = 'translateY(100%)'
        window.setTimeout(() => onCloseRef.current(), 180)
      } else {
        snapBack()
      }
    }
    const onCancel = () => {
      if (!dragging) return
      active = false
      dragging = false
      snapBack()
    }
    el.addEventListener('touchstart', onStart, { passive: true })
    el.addEventListener('touchmove', onMove, { passive: true })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onCancel)
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onCancel)
    }
  }, [])

  // When the form above closes, focus goes back to the "Báo lỗi" button that opened it.
  useEffect(() => {
    const now = p.covered ?? false
    if (wasCovered.current && !now) actions.current?.querySelector<HTMLButtonElement>('button[aria-label="Báo lỗi"]')?.focus()
    wasCovered.current = now
  }, [p.covered])

  const status = localOnly
    ? 'Chỉ còn trên máy · đã gỡ khỏi máy chủ'
    : stale
      ? 'Đã lưu · có bản mới trên máy chủ'
      : cached
        ? `Đã lưu trên máy · ${sizeText(book.size)}`
        : p.online
          ? `Chưa lưu · ${sizeText(book.size)}`
          : 'Chưa lưu · cần mạng để tải lần đầu'

  return (
    <div class="fixed inset-0 z-50 flex items-end justify-center md:items-center" role="presentation">
      <div class="absolute inset-0 bg-black/50 backdrop-blur-[1px]" aria-hidden="true" onClick={p.onClose} />
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="book-sheet-title"
        class="book-sheet relative flex w-full max-w-md flex-col rounded-t-3xl border border-line bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-ink shadow-float md:rounded-3xl"
      >
        <div aria-hidden="true" class="mx-auto -mt-2 mb-3 h-1 w-10 rounded-full bg-line md:hidden" />
        <div class="flex shrink-0 gap-4">
          <CoverImage book={{ title: book.title, normTitle: book.normTitle }} src={p.coverUrl} class="w-1/2 shrink-0" />
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <h2 id="book-sheet-title" class="line-clamp-3 font-serif text-fluid-lg font-semibold leading-snug">
              {book.title}
            </h2>
            {book.author !== '' && <p class="truncate text-fluid-sm text-ink-muted">{book.author}</p>}
            {book.sourceLang && sourceLangLabel(book.sourceLang) !== '' && (
              <p class="truncate text-xs text-ink-muted">{`Ngôn ngữ gốc: ${sourceLangLabel(book.sourceLang)}`}</p>
            )}
            <p class="mt-auto flex items-center gap-1.5 text-fluid-sm text-ink-muted">
              {cached && <Icon name="saved" class="size-4 text-accent" />}
              {status}
            </p>
            {pct !== undefined && pct > 0 && <p class="text-fluid-sm text-ink-muted">{`Đã đọc ${pct}%`}</p>}
          </div>
          <IconButton icon="close" label="Đóng" class="-me-2 -mt-2 size-11 shrink-0 self-start" onClick={p.onClose} />
        </div>

        {book.note !== undefined && book.note !== '' && (
          <p
            aria-label="Ghi chú"
            class="mt-4 max-h-40 shrink-0 overflow-y-auto whitespace-pre-line rounded-xl border border-line bg-surface-2 px-3 py-2 text-fluid-sm text-ink-muted"
          >
            {book.note}
          </p>
        )}

        {book.chapters !== undefined && (
          <p class="mt-3 shrink-0 text-fluid-sm font-medium text-ink">{`${book.chapters.toLocaleString('vi-VN')} chương`}</p>
        )}

        {book.description.trim() !== '' && (
          <p
            aria-label="Mô tả"
            class="mt-1 min-h-0 flex-1 overflow-y-auto whitespace-pre-line text-fluid-sm leading-relaxed text-ink-muted"
          >
            {book.description.trim()}
          </p>
        )}

        <div ref={actions} class="mt-auto flex shrink-0 flex-col gap-3 pt-5">
          {blocked && <FacebookNotice />}
          <div class="flex flex-wrap items-center justify-center gap-2">
            <IconButton
              icon={canRead ? 'read' : 'cloud-off'}
              label={canRead ? (pct ? 'Đọc tiếp' : 'Đọc truyện') : 'Cần mạng để đọc'}
              variant="primary"
              disabled={!canRead || blocked}
              class="size-14"
              onClick={p.onRead}
            />
            <IconButton
              icon={canDownload ? 'download' : 'cloud-off'}
              label={canDownload ? 'Tải tệp EPUB về máy' : 'Cần mạng để tải'}
              disabled={!canDownload || blocked}
              class="size-12 border border-line bg-surface-2"
              onClick={p.onDownload}
            />
            <IconButton icon="share" label="Chia sẻ truyện" class="size-12 border border-line bg-surface-2" onClick={p.onShare} />
          </div>
          {(p.onReport || p.onClearHistory || cached) && (
            <div class="flex flex-wrap items-center justify-center gap-2 border-t border-line pt-3">
              {p.onReport && (
                <IconButton icon="report" label="Báo lỗi" class="size-12 border border-line bg-surface-2" onClick={p.onReport} />
              )}
              {p.onClearHistory && (
                <IconButton icon="progress-clear" label="Xoá lịch sử đọc" variant="danger" class="size-12" onClick={p.onClearHistory} />
              )}
              {cached && (
                <IconButton icon="trash" label="Xoá bản lưu trên máy" variant="danger" class="size-12" onClick={p.onRemoveSaved} />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
