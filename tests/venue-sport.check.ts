// Venue sport class checks (owner 2026-12-28): Barclays and
// Arthur Ashe opened as the same small generic basketball
// room, and both exteriors read as generic slabs — Barclays a
// dark office block, Ashe a red-brick apartment house. The
// fix is by class: sport classification shared by room,
// exterior shell and audit; Barclays weathered-steel/oculus
// shell and Nets bowl at MSG scale; Ashe octagonal stadium
// shell with ramps/roof/President's Entry and a tennis bowl.
//
// Run: bun tests/venue-sport.check.ts
import { readFileSync } from "node:fs";
import {
  classifyVenueSport, venueExteriorRecipe, venueSportMismatch,
} from "../server/src/venueSport";
import { resolveVenue } from "../server/src/venueIdentity";
import {
  findInteriorEntry, interiorClearance,
} from "../client/src/interiorEntry";

let checks = 0;
function check(name: string, condition: boolean) {
  checks++;
  if (!condition) throw new Error(`FAILED: ${name}`);
}
const game = readFileSync("client/src/game.ts", "utf8");
const textures = readFileSync("client/src/textures.ts", "utf8");
const structures = readFileSync("client/src/structures.ts", "utf8");
const audit = readFileSync("server/src/cityAudit.ts", "utf8");

// --- Sport classification -------------------------------------------
check("sport: Barclays is basketball",
  classifyVenueSport({ name: "Barclays Center", kind: "stadium",
    subtype: "arena" }) === "basketball");
check("sport: MSG is basketball",
  classifyVenueSport({ name: "Madison Square Garden",
    kind: "stadium", subtype: "arena" }) === "basketball");
check("sport: Arthur Ashe is tennis, never basketball",
  classifyVenueSport({ name: "Arthur Ashe Stadium", kind: "stadium",
    subtype: "tennis stadium", traits: ["sport:tennis"] }) === "tennis");
check("sport: Louis Armstrong is tennis",
  classifyVenueSport({ name: "Louis Armstrong Stadium",
    kind: "stadium", traits: ["sport:tennis"] }) === "tennis");
check("sport: Yankee Stadium is baseball",
  classifyVenueSport({ name: "Yankee Stadium", kind: "stadium",
    subtype: "ballpark" }) === "baseball");
check("sport: Citi Field is baseball",
  classifyVenueSport({ name: "Citi Field", kind: "stadium",
    subtype: "ballpark" }) === "baseball");
check("sport: mapped tennis trait classifies by class",
  classifyVenueSport({ name: "Example Stadium", kind: "stadium",
    traits: ["sport:tennis"] }) === "tennis");
check("sport: mapped baseball trait classifies by class",
  classifyVenueSport({ name: "Example Field", kind: "stadium",
    traits: ["sport:baseball"] }) === "baseball");
check("sport: tennis stadium name classifies by class",
  classifyVenueSport({ name: "Riverside Tennis Stadium",
    kind: "stadium" }) === "tennis");
check("sport: arena subtype is the basketball bowl class",
  classifyVenueSport({ name: "Example Arena", kind: "arena",
    subtype: "arena" }) === "basketball");
check("sport: bare stadium stays neutral, no invented court",
  classifyVenueSport({ name: "Icahn Stadium", kind: "stadium" })
    === "arena");
check("sport: a tennis shop is not a tennis stadium",
  classifyVenueSport({ name: "Tennis Warehouse", kind: "shop" })
    === "arena");

// --- Exterior recipes -------------------------------------------------
check("exterior: Barclays gets its own shell",
  venueExteriorRecipe({ name: "Barclays Center", kind: "civic",
    use: "stadium", area: 18000 }) === "barclays");
check("exterior: Arthur Ashe gets its own shell",
  venueExteriorRecipe({ name: "Arthur Ashe Stadium",
    kind: "stadium", area: 30000 }) === "arthur-ashe");
check("exterior: generic tennis stadium shell by class",
  venueExteriorRecipe({ name: "Louis Armstrong Stadium",
    kind: "stadium", area: 12000 }) === "tennis-stadium");
