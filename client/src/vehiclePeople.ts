// A driven vehicle meeting a person, kept pure so the speeds can be
// tested without a renderer.
//
// The swept contact in the game knew pedestrians, vendors, the fair
// crowd, officers, performers, the bus-stop line, dogs and ejected
// drivers — and nobody else. So a playtest could bat the Yankees,
// draw the police, take a car onto the field, run the officers down
// properly and drive straight through the nine, who were not in the
// list (2026-12-21). The permitted-event crowd, the Softee line,
// the waiting fare and the bodega cat were ghosts of the same kind.
// Everyone reachable on wheels is in the sweep now, on these shared
// numbers, so no class gets its own private physics.

/** What a hit at this speed costs the person: a clip, a real hit,
 * and a fast one that puts an athlete or an officer (130 health)
 * down and anyone else down sooner. The shipped street curve,
 * unchanged — cab chaos keeps its feel. */
export function vehicleHitDamage(speed: number): number {
  if (!Number.isFinite(speed) || speed <= 0) return 0;
  return speed < 2 ? 24 : speed < 4.5 ? 62 : Math.min(130, 55 + speed * 7);
}

/** How far the body is thrown clear of the bodywork, so a struck
 * person ends up beside or ahead of the vehicle, never standing
 * inside it while the cooldown runs. */
export function vehicleKnockback(speed: number): number {
  if (!Number.isFinite(speed) || speed <= 0) return 0;
  return Math.min(3.4, 0.8 + speed * 0.2);
}

/** How close to the player's centre a hostile person may chase.
 * On foot that is arm's length; against a vehicle it is outside
 * the bodywork (car circles reach about 3 m with a body radius, a
 * bus about 6.7, a two-wheeler about 1.5). Chasing the centre at
 * arm's length was the other half of the clip: the infield swarmed
 * into the car and stood in the seats. */
export function chaseStopDistance(
  vehicle: { vehicleType?: string; bus?: boolean } | null,
): number {
  if (!vehicle) return 1.15;
  if (vehicle.bus) return 6.9;
  if (vehicle.vehicleType) return 1.7;
  return 3.2;
}

/** Push a standing body out of a vehicle's circles, to the nearest
 * edge. Run before the physics step, this parts people around a
 * creeping or stopped vehicle and clears anyone who was already
 * inside when the player got in — without ever preventing a hit,
 * because a moving vehicle's contact is swept during the step,
 * after this has run. */
export function pushOutOfCircles(
  x: number, z: number,
  circles: { x: number; z: number; r: number }[],
  bodyR = 0.38,
): { x: number; z: number } {
  const inside = (px: number, pz: number) =>
    circles.some((c) => Math.hypot(px - c.x, pz - c.z) < c.r + bodyR);
  if (!circles.length || !inside(x, z)) return { x, z };
  // The circles overlap, so answering them one at a time hands the
  // body from the front circle to the middle to the rear and back
  // to the centre. Leave the union along one line instead: away
  // from the vehicle's centre, or sideways off its axis when the
  // body is dead centre and away has no direction.
  const cx = circles.reduce((a, c) => a + c.x, 0) / circles.length;
  const cz = circles.reduce((a, c) => a + c.z, 0) / circles.length;
  let dx = x - cx, dz = z - cz;
  if (Math.hypot(dx, dz) < 0.2) {
    const first = circles[0] as { x: number; z: number };
    const last = circles[circles.length - 1] as { x: number; z: number };
    dx = -(last.z - first.z); dz = last.x - first.x;
    if (Math.hypot(dx, dz) < 0.001) { dx = 1; dz = 0; }
  }
  const d = Math.hypot(dx, dz) || 1;
  dx /= d; dz /= d;
  for (let t = 0.05; t <= 12; t += 0.05) {
    if (!inside(x + dx * t, z + dz * t)) return { x: x + dx * t, z: z + dz * t };
  }
  return { x: x + dx * 12, z: z + dz * 12 };
}

/** Who runs the swept people contact. A vehicle the player bailed
 * out of at speed is still the player's vehicle: it barrels on
 * through people and things with the same damage, knockback and
 * heat as if the seat were occupied, or bailing would be a free
 * way to run a crowd down (2026-12-21). Parked, shoved and ambient
 * traffic keep their shipped behaviour, and the kinematic ride
 * (a driver at the wheel, braking for the lane) hits nobody. */
export function peopleSweepApplies(
  state: "driven" | "rollout" | "shoved" | "traffic" | "kinematic",
  speed: number,
): boolean {
  return (state === "driven" || state === "rollout") &&
    Number.isFinite(speed) && speed > 0.55;
}

/** What a driverless crash into things reports, by who saw it: the
 * driven numbers, never less, so the empty seat is no discount.
 * Strength is the impact feedback's 0..1. */
export function driverlessCrashReport(
  kind: "building" | "car" | "prop", strength: number,
): { why: string; police: number; crowd: number; some: number; none: number } {
  const s = Math.max(0, Math.min(1, Number.isFinite(strength) ? strength : 0));
  if (kind === "building") return { why: "a driverless car into a building",
    police: 0.75 + s * 0.55, crowd: 0.38 + s * 0.35, some: 0.2 + s * 0.22, none: 0.04 + s * 0.08 };
  if (kind === "car") return { why: "a driverless crash",
    police: 0.62 + s * 0.5, crowd: 0.3 + s * 0.3, some: 0.16 + s * 0.18, none: 0.03 + s * 0.06 };
  return { why: "a driverless car through street furniture",
    police: 0.45 + s * 0.3, crowd: 0.2 + s * 0.18, some: 0.1 + s * 0.1, none: 0.02 };
}
