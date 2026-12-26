// Defensive guards for live real-world data, kept pure so adversarial
// offline tests can run the exact code the server ships. The city is
// built from thousands of mapped records nobody on this project wrote:
// one malformed footprint, one NaN stat or one dead feed must degrade to
// a missing building, a repaired field or an absent section — never a
// frozen canvas, a lost save or a stampede on an upstream that lends us
// the map for free.

export interface LatLon {
  lat: number;
  lon: number;
}
export interface RawElement {
  id: number;
  kind: "way" | "node";
  tags: Record<string, string>;
  pts: LatLon[];
  /** Courtyard rings of a multipolygon building, when mapped. */
  holes?: LatLon[][];
  /** An area ring the request box left open (a shoreline, not a polygon). */
  open?: boolean;
}

/** One descriptive agent with a contact for every upstream: OSM, Nominatim, Wikimedia, OSRM and the city feeds all ask
 * who is calling, and unidentifiable high-volume clients are the ones
 * that get blocked. building.ts had this right; the rest said only
 * "RealWorldNYC/1.0". */
export const USER_AGENT =
  "RealWorldNYC/1.0 (https://github.com/emaxsaun/real-world-new-york-city; browser game, cached open-data)";

export const isFiniteNumber = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

/** The network seam: orchestration that talks to
 * upstreams takes its fetch as a parameter, defaulting to the global,
 * so offline tests can drive the real code with a stub that answers
 * slowly, answers garbage, or answers 500. */
export type FetchFn = typeof fetch;

const clampTo = (v: unknown, min: number, max: number, fallback: number, int = false): number => {
  if (!isFiniteNumber(v)) return fallback;
  const c = Math.min(max, Math.max(min, v));
  return int ? Math.round(c) : c;
};
const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const cleanCounts = (v: unknown, max: number, int: boolean): Record<string, number> => {
  const out: Record<string, number> = {};
  if (!isRecord(v)) return out;
  for (const [key, value] of Object.entries(v)) {
    if (key.length <= 60 && isFiniteNumber(value)) out[key] = clampTo(value, 0, max, 0, int);
  }
  return out;
};
const cleanStrings = (v: unknown): string[] =>
  Array.isArray(v)
    ? [...new Set(v.filter((a): a is string => typeof a === "string" && a.length <= 120))].slice(0, 200)
    : [];

/** Clamp and filter a progress blob before it meets the strict schema.
 * One NaN stat (JSON turns it into null), one out-of-range score or one
 * corrupt ghost path used to fail the WHOLE save with a silent 400 and,
 * on the next load, reset the player to a brand-new game. Bad fields are
 * repaired or dropped entry by entry; the rest of the save survives. */
