import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { AppDB } from '../../src/db/db'
import type { HqController, HqSnapshot } from '../../src/tts/hq-controller'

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

import { AudioPanel } from '../../src/ui/audio/AudioPanel'
import { AudioSheet } from '../../src/ui/reader/AudioSheet'

let db: AppDB
beforeEach(() => {
  db = new AppDB(`audiohq-${crypto.randomUUID()}`)
  snap = { kind: 'offer', metered: false }
})
afterEach(() => {
  cleanup()
  db.close()
})

describe('audio panel high-quality section', () => {
  it('audiobook.hq.offer: Settings panel shows the section with the card', () => {
    render(<AudioPanel db={db} />)
    expect(screen.getByRole('heading', { name: /Giọng chất lượng cao/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Tải/ })).toBeTruthy()
    expect(screen.getByText(/272 MB/)).toBeTruthy()
    expect(screen.getByText(/Wi-Fi/)).toBeTruthy()
    expect(ctl.init).toHaveBeenCalled()
  })

  it('audiobook.manage.layout.narrow: the reader sheet shows the same section', () => {
    render(<AudioSheet db={db} onPreview={() => {}} onClose={() => {}} />)
    const h = screen.getByRole('heading', { name: /Giọng chất lượng cao/ })
    const host = screen.getByRole('dialog', { name: 'Nghe truyện' })
    expect(host.contains(h)).toBe(true)
    expect(host.className).toMatch(/fixed inset-x-0 bottom-0/)
    expect(host.className).toMatch(/rounded-t-3xl/)
    expect(host.className).toMatch(/max-h-\[80dvh\]/)
    const scroller = h.closest('.overflow-y-auto')
    expect(scroller).toBeTruthy()
    expect(host.contains(scroller)).toBe(true)
    expect(screen.getByText(/272 MB/)).toBeTruthy()
  })

  it('audiobook.manage.layout.wide: floating card host has lg variants', () => {
    render(<AudioSheet db={db} onPreview={() => {}} onClose={() => {}} />)
    const host = screen.getByRole('dialog', { name: 'Nghe truyện' })
    expect(host.className).toMatch(/lg:right-4/)
    expect(host.className).toMatch(/lg:w-96/)
    expect(host.className).toMatch(/lg:rounded-3xl/)
    expect(host.className).not.toMatch(/overflow-x/)
    expect(host.contains(screen.getByRole('heading', { name: /Giọng chất lượng cao/ }))).toBe(true)
  })

  it('audiobook.manage.layout.wide: section is hidden when the rollout says so', () => {
    snap = { kind: 'hidden', metered: false }
    render(<AudioPanel db={db} />)
    expect(screen.queryByRole('heading', { name: /Giọng chất lượng cao/ })).toBeNull()
    expect(screen.getByRole('heading', { name: /Giọng đọc/ })).toBeTruthy()
  })

  it('audiobook.manage.engine-ui: with the high-quality voice in use the older voice controls are hidden', () => {
    snap = { kind: 'ready', metered: false }
    render(<AudioPanel db={db} />)
    expect(screen.getByRole('heading', { name: /Giọng chất lượng cao/ })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Giọng đọc' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Tải giọng đọc' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Xoá bộ giọng' })).toBeNull()
    expect(screen.queryByRole('slider', { name: 'Cao độ' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Giọng lời thoại' })).toBeNull()
    expect(screen.getByRole('slider', { name: 'Tốc độ' })).toBeTruthy()
  })

  it('audiobook.manage.engine-ui: while the high-quality voice is not ready the older voice controls stay', () => {
    for (const kind of ['offer', 'loading', 'checking', 'weak-after-probe'] as const) {
      snap = (kind === 'loading' ? { kind, metered: false, done: 1, total: 2 } : { kind, metered: false }) as HqSnapshot
      render(<AudioPanel db={db} />)
      expect(screen.getByRole('heading', { name: 'Giọng đọc' })).toBeTruthy()
      expect(screen.getByRole('slider', { name: 'Cao độ' })).toBeTruthy()
      expect(screen.getByRole('combobox', { name: 'Giọng lời thoại' })).toBeTruthy()
      cleanup()
    }
  })

  it('audiobook.settings.dialogue-groups: renders 4 group selectors with auto default, optgroup, and preview buttons when hqInUse', async () => {
    snap = { kind: 'ready', metered: false }
    render(<AudioPanel db={db} />)
    expect(screen.getByRole('heading', { name: 'Giọng lời thoại' })).toBeTruthy()

    for (const label of ['Nam trẻ', 'Nữ trẻ', 'Nam già', 'Nữ già']) {
      const sel = screen.getByRole('combobox', { name: label }) as HTMLSelectElement
      expect(sel).toBeTruthy()
      expect(sel.options[0].value).toBe('')
      expect(sel.options[0].text).toContain('Tự động')
      expect(sel.querySelector('optgroup[label="Giọng khác"]')).not.toBeNull()
    }

    const previews = screen.getAllByRole('button', { name: 'Nghe' })
    expect(previews).toHaveLength(4)
    for (const btn of previews) {
      expect((btn as HTMLButtonElement).disabled).toBe(true)
    }

    const maleYoung = screen.getByRole('combobox', { name: 'Nam trẻ' }) as HTMLSelectElement
    const firstVoice = Array.from(maleYoung.options).find((o) => o.value !== '')?.value ?? ''
    expect(firstVoice).not.toBe('')
    fireEvent.change(maleYoung, { target: { value: firstVoice } })
    await waitFor(() => expect((previews[0] as HTMLButtonElement).disabled).toBe(false))
  })

  it('audiobook.settings.reader-book-voices-shortcut: AudioSheet renders shortcut button that closes sheet and opens book voices', () => {
    snap = { kind: 'ready', metered: false }
    const onClose = vi.fn()
    const onOpenBookVoices = vi.fn()
    render(<AudioSheet open onClose={onClose} db={db} onOpenBookVoices={onOpenBookVoices} />)
    const btn = screen.getByRole('button', { name: /Giọng đọc cho truyện này/ })
    fireEvent.click(btn)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onOpenBookVoices).toHaveBeenCalledTimes(1)
  })

  it('audiobook.settings.layout.narrow: AudioSheet dialogue groups and shortcut fit inside scrollable container without horizontal overflow', () => {
    snap = { kind: 'ready', metered: false }
    render(<AudioSheet open onClose={() => {}} db={db} onOpenBookVoices={() => {}} />)
    const host = screen.getByRole('dialog', { name: 'Nghe truyện' })
    expect(host.className).not.toMatch(/overflow-x/)
    expect(screen.getByRole('heading', { name: 'Giọng lời thoại' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Giọng đọc cho truyện này/ })).toBeTruthy()
  })

  it('audiobook.settings.layout.wide: AudioSheet desktop card aligns cleanly with lg:w-96', () => {
    snap = { kind: 'ready', metered: false }
    render(<AudioSheet open onClose={() => {}} db={db} onOpenBookVoices={() => {}} />)
    const host = screen.getByRole('dialog', { name: 'Nghe truyện' })
    expect(host.className).toMatch(/lg:w-96/)
    expect(host.className).not.toMatch(/overflow-x/)
  })
})
