/**
 * GUI panel (lil-gui). Display (Tl) and viewport (Tr) transforms, picking radius, frame requests.
 * Rotations are edited as axis + angle; editing one axis component rescales the two others
 * so the axis stays unit length.
 */
import * as THREE from "../../three/three.module.js";
import { GUI } from "../../three/libs/lil-gui.module.min.js";

export const params = {
	display: { position: new THREE.Vector3(0, 1, 0), scale: new THREE.Vector3(1, 1, 1), rotation: new THREE.Vector4(1, 0, 0, 0) },
	viewport: { position: new THREE.Vector3(0, 0, 0), scale: new THREE.Vector3(1, 1, 1), rotation: new THREE.Vector4(1, 0, 0, 0) },
	rayRadius: 0.0015,     // picking beam radius, local units (metres in XR); 3 mm diameter as in the Quest 3 tests
	normalizeScale: true,  // display takes the viewport's proportions (HoloCube.normalizeScale)
	requestFrames: true,   // when off, the last frames are kept (simulates a stalled stream)
	colorGain: 1.0,
	content: "lungs",
	stage: "embedded",     // pipeline stage shown (src/render/stages.js)
	frameEye: null,        // figures: eye used for frame requests instead of the camera (THREE.Vector3)
	rayOverride: null,     // figures: fixed picking ray { origin, direction } instead of the mouse
	// Frame source. URL parameters: ?source=remote&signal=http://host:8090&room=default
	source: new URLSearchParams(location.search).get("source") ?? "local",
	signalUrl: new URLSearchParams(location.search).get("signal") ?? `${location.protocol}//${location.hostname}:8090`,
	room: new URLSearchParams(location.search).get("room") ?? "default",
};

/** Keep `axis[edited]` and rescale the two other components so |axis| = 1. */
function renormalizeAxis(axis, edited, others) {
	const fixed = THREE.MathUtils.clamp(axis[edited], -1, 1);
	const remain = Math.sqrt(1 - fixed * fixed);
	const len = Math.hypot(axis[others[0]], axis[others[1]]);
	if (len > 0) {
		axis[others[0]] *= remain / len;
		axis[others[1]] *= remain / len;
	} else {
		axis[others[0]] = remain;
		axis[others[1]] = 0;
	}
	axis[edited] = fixed;
}

const quaternionFromAxisAngle = (r) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(r.x, r.y, r.z).normalize(), r.w);

/**
 * @param {import("../HoloCube.js").default} holoCube
 * @param {{ onTransformChange?: () => void, onContentChange?: (name: string) => void, onColorGain?: (v: number) => void }} callbacks
 */
export function createGui(holoCube, callbacks = {}) {
	const apply = () => {
		holoCube.displayPosition = params.display.position;
		holoCube.displayScale = params.display.scale;
		holoCube.displayRotation = quaternionFromAxisAngle(params.display.rotation);
		holoCube.viewportPosition = params.viewport.position;
		holoCube.viewportScale = params.viewport.scale;
		holoCube.viewportRotation = quaternionFromAxisAngle(params.viewport.rotation);
		callbacks.onTransformChange?.();
	};

	const gui = new GUI({ width: 300 });

	const addTransform = (title, p, yMin) => {
		const folder = gui.addFolder(title);
		const position = folder.addFolder("position");
		position.add(p.position, "x", -10, 10, 0.01).onChange(apply);
		position.add(p.position, "y", yMin, 10, 0.01).onChange(apply);
		position.add(p.position, "z", -10, 10, 0.01).onChange(apply);
		const scale = folder.addFolder("scale");
		for (const c of ["x", "y", "z"]) scale.add(p.scale, c, 0.1, 10, 0.01).onChange(apply);
		const rotation = folder.addFolder("rotation (axis, angle)");
		const comps = ["x", "y", "z"];
		comps.forEach((c, i) => {
			rotation.add(p.rotation, c, -1, 1, 0.01).listen().onChange(() => {
				renormalizeAxis(p.rotation, c, [comps[(i + 1) % 3], comps[(i + 2) % 3]]);
				apply();
			});
		});
		rotation.add(p.rotation, "w", -Math.PI, Math.PI, 0.01).name("angle").onChange(apply);
		return folder;
	};

	addTransform("Display (Tl, local)", params.display, 0);
	addTransform("Viewport (Tr, remote)", params.viewport, -10);

	gui.add(params, "normalizeScale").name("normalize scale").onChange((v) => {
		holoCube.normalizeScale = v;
		callbacks.onTransformChange?.();
	});
	gui.add(params, "rayRadius", 0.0005, 0.1, 0.0005).name("picking radius");
	gui.add(params, "requestFrames").name("request frames");
	gui.add(params, "colorGain", 0, 4, 0.01).name("colour gain").onChange((v) => callbacks.onColorGain?.(v));
	gui.add(params, "content", ["lungs", "knots"]).name("remote content").onChange((v) => callbacks.onContentChange?.(v));

	apply();
	return gui;
}

/**
 * "Frame source" folder: local (in-process) or remote (RemoteRenderer over WebRTC), connection, stats.
 * Selecting "remote" connects if needed. Encoding settings (resolution, codec, fps) live on the renderer page.
 * @param {GUI} gui
 * @param {import("../frames/RemoteFrameSource.js").default} remoteSource
 */
export function addFrameSourceGui(gui, remoteSource) {
	const connect = () => remoteSource.connect({ signalUrl: params.signalUrl, room: params.room });
	const folder = gui.addFolder("Frame source");
	folder.add(remoteSource.stats, "state").name("connection").listen().disable();
	folder.add(params, "source", ["local", "remote"]).name("source").onChange((v) => {
		if (v === "remote" && !remoteSource.connected) connect();
	});
	folder.add(params, "signalUrl").name("signaling URL");
	folder.add(params, "room");
	folder.add({ connect }, "connect").name("(re)connect");
	const stats = folder.addFolder("Remote stats (last second)");
	const labels = { state: "state", fps: "frames/s", Mbps: "Mbit/s", rttMs: "round trip (ms)", ageMs: "frame age (ms)", renderMs: "render (ms)", encodeMs: "encode (ms)", decodeMs: "decode (ms)", droppedVideo: "video chunks dropped (total)" };
	for (const [key, label] of Object.entries(labels)) stats.add(remoteSource.stats, key).name(label).listen().disable();
	if (params.source === "remote") connect();
	return folder;
}
