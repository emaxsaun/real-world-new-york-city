# Performance experiment log

Rule: every change records hypothesis, change, benchmark before,
benchmark after, kept or reverted. A change that does not improve
measured frame time by at least 5% or 1.5 ms at p95 is reverted.
No fix is written before Phase 1 evidence (see FINDINGS.md).

## 2026-12-29 — Phase 1 instrumentation (no fix)

- **Hypothesis:** unknown — that is the point. Standing-still owner
  evidence (WebGPU 32 fps / 31.7 ms / js 28.8 / 3,456 calls; WebGL
  34 fps / 29.3 ms / js 26.7; walking 18–44; 65 mph end-of-map at
  42nd) says the frame is consumed somewhere specific, and three
  rounds of tweaks plus a resolution-cutting architectural slice
  barely moved it while making the game look considerably worse.
- **Change:** measurement only.
  - `?perf=1` overlay (1 s updates, p50/p95 last 10 s) + Copy report
    JSON: frame interval/fps/refresh estimate, JS stages, GPU pass
    timers (`EXT_disjoint_timer_query_webgl2`), derived shadow cost,
    renderer.info, backing/CSS size, pixel ratio, MSAA, lens/WebGPU/
    shadow state, governor state + change events, tiles/entities,
    long tasks, heap, machine/GPU/battery where readable.
  - Kill switches, each disabling exactly one thing: `noRender`,
    `noUpdate`, `dpr=`, `lens=0`, `ao=0` (honest no-op — no AO pass
    exists), `dof=0`, `bloom=0`, `msaa=`, `shadows=0`,
    `shadowSize=`, `webgpu=0`, `peds=0`, `traffic=0`, `tiles=N`,
    `weather=0`, `interiors=0`, `draw=buildings|roads|props`.
    Documented in the overlay; hash form works too.
  - `?bench=1` scripted routes with full report per route:
    Times Square standing, Broadway walk, Seventh Avenue drive
    (owner scenario), BQE drive, crowded sidewalk, interior.
    Driving pass condition: zero invisible-wall hits.
  - Tile-pipeline stage timing (desired → fetch queue → fetch →
    build queue → sliced build → install) and loud wall-hit logging
    with missing-tile stage.
  - No look restoration, no resolution change, no behavior change
    in ordinary sessions; probe exists only in perf/bench sessions.
- **Benchmark before:** owner evidence above (FPS pill, videos).
- **Benchmark after:** pending owner runs on the M4 (FINDINGS.md
  step-by-step). Builder has no real-GPU browser; sandbox numbers
  are correctness checks only, never frame-time claims.
- **Kept/reverted:** instrumentation kept; no fix kept or reverted
  because none was attempted. Phase 2 entries start when the
  owner's reports land.

## 2026-12-29 — Revert to the pushed baseline (owner decision)

Owner: "I think that we should start the build from before we went
down this rabbit hole, but retain the fps counter and toggles."
The pane is reverted to the pushed GitHub head state (commit
545beef: SAY HI + Tier 1 at 100 sheets + Barclays/Arthur Ashe,
WebGL default with WebGPU opt-in as pushed, original radio tempo,
original resolution/look) plus retained instrumentation only:
the FPS counter pill (fps · ms · js · calls), the Phase 1
profiler overlay + kill-switch flags + bench harness, and new
in-game City Guide → Controls → Perf toggles (profiler, bench
routes, noRender, noUpdate, lens, shadows, peds, traffic,
WebGPU force-off) because the pane and phone have no URL bar.
Every attempt below is logged **reverted-unproven** under the
5% / 1.5 ms at p95 rule: none produced a measured p95
improvement on the owner's machine, and two made things visibly
worse. Their slice docs (docs/PERFORMANCE_2026-12-28.md,
docs/PERFORMANCE_2026-12-29.md, docs/PERFORMANCE_2026-12-29-slice3.md,
docs/PERFORMANCE_2026-12-29-arch.md) stay as history, bannered
superseded; the code does not.

### Attempt 1 — corridor streaming + frame pacing + planting + renderer auto-detect (2026-12-28)

- **Hypothesis:** radial streaming order and 18 ms build slices
  starved the streets ahead at taxi/bike speed; a governor floor
  would save weak devices; planted trees would close the Perry
  Street gap; auto-detect would put WebGPU where offered.
- **Change:** corridor-first ordering/lookahead, frame-paced
  build slices (18→8 ms desktop urgent), stale-swap and minimap
  deferrals, severe-slowness governor floor, deterministic
  street-tree planting, renderer Auto/On/Off auto-detect.
- **Benchmark before:** owner taxi/bike runs outdriving tiles;
  ~1 fps Render report (unknown device).
- **Benchmark after:** Seventh Avenue video next day — radio
  stuttering, built city ended at 42nd Street at ~60 mph.
  No p95 frame-time improvement measured.
- **Kept/reverted:** **reverted-unproven**, all of it, including
  planting and auto-detect. Baseline is WebGL default / WebGPU
  opt-in exactly as pushed.

