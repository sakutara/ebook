import { describe, it, expect } from 'vitest'
import * as vieneu from '../../src/tts/engines/vendor/vieneu-tts-web/dist/index.js'
import {
  parseVoiceCatalog,
  narratorFor,
  dialoguePool,
  type VoiceCatalog,
  type VoiceCatalogV1,
} from '../../src/tts/voice-catalog'
import { BUILTIN_VOICE_CATALOG } from '../../src/tts/voice-catalog-default'
import { slugify } from '../../src/domain/slug'

const presetNames = (await vieneu.listVoices()).map((v) => v.name)
const presets = new Set(presetNames)

/** A small valid catalog as the owner would publish it (raw JSON shape). */
function rawCatalog(): Record<string, unknown> {
  return {
    version: 1,
    updatedAt: '2026-12-12T00:00:00Z',
    model: 'vieneu-v3-turbo',
    voices: [
      { id: 'thien-minh', preset: 'Thiện Minh', gender: 'male', age: 'young', roles: ['narrator'] },
      { id: 'duc-tri', preset: 'Đức Trí', gender: 'male', age: 'old', roles: ['narrator'] },
      { id: 'hai-dang', preset: 'Hải Đăng', gender: 'male', age: 'young', roles: ['dialogue'] },
      { id: 'mai-anh', preset: 'Mai Anh', gender: 'female', age: 'old', roles: ['narrator', 'dialogue'] },
    ],
    narrators: {
      default: 'thien-minh',
      genres: { 'Kinh dị': 'duc-tri', 'Đô thị': 'mai-anh' },
    },
  }
}

/** Replace one voice in the raw catalog by id (or append when absent). */
function withVoice(raw: Record<string, unknown>, voice: Record<string, unknown>): Record<string, unknown> {
  const voices = raw.voices as Record<string, unknown>[]
  return { ...raw, voices: [...voices, voice] }
}

function parsed(raw: unknown): VoiceCatalogV1 {
  const result = parseVoiceCatalog(raw, presets)
  if (result === null) throw new Error('expected the catalog to parse')
  return result
}

function ids(cat: VoiceCatalogV1): string[] {
  return cat.voices.map((v) => v.id)
}

