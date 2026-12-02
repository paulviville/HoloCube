# Holocube slides

reveal.js deck explaining the Holocube pipeline, with live three.js canvases running the real implementation (`../src/`). Static files only: no build step, no server code.

## Launch

- **VS Code Live Server**: open the `HoloCube` folder (or the workspace folder above it), right-click `slides/index.html` › *Open with Live Server*.
- **GitHub Pages**: enable Pages for the repository (Settings › Pages › deploy from a branch, folder `/ (root)`), then open `https://<user>.github.io/HoloCube/slides/`.
- Any static server works, e.g. `node ../tools/serve.mjs . 8080` from `HoloCube/`, then http://localhost:8080/slides/.

Opening `index.html` directly from the file system does not work (ES modules need http). reveal.js is loaded from jsDelivr (pinned 5.1.0): the deck needs an internet connection, or vendor reveal.js next to `three/` for offline talks.

Keys: arrows / space to navigate, **S** speaker notes, **O** overview, **F** fullscreen.

## Live canvases

`reveal-three.js` (unchanged) shares one WebGL renderer between all canvases and only renders the current slide. Scenes are ES modules in `scenes/`:

| Module | Slides | Shows | Driven by |
|---|---|---|---|
| `holocube-live.js` | 1, 4, 11, 14, 21 | Local scene + display + remote content, full pipeline | fragments: `show`, `stage`, `zoomTo`; sphere slider |
| `local-view.js` + `remote-view.js` | 5, 15, 16 | Same Holocube seen from the local scene and from the remote scene (viewport box, users' face cameras, annotations) | fragments `display`, `zoomTo`; demo: drag, Shift+click, sliders, stage menu |
| `visible-faces.js` | 7, 9 | Eye orbiting a cube, visible faces, face cameras | eye-height slider |
| `offaxis.js` | 8 | One face as a window: side view and the camera's image | — |
| `picking.js` | 13 | Beam sweeping the content, candidate pixels and hit | radius slider |
| `latency.js` | 19 | Frames rendered for where the eye was N ms ago | delay slider, frame-camera checkbox |

`scenes/common.js` holds the shared parts: the remote scene (loaded once), groups of canvases sharing one Holocube, `HoloView` (local) and `RemoteView` (remote). Everything is rendered in the browser; the "remote" side uses the in-process frame source, not the WebRTC renderer.

## Editing

- Text, order and speaker notes: `index.html` (one `<section>` per slide, notes in `<aside class="notes">`).
- Look: `theme.css` (on top of reveal's `white`; local = blue, remote = orange, model = grey).
- Placeholders to fill: authors, affiliation, event, logo (slide 1), contact and acknowledgements (slide 21), RemoteRenderer screenshot or clip (slide 17).
- Scene parameters: `data-three-options` (JSON) on each canvas; scene events from fragments with `data-three-on-show` / `data-three-on-hide`.