check("exterior: generic arena shell by class",
  venueExteriorRecipe({ name: "Example Arena", kind: "arena",
    area: 9000 }) === "basketball-arena");
check("exterior: generic ballpark shell by class",
  venueExteriorRecipe({ name: "Example Ballpark", kind: "stadium",
    area: 20000 }) === "ballpark");
check("exterior: ordinary building keeps generic facade",
  venueExteriorRecipe({ name: "Example Apartments",
    kind: "apartments", area: 2000 }) === null);
check("exterior: small stadium-named booth keeps its walls",
  venueExteriorRecipe({ name: "Stadium Tickets", kind: "stadium",
    area: 120 }) === null);
check("exterior: mapped grandstand gets a stadium shell, not a slab",
  venueExteriorRecipe({ name: null, kind: "grandstand",
    area: 1010 }) === "stadium" &&
  venueExteriorRecipe({ name: null, kind: "grandstand",
    area: 537 }) === "stadium" &&
  venueExteriorRecipe({ name: null, kind: "grandstand",
    area: 178 }) === null);

// --- Audit mismatch ---------------------------------------------------
check("audit: tennis resolving to arena subtype mismatches",
  venueSportMismatch({ name: "Arthur Ashe Stadium", kind: "stadium",
    resolvedSubtype: "arena" })?.expected === "tennis");
check("audit: Ashe tennis subtype agrees",
  venueSportMismatch({ name: "Arthur Ashe Stadium", kind: "stadium",
    resolvedSubtype: "tennis stadium" }) === null);
check("audit: Barclays arena subtype agrees",
  venueSportMismatch({ name: "Barclays Center", kind: "stadium",
    resolvedSubtype: "arena" }) === null);
check("audit: ballpark resolving to arena mismatches",
  venueSportMismatch({ name: "Yankee Stadium", kind: "stadium",
    resolvedSubtype: "arena" })?.expected === "baseball");
check("audit: sweep is high severity in shipped code",
  audit.includes('rule: "arena_sport_mismatch", severity: "high"') &&
  audit.includes('rule: "arena_as_store", severity: "high"'));

// --- Curated identity still resolves -----------------------------------
for (const [name, address] of [
  ["Barclays Center", "620 Atlantic Avenue"],
  ["Arthur Ashe Stadium", "122-02 Roosevelt Avenue"],
  ["Madison Square Garden", "4 Pennsylvania Plaza"],
  ["Yankee Stadium", "1 East 161st Street"],
  ["Citi Field", "41 Seaver Way"],
] as [string, string][]) {
  const r = resolveVenue({ name, address, kind: "stadium" });
  check(`identity: ${name} curated arena`, r.archetype === "arena");
}

// --- Shipped wiring: interiors ----------------------------------------
check("interior: arena room at Garden scale",
  game.includes("arenaLike ? 84") && game.includes("arenaLike ? 64") &&
  game.includes("arenaLike ? 22"));
check("interior: sport decides the playing surface",
  game.includes('venueSport === "tennis"') &&
  game.includes('venueSport === "baseball"') &&
  game.includes('venueSport === "basketball"'));
check("interior: Barclays Nets court and oculus concourse",
  game.includes('basketballCourtTexture(isBarclays ? "nets" : "neutral")') &&
  game.includes("OCULUS · MAIN CONCOURSE") &&
  game.includes("NETS STORE") &&
  game.includes("BROOKLYN NETS · NEW YORK LIBERTY"));
check("interior: Ashe tennis court, net, umpire, roof, plaque",
  game.includes("tennisCourtTexture()") &&
  game.includes("PRESSURE IS A PRIVILEGE") &&
  game.includes("PRESIDENT'S ENTRY") &&
  game.includes("player bench"));
check("interior: basketball behavior only on basketball courts",
  game.includes("g.userData.court = {") &&
  game.indexOf("g.userData.court = {") >
    game.indexOf('if (venueSport === "basketball")'));
