// Hidden free-fly: a word-of-mouth way to pull back from a building,
// land on its roof, and settle back to the street. The rules live here,
// pure and offline-checkable; game.ts owns collision with the mapped
// city, the card, and the consequences of where the player lands.
//
// The protective envelope is the parachute's, deliberately: the
// Memorial / One World Trade Center cylinder and the Statue of Liberty
// cylinder are physical keep-outs at every free-fly altitude, not
// advisory warnings. Free-fly's ceiling sits far below the scenic
// plane's restricted-airspace floors, so sliding around those two
// cylinders is the whole envelope — there is no altitude at which this
// mode crosses them.

import {
  PARACHUTE_RESTRICTED, keepParachuteOut, parachuteRestrictedAt,
} from "./parachute";

const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));
const finiteOr = (v: number, fallback: number) =>
  Number.isFinite(v) ? v : fallback;

/** Durable unlock marker in progress.unlocks. Its presence is what
 * lets the City Guide mention the mode; before the first unlock the
 * guide says nothing, which is the point of a hidden code. */
export const FREE_FLY_UNLOCK = "free-fly";

/** The only spelling of the code: exactly FLY, any case, nothing
 * else, typed in the Go/search box on every device. "Fly to JFK"
 * is an address search, not a code. There is deliberately no
 * in-game key sequence: F is the interact key and must answer on
 * the press itself (2026-12-23 — buffering F for F-L-Y made every
 * ordinary F beside a cone or car feel late). */
export function isFlyCodeEntry(text: string): boolean {
  return text.trim().toUpperCase() === "FLY";
}

export interface FreeFlyCaps {
  /** Metres above sea level; the mode simply will not climb past it. */
  ceiling: number;
  /** Horizontal m/s near the ground / by ~90 m AGL, ordinary pace. */
  cruiseNear: number;
  cruiseHigh: number;
  /** Horizontal m/s near the ground / by ~90 m AGL, Shift or RUN. */
  fastNear: number;
  fastHigh: number;
  /** Climb m/s, ordinary / fast. */
  climb: number;
  climbFast: number;
  /** Descent flare: cap = min(descentMax, descentBase + AGL * rate). */
  descentBase: number;
  descentRate: number;
  descentMax: number;
}

/** Phones and low-power devices fly slower and lower than desktop:
 * the caps are priced against tile streaming, and a phone must never
 * outrun its own map. Desktop numbers stay well under the plane's. */
export function freeFlyCaps(compact: boolean): FreeFlyCaps {
  return compact
    ? {
        ceiling: 230,
        cruiseNear: 11, cruiseHigh: 16,
        fastNear: 20, fastHigh: 28,
        climb: 7.5, climbFast: 10.5,
        descentBase: 1.2, descentRate: 0.28, descentMax: 8,
      }
    : {
        ceiling: 340,
        cruiseNear: 16, cruiseHigh: 24,
        fastNear: 30, fastHigh: 46,
        climb: 10, climbFast: 14,
        descentBase: 1.4, descentRate: 0.32, descentMax: 10,
      };
}

/** Grounded in fly mode is a walk, not a taxi: feet on a roof or the
 * street move at foot pace until Space / UP lifts them again. */
export const FREE_FLY_GROUND_SPEED = 4.2;
export const FREE_FLY_GROUND_FAST = 7;

export function freeFlyHorizontalCap(
  caps: FreeFlyCaps,
  agl: number,
  fast: boolean,
  grounded: boolean,
): number {
  if (grounded) return fast ? FREE_FLY_GROUND_FAST : FREE_FLY_GROUND_SPEED;
  const t = clamp(finiteOr(agl, 0) / 90, 0, 1);
  const near = fast ? caps.fastNear : caps.cruiseNear;
  const high = fast ? caps.fastHigh : caps.cruiseHigh;
  return near + (high - near) * t;
}

/** The parachute's promise, kept in this mode too: however high the
 * descent starts, the last metres arrive at a step, not a fall. */
