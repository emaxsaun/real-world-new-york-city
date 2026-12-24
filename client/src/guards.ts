// Defensive guards for streamed tile data, tile building and saving,
// kept pure so adversarial offline tests can run the exact code the game
// ships. The city arrives from thousands of mapped records nobody on
// this project wrote, some of them stored by older recipes: one bad
// record must degrade to a missing building or a flat tile for the
// session — never a frozen canvas or a lost save.

import type { WorldData } from "./game";

export const isFiniteNumber = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

/** Flat [x, z, x, z, …] to points. JSON turns NaN into null, and reading
 * null as 0 used to pin that vertex at Times Square and stretch the
 * footprint across the city. Skip the bad pair instead; this also
 * repairs tiles already stored without waiting for a re-pull. */
export function pairs(flat: number[]): [number, number][] {
  const out: [number, number][] = [];
  if (!Array.isArray(flat)) return out;
  for (let i = 0; i + 1 < flat.length; i += 2) {
    const x = flat[i], z = flat[i + 1];
    if (isFiniteNumber(x) && isFiniteNumber(z)) out.push([x, z]);
  }
  return out;
}

function polygonArea(pts: [number, number][]): number {
  let twice = 0;
  pts.forEach(([x, z], i) => {
    const [nx, nz] = pts[(i + 1) % pts.length] ?? [x, z];
    twice += x * nz - nx * z;
  });
  return Math.abs(twice) / 2;
}

/** One tile's data, made safe to build whatever recipe stored it:
 * degenerate footprints and ground polygons dropped (NaN normals,
 * zero-width flicker), absurd level counts nulled (the client loops
 * over levels), min_height kept below the roof (an inverted extrusion
 * otherwise), and places, props and roads with non-finite geometry
 * left out. Real records pass through untouched. */
/** A ring with any non-finite vertex is dropped whole: skipping the bad pair invents a chord the server
 * already refuses, and returning the raw array let density/pizza-run
 * consumers read the invalid coordinates anyway. Repeated closing
 * vertices are canonicalized so Three.js triangulation indices line up
 * with the arrays roof lookup reads (legacy courtyard rings). */
export function cleanRing(flat: number[]): [number, number][] | null {
  if (!Array.isArray(flat) || flat.length < 6 || flat.length % 2) return null;
  const pts: [number, number][] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) {
    const x = flat[i], z = flat[i + 1];
    if (!isFiniteNumber(x) || !isFiniteNumber(z)) return null;
    const last = pts[pts.length - 1];
    if (!last || last[0] !== x || last[1] !== z) pts.push([x, z]);
  }
  while (pts.length > 1) {
    const a = pts[0] as [number, number], b = pts[pts.length - 1] as [number, number];
    if (a[0] !== b[0] || a[1] !== b[1]) break;
    pts.pop();
  }
  return pts.length >= 3 ? pts : null;
}
const segCross = (a: [number,number], b: [number,number], c: [number,number], d: [number,number]) => {
  const o = (p: [number,number], q: [number,number], r: [number,number]) =>
    (q[0]-p[0])*(r[1]-p[1]) - (q[1]-p[1])*(r[0]-p[0]);
  const d1=o(c,d,a), d2=o(c,d,b), d3=o(a,b,c), d4=o(a,b,d);
  if (((d1>0)!==(d2>0)) && ((d3>0)!==(d4>0)) && d1!==0 && d2!==0 && d3!==0 && d4!==0) return true;
  // Inclusive cases the proper-crossing test missed:
  // a non-adjacent endpoint exactly on an edge, and collinear overlap.
  // Exact zeros only — mapped coordinates are exact, and a tolerance
  // here would start flagging real notched footprints that merely
  // come close. Adjacent edges never reach this (the caller skips them).
  const on = (p: [number,number], q: [number,number], r: [number,number]) =>
    p[0] >= Math.min(q[0], r[0]) && p[0] <= Math.max(q[0], r[0]) &&
    p[1] >= Math.min(q[1], r[1]) && p[1] <= Math.max(q[1], r[1]);
  return (d1 === 0 && on(a, c, d)) || (d2 === 0 && on(b, c, d)) ||
    (d3 === 0 && on(c, a, b)) || (d4 === 0 && on(d, a, b));
};
/** Non-adjacent edges crossing: Three.js returns a partial roof without
 * throwing, so the malformed footprint is named here and its roof is
 * skipped deliberately, walls kept. */
