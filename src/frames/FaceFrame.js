/**
 * FaceFrame — the latest RGB-D image received for one face of the HoloCube, for one eye,
 * together with the camera (view + projection, remote space) it was rendered with.
 *
 * Keeping the camera with the image is what makes stale frames stay spatially correct:
 * texels are unprojected with the matrices of the frame, not with the current eye position.
 */
import * as THREE from "../../three/three.module.js";

export const FACE_IDS = { x: 0, y: 1, z: 2 };

export default class FaceFrame {
	/** @type {THREE.Texture} */ color = null;
	/** @type {THREE.Texture} depth in window coordinates [0, 1], 1 = far plane / background */ depth = null;
	view = new THREE.Matrix4();
	projection = new THREE.Matrix4();
	invView = new THREE.Matrix4();
	invProjection = new THREE.Matrix4();
	axis;
	sign = 1;
	/** false when the eye is between the two planes of this axis: no face is shown, no frame requested */
	visible = true;
	frameId = -1;
	/** performance.now() when the request was sent / when the frame was received */
	requestTime = 0;
	receiveTime = 0;

	constructor(eye, axis) {
		this.eye = eye;
		this.axis = axis;
	}

	/** Store the camera that produced the current image. */
	setCamera(view, projection) {
		this.view.copy(view);
		this.projection.copy(projection);
		this.invView.copy(view).invert();
		this.invProjection.copy(projection).invert();
	}
}
