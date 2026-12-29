// Phase 3 checks: park enclosure planning, landmark tiers, and
// the shipped wiring (tile barriers, AMNH portico, Guggenheim
// rotunda). Pure logic first; source assertions only where the
// behavior lives inside the tile builder.
import { readFileSync } from "node:fs";
import {
  planParkEnclosure, GATE_GAP_HALF, parkBoundaryEdges, walledPark,
  enclosureBlocks, WALLED_PARKS,
} from "../client/src/parkEnclosure";
import {
  AMNH_FRAME, AMNH_STEPS, AMNH_DOOR, AMNH_MASSES, AMNH_COLUMNS_U,
  AMNH_TELEPORT_ANCHOR, AMNH_EXIT_ANCHOR, AMNH_STAIR_BASE_ANCHOR,
  localToWorld, worldToLocal, massColliders,
  resolveSpawnY, stairRampTopAt, type StairRamp,
  stepTopAt, stepSurfaceY, stepColliders,
  settleAgainstColliders,
} from "../client/src/entranceSteps";
import {
  classifyLandmarkTier, tier1SheetFor, tier2BlocksModernSlab,
  TIER1_LANDMARKS,
} from "../client/src/landmarkTiers";
import {
  AMNH_COMPLEX_HEIGHT, ROSE_CENTER, AMNH_TURRET, AMNH_PAVILION_ROOF,
  roseCenterHole, amnhTurretCenters, pavilionRoofTriangles,
} from "../client/src/amnhMassing";
import {
  GUGGENHEIM, GUGGENHEIM_ROTUNDA_TOP, GUGGENHEIM_SKYLIGHT_TOP,
  crownVolume, guggenheimVolumes, haydenSphereVolume,
  pavilionRoofVolume, perimeterColliders, roseCenterVolume,
  unisphereVolume, volumePush, volumeRadiusAt, volumeTopAt,
  type FlightVolume,
} from "../client/src/landmarkVolumes";

let checks = 0;
function check(name: string, condition: unknown): void {
  checks++;
  if (!condition) throw new Error(`FAILED: ${name}`);
}

// --- Park enclosure -------------------------------------------------------

{
  // A 120 m stone wall with a named gate at its midpoint: the plan
  // cuts a passable gap at the gate and keeps wall either side.
  const plan = planParkEnclosure(
    [{ kind: "wall", name: null, pts: [0, 0, 120, 0] }],
    [{ name: "Naturalists Gate", kind: "gate", x: 60, z: 0 }],
    700,
  );
  check("enclosure: wall segments planned", plan.segments.length >= 8);
  check("enclosure: gate recorded with name",
    plan.gates.length === 1 && plan.gates[0]?.name === "Naturalists Gate");
  const blocked = plan.segments.some((s) =>
    Math.min(s.x1, s.x2) < 60 - 0.5 && Math.max(s.x1, s.x2) > 60 + 0.5);
  check("enclosure: no segment crosses the gate gap", !blocked);
  const nearGate = plan.segments.some((s) =>
    Math.abs(Math.max(s.x1, s.x2) - (60 - GATE_GAP_HALF)) < 1.2 ||
    Math.abs(Math.min(s.x1, s.x2) - (60 + GATE_GAP_HALF)) < 1.2);
  check("enclosure: wall resumes at the gap edge", nearGate);
  check("enclosure: total length is wall minus gap",
    plan.totalLength > 112 && plan.totalLength < 118);
  check("enclosure: stone treatment",
    plan.segments.every((s) => s.kind === "wall" && s.height > 1 && s.thickness > 0.3));
}
{
  // Treatments differ by mapped kind; unknown kinds are ignored,
  // never invented into walls.
  const plan = planParkEnclosure(
    [
      { kind: "fence", pts: [0, 0, 40, 0] },
      { kind: "hedge", pts: [0, 10, 40, 10] },
      { kind: "retaining_wall", pts: [0, 20, 40, 20] },
      { kind: "kerb", pts: [0, 30, 40, 30] },
    ],
    [], 700,
  );
  const kinds = new Set(plan.segments.map((s) => s.kind));
  check("enclosure: fence/hedge/retaining treatments",
    kinds.has("fence") && kinds.has("hedge") && kinds.has("retaining_wall"));
  check("enclosure: unknown barrier kind ignored", plan.segments.length < 20);
  const fence = plan.segments.find((s) => s.kind === "fence");
  check("enclosure: fence is thin railing, not slab", (fence?.thickness ?? 9) < 0.2);
}
{
  // Phone cap: stone perimeter survives, hedges drop first, and
  // the drop is counted honestly.
  const barriers = [
    { kind: "hedge", pts: [0, 0, 600, 0] },
    { kind: "wall", pts: [0, 50, 600, 50] },
  ];
  const plan = planParkEnclosure(barriers, [], 60);
  check("enclosure: cap respected", plan.segments.length === 60);
  check("enclosure: dropped counted", plan.dropped > 0);
  check("enclosure: wall kept over hedge under cap",
    plan.segments.filter((s) => s.kind === "wall").length >= 50);
}
{
  // A gate far from any wall records the gate but cuts nothing;
  // an unnamed gate still opens its wall.
  const far = planParkEnclosure(
    [{ kind: "wall", pts: [0, 0, 60, 0] }],
    [{ name: "Far Gate", kind: "gate", x: 30, z: 80 }], 700);
  check("enclosure: distant gate cuts nothing", far.totalLength > 59);
  const unnamed = planParkEnclosure(
    [{ kind: "wall", pts: [0, 0, 60, 0] }],
    [{ name: null, kind: "entrance", x: 30, z: 0 }], 700);
  check("enclosure: unnamed entrance still opens wall",
    unnamed.totalLength < 57 && unnamed.gates[0]?.name === null);
  check("enclosure: no barriers, no invented wall",
    planParkEnclosure([], [{ name: "X Gate", kind: "gate", x: 0, z: 0 }], 700)
      .segments.length === 0);
}


