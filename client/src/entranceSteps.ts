// Modeled entrance steps as one truth: the boxes the tile builder
// draws, the surface feet stand on, and the colliders that stop a
// side or rear approach are all derived from the same tread list,
// so a portico can never again be drawn solid and walked through.
//
// Pure and tested. A tread is a box in a local frame: `u` runs
// along the facade, `v` runs outward from it, `top` is its walking
// surface. The frame is the building's own grid, not the compass:
// the AMNH front stands on the Central Park West diagonal, and the
// first recipe ignored that — an axis-aligned terrace and column
// row parked ~14 m east of the mapped facade (OSM way 388436810,
// read 2026-12-26: pavilion front at ~(1068,-2572), long facade
// edge (1085.4,-2615.4)->(1062.4,-2574.7)), reading as a
// disconnected column between street and entrance, with open air
// behind it and no colliders on its back face. Owner playtest
// 2026-12-26: "If I walk behind the steps at the museum I can clip
// through it."
//
// Climbing is step-by-step: the surface answers only within one
// riser-and-a-bit of the feet already there, so approaching the
// terrace from the side or behind at street level never teleports
// anyone onto it — the cheek and back colliders stop that walk
// instead, exactly where the stone is. The terrace back edge is
// embedded inside the pavilion mass (minV < 0), so there is no
// gap behind the steps to walk into in the first place.

export interface StepFrame {
  /** Facade-plane origin (world metres). */
  ox: number; oz: number;
  /** Unit vector along the facade (toward +u). */
  ax: number; az: number;
  /** Unit outward normal (toward +v, away from the building). */
  nx: number; nz: number;
}

export interface StepBox {
  /** Local edges: u along the facade, v outward from it. */
  minU: number; maxU: number; minV: number; maxV: number;
  /** Walking surface height of this tread/terrace. */
  top: number;
  kind: "tread" | "terrace";
}

export interface StepCollider {
  x: number; z: number; r: number; y: number; h: number;
}

/** How far above/below the current feet a tread surface may answer.
 * One 0.3 m riser plus margin; the terrace (1.5 m) never answers
 * from the street. Matches the modeled-stair continuity window. */
export const STEP_CONTINUITY = 0.85;

export function localToWorld(
  frame: StepFrame, u: number, v: number,
): { x: number; z: number } {
  return {
    x: frame.ox + frame.ax * u + frame.nx * v,
    z: frame.oz + frame.az * u + frame.nz * v,
  };
}

export function worldToLocal(
  frame: StepFrame, x: number, z: number,
): { u: number; v: number } {
  const dx = x - frame.ox, dz = z - frame.oz;
  return {
    u: dx * frame.ax + dz * frame.az,
    v: dx * frame.nx + dz * frame.nz,
  };
}

/** The AMNH Theodore Roosevelt Memorial front, Central Park West.
 * Origin on the mapped pavilion front; +u north along the facade
 * edge OSM maps ((1085.4,-2615.4)->(1062.4,-2574.7) reversed and
 * normalized), +v outward toward Central Park West. The terrace
 * back (v=-2) is inside the pavilion mass whose front plane is
 * v=1; the steps land at v=17.2, on the mapped entrance path
 * (OSM footway/steps at ~(1088,-2572)) and well west of the
 * Central Park West roadway (centreline ~(1106,-2572)). */
export const AMNH_FRAME: StepFrame = {
  ox: 1068, oz: -2572,
  ax: 0.489, az: -0.872,
  nx: 0.872, nz: 0.489,
};
/** The doors themselves, on the pavilion front plane. */
export const AMNH_DOOR = localToWorld(AMNH_FRAME, 0, 1.2);
/** Defined spawn anchors on the terrace in front of the bronze
 * doors: teleport arrival stands back on the terrace facing the
 * doors, exiting the museum steps out onto the same terrace.
 * Both carry the terrace top as their y — a spawn resolved from
 * street level (y=0) put Fred waist-deep inside the grand stair
 * (owner playtest 2026-12-26: "When teleporting to or exiting
 * the building you're inside the steps"), because the walking
 * surface is continuity-gated and a terrace 1.5 m up never
 * answers a query priced from the sidewalk. */
export const AMNH_TELEPORT_ANCHOR = {
  ...localToWorld(AMNH_FRAME, 0, 11.2), y: 1.5,
};
export const AMNH_EXIT_ANCHOR = {
  ...localToWorld(AMNH_FRAME, 0, 5.4), y: 1.5,
};
/** The sidewalk at the stair foot, on the mapped entrance path:
 * the anchor a street-level arrival uses, clear of the stone. */
export const AMNH_STAIR_BASE_ANCHOR = {
  ...localToWorld(AMNH_FRAME, 0, 18.6), y: 0,
};
export const AMNH_STEPS: StepBox[] = [
  { minU: -18, maxU: 18, minV: -2, maxV: 13, top: 1.5, kind: "terrace" },
  { minU: -17, maxU: 17, minV: 13, maxV: 14.05, top: 1.2, kind: "tread" },
  { minU: -16.5, maxU: 16.5, minV: 14.05, maxV: 15.1, top: 0.9, kind: "tread" },
  { minU: -16, maxU: 16, minV: 15.1, maxV: 16.15, top: 0.6, kind: "tread" },
  { minU: -15.5, maxU: 15.5, minV: 16.15, maxV: 17.2, top: 0.3, kind: "tread" },
];
/** Column positions along the facade (two pairs flanking the arch),
 * standing on the terrace at v=2.4, carrying the entablature
 * segments that tie them back into the pavilion front. */
export const AMNH_COLUMNS_U = [-11.5, -8.5, 8.5, 11.5] as const;
export const AMNH_COLUMN_V = 2.4;

/** The tread/terrace top under a point, or null off the stone.
 * Highest box wins where treads overlap in plan. */
export function stepTopAt(
  frame: StepFrame, steps: StepBox[], x: number, z: number,
): number | null {
  const { u, v } = worldToLocal(frame, x, z);
  let top: number | null = null;
  for (const s of steps) {
    if (u < s.minU || u > s.maxU || v < s.minV || v > s.maxV) continue;
    if (top == null || s.top > top) top = s.top;
  }
  return top;
}

/** The surface feet may occupy here: the tread top, but only when
 * it is reachable from the level the feet are already on. From
 * the street the first tread (0.3) answers, then 0.6, 0.9, 1.2 and
 * the terrace — a climb, never a lift. Descending mirrors it. */
export function stepSurfaceY(
  frame: StepFrame, steps: StepBox[], x: number, z: number,
  currentY: number,
): number | null {
  const top = stepTopAt(frame, steps, x, z);
  if (top == null) return null;
  return Math.abs(top - currentY) <= STEP_CONTINUITY ? top : null;
}