export function coerceProgress(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  const p: Record<string, unknown> = { ...raw };
  p.health = clampTo(p.health, 0, 100, 100);
  p.lives = clampTo(p.lives, 0, 9, 3, true);
  p.score = clampTo(p.score, 0, 100_000_000, 0, true);
  p.cash = clampTo(p.cash, 0, 1_000_000, 80, true);
  p.wanted = clampTo(p.wanted, 0, 5, 0);
  p.achievements = cleanStrings(p.achievements);
  p.unlocks = cleanStrings(p.unlocks);
  p.inventory = cleanCounts(p.inventory, 999, true);
  p.stats = cleanCounts(p.stats, 100_000_000, false);
  if (typeof p.heldItem !== "string" || p.heldItem.length > 60) p.heldItem = null;
  // Fred's identity and home (2026-12-24): a corrupt name repairs to
  // Fred, never to nobody; the fridge keeps a fridge's worth.
  if (p.name !== undefined) {
    const cleaned = typeof p.name === "string"
      ? p.name.replace(/[<>\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ")
        .trim().slice(0, 24).trim()
      : "";
    p.name = cleaned || "Fred";
  }
  if (p.marker !== undefined && typeof p.marker !== "boolean") delete p.marker;
  if (p.fridge !== undefined) {
    const kept: Record<string, number> = {};
    let total = 0;
    if (isRecord(p.fridge)) {
      for (const [item, n] of Object.entries(p.fridge)) {
        if (item.length > 60 || !isFiniteNumber(n)) continue;
        const count = Math.min(Math.max(0, Math.floor(n)), 24 - total);
        if (count <= 0) continue;
        kept[item] = count;
        total += count;
        if (total >= 24) break;
      }
    }
    p.fridge = kept;
  }
  if (p.homeBuildingId !== undefined &&
      !(isFiniteNumber(p.homeBuildingId) && Number.isInteger(p.homeBuildingId))) {
    delete p.homeBuildingId;
  }
  if (p.memory !== undefined) {
    if (!isRecord(p.memory)) delete p.memory;
    else {
      const kept: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(p.memory)) {
        if (key.length > 160 || !isRecord(entry)) continue;
        const { name, kind, last, note } = entry;
        if (typeof name !== "string" || typeof kind !== "string" ||
            typeof last !== "string" || typeof note !== "string") continue;
        kept[key] = {
          name: name.slice(0, 120), kind: kind.slice(0, 40),
          affinity: clampTo(entry.affinity, -12, 12, 0),
          visits: clampTo(entry.visits, 0, 100_000, 0, true),
          last: last.slice(0, 30), note: note.slice(0, 200),
        };
      }
      p.memory = kept;
    }
  }
  if (p.passport !== undefined) {
    if (!isRecord(p.passport)) delete p.passport;
    else {
      const kept: Record<string, string> = {};
      for (const [key, value] of Object.entries(p.passport)) {
        if (key.length <= 80 && typeof value === "string") kept[key] = value.slice(0, 30);
      }
      p.passport = kept;
    }
  }
  if (p.ghosts !== undefined) {
    if (!isRecord(p.ghosts)) delete p.ghosts;
    else {
      const kept: Record<string, unknown> = {};
      for (const [key, g] of Object.entries(p.ghosts)) {
        if (key.length > 160 || !isRecord(g)) continue;
        // Flat x,z pairs inside the world the actions accept
        // (+/-40 km): an odd length pairs one run's x with the next
        // point's z, and a coordinate off the map is not a run.
        if (isFiniteNumber(g.seconds) && Array.isArray(g.path) &&
            g.path.length <= 1600 && g.path.length % 2 === 0 &&
            g.path.every((v) => isFiniteNumber(v) && Math.abs(v) <= 40_000)) {
          kept[key] = { seconds: clampTo(g.seconds, 0, 7200, 0), path: [...g.path] };
        }
      }
      p.ghosts = kept;
    }
  }
  return p;
}

/** Drop malformed elements before projection. JSON.stringify turns NaN
 * into null and a null vertex read as 0 pins a footprint corner at Times
 * Square, stretching it across the city. Filtering the bad vertex out of
 * a polygon would invent a chord (or a self-intersection) the map never
 * drew, so a way with any non-finite or out-of-range vertex goes whole;
 * a bad courtyard ring costs only the courtyard. */
export function sanitizeElements(elements: RawElement[]): RawElement[] {
  const ok = (p: LatLon | null | undefined): p is LatLon =>
    !!p && isFiniteNumber(p.lat) && isFiniteNumber(p.lon) &&
    Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
  return elements.flatMap((e) => {
    if (!e || !isFiniteNumber(e.id) || !isRecord(e.tags) || !Array.isArray(e.pts) ||
        !e.pts.length || !e.pts.every(ok)) return [];
    const holes = e.holes?.filter((h) => Array.isArray(h) && h.length >= 3 && h.every(ok));
    return [holes ? { ...e, holes } : e];
  });
}

/** building:levels as a sane storey count, or null. Unclamped, "5000" or
 * "-3" reached the client, which loops over levels to place windows and
 * floors, and the height recipe, which read 5000 storeys as a tower. */
export function osmLevels(value: string | undefined): number | null {
  const n = Number.parseFloat(value ?? "");
  return Number.isFinite(n) && n >= 1 && n <= 200 ? n : null;
}

/** Join relation member ways into closed rings. A courtyard building's
 * outer wall is often several ways end to end; dropping relations
 * outright is why the Belnord's whole block at West 86th and Broadway
 * was an empty plaza, and the same void waited at every multipolygon
 * apartment house, hospital and campus in the city. A ring whose ends
 * never met is a relation clipped by the request box (the OSM API only
 * returns member ways inside it): auto-closing it drew a chord straight
 * across the block, so it is accepted only when the gap is mapping
 * sloppiness (<= 30 m), and otherwise the building is absent rather
 * than wrong. Closed-only was considered and rejected: a <= 30 m gap is
 * mapping sloppiness in a ring whose other walls are all present, and
 * dropping those buildings buys nothing the gap check does not.
 *
 * Ground areas are the opposite case, and applying the building rule to
 * them was a real regression: the East River relation (2389633) reaches
 * a tile as two shoreline ways kilometres from closing, so the guard
 * dropped the river itself, the bridge place then claimed a dry land
 * cell mid-river, and teleporting to the Williamsburg Bridge landed
 * under the deck. Area rings are clipped to the tile core downstream,
 * so an open shoreline closes against the tile, not across a block;
 * `allowOpen` keeps them. Courtyard holes stay guarded either way. */
export function assembleRings(
  ways: LatLon[][], metersPerLat: number, metersPerLon: number,
  opts: { allowOpen?: boolean } = {},
): LatLon[][] {
  const key = (p: LatLon) => `${p.lat},${p.lon}`;
  const pool = ways.filter((w) => w.length >= 2).map((w) => w.slice());
  const rings: LatLon[][] = [];
  while (pool.length) {
    const ring = pool.pop() as LatLon[];
    let grew = true;
    while (grew && key(ring[0] as LatLon) !== key(ring[ring.length - 1] as LatLon)) {
      grew = false;
      const head = key(ring[0] as LatLon), tail = key(ring[ring.length - 1] as LatLon);
      const i = pool.findIndex((w) =>
        [key(w[0] as LatLon), key(w[w.length - 1] as LatLon)].some((k) => k === head || k === tail));
      if (i < 0) break;
      const [w] = pool.splice(i, 1) as [LatLon[]];
      if (key(w[0] as LatLon) === tail) ring.push(...w.slice(1));
      else if (key(w[w.length - 1] as LatLon) === tail) ring.push(...w.slice(0, -1).reverse());
      else if (key(w[w.length - 1] as LatLon) === head) ring.unshift(...w.slice(0, -1));
      else ring.unshift(...w.slice(1).reverse());
      grew = true;
    }
    const a = ring[0] as LatLon, z = ring[ring.length - 1] as LatLon;
    const gapM = Math.hypot((a.lat - z.lat) * metersPerLat, (a.lon - z.lon) * metersPerLon);
    if (ring.length >= 4 && (opts.allowOpen || key(a) === key(z) || gapM <= 30)) rings.push(ring);
  }
  return rings;
}

/** Abort `signal` after `ms`, so a stuck upstream leaves room for the
 * fallback. AbortSignal.any/timeout clean themselves up where they
 * exist; the hand-rolled fallback removes its listener and timer on
 * abort instead of leaving one of each on a refresh signal that lives
 * up to 570 s and sees hundreds of requests. */
export function withTimeout(signal: AbortSignal, ms: number): AbortSignal {
  const anySignal = (AbortSignal as { any?: (signals: AbortSignal[]) => AbortSignal }).any;
  const timeoutSignal = (AbortSignal as { timeout?: (ms: number) => AbortSignal }).timeout;
  if (anySignal && timeoutSignal) return anySignal([signal, timeoutSignal(ms)]);
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  const timer = setTimeout(() => controller.abort(), ms);
  if (signal.aborted) controller.abort();
  else signal.addEventListener("abort", onAbort, { once: true });
  controller.signal.addEventListener("abort", () => {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }, { once: true });
  return controller.signal;
}

/** One live pull per key no matter how many callers arrive at once.
 * Without this, N visitors approaching the same unvisited block started
 * N parallel OpenStreetMap + Overpass pulls and N identical writes. */
export function createSingleFlight<V>() {
  const flights = new Map<string, Promise<V>>();
  return (key: string, load: () => Promise<V>): Promise<V> => {
    const flying = flights.get(key);
    if (flying) return flying;
    const flight = (async () => load())().finally(() => flights.delete(key));
    flights.set(key, flight);
    return flight;
  };
}

/** The live-feed cache: single-flight per key (a lapsed TTL used to fire
 * one identical upstream pull per concurrent player), a 30 s negative
 * cache after a failure (a dead feed is retried every half minute, not
 * once per request with a 9 s timeout stacked on each), a 6 h cap on
 * serving the last good answer (a weather alert must not outlive an NWS
 * outage by days), and a sweep, because keys carry the area and the day
 * and the single long-lived process kept every area-day it ever served. */
export function createFeedCache(now: () => number = Date.now) {
  const cache = new Map<string, { at: number; born: number; value: unknown }>();
  const inflight = new Map<string, Promise<unknown>>();
  const MAX_STALE_MS = 6 * 3_600_000;
  const RETRY_AFTER_FAIL_MS = 30_000;
  // Bounded at 2,048 entries: keys now carry the 600 m area (weather
  // included), so a busy day legitimately holds more than the old 600,
  // but the long-lived process still cannot grow without limit. The
  // sweep runs after failures too, not only successes.
  const sweep = () => {
    if (cache.size <= 1024) return;
    const cutoff = now() - MAX_STALE_MS;
    for (const [key, entry] of cache) if (entry.born < cutoff) cache.delete(key);
    while (cache.size > 2048) cache.delete(cache.keys().next().value as string);
  };
  return async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T | null> {
    const hit = cache.get(key);
    if (hit && now() - hit.at < ttlMs) return hit.value as T | null;
    const flying = inflight.get(key);
    if (flying) return flying as Promise<T | null>;
    const flight = (async (): Promise<T | null> => {
      try {
        const value = await load();
        const at = now();
        cache.set(key, { at, born: at, value });
        sweep();
        return value;
      } catch {
        const at = now();
        const usable = hit && at - hit.born < MAX_STALE_MS ? (hit.value as T | null) : null;
        cache.set(key, {
          at: at - ttlMs + RETRY_AFTER_FAIL_MS,
          born: usable === null ? at : (hit?.born ?? at),
          value: usable,
        });
        sweep();
        return usable;
      }
    })().finally(() => inflight.delete(key));
    inflight.set(key, flight);
    return flight;
  };
}

/** Serialize calls to an upstream whose policy is one request per second
 * for the whole app (Nominatim), cache answers briefly, and shed load
 * past a short queue instead of letting a handful of players typing
 * addresses get the server's IP banned for everybody. The caller
 * already falls back to curated known places when this throws. */
export function createSerialCache<T>(opts: {
  spacingMs: number; ttlMs: number; maxPending: number; maxEntries: number;
}) {
  const cache = new Map<string, { at: number; value: T }>();
  const inflight = new Map<string, Promise<T>>();
  let tail: Promise<unknown> = Promise.resolve();
  let pending = 0;
  return async (key: string, load: () => Promise<T>): Promise<T> => {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < opts.ttlMs) return hit.value;
    // Identical concurrent misses share one upstream call: three players typing the same address spent
    // three seconds of the one-per-second budget on one answer.
    const flying = inflight.get(key);
    if (flying) return flying;
    if (pending >= opts.maxPending) throw new Error("upstream is busy");
    const task = (async (): Promise<T> => {
    pending++;
    const run = tail.then(async () => {
      try {
        return await load();
      } finally {
        await new Promise((resolve) => setTimeout(resolve, opts.spacingMs));
      }
    });
    tail = run.catch(() => undefined);
    try {
      const value = await run;
      cache.set(key, { at: Date.now(), value });
      if (cache.size > opts.maxEntries) cache.delete(cache.keys().next().value as string);
      return value;
    } finally {
      pending--;
    }
    })().finally(() => inflight.delete(key));
    inflight.set(key, task);
    return task;
  };
}

