# Benchmark gap: AMNH + Central Park wall (2026-12-26)

Owner comparison, Central Park West / West 77th, against Bike NYC
(bikenyc.netlify.app) screenshots sent 2026-12-26: coursed dark
schist Central Park wall with benches against it, autumn street
trees, the AMNH Theodore Roosevelt Memorial facade with
inscription, arched glass and columns, the El Dorado towers
behind, first-person bike cockpit. Owner, in substance: "its
using the same open data. why do our buildings/walls/etc not look
like the real things?" and then: "It's not just how it looks.
It's also how it feels. All of the buildings are more accurately
mapped in that project."

Bike NYC is a technique/gloss reference only. Nothing here copies
its assets, code, art or HUD, and nothing claims knowledge of its
internals beyond what the screenshots show and the owner said.
This document is about our pipeline: where the gap actually comes
from, what part of it is closable inside the phone budget, and
the concrete next slice.

## What this fix slice already closed

Two of the three visible failures were not art at all:

1. **The wall was absent because of a data-path bug, not a
   rendering choice.** Tile v27 asked only the Overpass fallback
   for `barrier=*` ways; the primary OSM API pull filtered them
   out. Measured 2026-12-26: all 73 stored v27 tiles were
   osm-api, every one with `barriers: []`. The named gate nodes
   survived (they are named), which is why gates could exist
   with no wall to break. Fixed in tile v28, plus the wall now
   stands on Central Park's mapped boundary polygon where OSM
   barrier coverage is fragmentary (the Guggenheim tile holds
   only 3 fence + 3 wall ways, none a continuous Fifth Avenue
   perimeter — no fetch fix alone could have drawn that wall).
2. **The AMNH steps were drawn but not solid**: three overlapping
   tread slabs (tops 0.44 / 1.32 / 2.2 m over a 1.5 m terrace),
   colliders on the columns only, no stair surface. Now one box
   list (`client/src/entranceSteps.ts`) is drawn, surfaced and
   cheek-collided from the same geometry.
3. The wall body is no longer a flat grey slab: coursed schist
   canvas texture (one shared 512×128), per-instance tone, pale
   capstone strip, gate posts and names on the wall line, and
   segment collision through the railing system (the first
   version's collider circles every 2.5 m left a walk-through
   gap between discs even where the wall drew).

What remains is the honest gap below. It is real, and most of it
is budget allocation, not data access: both projects can read
the same OSM/NYC open data. We spend our per-tile budget on five
boroughs plus Fort Lee, interiors, vehicles, transit, live
feeds, saves and verbs, on phones down to an iPhone XR / Moto G
Play / 9th-gen iPad (4 loaded tiles on phone, half-size
procedural textures, 1024 shadow map). A cycling-corridor
project can spend far more of its budget per visible metre on
facade and street dressing. "Same open data" does not mean same
budget per building.

## Facade recipe depth (AMNH)

What the benchmark shows: a composed Beaux-Arts pavilion — deep
arch reveal, arched glazing with mullions, columns with capitals
and bases standing on a terrace, entablature with the frieze
inscription, side wings with arched windows, roof/pediment
massing, terrace cheek walls and a grand stair that reads as
architecture.

What we have: the mapped footprint extruded with a generic
facade texture, plus an applied portico — six smooth cylinders,
a flat dark arch box/cylinder behind them, two flat teal banner
boxes, a name sign, and (now) the frieze inscription and solid
steps. There is no arch reveal, no glazing, no pilasters, no
side-wing window rhythm, no pediment silhouette. The recipe
depth difference is the single biggest visual gap at this
viewpoint, and it is a *recipe* gap, not a data gap: we have 24
Tier 1 reference sheets and bespoke geometry for only a handful
of anchors (Vessel, Liberty, Empire, Chrysler, Flatiron, OWTC,
stadiums, Cyclone, Wonder Wheel, Unisphere, AMNH, Guggenheim).
The other ~76 Tier 1 sheets have no recipe yet, so their fronts
are footprint + texture.

## Materials and textures

Benchmark: individual schist stones with mortar joints, granite
with tonal variation, reflective arched glass, detailed
asphalt/sidewalk/bike-lane surfaces, autumn leaf cards.

Ours: mostly vertex-coloured instanced boxes with one shared
near-white detail canvas, generic facade textures at half size
on phones, flat arch, low-relief columns. This slice adds the
schist wall texture; the AMNH front still has no stone/glass
material of its own. Texture-first detail is the phone-cheap
direction (one shared atlas, instancing, merged batches), and
we under-use it on landmark fronts specifically.