/** A generic modeled entrance stair as the tile builder records
 * it: a ramp surface over drawn treads (brownstone stoop,
 * institutional portico, house porch, subway stairwell). `dx,dz`
 * runs along the facade, `nx,nz` outward; the surface falls from
 * `top` at `topOut` to `bottom` at `bottomOut`. */
export interface StairRamp {
  x: number; z: number; dx: number; dz: number; nx: number; nz: number;
  half: number; top: number; bottom: number; topOut: number; bottomOut: number;
}

/** The ramp surface under a point, or null off the stair. No
 * continuity gate: this is the top of the stone itself, for
 * spawn resolution and falls, not for walking (walking keeps its
 * one-riser-at-a-time window in surfaceAt). */
export function stairRampTopAt(
  stair: StairRamp, x: number, z: number,
): number | null {
  const along = (x - stair.x) * stair.dx + (z - stair.z) * stair.dz;
  const out = (x - stair.x) * stair.nx + (z - stair.z) * stair.nz;
  if (Math.abs(along) > stair.half ||
      out < stair.topOut - 0.25 || out > stair.bottomOut) return null;
  const u = Math.min(1, Math.max(0,
    (out - stair.topOut) / Math.max(0.1, stair.bottomOut - stair.topOut)));
  return stair.top + (stair.bottom - stair.top) * u;
}

/** Where a placed body stands: the highest valid surface at the
 * point, never inside the geometry under it. Teleport arrival,
 * interior exit, respawn and recovery are placements, not walks —
 * they have no "level the feet are already on", so pricing them
 * from street level buried the player in every raised entrance
 * whose top sits more than one riser over the sidewalk (AMNH
 * terrace 1.5 m, stoop 1.3 m, institutional stair 1.18 m).
 * `baseY` is the level the placement already knows (a deck, a
 * roof, the road); entrance tops only ever raise it, so a deck
 * or roof arrival is never pulled down to an entrance below it,
 * and a street arrival on a terrace stands on the terrace. */
export function resolveSpawnY(
  baseY: number,
  entranceTops: readonly (number | null | undefined)[],
): number {
  let y = Number.isFinite(baseY) ? baseY : 0;
  for (const top of entranceTops) {
    if (top != null && Number.isFinite(top) && top > y) y = top;
  }
  return y;
}

/** Colliders on every exposed face of the stone: both side cheeks
 * of every tread and the terrace, the exposed front strips where
 * a lower tread is narrower than the box behind it, and the back
 * face of the highest box — the face the owner clipped through.
 * Circles sit just inside the stone with their top at the tread
 * top: feet already on the tread pass (the collider top is their
 * floor), feet below at the side or behind are stopped by the
 * stone they can see. The climbing face itself carries no
 * colliders — the surface is the way up. */
export function stepColliders(
  frame: StepFrame, steps: StepBox[],
): StepCollider[] {
  const out: StepCollider[] = [];
  const row = (
    u0: number, v0: number, u1: number, v1: number, top: number,
  ) => {
    const span = Math.hypot(u1 - u0, v1 - v0);
    const n = Math.max(1, Math.ceil(span / 1.1));
    for (let i = 0; i <= n; i++) {
      const p = localToWorld(
        frame, u0 + ((u1 - u0) * i) / n, v0 + ((v1 - v0) * i) / n);
      out.push({ x: p.x, z: p.z, r: 0.42, y: 0, h: top });
    }
  };
  const sorted = [...steps].sort((a, b) => b.top - a.top);
  for (const s of sorted) {
    // Side cheeks along both u faces.
    row(s.minU + 0.3, s.minV + 0.3, s.minU + 0.3, s.maxV - 0.3, s.top);
    row(s.maxU - 0.3, s.minV + 0.3, s.maxU - 0.3, s.maxV - 0.3, s.top);
    // Exposed front strip: where a lower tread is narrower than
    // this box, the front face beside it is a wall, not a door.
    const lower = sorted.find((q) => q.top < s.top && q.minV >= s.maxV - 0.01);
    if (lower) {
      if (lower.minU - s.minU >= 0.3)
        row(s.minU + 0.3, s.maxV - 0.3, lower.minU - 0.3, s.maxV - 0.3, s.top);
      if (s.maxU - lower.maxU >= 0.3)
        row(lower.maxU + 0.3, s.maxV - 0.3, s.maxU - 0.3, s.maxV - 0.3, s.top);
    }
  }
  // Back face of the highest box (the terrace): solid from behind
  // even where a recipe leaves it exposed; at AMNH it is also
  // embedded in the pavilion mass, so the colliders sit inside
  // the building and only answer a body that is already wrong.
  const highest = sorted[0];
  if (highest)
    row(highest.minU + 0.3, highest.minV + 0.3,
      highest.maxU - 0.3, highest.minV + 0.3, highest.top);
  return out;
}

/** Perimeter colliders for a modeled facade mass in the same local
 * frame: the pavilion and its wings are solid from the front, the
 * sides and behind, not a decorated plane with air at its back.
 * Circles just inside each face, spaced so their blocked discs
 * (r + player radius 0.38) overlap with no walk-through gap. */
export function massColliders(
  frame: StepFrame,
  rects: { minU: number; maxU: number; minV: number; maxV: number; h: number }[],
): StepCollider[] {
  const out: StepCollider[] = [];
  for (const r of rects) {
    const edges: [number, number, number, number][] = [
      [r.minU + 0.3, r.maxV - 0.3, r.maxU - 0.3, r.maxV - 0.3],
      [r.minU + 0.3, r.minV + 0.3, r.maxU - 0.3, r.minV + 0.3],
      [r.minU + 0.3, r.minV + 0.3, r.minU + 0.3, r.maxV - 0.3],
      [r.maxU - 0.3, r.minV + 0.3, r.maxU - 0.3, r.maxV - 0.3],
    ];
    for (const [u0, v0, u1, v1] of edges) {
      const span = Math.hypot(u1 - u0, v1 - v0);
      const n = Math.max(1, Math.ceil(span / 1.1));
      for (let i = 0; i <= n; i++) {
        const p = localToWorld(
          frame, u0 + ((u1 - u0) * i) / n, v0 + ((v1 - v0) * i) / n);
        out.push({ x: p.x, z: p.z, r: 0.55, y: 0, h: r.h });
      }
    }
  }
  return out;
}

/** The AMNH front masses the tile builder draws, in local metres:
 * the granite pavilion (front plane v=1, back embedded in the
 * mapped footprint) and the recessed brick wings either side.
 * One list for drawing and collision, like the steps. */
