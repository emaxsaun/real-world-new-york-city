// Rolling wheels, kept pure so speed, direction and parked-still can
// be tested without a renderer.
//
// A wheel turns from ground actually covered, never from commanded
// speed: a rider held by a light, a queue or a collision has stopped
// wheels, a parked or docked bike never turns at all, and reversing
// covers negative ground so the same arithmetic rolls it backwards.
// The radius is the drawn tire's outer radius (torus ring plus tube),
// because that is the circle touching the street.

export type TwoWheelerType = "scooter" | "motorcycle" | "bicycle" | "citibike";

export const TWO_WHEELER_WHEEL_RADIUS: Record<TwoWheelerType, number> = {
  bicycle: 0.34 + 0.035,
  citibike: 0.34 + 0.035,
  scooter: 0.25 + 0.07,
  motorcycle: 0.32 + 0.07,
};

/** Signed metres covered along the vehicle's own forward axis. Local
 * forward is +z, rotated by yaw: (sin rot, cos rot). Lateral shoves
 * and lane offsets barely register, as they should — a bike pushed
 * sideways slides, it does not roll. */
export function groundCovered(
  fromX: number, fromZ: number, toX: number, toZ: number, rot: number,
): number {
  return (toX - fromX) * Math.sin(rot) + (toZ - fromZ) * Math.cos(rot);
}

/** Advance an accumulated wheel angle by one frame's covered ground.
 * A step past `maxCovered` is a teleport, respawn or route transfer,
 * not travel, and leaves the wheel where it was rather than spinning
 * it through a hundred turns in one frame. */
export function rollWheelSpin(
  spin: number, covered: number, radius: number, maxCovered = 4,
): number {
  if (!Number.isFinite(covered) || !Number.isFinite(radius) || radius <= 0) return spin;
  if (Math.abs(covered) >= maxCovered) return spin;
  return spin + covered / radius;
}

// What a tire does to what the sidewalk left in the street.
//
// Dog poop answered shoes and nothing else (2026-12-21: "if a
// vehicle runs over dog poop it should squish, not just shoes").
// The honest test is the tires, not the bodywork: a car straddling
// a pile between its wheels leaves it standing, a bicycle has one
// narrow line to find it with, and a bus has four wide ones. So
// each kind carries its drawn wheel positions — the same numbers
// the models are built with — and a frame's contact is the swept
// segment each wheel actually covered, so highway speed cannot
// tunnel over a pile between frames and a parked vehicle squishes
// nothing until it moves.

export type TireKind =
  | "car" | "suv" | "police" | "softee" | "bus" | TwoWheelerType;

/** One drawn tire: sideways and along the vehicle's own frame
 * (forward +z), and half the tread's width. */
export interface TireTrack { side: number; along: number; halfWidth: number }

const four = (side: number, front: number, rear: number, halfWidth: number): TireTrack[] =>
  [-side, side].flatMap((s) => [
    { side: s, along: front, halfWidth },
    { side: s, along: rear, halfWidth },
  ]);

export const TIRE_TRACKS: Record<TireKind, TireTrack[]> = {
  // buildCars: 1.86 m wide, 4.75 long, wheels 10 cm in from the
  // flanks, 0.24 tread. The SUV is the same arithmetic bigger.
  car: four(0.83, 1.475, -1.525, 0.12),
  suv: four(0.89, 1.525, -1.575, 0.12),
  police: four(0.92, 1.65, -1.65, 0.13),
  softee: four(1.0, 1.9, -1.7, 0.12),
  bus: four(1.18, 4.1, -4.2, 0.17),
  // One line, and a bicycle's is a finger wide: the torus tube the
  // tire is drawn with.
  bicycle: [{ side: 0, along: 0.55, halfWidth: 0.035 },
    { side: 0, along: -0.55, halfWidth: 0.035 }],
  citibike: [{ side: 0, along: 0.55, halfWidth: 0.035 },
    { side: 0, along: -0.55, halfWidth: 0.035 }],
  scooter: [{ side: 0, along: 0.62, halfWidth: 0.07 },
    { side: 0, along: -0.62, halfWidth: 0.07 }],
  motorcycle: [{ side: 0, along: 0.72, halfWidth: 0.07 },
    { side: 0, along: -0.72, halfWidth: 0.07 }],
};

export interface TirePose { x: number; z: number; rot: number }

/** Did a tire cover this spot between the two poses? Returns the
 * way that wheel was travelling — reverse smears backwards, a turn
 * smears around it — and the tread that did it, or null. A pose
 * jump past eight metres in a frame is a teleport, a recycle or a
 * respawn, not travel, and squishes nothing along the way; a
 * standstill is a standstill. */
export function tireOver(
  prev: TirePose, now: TirePose, kind: TireKind,
  x: number, z: number, radius: number,
): { dirX: number; dirZ: number; halfWidth: number } | null {
  const moved = Math.hypot(now.x - prev.x, now.z - prev.z);
  if (!Number.isFinite(moved) || moved < 0.03 || moved > 8) return null;
  const wheelAt = (pose: TirePose, t: TireTrack) => {
    const fx = Math.sin(pose.rot), fz = Math.cos(pose.rot);
    // Local +x is the vehicle's left in world terms the way the
    // models are rotated: forward (sin, cos), side (cos, -sin).
    return {
      x: pose.x + fz * t.side + fx * t.along,
      z: pose.z - fx * t.side + fz * t.along,
    };
  };
  for (const track of TIRE_TRACKS[kind]) {
    const a = wheelAt(prev, track), b = wheelAt(now, track);
    const dx = b.x - a.x, dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    const t = len2 > 0
      ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2))
      : 0;
    if (Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)) > track.halfWidth + radius)
      continue;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) continue;
    return { dirX: dx / len, dirZ: dz / len, halfWidth: track.halfWidth };
  }
  return null;
}

/** The pile after a tire, in the direction of travel: flatter than
 * a shoe ever leaves it, spread across the tread and drawn out
 * along it, with a smear the tire carries onward. Speed stretches
 * both, a second pass finishes the job, and a bicycle's finger of
 * rubber cuts a narrower, shallower version than a bus. Scales are
 * multiples of the standing pile; the smear is metres. */
export function tireSquishShape(
  halfWidth: number, speed: number, passes: number,
): { across: number; height: number; along: number; smear: number } {
  const wide = Math.min(1, Math.max(0, halfWidth / 0.12));
  const fast = Math.min(1, Math.max(0, (speed - 2) / 12));
  const again = Math.min(2, Math.max(0, passes - 1));
  return {
    across: 0.95 + wide * 0.35 + again * 0.1,
    height: Math.max(0.07, 0.24 - wide * 0.09 - again * 0.06),
    along: 1.8 + fast * 0.9 + again * 0.35,
    smear: 0.8 + fast * 2.2 + wide * 0.4,
  };
}
