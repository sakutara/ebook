/**
 * Built-in music and chapter sounds, computed on the device: nothing to download, no rights to
 * clear. Pure functions of the sample rate; `seed` noise keeps them deterministic.
 */
export interface BuiltinSound {
  id: string
  kind: 'music' | 'jingle'
  name: string
  render(sampleRate: number): Float32Array
}

function noise(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 2147483648 - 1
  }
}

/** Plucked string (Karplus–Strong), close to a đàn tranh. Adds into `out`. */
function pluck(out: Float32Array, rate: number, at: number, hz: number, seconds: number, gain: number, seed: number): void {
  const period = Math.max(2, Math.round(rate / hz))
  const line = new Float32Array(period)
  const rnd = noise(seed)
  for (let i = 0; i < period; i++) line[i] = rnd()
  const start = Math.round(at * rate)
  const n = Math.min(out.length - start, Math.round(seconds * rate))
  for (let i = 0; i < n; i++) {
    const j = i % period
    const v = line[j]
    line[j] = (v + line[(j + 1) % period]) * 0.498
    const release = Math.min(1, (n - i) / (0.05 * rate))
    out[start + i] += v * gain * release
  }
}

/** Struck bell: inharmonic partials with their own decay. Adds into `out`. */
function bell(out: Float32Array, rate: number, at: number, hz: number, seconds: number, gain: number): void {
  const partials = [
    [1, 1, 1],
    [2.01, 0.5, 0.7],
    [2.76, 0.35, 0.5],
    [4.07, 0.2, 0.3],
  ]
  const start = Math.round(at * rate)
  const n = Math.min(out.length - start, Math.round(seconds * rate))
  for (let i = 0; i < n; i++) {
    const t = i / rate
    const attack = Math.min(1, t / 0.004)
    const release = Math.min(1, (n - i) / (0.1 * rate))
    let v = 0
    for (const [ratio, amp, life] of partials) {
      v += amp * Math.sin(2 * Math.PI * hz * ratio * t) * Math.exp((-4 * t) / (seconds * life))
    }
    out[start + i] += v * gain * attack * release * 0.5
  }
}

function normalise(x: Float32Array, peak: number): Float32Array {
  let m = 0
  for (const v of x) m = Math.max(m, Math.abs(v))
  if (m > 0) for (let i = 0; i < x.length; i++) x[i] *= peak / m
  return x
}

/** Makes a loop seamless: the last `fade` seconds are folded into the first ones. */
function loopable(x: Float32Array, rate: number, fade: number): Float32Array {
  const f = Math.round(fade * rate)
  const n = x.length - f
  const out = x.slice(0, n)
  for (let i = 0; i < f; i++) {
    const a = i / f
    out[i] = x[i] * Math.sqrt(a) + x[n + i] * Math.sqrt(1 - a)
  }
  return out
}

function rain(rate: number): Float32Array {
  const out = new Float32Array(Math.round(22 * rate))
  const rnd = noise(7)
  let low = 0
  let prev = 0
  for (let i = 0; i < out.length; i++) {
    const w = rnd()
    low += (w - low) * 0.22
    const high = low - prev * 0.6
    prev = low
    const swell = 0.8 + 0.2 * Math.sin((2 * Math.PI * i) / rate / 9)
    out[i] = high * swell
  }
  const drops = noise(21)
  for (let k = 0; k < 160; k++) {
    const start = Math.floor(((drops() + 1) / 2) * (out.length - rate * 0.05))
    const hz = 900 + 1200 * Math.abs(drops())
    const g = 0.08 + 0.1 * Math.abs(drops())
    for (let i = 0; i < rate * 0.04; i++) out[start + i] += g * Math.sin((2 * Math.PI * hz * i) / rate) * Math.exp(-i / (rate * 0.008))
  }
  return normalise(loopable(out, rate, 2), 0.7)
}

/** Slow drifting chords. */
function pad(rate: number): Float32Array {
  const chords = [
    [110, 164.81, 220, 261.63],
    [98, 146.83, 196, 246.94],
    [87.31, 130.81, 174.61, 220],
    [98, 146.83, 196, 293.66],
  ]
  const each = 8
  const fade = 3
  const out = new Float32Array(Math.round((chords.length * each + fade) * rate))
  chords.forEach((chord, c) => {
    const start = Math.round(c * each * rate)
    const n = Math.round((each + fade) * rate)
    for (let i = 0; i < n; i++) {
      const t = i / rate
      const env = Math.min(1, t / fade, (each + fade - t) / fade)
      let v = 0
      chord.forEach((hz, k) => {
        v += Math.sin(2 * Math.PI * hz * t + 0.6 * Math.sin(2 * Math.PI * 0.13 * (k + 1) * t)) / (k + 1.5)
        v += 0.4 * (Math.sin(2 * Math.PI * hz * 1.003 * t) / (k + 2))
      })
      out[start + i] += v * env
    }
  })
  return normalise(loopable(out, rate, fade), 0.7)
}

/** Sparse pentatonic plucks over silence. */
function zither(rate: number): Float32Array {
  const scale = [196, 220, 261.63, 293.66, 329.63, 392, 440, 523.25]
  const out = new Float32Array(Math.round(34 * rate))
  const rnd = noise(99)
  let at = 0.2
  let step = 3
  let k = 0
  while (at < 29) {
    step = Math.min(scale.length - 1, Math.max(0, step + Math.round(rnd() * 2.4)))
    pluck(out, rate, at, scale[step], 4, 0.5, 100 + k++)
    if (rnd() > 0.4) pluck(out, rate, at + 0.06, scale[step] / 2, 4, 0.25, 300 + k)
    at += [0.75, 1.5, 2.25][Math.floor(Math.abs(rnd()) * 2.99)]
  }
  return normalise(loopable(out, rate, 2), 0.6)
}

export const BUILTIN_SOUNDS: BuiltinSound[] = [
  { id: 'builtin:mua', kind: 'music', name: 'Mưa rơi', render: rain },
  { id: 'builtin:dem', kind: 'music', name: 'Đêm tĩnh', render: pad },
  { id: 'builtin:tranh', kind: 'music', name: 'Đàn tranh', render: zither },
  {
    id: 'builtin:chuong',
    kind: 'jingle',
    name: 'Chuông chùa',
    render(rate) {
      const out = new Float32Array(Math.round(4.5 * rate))
      bell(out, rate, 0, 196, 4.4, 1)
      bell(out, rate, 1.6, 246.94, 2.9, 0.5)
      return normalise(out, 0.8)
    },
  },
  {
    id: 'builtin:luot',
    kind: 'jingle',
    name: 'Lướt dây tranh',
    render(rate) {
      const out = new Float32Array(Math.round(4 * rate))
      ;[196, 220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33].forEach((hz, i) =>
        pluck(out, rate, i * 0.09, hz, 2.8, 0.6, 40 + i),
      )
      pluck(out, rate, 1.3, 392, 2.6, 0.8, 70)
      return normalise(out, 0.8)
    },
  },
  {
    id: 'builtin:go',
    kind: 'jingle',
    name: 'Mõ và chuông nhỏ',
    render(rate) {
      const out = new Float32Array(Math.round(3 * rate))
      for (const at of [0, 0.35, 0.6]) {
        const s = Math.round(at * rate)
        for (let i = 0; i < rate * 0.12; i++) out[s + i] += 0.9 * Math.sin((2 * Math.PI * 620 * i) / rate) * Math.exp(-i / (rate * 0.018))
      }
      bell(out, rate, 0.9, 880, 2, 0.5)
      return normalise(out, 0.8)
    },
  },
]
