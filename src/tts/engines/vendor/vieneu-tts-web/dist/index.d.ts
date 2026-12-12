export { VieneuTTS, type VieneuOptions, type SynthesizeOptions, type Speech, type SpeechEstimate } from './tts';
export { DEFAULT_VOICE, listVoices, type VoiceInfo } from './voices';
export { hasWasmSimd, isSupported, supportIssue, type SupportIssue } from './support';
export { CACHE_NAME, DOWNLOAD_SIZE, MODEL_FILES, type ModelFile, type ModelFileName } from './files';
export type { OrtWasmPaths, SpeechStats } from './protocol';
export type { Int8Kernel } from './simd';
export { toInt16, toWav } from './wav';
export { StreamPlayer, type StreamPlayerOptions } from './player';
/** Deletes the downloaded model from the browser's cache (it downloads again when next needed). */
export declare function clearCache(cacheName?: string): Promise<boolean>;
