// Flying New York, with the safeguards first.
//
// The player asked for planes and said the important part out loud:
// nobody recreates tragic New York events in this game (2026-12-18).
// So the envelope is not a punishment after a crash — there is no
// crash to punish. A small scenic plane flies with an instructor
// aboard, and the instructor's hands are never far from the controls:
//
// - A safe-altitude floor everywhere: the tallest mapped building
//   near or ahead plus a real margin, a high floor over the Manhattan
//   spine, and respectful restricted cylinders over the 9/11 Memorial
//   and One World Trade Center, the Statue of Liberty and the
//   ballparks. The floor rises gradually with distance, the
//   protection looks seconds ahead and climbs or turns away early,
//   and a hard clamp underneath it all means building contact is
//   impossible by construction, not discouraged by a fine.
// - The only place the floor ever lowers is an aligned approach
//   corridor to a real runway. No streets, no roofs, no water, no
//   memorial. An unaligned low approach is a go-around.
// - Stall protection, a ceiling, region turn-back, and consequences
//   that fit aviation: ATC warnings, a fine, the instructor ending
//   the flight and landing it, and a suspension before the next one.
//
// Runways are the real ones: OpenStreetMap ways read 2026-12-18
// (LaGuardia 13/31 way 5782302, 04/22 way 5782325; JFK 13R/31L way
// 5784583, 04L/22R way 5784606, 13L/31R way 5784630, 04R/22L way
// 5784682), converted into the game's meter space. Map data (c)
// OpenStreetMap contributors (ODbL). No live ATC or runway assignment
// is claimed; departures use the safe over-water direction.

export interface FlightPoint { x: number; z: number }
export interface Runway {
  id: string;
  a: FlightPoint;
  b: FlightPoint;
  width: number;
}
export interface Airport {
  id: "LGA" | "JFK";
  name: string;
  x: number;
  z: number;
  runways: Runway[];
  /** Default departure: runway id and which end the roll starts from. */
  departure: { runway: string; from: "a" | "b" };
}

export const AIRPORTS: Airport[] = [
  {
    id: "LGA", name: "LaGuardia", x: 9402, z: -2104,
    runways: [
      { id: "13/31", a: { x: 9020.4, z: -2705.3 }, b: { x: 10826.0, z: -1567.4 }, width: 46 },
      { id: "04/22", a: { x: 9681.6, z: -3054.5 }, b: { x: 8548.4, z: -1243.1 }, width: 45.72 },
    ],
    departure: { runway: "04/22", from: "b" },
  },
  {
    id: "JFK", name: "JFK", x: 17488, z: 12991,
    runways: [
      { id: "13R/31L", a: { x: 14232.6, z: 12204.3 }, b: { x: 18020.9, z: 14471.4 }, width: 61 },
      { id: "04L/22R", a: { x: 18734.4, z: 11965.3 }, b: { x: 16857.2, z: 15135.7 }, width: 61 },
      { id: "13L/31R", a: { x: 18806.9, z: 12559.7 }, b: { x: 16464.9, z: 11157.2 }, width: 61 },
      { id: "04R/22L", a: { x: 18141.9, z: 14757.1 }, b: { x: 19447.3, z: 12552.1 }, width: 61 },
    ],
    departure: { runway: "13R/31L", from: "a" },
  },
];

/** Restricted and respectful airspace. `floor` is metres above the
 * street inside `radius`, easing in over `ease` metres so climb
 * protection at general-aviation speed can always keep up. */
