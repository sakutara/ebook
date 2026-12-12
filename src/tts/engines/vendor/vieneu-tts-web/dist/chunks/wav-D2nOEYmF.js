// src/files.ts
const VIENEU = "https://huggingface.co/pnnbao-ump/VieNeu-TTS-v3-Turbo/resolve/61b85e3d937fbbacb387714180e8182823512523/onnx_int8/";
const CODEC = "https://huggingface.co/OpenMOSS-Team/MOSS-Audio-Tokenizer-Nano-ONNX/resolve/ceff0d0749bfb3fa2d61149794ec6feef0d1e1ae/";
/** Every file the model needs, by name. Host copies of the same files elsewhere with `VieneuOptions.files`. */
const MODEL_FILES = {
	dictionary: {
		url: `https://raw.githubusercontent.com/pnnbao97/sea-g2p/v0.9.1/python/sea_g2p/sea_g2p.bin`,
		size: 62829820
	},
	heads: {
		url: `${VIENEU}vieneu_v3_heads.npz`,
		size: 52219622
	},
	backbone: {
		url: `${VIENEU}vieneu_backbone_shared.data`,
		size: 103891968
	},
	prefill: {
		url: `${VIENEU}vieneu_prefill.onnx`,
		size: 1090823
	},
	acoustic: {
		url: `${VIENEU}vieneu_acoustic_cached.onnx`,
		size: 7207223
	},
	codecMeta: {
		url: `${CODEC}codec_browser_onnx_meta.json`,
		size: 17036
	},
	codec: {
		url: `${CODEC}moss_audio_tokenizer_decode_step.onnx`,
		size: 351400
	},
	codecData: {
		url: `${CODEC}moss_audio_tokenizer_decode_shared.data`,
		size: 44198912
	}
};
/** Total download, in bytes (~272 MB). */
const DOWNLOAD_SIZE = Object.values(MODEL_FILES).reduce((n, f) => n + f.size, 0);
/** Cache API bucket the files are kept in. Bumped whenever MODEL_FILES changes. */
const CACHE_NAME = "vieneu-tts-web-1";
// src/wav.ts
/** A 16-bit PCM WAV file of mono `audio` (samples in [-1, 1]), e.g. for an <audio> element. */
function toWav(audio, sampleRate) {
	const view = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(44 + audio.length * 2));
	const text = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
	text(0, "RIFF");
	view.setUint32(4, 36 + audio.length * 2, true);
	text(8, "WAVEfmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, sampleRate * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	text(36, "data");
	view.setUint32(40, audio.length * 2, true);
	for (let i = 0; i < audio.length; i++) view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, audio[i])) * 32767, true);
	return new Blob([view], { type: "audio/wav" });
}
/** `audio` as 16-bit samples. */
function toInt16(audio) {
	const out = new Int16Array(audio.length);
	for (let i = 0; i < audio.length; i++) out[i] = Math.max(-1, Math.min(1, audio[i])) * 32767;
	return out;
}
/** The parts one after the other, in a new array. */
function joinAudio(parts) {
	const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
	let at = 0;
	for (const p of parts) {
		out.set(p, at);
		at += p.length;
	}
	return out;
}
export { DOWNLOAD_SIZE as a, CACHE_NAME as i, toInt16 as n, MODEL_FILES as o, toWav as r, joinAudio as t };
