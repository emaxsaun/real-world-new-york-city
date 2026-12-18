// Mapped information places, kept visible without becoming fake shops.
//
// tourism=information covers two different things. An office or visitor
// centre is a real ground-floor tenant and belongs in the storefront
// solver. A Walk NYC map, a board, a guidepost or a terminal is street
// furniture: painting it across a facade made it intersect the American
// Eagle front in Times Square, and suppressing it outright made Walk NYC
// vanish while address travel still found it (both 2026-12-17). Boards
// therefore stand on the sidewalk or plaza at their mapped spot, moved
// only as far as honesty requires: out of buildings and lanes, and clear
// of every allocated storefront interval and every other board.

export type InformationForm = "front" | "kiosk" | "board";

const FRONT_SUBTYPES = new Set([
  "office", "visitor_centre", "visitor_center", "centre", "center",
]);
const KIOSK_SUBTYPES = new Set([
  "map", "tactile_map", "tactile_model", "terminal", "kiosk",
]);

/** How a place should appear, or null when it is not an information place.
 * A missing or unknown subtype is a board, never a shop and never nothing:
 * the map says something informative stands there. */
export function informationForm(place: {
  kind: string;
  sub?: string | null;
}): InformationForm | null {
  if (place.kind !== "information") return null;
  const sub = (place.sub ?? "").trim().toLowerCase();
  if (FRONT_SUBTYPES.has(sub)) return "front";
  if (KIOSK_SUBTYPES.has(sub)) return "kiosk";
  return "board";
}

export const isInformationBoard = (place: { kind: string; sub?: string | null }) => {
  const form = informationForm(place);
  return form === "kiosk" || form === "board";
};

/** The words on the board. A mapped name is used as mapped; an unnamed
 * node gets the honest generic, never an invented proper name. */
export function informationLabel(place: {
  name?: string | null;
  sub?: string | null;
}): { title: string; detail: string } {
  const sub = (place.sub ?? "").trim().toLowerCase();
  const detail = sub === "map" || sub === "tactile_map" ? "MAP · YOU ARE HERE"
    : sub === "guidepost" ? "DIRECTIONS"
    : sub === "terminal" ? "INFORMATION TERMINAL"
    : sub === "tactile_model" ? "TACTILE MODEL"
    : "INFORMATION";
  return { title: place.name?.trim() || "Information", detail };
}

export interface FrontSegment {
  x: number;
  z: number;
  nx: number;
  nz: number;
  width: number;
}

export function distanceToSegment(
  x: number, z: number, ax: number, az: number, bx: number, bz: number,
): number {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const t = len2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2)) : 0;
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}

/** Distance from a point to an allocated storefront's drawn interval. The
 * anchor sits 0.5 m proud of the wall and the front runs across it, so
 * this is the geometry a board must not intersect — not just the door. */
export function distanceToFront(x: number, z: number, front: FrontSegment): number {
  const rx = front.nz, rz = -front.nx;
  const half = front.width / 2;
  return distanceToSegment(
    x, z,
    front.x - rx * half, front.z - rz * half,
    front.x + rx * half, front.z + rz * half,
  );
}

export const BOARD_FRONT_CLEARANCE = 2.6;
export const BOARD_BOARD_CLEARANCE = 3.2;

/** The nearest honest standing spot for a board. Candidates spiral out
 * from the mapped point in fine steps, so a board that is already clear
 * does not move at all and one mapped onto a facade moves the shortest
 * distance that clears the front, the lanes and the buildings (the caller
 * supplies that ground truth as `clear`). Null only when nothing within
 * 20 m is honest ground — a board is never teleported down the block. */
export function placeInformationBoard(
  mapped: { x: number; z: number },
  fronts: FrontSegment[],
  boards: { x: number; z: number }[],
  clear: (x: number, z: number) => boolean,
): { x: number; z: number; moved: number } | null {
  const nearFronts = fronts.filter((f) =>
    Math.hypot(f.x - mapped.x, f.z - mapped.z) < 45 + f.width / 2);
  const honest = (x: number, z: number) =>
    clear(x, z) &&
    nearFronts.every((f) => distanceToFront(x, z, f) >= BOARD_FRONT_CLEARANCE) &&
    boards.every((b) => Math.hypot(b.x - x, b.z - z) >= BOARD_BOARD_CLEARANCE);
  if (honest(mapped.x, mapped.z)) return { ...mapped, moved: 0 };
  for (let r = 0.8; r <= 20.001; r += 0.8) {
    const steps = Math.max(8, Math.round((Math.PI * 2 * r) / 0.8));
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const x = mapped.x + Math.cos(a) * r;
      const z = mapped.z + Math.sin(a) * r;
      if (honest(x, z)) return { x, z, moved: r };
    }
  }
  return null;
}
