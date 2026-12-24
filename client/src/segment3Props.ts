// Segment 3 street furniture: the pure placement budget for the
// NYC Open Data points Segment 2 named in the guide. Real points,
// capped and instanced/merged in game.ts — a phone never pays for a
// whole inventory, only the nearest honest props around the player.
// Technique borrowed from the smooth reference games (baked-looking
// density, capped scene, no per-prop draw), never their assets.

export type Segment3PropKind =
  | "public-art" | "monument" | "drinking-fountain"
  | "bus-shelter" | "hydrant" | "cooling-tower";

export interface Segment3Caps {
  radiusM: number;
  publicArt: number;
  monuments: number;
  drinkingFountains: number;
  busShelters: number;
  hydrants: number;
  coolingTowers: number;
  bikeRouteSegments: number;
}

/** Phone first: the whole segment is a handful of instanced/merged
 * draws at these caps. Desktop may stand more of the same real
 * points; it never invents extra ones. */
export function segment3Caps(phone: boolean): Segment3Caps {
  return phone
    ? { radiusM: 520, publicArt: 10, monuments: 10, drinkingFountains: 18,
        busShelters: 14, hydrants: 56, coolingTowers: 22, bikeRouteSegments: 260 }
    : { radiusM: 720, publicArt: 18, monuments: 18, drinkingFountains: 30,
        busShelters: 24, hydrants: 96, coolingTowers: 40, bikeRouteSegments: 520 };
}

export interface Segment3Point { x: number; z: number }

/**
 * Nearest real points inside the radius, de-duplicated against
 * props the tile already stands (mapped hydrants/shelters/statues)
 * and against each other, then capped. Input order never matters:
 * the cap is spent nearest the player, so a feed refresh cannot
 * swap a prop beside you for one streets away.
 */
export function selectSegment3Points<T extends Segment3Point>(
  points: readonly T[],
  center: Segment3Point,
  cap: number,
  radiusM: number,
  existing: readonly Segment3Point[] = [],
  minSpacingM = 2.5,
  existingClearM = 7,
): T[] {
  const sorted = points
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.z) &&
      Math.hypot(p.x - center.x, p.z - center.z) <= radiusM)
    .sort((a, b) =>
      Math.hypot(a.x - center.x, a.z - center.z) -
      Math.hypot(b.x - center.x, b.z - center.z) ||
      a.x - b.x || a.z - b.z);
  const out: T[] = [];
  for (const p of sorted) {
    if (out.length >= Math.max(0, cap)) break;
    if (existing.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < existingClearM)) continue;
    if (out.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < minSpacingM)) continue;
    out.push(p);
  }
  return out;
}

export interface FountainSpot { x: number; z: number; r: number }

/**
 * One mapped fountain, however many sources name it. The same
 * basin arrives as a prop node, a named place and a fountain
 * polygon — and, before the core check, once per tile whose
 * margin it touched — so Bryant Park stood five tiered fountains
 * through each other, every water disc coplanar with the next
 * and flickering (2026-12-23). A candidate whose basin would
 * substantially overlap one already placed is the same fountain
 * named again, not a neighbour: it is skipped. Genuinely distinct
 * basins that merely touch keep both, separated by fountainLift.
 */
export function fountainTooClose(
  placed: readonly FountainSpot[], x: number, z: number, r: number,
): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !(r > 0)) return true;
  return placed.some((q) =>
    Math.hypot(q.x - x, q.z - z) < (q.r + r) * 0.85);
}

/** A placed fountain's height step: neighbouring basins that
 * overlap at the rim never share a water plane, however the
 * mapped points landed. Twelve millimetres a step, five steps,
 * then it wraps — a wrap is still 48 mm clear of its neighbour. */
export function fountainLift(placedCount: number): number {
  const n = Number.isFinite(placedCount)
    ? Math.abs(Math.floor(placedCount)) : 0;
  return (n % 5) * 0.012;
}

/** Stable facing from the point itself: the same artwork or
 * fountain faces the same way every visit, no stored state. */
export function segment3Facing(x: number, z: number, salt = 0): number {
  const h = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453;
  return (h - Math.floor(h)) * Math.PI * 2;
}

/** DOT bike-route facility class in plain words. Class I is a
 * protected lane/path, II a painted lane, III a shared route;
 * anything else keeps its recorded code rather than a guess. */
export function bikeFacilityLabel(facilityClass: string | null): string {
  switch ((facilityClass ?? "").trim().toUpperCase()) {
    case "I": return "protected bike lane";
    case "II": return "painted bike lane";
    case "III": return "shared bike route";
    default: return "bike route";
  }
}

/** Only Class I (protected) and Class II (painted) facilities wear
 * green paint on the street. Class III is a signed shared route and
 * Class L a link/connector: painting either one laid a solid green
 * carpet down streets that have none live (7th Avenue at Times
 * Square, 2026-12-23). Unknown codes never paint on a guess. */
export function bikeLanePainted(facilityClass: string | null): boolean {
  const cls = (facilityClass ?? "").trim().toUpperCase();
  return cls === "I" || cls === "II";
}