export interface AirspaceZone {
  name: string;
  x: number; z: number;
  radius: number;
  ease: number;
  floor: number;
  restricted?: boolean;
}
export const AIRSPACE_ZONES: AirspaceZone[] = [
  // The Memorial and One World Trade Center: high, quiet, and never
  // a low pass. This cylinder is the whole point of the design.
  { name: "the 9/11 Memorial", x: -2329, z: 5167, radius: 750, ease: 1700, floor: 590, restricted: true },
  { name: "the Statue of Liberty", x: -4975, z: 7659, radius: 520, ease: 1100, floor: 240, restricted: true },
  { name: "Yankee Stadium", x: 5000, z: -7971, radius: 620, ease: 1100, floor: 310 },
  { name: "Citi Field", x: 11780, z: 100, radius: 620, ease: 1100, floor: 310 },
  // The tall spine, so the floor is already high before the obstacle
  // scan has to name a single tower: Midtown, downtown, Long Island
  // City, downtown Brooklyn, the Upper East/West walls.
  { name: "Midtown", x: 300, z: 600, radius: 1500, ease: 1800, floor: 520 },
  { name: "downtown Manhattan", x: -1700, z: 5000, radius: 1200, ease: 1700, floor: 540 },
  { name: "Long Island City", x: 3300, z: 1200, radius: 800, ease: 1300, floor: 380 },
  { name: "downtown Brooklyn", x: -200, z: 7400, radius: 800, ease: 1300, floor: 380 },
  { name: "the Upper West Side", x: 700, z: -3000, radius: 1100, ease: 1500, floor: 340 },
  { name: "the Upper East Side", x: 2500, z: -1900, radius: 1100, ease: 1500, floor: 360 },
  { name: "Hudson Yards", x: -1300, z: 700, radius: 700, ease: 1300, floor: 470 },
  { name: "the George Washington Bridge", x: 2766, z: -10431, radius: 500, ease: 1000, floor: 300 },
  { name: "the Verrazzano", x: -4992, z: 16854, radius: 600, ease: 1100, floor: 340 },
];

export const FLIGHT_CEILING = 760;
export const FLIGHT_BASE_FLOOR = 205;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smooth = (t: number) => { const q = clamp(t, 0, 1); return q * q * (3 - 2 * q); };

/** The zone floor at a point, and the zone that owns it. */
export function zoneFloor(x: number, z: number): { floor: number; zone: AirspaceZone | null } {
  let floor = FLIGHT_BASE_FLOOR;
  let owner: AirspaceZone | null = null;
  for (const zone of AIRSPACE_ZONES) {
    const d = Math.hypot(x - zone.x, z - zone.z);
    if (d > zone.radius + zone.ease) continue;
    const t = smooth(1 - (d - zone.radius) / zone.ease);
    const f = FLIGHT_BASE_FLOOR + (zone.floor - FLIGHT_BASE_FLOOR) * t;
    if (f > floor) { floor = f; owner = zone; }
  }
  return { floor, zone: owner };
}

/** Obstacle floor from mapped building heights the caller scanned:
 * the tallest thing near or ahead, plus a margin no bank angle can
 * spend. Distance falloff keeps a distant tower from popping the
 * floor up under the plane. */
export function obstacleFloor(buildings: { dist: number; height: number }[]): number {
  let floor = 0;
  for (const b of buildings) {
    const t = smooth(1 - Math.max(0, b.dist - 260) / 900);
    floor = Math.max(floor, (b.height + 72) * t);
  }
  return floor;
}

export function runwayFrame(runway: Runway, from: "a" | "b") {
  const start = from === "a" ? runway.a : runway.b;
  const end = from === "a" ? runway.b : runway.a;
  const len = Math.hypot(end.x - start.x, end.z - start.z) || 1;
  const dx = (end.x - start.x) / len, dz = (end.z - start.z) / len;
  return { start, end, len, dx, dz, heading: Math.atan2(dx, dz) };
}

/** Where a point sits in a runway's frame: metres along from the
 * threshold (negative on approach) and metres off the centreline. */
export function runwayPosition(runway: Runway, from: "a" | "b", x: number, z: number) {
  const f = runwayFrame(runway, from);
  const rx = x - f.start.x, rz = z - f.start.z;
  return { along: rx * f.dx + rz * f.dz, lateral: rx * f.dz - rz * f.dx, frame: f };
}

export function angleWrap(a: number): number {
  let q = a;
  while (q > Math.PI) q -= Math.PI * 2;
  while (q < -Math.PI) q += Math.PI * 2;
  return q;
}

/** The one corridor where the floor lowers: aligned with a real
 * runway, on its centreline, at an altitude a glidepath would have.
 * Returns the approach floor, or null when this is not an approach —
 * and then the full safe floor stands, wherever the nose points. */
export function approachFloor(
  x: number, z: number, heading: number, altitude: number,
): { floor: number; airport: Airport; runway: Runway; from: "a" | "b"; along: number } | null {
  let best: ReturnType<typeof approachFloor> = null;
  for (const airport of AIRPORTS) {
    if (Math.hypot(x - airport.x, z - airport.z) > 6500) continue;
    for (const runway of airport.runways) {
      for (const from of ["a", "b"] as const) {
        const q = runwayPosition(runway, from, x, z);
        if (Math.abs(angleWrap(heading - q.frame.heading)) > 0.32) continue;
        if (q.along < -4200 || q.along > q.frame.len) continue;
        // The corridor narrows as the threshold nears, like a real
        // localizer: wide far out, a runway wide at the fence.
        const half = q.along < 0 ? 55 + Math.min(260, -q.along * 0.07) : runway.width * 0.75;
        if (Math.abs(q.lateral) > half) continue;
        // A 3-degree-ish glidepath with room under it, never below
        // the runway itself and never a cliff at the corridor edge.
        const glide = q.along < 0 ? -q.along * 0.055 + 14 : 0;
        if (altitude > glide + 190 && q.along < -500) continue; // too high to be landing
        const floor = Math.max(0, glide - 26);
        if (!best || floor < best.floor) best = { floor, airport, runway, from, along: q.along };
      }
    }
  }
  return best;
}

