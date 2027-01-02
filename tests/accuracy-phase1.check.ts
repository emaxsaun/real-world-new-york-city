// Phase 1 checks for the accuracy brief (docs/ACCURACY_PLAN.md):
// the three Phase 0 bugs, flipped. Walking off any roof is a real
// free-fall, every Buffalo Wild Wings is a casual sports
// bar/restaurant, and Broadway Comedy Club is a comedy club.
//
// Run: bun tests/accuracy-phase1.check.ts
//
// Falling and venue identity are pure modules (client/src/falling.ts,
// client/src/venueIdentity.ts) stepped directly. The shipped
// resolvedPlaceKind / restaurantProfile closures still live inside
// createGame, so they are extracted and evaluated with the real
// pure helpers injected — the same harness Phase 0 used, now
// asserting the fixed behavior.

import { readFileSync } from "node:fs";
import { normalizedPlaceKind } from "../client/src/game";
import {
  edgeTransition, fallDamage, fallPhysicsFor, groundedForStreet,
  isAirborne, stepFall, STEP_DOWN_MAX, type FallBody, type FallMode,
} from "../client/src/falling";
import {
  capTierForIdentity, isComedyClub, KNOWN_CHAINS, matchChain,
  resolveVenueIdentity,
} from "../client/src/venueIdentity";
import { matchBrand } from "../client/src/textures";
import { restaurantTier } from "../server/src/restaurantTier";

let checks = 0;
function check(name: string, condition: unknown): void {
  checks++;
  if (!condition) throw new Error(`FAILED: ${name}`);
  console.log(`ok - ${name}`);
}

const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");

// --- Extract the shipped venue classifiers -------------------------------

interface FixturePlace {
  id: number; name: string; kind: string; sub: string | null;
  address: string | null; brand: string | null; localName: string | null;
  traits: string[]; x: number; z: number;
}

function extract(startMarker: string, endMarker: string): string {
  const start = game.indexOf(startMarker);
  const end = game.indexOf(endMarker, start);
  if (start < 0 || end < 0) throw new Error(`extraction failed: ${startMarker}`);
  return game.slice(start, end);
}

function deType(src: string): string {
  return src
    .replaceAll(" as const", "")
    .replace("(place: Place): string", "(place)")
    .replace("(place: Place, kind: string): RestaurantProfile", "(place, kind)")
    .replace('let tier: RestaurantProfile["tier"];', "let tier;")
    .replace('const barStyle: RestaurantProfile["barStyle"] =', "const barStyle =")
    .replace("const money: Record<RestaurantProfile[\"tier\"], [number, number, number, string]> =",
      "const money =")
    .replace("const formatLabels: Partial<Record<VenueArchetype, [string, number]>> =",
      "const formatLabels =");
}

const traitValue = (place: FixturePlace, key: string) =>
  (place.traits ?? []).find((t) => t.startsWith(`${key}:`))?.slice(key.length + 1) ?? null;
const matchedFoodGrade = (_place: FixturePlace) => null;

const resolvedSrc = deType(extract(
  "const resolvedPlaceKind =",
  "  const matchedSchool =",
));
const profileSrc = deType(extract(
  "const restaurantProfile =",
  "  const buildShopInterior =",
));
// eslint-disable-next-line @typescript-eslint/no-implied-eval
const makeClassifiers = new Function(
  "normalizedPlaceKind", "matchedFoodGrade", "traitValue",
  "isComedyClub", "resolveVenueIdentity", "capTierForIdentity",
  "restaurantTier",
  `${resolvedSrc}\n${profileSrc}\nreturn { resolvedPlaceKind, restaurantProfile };`,
) as (...args: unknown[]) => {
  resolvedPlaceKind: (p: FixturePlace) => string;
  restaurantProfile: (p: FixturePlace, kind: string) => {
    tier: string; label: string; cuisineLabel: string; price: number;
    barStyle: string | null; detail: string; reservation: boolean;
    archetype: string; reasons: string[]; confidence: string;
  };
};
const { resolvedPlaceKind, restaurantProfile } = makeClassifiers(
  normalizedPlaceKind, matchedFoodGrade, traitValue,
  isComedyClub, resolveVenueIdentity, capTierForIdentity,
  restaurantTier,
);

