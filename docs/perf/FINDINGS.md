# Performance findings — Phase 1 + ground-up pass

## Update 2026-12-29 (ground-up pass, owner prompt)

First-commit evidence settled the history question: e2069ac
(pure WebGL) on the owner's phone was never consistent 60 —
32 fps · 30.8 ms · js 18.7 · 3,076 calls in a car on 7th
Avenue, walking 29–41 fps, driving 14–16 fps at 52–62 mph,
outrunning tile loading into the void at ~73 mph. Head is
worse (22 standing toggled-off, 9 driving) but not considerably
worse for everything added. No bisect, no feature removal:
the costs are original architecture. Code-provable attributions
acted on this pass (LOG.md, each kept provisional on owner p95):

1. **Governor could not hold 60 by construction** — 26 ms line,
   streaming gate earning zero in whole sessions, no pixel
   lever under the lens. Fixed desktop-only; phone unchanged.
2. **Build slices guaranteed sub-60 while streaming** — flat
   18 ms desktop urgent slice inside a 16.7 ms frame. Now
   frame-budgeted; proxy ground absorbs late tiles.
3. **The wall was the guard, not the ground** — at grade,
   physics and shoreline planes already answer proxy ground;
   `keepOnBuiltGround` velocity zeroing was the stop. Driven
   cars now cross unbuilt tiles unslowed; crossings counted
   and logged with the missing tile's stage. Decks/feet keep
   the guard.
4. **Queues were radial, not directional** — street fetch/build
   sorted by distance to the player, ignoring the lookahead /
   route score flight already used. Now desired-score order,
   12 s lookahead, GPS route fetch-prefetch, scenery-build
   preemption for urgent ground.
5. **Static tiles paid per-frame matrix composition** for
   thousands of objects. Frozen at install; no visual change.

Still unproven until owner runs: CPU vs GPU split on the M4
(noRender/noUpdate/GPU timers), draw-call cost vs triangles/
programs, shadow refresh cost, Bike NYC renderer.info
comparison. Step 4 (look gap) waits for the frame target.

### Owner runs that decide this pass (main Space, latest head)

Mac, production/pane, plugged in, Low Power off, zoom 100%:
(1) Profiler overlay On, stand at spawn 10 s after streaming
settles, Copy report. (2) noRender On, 10 s, Copy. (3)
noUpdate On (noRender Off), 10 s, Copy. (4) Bench routes On →
Drive Seventh Ave past 42nd, cold then warm: pass = zero wall
hits; note `proxyCrossings`. Phone: profiler standing, then
the Seventh Avenue drive. Paste reports back labelled; any fix
under 5% / 1.5 ms at p95 reverts alone (LOG.md commit split).

---


Status: **baseline reverted 2026-12-29; dominant cost not yet
proven.** The tree under measurement is the **pushed GitHub head
(commit 545beef: SAY HI + Tier 1 at 100 sheets + Barclays/Arthur
Ashe, WebGL default with WebGPU opt-in as pushed, original radio
tempo, original resolution/look) plus instrumentation only** —
the FPS counter pill, this profiler, the kill switches, and the
bench harness. Last night's four perf attempts (corridor
streaming/planting/auto-detect, horizon/prefetch/resolution/
radio scheduler, steady-state cuts, frame-budget governor/LOD)
are reverted-unproven under the 5% / 1.5 ms at p95 rule; LOG.md
records each with the owner evidence that convicted it. No
performance fix is in this build. The numbers that decide
Phase 2 must come from the owner's M4 and phone running the
profiler below — the builder has no real-GPU browser, and any
frame times from a sandbox or software renderer would be
fiction dressed as evidence. This file separates (a) owner
evidence already in hand, (b) facts verified in the baseline
code, and (c) questions only the owner's runs can answer.

## Owner evidence (2026-12-28/29)