// --- AMNH front: one connected building, solid from every side ----------
// Owner playtests 2026-12-26: first "i can walk through the AMNH
// steps, completely clip though", then, after the axis-aligned
// fix, "If I walk behind the steps at the museum I can clip
// through it" and "the steps ... are just like a disconnected
// column right now between that and the entrance". Measured root
// cause: the recipe stood at x=1085, ~14 m east of the mapped
// pavilion front (OSM way 388436810: front ~(1068,-2572), facade
// edge (1085.4,-2615.4)->(1062.4,-2574.7)), axis-aligned against
// a diagonal facade, open air behind the terrace, no back-face
// colliders. The recipe now stands in the facade frame with the
// terrace back embedded in the pavilion mass.

{
  const F = AMNH_FRAME;
  const tops = [...AMNH_STEPS].sort((a, b) => b.minV - a.minV).map((s) => s.top);
  check("amnh steps: four 0.3 m risers to the terrace",
    JSON.stringify(tops) === JSON.stringify([0.3, 0.6, 0.9, 1.2, 1.5]));
  check("amnh door: on the pavilion front plane, over the terrace",
    Math.abs(worldToLocal(F, AMNH_DOOR.x, AMNH_DOOR.z).v - 1.2) < 0.01 &&
    stepTopAt(F, AMNH_STEPS, AMNH_DOOR.x, AMNH_DOOR.z) === 1.5);
  // Mapping: the frame follows the mapped facade edge direction
  // and the steps land on the mapped entrance path, west of the
  // Central Park West roadway centreline (~(1106,-2572)).
  const edge = { x: 1062.4 - 1085.4, z: -2574.7 + 2615.4 };
  const edgeLen = Math.hypot(edge.x, edge.z);
  check("amnh frame: aligned to the mapped facade edge",
    Math.abs((F.ax * edge.x + F.az * edge.z) / edgeLen) > 0.99 &&
    Math.abs(Math.hypot(F.ax, F.az) - 1) < 0.01 &&
    Math.abs(Math.hypot(F.nx, F.nz) - 1) < 0.01);
  const foot = localToWorld(F, 0, 17.2);
  check("amnh steps: foot lands west of the CPW roadway",
    foot.x < 1092 && Math.hypot(foot.x - 1106, foot.z + 2572) > 18);
  // Connected: terrace back embedded in the pavilion mass, mass
  // back inside the footprint, wings recessed behind the front.
  const terrace = AMNH_STEPS.find((s) => s.kind === "terrace");
  const pavilion = AMNH_MASSES.find((m) => m.kind === "pavilion");
  check("amnh front: terrace back embedded in the pavilion",
    !!terrace && !!pavilion && terrace.minV < pavilion.maxV &&
    pavilion.minV < 0 && pavilion.maxV === 1);
  check("amnh front: wings recessed, masses span the front",
    AMNH_MASSES.filter((m) => m.kind === "wing")
      .every((m) => m.maxV < 1) &&
    Math.min(...AMNH_MASSES.map((m) => m.minU)) === -35 &&
    Math.max(...AMNH_MASSES.map((m) => m.maxU)) === 35);
  check("amnh front: columns flank the arch on the terrace",
    AMNH_COLUMNS_U.length === 4 &&
    AMNH_COLUMNS_U.every((u) => Math.abs(u) > 6.5 && Math.abs(u) < 18));
  // Walk in from the sidewalk along the facade normal: feet rise
  // one riser at a time and rest on each tread, then the terrace,
  // ending at the doors. Never a lift, never a clip.
  let y = 0, maxJump = 0;
  const rested: number[] = [];
  for (let v = 20; v >= 2; v -= 0.05) {
    const p = localToWorld(F, 0, v);
    const surf = stepSurfaceY(F, AMNH_STEPS, p.x, p.z, y);
    if (surf != null) {
      maxJump = Math.max(maxJump, Math.abs(surf - y));
      y = surf;
      if (rested[rested.length - 1] !== y) rested.push(y);
    }
  }
  check("amnh steps: climb rests on every tread then the terrace",
    JSON.stringify(rested) === JSON.stringify([0.3, 0.6, 0.9, 1.2, 1.5]));
  check("amnh steps: no step lifts more than one riser", maxJump <= 0.3001);
  // Descending mirrors the climb.
  y = 1.5; rested.length = 0;
  for (let v = 2; v <= 20; v += 0.05) {
    const p = localToWorld(F, 0, v);
    const surf = stepSurfaceY(F, AMNH_STEPS, p.x, p.z, y);
    if (surf != null && surf !== y) { y = surf; rested.push(y); }
  }
  check("amnh steps: descent steps down tread by tread",
    JSON.stringify(rested) === JSON.stringify([1.2, 0.9, 0.6, 0.3]));
  const centre = localToWorld(F, 0, 6);
  check("amnh steps: terrace does not lift a street-level walker",
    stepSurfaceY(F, AMNH_STEPS, centre.x, centre.z, 0) === null);
  // Collision from every approach, against the shipped colliders
  // (steps + facade masses together, as the tile builder pushes).
  const colliders = [
    ...stepColliders(F, AMNH_STEPS),
    ...massColliders(F, [...AMNH_MASSES]),
  ];
  const walk = (u0: number, v0: number, du: number, dv: number) => {
    let p = localToWorld(F, u0, v0);
    for (let i = 0; i < 300; i++) {
      const q = worldToLocal(F, p.x, p.z);
      const next = localToWorld(F, q.u + du, q.v + dv);
      p = settleAgainstColliders(colliders, next.x, next.z, 0);
    }
    return worldToLocal(F, p.x, p.z);
  };
  // Behind: the owner's clip. From inside the building line,
  // walking outward through where the terrace back sits, a
  // street-level walker never enters the terrace stone.
  for (const u of [-12, 0, 12]) {
    const end = walk(u, -10, 0, 0.1);
    check(`amnh front: behind approach stopped (u=${u})`, end.v < -2);
  }
  // Sides: along the terrace cheeks from north and south.
  check("amnh front: north side approach stopped outside the terrace",
    walk(26, 6, -0.1, 0).u > 18);
  check("amnh front: south side approach stopped outside the terrace",
    walk(-26, 6, 0.1, 0).u < -18);
  // Front strip beside the top tread is a wall from the street.
  const strip = walk(17.6, 22, 0, -0.1);
  check("amnh steps: terrace front strip solid from the street",
    strip.v > 13);
  // Facade masses solid from the front at the wings and behind
  // the pavilion; the doors stop a terrace-level walker at the
  // front plane instead of letting them into the mass.
  check("amnh front: wing front solid from the street",
    walk(27, 6, 0, -0.1).v > -0.6);
  const doorWalk = (() => {
    let p = localToWorld(F, 0, 8);
    for (let i = 0; i < 200; i++) {
      const q = worldToLocal(F, p.x, p.z);
      const next = localToWorld(F, q.u, q.v - 0.1);
      p = settleAgainstColliders(colliders, next.x, next.z, 1.5);
    }
    return worldToLocal(F, p.x, p.z);
  })();
  check("amnh front: doors solid at terrace level", doorWalk.v > 1);
  // Feet already on a tread pass its cheek colliders: the floor
  // is the collider top.
  const tread = localToWorld(F, 16.7, 13.5);
  const onTread = settleAgainstColliders(colliders, tread.x, tread.z, 1.2);
  check("amnh steps: standing on the tread is not pushed off it",
    Math.hypot(onTread.x - tread.x, onTread.z - tread.z) < 0.01);
}