export const AMNH_MASSES = [
  { minU: -19, maxU: 19, minV: -7, maxV: 1, h: 19.2, kind: "pavilion" },
  { minU: 19, maxU: 35, minV: -7, maxV: -0.6, h: 14.5, kind: "wing" },
  { minU: -35, maxU: -19, minV: -7, maxV: -0.6, h: 14.5, kind: "wing" },
] as const;

/** Would a walker at street level, pushed out of every collider
 * circle the way game.ts collide() does, end up inside the stone?
 * Test helper mirroring the shipped push rule (blocked disc is
 * collider r + 0.38, colliders whose top is at/below the feet are
 * skipped). Returns the settled position. */
export function settleAgainstColliders(
  colliders: StepCollider[], x: number, z: number, groundY: number,
): { x: number; z: number } {
  let px = x, pz = z;
  for (let pass = 0; pass < 3; pass++) {
    for (const c of colliders) {
      if (groundY >= c.y + c.h - 0.05) continue;
      const dx = px - c.x, dz = pz - c.z;
      const min = c.r + 0.38;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      if (d2 <= 0.000001) { px = c.x + min; continue; }
      const d = Math.sqrt(d2);
      px = c.x + (dx / d) * min;
      pz = c.z + (dz / d) * min;
    }
  }
  return { x: px, z: pz };
}

/** The Met's Fifth Avenue front (Tier 1 recipe, 2026-12-27).
 * Origin on the mapped facade at the Great Hall entrance
 * (OSM relation 3698894 outer ring vertex (1940.6,-2376),
 * entrance=main node 5618087851 on the same vertex); the facade
 * edge through it runs on the Manhattan grid, +u north along
 * Fifth Avenue, +v outward toward the Koch Plaza. The grand
 * staircase is the real one: 13.5 ft (4.1 m) high and 154 ft
 * (47 m) wide (Project for Public Spaces, Metropolitan Museum
 * Steps; Roche Dinkeloo, 1975), flanked by the Koch Plaza
 * fountains, in front of Richard Morris Hunt's 1902 Beaux-Arts
 * facade — central entrance pavilion, low wings set back
 * either side (Met press release, Koch Plaza opening 2014).
 * Terrace back (v=-3) is embedded in the pavilion mass whose
 * front plane is v=0.8, so there is no gap behind the steps;
 * the stair foot lands at v=16.5 on the plaza, well west of
 * the Fifth Avenue roadway. */
export const MET_FRAME: StepFrame = {
  ox: 1940.6, oz: -2376,
  ax: 0.489, az: -0.872,
  nx: 0.872, nz: 0.489,
};
/** The doors themselves, on the pavilion front plane. */
export const MET_DOOR = localToWorld(MET_FRAME, 0, 0.9);
/** Defined spawn anchors on the terrace in front of the doors,
 * carrying the terrace top as their y, like AMNH: teleport
 * arrival stands back on the terrace facing the doors, exiting
 * steps out onto the same terrace. */
export const MET_TELEPORT_ANCHOR = {
  ...localToWorld(MET_FRAME, 0, 4.2), y: 4.1,
};
export const MET_EXIT_ANCHOR = {
  ...localToWorld(MET_FRAME, 0, 2.6), y: 4.1,
};
/** The plaza at the stair foot: the street-level anchor, clear
 * of the stone and the fountains. */
export const MET_STAIR_BASE_ANCHOR = {
  ...localToWorld(MET_FRAME, 0, 18.5), y: 0,
};
export const MET_STEPS: StepBox[] = [
  { minU: -24, maxU: 24, minV: -3, maxV: 5, top: 4.1, kind: "terrace" },
  ...Array.from({ length: 10 }, (_, i) => ({
    minU: -23.5, maxU: 23.5,
    minV: 5 + i * 1.15, maxV: 5 + (i + 1) * 1.15,
    top: Math.round((4.1 - (i + 1) * 0.41) * 100) / 100,
    kind: "tread" as const,
  })),
];
/** Paired columns flanking the central arch, standing on the
 * terrace at v=1.7 and carrying the entablature back into the
 * pavilion front. */
export const MET_COLUMNS_U = [-18, -15, 15, 18] as const;
export const MET_COLUMN_V = 1.7;
/** Koch Plaza fountain basins either side of the staircase. */
export const MET_FOUNTAINS = [
  { u: -40, v: 12, halfU: 11, halfV: 6 },
  { u: 40, v: 12, halfU: 11, halfV: 6 },
] as const;
/** The Met front masses the tile builder draws, in local
 * metres: the limestone entrance pavilion (front plane v=0.8,
 * back embedded in the mapped footprint) and the lower wings
 * set back either side, their fronts dressed on the facade
 * plane the footprint already stands on. One list for drawing
 * and collision, like AMNH. */
export const MET_MASSES = [
  { minU: -27, maxU: 27, minV: -8, maxV: 0.8, h: 23, kind: "pavilion" },
  { minU: 27, maxU: 82, minV: -8, maxV: -0.4, h: 15.5, kind: "wing" },
  { minU: -82, maxU: -27, minV: -8, maxV: -0.4, h: 15.5, kind: "wing" },
] as const;

/** A terrace plus equal-riser treads down to the sidewalk, in
 * the facade frame. The terrace back (minV < 0) is embedded in
 * the pavilion mass, so there is no gap behind the stone. */
function grandStair(
  top: number, halfU: number, terraceMaxV: number,
  treadRun: number, treadHalfU: number,
): StepBox[] {
  const risers = Math.round(top / 0.3);
  const riser = top / risers;
  return [
    { minU: -halfU, maxU: halfU, minV: -3, maxV: terraceMaxV,
      top, kind: "terrace" },
    ...Array.from({ length: risers - 1 }, (_, i) => ({
      minU: -treadHalfU, maxU: treadHalfU,
      minV: terraceMaxV + i * treadRun,
      maxV: terraceMaxV + (i + 1) * treadRun,
      top: Math.round((top - (i + 1) * riser) * 100) / 100,
      kind: "tread" as const,
    })),
  ];
}

export interface FrontMass {
  minU: number; maxU: number; minV: number; maxV: number;
  h: number; kind: string;
}

/** The NYPL Stephen A. Schwarzman Building's Fifth Avenue
 * front (Tier 1 recipe, 2026-12-28). Origin on the mapped
 * main-entrance node (OSM node 1634448982, entrance=main) on
 * the Fifth Avenue facade edge of OSM way 265302076; +u north
 * along Fifth Avenue on the Manhattan grid, +v outward toward
 * the avenue, where the mapped entrance steps (OSM way
 * 702073693) land. Carrère and Hastings' Beaux-Arts marble
 * front: central entrance pavilion with three arches, lower
 * wings either side, the lions Patience (south) and Fortitude
 * (north) flanking the stair foot. Terrace back embedded in
 * the pavilion mass like AMNH/Met. */
