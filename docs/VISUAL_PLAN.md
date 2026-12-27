# Visual plan — second polish pass

Status: **Phase D phone-gate fix shipped in the pane, awaiting owner
approval and real-device captures. Phase E has not started.** Phase 0 delivered
the measured harness, confirmed diagnosis, capability-probe design,
per-tier budgets, adjusted phases, and risks (§1–§5, §8). Phase A
is §6/§9. Each phase ends with the gate in §7 and stops.

The mission, unchanged: bring as much of the first polish pass's
quality as the budget allows to phones and tablets, and fix the visual
gaps on every device — sky and atmosphere, surface detail, local
light, character models — without losing the depth (live city data,
interiors, rides, transit, shops, flight, mini-games) that is this
game's advantage, and without ever handing a player a memory-pressure
reload.

## 1. Owner decisions (2026-12-21)

These settle the Phase 0 questions and bind every phase below.

1. **Phones and tablets stay lean. No lite lens.** Spawn's earth ran
   badly on the owner's iPhone 15 Pro Max; that is the evidence. Every
   compact device — 9th-gen iPad baseline, iPhone XR, iPhone 15 Pro
   Max, Moto G Play, any future M-series iPad — keeps the lean path:
   no multi-pass or single-pass composite lens, no extra full-screen
   pass. Compact quality gains must come from things that are free or
   nearly free at render time (sky shader, aerial perspective, baked
   AO, shared detail maps, emissive spill) and from spending the
   existing budget better. The capability probe (§4) may tighten a
   device to lean-reduced; it never promotes a compact device.
2. **Characters: stylized-realistic.** It survives low triangle
   counts and matches the city's painted-procedural look.
3. **Phase order confirmed:** sky/atmosphere, surfaces/grounding/local
   light, lean-tier perceptual wins, characters, vehicles/vegetation/
   water, LOD/memory engineering, loading/interiors, optional WebGPU
   spike.
4. **Test devices:** MacBook M4 Pro (desktop gloss), Windows Ryzen 5
   3500 / GTX 1650 Super (desktop), iPhone 15 Pro Max, iPhone XR,
   Moto G Play (lean-reduced class), iPad 9th gen (**the baseline**:
   if it reloads or stutters, the phase fails, whatever the MacBook
   shows). The owner's mother plays on an iPad; legibility and
   controls outrank prettier pixels.
5. **Reference screenshots already shared:** Spawn's earth in Tokyo,
   Pinky, a street, and a subway. They are the gloss reference only —
   no Spawn HUD, assets, code, or art is copied, and nothing is
   scraped or decompiled from spawn.co.
6. **Conservative defaults** for frame and memory budgets (§5) until
   real-device captures replace proposals with evidence.

## 2. Diagnosis — confirmed, corrected, and still unmeasured

Confirmed by reading the shipped code (2026-12-21):

- **The lens is desktop-only.** `polishEligible()` is
  `!phone && !coarse && !lowPower` (`client/src/polishPass.ts`); a slow
  desktop loses the lens first and does not regain it mid-session.
  Under decision 1 this is now permanent for compact devices, not a
  gap to close with a port.
- **Every iPad is a phone.** `COMPACT_DEVICE` (`client/src/textures.ts`)
  matches iPhone/iPod/iPad UA, iPadOS-as-Macintosh with touch points,
  budget Android (deviceMemory ≤ 4 GB or ≤ 4 cores), and any coarse
  pointer with a short screen side ≤ 820 px. Textures draw at half
  size on compact; phone pixel ratio caps at 1.0 with a ~1.05 Mpx
  backing-store ceiling; shadow maps are 640 px compact / 1536 px
  desktop / 3072 px gloss; tile caps are 4 / 7 / 9 with a density
  budget (`PHONE_TILE_BUDGET` 2350 / 4800 / 6400 tile-cost units).
- **The sky is a painted texture sphere** (`skyTexture("day"|"dusk")`,
  two cached canvases) and **fog is linear `THREE.Fog`** whose far edge
  sits just past `LOAD_RADIUS` (275 m compact, 460 coarse, 540
  desktop). No sun disc, horizon glow, clouds, or aerial perspective.
