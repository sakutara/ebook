import { a as DOWNLOAD_SIZE, i as CACHE_NAME, n as toInt16, o as MODEL_FILES, r as toWav, t as joinAudio } from "./chunks/wav-D2nOEYmF.js";
// src/voices.ts
/** The voice VieNeu-TTS reads with by default. */
const DEFAULT_VOICE = "Hải Đăng";
/** The preset voices, VieNeu's featured ones first. Loads a 180 KB table the first time. */
async function listVoices() {
	const { presets } = (await import("./chunks/voices-C7z7MuK7.js").then((n) => n.r)).default;
	return Object.entries(presets).map(([name, p], i) => ({
		name,
		p,
		order: p.featured ?? 1e3 + i
	})).sort((a, b) => a.order - b.order).map(({ name, p }) => ({
		name,
		description: p.description ?? "",
		gender: p.gender === "male" || p.gender === "female" ? p.gender : "",
		region: p.region ?? ""
	}));
}
// src/tts.ts
const abortError = () => new DOMException("The operation was aborted.", "AbortError");
/** 2 on a phone or tablet (touch as the main pointer), else left to the worker (up to 4). */
const defaultThreads = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches ? 2 : void 0;
/**
* VieNeu-TTS in a Web Worker. One instance holds one copy of the model (~350–500 MB of memory
* once loaded): create it once and keep it.
*/
var VieneuTTS = class {
	options;
	worker = null;
	nextId = 1;
	pending = /* @__PURE__ */ new Map();
	ready = null;
	settle = null;
	constructor(options = {}) {
		this.options = options;
	}
	/**
	* Downloads the model (the first time) and starts it; `synthesize` does the same by itself.
	* Rejects if a download fails; calling again retries.
	*/
	load() {
		if (this.ready) return this.ready;
		const worker = this.ensure();
		this.ready = new Promise((resolve, reject) => this.settle = {
			resolve,
			reject
		});
		this.post(worker, { type: "load" });
		return this.ready;
	}
	/** Speech for `text`, read like VieNeu-TTS's server reads it (numbers, dates, pauses…). */
	synthesize(text, { voice = DEFAULT_VOICE, signal, onAudio, onEstimate, realtime = false } = {}) {
		if (signal?.aborted) return Promise.reject(abortError());
		let worker;
		try {
			worker = this.ensure();
		} catch (err) {
			return Promise.reject(err instanceof Error ? err : new Error(String(err)));
		}
		this.load().catch(() => void 0);
		const id = this.nextId++;
		return new Promise((resolve, reject) => {
			this.pending.set(id, {
				resolve,
				reject,
				pieces: [],
				onAudio,
				onEstimate
			});
			signal?.addEventListener("abort", () => {
				if (!this.pending.delete(id)) return;
				this.post(worker, {
					type: "cancel",
					id
				});
				reject(abortError());
			}, { once: true });
			const lead = realtime === true ? 2 : realtime === false || !(realtime >= 0) ? void 0 : realtime;
			this.post(worker, {
				type: "synth",
				id,
				text,
				voice,
				lead
			});
		});
	}
	/** Stops the worker and frees the model; pending sentences reject. The instance can load again. */
	dispose() {
		this.reset(abortError());
	}
	post(worker, msg) {
		worker.postMessage(msg);
	}
	ensure() {
		if (this.worker) return this.worker;
		const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
		worker.onmessage = (e) => this.receive(e.data);
		worker.onerror = (e) => {
			e.preventDefault();
			this.reset(new Error(e.message || "VieNeu worker failed"));
		};
		const { threads = defaultThreads(), prefillWorker, relaxedSimd, int8Kernel, files, cacheName = CACHE_NAME } = this.options;
		this.post(worker, {
			type: "init",
			config: {
				threads,
				prefillWorker,
				relaxedSimd,
				int8Kernel,
				files,
				cacheName
			}
		});
		this.worker = worker;
		return worker;
	}
	receive(msg) {
		switch (msg.type) {
			case "progress": return this.options.onProgress?.({
				loaded: msg.loaded,
				total: msg.total
			});
			case "ready":
				this.settle?.resolve();
				this.settle = null;
				return;
			case "load-error":
				this.settle?.reject(new Error(msg.message));
				this.settle = null;
				this.ready = null;
				return;
		}
		const job = this.pending.get(msg.id);
		if (!job) return;
		if (msg.type === "estimate") {
			try {
				job.onEstimate?.({
					seconds: msg.seconds,
					maxSeconds: msg.maxSeconds,
					...msg.lead === void 0 ? {} : { lead: msg.lead }
				});
			} catch (err) {
				reportError(err);
			}
			return;
		}
		if (msg.type === "audio") {
			job.pieces.push(msg.audio);
			try {
				job.onAudio?.(msg.audio);
			} catch (err) {
				reportError(err);
			}
			return;
		}
		this.pending.delete(msg.id);
		if (msg.type === "done") job.resolve({
			audio: joinAudio(job.pieces),
			sampleRate: msg.sampleRate,
			stats: msg.stats
		});
		else job.reject(new Error(msg.message));
	}
	reset(error) {
		this.worker?.terminate();
		this.worker = null;
		this.settle?.reject(error);
		this.settle = null;
		this.ready = null;
		for (const job of this.pending.values()) job.reject(error);
		this.pending.clear();
	}
};
// src/support.ts
/** A module with one SIMD instruction (i8x16.splat), to validate. */
const SIMD_PROBE = Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 8, 1, 6, 0, 65, 0, 253, 15, 11);
/** Whether this browser has WebAssembly SIMD (the kernels need it). */
function hasWasmSimd() {
	try {
		return typeof WebAssembly === "object" && WebAssembly.validate(SIMD_PROBE);
	} catch {
		return false;
	}
}
/** Why this browser cannot run the model, or null if it can. */
function supportIssue() {
	if (typeof Worker === "undefined" || !hasWasmSimd()) return "missing-api";
	const memory = globalThis.navigator?.deviceMemory;
	if (memory !== void 0 && memory < 2) return "too-small";
	return null;
}
/** True if this browser can run the model (see supportIssue). */
const isSupported = () => supportIssue() === null;
// src/player.ts
/** Margin over the estimated length: slower voices take up to ~1.35× the estimate. */
const SLOW_VOICE = 1.35;
/** Margin over the measured rate's prediction. */
const SAFETY = 1.15;
/**
* A generation in step with playback (estimate.lead) may wait once it is that far ahead; its
* frames not decoded yet (a piece and its decoding) count there and not here: within this
* much of the lead, a piece may have been waited for, and says nothing of the device's speed.
*/
const PACED_WITHIN = 1.2;
var StreamPlayer = class {
	ctx;
	minLead;
	suspendAfter;
	resting = null;
	onBuffering;
	sources = /* @__PURE__ */ new Set();
	held = [];
	heldSeconds = 0;
	/** Context time at which the scheduled audio ends. */
	until = 0;
	playing = false;
	buffering = false;
	complete = false;
	/** Between start() and end() or stop(): more audio is coming, the context stays awake for it. */
	underway = false;
	/** performance.now() of the sentence's first piece. */
	firstAt = 0;
	pieces = 0;
	/** Seconds of the sentence received so far, and of its first piece. */
	received = 0;
	first = 0;
	/** The sentence's rate while the generation cannot have waited for the playback (see PACED_WITHIN), or 0. */
	ownRate = 0;
	/** The last sentence's rate (seconds of audio a second), for the next one's start. */
	lastRate = 0;
	estimate = null;
	constructor(options = {}) {
		this.ctx = options.context ?? null;
		this.minLead = options.minLead ?? .15;
		this.suspendAfter = options.suspendAfter ?? (options.context ? false : 2);
		this.onBuffering = options.onBuffering;
	}
	/** Call from a click or a key press: browsers (iOS Safari especially) start audio only on a user gesture. */
	unlock() {
		this.ctx ??= ownContext();
		this.wake();
		this.rest();
	}
	/** A new sentence: what was playing stops. `estimate`: its length, if known yet (or later: expect()). */
	start(estimate) {
		this.stop();
		this.estimate = estimate ?? null;
		this.underway = true;
		this.rest();
	}
	/** The sentence's estimated length (SynthesizeOptions.onEstimate). */
	expect(estimate) {
		this.estimate = estimate;
	}
	/** The sentence's next piece of audio (SynthesizeOptions.onAudio). */
	push(samples, sampleRate = 48e3) {
		const ctx = this.ctx;
		if (!ctx) throw new Error("StreamPlayer: call unlock() first (on a user gesture)");
		const buffer = ctx.createBuffer(1, samples.length, sampleRate);
		buffer.copyToChannel(samples, 0);
		const now = performance.now();
		if (!this.pieces) {
			this.firstAt = now;
			this.first = buffer.duration;
		} else {
			const elapsed = (now - this.firstAt) / 1e3;
			const lead = this.estimate?.lead;
			if (elapsed > 0 && (lead === void 0 || this.received - elapsed <= lead - PACED_WITHIN)) this.ownRate = (this.received + buffer.duration - this.first) / elapsed;
		}
		this.pieces++;
		this.received += buffer.duration;
		this.held.push(buffer);
		this.heldSeconds += buffer.duration;
		this.pump();
	}
	/** The sentence is complete: what is held back plays now. */
	end() {
		this.complete = true;
		this.underway = false;
		const rate = this.estimate?.lead === void 0 ? this.rate() : this.ownRate;
		if (rate) this.lastRate = rate;
		this.pump();
	}
	/** Stops playing and forgets the sentence. */
	stop() {
		for (const s of this.sources) s.stop();
		this.sources.clear();
		this.held = [];
		this.heldSeconds = 0;
		this.until = 0;
		this.playing = false;
		this.complete = false;
		this.underway = false;
		this.firstAt = 0;
		this.pieces = 0;
		this.received = 0;
		this.first = 0;
		this.ownRate = 0;
		this.estimate = null;
		this.setBuffering(false);
		this.rest();
	}
	/** Seconds of audio a second since the first piece (which came after the prompt was read), or 0. */
	rate() {
		const elapsed = (performance.now() - this.firstAt) / 1e3;
		return this.pieces < 2 || elapsed <= 0 ? 0 : (this.received - this.first) / elapsed;
	}
	/** Seconds to hold before playing on: enough for the rest to come in time at the measured rate. */
	lead() {
		const rate = this.rate() || this.lastRate;
		if (!rate) return Infinity;
		const burst = (this.pieces > 1 ? (this.received - this.first) / (this.pieces - 1) : .8) / rate;
		if (rate >= 1) return Math.max(this.minLead, burst);
		const e = this.estimate;
		const likely = e ? Math.min(e.seconds * SLOW_VOICE, e.maxSeconds) : 2 * this.received;
		const rest = Math.max(likely - this.received, .1 * likely);
		return Math.max(this.minLead, rest * (1 / rate - 1) * SAFETY + burst);
	}
	pump() {
		const ctx = this.ctx;
		const now = ctx.currentTime;
		if (this.playing && this.until < now) this.playing = false;
		if (!this.playing) {
			if (!this.complete && this.heldSeconds < this.lead()) {
				if (this.pieces > 1 || this.until) this.setBuffering(true);
				return;
			}
			this.playing = true;
			this.until = now + .05;
			this.setBuffering(false);
		}
		for (const buffer of this.held) {
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			source.connect(ctx.destination);
			source.start(this.until);
			source.onended = () => this.sources.delete(source);
			this.sources.add(source);
			this.until += buffer.duration;
		}
		this.held = [];
		this.heldSeconds = 0;
		this.wake();
		this.rest();
	}
	/** The context runs again (it stood still while suspended: what was scheduled plays from now). */
	wake() {
		const ctx = this.ctx;
		if (ctx && ctx.state !== "running" && ctx.state !== "closed") ctx.resume().catch(() => void 0);
	}
	/**
	* Suspends the context once nothing has played for `suspendAfter` seconds; not in the middle
	* of a sentence (its next piece may be long in coming on a slow device, and would then find
	* the context asleep).
	*/
	rest() {
		const ctx = this.ctx;
		if (this.resting !== null) clearTimeout(this.resting);
		this.resting = null;
		if (!ctx || this.suspendAfter === false || this.underway) return;
		const quiet = Math.max(0, this.until - ctx.currentTime) + this.suspendAfter;
		this.resting = setTimeout(() => {
			this.resting = null;
			if (this.until <= ctx.currentTime && ctx.state === "running") ctx.suspend().catch(() => void 0);
		}, quiet * 1e3);
	}
	setBuffering(b) {
		if (b === this.buffering) return;
		this.buffering = b;
		this.onBuffering?.(b);
	}
};
/**
* The player's own context. `latencyHint: 'playback'`: speech needs no low latency, and the
* browser then hands the output larger buffers, less often (the setting that uses least power).
*/
function ownContext() {
	try {
		return new AudioContext({ latencyHint: "playback" });
	} catch {
		return new AudioContext();
	}
}
// src/index.ts
/** Deletes the downloaded model from the browser's cache (it downloads again when next needed). */
async function clearCache(cacheName = CACHE_NAME) {
	return typeof caches === "undefined" ? false : caches.delete(cacheName);
}
export { CACHE_NAME, DEFAULT_VOICE, DOWNLOAD_SIZE, MODEL_FILES, StreamPlayer, VieneuTTS, clearCache, hasWasmSimd, isSupported, listVoices, supportIssue, toInt16, toWav };
