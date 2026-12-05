// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { handle, type Env } from '../../worker/src/handler'
import { FakeBucket, FakeCache, makeCtx } from './fake-bucket'

const ORIGIN = 'https://ebook.test'

async function setup(meta?: unknown, appOrigin?: string) {
  const bucket = new FakeBucket()
  if (meta !== undefined) await bucket.put('books/dau-pha/metadata.json', JSON.stringify(meta))
  const { ctx } = makeCtx()
  const env: Env = { BOOKS: bucket, ADMIN_TOKEN: 't', ADMIN_ORIGINS: '', APP_ORIGIN: appOrigin }
  return (path: string, init?: RequestInit) => handle(new Request(`${ORIGIN}${path}`, init), env, ctx, new FakeCache())
}

describe('worker share page', () => {
  it('worker.share.og: returns Open Graph tags with the cover and a redirect to the app', async () => {
    const send = await setup(
      { title: 'Đấu <Phá>', author: 'Tàm', description: 'Mô tả  "hay"', updatedAt: '2026-11-23T09:00:00.000Z' },
      'https://app.test/',
    )

    const res = await send('/truyen/dau-pha')
    const html = await res.text()

    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toContain('text/html')
    expect(html).toContain('<meta property="og:title" content="Đấu &lt;Phá&gt; — Tàm">')
    expect(html).toContain('<meta property="og:description" content="Mô tả &quot;hay&quot;">')
    expect(html).toContain(
      `<meta property="og:image" content="${ORIGIN}/books/dau-pha/cover.jpg?v=2026-11-23T09%3A00%3A00.000Z">`,
    )
    expect(html).toContain('url=https://app.test/#/book/dau-pha')
  })

  it('worker.share.missing: an unknown book redirects to the app home', async () => {
    const send = await setup()

    const res = await send('/truyen/nope')

    expect(res.status).toBe(302)
    expect(res.headers.get('Location')).toBe('https://ebook.fiddle.vn/')
  })

  it('worker.share.method: POST is refused', async () => {
    const send = await setup({ title: 'x' })
    expect((await send('/truyen/dau-pha', { method: 'POST' })).status).toBe(405)
  })
})
