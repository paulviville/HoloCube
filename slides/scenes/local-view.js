/**
 * local-view — one user's local scene with the Holocube display, sharing a group (Tl, Tr,
 * annotations) with other canvases on the slide, typically a remote-view.
 *
 * data-three-options: { group, interactive, picking, autoOrbit, camera, color, stage, frameSize }
 *   interactive: orbit with the mouse; picking: hover pointer, Shift+click adds an annotation.
 * Events: as holocube-live, plus scale({value}) for the display and zoom({value}) for the viewport
 * (range inputs), and resetView().
 */
import { HoloView, THREE, applyDisplay, applyViewport } from "./common.js";

export default async function create(ctx) {
	const view = await new HoloView(ctx, ctx.options).init();
	const home = { position: view.camera.position.clone() };
	return view.instance({
		scale: ({ value }) => applyDisplay(view.group, { scale: value }),
		zoom: ({ value }) => applyViewport(view.group, { zoom: value }),
		pan: ({ value }) => applyViewport(view.group, { x: value }),
		resetView: () => {
			view.camera.position.copy(home.position);
			view.controls?.target.copy(view.target);
			applyDisplay(view.group, { scale: 1 });
			applyViewport(view.group, { zoom: 1, x: 0, y: 0, z: 0 });
		},
		addAnnotation: (a) => view.group.annotations.push(new THREE.Vector3(...a)),
	});
}
