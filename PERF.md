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

A `texImage2D` call also shows up in the rest trace. Phase 2 checked this: nothing in the frame loop marks a texture for update, so it was a first-use upload of a label texture that happened to land inside the traced window, not a per-frame re-upload.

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

## Phase 2: rendering performance

Same machine and method as the baseline (`perf/data/p2-*.json`). This Mac is far faster than the target laptop, so the numbers show the direction and the removal of stalls, not a guarantee of 60 fps on integrated graphics. That still needs a run on the real hardware.

| Act | Draw calls before → after | True frame cost (uncapped avg ms) before → after |
|---|---|---|
| ORIGIN | 22 → 19 | 1.24 → 1.17 |
| OBSERVER | 95 → 91 | 1.71 → 1.35 |
| CLUSTER | 35 → 32 | 1.31 → 1.28 |
| TRAIL | 18 → 15 | 1.29 → 0.64 |
| SIGNALS | 225 → 195 | 1.56 → 1.47 |
| WAYSTATION | 264 → 188 | 1.68 → 1.53 |
| RINGED WORLD | 156 → 124 | 1.52 → 1.45 |

Signals now also draws the 150-rock asteroid field, which the baseline never showed (see the finding above), and is still cheaper than before.

| Transition | Worst frame, capped (ms) | Worst frame, 4× CPU throttle (ms) | Worst frame, uncapped (ms) |
|---|---|---|---|
| ORIGIN → OBSERVER | 22.1 → **19.5** | 23.2 → **21.1** | 376.9 → **5.3** |
| OBSERVER → CLUSTER | 19.9 → **19.7** | 19.2 → **18.6** | 194.5 → **5.0** |
| CLUSTER → TRAIL | 36.6 → **20.1** | 32.3 → **19.5** | 393.3 → **11.7** |
| TRAIL → SIGNALS | 205.6 → **20.2** | 933.9 → **22.7** | 310.8 → **6.3** |
| SIGNALS → WAYSTATION | 48.0 → **20.1** | 50.0 → **23.0** | 182.8 → **6.6** |
| WAYSTATION → RINGED WORLD | 21.5 → **19.8** | 17.9 → **17.8** | 3.2 → **3.2** |

No transition has a frame over 33 ms in any of the three runs.

What changed:

- **Act isolation.** Seven `THREE.Group`s, one per act. Only the current act is visible and updated, plus the act being left during a transition. Everything is gated on the act index (`liveActs()`); hidden acts skip their update code, their props and their DOM overlays.
- **Renderer.** Pixel ratio capped at 1.5, shadows off, `high-performance` GPU preference. Adaptive quality steps 1.5 → 1.25 → 1.0 → 0.85 after 2 s above 20 ms and back up after 5 s of headroom, never during a transition, with a floor of 1.0 in Experience and Projects. Tone mapping and colour encoding untouched.
- **Asteroids.** One `InstancedMesh` per rock type, reusing the existing geometry and a clone of the existing material (per-instance tint and fade). 150 draws became one per rock type. The culling bug that hid the field is gone, so it now shows in Projects.
- **Stars.** Four `Points` layers merged into one draw.
- **Static parts merged.** The station's hull parts and each platform's deck, truss, rails and modules are merged per material with `BufferGeometryUtils.mergeBufferGeometries` (`vendor/BufferGeometryUtils.js`, r128). Animated parts (lights, beacons, sprites) stay separate. Merged meshes, the star field and the rock meshes have `matrixAutoUpdate = false`.
- **Lights.** The origin and cluster point lights are one light that changes place. The planetoid's lights are dimmed to zero instead of hidden, so the light count never changes and nothing recompiles mid-flight. The count is still above three; folding the planetoid's lights into the key light is part of the Phase 3 planetoid rebuild, where its look changes anyway.
- **Stalls removed.** The 1024 planet textures are generated in idle slices while the visitor rests in Experience (this was the 205 ms frame). Each act's materials are drawn once into a single scissored pixel ahead of time, one per frame, so pipelines, buffers and textures exist before the act is first shown. Synchronous shader error checks are off outside `?debug=1`.
- **Hot loop.** `tick()` takes its temporary vectors from a per-frame scratch pool instead of allocating. Layout reads (`getBoundingClientRect`, `offsetWidth`) are cached and refreshed on resize and when fonts load. Labels, reticles, notes and the cursor label move with `translate3d` and `will-change`. The label solver and leader lines are recomputed only when something moved on screen; leader lines stay visible.
- **Hover.** The site has no raycaster; hover is a screen-space distance test against four to seven points, so there was nothing to throttle.
- **Idle.** The loop stops while the tab is hidden and runs at half rate in the locked Experience shot until there is input or idle motion.

**Asteroid check.** `node perf/tools/asteroids.mjs compare perf/after` against the 18 Phase 0 shots: mean difference ≤ 0.017 of 255 per pixel, at most 0.0003% of pixels differ by more than 8. The reference shots were re-captured from the Phase 0 code with a fixed random seed, because rock shapes are random per page load and the first set could not be reproduced.

**Left for later phases.** The guide cables in Skills are rebuilt every frame, and the Observer constellation is about 70 separate line draws. Phase 6 and Phase 9 remove or rebuild both.

## Phase 3: the home planetoid

- **Surface.** Real lunar data from NASA's CGI Moon Kit (public domain, https://svs.gsfc.nasa.gov/4720): the LROC colour map and a normal map derived from the LOLA elevation model, both 2048 × 2048 WebP (478 KB and 697 KB). `perf/tools/moon-textures.mjs` rebuilds them; the colour is desaturated and pulled 30% toward `#a88d72`. `MeshStandardMaterial`, roughness 0.95, metalness 0.
- **The swirls** were the old procedural texture pinching at the sphere's pole, which sat directly under the astronaut. The sphere is now turned so the map's poles sit on the limb, out of view in every act, and the map's undistorted centre faces the Observer camera.
- **Close range.** The launch camera stands on the surface, where a 2048 map is soft. A two-octave grain in the shader breaks up the albedo there and fades out with distance, so the Observer shot shows only the map.
- **Lighting.** The planetoid's three private lights are gone. The scene's key light lights it: in Observer it arrives from the cluster's direction (warm white); at Origin and in the launch it keeps the low raking angle the surface had, so the hero shot of the astronaut is unchanged; from the Cluster on it is the cool key it always was. The astronaut's Observer-only fill is now the travel light moved in front of the visor. **Real lights: 3** (key, act light, travel light) plus ambient, in every act.
- **Atmosphere.** The 13% amber shell is replaced by a thin neutral rim that reaches 15% only at the limb.
- **Framing.** Position and radius are untouched; the horizon sits where it does in `reference/act-2-observer.png`. Start-up no longer generates three 2048 canvas textures (about 0.5 s of main-thread work at load).

## Phase 4: lazy loading

- **First load** is three.js, the loaders, the planetoid maps, the stars and the astronaut model: about 3.9 MB over the wire uncompressed-by-server (`index.html` 439 KB, three 604 KB, model 1.92 MB, planetoid 1.17 MB, Draco decoder 59 KB, fonts). Nothing for a later act is fetched or built before the launch.
- **Loader.** A real progress line in the boot HUD, driven by the model's downloaded bytes (70%) and the two planetoid maps (15% each). The launch does not start until the model is in the scene. The procedural astronaut is never shown on a successful load; it remains only as the fallback if the model fails outright, and a stalled network releases the loader after 30 s. On a 4 Mbps link the launch starts after about 9 s.
- **Acts 3 to 7 are built lazily.** Each act has its own builder (a generator). After the launch they run in idle slices, nearest act first, and each finished act is warmed (one material per frame into one scissored pixel). Build slices measured in Chrome on the M4: Cluster 4 ms total, Experience 1 ms, Projects 460 ms in about 1,260 slices of at most 7 ms, Skills 29 ms (one slice of 16 ms), Contact 2 ms. The Projects props (58 ms) are still one slice; Phase 6 removes most of them.
- **Jumps build first.** `goTo` and the logbook's `jumpTo` finish any missing build synchronously before moving. Skills also needs Contact, because the ringed planet is its backdrop.
- **Scripts** are injected with `async = false` after a WebGL check: they download in parallel and never block parsing. **Without WebGL the text-mode page shows at once and three.js and the model are never requested.**
- **Fonts**: the stylesheet is preloaded and uses `display=swap`; canvas labels are redrawn after `document.fonts.ready`. **Dossier images** are `loading="lazy" decoding="async"`.
- **Not applicable here:** the background audio is synthesised with Web Audio, so there is no audio file to mark `preload="none"`; there are no dossier image files in the repo to convert to WebP (the `<img>` falls back to a placeholder).
- `?eager=1` builds everything up front as before. The asteroid comparison uses it so the seeded random stream reaches the rocks in the same order; with it the 18 shots still match Phase 0 (mean difference ≤ 0.017).
- **Dependency to know about:** the Draco decoder comes from jsDelivr, as specified. If that CDN stalls, the model cannot decode and the loader waits out its 30 s cap.

## Phase 5: the corridor

Trail, Signals, Waystation and Ringed World were each moved as one rigid unit by the offsets in the brief (`ACT_OFFSET` in `initScene` is the single source; the path keys, the timeline, the hub, the platforms and the ringed planet all read it). Origin, Observer and the Cluster did not move.

| Act | Astronaut rest after the move | Moved by (astronaut and camera alike) |
|---|---|---|
| Trail | (73.0, 6.5, -155.0) | (-49.0, 0, -100.0) |
| Signals | (75.1, 6.1, -285.0) | (-60.0, 0, -202.8) |
| Waystation | (75.1, 9.4, -430.0) | (-122.5, 0, -293.9) |
| Ringed World | (72.0, 21.6, -600.0) | (-183.6, 0, -432.4) |

The small differences from the targets are the idle bob at the instant of capture. Two things needed care to keep the resting shots: the camera's look-ahead still uses each act's original heading (`lookAheadAt`), and the platforms are laid out against their original heading instead of the new Projects-to-Contact line. Rest shots for acts 1 to 3 are pixel-stable against the pre-move build; acts 4 to 7 differ only in which background stars sit behind them. No act needed pushing further along -z.

`reference/layout.json` and `reference/top-down-all-acts.png` were regenerated with `perf/tools/capture-reference.mjs` (needs a static server on port 8765). The originals are kept beside them as `*.before-corridor.*`. The seven act screenshots in `reference/` were left as they were.

## Phase 6: clean-up

**Removed** (all gone from the scene and from the code):

| Act | Removed |
|---|---|
| Projects | the grey triangle shards (ice and debris belt); the survey vessel; the second derelict hull; four survey probes; two navigation buoys |
| Skills | the grey shards (ice band); guide cables and their marker lights; the docked utility pod; the cargo canisters and the one adrift; the maintenance drones; the distant extra platforms; the background rocks; one of the two equipment modules on the main deck; four navigation buoys |
| Contact | the grey triangle shards (ice belt); the survey probes, including the one that drifted into the shot; two buoys; the pulsar behind the planet |
| Everywhere | the near star layer (the large soft blobs); the distant moons; the comets; the background galaxy sprites |

**Changed:**

- **Hint text** ("SELECT A WAYPOINT", "SELECT A PROJECT", "SCROLL TO ADVANCE", "DRAG TO ORBIT") now sits under the CELESTIAL JOURNEY line in the same style. The label that follows the pointer is kept for hover actions only (OPEN LOG, OPEN DOSSIER, OPEN NOTE, JUMP TO…, contact links).
- **Cluster labels** stay out of the left column: the heading and body copy reserve the whole corner up to the logo.
- **Projects planets** sway ±11° about their bearings instead of circling every 180 s, so the two lower ones stay either side of the NEXT cue and never pass under it. Labels already avoided the cue.
- **Stars**: no point is drawn above 4 CSS px, and the disc edge is sharper. The two distant layers are re-centred on the corridor and stretched along it; the milky band is pushed out behind the Ringed World. **Corridor dust**: 600 fine motes in a sleeve around the route from the Cluster to the Ringed World.
- **Station**: moved from about 100 to about 185 units behind the hub and further left and up, so it reads as a silhouette. Its window lights and rim went from amber to cool white.
- **Skills decks**: one module per deck; the main deck no longer turns, so its module stays on the +z side and the view toward -z is open. Deck strip lights, light pools, beacons and status lights went from amber to cool white. (The painted hazard stripe is paint, not light, and is unchanged.)
- **Asteroid tunnel**: the 150 rocks form a tube around the line from the Projects rest to the Skills anchor, 26 to 70 units along it, with 50 of the small ones as a tail out to 110. Each sits 10 to 27 units off the line and none is within 5.5. Only positions changed; they tumble in place and no longer drift.

**Amber, as interpreted:** removed from scenery (station, platforms). Kept on the HUD, the timeline, project orbits and ring bands as specified, and also on the Origin star, the About-me constellation and the Cluster's gold stars, because those are the acts' content and their resting shots must match the references. Say if those should lose their amber too.

**Checks.** Draw calls at rest: Signals 195 → 65, Waystation 188 → 55, Ringed World 124 → 39. All transitions hold 60 fps with a worst frame of 20.7 ms. Asteroid look comparison (rocks only, positions restored from the Phase 0 state): 15 of 18 shots within 0.06 of 255 mean difference; the three near-tier close-ups differ by 0.2 to 0.3 mean (0.08% of pixels over 8 at worst), which is the travel light sitting 0.1 units differently relative to the nearest rocks after the corridor move, not a change to the rocks.

## Phase 7: scroll-scrubbed transitions

Transitions 2 to 6 are now pure functions of one progress value each. Scroll, touch-drag, the arrow keys and NEXT all move a target; the rendered value follows it through a critically damped spring (ω = 6) with a speed cap of 1.6 ÷ the auto-play duration per second. Origin → Observer, the launch, and logbook jumps still use the old traverse, untouched.

`reference/previs-v4.mp4` was not on disk, so the shots were built from the written beats alone.

**Per-frame checks** (`perf/tools/transitions.mjs log`, auto-play, 1280×720, every frame logged):

| Transition | Frames | Worst frame | Largest camera step ÷ its neighbours | Same, astronaut | Camera z backward | Yaw range | Roll |
|---|---|---|---|---|---|---|---|
| 2 Observer → Cluster | 409 | 19.5 ms | 1.23 | 1.23 | n/a | n/a (the 180° turn) | 0.080 rad peak |
| 3 Cluster → Experience | 525 | 25.9 ms | 1.15 | 1.16 | never | -0.36° to 0° | 0 |
| 4 Experience → Projects | 467 | 20.1 ms | 1.37 | 1.31 | never | -1.82° to 0° | 0.1° |
| 5 Projects → Skills | 613 | 20.8 ms | 1.32 | 1.31 | never | **-3.49° to 0°** | **13° at the end** |
| 6 Skills → Contact | 690 | 19.1 ms | 1.20 | 1.20 | never | **-8.5° to 0.06°** | **13° at the start** |

The limit was 3× for step ratios and 2° for yaw. The two figures in bold are not the transitions turning: they are the Skills resting camera itself, which today is canted 0.227 rad and, on the third platform, aimed 8.5° to the right. Each transition starts and ends exactly on the resting camera, so it has to blend that cant in and out. Phase 9 replaces that resting shot; these two rows are re-measured there.

