/**
 * RemoteFrameSource — requests face frames from a RemoteRenderer over a WebRTC DataChannel.
 * Same interface as LocalFrameSource, but asynchronous: request() sends the face camera and returns;
 * the frame is filled when the answer arrives, with the camera the renderer actually used.
 * Until then the display keeps showing the previous frame, reprojected with its own camera.
 *
 * Protocol: ../remote/protocol.js. Signaling: ../remote/peer.js + RemoteRenderer/server.mjs.
 */
import * as THREE from "../../three/three.module.js";
import { connectClient } from "../remote/peer.js";
import * as P from "../remote/protocol.js";

const MAX_REQUEST_BUFFER = 64 * 1024; // skip requests while the outgoing buffer is this full

export default class RemoteFrameSource {
	#peer = null;
	#channel = null;
	#frames = new Map(); // "eye/axis" -> FaceFrame
	#textures = new Map(); // FaceFrame -> { color, depth, data }
	#reassembler = new P.Reassembler((buffer) => this.#onMessage(buffer));
	#window = { start: performance.now(), frames: 0, bytes: 0, rtt: 0, decode: 0, render: 0, encode: 0 };
	#decoding = new Map(); // "eye/axis" -> { busy, next: ArrayBuffer | null }
	#workers = [];
	#jobs = new Map();
	#nextJob = 0;

	/** Shown in the GUI. Times in ms; ageMs = age of the displayed frames (now − request time). */
	stats = { state: "disconnected", fps: 0, Mbps: 0, rttMs: 0, ageMs: 0, renderMs: 0, encodeMs: 0, decodeMs: 0 };

	constructor({ workers = 2 } = {}) {
		setInterval(() => this.#updateStats(), 1000);
		for (let i = 0; i < workers; i++) {
			const worker = new Worker(new URL("./frameDecoder.worker.js", import.meta.url), { type: "module" });
			worker.busy = 0;
			worker.onmessage = ({ data }) => {
				worker.busy--;
				this.#jobs.get(data.id)(data);
				this.#jobs.delete(data.id);
			};
			this.#workers.push(worker);
		}
	}

	get connected() {
		return this.#channel?.readyState === "open";
	}

	connect({ signalUrl, room = "default", iceServers = [] }) {
		this.disconnect();
		this.#peer = connectClient({
			signalUrl,
			room,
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

	/**
	 * Decoding runs in a worker pool. Per face, at most one frame is being decoded; frames arriving
	 * meanwhile replace each other (only the latest is decoded next).
	 */
	#onMessage(buffer) {
		if (P.messageType(buffer) !== P.MSG_FRAME) return;
		const h = P.decodeFrame(buffer);
		const key = `${P.EYES[h.eye]}/${P.AXES[h.axis]}`;
		const frame = this.#frames.get(key);
		if (!frame) return;
		this.#window.bytes += h.bytes;
		if (P.isVideoFormat(h.colorFormat)) { this.#decodeVideo(frame, key, buffer); return; }
		if (h.frameId <= frame.frameId) return;
		const slot = this.#decoding.get(key) ?? { busy: false, next: null };
		this.#decoding.set(key, slot);
		slot.next = buffer;
		if (!slot.busy) this.#decodeNext(frame, slot);
	}

	async #decodeNext(frame, slot) {
		slot.busy = true;
		while (slot.next) {
			const buffer = slot.next;
			slot.next = null;
			const result = await this.#decode(buffer);
			if (result.skipped) continue; // undecodable frame
			const { header: h, bitmap, depth, decodeMs } = result;
			if (h.frameId <= frame.frameId) { bitmap.close(); continue; } // overtaken by a newer frame
			this.#apply(frame, h, bitmap, depth);
			const w = this.#window;
			w.frames++;
			w.rtt += performance.now() - h.requestTime;
			w.decode += decodeMs;
			w.render += h.renderMs;
			w.encode += h.encodeMs;
		}
		slot.busy = false;
	}

	/** Video colour: every chunk of a face stream goes, in order, to the same worker (its decoder). */
	async #decodeVideo(frame, key, buffer) {
		const worker = this.#workers[(P.EYES.indexOf(frame.eye) * 3 + P.AXES.indexOf(frame.axis)) % this.#workers.length];
		const result = await this.#decode(buffer, worker);
		if (result.skipped) return;
		const { header: h, bitmap, depth, decodeMs } = result;
		if (h.frameId <= frame.frameId) { bitmap.close(); return; }
		this.#apply(frame, h, bitmap, depth);
		const w = this.#window;
		w.frames++;
		w.rtt += performance.now() - h.requestTime;
		w.decode += decodeMs;
		w.render += h.renderMs;
		w.encode += h.encodeMs;
	}

	#decode(buffer, chosen = null) {
		const worker = chosen ?? this.#workers.reduce((a, b) => (b.busy < a.busy ? b : a));
		worker.busy++;
		const id = this.#nextJob++;
		return new Promise((resolve) => {
			this.#jobs.set(id, resolve);
			worker.postMessage({ id, buffer }, [buffer]);
		});
	}

	#apply(frame, h, bitmap, depthData) {
		let t = this.#textures.get(frame);
		if (!t || t.width !== h.width || t.height !== h.height) {
			if (t) { t.color.dispose(); t.depth.dispose(); }
			const color = new THREE.Texture();
			color.colorSpace = THREE.SRGBColorSpace; // the image holds sRGB values (sampled as linear)
			color.flipY = false;                     // rows are already bottom-to-top
			color.generateMipmaps = false;
			color.minFilter = color.magFilter = THREE.LinearFilter;
			const depth = new THREE.DataTexture(depthData, h.width, h.height, THREE.RedFormat, THREE.FloatType);
			depth.minFilter = depth.magFilter = THREE.NearestFilter; // never interpolate depth across edges
			t = { color, depth, width: h.width, height: h.height };
			this.#textures.set(frame, t);
		}
		const previous = t.color.image;
		t.color.image = bitmap;
		t.color.needsUpdate = true;
		if (previous instanceof ImageBitmap) previous.close();
		t.depth.image.data = depthData; // window depth, decoded by the worker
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