/** Painted band width by facility, in world metres (1 unit = 1 m;
 * the quad in game.ts spans exactly this across the lane). The
 * lane itself is 1.5–2 m, but painting that whole width solid
 * read as a pale green carpet down 7th Avenue even at 1.9 m
 * (2026-12-23, twice): the green DOT actually lays is worn,
 * patchy and mostly asphalt showing through. So the band drawn
 * is deliberately narrower than the lane — a band of
 * dark, broken paint with asphalt either side — and everything
 * unpainted is zero, not a thinner carpet. */
export function bikeLaneWidthM(facilityClass: string | null): number {
  switch ((facilityClass ?? "").trim().toUpperCase()) {
    case "I": return 1.5;
    case "II": return 1.3;
    default: return 0;
  }
}

/** How far the player walks before the bike paint recentres.
 * The paint is capped nearest-first for the phone budget, and
 * it used to rebuild only with the rest of the live props on a
 * 400 m cell — so the cap's boundary stood still while the
 * player walked toward it and the lane ahead clipped away
 * (owner, 2026-12-24). The paint now rebuilds on its own
 * small cell; the boundary always recedes ahead of the walk,
 * and the heavier props keep their 400 m cadence. */
export const BIKE_LANE_RECENTER_M = 60;

/** Whether a paint piece survives its own wear. Most of a real
 * lane is asphalt showing through worn green, so pieces past
 * the wear threshold are simply not painted: the lane stays
 * readable but blends, never a solid strip. */
export function bikePaintSurvives(wear: number): boolean {
  return wear < 0.72;
}

/** Deterministic wear for one paint piece, 0 (fresh) to 1 (mostly
 * asphalt showing through). Keyed to the piece's own midpoint in
 * coarse cells, so neighbouring pieces fade together in patches
 * the way tire tracks and weather actually take the paint, and
 * the same stretch wears the same way every visit. */
export function bikeLaneWear(x: number, z: number): number {
  const cell = (cx: number, cz: number) => {
    const h = Math.sin(cx * 127.1 + cz * 311.7) * 43758.5453;
    return h - Math.floor(h);
  };
  const gx = x / 14, gz = z / 14;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const top = cell(ix, iz) + (cell(ix + 1, iz) - cell(ix, iz)) * smooth(fx);
  const bottom = cell(ix, iz + 1) + (cell(ix + 1, iz + 1) - cell(ix, iz + 1)) * smooth(fx);
  return Math.min(1, Math.max(0, top + (bottom - top) * smooth(fz)));
}

/** A place the paint stops: a mapped crosswalk, a crossing street
 * or a driveway mouth, as a centre and the radius it clears. */
export interface BikePaintGap { x: number; z: number; radiusM: number }

/** A street segment that can cut the paint where it crosses it. */
export interface BikeCrossingRoad {
  ax: number; az: number; bx: number; bz: number;
  width: number; cls: string;
}

/**
 * Gaps where other streets cross the lane. A transverse street is
 * an intersection box the green paint does not run through; a
 * service road is a driveway mouth. Streets running along the
 * lane (the avenue itself, a parallel service road) never cut it,
 * and neither do footways/cycleways — a mapped crosswalk there is
 * already its own gap.
 */
export function bikeCrossingGaps(
  points: readonly (readonly [number, number])[],
  roads: readonly BikeCrossingRoad[],
): BikePaintGap[] {
  if (points.length < 2 || !roads.length) return [];
  const xs = points.map((p) => p[0]), zs = points.map((p) => p[1]);
  const minX = Math.min(...xs) - 16, maxX = Math.max(...xs) + 16;
  const minZ = Math.min(...zs) - 16, maxZ = Math.max(...zs) + 16;
  const gaps: BikePaintGap[] = [];
  for (const road of roads) {
    if (road.cls === "footway" || road.cls === "cycleway" ||
        road.cls === "path" || road.cls === "steps" ||
        road.cls === "pedestrian" || road.cls === "runway" ||
        road.cls === "taxiway") continue;
    if (Math.max(road.ax, road.bx) < minX || Math.min(road.ax, road.bx) > maxX ||
        Math.max(road.az, road.bz) < minZ || Math.min(road.az, road.bz) > maxZ) continue;
    const rdx = road.bx - road.ax, rdz = road.bz - road.az;
    const rLen = Math.hypot(rdx, rdz);
    if (rLen < 1) continue;
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i] as readonly [number, number];
      const b = points[i + 1] as readonly [number, number];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.5) continue;
      // Transverse only: |sin(angle)| under ~25° is the lane's own
      // street or one running beside it, not a crossing.
      const cross = dx * rdz - dz * rdx;
      if (Math.abs(cross) < 0.42 * len * rLen) continue;
      const t = ((road.ax - a[0]) * rdz - (road.az - a[1]) * rdx) / cross;
      const u = ((road.ax - a[0]) * dz - (road.az - a[1]) * dx) / cross;
      if (t < -0.02 || t > 1.02 || u < -0.02 || u > 1.02) continue;
      const service = road.cls === "service";
      const radiusM = service
        ? Math.min(5, Math.max(2.4, road.width / 2 + 0.8))
        : Math.min(13, Math.max(5, road.width / 2 + 2.4));
      const gx = a[0] + dx * Math.min(1, Math.max(0, t));
      const gz = a[1] + dz * Math.min(1, Math.max(0, t));
      if (!gaps.some((g) => Math.hypot(g.x - gx, g.z - gz) < 3 &&
          Math.abs(g.radiusM - radiusM) < 2)) {
        gaps.push({ x: gx, z: gz, radiusM });
      }
    }
  }
  return gaps;
}