- **The reflection environment is one static painted horizon**
  (`cityEnvironmentCanvas()` → PMREM, built once), sampled only by
  listed glossy materials (glass, car paint, water). `scene.environment`
  is unset in the shipped game, so brick and concrete get no ambient
  reflection light and nothing matches the current sky.
- **No real surface detail maps.** Zero shipped uses of `normalMap`,
  `roughnessMap`, `aoMap`, or `metalnessMap`; no KTX2/Basis, no
  texture arrays. `bumpMap` reuses the albedo canvas in ~11 places.
- **Characters are instanced capsule parts** (29 `CapsuleGeometry`
  uses; no `SkinnedMesh`, `AnimationMixer`, or glTF loader anywhere).
  `people.ts` keeps name, pronouns, hair, build, and model consistent
  from one presentation and remains the source of truth.
- **Crowd/traffic baselines:** `PED_COUNT` 74 compact / 58 software /
  224 desktop before governor caps.

Corrections to the original brief, found in code:

- **Local light is not zero.** Instanced lamp ground-pools already
  exist (`shared.lampPool`, opacity by light mode) with emissive lamp
  heads. What is missing is spill from lit windows and signs onto
  ground and walls, and pools that respond to wet ground. Phase B
  extends the pool system; it does not invent it.
- **"Comes back lighter after a reload" was only half true.** Place
  restore exists (sessionStorage, 2 h), and context loss lowers
  budgets for the session — but nothing persisted across the reload
  itself. Phase 0 adds the missing signal: context loss and
  heap-pressure budget cuts now stamp `rwnyc-memory-pressure` in
  localStorage, and the probe classifies such a device lean-reduced.
  No budget reads the stamp yet (that would change behavior in a
  no-visual-changes phase); Phase F wires it to actually return
  lighter, with the owner's approval.

