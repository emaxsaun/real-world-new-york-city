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
