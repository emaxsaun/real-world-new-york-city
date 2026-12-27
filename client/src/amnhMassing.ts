// AMNH roofline massing as one truth, after the owner's aerial
// playtest 2026-12-26: two plain 15 m square towers with pyramid
// caps rising through the museum roof on the east front, a pyramid
// slab floating behind the Roosevelt pavilion, and the Rose Center
// glass frame + sphere sliced by the generic roof plane.
//
// What the real building is (reference sheet
// docs/landmarks/american-museum-of-natural-history.md):
// - OSM's 46 m is the corner towers of the West 77th Street south
//   range — rounded turret-like towers at the ends of that range,
//   not twin blocks on the Central Park West front.
// - The Rose Center is a 95 ft (29 m) glass cube at the north face
//   enclosing the 87 ft (26.5 m) Hayden Sphere, which nearly fills
//   the cube and is carried on steel legs. It is a volume carved
//   out of the complex, not a frame parked on its roof: the generic
//   footprint extrusion is holed where the cube stands, so no roof
//   plane ever crosses the glass or the sphere.
// - There is no central pavilion pyramid. That piece is deleted,
//   not relocated.
//
// Pure and tested: the tile builder draws exactly these numbers,
// and tests/accuracy-phase3.check.ts asserts containment (sphere
// inside cube, cube inside its roof opening, turrets at the south
// corners and grounded, pavilion roof inside the pavilion plan).

import { AMNH_FRAME } from "./entranceSteps";

/** The generic complex extrusion stands at museum-wing height.
 * The old 26 m cap towered over the 19.2 m Roosevelt pavilion and
 * sliced the Rose Center sphere at its equator; 20 m keeps the
 * pavilion + copper roof the tallest thing on the east front and
 * lets the 29 m cube read above the wings, as it does from 81st. */
export const AMNH_COMPLEX_HEIGHT = 20;

/** Rose Center / Hayden Sphere, at the mapped Hayden node
 * (OSM node 4778356621). Cube 95 ft tall, sphere 87 ft across. */
export const ROSE_CENTER = {
  x: 1027,
  z: -2605,
  /** Glass cube plan side and height, metres. */
  cubeSide: 30,
  cubeHeight: 29,
  /** Hayden Sphere radius and centre height: the sphere nearly
   * fills the cube, its underside just clear of the hall floor. */
  sphereR: 13.25,
  sphereY: 13.8,
  /** Half-side of the opening carved in the generic extrusion:
   * a hand's breadth outside the glass, so the wing walls that
   * abut the cube never z-fight it and no roof plane crosses it. */
  holeHalf: 15.35,
} as const;

/** South-range corner turrets: 150 ft (46 m) to the cap tip. */
export const AMNH_TURRET = {
  r: 7,
  /** Stone shaft top; the slate cone carries it to 46 m. */
  shaftTop: 39,
  capTop: 46,
} as const;

type Pt = readonly [number, number];

