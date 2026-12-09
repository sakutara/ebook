// Pure site-count ingest for the book Worker (decision 0013). No Cloudflare globals: the D1
// binding is injected as a structural subset, so the same code runs under Vitest with a fake.
// Stores only day, event, book slug, screen/reason/cohort dim and summed counts.

import type { D1BatchLike } from './listens'

/** Days of retained site counts, counted back from the Vietnam date. */
export const RETAIN_DAYS = 365
/** Accepted item day, in days before and after the Vietnam date. */
const DAY_WINDOW = 2
const MAX_ITEMS = 50
const MAX_N = 1000
const MAX_BOOK_LENGTH = 120
const BOOK_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const WEEK_RE = /^\d{4}-W\d{2}$/
const DAY_MS = 86_400_000
const VN_OFFSET_MS = 7 * 3_600_000

const SCREENS = new Set(['library', 'book', 'read', 'request', 'settings', 'donate'])
const OPEN_REASONS = new Set([
  'offline',
  'download',
  'not-found',
  'corrupt',
  'quota',
  'idb',
  'adapter',
  'restore',
  'other',
])
const DL_REASONS = new Set([
  'offline',
  'network',
  'not-found',
  'server',
  'http',
  'invalid',
  'cancelled',
  'quota',
  'other',
])

/** How an event's `book` and `dim` fields are validated. */
type Shape =
  | { book: 'none'; dim: 'empty' }
  | { book: 'slug'; dim: 'empty' }
  | { book: 'none'; dim: 'screen' }
  | { book: 'none'; dim: 'week' }
  | { book: 'slug'; dim: 'open-reason' }
  | { book: 'slug'; dim: 'fail-detail' }
  | { book: 'slug'; dim: 'dl-reason' }
  | { book: 'none'; dim: 'hour' }
  | { book: 'none'; dim: 'mode' }
  | { book: 'none'; dim: 'version' }
  | { book: 'none'; dim: 'term' }

/** Maximum `search.zero` items with a non-empty dim per request (decision 0014). */
const MAX_TERMS = 5
/** Maximum `open.fail.detail` items per request. */
const MAX_FAIL_DETAILS = 10
const FAIL_DETAIL_SAFE_RE = /^[a-z0-9_.:/() -]{1,120}$/i
const MODES = new Set(['standalone', 'browser'])
const HOUR_RE = /^(0\d|1\d|2[0-3])$/
/** App version `x.y.z`, each part 1–3 digits. */
export const VERSION_RE = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/
const DOMAIN_RE = /\.\w{2,}\b/
const WWW_RE = /www\./i
const DIGIT_RE = /\p{Nd}/gu
const NOT_TERM_CHAR_RE = /[^\p{L}\p{M}\p{Nd} ]/gu

/**
 * Zero-result term guard (decision 0014, design.md). Returns the normalised term, or '' when the
 * raw text is rejected. Same rules as the app copy in `src/stats/site-model.ts`.
 */
export function guardTerm(raw: string): string {
  if (raw.includes('@') || raw.includes('://') || WWW_RE.test(raw) || DOMAIN_RE.test(raw)) {
    return ''
  }
  const text = raw
    .normalize('NFC')
    .toLocaleLowerCase('vi')
    .replace(NOT_TERM_CHAR_RE, ' ')
    .replace(/ +/g, ' ')
    .trim()
  if ((text.match(DIGIT_RE) ?? []).length >= 3) return ''
  const words = text === '' ? [] : text.split(' ')
  if (words.length > 6) return ''
  if (words.some((w) => [...w].length > 20)) return ''
  const length = [...text].length
  if (length < 2 || length > 40) return ''
  return text
}

