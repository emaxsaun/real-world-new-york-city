// Scenic Route GPS: real driving routes over the same OpenStreetMap the
// city is built from, and what a New York ride actually costs.
//
// Routing is the public OSRM demo server (router.project-osrm.org),
// used the way its wiki asks: explicit player requests only, serialized
// at under one request a second, cached, with an honest failure when it
// does not answer — never a made-up route. Map data (c) OpenStreetMap
// contributors (ODbL); routing by OSRM.
//
// Yellow-cab money is the TLC's own meter (nyc.gov/site/tlc/passengers/
// taxi-fare.page, read 2026-12-18): $3.00 initial, $0.70 per fifth of a
// mile (or per minute crawling), $0.50 MTA state surcharge, $1.00
// improvement surcharge, $1.00 overnight 8 p.m.-6 a.m., $2.50 weekday
// 4-8 p.m. rush excluding holidays, the $2.50 state congestion
// surcharge south of 96th Street in Manhattan and the $0.75 Congestion
// Relief Zone charge at or below 60th. Rideshare is labelled an in-game
// estimate — base, distance, time and a demand multiplier for rush,
// late night and holidays, plus the $2.75 / $1.50 pass-throughs — never
// a real Uber or Lyft quote. A car you hopped into is free. Tolls are
// named when a route crosses one and left out of the total rather than
// invented.

import { computedHoliday } from "./live";
import { createSerialCache, USER_AGENT, type FetchFn } from "./guards";

const ORIGIN = { lat: 40.758, lon: -73.9855 };
const METERS_PER_LAT = 111_320;
const METERS_PER_LON = 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180);

export type RideMode = "taxi" | "rideshare" | "own";

export interface RideStep {
  /** Meters along the route where this instruction begins. */
  at: number;
  text: string;
  name: string;
}
export interface FareLine { label: string; amount: number }
export interface RideOption {
  id: "scenic" | "fastest";
  label: string;
  distanceM: number;
  /** Traffic-adjusted estimate for the real New York clock. */
  durationS: number;
  /** Flat [x, z, x, z, ...] in the world's meter space. */
  points: number[];
  steps: RideStep[];
  /** The named roads that make it worth the ride. */
  highlights: string[];
  fare: { lines: FareLine[]; total: number; note: string } | null;
}
/** One full street closure the client can actually see standing:
 * a permitted event's barricades or today's street fair. */
export interface RideClosure { name: string; x: number; z: number; radius: number }
export interface RideQuote {
  options: RideOption[];
  /** Why there is nothing to ride, in player words; null when fine. */
  note: string | null;
  conditions: string;
}

interface OsrmStep {
  distance: number;
  name?: string;
  ref?: string;
  maneuver: { type: string; modifier?: string };
}
interface OsrmRoute {
  distance: number;
  duration: number;
  geometry: { coordinates: [number, number][] };
  legs: { steps: OsrmStep[] }[];
}

export const toLatLon = (x: number, z: number) => ({
  lat: ORIGIN.lat - z / METERS_PER_LAT,
  lon: ORIGIN.lon + x / METERS_PER_LON,
});
export const toMeters = (lon: number, lat: number) => ({
  x: Math.round((lon - ORIGIN.lon) * METERS_PER_LON * 10) / 10,
  z: Math.round(-(lat - ORIGIN.lat) * METERS_PER_LAT * 10) / 10,
});

/** The real New York clock, in the pieces pricing cares about. */
export function nyNow(at = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false, weekday: "short",
  }).formatToParts(at);
  const get = (t: string) => parts.find((q) => q.type === t)?.value ?? "";
  const date = `${get("year")}-${get("month")}-${get("day")}`;
  const hour = (Number(get("hour")) % 24) + Number(get("minute")) / 60;
  const weekday = get("weekday");
  return {
    date, hour, weekday,
    weekend: weekday === "Sat" || weekday === "Sun",
    holiday: computedHoliday(date),
  };
}
export type NyClock = ReturnType<typeof nyNow>;

