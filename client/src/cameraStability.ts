// Camera stability at the places cameras actually fail: shop thresholds,
// facade corners, thin street furniture and the wall of a room.
//
// Two separate faults produced the reported rapid view flicking.
//
// Outdoors, collision sampled points every 0.3-0.45 m. A pole, tree or
// kiosk could appear and disappear between samples as the player moved;
// the camera snapped in instantly, then immediately began easing back
// out, then snapped in again. Circular blockers are now intersected
// analytically, pull-in remains immediate for safety, and release needs
// continuous clear space before a gentle ease.
//
// Indoors, a crushed-orbit solver used to choose a side of the room to
// slide along. With no memory two sides could win on alternate frames;
// with hysteresis, continuity and a rate-limited offset it stopped
// flicking and instead swooped — every doorway, every inside place
// (2026-12-17). The room camera below has no side to choose and no
// memory at all: the player's own orbit, pulled in by the walls.

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export interface CameraBlocker {
  x: number;
  z: number;
  r: number;
  /** Bottom and top of the drawn obstacle. */
  y: number;
  h: number;
}

/** First distance at which a 3D camera ray enters a vertical cylinder,
 * or null. Distance is measured along the ray, exactly as the sampled
 * building/deck test measures it. */
export function rayBlockerDistance(
  originX: number,
  originZ: number,
  targetY: number,
  yaw: number,
  pitch: number,
  blocker: CameraBlocker,
  padding = 0.22,
): number | null {
  const horizontal = Math.cos(pitch);
  const dx = Math.sin(yaw) * horizontal;
  const dz = Math.cos(yaw) * horizontal;
  const dy = Math.sin(pitch);
  const ox = originX - blocker.x;
  const oz = originZ - blocker.z;
  const radius = blocker.r + padding;
  const a = dx * dx + dz * dz;
  if (a < 0.000001) return null;
  const b = 2 * (ox * dx + oz * dz);
  const c = ox * ox + oz * oz - radius * radius;
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return null;
  const root = Math.sqrt(discriminant);
  let enter = (-b - root) / (2 * a);
  let exit = (-b + root) / (2 * a);
  if (exit < 0) return null;
  enter = Math.max(0, enter);

  // Intersect the horizontal interval with the obstacle's height slab.
  // The sampled test accepted a little below the base; keep that margin
  // so a camera at ankle height does not slip under a drawn kiosk.
  const y0 = blocker.y - 0.3;
  const y1 = blocker.h;
  if (Math.abs(dy) < 0.000001) {
    if (targetY <= y0 || targetY >= y1) return null;
  } else {
    const t0 = (y0 - targetY) / dy;
    const t1 = (y1 - targetY) / dy;
    enter = Math.max(enter, Math.min(t0, t1));
    exit = Math.min(exit, Math.max(t0, t1));
    if (exit < enter) return null;
  }
  return enter;
}

export interface ExteriorCameraState {
  distance: number;
  clearFor: number;
  /** A wall or pole is currently holding the camera in. Player zoom
   * is already smoothed before it arrives here, so unblocked zoom
   * must pass straight through; only collision release debounces. */
  blocked?: boolean;
  /** Last frame's wanted distance, so a player zooming out can be
   * told apart from geometry opening up on its own. */
  lastWant?: number;
  /** Last frame's orbit and player position. Collision memory only
   * means anything for the view it was measured on. */
  lastView?: { yaw: number; pitch: number; x: number; z: number };
  /** Seconds since the orbit last turned. The corner debounce may not
   * run inside this window: a rotation ends slowly, its last frames
   * fall under any per-frame threshold, and the debounce then eased
   * the camera out a little after the hand stopped (2026-12-17,
   * "after rotate it does a slight zoom back, should not do zoom
   * back at all, even a little"). */
  sinceTurn?: number;
}

export interface ExteriorCameraView {
  yaw: number;
  pitch: number;
  x: number;
  z: number;
}

/** Immediate pull-in, debounced release. If desired distance alternates
 * between a wall and open street, the camera stays at the wall distance
 * instead of pumping in and out; once the street has really opened, it
 * eases back without a jump. */
