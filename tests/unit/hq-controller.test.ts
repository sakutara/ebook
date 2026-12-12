import { describe, it, expect, vi } from 'vitest'
import { createHqController, type HqDeps, type HqSnapshot } from '../../src/tts/hq-controller'
import type { PackState } from '../../src/tts/hq-types'
import type { ProbeRecord } from '../../src/tts/vieneu-probe'

function mk(over: Partial<HqDeps> = {}, o: { pack?: PackState; rollout?: 'beta' | 'on'; beta?: boolean } = {}) {
  let pack: PackState = o.pack ?? { s: 'absent' }
  let stored: ProbeRecord | null = null
  let finish!: (s: PackState) => void
  let emit!: (s: PackState) => void
  const release = vi.fn()
  const deps: HqDeps = {
    r2Base: 'https://r2',
    appVersion: '1.4.0',
    metered: () => false,
    rollout: async () => o.rollout,
    isBeta: async () => o.beta ?? false,
    gate: () => ({ ok: true }),
    tinyRtf: async () => null,
    packState: async () => pack,
    download: (_b, onState) => {
      emit = onState
      return { cancel: vi.fn(), done: new Promise<PackState>((r) => (finish = r)) }
    },
    deletePack: vi.fn(async () => {
      pack = { s: 'absent' }
    }),
    loadProbe: async () => stored,
    runProbe: vi.fn(async () => ({ rtf: 0.3, firstAudioMs: 100, result: 'pass' as const })),
    saveProbe: async (r) => {
      stored = r
    },
    engine: async () => ({}) as never,
    release,
    now: () => 1,
    ...over,
  }
  const c = createHqController(deps)
  const kinds: string[] = []
  c.subscribe(() => kinds.push(c.getSnapshot().kind))
  return {
    c,
    deps,
    kinds,
    emit: (s: PackState) => emit(s),
    finish: (s: PackState) => finish(s),
    setPack: (p: PackState) => (pack = p),
    stored: () => stored,
    release,
  }
}
const kind = (c: { getSnapshot(): HqSnapshot }) => c.getSnapshot().kind
const tick = () => new Promise((r) => setTimeout(r, 0))

describe('audiobook.hq.offer', () => {
  it('audiobook.hq.offer: pack missing on a capable device shows the offer and downloads nothing', async () => {
    const t = mk()
    const dl = vi.spyOn(t.deps, 'download')
    await t.c.init()
    expect(kind(t.c)).toBe('offer')
    expect(dl).not.toHaveBeenCalled()
  })

  it('audiobook.hq.offer: metered flag comes from the injected helper', async () => {
    const t = mk({ metered: () => true })
    await t.c.init()
    expect(t.c.getSnapshot().metered).toBe(true)
  })

  it('audiobook.hq.offer: "Để sau" hides for this session', async () => {
    const t = mk()
    await t.c.init()
    t.c.later()
    expect(kind(t.c)).toBe('hidden')
    await t.c.init()
    expect(kind(t.c)).toBe('hidden')
  })
})

describe('audiobook.hq.download', () => {
  it('audiobook.hq.download: accept starts loading with progress, cut goes to paused, resume continues', async () => {
    const t = mk()
    await t.c.init()
    t.c.accept()
    expect(kind(t.c)).toBe('loading')
    t.emit({ s: 'downloading', done: 5, total: 10 })
    expect(t.c.getSnapshot()).toMatchObject({ kind: 'loading', done: 5, total: 10 })
    t.emit({ s: 'paused', done: 5, total: 10, why: 'offline' })
    t.finish({ s: 'paused', done: 5, total: 10, why: 'offline' })
    await tick()
    expect(t.c.getSnapshot()).toMatchObject({ kind: 'paused', why: 'offline', done: 5 })
    t.c.accept()
    expect(kind(t.c)).toBe('loading')
  })

  it('audiobook.hq.download: a partial pack at start is paused', async () => {
    const t = mk({}, { pack: { s: 'paused', done: 3, total: 10, why: 'cancelled' } })
    await t.c.init()
    expect(kind(t.c)).toBe('paused')
  })

  it('audiobook.hq.download: after the last file the probe runs once (checking, then ready)', async () => {
    const t = mk()
    await t.c.init()
    t.c.accept()
    t.finish({ s: 'ready' })
    await tick()
    await tick()
    expect(t.kinds).toContain('checking')
    expect(kind(t.c)).toBe('ready')
    expect(t.deps.runProbe).toHaveBeenCalledTimes(1)
    expect(t.stored()?.result).toBe('pass')
  })

  it('audiobook.hq.download: a stored pass for this version is not probed again on start', async () => {
    const t = mk({}, { pack: { s: 'ready' } })
    await t.c.init()
    await t.c.init()
    expect(t.deps.runProbe).toHaveBeenCalledTimes(1)
    expect(kind(t.c)).toBe('ready')
  })
})

