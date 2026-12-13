import { describe, it, expect, beforeEach } from 'vitest'
import { AppDB } from '../../src/db/db'
import { exportData, importData } from '../../src/data/backup'
import { DEFAULT_AUDIO_PREFS, type AudioPrefs } from '../../src/tts/prefs'
import type { Utterance } from '../../src/tts/types'
import type { VoiceCatalog } from '../../src/tts/voice-catalog'
import {
  bookVoicesKey,
  loadBookVoices,
  setBookNarrator,
  resetBookNarrator,
  setCharacterVoice,
  resetCharacterVoices,
  assignCharacterVoices,
  voiceFor,
  deviceVoiceFor,
  type BookVoicesV1,
} from '../../src/tts/book-voices'
import { parseGlossary } from '../../src/tts/glossary'

const CAT: VoiceCatalog = {
  version: 1,
  updatedAt: '2026-12-12T00:00:00Z',
  model: 'vieneu-v3-turbo',
  source: 'builtin',
  voices: [
    { id: 'thien-minh', preset: 'Thiện Minh', gender: 'male', age: 'young', roles: ['narrator'] },
    { id: 'duc-tri', preset: 'Đức Trí', gender: 'male', age: 'old', roles: ['narrator'] },
    { id: 'mai-anh', preset: 'Mai Anh', gender: 'female', age: 'old', roles: ['narrator', 'dialogue'] },
    { id: 'hai-dang', preset: 'Hải Đăng', gender: 'male', age: 'young', roles: ['dialogue'] },
  ],
  narrators: { default: 'thien-minh', genres: { 'Kinh dị': 'duc-tri', 'Đô thị': 'mai-anh' } },
}

const PREFS: AudioPrefs = { ...DEFAULT_AUDIO_PREFS, voice: 'tinyvoca:1', dialogueVoice: 'tinyvoca:2' }

const NO_BOOK: BookVoicesV1 = { v: 1, characters: {}, userSet: [] }

function utt(text: string, extra: Partial<Utterance> = {}): Utterance {
  const node = document.createTextNode(text)
  return {
    text,
    start: { node, offset: 0 },
    end: { node, offset: text.length },
    pause: 'sentence',
    heading: false,
    dialogue: false,
    chapterStart: false,
    ...extra,
  }
}

let db: AppDB
beforeEach(() => {
  db = new AppDB(`bv-${crypto.randomUUID()}`)
})

describe('audiobook.narrator.genre', () => {
  it('audiobook.narrator.genre: a book with no saved choice reads with the narrator of its first mapped genre', () => {
    const voice = voiceFor(utt('Trời tối.'), {
      engine: 'vieneu',
      prefs: PREFS,
      cat: CAT,
      book: NO_BOOK,
      genres: ['Không rõ', 'Kinh dị', 'Đô thị'],
    })
    expect(voice).toBe('duc-tri')
  })

  it('audiobook.narrator.genre: the book order decides, not the catalog order', () => {
    const voice = voiceFor(utt('Nắng.'), { engine: 'vieneu', prefs: PREFS, cat: CAT, book: NO_BOOK, genres: ['Đô thị', 'Kinh dị'] })
    expect(voice).toBe('mai-anh')
  })
})

describe('audiobook.narrator.default', () => {
  it('audiobook.narrator.default: when no genre of the book is mapped, the catalog default narrator reads', () => {
    const voice = voiceFor(utt('Nắng.'), { engine: 'vieneu', prefs: PREFS, cat: CAT, book: NO_BOOK, genres: ['Khoa huyễn'] })
    expect(voice).toBe('thien-minh')
  })

  it('audiobook.narrator.default: no genres at all also gives the default narrator', () => {
    expect(voiceFor(utt('Nắng.'), { engine: 'vieneu', prefs: PREFS, cat: CAT, book: NO_BOOK, genres: [] })).toBe('thien-minh')
  })
})

