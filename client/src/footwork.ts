// Crouch and jump, the FPS manners (2026-12-21).
//
// Ctrl is crouch in Counter-Strike and crouch is a verb every polished
// shooter has, so the city gets it properly rather than as a pose: a
// lower body that ducks under real mapped overhangs a standing player
// collides with, slower and quieter feet the police and bystanders
// notice from less far, a camera that settles with the body, and no
// standing back up through a ceiling that is actually there. What it
// is not is invisibility: close up, everyone still sees you, and
// crouched is slow, which is exactly what an arrest wants. Shift
// through the crouch is the speedy tiptoe below: quicker low feet
// for a price in notice.
//
// The same pass fixed the jump. Space keydown never checked the
// operating system's auto-repeat, so holding it fired jump after
// jump — a free bunny hop, spotted by someone with CS bunny-hop days
// behind him. One press is one jump now: a held key does nothing
// after the first press, and the next jump takes a release and a
// fresh press. A press a beat before landing is remembered briefly,
// the way shipped games forgive the timing, but it is still that one
// press spending itself once.

/** Crouch-walk speed, m/s. Walk is 4.3 and run 9.3 (a little
 * quicker again after the 2026-12-25 retest: "good, but maybe
 * just a little bit faster"); low and quiet costs more than half
 * the walk, the trade every crouch makes. */
export const CROUCH_SPEED = 2.0;
export const WALK_SPEED = 4.3;
export const RUN_SPEED = 9.3;

/** Speedy tiptoe (2026-12-21): Shift and Ctrl together — RUN and
 * CROUCH both lit on a phone. Faster than the crouch crawl and
 * quicker than a walk, slower than the sprint it is quieter than:
 * the gait for crossing a lit plaza low without giving the whole
 * block your footsteps. The trade is real both ways — noticed from
 * farther than a crawl, nearer than a sprint, and half the evasion
 * bonus — so it is a choice, not a strict upgrade to either. */
export const TIPTOE_SPEED = 5.6;

/** Headroom the building collision asks for, metres above the feet.
 * Standing keeps the shipped 2.2 (a mapped part whose underside is
 * higher than that was always walkable-under); crouched, the head is
 * near 1.5, so an underside above 1.62 is a real duck-under. */
export const STAND_HEADROOM_M = 2.2;
export const CROUCH_HEADROOM_M = 1.62;

/** Blend past which the body counts as low: headroom, detection and
 * the quiet evasion bonus all read the same line, so a half-finished
 * duck is never stealth the pose has not earned yet. */
export const LOW_PROFILE_BLEND = 0.55;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** One frame of the duck. Down a little faster than up — dropping is
 * gravity's idea, standing is the legs' — and linear here, because
 * the pose smoothsteps it; a frame-rate-dependent ease would make a
 * slow phone crouch in slow motion. */
export function stepCrouchBlend(blend: number, want: boolean, dt: number): number {
  const rate = want ? 1 / 0.16 : 1 / 0.21;
  return clamp01(blend + (want ? 1 : -1) * rate * Math.max(0, dt));
}

/** The tiptoe eases on the same clock as the duck: adding Shift
 * mid-crouch gathers speed, letting it go settles back to the
 * crawl, and neither is a step in the feet. */
export const stepTiptoeBlend = stepCrouchBlend;

/** Top foot speed for the gait the body is actually in. Standing,
 * walk or run; as the duck lands the top speed settles to the
 * crawl — or to the tiptoe, when run is held through the crouch.
 * Both blends ease, so every transition between the four gaits is
 * a gather or a settle, never a snap. */
export function footTopSpeed(
  running: boolean, crouchBlend: number, tiptoeBlend: number,
): number {
  const base = running ? RUN_SPEED : WALK_SPEED;
  const low = CROUCH_SPEED +
    (TIPTOE_SPEED - CROUCH_SPEED) * crouchEase(tiptoeBlend);
  return base + (low - base) * crouchEase(crouchBlend);
}

/** The pose's easing: soft at both ends, exact at 0 and 1 so standing
 * is bit-for-bit the shipped gait and a full crouch is the full pose. */
export function crouchEase(blend: number): number {
  const k = clamp01(blend);
  return k * k * (3 - 2 * k);
}

export function isLowProfile(blend: number): boolean {
  return blend > LOW_PROFILE_BLEND;
}

/** Which headroom the building collision uses this frame. */
export function headroomM(blend: number): number {
  return isLowProfile(blend) ? CROUCH_HEADROOM_M : STAND_HEADROOM_M;
}

/** Is this mapped part a ceiling a crouched player is under and a
 * standing one would hit? The underside has to be above the crouched
 * head (lower than that, collision never let anyone in) and at or
 * below standing headroom, and the part has to actually reach down
 * toward this floor — a deck overhead is not a ceiling. */
export function ceilingBlocksStanding(
  minHeight: number, height: number, groundY: number,
): boolean {
  if (groundY > height - 0.6) return false; // standing on it, not under it
  return minHeight > groundY + CROUCH_HEADROOM_M &&
    minHeight <= groundY + STAND_HEADROOM_M;
}