export function stableExteriorDistance(
  state: ExteriorCameraState,
  clear: number,
  dt: number,
  want: number = clear,
  view?: ExteriorCameraView,
): number {
  const step = clamp(dt, 0, 0.1);
  const desired = Math.min(clear, want);
  // The player is zooming out right now (the smoothed want is still
  // rising): take all the clear space there is, at once. Without this
  // a camera that had been held in by a wall, then zoomed out into
  // space that was already clear, crept toward it at the collision
  // release rate of 0.85 m/s — seconds of slow zoom after the fingers
  // lifted, the other half of the trackpad report (2026-12-17). The
  // debounce below still owns geometry that opens on its own while
  // the wanted distance is standing still.
  const zoomingOut = state.lastWant != null && want > state.lastWant + 0.002;
  state.lastWant = want;
  // The view itself moved: the player is rotating the orbit, or has
  // just arrived somewhere else entirely. The debounced release below
  // was built for a facade corner blinking while walking, and applied
  // to a turning camera it became the bug — zoomed a little out with a
  // wall behind, every turn that opened clear space left the camera
  // creeping out at 0.85 m/s after the hand stopped, and a teleport
  // carried the old street's blocked distance into the new one and
  // crept there too (2026-12-17, "zoom out still happens when zoomed
  // a little out and rotating and also traveling between addresses").
  // A turned or relocated view takes its measured clear space at once,
  // so the distance is always the player's zoom clamped by the wall
  // actually behind them — never a memory of another view. The angle
  // threshold sits above float noise; a position jump is a teleport,
  // never a walk.
  const last = state.lastView;
  const turned = !!(view && last &&
    (Math.abs(Math.atan2(Math.sin(view.yaw - last.yaw), Math.cos(view.yaw - last.yaw))) > 0.00005 ||
      Math.abs(view.pitch - last.pitch) > 0.00005 ||
      Math.hypot(view.x - last.x, view.z - last.z) > 4));
  // Updated in place after comparison: no per-frame view copies.
  if (view) { if (state.lastView) Object.assign(state.lastView, view); else state.lastView = { ...view }; }
  else state.lastView = undefined;
  state.sinceTurn = turned ? 0 : (state.sinceTurn ?? Infinity) + step;
  // Inside the window the distance is exactly the player's zoom
  // clamped by the wall behind them, every frame — so when the window
  // ends the camera is already there and nothing is left to creep.
  if (zoomingOut || turned || state.sinceTurn < 2) {
    state.blocked = clear < want - 0.015;
    state.clearFor = 0;
    state.distance = desired;
    return state.distance;
  }
  if (clear < want - 0.015) {
    // Real geometry in the way: pull in at once, never sit in a wall.
    // A clear distance creeping back along a facade is followed slowly.
    state.blocked = true;
    state.clearFor = 0;
    state.distance = desired < state.distance
      ? desired
      : Math.min(desired, state.distance + step * 0.85);
    return state.distance;
  }
  if (!state.blocked) {
    // Open street: the smoothed player zoom is the distance, both
    // directions. Debouncing this was why zoom-out lagged and, with
    // instant pull-in, zoom-in jumped.
    state.distance = want;
    state.clearFor = 0;
    return state.distance;
  }
  // The wall may only have blinked at a corner. Hold, then release.
  if (want <= state.distance) {
    state.distance = want;
    return state.distance;
  }
  state.clearFor += step;
  if (state.clearFor < 0.24) return state.distance;
  const eased = state.distance + (want - state.distance) * (1 - Math.exp(-step * 2.05));
  state.distance = Math.min(want, eased + step * 0.28);
  if (want - state.distance < 0.02) {
    state.distance = want;
    state.blocked = false;
    state.clearFor = 0;
  }
  return state.distance;
}

export interface RoomCameraInput {
  playerU: number;
  playerV: number;
  /** The player's requested orbit position, before the room has a say. */
  desiredU: number;
  desiredV: number;
  desiredY: number;
  /** Height of the point the camera looks at, so a pulled-in camera
   * keeps the player's pitch instead of the full orbit's height. */
  targetY: number;
  u0: number;
  u1: number;
  v0: number;
  v1: number;
  y0: number;
  y1: number;
}

