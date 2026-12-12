/** What the port needs from the model's config.json. */
export interface ModelConfig {
    hidden_size: number;
    num_hidden_layers: number;
    n_vq: number;
    audio_vocab_size: number;
    audio_pad_token_id: number;
    audio_ref_slot_token_id: number;
    text_vocab_size: number;
    text_prompt_start_token_id: number;
    text_prompt_end_token_id: number;
    speech_generation_start_token_id: number;
    speech_generation_end_token_id: number;
    default_style_token_id: number;
    local_num_attention_heads: number;
    local_num_hidden_layers: number;
}
/** A preset voice (voices_v3_turbo.json): the x-vector anchor and reference audio codes. */
export interface VoicePreset {
    speaker_emb: number[];
    codes: number[][];
}
export interface NpyArray {
    data: Float32Array;
    shape: number[];
}
/** The float32 arrays of an uncompressed .npz (numpy.savez), by name without ".npy". */
export declare function readNpz(buf: ArrayBuffer): Map<string, NpyArray>;
/**
 * Rows of an embedding table, as stored: float32, or int8 with a scale per row (a quarter of
 * the memory, and of the reading for each frame's logits: simd.ts matvec8). The int8 rows'
 * error (~46 dB SNR at the backbone's input) is well under the noise of the backbone's own
 * int8 quantization of its input (~31 dB); the codes' sampling distributions move by 0.3%
 * (median total variation).
 */
export declare class EmbeddingRows {
    /** Floats of a row. */
    readonly H: number;
    readonly floats: Float32Array | null;
    readonly int8: Int8Array | null;
    readonly scales: Float32Array | null;
    /** Each int8 row's sum of values, if asked for (simd.ts matvec8 with relaxed SIMD). */
    readonly sums: Int32Array | null;
    private constructor();
    static float(data: Float32Array, H: number): EmbeddingRows;
    /**
     * `data` (rows of H floats) as int8, each row by its largest magnitude / 127. With
     * `alloc32`, each row's sum of int8 values too (into an array from it).
     */
    static int8(data: Float32Array, H: number, alloc8?: (n: number) => Int8Array, alloc?: (n: number) => Float32Array, alloc32?: (n: number) => Int32Array): EmbeddingRows;
    /** out[off…] += row r */
    add(r: number, out: Float32Array, off: number): void;
    /** out[off…] = row r */
    get(r: number, out: Float32Array, off?: number): void;
}
export interface Heads {
    /** (text_vocab, H) */
    textEmb: Float32Array;
    /** (n_vq · audio_vocab) rows of H */
    audioEmb: EmbeddingRows;
    /** Speaker projection: Linear (H × 192) then LayerNorm. */
    xvecW: Float32Array;
    xvecB: Float32Array;
    lnW: Float32Array;
    lnB: Float32Array;
    lnEps: number;
}
/**
 * The heads, each array copied into one from `alloc` (e.g. a SimdArena's), so the npz
 * buffer can be let go; the audio table as int8 if `alloc8` is given (into arrays from it).
 */
export declare function headsFromNpz(arrays: Map<string, NpyArray>, alloc?: (length: number) => Float32Array, alloc8?: (length: number) => Int8Array, alloc32?: (length: number) => Int32Array): Heads;
/** The voice's anchor, added to every input row: LayerNorm(W · speaker_emb + b). */
export declare function speakerAnchor(heads: Heads, speakerEmb: ArrayLike<number>): Float32Array;
/** Input rows: a text token plus, for audio slots, the sum of its 16 codes' embeddings. */
export declare class Embedder {
    readonly cfg: ModelConfig;
    readonly heads: Heads;
    readonly anchor: Float32Array;
    readonly H: number;
    constructor(cfg: ModelConfig, heads: Heads, anchor: Float32Array);
    /** text_emb[text] + Σ audio_emb[ch][codes[ch]] (padding skipped) + anchor, at out[off]. */
    row(text: number, codes: ArrayLike<number> | null, out: Float32Array, off: number): void;
    /** The prompt: [style, <start>, phonemes…, <end>] then the voice's reference frames. (T × H) */
    prompt(phonemeIds: number[], refCodes: number[][]): {
        data: Float32Array;
        length: number;
    };
}
/** out[r] = vec[vo…vo+H) · table[base + r·H …] for `rows` rows: logits against tied embeddings. */
export declare function matvec(table: Float32Array, base: number, rows: number, H: number, vec: Float32Array, vo: number, out: Float32Array): void;
export interface Sampling {
    temperature: number;
    topK: number;
    topP: number;
    repetitionPenalty: number;
    /** Frames a code stays penalized after it was used. */
    repetitionWindow: number;
}
/** The server's defaults. */
export declare const SAMPLING: Sampling;
/** The codes one codebook used in the last `window` frames. */
export declare class RepetitionWindow {
    private readonly window;
    readonly seen: Map<number, number>;
    private readonly order;
    constructor(window: number);
    add(code: number): void;
}
/**
 * One code from `logits` (modified in place): repetition penalty on the codes in `history`,
 * then temperature, top-k, top-p.
 */
export declare function sample(logits: Float32Array, history: RepetitionWindow | null, s: Sampling, random?: () => number): number;
