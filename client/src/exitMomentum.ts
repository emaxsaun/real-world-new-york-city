// Getting out of a moving vehicle, kept pure so the speeds and the
// distances can be tested without a renderer.
//
// The old exit was a full stop wearing a door animation: the car's
// velocity was cut to 30% on the spot and then the undriven-car scrub
// (locked wheels, bent metal — right for a shoved wreck) killed the
// rest inside a third of a second, while the player, who has no
// velocity on foot at all, simply stood where the door had been.
// Bail out at 30 mph and both of you just stopped (2026-12-21).
//
// Now the vehicle keeps every metre per second it had and rolls out
// on its wheels — engine braking and rolling resistance forward,
// tires scrubbing sideways, the wheel straightening — and the player
// carries the same velocity onto the street and runs it off, feet
// braking harder than tires, so the car always pulls away from the
// person who just left it. A riderless two-wheeler rolls a little
// way and topples, the way riderless two-wheelers do. Distances are
// a game city's, not a proving ground's: a car bailed at 30 mph
// rolls about a quarter block and meets whatever is really there —
// parked rows, traffic, a wall — through the ordinary physics, so
// momentum has consequences instead of a script.

export type RollOutKind = "car" | "bus" | "two-wheeler";

/** Below this a step out is a step out: no slide, no stumble. */
export const PLAYER_EXIT_MIN_MPS = 1.4;
/** Feet can only carry so much: past this the extra speed is spent
 * in the door, so a highway bail is a fast run-off, never a
 * 28 m/s glide through collision radii. */
export const PLAYER_EXIT_MAX_MPS = 14;
/** A two-wheeler left faster than this cannot stay up alone. */
export const TOPPLE_MPS = 2.6;

export interface ExitVelocity { x: number; z: number }

/** What the street hands the player at the door: the vehicle's own
 * velocity, a little spent getting out, capped, and nothing at all
 * at a creep. Non-finite input is a standstill, never a NaN slide. */
export function playerExitVelocity(vx: number, vz: number): ExitVelocity {
  const speed = Math.hypot(vx, vz);
  if (!Number.isFinite(speed) || speed <= PLAYER_EXIT_MIN_MPS) return { x: 0, z: 0 };
  const carried = Math.min(PLAYER_EXIT_MAX_MPS, speed * 0.92);
  return { x: vx / speed * carried, z: vz / speed * carried };
}

/** One frame of running it off.
 *
 * With no input this is exactly the run-off that shipped first and
 * playtested well: feet braking toward a standstill at a rate that
 * grows with the speed, about thirteen metres from 30 mph.
 *
 * With input, that same arithmetic was the complaint (2026-12-21:
 * "the controls should let you move when pressing, right now they
 * behind kind of slow/sluggish"). Moving the whole velocity toward
 * the stick's request along one line spends nearly all of a
 * sideways press on braking the car speed — a fraction of a metre
 * per second of sideways in the first half second — and pressing
 * back took well over a second even to stop, while the body kept
 * facing wherever the momentum pointed. The stick was a suggestion
 * the slide got around to.
 *
 * So the velocity is split against the direction being pressed,
 * and the press lands first:
 * - Along the press, anything short of the asked walk or sprint is
 *   made up at ordinary on-foot urgency (full walk inside a tenth
 *   of a second, the way the stick answers everywhere else), so
 *   pressing sideways moves you sideways now, not after the slide.
 * - Momentum against the press is braked hard by planted feet —
 *   30 mph stopped in about six tenths and three-odd metres, then
 *   you are moving the way you pressed — never erased on the spot.
 * - Momentum across the press scrubs off nearly as fast, carrying
 *   you a few metres down the car's line while you steer out of it.
 * - Momentum along the press beyond what you asked for keeps the
 *   gentle shipped decay: run with the bail and the boost is yours
 *   for a second or so, and a held W through the door still never
 *   adds a sprint to a car, because the press only ever fills in
 *   speed the car did not already give you in that direction.
 * A half-tilted stick brakes and steers at half authority, so a
 * nudge trims the run-off instead of cancelling it. */
