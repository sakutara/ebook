export interface ModelFile {
    url: string;
    /** Bytes. */
    size: number;
}
/** Every file the model needs, by name. Host copies of the same files elsewhere with `VieneuOptions.files`. */
export declare const MODEL_FILES: {
    readonly dictionary: {
        readonly url: "https://raw.githubusercontent.com/pnnbao97/sea-g2p/v0.9.1/python/sea_g2p/sea_g2p.bin";
        readonly size: 62829820;
    };
    readonly heads: {
        readonly url: "https://huggingface.co/pnnbao-ump/VieNeu-TTS-v3-Turbo/resolve/61b85e3d937fbbacb387714180e8182823512523/onnx_int8/vieneu_v3_heads.npz";
        readonly size: 52219622;
    };
    readonly backbone: {
        readonly url: "https://huggingface.co/pnnbao-ump/VieNeu-TTS-v3-Turbo/resolve/61b85e3d937fbbacb387714180e8182823512523/onnx_int8/vieneu_backbone_shared.data";
        readonly size: 103891968;
    };
    readonly prefill: {
        readonly url: "https://huggingface.co/pnnbao-ump/VieNeu-TTS-v3-Turbo/resolve/61b85e3d937fbbacb387714180e8182823512523/onnx_int8/vieneu_prefill.onnx";
        readonly size: 1090823;
    };
    readonly acoustic: {
        readonly url: "https://huggingface.co/pnnbao-ump/VieNeu-TTS-v3-Turbo/resolve/61b85e3d937fbbacb387714180e8182823512523/onnx_int8/vieneu_acoustic_cached.onnx";
        readonly size: 7207223;
    };
    readonly codecMeta: {
        readonly url: "https://huggingface.co/OpenMOSS-Team/MOSS-Audio-Tokenizer-Nano-ONNX/resolve/ceff0d0749bfb3fa2d61149794ec6feef0d1e1ae/codec_browser_onnx_meta.json";
        readonly size: 17036;
    };
    readonly codec: {
        readonly url: "https://huggingface.co/OpenMOSS-Team/MOSS-Audio-Tokenizer-Nano-ONNX/resolve/ceff0d0749bfb3fa2d61149794ec6feef0d1e1ae/moss_audio_tokenizer_decode_step.onnx";
        readonly size: 351400;
    };
    readonly codecData: {
        readonly url: "https://huggingface.co/OpenMOSS-Team/MOSS-Audio-Tokenizer-Nano-ONNX/resolve/ceff0d0749bfb3fa2d61149794ec6feef0d1e1ae/moss_audio_tokenizer_decode_shared.data";
        readonly size: 44198912;
    };
};
export type ModelFileName = keyof typeof MODEL_FILES;
/** Total download, in bytes (~272 MB). */
export declare const DOWNLOAD_SIZE: number;
/** Cache API bucket the files are kept in. Bumped whenever MODEL_FILES changes. */
export declare const CACHE_NAME = "vieneu-tts-web-1";
