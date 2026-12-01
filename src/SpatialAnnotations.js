/**
 * SpatialAnnotations — markers anchored to the remote data.
 * Positions are stored in remote space; each update converts them remote -> model (volume test)
 * -> local (display), so markers follow changes of Tl and Tr and hide when outside the viewport.
 * Paper: §"Annotations and Markers". Slide 26.
 */
import * as THREE from "../three/three.module.js";
import HoloCube from "./HoloCube.js";

const geometry = new THREE.BoxGeometry(0.025, 0.025, 0.025);
const material = new THREE.MeshBasicMaterial({ color: 0xff0000, wireframe: true });

export default class SpatialAnnotations {
	#holoCube;
	#remotePositions = [];
	#meshes = [];

	group = new THREE.Group();

	constructor(holoCube) {
		this.#holoCube = holoCube;
	}

	/** @param {THREE.Vector3} localPosition  a picked point, local space */
	add(localPosition) {
		this.#remotePositions.push(this.#holoCube.localToRemote(localPosition.clone()));
		const mesh = new THREE.Mesh(geometry, material);
		mesh.position.copy(localPosition);
		this.#meshes.push(mesh);
		this.group.add(mesh);
	}

	/** Remote-space positions, e.g. for sharing with collaborators. */
	get remotePositions() {
		return this.#remotePositions.map((p) => p.clone());
	}

	update() {
		const model = new THREE.Vector3();
		this.#remotePositions.forEach((remote, i) => {
			this.#holoCube.remoteToModel(model.copy(remote));
			this.#meshes[i].visible = HoloCube.isInside(model);
			this.#meshes[i].position.copy(this.#holoCube.modelToLocal(model));
		});
	}
}