### Attempt 2 — 15 s horizon, corridor prefetch, internal resolution, radio scheduler (2026-12-29)

- **Hypothesis:** ten-second horizon and fixed build slices lost
  to car speed; 5.2 Mpx backing copied/bloomed whole was the
  Auto tax; per-frame radio beats made tempo the frame rate's
  hostage.
- **Change:** fifteen-second lookahead + fetch-only corridor
  prefetch, time-to-arrival urgency, frame-share build slices,
  desktop backing ceilings 1.7 Mpx composite / 2.6 Mpx lens,
  radio beats scheduled 1.6 s ahead on the audio clock, faster
  severe governor, City Guide rendered-vs-shown diagnostics.
- **Benchmark before:** end-of-map at 42nd at ~60 mph, radio
  stutter (owner video).
- **Benchmark after:** owner: "the only real difference i can
  tell here is that the music on the radio in a car is faster
  now, but even when running, you can see the fps chop / drop";
  follow-up video hit end-of-map at 65 mph again, "Streaming…
  2 to go" never cleared even on foot. Radio tempo change was a
  regression the owner asked to undo.
- **Kept/reverted:** **reverted-unproven**. Original radio
  scheduling and tempo restored; original resolution restored.
  The honest diagnostics line is retained as instrumentation.

### Attempt 3 — steady-state cuts + FPS counter (2026-12-29)

- **Hypothesis:** per-frame crowd/traffic/shadow/HUD/composite
  costs were the walking stutter; build-slot arbitration was
  the 65 mph wall.
- **Change:** 1 m people grid, far-calm gate, half-rate far
  pose, grid parked lookup, shadow recenter 8→24 m, HUD
  8.3→5 Hz + minimap redraw gate, bloom 16→8 directions,
  streaming eviction/preemption/prefetch-score changes,
  revalidation deferral, radio step restored to 0.5 s inside
  the new scheduler, visible FPS counter + frame profile.
- **Benchmark before:** chop running on foot; 65→1 mph at 42nd.
- **Benchmark after:** the counter it added convicted it —
  walking 18–44 fps, stopped 27 fps WebGPU / 30 fps WebGL,
  end-of-map still reachable. Owner: "we're going about these
  fixes in the wrong way… spinning our wheels."
- **Kept/reverted:** cuts **reverted-unproven** (shadow back to
  8 m recenter, bloom back to 16 directions, HUD/minimap back
  to shipped cadence, crowd/traffic back to shipped passes).
  **Retained:** FPS counter pill and the frame-profile meter —
  measurement, not a fix.

### Attempt 4 — architectural slice: frame-budget governor, backing ceilings, LOD, static freeze (2026-12-29)

- **Hypothesis:** the governor earned zero relief at 30 fps by
  design; the 0.8 ratio floor defeated the backing ceiling;
  scenery builds borrowed the walking frame; detail drew at
  every distance; static tiles paid matrix traversal.
- **Change:** desktop governor stepping past ~21 ms sustained,
  backing ceilings 1.25/1.7 Mpx with 0.55 floor, urgent =
  <70 m or <13 s arrival with scenery slice capped 3 ms,
  distance LOD past 380 m, static matrix freeze, pill gained
  js ms + draw calls.
- **Benchmark before:** 27 fps Auto / 30 fps Off stopped,
  20–44 walking.
- **Benchmark after:** standing still WebGPU 32 fps / 31.7 ms /
  js 28.8 / 3,456 calls; WebGL 34 fps / 29.3 ms / js 26.7.
  Owner: "it did not add a ton of fps and now the game looks
  considerably worse and i was still able to drive to a point
  where i couldn't go any further." A ~4 fps wiggle bought
  with a visibly worse picture is not a 5% / 1.5 ms p95 win
  with the look held, and the wall remained.
- **Kept/reverted:** **reverted-unproven**, look and resolution
  restored to pushed. **Retained:** pill js/calls readout.

### Retained — Phase 1 instrumentation + in-game Perf toggles (2026-12-29)

- **Hypothesis:** unknown — that is the point. Dominant cost is
  not proven; Phase 2 waits for owner reports (FINDINGS.md).
- **Change:** profiler overlay + Copy report, kill-switch flags,
  bench routes, tile-pipeline and wall-hit recording — plus,
  because the pane/phone have no URL bar, the same experiments
  as City Guide → Controls → Perf toggles flipping live
  (profiler, bench routes, noRender, noUpdate, lens, shadows,
  peds, traffic, WebGPU force-off). URL flags still work on
  the direct site and set the toggles' starting state.
- **Benchmark before:** owner evidence in FINDINGS.md, including
  the phone shot below.
- **Benchmark after:** pending owner runs from the toggles.
- **Kept/reverted:** instrumentation kept; no fix attempted.

### Phone evidence filed (2026-12-29 morning, owner screenshot)

