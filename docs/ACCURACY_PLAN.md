# Accuracy plan — Phase 0 findings and Phases 1–4

Written 2026-12-26 from the owner's accuracy brief. Phase 0 is
reproduce, trace, and plan only: **no gameplay fixes were made**.
The evidence is `tests/accuracy-phase0.check.ts` (30 checks, run
with `bun tests/accuracy-phase0.check.ts`), which executes the
shipped venue classifiers extracted from `client/src/game.ts`
against the stored tile records, and simulates the shipped
roof-edge equations. Line numbers are as of 2026-12-26 and will
drift; function names are the stable reference.

Corrections to brief assumptions, found while tracing:

- `docs/REGRESSION_CHECKLIST.md` exists but is a short prose
  inventory. Its claim that features plug into
  `PlayerMode`/`canDo` in `client/src/playerMode.ts` is stale:
  that file and those symbols do not exist. Advertised controls
  are computed inline in `game.ts` (around line 50355: move,
  fight, jump, run, crouch). The checklist now carries a real
  mode-by-verb matrix derived from code; implementing a
  `playerMode.ts`/`canDo` module is a later-phase decision, not
  something Phase 0 smuggles in.
- The data-sources ledger is `DATA-SOURCES.md` at the repo root
  (255 lines), not `docs/DATA_SOURCES.md`. Keep the root file
  canonical; do not create a duplicate.
- There is no `test` script and `tsx` is not pinned, so
  `bun run test` and `npx tsx tests/guards.check.ts` do not work
  as the brief assumed. Current reality, verified 2026-12-26:
  `bun tests/guards.check.ts` (814 checks) and
  `bun run typecheck` (clean). Phase 1 should add a
  `test` script and decide Bun-only vs pinning `tsx`.
- Two of the three bug leads did not survive tracing in their
  original form (details below). The reports are real; the
  mechanisms are narrower and more specific than the leads.

Baseline, 2026-12-26: stored tiles in `app.db` = 837 tiles,
41,843 deduped named places, 562 distinct kinds, 10,623 places
with a `brand` field. These are stored-tile counts, not
whole-city truth. No trustworthy `worstBuildStepMs`/memory
baseline was captured this session: the audit and its probe
timed out (page main thread blocked), so Phase 1 must capture
the before numbers on the bench route before changing code.
Do not invent them here.

## Bug 1 — falling off a roof "teleports" to the ground

### Reproduction

Three distinct reproductions, in order of how directly they
match the report:

1. **Low edge (≤ 4.5 m).** Stand on a one-storey roof, awning,
   canopy, setback, first fire-escape platform, or vehicle roof
   at most 4.5 m over the street and walk off the edge. The
   player is on the street in the same frame: no fall, no fall
   time, no damage, at any height up to and including 4.5 m.
2. **Fall line inside a footprint.** Walk off a high roof so the
   fall passes through another building part's footprint — a
   setback, an L-shaped neighbour, the same building's lower
   part. Within 0.5 s (desktop) / 0.85 s (phone) the
   stuck-geometry recovery teleports the player to a street
   arrival point (`pos.y = 0`, `vy = 0`), mid-fall.
3. **Capture mid-fall.** Fall past a shop doorway facing inward,
   or into a subway-entrance footprint: the spatial-door and
   subway-entrance captures fire while airborne and put the
   player inside. Traffic can also hit the falling player,
   because the hit test compares car height to `groundY`, which
   is already the street.

A clean step off a high roof over open street **does** free-fall
today (6 m ≈ 0.77 s, 15 m ≈ 1.22 s, 40 m ≈ 1.97 s in the
simulation, with impact damage). The bug is edge-dependent, not
universal — which is why it reads as a teleport when it happens:
the same verb sometimes falls and sometimes snaps.

### Code path

- `client/src/surfaces.ts` `surfaceReachable` (line 61): a
  surface up to 4.5 m below current height counts as reachable,
  so the movement branch accepts the street directly as the new
  ground. The "Off the edge — gravity has consequences" branch
  (`game.ts` line 50888) only runs when no surface answers and
  `groundY > 4`.
- The height model is split: `groundY` is the surface the feet
  belong to, `pos.y` is height above it, absolute feet height is
  `groundY + pos.y`. The edge branch re-bases `groundY` to the
  landing surface on the edge frame and puts the whole drop in
  `pos.y`. Gravity then integrates `pos.y` at 21 m/s² and impact
  damage applies above 13 m/s.
- Because `groundY` is already street level during the fall,
  every street system gated only on `groundY < 4` treats the
  falling player as grounded: stuck recovery (`game.ts` line
  51971), spatial shop doors, subway entrances, traffic hits,
  pickups and others. None checks airborne height.
- The "below" query is `validSurface(x, z, 0)`, and roof support
  in `surfaceAt` (line 7427) requires `currentY > 4`, so an
  adjacent lower roof is never the landing surface in the
  on-foot path: the player falls through it to street level.
  (`supportBelow` does include roofs, but only for falling cars.)
- Jump-off truncates the arc: the edge branch overwrites jump
  height and `vy = Math.min(vy, 0)` kills upward velocity.