// --- Spawn/exit resolution: never inside the steps ------------------------
// Owner playtest 2026-12-26, after the integrated front landed:
// "When teleporting to or exiting the building you're inside the
// steps" — Fred waist-deep in the grand stair, doors behind him.
// Root cause: placements priced ground from street level
// (surfaceAt(x, z, 0)), and the walking surface is continuity-
// gated, so the 1.5 m terrace never answered and feet stayed at
// y≈0 inside the stone. Placements now resolve to the highest
// valid surface at the point (resolveSpawnY + entranceTopAt in
// game.ts); walking continuity is unchanged above.

{
  const F = AMNH_FRAME;
  // Defined anchors stand on the terrace, at terrace height.
  for (const [name, anchor] of [
    ["teleport", AMNH_TELEPORT_ANCHOR], ["exit", AMNH_EXIT_ANCHOR],
  ] as const) {
    const local = worldToLocal(F, anchor.x, anchor.z);
    check(`spawn: amnh ${name} anchor on the terrace in front of the doors`,
      Math.abs(local.u) < 0.01 && local.v > 1.2 && local.v < 13 &&
      anchor.y === 1.5 && stepTopAt(F, AMNH_STEPS, anchor.x, anchor.z) === 1.5);
    // Priced from the street, the anchor still resolves to the
    // terrace top — the exact query that buried Fred.
    check(`spawn: amnh ${name} resolves to terrace from street price`,
      resolveSpawnY(0.1, [stepTopAt(F, AMNH_STEPS, anchor.x, anchor.z)]) === 1.5 &&
      stepSurfaceY(F, AMNH_STEPS, anchor.x, anchor.z, 0) === null);
  }
  check("spawn: teleport anchor faces the doors from the terrace",
    Math.hypot(AMNH_TELEPORT_ANCHOR.x - AMNH_DOOR.x,
      AMNH_TELEPORT_ANCHOR.z - AMNH_DOOR.z) > 8);
  // The stair-base anchor is clear of the stone at street level.
  check("spawn: amnh stair-base anchor off the stone",
    stepTopAt(F, AMNH_STEPS, AMNH_STAIR_BASE_ANCHOR.x, AMNH_STAIR_BASE_ANCHOR.z) === null &&
    resolveSpawnY(0.1, [stepTopAt(F, AMNH_STEPS,
      AMNH_STAIR_BASE_ANCHOR.x, AMNH_STAIR_BASE_ANCHOR.z)]) === 0.1);
  // Every tread is a valid spawn surface at its own top.
  for (const s of AMNH_STEPS) {
    const p = localToWorld(F, 0, (s.minV + s.maxV) / 2);
    check(`spawn: amnh ${s.kind} top ${s.top} is its spawn height`,
      resolveSpawnY(0, [stepTopAt(F, AMNH_STEPS, p.x, p.z)]) === s.top);
  }
  // Generic raised entrances, as the tile builder records them:
  // brownstone stoop, institutional portico, house porch, subway
  // stairwell. A placement on any of them stands on the ramp,
  // not at street price inside it.
  const ramp = (top: number, bottom: number, topOut: number,
    bottomOut: number, half: number): StairRamp => ({
    x: 0, z: 0, dx: 1, dz: 0, nx: 0, nz: 1, half, top, bottom, topOut, bottomOut,
  });
  const stoop = ramp(1.3, 0.16, 0.3, 2.15, 1.02);
  const portico = ramp(1.18, 0.14, 0.35, 2.75, 3.2);
  const porch = ramp(0.3, 0.06, 0.1, 2.9, 0.8);
  const subway = ramp(0.52, 0.05, -2.2, 2.2, 0.92);
  check("spawn: stoop top resolves from street price",
    resolveSpawnY(0.1, [stairRampTopAt(stoop, 0, 0.3)]) === 1.3);
  check("spawn: portico top resolves from street price",
    resolveSpawnY(0.1, [stairRampTopAt(portico, 0, 0.35)]) === 1.18);
  check("spawn: porch and subway tops resolve",
    resolveSpawnY(0, [stairRampTopAt(porch, 0, 0.1)]) === 0.3 &&
    resolveSpawnY(0, [stairRampTopAt(subway, 0, -2.2)]) === 0.52);
  check("spawn: ramp foot is near street level, side is off the stair",
    Math.abs((stairRampTopAt(stoop, 0, 2.15) ?? 9) - 0.16) < 0.001 &&
    stairRampTopAt(stoop, 2, 0.3) === null &&
    stairRampTopAt(stoop, 0, 3) === null);
  // Highest valid surface wins; a known deck/roof level is a
  // floor an entrance below can never pull down.
  check("spawn: highest surface wins",
    resolveSpawnY(0.1, [0.3, 1.5, null, 0.9]) === 1.5);
  check("spawn: deck and roof arrivals never pulled down",
    resolveSpawnY(12, [1.5]) === 12 && resolveSpawnY(30, [1.3, 0.1]) === 30);
  check("spawn: missing and non-finite tops ignored",
    resolveSpawnY(0.1, [null, undefined, Number.NaN]) === 0.1 &&
    resolveSpawnY(Number.NaN, [1.5]) === 1.5);
}