describe('vn1-4 voice catalog: parseVoiceCatalog', () => {
  it('audiobook.catalog.drop: a voice with an unknown preset is dropped and the rest is kept', () => {
    const raw = withVoice(rawCatalog(), {
      id: 'ghost', preset: 'Không Có', gender: 'male', age: 'young', roles: ['dialogue'],
    })
    const cat = parsed(raw)
    expect(ids(cat)).toEqual(['thien-minh', 'duc-tri', 'hai-dang', 'mai-anh'])
  })

  it('audiobook.catalog.drop: a bad gender, a bad age, an empty roles list or a bad id drops only that voice', () => {
    const raw = rawCatalog()
    const bad = [
      { id: 'bad-gender', preset: 'Adam', gender: 'other', age: 'young', roles: ['dialogue'] },
      { id: 'bad-age', preset: 'Adam', gender: 'male', age: 'middle', roles: ['dialogue'] },
      { id: 'no-roles', preset: 'Adam', gender: 'male', age: 'young', roles: [] },
      { id: 'Bad Id', preset: 'Adam', gender: 'male', age: 'young', roles: ['dialogue'] },
      { id: 'bad-role', preset: 'Adam', gender: 'male', age: 'young', roles: ['chorus'] },
    ]
    let cur = raw
    for (const voice of bad) cur = withVoice(cur, voice)
    expect(ids(parsed(cur))).toEqual(['thien-minh', 'duc-tri', 'hai-dang', 'mai-anh'])
  })

  it('audiobook.catalog.drop: a genre pointing at a missing voice or a dialogue-only voice is dropped', () => {
    const raw = rawCatalog() as { narrators: { genres: Record<string, string> } }
    raw.narrators.genres = {
      'Kinh dị': 'duc-tri',
      'Tiên hiệp': 'nobody',
      'Ngôn tình': 'hai-dang',
    }
    const cat = parsed(raw)
    expect(cat.narrators.genres).toEqual({ 'Kinh dị': 'duc-tri' })
  })

  it('audiobook.catalog.drop: a duplicate voice id keeps the first one', () => {
    const raw = withVoice(rawCatalog(), {
      id: 'duc-tri', preset: 'Thái Sơn', gender: 'male', age: 'young', roles: ['narrator'],
    })
    const cat = parsed(raw)
    const duc = cat.voices.filter((v) => v.id === 'duc-tri')
    expect(duc).toHaveLength(1)
    expect(duc[0]?.preset).toBe('Đức Trí')
  })

  it('audiobook.catalog.drop: an invalid default narrator is repaired to the first narrator voice', () => {
    const raw = rawCatalog() as { narrators: { default: string } }
    raw.narrators.default = 'hai-dang'
    expect(parsed(raw).narrators.default).toBe('thien-minh')
  })

  it('audiobook.catalog.drop: a catalog with no narrator voice at all is rejected (null)', () => {
    const raw = rawCatalog() as { voices: Record<string, unknown>[] }
    raw.voices = raw.voices.filter((v) => !(v.roles as string[]).includes('narrator'))
    expect(parseVoiceCatalog(raw, presets)).toBeNull()
  })

  it('audiobook.catalog.builtin: a file with the wrong version, model or shape is rejected (null)', () => {
    expect(parseVoiceCatalog({ ...rawCatalog(), version: 2 }, presets)).toBeNull()
    expect(parseVoiceCatalog({ ...rawCatalog(), model: 'vieneu-v2' }, presets)).toBeNull()
    expect(parseVoiceCatalog('not json object', presets)).toBeNull()
    expect(parseVoiceCatalog(null, presets)).toBeNull()
  })

  it('audiobook.catalog.builtin: an absent rollout stays absent (the app treats it as on)', () => {
    expect(parsed(rawCatalog()).rollout).toBeUndefined()
    expect(parsed({ ...rawCatalog(), rollout: 'beta' }).rollout).toBe('beta')
  })
})

describe('vn1-4 voice catalog: narratorFor', () => {
  const cat: VoiceCatalog = { ...parsed(rawCatalog()), source: 'r2' }

  it('audiobook.narrator.genre: a book whose genre is mapped is read by that genre narrator', () => {
    expect(narratorFor(cat, ['Kinh dị'])).toBe('duc-tri')
    // genre keys are compared with genreKey(): case and diacritics do not matter
    expect(narratorFor(cat, ['kinh di'])).toBe('duc-tri')
  })

  it('audiobook.narrator.genre: the first mapped genre in the book order wins', () => {
    expect(narratorFor(cat, ['Đô thị', 'Kinh dị'])).toBe('mai-anh')
    expect(narratorFor(cat, ['Kinh dị', 'Đô thị'])).toBe('duc-tri')
    expect(narratorFor(cat, ['Lạ', 'Đô thị'])).toBe('mai-anh')
  })

  it('audiobook.narrator.default: no mapped genre gives the catalog default narrator', () => {
    expect(narratorFor(cat, [])).toBe('thien-minh')
    expect(narratorFor(cat, ['Tiên hiệp', 'Lạ'])).toBe('thien-minh')
  })

  it('audiobook.catalog.removed: a narrator the published catalog no longer lists falls back to the genre default and the catalog is not rewritten', () => {
    const before = parsed(rawCatalog())
    const raw = rawCatalog() as { voices: Record<string, unknown>[] }
    raw.voices = raw.voices.filter((v) => v.id !== 'duc-tri')
    const next = parsed(raw)
    // the genre entry that pointed at the removed voice is gone, so the default reads
    expect(narratorFor({ ...next, source: 'r2' }, ['Kinh dị'])).toBe('thien-minh')
    // parsing is pure: the earlier parse result is untouched
    expect(before.narrators.genres).toEqual({ 'Kinh dị': 'duc-tri', 'Đô thị': 'mai-anh' })
  })
})