/** Separate GeoJSON line strings, never one flattened point list.
 * A DOT permit can carry more than one street line; joining the end of
 * one to the start of the next invents a diagonal segment and stands
 * construction cones along a street the permit never named. A line
 * with a malformed vertex goes whole rather than acquiring a chord. */
export function geoJsonLines(geometry: unknown): [number, number][][] {
  if (!isRecord(geometry)) return [];
  const line = (raw: unknown): [number, number][] | null => {
    if (!Array.isArray(raw) || raw.length < 2) return null;
    const points: [number, number][] = [];
    for (const point of raw) {
      if (!Array.isArray(point) || !isFiniteNumber(point[0]) || !isFiniteNumber(point[1]) ||
          Math.abs(point[0]) > 180 || Math.abs(point[1]) > 90) return null;
      points.push([point[0], point[1]]);
    }
    return points;
  };
  if (geometry.type === "LineString") {
    const only = line(geometry.coordinates);
    return only ? [only] : [];
  }
  if (geometry.type !== "MultiLineString" || !Array.isArray(geometry.coordinates)) return [];
  return geometry.coordinates.flatMap((raw) => {
    const parsed = line(raw);
    return parsed ? [parsed] : [];
  });
}

/** A non-finite number (or an undefined a feed mapper left behind)
 * anywhere inside a value. */
