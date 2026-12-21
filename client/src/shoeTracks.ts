// Dirty shoes sign their work wherever the shoes actually go.
//
// The prints used to be a street-only effect: the whole dog-poop
// update slept indoors, so a player who stepped in it on Broadway
// and walked into the Marriott lobby left a clean floor behind them
// (2026-12-21: "if i have poop on my shoes the tracks only go
// outside, it should track anywhere and everywhere"). Anywhere a
// shoe touches a floor counts — a hotel rug, a shop runner, a home,
// a station platform, a roof, a bridge deck. What does not count is
// a floor that is moving under the shoe or no floor at all: a train,
// bus, tram or ferry carrying the player, a car being driven, the
// air, and the water. Prints are left in world space, so a moving
// deck would shed them onto the street and the river behind it.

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
  /** Transit state kind, or null on the street. A station platform
   * and a bus stop are floors the player walks; the vehicles are not. */
  transitKind: string | null;
  /** Height of the jump arc over the floor, metres. */
  airY: number;
  speed: number;
}

export function shoeTrackAllowed(state: ShoeTrackState): boolean {
  if (!state.dirty || state.driving || state.swimming ||
      state.flying || state.parachuting || state.riding) return false;
  if (state.airY > 0.05 || state.speed <= 0.6) return false;
  // Riding, not walking: the deck moves, the print would not.
  if (state.transitKind != null &&
      state.transitKind !== "station" &&
      state.transitKind !== "waitingBus" &&
      state.transitKind !== "waitingTram" &&
      state.transitKind !== "waitingFerry") return false;
  return true;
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
