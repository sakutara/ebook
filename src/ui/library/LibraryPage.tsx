import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { AppDB, Book, BookFile, Progress } from '../../db/db'
import type { Services } from '../../services'
import type { ReportFormConfig } from '../../config'
import { catalogStatus, type CatalogStatus } from '../../catalog/catalog-sync'
import { READ_COUNTS_KEY, shownCounts, type ReadCountsValue } from '../../catalog/read-counts'
import { syncStatus } from '../../sync/sync-engine'
import { navigate, route } from '../../router'
import { clearProgress, saveProgress } from '../../progress/progress-repo'
import { getBookFile, CacheError, materializeBookBlob } from '../../cache/book-cache'
import { isSlug } from '../../domain/slug'
import { epubFileName } from '../../domain/file-name'
import { showToast } from '../toast-store'
import { useBackClose } from '../useBackClose'
import { ReportDialog, REPORT_TOAST } from '../report/ReportDialog'
import { useLiveQuery } from '../useLiveQuery'
import { Icon, IconButton } from '../icons/Icon'
import { removeSavedCopy } from '../cache-actions'
import { BookCard } from './BookCard'
import { formatReads } from '../../domain/read-count'
import { BookSheet } from './BookSheet'
import { siteStats } from '../../stats/site-stats'
import { CoverImage } from './CoverImage'
import { HotRow } from './HotRow'
import { authorOptions, buildCards, countQueryMatches, genreOptions, hotCards, sourceLangOptions, splitRecent, type CardModel } from './library-model'
import { author, clearFilters, filter, genre, listPages, query, sort, sourceLang } from './library-state'
import { FilterPanel } from './FilterPanel'
import { filterHash, filterShareText, parseFilterLink } from './filter-link'
import { SearchBar } from './SearchBar'
import { createSearchWatcher } from './search-stats'
import { useIncrementalList } from './useIncrementalList'

export interface LibraryPageProps {
  services: Pick<Services, 'db' | 'source' | 'config' | 'catalogSync'>
  /** Error report: absent when no report form is configured, so the popup has no "Báo lỗi" button. */
  report?: { formConfig: ReportFormConfig; flush: () => Promise<void> }
}

type FileMeta = Pick<BookFile, 'bookId' | 'md5' | 'modifiedTime'>
type ProgressMeta = Pick<Progress, 'bookId' | 'fraction' | 'deleted' | 'updatedAt'>

const SCROLL_KEY = 'library.scrollY'
/** Book last opened from the library; the grid scrolls it into view on return. */
const LAST_KEY = 'library.lastOpened'
/** Books read past this fraction count as finished and leave the "Đọc tiếp" row. */
const FINISHED = 0.99
/** Most books in each of the "new today" and "new this week" rows. */
const RECENT_LIMIT = 10
const GRID = 'grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]'

/** Web app link to `hash`. */
function appUrl(hash: string): string {
  const u = new URL(location.href)
  u.hash = hash
  u.search = ''
  return u.toString()
}

/** Link that reopens this book's popup in the web app. */
export function bookShareUrl(id: string): string {
  return appUrl(`#/truyen/${encodeURIComponent(id)}`)
}

/** Opens the share sheet, or copies the link where there is none. */
async function shareLink(data: { title: string; text: string; url: string }, copied: string): Promise<void> {
  try {
    if (typeof navigator.share === 'function') {
      await navigator.share(data)
      return
    }
    await navigator.clipboard.writeText(data.url)
    showToast(copied)
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return
    showToast('Không thể chia sẻ liên kết')
  }
}

async function shareBook(book: Book): Promise<void> {
  const text = book.author !== '' ? `${book.title} — ${book.author}` : book.title
  await shareLink({ title: book.title, text, url: bookShareUrl(book.id) }, 'Đã chép liên kết truyện')
}

function cacheErrorText(e: unknown): string {
  const kind = e instanceof CacheError ? e.kind : 'network'
  if (kind === 'offline') return 'Cần kết nối mạng để tải truyện này lần đầu'
  if (kind === 'quota') return 'Bộ nhớ đầy — hãy xoá bớt truyện đã lưu'
  if (kind === 'not-found') return 'Không tìm thấy truyện'
  return 'Không tải được truyện, thử lại sau'
}

function isAbortError(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { name?: unknown }).name === 'AbortError'
}

