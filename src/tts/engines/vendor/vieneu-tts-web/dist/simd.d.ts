/**
 * How the int8 products are computed: 'dot16', 'extmul' and 'extmul2' with plain SIMD,
 * 'rdot7' and 'rdot8' with relaxed SIMD. All give the same sums, bit for bit.
 */
export type Int8Kernel = 'dot16' | 'extmul' | 'extmul2' | 'rdot7' | 'rdot8';
/** Whether this browser has relaxed SIMD (the module with its kernels validates). */
export declare const RELAXED_SIMD: boolean;
/** The fastest int8 kernel of this browser and CPU; with `relaxed` false, the fastest without relaxed SIMD. */
export declare function bestInt8Kernel(relaxed?: boolean): Int8Kernel;
/** Whether `kernel` gives the right sums here: the relaxed ones need relaxed SIMD, 'rdot8' a signed dot product. */
export declare function runsInt8Kernel(kernel: Int8Kernel): boolean;
/** The kernels' module, compiled once: for a shared memory or not, for an int8 kernel. */
export declare function simdModule(shared?: boolean, kernel?: Int8Kernel): WebAssembly.Module;
/**
 * What runs qgemm (or the byte kernels' qgemm8) on several threads (pool.ts Pool): the
 * kernel's arguments, the output columns split between the threads.
 */
export interface QgemmRunner {
    readonly threads: number;
    qgemm(bytes: boolean, args: number[]): void;
}
/** An int8 MatMul laid out for the kernels: k inputs, n outputs. */
export interface PackedLinear {
    k: number;
    n: number;
    /** packInt8's layout */
    w: Int8Array;
    /** One per output column. */
    scale: Float32Array;
    /** For the byte kernels: each column's sum of weights (columnSums); else null. */
    sums: Int32Array | null;
}
/**
 * How quantRows quantized an input: its scale, and for the byte kernels its zero point as
 * they take it (minus 128 where the inputs are: 'rdot8', 'extmul').
 */
export interface Quantized {
    scale: number;
    zp: number;
}
/** The int8 kernel of arenas made in this worker: the fastest here, unless another was asked for. */
export declare function defaultInt8Kernel(): Int8Kernel;
/**
 * The kernel of arenas made from now on in this worker: `kernel` if it runs here (else the
 * fastest, as with no argument). All give the same results: a choice is for comparing speeds.
 */
export declare function useInt8Kernel(kernel?: Int8Kernel): void;
/** Relaxed SIMD or not for arenas made from now on: false runs the fastest kernel without it, as browsers that lack it do. */
export declare function useRelaxedSimd(on: boolean): void;
/**
 * The kernel for an arena of these int8 weights: `kernel` (default: this worker's), but not
 * 'rdot8' or 'extmul2' if a weight is −128 (see above: 'rdot7' or 'extmul' then, which take
 * any weight).
 */
export declare function int8KernelFor(weights: Int8Array[], kernel?: Int8Kernel): Int8Kernel;
/** Sizes of an arena's scratch space. */
export interface ArenaScratch {
    /** Longest of matvec's vectors (a multiple of 16). */
    h?: number;
    /** Most matvec results. */
    maxRows?: number;
    /** Most qgemv rows (k) and columns (n). */
    maxK?: number;
    maxN?: number;
    /** A shared memory, which helper threads can work on too (pool.ts; needs cross-origin isolation). */
    shared?: boolean;
    /** The int8 kernel (and its layout of the weights). Default: this worker's (defaultInt8Kernel). */
    kernel?: Int8Kernel;
}
/**
 * Arrays in one WebAssembly memory, and the kernels over them. Sized once: the memory never
 * grows, so the arrays stay valid.
 */