check("textures: Nets, neutral, Garden and tennis variants",
  textures.includes('"nets"') && textures.includes('"neutral"') &&
  textures.includes("tennisCourtTexture") &&
  textures.includes("BARCLAYS CENTER  ·  BROOKLYN NETS") &&
  textures.includes("MADISON SQUARE GARDEN  ·  NEW YORK  ·  THE GARDEN"));

// --- Shipped wiring: exteriors ----------------------------------------
check("exterior: anchors for both shells",
  structures.includes('{ id: "barclays", x: 856, z: 8398 }') &&
  structures.includes('{ id: "arthur-ashe", x: 11675, z: 903 }'));
check("exterior: generic extrusion suppressed for stadium footprints",
  game.includes("venueExteriorRecipe({") &&
  game.includes("genericStadiumExterior(b, poly, recipe)"));
check("exterior: Barclays steel bands, glass base, oculus canopy",
  game.includes("barclaysExterior") &&
  game.includes("weathered-steel louver bands") &&
  game.includes("oculus screen") &&
  game.includes('"BARCLAYS CENTER"'));
check("exterior: Ashe octagon tiers, ramps, roof, President's Entry",
  game.includes("asheExterior") &&
  game.includes("Ribbed sloped underside") &&
  game.includes("Diagonal external ramp") &&
  game.includes("Retractable roof") &&
  game.includes("PRESIDENT'S ENTRY"));
check("exterior: MSG/Yankee/Citi shells untouched",
  game.includes('nm.includes("yankee") || nm.includes("citi field")') &&
  game.includes('anchor.id === "yankee"') &&
  game.includes('anchor.id === "citi-field"'));

// --- Entry spawn: no counter across the door (owner 2026-12-28) -----
// Barclays outside was good but the entry spawn wedged behind the
// Nets Store counter; Ashe the same behind the US Open Shop. The
// concourse stands flank the corridor by class, and the entry
// solver steps the player into the room rather than into the slot
// behind door-wall furniture.
{
  // The shipped arena layout: counters at u -16/16/30 on the door
  // wall (v = 64/2 - 2.2), planters at ±9.5, vomitory walls ±4.4.
  const arenaObstacles = [
    ...[-16, 16, 30].map((u) => ({ u, v: 29.8, r: 3.7, hw: 3.7, hd: 0.65 })),
    { u: -9.5, v: 31.2, r: 0.42 }, { u: 9.5, v: 31.2, r: 0.42 },
    { u: -4.4, v: 19, r: 5.6, hw: 0.35, hd: 5.6 },
    { u: 4.4, v: 19, r: 5.6, hw: 0.35, hd: 5.6 },
  ];
  const entry = findInteriorEntry({
    w: 84, d: 64, obstacles: arenaObstacles,
    actionU: -16, actionV: 27.8,
  });
  check("entry: arena spawn is the clear door centre",
    entry.u === 0 && Math.abs(entry.v - (32 - 1.35)) < 0.001 &&
    interiorClearance(entry.u, entry.v, arenaObstacles) >= 0.25);
  check("entry: door-to-vomitory corridor is walkable end to end",
    [31, 29.8, 27.8, 25, 22, 19, 15].every((v) =>
      interiorClearance(0, v, arenaObstacles) >= 0.25));
  // The old layout, centre counter and door planters: the solver
  // must still step the player into the room, never into the slot
  // between the counter and the door wall.
  const oldObstacles = [
    ...[-16, 0, 16].map((u) => ({ u, v: 29.8, r: 3.7, hw: 3.7, hd: 0.65 })),
    { u: -2.4, v: 31.2, r: 0.42 }, { u: 2.4, v: 31.2, r: 0.42 },
    { u: -4.4, v: 19, r: 5.6, hw: 0.35, hd: 5.6 },
    { u: 4.4, v: 19, r: 5.6, hw: 0.35, hd: 5.6 },
  ];
  const stepped = findInteriorEntry({
    w: 84, d: 64, obstacles: oldObstacles,
    actionU: -16, actionV: 27.8,
  });
  check("entry: solver never spawns in the slot behind a counter",
    !(Math.abs(stepped.u) < 3.7 && stepped.v > 29.8) &&
    stepped.v <= 32 - 2.6 &&
    interiorClearance(stepped.u, stepped.v, oldObstacles) >= 0.02);
  check("entry: no arena counter on the door axis in shipped code",
    game.includes('"TEAM STORE", 30, d / 2 - 2.2') &&
    game.includes("arenaLike ? [-9.5,9.5] : [-2.4,2.4]"));
}

