// Road paint is a decal on the road a body stands on, not another storey
// of the ground stack. The old global bands put lane paint at 0.285-0.373 m
// and crosswalks at 0.390-0.453 m while feet followed asphalt at roughly
// 0.095-0.183 m: the zebra plane visibly sliced through shoes and ankles
// (Broadway at West 89th, 2026-12-17), and lane dashes ran straight through
// the stripes. Paint now takes the highest drawn ground surface actually
// under it, plus a small depth separation, and dashes that would enter a
// mapped crosswalk are not drawn at all.

export const LANE_PAINT_LIFT = 0.018;
export const CROSSWALK_LIFT = 0.022;
/** DOT bike-lane paint sits in the same stack: over the lane
 * dashes, under the zebra, and biased with units only. It used
 * a slope-scaled factor (-2) and a 15 mm lift over the surface
 * at its centreline endpoints, so at a grazing angle the bias
 * held it over asphalt ribbons drawn higher than its own plane
 * and, walking forward into a steeper view, the bias shrank
 * and the lane clipped away piece by piece (owner, 2026-12-24,
 * both renderers — WebGPU presents this same WebGL frame).
 * The plane is now sampled across the piece's whole footprint
 * in game.ts and the bias is the stable units term the rest
 * of the paint stack uses, between lane paint (-24) and the
 * zebra (-40). */
export const BIKE_PAINT_LIFT = 0.02;
export const BIKE_PAINT_DEPTH_UNITS = -32;
/** Two zebra rectangles that really overlap (a diagonal avenue meeting a
 * cross street) keep at least this much depth between their planes.
 * The lifts grew a few millimetres and the decal bias with them
 * (2026-12-22, a zebra stripe flickering in both renderers): paint
 * stays a decal under the shoe sole, but no longer within a
 * depth-buffer rounding of the asphalt, a neighbouring tile's
 * level, or the detail layer's flat scars. */
export const CROSSWALK_SEPARATION = 0.014;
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