export const NYPL_FRAME: StepFrame = {
  ox: 314.6, oz: 555,
  ax: 0.489, az: -0.872,
  nx: 0.872, nz: 0.489,
};
export const NYPL_DOOR = localToWorld(NYPL_FRAME, 0, 0.9);
export const NYPL_TELEPORT_ANCHOR = {
  ...localToWorld(NYPL_FRAME, 0, 3.4), y: 2.7,
};
export const NYPL_EXIT_ANCHOR = {
  ...localToWorld(NYPL_FRAME, 0, 2.2), y: 2.7,
};
export const NYPL_STAIR_BASE_ANCHOR = {
  ...localToWorld(NYPL_FRAME, 0, 13.2), y: 0,
};
export const NYPL_STEPS: StepBox[] = grandStair(2.7, 15, 4, 0.95, 14.5);
export const NYPL_COLUMNS_U = [-12, -6, 6, 12] as const;
export const NYPL_COLUMN_V = 1.3;
/** The lions at the stair foot: Fortitude north (+u), Patience
 * south, on their pedestals beside the bottom tread. */
export const NYPL_LIONS_U = [-13.5, 13.5] as const;
export const NYPL_LION_V = 10.8;
export const NYPL_MASSES: FrontMass[] = [
  { minU: -18, maxU: 18, minV: -8, maxV: 0.8, h: 22, kind: "pavilion" },
  { minU: 18, maxU: 62, minV: -8, maxV: -0.4, h: 19, kind: "wing" },
  { minU: -62, maxU: -18, minV: -8, maxV: -0.4, h: 19, kind: "wing" },
];

/** The Brooklyn Museum's Eastern Parkway front (Tier 1
 * recipe, 2026-12-28). Origin on the mapped main-entrance
 * node (OSM node 13162999856) on the north facade edge of
 * OSM way 1432069915; +u west along Eastern Parkway, +v
 * outward north toward the parkway plaza. McKim, Mead &
 * White's Beaux-Arts portico front with the glass entrance
 * pavilion integrated between its columns — the glass is the
 * door wall, not a box slapped on the stone — and the broad
 * plaza stair the sheet's next-recipe note asked for. */
export const BROOKLYN_MUSEUM_FRAME: StepFrame = {
  ox: 1825.8, oz: 9623.2,
  ax: -0.978, az: 0.21,
  nx: -0.21, nz: -0.978,
};
export const BROOKLYN_MUSEUM_DOOR =
  localToWorld(BROOKLYN_MUSEUM_FRAME, 0, 0.9);
export const BROOKLYN_MUSEUM_TELEPORT_ANCHOR = {
  ...localToWorld(BROOKLYN_MUSEUM_FRAME, 0, 4.6), y: 1.8,
};
export const BROOKLYN_MUSEUM_EXIT_ANCHOR = {
  ...localToWorld(BROOKLYN_MUSEUM_FRAME, 0, 2.8), y: 1.8,
};
export const BROOKLYN_MUSEUM_STAIR_BASE_ANCHOR = {
  ...localToWorld(BROOKLYN_MUSEUM_FRAME, 0, 13.4), y: 0,
};
export const BROOKLYN_MUSEUM_STEPS: StepBox[] =
  grandStair(1.8, 20, 6, 1.1, 19.5);
export const BROOKLYN_MUSEUM_COLUMNS_U =
  [-20, -12, -4, 4, 12, 20] as const;
export const BROOKLYN_MUSEUM_COLUMN_V = 2.3;
export const BROOKLYN_MUSEUM_MASSES: FrontMass[] = [
  { minU: -24, maxU: 24, minV: -9, maxV: 0.8, h: 25, kind: "pavilion" },
  { minU: 24, maxU: 58, minV: -9, maxV: -0.4, h: 21, kind: "wing" },
  { minU: -58, maxU: -24, minV: -9, maxV: -0.4, h: 21, kind: "wing" },
];

/** Federal Hall's Broad Street front (Tier 1 recipe,
 * 2026-12-28). Origin at the midpoint of the mapped
 * north-west facade edge of OSM way 109337830
 * ((-2084.9,5614.3)->(-2112.5,5651.7), 46.5 m, height 19.3 m
 * in the mapped tags); +u south-west along the front, +v
 * outward north-west toward Broad Street. The Greek Revival
 * portico: eight Doric columns carrying the pediment, the
 * broad stair, and Washington's statue on its pedestal at
 * the terrace front — spawn anchors step aside of him. */
export const FEDERAL_HALL_FRAME: StepFrame = {
  ox: -2098.7, oz: 5633,
  ax: -0.594, az: 0.804,
  nx: -0.804, nz: -0.594,
};
export const FEDERAL_HALL_DOOR =
  localToWorld(FEDERAL_HALL_FRAME, 0, 0.9);
export const FEDERAL_HALL_TELEPORT_ANCHOR = {
  ...localToWorld(FEDERAL_HALL_FRAME, -10, 3.4), y: 3.3,
};
export const FEDERAL_HALL_EXIT_ANCHOR = {
  ...localToWorld(FEDERAL_HALL_FRAME, 10, 3.4), y: 3.3,
};
export const FEDERAL_HALL_STAIR_BASE_ANCHOR = {
  ...localToWorld(FEDERAL_HALL_FRAME, 0, 15), y: 0,
};
export const FEDERAL_HALL_STEPS: StepBox[] =
  grandStair(3.3, 16, 5, 0.85, 15.5);
export const FEDERAL_HALL_COLUMNS_U =
  [-17.5, -12.5, -7.5, -2.5, 2.5, 7.5, 12.5, 17.5] as const;
export const FEDERAL_HALL_COLUMN_V = 2.5;
export const FEDERAL_HALL_MASSES: FrontMass[] = [
  { minU: -20, maxU: 20, minV: -10, maxV: 0.8, h: 19.3, kind: "pavilion" },
  { minU: 20, maxU: 23.5, minV: -10, maxV: -0.4, h: 16, kind: "wing" },
  { minU: -23.5, maxU: -20, minV: -10, maxV: -0.4, h: 16, kind: "wing" },
];

/** New York City Hall's front (Tier 1 recipe, 2026-12-28).
 * Origin on the mapped main-entrance node (OSM node
 * 9368527083, entrance=main) on the south-west facade of OSM
 * way 575213527; +u south-east along the front, +v outward
 * south-west toward City Hall Park and Broadway, where the
 * mapped front steps (OSM ways 1015670169/170/172) descend.
 * The Federal-style marble front: central pavilion recessed
 * between projecting wings (mapped wing fronts at v=4.4),
 * broad stair to the terrace. Terrace back embedded in the
 * pavilion mass like AMNH/Met. */
