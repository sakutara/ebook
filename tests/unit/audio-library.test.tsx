import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { exportData } from '../../src/data/backup'
import { AppDB } from '../../src/db/db'
import { loadAudioPrefs, saveAudioPrefs, DEFAULT_AUDIO_PREFS } from '../../src/tts/prefs'
import { BUILTIN_SOUNDS } from '../../src/tts/sounds'
import { addTrack, deleteTrack } from '../../src/tts/track-repo'
import { AudioPanel } from '../../src/ui/audio/AudioPanel'

let db: AppDB
beforeEach(() => {
  db = new AppDB(`audio-${crypto.randomUUID()}`)
})
afterEach(() => {
  cleanup()
  db.close()
})

const mp3 = (name = 'Nhạc của tôi.mp3', type = 'audio/mpeg', n = 10) => new File([new Uint8Array(n)], name, { type })

describe('audio library', () => {
  it('audiobook.library.offline: tracks live on the device, without the outbox, and stay out of backups', async () => {
    const t = await addTrack(db, 'music', mp3())
    expect(t.name).toBe('Nhạc của tôi')
    expect(await db.outbox.count()).toBe(0)
    const backup = exportData(db)
    const text = await new Promise<string>((res) => {
      const r = new FileReader()
      r.onload = () => res(r.result as string)
      void backup.then((b) => r.readAsText(b))
    })
    expect(Object.keys(JSON.parse(text).tables)).not.toContain('audioTracks')
  })

  it('audiobook.library.refuse: not audio, or too big', async () => {
    await expect(addTrack(db, 'music', mp3('a.txt', 'text/plain'))).rejects.toThrow('tệp âm thanh')
    await expect(addTrack(db, 'jingle', mp3('a.mp3', 'audio/mpeg', 3 * 1048576 + 1))).rejects.toThrow('3 MB')
  })

  it('audiobook.library.delete: deleting the chosen track falls back to none', async () => {
    const t = await addTrack(db, 'jingle', mp3())
    await saveAudioPrefs(db, { ...DEFAULT_AUDIO_PREFS, jingle: t.id })
    await deleteTrack(db, t.id)
    expect((await loadAudioPrefs(db)).jingle).toBe('')
  })

  it('audiobook.library.builtin: built-in sounds are audible, bounded and loop without a jump', () => {
    for (const s of BUILTIN_SOUNDS) {
      const x = s.render(8000)
      let peak = 0
      for (const v of x) {
        expect(Number.isFinite(v)).toBe(true)
        peak = Math.max(peak, Math.abs(v))
      }
      expect(peak).toBeGreaterThan(0.3)
      expect(peak).toBeLessThanOrEqual(1)
      if (s.kind === 'jingle') expect(x.length / 8000).toBeLessThan(15)
    }
    const pad = BUILTIN_SOUNDS.find((s) => s.id === 'builtin:dem')!.render(8000)
    expect(Math.abs(pad[0] - pad[pad.length - 1])).toBeLessThan(0.1)
  })

  it('audiobook.manage.panel: picks voice and music, adds a file, asks before downloading', async () => {
    render(<AudioPanel db={db} />)
    expect(await screen.findByRole('button', { name: 'Tải giọng đọc' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Nghe thử giọng Quỳnh Anh' })).toBeDisabled()
    // Nothing is downloaded until the reader agrees to the size.
    fireEvent.click(screen.getByRole('button', { name: 'Tải giọng đọc' }))
    expect(screen.getByText(/Tải \d+ MB về máy\?/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Đồng ý tải' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Để sau' }))
    expect(screen.getByRole('button', { name: 'Tải giọng đọc' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /Trúc Ly/ }))
    fireEvent.click(screen.getByRole('radio', { name: /Mưa rơi/ }))
    await waitFor(async () => expect(await loadAudioPrefs(db)).toMatchObject({ voice: 'tinyvoca:2', music: 'builtin:mua' }))
    const input = screen.getByLabelText(/Thêm nhạc chuyển chương/)
    Object.defineProperty(input, 'files', { value: [mp3()] })
    fireEvent.change(input)
    expect(await screen.findByRole('button', { name: 'Xoá Nhạc của tôi' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('radio', { name: /Nhạc của tôi/ })).toBeChecked())
  })
})
