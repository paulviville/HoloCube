# Notation

Sources: `Holocube (1).pdf` (notes + draft, workspace root) and `HoloCube.pdf` (slides). Convention: column vectors, p' = M p.

## Spaces

| Term (paper) | Meaning | Code |
|---|---|---|
| model space | Space of the unit cube [-0.5, 0.5]³, shared by display and viewport | `model` |
| local space | World space of the local (locally rendered, immersive) scene | `local` |
| remote space | World space of the remote (remotely rendered) scene | `remote` |
| remote clip space | Clip space of a face camera | `remoteClip` (GLSL) |
| local clip space | Clip space of the local (eye) camera | `localClip` (GLSL) |

## Objects

| Term | Meaning | Code |
|---|---|---|
| display | The unit cube placed in local space by Tl: the box the user sees | `HoloCubeDisplay`, `holoCube.display*` |
| viewport | The unit cube placed in remote space by Tr: the region of the remote scene shown | `holoCube.viewport*` |
| face (±x, ±y, ±z) | One of the six faces; at most 3 visible from outside | `axis` + `sign` |
| face camera C_r | Off-axis (view, projection) pair for one face, remote space | `faceCameras()`, `offAxisCamera()` |
| face frame | RGB-D image rendered with one face camera, stored with that camera | `FaceFrame` |
| face quad | Quad carrying a face frame on the display | `HoloCubeDisplay` quads |
| picking buffer | Off-screen world-position buffer (local positions of candidate hits) | `Picker` |
| frame source | Producer of face frames (local or remote) | `LocalFrameSource`, `RemoteFrameSource` |
| face request / face frame | Protocol messages: camera sent to the renderer / RGB-D image returned with that camera | `src/remote/protocol.js` |

## Matrices

| Symbol | Meaning | Code |
|---|---|---|
| Tl | Model-to-Local (local transform; places the display) | `holoCube.Tl`, uniform `Tl` |
| Tl⁻¹ | Local-to-Model | `holoCube.TlInverse` |
| Tr | Model-to-Remote (remote transform; places the viewport) | `holoCube.Tr` |
| Tr⁻¹ | Remote-to-Model | `holoCube.TrInverse`, uniform `TrInverse` |
| Tr·Tl⁻¹ | Local-to-Remote | `localToRemote()` |
| Tl·Tr⁻¹ | Remote-to-Local | `remoteToLocal()` |
| V_f, P_f | View and projection of the face camera for face f | `frame.view`, `frame.projection` |
| C_r = P_f·V_f | Remote camera (slide 18) | — |
| C_l | Local camera (projection · view of the eye) | three.js `projectionMatrix * viewMatrix` |

## Scalars

| Symbol | Meaning | Units | Code |
|---|---|---|---|
| n, f | Near / far plane of a face camera; n = distance from the eye to the face, f = n + box depth | remote units | `near`, `far` |
| l, r, b, t | Frustum extents on the near plane | remote units | `offAxisCamera` |
| ε (radius) | Picking beam radius | local units (m in XR) | `params.rayRadius`, uniform `rayRadius` |
| Ŝ | Normalized viewport scale, S_r / max(S_r) (optional) | — | `HoloCube.normalizeScale`, `#update` |

Previous code names (before the cleanup): `view*` → `viewport*`, `scale/position/rotation` → `display*`, `invOAProj/invOAView` → `invFaceProjection/invFaceView`, `invTransform` → `TrInverse`, `transform·scalingFactor` → `Tl`, `epsilon` → `rayRadius`, `DepthMaterial` → `FaceMaterial`, `screens` → `faces`.