export function hasBadNumber(value: unknown): boolean {
  if (value === undefined) return true;
  if (typeof value === "number") return !Number.isFinite(value);
  if (Array.isArray(value)) return value.some(hasBadNumber);
  if (isRecord(value)) return Object.values(value).some(hasBadNumber);
  return false;
}

/** The live-city answer, section by section: one NaN anywhere in the
 * nearby feeds (an average over an empty set) used to fail the whole
 * response schema, so weather, tide, Citi Bike and alerts disappeared
 * along with it. A section carrying a bad number is absent — the same
 * honest shape as a feed that did not answer — never repaired into an
 * invented current value, and a bad row costs only its row. */
export function sanitizeLiveCity<T>(data: T): T {
  if (!isRecord(data)) return data;
  const out: Record<string, unknown> = { ...data };
  for (const key of ["weather", "tide"]) {
    if (hasBadNumber(out[key])) out[key] = null;
  }
  for (const key of ["citibike", "construction", "events", "filmShoots", "sports", "transitAlerts"]) {
    if (Array.isArray(out[key])) out[key] = (out[key] as unknown[]).filter((row) => !hasBadNumber(row));
  }
  if (isRecord(out.nearby)) {
    const nearby: Record<string, unknown> = { ...out.nearby };
    for (const [key, value] of Object.entries(nearby)) {
      if (Array.isArray(value)) nearby[key] = value.filter((row) => !hasBadNumber(row));
      else if (value !== null && hasBadNumber(value)) nearby[key] = null;
    }
    out.nearby = nearby;
  }
  return out as T;
}

