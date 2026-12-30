> **Superseded 2026-12-29:** this attempt was reverted-unproven
> under the 5% / 1.5 ms at p95 rule (docs/perf/LOG.md). The pane
> is back on the pushed GitHub head plus instrumentation. This
> file stays as history; the code described here is not in the tree.

# Performance slice 3 — 2026-12-29 (steady-state frame + 65 mph streaming)

Pane-only. No zip, no push. Owner device verdict is the gate.

## Owner evidence

Slice 2 verdict: radio faster (too fast), FPS chop/drop even
running on foot, M4 Pro pane, Auto. Follow-up video: dusk spawn,
run Broadway/Seventh Avenue, "Streaming… 2–3 to go" constantly,
drive 65 mph, hit end of loaded map at 42nd Street again,
65 → 1 mph. Slices 1–2 treated streaming horizon and
presentation; the remaining costs are steady-state frame work
and build-slot/budget arbitration, not horizon distance.

## Per-frame cost profile (static counts, desktop tier)

Measured live from this slice on: `frameProfile.ts` records
section EMAs (streaming / traffic / people / gameplay /
camera+HUD / render submit), renderer draw calls + triangles,
shadow re-renders/sec, and long-frame counts (>25 ms, >50 ms).
City Guide → Performance details shows the ranked line; a
visible FPS counter (toggleable, remembered, on by default)
sits under the minimap. The counts below are what the code
did per frame before this slice:

- **People (224 desktop):** separation compared every walker
  with every other — 224² ≈ 50k pairs/frame. Each walker also
  scanned ~60 vehicles twice (threat + hard separation),
  queried street-box colliders via `tilesNear` (string-key
  cache lookup) + grid allocation, scanned neighborhood
  solids, and ran building point-in-polygon checks — at any
  distance. Pose composed ~35 instanced-part matrices per
  person ≈ 7,800 matrix composes/frame, plus a fresh
  hair-mesh array and leg/arm closures per person.
- **Traffic (54 desktop):** per car, obstacle scans over all
  traffic/dynamic cars, riders, police, parked rows, solids,
  all 224 pedestrians, and signals; `trafficClear` ran twice
  per car and iterated the whole tile's parked list
  (hundreds) each time. `carCircles` allocates an array of
  objects per call, dozens of times per car.
- **Shadows:** desktop shadow box recentered every 8 m —
  running re-rendered the shadow map ~1×/s, driving 3+/s: a
  periodic second scene render inside the frame.
- **HUD/React/minimap:** `sendHud` at 8.3 Hz desktop rebuilt
  the HUD object (nearest-place scan, road scan, progress
  clone) and re-rendered the React HUD; the minimap canvas
  repainted geography + subway + tile images on every tick,
  even standing still.
- **WebGPU composite (Auto):** WebGL render + full-frame
  `copyExternalImageToTexture` + WGSL grade with 48 bloom
  taps/pixel at ~1.7 Mpx ≈ 80M texture samples/frame.
- **GC:** per-frame allocations in the hot paths above, plus
  aerial-tile visibility splitting `"tx,tz"` strings and
  mapping numbers for every massing tile every frame.
- **Identity lookups:** already cached per place
  (`reportCache`); not a frame cost. Verified, left alone.

## December 16 baseline comparison

The mid-December live build had one instanced-parts crowd, no
WebGPU composite, no desktop detail layer, no identity/report
system, fewer live systems per frame, and a smaller desired
tile set. Since then the frame gained: composite presentation
(copy + grade), detail-layer colliders in the people pass,
SAY HI/friendly state, municipal uniforms, more traffic
obstacle classes, and corridor streaming arbitration. None of
that is removed here; the cuts are algorithmic (grid instead
of pairs, distance gates, half-rate far pose, eviction
arbitration), so the December look and everything since stays.

## What changed

People:
- 1 m spatial grid for separation (neighbours only, reused
  cell arrays): 50k pairs → near pairs only.
- Far-and-calm gate (>130 m, no panic/escape/hostile/flee):
  skips vehicle scans, street-box/building queries, solids.
- Far pose (>65 m) at half rate, staggered by index parity;
  movement and phase still advance every frame.
- Hair-mesh list hoisted out of the per-person loop.

Traffic:
- `trafficClear` parked rows through the 20 m grid instead
  of the whole tile's parked list, twice per car per frame.

Shadows:
- Desktop recenter 8 m → 24 m (136 m box, 44 m of shadowed
  street still ahead; same map size and texels).

HUD/minimap:
- Desktop HUD cadence 0.12 s → 0.2 s; minimap redraw gated
  on 2 m / heading change / tile, target or fare change.

Composite:
- Bloom 16 directions → 8 (cardinal+diagonal, same three
  radii, weight-normalized): 48 → 24 taps/pixel.

Streaming at 65 mph (root causes, not horizon):
- Budget/cap eviction protected any tile within 70 m rect
  distance, so the tile behind could not yield budget to the
  ahead tile until the car was 70 m past its edge — the
  ahead build started seconds late in dense Manhattan.
  Ground whose centre is 200 m+ behind along-track at
  corridor speed now yields (underfoot/shell still protected).
- One build slot: a lateral scenery tile that started before
  the car got fast held the slot for its whole sliced build.
  A queued tile outranking the building one by corridor
  score now preempts it; the scenery build requeues.
- Corridor prefetch had no queue score and sorted behind
  every lateral scenery fetch by raw distance; it now
  carries a priority score ahead of scenery.
- Well-behind tiles (>420 m centre) leave the desired set at
  corridor speed instead of holding cap/budget.
- Stale-tile revalidation (a second fetch/parse/build of the
  same streets) defers while anything is streaming, bounded.

Radio:
- Tempo restored to the old effective step: beats were
  quantized by the 0.25 s ambient timer to ~0.5 s/step; the
  audio-clock scheduler now plays that 0.5 s step steadily
  instead of the raw 0.42/0.31 s (the "faster now" report).
  Lookahead scheduling stability kept.

Diagnostics:
- Visible FPS counter under the minimap (measured EMA,
  toggle in City Guide → Controls, remembered).
- Performance details: ranked frame-cost line, script ms,
  draw calls, triangles, shadow redraws/sec, long frames.

No graphics advancement removed, no identity/interior change.
`package.json` test/check scripts restored for real (check
gates on the city audit).

## Verification

- Full suite green: 2,896 checks (guards 870, accuracy
  phases 1–5, Tier 1 batches 3–6, venue formats/sport,
  friendly). Typecheck clean (client + server).
- City audit high-severity 0 → 0 (stored tiles + Overture).
- No screenshot/fps proof claimed: before = owner videos
  (chop running; end-of-map at 42nd at 65 mph). After = the
  owner's M4 Pro run below, read off the FPS counter and
  Performance details line.

## Named smoke

- Spawn West 46th Street, Auto, dusk: run Seventh Avenue /
  Broadway south — FPS counter steady, no visible chop;
  note the fps and the Frame cost line in Performance
  details.
- Steal a car, Seventh Avenue south full speed past 42nd
  Street at ~65 mph: textured streets ahead, no end-of-map,
  no 65 → 1 collapse, "Streaming… to go" drains instead of
  sitting at 2–3.
- Radio on the same drive: old tempo, steady through
  streaming.
- FPS counter toggle off/on in City Guide → Controls;
  choice survives reload.
- Barclays Center, Arthur Ashe Stadium, Madison Square
  Garden, Metropolitan Museum of Art: enter, exit —
  unchanged.
- SAY HI: card plus keyboard 1, stakes intact.
- Phone HUD clean, no reload; FPS counter readable, not
  covering controls.
