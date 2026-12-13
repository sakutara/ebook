import { describe, expect, it } from 'vitest'
import pkg from '../../package.json'
import { CHANGELOG } from '../../src/changelog'

describe('P3 release version and changelog', () => {
  it('bumps package.json to >= 1.4.0 and keeps 1.4.0 in CHANGELOG', () => {
    expect(pkg.version).toMatch(/^1\.[4-9]\.\d+$/)
    const entry = CHANGELOG.find((e) => e.version === '1.4.0')
    expect(entry?.version).toBe('1.4.0')
    expect(entry?.items).toHaveLength(3)
  })
})
