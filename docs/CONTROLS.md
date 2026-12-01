# Controls

| Action | GUI | VR (controller 0) | Desktop |
|---|---|---|---|
| Move / scale / rotate the display (Tl) | *Display (Tl, local)* folder | thumbstick ← → : display size | — |
| Move / scale / rotate the viewport (Tr) | *Viewport (Tr, remote)* folder | thumbstick ↑ ↓ : viewport scale (zoom); squeeze + thumbstick: pan | — |
| Picking ray | *picking radius* | controller ray | camera → mouse cursor |
| Add annotation at the picked point | — | trigger (on release) | Shift + click |
| Move the local camera | — | head tracking | OrbitControls (left drag orbit, wheel zoom, right drag pan) |
| Freeze the face frames (simulate a stalled stream) | *request frames* off | — | — |
| Remote colour gain | *colour gain* | — | — |
| Remote content | *remote content* (lungs / knots) | — | — |

Notes
- *request frames* only affects desktop mode; in XR frames are always requested.
- XR thumbstick changes are not reflected in the GUI sliders.
