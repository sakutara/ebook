import { i as simdModule } from "./simd-D_8bx_ja.js";
// src/pool.ts
const C = {
	seq: 0,
	done: 1,
	stop: 2,
	bytes: 3,
	args: 4
};
const ARGS = 11;
/** The scale of the input (a float) is argument 5 of both kernels. */
const XS = 5;
/** Columns [from, to) of n that thread `i` of `threads` takes: multiples of 16 (the byte kernels' blocks of weights). */
function columns(n, threads, i) {
	const cut = (j) => j >= threads ? n : Math.floor(n * j / threads / 16) * 16;
	return [cut(i), cut(i + 1)];
}
/**
* Thread i's part of a product: its columns. qgemm(x, rows, k, w, n, xs, ws, out, ldo);
* qgemm8(q, rows, k, w, n, xs, zp, ws, sums, out, ldo).
*/
function part(k, bytes, a, threads, i) {
	const [from, to] = columns(a[4], threads, i);
	if (from >= to) return;
	if (bytes) k.qgemm8(a[0], a[1], a[2], a[3] + from * a[2], to - from, a[5], a[6], a[7] + from * 4, a[8] + from * 4, a[9] + from * 4, a[10]);
	else k.qgemm(a[0], a[1], a[2], a[3] + from * a[2], to - from, a[5], a[6] + from * 4, a[7] + from * 4, a[8]);
}
function kernelsOf(memory, kernel) {
	const e = new WebAssembly.Instance(simdModule(true, kernel), { env: { memory } }).exports;
	return {
		qgemm: e.qgemm,
		qgemm8: kernel === "dot16" ? null : e.qgemm8
	};
}
var Pool = class Pool {
	threads;
	control;
	floats;
	workers;
	k;
	seq = 0;
	constructor(threads, control, workers, k) {
		this.threads = threads;
		this.control = new Int32Array(control);
		this.floats = new Float32Array(control);
		this.workers = workers;
		this.k = k;
	}
	/**
	* `threads` threads in all (this one, and threads − 1 helpers made by `spawn`) on `memory`
	* (shared), with the arena's int8 kernel. Resolves when every helper is ready.
	*/
	static async create(threads, memory, kernel, spawn) {
		const control = new SharedArrayBuffer((C.args + ARGS) * 4);
		const workers = [];
		try {
			for (let i = 1; i < threads; i++) workers.push(spawn());
			await Promise.all(workers.map((w, i) => new Promise((resolve, reject) => {
				w.onmessage = () => resolve();
				w.onerror = (e) => {
					e.preventDefault();
					reject(new Error(e.message || "helper worker failed"));
				};
				const init = {
					control,
					memory,
					kernel,
					index: i + 1,
					threads
				};
				w.postMessage(init);
			})));
		} catch (err) {
			for (const w of workers) w.terminate();
			throw err;
		}
		return new Pool(threads, control, workers, kernelsOf(memory, kernel));
	}
	/** A product on every thread, this one included; returns when all are done. */
	qgemm(bytes, args) {
		const c = this.control;
		for (let i = 0; i < args.length; i++) c[C.args + i] = args[i];
		this.floats[C.args + XS] = args[XS];
		c[C.bytes] = bytes ? 1 : 0;
		Atomics.store(c, C.done, 0);
		Atomics.store(c, C.seq, ++this.seq);
		Atomics.notify(c, C.seq);
		part(this.k, bytes, args, this.threads, 0);
		const helpers = this.threads - 1;
		for (let done = Atomics.load(c, C.done); done < helpers; done = Atomics.load(c, C.done)) Atomics.wait(c, C.done, done);
	}
	dispose() {
		Atomics.store(this.control, C.stop, 1);
		Atomics.store(this.control, C.seq, ++this.seq);
		Atomics.notify(this.control, C.seq);
		for (const w of this.workers) w.terminate();
	}
};
/** A helper worker's loop (helper.ts): waits for products and computes its columns of each. */
function helperLoop(init) {
	const c = new Int32Array(init.control);
	const f = new Float32Array(init.control);
	const k = kernelsOf(init.memory, init.kernel);
	const args = new Array(ARGS);
	let seen = 0;
	for (;;) {
		while (Atomics.load(c, C.seq) === seen) Atomics.wait(c, C.seq, seen);
		seen = Atomics.load(c, C.seq);
		if (c[C.stop]) return;
		for (let i = 0; i < ARGS; i++) args[i] = c[C.args + i];
		args[XS] = f[C.args + XS];
		part(k, c[C.bytes] === 1, args, init.threads, init.index);
		Atomics.add(c, C.done, 1);
		Atomics.notify(c, C.done);
	}
}
export { helperLoop as n, Pool as t };
