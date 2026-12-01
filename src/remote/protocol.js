/**
 * HoloCube remote rendering protocol (binary, little-endian), shared by HoloCube (client)
 * and RemoteRenderer. See docs/REMOTE.md.
 *
 * FACE REQUEST (client -> renderer), 272 bytes
 *   0  u8   type = 1
 *   1  u8   eye          0 = left, 1 = right
 *   2  u8   axis         0 = x, 1 = y, 2 = z
 *   3  i8   sign         +1 / -1: which face of the axis
 *   4  u32  frameId
 *   8  f64  requestTime  client clock (performance.now), echoed back
 *  16  f64  view[16]        face camera view matrix, remote space, column-major
 * 144  f64  projection[16]  face camera projection matrix, column-major
 *
 * FACE FRAME (renderer -> client), 296-byte header + colour bytes + depth bytes
 *   0  u8   type = 2
 *   1  u8   eye,  2 u8 axis,  3 i8 sign,  4 u32 frameId,  8 f64 requestTime   (copied from the request)
 *  16  f32  renderMs     time to render + read back
 *  20  f32  encodeMs     time to encode colour + depth
 *  24  u16  width,  26 u16 height
 *  28  u8   colorFormat  COLOR_FORMATS index (image bytes; rows bottom-to-top, sRGB)
 *  29  u8   depthFormat  DEPTH_FORMATS index (Uint16 window depth, 65535 = far/background; rows bottom-to-top)
 *  30  u16  reserved
 *  32  u32  colorBytes,  36 u32 depthBytes
 *  40  f64  view[16],  168 f64 projection[16]   the camera actually used (copied from the request)
 * 296  colour bytes, then depth bytes
 *
 * TRANSPORT: every DataChannel message is a chunk: u32 messageId, u16 index, u16 count, payload.
 * Messages larger than CHUNK_PAYLOAD are split; the channel is ordered and reliable.
 */

export const MSG_REQUEST = 1;
export const MSG_FRAME = 2;
export const EYES = ["left", "right"];
export const AXES = ["x", "y", "z"];
export const COLOR_FORMATS = ["image/jpeg", "image/webp", "image/png"];
export const DEPTH_FORMATS = ["uint16", "uint16-deflate"];

const REQUEST_BYTES = 272;
const FRAME_HEADER_BYTES = 296;

function writeMatrix(view, offset, elements) {
	for (let i = 0; i < 16; i++) view.setFloat64(offset + i * 8, elements[i], true);
}
function readMatrix(view, offset) {
	const m = new Array(16);
	for (let i = 0; i < 16; i++) m[i] = view.getFloat64(offset + i * 8, true);
	return m;
}

/** @param {{eye:number, axis:number, sign:number, frameId:number, requestTime:number, view:number[], projection:number[]}} r */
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
	return buffer;
}

export function decodeRequest(buffer) {
	const v = new DataView(buffer);
	return {
		eye: v.getUint8(1), axis: v.getUint8(2), sign: v.getInt8(3),
		frameId: v.getUint32(4, true), requestTime: v.getFloat64(8, true),
		view: readMatrix(v, 16), projection: readMatrix(v, 144),
	};
}

/**
 * @param {object} h  request fields + renderMs, encodeMs, width, height, colorFormat, depthFormat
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
		colorFormat: v.getUint8(28), depthFormat: v.getUint8(29),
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
