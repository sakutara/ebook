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
const REAL_MANIFEST: Readonly<Record<VieneuFileName, VieneuManifestEntry>> = {
  dictionary: { key: 'tts/vieneu-v1/sea_g2p.bin', size: 62829820, sha256: '4346e690d0711ebc5231e7a42c5c88aaf6e40377e894b4617c018fd81c6f4096' },
  heads: { key: 'tts/vieneu-v1/vieneu_v3_heads.npz', size: 52219622, sha256: 'fb22484baa424bbb775133a6e5f0d00d6299b2b256fbe3312a864b85b9aed01e' },
  backbone: { key: 'tts/vieneu-v1/vieneu_backbone_shared.data', size: 103891968, sha256: 'bb683925f7c8d826fadca4f8a0252ae4d5fc5b7837c14f6857e18f4c6666588d' },
  prefill: { key: 'tts/vieneu-v1/vieneu_prefill.onnx', size: 1090823, sha256: 'c6a80dabf67c820de798f8deb7d4e0f37d81b5d76e33fbe20ab5a67f2d371f4e' },
  acoustic: { key: 'tts/vieneu-v1/vieneu_acoustic_cached.onnx', size: 7207223, sha256: 'f631e3387c788c3d8b9a5ac5df94952af5bc4c4d1049ff8a751e76a246fff2d4' },
  codecMeta: { key: 'tts/vieneu-v1/codec_browser_onnx_meta.json', size: 17036, sha256: '3e291c883bb7d11ff2fe8e964e3e495519760358859f35c951254c7741592731' },
  codec: { key: 'tts/vieneu-v1/moss_audio_tokenizer_decode_step.onnx', size: 351400, sha256: '9527c86a29e1837edec1f74db57d5eeaadb3a715af3382703566460afed25855' },
  codecData: { key: 'tts/vieneu-v1/moss_audio_tokenizer_decode_shared.data', size: 44198912, sha256: 'e69d52e0f4e84ca27850557ee54face46632d3a5a16c89bd246c7c408466dcad' },
}

/**
 * e2e only: tiny stand-ins served by tests/e2e/r2-mock.ts. Body of each file is
 * `fake-vieneu:<name>:` followed by 2000 "x". Layout differs from the real table on purpose
 * (scripts/tts-pack.mjs parses only the real one).
 */
export const FAKE_PACK_BODY_PAD = 2000
function fakeShas(): Readonly<Record<VieneuFileName, readonly [number, string]>> {
  return {
    dictionary: [2023, 'd8b888ca1f2d1b861d048916b4b4983345305f9ca7b20c40cd89b898b74aed96'],
    heads: [2018, 'ef52869520e1007b714243fb0a56cf30a2c0c60a14047805953dbe8bbc96baa7'],
    backbone: [2021, '1c3eb70bac5129f6219a560fa894f8d926a4d5337a8c72259518727624dd2acb'],
    prefill: [2020, '0baf903499aea184a0b3a2b16249b2a78712509ad93ee7581caac53878f24fe2'],
    acoustic: [2021, '6806cd98627598245a804aeb6e69cf80cfcf8b138915af803db697f81bacec9b'],
    codecMeta: [2022, 'ca07b32e0cd29b7798c1b757f78bbae48c5391a59bcbdb22cb0339784a06a78c'],
    codec: [2018, '841f33f0a921fa733a92f078573389cd66ce8cb478be7e64518da0b0265b3c55'],
    codecData: [2022, '8cdfc25cad86eea5e5953832bba61d6d68a61bb5a6847d64d3a258fadf12f695'],
  }
}
export function fakeManifest(): Readonly<Record<VieneuFileName, VieneuManifestEntry>> {
  const shas = fakeShas()
  return Object.fromEntries(
    (Object.keys(shas) as VieneuFileName[]).map((n) => [n, { key: REAL_MANIFEST[n].key, size: shas[n][0], sha256: shas[n][1] }]),
  ) as Record<VieneuFileName, VieneuManifestEntry>
}

/** The pack the app uses: the real one, or the tiny e2e one when built with VITE_TTS_FAKE_VIENEU=1. */
export const VIENEU_MANIFEST: Readonly<Record<VieneuFileName, VieneuManifestEntry>> =
  import.meta.env?.VITE_TTS_FAKE_VIENEU === '1' ? fakeManifest() : REAL_MANIFEST