export interface SeamBuildingCandidate {
  pts: [number, number][];
  holes: [number, number][][];
  bounds: { minX: number; minZ: number; maxX: number; maxZ: number };
}

function pointInRing(x: number, z: number, pts: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i] ?? [0, 0], b = pts[j] ?? [0, 0];
    if ((a[1] > z) !== (b[1] > z) &&
        x < ((b[0] - a[0]) * (z - a[1])) / ((b[1] - a[1]) || 1e-9) + a[0]) inside = !inside;
  }
  return inside;
}

/** The building that owns a mapped place across a tile seam. Containment
 * wins in candidate order, courtyards excluded. A non-outdoor doorway
 * node may adopt the nearest wall within six metres; outdoor places never
 * do. Both neighbouring tiles run this exact decision over their wide
 * pulls, so it is pure and adversarially tested. */
export function seamHostFor<T extends SeamBuildingCandidate>(
  place: { x: number; z: number; kind: string },
  candidates: readonly T[],
  outdoorKinds: ReadonlySet<string>,
): T | null {
  for (const candidate of candidates) {
    const b = candidate.bounds;
    if (place.x < b.minX || place.x > b.maxX || place.z < b.minZ || place.z > b.maxZ) continue;
    if (pointInRing(place.x, place.z, candidate.pts) &&
        !candidate.holes.some((hole) => pointInRing(place.x, place.z, hole))) return candidate;
  }
  if (outdoorKinds.has(place.kind)) return null;
  let best: T | null = null;
  let bestDistance = 6;
  for (const candidate of candidates) {
    const b = candidate.bounds;
    if (place.x < b.minX - 6 || place.x > b.maxX + 6 ||
        place.z < b.minZ - 6 || place.z > b.maxZ + 6) continue;
    let distance = Infinity;
    for (let i = 0; i < candidate.pts.length; i++) {
      const a = candidate.pts[i] ?? [0, 0];
      const c = candidate.pts[(i + 1) % candidate.pts.length] ?? a;
      const dx = c[0] - a[0], dz = c[1] - a[1];
      const t = Math.max(0, Math.min(1,
        ((place.x - a[0]) * dx + (place.z - a[1]) * dz) / ((dx * dx + dz * dz) || 1)));
      distance = Math.min(distance, Math.hypot(place.x - (a[0] + dx * t), place.z - (a[1] + dz * t)));
    }
    if (distance < bestDistance) { best = candidate; bestDistance = distance; }
  }
  return best;
}