/** The room camera: the player's orbit, pulled in by the walls, and
 * nothing else. No memory, no slide, no smoothing state — a clamp of a
 * continuous orbit is itself continuous, so the camera moves exactly
 * when the player or their hand moves it, and a stationary player gets
 * a stationary camera.
 *
 * What this replaced (2026-12-17, "when you enter any store the camera
 * does like a swoop around... any inside place"): a crushed orbit slid
 * along the wall at a rate limit of 1.55 rad/s. Entry is crushed by
 * construction — the player stands 1.35 m inside the door, the camera
 * bound is 0.5 m from the wall, so 0.85 m of the 6.5 m orbit survives
 * — and the solver therefore set off sideways on the first frame of
 * every shop, theatre, lobby, home and kitchen, reaching 74 degrees
 * off axis about a second later. Because movement reads the actual
 * camera yaw, a held joystick curved with it, which is why the phone
 * showed it most; walking in far enough disengaged the slide and the
 * camera swooped back, and approaching the door to leave engaged it
 * again. Hysteresis had fixed the older side-to-side flick by making
 * the same wrong move slowly.
 *
 * Pulling in is what the street camera already does at a facade, so
 * indoors now behaves like outdoors: close over the shoulder at the
 * threshold, opening out as the player walks in, the view direction
 * always the one the player chose. The height follows the distance
 * that survived the walls, never the requested orbit — the old camera
 * kept the full orbit's height at 0.85 m and looked down at the
 * player's head at 58 degrees, which was most of why hugging felt
 * bad. A floor on the rise keeps a camera the player walks right up
 * to from landing exactly on the point it looks at. */
export function stableRoomCamera(
  input: RoomCameraInput,
): { u: number; v: number; y: number } {
  const pu = clamp(input.playerU, input.u0, input.u1);
  const pv = clamp(input.playerV, input.v0, input.v1);
  const u = clamp(input.desiredU, input.u0, input.u1);
  const v = clamp(input.desiredV, input.v0, input.v1);
  const wanted = Math.hypot(input.desiredU - pu, input.desiredV - pv);
  const actual = Math.hypot(u - pu, v - pv);
  const slope = wanted > 0.001 ? (input.desiredY - input.targetY) / wanted : 0;
  const rise = Math.max(
    slope * actual,
    Math.sqrt(Math.max(0, 0.45 * 0.45 - actual * actual)),
  );
  return { u, v, y: clamp(input.targetY + rise, input.y0, input.y1) };
}

// --- player-chosen zoom ---------------------------------------------------
// Desktop scroll always zoomed; the phone had no zoom at all (2026-12-17).
// One distance, chosen by scroll, pinch or the +/- controls, persisted by
// the caller. Rooms, trains and climbs still frame themselves: the chosen
// distance scales their framing within safe bounds instead of overriding
// it, so zooming out indoors never puts the camera through a wall and
// zooming in on a fire escape never loses the iron.

export const CAMERA_MIN_DISTANCE = 4.5;
export const CAMERA_MAX_DISTANCE = 24;
export const CAMERA_DEFAULT_DISTANCE = 9.5;

export function clampCameraDistance(distance: number): number {
  if (!Number.isFinite(distance)) return CAMERA_DEFAULT_DISTANCE;
  return clamp(distance, CAMERA_MIN_DISTANCE, CAMERA_MAX_DISTANCE);
}

// --- pitch: street to rooftop ---------------------------------------------
// Pitch is the orbit's elevation: positive raises the camera above the
// target and looks down at the street, the shipped framing. The old
// floor was +0.04 rad — near level — so dragging up stopped dead and a
// player standing at a tower's door could never look up at it
// (2026-12-23, the old-office addresses: "with dragging around you get
// locked and cant look up"). Pitch now runs negative to a worm's-eye
// -1.08 rad. The orbit below is what makes that honest geometry instead
// of a camera buried under the sidewalk: as pitch goes negative the
// camera sinks toward the ground and stops at a knee-high floor, and
// the gaze point keeps rising past the player, so the last of the drag
// is pure head-tilt — facade, setbacks and rooftop filling the frame
// the way they do from the pavement. In the air the floor never binds
// (the target is far above it), so free-fly keeps the plain orbit it
// shipped with, below the board looking up at it included.