export function freeFlyDescentCap(caps: FreeFlyCaps, agl: number): number {
  return Math.min(
    caps.descentMax,
    caps.descentBase + Math.max(0, finiteOr(agl, 0)) * caps.descentRate,
  );
}

export type FreeFlyRefusal =
  | "not-started" | "down" | "interior" | "transit" | "vehicle"
  | "flight" | "ride" | "climbing" | "swimming" | "seated"
  | "job" | "wanted" | "restricted" | "airborne";

export interface FreeFlyEligibilityInput {
  started: boolean;
  down: boolean;
  interior: boolean;
  transit: boolean;
  /** Driving, a ride passenger, a takeover, or otherwise in a vehicle. */
  vehicle: boolean;
  /** Scenic plane, parachute, or a flight being set up. */
  flight: boolean;
  /** Cyclone / Wonder Wheel. */
  ride: boolean;
  climbing: boolean;
  swimming: boolean;
  /** Seated, holding a strap, or in a scripted ballpark moment. */
  seated: boolean;
  /** A fare or delivery in progress: work is not done by air. */
  job: boolean;
  wanted: number;
  x: number;
  z: number;
  /** Mid-jump or riding a vehicle roof: land first. */
  airborne: boolean;
}

/** Whether the code may switch the mode on from here. Order matters:
 * the first refusal is the one the player hears, so the place they
 * are standing in outranks the paperwork. */
export function freeFlyEligibility(
  input: FreeFlyEligibilityInput,
): { ok: true } | { ok: false; reason: FreeFlyRefusal; zone?: string } {
  if (!input.started) return { ok: false, reason: "not-started" };
  if (input.down) return { ok: false, reason: "down" };
  if (input.interior) return { ok: false, reason: "interior" };
  if (input.transit) return { ok: false, reason: "transit" };
  if (input.vehicle) return { ok: false, reason: "vehicle" };
  if (input.flight) return { ok: false, reason: "flight" };
  if (input.ride) return { ok: false, reason: "ride" };
  if (input.climbing) return { ok: false, reason: "climbing" };
  if (input.swimming) return { ok: false, reason: "swimming" };
  if (input.seated) return { ok: false, reason: "seated" };
  if (input.job) return { ok: false, reason: "job" };
  if (input.wanted >= 1) return { ok: false, reason: "wanted" };
  const zone = parachuteRestrictedAt(input.x, input.z);
  if (zone) return { ok: false, reason: "restricted", zone: zone.name };
  if (input.airborne) return { ok: false, reason: "airborne" };
  return { ok: true };
}

/** Switching off is a landing decision, never a drop. Grounded: off
 * now. Low, slow and already sinking: the mode lands itself, then
 * switches off. Anything else refuses and names the way down. */
export function freeFlyToggleOff(input: {
  grounded: boolean;
  agl: number;
  vy: number;
  horizontalSpeed: number;
}): "off" | "land-off" | "refuse" {
  if (input.grounded) return "off";
  if (
    finiteOr(input.agl, Infinity) <= 18 &&
    finiteOr(input.vy, Infinity) <= 0.5 &&
    finiteOr(input.horizontalSpeed, Infinity) <= 10
  ) {
    return "land-off";
  }
  return "refuse";
}

export interface FreeFlyStateLike {
  x: number; z: number; y: number;
  vx: number; vz: number; vy: number;
  grounded: boolean;
}

export interface FreeFlyStepInput {
  /** Desired horizontal velocity in m/s (already direction × pace);
   * capped here regardless of what the caller asked for. */
  desiredVx: number;
  desiredVz: number;
  /** -1 descend, 0 hover, 1 climb; fractional for the gentle
   * activation lift. */
  vertical: number;
  fast: boolean;
  compact: boolean;
  /** Real roof, deck, street or water below, this frame. */
  surfaceY: number;
  /** Auto-landing: descend at the flare cap whatever the stick says
   * vertically; horizontal steering still belongs to the player. */
  landing: boolean;
  /** Super-speed address flight only: replaces the ordinary pace
   * cap. The caller prices it against tile streaming (the loading
   * guard) and the approach; ordinary free-fly never sets it. */
  speedCap?: number;
  /** Velocity ease rate for the super-speed arc, whose momentum
   * gathers and sheds faster than a body's. */
  easeRate?: number;
  /** Super-speed arc only: a body crossing the city at 150 m/s
   * cannot clear a tower on a 10 m/s climb, so the arc prices its
   * own verticals. Ordinary free-fly never sets these and keeps
   * the gentle caps; the landing flare still owns the last metres
   * because the caller stops asking for speed near the ground. */
  climbCap?: number;
  descentCap?: number;
}

