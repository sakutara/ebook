import { describe, it, expect, afterEach } from 'vitest'
import * as vieneu from '../../src/tts/engines/vendor/vieneu-tts-web/dist/index.js'
import { AppDB } from '../../src/db/db'
import {
  createVoiceCatalogRepo,
  VOICE_CATALOG_KEY,
  CATALOG_FRESH_MS,
} from '../../src/tts/voice-catalog-repo'
import { BUILTIN_VOICE_CATALOG } from '../../src/tts/voice-catalog-default'

const presets = new Set((await vieneu.listVoices()).map((v) => v.name))
const BASE = 'https://r2.test'
const URL_CATALOG = `${BASE}/tts/voice-catalog.json`

const dbs: AppDB[] = []
const freshDb = (): AppDB => {
  const db = new AppDB('t-' + crypto.randomUUID())
  dbs.push(db)
  return db
}
afterEach(() => {
  for (const db of dbs.splice(0)) db.close()
})

function validBody(): Record<string, unknown> {
  return {
    version: 1,
    updatedAt: '2026-12-12T00:00:00Z',
    model: 'vieneu-v3-turbo',
    rollout: 'on',
    voices: [
      { id: 'thien-minh', preset: 'Thiện Minh', gender: 'male', age: 'young', roles: ['narrator'] },
      { id: 'hai-dang', preset: 'Hải Đăng', gender: 'male', age: 'young', roles: ['dialogue'] },
    ],
    narrators: { default: 'thien-minh', genres: {} },
  }
}

type Reply = { status: number; body?: unknown; etag?: string } | 'reject'

/** Fake fetch that records every call and replies with the scripted answer. */
function fakeFetch(reply: Reply) {
  const calls: { url: string; headers: Record<string, string> }[] = []
  const fn = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const headers = (init?.headers ?? {}) as Record<string, string>
    calls.push({ url: String(input), headers })
    if (reply === 'reject') throw new TypeError('Failed to fetch')
    const h: Record<string, string> = {}
    if (reply.etag) h.ETag = reply.etag
    const text = reply.body === undefined ? '' : JSON.stringify(reply.body)
    return new Response(reply.status === 304 ? null : text, { status: reply.status, headers: h })
  }
  return { fn: fn as typeof fetch, calls }
}

describe('voice catalog repo', () => {
  it('audiobook.catalog.refresh: a 200 with a valid file is stored with its etag and fires onChange', async () => {
    const db = freshDb()
    const f = fakeFetch({ status: 200, body: validBody(), etag: '"v1"' })
    const changes: string[] = []
    let t = 1_000
    const repo = createVoiceCatalogRepo({
      db, baseUrl: BASE, presets, fetch: f.fn, now: () => t,
      onChange: (c) => changes.push(c.source),
    })

    await repo.refresh()

    expect(f.calls[0].url).toBe(URL_CATALOG)
    const row = await db.settings.get(VOICE_CATALOG_KEY)
    expect(row?.value).toEqual({ body: validBody(), etag: '"v1"', fetchedAt: 1_000 })
    expect(changes).toEqual(['r2'])
    expect((await repo.current()).source).toBe('stored')
  })

  it('audiobook.catalog.refresh: a later refresh sends If-None-Match and a 304 only refreshes fetchedAt', async () => {
    const db = freshDb()
    let t = 0
    const first = fakeFetch({ status: 200, body: validBody(), etag: '"v1"' })
    await createVoiceCatalogRepo({ db, baseUrl: BASE, presets, fetch: first.fn, now: () => t }).refresh()

    t = CATALOG_FRESH_MS + 1
    const second = fakeFetch({ status: 304 })
    const changes: string[] = []
    await createVoiceCatalogRepo({
      db, baseUrl: BASE, presets, fetch: second.fn, now: () => t, onChange: (c) => changes.push(c.source),
    }).refresh()

    expect(second.calls[0].headers['If-None-Match']).toBe('"v1"')
    const row = (await db.settings.get(VOICE_CATALOG_KEY))?.value as { body: unknown; etag: string; fetchedAt: number }
    expect(row.fetchedAt).toBe(CATALOG_FRESH_MS + 1)
    expect(row.body).toEqual(validBody())
    expect(row.etag).toBe('"v1"')
    expect(changes).toEqual([])
  })

  it('audiobook.catalog.refresh: a stored copy younger than 10 minutes is not fetched again', async () => {
    const db = freshDb()
    let t = 0
    await createVoiceCatalogRepo({
      db, baseUrl: BASE, presets, fetch: fakeFetch({ status: 200, body: validBody() }).fn, now: () => t,
    }).refresh()

    t = CATALOG_FRESH_MS - 1
    const f = fakeFetch({ status: 200, body: validBody() })
    await createVoiceCatalogRepo({ db, baseUrl: BASE, presets, fetch: f.fn, now: () => t }).refresh()

    expect(f.calls).toHaveLength(0)
  })

  it('audiobook.catalog.builtin: a 404 keeps the stored copy', async () => {
    const db = freshDb()
    await createVoiceCatalogRepo({
      db, baseUrl: BASE, presets, fetch: fakeFetch({ status: 200, body: validBody() }).fn, now: () => 0,
    }).refresh()

    const changes: string[] = []
    const repo = createVoiceCatalogRepo({
      db, baseUrl: BASE, presets, fetch: fakeFetch({ status: 404 }).fn, now: () => CATALOG_FRESH_MS + 1,
      onChange: (c) => changes.push(c.source),
    })
    await repo.refresh()

    expect(changes).toEqual([])
    const cat = await repo.current()
    expect(cat.source).toBe('stored')
    expect(cat.voices.map((v) => v.id)).toEqual(['thien-minh', 'hai-dang'])
  })

  it('audiobook.catalog.builtin: offline with no stored copy gives the built-in catalog and no error', async () => {
    const db = freshDb()
    const repo = createVoiceCatalogRepo({ db, baseUrl: BASE, presets, fetch: fakeFetch('reject').fn, now: () => 0 })

    await expect(repo.refresh()).resolves.toBeUndefined()
    expect(await repo.current()).toEqual(BUILTIN_VOICE_CATALOG)
    expect(await db.settings.get(VOICE_CATALOG_KEY)).toBeUndefined()
  })

  it('audiobook.catalog.builtin: an invalid file is not stored and the stored copy stays', async () => {
    const db = freshDb()
    await createVoiceCatalogRepo({
      db, baseUrl: BASE, presets, fetch: fakeFetch({ status: 200, body: validBody() }).fn, now: () => 0,
    }).refresh()
    const before = await db.settings.get(VOICE_CATALOG_KEY)

    const changes: string[] = []
    const bad = { ...validBody(), model: 'some-other-model' }
    await createVoiceCatalogRepo({
      db, baseUrl: BASE, presets, fetch: fakeFetch({ status: 200, body: bad, etag: '"bad"' }).fn,
      now: () => CATALOG_FRESH_MS + 1, onChange: (c) => changes.push(c.source),
    }).refresh()

    expect(changes).toEqual([])
    expect(await db.settings.get(VOICE_CATALOG_KEY)).toEqual(before)
  })

  it('audiobook.catalog.builtin: a 404 with nothing stored gives the built-in catalog', async () => {
    const db = freshDb()
    const repo = createVoiceCatalogRepo({ db, baseUrl: BASE, presets, fetch: fakeFetch({ status: 404 }).fn, now: () => 0 })
    await repo.refresh()
    expect(await repo.current()).toEqual(BUILTIN_VOICE_CATALOG)
  })
})
