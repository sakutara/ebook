// Pure WSOLA time stretch (no DOM, no AudioContext, deterministic).
// Changes the duration of a mono signal by `rate` without changing its pitch:
// output length is about input length / rate. rate 1 returns the same samples.

const FRAME_SECONDS = 0.03; // analysis/synthesis window, about 30 ms
const SEARCH_FRACTION = 0.5; // search radius as a fraction of the synthesis hop

export function timeStretch(input: Float32Array, rate: number, sampleRate: number): Float32Array {
  if (rate === 1) return Float32Array.from(input);
  const length = input.length;
  const outLength = Math.round(length / rate);
  if (length === 0 || outLength === 0) return new Float32Array(0);

  // Even frame size, hop = half a frame (Hann window overlap-add).
  const frame = Math.max(4, 2 * Math.round((FRAME_SECONDS * sampleRate) / 2));
  const hop = frame / 2;
  const overlap = frame - hop;
  const radius = Math.max(1, Math.round(hop * SEARCH_FRACTION));

  // Zero-padded copy so frames reaching past the end read silence.
  const x = new Float32Array(length + frame);
  x.set(input);

  const win = new Float64Array(frame);
  for (let i = 0; i < frame; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / frame);

  const frames = Math.ceil(outLength / hop);
  const total = (frames - 1) * hop + frame;
  const acc = new Float64Array(total);
  const norm = new Float64Array(total);

  let prev = 0; // input start of the previously placed frame
  for (let k = 0; k < frames; k++) {
    let chosen: number;
    if (k === 0) {
      chosen = 0;
    } else {
      // Natural continuation of the previous frame: the input that follows it by one hop.
      const target = prev + hop;
      const nominal = Math.round(k * hop * rate);
      const lo = Math.max(0, nominal - radius);
      const hi = Math.min(length, nominal + radius);
      let best = -Infinity;
      chosen = Math.min(Math.max(nominal, lo), hi);
      for (let c = lo; c <= hi; c++) {
        let dot = 0;
        let energy = 0;
        for (let i = 0; i < overlap; i++) {
          const a = x[c + i];
          dot += a * x[target + i];
          energy += a * a;
        }
        const score = energy > 1e-12 ? dot / Math.sqrt(energy) : 0;
        if (score > best) {
          best = score;
          chosen = c;
        }
      }
    }
    prev = chosen;
    const start = k * hop;
    for (let i = 0; i < frame; i++) {
      const w = win[i];
      acc[start + i] += x[chosen + i] * w;
      norm[start + i] += w;
    }
  }

  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const v = norm[i] > 1e-6 ? acc[i] / norm[i] : 0;
    out[i] = v > 1 ? 1 : v < -1 ? -1 : v;
  }
  return out;
}