Still unmeasured (needs the owner's devices, §3): real frame times,
draw calls, triangles, and texture bytes per bookmark per tier. The
audit browser is a software renderer; its numbers are correctness
evidence only and are never quoted as frame-time claims.

## 3. The benchmark harness (`?bench=1`)

Shipped in Phase 0, inert without the flag:

- `client/src/bench.ts` — pure data and arithmetic: 13 pinned
  bookmarks, frame statistics, texture-byte math, the tier classifier,
  provisional budgets. Guard-tested offline.
- `client/src/BenchPanel.tsx` — the panel. Teleports to a bookmark
  (exact hour and date, so sun/season/foliage match across runs),
  waits for streaming to settle, samples 5 s of real frame intervals,
  reads `renderer.info` plus a byte-level texture/geometry estimate
  from the live scene graph, captures a PNG, and stores the row in
  localStorage on that device. **Download JSON** exports everything.
- `debug.bench` hooks in `client/src/game.ts` — frame ring buffer
  (allocated only in a bench session), snapshot, memory estimate, PNG
  capture, bench-only rain, and the diagnosis experiments (§4.2).
  Every mutating hook refuses outside `?bench=1`.
- Bench teleports **do not award landmarks and do not move the saved
  place**; a bench session steps straight in past the title screen.

Bookmarks: Times Square day / dusk / night; Park Slope brownstones at
golden hour; Central Park Sheep Meadow; Brooklyn Bridge promenade;
Staten Island Ferry deck (manual: board and ride out); West Village
rainy night (bench rain override — the live game has no rain switch);
Times Square subway platform (manual: enter); restaurant interior
(manual: enter); Fifth Avenue crowded sidewalk; Eighth Avenue
traffic; the Battery water edge. Manual bookmarks pause on arrival
and measure only when the owner taps **Measure here**; a Run-all pass
records them as explicitly labeled arrival-only rows.

### What the owner captures, per device

For each of: iPad 9th gen, iPhone 15 Pro Max, iPhone XR, Moto G Play,
MacBook M4 Pro, Windows Ryzen/GTX —

1. Open the game with `?bench=1` (on Render or the pane; `#bench`
   works where a pane strips the query).
2. Type the device label exactly (e.g. `iPad 9th gen`).
3. Tap **Capability probe**; screenshot or copy the readout.
4. Tap **Run all bookmarks**; hold the device still, plugged in,
   brightness fixed, other apps closed. Finish the three manual
   bookmarks by hand afterward (tap the bookmark, do the step, tap
   **Measure here**).
5. Tap **Diagnosis experiments** at Times Square dusk; note whether
   the environment experiment (left on) looks better or washed out,
   and capture a PNG each way with the Env toggle.
6. **Download JSON** and keep the PNGs beside it in
   `docs/visual-benchmark/current/` (or hand them back in chat).
7. Memory-pressure check on the iPad and Moto G: after Run-all,
   teleport across the city ten times (bookmarks in any order), then
   re-measure Times Square night. Texture/geometry counts returning
   to baseline is the disposal proof; a reload at any point is a
   Phase 0 finding to report, not a shrug.

Optional, desktop Safari/Chrome: a Web Inspector / Performance
timeline during Times Square night, exported, if frame numbers look
wrong. The harness numbers come first.

Known harness limits, stated plainly: crowd and traffic are not
seeded, so counts vary between runs (frame time, draw calls,
triangles, and texture bytes are the regression numbers); PNG capture
is the canvas only, without HUD; `timeRender` uses `gl.finish`, which
measures GPU completion honestly but stalls the pipeline, so its
deltas compare variants rather than predicting presented frame time.

## 4. Capability probe and diagnosis experiments

### 4.1 Probe design (implemented as classifier + panel readout)

Signals: compact UA floor (`COMPACT_DEVICE`), coarse pointer, software
GPU string, `navigator.deviceMemory` (absent on iOS — never guessed),
hardware concurrency, max texture size, memory-pressure history
(§2), a fixed CPU workload timing (tile building is CPU work; this
predicts build-step hitches), and a finish-timed scene render.

Classification (`classifyTier` in `bench.ts`, guard-tested):

| Signals | Tier | Meaning |
|---|---|---|
| Software GPU | `software` | lowPower path; correctness only |
| Compact + memory-pressure history, or ≤2 GB, or ≤4 cores + ≤4 GB | `lean-reduced` | Moto G class; smallest budgets |
| Compact otherwise | `lean` | iPad 9th gen, XR, 15 Pro Max, any iPad — **no lite lens, ever, in this pass** |
| Coarse, not compact | `desktop` | Touch-laptop class; no lens |
| Desktop, real GPU, fine pointer | `desktop-gloss` | The lens, as today |

Unknown signals resolve to the safer tier. Probe timings on a compact
device are recorded as evidence for any future reconsideration; they
do not promote. What an M-series iPad or recent iPhone Pro gets that a
9th-gen iPad does not, under decision 1: the same lean look with frame
headroom — higher sustained frame rate before the governor steps in,
not more effects. If a future pass revisits this, it starts from the
probe evidence collected here and needs a fresh owner decision.

### 4.2 Diagnosis experiments (panel: Diagnosis experiments)

Run at Times Square dusk, finish-timed, 30 frames each:

1. **Lens cost:** render with vs without the polish pass (desktop
   only; identical on lean, which has no lens to time). Confirms what
   the lens costs the MacBook and what compact devices are *not*
   being asked to pay.
2. **Sky/fog cost:** render with the sky sphere hidden and with fog
   removed. Expected near-zero; Phase A's analytic sky and height fog
   must stay in that class on lean.
3. **Environment ambient:** `scene.environment` set to the existing
   static PMREM at 0.35 intensity, timed, then left on for the
   owner's eyes with a toggle and PNG capture each way. This is the
   Phase A question in miniature: does image-based ambient light
   ground the street, and at what cost on each tier? Bench-only; the
   shipped game never sets it.

## 5. Budgets per tier (provisional, conservative)

Ceilings to confirm or tighten against the first real captures. The
triangle ceiling echoes the one public reference number (Spawn's
changelog: ~527k triangles on a phone). Texture ceilings start from
today's half-size compact canvases (one dense tile's storefront atlas
is 1536² compact ≈ 12 MB with mipmaps) and get replaced by harness
evidence.

| Tier | Devices | p50 frame | p95 frame | Draw calls | Triangles | Texture MB |
|---|---|---|---|---|---|---|
| lean-reduced | Moto G Play, reloaded devices | ≤33.3 ms | ≤50 ms | ≤350 | ≤450k | ≤140 |
| lean | iPad 9th gen, iPhone XR, 15 Pro Max | ≤16.7 ms | ≤33.3 ms | ≤450 | ≤600k | ≤180 |
| desktop | Ryzen/GTX, coarse desktops | ≤16.7 ms | ≤25 ms | ≤700 | ≤1.5M | ≤400 |
| desktop-gloss | M4 Pro MacBook | ≤16.7 ms | ≤20 ms | ≤900 | ≤2.5M | ≤600 |
| software | Headless/audit | — | — | ≤350 | ≤450k | ≤140 |