- The "A hard fall" branch in `updateGameplay`
  (`groundY < lastGroundY - 7.5`) is effectively dead for roof
  falls because `lastGroundY = groundY` runs every frame and
  `groundY` already reset at the edge. Impact velocity is the
  only fall-damage path; Phase 1 must keep damage single, not
  double.
- Leads checked and cleared: `keepOnBuiltGround` only guards
  loaded-tile bounds; fire-escape offers already refuse airborne
  players (`client/src/climb.ts`); free-fly edge hover is
  intentional and controlled; the camera follows
  `groundY + pos.y` with no snap.

One more consequence the simulation exposed: the damage gate
(impact > 13 m/s) sits at about 4.0 m, inside the 4.5 m snap
window. There is no height at which the player falls and lands
unhurt — either a one-frame snap, or damage.

### Root cause (demonstrated)

`tests/accuracy-phase0.check.ts` simulates the shipped edge
transition and gravity with the shipped `surfaceReachable`:
1.5/3.1/4.4/4.5 m snap in one frame; 6/15/40 m fall with correct
times and damage. Source assertions pin the missing airborne
gates. Root cause family: **airborne state is not represented**
— the split `groundY`/`pos.y` model plus a 4.5 m continuity
window makes low drops steps, and street systems cannot tell a
falling player from a grounded one.

## Bug 2 — Buffalo Wild Wings reads as fine dining

### Reproduction

Enter either stored Buffalo Wild Wings (Times Square tile
`tile:0,0`, OSM id 6426977889, x −76.2 z −240.6; second record
tile `tile:0,5`, OSM id 2611479030). The interior is the casual
seated-dining room: host stand with "PLEASE WAIT TO BE SEATED",
wine bottle wall, booths, carpet, "DINING ROOM" sign, cloth
tables set with plates, glasses and candles. No TVs, no sports
identity, no brand theming. It reads as a cloth-table dining
room — the reported "fine-dining interior".

### Code path and root cause (demonstrated)

The stored record is `kind: restaurant`, `sub: wings`,
`brand: "Buffalo Wild Wings"`, traits `cuisine:wings`,
`opening_hours:Mo-Su 11:00-00:00`, `internet_access:wlan`,
`short_name:BW3`, `overture_kind:restaurant`. No `stars`,
`reservation`, `level`, or `capacity`. A live check on
2026-12-26 at the Times Square position found 48 nearby DOHMH
food grades, none matching Buffalo Wild Wings, so
`matchedFoodGrade` (`game.ts` line 25681) returns null.

Executing the shipped `resolvedPlaceKind` (line 25689) and
`restaurantProfile` (line 25720) on this record gives
`kind: restaurant`, `tier: "casual"`, `label: "Seated dining"`,
`barStyle: null`, detail "Seated dining · wings". **The brief's
lead — a wrong record link pushing the chain to fine/upscale —
is not what the stored records do.** Counterfactuals in the
check script show what would: a `reservation` trait alone →
upscale, `level ≥ 3` alone → upscale, `stars ≥ 2` alone → fine.
None is present.

The actual causes, all demonstrated:

- `restaurantProfile` never reads `place.brand`. The brand is
  known — `matchBrand` in `client/src/textures.ts` already has
  a brand-true Buffalo Wild Wings storefront — but brand
  identity stops at the facade.
- The sports-bar style exists only inside tier `bar`, which
  `kind: restaurant` with this name never enters, so
  `barStyle` is null and no sports-bar room is reachable.
- The casual archetype's dressing is a cloth-table dining room
  (`buildShopInterior`, casual branch around line 26985), so
  "generic casual" reads as formal dining.

Caveat: if the owner entered a different location than the two
stored records, or live data differed at playtest time, that
exact record still needs confirming. Both stored records have
identical relevant inputs.

## Bug 3 — Broadway Comedy Club is a dive bar

### Reproduction

Enter Broadway Comedy Club (tile `tile:0,-1`, OSM id 2714986494,
x −20.7 z −718.8). The interior is a dive bar, labelled
"Dive bar · comedy".

### Code path and root cause (demonstrated)

The stored record already carries the evidence: `kind: bar`,
`sub: comedy`, traits including `overture_kind:theatre`. It is
dropped in three places:

- `resolvedPlaceKind` only lets Overture refine "broad" kinds
  (`restaurant`, `cafe`, `fast_food`, `food`, `shop`, `yes`,
  `general`, `convenience`). `bar` is not broad, so the theatre
  evidence is ignored.
- `normalizedPlaceKind` (line 991) has a theatre name rule for
  theatre/theater/playhouse but excludes `kind: bar`, and
  "comedy club" is not a trigger. `interiorKindFix` in
  `client/src/stabilize.ts` has no comedy mapping.
- `restaurantProfile` sends `kind: bar` to tier `bar`;
  `barStyle` checks arcade, karaoke, pizza bar, brewery, sports
  bar, cocktail, pub — none match — and defaults to `dive`.

