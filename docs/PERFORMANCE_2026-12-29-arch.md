> **Superseded 2026-12-29:** this attempt was reverted-unproven
> under the 5% / 1.5 ms at p95 rule (docs/perf/LOG.md). The pane
> is back on the pushed GitHub head plus instrumentation. This
> file stays as history; the code described here is not in the tree.

# Performance architecture slice — 2026-12-29 (counter evidence)

Pane-only. No zip, no push. Owner device verdict is the gate.

## Owner evidence

Video + screenshots after slice 3: walking 20–44 fps (22–63 ms),
driving ~65 mph hits end of loaded map at 42nd Street again,
stopped at dusk on 7th Avenue: WebGPU Auto 27 fps / 37.4 ms,
WebGL Off 30 fps / 33.5 ms, "Streaming… 1 to go" in both.
Owner: "i think we're going about these fixes in the wrong way."

## Architectural diagnosis (why 35 ms stopped, both paths)

The two presentation paths share one scene render, so the common
cost is the scene + frame structure, not the composite or lens:

1. **The governor could never answer at 30 fps.** Desktop severe
   line was 42 ms; governor timer earned zero while streaming
   (a 540 m radius streams at any speed, hence "1 to go" stopped);
   pixels/shadows/radius were lens-protected below severe. At
   27–30 fps the session sat there by design, forever. The
   comparison tier holds 55–60 fps on the same M4 Pro by sizing
   its backing store to the frame (1448×759 = 1.1 Mpx shown at
   2592×1359; phone 451×750, 59 fps, 322 MB).
2. **The internal-resolution floor defeated its ceiling.** Ratio
   floor 0.8 on a 2592×1359 pane = 2.25 Mpx composite backing,
   double the tier above, before the copy+bloom or lens passes.
3. **Scenery builds borrowed the walking frame.** "Urgent" was a
   fixed 200 m, so standing/walking a scenery tile borrowed
   8–13 ms of every frame until done, then the next desired
   tile did. That is the walking stutter and the counter that
   never drains; it also starves corridor builds of wall time.
4. **No distance LOD on detail.** Desktop-detail relief (piers,
   sills, lintels, AC, blinds…) and parked rows drew for every
   held tile at every distance — sub-pixel past ~320 m under fog
   and lens, triangles and draw calls paid anyway. Facades are
   already merged per tile; NPCs/traffic/parked are instanced;
   lights are hemi+sun+fill with pooled decals (no dynamic
   point lights). The remaining structural costs are fragment
   area (above), detail triangles at distance, and traversal.
5. **Static city paid dynamic traversal.** Every merged tile
   batch recomputed matrixWorld every render (twice on shadow
   frames); nothing in a built tile moves.

December 16 (33k lines, smooth) had none of: composite/lens
presentation, desktop detail layer, scene.environment IBL on
every standard material, 540 m/9-tile desktop radius. None of
that is removed here; the frame budget now prices it.

## What changed (approach, not tweaks)

- **Frame-budget governor (desktop):** sustained frames past
  ~21 ms earn steps streaming or not (~1.2 s per step, faster
  past 32 ms). Ladder spends internal resolution first
  (0.1-ratio steps to a 0.5 floor), shadows only past the
  severe line and below the pixel floor, radius after that;
  pixels and shadows recover when headroom returns. Lens and
  WebGPU composite are never shed; no graphics feature removed.
  Phone governor rules unchanged.
- **Backing ceilings bind:** composite 1.25 Mpx, plain lens
  1.7 Mpx, ratio floor 0.55 (was 1.7/2.6 Mpx with a 0.8 floor
  that overrode them on large panes).
- **Urgent = near or seconds-from-arrival:** <70 m, or corridor
  time-to-arrival <13 s. Scenery slice capped at 3 ms when the
  frame is already strained; corridor urgent keeps its bounded
  frame share, so the ahead tile gets more wall time, not less.
- **Distance LOD:** desktop-detail meshes + parked rows stop
  drawing past 380 m rect distance, resume inside 320 m
  (hysteresis). Facades, massing, storefronts, identity and
  interiors draw at every distance.
- **Static freeze:** tile matrices frozen at install (steam,
  pickable boxes, knockables excepted).
- **Counter tells more:** FPS pill now also shows script ms and
  draw calls, so the next verdict names the remaining cost
  class (js vs calls vs pixels) from the screenshot alone.
- `package.json` test/check scripts restored (check = typecheck
  + full suite + city audit gate).

Worker/off-main-thread tile build was considered and not taken
this slice: buildTile touches THREE scene objects, shared
material/texture caches and identity resolution throughout;
moving it is a multi-slice refactor, and the headroom cap +
urgency fix removes scenery from the walking frame without it.
If js ms on the counter still dominates after this, that is
the named next architecture step, with numbers.

## Verification

- Full suite green: 2,897 checks (guards 871, accuracy phases
  1–5, Tier 1 batches 3–6, venue formats/sport, friendly).
- Typecheck clean (client + server). City audit high-severity
  0 → 0 (stored tiles + Overture).
- No fps proof claimed from here: headless audit browser is
  software-rendered and times out on the unmodified baseline
  alike. Before = owner counter (27 Auto / 30 Off stopped,
  20–44 walking). After = owner run below, read off the pill
  (fps · ms · js · calls).

## Named smoke (stop for verdict)

- Spawn West 46th Street, dusk, Auto: stand still 10 s, then
  walk/run Seventh Avenue/Broadway — pill fps/ms/js/calls at
  rest and walking; target 55–60, counter drains or scenery
  no longer taxes the frame.
- Same spot, WebGPU Off: compare pill numbers.
- Steal a car, Seventh Avenue south full speed past 42nd
  Street at ~65 mph: textured ahead, no end-of-map, no
  65 → 1 collapse.
- Barclays Center, Arthur Ashe Stadium, Madison Square
  Garden, Metropolitan Museum of Art: enter, exit — unchanged.
- SAY HI: card plus keyboard 1, stakes intact.
- Phone HUD clean, no reload; pill readable, not covering
  controls.
