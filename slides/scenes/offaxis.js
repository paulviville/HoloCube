/**
 * offaxis — one face as a window. Left: the remote scene seen from the side, with the eye, the
 * face (window) and its off-axis camera. Right: the image that camera renders (the face frame).
 * Uses HoloCube.faceCameras (identity Tl and Tr), the +z face.
 *
 * Events: play(bool)
 */
import { THREE, HoloCube, COLORS, FrustaLines, getRemote } from "./common.js";

export default async function create(ctx) {
	const remote = await getRemote();
	const holoCube = new HoloCube();

	const overlay = new THREE.Scene();
	const box = new THREE.BoxGeometry(1, 1, 1);
	overlay.add(new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: 0x8a8984, transparent: true, opacity: 0.6 })));
	// The window: the +z face, outlined.
	const windowFrame = new THREE.LineSegments(
		new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1)),
		new THREE.LineBasicMaterial({ color: COLORS.axes.z, linewidth: 2 }),
	);
	windowFrame.position.z = 0.5;
	overlay.add(windowFrame);
	const glass = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: COLORS.axes.z, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide }));
	glass.position.z = 0.5;
	overlay.add(glass);
	const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 24, 16), new THREE.MeshBasicMaterial({ color: COLORS.ink }));
	overlay.add(eye);
	const frustum = new FrustaLines({ only: ["z"] });
	overlay.add(frustum.group);

	const side = new THREE.PerspectiveCamera(38, 1, 0.05, 50);
	side.position.set(3.1, 1.6, 2.6);
	side.lookAt(0, 0.05, 0.55);

	const eyeCamera = new THREE.PerspectiveCamera();
	eyeCamera.matrixAutoUpdate = false;

	let t = 0, playing = true;
	const eyePos = new THREE.Vector3();

	return {
		scene: overlay,
		camera: side,
		resize() {},
		update(dt) {
			if (playing) t += dt;
			eyePos.set(Math.sin(t * 0.7) * 0.85, 0.15 + Math.sin(t * 0.45) * 0.35, 1.55 + Math.sin(t * 0.3) * 0.25);
			eye.position.copy(eyePos);
			frustum.update(holoCube, eyePos, "remote");
			const fc = holoCube.faceCameras(eyePos).find((c) => c.axis === "z");
			eyeCamera.matrixWorldInverse.copy(fc.view);
			eyeCamera.matrixWorld.copy(fc.view).invert();
			eyeCamera.projectionMatrix.copy(fc.projection);
			eyeCamera.projectionMatrixInverse.copy(fc.projection).invert();
		},
		render(r, { width: w, height: h }) {
			const clear = new THREE.Color();
			r.getClearColor(clear);
			const alpha = r.getClearAlpha();
			r.setScissor(0, 0, w, h);
			r.setViewport(0, 0, w, h);
			r.setClearColor(0xfcfcfb, 1);
			r.clear();

			// Left: side view of the remote scene + window, eye, frustum.
			const lw = Math.round(w * 0.6);
			side.aspect = lw / h;
			side.updateProjectionMatrix();
			r.setViewport(0, 0, lw, h);
			r.setScissor(0, 0, lw, h);
			r.render(remote.scene, side);
			const autoClear = r.autoClear;
			r.autoClear = false;
			r.render(overlay, side);
			r.autoClear = autoClear;

			// Right: what the face camera renders (square, like a face frame).
			const s = Math.round(Math.min(w - lw, h) * 0.86);
			const x = lw + Math.round((w - lw - s) / 2), y = Math.round((h - s) / 2);
			r.setViewport(x, y, s, s);
			r.setScissor(x, y, s, s);
			r.render(remote.scene, eyeCamera);

			r.setViewport(0, 0, w, h);
			r.setScissor(0, 0, w, h);
			r.setClearColor(clear, alpha);
		},
		events: { play: (on) => { playing = on; } },
	};
}
