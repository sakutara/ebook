// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { handle, type Env } from '../../worker/src/handler'
import { FakeBucket, FakeCache, makeCtx } from './fake-bucket'

const ORIGIN = 'https://ebook.test'
const MODEL = 'tts/vieneu-v1/model.onnx'

function setup() {
  const bucket = new FakeBucket()
  const cache = new FakeCache()
  const { ctx, flush } = makeCtx()
  const env: Env = { BOOKS: bucket, ADMIN_TOKEN: 'test-token', ADMIN_ORIGINS: 'http://localhost:5174' }
  const send = (url: string, init?: RequestInit) =>
    handle(new Request(`${ORIGIN}${url}`, init), env, ctx, cache)
  return { bucket, cache, flush, send }
}

const bytes = (n: number) => new Uint8Array(Array.from({ length: n }, (_, i) => i % 251))

describe('worker tts routes', () => {
  it('worker.tts.public: anonymous GET of a tts/ object answers the bytes with CORS', async () => {
    const { bucket, send } = setup()
    await bucket.put('tts/voice-catalog.json', '{"schema":1}')

    const res = await send('/tts/voice-catalog.json')

    expect(res.status).toBe(200)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect(await res.text()).toBe('{"schema":1}')
  })

  it('worker.tts.range: a 206 exposes Content-Range and Accept-Ranges to the cross-origin app', async () => {
    const { bucket, send } = setup()
    await bucket.put(MODEL, bytes(100))

    const res = await send(`/${MODEL}`, { headers: { Range: 'bytes=0-9' } })

    expect(res.status).toBe(206)
    const expose = res.headers.get('Access-Control-Expose-Headers') ?? ''
    expect(expose).toContain('Content-Range')
    expect(expose).toContain('Accept-Ranges')
    expect(expose).toContain('ETag')
  })

  it('worker.tts.public: missing tts/ key answers 404 with CORS', async () => {
    const { send } = setup()

    const res = await send(`/${MODEL}`)

    expect(res.status).toBe(404)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*')
  })

  it('worker.tts.public: content types cover .onnx, .wasm, .json and .bin', async () => {
    const { bucket, send } = setup()
    await bucket.put('tts/vieneu-v1/model.onnx', bytes(4))
    await bucket.put('tts/vieneu-v1/runtime.wasm', bytes(4))
    await bucket.put('tts/vieneu-v1/voices.json', '{}')
    await bucket.put('tts/vieneu-v1/vocab.bin', bytes(4))

    expect((await send('/tts/vieneu-v1/model.onnx')).headers.get('Content-Type')).toBe('application/octet-stream')
    expect((await send('/tts/vieneu-v1/runtime.wasm')).headers.get('Content-Type')).toBe('application/wasm')
    expect((await send('/tts/vieneu-v1/voices.json')).headers.get('Content-Type')).toBe(
      'application/json; charset=utf-8',
    )
    expect((await send('/tts/vieneu-v1/vocab.bin')).headers.get('Content-Type')).toBe('application/octet-stream')
  })

  it('worker.tts.public: POST to a tts/ key answers 405', async () => {
    const { bucket, send } = setup()
    await bucket.put(MODEL, bytes(4))

    const res = await send(`/${MODEL}`, { method: 'POST', body: 'x' })

    expect(res.status).toBe(405)
  })

  it('worker.tts.range: Range bytes=a-b on a vieneu model file answers 206 with Content-Range', async () => {
    const { bucket, send } = setup()
    await bucket.put(MODEL, bytes(1000))

    const res = await send(`/${MODEL}`, { headers: { Range: 'bytes=0-99' } })

    expect(res.status).toBe(206)
    expect(res.headers.get('Content-Range')).toBe('bytes 0-99/1000')
    expect(res.headers.get('Content-Length')).toBe('100')
    expect(res.headers.get('Accept-Ranges')).toBe('bytes')
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes(1000).slice(0, 100))
  })

  it('worker.tts.range: a range beyond the size answers 416 with bytes */size', async () => {
    const { bucket, send } = setup()
    await bucket.put(MODEL, bytes(1000))

    const res = await send(`/${MODEL}`, { headers: { Range: 'bytes=5000-6000' } })

    expect(res.status).toBe(416)
    expect(res.headers.get('Content-Range')).toBe('bytes */1000')
  })

  it('worker.tts.range: a full GET of a vieneu model advertises Accept-Ranges', async () => {
    const { bucket, send } = setup()
    await bucket.put(MODEL, bytes(1000))

    const res = await send(`/${MODEL}`)

    expect(res.status).toBe(200)
    expect(res.headers.get('Accept-Ranges')).toBe('bytes')
    expect(res.headers.get('Content-Length')).toBe('1000')
  })

  it('worker.tts.range: the catalog ignores Range and answers the whole object', async () => {
    const { bucket, send } = setup()
    await bucket.put('tts/voice-catalog.json', bytes(1000))

    const res = await send('/tts/voice-catalog.json', { headers: { Range: 'bytes=0-99' } })

    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Range')).toBeNull()
  })

  it('worker.tts.cache: a versioned model file is immutable for one year, even without ?v=', async () => {
    const { bucket, send } = setup()
    await bucket.put(MODEL, bytes(10))

    const res = await send(`/${MODEL}`)

    expect(res.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable')
  })

  it('worker.tts.cache: the voice catalog is max-age=300 with an ETag', async () => {
    const { bucket, send } = setup()
    await bucket.put('tts/voice-catalog.json', '{"schema":1}')

    const res = await send('/tts/voice-catalog.json')

    expect(res.headers.get('Cache-Control')).toBe('public, max-age=300')
    expect(res.headers.get('ETag')).toMatch(/^"e\d+"$/)
  })

  it('worker.tts.cache: the voice catalog stays max-age=300 with ?v=', async () => {
    const { bucket, send } = setup()
    await bucket.put('tts/voice-catalog.json', '{"schema":1}')

    const res = await send('/tts/voice-catalog.json?v=m1')

    expect(res.headers.get('Cache-Control')).toBe('public, max-age=300')
  })

  it('worker.tts.model-not-admin: an admin PUT to tts/vieneu-v1 is rejected and nothing is stored', async () => {
    const { bucket, send } = setup()
    const auth = { Authorization: 'Bearer test-token' }

    const encoded = await send(`/admin/${encodeURIComponent(MODEL)}`, { method: 'PUT', headers: auth, body: 'x' })
    const plain = await send(`/admin/${MODEL}`, { method: 'PUT', headers: auth, body: 'x' })

    expect(encoded.status).toBe(400)
    expect(plain.status).toBe(400)
    expect(bucket.calls.filter((c) => c.startsWith('put'))).toEqual([])
  })

  it('worker.tts.model-not-admin: an admin DELETE of a tts/vieneu-v1 file is rejected', async () => {
    const { bucket, send } = setup()
    await bucket.put(MODEL, bytes(10))

    const res = await send(`/admin/${encodeURIComponent(MODEL)}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer test-token' },
    })

    expect(res.status).toBe(400)
    expect(bucket.calls.filter((c) => c.startsWith('delete'))).toEqual([])
  })
})
