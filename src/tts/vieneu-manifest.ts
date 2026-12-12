import type { VieneuFileName } from './hq-types'

/** Prefix of every VieNeu pack object in the R2 bucket. */
export const VIENEU_R2_PREFIX = 'tts/vieneu-v1/'

export interface VieneuManifestEntry {
  /** Object key in the R2 bucket (`tts/vieneu-v1/<file>`). */
  key: string
  /** Bytes. */
  size: number
  /** Lowercase hex SHA-256 of the file. */
  sha256: string
}

/**
 * The 8 files of the VieNeu pack. Sizes sum to 271806804 bytes.
 * Generated from the upstream pins (see `scripts/tts-pack.mjs`); one entry per line,
 * the script parses this layout, so keep it.
 */
export const VIENEU_MANIFEST: Readonly<Record<VieneuFileName, VieneuManifestEntry>> = {
  dictionary: { key: 'tts/vieneu-v1/sea_g2p.bin', size: 62829820, sha256: '4346e690d0711ebc5231e7a42c5c88aaf6e40377e894b4617c018fd81c6f4096' },
  heads: { key: 'tts/vieneu-v1/vieneu_v3_heads.npz', size: 52219622, sha256: 'fb22484baa424bbb775133a6e5f0d00d6299b2b256fbe3312a864b85b9aed01e' },
  backbone: { key: 'tts/vieneu-v1/vieneu_backbone_shared.data', size: 103891968, sha256: 'bb683925f7c8d826fadca4f8a0252ae4d5fc5b7837c14f6857e18f4c6666588d' },
  prefill: { key: 'tts/vieneu-v1/vieneu_prefill.onnx', size: 1090823, sha256: 'c6a80dabf67c820de798f8deb7d4e0f37d81b5d76e33fbe20ab5a67f2d371f4e' },
  acoustic: { key: 'tts/vieneu-v1/vieneu_acoustic_cached.onnx', size: 7207223, sha256: 'f631e3387c788c3d8b9a5ac5df94952af5bc4c4d1049ff8a751e76a246fff2d4' },
  codecMeta: { key: 'tts/vieneu-v1/codec_browser_onnx_meta.json', size: 17036, sha256: '3e291c883bb7d11ff2fe8e964e3e495519760358859f35c951254c7741592731' },
  codec: { key: 'tts/vieneu-v1/moss_audio_tokenizer_decode_step.onnx', size: 351400, sha256: '9527c86a29e1837edec1f74db57d5eeaadb3a715af3382703566460afed25855' },
  codecData: { key: 'tts/vieneu-v1/moss_audio_tokenizer_decode_shared.data', size: 44198912, sha256: 'e69d52e0f4e84ca27850557ee54face46632d3a5a16c89bd246c7c408466dcad' },
}
