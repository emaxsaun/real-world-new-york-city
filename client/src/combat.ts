// One melee clock for every NPC who can hurt the player.
//
// The bug (2026-12-17): each NPC family rolled its own instant damage.
// Pedestrians, officers, interior staff and ballplayers subtracted health
// with no swing at all; train and bus riders extended an arm in the same
// frame the health dropped; a hostile pedestrian within 2.6 m of the
// camera was not even drawn. Sometimes a fight was visible, sometimes
// health simply fell.
//
// Now damage has a body. A swing winds up, snaps forward, and only the
// strike instant may hurt anyone — and only if the attacker is still
// visible, still standing, not flinching from a hit of their own, and
// the player is still in reach. Step back during the windup and the fist
// hits air. The caller supplies that ground truth every frame; this
// module owns timing and pose so no family can drift back to instant,
// invisible damage.

export interface MeleeState {
  cooldown: number;
  swingT: number | null;
  struck: boolean;
}

export const newMeleeState = (): MeleeState => ({ cooldown: 0, swingT: null, struck: false });

/** Seconds from swing start to the only instant that may deal damage. */
export const MELEE_STRIKE_T = 0.2;
export const MELEE_SWING_T = 0.5;

export function cancelMelee(state: MeleeState): void {
  state.swingT = null;
  state.struck = false;
}

/**
 * Advance one attacker. `canStart` means visible, standing, facing a
 * player in reach; `stillValid` is re-asked every frame of the swing, so
 * being hit, downed, hidden or left behind cancels it outright.
 * Returns true only on the strike instant, and only when `inReach` still
 * holds then — a whiff is a whiff, never delayed damage.
 */
export function advanceMelee(
  state: MeleeState,
  dt: number,
  opts: { canStart: boolean; stillValid: boolean; inReach: boolean; cooldown?: number },
): boolean {
  state.cooldown = Math.max(0, state.cooldown - dt);
  if (state.swingT != null && !opts.stillValid) cancelMelee(state);
  if (state.swingT == null) {
    if (!opts.canStart || state.cooldown > 0) return false;
    state.swingT = 0;
    state.struck = false;
    state.cooldown = opts.cooldown ?? 1.15;
  }
  const before = state.swingT;
  state.swingT += dt;
  let strike = false;
  if (!state.struck && before < MELEE_STRIKE_T && state.swingT >= MELEE_STRIKE_T) {
    state.struck = true;
    strike = opts.inReach && opts.stillValid;
  }
  if (state.swingT >= MELEE_SWING_T) cancelMelee(state);
  return strike;
}

export interface MeleePose {
  /** Right shoulder pitch: positive pulled back, -1.55 fist forward. */
  shoulder: number;
  /** Right elbow bend, positive amount. */
  elbow: number;
  /** Left guard shoulder pitch. */
  guard: number;
  guardElbow: number;
  /** Torso lean into the punch. */
  lean: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));

/** The drawn swing, or null when not swinging. Windup pulls the fist
 * visibly back, the snap lands it fully extended exactly at the strike
 * instant, then it recovers — animation and damage share one clock. */
export function meleePose(state: MeleeState | undefined): MeleePose | null {
  if (!state || state.swingT == null) return null;
  const t = state.swingT;
  let shoulder: number, elbow: number, lean: number;
  if (t < 0.14) {            // windup: fist back, elbow cocked
    const u = t / 0.14;
    shoulder = lerp(-0.45, 0.58, u);
    elbow = lerp(1.15, 1.75, u);
    lean = lerp(0.04, -0.1, u);
  } else if (t < MELEE_STRIKE_T) { // snap forward
    const u = (t - 0.14) / (MELEE_STRIKE_T - 0.14);
    shoulder = lerp(0.58, -1.55, u * u);
    elbow = lerp(1.75, 0.08, u * u);
    lean = lerp(-0.1, 0.24, u);
  } else if (t < 0.3) {      // extended through the strike
    shoulder = -1.55; elbow = 0.08; lean = 0.24;
  } else {                   // recover to guard
    const u = (t - 0.3) / (MELEE_SWING_T - 0.3);
    shoulder = lerp(-1.55, -0.45, u);
    elbow = lerp(0.08, 1.15, u);
    lean = lerp(0.24, 0.04, u);
  }
  return { shoulder, elbow, guard: -0.92, guardElbow: 1.5, lean };
}

// --- thrown things and street food ---------------------------------------
// The bug (2026-12-17 night): a bought hot dog or halal platter thrown
// at the people in a cart line did nothing at all. Projectiles only knew
// pedestrians, performers, neighbors and interior people — cart sellers
// and queues, ballplayers, officers, riders and everyone in a station,
// train or bus were invisible to anything thrown, however square the hit.
// Indoors the height window also closed at 2.05 m while the throw's own
// arc peaks around 2.26 m a few meters out, so close indoor throws
// sailed through people's heads. One body test now serves every family:
// the arc that visibly crosses a person hits that person.

export interface ProjectileBody { x: number; y: number; z: number }

/** Does a projectile at (x, y, z) strike a standing body whose feet are
 * at body.y? The top of the window clears the throw arc's peak at
 * conversational distance; the radius is a person plus the item. */
export function projectileHitsBody(
  x: number, y: number, z: number, body: ProjectileBody, bulky = false,
): boolean {
  return Math.hypot(body.x - x, body.z - z) < (bulky ? 1.05 : 0.85) &&
    y >= body.y + 0.12 && y <= body.y + 2.38;
}

/** Street-food sickness odds. Only food bought from a street cart rolls
 * at all — a restaurant, arena or store meal never does. The dirty-water
 * hot dog is the real roulette; a halal platter is a much smaller risk
 * and the rest of the cart barely any. The old flat 7% meant five dogs
 * still left a 70% chance of nothing, and the one notice it did produce
 * was overwritten in the same frame by its own achievement toast. Odds
 * now climb with each cart item eaten since the last time it caught up
 * with you, so a streak of cart dogs reliably ends the way New Yorkers
 * warn you it ends, while one dog stays a small chance. */
export const STREET_FOOD_RISK: Record<string, { base: number; step: number; cap: number }> = {
  "hot-dog": { base: 0.12, step: 0.05, cap: 0.42 },
  "halal-platter": { base: 0.05, step: 0.02, cap: 0.15 },
  pretzel: { base: 0.02, step: 0.01, cap: 0.08 },
  croissant: { base: 0.02, step: 0.01, cap: 0.08 },
  bagel: { base: 0.02, step: 0.01, cap: 0.08 },
  "frozen-bagel": { base: 0.02, step: 0.01, cap: 0.08 },
  snack: { base: 0.015, step: 0.008, cap: 0.06 },
  coffee: { base: 0.01, step: 0.005, cap: 0.04 },
  "honey-peanuts": { base: 0.02, step: 0.01, cap: 0.08 },
  "honey-almonds": { base: 0.02, step: 0.01, cap: 0.08 },
  "honey-cashews": { base: 0.02, step: 0.01, cap: 0.08 },
};

export function streetFoodOdds(id: string, streak: number): number {
  const risk = STREET_FOOD_RISK[id];
  if (!risk) return 0;
  return Math.min(risk.cap, risk.base + risk.step * Math.max(0, streak));
}
