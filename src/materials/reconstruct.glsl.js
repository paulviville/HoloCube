/**
 * Shared GLSL: reconstruct a remote texel in model and local space.
 * Paper: §"Filtering" and §"Occlusion and Depth Embedding". Slide 18 ("So many matrices").
 *
 *   remote clip --invFaceProjection--> remote view --invFaceView--> remote --TrInverse--> model --Tl--> local
 *
 * Uniforms:
 *   tDepth             remote depth buffer, window depth in [0, 1] (OpenGL convention, 1 = far = background)
 *   invFaceProjection  inverse projection of the face camera the frame was rendered with
 *   invFaceView        inverse view of that face camera
 *   TrInverse          Remote-to-Model (current)
 *   Tl                 Model-to-Local (current)
 */
export const reconstructVertex = /* glsl */ `
	varying vec2 vUv;

	void main () {
		vUv = uv;
		gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
	}
`;

export const reconstructUniforms = /* glsl */ `
	uniform mat4 projectionMatrix; // injected by three.js in the vertex stage only (viewMatrix is in both)
	uniform sampler2D tDepth;
	uniform mat4 invFaceProjection;
	uniform mat4 invFaceView;
	uniform mat4 TrInverse;
	uniform mat4 Tl;
`;

export const reconstructFunctions = /* glsl */ `
	// Strictly inside the unit cube ]-0.5, 0.5[^3.
	bool insideUnitCube ( vec3 m ) {
		return all( lessThan( abs( m ), vec3( 0.5 ) ) );
	}

	// Remote texel (uv + window depth) -> model space.
	vec3 texelToModel ( vec2 uv, float windowDepth ) {
		vec4 remoteClip = vec4( vec3( uv, windowDepth ) * 2.0 - 1.0, 1.0 );
		vec4 remoteView = invFaceProjection * remoteClip;
		remoteView /= remoteView.w;
		vec4 remote = invFaceView * remoteView;
		return ( TrInverse * remote ).xyz;
	}

	// Model space -> local space.
	vec3 modelToLocal ( vec3 m ) {
		return ( Tl * vec4( m, 1.0 ) ).xyz;
	}

	// Local space -> window depth of the local camera rendering this fragment.
	float localWindowDepth ( vec3 local ) {
		vec4 localClip = projectionMatrix * viewMatrix * vec4( local, 1.0 );
		return ( localClip.z / localClip.w ) * 0.5 + 0.5;
	}

	// The face quad is double sided; seen from behind its u axis is mirrored.
	vec2 faceUv ( vec2 uv ) {
		return gl_FrontFacing ? uv : vec2( 1.0 - uv.x, uv.y );
	}
`;

export function reconstructUniformValues() {
	return {
		tDepth: { value: null },
		invFaceProjection: { value: null },
		invFaceView: { value: null },
		TrInverse: { value: null },
		Tl: { value: null },
	};
}
