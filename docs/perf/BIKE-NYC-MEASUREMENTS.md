# Bike NYC runtime measurements — what was measurable, what was not

Owner decision (2026-12-29, "Option 2"): architecture replacement,
not tuning. Study what Bike NYC (bikenyc.netlify.app) does at
runtime via measurements only — draw calls, triangles, programs,
geometries/textures, backing/pixel ratio, frame budget, streaming
pattern observable — copy no code, assets, art or HUD. Techniques
are fair game and desired: implement the same proven technique in
our own code with our own assets. Target is parity: realism +
fps + streaming, at their level, own implementation.

Base for this rebuild (owner steer, same day): latest pushed
GitHub head (545beef, the live look) plus the FPS counter;
pane-only tuning/deep-pass changes that made the look worse are
discarded. The profiler/Perf toggles stay as instrumentation —
they do not alter look or gameplay in ordinary sessions.

## What the sandbox could and could not measure (2026-12-29)

Attempted, in order:

1. **Headless Chromium + injected Spector-style counters**
   (wrap `drawElements`/`drawArrays`/instanced variants,
   `createProgram`/`createTexture`/`createBuffer`, canvas backing,
   rAF intervals, network aggregates — counters only, no source
   read). **Blocked before launch:** the sandbox Chromium refuses
   startup without the Hatch WebGL domain policy
   (`Hatch WebGL domain policy is required for browser startup`).
   External-site WebGL is not measurable from this sandbox, and
   bypassing that policy is not on the table.
2. **Platform reference screenshots** of bikenyc.netlify.app:
   capture failed, no screenshots returned.
3. **HTTP reachability:** the site answers 200 from Netlify edge.
   That is the only live fact the sandbox can state about it.

Even with a browser, this sandbox has no real GPU: SwiftShader
frame times, draw submission costs and fill rates would be fiction
dressed as evidence — the same rule FINDINGS.md already applies
to our own numbers. So the budgets below come from (a)
owner-supplied Bike NYC evidence on real devices and (b) our own
profiler/pill numbers on the same devices. Nothing here is copied
from Bike NYC; every technique named is a generic, proven
real-time rendering method implemented in our code.

## Owner-supplied Bike NYC evidence (real devices)

| Scenario | Result |
| --- | --- |
| Mac, WebGPU High | **55 fps**, 1448×759, world 1633 MB |
| iPhone | **59 fps**, 451×750, world 322 MB |
| Dense Perry Street, same phone that runs us at 6 fps near Times Square | smooth, considerably more detail, no issues |
| M4 MacBook Pro (earlier) | constant ~60, looks better than us |

Reading those numbers honestly:

- 1448×759 = **1.10 Mpx**; 451×750 = **0.34 Mpx**. Whether those
  are backing-store pixels or CSS/window points is not recorded;
  if CSS points on Retina, backing is ~4.4 Mpx / ~3.0 Mpx. Either
  way the *frame* is 18.2 ms / 16.9 ms at those sizes — the
  budget is met by total work per frame, not by one trick.
- World memory scales ~5× from phone to Mac (322 MB → 1633 MB):
  a tiered held/cached world, small resident set on phone, large
  cache on desktop. That is the streaming shape to match: parsed
  cache generous where RAM allows, GPU-resident set strictly
  capped by tier.
- "More detail, no issues" on the phone that gives us 6 fps /
  150 ms JS: their per-frame JS and submission cost is an order
  of magnitude below ours in the same scene class. Detail is
  bought with merging/instancing/baked lighting, not with
  per-object scene-graph work.

## Our numbers on the same devices (profiler / FPS pill)

| Scenario | Result |
| --- | --- |
| Mac standing, WebGPU | 32 fps · 31.7 ms · js 28.8 · **3,456 calls** |
| Mac standing, WebGL | 34 fps · 29.3 ms · js 26.7 |
| Phone standing (toggled off) | 22 fps · js 12.4 of 45.1 ms · 1,731 calls · 3,730k tris · **141 programs** |
| Phone driving 7th Ave 60–69 mph | **6–9 fps · js 113–150 ms** · 721–747 calls |
| First commit phone standing | 32 fps · 30.8 ms · js 18.7 · 3,076 calls |