export const CITY_HALL_FRAME: StepFrame = {
  ox: -1736, oz: 5049.3,
  ax: 0.829, az: 0.559,
  nx: -0.559, nz: 0.829,
};
export const CITY_HALL_DOOR = localToWorld(CITY_HALL_FRAME, 0, 0.9);
export const CITY_HALL_TELEPORT_ANCHOR = {
  ...localToWorld(CITY_HALL_FRAME, 0, 3.4), y: 2.4,
};
export const CITY_HALL_EXIT_ANCHOR = {
  ...localToWorld(CITY_HALL_FRAME, 0, 2.2), y: 2.4,
};
export const CITY_HALL_STAIR_BASE_ANCHOR = {
  ...localToWorld(CITY_HALL_FRAME, 0, 12.2), y: 0,
};
export const CITY_HALL_STEPS: StepBox[] =
  grandStair(2.4, 14, 4.5, 0.9, 13.5);
export const CITY_HALL_COLUMNS_U = [-9, -6, 6, 9] as const;
export const CITY_HALL_COLUMN_V = 1.6;
export const CITY_HALL_MASSES: FrontMass[] = [
  { minU: -16, maxU: 16, minV: -9, maxV: 0.8, h: 17, kind: "pavilion" },
  { minU: 16, maxU: 33, minV: -9, maxV: 4.2, h: 15, kind: "wing" },
  { minU: -33, maxU: -16, minV: -9, maxV: 4.2, h: 15, kind: "wing" },
];

/** Columbia's Low Memorial Library south front (Tier 1
 * recipe, 2026-12-28). Origin on the mapped main-entrance
 * node (OSM node 3347295524, entrance=main) on the south
 * facade of OSM way 274995757 (height 20 m in mapped tags);
 * +u east along the front on the Manhattan grid, +v outward
 * south over the Low Library Steps (OSM ways 726177750,
 * 387468092) toward College Walk. Ten Ionic columns under
 * the pediment, Alma Mater on the stair — spawn anchors
 * step aside of her, like Washington at Federal Hall. */
export const LOW_LIBRARY_FRAME: StepFrame = {
  ox: 1979.6, oz: -5564.5,
  ax: 0.874, az: 0.485,
  nx: -0.485, nz: 0.874,
};
export const LOW_LIBRARY_DOOR =
  localToWorld(LOW_LIBRARY_FRAME, 0, 0.9);
export const LOW_LIBRARY_TELEPORT_ANCHOR = {
  ...localToWorld(LOW_LIBRARY_FRAME, -10, 4.2), y: 3.6,
};
export const LOW_LIBRARY_EXIT_ANCHOR = {
  ...localToWorld(LOW_LIBRARY_FRAME, 10, 4.2), y: 3.6,
};
export const LOW_LIBRARY_STAIR_BASE_ANCHOR = {
  ...localToWorld(LOW_LIBRARY_FRAME, 0, 18.6), y: 0,
};
export const LOW_LIBRARY_STEPS: StepBox[] =
  grandStair(3.6, 20, 6, 1.0, 19.5);
export const LOW_LIBRARY_COLUMNS_U =
  [-18, -14, -10, -6, -2, 2, 6, 10, 14, 18] as const;
export const LOW_LIBRARY_COLUMN_V = 2.6;
export const LOW_LIBRARY_MASSES: FrontMass[] = [
  { minU: -22, maxU: 22, minV: -10, maxV: 0.8, h: 20, kind: "pavilion" },
  { minU: 22, maxU: 30, minV: -10, maxV: -0.4, h: 16, kind: "wing" },
  { minU: -30, maxU: -22, minV: -10, maxV: -0.4, h: 16, kind: "wing" },
];

/** The New York Stock Exchange Broad Street front (Tier 1
 * recipe, 2026-12-28). Origin at the midpoint of the mapped
 * west facade chain of OSM way 278053530
 * ((-2199.7,5690.6)->(-2171.2,5633.6)); +u south-west along
 * Broad Street, +v outward north-west over the portico
 * steps. Six Corinthian columns carrying the pediment —
 * the modeled geometry the sheet's next-recipe note asked
 * for, over the photo front. */
export const NYSE_FRAME: StepFrame = {
  ox: -2185.5, oz: 5662.1,
  ax: -0.447, az: 0.894,
  nx: -0.894, nz: -0.447,
};
export const NYSE_DOOR = localToWorld(NYSE_FRAME, 0, 0.9);
export const NYSE_TELEPORT_ANCHOR = {
  ...localToWorld(NYSE_FRAME, 0, 3.0), y: 2.1,
};
export const NYSE_EXIT_ANCHOR = {
  ...localToWorld(NYSE_FRAME, 0, 2.0), y: 2.1,
};
export const NYSE_STAIR_BASE_ANCHOR = {
  ...localToWorld(NYSE_FRAME, 0, 10.6), y: 0,
};
export const NYSE_STEPS: StepBox[] =
  grandStair(2.1, 16, 4, 0.85, 15.5);
export const NYSE_COLUMNS_U = [-15, -9, -3, 3, 9, 15] as const;
export const NYSE_COLUMN_V = 2.4;
export const NYSE_MASSES: FrontMass[] = [
  { minU: -19, maxU: 19, minV: -10, maxV: 0.8, h: 24, kind: "pavilion" },
  { minU: 19, maxU: 37, minV: -10, maxV: -0.4, h: 20, kind: "wing" },
  { minU: -33, maxU: -19, minV: -10, maxV: -0.4, h: 20, kind: "wing" },
];

/** Brooklyn Public Library Central Library's Grand Army Plaza
 * front (Tier 1 recipe, 2026-12-28). Origin on the mapped
 * main-entrance node (OSM node 6168939576, entrance=main) on
 * the concave entrance facade of OSM way 250229992 (10 Grand
 * Army Plaza, height 29.3 m in mapped tags); +u north-east
 * along the facade curve, +v outward north-west toward the
 * plaza, where the mapped entrance steps (OSM way
 * 1125517615, 6 steps) land. The Art Deco limestone front
 * with its gilded screen over the doors — no portico columns,
 * the screen is the identity. Terrace back embedded in the
 * pavilion mass like AMNH/Met. */
export const BPL_CENTRAL_FRAME: StepFrame = {
  ox: 1439.9, oz: 9517.1,
  ax: 0.537, az: -0.844,
  nx: -0.844, nz: -0.537,
};
export const BPL_CENTRAL_DOOR =
  localToWorld(BPL_CENTRAL_FRAME, 0, 0.9);
export const BPL_CENTRAL_TELEPORT_ANCHOR = {
  ...localToWorld(BPL_CENTRAL_FRAME, 0, 3.4), y: 1.8,
};
export const BPL_CENTRAL_EXIT_ANCHOR = {
  ...localToWorld(BPL_CENTRAL_FRAME, 0, 2.2), y: 1.8,
};
export const BPL_CENTRAL_STAIR_BASE_ANCHOR = {
  ...localToWorld(BPL_CENTRAL_FRAME, 0, 11.4), y: 0,
};
export const BPL_CENTRAL_STEPS: StepBox[] =
  grandStair(1.8, 16, 5, 1.0, 15.5);