export const CAMERA_PITCH_MIN = -1.08;
export const CAMERA_PITCH_MAX = 1.15;
/** How low the look-up camera sits over the ground it is over. Matches
 * the under-surface clamp in the game, so the solved position is the
 * drawn position, never a second correction. */
export const CAMERA_GROUND_CLEARANCE = 0.7;

export function clampCameraPitch(pitch: number): number {
  if (!Number.isFinite(pitch)) return 0.21;
  return clamp(pitch, CAMERA_PITCH_MIN, CAMERA_PITCH_MAX);
}

export interface CameraOrbit {
  /** Horizontal distance from the target's column to the camera. */
  horizontal: number;
  /** Camera height (world y). */
  y: number;
  /** Height of the point the camera looks at (world y). The target's
   * own height except when the ground floor has lifted the camera off
   * its orbit, where it rises so the gaze tilts up instead of the
   * camera tunnelling down. */
  lookY: number;
  /** How far the ground floor lifted the camera off the raw orbit. */
  lift: number;
}

export function cameraOrbit(
  pitch: number, distance: number, targetY: number, groundY: number,
): CameraOrbit {
  const p = clampCameraPitch(pitch);
  const d = Math.max(0.4, Number.isFinite(distance) ? distance : CAMERA_DEFAULT_DISTANCE);
  const horizontal = Math.cos(p) * d;
  const rawY = targetY + Math.sin(p) * d;
  const floorY = groundY + CAMERA_GROUND_CLEARANCE;
  const y = Math.max(floorY, rawY);
  const lift = y - rawY;
  // Unfloored, the gaze point is the target exactly (the identity
  // camY + tan(-p)·horizontal = targetY). Floored, the gaze elevation
  // eases from the full -p toward 0.82·-p as the lift grows: at the
  // deepest look-up that is ~51 degrees of tilt, rooftop in frame
  // with the player still at its foot, and the blend keeps the first
  // touch of floor from jumping the view.
  const tilt = -p;
  const gaze = tilt > 0 ? tilt * (1 - 0.18 * clamp(lift / 3, 0, 1)) : tilt;
  const lookY = tilt > 0 ? y + Math.tan(gaze) * horizontal : targetY;
  return { horizontal, y, lookY, lift };
}

/** Pinch: fingers twice as far apart, camera half as far away. Measured
 * from the gesture's start, never accumulated per move, so jitter in one
 * touch report cannot walk the distance away. */
export function pinchCameraDistance(
  startDistance: number, startSpread: number, spread: number,
): number {
  if (!(startSpread > 8) || !(spread > 8)) return clampCameraDistance(startDistance);
  return clampCameraDistance(startDistance * (startSpread / spread));
}

/** One +/- tap: a ratio step, so a tap feels the same close in and far out. */
export function stepCameraDistance(distance: number, direction: 1 | -1): number {
  return clampCameraDistance(clampCameraDistance(distance) * (direction > 0 ? 1.28 : 1 / 1.28));
}

/** Climb framing that respects the player's zoom: the verified framing at
 * the default distance, closer or wider as chosen, bounded so the player,
 * balconies and landing always stay in frame. */
export function climbFramingDistance(framing: number, chosen: number): number {
  return clamp(framing * (clampCameraDistance(chosen) / CAMERA_DEFAULT_DISTANCE), 8.5, 21);
}

export type VehicleCameraKind =
  | "two-wheeler" | "car" | "bus" | "ferry"
  | "train" | "tram" | "transit-bus" | "cyclone" | "wheel" | "plane";

/** Verified framing at the default zoom, and the closest/widest honest
 * camera for that vehicle. Cabins stay cabins; a bus still fits. */