const SHAPES = new Map<string, Shape>([
  ['pv', { book: 'none', dim: 'screen' }],
  ['pv.hour', { book: 'none', dim: 'hour' }],
  ['pv.offline', { book: 'none', dim: 'empty' }],
  ['view', { book: 'slug', dim: 'empty' }],
  ['user.mode', { book: 'none', dim: 'mode' }],
  ['user.ver', { book: 'none', dim: 'version' }],
  ['search', { book: 'none', dim: 'empty' }],
  ['search.zero', { book: 'none', dim: 'term' }],
  ['request', { book: 'none', dim: 'empty' }],
  ['report', { book: 'none', dim: 'empty' }],
  ['open', { book: 'slug', dim: 'empty' }],
  ['open.fail', { book: 'slug', dim: 'open-reason' }],
  ['open.fail.detail', { book: 'slug', dim: 'fail-detail' }],
  ['dl.start', { book: 'slug', dim: 'empty' }],
  ['dl.ok', { book: 'slug', dim: 'empty' }],
  ['dl.fail', { book: 'slug', dim: 'dl-reason' }],
  ['app.error', { book: 'none', dim: 'empty' }],
  ['user.active', { book: 'none', dim: 'empty' }],
  ['user.new', { book: 'none', dim: 'empty' }],
  ['user.week', { book: 'none', dim: 'week' }],
  ['user.month', { book: 'none', dim: 'empty' }],
])

export interface SiteRow {
  day: string
  event: string
  book: string
  dim: string
  n: number
}

/** A resolved admin range: what `siteStore.read` needs, from `resolveSiteRange`. */
export interface SiteRange {
  from: string
  to: string
  prevFrom: string
  /** Last day a cohort row may have: the earlier of Vietnam today and `to` + 63 days. */
  cohortTo: string
  /** The previous period of the same span, or null when prevFrom is before retainedFrom. */
  prev: { from: string; to: string } | null
  retainedFrom: string
}

/** Body of `GET /admin/site-stats` (design.md, Contracts F). */
export interface SiteStatsBody {
  from: string
  to: string
  retainedFrom: string
  firstDay: string | null
  prev: { from: string; to: string } | null
  days: { day: string; event: string; dim: string; n: number }[]
  books: { book: string; event: string; dim: string; n: number }[]
  cohorts: { day: string; cohort: string; n: number }[]
  /** Σ pv.hour by weekday (0 = Sunday) and Vietnam hour, over [from, to]. */
  hours: { wd: number; hour: string; n: number }[]
  /** Σ search.zero by non-empty term over [from, to], top 100 by n desc then term asc. */
  terms: { term: string; n: number }[]
  /** Σ listen_stats sessions by book over [from, to]. */
  listens: { book: string; sessions: number }[]
  /** Σ open.fail.detail by (book, detail) over [from, to], top 100 by n desc. */
  openFailDetails?: { book: string; detail: string; n: number }[]
}

export interface SiteStore {
  /** Adds rows into site_stats; rows with the same key are summed in one D1 batch. */
  add(rows: SiteRow[], nowMs: number): Promise<void>
  /** The admin query: four SELECTs in one D1 batch. */
  read(range: SiteRange): Promise<SiteStatsBody>
  /** Deletes rows with day before the retention cutoff. Resolves to the number of rows deleted. */
  prune(nowMs: number): Promise<number>
}

const UPSERT_SQL =
  'INSERT INTO site_stats (day, event, book_id, dim, n, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ' +
  'ON CONFLICT(day, event, book_id, dim) DO UPDATE SET ' +
  'n = n + excluded.n, updated_at = excluded.updated_at'
const PRUNE_SQL = 'DELETE FROM site_stats WHERE day < ?1'
const DAYS_SQL =
  "SELECT day, event, CASE WHEN event = 'search.zero' THEN '' ELSE dim END AS dim, SUM(n) AS n " +
  "FROM site_stats WHERE day BETWEEN ?1 AND ?2 AND event NOT IN ('pv.hour', 'open.fail.detail') " +
  "GROUP BY day, event, CASE WHEN event = 'search.zero' THEN '' ELSE dim END"
