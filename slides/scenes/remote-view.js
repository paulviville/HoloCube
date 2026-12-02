/**
 * remote-view — the remote scene as the remote renderer sees it: the viewport box (Tr), the face
 * cameras of every local view of the group (one colour per user), the annotations in remote space.
 *
 * data-three-options: { group, interactive, frusta, camera }
 * Events: frusta(bool) · viewport({zoom, x, y, z}) · zoomTo({zoom, seconds})
 */
import { RemoteView } from "./common.js";

export default async function create(ctx) {
	const view = await new RemoteView(ctx, ctx.options).init();
	return view.instance();
}
