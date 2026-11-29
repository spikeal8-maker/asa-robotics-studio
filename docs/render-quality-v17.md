# Render quality and bounded CPU work — v17

## Repaired causes

The v16 observer/field simplifier batched all same-material parts before rounding their vertices into 4 mm / 2 mm cells. Averaging a cluster moved vertices off thin plate faces and could weld adjacent physical parts together. The resulting warped triangles were then correctly detected as geometric creases, so changing only the outline colour or disabling outlines would have hidden the symptom.

`reduceRobotSurfaceV17` now reduces each source solid before batching. A local quadric fit keeps the planes meeting at a vertex, constrains the result to the cluster bounds, separates bounding extremes, and limits the tolerance for thin solids. Indexed creased normals keep the actual hard corners and share smooth vertices. This applies only to observer/field copies; construction CAD, downloadable geometry, component dimensions and collision shapes remain the source geometry.

Feature outlines additionally respect authored endpoint normals. A ten-sided smooth tube must not acquire ten dark longitudinal stripes just because adjacent geometric faces differ by 36°. Boxes, cylinder end rims, open boundaries and view-dependent silhouettes remain outlined. This repairs the coffee-cup handle without increasing its polygon count.

The manipulator formerly carried a second manual `EdgesGeometry` pass and several coplanar decorative surfaces. It now uses the shared feature-edge pass. Inlays sit 0.2 mm above a slightly recessed shell, within the existing contact envelopes. The tool poses and link lengths do not change. The suction bellows and its collider now have a 16 mm outside diameter, so the seal footprint fits a 20 mm cube; contact/seal and coordinated-joint tests belong to the physics v17 suite.

The tennis ball has one continuous, flat ivory seam made from four tangent-connected bows. At 67 mm diameter the seam is 2.412 mm wide. It reads as a seam between two felt panels rather than an elevated sinusoidal cord. This is our procedural model, not manufacturer CAD. Basketball geometry remains covered by its existing v16 tests. Foam uses a deterministic, bounded 128×128 pore texture; the sealed suction face is a separate surface authored by the field model.

## CPU work reduction

The geometry repair initially increased CPU frame cost. Profiling identified line preparation and drawing as the largest remaining cost, so the final implementation also:

- reuses contiguous vertex attributes rather than copying the full capacity of a dynamic silhouette every frame;
- projects only the active non-indexed line `drawRange`;
- reuses line records instead of allocating thousands of objects for each frame;
- caches world-space vertex lighting until a mesh's normal transform or geometry changes;
- prepares lines after opaque surfaces, rejecting a short edge only when **every** pixel in a conservative coverage rectangle is closer than the nearest possible line depth.

The last operation is an exact occlusion optimisation. It does not drop small objects or arbitrarily discard subpixel lines. The regression test compares every RGBA byte with culling disabled in two actual robot views. A separate fixture allocates 10,000 line vertices but draws two, and verifies that only two are projected. Camera-only movement retains the lighting cache; real mesh rotation invalidates it.

## Geometry and image gates

| Robot/view | Source triangles | v17 triangles | Source meshes | v17 meshes |
|---|---:|---:|---:|---:|
| Author's robot, observer | 238,145 | 53,165 | 665 | 132 |
| Author's robot, field | 238,145 | 70,040 | 665 | 132 |
| Compact round robot, observer | 252,198 | 42,489 | 612 | 107 |
| Compact round robot, field | 252,198 | 56,282 | 612 | 107 |

Both views remain below 30% of their source triangles and meshes, retain dimensions within 0.1 mm, and retain independently moving wheels. The old absolute 28k/45k budget depended on the faulty reduction; its narrow legacy assertion is now 55k/75k, while its relative and geometry/actuator checks remain.

The wheel image test uses the real source CAD as a reference: 19 of 9,418 interior yellow pixels become dark in the reduced image (0.20%; gate below 1%). All five spoke windows must remain physically open to ray tests. A thin perforated plate must keep both faces planar and its through-hole open.

## Reproduction and evidence

```sh
node --test qa/render-quality-v17.test.mjs qa/renderer-v3.test.mjs qa/manipulator-v16.test.mjs qa/basketball-v16.test.mjs
node qa/render-benchmark-v17.mjs
```

The benchmark reads three immutable source snapshots from `qa/fixtures/render-v16`, checks their SHA256 against the manifest and does not require a Git checkout. Their exact byte source is Sites commit `01b7d91abadb1d9de0b676b762b0fff315d66448`; the manifest separately records the corresponding GitHub v16 reference `8231877`. It alternates the two pipelines, warms up 12 frames, then measures 60 camera-orbit frames at 280×220 with the same CAD. Model loading and DOM layout are excluded. The report records source hashes, timing distributions, triangle counts and line work.

The latest measured median/p95 values and ratios are in `assets/validation/render-benchmark-v17.json`; every benchmark run refreshes them together with its source hashes. The explicit gates allow at most a 20% median and 50% p95 CPU regression versus v16 while restoring the missing geometric detail. This is a bounded quality/performance tradeoff, not a claim of general acceleration: the repaired model contains 2.4 times as many triangles as the faulty v16 observer model, and observed medians can be slightly slower. Timing samples vary with host load, so short favourable samples must not replace the recorded full comparison. The final orbit frame rejects 21,423 of 35,923 line candidates by exact depth occlusion.

Artifacts:

- `assets/validation/robot-quality-v17.png`: source CAD, committed v16 pipeline, repaired v17 pipeline, left to right; same camera at 600×500 per column.
- `assets/validation/wheel-quality-v17.png`: source wheel and repaired observer wheel.
- `assets/validation/cup-quality-v17.png`, `tennis-v17.png`, `manipulator-quality-v17.png`: actual CPU renders, not illustrative replacements.
- `assets/validation/render-quality-v17.json`: 11 tests, per-check outcomes, measurements and source hashes.

These measurements use the Node software renderer. They are not browser interaction latency, WebGL GPU benchmarks, physical-device FPS or a universal 60 FPS promise. The shared geometry, normals and outline changes also feed WebGL, but the timing optimisation described here is specifically the Canvas fallback. Physical tolerances, seal quality and buildability still require actual hardware validation.

## Technical references

- [Three.js `EdgesGeometry`](https://threejs.org/docs/pages/EdgesGeometry.html): geometric face-normal threshold for edges, explaining why a coarse smooth tube needs authored-normal information too.
- [Three.js `BufferGeometry`](https://threejs.org/docs/pages/BufferGeometry.html): indexed attributes, normal handling and active draw ranges.
- [ITF, Ball Manufacture](https://www.itftennis.com/media/2167/balls-ball-manufacture.pdf): felt covering and moulded seam construction as the visual reference for the tennis model.
