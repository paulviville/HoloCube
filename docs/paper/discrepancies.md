# Discrepancies and open questions

Between the notes/draft (`Holocube (1).pdf`), the slides (`HoloCube.pdf`) and the code. Status: **open** (needs the author), **fixed** (changed in code, behaviour difference noted), **kept** (left as is on purpose).

| # | Location | What the sources say | What the code does | Status |
|---|---|---|---|---|
| 1 | Slide 9 | Local-to-remote = `Tl⁻¹·Tr`, remote-to-local = `Tr⁻¹·Tl`; "Tr⁻¹ – model to remote" | Draft (p.2, p.13) gives `Tr·Tl⁻¹` and `Tl·Tr⁻¹`, which is right for column vectors; Tr⁻¹ is remote-to-model | resolved — slides will be redone; paper uses `Tr·Tl⁻¹` |
| 2 | Draft §Holocube | Tl = placement of the display | Tl also includes the normalized viewport scale (display takes the viewport's aspect ratio). Notes p.8 call it optional | resolved — paper: optional, keeps the display at a size suited to the viewer whatever the viewport size; code: `normalizeScale` (GUI *normalize scale*, on by default) |
| 3 | Draft §Finding visible faces | If the eye lies between ±0.5 on an axis, neither face is visible | The +0.5 face is still rendered and displayed (wasted render, no visual effect once clipped) | fixed — no request, quad hidden (`FaceFrame.visible`) |
| 4 | — | Not mentioned | Remote colour is multiplied by 2 in the display shader (now `colorGain`, default 2) | fixed — was a quick fix for dark colours: face frames are linear and the shader did not convert to sRGB. Now `#include <colorspace_fragment>`, gain default 1; matches a direct render |
| 5 | Draft §Picking | Not mentioned | Original picking shader did not mirror the UVs of back-facing quads (the display shader did) | fixed — oversight; both use `faceUv()` |
| 6 | Draft §Picking | Hit = texel within the radius | Original cleared the picking buffer with alpha 0, and alpha 0 also meant "hit": background pixels counted as hits at the local origin | fixed — hit = alpha 1, miss/background = alpha 0 |
| 7 | — | — | On XR session start, the code negated `camera.position` in place (desktop camera mirrored after leaving XR) | fixed — uses a copy |
| 8 | Draft §Display | Frames are reprojected with the projection matrix used to render them | Original used the matrices of the *current* eye position for unprojection (identical in-process, wrong with latency) | fixed — each `FaceFrame` stores its camera |
| 9 | Draft §Limitations (picking) | "ray diameter of 3 mm" with a 1024² buffer | GUI default radius 0.01 (1 cm radius) | resolved — 3 mm diameter used on Quest 3; default radius now 0.0015 |
| 10 | Desktop | — | Desktop picking ray was fixed at origin (-1,-1,-1), direction (1,1,1); now from the camera through the mouse. OrbitControls target moved from (0,0,0) to the cube centre (0,1,0) | changed (input only) |
| 11 | Draft §Advantages | "The local system transmits a 4x4 projection matrix" | The remote renderer needs view **and** projection (lighting is view-dependent); the protocol sends both | resolved — paper says two matrices (view + projection) |
| 12 | Draft §Filtering, §Advantages | Background-colour discard and a simple texture shader as fallback when no depth buffer is available | Not implemented: frames without depth are not supported | open — implement the fallback, or drop it from the paper? |
| 13 | Draft §Limitations (picking) | Quest 3: 3 mm ray, 1024² buffer, no noticeable degradation | Measured with the earlier implementation; not re-measured since the rework | open — re-measure on Quest 3 |
| 14 | Draft §Advantages | Display shader ≈ 40 lines, picking ≈ 60 lines | ≈ 47 and ≈ 50 lines of GLSL (non-comment, shared reconstruction included) | article quotes ≈ 50 / ≈ 50 [CHECK] |
