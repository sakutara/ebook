import { describe, expect, it } from 'vitest'
import pkg from '../../package.json'
import { CHANGELOG } from '../../src/changelog'

describe('P3 release version and changelog', () => {
  it('bumps package.json to 1.4.0 and puts 1.4.0 first in CHANGELOG', () => {
    expect(pkg.version).toBe('1.4.0')
    expect(CHANGELOG[0]?.version).toBe('1.4.0')
    expect(CHANGELOG[0]?.items).toHaveLength(3)
  })
})