export const BPL_CENTRAL_COLUMNS_U = [] as const;
export const BPL_CENTRAL_COLUMN_V = 2.2;
export const BPL_CENTRAL_MASSES: FrontMass[] = [
  { minU: -18, maxU: 18, minV: -9, maxV: 0.8, h: 24, kind: "pavilion" },
  { minU: 18, maxU: 30, minV: -12, maxV: -2.5, h: 18, kind: "wing" },
  { minU: -30, maxU: -18, minV: -12, maxV: -2.5, h: 18, kind: "wing" },
];

/** St. Patrick's Cathedral's Fifth Avenue front (Tier 1
 * recipe, 2026-12-28). Origin at the midpoint of the mapped
 * west facade edge of OSM way 266010379 (625 Fifth Avenue,
 * height 42 m in mapped tags; the twin spires rise 329.5 ft
 * in the reference sheet); +u north along Fifth Avenue on
 * the Manhattan grid, +v outward west toward the avenue.
 * Gothic Revival marble: twin towers and spires flanking
 * the rose window and bronze doors, a short flight of steps
 * — no portico, the towers are the identity. */
export const ST_PATRICKS_FRAME: StepFrame = {
  ox: 739, oz: -83.2,
  ax: 0.489, az: -0.872,
  nx: -0.872, nz: -0.489,
};
export const ST_PATRICKS_DOOR =
  localToWorld(ST_PATRICKS_FRAME, 0, 0.9);
export const ST_PATRICKS_TELEPORT_ANCHOR = {
  ...localToWorld(ST_PATRICKS_FRAME, 0, 2.6), y: 1.2,
};
export const ST_PATRICKS_EXIT_ANCHOR = {
  ...localToWorld(ST_PATRICKS_FRAME, 0, 1.9), y: 1.2,
};
export const ST_PATRICKS_STAIR_BASE_ANCHOR = {
  ...localToWorld(ST_PATRICKS_FRAME, 0, 7.6), y: 0,
};
export const ST_PATRICKS_STEPS: StepBox[] =
  grandStair(1.2, 14, 3.5, 0.9, 13.5);
export const ST_PATRICKS_COLUMNS_U = [] as const;
export const ST_PATRICKS_COLUMN_V = 2.0;
export const ST_PATRICKS_MASSES: FrontMass[] = [
  { minU: -17, maxU: 17, minV: -10, maxV: 0.8, h: 34, kind: "pavilion" },
  { minU: 17, maxU: 21, minV: -10, maxV: -5, h: 24, kind: "wing" },
  { minU: -21, maxU: -17, minV: -10, maxV: -5, h: 24, kind: "wing" },
];

/** Grant's Tomb's south front (Tier 1 recipe, 2026-12-28).
 * Origin at the midpoint of the mapped south facade edge of
 * OSM way 271922197 (501 Riverside Drive, height 46.9 m in
 * mapped tags); +u east-south-east along the front on the
 * street grid, +v outward south toward West 122nd Street
 * and Riverside Drive. The domed mausoleum: six-column
 * portico and pediment under the dome, broad stair to the
 * terrace. */
export const GRANTS_TOMB_FRAME: StepFrame = {
  ox: 1888.2, oz: -6160.6,
  ax: 0.934, az: 0.359,
  nx: -0.359, nz: 0.934,
};
export const GRANTS_TOMB_DOOR =
  localToWorld(GRANTS_TOMB_FRAME, 0, 0.9);
export const GRANTS_TOMB_TELEPORT_ANCHOR = {
  ...localToWorld(GRANTS_TOMB_FRAME, 0, 3.2), y: 3.0,
};
export const GRANTS_TOMB_EXIT_ANCHOR = {
  ...localToWorld(GRANTS_TOMB_FRAME, 0, 2.2), y: 3.0,
};
export const GRANTS_TOMB_STAIR_BASE_ANCHOR = {
  ...localToWorld(GRANTS_TOMB_FRAME, 0, 14), y: 0,
};
export const GRANTS_TOMB_STEPS: StepBox[] =
  grandStair(3.0, 13, 4.5, 0.9, 12.5);
export const GRANTS_TOMB_COLUMNS_U =
  [-12.5, -7.5, -2.5, 2.5, 7.5, 12.5] as const;
export const GRANTS_TOMB_COLUMN_V = 2.4;
export const GRANTS_TOMB_MASSES: FrontMass[] = [
  { minU: -15, maxU: 15, minV: -10, maxV: 0.8, h: 18, kind: "pavilion" },
  { minU: 15, maxU: 19, minV: -10, maxV: -0.4, h: 14, kind: "wing" },
  { minU: -19, maxU: -15, minV: -10, maxV: -0.4, h: 14, kind: "wing" },
];

/** The Cathedral of Saint John the Divine's west front
 * (Tier 1 recipe, final batch 2026-12-28). Origin on the
 * mapped main-entrance node (OSM node 1810077295,
 * entrance=main) on the west front of OSM relation 3624833
 * (1047 Amsterdam Avenue, height 51.4 m in mapped tags);
 * +u south along the front on the cathedral's own axis
 * (the nave runs east-south-east on the Morningside grid),
 * +v outward west-north-west toward Amsterdam Avenue.
 * The unfinished Gothic west front: three portals and the
 * great rose window between twin tower stubs that never
 * got their spires — no portico, the towers and rose are
 * the identity. Terrace back embedded in the pavilion
 * mass like AMNH/Met. */
export const ST_JOHN_DIVINE_FRAME: StepFrame = {
  ox: 1930.5, oz: -5131.4,
  ax: -0.475, az: 0.88,
  nx: -0.88, nz: -0.475,
};
export const ST_JOHN_DIVINE_DOOR =
  localToWorld(ST_JOHN_DIVINE_FRAME, 0, 0.9);
export const ST_JOHN_DIVINE_TELEPORT_ANCHOR = {
  ...localToWorld(ST_JOHN_DIVINE_FRAME, 0, 3.4), y: 2.4,
};
export const ST_JOHN_DIVINE_EXIT_ANCHOR = {
  ...localToWorld(ST_JOHN_DIVINE_FRAME, 0, 2.2), y: 2.4,
};
export const ST_JOHN_DIVINE_STAIR_BASE_ANCHOR = {
  ...localToWorld(ST_JOHN_DIVINE_FRAME, 0, 13), y: 0,
};
export const ST_JOHN_DIVINE_STEPS: StepBox[] =
  grandStair(2.4, 17, 4.5, 0.95, 16.5);
