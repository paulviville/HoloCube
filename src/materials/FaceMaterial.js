/**
 * FaceMaterial — displays a remote face frame on a face of the display, with
 * volume clipping (discard texels outside the unit cube) and depth-correct compositing
 * (write the depth of the reconstructed local position instead of the quad's depth).
 *
 * Paper: §"Display, Filtering, and Occlusion". Slides 17–22 ("Plongement local").
 * Output: remote colour (× colorGain), gl_FragDepth = local window depth of the reconstructed point.
 * XR: works (uses the per-eye projectionMatrix / viewMatrix injected by three.js).
 */
import * as THREE from "../../three/three.module.js";
import { reconstructVertex, reconstructUniforms, reconstructFunctions, reconstructUniformValues } from "./reconstruct.glsl.js";

const fragmentShader = /* glsl */ `
	uniform sampler2D tColor;
	uniform float colorGain;
	${reconstructUniforms}
	varying vec2 vUv;
	${reconstructFunctions}

	void main () {
		vec2 uv = faceUv( vUv );

		float depth = texture2D( tDepth, uv ).r;
		if ( depth >= 1.0 ) discard;              // background (far plane)

		vec3 model = texelToModel( uv, depth );
		if ( !insideUnitCube( model ) ) discard;  // volume clipping

		vec3 local = modelToLocal( model );
		gl_FragDepth = localWindowDepth( local ); // depth-correct compositing
		gl_FragColor = vec4( texture2D( tColor, uv ).rgb * colorGain, 1.0 );
	}
`;

export default class FaceMaterial extends THREE.ShaderMaterial {
	constructor() {
		super({
			uniforms: {
				tColor: { value: null },
				// The original implementation doubles the remote colour (see docs/paper/discrepancies.md).
				colorGain: { value: 2.0 },
				...reconstructUniformValues(),
			},
			vertexShader: reconstructVertex,
			fragmentShader,
			side: THREE.DoubleSide,
		});
	}
}