/** One free-fly step, pure like the parachute's. Velocity eases toward
 * the ask, the ceiling and the restricted cylinders are physical, and
 * the descent flares. The caller owns building collision and the
 * touchdown itself, because only it knows the mapped city; grounded
 * is the caller's word, read here and never set. */
export function stepFreeFly(
  s: FreeFlyStateLike,
  input: FreeFlyStepInput,
  dt: number,
): void {
  const step = Number.isFinite(dt) ? clamp(dt, 0, 0.05) : 0;
  const surfaceY = finiteOr(input.surfaceY, 0);
  const caps = freeFlyCaps(input.compact);
  const agl = Math.max(0, s.y - surfaceY);

  // Horizontal: cap the ask, then ease. Feet gather quickly; a body
  // in open air gathers and settles like something with momentum.
  let wantX = finiteOr(input.desiredVx, 0);
  let wantZ = finiteOr(input.desiredVz, 0);
  const cap = input.speedCap != null && Number.isFinite(input.speedCap)
    ? Math.max(0, input.speedCap)
    : freeFlyHorizontalCap(caps, agl, input.fast, s.grounded);
  const wantSpeed = Math.hypot(wantX, wantZ);
  if (wantSpeed > cap && wantSpeed > 0) {
    wantX *= cap / wantSpeed;
    wantZ *= cap / wantSpeed;
  }
  const ease = 1 - Math.exp(-step *
    (input.easeRate != null && Number.isFinite(input.easeRate)
      ? clamp(input.easeRate, 0.5, 8)
      : s.grounded ? 9 : 2.3));
  s.vx = finiteOr(s.vx, 0) + (wantX - finiteOr(s.vx, 0)) * ease;
  s.vz = finiteOr(s.vz, 0) + (wantZ - finiteOr(s.vz, 0)) * ease;

  // Vertical: climb, hover, or the flared descent. Grounded feet stay
  // on their surface until an actual climb ask lifts them; the caller
  // flips grounded off when the body leaves the surface.
  const vertical = clamp(finiteOr(input.vertical, 0), -1, 1);
  const climbCap = input.climbCap != null && Number.isFinite(input.climbCap)
    ? clamp(input.climbCap, 0, 45) : null;
  // The arc's descent still flares with height: however fast it
  // trades altitude for distance up high, the cap shrinks toward
  // the ordinary step as the surface arrives.
  const descentCap = input.descentCap != null &&
      Number.isFinite(input.descentCap)
    ? Math.max(freeFlyDescentCap(caps, agl),
        Math.min(clamp(input.descentCap, 0, 45), agl * 0.55))
    : freeFlyDescentCap(caps, agl);
  let wantVy: number;
  if (input.landing && !s.grounded) {
    wantVy = -freeFlyDescentCap(caps, agl);
  } else if (vertical > 0) {
    wantVy = vertical *
      (climbCap ?? (input.fast ? caps.climbFast : caps.climb));
  } else if (vertical < 0) {
    wantVy = vertical * descentCap;
  } else {
    wantVy = 0;
  }
  if (s.grounded && wantVy <= 0) {
    s.vy = 0;
    s.y = surfaceY;
  } else {
    const accel = climbCap != null
      ? (wantVy > s.vy ? 42 : 30)
      : wantVy > s.vy ? 11 : 6.5;
    s.vy = finiteOr(s.vy, 0) +
      clamp(wantVy - finiteOr(s.vy, 0), -accel * step, accel * step);
    // The flare is a cap, not a suggestion the easing may overshoot:
    // a fast descent from altitude is already at the cap when the
    // roof arrives, because the cap shrank with the height.
    if (s.vy < 0) {
      s.vy = Math.max(s.vy, -(input.landing
        ? freeFlyDescentCap(caps, agl) : descentCap));
    }
  }

  s.x += s.vx * step;
  s.z += s.vz * step;
  if (!s.grounded || s.vy > 0) s.y += s.vy * step;

  // Ceiling: a lid, not a wall — climb simply stops being climb.
  if (s.y > caps.ceiling) {
    s.y = caps.ceiling;
    if (s.vy > 0) s.vy = 0;
  }

  // Restricted cylinders: slide around the boundary, tangential
  // speed kept, inward speed spent. Steering straight at the
  // Memorial from any side travels around it, never into it.
  const kept = keepParachuteOut(s.x, s.z);
  if (kept.x !== s.x || kept.z !== s.z) {
    const zone = parachuteRestrictedAt(s.x, s.z);
    s.x = kept.x;
    s.z = kept.z;
    if (zone) {
      const dx = s.x - zone.x, dz = s.z - zone.z;
      const d = Math.hypot(dx, dz) || 1;
      const radial = (s.vx * dx + s.vz * dz) / d;
      if (radial < 0) {
        s.vx -= (radial * dx) / d;
        s.vz -= (radial * dz) / d;
      }
    }
  }
}

