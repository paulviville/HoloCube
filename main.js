/**
 * HoloCube — bootstrap and frame loop.
 *
 * Per rendered frame:
 *   1. compute the off-axis face cameras from each eye (HoloCube.faceCameras),
 *   2. request one face frame per face from the frame source (local or remote),
 *   3. update the displays (Tl transform + each frame's own camera matrices),
 *   4. pick along the pointer / controller ray, update annotations,
 *   5. render the local scene.
 * See docs/ARCHITECTURE.md.
 */
import * as THREE from "./three/three.module.js";
import { VRButton } from "./three/webxr/VRButton.js";
import HoloCube, { AXES } from "./src/HoloCube.js";
import HoloCubeDisplay from "./src/HoloCubeDisplay.js";
import FaceFrame from "./src/frames/FaceFrame.js";
import LocalFrameSource from "./src/frames/LocalFrameSource.js";
import RemoteFrameSource from "./src/frames/RemoteFrameSource.js";
import Picker from "./src/Picker.js";
import SpatialAnnotations from "./src/SpatialAnnotations.js";
import { createRemoteScene } from "./src/scene/remoteScene.js";
import { createGui, addFrameSourceGui, params } from "./src/input/gui.js";
import { createXrInput } from "./src/input/xr.js";
import { createDesktopInput } from "./src/input/desktop.js";
import { STAGES, stageById } from "./src/render/stages.js";
import { setupFigure } from "./src/figures/figureMode.js";

/// Renderer, local scene, local camera
const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
renderer.autoClear = false;
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
document.body.appendChild(renderer.domElement);
document.body.appendChild(VRButton.createButton(renderer));

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xffffff);
scene.add(new THREE.GridHelper());

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.01, 50);
camera.position.set(1.5, 1.5, 2);

window.addEventListener("resize", () => {
	if (renderer.xr.isPresenting) return;
	camera.aspect = window.innerWidth / window.innerHeight;
	camera.updateProjectionMatrix();
	renderer.setSize(window.innerWidth, window.innerHeight);
});

/// HoloCube, remote content, frames
const holoCube = new HoloCube();
const remote = await createRemoteScene("./");
const frameSources = {
	local: new LocalFrameSource(renderer, remote.scene, { width: 2048, height: 2048 }),
	remote: new RemoteFrameSource(),
};

const EYES = ["left", "right"];
const frames = Object.fromEntries(EYES.map((eye) => [eye, Object.fromEntries(AXES.map((axis) => [axis, new FaceFrame(eye, axis)]))]));
const displays = Object.fromEntries(EYES.map((eye) => [eye, new HoloCubeDisplay(holoCube, frames[eye])]));
scene.add(displays.left.box, displays.left.faces);

/// Picking, pointer, annotations
const picker = new Picker(renderer, { width: 1024, height: 1024 });
const pointer = new THREE.Mesh(new THREE.SphereGeometry(0.025, 32, 32), new THREE.MeshBasicMaterial({ color: 0xff0000 }));
pointer.visible = false;
scene.add(pointer);

const annotations = new SpatialAnnotations(holoCube);
scene.add(annotations.group);

let lastHit;
const addAnnotationAtHit = () => { if (lastHit) annotations.add(lastHit); };

/// Inputs
const desktop = createDesktopInput(camera, renderer.domElement, { onSelect: addAnnotationAtHit });
const xr = createXrInput(renderer, scene, holoCube, { onSelect: addAnnotationAtHit });
const gui = createGui(holoCube, {
	onColorGain: (v) => { for (const eye of EYES) displays[eye].colorGain = v; },
	onContentChange: (name) => {
		remote.content.lungs.visible = name === "lungs";
		remote.content.knots.visible = name === "knots";
	},
});
addFrameSourceGui(gui, frameSources.remote);

/// Pipeline stage (GUI, keys 1–4)
const setStage = (id) => {
	params.stage = stageById(id).id;
	for (const eye of EYES) displays[eye].stage = stageById(id).value;
	gui.controllersRecursive().forEach((c) => c.updateDisplay());
};
gui.add(params, "stage", Object.fromEntries(STAGES.map((s) => [s.label, s.id]))).name("pipeline stage").onChange(setStage);
window.addEventListener("keydown", (e) => {
	if (e.target instanceof HTMLInputElement) return;
	const s = STAGES.find((st) => st.key === e.key);
	if (s) setStage(s.id);
});

renderer.xr.addEventListener("sessionstart", () => {
	// Place the XR origin so the user starts where the desktop camera was.
	const offset = new XRRigidTransform(camera.position.clone().negate());
	renderer.xr.setReferenceSpace(renderer.xr.getReferenceSpace().getOffsetReferenceSpace(offset));
	desktop.enabled = false;
	// Each eye sees only its own face quads.
	scene.add(displays.right.faces);
	displays.left.setFaceLayer(1);
	displays.right.setFaceLayer(2);
});

renderer.xr.addEventListener("sessionend", () => {
	scene.remove(displays.right.faces);
	displays.left.setFaceLayer(0);
	desktop.enabled = true;
});

/// Frame loop
let frameId = 0;
const rayOrigin = new THREE.Vector3();
const rayDirection = new THREE.Vector3();

function requestFaceFrames(eye, eyePosition) {
	for (const faceCamera of holoCube.faceCameras(eyePosition)) {
		const frame = frames[eye][faceCamera.axis];
		frame.visible = faceCamera.visible;
		if (faceCamera.visible) frameSources[params.source].request(frame, faceCamera, frameId);
	}
}

function animate() {
	++frameId;
	const presenting = renderer.xr.isPresenting;
	// In XR the current render target is the XR framebuffer: keep it to restore before the final render.
	const outputTarget = renderer.getRenderTarget();

	// Render the face frames with XR disabled, so render targets are not treated as XR layers.
	renderer.xr.enabled = false;

	let pickCamera;
	if (presenting) {
		const [leftEye, rightEye] = renderer.xr.getCamera().cameras;
		requestFaceFrames("left", leftEye.position);
		requestFaceFrames("right", rightEye.position);
		xr.getRay(rayOrigin, rayDirection);
		xr.update();
		pickCamera = leftEye;
	} else {
		// frameEye (figures): request the frames from another eye than the camera rendering the scene.
		if (params.requestFrames) requestFaceFrames("left", params.frameEye ?? camera.position);
		if (params.rayOverride) { rayOrigin.copy(params.rayOverride.origin); rayDirection.copy(params.rayOverride.direction); }
		else desktop.getRay(rayOrigin, rayDirection);
		pickCamera = camera;
	}

	for (const eye of EYES) displays[eye].update();
	annotations.update();

	displays.left.setPickingRay(rayOrigin, rayDirection, params.rayRadius);
	lastHit = picker.pick(displays.left, pickCamera, rayOrigin);
	pointer.visible = lastHit !== undefined;
	if (lastHit) pointer.position.copy(lastHit);
	for (const hook of onFrame) hook({ lastHit, rayOrigin, rayDirection });

	renderer.xr.enabled = true;
	renderer.setRenderTarget(outputTarget);
	renderer.render(scene, camera);
}

const onFrame = []; // per-frame hooks (figures), called before the final render
renderer.setAnimationLoop(animate);

// Exposed for debugging and figure scripts.
window.holoCubeApp = {
	renderer, scene, camera, holoCube, frames, displays, picker, annotations, params, remote, frameSources,
	gui, desktop, pointer, onFrame, setStage,
	step: animate, // render one frame now (captures do not depend on requestAnimationFrame)
};

const figureId = new URLSearchParams(location.search).get("figure");
if (figureId) await setupFigure(window.holoCubeApp, figureId);