export const VEHICLE_CAMERA: Record<VehicleCameraKind, { min: number; framing: number; max: number }> = {
  "two-wheeler": { min: 4.2, framing: 7.5, max: 19 },
  car: { min: 6.8, framing: 13, max: 27 },
  bus: { min: 10, framing: 18, max: 31 },
  ferry: { min: 8, framing: 13, max: 28 },
  train: { min: 2.2, framing: 3.6, max: 5.4 },
  tram: { min: 3, framing: 5.2, max: 7.6 },
  "transit-bus": { min: 2.2, framing: 3.6, max: 5.4 },
  cyclone: { min: 4.5, framing: 7.5, max: 15 },
  wheel: { min: 7, framing: 13, max: 24 },
  plane: { min: 10, framing: 21, max: 40 },
};

/** Vehicle zoom parity (2026-12-17): two-wheelers were pinned at 7.5 m
 * and cars/buses only ever zoomed out past a floor, so pinch and +/-
 * did nothing riding. The player's one chosen distance maps piecewise
 * onto each vehicle's range — closest chosen is that vehicle's closest,
 * default is its verified framing, widest is its widest — so every
 * pinch and every tap moves the camera in every vehicle, with no dead
 * zone where a clamp silently eats the input. */
export function vehicleCameraDistance(kind: VehicleCameraKind, chosen: number): number {
  const range = VEHICLE_CAMERA[kind];
  const distance = clampCameraDistance(chosen);
  if (distance <= CAMERA_DEFAULT_DISTANCE) {
    const t = (distance - CAMERA_MIN_DISTANCE) / (CAMERA_DEFAULT_DISTANCE - CAMERA_MIN_DISTANCE);
    return range.min + (range.framing - range.min) * t;
  }
  const t = (distance - CAMERA_DEFAULT_DISTANCE) / (CAMERA_MAX_DISTANCE - CAMERA_DEFAULT_DISTANCE);
  return range.framing + (range.max - range.framing) * t;
}

/** Free-fly zoom: the same one chosen distance, mapped piecewise
 * like a vehicle's so wheel, pinch and +/- all travel the whole
 * range with no dead zone. Closest chosen is a close third-person
 * over the prone body — nearer than the street's closest, because
 * the camera target sits on the body, not above a standing head —
 * the default chosen keeps the pull-back framing free-fly shipped
 * with, and widest chosen keeps the old far caps, which are priced
 * against tile streaming: phones pull back less far than desktop.
 * The old mapping multiplied the chosen distance and floored it at
 * 12-14 m, so zooming all the way in still left the flyer tiny in
 * the middle of Broadway (2026-12-23). Because the mapping reads
 * the one persisted distance, zoom chosen in the air is still the
 * zoom on landing, and the caller's pose blend eases between the
 * street distance and this one so takeoff never snaps. */
export const FREE_FLY_CAMERA = {
  compact: { min: 3.4, framing: 13.8, max: 30 },
  desktop: { min: 3.2, framing: 15.2, max: 42 },
} as const;

export function freeFlyCameraDistance(chosen: number, compact: boolean): number {
  const range = compact ? FREE_FLY_CAMERA.compact : FREE_FLY_CAMERA.desktop;
  const distance = clampCameraDistance(chosen);
  if (distance <= CAMERA_DEFAULT_DISTANCE) {
    const t = (distance - CAMERA_MIN_DISTANCE) / (CAMERA_DEFAULT_DISTANCE - CAMERA_MIN_DISTANCE);
    return range.min + (range.framing - range.min) * t;
  }
  const t = (distance - CAMERA_DEFAULT_DISTANCE) / (CAMERA_MAX_DISTANCE - CAMERA_DEFAULT_DISTANCE);
  return range.framing + (range.max - range.framing) * t;
}

/** Smooth the player's chosen zoom itself, in log space so a ratio
 * step feels the same close in and far out. Buttons, pinch and wheel
 * all set the same target; this is the one animation they share, so
 * plus can no longer jump while minus eases (2026-12-17). Fast enough
 * that a pinch still tracks the fingers and a released trackpad stops
 * promptly, slow enough to read as a move: about 95% of a tap lands
 * in a third of a second, with no long tail after it. */
