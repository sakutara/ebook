// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { handle, type Env } from '../../worker/src/handler'
import { FakeBucket, FakeCache, makeCtx } from './fake-bucket'

const ORIGIN = 'https://ebook.test'
const TOKEN = 'test-token'

function setup() {
  const bucket = new FakeBucket()
  const cache = new FakeCache()
  const { ctx } = makeCtx()
  const env: Env = { BOOKS: bucket, ADMIN_TOKEN: TOKEN, ADMIN_ORIGINS: 'http://localhost:5174' }
  const send = (url: string, init?: RequestInit) =>
    handle(new Request(`${ORIGIN}${url}`, init), env, ctx, cache)
  return { bucket, send }
}

function auth(extra: Record<string, string> = {}): Record<string, string> {
  return { Authorization: `Bearer ${TOKEN}`, ...extra }
}

describe('worker admin glossary PUT', () => {
  it('worker.admin.glossary.put: authenticated PUT to books/<slug>/voice_glossary.json succeeds and is publicly readable', async () => {
    const { bucket, send } = setup()
    const body = JSON.stringify({
      version: 1,
      characters: [{ name: 'Trần Mộ', gender: 'male', age: 'young' }],
    })

    const res = await send('/admin/books/kiem-lai/voice_glossary.json', {
      method: 'PUT',
      headers: auth({ 'Content-Type': 'application/json' }),
      body,
    })

    expect(res.status).toBe(200)

    const pub = await send('/books/kiem-lai/voice_glossary.json')
    expect(pub.status).toBe(200)
    expect(await pub.text()).toBe(body)
  })

  it('worker.admin.glossary.put: rejects invalid slugs and unauthenticated requests', async () => {
    const { bucket, send } = setup()

    const badSlug = await send('/admin/books/Bad_Slug!/voice_glossary.json', {
      method: 'PUT',
      headers: auth(),
      body: '{}',
    })
    expect(badSlug.status).toBe(400)

    const otherFile = await send('/admin/books/kiem-lai/other.json', {
      method: 'PUT',
      headers: auth(),
      body: '{}',
    })
    expect(otherFile.status).toBe(400)

    const noAuth = await send('/admin/books/kiem-lai/voice_glossary.json', {
      method: 'PUT',
      body: '{}',
    })
    expect(noAuth.status).toBe(401)
    expect(bucket.peek('books/kiem-lai/voice_glossary.json')).toBeUndefined()
  })
})
