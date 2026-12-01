/**
 * Face-frame decoder worker (client side): colour image -> ImageBitmap; depth bytes -> inflate ->
 * unpack -> window depth (Float32Array) as the display shaders expect. Keeps the main thread
 * (and the XR frame loop) free.
 *
 * in:  { id, buffer: ArrayBuffer (face-frame message) }
 * out: { id, header (decodeFrame without the byte views), bitmap: ImageBitmap, depth: Float32Array, decodeMs }
 */
import * as P from "../remote/protocol.js";

onmessage = async ({ data: { id, buffer } }) => {
	const t0 = performance.now();
	const h = P.decodeFrame(buffer);
	const [bitmap, depthBytes] = await Promise.all([
		createImageBitmap(new Blob([h.color], { type: P.COLOR_FORMATS[h.colorFormat] }), {
			imageOrientation: "none", premultiplyAlpha: "none", colorSpaceConversion: "none",
		}),
		h.depthFlags & P.DEPTH_DEFLATE ? P.inflate(h.depth) : Promise.resolve(h.depth),
	]);
	const n = h.width * h.height;
	const q = P.unpackDepth(depthBytes, n, h.width, P.DEPTH_BITS[h.depthFormat], (h.depthFlags & P.DEPTH_DELTA) !== 0);
	const depth = P.depthToWindow(q, h.depthFormat, h.projection, new Float32Array(n));
	const { color, depth: _, ...header } = h;
	postMessage({ id, header, bitmap, depth, decodeMs: performance.now() - t0 }, [bitmap, depth.buffer]);
};
