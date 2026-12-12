import { type Int8Kernel, type QgemmRunner } from './simd';
/** What a helper worker gets first. */
export interface HelperInit {
    control: SharedArrayBuffer;
    memory: WebAssembly.Memory;
    kernel: Int8Kernel;
    index: number;
    threads: number;
}
/** Columns [from, to) of n that thread `i` of `threads` takes: multiples of 16 (the byte kernels' blocks of weights). */
export declare function columns(n: number, threads: number, i: number): [number, number];
export declare class Pool implements QgemmRunner {
    readonly threads: number;
    private readonly control;
    private readonly floats;
    private readonly workers;
    private readonly k;
    private seq;
    private constructor();
    /**
     * `threads` threads in all (this one, and threads − 1 helpers made by `spawn`) on `memory`
     * (shared), with the arena's int8 kernel. Resolves when every helper is ready.
     */
    static create(threads: number, memory: WebAssembly.Memory, kernel: Int8Kernel, spawn: () => Worker): Promise<Pool>;
    /** A product on every thread, this one included; returns when all are done. */
    qgemm(bytes: boolean, args: number[]): void;
    dispose(): void;
}
/** Each thread's part of a product, one after another on this thread: for tests of the split. */
export declare class SerialPool implements QgemmRunner {
    readonly threads: number;
    private readonly k;
    constructor(threads: number, memory: WebAssembly.Memory, kernel: Int8Kernel);
    qgemm(bytes: boolean, args: number[]): void;
}
/** A helper worker's loop (helper.ts): waits for products and computes its columns of each. */
export declare function helperLoop(init: HelperInit): void;