There is no comedy handling anywhere in client or server
source, and no comedy-club interior archetype. Executing the
shipped classifiers gives `kind: bar`, `tier: "bar"`,
`barStyle: "dive"`, `label: "Dive bar"`. The counterfactual
`kind: theatre` resolves to theatre, which matches the stored
tile census: of 14 comedy-named places, 9 are `theatre` (get a
theatre room), 4 are `bar` and 1 is `pub` (dive/pub). Whether a
comedy club is a performance room currently depends on which
OSM kind happened to win.

## Phase 1 — fix the three bugs (one commit, then stop)

1. **Falling.** Introduce an explicit airborne/falling state
   (pure fall-step module with tests, not closure logic).
   Preserve absolute height across edge transitions; query the
   highest valid landing surface below, including lower roofs
   and decks; gate street interactions (stuck recovery, spatial
   doors, subway capture, traffic, pickups) on grounded state /
   absolute feet height, not `groundY` alone. Decide the
   step-down threshold deliberately: curbs and stairs may step,
   roof/ledge drops fall — the 4.5 m continuity window is for
   surface reachability, not instant vertical teleport. Tests:
   low/mid/high roofs, each edge type (open street, adjacent
   lower roof, setback part, water, jump-off), climbing,
   fire escape, free-fly, parachute, after teleport; no snap,
   correct fall time, damage exactly once, correct landing
   state. Flip the Phase 0 assertions in the same commit.
2. **Buffalo Wild Wings + chain guard.** Brand identity caps
   tier and selects archetype: known casual chains must not
   resolve to fine/upscale without explicit evidence, tested
   over a chain list, not just BWW. BWW resolves to a sports-bar
   archetype (TV wall, high tables, wings theming). This is the
   seed of the Phase 2 brand dictionary; keep it minimal here.
3. **Broadway Comedy Club.** Classify comedy clubs from name,
   sub, and Overture/OSM category evidence; add the comedy-club
   interior (stage, low ceiling, rows of small tables facing
   the stage, brick backdrop, light rig, bar at back).
   Preserve bar interactions where they apply: seating,
   ordering, hours, regulars, shifts/deliveries.

Acceptance: Phase 0 checks flipped to the fixed behavior,
guards and typecheck clean, regression checklist run,
before/after `worstBuildStepMs` and memory on the bench route,
hand-exercised list reported. Stop for approval.

## Phase 2 — venue identity pipeline

Canonical venue record, resolved by pure tested modules (not
the `createGame` closure — Phase 0 had to extract source text
to test the classifiers, which is the problem in miniature).
Resolution order:

1. **Curated overrides** with `source`, `verifiedOn`,
   `confidence`, notes. Start with the owner's three, then
   most-visited venues.
2. **Brand dictionary**: brand → archetype and tier ceiling,
   seeded from a verified chain list, using OSM `brand` /
   `brand:wikidata` where present (note: `brand:wikidata` is
   not in the current trait allowlist in `osmTraits`,
   `server/src/actions.ts` line 2211 — check and add if
   needed; a tile-data change means a `TILE_VERSION` bump,
   currently 25).
3. **Structured open data** merged by address/BBL with explicit
   match scoring and a minimum confidence; weak links logged
   and discarded: OSM tags, Overture categories (today
   `enrichWithOverture`, line 2013, already scores matches, but
   the client then ignores Overture kind for non-broad kinds —
   the Broadway Comedy Club failure), DOHMH inspections, NYC
   SLA liquor licenses, DCWP legally operating businesses,
   PLUTO land use, Wikidata/Wikimedia Commons for notable
   venues. Evaluate Foursquare Open Source Places; adopt only
   if license and size fit, otherwise record why not in root
   `DATA-SOURCES.md`.
4. **Name/keyword heuristics** as fallback (today's logic,
   demoted).
5. **Category default**, marked `confidence: low`, shown as
   generic.

Every resolved venue carries
`{ archetype, tier, sources[], confidence, reasons[] }`, with
`reasons[]` logged so any decision can be explained after the
fact. Interior archetypes become data-driven templates over
reusable room parts (stage, bar, booths, host stand, counter,
shelving, seating clusters, kitchen pass, TV walls, fitting
rooms); migrate existing interiors without changing their look
first (golden layout tests), then add in priority order:
comedy club, sports bar, theater/concert hall, music venue,
karaoke bar, museum gallery, hotel lobby, gym, barber/salon,
bookstore, department store, pharmacy, most common chains.
Preserve seating, ordering, shifts, deliveries, hours,
regulars throughout.

Acceptance: BWW → sports bar, Broadway Comedy Club → comedy
club, chain tier-ceiling test passes, `reasons[]` present for
every resolved venue, phone memory/build time within budget.

## Phase 3 — city staples

Current state, traced 2026-12-26: AMNH has a hand-built anchor
(`client/src/structures.ts` `LANDMARK_ANCHORS`, id `amnh`) and
exterior work around `game.ts` line 11796 (Rose Center glass
cube/sphere, stone towers, central pavilion roof) plus a
landmark interior door — it is verification against references
and correcting the Central Park West front/entrances, not
starting from zero. The Guggenheim is in the landmark wish
list (around line 2421) but has no dedicated model code; treat
as generic until proven otherwise. Central Park is landscape
and paths only: no perimeter wall or entrance system, and the
server tile query does not fetch `barrier=wall` or
`entrance=*` at all, so the enclosure needs a data pipeline
change (and a `TILE_VERSION` decision) plus instanced wall
segments, named gates, tile disposal, and phone caps.