/** The complete safe floor at a point. `buildings` is the caller's
 * scan of mapped heights near and ahead; `approach` is only ever
 * passed in a landing phase or a genuinely aligned manual approach. */
export function safeFloor(
  x: number, z: number,
  buildings: { dist: number; height: number }[] = [],
  approach: number | null = null,
): { floor: number; zone: AirspaceZone | null } {
  const zone = zoneFloor(x, z);
  const floor = Math.max(zone.floor, obstacleFloor(buildings));
  return { floor: approach == null ? floor : Math.min(floor, approach), zone: zone.zone };
}

/** The same floor straight from the obstacle scan, no per-query
 * arrays (Manus round 3): one flight step asks several times, and
 * mapping and filtering up to 420 records into fresh objects for
 * each ask was pure garbage. Identical arithmetic to safeFloor over
 * the obstacles within 1,300 m — checked against it in the suite. */
export function safeFloorAt(
  x: number, z: number,
  obstacles: readonly { x: number; z: number; height: number }[],
  approach: number | null = null,
): { floor: number; zone: AirspaceZone | null } {
  const zone = zoneFloor(x, z);
  let floor = zone.floor;
  for (const b of obstacles) {
    const dist = Math.hypot(b.x - x, b.z - z);
    if (dist >= 1300) continue;
    const t = smooth(1 - Math.max(0, dist - 260) / 900);
    floor = Math.max(floor, (b.height + 72) * t);
  }
  return { floor: approach == null ? floor : Math.min(floor, approach), zone: zone.zone };
}

export interface FlightStateLike {
  x: number; z: number; y: number;
  heading: number; speed: number; vy: number; bank: number;
}

/** Shared movement input to flight climb, in real stick sense. The
 * street's axis is screen-shaped (W, ArrowUp and stick-up are -1, S,
 * ArrowDown and stick-down are +1) and stays that way for walking,
 * driving and fighting; only the plane reads it as a yoke — push
 * forward, nose down; pull back, climb (player report, 2026-12-18:
 * "right now w is pan up and s is pan down but it should be reversed
 * like most flight sims"). Positive climb still climbs everywhere
 * below this line, autopilot included. */
export function stickClimb(inputY: number): number {
  return clamp(inputY, -1, 1);
}

/** One manual-flight step with the envelope in it, kept pure so the
 * safeguards are checked offline: try to dive at the Memorial in a
 * test and the plane climbs away; there is no input sequence that
 * reaches a building. */
