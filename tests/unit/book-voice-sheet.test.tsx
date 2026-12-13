import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { AppDB } from '../../src/db/db'
import { loadBookVoices, setBookNarrator } from '../../src/tts/book-voices'
import { loadAudioPrefs, saveAudioPrefs, DEFAULT_AUDIO_PREFS } from '../../src/tts/prefs'
import type { VoiceCatalog } from '../../src/tts/voice-catalog'
import type { HqController, HqSnapshot } from '../../src/tts/hq-controller'
import { toast } from '../../src/ui/toast-store'

let snap: HqSnapshot = { kind: 'offer', metered: false }
const ctl = {
  subscribe: () => () => {},
  getSnapshot: () => snap,
  init: vi.fn(async () => {}),
  accept: vi.fn(),
  cancel: vi.fn(),
  later: vi.fn(),
  retry: vi.fn(async () => {}),
  remove: vi.fn(async () => {}),
  destroy: vi.fn(),
} satisfies HqController

vi.mock('../../src/tts/hq-instance', () => ({ getHqController: () => ctl, onMetered: () => false }))

import { BookVoiceSheet } from '../../src/ui/reader/BookVoiceSheet'

const cat: VoiceCatalog = {
  version: 1,
  updatedAt: '2026-12-12T00:00:00Z',
  model: 'vieneu-v3-turbo',
  source: 'builtin',
  voices: [
    { id: 'thien-minh', preset: 'Thiện Minh', gender: 'male', age: 'young', roles: ['narrator'] },
    { id: 'duc-tri', preset: 'Đức Trí', gender: 'male', age: 'old', roles: ['narrator'] },
    { id: 'hai-dang', preset: 'Hải Đăng', gender: 'male', age: 'young', roles: ['dialogue'] },
  ],
  narrators: { default: 'thien-minh', genres: { 'Kinh dị': 'duc-tri' } },
}

let db: AppDB
beforeEach(() => {
  db = new AppDB(`bvs-${crypto.randomUUID()}`)
  snap = { kind: 'offer', metered: false }
  toast.value = null
})
afterEach(() => {
  cleanup()
  db.close()
})

function mk(over: Partial<Parameters<typeof BookVoiceSheet>[0]> = {}) {
  const preview = { play: vi.fn(async () => {}), stop: vi.fn() }
  const onClose = vi.fn()
  const props = { db, slug: 'bk', genres: ['Kinh dị'], catalog: cat, engine: 'vieneu' as const, preview, onClose, ...over }
  return { ...render(<BookVoiceSheet {...props} />), preview, onClose }
}

