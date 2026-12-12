export { quantize } from './layers';
export declare class AcousticDecoder {
    private readonly arena;
    private readonly pos;
    private readonly norms;
    private readonly qkvW;
    private readonly oW;
    /** gate and up side by side: they read the same input. */
    private readonly guW;
    private readonly downW;
    private readonly heads;
    private readonly H;
    private readonly D;
    private readonly slots;
    /** Positions filled in the cache (this frame). */
    private length;
    private readonly x;
    private readonly h;
    private readonly qkv;
    private readonly attn;
    private readonly gu;
    private readonly m;
    private readonly keys;
    private readonly values;
    private readonly scores;
    private constructor();
    /** The decoder of vieneu_acoustic_cached.onnx (its bytes). */
    static load(model: Uint8Array, heads: number): AcousticDecoder;
    /** A new frame: an empty cache. */
    reset(): void;
    /**
     * The next `rows` tokens of the frame (1 or 2; `tokens`: rows × H) at the next positions:
     * their hidden states (rows × H) into `out`.
     */
    run(tokens: Float32Array, rows: number, out: Float32Array): void;
}
