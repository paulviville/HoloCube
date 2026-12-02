/**
 * HoloCube remote rendering protocol (binary, little-endian), shared by HoloCube (client)
 * and RemoteRenderer. See docs/REMOTE.md.
 *
 * FACE REQUEST (client -> renderer), 280 bytes
 *   0  u8   type = 1
 *   1  u8   eye          0 = left, 1 = right
 *   2  u8   axis         0 = x, 1 = y, 2 = z
 *   3  i8   sign         +1 / -1: which face of the axis
 *   4  u32  frameId
 *   8  f64  requestTime  client clock (performance.now), echoed back
 *  16  f64  view[16]        face camera view matrix, remote space, column-major
 * 144  f64  projection[16]  face camera projection matrix, column-major
 * 272  u8   displayType   DISPLAY_TYPES index: 0 cube (HoloCube), 1 sphere (HoloSphere: one frame per
 *                       eye, axis 0, sign +1), 2 scan (HoloScan: one frame, centre eye, axis 0, sign +1).
 *                       A 272-byte request (older clients) is a cube.
 * 273  7 bytes reserved
 *
 * FACE FRAME (renderer -> client), 296-byte header + colour bytes + depth bytes
 *   0  u8   type = 2
 *   1  u8   eye,  2 u8 axis,  3 i8 sign,  4 u32 frameId,  8 f64 requestTime   (copied from the request)
 *  16  f32  renderMs     time to render + read back
 *  20  f32  encodeMs     time to encode colour + depth
 *  24  u16  width,  26 u16 height
 *  28  u8   colorFormat  COLOR_FORMATS index (image bytes; rows bottom-to-top, sRGB)
 *  29  u8   depthFormat  DEPTH_FORMATS index (see "Depth encoding" below; rows bottom-to-top)
 *  30  u8   depthFlags   DEPTH_DEFLATE | DEPTH_DELTA
 *  31  u8   colorFlags   COLOR_KEYFRAME (video formats: the chunk is a key frame)
 *  32  u32  colorBytes,  36 u32 depthBytes
 *  40  f64  view[16],  168 f64 projection[16]   the camera actually used (copied from the request)
 * 296  colour bytes, then depth bytes
 *
 * KEY-FRAME REQUEST (client -> renderer), 4 bytes: u8 type = 3, u8 eye, u8 axis, u8 reserved.
 *   Sent when a video face stream cannot be decoded (no key frame yet, decoder error, frames dropped):
 *   the renderer makes the next frame of that stream a key frame.
 *
 * TRANSPORT: every DataChannel message is a chunk: u32 messageId, u16 index, u16 count, payload.
 * Messages larger than CHUNK_PAYLOAD are split; the channel is ordered and reliable.
 */

export const MSG_REQUEST = 1;
export const MSG_FRAME = 2;
export const MSG_KEY_REQUEST = 3;
export const EYES = ["left", "right"];
export const DISPLAY_TYPES = ["cube", "sphere", "scan"];
export const AXES = ["x", "y", "z"];
/**
 * Colour formats. image/*: one still image per frame. video/*: one WebCodecs EncodedVideoChunk per frame,
 * from one encoder per (client, eye, axis); chunks of a face arrive in order and must all be decoded
 * (delta frames depend on the previous ones). H.264 chunks are Annex B (no decoder description needed).
 */
export const COLOR_FORMATS = ["image/jpeg", "image/webp", "image/png", "video/h264", "video/vp9", "video/av1"];
export const VIDEO_CODECS = { "video/h264": "avc1.640033", "video/vp9": "vp09.00.40.08", "video/av1": "av01.0.08M.08" };
export const COLOR_KEYFRAME = 1;
export const isVideoFormat = (index) => COLOR_FORMATS[index].startsWith("video/");
/**
 * Depth encoding. Each texel becomes an integer q in [0, M-1], M = 2^bits - 1 meaning background (far plane).
 *   window16: q = round(window depth × 65535), window depth in [0, 1] (non-linear in distance)
 *   linear16 / linear12 / linear8: q = round(t × (M-1)), t = (distance − near) / (far − near) along the face normal,
 *     i.e. linear inside the box (near = facing face, far = opposite face). near and far come from the projection.
 * Flags: DEPTH_DELTA (12/16 bits): per-row difference to the left neighbour (mod 2^16), then the high bytes of all
 *   texels followed by the low bytes; DEPTH_DEFLATE: the result is deflated.
 */
export const DEPTH_FORMATS = ["window16", "linear16", "linear12", "linear8"];
export const DEPTH_BITS = [16, 16, 12, 8];
export const DEPTH_DEFLATE = 1;
export const DEPTH_DELTA = 2;

