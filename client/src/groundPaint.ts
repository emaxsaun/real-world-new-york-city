// Road paint is a decal on the road a body stands on, not another storey
// of the ground stack. The old global bands put lane paint at 0.285-0.373 m
// and crosswalks at 0.390-0.453 m while feet followed asphalt at roughly
// 0.095-0.183 m: the zebra plane visibly sliced through shoes and ankles
// (Broadway at West 89th, 2026-12-17), and lane dashes ran straight through
// the stripes. Paint now takes the highest drawn ground surface actually
// under it, plus a small depth separation, and dashes that would enter a
// mapped crosswalk are not drawn at all.

export const LANE_PAINT_LIFT = 0.014;
export const CROSSWALK_LIFT = 0.018;
/** Two zebra rectangles that really overlap (a diagonal avenue meeting a
 * cross street) keep at least this much depth between their planes. */
export const CROSSWALK_SEPARATION = 0.008;
export const CROSSWALK_HALF_LENGTH = 1.7;

export interface PaintRect {
  /** Centre of the drawn rectangle. */
  cx: number;
  cz: number;
  /** Unit vector along the road (the stripes' long axis). */
  dx: number;
  dz: number;
  halfLength: number;
  halfWidth: number;
}

/** Segment against an oriented rectangle, by slab clipping in the
 * rectangle's own coordinates. A dash is tested as the segment it is, not
 * by its centre, so a long solid line cannot sneak an end into the zebra. */
export function segmentHitsPaintRect(
  ax: number, az: number, bx: number, bz: number,
  rect: PaintRect, pad = 0,
): boolean {
  const nx = -rect.dz, nz = rect.dx;
  const local = (x: number, z: number): [number, number] => [
    (x - rect.cx) * rect.dx + (z - rect.cz) * rect.dz,
    (x - rect.cx) * nx + (z - rect.cz) * nz,
  ];
  const a = local(ax, az), b = local(bx, bz);
  const limits: [number, number] = [rect.halfLength + pad, rect.halfWidth + pad];
  let lo = 0, hi = 1;
  for (let axis = 0; axis < 2; axis++) {
    const start = a[axis] ?? 0;
    const delta = (b[axis] ?? 0) - start;
    const limit = limits[axis] ?? 0;
    if (Math.abs(delta) < 1e-12) {
      if (Math.abs(start) > limit) return false;
      continue;
    }
    let t0 = (-limit - start) / delta;
    let t1 = (limit - start) / delta;
    if (t0 > t1) [t0, t1] = [t1, t0];
    lo = Math.max(lo, t0);
    hi = Math.min(hi, t1);
    if (lo > hi) return false;
  }
  return true;
}

/** Whether two oriented paint rectangles overlap, by separating axes. */
export function paintRectsOverlap(a: PaintRect, b: PaintRect): boolean {
  const corners = (r: PaintRect): [number, number][] => {
    const nx = -r.dz, nz = r.dx;
    return ([[-1, -1], [-1, 1], [1, -1], [1, 1]] as const).map(([s, t]) => [
      r.cx + r.dx * r.halfLength * s + nx * r.halfWidth * t,
      r.cz + r.dz * r.halfLength * s + nz * r.halfWidth * t,
    ]);
  };
  const ca = corners(a), cb = corners(b);
  const axes: [number, number][] = [
    [a.dx, a.dz], [-a.dz, a.dx], [b.dx, b.dz], [-b.dz, b.dx],
  ];
  return axes.every(([x, z]) => {
    const pa = ca.map(([px, pz]) => px * x + pz * z);
    const pb = cb.map(([px, pz]) => px * x + pz * z);
    return Math.max(...pa) >= Math.min(...pb) && Math.max(...pb) >= Math.min(...pa);
  });
}

/** The zebra plane: clear of the highest ground under it, and clear of
 * every zebra already placed over the same asphalt. Raising is bounded by
 * construction — each conflict costs one separation, and a crossing can
 * only overlap the handful of crossings at its own intersection. */
export function crosswalkPlaneY(groundY: number, overlapping: number[]): number {
  let y = groundY + CROSSWALK_LIFT;
  // Ascending, so one pass is enough: a plane pushed clear of a lower
  // zebra can only meet higher ones, which are still ahead in the list.
  for (const other of [...overlapping].sort((a, b) => a - b)) {
    if (Math.abs(other - y) < CROSSWALK_SEPARATION) y = other + CROSSWALK_SEPARATION;
  }
  return y;
}
