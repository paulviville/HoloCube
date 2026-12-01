# Figures

Each figure is a preset `figures/<id>.json` rendered by the app itself (`src/figures/figureMode.js`); outputs go to `figures/out/<id>.png`. Never edit the images by hand: change the preset and recapture.

**Capture.** Serve with saving enabled, open the preset, press **P** (or call `holoCubeApp.figure.capture()` in the console):

```
node tools/serve.mjs HoloCube 8080 --save
```
http://localhost:8080/?figure=fig-overview

Without `--save` the PNG is downloaded instead. Captures render on demand (`holoCubeApp.step()`), so they do not depend on the page being visible. Frames come from the local frame source (no network); the images are deterministic for a given preset, browser and GPU.

| id | Paper | Shows |
|---|---|---|
| `fig-overview` | §3, Fig. 1 | The display in the local scene |
| `fig-frusta` | §3.2–3.3, Eq. (1)–(4), Fig. 2 | Face cameras of one eye (third-person): eye rays and face-to-opposite-face sections |
| `fig-stage-raw` / `-filtered` / `-embedded` | §4.1–4.2, Eq. (5)–(6), Fig. 3 | Display stages with a local sphere crossing the volume |
| `fig-positions` | §4.1, Eq. (5), Fig. 4 | Reconstructed model-space positions as colour |
| `fig-picking` | §5.1, Eq. (7), Fig. 5 | Fixed ray (1.5 mm radius), hit point, annotation |
| `fig-latency-reference` / `-stale` | §4.3, Fig. 6 | Same viewpoint; frames rendered for it vs for a viewpoint 35° away |
| `fig-annotations-a` / `-b` | §5.3, Fig. 7 | Annotations in remote space before / after zooming the viewport |
| (benchmark) | §7, Fig. 8 | `docs/benchmarks/2026-12-02-codec-resolution.svg` (`docs/benchmarks/plot.mjs`) |

Preset fields are documented at the top of `src/figures/figureMode.js`. Pipeline stages: `src/render/stages.js` (also on the GUI and keys 1–4).
