// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import worker from '../../worker/src/index'
import type { Env } from '../../worker/src/handler'
import { siteStore } from '../../worker/src/tally'
import { FakeD1 } from './fake-d1'

// 2026-12-08 12:00 UTC = 2026-12-08 19:00 Vietnam
const NOW = Date.UTC(2026, 11, 8, 12)

function envWith(counts?: FakeD1): Env {
  return {
    BOOKS: {} as Env['BOOKS'],
    ADMIN_TOKEN: 'token',
    ADMIN_ORIGINS: 'http://localhost:5174',
    ...(counts ? { COUNTS: counts as unknown as Env['COUNTS'] } : {}),
  }
}

/** A ctx whose waitUntil promises are collected so the test can await them. */
function ctxSpy() {
  const pending: Promise<unknown>[] = []
  const ctx = {
    waitUntil(p: Promise<unknown>) {
      pending.push(p)
    },
    passThroughOnException() {},
  }
  return { pending, ctx: ctx as unknown as ExecutionContext }
}

function controller(): ScheduledController {
  return { cron: '10 20 * * *', scheduledTime: NOW, noRetry() {} } as unknown as ScheduledController
}

afterEach(() => {
  vi.useRealTimers()
})

describe('scheduled prune', () => {
  it('worker.prune.cutoff: the scheduled handler deletes the row 366 days old and keeps the one 365 days old', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    const db = new FakeD1()
    await siteStore(db).add(
      [
        { day: '2025-12-07', event: 'pv', book: '', dim: 'library', n: 1 },
        { day: '2025-12-08', event: 'pv', book: '', dim: 'library', n: 1 },
      ],
      NOW,
    )
    const { pending, ctx } = ctxSpy()

    worker.scheduled(controller(), envWith(db), ctx)

    expect(pending).toHaveLength(1)
    await Promise.all(pending)
    expect(db.peekSite().map((r) => r.day)).toEqual(['2025-12-08'])
  })

  it('worker.prune.unbound: without COUNTS the scheduled handler finishes without error', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    const { pending, ctx } = ctxSpy()

    worker.scheduled(controller(), envWith(), ctx)

    expect(pending).toHaveLength(1)
    await expect(Promise.all(pending)).resolves.toEqual([0])
  })
})