/** A fair bounded-concurrency slot. A released slot is handed directly
 * to the oldest waiter; decrementing first would let a new caller jump
 * in before the waiter's microtask and briefly exceed the cap. */
export function createPullSlot(max = 4) {
  let active = 0;
  const waiters: (() => void)[] = [];
  return async function withPullSlot<T>(run: () => Promise<T>): Promise<T> {
    if (active >= max) await new Promise<void>((resolve) => waiters.push(resolve));
    else active++;
    try { return await run(); } finally {
      const next = waiters.shift();
      if (next) next();
      else active--;
    }
  };
}

/** Whether a relation/way ring is genuinely open, rather than mapping
 * sloppiness at the join. Explicit relation state wins when present. */
export function ringIsOpen(
  pts: readonly LatLon[], metersPerLat: number, metersPerLon: number,
  explicit?: boolean,
): boolean {
  if (explicit != null) return explicit;
  const a = pts[0], b = pts[pts.length - 1];
  return !!a && !!b &&
    Math.hypot((a.lat - b.lat) * metersPerLat, (a.lon - b.lon) * metersPerLon) > 30;
}

/** Open water must never enter polygon clipping: the clipper would invent
 * an endpoint chord across the harbor. Closed water keeps its real ring. */
export const openWaterMustDrop = (kind: string | null | undefined, open: boolean) =>
  open && kind === "water";

export interface RectBounds { minX: number; maxX: number; minZ: number; maxZ: number }

/** Whether segment a-b touches the closed rectangle (Liang-Barsky).
 * Non-finite input answers true: a chord that cannot be placed is
 * treated as cutting the tile, so the caller drops rather than invents. */
export function segmentIntersectsRect(
  a: readonly [number, number], b: readonly [number, number], r: RectBounds,
): boolean {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  if (![a[0], a[1], b[0], b[1], r.minX, r.maxX, r.minZ, r.maxZ].every(Number.isFinite))
    return true;
  let t0 = 0, t1 = 1;
  // Each edge is p*t <= q; p=0 means parallel, and then q<0 is outside.
  const edges: [number, number][] = [
    [-dx, a[0] - r.minX], [dx, r.maxX - a[0]],
    [-dz, a[1] - r.minZ], [dz, r.maxZ - a[1]],
  ];
  for (const [p, q] of edges) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return true;
}

/** An open DRY ring may still claim this tile when its closing chord
 * (last point back to first) misses the tile core entirely: clipping
 * invents that chord, but a chord outside the core cannot change
 * which core ground is inside the polygon, so a big park relation
 * whose far boundary fell outside the request box keeps its lawns in
 * the tiles through its middle. A chord cutting the core (an island
 * shoreline, a lawn edge) drops as before, and open water always
 * drops: unclaimed ground is harbor on the client, which is what
 * keeps a river a river. */
