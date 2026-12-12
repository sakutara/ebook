import { describe, expect, it } from 'vitest';
import * as vieneu from '../../src/tts/engines/vendor/vieneu-tts-web/dist/index.js';

describe('vn1-1 vendored VieNeu-TTS port (pinned v0.5.0, c085c1d)', () => {
  it('vn1-1: the vendored module imports and exposes VieneuTTS', () => {
    expect(typeof vieneu.VieneuTTS).toBe('function');
  });

  it('vn1-1: exposes MODEL_FILES as a non-empty list', () => {
    expect(typeof vieneu.MODEL_FILES).toBe('object');
    expect(Object.keys(vieneu.MODEL_FILES).length).toBeGreaterThan(0);
  });

  it('vn1-1: exposes the preset voice list and the default voice', () => {
    expect(typeof vieneu.listVoices).toBe('function');
    expect(typeof vieneu.DEFAULT_VOICE).toBe('string');
  });

  it('vn1-1: exposes supportIssue as a function', () => {
    expect(typeof vieneu.supportIssue).toBe('function');
  });
});