describe('vn1-4 voice catalog: dialoguePool', () => {
  const cat: VoiceCatalog = { ...parsed(rawCatalog()), source: 'r2' }

  it('audiobook.catalog.drop: the pool holds only dialogue voices of that gender and age', () => {
    expect(dialoguePool(cat, 'male')).toEqual(['hai-dang'])
    expect(dialoguePool(cat, 'female')).toEqual(['mai-anh'])
    expect(dialoguePool(cat, 'female', 'old')).toEqual(['mai-anh'])
    expect(dialoguePool(cat, 'male', 'old')).toEqual([])
  })
})

describe('vn1-4 built-in voice catalog', () => {
  const design: Record<string, { preset: string; gender: 'male' | 'female'; age: 'young' | 'old'; roles: string[] }> = {
    'thien-minh': { preset: 'Thiện Minh', gender: 'male', age: 'young', roles: ['narrator'] },
    'thai-son': { preset: 'Thái Sơn', gender: 'male', age: 'young', roles: ['narrator'] },
    'thanh-binh': { preset: 'Thanh Bình', gender: 'male', age: 'young', roles: ['narrator'] },
    'duc-tri': { preset: 'Đức Trí', gender: 'male', age: 'old', roles: ['narrator'] },
    'thien-tam-duc': { preset: 'Thiền Tâm Đức', gender: 'male', age: 'old', roles: ['narrator'] },
    'quynh-anh': { preset: 'Quỳnh Anh', gender: 'female', age: 'young', roles: ['narrator'] },
    'ngoc-linh': { preset: 'Ngọc Linh', gender: 'female', age: 'young', roles: ['narrator'] },
    'kim-thanh': { preset: 'Kim Thanh', gender: 'female', age: 'young', roles: ['narrator'] },
    'thuc-doan': { preset: 'Thục Đoan', gender: 'female', age: 'young', roles: ['narrator'] },
    'my-duyen': { preset: 'Mỹ Duyên', gender: 'female', age: 'young', roles: ['narrator'] },
    'mai-anh': { preset: 'Mai Anh', gender: 'female', age: 'old', roles: ['narrator', 'dialogue'] },
    'hai-dang': { preset: 'Hải Đăng', gender: 'male', age: 'young', roles: ['dialogue'] },
    'adam-bua': { preset: 'Adam bựa', gender: 'male', age: 'young', roles: ['dialogue'] },
    'quoc-tuan': { preset: 'Quốc Tuấn', gender: 'male', age: 'young', roles: ['dialogue'] },
    'quang-son': { preset: 'Quang Sơn', gender: 'male', age: 'young', roles: ['dialogue'] },
    'minh-duc': { preset: 'Minh Đức', gender: 'male', age: 'young', roles: ['dialogue'] },
    'minh-triet': { preset: 'Minh Triết', gender: 'male', age: 'young', roles: ['dialogue'] },
    adam: { preset: 'Adam', gender: 'male', age: 'old', roles: ['dialogue'] },
    'pham-tuyen': { preset: 'Phạm Tuyên', gender: 'male', age: 'old', roles: ['dialogue'] },
    'xuan-vinh': { preset: 'Xuân Vĩnh', gender: 'male', age: 'old', roles: ['dialogue'] },
    'truc-ly': { preset: 'Trúc Ly', gender: 'female', age: 'young', roles: ['dialogue'] },
    'doan-trang': { preset: 'Đoan Trang', gender: 'female', age: 'young', roles: ['dialogue'] },
    'ngoc-tran': { preset: 'Ngọc Trân', gender: 'female', age: 'young', roles: ['dialogue'] },
    'thuy-dung': { preset: 'Thùy Dung', gender: 'female', age: 'young', roles: ['dialogue'] },
    'ngoc-huyen': { preset: 'Ngọc Huyền', gender: 'female', age: 'old', roles: ['dialogue'] },
  }

  it('audiobook.catalog.builtin: the built-in catalog passes parseVoiceCatalog against the vendored preset set without dropping anything', () => {
    const { source: _source, ...plain } = BUILTIN_VOICE_CATALOG
    const result = parseVoiceCatalog(BUILTIN_VOICE_CATALOG, presets)
    expect(result).not.toBeNull()
    expect(result).toEqual(plain)
    expect(BUILTIN_VOICE_CATALOG.source).toBe('builtin')
    expect(BUILTIN_VOICE_CATALOG.rollout).toBe('beta')
  })

  it('audiobook.catalog.builtin: the built-in has the 25 vendored presets, each id the slug of its preset name', () => {
    expect(presetNames).toHaveLength(25)
    expect(BUILTIN_VOICE_CATALOG.voices).toHaveLength(25)
    for (const voice of BUILTIN_VOICE_CATALOG.voices) {
      expect(presets.has(voice.preset)).toBe(true)
      expect(voice.id).toBe(slugify(voice.preset))
    }
    expect(new Set(BUILTIN_VOICE_CATALOG.voices.map((v) => v.preset))).toEqual(presets)
  })

  it('audiobook.catalog.builtin: each voice has the gender, age and roles of the design F table', () => {
    expect(BUILTIN_VOICE_CATALOG.voices.map((v) => v.id).sort()).toEqual(Object.keys(design).sort())
    for (const voice of BUILTIN_VOICE_CATALOG.voices) {
      const want = design[voice.id]
      expect(want, voice.id).toBeDefined()
      expect(voice).toEqual({ id: voice.id, ...want })
    }
  })

  it('audiobook.catalog.builtin: genres map to the design F narrators and the default is thien-minh', () => {
    expect(BUILTIN_VOICE_CATALOG.narrators.default).toBe('thien-minh')
    expect(BUILTIN_VOICE_CATALOG.narrators.genres).toEqual({
      'Kinh dị': 'duc-tri',
      'Linh dị': 'duc-tri',
      'Trinh thám': 'duc-tri',
      'Huyền nghi': 'duc-tri',
      'Ngôn tình': 'quynh-anh',
      'Đam mỹ': 'quynh-anh',
      'Bách hợp': 'quynh-anh',
      'Thanh xuân': 'quynh-anh',
      'Tiên hiệp': 'thien-minh',
      'Huyền huyễn': 'thien-minh',
      'Kiếm hiệp': 'thien-minh',
      'Võ hiệp': 'thien-minh',
      'Lịch sử': 'thien-minh',
      'Quân sự': 'thien-minh',
      'Khoa huyễn': 'thai-son',
      'Đô thị': 'thai-son',
      'Hệ thống': 'thai-son',
      'Võng du': 'thai-son',
      'Gia đấu': 'ngoc-linh',
      'Cung đấu': 'ngoc-linh',
      'Điền văn': 'ngoc-linh',
      'Cổ đại': 'ngoc-linh',
    })
  })

  it('audiobook.narrator.genre: with the built-in catalog a Kinh dị book is read by Đức Trí and a Khoa huyễn book by Thái Sơn', () => {
    const cat: VoiceCatalog = BUILTIN_VOICE_CATALOG
    expect(narratorFor(cat, ['Kinh dị'])).toBe('duc-tri')
    expect(narratorFor(cat, ['Khoa huyễn'])).toBe('thai-son')
    expect(narratorFor(cat, ['Lạ'])).toBe('thien-minh')
  })

  it('audiobook.catalog.builtin: the built-in dialogue pools follow the design F table', () => {
    const cat: VoiceCatalog = BUILTIN_VOICE_CATALOG
    expect(dialoguePool(cat, 'male', 'young')).toEqual([
      'hai-dang', 'adam-bua', 'quoc-tuan', 'quang-son', 'minh-duc', 'minh-triet',
    ])
    expect(dialoguePool(cat, 'male', 'old')).toEqual(['adam', 'pham-tuyen', 'xuan-vinh'])
    expect(dialoguePool(cat, 'female', 'young')).toEqual(['truc-ly', 'doan-trang', 'ngoc-tran', 'thuy-dung'])
    expect(dialoguePool(cat, 'female', 'old')).toEqual(['mai-anh', 'ngoc-huyen'])
  })
})