export function advanceZoomDistance(current: number, target: number, dt: number): number {
  const from = clampCameraDistance(current);
  const to = clampCameraDistance(target);
  if (Math.abs(to - from) < 0.01) return to;
  const step = clamp(dt, 0, 0.1);
  const t = 1 - Math.exp(-step * 9);
  return clampCameraDistance(Math.exp(Math.log(from) + (Math.log(to) - Math.log(from)) * t));
}

// --- desktop wheel and trackpad -------------------------------------------
// Three generations of the same bug. First `camDist + Math.sign(deltaY)
// * 1.6`: every macOS momentum event after the fingers lift was a full
// mouse notch, however small. Then proportional deltas with the
// decaying tail damped to a quarter and dropped below a third of the
// peak — better, and the player called it good, but a momentum tail is
// a page-scroll distance: hundreds of pixels arriving smoothly over a
// second or two, so even a quarter of the middle of it, plus the full
// first stretch above three quarters of the peak, is most of the zoom
// range. Sometimes, depending on how hard the flick was and how slowly
// its tail decayed, the camera kept creeping after release all the way
// to the endpoint (2026-12-17, reported twice).
//
// The tell is shape, not size. Operating-system momentum never ticks
// up: event after event the delta holds or shrinks, smoothly, with no
// cliff and no jitter. Fingers on glass jitter, surge and ease
// irregularly. So a sustained monotonic decline is latched as momentum
// and ignored outright — not damped, ignored — until something fingers
// do happens: a real uptick, a direction change, a pause, or a speed
// that stops falling and holds. The few declining events before the
// latch proves itself count for a fraction, so the total a released
// flick can still add is a little, never the endpoint. Discrete input
// is never second-guessed: a mouse notch (pixel or line mode), a page
// key's worth, and a ctrl+wheel trackpad pinch — pinch has no operating
// system momentum — all pass through at full size.

export interface WheelZoomState {
  lastAt: number;
  direction: number;
  lastMagnitude: number;
  /** Largest delta of the current non-increasing run, when it began,
   * and how many events have held or shrunk since. */
  runPeak: number;
  runStartAt: number;
  runEvents: number;
  /** Latched: the stream proved itself momentum and is being ignored. */
  momentum: boolean;
  /** Magnitude and time of the last "is it still falling?" check. */
  latchRef: number;
  latchAt: number;
  /** Consecutive upticks seen while latched: one can be a coalesced
   * event, two in a row are fingers. */
  upticks: number;
}

export function newWheelZoomState(): WheelZoomState {
  return {
    lastAt: -Infinity, direction: 0, lastMagnitude: 0,
    runPeak: 0, runStartAt: 0, runEvents: 0,
    momentum: false, latchRef: 0, latchAt: 0, upticks: 0,
  };
}

export interface WheelZoomEvent {
  deltaY: number;
  /** WheelEvent.deltaMode: 0 pixels, 1 lines, 2 pages. */
  deltaMode?: number;
  /** A trackpad pinch arrives as ctrl+wheel with small deltas. */
  ctrlKey?: boolean;
}

/** The pixels of one wheel event the player actually meant: the full
 * delta for a notch, a pinch or fingers on glass, a fraction for the
 * first declining events, and zero once the stream is latched momentum.
 * `now` is a millisecond clock (performance.now in the game, a plain
 * number in tests). Shared by the game camera and the city map, whose
 * sign-only handler flew to its own endpoint on the same tail. */
