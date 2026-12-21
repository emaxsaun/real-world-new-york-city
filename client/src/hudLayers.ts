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

/** Which section a scrolling panel is actually showing, for the
 * highlight on its pinned pills (2026-12-21: "the pills / sections
 * you scroll to should be highlighted"). The reading line sits just
 * below the pinned header, a little past where a pill jump lands its
 * heading (stickySectionScrollTop's gap), so the section a jump just
 * delivered is the section that lights up, and scrolling on hands
 * the highlight over exactly when the next heading reaches that
 * line. Sections are read in document order and missing ones are
 * simply absent from the list. The last section can be too short to
 * ever reach the line — the panel runs out of scroll first — so a
 * panel scrolled to its end shows its last section, which is also
 * where a jump to that section lands. Before anything has crossed
 * the line, the first section is the one on screen. */
export function activeStickySection(input: {
  /** Present sections in document order, heading tops in scroll
   * coordinates (distance from the top of the scroll content). */
  sections: { id: string; top: number }[];
  scrollTop: number;
  headerHeight: number;
  clientHeight: number;
  scrollHeight: number;
}): string | null {
  const [first] = input.sections;
  if (!first) return null;
  if (input.scrollTop + input.clientHeight >= input.scrollHeight - 2) {
    return input.sections[input.sections.length - 1]?.id ?? first.id;
  }
  const line = input.scrollTop + input.headerHeight + 24;
  let active = first.id;
  for (const section of input.sections) {
    if (section.top <= line) active = section.id;
  }
  return active;
}

/** How much of the bottom of the screen a side panel must leave alone.
 * The info and Go panels are not modals — the thumbs and the slim
 * action bar stay up under them on purpose — but the reserve was a
 * fixed 178px while the bar it had to clear sits on top of the touch
 * controls: with PUNCH/KICK up the bar's top is 200px from the bottom,
 * with a held item's USE/THROW row 252px, so the "This city is the
 * real one" panel painted straight over the Bench bar in the phone
 * screenshot. The reserve is now measured from what is actually down
 * there: the control stack (cardBottom already clears it by 8px),
 * plus the bottom slot's own surface and a gap. A wide desktop keeps
 * its old 178px exactly — its bar sits at the bottom edge, clear of a
 * right-hand panel. The expanded menu is not measured here because on
 * a compact screen opening it closes the panel instead: one tall
 * surface at a time, the same rule opening a panel already followed
 * in the other direction. */
export const PANEL_BOTTOM_FLOOR = 178;
export function panelBottomReserve(input: {
  compact: boolean;
  driving: boolean;
  /** Where the bottom card sits: just clear of the touch controls. */
  cardBottom: number;
  slot: BottomHudSlot;
  cardMode: "chip" | "compact" | "open";
}): number {
  if (!input.compact) return PANEL_BOTTOM_FLOOR;
  const gap = 8;
  // Driving surfaces all sit at 168px, over the pedals; on foot the
  // card rides the control stack. Heights are the rendered plates:
  // chip 32, slim bar 48 (36px action + padding), vehicle/reset pill
  // 46, engine-dead card about 78, radio name 24.
  const base = input.driving ? 168 : input.cardBottom;
  const surface =
    input.slot === "transit" ? base + (input.cardMode === "chip" ? 32 : 48)
    : input.slot === "vehicle" ? input.cardBottom + 46
    : input.slot === "stuck" ? 168 + 46
    : input.slot === "engine" ? 168 + 78
    : input.slot === "radio" ? 168 + 24
    : 0;
  return Math.max(PANEL_BOTTOM_FLOOR, input.cardBottom,
    surface ? surface + gap : 0);
}

/** A reading card belongs to the spot it was read at. A long notice
 * (a closed restaurant's hours, a building record, a Walk NYC
 * board) used to have no lifetime at all once promoted to a card:
 * the player read French Roast's hours, walked around the corner,
 * and the card was still there asking to be X'd out (2026-12-21).
 * The card now anchors where it opened and puts itself away when
 * the player has plainly left: more than 20 m off, or more than
 * 8 m off with a building standing between here and there — the
 * corner case, where the place is close but no longer in sight.
 * Stepping back across the street to look up at the building you
 * are reading about keeps the card; so does standing still for as
 * long as reading takes. Going indoors or coming back out ends it
 * either way: the street's card does not follow you into the room,
 * and the room's does not wait on the sidewalk. */
export interface NoticeAnchor {
  x: number;
  z: number;
  enclosed: boolean;
}

export const NOTICE_KEEP_M = 8;
export const NOTICE_LEAVE_M = 20;

/** Does the straight line from a to b pass through a building
 * footprint? Sampled, not exact segment clipping: the question is
 * "is a building between us", and a line that grazes a corner for
 * a hand-span is not a wall. Endpoints are trimmed so standing
 * against the facade you just read never counts as being behind
 * it. Footprints are flat [x, z, x, z, ...] rings, as tiles carry
 * them. */