Tiers, with the §10 default of about 100 Tier 1 landmarks
first:

- **Tier 1 icons**: hand-authored/recipe-driven, reference
  sheet per landmark in `docs/landmarks/` (3–6 Wikimedia
  Commons photos with attribution, defining facts, facade/
  massing recipe, entrances, interior plan if enterable),
  side-by-side benchmark screenshots. Start: AMNH, Guggenheim,
  Met, Empire State, Chrysler, Grand Central, Flatiron, major
  bridges/stations, Lincoln Center, Carnegie Hall, MSG,
  stadiums, big churches, major libraries, owner feature-list
  venues. Verify architectural details against photos/sources;
  do not rely on memory.
- **Tier 2 notable**: LPC designations by BBL, Wikidata, FISP,
  Commons evidence choosing style/material/era/signature
  features.
- **Tier 3**: existing data-driven facade pipeline.
- **Parks**: reusable park enclosure (perimeter wall, named
  gates/entrances, paths, boundary treatment) from OSM and NYC
  Parks data, built for Central Park and reused by other large
  parks.

Acceptance: Tier 1 reference sheets and benchmark comparisons,
Central Park enclosure reused elsewhere, memory budget held.

## Phase 4 — citywide audit + report-a-problem

Offline `tools/audit-city.ts` sweeping stored tiles, no
network: coverage by resolution source/confidence,
low-confidence defaults, count by archetype, unmapped/unknown
categories; consistency rules as pure tested checks (chains
above known tier; venue-word names mismatched to archetype —
comedy, theatre, museum, church, hospital, bank; fine/upscale
without corroborating evidence; low-score record links;
landmark buildings without curated entry; Tier 1 landmarks
missing reference sheet/entrance; parks without enclosure;
doors opening to the wrong building). Ranked CSV/JSON worklist
by foot-traffic proxies (landmark/transit proximity, density),
summary in `docs/AUDIT_REPORT.md`, CI gate: high-severity flag
count may only go down. Phase 0 stored-tile baselines to seed
it: 562 kinds; name/kind mismatches already visible (comedy
14 places split theatre/bar/pub; "hospital" 87 places of which
34 veterinary; "sports bar" 17 places including a stripclub
and a hairdresser); trait presence is thin (`stars` on 9
places, `reservation` on 770, `level` on 3,477).

Player feedback loop: in-game "Report a problem with this
place" near/inside a venue, family-friendly wording, visible
to everyone (§10 default), recording place id, resolved
archetype, `reasons[]`, optional short text, player position;
small server table with rate limits, validation, size limits,
no personal data; admin CSV export; reports folded into the
audit worklist. No such table/action exists today (schema is
`world_snapshots`, `discoveries`, `player_progress`).

## Process and non-negotiables (every phase)

- Nothing that works today stops working; run
  `docs/REGRESSION_CHECKLIST.md` (now with the mode-by-verb
  matrix) every phase.
- Pure logic in pure modules with tests; typecheck clean;
  guards plus Phase 0 checks (flipped as fixes land) green.
- Phones are the budget: tile caps, texture budgets, disposal
  rules, no per-frame allocations; report `worstBuildStepMs`
  and memory before/after on a repeatable bench route.
- Saves, tiles, caches additive; bump `TILE_VERSION` only when
  tile data changes; keep stale-tile fallback, pull-slot cap,
  retry back-off.
- Data honesty: curated facts carry `source`, `verifiedOn`,
  `confidence`; unverified stays labelled unverified.
- Open/properly licensed data only; no Google/Yelp scraping;
  record sources in root `DATA-SOURCES.md`.
- Ask before cutting any visible feature or behavior.
- One focused commit per phase; stop and wait for approval.
  Phase order: bugs, venue pipeline, city staples, audit.


## Phase 1 outcome (2026-12-26)

Implemented, stopping for owner approval before Phase 2.

1. **Falling** (`client/src/falling.ts`, pure): a drop deeper
   than 0.55 m is a fall at every height; edge transitions
   preserve absolute feet height and vertical velocity (jump-off
   arcs survive the ledge); the landing surface is the highest
   real surface below the feet (lower roof/setback/deck/street/
   water via `supportBelow`), so falls land on setbacks instead
   of through them and end swimming in the river. Street
   captures (spatial doors, subway entrances, stuck recovery,
   pickups) gate on airborne height, traffic hits compare
   against absolute feet height, the idle surface re-solve can
   no longer snap a standing player off a low roof, and the dead
   "A hard fall" second damage path is removed so impact damage
   lands exactly once. Climb/fire-escape dismounts and teleport
   arrivals stay grounded with grace; free-fly and parachute
   keep their own descent. Mode-by-verb matrix updated in
   `docs/REGRESSION_CHECKLIST.md`.