## Building mapping accuracy (the owner's second point)

"More accurately mapped" decomposes into things our pipeline
does measurably worse:

- **Footprint fidelity.** We extrude the OSM footprint (and
  `building:part` where mapped) as one prism per part. Where
  OSM has no parts, a complex like AMNH — 21 interconnected
  buildings, pavilions, towers, setbacks — is one mass with one
  height, so wings, courts and roof steps that make the real
  silhouette are simply not in the geometry. The benchmark's
  El Dorado twin towers and AMNH wings read correctly at
  distance because the massing is composed, not because the
  footprint polygon is different.
- **Heights.** `buildingHeight()` in `server/src/actions.ts`:
  mapped `height` wins, then `building:levels × 3.15`, then a
  kind/footprint fallback table flagged `estimated` (apartments
  15/21 m, commercial 14/26 m, civic 20 m…). Every building
  without mapped height/levels — a large share outside Midtown —
  gets a category guess. PLUTO `numfloors` is fetched for venue
  identity but is not yet a height source for massing. Wrong
  heights break the streetwall rhythm even when footprints are
  right.
- **Setbacks and roofline.** No setback generation: a tower is a
  prism to its full height unless OSM mapped parts. Cornices,
  parapets, water towers and roof furniture exist as dressing
  in places, but the wedding-cake profile that makes a CPW
  apartment house recognisable is absent.
- **Entrances.** Doors come from mapped entrances/places and
  generic institutional/stoop dressing placed on the longest
  street edge — often not where the real door is, and the
  portico/stoop is a kit piece, not that building's entrance.
  AMNH now has its real door, steps and terrace; most buildings
  do not have that treatment.
- **Streetwall alignment and block feel.** Because heights are
  guessed per building and facades are generic textures, a block
  reads as a row of similar slabs rather than a composed
  streetwall with a base, a shaft, a cornice line and varied
  window rhythm. The benchmark's block feel comes from those
  alignments being consistent along the street.

None of this needs new data sources to improve: PLUTO floors +
year + building class, LPC designation, FISP material, and
`building:part` coverage are already in the pipeline or one
select away. It needs recipe work and height-source priority,
which is exactly the Tier 1/Tier 2 programme — currently 24
sheets and a handful of recipes into ~100 Tier 1 landmarks.

## Wall construction

Benchmark: continuous retaining/schist wall whose height follows
the grade, capstone, benches against it, trees and people along
the sidewalk — the wall as street furniture, not just a barrier.

Ours after this slice: continuous boundary wall with schist
texture, capstone, named gate posts/signs, gaps at gates and
crossings, solid collision. Still missing: grade-following
height variation (uniform 1.2 m), gate piers with real presence,
and the bench/tree/lamp rhythm along it. We do not invent bench
placement; mapped benches already render where OSM records
them, but nobody has audited bench/lamp/tree coverage along the
CPW/Fifth wall lines specifically.

## Vegetation and people

Benchmark: dense autumn canopy, street trees in pits, crowds
along the wall. Ours has park planting and season systems, but
phone caps on tree/crowd counts, generated placement, character
LOD and crowd density limit street-level richness exactly where
the camera is. This is a straight budget trade against tile
count and frame rate on the weakest supported phones.

## Lighting and grade

Benchmark: bright daylight, strong sun and shadow, sky with
clouds, atmospheric depth. Ours has day/dusk/night, a WebGL
polish pass and opt-in WebGPU bloom, but phone-safe shadow
resolution, texture size and post budget; the owner has also
directed that WebGPU stay softer/bloomier and that WebGL
striping fixes not reduce quality. Some of the perceived gap at
noon is grade and shadow softness, which is cheaper to close
than geometry — but it must be closed without regressing the
night city or the striping fixes.

## Game feel

The benchmark is a first-person bike cockpit: speed, lean,
handlebar presence, the wall and trees streaming past at cycling
pace. Feel there is *vehicle* feel at street level. Ours is a
third-person sandbox with walking, climbing, driving every
vehicle type, transit, flight and interiors; camera and movement
are tuned for that breadth and for a 7-year-old and a
76-year-old playing on phones. Street-level feel gaps that are
ours to own regardless of mode: collision that did not match
visible geometry (steps, wall discs — fixed this slice),
entrances that are not where the building says they are, and
massing that does not reward looking up. A wall you can walk
through feels wrong before it looks wrong; that class of bug is
what the regression checklist now gates.

