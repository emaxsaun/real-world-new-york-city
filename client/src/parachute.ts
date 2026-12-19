// Parachuting out of the flight-school plane, fun first and safe by
// construction (player request, 2026-12-18: "should i have a parachute
// out feature of a plane? could be fun lol").
//
// The instructor never leaves the aeroplane: the player goes out of the
// door, the instructor keeps the controls and flies the plane home, and
// the consequences arrive by radio and paperwork. There is no crash, no
// death and no way to turn a canopy into a way onto the 9/11 Memorial,
// One World Trade Center or the Statue of Liberty — the door stays shut
// near those places and the canopy itself will not cross their boundary.
//
// Freefall is the player's until the automatic activation device says
// otherwise. That device is the guarantee under the fun: whatever the
// player does, the canopy is open with real height in hand, the descent
// flares at the bottom, and touchdown is a landing rather than a fall.

import { angleWrap } from "./flight";

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export interface ParachuteStateLike {
  x: number; z: number; y: number;
  vx: number; vz: number; vy: number;
  heading: number;
  phase: "freefall" | "canopy";
  /** Seconds since leaving the door. */
  t: number;
  /** Seconds since the canopy opened; 0 in freefall. */
  canopyT: number;
}

/** Places a canopy never goes. Smaller than the plane's airspace
 * cylinders — a parachute over the Hudson or the Brooklyn Bridge is the
 * point of the feature — but comfortably larger than the Memorial, One
 * World Trade Center and Liberty themselves. */
export const PARACHUTE_RESTRICTED = [
  { name: "the 9/11 Memorial", x: -2329, z: 5167, radius: 430 },
  { name: "the Statue of Liberty", x: -4975, z: 7659, radius: 280 },
] as const;

export const PARACHUTE_MIN_ALTITUDE = 225;
export const PARACHUTE_MIN_CLEARANCE = 130;
/** The automatic activation device: metres above the surface below. */
export const PARACHUTE_AUTO_DEPLOY_AGL = 170;

export function parachuteRestrictedAt(x: number, z: number, pad = 0) {
  return PARACHUTE_RESTRICTED.find((zone) =>
    Math.hypot(x - zone.x, z - zone.z) < zone.radius + pad) ?? null;
}

export type ParachuteRefusal = "phase" | "restricted" | "low";

/** Whether the door may open at all. Takeoff, approach, final and
 * rollout belong to the instructor; free flight and the scenic tour are
 * where the player has height, speed and a choice. */
export function parachuteEligibility(input: {
  phase: string;
  x: number; z: number; y: number;
  surfaceY: number;
}): { ok: true } | { ok: false; reason: ParachuteRefusal; zone?: string } {
  if (input.phase !== "free" && input.phase !== "scenic") {
    return { ok: false, reason: "phase" };
  }
  const zone = parachuteRestrictedAt(input.x, input.z, 120);
  if (zone) return { ok: false, reason: "restricted", zone: zone.name };
  if (input.y < PARACHUTE_MIN_ALTITUDE ||
      input.y - input.surfaceY < PARACHUTE_MIN_CLEARANCE) {
    return { ok: false, reason: "low" };
  }
  return { ok: true };
}

/** The boundary is physical, not advisory: a canopy steered at a
 * restricted place slides around its edge instead of crossing it. */
export function keepParachuteOut(x: number, z: number): { x: number; z: number } {
  let out = { x, z };
  for (const zone of PARACHUTE_RESTRICTED) {
    const dx = out.x - zone.x, dz = out.z - zone.z;
    const d = Math.hypot(dx, dz);
    if (d >= zone.radius) continue;
    // Dead centre cannot be reached through this function, but a
    // caller that starts there still gets a finite way out.
    const ux = d > 0.001 ? dx / d : 1;
    const uz = d > 0.001 ? dz / d : 0;
    out = { x: zone.x + ux * zone.radius, z: zone.z + uz * zone.radius };
  }
  return out;
}

export function deployParachute(s: ParachuteStateLike): boolean {
  if (s.phase === "canopy") return false;
  s.phase = "canopy";
  s.canopyT = 0;
  return true;
}

/** One parachute step, kept pure so the guarantees are checked offline.
 * `desiredHeading` is where the stick or WASD is asking to go, or null
 * for no input; `surfaceY` is the real roof, deck, street or water
 * below the player this frame. The caller owns building-side collision
 * and touchdown, because only it knows the mapped city. */
export function stepParachute(
  s: ParachuteStateLike,
  desiredHeading: number | null,
  dt: number,
  surfaceY: number,
): { deployed: boolean; automatic: boolean } {
  const step = Number.isFinite(dt) ? clamp(dt, 0, 0.05) : 0;
  // A non-finite ground height never satisfied the auto-deploy test,
  // so the jumper fell past the world (Claude round 3, reproduced);
  // treat it as sea level.
  if (!Number.isFinite(surfaceY)) surfaceY = 0;
  s.t += step;
  let deployed = false;
  let automatic = false;
  if (s.phase === "freefall" && s.t > 0.7 &&
      s.y - surfaceY <= PARACHUTE_AUTO_DEPLOY_AGL) {
    deployed = deployParachute(s);
    automatic = deployed;
  }

  if (desiredHeading != null) {
    const turnRate = s.phase === "canopy" ? 0.9 : 0.55;
    s.heading = angleWrap(s.heading +
      clamp(angleWrap(desiredHeading - s.heading), -turnRate * step, turnRate * step));
  }

  if (s.phase === "freefall") {
    // The plane's speed bleeds off in the slipstream; body flight can
    // still carry the player toward a chosen piece of city.
    const wantX = Math.sin(s.heading) * 13;
    const wantZ = Math.cos(s.heading) * 13;
    const drag = 1 - Math.exp(-step * 0.55);
    s.vx += (wantX - s.vx) * drag;
    s.vz += (wantZ - s.vz) * drag;
    s.vy += clamp(-38 - s.vy, -17 * step, 17 * step);
  } else {
    s.canopyT += step;
    const agl = Math.max(0, s.y - surfaceY);
    // A ram-air canopy with a real flare: brisk enough up high that a
    // scenic exit is a ride rather than a commute, gentle at the bottom
    // whatever the player was doing with the stick.
    const forward = agl < 12 ? 5.5 : 9.5;
    const wantX = Math.sin(s.heading) * forward;
    const wantZ = Math.cos(s.heading) * forward;
    const settle = 1 - Math.exp(-step * 1.7);
    s.vx += (wantX - s.vx) * settle;
    s.vz += (wantZ - s.vz) * settle;
    const descent = agl > 35 ? -6.2 : agl > 12 ? -4.2 : -1.7;
    // Opening shock is a firm pull, not a teleport to canopy speed.
    s.vy += clamp(descent - s.vy, -7 * step, 19 * step);
  }

  s.x += s.vx * step;
  s.z += s.vz * step;
  s.y += s.vy * step;
  const kept = keepParachuteOut(s.x, s.z);
  s.x = kept.x;
  s.z = kept.z;
  return { deployed, automatic };
}
