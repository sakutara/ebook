// Pure read-counter logic for the book Worker. No Cloudflare globals: the D1 binding is
// injected as a structural subset, so the same code runs under Vitest with an in-memory fake.

/** Structural subset of D1Database. */
export interface D1Like {
  prepare(sql: string): {
    bind(...v: unknown[]): {
      run(): Promise<unknown>
      all<T>(): Promise<{ results: T[] }>
    }
  }
}

export interface CounterStore {
  increment(bookId: string, now: number): Promise<void>
  /** Only books with n > 0. */
  all(): Promise<Record<string, number>>
}

const INCREMENT_SQL =
  'INSERT INTO read_counts (book_id, n, updated_at) VALUES (?1, 1, ?2) ' +
  'ON CONFLICT(book_id) DO UPDATE SET n = n + 1, updated_at = ?2'
const READ_SQL = 'SELECT book_id, n FROM read_counts WHERE n > 0'

export function d1Counter(db: D1Like): CounterStore {
  return {
    async increment(bookId, now) {
      await db.prepare(INCREMENT_SQL).bind(bookId, now).run()
    },
    async all() {
      const { results } = await db.prepare(READ_SQL).bind().all<{ book_id: string; n: number }>()
      const counts: Record<string, number> = {}
      for (const row of results) {
        if (row.n > 0) counts[row.book_id] = row.n
      }
      return counts
    },
  }
}

/**
 * Passes `body` through unchanged. `onDone` runs once, only when the source stream is read to
 * its end: a reader cancel or a source error never reaches the flush step.
 * When `expectedLength` is a positive integer and the Cloudflare Workers `FixedLengthStream`
 * global is available, the output is piped through it so `Content-Length` is preserved on the
 * HTTP response (instead of dropping to chunked encoding).
 */
export function countOnComplete(
  body: ReadableStream<Uint8Array>,
  onDone: () => void,
  expectedLength?: number,
): ReadableStream<Uint8Array> {
  const counted = body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        controller.enqueue(chunk)
      },
      flush() {
        onDone()
      },
    }),
  )
  const FLS = (globalThis as { FixedLengthStream?: new (len: number) => TransformStream<Uint8Array, Uint8Array> })
    .FixedLengthStream
  if (typeof FLS === 'function' && typeof expectedLength === 'number' && Number.isInteger(expectedLength) && expectedLength > 0) {
    return counted.pipeThrough(new FLS(expectedLength))
  }
  return counted
}