export const ST_JOHN_DIVINE_COLUMNS_U = [] as const;
export const ST_JOHN_DIVINE_COLUMN_V = 2.2;
export const ST_JOHN_DIVINE_MASSES: FrontMass[] = [
  { minU: -19, maxU: 19, minV: -10, maxV: 0.8, h: 34, kind: "pavilion" },
  { minU: 19, maxU: 30, minV: -10, maxV: -0.4, h: 26, kind: "wing" },
  { minU: -30, maxU: -19, minV: -10, maxV: -0.4, h: 26, kind: "wing" },
];

/** The Alexander Hamilton U.S. Custom House's Bowling
 * Green front (Tier 1 recipe, final batch 2026-12-28).
 * Origin on the mapped main-entrance node (OSM node
 * 1693416827, entrance=main) on the north facade of OSM
 * relation 3695753 (1 Bowling Green, height 29 m in
 * mapped tags); +u east along the front, +v outward north
 * toward Bowling Green, where the mapped entrance steps
 * (OSM ways 823217831, 13 steps, and 823217834, 7 steps)
 * land about 8 m out. Cass Gilbert's Beaux-Arts front:
 * Corinthian colonnade and pediment over the grand
 * staircase, Daniel Chester French's Four Continents
 * statues flanking it. Terrace back embedded in the
 * pavilion mass like AMNH/Met. */
export const CUSTOM_HOUSE_FRAME: StepFrame = {
  ox: -2381.7, oz: 5959.6,
  ax: 0.9999, az: 0.0139,
  nx: 0.0139, nz: -0.9999,
};
export const CUSTOM_HOUSE_DOOR =
  localToWorld(CUSTOM_HOUSE_FRAME, 0, 0.9);
export const CUSTOM_HOUSE_TELEPORT_ANCHOR = {
  ...localToWorld(CUSTOM_HOUSE_FRAME, 0, 2.6), y: 3.0,
};
export const CUSTOM_HOUSE_EXIT_ANCHOR = {
  ...localToWorld(CUSTOM_HOUSE_FRAME, 0, 1.8), y: 3.0,
};
export const CUSTOM_HOUSE_STAIR_BASE_ANCHOR = {
  ...localToWorld(CUSTOM_HOUSE_FRAME, 0, 10.6), y: 0,
};
export const CUSTOM_HOUSE_STEPS: StepBox[] =
  grandStair(3.0, 16, 3.5, 0.6, 12.5);
export const CUSTOM_HOUSE_COLUMNS_U =
  [-21, -15, -9, -3, 3, 9, 15, 21] as const;
export const CUSTOM_HOUSE_COLUMN_V = 2.2;
export const CUSTOM_HOUSE_MASSES: FrontMass[] = [
  { minU: -25, maxU: 25, minV: -10, maxV: 0.8, h: 29, kind: "pavilion" },
  { minU: 25, maxU: 29, minV: -10, maxV: -0.4, h: 24, kind: "wing" },
  { minU: -29, maxU: -25, minV: -10, maxV: -0.4, h: 24, kind: "wing" },
];

/** Trinity Church's Broadway front (Tier 1 recipe, final
 * batch 2026-12-28). Origin on the mapped main-entrance
 * node (OSM node 10301699116, entrance=main) on the east
 * front of OSM way 278039453 (89 Broadway at Wall
 * Street, Richard Upjohn, Gothic Revival); +u south
 * along the Broadway front, +v outward east toward
 * Broadway and the head of Wall Street. The brownstone
 * church front under its single spire — the tallest
 * building in the city when it was consecrated in 1846 —
 * with the porch steps down to the Broadway sidewalk.
 * Terrace back embedded in the pavilion mass like
 * AMNH/Met, at Trinity's own smaller scale. */
export const TRINITY_CHURCH_FRAME: StepFrame = {
  ox: -2221.5, oz: 5581,
  ax: -0.53, az: 0.85,
  nx: 0.85, nz: 0.53,
};
export const TRINITY_CHURCH_DOOR =
  localToWorld(TRINITY_CHURCH_FRAME, 0, 0.9);
export const TRINITY_CHURCH_TELEPORT_ANCHOR = {
  ...localToWorld(TRINITY_CHURCH_FRAME, 0, 2.6), y: 1.5,
};
export const TRINITY_CHURCH_EXIT_ANCHOR = {
  ...localToWorld(TRINITY_CHURCH_FRAME, 0, 1.9), y: 1.5,
};
export const TRINITY_CHURCH_STAIR_BASE_ANCHOR = {
  ...localToWorld(TRINITY_CHURCH_FRAME, 0, 8.8), y: 0,
};
export const TRINITY_CHURCH_STEPS: StepBox[] =
  grandStair(1.5, 10, 3.5, 0.9, 9.5);
export const TRINITY_CHURCH_COLUMNS_U = [] as const;
export const TRINITY_CHURCH_COLUMN_V = 2.0;
export const TRINITY_CHURCH_MASSES: FrontMass[] = [
  { minU: -11, maxU: 11, minV: -9, maxV: 0.8, h: 18, kind: "pavilion" },
  { minU: 11, maxU: 16, minV: -9, maxV: -0.4, h: 14, kind: "wing" },
  { minU: -16, maxU: -11, minV: -9, maxV: -0.4, h: 14, kind: "wing" },
];

/** One modeled Tier 1 front: frame, steps, masses, columns
 * and the defined spawn anchors, with the world bounds the
 * surface queries gate on. One list so a new Tier 1 front
 * cannot be drawn without its surface, fall landing, spawn
 * top, teleport arrival and interior exit answering at the
 * same point. */
export interface StepRecipe {
  id: string;
  frame: StepFrame;
  steps: StepBox[];
  masses: readonly FrontMass[];
  columnsU: readonly number[];
  columnV: number;
  teleport: { x: number; z: number; y: number };
  exit: { x: number; z: number; y: number };
  minX: number; maxX: number; minZ: number; maxZ: number;
}

