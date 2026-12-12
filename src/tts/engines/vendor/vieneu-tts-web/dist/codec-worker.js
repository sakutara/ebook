import { r as LocalCodec, t as MossDecoder } from "./chunks/moss-BS4XZOXU.js";
import { a as useInt8Kernel } from "./chunks/simd-D_8bx_ja.js";
// src/codec-worker.ts
const post = (msg, transfer = []) => self.postMessage(msg, transfer);
const message = (err) => err instanceof Error ? err.message : String(err);
let codec = null;
self.onmessage = (e) => {
	const msg = e.data;
	if (msg.type === "init") {
		useInt8Kernel(msg.kernel);
		try {
			codec = new LocalCodec(MossDecoder.load(new Uint8Array(msg.model), new Uint8Array(msg.data), msg.spec, msg.maxFrames));
			post({ type: "ready" });
		} catch (err) {
			post({
				type: "init-error",
				message: message(err)
			});
		}
		return;
	}
	const { id, stream, codes } = msg;
	if (!codec) return post({
		type: "error",
		id,
		message: "codec: not started"
	});
	codec.decode(stream, codes).then(({ audio, ms }) => post({
		type: "audio",
		id,
		audio,
		ms
	}, [audio.buffer]), (err) => post({
		type: "error",
		id,
		message: message(err)
	}));
};