const BOOKS_SQL =
  "SELECT book_id, event, dim, SUM(n) AS n FROM site_stats WHERE day BETWEEN ?1 AND ?2 AND book_id <> '' " +
  "AND event <> 'open.fail.detail' GROUP BY book_id, event, dim"
const OPEN_FAIL_DETAILS_SQL =
  "SELECT book_id AS book, dim AS detail, SUM(n) AS n FROM site_stats " +
  "WHERE day BETWEEN ?1 AND ?2 AND event = 'open.fail.detail' AND book_id <> '' AND dim <> '' " +
  'GROUP BY book_id, dim ORDER BY n DESC, book_id, dim LIMIT 100'
const COHORTS_SQL =
  "SELECT day, dim, SUM(n) AS n FROM site_stats WHERE day BETWEEN ?1 AND ?2 AND event = 'user.week' " +
  'GROUP BY day, dim'
const HOURS_SQL =
  "SELECT CAST(strftime('%w', day) AS INTEGER) AS wd, dim AS hour, SUM(n) AS n FROM site_stats " +
  "WHERE day BETWEEN ?1 AND ?2 AND event = 'pv.hour' GROUP BY wd, hour"
const TERMS_SQL =
  "SELECT dim AS term, SUM(n) AS n FROM site_stats WHERE day BETWEEN ?1 AND ?2 AND event = 'search.zero' " +
  "AND dim <> '' GROUP BY dim ORDER BY n DESC, dim LIMIT 100"
const LISTENS_SQL =
  'SELECT book_id AS book, SUM(sessions) AS sessions FROM listen_stats WHERE day BETWEEN ?1 AND ?2 ' +
  'GROUP BY book_id'
const FIRST_SQL = 'SELECT MIN(day) AS day FROM site_stats'
/** Longest accepted admin range, in days (inclusive). */
const MAX_SPAN = 366
/** Cohort rows reach this many days past `to` (nine weeks of retention after the range). */
const COHORT_REACH_DAYS = 63

/** True for a real calendar date written YYYY-MM-DD. */
function isCalendarDay(day: string): boolean {
  if (!DAY_RE.test(day)) return false
  const t = Date.parse(`${day}T00:00:00Z`)
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === day
}

/** Whole days from `a` to `b` (b - a). */
function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS)
}

/** Monday-first week start of a YYYY-MM-DD date. */
function mondayOf(day: string): string {
  const mondayBased = (new Date(Date.parse(`${day}T00:00:00Z`)).getUTCDay() + 6) % 7
  return shiftDay(day, -mondayBased)
}

/**
 * Resolves the admin query `from`/`to` against the Vietnam clock. Defaults: to = today, from = to - 29.
 * `from` is clamped to retainedFrom (today - 365). 'bad' for a malformed date, from > to, to before
 * retainedFrom, or a span over 366 days (the span is measured after the clamp).
 */
export function resolveSiteRange(
  query: { from?: string; to?: string },
  nowMs: number,
): SiteRange | 'bad' {
  const today = vnToday(nowMs)
  const retainedFrom = shiftDay(today, -RETAIN_DAYS)
  const to = query.to ?? today
  if (!isCalendarDay(to)) return 'bad'
  if (query.from !== undefined && !isCalendarDay(query.from)) return 'bad'
  const requestedFrom = query.from ?? shiftDay(to, -29)
  if (to < retainedFrom || requestedFrom > to) return 'bad'
  const from = requestedFrom < retainedFrom ? retainedFrom : requestedFrom
  const span = dayDiff(from, to) + 1
  if (span > MAX_SPAN) return 'bad'
  const prevFrom = shiftDay(from, -span)
  const prev =
    prevFrom >= retainedFrom ? { from: prevFrom, to: shiftDay(from, -1) } : null
  const reach = shiftDay(to, COHORT_REACH_DAYS)
  const cohortTo = reach < today ? reach : today
  return { from, to, prevFrom, cohortTo, prev, retainedFrom }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** Adds `delta` whole days to a YYYY-MM-DD string (UTC arithmetic, no time zone involved). */
function shiftDay(day: string, delta: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + delta * DAY_MS).toISOString().slice(0, 10)
}