const pad = (n: number) => String(n).padStart(2, '0')

function statusLine(s: CatalogStatus): string | null {
  if (s.state === 'syncing') return 'Đang cập nhật…'
  if (s.state === 'error') return s.error ?? 'Cập nhật thất bại'
  return null
}

function syncTime(s: CatalogStatus): string | null {
  if (!s.lastSyncAt) return null
  const d = new Date(s.lastSyncAt)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Stores only the metadata needed for cards; blobs never enter component state. */
async function loadFiles(db: AppDB): Promise<FileMeta[]> {
  return (await db.bookFiles.toArray()).map((f) => ({
    bookId: f.bookId,
    md5: f.md5,
    modifiedTime: f.modifiedTime,
  }))
}

async function loadProgress(db: AppDB): Promise<ProgressMeta[]> {
  return (await db.progress.toArray()).map((p) => ({
    bookId: p.bookId,
    fraction: p.fraction,
    deleted: p.deleted,
    updatedAt: p.updatedAt,
  }))
}

/** Saves a cached blob through an object URL, using the given file name. */
function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function LibraryPage({ services, report }: LibraryPageProps) {
  const { db, source, config, catalogSync } = services

  // `undefined` means "not delivered yet": the grid waits for all three queries.
  const books = useLiveQuery<Book[] | undefined>(() => db.books.orderBy('normTitle').toArray(), [db], undefined)
  const progress = useLiveQuery<ProgressMeta[] | undefined>(() => loadProgress(db), [db], undefined)
  const files = useLiveQuery<FileMeta[] | undefined>(() => loadFiles(db), [db], undefined)
  // Wrapped so "delivered with no row" (a device that never fetched counts) differs from "not delivered yet".
  const countsRow = useLiveQuery<{ value: ReadCountsValue | undefined } | undefined>(
    () => db.settings.get(READ_COUNTS_KEY).then((row) => ({ value: row?.value as ReadCountsValue | undefined })),
    [db],
    undefined,
  )
  const loaded = books !== undefined && files !== undefined && progress !== undefined && countsRow !== undefined
  const shown = useMemo(() => shownCounts(countsRow?.value, Date.now()), [countsRow])

  // Settled-search stats: one watcher per page. Its `onSettled` reads the catalog through a ref, so the
  // watcher never needs rebuilding. Nothing counts until the catalog has loaded and is non-empty.
  const catalog = useRef({ books, loaded })
  catalog.current = { books, loaded }
  // Only a loaded, non-empty catalog can count. Checked before a query starts its wait as well as when
  // it settles: a query typed earlier would otherwise be marked as reported and never counted later.
  const countable = () => {
    const now = catalog.current
    return now.loaded && !!now.books && now.books.length > 0
  }
  const [searchWatcher] = useState(() =>
    createSearchWatcher({
      onSettled: (raw) => {
        const now = catalog.current
        if (!countable() || !now.books) return
        // The full loaded list, not the filtered cards: filters never decide a zero result.
        siteStats().searched(raw, countQueryMatches(now.books, raw) === 0)
      },
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (id) => clearTimeout(id),
    }),
  )
  useEffect(() => () => searchWatcher.dispose(), [searchWatcher])

  const q = query.value
  const f = filter.value
  const g = genre.value
  const sl = sourceLang.value
  const a = author.value
  const s = sort.value
  const online = syncStatus.value.online
  const status = catalogStatus.value
  // A new search, filter or order reloads every list from its first page.
  const listKey = JSON.stringify([q, f, g, sl, a, s])
  // A query restored from an earlier visit is not a new search; later changes restart the settle timer.
  const queryMounted = useRef(false)
  // The query that came with a shared list link: the user did not type it.
  const linkedQuery = useRef<string | null>(null)
  useEffect(() => {
    if (!queryMounted.current) {
      queryMounted.current = true
      return
    }
    const linked = linkedQuery.current
    linkedQuery.current = null
    if (q === linked || !countable()) return
    searchWatcher.change(q)
  }, [q, searchWatcher])

  // Rank snapshot: the order of the "reads" list and the hot row. Taken on mount, on a new listKey,
  // when a refresh-button sync resolves, and when there is none yet and counts arrive. Live numbers
  // (`shown`) only change the text, never the order.
  const latestShown = useRef(shown)
  latestShown.current = shown
  const [rank, setRank] = useState<Record<string, number> | undefined>(undefined)
  useLayoutEffect(() => {
    setRank(latestShown.current)
  }, [listKey])
  useEffect(() => {
    if (rank === undefined && shown !== undefined) setRank(shown)
  }, [rank, shown])
  // The live query may not have re-run yet when a sync resolves, so the stored counts are read directly.
  const takeSnapshot = () =>
    void db.settings.get(READ_COUNTS_KEY).then(
      (row) => setRank(shownCounts(row?.value as ReadCountsValue | undefined, Date.now())),
      () => setRank(latestShown.current),
    )
  const storedReads = useMemo(() => shown !== undefined && Object.values(shown).some((n) => n > 0), [shown])

  // Nothing is listed until all three queries have delivered, so no card renders without its badges.
  const catalogCards = useMemo(
    () =>
      loaded
        ? buildCards(books ?? [], files ?? [], progress ?? [], { q: '', saved: false, genre: '', author: '' }, { shown })
        : [],
    [loaded, books, files, progress, shown],
  )
  const cards = useMemo(
    () =>
      loaded
        ? buildCards(books ?? [], files ?? [], progress ?? [], { q, saved: f === 'saved', genre: g, sourceLang: sl, author: a, sort: s }, { shown, rank })
        : [],
    [loaded, books, files, progress, shown, rank, q, f, g, sl, a, s],
  )
  // "Truyện mới" rows only show on the plain library view; searching or filtering lists every match below.
  const showRecentRows = q === '' && g === '' && sl === '' && a === '' && f === 'all'
  // Started but unfinished books, most recently read first.
  const continueCards = useMemo(() => {
    if (!loaded) return []
    const updated = new Map((progress ?? []).filter((x) => x.deleted === 0).map((x) => [x.bookId, x.updatedAt]))
    return catalogCards
      .filter((c) => c.fraction !== undefined && c.fraction > 0 && c.fraction < FINISHED)
      .sort((x, y) => (updated.get(y.book.id) ?? 0) - (updated.get(x.book.id) ?? 0))
      .slice(0, 12)
  }, [loaded, catalogCards, progress])
  const showContinue = showRecentRows && continueCards.length > 0
  // Books already in "Đọc tiếp" are left out of every other list.
  const continueIds = useMemo(
    () => new Set(showContinue ? continueCards.map((c) => c.book.id) : []),
    [showContinue, continueCards],
  )
  // "Truyện hot": the filtered books (before paging) ranked by the snapshot, minus the
  // books already in "Đọc tiếp" so the row still gets up to 10 others.
  const hotList = useMemo(
    () => (loaded ? hotCards(cards.filter((c) => !continueIds.has(c.book.id)), rank) : []),
    [loaded, cards, continueIds, rank],
  )
  // Books in the hot row are left out of every list below it.
  const hotIds = useMemo(() => new Set(hotList.map((c) => c.book.id)), [hotList])
  // The recent rows must not empty the main list: if nothing would be left for it, the week row is
  // dropped (its books return to the list), and if it is still empty, the day row is dropped too.
  const { recent, mainCards } = useMemo(() => {
    const split = loaded && showRecentRows ? splitRecent(catalogCards, Date.now()) : { day: [], week: [] }
    const unread = (list: CardModel[]) => list.filter((c) => !continueIds.has(c.book.id) && !hotIds.has(c.book.id))
    // Each row holds at most RECENT_LIMIT books; the day row's overflow (newer than any week book)
    // moves down into the week pool, and what the week row cannot hold goes on to the main list.
    const dayAll = unread(split.day)
    const day = dayAll.slice(0, RECENT_LIMIT)
    const week = [...dayAll.slice(RECENT_LIMIT), ...unread(split.week)].slice(0, RECENT_LIMIT)
    const without = (rows: CardModel[]) => {
      const hidden = new Set(rows.map((c) => c.book.id))
      return unread(cards).filter((c) => !hidden.has(c.book.id))
    }
    let main = without([...day, ...week])
    if (main.length > 0) return { recent: { day, week }, mainCards: main }
    main = without(day)
    if (main.length > 0) return { recent: { day, week: [] }, mainCards: main }
    return { recent: { day: [], week: [] }, mainCards: without([]) }
  }, [loaded, showRecentRows, catalogCards, cards, continueIds, hotIds])
  const paging = { resetKey: listKey, memory: listPages }
  const { visible, sentinelRef, hasMore } = useIncrementalList(mainCards, { ...paging, memoryId: 'main' })
  const dayList = useIncrementalList(recent.day, { ...paging, memoryId: 'recent-day', horizontal: true })
  const weekList = useIncrementalList(recent.week, { ...paging, memoryId: 'recent-week', horizontal: true })
  const recentRows = [
    { id: 'recent-day', title: 'Truyện mới trong ngày', total: recent.day.length, list: dayList },
    { id: 'recent-week', title: 'Truyện mới trong tuần', total: recent.week.length, list: weekList },
  ]

  // The reloaded list is read from the top. Skipped on mount, where the saved position is restored.
  const shownKey = useRef(listKey)
  useLayoutEffect(() => {
    if (shownKey.current === listKey) return
    shownKey.current = listKey
    window.scrollTo(0, 0)
  }, [listKey])

  const cachedIds = useMemo(() => new Set((files ?? []).map((x) => x.bookId)), [files])
  const genres = useMemo(() => genreOptions(books ?? [], cachedIds), [books, cachedIds])
  const sourceLangs = useMemo(() => sourceLangOptions(books ?? [], cachedIds), [books, cachedIds])
  const authors = useMemo(() => authorOptions(books ?? [], cachedIds), [books, cachedIds])
  // A selection with no matching option counts as "all" (buildCards ignores it the same way).
  const genreValue = genres.some((o) => o.value === g) ? g : ''
  const sourceLangValue = sourceLangs.some((o) => o.value === sl) ? sl : ''
  const authorValue = authors.some((o) => o.value === a) ? a : ''
  const hasFilters = q !== '' || g !== '' || sl !== '' || a !== ''
  const activeFilters = (f === 'saved' ? 1 : 0) + (genreValue !== '' ? 1 : 0) + (sourceLangValue !== '' ? 1 : 0) + (authorValue !== '' ? 1 : 0)
  // Offered once the options are known, so the link never drops a filter that is still loading.
  const canShare = loaded && (q !== '' || genreValue !== '' || sourceLangValue !== '' || authorValue !== '')
  const [filtersOpen, setFiltersOpen] = useState(false)
  // The search bar sticks just below the sticky app header, whatever its height.
  const [stickyTop, setStickyTop] = useState('3.5rem')
  useLayoutEffect(() => {
    const header = document.querySelector('header')
    if (!header) return
    const measure = () => setStickyTop(`${header.getBoundingClientRect().height}px`)
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  // Set once the saved scroll position has been restored (see below). Until then the page may be
  // shorter than the saved offset, and the browser's clamped scrollY must not overwrite it.
  const restored = useRef(false)

  // Remember the scroll position while scrolling (throttled to frames). Not written on unmount:
  // by then the reader has replaced the page and the browser has already clamped scrollY.
  // Layout effect so the listener is removed synchronously on unmount.
  useLayoutEffect(() => {
    let frame = 0
    const save = () => {
      frame = 0
      if (!restored.current) return
      try {
        sessionStorage.setItem(SCROLL_KEY, String(Math.round(window.scrollY)))
      } catch {
        // Storage unavailable: nothing to remember.
      }
    }
    const onScroll = () => {
      if (frame === 0) frame = requestAnimationFrame(save)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (frame !== 0) cancelAnimationFrame(frame)
    }
  }, [])

  // Restore once per mount, after the first render that has cards (or the catalog is known empty).
  useLayoutEffect(() => {
    if (restored.current || !loaded) return
    if (visible.length === 0 && catalogCards.length > 0) return
    restored.current = true
    try {
      const saved = Number(sessionStorage.getItem(SCROLL_KEY) ?? 0)
      if (saved > 0) window.scrollTo(0, saved)
      // Make sure the book just read is on screen, whatever the filter rows did to the offset.
      const last = sessionStorage.getItem(LAST_KEY)
      sessionStorage.removeItem(LAST_KEY)
      if (last) {
        const el = document.querySelector(`[data-book-id="${CSS.escape(last)}"]`)
        const rect = el?.getBoundingClientRect()
        if (el && rect && (rect.top < 0 || rect.bottom > window.innerHeight)) {
          el.scrollIntoView?.({ block: 'center' })
        }
      }
    } catch {
      // Storage or scrolling unavailable: start at the top.
    }
  }, [loaded, visible.length, catalogCards.length])

  // Fetch state per book id: percent while running (null = unknown total). Absent = idle.
  const [fetching, setFetching] = useState<Record<string, number | null>>({})
  const controllers = useRef(new Map<string, AbortController>())

  const setPct = (id: string, pct: number | null) => setFetching((m) => ({ ...m, [id]: pct }))
  const clearFetch = (id: string) =>
    setFetching((m) => {
      const { [id]: _drop, ...rest } = m
      return rest
    })

  /**
   * Fetches one book into the cache with progress, then runs `then` with the stored blob.
   * A second start for the same book while it runs is ignored. Abort stays silent; other failures toast.
   */
  const startFetch = async (book: Book, then: (blob: Blob) => void): Promise<void> => {
    const id = book.id
    if (controllers.current.has(id)) return
    const controller = new AbortController()
    controllers.current.set(id, controller)
    setPct(id, 0)
    try {
      const res = await getBookFile(
        { db, source },
        id,
        {
          // Ignore progress from a request that was already cancelled or replaced.
          onProgress: (pct) => {
            if (controllers.current.get(id) === controller && !controller.signal.aborted) setPct(id, pct)
          },
          signal: controller.signal,
        },
      )
      then(res.blob)
    } catch (e) {
      if (!isAbortError(e)) showToast(cacheErrorText(e))
    } finally {
      controllers.current.delete(id)
      clearFetch(id)
    }
  }

  const onCancel = (id: string) => controllers.current.get(id)?.abort()

  const openReader = (id: string) => {
    try {
      sessionStorage.setItem(LAST_KEY, id)
    } catch {
      // Storage unavailable: the scroll position alone is restored.
    }
    navigate(`#/read/${encodeURIComponent(id)}`)
  }

  // The action sheet for the tapped cover. Read the card fresh from the list on each render so
  // its badges follow downloads and removals while it is open.
  const [sheetId, setSheetId] = useState<string | null>(null)
  // A shared link (#/truyen/<id>) opens that book's popup, then leaves the hash at the library.
  const shared = route.value
  // The `book` route already counted its page view (main.tsx); the popup it opens must not count again.
  const sheetFromRoute = useRef(false)
  useEffect(() => {
    if (shared.name !== 'book') return
    sheetFromRoute.current = true
    setSheetId(shared.id)
    navigate('#/', { replace: true })
  }, [shared])
  // A shared list link replaces the filters with its own, then leaves the hash at the library.
  useEffect(() => {
    if (shared.name !== 'filtered') return
    const linked = parseFilterLink(shared.link)
    if (linked.q !== query.value) linkedQuery.current = linked.q
    query.value = linked.q
    genre.value = linked.genre
    sourceLang.value = linked.sourceLang
    author.value = linked.author
    sort.value = linked.sort
    filter.value = 'all'
    setSheetId(null)
    // The list is new to the reader: start at the top, not at an earlier visit's position.
    try {
      sessionStorage.removeItem(SCROLL_KEY)
      sessionStorage.removeItem(LAST_KEY)
    } catch {
      // Storage unavailable: there is no position to drop.
    }
    navigate('#/', { replace: true })
  }, [shared])
  // Count a `book` page view once, on the closed -> open transition of the popup (not on re-render).
  const sheetOpen = sheetId !== null
  const sheetWasOpen = useRef(false)
  useEffect(() => {
    const opened = sheetOpen && !sheetWasOpen.current
    const closed = !sheetOpen && sheetWasOpen.current
    sheetWasOpen.current = sheetOpen
    if (closed) sheetFromRoute.current = false
    if (!opened) return
    // Opening a result settles the pending search at once.
    searchWatcher.flush()
    if (sheetFromRoute.current) {
      sheetFromRoute.current = false
      return
    }
    siteStats().pageView('book')
    if (sheetId !== null) siteStats().bookViewed(sheetId)
  }, [sheetOpen])
  const sheetCard = sheetId === null ? undefined : catalogCards.find((c) => c.book.id === sheetId)
  // The error report opened from the popup: the book it is for. Its own Back depth sits above the popup's.
  const [reportId, setReportId] = useState<string | null>(null)
  useBackClose(reportId !== null, () => setReportId(null))

  // Reading needs the file in the cache first: a cached book opens at once, otherwise fetch then open.
  const onRead = (card: CardModel) => {
    const id = card.book.id
    if (card.cached) {
      openReader(id)
      return
    }
    void startFetch(card.book, () => openReader(id))
  }

  const onDownload = async (card: CardModel) => {
    const { book } = card
    if (controllers.current.has(book.id)) return
    // Without a source nothing can be refreshed, so a cached copy is saved as it is.
    const useLocal = card.cached && (!card.stale || !source || !syncStatus.value.online || card.localOnly)
    if (useLocal) {
      const row = await db.bookFiles.get(book.id)
      if (row) {
        try {
          const { blob } = await materializeBookBlob(row.blob)
          if (blob.size > 0) {
            saveBlob(blob, epubFileName(book.title))
            return
          }
        } catch {
          // Broken legacy cached Blob: drop it and fall through to re-download if online.
          await db.bookFiles.delete(book.id)
        }
      }
    }
    // Offline or unconfigured and not cached: there is nothing to fetch.
    if (!source || !syncStatus.value.online) return
    // Uncached or stale: fetch into the cache once, then save that same copy to the device.
    void startFetch(book, (blob) => saveBlob(blob, epubFileName(book.title)))
  }

  // Without a source a book cannot be fetched, so the card treats the device as offline.
  const canFetch = online && source !== null
  const coverUrlOf = (b: Book): string | undefined =>
    source && b.inDrive === 1 && isSlug(b.id) ? source.coverUrl(b) : undefined


  /** Clears one book's reading position; the toast offers undo. */
  const onClearHistory = async (book: Book) => {
    const row = await clearProgress(db, book.id)
    if (!row) return
    const { updatedAt: _u, deleted: _d, ...input } = row
    showToast(`Đã xoá lịch sử đọc «${book.title}»`, 6000, {
      label: 'Hoàn tác',
      run: () => void saveProgress(db, input),
    })
  }

  const shareFilters = () => {
    const label = (options: { value: string; label: string }[], value: string) =>
      options.find((o) => o.value === value)?.label ?? ''
    const text = filterShareText({
      q: q.trim(),
      genre: label(genres, genreValue),
      sourceLang: label(sourceLangs, sourceLangValue),
      author: label(authors, authorValue),
    })
    const url = appUrl(filterHash({ q, genre: genreValue, sourceLang: sourceLangValue, author: authorValue, sort: s }))
    void shareLink({ title: 'Danh sách truyện', text, url }, 'Đã chép liên kết danh sách')
  }

  const line = statusLine(status)
  const syncedAt = syncTime(status)
  const syncing = status.state === 'syncing'

  return (
    <section class="py-3 xl:grid xl:grid-cols-[minmax(0,1fr)_17rem] xl:items-start xl:gap-8">
      <div class="flex min-w-0 flex-col gap-4">
      <div
        class="sticky z-[9] -mx-gutter -mt-3 flex flex-col gap-2.5 bg-surface px-gutter py-3"
        style={{ top: stickyTop }}
        onFocusOut={() => searchWatcher.flush()}
      >
        <div class="flex items-center gap-2">
          <SearchBar />
          {config && (
            <div class="flex shrink-0 flex-col items-center">
              <IconButton
                icon={status.state === 'error' ? 'retry' : 'refresh'}
                label={status.state === 'error' ? 'Thử lại' : 'Làm mới'}
                disabled={syncing}
                class={`!min-h-9 !min-w-9 [&_span]:size-5 ${syncing ? '[&_svg]:animate-spin motion-reduce:[&_svg]:animate-none' : ''}`}
                onClick={() => void catalogSync.sync({ force: true }).then(() => takeSnapshot())}
              />
              {syncedAt && (
                <span class="-mt-0.5 text-[0.6875rem] leading-none tabular-nums text-ink-muted" title="Cập nhật lần cuối">
                  {syncedAt}
                </span>
              )}
            </div>
          )}
          <span class="relative xl:hidden">
            <IconButton
              icon="sliders"
              label="Mở bộ lọc"
              pressed={filtersOpen}
              onClick={() => setFiltersOpen(true)}
            />
            {activeFilters > 0 && (
              <span
                aria-hidden="true"
                class="pointer-events-none absolute -end-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-accent px-1 text-xs font-semibold tabular-nums text-on-accent"
              >
                {activeFilters}
              </span>
            )}
          </span>
        </div>

        {(hasFilters || line) && (
          <div class="flex min-h-6 items-center justify-between gap-2 text-fluid-sm text-ink-muted">
            <span aria-live="polite" class={status.state === 'error' ? 'text-danger' : ''}>
              {hasFilters ? `${cards.length} truyện phù hợp` : line}
            </span>
            {hasFilters && (
              <div class="flex shrink-0 items-center">
                {canShare && (
                  <button
                    type="button"
                    onClick={shareFilters}
                    class="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-full px-3 font-medium text-accent hover:bg-surface-2"
                  >
                    <Icon name="share" class="size-4" />
                    Chia sẻ
                  </button>
                )}
                <button
                  type="button"
                  onClick={clearFilters}
                  class="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-full px-3 font-medium text-accent hover:bg-surface-2"
                >
                  <Icon name="close" class="size-4" />
                  Xoá bộ lọc
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {!config && (
        <p role="note" class="card flex items-center gap-2 p-3 text-fluid-sm text-ink-muted">
          <Icon name="cloud-off" class="size-5" />
          Chưa cấu hình máy chủ truyện
        </p>
      )}

      {showContinue && (
        <section aria-labelledby="continue-heading" class="flex flex-col gap-2">
          <h2 id="continue-heading" class="text-fluid-lg font-semibold">
            {`Đọc tiếp (${continueCards.length})`}
          </h2>
          <ul class="-mx-gutter flex snap-x gap-3 overflow-x-auto px-gutter pb-1 [scrollbar-width:none]">
            {continueCards.map((c) => (
              <li key={c.book.id} class="w-28 shrink-0 snap-start sm:w-32">
                <button
                  type="button"
                  data-continue
                  aria-label={`Đọc tiếp ${c.book.title}`}
                  onClick={() => setSheetId(c.book.id)}
                  class="flex w-full cursor-pointer flex-col gap-1.5 text-start"
                >
                  <span class="relative block">
                    <CoverImage book={{ title: c.book.title, normTitle: c.book.normTitle }} src={coverUrlOf(c.book)} />
                    <span class="absolute inset-x-0 bottom-0 h-1 overflow-hidden rounded-b-md bg-black/35">
                      <span class="block h-full bg-accent-on-ink" style={{ width: `${Math.round((c.fraction ?? 0) * 100)}%` }} />
                    </span>
                  </span>
                  <span class="line-clamp-1 text-fluid-sm font-medium">{c.book.title}</span>
                  <span class="-mt-1 text-xs tabular-nums text-ink-muted">
                    {fetching[c.book.id] !== undefined
                      ? 'Đang tải…'
                      : (c.fraction ?? 0) < 0.01
                        ? 'Vừa bắt đầu'
                        : `${Math.round((c.fraction ?? 0) * 100)}%`}
                  </span>
                  {(c.reads ?? 0) > 0 && (
                    <span class="-mt-1 truncate text-xs tabular-nums text-ink-muted">{formatReads(c.reads ?? 0)}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <HotRow
        cards={hotList}
        onOpen={(c) => setSheetId(c.book.id)}
        coverUrlOf={coverUrlOf}
        loading={!loaded && storedReads}
      />

      {recentRows.map(
        ({ id, title, total, list }) =>
          total > 0 && (
            <section key={id} aria-labelledby={`${id}-heading`} class="flex flex-col gap-2">
              <h2 id={`${id}-heading`} class="text-fluid-lg font-semibold">
                {`${title} (${total})`}
              </h2>
              <ul class="-mx-gutter flex snap-x gap-3 overflow-x-auto px-gutter pb-1 [scrollbar-width:thin]">
                {list.visible.map((c) => (
                  <li key={c.book.id} class="w-28 shrink-0 snap-start sm:w-32" data-recent-item>
                    <button
                      type="button"
                      data-book-id={c.book.id}
                      aria-label={c.book.title}
                      onClick={() => setSheetId(c.book.id)}
                      class="flex w-full cursor-pointer flex-col gap-1.5 text-start"
                    >
                      <CoverImage book={{ title: c.book.title, normTitle: c.book.normTitle }} src={coverUrlOf(c.book)} />
                      <span class="line-clamp-2 text-fluid-sm font-medium">{c.book.title}</span>
                      {(c.reads ?? 0) > 0 && (
                        <span class="-mt-1 truncate text-xs tabular-nums text-ink-muted">{formatReads(c.reads ?? 0)}</span>
                      )}
                    </button>
                  </li>
                ))}
                {list.hasMore && <li ref={list.sentinelRef} aria-hidden="true" class="w-px shrink-0" />}
              </ul>
            </section>
          ),
      )}

      {showRecentRows && mainCards.length > 0 && (
        <h2 class="-mb-1 text-fluid-lg font-semibold">{`Tất cả truyện (${mainCards.length})`}</h2>
      )}

      {(!loaded || (catalogCards.length === 0 && syncing)) && (
        <div class={GRID} aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} class="flex flex-col gap-2">
              <div class="aspect-[2/3] animate-pulse rounded-md bg-surface-2 motion-reduce:animate-none" />
              <div class="h-4 w-3/4 animate-pulse rounded bg-surface-2 motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      )}

      {loaded && catalogCards.length === 0 && !syncing && (
        <div class="flex flex-col items-center gap-2 py-12 text-center">
          <Icon name="library" class="size-10 text-ink-muted" />
          <p class="font-serif text-fluid-lg font-semibold">Chưa có truyện nào</p>
          <p class="max-w-xs text-fluid-sm text-ink-muted">
            {config ? 'Thư viện sẽ hiện ở đây sau khi cập nhật từ máy chủ.' : 'Cần cấu hình máy chủ truyện để tải danh sách.'}
          </p>
        </div>
      )}
      {loaded && catalogCards.length > 0 && cards.length === 0 && (
        <div class="flex flex-col items-center gap-2 py-12 text-center">
          <Icon name="search" class="size-10 text-ink-muted" />
          <p class="font-serif text-fluid-lg font-semibold">Không tìm thấy truyện nào</p>
          <p class="max-w-xs text-fluid-sm text-ink-muted">
            {f === 'saved' && !hasFilters ? 'Chưa có truyện nào được lưu trên máy.' : 'Thử từ khoá khác hoặc bỏ bớt bộ lọc.'}
          </p>
        </div>
      )}

      <div class={GRID}>
        {visible.map((card) => (
          <BookCard
            key={card.book.id}
            card={card}
            online={canFetch}
            coverUrl={coverUrlOf(card.book)}
            progress={fetching[card.book.id]}
            onOpen={(c) => setSheetId(c.book.id)}
            onCancel={() => onCancel(card.book.id)}
          />
        ))}
      </div>

      {hasMore && <div ref={sentinelRef} aria-hidden="true" />}

      {sheetCard && (
        <BookSheet
          card={sheetCard}
          online={canFetch}
          coverUrl={coverUrlOf(sheetCard.book)}
          onClose={() => setSheetId(null)}
          onShare={() => void shareBook(sheetCard.book)}
          onReport={report ? () => setReportId(sheetCard.book.id) : undefined}
          covered={reportId !== null}
          onClearHistory={
            sheetCard.fraction === undefined
              ? undefined
              : () => {
                  setSheetId(null)
                  void onClearHistory(sheetCard.book)
                }
          }
          onRead={() => {
            setSheetId(null)
            onRead(sheetCard)
          }}
          onDownload={() => {
            setSheetId(null)
            void onDownload(sheetCard)
          }}
          onRemoveSaved={() => {
            setSheetId(null)
            void removeSavedCopy(db, sheetCard.book.id, sheetCard.book.title)
          }}
        />
      )}
      {report && reportId !== null && (
        <ReportDialog
          db={db}
          formConfig={report.formConfig}
          flush={report.flush}
          initial={{ bookId: reportId }}
          defaultBroken
          onClose={() => setReportId(null)}
          onResult={(outcome) => showToast(REPORT_TOAST[outcome])}
        />
      )}
      </div>

      <FilterPanel
        authors={authors}
        authorValue={authorValue}
        sourceLangs={sourceLangs}
        sourceLangValue={sourceLangValue}
        genres={genres}
        genreValue={genreValue}
        resultCount={cards.length}
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
      />
    </section>
  )
}