// --- Central Park boundary wall -------------------------------------------
// Owner playtest 2026-12-26: no wall on the west side at AMNH nor
// the east side at the Guggenheim. Measured cause: the primary
// OSM API tile pull filtered barrier ways out (all 73 stored v27
// tiles carried barriers: []), and OSM perimeter coverage is
// fragmentary besides — so the curated boundary carries the wall.

{
  check("walled parks: Central Park curated with provenance",
    walledPark("Central Park")?.treatment === "wall" &&
    WALLED_PARKS.every((p) => p.source && p.verifiedOn && p.confidence));
  check("walled parks: open parks are not invented walled",
    walledPark("Flushing Meadows Corona Park") === null &&
    walledPark("Prospect Park") === null && walledPark(null) === null);
  // The real stored AMNH tile (tile:2,-4): tile-clipped Central
  // Park polygon, core x 900-1500, z -2700..-2100. The diagonal
  // west boundary is real; the core-border edges are clip chords.
  const amnhCore = { minX: 900, maxX: 1500, minZ: -2700, maxZ: -2100 };
  const amnhPoly = [
    1500, -2700, 1500, -2100, 900, -2100, 900, -2170, 960, -2281,
    994, -2342, 1014, -2379, 1020, -2390, 1042, -2430, 1083, -2504,
    1093, -2521, 1167, -2654, 1182, -2679, 1183, -2683, 1192, -2700,
  ];
  const amnhEdges = parkBoundaryEdges(amnhPoly, amnhCore);
  check("boundary: clip chords dropped, real diagonal kept",
    amnhEdges.length >= 8 &&
    amnhEdges.every(([x1, z1, x2, z2]) =>
      !(x1 === x2 && (x1 === 900 || x1 === 1500)) &&
      !(z1 === z2 && (z1 === -2100 || z1 === -2700))));
  // A mid-park tile is all clip chord: no wall across the park.
  check("boundary: mid-park tile yields no edges",
    parkBoundaryEdges(
      [900, -2700, 1500, -2700, 1500, -2100, 900, -2100], amnhCore,
    ).length === 0);
  const west = planParkEnclosure([], [
    { name: "Naturalists Gate", kind: "gate", x: 1022, z: -2380 },
  ], 700, { boundary: [{ name: "Central Park", edges: amnhEdges }] });
  check("boundary: west wall stands with no mapped barriers at all",
    west.segments.length > 50 &&
    west.segments.every((s) => s.source === "boundary" && s.kind === "wall" &&
      s.height === 1.2 && s.thickness === 0.5));
  check("boundary: wall blocks across from the AMNH door",
    enclosureBlocks(west, 1121, -2572));
  check("boundary: Naturalists Gate gap is passable",
    !enclosureBlocks(west, 1015, -2379) &&
    west.gates[0]?.onWall === true &&
    west.gates[0]?.name === "Naturalists Gate");
  check("boundary: phone cap respected on the west tile",
    west.segments.length <= 700 && west.dropped === 0);
  // The real stored Guggenheim tile (tile:4,-5): east boundary.
  const guggCore = { minX: 2100, maxX: 2700, minZ: -3300, maxZ: -2700 };
  const guggPoly = [
    2473, -3300, 2355, -3084, 2266, -2929, 2257, -2912,
    2244, -2888, 2140, -2700, 2100, -2700, 2100, -3300,
  ];
  const east = planParkEnclosure([], [
    { name: "Engineers' Gate", kind: "gate", x: 2257, z: -2912 },
  ], 700, {
    boundary: [{ name: "Central Park", edges: parkBoundaryEdges(guggPoly, guggCore) }],
  });
  check("boundary: east wall stands across Fifth from the Guggenheim",
    east.segments.length > 50 && enclosureBlocks(east, 2186.3, -2783.7));
  check("boundary: Engineers' Gate gap is passable",
    !enclosureBlocks(east, 2257, -2912) && east.gates[0]?.onWall === true);
}
{
  // Crossings cut the wall where the city actually enters: a
  // pedestrian path and a transverse road open gaps; the avenue
  // running parallel along the wall does not.
  const boundary = [{ name: "Central Park", edges: [[0, 0, 200, 0]] as [number, number, number, number][] }];
  const plan = planParkEnclosure([], [], 700, {
    boundary,
    crossings: [
      { ax: 40, az: -20, bx: 40, bz: 20, half: 2.2 },
      { ax: 120, az: -30, bx: 120, bz: 30, half: 8 },
      { ax: 0, az: -12, bx: 200, bz: -12, half: 8 },
    ],
  });
  check("crossings: path gap passable", !enclosureBlocks(plan, 40, 0));
  check("crossings: transverse road gap passable",
    !enclosureBlocks(plan, 120, 0) && !enclosureBlocks(plan, 126, 0));
  check("crossings: wall solid between crossings",
    enclosureBlocks(plan, 80, 0) && enclosureBlocks(plan, 170, 0));
  // A mapped wall on the boundary line replaces the boundary
  // segment instead of doubling it.
  const dedup = planParkEnclosure(
    [{ kind: "wall", pts: [0, 0, 200, 0] }], [], 700, { boundary });
  check("boundary: mapped wall on the line is not doubled",
    dedup.segments.length > 0 &&
    dedup.segments.every((s) => s.source === "mapped") &&
    dedup.totalLength > 195 && dedup.totalLength < 205);
  // Under a tight cap the boundary stone survives mapped hedges.
  const capped = planParkEnclosure(
    [{ kind: "hedge", pts: [0, 50, 600, 50] }], [], 30, {
      boundary: [{ name: "Central Park", edges: [[0, 0, 240, 0]] as [number, number, number, number][] }],
    });
  check("boundary: stone survives the phone cap before hedges",
    capped.segments.length === 30 &&
    capped.segments.every((s) => s.source === "boundary"));
}

// --- Landmark tiers --------------------------------------------------------

