/** A 16-bit PCM WAV file of mono `audio` (samples in [-1, 1]), e.g. for an <audio> element. */
export declare function toWav(audio: Float32Array, sampleRate: number): Blob;
/** `audio` as 16-bit samples. */
export declare function toInt16(audio: Float32Array): Int16Array;
/** The parts one after the other, in a new array. */
export declare function joinAudio(parts: Float32Array[]): Float32Array;
