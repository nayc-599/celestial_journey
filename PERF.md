# Celestial Journey: performance log

Measurements for the performance and camera work. Baseline first; the "after" numbers are added next to it at the end of the work.

## How this was measured

- **Machine:** Apple M4 Pro, headless Chrome with the real GPU (ANGLE Metal), 1440×900 at 2× device pixel ratio. The site rendered at its then-current pixel ratio cap of 1.8.
- **This is not the target machine.** The target is a mid-range laptop with integrated graphics, and this Mac is several times faster. A 60 fps reading here proves little, so each run is done three ways:
  - **60 Hz cap:** what a visitor on this machine sees.
  - **Uncapped:** the frame-rate limit is switched off, so the average frame time is the true cost of a frame. It shows headroom and relative cost between acts.
  - **4× slower CPU:** Chrome's CPU throttle, as a stand-in for a slower processor. It does not slow the GPU, so fill-rate cost on integrated graphics is still not captured.
- **Rest** is a 4 s sample after the act has settled. **Transition** runs from the advance gesture until input unlocks again.
- **Layouts are seeded** (`Math.random` replaced by a fixed-seed generator in the test browser only), so runs of the same build repeat.
- **Tools:** `perf/tools/measure.mjs` (tables), `perf/tools/trace.mjs` (CPU profile and Chrome trace), `perf/tools/asteroids.mjs` (asteroid look reference). Raw output is in `perf/data/`.
- **Overlay:** open the site with `?perf=1` for a live readout (FPS, frame time average and worst over 2 s, script time, draw calls, triangles, textures, geometries, JS heap, pixel ratio).

## Baseline (before any change)

**Acts at rest — baseline**

| Act | FPS (60 Hz cap) | Frame ms avg / worst (cap) | Frames > 33 ms | True cost ms avg / worst (uncapped) | Worst frame, 4× slower CPU | Draw calls | Triangles | Textures | Geometries | JS heap MB |
|---|---|---|---|---|---|---|---|---|---|---|
| ORIGIN | 60 | 16.67 / 19.1 | 0 | 1.24 / 3.5 | 18.9 ms | 22 | 60,006 | 30 | 24 | 28.07 |
| OBSERVER | 59.97 | 16.67 / 19.7 | 0 | 1.71 / 6.3 | 19.9 ms | 95 | 76,022 | 30 | 94 | 30.73 |
| CLUSTER | 59.99 | 16.67 / 19.4 | 0 | 1.31 / 3.3 | 19.3 ms | 35 | 63,630 | 30 | 106 | 30.65 |
| TRAIL | 59.98 | 16.67 / 20 | 0 | 1.29 / 3.4 | 19.9 ms | 18 | 59,184 | 30 | 111 | 30.61 |
| SIGNALS | 59.96 | 16.68 / 21 | 0 | 1.56 / 6.3 | 18.9 ms | 225 | 108,097 | 53 | 220 | 47.2 |
| WAYSTATION | 60 | 16.67 / 20.8 | 0 | 1.68 / 6.6 | 19.1 ms | 264 | 81,394 | 72 | 353 | 30.57 |
| RINGED WORLD | 60.04 | 16.66 / 20.2 | 0 | 1.52 / 5.2 | 18.5 ms | 156 | 74,710 | 78 | 359 | 39.59 |

**Transitions — baseline**

| Transition | FPS (60 Hz cap) | Frame ms avg / worst (cap) | Frames > 33 ms | True cost ms avg / worst (uncapped) | Worst frame, 4× slower CPU | Draw calls | Triangles | Textures | Geometries | JS heap MB |
|---|---|---|---|---|---|---|---|---|---|---|
| ORIGIN -> OBSERVER | 59.99 | 16.67 / 22.1 | 0 | 1.44 / 376.9 | 23.2 ms | 93 | 38,118 | 30 | 94 | 27.21 |
| OBSERVER -> CLUSTER | 60.01 | 16.66 / 19.9 | 0 | 1.4 / 194.5 | 19.2 ms | 35 | 63,630 | 30 | 106 | 28.72 |
| CLUSTER -> TRAIL | 59.99 | 16.67 / 36.6 | 2 | 1.29 / 393.3 | 32.3 ms | 18 | 59,184 | 30 | 111 | 31.23 |
| TRAIL -> SIGNALS | 43.03 | 23.24 / 205.6 | 5 | 2.37 / 310.8 | 933.9 ms | 225 | 108,173 | 53 | 220 | 44.09 |
| SIGNALS -> WAYSTATION | 59.61 | 16.78 / 48 | 2 | 1.58 / 182.8 | 50 ms | 257 | 80,990 | 72 | 351 | 31.01 |
| WAYSTATION -> RINGED WORLD | 60.08 | 16.64 / 21.5 | 0 | 1.63 / 3.2 | 17.9 ms | 193 | 78,394 | 78 | 359 | 32.13 |