describe('book voice sheet narrator part', () => {
  it('audiobook.narrator.genre: default option names the genre voice and the genre', () => {
    mk()
    const select = screen.getByRole('combobox', { name: /Người kể chuyện/ }) as HTMLSelectElement
    const opts = Array.from(select.options).map((o) => o.textContent)
    expect(opts[0]).toBe('Đức Trí — mặc định: Kinh dị')
    expect(opts).toContain('Thiện Minh · Nam trẻ')
    expect(opts).toContain('Đức Trí · Nam già')
    expect(opts.some((t) => t?.includes('Hải Đăng'))).toBe(false)
    expect(select.value).toBe('')
  })

  it('audiobook.narrator.genre: unmapped genre reads plain "— mặc định"', () => {
    mk({ genres: ['Không có'] })
    const select = screen.getByRole('combobox', { name: /Người kể chuyện/ }) as HTMLSelectElement
    expect(select.options[0]!.textContent).toBe('Thiện Minh — mặc định')
  })

  it('audiobook.narrator.choice: choosing a voice writes audio.book.<slug>.narrator', async () => {
    mk()
    const select = screen.getByRole('combobox', { name: /Người kể chuyện/ })
    fireEvent.change(select, { target: { value: 'thien-minh' } })
    await waitFor(async () => expect((await loadBookVoices(db, 'bk')).narrator).toBe('thien-minh'))
    await waitFor(() => expect((select as HTMLSelectElement).value).toBe('thien-minh'))
  })

  it('audiobook.narrator.choice: TinyVoca variant lists the 3 voices, writes prefs.voice, hides characters, shows note', async () => {
    mk({ engine: 'tinyvoca' })
    const select = screen.getByRole('combobox', { name: /Người kể chuyện/ }) as HTMLSelectElement
    expect(select.options).toHaveLength(3)
    expect(Array.from(select.options).map((o) => o.value).sort()).toEqual(['tinyvoca:0', 'tinyvoca:1', 'tinyvoca:2'])
    expect(screen.getByText('Đang dùng giọng dự phòng. Tải giọng chất lượng cao để chọn giọng nhân vật.')).toBeTruthy()
    expect(screen.queryByText('Nhân vật')).toBeNull()
    fireEvent.change(select, { target: { value: 'tinyvoca:2' } })
    await waitFor(async () => expect((await loadAudioPrefs(db)).voice).toBe('tinyvoca:2'))
    expect((await loadBookVoices(db, 'bk')).narrator).toBeUndefined()
  })

  it('audiobook.narrator.reset: Về mặc định clears the narrator and toasts', async () => {
    await setBookNarrator(db, 'bk', 'thien-minh')
    mk()
    const select = (await screen.findByRole('combobox', { name: /Người kể chuyện/ })) as HTMLSelectElement
    await waitFor(() => expect(select.value).toBe('thien-minh'))
    fireEvent.click(screen.getByRole('button', { name: 'Về mặc định' }))
    await waitFor(async () => expect((await loadBookVoices(db, 'bk')).narrator).toBeUndefined())
    await waitFor(() => expect(select.value).toBe(''))
    expect(toast.value?.text).toBe('Đã đặt lại giọng mặc định')
  })

  it('audiobook.preview.play: toggles Đang tạo… then Đang nghe thử, pauses the chapter, stops on second press', async () => {
    let resolve!: () => void
    const play = vi.fn(() => new Promise<void>((r) => (resolve = r)))
    const stop = vi.fn()
    const pauseChapter = vi.fn()
    mk({ preview: { play, stop }, pauseChapter })
    const btn = screen.getByRole('button', { name: /Nghe thử/ }) as HTMLButtonElement
    expect(btn.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(btn)
    expect(pauseChapter).toHaveBeenCalledTimes(1)
    expect(play).toHaveBeenCalledWith('duc-tri', expect.any(Function))
    const busy = screen.getByRole('button', { name: /Đang tạo…/ }) as HTMLButtonElement
    expect(busy.disabled).toBe(true)
    await act(async () => resolve())
    const on = screen.getByRole('button', { name: /Đang nghe thử/ })
    expect(on.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(on)
    expect(stop).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /Nghe thử/ }).getAttribute('aria-pressed')).toBe('false')
  })

  it('audiobook.preview.play: the end callback resets the toggle; an error shows role=alert', async () => {
    let end!: () => void
    const play = vi.fn(async (_v: string, onEnd: () => void) => {
      end = onEnd
    })
    const { rerender, ...rest } = mk({ preview: { play, stop: vi.fn() } })
    fireEvent.click(screen.getByRole('button', { name: /Nghe thử/ }))
    await screen.findByRole('button', { name: /Đang nghe thử/ })
    await act(async () => end())
    expect(screen.getByRole('button', { name: /Nghe thử/ }).getAttribute('aria-pressed')).toBe('false')
    void rerender
    void rest
    cleanup()
    mk({ preview: { play: vi.fn(async () => { throw new Error('x') }), stop: vi.fn() } })
    fireEvent.click(screen.getByRole('button', { name: /Nghe thử/ }))
    expect((await screen.findByRole('alert')).textContent).toBe('Không nghe thử được. Thử lại sau.')
  })

  it('audiobook.switch.tiny-choices: HQ switch is role=switch and writes prefs.hq', async () => {
    await saveAudioPrefs(db, { ...DEFAULT_AUDIO_PREFS, hq: true })
    mk()
    const sw = screen.getByRole('switch', { name: 'Dùng giọng chất lượng cao' })
    await waitFor(() => expect(sw.getAttribute('aria-checked')).toBe('true'))
    fireEvent.click(sw)
    await waitFor(async () => expect((await loadAudioPrefs(db)).hq).toBe(false))
    await waitFor(() => expect(sw.getAttribute('aria-checked')).toBe('false'))
  })

  it('audiobook.voicesheet.layout.narrow: dialog is a bottom sheet with focus order and Esc', () => {
    const { onClose } = mk()
    const host = screen.getByRole('dialog', { name: /Giọng đọc cho truyện này/ })
    expect(host.className).toMatch(/fixed inset-x-0 bottom-0/)
    expect(host.className).toMatch(/rounded-t-3xl/)
    const order = Array.from(host.querySelectorAll<HTMLElement>('button, select, [role=switch]')).map(
      (e) => e.getAttribute('aria-label') ?? e.textContent ?? '',
    )
    expect(order[0]).toBe('Đóng')
    expect(order[1]).toMatch(/Người kể chuyện/)
    expect(order[2]).toMatch(/Nghe thử/)
    expect(order[3]).toBe('Về mặc định')
    expect(order[order.length - 2]).toBe('Dùng giọng chất lượng cao')
    expect(order[order.length - 1]).toBe('Tiết kiệm pin')
    expect(document.activeElement).toBe(host.querySelector('button'))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })

  it('audiobook.voicesheet.layout.wide: right panel lg:w-96 floating card', () => {
    mk()
    const host = screen.getByRole('dialog', { name: /Giọng đọc cho truyện này/ })
    expect(host.className).toMatch(/lg:inset-x-auto/)
    expect(host.className).toMatch(/lg:right-4/)
    expect(host.className).toMatch(/lg:w-96/)
    expect(host.className).toMatch(/lg:rounded-3xl/)
  })

  it('audiobook.motion.m4: icons crossfade with opacity on --dur-instant, none under reduced motion', async () => {
    mk()
    const btn = screen.getByRole('button', { name: /Nghe thử/ })
    const icons = Array.from(btn.querySelectorAll('[data-icon]'))
    expect(icons.map((i) => i.getAttribute('data-icon'))).toEqual(['play', 'pause'])
    for (const i of icons) {
      expect(i.className).toMatch(/transition-opacity/)
      expect(i.className).toMatch(/duration-\(--dur-instant\)/)
      expect(i.className).toMatch(/ease-\(--ease-out\)/)
      expect(i.className).toMatch(/motion-reduce:transition-none/)
    }
    expect(icons[0]!.className).toMatch(/opacity-100/)
    expect(icons[1]!.className).toMatch(/opacity-0/)
    fireEvent.click(btn)
    await waitFor(() => expect(screen.getByRole('button', { name: /Đang nghe thử/ })).toBeTruthy())
    const now = Array.from(screen.getByRole('button', { name: /Đang nghe thử/ }).querySelectorAll('[data-icon]'))
    expect(now[0]!.className).toMatch(/opacity-0/)
    expect(now[1]!.className).toMatch(/opacity-100/)
  })
})