/** One short run of paint between breaks, with its own wear. */
export interface BikePaintPiece {
  ax: number; az: number; bx: number; bz: number;
  mx: number; mz: number; dx: number; dz: number;
  lengthM: number; wear: number;
}

/**
 * The lane as short paint pieces, not one ribbon: subdivided so
 * wear can vary along it, trimmed where the DOT segment meets its
 * cross streets, and cut wherever a gap (crosswalk, intersection,
 * driveway) crosses it. A piece that would touch a gap is left
 * unpainted whole, so the break is clean rather than feathered
 * into the zebra.
 */
export function bikePaintPieces(
  points: readonly (readonly [number, number])[],
  gaps: readonly BikePaintGap[] = [],
  pieceM = 4.5,
): BikePaintPiece[] {
  const pieces: BikePaintPiece[] = [];
  if (points.length < 2) return pieces;
  // Arc-length walk over the whole line so pieces and trims are
  // measured in metres, not in however DOT spaced its vertices.
  const legs: { a: readonly [number, number]; b: readonly [number, number];
    start: number; len: number }[] = [];
  let total = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i] as readonly [number, number];
    const b = points[i + 1] as readonly [number, number];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.05) continue;
    legs.push({ a, b, start: total, len });
    total += len;
  }
  // Paint stops short of the cross streets the segment runs
  // between; a stub too short to read as a lane paints nothing.
  const trim = Math.min(2.6, total * 0.18);
  if (total - trim * 2 < 3) return pieces;
  const at = (d: number): [number, number, number, number] => {
    const leg = legs.find((l) => d <= l.start + l.len) ?? legs[legs.length - 1];
    if (!leg) return [0, 0, 1, 0];
    const t = Math.min(1, Math.max(0, (d - leg.start) / leg.len));
    return [
      leg.a[0] + (leg.b[0] - leg.a[0]) * t,
      leg.a[1] + (leg.b[1] - leg.a[1]) * t,
      (leg.b[0] - leg.a[0]) / leg.len,
      (leg.b[1] - leg.a[1]) / leg.len,
    ];
  };
  for (let d = trim; d + 1.2 < total - trim; d += pieceM) {
    const end = Math.min(total - trim, d + pieceM);
    const [ax, az, dx, dz] = at(d);
    const [bx, bz] = at(end);
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const segLen = Math.hypot(bx - ax, bz - az) || 1;
    const cut = gaps.some((g) => {
      if (Math.abs(g.x - mx) > g.radiusM + pieceM ||
          Math.abs(g.z - mz) > g.radiusM + pieceM) return false;
      // Distance from the gap centre to this piece, not just its
      // midpoint: paint never reaches into the cleared radius.
      const t = Math.min(1, Math.max(0,
        ((g.x - ax) * (bx - ax) + (g.z - az) * (bz - az)) / (segLen * segLen)));
      return Math.hypot(g.x - (ax + (bx - ax) * t),
        g.z - (az + (bz - az) * t)) < g.radiusM;
    });
    if (cut) continue;
    pieces.push({
      ax, az, bx, bz, mx, mz, dx, dz,
      lengthM: end - d, wear: bikeLaneWear(mx, mz),
    });
  }
  return pieces;
}

/**
 * Where the white bicycle-and-arrow symbols sit: sparse (about
 * one a block), only on unbroken paint, phased by the lane's own
 * wear hash so symbols on neighbouring avenues never line up in
 * a grid. A break in the pieces restarts the count, so a symbol
 * never lands in a crosswalk.
 */
export function bikeSymbolSpots(
  pieces: readonly BikePaintPiece[],
  spacingM = 58,
): { x: number; z: number; dx: number; dz: number }[] {
  const spots: { x: number; z: number; dx: number; dz: number }[] = [];
  if (!pieces.length) return spots;
  let since = spacingM - (20 + (pieces[0]?.wear ?? 0) * 26);
  let prev: BikePaintPiece | null = null;
  for (const piece of pieces) {
    if (prev && Math.hypot(piece.ax - prev.bx, piece.az - prev.bz) > 1.5) {
      since = Math.min(since, spacingM - 16);
    }
    since += piece.lengthM;
    if (since >= spacingM && piece.lengthM >= 2) {
      spots.push({ x: piece.mx, z: piece.mz, dx: piece.dx, dz: piece.dz });
      since = 0;
    }
    prev = piece;
  }
  return spots;
}
