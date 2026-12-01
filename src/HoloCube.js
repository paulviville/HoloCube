/**
 * HoloCube — the coordinate framework linking the local scene and the remote scene.
 *
 * A unit cube [-0.5, 0.5]^3 is defined in MODEL space and placed twice:
 *   - Tl (local transform):  model -> local space.  Places the DISPLAY (the box seen in the local scene).
 *   - Tr (remote transform): model -> remote space. Places the VIEWPORT (the region of the remote scene shown).
 *
 * Conversions (column-vector convention, p' = M p):
 *   Local-to-Model  = Tl^-1        Model-to-Local  = Tl
 *   Remote-to-Model = Tr^-1        Model-to-Remote = Tr
 *   Local-to-Remote = Tr · Tl^-1   Remote-to-Local = Tl · Tr^-1
 *
 * Scale normalization (optional, `normalizeScale`, on by default): the display inherits the aspect ratio
 * of the viewport, so the remote content keeps its proportions while the display stays at a size suited
 * to the viewer, whatever the viewport size.
 *   on:  Tl = T(displayPosition) · R(displayRotation) · S(displayScale) · S(viewportScale / max(viewportScale))
 *   off: Tl = T(displayPosition) · R(displayRotation) · S(displayScale)
 *
 * Paper: §"Holocube", §"Finding Visible Faces", §"Computing the Off-Axis Projection Matrix". Slides 5–14.
 */
import * as THREE from "../three/three.module.js";

export const AXES = ["x", "y", "z"];

/**
 * Face corners in model space, for the +0.5 face and the -0.5 face of each axis.
 * Corner order: [0] origin corner, [1] = origin + right edge, [2] = origin + up edge.
 */
const FACE_CORNERS = {
	"+": {
		x: [new THREE.Vector3(0.5, -0.5, 0.5), new THREE.Vector3(0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5)],
		y: [new THREE.Vector3(-0.5, 0.5, 0.5), new THREE.Vector3(0.5, 0.5, 0.5), new THREE.Vector3(-0.5, 0.5, -0.5)],
		z: [new THREE.Vector3(-0.5, -0.5, 0.5), new THREE.Vector3(0.5, -0.5, 0.5), new THREE.Vector3(-0.5, 0.5, 0.5)],
	},
	"-": {
		x: [new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(-0.5, -0.5, 0.5), new THREE.Vector3(-0.5, 0.5, -0.5)],
		y: [new THREE.Vector3(0.5, -0.5, 0.5), new THREE.Vector3(-0.5, -0.5, 0.5), new THREE.Vector3(0.5, -0.5, -0.5)],
		z: [new THREE.Vector3(0.5, -0.5, -0.5), new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, -0.5)],
	},
};

/**
 * Off-axis (generalized perspective) camera for a planar screen, after Kooima (2008).
 * @param {THREE.Vector3} eye        eye position, same space as the corners
 * @param {THREE.Vector3[]} corners  [origin, origin+right, origin+up] of the screen
 * @param {number} depth             distance from near to far plane (box extent along the face normal)
 * @returns {{view: THREE.Matrix4, projection: THREE.Matrix4, near: number, far: number}}
 */
export function offAxisCamera(eye, corners, depth) {
	// Orthonormal screen basis: right, up, normal (towards the eye).
	const right = new THREE.Vector3().subVectors(corners[1], corners[0]).normalize();
	const up = new THREE.Vector3().subVectors(corners[2], corners[0]).normalize();
	const normal = new THREE.Vector3().crossVectors(right, up).normalize();

	// Eye-to-corner vectors.
	const v0 = corners[0].clone().sub(eye);
	const v1 = corners[1].clone().sub(eye);
	const v2 = corners[2].clone().sub(eye);

	// Near plane on the screen (the facing face), far plane on the opposite face.
	const near = -v0.dot(normal);
	const far = near + depth;

	// Frustum extents on the near plane.
	const l = right.dot(v0);
	const r = right.dot(v1);
	const b = up.dot(v0);
	const t = up.dot(v2);

	const projection = new THREE.Matrix4().set(
		(2 * near) / (r - l), 0, (r + l) / (r - l), 0,
		0, (2 * near) / (t - b), (t + b) / (t - b), 0,
		0, 0, -(far + near) / (far - near), -(2 * far * near) / (far - near),
		0, 0, -1, 0,
	);

	// View = rotation into the screen basis · translation to the eye.
	const rotation = new THREE.Matrix4().set(
		right.x, right.y, right.z, 0,
		up.x, up.y, up.z, 0,
		normal.x, normal.y, normal.z, 0,
		0, 0, 0, 1,
	);
	const view = rotation.multiply(new THREE.Matrix4().makeTranslation(-eye.x, -eye.y, -eye.z));

	return { view, projection, near, far };
}

export default class HoloCube {
	#display = { position: new THREE.Vector3(), rotation: new THREE.Quaternion(), scale: new THREE.Vector3(1, 1, 1) };
	#viewport = { position: new THREE.Vector3(), rotation: new THREE.Quaternion(), scale: new THREE.Vector3(1, 1, 1) };