Diagnosis the budgets must answer: (1) thousands of draw calls
and 141 programs standing still — scene-graph/submission bound;
(2) 113–150 ms JS while streaming at speed — main-thread
streaming/sim bound; (3) proxy ground bare — streaming debt made
visible; (4) governor pixel floors (0.65 phone) bought frames
with the look, which the owner rejected.

## Budget targets for the rebuild (renderBudget.ts)

Per tier, standing in dense Manhattan (Times Square / Perry
Street class), measured by the profiler census + FPS pill on the
owner's devices — **unverified until then**:

| Budget | Phone/tablet | Desktop |
| --- | --- | --- |
| Draw calls (scene pass) | ≤ 650 | ≤ 950 |
| Triangles | ≤ 1.4 M | ≤ 2.6 M |
| Programs | ≤ 48 | ≤ 64 |
| JS per frame (non-streaming) | ≤ 8 ms | ≤ 10 ms |
| Streaming JS per frame | ≤ 4 ms | ≤ 6 ms |
| Backing store | live home ratio, floor 0.9 | live home, floor max(0.9, 70% home) |
| Held detailed tiles | 4 (plan) | 9 (plan) |
| Proxy/aerial stand-ins | corridor ahead first | corridor ahead first |

Techniques that pay for detail inside those budgets (own
implementation, generic methods):

1. **Merged static geometry per tile, recursively** — every
   static opaque mesh in the tile subtree merges by
   material/shadow/render-order/attributes into one geometry;
   referenced/dynamic/transparent/instanced stay separate.
   Scene graph shrinks with the call count.
2. **Instancing for repeats** — trees, lamps, props, parked and
   moving cars, crowd parts (already the pattern; extended to
   proxy trees/lamps).
3. **Shared materials + vertex colour + texture atlases** —
   program count is a budget, not an accident; fade clones are
   the only per-tile material variants and they are capped.
4. **Baked/cheap lighting** — vertex AO, contact blobs, spill
   decals, one static shadow map, hemisphere + sun + fill,
   PMREM environment for glossy materials (desktop scene-wide,
   compact glossy-only per the locked lean decision). No
   full-screen pass on compact.
5. **Chunked streaming with LOD rings** — detailed tiles near,
   aerial/proxy massing ahead and around, fog closing the edge;
   corridor/route prefetch into parsed cache; hard per-frame
   streaming budget; proxy ground so loading never walls a car.
6. **Proxy that reads as the street** — asphalt, sidewalks with
   curbs/joints, centre dashes, storefront band + awnings,
   cornice/parapet, rooftop bulkheads/water towers, street
   trees and lamps from mapped positions — all merged batches,
   ≤ 2 extra draw calls per proxy tile.
7. **Governor as emergency only** — live-look floors restored
   (phone 0.9, desktop max(0.9, 70% home)), gentle steps,
   recovery to home. Architecture holds the frame; the governor
   no longer pays for it with the picture.

## What remains unmeasured

Bike NYC's actual draw calls, triangles, programs, texture/
geometry counts, backing ratio, MSAA/post chain and streaming
pattern are **not** measured — the sandbox cannot run their
WebGL (above). If the owner runs Spector.js/DevTools on the M4
and pastes renderer.info-class numbers, this file gets a real
comparison table and the budgets above get re-aimed at measured
values. Until then they are targets derived from owner fps/
resolution/memory evidence plus our profiler, and parity is a
target, not a claim.

## Clean-base disposition (live look vs pane-only tuning)

Base: pushed GitHub head 545beef (live look) + FPS counter,
profiler/Perf toggles as instrumentation. Every pane-only
ground-up/deep-pass change, and what Option 2 did with it:

