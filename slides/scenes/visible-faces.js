/**
 * visible-faces — an eye circling a cube; the faces it sees light up (one colour per axis).
 * Uses HoloCube.visibleFaces and, with frusta, HoloCube.faceCameras (identity Tl and Tr).
 *
 * data-three-options: { frusta, orbit (rad/s, eye), readout (element id), eye: {radius, y} }
 * Events: eye({y, radius}) · frusta(bool) · orbit(speed)
 */
import { THREE, HoloCube, AXES, COLORS, FrustaLines } from "./common.js";

const SIGN_NAME = { 1: "+", "-1": "−" };

export default function create(ctx) {
	const o = ctx.options;
	const holoCube = new HoloCube(); // display = viewport = unit cube at the origin
	const scene = new THREE.Scene();
	scene.background = new THREE.Color(COLORS.localBackground);

	const box = new THREE.BoxGeometry(1, 1, 1);
	scene.add(new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: 0x5f5e5a })));
	scene.add(new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: 0xf3f2ef, transparent: true, opacity: 0.5, depthWrite: false })));
	const grid = new THREE.GridHelper(8, 16, 0xd8d6d0, 0xebe9e4);
	grid.position.y = -1.3;
	scene.add(grid);

	// One quad per face (+ and − per axis), shown when visible.
	const faces = {};
	for (const axis of AXES) {
		for (const sign of [1, -1]) {
			const q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: COLORS.axes[axis], transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
			q.position.setComponent(AXES.indexOf(axis), 0.5 * sign);
			q.lookAt(new THREE.Vector3().setComponent(AXES.indexOf(axis), 2 * sign));
			faces[`${axis}${sign}`] = q;
			scene.add(q);
		}
	}

	const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 24, 16), new THREE.MeshBasicMaterial({ color: COLORS.ink }));
	scene.add(eye);
	const sightLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineDashedMaterial({ color: 0x8a8984, dashSize: 0.06, gapSize: 0.05 }));
	scene.add(sightLine);

	const frusta = new FrustaLines();
	frusta.group.visible = !!o.frusta;
	scene.add(frusta.group);

	const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 100);
	camera.position.set(o.frusta ? 6.8 : 3.1, o.frusta ? 5.4 : 2.0, o.frusta ? 7.6 : 3.4);
	camera.lookAt(0, o.frusta ? -0.4 : -0.2, 0);

	const state = { angle: 0.6, radius: o.eye?.radius ?? (o.frusta ? 2.8 : 2.1), y: o.eye?.y ?? (o.frusta ? 1.8 : 0.9), speed: o.orbit ?? 0.35 };
	const readout = o.readout ? document.getElementById(o.readout) : null;
	let lastText = "";

	return {
		scene,
		camera,
		update(dt) {
			state.angle += state.speed * dt;
			const p = new THREE.Vector3(Math.cos(state.angle) * state.radius, state.y, Math.sin(state.angle) * state.radius);
			eye.position.copy(p);
			sightLine.geometry.setFromPoints([p, new THREE.Vector3()]);
			sightLine.computeLineDistances();

			const visible = HoloCube.visibleFaces(p); // model = local here
			const names = [];
			for (const axis of AXES) {
				faces[`${axis}1`].visible = visible[axis] === 1;
				faces[`${axis}-1`].visible = visible[axis] === -1;
				if (visible[axis]) names.push(`${SIGN_NAME[visible[axis]]}${axis}`);
			}
			if (frusta.group.visible) frusta.update(holoCube, p, "local");
			const text = names.length ? `${names.join("  ")}  (${names.length})` : "none";
			if (readout && text !== lastText) { readout.textContent = text; lastText = text; }
		},
		events: {
			eye: ({ y, radius }) => { if (y !== undefined) state.y = y; if (radius !== undefined) state.radius = radius; },
			frusta: (on) => { frusta.group.visible = on; },
			orbit: (speed) => { state.speed = speed; },
		},
	};
}
