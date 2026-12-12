import { type Int8Kernel, type QgemmRunner } from './simd';
export interface BackboneShape {
    layers: number;
    heads: number;
    kvHeads: number;
    headDim: number;
    /** Most positions (prompt + frames) the cache holds. */
    maxPositions: number;
    /**
     * Most prompt rows the prefill reads at once (longer prompts go in pieces, each attending
     * to the ones before): its working memory, ~36 KB a row. 0: no prefill here (start() takes
     * a cache read elsewhere). Default 512.
     */
    prefillRows?: number;
    /** Weights in a shared memory, for the prefill's helper threads (useThreads; pool.ts). */
    shared?: boolean;
}
export declare class BackboneDecoder {
    private readonly arena;
    private readonly shape;
    private readonly layers;
    private readonly finalNorm;
    private readonly invFreq;
    /** Positions in the cache. */
    private length;
    private readonly H;
    private readonly x;
    private readonly h;
    private readonly qkv;
    private readonly attn;
    private readonly gu;
    private readonly m;
    private readonly q;
    private readonly scores;
    private readonly head;
    /** H ones: x + h as the kernel's x + 1 · h. */
    private readonly ones;
    private readonly cos;
    private readonly sin;
    private readonly cap;
    private readonly pre;
    private constructor();
    /**
     * The decoder of the backbone graph `model` (the prefill or the decode graph: the same
     * weights) whose external weights are `data` (vieneu_backbone_shared.data).
     */
    static load(model: Uint8Array, data: Uint8Array, shape: BackboneShape): BackboneDecoder;
    /** Its int8 kernel (a pool's helpers must run the same). */
    get kernel(): Int8Kernel;
    /** The memory of the weights and the cache (shared if loaded so: a pool's helpers work on it). */
    get memory(): WebAssembly.Memory;
    /** The prefill's int8 products on several threads (a pool over `memory`), or on this one (null). */
    useThreads(runner: QgemmRunner | null): void;
    /** Positions in the cache: the next step's position. */
    get position(): number;
    /**
     * Takes over the cache of the prefill: for each layer, its present key and value
     * ([1, kvHeads, length, headDim], as ONNX Runtime returns them).
     */
    start(keys: Float32Array[], values: Float32Array[], length: number): void;
    /**
     * The cache's first `length` positions, as start() takes them: for each layer, keys and
     * values [kvHeads][length][headDim] (each array its own buffer, to hand over).
     */
    exportCache(length?: number): {
        keys: Float32Array[];
        values: Float32Array[];
    };
    /** cos and sin of position `pos`'s rotary angles, as the graphs compute them. */
    private angles;
    /**
     * Reads a prompt: `length` rows of embeddings (length × H floats) from position 0, into the
     * cache; returns the hidden state of its last position (H floats, a new array), from where
     * step() goes on. As vieneu_prefill.onnx, when the prompt fits `prefillRows`.
     */
    prefill(embeds: Float32Array, length: number): Float32Array;
    /** prefill(), a layer at a time: the caller can do something else in between (yields). */
    prefillSteps(embeds: Float32Array, length: number): Generator<void, Float32Array>;
    /**
     * Prompt rows [start, start + T) through the layers, attending to the positions before too.
     * `last`: the prompt ends here, and the last row's state is read after (x's last row); else
     * only the cache is.
     */
    private prefillPiece;
    /** Query or key head at `at` in `v`: rotary embedding of a position (its angles' `cos`, `sin` at `co`), in place. */
    private rotate;
    /** One step: `input` (the next position's embedding, H floats) → its hidden state, into `out`. */
    step(input: Float32Array, out: Float32Array): void;
}
