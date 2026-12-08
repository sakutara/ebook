import { describe, expect, it, vi } from 'vitest'
import { AdminError, createAdminClient } from '../../deployer/src/admin-client'
import type { SiteStatsBody } from '../../deployer/src/types'

const BASE = 'https://worker.example.dev/'
const TOKEN = 't0ken'

function setup(fetchImpl: (url: string, init?: RequestInit) => Promise<Response>) {
  const fetchMock = vi.fn(fetchImpl)
  const client = createAdminClient(BASE, TOKEN, {
    fetch: fetchMock as unknown as typeof fetch,
  })
  return { client, fetchMock }
}

async function errorOf(p: Promise<unknown>): Promise<AdminError> {
  try {
    await p
  } catch (e) {
    return e as AdminError
  }
  throw new Error('expected rejection')
}

const body: SiteStatsBody = {
  from: '2026-11-09',
  to: '2026-12-08',
  retainedFrom: '2025-12-08',
  firstDay: '2026-11-20',
  prev: { from: '2026-10-11', to: '2026-11-08' },
  days: [{ day: '2026-12-08', event: 'pv', dim: 'library', n: 12 }],
  books: [{ book: 'a-story', event: 'open', dim: '', n: 3 }],
  cohorts: [{ day: '2026-12-07', cohort: '2026-W49', n: 4 }],
}

describe('site-analytics.dashboard.error: siteStats() client side', () => {
  it('site-analytics.dashboard.error: GET /admin/site-stats with from and to in the query and Bearer auth', async () => {
    const { client, fetchMock } = setup(async () => new Response(JSON.stringify(body), { status: 200 }))
    await client.siteStats('2026-11-09', '2026-12-08')
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://worker.example.dev/admin/site-stats?from=2026-11-09&to=2026-12-08')
    expect(init.method ?? 'GET').toBe('GET')
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`)
  })

  it('site-analytics.dashboard.error: returns the parsed body typed as SiteStatsBody', async () => {
    const { client } = setup(async () => new Response(JSON.stringify(body), { status: 200 }))
    await expect(client.siteStats('2026-11-09', '2026-12-08')).resolves.toEqual(body)
  })

  it('site-analytics.dashboard.error: omits the query parameters that are not given', async () => {
    const { client, fetchMock } = setup(async () => new Response(JSON.stringify(body), { status: 200 }))
    await client.siteStats()
    const [url] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://worker.example.dev/admin/site-stats')
  })

  it('site-analytics.dashboard.error: maps 401 to AdminError auth', async () => {
    const { client } = setup(async () => new Response('Unauthorized', { status: 401 }))
    const err = await errorOf(client.siteStats('2026-11-09', '2026-12-08'))
    expect(err.kind).toBe('auth')
    expect(err.status).toBe(401)
  })

  it('site-analytics.dashboard.error: maps 403 to AdminError origin', async () => {
    const { client } = setup(async () => new Response('Forbidden', { status: 403 }))
    const err = await errorOf(client.siteStats('2026-11-09', '2026-12-08'))
    expect(err.kind).toBe('origin')
    expect(err.status).toBe(403)
  })

  it('site-analytics.dashboard.error: maps 503 (COUNTS unbound or D1 error) to AdminError http', async () => {
    const { client } = setup(async () => new Response('Service Unavailable', { status: 503 }))
    const err = await errorOf(client.siteStats('2026-11-09', '2026-12-08'))
    expect(err.kind).toBe('http')
    expect(err.status).toBe(503)
  })

  it('site-analytics.dashboard.error: maps a failed request to AdminError network', async () => {
    const { client } = setup(async () => {
      throw new TypeError('Failed to fetch')
    })
    const err = await errorOf(client.siteStats())
    expect(err.kind).toBe('network')
  })
})
