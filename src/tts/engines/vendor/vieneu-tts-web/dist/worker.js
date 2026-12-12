import { n as presets$1, t as default_voice } from "./chunks/voices-C7z7MuK7.js";
import { o as MODEL_FILES, t as joinAudio } from "./chunks/wav-D2nOEYmF.js";
import { a as prefillThreads, c as floats, d as packLinear, f as rmsNorm, l as int8Linear, n as PrefillWorker, o as BackboneDecoder, s as f, t as LocalPrefill, u as int8s } from "./chunks/prefill-Bns9Vfnf.js";
import { n as readTensors, t as readNodes } from "./chunks/onnx-Bf0iEOd_.js";
import { a as useInt8Kernel, n as defaultInt8Kernel, o as useRelaxedSimd, r as int8KernelFor, t as SimdArena } from "./chunks/simd-D_8bx_ja.js";
import { n as CodecWorker, r as LocalCodec, t as MossDecoder } from "./chunks/moss-BS4XZOXU.js";
// src/g2p/sea_g2p.js
var SeaG2p = class {
	__destroy_into_raw() {
		const ptr = this.__wbg_ptr;
		this.__wbg_ptr = 0;
		SeaG2pFinalization.unregister(this);
		return ptr;
	}
	free() {
		const ptr = this.__destroy_into_raw();
		wasm.__wbg_seag2p_free(ptr, 0);
	}
	/**
	* `dict`: the whole `sea_g2p.bin`. One copy serves the normalizer and the G2P engine.
	* @param {Uint8Array | number[]} dict
	*/
	constructor(dict) {
		const ptr0 = passArray8ToWasm0(dict, wasm.__wbindgen_malloc);
		const len0 = WASM_VECTOR_LEN;
		const ret = wasm.seag2p_new(ptr0, len0);
		if (ret[2]) throw takeFromExternrefTable0(ret[1]);
		this.__wbg_ptr = ret[0];
		SeaG2pFinalization.register(this, this.__wbg_ptr, this);
		return this;
	}
	/**
	* `Normalizer("vi").normalize(text, punc_norm)`.
	* @param {string} text
	* @param {boolean} punc_norm
	* @returns {string}
	*/
	normalize(text, punc_norm) {
		let deferred3_0;
		let deferred3_1;
		try {
			const val2 = +punc_norm;
			const ptr0 = passStringToWasm0(text, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
			const len0 = WASM_VECTOR_LEN;
			const ret = wasm.seag2p_normalize(this.__wbg_ptr, ptr0, len0, val2);
			deferred3_0 = ret[0];
			deferred3_1 = ret[1];
			return getStringFromWasm0(ret[0], ret[1]);
		} finally {
			wasm.__wbindgen_free(deferred3_0, deferred3_1, 1);
		}
	}
	/**
	* `G2P("vi").convert(text, punc_norm)`.
	* @param {string} text
	* @param {boolean} punc_norm
	* @returns {string}
	*/
	phonemize(text, punc_norm) {
		let deferred3_0;
		let deferred3_1;
		try {
			const val2 = +punc_norm;
			const ptr0 = passStringToWasm0(text, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
			const len0 = WASM_VECTOR_LEN;
			const ret = wasm.seag2p_phonemize(this.__wbg_ptr, ptr0, len0, val2);
			deferred3_0 = ret[0];
			deferred3_1 = ret[1];
			return getStringFromWasm0(ret[0], ret[1]);
		} finally {
			wasm.__wbindgen_free(deferred3_0, deferred3_1, 1);
		}
	}
	/**
	* Normalization then phonemization: `SEAPipeline("vi").run(text, punc_norm)`.
	* @param {string} text
	* @param {boolean} punc_norm
	* @returns {string}
	*/
	run(text, punc_norm) {
		let deferred3_0;
		let deferred3_1;
		try {
			const val2 = +punc_norm;
			const ptr0 = passStringToWasm0(text, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
			const len0 = WASM_VECTOR_LEN;
			const ret = wasm.seag2p_run(this.__wbg_ptr, ptr0, len0, val2);
			deferred3_0 = ret[0];
			deferred3_1 = ret[1];
			return getStringFromWasm0(ret[0], ret[1]);
		} finally {
			wasm.__wbindgen_free(deferred3_0, deferred3_1, 1);
		}
	}
};
if (Symbol.dispose) SeaG2p.prototype[Symbol.dispose] = SeaG2p.prototype.free;
/**
* `punc_norm(text)`: settle the trailing punctuation of a chunk.
* @param {string} text
* @returns {string}
*/
function puncNorm(text) {
	let deferred2_0;
	let deferred2_1;
	try {
		const ptr0 = passStringToWasm0(text, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
		const len0 = WASM_VECTOR_LEN;
		const ret = wasm.puncNorm(ptr0, len0);
		deferred2_0 = ret[0];
		deferred2_1 = ret[1];
		return getStringFromWasm0(ret[0], ret[1]);
	} finally {
		wasm.__wbindgen_free(deferred2_0, deferred2_1, 1);
	}
}
function __wbg_get_imports() {
	return {
		__proto__: null,
		"./sea_g2p_bg.js": {
			__proto__: null,
			__wbg_Error_208446807d0d1e30: function(arg0, arg1) {
				return Error(getStringFromWasm0(arg0, arg1));
			},
			__wbg___wbindgen_throw_4c88d8bf264fd984: function(arg0, arg1) {
				throw new Error(getStringFromWasm0(arg0, arg1));
			},
			__wbindgen_init_externref_table: function() {
				const table = wasm.__wbindgen_externrefs;
				table.set(0, void 0);
				table.set(1024, void 0);
				table.set(1025, null);
				table.set(1026, true);
				table.set(1027, false);
			}
		}
	};
}
const SeaG2pFinalization = typeof FinalizationRegistry === "undefined" ? {
	register: () => {},
	unregister: () => {}
} : new FinalizationRegistry((ptr) => wasm.__wbg_seag2p_free(ptr, 1));
function getStringFromWasm0(ptr, len) {
	ptr = ptr >>> 0;
	return decodeText(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}
let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
	if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
	return cachedUint8ArrayMemory0;
}
function passArray8ToWasm0(arg, malloc) {
	const ptr = malloc(arg.length * 1, 1) >>> 0;
	getUint8ArrayMemory0().set(arg, ptr / 1);
	WASM_VECTOR_LEN = arg.length;
	return ptr;
}
function passStringToWasm0(arg, malloc, realloc) {
	if (realloc === void 0) {
		const buf = cachedTextEncoder.encode(arg);
		const ptr = malloc(buf.length, 1) >>> 0;
		getUint8ArrayMemory0().subarray(ptr, ptr + buf.length).set(buf);
		WASM_VECTOR_LEN = buf.length;
		return ptr;
	}
	let len = arg.length;
	let ptr = malloc(len, 1) >>> 0;
	const mem = getUint8ArrayMemory0();
	let offset = 0;
	for (; offset < len; offset++) {
		const code = arg.charCodeAt(offset);
		if (code > 127) break;
		mem[ptr + offset] = code;
	}
	if (offset !== len) {
		if (offset !== 0) arg = arg.slice(offset);
		ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
		const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
		const ret = cachedTextEncoder.encodeInto(arg, view);
		offset += ret.written;
		ptr = realloc(ptr, len, offset, 1) >>> 0;
	}
	WASM_VECTOR_LEN = offset;
	return ptr;
}
function takeFromExternrefTable0(idx) {
	const value = wasm.__wbindgen_externrefs.get(idx);
	wasm.__externref_table_dealloc(idx);
	return value;
}
let cachedTextDecoder = new TextDecoder("utf-8", { ignoreBOM: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(bytes) {
	numBytesDecoded += bytes.length;
	if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
		cachedTextDecoder = new TextDecoder("utf-8", { ignoreBOM: true });
		cachedTextDecoder.decode();
		numBytesDecoded = bytes.length;
	}
	return cachedTextDecoder.decode(bytes);
}
const cachedTextEncoder = new TextEncoder();
if (!("encodeInto" in cachedTextEncoder)) cachedTextEncoder.encodeInto = function(arg, view) {
	const buf = cachedTextEncoder.encode(arg);
	view.set(buf);
	return {
		read: arg.length,
		written: buf.length
	};
};
let WASM_VECTOR_LEN = 0;
let wasm;
function __wbg_finalize_init(instance, module) {
	wasm = instance.exports;
	cachedUint8ArrayMemory0 = null;
	wasm.__wbindgen_start();
	return wasm;
}
async function __wbg_load(module, imports) {
	if (typeof Response === "function" && module instanceof Response) {
		if (!module.ok) throw new Error(`failed to fetch Wasm: ${module.status} ${module.statusText} fetching '${module.url}'`);
		if (typeof WebAssembly.instantiateStreaming === "function") try {
			return await WebAssembly.instantiateStreaming(module, imports);
		} catch (e) {
			if (expectedResponseType(module.type) && module.headers.get("Content-Type") !== "application/wasm") console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);
			else throw e;
		}
		const bytes = await module.arrayBuffer();
		return await WebAssembly.instantiate(bytes, imports);
	} else {
		const instance = await WebAssembly.instantiate(module, imports);
		if (instance instanceof WebAssembly.Instance) return {
			instance,
			module
		};
		else return instance;
	}
	function expectedResponseType(type) {
		switch (type) {
			case "basic":
			case "cors":
			case "default": return true;
		}
		return false;
	}
}
let __wbg_init_promise;
async function __wbg_init(module_or_path) {
	if (wasm !== void 0) return wasm;
	if (__wbg_init_promise === void 0) {
		__wbg_init_promise = __wbg_init_once(module_or_path);
		__wbg_init_promise.catch(() => {
			__wbg_init_promise = void 0;
		});
	}
	return __wbg_init_promise;
}
async function __wbg_init_once(module_or_path) {
	if (module_or_path !== void 0) {
		if (Object.getPrototypeOf(module_or_path) === Object.prototype) ({module_or_path} = module_or_path);
		else console.warn("using deprecated parameters for the initialization function; pass a single object instead");
	}
	if (module_or_path === void 0) module_or_path = new URL("sea_g2p_bg.wasm", import.meta.url);
	const imports = __wbg_get_imports();
	if (typeof module_or_path === "string" || typeof Request === "function" && module_or_path instanceof Request || typeof URL === "function" && module_or_path instanceof URL) module_or_path = fetch(module_or_path);
	const { instance, module } = await __wbg_load(await module_or_path, imports);
	return __wbg_finalize_init(instance, module);
}
// src/assets/config.json
var config_default = {
	_local_rope_theta_note: "local_rope_theta is DEPRECATED/unused: acoustic decoder now uses a learned slot-position embedding, not RoPE.",
	_reserved_tokens_note: "ids 13..42 are reserved/preserve slots (random-init), inserted right after emotion_4 (12); unk and phoneme vocab shifted +30.",
	architectures: ["VieNeuV3TurboForTTS"],
	attention_dropout: 0,
	audio_pad_token_id: 1024,
	audio_ref_slot_token_id: 7,
	audio_sample_rate: 48e3,
	audio_tokenizer_pretrained_name_or_path: "OpenMOSS-Team/MOSS-Audio-Tokenizer-Nano",
	audio_vocab_size: 1024,
	bos_token_id: 1,
	default_style_token_id: 16,
	dtype: "float32",
	emotion_0_token_id: 8,
	emotion_1_token_id: 9,
	emotion_2_token_id: 10,
	emotion_3_token_id: 11,
	emotion_4_token_id: 12,
	emotion_5_token_id: 13,
	emotion_6_token_id: 14,
	emotion_7_token_id: 15,
	eos_token_id: 2,
	head_dim: 64,
	hidden_size: 768,
	intermediate_size: 3072,
	local_intermediate_size: 2048,
	local_num_attention_heads: 8,
	local_num_hidden_layers: 1,
	local_rope_theta: 1e4,
	max_position_embeddings: 1024,
	model_type: "vieneu_v3",
	n_vq: 16,
	num_attention_heads: 12,
	num_hidden_layers: 12,
	num_key_value_heads: 4,
	num_reserved_tokens: 30,
	pad_token_id: 0,
	ref_drop_rate: .45,
	reserved_token_start: 13,
	rms_norm_eps: 1e-6,
	rope_theta: 1e4,
	speaker_embedding_dim: 192,
	speaker_encoder_filename: "speaker_encoder.onnx",
	speech_generation_end_token_id: 6,
	speech_generation_start_token_id: 5,
	style_0_token_id: 16,
	style_1_token_id: 17,
	style_2_token_id: 18,
	style_3_token_id: 19,
	style_4_token_id: 20,
	style_5_token_id: 21,
	style_6_token_id: 22,
	style_7_token_id: 23,
	style_8_token_id: 24,
	style_9_token_id: 25,
	style_labels: {
		"doc_truyen": 18,
		"tin_tuc": 17,
		"tu_nhien": 16
	},
	text_prompt_end_token_id: 4,
	text_prompt_start_token_id: 3,
	text_vocab_size: 419,
	tie_word_embeddings: false,
	transformers_version: "4.56.0",
	unk_token_id: 43,
	use_speaker_embedding: true
};
// src/assets/tokenizer.json
var tokenizer_default = {
	version: "1.0",
	truncation: null,
	padding: null,
	added_tokens: [
		{
			"id": 0,
			"content": "<|pad|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 1,
			"content": "<|bos|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 2,
			"content": "<|eos|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 3,
			"content": "<|TEXT_PROMPT_START|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 4,
			"content": "<|TEXT_PROMPT_END|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 5,
			"content": "<|SPEECH_GENERATION_START|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 6,
			"content": "<|SPEECH_GENERATION_END|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 7,
			"content": "<|audio_ref_slot|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 8,
			"content": "<|emotion_0|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 9,
			"content": "<|emotion_1|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 10,
			"content": "<|emotion_2|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 11,
			"content": "<|emotion_3|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 12,
			"content": "<|emotion_4|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 13,
			"content": "<|emotion_5|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 14,
			"content": "<|emotion_6|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 15,
			"content": "<|emotion_7|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 16,
			"content": "<|style_0|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 17,
			"content": "<|style_1|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 18,
			"content": "<|style_2|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 19,
			"content": "<|style_3|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 20,
			"content": "<|style_4|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 21,
			"content": "<|style_5|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 22,
			"content": "<|style_6|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 23,
			"content": "<|style_7|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 24,
			"content": "<|style_8|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 25,
			"content": "<|style_9|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 26,
			"content": "<|reserved_0|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 27,
			"content": "<|reserved_1|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 28,
			"content": "<|reserved_2|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 29,
			"content": "<|reserved_3|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 30,
			"content": "<|reserved_4|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 31,
			"content": "<|reserved_5|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 32,
			"content": "<|reserved_6|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 33,
			"content": "<|reserved_7|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 34,
			"content": "<|reserved_8|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 35,
			"content": "<|reserved_9|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 36,
			"content": "<|reserved_10|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 37,
			"content": "<|reserved_11|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 38,
			"content": "<|reserved_12|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 39,
			"content": "<|reserved_13|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 40,
			"content": "<|reserved_14|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 41,
			"content": "<|reserved_15|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 42,
			"content": "<|reserved_16|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		},
		{
			"id": 43,
			"content": "<|unk|>",
			"single_word": false,
			"lstrip": false,
			"rstrip": false,
			"normalized": false,
			"special": true
		}
	],
	normalizer: { "type": "NFC" },
	pre_tokenizer: {
		"type": "Sequence",
		"pretokenizers": [{
			"type": "Split",
			"pattern": { "Regex": "(?i:'s|'t|'re|'ve|'m|'ll|'d)|[^\\r\\n\\p{L}\\p{N}]?\\p{L}+|\\p{N}| ?[^\\s\\p{L}\\p{N}]+[\\r\\n]*|\\s*[\\r\\n]+|\\s+(?!\\S)|\\s+" },
			"behavior": "Isolated",
			"invert": false
		}, {
			"type": "ByteLevel",
			"add_prefix_space": false,
			"trim_offsets": false,
			"use_regex": false
		}]
	},
	post_processor: {
		"type": "ByteLevel",
		"add_prefix_space": false,
		"trim_offsets": false,
		"use_regex": false
	},
	decoder: {
		"type": "ByteLevel",
		"add_prefix_space": false,
		"trim_offsets": false,
		"use_regex": false
	},
	model: {
		"type": "BPE",
		"dropout": null,
		"unk_token": "<|unk|>",
		"continuing_subword_prefix": "",
		"end_of_word_suffix": "",
		"fuse_unk": false,
		"byte_fallback": false,
		"ignore_merges": false,
		"vocab": {
			"<|pad|>": 0,
			"<|bos|>": 1,
			"<|eos|>": 2,
			"<|TEXT_PROMPT_START|>": 3,
			"<|TEXT_PROMPT_END|>": 4,
			"<|SPEECH_GENERATION_START|>": 5,
			"<|SPEECH_GENERATION_END|>": 6,
			"<|audio_ref_slot|>": 7,
			"<|emotion_0|>": 8,
			"<|emotion_1|>": 9,
			"<|emotion_2|>": 10,
			"<|emotion_3|>": 11,
			"<|emotion_4|>": 12,
			"<|emotion_5|>": 13,
			"<|emotion_6|>": 14,
			"<|emotion_7|>": 15,
			"<|style_0|>": 16,
			"<|style_1|>": 17,
			"<|style_2|>": 18,
			"<|style_3|>": 19,
			"<|style_4|>": 20,
			"<|style_5|>": 21,
			"<|style_6|>": 22,
			"<|style_7|>": 23,
			"<|style_8|>": 24,
			"<|style_9|>": 25,
			"<|reserved_0|>": 26,
			"<|reserved_1|>": 27,
			"<|reserved_2|>": 28,
			"<|reserved_3|>": 29,
			"<|reserved_4|>": 30,
			"<|reserved_5|>": 31,
			"<|reserved_6|>": 32,
			"<|reserved_7|>": 33,
			"<|reserved_8|>": 34,
			"<|reserved_9|>": 35,
			"<|reserved_10|>": 36,
			"<|reserved_11|>": 37,
			"<|reserved_12|>": 38,
			"<|reserved_13|>": 39,
			"<|reserved_14|>": 40,
			"<|reserved_15|>": 41,
			"<|reserved_16|>": 42,
			"<|unk|>": 43,
			"Ā": 44,
			"ā": 45,
			"Ă": 46,
			"ă": 47,
			"Ą": 48,
			"ą": 49,
			"Ć": 50,
			"ć": 51,
			"Ĉ": 52,
			"ĉ": 53,
			"Ċ": 54,
			"ċ": 55,
			"Č": 56,
			"č": 57,
			"Ď": 58,
			"ď": 59,
			"Đ": 60,
			"đ": 61,
			"Ē": 62,
			"ē": 63,
			"Ĕ": 64,
			"ĕ": 65,
			"Ė": 66,
			"ė": 67,
			"Ę": 68,
			"ę": 69,
			"Ě": 70,
			"ě": 71,
			"Ĝ": 72,
			"ĝ": 73,
			"Ğ": 74,
			"ğ": 75,
			"Ġ": 76,
			"!": 77,
			"\"": 78,
			"#": 79,
			"$": 80,
			"%": 81,
			"&": 82,
			"'": 83,
			"(": 84,
			")": 85,
			"*": 86,
			"+": 87,
			",": 88,
			"-": 89,
			".": 90,
			"/": 91,
			"0": 92,
			"1": 93,
			"2": 94,
			"3": 95,
			"4": 96,
			"5": 97,
			"6": 98,
			"7": 99,
			"8": 100,
			"9": 101,
			":": 102,
			";": 103,
			"<": 104,
			"=": 105,
			">": 106,
			"?": 107,
			"@": 108,
			"A": 109,
			"B": 110,
			"C": 111,
			"D": 112,
			"E": 113,
			"F": 114,
			"G": 115,
			"H": 116,
			"I": 117,
			"J": 118,
			"K": 119,
			"L": 120,
			"M": 121,
			"N": 122,
			"O": 123,
			"P": 124,
			"Q": 125,
			"R": 126,
			"S": 127,
			"T": 128,
			"U": 129,
			"V": 130,
			"W": 131,
			"X": 132,
			"Y": 133,
			"Z": 134,
			"[": 135,
			"\\": 136,
			"]": 137,
			"^": 138,
			"_": 139,
			"`": 140,
			"a": 141,
			"b": 142,
			"c": 143,
			"d": 144,
			"e": 145,
			"f": 146,
			"g": 147,
			"h": 148,
			"i": 149,
			"j": 150,
			"k": 151,
			"l": 152,
			"m": 153,
			"n": 154,
			"o": 155,
			"p": 156,
			"q": 157,
			"r": 158,
			"s": 159,
			"t": 160,
			"u": 161,
			"v": 162,
			"w": 163,
			"x": 164,
			"y": 165,
			"z": 166,
			"{": 167,
			"|": 168,
			"}": 169,
			"~": 170,
			"ġ": 171,
			"Ģ": 172,
			"ģ": 173,
			"Ĥ": 174,
			"ĥ": 175,
			"Ħ": 176,
			"ħ": 177,
			"Ĩ": 178,
			"ĩ": 179,
			"Ī": 180,
			"ī": 181,
			"Ĭ": 182,
			"ĭ": 183,
			"Į": 184,
			"į": 185,
			"İ": 186,
			"ı": 187,
			"Ĳ": 188,
			"ĳ": 189,
			"Ĵ": 190,
			"ĵ": 191,
			"Ķ": 192,
			"ķ": 193,
			"ĸ": 194,
			"Ĺ": 195,
			"ĺ": 196,
			"Ļ": 197,
			"ļ": 198,
			"Ľ": 199,
			"ľ": 200,
			"Ŀ": 201,
			"ŀ": 202,
			"Ł": 203,
			"ł": 204,
			"¡": 205,
			"¢": 206,
			"£": 207,
			"¤": 208,
			"¥": 209,
			"¦": 210,
			"§": 211,
			"¨": 212,
			"©": 213,
			"ª": 214,
			"«": 215,
			"¬": 216,
			"Ń": 217,
			"®": 218,
			"¯": 219,
			"°": 220,
			"±": 221,
			"²": 222,
			"³": 223,
			"´": 224,
			"µ": 225,
			"¶": 226,
			"·": 227,
			"¸": 228,
			"¹": 229,
			"º": 230,
			"»": 231,
			"¼": 232,
			"½": 233,
			"¾": 234,
			"¿": 235,
			"À": 236,
			"Á": 237,
			"Â": 238,
			"Ã": 239,
			"Ä": 240,
			"Å": 241,
			"Æ": 242,
			"Ç": 243,
			"È": 244,
			"É": 245,
			"Ê": 246,
			"Ë": 247,
			"Ì": 248,
			"Í": 249,
			"Î": 250,
			"Ï": 251,
			"Ð": 252,
			"Ñ": 253,
			"Ò": 254,
			"Ó": 255,
			"Ô": 256,
			"Õ": 257,
			"Ö": 258,
			"×": 259,
			"Ø": 260,
			"Ù": 261,
			"Ú": 262,
			"Û": 263,
			"Ü": 264,
			"Ý": 265,
			"Þ": 266,
			"ß": 267,
			"à": 268,
			"á": 269,
			"â": 270,
			"ã": 271,
			"ä": 272,
			"å": 273,
			"æ": 274,
			"ç": 275,
			"è": 276,
			"é": 277,
			"ê": 278,
			"ë": 279,
			"ì": 280,
			"í": 281,
			"î": 282,
			"ï": 283,
			"ð": 284,
			"ñ": 285,
			"ò": 286,
			"ó": 287,
			"ô": 288,
			"õ": 289,
			"ö": 290,
			"÷": 291,
			"ø": 292,
			"ù": 293,
			"ú": 294,
			"û": 295,
			"ü": 296,
			"ý": 297,
			"þ": 298,
			"ÿ": 299,
			"Ã¦": 300,
			"Ã§": 301,
			"Ã°": 302,
			"Åĭ": 303,
			"ÉĲ": 304,
			"Éĳ": 305,
			"ÉĶ": 306,
			"ÉĹ": 307,
			"ÉĻ": 308,
			"Éļ": 309,
			"ÉĽ": 310,
			"Éľ": 311,
			"É¡": 312,
			"É£": 313,
			"Éª": 314,
			"É¬": 315,
			"É²": 316,
			"É¹": 317,
			"É¾": 318,
			"Êĥ": 319,
			"ÊĬ": 320,
			"ÊĮ": 321,
			"ÊĴ": 322,
			"ÊĶ": 323,
			"Ê²": 324,
			"ËĪ": 325,
			"ËĮ": 326,
			"ËĲ": 327,
			"Ìĥ": 328,
			"Ì©": 329,
			"Ìª": 330,
			"Î¸": 331,
			"áµ": 332,
			"áµ»": 333,
			"ĠĠ": 334,
			"Ġ-": 335,
			"Ġ1": 336,
			"Ġ2": 337,
			"Ġ4": 338,
			"Ġ5": 339,
			"Ġ6": 340,
			"Ġa": 341,
			"Ġb": 342,
			"Ġc": 343,
			"Ġd": 344,
			"Ġe": 345,
			"Ġf": 346,
			"Ġh": 347,
			"Ġi": 348,
			"Ġj": 349,
			"Ġk": 350,
			"Ġl": 351,
			"Ġm": 352,
			"Ġn": 353,
			"Ġo": 354,
			"Ġp": 355,
			"Ġr": 356,
			"Ġs": 357,
			"Ġt": 358,
			"Ġu": 359,
			"Ġv": 360,
			"Ġw": 361,
			"Ġx": 362,
			"Ġy": 363,
			"Ġz": 364,
			"ĠÃ": 365,
			"ĠÃ¦": 366,
			"ĠÃ§": 367,
			"ĠÃ°": 368,
			"ĠÅ": 369,
			"ĠÅĭ": 370,
			"ĠÉ": 371,
			"ĠÉĲ": 372,
			"ĠÉĳ": 373,
			"ĠÉĶ": 374,
			"ĠÉĹ": 375,
			"ĠÉĻ": 376,
			"ĠÉļ": 377,
			"ĠÉĽ": 378,
			"ĠÉľ": 379,
			"ĠÉ¡": 380,
			"ĠÉ£": 381,
			"ĠÉª": 382,
			"ĠÉ¬": 383,
			"ĠÉ²": 384,
			"ĠÉ¹": 385,
			"ĠÉ¾": 386,
			"ĠÊ": 387,
			"ĠÊĥ": 388,
			"ĠÊĬ": 389,
			"ĠÊĮ": 390,
			"ĠÊĴ": 391,
			"ĠÊĶ": 392,
			"ĠÊ²": 393,
			"ĠË": 394,
			"ĠËĪ": 395,
			"ĠËĮ": 396,
			"ĠËĲ": 397,
			"ĠÌ": 398,
			"ĠÌĥ": 399,
			"ĠÌ©": 400,
			"ĠÌª": 401,
			"ĠÎ": 402,
			"ĠÎ¸": 403,
			"Ġá": 404,
			"Ġáµ": 405,
			"Ġáµ»": 406,
			"Ġ.": 407,
			"Ġ?": 408,
			"Ġ!": 409,
			"Ġ,": 410,
			"Ġ;": 411,
			"Ġ:": 412,
			"Ġ(": 413,
			"Ġ)": 414,
			"Ġ[": 415,
			"Ġ]": 416,
			"Ġ{": 417,
			"Ġ}": 418
		},
		"merges": [
			["Ã", "¦"],
			["Ã", "§"],
			["Ã", "°"],
			["Å", "ĭ"],
			["É", "Ĳ"],
			["É", "ĳ"],
			["É", "Ķ"],
			["É", "Ĺ"],
			["É", "Ļ"],
			["É", "ļ"],
			["É", "Ľ"],
			["É", "ľ"],
			["É", "¡"],
			["É", "£"],
			["É", "ª"],
			["É", "¬"],
			["É", "²"],
			["É", "¹"],
			["É", "¾"],
			["Ê", "ĥ"],
			["Ê", "Ĭ"],
			["Ê", "Į"],
			["Ê", "Ĵ"],
			["Ê", "Ķ"],
			["Ê", "²"],
			["Ë", "Ī"],
			["Ë", "Į"],
			["Ë", "Ĳ"],
			["Ì", "ĥ"],
			["Ì", "©"],
			["Ì", "ª"],
			["Î", "¸"],
			["á", "µ"],
			["áµ", "»"],
			["Ġ", "Ġ"],
			["Ġ", "-"],
			["Ġ", "1"],
			["Ġ", "2"],
			["Ġ", "4"],
			["Ġ", "5"],
			["Ġ", "6"],
			["Ġ", "a"],
			["Ġ", "b"],
			["Ġ", "c"],
			["Ġ", "d"],
			["Ġ", "e"],
			["Ġ", "f"],
			["Ġ", "h"],
			["Ġ", "i"],
			["Ġ", "j"],
			["Ġ", "k"],
			["Ġ", "l"],
			["Ġ", "m"],
			["Ġ", "n"],
			["Ġ", "o"],
			["Ġ", "p"],
			["Ġ", "r"],
			["Ġ", "s"],
			["Ġ", "t"],
			["Ġ", "u"],
			["Ġ", "v"],
			["Ġ", "w"],
			["Ġ", "x"],
			["Ġ", "y"],
			["Ġ", "z"],
			["Ġ", "Ã"],
			["ĠÃ", "¦"],
			["ĠÃ", "§"],
			["ĠÃ", "°"],
			["Ġ", "Å"],
			["ĠÅ", "ĭ"],
			["Ġ", "É"],
			["ĠÉ", "Ĳ"],
			["ĠÉ", "ĳ"],
			["ĠÉ", "Ķ"],
			["ĠÉ", "Ĺ"],
			["ĠÉ", "Ļ"],
			["ĠÉ", "ļ"],
			["ĠÉ", "Ľ"],
			["ĠÉ", "ľ"],
			["ĠÉ", "¡"],
			["ĠÉ", "£"],
			["ĠÉ", "ª"],
			["ĠÉ", "¬"],
			["ĠÉ", "²"],
			["ĠÉ", "¹"],
			["ĠÉ", "¾"],
			["Ġ", "Ê"],
			["ĠÊ", "ĥ"],
			["ĠÊ", "Ĭ"],
			["ĠÊ", "Į"],
			["ĠÊ", "Ĵ"],
			["ĠÊ", "Ķ"],
			["ĠÊ", "²"],
			["Ġ", "Ë"],
			["ĠË", "Ī"],
			["ĠË", "Į"],
			["ĠË", "Ĳ"],
			["Ġ", "Ì"],
			["ĠÌ", "ĥ"],
			["ĠÌ", "©"],
			["ĠÌ", "ª"],
			["Ġ", "Î"],
			["ĠÎ", "¸"],
			["Ġ", "á"],
			["Ġá", "µ"],
			["Ġáµ", "»"],
			["Ġ", "."],
			["Ġ", "?"],
			["Ġ", "!"],
			["Ġ", ","],
			["Ġ", ";"],
			["Ġ", ":"],
			["Ġ", "("],
			["Ġ", ")"],
			["Ġ", "["],
			["Ġ", "]"],
			["Ġ", "{"],
			["Ġ", "}"]
		]
	}
};
// src/text.ts
/** Pause (s) after a chunk, by boundary: paragraph, sentence, inside a sentence. */
const GAP_SILENCE = {
	para: .7,
	sentence: .5,
	minor: .3
};
const cpLen = (s) => {
	let n = 0;
	for (const _ of s) n++;
	return n;
};
const isSpace = (ch) => /^\s$/u.test(ch);
const hasLetter = (s) => /\p{L}/u.test(s);
const OPEN_TO_CLOSE = {
	"(": ")",
	"[": "]",
	"{": "}",
	"“": "”",
	"‘": "’",
	"«": "»",
	"‹": "›",
	"「": "」",
	"『": "』"
};
const OPENERS = new Set(Object.keys(OPEN_TO_CLOSE));
const CLOSERS = new Set(Object.values(OPEN_TO_CLOSE));
const SYMMETRIC_QUOTE = "\"";
const SENT_END_CHARS = /* @__PURE__ */ new Set(".!?…");
const TRAILING_CLOSE = /* @__PURE__ */ new Set([...CLOSERS, ..."\"'’”"]);
/** Cut at `.!?…` outside brackets and quotes; `balanced` is false when one never closes. */
function scanSentences(text, quoteAware) {
	const chars = Array.from(text);
	const sentences = [];
	const n = chars.length;
	let start = 0;
	let i = 0;
	let depth = 0;
	let inQuote = false;
	while (i < n) {
		const ch = chars[i];
		if (quoteAware && ch === SYMMETRIC_QUOTE) inQuote = !inQuote;
		else if (quoteAware && OPENERS.has(ch)) depth += 1;
		else if (quoteAware && CLOSERS.has(ch)) {
			if (depth) depth -= 1;
		} else if (SENT_END_CHARS.has(ch) && depth === 0 && !inQuote) {
			let j = i + 1;
			while (j < n && SENT_END_CHARS.has(chars[j])) j++;
			while (j < n && TRAILING_CLOSE.has(chars[j])) j++;
			if (j >= n || isSpace(chars[j])) {
				sentences.push(chars.slice(start, j).join(""));
				start = i = j;
				continue;
			}
			i = j;
			continue;
		}
		i++;
	}
	if (start < n) sentences.push(chars.slice(start).join(""));
	return [sentences.map((s) => s.trim()).filter(Boolean), depth === 0 && !inQuote];
}
function splitIntoSentences(text) {
	if (!text) return [];
	const [sentences, balanced] = scanSentences(text, true);
	return balanced ? sentences : scanSentences(text, false)[0];
}
const CONN_WORDS = new Set("và nhưng hoặc song rồi nên vì nếu khi để do bởi".split(" "));
const CONN_PAIRS = new Set([
	["sau", "khi"],
	["trước", "khi"],
	["trong", "khi"],
	["mỗi", "khi"],
	["đến", "khi"],
	["tới", "khi"],
	["cho", "nên"],
	["cho", "đến"],
	["bởi", "vì"],
	["nếu", "như"],
	["tuy", "nhiên"],
	["thế", "nhưng"],
	["vì", "vậy"],
	["vì", "thế"],
	["do", "đó"],
	["sau", "đó"]
].map(([a, b]) => `${a} ${b}`));
const isPair = (a, b) => CONN_PAIRS.has(`${a} ${b}`);
const CONN_STRIP = /* @__PURE__ */ new Set("\"'“”‘’()[]«»…");
const CHUNK_TAIL_SLACK = 15;
const NUMBER_WORDS = new Set("không một mốt hai ba bốn tư năm lăm sáu bảy tám chín mười mươi trăm nghìn ngàn triệu tỷ tỉ linh lẻ phẩy chấm".split(" "));
const RE_MINOR_PUNCT = /(?<=[,;:\-–—])\s+/u;
function connKey(token) {
	const chars = Array.from(token);
	let a = 0;
	let b = chars.length;
	while (a < b && CONN_STRIP.has(chars[a])) a++;
	while (b > a && CONN_STRIP.has(chars[b - 1])) b--;
	return chars.slice(a, b).join("").toLowerCase();
}
const tailSlack = (maxChars) => Math.min(CHUNK_TAIL_SLACK, Math.floor(maxChars / 8));
/** Would `addLen` more characters (after one space) still fit: under the cap, or short enough for the slack. */
function fits(curLen, addLen, maxChars) {
	const total = curLen ? curLen + 1 + addLen : addLen;
	const slack = tailSlack(maxChars);
	return total <= maxChars || addLen <= slack && total <= maxChars + slack;
}
function isNumberWord(token) {
	const key = connKey(token);
	return NUMBER_WORDS.has(key) || /^\p{Nd}+$/u.test(key);
}
/** Length of `words.slice(start, end).join(' ')`. */
function spanLen(words, start, end) {
	if (end <= start) return 0;
	let n = end - start - 1;
	for (let i = start; i < end; i++) n += cpLen(words[i]);
	return n;
}
/** A word `<en>…</en>` run counts as one token. */
const tokenizeKeepEn = (s) => s.match(/<en>[\s\S]*?<\/en>|\S+/giu) ?? [];
/** Where to cut `words` after `start`: closest to `target`, before a connective if possible. */
function balancedCut(words, start, target, maxChars, minLeft) {
	let bestNat = null;
	let bestPlain = null;
	let endCap = start + 1;
	for (let j = start + 1; j < words.length; j++) {
		const left = spanLen(words, start, j);
		if (left > maxChars) break;
		endCap = j;
		const key = connKey(words[j]);
		const prev = connKey(words[j - 1]);
		const nxt = j + 1 < words.length ? connKey(words[j + 1]) : "";
		const d = Math.abs(left - target);
		const insidePair = isPair(prev, key);
		if ((CONN_WORDS.has(key) || isPair(key, nxt)) && !CONN_WORDS.has(prev) && !insidePair && left >= minLeft && (bestNat === null || d < bestNat[0])) bestNat = [d, j];
		if (!insidePair && !(isNumberWord(words[j - 1]) && isNumberWord(words[j])) && (bestPlain === null || d < bestPlain[0])) bestPlain = [d, j];
	}
	if (bestNat !== null) return bestNat[1];
	if (bestPlain !== null) return bestPlain[1];
	let end = endCap;
	while (end > start + 1 && isPair(connKey(words[end - 1]), connKey(words[end]))) end--;
	return end;
}
/** Cut a part with no punctuation left into even pieces of ≤ `maxChars`. */
function splitLongPart(part, maxChars) {
	const words = tokenizeKeepEn(part);
	const minLeft = Math.floor(maxChars / 3);
	const pieces = [];
	let start = 0;
	while (start < words.length) {
		const rest = spanLen(words, start, words.length);
		if (rest <= maxChars) {
			pieces.push(words.slice(start).join(" "));
			break;
		}
		let full = start + 1;
		while (full < words.length && spanLen(words, start, full + 1) <= maxChars) full++;
		if (fits(spanLen(words, start, full), spanLen(words, full, words.length), maxChars)) {
			pieces.push(words.slice(start).join(" "));
			break;
		}
		const nPieces = Math.ceil(rest / maxChars);
		const end = balancedCut(words, start, rest / nPieces, maxChars, minLeft);
		pieces.push(words.slice(start, end).join(" "));
		start = end;
	}
	return pieces;
}
function packSentencesIntoChunks(sentences, maxChars = 256) {
	const finalChunks = [];
	let buffer = "";
	for (const raw of sentences) {
		const sentence = raw.trim();
		if (!sentence) continue;
		if (cpLen(sentence) > maxChars) {
			if (buffer) {
				finalChunks.push(buffer);
				buffer = "";
			}
			for (const p of sentence.split(RE_MINOR_PUNCT)) {
				const part = p.trim();
				if (!part) continue;
				if (fits(cpLen(buffer), cpLen(part), maxChars)) buffer = buffer ? `${buffer} ${part}` : part;
				else {
					if (buffer) finalChunks.push(buffer);
					buffer = part;
					if (cpLen(buffer) > maxChars) {
						const pieces = splitLongPart(buffer, maxChars);
						finalChunks.push(...pieces.slice(0, -1));
						buffer = pieces.length ? pieces[pieces.length - 1] : "";
					}
				}
			}
		} else if (buffer && !fits(cpLen(buffer), cpLen(sentence), maxChars)) {
			finalChunks.push(buffer);
			buffer = sentence;
		} else buffer = buffer ? `${buffer} ${sentence}` : sentence;
	}
	if (buffer) finalChunks.push(buffer);
	return finalChunks.map((c) => c.trim()).filter(Boolean);
}
/** The boundary after `chunk`: a sentence end (.!?) or a pause inside a sentence. */
function classifyGap(chunk) {
	const c = chunk.trimEnd();
	return c && ".!?".includes(c[c.length - 1]) ? "sentence" : "minor";
}
const EMOTION_TAG_TO_K = {
	chuckle: 1,
	"cười": 1,
	cuoi: 1,
	sigh: 2,
	"thở dài": 2,
	"tho dai": 2,
	"clear throat": 3,
	"hắng giọng": 3,
	"hang giong": 3
};
const EMOTION_SPLIT_RE = /(\[[^\]]+\]|<\|emotion_\d+\|>)/u;
const EMOTION_TOKEN_RE = /<\|emotion_\d+\|>/gu;
const ATTACHING_PUNCT = /* @__PURE__ */ new Set(".,!?;:…)]}\"'’”");
const hasCues = (text) => text.includes("[") || text.includes("<|emotion_");
/** A `[tag]` / `<|emotion_k|>` part as its `<|emotion_k|>` token, or null for any other bracket. */
function emotionTagToken(tag) {
	const t = tag.trim();
	if (t.startsWith("<|")) return t;
	const k = EMOTION_TAG_TO_K[t.slice(1, -1).trim().toLowerCase()];
	return k !== void 0 ? `<|emotion_${k}|>` : null;
}
function normalizeSentenceKeepCues(sentence, g2p) {
	if (!hasCues(sentence)) return g2p.normalize(sentence, false);
	const parts = [];
	sentence.split(EMOTION_SPLIT_RE).forEach((part, i) => {
		if (i % 2 === 1) parts.push(emotionTagToken(part) ?? part);
		else if (part.trim()) parts.push(g2p.normalize(part, false));
	});
	return parts.filter(Boolean).join(" ");
}
/** Raw text → paragraphs → normalized sentences (split first: normalization drops the quotes). */
function normalizedSentencesByPara(text, g2p, keepCues) {
	const out = [];
	for (const para of text.split(/[\r\n]+/u)) {
		if (!para.trim()) continue;
		const sentences = splitIntoSentences(para);
		if (!sentences.length) continue;
		out.push(sentences.map((s) => keepCues ? normalizeSentenceKeepCues(s, g2p) : g2p.normalize(s, false)));
	}
	return out;
}
const effectiveLen = (chunk) => cpLen(chunk.replace(EMOTION_TOKEN_RE, "").trim());
/** Join chunks shorter than `minChars` to a neighbour: a 1–2 word chunk alone makes the model babble. */
function mergeShortChunks(chunks, gaps, minChars) {
	chunks = [...chunks];
	gaps = [...gaps];
	while (chunks.length > 1) {
		const short = chunks.map((c, i) => [effectiveLen(c), i]).filter(([len]) => len < minChars);
		if (!short.length) break;
		const i = short.reduce((a, b) => b[0] < a[0] ? b : a)[1];
		let side = null;
		let best = null;
		const consider = (key, s) => {
			if (!best || key[0] > best[0] || key[0] === best[0] && key[1] > best[1]) {
				best = key;
				side = s;
			}
		};
		if (i < chunks.length - 1) consider([gaps[i] !== "para" ? 1 : 0, -cpLen(chunks[i + 1])], "R");
		if (i > 0) consider([gaps[i - 1] !== "para" ? 1 : 0, -cpLen(chunks[i - 1])], "L");
		if (side === "R") {
			chunks[i] = `${chunks[i]} ${chunks.splice(i + 1, 1)[0]}`;
			gaps.splice(i, 1);
		} else {
			chunks[i - 1] = `${chunks[i - 1]} ${chunks.splice(i, 1)[0]}`;
			gaps.splice(i - 1, 1);
		}
	}
	return [chunks, gaps];
}
/** `(chunks, gaps)`: `gaps[i]` is the boundary between `chunks[i]` and `chunks[i + 1]`. */
function normalizeToChunks(text, g2p, maxChars = 256, minChunkChars = 20) {
	if (!text) return [[], []];
	let chunks = [];
	let gaps = [];
	for (const sentences of normalizedSentencesByPara(text, g2p, hasCues(text))) {
		const paraChunks = packSentencesIntoChunks(sentences, maxChars);
		if (!paraChunks.length) continue;
		if (chunks.length) gaps.push("para");
		paraChunks.forEach((ch, j) => {
			if (j > 0) gaps.push("sentence");
			chunks.push(ch);
		});
	}
	chunks = chunks.map((c) => g2p.puncNorm(c));
	gaps = gaps.map((g, i) => g === "para" ? g : classifyGap(chunks[i]));
	return mergeShortChunks(chunks, gaps, minChunkChars);
}
function phonemize(text, g2p) {
	if (!hasCues(text)) return g2p.run(text, true);
	let out = "";
	text.split(EMOTION_SPLIT_RE).forEach((part, i) => {
		const token = i % 2 === 1 ? emotionTagToken(part) : null;
		if (token !== null) {
			out = out ? `${out} ${token}` : token;
			return;
		}
		const ph = part && part.trim() ? g2p.run(part, false) : "";
		if (!ph) return;
		if (!out) out = ph;
		else if (ATTACHING_PUNCT.has(ph[0])) out += ph;
		else out += ` ${ph}`;
	});
	return g2p.puncNorm(out);
}
const MAX_FRAMES_PER_PHONE = 2;
const FRAME_CAP_SLACK = 24;
const FRAME_MARKUP_RE = /<\|emotion_\d+\|>|<\/?en>/gu;
const SINGLE_WORD_MAX_FRAMES = 13;
const SYLLABLE_CAP_PER_EXTRA = 5;
const SYLLABLE_CAP_MAX_SYL = 4;
const SINGLE_WORD_MAX_PHONES = 24;
const IPA_VOWELS = /* @__PURE__ */ new Set("aeiouyæɐɑɒɔəɘɛɜɤɯɵøœʉʊʌɪɨɚɝᵻᵿ");
/** Estimated syllables in a sea-g2p phoneme string (a Vietnamese word is one). */
function syllableCount(phonemes) {
	const stripped = (phonemes || "").replace(FRAME_MARKUP_RE, "");
	let total = 0;
	for (const tok of stripped.split(/\s+/u).filter(Boolean)) {
		let groups = 0;
		let inV = false;
		let consonantSeen = true;
		for (const ch of tok) if (IPA_VOWELS.has(ch)) {
			if (!inV && consonantSeen) groups++;
			inV = true;
			consonantSeen = false;
		} else if ("ːˈˌ".includes(ch) || /^\p{Nd}$/u.test(ch)) {
			if ("ˈˌ".includes(ch) && groups > 0) {
				inV = false;
				consonantSeen = true;
			} else inV = false;
		} else {
			inV = false;
			consonantSeen = true;
		}
		if (hasLetter(tok)) total += Math.max(1, groups);
	}
	return total;
}
const isCueOnly = (phonemes) => (phonemes || "").includes("<|emotion_") && !hasLetter((phonemes || "").replace(FRAME_MARKUP_RE, ""));
/** Most audio frames a chunk with these phonemes can reasonably need (stops a short chunk babbling on). */
function maxExpectedFrames(phonemes) {
	const effLen = cpLen((phonemes || "").replace(FRAME_MARKUP_RE, ""));
	let cap = FRAME_CAP_SLACK + Math.ceil(MAX_FRAMES_PER_PHONE * effLen);
	if (isCueOnly(phonemes)) return Math.min(cap, SINGLE_WORD_MAX_FRAMES);
	if (!(phonemes || "").includes("<|emotion_")) {
		const syl = Math.max(1, syllableCount(phonemes));
		if (syl <= SYLLABLE_CAP_MAX_SYL && effLen <= SINGLE_WORD_MAX_PHONES * syl) cap = Math.min(cap, SINGLE_WORD_MAX_FRAMES + SYLLABLE_CAP_PER_EXTRA * (syl - 1));
	}
	return cap;
}
/** Silent samples at the start and end of `wav` (10 ms mean |x| windows under -45 dB). */
function edgeSilence(wav, sr) {
	const n = wav.length;
	const win = Math.max(1, Math.floor(.01 * sr));
	const nWin = Math.floor(n / win);
	if (nWin === 0) return [n, 0];
	const thresh = 10 ** (-45 / 20);
	let first = -1;
	let last = -1;
	for (let w = 0; w < nWin; w++) {
		let s = 0;
		for (let i = w * win, e = i + win; i < e; i++) s += Math.abs(wav[i]);
		if (s / win > thresh) {
			if (first < 0) first = w;
			last = w;
		}
	}
	if (first < 0) return [n, 0];
	return [first * win, n - (last + 1) * win];
}
/**
* Joins chunks with their pauses as the audio comes, piece by piece: what joining whole
* chunks with pausePadSamples gives, sent on as soon as it is known. A chunk's pieces wait
* only until its first sound (its leading silence sets the pause before it).
*/
var ChunkJoiner = class {
	sr;
	emit;
	prevTail = null;
	pause = 0;
	held = [];
	chunk = [];
	started = false;
	sent = 0;
	constructor(sr, emit) {
		this.sr = sr;
		this.emit = emit;
	}
	/** Samples sent so far. */
	get length() {
		return this.sent;
	}
	/** A chunk begins; `pauseS`: the pause wanted between the previous chunk and this one. */
	startChunk(pauseS) {
		this.pause = pauseS;
		this.held = [];
		this.chunk = [];
		this.started = false;
	}
	push(piece) {
		if (!piece.length) return;
		this.chunk.push(piece);
		if (this.started) this.send(piece);
		else {
			this.held.push(piece);
			this.tryStart(false);
		}
	}
	endChunk() {
		this.tryStart(true);
		if (!this.chunk.length) return;
		const wav = joinAudio(this.chunk);
		const [lead, tail] = edgeSilence(wav, this.sr);
		this.prevTail = lead === wav.length ? wav.length : tail;
		this.chunk = [];
	}
	tryStart(final) {
		if (this.started || !this.held.length) return;
		const head = joinAudio(this.held);
		const [lead] = edgeSilence(head, this.sr);
		if (lead === head.length && !final) return;
		if (this.prevTail !== null) {
			const pad = Math.max(0, Math.floor(this.pause * this.sr) - this.prevTail - lead);
			if (pad > 0) this.send(new Float32Array(pad));
		}
		this.send(head);
		this.held = [];
		this.started = true;
	}
	send(audio) {
		this.sent += audio.length;
		this.emit(audio);
	}
};
// src/tokenizer.ts
/** GPT-2's bytes_to_unicode: every byte as a printable character. */
function byteChars() {
	const bs = [];
	for (let b = 33; b <= 126; b++) bs.push(b);
	for (let b = 161; b <= 172; b++) bs.push(b);
	for (let b = 174; b <= 255; b++) bs.push(b);
	const cs = [...bs];
	let n = 0;
	for (let b = 0; b < 256; b++) if (!bs.includes(b)) {
		bs.push(b);
		cs.push(256 + n++);
	}
	const out = new Array(256);
	bs.forEach((b, i) => out[b] = String.fromCodePoint(cs[i]));
	return out;
}
const SPLIT = /'(?:[sS]|[tT]|[rR][eE]|[vV][eE]|[mM]|[lL][lL]|[dD])|[^\r\n\p{L}\p{N}]?\p{L}+|\p{N}| ?[^\s\p{L}\p{N}]+[\r\n]*|\s*[\r\n]+|\s+(?!\S)|\s+/gu;
var PhonemeTokenizer = class {
	vocab;
	ranks = /* @__PURE__ */ new Map();
	special;
	specialRe;
	unk;
	bytes = byteChars();
	encoder = new TextEncoder();
	cache = /* @__PURE__ */ new Map();
	constructor(json) {
		this.vocab = new Map(Object.entries(json.model.vocab));
		json.model.merges.forEach((m, i) => this.ranks.set(Array.isArray(m) ? `${m[0]} ${m[1]}` : m, i));
		this.special = new Map(json.added_tokens.map((t) => [t.content, t.id]));
		const escaped = [...this.special.keys()].sort((a, b) => b.length - a.length).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
		this.specialRe = escaped.length ? new RegExp(`(${escaped.join("|")})`, "u") : null;
		this.unk = json.model.unk_token != null ? this.vocab.get(json.model.unk_token) : void 0;
	}
	encode(text) {
		const ids = [];
		(this.specialRe ? text.split(this.specialRe) : [text]).forEach((part, i) => {
			if (!part) return;
			if (i % 2 === 1) ids.push(this.special.get(part));
			else for (const piece of this.pretokenize(part.normalize("NFC"))) ids.push(...this.bpe(piece));
		});
		return ids;
	}
	/** The split regex keeps matches and whatever lies between them. */
	*pretokenize(text) {
		let at = 0;
		for (const m of text.matchAll(SPLIT)) {
			if (m.index > at) yield text.slice(at, m.index);
			yield m[0];
			at = m.index + m[0].length;
		}
		if (at < text.length) yield text.slice(at);
	}
	bpe(piece) {
		const cached = this.cache.get(piece);
		if (cached) return cached;
		let word = Array.from(this.encoder.encode(piece), (b) => this.bytes[b]);
		while (word.length > 1) {
			let best = -1;
			let bestRank = Infinity;
			for (let i = 0; i < word.length - 1; i++) {
				const r = this.ranks.get(`${word[i]} ${word[i + 1]}`);
				if (r !== void 0 && r < bestRank) {
					bestRank = r;
					best = i;
				}
			}
			if (best < 0) break;
			const [a, b] = [word[best], word[best + 1]];
			const merged = [];
			for (let i = 0; i < word.length; i++) if (i < word.length - 1 && word[i] === a && word[i + 1] === b) {
				merged.push(a + b);
				i++;
			} else merged.push(word[i]);
			word = merged;
		}
		const ids = [];
		for (const sym of word) {
			const id = this.vocab.get(sym);
			if (id !== void 0) ids.push(id);
			else if (this.unk !== void 0) ids.push(this.unk);
		}
		if (this.cache.size < 4096) this.cache.set(piece, ids);
		return ids;
	}
};
// src/model.ts
/** The float32 arrays of an uncompressed .npz (numpy.savez), by name without ".npy". */
function readNpz(buf) {
	const view = new DataView(buf);
	const bytes = new Uint8Array(buf);
	const text = new TextDecoder();
	let eocd = buf.byteLength - 22;
	while (eocd >= 0 && view.getUint32(eocd, true) !== 101010256) eocd--;
	if (eocd < 0) throw new Error("npz: not a zip file");
	const count = view.getUint16(eocd + 10, true);
	let at = view.getUint32(eocd + 16, true);
	const out = /* @__PURE__ */ new Map();
	for (let n = 0; n < count; n++) {
		if (view.getUint32(at, true) !== 33639248) throw new Error("npz: bad central directory");
		const method = view.getUint16(at + 10, true);
		let size = view.getUint32(at + 20, true);
		const nameLen = view.getUint16(at + 28, true);
		const extraLen = view.getUint16(at + 30, true);
		const commentLen = view.getUint16(at + 32, true);
		let local = view.getUint32(at + 42, true);
		const name = text.decode(bytes.subarray(at + 46, at + 46 + nameLen));
		for (let e = at + 46 + nameLen, end = e + extraLen; e + 4 <= end;) {
			const id = view.getUint16(e, true);
			const len = view.getUint16(e + 2, true);
			if (id === 1) {
				let f = e + 4;
				if (view.getUint32(at + 24, true) === 4294967295) f += 8;
				if (size === 4294967295) {
					size = Number(view.getBigUint64(f, true));
					f += 8;
				}
				if (local === 4294967295) local = Number(view.getBigUint64(f, true));
			}
			e += 4 + len;
		}
		at += 46 + nameLen + extraLen + commentLen;
		if (method !== 0) throw new Error(`npz: ${name} is compressed`);
		const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
		out.set(name.replace(/\.npy$/, ""), readNpy(buf, start, size));
	}
	return out;
}
function readNpy(buf, start, size) {
	const view = new DataView(buf, start);
	const major = view.getUint8(6);
	const headerLen = major === 1 ? view.getUint16(8, true) : view.getUint32(8, true);
	const dataAt = (major === 1 ? 10 : 12) + headerLen;
	const header = new TextDecoder().decode(new Uint8Array(buf, start + dataAt - headerLen, headerLen));
	if (!/'descr':\s*'<f4'/.test(header) || /'fortran_order':\s*True/.test(header)) throw new Error(`npy: unsupported ${header}`);
	const shape = (/'shape':\s*\(([^)]*)\)/.exec(header)?.[1] ?? "").split(",").map((s) => s.trim()).filter(Boolean).map(Number);
	const offset = start + dataAt;
	const length = (size - dataAt) / 4;
	return {
		data: offset % 4 === 0 ? new Float32Array(buf, offset, length) : new Float32Array(buf.slice(offset, offset + length * 4)),
		shape
	};
}
/**
* Rows of an embedding table, as stored: float32, or int8 with a scale per row (a quarter of
* the memory, and of the reading for each frame's logits: simd.ts matvec8). The int8 rows'
* error (~46 dB SNR at the backbone's input) is well under the noise of the backbone's own
* int8 quantization of its input (~31 dB); the codes' sampling distributions move by 0.3%
* (median total variation).
*/
var EmbeddingRows = class EmbeddingRows {
	H;
	floats;
	int8;
	scales;
	sums;
	constructor(H, floats, int8, scales, sums = null) {
		this.H = H;
		this.floats = floats;
		this.int8 = int8;
		this.scales = scales;
		this.sums = sums;
	}
	static float(data, H) {
		return new EmbeddingRows(H, data, null, null);
	}
	/**
	* `data` (rows of H floats) as int8, each row by its largest magnitude / 127. With
	* `alloc32`, each row's sum of int8 values too (into an array from it).
	*/
	static int8(data, H, alloc8 = (n) => new Int8Array(n), alloc = (n) => new Float32Array(n), alloc32) {
		const rows = data.length / H;
		const q = alloc8(data.length);
		const scales = alloc(rows);
		const sums = alloc32?.(rows) ?? null;
		for (let r = 0; r < rows; r++) {
			let max = 0;
			for (let i = r * H; i < (r + 1) * H; i++) max = Math.max(max, Math.abs(data[i]));
			const scale = Math.fround(max / 127) || 1;
			scales[r] = scale;
			let sum = 0;
			for (let i = r * H; i < (r + 1) * H; i++) sum += q[i] = Math.round(data[i] / scale);
			if (sums) sums[r] = sum;
		}
		return new EmbeddingRows(H, null, q, scales, sums);
	}
	/** out[off…] += row r */
	add(r, out, off) {
		const { H } = this;
		if (this.floats) {
			for (let i = 0, b = r * H; i < H; i++) out[off + i] += this.floats[b + i];
			return;
		}
		const q = this.int8;
		const s = this.scales[r];
		for (let i = 0, b = r * H; i < H; i++) out[off + i] += q[b + i] * s;
	}
	/** out[off…] = row r */
	get(r, out, off = 0) {
		out.fill(0, off, off + this.H);
		this.add(r, out, off);
	}
};
/**
* The heads, each array copied into one from `alloc` (e.g. a SimdArena's), so the npz
* buffer can be let go; the audio table as int8 if `alloc8` is given (into arrays from it).
*/
function headsFromNpz(arrays, alloc = (n) => new Float32Array(n), alloc8, alloc32) {
	const get = (name) => {
		const a = arrays.get(name);
		if (!a) throw new Error(`heads: ${name} missing`);
		const copy = alloc(a.data.length);
		copy.set(a.data);
		return copy;
	};
	const audio = arrays.get("audio_emb");
	if (!audio) throw new Error("heads: audio_emb missing");
	const H = audio.shape[audio.shape.length - 1];
	return {
		textEmb: get("text_emb"),
		audioEmb: alloc8 ? EmbeddingRows.int8(audio.data, H, alloc8, alloc, alloc32) : EmbeddingRows.float(get("audio_emb"), H),
		xvecW: get("xvec_w"),
		xvecB: get("xvec_b"),
		lnW: get("xvec_ln_w"),
		lnB: get("xvec_ln_b"),
		lnEps: get("xvec_ln_eps")[0]
	};
}
/** The voice's anchor, added to every input row: LayerNorm(W · speaker_emb + b). */
function speakerAnchor(heads, speakerEmb) {
	const H = heads.xvecB.length;
	const D = speakerEmb.length;
	const v = new Float32Array(H);
	for (let i = 0; i < H; i++) {
		let s = heads.xvecB[i];
		for (let j = 0, o = i * D; j < D; j++) s += heads.xvecW[o + j] * speakerEmb[j];
		v[i] = s;
	}
	let mean = 0;
	for (let i = 0; i < H; i++) mean += v[i];
	mean /= H;
	let variance = 0;
	for (let i = 0; i < H; i++) variance += (v[i] - mean) ** 2;
	const inv = 1 / Math.sqrt(variance / H + heads.lnEps);
	for (let i = 0; i < H; i++) v[i] = (v[i] - mean) * inv * heads.lnW[i] + heads.lnB[i];
	return v;
}
/** Input rows: a text token plus, for audio slots, the sum of its 16 codes' embeddings. */
var Embedder = class {
	cfg;
	heads;
	anchor;
	H;
	constructor(cfg, heads, anchor) {
		this.cfg = cfg;
		this.heads = heads;
		this.anchor = anchor;
		this.H = cfg.hidden_size;
	}
	/** text_emb[text] + Σ audio_emb[ch][codes[ch]] (padding skipped) + anchor, at out[off]. */
	row(text, codes, out, off) {
		const { H } = this;
		const { textEmb, audioEmb } = this.heads;
		const tb = text * H;
		for (let i = 0; i < H; i++) out[off + i] = textEmb[tb + i] + this.anchor[i];
		if (!codes) return;
		const VA = this.cfg.audio_vocab_size;
		for (let ch = 0; ch < this.cfg.n_vq; ch++) {
			const code = codes[ch];
			if (code === this.cfg.audio_pad_token_id) continue;
			audioEmb.add(ch * VA + code, out, off);
		}
	}
	/** The prompt: [style, <start>, phonemes…, <end>] then the voice's reference frames. (T × H) */
	prompt(phonemeIds, refCodes) {
		const c = this.cfg;
		const textIds = [
			c.default_style_token_id,
			c.text_prompt_start_token_id,
			...phonemeIds,
			c.text_prompt_end_token_id
		];
		const length = textIds.length + refCodes.length;
		const data = new Float32Array(length * this.H);
		textIds.forEach((id, r) => this.row(id, null, data, r * this.H));
		refCodes.forEach((codes, r) => this.row(c.audio_ref_slot_token_id, codes, data, (textIds.length + r) * this.H));
		return {
			data,
			length
		};
	}
};
/** The server's defaults. */
const SAMPLING = {
	temperature: .8,
	topK: 25,
	topP: .95,
	repetitionPenalty: 1.2,
	repetitionWindow: 64
};
/** The codes one codebook used in the last `window` frames. */
var RepetitionWindow = class {
	window;
	seen = /* @__PURE__ */ new Map();
	order = [];
	constructor(window) {
		this.window = window;
	}
	add(code) {
		this.seen.set(code, (this.seen.get(code) ?? 0) + 1);
		if (this.window <= 0) return;
		this.order.push(code);
		if (this.order.length > this.window) {
			const old = this.order.shift();
			const n = this.seen.get(old);
			if (n <= 1) this.seen.delete(old);
			else this.seen.set(old, n - 1);
		}
	}
};
/**
* One code from `logits` (modified in place): repetition penalty on the codes in `history`,
* then temperature, top-k, top-p.
*/
function sample(logits, history, s, random = Math.random) {
	if (history && s.repetitionPenalty !== 1) for (const code of history.seen.keys()) {
		const l = logits[code];
		logits[code] = l < 0 ? l * s.repetitionPenalty : l / s.repetitionPenalty;
	}
	if (!(s.temperature > 0)) {
		let best = 0;
		for (let v = 1; v < logits.length; v++) if (logits[v] > logits[best]) best = v;
		return best;
	}
	const k = s.topK > 0 && s.topK < logits.length ? s.topK : logits.length;
	const idx = [];
	const val = [];
	for (let v = 0; v < logits.length; v++) {
		const x = logits[v];
		if (idx.length === k && x <= val[k - 1]) continue;
		let p = idx.length < k ? idx.length : k - 1;
		if (idx.length < k) {
			idx.push(v);
			val.push(x);
		}
		while (p > 0 && val[p - 1] < x) {
			val[p] = val[p - 1];
			idx[p] = idx[p - 1];
			p--;
		}
		val[p] = x;
		idx[p] = v;
	}
	const max = val[0] / s.temperature;
	const prob = val.map((x) => Math.exp(x / s.temperature - max));
	const sum = prob.reduce((a, b) => a + b, 0);
	let before = 0;
	let kept = 0;
	for (let i = 0; i < prob.length; i++) {
		const p = prob[i] / sum;
		prob[i] = s.topP < 1 && before >= s.topP ? 0 : p;
		before += p;
		kept += prob[i];
	}
	let r = random() * kept;
	for (let i = 0; i < prob.length; i++) {
		r -= prob[i];
		if (r < 0) return idx[i];
	}
	return idx[0];
}
// src/acoustic.ts
var AcousticDecoder = class AcousticDecoder {
	arena;
	pos;
	norms;
	qkvW;
	oW;
	guW;
	downW;
	heads;
	H;
	D;
	slots;
	/** Positions filled in the cache (this frame). */
	length = 0;
	x;
	h;
	qkv;
	attn;
	gu;
	m;
	keys;
	values;
	scores;
	constructor(arena, pos, norms, qkvW, oW, guW, downW, heads) {
		this.arena = arena;
		this.pos = pos;
		this.norms = norms;
		this.qkvW = qkvW;
		this.oW = oW;
		this.guW = guW;
		this.downW = downW;
		this.heads = heads;
		this.H = oW.n;
		this.D = this.H / heads;
		this.slots = pos.length / this.H;
		const ff = downW.k;
		this.x = arena.alloc(2 * this.H);
		this.h = arena.alloc(2 * this.H);
		this.qkv = arena.alloc(6 * this.H);
		this.attn = arena.alloc(2 * this.H);
		this.gu = arena.alloc(4 * ff);
		this.m = arena.alloc(2 * ff);
		this.keys = new Float32Array(this.slots * this.H);
		this.values = new Float32Array(this.slots * this.H);
		this.scores = new Float32Array(this.slots);
	}
	/** The decoder of vieneu_acoustic_cached.onnx (its bytes). */
	static load(model, heads) {
		const tensors = readTensors(model);
		const nodes = readNodes(model);
		const get = (name) => {
			const t = tensors.get(name);
			if (!t) throw new Error(`acoustic: ${name} missing`);
			return t;
		};
		const weightOf = (module) => {
			const node = nodes.find((n) => n.op === "MatMulInteger" && n.outputs[0].includes(`/${module}/`));
			if (!node) throw new Error(`acoustic: no ${module} MatMul`);
			const w = get(node.inputs[1]);
			if (int8s(get(node.inputs[3])).some((z) => z !== 0)) throw new Error(`acoustic: ${module} has a zero point`);
			return {
				w: int8s(w),
				k: w.dims[0],
				n: w.dims[1],
				scale: floats(get(node.inputs[1].replace(/_quantized$/, "_scale")))
			};
		};
		const qkv = weightOf("qkv");
		const o = weightOf("o_proj");
		const gate = weightOf("ff_gate");
		const up = weightOf("ff_up");
		const down = weightOf("ff_down");
		const H = o.n;
		const gathered = new Set(nodes.filter((n) => n.op === "Gather").map((n) => n.inputs[0]));
		const posName = [...tensors].find(([name, t]) => gathered.has(name) && t.dims.length === 2 && t.dims[1] === H)?.[0];
		if (!posName) throw new Error("acoustic: no position embedding");
		const ff = gate.n;
		const scales = 2 * (qkv.n + o.n + 2 * ff + down.n);
		const scratch = 2 * H + 2 * H + 6 * H + 2 * H + 4 * ff + 2 * ff;
		const arena = new SimdArena(qkv.k * qkv.n + o.k * o.n + gate.k * 2 * ff + down.k * down.n + (scales + scratch) * 4 + 256, {
			maxK: Math.max(H, ff),
			maxN: Math.max(qkv.n, 2 * ff),
			kernel: int8KernelFor([
				qkv,
				o,
				gate,
				up,
				down
			].map((m) => m.w))
		});
		return new AcousticDecoder(arena, floats(get(posName)), {
			n1: floats(get("c.layers.0.norm1.weight")),
			q: floats(get("c.layers.0.attn.q_norm.weight")),
			k: floats(get("c.layers.0.attn.k_norm.weight")),
			n2: floats(get("c.layers.0.norm2.weight")),
			final: floats(get("c.final_norm.weight"))
		}, packLinear(arena, [qkv]), packLinear(arena, [o]), packLinear(arena, [gate, up]), packLinear(arena, [down]), heads);
	}
	/** A new frame: an empty cache. */
	reset() {
		this.length = 0;
	}
	/**
	* The next `rows` tokens of the frame (1 or 2; `tokens`: rows × H) at the next positions:
	* their hidden states (rows × H) into `out`.
	*/
	run(tokens, rows, out) {
		const { H, D, heads, x, h, qkv, attn, gu, m, arena } = this;
		const start = this.length;
		if (rows < 1 || rows > 2 || start + rows > this.slots) throw new Error("acoustic: too many tokens");
		for (let r = 0; r < rows; r++) for (let i = 0; i < H; i++) x[r * H + i] = f(tokens[r * H + i] + this.pos[(start + r) * H + i]);
		for (let r = 0; r < rows; r++) rmsNorm(x, r * H, H, this.norms.n1, h, r * H);
		int8Linear(arena, this.qkvW, h, rows, qkv);
		const s = f(Math.sqrt(f(1 / f(Math.sqrt(D)))));
		for (let r = 0; r < rows; r++) {
			const p = start + r;
			for (let hd = 0; hd < heads; hd++) {
				const q = r * 3 * H + hd * D;
				rmsNorm(qkv, q, D, this.norms.q, qkv, q);
				rmsNorm(qkv, q + H, D, this.norms.k, this.keys, p * H + hd * D);
				for (let d = 0; d < D; d++) {
					qkv[q + d] = f(qkv[q + d] * s);
					this.keys[p * H + hd * D + d] = f(this.keys[p * H + hd * D + d] * s);
					this.values[p * H + hd * D + d] = qkv[q + 2 * H + d];
				}
			}
		}
		for (let r = 0; r < rows; r++) {
			const seen = start + r + 1;
			for (let hd = 0; hd < heads; hd++) {
				const q = r * 3 * H + hd * D;
				let max = -Infinity;
				for (let j = 0; j < seen; j++) {
					let dot = 0;
					for (let d = 0; d < D; d++) dot += qkv[q + d] * this.keys[j * H + hd * D + d];
					this.scores[j] = f(dot);
					if (this.scores[j] > max) max = this.scores[j];
				}
				let sum = 0;
				for (let j = 0; j < seen; j++) sum += this.scores[j] = f(Math.exp(this.scores[j] - max));
				for (let d = 0; d < D; d++) {
					let v = 0;
					for (let j = 0; j < seen; j++) v += f(this.scores[j] / sum) * this.values[j * H + hd * D + d];
					attn[r * H + hd * D + d] = f(v);
				}
			}
		}
		int8Linear(arena, this.oW, attn, rows, h);
		for (let i = 0; i < rows * H; i++) x[i] = f(x[i] + h[i]);
		for (let r = 0; r < rows; r++) rmsNorm(x, r * H, H, this.norms.n2, h, r * H);
		const ff = this.downW.k;
		int8Linear(arena, this.guW, h, rows, gu);
		for (let r = 0; r < rows; r++) arena.siluMul(gu.subarray(r * 2 * ff), ff, m.subarray(r * ff));
		int8Linear(arena, this.downW, m, rows, h);
		for (let i = 0; i < rows * H; i++) x[i] = f(x[i] + h[i]);
		for (let r = 0; r < rows; r++) rmsNorm(x, r * H, H, this.norms.final, out, r * H);
		this.length = start + rows;
	}
};
// src/worker.ts
const post = (msg, transfer = []) => self.postMessage(msg, transfer);
const SAMPLE_RATE = 48e3;
/** Audio frames a second. */
const FRAME_RATE = 12.5;
/** About the slowest the voices speak (syllables a second), for an estimate of a sentence's length. */
const SYLLABLES_PER_SECOND = 4;
/** The server's cap on frames per chunk (24 s). */
const MAX_FRAMES = 300;
/**
* Frames decoded by the codec at once (0.8 s of audio). The server streams up to 25; the
* audio is the same, and each call's working memory grows with it (~60 MB more at 25).
*/
const CODEC_GROUP = 10;
/** A chunk's first group: smaller, for its first audio sooner (the codec's per-frame cost is the same). */
const FIRST_GROUP = 4;
const presets = presets$1;
const tokenizer = new PhonemeTokenizer(tokenizer_default);
let settings = { cacheName: null };
function configure(c) {
	settings = c;
	if (c.int8Kernel) useInt8Kernel(c.int8Kernel);
	else useRelaxedSimd(c.relaxedSimd !== false);
}
/**
* Whether the prefill gets a worker of its own, reading the next chunk while this one is
* generated: a second copy of the backbone (~130 MB). Not where the browser says the device
* has under 4 GB (Chrome tells; Safari and Firefox do not).
*/
function prefillInWorker() {
	if (settings.prefillWorker !== void 0) return settings.prefillWorker;
	const memory = navigator.deviceMemory;
	return memory === void 0 || memory >= 4;
}
/**
* Threads for the prefill's matrix products, if the page is cross-origin isolated (else one):
* up to 4, leaving one core for the generation (and the codec's).
*/
const threadsForPrefill = () => globalThis.crossOriginIsolated ? Math.max(1, settings.threads ?? Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
const spawnHelper = () => new Worker(new URL("./helper.js", import.meta.url), { type: "module" });
const BACKBONE = {
	layers: config_default.num_hidden_layers,
	heads: config_default.num_attention_heads,
	kvHeads: config_default.num_key_value_heads,
	headDim: config_default.head_dim,
	maxPositions: config_default.max_position_embeddings
};
/** A model file, at the URL the page chose for it if any. */
const fileFor = (name) => ({
	...MODEL_FILES[name],
	url: settings.files?.[name] ?? MODEL_FILES[name].url
});
var Cancelled = class extends Error {};
/** Progress over every file, posted at most a few times a second. */
var Progress = class {
	loaded = 0;
	last = 0;
	total = Object.values(MODEL_FILES).reduce((n, f) => n + f.size, 0);
	add(bytes) {
		this.loaded += bytes;
		const now = performance.now();
		if (now - this.last < 200 && this.loaded < this.total) return;
		this.last = now;
		post({
			type: "progress",
			loaded: Math.min(this.loaded, this.total),
			total: this.total
		});
	}
};
async function openCache() {
	if (!settings.cacheName) return null;
	try {
		return await caches.open(settings.cacheName);
	} catch {
		return null;
	}
}
async function download(file, cache, progress) {
	const hit = await cache?.match(file.url).catch(() => void 0);
	if (hit) {
		const buf = await hit.arrayBuffer();
		if (buf.byteLength === file.size) {
			progress.add(file.size);
			return buf;
		}
	}
	const res = await fetch(file.url);
	if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} khi tải ${file.url.split("/").pop()}`);
	cache?.put(file.url, res.clone()).catch(() => void 0);
	let out = new Uint8Array(file.size);
	let at = 0;
	const reader = res.body.getReader();
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		if (at + value.length > out.length) {
			const grown = new Uint8Array(Math.max(out.length * 2, at + value.length));
			grown.set(out.subarray(0, at));
			out = grown;
		}
		out.set(value, at);
		at += value.length;
		progress.add(value.length);
	}
	const buf = at === out.length ? out.buffer : out.buffer.slice(0, at);
	if (at !== file.size) throw new Error(`Tải ${file.url.split("/").pop()} không trọn vẹn (${at}/${file.size} byte)`);
	return buf;
}
let model = null;
/**
* The heads, copied into WebAssembly memory for SIMD matvec (the npz buffer can go): the
* audio table as int8 (12.6 MB rather than 50; model.ts EmbeddingRows), the rest as is.
*/
function loadHeads(npz) {
	const arrays = readNpz(npz);
	const bytes = [...arrays].reduce((n, [name, a]) => n + (name === "audio_emb" ? a.data.length + a.data.length / config_default.hidden_size * 8 + 48 : a.data.length * 4 + 16), 0);
	const arena = new SimdArena(bytes, {
		h: config_default.hidden_size,
		maxRows: Math.max(config_default.audio_vocab_size, config_default.text_vocab_size)
	});
	return {
		heads: headsFromNpz(arrays, (n) => arena.alloc(n), (n) => arena.allocInt8(n), (n) => arena.allocInt32(n)),
		arena
	};
}
function loadModel() {
	model ??= (async () => {
		const cache = await openCache();
		const progress = new Progress();
		const get = (name) => download(fileFor(name), cache, progress);
		await __wbg_init();
		const sea = new SeaG2p(new Uint8Array(await get("dictionary")));
		const g2p = {
			normalize: (text, punc) => sea.normalize(text, punc),
			run: (text, punc) => sea.run(text, punc),
			puncNorm: (text) => puncNorm(text)
		};
		const { heads, arena } = loadHeads(await get("heads"));
		const prefillGraph = await get("prefill");
		const weights = await get("backbone");
		const inWorker = typeof Worker !== "undefined" && prefillInWorker();
		const threads = typeof Worker !== "undefined" ? threadsForPrefill() : 1;
		const local = {
			...BACKBONE,
			shared: threads > 1
		};
		let backbone = BackboneDecoder.load(new Uint8Array(prefillGraph), new Uint8Array(weights), inWorker ? {
			...BACKBONE,
			prefillRows: 0
		} : local);
		const acoustic = AcousticDecoder.load(new Uint8Array(await get("acoustic")), config_default.local_num_attention_heads);
		const spec = JSON.parse(new TextDecoder().decode(await get("codecMeta"))).streaming_decode;
		const died = () => model = null;
		const inPlace = (what, err) => console.warn(`vieneu-tts-web: the ${what} runs in the model's worker (${err instanceof Error ? err.message : String(err)})`);
		const startPrefill = async () => {
			if (inWorker) try {
				const worker = new Worker(new URL("./prefill-worker.js", import.meta.url), { type: "module" });
				return await PrefillWorker.start(worker, {
					graph: prefillGraph,
					data: weights,
					shape: BACKBONE,
					threads,
					kernel: defaultInt8Kernel()
				}, died);
			} catch (err) {
				inPlace("prefill", err);
				backbone = BackboneDecoder.load(new Uint8Array(await get("prefill")), new Uint8Array(await get("backbone")), local);
			}
			return new LocalPrefill(backbone, yieldToEvents, await prefillThreads(backbone, threads, spawnHelper));
		};
		const startCodec = async () => {
			if (typeof Worker !== "undefined") try {
				const worker = new Worker(new URL("./codec-worker.js", import.meta.url), { type: "module" });
				return await CodecWorker.start(worker, {
					model: await get("codec"),
					data: await get("codecData"),
					spec,
					maxFrames: CODEC_GROUP,
					kernel: defaultInt8Kernel()
				}, died);
			} catch (err) {
				inPlace("codec", err);
			}
			return new LocalCodec(MossDecoder.load(new Uint8Array(await get("codec")), new Uint8Array(await get("codecData")), spec, CODEC_GROUP));
		};
		const [prefill, codec] = await Promise.allSettled([startPrefill(), startCodec()]);
		if (prefill.status === "rejected" || codec.status === "rejected") {
			for (const r of [prefill, codec]) if (r.status === "fulfilled") r.value.dispose();
			throw prefill.status === "rejected" ? prefill.reason : codec.reason;
		}
		post({ type: "ready" });
		return {
			g2p,
			heads,
			arena,
			prefill: prefill.value,
			backbone,
			acoustic,
			codec: codec.value
		};
	})().catch((err) => {
		model = null;
		const message = err instanceof Error ? err.message : String(err);
		const hint = /out of memory/i.test(message) ? "Không đủ bộ nhớ để khởi động model (đóng bớt tab, hoặc đóng hẳn trình duyệt rồi mở lại). " : "";
		post({
			type: "load-error",
			message: hint + message
		});
		throw err;
	});
	return model;
}
const voiceCache = /* @__PURE__ */ new Map();
function voiceFor(m, name) {
	const id = presets[name] ? name : default_voice;
	let v = voiceCache.get(id);
	if (!v) {
		const preset = presets[id];
		v = {
			embedder: new Embedder(config_default, m.heads, speakerAnchor(m.heads, preset.speaker_emb)),
			codes: preset.codes
		};
		voiceCache.set(id, v);
	}
	return v;
}
const H = config_default.hidden_size;
const NVQ = config_default.n_vq;
const VA = config_default.audio_vocab_size;
/** Where a sentence's time goes: a stopwatch adding each lap to one of SpeechStats' totals. */
var Laps = class {
	stats = {
		ms: 0,
		idleMs: 0,
		firstAudioMs: 0,
		frames: 0,
		maxFrames: 0,
		prefillMs: 0,
		prefillWorkMs: 0,
		acousticMs: 0,
		logitsMs: 0,
		backboneMs: 0,
		codecMs: 0
	};
	start = performance.now();
	last = this.start;
	lap(key) {
		const now = performance.now();
		this.stats[key] += now - this.last;
		this.last = now;
	}
	/** Starts the next lap without counting this one (the codec's time is counted apart). */
	skip() {
		this.last = performance.now();
	}
	audio() {
		this.stats.firstAudioMs ||= performance.now() - this.start;
	}
	done() {
		this.stats.ms = performance.now() - this.start;
		return this.stats;
	}
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/**
* The work between a chunk's last frame and the next chunk's first audio, in seconds (its
* prompt read, if that is done here; its first frames; their decoding), as last measured: a
* sentence generated in step with its playback keeps this in hand on top of its lead, so
* that the lead is still there when the next chunk's audio comes.
*/
let chunkGap = 0;
/**
* A sentence generated in step with its playback (Request.lead). Speech plays in real time
* from its first piece of audio, so frames further than the lead ahead of that are not
* needed yet. Generating them at once keeps the cores at full speed for audio that plays
* much later, or never if the listener stops; waiting, a frame at a time, spreads the same
* work over the time the speech takes to play: on a phone the cores stay cooler, and the
* work costs less energy (measured: ~15% less in Chrome on an M4, in bursts of seconds
* nothing less). A device slower than speech never gets ahead, and never waits.
*/
var Pace = class {
	lead;
	/** performance.now() of the sentence's first audio: where its playback starts. */
	from = 0;
	/** Seconds of speech generated so far: frames, and the pauses between chunks. */
	generated = 0;
	/** Time waited, ms (SpeechStats.idleMs). */
	idleMs = 0;
	constructor(lead) {
		this.lead = lead;
	}
	/** A piece of audio went out. */
	heard() {
		this.from ||= performance.now();
	}
	/** `seconds` more of speech are generated. */
	add(seconds) {
		this.generated += seconds;
	}
	/** Waits while the next frame would be further ahead than wanted; true if it waited. */
	async wait(check) {
		const ahead = () => (this.generated - this.lead - chunkGap) * 1e3 - (performance.now() - this.from);
		if (!this.from || ahead() <= 0) return false;
		const t = performance.now();
		try {
			for (let ms = ahead(); ms > 0; ms = ahead()) {
				await sleep(Math.min(ms, 200));
				check();
			}
		} finally {
			this.idleMs += performance.now() - t;
		}
		return true;
	}
};
/** Each chunk's audio is a stream of the codec's: decoded from a fresh state. */
let codecStreams = 0;
/**
* A sentence's audio, in order: the codec's results and the joiner's chunk boundaries, each
* run once the ones before it have. The codec in its own worker decodes behind the
* generation, which goes on meanwhile, to the next chunk too.
*/
var AudioQueue = class {
	chain = Promise.resolve();
	/** Decodes asked and not back yet. */
	outstanding = 0;
	/** `step` once all before it have run. */
	then(step) {
		this.chain = this.chain.then(step);
		this.chain.catch(() => void 0);
	}
	/** A decode asked of the codec: its audio goes to `onAudio` in turn. */
	decoded(result, onAudio) {
		this.outstanding++;
		result.catch(() => void 0);
		this.then(async () => {
			const d = await result;
			this.outstanding--;
			onAudio(d);
		});
	}
	/** Everything queued so far has run (rejects if a step failed). */
	done() {
		return this.chain;
	}
};
/** Lets queued events (the codec worker's audio) be handled: the frame loop never waits otherwise. */
const yieldChannel = new MessageChannel();
const yielded = [];
yieldChannel.port1.onmessage = () => yielded.shift()?.();
const yieldToEvents = () => new Promise((resolve) => {
	yielded.push(resolve);
	yieldChannel.port2.postMessage(null);
});
/** Audio of one chunk from its prompt `p`, handed to `onAudio` as it is decoded. */
async function generate(m, voice, p, check, laps, queue, onAudio, pace) {
	const { embedder } = voice;
	const { maxFrames } = p;
	const pre = await p.prefilled.catch((err) => {
		check();
		throw err;
	});
	check();
	if (pre.keys && pre.values) m.backbone.start(pre.keys, pre.values, pre.length);
	const h = pre.hidden;
	laps.stats.prefillWorkMs += pre.ms;
	laps.lap("prefillMs");
	const hist = Array.from({ length: NVQ }, () => new RepetitionWindow(SAMPLING.repetitionWindow));
	const logits = new Float32Array(VA);
	const textLogits = new Float32Array(config_default.text_vocab_size);
	const sgs = config_default.speech_generation_start_token_id;
	const startEmb = m.heads.textEmb.subarray(sgs * H, (sgs + 1) * H);
	const tok = new Float32Array(2 * H);
	const hid = new Float32Array(2 * H);
	const slot = new Float32Array(H);
	const code = new Float32Array(H);
	const stream = ++codecStreams;
	let pending = [];
	let groups = 0;
	const decodePending = async () => {
		queue.decoded(m.codec.decode(stream, Int32Array.from(pending.flat())), ({ audio, ms }) => {
			laps.stats.codecMs += ms;
			onAudio(audio);
		});
		pending = [];
		groups++;
		if (!m.codec.parallel) {
			await queue.done();
			laps.skip();
		}
	};
	for (let f = 0; f < maxFrames; f++) {
		check();
		if (pace && await pace.wait(check)) laps.skip();
		if (queue.outstanding) await yieldToEvents();
		tok.set(h, 0);
		tok.set(startEmb, H);
		m.acoustic.reset();
		m.acoustic.run(tok, 2, hid);
		laps.lap("acousticMs");
		const slot0 = hid.slice(0, H);
		const codes = new Array(NVQ);
		m.arena.matvec8(m.heads.audioEmb, 0, VA, H, hid, H, logits);
		codes[0] = sample(logits, hist[0], SAMPLING);
		hist[0].add(codes[0]);
		laps.lap("logitsMs");
		for (let ch = 1; ch < NVQ; ch++) {
			const e = (ch - 1) * VA + codes[ch - 1];
			m.heads.audioEmb.get(e, code);
			m.acoustic.run(code, 1, hid);
			laps.lap("acousticMs");
			m.arena.matvec8(m.heads.audioEmb, ch * VA, VA, H, hid, 0, logits);
			codes[ch] = sample(logits, hist[ch], SAMPLING);
			hist[ch].add(codes[ch]);
			laps.lap("logitsMs");
		}
		m.arena.matvec(m.heads.textEmb, 0, config_default.text_vocab_size, H, slot0, 0, textLogits);
		let best = 0;
		for (let v = 1; v < textLogits.length; v++) if (textLogits[v] > textLogits[best]) best = v;
		const eos = best === config_default.speech_generation_end_token_id;
		pending.push(codes);
		laps.stats.frames++;
		pace?.add(1 / FRAME_RATE);
		laps.lap("logitsMs");
		if (!eos) {
			embedder.row(sgs, codes, slot, 0);
			m.backbone.step(slot, h);
			laps.lap("backboneMs");
		}
		if (pending.length >= (groups ? CODEC_GROUP : FIRST_GROUP) || eos) await decodePending();
		if (eos) break;
	}
	if (pending.length) await decodePending();
}
/**
* A sentence, like the server's /v1/audio/speech: chunks joined by their pauses, handed to
* `emit` piece by piece (~0.8 s each) as they are generated. `estimate` gets its likely and
* longest length first, in seconds. With `pace`, in step with its playback.
*/
async function speak(m, text, voiceName, check, laps, emit, estimate, pace) {
	const voice = voiceFor(m, voiceName);
	const [chunks, gaps] = normalizeToChunks(text, m.g2p);
	const joiner = new ChunkJoiner(SAMPLE_RATE, emit);
	const queue = new AudioQueue();
	const parts = chunks.flatMap((chunk, i) => {
		const phonemes = phonemize(chunk, m.g2p);
		const ids = tokenizer.encode(phonemes);
		const maxFrames = Math.min(MAX_FRAMES, maxExpectedFrames(phonemes));
		return ids.length ? [{
			ids,
			pause: GAP_SILENCE[gaps[i - 1] ?? "sentence"],
			maxFrames,
			syllables: syllableCount(phonemes)
		}] : [];
	});
	laps.stats.maxFrames = parts.reduce((n, p) => n + p.maxFrames, 0);
	const pauses = parts.reduce((s, p, i) => s + (i ? p.pause : 0), 0);
	estimate(pauses + parts.reduce((s, p) => s + Math.min(p.maxFrames / FRAME_RATE, p.syllables / SYLLABLES_PER_SECOND), 0), pauses + laps.stats.maxFrames / FRAME_RATE);
	let at = 0;
	/** The next chunk's prompt, given to the prefill. */
	const nextPrompt = () => {
		const part = parts[at++];
		if (!part) return null;
		const prompt = voice.embedder.prompt(part.ids, voice.codes);
		const prefilled = m.prefill.run(prompt.data, prompt.length);
		prefilled.catch(() => void 0);
		return {
			prefilled,
			pause: part.pause,
			maxFrames: part.maxFrames
		};
	};
	const started = performance.now();
	/** When the chunk before was generated, and the time waited for the playback by then (0: no chunk before). */
	let generatedAt = 0;
	let idleThen = 0;
	let next = nextPrompt();
	while (next) {
		const p = next;
		const [since, idle, between] = [
			generatedAt || started,
			idleThen,
			generatedAt > 0
		];
		let heard = false;
		const onAudio = (audio) => {
			if (!heard && (between || !chunkGap)) chunkGap = (performance.now() - since - ((pace?.idleMs ?? 0) - idle)) / 1e3;
			heard = true;
			joiner.push(audio);
		};
		queue.then(() => joiner.startChunk(p.pause));
		if (generatedAt) pace?.add(p.pause);
		if (m.prefill.parallel) next = nextPrompt();
		await generate(m, voice, p, check, laps, queue, onAudio, pace);
		generatedAt = performance.now();
		idleThen = pace?.idleMs ?? 0;
		if (!m.prefill.parallel) next = nextPrompt();
		queue.then(() => joiner.endChunk());
	}
	await queue.done();
	laps.skip();
	if (!joiner.length) emit(new Float32Array(SAMPLE_RATE / 5));
}
const queue = [];
let current = null;
let currentCancelled = false;
self.onmessage = (e) => {
	const msg = e.data;
	if (msg.type === "init") return configure(msg.config);
	if (msg.type === "load") return void loadModel().catch(() => void 0);
	if (msg.type === "cancel") {
		const i = queue.findIndex((r) => r.id === msg.id);
		if (i >= 0) queue.splice(i, 1);
		if (current?.id === msg.id) {
			currentCancelled = true;
			model?.then((m) => m.prefill.cancel()).catch(() => void 0);
		}
		return;
	}
	queue.push(msg);
	drain();
};
async function drain() {
	if (current) return;
	while (queue.length) {
		const req = current = queue.shift();
		currentCancelled = false;
		const check = () => {
			if (currentCancelled) throw new Cancelled();
		};
		try {
			const m = await loadModel();
			check();
			const laps = new Laps();
			const pace = req.lead !== void 0 && req.lead >= 0 ? new Pace(req.lead) : null;
			try {
				await speak(m, req.text, req.voice, check, laps, (audio) => {
					laps.audio();
					pace?.heard();
					post({
						type: "audio",
						id: req.id,
						audio
					});
				}, (seconds, maxSeconds) => post({
					type: "estimate",
					id: req.id,
					seconds,
					maxSeconds,
					lead: pace?.lead
				}), pace);
			} catch (err) {
				m.prefill.cancel();
				throw err;
			}
			laps.stats.idleMs = pace?.idleMs ?? 0;
			post({
				type: "done",
				id: req.id,
				sampleRate: SAMPLE_RATE,
				stats: laps.done()
			});
		} catch (err) {
			if (!(err instanceof Cancelled)) post({
				type: "error",
				id: req.id,
				message: err instanceof Error ? err.message : String(err)
			});
		}
	}
	current = null;
}
