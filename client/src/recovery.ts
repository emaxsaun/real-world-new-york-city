/** R, the recovery key — one decision for every place the player can
 * be, so the key never silently does nothing again.
 *
 * The audit (2026-12-21): R was wired only while driving, and even
 * then it was silent. On foot it was dead. In a cab the ride's own
 * kinematics overwrote the reset on the next frame. Stopped on a
 * road already, the nearest clear road was the spot under the tires,
 * so a successful reset looked exactly like a broken key. Far from a
 * mapped road (deep in a park, on a beach) the search gave up without
 * a word. A player who has never seen R do anything was reporting the
 * design accurately.
 *
 * The rule now: R always answers. Where a reset is honest it happens
 * and says where you landed; where it would erase a consequence the
 * game means — the river, a fall, a ride you boarded, a driver who
 * has the wheel — it says so and names the way out instead. Wanted
 * level is deliberately not a gate: recovery moves you to the nearest
 * street, the stars and the police come with you, and a soft-lock
 * while wanted is still a soft-lock.
 */

export type RecoveryTransit =
  | "station" | "train" | "bus" | "tram" | "ferry"
  | "waitingBus" | "waitingTram" | "waitingFerry" | null;

export interface RecoveryContext {
  started: boolean;
  /** Down, busted or drowned: the respawn beat owns the player. */
  down: boolean;
  flying: boolean;
  parachuting: boolean;
  /** Cyclone or Wonder Wheel. */
  onRide: boolean;
  climbing: boolean;
  swimming: boolean;
  driving: boolean;
  /** A cab or rideshare driver has the wheel; the car is kinematic. */
  passenger: boolean;
  vehicleInWater: boolean;
  interior: boolean;
  /** A meal or a show is playing out in the room. */
  interiorBusy: boolean;
  transit: RecoveryTransit;
  /** Feet off the ground: a jump, or a fall that has not landed. */
  airborne: boolean;
}

export type RecoveryDecision =
  | { kind: "vehicle" | "foot" | "interior" | "station" }
  | { kind: "refuse"; message: string }
  | { kind: "none" };

export function recoveryDecision(ctx: RecoveryContext): RecoveryDecision {
  if (!ctx.started || ctx.down) return { kind: "none" };
  if (ctx.flying)
    return { kind: "refuse", message: "No reset in the air — land it, or take the parachute." };
  if (ctx.parachuting)
    return { kind: "refuse", message: "No reset under a canopy — pick your landing." };
  if (ctx.onRide)
    return { kind: "refuse", message: "You're on the ride — it lets you off at the end, like everyone else." };
  if (ctx.climbing)
    return { kind: "refuse", message: "You're on the iron — finish the climb, or turn back the way you came." };
  if (ctx.swimming)
    return { kind: "refuse", message: "No reset out of the water — swim for shore, a pier ladder or the shallows." };
  if (ctx.driving) {
    if (ctx.vehicleInWater)
      return { kind: "refuse", message: "No reset out of the river — GET OUT and swim to shore." };
    if (ctx.passenger)
      return { kind: "refuse", message: "Your driver has the wheel — ride it out, or F to get out here." };
    return { kind: "vehicle" };
  }
  if (ctx.interior) {
    if (ctx.interiorBusy)
      return { kind: "refuse", message: "Not mid-meal, not mid-show — R works again when it's done." };
    return { kind: "interior" };
  }
  if (ctx.transit === "station") return { kind: "station" };
  if (ctx.transit === "train" || ctx.transit === "bus" ||
      ctx.transit === "tram" || ctx.transit === "ferry")
    return { kind: "refuse", message: "You're aboard — get off at a stop, then R is yours again." };
  if (ctx.transit)
    return { kind: "refuse", message: "You're waiting on your ride, and it's coming to this stop — no reset meanwhile." };
  if (ctx.airborne)
    return { kind: "refuse", message: "Land first — R doesn't catch a fall." };
  return { kind: "foot" };
}

/** What a successful reset says. The road's real name when the map
 * has one, and plain words when you were basically there already —
 * the old silent snap to the spot under your own tires is what made
 * a working key read as a dead one. */
export function recoveryLandedMessage(
  kind: "vehicle" | "foot",
  roadName: string | null,
  movedM: number,
  engineDead = false,
): string {
  const where = roadName?.trim() ? `on ${roadName.trim()}` : kind === "vehicle" ? "on the nearest road" : "on the nearest street";
  const dead = engineDead ? " The engine is still gone — F and find another." : "";
  if (movedM < 2)
    return kind === "vehicle"
      ? `Already ${where} — straightened up and stopped.${dead}`
      : `Already ${where} — you're on clear ground.`;
  return kind === "vehicle"
    ? `Back ${where}, stopped and pointed along it.${dead}`
    : `Back ${where}, on clear ground.`;
}

export const RECOVERY_NO_ROAD =
  "No clear street within reach of here — walk or drive toward one and try R again.";

/** Search radii for a reset, in metres. The first pass is the old
 * one; the second exists for the middle of Central Park, a beach or
 * an airfield, where the nearest mapped road was simply out of range
 * and R used to give up in silence. Only a press pays for it. */
export const RECOVERY_RADII = [130, 420] as const;

/** Level preference, shared by feet and tires: distance plus a real
 * penalty for another level, so a bridge walkway keeps its walker
 * and a deck keeps its car, while a roof with no deck nearby still
 * finds the street below. */
export function recoveryLevelScore(distM: number, candidateY: number, currentY: number): number {
  return distM + Math.abs(candidateY - currentY) * 2.4;
}