Hard rules every phase: no new per-frame allocations; every new GPU
resource disposed on tile unload and teleport and counted in the
byte-level estimate; visual changes never alter collision, hit boxes,
or timing; `TILE_VERSION` and tile data untouched by visual work;
WebGL stays the baseline renderer.

## 6. Phases (adjusted by decisions and findings)

### Phase A — Sky, atmosphere, image-based light (all tiers) — SHIPPED IN PANE
Analytic sky dome (`skyDome.ts`, pure state in `atmosphere.ts`): sun
disc and glow at the real solar position, horizon haze in the fog
colour, scrolling cloud layer from one tileable noise tile (128²
compact / 256² desktop), stars by elevation and weather. Exponential
height fog inside three.js's fog chunks, coloured from the sky near
the horizon, keeping `LOAD_RADIUS` anchors, weather caps and the
never-see-the-edge property; tower tops and altitude stand clearer
than the street. PMREM rebuilt from the current sky on bucket
changes only (elevation band + azimuth sector + weather, 650 ms
settle debounce, same render target, generator disposed per
rebuild): glossy materials on every tier; low-intensity
`scene.environment` on **desktop gloss only** — the §4.2 experiment
never produced lean evidence, and decision 1 says compact stays
lean, so compact never samples env scene-wide. Exposure grade by
sun elevation and weather. No new full-screen pass anywhere. The
painted sky canvases and static PMREM are deleted. Acceptance
pending owner captures: dusk/night/day/rainy bookmarks show a
horizon, haze separating near from far, reflections matching the
sky; lean cost within budget on iPad 9th gen / iPhone / Moto G.

### Phase B — Surfaces, grounding, local light — SHIPPED IN PANE
Shared tileable detail maps (`surfaceDetail.ts` pure fields,
`textures.ts` DataTextures): normal + one packed AO/roughness/
metalness texture per kind (brick, stone, concrete, asphalt, metal,
glass), 256² desktop / 128² compact, nine repeat pairs citywide
(≈1.5 MB compact, ≈6.0 MB desktop, counted in bench). No KTX2 — the
toolchain has no Basis encoder and the packed half-size maps meet
the budget without one. Facade eras, storefronts, brand/atlas
fronts, ground kinds, roof, trim, massing, fire escapes, subway
steel and shared props wear them; draw calls do not rise (same
materials, more slots). Baked vertex AO split at band edges on
street walls (ground line, string course, cornice), building-base
AO strips and inside-corner decals merged per tile under quad caps;
parked cars keep their blob shadows. Ground breakup from the detail
maps plus one wet/snow uniform pair on every ground material: rain
darkens albedo, drops roughness and raises street env reflection;
snow tints broken by AO crevices and blotch. Local light pooled per
tile: storefront/brand/atlas spill strips, wall wash, faint window
pools over quiet bases, glow points — additive decals and points
only, no dynamic lights on any tier, opacity on the window-glow
curve. Glass: streaked roughness, dusk env intensity up, curtain
facades emit harder than punched masonry. Acceptance pending owner
captures: close-up materials read differently; buildings sit on the
ground; Times Square night has light on the street; rainy-night
bookmark shows wet reflection without a reload.

### Phase C — Lean-tier perceptual wins (rewritten by decision 1) — SHIPPED IN PANE
No lite lens, no composite pass on compact. Depth comes from Phase A
haze, grounding from Phase B baked AO. Shipped: a vignette + warm/cool
grade as one CSS gradient layer over the canvas and under the HUD
(`leanGrade.ts` pure curves, no blend mode, background rewritten only
on atmosphere changes), hidden while the desktop lens grades and
returning when the governor drops the lens; earned dynamic resolution
— compact still starts at pixel ratio 1.0 under the ~1.05 Mpx
backing-store ceiling, sustained refresh-rate frames over a settled
city earn 0.15 steps to a 1.35 cap (area-priced: a full-screen iPad
pane binds near 1.04 and simply never earns), lean-reduced devices
never earn, and sustained slowness gives earned pixels back first,
then the grade layer, before the old density/pixel/shadow ladder.
Anti-aliasing stays the canvas MSAA (recorded in the bench snapshot);
no FXAA/SMAA pass, by decision 1 — the AA budget is spent on earned
real pixels, measured via the bench Grade/Res A/B toggles. Desktop
lens and "loses the lens first" unchanged. Acceptance pending owner
captures: lean bookmarks visibly closer to desktop; no reload; no
sustained frame-time regression on the baseline iPad.

