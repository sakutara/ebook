import { useState } from 'preact/hooks'
import { sortCombinedBooks, type BookSortKey, type CombinedBookRow, type SortDir } from '../site-summary'

/* M7: new data dims the body (M1a opacity, as DevicePanel) and then the new values show; reduced motion = instant. */
const M1A_RELOAD = 'transition-opacity duration-(--dur-fast) ease-(--ease-out) motion-reduce:transition-none'
/* M9: the active arrow changes colour only; rows never move, so no transform or layout transition exists here. */
const ARROW = 'transition-colors duration-(--dur-fast) ease-(--ease-out) motion-reduce:transition-none'
const TH = 'px-2 py-2 text-left font-medium text-ink-muted'
const TH_NUM = 'px-2 py-2 text-right font-medium text-ink-muted'
const SORT_BTN = 'inline-flex min-h-11 items-center gap-1 font-medium text-ink-muted'
const TD_TITLE = 'sticky left-0 bg-surface-2 px-2 py-2'
const TD_NUM = 'px-2 py-2 text-right tabular-nums'
const MORE_BTN = 'min-h-11 rounded-lg border border-line px-4 text-fluid-sm text-ink'
const CAPTION_PREFIX = 'Top truyện theo'
const EMPTY = 'Chưa có số liệu'
const SHOW_FIRST = 20

/** Header columns after the title, in display order. */
const COLUMNS: { key: BookSortKey; label: string }[] = [
  { key: 'views', label: 'Xem' },
  { key: 'opens', label: 'Mở' },
  { key: 'downloads', label: 'Tải' },
  { key: 'listens', label: 'Nghe' },
  { key: 'failures', label: 'Lỗi' },
]

const DEFAULT_KEY: BookSortKey = 'opens'
const DEFAULT_DIR: SortDir = 'desc'

export interface BooksTableProps {
  /** `summary.books` of the shared summary; null until the first load succeeds. */
  books: CombinedBookRow[] | null
  /** No row inside the range: the table is replaced by "Chưa có số liệu". */
  empty: boolean
  /** The shared request is in flight. */
  loading: boolean
  /** The shared request failed; the banner is rendered by the shell, this panel only dims. */
  error: string | null
  /** Browser is online; offline dims the table like an error. */
  online: boolean
}

const fmt = (n: number) => n.toLocaleString('vi-VN')

/**
 * Top truyện combined table (W5): views, opens, downloads, listens and failures per book.
 * Sort state lives here: default opens desc; a click on a header sorts that column desc, and a
 * second click on the active header flips it to asc. The first 20 rows show, then "Xem thêm".
 * Props only: it makes no request; the shell feeds `books` from the shared summary.
 * Titles are rendered as text nodes, never as HTML.
 */
export function BooksTable({ books, empty, loading, error, online }: BooksTableProps) {
  const [sort, setSort] = useState<{ key: BookSortKey; dir: SortDir }>({ key: DEFAULT_KEY, dir: DEFAULT_DIR })
  const [expanded, setExpanded] = useState(false)

  const pending = books === null && loading && !empty
  const dim = books !== null && (loading || error !== null || !online)
  const showBody = books !== null && !empty

  const sorted = books ? sortCombinedBooks(books, sort.key, sort.dir) : []
  const shown = expanded ? sorted : sorted.slice(0, SHOW_FIRST)
  const rest = sorted.length - shown.length
  const activeLabel = COLUMNS.find((c) => c.key === sort.key)?.label ?? ''

  const onHeaderClick = (key: BookSortKey) => {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
        : { key, dir: 'desc' },
    )
  }

  return (
    <section data-testid="books-table" aria-busy={loading} class="grid min-w-0 content-start gap-4">
      <h3 class="font-serif text-fluid-lg font-semibold">Top truyện</h3>

      {pending && <div class="h-40 rounded-lg bg-line/40 lg:h-64" aria-hidden="true" />}

      {empty && <p class="text-fluid-base text-ink-muted">{EMPTY}</p>}

      {showBody && (
        <div
          data-testid="books-body"
          class={`grid min-w-0 content-start gap-3 ${dim ? 'opacity-60' : 'opacity-100'} ${M1A_RELOAD}`}
        >
          <div class="overflow-x-auto">
            <table class="w-full text-fluid-sm">
              <caption class="mb-2 text-left text-fluid-sm text-ink-muted">{`${CAPTION_PREFIX} ${activeLabel}`}</caption>
              <thead>
                <tr class="border-b border-line">
                  <th scope="col" class={`${TH} sticky left-0 bg-surface-2`}>
                    Truyện
                  </th>
                  {COLUMNS.map((col) => {
                    const active = col.key === sort.key
                    return (
                      <th
                        key={col.key}
                        scope="col"
                        class={TH_NUM}
                        aria-sort={active ? (sort.dir === 'desc' ? 'descending' : 'ascending') : undefined}
                      >
                        <button
                          type="button"
                          aria-label={`Sắp xếp theo ${col.label}`}
                          class={`${SORT_BTN} justify-end`}
                          onClick={() => onHeaderClick(col.key)}
                        >
                          <span>{col.label}</span>
                          <span
                            aria-hidden="true"
                            class={`${ARROW} ${active ? 'text-accent' : 'text-ink-muted'}`}
                          >
                            {active && sort.dir === 'asc' ? '▴' : '▾'}
                          </span>
                        </button>
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.book} class="border-b border-line/60">
                    <td class={TD_TITLE}>{r.title ?? `khác (${r.book})`}</td>
                    <td class={TD_NUM}>{fmt(r.views)}</td>
                    <td class={TD_NUM}>{fmt(r.opens)}</td>
                    <td class={TD_NUM}>{fmt(r.downloads)}</td>
                    <td class={TD_NUM}>{fmt(r.listens)}</td>
                    <td class={TD_NUM}>{fmt(r.failures)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {!expanded && rest > 0 && (
            <button type="button" class={MORE_BTN} onClick={() => setExpanded(true)}>
              {`Xem thêm ${rest}`}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
