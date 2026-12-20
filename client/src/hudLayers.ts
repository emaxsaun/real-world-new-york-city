// Pure HUD layering and vehicle-reach decisions, kept out of the
// createGame closure and the React shell so the offline suite runs the
// exact rules the game ships.
//
// The 2026-12-19 Hyatt playtest screenshot had three of these wrong at
// once: the guest-corridor card ("Elevator to the ground floor") and a
// "Ride the motorcycle" pill occupied the same bottom slot, the
// motorcycle was outside the hotel entrance while the player was
// indoors (nearest-vehicle was a flat ground-distance check that knew
// nothing about walls or floors), and on a keyboard the building
// action outranked the vehicle beside the player in the picker menu.
// The radio pill in a car had the same habit of landing on whatever
// else was at the bottom of the screen. One owner per slot, outdoor
// vehicles only outdoors, and F means the vehicle at hand.

/** Where the player is, for the one question "can an outdoor vehicle
 * be offered or taken from here?" A vehicle prompt is a street verb:
 * indoors, in transit, in the water, on a climb, in the air, on a
 * ride, seated, on a roof, or down, the answer is no — however close
 * the motorcycle outside the entrance is in plan view. */
export interface VehicleReachState {
  interior: boolean;
  transit: boolean;
  swimming: boolean;
  climbing: boolean;
  flying: boolean;
  parachuting: boolean;
  cyclone: boolean;
  wheel: boolean;
  down: boolean;
  seated: boolean;
  roof: boolean;
}

export function outdoorVehicleAllowed(state: VehicleReachState): boolean {
  return !state.interior && !state.transit && !state.swimming &&
    !state.climbing && !state.flying && !state.parachuting &&
    !state.cyclone && !state.wheel && !state.down &&
    !state.seated && !state.roof;
}

/** The center-bottom slot has exactly one owner. The interaction card
 * (elevator, station, GPS, body shop) outranks everything; a dead
 * wedged-car reset and a dead engine outrank the radio; the near-vehicle pill only shows when no
 * card is up, so the two can never paint over each other; the radio
 * station name is the lowest thing on the screen and yields to all of
 * them. Panels, the city map and a setback own the screen outright. */
export type BottomHudSlot = "transit" | "stuck" | "engine" | "vehicle" | "radio" | "none";

export function bottomHudSlot(input: {
  started: boolean;
  panelOpen: boolean;
  mapOpen: boolean;
  setback: boolean;
  transitCard: boolean;
  nearVehicle: boolean;
  driving: boolean;
  engineDead: boolean;
  stuck: boolean;
  radio: boolean;
}): BottomHudSlot {
  if (!input.started || input.panelOpen || input.mapOpen || input.setback) return "none";
  if (input.transitCard) return "transit";
  if (input.driving && input.stuck) return "stuck";
  if (input.driving && input.engineDead) return "engine";
  if (!input.driving && input.nearVehicle) return "vehicle";
  if (input.driving && input.radio) return "radio";
  return "none";
}

/** The top-center notice slot likewise has one owner, instead of
 * stacking pills at guessed pixel offsets that wrapped text then
 * overran. Actionable cards first (a failed re-pull can be dismissed,
 * then the save card shows), transient messages next, and the fare —
 * which is still there when the message fades — last. A game-start
 * error outranks even a panel: nothing behind it works anyway. */
export type TopHudSlot =
  | "gameError" | "traveling" | "refreshError" | "progressError"
  | "longNotice" | "toast" | "notice" | "fare" | "none";

export function topHudSlot(input: {
  gameError: boolean;
  panelOpen: boolean;
  mapOpen: boolean;
  setback: boolean;
  traveling: boolean;
  refreshError: boolean;
  progressError: boolean;
  longNotice: boolean;
  toast: boolean;
  notice: boolean;
  fare: boolean;
}): TopHudSlot {
  if (input.gameError) return "gameError";
  if (input.panelOpen || input.mapOpen || input.setback) return "none";
  if (input.traveling) return "traveling";
  if (input.refreshError) return "refreshError";
  if (input.progressError) return "progressError";
  if (input.longNotice) return "longNotice";
  if (input.toast) return "toast";
  if (input.notice) return "notice";
  if (input.fare) return "fare";
  return "none";
}