const place = (over: Partial<FixturePlace>): FixturePlace => ({
  id: 1, name: "Place", kind: "restaurant", sub: null, address: null,
  brand: null, localName: null, traits: [], x: 0, z: 0, ...over,
});

// Stored-tile records from Phase 0 (tile key + OSM id in comments).
const buffaloWildWings = place({
  id: 6426977889, name: "Buffalo Wild Wings", kind: "restaurant",
  sub: "wings", brand: "Buffalo Wild Wings",
  traits: ["cuisine:wings", "opening_hours:Mo-Su 11:00-00:00",
    "internet_access:wlan", "brand:Buffalo Wild Wings",
    "short_name:BW3", "overture_kind:restaurant"],
  x: -76.2, z: -240.6, // tile:0,0 (Times Square)
});
const broadwayComedyClub = place({
  id: 2714986494, name: "Broadway Comedy Club", kind: "bar",
  sub: "comedy",
  traits: ["wheelchair:yes", "outdoor_seating:no",
    "indoor_seating:yes", "overture_kind:theatre"],
  x: -20.7, z: -718.8, // tile:0,-1
});

// --- Bug 2: Buffalo Wild Wings is a sports bar, everywhere --------------
{
  const kind = resolvedPlaceKind(buffaloWildWings);
  const profile = restaurantProfile(buffaloWildWings, kind);
  console.log("BWW resolved:", kind, JSON.stringify(profile));
  check("BWW: archetype is sports_bar", profile.archetype === "sports_bar");
  check("BWW: tier is bar (sports-bar room), never seated/fine dining",
    profile.tier === "bar" && profile.barStyle === "sports");
  check("BWW: label is Sports bar", profile.label === "Sports bar");
  check("BWW: reasons name the known chain",
    profile.reasons.some((r) => /Buffalo Wild Wings/.test(r)));
  check("BWW: brand still known to storefronts", matchBrand("Buffalo Wild Wings")?.id === "bww");
  // Every location: name-only, GO format, upper floor, reservation
  // trait, formal cuisine word — none may talk it into fine/upscale
  // or cloth-table seated dining.
  for (const variant of [
    place({ name: "Buffalo Wild Wings", brand: null }),
    place({ name: "Buffalo Wild Wings GO", brand: null }),
    { ...buffaloWildWings, traits: [...buffaloWildWings.traits, "reservation:yes"] },
    { ...buffaloWildWings, traits: [...buffaloWildWings.traits, "level:3"] },
    { ...buffaloWildWings, traits: [...buffaloWildWings.traits, "cuisine:french"] },
    { ...buffaloWildWings, kind: "bar" },
  ]) {
    const p = restaurantProfile(variant, resolvedPlaceKind(variant));
    check(`BWW variant "${variant.name}" (${variant.kind}, ${variant.traits.slice(-1)}): sports bar`,
      p.archetype === "sports_bar" && p.tier === "bar" && p.barStyle === "sports" &&
      p.label === "Sports bar");
  }
  // Explicit evidence is the only lift: a mapped star rating.
  const starred = { ...buffaloWildWings,
    traits: [...buffaloWildWings.traits, "stars:2"] };
  const sp = restaurantProfile(starred, "restaurant");
  check("BWW with mapped stars: explicit evidence lifts the ceiling, reasons say so",
    sp.tier === "fine" && sp.reasons.some((r) => /explicit evidence/.test(r)));
  // The sports-bar room itself: booths, normal tables, TV walls.
  check("sports-bar room: booths + tables + TV walls in source",
    game.includes("TV walls: three screens over the booths") &&
    game.includes("mostly normal tables and booths") &&
    game.includes("WINGS · BEER · SPORTS"));
}

