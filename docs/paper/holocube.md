# Holocube: a Holographic Viewport for Latency-Tolerant Remote Rendering in Immersive Environments

*Paul Viville, Erwan Duhamel [CHECK: author list]*

> **Draft status.** Built from the author's notes and draft (`Holocube (1).pdf`), the slides (`HoloCube.pdf`), the reworked implementation and measurements taken with it. `[CITE: …]` marks a reference to find; `[CHECK]` marks a statement that depends on something not verified yet. Notation: [notation.md](notation.md); stage-by-stage equations: [pipeline.md](pipeline.md); paper → code map: [traceability.md](traceability.md). Section numbers are provisional.

## Abstract

Remote rendering of large-scale scientific datasets in immersive environments is constrained by latency, bandwidth, and strict display requirements such as high frame rates and low motion-to-photon delay. These constraints complicate the direct streaming of fully immersive scenes to virtual reality systems and can degrade user experience and interaction fidelity. This paper introduces Holocube, a lightweight holographic viewport metaphor that embeds a remotely rendered scene within a locally computed immersive environment. Holocube represents the remote content as a bounded volumetric display mapped onto a cube geometry, with coordinate transformations linking local and remote spaces. Off-axis projection matrices are computed per visible face from the tracked user position, enabling consistent perspective rendering of the remote scene. Depth-aware filtering and fragment reprojection confine the displayed content to the cubic volume and give coherent occlusion with local geometry. Ray-based picking and spatial annotation are supported through reconstruction of fragment positions in local space. Each streamed frame carries the camera it was rendered with, so late frames are still clipped to the volume and composited at the right depth, degrading only to a slightly wrong perspective. The approach requires minimal data exchange, limited to two camera matrices per face and colour and depth buffers, and can be integrated into existing immersive analytics pipelines with low overhead. We describe a browser-based implementation (WebGL, WebXR, WebRTC) and report its frame rate and latency across image and video codecs and face resolutions. [CHECK: the claim that Holocube *mitigates the perceptual impact* of latency is argued, not yet measured with users.]

## 1 Introduction

The widespread availability of affordable virtual reality (VR) head-mounted displays (HMDs), together with increasingly reliable high-bandwidth, low-latency network infrastructures (e.g., 5G, Wi-Fi 7, and fiber-optic networks), has contributed to growing interest in collaborative VR applications [CITE: collaborative VR]. This trend is particularly evident in immersive analytics, where interactive exploration of complex data in three-dimensional environments is central to scientific inquiry [CITE: immersive analytics].

Large-scale physical simulations play a critical role in many scientific domains, including climate science, astrophysics, and computational fluid dynamics. The scale and complexity of these simulations continue to increase, leading to substantial computational demands. Rendering such simulations at interactive frame rates is computationally expensive and often requires specialized hardware or compute clusters. Even when rendering is feasible on a high-end GPU, the associated datasets, frequently ranging from tens to hundreds of terabytes [CHECK: source for dataset sizes], are difficult to distribute among multiple collaborators, particularly when geographically dispersed. As a result, remote rendering combined with frame streaming to end users becomes an attractive solution, and in some cases a necessary one [CITE: remote rendering for VR / cloud VR].

Streaming to immersive displays such as VR HMDs or Cave Automatic Virtual Environments (CAVEs) [CITE: Cruz-Neira 1992, CAVE] introduces additional constraints compared to conventional two-dimensional displays. Immersive systems typically operate at high frame rates (90–120 Hz) and require low motion-to-photon latency to maintain user comfort. Low or unstable frame rates and elevated latency are known to increase the risk of cybersickness and degrade task performance [CITE: cybersickness, latency in VR].

In remote rendering scenarios, latency is bounded not only by rendering time and encoding overhead but also by network routing and physical transmission limits. Propagation delay in fiber-optic networks imposes a lower bound on round-trip latency, about 1 ms per 100 km of fiber, which increases with geographic distance [CHECK: figure and citation]. Additionally, variable rendering workloads and bandwidth fluctuations lead to inconsistent frame delivery. These factors make direct streaming of a fully immersive scene to HMDs or CAVEs technically challenging and perceptually fragile.

