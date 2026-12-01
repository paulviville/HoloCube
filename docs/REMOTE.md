# Remote rendering

HoloCube can get its face frames from a **RemoteRenderer** (`../RemoteRenderer/`) instead of rendering them in-process.

```
HoloCube (client)                                RemoteRenderer (browser page)
  faceCameras(eye) ──face request──────────────▶  render remote scene with (view, projection)
  {eye, axis, sign, frameId, view, projection}    quantize depth, read back, encode (workers)
                   ◀────────────face frame──────  {same header, timings, w×h, colour, depth}
  decode (workers) → FaceFrame ← image, depth, camera used
```

- Transport: one WebRTC **DataChannel** (`"frames"`, ordered, reliable), binary messages split into 64 KiB chunks.
- Signaling: `RemoteRenderer/server.mjs` (Server-Sent Events + POST, no dependencies). Only used to exchange the SDP offer/answer.
- One renderer per room serves any number of clients (e.g. a desktop page and a headset), one DataChannel each. Clients reconnect automatically when the renderer page is reloaded; a second renderer page replaces the first.
- Unit of request: **one face** (eye, axis, sign). The client sends a request per visible face per rendered frame; the renderer keeps only the latest request per face.
- Each frame carries the camera it was rendered with; the client reprojects with that camera, so late frames stay spatially correct.

## Protocol

Defined in `src/remote/protocol.js` (single source of truth, imported by both sides). Little-endian.

| Message | Content |
|---|---|
| Face request (272 B) | type=1, eye, axis, sign, frameId, requestTime (client clock), view[16], projection[16] (f64, column-major, remote space) |
| Face frame (296 B header + data) | type=2, eye, axis, sign, frameId, requestTime (echo), renderMs, encodeMs, width, height, colorFormat, depthFormat, depthFlags, sizes, view[16], projection[16], colour bytes, depth bytes |

- Colour: JPEG / WebP / PNG of the sRGB render target. Rows are bottom-to-top (GL order); neither side flips them.
- Depth: each texel is quantized to an integer q on the GPU; the largest value 2^bits − 1 means background.

| Depth format | q | Step (box depth d along the face normal) |
|---|---|---|
| `window16` | round(window depth × 65535) | non-uniform (finer near the viewer) |
| `linear16` | round(t × 65534), t = (distance − near) / (far − near) | d / 65534 |
| `linear12` (default) | round(t × 4094) | d / 4094 (0.24 mm for a 1 m box) |
| `linear8` | round(t × 254) | d / 254 (3.9 mm for a 1 m box) |

  near / far are the face camera's planes (facing face / opposite face) and are recovered from the projection matrix, so "linear" costs no extra header field. Flags: *delta* (12/16 bits: per-row difference to the left neighbour, then all high bytes followed by all low bytes) and *deflate*. The client converts q back to window depth, so the display shaders are the same for local and remote frames.

## Running

```
node RemoteRenderer/server.mjs            # http://localhost:8090
```