export function stepFlight(
  f: FlightStateLike,
  input: { bank: number; climb: number; throttle: number },
  dt: number,
  floorAt: (x: number, z: number) => { floor: number; zone: AirspaceZone | null },
): { protectedBy: string | null; restricted: boolean } {
  // A NaN dt (a stalled clock, a first frame) used to poison every
  // field of the plane for the rest of the flight (Claude round 3,
  // reproduced); it is a zero-length step instead.
  const step = Number.isFinite(dt) ? clamp(dt, 0, 0.05) : 0;
  // Speed: a small high-wing trainer, 54-120 knots, stall protected.
  const wantSpeed = clamp(f.speed + input.throttle * 7 * step, 27, 62);
  f.speed += clamp(wantSpeed - f.speed, -4.5 * step, 3.2 * step);
  if (f.speed < 27) f.speed = Math.min(27, f.speed + 5 * step);

  // Look ahead before obeying: if the floor seconds from now cannot
  // be met by climbing, the instructor turns away from it early,
  // while there is still sky to turn in.
  const here = floorAt(f.x, f.z);
  let guard: string | null = null;
  let restricted = false;
  let needVy = -Infinity;
  for (const ahead of [0, 2.5, 5, 8]) {
    const px = f.x + Math.sin(f.heading) * f.speed * ahead;
    const pz = f.z + Math.cos(f.heading) * f.speed * ahead;
    const q = floorAt(px, pz);
    const t = Math.max(0.6, ahead);
    const vy = (q.floor - f.y) / t;
    if (vy > needVy) { needVy = vy; if (vy > 0.4) { guard = q.zone?.name ?? "the buildings"; restricted = !!q.zone?.restricted; } }
  }
  const manualVy = clamp(input.climb, -1, 1) * 7.5;
  let wantVy = manualVy;
  if (needVy > manualVy) wantVy = clamp(needVy + 1.2, manualVy, 13.5);
  if (f.y > FLIGHT_CEILING - 25) wantVy = Math.min(wantVy, (FLIGHT_CEILING - f.y) * 0.25);
  // Stall protection: slow and climbing hard is where trainers bite;
  // the instructor adds power and lowers the nose instead.
  if (f.speed < 31 && wantVy > 3 && needVy <= 3) wantVy = 3;

  let wantBank = clamp(input.bank, -1, 1) * 0.62;
  if (needVy > 9) {
    // Climbing alone will not make it: turn toward the lower floor.
    const left = floorAt(f.x + Math.sin(f.heading + 0.8) * 700, f.z + Math.cos(f.heading + 0.8) * 700).floor;
    const right = floorAt(f.x + Math.sin(f.heading - 0.8) * 700, f.z + Math.cos(f.heading - 0.8) * 700).floor;
    wantBank = left <= right ? -0.55 : 0.55;
    guard = guard ?? here.zone?.name ?? "the buildings";
  }
  f.bank += clamp(wantBank - f.bank, -1.5 * step, 1.5 * step);
  // Heading is atan2(dx, dz): a right bank turns it down, not up.
  f.heading = angleWrap(f.heading - (Math.tan(f.bank) * 9.81 / Math.max(24, f.speed)) * step);
  f.vy += clamp(wantVy - f.vy, -9 * step, 9 * step);
  f.x += Math.sin(f.heading) * f.speed * step;
  f.z += Math.cos(f.heading) * f.speed * step;
  f.y += f.vy * step;
  // The guarantee under the manners: whatever the inputs, the frame
  // rate or the scan missed, the plane is never below the floor.
  const now = floorAt(f.x, f.z);
  if (f.y < now.floor) {
    f.y = now.floor;
    f.vy = Math.max(f.vy, 0);
    guard = guard ?? now.zone?.name ?? "the buildings";
    restricted = restricted || !!now.zone?.restricted;
  }
  f.y = Math.min(f.y, FLIGHT_CEILING);
  return { protectedBy: needVy > manualVy + 0.4 || needVy > 9 ? guard : null, restricted };
}

/** Scenic tours that respect their own floors: offsets from the
 * sights, altitudes above the zones they pass, the rivers doing the
 * work they do for real Hudson and East River traffic. */
export function scenicTour(from: "LGA" | "JFK"): { name: string; x: number; z: number; y: number }[] {
  const hudson = [
    { name: "the East River", x: 1800, z: 2600, y: 430 },
    { name: "the Brooklyn Bridge", x: -300, z: 6500, y: 460 },
    { name: "the harbor, Liberty off the wing", x: -3600, z: 8200, y: 380 },
    { name: "the Hudson", x: -2900, z: 3200, y: 560 },
    { name: "Midtown off the wing", x: -2400, z: -400, y: 600 },
    { name: "the George Washington Bridge", x: 1500, z: -10800, y: 440 },
    { name: "Central Park from above", x: 1700, z: -2800, y: 560 },
  ];
  return from === "LGA"
    ? [...hudson, { name: "Flushing Bay", x: 10500, z: -3600, y: 340 }]
    : [
        { name: "Jamaica Bay", x: 15000, z: 17800, y: 330 },
        { name: "Coney Island", x: 600, z: 21800, y: 340 },
        { name: "the Verrazzano", x: -6200, z: 17800, y: 430 },
        { name: "the harbor, Liberty off the wing", x: -3600, z: 8200, y: 380 },
        { name: "the Hudson", x: -2900, z: 3200, y: 560 },
        { name: "Midtown off the wing", x: -2400, z: -400, y: 600 },
        { name: "the East River", x: 1800, z: 2600, y: 470 },
        { name: "Jamaica Bay again", x: 14500, z: 15000, y: 360 },
      ];
}

export function nearestAirport(x: number, z: number): Airport {
  return [...AIRPORTS].sort((a, b) =>
    Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0] as Airport;
}
