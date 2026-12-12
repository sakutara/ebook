import type { BackboneDecoder, BackboneShape } from './backbone';
import { Pool } from './pool';
import type { Int8Kernel } from './simd';
/**
 * Threads for the prefill's matrix products, `threads` in all (helpers made by `spawn`), if
 * the page is cross-origin isolated (else, or if they will not start, one: returns null).
 */
export declare function prefillThreads(backbone: BackboneDecoder, threads: number, spawn: () => Worker): Promise<Pool | null>;
/** A prompt read: the backbone's state after it, where the steps go on from. */
export interface Prefilled {
    /** The hidden state of the prompt's last position (H floats). */
    hidden: Float32Array;
    /**
     * Read in another worker: each layer's keys and values, [kvHeads][length][headDim], for
     * backbone.ts start(). Absent if read into the backbone's own cache.
     */
    keys?: Float32Array[];
    values?: Float32Array[];
    /** Positions read. */
    length: number;
    /** Time the prefill took. */
    ms: number;
}
export interface Prefill {
    /** True if it reads while the caller goes on (its own worker). */
    readonly parallel: boolean;
    /** Reads `length` positions of prompt embeddings (length × H floats, handed over). */
    run(embeds: Float32Array, length: number): Promise<Prefilled>;
    /**
     * Gives up the reads asked so far (their sentence was cancelled): each stops at its next
     * layer and rejects, rather than work on to the end for nothing.
     */
    cancel(): void;
    /** Frees what it holds (its worker). */
    dispose(): void;
}
/** What a read given up rejects with. */
export declare const cancelled: () => Error;
/** The prefill in this worker, into `backbone`'s cache, a layer at a time with `pause()` in between. */
export declare class LocalPrefill implements Prefill {
    private readonly backbone;
    private readonly pause;
    private readonly pool;
    readonly parallel = false;
    /** Goes up at each cancel(): a read of an earlier one stops. */
    private epoch;
    constructor(backbone: BackboneDecoder, pause: () => Promise<void>, pool?: Pool | null);
    run(embeds: Float32Array, length: number): Promise<Prefilled>;
    cancel(): void;
    dispose(): void;
}
/** What the prefill worker needs: the backbone graph (for its weights' names), its weights, its shape. */
export interface PrefillInit {
    graph: ArrayBuffer;
    data: ArrayBuffer;
    shape: BackboneShape;
    /** Threads for its matrix products (prefillThreads). */
    threads: number;
    /** The model worker's int8 kernel (simd.ts useInt8Kernel). */
    kernel: Int8Kernel;
}
/** Model worker → prefill worker. `cancel`: the runs asked before it. */
export type PrefillRequest = ({
    type: 'init';
} & PrefillInit) | {
    type: 'run';
    id: number;
    embeds: Float32Array;
    length: number;
} | {
    type: 'cancel';
};
/** Prefill worker → model worker. */
export type PrefillResponse = {
    type: 'ready';
} | {
    type: 'init-error';
    message: string;
} | ({
    type: 'done';
    id: number;
} & Prefilled) | {
    type: 'error';
    id: number;
    message: string;
};
/** The prefill in a worker of its own. */
export declare class PrefillWorker implements Prefill {
    private readonly worker;
    readonly parallel = true;
    private next;
    private readonly waiting;
    private broken;
    private constructor();
    /**
     * Starts `worker` (prefill-worker.ts) with the graph and weights (handed over, not copied).
     * `onBroken`: the worker died later. The caller makes the worker: its URL is relative to
     * the caller's module.
     */
    static start(worker: Worker, init: PrefillInit, onBroken: (err: Error) => void): Promise<PrefillWorker>;
    run(embeds: Float32Array, length: number): Promise<Prefilled>;
    cancel(): void;
    dispose(): void;
}
/** The buffers of `p`, to hand over (each array owns its buffer). */
export declare const buffersOf: (p: Prefilled) => ArrayBuffer[];
