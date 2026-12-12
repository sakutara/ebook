import { describe, expect, it } from 'vitest'
import pkg from '../../package.json'
import { CHANGELOG } from '../../src/changelog'

// Release P1 (add-vieneu-voices, vn1-33): minor bump to 1.3.0 with a top changelog entry.
describe('release P1 version and changelog', () => {
  it('vn1-33.version.minor: package.json is 1.3.0', () => {
    expect(pkg.version).toBe('1.3.0')
  })

  it('vn1-33.changelog.top: the newest entry is 1.3.0', () => {
    expect(CHANGELOG[0].version).toBe('1.3.0')
  })

  it('vn1-33.changelog.bullets: 2 to 5 non-empty Vietnamese bullets', () => {
    const items = CHANGELOG[0].items
    expect(items.length).toBeGreaterThanOrEqual(2)
    expect(items.length).toBeLessThanOrEqual(5)
    for (const item of items) {
      expect(item.trim().length).toBeGreaterThan(0)
      // Vietnamese diacritics present in every bullet
      expect(item).toMatch(/[ăâđêôơưáàảãạéèẻẽẹíìỉĩịóòỏõọúùủũụýỳỷỹỵấầẩẫậắằẳẵặếềểễệốồổỗộớờởỡợứừửữự]/i)
    }
  })

  it('vn1-33.changelog.content: covers HQ voice beta, per-book narrator, next-sentence rule', () => {
    const text = CHANGELOG[0].items.join(' ').toLowerCase()
    expect(text).toMatch(/chất lượng cao/)
    expect(text).toMatch(/beta/)
    expect(text).toMatch(/người đọc|giọng đọc/)
    expect(text).toMatch(/câu tiếp theo/)
  })
})
