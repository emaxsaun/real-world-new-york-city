> **Superseded 2026-12-29:** this attempt was reverted-unproven
> under the 5% / 1.5 ms at p95 rule (docs/perf/LOG.md). The pane
> is back on the pushed GitHub head plus instrumentation. This
> file stays as history; the code described here is not in the tree.

# Performance slice 2 — 2026-12-29 (Seventh Avenue video)

Pane-only. No zip, no push. Owner device verdict is the gate.

## Evidence

Owner video, Auto mode, M4 Pro pane: spawn West 46th Street,
walk Times Square, steal a car, drive Seventh Avenue south to
~60 mph. Radio audio stuttering (main thread struggling), built
city ends around 42nd Street, speed collapses, untextured/flat
ground ahead. The 2026-12-28 corridor slice was insufficient at
car speed.

## Root causes

1. Horizon was ten seconds of travel (270 m at 60 mph) with caps
   at 380 m desktop / 300 m phone — fetch + parse + sliced build
   on a struggling thread takes longer, so the desired centre
   never got far enough ahead of the car.
2. Build slices were fixed milliseconds per frame: at 20 fps the
   8 ms urgent slice built 160 ms of tile per second. The slower
   the session, the later the street ahead arrived. Urgency was
   a fixed 200 m — seven seconds at 60 mph.
3. Desktop backing ceiling was 5.2 Mpx, and in Auto the WebGPU
   composite copies and blooms that whole frame every frame on
   top of the WebGL render. The comparison app renders its world
   at 1448x759 shown at 2592x1359 for 55-60 fps on the same
   machine; internal resolution is its tier.
4. Radio beats scheduled one per frame, anchored to whenever the
   frame ran — tempo was the frame rate's hostage, which is how
   the struggle was audible.
5. Governor severe steps earned half time and shed 0.15 ratio:
   several seconds per step, most of a Seventh Avenue run to
   reach a playable ratio.

## What changed

- Lookahead fifteen seconds at car speed, caps 660 m desktop /
  430 m phone (`phaseF.ts` streamLookaheadM). Caps, budgets and
  byte ceilings untouched; corridor score and the pinned
  underfoot tile unchanged.
- Corridor prefetch: at car speed the next tile(s) up the avenue
  (640 m and 980 m samples desktop, 560 m phone) are fetched and
  parsed before they are desired, queued behind every desired
  tile, fetch-only — no geometry, no build slot.
- Urgency is thirteen seconds of travel at corridor speed; the
  build slice is a bounded share of the measured frame when
  struggling (desktop urgent up to ~30% of frame, capped 13 ms;
  smooth sessions keep the shipped numbers exactly).
- Internal resolution tier: desktop backing ceiling 1.7 Mpx on
  the composite path, 2.6 Mpx plain lens, native up to 2x on a
  small pane, floored at 0.8. Phone/tablet ratios unmoved. No
  look removed — same grade, lens, detail layer and city.
- Radio beats schedule 1.6 s ahead on the audio clock; stalls
  longer than the buffer resync instead of bursting; station
  change dips the old station's scheduled beats.
- Governor: deep trouble (~15 fps) earns 1.5x timer and sheds a
  quarter pixel ratio per severe step.
- Honest diagnostics in City Guide performance details: renderer
  path, world rendered vs shown size, measured fps from the
  frame-interval EMA, held city MB.
- `package.json` test/check scripts restored (check gates on the
  city audit).

No graphics advancement removed, no identity/interior change.
Nothing copied from the comparison app — technique only
(internal-resolution tier, diagnostics line).

## Verification

- Full suite green: 2,894 checks (guards 868, accuracy phases
  1-5, Tier 1 batches 3-6, venue formats/sport, friendly).
- Client typecheck clean. City audit high-severity 0 -> 0.
- No screenshot proof — the named smoke is the owner's M4 Pro:
  Seventh Avenue full speed past 42nd Street, radio smooth.

## Named smoke

- Spawn West 46th Street, Auto: steal a car, Seventh Avenue
  south at full speed past 42nd Street — textured streets ahead,
  no end-of-map, no speed collapse to let tiles catch up.
- Radio on the same run: steady tempo through streaming.
- City Guide performance details: rendered vs shown size and
  fps tell the truth about the tier in force.
- Barclays Center, Arthur Ashe Stadium, Madison Square Garden,
  Metropolitan Museum of Art: enter, exit — unchanged.
- SAY HI: card plus keyboard 1, stakes intact.
- Phone HUD clean, no reload.
