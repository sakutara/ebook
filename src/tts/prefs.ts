import type { AppDB } from '../db/db'

export type HqDialogueGroup = 'male_young' | 'female_young' | 'male_old' | 'female_old'
export const HQ_DIALOGUE_GROUPS: readonly HqDialogueGroup[] = ['male_young', 'female_young', 'male_old', 'female_old']

export interface AudioPrefs {
  voice: string
  /** '' = same as the narrator. Must belong to the narrator's engine. */
  dialogueVoice: string
  /** Global per-demographic dialogue voice overrides for VieNeu Turbo. */
  hqDialogueVoices?: Partial<Record<HqDialogueGroup, string>>
  rate: number
  pitch: number
  expressive: boolean
  /** High-quality (VieNeu) voice wanted on this device. Default on. */
  hq: boolean
  /** Battery saver: with Turbo on, the narration uses the built-in voice and only dialogue uses Turbo. */
  hqSaver: boolean
  /** Track id, or '' for none. */
  music: string
  jingle: string
  voiceVolume: number
  musicVolume: number
  jingleVolume: number
}

export const DEFAULT_AUDIO_PREFS: AudioPrefs = {
  voice: 'tinyvoca:1',
  dialogueVoice: '',
  rate: 1,
  pitch: 0,
  expressive: true,
  hq: true,
  hqSaver: false,
  music: '',
  jingle: 'builtin:chuong',
  voiceVolume: 1,
  musicVolume: 0.25,
  jingleVolume: 0.6,
}

const KEY = 'audio.prefs'

/** `tinyvoca:1` and `system:x` name their engine; a bare catalog id (`thien-minh`) is a Turbo voice. */
export const engineOf = (voice: string): string => {
  const i = voice.indexOf(':')
  return i < 0 ? 'vieneu' : voice.slice(0, i)
}

export function cleanAudioPrefs(raw: unknown): AudioPrefs {
  const p = (raw ?? {}) as Partial<AudioPrefs>
  const d = DEFAULT_AUDIO_PREFS
  const num = (v: unknown, lo: number, hi: number, dflt: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt
  const str = (v: unknown, dflt: string): string => (typeof v === 'string' ? v : dflt)
  const voice = /^(tinyvoca:[0-2]|system:.+)$/.test(str(p.voice, '')) ? (p.voice as string) : d.voice
  const dialogue = str(p.dialogueVoice, '')
  let hqDialogueVoices: Partial<Record<HqDialogueGroup, string>> | undefined
  if (p.hqDialogueVoices && typeof p.hqDialogueVoices === 'object') {
    const cleaned: Partial<Record<HqDialogueGroup, string>> = {}
    for (const g of HQ_DIALOGUE_GROUPS) {
      const v = (p.hqDialogueVoices as Record<string, unknown>)[g]
      if (typeof v === 'string' && v.trim() !== '') cleaned[g] = v
    }
    if (Object.keys(cleaned).length > 0) hqDialogueVoices = cleaned
  }
  return {
    voice,
    dialogueVoice: dialogue !== '' && engineOf(dialogue) === engineOf(voice) ? dialogue : '',
    ...(hqDialogueVoices ? { hqDialogueVoices } : {}),
    rate: num(p.rate, 0.7, 1.5, d.rate),
    pitch: num(p.pitch, -3, 3, d.pitch),
    expressive: typeof p.expressive === 'boolean' ? p.expressive : d.expressive,
    hq: typeof p.hq === 'boolean' ? p.hq : d.hq,
    hqSaver: typeof p.hqSaver === 'boolean' ? p.hqSaver : d.hqSaver,
    music: str(p.music, d.music),
    jingle: str(p.jingle, d.jingle),
    voiceVolume: num(p.voiceVolume, 0, 1, d.voiceVolume),
    musicVolume: num(p.musicVolume, 0, 1, d.musicVolume),
    jingleVolume: num(p.jingleVolume, 0, 1, d.jingleVolume),
  }
}

export async function loadAudioPrefs(db: AppDB): Promise<AudioPrefs> {
  return cleanAudioPrefs((await db.settings.get(KEY))?.value)
}

/** Device preference, like the reader's: no outbox op. */
export async function saveAudioPrefs(db: AppDB, p: AudioPrefs): Promise<void> {
  await db.settings.put({ key: KEY, value: cleanAudioPrefs(p), updatedAt: Date.now() })
}