/** ISO week of a YYYY-MM-DD date, as `YYYY-Www` (Monday-first, week 1 holds the year's first Thursday). */
function isoWeek(day: string): string {
  const d = Date.parse(`${day}T00:00:00Z`)
  const mondayBased = (new Date(d).getUTCDay() + 6) % 7
  const thursday = d + (3 - mondayBased) * DAY_MS
  const year = new Date(thursday).getUTCFullYear()
  const week = Math.floor((thursday - Date.UTC(year, 0, 1)) / DAY_MS / 7) + 1
  return `${year}-W${String(week).padStart(2, '0')}`
}

/** Vietnam (UTC+7, no daylight time) calendar date of an epoch-ms instant, YYYY-MM-DD. */
export function vnToday(nowMs: number): string {
  return new Date(nowMs + VN_OFFSET_MS).toISOString().slice(0, 10)
}

/** True when `day` is a real calendar date within the accepted window around the Vietnam date. */
function inDayWindow(day: string, nowMs: number): boolean {
  if (!isCalendarDay(day)) return false
  const today = vnToday(nowMs)
  const first = shiftDay(today, -DAY_WINDOW)
  const last = shiftDay(today, DAY_WINDOW)
  return day >= first && day <= last
}

function dimValid(shape: Shape, dim: string, day: string): boolean {
  switch (shape.dim) {
    case 'empty':
      return dim === ''
    case 'screen':
      return SCREENS.has(dim)
    case 'open-reason':
      return OPEN_REASONS.has(dim)
    case 'fail-detail':
      return (
        dim.length >= 1 &&
        dim.length <= 120 &&
        !dim.includes('@') &&
        !dim.includes('://') &&
        FAIL_DETAIL_SAFE_RE.test(dim)
      )
    case 'dl-reason':
      return DL_REASONS.has(dim)
    case 'week':
      return WEEK_RE.test(dim) && dim <= isoWeek(day)
    case 'hour':
      return HOUR_RE.test(dim)
    case 'mode':
      return MODES.has(dim)
    case 'version':
      return VERSION_RE.test(dim)
    case 'term':
      return dim === '' || guardTerm(dim) === dim
  }
}

function toRow(item: unknown, nowMs: number): SiteRow | null {
  if (!isRecord(item)) return null
  const { day, event, book, dim, n } = item
  if (typeof event !== 'string') return null
  const shape = SHAPES.get(event)
  if (!shape) return null
  if (typeof day !== 'string' || !inDayWindow(day, nowMs)) return null
  if (typeof book !== 'string') return null
  if (shape.book === 'none') {
    if (book !== '') return null
  } else if (book.length > MAX_BOOK_LENGTH || !BOOK_RE.test(book)) {
    return null
  }
  if (typeof dim !== 'string' || !dimValid(shape, dim, day)) return null
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > MAX_N) return null
  return { day, event, book, dim, n }
}

/**
 * Parses a `{ v, counts }` body. 'bad' when the JSON, the shape or the item count (1..50) is
 * wrong; otherwise the valid items as rows and the number of invalid ones.
 */
export function parseTally(
  body: string,
  nowMs: number,
): { rows: SiteRow[]; rejected: number } | 'bad' {
  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    return 'bad'
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.counts)) return 'bad'
  const items = parsed.counts
  if (items.length < 1 || items.length > MAX_ITEMS) return 'bad'

  const rows: SiteRow[] = []
  let rejected = 0
  let terms = 0
  let failDetails = 0
  for (const item of items) {
    // Every search.zero item with a non-empty dim counts toward the cap, valid or not.
    if (isRecord(item) && item.event === 'search.zero' && item.dim !== '') {
      terms += 1
      if (terms > MAX_TERMS) {
        rejected += 1
        continue
      }
    }
    if (isRecord(item) && item.event === 'open.fail.detail') {
      failDetails += 1
      if (failDetails > MAX_FAIL_DETAILS) {
        rejected += 1
        continue
      }
    }
    const row = toRow(item, nowMs)
    if (row) rows.push(row)
    else rejected += 1
  }
  return { rows, rejected }
}

