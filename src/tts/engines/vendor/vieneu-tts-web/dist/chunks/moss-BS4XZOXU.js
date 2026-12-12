import { n as readTensors, t as readNodes } from "./onnx-Bf0iEOd_.js";
import { t as SimdArena } from "./simd-D_8bx_ja.js";
// src/codec.ts
/** The codec in this worker. */
var LocalCodec = class {
	decoder;
	parallel = false;
	current = NaN;
	constructor(decoder) {
		this.decoder = decoder;
	}
	decode(stream, codes) {
		try {
			if (stream !== this.current) {
				this.current = stream;
				this.decoder.reset();
			}
			const t = performance.now();
			const audio = this.decoder.decode(codes);
			return Promise.resolve({
				audio,
				ms: performance.now() - t
			});
		} catch (err) {
			return Promise.reject(err instanceof Error ? err : new Error(String(err)));
		}
	}
	dispose() {}
};
/** The codec in a worker of its own. */
var CodecWorker = class CodecWorker {
	worker;
	parallel = true;
	next = 1;
	waiting = /* @__PURE__ */ new Map();
	broken = null;
	constructor(worker) {
		this.worker = worker;
	}
	/**
	* Starts `worker` (codec-worker.ts) with the codec's files (handed over, not copied).
	* `onBroken`: the worker died later (e.g. out of memory). The caller makes the worker:
	* its URL is relative to the caller's module.
	*/
	static start(worker, init, onBroken) {
		const codec = new CodecWorker(worker);
		return new Promise((resolve, reject) => {
			let started = false;
			worker.onmessage = (e) => {
				const msg = e.data;
				if (msg.type === "ready") {
					started = true;
					return resolve(codec);
				}
				if (msg.type === "init-error") {
					worker.terminate();
					return reject(new Error(msg.message));
				}
				const job = codec.waiting.get(msg.id);
				if (!job) return;
				codec.waiting.delete(msg.id);
				if (msg.type === "audio") job.resolve({
					audio: msg.audio,
					ms: msg.ms
				});
				else job.reject(new Error(msg.message));
			};
			worker.onerror = (e) => {
				e.preventDefault();
				const err = new Error(e.message || "codec worker failed");
				codec.broken = err;
				for (const job of codec.waiting.values()) job.reject(err);
				codec.waiting.clear();
				worker.terminate();
				if (started) onBroken(err);
				else reject(err);
			};
			const msg = {
				type: "init",
				...init
			};
			worker.postMessage(msg, [init.model, init.data]);
		});
	}
	decode(stream, codes) {
		if (this.broken) return Promise.reject(this.broken);
		const id = this.next++;
		return new Promise((resolve, reject) => {
			this.waiting.set(id, {
				resolve,
				reject
			});
			const msg = {
				type: "decode",
				id,
				stream,
				codes
			};
			this.worker.postMessage(msg, [codes.buffer]);
		});
	}
	dispose() {
		this.worker.terminate();
	}
};
// src/moss.ts
const f = Math.fround;
const HEADS = 4;
const HEAD = 64;
const DIM = 256;
const FF = 1024;
const LN_EPS = 1e-5;
/** New positions whose attention is computed at once (a multiple of 4): their scores stay in the cache. */
const ATTENTION_ROWS = 16;
const roundUp = (n, m) => Math.ceil(n / m) * m;
var MossDecoder = class MossDecoder {
	arena;
	stages;
	maxFrames;
	codebooks;
	quantProj;
	quantBias;
	outProj;
	outBias;
	z;
	x;
	h;
	a;
	qkv;
	scores;
	attn;
	ff;
	out;
	cos;
	sin;
	constructor(arena, stages, maxFrames, parts) {
		this.arena = arena;
		this.stages = stages;
		this.maxFrames = maxFrames;
		this.codebooks = parts.codebooks;
		this.quantProj = parts.quantProj;
		this.quantBias = parts.quantBias;
		this.outProj = parts.outProj;
		this.outBias = parts.outBias;
		const maxS = Math.max(...stages.map((s) => s.rate)) * maxFrames;
		const maxCap = Math.max(...stages.map((s) => s.cap));
		const maxIn = Math.max(...stages.map((s) => s.inDim));
		const maxOut = Math.max(...stages.map((s) => s.outDim));
		this.z = arena.alloc(roundUp(maxFrames, 4) * 512);
		this.x = arena.alloc(maxS * maxIn);
		this.h = arena.alloc(maxS * DIM);
		this.a = arena.alloc(maxS * DIM);
		this.qkv = arena.alloc(maxS * 3 * DIM);
		this.scores = arena.alloc(ATTENTION_ROWS * maxCap);
		this.attn = arena.alloc(maxS * DIM);
		this.ff = arena.alloc(maxS * FF);
		this.out = arena.alloc(Math.max(maxS * maxOut, roundUp(maxFrames, 4) * 768));
		this.cos = arena.alloc(maxS * (HEAD / 2));
		this.sin = arena.alloc(maxS * (HEAD / 2));
	}
	/**
	* The decoder of the codec's graph (`model`) and external weights (`data`), for calls of at
	* most `maxFrames` frames.
	*/
	static load(model, data, spec, maxFrames) {
		const tensors = readTensors(model);
		const nodes = readNodes(model);
		const bytesOf = (t) => {
			if (!t.external) return t.bytes;
			const [, offset, length] = t.external.split(":").map(Number);
			return data.subarray(offset, offset + length);
		};
		const get = (name) => {
			const t = tensors.get(name);
			if (!t) throw new Error(`codec: ${name} missing`);
			return {
				dims: t.dims,
				data: new Float32Array(bytesOf(t).slice().buffer)
			};
		};
		const convs = nodes.filter((n) => n.op === "Conv");
		const quant = convs.slice(0, 16);
		const last = convs[16];
		if (convs.length !== 17 || !last) throw new Error("codec: unexpected Convs");
		const codebooks = Array.from({ length: 16 }, (_, q) => get(`model.quantizer.quantizers.${q}.codebook.weight`).data);
		const quantBias = quant.map((n) => get(n.inputs[2]).data);
		const quantProj = quant.map((n) => get(n.inputs[1]).data);
		quant.forEach((n, q) => {
			if (n.inputs[2] !== `model.quantizer.quantizers.${q}.out_proj.bias`) throw new Error("codec: quantizers out of order");
		});
		const contexts = /* @__PURE__ */ new Map();
		for (const c of spec.attention_caches) {
			const list = contexts.get(c.decoder_index) ?? [];
			list[c.layer_index] = c.context;
			contexts.set(c.decoder_index, list);
		}
		const decoders = [...contexts.keys()].sort((p, q) => p - q);
		const matmuls = nodes.filter((n) => n.op === "MatMul" && tensors.has(n.inputs[1])).map((n) => get(n.inputs[1]));
		const expected = decoders.reduce((s, d) => s + 2 + 4 * contexts.get(d).length, 0);
		if (matmuls.length !== expected) throw new Error(`codec: ${matmuls.length} MatMuls, expected ${expected}`);
		const plan = decoders.map((d, i) => {
			const ctx = contexts.get(d);
			const rate = 4 * 2 ** i;
			if (ctx.some((c) => c !== ctx[0])) throw new Error("codec: windows differ within a transformer");
			return {
				d,
				layers: ctx.length,
				context: ctx[0],
				rate,
				cap: roundUp(ctx[0] + rate * maxFrames, 16)
			};
		});
		const weightFloats = matmuls.reduce((s, m) => s + m.data.length + 4, 0) + 393216 + 4 + plan.reduce((s, p) => s + p.layers * 2 * 260, 0);
		const cacheFloats = plan.reduce((s, p) => s + p.layers * 2 * (256 * p.cap + 4), 0);
		const maxS = plan[plan.length - 1].rate * maxFrames;
		const maxCap = Math.max(...plan.map((p) => p.cap));
		const scratchFloats = roundUp(maxFrames, 4) * 512 + maxS * 3776 + ATTENTION_ROWS * maxCap + roundUp(maxFrames, 4) * 768 + 192;
		const arena = new SimdArena((weightFloats + cacheFloats + scratchFloats) * 4 + 64);
		const inArena = (src) => {
			const dst = arena.alloc(src.length);
			dst.set(src);
			return dst;
		};
		const outW = get(last.inputs[1]).data;
		const outProj = arena.alloc(393216);
		for (let o = 0; o < 768; o++) for (let i = 0; i < 512; i++) outProj[i * 768 + o] = outW[o * 512 + i];
		let m = 0;
		const stages = plan.map((p) => {
			const inputProj = matmuls[m++];
			const pre = `model.decoder.${p.d}.transformer.layers`;
			const layers = Array.from({ length: p.layers }, (_, l) => {
				const [inProj, outProjL, ffn0, ffn2] = [
					matmuls[m++],
					matmuls[m++],
					matmuls[m++],
					matmuls[m++]
				];
				if (inProj.dims.join() !== `${DIM},${3 * DIM}` || ffn0.dims.join() !== `${DIM},${FF}`) throw new Error("codec: unexpected layer shapes");
				return {
					ln1: [get(`${pre}.${l}.norm1.weight`).data, get(`${pre}.${l}.norm1.bias`).data],
					ln2: [get(`${pre}.${l}.norm2.weight`).data, get(`${pre}.${l}.norm2.bias`).data],
					scale1: inArena(get(`${pre}.${l}.layer_scale_1.scale`).data),
					scale2: inArena(get(`${pre}.${l}.layer_scale_2.scale`).data),
					inProj: inArena(inProj.data),
					outProj: inArena(outProjL.data),
					ffn0: inArena(ffn0.data),
					ffn2: inArena(ffn2.data),
					keys: arena.alloc(256 * p.cap),
					values: arena.alloc(HEADS * p.cap * HEAD)
				};
			});
			const outputProj = matmuls[m++];
			const step = f(f(1 / HEAD) * f(-18.42068099975586));
			const invFreq = Float32Array.from({ length: HEAD / 2 }, (_, k) => f(Math.exp(f(k * step))));
			return {
				rate: p.rate,
				inDim: inputProj.dims[0],
				outDim: outputProj.dims[1],
				context: p.context,
				cap: p.cap,
				inputProj: inArena(inputProj.data),
				outputProj: inArena(outputProj.data),
				layers,
				used: 0,
				offset: 0,
				invFreq
			};
		});
		return new MossDecoder(arena, stages, maxFrames, {
			codebooks,
			quantProj,
			quantBias,
			outProj,
			outBias: get(last.inputs[2]).data
		});
	}
	/** A new stream (a chunk's audio): empty caches, positions from 0. */
	reset() {
		for (const s of this.stages) s.used = s.offset = 0;
	}
	/** The next `codes` (K × 16, frame by frame) of the stream → K × 3840 samples, mono, 48 kHz. */
	decode(codes) {
		const K = codes.length / 16;
		if (!Number.isInteger(K) || K < 1 || K > this.maxFrames) throw new Error(`codec: ${K} frames (1…${this.maxFrames})`);
		const { arena, z, out } = this;
		const K4 = roundUp(K, 4);
		z.fill(0, 0, K4 * 512);
		for (let t = 0; t < K; t++) for (let q = 0; q < 16; q++) {
			const e = this.codebooks[q].subarray(codes[t * 16 + q] * 8, codes[t * 16 + q] * 8 + 8);
			const W = this.quantProj[q];
			const b = this.quantBias[q];
			for (let o = 0; o < 512; o++) {
				let s = 0;
				for (let i = 0; i < 8; i++) s += W[o * 8 + i] * e[i];
				z[t * 512 + o] = f(z[t * 512 + o] + f(f(s) + b[o]));
			}
		}
		arena.sgemm(K4, 512, 768, z, 512, this.outProj, 768, out, 768);
		for (let t = 0; t < K; t++) for (let o = 0; o < 768; o++) out[t * 768 + o] = f(out[t * 768 + o] + this.outBias[o]);
		let rows = K;
		let width = 768;
		for (const stage of this.stages) {
			const factor = stage.rate / (stage === this.stages[0] ? 1 : this.stages[this.stages.indexOf(stage) - 1].rate);
			const S = rows * factor;
			const inDim = width / factor;
			if (inDim !== stage.inDim) throw new Error("codec: stage sizes");
			for (let t = 0; t < rows; t++) for (let j = 0; j < factor; j++) for (let c = 0; c < inDim; c++) this.x[(factor * t + j) * inDim + c] = out[t * width + factor * c + j];
			this.transformer(stage, S);
			rows = S;
			width = stage.outDim;
		}
		const mono = new Float32Array(rows * (width / 2));
		for (let i = 0; i < mono.length; i++) mono[i] = (out[2 * i] + out[2 * i + 1]) / 2;
		return mono;
	}
	/** One transformer over S new positions in this.x; its output in this.out. */
	transformer(stage, S) {
		const { arena, x, h, a, qkv, scores, attn, ff, out, cos, sin } = this;
		arena.sgemm(S, stage.inDim, DIM, x, stage.inDim, stage.inputProj, DIM, h, DIM);
		const half = HEAD / 2;
		for (let i = 0; i < S; i++) {
			const pos = stage.offset + i;
			for (let k = 0; k < half; k++) {
				const angle = f(stage.invFreq[k] * pos);
				cos[i * half + k] = f(Math.cos(angle));
				sin[i * half + k] = f(Math.sin(angle));
			}
		}
		const s = f(Math.sqrt(f(1 / f(Math.sqrt(HEAD)))));
		const { used, context, cap } = stage;
		const L = used + S;
		for (const layer of stage.layers) {
			layerNorm(h, S, layer.ln1, a);
			arena.sgemm(S, DIM, 3 * DIM, a, DIM, layer.inProj, 3 * DIM, qkv, 3 * DIM);
			arena.rotary(qkv, cos, sin, layer.keys, layer.values, S, used, cap, s);
			for (let hd = 0; hd < HEADS; hd++) {
				const keys = layer.keys.subarray(hd * HEAD * cap);
				const values = layer.values.subarray(hd * cap * HEAD);
				for (let i0 = 0; i0 < S; i0 += ATTENTION_ROWS) {
					const n = Math.min(ATTENTION_ROWS, S - i0);
					const from = Math.floor(Math.max(0, used + i0 - context + 1) / 16) * 16;
					const to = used + i0 + n;
					const width = roundUp(to - from, 16);
					arena.sgemm(n, HEAD, width, qkv.subarray(i0 * 3 * DIM + hd * HEAD), 3 * DIM, keys.subarray(from), cap, scores, width);
					for (let r = 0; r < n; r++) {
						const i = i0 + r;
						scores.fill(-Infinity, r * width, r * width + Math.max(0, used + i - context + 1) - from);
						scores.fill(-Infinity, r * width + used + i + 1 - from, (r + 1) * width);
					}
					arena.softmax(scores, n, width, width);
					arena.sgemm(n, to - from, HEAD, scores, width, values.subarray(from * HEAD), HEAD, attn.subarray(i0 * DIM + hd * HEAD), DIM);
				}
			}
			arena.sgemm(S, DIM, DIM, attn, DIM, layer.outProj, DIM, a, DIM);
			arena.scaleAdd(h, a, layer.scale1, S, DIM);
			layerNorm(h, S, layer.ln2, a);
			arena.sgemm(S, DIM, FF, a, DIM, layer.ffn0, FF, ff, FF);
			arena.gelu(ff, S * FF);
			arena.sgemm(S, FF, DIM, ff, FF, layer.ffn2, DIM, a, DIM);
			arena.scaleAdd(h, a, layer.scale2, S, DIM);
		}
		arena.sgemm(S, DIM, stage.outDim, h, DIM, stage.outputProj, stage.outDim, out, stage.outDim);
		const drop = Math.max(0, L - context);
		if (drop) for (const layer of stage.layers) {
			for (let r = 0; r < 256; r++) layer.keys.copyWithin(r * cap, r * cap + drop, r * cap + L);
			for (let hd = 0; hd < HEADS; hd++) layer.values.copyWithin(hd * cap * HEAD, (hd * cap + drop) * HEAD, (hd * cap + L) * HEAD);
		}
		stage.used = L - drop;
		stage.offset += S;
	}
};
/** LayerNorm over DIM of each of `rows` rows of x, into out. */
function layerNorm(x, rows, [w, b], out) {
	for (let r = 0; r < rows; r++) {
		const o = r * DIM;
		let mean = 0;
		for (let i = 0; i < DIM; i++) mean += x[o + i];
		mean /= DIM;
		let variance = 0;
		for (let i = 0; i < DIM; i++) variance += (x[o + i] - mean) ** 2;
		const inv = 1 / Math.sqrt(variance / DIM + LN_EPS);
		for (let i = 0; i < DIM; i++) out[o + i] = f(f((x[o + i] - mean) * inv) * w[i] + b[i]);
	}
}
export { CodecWorker as n, LocalCodec as r, MossDecoder as t };