Current pane on the owner's phone, driving 7th Avenue at
60 mph: **9 fps · 114.2 ms · js 113.4 · 747 calls**, Day,
Champs 14 m, Landmarks 7/148. That frame is ~99% JS by the
pill's accounting at car speed on the phone tier — streaming/
build/sim on the main thread, not presentation. It is filed
here and in FINDINGS.md as a Phase 1 question (which stage,
at what tile-pipeline state), not as a reason to guess a fix.
The revert does not claim to change this number; the baseline
phone budgets are exactly as pushed, and the Perf toggles on
the phone (profiler + bench Seventh Avenue drive) are how the
next number gets named.

## 2026-12-29 — Ground-up pass (owner prompt; first-commit evidence)

New owner evidence since Phase 1: the first commit (e2069ac,
pure WebGL, no lens/WebGPU) on his phone was never consistent
60 either — 32 fps · 30.8 ms · js 18.7 · 3,076 calls standing
in a car on 7th Avenue; walking 29–41 fps; driving decays to
14–16 fps at 52–62 mph and outruns tile loading into the void
at ~73 mph, speed collapsing at the edge. Head is worse
(22 fps standing toggled-off, 9 fps driving) but not
considerably worse for everything added. Conclusion recorded
in FINDINGS.md: no bisect, no feature removal; the costs are
original architecture — draw calls, per-frame JS, tile pipeline
behind car speed. The builder still has no real-GPU browser, so
every fix below is **kept provisional on the owner's M4/phone
p95**: each is isolated in `client/src/streamPerf.ts` plus its
wiring so it can be reverted alone, and any that does not move
p95 frame time ≥5% or 1.5 ms on the owner's runs comes out.
Suggested commit split for the owner, one per fix, in order:
(1) proxy ground, (2) queue priority + lookahead + route
prefetch, (3) build preemption, (4) frame-budgeted slices,
(5) static matrix freeze, (6) desktop governor, (7) Perf
toggles for dpr/msaa/tiles/draw + test/check scripts.

### Fix 1 — Proxy ground: loading never walls the car

- **Hypothesis:** `keepOnBuiltGround` zeroing/quartering car
  velocity at an unbuilt tile edge is the invisible wall; at
  grade the physics already answers flat dry y=0 for an unbuilt
  tile and the shoreline/island planes already draw land there,
  with aerial massing standing roads/buildings up where the
  parsed copy has landed. The guard was the only wall.
- **Change:** a driven car at grade (y ≤ 3.2 m) inside the
  region crosses onto unbuilt tiles at full speed
  (`proxyGroundApplies`). Crossings are counted
  (`proxyCrossings` in the report), logged with the missing
  tile's pipeline stage, and force a streamer tick — a late
  tile stays a named bug, it just stops punishing the driver.
  Elevated decks and feet keep the guard; region edge clamps.
- **Benchmark before:** owner video, both builds: 73→1 mph at
  the loaded-map edge; bench driving routes fail on wall hits.
- **Benchmark after:** pending owner drive. Pass = zero wall
  hits at top speed, cold and warm cache; `proxyCrossings`
  may be nonzero and then names the streaming debt honestly.
- **Kept/reverted:** kept provisional (owner drive is the gate).

### Fix 2 — Queue priority, lookahead, GPS route prefetch

- **Hypothesis:** street fetch/build queues sorted by radial
  distance to the player, so the tile behind the car could
  build before the tile it was about to enter; the lookahead
  centre capped at 260 m stopped warning earlier exactly at
  highway speed; a GPS ride only streamed 380 m of its known
  route.
- **Change:** queues order by the desired score (lookahead
  centre / route / loyalty) on street as in flight
  (`queueScore`); lookahead is 12 s of travel ceilinged at
  620 m desktop / 420 m phone (`lookaheadCapM`, walker centre
  moves metres); a riding cab fetch-prefetches route tiles to
  3 km desktop / 1.5 km phone, build still only when desired,
  desired tiles always first in the fetch queue. Held-tile cap,
  load radius and phone budgets unchanged.
- **Benchmark before:** code inspection + wall-hit stage data
  pending; radial order is provable from the old comparator.
- **Benchmark after:** pending owner reports (`proxyCrossings`
  and tile stage stats are the readouts).
- **Kept/reverted:** kept provisional.

### Fix 3 — Build preemption for urgent ground

- **Hypothesis:** the single sliced builder finished a scenery
  tile whole while urgent ground queued behind it.
- **Change:** a scenery build yields (partial discarded, parsed
  copy kept) when queued ground is ≤200 m away, the building
  tile is ≥150 m farther, and arrival is <8 s
  (`shouldPreemptBuild`). Replacements never yield; walkers
  never thrash. Counted as `buildPreemptions`.
- **Benchmark before/after:** pending owner reports.
- **Kept/reverted:** kept provisional.

### Fix 4 — Frame-budgeted build slices

- **Hypothesis:** the flat 18 ms desktop urgent slice is longer
  than a 16.7 ms frame before simulation or drawing, so every
  streaming frame was sub-60 by arithmetic — and streaming
  routinely never quite clears, making it sustained.