function pointInRing(ring: readonly Pt[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i] as Pt;
    const b = ring[j] as Pt;
    if ((a[1] > z) !== (b[1] > z) &&
        x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** The footprint's own grid direction: its longest wall. The Rose
 * cube and its roof opening turn to this grid, never the compass. */
export function footprintGrid(pts: readonly Pt[]): { gx: number; gz: number } {
  let gx = 1, gz = 0, longest = 0;
  for (let i = 0; i < pts.length; i++) {
    const q = pts[i] as Pt;
    const r = pts[(i + 1) % pts.length] as Pt;
    const len = Math.hypot(r[0] - q[0], r[1] - q[1]);
    if (len > longest) {
      longest = len;
      gx = (r[0] - q[0]) / len;
      gz = (r[1] - q[1]) / len;
    }
  }
  return { gx, gz };
}

/** The Rose Center opening as a flat [x,z,...] hole ring for the
 * AMNH footprint, or null when the cube cannot be verified wholly
 * inside the footprint the tile carries — then nothing is carved
 * and the icon pass draws no cube, rather than a glass box
 * intersecting a roof it does not own. */
export function roseCenterHole(pts: readonly Pt[]): number[] | null {
  if (pts.length < 3) return null;
  const { gx, gz } = footprintGrid(pts);
  const h = ROSE_CENTER.holeHalf;
  const corners = ([[-h, -h], [h, -h], [h, h], [-h, h]] as [number, number][])
    .map(([u, v]): [number, number] => [
      ROSE_CENTER.x + gx * u - gz * v,
      ROSE_CENTER.z + gz * u + gx * v,
    ]);
  if (!corners.every(([x, z]) => pointInRing(pts, x, z))) return null;
  return corners.flatMap(([x, z]) => [x, z]);
}

/** Where the two south-range corner turrets stand, solved from the
 * footprint itself: the south-east and south-west corners in the
 * facade frame (u north along Central Park West, v east), each
 * centre pulled toward the centroid so the turret forms the
 * rounded corner of the range — embedded in the mass, grounded,
 * never a block rising through a roof plane mid-frontage.
 * Returns [] when the footprint is too small to be the complex. */
export function amnhTurretCenters(
  pts: readonly Pt[],
): { x: number; z: number; corner: "south-east" | "south-west" }[] {
  if (pts.length < 3) return [];
  const cx = pts.reduce((n, p) => n + p[0], 0) / pts.length;
  const cz = pts.reduce((n, p) => n + p[1], 0) / pts.length;
  const local = pts.map(([x, z]) => ({
    x, z,
    u: (x - cx) * AMNH_FRAME.ax + (z - cz) * AMNH_FRAME.az,
    v: (x - cx) * AMNH_FRAME.nx + (z - cz) * AMNH_FRAME.nz,
  }));
  const uSpan = Math.max(...local.map((p) => p.u)) -
    Math.min(...local.map((p) => p.u));
  const vSpan = Math.max(...local.map((p) => p.v)) -
    Math.min(...local.map((p) => p.v));
  // The complex is ~300 m along the avenue and ~200 m deep; a
  // fragment that cannot be it gets no turrets invented for it.
  if (uSpan < 140 || vSpan < 90) return [];
  const pick = (score: (p: (typeof local)[number]) => number) =>
    local.reduce((best, p) => (score(p) > score(best) ? p : best));
  const out: { x: number; z: number; corner: "south-east" | "south-west" }[] = [];
  for (const [corner, score] of [
    ["south-east", (p: (typeof local)[number]) => -p.u + p.v],
    ["south-west", (p: (typeof local)[number]) => -p.u - p.v],
  ] as const) {
    const vertex = pick(score);
    // Centre inside the corner by most of the radius: the turret
    // rounds the corner instead of standing beside it, and its
    // shaft is embedded in the range for its whole height.
    const pull = AMNH_TURRET.r * 0.62;
    const dx = cx - vertex.x, dz = cz - vertex.z;
    const len = Math.hypot(dx, dz) || 1;
    const x = vertex.x + (dx / len) * pull;
    const z = vertex.z + (dz / len) * pull;
    if (!pointInRing(pts, x, z)) continue;
    if (out.some((q) => Math.hypot(q.x - x, q.z - z) < AMNH_TURRET.r * 3)) continue;
    out.push({ x, z, corner });
  }
  return out;
}

/** The Roosevelt pavilion's copper roof as a rectangular pyramid
 * in facade-local metres: base rectangle inside the pavilion plan
 * (u ±19, v -7..1 in AMNH_MASSES), apex centred. The old roof was
 * a 4-sided cone scaled (25, 8.5) and turned 45°, a rhombus whose
 * points stuck out past both wings — the green slab intersecting
 * everything in the owner's aerial shot. Triangles are
 * [u, y, v] triples, wound outward. */
export const AMNH_PAVILION_ROOF = {
  minU: -18.4, maxU: 18.4, minV: -6.4, maxV: 0.4,
  baseY: 19.2, apexY: 22.4,
} as const;

export function pavilionRoofTriangles(): [number, number, number][][] {
  const { minU, maxU, minV, maxV, baseY, apexY } = AMNH_PAVILION_ROOF;
  const apex: [number, number, number] = [(minU + maxU) / 2, apexY, (minV + maxV) / 2];
  const c: [number, number, number][] = [
    [minU, baseY, minV], [maxU, baseY, minV],
    [maxU, baseY, maxV], [minU, baseY, maxV],
  ];
  // Wound outward in world space: the facade frame (u north,
  // v east) is left-handed against +y, so each face runs
  // corner -> apex -> next corner.
  return [
    [c[0] as [number, number, number], apex, c[1] as [number, number, number]],
    [c[1] as [number, number, number], apex, c[2] as [number, number, number]],
    [c[2] as [number, number, number], apex, c[3] as [number, number, number]],
    [c[3] as [number, number, number], apex, c[0] as [number, number, number]],
  ];
}
