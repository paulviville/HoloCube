/**
 * latency — the camera orbits while the face frames are rendered for where the eye was `delay` ms
 * ago, as if they had come back late from a remote renderer.
 *   frameCamera on:  frames are reprojected with the camera they were rendered with (the Holocube):
 *                    clipping and depth stay right, the image looks painted on the faces.
 *   frameCamera off: frames are reprojected with the current camera (the naive way): clipping and
 *                    depth break too.
 *
 * Events: delay({ms}) · frameCamera({on})
 */
import { THREE, HoloView } from "./common.js";

export default async function create(ctx) {
	const view = await new HoloView(ctx, { autoOrbit: 0.6, camera: { position: [1.4, 1.35, 1.7] } }).init();
	const history = []; // { time, position }
	let delay = 0.5, useFrameCamera = true;

	view.afterRequest = (frames) => {
		if (useFrameCamera) return;
		// The naive way: pretend the late frames were rendered from the current eye.
		for (const fc of view.holoCube.faceCameras(view.camera.position)) frames[fc.axis].setCamera(fc.view, fc.projection);
	};

	const inst = view.instance({
		delay: ({ ms }) => { delay = ms / 1000; },
		frameCamera: ({ on }) => { useFrameCamera = on; },
	});
	inst.update = (dt) => {
		view.update(dt);
		history.push({ time: view.time, position: view.camera.position.clone() });
		while (history.length > 2 && history[1].time <= view.time - delay) history.shift();
		const past = history[0];
		view.frameEye = delay > 0 && past ? past.position : null;
	};
	return inst;
}
