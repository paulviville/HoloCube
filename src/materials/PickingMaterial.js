/**
 * PickingMaterial — writes the local-space position of reconstructed remote texels that lie
 * within `rayRadius` of a ray into a world-position buffer (the picking buffer).
 *
 * Paper: §"Interactions: Picking, Pointers, and Annotations". Slides 24–26.
 * Output: rgb = local position, a = 1 for a candidate hit, a = 0 otherwise.
 * Non-hit texels still write depth, so the ray cannot pick through visible remote surfaces.
 */
import * as THREE from "../../three/three.module.js";
import { reconstructVertex, reconstructUniforms, reconstructFunctions, reconstructUniformValues } from "./reconstruct.glsl.js";

const fragmentShader = /* glsl */ `
	uniform vec3 rayOrigin;     // local space
	uniform vec3 rayDirection;  // local space, normalized
	uniform float rayRadius;    // local units
	${reconstructUniforms}
	varying vec2 vUv;
	${reconstructFunctions}

	void main () {
		vec2 uv = faceUv( vUv );

		float depth = texture2D( tDepth, uv ).r;
		if ( depth >= 1.0 ) discard;

		vec3 model = texelToModel( uv, depth );
		if ( !insideUnitCube( model ) ) discard;

		vec3 local = modelToLocal( model );
		gl_FragDepth = localWindowDepth( local );

		vec3 toPoint = local - rayOrigin;
		float distanceToRay = length( cross( toPoint, rayDirection ) );
		bool hit = distanceToRay < rayRadius && dot( rayDirection, toPoint ) > 0.0;

		gl_FragColor = hit ? vec4( local, 1.0 ) : vec4( 0.0 );
	}
`;

export default class PickingMaterial extends THREE.ShaderMaterial {
	constructor() {
		super({
			uniforms: {
				rayOrigin: { value: new THREE.Vector3() },
				rayDirection: { value: new THREE.Vector3(0, 0, -1) },
				rayRadius: { value: 0.01 },
				...reconstructUniformValues(),
			},
			vertexShader: reconstructVertex,
			fragmentShader,
			side: THREE.DoubleSide,
			blending: THREE.NoBlending,
		});
	}
}
