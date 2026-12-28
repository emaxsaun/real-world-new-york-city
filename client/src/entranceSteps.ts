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

/** Every modeled grand-stair recipe, with the world bounds the
 * surface queries gate on. One list so a new Tier 1 front
 * cannot be drawn without its surface, fall landing and spawn
 * top answering at the same point. */
export const STEP_RECIPES = [
  {
    id: "amnh", frame: AMNH_FRAME, steps: AMNH_STEPS,
    minX: 1058, maxX: 1096, minZ: -2598, maxZ: -2542,
  },
  {
    id: "met", frame: MET_FRAME, steps: MET_STEPS,
    minX: 1880, maxX: 2010, minZ: -2480, maxZ: -2270,
  },
] as const;