To address these constraints, we propose a holographic viewport metaphor, termed Holocube. Holocube is a dynamic three-dimensional viewport into a remotely rendered scene, embedded within a locally computed immersive environment. Rather than streaming an entire immersive scene directly to the display, the remote content is mapped onto a bounded geometric volume: a box placed within the local scene.

The Holocube geometry serves two primary functions. First, it provides a spatial reference for computing the appropriate remote camera parameters from the user's tracked position. Second, it acts as a surface onto which the remotely rendered images are mapped as textures. When per-pixel depth from the remote renderer is available, it is used to improve spatial integration, enabling correct occlusion between local and remote content and interaction techniques such as picking and annotation.

By embedding the streamed content within a locally rendered environment that keeps stable frame rates and low latency, Holocube confines the effect of a slow or late remote stream to the content of the box: the rest of the scene, the user's hands and tools, and head tracking remain local. At the same time, it enables integration of remote, large-scale scientific visualizations into existing immersive analytics pipelines without requiring full-scene streaming to the end device.

**Contributions.**
- The Holocube metaphor: a coordinate framework (one unit cube, two transforms) linking a local immersive scene and a remote scene (§3).
- A per-face off-axis rendering and depth-based reconstruction scheme that confines the remote content to the box, embeds it with correct occlusion, and supports picking and spatial annotations (§3–§5).
- A minimal request/response protocol in which each frame carries the camera it was rendered with, so that late frames keep correct clipping and depth (§4.3, §6).
- A browser implementation and measurements of frame rate and latency across colour codecs and resolutions (§7).

**Related work.** [TODO: section to write.] Head-coupled perspective on a fixed screen, "fish tank VR" [CITE: Ware et al. 1993]; generalized off-axis perspective projection [CITE: Kooima 2008]; cubic and volumetric perspective-corrected displays [CITE: pCubee, Stavness et al. 2010; cubic displays]; depth-image-based rendering and reprojection of RGB-D frames [CITE: DIBR, Fehn 2004; image warping / timewarp]; remote and split rendering for VR [CITE]; remote visualization tools (ParaView) [CITE: ParaView].

## 2 Definitions

