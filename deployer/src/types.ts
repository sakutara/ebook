// Shapes written by the deployer. They mirror knowledge/domain/r2-source.md.

/** `books/<slug>/metadata.json` and one entry of `catalog.json` `books`. */
export interface Metadata {
  schema: 1
  id: string
  title: string
  author: string
  genres: string[]
  description: string
  /** Number of chapters in the EPUB: OPF `chapters` meta, else counted by the deployer. */
  chapters: number
  /** Owner's note shown in the reader popup. Omitted when empty. */
  note?: string
  language: string
  epub: string
  size: number
  md5: string
  updatedAt: string
}

/** `catalog.json`. `books` is sorted by `id`. */
export interface Catalog {
  schema: 1
  generatedAt: string
  books: Metadata[]
}

/** One `GET /admin/listen-stats` row (mirrors worker/src/listens.ts ListenRow). */
export interface ListenRow {
  day: string
  book: string
  engine: 'tinyvoca' | 'system'
  music: 0 | 1
  jingle: 0 | 1
  sessions: number
  minutes: number
}

/** `GET /admin/listen-stats` body. Rows are ordered by day, book. */
export interface ListenStats {
  from: string
  to: string
  rows: ListenRow[]
}
