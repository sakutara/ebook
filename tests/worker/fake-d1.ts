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
const LISTEN_RANGE_SQL =
  'SELECT day, book_id, engine, music, jingle, sessions, minutes FROM listen_stats ' +
  'WHERE day BETWEEN ?1 AND ?2 ORDER BY day, book_id'

/**
 * In-memory stand-in for the D1 binding. Understands only the statements the Worker uses:
 * the read-counter upsert and read on `read_counts`, the listen_stats upsert and range read, and
 * the site_stats upsert and prune delete.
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
      const out: unknown[] = []
      for (const stmt of stmts as Bound[]) out.push(this.exec(stmt.sql, stmt.values))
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
