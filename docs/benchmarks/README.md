# Benchmarks

## 2026-12-02 — colour codec × face resolution

![Frame rate and latency by colour codec and face resolution](2026-12-02-codec-resolution.svg)

Data: [`2026-12-02-codec-resolution.json`](2026-12-02-codec-resolution.json) (48 runs). Plot: `node plot.mjs <json> <svg>` (prints the table below).

**Setup.** One development machine; renderer page and HoloCube desktop client in the same browser (renderer tab in the background, client tab visible, render loop checked ≥ 40 Hz during every run). Lungs scene, camera orbiting the box (2–3 visible faces). Depth linear 12-bit + delta + deflate; max 30 fps per face; 2 frames in flight; sync read-back. Images at quality 0.8; video at 4 Mbit/s per face, key frame every 60 frames. Each configuration: 2.5 s settling, then 5 × 1 s samples; two passes in opposite orders; values are the mean of the passes.

**Metrics.** *Frames/s*: face frames received and displayed by the client per second (all faces). *Round trip*: client request sent → frame decoded on the client. *kB*: colour + depth per face frame.

| Codec | 256² | 512² | 1024² | 2048² |
|---|---|---|---|---|
| JPEG 0.8 | 51 fps · 33 ms · 14 kB | 50 fps · 41 ms · 36 kB | 44 fps · 84 ms · 98 kB | 14 fps · 222 ms · 244 kB |
| WebP 0.8 | 48 fps · 36 ms · 12 kB | 54 fps · 48 ms · 32 kB | 26 fps · 115 ms · 76 kB | 8 fps · 321 ms · 184 kB |
| PNG | 48 fps · 39 ms · 22 kB | 51 fps · 42 ms · 58 kB | 47 fps · 77 ms · 158 kB | 15 fps · 223 ms · 411 kB |
| H.264 4 Mbit/s | 52 fps · 48 ms · 12 kB | 50 fps · 53 ms · 33 kB | 53 fps · 71 ms · 70 kB | 19 fps · 194 ms · 154 kB |
| VP9 4 Mbit/s | 49 fps · 48 ms · 18 kB | 51 fps · 49 ms · 33 kB | 51 fps · 77 ms · 69 kB | 19 fps · 194 ms · 153 kB |
| AV1 4 Mbit/s | 49 fps · 44 ms · 13 kB | 49 fps · 42 ms · 32 kB | 53 fps · 64 ms · 69 kB | 18 fps · 208 ms · 152 kB |

**Reading.**
- Up to 512² all codecs reach the request cap (≈ 50 frames/s with 30 fps per face over the visible faces) at 33–53 ms; resolution, not codec, sets the latency.
- At 1024² the video codecs and PNG stay at the cap; JPEG drops slightly; WebP halves (encoding ≈ 60 ms per face). Round trip 64–84 ms, except WebP (115 ms).
- At 2048² everything falls to 8–19 frames/s and 190–320 ms: the per-frame cost of depth (16 MB of float depth per face on the client, ≈ 30–45 ms decode; ≈ 80–100 ms encode on the renderer) dominates. Video is the best there (≈ 19 frames/s, ≈ 195 ms).
- Size: video colour is ≈ 2–3× smaller than JPEG at the same resolution; depth is most of every frame above 256².
- Run-to-run spread between the two passes is typically ±5 frames/s and ±15 ms (up to 30 ms at 256² for video), so differences smaller than that are not significant.

**Caveats.** Same machine, no real network; a desktop client, not a headset; one scene with ~10 % of texels covered. During the first attempt the client page was in a hidden pane: its render loop was throttled while `document.hidden` stayed false, so those runs were discarded and rerun with a render-loop-rate check. The H.264 256² point was repeated once after an encoder stall (see RemoteRenderer `videoEncoders.js`: closed or unresponsive encoders are now replaced).
