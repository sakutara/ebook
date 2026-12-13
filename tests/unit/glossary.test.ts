import { describe, it, expect, vi } from 'vitest'
import type { AppDB } from '../../src/db/db'
import {
  GLOSSARY_TTL_MS,
  glossarySettingKey,
  loadBookGlossary,
  parseGlossary,
  resolveCharacter,
  type StoredGlossary,
} from '../../src/tts/glossary'

function makeFakeDb(initial: Record<string, StoredGlossary> = {}) {
  const store = new Map<string, { key: string; value: StoredGlossary; updatedAt: number }>()
  for (const [k, v] of Object.entries(initial)) {
    store.set(k, { key: k, value: v, updatedAt: v.fetchedAt })
  }
  const db = {
    settings: {
      get: vi.fn(async (key: string) => store.get(key)),
      put: vi.fn(async (row: { key: string; value: StoredGlossary; updatedAt: number }) => {
        store.set(row.key, row)
        return row.key
      }),
    },
  } as unknown as AppDB
  return { db, store }
}

describe('vn3-1 glossary: parseGlossary', () => {
  it('parses valid v1 glossary JSON string and normalizes names and aliases to NFC', () => {
    const nfdName = 'Tra\u0302\u0300n Mo\u0323\u0302'.normalize('NFD')
    const nfdAlias = 'Mo\u0323\u0302 ca'.normalize('NFD')
    const raw = JSON.stringify({
      version: 1,
      characters: [
        {
          name: `  ${nfdName}  `,
          aliases: [` ${nfdAlias} `, ''],
          gender: 'male',
          age: 'young',
        },
        {
          name: 'Linh Nhi',
          gender: 'female',
        },
      ],
    })

    const parsed = parseGlossary(raw)
    expect(parsed).not.toBeNull()
    expect(parsed!.version).toBe(1)
    expect(parsed!.characters).toHaveLength(2)
    expect(parsed!.characters[0]).toEqual({
      name: nfdName.normalize('NFC'),
      aliases: [nfdAlias.normalize('NFC')],
      gender: 'male',
      age: 'young',
    })
    expect(parsed!.characters[1]).toEqual({
      name: 'Linh Nhi',
      aliases: [],
      gender: 'female',
      age: undefined,
    })
  })

  it('returns null for malformed JSON, wrong version, or non-array characters', () => {
    expect(parseGlossary('{bad json')).toBeNull()
    expect(parseGlossary(null)).toBeNull()
    expect(parseGlossary({ version: 2, characters: [] })).toBeNull()
    expect(parseGlossary({ version: 1, characters: 'nope' })).toBeNull()
  })

  it('drops invalid character entries and enforces 500-character, 80-char name, and 10-alias limits', () => {
    const tooLongName = 'a'.repeat(81)
    const manyAliases = Array.from({ length: 15 }, (_, i) => `alias-${i}`)
    const extraChars = Array.from({ length: 505 }, (_, i) => ({
      name: `Char ${i}`,
      gender: 'male',
    }))

    const parsedLimits = parseGlossary({
      version: 1,
      characters: [
        { name: '', gender: 'male' },
        { name: tooLongName, gender: 'female' },
        { name: 'Bad Gender', gender: 'other' },
        { name: 'Bad Age', gender: 'male', age: 'teen' },
        { name: 'Valid', aliases: manyAliases, gender: 'female', age: 'old' },
      ],
    })
    expect(parsedLimits?.characters).toEqual([
      {
        name: 'Valid',
        aliases: manyAliases.slice(0, 10),
        gender: 'female',
        age: 'old',
      },
    ])

    const parsedCap = parseGlossary({ version: 1, characters: extraChars })
    expect(parsedCap?.characters).toHaveLength(500)
  })
})

describe('vn3-1 glossary: resolveCharacter', () => {
  const glossary = parseGlossary({
    version: 1,
    characters: [
      {
        name: 'Trần Mộ',
        aliases: ['Mộ ca', 'Tiểu Trần'],
        gender: 'male',
        age: 'young',
      },
    ],
  })!

  it('audiobook.dialogue.match: matches speaker by trim + Unicode NFC against name or alias', () => {
    const nfdSpeaker = '  Tra\u0302\u0300n Mo\u0323\u0302  '.normalize('NFD')
    const byName = resolveCharacter(glossary, nfdSpeaker)
    expect(byName?.name).toBe('Trần Mộ')

    const nfdAlias = 'Mo\u0323\u0302 ca'.normalize('NFD')
    const byAlias = resolveCharacter(glossary, ` ${nfdAlias} `)
    expect(byAlias?.name).toBe('Trần Mộ')
  })

  it('audiobook.dialogue.fallback: returns null when glossary is null or speaker is unknown', () => {
    expect(resolveCharacter(null, 'Trần Mộ')).toBeNull()
    expect(resolveCharacter(glossary, '')).toBeNull()
    expect(resolveCharacter(glossary, 'Người lạ')).toBeNull()
  })
})