{
  check("tier1: AMNH sheet", tier1SheetFor("American Museum of Natural History") ===
    "american-museum-of-natural-history");
  check("tier1: Guggenheim sheet",
    tier1SheetFor("Solomon R. Guggenheim Museum") === "solomon-r-guggenheim-museum");
  check("tier1: apostrophe name normalized",
    tier1SheetFor("St. Patrick's Cathedral") === "st-patricks-cathedral");
  check("tier1: starter set is broad", Object.keys(TIER1_LANDMARKS).length >= 24);
  check("tier1: ordinary building is not tier 1",
    tier1SheetFor("875 Third Avenue") === null);
  const call = classifyLandmarkTier({ name: "Empire State Building", year: 1931 });
  check("tier1: classify carries sheet reason",
    call.tier === 1 && call.reasons.some((r) => r.includes("docs/landmarks/")));
}
{
  const lpc = classifyLandmarkTier({
    name: "Some Designated House", year: 1899,
    lpc: { name: "Some Designated House", type: "Individual Landmark", designated: 1970 },
  });
  check("tier2: LPC designation is tier 2 with plaque + cornice",
    lpc.tier === 2 && lpc.signature.includes("landmark plaque") &&
    lpc.signature.includes("cornice") && lpc.era === "late-19th century");
  check("tier2: LPC masonry blocks modern slab",
    tier2BlocksModernSlab({
      name: "Some Designated House", year: 1899,
      lpc: { name: "Some Designated House" },
    }));
  check("tier2: designated glass with FISP evidence keeps glass",
    !tier2BlocksModernSlab({
      name: "Lever-like House", year: 1952,
      lpc: { name: "Lever-like House" }, fispMaterial: "GLASS; METAL",
    }));
  check("tier2: mapped glass material keeps glass",
    !tier2BlocksModernSlab({
      name: "Glass Tower", year: 1960, hist: true, material: "glass",
    }));
  check("tier2: Commons style evidence is tier 2",
    classifyLandmarkTier({ name: "X", commonsStyle: "Art Deco" }).tier === 2);
  check("tier2: deco signature only from style evidence",
    classifyLandmarkTier({ name: "X", commonsStyle: "Art Deco" })
      .signature.includes("setbacks"));
  check("tier3: no evidence stays tier 3",
    classifyLandmarkTier({ name: "Ordinary Tower", year: 1985 }).tier === 3);
  check("tier3: modern slab not blocked without designation",
    !tier2BlocksModernSlab({ name: "Ordinary Tower", year: 1985 }));
}

// --- Shipped wiring --------------------------------------------------------

{
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const actions = readFileSync(new URL("../server/src/actions.ts", import.meta.url), "utf8");
  const structures = readFileSync(new URL("../client/src/structures.ts", import.meta.url), "utf8");
  check("wiring: tile v29 carries barriers and roof-relation hosts on the primary pull",
    actions.includes("const TILE_VERSION = 29") &&
    actions.includes('way["barrier"') && actions.includes("barriers,"));
  check("wiring: OSM API pull keeps barrier ways and gate nodes",
    actions.includes("barrierWay") && actions.includes("gateNode"));
  check("wiring: relation suppression exempts barrier ways",
    actions.includes("!tags.barrier"));
  check("wiring: area+barrier way emits both",
    actions.includes("emitBarrier(e)"));
  check("wiring: boundary wall planned from park areas + crossings",
    game.includes("parkBoundaryEdges(a.pts, data.bounds)") &&
    game.includes("{ boundary, crossings }"));
  check("wiring: enclosure collides as segments, not spaced circles",
    game.includes("railings.push({") &&
    game.includes("ax: seg.x1, az: seg.z1, bx: seg.x2, bz: seg.z2"));
  check("wiring: schist texture + capstone on stone segments",
    game.includes("schistWallTexture()"));
  // Surface/fall/spawn generalized to STEP_RECIPES in Phase 5
  // (AMNH + Met grand stairs, one list); drawn/collided here.
  check("wiring: AMNH steps drawn/surfaced/collided from one box list",
    game.includes("for (const s of AMNH_STEPS)") &&
    game.includes("stepSurfaceY(recipe.frame, [...recipe.steps]") &&
    game.includes("stepColliders(F, AMNH_STEPS)") &&
    game.includes("stepTopAt(recipe.frame, [...recipe.steps], x, z)"));
  check("wiring: AMNH front masses drawn/collided from one list",
    game.includes("for (const m of AMNH_MASSES)") &&
    game.includes("massColliders(F, [...AMNH_MASSES])") &&
    game.includes("AMNH_COLUMNS_U"));
  check("wiring: generic portal suppressed at the AMNH recipe door",
    game.includes('door.id === "amnh" || door.id === "met"') &&
    game.includes("snapped: true"));
  check("wiring: stoop + institutional cheeks collided",
    game.includes("Cheek colliders under the iron rails") &&
    game.includes("Cheek colliders at both ends of the stair run"));
  check("wiring: gates filtered from building entrances",
    actions.includes('t.barrier === "gate"') &&
    actions.includes('["shop", "emergency", "service", "garage"]'));
  check("wiring: enclosure rendered from planner with phone cap",
    game.includes("planParkEnclosure(") && game.includes("phone ? 700 : 1400"));
  check("wiring: tier2 facade guard shipped",
    game.includes("tier2BlocksModernSlab") && game.includes('"tier2-notable"'));
  check("wiring: Guggenheim anchor + rotunda",
    structures.includes('"guggenheim"') && game.includes('anchor.id === "guggenheim"') &&
    game.includes("GUGGENHEIM"));
  check("wiring: AMNH Roosevelt Memorial portico",
    game.includes("Theodore Roosevelt Memorial entrance") &&
    game.includes("TRUTH · KNOWLEDGE · VISION") &&
    game.includes("AMERICAN MUSEUM OF NATURAL HISTORY"));
  // Spawn/exit resolution (2026-12-26 waist-deep-in-the-steps):
  // every placement path resolves on the highest valid surface,
  // and the AMNH anchors are the defined terrace points.
  check("wiring: entrance tops cover steps, stairs, modeled ground",
    game.includes("const entranceTopAt") &&
    game.includes("stairRampTopAt(st, x, z)") &&
    game.includes("offer(modeledSurfaceY(x, z))") &&
    game.includes("const spawnYAt"));
  // Generic recipe teleport/exit since the Tier 1 remainder
  // batch; the AMNH anchors themselves are pinned above and
  // ride in STEP_RECIPES.
  check("wiring: teleport arrival uses the recipe terrace anchor",
    game.includes("recipe.teleport.x") &&
    game.includes("y: spawnYAt(px, pz, 0.1)"));
  check("wiring: interior exit lands on the entrance surface",
    game.includes("stepRecipeFor(door.id)?.exit.x") &&
    game.includes("groundY = spawnYAt(pos.x, pos.z);\n    safeLanding();"));
  check("wiring: placePlayer and arrival fallbacks spawn-resolve",
    game.includes("groundY = spawnYAt(pos.x, pos.z, knownY ?? 0)") &&
    game.includes("y: spawnYAt(point.x, point.z, point.y)") &&
    game.includes("y: spawnYAt(px, pz)"));
  check("wiring: no placement prices ground from street level alone",
    !game.includes("groundY = surfaceAt(pos.x, pos.z, 0)") &&
    !game.includes("groundY = validSurface(pos.x, pos.z, 0)") &&
    !game.includes("y: surfaceAt(px, pz, 0)")); 
}