/** How much slower than OSRM's free flow the real city is right now.
 * An estimate, stated as one wherever it is shown. */
export function trafficFactor(clock: NyClock): { factor: number; label: string } {
  const { hour, weekend, holiday } = clock;
  if (holiday && hour >= 10 && hour < 20) return { factor: 1.18, label: `${holiday} traffic` };
  if (!weekend && hour >= 7 && hour < 10) return { factor: 1.5, label: "morning rush" };
  if (!weekend && hour >= 16 && hour < 19.5) return { factor: 1.6, label: "evening rush" };
  if (!weekend && hour >= 10 && hour < 16) return { factor: 1.28, label: "midday traffic" };
  if (weekend && hour >= 11 && hour < 19) return { factor: 1.24, label: "weekend traffic" };
  if (hour >= 19.5 && hour < 23) return { factor: 1.12, label: "evening" };
  return { factor: 1.0, label: "clear streets" };
}

// Manhattan, roughly, for the two congestion zones — a pricing estimate,
// not a survey. The 96th and 60th lines slope with the grid.
const MANHATTAN: [number, number][] = [
  [-74.021, 40.700], [-74.013, 40.704], [-74.008, 40.710], [-74.000, 40.713],
  [-73.991, 40.720], [-73.978, 40.728], [-73.971, 40.738], [-73.968, 40.748],
  [-73.961, 40.758], [-73.954, 40.768], [-73.947, 40.780], [-73.941, 40.792],
  [-73.933, 40.805], [-73.929, 40.820], [-73.925, 40.835], [-73.920, 40.850],
  [-73.916, 40.868], [-73.922, 40.880], [-73.935, 40.876], [-73.947, 40.860],
  [-73.953, 40.845], [-73.960, 40.828], [-73.968, 40.812], [-73.976, 40.798],
  [-73.985, 40.785], [-73.993, 40.772], [-74.002, 40.760], [-74.010, 40.748],
  [-74.013, 40.735], [-74.015, 40.722], [-74.018, 40.710],
];
function inManhattan(lon: number, lat: number): boolean {
  let inside = false;
  for (let i = 0, j = MANHATTAN.length - 1; i < MANHATTAN.length; j = i++) {
    const [xi = 0, yi = 0] = MANHATTAN[i] ?? [];
    const [xj = 0, yj = 0] = MANHATTAN[j] ?? [];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** Which congestion zones a route's own geometry touches. */
export function congestionZones(coords: [number, number][]): { south96: boolean; relief60: boolean } {
  let south96 = false, relief60 = false;
  for (const [lon, lat] of coords) {
    if (!inManhattan(lon, lat)) continue;
    // 96th: ~40.793 at the Hudson sloping to ~40.785 at the East River.
    const line96 = 40.793 + (lon + 73.976) * (40.785 - 40.793) / 0.03;
    const line60 = 40.770 + (lon + 73.990) * (40.763 - 40.770) / 0.03;
    if (lat < line96) south96 = true;
    if (lat <= line60) relief60 = true;
  }
  return { south96, relief60 };
}

const TOLLED = /verrazzano|robert f\.? kennedy|triborough|whitestone|throgs neck|henry hudson bridge|cross bay|marine parkway|george washington|goethals|outerbridge|bayonne/i;
const money = (n: number) => Math.round(n * 100) / 100;

export function fareFor(
  mode: RideMode, distanceM: number, durationS: number,
  coords: [number, number][], stepNames: string[], clock: NyClock,
): RideOption["fare"] {
  if (mode === "own") return null;
  const miles = distanceM / 1609.344;
  const minutes = durationS / 60;
  const zones = congestionZones(coords);
  const lines: FareLine[] = [];
  const tolled = stepNames.find((n) => TOLLED.test(n));
  const tollNote = tolled ? ` Tolls (${tolled}) are not included.` : "";
  if (mode === "taxi") {
    lines.push({ label: "Initial charge", amount: 3.0 });
    // $0.70 a fifth of a mile rolling, $0.70 a minute crawling: the
    // distance units, plus the minutes the trip runs past 12 mph pace.
    const slowMinutes = Math.max(0, minutes - miles / 12 * 60);
    const meter = (miles * 5 + slowMinutes) * 0.7;
    lines.push({ label: `Meter · ${miles.toFixed(1)} mi${slowMinutes > 1 ? ` + ${Math.round(slowMinutes)} slow min` : ""}`, amount: money(meter) });
    lines.push({ label: "MTA state surcharge", amount: 0.5 });
    lines.push({ label: "Improvement surcharge", amount: 1.0 });
    if (clock.hour >= 20 || clock.hour < 6) lines.push({ label: "Overnight surcharge", amount: 1.0 });
    if (!clock.weekend && !clock.holiday && clock.hour >= 16 && clock.hour < 20)
      lines.push({ label: "Rush-hour surcharge (weekday 4-8)", amount: 2.5 });
    if (zones.south96) lines.push({ label: "Congestion surcharge (south of 96th)", amount: 2.5 });
    if (zones.relief60) lines.push({ label: "Congestion Relief Zone (60th and below)", amount: 0.75 });
    return {
      lines, total: money(lines.reduce((n, l) => n + l.amount, 0)),
      note: `TLC meter estimate for ${trafficFactor(clock).label}; the real meter runs on the trip you take.${tollNote}`,
    };
  }
  const rush = !clock.weekend && ((clock.hour >= 7 && clock.hour < 10) || (clock.hour >= 16 && clock.hour < 19.5));
  const late = clock.hour >= 23 || clock.hour < 5;
  const demand = clock.holiday ? 1.35 : rush ? 1.45 : late ? 1.25 : clock.weekend && clock.hour >= 11 && clock.hour < 19 ? 1.15 : 1.0;
  lines.push({ label: "Booking fee", amount: 3.5 });
  lines.push({ label: `Distance · ${miles.toFixed(1)} mi`, amount: money(miles * 1.9) });
  lines.push({ label: `Time · ${Math.round(minutes)} min`, amount: money(minutes * 0.55) });
  if (demand > 1) {
    const subtotal = lines.reduce((n, l) => n + l.amount, 0);
    lines.push({
      label: `Demand ×${demand.toFixed(2)} (${clock.holiday ?? (rush ? "rush hour" : late ? "late night" : "weekend")})`,
      amount: money(subtotal * (demand - 1)),
    });
  }
  if (zones.south96) lines.push({ label: "Congestion surcharge (south of 96th)", amount: 2.75 });
  if (zones.relief60) lines.push({ label: "Congestion Relief Zone (60th and below)", amount: 1.5 });
  return {
    lines, total: money(lines.reduce((n, l) => n + l.amount, 0)),
    note: `In-game rideshare estimate for ${trafficFactor(clock).label}, not a real app quote.${tollNote}`,
  };
}

/** Roads worth crossing a borough for. Scored by the meters actually
 * driven on them, so a bridge in the name list has to be in the route. */
const SCENIC: [RegExp, number][] = [
  [/brooklyn bridge/i, 3.2], [/manhattan bridge/i, 2.6], [/williamsburg bridge/i, 2.6],
  [/queensboro|ed koch/i, 2.4], [/george washington/i, 2.8], [/verrazzano/i, 2.8],
  [/fdr drive/i, 1.7], [/west side highway|henry hudson parkway|12th avenue|west street/i, 1.6],
  [/broadway/i, 1.25], [/central park|fifth avenue|5th avenue/i, 1.5],
  [/riverside drive/i, 2.0], [/belt parkway|shore parkway|shore road/i, 1.8],
  [/grand central parkway|jackie robinson|interboro/i, 1.4], [/pelham parkway|mosholu|hutchinson/i, 1.3],
  [/prospect park|ocean parkway|eastern parkway/i, 1.5], [/harlem river drive/i, 1.6],
  [/bqe|brooklyn.queens expressway/i, 0.7], [/bridge/i, 1.8], [/parkway/i, 1.2],
  [/esplanade|waterfront|pier|beach|boardwalk/i, 1.6],
];
export function scenicScore(steps: { name: string; distance: number }[]): number {
  let score = 0;
  for (const step of steps) {
    for (const [pattern, weight] of SCENIC) {
      if (pattern.test(step.name)) { score += step.distance * weight; break; }
    }
  }
  return score;
}
/** A long unnamed step is a road tunnel this city does not model yet —
 * the Battery Tunnel comes back as 3.2 km of nothing. A cab driving
 * across the harbor surface would be worse than no cab. */
export function tunnelLike(steps: { name: string; distance: number }[]): boolean {
  return steps.some((s) => /tunnel/i.test(s.name) || (!s.name.trim() && s.distance > 1300));
}

function instruction(step: OsrmStep): string {
  const name = step.name?.trim() || step.ref?.trim() || "";
  const { type, modifier } = step.maneuver;
  const onto = name ? ` onto ${name}` : "";
  if (type === "depart") return name ? `Head out on ${name}` : "Head out";
  if (type === "arrive") return "Arrive";
  if (type === "turn" || type === "end of road") return `Turn ${modifier ?? ""}${onto}`.replace(/\s+/g, " ").trim();
  if (type === "merge") return `Merge${onto}`;
  if (type === "on ramp") return `Take the ramp${onto}`;
  if (type === "off ramp") return `Take the exit${onto}`;
  if (type === "fork") return `Keep ${modifier ?? "straight"}${onto}`;
  if (type === "rotary" || type === "roundabout" || type === "exit rotary" || type === "exit roundabout")
    return `Around the circle${onto}`;
  if (type === "new name" || type === "continue") return name ? `Continue on ${name}` : "Continue";
  return name ? `Continue on ${name}` : "Continue";
}

/** A successful OSRM answer, runtime-checked before it may enter the
 * cache: the payload was a compile-time cast accepted
 * on its code and a non-empty route list, so missing geometry, empty
 * legs or a non-finite distance threw during quote transformation —
 * and the malformed route was already cached for ten minutes. A bad
 * route costs only itself; no good route is a no-route answer. */
export function validOsrmRoutes(
  data: unknown, expectedWaypoints = 2,
): { routes: OsrmRoute[]; snaps: number[] } | null {
  if (!data || typeof data !== "object") return null;
  const d = data as { code?: unknown; routes?: unknown; waypoints?: unknown };
  if (d.code !== "Ok" || !Array.isArray(d.routes)) return null;
  const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  const routes = d.routes.filter((raw): raw is OsrmRoute => {
    if (!raw || typeof raw !== "object") return false;
    const r = raw as Partial<OsrmRoute>;
    if (!finite(r.distance) || r.distance <= 0 || !finite(r.duration) || r.duration < 0) return false;
    const coords = r.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2 ||
        !coords.every((c) => Array.isArray(c) && finite(c[0]) && finite(c[1]) &&
          Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90)) return false;
    return Array.isArray(r.legs) && r.legs.length > 0 && r.legs.every((leg) =>
      Array.isArray(leg?.steps) && leg.steps.every((step) => {
        if (!step || !finite(step.distance) || step.distance < 0 ||
            typeof step.maneuver?.type !== "string") return false;
        // Step text is trimmed downstream: a numeric or object name/ref
        // (or maneuver modifier) threw during quote construction, and
        // the poisoned answer was already in the cache.
        const s = step as { name?: unknown; ref?: unknown;
          maneuver?: { type?: unknown; modifier?: unknown } };
        return (s.name == null || typeof s.name === "string") &&
          (s.ref == null || typeof s.ref === "string") &&
          (s.maneuver?.modifier == null || typeof s.maneuver.modifier === "string");
      }));
  });
  if (!routes.length) return null;
  // The snap distances are the too-far-from-a-road check. A missing or
  // malformed waypoint list used to become empty/zero snaps, which
  // reads as "right on the street" and waves the route through. The
  // answer is unusable instead: one finite, nonnegative snap per
  // waypoint actually asked for.
  if (!Array.isArray(d.waypoints) || d.waypoints.length !== expectedWaypoints)
    return null;
  const snaps: number[] = [];
  for (const w of d.waypoints) {
    const v = (w as { distance?: unknown } | null)?.distance;
    if (!finite(v) || v < 0) return null;
    snaps.push(v);
  }
  return { routes, snaps };
}

/** One shared lane to the public OSRM demo server: under one request
 * a second for the whole app, answers cached ten minutes, identical
 * in-flight asks shared, and at most six waiting. The hand-rolled queue had no ceiling, so one client
 * posting distinct routes could hold every other player's quote
 * behind minutes of its own requests — and the demo server's own
 * policy is the thing that would then block this one. Past the cap a
 * quote fails fast with the existing "routing did not answer" note. */
/** The network seam: a quoter owns its lane and
 * takes its fetch, so offline tests drive the real quote path —
 * cache, coalescing, validation, honest failure — with a stub that
 * answers slowly, answers garbage, or answers 500, at test spacing
 * instead of the demo server's one-per-second politeness. */
export interface RideQuoteDeps {
  fetchFn?: FetchFn;
  /** Per-request OSRM deadline; production keeps 20 s. */
  timeoutMs?: number;
  /** Lane spacing between upstream calls; production keeps 1.1 s. */
  spacingMs?: number;
}
type OsrmFn = (
  from: { lat: number; lon: number }, to: { lat: number; lon: number },
  via?: { lat: number; lon: number },
) => Promise<{ routes: OsrmRoute[]; snaps: number[] }>;

export function createOsrm(deps: RideQuoteDeps): OsrmFn {
  const fetchFn = deps.fetchFn ?? fetch;
  const lane = createSerialCache<{ routes: OsrmRoute[]; snaps: number[] }>({
    spacingMs: deps.spacingMs ?? 1100, ttlMs: 10 * 60_000, maxPending: 6, maxEntries: 60,
  });
  return (from, to, via) => {
    const waypoints = via ? [from, via, to] : [from, to];
    const key = waypoints.map((q) => `${q.lon.toFixed(4)},${q.lat.toFixed(4)}`).join(";");
    // The deadline starts at the lane door, not at the network: queue
    // wait is part of what the player waits, so it is part of the
    // budget. The controller is armed now; if the queue eats the whole
    // budget the loader never touches the upstream, and a caller who
    // joined a coalesced request still fails on its own clock.
    const timeoutMs = deps.timeoutMs ?? 20_000;
    const controller = new AbortController();
    let rejectDeadline: (error: Error) => void = () => {};
    const deadline = new Promise<never>((_resolve, reject) => { rejectDeadline = reject; });
    let started = false;
    const timer = setTimeout(() => {
      controller.abort();
      // Still queued: fail this caller now. Already fetching: the
      // abort rejects the loader itself, which clears the lane's
      // in-flight entry before the caller hears about it, so an
      // immediate retry is a fresh request rather than joining the
      // corpse of this one.
      if (!started) rejectDeadline(new Error("OSRM did not answer in time"));
    }, timeoutMs);
    const task = lane(key, async () => {
      started = true;
      if (controller.signal.aborted) throw new Error("OSRM did not answer in time");
      const url = `https://router.project-osrm.org/route/v1/driving/` +
        waypoints.map((q) => `${q.lon},${q.lat}`).join(";") +
        `?alternatives=${via ? 1 : 3}&steps=true&geometries=geojson&overview=full`;
      const response = await fetchFn(url, {
        signal: controller.signal,
        headers: { accept: "application/json", "user-agent": USER_AGENT },
      });
      if (!response.ok) throw new Error(`OSRM ${response.status}`);
      const valid = validOsrmRoutes(await response.json(), waypoints.length);
      if (!valid) throw new Error("OSRM answered without a usable route");
      return valid;
    });
    return Promise.race([task, deadline]).finally(() => clearTimeout(timer));
  };
}

/** Does this route's own geometry drive through a closure? Segment
 * distance, not vertices: a long straight avenue step can cross a
 * fair between two geometry points. */
export function routeClosure(points: { x: number; z: number }[], closures: RideClosure[]): RideClosure | null {
  for (const c of closures) {
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i] as { x: number; z: number }, b = points[i + 1] as { x: number; z: number };
      const dx = b.x - a.x, dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(a.x + dx * t - c.x, a.z + dz * t - c.z) < c.radius) return c;
    }
  }
  return null;
}
/** Detour waypoints either side of a closure, perpendicular to the
 * route where it meets the barricade. OSRM snaps each to a real
 * street; a via in the river simply comes back unusable and the
 * other side is tried. */