- **Change:** slice = min(shipped cap, frame spare) where spare
  is 16.7 ms minus measured non-streaming JS EMA and reserve,
  floored at 3 ms urgent / 1.5 ms scenery so tiles finish;
  arrival boost keeps its wider slice (`buildSliceBudgetMs`).
  Proxy ground absorbs a later tile instead of the frame
  absorbing the build. Phone caps unchanged, budgeted alike.
- **Benchmark before:** arithmetic (18 > 16.7) + owner js
  113.4/114.2 ms phone frame at 60 mph.
- **Benchmark after:** pending owner p95 while streaming;
  `tileBuildSlice` stage + `lastSliceBudgetMs` in the report.
- **Kept/reverted:** kept provisional.

### Fix 5 — Static matrix freeze

- **Hypothesis:** three.js recomposed every tile descendant's
  local matrix every frame although built tiles never move;
  with ~3,000 draw calls the scene graph is thousands of
  objects of pure JS before submission.
- **Change:** at install (and for aerial massing), solve world
  matrices once, then `matrixAutoUpdate` and
  `matrixWorldAutoUpdate` off for the subtree. Instance
  matrices, fade material swaps, visibility and uniforms
  untouched; moving things live outside tile groups.
- **Benchmark before:** 3,076 calls / js 18.7 ms first commit;
  3,456 calls head. No visual change by construction.
- **Benchmark after:** pending owner js ms / p95 standing.
- **Kept/reverted:** kept provisional.

### Fix 6 — Desktop governor that can hold 60

- **Hypothesis:** the governor could not hold 60 by
  construction: 26 ms line (≈38 fps, so sustained 40 fps never
  stepped), accumulation only while nothing streamed (whole
  sessions earned zero), and under the lens no pixel lever.
- **Change:** desktop judges 19.5 ms sustained 1.2 s streaming
  or not; sheds pixels under the lens in 0.1 steps to a floor
  of max(0.9, 70% of home), recovering on refresh-rate frames
  via the existing climb-back. Lens, shadows and radius still
  never shed under the lens. This supersedes the 2026-12-26
  no-step-down rule for resolution only, per the owner's
  ground-up prompt. Phone/low-power line, gate and ladder are
  exactly the shipped ones.
- **Benchmark before:** sustained 18–40 fps with no relief
  (owner evidence); governor events in reports will show it.
- **Benchmark after:** pending owner M4 run; governor events +
  pixelRatio in the report are the readout. If p95 does not
  improve ≥5%/1.5 ms, this fix reverts alone.
- **Kept/reverted:** kept provisional.

### Instrumentation completed

- Perf toggles now cover the URL-only experiments in-game
  (pane/phone have no URL bar): pixel ratio pin, lens MSAA,
  held-tile cap, draw layer — all live, none remembered.
- Report gains `proxyCrossings`, `buildPreemptions`,
  `lastSliceBudgetMs`, governor pixel floor.
- `bun run test` / `bun run check` scripts restored (suites +
  typecheck + city audit gate `--no-db`); guards 877 checks
  including streamPerf decisions. Step 4 (look gap) not
  started: targets first, per the prompt.

## 2026-12-29 — Deep pass (owner approved ONE pass, not slices)

Owner evidence that convicted the previous pass: phone
motorcycle 69 mph on 7th Avenue, **6 fps · 157.5 ms ·
js 150.5 · 721 calls**, proxy street bare ahead. The wall fix
worked (kept driving, no void); everything else did not.
Code-provable causes, all addressed in this one build,
pane-only, FPS pill kept, no feature removal:

1. **Only the build slice was budgeted.** Aerial massing built
   whole synchronously in the streamer tick; install stacked
   freeze/fade/unload traversals on the finishing slice;
   `measureHeldBytes` walked every held tile twice per install
   and once per aerial removal; the shared-cache sweep
   traversed every tile again. At speed those stacks are the
   150 ms JS frame at only 721 draw calls.
   **Fix:** one hard cap (`streamingBudgetMs`, phone ≤4 ms,
   desktop ≤6 ms, floored 1.5/2 ms) shared by tick bookkeeping,
   aerial slices, tile-build slice, install and deferred
   recount/sweep. Aerial is a generator now; installs queue to
   their own budgeted slot; held-bytes/sweep defer coalesced
   with incremental estimates keeping eviction math honest.
   Build yield granularity tightened (one building per step).
2. **Timers ran on capped sim dt.** At 6 fps the streamer tick,
   HUD, signs and governor stretched ~3x in real time.
   **Fix:** real elapsed time for bookkeeping timers; frame EMA
   time-weighted so it admits severe frames in ~0.3 s, not ~2 s.
3. **Governor could not help a phone driving fast:** streaming
   gate earned zero while always streaming, 1.2 s of capped dt
   per step, pixel floor 0.9. **Fix:** both tiers accumulate
   through streaming (streaming JS is hard-capped now, so the
   EMA is evidence), severity sustain 0.35/0.7/1.2 real s,
   pixel step 0.2 severe, phone floor 0.65, desktop floor
   max(0.75, 55% home), JS-bound frames shed crowd/traffic caps
   before shadows/radius. Recovery on real time.