### Phase D — Characters (stylized-realistic) — SHIPPED IN PANE
`people.ts` is the source of truth: one profile per person decides
presentation, age band (role-aware), hair, face (beard variants belong
to men, age lines to older people), build, height, bag and palette
rolls; the seasonal outfit (long coat, scarf, bare arms, shorts) and
coat/accent colours re-derive from the same rolls each season, so
identity survives month and LOD. Three LODs of that profile: far is
instanced parts; mid is instanced baked vertex animation
(idle/walk/run from the skeleton into one half-float texture, normal
octahedral-packed into w, ~0.74 MB on lean) in six hair batches with
per-instance palette colours and a face atlas by style; near (~22 m lean),
the player and every `simplePerson` (interiors, transit, vendors,
ballplayers, fallen, ghost) are a pooled skinned character —
body+hair+face in three draw calls, 3.7–4.7k visible triangles,
fingers/thumb, shoe sole/toe/laces, hair variants, pack/totes/scarf/
long coat — posed by the existing clocks (walk/run, social pause,
phone film/call, hostile/flee, melee, wipe, umbrella grip, reactions,
player climb/swim/sit/drive/social). One palette-shader material over
a procedural cloth/denim/hair/skin atlas; variety costs no draw
calls. Caps (`characterLod.ts`): lean near 4 / mid 20, lean-reduced
2/14, software 2/10, coarse 6/28, desktop 8/36, desktop gloss 12/48;
governor quality spent shrinks near/mid before density; crowd size
unchanged on every tier. Pools and the VAT bake dispose on teardown;
bench reports counts/caps/VAT MB and A/Bs far-only vs shipped
(People toggle). All geometry and textures procedural; no external
character assets, no real likeness. Acceptance pending owner
captures: crowd/player close-ups clearly better; crowd cost in
budget; no reload or smoothness change on the baseline devices.

### Phase E — Vehicles, vegetation, water, street detail
Distinct vehicle archetypes with env-map glass/paint and emissive
lights + sprite glow, keeping instancing, pools, collision, and
`vehiclePeople`. Lightweight water shader with a cheaper compact
variant. Leaf-card canopies extended to compact where memory allows,
vertex-shader wind, distance impostors, seasonal color. Instanced
street furniture and rooftop detail. Acceptance: traffic and Battery
bookmarks read as New York; draw calls in budget.

### Phase F — LOD and memory engineering
Far-building merged LOD per tile, mip bias, prop culling. Byte-level
memory tracker promoted from harness estimate to hard per-tier
ceilings with automatic lighter fallback — including wiring the
memory-pressure stamp (§2) so a squeezed device returns lighter.
Heavy tile building/AO baking to workers where safe. Acceptance: all
bookmarks hold or improve vs Phase 0 numbers.

### Phase G — Loading and interiors
Low-res-first tile fade-in; interiors get the Phase A/B lighting, AO,
and glass treatment. Title screen and City Guide already shipped —
verify, do not rebuild.

### Phase H — Optional WebGPU spike
Behind `?gpu=webgpu`, evaluated on a real device against the same
bookmarks. A recommendation, not a migration.

## 7. Gate at the end of every phase

1. `bun run typecheck` and `bun tests/guards.check.ts` pass (there is
   no `bun run test` script in this repo; the guards file is the test
   suite — 423 checks at Phase 0).
2. Re-run the harness; before/after numbers and screenshots in
   `docs/visual-benchmark/`: draw calls, triangles, texture MB,
   p50/p95 frame time, worst build step, load time to first street,
   per tier.
3. Regression checklist (`docs/REGRESSION_CHECKLIST.md`) plus by-hand:
   tile-seam drive, teleport, taxi ride, subway ride, interior
   enter/leave, weather change, night, death/respawn, save/reload.
   Phone/iPad checks the owner must run on real devices are listed in
   the phase report, including the memory-pressure reload test.
