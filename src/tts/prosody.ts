import type { AudioPrefs } from './prefs'
import type { SpeakParams, Utterance } from './types'
import { deviceVoiceFor } from './book-voices'

const PAUSE_S: Record<Utterance['pause'], number> = { clause: 0.08, sentence: 0.28, paragraph: 0.6, scene: 1.4 }

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

/**
 * How to say one utterance: the voice from the resolver (`voiceFor`; defaults to the reader's settings
 * choice), and the reader's rate, pitch and gap, shaded by what kind of line it is.
 */
export function prosodyFor(
  u: Utterance,
  prefs: AudioPrefs,
  voice: string = deviceVoiceFor(u, prefs),
): SpeakParams & { gapSeconds: number } {
  let rate = prefs.rate
  let pitch = prefs.pitch
  let pause = 1
  let gap = PAUSE_S[u.pause]
  const tail = u.text.replace(/["”»」』’')\]\s]+$/u, '')
  if (prefs.expressive) {
    if (u.heading) {
      rate *= 0.92
      pause = 1.3
      gap = 1
    } else {
      if (u.dialogue) {
        rate *= 1.03
        pitch += 0.4
      }
      if (/[!！]$/.test(tail)) {
        rate *= 1.04
        pitch += 0.6
      } else if (/[?？]$/.test(tail)) pitch += 0.5
      else if (/(?:…|\.{2,})$/.test(tail)) {
        rate *= 0.93
        pitch -= 0.4
        pause = 1.3
        gap += 0.25
      }
    }
  }
  return {
    voice,
    rate: clamp(rate, 0.7, 1.5),
    pitch: clamp(pitch, -4, 4),
    pause: clamp(pause, 0.5, 2),
    gapSeconds: gap / clamp(prefs.rate, 0.7, 1.5),
  }
}