| Scenario | Result |
| --- | --- |
| Standing still, WebGPU On (arch slice) | 32 fps · 31.7 ms frame · js 28.8 ms · 3,456 draw calls (FPS pill) |
| Standing still, WebGL (arch slice) | 34 fps · 29.3 ms · js 26.7 ms · "1 calls" (see accounting note below) |
| Walking/running around spawn | 18–44 fps, visible stride stutter at walking pace, dusk |
| Stopped in car, Seventh Ave | ~27 fps WebGPU / ~30 fps WebGL |
| Driving Seventh Ave past 42nd | ~65 mph → 1 mph at end of loaded map; "Streaming… 2 to go" never clears, even on foot |
| Phone, driving 7th Avenue 60 mph, Day | **9 fps · 114.2 ms · js 113.4 · 747 calls** (2026-12-29 morning screenshot) |
| Comparison (Bike NYC, same M4) | ~55–60 fps constant, looks better |

The standing/walking/driving rows were measured on builds that
contained last night's attempts; they are evidence the attempts
did not work, not baseline numbers. The first baseline numbers
are the owner's next runs from the Perf toggles. The phone row
is the current pane before the revert; the revert restores
pushed phone budgets exactly and does not claim to move it.

## What the baseline code already proves

1. **JS-side time is most of the reported frame** (28.8 of
   31.7 ms standing; 113.4 of 114.2 ms on the phone at 60 mph).
   That does **not** yet prove CPU-bound: render-submit time
   inside the JS number can include GPU backpressure when the
   queue is full. noRender vs noUpdate plus the GPU timer
   queries settle it — experiment 1 in the matrix below.
2. **3,456 draw calls standing still is a prime suspect**,
   whatever else is true. It is the scene-pass count from the
   WebGPU path, which renders the scene plainly before
   presenting.
3. **The WebGL pill's old "1 calls" was an accounting
   artifact**: the pill read `renderer.info.render.calls` after
   the whole lens path, whose final render is the composite
   quad, and Three resets info per render. The retained frame
   profile captures calls/triangles per frame; compare like
   with like.
4. **Renderer default as pushed: WebGL, WebGPU opt-in.** No
   auto-detect. The City Guide WebGPU composite toggle is
   On/Off, off by default, remembered. The Perf "WebGPU force
   off" switch overrides it for an experiment without rewriting
   the preference.
5. **The lens has no AO pass.** It is: scene → half-float
   target (4× MSAA on desktop gloss), half-resolution
   depth-aware blur, composite (depth-of-field mix + bloom
   from the blur + vignette + ACES/sRGB/dither). AO/sharpening/
   grade were removed 2026-12-26 for striping. `?ao=0` is
   accepted and reported as a no-op; `?dof=0` zeroes DOF
   strength (blur still runs for bloom), `?bloom=0` zeroes the
   bloom term, `?msaa=` resizes the lens target's samples.
   Canvas MSAA is fixed at context creation and reported
   separately.
6. **Shadow map is 3072 px on desktop gloss**, manually
   refreshed (`autoUpdate=false`), recentered after **8 m** of
   street-level movement (the baseline; the 24 m recenter was
   attempt 3, reverted). The shadow pass renders inside the
   scene render, so the report derives its cost: median scene
   GPU time on shadow-refresh frames minus median on other
   frames, labeled derived. Refreshes/sec are counted directly.
7. **Desktop backing budget is the pushed ~5.2 Mpx**
   (`desktopRatio`, up to 2.0). The 1.7/2.6 and 1.25/1.7 Mpx
   ceilings were attempts 2 and 4, reverted; the degraded
   look the owner rejected is gone with them. `?dpr=` pins the
   pixel ratio and disables the governor's pixel lever and
   earning, so a dpr sweep measures pixels alone.
8. **Governor (baseline code):** judges the frame-interval EMA
   (desktop line 26 ms, phone/low-power 19 ms) and only earns
   time while **not streaming** and not teleporting; after
   2.2 s sustained (1.2 s compact) it steps: earned pixels
   back → CSS grade layer → phone pixels to a 0.9 floor →
   non-lens pixels to 0.85 → shadows (non-lens only) → load
   radius/max tiles (non-lens only) → crowd/traffic caps.
   Under the desktop lens, pixels/shadows/radius are never
   shed; crowd density is the one desktop lever. Recovery
   under 17.4 ms EMA. So at 27–34 fps with "Streaming… 1 to
   go" showing, the baseline governor earns nothing — whether
   that is the story or a symptom is what the governor change
   events in the report show.
