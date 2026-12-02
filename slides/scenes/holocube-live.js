/**
 * holocube-live — the real pipeline in one canvas: local scene, Holocube display, remote content
 * rendered in-process into the face frames, filtered and depth-embedded.
 *
 * data-three-options: { group, stage, autoOrbit, camera, probe, grid, show: {box, faces}, annotations, zoom }
 * Events: stage(id) · show({box, faces, probe, grid}) · probe({x, y, z, radius}) · orbit(speed|bool)
 *         viewport({zoom, x, y, z}) · zoomTo({zoom, seconds}) · display({scale, y, angle})
 *         annotations([[x, y, z], …] remote space) · clearAnnotations()
 */
import { HoloView, THREE } from "./common.js";

export default async function create(ctx) {
	const o = ctx.options;
	const view = await new HoloView(ctx, { autoOrbit: 0.18, ...o }).init();
	if (o.show) view.instance().events.show(o.show);
	if (o.annotations) view.group.annotations = o.annotations.map((a) => new THREE.Vector3(...a));
	if (o.zoom) view.instance().events.viewport({ zoom: o.zoom });
	return view.instance();
}