4. **Tile pipeline behind the car:** phone fetch concurrency 1,
   desired set capped at 4 tiles, aerial one whole tile per
   0.3 s tick. **Fix:** second phone fetch lane above 12 m/s,
   corridor fetch-prefetch 16/26 s up the velocity line into
   parsed cache (fetch only, behind desired), aerial slices
   every frame by desired score, +2 corridor stand-ins at speed.
5. **Proxy street looked bare.** **Fix (baked, same merged
   batches):** light sidewalk ribbon under darker asphalt,
   centre dashes on wide roads, darker storefront band on
   massing buildings, land tone separated from sidewalk,
   tighter clear-day haze anchor so the streaming edge
   dissolves into aerial perspective.
6. **Per-frame scans at speed:** swept people-contact solved
   for every person/animal pool member per physics substep
   (8/frame at 69 mph) with no distance reject; sign refresh
   deduped places O(n²) and flattened all polys;
   nearest-road solved every segment. **Fix:** 9 m contact
   reject, name-map dedupe, grid polys, bbox-capped segment
   scan, sign refresh deferred at speed on strained frames,
   physics substeps capped 6 when strained (0.26 m/step at
   capped dt, inside collider diameters).
7. **Draw calls / scene graph:** static direct-child batch
   meshes sharing a material merge per tile at install
   (referenced facade/shop/lamp/detail meshes excluded);
   shadow map stops re-rendering every 8 m at highway speed
   on strained frames (refreshes at 60 m stale or recovery);
   tile fade cloning skipped at speed on strained frames.
8. **Far simulation:** traffic/peds past 80/150 m simulate and
   pose every 2nd/3rd frame with dt scaled, only on strained
   frames; near actors and anyone in a story keep full rate.

- **Benchmark before:** owner phone 6 fps · 157.5 ms ·
  js 150.5 · 721 calls at 69 mph; head phone 22 standing
  toggled-off, 9 driving; first commit never consistent 60.
- **Benchmark after:** pending owner device smoke — honestly
  unverified until then. Report gains `streamingBudgetLastMs`,
  `streamingSpentLastMs`, `installsDeferred`,
  `aerialBuildsFinished`, `staticMeshesMerged`,
  `deferredRecounts` beside `proxyCrossings`.
- **Kept/reverted:** kept provisional as one pass per owner
  instruction; any item that does not move p95 ≥5%/1.5 ms on
  owner runs reverts alone. Suggested commit split: (1) hard
  streaming budget + deferred install/recount, (2) aerial
  generator + proxy street look, (3) real-time timers +
  governor, (4) fetch lane + corridor prefetch, (5) scan
  rejects + sim tiers + substep cap, (6) static merge +
  shadow/fade gates, (7) haze look.
- **Checks:** guards 879, full `bun run test` suites green,
  client+server typecheck green, city audit `--no-db`
  high-severity 0.

## 2026-12-29 — Option 2: architecture replacement (owner decision)

Owner verdict on the deep pass: drive-through-unloaded works,
looks considerably worse than live, still 6 fps near Times
Square driving WebGL on the phone; Bike NYC on the same device
has considerably more detail without the same issues. Owner
chose Option 2: study Bike NYC at runtime via measurements
only, rebuild our renderer/streaming around measured budgets,
techniques fair game (own implementation/assets), target
parity — realism + fps + streaming. Base steer: latest pushed
GitHub head (live look) + FPS counter; discard pane-only
tuning/deep-pass changes that made the look worse; profiler/
toggles stay as instrumentation.

**Measurement honesty:** Bike NYC WebGL could not be measured
from the sandbox — Chromium refuses startup without the Hatch
WebGL domain policy, reference capture failed, and SwiftShader
numbers would be fiction. Full record, owner evidence (Mac
WebGPU High 55 fps 1448x759 world 1633 MB; iPhone 59 fps
451x750 world 322 MB; dense Perry Street smooth) and derived
budgets: `BIKE-NYC-MEASUREMENTS.md`. No code/assets/art/HUD
copied; techniques are generic proven methods in our code.

- **Hypothesis:** the frame is architecture, not tuning:
  3,456 calls / 141 programs standing (scene-graph/submission),
  113-150 ms JS streaming at speed (main thread), bare proxy
  (streaming debt visible), governor floors paying with the
  picture. Merged/instanced/baked detail inside explicit
  ceilings (renderBudget.ts: phone ≤650 calls / ≤48 programs /
  ≤4 ms streaming; desktop ≤950 / ≤64 / ≤6 ms) plus live-look
  governor floors is the shape that holds 55-60 on the owner's
  devices for the comparison game.
