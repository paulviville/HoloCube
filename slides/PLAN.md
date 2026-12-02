# Holocube slides — plan

> **Built** (see README.md). Decisions: English; as few equations as possible (words and diagrams instead); collaboration slide kept; live demo = local scene and remote scene side by side, both rendered in the browser (no WebRTC on stage); placeholders for authors, affiliation, logo. Build steps 1–4 done, step 5 (PDF export, timing, fallbacks) skipped. The deck merges plan slides 11–13 into one fragment-driven slide (11) and adds the live demo (16): 21 slides.

A reveal.js deck explaining the Holocube pipeline, with live three.js canvases driven by `reveal-three.js` (one shared WebGL renderer, scenes as ES modules, events from fragments and inputs). Light, clean theme. Everything below is a proposal: reorder, cut or rename freely.

## Format

- **Length**: ~22 slides, ~20 min talk + live demo. [ASK: audience, slot length]
- **Language**: [ASK: French like the existing slides, or English like the paper?]
- **Aspect**: 16:9, 1280×720 reveal size.
- **Theme**: reveal `white` base, custom CSS: warm off-white background (`#fcfcfb`), dark ink text, one accent per space as in the figures — **local = blue `#2a78d6`**, **remote = orange `#eb6834`**, model = grey. Sans-serif (system / Inter), maths with the reveal Math plugin (KaTeX). No decorative backgrounds.
- **Canvases**: every live canvas has a still fallback (the figures in `figures/out/`) for PDF export and in case WebGL fails.

## Story

1. Why: remote rendering for VR is fragile (latency, frame rate).
2. Idea: don't stream the world, stream a window — a box in the local scene.
3. How: one cube, two transforms; face cameras; filtering; depth embedding.
4. What it enables: occlusion, picking, annotations, collaboration.
5. Does it work: protocol, measurements, honest limits (late-frame parallax).
6. What next.

## Slide by slide

Legend: 🎥 = live three.js canvas (scene module in parentheses), 🖼 = static figure, ▶ = fragment-driven change.

### Part 1 — Context
1. **Title** — Holocube: a holographic viewport for remote rendering in VR. 🎥 `holocube-live` slowly orbiting the display with the lungs (no UI).
2. **Immersive analytics** — scientific visualization in VR; heavy rendering, heavy data, limited headsets → offload rendering. (from slides "Immersive Analytics")
3. **Streaming to a headset is hard** — 90–120 Hz, low motion-to-photon latency, else cybersickness; distance, network, render time make it unstable. Simple timeline graphic of the latency chain [CHECK figures with sources].

### Part 2 — The idea
4. **A window, not the world** — the local scene is rendered on the headset at full rate; only the content of a box is remote. 🎥 `holocube-live`: ▶ local scene alone → ▶ box appears → ▶ remote content appears in it.
5. **Holocube = one cube, two placements** — 🎥 `spaces`: left the local scene with the display, right the remote scene with the viewport; ▶ move the display (Tl) → content follows; ▶ pan/zoom the viewport (Tr) → content changes. Labels: *display = Tl·cube*, *viewport = Tr·cube*.
6. **Six conversions** — 🖼 `fig-spaces.svg` (Figure 1b), maths for Local↔Model↔Remote. One fragment per pair of arrows.

### Part 3 — Rendering the faces
7. **Which faces are visible** — 🎥 `visible-faces`: an eye orbiting a cube; faces light up from σₐ (Eq. 1); slider moves the eye inside the slab of one axis → that face disappears. Eq. (1) beside it.
8. **Looking through a window** — 🎥 `offaxis`: split view, third-person (eye, one face, its frustum) | eye view (the face as a window). Eye moves on a path; the frustum skews. Eq. (2)–(4) in a collapsible block.
9. **Three faces, three cameras** — 🎥 `visible-faces` with the frusta of Figure 2 (eye rays + face-to-opposite-face sections); ▶ point out the overreach outside the box.
10. **The request** — what goes over the network: per face {eye, face, frameId, V, P} → {colour, depth, the camera used}. Small animated diagram (HTML/CSS, no canvas).