export function closureDetours(points: { x: number; z: number }[], c: RideClosure): { x: number; z: number }[] {
  let best = 0, bestD = Infinity;
  points.forEach((p, i) => { const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < bestD) { bestD = d; best = i; } });
  const a = points[Math.max(0, best - 1)] ?? c, b = points[Math.min(points.length - 1, best + 1)] ?? c;
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const nx = (b.z - a.z) / len, nz = -(b.x - a.x) / len;
  return [300, -300, 520, -520].map((d) => ({ x: c.x + nx * d, z: c.z + nz * d }));
}
export function createRideQuoter(deps: RideQuoteDeps = {}) {
  const osrm = createOsrm(deps);
  return (
    mode: RideMode, from: { x: number; z: number }, to: { x: number; z: number },
    avoid: RideClosure[] = [],
  ): Promise<RideQuote> => quoteWithOsrm(osrm, mode, from, to, avoid);
}

/** The one production quoter: one shared lane for the whole app. */
export const rideQuote = createRideQuoter();

async function quoteWithOsrm(
  osrm: OsrmFn,
  mode: RideMode, from: { x: number; z: number }, to: { x: number; z: number },
  avoid: RideClosure[] = [],
): Promise<RideQuote> {
  const clock = nyNow();
  const traffic = trafficFactor(clock);
  const conditions = `${clock.weekday} ${traffic.label}${clock.holiday ? ` · ${clock.holiday}` : ""}`;
  if (Math.hypot(to.x - from.x, to.z - from.z) < 180)
    return { options: [], conditions, note: "That is a short walk — no driver will take it. Pick somewhere farther." };
  let entry: { routes: OsrmRoute[]; snaps: number[] };
  try {
    entry = await osrm(toLatLon(from.x, from.z), toLatLon(to.x, to.z));
  } catch {
    return { options: [], conditions, note: "The routing service (OSRM over OpenStreetMap) did not answer, so no route was invented. Try again in a minute." };
  }
  if ((entry.snaps[0] ?? 0) > 320)
    return { options: [], conditions, note: "No street a car can reach is near you — walk to a road first." };
  if ((entry.snaps[1] ?? 0) > 320)
    return { options: [], conditions, note: "No street a car can reach is near that destination (an island, a park interior, the water). Pick an address on a road." };
  const usable = entry.routes
    .map((route) => {
      const steps = route.legs.flatMap((leg) => leg.steps ?? []);
      return { route, steps, named: steps.map((s) => ({ name: s.name?.trim() || s.ref?.trim() || "", distance: s.distance })) };
    })
    .filter((q) => q.route.geometry.coordinates.length > 3 && q.route.distance > 150);
  let surface = usable.filter((q) => !tunnelLike(q.named));
  if (!surface.length)
    return { options: [], conditions, note: "The only driving route there is a road tunnel, and the tunnels are not modeled yet. The subway and ferries make that trip." };
  // Street fairs and permitted closures are barricades, not scenery
  // (2026-12-18). A closure at the origin or destination is exempt —
  // leaving home or arriving at the fair — and every other route that
  // drives through one is dropped. When all of OSRM's alternatives
  // do, one real detour is quoted either side of the barricade.
  const closures = avoid.filter((c) =>
    Math.hypot(from.x - c.x, from.z - c.z) > c.radius + 60 &&
    Math.hypot(to.x - c.x, to.z - c.z) > c.radius + 70).slice(0, 12);
  let detourNote = "";
  if (closures.length) {
    const meters = (q: typeof surface[number]) =>
      q.route.geometry.coordinates.map(([lon, lat]) => toMeters(lon, lat));
    const blockedBy = surface.map((q) => routeClosure(meters(q), closures));
    const clear = surface.filter((_, i) => !blockedBy[i]);
    if (clear.length) {
      if (clear.length < surface.length) detourNote = ` · around ${blockedBy.find(Boolean)?.name ?? "a closure"}`;
      surface = clear;
    } else {
      const c = blockedBy[0] as RideClosure;
      const first = surface[0] as typeof surface[number];
      let found: typeof surface = [];
      for (const via of closureDetours(meters(first), c).slice(0, 2)) {
        try {
          const alt = await osrm(toLatLon(from.x, from.z), toLatLon(to.x, to.z), toLatLon(via.x, via.z));
          const cand = alt.routes.map((route) => {
            const steps = route.legs.flatMap((leg) => leg.steps ?? []);
            return { route, steps, named: steps.map((st) => ({ name: st.name?.trim() || st.ref?.trim() || "", distance: st.distance })) };
          }).filter((q) => q.route.geometry.coordinates.length > 3 && !tunnelLike(q.named) &&
            !routeClosure(q.route.geometry.coordinates.map(([lon, lat]) => toMeters(lon, lat)), closures) &&
            q.route.distance < first.route.distance * 1.7 + 2500);
          if (cand.length) { found = cand; break; }
        } catch { /* that side of the closure did not answer; try the other */ }
      }
      if (!found.length)
        return { options: [], conditions, note: `${c.name} closes the street on every route the planner can find just now, so no route through the barricades was invented. Try again in a minute, or pick a destination on this side of it.` };
      detourNote = ` · detour around ${c.name}`;
      surface = found;
    }
  }
  const fastest = [...surface].sort((a, b) => a.route.duration - b.route.duration)[0] as typeof surface[number];
  // Scenic has to earn its detour: real named roads, and never more than
  // about half again the fastest trip.
  const scenic = [...surface]
    .filter((q) => q.route.duration <= fastest.route.duration * 1.55 + 240)
    .sort((a, b) => scenicScore(b.named) - b.route.duration * 2.2 - (scenicScore(a.named) - a.route.duration * 2.2))[0] as typeof surface[number];
  const build = (id: "scenic" | "fastest", q: typeof surface[number]): RideOption => {
    const coords = q.route.geometry.coordinates;
    const durationS = Math.round(q.route.duration * traffic.factor);
    let at = 0;
    const steps: RideStep[] = [];
    q.steps.forEach((step, i) => {
      // A closure detour's via point is not an arrival, and the leg
      // after it is not a departure.
      const skip = (step.maneuver.type === "arrive" && i < q.steps.length - 1) ||
        (step.maneuver.type === "depart" && i > 0);
      if (!skip) steps.push({ at: Math.round(at), text: instruction(step), name: step.name?.trim() || step.ref?.trim() || "" });
      at += step.distance;
    });
    const highlights = [...new Set(q.named
      .filter((s) => s.distance > 350 && SCENIC.some(([p]) => p.test(s.name)))
      .map((s) => s.name))].slice(0, 4);
    return {
      id,
      label: id === "scenic" ? "Scenic route" : "Fastest surface route",
      distanceM: Math.round(q.route.distance),
      durationS,
      points: coords.flatMap(([lon, lat]) => { const m = toMeters(lon, lat); return [m.x, m.z]; }),
      steps,
      highlights,
      fare: fareFor(mode, q.route.distance, durationS, coords, q.named.map((s) => s.name), clock),
    };
  };
  const options = [build("scenic", scenic)];
  if (fastest !== scenic && Math.abs(fastest.route.distance - scenic.route.distance) > 250)
    options.push(build("fastest", fastest));
  return { options, conditions: conditions + detourNote, note: null };
}