## What is achievable within the phone budget

- Boundary wall with schist texture, capstone, gates, segment
  collision: **done this slice**, 77 segments / 568 m on the
  AMNH tile and 88 / 677 m on the Guggenheim tile from the
  stored data alone, well under the 700 phone cap.
- A bespoke AMNH front recipe from merged/instanced geometry:
  deeper arch frame, arched-glass texture with mullions,
  inscription frieze (done), column capitals/bases and fluting
  via texture, terrace cheek walls, textured banners, side-wing
  arched-window texture, pediment silhouette. One landmark, a
  few hundred boxes in existing batches, one shared stone/glass
  atlas — affordable.
- A reusable Tier 1 facade kit (portico, arch, pilaster,
  cornice, inscription, arched windows, stone materials) so the
  next landmark is assembly, not invention.
- Height-source priority: PLUTO `numfloors` and LPC/FISP
  evidence ahead of the category fallback table; setback
  generation for pre-war apartment houses from footprint +
  floors. Data already fetched or one select away.
- Street-edge dressing kit along the wall: gate piers, audited
  mapped benches/lamps/trees, tree pits — only where mapped or
  curated, never invented placement presented as real.
- A benchmark harness: fixed viewpoints (CPW/W77, AMNH front,
  Guggenheim/Fifth, Naturalists Gate, Engineers' Gate) captured
  at phone viewport each slice, with `worstBuildStepMs`, frame
  and memory numbers, so "looks/feels closer" is measured.

## Concrete next slice (proposal, owner-gated)

1. **AMNH front recipe only**, against the reference sheet and
   Commons photos, keeping this slice's steps/wall regression
   tests green. Stop for owner visual gate.
2. **Central Park wall dressing pass**: gate piers, mapped
   bench/lamp/tree audit along CPW and Fifth, grade-height
   variation where the boundary data supports it.
3. **El Dorado / CPW streetwall check** as the Tier 2 example:
   PLUTO-floors height, setback profile, cornice line — prove
   the mapping-accuracy fix on the block in the benchmark
   screenshot before generalising.
4. Screenshot comparison at the benchmark viewpoints on a phone
   viewport plus perf numbers; then decide whether the kit
   generalises to the Met / NYPL / next Tier 1 fronts, or
   whether height/setback work citywide comes first.

Phase 4 (citywide audit + report-a-problem) stays gated behind
the owner's retest of this fix slice, as instructed.

## Addendum 2026-12-26 (owner retest): wall verified, AMNH front rebuilt

Owner retest after the fix slice above: Central Park wall present
on both the AMNH (CPW) and Guggenheim (Fifth Ave) sides —
verified, not regressed by this slice. Remaining: walking behind
the AMNH steps still clipped through, and the steps/portico read
as a disconnected column between street and entrance; the
benchmark mapping still looked more accurate to real life.

That last point was measurable, not just gloss: the recipe stood
axis-aligned at x=1085 while OSM way 388436810 maps the pavilion
front at ~(1068,-2572) on a facade edge running
(1085.4,-2615.4)->(1062.4,-2574.7) — the portico was ~14 m east
of the building it belonged to, unrotated against a diagonal
front, with open air behind the terrace, no back-face colliders,
and a generic landmark portal drawn at ground level behind the
terrace. Same open data, wrong placement: a mapping-accuracy bug
wearing a looks problem.

Closed this slice: the front is one recipe in the facade frame
(`client/src/entranceSteps.ts`): pavilion and recessed brick-wing
masses embedded into the footprint, terrace back inside the
pavilion, arch glass with mullions, bronze doors, column pairs
carrying entablature segments into the facade, banners, frieze
inscription, cornice, copper roof, cheek walls with lamps, grand
stair landing on the mapped entrance path west of the roadway.
Solid from front, sides and behind; climbable to the door;
generic portal suppressed at this door. Entrance-geometry audit:
stoop and institutional-portico stairs already had cheek
colliders with backs on the building wall; the house-base porch
slab gained cheek colliders. Tests: collision behind/side/front,
step climb to the door, wall presence both sides unchanged
(`tests/accuracy-phase3.check.ts`, 80 checks; full suite 1,999).

Still open from the gap analysis: side-wing window rhythm is
recipe boxes, not a stone/glass atlas; no grade-following wall
height or bench/lamp audit along the park wall; PLUTO-floors
height priority and setback generation citywide; benchmark
screenshot harness at fixed viewpoints. Phase 4 stays gated
behind the owner's retest of this front.