export function ringSelfIntersects(pts: [number, number][]): boolean {
  const n = pts.length;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const a=pts[i] as [number,number], b=pts[(i+1)%n] as [number,number];
    const c=pts[j] as [number,number], d=pts[(j+1)%n] as [number,number];
    if (Math.max(a[0],b[0]) < Math.min(c[0],d[0]) || Math.max(c[0],d[0]) < Math.min(a[0],b[0]) ||
        Math.max(a[1],b[1]) < Math.min(c[1],d[1]) || Math.max(c[1],d[1]) < Math.min(a[1],b[1])) continue;
    if (segCross(a,b,c,d)) return true;
  }
  return false;
}
/** Sanitized tiles by identity: the same parsed tile is sanitized
 * for its aerial massing, again for the full build, and again on
 * every rebuild after an unload — each pass re-runs the ring
 * self-intersection check over every footprint. The verdict for
 * a given parsed tile never changes, so it is computed once and
 * the WeakMap lets it go with the tile. Callers treat the result
 * as read-only (buildTile copies before adjusting heights). */
const sanitizedTiles = new WeakMap<WorldData, WorldData>();
export function sanitizeTileData(data: WorldData): WorldData {
  const held = sanitizedTiles.get(data);
  if (held) return held;
  const clean = sanitizeTileDataOnce(data);
  sanitizedTiles.set(data, clean);
  sanitizedTiles.set(clean, clean);
  return clean;
}
function sanitizeTileDataOnce(data: WorldData): WorldData {
  const buildings = (data.buildings ?? []).flatMap((b) => {
    const pts = cleanRing(b.pts);
    if (!pts || !(polygonArea(pts) >= 1) ||
        !isFiniteNumber(b.height) || b.height <= 0) return [];
    const height = Math.min(420, b.height);
    const rawMin = isFiniteNumber(b.minHeight) && b.minHeight > 0 ? b.minHeight : 0;
    const holes = (b.holes ?? []).flatMap((h) => {
      const ring = cleanRing(h);
      return ring && polygonArea(ring) >= 0.5 && !ringSelfIntersects(ring) ? [ring] : [];
    });
    // A FISP filing is three short filed strings and a cycle; anything
    // else in that slot is not a filing and must not reach the facade
    // resolver (or bloat a tile the phone has to hold).
    const fisp = b.fisp && typeof b.fisp.m === "string" && b.fisp.m.trim()
      ? {
          m: b.fisp.m.slice(0, 120),
          w: typeof b.fisp.w === "string" ? b.fisp.w.slice(0, 120) : undefined,
          o: typeof b.fisp.o === "string" ? b.fisp.o.slice(0, 120) : undefined,
          c: isFiniteNumber(b.fisp.c) ? b.fisp.c : undefined,
          bin: typeof b.fisp.bin === "string" ? b.fisp.bin.slice(0, 12) : undefined,
        }
      : undefined;
    return [{
      ...b,
      fisp,
      pts: pts.flat(),
      height,
      levels: isFiniteNumber(b.levels) && b.levels >= 1 && b.levels <= 200 ? b.levels : null,
      minHeight: rawMin >= height - 0.5 ? Math.max(0, height - 1) : rawMin,
      holes: holes.map((h) => h.flat()),
      roofSkip: ringSelfIntersects(pts) || undefined,
    }];
  });
  const roads = (data.roads ?? []).flatMap((r) => {
    if (!Array.isArray(r.pts) || r.pts.length % 2 ||
        r.pts.some((v) => !isFiniteNumber(v))) return [];
    const pts = r.area ? cleanRing(r.pts) : pairs(r.pts);
    if (!pts || !isFiniteNumber(r.width) || r.width <= 0 ||
        (r.area ? polygonArea(pts) < 1 : pts.length < 2)) return [];
    return [{ ...r, pts: pts.flat() }];
  });
  const areas = (data.areas ?? []).flatMap((a) => {
    const pts = cleanRing(a.pts);
    return pts && polygonArea(pts) >= 1 ? [{ ...a, pts: pts.flat() }] : [];
  });
  return {
    ...data,
    buildings,
    roads,
    areas,
    places: (data.places ?? []).filter((p) => isFiniteNumber(p.x) && isFiniteNumber(p.z)),
    props: (data.props ?? []).filter((p) => isFiniteNumber(p.x) && isFiniteNumber(p.z)),
  };
}

