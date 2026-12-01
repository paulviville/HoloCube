/**
 * Face-frame decoder worker (client side): colour -> ImageBitmap; depth bytes -> inflate -> unpack ->
 * window depth (Float32Array) as the display shaders expect. Keeps the main thread (and the XR frame
 * loop) free.
 *
 * Colour: image formats are decoded with createImageBitmap. Video formats (WebCodecs) use one
 * VideoDecoder per face stream ("eye/axis"); the main thread sends every chunk of a stream, in order,
 * to the same worker. Delta chunks received before the first key frame (or after a decoder error) are
 * skipped until the next key frame.
 *
 * in:  { id, buffer: ArrayBuffer (face-frame message), delayMs?: simulated decoding delay }
 * out: { id, header (decodeFrame without the byte views), bitmap: ImageBitmap, depth: Float32Array, decodeMs }
 *      or { id, skipped: true } when a video chunk cannot be decoded yet.
 */
import * as P from "../remote/protocol.js";

const decoders = new Map(); // "eye/axis" -> { decoder, codec, width, height, waiting: [{resolve, reject}] }

function videoDecoder(h) {
	const key = `${h.eye}/${h.axis}`;
	const codec = P.VIDEO_CODECS[P.COLOR_FORMATS[h.colorFormat]];
	const isKey = (h.colorFlags & P.COLOR_KEYFRAME) !== 0;
	let d = decoders.get(key);
	const stale = !d || d.decoder.state === "closed" || d.codec !== codec || d.width !== h.width || d.height !== h.height;
	if (stale) {
		if (!isKey) return null; // must start on a key frame
		if (d && d.decoder.state !== "closed") d.decoder.close();
		d = { codec, width: h.width, height: h.height, waiting: [] };
		d.decoder = new VideoDecoder({
			output: (frame) => d.waiting.shift()?.resolve(frame),
			error: (e) => {
				console.error("VideoDecoder", e);
				for (const w of d.waiting.splice(0)) w.reject(e);
			},
		});
		d.decoder.configure({ codec, codedWidth: h.width, codedHeight: h.height, optimizeForLatency: true });
		decoders.set(key, d);
	}
	return d;
}

async function decodeColor(h) {
	if (!P.isVideoFormat(h.colorFormat)) {
		return createImageBitmap(new Blob([h.color], { type: P.COLOR_FORMATS[h.colorFormat] }), {
			imageOrientation: "none", premultiplyAlpha: "none", colorSpaceConversion: "none",
		});
	}
	const d = videoDecoder(h);
	if (!d) return null;
	const frame = await new Promise((resolve, reject) => {
		d.waiting.push({ resolve, reject });
		d.decoder.decode(new EncodedVideoChunk({
			type: h.colorFlags & P.COLOR_KEYFRAME ? "key" : "delta",
			timestamp: h.frameId,
			data: h.color,
		}));
	});
	try {
		return await createImageBitmap(frame, { imageOrientation: "none", premultiplyAlpha: "none", colorSpaceConversion: "none" });
	} finally {
		frame.close();
	}
}

onmessage = async ({ data: { id, buffer, delayMs } }) => {
	if (delayMs) await new Promise((r) => setTimeout(r, delayMs)); // simulated slow client (testing)
	const t0 = performance.now();
	const h = P.decodeFrame(buffer);
	let bitmap, depthBytes;
	try {
		[bitmap, depthBytes] = await Promise.all([
			decodeColor(h),
			h.depthFlags & P.DEPTH_DEFLATE ? P.inflate(h.depth) : Promise.resolve(h.depth),
		]);
	} catch {
		bitmap = null;
	}
	if (!bitmap) { postMessage({ id, skipped: true }); return; }
	const n = h.width * h.height;
	const q = P.unpackDepth(depthBytes, n, h.width, P.DEPTH_BITS[h.depthFormat], (h.depthFlags & P.DEPTH_DELTA) !== 0);
	const depth = P.depthToWindow(q, h.depthFormat, h.projection, new Float32Array(n));
	const { color, depth: _, ...header } = h;
	postMessage({ id, header, bitmap, depth, decodeMs: performance.now() - t0 }, [bitmap, depth.buffer]);
};