const REQUEST_BYTES = 280;
const FRAME_HEADER_BYTES = 296;

function writeMatrix(view, offset, elements) {
	for (let i = 0; i < 16; i++) view.setFloat64(offset + i * 8, elements[i], true);
}
function readMatrix(view, offset) {
	const m = new Array(16);
	for (let i = 0; i < 16; i++) m[i] = view.getFloat64(offset + i * 8, true);
	return m;
}

/** @param {{eye:number, axis:number, sign:number, frameId:number, requestTime:number, view:number[], projection:number[], displayType?:number}} r */
export function encodeRequest(r) {
	const buffer = new ArrayBuffer(REQUEST_BYTES);
	const v = new DataView(buffer);
	v.setUint8(0, MSG_REQUEST);
	v.setUint8(1, r.eye);
	v.setUint8(2, r.axis);
	v.setInt8(3, r.sign);
	v.setUint32(4, r.frameId, true);
	v.setFloat64(8, r.requestTime, true);
	writeMatrix(v, 16, r.view);
	writeMatrix(v, 144, r.projection);
	v.setUint8(272, r.displayType ?? 0);
	return buffer;
}

export function decodeRequest(buffer) {
	const v = new DataView(buffer);
	return {
		eye: v.getUint8(1), axis: v.getUint8(2), sign: v.getInt8(3),
		frameId: v.getUint32(4, true), requestTime: v.getFloat64(8, true),
		view: readMatrix(v, 16), projection: readMatrix(v, 144),
		displayType: buffer.byteLength > 272 ? v.getUint8(272) : 0,
	};
}

/**
 * @param {object} h  request fields + renderMs, encodeMs, width, height, colorFormat, depthFormat, depthFlags
 * @param {Uint8Array} color
 * @param {Uint8Array} depth
 */
export function encodeFrame(h, color, depth) {
	const out = new Uint8Array(FRAME_HEADER_BYTES + color.byteLength + depth.byteLength);
	const v = new DataView(out.buffer);
	v.setUint8(0, MSG_FRAME);
	v.setUint8(1, h.eye);
	v.setUint8(2, h.axis);
	v.setInt8(3, h.sign);
	v.setUint32(4, h.frameId, true);
	v.setFloat64(8, h.requestTime, true);
	v.setFloat32(16, h.renderMs, true);
	v.setFloat32(20, h.encodeMs, true);
	v.setUint16(24, h.width, true);
	v.setUint16(26, h.height, true);
	v.setUint8(28, h.colorFormat);
	v.setUint8(29, h.depthFormat);
	v.setUint8(30, h.depthFlags);
	v.setUint8(31, h.colorFlags ?? 0);
	v.setUint32(32, color.byteLength, true);
	v.setUint32(36, depth.byteLength, true);
	writeMatrix(v, 40, h.view);
	writeMatrix(v, 168, h.projection);
	out.set(color, FRAME_HEADER_BYTES);
	out.set(depth, FRAME_HEADER_BYTES + color.byteLength);
	return out.buffer;
}

export function decodeFrame(buffer) {
	const v = new DataView(buffer);
	const colorBytes = v.getUint32(32, true);
	const depthBytes = v.getUint32(36, true);
	return {
		eye: v.getUint8(1), axis: v.getUint8(2), sign: v.getInt8(3),
		frameId: v.getUint32(4, true), requestTime: v.getFloat64(8, true),
		renderMs: v.getFloat32(16, true), encodeMs: v.getFloat32(20, true),
		width: v.getUint16(24, true), height: v.getUint16(26, true),
		colorFormat: v.getUint8(28), depthFormat: v.getUint8(29), depthFlags: v.getUint8(30), colorFlags: v.getUint8(31),
		view: readMatrix(v, 40), projection: readMatrix(v, 168),
		color: new Uint8Array(buffer, FRAME_HEADER_BYTES, colorBytes),
		depth: new Uint8Array(buffer, FRAME_HEADER_BYTES + colorBytes, depthBytes),
		bytes: buffer.byteLength,
	};
}

export const messageType = (buffer) => new DataView(buffer).getUint8(0);

/// Chunking

const CHUNK_HEADER = 8;
export const CHUNK_PAYLOAD = 64 * 1024 - CHUNK_HEADER;
let nextMessageId = 1;

