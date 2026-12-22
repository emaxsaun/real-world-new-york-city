// Dirty shoes sign their work wherever the shoes actually go.
//
// The prints used to be a street-only effect: the whole dog-poop
// update slept indoors, so a player who stepped in it on Broadway
// and walked into the Marriott lobby left a clean floor behind them
// (2026-12-21: "if i have poop on my shoes the tracks only go
// outside, it should track anywhere and everywhere"). Anywhere a
// shoe touches a floor counts — a hotel rug, a shop runner, a home,
// a station platform, a roof, a bridge deck, and the floor of the
// train, bus, tram or ferry carrying the player (2026-12-21, from
// the train itself: "poo shoes do not track subway floors fix all
// floor surfaces"). What does not count is no floor at all: a car
// being driven, the air, and the water. A moving deck's prints are
// anchored to the vehicle's frame (below) so they ride its floor
// instead of shedding onto the street and the river behind it.

export interface ShoeTrackState {
  /** Shoes are dirty enough to sign (cleanliness under the line). */
  dirty: boolean;
  driving: boolean;
  swimming: boolean;
  flying: boolean;
  parachuting: boolean;
  /** On a ride — Cyclone, Wonder Wheel — carried, not walking. */
  riding?: boolean;
  /** Inside a room: hotel, shop, home, office, theatre… */
  interior: boolean;
  /** Transit state kind, or null on the street. Every kind is a
   * floor the player walks — platform, train, bus, tram, ferry. */
  transitKind: string | null;
  /** Height of the jump arc over the floor, metres. */
  airY: number;
  speed: number;
}

export function shoeTrackAllowed(state: ShoeTrackState): boolean {
  if (!state.dirty || state.driving || state.swimming ||
      state.flying || state.parachuting || state.riding) return false;
  if (state.airY > 0.05 || state.speed <= 0.6) return false;
  return true;
}

/** Transit kinds whose floor moves under the shoe. Prints left
 * there are stored in the vehicle's own coordinates and re-placed
 * from its frame every frame, the way a thrown item rides the
 * vehicle — a world-space print would be left on the tracks. */
export function isDeckKind(kind: string | null): boolean {
  return kind === "train" || kind === "bus" ||
    kind === "ferry" || kind === "tram";
}

/** A moving floor's frame: origin and yaw, the same convention as
 * a group at (x, y, z) with rotation.y = yaw — local +z is the
 * vehicle's forward (sin yaw, cos yaw), local +x its right. */
export interface DeckFrame { x: number; z: number; y: number; yaw: number }

export function deckLocal(frame: DeckFrame, wx: number, wz: number):
    { lx: number; lz: number } {
  const dx = wx - frame.x, dz = wz - frame.z;
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw);
  return { lx: dx * c - dz * s, lz: dx * s + dz * c };
}

export function deckWorld(frame: DeckFrame, lx: number, lz: number):
    { x: number; z: number } {
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw);
  return { x: frame.x + lx * c + lz * s, z: frame.z - lx * s + lz * c };
}

/** Where a print sits. Outdoors it rests a breath over the drawn
 * ground, as it always has. Indoors the floor is a ladder of layers
 * (groundPaint.ts) whose top rung a shoe meets is the entry mat;
 * groundY there is the feet line, one mat-thickness over that rung,
 * so the print centres on the mat top and presses into carpet pile
 * the way the shoe does — over marble, rug and runner alike, never
 * buried under the layer it was left on. */
export function shoePrintY(groundY: number, interior: boolean): number {
  return interior ? groundY - 0.005 : groundY + 0.02;
}
