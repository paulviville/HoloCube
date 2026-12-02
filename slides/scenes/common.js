/**
 * Shared code for the slide scenes (reveal-three modules).
 *
 * - getRemote(): the remote scene (lung airway), loaded once for the whole deck.
 * - getGroup(name): a Holocube shared by several canvases (one Tl/Tr, shared annotations in remote
 *   space, the eyes of every local view so a remote view can draw their face cameras).
 * - HoloView: a local view running the real pipeline (src/): face cameras, in-process face frames,
 *   filtering + depth embedding, optional picking and annotations.
 * - RemoteView: the remote scene with the viewport box, the face cameras of the local eyes and the
 *   annotations.
 *
 * The plugin shares one WebGLRenderer between all canvases and sets the viewport/scissor before
 * calling render(); render targets used here restore the default target, which restores that viewport.
 */
import * as THREE from "../../three/three.module.js";
import { OrbitControls } from "../../three/controls/OrbitControls.js";
import HoloCube, { AXES } from "../../src/HoloCube.js";
import HoloCubeDisplay from "../../src/HoloCubeDisplay.js";
import FaceFrame from "../../src/frames/FaceFrame.js";
import LocalFrameSource from "../../src/frames/LocalFrameSource.js";
import Picker from "../../src/Picker.js";
import { createRemoteScene } from "../../src/scene/remoteScene.js";
import { stageById } from "../../src/render/stages.js";

export { THREE, HoloCube, AXES };

export const COLORS = {
	local: 0x2a78d6,
	remote: 0xeb6834,
	ink: 0x1f1f1e,
	marker: 0xc92a2a,
	userB: 0x7048e8,
	axes: { x: 0xd9480f, y: 0x2b8a3e, z: 0x7048e8 },
	localBackground: 0xffffff,
};

/// Remote scene, loaded once (the OBJ is 4 MB)
let remotePromise = null;
export function getRemote() {
	remotePromise ??= createRemoteScene(new URL("../../", import.meta.url).href);
	return remotePromise;
}

/// Shared Holocube groups
const groups = new Map();
export function getGroup(name) {
	if (!groups.has(name)) {
		const holoCube = new HoloCube();
		holoCube.displayPosition = new THREE.Vector3(0, 1, 0);
		groups.set(name, { name, holoCube, annotations: [], eyes: new Map() });
	}
	return groups.get(name);
}

/** Apply a viewport / display change to a group's Holocube ({ zoom, x, y, z } / { scale, y }). */
export function applyViewport(group, { zoom, x, y, z } = {}) {
	const h = group.holoCube;
	if (zoom !== undefined) h.viewportScale = new THREE.Vector3(1, 1, 1).divideScalar(zoom);
	const p = h.viewportPosition;
	h.viewportPosition = new THREE.Vector3(x ?? p.x, y ?? p.y, z ?? p.z);
}
export function applyDisplay(group, { scale, x, y, z, angle } = {}) {
	const h = group.holoCube;
	if (scale !== undefined) h.displayScale = new THREE.Vector3(scale, scale, scale);
	const p = h.displayPosition;
	h.displayPosition = new THREE.Vector3(x ?? p.x, y ?? p.y, z ?? p.z);
	if (angle !== undefined) h.displayRotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);
}

/** Smoothly animate a numeric property set (for fragment-driven changes). */
export function tween(from, to, seconds, apply) {
	const start = performance.now();
	const step = () => {
		const t = Math.min(1, (performance.now() - start) / (seconds * 1000));
		const k = t * t * (3 - 2 * t);
		const v = {};
		for (const key of Object.keys(to)) v[key] = from[key] + (to[key] - from[key]) * k;
		apply(v);
		if (t < 1) requestAnimationFrame(step);
	};
	step();
}

/// Frusta of the face cameras of one eye, as line segments (in remote space, or local with toLocal)
const NDC = [];
for (const z of [-1, 1]) for (const y of [-1, 1]) for (const x of [-1, 1]) NDC.push(new THREE.Vector3(x, y, z));
const EDGES = [0, 1, 2, 3, 0, 2, 1, 3, 4, 5, 6, 7, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];

