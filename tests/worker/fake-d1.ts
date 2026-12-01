import type { D1Like } from '../../worker/src/counter'

interface Row {
  book_id: string
  n: number
  updated_at: number
}

/**
 * In-memory stand-in for the D1 binding. Understands only the statements the counter uses:
 * the increment upsert on `read_counts` and `SELECT book_id, n FROM read_counts WHERE n > 0`.
 * Any other SQL throws, so a typo in the counter fails the tests loudly.
 */
export class FakeD1 implements D1Like {
  /** Every statement run, with its bound values. */
  readonly log: { sql: string; values: unknown[] }[] = []
  private readonly rows = new Map<string, Row>()
  /** When set, every statement rejects with this error (simulates a D1 outage). */
  failWith: Error | null = null

  prepare(sql: string) {
    return {
      bind: (...values: unknown[]) => ({
        run: async (): Promise<unknown> => {
          this.exec(sql, values)
          return { success: true }
        },
        all: async <T>(): Promise<{ results: T[] }> => {
          return { results: this.exec(sql, values) as T[] }
        },
      }),
    }
  }

  /** Inserts a row directly, bypassing SQL (test setup only). */
  seed(bookId: string, n: number, updatedAt = 0): void {
    this.rows.set(bookId, { book_id: bookId, n, updated_at: updatedAt })
  }

  /** Current row values, for assertions. */
  peek(bookId: string): number | undefined {
    return this.rows.get(bookId)?.n
  }

  private exec(sql: string, values: unknown[]): unknown[] {
    this.log.push({ sql, values })
    if (this.failWith) throw this.failWith
    const text = sql.replace(/\s+/g, ' ').trim()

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

    throw new Error(`FakeD1: unsupported SQL: ${text}`)
  }
}
