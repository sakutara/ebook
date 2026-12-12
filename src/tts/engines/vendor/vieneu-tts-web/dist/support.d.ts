export type SupportIssue = 
/** No Web Workers or no WebAssembly SIMD. */
'missing-api'
/** The browser reports under 2 GB of memory (Chrome reports it; Safari and Firefox do not). */
 | 'too-small'
/**
 * @deprecated No longer returned (since 0.4.0): without cross-origin isolation the model
 * runs, reading its prompts on one thread. Kept so that code comparing with it still compiles.
 */
 | 'not-isolated'
/** @deprecated No longer returned: phones run the model. Kept for code comparing with it. */
 | 'mobile';
/** Whether this browser has WebAssembly SIMD (the kernels need it). */
export declare function hasWasmSimd(): boolean;
/** Why this browser cannot run the model, or null if it can. */
export declare function supportIssue(): SupportIssue | null;
/** True if this browser can run the model (see supportIssue). */
export declare const isSupported: () => boolean;