2. **Buffalo Wild Wings + chain guard**
   (`client/src/venueIdentity.ts`, pure): brand identity reaches
   classification. Buffalo Wild Wings — verified as an American
   casual-dining restaurant and sports-bar franchise
   (https://en.wikipedia.org/wiki/Buffalo_Wild_Wings, checked
   2026-12-26) — resolves to a sports-bar archetype at every
   location: booths, normal tables, TV walls, bar, wings
   signage; never cloth-table seated dining. The general guard:
   ~55 known casual/fast/cafe chains carry an archetype and tier
   ceiling with source/verifiedOn/confidence, and none resolves
   to fine/upscale on weak signals (reservation, upper floor,
   formal cuisine); only explicit evidence (a mapped star
   rating) lifts the ceiling, with `reasons[]` saying so.
   Independent fine/upscale venues are unaffected.
3. **Broadway Comedy Club**: comedy evidence (name, sub
   "comedy", Overture theatre kind) classifies `comedy_club`
   regardless of which OSM kind won, and the room is a real
   showroom: low ceiling (4.1 m), stage with brick backdrop and
   mic, rows of small tables facing the stage, light rig, bar
   at the back, box office with the two-drink minimum, framed
   headshots. Verified as a stand-up showroom venue against its
   own site (http://www.broadwaycomedyclub.com/, checked
   2026-12-26). Seating/ordering/bar verbs ride the existing
   restaurant profile, so shifts, deliveries, hours and
   regulars keep working.

Tests: `tests/accuracy-phase1.check.ts` (129 checks: low/mid/
high roofs, every edge type, jump-off, step threshold, mode
matrix, BWW variants, the full chain list, comedy variants,
source gates) plus guards (814) and typecheck clean;
`bun run test` runs both suites (Bun-only; `tsx` unpinned).
Phone budget: no per-frame allocations added — the fall check
is O(1) except `supportBelow` on the edge frame itself, and the
new rooms build only on entry within the existing interior
budget. `worstBuildStepMs`/memory before/after could not be
captured: the audit/bench route timed out again this session
(180 s, browser never exited — the same pre-existing heavy-load
failure as Phase 0, before any Phase 1 code). Numbers are not
invented here; capture on the bench route / owner device.

## Phase 2 outcome (2026-12-26)

Implemented, stopping for owner approval before Phase 3. Owner
verified Phase 1's three fixes on device 2026-12-26; none
regressed (Phase 1 suite green, now 161 checks as the chain
dictionary grew).

**Canonical venue record + resolution order** (pure modules,
shared by server tile enrichment and client room choice):
`server/src/venueData.ts` (curated overrides + brand
dictionary as data), `server/src/venueIdentity.ts` (resolver,
match scoring), `server/src/venueSources.ts` (SLA/DCWP/Wikidata
fetch + scored merge), `client/src/interiorArchetypes.ts`
(templates as data + reusable room parts). The client
re-exports the resolver from `client/src/venueIdentity.ts`.

1. **Curated overrides** win over everything, keyed by OSM id
   or name+address (address must corroborate; a same-named
   venue across town never inherits). Seeded with the owner's
   venues (both stored Buffalo Wild Wings, Broadway Comedy
   Club) then the most-visited quick-jump venues (Apollo,
   AMNH, Hayden Planetarium, MSG, Yankee Stadium, Citi Field,
   Empire State Building). Every entry carries type/subtype,
   archetype, notes, source, verifiedOn, confidence.
2. **Brand dictionary**: 92 chains, brand → archetype + tier
   ceiling, matched by `brand:wikidata` first (now in the tile
   trait allowlist), then brand, then word-boundary name prefix
   for distinctive names only ("Buffalo Wild Wings GO",
   "AMC Empire 25" match; "Target Practice",
   "McDonaldsville Diner" do not). Phase 2 adds pharmacy,
   department/big-box, bookstore, gym, barber/salon,
   supermarket, cinema and retail chains, with Wikidata QIDs
   verified 2026-12-26 where recorded. No chain resolves above
   its ceiling on weak signals (reservation, upper floor,
   formal cuisine, dinner-only hours); explicit mapped stars
   lift it, with the reason recorded.
3. **Structured open data**, merged by address/BBL with
   explicit scoring (`scoreVenueMatch`, minimum 0.62, tenant
   proof required: address/BBL prove the lot, not the tenant —
   a same-address different-tenant record is rejected). Weak
   links are discarded and the discard is recorded in
   `reasons[]`; tile pulls log matched/discarded counts.
   Sources riding the tile (TILE_VERSION 26): OSM tags
   (incl. `brand:wikidata`, `wikidata`), Overture categories
   with their match score (weak Overture evidence no longer
   refines a kind), NY SLA liquor-license class (data.ny.gov
   `9s3h-dpkz`: restaurant/tavern/club/hotel/legitimate
   theatre/cabaret/drug store…), DCWP legally operating
   businesses (NYC Open Data `w7w3-xahh`, active licenses,
   regulated categories), PLUTO class/land use/BBL on places
   standing inside the matched footprint (lot-level: only
   class J theatre / H hotel speak), Wikidata instance-of for
   notable venues. DOHMH cuisine/grade now carries
   address/BBL and merges through the same scored match
   instead of name tokens alone. All feeds are bounded,
   fail-soft, and degrade the tile for re-pull rather than
   holding the street closed. Privacy: SLA legal name/license
   id, DCWP phone/license number, DOHMH phone and PLUTO owner
   are never selected.
   **Foursquare Open Source Places: evaluated, not adopted.**
   License is permissive (Apache 2.0, commercial use), but
   access is gated, the global dataset is far larger than this
   server/tile pipeline can refresh, and Overture Places
   already carries overlapping POI coverage. Recorded in root
   `DATA-SOURCES.md`.
