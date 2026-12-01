import { CoverImage } from './CoverImage'
import { formatReads, HOT_LIMIT } from '../../domain/read-count'
import type { Book } from '../../db/db'
import type { CardModel } from './library-model'

export interface HotRowProps {
  /** Already ranked by the page (highest reads first). Only cards with reads > 0 are shown, at most HOT_LIMIT. */
  cards: CardModel[]
  /** Opens the book sheet for the tapped item (same handler as the recent rows). */
  onOpen: (card: CardModel) => void
  /** Cover URL per book, as the recent rows use. Omitted: the titled placeholder shows. */
  coverUrlOf?: (book: Book) => string | undefined
  /** Dexie queries still pending: show the heading and a 4-item skeleton. */
  loading?: boolean
}

const SKELETON_ITEMS = 4

/**
 * "10 truyện hot nhất": sideways row of the most-read books. Rendered between "Đọc tiếp" and the
 * recent rows. Renders nothing when not loading and no card has reads > 0.
 */
export function HotRow({ cards, onOpen, coverUrlOf, loading = false }: HotRowProps) {
  const items = cards.filter((c) => (c.reads ?? 0) > 0).slice(0, HOT_LIMIT)
  if (!loading && items.length === 0) return null

  return (
    <section aria-labelledby="hot-heading" class="flex flex-col gap-2">
      <h2 id="hot-heading" class="text-fluid-lg font-semibold">
        10 truyện hot nhất
      </h2>
      <ul class="-mx-gutter flex snap-x gap-3 overflow-x-auto px-gutter pb-1 [scrollbar-width:thin]">
        {loading
          ? Array.from({ length: SKELETON_ITEMS }, (_, i) => (
              <li key={`skeleton-${i}`} aria-hidden="true" class="w-28 shrink-0 snap-start sm:w-32">
                <div aria-hidden="true" class="aspect-[2/3] animate-pulse rounded-md bg-surface-2 motion-reduce:animate-none" />
              </li>
            ))
          : items.map((c, i) => {
              const rank = i + 1
              const reads = c.reads ?? 0
              return (
                <li key={c.book.id} class="w-28 shrink-0 snap-start sm:w-32">
                  <button
                    type="button"
                    data-book-id={c.book.id}
                    aria-label={`Hạng ${rank}: ${c.book.title}, ${formatReads(reads)}`}
                    onClick={() => onOpen(c)}
                    class="relative flex w-full cursor-pointer flex-col gap-1.5 text-start"
                  >
                    <span class="relative block w-full">
                      <CoverImage
                        book={{ title: c.book.title, normTitle: c.book.normTitle }}
                        src={coverUrlOf?.(c.book)}
                      />
                      <span
                        aria-hidden="true"
                        class="absolute start-1.5 top-1.5 rounded-full bg-accent px-2 py-0.5 text-[0.7rem] font-semibold tabular-nums text-on-accent shadow-cover"
                      >
                        {rank}
                      </span>
                    </span>
                    <span class="flex min-h-[calc(2lh+2.5rem)] flex-col gap-0.5">
                      <span class="line-clamp-2 text-fluid-sm font-medium">{c.book.title}</span>
                      <span aria-hidden="true" class="truncate text-xs tabular-nums text-ink-muted">
                        {formatReads(reads)}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
      </ul>
    </section>
  )
}