9. **Tile lookahead is playerVel × 6 seconds** (the brief's
   number; the 10 s/15 s horizons and corridor prefetch were
   attempts 1–2, reverted). Desired/fetch/build/eviction order
   is radial by rect distance with flight loyalty; there is no
   corridor score, no build preemption, and ground within 70 m
   rect distance cannot yield budget. At 65 mph ≈ 29 m/s the
   lookahead centre is ~174 m ahead; the tile must be fetched,
   parsed, built in slices and installed before the car
   arrives.
10. **Lookahead follows straight velocity**, not the road
    graph, for manual driving (GPS rides override the centre
    to a route sample ahead). A turn onto a new avenue aims
    the lookahead only once velocity does.
11. **Build slices are fixed milliseconds** (baseline
    `tileBuildSliceMs`: desktop urgent 18 ms / scenery 9 ms;
    phone urgent 7 ms, strained 6 ms, scenery 3.5/1.5 ms).
    At 20 fps an 18 ms urgent slice is most of the frame
    before simulation or drawing; at 9 fps on the phone the
    slice cadence stretches tile arrival across wall time —
    the compounding the brief suspected. The report's
    `tileBuildSlice` stage and per-tile
    `buildSliceTotalMs`/`buildWallMs` quantify it.
12. **`keepOnBuiltGround` is the wall** and still zeroes/
    quarters car velocity. Phase 1 does not remove it; it logs
    every driving activation as a bug — speed, penetration,
    distance to nearest built edge, missing tile and its
    pipeline stage (not-requested / desired-not-queued /
    fetch-queue / fetching / parsed-cache / build-queue /
    building / bad-tile / retry-backoff), frame EMA, fps,
    streaming count — to the report and `console.error`.
    Walking hits are counted separately.
13. **Radio is the pushed scheduler**: one beat per ambient
    tick, step 0.42 s (0.31 s on station 1), anchored to when
    the frame ran. The audio-clock lookahead scheduler and
    both tempo changes were attempts 2–3, reverted.
14. **Fetch-stage honesty:** `fetchMs` in the report covers
    device-store lookup + network + server pull if stale +
    JSON parse, because all of it happens inside the shell's
    single `fetchTile` promise. It is not split further; do
    not read it as pure network time.
15. **GC pauses are not exposed to web pages.** The report
    gives long tasks >50 ms (PerformanceObserver where
    supported) and JS heap samples (Chrome only) as the honest
    proxy. Battery state is reported where
    `navigator.getBattery` exists; macOS Low Power Mode is not
    readable from a page and stays a manual check.

## Questions still open (need owner data)

- CPU-bound or GPU-bound, desktop and phone? (noRender /
  noUpdate / GPU timers)
- If GPU: which pass, at what backing size? (dpr + lens/dof/
  bloom/msaa/shadow sweeps)
- If CPU: top self-time functions standing and walking
  (Chrome Performance profile), and which stage ring dominates.
- Shadow hitch magnitude and refresh rate while walking/
  running at the baseline 8 m recenter.
- Draw calls vs Bike NYC on the same browser (Spector.js/
  DevTools measurements only — no code or asset copying).
- Governor behavior in a real owner session: what stepped,
  what floor it stopped at, whether streaming starved it.
- Was it ever 60 on this machine? (git bisect with the
  harness; older commits lack newer systems — compare like
  with like.)
- Tile stage durations (desired→fetch-queue→fetch→build-
  queue→build→install) vs car crossing time at 20/40/60 m/s;
  which stage the missing tile was in at each wall hit.
- Why "Streaming… 2 to go" never clears on foot: the in-flight
  tile records in the report name the stuck tiles and stage.
- Phone 9 fps at 60 mph: which stage owns the 113 ms — tile
  build slices, streaming bookkeeping, traffic/people, or
  render submit backpressure? (Profiler + bench drive on the
  phone itself.)

