import type { D1Like } from '../../worker/src/counter'

interface Row {
  book_id: string
  n: number
  updated_at: number
}

interface SiteRecord {
  day: string
  event: string
  book_id: string
  dim: string
  n: number
  updated_at: number
}

interface ListenRecord {
  day: string
  book_id: string
  engine: string
  music: number
  jingle: number
  sessions: number
  minutes: number
  updated_at: number
}

/** A statement as returned by bind(): what batch() replays. */
interface Bound {
  sql: string
  values: unknown[]
  run(): Promise<unknown>
  all<T>(): Promise<{ results: T[] }>
}

const LISTEN_UPSERT_PREFIX = 'INSERT INTO listen_stats '
const SITE_UPSERT_PREFIX = 'INSERT INTO site_stats '
const SITE_PRUNE_SQL = 'DELETE FROM site_stats WHERE day < ?1'
const SITE_DAYS_SQL =
  "SELECT day, event, CASE WHEN event = 'search.zero' THEN '' ELSE dim END AS dim, SUM(n) AS n " +
  "FROM site_stats WHERE day BETWEEN ?1 AND ?2 AND event NOT IN ('pv.hour', 'open.fail.detail') " +
  "GROUP BY day, event, CASE WHEN event = 'search.zero' THEN '' ELSE dim END"
const SITE_HOURS_SQL =
  "SELECT CAST(strftime('%w', day) AS INTEGER) AS wd, dim AS hour, SUM(n) AS n FROM site_stats " +
  "WHERE day BETWEEN ?1 AND ?2 AND event = 'pv.hour' GROUP BY wd, hour"
const SITE_TERMS_SQL =
  "SELECT dim AS term, SUM(n) AS n FROM site_stats WHERE day BETWEEN ?1 AND ?2 AND event = 'search.zero' " +
  "AND dim <> '' GROUP BY dim ORDER BY n DESC, dim LIMIT 100"
const LISTENS_BY_BOOK_SQL =
  'SELECT book_id AS book, SUM(sessions) AS sessions FROM listen_stats WHERE day BETWEEN ?1 AND ?2 ' +
  'GROUP BY book_id'
const SITE_BOOKS_SQL =
  "SELECT book_id, event, dim, SUM(n) AS n FROM site_stats WHERE day BETWEEN ?1 AND ?2 AND book_id <> '' " +
  "AND event <> 'open.fail.detail' GROUP BY book_id, event, dim"
const SITE_OPEN_FAIL_DETAILS_SQL =
  "SELECT book_id AS book, dim AS detail, SUM(n) AS n FROM site_stats " +
  "WHERE day BETWEEN ?1 AND ?2 AND event = 'open.fail.detail' AND book_id <> '' AND dim <> '' " +
  'GROUP BY book_id, dim ORDER BY n DESC, book_id, dim LIMIT 100'
const SITE_COHORTS_SQL =
  "SELECT day, dim, SUM(n) AS n FROM site_stats WHERE day BETWEEN ?1 AND ?2 AND event = 'user.week' " +
  'GROUP BY day, dim'
const SITE_FIRST_SQL = 'SELECT MIN(day) AS day FROM site_stats'

/** Sums `n` over the rows that share the given columns; output rows carry those columns and `n`. */
function groupSum(
  rows: SiteRecord[],
  keep: (r: SiteRecord) => Record<string, string>,
  filter: (r: SiteRecord) => boolean = () => true,
): Record<string, unknown>[] {
  const groups = new Map<string, Record<string, unknown>>()
  for (const r of rows) {
    if (!filter(r)) continue
    const cols = keep(r)
    const key = Object.values(cols).join('|')
    const g = groups.get(key)
    if (g) g.n = (g.n as number) + r.n
    else groups.set(key, { ...cols, n: r.n })
  }
  return [...groups.values()]
}
const LISTEN_RANGE_SQL =
  'SELECT day, book_id, engine, music, jingle, sessions, minutes FROM listen_stats ' +
  'WHERE day BETWEEN ?1 AND ?2 ORDER BY day, book_id'

/**
 * In-memory stand-in for the D1 binding. Understands only the statements the Worker uses:
 * the read-counter upsert and read on `read_counts`, the listen_stats upsert and range read, and
 * the site_stats upsert, the admin read SELECTs (days, books, cohorts, first, hours, terms, listens)
 * and the prune delete. Batch results are
 * `{ results }` objects, as D1 returns them.
 * Any other SQL throws, so a typo fails the tests loudly. `batch()` runs its statements in order
 * and, like D1, rolls every change back when one of them throws.
 */
