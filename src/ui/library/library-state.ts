import { signal } from '@preact/signals'
import type { SortMode } from './library-model'
import type { PageMemory } from './useIncrementalList'

/** Module-level so the search text and filters survive navigating to the reader and back. */
export const query = signal('')
export const filter = signal<'all' | 'saved'>('all')
/** Genre key (see genreKey); '' = all genres. */
export const genre = signal('')
/** Source language ISO 639-1 key (see sourceLangKey); '' = all languages. */
export const sourceLang = signal('')
/** normAuthor; '' = all authors. */
export const author = signal('')

/** Order of the main list. */
export const sort = signal<SortMode>('newest')

/** Pages loaded per library list, so coming back from the reader keeps them. */
export const listPages: PageMemory = new Map()

/** Resets search, genre, sourceLang and author. The "Tất cả"/"Đã lưu" choice is kept. */
export function clearFilters(): void {
  query.value = ''
  genre.value = ''
  sourceLang.value = ''
  author.value = ''
}