export declare class SimdArena {
    readonly memory: WebAssembly.Memory;
    /** How the int8 products are computed (the weights are laid out for it). */
    readonly kernel: Int8Kernel;
    /** The inputs of the byte kernels are stored minus this (128 or 0). */
    private readonly bias;
    private threads;
    private readonly runMatvec;
    private readonly runQgemv;
    private readonly runSgemm;
    private readonly runSoftmax;
    private readonly runGelu;
    private readonly runQlinear;
    private readonly runSilu;
    private readonly runQgemm;
    private readonly runQuant16;
    private readonly runMatvec8;
    private readonly runMatvec8r;
    private readonly runScaleAdd;
    private readonly runRotary;
    private readonly x16;
    private readonly runQuant8;
    private readonly runQgemm8;
    private readonly runQlinear8;
    private at;
    private readonly end;
    private readonly vec;
    private readonly out;
    private readonly xPairs;
    private readonly qOut;
    /** Room for `bytes` of arrays (each aligned to 16 bytes: count 16 more each), plus scratch. */
    constructor(bytes: number, { h, maxRows, maxK, maxN, shared, kernel }?: ArenaScratch);
    /** The offset of `length` bytes of the memory, 16-aligned. */
    private bytes;
    /** A zeroed array of `length` floats in the arena. */
    alloc(length: number): Float32Array;
    /** A zeroed array of `length` int16 in the arena. */
    allocInt16(length: number): Int16Array;
    /** A zeroed array of `length` int32 in the arena. */
    allocInt32(length: number): Int32Array;
    /** A zeroed array of `length` int8 in the arena. */
    allocInt8(length: number): Int8Array;
    /**
     * Same as model.ts matvec, with rows `stride` floats apart (default H, i.e. contiguous);
     * `table` must be an array of this arena, H a multiple of 16. The results go to `out` from
     * `oo` on. A `vec` or an `out` of this arena is read or written where it is (not copied).
     */
    matvec(table: Float32Array, base: number, rows: number, H: number, vec: Float32Array, vo: number, out: Float32Array, stride?: number, oo?: number): void;
    /**
     * matvec against an int8 table (rows of H int8 and a scale per row, model.ts EmbeddingRows,
     * in this arena): out[r] = row (base + r) · vec[vo…vo+H), the vector quantized to 14 bits.
     * With relaxed SIMD and the rows' sums of weights (`sums`, in this arena), by its dot
     * product (matvec8r): the same results, bit for bit.
     */
    matvec8(table: {
        int8: Int8Array | null;
        scales: Float32Array | null;
        sums?: Int32Array | null;
    }, base: number, rows: number, H: number, vec: Float32Array, vo: number, out: Float32Array): void;
    /**
     * `w` (k × n int8, row-major, as ONNX stores a MatMul's B) laid out for the int8 kernel, in
     * the arena. For 'dot16': per group of 4 columns, per 4 rows, 16 bytes: the (row, row + 1)
     * pairs of the 4 columns then the (row + 2, row + 3) pairs. For the byte kernels: per block
     * of 16 columns, per 4 rows, 64 bytes: each column's 4 rows in turn.
     */
    packInt8(w: Int8Array, k: number, n: number): Int8Array;
    /** For the byte kernels, each column's sum of `w` (k × n, row-major) in the arena; else null. */
    columnSums(w: Int8Array, k: number, n: number): Int32Array | null;
    /**
     * out[j] = Σ_i x[i]·w[i][j] (exact, int32) for one row `x` of k int16 values (|x| < 2^15,
     * so that two products fit an int32) and `w` packed by packInt8 (k × n).
     */
    qgemv(x: Int16Array, w: Int8Array, k: number, n: number, out: Int32Array): void;
    private own;
    /**
     * c = a · b, fp32: m × k times k × n, rows `lda`, `ldb`, `ldc` floats apart; `a`, `b`, `c`
     * views of this arena starting at their first element. m % 4 == 0, n % 16 == 0.
     */
    sgemm(m: number, k: number, n: number, a: Float32Array, lda: number, b: Float32Array, ldb: number, c: Float32Array, ldc: number): void;
    /** Softmax of each of `rows` rows of n floats (n % 4 == 0), `ld` floats apart, in place. */
    softmax(x: Float32Array, rows: number, n: number, ld: number): void;
    /**
     * out (rows × n) = int8(x) · w: x (rows × k) quantized at once (DynamicQuantizeLinear), w
     * packed by packInt8 (k × n, one scale per column in `scale`), as layers.ts int8Linear.
     * All in this arena; k % 4 == 0, n % 16 == 0.
     */
    qlinear(x: Float32Array, rows: number, L: PackedLinear, out: Float32Array): void;
    /**
     * DynamicQuantizeLinear of `count` floats of `x` (count % 8 == 0) into `q`, minus their zero
     * point (as quantize in layers.ts); returns the scale. Both in this arena.
     */
    quant16(x: Float32Array, count: number, q: Int16Array): number;
    /**
     * int8(x): `rows` rows of k floats quantized at once (DynamicQuantizeLinear) into `q`, for
     * qgemm; rows up to `padded` hold zeros (after the zero point is taken out). `q` holds
     * padded × k int16 (the byte kernels write bytes there: half of it).
     */
    quantRows(x: Float32Array, rows: number, k: number, padded: number, q: Int16Array): Quantized;
    /**
     * out (rows × n, rows `ldo` floats apart) = int8(x) · w, scaled back: rows [from, from +
     * rows) of quantRows' `q`, as qlinear computes them, many rows at once. rows % 4 == 0.
     */
    qgemm(q: Int16Array, rows: number, L: PackedLinear, x: Quantized, out: Float32Array, ldo?: number, from?: number): void;
    /** qgemm on several threads from now on (a pool over this arena's memory, which must be shared). */
    useThreads(runner: QgemmRunner | null): void;
    /** dst[j] = silu(src[j]) · src[n + j] for j < n (n % 4 == 0). */
    siluMul(src: Float32Array, n: number, dst: Float32Array): void;
    /** h (rows × n) += scale (n floats) · a (rows × n): a multiply then an add for each float, each rounded (n % 4 == 0). */
    scaleAdd(h: Float32Array, a: Float32Array, scale: Float32Array, rows: number, n: number): void;
    /**
     * The codec's attention inputs for `rows` new positions (4 heads of 64; moss.ts): `qkv`
     * rows of q | k | v; `cos`, `sin` 32 a row. q's pairs rotated and scaled by `s` in place;
     * k's into `keys` ([head][dimension][cap]) at position used + row; v into `values`
     * ([head][cap][64]). Float for float what the JavaScript loop computed.
     */
    rotary(qkv: Float32Array, cos: Float32Array, sin: Float32Array, keys: Float32Array, values: Float32Array, rows: number, used: number, cap: number, s: number): void;
    /** x · (1 + erf(x / √2)) / 2 for n floats (n % 4 == 0), in place. */
    gelu(x: Float32Array, n: number): void;
}