4. **Name/keyword heuristics** are the fallback (karaoke,
   music venue, concert hall, museum, hotel, gym, barber,
   bookstore, department store, pharmacy, sports bar, comedy
   club). A generic OSM kind no longer outranks a venue that
   names its own specific type ("Blue Note Jazz Club" is a
   music venue, not a generic bar); a comedy bookstore is not
   a comedy club.
5. **Category default** is `archetype: generic`,
   `confidence: low`, and shown as "generic category match".

Every resolved venue carries
`{ archetype, tier, sources[], confidence, reasons[] }` plus
stage/template; reasons are logged on interior entry
(`[venue] …`) and stored on the room group for explanation.

**Interior archetypes are data-driven**: 23 templates as data
over reusable room parts (stage, bar, booths, host stand,
counter, shelving, seating clusters, kitchen pass, TV walls,
fitting rooms, box office, reception, display, private
rooms, acoustic shell, speaker stacks, gallery benches,
lockers, concierge, waiting bench, pharmacy counter, staff
picks), one builder per part kind with colliders/seats.
Existing interiors were migrated without changing their look:
template plans are golden-snapshot-tested (sha256 over all 23
plans at standard dimensions), identity-evidence traits are
excluded from the room seed so enrichment never redecorates a
room, and the separating parts draw additively over migrated
rooms (department-store fitting rooms, pharmacy counter,
karaoke private rooms, concert-hall acoustic shell, museum
gallery benches, gym lockers, hotel concierge, barber waiting
bench, bookstore staff picks). The one new room is the
**music venue** (stage, backline, speaker stacks, side bar,
high tables, tickets), previously collapsed into the DJ
nightclub. Comedy club and sports bar rooms are unchanged
from owner-verified Phase 1. Seating, ordering, shifts,
deliveries, hours and regulars ride the existing systems;
legacy room kinds are preserved where downstream systems key
on them (karaoke → bar kind, music venue → nightclub kind,
concert hall → theatre kind).

Tests: `tests/accuracy-phase2.check.ts` (756 checks: curated
overrides incl. wrong-address rejection, every chain's
archetype + tier ceiling under weak signals + explicit-star
lift, `brand:wikidata`, word-boundary matching, match
scoring incl. same-address/wrong-tenant rejection and
lot-level PLUTO, every structured source mapping, weak-link
discards, heuristics, generic-low default, canonical-record
sweep, template/golden snapshot, source enrichment, shipped
wiring) plus guards (814), Phase 1 (167), venue formats (61) and typecheck clean.
`bun run test` runs all three suites.

**Owner-retest regression, fixed 2026-12-26 (Phase 3 not
started):** karaoke places and concert halls the owner knows
became generic nightclubs, which the live Render/Fly build does
not do. Demonstrated cause: Overture's category for karaoke
bars, concert halls and music halls alike is the broad
"nightclub" (sub "music") — 44 of its 53 karaoke-named records
and nearly every concert hall in the shipped extract (Merkin,
Kaufmann, Lefrak, Radio City, Music Hall of Williamsburg).
Phase 2 began carrying that category as scored structured
evidence for every place, and the resolver chose the deciding
evidence by match score alone, so the broad category (exact-name
match ~0.95) outranked the specific identity (OSM subtype at
0.85, or the name heuristic, which only outranked OSM-kind
evidence). Fix, class-wide with no name special-cases:
archetype specificity decides before match score (comedy /
karaoke / concert hall > music venue / sports bar > theatre /
cinema > broad categories), a specific name/subtype heuristic
outranks a broad structured verdict from any source, karaoke
evidence accepts a nightlife category context, and a Wikidata
nightclub instance stays a nightclub instead of becoming a
music venue. A nightclub with no specific evidence still
resolves as a nightclub. 32 regression checks cover the actual
evidence shapes plus the owner-verified rooms (BWW, Broadway
Comedy Club, CVS, Barnes & Noble, Target, Planet Fitness; roof
free-fall stays gated by Phase 1).