export class FrustaLines {
	group = new THREE.Group();
	#lines = {};

	constructor({ colors = COLORS.axes, opacity = 1, only = null } = {}) {
		this.only = only; // draw only these axes
		for (const axis of AXES) {
			const make = (n, o) => {
				const g = new THREE.BufferGeometry();
				g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
				const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: colors[axis] ?? colors, transparent: o < 1, opacity: o }));
				l.frustumCulled = false;
				this.group.add(l);
				return l;
			};
			this.#lines[axis] = { section: make(EDGES.length, opacity), rays: make(8, opacity * 0.4) };
		}
	}

	/**
	 * @param {HoloCube} holoCube
	 * @param {THREE.Vector3} localEye
	 * @param {"remote"|"local"} space  where to draw
	 */
	update(holoCube, localEye, space = "remote") {
		const inverse = new THREE.Matrix4();
		const p = new THREE.Vector3();
		const eye = space === "remote" ? holoCube.localToRemote(localEye.clone()) : localEye.clone();
		const place = (corner) => {
			p.copy(NDC[corner]).applyMatrix4(inverse);
			if (space === "local") holoCube.remoteToLocal(p);
			return p;
		};
		for (const fc of holoCube.faceCameras(localEye)) {
			const { section, rays } = this.#lines[fc.axis];
			section.visible = rays.visible = fc.visible && (!this.only || this.only.includes(fc.axis));
			if (!section.visible) continue;
			inverse.copy(fc.projection).multiply(fc.view).invert();
			const s = section.geometry.attributes.position;
			EDGES.forEach((c, i) => { place(c); s.setXYZ(i, p.x, p.y, p.z); });
			s.needsUpdate = true;
			const r = rays.geometry.attributes.position;
			[0, 1, 2, 3].forEach((c, i) => {
				r.setXYZ(2 * i, eye.x, eye.y, eye.z);
				place(c);
				r.setXYZ(2 * i + 1, p.x, p.y, p.z);
			});
			r.needsUpdate = true;
		}
	}
}

const markerGeometry = new THREE.SphereGeometry(1, 16, 12);
const markerMaterial = new THREE.MeshBasicMaterial({ color: COLORS.marker });
// In remote views: green and smaller, to show where annotations are stored — the renderer never draws them.
const remoteMarkerMaterial = new THREE.MeshBasicMaterial({ color: 0x2f9e44, depthTest: false }); // drawn on top: a marker of where data is stored, not part of the render

/** Annotation markers of a group, shown in local space (through Tl·Tr⁻¹) or in remote space. */
class Markers {
	group = new THREE.Group();
	constructor(radius) { this.radius = radius; }
	update(annotations, holoCube, space) {
		while (this.group.children.length < annotations.length) {
			const m = new THREE.Mesh(markerGeometry, markerMaterial);
			this.group.add(m);
		}
		this.group.children.forEach((m, i) => {
			const a = annotations[i];
			m.visible = !!a;
			if (!a) return;
			const model = holoCube.remoteToModel(a.clone());
			const inside = HoloCube.isInside(model);
			if (space === "local") {
				m.visible = inside;
				m.position.copy(holoCube.modelToLocal(model));
				m.scale.setScalar(this.radius * holoCube.displayExtent.x);
			} else {
				m.position.copy(a);
				m.scale.setScalar(0.8 * this.radius * holoCube.viewportScale.x);
				m.material = remoteMarkerMaterial;
				m.renderOrder = 10;
			}
		});
	}
}

/**
 * HoloView — a local scene with a Holocube display running the real pipeline.
 * options: group, frameSize, stage, interactive, autoOrbit, camera {position, target}, grid,
 *          picking (hover pointer + shift-click annotation), probe {x, y, z, radius, shape: "sphere" | "cylinder",
 *          length (cylinder, along x)},
 *          color (this user's colour in remote views)
 */
