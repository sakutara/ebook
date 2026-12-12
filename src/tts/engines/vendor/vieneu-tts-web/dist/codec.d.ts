import { MossDecoder } from './moss';
import type { Int8Kernel } from './simd';
/** The streaming decoder's state tensors (codec_browser_onnx_meta.json, streaming_decode). */
export interface CodecSpec {
    transformer_offsets: Array<{
        input_name: string;
        output_name: string;
        shape: number[];
    }>;
    attention_caches: Array<{
        /** The transformer (decoder module) and layer the cache belongs to, and its window. */
        decoder_index: number;
        layer_index: number;
        context: number;
        offset_input_name: string;
        offset_output_name: string;
        offset_shape: number[];
        cached_keys_input_name: string;
        cached_keys_output_name: string;
        cached_values_input_name: string;
        cached_values_output_name: string;
        cache_shape: number[];
        cached_positions_input_name: string;
        cached_positions_output_name: string;
        positions_shape: number[];
    }>;
}
/** Decoded audio, and the time the codec took. */
export interface Decoded {
    audio: Float32Array;
    ms: number;
}
/**
 * Streams of frames to decode. A stream is one chunk's audio: frames go in order, and a new
 * stream starts from a fresh state. Results come in the order asked.
 */
export interface Codec {
    /** True if it decodes while the caller goes on (its own worker): no need to wait for it. */
    readonly parallel: boolean;
    decode(stream: number, codes: Int32Array): Promise<Decoded>;
    /** Frees what it holds (its worker). */
    dispose(): void;
}
/** The codec in this worker. */
export declare class LocalCodec implements Codec {
    private readonly decoder;
    readonly parallel = false;
    private current;
    constructor(decoder: MossDecoder);
    decode(stream: number, codes: Int32Array): Promise<Decoded>;
    dispose(): void;
}
/** Model worker → codec worker. */
export type CodecRequest = {
    type: 'init';
    model: ArrayBuffer;
    data: ArrayBuffer;
    spec: CodecSpec;
    /** Most frames a call decodes. */
    maxFrames: number;
    /** The model worker's int8 kernel (simd.ts useInt8Kernel): with a relaxed one, sgemm fuses its multiply-adds. */
    kernel?: Int8Kernel;
} | {
    type: 'decode';
    id: number;
    stream: number;
    codes: Int32Array;
};
/** Codec worker → model worker. */
export type CodecResponse = {
    type: 'ready';
} | {
    type: 'init-error';
    message: string;
} | {
    type: 'audio';
    id: number;
    audio: Float32Array;
    ms: number;
} | {
    type: 'error';
    id: number;
    message: string;
};
/** The codec in a worker of its own. */
export declare class CodecWorker implements Codec {
    private readonly worker;
    readonly parallel = true;
    private next;
    private readonly waiting;
    private broken;
    private constructor();
    /**
     * Starts `worker` (codec-worker.ts) with the codec's files (handed over, not copied).
     * `onBroken`: the worker died later (e.g. out of memory). The caller makes the worker:
     * its URL is relative to the caller's module.
     */
    static start(worker: Worker, init: Omit<Extract<CodecRequest, {
        type: 'init';
    }>, 'type'>, onBroken: (err: Error) => void): Promise<CodecWorker>;
    decode(stream: number, codes: Int32Array): Promise<Decoded>;
    dispose(): void;
}