/** Send an ArrayBuffer on a DataChannel, split into chunks. */
export function sendChunked(channel, buffer) {
	const id = nextMessageId++ >>> 0;
	const count = Math.max(1, Math.ceil(buffer.byteLength / CHUNK_PAYLOAD));
	for (let i = 0; i < count; i++) {
		const payload = new Uint8Array(buffer, i * CHUNK_PAYLOAD, Math.min(CHUNK_PAYLOAD, buffer.byteLength - i * CHUNK_PAYLOAD));
		const chunk = new Uint8Array(CHUNK_HEADER + payload.byteLength);
		const v = new DataView(chunk.buffer);
		v.setUint32(0, id, true);
		v.setUint16(4, i, true);
		v.setUint16(6, count, true);
		chunk.set(payload, CHUNK_HEADER);
		channel.send(chunk.buffer);
	}
}

/** Reassembles chunks (ordered channel) and calls onMessage(ArrayBuffer) for each complete message. */
export class Reassembler {
	#id = -1;
	#parts = [];
	#size = 0;

	constructor(onMessage) {
		this.onMessage = onMessage;
	}

	push(chunk) {
		const v = new DataView(chunk);
		const id = v.getUint32(0, true), index = v.getUint16(4, true), count = v.getUint16(6, true);
		if (index === 0) { this.#id = id; this.#parts = []; this.#size = 0; }
		if (id !== this.#id || index !== this.#parts.length) return; // incomplete message, drop
		const payload = new Uint8Array(chunk, CHUNK_HEADER);
		this.#parts.push(payload);
		this.#size += payload.byteLength;
		if (this.#parts.length < count) return;
		const out = new Uint8Array(this.#size);
		let offset = 0;
		for (const p of this.#parts) { out.set(p, offset); offset += p.byteLength; }
		this.#parts = [];
		this.onMessage(out.buffer);
	}
}

/// Compression helpers (CompressionStream, available in browsers)

export async function deflate(bytes) {
	return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
}
export async function inflate(bytes) {
	return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
}

/// Depth encoding / decoding (see DEPTH_FORMATS)

/**
 * Quantized depth values -> bytes (before deflate).
 * @param {Uint16Array} q  one value per texel, rows bottom-to-top
 */
export function packDepth(q, width, bits, delta) {
	const n = q.length;
	if (bits <= 8) return Uint8Array.from(q);
	let v = q;
	if (delta) {
		v = new Uint16Array(n);
		for (let i = 0; i < n; i++) v[i] = (q[i] - (i % width ? q[i - 1] : 0)) & 0xffff;
		const out = new Uint8Array(2 * n);
		for (let i = 0; i < n; i++) { out[i] = v[i] >> 8; out[n + i] = v[i] & 255; }
		return out;
	}
	return new Uint8Array(v.buffer.slice(0));
}

/** Bytes (after inflate) -> quantized depth values. */
export function unpackDepth(bytes, n, width, bits, delta) {
	if (bits <= 8) return Uint16Array.from(bytes.subarray(0, n));
	if (!delta) return new Uint16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + 2 * n));
	const q = new Uint16Array(n);
	for (let i = 0; i < n; i++) {
		const d = (bytes[i] << 8) | bytes[n + i];
		q[i] = (d + (i % width ? q[i - 1] : 0)) & 0xffff;
	}
	return q;
}

/** near / far distances of a (column-major) perspective projection. */
export function projectionNearFar(p) {
	const A = p[10], B = p[14];
	return { near: B / (A - 1), far: B / (A + 1), A, B };
}

/**
 * Quantized depth -> window depth in [0, 1] (1 = background), as the display shaders expect.
 * @param {Float32Array} out
 */
export function depthToWindow(q, format, projection, out) {
	const bits = DEPTH_BITS[format];
	const M = 2 ** bits - 1;
	if (DEPTH_FORMATS[format] === "window16") {
		for (let i = 0; i < q.length; i++) out[i] = q[i] / 65535;
		return out;
	}
	const { near, far, A, B } = projectionNearFar(projection);
	const scale = (far - near) / (M - 1);
	for (let i = 0; i < q.length; i++) {
		if (q[i] >= M) { out[i] = 1; continue; }
		const distance = near + q[i] * scale;
		out[i] = ((B - A * distance) / distance) * 0.5 + 0.5; // ndc z = (A·z + B) / −z with z = −distance
	}
	return out;
}

/// Key-frame request

export function encodeKeyRequest(eye, axis) {
	return new Uint8Array([MSG_KEY_REQUEST, eye, axis, 0]).buffer;
}
export function decodeKeyRequest(buffer) {
	const b = new Uint8Array(buffer);
	return { eye: b[1], axis: b[2] };
}
