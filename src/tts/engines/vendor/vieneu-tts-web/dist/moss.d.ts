import type { CodecSpec } from './codec';
/** Samples (per channel, 48 kHz) of one frame of codes. */
export declare const SAMPLES_PER_FRAME = 3840;
export declare class MossDecoder {
    private readonly arena;
    private readonly stages;
    private readonly maxFrames;
    private readonly codebooks;
    private readonly quantProj;
    private readonly quantBias;
    private readonly outProj;
    private readonly outBias;
    private readonly z;
    private readonly x;
    private readonly h;
    private readonly a;
    private readonly qkv;
    private readonly scores;
    private readonly attn;
    private readonly ff;
    private readonly out;
    private readonly cos;
    private readonly sin;
    private constructor();
    /**
     * The decoder of the codec's graph (`model`) and external weights (`data`), for calls of at
     * most `maxFrames` frames.
     */
    static load(model: Uint8Array, data: Uint8Array, spec: CodecSpec, maxFrames: number): MossDecoder;
    /** A new stream (a chunk's audio): empty caches, positions from 0. */
    reset(): void;
    /** The next `codes` (K × 16, frame by frame) of the stream → K × 3840 samples, mono, 48 kHz. */
    decode(codes: Int32Array): Float32Array;
    /** One transformer over S new positions in this.x; its output in this.out. */
    private transformer;
}
