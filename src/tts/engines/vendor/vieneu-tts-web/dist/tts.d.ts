import { type ModelFileName } from './files';
import { type OrtWasmPaths, type SpeechStats } from './protocol';
import type { Int8Kernel } from './simd';
export interface VieneuOptions {
    /** @deprecated Ignored: ONNX Runtime is no longer used (since 0.4.0). */
    ortWasmPaths?: OrtWasmPaths;
    /**
     * Threads reading the prompts (their int8 matrix products); the frames are generated on one
     * thread and the audio decoded on another either way. Default: up to 4 on a computer, 2 on
     * a phone or tablet (an iPhone has two fast cores); 1 when the page is not cross-origin isolated.
     */
    threads?: number;
    /**
     * Read each chunk's prompt in a worker of its own, during the chunk before (true), or in
     * the model's worker, between chunks (false: ~130 MB less memory). Default: in a worker of
     * its own unless the browser says the device has under 4 GB of memory.
     */
    prefillWorker?: boolean;
    /**
     * Relaxed SIMD where the browser has it (Chrome): ~1.5× faster. `false` runs the kernels of
     * browsers without it (the same results for the int8 layers), to compare. Default: true.
     */
    relaxedSimd?: boolean;
    /**
     * The int8 kernel to run rather than the fastest of this browser and CPU (ignored if it
     * cannot run here), to compare speeds: all give the same audio. 'dot16', 'extmul' or
     * 'extmul2' with plain SIMD, 'rdot7' or 'rdot8' with relaxed SIMD.
     */
    int8Kernel?: Int8Kernel;
    /** Other URLs for the model files (copies of the same files, e.g. on your own server). */
    files?: Partial<Record<ModelFileName, string>>;
    /** Cache API bucket the downloads are kept in; `null` downloads them every time. */
    cacheName?: string | null;
    /** Download progress, in bytes, while the model loads (only the first time it is downloaded). */
    onProgress?: (progress: {
        loaded: number;
        total: number;
    }) => void;
}
export interface SynthesizeOptions {
    /** Preset voice name (see listVoices); the default voice otherwise. */
    voice?: string;
    /** Cancels the sentence: the promise rejects with an AbortError, the model stops at the next frame. */
    signal?: AbortSignal;
    /**
     * Each piece of the speech as soon as it is generated (about 0.8 s at a time, in order),
     * before the promise resolves: play it while the rest is generated. The pieces, joined,
     * are the `audio` the promise resolves with.
     */
    onAudio?: (audio: Float32Array) => void;
    /**
     * Before the first piece of audio, the speech's length in seconds: `seconds` likely (by its
     * syllables, a little more than most voices take), `maxSeconds` at most (its chunks' frame
     * caps). StreamPlayer buffers by it.
     */
    onEstimate?: (estimate: SpeechEstimate) => void;
    /**
     * For speech played while it is generated (`onAudio`, StreamPlayer): generate in step with
     * the playback rather than as fast as the device can. Once the generation is 2 seconds of
     * speech ahead of what has played (it plays in real time from its first piece), or the
     * number of seconds given, it waits, frame by frame. The same work then spreads over the
     * time the speech takes to play: less battery and heat on a phone, and nothing generated
     * for nothing when the listener stops. A device slower than speech never waits. Not for
     * speech wanted whole as soon as possible: the promise resolves about when the speech would
     * end playing. Default: false.
     */
    realtime?: boolean | number;
}
/** A sentence's length before it is generated, in seconds (SynthesizeOptions.onEstimate). */
export interface SpeechEstimate {
    seconds: number;
    maxSeconds: number;
    /** With `realtime`: the seconds of speech the generation keeps ahead of the playback. */
    lead?: number;
}
export interface Speech {
    /** Mono samples in [-1, 1]. */
    audio: Float32Array;
    /** 48000. */
    sampleRate: number;
    /** Where the time went. */
    stats: SpeechStats;
}
/**
 * VieNeu-TTS in a Web Worker. One instance holds one copy of the model (~350–500 MB of memory
 * once loaded): create it once and keep it.
 */
export declare class VieneuTTS {
    private readonly options;
    private worker;
    private nextId;
    private readonly pending;
    private ready;
    private settle;
    constructor(options?: VieneuOptions);
    /**
     * Downloads the model (the first time) and starts it; `synthesize` does the same by itself.
     * Rejects if a download fails; calling again retries.
     */
    load(): Promise<void>;
    /** Speech for `text`, read like VieNeu-TTS's server reads it (numbers, dates, pauses…). */
    synthesize(text: string, { voice, signal, onAudio, onEstimate, realtime }?: SynthesizeOptions): Promise<Speech>;
    /** Stops the worker and frees the model; pending sentences reject. The instance can load again. */
    dispose(): void;
    private post;
    private ensure;
    private receive;
    private reset;
}
