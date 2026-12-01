# Traceability

Paper element (draft `holocube.md`) → implementation → status. Sources dated 2026-12-01.

| Paper element | Implementation | Status |
|---|---|---|
| §3 Holocube: unit cube, Tl, Tr, six conversions | `src/HoloCube.js` (`Tl`, `Tr`, `localToModel` … `remoteToLocal`) | implemented |
| §3.1 Scale normalization (optional) | `HoloCube.normalizeScale`, GUI *normalize scale* | implemented |
| §3.2 Eq. (1) visible faces | `HoloCube.visibleFaces` | implemented |
| §3.2 hidden axis: no request, quad hidden | `main.js › requestFaceFrames`, `FaceFrame.visible`, `HoloCubeDisplay.update` | implemented |
| §3.3 Eq. (2)–(4) off-axis camera | `offAxisCamera`, `HoloCube.faceCameras` | implemented |
| §4.1 Eq. (5) filtering | `reconstruct.glsl.js › texelToModel, insideUnitCube`; `FaceMaterial` | implemented |
| §4.1 background-colour fallback (no depth) | — | missing |
| §4.2 Eq. (6) depth embedding | `reconstruct.glsl.js › localWindowDepth`; `FaceMaterial` (`gl_FragDepth`) | implemented |
| §4.3 Frames carry their camera | `FaceFrame.setCamera`; uniforms `invFaceProjection`, `invFaceView` | implemented |
| §5.1 Eq. (7) picking | `PickingMaterial`, `Picker.pick` | implemented |
| §5.2 Pointer | `main.js` (pointer sphere at the hit); ray line clamped to the hit in figure mode only (`src/figures/figureMode.js`) | partial |
| §5.3 Annotations in remote space | `SpatialAnnotations` | implemented |
| §6 Protocol, face requests, per-face frames | `src/remote/protocol.js`, `RemoteFrameSource`, `RemoteRenderer/` | implemented |
| §6.2 Eq. (8) linear depth quantization | `protocol.js › depthToWindow`; `RemoteRenderer/faceRenderer.js` (pack shader) | implemented |
| §6.3 Video colour, key frames, backlog | `RemoteRenderer/videoEncoders.js`, `frameDecoder.worker.js` | implemented |
| §7 Measurements | `docs/benchmarks/` (data, script) | measured (desktop only) |
| §7 Quest 3 picking (3 mm, 1024²) | author's earlier test; not re-measured in this code base | [CHECK] |
| §7 Perceptual effect of latency mitigation | — | not measured |
| Figures 1–7 | `figures/<id>.json` presets, `src/figures/figureMode.js`, outputs `figures/out/` | implemented |
| Figure 8 | `docs/benchmarks/plot.mjs` | implemented |
| Display stages (Fig. 3–4) | `src/render/stages.js`, `FaceMaterial` `stage` uniform | implemented |
| §4.3 Late frames: filtering and depth correct, lateral parallax error | `FaceFrame` camera; shown by `fig-latency-*` | implemented (error not quantified) |
