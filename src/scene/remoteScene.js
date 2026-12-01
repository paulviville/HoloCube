/**
 * The "remote" scene: content shown inside the HoloCube viewport.
 * Rendered in-process by LocalFrameSource, or by the RemoteRenderer page (which imports this module).
 *
 * @param {string} baseUrl  URL of the folder holding the model files.
 */
import * as THREE from "../../three/three.module.js";
import { OBJLoader } from "../../three/loaders/OBJLoader.js";

export async function createRemoteScene(baseUrl = "./") {
	const scene = new THREE.Scene();
	scene.background = new THREE.Color(0xf0f0ff);

	const pointLight = new THREE.PointLight(0xffffff, 100);
	pointLight.position.set(-5, 4, 5);
	scene.add(new THREE.AmbientLight(0xffffff, 0.5), pointLight);

	// Lung airway mesh (slides 15, 21–26 use it or the torus knot).
	const lungs = await new OBJLoader().loadAsync(`${baseUrl}lung3_closed.obj`);
	lungs.scale.setScalar(0.05);
	lungs.rotateX(Math.PI / 2);
	lungs.rotateY(-Math.PI);
	lungs.position.y += 0.35;
	const mesh = lungs.children[0];
	mesh.material.color = new THREE.Color(0.3, 0.5, 0.7);
	mesh.material.side = THREE.DoubleSide;
	scene.add(lungs);

	// Alternative content used in the slides (torus knots), off by default.
	const knots = new THREE.Group();
	knots.add(
		new THREE.Mesh(new THREE.TorusKnotGeometry(0.4, 0.08, 95, 20), new THREE.MeshLambertMaterial({ color: 0x33aa33, side: THREE.DoubleSide })),
		new THREE.Mesh(new THREE.TorusKnotGeometry(4, 0.5, 95, 20), new THREE.MeshLambertMaterial({ color: 0x33aaaa, side: THREE.DoubleSide })),
	);
	knots.visible = false;
	scene.add(knots);

	return { scene, content: { lungs, knots } };
}