describe('vn3-1 glossary: loadBookGlossary (ADR 0016 embedded-first + R2 fallback)', () => {
  const validJson = JSON.stringify({
    version: 1,
    characters: [{ name: 'Trần Mộ', gender: 'male', age: 'young' }],
  })
  const r2Json = JSON.stringify({
    version: 1,
    characters: [{ name: 'R2 Hero', gender: 'female', age: 'old' }],
  })

  it('audiobook.glossary.embedded-primary: uses embedded EPUB glossary without calling R2', async () => {
    const { db } = makeFakeDb()
    const fetchR2Text = vi.fn(async () => r2Json)

    const result = await loadBookGlossary({
      slug: 'my-book',
      db,
      readEmbeddedText: async () => validJson,
      fetchR2Text,
      now: () => 1_000,
    })

    expect(result?.characters[0].name).toBe('Trần Mộ')
    expect(fetchR2Text).not.toHaveBeenCalled()
  })

  it('audiobook.glossary.embedded-offline: works offline when embedded glossary is present', async () => {
    const { db } = makeFakeDb()
    const fetchR2Text = vi.fn(async () => {
      throw new Error('offline')
    })

    const result = await loadBookGlossary({
      slug: 'local-only',
      db,
      readEmbeddedText: async () => validJson,
      fetchR2Text,
      now: () => 1_000,
    })

    expect(result?.characters[0].name).toBe('Trần Mộ')
    expect(fetchR2Text).not.toHaveBeenCalled()
  })

  it('audiobook.glossary.r2-fallback: falls back to R2 when embedded is missing or malformed and caches 24h', async () => {
    const { db, store } = makeFakeDb()
    const fetchR2Text = vi.fn(async () => r2Json)

    const first = await loadBookGlossary({
      slug: 'legacy-book',
      db,
      readEmbeddedText: async () => '{malformed',
      fetchR2Text,
      now: () => 10_000,
    })

    expect(first?.characters[0].name).toBe('R2 Hero')
    expect(fetchR2Text).toHaveBeenCalledTimes(1)
    expect(store.get(glossarySettingKey('legacy-book'))?.value.fetchedAt).toBe(10_000)

    // Within 24h TTL: uses cached copy without refetching
    const second = await loadBookGlossary({
      slug: 'legacy-book',
      db,
      readEmbeddedText: async () => null,
      fetchR2Text,
      now: () => 10_000 + GLOSSARY_TTL_MS - 1,
    })
    expect(second?.characters[0].name).toBe('R2 Hero')
    expect(fetchR2Text).toHaveBeenCalledTimes(1)
  })

  it('audiobook.dialogue.glossary-offline: uses stale cached glossary when offline and embedded is absent', async () => {
    const key = glossarySettingKey('offline-book')
    const { db } = makeFakeDb({
      [key]: { body: JSON.parse(r2Json), fetchedAt: 1_000 },
    })
    const fetchR2Text = vi.fn(async () => {
      throw new Error('NetworkError')
    })

    const result = await loadBookGlossary({
      slug: 'offline-book',
      db,
      readEmbeddedText: async () => null,
      fetchR2Text,
      now: () => 1_000 + GLOSSARY_TTL_MS + 5_000,
    })

    expect(result?.characters[0].name).toBe('R2 Hero')
  })

  it('audiobook.glossary.none-fallback: caches 404 null for 24h and returns null without error', async () => {
    const { db, store } = makeFakeDb()
    const fetchR2Text = vi.fn(async () => null)

    const first = await loadBookGlossary({
      slug: 'no-glossary',
      db,
      readEmbeddedText: async () => null,
      fetchR2Text,
      now: () => 5_000,
    })

    expect(first).toBeNull()
    expect(fetchR2Text).toHaveBeenCalledTimes(1)
    expect(store.get(glossarySettingKey('no-glossary'))?.value).toEqual({
      body: null,
      fetchedAt: 5_000,
    })

    const second = await loadBookGlossary({
      slug: 'no-glossary',
      db,
      readEmbeddedText: async () => null,
      fetchR2Text,
      now: () => 5_000 + 60_000,
    })
    expect(second).toBeNull()
    expect(fetchR2Text).toHaveBeenCalledTimes(1)
  })
})