export function lineBlockedByBuilding(
  ax: number, az: number, bx: number, bz: number,
  footprints: number[][],
): boolean {
  const dist = Math.hypot(bx - ax, bz - az);
  if (dist < 3) return false;
  const trim = Math.min(2.2 / dist, 0.3);
  const steps = Math.max(4, Math.ceil(dist / 1.6));
  for (const pts of footprints) {
    if (pts.length < 6) continue;
    // A building the line's bounding box never reaches cannot block it.
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i + 1 < pts.length; i += 2) {
      minX = Math.min(minX, pts[i] ?? 0); maxX = Math.max(maxX, pts[i] ?? 0);
      minZ = Math.min(minZ, pts[i + 1] ?? 0); maxZ = Math.max(maxZ, pts[i + 1] ?? 0);
    }
    if (maxX < Math.min(ax, bx) || minX > Math.max(ax, bx) ||
        maxZ < Math.min(az, bz) || minZ > Math.max(az, bz)) continue;
    let inside = 0;
    for (let i = 0; i <= steps; i++) {
      const t = trim + (1 - trim * 2) * (i / steps);
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
      // Even-odd, on the flat ring.
      let hit = false;
      for (let a = 0, b = pts.length - 2; a + 1 < pts.length; b = a, a += 2) {
        const xi = pts[a] ?? 0, zi = pts[a + 1] ?? 0;
        const xj = pts[b] ?? 0, zj = pts[b + 1] ?? 0;
        if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
      }
      // Two samples in a row inside is a building; one is a corner.
      if (hit && ++inside >= 2) return true;
      if (!hit) inside = 0;
    }
  }
  return false;
}

export function noticeLeftBehind(
  anchor: NoticeAnchor,
  here: { x: number; z: number; enclosed: boolean },
  footprints: number[][],
): boolean {
  if (here.enclosed !== anchor.enclosed) return true;
  // Indoors the world position is the door, and on a train it is
  // the train: distance says nothing about leaving, so only coming
  // back out ends an enclosed card.
  if (anchor.enclosed) return false;
  const dist = Math.hypot(here.x - anchor.x, here.z - anchor.z);
  if (dist > NOTICE_LEAVE_M) return true;
  if (dist <= NOTICE_KEEP_M) return false;
  return lineBlockedByBuilding(anchor.x, anchor.z, here.x, here.z, footprints);
}

/** Every door to a panel is also its exit. Landmarks, Go, the clock
 * and the i all toggled; the health/energy/score bar only ever
 * opened "This city is the real one", so the bar that brought the
 * panel up could not put it away (2026-12-21). One rule for every
 * toggle, so no future door can be one-way by accident. */
export function toggledPanel<T extends string>(current: T, wanted: T): T | "none" {
  return current === wanted ? "none" : wanted;
}

/** A door named for one section of a shared panel goes to that
 * section, not just to the panel. The title screen's City Guide and
 * Controls both only opened "info" (2026-12-21), so with Controls
 * already up, City Guide did nothing at all — the panel it was asked
 * for was the panel on screen — and the player had to close the
 * guide before the other door worked. The rule now reads where the
 * player actually is: guide closed (or another panel up) opens it at
 * the wanted section, guide open somewhere else switches straight
 * there, and guide open at that very section closes, the way every
 * other toggle already behaved. Scrolling away by hand makes the
 * door a way back rather than a close, because the section on
 * screen is what counts, not the door last used. A menu that is
 * itself closing as it hands over (the pause sheet) passes
 * toggle: false — picking Controls there always lands on Controls,
 * never toggles the guide away underneath. */
export type GuideDoorDecision = "open" | "jump" | "close";

export function guideSectionDoor(input: {
  /** The panel on screen now ("none", "info", "go", ...). */
  panel: string;
  /** The guide section actually on screen, when the guide is up. */
  activeSection: string | null;
  wanted: string;
  toggle?: boolean;
}): GuideDoorDecision {
  if (input.panel !== "info") return "open";
  if (input.toggle !== false && input.activeSection === input.wanted) return "close";
  return "jump";
}

/** On a phone a reading panel wins the bottom of the screen for as
 * long as it is open. The panels stop at three quarters of the room
 * under the HUD, but the action bar rides on top of the touch
 * controls, so the two still met in the middle — the city panel
 * painting over "This building · Try the door" (2026-12-21). The
 * bottom menu collapses while any panel is up and comes back
 * exactly as it was, expanded list included, because collapsing is
 * only ever a rendering decision: the card's own state is never
 * touched. The stick and the buttons are not the menu and stay.
 * A desktop has room for both and keeps both. */
export function panelCollapsesBottomMenu(compact: boolean, panelOpen: boolean): boolean {
  return compact && panelOpen;
}

/** On mobile, a reading panel or the city map pauses the world (2026-12-21).
 * Before this, a phone panel only throttled the city to slow motion
 * under the sheet and a desktop panel let it run at full speed, so a
 * cab could collect you mid-paragraph and the stick still drove
 * behind the Guide. Now the simulation, the game clock and the
 * controls all hold still while the panel is up — the panel itself
 * stays live (feeds, search, the time slider's preview), the city
 * stays visible behind a dim scrim, and closing resumes exactly
 * where you left it. Desktop pauses too: reading is reading, and one
 * rule everywhere beats a phone-only surprise. Before the game
 * starts there is nothing to pause, so the slow attract orbit keeps
 * turning behind the panel. Live time is the one honest exception on
 * resume: it is the real New York clock, so it catches up to now
 * instead of pretending the minutes you spent reading never passed;
 * Day, Dusk and Custom hold their chosen hour. */
export function worldPaused(
  started: boolean, uiHeld: boolean, mobile: boolean, explicit = false,
): boolean {
  // The PAUSE button and Esc are the player asking outright, so they
  // freeze every screen; a panel only ever auto-pauses mobile.
  return started && (explicit || (uiHeld && mobile));
}
