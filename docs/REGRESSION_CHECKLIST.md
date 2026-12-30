# Regression inventory

Everything below must remain possible after every build.

> Correction (2026-12-26, accuracy Phase 0): earlier revisions of
> this file said new features plug into `PlayerMode`/`canDo` and
> a cleanup registry in `client/src/playerMode.ts`, with matrix
> tests in `tests/guards.check.ts`. That file and those symbols
> do not exist; advertised controls are computed inline in
> `client/src/game.ts` (move/fight/jump/run/crouch). The matrix
> below is derived from the actual mode state variables in
> `game.ts` (`driving`, `rideState`, `flightState`,
> `parachuteState`, `freeFlyState`, `climbState`,
> `interiorState`, `transitState`, `seatState`, `swimming`,
> `roofRide`, `downState`, …). Implementing a real
> `playerMode.ts`/`canDo` is a later-phase decision; until then
> this matrix is the contract and guards/Phase 0 checks pin the
> pieces they can reach.

Walk, sprint, jump, climb/fire escapes; punch/kick/throw; eat/use held
items; enter/exit buildings; sit/meals; shops/checkout; busking; dogs;
regulars/greetings; drive car/bus/scooter/motorcycle/bicycle/Citi Bike;
taxi/rideshare GPS; address teleport/jump-to/go-to; subway/bus/ferry/
tram; flight/parachute; swimming; bases/hoops; landmark discovery and
panel; wanted/police/bust/death; save/reload/reset epoch; live weather/
tide/alerts/closures/sanitation; seasons/day-night; info panel fields;
touch controls; keyboard; minimap/city map; Mister Softee; chess;
bodega cats; vendors; deliveries; shifts; passport; ghosts; building
records; opening hours; traffic and cab chaos (accepted fun, not a bug).

## Mode-by-verb matrix

● allowed · ○ blocked · ◐ transformed (the verb does the
mode-specific thing) · — not applicable. A cell changing is a
regression unless the phase plan says so explicitly.

| Mode | Move | Run | Jump | Fight | Throw/use/eat | Interact/enter/exit | Sit/order/buy | Camera | Map/guide/info | Save |
|---|---|---|---|---|---|---|---|---|---|---|
| Title/attract | ○ | ○ | ○ | ○ | ○ | ◐ start | — | ◐ | ● | — |
| On foot, street | ● | ● | ● | ● | ● | ● | ◐ nearby | ● | ● | ● |
| On roof/deck | ● | ● | ● | ● | ● | ◐ roof doors/iron | — | ● | ● | ● |
| Falling/airborne | ◐ air steer | ○ | ○ | ○ | ○ | ○ | ○ | ● | ● | ● |

Falling (Phase 1, `client/src/falling.ts`): walking/jumping off
any roof, deck, awning, setback or vehicle roof is a gravity
free-fall with the camera following absolute feet height — never
a snap/teleport to the street, at low (≤4.5 m), mid and high
roofs and every edge type (open street, adjacent lower roof,
setback part, water, jump-off). Curbs/stoop treads (≤0.55 m)
still step. Street captures (shop doors, subway entrances, stuck
recovery, pickups, traffic hits) never fire mid-fall. Climbing
and fire escapes dismount grounded with grace, then the next
edge falls normally; free-fly and parachute keep their own
controlled descent; a teleport arrival is grounded with grace
and the next roof edge after it falls like any other. Fall
damage is the single impact curve, exactly once.
| Climbing/fire escape | ◐ climb | ○ | ◐ dismount | ○ | ○ | ◐ windows/roof | — | ● | ● | ● |
| Interior: shop/food | ● | ◐ | ◐ | ◐ | ● | ● exit | ● | ● | ● | ● |
| Interior: home | ● | ◐ | ◐ | ◐ | ● | ● exit | ◐ fridge/rest | ● | ● | ● |
| Landmark interior | ● | ◐ | ◐ | ◐ | ● | ● exit | ◐ venue verbs | ● | ● | ● |
| Station/mezzanine | ● | ● | ● | ● | ● | ◐ gates/trains | ◐ machines | ● | ● | ● |
| Train/bus/ferry/tram (passenger) | ◐ car interior | ○ | ○ | ○ | ◐ | ◐ alight | ◐ fare | ● | ● | ● |
| Driving car/bus | ◐ drive | ◐ throttle | ○ | ○ | ○ | ◐ exit vehicle | — | ● | ● | ● |
| Scooter/motorcycle | ◐ ride | ◐ throttle | ○ | ○ | ○ | ◐ dismount | — | ● | ● | ● |
| Bicycle/Citi Bike | ◐ pedal | ◐ pedal fast | ◐ hop | ○ | ○ | ◐ dock/dismount | — | ● | ● | ● |
| Taxi/rideshare passenger | ○ | ○ | ○ | ○ | ◐ | ◐ end ride | ◐ fare/tip | ● | ● | ● |
| Swimming | ◐ swim | ◐ fast swim | ◐ dive/climb out | ○ | ○ | ◐ ladders/shore | — | ● | ● | ● |
| Flight (plane/heli) | ◐ fly | ◐ throttle | ○ | ○ | ○ | ◐ land/exit | — | ● | ● | ● |
| Parachute | ◐ steer | ○ | ○ | ○ | ○ | ◐ deploy/cutaway | — | ● | ● | ● |
| Free-fly | ◐ fly | ◐ fast | ◐ rise | ○ | ○ | ◐ land | — | ● | ● | ● |
| Rides (Cyclone/Wheel/playground) | ○ | ○ | ○ | ○ | ○ | ◐ board/alight | ◐ ticket | ● | ● | ● |
| Seated (bench/meal/venue) | ◐ stand | ○ | ○ | ○ | ● eat/use | ◐ stand/exit | ● order | ● | ● | ● |
| Sleep/rest | ○ | ○ | ○ | ○ | ○ | ◐ wake | — | ◐ | ○ | ● |
| Down/busted/drowned | ○ | ○ | ○ | ○ | ○ | ◐ respawn | — | ◐ | ○ | ● |
| Wanted/police pursuit | ● | ● | ● | ● | ● | ● | ◐ | ● | ● | ● |
| Teleport/loading | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ◐ | ○ | ● |
| Paused/panel/map open | ○ | ○ | ○ | ○ | ○ | ◐ close/resume | ◐ panel verbs | ○ | ● | ● |

