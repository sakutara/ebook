import { describe, expect, it } from 'vitest'
import pkg from '../../package.json'
import { CHANGELOG } from '../../src/changelog'

// Release P1 (add-vieneu-voices, vn1-33): minor bump to 1.3.0 with a top changelog entry.
describe('release P1 version and changelog', () => {
  it('vn1-33.version.minor: package.json is >= 1.3.0', () => {
    expect(pkg.version).toMatch(/^1\.[3-9]\.\d+$/)
  })

  it('vn1-33.changelog.top: the 1.3.0 entry exists in CHANGELOG', () => {
    const entry = CHANGELOG.find((e) => e.version === '1.3.0')
    expect(entry?.version).toBe('1.3.0')
  })

  it('vn1-33.changelog.bullets: 2 to 5 non-empty Vietnamese bullets', () => {
    const items = CHANGELOG.find((e) => e.version === '1.3.0')!.items
    expect(items.length).toBeGreaterThanOrEqual(2)
    expect(items.length).toBeLessThanOrEqual(5)
    for (const item of items) {
      expect(item.trim().length).toBeGreaterThan(0)
      // Vietnamese diacritics present in every bullet
      expect(item).toMatch(/[ăâđêôơưáàảãạéèẻẽẹíìỉĩịóòỏõọúùủũụýỳỷỹỵấầẩẫậắằẳẵặếềểễệốồổỗộớờởỡợứừửữự]/i)
    }
  })

  it('vn1-33.changelog.content: covers HQ voice beta, per-book narrator, next-sentence rule', () => {
    const text = CHANGELOG.find((e) => e.version === '1.3.0')!.items.join(' ').toLowerCase()
    expect(text).toMatch(/chất lượng cao/)
    expect(text).toMatch(/beta/)
    expect(text).toMatch(/người đọc|giọng đọc/)
    expect(text).toMatch(/câu tiếp theo/)
  })
})
