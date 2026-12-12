import type { OnnxTensor } from './onnx';
import type { PackedLinear, SimdArena } from './simd';
export declare const f: (x: number) => number;
/**
 * DynamicQuantizeLinear of `x` (`count` values): writes the quantized values minus their
 * zero point to `q` and returns the scale.
 */
export declare function quantize(x: Float32Array, count: number, q: Int16Array): number;
/** RMSNorm of `n` values of `x` at `xo`, times `w`, into `out` at `oo` (may be the same place). */
export declare function rmsNorm(x: Float32Array, xo: number, n: number, w: Float32Array, out: Float32Array, oo: number): void;
/** An int8 MatMul: k inputs, n outputs, weights packed for the kernels, one scale per output. */
export type Linear = PackedLinear;
/** Weights of a model (an int8 k × n matrix) and their column scales, before packing. */
export interface Int8Weights {
    k: number;
    n: number;
    w: Int8Array;
    scale: Float32Array;
}
/** Matrices that read the same input, side by side (n added up), packed into `arena` with their scales. */
export declare function packLinear(arena: SimdArena, parts: Int8Weights[]): Linear;
/**
 * `L` applied to `rows` rows of `input` (quantized together, as one tensor), into `out`:
 * quantize, then qgemv each row, then sum · (scale · column scale). In the arena's qlinear
 * kernel (one call); `int8LinearJs` is the same in JavaScript, for the tests.
 */
export declare function int8Linear(arena: SimdArena, L: Linear, input: Float32Array, rows: number, out: Float32Array): void;
/** int8Linear step by step in JavaScript (quantize, qgemv, scale): what the kernel must equal. */
export declare function int8LinearJs(arena: SimdArena, L: Linear, input: Float32Array, rows: number, out: Float32Array): void;
export declare const floats: (t: OnnxTensor) => Float32Array;
export declare const int8s: (t: OnnxTensor) => Int8Array;
