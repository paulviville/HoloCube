/**
 * Picker — screen-space picking against the reconstructed remote surface.
 *  1. render the face quads with PickingMaterial into a low-resolution world-position buffer,
 *  2. read it back and keep the candidate hit closest to the ray origin.
 * Paper: §"Interactions: Picking, Pointers, and Annotations", §"Limitations" (buffer size vs radius).
 */
import * as THREE from "../three/three.module.js";

export default class Picker {
	#renderer;
	#target;
	#pixels;

	constructor(renderer, { width = 1024, height = 1024 } = {}) {
		this.#renderer = renderer;
		this.#target = new THREE.WebGLRenderTarget(width, height, {
			minFilter: THREE.NearestFilter,
			magFilter: THREE.NearestFilter,
			format: THREE.RGBAFormat,
			type: THREE.FloatType,
		});
		this.#target.depthTexture = new THREE.DepthTexture(width, height);
		this.#target.depthTexture.type = THREE.FloatType;
		this.#pixels = new Float32Array(4 * width * height);
	}

	get target() { return this.#target; }

	/**
	 * @param {import("./HoloCubeDisplay.js").default} display
	 * @param {THREE.Camera} camera   the local camera (or one XR eye camera)
	 * @param {THREE.Vector3} origin  ray origin, local space
	 * @returns {THREE.Vector3 | undefined} closest hit in local space
	 */
	pick(display, camera, origin) {
		const renderer = this.#renderer;
		const previousTarget = renderer.getRenderTarget();
		const previousClear = new THREE.Color();
		renderer.getClearColor(previousClear);
		const previousAlpha = renderer.getClearAlpha();

		display.picking = true;
		renderer.setRenderTarget(this.#target);
		renderer.setClearColor(0x000000, 0);
		renderer.clear();
		renderer.render(display.faces, camera);
		display.picking = false;

		renderer.setClearColor(previousClear, previousAlpha);
		renderer.setRenderTarget(previousTarget);

		const { width, height } = this.#target;
		renderer.readRenderTargetPixels(this.#target, 0, 0, width, height, this.#pixels);

		const px = this.#pixels;
		let best = Infinity;
		let hit;
		for (let i = 0; i < px.length; i += 4) {
			if (px[i + 3] !== 1) continue;
			const dx = px[i] - origin.x, dy = px[i + 1] - origin.y, dz = px[i + 2] - origin.z;
			const d = dx * dx + dy * dy + dz * dz;
			if (d < best) {
				best = d;
				hit = (hit ?? new THREE.Vector3()).set(px[i], px[i + 1], px[i + 2]);
			}
		}
		return hit;
	}
}
