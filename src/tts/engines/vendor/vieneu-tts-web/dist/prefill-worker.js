import { a as prefillThreads, i as cancelled, o as BackboneDecoder, r as buffersOf } from "./chunks/prefill-Bns9Vfnf.js";
import { a as useInt8Kernel } from "./chunks/simd-D_8bx_ja.js";
// src/prefill-worker.ts
const post = (msg, transfer = []) => self.postMessage(msg, transfer);
const message = (err) => err instanceof Error ? err.message : String(err);
let backbone = null;
const isolated = () => !!globalThis.crossOriginIsolated;
/** Lets a message that came meanwhile (a cancel) be handled. */
const channel = new MessageChannel();
const resumes = [];
channel.port1.onmessage = () => resumes.shift()?.();
const pause = () => new Promise((resolve) => {
	resumes.push(resolve);
	channel.port2.postMessage(null);
});
/** Goes up at each cancel: the runs asked before it stop. */
let epoch = 0;
/** One prompt at a time, in the order asked. */
let queue = Promise.resolve();
self.onmessage = (e) => {
	const msg = e.data;
	if (msg.type === "init") {
		useInt8Kernel(msg.kernel);
		(async () => {
			const b = BackboneDecoder.load(new Uint8Array(msg.graph), new Uint8Array(msg.data), {
				...msg.shape,
				shared: isolated() && msg.threads > 1
			});
			await prefillThreads(b, msg.threads, () => new Worker(new URL("./helper.js", import.meta.url), { type: "module" }));
			backbone = b;
		})().then(() => post({ type: "ready" }), (err) => post({
			type: "init-error",
			message: message(err)
		}));
		return;
	}
	if (msg.type === "cancel") {
		epoch++;
		return;
	}
	const asked = epoch;
	queue = queue.then(() => run(msg.id, msg.embeds, msg.length, asked));
};
/** Reads a prompt, a layer at a time: a cancel sent meanwhile stops it there. */
async function run(id, embeds, length, asked) {
	try {
		if (!backbone) throw new Error("prefill: not started");
		const t = performance.now();
		const steps = backbone.prefillSteps(embeds, length);
		for (;;) {
			if (asked !== epoch) throw cancelled();
			const r = steps.next();
			if (r.done) {
				const p = {
					hidden: r.value,
					...backbone.exportCache(length),
					length,
					ms: performance.now() - t
				};
				return post({
					type: "done",
					id,
					...p
				}, buffersOf(p));
			}
			await pause();
		}
	} catch (err) {
		post({
			type: "error",
			id,
			message: message(err)
		});
	}
}