- **Change:**
  1. Live look restored: governor floors phone 0.9 / desktop
     max(0.9, 70% home) / non-lens 0.85, gentle 0.08-0.1 steps,
     calmer sustain; clear-day haze anchors back to live
     (fogNear 185+55 dayness, fogFar load+280+60, haze 0.2);
     shadow/fade/sim gates softened to street-speed live
     behaviour, LOD only far/fast/strained. Deep-pass
     look-worse tuning discarded; hard streaming budget,
     corridor/route prefetch, proxy ground, direction-aware
     queues and build preemption kept as architecture.
  2. Scene-graph ceiling: recursive static merge — every
     static opaque mesh in the tile subtree merges by
     material/shadow/render-order/attributes (was direct
     children, groups of 3+); referenced/transparent/
     instanced/userData/shared/morph/custom-depth excluded
     (staticMergeEligible). Merged bounds computed once.
  3. Budget census in Copy report: resident meshes/instanced/
     transparent/sprites/points/materials/geometries/triangles
     plus tier budget and over-budget verdict, so the next
     pass aims at a measured category.
  4. Proxy realism (merged batches, ≤4 extra draws/tile):
     cornice shadow lines, storefront awning bands, rooftop
     bulkheads + water towers, curb lines, sidewalk slab
     joints, street trees (branched trunks, canopy clusters)
     and lamps at mapped positions. Buildings/cars/characters/
     trees/sidewalks/main character in the detailed tile keep
     their sculpted/instanced/clearcoat/baked-AO detail; the
     proxy now reads at the same level instead of bare.
  5. Content/features/identity/interiors/SAY HI/FPS pill kept;
     phone/tablet budgets protected; no feature removal.
- **Benchmark before:** owner phone 6 fps near Times Square
  driving WebGL, looks considerably worse than live; Mac
  18-40 fps, 3,456 calls standing; phone js 150.5 ms at
  69 mph. Bike NYC same devices: 55/59 fps, more detail.
- **Benchmark after:** pending owner device smoke — honestly
  **unverified until the owner's FPS pill** on M4 + phone.
  Sandbox has no real GPU; audit/guards/typecheck are
  correctness only, never frame-time claims. Parity is the
  target, not a claim.
- **Kept/reverted:** kept provisional as one architecture
  pass per owner instruction; any item that does not move
  p95 ≥5% / 1.5 ms on owner runs, or that makes the look
  worse than live, reverts alone. Suggested commit split:
  (1) live-look restore (governor/haze/gates), (2) recursive
  static merge + renderBudget, (3) census report, (4) proxy
  realism batches, (5) docs/guards.

### Owner smoke that decides Option 2 (one line each)

- Phone, Times Square spawn: stand 10 s, read FPS pill.
- Phone, Seventh Avenue past 42nd Street at speed: pill +
  street ahead reads as a street (cornices, awnings, trees,
  lamps, curbs) with zero wall/slowdown?
- Phone, Perry Street dense block: pill (the Bike NYC
  comparison street).
- Phone, walk Broadway from Times Square: pill + crowd,
  cars, trees, sidewalks at live-or-better look?
- Phone, enter any shop interior and exit: streets still
  there, SAY HI intact?
- Mac, Times Square standing 10 s: pill + look vs live.
- Mac, drive Seventh Avenue past 42nd Street: pill + zero
  wall?
- Either, Profiler overlay On, Copy report: `sceneCensus`,
  `renderBudget.verdict.over`, `staticMeshesMerged`,
  `streamingSpentLastMs` vs `streamingBudgetLastMs`.

## 2026-12-29 measured-techniques pass (owner: build now)

Native Bike NYC numbers above (BIKE-NYC-MEASUREMENTS.md) replace
the derived budgets as the aim. Change: Auto renderer restored
(tri-state Auto/WebGPU/WebGL, persisted, legacy on/off migrated);
dynamic resolution from the measured world-pixel ceiling and
scaler range; resident desktop corridor/world budget raised,
phone protected byte-identical; location-tuned density; detail
modelling decoupled from WebGPU presentation, governor sheds it
only after the scaler is spent. Benchmark after: pending owner
device smoke — unverified. Any item under 5% / 1.5 ms at p95 or
worse-looking than live reverts alone.

Owner smoke, one line each:
- Mac, Times Square standing 10 s: FPS pill + look vs live?
- Mac, Perry Street block: pill + stoops/cornices/parked rows/trees?
- Mac, drive 6th Avenue past W34th: pill + zero wall/slowdown?
- Mac, City Guide → Renderer Auto/WebGPU/WebGL: each switches and sticks after reload?
- Phone, Times Square spawn: pill (Auto on, lean budgets)?
- Phone, Seventh Avenue at speed: pill + zero wall?
- Phone, enter a shop and exit, SAY HI a pedestrian: intact?
- Either, Profiler Copy report: pixelRatio/home/floor, held MB, census.

## 2026-12-29 void/pop-in pass (owner Mac video)

Owner evidence: standing/walking Times Square 28-36 fps,
scooter 7th Avenue 24-43 fps with the streaming queue growing
to 14 to go, and at the end a section of Times Square that
never populated — no street items, even when going back —
plus the named hazard: driving in an untextured void, then a
Citi Bike rack pops in and you crash out of nowhere.

