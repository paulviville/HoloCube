/**
 * RemoteFrameSource — requests face frames from a RemoteRenderer over a WebRTC DataChannel.
 * Same interface as LocalFrameSource, but asynchronous: request() sends the face camera and returns;
 * the frame is filled when the answer arrives, with the camera the renderer actually used.
 * Until then the display keeps showing the previous frame, reprojected with its own camera.
 *
 * Protocol: ../remote/protocol.js. Signaling: ../remote/peer.js + RemoteRenderer/server.mjs.
 */
import * as THREE from "../../three/three.module.js";
import { connectPeer } from "../remote/peer.js";
import * as P from "../remote/protocol.js";

const MAX_REQUEST_BUFFER = 64 * 1024; // skip requests while the outgoing buffer is this full

export default class RemoteFrameSource {
	#peer = null;
	#channel = null;
	#frames = new Map(); // "eye/axis" -> FaceFrame
	#textures = new Map(); // FaceFrame -> { color, depth, data }
	#reassembler = new P.Reassembler((buffer) => this.#onMessage(buffer));
	#window = { start: performance.now(), frames: 0, bytes: 0, rtt: 0, decode: 0, render: 0, encode: 0 };

	/** Shown in the GUI. Times in ms; ageMs = age of the displayed frames (now − request time). */
	stats = { state: "disconnected", fps: 0, Mbps: 0, rttMs: 0, ageMs: 0, renderMs: 0, encodeMs: 0, decodeMs: 0 };

	constructor() {
		setInterval(() => this.#updateStats(), 1000);
	}

	get connected() {
		return this.#channel?.readyState === "open";
	}

	connect({ signalUrl, room = "default", iceServers = [] }) {
		this.disconnect();
		this.#peer = connectPeer({
			signalUrl,
			room,
			role: "client",
			iceServers,
			onState: (s) => (this.stats.state = s),
			onChannel: (channel) => {
				this.#channel = channel;
				channel.onmessage = (e) => this.#reassembler.push(e.data);
			},
		});
	}

	disconnect() {
		this.#peer?.close();
		this.#peer = null;
		this.#channel = null;
	}

	/**
	 * @param {import("./FaceFrame.js").default} frame
	 * @param {{sign: number, view: THREE.Matrix4, projection: THREE.Matrix4}} faceCamera
	 * @param {number} frameId
	 */
	request(frame, faceCamera, frameId) {
		this.#frames.set(`${frame.eye}/${frame.axis}`, frame);
		if (!this.connected || this.#channel.bufferedAmount > MAX_REQUEST_BUFFER) return;
		P.sendChunked(this.#channel, P.encodeRequest({
			eye: P.EYES.indexOf(frame.eye),
			axis: P.AXES.indexOf(frame.axis),
			sign: faceCamera.sign,
			frameId,
			requestTime: performance.now(),
			view: faceCamera.view.elements,
			projection: faceCamera.projection.elements,
		}));
	}

	async #onMessage(buffer) {
		if (P.messageType(buffer) !== P.MSG_FRAME) return;
		const h = P.decodeFrame(buffer);
		const frame = this.#frames.get(`${P.EYES[h.eye]}/${P.AXES[h.axis]}`);
		if (!frame) return;

		const t0 = performance.now();
		const [bitmap, depthBytes] = await Promise.all([
			createImageBitmap(new Blob([h.color], { type: P.COLOR_FORMATS[h.colorFormat] }), {
				imageOrientation: "none", premultiplyAlpha: "none", colorSpaceConversion: "none",
			}),
			P.DEPTH_FORMATS[h.depthFormat] === "uint16-deflate" ? P.inflate(h.depth) : h.depth.slice(),
		]);
		// Decoding is asynchronous: drop a frame overtaken by a newer one.
		if (h.frameId <= frame.frameId) { bitmap.close(); return; }
		this.#apply(frame, h, bitmap, new Uint16Array(depthBytes.buffer, depthBytes.byteOffset, depthBytes.byteLength / 2));

		const now = performance.now();
		const w = this.#window;
		w.frames++;
		w.bytes += h.bytes;
		w.rtt += now - h.requestTime;
		w.decode += now - t0;
		w.render += h.renderMs;
		w.encode += h.encodeMs;
	}

	#apply(frame, h, bitmap, depth16) {
		let t = this.#textures.get(frame);
		if (!t || t.width !== h.width || t.height !== h.height) {
			if (t) { t.color.dispose(); t.depth.dispose(); }
			const color = new THREE.Texture();
			color.colorSpace = THREE.SRGBColorSpace; // the image holds sRGB values (sampled as linear)
			color.flipY = false;                     // rows are already bottom-to-top
			color.generateMipmaps = false;
			color.minFilter = color.magFilter = THREE.LinearFilter;
			const data = new Float32Array(h.width * h.height);
			const depth = new THREE.DataTexture(data, h.width, h.height, THREE.RedFormat, THREE.FloatType);
			depth.minFilter = depth.magFilter = THREE.NearestFilter; // never interpolate depth across edges
			t = { color, depth, data, width: h.width, height: h.height };
			this.#textures.set(frame, t);
		}
		const previous = t.color.image;
		t.color.image = bitmap;
		t.color.needsUpdate = true;
		if (previous instanceof ImageBitmap) previous.close();
		for (let i = 0; i < t.data.length; i++) t.data[i] = depth16[i] / 65535;
		t.depth.needsUpdate = true;

		frame.color = t.color;
		frame.depth = t.depth;
		frame.setCamera(new THREE.Matrix4().fromArray(h.view), new THREE.Matrix4().fromArray(h.projection));
		frame.sign = h.sign;
		frame.frameId = h.frameId;
		frame.requestTime = h.requestTime;
		frame.receiveTime = performance.now();
	}

	#updateStats() {
		const w = this.#window;
		const now = performance.now();
		const seconds = (now - w.start) / 1000;
		const n = w.frames || 1;
		const s = this.stats;
		s.fps = +(w.frames / seconds).toFixed(1);
		s.Mbps = +((w.bytes * 8) / 1e6 / seconds).toFixed(2);
		s.rttMs = +(w.rtt / n).toFixed(1);
		s.decodeMs = +(w.decode / n).toFixed(1);
		s.renderMs = +(w.render / n).toFixed(1);
		s.encodeMs = +(w.encode / n).toFixed(1);
		const ages = [...this.#textures.keys()].filter((f) => f.visible).map((f) => now - f.requestTime);
		s.ageMs = ages.length ? +(ages.reduce((a, b) => a + b, 0) / ages.length).toFixed(1) : 0;
		Object.assign(w, { start: now, frames: 0, bytes: 0, rtt: 0, decode: 0, render: 0, encode: 0 });
	}
}
