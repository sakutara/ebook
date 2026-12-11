import type { AppDB } from '../db/db'
import { silentWavUrl } from '../reader/media-keys'
import { BUILTIN_SOUNDS } from './sounds'
import type { AudioPrefs } from './prefs'
import type { Pcm } from './types'

/** Where the player sends sound. Voice, music and jingle have their own volume. */
export interface AudioOut {
  /** Call inside a user gesture: browsers refuse to start sound otherwise. */
  unlock(): void
  /** Resolves when the clip and the silence after it have played, or when stopped. */
  playVoice(pcm: Pcm, gapSeconds: number): Promise<void>
  /** Silence, timed by the audio clock (page timers are throttled in the background). */
  wait(seconds: number): Promise<void>
  /** Resolves when the sound ends. A missing or unreadable track resolves at once. */
  playJingle(id: string): Promise<void>
  /** '' = none. The same id keeps playing. */
  setMusic(id: string): Promise<void>
  fadeMusic(up: boolean): void
  setVolumes(p: Pick<AudioPrefs, 'voiceVolume' | 'musicVolume' | 'jingleVolume'>): void
  /** Cuts the current voice clip or jingle; music goes on. */
  stopClip(): void
  /** Share 0..1 of the current voice clip played (gap excluded); null when no voice clip plays. */
  clipProgress(): number | null
  pause(): void
  resume(): void
  close(): void
}

const MAX_JINGLE_S = 15
const FADE_S = 0.8

export function createAudioOut(db: AppDB, onInterrupted?: () => void): AudioOut {
  const ctx = new AudioContext()
  const voice = ctx.createGain()
  const jingle = ctx.createGain()
  const musicVolume = ctx.createGain()
  const musicFade = ctx.createGain()
  musicFade.gain.value = 0
  voice.connect(ctx.destination)
  jingle.connect(ctx.destination)
  musicFade.connect(musicVolume).connect(ctx.destination)

  // A playing media element holds the media session and keeps the page alive in the background.
  const silentUrl = silentWavUrl()
  const holder = new Audio(silentUrl)
  holder.loop = true

  let clip: {
    node: AudioBufferSourceNode
    done: () => void
    voice?: { startedAt: number; seconds: number }
  } | null = null
  let music: { id: string; stop: () => void; pause: () => void; resume: () => void } | null = null
  let musicToken = 0
  let paused = false
  let closed = false

  ctx.onstatechange = () => {
    // Safari reports 'interrupted' for calls and alarms.
    if (!closed && !paused && (ctx.state as string) === 'interrupted') onInterrupted?.()
  }

  const audioSession = (navigator as Navigator & { audioSession?: { type: string } }).audioSession

  function play(
    buffer: AudioBuffer,
    to: AudioNode,
    maxSeconds?: number,
    voiceSeconds?: number,
  ): Promise<void> {
    stopClip()
    return new Promise((resolve) => {
      const node = ctx.createBufferSource()
      node.buffer = buffer
      node.connect(to)
      const entry: NonNullable<typeof clip> = {
        node,
        done: () => {
          if (clip === entry) clip = null
          resolve()
        },
      }
      if (voiceSeconds !== undefined) entry.voice = { startedAt: ctx.currentTime, seconds: voiceSeconds }
      clip = entry
      node.onended = entry.done
      node.start(0, 0, maxSeconds)
    })
  }

  function stopClip(): void {
    const c = clip
    if (!c) return
    clip = null
    c.node.onended = null
    try {
      c.node.stop()
    } catch {
      // Already over.
    }
    c.done()
  }

  function bufferOf(samples: Float32Array, rate: number, extra = 0): AudioBuffer {
    const b = ctx.createBuffer(1, Math.max(1, samples.length + Math.round(extra * rate)), rate)
    b.getChannelData(0).set(samples)
    return b
  }

  function stopMusic(): void {
    music?.stop()
    music = null
  }

  return {
    unlock() {
      if (audioSession) audioSession.type = 'playback' // Safari: ignore the mute switch
      paused = false
      void ctx.resume()
      void holder.play().catch(() => {})
    },
    playVoice(pcm, gapSeconds) {
      return play(
        bufferOf(pcm.samples, pcm.sampleRate, gapSeconds),
        voice,
        undefined,
        pcm.samples.length / pcm.sampleRate,
      )
    },
    wait(seconds) {
      return play(bufferOf(new Float32Array(0), 24000, seconds), voice)
    },
    clipProgress() {
      const v = clip?.voice
      if (closed || !v || v.seconds <= 0) return null
      return Math.min(1, Math.max(0, (ctx.currentTime - v.startedAt) / v.seconds))
    },
    async playJingle(id) {
      const builtin = BUILTIN_SOUNDS.find((s) => s.id === id)
      try {
        if (builtin) return await play(bufferOf(builtin.render(24000), 24000), jingle)
        const track = await db.audioTracks.get(id)
        if (!track || closed) return
        const data = await ctx.decodeAudioData(await track.blob.arrayBuffer())
        if (closed) return
        await play(data, jingle, MAX_JINGLE_S)
      } catch {
        // Unreadable file: the chapter starts without a sound.
      }
    },
    async setMusic(id) {
      if (music?.id === id) return
      const token = ++musicToken
      stopMusic()
      if (id === '') return
      const builtin = BUILTIN_SOUNDS.find((s) => s.id === id)
      if (builtin) {
        const node = ctx.createBufferSource()
        node.buffer = bufferOf(builtin.render(24000), 24000)
        node.loop = true
        node.connect(musicFade)
        node.start()
        music = { id, stop: () => node.stop(), pause: () => {}, resume: () => {} }
        return
      }
      const track = await db.audioTracks.get(id)
      if (!track || token !== musicToken || closed) return
      // Long files are streamed by a media element instead of being decoded into memory.
      const url = URL.createObjectURL(track.blob)
      const el = new Audio(url)
      el.loop = true
      const node = ctx.createMediaElementSource(el)
      node.connect(musicFade)
      if (!paused) void el.play().catch(() => {})
      music = {
        id,
        stop: () => {
          el.pause()
          node.disconnect()
          el.removeAttribute('src')
          URL.revokeObjectURL(url)
        },
        pause: () => el.pause(),
        resume: () => void el.play().catch(() => {}),
      }
    },
    fadeMusic(up) {
      const g = musicFade.gain
      const t = ctx.currentTime
      g.cancelScheduledValues(t)
      g.setValueAtTime(g.value, t)
      g.linearRampToValueAtTime(up ? 1 : 0, t + FADE_S)
    },
    setVolumes(p) {
      voice.gain.value = p.voiceVolume
      musicVolume.gain.value = p.musicVolume
      jingle.gain.value = p.jingleVolume
    },
    stopClip,
    pause() {
      paused = true
      music?.pause()
      holder.pause()
      void ctx.suspend()
    },
    resume() {
      paused = false
      void ctx.resume()
      void holder.play().catch(() => {})
      music?.resume()
    },
    close() {
      closed = true
      musicToken++
      stopClip()
      stopMusic()
      holder.pause()
      holder.removeAttribute('src')
      URL.revokeObjectURL(silentUrl)
      if (audioSession) audioSession.type = 'auto'
      void ctx.close()
    },
  }
}