**What the baseline says**

- **At rest, every act has a lot of headroom on this machine** (1.2 to 1.7 ms of true cost per frame). Any trouble on a slower laptop at rest will come from the GPU: a 1.8 pixel ratio and many large see-through glow sprites drawn over each other.
- **The visible problem is hitching during transitions.** Trail → Signals stalls for 206 ms here and 934 ms with a 4× slower CPU. Cluster → Trail and Signals → Waystation also drop frames (37 to 50 ms), and uncapped runs show single stalls of 180 to 390 ms in four of the six transitions.
- **Draw calls jump from about 20–95 to 225–264** in Signals, Waystation and Ringed World.

## Where the time goes (traced, not guessed)

CPU profile at 100 µs sampling plus a Chrome trace, at rest and during the transition into the act.

### Projects (Signals)

At rest the frame callback takes 2.4 ms, the GPU process 1.45 ms. Top five costs per frame:

| # | Cost | Per frame | Cause |
|---|---|---|---|
| 1 | WebGL command submission (native, inside `renderer.render`) | about 1.6 ms | 225 draw calls: every station part, prop and planet layer is its own mesh with its own material. |
| 2 | Browser layout and style recalculation | 0.45 ms | Overlay labels are positioned by writing `left`/`top` every frame, which forces layout each frame. |
| 3 | `updateOverlays` (the per-overlay loop at `index.html:5435`) | 0.13 ms | Loops over every overlay of every act each frame and writes styles, whether or not that act is showing. |
| 4 | Scene-graph matrix updates (`updateMatrixWorld`, `multiplyMatrices`, `setFromEuler`) | 0.13 ms | Every object in every act recomputes its matrix each frame, including static and hidden ones. |
| 5 | `updateCursorHint` | 0.06 ms | Runs and writes DOM each frame even when the cursor has not moved. |

During the first transition into Projects, script cost averages 8.3 ms per frame, concentrated in a few long stalls:

| # | Cost | Total over the transition | Cause |
|---|---|---|---|
| 1 | `bodyTex` → `sample` | 441 ms | The four planet surfaces are regenerated at 2048 px on the main thread as the hub comes into view (`upgradeBodyTex`). |
| 2 | `bodyTex` (outer loop) | 172 ms | Same job. |
| 3 | `bodyTex` → `fbm` noise | 103 ms | Same job. Together these three are 78% of all script time in the transition. |
| 4 | `getProgramInfoLog` | 32 ms | Shaders for the hub's materials are compiled and linked on the first frame they appear. |
| 5 | Garbage collection | 11 ms | Temporary vectors and arrays allocated every frame in `tick()`. |

### Experience (Trail)

At rest the frame callback takes 2.2 ms, the GPU process 0.7 ms. Only 0.3 ms of that is the site's own script. Top five:

| # | Cost | Per frame | Cause |
|---|---|---|---|
| 1 | Native rendering work inside `renderer.render` | about 1.8 ms | Mostly the astronaut: a 46.6 MB model whose skinned mesh is nearly all of the act's 59,184 triangles. |
| 2 | Browser layout and style recalculation | 0.38 ms | Same per-frame `left`/`top` writes as Projects, although nothing on screen moves in this locked shot. |
| 3 | `updateOverlays` loop | 0.07 ms | Same as Projects. |
| 4 | Scene-graph matrix updates | 0.09 ms | Same as Projects; every other act's objects are still being updated. |
| 5 | The shot is redrawn 60 times a second | whole frame | The camera is locked and nothing but idle drift moves, yet the full frame is rendered at full rate. |