export function wheelZoomPixels(
  state: WheelZoomState,
  event: WheelZoomEvent,
  now: number,
): number {
  if (!Number.isFinite(event.deltaY) || event.deltaY === 0 || !Number.isFinite(now)) return 0;
  const pixels = clamp(event.deltaY *
    (event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? 800 : 1) *
    (event.ctrlKey ? 8 : 1), -240, 240);
  const magnitude = Math.abs(pixels);
  const direction = Math.sign(pixels);
  const gap = now - state.lastAt;
  state.lastAt = now;
  const fresh = () => {
    state.direction = direction;
    state.lastMagnitude = magnitude;
    state.runPeak = magnitude;
    state.runStartAt = now;
    state.runEvents = 0;
    state.momentum = false;
    state.latchRef = magnitude;
    state.latchAt = now;
    state.upticks = 0;
  };
  // A pinch and line/page notches carry no momentum; a direction
  // change is a new intention. A pause is too — unless a latched tail
  // resumes at or below where it left off, which is a janked main
  // thread delivering queued momentum late, not fingers (a real new
  // swipe after a pause starts small, then ticks up and unlatches).
  if (event.ctrlKey || event.deltaMode || direction !== state.direction ||
      (gap > 240 && !(state.momentum && gap <= 1000 &&
        magnitude <= state.lastMagnitude * 1.05 + 1))) {
    fresh();
    return magnitude < 2 ? 0 : pixels;
  }
  if (state.momentum) {
    // Momentum never ticks up, and never holds its speed. Either one
    // is fingers again; anything else stays ignored, however long the
    // tail runs. The hold check asks for a real speed: a tail rounded
    // to a few pixels can sit on one integer for a while.
    state.upticks = magnitude > state.lastMagnitude * 1.03 + 0.4 ? state.upticks + 1 : 0;
    // Two upticks in a row, or a cliff no tail makes. One lone uptick
    // is not enough: a heavy frame coalesces two tail events into one bigger delta, and
    // unlatching on it let the rest of the tail back in.
    if (state.upticks >= 2 || magnitude > state.lastMagnitude * 2.2 + 8 ||
        (state.runPeak <= 14 &&
          magnitude > state.lastMagnitude + Math.max(0.9, state.lastMagnitude * 0.14))) {
      fresh();
      return magnitude < 2 ? 0 : pixels;
    }
    if (gap > 70) {
      // A late queued tail is not a speed that held: the hold check
      // only means anything over a continuous stream.
      state.latchRef = magnitude;
      state.latchAt = now;
    } else if (now - state.latchAt >= 160) {
      if (magnitude >= 9 && magnitude >= state.latchRef * 0.92 && magnitude <= state.latchRef * 1.15) {
        fresh();
        return pixels;
      }
      state.latchRef = magnitude;
      state.latchAt = now;
    }
    state.lastMagnitude = magnitude;
    return 0;
  }
  const last = state.lastMagnitude;
  if (magnitude > last * 1.02 + 0.5 || magnitude < last * 0.6 || magnitude > state.runPeak) {
    // An uptick, a cliff (a fresh notch after an accelerated one), or a
    // new peak: fingers or a wheel, not a smooth tail. Start over.
    state.runPeak = magnitude;
    state.runStartAt = now;
    state.runEvents = 0;
  } else if (magnitude <= last) {
    state.runEvents++;
  }
  state.lastMagnitude = magnitude;
  if (magnitude < 2) return 0;
  const declineMs = now - state.runStartAt;
  const ratio = state.runPeak > 0 ? magnitude / state.runPeak : 1;
  if (state.runPeak >= 5 &&
      ((state.runEvents >= 3 && ((declineMs >= 40 && ratio <= 0.945) ||
        (declineMs >= 110 && ratio <= 0.975))) ||
       (state.runEvents >= 2 && declineMs >= 55 && ratio <= 0.94))) {
    state.momentum = true;
    state.latchRef = magnitude;
    state.latchAt = now;
    return 0;
  }
  // Declining but not yet proved: count it for a fraction, so even a
  // slow-decaying tail adds a little after release, never a journey.
  if (state.runPeak >= 5 && state.runEvents >= 2 && ratio <= 0.985) return pixels * 0.22;
  if (state.runPeak >= 5 && state.runEvents >= 1 && ratio <= 0.99) return pixels * 0.5;
  return pixels;
}

/** One wheel event applied to the chosen camera distance, in log space
 * like every other zoom: a mouse notch still feels like the old notch,
 * a trackpad gesture moves by the distance the fingers travelled and
 * stops when they do. */
export function wheelCameraDistance(
  state: WheelZoomState,
  current: number,
  event: WheelZoomEvent,
  now: number,
): number {
  const distance = clampCameraDistance(current);
  const pixels = wheelZoomPixels(state, event, now);
  if (!pixels) return distance;
  return clampCameraDistance(distance * Math.exp(pixels * 0.0016));
}