- **Model space**: coordinate system in which a geometric object is originally defined. Vertices are expressed relative to the object's local origin. For Holocube, the space of the unit cube $`[-\tfrac12,\tfrac12]^3`$.
- **World space**: global coordinate system of a scene. Holocube involves two: **local space** (the immersive scene rendered on the user's device) and **remote space** (the scene rendered by the remote renderer).
- **View space**: coordinates after applying the view matrix to world-space coordinates; the camera (eye) is at the origin.
- **Projection (clip) space**: coordinates after applying the projection matrix to view-space coordinates. After the perspective division, depth is mapped to *window depth* in $`[0,1]`$.
- **Off-axis projection matrix**: perspective projection matrix with an asymmetric viewing frustum, commonly used in head-tracked or multi-surface displays [CITE: Kooima 2008].
- **Clipping volume**: spatial region that determines what geometry is considered for rendering; geometry outside it is discarded.

We call **display** the cube as placed in local space (what the user sees) and **viewport** the cube as placed in remote space (the region of the remote scene that is shown). A **face frame** is the colour and depth image rendered for one face of the cube.

## 3 Holocube

Visually, the Holocube is a box-shaped display embedded in the local environment that presents the contents of a corresponding box-shaped viewport defined in remote space. Conceptually, it functions as a spatially bounded window into a remote scene. Mathematically, Holocube is a coordinate transformation framework linking remote and local spaces through a shared model space.

In practice, the system is defined by a unit cube in model space, covering $`[-\tfrac12,\tfrac12]^3`$, and two $`4\times4`$ homogeneous transformation matrices: a local transform $`T_l`$ and a remote transform $`T_r`$. Applying $`T_l`$ to the unit cube determines the position, orientation, and scale of the display in local space. Applying $`T_r`$ to the same cube defines the position, orientation, and scale of the viewport in remote space (moving, scaling and rotating $`T_r`$ pans, zooms and tilts the view of the remote scene).

$`T_l`$ and $`T_l^{-1}`$ convert point coordinates between local space and model space, while $`T_r`$ and $`T_r^{-1}`$ convert point coordinates between remote space and model space. Consequently, $`T_l\,T_r^{-1}`$ transforms remote coordinates into local coordinates, and $`T_r\,T_l^{-1}`$ transforms local coordinates into remote coordinates. These transformations are referred to as Local-to-Model ($`T_l^{-1}`$), Model-to-Local ($`T_l`$), Remote-to-Model ($`T_r^{-1}`$), Model-to-Remote ($`T_r`$), Remote-to-Local ($`T_l T_r^{-1}`$), and Local-to-Remote ($`T_r T_l^{-1}`$).

![Figure 1](../../figures/out/fig-overview.png)

*Figure 1. The Holocube display in the local scene, showing the remote lung airway model (`fig-overview`).*

![Figure 1b](../../figures/out/fig-spaces.svg)

*Figure 1b. The three spaces and the six conversions. The display and the viewport are the same unit cube placed by Tl in the local scene and by Tr in the remote scene; remote objects outside the viewport are clipped (generated by figures/diagrams/spaces.mjs).*

From an external viewpoint, a user can observe up to three faces of the cube simultaneously. Each visible face acts as a planar display surface onto which a remotely rendered view is projected. To render the image for each face, an off-axis projection matrix is computed from the face's corners and the viewer's eye position. By continuously tracking the viewer relative to the cube, the system determines which faces are visible and updates the corresponding cameras.

Rendering each face with its off-axis frustum produces the perceptual effect of viewing the remote scene through a window [CITE: fish tank VR]. The near and far clipping planes of each projection coincide with the front and back planes of the cube along the corresponding axis, which constrains the rendered content to the depth extent of the viewport. Laterally, the frustum includes regions beyond the cube because of the pyramidal shape of perspective projection; the filtering step (§4.1) removes them, so that only content inside the volume is ultimately visible. The combination of the views across the visible faces gives the impression of looking into a volume rather than at a flat surface.

### 3.1 Scale normalization (optional)

The viewport need not be a cube: scaling $`T_r`$ non-uniformly selects a box-shaped region of the remote scene. To show it without distortion, the display takes the viewport's proportions while keeping a size suited to the viewer whatever the size of the viewport:

```math
T_l = T(p_d)\,R(q_d)\,S(s_d)\,S(\hat s_r), \qquad \hat s_r = \frac{s_r}{\max(s_{r,x}, s_{r,y}, s_{r,z})},
```

where $`(p_d, q_d, s_d)`$ are the display's position, orientation and scale and $`s_r`$ the viewport scale. The largest side of the display is then $`s_d`$; zooming into the remote scene (shrinking $`s_r`$) magnifies the content without changing the size of the display. Without normalization, $`T_l = T(p_d)R(q_d)S(s_d)`$.

### 3.2 Finding Visible Faces

From an external viewpoint, at most three faces of a convex cube are visible simultaneously. Visibility is determined in model space. The eye position $`e_l`$ is transformed with the Local-to-Model transform, $`e_m = T_l^{-1} e_l`$, which gives its coordinates relative to the canonical cube. For each axis $`a \in \{x,y,z\}`$, we call the face at $`+\tfrac12`$ the front face and the face at $`-\tfrac12`$ the back face, and define

```math
\sigma_a = \begin{cases} +1 & \text{if } e_{m,a} > \tfrac12 \quad\text{(front face visible)}\\ -1 & \text{if } e_{m,a} < -\tfrac12 \quad\text{(back face visible)}\\ \;\;\,0 & \text{otherwise (neither face visible).}\end{cases} \qquad\text{(1)}
```

This axis-aligned test exploits the canonical definition of the cube and avoids per-face normal tests in world space. When $`\sigma_a = 0`$, no image is requested for that axis and its face is hidden.

### 3.3 Computing the Off-Axis Projection Matrix

Off-axis projection matrices are commonly used in CAVE and other head-tracked display systems. They are computed from the spatial relationship between a tracked eye position and the corners of a planar display surface, producing an asymmetric frustum aligned with that surface [CITE: Kooima 2008].

For Holocube, the off-axis projection is computed in remote space rather than local space: it is the remote renderer that will use it. The eye is transformed with the Local-to-Remote transform, $`e_r = T_r T_l^{-1} e_l`$, and the corners of each visible face with Model-to-Remote, $`c_i = T_r\,c_i^m`$. Let $`c_0`$ be a corner of the face, $`c_1`$ and $`c_2`$ its neighbours along the face's right and up directions. The face defines an orthonormal basis and the eye-to-corner vectors

```math
\hat r = \frac{c_1 - c_0}{\lVert c_1 - c_0\rVert},\quad \hat u = \frac{c_2 - c_0}{\lVert c_2 - c_0\rVert},\quad \hat n = \hat r \times \hat u, \qquad v_i = c_i - e_r. \qquad\text{(2)}
```

The near plane is the face itself and the far plane the opposite face, at the box depth $`d_a`$ along the face normal (the viewport's extent on that axis, in remote units):

```math
n = -\,v_0\cdot\hat n, \quad f = n + d_a, \quad l = \hat r\cdot v_0,\quad r = \hat r\cdot v_1,\quad b = \hat u\cdot v_0,\quad t = \hat u\cdot v_2. \qquad\text{(3)}
```

The face camera is the pair (view $`V_f`$, projection $`P_f`$):

```math
P_f = \begin{pmatrix} \frac{2n}{r-l} & 0 & \frac{r+l}{r-l} & 0\\ 0 & \frac{2n}{t-b} & \frac{t+b}{t-b} & 0\\ 0 & 0 & -\frac{f+n}{f-n} & -\frac{2fn}{f-n}\\ 0&0&-1&0\end{pmatrix}, \qquad V_f = \begin{pmatrix} \hat r^\top & 0\\ \hat u^\top & 0\\ \hat n^\top & 0\\ 0 & 1\end{pmatrix} T(-e_r). \qquad\text{(4)}
```

![Figure 2](../../figures/out/fig-frusta.png)

*Figure 2. Face cameras of one eye (black dot), third-person view: rays from the eye to the three visible faces (faint) and each frustum from its face to the plane of the opposite face (solid). The frusta overreach the box laterally (`fig-frusta`).*

Because the near plane lies on the face, the frustum extents are measured directly on the face (Kooima's scaling by $`n/d`$ reduces to 1). The frusta of adjacent visible faces meet along the shared edge of the cube and do not overlap. The remote renderer uses both matrices: the projection to rasterize, and the view because shading (lighting, reflections) depends on the camera position in the remote scene.

## 4 Display, Filtering, and Occlusion

For each face camera, the remote renderer produces a face frame: a colour image and a depth buffer. Each frame is applied as a texture to a quad covering its face of the display. Together, the textured faces cover the visible surface of the cube and give a geometrically coherent view of the viewport's content from the tracked eye.

### 4.1 Filtering

Because perspective frusta are pyramidal, the off-axis frusta extend beyond the lateral bounds of the viewport. Although the near and far planes coincide with the front and back faces of the cube, the remote frames contain geometry outside the viewport, and the rendered volume would change shape as the viewer moves around the display.

To restrict visible content to the cube, a filtering step is performed in the fragment shader, using the depth buffer returned with the colour frame. For a texel with texture coordinates $`(u,v)`$ and window depth $`z`$, its position is reconstructed in remote space with the inverse face camera, then brought to model space with Remote-to-Model:

```math
x = P_f^{-1}\begin{pmatrix}2u-1\\2v-1\\2z-1\\1\end{pmatrix},\qquad p_m = T_r^{-1}\,V_f^{-1}\,\frac{x}{x_w}, \qquad \text{keep iff } \lVert p_m\rVert_\infty < \tfrac12. \qquad\text{(5)}
```

Fragments whose reconstructed position lies outside the open cube $`]-\tfrac12,\tfrac12[^3`$ are discarded. Because the near and far planes coincide with the front and back faces, window depths 0 and 1 map to $`\pm\tfrac12`$ on the face's axis: background texels (depth 1) fall on the boundary and are rejected. The same test that removes geometry outside the viewport also removes the background, so the remote content stands in the local scene without a backdrop.

When no depth buffer is available, geometric filtering is not possible. A fallback is to discard fragments matching the remote background colour; it does not clip geometry to the volume but still lets the remote view blend into the local scene. [CHECK: fallback not implemented in the current code.]

### 4.2 Occlusion and Depth Embedding

After filtering, the remote content is drawn on the faces of the box. By default, the fragment depth is that of the face itself: the content appears inside the cube but its depth lies on the surface, and local objects that should be in front of the remote content are hidden by the faces.

The reconstructed position is therefore used to correct the fragment depth. The model-space position from Eq. (5) is brought to local space with Model-to-Local and projected with the camera used to render the local scene, $`C_l = P_l V_l`$ (in stereo, the camera of the eye being rendered):

```math
p_l = T_l\,p_m, \qquad z_l = \frac12\,\frac{(C_l\,p_l)_z}{(C_l\,p_l)_w} + \frac12, \qquad\text{(6)}
```

and $`z_l`$ is written as the fragment depth. Each remote fragment then occludes and is occluded according to its reconstructed three-dimensional position rather than the surface of the box: local objects are hidden only where they lie behind remote content.

Filtering and depth correction are essential for interaction. Filtering makes the displayed content a bounded volume that is consistent from every viewpoint; depth correction lets controllers, hands or markers enter the Holocube volume without inconsistent occlusions.

| ![](../../figures/out/fig-stage-raw.png) | ![](../../figures/out/fig-stage-filtered.png) | ![](../../figures/out/fig-stage-embedded.png) |
|---|---|---|
| *3a. Raw face frames: the remote background covers the faces and hides the local sphere.* | *3b. Filtered (Eq. 5): content confined to the box, but drawn at the depth of the faces, in front of the sphere.* | *3c. Filtered and depth-embedded (Eq. 6): remote and local surfaces occlude each other correctly.* |

*Figure 3. Display stages with a local sphere crossing the volume (`fig-stage-*`).*

![Figure 4](../../figures/out/fig-positions.png)

*Figure 4. Reconstructed model-space positions $`p_m`$ of Eq. (5), shown as colour $`p_m + \tfrac12`$ (x red, y green, z blue) (`fig-positions`).*

### 4.3 Reprojecting with the Camera of the Frame

Equations (5) and (6) use the camera $`(V_f, P_f)`$ with which the frame was **rendered**, not the one computed for the current eye position, together with the **current** $`T_r`$ and $`T_l`$. When frames arrive late, the decision to keep or discard each texel and the depth written for it are therefore those of the texel's true position in the remote scene, placed with the current display and viewport. In our implementation each face frame stores its camera, and the protocol returns the camera with the image (§6). Using the current camera instead, as an earlier version of our implementation did, is only correct for up-to-date frames: with latency it discards the wrong texels and writes wrong depths.

The colour, however, is still drawn where the face quad is: a texel appears where the ray from the *old* eye through its remote point crossed the face. Seen from a new viewpoint, a late frame therefore behaves like an image painted on the faces of the box, with a parallax error that grows with the distance between the old and the current eye (Figure 6: with frames rendered for a viewpoint 35° away, branches are stretched across the faces). Head motion thus keeps the box, the local scene and occlusions stable at the local frame rate, and a late frame degrades to a view of the content in a slightly wrong perspective rather than to misplaced or wrongly clipped content. Removing the lateral error requires warping the frame with its depth, for example by splatting the reconstructed points or by a mesh built from the depth buffer [CITE: DIBR, image warping, timewarp] (§10). [CHECK: quantify the parallax error against latency and head speed, and its perceptual effect.]

| ![](../../figures/out/fig-latency-reference.png) | ![](../../figures/out/fig-latency-stale.png) |
|---|---|
| *Figure 6a. Frames rendered for the current viewpoint.* | *Figure 6b. Same viewpoint, frames rendered for a viewpoint 35° away (`fig-latency-stale`).* |

## 5 Interactions: Picking, Pointers, and Annotations

Beyond occlusion correction, the reconstructed positions enable picking, ray-based pointing and spatial annotation within the Holocube volume.

### 5.1 Picking

As part of depth embedding, texel positions are reconstructed in local space (Eq. 6). Rendering the faces once more with the same reconstruction, these positions are written to an auxiliary render target, the **picking buffer**: a world-position buffer, in the sense of a deferred-shading G-buffer [CITE: deferred shading]. A ray $`(o, \hat d)`$, from a tracked controller or the mouse, is defined in local space. For each texel, the distance of $`p_l`$ to the ray is evaluated; texels within a user-defined radius $`\varepsilon`$ in front of the origin are candidates, the others are discarded:

```math
\text{candidate} \iff \big\lVert (p_l - o) - ((p_l - o)\cdot\hat d)\,\hat d\big\rVert < \varepsilon \;\wedge\; (p_l - o)\cdot\hat d > 0, \qquad \text{hit} = \arg\min_{\text{candidates}} \lVert p_l - o\rVert. \qquad\text{(7)}
```

This restricts selection to fragments inside a narrow beam along the ray, like the cone of a flashlight (spot light) in rendering. In the current implementation, the picking buffer is read back and the candidate closest to the ray origin is found on the CPU.

![Figure 5](../../figures/out/fig-picking.png)

*Figure 5. Picking with a 1.5 mm beam radius: ray (red line) ending at the hit point on the airway; red box: an annotation (`fig-picking`).*

**Limitations.** Reconstruction and ray evaluation can be performed at a reduced resolution. This introduces resolution-dependent trade-offs: if the buffer resolution is low and the radius small, the ray may pass between texels without a hit; if the radius is too large, grazing hits occur near surfaces. Buffer resolution and radius must be chosen together. In a JavaScript WebXR implementation on a Meta Quest 3, a ray diameter of 3 mm with a $`1024\times1024`$ picking buffer produced no noticeable degradation in performance or picking precision [CHECK: earlier implementation; re-measure with the current code]. These values are implementation-specific. Picking also operates only on what is visible: occluded geometry is absent from the depth buffer and cannot be picked (for a sphere, only the visible hemisphere).

### 5.2 Pointer

A pointer is a line segment along the picking ray, from the origin to the intersection point when one is found, or to a maximum distance otherwise.

### 5.3 Annotations and Markers

In immersive analytics and collaborative scenarios, users annotate locations or place markers within the volume. To stay anchored to the remote data when $`T_l`$ or $`T_r`$ change, annotation positions are stored in **remote** coordinates $`a_r`$. Each frame they are converted to model space, $`a_m = T_r^{-1}a_r`$, filtered like fragments (hidden when $`\lVert a_m\rVert_\infty \ge \tfrac12`$, i.e. outside the viewport), and displayed at $`a_l = T_l\,a_m`$. Annotations therefore follow the content when the display is moved or scaled and when the viewport is panned or zoomed, and disappear when the viewport no longer contains them. Since $`a_r`$ is independent of each user's display, it can be shared between collaborators.

| ![](../../figures/out/fig-annotations-a.png) | ![](../../figures/out/fig-annotations-b.png) |
|---|---|
| *Figure 7a. Four annotations (red boxes) stored in remote space.* | *Figure 7b. Viewport zoomed ×2 ($`T_r`$ scale 0.5): the annotations follow the content; the one now outside the viewport is hidden.* |

## 6 Remote Rendering Protocol

The interface between the local system and the remote renderer is a request per visible face and a frame in return. [CHECK: the draft says "a 4x4 projection matrix"; the renderer needs view and projection, see §3.3.]

- **Face request**: eye (left/right), face (axis and side), frame identifier, request time, and the two matrices $`V_f`$ and $`P_f`$ in remote space.
- **Face frame**: the same identifiers, the colour image, the depth buffer, and the camera $`(V_f, P_f)`$ actually used to render them, plus timing information.

No scene synchronization, geometry transfer or high-level semantic exchange is required; the remote renderer does not know $`T_l`$ or $`T_r`$. Any renderer that accepts a camera and exposes colour and depth can serve frames: ParaView can be driven by scripts that set camera matrices and extract image and depth buffers [CITE: ParaView Python], Unity applications can provide equivalent hooks, and applications without such access can be bridged by intercepting GPU calls [CITE: GLIntercept].

### 6.1 Implementation

Our implementation is entirely browser-based. The local application uses three.js with WebGL 2 and WebXR [CITE: three.js, WebXR]; the remote renderer is a web page rendering the same scene graph with three.js. A small signaling server sets up one WebRTC data channel per client [CITE: WebRTC]; one renderer can serve several clients (for instance a desktop and a headset), each with its own face streams. The renderer keeps only the latest request per face, renders each face at most at a configurable rate, and overlaps rendering, GPU read-back and encoding of successive frames (two frames in flight by default). Encoding and decoding run in workers, so the local render loop is not affected by frame decoding.

### 6.2 Depth Encoding

The depth buffer is quantized on the GPU before read-back. Rather than the non-linear window depth, we transmit the depth **linearly inside the box**: with $`\delta`$ the distance of the texel along the face normal, and $`n`$, $`f`$ the near and far planes of its face camera (recovered from $`P_f`$, so no extra field is needed),

```math
t = \frac{\delta - n}{f - n}, \qquad q = \operatorname{round}\big(t\,(2^b - 2)\big), \qquad\text{(8)}
```

with $`q = 2^b - 1`$ reserved for the background. With $`b = 12`$ bits the step is $`d_a/4094`$, 0.24 mm for a 1 m box, uniform over the volume; with 8 bits, 3.9 mm. Values are delta-coded along rows, split into high and low bytes and deflated. On the client, $`q`$ is converted back to window depth so that the same shaders serve locally and remotely rendered frames.

### 6.3 Colour Encoding

Colour is encoded either as one image per frame (JPEG, WebP, PNG) or as one video stream per face (H.264, VP9 or AV1 through WebCodecs [CITE: WebCodecs]). Video streams require ordered delivery and key frames: a key frame is sent when a stream starts, periodically, when the face changes side ($`\sigma_a`$ changes, so the image changes entirely), and when the client requests one. A client that cannot keep up drops delta frames, requests a key frame and resumes from it, which keeps its latency bounded.

## 7 Results

All measurements below were taken on one development machine, with the renderer page and a desktop client in the same browser (no real network, no headset), on a scene containing a lung airway mesh, while the camera orbited the display (two to three visible faces). [CHECK: describe the machine: CPU, GPU, browser version.] Depth was linear 12-bit, delta-coded and deflated; requests were capped at 30 frames per second per face; two frames in flight. Each configuration was run twice for 5 s after 2.5 s of settling, in opposite orders; values are means of the two passes. Data and scripts: `docs/benchmarks/`.

![Figure 8](../benchmarks/2026-12-02-codec-resolution.svg)

*Figure 8. Face frames received per second and round trip versus face resolution, one line per colour codec.*

| Codec | 256² | 512² | 1024² | 2048² |
|---|---|---|---|---|
| JPEG (q 0.8) | 51 fps · 33 ms · 14 kB | 50 fps · 41 ms · 36 kB | 44 fps · 84 ms · 98 kB | 14 fps · 222 ms · 244 kB |
| WebP (q 0.8) | 48 fps · 36 ms · 12 kB | 54 fps · 48 ms · 32 kB | 26 fps · 115 ms · 76 kB | 8 fps · 321 ms · 184 kB |
| PNG | 48 fps · 39 ms · 22 kB | 51 fps · 42 ms · 58 kB | 47 fps · 77 ms · 158 kB | 15 fps · 223 ms · 411 kB |
| H.264 (4 Mbit/s) | 52 fps · 48 ms · 12 kB | 50 fps · 53 ms · 33 kB | 53 fps · 71 ms · 70 kB | 19 fps · 194 ms · 154 kB |
| VP9 (4 Mbit/s) | 49 fps · 48 ms · 18 kB | 51 fps · 49 ms · 33 kB | 51 fps · 77 ms · 69 kB | 19 fps · 194 ms · 153 kB |
| AV1 (4 Mbit/s) | 49 fps · 44 ms · 13 kB | 49 fps · 42 ms · 32 kB | 53 fps · 64 ms · 69 kB | 18 fps · 208 ms · 152 kB |

*Face frames received per second (all faces) · round trip from request to decoded frame · colour + depth bytes per face frame.*

Up to $`512^2`$ every codec reaches the request cap with a round trip of 33–53 ms; resolution, more than codec, sets the latency. At $`1024^2`$ video codecs and PNG stay at the cap with 64–77 ms round trips, JPEG drops slightly and WebP halves (its encoding takes about 60 ms per face). At $`2048^2`$ all configurations fall to 8–19 frames per second and 190–320 ms, dominated by the per-frame cost of depth (about 80–100 ms of encoding and 30–45 ms of decoding per face). Video colour is two to three times smaller than JPEG at the same resolution; above $`256^2`$, depth is the largest part of every frame. Run-to-run differences were about ±5 frames per second and ±15 ms.

Reconstruction accuracy: with $`1024^2`$ faces, linear 12-bit depth and JPEG colour, the composited remote view differed from an in-process reference by 0.13/255 on average per pixel, with 0.08 % of pixels differing by more than 32/255, at silhouettes. [CHECK: single measurement; repeat per codec.]

Code size: the display shader (filtering and depth embedding) is about 50 lines of GLSL including the shared reconstruction functions, and the picking shader about 50 lines. [CHECK: the draft said ~40 and ~60.]

[TODO: headset measurements (Quest 3), real network, user study on latency tolerance.]

## 8 Limitations

In the current implementation, the Holocube is viewed exclusively from the outside: at most three faces are visible simultaneously, whereas from inside up to six would be. An internal configuration could be built by attaching a textured quad to the viewpoint, using a conventional projection and filtering fragments against the unit cube in model space, but we found no satisfactory solution for seamless transitions between external and internal viewpoints.

Image resolution is constrained by the size of the faces in local space. Remote texels are mapped onto the faces, so their apparent size scales with the display: excessive upscaling of the cube or observation from very short distances results in visible pixelation.

When a remote depth buffer is unavailable, such as in some volume rendering or ray-tracing pipelines that do not expose per-fragment depth, filtering and occlusion correction cannot be performed. The remote view can still be spatially embedded, but it is not confined to the cubic volume, occlusion with local geometry is not achievable, and interaction capabilities are reduced.

Picking, depth embedding and annotations only see the surfaces visible in the current frames (§5.1). Depth is a large part of the bandwidth and of the per-frame cost at high resolutions (§7).

## 9 Advantages and Use Cases

The Holocube is lightweight in computation, memory and code: two $`4\times4`$ matrices and a unit cube define it; display with filtering and occlusion correction is one short fragment shader, with a simple texture shader as fallback when depth is unavailable [CHECK: fallback not implemented]; picking is a second short shader. The interface with the remote renderer is limited to two matrices per face in one direction, and colour and depth images in the other.

Because the Holocube is a bounded object within the local environment, it does not replace the immersive scene: it coexists with local tools, interfaces and interaction techniques, and can be inserted into existing immersive analytics or collaborative frameworks with limited modification.

**Use cases.**
- *High-performance rendering on standalone devices*: visualization of scientific simulations rendered on a workstation or cluster, displayed in a standalone HMD; high-quality or ray-traced rendering.
- *Non-immersive applications*: integration of applications that were not designed for immersion, through camera-and-buffer hooks (§6).
- *Collaboration*: the Holocube is a shared reference within a common environment. All users see the same bounded region from their own viewpoints, each receiving their own face frames, with synchronized avatars and annotations (annotations are stored in remote space, §5.3).

## 10 Future Work

- **Other display geometries**: a spherical display would need a single texture on a quad of adaptive size and would allow viewing from inside (slides, *perspectives*).
- **Adaptive resolution**: choosing each face's resolution from its projected size on the viewer's display, to reduce bandwidth or raise resolution where it matters.
- **Persistent reconstruction**: the depth-embedded display is a limited form of real-time 3D reconstruction. Accumulating it into a persistent point cloud could remove the dependency on the stream's frame rate, allow snapshots, and possibly support SLAM-like refinement (slides, *perspectives*).
- **Depth compression**: depth in video streams; single centre-eye rendering reprojected for both eyes.
- **Evaluation**: user studies of latency tolerance and of interaction in the Holocube; measurements on headsets and real networks.

## References

[TODO: collect from the `[CITE: …]` markers.]