export const STEP_RECIPES: StepRecipe[] = [
  {
    id: "amnh", frame: AMNH_FRAME, steps: AMNH_STEPS,
    masses: AMNH_MASSES, columnsU: AMNH_COLUMNS_U,
    columnV: AMNH_COLUMN_V,
    teleport: AMNH_TELEPORT_ANCHOR, exit: AMNH_EXIT_ANCHOR,
    minX: 1058, maxX: 1096, minZ: -2598, maxZ: -2542,
  },
  {
    id: "met", frame: MET_FRAME, steps: MET_STEPS,
    masses: MET_MASSES, columnsU: MET_COLUMNS_U,
    columnV: MET_COLUMN_V,
    teleport: MET_TELEPORT_ANCHOR, exit: MET_EXIT_ANCHOR,
    minX: 1880, maxX: 2010, minZ: -2480, maxZ: -2270,
  },
  {
    id: "nypl", frame: NYPL_FRAME, steps: NYPL_STEPS,
    masses: NYPL_MASSES, columnsU: NYPL_COLUMNS_U,
    columnV: NYPL_COLUMN_V,
    teleport: NYPL_TELEPORT_ANCHOR, exit: NYPL_EXIT_ANCHOR,
    minX: 240, maxX: 390, minZ: 460, maxZ: 650,
  },
  {
    id: "brooklyn-museum", frame: BROOKLYN_MUSEUM_FRAME,
    steps: BROOKLYN_MUSEUM_STEPS, masses: BROOKLYN_MUSEUM_MASSES,
    columnsU: BROOKLYN_MUSEUM_COLUMNS_U,
    columnV: BROOKLYN_MUSEUM_COLUMN_V,
    teleport: BROOKLYN_MUSEUM_TELEPORT_ANCHOR,
    exit: BROOKLYN_MUSEUM_EXIT_ANCHOR,
    minX: 1740, maxX: 1910, minZ: 9550, maxZ: 9700,
  },
  {
    id: "federal-hall", frame: FEDERAL_HALL_FRAME,
    steps: FEDERAL_HALL_STEPS, masses: FEDERAL_HALL_MASSES,
    columnsU: FEDERAL_HALL_COLUMNS_U,
    columnV: FEDERAL_HALL_COLUMN_V,
    teleport: FEDERAL_HALL_TELEPORT_ANCHOR,
    exit: FEDERAL_HALL_EXIT_ANCHOR,
    minX: -2160, maxX: -2040, minZ: 5570, maxZ: 5700,
  },
  {
    id: "city-hall", frame: CITY_HALL_FRAME,
    steps: CITY_HALL_STEPS, masses: CITY_HALL_MASSES,
    columnsU: CITY_HALL_COLUMNS_U, columnV: CITY_HALL_COLUMN_V,
    teleport: CITY_HALL_TELEPORT_ANCHOR,
    exit: CITY_HALL_EXIT_ANCHOR,
    minX: -1800, maxX: -1660, minZ: 4980, maxZ: 5120,
  },
  {
    id: "low-library", frame: LOW_LIBRARY_FRAME,
    steps: LOW_LIBRARY_STEPS, masses: LOW_LIBRARY_MASSES,
    columnsU: LOW_LIBRARY_COLUMNS_U,
    columnV: LOW_LIBRARY_COLUMN_V,
    teleport: LOW_LIBRARY_TELEPORT_ANCHOR,
    exit: LOW_LIBRARY_EXIT_ANCHOR,
    minX: 1900, maxX: 2060, minZ: -5630, maxZ: -5490,
  },
  {
    id: "nyse", frame: NYSE_FRAME, steps: NYSE_STEPS,
    masses: NYSE_MASSES, columnsU: NYSE_COLUMNS_U,
    columnV: NYSE_COLUMN_V,
    teleport: NYSE_TELEPORT_ANCHOR, exit: NYSE_EXIT_ANCHOR,
    minX: -2260, maxX: -2110, minZ: 5590, maxZ: 5740,
  },
  {
    id: "bpl-central", frame: BPL_CENTRAL_FRAME,
    steps: BPL_CENTRAL_STEPS, masses: BPL_CENTRAL_MASSES,
    columnsU: BPL_CENTRAL_COLUMNS_U,
    columnV: BPL_CENTRAL_COLUMN_V,
    teleport: BPL_CENTRAL_TELEPORT_ANCHOR,
    exit: BPL_CENTRAL_EXIT_ANCHOR,
    minX: 1370, maxX: 1510, minZ: 9440, maxZ: 9590,
  },
  {
    id: "st-patricks", frame: ST_PATRICKS_FRAME,
    steps: ST_PATRICKS_STEPS, masses: ST_PATRICKS_MASSES,
    columnsU: ST_PATRICKS_COLUMNS_U,
    columnV: ST_PATRICKS_COLUMN_V,
    teleport: ST_PATRICKS_TELEPORT_ANCHOR,
    exit: ST_PATRICKS_EXIT_ANCHOR,
    minX: 670, maxX: 810, minZ: -160, maxZ: -10,
  },
  {
    id: "grants-tomb", frame: GRANTS_TOMB_FRAME,
    steps: GRANTS_TOMB_STEPS, masses: GRANTS_TOMB_MASSES,
    columnsU: GRANTS_TOMB_COLUMNS_U,
    columnV: GRANTS_TOMB_COLUMN_V,
    teleport: GRANTS_TOMB_TELEPORT_ANCHOR,
    exit: GRANTS_TOMB_EXIT_ANCHOR,
    minX: 1820, maxX: 1960, minZ: -6230, maxZ: -6090,
  },
  {
    id: "st-john-divine", frame: ST_JOHN_DIVINE_FRAME,
    steps: ST_JOHN_DIVINE_STEPS, masses: ST_JOHN_DIVINE_MASSES,
    columnsU: ST_JOHN_DIVINE_COLUMNS_U,
    columnV: ST_JOHN_DIVINE_COLUMN_V,
    teleport: ST_JOHN_DIVINE_TELEPORT_ANCHOR,
    exit: ST_JOHN_DIVINE_EXIT_ANCHOR,
    minX: 1860, maxX: 2000, minZ: -5200, maxZ: -5060,
  },
  {
    id: "custom-house", frame: CUSTOM_HOUSE_FRAME,
    steps: CUSTOM_HOUSE_STEPS, masses: CUSTOM_HOUSE_MASSES,
    columnsU: CUSTOM_HOUSE_COLUMNS_U,
    columnV: CUSTOM_HOUSE_COLUMN_V,
    teleport: CUSTOM_HOUSE_TELEPORT_ANCHOR,
    exit: CUSTOM_HOUSE_EXIT_ANCHOR,
    minX: -2450, maxX: -2310, minZ: 5890, maxZ: 6030,
  },
  {
    id: "trinity-church", frame: TRINITY_CHURCH_FRAME,
    steps: TRINITY_CHURCH_STEPS, masses: TRINITY_CHURCH_MASSES,
    columnsU: TRINITY_CHURCH_COLUMNS_U,
    columnV: TRINITY_CHURCH_COLUMN_V,
    teleport: TRINITY_CHURCH_TELEPORT_ANCHOR,
    exit: TRINITY_CHURCH_EXIT_ANCHOR,
    minX: -2295, maxX: -2165, minZ: 5510, maxZ: 5650,
  },
];

export function stepRecipeFor(id: string): StepRecipe | null {
  return STEP_RECIPES.find((r) => r.id === id) ?? null;
}
