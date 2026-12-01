/**
 * HoloCubeDisplay — the visible objects of the HoloCube for one eye:
 *   - `box`:   translucent box + edges marking the display volume,
 *   - `faces`: three face quads (one per axis) carrying the face frames.
 *
 * Each face quad is placed on the side (+0.5 / -0.5) its current frame was rendered for,
 * and its material reads the frame's own camera matrices (see FaceFrame).
 * Paper: §"Holocube", §"Display, Filtering, and Occlusion". Slides 10–12 ("Visibilité").
 */
import * as THREE from "../three/three.module.js";
import { AXES } from "./HoloCube.js";
import FaceMaterial from "./materials/FaceMaterial.js";
import PickingMaterial from "./materials/PickingMaterial.js";

export default class HoloCubeDisplay {
	#holoCube;
	#frames;
	#quads = {};
	#materials = {};

	box = new THREE.Group();
	faces = new THREE.Group();

	/**
	 * @param {import("./HoloCube.js").default} holoCube
	 * @param {Record<string, import("./frames/FaceFrame.js").default>} frames  one FaceFrame per axis
	 */
	constructor(holoCube, frames) {
		this.#holoCube = holoCube;
		this.#frames = frames;

		const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
		this.box.add(
			new THREE.Mesh(boxGeometry, new THREE.MeshLambertMaterial({ color: 0xdddddd, transparent: true, opacity: 0.1 })),
			new THREE.LineSegments(new THREE.EdgesGeometry(boxGeometry), new THREE.LineBasicMaterial({ color: 0x0000ff })),
		);

		const quadGeometry = new THREE.PlaneGeometry(1, 1);
		for (const axis of AXES) {
			this.#materials[axis] = { display: new FaceMaterial(), picking: new PickingMaterial() };
			const quad = new THREE.Mesh(quadGeometry, this.#materials[axis].display);
			quad.position[axis] = 0.5;
			quad.lookAt(new THREE.Vector3().setComponent(AXES.indexOf(axis), 1));
			this.#quads[axis] = quad;
			this.faces.add(quad);
		}
	}

	/** Switch the face quads between the display material and the picking material. */
	set picking(enabled) {
		for (const axis of AXES) {
			this.#quads[axis].material = enabled ? this.#materials[axis].picking : this.#materials[axis].display;
		}
	}

	set colorGain(value) {
		for (const axis of AXES) this.#materials[axis].display.uniforms.colorGain.value = value;
	}

	/** Pipeline stage shown by the face quads (src/render/stages.js `value`). */
	set stage(value) {
		for (const axis of AXES) this.#materials[axis].display.uniforms.stage.value = value;
	}

	/** Restrict the face quads to a render layer (used to show each eye's faces to that eye only in XR). */
	setFaceLayer(layer) {
		this.faces.layers.set(layer);
		for (const axis of AXES) this.#quads[axis].layers.set(layer);
	}

	setPickingRay(origin, direction, radius) {
		for (const axis of AXES) {
			const u = this.#materials[axis].picking.uniforms;
			u.rayOrigin.value.copy(origin);
			u.rayDirection.value.copy(direction).normalize();
			u.rayRadius.value = radius;
		}
	}

	/** Sync transforms with Tl and uniforms with the current frames. Call once per rendered frame. */
	update() {
		const position = this.#holoCube.displayPosition;
		const rotation = this.#holoCube.displayRotation;
		const extent = this.#holoCube.displayExtent;
		for (const group of [this.box, this.faces]) {
			group.position.copy(position);
			group.quaternion.copy(rotation);
			group.scale.copy(extent);
		}

		const Tl = this.#holoCube.Tl;
		const TrInverse = this.#holoCube.TrInverse;
		for (const axis of AXES) {
			const frame = this.#frames[axis];
			this.#quads[axis].position[axis] = 0.5 * frame.sign;
			this.#quads[axis].visible = frame.visible && frame.depth !== null;
			for (const material of Object.values(this.#materials[axis])) {
				const u = material.uniforms;
				if (u.tColor) u.tColor.value = frame.color;
				u.tDepth.value = frame.depth;
				u.invFaceProjection.value = frame.invProjection;
				u.invFaceView.value = frame.invView;
				u.TrInverse.value = TrInverse;
				u.Tl.value = Tl;
			}
		}
	}
}
