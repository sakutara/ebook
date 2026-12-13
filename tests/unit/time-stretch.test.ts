import { describe, expect, it } from 'vitest';
import { timeStretch } from '../../src/tts/time-stretch';

// Scenario audiobook.hq.speed (unit part): the audio length follows the speed
// without changing the pitch. Length and identity are checked here; pitch
// preservation is checked by the zero-crossing rate of a steady tone.

function sine(freq: number, sampleRate: number, seconds: number): Float32Array {
  const n = Math.round(sampleRate * seconds);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = 0.5 * Math.sin((2 * Math.PI * freq * i) / sampleRate);
  return out;
}

function crossingsPerSecond(x: Float32Array, sampleRate: number): number {
  let c = 0;
  for (let i = 1; i < x.length; i++) {
    if ((x[i - 1] < 0 && x[i] >= 0) || (x[i - 1] >= 0 && x[i] < 0)) c++;
  }
  return c / (x.length / sampleRate);
}

describe('audiobook.hq.speed: time stretch (WSOLA)', () => {
  it.each([48000, 22050])(
    'audiobook.hq.speed: output length is about input length / rate at %i Hz',
    (sr) => {
      const input = sine(220, sr, 2);
      for (const rate of [0.7, 0.85, 1, 1.15, 1.3, 1.5]) {
        const out = timeStretch(input, rate, sr);
        const expected = input.length / rate;
        expect(Math.abs(out.length - expected) / expected).toBeLessThan(0.02);
      }
    },
  );

  it.each([48000, 22050])(
    'audiobook.hq.speed: rate 1 returns the same samples at %i Hz',
    (sr) => {
      const input = sine(440, sr, 1);
      const out = timeStretch(input, 1, sr);
      expect(out.length).toBe(input.length);
      expect(Array.from(out)).toEqual(Array.from(input));
    },
  );

  it('audiobook.hq.speed: output never contains NaN or Infinity', () => {
    const input = sine(300, 22050, 1.5);
    for (const rate of [0.7, 1.0, 1.3, 1.5]) {
      const out = timeStretch(input, rate, 22050);
      for (const v of out) expect(Number.isFinite(v)).toBe(true);
    }
  });

  it('audiobook.hq.speed: pitch is kept (zero-crossing rate unchanged) at 1.3x', () => {
    const sr = 48000;
    const input = sine(200, sr, 2);
    const out = timeStretch(input, 1.3, sr);
    const before = crossingsPerSecond(input, sr);
    const after = crossingsPerSecond(out, sr);
    expect(Math.abs(after - before) / before).toBeLessThan(0.05);
  });

  it('audiobook.hq.speed: is deterministic for the same input', () => {
    const input = sine(250, 48000, 1);
    const a = timeStretch(input, 1.3, 48000);
    const b = timeStretch(input, 1.3, 48000);
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it('audiobook.hq.speed: empty input gives empty output', () => {
    expect(timeStretch(new Float32Array(0), 1.2, 48000).length).toBe(0);
  });

  it('audiobook.hq.speed: preserves amplitude without clipping or edge spikes on non-zero-start audio', () => {
    const sr = 48000;
    const n = sr;
    const input = new Float32Array(n);
    for (let i = 0; i < n; i++) input[i] = 0.2 * Math.sin((2 * Math.PI * 220 * i) / sr + 0.5);
    for (const rate of [0.7, 0.85, 1.2, 1.5]) {
      const out = timeStretch(input, rate, sr);
      let maxAbs = 0;
      for (let i = 0; i < out.length; i++) maxAbs = Math.max(maxAbs, Math.abs(out[i]));
      expect(maxAbs).toBeLessThanOrEqual(0.25);
    }
  });
});