// --- Ashe exterior: the shell draws where its footprint lives -------
// Ashe's footprint centroid (11677, 898.5, OSM way 284859611) is
// owned by tile 19,1; its anchor (11675, 903) falls in tile 19,2,
// whose data does not carry the building. Anchor-tile drawing
// meant the shell drew nowhere and the footprint collider was an
// invisible wall. Shell anchors ask with a pad and buildingNear
// answers only in the owning tile: exactly one draw.
{
  const tileOf = (x: number, z: number) =>
    [Math.floor((x + 300) / 600), Math.floor((z + 300) / 600)];
  check("ashe: anchor and footprint centroid straddle a tile seam",
    tileOf(11675, 903).join(",") === "19,2" &&
    tileOf(11677, 898.5).join(",") === "19,1");
  check("ashe: shell anchors draw with a seam pad, footprint-owned",
    game.includes("shellAnchor ? 170 : 0") &&
    game.includes('anchor.id === "barclays"') &&
    game.includes("buildingNear(x, z,"));
  check("ashe: fountain collider hugs the basin, no invisible bulge",
    !game.includes("r: 8 * k") &&
    game.includes("for (const off of [-9.5, -4.75, 0, 4.75, 9.5])"));
  check("ashe: white columns and gate glass are solid where drawn",
    game.includes("colliders.push({ x: ox, z: oz, r: 0.55") &&
    game.includes("r: 0.95 * k, y: 0, h: 4.8"));
}

// --- Ashe flickering wall (owner phone video 2026-12-28) ----------
// Barclays verified good; Ashe from the park approach was a
// generic tan window wall, flickering, clippable, President's
// Entry sign floating, no octagonal shell. The shell tile was
// judged scenery by tile-rect distance across the seam (plaza in
// 19,2, footprint owned by 19,1): budget-evicted / room-gated /
// fade-dithered, while aerial massing drew the footprint as a
// colliderless tan slab inset 0.4 m. Grandstand pieces and
// Armstrong's building:part drew the same generic slab.
{
  check("ashe: massing never impersonates a modeled shell",
    game.includes("A modeled stadium shell is never massing") &&
    game.includes("shellTileNearPlayer"));
  check("ashe: shell tile protected at the venue in every eviction path",
    (game.match(/shellTileNearPlayer\(/g) ?? []).length >= 9 &&
    game.includes("anchor.id === \"arthur-ashe\"") &&
    game.includes("Math.hypot(pos.x - anchor.x, pos.z - anchor.z) < 320"));
  check("ashe: shell tile installs solid, never fade-dithered",
    game.includes("shellTileNearPlayer(tile.data)") &&
    game.includes("{ ...fadePlan0, fade: false }"));
  check("ashe: stadium outline survives its parts, part slab suppressed",
    game.includes("A stadium shell stands on its outline") &&
    game.includes("shellOutlinePolys") &&
    game.includes("pointInPoly(poly.cx, poly.cz, qp.pts)"));
  check("ashe: Barclays shell geometry untouched by the protection",
    game.includes("barclaysExterior") &&
    structures.includes('{ id: "barclays", x: 856, z: 8398 }'));
}

// --- Regressions --------------------------------------------------------
check("regression: SAY HI stays card-only, no shake/hug",
  game.includes("friendlyCardActions()") &&
  !game.includes("SHAKE") && !game.includes("HUG"));
check("regression: MSG landmark interior still its own door",
  game.includes('id: "msg", name: "Madison Square Garden"'));

console.log(`venue-sport: ${checks} checks passed`);