describe('audiobook.hq.weak', () => {
  it('audiobook.hq.weak: a failed static gate is weak and not offered', async () => {
    const t = mk({ gate: () => ({ ok: false, why: 'memory' }) })
    await t.c.init()
    expect(kind(t.c)).toBe('weak')
  })

  it('audiobook.hq.weak: a slow built-in voice is weak', async () => {
    const t = mk({ tinyRtf: async () => 0.9 })
    await t.c.init()
    expect(kind(t.c)).toBe('weak')
  })

  it('audiobook.hq.weak: slow probe after download keeps the pack, exposes delete and retry', async () => {
    const run = vi
      .fn()
      .mockResolvedValueOnce({ rtf: 2, firstAudioMs: 900, result: 'slow' })
      .mockResolvedValueOnce({ rtf: 0.2, firstAudioMs: 90, result: 'pass' })
    const t = mk({ runProbe: run })
    await t.c.init()
    t.c.accept()
    t.finish({ s: 'ready' })
    await tick()
    await tick()
    expect(kind(t.c)).toBe('weak-after-probe')
    expect(t.deps.deletePack).not.toHaveBeenCalled()
    await t.c.retry()
    expect(kind(t.c)).toBe('ready')
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('audiobook.hq.weak: remove deletes the pack and releases the engine', async () => {
    const t = mk({ runProbe: vi.fn(async () => ({ rtf: 2, firstAudioMs: 1, result: 'slow' as const })) })
    await t.c.init()
    t.c.accept()
    t.finish({ s: 'ready' })
    await tick()
    await tick()
    await t.c.remove()
    expect(t.deps.deletePack).toHaveBeenCalled()
    expect(t.release).toHaveBeenCalled()
    expect(kind(t.c)).toBe('offer')
  })
})

describe('audiobook.rollout.beta', () => {
  it('audiobook.rollout.beta: beta rollout on a device without the flag is hidden', async () => {
    const t = mk({}, { rollout: 'beta', beta: false })
    await t.c.init()
    expect(kind(t.c)).toBe('hidden')
  })

  it('audiobook.rollout.beta: beta rollout on a flagged device shows the offer', async () => {
    const t = mk({}, { rollout: 'beta', beta: true })
    await t.c.init()
    expect(kind(t.c)).toBe('offer')
  })
})

describe('audiobook.rollout.on', () => {
  it('audiobook.rollout.on: on (or absent) offers to everyone; getSnapshot is stable between changes', async () => {
    const t = mk({}, { rollout: 'on', beta: false })
    await t.c.init()
    expect(kind(t.c)).toBe('offer')
    expect(t.c.getSnapshot()).toBe(t.c.getSnapshot())
  })
})

describe('audiobook.rollout.on: the controller reads a fresh catalog', () => {
  it('audiobook.rollout.on: createHqDeps.rollout refreshes the catalog before reading it', async () => {
    const { createHqDeps } = await import('../../src/tts/hq-controller')
    const order: string[] = []
    const deps = createHqDeps({
      db: {} as never,
      engines: {} as never,
      catalog: {
        refresh: async () => void order.push('refresh'),
        current: async () => (order.push('current'), { rollout: 'on' } as never),
      },
      r2Base: 'https://r2.test',
      appVersion: '1.3.0',
      metered: () => false,
    })
    expect(await deps.rollout()).toBe('on')
    expect(order).toEqual(['refresh', 'current'])
  })

  it('audiobook.rollout.on: a catalog refresh that fails still answers from the stored catalog', async () => {
    const { createHqDeps } = await import('../../src/tts/hq-controller')
    const deps = createHqDeps({
      db: {} as never,
      engines: {} as never,
      catalog: { refresh: async () => Promise.reject(new Error('offline')), current: async () => ({ rollout: 'beta' }) as never },
      r2Base: 'https://r2.test',
      appVersion: '1.3.0',
      metered: () => false,
    })
    expect(await deps.rollout()).toBe('beta')
  })
})