export function siteStore(db: D1BatchLike): SiteStore {
  return {
    async add(rows, nowMs) {
      const groups = new Map<string, SiteRow>()
      for (const r of rows) {
        const key = [r.day, r.event, r.book, r.dim].join('|')
        const g = groups.get(key)
        if (g) g.n += r.n
        else groups.set(key, { ...r })
      }
      if (groups.size === 0) return
      const stmts = [...groups.values()].map((g) =>
        db.prepare(UPSERT_SQL).bind(g.day, g.event, g.book, g.dim, g.n, nowMs),
      )
      await db.batch(stmts)
    },
    async read(range) {
      const cohortFrom = mondayOf(range.from)
      // The days window also covers the calendar month of `to` (MAU), clamped to retention.
      const monthStart = `${range.to.slice(0, 8)}01`
      const daysFrom = [range.prev?.from ?? range.from, monthStart].reduce((a, b) => (a < b ? a : b))
      const daysLower = daysFrom < range.retainedFrom ? range.retainedFrom : daysFrom
      const results = (await db.batch([
        db.prepare(DAYS_SQL).bind(daysLower, range.to),
        db.prepare(BOOKS_SQL).bind(range.from, range.to),
        db.prepare(COHORTS_SQL).bind(cohortFrom, range.cohortTo),
        db.prepare(FIRST_SQL).bind(),
        db.prepare(HOURS_SQL).bind(range.from, range.to),
        db.prepare(TERMS_SQL).bind(range.from, range.to),
        db.prepare(LISTENS_SQL).bind(range.from, range.to),
        db.prepare(OPEN_FAIL_DETAILS_SQL).bind(range.from, range.to),
      ])) as { results: Record<string, unknown>[] }[]
      const [days, books, cohorts, first, hours, terms, listens, openFailDetails] = results.map((r) => r.results)
      return {
        from: range.from,
        to: range.to,
        retainedFrom: range.retainedFrom,
        firstDay: (first?.[0]?.day as string | null | undefined) ?? null,
        prev: range.prev,
        days: (days ?? []).map((r) => ({
          day: r.day as string,
          event: r.event as string,
          dim: r.dim as string,
          n: Number(r.n),
        })),
        books: (books ?? []).map((r) => ({
          book: r.book_id as string,
          event: r.event as string,
          dim: r.dim as string,
          n: Number(r.n),
        })),
        cohorts: (cohorts ?? []).map((r) => ({
          day: r.day as string,
          cohort: r.dim as string,
          n: Number(r.n),
        })),
        hours: (hours ?? []).map((r) => ({
          wd: Number(r.wd),
          hour: r.hour as string,
          n: Number(r.n),
        })),
        terms: (terms ?? []).map((r) => ({ term: r.term as string, n: Number(r.n) })),
        listens: (listens ?? []).map((r) => ({
          book: r.book as string,
          sessions: Number(r.sessions),
        })),
        openFailDetails: (openFailDetails ?? []).map((r) => ({
          book: r.book as string,
          detail: r.detail as string,
          n: Number(r.n),
        })),
      }
    },
    async prune(nowMs) {
      const cutoff = shiftDay(vnToday(nowMs), -RETAIN_DAYS)
      const result = (await db.prepare(PRUNE_SQL).bind(cutoff).run()) as
        | { meta?: { changes?: number } }
        | undefined
      return result?.meta?.changes ?? 0
    },
  }
}