/** F is the vehicle key and Enter is the menu key. Beside a vehicle
 * outdoors, F takes that vehicle even when a building door, station
 * stairs or shop shares the picker — the building is still one Tab
 * (or one Enter on the highlighted row) away. Indoors, where no
 * outdoor vehicle is at hand, F confirms the card like Enter, so an
 * elevator answers to both. While driving, F gets out; Enter confirms
 * the driving card (GPS, body shop). */
export function interactKeyDecision(input: {
  key: "F" | "Enter";
  driving: boolean;
  vehicleAtHand: boolean;
  hasCardAction: boolean;
}): "toggle-car" | "card" {
  if (input.key === "Enter") return input.hasCardAction ? "card" : "toggle-car";
  if (input.driving || input.vehicleAtHand) return "toggle-car";
  return input.hasCardAction ? "card" : "toggle-car";
}

/** Picker menu order: the kitchen door the player is standing at
 * indoors first (walking up to it means going in, not sitting down),
 * then outdoors a Citi Bike dock the player is standing at (F at a
 * dock means the dock), then the vehicle beside the player, then
 * everything else in the order it was gathered — doors, stairs,
 * shops. The highlighted row starts at the top, so the thing at hand,
 * not the building behind it, is what Enter confirms first. */
export function orderPickerActions<T extends { id: string }>(actions: T[]): T[] {
  const rank = (id: string) =>
    id === "interior:kitchen" ? 0 : id === "citibike" ? 1 : id === "vehicle" ? 2 : 3;
  return actions
    .map((action, index) => ({ action, index }))
    .sort((a, b) => rank(a.action.id) - rank(b.action.id) || a.index - b.index)
    .map(({ action }) => action);
}

/** A taxi fare's destination must be somewhere a cab can actually
 * stop. Landmark points inside parks, on beaches, mid-bridge or on
 * islands with no through street (Bethesda Terrace, Roosevelt
 * Island) made fares impossible: the beacon sat where no car can
 * go. Those places stay landmarks and delivery dashes — on foot they
 * are reachable — but no passenger asks a cab for them. The dropoff
 * point itself also settles to the nearest drivable curb on
 * approach, so a stadium or terminal fare ends at its curb, not its
 * centroid. */
export function taxiDestinationDrivable(name: string): boolean {
  return !/liberty|ellis|roosevelt island|bethesda|prospect park|battery park|van cortlandt|inwood hill|unisphere|rockaway beach|cyclone|bridge$/i
    .test(name);
}

/** The mission banner's direction arrow, in CSS degrees clockwise
 * from straight ahead (0 = target dead ahead, 90 = off the right
 * shoulder, 180 = behind). `heading` is the camera yaw: the camera
 * sits at player + (sin, cos) * distance, so the view forward is
 * -(sin, cos) and screen-right is (cos, -sin). The beacon can hide
 * behind a tower; the arrow never does. */
export function missionArrowDeg(heading: number, dx: number, dz: number): number {
  const forwardX = -Math.sin(heading), forwardZ = -Math.cos(heading);
  const rightX = Math.cos(heading), rightZ = -Math.sin(heading);
  return Math.atan2(dx * rightX + dz * rightZ, dx * forwardX + dz * forwardZ) * 180 / Math.PI;
}

/** Where a scrolling panel must stop for a section heading to sit just
 * below its pinned header, never underneath it. The header's real
 * height is measured at tap time rather than guessed in CSS, because
 * the section pills wrap to more rows on a narrow phone than on a
 * desktop — a fixed scroll margin that clears one hides the heading
 * under the other. The result never asks the panel to scroll above
 * its own top; the browser clamps the far end itself. */
export function stickySectionScrollTop(input: {
  scrollTop: number;
  targetTop: number;
  scrollerTop: number;
  headerHeight: number;
  gap?: number;
}): number {
  const gap = input.gap ?? 8;
  return Math.max(0,
    input.scrollTop + (input.targetTop - input.scrollerTop) - input.headerHeight - gap);
}
