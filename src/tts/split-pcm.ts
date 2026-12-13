import type { Pcm } from './types'

/** Analysis frame: 10 ms. */
const FRAME_S = 0.01
/** A frame is quiet below this share of the loudest frame's RMS. */
const QUIET_SHARE = 0.06
/** Search this far (share of the shorter neighbour's expected length) around the expected cut. */
const WINDOW_SHARE = 0.6
/** ...but never less than this. */
const MIN_WINDOW_S = 0.35

const weightOf = (t: string): number => Math.max(1, t.replace(/\s+/gu, '').length)

/**
 * Splits one render of several sentences back into one clip per sentence (Turbo renders short
 * neighbours together to save the model's fixed cost per call).
 *
 * The expected cut is where the characters say it should be; the cut itself goes in the middle
 * of the longest quiet run near it, which is the pause the model left between the sentences.
 * Without any quiet run it cuts at the quietest frame. Every part gets at least one frame.
 */
export function splitAtPauses(pcm: Pcm, texts: string[]): Pcm[] {
  const n = texts.length
  if (n <= 1) return [pcm]
  const { samples, sampleRate } = pcm
  const frame = Math.max(1, Math.round(sampleRate * FRAME_S))
  const nf = Math.floor(samples.length / frame)
  if (nf < n) {
    // Too short to analyse: everything goes to the first part, the rest are empty.
    return texts.map((_, i) => ({ samples: i === 0 ? samples : new Float32Array(0), sampleRate }))
  }
  const rms = new Float32Array(nf)
  let peak = 0
  for (let f = 0; f < nf; f++) {
    let sum = 0
    for (let k = f * frame, end = k + frame; k < end; k++) sum += samples[k] * samples[k]
    rms[f] = Math.sqrt(sum / frame)
    if (rms[f] > peak) peak = rms[f]
  }
  const quiet = Math.max(peak * QUIET_SHARE, 1e-5)
  const weights = texts.map(weightOf)
  const total = weights.reduce((a, b) => a + b, 0)
  const minWin = Math.round(MIN_WINDOW_S / FRAME_S)

  const cuts: number[] = []
  let acc = 0
  let prev = 0
  for (let i = 0; i < n - 1; i++) {
    acc += weights[i]
    const expected = Math.round((nf * acc) / total)
    const win = Math.max(minWin, Math.round((nf * WINDOW_SHARE * Math.min(weights[i], weights[i + 1])) / total))
    const lo = Math.max(prev + 1, expected - win)
    const hi = Math.min(nf - (n - 1 - i), expected + win)
    let best = -1
    let bestScore = -Infinity
    if (lo <= hi) {
      // Longest quiet run, nearer runs preferred.
      for (let f = lo; f <= hi; ) {
        if (rms[f] >= quiet) {
          f++
          continue
        }
        let g = f
        while (g + 1 <= hi && rms[g + 1] < quiet) g++
        const mid = Math.round((f + g) / 2)
        const len = g - f + 1
        const score = len * (1 - (0.5 * Math.abs(mid - expected)) / (win + 1))
        if (score > bestScore) {
          bestScore = score
          best = mid
        }
        f = g + 1
      }
      if (best < 0) {
        // No quiet run: the quietest frame, the nearest one on a tie.
        let min = Infinity
        for (let f = lo; f <= hi; f++) {
          const better = rms[f] < min || (rms[f] === min && Math.abs(f - expected) < Math.abs(best - expected))
          if (better) {
            min = rms[f]
            best = f
          }
        }
      }
    }
    if (best < 0) best = Math.min(nf - (n - 1 - i), Math.max(prev + 1, expected))
    cuts.push(best)
    prev = best
  }

  const parts: Pcm[] = []
  let start = 0
  for (const c of cuts) {
    parts.push({ samples: samples.slice(start, c * frame), sampleRate })
    start = c * frame
  }
  parts.push({ samples: samples.slice(start), sampleRate })
  return parts
}