// General guard: no known chain resolves above its known tier
// ceiling without explicit evidence, whatever weak signals the
// record has. Casual chains never reach fine/upscale; the
// upscale-ceiling rodizio/fondue chains cap at upscale.
{
  for (const chainDef of KNOWN_CHAINS) {
    const fixture = place({
      name: chainDef.name, brand: chainDef.name, kind: "restaurant",
      traits: ["reservation:yes", "level:3", "cuisine:french",
        "opening_hours:Mo-Su 17:00-23:00"],
    });
    const p = restaurantProfile(fixture, resolvedPlaceKind(fixture));
    check(`chain ${chainDef.name}: capped at ${chainDef.tierCeiling}, not above it`,
      p.tier !== "fine" &&
      (chainDef.tierCeiling === "upscale" || p.tier !== "upscale") &&
      p.archetype === chainDef.archetype && p.reasons.length > 0);
  }
  check("chain matching is word-boundary, not substring",
    matchChain("McDonaldsville Diner") === null &&
    matchChain("Buffalo Wild Wings GO")?.name === "Buffalo Wild Wings" &&
    matchChain("Some Place", "Buffalo Wild Wings")?.archetype === "sports_bar");
  // The guard does not flatten real fine/upscale independents.
  const independent = place({ name: "Maison Lumiere", traits: ["reservation:yes"] });
  check("independent with reservations still resolves upscale",
    restaurantProfile(independent, "restaurant").tier === "upscale");
  const genericSports = place({ name: "The Corner Sports Bar", kind: "restaurant" });
  const gp = restaurantProfile(genericSports, resolvedPlaceKind(genericSports));
  check("generic sports bar by name resolves to the sports-bar room",
    gp.archetype === "sports_bar" && gp.tier === "bar" && gp.barStyle === "sports");
  const generic = resolveVenueIdentity({ name: "Corner Place", kind: "restaurant" });
  check("generic venue is low-confidence with reasons",
    generic.archetype === "generic" && generic.confidence === "low" &&
    generic.reasons.length > 0);
}

// --- Bug 3: Broadway Comedy Club is a comedy club ------------------------
{
  const kind = resolvedPlaceKind(broadwayComedyClub);
  const profile = restaurantProfile(broadwayComedyClub, kind);
  console.log("BCC resolved:", kind, JSON.stringify(profile));
  check("BCC: resolved kind is comedy_club (evidence beats mapped bar)",
    kind === "comedy_club");
  check("BCC: archetype comedy_club, label Comedy club, never dive",
    profile.archetype === "comedy_club" && profile.label === "Comedy club" &&
    profile.barStyle === null);
  check("BCC: normalizedPlaceKind agrees",
    normalizedPlaceKind(broadwayComedyClub) === "comedy_club");
  // Classification must not depend on which OSM kind won.
  for (const variant of [
    { ...broadwayComedyClub, kind: "pub" },
    { ...broadwayComedyClub, kind: "theatre" },
    { ...broadwayComedyClub, kind: "nightclub", sub: null },
    place({ name: "Comedy Cellar", kind: "bar" }),
    place({ name: "The Stand", kind: "bar", sub: "comedy" }),
    place({ name: "Gotham Comedy Club", kind: "arts_centre", sub: null }),
  ]) {
    check(`comedy variant "${variant.name}" (${variant.kind}): comedy_club`,
      resolvedPlaceKind(variant) === "comedy_club");
  }
  check("a comedy bookstore is not a comedy club",
    resolvedPlaceKind(place({ name: "Comedy Books", kind: "books" })) !== "comedy_club" &&
    !isComedyClub({ name: "Comedy Books", kind: "books" }));
  // The room: stage, brick backdrop, small tables facing it, light
  // rig, bar at the back, low ceiling.
  check("comedy-club interior: stage/brick/tables/rig/back bar in source",
    game.includes("A comedy club is a showroom, not a dive bar") &&
    game.includes("brick backdrop") &&
    game.includes("Rows of small tables facing the stage") &&
    game.includes("Light rig") &&
    game.includes("Bar at the back, box office beside the door") &&
    game.includes("two-drink minimum") &&
    game.includes("comedyClub ? 4.1"));
}