## Environment checklist (confirm before measuring)

- [ ] Chrome (not Safari) for the desktop matrix; note if a
      row is Safari or the pane.
- [ ] Hardware acceleration on: `chrome://gpu` shows
      Metal/ANGLE, **not** SwiftShader. The report's GPU
      string should name the M4.
- [ ] Plugged into power; macOS Low Power Mode **off**.
- [ ] DevTools closed during runs (open DevTools skews
      results); no CPU/network throttling left on.
- [ ] Browser zoom 100%; window size recorded (report
      carries it).
- [ ] Screen refresh: ProMotion 120 Hz vs 60 Hz — the report
      estimates it; judge frame times against the real rate.
- [ ] Extensions off / fresh profile if possible.
- [ ] Production build (the deployed site, the pane, or
      `bun run build` + start), not a dev server.
- [ ] Note cold vs warm tile cache per driving run (first run
      after clearing site data = cold; repeat = warm).
- [ ] Phone rows: note battery/thermal state; the 9 fps shot
      was at 100% battery.

## Owner step-by-step

**No URL bar needed.** City Guide → Controls → **Perf** holds
the switches: Profiler overlay, Bench routes, noRender,
noUpdate, Lens off, Shadows off, Pedestrians off, Traffic
off, WebGPU force off. Each flips live; none is remembered.
On the direct site the URL flags (`?perf=1`, `?noRender`,
`?lens=0`, …) still work and set the toggles' starting state;
flags also work after `#` if a shell strips `?`.

One variable at a time, same bookmark, same window. For each
row: set the switch, close the guide, wait for streaming to
drain, press **Reset samples** in the PERF overlay, wait 10 s
standing still (or run the route), press **Copy report**,
paste it back with the row label. The overlay updates once a
second; p50/p95 are the last 10 seconds.

### The decisive five (standing at spawn / Times Square dusk)

1. **Profiler overlay On**, everything else Off — baseline.
   Copy report.
2. **noRender On** — update only. If fps jumps toward refresh
   rate, the frame is render/GPU; if it stays ~30, it is
   simulation CPU. (Picture freezes; toggle back in the guide.)
3. **noUpdate On** (noRender Off) — render only.
4. **WebGPU force off On** with the composite opt-in On —
   confirm composite off in the overlay. (Baseline default is
   already WebGL; this row matters only with the opt-in on.)
5. **Bench routes On** → **Drive Seventh Ave past 42nd** —
   pass = zero wall hits; the JSON names the missing tile's
   stage.

### Then, as the five point

6. Lens off; Shadows off (Reset samples after toggling —
   materials recompile once); Pedestrians off; Traffic off.
7. Bench routes: Times Square standing, Walk Broadway,
   Drive BQE, Crowded sidewalk, Interior — 60 s each, cold
   then warm for the drives.
8. Phone: Profiler On standing, then Bench Seventh Avenue
   drive; Copy report both. This is the 9 fps row.
9. Direct site only, URL sweeps: `?perf=1&dpr=1|1.25|1.5|2`,
   `?dof=0`, `?bloom=0`, `?msaa=0|2|4`,
   `?shadowSize=1024|2048|3072`, `?tiles=8`,
   `?weather=0`, `?interiors=0`,
   `?draw=buildings|roads|props`.
10. Chrome Performance profile (DevTools → Performance,
    record 10 s walking at spawn, then 10 s standing): note
    the top self-time functions. The one run with DevTools
    open.
11. Bike NYC in the same Chrome: canvas backing vs CSS size,
    MSAA/FXAA, post chain, shadow maps, draw calls, triangles
    (Spector.js or DevTools). Measurements only.
12. Optional, later: git bisect (~6 steps over history) with
    the Broadway walk to find when frame time jumped, if it
    did.

File each downloaded route JSON under `docs/perf/` and paste
the standing-still reports back. Phase 2 starts from those
numbers: fixes ranked by milliseconds saved per unit of risk,
each logged in `LOG.md`, anything under 5% / 1.5 ms at p95
reverted.

## Instrumentation notes

