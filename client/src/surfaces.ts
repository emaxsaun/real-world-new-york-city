// Physical ground, separated from legal ground.
//
// A bridge walkway is not a road, but it is still a deck. The old vehicle
// solver deleted every elevated pedestrian segment, so a cyclist could
// ride the Williamsburg Bridge walkway until the player knocked them off;
// the instant that same bicycle became a dynamic vehicle, its floor
// stopped existing and it fell to the roadway below (2026-12-17). The
// rules here keep the two questions apart:
//
// - continuity decides whether a body can reach a surface from the level
//   it is already on, so a deck overhead never lifts traffic underneath;
// - a drawn surface at that level supports whatever is physically on it,
//   on foot, on two wheels, or in a car that somehow got there;
// - level-blind spawn queries still may not choose an elevated walkway
//   for a road vehicle.

export type SurfaceBody = false | true | "two-wheeler";

export const isVehicleBody = (body: SurfaceBody): boolean => body !== false;

/** How far a body's centre may sit beyond a drawn ribbon's half-width.
 * Negative on decks: the centre stops inside the railing by roughly the
 * body's own half-width. A bicycle may use more of a narrow walkway than
 * a car, and neither may stand on air beside it. */
export function surfaceMargin(elevated: boolean, body: SurfaceBody): number {
  if (!elevated) return isVehicleBody(body) ? 1.2 : 4.2;
  if (body === "two-wheeler") return -0.32;
  if (body === true) return -0.8;
  return 0.15;
}

export interface SegmentSupportInput {
  pedestrian: boolean;
  elevated: boolean;
  /** Distance from the segment centreline. */
  dist: number;
  /** Drawn half-width of the ribbon. */
  half: number;
  body: SurfaceBody;
  /** A level-blind spawn/route query, not a body already somewhere. */
  anyLevel: boolean;
}

/** Whether this mapped ribbon can be ground for this body. Height
 * continuity is checked by the caller against the body's current level;
 * this only refuses ribbons the body is not actually on, and elevated
 * walkways in level-blind vehicle spawns. */
export function segmentSupportsBody(input: SegmentSupportInput): boolean {
  const { pedestrian, elevated, dist, half, body, anyLevel } = input;
  if (!Number.isFinite(dist) || !Number.isFinite(half) || half <= 0) return false;
  if (!isVehicleBody(body) || !pedestrian) return true;
  if (elevated) return !anyLevel && dist <= half + 0.15;
  // At grade a vehicle may rest on paving it is actually on, but the
  // generous sidewalk margin beside a path is not a parking space.
  return dist <= half + 0.2;
}

/** The continuity window shared by decks, ramps and roofs: a surface a
 * body can step or roll onto from where it already is, never a storey
 * overhead or the street far below a bridge. */
export function surfaceReachable(currentY: number, y: number): boolean {
  return Number.isFinite(currentY) && Number.isFinite(y) &&
    y - currentY <= 2.6 && currentY - y <= 4.5;
}

export function sameLevel(a: number, b: number, tolerance = 2.6): boolean {
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tolerance;
}

/** Clamp a two-dimensional dodge/offset to a radius, preserving its
 * direction. Bridge walkers and route riders use this after every
 * avoidance term has been added, not before the last one. */
export function clampOffset(
  x: number, z: number, cap: number,
): { x: number; z: number } {
  const limit = Math.max(0, cap);
  const len = Math.hypot(x, z);
  if (!Number.isFinite(len) || len <= limit || len === 0) {
    return { x: Number.isFinite(x) ? x : 0, z: Number.isFinite(z) ? z : 0 };
  }
  return { x: x * limit / len, z: z * limit / len };
}

/** Places to step off a vehicle, nearest first. Two-wheelers get a
 * boot's width, not a car door's swing: on a 3.8 m bridge walkway the
 * old 2.4 m first choices were over the railing, and the roadway below
 * could answer as "valid" ground. The caller still requires the same
 * level as the vehicle. */
export function vehicleExitOffsets(
  kind: "two-wheeler" | "car" | "bus",
): { side: number; along: number }[] {
  if (kind === "two-wheeler") {
    return [
      { side: -0.85, along: 0 }, { side: 0.85, along: 0 },
      { side: -0.75, along: 1.15 }, { side: 0.75, along: 1.15 },
      { side: -0.75, along: -1.15 }, { side: 0.75, along: -1.15 },
      { side: 0, along: -1.7 }, { side: 0, along: 1.7 },
    ];
  }
  if (kind === "bus") {
    return [
      { side: -2.6, along: 3.7 }, { side: 2.6, along: 3.7 },
      { side: -2.4, along: 0 }, { side: 2.4, along: 0 },
      { side: 0, along: -7.4 },
    ];
  }
  return [
    { side: -2.4, along: 0 }, { side: 2.4, along: 0 },
    { side: -3.6, along: 0 }, { side: 3.6, along: 0 },
    { side: 0, along: -4.2 }, { side: 0, along: 4.2 },
  ];
}
