// The second polish pass plan, in shipped source so it travels with
// the game and can be read from the bench panel on the device being
// measured. The full text is docs/VISUAL_PLAN.md in the repo; this is
// the same plan condensed, and the two must not disagree. Budgets and
// the tier classifier themselves live in bench.ts.

export const VISUAL_PLAN_SUMMARY = `SECOND POLISH PASS — DESKTOP GLOSS PHASES 1-7 DONE, FINAL ZIP.
Owner judged Phase G interiors nice on the phone, Phase H's probe
landed, v0.8 shipped live, and the owner approved the borrow-audit
slice (2026-12-22): WebGPU on PC/Mac only, WebGL fallback on
mobile, no borrowed assets/code/art. Seven desktop gloss phases
followed on owner A/B gates (detail layer, facade relief, solid
street boxes, brighter rich grade, sidewalk dots, crosswalk
flicker fix, local tone, halation); Phase 7 is the last —
diminishing returns inside the same budgets.
Full plan: docs/VISUAL_PLAN.md.

OWNER DECISIONS (2026-12-21)
1. Phones and tablets stay lean. No lite lens. Spawn's earth ran badly
   on the owner's iPhone 15 Pro Max; that is the evidence. Every
   compact device (iPad 9th gen baseline, iPhone XR, iPhone 15 Pro
   Max, Moto G Play, any M-series iPad) keeps the lean path: no extra
   full-screen pass. Gains must be free or nearly free at render time.
   The capability probe may tighten to lean-reduced; it never promotes
   a compact device.
2. Characters: stylized-realistic.
3. Phase order confirmed: A sky/atmosphere, B surfaces/grounding/
   local light, C lean perceptual wins, D characters, E vehicles/
   vegetation/water, F LOD/memory, G loading/interiors, H WebGPU spike.
4. Test devices: MacBook M4 Pro, Windows Ryzen 5 3500 / GTX 1650
   Super, iPhone 15 Pro Max, iPhone XR, Moto G Play, iPad 9th gen
   (the baseline — if it reloads or stutters, the phase fails).
5. Spawn screenshots (Tokyo, Pinky, street, subway) are a gloss
   reference only; nothing is copied or scraped from spawn.co.
6. Conservative frame/memory defaults until device captures land.

PHASE A (atmosphere.ts + skyDome.ts) — owner gate passed on iPhone.
Analytic sky dome on every tier: sun disc/glow at the real solar
position, horizon haze in the fog colour, scrolling cloud layer
from one 128² compact / 256² desktop noise tile, stars by elevation
and weather. Exponential height fog in three.js's fog chunks:
clear near street, tower tops and altitude clearer, far anchor
just past LOAD_RADIUS, weather caps kept. PMREM rebuilt from the
current sky on bucket changes only (elevation band + azimuth
sector + weather, 650ms settle debounce, same render target):
glossy materials on every tier, scene.environment low intensity
on desktop gloss only — compact never samples env scene-wide, no
full-screen pass anywhere. Exposure grade by sun elevation and
weather. Painted sky canvases and the static PMREM are deleted.

PHASE B (surfaceDetail.ts + textures.ts + game.ts decals)
Shared tileable normal + packed AO/roughness/metalness maps for
brick, stone, concrete, asphalt, metal, glass: 256² desktop /
128² compact, nine repeat pairs citywide (~1.5MB compact, ~6.0MB
desktop, bench-counted), through facade eras, storefronts,
brand/atlas fronts, ground, roof, trim, massing, fire escapes,
subway steel, props. No draw-call rise. Baked vertex AO split at
band edges on street walls (ground line, string course, cornice),
building-base strips and inside-corner decals merged per tile
under quad caps. One wet/snow uniform pair on every ground
material: rain darkens, drops roughness, raises street env
reflection; snow tints through AO crevices and blotch. Local
light pooled per tile: storefront/brand/atlas spill, wall wash,
window pools, glow points — additive only, no dynamic lights on
any tier, opacity on the window-glow curve. Glass streaked
roughness, dusk env up, curtain emissive over masonry. Still open:
instanced capsule people (Phase D); memory-pressure stamp
classified, Phase F wires it to budgets.

BUDGETS (provisional ceilings, bench.ts TIER_BUDGETS)
lean-reduced (Moto G): p95 ≤50ms, ≤350 calls, ≤450k tris, ≤140MB tex.
lean (iPad 9th/XR/15 Pro Max): p50 ≤16.7, p95 ≤33.3, ≤450 calls,
≤600k tris, ≤180MB. desktop (Ryzen/GTX): p95 ≤25, ≤700, ≤1.5M,
≤400MB. desktop-gloss (M4 Pro): p95 ≤20, ≤900, ≤2.5M, ≤600MB.
Hard rules: no per-frame allocations; new GPU resources disposed on
unload/teleport and counted; visuals never change collision/timing;
WebGL stays baseline.

CAPTURE PROTOCOL (per device)
Open ?bench=1, label the device, run Capability probe, Run all
bookmarks plugged in and still, finish ferry/subway/restaurant by
hand with Measure here, run Diagnosis experiments at Times Square
dusk (env experiment left on for your eyes; PNG each way), Download
JSON, keep PNGs in docs/visual-benchmark/current/. On iPad/Moto G:
ten cross-city teleports, re-measure Times Square night; counts back
to baseline proves disposal, a reload is a finding to report.

PHASE C (leanGrade.ts + game.ts overlay/governor)
No lite lens, no full-screen pass. Vignette + warm/cool grade as one
CSS gradient layer over the canvas, under the HUD, no blend mode;
hidden while the desktop lens grades, back when the governor drops
it, killed for the session if frames run slow. Earned dynamic
resolution: compact starts at pixel ratio 1.0 under the ~1.05Mpx
backing ceiling; 8s of refresh-rate frames over a settled city earn
0.15 steps to a 1.35 cap (iPad pane area-binds ~1.04, never earns;
lean-reduced never earns); slowness gives earned pixels back first,
then grade, before density/pixels/shadows. AA stays canvas MSAA,
recorded in bench; no FXAA pass. Bench Grade/Res toggles measure
both A/Bs; earning waits in bench so rows stay comparable.

PHASE D (people.ts + characterLod.ts + characterModel.ts)
One profile per person decides presentation, age band, hair, face,
build, bag and palette rolls; seasonal outfit re-derives from the
same rolls. Far: instanced parts. Mid: instanced baked
vertex-animation (idle/walk/run, one half-float texture, normal
packed into w; ~0.74MB lean) in six hair batches, palette per
instance, face atlas by style. Near + player + every simplePerson:
pooled skinned character, body+hair+face = 3 draws, 3.7-4.7k visible
tris, hands/shoes/hair/accessories, existing pose clocks (social,
phone, hostile, umbrella, melee, reactions) drive the bones.
Caps: lean near 4 / mid 20, lean-reduced 2/14, software 2/10,
desktop gloss 12/48; governor quality spent shrinks near/mid first;
crowd size unchanged. Bench People toggle A/Bs far-only vs shipped.
All geometry/textures procedural; no external character assets.
PHONE-GATE FIX (owner iPhone: people looked the same, running arms
disconnected — not an older-build fallback; the split arms were the
new skinned player). Diagnosis: limb skin blends were inverted at
shoulder/elbow/wrist/knee/ankle (lower sleeve followed the torso,
forearm swung away); near/mid reused the far silhouette at lower
segment counts; the far crowd was unchanged; 15m/46m rings left the
lean slots idle on a typical street and slots could land behind the
camera. Fix, same caps: corrected blends + joint balls + overlapping
sleeve ends (guard-sampled weights), reshaped silhouette at every
LOD (broad shoulders, waist, cheek/brow/chin, hair volume, big
hands, pale-soled trainers, yoke/cuff/pocket contrast, bolder faces
and cloth, varied winter coats), far crowd rebuilt to match with
fewer facets, rings widened to lean 22m/64m (lean-reduced 18m/54m)
and in-view people win the slots. Near worst 4,686 tris, mid 1,970,
inside the 5,000/2,000 ceilings.

PHASE E (phaseE.ts + game.ts + foliage.ts)
Vehicles: six archetype silhouettes (sedan/hatchback/wagon in the
sedan envelope, crossover/SUV/pickup in the SUV envelope; taxis
sedan/crossover only), deterministic from the colour seed and carried
through extraction/takeover/ride. Geometry/materials built once per
archetype and shared — no per-tile re-extrusion, no shared-map
disposal on unload. Parked groups merge static wheels/arches into
trim and skip damage/glow (5-6 meshes/group, six groups = old two);
moving groups add wheel pairs, one 5-instance damage mesh (hidden
while nobody is hurt) and one halo mesh (hidden in daylight).
Clearcoat paint + glass on every tier, compact thinner/dimmer.
Lenses brighten on the streetlight dusk curve; parked lenses stay
unlit; moving halos additive, no dynamic lights.
Water: procedural chop normal + fresnel sky tint + dusk sparkle in
the standard material both water surfaces already use; phone variant
two octaves, desktop four. No reflection target, no depth foam —
the shoreline stays the mapped shoreline.
Vegetation: compact leaf cards 4->6 broadleaf, 3->4 pine/shrub,
core shrunk (0.84 broadleaf, pine 0.64 of shell) and darkened so
cards draw the crown edge on phones; vertex-shader wind on cards,
pine tiers and tufts, height-weighted and instance-phased, amplitude
from the live weather description and season; desktop depth
materials sway with the cards. Seasonal repaint unchanged.
Street detail: lamp collar/panel/brace, hydrant caps/chains, shelter
mullions/slats/ad frame, sign back plate/bolts, bench slats/armrests,
rooftop bulkhead door/louver, HVAC grille/duct, seeded capped vents
and skylights with colliders — all merged/instanced, no new draws,
no invented placements.
Owner addenda in the same gate: shadow circles with invisible people
(contact blob fades with distance; effective-LOD fallback draws far
parts when a near/mid slot is missing; incumbents keep slots through
camera swings; recycle lands unseen or >115m), dog/leash follows the
owner's rendered state within 115m, scooter/motorcycle/bicycle hands
solved onto the grips (seat, lean, shoulder/elbow, pronated wrist)
for player and traffic riders, back-of-head hair underlay on style 0,
poo-shoe prints anchored to train/bus/tram/ferry deck frames so they
ride every floor, and throws along character facing instead of
camera aim (no more backwards poop).
Bench: phaseE snapshot (archetype mix, group meshes, paint/glass,
lamp glow, water octaves, wind amp, compact card counts) and a
Phase E amplitude A/B that refuses outside bench mode.

PHASE F (phaseF.ts + game.ts streamer/visibility)
Byte-level ceilings: held tiles + aerial massing measured in
distinct texture+geometry bytes on install/unload/photo swap
(shared counted once, never per frame). A far tile whose projected
bytes (held city's measured bytes-per-cost) cross the tier ceiling
waits as massing; near ground (70 m) and replacements always build,
eviction spends yielding ground first — the density budget's own
rules, now in bytes beside the building-equivalent proxy. Ceilings
are guardrails above the shipped city: lean 240MB, lean-reduced
190MB, desktop 750/900MB, coarse 650MB, software 240MB. Heap
pressure and context loss cut the ceiling 15% toward the
lean-reduced floor; the streamer evicts before re-upload.
Memory-pressure fallback: the stamp finally reads into budgets.
Fresh stamp (14-day TTL) or a previous session that died without a
clean exit (sessionStorage heartbeat, no pagehide clean-exit after it,
10-minute window — the iOS jetsam reload; a refresh writes the
clean exit and never counts)
starts lean-reduced: radius 275->240m, density 2350->1750, ceiling
240->190MB, parsed cache 4->3, sign pills 32->24, ground massing
4->3. Tile cap stays four (a corner's ground), crowd/hands/heads
untouched, earned resolution still never on lean-reduced. Lean and
desktop numbers are byte-identical to the passed gates.
Far LOD: a built tile/massing whose nearest point is past fog far
+60m stops drawing (weather fog on every tier, desktop's held-past-
fog ring); skyline tiles (tallest >90m) keep drawing because height
fog clears at their tops. Visibility only, collision never reads it.
Workers deliberately not shipped: tile-parse in a worker copies the
payload in and the parsed city out, raising peak memory on exactly
the no-reload devices, from a Blob URL in a single-file bundle. One
phone fetch at a time already bounds the parse. Bench held-bytes
rows are the evidence any future worker proposal must beat.
Bench: phaseF snapshot (tier, held tex/geo/aerial MB, ceiling, per-
tile MB, stamp/died flags) and a ceiling-off A/B refusing outside
bench. Gate: Times Square crowd stays, handles/heads unchanged,
smoothness/no reload, ten teleports held MB back to baseline.
Owner phone gate passed 2026-12-22: nothing regressed.

PHASE G (phaseG.ts + game.ts streamer/interiors)
Tile fade-in: a streamed tile dithers in instead of arriving
whole. Opaque materials cloned with alphaHash (stochastic
discard, depth-correct, no transparency sorting, no extra
pass), opacity smoothstep 0.3->1 over 0.55s lean / 0.8s
desktop, shared originals restored and clones disposed.
Clones share every texture so Phase F held bytes do not move;
onBeforeCompile/customProgramCacheKey re-attached by hand so
ground-weather/wind/water shaders survive the clone; alphaTest
scales with opacity so leaf cards keep their texels. Near
ground (70m), spawn and replacements install solid; at most
2 concurrent fades lean, clone cap 96, transparent decals/
glass/points/sprites never cloned. AlphaHash program variants
for the shared set precompile one per idle slice after
creation (clones kept alive, shared textures) so the first
streamed tile does not pay a compile hitch; facade/shop/brand
variants still compile at their first fade. Shadows are full
from the install frame (depth material has no fade opacity).
Interior lighting: the same ambient+hemisphere pair,
redistributed by room kind around the shipped total — warm
hospitality (fine/bar/theatre dimmer, pools carry), bright
fluorescent (hospital/office/retail), civic, home; stations,
trains and unknown kinds keep the shipped numbers exactly.
Closed/broken-into rooms dim toward lights-off, never black.
Ceiling panels read as lit fixtures (one merged unlit mesh
per room, vertex colour = temperature/brightness), their
light pools on the floor (one merged additive mesh, Phase B
spill trick indoors), cove wash and skirting shadow in the
shell. Station platform/mezzanine fixtures and pools likewise
two merged meshes. No dynamic lights any tier; outdoor sun/
hemisphere rig untouched. Light eases across thresholds
(~0.3s in, faster out) instead of snapping.
Bench: phaseG snapshot (fades run/active, clone peak,
programs precompiled, interior plan in force) and an off A/B
refusing outside bench. Gate: walk/drive a tile boundary
(no whole-tile pop, no stipple on near ground), Times Square
crowd stays, handles/heads unchanged, restaurant vs hospital
vs station vs home light, break-in dim, smoothness/no reload.

PHASE H (phaseH.ts + webgpuSpike.ts + BenchPanel) — probe landed.
Behind ?webgpu=1 (or #webgpu, or the bench panel button) a
raw-WebGPU probe — dynamic-imported, so ordinary sessions never
load it — requests an adapter/device in isolation, verifies a
1024-float compute job by readback, renders one triangle
offscreen with depth, destroys everything, and reports
limits/features beside a verdict. Raw, not three/webgpu: that
build is ~1.8MB unminified beside the ~0.59MB WebGL build in a
single-file bundle, and evaluating must not tax every first load.
Migration cost, from the shipped source: four GLSL blocker areas
(height fog chunks, sky ShaderMaterial + PMREM, ground-weather/
water/wind onBeforeCompile, character palette/VAT onBeforeCompile)
need TSL rewrites and re-judging — crowd/hands/heads included —
plus lens, alphaHash fade, bundle/dual-path and a doubled device
matrix. The city's measured ceilings are memory/streaming
(F/G), which WebGPU does not raise.

DESKTOP WEBGPU COMPOSITE (phaseH.ts + webgpuComposite.ts)
Owner-approved slice after the Bike NYC borrow audit: technique
only, no assets/code/art. The city still renders through the
shipped WebGL path — every blocker above stays untouched — and
on an opted-in desktop-class device (?webgpu=1, the City Guide
toggle, or the bench switch) each finished frame is copied into
a WebGPU texture and presented through a WGSL cinematic grade
(multi-scale highlight bloom, clamped local-contrast clarity,
richer saturation/contrast, warm/cool split tone, sky/sun glow,
vignette, grain — atmosphere-driven: day/golden/night/wet/
interior; default off like mouse capture) on a canvas
over the WebGL one. Phones, tablets, budget, coarse-pointer and
software-GPU tiers refuse before any dynamic import: no adapter,
device, texture or canvas is ever allocated there, and their
frame is the lean WebGL frame. The opt-in persists per browser
(default off, like mouse capture); only a hard failure — no
API/adapter, software fallback adapter, device loss, validation
error, context loss — hides the WebGPU canvas over the already-
complete WebGL frame, silently, opt-in stays on, retrying
4s/12s/30s then next load. Sustained slow frames never drop it. Named
gaps: scene still WebGL (not a renderer migration); desktop
lens pauses while the composite presents (clarity is local
contrast, not depth of field — the copy carries no depth);
bench PNGs are the
WebGL frame without the WGSL grade; the full-frame copy is the
measured cost. Bench: WebGPU composite switch, A/B here
(interiors by hand), A/B bookmarks (Times Square day/night,
rainy night) recording fps/p50/p95, held+frame-texture memory
and init load per side into Download JSON. Gate: owner tests
on Mac/PC (?webgpu=1, toggle, A/B rows, Times Square crowd/
hands/heads, interior, night/rain), phone unchanged; if it is
not good, revert to live v0.8.

PHASES
A: DONE, owner iPhone gate passed. B: DONE, owner iPhone gate
passed (improvements visible, smoothness unchanged). C: DONE,
owner iPhone gate passed (no issues). D: DONE, owner approved
("excellent and a major step forward"). E: DONE, owner gate passed
(handles good, 2026-12-22). F: DONE, owner phone gate passed
(no regression, 2026-12-22). G: DONE, owner phone gate passed
(interiors nice, 2026-12-22). H: probe done; desktop composite
+ gloss phases 1-7 done on owner A/B gates — no migration.

GATE EVERY PHASE
Typecheck + guards pass; harness before/after in docs/visual-
benchmark/; regression checklist + by-hand rides/interior/weather/
death/save; disposal check; report incl. what was not done; one
commit; stop and wait for approval.

RISKS
Baseline-iPad memory reload above all; Phase A sky shader cost on
Moto G / iPad 9th (one draw, but full-screen pixels — bench sky
delta on device is the evidence); baked-AO build-step cost; detail maps
raising draw calls; character scope ballooning; benchmark noise from
unseeded crowds and thermals; mega-build scope creep — one phase,
one gate, stop.`;