Root causes found in code, each fixed at its stage:

1. **Invisible dock solids.** Dock groups draw only on a built
   tile, but `dockSolids` existed on any ground within 360 m.
   In the void the rack was solid before it was visible.
   Solids now gate on the built tile and refresh when the
   built set changes, not only after 60 m of travel.
2. **Queue order tied near ground with scenery.** The desired
   score gives any tile containing the lookahead centre about
   -60 and the tile underfoot about 0, so fetch/build/aerial
   order among near tiles was insertion order. New urgent
   band (`streamQueueScore`): ground within 200 m on/ahead of
   the body first by true distance; behind a fast body is
   scenery again.
3. **Head-of-line hostage.** Build-start examined only the
   queue head (plus a cheaper scan requiring a free slot); a
   scenery tile that could not build at cap/budget stopped
   urgent ground behind it indefinitely. The queue is now
   tried in priority order, up to eight candidates, each with
   its own eviction. Install queue likewise nearest-first.
4. **Aerial scenery ate the whole streaming budget.** Proxy
   slices ran before the detailed build and could consume the
   2 ms/frame floor every frame, starving the detailed tile.
   Urgent detailed ground slices first now; massing takes the
   leftover. Aerial cap full of scenery yields its farthest
   proxy to urgent ground.
5. **Void budget floor.** On unbuilt ground the budget floored
   at 2 ms/frame shared with everything, stretching a dense
   build across a minute of wall time. Void recovery widens
   it arrival-like (desktop 12 ms standing / 8 at speed,
   phone 8/5) until the tile underfoot installs.
6. **Permanent bad-tile ban.** Three build strikes meant flat
   ground for the session — returning changed nothing, which
   reads as "never loaded". Now a 60 s cooldown, then one
   more try when the player is near. Fetch backoffs (incl.
   the 5-minute outside-region answer) cap at 15 s for ground
   within 70 m.
7. **Desired-set slice could drop the ground being entered.**
   The tile 2.5 s ahead and the lookahead-centre tile are
   guaranteed desired; scenery yields the slot.
8. **Fetch lanes.** Urgent ground at the queue head earns one
   extra lane instead of waiting behind in-flight scenery
   prefetches it cannot preempt.
9. **Pop-in grace.** Furniture/docks that installed within
   1.5 s in front of the fast driven vehicle break/slide
   without damage or impulse pay. Buildings/railings never
   grace (proxy massing showed those silhouettes); slow
   drivers get no grace.
10. **JS churn.** The vehicle solids list (vendor map, six
    spreads, three filters) rebuilt per body circle per car
    per frame; built once per car now.

Also restored `test`/`check` package scripts the guard
suites already expected (893 guards + 101 accuracy-phase4 +
128 venue-formats pass; client typecheck clean).

Benchmark after: pending owner device smoke — unverified
until his run. Sandbox has no real GPU; no fps claim.

Owner smoke, one line each:
- Mac, drive 7th Avenue fast through Times Square, loop back
  and stop in the section that stayed empty: streets/items
  populate within seconds?
- Mac, same drive: any crash from furniture/dock pop-in?
- Mac, Times Square standing 10 s: FPS pill?
- Phone, Times Square spawn + Seventh Avenue at speed: pill,
  street ahead populated, zero wall?
- Either, Profiler Copy report: streaming count drains to 0
  standing still?

## 2026-12-29 settled-frame pass (owner Mac, Broadway/Times Square dusk)

Owner evidence: standing still, fps swung 15→42→23→30→7 while
the area settled; once settled it hovered ~40. Screenshot:
**42 fps · 23.6 ms · js 23 · 3,535 calls**, Broadway at Times
Square, dusk. Two problems: a settled ceiling (js alone past
the 16.7 ms frame budget, thousands of calls) and settling
spikes. Targets: js 23→<8, calls 3,535→<1,000, spikes not
below ~30 fps. No look stripping; Auto renderer, dynamic
resolution, resident world, void/pop-in fixes, content, SAY HI
and the FPS pill kept; phone budgets unchanged.

Root causes found in code, each fixed at its stage:

1. **Merge exclusions were the call count.** The static merge
   refused any geometry with groups — every primitive
   (Plane/Box/Cylinder) carries one group, so grade signs and
   text-sign faces never merged — refused shared geometry
   (both faces of every text sign), and refused the whole
   desktop-detail layer via its userData tag, which has drawn
   in every renderer mode since the measured pass. Single-group
   and shared geometry now merge (shared originals are never
   disposed); detail meshes merge inside their own partition
   and the merged mesh carries the tag, so the layer toggle
   and far-detail LOD still own it. Transparent, referenced,
   instanced and multi-material meshes still stay their own.
2. **Merge copy was a GC spike.** Cloned geometry plus
   per-element pushes into growable number arrays. Now typed
   arrays sized once, positions/normals transformed in place,
   chunked yields inside huge meshes, bounds from the copy.