/** Advance a tile-build generator for one time slice. A generator that
 * threw answers { done: true, value: undefined } on its next step; that
 * used to reach installTile(undefined), throw before the streamer
 * cleared its building slot, and repeat every frame — render() sits
 * after the streamer, so one malformed record froze the canvas for the
 * rest of the session. A missing tile is an error here, where the
 * caller catches it, strikes the tile and keeps drawing. */
export function advanceBuild<T>(
  gen: Generator<void, T, void>,
  step: (gen: Generator<void, T, void>) => IteratorResult<void, T>,
  budgetMs: number,
  now: () => number = () => performance.now(),
): { done: false } | { done: true; value: T } {
  const t0 = now();
  let s = step(gen);
  while (!s.done && now() - t0 < budgetMs) s = step(gen);
  if (!s.done) return { done: false };
  if (s.value == null) throw new Error("tile build produced no tile");
  return { done: true, value: s.value };
}

/** Exponential retry delay for a tile whose fetch or build keeps
 * failing: 4.5 s, 9 s, 18 s … capped at two minutes, instead of a flat
 * retry against a struggling upstream forever. */
export function retryDelayMs(strikes: number, baseMs = 4500, capMs = 120_000): number {
  return Math.min(capMs, baseMs * 2 ** Math.max(0, strikes - 1));
}

/** The save queue. Saves go out one at a time, in order (two in-flight
 * POSTs could land reversed and persist the older state); only the
 * newest pending state is kept; a failed save is requeued and retried
 * instead of silently dropped; a keepalive flush on tab hide still
 * waits its turn behind an in-flight save, so ordering holds as far as
 * the browser allows; and a reset cancels whatever is pending and waits
 * out whatever is in flight, so a 700 ms timer can never resurrect the
 * old game after the reset lands. */
export function createSaveQueue<T>(
  send: (value: T, keepalive: boolean) => Promise<void>,
  opts: { delayMs?: number; retryMs?: number } = {},
) {
  const delayMs = opts.delayMs ?? 700;
  const retryMs = opts.retryMs ?? 5000;
  let pending: T | null = null;
  let latest: T | null = null;
  let blocked = false;
  let resetChain: Promise<unknown> = Promise.resolve();
  let inFlight = false;
  let keepaliveWanted = false;
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let chain: Promise<void> = Promise.resolve();
  const clearTimer = () => {
    if (timer) { clearTimeout(timer); timer = null; }
  };
  const flush = (keepalive = false) => {
    clearTimer();
    if (keepalive) keepaliveWanted = true;
    if (blocked || inFlight || pending === null) return;
    inFlight = true;
    chain = (async () => {
      try {
        while (pending !== null) {
          const value = pending;
          pending = null;
          const ka = keepaliveWanted;
          keepaliveWanted = false;
          const gen = generation;
          try {
            await send(value, ka);
          } catch {
            if (gen === generation) {
              pending ??= value;
              clearTimer();
              timer = setTimeout(() => flush(), retryMs);
            }
            break;
          }
        }
      } finally {
        inFlight = false;
      }
    })();
  };
  return {
    queue(value: T) {
      latest = value;
      // During a reset the callback is remembered, never scheduled:
      // the old game must not land after the reset, but if the reset
      // fails the newest state is still here to reschedule.
      if (blocked) return;
      pending = value;
      clearTimer();
      timer = setTimeout(() => flush(), delayMs);
    },
    flush,
    /** Drop the pending save and wait out the in-flight one. */
    async cancelAndWait() {
      generation++;
      clearTimer();
      pending = null;
      keepaliveWanted = false;
      await chain;
    },
    /** A reset, serialized with saves and other resets: the debounce
     * is cancelled at the start and again at the end, progress
     * callbacks while it runs are held (not scheduled), a success
     * drops them with the old game, and a failure reschedules the
     * latest state instead of losing it. */
    reset<R>(run: () => Promise<R>): Promise<R> {
      const task = resetChain.then(async () => {
        blocked = true;
        generation++;
        clearTimer();
        pending = null;
        keepaliveWanted = false;
        await chain;
        try {
          const result = await run();
          generation++;
          clearTimer();
          pending = null;
          latest = null;
          keepaliveWanted = false;
          return result;
        } catch (error) {
          blocked = false;
          if (latest !== null) {
            pending = latest;
            clearTimer();
            timer = setTimeout(() => flush(), delayMs);
          }
          throw error;
        } finally {
          blocked = false;
        }
      });
      resetChain = task.catch(() => undefined);
      return task;
    },
  };
}