// --- Bug 1: walking off any roof is a real free-fall ---------------------

interface FallResult {
  frames: number; fallSeconds: number; impact: number;
  damage: number; damageEvents: number; snapped: boolean;
  startPosY: number; landingGroundY: number; apexFeet: number;
}

function simulateEdge(
  roofY: number, landingY: number, vy = 0, inGrace = false,
): FallResult {
  const edge = edgeTransition({
    groundY: roofY, posY: 0, vy,
    surfaceY: landingY, landingY,
  });
  if (edge.kind !== "fall") {
    return { frames: 1, fallSeconds: 0, impact: 0, damage: 0,
      damageEvents: 0, snapped: edge.kind === "step",
      startPosY: edge.posY, landingGroundY: edge.groundY, apexFeet: roofY };
  }
  let body: FallBody = { groundY: edge.groundY, posY: edge.posY, vy: edge.vy };
  const startPosY = body.posY;
  let frames = 0, damage = 0, damageEvents = 0, impact = 0;
  let apexFeet = body.groundY + body.posY;
  while (frames < 60 * 30) {
    frames++;
    const stepped = stepFall(body, 1 / 60);
    body = stepped.body;
    apexFeet = Math.max(apexFeet, body.groundY + body.posY);
    if (stepped.landed) {
      impact = stepped.impact;
      damage = fallDamage(impact, inGrace);
      if (damage > 0) damageEvents++;
      break;
    }
  }
  return { frames, fallSeconds: frames / 60, impact, damage,
    damageEvents, snapped: false, startPosY,
    landingGroundY: body.groundY, apexFeet };
}

{
  // Low, mid and high roofs: every one falls under gravity with
  // the right fall time; none snaps in a frame. This is the exact
  // inversion of the Phase 0 characterization.
  for (const h of [1.5, 3.1, 4.4, 4.5, 6, 15, 40]) {
    const r = simulateEdge(h, 0);
    const expectedT = Math.sqrt(2 * h / 21);
    console.log(`roof ${h} m:`, JSON.stringify(r));
    check(`roof ${h} m: free-falls, no snap, fall time ~${expectedT.toFixed(2)} s`,
      !r.snapped && r.frames > 1 && r.startPosY === h &&
      Math.abs(r.fallSeconds - expectedT) < 0.06 &&
      r.landingGroundY === 0);
  }
  check("small drops remain safe and a storey empties health",
    simulateEdge(1.5, 0).damage === 0 && simulateEdge(3.1, 0).damage === 100);
  check("building falls are lethal at every height above a storey",
    [3.1, 6, 15, 40].every((h) => simulateEdge(h, 0).damage === 100));
  check("car roof jumps stay safe even at high impact speed",
    fallDamage(12, false, 1.8) === 0 && fallDamage(12, false, 2.6) === 0);
  check("jumping from a building still kills on a storey drop",
    fallDamage(8, false, 3.1) === 100 && fallDamage(30, false, 20) === 100);
  check("mid/high roofs take fall damage exactly once",
    simulateEdge(6, 0).damage > 0 && simulateEdge(6, 0).damageEvents === 1 &&
    simulateEdge(15, 0).damage > 40 && simulateEdge(15, 0).damageEvents === 1 &&
    simulateEdge(40, 0).damageEvents === 1);
  // Edge types: adjacent lower roof, setback part, water.
  const lowerRoof = simulateEdge(15, 9);
  check("adjacent lower roof: lands on it, not through it to the street",
    !lowerRoof.snapped && lowerRoof.landingGroundY === 9 &&
    Math.abs(lowerRoof.fallSeconds - Math.sqrt(2 * 6 / 21)) < 0.06);
  const setback = simulateEdge(40, 12);
  check("setback part: falls to the setback roof",
    setback.landingGroundY === 12 && !setback.snapped);
  const water = simulateEdge(20, -1.72);
  check("water edge: falls to the river surface",
    water.landingGroundY === -1.72 && !water.snapped && water.frames > 60);
  // Jump-off keeps upward velocity and arcs above the ledge.
  const jump = simulateEdge(15, 0, 7.4);
  check("jump-off: arc preserved, apex above the roof, longer fall",
    jump.apexFeet > 15.5 && jump.fallSeconds > simulateEdge(15, 0).fallSeconds);
  // Steps stay steps: curb and stoop tread under the threshold.
  for (const drop of [0.15, 0.4, STEP_DOWN_MAX]) {
    const edge = edgeTransition({ groundY: drop, posY: 0, vy: 0, surfaceY: 0, landingY: 0 });
    check(`drop ${drop} m: a step, not a fall`, edge.kind === "step");
  }
  check("drop just over the step threshold falls",
    edgeTransition({ groundY: STEP_DOWN_MAX + 0.01, posY: 0, vy: 0, surfaceY: 0, landingY: 0 }).kind === "fall");
  check("no landing surface: blocked, never teleported",
    edgeTransition({ groundY: 15, posY: 0, vy: 0, surfaceY: null, landingY: null }).kind === "blocked");
  // Absolute height is preserved across the re-base at every height.
  for (const h of [2, 4.5, 30]) {
    const edge = edgeTransition({ groundY: h, posY: 0.3, vy: -1, surfaceY: 0, landingY: 0 });
    check(`edge at ${h} m: absolute feet height preserved`,
      edge.kind === "fall" && Math.abs(edge.groundY + edge.posY - (h + 0.3)) < 1e-9 &&
      edge.vy === -1);
  }
}