describe('book voice sheet character rows', () => {
  const richCat: VoiceCatalog = {
    ...cat,
    voices: [
      ...cat.voices,
      { id: 'minh-ngoc', preset: 'Minh Ngọc', gender: 'female', age: 'young', roles: ['dialogue'] },
      { id: 'ba-lam', preset: 'Bá Lâm', gender: 'male', age: 'old', roles: ['dialogue'] },
    ],
  }

  const glossary = {
    version: 1 as const,
    characters: [
      { name: 'Vân Nhi', gender: 'female' as const, age: 'young' as const },
      { name: 'Bá Tùng', gender: 'male' as const, age: 'old' as const },
    ],
  }

  it('audiobook.dialogue.change: renders sorted character rows with badges, optgroup, preview, and calls onChangeCharacterVoice', () => {
    const onChangeCharacterVoice = vi.fn()
    const { preview } = mk({
      catalog: richCat,
      glossary,
      characterVoices: { 'Bá Tùng': 'ba-lam', 'Vân Nhi': 'minh-ngoc' },
      onChangeCharacterVoice,
    })

    expect(screen.getByText('Nhân vật')).toBeTruthy()
    const selects = screen.getAllByRole('combobox').filter((el) => el.getAttribute('aria-label')?.startsWith('Giọng cho '))
    expect(selects.map((s) => s.getAttribute('aria-label'))).toEqual(['Giọng cho Bá Tùng', 'Giọng cho Vân Nhi'])
    expect(screen.getByText('Nam già')).toBeTruthy()
    expect(screen.getByText('Nữ trẻ')).toBeTruthy()

    const baTungSelect = selects[0] as HTMLSelectElement
    expect(baTungSelect.value).toBe('ba-lam')
    expect(baTungSelect.querySelector('optgroup[label="Giọng khác"]')).toBeTruthy()

    fireEvent.change(baTungSelect, { target: { value: 'hai-dang' } })
    expect(onChangeCharacterVoice).toHaveBeenCalledWith('Bá Tùng', 'hai-dang')

    const previewBtns = screen.getAllByRole('button', { name: 'Nghe' })
    fireEvent.click(previewBtns[0]!)
    expect(preview.play).toHaveBeenCalledWith('ba-lam', expect.any(Function))
  })

  it('audiobook.dialogue.tiny-hidden: hides character rows on TinyVoca and shows no-glossary note on Turbo when empty', () => {
    mk({ engine: 'tinyvoca', catalog: richCat, glossary, characterVoices: { 'Bá Tùng': 'ba-lam' } })
    expect(screen.queryByText('Nhân vật')).toBeNull()
    expect(screen.getByText(/Tải giọng chất lượng cao để chọn giọng nhân vật\./)).toBeTruthy()

    cleanup()
    mk({ engine: 'vieneu', catalog: richCat, glossary: null })
    expect(screen.queryByText('Nhân vật')).toBeNull()
    expect(screen.getByText('Truyện chưa có danh sách nhân vật — lời thoại đọc bằng giọng kể chuyện.')).toBeTruthy()
  })

  it('audiobook.dialogue.layout.narrow: uses mobile bottom-sheet classes and full-width controls', () => {
    mk({ catalog: richCat, glossary, characterVoices: { 'Bá Tùng': 'ba-lam', 'Vân Nhi': 'minh-ngoc' } })
    const dialog = screen.getByRole('dialog', { name: 'Giọng đọc cho truyện này' })
    expect(dialog.className).toContain('inset-x-0')
    expect(dialog.className).toContain('bottom-0')
    const select = screen.getByRole('combobox', { name: 'Giọng cho Bá Tùng' })
    expect(select.className).toContain('min-w-0')
  })

  it('audiobook.dialogue.layout.wide: uses desktop floating card classes', () => {
    mk({ catalog: richCat, glossary, characterVoices: { 'Bá Tùng': 'ba-lam', 'Vân Nhi': 'minh-ngoc' } })
    const dialog = screen.getByRole('dialog', { name: 'Giọng đọc cho truyện này' })
    expect(dialog.className).toContain('lg:w-96')
    expect(dialog.className).toContain('lg:rounded-3xl')
  })
})
