// Fire-escape offers and climb paths, kept pure so the roof prompt,
// direction and safe cancel can be tested without a renderer.
//
// The 2026-12-17 roof bug was a state bug, not a missing button in the
// card code: the HUD returned null above 4 m before it ever asked about
// a fire escape, and falling off the roof reset groundY to the street
// while pos.y was still the whole drop — so the only offer the player
// ever saw was "pull the ladder", mid-fall, which climbed back up.
// Offers therefore refuse airborne players outright, carry their
// direction in the action id, and a host roof always outranks a
// neighbour's iron across the street.

export interface FireEscape {
  id: number; x: number; z: number; dx: number; dz: number;
  nx: number; nz: number; width: number; y0: number; levels: number;
  height: number; cx: number; cz: number; name: string | null;
}

export type ClimbKind = "walk" | "stair" | "ladder";

export interface FireEscapeOffer {
  esc: FireEscape;
  /** Metres from the player to the iron. */
  d: number;
  /** True only from the street; a roof offer is always down. */
  up: boolean;
  /** The player is standing on this escape's own building. */
  host: boolean;
}

/** One escape's offer to a player, or null. `airborne` is the height
 * above the current ground (pos.y): a falling player's ground is
 * already the street below, so without this the street offer re-arms
 * in mid-air and the climb restarts upward. */
export function fireEscapeOffer(
  esc: FireEscape, host: boolean,
  x: number, z: number, groundY: number, airborne: number,
): FireEscapeOffer | null {
  if (airborne > 0.3) return null;
  const up = groundY < 4;
  if (!up && Math.abs(esc.height - groundY) > 3.2) return null;
  const footAlong = (30 / 384 - 0.5) * esc.width;
  const footD = Math.hypot(
    esc.x + esc.dx * footAlong + esc.nx * 0.26 - x,
    esc.z + esc.dz * footAlong + esc.nz * 0.26 - z);
  const d = up
    ? Math.min(Math.hypot(esc.x - x, esc.z - z), footD)
    : Math.hypot(esc.x - x, esc.z - z);
  if (up) return d < 6.5 ? { esc, d, up, host: false } : null;
  // Anywhere on the host roof, however far the ladder is: the path
  // walks the player to it. Off the host, only genuinely at the top
  // of the iron — a 32 m radius offered a neighbour's escape across
  // the street and would have walked the player through the air.
  return host || d < 8 ? { esc, d, up, host } : null;
}

/** The offer that owns the card: the host roof first, then nearest. */
export function bestFireEscapeOffer(offers: FireEscapeOffer[]): FireEscapeOffer | null {
  let best: FireEscapeOffer | null = null;
  for (const offer of offers) {
    if (!best || (offer.host && !best.host) ||
        (offer.host === best.host && offer.d < best.d)) best = offer;
  }
  return best;
}

/** Direction rides in the id, so a stale card can never start the
 * opposite climb: the handler re-checks the offer it resolves. */
export const climbActionId = (offer: FireEscapeOffer) =>
  `climb-escape-${offer.up ? "up" : "down"}:${offer.esc.id}`;

export function parseClimbAction(id: string): { up: boolean; escId: string } | null {
  const m = /^climb-escape-(up|down):(.+)$/.exec(id);
  return m ? { up: m[1] === "up", escId: m[2] ?? "" } : null;
}

export interface ClimbPoint { x: number; z: number; y: number; kind: ClimbKind; at: number }

/** The climb as the iron is drawn. The canvas paints one stair per
 * level, treads from u 30/384 at the platform to 300/384 at the next,
 * alternate levels mirrored into a switchback; platforms sit at
 * y0 + level * 3.1 + 0.12, the trim quads themselves. The path walks
 * to the drop ladder, climbs it, takes every stair in its drawn
 * direction with the short landing turn between, climbs the roof
 * ladder at the last stair's head and steps over the parapet. Down is
 * the same path reversed, so the safe way down is the way up, and a
 * cancel is the same path walked back to where it started. */