**Distinct-format restaurants + audit seed (owner Koreatown
follow-up, 2026-12-26; Phase 3 still not started):** Korean BBQ
came up as generic seated dining — the BWW class again, format
identity with no archetype to land in, and cuisine evidence that
did not reliably reach the room. Eleven format archetypes now
resolve from cuisine/name/category evidence citywide
(`server/src/restaurantFormats.ts`, pure and tested): Korean BBQ
(tabletop grills, vents, banchan, shared plates), Japanese
BBQ/yakiniku, hot pot, teppanyaki, dim sum, buffet,
conveyor-belt sushi, sushi bar, ramen counter, American BBQ and
diner, plus format chains whose names carry no format word
(Gyu-Kaku, Benihana, Haidilao, Din Tai Fung, Gen, Kura). Korean
cuisine alone is not guessed into BBQ. The offline audit
(`tools/audit-city.ts`, pure logic in `server/src/venueAudit.ts`)
sweeps the shipped Overture extract (134,277 places) through the
same resolver, flags generic-seated mismatches and candidate
patterns, ranks them by places affected and groups them by
neighborhood into `docs/AUDIT_REPORT.md` for owner review.
Baseline 2026-12-26: every archetyped format resolves clean
(Korean BBQ 42/42, hot pot 69/69, dim sum 220/220, yakiniku
16/16, teppanyaki 31/31, buffet 80/80, conveyor 4/4, American
BBQ 305/305, sushi 1,078/1,078, ramen 281/281, diner 545/545);
1,826 candidate flags remain for owner decision, ranked:
taqueria/taco counter 683, Korean cuisine with no BBQ evidence
409 (Flushing 77, Koreatown 77, Fort Lee 50), steakhouse 317,
fried chicken/wings 274, poke 79, izakaya 19, food hall 15,
seafood boil 10, skewer/yakitori 10, churrascaria 8, fondue 2.
Stored-tile/OSM/DOHMH sweeping and the report-a-problem loop
remain Phase 4.

Phone budget: identity resolution never runs per frame.
Tile-load kind normalization is lightweight map lookups
(measured 5.3 ms per synthetic 500-place tile in Bun, after
indexing chain prefixes by first token); full resolution runs
on profile/interior entry (measured ~26 µs/venue), template
planning ~0.7 µs. New source data rides tile traits (cap
18 → 24, existing traits first). `worstBuildStepMs`/memory
before/after still could not be captured on the audit/bench
route (pre-existing heavy-load timeout, Phases 0–1); numbers
above are synthetic proxies, labelled as such, and the device
gate in `docs/REGRESSION_CHECKLIST.md` still stands.

**Audit clusters archetyped + Phase 3 started (owner request,
2026-12-26):** Slice A added ten archetypes with template rooms
and separating parts — taqueria (taco counter/trompo), steakhouse
(dry-aging case, booths), fried chicken (fryer counter), poke
(chilled line), izakaya (counter, lanterns, noren), food hall
(stalls, shared tables), seafood boil (paper tables, boil bags,
bibs), skewer grill (charcoal counter), churrascaria (rodizio
station, passador), fondue (fondue-pot tables) — resolved from
cuisine/name/category evidence citywide in
`server/src/restaurantFormats.ts`, with format tier ceilings
(steakhouse/churrascaria/fondue/izakaya may be upscale; poke caps
fast; known chains Bonchon/bb.q/Pelicana, Fogo de Chao, Texas de
Brazil, Melting Pot, Pokeworks, BCD Tofu House verified and
capped). Korean cuisine is still never guessed into BBQ: galbi,
spaced B B Q, pocha, mandoo, Korean noodle, tofu house and Korean
chicken resolve from their own evidence; the rest stay generic
with the reason recorded. Audit re-run 2026-12-26: **1,826 → 331
flagged** of 134,277 places; every archetyped pattern resolves
clean (taqueria 802/802, fried chicken 595/595, steakhouse
325/325, poke 92/92, izakaya 29/29, food hall 21/21, skewer
16/16, seafood boil 10/10, churrascaria 9/9, fondue 2/2, Korean
BBQ 48/48). All 331 remaining flags are Korean cuisine with no
BBQ evidence (Koreatown 64, Flushing 63, Fort Lee 42) — honestly
unresolved, listed in `docs/AUDIT_REPORT.md`; DOHMH cuisine detail
can still resolve some live that the offline Overture-only audit
cannot see.

Slice B (Phase 3 start, not the whole tier): 24 Tier 1 reference
sheets in `docs/landmarks/` (AMNH, Guggenheim, Met, Empire State,
Chrysler, Grand Central, Flatiron, Brooklyn/GW bridges, Lincoln
Center, Carnegie Hall, MSG, Yankee Stadium, Citi Field, St.
Patrick's, St. John the Divine, Trinity, NYPL Schwarzman, BPL
Central, Moynihan, One WTC, Statue of Liberty, Central Park,
Prospect Park), each with 3-6 Commons photos + attribution,
defining facts from Wikipedia/Wikidata read 2026-12-26, entrances
and game recipe; ~76 Tier 1 sheets remain toward ~100. AMNH
Theodore Roosevelt Memorial portico (grand stair, terrace,
columns, arch, banners) built at the Central Park West door;
Guggenheim Wright spiral rotunda + annex anchor model replaces
the generic slab. Tier 2: pure `client/src/landmarkTiers.ts`
classifies Tier 1/2/3 from LPC-by-BBL, PLUTO historic, FISP and
Commons/Wikidata evidence with reasons; designated/historic
buildings with no material evidence can no longer be dressed as
modern glass/panel slabs by context alone (designated glass with
real evidence keeps its glass). Parks: tile v27 carries mapped
OSM barriers (barrier=wall/fence/hedge/retaining_wall) and
gates/named entrances; pure `client/src/parkEnclosure.ts` plans
segments with passable gate gaps under a phone cap (700 segments,
stone first), rendered instanced inside the tile group with
colliders exactly where segments stand and named-gate posts/signs
— one reusable feature for Central Park, Prospect Park and every
mapped park. NYC Parks Properties (`enfh-gkve`) corroborates park
identity/boundary; geometry is OSM. No mapped barrier, no wall.
Benchmark screenshots and worstBuildStepMs/memory still depend on
the audit/bench load; report plainly when it times out. Phase 4
not started; owner gate stands.