export type FreeFlyLandingKind = "street" | "roof" | "ballpark" | "water";

/** Flying itself earns no heat — it is a way of looking at the city.
 * Where the feet come down is another matter: a roof is somebody's
 * building, a ballpark field is somebody's workplace, and both answer
 * with the usual trespass heat. Street, park and deck are nobody's. */
export function freeFlyLandingGain(kind: FreeFlyLandingKind): number {
  if (kind === "ballpark") return 0.8;
  if (kind === "roof") return 0.45;
  return 0;
}

/** Keyboard verticals, one reading for every caller: Space climbs
 * and Ctrl settles, and the touch UP/DOWN buttons say the same.
 * E and Q are camera rotation in every mode, free-fly included —
 * they never climb or settle (2026-12-23), and C stays crouch on
 * the ground and does nothing in the air. */
export function freeFlyVerticalAsk(input: {
  space: boolean; touchUp: boolean;
  ctrl: boolean; touchDown: boolean;
}): { up: boolean; down: boolean } {
  return {
    up: input.space || input.touchUp,
    down: input.ctrl || input.touchDown,
  };
}

/** The board pose, pure numbers the caller lerps the skeleton
 * toward. Flat like a board and curved: the whole body prone and
 * near horizontal (rootPitch from upright, so ~1.4 is lying on the
 * wind), chest arched up out of the board, head up looking where
 * it is going, arms straight behind him along the body — hands
 * past the hips, palms back, nothing spread sideways — and legs
 * straight trailing with the slight arch the curve asks for.
 * Speed flattens and sweeps it further; a climb tips the board
 * nose-up, a settle tips it nose-down, never back to upright. */
export interface FreeFlyBoardPose {
  rootPitch: number;
  roll: number;
  torsoPitch: number;
  headPitch: number;
  headYaw: number;
  /** Shoulder pitch from hanging: positive is behind the back. In
   * the prone body a modest angle lays the arm along the torso
   * toward the feet; the old upright lean needed far more. */
  shoulderPitch: number;
  shoulderRoll: number;
  elbowPitch: number;
  hipPitch: number;
  hipRoll: number;
  kneePitch: number;
  /** The prone body is centred on the player, not hung off the
   * feet: shift the root back along facing and lift it, so head
   * and heels straddle the point the camera and collision use. */
  backOffset: number;
  liftOffset: number;
}

