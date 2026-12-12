/** A tensor of a model: its shape, ONNX data type, and little-endian bytes (as raw_data holds them). */
export interface OnnxTensor {
    dims: number[];
    /** onnx TensorProto.DataType: 1 float, 3 int8, 6 int32, 7 int64. */
    type: number;
    bytes: Uint8Array;
    /** For data in an external file: "location:offset:length"; `bytes` is then empty. */
    external: string | null;
}
/** Every initializer and Constant node value of a model's main graph, by name. */
export declare function readTensors(model: Uint8Array): Map<string, OnnxTensor>;
/** The nodes of a model's main graph: op type, inputs, outputs. */
export declare function readNodes(model: Uint8Array): Array<{
    op: string;
    inputs: string[];
    outputs: string[];
}>;