export function stepPlayerExit(
  vel: ExitVelocity, desired: ExitVelocity, dt: number,
): ExitVelocity {
  if (!Number.isFinite(vel.x) || !Number.isFinite(vel.z) ||
      !Number.isFinite(desired.x) || !Number.isFinite(desired.z) || !(dt > 0))
    return { ...vel };
  const asked = Math.hypot(desired.x, desired.z);
  if (asked < 0.3) {
    // Nobody pressing: the shipped run-off, unchanged.
    const dx = desired.x - vel.x, dz = desired.z - vel.z;
    const diff = Math.hypot(dx, dz);
    if (diff < 1e-6) return { ...vel };
    const step = Math.min(diff, (3.2 + 0.35 * diff) * dt);
    return { x: vel.x + dx / diff * step, z: vel.z + dz / diff * step };
  }
  const ux = desired.x / asked, uz = desired.z / asked;
  // Full authority at a full walk or more; a tilt gets its share.
  const authority = Math.min(1, Math.max(0.45, asked / 4.3));
  let along = vel.x * ux + vel.z * uz;
  let acrossX = vel.x - ux * along, acrossZ = vel.z - uz * along;
  const across = Math.hypot(acrossX, acrossZ);
  if (across > 0) {
    const scrub = (13 + 1.1 * across) * authority * dt;
    const left = across <= scrub ? 0 : 1 - scrub / across;
    acrossX *= left; acrossZ *= left;
  }
  if (along > asked) {
    // The boost, decaying the gentle shipped way.
    along = Math.max(asked, along - (3.2 + 0.35 * (along - asked)) * dt);
  } else if (along >= 0) {
    // The press itself: on-foot urgency, not slide urgency.
    along = Math.min(asked, along + 50 * dt);
  } else {
    // Planted feet against the car speed, then the press takes over
    // from a standstill on the next frame.
    along = Math.min(0, along + (16 + 0.8 * -along) * authority * dt);
  }
  return { x: ux * along + acrossX, z: uz * along + acrossZ };
}

/** Is the run-off over? Close enough to what the feet ask for that
 * the ordinary walk can own the player again without a jump. */
export function playerExitDone(vel: ExitVelocity, desired: ExitVelocity): boolean {
  return Math.hypot(vel.x - desired.x, vel.z - desired.z) < 0.45;
}

/** Getting clear of your own car (2026-12-21: "too easy to get hit
 * by your own car after bailing, it should still be possible, but
 * it happens too easily now").
 *
 * Stepped out frame by frame, the old bail was only safe if you did
 * nothing: the door spot sat under a metre from the bodywork (three
 * centimetres off a two-wheeler), so the newly responsive stick
 * pressed the wrong way — and the curb rule decides which side you
 * appear on, so wrong is a coin flip — reached the car in about a
 * quarter second, a drift carried you across its line in half a
 * second, a hard turn arced it into you inside one, and the spot
 * list even held a place dead ahead that a non-road preference
 * could pick at speed. Every one of those then dealt damage at the
 * car's absolute speed, though you were still moving nearly with
 * it. None of that is a choice the player made; it is the door.
 *
 * Three rules, none of them a discount for anyone else — the car
 * still barrels through people, traffic and furniture at driven
 * prices from the first frame:
 * - A moving exit lands wider, the faster the wider, and never in
 *   the corridor the vehicle is travelling into.
 * - The vehicle you just left cannot hurt you for the door moment
 *   itself; until then contact shoulders you aside.
 * - After that it is a ton of steel again, but priced by the speed
 *   between you, not the speedometer: plant yourself in front of
 *   it, or have it rebound into you, and it hits like it always
 *   did; brush along it at nearly its own pace and it shoves.
 *
 * The first cut of the door moment overshot (2026-12-21, hours
 * later: "now when the vehicle hits you its not sensitive enough,
 * before it happened every time, now i have to deliberately do
 * it, it needs to be in between the two"). It asked for 0.9 s AND
 * a real gap from the bodywork, and the AND was the killer: in
 * contact when the clock ran out, it never armed until the vehicle
 * had passed you and gone, so sprinting straight into your own
 * car, a drift across its line and a hard turn arcing it into you
 * all shouldered harmlessly through. Replayed frame by frame,
 * that build hit in none of twenty-six bails; the build before it
 * hit in fifteen, the normal ones included, because the door spot
 * itself was the trap.
 *
 * So the structural fixes carry the fairness — wider landing,
 * never its own corridor, bodywork spots last — and the clock is
 * only the door: a quarter second if you landed clear, which a
 * normal bail always does, longer only if you never were clear at
 * all (squeezed out against a parked row, a two-wheeler's tight
 * deck spot), and no clearance test at expiry to disarm a hit
 * already happening. That lands between: no input, away, forward,
 * back, a moderate turn, walking toward a car at city speed (it
 * pulls away) and a highway bail (it is gone) are all safe;
 * sprinting into it, cutting diagonally into its line, a drift, a
 * hard turn's arc, and a bike, scooter, bus or reverse bail run
 * back into all connect, at relative-speed prices. */
export const BAIL_GRACE_S = 0.25;
/** The longer door for a bail that was never clear of the bodywork
 * at all — time to get out of the squeeze, never parked immunity. */
