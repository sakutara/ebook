import { newId, now, type AppDB, type AudioTrack } from '../db/db'
import { loadAudioPrefs, saveAudioPrefs } from './prefs'

export const MAX_TRACK_BYTES: Record<AudioTrack['kind'], number> = {
  music: 25 * 1048576,
  jingle: 3 * 1048576,
}

export async function addTrack(db: AppDB, kind: AudioTrack['kind'], file: File): Promise<AudioTrack> {
  if (!file.type.startsWith('audio/')) throw new Error('Hãy chọn một tệp âm thanh')
  if (file.size > MAX_TRACK_BYTES[kind]) throw new Error(`Tệp lớn hơn ${MAX_TRACK_BYTES[kind] / 1048576} MB`)
  const track: AudioTrack = {
    id: newId(),
    kind,
    name: file.name.replace(/\.[^.]+$/, '') || 'Không tên',
    blob: file.slice(0, file.size, file.type),
    size: file.size,
    createdAt: now(),
  }
  await db.audioTracks.add(track)
  return track
}

/** Deletes the track and, when it was the chosen one, goes back to none. */
export async function deleteTrack(db: AppDB, id: string): Promise<void> {
  await db.audioTracks.delete(id)
  const p = await loadAudioPrefs(db)
  if (p.music === id || p.jingle === id) {
    await saveAudioPrefs(db, { ...p, music: p.music === id ? '' : p.music, jingle: p.jingle === id ? '' : p.jingle })
  }
}