export function buildClimbPath(
  esc: FireEscape, up: boolean, streetY: number,
  start: { x: number; z: number; y: number },
): { path: ClimbPoint[]; total: number; dropStart: number; dropEnd: number } {
  // esc.x/z is the iron plane, 0.98 m off the wall. The body stands
  // inside the railing on stairs and landings, outside a ladder.
  const at = (along: number, out: number, y: number) => ({
    x: esc.x + esc.dx * along + esc.nx * (out - 0.98),
    z: esc.z + esc.dz * along + esc.nz * (out - 0.98), y,
  });
  const plat = (l: number) => esc.y0 + l * 3.1 + 0.12;
  const footU = (l: number) => (l % 2 === 1 ? 1 - 30 / 384 : 30 / 384);
  const headU = (l: number) => (l % 2 === 1 ? 1 - 300 / 384 : 300 / 384);
  const along = (u: number) => (u - 0.5) * esc.width;
  type Pt = { x: number; z: number; y: number; kind: ClimbKind };
  const pts: Pt[] = [{ ...start, kind: "walk" }];
  const iron: Pt[] = [];
  const ipush = (q: { x: number; z: number; y: number }, kind: ClimbKind) =>
    iron.push({ ...q, kind });
  ipush(at(along(footU(0)), 1.24, streetY), "ladder");
  ipush(at(along(footU(0)), 1.24, plat(0)), "walk");
  ipush(at(along(footU(0)), 0.58, plat(0)), "stair");
  for (let l = 0; l < esc.levels; l++) {
    ipush(at(along(headU(l)), 0.58, plat(l + 1)), "walk");
    if (l + 1 < esc.levels) ipush(at(along(footU(l + 1)), 0.58, plat(l + 1)), "stair");
  }
  const head = along(headU(esc.levels - 1));
  ipush(at(head, 1.24, plat(esc.levels)), "ladder");
  ipush(at(head, 1.24, esc.height), "walk");
  ipush(at(head, -2.3, esc.height), "walk");
  if (up) pts.push(...iron);
  else {
    // Reversed, each segment keeping the kind of the iron it crosses.
    for (let i = iron.length - 1; i >= 0; i--) {
      const q = iron[i] as Pt;
      pts.push({ x: q.x, z: q.z, y: q.y, kind: i > 0 ? (iron[i - 1] as Pt).kind : "walk" });
    }
  }
  let total = 0;
  const path = pts.map((q, i) => {
    if (i > 0) {
      const a = pts[i - 1] as Pt;
      total += Math.hypot(q.x - a.x, q.z - a.z, q.y - a.y);
    }
    return { ...q, at: total };
  });
  const dropStart = up ? (path[1]?.at ?? 0) : (path[path.length - 2]?.at ?? total);
  const dropEnd = up ? (path[2]?.at ?? total) : total;
  return { path, total, dropStart, dropEnd };
}

/** Game pace by surface: a brisk landing walk, stairs taken at a
 * climb, ladders hand over hand. `dir` is -1 only while a cancel
 * walks the same iron back to the start; the ends clamp either way,
 * so neither direction can overshoot into a fall. */
export function advanceClimbDist(
  dist: number, total: number, dir: 1 | -1, dt: number, kind: ClimbKind,
): number {
  const speed = kind === "ladder" ? 2.3 : kind === "stair" ? 4.7 : 5.6;
  return Math.min(total, Math.max(0, dist + dir * dt * speed));
}

export const climbFinished = (dist: number, total: number, dir: 1 | -1) =>
  dir === 1 ? dist >= total : dist <= 0;

/** Where the feet are at an arc length, and which way the segment
 * runs (the caller flips it while cancelling). */
export function climbPose(path: ClimbPoint[], dist: number) {
  let i = 0;
  while (i + 2 < path.length && (path[i + 1] as ClimbPoint).at <= dist) i++;
  const a = path[i] as ClimbPoint;
  const b = path[Math.min(i + 1, path.length - 1)] as ClimbPoint;
  const span = Math.max(0.0001, b.at - a.at);
  const q = Math.min(1, Math.max(0, (dist - a.at) / span));
  return {
    x: a.x + (b.x - a.x) * q,
    z: a.z + (b.z - a.z) * q,
    y: a.y + (b.y - a.y) * q,
    kind: a.kind,
    dx: b.x - a.x,
    dz: b.z - a.z,
  };
}

/** How likely a building wears front fire-escape iron, from the city's
 * own stock record rather than its brick texture. The old gate listed
 * eight facade styles, so a prewar walkup dressed in ironspot brick,
 * limestone or terracotta — a quarter of old walkups by the facade
 * picker's own odds — could never have one, four-story tenements fell
 * under the height and level floors, narrow 25-foot fronts under the
 * edge floor, and a dense phone tile then kept only 30% of what was
 * left. Now: pre-1966 walkups and mixed buildings almost always wear
 * iron, lofts usually, prewar elevator houses and hotels sometimes
 * (many are fireproof), houses and brownstones never on the front,
 * postwar stock never. A dense phone tile trims a little, not most. */
export function fireEscapeChance(
  cls: string | null | undefined, year: number | null | undefined,
  height: number, styleId: string, dense: boolean,
): number {
  if (height < 10.8 || height >= 54) return 0;
  const head = (cls ?? "")[0] ?? "";
  let chance = 0;
  if (head === "C") chance = year == null || year < 1966 ? 0.9 : 0;
  else if (head === "S") chance = year == null || year < 1966 ? 0.82 : 0;
  else if (head === "L") chance = year == null || year < 1966 ? 0.7 : 0;
  else if (head === "D" || head === "R")
    chance = height >= 42 ? 0 : year == null ? 0.25 : year < 1946 ? 0.38 : 0;
  else if (head === "H") chance = year != null && year < 1946 ? 0.3 : 0;
  else if (!head) {
    chance = ["brick-red", "brick-brown", "brick-buff", "brick-ironspot",
      "apartment", "terracotta", "industrial", "hotel"].includes(styleId) ? 0.62
      : ["rowhouse", "brownstone"].includes(styleId) ? 0.18 : 0;
  }
  return dense ? chance * 0.82 : chance;
}