// Modes: the falling row of the mode-by-verb matrix.
{
  const expected: Record<FallMode, string> = {
    street: "gravity", roof: "gravity", climbing: "gravity",
    "fire-escape": "gravity", "after-teleport": "gravity",
    "free-fly": "own-physics", parachute: "own-physics",
    driving: "carried", interior: "carried", transit: "carried",
    swimming: "carried", seated: "carried", flight: "carried",
  };
  for (const [mode, physics] of Object.entries(expected)) {
    check(`mode ${mode}: fall physics is ${physics}`,
      fallPhysicsFor(mode as FallMode) === physics);
  }
  // Climbing / fire escape: dismount is grounded with grace, and
  // the next edge after it falls like any roof edge.
  check("fire-escape dismount then roof edge: still a real fall",
    simulateEdge(12, 0).frames > 30 && fallDamage(20, true) === 0);
  // After a teleport: grace suppresses damage, never the fall.
  const afterTeleport = simulateEdge(15, 0, 0, true);
  check("after teleport: falls normally, grace suppresses damage only",
    !afterTeleport.snapped && afterTeleport.damage === 0 &&
    afterTeleport.fallSeconds > 1);
  // Street captures never fire mid-fall.
  check("groundedForStreet: falling feet are not grounded",
    groundedForStreet(0) && groundedForStreet(0.3) &&
    !groundedForStreet(1) && !groundedForStreet(10) &&
    isAirborne(10) && !isAirborne(0));
  check("street captures gate on airborne height in source",
    (game.match(/groundedForStreet\(pos\.y\)/g) ?? []).length >= 4 &&
    game.includes("Math.abs(car.y - (groundY + pos.y))"));
  check("camera and body follow absolute feet height in source",
    game.includes("player.root.position.set(pos.x, groundY + pos.y, pos.z)") &&
    game.includes("const target = new THREE.Vector3(pos.x, groundY + pos.y +"));
  check("no second fall-damage path remains",
    !game.includes(', "A hard fall")') && game.includes("fallDamage(impact"));
  check("edge branch preserves vy (no ledge truncation)",
    game.includes("edgeTransition({") && !game.includes("vy=Math.min(vy,0)"));
}

console.log(`accuracy-phase1.check: ${checks} checks passed`);
process.exit(0);