export class FakeD1 implements D1Like {
  /** Every statement run, with its bound values. */
  readonly log: { sql: string; values: unknown[] }[] = []
  /** Number of batch() calls. */
  batchCount = 0
  private readonly rows = new Map<string, Row>()
  private readonly listenRows = new Map<string, ListenRecord>()
  private readonly siteRows = new Map<string, SiteRecord>()
  /** Rows changed by the last statement, as D1 reports them in run().meta.changes. */
  private changes = 0
  /** When set, every statement rejects with this error (simulates a D1 outage). */
  failWith: Error | null = null

  prepare(sql: string) {
    return {
      bind: (...values: unknown[]): Bound => this.bound(sql, values),
    }
  }

  /** Runs the statements in order; any throw rolls back the whole batch. */
  async batch(stmts: unknown[]): Promise<unknown[]> {
    this.batchCount += 1
    const rowsBefore = new Map([...this.rows].map(([k, v]) => [k, { ...v }] as const))
    const listenBefore = new Map([...this.listenRows].map(([k, v]) => [k, { ...v }] as const))
    const siteBefore = new Map([...this.siteRows].map(([k, v]) => [k, { ...v }] as const))
    try {
      const out: { results: unknown[] }[] = []
      for (const stmt of stmts as Bound[]) out.push({ results: this.exec(stmt.sql, stmt.values) })
      return out
    } catch (err) {
      this.rows.clear()
      for (const [k, v] of rowsBefore) this.rows.set(k, v)
      this.listenRows.clear()
      for (const [k, v] of listenBefore) this.listenRows.set(k, v)
      this.siteRows.clear()
      for (const [k, v] of siteBefore) this.siteRows.set(k, v)
      throw err
    }
  }

  /** Inserts a row directly, bypassing SQL (test setup only). */
  seed(bookId: string, n: number, updatedAt = 0): void {
    this.rows.set(bookId, { book_id: bookId, n, updated_at: updatedAt })
  }

  /** Copies of the site_stats rows, in insertion order, for assertions. */
  peekSite(): SiteRecord[] {
    return [...this.siteRows.values()].map((r) => ({ ...r }))
  }

  /** Current row values, for assertions. */
  peek(bookId: string): number | undefined {
    return this.rows.get(bookId)?.n
  }

  private bound(sql: string, values: unknown[]): Bound {
    return {
      sql,
      values,
      run: async (): Promise<unknown> => {
        this.exec(sql, values)
        return { success: true, meta: { changes: this.changes } }
      },
      all: async <T>(): Promise<{ results: T[] }> => {
        return { results: this.exec(sql, values) as T[] }
      },
    }
  }

