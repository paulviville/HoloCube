/**
 * Figure mode: `?figure=<id>` loads `figures/<id>.json`, sets the whole state from it and hides the UI,
 * so a paper figure can be reproduced exactly. Press P (or call `holoCubeApp.figure.capture()`) to save
 * the image: with `tools/serve.mjs --save` it is written to `figures/out/<id>.png`, otherwise downloaded.
 *
 * Preset fields (all optional except id):
 *   id, title, paper            identification (paper = section / figure reference)
 *   size: [w, h]                image size in pixels (pixel ratio 1)
 *   camera: { position, target, fov }       the camera rendering the local scene
 *   eye: [x, y, z]              eye used to request the face frames (default: the camera). With
 *                               `eye` ≠ camera, the image shows frames rendered for another viewpoint:
 *                               third-person views of the frusta, or late frames (latency).
 *   display, viewport: { position, scale, rotation: [ax, ay, az, angle] }   Tl and Tr
 *   normalizeScale, content ("lungs" | "knots"), stage (src/render/stages.js id), colorGain
 *   frameResolution             face frame size (local frame source)
 *   show: { box, grid, frusta, eye, pointer }   overlays
 *   probe: { position, radius, color }          a local sphere crossing the volume (occlusion)
 *   ray: { origin, direction, radius }          fixed picking ray; drawn as a line to the hit
 *   annotations: [[x, y, z], …]                 markers in remote space
 *   background                  local scene background colour
 */
import * as THREE from "../../three/three.module.js";
import { stageById } from "../render/stages.js";

const v3 = (a) => new THREE.Vector3(...a);
const axisAngle = (r) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(r[0], r[1], r[2]).normalize(), r[3]);

