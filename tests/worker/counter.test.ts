// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { countOnComplete, d1Counter } from '../../worker/src/counter'
import { FakeD1 } from './fake-d1'

function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder()
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(enc.encode(c))
      controller.close()
    },
  })
}

async function drain(body: ReadableStream<Uint8Array>): Promise<string> {
  const dec = new TextDecoder()
  const reader = body.getReader()
  let out = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    out += dec.decode(value, { stream: true })
  }
  return out
}

describe('d1Counter', () => {
  it('worker.count.download: increment raises the counter by one per call and all() lists it', async () => {
    const db = new FakeD1()
    const counter = d1Counter(db)

    await counter.increment('a', 1000)
    await counter.increment('a', 2000)
    await counter.increment('b', 3000)

    expect(db.peek('a')).toBe(2)
    expect(await counter.all()).toEqual({ a: 2, b: 1 })
  })

  it('worker.count.download: all() omits rows with n = 0', async () => {
    const db = new FakeD1()
    const counter = d1Counter(db)
    await counter.increment('a', 1000)
    // A zero row left behind by an earlier version of the app must not be listed.
    db.seed('z', 0)

    expect(await counter.all()).toEqual({ a: 1 })
  })

  it('worker.count.download: increment writes the book slug and the epoch-ms time', async () => {
    const db = new FakeD1()
    await d1Counter(db).increment('a', 1234)

    const write = db.log.find((l) => l.sql.includes('INSERT INTO read_counts'))
    expect(write?.values).toEqual(['a', 1234])
  })

  it('worker.count.d1-error: a rejected increment surfaces as a rejected promise', async () => {
    const db = new FakeD1()
    db.failWith = new Error('D1 down')

    await expect(d1Counter(db).increment('a', 1)).rejects.toThrow('D1 down')
  })
})

describe('countOnComplete', () => {
  it('worker.count.download: calls onDone once when the body is read to the end, with the bytes unchanged', async () => {
    let calls = 0
    const body = countOnComplete(streamOf(['hel', 'lo']), () => {
      calls += 1
    })

    const text = await drain(body)

    expect(text).toBe('hello')
    expect(calls).toBe(1)
  })

  it('worker.count.cancel: a reader that cancels before the end does not call onDone', async () => {
    let calls = 0
    const body = countOnComplete(streamOf(['one', 'two', 'three']), () => {
      calls += 1
    })
    const reader = body.getReader()
    await reader.read()
    await reader.cancel('client gone')

    expect(calls).toBe(0)
  })

  it('worker.count.cancel: a source stream that errors does not call onDone', async () => {
    let calls = 0
    const failing = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('part'))
        controller.error(new Error('boom'))
      },
    })
    const body = countOnComplete(failing, () => {
      calls += 1
    })

    await expect(drain(body)).rejects.toThrow('boom')
    expect(calls).toBe(0)
  })
})