export function pointInPaintRect(
  x: number, z: number, rect: PaintRect, pad = 0,
): boolean {
  const nx = -rect.dz, nz = rect.dx;
  const along = (x - rect.cx) * rect.dx + (z - rect.cz) * rect.dz;
  const across = (x - rect.cx) * nx + (z - rect.cz) * nz;
  return Math.abs(along) <= rect.halfLength + pad &&
    Math.abs(across) <= rect.halfWidth + pad;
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

/** The interior floor stack, top faces in metres. Pinky's welcome mat
 * flickered because two of these were the same number: the entry mat
 * (centre 0.16, 45 mm thick) and the shop runner (centre 0.17, 25 mm
 * thick) both topped out at exactly 0.1825, overlapping for a metre
 * in front of the doors, and the depth buffer changed its mind with
 * every step. Their neighbours were nearly as careless — a fine
 * restaurant's carpet and a dim-sum inlay 2.5 mm under the runner, an
 * arcade floor 2.5 mm over it, a hotel carpet slab 8 cm thick. One
 * stack now, every overlapping top at least 10 mm from the next, and
 * the runner ends before the mat instead of running under it, so the
 * two never share plan area at all.
 *
 * That stack cured the flicker and buried the shoes: feet stood at
 * 0.12 (sole underside about 0.092) while the Marriott rug topped
 * out at 0.156, a shop runner at 0.178, a home rug at 0.185, Penn's
 * concourse at 0.23 and the Garden court at 0.34 — every rug in the
 * city sliced through the shoe, the court through the shin
 * (2026-12-21, "when walking around here the rug clips", and
 * elsewhere too). The whole ladder now sits under the sole line
 * instead of over it: the player stands a breath higher (root
 * 0.135, sole underside about 0.107, level with the room people's
 * own soles), marble and boards land just under the sole, carpet
 * meets it, and only a runner or a door mat presses a centimetre
 * or two into the pile, the way pile does. Ten millimetres between
 * overlapping tops is kept exactly, so the depth buffer keeps its
 * side of the bargain, and every venue that had a private number —
 * hotel, restaurant, bar, arcade, school and Garden courts,
 * parking paint, exercise mats, the blue wheelchair pad, Penn,
 * homes — reads this one ladder. Raised things that are really
 * raised (stages, chancel steps, bleachers, the theatre rake) are
 * not floor layers; the rake's aisle is a walkable ramp instead. */
export const INTERIOR_FEET_Y = 0.135;
/** The player shoe's underside at INTERIOR_FEET_Y, near enough: the
 * line no flat floor layer may cross by more than carpet pile. */
export const INTERIOR_SOLE_Y = 0.107;
export const INTERIOR_FLOOR = {
  slab: 0.074, shell: 0.084, finish: 0.094, carpet: 0.104,
  inlay: 0.114,
  // The shell's own runner (segment 6) gets a rung of its own,
  // halfway between the venue inlay under it and the shop runner
  // over it. It used to be two boxes both topping out at exactly
  // `runner` — outer and inner coplanar over the whole middle of
  // every room, flickering as the camera moved (Marriott lobby,
  // 2026-12-23) — and it ran under the entry mat besides.
  shellRunner: 0.119,
  runner: 0.124, mat: 0.13,
} as const;
/** The depth-bias ladder that goes with the height ladder.
 *
 * Ten millimetres of height was not enough on its own: every painted
 * floor plane carried the same polygon offset (factor -1, pulling it
 * toward the camera), while the rugs and carpets laid over it are
 * plain boxes with no offset at all. Polygon offset's factor term
 * scales with the depth slope, so at a grazing camera angle the
 * marble finish under the Marriott rug was biased in front of the
 * rug 10 mm above it — fine from one side of the lobby, the rug
 * clipped through by its own floor from the other (2026-12-21,
 * "looked fine but when I went back in I saw the clipping again
 * depending on camera angles"). Height alone cannot win that fight;
 * the bias has to agree with the ladder.
 *
 * So a painted plane on the ladder is biased by its rung: the shell
 * and finish are pushed back (positive factor) behind every box laid
 * over them, bath tile at carpet height sits between finish and
 * runner, and an inlay rug or court needs no bias at all — geometry
 * and the finish's pushback already order it. Higher rung, smaller
 * factor, strictly, so no two overlapping layers ever share a bias
 * either. Planes off the ladder (station platforms, train floors,
 * walls) keep the old -1: they are decals on things, not rungs.
 *
 * The slab is a rung too, and leaving it out was the next bug: the
 * slab is a plain box with no offset, so the shell (+3) and finish
 * (+2) pushed back behind the rug were also pushed behind their own
 * slab wherever the camera went low at a room's extreme edge and
 * the depth slope grew — the far half of a T-Mobile floor turned
 * the slab's green-grey mid-room, and the Marriott marble blended
 * into its burgundy slab from the far corner (2026-12-21). The slab
 * now carries the largest pushback of the ladder, behind shell and
 * finish at every angle, exactly as its height says. */
export function interiorFloorDepthBias(y: number): number | null {
  const rungs = [
    INTERIOR_FLOOR.slab, INTERIOR_FLOOR.shell, INTERIOR_FLOOR.finish,
    INTERIOR_FLOOR.carpet, INTERIOR_FLOOR.inlay,
    INTERIOR_FLOOR.shellRunner, INTERIOR_FLOOR.runner,
    INTERIOR_FLOOR.mat,
  ];
  const rung = rungs.findIndex((top) => Math.abs(top - y) < 0.004);
  return rung < 0 ? null : 4 - rung;
}
/** Entry mat geometry the shell and the runner both answer to:
 * 1.15 m deep, centred 0.55 m inside the door wall. */
export const ENTRY_MAT_DEPTH = 1.15;
export const ENTRY_MAT_INSET = 0.55;
/** Where the shop runner lies in a room `d` deep: its far end where
 * it always was, its door end clear of the mat's inner edge by a
 * hand's width, never underneath it. */
export function shopRunnerSpan(d: number): { center: number; length: number } {
  const doorEnd = d / 2 - (ENTRY_MAT_INSET + ENTRY_MAT_DEPTH / 2) - 0.085;
  const farEnd = d / 2 - 4.3;
  return { center: (doorEnd + farEnd) / 2, length: doorEnd - farEnd };
}

/** Colouring a surface graph with height levels, properly.
 *
 * The Broadway flicker — a dark utility-cut strip at the curb edge
 * blinking as the player walked, zebras shimmering — was the level
 * assignment running out of levels and quietly sharing one. One
 * neighbour graph served every band, built at sidewalk reach
 * (centreline distance under half-widths plus 8.5 m), so a way's
 * asphalt was constrained by every footway, cycleway, mall path and
 * service cut whose sidewalk might brush it, including ways that draw
 * no asphalt at all. At a divided-avenue intersection that degree
 * passes the eight asphalt levels easily; the greedy pass then fell
 * back to "the level furthest from its neighbours", which can be a
 * neighbour's exact level — two coplanar asphalt ribbons, and the
 * texture's dark patches appear and vanish with the depth winner.
 *
 * Now each band gets the graph of ribbons that actually draw it, at
 * their drawn half-widths (game.ts), and this colours it by DSATUR —
 * always the uncoloured way hemmed in by the most distinct neighbour
 * levels next, which colours intersection graphs a degree-order
 * greedy pass paints itself into a corner on. If a graph ever truly
 * needs more levels than its band holds, the way takes the level
 * shared with the fewest neighbours rather than an arbitrary one, so
 * the damage is one seam, not a district. */
export function colorSurfaceLevels(neighbours: number[][], count: number): number[] {
  const n = neighbours.length;
  const level = new Array<number>(n).fill(-1);
  const saturation = Array.from({ length: n }, () => new Set<number>());
  const degree = neighbours.map((list) => list.length);
  for (let done = 0; done < n; done++) {
    let pick = -1;
    for (let i = 0; i < n; i++) {
      if (level[i] !== -1) continue;
      if (pick < 0 ||
          (saturation[i]?.size ?? 0) > (saturation[pick]?.size ?? 0) ||
          ((saturation[i]?.size ?? 0) === (saturation[pick]?.size ?? 0) &&
            (degree[i] ?? 0) > (degree[pick] ?? 0))) pick = i;
    }
    if (pick < 0) break;
    const used = new Array<number>(count).fill(0);
    for (const j of neighbours[pick] ?? []) {
      const l = level[j] ?? -1;
      if (l >= 0) used[l] = (used[l] ?? 0) + 1;
    }
    let chosen = used.findIndex((u) => u === 0);
    if (chosen < 0) {
      chosen = 0;
      for (let k = 1; k < count; k++) if ((used[k] ?? 0) < (used[chosen] ?? 0)) chosen = k;
    }
    level[pick] = chosen;
    for (const j of neighbours[pick] ?? []) saturation[j]?.add(chosen);
  }
  return level;
}

/** Plaza polygons own a band above every ped ribbon (0.195–0.270):
 * they used to share the ribbons' ladder, and in a dense park every
 * rung was spoken for by some path, so the polygon landed exactly
 * on a ribbon's plane and the strip where they overlapped flickered
 * (Bryant Park at dusk, 2026-12-23). The polygon is the paving;
 * paths under it are simply covered, deterministically. */
export const PLAZA_POLYGON_BASE_Y = 0.285;
export const PLAZA_POLYGON_LEVEL_STEP = 0.0125;
export const PLAZA_POLYGON_LEVELS = 8;

/** A plaza polygon's height: the first rung of its own band clear
 * of the area/plaza planes it overlaps (a median mall at 0.284 or
 * 0.296 is the neighbour that matters now, not a path ribbon). */
export function plazaPolygonY(forbidden: number[]): number {
  return clearestLevel(
    Array.from({ length: PLAZA_POLYGON_LEVELS },
      (_, k) => PLAZA_POLYGON_BASE_Y + k * PLAZA_POLYGON_LEVEL_STEP),
    forbidden,
  );
}

/**
 * A ground polygon clipped to the tile core that owns it
 * (Sutherland–Hodgman against the core rectangle). Areas and plaza
 * polygons arrive in every tile whose margin they touch and used
 * to draw whole in each, at a level each tile chose for itself:
 * the same paving twice, millimetres apart, arguing over depth
 * along the seam. Clipped to the core, each square metre of park
 * or plaza paving has exactly one owner, like the ribbons and
 * zebras already had. Logic keeps the full polygon; only the
 * drawing is clipped.
 */
export function clipPolygonToRect(
  pts: readonly (readonly [number, number])[],
  rect: { minX: number; maxX: number; minZ: number; maxZ: number },
): [number, number][] {
  let poly: [number, number][] = pts.map(([x, z]) => [x, z]);
  const edges: { inside: (p: [number, number]) => boolean;
    cross: (a: [number, number], b: [number, number]) => [number, number] }[] = [
    { inside: ([x]) => x >= rect.minX,
      cross: (a, b) => [rect.minX,
        a[1] + (b[1] - a[1]) * (rect.minX - a[0]) / ((b[0] - a[0]) || 1)] },
    { inside: ([x]) => x <= rect.maxX,
      cross: (a, b) => [rect.maxX,
        a[1] + (b[1] - a[1]) * (rect.maxX - a[0]) / ((b[0] - a[0]) || 1)] },
    { inside: ([, z]) => z >= rect.minZ,
      cross: (a, b) => [a[0] + (b[0] - a[0]) * (rect.minZ - a[1]) / ((b[1] - a[1]) || 1),
        rect.minZ] },
    { inside: ([, z]) => z <= rect.maxZ,
      cross: (a, b) => [a[0] + (b[0] - a[0]) * (rect.maxZ - a[1]) / ((b[1] - a[1]) || 1),
        rect.maxZ] },
  ];
  for (const edge of edges) {
    if (!poly.length) break;
    const next: [number, number][] = [];
    for (let i = 0; i < poly.length; i++) {
      const cur = poly[i] as [number, number];
      const prev = poly[(i + poly.length - 1) % poly.length] as [number, number];
      if (edge.inside(cur)) {
        if (!edge.inside(prev)) next.push(edge.cross(prev, cur));
        next.push(cur);
      } else if (edge.inside(prev)) {
        next.push(edge.cross(prev, cur));
      }
    }
    poly = next;
  }
  // Consecutive duplicates from a vertex landing on the seam make
  // the triangulator refuse the whole polygon; drop them.
  return poly.filter((p, i) => {
    const prev = poly[(i + poly.length - 1) % poly.length] as [number, number];
    return Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 0.001;
  });
}

/** The candidate height furthest from everything it must not share a
 * plane with — for a plaza whose whole band is spoken for, the
 * clearest level, never a fixed fallback that may be a neighbour's
 * exact height. */
export function clearestLevel(candidates: number[], forbidden: number[]): number {
  let best = candidates[0] ?? 0;
  let bestScore = -1;
  for (const cand of candidates) {
    const score = forbidden.length
      ? Math.min(...forbidden.map((f) => Math.abs(f - cand))) : Infinity;
    if (score >= 0.0115) return cand; // first properly clear level, as before
    if (score > bestScore) { best = cand; bestScore = score; }
  }
  return best;
}
