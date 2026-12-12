import { describe, it, expect } from 'vitest'
import { formatBytes } from '../../src/util/format-bytes'

describe('formatBytes', () => {
  it('audiobook.hq.offer: KB under 1 MB', () => {
    expect(formatBytes(820 * 1024)).toBe('820 KB')
    expect(formatBytes(-5)).toBe('0 KB')
  })
  it('audiobook.hq.download: MB with one decimal, vi-VN comma', () => {
    expect(formatBytes(8.5 * 1048576)).toBe('8,5 MB')
    expect(formatBytes(272 * 1048576)).toBe('272,0 MB')
  })
  it('GB from 1024 MB', () => {
    expect(formatBytes(35.4 * 1024 * 1048576)).toBe('35,4 GB')
  })
})