Work verbs (shift, delivery, busking) run inside the interior /
on-foot modes above and must keep their staging, pay, and
cleanup. Held-item verbs (eat/use/throw) must keep working
wherever the matrix shows ●, including on roofs.

## Accuracy regression cases (from docs/ACCURACY_PLAN.md)

- Roof falls: low (≤4.5 m), mid, and high roofs; open-street
  edge, adjacent lower roof, setback part, water edge, jump-off;
  no position snap, correct fall time, damage exactly once,
  correct landing state. Also while climbing, on a fire escape,
  in free-fly, under parachute, and right after a teleport.
  No street capture (door, subway, stuck recovery, traffic)
  while airborne. (`tests/accuracy-phase1.check.ts` pins the
  fixed behavior; Phase 0's characterization is flipped.)
- Buffalo Wild Wings resolves to a sports-bar archetype; no
  known casual chain resolves to fine/upscale without explicit
  evidence (chain-list tier-ceiling test).
- Broadway Comedy Club resolves to a comedy-club interior;
  comedy venues classify from name/sub/category evidence, not
  from which OSM kind won.
- Every resolved venue carries `reasons[]` and a confidence;
  low-confidence defaults are labelled generic.
- Venue identity pipeline (Phase 2): curated overrides win
  (wrong-address same-name does not inherit); every known chain
  resolves its archetype and never above its tier ceiling on
  weak signals; structured evidence (OSM, Overture, DOHMH,
  SLA, DCWP, PLUTO, Wikidata) merges only above the 0.62 match
  score with tenant proof (same-address/wrong-tenant rejected,
  weak links discarded with reasons); heuristics are fallback;
  music venue is its own room (stage/speakers/bar/tickets),
  concert hall/karaoke/department store/pharmacy/museum/
  hotel/gym/barber/bookstore carry their separating parts;
  migrated rooms keep their look (golden template snapshot,
  identity traits excluded from the room seed).
  (`tests/accuracy-phase2.check.ts`, 756 checks.)
- Broad-category regression (owner retest 2026-12-26): Overture
  calls karaoke bars, concert halls and music halls alike
  "nightclub" (sub "music"); that broad category, carried as
  scored structured evidence, must never outrank a specific
  karaoke/concert-hall/music-venue/comedy identity from subtype
  or name, and a theatre verdict beats a nightclub verdict.
  Specificity decides before match score. A nightclub with no
  specific evidence still resolves as a nightclub. Owner-verified
  and gated: BWW sports bar, Broadway Comedy Club comedy club,
  roof free-fall, CVS pharmacy counter, Barnes & Noble staff
  picks, Target fitting rooms, Planet Fitness lockers.
- Distinct-format restaurants (owner Koreatown follow-up
  2026-12-26): Korean BBQ (tabletop grills, vents, banchan),
  Japanese BBQ/yakiniku, hot pot, teppanyaki, dim sum, buffet,
  conveyor sushi, sushi bar, ramen counter, American BBQ and
  diner resolve to their own archetypes/rooms from
  cuisine/name/category evidence, never generic seated dining;
  Korean cuisine alone is not guessed into BBQ. The offline
  audit (`bun tools/audit-city.ts --write`, pure logic in
  `server/src/venueAudit.ts`) flags generic-seated mismatches
  and candidate patterns ranked by cluster size, grouped by
  neighborhood, into `docs/AUDIT_REPORT.md` for owner review;
  flagged count may only go down as patterns are fixed.
  (`tests/venue-formats.check.ts`, 61 checks.)
- Audit-cluster archetypes (2026-12-26): taqueria, steakhouse,
  fried chicken, poke, izakaya, food hall, seafood boil, skewer
  grill, churrascaria and fondue resolve to their own rooms;
  Korean cuisine with no BBQ evidence stays generic with its
  reason (never guessed); audit flags 331, all Korean-no-evidence,
  and the count may only go down. (`tests/venue-formats.check.ts`.)
- Tier 1 landmarks have reference sheets and entrances (24-sheet
  starter set in `docs/landmarks/`, ~76 to go); AMNH Roosevelt
  Memorial portico and Guggenheim spiral rotunda stand; Tier 2
  designated/historic buildings are never context-dressed as
  modern glass slabs without material evidence; Central Park
  wall/gates exist from mapped OSM barriers (tile v28) and the
  park enclosure is reused by Prospect Park and every mapped
  park, gates passable, colliders where segments stand, phone
  segment cap respected. (`tests/accuracy-phase3.check.ts`.)
- AMNH steps + Central Park wall fix (2026-12-26 owner playtest:
  steps clipped through, no wall west at AMNH or east at the
  Guggenheim): the Roosevelt Memorial treads/terrace are one box
  list (`client/src/entranceSteps.ts`) drawn, surfaced and
  cheek-collided from the same geometry — climbable tread by
  tread to the door, solid from both sides and the front strips;
  stoop and institutional-portico stairs carry the same cheek
  colliders. Tile v28: the primary OSM API pull keeps barrier
  ways and gate/entrance nodes (v27 asked only the Overpass
  fallback; all 73 stored v27 tiles were osm-api with
  `barriers: []`). Central Park's wall also stands on its mapped
  boundary polygon where OSM barrier coverage is fragmentary
  (curated walled-park list, provenance in
  `client/src/parkEnclosure.ts`), cut at named gates and at
  path/road crossings, colliding as segments through the railing
  system; walking passable only at gates/crossings (a jump can
  still clear the 1.2 m wall). Guggenheim geometry untouched.
  (`tests/accuracy-phase3.check.ts`, 68 checks.)
- AMNH front recipe (2026-12-26 owner retest: wall verified both
  sides; "walk behind the steps ... clip through it", steps a
  "disconnected column" between street and entrance): root cause
  measured against OSM way 388436810 — the portico stood
  axis-aligned ~14 m east of the mapped pavilion front on a
  diagonal facade, open air behind the terrace, no back-face
  colliders, plus a generic landmark portal drawn at ground
  level behind the terrace. The front is now one recipe in the
  facade frame (`AMNH_FRAME` in `client/src/entranceSteps.ts`):
  pavilion + recessed brick-wing masses embedded in the
  footprint, terrace back inside the pavilion, arch glass with
  mullions, bronze doors, column pairs carrying entablature
  segments into the facade, frieze inscription, cornice, copper
  roof, cheek walls; steps/masses drawn, surfaced and collided
  from the same lists, solid front/sides/behind, climbable to
  the door; generic portal suppressed at this door. Entrance
  audit: stoop/institutional stairs already cheek-collided with
  backs on the building wall; house-base porch slab gained cheek
  colliders. Park walls and Guggenheim untouched.
  (`tests/accuracy-phase3.check.ts`, 80 checks.)
- Spawn/exit inside entrance geometry (2026-12-26 owner retest:
  "When teleporting to or exiting the building you're inside the
  steps", Fred waist-deep in the AMNH grand stair): root cause —
  placements priced ground from street level
  (`surfaceAt(x, z, 0)`), and the walking surface is
  continuity-gated, so the 1.5 m terrace never answered and feet
  stayed at y≈0 inside the stone. Teleport arrival now uses the
  defined AMNH terrace anchor in front of the bronze doors and
  interior exit the defined terrace exit anchor
  (`client/src/entranceSteps.ts`); every placement path
  (teleport/arrival branches, `placePlayer`, interior exit,
  transit/ferry exit, stuck recovery, initial spawn) resolves
  through `spawnYAt` to the highest valid surface at the point —
  AMNH treads/terrace, generic modeled entrance stairs (stoop
  1.3 m, institutional portico 1.18 m, porch, subway stairwell),
  plaza paving, low modeled ground — with a known deck/roof/road
  level as a floor that is never pulled down. Walking continuity
  unchanged: steps climbable tread by tread, solid front/sides/
  behind, no side-approach lift; a stationary body found inside
  entrance geometry (legacy save, tile built around him) settles
  on top of the stone. Audit of the same class: Grand Central /
  Penn / MSG / Empire / Hayden doors at grade and spawn-resolved
  over any generic stair/plaza at the candidate; Guggenheim
  entrance at grade, geometry untouched; Met grand steps not
  modeled yet (no geometry to bury in); Cyclone/tram decks stay
  level-owned, arrival rings do not target them. Park walls both
  sides, Guggenheim, archetypes, roof fall, BWW, Comedy Club,
  karaoke, concert halls, KBBQ, CVS, B&N, Target, Planet Fitness
  regression-gated by the suites. `bun run test` script added
  (checklist claimed it; package.json had none).
  (`tests/accuracy-phase3.check.ts`, 103 checks; full suite
  2,022 checks, typecheck clean.)
- AMNH roofline (owner aerial playtest 2026-12-26, free-fly over
  the 79th Street Transverse): no floating or intersecting roof
  elements. The twin east-front tower blocks are gone; the real
  46 m rounded turrets form the West 77th Street south corners,
  grounded/embedded/collided. The floating central pyramid slab
  is deleted. Rose Center cube 29 m / Hayden Sphere 26.5 m inside
  it on legs, generic extrusion holed at the cube so no roof
  plane slices glass or sphere; complex at 20 m wing height.
  Pavilion copper roof contained in the pavilion plan. Same-class
  audit of the other Tier 1 icon recipes (Empire/Chrysler/OWTC
  contiguous tiers, Flatiron grounded pier, Guggenheim grounded
  rotunda/annex untouched, ballparks, Vessel, Liberty stack,
  Unisphere legs, Alamo on its pedestal): no other floating or
  roof-sliced pieces found; nothing else changed. Spawn/exit on
  terrace, steps solid/climbable, integrated front, park walls
  both sides, Guggenheim, archetypes, roof fall, BWW, Comedy
  Club, karaoke, concert halls, KBBQ, CVS, B&N, Target, Planet
  Fitness regression-gated by the suites. Geometry containment
  checks in `tests/accuracy-phase3.check.ts` (118 checks; full
  suite 2,037, typecheck clean). Owner aerial + street retest is
  the visual gate; stop before Phase 4.
- Flight collision vs roof landing (owner retest 2026-12-26:
  AMNH roofline good, "when flying I can fly through the
  planetarium glass structure, that should be blocked, I'm ok
  landing on the museum roof", clarified "You should be able
  to land on top of the glass structure around the
  planetarium though"; Guggenheim roof spot-check): root
  cause — free-fly collides with footprint polys + tile
  colliders, and the Rose Center cube stands in the hole
  carved in the AMNH footprint with no colliders of its own;
  the Guggenheim rotunda/annex were drawn over their
  footprint (cap 28.95 m, skylight 29.7 m, annex 34 m) with
  no colliders either. Modeled landmark volumes
  (`client/src/landmarkVolumes.ts`) are now registered by
  the tile builder where drawn, from the same constants the
  drawing reads: Rose cube (box, landable top) + Hayden
  Sphere (solid, not landable) + perimeter walking colliders
  so a museum-roof walker stops at the glass and cube-roof
  feet pass; Guggenheim rotunda profile (tiers widening to
  cap/skylight, landable) + annex (landable, walking
  perimeter only where the annex plan verifies inside the
  footprint; no rotunda walking perimeter, Fifth Avenue
  entrance stays open). Sides blocked at every height,
  descent over a landable top never pushed, tops offered by
  supportBelow and kept under feet by surfaceAt ahead of the
  footprint roof; touchdown names the modeled roof and
  answers trespass like any roof; canopy blocked by the
  same sides. Same-class Tier 1 audit: Unisphere globe
  (was basin-collider only) solid + top landable;
  Empire/Chrysler crowns+masts and AMNH pavilion copper
  roof solid, not landable; Liberty/OWTC inside restricted
  keep-out cylinders; Vessel/Cyclone/Wonder Wheel/
  Parachute/bridge cables open lattice (members walking
  collides with already collide in flight); ballpark bowls
  railings/walls both modes; Flatiron tip inside its poly;
  Alamo already full-height collided. AMNH massing/front/
  steps/terrace spawn, park walls, Guggenheim look (same
  drawing numbers, now from the shared spec), archetypes,
  roof fall, BWW, Comedy Club, karaoke, concert halls,
  KBBQ, CVS, B&N, Target, Planet Fitness regression-gated
  by the suites. Phone budget: a handful of volumes per
  tile, reach-rejected before per-sample work, surface
  query only above roof height; ~112 Rose + ~68 annex
  perimeter colliders in their tiles, grid-local.
  (`tests/accuracy-phase3.check.ts`, 205 checks; full suite
  2,124 checks, typecheck clean. `bun run test` script
  restored to package.json — the checklist claimed it, the
  file had none.) Owner retest is the visual/flight gate;
  stop before Phase 4.
- Audit high-severity flag count never increases
  (`docs/audit-baseline.json`: stored tiles 146, Overture 0,
  recorded 2026-12-26; `bun tools/audit-city.ts --check`
  gates, `--write-baseline` only in a reviewed change).
- Report-a-problem: pause sheet near/inside a venue names the
  place; submit stores archetype+reasons+positions, no
  identity; validation/sanitize, per-place + global rate
  limits and duplicate refusal answer kindly in the form;
  owner CSV export (`exportPlaceReports` action or
  `bun tools/audit-city.ts --reports-csv`); reports appear as
  high-severity `player_report` worklist flags on the next
  audit sweep.

- Phone reload route (2026-12-26, deterministic owner repro,
  three reloads in a row): Times Square -> Royal Seafood
  (103 Mott St, Chinatown) -> enter/exit -> back to Times
  Square, WebGPU off AND on, iPhone first. Root cause pinned
  offline: near-ground exemption + 70 m eviction protection let
  four dense tiles accumulate to 6,819 building-equivalents vs
  the 2,350 lean budget (simulated over stored tile costs,
  `tests/guards.check.ts`); governor could not shed city on iOS
  (no heap API, quality timer gated on not-streaming). Fix:
  hard held-city cap with massing stand-ins + anti-thrash
  rebuild rule, held-city pressure governor cut, indexed
  geometry batches, aerial massing shed on interior/teleport,
  minimap parse gated while streaming, tile-store accounting
  without per-download getAll. Corner peak in simulation
  6,819 -> 3,958; Royal tile + predecessor pair (6,218 proxy,
  areas-inflated) remains the peak and sheds 18 m past the
  boundary. Watch on device: reload, holes/massing-only
  scenery, evict/rebuild thrash at corners, interior enter/exit,
  return leg. `worstBuildStepMs`/held-memory before/after were
  not capturable headlessly (audit capture timeout); owner
  phone retest is the gate, numbers never estimated.

## Identity classes + teleport arrival (2026-12-26 owner spot-check)

Owner-verified good before this slice, must not regress: Times
Square -> Royal Seafood teleport (no reload), Pokeworks, Ample
Hills, a church. Mismatches fixed by class, never name
special-cases:

- Houses of worship (synagogue/temple/congregation/church/
  mosque/chapel/cathedral kinds and names) resolve `worship`:
  sanctuary + pews, "Sit quietly a while", never a CHECKOUT
  counter. Church Street Boxing (gym), Grace Church School
  (school), Museum at Eldridge Street (museum) keep their rooms.
- Carrier stores (T-Mobile, Verizon, AT&T, Metro, Cricket,
  Boost, UScellular, `mobile_phone` kind) resolve `phone_store`:
  display tables, PLANS · SERVICE counter, accessories wall,
  "Ask about a phone plan", never variety/snack shelves.
- Hotels never resolve theatre from lot/license evidence:
  PLUTO/SLA/DCWP describe the address or a co-tenant (the
  Marquis Theatre's SLA bar license inside the Marriott
  Marquis). Tenant identity outranks lot evidence; dedicated
  rooms (bank, school, museum, gym, hotel, worship...) keep
  their room against co-tenant evidence. Broad kinds (a bar
  that is a cabaret) may still be refined by lot evidence.
- Sephora/Ulta/Sally Beauty/MAC and `cosmetics`/`perfumery`
  kinds resolve `cosmetics_store`: beauty counters, testers,
  fragrance wall — distinct from the beauty/nail salon room.
- Copy/print (Copy Experts, FedEx Office, UPS Store, Staples,
  copy/printing names, `copyshop` kind) resolves `print_shop`:
  copiers, paper, PRINTING · PICKUP, never bakery/food.
- Audit 2026-12-27 run: 870 stored tiles, 43,681 places,
  2,257 flags, **67 high severity (was 146, drifted 148)**;
  baseline re-recorded at 67 in `docs/audit-baseline.json`.
  Archetypes: worship 1,359 · hotel_lobby 838 · phone_store
  307 · cosmetics_store 182 · print_shop 175. Named places
  verified in stored tiles: Beth Elohim worship, T-Mobile
  phone_store, Marriott Marquis hotel_lobby, Sephora
  cosmetics_store, Copy Experts print_shop.
- Teleport arrival: governor budget cuts recover toward the
  plan budget after 20 s calm (byte ceiling never recovers;
  hard cap unchanged), minimap fetches whenever no parse is in
  flight (not gated on streaming), arrival boost stands ground
  massing up together and widens urgent build slices for 6 s,
  anti-thrash marks clear around the landing. Graphics
  unchanged, same held-city caps — reload route must stay good.
- `bun run test` / `bun run check` scripts restored in
  package.json (they had gone missing; guards pin them).

Device smoke: Beth Elohim + another synagogue/temple/mosque/
church; T-Mobile Times Square + another carrier; Marriott
Marquis + another hotel with co-located theatre/bar; Sephora/
Ulta; Copy Experts/FedEx Office/Staples; Times Square ->
Royal Seafood enter/exit -> Times Square WebGPU off/on;
several rapid teleports between dense neighborhoods watching
map fill, street detail, massing-only scenery, reload, corner
thrash; verified list (Pokeworks, Ample Hills, BWW, Comedy
Club, karaoke, concert, KBBQ, CVS, Barnes & Noble, Target,
Planet Fitness, AMNH/Guggenheim/flight, report action).

## Enter/exit resident exterior (2026-12-26 owner retest)

Identity classes verified good; remaining: teleport to the
Upper West Side (Copy Experts), streets populate, enter,
exit — streets not fully loaded and populate again. Root
cause in code: every enclosed entry on a phone (shop,
landmark, office, home, station, train — one shared
`prepareEnclosedMemory`) kept exactly one built tile,
unloaded the rest, deleted their parsed copies, removed all
aerial massing, cleared both streamer queues and disposed
every name pill; exit held streaming another 950 ms with no
arrival boost, and anti-thrash/governor state could delay
the rebuild further. Fix, caps and graphics unchanged: the
exterior that fits the soft density budget and byte ceiling
stays resident through the visit (`enclosedResidentKeep` in
`client/src/phaseF.ts`, nearest-first prefix, nearest tile
always kept so a Royal Seafood-scale tile keeps the verified
one-tile shed, lean-reduced keeps less); only over-budget
scenery sheds, to held state — parsed copy kept (parsed cap
now counts unbuilt copies only), desired massing kept,
neighborhood queues kept, shown name pills kept. Exit
(venue and station alike) gets the teleport arrival boost,
massing stands in the first frame out, and the streaming
hold is the 260 ms reclaim frame, not 950 ms. Hard held-city
cap, anti-thrash rebuild rule, budget governor/recovery and
reload protection untouched; shed tiles get no anti-thrash
mark. (`tests/guards.check.ts` resident-exterior block;
`bun run test` / `bun run check` scripts restored again.)

Device smoke: teleport Upper West Side -> Copy Experts,
let streets populate, enter/exit repeatedly — streets
already there on exit, no re-population, name pills present;
same enter/exit at a Times Square venue, a landmark, home,
office and a subway station; Times Square -> Royal Seafood
enter/exit -> Times Square WebGPU off/on (no reload, shed
scenery restores as massing then detail); teleport speed and
verified list unchanged (identity classes, archetypes, roof
fall, BWW, Comedy Club, karaoke, concert, KBBQ, CVS,
Barnes & Noble, Target, Planet Fitness,
AMNH/Guggenheim/walls/flight, report action).

## Worklist slice: high-severity 67 -> 7 (2026-12-27)

Owner accepted driving the audit high-severity count down by
class. `bun tools/audit-city.ts --write` + `--check`: stored
tiles 870, 43,681 places; high-severity 67 -> 7, baseline
re-recorded at 7 (`docs/audit-baseline.json`). Per class:
venue_word_mismatch 32 -> 0, chain_above_tier 3 -> 0,
door_wrong_building 31 high -> 7 high + 16 medium context,
player_report 1 high -> 1 medium addressed. Overture format
flags 331 -> 0. Unmapped categories ice_cream/confectionery ->
none. Low-confidence defaults 60.9% -> 60.1% of places,
46.1% -> 45.1% of enterable.

- Own-kind identity outranks name words: a school/college/
  university/kindergarten/hotel/hospital/bank kind keeps its
  room against theatre/gym/pharmacy heuristics (Repertory
  Company High School for Theatre Arts, Treasure Trunk
  Theatre, Frederick Loewe Theatre, The Little Gym, PS183
  Gym, Pharmacy College, Night Theater District hotel).
  Performance identities exempt: comedy/karaoke/concert/music
  venue inside a theatre/hotel record still resolves.
- karaoke_box kind and KTV names resolve karaoke_bar (All In
  Karaoke, Muse Home Theatre, Wave KTV, 9 Plus KTV, Night
  Degree, Soho II KTV, 233 Starr Karaoke); karaoke_bar count
  10 -> 17 in stored tiles.
- Museum head noun vs modifier: Police/Tattoo/Barber Shop/
  Pinball/Lighthouse Museum and Times Square Museum & Visitor
  Center resolve museum_gallery (529 -> 536); Museum School,
  Museum Heights Medical, Metropolitan Museum Historic
  District and Cathedral Station post office keep their
  institution rooms.
- Chain tier ceiling binds at casual, not only fine/upscale:
  Pokeworks (x3) tiers fast counter, not seated casual.
- ice_cream_shop (210) and candy_shop (101) archetypes; the
  builder's existing counter rooms unchanged, Ample Hills
  included. No unmapped enterable category remains.
- Korean cuisine with no BBQ evidence resolves korean_dining
  (118 stored tiles; 337/337 in the Overture census) on the
  cuisine evidence: banchan/shared-plate seated room, no
  tabletop grill claimed, no casual ceiling (fine Korean
  keeps its tier). The builder no longer guesses grill tables
  + hoods into generic Korean rooms; KBBQ only with BBQ
  evidence (Jongro BBQ, galbi names). Korean bars keep bar.
- Door hosts judged across all stored tiles, not the place's
  own tile (JFK Terminal 4/5 tenants, Empire Outlets H&M
  resolved); park/outdoor/complex-grounds/named-host context
  is a medium data-gap flag with the context in the detail
  (Bryant Park kiosks, Empire Outlets tenants, Weeksville).
  Remaining 7 high are unexplained missing-host/offset in
  stored tiles: Gracefully, Old Iron, Poetica Coffee, Dunkin'
  (Coney Island), Baylander Steel Beach, IPIC Theaters,
  The Glade.
- Player-report lifecycle: a wrong_kind report whose place now
  resolves differently is medium addressed (Marriott Marquis
  theatre -> hotel_lobby); still-open reports stay high.
- `bun run test` / `bun run check` scripts restored again;
  2,335 checks, typecheck clean. Phone budget: no new
  per-frame work; resolver/audit are pure logic, banchan bowls
  replace grill/hood meshes at similar counts.

Device smoke: Pokeworks (fast counter), Ample Hills, a
Koreatown Korean restaurant without BBQ in the name (banchan
tables, no grill) + Jongro BBQ (grills), Wave/9 Plus KTV or
All In Karaoke, NYC Barber Shop Museum + a theatre-arts high
school (school room), Times Square Museum & Visitor Center,
identity classes + verified list unchanged (worship, carrier,
hotel, cosmetics, print, Royal Seafood route, teleport speed,
exit resident streets, roof fall, BWW, Comedy Club, karaoke,
concert, KBBQ, CVS, Barnes & Noble, Target, Planet Fitness,
AMNH/Guggenheim/walls/flight, report action).

## Phase 5 overnight slice: doors 7 -> 0 high, Tier 1 batch 2, Met + Guggenheim (2026-12-27)

Pane-only, not zipped/pushed; owner morning retest is the gate.
Audit (`bun tools/audit-city.ts --write` + `--check`): stored
tiles 870, 43,689 places, 2,163 flags, high-severity 7 -> 0,
baseline re-recorded at 0. door_wrong_building 23 medium
(16 prior context + the 7 resolved by class, none hidden).
Tier 1: 40 sheets (24 -> 40), 34/150 landmark-hunt places
covered, 33 sheet landmarks found in stored tiles.

- Remaining 7 missing-host doors resolved by class with
  evidence (live OSM read 2026-12-27): Gracefully = lot tenant,
  host set back across its grounds (lot way 269205561);
  Old Iron = industrial-lot tenant, host footprint unmapped
  (landuse way 686682874); Poetica Coffee = takeaway-only park
  kiosk (general evidence rule); Dunkin' Cropsey Ave =
  fuel-station tenant under canopy (general rule; canopy
  building=roof way 248841442); Baylander Steel Beach =
  pier/vessel venue, no building host (pier ways 1268262537,
  439824228); IPIC Theaters = recipe bug, host swallowed by a
  building=roof multipolygon (Fulton Market Building way
  278084740, relation 15090497) — `roofRelationSparesMember`
  in both fetch paths, TILE_VERSION 29, tiles re-pull on
  approach; The Glade = address-less outdoor venue beside
  mapped green/bleachers (general rule). Curated entries in
  server/src/doorContexts.ts are id + 60 m fence, carry
  evidence/source/verifiedOn/confidence, and downgrade only
  to medium — flags stay on the worklist.
- Tier 1 second batch, 16 sheets with Commons photos/
  attribution (Wikipedia/Wikidata/Commons read 2026-12-27):
  Apollo Theater, Brooklyn Museum, Woolworth Building, New
  York Stock Exchange, The Dakota, Washington Square Arch,
  Katz's Delicatessen, Chelsea Market, Rockefeller Center,
  The Plaza, Jacob K. Javits Convention Center, Intrepid
  Museum, The Cloisters, Arthur Ashe Stadium, Queens Museum,
  Vessel. Skipped honestly (weak stored-name evidence):
  MoMA, Radio City, Whitney, Barclays Center, Unisphere,
  Little Island, Belvedere Castle/Bethesda Terrace.
- Met entrance recipe to the AMNH standard
  (entranceSteps.ts MET_FRAME/MET_STEPS/MET_MASSES): real
  grand staircase 13.5 ft / 4.1 m high, 47 m wide, terrace,
  limestone pavilion embedded in the mapped footprint,
  recessed wings, paired columns, arched window, bronze
  doors, frieze, Koch Plaza fountains with solid rims. One
  box list draws/surfaces/collides steps (STEP_RECIPES now
  carries AMNH + Met for surface/fall/spawn); side approach
  at street level meets cheeks, never lifts. Teleport arrival
  and interior exit stand on the terrace. Great Hall interior
  with walkable grand stair. Generic portal/storefront door
  suppressed; clear zones own the stair/fountain approaches.
- Guggenheim spiral interior shipped: five-turn helical ramp
  around the open well, art wall, parapet, skylight oculus,
  rotunda floor + admission desk (roomStairs.ts SpiralRamp:
  continuity-gated turn selection, seam crossing, annulus
  clamp on ramp, open floor under turns). Ramp is one ribbon
  geometry; visitors stay on the rotunda floor.
- `bun run test` 2,373 checks (guards 848, Phases 1-5
  187/876/205/101/28, venue formats 128), typecheck clean,
  audit gate 0 -> 0. test/check scripts restored (again) and
  now include Phase 5. Phone budget: no new per-frame work
  beyond one spiral height lookup inside one room; Met front
  is batched boxes in one tile; Guggenheim ramp one geometry.

Morning smoke (named places): Gracefully (101 West End Ave),
Old Iron (70 9th St, by Smith-9th), Poetica Coffee (Prospect
Park Willink entrance), Dunkin' 2978 Cropsey Ave (BP canopy),
Baylander Steel Beach (West Harlem Piers), IPIC / Fulton
Market Building 11 Fulton St (host building back after tile
re-pull, cinema door on it), The Glade (Little Island);
Met: teleport "Metropolitan Museum of Art" lands on terrace
facing doors, climb steps from Koch Plaza between fountains,
side approach blocked by cheeks, enter Great Hall, climb its
stair, exit back onto terrace; Guggenheim: enter Fifth Ave
door, walk the spiral to the top landing and back down,
parapet holds, rotunda floor open under turns, exit;
owner-verified unchanged: Royal Seafood route, teleport/
arrival/exit, roof fall, Buffalo Wild Wings, Broadway Comedy
Club, karaoke, concert hall, KBBQ, CVS, Barnes & Noble,
Target, Planet Fitness, AMNH steps/Rose Center, Guggenheim
exterior rings/walls/flight, Central Park wall, report +
export.

## Teleport arrival pipeline (2026-12-26 pre-zip investigation)

Owner: streets around a teleport landing build slower than
earlier pane builds, minimap empty spots, maybe network; later
pane/Render/Fly comparison seemed ok, confirmation wanted
before the zip. Verdict with evidence: a real regression, but
recipe migration, not network and not the reload/identity/exit
slices' streaming rules. Only 60 of 871 stored tiles were at
the current recipe (v28) after the accuracy arc's bumps
(v22 4, v24 35, v25 693, v26 36, v27 42); a stale tile's first
approach was a blocking live re-pull measured at 4.4-10.9 s
per tile (OSM + PLUTO + SLA/DCWP + Commons/FISP/lot data,
probe against a copy of the store) against 14 ms stored /
0 ms RAM, and the phone fetches one tile at a time — so a
stale neighbourhood arrived over tens of seconds, then felt
fine once migrated, which is the later ok comparison.
Render/Fly run the pre-arc recipe against their own stores
and never paid it; the zip would have shipped the storm to
every live player. Secondary, simulated with the shipped
equations: governor recovery measured pressure against the
cut budget (never reopened in an ordinary dense
neighbourhood, held 2,600 > 1.6x the 1,500 floor) and the
byte ceiling never recovered (160 MB blocks far tiles the
205 plan admits); every held-city cut refreshed the 14-day
memory-pressure stamp toward lean-reduced sessions; the
minimap's 1.8 s poll gated on any fetch in flight left
map-only tiles dark behind streamer fetches, and its
retention let a lookahead tile evict the far span tile
(empty corner, refilled and re-emptied). Build slices,
queue priority (nearest first), aerial shed/restore and
indexed batches were not the slow stage; payload p50 187 KB
(32 KB gz), parse ~1-4 ms on desktop CPU.

Fix, caps/graphics/hard cap/anti-thrash unchanged:
stale-while-revalidate scenery — neighbour streets and
minimap tiles serve a stored v25+ tile at once (`staleOk`
getTile, same floor on the device store) while the current
recipe re-pulls behind it (single-flight, pull-slotted) and
swaps in through the replacement path in ~5 s; spawn and
teleport destinations still wait for the current recipe, so
identity at arrival is exact and a stale destination's
one-time loading wait is the honest remainder. Governor
recovery measures against plan numbers and restores budget
and ceiling to plan only; held-city cuts no longer stamp
memory pressure. Minimap re-checks on fetch completion
(900 ms poll backstop), retention ranks span tiles first.
Arrival lends the phone a second fetch lane and the
ordinary urgent slice to the neighbour past 200 m.
Probe after fix (store copy, Beth Elohim neighbourhood):
destination current 7.1 s blocking as designed, stale
neighbours 1-2 ms, background revalidation saved v28 and
the next ask answered 0 ms RAM; a below-floor (v24)
neighbour still blocks. (`tests/guards.check.ts` arrival
block; 2,344 checks, typecheck clean, audit high-severity
7 -> 7.) No zip cut in this slice.

Device smoke: teleport to a neighbourhood not visited since
the accuracy arc (streets + minimap fill promptly on
landing, no persistent empty corner, scenery swaps to
current without holes); teleport again to the same place
(instant); Times Square -> Royal Seafood enter/exit -> back
WebGPU off/on (no reload); Copy Experts enter/exit (resident
streets); identity classes + verified list unchanged
(worship, carrier, hotel, cosmetics, print, archetypes, roof
fall, BWW, Comedy Club, karaoke, concert, KBBQ, CVS, Barnes
& Noble, Target, Planet Fitness, AMNH/Guggenheim/walls/
flight, report action); several rapid teleports between
dense neighbourhoods watching map fill and massing.

## Say hi only, with stakes (2026-12-28)

Pane-only, not zipped/pushed; owner test is the gate. Owner
playtest verdict on the friendly slice: the SAY HI / SHAKE /
HUG HUD row mucked up the UI, especially on mobile, and
shake/hug added little. Stripped to SAY HI only, in the
person's card menu + keyboard 1, no HUD row. Second verdict:
say hi needs real stakes — not every NPC is okay with it.
Both halves still always: word bubble with both lines AND
bodies answering in kind (`client/src/friendly.ts` pure
decision / dialogue / pose; game.ts finds the person, stages
them, and owns knockback, the hostile chase and memory).

- Approach anyone within 4.6 m and their card offers
  "Say hi to <name>" at the end of the picker (doors/counters
  keep first place); key 1 on a keyboard. No HUD row, no
  SHAKE/HUG buttons or keys 2/3 anywhere. Families:
  pedestrians (instanced + near-LOD pose), interior
  staff/customers, street performers incl. Tuesday sax and
  seated chess (busy nod), neighbors (standing/walking), cart
  seller + queue, worksite staff/queue/courier, ballplayers
  (batter/pitcher/catcher busy), bus-stop line.
- Fred waves; they wave back, decline palms-up with a head
  shake, warn, shove, or swing — Fred recoils, never shoves
  himself. Accepted greetings stage to arm's length on real
  clear ground; staff, sellers and door staff are greeted
  across their counter. Movement, a swing or a jump ends
  Fred's half; hostility/flight/down ends theirs.
- Stakes, fairly: a first hello never gets physical. Some
  street strangers decline (not in the mood), a touchy few
  warn cold — wider late at night. Pestering (3rd greeting
  inside 75 s) earns a warning; pestering past a warning
  shoves, and the worst of it (grudge, small hours, touchy
  temper, 4th greeting) swings into the family's own
  chase-and-swing melee clock. Staff, sellers, performers
  and worksite crews only ever warn verbally; neighbors and
  queues cap at a shove (neighbor then walks off); regulars
  never turn. Warning bubble + palms-up pose always precede
  hands, so the shove is readable before it lands.
- Consequences: wanted star blocks friendly outright
  (refusal bubble + guard pose, card stays so the press
  answers); heat >= 0.35 wary nod only, pestering it warns;
  grudge (affinity <= -3) declines, then warns, then hands.
  Accepted: memory affinity +0.5, goodwill, score, stats
  greetings; repeat inside 45 s animates and talks, pays
  nothing. Bothering is remembered negative (-0.25 warn cold
  to -2.5 pestered into a fight). Shove pushes Fred back on
  real ground, staggered, no health off. Being shoved or
  attacked earns no heat; fighting back is a street fight
  like any other; walking away ends the chase. Friendly
  never buys heat down.
- Guide: Controls explains card + key 1, no extra buttons,
  regulars/grudge/heat/star and the stakes; Street life says
  most wave back, some decline or warn, wider at night.
- Phone HUD: PUNCH/KICK/JUMP/PAUSE and the card sit exactly
  where they sat before the friendly slice; nothing stacks
  above the thumbs near a person.

Named smoke (one line each):
- Spawn/Times Square pedestrian: card Say hi — Fred waves,
  they wave back, bubble shows both lines with names; no row
  above PUNCH/KICK at any point.
- Same pedestrian again right away: repeat line, no score
  farm; third hello inside a minute: warning bubble +
  palms-up; fourth: shove back, staggered, no heat.
- Touchy stranger (keep greeting new pedestrians; wider at
  night): decline or cold warning, never hands first.
- Warned pedestrian pestered again at night / a grudge
  pestered: swing pose, then chase on the melee clock;
  walk away and it ends; fight back and heat builds.
- Street performer corner: Say hi — set pauses, they answer,
  case/instrument stay, tip still works; pestering warns
  verbally, never hands.
- Washington Square Tuesday sax (Tue 10-20): greet; tip
  still works; chess player seated: busy nod.
- Indoor cafe/shop: staff Say hi across counter; buy/eat/
  work actions unchanged and first; pestering staff warns
  verbally. A pestered customer can swing.
- Cart seller: greet across cart; buy/work/delivery stay;
  seller warns verbally, the line can shove.
- Neighbor standing: greet; give $5/$20/food stays;
  pestering past a warning: shove, then they walk off.
- Worksite door staff + line: greet; ask-about-shift stays.
- Ballfield: fielder greet; batter busy-nod only.
- Heat, then a star: friendly refused with bubble + body
  language, no affinity/score gain, heat unchanged.
- Hostile/fleeing person: friendly does not cancel fight/flight.
- Phone HUD clean near people; held-item row + card do not
  cover each other; PAUSE/PUNCH/KICK/JUMP unmoved.
- Keyboard 1 works; 2/3 do nothing; J/K punch/kick,
  F/Enter/Tab unchanged.
- Guide: Controls + Street life explain card/key/stakes.
- Owner-verified unchanged: Met terrace/steps/Great Hall/exit,
  Guggenheim spiral, seven Phase 5 doors, Royal Seafood route,
  arrival/exit, archetypes (BWW/karaoke/KBBQ), roof fall,
  report + export, high-severity 0.

## Ashe flickering wall (2026-12-28, owner phone video)

- Arthur Ashe park approach (south/west plaza): octagonal
  shell, ribbed bowl slope, blue truss, white columns, roof
  ring, ramps, President's Entry sign on its gates — no tan
  generic window wall, no flicker, sign not floating.
- Walk into shell base, columns, gate glass, fountain: solid
  where drawn, no clip-through; enter Ashe (tennis interior,
  clear corridor), exit back to plaza.
- Grandstand / Louis Armstrong beside Ashe: stadium shells,
  not tan apartment slabs.
- Barclays approach/enter/exit unchanged (verified good);
  MSG, SAY HI card/key 1, identity, high-severity 0, phone
  budget unchanged.

## Commands and device/perf gate

Current reality (2026-12-26, Phase 2 + broad-category and
distinct-format fixes): `bun run test` runs the guards and
accuracy checks (guards + Phases 1-3 + venue formats; counts in
the phase reports). `tsx` is not pinned and the package
set is runtime-reviewed, so the decision is Bun-only; do not add
`npx tsx` without pinning it through the package flow.

- `bun run test` (guards + accuracy Phases 1–5 + venue formats + friendly)
- `bun run check` (tests + typecheck + audit high-severity gate)
- `bun tests/guards.check.ts`
- `bun tests/accuracy-phase1.check.ts`
- `bun tests/accuracy-phase2.check.ts`
- `bun tests/venue-formats.check.ts`
- `bun tests/accuracy-phase3.check.ts`
- `bun tests/accuracy-phase4.check.ts`
- `bun tests/accuracy-phase5.check.ts`
- `bun tools/audit-city.ts --write` (regenerates `docs/AUDIT_REPORT.md`
  + `docs/audit-worklist.csv` / `.json`)
- `bun tools/audit-city.ts --check` (high-severity ratchet)
- `bun run typecheck`

Mobile gate before any release zip: iPhone 15 Pro Max, iPhone XR,
Moto G Play, iPad 9th gen. Pane smoke first. Each phase reports
before/after `worstBuildStepMs`, worst frame, heap/memory,
loaded tiles, bench route/bookmark, and build identifier on the
same route and device class; numbers are measured, never
estimated.

## Phase 1 perf instrumentation (2026-12-29)

Measurement only; ordinary sessions must be untouched.

- No flags: no PERF overlay, no probe allocation, game plays as
  before (walk, drive, SAY HI, enter/exit Barclays / Arthur Ashe /
  Madison Square Garden / Metropolitan Museum).
- `?perf=1`: overlay updates ~1/s, Copy report puts JSON on the
  clipboard (or downloads it), Reset samples clears the window,
  Hide/Show works, phone width has no horizontal overflow.
- Each kill switch alone (`noRender`, `noUpdate`, `dpr=1.25`,
  `lens=0`, `dof=0`, `bloom=0`, `msaa=0`, `shadows=0`,
  `shadowSize=1024`, `webgpu=0`, `peds=0`, `traffic=0`, `tiles=8`,
  `weather=0`, `interiors=0`, `draw=buildings|roads|props`) starts
  the city without errors and shows in the report's flags.
- `?bench=1` routes run and download JSON; driving routes report
  wall-hit count and PASS/FAIL; Stop cancels a route and releases
  inputs (joystick/pedals/steer back to neutral).
- Phone/tablet: perf overlay is opt-in only; compact-tier budgets,
  gates and HUD unchanged with no flags.

## Ground-up perf pass (2026-12-29)

- Fast drive (Seventh Avenue past 42nd, BQE; cold and warm
  cache): zero invisible-wall hits at top speed; loading never
  stops or slows the car. Proxy crossings may occur and are
  counted/logged with the missing tile's stage; the tile still
  installs around the car without a shove into geometry.
- Bridge/elevated deck with a late tile: deck barrier behaviour
  unchanged (no driving off a deck edge into air); region edge
  still clamps; walking into unbuilt ground still guarded.
- GPS ride: route tiles prefetch ahead; cab never walls;
  arrival, fare and exit unchanged.
- Desktop sustained slow frames: governor sheds pixels in
  steps to its floor and recovers when frames allow; lens,
  shadows, load radius and look otherwise unchanged; pinned
  ?dpr= disables the lever. Phone/tablet governor, budgets and
  gates exactly as shipped.
- Perf toggles (City Guide → Controls → Perf): profiler, bench,
  noRender, noUpdate, lens, shadows, peds, traffic, WebGPU
  force-off, pixel ratio, lens MSAA, held tiles, draw layer —
  each flips live, none remembered, All/Auto restores.
- FPS pill visible by default and toggleable; `bun run test`
  and `bun run typecheck` green.
