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
| Face request (280 B) | type=1, eye, axis, sign, frameId, requestTime (client clock), view[16], projection[16] (f64, column-major, remote space), displayType (0 cube, 1 sphere — HoloSphere; a 272-byte request is a cube) |
| Face frame (296 B header + data) | type=2, eye, axis, sign, frameId, requestTime (echo), renderMs, encodeMs, width, height, colorFormat, depthFormat, depthFlags, colorFlags, sizes, view[16], projection[16], colour bytes, depth bytes |
| Key-frame request (4 B) | type=3, eye, axis: the next frame of that video face stream must be a key frame |

- Colour, images: JPEG / WebP / PNG of the sRGB render target, one independent image per frame. Rows are bottom-to-top (GL order); neither side flips them.
- Colour, video (WebCodecs H.264 / VP9 / AV1): one encoder per face stream (client, eye, axis) on the renderer, one decoder per stream on the client; a frame carries one encoded chunk, `colorFlags` marks key frames.
  - Order: a stream's frames enter the encoder in request order (a slot is reserved when the frame is issued, whatever order the read-backs finish in) and are sent in that order.
  - Key frames: first frame, every *key-frame interval* frames, after a change of resolution / codec / bitrate, when the face changes side (sign: a different image, nothing to predict from), and on a client's key-frame request.
  - Client backlog: delta chunks cannot be skipped, so when more than 4 chunks of a face are being decoded the client drops incoming deltas, requests a key frame, and resumes at it. It also requests one when a chunk cannot be decoded (stream joined mid-way, decoder error). Latency stays bounded on a slow client.
  - Reconfiguration flushes the old encoder before closing it (`VideoEncoder.close()` alone drops queued frames without calling back, which stalled the renderer).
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
| Renderer | colour codec | JPEG / WebP / PNG images, or H.264 / VP9 / AV1 video (WebCodecs) |
| Renderer | image quality | images only |
| Renderer | video bitrate per face, key-frame interval | video only (default 4 Mbit/s, 60 frames) |
| Renderer | depth format, delta coding, deflate | see the depth table |
| Renderer | max fps per face | minimum interval between two renders of the same face |
| Renderer | frames in flight | frames processed concurrently (render / read-back / encode overlap) |
| Renderer | GPU read-back | `sync` (blocking `readPixels`) or `async` (pixel-pack buffers + fence) |
| Client | source, signaling URL, room, (re)connect | — |

Stats (1 s window). Renderer: requests, frames/s, render ms (GPU submission, + read-back when sync), read ms (async read-back wait), encode ms, kB/frame, Mbit/s, frames in flight, pending faces, send buffer. Client: frames/s, Mbit/s, round trip (request sent → frame decoded), frame age (now − request time of the displayed frames), render / encode / decode ms, video chunks dropped. Renderer also counts key-frame requests. `RemoteFrameSource.simulatedDecodeDelayMs` adds a delay to each decode to simulate a slow client.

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

### Colour codecs (current version vs previous, same machine, camera orbiting)

1024² faces, linear12 + delta + deflate depth, 2 frames in flight, sync read-back; video at 4 Mbit/s per face, key frame every 60 frames. Accuracy = mean |remote − local| over the screen (/255) once the camera stops.

| Version / colour | Frames/s | Round trip | Colour + depth per frame | Mbit/s | Accuracy |
|---|---|---|---|---|---|
| Previous, JPEG 0.8 | ≈ 47 | ≈ 85 ms | 125 kB | ≈ 35 | 0.152 |
| Current, JPEG 0.8 | ≈ 51–57 | ≈ 72–79 ms | 45 + 55 kB | ≈ 38–43 | 0.152 |
| Current, H.264 | ≈ 62 | ≈ 63–65 ms | 11 + 54 kB | ≈ 32 | 0.177 |
| Current, VP9 | ≈ 58 | ≈ 72 ms | 10 + 55 kB | ≈ 29 | 0.177 |
| Current, AV1 | ≈ 62 | ≈ 63 ms | 10 + 55 kB | ≈ 32 | 0.177 |
| Current, H.264 + linear8 depth | ≈ 61 | ≈ 87 ms | 11 + 21 kB | ≈ 16.5 | 0.179 |

With video colour, depth is ≈ 85 % of the bytes. Simulated slow client (300 ms per decode, H.264): round trip levels at ≈ 370 ms instead of growing, faces keep updating at ≈ 28 frames/s through key-frame requests, and recover within a second when the delay is removed.


## Notes and limits

- `OffscreenCanvas.convertToBlob` stalls for ~1 s on the main thread of a background tab, and timers are throttled to 1 Hz there: encoding runs in workers, the scheduler is driven by incoming requests and completed frames, and the async read-back polls its fence with MessageChannel tasks (three's `readRenderTargetPixelsAsync` uses `setTimeout`).
- Chrome reports fence completion late, which is why `async` read-back is slower here despite not blocking.
- Throughput and latency trade off through *frames in flight*: more overlap, but requests wait longer.
- Codec × resolution benchmark (frame rate, latency, sizes): [benchmarks/README.md](benchmarks/README.md).
- Not implemented: face resolution chosen by the client from the projected size, a single centre-eye render reprojected for both eyes, unordered / unreliable transport, depth in a video stream.
- The face camera is set by the client; the renderer applies it as is and does not know Tl or Tr.