export function freeFlyBoardPose(
  speed: number, vy: number, t: number,
): FreeFlyBoardPose {
  const fast = clamp(finiteOr(speed, 0) / 30, 0, 1);
  const climb = clamp(finiteOr(vy, 0) / 10, -1, 1);
  const sway = Math.sin(finiteOr(t, 0) * 1.8);
  return {
    rootPitch: clamp(1.34 + fast * 0.1 - climb * 0.1, 1.18, 1.5),
    roll: sway * 0.025,
    torsoPitch: -0.2 - fast * 0.04,
    headPitch: -0.66 + climb * 0.06,
    headYaw: Math.sin(finiteOr(t, 0) * 0.6) * 0.05,
    shoulderPitch: 0.48 + fast * 0.16,
    shoulderRoll: 0.1,
    elbowPitch: -0.1,
    hipPitch: 0.1 + fast * 0.06,
    hipRoll: 0.07,
    kneePitch: 0.08,
    backOffset: 0.78,
    liftOffset: 0.36,
  };
}

/** Blend in on takeoff, out on landing: the board arrives over
 * about half a second of lift and lets go over the settle, so
 * neither end snaps and grounded feet are an ordinary walk again.
 * The caller smoothsteps the result; this only keeps the clock. */
export function stepFreeFlyPoseBlend(
  blend: number, airborne: boolean, dt: number,
): number {
  const step = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
  const from = clamp(finiteOr(blend, 0), 0, 1);
  const target = airborne ? 1 : 0;
  const next = from + (target - from) *
    (1 - Math.exp(-step * (airborne ? 5.5 : 6.5)));
  return Math.abs(next - target) < 0.002 ? target : next;
}

/** The prone body is a capsule, not a point: head to heels it spans
 * about 1.8 m along facing, so facade collision samples these
 * offsets (metres ahead of the player point) each with this radius.
 * The old single 0.45 m circle at the centre let head, hands and
 * heels sink into glass while the centre stayed legally outside
 * (Hyatt facade, 2026-12-23). */
export const FREE_FLY_BODY_RADIUS = 0.42;
export const FREE_FLY_BODY_OFFSETS = [-0.88, -0.44, 0, 0.44, 0.88] as const;

/** Slide, don't stick: remove the into-wall part of a velocity,
 * keep the along-wall part whole. Applied on every facade contact
 * so the next substep travels along the glass instead of
 * re-penetrating it and being pushed out again. */
export function freeFlySlideVelocity(
  vx: number, vz: number, nx: number, nz: number,
): { vx: number; vz: number } {
  const len = Math.hypot(nx, nz);
  if (!Number.isFinite(vx + vz) || len < 0.0001) {
    return { vx: finiteOr(vx, 0), vz: finiteOr(vz, 0) };
  }
  const ux = nx / len, uz = nz / len;
  const inward = vx * ux + vz * uz;
  if (inward >= 0) return { vx, vz };
  return { vx: vx - inward * ux, vz: vz - inward * uz };
}

/** Super-speed address flight: GPS to an address while already
 * flying and the body flies there instead — up over the roofs,
 * across at a speed no boost reaches, then down to the sidewalk
 * the address would have put you on. Jump teleports, always;
 * only GPS is super speed. Phones fly it slower and lower,
 * priced against tile streaming like every other cap here. */
export interface SuperFlyCaps {
  /** Cruise m/s in open, loaded air. */
  cruiseSpeed: number;
  /** Metres: the arc's cruising altitude, under the mode ceiling. */
  cruiseAlt: number;
  /** Metres of lookahead the loading guard prices speed against. */
  lookahead: number;
}

export function superFlyCaps(compact: boolean): SuperFlyCaps {
  // Roof-skimming, not airliner: at the old 285 m cruise (940 ft)
  // the built city was a postage stamp behind and empty sky ahead,
  // and even 165 m read high with the map thinning out under it
  // (2026-12-23, twice). ~108 m desktop / 82 m phone keeps towers
  // and streets filling the frame; the obstacle scan lifts the
  // arc over whatever actually stands in the way, and UP/DOWN
  // move the cruise live. The pace is priced to what tile
  // building can actually stay ahead of at that height.
  return compact
    ? { cruiseSpeed: 96, cruiseAlt: 82, lookahead: 640 }
    : { cruiseSpeed: 152, cruiseAlt: 108, lookahead: 920 };
}

