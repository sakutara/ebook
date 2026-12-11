import { describe, it, expect } from 'vitest'
import { isUserMove, USER_REASONS, type PagePos } from '../../src/reader/relocate-move'

const at = (page: number | undefined, index = 2, fraction = 0.4): PagePos => ({ index, page, fraction })

describe('audiobook.follow.tap: isUserMove counts only real moves', () => {
  it('audiobook.follow.tap a snap back to the same page is not a user move', () => {
    expect(isUserMove(at(5), at(5), 'snap')).toBe(false)
  })

  it('audiobook.follow.tap a snap onto another page is a user move', () => {
    expect(isUserMove(at(5), at(6), 'snap')).toBe(true)
  })

  it('audiobook.follow.tap a snap into another section is a user move', () => {
    expect(isUserMove(at(5, 2), at(5, 3), 'snap')).toBe(true)
  })

  it('audiobook.follow.tap a same-page snap with an unchanged fraction and no page is not a user move', () => {
    expect(isUserMove(at(undefined, 2, 0.4), at(undefined, 2, 0.4), 'snap')).toBe(false)
  })
})

describe('audiobook.follow.page: isUserMove reasons and fraction branch', () => {
  it('audiobook.follow.page a page turn is a user move', () => {
    expect(isUserMove(at(5), at(6), 'page')).toBe(true)
  })

  it('audiobook.follow.page navigation, anchor and selection are never user moves', () => {
    for (const reason of ['navigation', 'anchor', 'selection']) {
      expect(isUserMove(at(5), at(6), reason)).toBe(false)
      expect(isUserMove(at(5, 2), at(5, 3), reason)).toBe(false)
    }
  })

  it('audiobook.follow.page a missing reason is not a user move', () => {
    expect(isUserMove(at(5), at(6), undefined)).toBe(false)
  })

  it('audiobook.follow.page without page, a fraction change above 1e-3 is a user move', () => {
    expect(isUserMove(at(undefined, 2, 0.4), at(undefined, 2, 0.5), 'scroll')).toBe(true)
  })

  it('audiobook.follow.page without page, a fraction change of 1e-3 or less is not a user move', () => {
    expect(isUserMove(at(undefined, 2, 0.4), at(undefined, 2, 0.4005), 'scroll')).toBe(false)
  })

  it('audiobook.follow.page exports the user reasons page, snap and scroll', () => {
    expect([...USER_REASONS]).toEqual(['page', 'snap', 'scroll'])
  })
})