export class HoloView {
	static #count = 0;

	constructor(ctx, options = {}) {
		this.id = `view-${++HoloView.#count}`;
		this.options = options;
		this.group = getGroup(options.group ?? this.id);
		this.holoCube = this.group.holoCube;
		this.frameSize = options.frameSize ?? 1024;
		this.frameId = 0;
		this.frameEye = null;         // eye for frame requests (default: the camera)
		this.afterRequest = null;     // hook (frames) after the frames are requested
		this.autoOrbit = options.autoOrbit ?? 0; // rad/s
		this.time = 0;

		const scene = (this.scene = new THREE.Scene());
		scene.background = new THREE.Color(COLORS.localBackground);
		scene.add(new THREE.HemisphereLight(0xffffff, 0x9a9a9a, 2.2));
		const sun = new THREE.DirectionalLight(0xffffff, 1.5);
		sun.position.set(2, 4, 3);
		scene.add(sun);
		this.grid = new THREE.GridHelper(6, 12, 0xb5b4ae, 0xdedcd6);
		this.grid.visible = options.grid ?? true;
		scene.add(this.grid);

		this.frames = Object.fromEntries(AXES.map((a) => [a, new FaceFrame("left", a)]));
		this.display = new HoloCubeDisplay(this.holoCube, this.frames);
		this.display.box.children[1].material.color.set(COLORS.local);
		scene.add(this.display.box, this.display.faces);
		this.setStage(options.stage ?? "embedded");

		this.markers = new Markers(0.03);
		scene.add(this.markers.group);

		const cylinder = options.probe?.shape === "cylinder";
		this.probe = new THREE.Mesh(
			cylinder ? new THREE.CylinderGeometry(1, 1, 1, 48) : new THREE.SphereGeometry(1, 48, 32),
			new THREE.MeshStandardMaterial({ color: 0xe8590c, roughness: 0.45 }),
		);
		this.probe.userData.cylinder = cylinder;
		if (cylinder) this.probe.rotation.z = Math.PI / 2; // along x
		this.probe.visible = !!options.probe;
		if (options.probe) this.setProbe(options.probe);
		scene.add(this.probe);

		this.pointer = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 12), new THREE.MeshBasicMaterial({ color: COLORS.marker }));
		this.pointer.visible = false;
		scene.add(this.pointer);

		const cam = options.camera ?? {};
		this.camera = new THREE.PerspectiveCamera(cam.fov ?? 42, 16 / 9, 0.01, 50);
		this.camera.position.set(...(cam.position ?? [1.5, 1.55, 2.0]));
		this.target = new THREE.Vector3(...(cam.target ?? [0, 1, 0]));
		this.camera.lookAt(this.target);

		if (options.interactive) {
			this.controls = new OrbitControls(this.camera, ctx.canvas);
			this.controls.target.copy(this.target);
			this.controls.enableDamping = true;
			this.controls.update();
			ctx.canvas.style.cursor = "grab";
		}
		if (options.picking) this.#setupPicking(ctx.canvas);
	}

	setStage(id) { this.display.stage = stageById(id).value; }

	setProbe({ x, y, z, radius, length }) {
		if (x !== undefined || y !== undefined || z !== undefined) {
			const p = this.probe.position;
			this.probe.position.set(x ?? p.x, y ?? p.y, z ?? p.z);
		}
		if (this.probe.userData.cylinder) {
			const sc = this.probe.scale;
			this.probe.scale.set(radius ?? sc.x, length ?? sc.y, radius ?? sc.z);
		} else if (radius) this.probe.scale.setScalar(radius);
	}

	#setupPicking(canvas) {
		this.mouse = null;
		this.pickRay = null;
		const ndc = (e) => {
			const r = canvas.getBoundingClientRect();
			return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
		};
		canvas.addEventListener("pointermove", (e) => { this.mouse = ndc(e); });
		canvas.addEventListener("pointerleave", () => { this.mouse = null; });
		canvas.addEventListener("pointerdown", (e) => { if (e.shiftKey) this.annotateRequested = true; });
	}

	/** Picking ray: explicit (picking scene) or from the mouse. */
	#ray() {
		if (this.pickRay) return this.pickRay;
		if (!this.mouse) return null;
		const rc = new THREE.Raycaster();
		rc.setFromCamera(this.mouse, this.camera);
		return { origin: rc.ray.origin, direction: rc.ray.direction };
	}

	resize(w, h) {
		this.camera.aspect = w / h;
		this.camera.updateProjectionMatrix();
	}

	update(dt) {
		this.time += dt;
		if (this.autoOrbit) {
			const offset = this.camera.position.clone().sub(this.target);
			offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.autoOrbit * dt);
			this.camera.position.copy(this.target).add(offset);
			this.camera.lookAt(this.target);
		}
		this.controls?.update();
	}

	render(renderer) {
		this.frameSource ??= new LocalFrameSource(renderer, this.remote.scene, { width: this.frameSize, height: this.frameSize });
		this.camera.updateMatrixWorld();
		const eye = this.frameEye ?? this.camera.position;
		this.group.eyes.set(this.id, { position: this.camera.position.clone(), color: this.options.color ?? COLORS.local });

		this.frameId++;
		for (const fc of this.holoCube.faceCameras(eye)) {
			const frame = this.frames[fc.axis];
			frame.visible = fc.visible;
			if (fc.visible) this.frameSource.request(frame, fc, this.frameId);
		}
		this.afterRequest?.(this.frames);
		this.display.update();
		this.markers.update(this.group.annotations, this.holoCube, "local");

		const ray = this.options.picking || this.pickRay ? this.#ray() : null;
		this.hit = undefined;
		if (ray) {
			this.picker ??= new Picker(renderer, { width: 512, height: 512 });
			this.display.setPickingRay(ray.origin, ray.direction, this.pickRadius ?? 0.006);
			this.hit = this.picker.pick(this.display, this.camera, ray.origin);
			if (this.hit && this.annotateRequested) this.group.annotations.push(this.holoCube.localToRemote(this.hit.clone()));
		}
		this.annotateRequested = false;
		this.pointer.visible = !!this.hit && this.options.picking;
		if (this.hit) this.pointer.position.copy(this.hit);

		renderer.render(this.scene, this.camera);
	}

	dispose() {
		this.frameSource?.dispose();
		this.picker?.target.dispose();
		this.controls?.dispose();
		this.group.eyes.delete(this.id);
	}

	/** reveal-three instance; `events` are merged with the common ones. */
	instance(events = {}) {
		const view = this;
		return {
			scene: view.scene,
			camera: view.camera,
			resize: (w, h) => view.resize(w, h),
			update: (dt) => view.update(dt),
			render: (r) => view.render(r),
			dispose: () => view.dispose(),
			leave: () => view.group.eyes.delete(view.id),
			view,
			events: {
				stage: (id) => view.setStage(id),
				show: (s = {}) => {
					if (s.box !== undefined) view.display.box.visible = s.box;
					if (s.faces !== undefined) view.display.faces.visible = s.faces;
					if (s.probe !== undefined) view.probe.visible = s.probe;
					if (s.grid !== undefined) view.grid.visible = s.grid;
				},
				probe: (p) => view.setProbe(p),
				orbit: (speed) => { view.autoOrbit = speed === true ? 0.25 : speed === false ? 0 : speed; },
				viewport: (v) => applyViewport(view.group, v),
				display: (d) => applyDisplay(view.group, d),
				zoomTo: ({ zoom, seconds = 1.2 }) => {
					const from = 1 / view.holoCube.viewportScale.x;
					tween({ zoom: from }, { zoom }, seconds, (v) => applyViewport(view.group, v));
				},
				annotations: (list) => { view.group.annotations = (list ?? []).map((a) => new THREE.Vector3(...a)); },
				clearAnnotations: () => { view.group.annotations.length = 0; },
				...events,
			},
		};
	}

	async init() {
		this.remote = await getRemote();
		return this;
	}
}