/** The arc's speed at this moment: full cruise far out, easing to
 * an approach pace as the address arrives, and never faster than
 * the loaded city ahead can support. `loadedAhead` is how many
 * metres of built tile lie along the heading; when the streamer
 * falls behind, the flight slows toward a hover instead of
 * crossing into unbuilt streets — the loading guard. */
export function superFlySpeedCap(input: {
  dist: number;
  compact: boolean;
  loadedAhead: number;
}): number {
  const caps = superFlyCaps(input.compact);
  const dist = Math.max(0, finiteOr(input.dist, 0));
  // Approach: inside ~700 m the pace sheds toward a landing glide.
  const approach = dist >= 700
    ? caps.cruiseSpeed
    : 14 + (caps.cruiseSpeed - 14) * Math.pow(dist / 700, 1.35);
  const loaded = Math.max(0, finiteOr(input.loadedAhead, 0));
  // Guard: full speed wants the whole lookahead built; a short
  // runway of tile prices the pace down hard and early, so the
  // arc sheds speed while there is still city under it instead
  // of arriving at the void at cruise and hovering over nothing
  // (2026-12-23: sometimes amazing, sometimes no map at all).
  const guard = loaded >= caps.lookahead
    ? caps.cruiseSpeed
    : 6 + (caps.cruiseSpeed - 6) *
      Math.pow(clamp(loaded / caps.lookahead, 0, 1), 1.9);
  return Math.min(approach, guard);
}

/** The arc's altitude ask: climb to cruise, hold it across, then
 * trade height for distance on a glide that arrives over the
 * address with a flare's worth of height left. */
export function superFlyTargetAlt(input: {
  dist: number;
  compact: boolean;
  arrivalY: number;
  currentY: number;
}): number {
  const caps = superFlyCaps(input.compact);
  const dist = Math.max(0, finiteOr(input.dist, 0));
  const arrivalY = finiteOr(input.arrivalY, 0);
  // Cruise is the cruise: starting the arc already high (a boost
  // climb, the old 940 ft) settles down to roof-skimming instead
  // of holding whatever altitude it inherited.
  const cruise = caps.cruiseAlt;
  const glide = arrivalY + clamp(dist * 0.42, 0, cruise - arrivalY);
  return Math.min(cruise, Math.max(arrivalY, glide));
}

/** UP/DOWN during the super-speed arc move the cruise itself:
 * the offset rides on the arc's altitude ask, bounded to a safe
 * band — low enough to skim roofs on purpose, high enough to
 * clear Midtown when asked — and the caller fades it out on the
 * final approach so the landing still arrives. */
export function superFlyAltitudeOffset(input: {
  offset: number;
  up: boolean;
  down: boolean;
  dt: number;
  compact: boolean;
}): number {
  const step = Number.isFinite(input.dt) ? clamp(input.dt, 0, 0.1) : 0;
  const rate = input.compact ? 24 : 32;
  const lo = input.compact ? -36 : -48;
  const hi = input.compact ? 110 : 150;
  const next = finiteOr(input.offset, 0) +
    ((input.up ? 1 : 0) - (input.down ? 1 : 0)) * rate * step;
  return clamp(next, lo, hi);
}

/** The arc's full altitude ask: the glide, plus the player's
 * UP/DOWN offset (fading inside the last stretch so DOWN can
 * never hold the body off its own landing), raised over the
 * tallest tower the corridor scan found ahead. Obstacle
 * clearance outranks the offset — DOWN asks for lower, it does
 * not ask to be inside a building — and the whole ask stays
 * under the mode ceiling and above a floor that keeps the
 * skim out of the street furniture. */