// --- AMNH roofline: no floating or intersecting elements -----------------
// Owner aerial playtest 2026-12-26 (free-fly over the 79th Street
// Transverse): twin plain towers through the east-front roof, a
// floating pyramid slab behind the pavilion, Rose Center frame +
// sphere sliced by the roof plane. Geometry bounds, not vibes.
{
  // Sphere wholly inside the cube, cube at real dimensions
  // (95 ft cube, 87 ft sphere), opening outside the glass.
  check("rose: cube is the real 95 ft, sphere the real 87 ft",
    Math.abs(ROSE_CENTER.cubeHeight - 29) < 0.1 &&
    Math.abs(ROSE_CENTER.sphereR * 2 - 26.5) < 0.1);
  check("rose: sphere contained in cube on every axis",
    ROSE_CENTER.sphereR < ROSE_CENTER.cubeSide / 2 &&
    ROSE_CENTER.sphereY - ROSE_CENTER.sphereR > 0 &&
    ROSE_CENTER.sphereY + ROSE_CENTER.sphereR < ROSE_CENTER.cubeHeight);
  check("rose: roof opening clears the glass, roof below cube top",
    ROSE_CENTER.holeHalf > ROSE_CENTER.cubeSide / 2 &&
    AMNH_COMPLEX_HEIGHT < ROSE_CENTER.cubeHeight &&
    AMNH_COMPLEX_HEIGHT > ROSE_CENTER.sphereY);
  // A synthetic complex on the Manhattan grid containing the
  // Hayden node: the opening carves, all four corners inside.
  const F = AMNH_FRAME;
  const rect = (u0: number, u1: number, v0: number, v1: number) =>
    ([[u0, v0], [u1, v0], [u1, v1], [u0, v1]] as [number, number][])
      .map(([u, v]) => {
        const p = localToWorld(F, u, v);
        return [p.x, p.z] as [number, number];
      });
  // Local frame origin is the pavilion front; the Hayden node sits
  // west/north of it inside a 300 x 200 m complex.
  const hayden = worldToLocal(F, ROSE_CENTER.x, ROSE_CENTER.z);
  const complex = rect(hayden.u - 170, hayden.u + 130, hayden.v - 150, hayden.v + 60);
  const hole = roseCenterHole(complex);
  check("rose: opening carved when cube verifies inside footprint",
    hole != null && hole.length === 8);
  check("rose: no carve when the footprint cannot contain the cube",
    roseCenterHole(rect(hayden.u - 10, hayden.u + 10, hayden.v - 10, hayden.v + 10)) === null);
  // Turrets: the south corners of the range, grounded spec to the
  // real 46 m, centres inside the footprint and far apart — never
  // the easternmost-ground sampling that put blocks on the
  // Central Park West front.
  const turrets = amnhTurretCenters(complex);
  check("turrets: exactly the two south corners",
    turrets.length === 2 &&
    turrets.some((t) => t.corner === "south-east") &&
    turrets.some((t) => t.corner === "south-west"));
  const turretLocal = turrets.map((t) => worldToLocal(F, t.x, t.z));
  check("turrets: both at the south end, east and west",
    turretLocal.every((p) => p.u < hayden.u - 120) &&
    Math.max(...turretLocal.map((p) => p.v)) > hayden.v + 30 &&
    Math.min(...turretLocal.map((p) => p.v)) < hayden.v - 120);
  check("turrets: cap tip is the real 150 ft, shaft grounded",
    AMNH_TURRET.capTop === 46 && AMNH_TURRET.shaftTop < AMNH_TURRET.capTop &&
    AMNH_TURRET.r <= 7.5);
  check("turrets: no turrets invented for a fragment footprint",
    amnhTurretCenters(rect(0, 60, -60, 0)).length === 0);
  // Pavilion copper roof contained in the pavilion plan.
  const pavilion = AMNH_MASSES.find((m) => m.kind === "pavilion");
  check("pavilion roof: base inside the pavilion plan, apex above base",
    pavilion != null &&
    AMNH_PAVILION_ROOF.minU >= pavilion.minU &&
    AMNH_PAVILION_ROOF.maxU <= pavilion.maxU &&
    AMNH_PAVILION_ROOF.minV >= pavilion.minV &&
    AMNH_PAVILION_ROOF.maxV <= pavilion.maxV &&
    AMNH_PAVILION_ROOF.baseY >= pavilion.h - 0.01 &&
    AMNH_PAVILION_ROOF.apexY > AMNH_PAVILION_ROOF.baseY);
  const tris = pavilionRoofTriangles();
  check("pavilion roof: four faces, every vertex in plan bounds",
    tris.length === 4 && tris.flat().every(([u, y, v]) =>
      u >= AMNH_PAVILION_ROOF.minU && u <= AMNH_PAVILION_ROOF.maxU &&
      v >= AMNH_PAVILION_ROOF.minV && v <= AMNH_PAVILION_ROOF.maxV &&
      y >= AMNH_PAVILION_ROOF.baseY && y <= AMNH_PAVILION_ROOF.apexY));
  // Wiring: the shipped builder carves the opening, draws the
  // turrets/cube from the massing truth, and the floating pieces
  // are gone from the source, not just moved.
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  check("wiring: AMNH extrusion holed for the Rose Center",
    game.includes("roseCenterHole(pairs(b.pts))") &&
    game.includes("AMNH_COMPLEX_HEIGHT"));
  check("wiring: cube/sphere/turrets drawn from massing truth",
    game.includes("ROSE_CENTER.cubeHeight") &&
    game.includes("ROSE_CENTER.sphereR") &&
    game.includes("amnhTurretCenters(found.poly.pts)"));
  check("wiring: floating pavilion + east-front towers deleted",
    !game.includes("Central pavilion roof only where") &&
    !game.includes("towerGround") &&
    !game.includes("solid.box(pav[0]") &&
    !game.includes("new THREE.ConeGeometry(1, 1, 4)"));
  check("wiring: pavilion roof from contained triangles",
    game.includes("pavilionRoofTriangles()"));
}


