// Going around what is actually in the lane.
//
// The Scenic Route GPS car — and the yellow cab and rideshare drivers,
// who have done this ten thousand times — used to brake for a crashed
// scooter and then sit there for the rest of the ride, because braking
// was the whole vocabulary (Smith Street, 2026-12-18: two bikes down,
// 0 mph, 8.5 miles left). A driver looks, checks the lane beside them,
// and goes around. This is that look, kept pure so it can be checked
// offline: candidate offsets from the route centerline, each one a
// real corridor sampled along the route the car is about to drive —
// the shift blended in over the first meters the way a steering wheel
// does it, not a sideways teleport — and a candidate only counts if
// the whole corridor is clear of every hazard circle and every point
// is ground a car may be on. No candidate, no swerve: the car waits,
// retries as oncoming traffic clears, and only a fallen bike on a
// street with genuinely no room gets the slow nudge the caller owns.
//
// Offsets are meters to the driver's right of the route centerline,
// the same sign the ride's lane offset already uses.

/** One bodywork circle the corridor may not touch. */
export interface DodgeCircle { x: number; z: number; r: number }

/** One point of the route ahead, with the driver's-right normal there. */
export interface DodgeSample {
  /** Meters ahead of the car along the route. */
  d: number;
  x: number; z: number;
  /** Unit normal to the driver's right at this point of the route. */
  rx: number; rz: number;
  /** The route's own deck height here. A descending bridge ramp is
   * metres below the car sixty metres ahead; judging every sample
   * against the car's current height rejected the whole Manhattan
   * Bridge, open lanes and all (2026-12-18). */
  y?: number;
}

/** Half a car, honestly: the bodywork circles it is added to are
 * already inflated, and the ride lane itself runs 1.75 m from a
 * parked row's centers on a one-way secondary — a grander margin
 * would reject every corridor on the streets that need one most. */
export const DODGE_CAR_HALF = 0.98;

/** The offsets worth checking, out from the lane the car is in: a
 * bike's worth of shift first, then lane changes. Both sides — a
 * one-way avenue passes on whichever side is actually open. */
export function dodgeCandidates(lane: number): number[] {
  const out: number[] = [];
  for (const shift of [1.6, 2.2, 2.9, 3.6, 4.4, 5.2, 6.1]) {
    out.push(lane - shift, lane + shift);
  }
  return out.filter((goal) => goal >= -7 && goal <= 7);
}

/** Where the car's offset sits `d` meters into a shift from `from` to
 * `goal` spread over `shiftOver` meters: eased at both ends, done by
 * the time the blocker arrives, never a snap. */
export function dodgeOffsetAt(from: number, goal: number, d: number, shiftOver: number): number {
  const t = Math.min(1, Math.max(0, d / Math.max(1, shiftOver)));
  const eased = t * t * (3 - 2 * t);
  return from + (goal - from) * eased;
}

/** Is the whole corridor to `goal` clear? Every sampled point must be
 * drivable ground (`clearPoint`: no building, on the drawn road, same
 * deck) and keep a car-half plus the circle's own radius from every
 * hazard — parked rows, oncoming traffic and its near future, people,
 * carts, the blockers themselves. */
export function dodgeCorridorClear(
  samples: DodgeSample[],
  from: number,
  goal: number,
  shiftOver: number,
  hazards: DodgeCircle[],
  clearPoint: (x: number, z: number, sample: DodgeSample) => boolean,
  carHalf = DODGE_CAR_HALF,
): boolean {
  for (const s of samples) {
    const offset = dodgeOffsetAt(from, goal, s.d, shiftOver);
    const x = s.x + s.rx * offset;
    const z = s.z + s.rz * offset;
    if (!clearPoint(x, z, s)) return false;
    for (const h of hazards) {
      const dx = h.x - x, dz = h.z - z;
      const min = h.r + carHalf;
      if (dx * dx + dz * dz < min * min) return false;
    }
  }
  return true;
}

/** The offset a driver would actually take, or null when the street
 * honestly has no room right now. Smallest shift that clears wins,
 * with a real driver's biases priced in: passing on the left beats
 * squeezing past the parked row, and crossing the centerline into
 * the oncoming side costs enough that it only happens when it is
 * the way that is open. */