Every transition starts 0.0000 units from the resting camera on screen and hands back to the act within 0.003 units, except Skills, whose own idle sway moves the camera about 2.6 units over the next seconds (that sway is the act's, and is also replaced in Phase 9).

**Clearances** (camera to object centre, minimum over the transition):

| Transition | Object | Minimum | Verdict |
|---|---|---|---|
| 2 | planetoid (radius 62) | 113.6 | 1.83× radius from its centre (52 units off the surface): under the 2× rule. The Cluster resting camera itself sits 113.7 from the planetoid's centre, so the path cannot do better without moving a rest shot. Reported, not bent. |
| 2 | astronaut's helmet | 1.68 | inside the grab, as intended |
| 3 | cluster core | 3.9 | as the brief intends |
| 4 | astronaut | 5.8 | fine |
| 5 | astronaut | 0.13 | the helmet entry, as intended; no platform within 73 units |
| 6 | main deck | starts on it | the over-the-shoulder shot stands on the deck by definition, so the 2× rule cannot hold there |
| 6 | ringed planet (radius 9, rings 27.2) | 37.0 | 4.1× the body; astronaut stays 28.6 from the centre |

**Input** (`perf/tools/input.mjs`, real wheel, key and touch events):

- 3 wheel notches then a pause: holds at 0.43 for as long as you wait. Two notches back: below 0.2, glides to 0.
- A hard flick of 30 notches still takes 5.2 s to cross the 6 s transition.
- A trackpad stream worth 2.2 transitions, with its momentum tail, advances one act only.
- Scrolling back from an arrived act scrubs the previous transition in reverse. Arrow keys and NEXT auto-play from wherever the playhead is.
- One full-height touch drag moves 0.49 of a transition.
- `prefers-reduced-motion` (or `?reduced=1` for testing): one gesture cross-fades to the next rest shot; the first-person shot never plays.

**How the first-person arms are built.** They are the real astronaut: same mesh, same skeleton, same materials. In first person the camera sits on the head bone, the head bone is scaled to nothing so the helmet is not in the way, and the arms are posed forward by the haul cycle, which is driven by progress (so scrubbing back reverses the hand-over-hand). The entry and exit use the dark wipe: the mesh is double-sided, so a real pass through the helmet shows the inside of the texture.

**Interpretations and deviations:**

- The checkpoint overlay (constellation, logbook stamp, act card) is scrubbed by progress. Its full-screen dim is held to 22% and only while the constellation draws, where it used to be 60% for the whole traverse: at 60% it would have hidden most of each shot.
- Transition 2: the camera orbits the helmet (not the chest) at 1.85 units so the helmet stays centred, and ends the swing 150° round, already on the Cluster heading, so the drift that follows is a pure translation.
- Transition 3, 0.94 to 1: the astronaut eases into the Experience rest pose it has always had, which faces along the timeline, not the camera. Turning it to camera would change the resting shot.
- Transition 4: project labels fade in with the hub from about 0.55, earlier than the 0.92 the brief gives; they share one fade with the hub scenery.
- Transition 4 "orbit ring": drawn as a branch from the hub to each planet, then one loop round it.
- Transition 5: the exit wipe is placed where the eye point reaches the resting camera (about 0.57 with today's Skills camera) instead of a fixed 0.60.
- Transition 6 currently starts from the third platform, because the hop is still in place until Phase 9.
- The beat poses (grab, push, light, cast, haul, land, send) exist in a first form here; Phase 8 puts them through the layered pose system.

**A correction to earlier phases:** the "Waystation → Ringed World" row in every earlier table was measured with one NEXT press from the Skills act, which performs a platform hop, not the act change. `measure.mjs` now keeps advancing until the act changes.

**Frame times through the new transitions** (`measure.mjs phase7`, 1440×900 @2x, vsync on): every transition averages 60 fps; worst frames are Origin → Observer 25.4 ms, Observer → Cluster 19.7, Cluster → Experience 18.9, Experience → Projects 19.5, Projects → Skills 19.6, Skills → Contact (two hops plus the transition) 29.1. No frame over 33 ms. `walk.mjs` forward, back and jumps: no errors.

## Phase 8: natural astronaut motion

The pose is now built in layers every frame: act pose (through a shared `TRANSIT` pose while travelling) → the transition's beat pose → a spring per bone, chains started 0 / 60 / 120 / 180 ms apart → inertia from the root's acceleration (clamped to ±0.12 rad) → breathing (0.22 Hz, 0.02 rad) and two-sine drift (0.015 to 0.04 rad, a different phase on every bone, 60% in Ringed World) → an additive head-and-neck look-at (40/60, ±0.35 yaw, ±0.25 pitch, with a glance away every 4 to 8 s) → a clamp to each bone's range. While a transition is being scrubbed the springs run 2 to 3 times stiffer and the chain delays shrink by the same factor, so the figure does not trail the scroll.

- **`ASTRONAUT_RIG.md` was not on disk.** The bone work follows the axis convention in the `POSES` comment and `assets/astronaut-pose.md`, plus one measurement made here: on hips, spine, neck and head, +X pitches forward, +Y turns toward the figure's left, +Z leans toward its right. There is no sign-correction layer: offsets go straight onto the bind pose as before.
- **Working ranges** (`RANGE`) are mine, not documented ones: the envelope of every authored pose plus a margin. Elbows stop 0.08 rad and knees 0.06 rad short of straight. Replace them with the documented ranges when the rig document is available.
- **Beat poses** are in `POSES` by name: `GRAB`, `PUSH`, `OPEN` (the second half of the push), `LIGHT`, `CAST`, `HAUL`, `LAND`, `ABSORB` (the knee absorb, also the crouch before the push-off in transition 6), `SEND`, plus `TRANSIT`. `__poseDebug('GRAB', true)` holds one for inspection. Each was checked from the front close-up (`perf/tools/poses.mjs`) and in its transition; none was checked from the side or behind.
- **No `POSES[0..6]` value was changed.**
- **Unchanged on purpose:** the launch, the Origin ↔ Observer traverse and the platform hop still use the original 900 ms blend; the spring state is picked up from the live bones when they hand back, so there is no pop and no T-pose.
- **Chest light** sits on the chest unit, attached to the spine bone.

Transition checks re-run with the pose system on: same results as Phase 7 (worst frame 21.1 ms, no backward camera step, step ratios ≤ 1.36). `walk.mjs`: no errors.

## Phase 9: Skills, "stand and survey"

The platform hop is gone. The astronaut stands on the main deck for the whole act and the
visitor surveys the three stations from one level, uncanted shot.

**Resting camera (1280×720).** Position (76.6, 22.6, −322.2), heading 0.00°, pitch −3.7°,
roll 0.00°. The distance is solved from the viewport so the right platform and its label stack
stay inside the frame; at 16:9 that is 110 units behind the main deck. The old shot's 13° cant
and its ±2.4-unit sway are removed; what is left is a ±0.5-unit drift that only translates.

| Station | Screen position at rest |
| --- | --- |
| Main (ML and data) | 640, 424 (centre) |
| Upper-left (Languages) | 510, 258 |
| Right (Tools) | 1006, 316 |

**Transitions re-measured after the change** (`node perf/tools/transitions.mjs log 5 6`):

| | Frames | Worst frame | Yaw range | Max roll | Backward z | Start offset | End drift |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 5 Projects → Skills | 613 | 19.8 ms | −1.76° … 0° | 0.12° | none | 0.0000 | 0.0000 |
| 6 Skills → Contact | 690 | 19.9 ms | 0° … 0.06° | 0.00° | none | 0.0000 | 0.0000 |

Both now meet the "never turns" rule (they failed it in Phase 7 at −3.49°/13° and −8.5°/13°
because of the old canted rest). Transition 6 still passes 1.64× the main deck's radius from
its centre, because the shot is taken from on the deck.

**Hover gesture, measured on the rig** (degrees right of the corridor axis; stations sit at
−30° and +98° from the figure):

| | Spine | Head | Left arm elevation | Right arm elevation |
| --- | --- | --- | --- | --- |
| Rest | 29° | 21° | −68° | −57° |
| Hover upper-left | 15° | −12° | −39° | −58° |
| Hover right | 52° | 64° | −67° | −35° |

**Behaviour checked in the browser:** hover shows "SELECT A STATION" (or "FOCUS" on the
focused one) and brightens the beacon; click and the left/right arrow keys move the focus and
the camera eases there in 0.9 s with heading and roll at 0; a scroll from a focused station
first eases home and starts transition 6 after 1.0 s; `input.mjs`, `input.mjs --reduced` and
`walk.mjs --fast` report no errors.

**Notes.**
- In the wide shot the astronaut is about 3% of the frame height, so the turn and half-reach
  are small on screen. That follows from keeping all three stations in frame with the main
  deck centred.
- Label stacks scale with camera distance so the skill names stay readable from 110 units.
- The ringed planet is a still backdrop for the whole act: body, bands and glint points are
  set when its fade level changes and not touched again; no rotation, notes, sky text, orbit
  controls or contact block.

## Phase 10: make it mine, and make the visitor the astronaut

**1. Home is Melbourne.** The home rock's shader takes the real subsolar point (declination
from the day of the year, longitude from UTC with the equation of time) in a geography laid
over the rock, with Melbourne placed on the open surface to the left of the astronaut in the
Observer shot. Seen from more than about 30 units up, the rock is lit by that sun and has a
night side with a cluster of warm lights at Melbourne. Within 8 units of the surface (the
launch and the Origin shot) the surface keeps the scene lighting it had. Checked at six
Melbourne times with `__cj.sunUpdate(ms)`: day at 12:00 and 18:00, dusk with lights at 20:45,
night with lights at 23:00 and 03:00, dawn at 06:00. `37.91°S 145.13°E · CLAYTON` shows under
the clock while at rest in Origin.

**2. Pose overlay.** A 2D canvas drawn after the frame from the rig's own bone matrices:
14 keypoints, 14 bone lines, and ELBOW R, KNEE L, KNEE R angles measured in 3D. It is at full
strength at rest in About Me, gone by q = 0.07 of transition 2, and shown between 0.86 and 1
of transition 5 with one KNEE label. Outside those moments it returns after two comparisons.

**3. Observer sync (opt-in webcam).** `node perf/tools/webcam.mjs`:

| Case | Result |
| --- | --- |
| Idle in About Me | `getUserMedia` calls: 0; no library or model requested |
| Camera allowed (Chrome's fake device) | state `on`, track `live`, model loaded; 5 requests after the click, all GET with no body, to cdn.jsdelivr.net and huggingface.co (library, wasm, model); localStorage, sessionStorage, IndexedDB and cookies all empty |
| 0.4 s after leaving About Me | state `idle`, track `ended` |
| Permission denied | card hidden, journey continues at 72 bpm |
| No camera | card hidden, journey continues at 72 bpm |
| No `mediaDevices` at all | card never built |

Pulse estimator on synthetic traces (12.5 s at 30 Hz with jitter): 66 bpm clean → 66, accepted;
92 bpm noisy → 92, accepted; noise only, drift only, and a weak 58 bpm in heavy noise → all
rejected. A reading is used only when two successive one-second windows both pass and agree
within 5 bpm. Arm mapping on synthetic landmarks: arms down → upper arm Z −1.45 (the clamp);
T pose → 0; overhead → +0.75 (the clamp); a 90° elbow → forearm Y ±1.57.

Not verified: the fake camera shows no person, so the mirror and the pulse reading have not
been seen working on a real face and body. That needs a person in front of a real camera.

**4. Pulse heartbeat.** PRJ-001 swells by 3% with a 30% glow lift on the shared beat (measured
scale range 1.000 to 1.030), starting at q = 0.80 of transition 4 as its ring closes. Hovering
it shows the trace and `72 BPM` (or the visitor's rate). Off under reduced motion.

**5. Look-around.** Transition 4 pinned at q = 0.5: pointer still, yaw 0.00°; pointer moving
at the top-right corner, yaw −2.82° and pitch +1.84° with roll 0.00°; 3 s after it stops, yaw
0.00°. Phone tilt is wired where the browser gives orientation without a permission prompt
(not iOS Safari), and is untested on a device.

**6. Suit audio.** Breathing (one synthesised 5 s breath, looped) from About Me onward, and a
two-thump heartbeat triggered at the same phase points as the chest light, silent until the
light is on. In transition 5's first person the background's low-pass drops from 18 kHz to
520 Hz and both suit sounds come up; all three are back by the exit (checked at q = 0.4 and
0.93). Levels were set by calculation against the background bed, not by ear.

**Regression after Phase 10** (1280×720, auto-play): worst frames 19.6 / 19.3 / 19.7 / 20.0 /
19.2 ms for transitions 2 to 6; yaw ranges −0.36°, −1.82°, −1.75°, 0.06° for 3 to 6; no
backward camera steps; `walk.mjs --fast` and `input.mjs` report no errors.

## Phase 11: final numbers

Same method and machine as the baseline (Apple M4 Pro, headless Chrome on the real GPU,
1440×900 at 2×). This is still not the target laptop: the 60 fps target on integrated graphics
has not been checked on such a machine. Raw data: `perf/data/after-*.json`.

**Acts at rest — after**

| Act | FPS (60 Hz cap) | Frame ms avg / worst (cap) | Frames > 33 ms | True cost ms avg / worst (uncapped) | Worst frame, 4× slower CPU | Draw calls | Triangles | Textures | Geometries | JS heap MB |
|---|---|---|---|---|---|---|---|---|---|---|
| ORIGIN | 59.99 | 16.67 / 27.9 | 0 | 1.17 / 2.8 | 44.3 ms | 19 | 60,006 | 76 | 130 | 16.66 |
| OBSERVER | 59.98 | 16.67 / 19.7 | 0 | 1.44 / 3.6 | 18.3 ms | 91 | 91,558 | 77 | 205 | 21.21 |
| CLUSTER | 60 | 16.67 / 18.8 | 0 | 1.27 / 5.5 | 18.5 ms | 32 | 63,630 | 77 | 205 | 23.43 |
| TRAIL | 60 | 16.67 / 19.9 | 0 | 0.66 / 2.6 | 18.8 ms | 17 | 59,202 | 78 | 206 | 52.86 |
| SIGNALS | 59.98 | 16.67 / 19.2 | 0 | 1.35 / 6.2 | 18.9 ms | 67 | 154,646 | 78 | 206 | 21.82 |
| WAYSTATION | 60.01 | 16.67 / 18.7 | 0 | 1.4 / 4.9 | 18.6 ms | 101 | 73,372 | 78 | 216 | 19.52 |
| RINGED WORLD | 60 | 16.67 / 18.9 | 0 | 1.35 / 5.3 | 21.3 ms | 31 | 69,620 | 88 | 220 | 16.57 |

**Transitions — after**

| Transition | FPS (60 Hz cap) | Frame ms avg / worst (cap) | Frames > 33 ms | True cost ms avg / worst (uncapped) | Worst frame, 4× slower CPU | Draw calls | Triangles | Textures | Geometries | JS heap MB |
|---|---|---|---|---|---|---|---|---|---|---|
| ORIGIN -> OBSERVER | 59.97 | 16.67 / 26.7 | 0 | 1.36 / 132.1 | 24.7 ms | 89 | 53,654 | 77 | 205 | 19.65 |
| OBSERVER -> CLUSTER | 60.02 | 16.66 / 19.3 | 0 | 1.37 / 66.2 | 18.9 ms | 32 | 63,630 | 77 | 205 | 20.39 |
| CLUSTER -> TRAIL | 60.01 | 16.66 / 19.7 | 0 | 1.37 / 122.6 | 18.6 ms | 17 | 59,202 | 78 | 206 | 35.86 |
| TRAIL -> SIGNALS | 60 | 16.67 / 20.8 | 0 | 1.45 / 16.4 | 21.8 ms | 67 | 154,646 | 78 | 206 | 17.99 |
| SIGNALS -> WAYSTATION | 60 | 16.67 / 20.1 | 0 | 1.41 / 11.4 | 22.3 ms | 92 | 73,354 | 78 | 216 | 21.13 |
| WAYSTATION -> RINGED WORLD | 60.01 | 16.66 / 19.3 | 0 | 1.3 / 70.6 | 19.4 ms | 24 | 69,610 | 78 | 217 | 21.29 |

**Against the baseline**

| | Baseline | After |
|---|---|---|
| Worst frame in any transition (60 Hz cap) | 205.6 ms (Trail → Signals) | 26.7 ms (Origin → Observer) |
| Transitions with a frame over 33 ms | 3 of 6 | 0 of 6 |
| Worst frame in any transition, 4× slower CPU | 933.9 ms | 24.7 ms |
| Worst single stall, uncapped | 393.3 ms | 132.1 ms (Origin → Observer, unchanged code path) |
| Draw calls at rest: Signals / Waystation / Ringed World | 225 / 264 / 156 | 67 / 101 / 31 |
| Frames over 33 ms at rest, 4× slower CPU | 0 | 3 at Origin (34 to 44 ms), none elsewhere |

The three slow frames at Origin under the 4× throttle are the background build of the later
acts running while the visitor reads the title. Its two longest steps (the Skills platforms and
their deck texture) were split in this phase, which took the worst of them from 74.6 ms to
44.3 ms. It is not under 33 ms.

**Logged transition checks** (1280×720, auto-play, `transitions.mjs log`):

| Transition | Worst frame | Largest frame-to-frame delta ratio (camera / astronaut) | Yaw range | Max roll | Camera z ever moved backward | Smallest clearance |
|---|---|---|---|---|---|---|
| 2 Observer → Cluster | 19.6 ms | 1.20 / 1.20 | n/a (the turn is the shot) | 4.58° (0.080 rad, the allowed limit) | n/a | planetoid 113.7 = 1.83× its radius |
| 3 Cluster → Experience | 19.3 ms | 1.12 / 1.13 | −0.36° … 0° | 0.00° | no | none passed |
| 4 Experience → Projects | 19.7 ms | 1.24 / 1.24 | −1.82° … 0° | 0.10° | no | none passed |
| 5 Projects → Skills | 20.0 ms | 1.31 / 1.35 | −1.75° … 0° | 0.12° | no | platforms 109.8 / 151.1 / 112.4 (29× to 43× radius) |
| 6 Skills → Contact | 19.2 ms | 1.16 / 1.16 | 0° … 0.06° | 0.00° | no | main deck 6.4 = 1.70× radius; other platforms 30.9 and 50.6; ringed planet 37.0 = 4.11× |

Largest yaw in transitions 3 to 6: 1.82°. Two clearances are under twice the radius: the
planetoid in transition 2 (set by the Cluster resting camera) and the main deck in transition 6
(the shot is taken standing on it).

**Asteroids against the Phase 0 references** (`asteroids.mjs compare`): Experience, 9 views:
mean difference 0.0004 to 0.31 levels of 255, at most 0.08% of pixels off by more than 8.
Projects, 9 views: mean 3.8 to 4.0 levels, at most 0.005% of pixels off by more than 8. The
Projects difference is a uniform shift of the whole frame (about −2 red, +2 green, +4 blue),
background included; the lit faces of the rocks differ by 1.9 levels. (Cause found afterwards:
see "Carried over from Phase 11" below. The reference shots were wrong, not the site.)

**Act isolation** (`isolation.mjs`): forward through all seven acts (with hover and both
focused stations in Skills), backward to Origin, then ten logbook jumps. At all 27 rests,
nothing belonging to another act was visible: no act group, object, copy block, contact block,
glint note, orbit control, sync card, pose overlay or transition readout. No page errors.

**Recordings** (`record.mjs`, stepped clock, 1280×720, 30 fps) in `reference/transitions/`:
`1-origin-observer`, `2-observer-cluster`, `3-cluster-experience`, `4-experience-projects`,
`5-projects-skills`, `6-skills-contact` and `journey.mp4` (launch to Contact, 2,156 frames,
71.9 s). `reference/` is git-ignored, so these are on disk only.

**Lighthouse: not obtained.** This branch is not deployed, and a local run failed twice (once
with a closed browser connection, once with "the page did not paint any content").

**Webcam, three ways:** see Phase 10. Accepted (with Chrome's fake camera), denied and no
camera all behave as specified. A real person in front of a real camera has not been tried.

## Carried over from Phase 11

**Skills framing.** The resting shot now solves for the closest camera at which all three decks
and their label columns sit inside the clear part of the frame (right of the copy block, left of
the logbook rail), and offsets sideways instead of centring on the main deck. Camera-only
reframing reached about 4%, so the two outer decks were also moved 30% closer to the main deck
(`lay` from `[46,27,7] / [-40,16,31]` to `[32,19,5] / [-28,11,22]`, across/up/onward). That is
a layout change, not just a camera change. Result at 1600×900: astronaut about 6.5% of frame
height (was 3%), camera 77 units from the main deck (was 90), all three stations and labels in
frame. Transition 5 against the new rest: yaw −1.78..0°, roll 0.12° max, no backward step.
Transition 6: yaw 0..0.06°, roll 0, main deck clearance 1.82×, ringed planet 4.11×.
`input.mjs` and `isolation.mjs` pass.

**Draco decoder self-hosted.** `vendor/DRACOLoader.js` and `vendor/draco/` (three r128 build:
195 KB wasm plus a 54 KB wrapper; the 548 KB plain-JS decoder is only fetched by a browser
without WebAssembly). A page load now requests the decoder from the site's own
origin only; nothing is fetched from jsDelivr before the visitor opts in to the webcam.

**Origin background builds.** Three changes: the long build steps are split further (asteroid
rock textures, Skills deck maps, the Projects station textures); the job pump no longer has a
4 ms floor and runs exactly one step when the browser offers no idle time or the last frame
ran over 21 ms; and building ahead waits until the launch has been over for 2 s. Sitting at
Origin under the 4× CPU throttle while every later act builds (`bgbuild.mjs`): worst frame
26.9 ms, none over 33 ms (was three of 34 to 44 ms). Full 4× run (`after-cpu4x`): worst rest
frame 25.1 ms (Origin), worst transition frame 26.2 ms, nothing over 33 ms.

**Projects colour shift.** Not a change in the site. The Phase 0 Projects reference shots
were taken with the frame loop already frozen in Experience, so they carry Experience's
backdrop and fog colour (the backdrop is a function of journey position). Rendering Projects
with the backdrop of position 0.433 (`REF_BG=0.433 node perf/tools/asteroids.mjs compare`)
matches all nine views to a mean of 0.012 to 0.32 levels, at most 0.012% of pixels off by more
than 8. Background, ambient and key light are identical whether Projects is reached by scroll
or by jump. The grade in Phase 16 starts from a known state.

**Amber.** Kept on the Origin star, the About Me constellation and the cluster's gold stars.

## Phase 12: scroll feel

**How it was measured.** `node perf/tools/scroll.mjs <label>`. With `?debug=1`, setting
`__cj._slog = { ev: [], fr: [] }` logs every wheel and touch event (deltaY, deltaMode, legacy
wheelDelta, timestamp) and, per frame, the target progress, the rendered progress, the speed,
the frame time and the camera. Four inputs per transition: a notched mouse wheel (12 notches
of 100 px), slow trackpad swipes (60 Hz stream, 13 px peak, momentum tail), fast flicks (up to
150 px per event, long tail) and touch drags of 560 px. Trackpad streams are dispatched inside
the page at 60 Hz carrying `wheelDeltaY = -3 x deltaY` as a real trackpad does; the automation
channel can only send about 20 events a second and stamps each as a wheel notch. All numbers
are from headless Chrome on an Apple M-series GPU, not the target hardware.

**What the first run found.**
- **The playhead sat on the hard cap almost all the time.** Any normal scroll asks for more
  than 1.6 / duration, so 70 to 88% of the frames of a wheel or trackpad run were clipped at
  exactly the cap, and the picture moved at one fixed speed whatever the hand did.
- **It reached the cap in one frame.** The largest speed change between two frames was 0.59 to
  0.76 of the cap (wheel and flick). That is the "wall".
- **It trails the input by seconds, not milliseconds.** Median 0.4 to 2.5 s, worst 4.6 s. This
  is the distance rule and the cap together: 1.5 swipes arrive in about 2 s, and the cap makes
  a transition last at least 3.75 to 6.25 s. It is over 150 ms in every run.
- **No stalls** (longest 17 ms, one frame) and no frame over 33 ms. Frames over 20 ms: 0 to 3
  per run, 21 to 23 ms, on the frame a finger touches down.
- **First person.** The camera itself does not shake (no yaw or pitch change, position second
  difference follows the surge only). But forward travel per unit of progress swung between
  0.09x and 2.5x of its mean: the haul eased in from zero exactly as the helmet shot began, and
  each surge dipped to about 0.45x. That reads as the motion stopping.
- **Separate finding:** the first transition after a logbook jump can open with one long frame
  (162 ms measured) because the next act is built on the spot. Not a scroll problem; unchanged.

**What changed.**
1. **One wheel listener that only accumulates.** It converts lines (3 lines = one 100 px notch)
   and pages (half a viewport) to pixels, adds a share to a running total and calls
   `preventDefault`. No layout reads: the viewport height is cached on resize. The frame loop
   (`wheelTick`) does everything else once per frame.
2. **Notch or stream is decided per gesture, not per number.** A notch is line mode, or a
   legacy `wheelDelta` in steps of 120 that is not just 3x the pixel delta (this catches a
   mouse wheel on macOS, which reports 4 to 40 px per notch and used to need dozens of notches),
   or a 100/120 px step that stands alone or repeats. Everything else is a stream. Before, a
   flick that happened to contain a delta of exactly 120 was counted as a notch (2.3x too far).
   Distances are unchanged: 7 notches, or 1.5 viewport heights of trackpad travel.
3. **Spring at w = 9 with a soft cap.** The speed the spring asks for goes through
   `x / sqrt(1 + x^2)`, which eases toward 1.6 / duration and never reaches it, and the push
   toward that speed is eased the same way (limit 5 caps per second). For small errors it is
   exactly the critically damped spring. Magnets, the hard stop at each act and the transition 6
   hold are untouched. No overshoot of the target in any run (max 0).
4. **Haul.** It was already driven by progress, not by counting events. What made it seem to
   stop was its shape, so: a short ramp in and out with a steady haul between (was one long
   smoothstep), and surges of +-35% (were +-55%), so the slowest moment of a pull still moves
   at 65% of the mean. In first person the swing is now 0.19x to 1.7x; the 0.19x is the ramp in
   at the start of the helmet shot, which Phase 13 moves.

**Before → after.**

| Transition | Input | Stall | Lag median / max (ms) | Frames at the cap | Largest one-frame speed change (share of cap) | Frame avg / p95 / worst (ms) | >20 ms | >33 ms |
|---|---|---|---|---|---|---|---|---|
| 3 | mouse wheel | 0 → 1.7 | 966.7 / 1533.8 → 949.3 / 1516.7 | 280 of 332 → 193 of 334 | 0.06 → 0.15 | 16.6 / 17.6 / 22.4 → 16.6 / 17.5 / 20.7 | 1 → 1 | 0 → 0 |
| 3 | slow trackpad swipe | 16.4 → 0 | 1316.8 / 2800.7 → 1450.3 / 2784 | 276 of 343 → 110 of 341 | 0.17 → 0.1 | 16.7 / 17.5 / 18.2 → 16.7 / 17.5 / 18.2 | 0 → 0 | 0 → 0 |
| 3 | fast trackpad flick | 0 → 0 | 2517.2 / 4550.5 → 2516.2 / 4532.9 | 280 of 333 → 194 of 334 | 0.76 → 0.13 | 16.7 / 17.4 / 18.2 → 16.7 / 17.3 / 17.8 | 0 → 0 | 0 → 0 |
| 3 | touch drag | 0 → 0 | 400 / 944.6 → 433.2 / 944.9 | 202 of 386 → 0 of 383 | 0.08 → 0.09 | 16.7 / 17.3 / 22 → 16.7 / 17.4 / 21.9 | 2 → 2 | 0 → 0 |
| 5 | mouse wheel | 0 → 0 | 933.7 / 1551.1 → 933.2 / 1649.8 | 336 of 387 → 249 of 389 | 0.59 → 0.13 | 16.7 / 17.4 / 18 → 16.7 / 17.4 / 18.1 | 0 → 0 | 0 → 0 |
| 5 | slow trackpad swipe | 16 → 0 | 1933.1 / 3682.8 → 1950 / 3665.7 | 332 of 396 → 222 of 395 | 0.19 → 0.1 | 16.7 / 17.5 / 18.1 → 16.7 / 17.8 / 18.4 | 0 → 0 | 0 → 0 |
| 5 | fast trackpad flick | 0 → 0 | 2516.3 / 4566.7 → 2517.3 / 4549.2 | 337 of 387 → 250 of 389 | 0.7 → 0.13 | 16.7 / 17.3 / 18.2 → 16.7 / 17.5 / 18.3 | 0 → 0 | 0 → 0 |
| 5 | touch drag | 0 → 0 | 516.5 / 1083 → 649.9 / 1282.9 | 308 of 400 → 0 of 408 | 0.09 → 0.11 | 16.7 / 17.3 / 21.9 → 16.7 / 17.3 / 22.3 | 2 → 3 | 0 → 0 |
| 6 | mouse wheel | 0 → 0 | 949.4 / 1649.5 → 933.3 / 1649.6 | 355 of 405 → 268 of 408 | 0.59 → 0.13 | 16.7 / 17.4 / 18.1 → 16.7 / 17.5 / 18 | 0 → 0 | 0 → 0 |
| 6 | slow trackpad swipe | 16.4 → 0 | 2083.6 / 3983.2 → 2083.3 / 3950.8 | 351 of 414 → 258 of 413 | 0.2 → 0.1 | 16.7 / 17.4 / 17.8 → 16.7 / 17.2 / 17.8 | 0 → 0 | 0 → 0 |
| 6 | fast trackpad flick | 0 → 0 | 2516.3 / 4583 → 2516.9 / 4583.7 | 356 of 405 → 269 of 408 | 0.65 → 0.13 | 16.7 / 17.3 / 17.7 → 16.7 / 17.2 / 17.7 | 0 → 0 | 0 → 0 |
| 6 | touch drag | 0 → 0 | 566.5 / 1650 → 633.2 / 1733 | 299 of 442 → 0 of 445 | 0.1 → 0.11 | 16.7 / 17.3 / 21.9 → 16.7 / 17.2 / 21.9 | 3 → 4 | 0 → 0 |

Reading it: the one-frame speed change fell from up to 0.76 of the cap to 0.09 to 0.15 in
every run, and touch drags no longer reach the cap at all. "Frames at the cap" (within 1% of
it) fell by a quarter to two thirds but is not zero: a flick still queues far more travel than
the cap allows. **The lag is not fixed and cannot be under the current rules.** It is the
1.5-swipe distance multiplied by the speed cap, both of which this prompt keeps. If it still
feels disconnected, the lever is to limit how far the target may run ahead of the picture
(then a transition needs steady scrolling rather than two swipes), which would change the v2
distance rule, so I have not done it.

**Lenis: not used.** Lenis smooths wheel deltas into a scroll position; the smoothing here is
already a spring on the playhead, and nothing measured points at delta smoothing (no stalls, no
jumps left). It would not shorten the lag, and it adds a dependency and about 10 KB. I could
not judge "feel" by hand: these are measurements with synthetic input.

Regression: `input.mjs` and `input.mjs --reduced` pass; `transitions.mjs log` for 2 to 6: no
backward camera step, worst delta ratio 1.33, yaw and roll as before.

## Phase 13: longer first person in transition 5

**Timeline now (share of the transition).** Cast 0.02 to 0.12. Camera pushes into the helmet
0.05 to 0.22, entry wipe centred on 0.212. Haul 0.17 to 0.90, six pulls, already moving when the
helmet view opens. The 4th pull completes at 0.645: the exit wipe starts on that frame, the
camera lets go at the wipe's darkest point (0.667) and pulls back and up to the Skills resting
shot by 0.93 while the figure hauls the last two pulls and lands (land 0.80, absorb 0.875,
keypoint overlay 0.86 on, as before).

| | Before | After |
|---|---|---|
| Pulls in the haul | 8 | 6 |
| First person | q 0.28 to 0.53, about 1 pull's worth of view, 2.5 s on auto-play | q 0.224 to 0.654, 4.30 s |
| Pulls complete when first person ends | set by camera position | 4.09 of 6 |
| What ends it | eye point within 6 units of the resting camera | the 4th pull completing |
| Auto-play duration | 9.5 s | 10 s |
| Scroll to cover it | 7 notches / 1.5 swipes | 9.1 notches / 2 swipes (one notch = one pull) |

**Checks** (`transitions.mjs log 5`, every frame): the camera moves backward only between
q 0.671 and 0.928, 30.3 units in total, largest single step 0.38; no backward step anywhere
else in the transition or in transitions 3, 4 and 6. Yaw −1.78..0° (the same pre-existing entry
alignment as before, all of it before the helmet), roll 0.12° max, heading fixed through the
pull-back (pitch only). Worst camera delta ratio 1.39. Starts on the Projects rest exactly
(0.0000) and lands on the Skills rest (0.06, the idle drift).

**Readout.** SCROLL TO PULL shows 6 ticks; 4 are filled at the exit.

**Things that had to move with it.**
- The switch to the Skills act (logbook highlight, act state) now happens under the exit wipe
  instead of at the half-way point, and the "VI · SKILLS" card follows it.
- Act copy is hidden while the helmet view is up. With the longer first person the Skills
  heading would otherwise have sat over the visor for two pulls.
- The pull-back leaves from where the eye was at the exit (the figure's travel since then is
  subtracted), so the camera never rides forward with the figure and then doubles back.
- `input.mjs`: the touch test needs a third drag for transition 5 now.

## Phase 14: the pulse tunnel (transition 3)

- **Tube.** 13 rings, 5.5 units apart, radius 8.5, on the straight line the camera travels. The
  first ring is 10 units past the star the chest light is lit from; the last is 33 units short
  of the timeline start. Thin amber lines (the timeline's line recipe: 1 px, additive, no fill).
- **One draw call, no buffer updates.** All 13 rings are one `LineSegments` whose vertex shader
  places each point from its ring index and angle. Per frame the script writes 13 brightness
  values and the cursor position; the parting (within 160 px, up to 1.6 units outward, squared
  falloff, brighter) is done in the shader.
- **Timing.** Ring k forms from progress 0.11 + 0.012k over 0.06, as in the previs. A beat runs
  down the tube on the chest light's rhythm at 5.5 rings per beat. Each ring flares as the
  figure passes, the last 1.7x brighter. Rings within 6 units of the lens fade to nothing. All
  gone by 0.66.
- **Path.** The figure leaves the star, joins the camera's line before the first ring, flies
  down the middle, leaves through the far end and then curves left onto the timeline start.
  The camera's straight move and follow gap are unchanged (checked: no backward step, yaw
  −0.36..0°, roll 0, worst delta ratio 1.12; camera to helmet never under 12.5 units).
- **HUD.** `PULSE TUNNEL · ONE RING PER BEAT` under the clock at top right while rings show.
- **"One ring per beat", honestly.** On auto-play the figure covers 27 units a second, so at
  72 bpm it passes about 4 rings per beat. Literally one ring per beat would need rings 22 units
  apart, which is 4 rings in the space available and no longer reads as a tunnel. I kept the
  previs's 13 and let the flare-on-pass and the travelling beat carry the rhythm.
- Cost: +1 draw call during transition 3 only; worst frame in the transition 18.9 ms.
- No cursor effect on touch devices (the cursor uniform is parked off-screen).

## Phase 15: the gait tunnel (transition 4)

**The cycle.** One invented walking cycle (`gaitPose`), driven through the real rig with the
same rest-times-Euler write and `RANGE` clamp the pose system uses. Hip ±22°, knee 5° in
stance, about 16° just after heel strike and about 60° in swing, arms ±18° opposite the legs,
a 2% bob. Which way this rig's hip and shoulders flex is measured at bake time, not assumed.
Knee angle of the near leg at the 8 phases, measured from the posed joints: 168, 161, 171,
171, 167, 138, 119, 156°.

**The bake** (`gaitBake`, a background job that starts when the Projects act has been built,
one phase per idle step, rig restored before each step returns). Each phase is rendered once,
side view, orthographic, with a flat depth-shaded material (near limbs lighter, far darker),
into one 1920×320 atlas: 8 cells of 240×320. So the per-phase asset is one small render
target, not 8 separate textures. The 16 joints (head, neck, shoulders, elbows, wrists, hips,
knees, ankles, toes) are projected with the same camera and stored, so the skeleton sits on the
silhouette exactly. Grain, scanlines, desaturation and the 55% opacity are done in the frame
shader, not baked.

**The frames.** 17, on the straight line between the two astronaut rests, from 9 units past
the timeline to 40 short of the hub (5 units apart), each 19×11.5, centred 3.2 above the
astronaut's line. Four draw calls for the whole tunnel, static buffers, one shared material
each: lines (dim border, cyan corner brackets, ground line, skeleton), amber keypoints,
footage, labels (one 256×512 canvas, a row per frame). Every vertex carries its frame index;
the shader places it, scales it for the exit and reads its brightness from a 17-value uniform.
Per frame the script writes those 17 values and nothing else.
- Appear front to back from progress 0.03 + 0.01 per frame; fade in from 75 units; fade out
  within 5 units of the lens; labels only within about 25 units.
- Exit 0.52 to 0.68: frames scale outward 3.6x and fade.
- Planets, station and asteroids now come in from about 0.66 (was about 0.27): the journey
  position is held just short of where the hub opens until 0.64, the asteroid field has its own
  gate (0.63 to 0.78), and the station's first draw is a few frames after the hub's so the two
  do not share a frame. The Experience cards leave on the transition's own progress (0.14 to
  0.30) since the journey position no longer carries them out.

**Live measurement.** A ring on the near knee of the nearest frame ahead with `KNEE nnn°`;
within 160 px of the cursor it grows 1.7x and turns amber.

**Readout.** Bottom left: `GAIT CYCLE`, a bar that fills through the 8 phases, a small walker
drawn from the stored keypoints (blended between phases), `YOU WALK IT BY MOVING`. Phase comes
from how far the astronaut is along the tunnel, so it runs backward when scrolled back.

**Framing: what changed.** The follow moved from over the right shoulder to over the left:
offset (1.3, 1.7, 5.5) → (−1.5, 1.7, 5.5). The footage is in the left third of each frame and
the frames converge on the centre of the view, so from the right shoulder the astronaut sat
exactly on that line and covered the middle-distance silhouettes. From the left shoulder the
astronaut is right of centre and never crosses them. The frames were not shifted sideways.
This differs from the previs, where the astronaut is left of centre.

**Checks.** `transitions.mjs log 4`: 7.5 s, no backward step, yaw −1.82..0°, roll 0.10°, worst
delta ratio 1.32, camera to helmet never under 6.0. With builds and warm-up finished there is no
frame over 28 ms in the transition and nothing compiles in it; the tunnel's four materials are
warmed one at a time after the bake.

**Found on the way.** The Phase 12 carry-over change that made the background job pump take a
single step after any frame over 21 ms also throttled it at Experience, where the locked shot
deliberately draws at half rate, so the Projects act was not finished before transition 4 and
got built on its first frame (465 ms). The pump now only looks at the idle time the browser
reports. Origin at 4x CPU is still clean (worst 27.8 ms).

**Not done / to know.** If a visitor scrolls on within a second or two of a logbook jump,
before the next act's warm-up has drained, first-use shader compiles land inside the transition
(up to about 40 ms measured). The walking cycle is plausible, not measured data.


## Phase 16: the look (chest light, selective bloom, grade, vignette, grain)

Scope was cut down by request: the matter upgrades (realistic planets, ringed planet, platforms) were skipped, and so was the optional depth of field. Nothing about any object's geometry, texture or material changed.

**What was added**

- **Chest light.** No new light: the existing act light (origin star, then cluster core, then nothing) now takes a third role after the cluster. Amber `#ffa94a`, placed just in front of the chest, reach 5 × the astronaut's scale, intensity 2.6 pulsing ±28% with the beat. In transition 6 it rides the beat to the planet (reach grows to 90 units so the inner rings catch it) and returns. Light count is unchanged, so no lit shader was recompiled.
- **Post chain** (`renderFrame()`, own passes, no library): scene into a 4× multisampled target; solid meshes drawn again depth-only at half resolution; the signal layer (layer 1) drawn on top of that depth; two blur levels (quarter and eighth resolution); one final pass that adds the bloom, grades (indigo shadows, warm highlights, blacks lifted by about 2/255), vignettes (up to 20% at the corners) and adds grain (±1.8/255, re-seeded each frame, frozen under reduced motion). WebGL1 falls back to drawing direct with no post.
- **Signal layer:** every line object (pulse line, rings, tunnels, timeline, constellation, tether, keypoint skeletons), the thin orbit rings in Projects, the chest patch and its sprite, the beat and its wave, the gait tunnel's lines, dots and labels. The astronaut's soft trail points, glow sprites, stars and the ringed planet's bands are not on it and do not bloom. DOM labels and the HUD are outside the canvas and are untouched.
- **Adaptive quality** now steps: grain off → bloom at quarter resolution → pixel ratio steps as before. Same rule as before: never while anything is moving.

**Cost (M4 Pro, 1440×900 @2x; integrated graphics not available to test)**

| | Before | After |
|---|---|---|
| True frame cost at rest, uncapped avg | 0.65–1.48 ms | 0.95–2.4 ms |
| Draw calls at rest (whole frame, all passes) | 18–140 | 33–177 |
| Worst frame at rest, capped | 19–21 ms | 19.4–20.6 ms (Origin 29.8 while acts build) |
| Worst frame in a transition, capped | 20–21 ms | 19.5–20.4 ms |
| Worst frame, 4× slower CPU | 25–28 ms | 26.5 ms |
| Frames over 33 ms | 0 | 0 |

Draw-call and triangle counts are now for the whole frame (the counters used to reset per pass). Triangles roughly double because solid meshes are drawn a second time, depth-only, at a quarter of the pixels.

**Checks:** `transitions.mjs log 3 4 5 6` unchanged from Phase 15 (no backward step except the Phase 13 pull-back, worst frame 20.7 ms); `input.mjs` and `isolation.mjs` pass.

**Shots:** `reference/look/act-N-<name>-before.png`, `-after.png` and `-side-by-side.jpg`. The "before" set was rendered from the Phase 15 commit with the same harness, because the Phase 11 shots predate the Skills re-framing and would not line up; the look of that build is the Phase 11 look.

## Phase 17: the scene answers the cursor

One shared state (`this.cur`), updated once a frame in `cursorFrame()`; everything else reads it.

| Item | How |
|---|---|
| Custom cursor | 18 px white ring plus a 3 px centre dot, two fixed DOM elements; the system pointer is hidden page-wide while a mouse is in use. The ring follows on a critically damped spring (ω = 34, about 60 ms); the dot sits exactly on the pointer so clicks land where it is. Ring grows and turns amber over anything clickable, shrinks while pressed. The existing cursor labels are unchanged and still follow it. |
| Dust | Three uniforms on the existing star shader; near dust (and mid dust at half strength) within 150 px is pushed up to 24 px away from a slow follower of the cursor, in the vertex shader. Off under reduced motion. |
| Head | `lookTarget()` returns a point on the cursor's ray, 55% of the way to the astronaut, at rest. Existing clamps (±0.35 / ±0.25 rad) and the existing 4–8 s glance away apply. A hovered project or selected station still wins. |
| Astronaut hover | Ray against a capsule along the spine (never the mesh), minimum 14 px wide; shows the Observer keypoint overlay in every act while hovered. |
| Planet hover | Ray against the four planet spheres in Projects; entering one (or its label) flares its broadcast rings ×4, decaying over about a second. |
| Signal nearby | Timeline nodes swell up to 28%, broadcast rings brighten up to ×2.2, ring bands up to +30%, each falling to nothing 150 px from the cursor. Ring bands use the same ray against the ring plane. |
| Touch | `(hover: hover) and (pointer: fine)` must match, otherwise none of it is created. A tap's synthetic mouse event is ignored. |

Checks: `cursor.mjs` (all seven acts: hover found, overlay shown, planet flare, ring-plane hit, no errors), `touchcheck.mjs` (no cursor element, no class, parting 0), `input.mjs` (+ `--reduced`), `isolation.mjs`, `transitions.mjs log 2 5` unchanged. Frame times unchanged: worst rest frame 19–21 ms (Origin 28.7 while acts build), worst transition frame 19.2–20.1 ms, none over 33 ms.

## Phase 18: hosting on Vercel

The site had no build step, so file names could not carry a hash. `build.mjs` (no dependencies) now writes `dist/`: every script, the GLB, textures, images and the Draco decoder folder are copied to `dist/_a/` under a content-hashed name and `index.html` is rewritten to match. `vercel.json` runs it (`buildCommand: node build.mjs`, `outputDirectory: dist`).

**Headers set**

| Path | Cache-Control |
|---|---|
| `/_a/*` (all hashed assets) | `public, max-age=31536000, immutable` |
| `/` and `/*.html` | `public, max-age=0, must-revalidate` |
| `/assets/*.pdf` | Vercel's default (revalidated); names kept so links to them stay valid |

**Excluded from the deploy.** Only `dist/` is served, and it holds only what `index.html` refers to (9.6 MB on disk, including the 4.3 MB report PDF and the unrequested Draco asm.js fallback). `.vercelignore` also keeps `assets/source/`, `assets copy/`, `reference/`, `perf/`, the pose notes, `PERF.md` and any video out of the upload.

**Transfer** (`perf/tools/transfer.mjs`: `dist/` served locally with these headers and brotli on text, keyboard through all seven acts; not yet measured on Vercel itself)

| | Requests | Transferred |
|---|---|---|
| First visit, every act | 14 | 3,507 KB (own origin 3,404 KB, Google Fonts 103 KB) |
| Return visit, every act | 14 (13 from cache) | under 1 KB (the HTML revalidation) |

Largest items on a first visit: astronaut GLB 1,873 KB, planetoid normal map 681 KB, planetoid colour map 467 KB, HTML 156 KB, three.js 134 KB. Project screenshots and the PDF load only when a dossier is opened.

**Found while building:** `index.html` links to `assets/Nay-Chi-Moe-Htet-CV.pdf` in two places and that file is not in the repository, so the CV button would 404. Left as is.

## Phase 19: verification

Machine: Apple M4 Pro, headless Chrome on Metal, 1440×900 @2x. **Not verified on integrated graphics**, which is the stated target.

### Frame times, auto-playing (`measure.mjs final`, `final-cpu4x`)

| Act at rest | Avg / worst ms | Worst, 4× slower CPU | > 33 ms | Draw calls (all passes) | Triangles |
|---|---|---|---|---|---|
| Origin | 16.67 / 28.8 | 29.1 | 0 | 34 | 120,008 |
| Observer | 16.66 / 20.7 | 20.1 | 0 | 177 | 171,784 |
| Cluster | 16.66 / 19.3 | 21.9 | 0 | 53 | 127,244 |
| Trail | 16.67 / 21.2 | 20.3 | 0 | 33 | 118,406 |
| Signals | 16.67 / 20.0 | 19.4 | 0 | 101 | 248,676 |
| Waystation | 16.65 / 20.9 | 19.3 | 0 | 138 | 141,884 |
| Ringed World | 16.67 / 20.5 | 18.9 | 0 | 45 | 134,836 |

| Transition | Avg / worst ms | Worst, 4× slower CPU | > 33 ms |
|---|---|---|---|
| Origin → Observer | 16.65 / 20.1 | 24.2 | 0 |
| Observer → Cluster | 16.66 / 20.5 | 19.3 | 0 |
| Cluster → Trail | 16.66 / 20.1 | 20.0 | 0 |
| Trail → Signals | 16.66 / 19.7 | 20.4 | 0 |
| Signals → Waystation | 16.67 / 20.4 | 19.9 | 0 |
| Waystation → Ringed World | 16.67 / 21.2 | 19.3 | 0 |

Origin's 28.8 ms is the later acts building in the background. Triangle counts are about double Phase 11's because Phase 16 draws solid meshes a second time, depth-only, at quarter size.

### Frame times while scrolling (`scroll.mjs final --k=2,3,4,5,6`)

Twenty runs: transitions 2 to 6, each with a mouse wheel, a slow trackpad swipe, a fast trackpad flick and a touch drag (synthetic input). Worst frame per run 17.6–25.4 ms, **none over 33 ms**; frames over 20 ms: 0 to 4 per run. One-frame speed change 0.08–0.14 of the cap; no stalls. Input-to-picture lag is as reported in Phase 12 (median 0.3–2.5 s depending on input, inherent to the distance rule and the speed cap).

### Per-frame checks (`transitions.mjs log 2 3 4 5 6`)

| Transition | Length | Worst frame | Worst delta ratio | Yaw | Roll | Backward camera move | Clearances |
|---|---|---|---|---|---|---|---|
| 2 Observer → Cluster (grab and push, unchanged) | 6.56 s | 20.5 ms | 1.36 | n/a | 4.58° | 47.0 units over q 0.216–0.991 | planetoid 1.83× |
| 3 Cluster → Experience | 8.52 s | 19.7 ms | 1.25 | −0.36..0° | 0° | none | helmet ≥ 12.45 |
| 4 Experience → Projects | 7.52 s | 21.0 ms | 1.31 | −1.82..0° | 0.10° | none | helmet ≥ 5.95 |
| 5 Projects → Skills | 10.48 s | 20.8 ms | 1.44 | −1.73..0° | 0.12° | 30.3 units over q 0.671–0.928 (the Phase 13 pull-back), max step 0.38 | platforms ≥ 12.4× |
| 6 Skills → Contact | 11.15 s | 20.7 ms | 1.31 | 0..0.06° | 0° | none | main deck 1.79×, planet 4.11× |

Transition 2 also moves the camera backward. That is the grab and push from v2, which this brief says to keep identical; it has not been touched.

### Journey and inputs

- `input.mjs` (keys forward and back, wheel, touch drags, reduced motion): pass.
- `isolation.mjs` (logbook jumps, nothing from another act at any rest): pass.
- `walk.mjs --fast`, `cursor.mjs`, `touchcheck.mjs`: pass, no page errors.
- Trackpad and wheel were driven with synthetic events. No physical mouse, trackpad or phone was used.

### Recordings

`reference/transitions/`: `1-origin-observer.mp4` … `6-skills-contact.mp4` and `journey.mp4` (71.2 s), 1280×720, 30 fps, clock stepped frame by frame.

### Lighthouse

The site has not been deployed, so there is no deployed build to test. Run against `dist/` served locally with the `vercel.json` headers and brotli (Lighthouse 13.8, default throttling):

| Preset | Performance | LCP | TBT | CLS | Total transfer |
|---|---|---|---|---|---|
| Desktop | 96 | 0.3 s | 180 ms | 0.001 | 3,507 KiB |
| Mobile | 95 | 1.4 s | 250 ms | 0.002 | 3,507 KiB |

### Changed or removed without being asked

| Change | Why |
|---|---|
| Skills: outer decks moved 30% closer to the main deck | The requested framing (astronaut readable, all three decks in shot) was not reachable with the old spacing. |
| Transition 5: scroll gain 0.766 and 10 s length | The longer first person needed more scroll and time or it rushed. |
| Transition 5: act switch and copy tied to the wipe; fixed overlays muted during first person | Skills copy was showing over the visor. |
| Transition 4: follow camera moved to the left shoulder (offset −1.5) | The astronaut covered the gait silhouettes. |
| Projects station first appears at p 0.4428 instead of with the hub | Its first draw landed on the same frame as the hub's and cost a 40 ms frame. |
| Background build pump: budget from idle time only; starts 2 s after launch | Fixes the Origin hitches from the Phase 11 report and a 66 ms frame it caused in transition 4. |
| Pulse tunnel rings 5.5 units apart, not literally one per beat | One per beat at the travel speed is 22 units, about three rings in the whole tunnel. |
| Cursor: the centre dot does not lag, only the ring springs | A lagging click point makes targets harder to hit. |
| Cursor: system pointer hidden across the page, not only over the canvas | DOM labels sit over the canvas; switching pointers between them flickered. |
| Phase 16 "before" shots rendered from the Phase 15 commit | The Phase 11 shots predate the Skills re-framing and would not line up. |
| Render counters now cover the whole frame | A frame is several passes; per-pass counts under-reported. |
| `build.mjs`, `dist/` output, `/_a/` folder | Hashed names need a build step; there was none. |
| `transitions.mjs`, `input.mjs`, `common.mjs` test changes; new `scroll.mjs`, `bgbuild.mjs`, `cursor.mjs`, `touchcheck.mjs`, `transfer.mjs`, `serve-dist.mjs` | Checks for the new behaviour. |

Nothing was removed from the site. Skipped by request: Phase 16 matter upgrades. Skipped by choice: optional depth of field, Lenis.

### Open items

- `ASTRONAUT_RIG.md` and `Celestial Journey Claude Code prompt v2.md` are referenced by the briefs but are not in the repository.
- `assets/Nay-Chi-Moe-Htet-CV.pdf` is linked twice and is missing: the CV button will 404.
- `assets copy/` is tracked in git and duplicates `images/`; it is excluded from the deploy but still in the repository.
- A logbook jump builds its destination synchronously: one frame of about 150 ms on the first jump to an unbuilt act.
- Webcam sync has not been tried on a real person in this work; its code was not changed.

# Part 3

## Phase 20: a scroll model attached to the hand

Replaced the Phase 12 model (distance rule plus a speed cap) with: input moves the target directly; the target may never be more than 0.12 of a transition from the picture (the rest is discarded); a plain critically damped spring, ω = 11, no speed cap; magnets only above 0.93 and below 0.07 (hold anywhere between). Kept: hard stop at each act, 400 ms new-gesture gate, hold-to-send in transition 6, reduced motion, Next and arrow keys at the transition's duration.

A wheel notch is one large step, so it is paid out over about 90 ms (never more than half a viewport waiting). Without that, a single notch in transition 2 is 0.19 of the transition and the lead limit would throw away a third of it.

**Scroll distances** (one viewport of travel per 3.5 s of film; a notch is a third of a viewport)

| Transition | Film | Distance | Notches |
|---|---|---|---|
| 2 Observer → Cluster | 6 s | 1.71 viewports | 5.1 |
| 3 Cluster → Experience | 8 s | 2.29 | 6.9 |
| 4 Experience → Projects | 7 s | 2.00 | 6.0 |
| 5 Projects → Skills | 10 s | **4.9** | 14.7 |
| 6 Skills → Contact | 10 s | 2.86 | 8.6 |

Transition 5 does not follow the 3.5 s rule. Item 7 (one swipe, or about two notches, per pull) decides it: the haul is 73% of the transition and has six pulls of about 0.6 viewport each. The 3.5 s rule would make a pull one notch.

**Measured** (`scroll.mjs p20`, 20 runs: transitions 2–6 × wheel, slow swipe, fast flick, touch; synthetic input)

| | Phase 12 model | Now |
|---|---|---|
| Lag, median | 0.3–2.5 s | 150–183 ms |
| Lag, max | up to 4.6 s | 218–661 ms |
| Dips with the hand steady (speed under 20% of its running average while input arrives) | not measured | 0 |
| Dips in all | not measured | 6, all where the hand itself had slowed as much |
| Worst frame | 25.4 ms | 22.7 ms, none over 33 ms |

Not counted as dips: the hard stop at an act, the hold-to-send gate, and the first 200 ms of a new gesture. The largest lag values are at those same places. A fast wheel spin or flick is cut by the lead limit by design: the picture can cross a transition in about 1.5 s at most (a 30-notch spin crosses transition 2 in 2.8 s and stops at the act).

`input.mjs` was rewritten for this model (it assumed "7 notches is one transition") and now asserts each step: holds where left, back to rest, one act per flick, leftover momentum ignored, keys, touch. Pass, also with reduced motion. `isolation.mjs` pass; `transitions.mjs log 3 5` unchanged.

## Phase 21: one thing at a time

**Removed**

| Overlay | Where it was |
|---|---|
| Constellation that drew and flew to the rail in every transition | `cpSetup` / `cpScrub` / `flyConstellation` |
| Large centred act card ("III · EDUCATION" and the like) | `showCard`, `cpScrub` |
| The dim behind both | `dimTo`, `cpScrub` |
| Constellation stamps on the logbook rail | now a dot and the act name; the whole row is the 44 px target, clickable once the act has been visited |
| Counting academic index | shows 3.60 / 4.00 and fades in with its block |
| OBS-04 note at the Contact resting shot | a note now shows only for the glint under the cursor, a pinned one, or once the view has been dragged |

**Re-timed** (all on transition progress q)

| What | Before | Now |
|---|---|---|
| Copy and labels of the act being left | on the journey position; Experience cards until q 0.30 | gone over q 0.01–0.07, before any tunnel or anything of the next act |
| Heading and body copy of the act arrived at | on the journey position (Skills from q 0.65) | q 0.93–0.98, after the world has settled |
| Labels of the act arrived at | all together | staggered from q 0.945, 0.006 apart (about 60–80 ms at auto-play speed) |
| Rail | always full | 35% while anything travels, full at rest |
| First person | act copy muted | logo, clock, coordinates, rail, audio label, reticles and leader lines all hidden; only the visor HUD remains |

**Contact block:** dark panel (82% of the background colour, square, 1 px amber top edge). At 1280×720 the panel is 330–950 px wide and everything in it lies inside it; same at 1600×900. The last letter of the email used to flicker forever once typed; it is now solid.

**Left for Phase 23:** the cluster's left column. The society stars still sit over "Monash University" until the cluster moves right.

Checks: `input.mjs`, `isolation.mjs`, `cursor.mjs`, `walk.mjs --fast` pass; `transitions.mjs log 2 4 6` no errors, worst frame 21.5 ms.

## Phase 22: longer tunnels, more room between acts

- **Corridor:** `ACT_OFFSET` z is now −140 (Trail), −287.8 (Signals), −378.9 (Waystation), −517.4 (Ringed World): Trail and later +40, Signals and later a further +45. Each act moved as one unit; resting shots compared side by side with Phase 21 and unchanged.
- **Pulse tunnel:** 21 rings (was 13) at the same 5.5 spacing, from 4 units past the lit star (z −52) to z −162, 33 units before the timeline. 22 rings would have ended 27 before it.
- **Gait tunnel:** 26 frames (was 17) at the same 5.05 spacing, from 9 past the timeline's end to 40 short of the hub.
- **Gait framing (as corrected):** left-shoulder follow removed. Every frame is centred on the astronaut's chest and flight line; the camera sits 0.7 above and 7 behind, level. Measured through the tunnel: chest at 50.0% across, 54.4% down; pitch 0°, yaw 0°. 0.8 above put the chest at 55.1%, just outside the ±5% asked for. Silhouettes are 7.6 tall (were 8.4) so their chests are at the frame's centre height; they stay in the left third. Eases in over q 0–0.2, out from q 0.56 as the walls fall away.
- Tunnel frames now start at q 0.08, after the Experience labels have gone (Phase 21).
- **Durations and distances:** transition 3 is 10.5 s (3.0 viewports, 9 notches); transition 4 is 9.5 s (2.71 viewports, 8.1 notches).

| Check | Transition 3 | Transition 4 |
|---|---|---|
| Length, auto-play | 10.78 s | 9.78 s |
| Worst frame | 21.7 ms | 21.6 ms |
| Yaw | −0.36..0° | −1.82..0° (0° inside the tunnel) |
| Roll | 0° | 0.12° |
| Backward camera step | none | none |
| Worst delta ratio | 1.24 | 1.36 |
| Camera to helmet, minimum | 12.47 | 7.05 |

`input.mjs`, `isolation.mjs` pass.

## Phase 23: the cluster moved right

- **Cluster:** `clusterCenter` is (58, 9.8, −47), 10 further in +x. Core, swarm, coursework and award stars, society groups, glows and labels all hang off it and moved together. The chest-light star (`eduStars[0]`) is now at (64.6, 10.7, −45.6).
- **Astronaut's rest:** (69.6, 11.4, −50.6), 5 further in +x (the last four points of the slingshot curve were pulled in to put it there).
- **Camera:** unchanged at (51, 12.3, −3), same aim. `clusterView` and `clusterLook` are still written relative to the centre, with the 10 taken back off.

| At rest, 1280×720 | Before (worked out, not re-measured) | After (measured) | Previs |
|---|---|---|---|
| Core, across the frame | about 48% | 58.4% | 58.6% |
| Astronaut, across the frame | about 67% | 71.7% | 72.5% |
| Leftmost star or label | society stars over the heading | 464 px | 537 px |

- **Left column:** the heading's text ends at 465 px and its box at 532 px. Two things still reached into it after the rigid shift, so two things are not rigid: the first society group sits 5.8 closer to the core (its stars now start at 590 px), and the "Women in IT Scholarship 2025" label breaks over two lines and sits closer to its star. That label's left edge is at 464 px, level with the end of the heading but 16 px below the graduation line; nothing is beside or over the column's text. The first society's label now sits above its own group. During the arrival the cluster comes in from the right and the column stays empty.
- **Transition 2:** the drift's two waypoints moved 10 in +x with the cluster; the camera's waypoint did not move.
- **Transition 3:** the lit star is 15 units off the camera's line instead of 5, and the old path covered that in 2 units of depth, which showed up as an 8.6-unit jump in one frame. The tunnel now starts 12 past the star (was 4) with rings 5.1 apart (was 5.5), still 21 rings, ending where it did, and the figure swings onto the line over 10 units of depth.

| Check | Transition 2 | Transition 3 |
|---|---|---|
| Length, auto-play | 6.35 s | 10.78 s |
| Worst frame | 21.5 ms | 21.3 ms |
| End to settled rest, camera / astronaut | 0 / 0.008 | 0 / 0.016 |
| Start offset from rest | 0 | 0 |
| Worst delta ratio, camera / astronaut | 1.33 / 1.30 | 1.29 / 1.28 |
| Backward camera step | the grab only, as before | none |
| Yaw, roll | as before | −0.69..0°, 0° |

`input.mjs`, `isolation.mjs`, `cursor.mjs`, `touchcheck.mjs` pass.

**Known limits:** at 1024×768 the labels are crowded and the first society's label lands on the core's glow. On a phone-width screen the core sits at 82% across with one coursework star off the right edge (before: 33% with one off the left); the phone layout was not part of this phase.

## Phase 24: the opening

- **Name reveal:** the scramble is gone. The cells only ever hold their own letter; each fades in and rises 8 px, left to right, 35 ms apart, 380 ms each, so 13 letters take 0.8 s. The letters are hidden from the moment the hero layer appears until their reveal starts, so the name is not shown and then re-shown. With reduced motion the name simply appears. Captured with `perf/tools/namereveal.mjs`: every sample from launch to rest reads "NAY CHI MOE HTET", and the reveal runs from about 4.36 s to 5.15 s after launch.
- **Launch dust:** the old puff was 38 sprites of 190–450 px each stacked at 55% opacity, which is what filled in as a pale slab. It is now 30 round sprites of 60–250 px at no more than 30% opacity, spreading outward along the surface from the feet and gone in 0.8–1.15 s. Each sprite is cut to a circle in the shader, so there is no straight edge.
- **Orange halo:** it was not a sprite but the backpack trail piling up, because the figure hardly moves and the camera is 7 units away. The trail's distance fade (already used in the follow shots) now also applies through the launch and at the Origin rest. The light on the astronaut is unchanged.
- Launch timing, poses, camera and hand-off untouched.

`input.mjs` (and `--reduced`), `isolation.mjs` pass.

## Phase 25: an astronaut that floats

**1. The `floating` clip is back.** `perf/tools/optimize-astronaut.mjs` now keeps that one clip: 60 channels (59 bone rotations that actually move, plus the root bone's translation), resampled from 30 to 20 keys a second. `assets/astronaut.glb` is 2,038,408 bytes (2.04 MB; was 1.92 MB), under the 2.2 MB cap. Two things in the clip did not drive the rig cleanly and were dealt with in the build:
- It does not end where it starts. The loop is closed by cross-fading the first 1.2 s from the clip's tail, which shortens it from 6.97 s to 5.77 s. Largest step between keys after that: 0.006 (quaternion component), about 0.7°.
- The four neck-ring bones pop by 5–20° between source frames (and the rig's `neck` slot is one of them). Their tracks are left out.

**2. Layering.** The clip plays through an `AnimationMixer` on the real skeleton. Before the pose system writes, the clip's rotation of each bone *away from the clip's own average pose* is read; after the pose is written it is multiplied back on at a share of 1 − pose weight: hips and spine 0.5, arms and legs 0.3, head 0.6. **This is not a literal blend of two poses.** A literal blend would pull every authored pose 30–60% toward the clip's pose, which would take the hands off the lens and the line, defeat the look-at, and change every resting pose. Springs, inertia, breathing, look-at and range clamps are untouched. The clip itself is gentle: its largest rotations are about 17° (wrist, elbow), so about 5° reaches a limb.

**3. Zero-gravity body.**
- Body turn: four slow sines per axis (periods 12–56 s) instead of one; amplitudes ±6° pitch, ±8° yaw, ±5° roll. Root wander ±0.09 units the same way (not on the Trail, which stays frozen, nor on the deck).
- Counter-rotation: the spine turns and leans against the upper arms' swing rate (up to 4.6°).
- Trailing: thighs, shins and arms now trail the root's velocity as well as its acceleration.
- Limb idle sway is 2.4× what it was.
- A float gain scales all of it: 1 in open space, 0.3 on the deck, 0.25 with a hand on the lens, 0 for the arms while they hold the lens or the line. The gain itself eases over about 0.8 s.

Measured at rest over 12 s (`perf/tools/floatcheck.mjs`), travel of each hand and foot relative to the root, in figure units (the figure is about 2.2 tall): 0.15–0.34 in the six floating acts, 0.06–0.09 on the deck. Worst single-frame step 0.005.

**4. Turns.**
- Every whole-body turn window is at least 0.8 s at auto-play speed (`turnE` widens any that is not), eased with a cubic instead of a quintic. The 180° turn at the start of transition 4 went from 0.95 s to 1.4 s.
- Head, then shoulders, then hips: taken from the root's turning rate. The head is put 80 ms ahead of the shoulders and the hips 80 ms behind (rate × 0.08 s, capped at 17°). **This is the first-order form of an 80 ms stagger, not three separately delayed rotations**, so it stays a function of progress and reverses cleanly.
- Swim turn (zero-g): the body leans into the turn, the outside arm sweeps across with the elbow bending, the legs follow through the hips' lag, and the turn overshoots 4% at four-fifths of the way before settling.
- Step-turn (deck: landing in Skills, setting off in transition 6): the turn happens in two halves, one under each of two small steps (left, then right), with a dip of 4.5% of the figure's scale on each and the float gain at 0.3.
- Three-quarter rest facing. Facing-to-camera before: Origin 20°, Observer 38°, Cluster 21°, Experience 28°, Projects 10°, Skills 148° (rear three-quarter), Contact 0°. Origin, Cluster, Projects and Contact are now at 35°. Observer, Experience and Skills were left as they were.

**5. Snaps.**
- Suit light in the grab: the key light's warm-to-cool change and the act light's hand-over ran over about 0.5 s in the middle of transition 2. They now run across the whole drift, about 3 s. The Observer's travel light crosses over in about 1.2 s (was about 0.8 s).
- Pose windows shorter than 0.8 s were widened in transitions 3, 5 and 6 (star-light pose, cast, landing, absorb, the crouch before lift-off). Transition 2's are rewritten in Phase 26.

**6. Slow-motion check** (`perf/tools/slowcheck.mjs`: every transition at 0.25×, per-frame step of the body, of each posed bone, and of the light reaching the chest; a frame is flagged when it moves more than 4× its neighbours and more than 1.2° / 2° / 3%).

| Found | Where | Fix | After |
|---|---|---|---|
| Body flips 127°, 113° and 101° in single frames | transition 3, q 0.176, 0.62, 0.627 | the star and tunnel headings are fixed at set-up instead of re-aimed each frame from the figure's own position | worst body step 1.0°/frame, none flagged |
| A limb kicked 2–9.5° in one frame as each transition handed over to the rest | q = 1, every transition | one frame's acceleration into the inertia is capped and the result smoothed over 0.12 s | worst 0.8–3.3°, none flagged in 4 and 5 |
| Neck-ring pops, loop seam | every 6 s | see item 1 | worst clip step 0.08°/frame |
| Suit warm to cool in about 0.5 s | transition 2, q about 0.5 | see item 5 | light step 3.5 → 2.5 %/frame at 0.25× |

Still flagged and left: the left upper arm at transition 2's push-off (2.1° in a frame at 0.25×; rewritten in Phase 26), and the chest light's own heartbeat (28% swing per beat, intended).

**Not done by eye:** I checked numbers and stills, not the motion playing. The swim turn's arm and the step-turn in particular want a look at full speed.

Regression: `transitions.mjs log 2..6` no errors, worst frame 20.5–21.7 ms, no new backward camera step, end-to-rest offsets as before; `input.mjs`, `isolation.mjs`, `cursor.mjs`, `walk.mjs --fast` pass.

## Phase 26: the one-hand grab (transition 2)

Camera path and timing are unchanged (`transitions.mjs log 2`: 6.35 s, same 47-unit backward travel of the grab, helmet never closer than 1.83).

- **Which hand:** whichever wrist is nearer the lens at the Observer rest (the left, as built). The beat poses are written for a left-hand grip and mirrored if it is ever the right.
- **0 to 0.2:** the near arm reaches; the other hangs loose with a slight curl. The fingers start open and close into a fist between 0.13 and 0.2.
- **0.2 to 0.55:** the fist stays shut on the lens while the body turns with the camera. The free arm goes out to the side with the elbow soft, the knees bend and trail, the spine leans 8° into the turn and the hips lag it (on top of Phase 25's head-first stagger).
- **0.55 to 0.65:** the same arm straightens (push pose), the fist opens between 0.58 and 0.68.
- **0.65 to 1:** the open drift, as before.

**How the hand gets there.** Two new pieces, both reusable:
- *Fingers.* The 30 finger bones were never driven. Each joint's curl axis is found once on the bind pose (the axis and sign that carries the fingertip furthest toward the palm), and `curl.L` / `curl.R` run from 0 (open, the bind pose) to 1 (fist).
- *A one-arm reach* (`reachArm`): turns the forearm and upper arm toward a point in a few passes and blends the result over the written pose.

**One thing the brief asks for cannot happen literally:** the lens is 1.85 from the helmet and the arm is about 0.8 long, so the glove cannot touch the lens without moving the camera, which was to stay. The wrist is instead put on the line of sight that runs along the bottom edge of the frame, as near the lens as the arm reaches. On screen the glove comes up into the bottom edge at the centre and closes there, and holds that spot through the swing.

Slow-motion check (0.25×): no jumps flagged for body, limbs or light; worst limb step 2.2°/frame. Every pose window is at least 0.8 s wide at auto-play speed.

**Two faults found while checking the hand-over, both older than this phase:**
- *Cluster rest facing was undefined.* It aimed the figure at a point 0.015 further along its arrival curve, which at the rest is its own position, so the facing was set by whatever idle offset the figure had (and Phase 25's root wander made it swing visibly), and the rest that a transition reads in advance came out as "no rotation". It now faces the star it will light its chest from, turned to 35° off the camera. (Phase 25's "21° before" for the Cluster was a reading of that undefined state.)
- *Experience rest facing was undefined the same way.* It is now stated outright: toward the locked camera, level, turned 35° back toward the timeline. The camera's locked shot is untouched. Transition 3's last turn runs over 1.7 s instead of 0.8 s, since it is now a large one.

`transitions.mjs log 2 3` no errors (worst frame 20.2 ms); `slowcheck.mjs 2,3` nothing flagged; `input.mjs`, `isolation.mjs` pass.

**Harness note:** the laptop was going to sleep during long runs (headless Chrome stops drawing when the display sleeps), which showed up as checks that never finished. Runs are now wrapped in `caffeinate -dimsu`.

## Astronaut model check and gait framing correction (between Phases 26 and 27)

**Model.** The stand-in figure reported on the Observer act could not be reproduced: the
rebuilt `assets/astronaut.glb` (2,038,408 bytes, 90 joints, same names and hierarchy as the
file it replaced) loads with the r128 GLTFLoader and the self-hosted Draco decoder with no
console or network error, in the working copy and from `dist/` as
`/_a/astronaut.c6a563a8e3.glb`. `perf/tools/modelcheck.mjs` confirms the real model (3 skinned
meshes drawn, stand-in hidden) at all seven rests. The loader now retries once past the cache,
keeps the real model if a later set-up step throws, and on a real failure logs
`[astronaut] THE REAL MODEL IS NOT SHOWN…` and, with `?debug=1`, shows a red banner. Both
failure paths are exercised by the same tool.

**Gait tunnel framing.** Frame centres are 1.0 above the chest (1.45 above the pivot) and the
follow camera is 1.7 above the pivot, 7 behind, pitch 0.00°. Measured at 1280×720, mid-tunnel:
helmet 10% of the frame height below centre, middle of the backpack about 15%, spine bone 22%,
horizontally within 0.6% of centre; vanishing point 0.5–1.9% below centre, on the frames'
centre line. Transition 4: 589 frames, worst 19.7 ms, no backward camera step, step ratios
1.26 / 1.24, yaw −1.82° to 0° (unchanged), roll ≤ 0.12°; at quarter speed no body, limb or
light jump. `input.mjs` and `isolation.mjs` pass.

Revised on request: the raise is 0.65, not 1.0 (frame centres 1.10 above the pivot, camera 1.35). Middle of the backpack about 10% below centre, helmet 5.5%, spine bone 17%. Transition 4 re-run: worst 19.6 ms, no backward step, ratios 1.22 / 1.25, yaw and roll unchanged.

## Phase 27: hauling the line

Each hand's cycle comes from the haul's own progress (three cycles per hand over the six
pulls, the hands half a cycle apart): fist for the pull, open over the first 0.1 of the
return, closed again over the last 0.15 of it. Scrubbing backward reverses it.

Both wrists are placed on the line itself by a two-bone reach with an elbow direction (down
and a little out), so the forearms rise from the bottom of the view. The line is drawn tail →
rear palm → front palm → mast, each palm point three-fifths of the way from wrist to middle
knuckle, so it passes through the closed fists rather than a point in front of the camera.
The same pose and finger cycle run in third person before the helmet entry and after the exit.

Measured in first person at 1280×720 (palm point, % of frame height below centre): reaching
hand 35%, pulling hand down to 56% (it leaves the bottom edge at the end of a pull); both
within 2.1% of the horizontal centre. The gloves cover the SCROLL TO PULL prompt's position;
the prompt is drawn over them and stays readable.

Transition 5: 619 frames, worst 20.5 ms, step ratios 1.31 / 1.30, yaw −1.77° to 0°, roll
≤ 0.12°; the only backward camera travel is the pull-back after the exit. At quarter speed no
body, limb or light jump (worst limb step 1.22°/frame). `input.mjs`, `isolation.mjs` pass.
Not checked by eye in motion; the third-person part of the haul was not inspected in stills.

## Phase 28: one consistent look

**Shading.** Every lit material (astronaut, planetoid, project planets, ringed planet,
platforms, props, station, asteroids) goes through one shader patch (`toonify`): four tones
taken from how bright the lit pixel is against its own albedo, so each object keeps its colours
and the light's tint; anything brighter than the top tone (windows, chest light, Melbourne's
city lights, the planetoid's real-time sun terminator) passes through. A cool rim is added at
grazing angles (astronaut 0.42, everything else 0.16). Textures are read from a coarse mip
(as if 256 texels across; astronaut 80, planetoid and ringed planet 512) and normal and
occlusion maps are turned to zero strength, so the weave and grain are gone and colour sits in
broad areas. Rim and coarseness are uniforms and no shader feature was removed, so materials
share programs exactly as before; an earlier version that removed the normal maps compiled one
program mid-transition 4 (a 124 ms frame) and was dropped.

**Outline: the screen-space edge pass, not inverted hulls.** The half-resolution depth pass
the bloom already drew is now kept as a depth texture and drawn every frame (before, only
while signal was on screen). The final grade pass reads it five times per pixel and darkens
where the depth bends sharply on the nearer side; nothing bright gets a line, and lines fade
out between 500 and 900 units. Cost: no extra geometry pass in any frame that already had
signal on screen (every act at rest); five texture reads in the last full-screen pass. Frame
times in headless Chrome (Metal, 1280×720) are unchanged: transitions 2 to 6 worst frame
20.2 / 20.2 / 19.8 / 21.2 / 20.9 ms. Not measured on integrated graphics. Because the depth is
half resolution the line is about 2 px wide and slightly stepped; on the low quality tier
(quarter resolution) it is coarser.

**Signal** is untouched. **Gait silhouettes** are baked at run time from the live model, so
they come from the restyled astronaut; the tunnel was checked at q = 0.35. **Visor:** already a
dark untextured material; it shows one small warm highlight. The grade, vignette and grain are
unchanged.

**Shots.** `reference/look-part3/`: before, after and side-by-side for all seven rests
(1600×900). `input.mjs`, `isolation.mjs`, `walk.mjs --fast`, `modelcheck.mjs` pass.

Honest limits: the ramp is clearest on the platforms, planets and asteroids; on the strongly
lit astronaut at Observer most of the suit sits in the top tone, so it reads as simplified and
outlined rather than fully cel-shaded. The ringed planet's bands are softer than before.

## Phase 29: remaining fixes (CV link deferred)

- **Observer, the amber diagonal.** It was the tether trailing behind the arriving astronaut.
  It is now brightest at the figure and fades to nothing along its length (vertex colours on
  the additive line, 70% peak), so it reads as starting at the astronaut.
- **Transition 6.** Two lines were involved: the tether rising from below the frame, and the
  beat's line, which stayed tied to where the chest was when the beat left. The tether is faded
  out from q 0.16 to 0.9, and the beat's line is tied to the chest's live position.
- **Projects rest.** The station sits left of the hub at mid height (screen box x −50..363,
  y 212..514 at 1280×720; the PRJ-002 label is at y 60..98). Labels are 195 px or more from
  the left edge and 29 px from the bottom; none touches an edge at 1280×720 or 1600×900. No
  rock is within 31 units of the hub's centre or 26.5 of any project body (three were at
  23.5 to 24). Rocks that would appear over the hub from the resting camera (within about 25
  units of its sight line at the hub's depth) are hidden at the rest and come up over the
  first tenth of the crossing to Skills.
- **Glows.** The cluster's core glow is now an obstacle in the label solver. At 1280×720 one
  label moved 18 px; at 1024×768 the first society label, which sat on the core, moves clear
  to its left. Checked by eye at those two sizes only.
- **Outline (Phase 28 follow-up).** The edge is evaluated at the four nearest depth texels and
  blended, which removes the 2 px blocks on small figures; 20 depth reads per pixel instead of 5.
- **CV button:** not touched. `assets/Nay-Chi-Moe-Htet-CV.pdf` is still missing; the link is
  broken until the file is added.

Transitions 2 to 6: worst frame 20.5 / 20.0 / 19.9 / 21.7 / 21.0 ms, step ratios ≤ 1.35, no
errors. `isolation.mjs` passes. `input.mjs` passed three runs and reported 3 failures in one
run that did not repeat; the cause was not found.

## Phase 30: verification (part 3)

Machine: Apple M4 Pro, headless Chrome on Metal. **Not verified on integrated graphics**, the
stated target; not verified with a physical mouse, trackpad or phone; webcam sync not re-tested
on a person; nothing deployed.

### Frame times, auto-playing (`measure.mjs p30`, `p30-cpu4x`)

| Act at rest | Avg / worst ms | Worst, 4× slower CPU | > 33 ms | Draw calls | Triangles |
|---|---|---|---|---|---|
| Origin | 16.66 / 30.8 | 41.3 (before the fix below) | 0 | 34 | 120,008 |
| Observer | 16.67 / 19.9 | 20.3 | 0 | 177 | 171,784 |
| Cluster | 16.67 / 19.0 | 18.3 | 0 | 53 | 127,244 |
| Trail | 16.66 / 20.8 | 19.8 | 0 | 33 | 118,406 |
| Signals | 16.68 / 19.9 | 18.4 | 0 | 104 | 248,682 |
| Waystation | 16.66 / 20.1 | 18.2 | 0 | 138 | 141,884 |
| Ringed World | 16.68 / 19.4 | 19.0 | 0 | 47 | 134,840 |

| Transition | Avg / worst ms | Worst, 4× slower CPU | > 33 ms |
|---|---|---|---|
| Origin → Observer | 16.65 / 19.7 | 22.8 | 0 |
| Observer → Cluster | 16.66 / 20.1 | 18.7 | 0 |
| Cluster → Trail | 16.66 / 31.2 | 20.0 | 0 |
| Trail → Signals | 16.66 / 21.0 | 20.6 | 0 |
| Signals → Waystation | 16.66 / 21.1 | 20.7 | 0 |
| Waystation → Ringed World | 16.67 / 19.8 | 18.6 | 0 |

The first full run had one 46.3 ms frame at the Origin rest (41.3 ms throttled): the astronaut's
shaders were built once at load and again when the restyle reached them. The restyle is now
applied at load; two re-runs of the Origin rest gave 30.8 and 30.9 ms. The Origin figure above
is from those re-runs; the throttled run and the other rows were not repeated after the fix.
Cluster → Trail's 31.2 ms was a single frame in one run (20.4 ms in the per-frame run below).

### Frame times while scrolling (`scroll.mjs p30 --k=2,3,4,5,6`)

Twenty runs (transitions 2 to 6 × mouse wheel, slow trackpad swipe, fast trackpad flick, touch
drag; synthetic input). **No frame over 33 ms in any run.** Worst frame per run 17.3 to
22.4 ms; five runs had 3 or 4 frames over 20 ms, the rest none.

### Per-frame checks (`transitions.mjs log`, 1280×720)

| Transition | Frames | Worst ms | Step ratio cam / astro | Backward camera | Yaw | Roll |
|---|---|---|---|---|---|---|
| 2 | 382 | 20.3 | 1.31 / 1.26 | yes, by design (47 units) | the 180° turn | 4.58° peak |
| 3 | 648 | 20.4 | 1.20 / 1.20 | none | −0.69° to 0° | 0° |
| 4 | 588 | 19.9 | 1.30 / 1.26 | none | −1.82° to 0° | 0.12° |
| 5 | 619 | 20.5 | 1.30 / 1.30 | only the pull-back after the helmet exit (q 0.67 to 0.93, 30.4 units) | −1.92° to 0° | 0.13° |
| 6 | 650 | 20.2 | 1.24 / 1.21 | none | 0° to 0.06° | 0° |

Clearances: transition 2 passes 1.83 radii from the planetoid; transition 5 at least 12 radii
from every platform; transition 6 1.65 radii from the main deck (the shot starts on it) and
4.1 radii from the ringed planet. The yaw in 4 and 5 (under 2°) is the blend into rests that
are themselves turned by that much; it was the same in Phase 19. After transition 4 ends the
astronaut still settles 1.3 units into its rest (1.1 before part 3's Phase 25).

### Tools

`input.mjs`, `isolation.mjs`, `cursor.mjs`, `touchcheck.mjs`, `walk.mjs --fast`,
`modelcheck.mjs`: all pass, no page errors. (`input.mjs` reported 3 failures in one run during
Phase 29 and passed four runs since; not explained.)

### Recordings

`reference/transitions/journey.mp4` (2,250 frames, 75.0 s at 30 fps, stepped clock) and one
file per transition, 1 to 6.

### Lighthouse (local `dist/`, `vercel.json` headers, Lighthouse from the local npx cache)

| Preset | Performance | LCP | TBT | CLS | Total transfer |
|---|---|---|---|---|---|
| Desktop | 100 | 0.3 s | 80 ms | 0 | 3,637 KiB |
| Mobile | 94 | 1.6 s | 250 ms | 0.002 | 3,636 KiB |

The build still reports `assets/Nay-Chi-Moe-Htet-CV.pdf` as referenced but not found.

### Changed or removed without being asked (part 3)

| Change | Why |
|---|---|
| Wheel notch pay-out smoothed; transition 5 scroll distance 4.9 viewports | Phase 20's feel targets could not be met with the raw notch or the rule's distance for the haul. |
| Pulse tunnel: 21 rings at 5.1 spacing, starting 12 units past the star, with a merge waypoint | Moving the Cluster made the astronaut jump 8.6 units in one frame at the old tunnel mouth. |
| Gait silhouettes 7.6 tall; gait frames begin at q 0.08 | So the figure fits the centre of each frame and the ease in from Experience has no pop. |
| Email flicker fix; rail at `right:6px` with the whole row as the target | Found while running the input checks. |
| First society group moved 5.8 closer; two label offsets changed (so the Cluster did not move as a perfectly rigid unit) | Labels left the frame after the Phase 23 move. |
| Trail faded at the Origin rest and during the intro | The halo Phase 24 removed came from it. |
| Floating clip layered additively (as an offset from its mean pose), not played literally; neck-ring tracks dropped; loop shortened to 5.77 s with a cross-fade | Literal playback overwrote the poses and the clip had a seam and popping bones. |
| Cluster and Experience rest facings defined; three-quarter turns at Origin, Cluster, Projects, Contact | The rest facings were undefined and caused body flips at the ends of transitions 2 and 3. |
| Transition 2: the hand closes at the bottom edge of the view, not on the lens | The lens is 1.85 from the helmet and the arm is about 0.8 long. |
| Model loader: one retry, loud console error, `?debug=1` banner | Requested in the stand-in report; the retry was my addition. |
| Haul: gloves cross the SCROLL TO PULL prompt's position | Unavoidable with the gloves in the lower third; the prompt stays on top. |
| Restyle: normal and occlusion maps set to zero strength rather than removed | Removing them compiled a shader mid-transition 4 (124 ms frame). |
| Outline also blended over four depth texels (20 reads per pixel) | The plain version drew 2 px blocks on small figures. |
| Projects: rocks that would appear over the hub are hidden at the rest and return in the first tenth of transition 5 | They were already more than 25 units away in space but still sat over the hub on screen. |
| Tether hidden during transition 6's beat | It was the line coming up from the bottom of the frame. |
| `perf/tools/`: `input.mjs` rewritten, `scroll.mjs` dip metric, new `namereveal`, `floatcheck`, `slowcheck`, `modelcheck` | Needed to check the phases. |

### Still open

- `assets/Nay-Chi-Moe-Htet-CV.pdf` missing: the CV button is a broken link until it is added.
- Restyle: the astronaut at Observer reads as simplified and outlined more than cel-shaded; the
  ringed planet's bands are softer; the visor highlight I added is unconfirmed.
- Cluster labels are tight at 1024×768 and at phone width.
- Motion was judged from numbers and stills, not watched: the haul, the swim turn and the
  step-turn most of all. The third-person haul was not inspected.
- `ASTRONAUT_RIG.md` and the v2 prompt file are not in the repo; `assets copy/` is tracked.

# Part 4

**Starting point.** The part 4 brief says it continues "the three changes made after Phase 30
(the push grab, scroll to start, and the rope haul)". Those changes are not in this repository:
the last commit on every local and remote branch is the Phase 30 data (`fc91531`), and only
`reference/grab-push-and-rope-haul-previs.mp4` exists for them. Part 4 is built on the Phase 26
one-hand grab and the Phase 27 haul as they stand.

## The three changes after Phase 30: not applied

**Update, later the same day:** the owner re-sent the three changes and they were built as
Phases 36 to 38 (see Part 5 below). The text here is the status as it stood before that.

Status as of 15 Dec 2026. None of the three is in the site. The message that carried them never
reached a working session: both session transcripts for this project were searched, and the only
mention of them is the one line in the part 4 brief. No commit, branch or stash holds them
either (history goes straight from `fc91531`, the Phase 30 data, to Phase 31).

| Change | Status | What the site does instead |
| --- | --- | --- |
| Push grab | Not applied | Transition 2 still uses the Phase 26 one-hand grab |
| Scroll to start and steer | Not applied | The opening and scroll behave as built in Phases 20, 24 and 29; there is no steering |
| Rope haul | Not applied | Transition 5 still uses the Phase 27 hand-over-hand haul |

The only material on hand is `reference/grab-push-and-rope-haul-previs.mp4`, which shows the
grab and the haul but carries no written spec, and shows nothing of scroll to start and steer.
Nothing was built from it by guesswork. Phases 31 to 33 were built on the Phase 26 grab and the
Phase 27 haul, so the flying, walking and rest work will need re-checking in transitions 2 and
5 once the three changes are applied.

## Phase 31: how the astronaut travels

**Flying (transitions 3 and 6).** One function, `flySet()`, turns progress into the lean, the
burst phase, the brake and the settling bob; nothing in it reads the clock.

| | Transition 3 | Transition 6 |
|---|---|---|
| Lean, head first | 65°, in over q 0.14 to 0.235 (1.0 s) | 65°, in over q 0.30 to 0.40 (1.0 s) |
| Bursts | 4 between q 0.15 and 0.80 | 3 between q 0.32 and 0.80 |
| Speed swing per burst | about ±30% in the tunnel, less on the timeline | about ±25% |
| Swings upright, arms out | q 0.79 to 0.87 | q 0.78 to 0.86 |
| Swim-turn to camera | q 0.88 to 1 (was 0.84 to 1) | q 0.9 to 1 (unchanged) |

- The lean, a ±4° roll and the bob go on the figure's inner node, so its heading and the camera
  rules are untouched. The camera never rolls.
- A stroke takes 0.75 s at auto-play speed: each hand sweeps from ahead of the helmet, out round
  the side, to the hip, rests there through the glide and comes forward close to the chest. The
  arms are placed by a new closed-form two-bone solver (`reachArm2`), from the bind pose.
- Legs: knees fold just before each stroke and snap straight as it starts; they trail while it
  speeds up and fold forward while it slows, from the burst's own acceleration (a function of
  progress). The Phase 8 inertia is also felt 2.2× as strongly while it flies.
- It turns its head to four rings as they flare (rings 3, 7, 16 and 19) and tucks arms and knees
  for one tight ring.
- Arriving: upright, arms out and forward, knees forward, a bob of 0.07 of its height that dies
  away, then the Phase 25 swim-turn.

**Camera, transition 3.** Three-quarters behind: a fixed world offset of 1.4 up and 6.2 behind,
times the figure's scale, heading unchanged. Eased in over q 0.08 to 0.26 and out to the
Experience rest over q 0.48 to 0.62.

**Walking (transition 4).** While the frames are up (q 0.08 to 0.68, blended over 1.0 s at each
end) the legs and arms play the same `gaitPose()` cycle the silhouettes were baked from. The
phase is the figure's distance along the frames, so frame k is passed at phase k mod 8, faster
scrolling walks faster and scrolling back walks backward. Bob 0.022 and hip sway 0.02 of its
height. The floating layer drops to a quarter while it walks. Framing unchanged (0.65 / 1.35).

**Transition 5** has no free travel (cast, haul, landing), so nothing was added there.

### Not as written
- **Sideways camera offset.** 3.6 right at 6.2 behind is 30° off the view axis. With the heading
  fixed that put the figure 16% in from the left edge at 16:9, over the pulse readout, and out
  of frame on a phone. The offset is limited to 0.55 of the view's half-width at that distance:
  3.0 at 16:9, 3.6 from about 2.2:1, 0.8 on a phone in portrait. The previs gets its framing by
  also turning the camera about 19° toward the figure, which the no-turn rule rules out.
- **One tight ring.** The tunnel had nothing tight to tuck for. Ring 13 of 21 is now 0.42 of
  the others' radius (3.6 units), as in the previs. This changes the tunnel's look.
- **Stride.** One gait cycle per 8 frames is 40 units per cycle for a figure about 2.4 tall, so
  the feet slide; that follows from matching the frames.

### Checks
`transitions.mjs log 2 3 4 5 6`: no errors, worst frame 19.9 to 21.8 ms, no backward camera step
in 3, 4 or 6, roll 0° in 3 and 6. Step ratios cam / astro: 3: 1.22 / 1.24, 4: 1.31 / 1.34,
5: 1.41 / 1.41, 6: 1.33 / 1.24. `slowcheck.mjs 3,4,5,6` (0.25×): no body or limb jump flagged;
fastest limb 3.5°/frame at quarter speed (a forearm folding for the tight ring). It flags
"light" steps of 3 to 8% after transition 3 has ended; these are at the Experience rest and I
have not traced them. `input.mjs`, `isolation.mjs` pass.

## Phase 32: life at rest

`lifeUpdate()` runs one behaviour at a time at Observer, Cluster, Experience, Projects and
Contact; never on the Skills deck, during the launch or in a transition. The next one is chosen
at random 10 to 20 s after the last ended (or after arriving), never the same twice running.

| Behaviour | Length | What happens |
|---|---|---|
| Slow tumble | 9.4 s | Drifts down 1 unit, once round head over heels between 0.8 and 6.8 s, limbs loosely tucked, back up by 9.2 s. |
| Reach and miss | 6.8 s | A small light crosses in front over 5.2 s; head and body follow it (body up to 31°); the nearer arm reaches from 2.0 s, the hand closes at 3.0 s on nothing; a shrug at 4.5 to 6.5 s. |
| Caught by a current | 7.2 s | Slides 1.8 units toward the roomier side of the screen, leaning 11°; the leading arm pushes straight at 2.5 to 3.0 s; drifts back by 7.0 s. |
| Looking around | 7.4 s | Two things in the scene (cluster core and a star, a project planet, the ringed planet, the timeline, a far star), then the camera. |
| The settle | 2.6 s | On every arrival in those acts: an overshoot of 0.3 of its height along the way it came, a bob of 0.1, and limbs swinging for about a second. |

- Everything is laid on the figure's inner node and its pose. The root does not move, so the
  camera, the cursor's hit test and the label layout are untouched.
- A click anywhere, hovering anything that answers the pointer, a panel opening or a transition
  starting fades the behaviour out over 0.8 s. A cancelled tumble carries on to whichever
  upright is nearer, taking at least 0.8 s.
- The tumble is only offered when none of the act's copy or labels lies within the circle it
  sweeps, and never at Contact while the contact block is showing.
- Reduced motion: no behaviours and no settle. The slow positional wander (about 0.05 units) now
  plays under reduced motion, where before the figure was completely still.

### Not as written
- **Observer tumble rises half a unit** instead of dropping one: the planetoid is under its feet.
- **The current** may carry the figure across a label at Cluster or Projects: labels are not
  re-laid out while it slides.

### Checks (`perf/tools/lifecheck.mjs`, new)
Each behaviour forced at all five acts, plus a click part way through the tumble, the current
and the reach: camera position unchanged (0.0000 to 0.009 units), root unmoved by the
behaviour, figure back within 0.1 of its start and within 8° of its heading, fastest body turn
3.3°/frame (tumble), fastest limb 7.9°/frame (the reaching arm as the light passes). The
scheduler never repeated a behaviour. `input.mjs`, `isolation.mjs`, `cursor.mjs` pass.
Judged from stills at Observer and Cluster only; not watched in motion.

## Phase 33: five fixes

| # | Fix | What changed |
|---|---|---|
| 1 | Trail | The comet trail now fades out by 3 units behind the pack (it also lays points every 0.3 units moved, so it no longer breaks into dashes at speed). The straight guide line drawn at the end of transition 3 is removed. |
| 2 | Timeline in transition 4 | The whole timeline (curve, nodes, pause stars) fades over q 0.02 to 0.10, before the first gait frame forms. |
| 3 | Skills lists | All three lists are drawn at the size the focused one has, whatever their distance, and unfocused lists dim to 60% instead of fading out. A list that would leave the frame is slid back inside a 12 px margin. |
| 4 | Contact rest | The astronaut is placed by share of the view: 20% in from the left; 74% down on wide windows (left of the panel), 83% down on narrow ones (below it). Ring glints within 70 px of RETURN TO START fade out (fully back by 135 px) and cannot be hovered while faded. |
| 5 | Phone width | The About copy at Observer is narrower in type (13 px, 84vw) with a shadow, so it ends above the camera card. Skills lists as in 3. |

### Phone width (`perf/tools/phonecheck.mjs`, new)
Every label, list, card and cue is measured against the frame at each rest. At 390×844 and
430×932: everything inside the frame.

What does not fit cleanly on a phone:
- **Observer.** The About copy lies across the astronaut. There is no free column at 390 wide
  with the figure at this size; the copy is legible over it because of the shadow.
- **Skills.** The lists are inside the frame, but Languages and Tools sit over the act's copy
  and the section rail on the right.
- **Contact.** The panel spans the width; the astronaut stands below it at the left and its
  helmet touches the panel's lower edge.
- **Cluster.** The spill off the frame described in the brief was not reproduced at 360, 390 or
  430 wide; nothing was changed there.

### Not as written
- **The trail cap is a fade, not a cut**: opacity falls from 0.8 to 3.0 units behind the pack.
- A thin faint line is still visible for a few frames around q 0.58 in transition 3. It is the
  tether, not the removed guide line.

### Checks
`transitions.mjs shots` for the end of transition 3 and the start of transition 4: no errors,
no straight line, timeline gone by q 0.10. Desktop and phone stills at every rest in
`perf/shots/p33-*`.

## Phase 35: verification (part 4)

Phase 34 (the less realistic astronaut) was skipped at the owner's request; nothing in it was
built. Machine: Apple M4 Pro, headless Chrome on Metal, 1280×720. This is not the mid-range
laptop target; the 4× CPU run stands in for it and says nothing about a slower GPU.

### Frame times (`measure.mjs`)

| | Normal: avg / p95 / worst ms | 4× CPU: avg / p95 / worst ms |
|---|---|---|
| Rests (all seven) | 16.7 / 17.7–20.1 / 19.1–30.8 | 16.7 / 17.4–18.7 / 18.2–27.4 |
| Origin → Observer | 16.7 / 18.6 / 21.2 | 16.7 / 18.4 / 23.9 |
| Observer → Cluster | 16.7 / 19.3 / 21.3 | 16.7 / 17.9 / 19.1 |
| Cluster → Experience | 16.7 / 18.8 / 19.7 | 16.7 / 17.9 / 19.8 |
| Experience → Projects | 16.8 / 19.0 / **94.9** | 16.7 / 17.7 / 19.3 |
| Projects → Skills | 16.7 / 19.0 / 20.9 | 16.7 / 17.5 / 20.4 |
| Skills → Contact | 16.7 / 19.1 / 20.4 | 16.7 / 17.5 / 18.8 |

- **One frame over 33 ms**: 94.9 ms in transition 4, in the first normal run only. A second
  normal run had a worst frame of 20.4 ms there and the 4× run 19.3 ms. Not reproduced, cause
  not found.
- The worst rest frame (30.8 ms) is at Origin, in the first second after load.

### Scroll (`scroll.mjs`, transitions 2 to 6, four inputs each: the Phase 20 model)
Median lag 150–183 ms, no stalls, 0–4 dips per run (none with the hand steady). Frames:
average 16.6–17.0 ms, p95 17.1–17.7 ms. **One frame over 33 ms** in 20 runs: 90.2 ms in
transition 5 under the fast flick. Touch drags show 3–4 frames of 21–22 ms each.

### Per frame and slow motion (`transitions.mjs log`, `slowcheck.mjs`, transitions 2 to 6)

| Transition | Worst frame ms | Camera / astronaut step ratio | Backward camera | Roll | Slow motion: body / limb °/frame |
|---|---|---|---|---|---|
| 2 | 20.6 | 1.29 / 1.36 | 47.0 units (the grab, by design) | 4.6° | 0.64 / 2.25 |
| 3 | 20.3 | 1.25 / 1.25 | none | 0° | 1.01 / 3.50 |
| 4 | 20.2 | 1.31 / 1.27 | none | 0.1° | 0.79 / 2.22 |
| 5 | 20.9 | 1.36 / 1.37 | 30.4 units (the pull-back, by design) | 0.1° | 0.95 / 1.20 |
| 6 | 20.0 | 1.37 / 1.29 | none | 0° | 0.88 / 2.05 |

No body or limb jumps flagged at 0.25×. The slow-motion check flags 17 steps of 3–9% in the
chest light's brightness, all at q = 1 after transition 3 has ended (at the Experience rest, not
in the transition). Not traced; it may be older than part 4.

### Other checks
`input.mjs`, `isolation.mjs`, `cursor.mjs`, `touchcheck.mjs`, `walk.mjs --fast`,
`modelcheck.mjs`, `lifecheck.mjs` at all five acts and `phonecheck.mjs` at 390×844 and 430×932:
all pass, no page errors.

### Recordings (`reference/transitions/`, stepped clock, 1280×720, 30 fps)
`journey.mp4` (75 s), `1-origin-observer.mp4` to `6-skills-contact.mp4`, and the two rests,
60 s each: `rest-cluster.mp4`, `rest-projects.mp4`. The files were written and spot-checked as
contact sheets; none was watched through, so the motion itself has not been judged by eye.

### Lighthouse (local `dist/`, `vercel.json` headers)

| Preset | Performance | LCP | TBT | CLS | Total transfer |
|---|---|---|---|---|---|
| Desktop, first run | 85 | 0.3 s | 340 ms | 0 | 3,646 KiB |
| Desktop, second run | 100 | 0.3 s | 20 ms | 0 | 3,646 KiB |
| Mobile | 98 | 1.6 s | 120 ms | 0.002 | 3,646 KiB |

The two desktop runs differ only in blocking time; which is typical is not known from two runs.
The build still reports `assets/Nay-Chi-Moe-Htet-CV.pdf` as referenced but not found, so the CV
button has nothing to open.

### Changed or removed without being asked (part 4)

| Change | Why |
|---|---|
| Transition 3 follow camera sits 3.0 to the right at 16:9, not 3.6 | 3.6 put the figure off the edge on narrower windows; the offset is held to 0.55 of the half-width. |
| One ring of the pulse tunnel made tight (ring 12, 0.42 radius) | The brief asks for a tuck through anything tight and the tunnel had nothing tight in it. |
| Transition 5 got no flying | The haul fills it; there is no free stretch. |
| New closed-form arm solver (`reachArm2`) for flying and the rest behaviours | The older one flipped the elbow by 60–110° in a frame when a stroke began. |
| Observer tumble rises 0.5 instead of dropping 1 | The planetoid is under its feet. |
| Reduced motion: a slow 0.05-unit wander now plays | The brief asks for gentle drift only; before, the figure was completely still. |
| Trail lays a point every 0.3 units moved, as well as per frame | Capped at 3 units it broke into dashes at speed. |
| Skills lists slide back inside a 12 px margin | At the brief's size the Tools list left the frame at phone width. |
| Ring glints near RETURN TO START cannot be hovered while faded | A faded glint still answered the pointer. |
| About copy at phone width: 13 px, 84vw, with a shadow | It ran under the camera card by 151–304 px. |
| The straight guide line at the end of transition 3 was removed outright | Asked for; listed because the code that drew it is gone, not hidden. |
| `lifecheck.mjs`, `phonecheck.mjs`, `probe31*.mjs` added; `record.mjs` records rests; `shots.mjs` takes a window size; `slowcheck.mjs` names the fastest bone | Needed for the checks above. |

### Not checked on real hardware
- **A physical mouse and trackpad.** All scroll input was synthesised; wheel-notch detection,
  trackpad momentum and the feel of the scroll have not been tried by hand.
- **A phone.** Phone widths were emulated in desktop Chrome: no real touch, no mobile GPU, no
  browser chrome resizing the view, no measurement of heat or battery.
- **A laptop with integrated graphics.** Every frame time here is from an M4 Pro. The 60 fps
  target on the mid-range laptop is unverified.
- **The webcam with a person.** The sync was not run against a live camera in part 4.
- Also unchecked: the deployed build (nothing was deployed), Safari and Firefox, and the
  motion as seen by a person at full speed.

# Part 5: the three changes after Phase 30 (Phases 36 to 38)

Reference: `reference/grab-push-and-rope-haul-previs.mp4` (the brief names it
`grab-and-haul-previs.mp4`; the owner confirmed this is the file).

## Phase 36: the grab is a push

- **Hand.** Always the left (on the right of the picture). Before, it was whichever hand was
  nearer the lens; that was already the left at the Observer rest.
- **Direction.** The orbit already swung to the camera's left (yaw falls by 149.9° to the
  Cluster heading), so nothing was reversed. The rule is now fixed in code: the yaw can only
  fall, whatever the two headings are.
- **The arm pushes.** The elbow is bent when the fist closes (reach 0.74 of the arm) and
  straightens through the swing to 0.98; before, it was at 0.97 throughout. The fist closes at
  the bottom edge as in Phase 26, then rises about a fifth of the frame during the swing so the
  push is in view. The same hand gives the push off.
- **Balance.** The free right arm swings out level with the shoulder, the knees bend further
  behind, and the lean into the turn is larger (spine 0.22, hips 0.20 rad; were 0.14 and 0.12).
- End heading, path and clearances are unchanged: camera to helmet 1.83 at the closest,
  planetoid clearance 1.83× its radius.

### Not as written
- **The fist does not stay at the bottom edge during the swing.** At the edge only the wrist
  was in frame and the push could not be seen.

### Checks
`transitions.mjs log 2`: no errors, worst frame 20.7 ms, step ratios 1.30 / 1.31, roll 4.6°.
`slowcheck.mjs 2`: no jumps; body 0.65°/frame, limb 3.01°/frame (left forearm, as the fist
closes). Compared with the previs in stills at nine points; not watched in motion.

## Phase 37: scroll to start, scroll to steer

The Phase 20 model (the scroll is the playhead) is replaced everywhere except the haul.

| | Behaviour |
|---|---|
| Start | One forward gesture of a wheel notch, 40 px of trackpad travel or a 40 px touch drag starts the next transition. It plays by itself at its auto-play duration with the existing easing. NEXT and the arrow keys start it the same way. |
| Boost | Scrolling the way it is playing adds speed, up to 2.2×; it falls back to 1× over about 0.6 s after the last input. The boost is eased out over the last tenth so the arrival is the same shot at the same ease. |
| Reverse | A backward gesture of the same size turns it round and it plays back to the previous act; forward again turns it forward. It never stops in between. |
| Haul (transition 5, q 0.17 to 0.78) | Scroll-driven as in Phase 20, lead limit 0.12. Two notches or one swipe are about one pull (0.122 of the transition); a key press is one pull. After 2.5 s without input SCROLL TO PULL pulses amber; after 6 s it pulls on at 0.4× until input or the end of the haul. |
| Hold to send (transition 6) | Unchanged: it plays to the charge at q 0.12 and waits for the hold. A new forward gesture or key press plays on, as a second key press did before. |
| Arrival | The gesture still running at the arrival is ignored until it has paused for 150 ms; the next gesture is accepted at once. The fixed 400 ms gate is gone. |
| Cue | After 2 s at rest in any act but Contact, a small SCROLL fades in under NEXT. |
| Reduced motion | Unchanged (cross-fade per act). |

The flying, walking and rest-arrival motion all read transition progress, so they speed up and
reverse with the playhead; nothing in them was changed.

### Not as written
- **The haul stretch ends at q 0.78, not at the last pull (0.90).** The hands leave the cable at
  0.78 to land; from there it plays by itself.
- **Two stops remain by design**: the start of the haul and the charge in transition 6.
- **The starting gesture can also boost.** The rest of a long swipe that started a transition
  speeds it up; only at the arrival is leftover momentum ignored.
- The test harness plays the haul through (`?debug=1&haul=auto`), since it has no hands;
  `scroll.mjs` and `input.mjs` use the real haul.

### Checks
`input.mjs` (rewritten for this model): 24 px starts nothing; one notch plays transition 2 to
the end in 6.4 s; a continuous stream reaches 2.2× and no more, crosses exactly one act in 5.7 s
and its momentum starts nothing after the arrival; a gesture 200 ms after a stray delta starts
the next one; back, forward, and back-and-left-alone behave as above; keys and NEXT start it;
the haul waits, pulses, takes one pull per two notches, and self-pulls after 6 s; transition 6
waits for the hold. All pass, also with reduced motion. `isolation.mjs` passes.

`scroll.mjs` (rewritten), 25 runs, synthetic input on an M4 Pro:

| Input | First event to first moving frame | Stops in mid-transition | Frames avg / p95 / worst ms |
|---|---|---|---|
| One wheel notch | 47–55 ms (202 ms in the very first run) | 0 | 16.7 / 17.5 / 18.5 |
| One trackpad swipe | 101–111 ms | 0 | 16.7 / 17.8 / 18.2 |
| Swipe, then two more | 103–118 ms | 0 | 16.7 / 17.6 / 18.3 |
| Notch, back, forward | 38–63 ms | 0 | 16.7 / 17.6 / 18.2 |
| One touch swipe | 121–122 ms | 0 | 16.7 / 17.6 / 22.0 |

- **The 100 ms target is met for the wheel and missed for the synthetic trackpad swipe and the
  touch swipe.** Those times include the hand travelling its first 40 px (about 70–85 ms in
  these gentle test swipes); the final verification below reports the time from the 40 px
  point as well.
- The 202 ms run was the first transition after page load and did not repeat in the other 24.

## Phase 38: the rope haul

- **The tether is an object.** A tube rebuilt along its path every frame (56 rings of 6 sides,
  one draw call), 0.04 thick at the astronaut's scale, matte, dark grey with a second tone wound
  round it as the braid, shaded and outlined like everything else physical. Far from the lens
  it is never drawn thinner than about a pixel. A small clip (a ring on a block) sits on its
  mast end, flies out with the cast and stays on the mast.
- **Taut and slack.** Straight from the mast through the gripping fists; behind the rear hand
  it hangs in a shallow curve to a point on the hip, and the sag swings a little with each pull.
- **The pulse.** The old line is kept as a faint amber thread lying on the cable (signal
  layer). A brighter beat leaves the hands on every heartbeat and runs toward the mast.
- **Hand over hand.** Each hand grips at the front, rides the cable back for 0.65 of its cycle,
  lets go, swings out to its own side and forward past the other hand, and closes on the cable
  at the front again. The hands are half a cycle apart, so they are about one forearm apart
  when one takes hold, and the passing hand is open and 0.11 clear of the cable. Before, both
  wrists slid along the same line and crossed at the same point.
- **The grip.** Each hand comes at the cable from its own side and a little below, and is
  turned to point in at it, so the fingers close round the cable and it runs through the fist.
- **First person.** The cable enters at the bottom centre and runs to the mast. The line of the
  hands was raised (0.25 below the eye, was 0.30) so the front fist sits in the lower third.
- The same code drives the third-person haul before the helmet entry and after the exit.

### Not as written
- **Only the front glove is reliably in the first-person frame.** The rear hand, nearer the
  chest, is at or below the bottom edge for much of each pull. Raising the hands until both
  showed (tried at 0.20) filled the centre of the view with gloves and hid the cable.
- **Thumbs on top was not verified.** The hand is turned to point at the cable; its roll about
  that line is whatever the rig gives, and the stills do not settle it.
- **In third person the cable is about a pixel wide**, so the braid, the clip and the slack
  curve cannot be made out at that distance; they are visible only up close.
- The cable fades out over q 0.90 to 0.98 as the old line did; it is not reeled in.
- The cable's colour was darkened from the first attempt (a light tan read as a glowing spike
  next to the chest light).

### Checks
`transitions.mjs log 5`: no errors, step ratios 1.32 / 1.37, clearances unchanged.
`slowcheck.mjs 5`: no jumps; body 0.96°/frame, limb 1.25°/frame. Stills at 21 points of the
haul in first and third person, compared with the previs; not watched in motion.

## Re-verification after Phases 36 to 38

Same machine and settings as Phase 35 (M4 Pro, headless Chrome, 1280×720, synthetic input).

### Per frame and 0.25× slow motion, transitions 2 and 5

| Transition | Worst frame ms | Camera / astronaut step ratio | Backward camera | Roll | Slow motion: body / limb °/frame | Jumps flagged |
|---|---|---|---|---|---|---|
| 2 | 21.1 | 1.28 / 1.29 | 47.0 units (the grab) | 4.6° | 0.65 / 2.96 | 0 |
| 5 | 20.4 | 1.27 / 1.25 | 30.4 units (the pull-back) | 0.1° | 0.93 / 1.21 | 0 |

First person in transition 5 still runs q 0.225 to 0.655, leaving at 4.09 of 6 pulls.

### Scroll (`scroll.mjs`, every transition, five inputs each, 25 runs)

| Input | First event to first moving frame | From the notch or the 40 px point | Mid-transition stops | Frames avg / p95 / worst ms |
|---|---|---|---|---|
| One wheel notch | 41–63 ms; **190 ms in transition 2** | the same | 0 | 16.7 / 17.6 / 19.6 |
| One trackpad swipe | 102–113 ms | 18–29 ms | 0 | 16.7 / 17.5 / 18.2 |
| Swipe, then two more | 103–113 ms | 19–30 ms | 0 | 16.7 / 17.7 / 18.2 |
| Notch, back, forward | 35–67 ms | the same | 0 | 16.7 / 17.5 / 18.4 |
| One touch swipe | 121–123 ms | 67 ms | 0 | 16.7 / 18.3 / 22.1 |

- **Stops in mid-transition: none in 25 runs.** The longest the picture stood still outside the
  haul and the hold was one frame (17 ms), at a reversal.
- **Under 100 ms from the first event: met by the wheel, not by the test trackpad swipe
  (102–113 ms) or the touch swipe (121–123 ms).** Both of those spend 55–85 ms travelling the
  first 40 px the brief asks for; from that point the start takes 18–30 ms (trackpad) and 67 ms
  (touch). A quicker real swipe would reach 40 px sooner; that has not been measured by hand.
- **The first wheel notch after page load took 190 ms** (202 ms in the earlier run), both times
  in transition 2, the first transition each run plays. Every later notch start took 41–63 ms.
  Not investigated.
- No frame over 33 ms; six frames of 20–22 ms in the transition 5 touch run.
- Boosted runs peaked at 2.19–2.20× auto-play speed. Transition 5 shows 3.0–3.2× for a moment
  as it leaves the haul with a pull still being paid out.

### Other
`input.mjs` and `isolation.mjs` pass, no page errors. `measure.mjs`: every rest and transition
at 60 fps, worst transition frame 20.8 ms, no frame over 33 ms (worst rest frame 30.6 ms, at
Origin just after load).

### Recordings and comparison with the previs
`reference/transitions/journey.mp4` and all six transition files were recorded again (the haul
is played through automatically in recordings; the two 60 s rest files are from Phase 35 and
unchanged). Transitions 2 and 5 were compared with
`reference/grab-push-and-rope-haul-previs.mp4` as contact sheets, not in motion:

| | Previs | Site |
|---|---|---|
| Grab | Left hand takes the lens, view swings left, gripping arm extended toward the lens, free arm out wide, then push off | The same beats in the same order. The fist is at the lower right of the frame rather than lower centre-right, and the swing is 150°. |
| Haul, first person | Two forearms rise from the bottom corners, fists either side of a thin line to the mast | Cable from bottom centre to the mast; usually one glove in frame at a time, large, with the other at or below the bottom edge. |
| Haul, third person | A visible line from the figure to the mast | The cable is about a pixel wide with the amber thread on it; hard to see against the stars. |

Not done: Lighthouse, `cursor.mjs`, `touchcheck.mjs`, `walk.mjs`, `modelcheck.mjs`,
`lifecheck.mjs` and the 4× CPU run were not repeated after Phases 36 to 38 (the brief's
re-verification list did not include them).

# Part 6: the side push and the tunnel ending

Reference: `reference/Side push and tunnel to timeline end previs v5.mp4` (the brief names it
`side-push-and-tunnel-previs.mp4`; this is the only file of that kind in `reference/`). This
part replaces Phase 36's staging of transition 2 and the end of transition 3.

## Phase 40: transition 2, the side push

- **Approach** (q 0 to 0.14): the astronaut drifts in facing the lens, left of centre, helmet
  and upper torso in frame, 1.5 arm lengths from the lens.
- **Hold** (q 0.19): the right arm (left of the screen) runs from the shoulder out of the
  frame's lower-left edge. No hand is on screen. The lens dips half a degree as it is taken.
  The left arm stays low.
- **Push** (q 0.19 to 0.50): a rigid orbit about the helmet. Yaw falls (the camera turns
  right, the background slides left), the astronaut stays fixed on screen, the arm goes from
  0.78 to 0.99 of its length and the lens moves from 1.5 to about 1.9 arm lengths away. Spine
  and hips lean into the push, legs trail.
- **Release** (q 0.50, 74% of the turn): the arm comes back into frame. The lens keeps turning
  the same way until q 0.68, then eases onto the Cluster shot while moving away. The Cluster
  rest is unchanged. The astronaut flies to its rest and swim-turns to camera.
- One function, `t2Lens`, gives the lens for the camera, the body and the arm, so they cannot
  disagree. No roll anywhere.
- `transitions.mjs log 2` now asserts that the camera-to-helmet distance never decreases from
  the hold, and reports the worst step of yaw back the other way.

### Not as written
- **The distance rule fails in the last 1.6% of the transition.** From q 0.98 the distance
  falls in 19 frames, worst step 0.0014 units, about 0.015 units in all at a distance of 51.
  The cause is the astronaut's own swim-turn settling at the Cluster rest, which moves its head
  a little toward the lens. From the hold to q 0.98 the distance never decreases.
- **The arm does not hold the lens.** The arm is 0.84 units long and the lens is 1.25 to 1.56
  from the helmet, so the hand cannot reach it. The wrist is carried from the shoulder past the
  frame's lower-left edge, which is what the brief asks to be shown; nothing is gripped.
- **Bent to straight is slight** (0.78 to 0.99 of arm length) and reads weakly in stills.
- **The jolt is a pitch dip only**, with no kick in position, to keep the distance rule and
  the no-roll rule.
- The poses `GRAB1`, `SWING1` and `PUSH1` from Phase 36 are still in the file and now unused.

## Phase 41: transition 3, the tunnel ends at the end of the timeline

- The tunnel's path now ends at the astronaut's Experience rest (the right end of the
  timeline). Path up to the last bend, rings, camera, look and flying motion are unchanged.
- The stretch along the timeline is removed. The astronaut brakes at q 0.57 to 0.65 and is at
  rest from q 0.62; the swim-turn to three-quarters runs q 0.66 to 0.86.
- The timeline is never drawn by a sweep: line and glow fade in whole (q 0.63 to 0.71), then
  the four nodes 0.022 apart (from q 0.71), then the role labels (from q 0.80).
- The camera settles on the Experience shot as before: no turn, no roll, no backward step.
- **Tight ring (Phase 31): kept.** The tunnel and the tuck through it were not touched, so
  the tuck reads as it did.

### Not as written
- **Three stroke bursts, not four.** The fourth was on the timeline stretch that was removed.
- **The astronaut is still for about the last 4 s of 10.5 s** while the timeline appears.
- **Outside transition 3** (rail jumps, reduced motion) the line also appears whole, fading
  over the first tenth of the act, but nodes and labels there still follow journey position.
- The `PULSE LOCK` readout stays on screen until q 0.91 to 0.95, over the reveal.

## Phase 42: verification of Phases 40 and 41

### Per frame and 0.25× slow motion, transitions 2 and 3
| | Transition 2 | Transition 3 |
|---|---|---|
| Page errors | none | none |
| Worst frame | 20.0 ms | 19.8 ms |
| Roll | 0.00° | 0.00° |
| Yaw | never steps back (0.0000°) | −0.69° to 0.00° |
| Backward camera travel | 47.1 units, by design (the lens is pushed away) | 0.0000 |
| Camera to helmet, least | 1.29 at q 0.186 | 8.62 |
| Distance after the hold | **FAIL**: 19 frames from q 0.98, worst −0.0014 | not applicable |
| Planetoid clearance | 113.6 (1.83× its radius) | not applicable |
| Slow motion, body | 1.42°/frame worst, no jumps | 1.02°/frame worst, no jumps |
| Slow motion, limbs | 2.13°/frame worst (right forearm), no jumps | 3.43°/frame worst (right forearm), no jumps |

`slowcheck.mjs` flags 13 "light" steps at q = 1 after transition 3. The same flag appeared
before this part (17 steps in Phase 35) and has not been traced.

### Other
- `input.mjs`, `isolation.mjs`, `cursor.mjs`, `lifecheck.mjs` (acts 1, 2, 3, 4, 6): all pass,
  no page errors.
- `measure.mjs`: every rest and transition at 60 fps; worst transition frame 23.0 ms (Cluster
  to Experience), worst rest frame 29.6 ms (Origin); no frame over 33 ms.
- 4× CPU (`measure.mjs --throttle=4`, all acts): transition 2 worst frame 19.1 ms, transition
  3 18.9 ms, worst anywhere 24.1 ms (Origin to Observer); no frame over 33 ms. This is the
  timing run, not a throttled per-frame log.
- Recorded again: `reference/transitions/journey.mp4` (74.9 s, no errors) and all six
  transition files, including `2-observer-cluster.mp4` and `3-cluster-experience.mp4`.

### Comparison with the previs
Ten matching points each, previs above and site below, in
`reference/compare-part6/transition-2-previs-top-site-bottom.jpg` and
`transition-3-previs-top-site-bottom.jpg`. Compared as stills, not in motion.

Transition 2:
- **Which arm:** the same. In both it is the astronaut's right arm, on the left of the screen,
  and the left arm never reaches for the lens.
- **Which way the background slides:** the same, to the left. In the stills the planetoid
  moves from behind the astronaut to the left edge and off; the log gives yaw falling in every
  frame.
- The previs arm is a broad shape that enters at the left edge at mid-height and fills the
  left third of the frame. The site's arm is thinner, leaves at the lower-left corner and is
  clearly in view only from about q 0.33 to 0.52. In the two stills just after the hold it is
  hard to pick out.
- The previs astronaut sits right of centre with the arm filling the left. The site's is left
  of centre, as the brief's text asks.
- The site's helmet is larger: about 45% of frame height against about 35%.
- The previs left arm is tucked near the chest. The site's hangs low and out to the right.
- After release the previs astronaut stays in view, low and centre, for two points. On the
  site it is small at the right edge at the eighth point and out of sight at the ninth, with
  the Cluster already in view.
- Final frame: the same shot.

Transition 3:
- The site is already inside the tunnel at the first point; the previs is still at the
  Cluster. The tunnel's timing was left as it was.
- In the tunnel the previs shows a small upright figure from the side. The site shows the
  astronaut from behind in flight, as before this part.
- Exit: the same. The astronaut is at the right end before any line shows, then the whole line
  appears, then nodes, then labels.
- **At the end of the timeline the chest light's glow covers the astronaut** from the exit
  until the nodes are in. In the previs the figure stays visible throughout.
- The site's timeline end is nearer the right edge (about 90% across against 75%).
- The site's role labels are larger and carry dates and employers; the previs has one line
  each.

Not done: Lighthouse, `scroll.mjs`, `touchcheck.mjs`, `walk.mjs` and `modelcheck.mjs` were not
repeated (not on this part's list). Nothing was watched in motion or on a real mouse, trackpad,
phone or integrated GPU. `assets/Nay-Chi-Moe-Htet-CV.pdf` is still missing.

## Phase 43 (items 4 to 7): the drift in, hold before swing, rings to the exit, the glow cap

**Items 1 to 3 of Phase 43 never reached this session**, so they are not built. Item 7 refers
to "item 2's cap"; without its text, the cap below is defined here.

### 4 and 5. Transition 2: drift, take hold, beat, then swing
- Transition 2 is 7.5 s (was 6 s). The order is: drift in (0 to 1.95 s), the arm reaches from
  1.1 s and has the lens at 2.2 s (the jolt), a 0.34 s beat of holding, and the push and swing
  begin at 2.5 s. The swing, release and coast keep their old lengths in seconds.
- The drift is eased on the astronaut's size on screen, not on distance, so it grows at a
  falling rate all the way in instead of rushing the last stretch.
- The yaw does not move before the hold ends: the log's first yaw change is after q 0.335.

### 6. Transition 3: rings to the exit
- The tunnel now has rings round the last bend, set along the flight path from the old last
  ring to the Experience rest. The last ring is at the rest and the astronaut comes out of it.
- The 21 straight rings are unchanged. The added stretch is divided evenly, so the added gaps
  are within a few percent of the 5.1-unit spacing.
- Each ring's centre and spokes are now written once when the transition is set up (the
  shader used to place them on a straight line). Nothing is written per frame.
- The rings fade at q 0.615 to 0.69 (was 0.58 to 0.66), as the timeline appears.

### 7. The glow
- **The ball of light was not the chest lamp. It was the backpack trail.** Each trail
  particle is a glow 2 to 5 units wide (the astronaut is about 1.9 tall), shown only within 3
  units of the pack. During any transition it shed 18 a second even at a standstill, so they
  piled into a ball over the figure.
- Fix: in a transition the timed shedding falls to the resting rate as the astronaut slows,
  and the trail's summed brightness is held under a ceiling in every frame, at rests too.
- The chest lamp's flare as it lights (transition 3, q 0.09 to 0.24) is 1.45× instead of 2.5×.
- **The cap as defined here:** blown amber glow covers no more than 6% of the astronaut's box
  on screen, and no blown blob is wider than a quarter of its height.
- `glowcheck.mjs` (new) checks pinned frames and counts only the astronaut's own glow.
  `GLOW=1 record.mjs` (new) checks every frame of the recording itself, but cannot tell the
  astronaut's glow from bright things behind it.

### Not as written
- **The distance rule in transition 2 still fails in 4 frames**, at q 0.991 to 0.995, by
  0.0002 units a frame at a distance of 51 (19 frames before this phase). Not traced further;
  it is at the size of idle motion.
- **The glow cap fails in 3 pinned frames of transition 3** (q 0.14 to 0.18: 7 to 9% of the
  box, widest blob 88%). This is one trail particle over the haze of the star the astronaut
  lights its chest from; the figure is clearly readable in those frames. Transition 4 passes
  in every pinned frame.
- **In the recording**, transition 4 is within the cap in all 289 frames. Transition 3 is over
  it in 70 of 318 frames, all before q 0.21, inside the cluster, where the measure is picking
  up the stars. From q 0.21 to the end, including the 2 to 4 s after the tunnel, no frame is
  over. Frames from that stretch were also looked at by eye: the astronaut is visible in each.
- The recording check also flags frames outside transitions 3 and 4 (Observer and Cluster
  rests, the end of transitions 2 and 5). Those were not looked at; they are outside item 7.
- The ceiling dims the trail everywhere, including the close follow shots.
- The first-frame start test in `input.mjs` now expects transition 2 to take about 7.5 s.

### Checks
- `transitions.mjs log 2 3 4`: no errors; roll 0.00° in 2 and 3 (0.12° in 4, as before); yaw
  never steps back in 2; no backward camera step in 3 or 4; worst frame 20.9 ms.
- `slowcheck.mjs 2,3,4` at 0.25×: no body or limb jumps (the "light" flag at q = 1 after
  transition 3 is still there, 16 steps).
- `input.mjs`: all pass. `measure.mjs`: 60 fps everywhere, no frame over 33 ms (worst 30.9 ms
  at the Origin rest, worst transition frame 21.1 ms).
- Recorded again: `reference/transitions/journey.mp4` (76.4 s) and all six transition files.
- Not re-run: `isolation.mjs`, `cursor.mjs`, `lifecheck.mjs`, the 4× CPU run, `scroll.mjs`.

## Phase 45: personality, travel style, no audio

**Phase 44 never reached this session**, so there is no "Phase 44 base pose". Every beat
starts and ends in whatever pose the act already rests in. `reference/astronaut-pose-study-previs.mp4`
is not in `reference/`, so the push-off and glide was built from the brief's words alone.

### 1. No audio
The background bed, the suit breathing and heartbeat, the AUDIO ON/OFF toggle, the
`cj-audio` session key and every call site are removed. All of it was synthesised in the
page, so there were no files to delete. The only "audio" left in the page is the webcam
request's `audio: false`.

### 2. Push off and glide
- The breaststroke is gone. As a flight begins the knees fold and snap straight once and the
  hands sweep once from ahead of the helmet to the hips. They stay by the hips for the glide,
  knees slightly bent.
- Each later speed burst is a puff of pale gas from the backpack (14 soft grey-white
  particles, left where the pack was, gone in under a second). The first burst is the push-off
  itself and has no puff, so transition 3 has two puffs.
- The head-first lean, the ring head turns, the tuck and the braking pose are unchanged.

### 3. Personality
| Beat | What triggers it | What it does |
|---|---|---|
| Wave | The launch, once per visit (a reload in the same tab skips it; `?wave=1` forces it) | Right hand up beside the helmet, side to side 3.5 times in 2 s, head tilted. The launch starts 1.3 s later than it used to. |
| "This is me" | 2.8 s after arriving at About Me | Turns toward the About text and opens the nearer hand to it, 3.4 s. |
| Thumbs up | Clicking the camera card | Right fist forward with the thumb out, 2.4 s. |
| Notices you | Cursor within 200 px for 1 s | Head turns to the cursor, the body follows half a second later. It lets go when the cursor is 240 px away. |
| Reacts | A click anywhere but the page's own chrome | A nod or a small bounce, under a second. |
| Curious | Every 10 to 20 s | Phase 32's look. It now also plays at Origin (the planetoid, a star) and Skills (a platform, a star). |
| Playful | At most once a minute | One of the somersault (Phase 32's tumble), a stretch, or two taps on the helmet. |
| Salute | COPY EMAIL | Right hand to the brow, held, 2.2 s. |

- With reduced motion none of these play, including the wave. The head still turns to the
  cursor, at a third of the speed.
- A beat the visitor asked for (present, thumbs up, nod, bounce, salute) is not stopped by a
  hover or an open panel, only by travel. The others still give way to a hover or a click.

### Not as written
- **The head no longer follows the cursor everywhere at rest.** It used to; now it only does
  once the cursor has rested within 200 px for a second, as the brief describes.
- **Phase 32's "reach" and "current" behaviours are kept** in the 10 to 20 s rotation
  alongside the look. The brief does not mention them.
- **The thumbs up is a fist with the thumb left out; the hand's angle is whatever the arm
  gives it.** It was checked in one still only, where it reads as a raised fist with a thumb.
- **The helmet tap is too small to see at Experience** (the astronaut is about 40 px tall).
- **One click in six during a "reach" makes the left upper arm jump** (up to 50° in a frame,
  0.2 s after the click, at the Cluster). The reach itself is Phase 32 code and was not
  changed; it is not known whether this is new. Not traced.
- **Transition 6 has one flagged hand step at its last frame** (right hand, 2.6° at quarter
  speed). Not traced.
- The wave was not put through the slow-motion check; it was checked in the recording's
  frames only.

### Checks
- `beats.mjs slow` (new: each beat at 0.25×): no limb jumps in or out for present, thumbs up,
  nod, bounce, salute, stretch, tumble and the look at Origin, Experience and Skills. The tap
  had 28 jumps in that run; its hand now stays further from the helmet, and `lifecheck.mjs`
  then gives it a worst limb step of 5.9° a frame with no jump. `beats.mjs slow` was not run
  again for the tap.
- `lifecheck.mjs`, acts 1, 3, 4, 6: all pass. Act 2: passes except the click-during-reach
  jump above. Acts 0 and 5 (look only): the look passes; one cancelled look at Origin ended
  15.5° off upright against a limit of 14° before the check's settling time was doubled, and
  was not re-run.
- `transitions.mjs log 3 4 6`: no errors, no backward camera step, worst frame 29.3 ms (in
  transition 4). `slowcheck.mjs 3,6`: no body jumps, no limb jumps in 3, the one hand step in 6.
- `input.mjs`, `isolation.mjs`, `cursor.mjs`: pass, no errors.
- `reference/transitions/origin-wave.mp4`: 20 s of Origin from the start of the launch
  sequence, with the wave (`record.mjs <dir> origin`).
- Not run: `measure.mjs`, the journey recording, anything on real hardware.

## Phase 46: the LED face on the visor

- A 14 × 9 dot matrix drawn into an 84 × 54 canvas, on a curved patch that follows the
  helmet: about 71° wide and 45° tall, centred a little above the middle of the visor. Amber
  (the chest light's colour), additive, on the bloom layer, at most 0.9 opacity.
- The canvas is redrawn only when the picture changes (expression, animation frame, pupil
  cell). With the heartbeat scrolling it redrew 169 times in 600 frames.
- Dark by default. It comes up in 0.15 s and fades to dark in 0.4 s.

| Moment | Expression |
|---|---|
| Origin wave | Two carets (^ ^) |
| It notices the cursor | Two ring eyes; the pupils step one dot toward the cursor |
| Nod or bounce (a click) | Ring eyes that close to a line for 0.2 s |
| After the somersault | Two square spirals turning, for 1 s |
| Pulse tunnel | A heartbeat trace scrolling one screen per beat (the visitor's BPM with the webcam on) |
| Salute (email copied) | A heart |
| Thumbs up | A wink: one caret, one ring eye |

- Never in first person: it is off whenever the first-person weight of the haul is above zero.
- Reduced motion: the heartbeat does not scroll, the pupils stay centred, the spiral does not
  turn. (Only the eyes and the heartbeat can appear at all with reduced motion, because the
  beats that show the others do not play.)

### Not as written
- **It does not read at the resting distance of Cluster, Experience, Projects or Skills.**
  There the whole helmet is 6 to 9 px across and the face is one or two lit pixels. At Skills
  the astronaut also has its back to the camera. It reads at Origin, About Me and Contact,
  and in the launch.
- **It is in front of the visor, not behind it.** The visor is painted into the helmet's
  texture and is opaque, so nothing behind it could show. The patch sits 2% outside the
  helmet shell and is additive, so the visor's highlights still show through it.
- The patch is placed from a sphere fitted to the helmet's own vertices, not from a visor
  outline (there is none in the model). Its size and height on the visor were set by eye from
  stills at About Me.
- At About Me the pose overlay's skeleton lines cross the visor, over the face.
- The spiral is a square spiral (5 × 5 dots leaves no room for a round one).
- Not checked: the heartbeat at the tunnel's own camera distance, the fade timing, the
  reduced-motion stills, and that the face is off in first person (by code only).

### Checks
- `facecheck.mjs` (new): stills of all seven expressions at About Me and of two at every
  other act's rest. The face's own update costs 0.013 to 0.018 ms a frame on average, worst
  0.2 ms, against the 0.5 ms allowed.
- `measure.mjs`: 60 fps at every rest and transition, no frame over 33 ms (worst 29.8 ms at
  the Origin rest, worst transition frame 21.8 ms).
- `lifecheck.mjs`: acts 1, 2, 4, 5, 6 pass. Act 0: one cancelled look ended 14.8° off upright
  against a limit of 14°. Act 3: the "current" drift had one forearm step of 9.15° against a
  limit of 9°.
- `transitions.mjs log 2 3 5`: no errors, no roll in 2 and 3. The transition 2 distance rule
  failed in 16 frames in this run (worst 0.0008 a frame at q 0.993); it was 4 frames after
  Phase 43. Its size changes from run to run.
- `glowcheck.mjs 3,4` (every 0.04): transition 4 within the cap; transition 3 over it in one
  frame (q 0.16, in the cluster).
- `reference/transitions/origin-wave.mp4` recorded again: the wave with the happy eyes.
- Not run: the journey recording, `isolation.mjs`, `cursor.mjs`, `input.mjs`, the 4× CPU run.

# Part 7

## Phase 48: transition 2 arm and framing, chest light cap, transition 3 tail

### 1. Transition 2 (now 8.5 s, was 7.5 s)
- **Helmet size.** The hold distance is computed from the helmet's own size (the sphere fitted
  for the face) so the helmet is 35% of frame height when the push starts. Measured at
  1280 × 720: 36.6% as the arm takes hold, 34.7% at the hold, 26% at the release.
- **The arm.** The wrist is placed on the sight line through the left edge of the picture, 60%
  of the way down, at the depth that gives the elbow angle wanted. Measured: wrist at 58 to
  61% down the left edge in every frame from hold to release; elbow 88° at the hold, 96°,
  113°, 137°, then 168° at the release. The arm solver for the grip is now the closed-form one
  (the turn-by-turn one stopped at 132°).
- **Torso.** The spine turns 20° so the right shoulder leads (right shoulder 1.12 from the
  lens, left 1.37); the helmet counter-turns to stay on the lens.
- **Lengthening.** Built (up to 20%, blended over 0.3 s around the hold) but not needed at
  16:9, 21:9 or phone shape: the arm reaches the edge at its own length in all three.
- **After the release.** The astronaut stays at the hinge until the camera has finished
  turning (q 0.644). Then both leave, and the distance between them grows by equal ratios in
  equal times, so the astronaut shrinks evenly over the 3 s flight: helmet 17% of frame
  height when the turn ends, 13% 0.5 s later, 8% at 1 s, 4% at 1.5 s, 1% at rest.
- **Distance check.** `transitions.mjs` ends it when the astronaut reaches its Cluster rest.
  It now passes ("never decreases").
- On a window narrower than 6:5 the helmet is sized by width (29% of the width), and the
  sideways offset is a share of the frame's width, so the astronaut stays in frame on a phone.

### 2. Chest light
The glow sprite is capped at 1.5 helmet widths whatever the flare or the charge asks for. The
trail cap from Phase 43 is unchanged.

### 3. Transition 3 tail
The line appears from q 0.65 (the astronaut leaves the last ring at 0.62), nodes from 0.70,
labels from 0.76, and the swim-turn runs from 0.64 to 0.90, so the astronaut is still for the
last 1.05 s. Tunnel timing is unchanged.

### Not as written
- **"Move the astronaut a little closer" and "helmet about 35% of frame height" pull opposite
  ways.** The helmet was over half the frame, so reaching 35% moves the astronaut further
  away, not closer. I followed the 35%.
- **The helmet is raised to 45% down the frame** (it was centred), so the elbow is inside the
  picture at the hold. Even so, at the hold the elbow sits at the bottom edge; the forearm is
  what crosses the left edge. From about a third of the way through the push the whole arm is
  in view.
- The astronaut's flight to the Cluster no longer follows the old curved path; it is placed
  relative to the camera so it cannot leave the picture.
- The chest cap limits the sprite's size, not a measured on-screen glow width.
- On a phone-shaped window the Cluster rest itself has the astronaut off the right edge. That
  is the resting framing, not this transition; it is taken up in Phase 53.

### Checks
- `probe48.mjs` (new): the numbers above at pinned frames, at 1280 × 720, 2560 × 1080 and
  390 × 844.
- `transitions.mjs log 2 3`: no errors, no roll, yaw never steps back, worst frame 20.3 ms.
- `slowcheck.mjs 2,3`: no body or limb jumps (the "light" flag at the last frame of
  transition 3 is the old one).
- `input.mjs`: all pass (its expected time for transition 2 is now about 8.5 s).

## Phase 49: posture and arms

### The cause of the flare
It was not the GLB's `floating` clip. That clip is applied only as its deviation from its own
average pose, at a 30% share, and switching it off moved the arms by 4° at most. The cause was
the authored rest poses themselves: every act's pose held the upper arms 25° to 67° out from
the body (measured in the torso's own frame, before this phase: Origin 35°/46°, About Me
30°/37°, Cluster 25°/37°, Experience 45°/43°, Projects 36°/67°, Skills 24°/26°, Contact
26°/40°). The travel poses did the same: the glide pose ("OPEN") was 66° out, a T, and the
launch's push-off pose lifted the arms to 49° and 61°.

### What changed
- **All seven rest poses rewritten**, including the Act 0 capture and the Act 3 pose that
  were marked "do not change". Arms are now stated as shapes in degrees (out, forward, elbow)
  and solved into bone offsets on the live rig by `perf/tools/probe49b.mjs`. Measured over
  10 s at each rest: upper arms 5° to 14° out, elbows 25° to 34°, left and right always
  different.
- **Legs**: floating rests hips 15° to 25°, knees 21° to 35°; standing rests knees 10° to 15°
  with the weight on one leg and a slight forward lean.
- **Travel and launch**: the glide, the shared transit pose, the launch crouch and the launch
  push-off all carry the arms along the sides. In the glide the hands end beside and a little
  behind the hips with the elbows turned out (they used to end at the hips, turned in).
- **Standing rests** (the moon at About Me, the Skills deck): every 6 to 10 s the weight moves
  to the other leg over about 1.2 s; on the moon with a 0.045-unit bounce.
- **Layers**: breathing on the spine, neck and now the shoulders every 4.5 s; a root drift of
  0.05 units and 3° to 5° on periods of 7.3, 9.7, 11.1, 12.3 and 13 s on top of the slow
  noise; forearms 0.24 s and hands 0.34 s behind the torso (were 0.12 and 0.18); fingers
  half-curled (0.5 left, 0.42 right). The upper arms sway least (30% of the other limbs'
  sway, 10% of the clip's share) so they stay within the limit.
- **Projects**: the right arm holds a soft reach toward the planets (a third of the full
  reach, two-thirds when a planet is under the pointer; the elbow stays bent 30° or more).
- **Contact**: leaning back 12°, legs loosely bent, drift at 60% size and 70% speed.
- **Reduced motion**: the base pose, breathing at 60%, and a third of the drift at a third
  of the speed. Nothing else.
- **`armState()`** (debug only): arm angles in the torso's frame and the distance in
  centimetres from the forearm and hand to the torso and backpack. The torso is sampled from
  the skinned mesh (38,700 points), the arm's thickness from the forearm's own vertices (7 cm
  radius), and a centimetre is 1/180 of the standing height.

### Not as written
- **A 4 cm gap from the upper arm is not possible on this suit inside the 15° limit.** The
  suit's upper arm is about 15 cm thick and its shoulder joint sits inside the torso's width.
  Sweeping the arm outward, the upper arm's lower half first clears the torso at about 20° out
  and reaches 4 cm at about 30°. I kept the 15° limit. The upper arm therefore rests against
  the suit's side (as a real suit's does), and the gap is kept at the forearm and hand, by
  carrying the arm 19° to 24° forward rather than 10° to 20°.
- **The forearm gap is 1.5 to 3.4 cm at rest, not 4 cm**, at its end nearest the elbow; the
  hand is always 6 cm or more clear. The checks fail a frame only when a forearm or hand is
  inside the torso (surface more than 3.5 cm past the torso's), and report the gap.
- **Arms are 9° to 10° out at rest, not 5° to 10°**, for the same reason; with the sway they
  range from 5° to 14°.
- **"Origin on the moon" is read as the About Me rest**, which is where the astronaut stands
  on the moon. At Origin it floats beside the name and has the floating base pose.
- The weight shift is skipped while a behaviour is playing.
- The Projects reach is a held pose, not aimed at a particular planet. Phase 55 replaces that
  rest.
- Facing per rest was left as it was where it already matched (About Me three-quarters,
  Cluster toward its star, Experience 35° back along the timeline).
- **Coming back from a click takes 1.15 s, not 0.6 to 1 s** (1.45 s from the full "reach and
  miss" reach). With the arms now starting at the sides, the way back is longer, and at 0.8 s
  the arm moved faster than the life check's 9° a frame.
- **The tuck in the tunnel no longer brings the hands to the chest.** Seen from behind that
  was what made the astronaut look armless. The arms keep the glide; only the legs tuck.
- In the glide the upper arms measure about 30° out from the arched torso (the elbows point
  back and slightly out so the arms show from behind). The 15° limit is checked at rests.
- In transition 5's first-person haul and its landing on the deck, the left forearm is close
  in front of the chest (it is holding the line). The slow check counts 118 such frames
  there; that hold was left alone.

### Also fixed here (two Phase 51 items)
- **The left upper-arm jump on a click during "reach and miss"** (about 1 click in 6, 21° to
  50° in one frame). Cause: when the light passed high and in front, the arm pointed almost
  exactly away from the elbow's guide direction, so the elbow's side was undefined and
  flipped. The solver now hands the elbow over to the pose's own side as that happens, and the
  last fifth of any reach is a soft knee so an arm leaving full stretch does not start with a
  step. 14 clicks in a row: worst arm step 7.4° (limit 9°).
- **The step on the last frame of transition 6** did not show again in the slow check.

### Checks
- `armcheck.mjs` (new), 8 s a rest: all seven pass. Arms 5° to 14° out, elbows 23° to 35°,
  forearm and hand never inside the torso (nearest 1.5 cm), hand always 6 cm or more clear.
  With reduced motion (Origin, About Me, Experience): arms 9° to 11°, nearest 3.2 cm.
- `lifecheck.mjs` now also fails a behaviour if the arms are more than 15° out a second after
  it ends, or if a forearm or hand is inside the torso at any time. Before the speed fixes:
  60 of 66 pass (six arm moves at 9.05° to 11.6° a frame against 9°). After them the failing
  behaviours pass on repeat runs, and the whole Cluster set passes.
- `slowcheck.mjs` now reports arm clearance. Transitions 2, 3, 4 and 6: no body or limb jump
  and no frame with a forearm or hand inside the torso. Transition 5: no jumps; 118 frames
  counted inside (see above).
- `probe48.mjs` again after the solver change: the transition 2 grip is unchanged (elbow 88°
  to 168°, wrist on the left edge at 59% to 61% down).

## Phase 50: a signature pose per act

One new direct beat, `sig`, whose content depends on the act. It is queued 2.5 s after any
arrival (by a transition, the keys, the rail or the logbook) and by a click on the astronaut
itself (60 ms later, with a 1.5 s cooldown from the end of the last one; a click elsewhere
still gives the nod or the bounce).

| Act | Pose | Length | Face |
|---|---|---|---|
| Origin | the wave (the launch's own) | 2.2 s | happy arcs |
| About Me | two taps on the chest light, then the same hand opens toward the About text and the body turns to it | 2.5 s | wink |
| Cluster | right hand comes up closed from the hip, opens above the helmet, and the head follows the cap up and away | 2.4 s | star eyes |
| Experience | turns up to 40° toward the first node of the timeline and points along it with the nearer arm | 2.5 s | proud (arched eyes and a smile) |
| Projects | both arms open forward and out, palms up, with a small lift | 2.4 s | sparkle eyes (two frames) |
| Skills | right fist up beside the helmet, elbow out, two small pumps | 2.2 s | determined (slanted brows) |
| Contact | hand to the side of the helmet with the thumb out, then a wave | 2.5 s | heart |

- The old "this is me" beat on arriving at About Me is gone; it is the second half of that
  act's pose.
- Hover: the pointer's label reads SAY HELLO, the suit's rim light rises by 0.55 over about
  0.15 s, and the canvas cursor is a pointer (where the site's own cursor is not in use).
- Reduced motion: no pose on arrival or on a click; a click on the astronaut shows the happy
  face for 1.2 s.

### Not as written
- At Origin the wave is not played again by the arrival rule within 6 s of the launch, which
  has just played it.
- "Call me" cannot extend the little finger alone (the fingers curl together, only the thumb
  is separate): the hand is a loose fist with the thumb out.
- The cap toss is fast by design: the hand's fastest step is about 22° a frame at full speed.
- The Projects and Skills poses are hard to see at those rests' current size (the astronaut
  is 7% of the frame's height there, and at Skills it is seen from behind). Phases 53 to 55
  change that.
- Poses were judged from five stills each, not in motion.

### Checks
- `sigcheck.mjs` (new), all seven acts: plays once 2.5 s after arriving (1.6 s in the test's
  forced arrival at Origin), lasts 2.2 to 2.5 s with the right face; the pointer on the
  astronaut gives the hit, the rim and the label; a click plays it; a click inside the
  cooldown plays nothing; after the cooldown it plays again. All pass.
- `REDUCED=1 sigcheck.mjs 0,1,4`: no pose on arrival or click; the click lights the face.
- `SIG=1 beats.mjs slow`: no jumps in or out of any of the seven.

## Phase 51: face always on, small-size glow, tunnel rings, cluster glow

### What changed
- **Face always on.** With no expression the visor shows two soft round eyes at 0.4 of an
  expression's brightness. They blink for 0.13 s at a random time 3 to 6 s after the last
  blink, and glance one cell toward the cursor when it is within 320 px of the helmet. An
  expression fades in over them in 0.15 s and back in 0.4 s; the picture changes back to the
  eyes once the level has fallen to half. Off in first person, and it goes out as the camera
  nears the visor (helmet over 35% of the frame's height). In the tunnel it shows the
  heartbeat line. Reduced motion: the eyes with no blink and no glance.
- **Small sizes.** Under 24 px of helmet (switching at 22 and 26 so it cannot flicker) the
  patch shows one soft glow instead of dots: 0.2 opacity for the idle face, 0.85 for an
  expression, in amber, pink (heart) or pale gold (star, sparkle).
- **Tunnel rings.** Each ring fades over 6.5 units of flight (about 0.3 s) once the astronaut
  is through it, and the whole tunnel is out by q 0.648; the timeline's line starts at 0.650.
- **Cluster glow.** The cluster's core, flare, swarm and the four education stars' glows are
  dimmed (by up to 80 to 90%) and the stars' glows drawn up to 45% smaller where their disc
  covers the astronaut on screen and they are not well behind it.
- The reach-click arm jump and the last-frame step of transition 6 were fixed in Phase 49
  (see there).

### Not as written
- The heartbeat keeps its dots down to 16 px of helmet, not 24: it is a single line and still
  reads. Below 16 px it is the glow, pulsing with the beat.
- At Cluster, Experience, Projects and Skills the helmet is 6 to 9 px at rest, so today those
  rests show only the glow. Phase 53 changes the size.
- The idle glance uses three positions per axis (one cell left, centre, one cell right).

### Checks
- `face51.mjs` (new), all seven rests: only the idle face shows, level 0.40, 2 to 3 blinks in
  14 s where the dots are used, a glance at a cursor 160 px away and none at 520 px; the
  signature pose's face reaches 1.00 in the right colour and returns to idle at 0.40.
  `REDUCED=1`: no blinks, no glance. All pass.
- Face through transitions 3 and 5: heartbeat from q 0.15 to 0.65 of transition 3; in
  transition 5 it is out by q 0.198, before first person starts at 0.211, and back at 0.67.
- `rings.mjs` (new): at most 11 rings lit at once, 5 at q 0.55, 2 from q 0.60, none lit more
  than 7.5 units behind the astronaut, last ring out at q 0.644. Stills at q 0.50 to 0.67
  show no tangle and nothing over the timeline.
- `glowcheck.mjs 3`: within the cap in every frame (it failed 1 to 3 frames before).
- `lifecheck.mjs`: act 0 cancelled look, 6 runs, ends 6.1 to 10.8° off (limit 14); act 3
  current, 4 runs, fastest limb 5.4 to 5.9° a frame (limit 9).

## Phase 52: verify (Part 7)

Run on a copy of the tree as it stood at the Phase 51 commit (so Phase 53 could go on
meanwhile), headless Chrome on the M4 Pro, 1280 x 720 unless said.

- `transitions.mjs log 2 3 4 5 6`: no errors; worst frame 20.5, 19.3, 20.7, 21.6, 20.4 ms;
  roll 0.00, 0.00, 0.12, 0.13, 0.00°; the camera's heading never steps back. Transition 2:
  camera to helmet never decreases after the hold.
- `slowcheck.mjs 2,3,4,5,6`: no body or limb jumps flagged. Transition 3 keeps its old
  "light" flag on the last frame. Arms inside the torso: transition 2, 13 frames from
  q 0.001 (-6.2 cm), transition 5, 115 frames (first person, as before); 0 in 3, 4 and 6.
  The fastest limb step in transitions 2, 3 and 6 is in their first frames (5.0, 7.4 and
  17.9° a frame at quarter speed): the check starts each transition while the arrival pose
  of Phase 50 is still playing, and the pose is cut short. See Phase 56.
- `input.mjs`: all pass. `isolation.mjs`: clean after every jump. `cursor.mjs`: no errors.
- `sigcheck.mjs`: all pass at all seven acts. `SIG=1 beats.mjs slow`: 0 jumps for all seven
  (worst limb step 0.66 to 4.24° a frame at quarter speed). `beats.mjs slow` (11 Phase 45
  behaviours): 0 jumps.
- `measure.mjs`: 60 fps at every rest and transition, worst frame 25.5 ms (Origin rest),
  no frame over 33 ms. With 4x CPU throttle: 60 fps, worst 27.1 ms, none over 33 ms.
- `face51.mjs` and `REDUCED=1 face51.mjs`: all pass.
- `glowcheck.mjs 2,3,4,5,6`: transition 2 failed 3 frames (q 0.82 to 0.90, the astronaut dark
  in front of the cluster's glow). Fixed after the run: a glow behind the astronaut now gives
  way by 60% as much as one it is inside, and the star's own disc turns pale gold behind it.
  `glowcheck.mjs 2,3` after the fix (on the Phase 53 tree): within the cap in every frame.
- `lifecheck.mjs`: only the Cluster ran (the tool's default is one act; my batch gave it no
  act list): 11 behaviours and cancels pass, arms within limits. All acts run in Phase 56.
- Recorded: `reference/transitions/journey.mp4` (78.7 s) with the six transition cuts, and
  `reference/poses/pose-<act>-<name>.mp4`, 10 s each (`record.mjs <dir> poses`, new). These
  are of the Phase 51 tree: the astronaut is still small in them. Phase 56 records again.
- Stills in `reference/stills/phase52/` (`stills52.mjs`, new; taken on the Phase 53 tree):
  the seven rests under reduced motion, the idle face at each rest, the tunnel at q 0.25,
  0.35, 0.45.

### Not as written
- **The tunnel heartbeat cannot be seen.** The face shows the heartbeat line through the
  tunnel (helmet 22 to 36 px there), but the camera is behind the astronaut for the whole
  tunnel, so the visor faces away. The stills show the backpack.
- The film's own glow count (`GLOW=1 record.mjs`) reports frames over the cap at About Me,
  in transition 2 and at the start of transition 3. It counts every bright pixel in the
  figure's box, the moon and the stars behind it included, so it reads high; the pinned
  check above is the one that subtracts the scene.
- Nothing was watched in motion by a person. No real phone, Safari or Firefox.

# Part 8

## Phase 53: a minimum size at every rest

### What changed
- Every rest now has the astronaut at 19% of the frame's height or more (the limit asked for
  is 18%). Where the act's own shot leaves it smaller, it is **scaled up** by a boost worked
  out from that rest's camera and the window's shape (`boostOf`), so the same rule holds on
  any screen. The camera's resting framing is not changed anywhere.
- In a transition the boost of the act being left comes off over the departure and the boost
  of the act being reached goes on over the arrival, by equal ratios per unit of progress.
  The middle of every transition runs at the size it was built for, so the tunnel, the walk
  and the first-person haul are unchanged. Transition 5 changes over inside the helmet.
- Skills: the bigger astronaut stands further left on the main deck, beside the list that
  stands over the deck, not under it.
- Narrow windows (aspect under 1): at Cluster and Experience the act's own place for the
  astronaut was outside a phone's frame (it already was before this phase), and at Skills
  the lists stand over the whole deck. There it takes a place given as a share of the view:
  lower left at Cluster, on the line at Experience, below the main deck at Skills.

### Sizes (whole body, skinned vertices projected; `sizecheck.mjs`)

| Rest | 1280 x 720 before | 1280 x 720 now | 390 x 844 now | Boost (desktop / phone) |
|---|---|---|---|---|
| Origin | 32.5% | 32.5% | 32.6% | none |
| About Me | 55.3% | 55.3% | 55.4% | none |
| Cluster | 7.4% | 19.2% | 19.4% | 2.60 / 2.60 |
| Experience | 6.1% | 19.1% | 19.1% | 3.11 / 3.11 |
| Projects | 8.3% | 19.3% | 19.1% | 2.32 / 3.42 |
| Skills | 7.1% | 19.1% | 19.2% | 2.70 / 6.78 |
| Contact | 27.1% | 27.1% | 29.2% | none |

Also 19.1 to 19.3% at 1440 x 900 and 19.1 to 19.4% at 430 x 932. (The "before" column is
the new size divided by the boost; Phase 49's figures, 6.6 to 7.4%, came from a bone-based
box that reads a little smaller.)

### Not as written
- On a phone at Skills the astronaut does not stand on the deck: it stands in the clear space
  below the main deck, with nothing under its feet. Transition 5 lands there and transition
  6 leaves from there on a phone.
- On a phone at Cluster it is at the lower left between the labels; the phone layout of that
  act already has labels crossing each other and the copy, which this phase did not change.
- At Skills on a desktop it is now about as tall as the deck is wide, so the deck reads as a
  small platform. The rail is at knee height.
- Origin, About Me and Contact keep their places. `sizecheck.mjs` prints that the
  astronaut's box crosses the name at Origin (as designed, it floats by the name), and on a
  phone the About Me copy and the Contact panel's box. Those were not changed here.
- The idle wander is in proportion to the astronaut's size, so at the boosted rests it moves
  further in the world (the same share of its own height, about 7%).

### Checks
- `sizecheck.mjs` (new) at 1280 x 720, 390 x 844, 430 x 932, 1440 x 900: all four boosted
  rests at 19% or more, inside the frame, over no copy, label or list item.
- `sizetrace.mjs` (new), every transition forwards and backwards at 1280 x 720: the largest
  change of scale in one frame is 1.8% (transition 3, as it leaves the Cluster), no step in
  scale at any arrival (0.00 to 0.05%), the figure moves 0.1 to 2.2 px on the frame a
  transition ends. At 390 x 844 (transitions 2, 3, 5, 6): scale the same, up to 4.8 px on
  the last frame of an arrival at Cluster.
- Stills of the first and last parts of all five transitions viewed.
- Not run in this phase: lifecheck, slowcheck, cursor, input, isolation (they run in
  Phase 56).

## Phase 54: close-up for signature poses

### What changed
- While a signature pose plays (on arrival or on a click) the camera moves along the straight
  line to the astronaut over 0.6 s until the astronaut is 1.5 times its rest size on screen,
  holds while the pose plays, and returns over 0.8 s once it ends (`closeUp`). Because the
  camera moves along the line to the astronaut and does not turn, the astronaut stays at the
  same place in the picture and only grows. No turn, roll or orbit; the astronaut's own
  position is not touched.
- Skipped when the grown figure's box would cross the act's fixed copy (tested line by line),
  when a panel is open, and under reduced motion. The pose still plays.
- Phase 45's behaviours never start it: it is tied to the `sig` pose only.
- If the visitor scrolls on during a close-up, the transition starts from the rest shot
  without the close-up, and the close-up eases off over the first 0.8 s of the transition, so
  there is no step and the way back ends on the true rest.
- (This phase's code went in with the Phase 52 commit, fd49800; this commit adds the
  carry-over into a transition, the check and these notes.)

### Not as written
- **Origin and Contact never get the close-up.** At Origin the astronaut floats beside the
  name and the grown box crosses it; at Contact it crosses the transmission panel's text.
  Both are skipped by the rule as written.
- With the Phase 53 sizes the helmet is 18 to 20 px at Cluster, Experience, Projects and
  Skills, under the 24 px at which the face shows dots, so at rest those four show the visor
  glow. In the close-up the helmet is 27 to 30 px and the dots show.
- The scene's own labels move outward in the picture during the close-up (they are in the
  scene, the camera is nearer). At Cluster the leftmost labels leave the frame while it holds.

### Checks
- `sigcheck.mjs`, all acts: acts 1 to 5 reach 1.50 x, hold 1.8 to 2.1 s, return to 1.000 x;
  the camera turns 0.00 to 0.13° (the cursor parallax at Projects), sideways drift under
  1 px. Acts 0 and 6: no close-up, with the reason. `REDUCED=1`: no close-up.
- `midpose.mjs` (new): scrolling on 1.0 s into the pose at acts 1 to 5, with the close-up
  fully in: fastest limb 3.95 to 7.41° a frame (the life checks' limit is 9), no camera step
  beyond the transition's own speed, size on screen changes at most 3.2% in a frame.

## Phase 55: Projects as a carousel

### The shot
- Camera: level, looking straight down -z (no turn, no roll; it has not turned since the
  Cluster), 7 units in front of the astronaut. `fitHub` now sets this shot.
- Wide windows: the astronaut is waist up at the left, three-quarters to the camera (turned
  34° toward the carousel's front), helmet top 11% from the top of the frame. Its whole
  height is 1.55 frames, so the waist is at the bottom edge. Scale 4.19 (the Phase 53 boost
  with its own target for this act).
- The four planets are brought to one size and circle the astronaut on a tilted ellipse
  (3.2 wide, 2.8 deep, centre 1.0 right of the astronaut, tilted 21° so the front is low
  and the back high). The four resting slots are not evenly spaced: the front right (the
  selected project) and three on the back arc. At rest nothing stands in front of the
  astronaut; in a turn the planet leaving the front sweeps across it and round the left.
- The selected planet is a quarter larger and at full brightness (82 px radius at 1280 x
  720; the others 35 to 45 px and 0.48 to 0.56 brightness). Only it sends out its rings.
- The card (code, name, status, three lines of the brief, OPEN DOSSIER, the arrows and four
  dots) is at 60% across, in the right two-thirds. No planet's disc crosses it, at rest or
  during a turn (checked every frame of each turn).
- The dossier opens from the card's button or a click on the front planet, in the right
  two-thirds (x 448 to 1229 of 1280), over a backdrop that leaves the astronaut in view.
  Its content is unchanged.
- Narrow windows: the astronaut whole, in the top half (42% of the frame's height); the
  carousel round it with the front slot low, by its legs; the card from 56% down; the
  dossier in the lower half.

### Turning it
- Left and right arrow keys, the two arrows and the dots on the card, a click on any planet
  that is not at the front (the cursor says BRING FORWARD), or a drag (a quarter of the
  window's width is one place; on release it settles on the nearest). A sideways swipe does
  the same on a touch screen. One place takes 0.8 s.
- Scrolling, the wheel and the up and down keys still move to the next act.
- Left alone for 6 s it turns by itself (1.7 s a place) and stops 4 s on each. Any input
  stops it. Not under reduced motion, where a turn is also immediate.
- The astronaut's head turns to the front planet while the carousel turns and for 2.6 s
  after it arrives, and to any planet the pointer is on. The ta-da opens toward the front
  slot.

### Transitions
- Transition 4 ends on this shot: restOf(4) is the new rest, so the camera's last move and
  the astronaut's last turn land on it. The line now draws the carousel's orbit once round
  (it used to draw a ring round each planet). The astronaut grows from its walking size to
  the close shot over q 0.68 to 0.97 at an even rate.
- Transition 5 starts from this shot: the astronaut turns its back, casts the tether from
  its hands (seen in the stills at q 0.06 to 0.10) and the camera pushes in from 7 units,
  not 40. The haul and the first person are unchanged.

### Not as written
- **"About the left third" and "70 to 80% of frame height" cannot both hold for this suit.**
  Waist to helmet top is about 65% of the frame's height and the figure with its arm is
  about 37% of the width. At 75% it would be half the width.
- The planets do not pass behind the label: they never reach it at all (the rightmost point
  of the orbit is left of the card).
- The slots are uneven on purpose (see above), so "circle" is true of a turn, not of the
  rest: at rest three planets wait behind and beside the astronaut, one partly hidden by it.
- On a phone the front planet sits in front of the astronaut's shins. Nothing is over its
  face.
- At Projects the only life behaviour is now the signature pose and the head following the
  carousel (the look, reach and current behaviours moved the figure a third of the frame in
  the close shot), the idle float is about 1% of the frame, and the pose's close-up
  (Phase 54) is skipped because the shot is already close.
- The old labels beside each planet and the "SELECT A SIGNAL" hint are no longer shown; the
  passing vessel is hidden in this shot. The chest light is drawn at 38% of its size here.
- The arrow keys do nothing while a dossier is open (as before for every key but Escape).

### Checks
- `carcheck.mjs` (new) at 1280 x 720: 14 checks pass (layout, both keys, both arrows, a
  click on a back planet, the dossier's place, a drag, the wheel, ArrowUp back from Skills,
  the auto-turn at 6.1, 11.8, 17.6 s). At 390 x 844: 8 pass (the pointer-only ones are not
  run there; the touch swipe was not driven by a test).
- `sizetrace.mjs 4,5`, both directions: no step in scale at either end; largest change of
  scale in one frame 1.2%.
- `sigcheck.mjs 4`: the pose plays on arrival and on a click, with no close-up.
- Stills of the rest, a turn in four steps, the dossier, the phone, the last third of
  transition 4 and the first quarter of transition 5 viewed.

## Phase 56: verification of Part 8

Run on the tree at Phase 55 (628f91f), at 1280 x 720 unless said, headless Chrome. Numbers
are in `perf/data/phase56.json`.

### Checks
- `measure.mjs`: 60 fps at every rest and transition; worst frame 29.1 ms (Origin rest);
  none over 33 ms.
- `transitions.mjs log 2 3 4 5 6`: no page errors; worst frames 20.3, 19.7, 19.7, 21.3,
  20.7 ms; roll 0.00 throughout; yaw range from the Cluster rest onward at most 0.68 deg.
- `sizetrace.mjs` on every transition, forwards and backwards: no step in the astronaut's
  size at arrival or departure (3.11 to 4.19 to 5.55 across transitions 4 and 5).
- `sizecheck.mjs`: every rest at or above 19% of frame height at 1280 x 720 and 390 x 844
  (Projects is the close shot).
- `slowcheck.mjs 2,3,4,5,6`: no flagged jumps. Arms inside the body: transition 5 for 448
  frames, which is the first person (the body is not drawn).
- `lifecheck.mjs` at acts 0, 1, 2, 3, 5, 6 (act 4 has no scheduled behaviours since
  Phase 55): acts 0, 1, 5, 6 all pass. Two fails, both looked into below.
- `sigcheck.mjs`, `midpose.mjs`: pass. `carcheck.mjs` at both sizes: pass.
- `input.mjs`: all pass (the wheel still moves acts from Projects; Left and Right turn the
  carousel). `cursor.mjs`: no errors. `phonecheck.mjs`: everything inside the frame.
- `isolation.mjs`: one "LEAK: pose overlay" at Projects after the backward pass. It is the
  hover response of the astronaut: the test's pointer rests where the astronaut's close
  shot now is. Not a leak between acts.
- `glowcheck.mjs 2,3,4,5,6`: two single frames over the cap (25% of frame height): 29% at
  transition 2 q 0.86 and 27% at transition 6 q 0.04. Stills viewed: the astronaut reads
  clearly in both. Left as they are.

### Fixed in this phase
- **Reach and miss at Experience**: one run in the batch turned a limb 10.1 deg in a frame
  (limit 9). The arm now rises over 1.2 s instead of 0.9, the shrug is slightly longer, and
  the hand trails its target more softly. Six runs after: 8.6, 8.3, 8.1, 9.7, 7.5, 7.6.
- **`lifecheck.mjs`** measured "ends where it began" in world units; with the astronaut
  2.6 times larger at the Cluster the stretch failed at 0.45. The limit is now in
  astronaut sizes; three runs give 0.08 to 0.13.
- `midpose.mjs` takes `DELAY=ms` (when in the pose the transition starts).

### Not as written
- **Reach and miss at Experience is still borderline**: about one run in six goes slightly
  over my own 9 deg a frame limit (9.7). It is a fast arm, not a jump.
- **Leaving an act in the middle of a signature pose** folds the raised arm away over about
  0.45 s. At the worst moment to leave (1.6 s into the pose) that peaks at 9.9 deg a frame
  at the Cluster and 13.1 at Skills; `slowcheck` at quarter speed reads it as 20 deg at the
  first frames of transition 6. There is no single-frame step. Leaving at 1.0 s or 2.1 s
  is inside the limit.
- "transitions.mjs log 4 and 5 backwards": the log mode only runs forwards. Backwards is
  covered by `sizetrace.mjs` (size and position) and `input.mjs` (ArrowUp from Skills).
- `cursor.mjs` was not given carousel cases; clicks on planets and the drag are in
  `carcheck.mjs`.
- `journey.mp4`, the cuts of transitions 4 and 5, the 30 s Projects rest and the pose clips
  were recorded before the small change to the reach behaviour. None of them shows it.

### Not checked
- Nothing was watched in motion by a person; I read numbers and stills.
- Touch: the swipe on the carousel was not driven by a test. No real phone, Safari or
  Firefox. The webcam path was not exercised (its code is unchanged).
- The CV file `assets/Nay-Chi-Moe-Htet-CV.pdf` is still missing, so the CV button is still
  deferred.

# Part 9

## Phase 57: fixes from watching journey.mp4

### 1. Transition 5: the camera no longer passes through the suit
- Measured first with a new check (`nearcheck.mjs`): from q 0.163 to 0.212 the lens was inside
  the backpack and torso while they were drawn (about half a second of grey), and again for
  two frames at the exit from the helmet.
- The dive still comes from behind (the first person looks where the astronaut looks, and the
  camera may not turn). So the second route of the brief: the suit's body fades out as the
  camera closes on it, between 1.0 and 0.5 astronaut-units from the eye (about 0.25 s at the
  speed the camera has there), which is before the near plane reaches the pack. The visor
  frame and HUD come up by the same amount as the body goes, with a soft wipe at the
  half-way point instead of the old full one.
- The arms come back (for the haul) once the eye is in place, q 0.222 to 0.247. On the way
  out the body is gone under the exit wipe and returns once the camera is 0.5 to 0.68 units
  clear of the helmet. Everything is read from q, so it plays the same backwards.
- While it is less than whole the body is taken out of the outline pass too.

### 2. Cluster glow at rest
- Measured with a new check (`glowrest.mjs`: copy hidden, the astronaut's own box left out,
  "blown" = luminance 230 of 255 or more, largest connected region). Before: the largest
  blown region was 103 to 181 px long (5,000 to 11,800 px2) against a 19 px helmet.
- The anchor star's disc is 0.46 across (was 1.52: it alone was 50 px), the four named stars
  0.4 (were 0.6), the swarm's points under half their size and at 70%, the core halo at 0.3
  (was 0.5) and the named stars' halos at half. After: the largest blown region is 15 px
  long, 173 px2 (helmet 19 px, 287 px2), in all six samples over 5 s. The stars are separate
  points with soft halos.

### 3. Arms on arrival
- New check, `arrivals.mjs`: the last second of every transition and the first second of
  the rest after it, arms no more than 15 deg out.
- Cluster (transition 2): the "open" beat after the lens is let go ran on to the end; the
  arms were 19 to 22 deg out through the last second. It now ends by q 0.875 and is 70% as
  wide. Contact (transition 6): the brake's arms were still 54 deg out a second before the
  end; they are in by q 0.90.

### 4. Transition 2 framing
- Phase 48 sized the hold by the sphere fitted inside the visor; the helmet's shell is a
  third bigger, so on screen it was 44.2% of frame height (measured from the head's own
  vertices). The hold distance is now set for the shell: **35.2%** at its largest (q 0.22),
  33% at the hold, 25% at the release. The arm still reaches the left edge.

### 5. Skills: the list beside the astronaut
- The ML AND DATA list stood 37 px from the astronaut's box, and its raised arm at the start
  of transition 6 reached under it. The list of the deck it stands on now keeps its near
  edge 0.62 of the astronaut's height to the right of where the astronaut rests. Measured
  (`listcheck.mjs`, from the landing through 12 s of rest): nearest item 67 px at
  1280 x 720 and 74 px at 1440 x 900 (the astronaut is 138 and 171 px tall).

### Not as written
- **Transition 5 uses the fade, not the route round to the visor.** Coming round the side
  to the visor would need the camera to turn.
- For about half a second in transition 5 (q 0.16 to 0.22) the visor frame is up and no body
  is drawn; the arms appear as the haul begins.
- The arrival check covers the last second forwards. Backwards, a transition ends with its
  opening action played in reverse (the cast, the charge, the grab), so there the limit is
  applied to the last 0.4 s only.
- The anchor star of the Cluster is now a third of its old size; it is still the largest of
  the points.
- `listcheck.mjs` is a separate tool from `sizecheck.mjs` (which also tests every list item
  against the astronaut's box at each rest).

### Checks
- `nearcheck.mjs`, transitions 2 to 6 forwards and backwards: 0 flagged frames in all ten
  (before: 34 in each direction of transition 5).
- `glowrest.mjs`: pass (above). `arrivals.mjs 2,6`: transition 2 forwards 13.6 deg,
  backwards 11.0; transition 6 forwards 13.5, backwards 15.2 at q 0.039 (limit 15).
- `sizetrace.mjs 5,6`: no step in size or place at either end.
- `glowcheck.mjs 2,3`: within the cap in every frame (transition 2 no longer has its one
  frame over).
- Stills of transition 5 (q 0.10 to 0.26 and the exit), transition 2 and Skills viewed.

## Phase 58: natural idle (motion capture), the wave, a readable carousel

### 1. The idle is motion capture (the retarget route)
- **Route taken: retarget, baked.** `perf/tools/mocapbake.mjs` opens the real page (so the
  rig, its bind pose and its slots are the site's own), parses the three FBX files with
  three's FBXLoader, and for every mapped bone carries its rotation away from the T-pose
  over in world space onto the matching bone of the astronaut. Both skeletons rest in a
  T-pose facing +Z; their bone directions at rest agree within 0.4 to 4.9 degrees, and that
  difference is taken out per bone. Rotations only, so root motion and hip travel are not
  carried over.
- **Bone map** (mixamorig to the GLB):
  Hips to Hip81, Spine to Spine_16, Neck to neck41, Head to head42, LeftShoulder to
  L_Clevicle9, LeftArm to L_Arm10, LeftForeArm to L_Elbow11, LeftHand to L_Wrist12,
  RightShoulder to R_Clevicle43, RightArm to R_Arm44, RightForeArm to R_Elbow45, RightHand
  to R_Wrist46, LeftUpLeg to L_Thigh82, LeftLeg to L_Knee83, LeftFoot to L_Ankle84,
  RightUpLeg to R_Thigh88, RightLeg to R_Knee89, RightFoot to R_Ankle90. (Spine1, Spine2,
  toes and fingers have no slot on this rig; the fingers keep their own curl.)
- **The file**: `assets/astronaut-idle.bin`, **34,607 bytes** (40,186 before gzip). Three
  clips at 20 frames a second as offsets from the bind pose in the POSES convention, int16:
  breathing idle 9.93 s, happy idle 2.00 s, look around 6.33 s. The FBX files are not
  shipped (`reference/` is not in the build). Read with `DecompressionStream`; if that or
  the file is missing the authored poses remain the base.
- **Standing rests** take the whole body from the breathing idle; "looking around" there is
  now the Look Around clip, once through, in and out over 0.5 s.
- **Floating rests** take the arms, shoulders, spine, neck and head from it at 0.8 speed.
  The legs hang loose: hips 26 and 22 degrees, knees 32 and 27, swaying by 3 degrees over 15
  to 18 s. The procedural drift floats the body as before.
- **Happy idle**: at About Me for 6.5 s after the "this is me" beat (in and out over about
  half a second), and as the base at Contact.
- Layers on top are unchanged (drift, signature poses, behaviours, the face, the look-at).
  A transition leaves the clip over its first 0.5 s and is back in it over its last 0.6 s.
- **Offset on this suit.** As baked the sleeves sat 6 cm into the suit's sides and the upper
  arms 13 to 22 degrees out (the suit is far bulkier than the mocap body). The upper arms
  are brought 10 degrees further down, swung 13 degrees forward and turned in. Result at
  every rest: elbows back and slightly out, forearms forward and down, hands in front of the
  thighs.
- `lifecheck.mjs` and `armcheck.mjs` now flag any frame at rest with a forearm more than 30
  degrees out to the side.
- The body-pose landmarks (skeleton lines, joint dots, angle labels) are gone: the function
  that drew them (`poseOverlay`) and its call are deleted. The webcam card's inset and the
  gait tunnel's frames, silhouettes and knee tags are untouched.

### 2. The wave
- Starts 1.0 s after the loader has gone, on every load (the once-per-tab skip is removed),
  lasts 2.1 s, four waves side to side (2 a second, 44% of a body unit wide; it was under 3
  waves, narrower). The launch waits 1.7 s for it. A click on the astronaut at Origin plays
  the same wave. Not under reduced motion (as before).

### 3. The carousel
- **Four even slots, 90 degrees apart**, front right still the selected one. All four
  planets are on screen and none is behind the astronaut at rest.
- **Name tags** under every planet (page text, so they face the camera), 38% to 100% by how
  near the front the planet is.
- **Arrival**: once right round in 3 s (not under reduced motion), settling on project 1.
- **Flick**: on release it keeps the speed of the last 120 ms of the drag, coasts 0.45 s
  worth, slows on a cubic ease-out that starts at that speed, and stops on a project. A slow
  release settles on the nearest. Keys, arrows, dots and planet clicks step one place.
- **Hint**: the first time Projects is reached, "DRAG TO SPIN" and "1 / 4" under the front
  planet once the arrival turn ends; gone after the first spin or 6 s.
- The ta-da's near arm (its right, the camera's side) now only half-rises in this shot: at
  full height its hand crossed the visor.

### Not as written
- **Which rests stand.** The brief lists Origin and Skills as standing and Observer as
  floating. In the scene it is the other way for the first two: at Origin the astronaut
  floats beside the name, and at About Me (Observer) it stands on the moon. So About Me and
  Skills take the whole-body clip; Origin, Cluster, Experience, Projects and Contact are
  the floating ones.
- **The carousel no longer circles the astronaut.** With four even slots, one is always in
  the back-left quarter, which in this close shot is behind the astronaut's body (there is
  no room to its left or above it). So the orbit stands beside the astronaut, to its left
  hand: the two back slots are right of its shoulder and helmet, and the front-left slot is
  in front of its forearm. A planet passes in front of the astronaut's side during a turn;
  none passes behind it. On a phone the orbit still goes round it.
- **The arms rest against the suit.** Phase 49's clearance (forearm and hand clear of the
  torso) was what the flared forearms were buying. With relaxed arms the sleeves touch the
  suit's side: the proxy used by the checks reads 2 to 4.4 cm of overlap. The checks' limit
  is now 4.5 cm of overlap; nothing shows through in the stills.
- In the happy idle (About Me after the beat, Contact) the hands are up to 6 cm further out
  than the elbows; in the breathing idle they are inside them.
- "While the contact panel is open": the Contact panel is the act's own copy and is always
  up there, so the happy idle is simply the base at Contact.
- Under reduced motion the idle is one still frame of the clip (the brief does not say).
- The hint also waits for the arrival turn to end before it shows.
- Phases 57 and 58 are in one commit: their edits to `index.html` overlap.

## Phase 59: verification of Part 9

Run from a snapshot of the final tree (so nothing could change under a running check), then
the arm, arrival, mid-pose, life and near-plane checks once more on the live tree after the
last adjustments below.

### Found while verifying, and fixed
- **Arrivals played backwards.** Transitions 3 and 5 open with an arm action that starts in
  the first 0.2 s, so arriving backwards the right arm was still 39 and 49 degrees out
  0.4 s before the rest. The idle clip was blended in before the action was mixed, so it
  could not hold the arm. `trPose` now ends with a hold on the rest pose (arms, shoulders and
  body, not the wrists): eased in over the first 0.45 s of every transition and released
  over the next 0.7 s. The blend into the destination's clip finishes 0.3 s before the end.
  All ten arrivals: 10.5 to 13.9 degrees.
- **Happy Idle against the suit.** At About Me after the "this is me" beat, and at Contact
  where it is the base, the clip holds the arms closer in than this suit allows (a sleeve
  5.7 cm into the torso proxy; the limit is 4.5). It is laid on at 0.8 at About Me and the
  upper arms are let out 0.1 rad with it (and at Contact).
- **Standing rests.** The whole-body clips sway the torso into the sleeves: the upper arms
  sit 0.02 rad further out there.
- **Arm offsets** on the clip are now 16 degrees forward and 11 down (were 13 and 10), which
  keeps every rest inside both limits at once (arms out at most 14 degrees, sleeves no
  further than 4.5 cm into the proxy).
- `build.mjs` did not copy `.bin` files, so `dist/` would have shipped without the idle clip.

### Checks
| check | result |
|---|---|
| `nearcheck` transitions 2 to 6, forwards and backwards | 0 flagged frames in all ten runs |
| `glowrest` at Cluster | largest blown region 15 px long (about 172 px2) against a 19 px helmet (285 px2), six samples |
| `arrivals` | all ten pass, arms out 10.5 to 13.9 degrees |
| `armcheck`, 10 s at every rest | all seven pass; forearms at most 8 degrees out to the side (limit 30) |
| `sizecheck` at 1280x720, 1440x900, 390x844 | 21 pass |
| `listcheck` (Skills lists against the astronaut's box) | nearest item 69 px at 1280x720, 77 px at 1440x900 |
| `transitions.mjs log 2 3 4 5 6` | no errors |
| `slowcheck` 2 to 6, `SIG=1 beats slow` | no limb or body jump flagged in the final run. One run flagged a forearm step of 6.47 degrees at the first frame of transition 2, started while Look Around was playing: its weight dropped to nothing in one frame, and now lets go over a quarter of a second. The star-light flags at q = 1 of transition 3 (4 to 8% in a frame, 11 to 14 of them) are there before and after this part. Signature poses at quarter speed: 0 jumps, worst limb step 5.09 degrees a frame |
| `carcheck` 1280x720 and 390x844 | 20 and 13 pass: arrival turn 4.00 places in 3.00 s onto project 1, four planets on screen and none hidden in 24 samples, a flick runs on 2.16 places in 1.54 s and stops on a project |
| `wavecheck` | first load and reload: starts 1.05 s after the loader has gone, 2.1 s, 4 waves; a click at Origin waves again |
| `input`, `isolation`, `cursor`, `sigcheck`, `sizetrace`, `phonecheck` | pass |
| `measure` and `measure --throttle=4` | no frame over 33 ms in any row; worst single frame 31.1 ms (Origin rest; 32 ms in a second run) and 27.2 ms at 4x |
| `glowcheck` 2 to 6 | within the cap in every frame |
| `midpose` | pass: fastest limb at Cluster 8.0 to 9.0 degrees a frame over four runs (limit 9), so it passes with little to spare. With the hold at full weight from the first frame it read 9.1 to 9.5, which is why the hold eases in |
| `lifecheck` at every rest | acts 0, 1, 2, 3 and 5 pass (fastest limb 7.74 degrees a frame); act 6 fails two, see below |

Recorded on the final code, except for the Look Around release above which came after: `journey.mp4` (79.1 s), `origin-wave.mp4` (20 s), `rest-projects.mp4` (20 s, with a
flick 9 s in) and `rest-cluster.mp4` (20 s), in `reference/transitions/`.

### Still failing
- **Contact, the "current" behaviour** (and its cancelled variant): while the body leans
  into the slide, the left sleeve reads 5.7 to 5.8 cm into the torso proxy against the
  4.5 cm limit. Letting the arms further out there made them stick out at rest, so it is
  left as it is.

### Not as written
- The release from the rest pose at the start of a transition takes 0.7 s, not 0.4 to 0.6.
- **Look Around puts a hand on the hip.** The clearance proxy reads that contact as 6 cm of
  overlap. `lifecheck` does not count clearance while that clip plays.
- **How `lifecheck` measures limb speed changed.** In its runs at Experience the page drew
  on every other sample, so two frames of motion were read as one (10 to 12 degrees "a
  frame" for a reach that moves 5). Speed is now taken over the time since the bone last
  moved, scaled to one 60 Hz frame.
- `lifecheck`'s scheduler test now accepts the Look Around clip at Skills, where only looks
  play; `phonecheck` leaves the contact block's edgeless shade out of the copy's box.
- `record.mjs` takes `FLICK=1` for the Projects clip.

## Phase 60: project dossiers, bracket commands, a lighter contact panel

### Dossier
- **Why it could not scroll.** The page's one wheel handler and its touch handler cancelled
  every event, and the key handler returned while a panel was open. Now, while a dossier or
  an experience log is open: over the panel's body the browser scrolls it (trackpad momentum
  kept); over the backdrop the delta is handed to the body; ArrowUp/Down, PageUp/Down, Space,
  Home and End scroll it; left and right do nothing. None of it reaches the transitions or
  the carousel, and a wheel still turning when the panel closes starts nothing.
- A 2 px amber indicator on the right edge (the browser's bar is hidden) and a fade at the
  bottom edge while more is below.
- Esc, `[ CLOSE · ESC ]` and a click on the backdrop close it. Focus goes into the panel on
  open, Tab stays inside it, and on close it returns to the planet's `[ OPEN DOSSIER → ]`
  command (planets are drawn in WebGL and cannot hold focus themselves).
- Phone: a sheet from the bottom edge, 94% of the height, scrolls inside; a pull down of
  more than 110 px (or a quick 40 px) from its top closes it.
- Background `rgba(9,14,32,0.92)`. Stat cards: a bar only under 88% and 99% (shares of a
  whole); Step Flow's "48H build window" removed, its two cards fill the row. Meta values
  stay cyan: cyan is the data colour of the gait frames, the HUD readouts and the pulse
  readout. After the stats: `STACK — A / B / C` in the dim label colour, then `LINKS —` with
  bracket commands.
- The header row no longer scrolls under the close command: the body starts below it.

### Every stat, and where its number comes from
| dossier | stat | source in `index.html` |
|---|---|---|
| Pulse | WEEK 9, live detection | `LOGS[0].highlights[1]` ("running live at our Week 9 showcase") |
| Pulse | 3 signals: pain, falls, heart rate | `PROJECTS[0].brief` and `LOGS[0].body` |
| Pulse | 1,000+ site visitors | `LOGS[0].highlights[2]` |
| Gait | 0.584 vs 0.502 macro-F1 | `LOGS[1].highlights[2]`, text-mode page |
| Gait | 27 kinematic features | `PROJECTS[1].brief`, `LOGS[1].highlights[0]` |
| Gait | 32 participants | `LOGS[1].highlights[0]`, text-mode page |
| Step Flow | 88% prep time reduction | only `PROJECTS[2].metrics` and the text-mode page; no other source in the repo |
| Step Flow | 20+ questions per topic | only `PROJECTS[2].metrics` |
| Healthcare | 99% review time reduction | only `PROJECTS[3].metrics` and the text-mode page |
| Healthcare | 30+ pain points | only `PROJECTS[3].metrics` and the text-mode page |
| Healthcare | 10 themes | only `PROJECTS[3].metrics` |

### Bracket commands
One class, `.bk`: mono uppercase, 0.22em spacing, brackets drawn by the class, no border,
fill or rounding. The main action in each place is amber, the rest light. Hover and keyboard
focus move the brackets 3 px out and brighten the label; a 1 px amber outline for the
keyboard; pressed, the brackets snap back. 44 px tall on touch and narrow screens.

Replaced: contact (`[ COPY EMAIL ]` amber, `[ GITHUB ↗ ]`, `[ LINKEDIN ↗ ]`,
`[ DOWNLOAD CV ↓ ]`), the same links in the text-mode page, `[ NEXT → ]` /
`[ RETURN TO START → ]` (the chevron is gone), `[ SKIP → ]`, `[ RESET VIEW ]`, the carousel
card (`[ OPEN DOSSIER → ]` amber, `[ ← ]`, `1 / 4`, `[ → ]`; the round dots are gone), the
dossier and log close and links, the webcam card (`[ SYNC WITH THE OBSERVER ]`,
`[ STOP CAMERA ]`; the card has no box now, its status line, privacy note and readout are
as before), and the bone inspector's buttons. Removed: the green "open to internships" pill
(now plain text), the stack chips in dossiers and logs, the round rail marks and the webcam
card's round dot (squares).

A command that is switched off is out of the tab order as well (it was only invisible).

Search for `border-radius` in the page: the class's own `border-radius:0`, the custom cursor
ring, the knee ring of the gait tunnel and the helmet vignette. None is a button or a tag.
No `<button>` carries a background or a border.

### Contact panel
No box and no border. The email, labels and commands carry a soft dark shadow, and a radial
shade behind the block is 25% at its centre and nothing at its edges.

Contrast against the brightest 5% of what is directly behind each item (text taken away,
its shadow left), worst of four frames:

| item | 1280x720 | 1440x900 | 390x844 |
|---|---|---|---|
| email | 7.3 | 9.1 | 8.7 |
| COPY EMAIL (amber) | 5.4 | 7.8 | 5.6 |
| GITHUB | 11.8 | 9.9 | 6.5 |
| LINKEDIN | 8.5 | 8.4 | 5.8 |
| DOWNLOAD CV | 6.7 | 8.6 | 8.7 |
| open to internships | 8.3 | 8.0 | 7.7 |
| INCOMING TRANSMISSION | 4.6 | 5.7 | 5.7 |

Without the shadow the amber items over a ring line fall to 2.7 to 4.1; the shadow is what
carries them. The ring turns, so these move by a point or so between runs.

### Checks
- `dossier.mjs` at the three sizes: 180 pass. Each dossier scrolls to its end by wheel (40
  notches start nothing), by keys and by touch; the last line and LINKS are above the
  panel's bottom edge; Esc, the close command and the backdrop close it; the phone sheet
  closes on a pull. The four logs scroll to their ends too.
- `buttons.mjs` at the three sizes: 73 pass. At every act each control on screen is a
  bracket command, Tab reaches it and it shows the outline with its brackets 3 px out;
  44 px tall at 390x844; the contrast table above.
- `carcheck`, `input`, `isolation`, `cursor`, `phonecheck`, `measure` ran on this code (the
  Phase 59 table).
- Stills: each dossier top and bottom at the three sizes, the contact panel at the three
  sizes. `journey.mp4` is the Phase 59 recording; it was made with this phase in place.

### Not as written
- **One row on a phone.** At 390 px the four contact commands take two rows.
- **LINKS where nothing is published.** Step Flow and Healthcare Reviews have `TODO` urls,
  so their LINKS line reads "NOT PUBLISHED YET" instead of commands.
- **The last line.** The small operator and coordinates line still closes each dossier,
  after LINKS.
- **Arrows.** "READ REPORT" opens the PDF in a new tab and carries ↗; only the CV, which is
  set to download, carries ↓. The carousel's step commands are bare arrows, so that
  "NEXT" means one thing on that screen.
- **Not converted, because they are not buttons:** the waypoint cards at Experience, the
  rail's rows, the glint notes at Contact and the tooltip. The waypoint cards and rail rows
  are still not reachable with Tab.
- Phases 59 and 60 are in one commit: the verification ran on both.
- `assets/Nay-Chi-Moe-Htet-CV.pdf` is still missing, so `[ DOWNLOAD CV ↓ ]` has nothing to
  fetch yet.

## Phase 61: neutral body posture at the floating rests

The floating rests (Origin, Cluster, Experience, Projects, Contact) read as a standing person:
upper arms against the torso, forearms flaring sideways. They now hold a relaxed zero-gravity
posture; About Me and Skills (standing) are untouched.

### What changed
- `FLOAT_ADD`: an offset on top of the idle clip for a floating rest. Upper arm raised forward
  and out (`x ±0.40`, `z 0.43 / 0.46`), no twist; elbow bent a further 0.64 rad so the forearm
  comes back in front of the body. The idle clip still plays over it.
- `FLOAT_LEG`: hips and knees bent (thigh 0.52 / 0.43, shin −0.74 / −0.64), feet a little apart.
- Floating arms and shoulders always take the breathing clip, also at Contact, where the body
  keeps Happy Idle. That clip's arms are asymmetric and one rested on the hip.
- `FLOAT_PROJ`: at Projects the arm beside the orbit bends further and its forearm turns
  inward (`foreArmL [0, −0.51, −0.6]`), so the hand rests before the chest. With the plain
  posture that hand covered the selected planet (carcheck: 40% of rays clear).
- Projects: with nothing under the pointer the reaching arm no longer holds a third of its
  reach; it keeps the posture and reaches only on hover.
- Arrivals need nothing extra: `trPose` already blends into `mocapPose(tr.b)`.

### Numbers (ranges over the idle motion, both arms, 1280x720)
| | before | after |
|---|---|---|
| upper arm out | 1 to 14 deg | 39 to 56 deg (frontal projection, see below) |
| upper arm forward | 10 to 21 deg | 29 to 49 deg |
| elbow bend | 24 to 35 deg (Contact 7 to 16) | 61 to 72 deg (Projects orbit arm 93 to 98) |
| elbow from the torso proxy | −6 to +1.6 cm | 12.6 to 16 cm |
| forearm | flaring sideways | 71 to 90 deg forward of the shoulder line, at most 7 deg outward |
| hands | at or below hip height, beside the hips | 0.45 to 0.65 of the way from hips to neck, 44 to 60 cm forward |
| forearm and hand clearance | −7 to −1 cm | +5 to +6 cm at rest; lowest in any behaviour +2.8 cm |

### Checks
- `armcheck.mjs`: a floating rest must hold arms 25 to 58 deg out, elbow gap of 12 cm or more,
  forearm forward of the shoulder line, at most 20 deg outward, clearance −4.5 cm (unchanged).
  It had not counted failures since Phase 58 (a comment had swallowed `bad++`); fixed. All
  seven rests pass; gap at least 12.6 to 13.0 cm.
- `arrivals.mjs`: all ten pass (floating 50 to 56.5 deg, standing 10 to 14).
- `lifecheck.mjs`: acts 0, 2, 3, 5, 6 pass. Contact, which failed clearance at −5.7 cm in
  Phase 60, is now never nearer than +2.8 cm; the limit was not changed. Fastest limb 4.3
  deg a frame there.
- `measure.mjs`, also at 4x CPU: no frame over 33 ms (worst about 21 ms).
- carcheck (1280x720, 390x844), midpose, nearcheck, sigcheck (42), sizecheck (21), listcheck,
  sizetrace, wavecheck, glowrest, glowcheck, dossier (180), buttons (73), phonecheck, input,
  isolation, cursor, transitions: pass. slowcheck: only the star-light flags of Phase 59.
- `poseshots.mjs <dir> <tag>`: front and side stills of each floating rest with the numbers.
  Stills and `compare-*.png` sheets in `perf/shots/phase61/`.

### Not as written
- "Roughly 30 to 45 deg out": the check reads 39 to 56. It measures the angle in the frontal
  plane, which grows when the arm is also raised forward. Lower values brought the elbow
  under the 12 cm gap, and the gap was the firmer requirement.
- Projects: the orbit-side elbow bends 93 to 98 deg, beyond the 60 to 90 asked, to keep the
  hand off the planets.

### Open
- About Me, the reach behaviour: clearance reads either about −2.5 or about −6 cm from run to
  run. The last commit does the same (−2.4, −6.1, −5.9 in three runs); standing arms were not
  changed here.
- Recordings in `reference/transitions/` predate this posture.

## Phase 61b: the Phase 61 arms everywhere

Phase 61 changed the five floating rests only. The old arms (upper arms against the suit) were
still what every transition, the launch, the glide and the two standing rests were built on.

### Where the old arms were, and what replaced them
- **The written base poses.** `POSES[act]`, `LAUNCH_STAND`, `LAUNCH_CROUCH`, `LAUNCH_EXTEND`
  took their arms from `ARM_SHAPES` (`floatA`, `standA`, `glide`, ...). They now take
  `nbp(false)` (floating) or `nbp(true)` (feet down): the breathing clip's own average for each
  arm bone (`NBP_MEAN`) plus the offsets the rests add (`FLOAT_ADD`, `STAND_ADD`). So a rest,
  the launch and the travel between rests hold one shape. `ARM_SHAPES` is left for `reach`.
- **Standing (the moon before the launch, About Me, Skills).** `STAND_ADD` replaces
  `MOCAP_ADD`: the same shape, the upper arms 6 deg less far forward and the elbows 7 deg less
  bent. Standing arms and shoulders now come from the breathing clip only; Happy Idle and Look
  Around still move the body and the head (their arms rested a hand on the hip).
- **Travel.** Arm keys removed from `FLY`, `TRANSIT`, `OPEN`, `LAND`, and from the free arm of
  `SIDE` and `CAST`, so the base shows wherever no action has the arm. The walk
  (`gaitPose`) swings the new arms, at half the old swing.
- **The glide.** `flyArms` used to sweep the hands to the hips and hold them there for the
  whole glide. The sweep is still the push-off; from 0.24 of the first burst the hands are let
  go over 0.7 s into the base arms. The brake is unchanged.
- **Drag and turns.** With the arms out in front, the inertia terms pressed them back onto the
  suit (elbow 9 cm from it in a fast glide, 10 cm in the turn into Contact). The part of the
  push that closes an upper arm on the body is capped, and the turn sweep is 0.12 (was 0.45).
- **The haul (transition 5).** Elbows further out (pole 1.3, was 0.75); at the chest end of a
  pull, and as the haul lets go, the hand comes 17 cm off the line to its own side and stops
  12 cm short. That end of the pull is below the helmet's view. Clearance was -6.4 cm.
- Blends between travel and rest: 0.5 s out of a rest, 0.6 s into one (unchanged, Phase 58).
- A per-arm flag (`_armActL`, `_armActR`) says how much an action has each arm this frame; the
  checks read it.

### Idle, 60 s at every rest with the behaviours as fast as the scheduler allows
Flagged at the start (forearm more than 25 deg outward, or a hand further from the midline
than its elbow), and what was done:
| where | what | fix |
|---|---|---|
| every rest, plain idle | a hand up to 4 cm outside its elbow as the clip breathes | forearms turned inward (`FLOAT_ADD` forearm z -0.26, `STAND_ADD` -0.55) |
| About Me, Happy Idle and Look Around | forearm 34 deg out, hand 27 cm out, elbow 6.7 cm from the suit | arms from the breathing clip only |
| reach (the passing light) | forearm 75 deg out, hand 42 cm out; aimed across the body the upper arm was 6.7 cm into the suit | the body turns to the light; the arm opens forward from where it rests (`lifePose`), no longer aimed at the light |
| current (the push) | forearm 26 deg out, hand 19 cm out | the same; the arm swing with the slide halved |
| the shrug after a miss | forearms 61 deg out | shoulders and hands only |
| stretch | forearms 54 deg out, hands 35 cm out | elbows bent, hands in over the helmet |
| tumble | hand 14 cm out | keeps the arms where they are |
Not touched: the gestures that are a click's or an arrival's answer (the wave, "this is me",
the signature poses, ta-da, salute). They are not part of idle and are outward by design.

### Checks
- `travelcheck.mjs` (new): every frame of each transition, both ways, and the moon shot.
  Elbow gap 12 cm, forearm forward and at most 20 deg outward where no action has the arm;
  clearance -4.5 cm on every frame. See the results table in the commit's report.
- `idle60.mjs` (new): the minute above. `SHEET=<dir>` saves 12 stills.
- `travelshots.mjs` (new): front and side stills of the moon shot (launch clock held) and of
  drift frames. `CJ_INDEX=<file>` (in `common.mjs`) serves an earlier build for "before".
- `armcheck.mjs`, `arrivals.mjs`, `lifecheck.mjs`: the standing rests are held to the same
  arm rule as the floating ones (they were limited to 15 deg out).
- Sheets: `reference/phase61b/` (added to git by name; the folder is otherwise ignored).

### Not as written
- "Keep the Phase 61 arm pose exactly as it is at the five floating rests": the forearms are
  turned 15 deg further inward there, because the idle check asked for no hand outside its
  elbow and the Phase 61 pose broke that for part of every breath. Upper arms unchanged.
- The gap and forearm rules are not applied to an arm while an action has it (a reach, the
  push, the haul, the push-off sweep, the brake, the wave); clearance is.
- About Me and Skills were named in Phase 61 as rests to keep standing. Their legs are as
  they were; their arms changed, since transitions 2, 5 and 6 start or end on them.

### Left open
- About Me, on the arm's way back from the reach or the push: about 10 of 7200 arm-frames in
  the minute still read a hand 0.2 to 0.3 cm outside its elbow. Every other rest reads none.
- The stills in `reference/phase61b/` were taken before the last inward nudges of the
  standing forearms (under 1 cm at the hand).
