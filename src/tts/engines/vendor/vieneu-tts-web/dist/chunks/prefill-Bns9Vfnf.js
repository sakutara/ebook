import { n as readTensors, t as readNodes } from "./onnx-Bf0iEOd_.js";
import { r as int8KernelFor, t as SimdArena } from "./simd-D_8bx_ja.js";
import { t as Pool } from "./pool-IOwzodHU.js";
// src/layers.ts
const f = Math.fround;
const EPS = f(1e-6);
/** RMSNorm of `n` values of `x` at `xo`, times `w`, into `out` at `oo` (may be the same place). */
function rmsNorm(x, xo, n, w, out, oo) {
	let sum = 0;
	for (let i = 0; i < n; i++) sum += f(x[xo + i] * x[xo + i]);
	const inv = f(1 / f(Math.sqrt(f(f(f(sum) / n) + EPS))));
	for (let i = 0; i < n; i++) out[oo + i] = f(w[i] * f(x[xo + i] * inv));
}
/** Matrices that read the same input, side by side (n added up), packed into `arena` with their scales. */
function packLinear(arena, parts) {
	const k = parts[0].k;
	if (parts.some((p) => p.k !== k)) throw new Error("layers: matrices to join must have the same rows");
	const n = parts.reduce((s, p) => s + p.n, 0);
	let w = parts[0].w;
	const scale = arena.alloc(n);
	if (parts.length > 1) {
		w = new Int8Array(k * n);
		let col = 0;
		for (const p of parts) {
			for (let r = 0; r < k; r++) w.set(p.w.subarray(r * p.n, (r + 1) * p.n), r * n + col);
			col += p.n;
		}
	}
	let col = 0;
	for (const p of parts) {
		scale.set(p.scale, col);
		col += p.n;
	}
	return {
		k,
		n,
		w: arena.packInt8(w, k, n),
		scale,
		sums: arena.columnSums(w, k, n)
	};
}
/**
* `L` applied to `rows` rows of `input` (quantized together, as one tensor), into `out`:
* quantize, then qgemv each row, then sum · (scale · column scale). In the arena's qlinear
* kernel (one call); `int8LinearJs` is the same in JavaScript, for the tests.
*/
function int8Linear(arena, L, input, rows, out) {
	arena.qlinear(input, rows, L, out);
}
const floats = (t) => new Float32Array(t.bytes.slice().buffer);
const int8s = (t) => new Int8Array(t.bytes.buffer, t.bytes.byteOffset, t.bytes.length);
// src/backbone.ts
/** Rows of gate | up computed at once (rows × 2·ff floats), before silu · up. */
const GU_ROWS = 32;
/**
* Prompt rows whose attention is computed at once (a multiple of 4): a row sees the positions
* up to its own, so a block is scored against those up to its last row's, where all the rows
* at once would be scored against the whole prompt, half of it masked.
*/
const ATTENTION_ROWS = 16;
/** Floats of a PrefillScratch for `rows` rows, plus the arrays' alignment. */
const prefillFloats = (rows, H, qkv, ff, cap16, headDim) => rows * (3 * H + qkv + ff + Math.max(H, ff) / 2) + ATTENTION_ROWS * cap16 + 64 * ff + 2 * headDim * cap16 + 40;
var BackboneDecoder = class BackboneDecoder {
	arena;
	shape;
	layers;
	finalNorm;
	invFreq;
	/** Positions in the cache. */
	length = 0;
	H;
	x;
	h;
	qkv;
	attn;
	gu;
	m;
	q;
	scores;
	head;
	/** H ones: x + h as the kernel's x + 1 · h. */
	ones;
	cos;
	sin;
	cap;
	pre;
	constructor(arena, shape, layers, finalNorm, invFreq) {
		this.arena = arena;
		this.shape = shape;
		this.layers = layers;
		this.finalNorm = finalNorm;
		this.invFreq = invFreq;
		const { heads, kvHeads, headDim } = shape;
		this.H = heads * headDim;
		const ff = layers[0].down.k;
		this.cap = shape.maxPositions;
		this.x = arena.alloc(this.H);
		this.h = arena.alloc(this.H);
		this.qkv = arena.alloc((heads + 2 * kvHeads) * headDim);
		this.attn = arena.alloc(this.H);
		this.gu = arena.alloc(2 * ff);
		this.m = arena.alloc(ff);
		this.q = arena.alloc(headDim);
		this.scores = arena.alloc(roundUp16(this.cap));
		this.head = new Float32Array(headDim);
		this.ones = arena.alloc(this.H).fill(1);
		this.cos = new Float32Array(headDim);
		this.sin = new Float32Array(headDim);
		const rows = roundUp4(shape.prefillRows ?? 512);
		const qkvN = (heads + 2 * kvHeads) * headDim;
		const cap16 = roundUp16(this.cap);
		this.pre = rows ? {
			rows,
			x: arena.alloc(rows * this.H),
			h: arena.alloc(rows * this.H),
			attn: arena.alloc(rows * this.H),
			qkv: arena.alloc(rows * qkvN),
			m: arena.alloc(rows * ff),
			gu: arena.alloc(64 * ff),
			q16: arena.allocInt16(rows * Math.max(this.H, ff)),
			scores: arena.alloc(ATTENTION_ROWS * cap16),
			cos: new Float32Array(rows * headDim),
			sin: new Float32Array(rows * headDim),
			keysT: arena.alloc(headDim * cap16),
			values: arena.alloc(cap16 * headDim)
		} : null;
	}
	/**
	* The decoder of the backbone graph `model` (the prefill or the decode graph: the same
	* weights) whose external weights are `data` (vieneu_backbone_shared.data).
	*/
	static load(model, data, shape) {
		const tensors = readTensors(model);
		const nodes = readNodes(model);
		const bytesOf = (t) => {
			if (!t.external) return t.bytes;
			const [, offset, length] = t.external.split(":").map(Number);
			return data.subarray(offset, offset + length);
		};
		const get = (name) => {
			const t = tensors.get(name);
			if (!t) throw new Error(`backbone: ${name} missing`);
			return {
				...t,
				bytes: bytesOf(t),
				external: null
			};
		};
		const weightOf = (module) => {
			const node = nodes.find((n) => n.op === "MatMulInteger" && n.outputs[0].startsWith(`/${module}/`));
			if (!node) throw new Error(`backbone: no ${module} MatMul`);
			const w = get(node.inputs[1]);
			if (int8s(get(node.inputs[3])).some((z) => z !== 0)) throw new Error(`backbone: ${module} has a zero point`);
			return {
				w: int8s(w),
				k: w.dims[0],
				n: w.dims[1],
				scale: floats(get(node.inputs[1].replace(/_quantized$/, "_scale")))
			};
		};
		const { layers: L, heads, kvHeads, headDim, maxPositions } = shape;
		const weights = Array.from({ length: L }, (_, i) => {
			const sfx = i ? `_${i}` : "";
			return {
				q: weightOf(`q_proj${sfx}`),
				k: weightOf(`k_proj${sfx}`),
				v: weightOf(`v_proj${sfx}`),
				o: weightOf(`o_proj${sfx}`),
				gate: weightOf(`mlp/gate_proj${sfx}`),
				up: weightOf(`mlp/up_proj${sfx}`),
				down: weightOf(`mlp/down_proj${sfx}`)
			};
		});
		const weightBytes = weights.reduce((n, w) => n + Object.values(w).reduce((s, m) => s + m.k * m.n + 16, 0), 0);
		const cacheFloats = 2 * L * kvHeads * maxPositions * headDim;
		const ff = weights[0].gate.n;
		const H = heads * headDim;
		const scaleFloats = 2 * weights.reduce((n, w) => n + Object.values(w).reduce((s, m) => s + m.n + 4, 0), 0);
		const scratchFloats = 5 * heads * headDim + (heads + 2 * kvHeads + 1) * headDim + 3 * weights[0].gate.n + roundUp16(maxPositions) + 64;
		const qkvN = (heads + 2 * kvHeads) * headDim;
		const preFloats = prefillFloats(roundUp4(shape.prefillRows ?? 512), H, qkvN, ff, roundUp16(maxPositions), headDim);
		const arena = new SimdArena(weightBytes + (cacheFloats + scaleFloats + scratchFloats + preFloats) * 4 + 2 * L * 16 + 256, {
			h: Math.max(roundUp16(maxPositions), headDim),
			maxRows: Math.max(maxPositions, headDim),
			maxK: Math.max(H, ff),
			maxN: Math.max(heads * headDim + 2 * kvHeads * headDim, 2 * ff),
			shared: shape.shared,
			kernel: int8KernelFor(weights.flatMap((w) => Object.values(w).map((m) => m.w)))
		});
		const layers = weights.map((w, i) => ({
			inNorm: floats(get(`c.layers.${i}.input_layernorm.weight`)),
			qNorm: floats(get(`c.layers.${i}.self_attn.q_norm.weight`)),
			kNorm: floats(get(`c.layers.${i}.self_attn.k_norm.weight`)),
			postNorm: floats(get(`c.layers.${i}.post_attention_layernorm.weight`)),
			qkv: packLinear(arena, [
				w.q,
				w.k,
				w.v
			]),
			o: packLinear(arena, [w.o]),
			gu: packLinear(arena, [w.gate, w.up]),
			down: packLinear(arena, [w.down]),
			keys: arena.alloc(kvHeads * maxPositions * headDim),
			values: arena.alloc(kvHeads * headDim * maxPositions)
		}));
		const inv = [...tensors.values()].filter((t) => t.dims.join() === `1,1,${headDim / 2}` && t.type === 1);
		if (inv.length !== 1) throw new Error("backbone: rotary frequencies not found");
		return new BackboneDecoder(arena, shape, layers, floats(get("c.norm.weight")), floats(inv[0]));
	}
	/** Its int8 kernel (a pool's helpers must run the same). */
	get kernel() {
		return this.arena.kernel;
	}
	/** The memory of the weights and the cache (shared if loaded so: a pool's helpers work on it). */
	get memory() {
		return this.arena.memory;
	}
	/** The prefill's int8 products on several threads (a pool over `memory`), or on this one (null). */
	useThreads(runner) {
		this.arena.useThreads(runner);
	}
	/** Positions in the cache: the next step's position. */
	get position() {
		return this.length;
	}
	/**
	* Takes over the cache of the prefill: for each layer, its present key and value
	* ([1, kvHeads, length, headDim], as ONNX Runtime returns them).
	*/
	start(keys, values, length) {
		const { kvHeads, headDim } = this.shape;
		if (length > this.cap) throw new Error("backbone: prompt too long");
		this.layers.forEach((layer, l) => {
			for (let kv = 0; kv < kvHeads; kv++) {
				const src = kv * length * headDim;
				layer.keys.set(keys[l].subarray(src, src + length * headDim), kv * this.cap * headDim);
				for (let p = 0; p < length; p++) for (let d = 0; d < headDim; d++) layer.values[(kv * headDim + d) * this.cap + p] = values[l][src + p * headDim + d];
			}
		});
		this.length = length;
	}
	/**
	* The cache's first `length` positions, as start() takes them: for each layer, keys and
	* values [kvHeads][length][headDim] (each array its own buffer, to hand over).
	*/
	exportCache(length = this.length) {
		const { kvHeads, headDim } = this.shape;
		const cap = this.cap;
		const keys = [];
		const values = [];
		for (const layer of this.layers) {
			const k = new Float32Array(kvHeads * length * headDim);
			const v = new Float32Array(kvHeads * length * headDim);
			for (let kv = 0; kv < kvHeads; kv++) {
				k.set(layer.keys.subarray(kv * cap * headDim, (kv * cap + length) * headDim), kv * length * headDim);
				for (let d = 0; d < headDim; d++) {
					const src = (kv * headDim + d) * cap;
					for (let p = 0; p < length; p++) v[(kv * length + p) * headDim + d] = layer.values[src + p];
				}
			}
			keys.push(k);
			values.push(v);
		}
		return {
			keys,
			values
		};
	}
	/** cos and sin of position `pos`'s rotary angles, as the graphs compute them. */
	angles(pos) {
		const half = this.shape.headDim / 2;
		for (let d = 0; d < half; d++) {
			const angle = f(pos * this.invFreq[d]);
			this.cos[d] = this.cos[d + half] = f(Math.cos(angle));
			this.sin[d] = this.sin[d + half] = f(Math.sin(angle));
		}
	}
	/**
	* Reads a prompt: `length` rows of embeddings (length × H floats) from position 0, into the
	* cache; returns the hidden state of its last position (H floats, a new array), from where
	* step() goes on. As vieneu_prefill.onnx, when the prompt fits `prefillRows`.
	*/
	prefill(embeds, length) {
		const steps = this.prefillSteps(embeds, length);
		for (;;) {
			const r = steps.next();
			if (r.done) return r.value;
		}
	}
	/** prefill(), a layer at a time: the caller can do something else in between (yields). */
	*prefillSteps(embeds, length) {
		const pre = this.pre;
		if (!pre) throw new Error("backbone: no prefill here (prefillRows: 0)");
		if (length < 1 || length > this.cap) throw new Error("backbone: prompt too long");
		if (embeds.length < length * this.H) throw new Error("backbone: embeddings too short");
		this.length = 0;
		for (let start = 0; start < length; start += pre.rows) {
			const rows = Math.min(pre.rows, length - start);
			yield* this.prefillPiece(pre, embeds, start, rows, start + rows === length);
		}
		const out = new Float32Array(this.H);
		rmsNorm(pre.x, (length - 1) % pre.rows * this.H, this.H, this.finalNorm, out, 0);
		return out;
	}
	/**
	* Prompt rows [start, start + T) through the layers, attending to the positions before too.
	* `last`: the prompt ends here, and the last row's state is read after (x's last row); else
	* only the cache is.
	*/
	*prefillPiece(pre, embeds, start, T, last) {
		const { heads, kvHeads, headDim } = this.shape;
		const { H, arena, cap } = this;
		const T4 = roundUp4(T);
		const seen = start + T;
		const width = roundUp16(seen);
		const qkvN = (heads + 2 * kvHeads) * headDim;
		const kAt = heads * headDim;
		const vAt = kAt + kvHeads * headDim;
		const group = heads / kvHeads;
		const ff = this.layers[0].down.k;
		const s = f(Math.sqrt(f(1 / f(Math.sqrt(headDim)))));
		const { x, h, attn, qkv, m, gu, q16, scores, keysT, values, cos, sin } = pre;
		x.set(embeds.subarray(start * H, seen * H));
		x.fill(0, T * H, T4 * H);
		for (let t = 0; t < T; t++) {
			this.angles(start + t);
			cos.set(this.cos, t * headDim);
			sin.set(this.sin, t * headDim);
		}
		const rmsRows = (src, w, dst) => {
			for (let t = 0; t < T; t++) rmsNorm(src, t * H, H, w, dst, t * H);
		};
		/** int8(src) (T rows of k) · L into dst, all rows quantized together. */
		const linear = (src, L, dst, ldo = L.n) => {
			arena.qgemm(q16, T4, L, arena.quantRows(src, T, L.k, T4, q16), dst, ldo);
		};
		/** dst += src, rows [from, T) (each sum rounded to a float, as x + 1 · h). */
		const add = (dst, src, from = 0) => arena.scaleAdd(dst.subarray(from * H), src.subarray(from * H), this.ones, T - from, H);
		const lastLayer = this.layers[this.layers.length - 1];
		for (const layer of this.layers) {
			rmsRows(x, layer.inNorm, h);
			linear(h, layer.qkv, qkv);
			for (let t = 0; t < T; t++) {
				const pos = start + t;
				const row = t * qkvN;
				for (let i = 0; i < heads; i++) {
					const at = row + i * headDim;
					rmsNorm(qkv, at, headDim, layer.qNorm, qkv, at);
					this.rotate(qkv, at, cos, sin, t * headDim);
					for (let d = 0; d < headDim; d++) qkv[at + d] = f(qkv[at + d] * s);
				}
				for (let kv = 0; kv < kvHeads; kv++) {
					const k = row + kAt + kv * headDim;
					rmsNorm(qkv, k, headDim, layer.kNorm, qkv, k);
					this.rotate(qkv, k, cos, sin, t * headDim);
					layer.keys.set(qkv.subarray(k, k + headDim), (kv * cap + pos) * headDim);
					const v = row + vAt + kv * headDim;
					for (let d = 0; d < headDim; d++) layer.values[(kv * headDim + d) * cap + pos] = qkv[v + d];
				}
			}
			if (layer === lastLayer && !last) break;
			for (let kv = 0; kv < kvHeads; kv++) {
				const keys = layer.keys.subarray(kv * cap * headDim);
				for (let p = 0; p < seen; p++) for (let d = 0; d < headDim; d++) keysT[d * width + p] = f(keys[p * headDim + d] * s);
				const vals = layer.values.subarray(kv * headDim * cap);
				for (let d = 0; d < headDim; d++) for (let p = 0; p < seen; p++) values[p * headDim + d] = vals[d * cap + p];
				values.fill(0, seen * headDim, width * headDim);
				for (let i = kv * group; i < (kv + 1) * group; i++) for (let t0 = 0; t0 < T4; t0 += ATTENTION_ROWS) {
					const n = Math.min(ATTENTION_ROWS, T4 - t0);
					const cols = Math.min(width, roundUp16(start + t0 + n));
					arena.sgemm(n, headDim, cols, qkv.subarray(t0 * qkvN + i * headDim), qkvN, keysT, width, scores, cols);
					for (let r = 0; r < n; r++) scores.fill(-Infinity, r * cols + Math.min(start + t0 + r + 1, cols), (r + 1) * cols);
					arena.softmax(scores, n, cols, cols);
					arena.sgemm(n, cols, headDim, scores, cols, values, headDim, attn.subarray(t0 * H + i * headDim), H);
				}
			}
			linear(attn, layer.o, h);
			add(x, h);
			rmsRows(x, layer.postNorm, h);
			const xq = arena.quantRows(h, T, H, T4, q16);
			for (let r = 0; r < T4; r += GU_ROWS) {
				const n = Math.min(GU_ROWS, T4 - r);
				arena.qgemm(q16, n, layer.gu, xq, gu, layer.gu.n, r);
				for (let t = 0; t < n; t++) arena.siluMul(gu.subarray(t * 2 * ff), ff, m.subarray((r + t) * ff));
			}
			if (layer === lastLayer) {
				const from = T4 - 4;
				arena.qgemm(q16, 4, layer.down, arena.quantRows(m, T, layer.down.k, T4, q16), h.subarray(from * H), H, from);
				add(x, h, from);
			} else {
				linear(m, layer.down, h);
				add(x, h);
			}
			yield;
		}
		this.length = seen;
	}
	/** Query or key head at `at` in `v`: rotary embedding of a position (its angles' `cos`, `sin` at `co`), in place. */
	rotate(v, at, cos, sin, co) {
		const half = this.shape.headDim / 2;
		const { head } = this;
		for (let d = 0; d < half; d++) {
			head[d] = f(f(v[at + d] * cos[co + d]) + f(f(-v[at + d + half]) * sin[co + d]));
			head[d + half] = f(f(v[at + d + half] * cos[co + d + half]) + f(v[at + d] * sin[co + d + half]));
		}
		v.set(head, at);
	}
	/** One step: `input` (the next position's embedding, H floats) → its hidden state, into `out`. */
	step(input, out) {
		const { heads, kvHeads, headDim } = this.shape;
		const { H, x, h, qkv, attn, gu, m, arena, cap, cos, sin, ones } = this;
		const pos = this.length;
		if (pos >= cap) throw new Error("backbone: cache full");
		this.angles(pos);
		const s = f(Math.sqrt(f(1 / f(Math.sqrt(headDim)))));
		const seen = pos + 1;
		const width = roundUp16(seen);
		x.set(input);
		const kAt = heads * headDim;
		const vAt = kAt + kvHeads * headDim;
		const group = heads / kvHeads;
		for (const layer of this.layers) {
			rmsNorm(x, 0, H, layer.inNorm, h, 0);
			int8Linear(arena, layer.qkv, h, 1, qkv);
			for (let i = 0; i < heads; i++) {
				rmsNorm(qkv, i * headDim, headDim, layer.qNorm, qkv, i * headDim);
				this.rotate(qkv, i * headDim, cos, sin, 0);
			}
			for (let kv = 0; kv < kvHeads; kv++) {
				const k = kAt + kv * headDim;
				rmsNorm(qkv, k, headDim, layer.kNorm, qkv, k);
				this.rotate(qkv, k, cos, sin, 0);
				layer.keys.set(qkv.subarray(k, k + headDim), (kv * cap + pos) * headDim);
				for (let d = 0; d < headDim; d++) layer.values[(kv * headDim + d) * cap + pos] = qkv[vAt + kv * headDim + d];
			}
			for (let i = 0; i < heads; i++) {
				const kv = Math.floor(i / group);
				for (let d = 0; d < headDim; d++) this.q[d] = f(f(qkv[i * headDim + d] * s) * s);
				const scores = this.scores;
				arena.matvec(layer.keys, kv * cap * headDim, seen, headDim, this.q, 0, scores);
				scores.fill(-Infinity, seen, width);
				arena.softmax(scores, 1, width, width);
				arena.matvec(layer.values, kv * headDim * cap, headDim, width, scores, 0, attn, cap, i * headDim);
			}
			int8Linear(arena, layer.o, attn, 1, h);
			arena.scaleAdd(x, h, ones, 1, H);
			rmsNorm(x, 0, H, layer.postNorm, h, 0);
			int8Linear(arena, layer.gu, h, 1, gu);
			arena.siluMul(gu, layer.down.k, m);
			int8Linear(arena, layer.down, m, 1, h);
			arena.scaleAdd(x, h, ones, 1, H);
		}
		rmsNorm(x, 0, H, this.finalNorm, out, 0);
		this.length = pos + 1;
	}
};
const roundUp16 = (n) => Math.ceil(n / 16) * 16;
const roundUp4 = (n) => Math.ceil(n / 4) * 4;
// src/prefill.ts
/**
* Threads for the prefill's matrix products, `threads` in all (helpers made by `spawn`), if
* the page is cross-origin isolated (else, or if they will not start, one: returns null).
*/
async function prefillThreads(backbone, threads, spawn) {
	if (threads < 2 || !globalThis.crossOriginIsolated || !(backbone.memory.buffer instanceof SharedArrayBuffer)) return null;
	try {
		const pool = await Pool.create(threads, backbone.memory, backbone.kernel, spawn);
		backbone.useThreads(pool);
		return pool;
	} catch (err) {
		console.warn(`vieneu-tts-web: the prefill runs on one thread (${err instanceof Error ? err.message : String(err)})`);
		return null;
	}
}
/** What a read given up rejects with. */
const cancelled = () => /* @__PURE__ */ new Error("prefill: cancelled");
/** The prefill in this worker, into `backbone`'s cache, a layer at a time with `pause()` in between. */
var LocalPrefill = class {
	backbone;
	pause;
	pool;
	parallel = false;
	/** Goes up at each cancel(): a read of an earlier one stops. */
	epoch = 0;
	constructor(backbone, pause, pool = null) {
		this.backbone = backbone;
		this.pause = pause;
		this.pool = pool;
	}
	async run(embeds, length) {
		const t = performance.now();
		const epoch = this.epoch;
		const steps = this.backbone.prefillSteps(embeds, length);
		for (;;) {
			const r = steps.next();
			if (r.done) return {
				hidden: r.value,
				length,
				ms: performance.now() - t
			};
			await this.pause();
			if (epoch !== this.epoch) throw cancelled();
		}
	}
	cancel() {
		this.epoch++;
	}
	dispose() {
		this.pool?.dispose();
		this.backbone.useThreads(null);
	}
};
/** The prefill in a worker of its own. */
var PrefillWorker = class PrefillWorker {
	worker;
	parallel = true;
	next = 1;
	waiting = /* @__PURE__ */ new Map();
	broken = null;
	constructor(worker) {
		this.worker = worker;
	}
	/**
	* Starts `worker` (prefill-worker.ts) with the graph and weights (handed over, not copied).
	* `onBroken`: the worker died later. The caller makes the worker: its URL is relative to
	* the caller's module.
	*/
	static start(worker, init, onBroken) {
		const prefill = new PrefillWorker(worker);
		return new Promise((resolve, reject) => {
			let started = false;
			worker.onmessage = (e) => {
				const msg = e.data;
				if (msg.type === "ready") {
					started = true;
					return resolve(prefill);
				}
				if (msg.type === "init-error") {
					worker.terminate();
					return reject(new Error(msg.message));
				}
				const job = prefill.waiting.get(msg.id);
				if (!job) return;
				prefill.waiting.delete(msg.id);
				if (msg.type === "done") job.resolve({
					hidden: msg.hidden,
					keys: msg.keys,
					values: msg.values,
					length: msg.length,
					ms: msg.ms
				});
				else job.reject(new Error(msg.message));
			};
			worker.onerror = (e) => {
				e.preventDefault();
				const err = new Error(e.message || "prefill worker failed");
				prefill.broken = err;
				for (const job of prefill.waiting.values()) job.reject(err);
				prefill.waiting.clear();
				worker.terminate();
				if (started) onBroken(err);
				else reject(err);
			};
			const msg = {
				type: "init",
				...init
			};
			worker.postMessage(msg, [init.graph, init.data]);
		});
	}
	run(embeds, length) {
		if (this.broken) return Promise.reject(this.broken);
		const id = this.next++;
		return new Promise((resolve, reject) => {
			this.waiting.set(id, {
				resolve,
				reject
			});
			const msg = {
				type: "run",
				id,
				embeds,
				length
			};
			this.worker.postMessage(msg, [embeds.buffer]);
		});
	}
	cancel() {
		if (this.broken || !this.waiting.size) return;
		this.worker.postMessage({ type: "cancel" });
	}
	dispose() {
		this.worker.terminate();
	}
};
/** The buffers of `p`, to hand over (each array owns its buffer). */
const buffersOf = (p) => [
	p.hidden,
	...p.keys ?? [],
	...p.values ?? []
].map((a) => a.buffer);
export { prefillThreads as a, floats as c, packLinear as d, rmsNorm as f, cancelled as i, int8Linear as l, PrefillWorker as n, BackboneDecoder as o, buffersOf as r, f as s, LocalPrefill as t, int8s as u };