- Probe, GPU timers and overlay exist only in a perf/bench/
  toggle session; ordinary play pays boolean checks at hooks
  plus the frame-profile clock reads behind the FPS pill.
  Nothing raises compact-tier (phone/tablet) load until the
  owner flips a Perf switch there.
- GPU timing uses `EXT_disjoint_timer_query_webgl2`,
  sequential queries, polled never waited on; disjoint
  results are discarded and counted. WebGPU present time is
  CPU submit only — its GPU time lives on another device and
  is not claimed.
- noUpdate freezes player/traffic/people/gameplay/physics/
  HUD; streaming and tile fades continue. noRender runs
  everything except the draw. Pedestrians off skips pedestrian
  update (dogs/props/reactions still run). Traffic off skips
  traffic update (player movement still runs). Lens/shadows
  toggles apply live (shadows recompiles materials once —
  Reset samples after). `?weather=0` forces clear.
  `?interiors=0` refuses interior entry. `?tiles=N` caps held
  tiles.
- `package.json` carries the pushed `test`/`check` scripts
  (full suite + typecheck + city audit gate, `--no-db` as
  pushed).

## Update 2026-12-29 (deep pass, owner phone smoke)

Owner smoke of the ground-up pass: 69 mph motorcycle, 7th
Avenue, **6 fps · 157.5 ms · js 150.5 · 721 calls**, proxy
street bare. Verdict: wall fixed, frame not. The deep pass
(LOG.md) hard-caps ALL deferrable streaming JS per frame
(aerial/install/recount/sweep were unbounded around the
budgeted build slice), runs bookkeeping timers and the
governor on real time, lets the phone governor step through
streaming to a 0.65 pixel floor, prefetches the corridor
ahead of the car, makes proxy ground read as a street
(sidewalk/asphalt/dashes/storefront band/haze), merges static
tile batches, and lower-rates far simulation on strained
frames. **Unverified until owner device smoke.**

### Owner smoke that decides the deep pass (one line each)

- Phone, Times Square spawn: stand 10 s, read FPS pill.
- Phone, motorcycle/car Seventh Avenue past 42nd Street at
  speed: pill + does the street ahead read as a street
  (sidewalk, dashes, buildings) with zero wall/slowdown?
- Phone, walk Broadway from Times Square: pill + crowd intact?
- Phone, enter any shop interior and exit: streets still there?
- Mac, Times Square standing 10 s: pill (governor pixel steps
  in Copy report if it shed).
- Mac, drive Seventh Avenue past 42nd Street: pill + zero wall?
- Either, Profiler overlay On during the drive, Copy report:
  `streamingSpentLastMs` should sit near
  `streamingBudgetLastMs`, never near the frame time.

## Update 2026-12-29 (Option 2 architecture replacement)

Deep-pass owner verdict: drive-through-unloaded works, looks
considerably worse than live, still 6 fps near Times Square
driving WebGL phone; Bike NYC same device more detail, no
issues. Owner chose architecture replacement on the live-look
base. Bike NYC could not be measured from the sandbox (WebGL
domain policy; no real GPU) — measurements record, owner
evidence and derived budgets in `BIKE-NYC-MEASUREMENTS.md`;
hypothesis/change/revert rule and the deciding smoke in
`LOG.md` (Option 2 section). Unverified until owner pill.

## Update 2026-12-29 (native measurement, measured pass)

Bike NYC measured natively in the owner's Chrome on the M4:
WebGPU High, Perry 1495×736 world / 2592×1275 shown at 57 fps /
1561 MB, Times Square 2073×1020 / 3456×1700 at 60 / 1611 MB,
6th Ave 1301×640 at 120 / 1612 MB. The mechanism is dynamic
resolution (world 0.50–0.60× shown, scaler protecting fps; Film
alone is 1:1 at 54 fps / 2354 MB) plus a ~1.6 GB resident world
and location-tuned density — not a per-block streamer. The
measured pass implements those techniques in our code
(renderMode.ts, LOG.md); our WebGPU path is still presentation
of the WebGL city, stated plainly in the guide. Owner pill/eyes
gate decides; nothing here claims parity yet.
