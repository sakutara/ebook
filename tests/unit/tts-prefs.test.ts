import { describe, it, expect, expectTypeOf } from 'vitest'
import { cleanAudioPrefs, DEFAULT_AUDIO_PREFS, type AudioPrefs } from '../../src/tts/prefs'
import type { EngineName, Voice } from '../../src/tts/types'
import type { EngineInputs, Gate, PackState, VieneuFileName } from '../../src/tts/hq-types'

describe('audiobook.switch.tiny-choices (prefs part)', () => {
  it('audiobook.switch.tiny-choices: EngineName is vieneu, tinyvoca or system, and Voice.engine uses it', () => {
    expectTypeOf<EngineName>().toEqualTypeOf<'vieneu' | 'tinyvoca' | 'system'>()
    expectTypeOf<Voice['engine']>().toEqualTypeOf<EngineName>()
  })

  it('audiobook.switch.tiny-choices: default prefs have hq on', () => {
    expect(DEFAULT_AUDIO_PREFS.hq).toBe(true)
    expectTypeOf<AudioPrefs['hq']>().toEqualTypeOf<boolean>()
  })

  it('audiobook.switch.tiny-choices: old stored prefs without hq load with hq true', () => {
    const old = { voice: 'tinyvoca:2', dialogueVoice: '', rate: 1.2, pitch: 0, expressive: true, music: '', jingle: 'builtin:chuong', voiceVolume: 1, musicVolume: 0.25, jingleVolume: 0.6 }
    expect(cleanAudioPrefs(old).hq).toBe(true)
    expect(cleanAudioPrefs(old)).toMatchObject({ voice: 'tinyvoca:2', rate: 1.2 })
    expect(cleanAudioPrefs(undefined).hq).toBe(true)
  })

  it('audiobook.switch.tiny-choices: a stored hq flag is kept, and a non-boolean falls back to true', () => {
    expect(cleanAudioPrefs({ hq: false }).hq).toBe(false)
    expect(cleanAudioPrefs({ hq: true }).hq).toBe(true)
    expect(cleanAudioPrefs({ hq: 'no' }).hq).toBe(true)
    expect(cleanAudioPrefs({ hq: 0 }).hq).toBe(true)
  })

  it('audiobook.switch.tiny-choices: the voice pref still accepts only tinyvoca:0-2 and system:<id>', () => {
    expect(cleanAudioPrefs({ voice: 'tinyvoca:0' }).voice).toBe('tinyvoca:0')
    expect(cleanAudioPrefs({ voice: 'tinyvoca:2' }).voice).toBe('tinyvoca:2')
    expect(cleanAudioPrefs({ voice: 'system:vi-VN-a' }).voice).toBe('system:vi-VN-a')
    expect(cleanAudioPrefs({ voice: 'tinyvoca:3' }).voice).toBe(DEFAULT_AUDIO_PREFS.voice)
    expect(cleanAudioPrefs({ voice: 'tinyvoca:' }).voice).toBe(DEFAULT_AUDIO_PREFS.voice)
    expect(cleanAudioPrefs({ voice: 'system:' }).voice).toBe(DEFAULT_AUDIO_PREFS.voice)
    expect(cleanAudioPrefs({ voice: 'vieneu:turbo-1' }).voice).toBe(DEFAULT_AUDIO_PREFS.voice)
  })

  it('audiobook.switch.tiny-choices: hq-types exports the pack, gate and engine input contracts', () => {
    expectTypeOf<VieneuFileName>().toEqualTypeOf<'dictionary' | 'heads' | 'backbone' | 'prefill' | 'acoustic' | 'codecMeta' | 'codec' | 'codecData'>()
    expectTypeOf<PackState>().toEqualTypeOf<
      | { s: 'absent' }
      | { s: 'ready' }
      | { s: 'downloading'; done: number; total: number }
      | { s: 'paused'; done: number; total: number; why: 'offline' | 'cancelled' | 'error' | 'no-space' }
    >()
    expectTypeOf<Gate>().toEqualTypeOf<{ ok: true } | { ok: false; why: 'unsupported' | 'memory' | 'slow' }>()
    expectTypeOf<EngineInputs['fallback']>().toEqualTypeOf<'tinyvoca' | 'system'>()
    expectTypeOf<EngineInputs['hq']>().toEqualTypeOf<boolean>()
  })
})

describe('audiobook.switch.tiny-choices: engineOf', () => {
  it('audiobook.switch.tiny-choices: a bare catalog id is a Turbo voice, prefixed ids keep their engine', async () => {
    const { engineOf } = await import('../../src/tts/prefs')
    expect(engineOf('thien-minh')).toBe('vieneu')
    expect(engineOf('vieneu:thien-minh')).toBe('vieneu')
    expect(engineOf('tinyvoca:1')).toBe('tinyvoca')
    expect(engineOf('system:Linh')).toBe('system')
  })
})
