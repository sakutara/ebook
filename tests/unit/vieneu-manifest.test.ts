import { describe, expect, it } from 'vitest'
import { VIENEU_MANIFEST, VIENEU_R2_PREFIX } from '../../src/tts/vieneu-manifest'
import type { VieneuFileName } from '../../src/tts/hq-types'

const NAMES: VieneuFileName[] = [
  'dictionary',
  'heads',
  'backbone',
  'prefill',
  'acoustic',
  'codecMeta',
  'codec',
  'codecData',
]

describe('audiobook.hq.download.integrity manifest', () => {
  it('audiobook.hq.download.integrity lists exactly the 8 pack files', () => {
    expect(Object.keys(VIENEU_MANIFEST).sort()).toEqual([...NAMES].sort())
  })

  it('audiobook.hq.download.integrity gives each file an R2 key under tts/vieneu-v1/', () => {
    expect(VIENEU_R2_PREFIX).toBe('tts/vieneu-v1/')
    for (const name of NAMES) {
      const { key } = VIENEU_MANIFEST[name]
      expect(key.startsWith(VIENEU_R2_PREFIX)).toBe(true)
      const file = key.slice(VIENEU_R2_PREFIX.length)
      expect(file).not.toBe('')
      expect(file).not.toContain('/')
    }
  })

  it('audiobook.hq.download.integrity has unique R2 keys', () => {
    const keys = NAMES.map((n) => VIENEU_MANIFEST[n].key)
    expect(new Set(keys).size).toBe(NAMES.length)
  })

  it('audiobook.hq.download.integrity sizes are positive integers that sum to 271806804 bytes', () => {
    let total = 0
    for (const name of NAMES) {
      const { size } = VIENEU_MANIFEST[name]
      expect(Number.isInteger(size)).toBe(true)
      expect(size).toBeGreaterThan(0)
      total += size
    }
    expect(total).toBe(271806804)
  })

  it('audiobook.hq.download.integrity sha256 values are 64 lowercase hex characters', () => {
    for (const name of NAMES) {
      expect(VIENEU_MANIFEST[name].sha256).toMatch(/^[0-9a-f]{64}$/)
    }
  })
})
