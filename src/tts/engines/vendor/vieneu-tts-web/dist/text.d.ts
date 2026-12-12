/** The sea-g2p calls the pipeline needs (the WebAssembly build, or a stand-in in tests). */
export interface G2p {
    /** `Normalizer("vi").normalize(text, punc_norm)` */
    normalize(text: string, puncNorm: boolean): string;
    /** `SEAPipeline("vi").run(text, punc_norm)`: normalize, then phonemize. */
    run(text: string, puncNorm: boolean): string;
    /** `punc_norm(text)`: settle the trailing punctuation. */
    puncNorm(text: string): string;
}
export type Gap = 'para' | 'sentence' | 'minor';
/** Pause (s) after a chunk, by boundary: paragraph, sentence, inside a sentence. */
export declare const GAP_SILENCE: Record<Gap, number>;
export declare function splitIntoSentences(text: string): string[];
export declare function packSentencesIntoChunks(sentences: string[], maxChars?: number): string[];
/** The boundary after `chunk`: a sentence end (.!?) or a pause inside a sentence. */
export declare function classifyGap(chunk: string): Gap;
/** Join chunks shorter than `minChars` to a neighbour: a 1–2 word chunk alone makes the model babble. */
export declare function mergeShortChunks(chunks: string[], gaps: Gap[], minChars: number): [string[], Gap[]];
/** `(chunks, gaps)`: `gaps[i]` is the boundary between `chunks[i]` and `chunks[i + 1]`. */
export declare function normalizeToChunks(text: string, g2p: G2p, maxChars?: number, minChunkChars?: number): [string[], Gap[]];
export declare function phonemize(text: string, g2p: G2p): string;
/** Estimated syllables in a sea-g2p phoneme string (a Vietnamese word is one). */
export declare function syllableCount(phonemes: string): number;
/** Most audio frames a chunk with these phonemes can reasonably need (stops a short chunk babbling on). */
export declare function maxExpectedFrames(phonemes: string): number;
/** Zeros to put between two chunks so the audible pause reaches `pauseS` (0 if their own silence is enough). */
export declare function pausePadSamples(prev: Float32Array, next: Float32Array, sr: number, pauseS: number): number;
/**
 * Joins chunks with their pauses as the audio comes, piece by piece: what joining whole
 * chunks with pausePadSamples gives, sent on as soon as it is known. A chunk's pieces wait
 * only until its first sound (its leading silence sets the pause before it).
 */
export declare class ChunkJoiner {
    private readonly sr;
    private readonly emit;
    private prevTail;
    private pause;
    private held;
    private chunk;
    private started;
    private sent;
    constructor(sr: number, emit: (audio: Float32Array) => void);
    /** Samples sent so far. */
    get length(): number;
    /** A chunk begins; `pauseS`: the pause wanted between the previous chunk and this one. */
    startChunk(pauseS: number): void;
    push(piece: Float32Array): void;
    endChunk(): void;
    private tryStart;
    private send;
}