const NDC_CORNERS = [];
for (const z of [-1, 1]) for (const y of [-1, 1]) for (const x of [-1, 1]) NDC_CORNERS.push(new THREE.Vector3(x, y, z));
const EDGES = [0, 1, 2, 3, 0, 2, 1, 3, 4, 5, 6, 7, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
const FRUSTUM_COLORS = { x: 0xd9480f, y: 0x2b8a3e, z: 0x7048e8 }; // distinct from the blue box edges

export async function setupFigure(app, id) {
	const response = await fetch(`./figures/${encodeURIComponent(id)}.json`, { cache: "no-store" });
	if (!response.ok) throw new Error(`figure preset figures/${id}.json not found`);
	const preset = await response.json();
	const { renderer, scene, camera, holoCube, params, displays, frameSources, remote, annotations, gui, desktop } = app;

	/// UI off, fixed size
	gui.hide();
	document.getElementById("VRButton")?.remove();
	document.querySelectorAll("a, button").forEach((e) => { if (/VR/.test(e.textContent)) e.remove(); });
	const [width, height] = preset.size ?? [1600, 1000];
	renderer.setPixelRatio(1);
	renderer.setSize(width, height);
	camera.aspect = width / height;
	window.addEventListener("resize", () => { renderer.setSize(width, height); camera.aspect = width / height; camera.updateProjectionMatrix(); });

	/// Camera
	const c = preset.camera ?? {};
	if (c.fov) camera.fov = c.fov;
	camera.updateProjectionMatrix();
	if (c.position) camera.position.copy(v3(c.position));
	if (c.target) desktop.controls.target.copy(v3(c.target));
	desktop.controls.update();
	desktop.enabled = false;

	/// Holocube state
	const place = (prefix, t) => {
		if (!t) return;
		if (t.position) holoCube[`${prefix}Position`] = v3(t.position);
		if (t.scale) holoCube[`${prefix}Scale`] = v3(t.scale);
		if (t.rotation) holoCube[`${prefix}Rotation`] = axisAngle(t.rotation);
	};
	if (preset.normalizeScale !== undefined) holoCube.normalizeScale = preset.normalizeScale;
	place("display", preset.display);
	place("viewport", preset.viewport);
	if (preset.content) {
		params.content = preset.content;
		for (const [name, object] of Object.entries(remote.content)) object.visible = name === preset.content;
	}
	if (preset.colorGain !== undefined) for (const d of Object.values(displays)) d.colorGain = preset.colorGain;
	app.setStage(preset.stage ?? "embedded");
	if (preset.frameResolution) Object.assign(frameSources.local, { width: preset.frameResolution, height: preset.frameResolution });
	params.source = "local";
	params.frameEye = preset.eye ? v3(preset.eye) : null;
	if (preset.background) scene.background = new THREE.Color(preset.background);

	/// Overlays
	const show = { box: true, grid: true, faces: true, frusta: false, eye: false, pointer: false, ...preset.show };
	displays.left.box.visible = show.box;
	displays.left.faces.visible = show.faces;
	scene.children.filter((o) => o.type === "GridHelper").forEach((g) => (g.visible = show.grid));

	const overlay = new THREE.Group();
	scene.add(overlay);

	if (show.eye) {
		const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 24, 24), new THREE.MeshBasicMaterial({ color: 0x222222 }));
		eye.position.copy(params.frameEye ?? camera.position);
		overlay.add(eye);
	}

	// Frusta of the visible face cameras of the frame eye, drawn in local space (remote → local):
	// the near-to-far section (solid, from the face to the opposite face's plane) and the rays from
	// the eye to the face corners (faint).
	const frusta = {};
	if (show.frusta) {
		for (const axis of ["x", "y", "z"]) {
			const section = new THREE.BufferGeometry();
			section.setAttribute("position", new THREE.BufferAttribute(new Float32Array(EDGES.length * 3), 3));
			const apex = new THREE.BufferGeometry();
			apex.setAttribute("position", new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
			const color = FRUSTUM_COLORS[axis];
			frusta[axis] = {
				section: new THREE.LineSegments(section, new THREE.LineBasicMaterial({ color })),
				apex: new THREE.LineSegments(apex, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.35 })),
			};
			for (const lines of Object.values(frusta[axis])) { lines.frustumCulled = false; overlay.add(lines); }
		}
	}
	const updateFrusta = () => {
		const eye = params.frameEye ?? camera.position;
		const inverse = new THREE.Matrix4();
		const p = new THREE.Vector3();
		for (const fc of holoCube.faceCameras(eye)) {
			const { section, apex } = frusta[fc.axis];
			section.visible = apex.visible = fc.visible;
			if (!fc.visible) continue;
			inverse.copy(fc.projection).multiply(fc.view).invert();
			const toLocal = (corner) => holoCube.remoteToLocal(p.copy(NDC_CORNERS[corner]).applyMatrix4(inverse));
			const s = section.geometry.attributes.position;
			EDGES.forEach((corner, i) => { toLocal(corner); s.setXYZ(i, p.x, p.y, p.z); });
			s.needsUpdate = true;
			const a = apex.geometry.attributes.position;
			[0, 1, 2, 3].forEach((corner, i) => { // near-plane corners (on the face)
				a.setXYZ(2 * i, eye.x, eye.y, eye.z);
				toLocal(corner);
				a.setXYZ(2 * i + 1, p.x, p.y, p.z);
			});
			a.needsUpdate = true;
		}
	};

	if (preset.probe) {
		const probe = new THREE.Mesh(
			new THREE.SphereGeometry(preset.probe.radius ?? 0.08, 48, 48),
			new THREE.MeshStandardMaterial({ color: preset.probe.color ?? 0xe8590c, roughness: 0.5 }),
		);
		probe.position.copy(v3(preset.probe.position));
		scene.add(new THREE.HemisphereLight(0xffffff, 0x888888, 2.5));
		overlay.add(probe);
	}

	// Fixed picking ray, drawn as a line from its origin to the hit (or 3 m).
	let rayLine = null;
	if (preset.ray) {
		params.rayOverride = { origin: v3(preset.ray.origin), direction: v3(preset.ray.direction).normalize() };
		if (preset.ray.radius) params.rayRadius = preset.ray.radius;
		const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
		rayLine = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: 0xc92a2a }));
		rayLine.frustumCulled = false;
		overlay.add(rayLine);
	}
	app.pointer.visible = false;
	app.pointer.scale.setScalar(preset.pointerScale ?? 0.6);

	for (const a of preset.annotations ?? []) annotations.add(holoCube.remoteToLocal(v3(a)));

	app.onFrame.push(({ lastHit }) => {
		if (show.frusta) updateFrusta();
		if (preset.markerScale) annotations.group.children.forEach((m) => m.scale.setScalar(preset.markerScale));
		app.pointer.visible = show.pointer && lastHit !== undefined;
		if (rayLine) {
			const { origin, direction } = params.rayOverride;
			const end = lastHit ?? origin.clone().addScaledVector(direction, 3);
			rayLine.geometry.attributes.position.setXYZ(0, origin.x, origin.y, origin.z);
			rayLine.geometry.attributes.position.setXYZ(1, end.x, end.y, end.z);
			rayLine.geometry.attributes.position.needsUpdate = true;
		}
	});

	/// Capture
	const capture = async ({ save = true } = {}) => {
		for (let i = 0; i < 3; i++) app.step(); // frames requested, display updated, picking done
		const url = renderer.domElement.toDataURL("image/png"); // right after the render, same task
		if (!save) return url;
		const blob = await (await fetch(url)).blob();
		try {
			const r = await fetch(`/__save?file=${encodeURIComponent(`figures/out/${preset.id}.png`)}`, { method: "POST", body: blob });
			if (r.ok) return `figures/out/${preset.id}.png`;
		} catch { /* no save endpoint: download instead */ }
		const a = Object.assign(document.createElement("a"), { href: url, download: `${preset.id}.png` });
		a.click();
		return `downloaded ${preset.id}.png`;
	};
	window.addEventListener("keydown", (e) => { if (e.key === "p" || e.key === "P") capture().then((r) => console.log(r)); });

	app.figure = { id: preset.id, preset, capture };
	return app.figure;
}
