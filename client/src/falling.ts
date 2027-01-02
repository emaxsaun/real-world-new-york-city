// Falling, as pure arithmetic (accuracy Phase 1, 2026-12-26).
//
// The player height model is split: groundY is the surface the feet
// belong to, posY is height above it, absolute feet height is
// groundY + posY. Phase 0 proved the roof "teleport" was that split
// plus the 4.5 m surface-continuity window: walking off any edge at
// most 4.5 m over the street accepted the street as a step in one
// frame, and because groundY was re-based to the street before the
// fall, street systems (doors, subway entrances, stuck recovery,
// traffic) treated a falling player as already grounded.
//
// The rules here are the fix, kept out of the createGame closure so
// tests step them directly:
// - a drop of at most STEP_DOWN_MAX is a step (curb, stoop tread,
//   ramp lip); anything deeper is a fall, at every roof height;
// - an edge transition preserves absolute feet height and vertical
//   velocity, so walking off, jumping off, and being knocked off
//   are the same gravity arc, never a snap;
// - street captures only fire near the ground, never mid-fall.

export const GRAVITY = 21;
/** Deepest drop the feet absorb as a step. Curbs (~0.15 m), stoop
 * treads and ramp lips live under this; a one-storey roof, an
 * awning, a fire-escape platform and a vehicle roof do not. */
export const STEP_DOWN_MAX = 0.55;
/** Roughly a three-metre drop under gravity, above an ordinary jump. */
export const FALL_DAMAGE_MIN_IMPACT = 10.8;
/** Street captures (shop doors, subway entrances, stuck recovery)
 * may only fire with the feet this close to their surface. A player
 * falling past a doorway is falling, not entering. */
export const STREET_CAPTURE_MAX_POSY = 0.35;

export interface FallBody {
  groundY: number;
  posY: number;
  vy: number;
}

export type EdgeTransition =
  | { kind: "step"; groundY: number; posY: number; vy: number; drop: number }
  | { kind: "fall"; groundY: number; posY: number; vy: number; drop: number }
  | { kind: "blocked"; groundY: number; posY: number; vy: number; drop: number };

/** Decide what crossing an edge means. `surfaceY` is the surface the
 * continuity solver answered with at the new position (null when
 * thin air answers); `landingY` is the highest real surface below
 * the feet there (lower roof, deck, street, water), when known.
 * The landing surface wins for a fall: stepping off a high roof
 * over a setback lands on the setback, not through it. */
export function edgeTransition(input: {
  groundY: number;
  posY: number;
  vy: number;
  surfaceY: number | null;
  landingY?: number | null;
}): EdgeTransition {
  const { groundY, posY, vy } = input;
  const feet = groundY + posY;
  const landing = input.landingY ?? input.surfaceY;
  if (landing == null || !Number.isFinite(landing)) {
    return { kind: "blocked", groundY, posY, vy, drop: 0 };
  }
  const drop = feet - landing;
  // Already airborne above the landing surface: keep the arc. The
  // re-base preserves absolute height exactly, so a jump off a roof
  // keeps its upward velocity instead of truncating at the ledge.
  if (posY > STEP_DOWN_MAX || drop > STEP_DOWN_MAX) {
    return { kind: "fall", groundY: landing, posY: Math.max(0, drop), vy, drop };
  }
  // A step: the feet settle onto the surface. Airborne height under
  // the step window (a hop's last centimetres) is kept, not zeroed,
  // so gravity still lands the body itself.
  return {
    kind: "step",
    groundY: landing,
    posY: Math.max(0, drop),
    vy,
    drop,
  };
}

/** One gravity step over the landing surface. Returns the new body
 * and, on the landing frame, the impact speed. Damage is the
 * caller's, through fallDamage, exactly once. */
export function stepFall(
  body: FallBody, dt: number,
): { body: FallBody; landed: boolean; impact: number } {
  if (body.posY <= 0 && body.vy === 0) {
    return { body, landed: false, impact: 0 };
  }
  const posY = body.posY + body.vy * dt;
  const vy = body.vy - GRAVITY * dt;
  if (posY <= 0 && vy <= 0) {
    return {
      body: { groundY: body.groundY, posY: 0, vy: 0 },
      landed: true,
      impact: -vy,
    };
  }
  return { body: { groundY: body.groundY, posY, vy }, landed: false, impact: 0 };
}

/** A storey of downward travel is lethal. Measure from the takeoff
 * surface so the upward part of a jump from a car does not count as
 * additional building height. Unknown launches use impact as a fallback. */
export function fallDamage(impact: number, inGrace: boolean, dropM?: number): number {
  if (inGrace || !Number.isFinite(impact)) return 0;
  if (dropM != null && Number.isFinite(dropM)) return dropM >= 3 ? 100 : 0;
  if (impact <= FALL_DAMAGE_MIN_IMPACT) return 0;
  return 100;
}

export function isAirborne(posY: number): boolean {
  return posY > 0.05;
}

/** Whether street-level captures may treat the player as grounded.
 * Absolute feet height is the question, never groundY alone: during
 * a fall groundY is already the street. */
export function groundedForStreet(posY: number): boolean {
  return posY <= STREET_CAPTURE_MAX_POSY;
}

/** Which physics owns leaving an edge in each mode. Gravity modes
 * use edgeTransition/stepFall; free-fly and parachute keep their
 * own controlled descent (their touchdown, not this module, ends
 * them); carried modes never fall on their own. Climbing and fire
 * escapes dismount into gravity; a teleport arrival is grounded
 * with grace, and the next roof edge after it falls like any
 * other. This is the falling row of the mode-by-verb matrix in
 * docs/REGRESSION_CHECKLIST.md, as code. */
export type FallMode =
  | "street" | "roof" | "climbing" | "fire-escape" | "after-teleport"
  | "free-fly" | "parachute" | "driving" | "interior" | "transit"
  | "swimming" | "seated" | "flight";

export function fallPhysicsFor(mode: FallMode): "gravity" | "own-physics" | "carried" {
  switch (mode) {
    case "street":
    case "roof":
    case "climbing":
    case "fire-escape":
    case "after-teleport":
      return "gravity";
    case "free-fly":
    case "parachute":
      return "own-physics";
    default:
      return "carried";
  }
}
