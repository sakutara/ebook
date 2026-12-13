/** Which synthesis engine voices a Voice. */
export type EngineName = 'vieneu' | 'tinyvoca' | 'system'

/** A piece of speech that belongs together: a sentence, or part of a long one. */
export interface Utterance {
  text: string
  start: { node: Text; offset: number }
  end: { node: Text; offset: number }
  /** What the silence after it should feel like. */
  pause: 'clause' | 'sentence' | 'paragraph' | 'scene'
  heading: boolean
  /** Spoken by a character (quoted or a dash line). */
  dialogue: boolean
  /** Trimmed `data-character` attribute of the nearest ancestor element, if any. */
  speaker?: string
  /** First utterance of a chapter. */
  chapterStart: boolean
}

export interface Pcm {
  samples: Float32Array
  sampleRate: number
}

export interface SpeakParams {
  voice: string
  rate: number
  /** Semitones. */
  pitch: number
  /** Scales pauses inside the utterance. */
  pause: number
  /** Only for engines that play by themselves. */
  volume?: number
}

export interface Voice {
  /** `<engine>:<engine's own id>` */
  id: string
  name: string
  description: string
  engine: EngineName
}

/** Renders speech to samples, which we can queue ahead and mix with music. */
export interface BufferEngine {
  kind: 'buffer'
  synth(text: string, p: SpeakParams): Promise<Pcm>
  /** Drop work that has not started. Dropped calls reject. */
  flush(): void
}

/** Plays by itself (the operating system's voices); nothing to queue or mix. */
export interface LiveEngine {
  kind: 'live'
  speak(text: string, p: SpeakParams): Promise<void>
  flush(): void
}

export type Engine = BufferEngine | LiveEngine

/** What the player needs to know about the open book. */
export interface BookText {
  sectionCount(): number
  /** Utterances of a section; empty for sections that should not be read (cover, images). */
  utterances(section: number): Promise<Utterance[]>
}
