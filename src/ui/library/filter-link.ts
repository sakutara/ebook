import type { SortMode } from './library-model'

/** The filters a shared list link carries. "Đã lưu" is per device, so it is never shared. */
export interface SharedFilters {
  q: string
  genre: string
  sourceLang: string
  author: string
  sort: SortMode
}

/** Filter, its `#/loc?…` parameter and its path segment when it is the only filter. */
const FIELDS = [
  ['q', 'tim', 'tim-kiem'],
  ['genre', 'theloai', 'the-loai'],
  ['sourceLang', 'nguon', 'nguon'],
  ['author', 'tacgia', 'tac-gia'],
] as const

type Field = (typeof FIELDS)[number][0]

const SORTS: SortMode[] = ['newest', 'az', 'reads']

// Genre and author keys are words joined by single spaces (see `normalize`), so hyphens reverse
// cleanly. A search is what the user typed and may hold hyphens of its own.
const toSegment = (field: Field, value: string) =>
  encodeURIComponent(field === 'q' ? value : value.replace(/ /g, '-'))

function fromSegment(field: Field, segment: string): string {
  let value = segment
  try {
    value = decodeURIComponent(segment)
  } catch {
    // A hand-typed `%`: take the text as it is.
  }
  return field === 'q' ? value : value.replace(/-/g, ' ')
}

/**
 * A single filter gets a readable path (`#/tac-gia/ma-ba-dung`); two or more become `#/loc?…`.
 * Empty values and the default order are left out.
 */
export function filterHash(filters: SharedFilters): string {
  const used = FIELDS.filter(([field]) => filters[field] !== '')
  const p = new URLSearchParams()
  if (used.length > 1) for (const [field, name] of used) p.set(name, filters[field])
  if (filters.sort !== 'newest') p.set('xep', filters.sort)
  const search = p.toString()
  if (used.length !== 1) return `#/loc?${search}`
  const [field, , path] = used[0]!
  return `#/${path}/${toSegment(field, filters[field])}${search && `?${search}`}`
}

/** Reads a list link without its `#`: `/tac-gia/…`, `/the-loai/…`, `/loc?…` and so on. */
export function parseFilterLink(link: string): SharedFilters {
  const [, path = '', search = ''] = /^\/([^?]*)(?:\?(.*))?$/.exec(link) ?? []
  const p = new URLSearchParams(search)
  const sort = p.get('xep') as SortMode
  const filters: SharedFilters = {
    q: p.get('tim') ?? '',
    genre: p.get('theloai') ?? '',
    sourceLang: p.get('nguon') ?? '',
    author: p.get('tacgia') ?? '',
    sort: SORTS.includes(sort) ? sort : 'newest',
  }
  const slash = path.indexOf('/')
  const single = FIELDS.find(([, , name]) => name === path.slice(0, slash))
  if (slash > 0 && single) filters[single[0]] = fromSegment(single[0], path.slice(slash + 1))
  return filters
}

/** The message sent with the link; takes the labels shown to the user, not the filter keys. */
export function filterShareText(labels: Pick<SharedFilters, 'q' | 'genre' | 'sourceLang' | 'author'>): string {
  return [
    'Danh sách truyện',
    labels.author && `Tác giả: ${labels.author}`,
    labels.genre && `Thể loại: ${labels.genre}`,
    labels.sourceLang && `Nguồn: ${labels.sourceLang}`,
    labels.q && `Từ khoá: «${labels.q}»`,
  ]
    .filter(Boolean)
    .join(' · ')
}
