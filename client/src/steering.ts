// Steering geometry the driver actually feels (2026-12-26 retest:
// "its much easier to drive a car than a bike/scooter/motorcycle.
// its really the turning, its crazy fast and wide on 2 wheel
// vehicles"). The old two-wheeler numbers — a 1.25 m wheelbase and
// 0.72 rad of lock with car-strength speed damping — gave a yaw
// rate near 2.3 rad/s at 5 m/s, almost three times a car's, so the
// heading spun faster than the velocity could follow and every
// corner overshot wide. Cars and buses keep their shipped numbers
// exactly; two-wheelers get a longer effective wheelbase (the
// rider's lean does the turning, not the front wheel alone), less
// lock, and stronger speed damping: nimble at walking pace, calm
// and car-like at street speed, gentler still on the motorcycle.

export type SteeringKind =
  | "car" | "bus" | "bicycle" | "citibike" | "scooter" | "motorcycle";

interface SteeringParams {
  /** Effective wheelbase in the bicycle model, metres. */
  wheelbase: number;
  /** Full-lock steering angle at a standstill, radians. */
  lock: number;
  /** How fast the lock melts away with speed, per m/s. */
  speedDamping: number;
}

const PARAMS: Record<SteeringKind, SteeringParams> = {
  car: { wheelbase: 2.75, lock: 0.58, speedDamping: 0.078 },
  bus: { wheelbase: 6.1, lock: 0.46, speedDamping: 0.11 },
  bicycle: { wheelbase: 1.7, lock: 0.66, speedDamping: 0.1 },
  citibike: { wheelbase: 1.7, lock: 0.66, speedDamping: 0.1 },
  scooter: { wheelbase: 1.9, lock: 0.58, speedDamping: 0.12 },
  motorcycle: { wheelbase: 2.1, lock: 0.54, speedDamping: 0.14 },
};

export function isTwoWheeler(kind: SteeringKind): boolean {
  return kind !== "car" && kind !== "bus";
}

/** The front-wheel angle for a steer input in [-1, 1] at forward
 * speed vf, plus the damage pull a bent car carries. Speed
 * damping is the whole point: full lock is a low-speed tool. */
export function steeringAngle(
  kind: SteeringKind, vf: number, steer: number, pull = 0,
): number {
  const p = PARAMS[kind];
  const clamped = Math.max(-1, Math.min(1, steer));
  return clamped * (p.lock / (1 + Math.abs(vf) * p.speedDamping)) + pull;
}

/** Heading change per second, signed the way car.rot moves
 * (steer right at forward speed turns rot down). */
export function steeringYawRate(
  kind: SteeringKind, vf: number, steer: number, pull = 0,
): number {
  const p = PARAMS[kind];
  return -(vf / p.wheelbase) * Math.tan(steeringAngle(kind, vf, steer, pull));
}

/** Turning radius at full lock, metres — the corner a player can
 * actually hold. Infinity at a standstill. */
export function steeringRadius(kind: SteeringKind, vf: number): number {
  const yaw = Math.abs(steeringYawRate(kind, vf, 1));
  return yaw < 1e-6 ? Infinity : Math.abs(vf) / yaw;
}

/** How fast the smoothed steer input chases the player's hands.
 * Two-wheelers answer a touch slower going in (the lean has to
 * build) and come back at car speed, so a corner entry is calm
 * without the exit feeling stuck. */
export function steerSmoothingRate(
  kind: SteeringKind, steerWant: number, steerNow: number, damage = 0,
): number {
  const base = 7 - damage * 3;
  if (!isTwoWheeler(kind)) return base;
  return Math.abs(steerWant) > Math.abs(steerNow)
    ? Math.min(base, 4.2)
    : Math.min(base, 6.5);
}
