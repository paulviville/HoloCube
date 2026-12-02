/**
 * picking — a beam from a "hand" sweeps the remote content. The pixels of the picking buffer
 * that fall within the beam radius are highlighted over the view; the closest one is the hit.
 * Uses HoloView's picker (src/Picker.js, PickingMaterial).
 *
 * Events: radius({mm}) · sweep(bool)
 */
import { THREE, HoloView, COLORS } from "./common.js";

const overlayFragment = /* glsl */ `
	uniform sampler2D tPick;
	varying vec2 vUv;
	void main () {
		vec4 p = texture2D( tPick, vUv );
		if ( p.a < 0.5 ) discard;              // not a candidate
		gl_FragColor = vec4( 0.79, 0.16, 0.16, 0.9 );
	}
`;

export default async function create(ctx) {
	const view = await new HoloView(ctx, { autoOrbit: 0, camera: { position: [1.25, 1.45, 1.75] }, frameSize: 1024 }).init();
	view.pickRadius = 0.008;

	const hand = new THREE.Mesh(new THREE.SphereGeometry(0.03, 20, 14), new THREE.MeshStandardMaterial({ color: 0x5f5e5a }));
	hand.position.set(0.95, 0.72, 1.15);
	view.scene.add(hand);
	const rayLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: COLORS.marker }));
	rayLine.frustumCulled = false;
	view.scene.add(rayLine);
	const hit = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 12), new THREE.MeshBasicMaterial({ color: COLORS.marker }));
	view.scene.add(hit);

	// Full-screen overlay of the picking buffer (same camera, so it lines up with the view).
	const overlayMaterial = new THREE.ShaderMaterial({
		uniforms: { tPick: { value: null } },
		vertexShader: "varying vec2 vUv; void main () { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }",
		fragmentShader: overlayFragment,
		transparent: true,
		depthTest: false,
		depthWrite: false,
	});
	const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), overlayMaterial);
	quad.frustumCulled = false;
	const overlay = new THREE.Scene().add(quad);
	const ortho = new THREE.OrthographicCamera();

	let t = 0, sweeping = true;
	const inst = view.instance({
		radius: ({ mm }) => { view.pickRadius = mm / 1000; },
		sweep: (on) => { sweeping = on; },
	});
	inst.update = (dt) => {
		if (sweeping) t += dt;
		const target = new THREE.Vector3(0.22 * Math.sin(t * 0.55), 1.0 + 0.22 * Math.sin(t * 0.83), 0);
		view.pickRay = { origin: hand.position.clone(), direction: target.sub(hand.position).normalize() };
		view.update(dt);
	};
	inst.render = (r) => {
		view.render(r);
		const ray = view.pickRay;
		const end = view.hit ?? ray.origin.clone().addScaledVector(ray.direction, 3);
		rayLine.geometry.setFromPoints([ray.origin, end]);
		hit.visible = !!view.hit;
		if (view.hit) hit.position.copy(view.hit);
		// Redraw the scene with the updated ray and hit, then the candidates on top.
		r.render(view.scene, view.camera);
		overlayMaterial.uniforms.tPick.value = view.picker.target.texture;
		const autoClear = r.autoClear;
		r.autoClear = false;
		r.render(overlay, ortho);
		r.autoClear = autoClear;
	};
	return inst;
}