export function chooseDodgeOffset(
  samples: DodgeSample[],
  lane: number,
  shiftOver: number,
  hazards: DodgeCircle[],
  clearPoint: (x: number, z: number, sample: DodgeSample) => boolean,
): number | null {
  if (!samples.length) return null;
  let best: { goal: number; score: number } | null = null;
  for (const goal of dodgeCandidates(lane)) {
    if (!dodgeCorridorClear(samples, lane, goal, shiftOver, hazards, clearPoint)) continue;
    const score = Math.abs(goal - lane)
      + (goal > lane + 0.1 ? 0.35 : 0)   // the parked-row side is second choice
      + (goal < -0.2 ? 0.8 : 0);          // across the centerline, only if it is the way
    if (!best || score < best.score) best = { goal, score };
  }
  return best?.goal ?? null;
}

// --- the aggressive New York lane change -----------------------------------
// A wreck is not the only reason a cab changes lanes. The Manhattan
// Bridge queue (2026-12-18) was live traffic, creeping at two miles an
// hour in the centre lane with a lane open on either side, and the GPS
// car sat in it because a queue was explicitly not a blocker. Real
// drivers give a queue a few seconds, check the mirror, and take the
// open lane — a real same-direction lane centre, never the oncoming
// side, never a squeeze between bodywork, and never through a red
// light: the caller still brakes for the signal at the front of the
// new lane, which is where the aggressive driver actually ends up.

/** How long this driver sits in a creeping queue before looking for a
 * lane. A yellow cab is quickest, rideshare politest, and a sped-up
 * ride decides at sped-up pace — at x4 the player asked for less of
 * their life, not a longer stare at a bumper. */
export function queuePatienceS(mode: "taxi" | "rideshare" | "own", mult: number): number {
  const base = mode === "taxi" ? 1.7 : mode === "rideshare" ? 2.6 : 2.1;
  // A NaN multiplier made the patience NaN, and `queued > NaN` is never
  // true: the driver would sit in a queue and never look for a lane.
  return base / Math.max(1, Number.isFinite(mult) ? mult : 1);
}

/** Adjacent real lane centres, expressed in the ride route's own
 * offset. The queued car's mapped lane is the calibration: the route
 * centerline and the traffic centerline are the same OpenStreetMap way
 * solved twice, so goals are measured from where the queue actually
 * sits, not from where either line claims the middle is. One lane at
 * a time, and never the lane the queue is in. */
export function laneChangeGoals(
  current: number, leadOffset: number, leadLane: number, centers: number[],
): number[] {
  return centers
    .filter((c) => Math.abs(c - leadLane) > 2.2)
    .map((c) => leadOffset + (c - leadLane))
    .filter((g) => Math.abs(g - current) >= 1.8 && Math.abs(g - current) <= 4.6);
}

/** One body in the mirror, in the car's frame: metres ahead (negative
 * behind), its route offset, and how fast it is travelling. */
export interface LaneMirrorBody { fwd: number; offset: number; halfLen: number; speed: number }

/** The mirror check. A lane is not open because it is empty ahead: a
 * car beside the rear door, or closing fast from behind, owns it. A
 * stopped car a car-length and a half back does not — this is still
 * New York. */
export function laneMirrorClear(goal: number, bodies: LaneMirrorBody[], ownSpeed = 0): boolean {
  return !bodies.some((b) => {
    if (Math.abs(b.offset - goal) >= 2.15) return false;
    const closing = Math.max(0, b.speed - ownSpeed);
    return b.fwd > -(11 + closing * 1.7) && b.fwd - b.halfLen < 7;
  });
}

/** The open lane a driver would take, or null when both sides are
 * honestly occupied. The whole corridor ahead must clear every hazard
 * and stay on the drawn road, the mirror must be clear, and passing
 * on the left wins a tie the way it does on a real bridge. */
export function chooseLaneChangeOffset(
  samples: DodgeSample[],
  lane: number,
  goals: number[],
  shiftOver: number,
  hazards: DodgeCircle[],
  clearPoint: (x: number, z: number, sample: DodgeSample) => boolean,
  mirror: LaneMirrorBody[] = [],
  ownSpeed = 0,
): number | null {
  if (!samples.length) return null;
  let best: { goal: number; score: number } | null = null;
  for (const goal of goals) {
    if (!laneMirrorClear(goal, mirror, ownSpeed)) continue;
    if (!dodgeCorridorClear(samples, lane, goal, shiftOver, hazards, clearPoint)) continue;
    const score = Math.abs(goal - lane) + (goal > lane + 0.1 ? 0.45 : 0);
    if (!best || score < best.score) best = { goal, score };
  }
  return best?.goal ?? null;
}
