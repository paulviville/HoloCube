/**
 * FaceMaterial — displays a remote face frame on a face of the display, with
 * volume clipping (discard texels outside the unit cube) and depth-correct compositing
 * (write the depth of the reconstructed local position instead of the quad's depth).
 *
 * Stage: display        Paper: §4.1 Eq. (5) filtering, §4.2 Eq. (6) depth embedding   Slides: 15–21
 * What it shows: the remote content confined to the box and composited at its reconstructed depth.
 * Uniforms: stage (int, see src/render/stages.js):
 *             0 raw       face frame as a plain texture (background and out-of-box content visible, quad depth)
 *             1 filtered  Eq. (5) only: texels outside ]-0.5, 0.5[^3 discarded, quad depth
 *             2 embedded  Eq. (5) + Eq. (6): filtered and written at the reconstructed local depth (default)
 *             3 positions debug view: reconstructed model-space position p_m as colour, rgb = p_m + 0.5
 *           colorGain (float, 1 = unchanged): exposure tweak on the remote colour.
 * Output: remote colour converted to the output colour space; stage 3: p_m + 0.5 in [0, 1]^3,
 *         written without colour-space conversion so the colour is the data (x→red, y→green, z→blue).
 * Simplifications vs paper: none.
 * XR: works (uses the per-eye projectionMatrix / viewMatrix injected by three.js).
 */
import * as THREE from "../../three/three.module.js";
import { reconstructVertex, reconstructUniforms, reconstructFunctions, reconstructUniformValues } from "./reconstruct.glsl.js";

const fragmentShader = /* glsl */ `
	uniform sampler2D tColor;
	uniform float colorGain;
	uniform int stage;
	${reconstructUniforms}
	varying vec2 vUv;
	${reconstructFunctions}

	void main () {
		vec2 uv = faceUv( vUv );
		vec3 color = texture2D( tColor, uv ).rgb * colorGain;

		if ( stage == 0 ) {                         // raw: the frame as a texture on the quad
			gl_FragDepth = gl_FragCoord.z;
			gl_FragColor = vec4( color, 1.0 );
			#include <colorspace_fragment>
			return;
		}

		float depth = texture2D( tDepth, uv ).r;
		if ( depth >= 1.0 ) discard;                // background (far plane)

		vec3 model = texelToModel( uv, depth );     // Eq. (5): p_m = Tr^-1 V_f^-1 P_f^-1 x
		if ( !insideUnitCube( model ) ) discard;    // Eq. (5): keep iff |p_m|_inf < 0.5

		vec3 local = modelToLocal( model );         // Eq. (6): p_l = Tl p_m
		gl_FragDepth = stage == 1 ? gl_FragCoord.z  // filtered only: depth of the quad
		                          : localWindowDepth( local ); // Eq. (6): z_l

		gl_FragColor = vec4( color, 1.0 );
		#include <colorspace_fragment>
		if ( stage == 3 ) gl_FragColor = vec4( model + 0.5, 1.0 ); // data, no colour-space conversion
	}
`;

export default class FaceMaterial extends THREE.ShaderMaterial {
	constructor() {
		super({
			uniforms: {
				tColor: { value: null },
				colorGain: { value: 1.0 }, // exposure tweak; 1 = unchanged
				stage: { value: 2 },
				...reconstructUniformValues(),
			},
			vertexShader: reconstructVertex,
			fragmentShader,
			side: THREE.DoubleSide,
		});
	}
}