export interface DetectionRanges {
  /** Bystander who can witness a crime. */
  civilian: number;
  /** Cruiser / officer who saw the crime itself. */
  policeSaw: number;
  officerSaw: number;
  /** Pursuit contact: close enough whatever the sightline, and the
   * line-of-sight range beyond it, for a cruiser and an officer. */
  carClose: number;
  carLos: number;
  officerClose: number;
  officerLos: number;
}

/** Who notices you, standing and low. The standing column is the
 * shipped city to the metre; crouching shrinks every range by about
 * a third and none of them to nothing — a cruiser eight metres away
 * has you however low you are, and a bystander you are crouched
 * beside still watched you do it. */
export function detectionRanges(lowProfile: boolean, tiptoe = false): DetectionRanges {
  if (!lowProfile)
    return { civilian: 26, policeSaw: 72, officerSaw: 48, carClose: 13, carLos: 68, officerClose: 12, officerLos: 55 };
  // Tiptoeing is low but quicker feet: noticed from farther than a
  // crawl, nearer than standing — every range between the two.
  return tiptoe
    ? { civilian: 20, policeSaw: 58, officerSaw: 40, carClose: 10, carLos: 55, officerClose: 9.5, officerLos: 45 }
    : { civilian: 16, policeSaw: 48, officerSaw: 32, carClose: 8, carLos: 44, officerClose: 7.5, officerLos: 36 };
}

/** Evasion while low and slow, on top of distance, crowd and
 * enclosure. Crouch-walking away still counts; anything faster than
 * a crouch can go is not laying low, whatever the pose says. */
export function crouchEvasionBonus(
  lowProfile: boolean, speed: number, tiptoe = false,
): number {
  if (!lowProfile) return 0;
  // The tiptoe keeps half the bonus at its own speed: quieter than
  // a sprint, never as quiet as the crawl it outruns.
  return tiptoe
    ? (speed < TIPTOE_SPEED + 0.4 ? 0.025 : 0)
    : (speed < CROUCH_SPEED + 0.4 ? 0.05 : 0);
}

// --- starting, stopping, turning -------------------------------------------
// The feet used to teleport between velocities: full walk speed the
// first frame W went down, a dead stop the frame it lifted, and a
// sideways sprint the frame the stick swung — and because the
// camera orbits the body rigidly, every one of those steps was a
// camera jerk (2026-12-24, East 54th video: "camera jerks every
// WASD/joystick move start", and again on every direction change).
// The body now carries a real velocity that gathers and settles:
// exponential approach, frame-rate independent, quick enough that
// a tap still steps and a reversal still answers, slow enough that
// no frame ever contains a velocity the last frame did not almost
// have. The camera inherits the smoothness for free, which is the
// point — smoothing the camera instead would lag the view behind
// walls the collision already solved.

export interface FootVelocity { x: number; z: number }

/** Gather rate, 1/s. At 9/s a walk reaches ~63% in 0.11 s and ~95%
 * in a third of a second: a step, not a launch. */
export const FOOT_GATHER_RATE = 9;
/** Settle rate, 1/s — stopping a touch quicker than starting, the
 * way feet brake, but still a settle and never a wall. */
export const FOOT_SETTLE_RATE = 11;

/** One frame of foot velocity toward the wanted velocity. Wanted
 * slower than current (or stopped) settles; wanted faster or
 * turned gathers. A turn at full speed is a gather: the velocity
 * vector swings through the arc instead of snapping to the new
 * heading, so direction changes curve like a person turning. */
export function stepFootVelocity(
  current: FootVelocity,
  want: FootVelocity,
  dt: number,
): FootVelocity {
  const step = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0));
  const curSpeed = Math.hypot(current.x, current.z);
  const wantSpeed = Math.hypot(want.x, want.z);
  const rate = wantSpeed < curSpeed - 0.01 ? FOOT_SETTLE_RATE : FOOT_GATHER_RATE;
  const k = 1 - Math.exp(-step * rate);
  const x = current.x + (want.x - current.x) * k;
  const z = current.z + (want.z - current.z) * k;
  // Below a shuffle the settle is done: exact zero, so standing is
  // standing and the idle pose is not fed a phantom crawl.
  if (wantSpeed === 0 && Math.hypot(x, z) < 0.04) return { x: 0, z: 0 };
  return { x, z };
}

/** How long a jump press just before landing is remembered. */
export const JUMP_BUFFER_MS = 140;

export type JumpPress = "jump" | "buffer" | "ignore";

/** One press, one jump. An auto-repeat keydown is the operating
 * system talking, not the player: it never jumps and never buffers,
 * so a key held through a whole arc lands and stays landed. A fresh
 * press on the ground jumps; a fresh press in the air is buffered
 * for the landing it was clearly aimed at; a press where jumping is
 * not a verb at all (a vehicle, the water, a ride) is nothing. */
export function jumpPress(opts: {
  repeat: boolean;
  /** Jumping is a verb here at all: on foot, started, not swimming. */
  canJump: boolean;
  grounded: boolean;
}): JumpPress {
  if (opts.repeat || !opts.canJump) return "ignore";
  return opts.grounded ? "jump" : "buffer";
}