1. Open the renderer page: http://localhost:8090/RemoteRenderer/ (keep it open; settings in its GUI).
2. Open HoloCube, either from the same server (http://localhost:8090/HoloCube/) or from another one, and set *Frame source › source* to `remote`. URL shortcut: `?source=remote&signal=http://localhost:8090&room=default`.

The renderer can run on another machine on the LAN: open HoloCube with `signal=http://<renderer-host>:8090`. Only host ICE candidates are used (no STUN/TURN), so both peers must reach each other directly. WebXR needs a secure context (https or localhost) on the headset.

## Renderer page

- **Scene view** (default): orbit view of the remote scene (left drag orbit, wheel zoom, right drag pan). Orange / blue wireframes are the clients' last face frusta (left / right eye); each spans the facing face to the opposite face, so together they outline the HoloCube viewport (Tr). *View › last face* shows the last rendered face instead.
- **Content**: visibility checkbox per object; *load model* adds a .glb / .gltf (embedded buffers) / .obj, centred at the origin and scaled to 0.8 (the default viewport is the unit cube at the origin), and shows it alone.
- **Gizmo**: *edit (gizmo)* picks the object; W / E / R switch move / rotate / scale. Changes appear in the clients' next frames. Gizmo, grid and frusta are in an overlay scene and never appear in face frames.

## Settings and stats

| Where | Setting | Effect |
|---|---|---|
| Renderer | face resolution | 256–2048 px per face |
| Renderer | colour codec, quality | JPEG / WebP / PNG |
| Renderer | depth format, delta coding, deflate | see the depth table |
| Renderer | max fps per face | minimum interval between two renders of the same face |
| Renderer | frames in flight | frames processed concurrently (render / read-back / encode overlap) |
| Renderer | GPU read-back | `sync` (blocking `readPixels`) or `async` (pixel-pack buffers + fence) |
| Client | source, signaling URL, room, (re)connect | — |

Stats (1 s window). Renderer: requests, frames/s, render ms (GPU submission, + read-back when sync), read ms (async read-back wait), encode ms, kB/frame, Mbit/s, frames in flight, pending faces, send buffer. Client: frames/s, Mbit/s, round trip (request sent → frame decoded), frame age (now − request time of the displayed frames), render / encode / decode ms.

## Measurements (development machine, both pages in one browser, renderer tab in the background; indicative, not a benchmark)

One face of the lungs scene (z face, eye at (1.5, 1.5, 2), default box; ~10 % of texels covered):

| 1024² face | Colour | Depth |
|---|---|---|
| JPEG 0.85 / window16 (before) | 70 kB, encode ~5 ms | 2048 kB raw, 196 kB deflated (+11 ms) |
| JPEG 0.6 / WebP 0.6 / WebP 0.85 / PNG | 44 / 24 / 37 / 125 kB; WebP encode ~40 ms | — |
| linear12 + delta + deflate | — | 79 kB |
| linear8 + deflate | — | 31 kB |

Pipeline (renderer alone, 30 frames, 1024²): 1 frame in flight ≈ 20 (sync) / 30 (async) frames/s; 3 in flight ≈ 75 frames/s (both).

End to end, desktop client (2 visible faces), JPEG 0.8, linear12 + delta + deflate:

| Configuration | Frames/s | Round trip | kB/frame | Mbit/s |
|---|---|---|---|---|
| Before (sequential, window16, decoding on the main thread) | ≈ 41 | ≈ 60 ms | ≈ 234 | ≈ 80 |
| 1 in flight, sync | ≈ 33 | ≈ 63 ms | ≈ 95 | — |
| **2 in flight, sync (default)** | **≈ 51** | **≈ 73 ms** | ≈ 95 | ≈ 36 |
| 2 in flight, async | ≈ 42 | ≈ 90 ms | ≈ 95 | — |
| 3 in flight, sync / async | ≈ 48 | ≈ 115–120 ms | ≈ 95 | ≈ 36 |

Client decoding (inflate + unpack + conversion to window depth) takes ≈ 8 ms per frame in a worker; on the main thread it competed with rendering and pushed the round trip above 100 ms. The remote composite differs from the local path by 0.13/255 on average (0.08 % of pixels by more than 32/255, at silhouette edges).

## Notes and limits

- `OffscreenCanvas.convertToBlob` stalls for ~1 s on the main thread of a background tab, and timers are throttled to 1 Hz there: encoding runs in workers, the scheduler is driven by incoming requests and completed frames, and the async read-back polls its fence with MessageChannel tasks (three's `readRenderTargetPixelsAsync` uses `setTimeout`).
- Chrome reports fence completion late, which is why `async` read-back is slower here despite not blocking.
- Throughput and latency trade off through *frames in flight*: more overlap, but requests wait longer.
- Not implemented: face resolution chosen by the client from the projected size, video codecs (WebCodecs) for colour, a single centre-eye render reprojected for both eyes, unordered / unreliable transport.
- The face camera is set by the client; the renderer applies it as is and does not know Tl or Tr.