  private exec(sql: string, values: unknown[]): unknown[] {
    this.log.push({ sql, values })
    if (this.failWith) throw this.failWith
    const text = sql.replace(/\s+/g, ' ').trim()
    this.changes = 0

    if (/^INSERT INTO read_counts \(book_id, n, updated_at\) VALUES \(\?1, 1, \?2\)/.test(text)) {
      const [bookId, now] = values as [string, number]
      const row = this.rows.get(bookId)
      if (row) {
        row.n += 1
        row.updated_at = now
      } else {
        this.rows.set(bookId, { book_id: bookId, n: 1, updated_at: now })
      }
      return []
    }

    if (text === 'SELECT book_id, n FROM read_counts WHERE n > 0') {
      return [...this.rows.values()]
        .filter((r) => r.n > 0)
        .map((r) => ({ book_id: r.book_id, n: r.n }))
    }

    if (text.startsWith(LISTEN_UPSERT_PREFIX)) {
      if (!/ON CONFLICT\(day, book_id, engine, music, jingle\) DO UPDATE SET/.test(text)) {
        throw new Error(`FakeD1: listen upsert without the expected conflict target: ${text}`)
      }
      const [day, bookId, engine, music, jingle, sessions, minutes, updatedAt] = values as [
        string,
        string,
        string,
        number,
        number,
        number,
        number,
        number,
      ]
      const key = [day, bookId, engine, music, jingle].join('|')
      const row = this.listenRows.get(key)
      if (row) {
        row.sessions += sessions
        row.minutes += minutes
        row.updated_at = updatedAt
      } else {
        this.listenRows.set(key, {
          day,
          book_id: bookId,
          engine,
          music,
          jingle,
          sessions,
          minutes,
          updated_at: updatedAt,
        })
      }
      return []
    }

    if (text === LISTEN_RANGE_SQL) {
      const [from, to] = values as [string, string]
      return [...this.listenRows.values()]
        .filter((r) => r.day >= from && r.day <= to)
        .sort((a, b) => (a.day === b.day ? a.book_id.localeCompare(b.book_id) : a.day.localeCompare(b.day)))
        .map(({ updated_at: _ignored, ...rest }) => rest)
    }

    if (text.startsWith(SITE_UPSERT_PREFIX)) {
      if (!/ON CONFLICT\(day, event, book_id, dim\) DO UPDATE SET/.test(text)) {
        throw new Error(`FakeD1: site upsert without the expected conflict target: ${text}`)
      }
      const [day, event, bookId, dim, n, updatedAt] = values as [string, string, string, string, number, number]
      const key = [day, event, bookId, dim].join('|')
      const row = this.siteRows.get(key)
      if (row) {
        row.n += n
        row.updated_at = updatedAt
      } else {
        this.siteRows.set(key, { day, event, book_id: bookId, dim, n, updated_at: updatedAt })
      }
      this.changes = 1
      return []
    }

    if (text === SITE_DAYS_SQL) {
      const [from, to] = values as [string, string]
      const inRange = (r: SiteRecord) =>
        r.day >= from && r.day <= to && r.event !== 'pv.hour' && r.event !== 'open.fail.detail'
      return groupSum(
        [...this.siteRows.values()],
        (r) => ({ day: r.day, event: r.event, dim: r.event === 'search.zero' ? '' : r.dim }),
        inRange,
      )
    }

    if (text === SITE_HOURS_SQL) {
      const [from, to] = values as [string, string]
      const inRange = (r: SiteRecord) => r.day >= from && r.day <= to && r.event === 'pv.hour'
      const groups = new Map<string, { wd: number; hour: string; n: number }>()
      for (const r of this.siteRows.values()) {
        if (!inRange(r)) continue
        const wd = new Date(`${r.day}T00:00:00Z`).getUTCDay()
        const key = `${wd}|${r.dim}`
        const g = groups.get(key)
        if (g) g.n += r.n
        else groups.set(key, { wd, hour: r.dim, n: r.n })
      }
      return [...groups.values()]
    }

    if (text === SITE_TERMS_SQL) {
      const [from, to] = values as [string, string]
      const inRange = (r: SiteRecord) =>
        r.day >= from && r.day <= to && r.event === 'search.zero' && r.dim !== ''
      return groupSum([...this.siteRows.values()], (r) => ({ term: r.dim }), inRange)
        .sort((a, b) => {
          const d = (b.n as number) - (a.n as number)
          if (d !== 0) return d
          return (a.term as string) < (b.term as string) ? -1 : (a.term as string) > (b.term as string) ? 1 : 0
        })
        .slice(0, 100)
    }

    if (text === LISTENS_BY_BOOK_SQL) {
      const [from, to] = values as [string, string]
      const groups = new Map<string, { book: string; sessions: number }>()
      for (const r of this.listenRows.values()) {
        if (r.day < from || r.day > to) continue
        const g = groups.get(r.book_id)
        if (g) g.sessions += r.sessions
        else groups.set(r.book_id, { book: r.book_id, sessions: r.sessions })
      }
      return [...groups.values()]
    }

    if (text === SITE_BOOKS_SQL) {
      const [from, to] = values as [string, string]
      const inRange = (r: SiteRecord) =>
        r.day >= from && r.day <= to && r.book_id !== '' && r.event !== 'open.fail.detail'
      return groupSum(
        [...this.siteRows.values()],
        (r) => ({ book_id: r.book_id, event: r.event, dim: r.dim }),
        inRange,
      )
    }

    if (text === SITE_OPEN_FAIL_DETAILS_SQL) {
      const [from, to] = values as [string, string]
      const inRange = (r: SiteRecord) =>
        r.day >= from &&
        r.day <= to &&
        r.event === 'open.fail.detail' &&
        r.book_id !== '' &&
        r.dim !== ''
      return groupSum(
        [...this.siteRows.values()],
        (r) => ({ book: r.book_id, detail: r.dim }),
        inRange,
      )
        .sort((a, b) => {
          const d = (b.n as number) - (a.n as number)
          if (d !== 0) return d
          const bk = (a.book as string).localeCompare(b.book as string)
          if (bk !== 0) return bk
          return (a.detail as string).localeCompare(b.detail as string)
        })
        .slice(0, 100)
    }

    if (text === SITE_COHORTS_SQL) {
      const [from, to] = values as [string, string]
      const inRange = (r: SiteRecord) =>
        r.day >= from && r.day <= to && r.event === 'user.week'
      return groupSum([...this.siteRows.values()], (r) => ({ day: r.day, dim: r.dim }), inRange)
    }

    if (text === SITE_FIRST_SQL) {
      const days = [...this.siteRows.values()].map((r) => r.day)
      const min = days.length === 0 ? null : days.reduce((a, b) => (b < a ? b : a))
      return [{ day: min }]
    }

    if (text === SITE_PRUNE_SQL) {
      const [cutoff] = values as [string]
      let removed = 0
      for (const [key, row] of this.siteRows) {
        if (row.day < cutoff) {
          this.siteRows.delete(key)
          removed += 1
        }
      }
      this.changes = removed
      return []
    }

    throw new Error(`FakeD1: unsupported SQL: ${text}`)
  }
}