/** A travel destination as the UI knows it: the label is the place
 * itself, the detail is only where it sits (a street address, a
 * neighborhood, a borough). Arrival judges decks by the label alone —
 * "Brooklyn Bridge" whose detail mentions a park is still the bridge,
 * and a park whose detail mentions the bridge is still the park. */
export interface TravelDestination { label: string; detail?: string }

const NAME_ABBREV: Record<string, string> = {
  st: "street", ave: "avenue", av: "avenue", blvd: "boulevard", rd: "road",
  pl: "place", sq: "square", pkwy: "parkway", hwy: "highway", expy: "expressway",
  br: "bridge", sta: "station", ln: "lane", ct: "court", ter: "terrace",
  n: "north", s: "south", e: "east", w: "west",
};
function nameTokens(v: string): string[] {
  return v.toLowerCase().replace(/&/g, " and ").replace(/['\u2019]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean)
    .map((t) => NAME_ABBREV[t] ?? t);
}
/** Words that name somewhere at grade, whatever structure they borrow
 * their name from: a park, pier, plaza, station, building or street is
 * not the deck overhead. */
const GRADE_NOUNS = new Set([
  "park", "pier", "plaza", "square", "station", "terminal", "building",
  "hotel", "apartments", "apartment", "lofts", "residences", "residence",
  "condos", "condominiums", "houses", "house", "homes", "tower", "towers",
  "hall", "center", "centre", "market", "museum", "school", "hospital",
  "church", "cathedral", "theater", "theatre", "stadium", "arena",
  "library", "garden", "gardens", "playground", "beach", "cemetery",
  "zoo", "aquarium", "university", "college", "restaurant", "cafe",
  "store", "shop", "bank", "office", "offices", "ferry", "landing",
  "street", "avenue", "road", "boulevard", "drive", "lane", "place",
  "court", "terrace", "alley", "row",
]);
const WALKWAY_WORDS = new Set([
  "promenade", "walkway", "bicycle", "bike", "bikeway", "path", "footway",
  "cycleway", "pedestrian", "greenway", "walk", "esplanade", "boardwalk",
  "trail", "crossing",
]);

/** Does the label plainly name somewhere at grade — a park, station,
 * building or street, or a numbered address ("1 Hotel Brooklyn
 * Bridge", "526 Amsterdam Avenue")? Such a destination never uses an
 * elevated footway even as a fallback. A structure whose own name
 * carries one of these words ("Park Avenue Viaduct", "145th Street
 * Bridge") is still claimed by the deck branch first, which matches
 * the whole name; this only governs the generic landing after it. */
export function gradeDestination(label: string): boolean {
  return nameTokens(label).some((t) => GRADE_NOUNS.has(t) || /^\d+$/.test(t));
}

/** Does an elevated segment's name name the destination itself?
 *
 * The first version asked only that every word of the segment appear
 * somewhere in the destination, so "Brooklyn Bridge Park" and
 * "Williamsburg Bridge Park" matched their bridges and a typed park
 * search could land on the promenade. Identity is stricter than
 * overlap:
 *
 * - the segment's core name (walkway words and trailing level/side
 *   modifiers dropped: "Brooklyn Bridge Promenade", "George Washington
 *   Bridge South Walk", "Verrazzano-Narrows Bridge Upper Level") must
 *   appear in the label as one contiguous phrase. A mapped honorific
 *   the label omits is forgiven ("Ed Koch Queensboro Bridge" answers
 *   to "Queensboro Bridge"), and so is one the label adds;
 * - whatever follows the phrase may only be walkway, level, side or
 *   city words — "Promenade", "pedestrian walkway", "Upper Level",
 *   "Manhattan side". A following park, pier, plaza, station,
 *   apartments, market or any other head noun is a different place
 *   that borrowed the bridge's name, and lands at grade;
 * - whatever precedes it may not be a grade place, a house number, or
 *   a locative ("1 Hotel Brooklyn Bridge", "New York Marriott at the
 *   Brooklyn Bridge", "the park under the Williamsburg Bridge").
 *
 * So the bridge, its promenade and its walkway land on the deck, while
 * the parks, piers, plazas, stations, buildings and addresses under
 * or beside it — bridge name and all — never match it. */
export function deckDestinationMatches(destination: string, segmentName: string | null): boolean {
  const wanted = nameTokens(destination).filter((t) => t !== "the");
  const core = nameTokens(segmentName ?? "")
    .filter((t) => t !== "the" && !WALKWAY_WORDS.has(t));
  const trailing = new Set([
    "upper", "lower", "north", "south", "east", "west", "level", "deck",
    "span", "approach", "ramp", "entrance", "main",
  ]);
  while (core.length > 2 && trailing.has(core[core.length - 1] ?? "")) core.pop();
  if (core.length < 2 || wanted.length < 2) return false;
  // The head noun decides first: a label ending in park, plaza,
  // station, street or the like is that thing, even when a mapped
  // path carries its whole name ("Brooklyn Bridge Park Greenway" is
  // at grade in the tile, but the park must never claim a deck
  // through it). Structures keep their own heads: "Squibb Park
  // Bridge", "Park Avenue Viaduct", "145th Street Bridge".
  const head = [...wanted];
  const placeTail = new Set([
    "manhattan", "brooklyn", "queens", "bronx", "staten", "island",
    "new", "york", "ny", "nyc", "jersey", "nj", "fort", "lee", "river",
    "hudson", "harlem", "in", "of", "and", "side", "end",
  ]);
  while (head.length > 1 && placeTail.has(head[head.length - 1] ?? "")) head.pop();
  if (GRADE_NOUNS.has(head[head.length - 1] ?? "")) return false;
  const suffixOk = new Set([
    ...WALKWAY_WORDS, ...trailing, "side", "end", "and", "of", "in",
    "manhattan", "brooklyn", "queens", "bronx", "staten", "island",
    "new", "york", "ny", "nyc", "jersey", "nj", "fort", "lee", "river",
    "hudson", "harlem",
  ]);
  const locative = new Set([
    "at", "near", "under", "by", "beside", "opposite", "below", "above",
    "over", "of", "from", "to", "into", "across", "behind", "front",
  ]);
  // Full core first, then the core without a mapped honorific prefix.
  for (let drop = 0; drop <= core.length - 2; drop++) {
    const phrase = core.slice(drop);
    for (let i = 0; i + phrase.length <= wanted.length; i++) {
      if (!phrase.every((t, j) => wanted[i + j] === t)) continue;
      const prefix = wanted.slice(0, i);
      const suffix = wanted.slice(i + phrase.length);
      if (!suffix.every((t) => suffixOk.has(t))) continue;
      if (prefix.some((t) => GRADE_NOUNS.has(t) || /^\d/.test(t))) continue;
      // "... at / under / near the Brooklyn Bridge" names the thing
      // before the preposition, not the bridge.
      if (prefix.length > 1 && locative.has(prefix[prefix.length - 1] ?? "")) continue;
      return true;
    }
  }
  return false;
}

/** Is this mapped water a fountain basin, pool or reflecting pool —
 * ankle-deep water a person wades in — rather than open water they
 * swim and can drown in?
 *
 * The map does not say so cleanly. The Fountain of the Continents
 * around the Unisphere arrives as plain `natural=water`, 6,711 m2 of
 * it, well past the modeled basin rim, so the annulus between rim and
 * lawn was the harbor: swim energy draining in a fountain, in water
 * the park grass drew straight over. Bethesda, Washington Square,
 * Pulitzer and the memorial pools arrive the same way. So the kind
 * and tags decide where they exist, the mapped name where they do
 * not, and size only for the unnamed remainder:
 *
 * - a fountain or pool kind, a fountain / reflecting / memorial-pool
 *   name or tag, is shallow at any size;
 * - a named pool is shallow only when it is pool-sized — Central
 *   Park's Upper and Lower Pools are ponds, and ponds stay swimmable;
 * - an unnamed enclosed basin under 1,200 m2 is shallow, but a piece
 *   touching the tile edge is a clipped river or lake until proven
 *   otherwise, however small the clip left it.
 *
 * Rivers, the harbor, the Reservoir, Conservatory Water, Turtle Pond
 * and Industry Pond all stay open water. Pure and offline-tested
 * against the stored tiles, so tiles stored by older recipes are
 * repaired without a recipe bump. */
export function shallowWaterArea(
  area: { kind: string; name: string | null; sub?: string | null },
  areaM2: number,
  touchesTileEdge: boolean,
): boolean {
  if (area.kind === "fountain" || area.kind === "pool") return true;
  if (area.kind !== "water") return false;
  const name = (area.name ?? "").toLowerCase();
  const sub = (area.sub ?? "").toLowerCase();
  if (/fountain|reflecting|memorial.*pool|wading|splash/.test(name)) return true;
  if (/fountain|reflecting|basin|wading/.test(sub)) return true;
  if (/\bpool\b/.test(name) && areaM2 < 2000 && !touchesTileEdge) return true;
  if (!name && !touchesTileEdge && areaM2 < 1200 && sub !== "wetland") return true;
  return false;
}

/** Wall top for a building of `height` wearing `roofRise` of pitched
 * roof. The old floor of 3 m stood a 2 m shed's walls a metre above
 * its own roof cap; the wall now never passes the mapped height (a
 * building:part keeps its 6 cm of pride over the outline it details,
 * and the shared-wall pass still judges overlap by mapped height). */
export function wallHeight(height: number, roofRise: number, part: boolean): number {
  return Math.min(height, Math.max(3, height - roofRise)) + (part ? 0.06 : 0);
}

export interface StreetLineForStation {
  name: string | null;
  cls: string;
  bridge?: boolean;
  layer?: number;
  line: [number, number][];
  ys: number[];
}

/** Is a `building=train_station` outline a station below the streets
 * rather than a terminal standing between them?
 *
 * The first version of this rule also demanded an estimated height,
 * and that is exactly why the Nederlander stayed broken through two
 * fixes (2026-12-17, three screenshots): OpenStreetMap's underground
 * Times Square / Port Authority complex has no mapped height, but a
 * PLUTO tax-lot point for a 48-floor office tower stands inside the
 * buried outline, so enrichment dressed the subway as a 152.4 m,
 * not-estimated building. Its wall runs a metre in front of the
 * Nederlander photograph, every West 41st arrival candidate read as
 * "inside a building", and the player spawned in the gap beside the
 * Hampton with the theatre pill behind the wall.
 *
 * Geometry is the tell, and only public streets at grade may testify:
 * service drives, footways, highways and anything on a bridge or a
 * raised layer are excluded, so Grand Central — Park Avenue's
 * viaduct over it, Depew Place's service drive beside it — measures
 * zero crossed metres, as do Penn Station's three outlines and the
 * Port Authority Bus Terminal (live tiles, 2026-12-17). The buried
 * Times Square complex measures about 1,350 m of eight named streets
 * (West 40th through 44th, Broadway, Seventh, Eighth). An estimated
 * outline keeps the old 60 m line; a heighted one must be crossed by
 * at least three distinct streets for 250 m in total, which no
 * standing terminal can be — the streets would be through its hall. */
export function undergroundStationOutline(
  estimated: boolean,
  pts: [number, number][],
  roads: StreetLineForStation[],
): boolean {
  if (pts.length < 3) return false;
  const quiet = new Set([
    "footway", "cycleway", "path", "steps", "pedestrian", "service",
    "motorway", "motorway_link", "trunk", "trunk_link",
    "primary_link", "secondary_link", "tertiary_link", "runway", "taxiway",
  ]);
  const minX = Math.min(...pts.map((q) => q[0])), maxX = Math.max(...pts.map((q) => q[0]));
  const minZ = Math.min(...pts.map((q) => q[1])), maxZ = Math.max(...pts.map((q) => q[1]));
  const inside = (x: number, z: number) => {
    let hit = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i] ?? [0, 0], c = pts[j] ?? [0, 0];
      if ((a[1] > z) !== (c[1] > z) &&
          x < ((c[0] - a[0]) * (z - a[1])) / ((c[1] - a[1]) || 1e-9) + a[0]) hit = !hit;
    }
    return hit;
  };
  const crossed = new Map<string, number>();
  for (const road of roads) {
    if (!road.name || quiet.has(road.cls) || road.bridge || (road.layer ?? 0) > 0) continue;
    for (let k = 0; k + 1 < road.line.length; k++) {
      const a = road.line[k] as [number, number], c = road.line[k + 1] as [number, number];
      if (Math.max(road.ys[k] ?? 0, road.ys[k + 1] ?? 0) > 3) continue;
      if (Math.max(a[0], c[0]) < minX || Math.min(a[0], c[0]) > maxX ||
          Math.max(a[1], c[1]) < minZ || Math.min(a[1], c[1]) > maxZ) continue;
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const steps = Math.max(1, Math.ceil(len / 4));
      for (let t = 0; t < steps; t++) {
        const x = a[0] + ((c[0] - a[0]) * (t + 0.5)) / steps;
        const z = a[1] + ((c[1] - a[1]) * (t + 0.5)) / steps;
        if (inside(x, z)) crossed.set(road.name, (crossed.get(road.name) ?? 0) + len / steps);
      }
    }
  }
  const streets = [...crossed.values()];
  const total = streets.reduce((n, v) => n + v, 0);
  if (estimated) return total > 60;
  return streets.filter((v) => v >= 20).length >= 3 && total > 250;
}