### Part 4 — Putting the image back in 3D
11. **Raw frames** — 🎥 `holocube-live` stage *raw* with the orange probe sphere: background visible, sphere hidden.
12. **Filtering** — ▶ stage *filtered*: unproject each texel with its depth, keep it if inside ]−½,½[³ (Eq. 5). Background and out-of-box content vanish. Optional ▶ stage *positions* (false colour) to show what the shader "sees".
13. **Depth embedding** — ▶ stage *embedded*: write the reconstructed local depth (Eq. 6); the sphere and the airway occlude each other. Slider to push the sphere through the volume.
14. **So many matrices** — the chain remote clip → remote → model → local → local clip, with the code names (`invFaceProjection`, `TrInverse`, `Tl`, local camera). Recap slide, static.

### Part 5 — Interacting
15. **Picking** — 🎥 `picking`: a beam sweeps the volume; hit point + inset of the picking buffer (false colour, texels within the radius). Slider for the radius (shows misses at small radius / grazing at large). Note: only visible surfaces can be picked.
16. **Annotations live in remote space** — 🎥 `holocube-live` with markers; ▶ zoom the viewport ×2 → markers follow; ▶ one marker leaves the viewport → hidden. (Figure 7, live.)
17. **Collaboration** — same viewport, several users, each with their own faces; annotations shared because they are in remote space. Diagram or two small canvases. [ASK: keep?]

### Part 6 — Remote, for real
18. **Protocol and renderer** — WebRTC DataChannel, one renderer for several clients, latest-request-per-face, depth linear 12-bit, colour JPEG or H.264/VP9/AV1. Screenshot of the RemoteRenderer page (scene view + frusta). [OPTION: live demo switch to the real remote renderer — see Risks.]
19. **Measurements** — 🖼 `docs/benchmarks/2026-12-02-codec-resolution.svg` (Figure 8): up to 512² all codecs ≈ 50 fps / 33–53 ms; 1024² video ≈ 53 fps / 64–77 ms; 2048² collapses (depth cost). Caveat line: one machine, desktop client.
20. **What latency looks like** — 🎥 `latency`: slider "frame delay" (0–500 ms) while the camera orbits; ▶ toggle "unproject with the frame's camera / with the current camera" → with the current camera clipping and depth break; with the frame's camera they hold but the image is painted on the faces (parallax). Honest version of §4.3.

### Part 7 — Wrap-up
21. **Limits and next steps** — no inside view; fixed texel size; no depth → no filtering; late-frame parallax → depth warping / point-cloud accumulation; sphere display; adaptive resolution; user studies. (from slides "perspectives")
22. **Thanks / questions** — 🎥 `holocube-live` orbiting, links (repo, paper draft).

## Scene modules (three.js canvases)

All scenes import the real HoloCube code (`../src/…`), so the slides show the actual pipeline, not a re-implementation.

| Module | Used on | Content | Events / inputs |
|---|---|---|---|
| `holocube-live.js` | 1, 4, 11–13, 16, 22 | Local scene + display + local frame source + lungs; optional probe sphere, markers | `stage(raw/filtered/embedded/positions)`, `show({box, content, probe})`, `probe({x})`, `viewport({scale, position})`, `annotations(list)`, `orbit(on/off)` |
| `spaces.js` | 5 | Two side-by-side views (local / remote) of the same Holocube; animated Tl and Tr | `moveDisplay`, `zoomViewport`, `reset` |
| `visible-faces.js` | 7, 9 | Cube, eye on a path, faces coloured by σ, optional frusta (Figure 2 code) | `eye({x,y,z})` slider, `frusta(on/off)` |
| `offaxis.js` | 8 | Split viewport: third-person + eye view of one face | `play/pause`, eye slider |
| `picking.js` | 15 | Holocube + beam + picking-buffer inset | `radius` slider, `sweep(on/off)` |
| `latency.js` | 20 | Holocube with a delayed frame queue | `delay` slider (ms), `useFrameCamera(on/off)` |

Shared helper `scenes/common.js`: loads the lung mesh **once** for all scenes (4.4 MB OBJ; or convert it once to a smaller GLB), creates the `LocalFrameSource` at 1024², and implements the custom `render(renderer, size)` path for the multi-pass pipeline (render targets for the faces, then the scene) — needed because reveal-three shares one renderer and a scissor rect between canvases.

## Technical setup

```
HoloCube/slides/
  index.html          reveal.js deck (slides + speaker notes)
  theme.css           light theme on top of reveal "white"
  reveal-three.js     the plugin (copied from your file, unchanged)
  scenes/             scene modules above + common.js
  img/                stills: links to ../figures/out/*.png, ../docs/benchmarks/*.svg
```

- reveal.js 5 from jsdelivr (pinned version) + Notes, Math (KaTeX) plugins; three.js = the vendored r169 in `HoloCube/three/`, passed to the plugin via `Reveal.initialize({ three: { THREE } })`.
- Served by the existing `tools/serve.mjs` (`/slides/`), so the scenes can import `../src/` and the OBJ. Speaker view with `S`; PDF export via `?print-pdf` (canvases render once, figures as fallback).
- Renderer notes for the shared-renderer plugin: scenes that render to render targets must restore `setRenderTarget(null)` and the viewport/scissor given by the plugin; heavy scenes use `data-three-dispose` to free GPU memory when leaving the slide; `maxPixelRatio: 2`.

## Build order (if the plan is accepted)

1. Deck skeleton: theme, all slides with text and static figures, speaker notes (usable on its own).
2. `common.js` + `holocube-live.js` (covers 7 slides), with fragment events.
3. `visible-faces.js`, `offaxis.js`, `spaces.js`.
4. `picking.js`, `latency.js`.
5. Pass on PDF export, timing, fallbacks.

## Risks / decisions

- **Live remote demo** (slide 18): impressive but needs the RemoteRenderer running and a network on stage; suggest a recorded clip + the local frame source in the deck. [ASK]
- **VR**: the deck runs on a laptop; no in-headset demo planned. [ASK: add a QR code / link to the WebXR page?]
- **Performance**: the full pipeline per canvas (3 face renders + the scene) is fine on a laptop GPU at 1024² faces; at most one heavy canvas per slide.
- **Content still open in the paper**: the citations and the [CHECK] items (latency figures, machine description) also affect slides 3 and 19.

## Questions for you

1. French or English?
2. Audience (graphics/VR researchers, immersive analytics, general) and talk length?
3. Keep slide 17 (collaboration) and the live remote demo?
4. Any slides from the existing deck you want kept as they are?
5. Logo / affiliation for the title slide?