| Pane-only change | Disposition |
| --- | --- |
| Governor phone pixel floor 0.65, desktop max(0.75, 55% home), non-lens 0.7, 0.2 steps, 0.35 s severe sustain | **Discarded** — live floors restored (0.9 / max(0.9, 70%) / 0.85, 0.08-0.1 steps, calmer sustain) |
| Tighter clear-day haze (fogNear 130+45, fogFar load+180, haze 0.29) | **Discarded** — live anchors restored (185+55, load+280+60, haze 0.2) |
| Shadow lag from 15 m/s/30 ms to 60 m stale; tile-fade cut from 14 m/s/26 ms; far sim tiers 80/150 m | **Softened to live** at street speed; LOD only far/fast/strained (32 m stale, 24 m/s/45 ms, 130/220 m) |
| Proxy ground (drive through unloaded, no wall) | Kept as architecture; proxy look rebuilt (cornices, awnings, rooftops, curbs, joints, trees, lamps) |
| Hard streaming budget, deferred install/recount/sweep, aerial generator | Kept as architecture (frame never pays unbounded streaming JS) |
| Direction-aware queues, 12 s lookahead, corridor/route prefetch, build preemption, second fetch lane | Kept as architecture (streaming ahead of vehicle) |
| Static matrix freeze; direct-child static merge | Kept and extended: recursive subtree merge under explicit ceilings (renderBudget.ts) |
| Scan rejects, real-time bookkeeping timers | Kept (invisible; no look change) |
| FPS pill, profiler overlay, Perf toggles, bench routes | Kept as instrumentation only |

Remaining look-degrading tuning: none known. If the owner
smoke reads any surface worse than live, that item reverts
alone under the LOG.md rule.

## Native measurement in the owner's Chrome (2026-12-29, M4)

Measured directly in the owner's desktop Chrome (WebGPU, High,
Metal 3). Footer readings verbatim:

| Spot | World | Shown | fps | Memory |
| --- | --- | --- | --- | --- |
| Perry Street spawn | 1495×736 | 2592×1275 | 57 | 1561 MB |
| Times Square | 2073×1020 | 3456×1700 | 60 | 1611 MB |
| 6th Avenue W33–34 | 1301×640 | 2592×1275 | 120 | 1612 MB |

- Dynamic resolution: world renders at 0.50–0.60× shown pixels on
  High and upscales; the scaler trades resolution to protect fps
  (57 → 60 → 120 as world size moved). Film is the only 1:1 tier
  (54 fps, 2354 MB). Low 120 fps / 1242 MB; Standard 60 / 1532 MB.
- Large resident world ~1.6 GB, no per-block unload or pop-in,
  ~30 s initial load, OSM Manhattan only.
- Density is location-tuned: Perry brownstones with stoops, bays,
  cornices, window AC and planters, continuous parked cars, trees
  every 1–2 houses, slab sidewalks; Times Square surprisingly
  sparse agents; Herald Square 20+ pedestrians, bike/bus lanes,
  tactile pads, carts.
- Character: realistic proportions, hoodie/jeans, e-bike.
  Shimmer/confetti LOD on foliage/billboards is their visible
  flaw — not copied.
- No draw calls / triangles / programs exposed anywhere.

Techniques implemented from this in our own code/assets
(2026-12-29 measured pass, renderMode.ts): Auto renderer mode
restored (WebGPU where capable on laptop/tablet/phone, WebGL
fallback, switch persisted — our WebGPU path presents the WebGL
city through the WGSL grade, it is not yet a WebGPU scene graph);
desktop home ratio from a 2.15 Mpx world-pixel ceiling at
≤0.68× shown pixels with a scaler floor at 62% of home (phone
floor 0.72, lean budgets unchanged) protecting 60 and recovering
on headroom; resident desktop world raised toward the measured
budget (12 detailed tiles, 620 m, 1.25 GB held ceiling, deeper
parsed corridor; phone plan byte-identical); location-tuned
pedestrian/traffic density; modelling detail layer draws on the
gloss tier in every renderer mode instead of only while WebGPU
presents. Content, interiors, identity, SAY HI and the FPS pill
kept. Unverified until the owner's FPS pill and eyes on M4 and
phone — parity is the target, not a claim.