	#Tl = new THREE.Matrix4();
	#TlInverse = new THREE.Matrix4();
	#Tr = new THREE.Matrix4();
	#TrInverse = new THREE.Matrix4();
	#displayExtent = new THREE.Vector3(1, 1, 1); // effective display scale after normalization
	#normalizeScale = true;

	constructor() {
		this.#update();
	}

	/** Scale normalization: the display takes the viewport's proportions (see header). */
	set normalizeScale(enabled) { this.#normalizeScale = enabled; this.#update(); }
	get normalizeScale() { return this.#normalizeScale; }

	/// Display (local placement, Tl)
	set displayPosition(v) { this.#display.position.copy(v); this.#update(); }
	get displayPosition() { return this.#display.position.clone(); }
	set displayRotation(q) { this.#display.rotation.copy(q); this.#update(); }
	get displayRotation() { return this.#display.rotation.clone(); }
	set displayScale(v) { this.#display.scale.copy(v); this.#update(); }
	get displayScale() { return this.#display.scale.clone(); }

	/// Viewport (remote placement, Tr)
	set viewportPosition(v) { this.#viewport.position.copy(v); this.#update(); }
	get viewportPosition() { return this.#viewport.position.clone(); }
	set viewportRotation(q) { this.#viewport.rotation.copy(q); this.#update(); }
	get viewportRotation() { return this.#viewport.rotation.clone(); }
	set viewportScale(v) { this.#viewport.scale.copy(v); this.#update(); }
	get viewportScale() { return this.#viewport.scale.clone(); }

	/** Effective size of the display box in local space (displayScale × normalized viewport aspect). */
	get displayExtent() { return this.#displayExtent.clone(); }

	get Tl() { return this.#Tl.clone(); }
	get TlInverse() { return this.#TlInverse.clone(); }
	get Tr() { return this.#Tr.clone(); }
	get TrInverse() { return this.#TrInverse.clone(); }

	#update() {
		this.#displayExtent.copy(this.#display.scale);
		if (this.#normalizeScale) {
			const vs = this.#viewport.scale;
			this.#displayExtent.multiply(vs.clone().divideScalar(Math.max(vs.x, vs.y, vs.z)));
		}

		this.#Tl.compose(this.#display.position, this.#display.rotation, this.#displayExtent);
		this.#TlInverse.copy(this.#Tl).invert();
		this.#Tr.compose(this.#viewport.position, this.#viewport.rotation, this.#viewport.scale);
		this.#TrInverse.copy(this.#Tr).invert();
	}

	/// Point conversions (modify and return the given vector)
	localToModel(p) { return p.applyMatrix4(this.#TlInverse); }
	modelToLocal(p) { return p.applyMatrix4(this.#Tl); }
	remoteToModel(p) { return p.applyMatrix4(this.#TrInverse); }
	modelToRemote(p) { return p.applyMatrix4(this.#Tr); }
	localToRemote(p) { return this.modelToRemote(this.localToModel(p)); }
	remoteToLocal(p) { return this.modelToLocal(this.remoteToModel(p)); }

	/** True if a model-space point lies strictly inside the unit cube ]-0.5, 0.5[^3. */
	static isInside(m) {
		return Math.abs(m.x) < 0.5 && Math.abs(m.y) < 0.5 && Math.abs(m.z) < 0.5;
	}

	/**
	 * Visible faces from a model-space eye position: for each axis, +1 (the +0.5 face is visible),
	 * -1 (the -0.5 face is visible) or 0 (the eye is between the two planes: neither face is visible).
	 */
	static visibleFaces(modelEye) {
		const side = (c) => (c > 0.5 ? 1 : c < -0.5 ? -1 : 0);
		return { x: side(modelEye.x), y: side(modelEye.y), z: side(modelEye.z) };
	}

	/**
	 * Off-axis face cameras, in remote space, for a local-space eye position.
	 * One camera per axis. When neither face of an axis is visible, `visible` is false and the caller
	 * skips the request and hides the quad (the camera is still computed, for the +0.5 face).
	 * @returns {{axis: string, sign: number, visible: boolean, view: THREE.Matrix4, projection: THREE.Matrix4, near: number, far: number}[]}
	 */
	faceCameras(localEye) {
		const modelEye = this.localToModel(localEye.clone());
		const visible = HoloCube.visibleFaces(modelEye);
		const remoteEye = this.modelToRemote(modelEye.clone());

		return AXES.map((axis) => {
			const sign = visible[axis] === -1 ? -1 : 1;
			const corners = FACE_CORNERS[sign > 0 ? "+" : "-"][axis].map((c) => this.modelToRemote(c.clone()));
			// Box extent along this face's normal, in remote units.
			const depth = this.#viewport.scale[axis];
			return { axis, sign, visible: visible[axis] !== 0, ...offAxisCamera(remoteEye, corners, depth) };
		});
	}
}
