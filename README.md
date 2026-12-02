# HoloCube

A box embedded in a local (immersive) scene that acts as a head-tracked window into a remotely rendered scene. Each visible face shows an RGB-D frame rendered with an off-axis camera; the depth is used to clip the content to the box, composite it with correct occlusion, pick points and anchor annotations.

- three.js r169 (vendored in `three/`), WebGL2, WebXR, no build step.
- Run: `node ../tools/serve.mjs . 8080` and open http://localhost:8080 (any static server works).
- Controls: [docs/CONTROLS.md](docs/CONTROLS.md). Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Notation: [docs/paper/notation.md](docs/paper/notation.md).
- Remote rendering over WebRTC (optional): [docs/REMOTE.md](docs/REMOTE.md), renderer in `../RemoteRenderer/`.
- Slides (reveal.js + live three.js canvases): [slides/](slides/README.md) — Live Server or GitHub Pages.
