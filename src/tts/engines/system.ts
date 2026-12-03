import type { LiveEngine, SpeakParams, Voice } from '../types'

const synth = (): SpeechSynthesis | undefined => (typeof speechSynthesis === 'undefined' ? undefined : speechSynthesis)

/** Vietnamese voices installed on the device. Network voices are left out: text stays local. */
function nativeVoices(): SpeechSynthesisVoice[] {
  return (synth()?.getVoices() ?? []).filter((v) => /^vi\b/i.test(v.lang.replace('_', '-')) && v.localService)
}

/** Voices load lazily in most browsers: wait briefly for the first list. */
export async function systemVoices(): Promise<Voice[]> {
  const s = synth()
  if (s && s.getVoices().length === 0) {
    await new Promise<void>((resolve) => {
      const done = (): void => {
        s.removeEventListener?.('voiceschanged', done)
        resolve()
      }
      s.addEventListener?.('voiceschanged', done)
      setTimeout(done, 800)
    })
  }
  return nativeVoices().map((v) => ({
    id: `system:${v.voiceURI}`,
    name: v.name,
    description: 'Giọng có sẵn trên máy',
    engine: 'system' as const,
  }))
}

export function createSystemEngine(): LiveEngine {
  let cancelCurrent: (() => void) | null = null
  return {
    kind: 'live',
    speak(text: string, p: SpeakParams): Promise<void> {
      const s = synth()
      const native = nativeVoices()
      const voice = native.find((v) => `system:${v.voiceURI}` === p.voice) ?? native[0]
      if (!s || !voice) return Promise.reject(new Error('Máy không có giọng tiếng Việt'))
      return new Promise((resolve, reject) => {
        const u = new SpeechSynthesisUtterance(text)
        u.lang = 'vi-VN'
        u.voice = voice
        u.rate = p.rate
        u.pitch = Math.min(2, Math.max(0, 2 ** (p.pitch / 12)))
        u.volume = p.volume ?? 1
        cancelCurrent = resolve
        u.onend = () => resolve()
        u.onerror = (e) =>
          e.error === 'canceled' || e.error === 'interrupted' ? resolve() : reject(new Error(`Giọng máy lỗi: ${e.error}`))
        s.speak(u)
      })
    },
    flush() {
      synth()?.cancel()
      cancelCurrent?.()
      cancelCurrent = null
    },
  }
}