export function superFlyCruiseAlt(input: {
  dist: number;
  compact: boolean;
  arrivalY: number;
  currentY: number;
  offset: number;
  obstacleTop: number;
}): number {
  const base = superFlyTargetAlt(input);
  const dist = Math.max(0, finiteOr(input.dist, 0));
  const fade = clamp(dist / 320, 0, 1);
  const asked = base + finiteOr(input.offset, 0) * fade;
  const obstacle = finiteOr(input.obstacleTop, 0);
  // Clearance fades out well before arrival: the destination's
  // own tower stands in the scan lane, and holding the arc over
  // it until the last metres would trade the glide for a dive
  // and an overshoot. Inside 150 m the glide owns the altitude
  // and the corner escape owns any actual wedge.
  const cleared = obstacle > 0 && dist > 150
    ? Math.max(asked, obstacle + 15)
    : asked;
  const ceiling = freeFlyCaps(input.compact).ceiling - 8;
  const floor = dist > 320
    ? (input.compact ? 34 : 42)
    : finiteOr(input.arrivalY, 0);
  return clamp(cleared, Math.min(floor, ceiling), ceiling);
}

/** Corner-stall watchdog, pure: the arc is asked for a real pace
 * (the loading guard allows it) but the body is barely moving
 * far from the address — a tower corner has it, sliding on two
 * facades at once (Shubert Alley, 590 ft, 1 mph, 2026-12-23).
 * A loading-guard hover never trips this, because there the ask
 * itself is the crawl. Escape after about a second, not the old
 * two and a half spent grinding glass. */
export function superFlyStallStep(input: {
  stallT: number;
  speed: number;
  pace: number;
  dist: number;
  dt: number;
}): { stallT: number; escape: boolean } {
  const step = Number.isFinite(input.dt) ? clamp(input.dt, 0, 0.1) : 0;
  const stuck = finiteOr(input.pace, 0) > 15 &&
    finiteOr(input.dist, 0) > 60 &&
    finiteOr(input.speed, Infinity) <
      Math.max(7, finiteOr(input.pace, 0) * 0.32);
  if (!stuck) {
    return { stallT: Math.max(0, finiteOr(input.stallT, 0) - step * 2),
      escape: false };
  }
  const stallT = finiteOr(input.stallT, 0) + step;
  return stallT > 1.1
    ? { stallT: 0, escape: true }
    : { stallT, escape: false };
}

/** A waypoint around a restricted cylinder when the straight line
 * would cross it: the point on the boundary nearest the line,
 * pushed clear and nudged along the direction of travel, so the
 * arc bends around the Memorial or Liberty and never enters.
 * Null when the line is already clear or the destination itself
 * is inside (the caller then refuses the arc outright). */
export function superFlyWaypoint(
  fromX: number, fromZ: number, toX: number, toZ: number,
): { x: number; z: number } | null {
  for (const zone of PARACHUTE_RESTRICTED) {
    const dx = toX - fromX, dz = toZ - fromZ;
    const len2 = dx * dx + dz * dz;
    if (len2 < 1) continue;
    const t = clamp(
      ((zone.x - fromX) * dx + (zone.z - fromZ) * dz) / len2, 0, 1);
    const cx = fromX + dx * t, cz = fromZ + dz * t;
    const clear = zone.radius + 45;
    if (Math.hypot(cx - zone.x, cz - zone.z) >= clear) continue;
    if (Math.hypot(toX - zone.x, toZ - zone.z) < zone.radius) continue;
    if (t <= 0.001 || t >= 0.999) continue;
    const len = Math.sqrt(len2);
    const ux = dx / len, uz = dz / len;
    // Out from the centre through the line's closest point; a line
    // through the centre picks the side the traveller is already on.
    let ox = cx - zone.x, oz = cz - zone.z;
    const od = Math.hypot(ox, oz);
    if (od < 1) { ox = -uz; oz = ux; } else { ox /= od; oz /= od; }
    return {
      x: zone.x + ox * clear + ux * 60,
      z: zone.z + oz * clear + uz * 60,
    };
  }
  return null;
}