// --- Flight collision vs roof landing (owner retest 2026-12-26) ------------
// "when flying I can fly through the planetarium glass
// structure, that should be blocked, I'm ok landing on the
// museum roof" + "You should be able to land on top of the
// glass structure around the planetarium though"; Guggenheim
// roof spot-check the same way. Sides solid at every height,
// tops landable, descent over a top never pushed.
{
  const BODY = 0.42; // FREE_FLY_BODY_RADIUS, freeFly.ts
  // One capsule sample settled the way collideFreeFlyBody
  // settles it: iterative push-out until clear.
  const settle = (volumes: FlightVolume[], x: number, z: number, y: number) => {
    let px = x, pz = z;
    for (let pass = 0; pass < 6; pass++) {
      let pushed = false;
      for (const v of volumes) {
        const push = volumePush(v, px, pz, y, BODY);
        if (push) { px += push.nx * (push.depth + 0.01); pz += push.nz * (push.depth + 0.01); pushed = true; }
      }
      if (!pushed) break;
    }
    return { x: px, z: pz };
  };
  // A flown approach: step toward the target in substeps,
  // settling after each, and report the closest settled point
  // to the volume centre. Tunnelling would show up here.
  const approach = (volumes: FlightVolume[], from: [number, number],
    to: [number, number], y: number) => {
    let [px, pz] = from;
    const steps = Math.ceil(Math.hypot(to[0] - px, to[1] - pz) / 0.3);
    for (let i = 1; i <= steps; i++) {
      px += (to[0] - from[0]) / steps;
      pz += (to[1] - from[1]) / steps;
      const settled = settle(volumes, px, pz, y);
      px = settled.x; pz = settled.z;
    }
    return { x: px, z: pz };
  };

  // Rose Center cube on the Manhattan grid direction.
  const gx = 0.489, gz = -0.872;
  const cube = roseCenterVolume(gx, gz);
  const sphere = haydenSphereVolume();
  const rose = [cube, sphere];
  const half = ROSE_CENTER.cubeSide / 2;
  const local = (u: number, w: number): [number, number] =>
    [cube.x + gx * u - gz * w, cube.z + gz * u + gx * w];
  const toLocal = (x: number, z: number) => {
    const dx = x - cube.x, dz = z - cube.z;
    return { u: dx * gx + dz * gz, w: -dx * gz + dz * gx };
  };
  // Every face and corner, at street, museum-roof and
  // near-cube-roof heights: the approach stops outside the
  // glass, never settles inside it.
  for (const y of [2, 13.8, 20, 25, 28.5]) {
    for (const [u, w] of [[40, 0], [-40, 0], [0, 40], [0, -40],
      [40, 40], [-40, -40], [40, -40], [-40, 40]] as [number, number][]) {
      const end = approach(rose, local(u, w), [cube.x, cube.z], y);
      const l = toLocal(end.x, end.z);
      check(`rose flight: blocked at y=${y} from (${u},${w})`,
        Math.max(Math.abs(l.u), Math.abs(l.w)) >= half + BODY - 0.05);
    }
  }
  // The sphere in its own right, inside the glass.
  check("sphere flight: side blocked at equator",
    volumePush(sphere, sphere.x + ROSE_CENTER.sphereR, sphere.z,
      ROSE_CENTER.sphereY, BODY) != null);
  check("sphere: not landable, cube roof is the landing",
    !sphere.landable && cube.landable);
  // Landing on the glass roof: top answers across the plan,
  // nothing outside it, and a descending body over the top
  // is never pushed sideways.
  check("rose roof: top at centre and corners",
    volumeTopAt(cube, cube.x, cube.z) === ROSE_CENTER.cubeHeight &&
    volumeTopAt(cube, ...local(half - 0.1, half - 0.1)) === ROSE_CENTER.cubeHeight &&
    volumeTopAt(cube, ...local(-half + 0.1, 0)) === ROSE_CENTER.cubeHeight);
  check("rose roof: no top off the glass",
    volumeTopAt(cube, ...local(half + 0.5, 0)) === null &&
    volumeTopAt(cube, ...local(0, half + 2)) === null);
  check("rose roof: descent over the top is not pushed",
    volumePush(cube, cube.x, cube.z, ROSE_CENTER.cubeHeight - 0.1, BODY) === null &&
    volumePush(cube, ...local(half - 0.2, 0), ROSE_CENTER.cubeHeight + 0.5, BODY) === null);
  check("rose roof: just under the top edge still blocks",
    volumePush(cube, ...local(half + 0.2, 0), ROSE_CENTER.cubeHeight - 1, BODY) != null);
  // Walking colliders: a museum-roof walker (y=20) settles
  // outside the glass; feet on the cube roof (y=29) pass.
  const roseColliders = perimeterColliders(cube.x, cube.z, gx, gz, half, half, ROSE_CENTER.cubeHeight);
  check("rose colliders: perimeter count is phone-cheap",
    roseColliders.length > 80 && roseColliders.length < 140);
  {
    const start = local(half + 0.1, 0);
    const settled = settleAgainstColliders(roseColliders, start[0], start[1], 20);
    const l = toLocal(settled.x, settled.z);
    check("rose walking: museum-roof walker stopped at glass", l.u >= half - 0.05);
    const onRoof = settleAgainstColliders(roseColliders, cube.x, cube.z, ROSE_CENTER.cubeHeight);
    check("rose walking: cube-roof feet unpushed",
      Math.hypot(onRoof.x - cube.x, onRoof.z - cube.z) < 0.01);
  }

  // Guggenheim at its anchor: rotunda profile, cap, skylight,
  // annex. Sides blocked, roofs landable.
  const [rotunda, annex] = guggenheimVolumes(2223, -2784, true) as
    [FlightVolume, FlightVolume];
  check("guggenheim: rotunda + annex volumes, both landable",
    rotunda.landable && annex.landable && annex.top === GUGGENHEIM.annexH);
  check("guggenheim: profile widens as it rises",
    (volumeRadiusAt(rotunda, 2) ?? 0) < (volumeRadiusAt(rotunda, 25) ?? 0) &&
    volumeRadiusAt(rotunda, 28.5) === GUGGENHEIM.capR &&
    volumeRadiusAt(rotunda, 29.5) === GUGGENHEIM.skylightR);
  for (const [y, minR] of [[2, 15.5], [12, 17.2], [25, 19.75], [28.5, 20.4]] as [number, number][]) {
    for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2, Math.PI / 4]) {
      const from: [number, number] =
        [rotunda.x + Math.cos(a) * 45, rotunda.z + Math.sin(a) * 45];
      const end = approach([rotunda], from, [rotunda.x, rotunda.z], y);
      check(`guggenheim flight: blocked at y=${y} angle=${a.toFixed(2)}`,
        Math.hypot(end.x - rotunda.x, end.z - rotunda.z) >= minR + BODY - 0.05);
    }
  }
  check("guggenheim roof: skylight centre, cap ring, off the edge",
    volumeTopAt(rotunda, rotunda.x, rotunda.z) === GUGGENHEIM_SKYLIGHT_TOP &&
    volumeTopAt(rotunda, rotunda.x + 18, rotunda.z) === GUGGENHEIM_ROTUNDA_TOP &&
    volumeTopAt(rotunda, rotunda.x + GUGGENHEIM.capR + 1, rotunda.z) === null);
  check("guggenheim roof: descent over skylight/cap not pushed",
    volumePush(rotunda, rotunda.x, rotunda.z, GUGGENHEIM_SKYLIGHT_TOP - 0.1, BODY) === null &&
    volumePush(rotunda, rotunda.x + 18, rotunda.z, GUGGENHEIM_ROTUNDA_TOP - 0.1, BODY) === null);
  // Annex: side blocked above the rotunda cap, roof landable,
  // descent over it unpushed; no annex volume when not drawn.
  check("guggenheim annex: side blocked at y=30",
    volumePush(annex, annex.x - GUGGENHEIM.annexW / 2 - 0.1, annex.z, 30, BODY) != null &&
    volumePush(annex, annex.x, annex.z + GUGGENHEIM.annexD / 2 + 0.1, 30, BODY) != null);
  check("guggenheim annex: roof top + descent exemption",
    volumeTopAt(annex, annex.x, annex.z) === GUGGENHEIM.annexH &&
    volumePush(annex, annex.x, annex.z, GUGGENHEIM.annexH - 0.1, BODY) === null);
  check("guggenheim: undrawn annex has no volume",
    guggenheimVolumes(2223, -2784, false).length === 1);

  // Same-class audit volumes.
  const globe = unisphereVolume(11841, 1293);
  check("unisphere: globe side blocked, top landable",
    volumePush(globe, globe.x + 17, globe.z, 24, BODY) != null &&
    globe.landable && volumeTopAt(globe, globe.x, globe.z) === 42 &&
    volumePush(globe, globe.x, globe.z, 41.9, BODY) === null);
  const empire = crownVolume("empire", -13, 1064);
  const chrysler = crownVolume("chrysler", 856, 712);
  check("crowns: solid, not landable",
    volumePush(empire, empire.x + 7, empire.z, 330, BODY) != null &&
    volumePush(empire, empire.x + 2, empire.z, 370, BODY) != null &&
    volumePush(chrysler, chrysler.x + 12, chrysler.z, 250, BODY) != null &&
    volumePush(chrysler, chrysler.x + 1.4, chrysler.z, 320, BODY) != null &&
    !empire.landable && !chrysler.landable);
  const pavilionRoof = pavilionRoofVolume();
  check("pavilion roof: pyramid solid, not landable, front clear",
    volumePush(pavilionRoof, pavilionRoof.x, pavilionRoof.z, 20.5, BODY) != null &&
    !pavilionRoof.landable &&
    volumePush(pavilionRoof, pavilionRoof.x, pavilionRoof.z, 23, BODY) === null);

  // Wiring: volumes registered where drawn, spent by flight
  // collision, landing support, walking surface and canopy.
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  check("wiring: flight volumes on the tile runtime",
    game.includes("flightVolumes: FlightVolume[]") &&
    game.includes("colliders, flightVolumes, detailColliders"));
  check("wiring: rose cube/sphere volumes + perimeter colliders",
    game.includes("flightVolumes.push(roseCenterVolume(gx, gz), haydenSphereVolume())") &&
    game.includes("perimeterColliders(\n              x, z, gx, gz, half, half, top)"));
  check("wiring: guggenheim drawn from spec + volumes registered",
    game.includes("GUGGENHEIM.tierBaseR") &&
    game.includes("flightVolumes.push(...guggenheimVolumes(cx, cz, annexDrawn))"));
  check("wiring: audit volumes registered (unisphere, crowns, pavilion)",
    game.includes("flightVolumes.push(unisphereVolume(x, z))") &&
    game.includes("flightVolumes.push(crownVolume(anchor.id, poly.cx, poly.cz))") &&
    game.includes("flightVolumes.push(pavilionRoofVolume())"));
  check("wiring: flight capsule pushes out of volumes",
    game.includes("for (const v of tile.flightVolumes)") &&
    game.includes("volumePush(\n              v, s.x + fx * off, s.z + fz * off, s.y, radius)"));
  check("wiring: landable tops offered to descent + walking",
    game.includes("const top = volumeTopAt(v, x, z);\n        if (top != null) offer(top, null);") &&
    game.includes("Math.abs(top - currentY) <= 1.05"));
  check("wiring: touchdown names the modeled roof",
    game.includes("const modeledRoofAt") &&
    game.includes("modeledRoof?.label ?? building?.name ?? null"));
  check("wiring: canopy blocked by modeled sides",
    game.includes("if (volumePush(v, x, z, s.y, 0.42)) return true;"));
}

console.log(`accuracy-phase3.check: ${checks} checks passed`);