describe('audiobook.narrator.choice', () => {
  it('audiobook.narrator.choice: a saved narrator is used for that book and is stored under audio.book.<slug>', async () => {
    await setBookNarrator(db, 'sach-a', 'mai-anh')
    const row = await db.settings.get('audio.book.sach-a')
    expect(row?.value).toMatchObject({ v: 1, narrator: 'mai-anh' })
    expect(bookVoicesKey('sach-a')).toBe('audio.book.sach-a')
    const book = await loadBookVoices(db, 'sach-a')
    const voice = voiceFor(utt('Nắng.'), { engine: 'vieneu', prefs: PREFS, cat: CAT, book, genres: ['Kinh dị'] })
    expect(voice).toBe('mai-anh')
  })

  it('audiobook.narrator.choice: other books keep their own narrator', async () => {
    await setBookNarrator(db, 'sach-a', 'mai-anh')
    const other = await loadBookVoices(db, 'sach-b')
    expect(other.narrator).toBeUndefined()
    expect(voiceFor(utt('Nắng.'), { engine: 'vieneu', prefs: PREFS, cat: CAT, book: other, genres: ['Kinh dị'] })).toBe('duc-tri')
  })

  it('audiobook.narrator.choice: a saved narrator that the catalog no longer lists falls back to the genre narrator', () => {
    const book: BookVoicesV1 = { v: 1, narrator: 'gone-voice', characters: {}, userSet: [] }
    expect(voiceFor(utt('Nắng.'), { engine: 'vieneu', prefs: PREFS, cat: CAT, book, genres: ['Kinh dị'] })).toBe('duc-tri')
  })

  it('audiobook.catalog.removed: a removed narrator uses the genre default and the stored choice is not rewritten', async () => {
    await setBookNarrator(db, 'sach-a', 'gone-voice')
    const before = await db.settings.get('audio.book.sach-a')
    const book = await loadBookVoices(db, 'sach-a')
    expect(voiceFor(utt('Nắng.'), { engine: 'vieneu', prefs: PREFS, cat: CAT, book, genres: [] })).toBe('thien-minh')
    expect(await db.settings.get('audio.book.sach-a')).toEqual(before)
  })

  it('audiobook.catalog.removed: a narrator id that is only a dialogue voice is not a narrator', () => {
    const book: BookVoicesV1 = { v: 1, narrator: 'hai-dang', characters: {}, userSet: [] }
    expect(voiceFor(utt('Nắng.'), { engine: 'vieneu', prefs: PREFS, cat: CAT, book, genres: [] })).toBe('thien-minh')
  })
})

describe('audiobook.narrator.reset', () => {
  it('audiobook.narrator.reset: reset deletes the narrator, and the genre narrator reads again', async () => {
    await setBookNarrator(db, 'sach-a', 'mai-anh')
    await resetBookNarrator(db, 'sach-a')
    const book = await loadBookVoices(db, 'sach-a')
    expect(book.narrator).toBeUndefined()
    expect(voiceFor(utt('Nắng.'), { engine: 'vieneu', prefs: PREFS, cat: CAT, book, genres: ['Kinh dị'] })).toBe('duc-tri')
  })

  it('audiobook.narrator.reset: reset on a book without a choice is harmless', async () => {
    await expect(resetBookNarrator(db, 'sach-z')).resolves.toBeUndefined()
    expect((await loadBookVoices(db, 'sach-z')).narrator).toBeUndefined()
  })
})

describe('audiobook.switch.tiny-choices', () => {
  const book: BookVoicesV1 = { v: 1, narrator: 'mai-anh', characters: {}, userSet: [] }

  it('audiobook.switch.tiny-choices: on TinyVoca the narration uses the reader voice and never the per-book narrator', () => {
    const voice = voiceFor(utt('Nắng.'), { engine: 'tinyvoca', prefs: PREFS, cat: CAT, book, genres: ['Kinh dị'] })
    expect(voice).toBe('tinyvoca:1')
  })

  it('audiobook.switch.tiny-choices: on TinyVoca dialogue uses the dialogue setting when set', () => {
    const voice = voiceFor(utt('“Ai đó?”', { dialogue: true }), { engine: 'tinyvoca', prefs: PREFS, cat: CAT, book, genres: [] })
    expect(voice).toBe('tinyvoca:2')
  })

  it('audiobook.switch.tiny-choices: on TinyVoca dialogue uses the narration voice when no dialogue setting', () => {
    const prefs = { ...PREFS, dialogueVoice: '' }
    expect(voiceFor(utt('“Ai đó?”', { dialogue: true }), { engine: 'tinyvoca', prefs, cat: CAT, book, genres: [] })).toBe('tinyvoca:1')
  })

  it('audiobook.switch.tiny-choices: on system voices the result equals today’s choice', () => {
    const prefs = { ...PREFS, voice: 'system:Linh', dialogueVoice: '' }
    for (const u of [utt('Nắng.'), utt('“Ai đó?”', { dialogue: true })]) {
      expect(voiceFor(u, { engine: 'system', prefs, cat: CAT, book, genres: [] })).toBe(deviceVoiceFor(u, prefs))
    }
    expect(deviceVoiceFor(utt('Nắng.'), prefs)).toBe('system:Linh')
  })

  it('audiobook.switch.tiny-choices: the per-book choice is kept in storage when TinyVoca plays', async () => {
    await setBookNarrator(db, 'sach-a', 'mai-anh')
    const before = await db.settings.get('audio.book.sach-a')
    const loaded = await loadBookVoices(db, 'sach-a')
    voiceFor(utt('Nắng.'), { engine: 'tinyvoca', prefs: PREFS, cat: CAT, book: loaded, genres: [] })
    expect(await db.settings.get('audio.book.sach-a')).toEqual(before)
  })
})

