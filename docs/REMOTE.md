# Remote rendering

HoloCube can get its face frames from a **RemoteRenderer** (`../RemoteRenderer/`) instead of rendering them in-process.

```
HoloCube (client)                                RemoteRenderer (browser page)
  faceCameras(eye) ──face request──────────────▶  render remote scene with (view, projection)
  {eye, axis, sign, frameId, view, projection}    read back colour + depth, encode (worker)
                   ◀────────────face frame──────  {same header, timings, w×h, colour, depth}
  FaceFrame ← image, depth, camera used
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
| Face frame (296 B header + data) | type=2, eye, axis, sign, frameId, requestTime (echo), renderMs, encodeMs, width, height, colorFormat, depthFormat, sizes, view[16], projection[16], colour bytes, depth bytes |

- Colour: JPEG / WebP / PNG of the sRGB render target. Rows are bottom-to-top (GL order); neither side flips them.
- Depth: window depth [0, 1] quantized to Uint16 (65535 = far plane = background), optionally deflated. On the client it becomes a float `DataTexture` (nearest filtering) read by the same shaders as local frames.

## Running

```
node RemoteRenderer/server.mjs            # http://localhost:8090
```

1. Open the renderer page: http://localhost:8090/RemoteRenderer/ (keep it open; settings in its GUI).
2. Open HoloCube, either from the same server (http://localhost:8090/HoloCube/) or from another one, and set *Frame source › source* to `remote`. URL shortcut: `?source=remote&signal=http://localhost:8090&room=default`.

The renderer can run on another machine on the LAN: open HoloCube with `signal=http://<renderer-host>:8090`. Only host ICE candidates are used (no STUN/TURN), so both peers must reach each other directly. WebXR needs a secure context (https or localhost) on the headset.

## Settings and stats

| Where | Setting | Effect |
|---|---|---|
| Renderer | face resolution | 256–2048 px per face |
| Renderer | colour codec, quality | JPEG / WebP / PNG |
| Renderer | deflate depth | lossless compression of the 16-bit depth |
| Renderer | max fps per face | minimum interval between two renders of the same face |
| Renderer | remote content | lungs / knots |
| Client | source, signaling URL, room, (re)connect | — |

Stats (1 s window). Renderer: requests, frames/s, render ms (render + read-back), encode ms, kB/frame, Mbit/s, pending faces, send buffer. Client: frames/s, Mbit/s, round trip (request sent → frame decoded), frame age (now − request time of the displayed frames), render / encode / decode ms.

## Measured once (development machine, both pages in one browser, not a benchmark)

1024² faces, JPEG 0.85, deflated depth, desktop (3 faces, 2 visible): ≈ 41 face frames/s, round trip ≈ 60 ms, ≈ 234 kB/frame, ≈ 80 Mbit/s; render + read-back ≈ 9 ms, encode ≈ 14 ms, decode ≈ 9 ms. The composite differs from the local path by 0.23/255 on average (0.16 % of pixels by more than 32/255, at silhouette edges).

## Notes and limits

- `OffscreenCanvas.convertToBlob` stalls for ~1 s on the main thread of a background tab; encoding therefore runs in a worker, and the renderer's scheduler uses no timers (it is driven by incoming requests).
- Depth dominates the bandwidth. Options not implemented: linear depth, 8-bit depth inside the volume only, video codecs (WebCodecs) for colour.
- The face camera is set by the client; the renderer applies it as is and does not know Tl or Tr.