## Phase 4 outcome (2026-12-26)

Citywide audit + player feedback loop, built and stopped at
the owner gate.

- **Offline audit** (`tools/audit-city.ts`, pure logic in
  `server/src/cityAudit.ts`, no network): sweeps every stored
  tile plus the shipped Overture extract. First sweep:
  870 tiles (v25 708, v27 62, v26 49, v24 36, v28 11, v22 4;
  legacy `times-square` snapshot excluded), 43,683 places,
  300,622 buildings. Coverage: default 28,487 / structured
  12,040 / brand 1,665 / heuristic 1,484 / curated 7;
  low-confidence category defaults 65.2% of all places,
  51.8% of enterable places; 570 distinct kinds; unmapped
  enterable categories are ice_cream (205) and confectionery
  (55). The store is mostly pre-v26 tiles, so this is a census
  of visited tiles at their pull recipe, not whole-city truth;
  the report says so, and that the offline sweep has no live
  DOHMH grade.
- **Consistency rules** (pure, tested): chains above tier
  (3 — Pokeworks seating casual), venue-word/kind mismatch
  (112 high — churches/banks/schools spoken for by lot-level
  PLUTO hotel/theatre evidence, libraries resolving to bar,
  karaoke_box unmapped), fine/upscale on weak evidence only
  (379, mostly the reservation trait), low-score links carried
  in tiles (62), landmark buildings without a curated entry
  (984), Tier 1 missing reference sheet (130 of 150 hunt
  places; 24 sheets, 20 hunt places covered) or entrance
  (2 cathedrals not in stored tiles, unverifiable offline),
  parks without enclosure (4 in current v28 tiles; 926 named
  parks seen only in pre-barrier tiles, not flagged), doors
  with no host building within 25 m (31 high), generic-seated
  format candidates (559: pizza 461, Korean-no-evidence 98 in
  stored tiles; Overture appendix keeps the full 331 Korean
  list), unmapped categories (2 clusters), duplicate places.
  Ranked worklist with foot-traffic proxies (transit proximity,
  tile density, landmark presence, building height, player
  reports): `docs/audit-worklist.csv` / `.json`; summary in
  `docs/AUDIT_REPORT.md`. Flags are a review list — no venue
  cluster was silently "fixed" in this phase.
- **CI gate**: high-severity baseline recorded in
  `docs/audit-baseline.json` (stored tiles 146, Overture
  extract 0); `bun tools/audit-city.ts --check` fails if
  either rises. `bun run check` = tests + typecheck + audit
  gate; CI runs it (no database in CI, so the stored-tile
  corpus reports "not swept" and the Overture corpus gates).
  Re-baselining is a reviewed act (`--write-baseline`), never
  automatic. `test`/`check` scripts restored to package.json
  (the checklist claimed `bun run test`; the file had none,
  and CI's `bun run check` would have failed).
- **Player feedback**: "Report a problem with this place" in
  the pause sheet when near (≤60 m front) or inside a venue,
  family-friendly wording, five categories, optional 280-char
  note. Records place id, name, kind, resolved archetype +
  reasons[], category, note, player and place positions in
  game metres — no name, account or device. Server table
  `place_reports` (migration 0004, additive), Zod limits,
  sanitize, rate limits (6/hour/place, 180/hour global, exact
  duplicates inside 10 minutes count once) with friendly
  refusals. Admin CSV export: owner-only `exportPlaceReports`
  action, plus `bun tools/audit-city.ts --reports-csv` for the
  standalone host. Reports fold into the worklist as
  high-severity `player_report` flags.
- **Extractions, behavior unchanged**: restaurant tier
  equations to `server/src/restaurantTier.ts` (game profile
  and audit judge the same tier), landmark hunt list to
  `client/src/landmarkWishes.ts`. HUD report target resolves
  once per place and caches; no per-frame work added; the
  audit is offline. worstBuildStepMs/memory not captured this
  phase (audit capture limits as before) — owner device is
  the visual/perf gate.
- Tests: `tests/accuracy-phase4.check.ts` (53 checks); full
  suite 2,177 checks, typecheck clean, audit gate green.
  Owner-verified list regression-gated (BWW, Broadway Comedy
  Club, karaoke, concert halls, KBBQ/formats, CVS, Barnes &
  Noble, Target, Planet Fitness in-suite; AMNH/Guggenheim/
  park walls/roof fall in Phase 3 suite). Stop before any
  next phase; the ranked worklist is the owner's review list.