export const BAIL_TRAPPED_S = 0.7;
/** Bodywork gap, past the contact radius, that counts as clear. */
export const BAIL_CLEAR_M = 0.15;
/** Relative speed under which your own car shoves instead of hits. */
export const OWN_CAR_HIT_MPS = 2.4;

/** The exit spots for a vehicle actually moving: side spots widened
 * by up to most of a metre (you jumped clear, you did not step out
 * at a curb), the ordinary side spots kept behind them for a narrow
 * deck or a tight row, and the centre spot the vehicle is travelling
 * toward dropped outright — nobody bails into their own path. The
 * trailing centre spot stays as the last resort it always was. At a
 * creep the shipped list comes back untouched. */
export function movingExitOffsets(
  offsets: { side: number; along: number }[],
  speed: number, forwardSpeed: number,
): { side: number; along: number }[] {
  if (!Number.isFinite(speed) || speed <= PLAYER_EXIT_MIN_MPS) return offsets;
  const extra = Math.min(0.85, (speed - PLAYER_EXIT_MIN_MPS) * 0.13);
  const sides = offsets.filter((o) => o.side !== 0);
  const centre = offsets.filter((o) => o.side === 0 &&
    !(Math.abs(forwardSpeed) > 0.5 && Math.sign(o.along) === Math.sign(forwardSpeed)));
  return [
    ...sides.map((o) => ({ side: o.side + Math.sign(o.side) * extra, along: o.along })),
    ...sides,
    ...centre,
  ];
}

/** Is the bail over? The door moment, and nothing about where you
 * are standing when it ends: a clearance test at expiry is what
 * made a hit already happening disarm itself. A bail that was
 * clear of the bodywork at any point gets the short clock; one
 * that never was gets the longer squeeze-out, and then it is
 * dangerous either way, and stays dangerous. */
export function bailGraceOver(elapsed: number, everClear: boolean): boolean {
  return Number.isFinite(elapsed) &&
    elapsed >= (everClear ? BAIL_GRACE_S : BAIL_TRAPPED_S);
}

/** What your own driverless vehicle costs you on contact, by the
 * speed between you. Zero for a parallel brush; standing in front
 * of it at 30 mph costs what it always did. */
export function ownVehicleHitDamage(
  car: ExitVelocity, player: ExitVelocity,
): number {
  const rel = Math.hypot(car.x - player.x, car.z - player.z);
  if (!Number.isFinite(rel) || rel < OWN_CAR_HIT_MPS) return 0;
  return Math.min(38, 4 + (rel - OWN_CAR_HIT_MPS) * 2.6);
}

const ROLL_OUT: Record<RollOutKind, { base: number; drag: number }> = {
  // Engine braking in gear plus rolling resistance, and the speed
  // term air and driveline add. A bus carries its mass a little
  // farther; a two-wheeler, light and upright only by habit, least.
  car: { base: 2.2, drag: 0.18 },
  bus: { base: 1.9, drag: 0.15 },
  "two-wheeler": { base: 3.0, drag: 0.32 },
};

/** One physics step of a driverless roll-out, in the vehicle's own
 * frame: forward speed brakes toward zero and never crosses it
 * (a roll-out cannot start reversing), sideways slide dies at
 * tire grip, and any impact spin settles as the wheel straightens.
 * Reversing out of a spot rolls backwards the same way. */
export function stepVehicleRollOut(
  car: { vx: number; vz: number; rot: number; angVel: number },
  kind: RollOutKind, dt: number,
): { vx: number; vz: number; angVel: number; stopped: boolean } {
  if (!(dt > 0) || !Number.isFinite(car.vx) || !Number.isFinite(car.vz))
    return { vx: 0, vz: 0, angVel: 0, stopped: true };
  const fx = Math.sin(car.rot), fz = Math.cos(car.rot);
  let vf = car.vx * fx + car.vz * fz;
  let vr = car.vx * fz - car.vz * fx;
  const { base, drag } = ROLL_OUT[kind];
  const brake = (base + drag * Math.abs(vf)) * dt;
  vf = Math.abs(vf) <= brake ? 0 : vf - Math.sign(vf) * brake;
  vr *= Math.exp(-6 * dt);
  const vx = fx * vf + fz * vr;
  const vz = fz * vf - fx * vr;
  const angVel = car.angVel * Math.exp(-2.5 * dt);
  const stopped = Math.hypot(vx, vz) < 0.18;
  return stopped
    ? { vx: 0, vz: 0, angVel: 0, stopped }
    : { vx, vz, angVel, stopped };
}
