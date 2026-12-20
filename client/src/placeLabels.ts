// Pure decisions the 2026-12-19 cloud playtest proved wrong in the
// createGame closure, kept here so the offline suite can run the exact
// code the game ships (the audit rounds' standing recommendation):
// which car F boards while a hailed cab waits, what the area plate
// calls ground that is a park/airport/island rather than the nearest
// passport neighborhood, and how a tall landmark arrival frames it.

/** F / Enter while a hailed ride is arriving or waiting. The playtest
 * pressed F beside its waiting cab and entered a nearby abandoned
 * taxi in driving mode while the fare timer ran: the nearest-car
 * action must never outrank the car the player actually hailed. */
export type CabBoardDecision = "board-hailed" | "wait-for-hailed" | "nearest-car";
export function cabBoardDecision(input: {
  ridePhase: string | null;
  distToRideCar: number;
  driving: boolean;
}): CabBoardDecision {
  if (input.driving) return "nearest-car"; // getting out / own car: unchanged
  if (input.ridePhase === "waiting") {
    return Number.isFinite(input.distToRideCar) && input.distToRideCar <= 14
      ? "board-hailed"
      : "wait-for-hailed";
  }
  if (input.ridePhase === "arriving") return "wait-for-hailed";
  return "nearest-car";
}

/** Ground whose honest name is not the nearest passport anchor:
 * Flushing Meadows read "Forest Hills" and Liberty Island read
 * "Financial District" because nearest-anchor had no distance cap and
 * no notion of a park, airport or island. Ellipses in world meters
 * (x east, z south), checked before the passport anchors. */
const NAMED_GROUND: { name: string; x: number; z: number; rx: number; rz: number }[] = [
  { name: "Liberty Island", x: -4979, z: 7653, rx: 430, rz: 430 },
  { name: "Flushing Meadows Corona Park", x: 11841, z: 1293, rx: 1500, rz: 1900 },
  { name: "Central Park", x: 1695, z: -2772, rx: 720, rz: 2150 },
  { name: "Prospect Park", x: 1215, z: 10712, rx: 1050, rz: 1250 },
  { name: "Van Cortlandt Park", x: 8390, z: -15473, rx: 1250, rz: 1450 },
  { name: "JFK Airport", x: 17488, z: 12991, rx: 2700, rz: 2400 },
  { name: "Roosevelt Island", x: 2969, z: -371, rx: 420, rz: 1500 },
];

export function namedGroundAt(x: number, z: number): string | null {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  for (const g of NAMED_GROUND) {
    const dx = (x - g.x) / g.rx;
    const dz = (z - g.z) / g.rz;
    if (dx * dx + dz * dz <= 1) return g.name;
  }
  return null;
}

/** The area plate: named ground first, then the nearest passport
 * anchor only when it is plausibly this neighborhood (2.6 km), else
 * the borough-scale truth instead of a confident wrong name. */
export function areaLabel(
  x: number, z: number,
  hoods: { name: string; x: number; z: number }[],
): string {
  const named = namedGroundAt(x, z);
  if (named) return named;
  let best: { name: string; d: number } | null = null;
  for (const h of hoods) {
    const d = Math.hypot(h.x - x, h.z - z);
    if (!best || d < best.d) best = { name: h.name, d };
  }
  return best && best.d <= 2600 ? best.name : "New York City";
}

/** Arrival framing for a tall landmark: how far back the viewing ring
 * stands and how level the camera sits. Liberty at the old 56–88 m
 * ring with a downward pitch showed pedestal and fort, never the
 * statue, even zoomed fully out. */
export function landmarkFraming(id: string): { radii: number[]; pitch: number; dist: number } | null {
  switch (id) {
    case "liberty": return { radii: [165, 145, 125, 105, 88], pitch: 0.05, dist: 24 };
    case "owtc": return { radii: [185, 165, 145], pitch: 0.08, dist: 24 };
    case "yankee":
    case "citi-field": return { radii: [158, 142, 128], pitch: 0.14, dist: 18 };
    default: return null;
  }
}