4. Disposal: ten cross-city teleports; texture/geometry counts return
   to baseline.
5. Report what changed, what was not done and why, any measured
   regression with a fix or revert offer. One focused commit per
   phase. **Stop and wait for approval.**

## 8. Risks

- **Memory reload on the baseline iPad** is the failure that matters.
  Every phase's lean additions are render-free or budget-neutral by
  design, and the harness texture ceiling is checked before approval.
- **Phase A fog/sky breaking the never-see-the-edge property** or the
  weather overrides; mitigated by keeping `LOAD_RADIUS` semantics and
  judging the bridge/Battery bookmarks, where the edge is water.
- **Baked AO build cost** landing in tile-build steps; measured via
  worstBuildStepMs, time-sliced like existing build work.
- **Detail maps raising draw calls** through material variety;
  atlases and shared maps are the constraint, checked in the harness.
- **Character work ballooning** (skinning, animation set, variety).
  LODs land in order far→mid→near, each independently shippable.
- **Benchmark noise** from unseeded crowds/traffic and thermal
  throttling; mitigated by settle time, plugged-in captures, and
  judging distributions (p50/p95), not single frames.
- **Scope creep toward the mega-build.** One phase, one commit, one
  gate, stop. The 2026-12-21 lesson stands.

## 9. Phase verification, honestly

### Phase A
Verified in pane: typecheck clean; guards 435/435 (12 new atmosphere
checks: weather classification, finite states, fog anchors/caps,
exposure curve, bucket coarseness, height-fog monotonicity/edge/
altitude, install order, painted-sky removal, desktop-only
scene.environment, debounced in-place PMREM + disposal). Bench
snapshot reports atmosphere bucket, env rebuild count/build ms and
atmosphere texture MB; memory estimate prices the cloud tile and
half-float PMREM honestly. Not verified until owner captures:
real-device frame/memory numbers, sky-shader cost on Moto G and
iPad 9th gen, memory-pressure reload test, and the by-hand
regression list. Captures belong in `docs/visual-benchmark/phase-a/`.

**Stop. Awaiting owner approval and device captures before Phase B.**
Owner approved (2026-12-21, iPhone gate playtest, no regressions).

### Phase B
Verified in pane: typecheck clean; guards 476/476 (41 new surface
checks: kind/size/byte ceilings, per-kind field finiteness, wrap
periodicity, packed-channel sanity, unit normals, concave-corner
detection either winding, spill ordering/caps, wet/snow targets and
easing, source wiring for detail slots, no dynamic lights, AO bands,
uniform pair, glass dusk weights, bench budget fields). Detail
generation measured offline: ≈122 ms compact / ≈261 ms desktop for
all six kinds both maps, spread across startup and first facades
behind the title screen. Bench snapshot reports detail pairs/MB,
ground wet/snow and spill opacity; memory estimate counts detail
textures through the material walk. Not verified until owner
captures: real-device frame/memory numbers, normal-map relief
direction at close range, spill/AO decal look at night, wet-street
reflection cost on Moto G and iPad 9th gen, ten-teleport disposal
counts returning to baseline, memory-pressure reload test, and the
by-hand regression list. Captures belong in
`docs/visual-benchmark/phase-b/`.

**Stop. Awaiting owner approval and device captures before Phase C.**
Owner approved (2026-12-21, iPhone playtest: improvements visible,
smoothness unchanged from the first pass).
If regressions run too far, revert the pane to the stable
Render/GitHub v0.7 follow-up build (owner safety note, 2026-12-21).

### Phase C
Verified in pane: typecheck clean; guards 489/489 (13 new lean-grade
checks: grade ordering/bounds/NaN safety, one-layer background with a
clear centre, lens/grade handoff, earned ceilings by device shape —
phone pane caps at 1.35 inside the backing-store budget, iPad pane
area-binds below the minimum gain — step arithmetic, lean-reduced
never earns, governor order lens → earned pixels → grade → old
ladder, earning gates, recorded MSAA with no FXAA pass, bench
experiments refusing outside bench, overlay disposal). Bench snapshot
reports `perceptual` (AA granted, grade state/weights, start/ceiling
ratio, earned steps/revoked, backing pixels); bookmark rows carry it
in their notes; the panel gains Grade and Res A/B toggles (earning
waits in a bench session so rows stay comparable at the start ratio).
Not verified until owner captures: grade-layer compositor cost on
iPad 9th gen / Moto G (Grade off vs shipped, same bookmark), earned
ceiling frame cost (Res ceiling vs start), whether the iPhone earns
and holds 1.35 in ordinary play without smoothness change, ten-
teleport disposal counts, memory-pressure reload test, and the
by-hand regression list. Captures belong in
`docs/visual-benchmark/phase-c/`.

