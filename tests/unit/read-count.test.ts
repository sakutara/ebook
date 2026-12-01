import { describe, it, expect } from 'vitest'
import { formatReads, HOT_LIMIT } from '../../src/domain/read-count'

describe('library.read-count.format: formatReads', () => {
  it('library.read-count.format: formats 0 to 999 without a separator', () => {
    expect(formatReads(0)).toBe('0 lượt đọc')
    expect(formatReads(7)).toBe('7 lượt đọc')
    expect(formatReads(999)).toBe('999 lượt đọc')
  })

  it('library.read-count.format: formats 1000 with a dot separator', () => {
    expect(formatReads(1000)).toBe('1.000 lượt đọc')
  })

  it('library.read-count.format: formats 1234 as "1.234 lượt đọc"', () => {
    expect(formatReads(1234)).toBe('1.234 lượt đọc')
  })

  it('library.read-count.format: formats 1234567 with dot separators', () => {
    expect(formatReads(1234567)).toBe('1.234.567 lượt đọc')
  })
})

describe('library.read-count.format: constants', () => {
  it('library.read-count.format: HOT_LIMIT is 10', () => {
    expect(HOT_LIMIT).toBe(10)
  })
})
