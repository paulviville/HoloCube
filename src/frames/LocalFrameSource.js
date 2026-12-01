/**
 * LocalFrameSource — renders the "remote" scene in-process into float render targets.
 * Same interface as RemoteFrameSource: request(frame, faceCamera, frameId) fills `frame`.
 * Used as the reference implementation and for paper figures (no network in the loop).
 */
import * as THREE from "../../three/three.module.js";

const RENDER_TARGET_OPTIONS = {
	minFilter: THREE.NearestFilter,
	magFilter: THREE.NearestFilter,
	format: THREE.RGBAFormat,
	type: THREE.FloatType,
};

export default class LocalFrameSource {
	#renderer;
	#scene;
	#camera = new THREE.PerspectiveCamera();
	#targets = new Map(); // FaceFrame -> WebGLRenderTarget

	constructor(renderer, scene, { width = 2048, height = 2048 } = {}) {
		this.#renderer = renderer;
		this.#scene = scene;
		this.width = width;
		this.height = height;
		this.#camera.matrixAutoUpdate = false;
	}

	#targetFor(frame) {
		let target = this.#targets.get(frame);
		if (!target) {
			target = new THREE.WebGLRenderTarget(this.width, this.height, RENDER_TARGET_OPTIONS);
			target.depthTexture = new THREE.DepthTexture(this.width, this.height);
			target.depthTexture.format = THREE.DepthFormat;
			target.depthTexture.type = THREE.FloatType;
			this.#targets.set(frame, target);
		}
		return target;
	}

	/**
	 * Render one face frame immediately.
	 * @param {import("./FaceFrame.js").default} frame
	 * @param {{sign: number, view: THREE.Matrix4, projection: THREE.Matrix4}} faceCamera
	 * @param {number} frameId
	 */
	request(frame, faceCamera, frameId) {
		const target = this.#targetFor(frame);
		const camera = this.#camera;
		camera.matrixWorldInverse.copy(faceCamera.view);
		camera.matrixWorld.copy(faceCamera.view).invert();
		camera.projectionMatrix.copy(faceCamera.projection);
		camera.projectionMatrixInverse.copy(faceCamera.projection).invert();

		const previous = this.#renderer.getRenderTarget();
		this.#renderer.setRenderTarget(target);
		this.#renderer.render(this.#scene, camera);
		this.#renderer.setRenderTarget(previous);

		frame.color = target.texture; // (re)assign: another source may have replaced them
		frame.depth = target.depthTexture;
		frame.setCamera(faceCamera.view, faceCamera.projection);
		frame.sign = faceCamera.sign;
		frame.frameId = frameId;
		frame.requestTime = frame.receiveTime = performance.now();
	}

	dispose() {
		for (const target of this.#targets.values()) {
			target.depthTexture.dispose();
			target.dispose();
		}
		this.#targets.clear();
	}
}