**Stop. Awaiting owner approval and device captures before Phase D.**
Owner approved (2026-12-22, iPhone playtest: no issues).

### Phase D
Verified in pane: typecheck clean; guards 511/511 (22 new character
checks: profile presentation/age/seasonal/palette consistency, tier
budgets and squeezed shrink, LOD hysteresis/social/caps/determinism,
clip finiteness/periodicity/counter-swing, blend weights, VAT layout/
frame wrap, part visibility, near 3–5k and mid ≤2k visible triangles
across every hair/bag/coat variant, finite attributes and skin
weights, variant-bone collapse, packed-normal code range, VAT bake
dimensions/finiteness, palette/VAT/face-atlas shader wiring, source
wiring for pools/disposal/bench, no lite lens added). Offline costs:
VAT bake ≈116 ms at lean 12 frames/clip (≈226 ms desktop-gloss 20),
texture 0.69 MB lean; near worst 4,754 visible triangles, mid worst
1,954. Bench snapshot reports `characters` (budgets, counts, pool
sizes, VAT frames/verts/MB, worst triangles, far-only experiment);
bookmark rows carry counts/caps; memory estimate prices the VAT bake
and face atlas. Not verified until owner captures: real-device
frame/memory numbers, close-up look (faces/hands/hair at conversational
distance), LOD transition visibility, ten-teleport disposal counts,
memory-pressure reload test, and the by-hand regression list.
Captures belong in `docs/visual-benchmark/phase-d/`.

Phone-gate fix (owner iPhone 15 Pro Max: people looked the same,
running arms disconnected; not an older-build fallback — the split
arms were the new skinned player). Diagnosis: (1) limb skin blends
inverted at shoulder/elbow/wrist/knee/ankle — the lower sleeve
followed the torso while the forearm swung away; (2) near/mid reused
the far silhouette at lower segment counts, so they read identical;
(3) the far crowd — most of a phone frame — was unchanged; (4) the
15 m/46 m rings left the lean near/mid slots idle on a typical street
and slots could land behind the camera; a memory-pressure stamp also
holds a device at lean-reduced (2/14) indefinitely, which the fix
makes visible anyway by upgrading the far crowd. Fix within the same
caps: corrected blends, joint balls and overlapping sleeve ends
(guard-sampled joint weights); reshaped silhouette at every LOD
(broad shoulders, real waist, cheek/brow/chin, hair volume, bigger
hands, pale-soled trainers, yoke/cuff/pocket contrast, bolder faces
and cloth painting, varied winter coat palette); far crowd rebuilt
to match, paid for with profile facets; rings widened to lean
22 m/64 m, lean-reduced 18 m/54 m, in-view people win slots. Near
worst 4,686 visible triangles, mid 1,970 (ceilings 5,000/2,000);
guards 515/515; typecheck clean. Not verified until owner captures:
the phone look itself, frame/memory, reload test.

**Stop. Awaiting owner approval and device captures before Phase E.**
Phase E (vehicles/vegetation/water) has not started.

### Phase 0 (historical)

Verified: typecheck clean; guards 423/423 (21 new bench checks);
build succeeds; harness code paths reviewed against the shipped
teleport/setMode/streaming systems; bench mutations refuse outside
`?bench=1` by construction. Not verified: real-device frame/memory
numbers and screenshots (owner captures, §3), audit-browser visual
capture (software renderer, timed out as it has before — no visual
change ships in this phase, so the risk is the panel itself, which
only mounts under the flag). Diagnosis experiments are implemented
and ready to run; their numbers do not exist until run on hardware.

Phase 0 stopped here; the owner approved proceeding to Phase A
(2026-12-21, iPhone 15 Pro Max played Phase 0 unchanged).