export function openDryRingKeepsCore(
  kind: string | null | undefined, open: boolean,
  pts: readonly (readonly [number, number])[], core: RectBounds,
): boolean {
  if (!open || !kind || kind === "water" || pts.length < 2) return false;
  const first = pts[0], last = pts[pts.length - 1];
  if (!first || !last) return false;
  return !segmentIntersectsRect(last, first, core);
}

/** A response rescued section by section against its own schema:
 * sanitizeLiveCity only knew bad numbers, so one
 * parseable-but-wrong-typed record (a string where a feed used to send
 * a number, a null name) still failed the WHOLE live-city schema and
 * weather, tide and Citi Bike vanished with it. A field that parses is
 * kept exactly; an array keeps its good rows; a nested object is
 * rescued field by field; anything else takes the caller's fallback
 * (null or empty — the same honest shape as a feed that did not
 * answer, never an invented current value). Structural typing keeps
 * this pure and testable without importing the schema library.
 *
 * The fallback follows the SCHEMA's shape, never the bad value's
 * (fuzzed: 2,177 of 3,000 corrupted payloads still
 * threw): a nullable object or string that received an array used to
 * fall back to [] because the value was an array, and [] is neither
 * an object nor a string. Only a field the schema declares a list
 * falls back to []; a required object section (nearby — itself
 * non-nullable, each section inside it nullable or a list) is
 * rebuilt from an empty record instead of nulled. */
export interface RescueSchema {
  safeParse(value: unknown): { success: boolean; data?: unknown };
  shape?: Record<string, RescueSchema>;
  element?: RescueSchema;
  /** Zod's own kind tag ("nullable", "array", "object", ...). */
  type?: string;
  /** Zod's unwrap: the inner schema of a nullable/optional wrapper.
   * (An array's unwrap is its element, so only wrapper kinds use it.) */
  unwrap?: () => RescueSchema;
}

/** The schema under a nullable/optional wrapper, else the field itself. */
const unwrapped = (field: RescueSchema): RescueSchema =>
  (field.type === "nullable" || field.type === "optional") && field.unwrap
    ? field.unwrap()
    : field;

export function rescueSections(
  schema: RescueSchema, data: unknown, fallbacks: Record<string, unknown> = {},
): unknown {
  const whole = schema.safeParse(data);
  if (whole.success) return whole.data;
  if (!schema.shape) return data;
  // A missing or garbage top level rescues like an empty record: the
  // caller's fallbacks carry the required scalars, lists empty out,
  // nullable sections absent themselves, required objects rebuild.
  const record: Record<string, unknown> = isRecord(data) ? data : {};

  const fallbackFor = (key: string, field: RescueSchema): unknown => {
    if (key in fallbacks && field.safeParse(fallbacks[key]).success)
      return fallbacks[key];
    const inner = unwrapped(field);
    if (inner.element || inner.type === "array") return [];
    if (field.shape) {
      // Required object: rebuild from {} so its own nullable/list
      // sections take their honest absent shapes.
      const rebuilt = rescueSections(field, {}, fallbacks);
      if (field.safeParse(rebuilt).success) return rebuilt;
    }
    return field.type === "optional" ? undefined : null;
  };

  const out: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(schema.shape)) {
    const value = record[key];
    const parsed = field.safeParse(value);
    if (parsed.success) { out[key] = parsed.data; continue; }
    const inner = unwrapped(field);
    if (inner.element && Array.isArray(value)) {
      out[key] = value.flatMap((row) => {
        const r = inner.element?.safeParse(row);
        return r?.success ? [r.data] : [];
      });
      continue;
    }
    if (inner.shape && isRecord(value)) {
      const nested = rescueSections(inner, value, fallbacks);
      out[key] = field.safeParse(nested).success ? nested : fallbackFor(key, field);
      continue;
    }
    out[key] = fallbackFor(key, field);
  }
  return out;
}