/**
 * RemoteView — the remote scene (shared with the frame source) plus an overlay: viewport box,
 * face cameras of every local eye of the group, annotations in remote space.
 */
export class RemoteView {
	constructor(ctx, options = {}) {
		this.options = options;
		this.group = getGroup(options.group);
		this.overlay = new THREE.Scene();

		const box = new THREE.BoxGeometry(1, 1, 1);
		this.viewportBox = new THREE.Group();
		this.viewportBox.add(
			new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: COLORS.remote })),
			new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: COLORS.remote, transparent: true, opacity: 0.06, depthWrite: false })),
		);
		this.viewportBox.matrixAutoUpdate = false;
		this.overlay.add(this.viewportBox);

		this.grid = new THREE.GridHelper(4, 16, 0xd6c8bf, 0xe9e1db);
		this.grid.position.y = -0.62;
		this.overlay.add(this.grid);

		this.frusta = new Map();   // view id -> FrustaLines
		this.eyes = new Map();     // view id -> eye sphere
		this.showFrusta = options.frusta ?? true;
		this.markers = new Markers(0.03);
		this.overlay.add(this.markers.group);

		const cam = options.camera ?? {};
		this.camera = new THREE.PerspectiveCamera(cam.fov ?? 42, 16 / 9, 0.01, 50);
		this.camera.position.set(...(cam.position ?? [1.9, 1.3, 2.6]));
		this.target = new THREE.Vector3(...(cam.target ?? [0, 0.1, 0]));
		this.camera.lookAt(this.target);
		if (options.interactive) {
			this.controls = new OrbitControls(this.camera, ctx.canvas);
			this.controls.target.copy(this.target);
			this.controls.enableDamping = true;
			this.controls.update();
			ctx.canvas.style.cursor = "grab";
		}
	}

	async init() {
		this.remote = await getRemote();
		return this;
	}

	update() {
		const h = this.group.holoCube;
		this.viewportBox.matrix.copy(h.Tr);
		this.markers.update(this.group.annotations, h, "remote");

		for (const [id, eye] of this.group.eyes) {
			if (!this.frusta.has(id)) {
				const lines = new FrustaLines({ colors: eye.color, opacity: 0.9 });
				const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), new THREE.MeshBasicMaterial({ color: eye.color }));
				this.frusta.set(id, lines);
				this.eyes.set(id, sphere);
				this.overlay.add(lines.group, sphere);
			}
			const lines = this.frusta.get(id);
			lines.group.visible = this.showFrusta;
			lines.update(h, eye.position, "remote");
			this.eyes.get(id).position.copy(h.localToRemote(eye.position.clone()));
		}
		for (const id of [...this.frusta.keys()]) {
			if (this.group.eyes.has(id)) continue;
			this.overlay.remove(this.frusta.get(id).group, this.eyes.get(id));
			this.frusta.delete(id);
			this.eyes.delete(id);
		}
		this.controls?.update();
	}

	render(renderer) {
		renderer.render(this.remote.scene, this.camera);
		const autoClear = renderer.autoClear;
		renderer.autoClear = false;
		renderer.render(this.overlay, this.camera);
		renderer.autoClear = autoClear;
	}

	instance(events = {}) {
		const view = this;
		return {
			scene: view.overlay, // never the shared remote scene: the plugin disposes inst.scene
			camera: view.camera,
			resize: (w, h) => { view.camera.aspect = w / h; view.camera.updateProjectionMatrix(); },
			update: () => view.update(),
			render: (r) => view.render(r),
			dispose: () => view.controls?.dispose(),
			view,
			events: {
				frusta: (on) => { view.showFrusta = on; },
				viewport: (v) => applyViewport(view.group, v),
				zoomTo: ({ zoom, seconds = 1.2 }) => {
					const from = 1 / view.group.holoCube.viewportScale.x;
					tween({ zoom: from }, { zoom }, seconds, (v) => applyViewport(view.group, v));
				},
				...events,
			},
		};
	}
}