/** Which water this is, the distinction swimming-on-grass turned on
 * (Roosevelt Island, Prospect Park, 2026-12-18).
 *
 * Two different failures shared one heuristic ("smaller polygon wins",
 * judged on tile-clipped pieces): a broad river relation — often an
 * open shoreline closed by an invented chord — flooded drawn island
 * land, lawns and streets; and a park polygon (its lake hole lost in
 * the tile recipe) drew grass straight over its own lake, which then
 * swam. Identity, not clipped size, decides:
 *
 * - "inland": a lake, pond, reservoir or basin by tag or name, or a
 *   modest enclosed body that touches no tile edge. It draws ABOVE the
 *   park grass around it and wins over dry polygons and land cells —
 *   visible water, honestly swimmable.
 * - "open": rivers, bays, the harbor, channels, and any large or
 *   edge-clipped unnamed body. It draws below land, and every drawn
 *   dry surface (land cell, lawn, plaza, street, island) wins over it:
 *   nobody swims on ground they can see. Unclaimed ground is still
 *   water by default, so the harbor needs no polygon to be wet.
 * - "wetland": marsh is ground you slog through, not the harbor. */
export function waterClass(
  area: { kind: string; name: string | null; sub?: string | null },
  areaM2: number,
  touchesTileEdge: boolean,
): "inland" | "open" | "wetland" | null {
  if (area.kind !== "water") return null;
  const name = (area.name ?? "").toLowerCase();
  const sub = (area.sub ?? "").toLowerCase();
  if (sub === "wetland" || /\bmarsh\b|wetland|swamp/.test(name)) return "wetland";
  if (/river|bay|harbor|harbour|channel|creek|inlet|sound|ocean|sea|strait|kill|canal|slip|basin$/.test(sub) &&
      !/lake|pond|reservoir/.test(name)) {
    // A named lake tagged oddly stays a lake; a river stays open even
    // where a tile clip left a small piece of it.
    if (sub !== "basin") return "open";
  }
  if (/^(lake|pond|reservoir|lagoon)$/.test(sub)) return "inland";
  if (/\blake\b|\bpond\b|reservoir|conservatory water|\blagoon\b/.test(name)) return "inland";
  // Whole words only: "Riverbank State Park Pool",
  // "Bayard Fountain" and "Soundview Basin" are small enclosed water,
  // not the river, bay or sound they are named for.
  if (/\b(river|bay|harbou?r|channel|creek|inlet|sound|atlantic|narrows|kill|canal)\b/.test(name)) return "open";
  if (!touchesTileEdge && areaM2 < 260_000) return "inland";
  return "open";
}

/** An addressed wall can fail the generic street test when a mapped lane
 * count draws an avenue narrower than its building line. It remains a
 * frontage only when the address names that road, the road is within a
 * plausible building-line distance, and it lies straight out of the wall
 * rather than sideways past a rear or side wall. */
export function addressedFrontageEligible(
  addressPenalty: number, roadDist: number, roadOut: number,
): boolean {
  return addressPenalty < 0 && roadDist <= 30 && roadOut > 2;
}
