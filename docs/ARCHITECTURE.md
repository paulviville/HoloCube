# HoloCube — architecture

Static web page, no build step. three.js **r169**, vendored in `three/` (imported by relative path, no importmap). `WebGLRenderer` (WebGL2, GLSL via `ShaderMaterial`). GUI: lil-gui. Run: `node ../tools/serve.mjs . 8080`, then open http://localhost:8080.

## Modules

| File | Role |
|---|---|
| `main.js` | Bootstrap: renderer, local scene, camera, wiring, frame loop. Exposes `window.holoCubeApp` for debugging and figure scripts. |
| `src/HoloCube.js` | Coordinate framework: Tl (display) and Tr (viewport), point conversions, visible-face test, off-axis face cameras (`offAxisCamera`). No rendering. |
| `src/HoloCubeDisplay.js` | Per-eye visible objects: translucent `box` and three face quads (`faces`). Places each quad on the side its frame was rendered for and feeds the materials. |
| `src/frames/FaceFrame.js` | Latest RGB-D image for one (eye, axis), plus the face camera it was rendered with. |
| `src/frames/LocalFrameSource.js` | Renders the remote scene in-process into float render targets (reference path, figures). |
| `src/frames/RemoteFrameSource.js` | Requests face frames from a RemoteRenderer over WebRTC; fills frames asynchronously with the camera actually used. See [REMOTE.md](REMOTE.md). |
| `src/frames/frameDecoder.worker.js` | Decodes remote face frames off the main thread (image, depth → window depth). |
| `src/remote/protocol.js` | Binary protocol (face request / face frame), chunking, deflate. Shared with RemoteRenderer. |
| `src/remote/peer.js` | WebRTC peer + DataChannel setup through the RemoteRenderer signaling server. |
| `src/materials/reconstruct.glsl.js` | Shared GLSL: texel → model → local reconstruction, volume test, local depth. |
| `src/materials/FaceMaterial.js` | Display shader: volume clipping + depth-correct compositing. |
| `src/materials/PickingMaterial.js` | Writes local positions of texels within a radius of a ray (world-position buffer). |
| `src/Picker.js` | Renders the picking buffer, reads it back, returns the hit closest to the ray origin. |
| `src/SpatialAnnotations.js` | Markers stored in remote space, re-projected through Tr⁻¹ and Tl every frame. |
| `src/scene/remoteScene.js` | The remote content (lung airway mesh; torus knots as alternative). |
| `src/input/gui.js` | lil-gui panel and the shared `params` state. |
| `src/input/desktop.js` | OrbitControls, mouse picking ray, shift-click annotation. |
| `src/input/xr.js` | XR controller 0: ray, trigger, thumbstick, squeeze. |
| `src/render/stages.js` | Display pipeline stages (raw / filtered / embedded / positions) for the GUI, keys 1–4 and figures. |
| `src/figures/figureMode.js` | `?figure=<id>`: loads `figures/<id>.json`, sets the state, captures PNGs (see `figures/README.md`). |

## Frame loop (`main.js › animate`)

1. `holoCube.faceCameras(eyePosition)` → 3 off-axis cameras (remote space), one per axis; an axis whose two faces are both hidden (eye between its planes) is not requested and its quad is hidden.
2. `frameSources[params.source].request(frame, faceCamera, frameId)` for each visible face (local: immediate; remote: asynchronous) (both eyes in XR; left only on desktop). Skipped on desktop when *request frames* is off.
3. `display.update()` → box/face transforms from Tl, uniforms from each frame's own camera.
4. `picker.pick(...)` with the desktop or controller ray → pointer position, `lastHit`.
5. `annotations.update()`, then render the local scene with the local camera (XR: stereo).

XR is disabled while rendering face frames and picking, and the XR framebuffer is restored before the final render.

## Scene graph

```
scene
├─ GridHelper
├─ displays.left.box      (translucent box + edges)
├─ displays.left.faces    (3 face quads; layer 0 on desktop, layer 1 in XR)
├─ displays.right.faces   (added on sessionstart; layer 2)
├─ pointer                (red sphere at the picked point)
├─ annotations.group
└─ XR controller 0 (+ ray line)
```

## State

- Geometry state: the `HoloCube` instance (display and viewport position, rotation, scale).
- UI state: `params` in `src/input/gui.js`. The GUI writes into `holoCube`; XR thumbsticks write into `holoCube` directly (the GUI does not reflect them).
- Frame state: `frames[eye][axis]` (`FaceFrame`).

## Input paths

See [CONTROLS.md](CONTROLS.md).