3. **Far tiles drew their detail layer.** Twelve resident
   detailed tiles submitted clutter, crates/bundles, parked
   chrome, prop detail, steam, parked lamps/taxi signs/contact
   blobs and prop blobs inside a 900 m fog. Past 340 m
   (hysteresis to 300 m) that layer rests; buildings,
   storefronts, trees, lamps and parked bodies keep drawing.
   Phone behaviour unchanged.
4. **Far agents posed at full rate at the settled frame.**
   Lower-rate tiers only engaged past a 30 ms EMA; at 23.6 ms
   all 224 pedestrians and 54 traffic cars simulated/posed
   every frame. Desktop now tiers past 130/220 m once the
   frame is past 20 ms, dt scaled; near/story/contact agents
   keep full rate. Phone keeps the shipped tier exactly.
5. **Shadow pass re-rendered on every settling install.**
   Dirty-only refreshes coalesce to one per 350 ms while
   streaming is busy or the frame is strained; movement
   refreshes never delay, and the map lands exact.
6. **Scenery installs stacked first-draw costs.** Freeze/fade/
   unload traversals plus geometry/texture upload and program
   compile landed in one frame per tile. Scenery past 200 m
   now installs at most one tile per 300 ms on strained
   frames; underfoot/arrival/void ground installs immediately,
   exactly as the void pass promised.
7. **No call attribution.** The profiler census now estimates
   visible-in-frustum submissions by category (tile / aerial /
   agents / other, transparent / instanced / detail / sprites)
   from the live camera, so the next cut aims at a named
   category from the owner's report. Main pass only; a shadow
   re-render adds its casters on top.

Also restored the `test`/`check` package scripts the guard
suites expect (898 guards + 101 accuracy-phase4 + 128
venue-formats pass; client+server typecheck clean).

Benchmark after: pending owner device smoke — unverified
until his run. Sandbox has no real GPU; no fps claim. Any
item under 5% / 1.5 ms at p95 or worse-looking than live
reverts alone.

Owner smoke, one line each:
- Mac, Broadway/Times Square dusk, stand still 30 s: pill
  settled fps/ms/js/calls, and worst dip while settling?
- Mac, Perry Street block: pill + stoops/cornices/parked
  rows/trees at live-or-better look?
- Mac, drive 6th Avenue, loop back through Times Square:
  streets/items populate on return, any pop-in crash?
- Mac, City Guide → Renderer Auto/WebGPU/WebGL: each switches
  and sticks after reload?
- Phone, Times Square spawn + Seventh Avenue at speed: pill,
  street ahead populated, zero wall?
- Phone, enter a shop and exit, SAY HI a pedestrian: intact?
- Either, Profiler Copy report at Times Square:
  `sceneCensus.drawnEstimate` by category + `staticMeshesMerged`?

Addendum, same pass (owner clue via another coding agent):
many small textured meshes submitted alone — street signs,
subway signs, marquee screens, billboards, up to 90
energy-grade signs per tile — plus 21 steam sprites per tile.

- **Sign/screen atlas per tile.** Marquee faces, Times Square
  screens and subway entrance faces collect as quads and
  flush into shelf-packed atlas chunks (2048×≤2048, native
  canvas resolution, 2 px bleed pad), one material per chunk;
  street-name blades atlas the same way untinted (they were
  one call per distinct street name per tile). Caps per tile:
  screen faces 52 desktop / 34 phone, marquees 26 / 16,
  blades 110 / 64; Times Square screens keep 27 / 18.
  Energy-grade signs keep the 90 cap and now merge by grade
  material (single-group planes, shared geometry allowed).
- **Steam instanced.** 21 sprites per tile (3 vents × 7)
  become one instanced billboard mesh per tile with per-puff
  alpha; same rise/scale/fade, fog matched in shader.

Guards 899 + 101 + 128 pass; typecheck clean. Still
unverified until owner smoke; sign faces at native
resolution, so any softening/mirroring is a regression to
report, not a trade.

Addendum 2, same pass (owner draw-layer isolation, Mac
Times Square, pre-pass build): Buildings 88 fps · 11.3 ms ·
js 10.7 · 135 calls; Roads 85 fps · 11.7 ms · js 11.1 ·
83 calls; Props 36 fps · 27.7 ms · js 26.9 · 3,259 calls;
All 36 fps · 27.5 ms · js 26.5 · 3,341 calls. noRender
solid 120 fps · 8.4 ms · js 5.3 (2,935 calls listed, draw
skipped): CPU update is fine, draw submission of the props
layer is the cost. Props = everything untagged (solid/glow
batches, instanced furniture/cars/trees, signs, screens,
steam, detail layer, agents).

Response in this pass, beyond the merge/atlas/steam work
above: small instanced furniture (cones, signs, bins,
benches, racks…) rests with the far-tile detail LOD past
340 m — trees, lamps, signals, bus shelters and parked
bodies keep drawing. The profiler census now attributes
drawnEstimate by the same buildings/roads/props layers,
counts visible shadow casters, and lists top material
kinds, so the owner's next report names what remains.