The transition into Experience is light on script (0.5 ms per frame). Its dropped frames come from shader compilation (`getProgramInfoLog`, 23 ms in total) on first sight of the timeline materials.

A per-frame `texImage2D` call also shows up at rest, which means at least one canvas texture is being re-uploaded every frame. Phase 2 tracks it down.

## Asteroids: a finding before any change

**The textured asteroid field is not visible anywhere in the current build.** The 150 rocks around the Projects hub (three tiers: 6 near, 34 mid, 110 far) are built with crater textures and per-rock tints, but a culling line (`m.visible = m.visible && V.rocks`) can only ever switch a rock off. They are hidden on the first frame at Origin and never return. What shows in Projects today is the grey triangle shards, which are a separate set of props.

- The reference shots in `perf/reference/` therefore force the field visible and render it exactly as its existing geometry and materials draw it. That is the look the later phases must preserve.
- `perf/reference/asteroids-state.json` stores every rock's position, rotation, scale, tint and opacity, so later builds can restore the same field and be compared pixel for pixel.
- Because the field is hidden, the baseline numbers above do **not** include its cost. Shown as it is built today it would add 150 draw calls to Projects and Experience.

Shots saved for each of Projects and Experience: two close views and one group view per tier (18 files).

## Phase 1: astronaut model

| | Before | After |
|---|---|---|
| File size | 46.62 MB (44.46 MiB) | **1.83 MB** |
| Triangles | 58,312 | 58,312 |
| Vertices | 168,011 | 36,573 |
| Textures | 8 PNG: six at 2048, two at 1024 (25 MB) | 8 WebP at 1024 (1.6 MB) |
| Animation clips | 4 (`floating`, `idle`, `wave`, `moon_walk`), 3.1 MB | none |
| Geometry | uncompressed, 12 MB | Draco, 254 KB |
| Bones / nodes | 90 / 97 | 90 / 97, identical names and hierarchy |

What was done, in order (`perf/tools/optimize-astronaut.mjs` rebuilds it from `assets/source/astronaut_original.glb`):

1. **Clips removed.** The code never plays them (`astroAnimEnabled = false`; every bone is driven procedurally).
2. **Tangents dropped, then vertices welded.** The exporter wrote a different tangent on every face corner, which was the only thing keeping 168k vertices apart; 36.5k are distinct by position, normal, UV and skinning. Without a tangent attribute three.js derives the tangent frame per pixel. A side-by-side with tangents kept showed no visible difference.
3. **`dedup`, `prune`, `weld`, `resample`** (the last is a no-op once the clips are gone).
4. **Textures resized to 1024 and converted to WebP**, with per-map settings: colour and normal at quality 95, occlusion at 92, specular/gloss at 88 with its gloss (alpha) channel at 80 instead of lossless.
5. **Draco** geometry compression last. The r128 `GLTFLoader` decodes `EXT_texture_webp`, so WebP was kept.

**Simplification was tried and rejected.** At ratio 0.7 (58k → 41k triangles) it saved about 40 KB but flattened the metal wrist cuffs and faceted the thigh in the 1-unit glove close-up. The model is over the 40k guideline, but the gloves are seen from 1 unit away in the transitions, so the full mesh is kept. It can be switched on with `--simplify`.

**Skeleton check.** `perf/tools/rig.mjs` dumps every bone and applies each act's pose through `__poseDebug` at a fixed time. Before vs after: 90 bones, identical parent chain, identical slot mapping, identical bone rotations in all seven acts (difference ≤ 1e-5), identical `__poseDebug` output, and the same normalisation scale (1.06262) and recentre offset.

**Visual check.** `perf/astronaut/sbs-*.png` are before/after pairs of the helmet and visor, both gloves, torso seams, knee seams and the full body. Silhouettes, cuffs, seams and the visor match. The one visible change is that the fine fabric weave is softer, which comes from the 1024 texture cap.