describe('audiobook.book.offline', () => {
  it('audiobook.book.offline: a narrator change is saved on the device and used at once, with no outbox op', async () => {
    await setBookNarrator(db, 'sach-a', 'duc-tri')
    const book = await loadBookVoices(db, 'sach-a')
    expect(voiceFor(utt('Nắng.'), { engine: 'vieneu', prefs: PREFS, cat: CAT, book, genres: [] })).toBe('duc-tri')
    expect(await db.outbox.count()).toBe(0)
  })
})

describe('audiobook.book.resync', () => {
  it('audiobook.book.resync: a backup round trip keeps the audio.book.<slug> key and its narrator', async () => {
    await setBookNarrator(db, 'sach-a', 'mai-anh')
    const blob = await exportData(db)
    const json = await blob.text()
    await db.settings.clear()
    expect(await db.settings.get('audio.book.sach-a')).toBeUndefined()
    await importData(db, json)
    const restored = await db.settings.get('audio.book.sach-a')
    expect(restored?.value).toMatchObject({ v: 1, narrator: 'mai-anh' })
    expect((await loadBookVoices(db, 'sach-a')).narrator).toBe('mai-anh')
  })
})

describe('vn3-3 per-character voice assignment', () => {
  const MULTI_CAT: VoiceCatalog = {
    version: 1,
    updatedAt: '2026-12-12T00:00:00Z',
    model: 'vieneu-v3-turbo',
    source: 'builtin',
    voices: [
      { id: 'thien-minh', preset: 'Thiện Minh', gender: 'male', age: 'young', roles: ['narrator', 'dialogue'] },
      { id: 'hai-dang', preset: 'Hải Đăng', gender: 'male', age: 'young', roles: ['dialogue'] },
      { id: 'minh-quan', preset: 'Minh Quân', gender: 'male', age: 'young', roles: ['dialogue'] },
      { id: 'mai-anh', preset: 'Mai Anh', gender: 'female', age: 'old', roles: ['narrator', 'dialogue'] },
    ],
    narrators: { default: 'thien-minh', genres: {} },
  }

  const GLOSSARY = parseGlossary({
    version: 1,
    characters: [
      { name: 'Trần Mộ', aliases: ['Mộ ca'], gender: 'male', age: 'young' },
      { name: 'Bình An', gender: 'male', age: 'young' },
      { name: 'Lão Bà', gender: 'female', age: 'old' },
      { name: 'Thiếu Nữ', gender: 'female', age: 'young' },
    ],
  })!

  it('audiobook.dialogue.distinct: sorts by name, excludes narrator and already-used voices, and persists picks', async () => {
    const book = await assignCharacterVoices({
      db,
      slug: 'distinct-book',
      cat: MULTI_CAT,
      glossary: GLOSSARY,
      genres: [],
      rand: () => 0,
    })

    // Narrator is thien-minh; Bình An (sorted first) gets hai-dang, Trần Mộ gets minh-quan.
    expect(book.characters['Bình An']).toBe('hai-dang')
    expect(book.characters['Trần Mộ']).toBe('minh-quan')
    expect(book.characters['Lão Bà']).toBe('mai-anh')
    // No female young dialogue voice in MULTI_CAT -> no assignment.
    expect(book.characters['Thiếu Nữ']).toBeUndefined()

    // Stable across reload
    const reloaded = await loadBookVoices(db, 'distinct-book')
    expect(reloaded.characters).toEqual(book.characters)
  })

  it('audiobook.dialogue.voice: voiceFor resolves speaker via glossary and ignores it on TinyVoca', async () => {
    const book = await assignCharacterVoices({
      db,
      slug: 'voice-book',
      cat: MULTI_CAT,
      glossary: GLOSSARY,
      genres: [],
      rand: () => 0,
    })

    const vTurbo = voiceFor(utt('Chào.', { dialogue: true, speaker: 'Mộ ca' }), {
      engine: 'vieneu',
      prefs: PREFS,
      cat: MULTI_CAT,
      book,
      genres: [],
      glossary: GLOSSARY,
    })
    expect(vTurbo).toBe('minh-quan')

    const vTiny = voiceFor(utt('Chào.', { dialogue: true, speaker: 'Mộ ca' }), {
      engine: 'tinyvoca',
      prefs: PREFS,
      cat: MULTI_CAT,
      book,
      genres: [],
      glossary: GLOSSARY,
    })
    expect(vTiny).toBe('tinyvoca:2')
  })

  it('audiobook.dialogue.fallback: falls back to narrator when speaker is unknown, pool empty, or voice removed', () => {
    const book: BookVoicesV1 = {
      v: 1,
      characters: { 'Trần Mộ': 'removed-voice' },
      userSet: [],
    }

    expect(
      voiceFor(utt('...', { dialogue: true, speaker: 'Trần Mộ' }), {
        engine: 'vieneu',
        prefs: PREFS,
        cat: MULTI_CAT,
        book,
        genres: [],
        glossary: GLOSSARY,
      }),
    ).toBe('thien-minh')

    expect(
      voiceFor(utt('...', { dialogue: true, speaker: 'Thiếu Nữ' }), {
        engine: 'vieneu',
        prefs: PREFS,
        cat: MULTI_CAT,
        book,
        genres: [],
        glossary: GLOSSARY,
      }),
    ).toBe('thien-minh')
  })

  it('audiobook.dialogue.change & audiobook.narrator.reset: userSet tracks manual changes and reset re-picks only userSet', async () => {
    await assignCharacterVoices({
      db,
      slug: 'change-book',
      cat: MULTI_CAT,
      glossary: GLOSSARY,
      genres: [],
      rand: () => 0,
    })

    await setCharacterVoice(db, 'change-book', 'Trần Mộ', 'hai-dang')
    let book = await loadBookVoices(db, 'change-book')
    expect(book.characters['Trần Mộ']).toBe('hai-dang')
    expect(book.userSet).toContain('Trần Mộ')

    await resetCharacterVoices(db, 'change-book')
    book = await loadBookVoices(db, 'change-book')
    expect(book.userSet).toEqual([])
    expect(book.characters['Trần Mộ']).toBeUndefined()
    expect(book.characters['Bình An']).toBe('hai-dang')
  })

  it('audiobook.settings.dialogue-precedence: resolves manual > global group > auto-assigned > narrator', () => {
    const u = utt('“Chào.”', { dialogue: true, speaker: 'Trần Mộ' }) // male, young -> male_young
    const prefsWithGroup: AudioPrefs = {
      ...PREFS,
      hqDialogueVoices: { male_young: 'duc-tri' },
    }

    // (1) Manual per-book override wins over global group override
    const manualBook: BookVoicesV1 = {
      v: 1,
      narrator: 'thien-minh',
      characters: { 'Trần Mộ': 'hai-dang' },
      userSet: ['Trần Mộ'],
    }
    expect(voiceFor(u, { engine: 'vieneu', prefs: prefsWithGroup, cat: CAT, book: manualBook, genres: [], glossary: GLOSSARY })).toBe('hai-dang')

    // (2) Global group override wins over auto-assigned per-character voice
    const autoBook: BookVoicesV1 = {
      v: 1,
      narrator: 'thien-minh',
      characters: { 'Trần Mộ': 'hai-dang' },
      userSet: [],
    }
    expect(voiceFor(u, { engine: 'vieneu', prefs: prefsWithGroup, cat: CAT, book: autoBook, genres: [], glossary: GLOSSARY })).toBe('duc-tri')

    // (3) Auto-assigned per-character voice used when global group override is unset/empty/invalid
    const emptyGroupPrefs: AudioPrefs = { ...PREFS, hqDialogueVoices: { male_young: '' } }
    expect(voiceFor(u, { engine: 'vieneu', prefs: emptyGroupPrefs, cat: CAT, book: autoBook, genres: [], glossary: GLOSSARY })).toBe('hai-dang')

    // (4) Fallback to book narrator when no manual, global group, or auto-assigned voice
    const noCharBook: BookVoicesV1 = { v: 1, narrator: 'thien-minh', characters: {}, userSet: [] }
    expect(voiceFor(u, { engine: 'vieneu', prefs: emptyGroupPrefs, cat: CAT, book: noCharBook, genres: [], glossary: GLOSSARY })).toBe('thien-minh')
  })
})

describe('audiobook.saver', () => {
  it('audiobook.saver.narration: with the battery saver, narration goes to the built-in voice and dialogue stays on Turbo', () => {
    const ctx = { engine: 'vieneu' as const, prefs: PREFS, cat: CAT, book: NO_BOOK, genres: [], saver: true }
    expect(voiceFor(utt('Trời tối dần.'), ctx)).toBe('tinyvoca:1')
    expect(voiceFor(utt('“Đi thôi!”', { dialogue: true }), ctx)).toBe('thien-minh')
    expect(voiceFor(utt('Trời tối dần.'), { ...ctx, saver: false })).toBe('thien-minh')
  })
})
