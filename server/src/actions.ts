// Real World: New York City — the city itself is the level.
//
// The world is pulled from OpenStreetMap (the OSM API, with Overpass as
// fallback — same live database), transformed server-side into compact local
// meters, and stored as one snapshot per tile. The daily refresh re-pulls
// every stale tile, so when a store closes or a building changes in the real
// city, the game follows.
//
// The city is a grid, not a map: 600 m tiles in one shared meter space
// anchored at Times Square, each fetched, cached and refreshed on its own.
// The client streams tiles in around the player and drops the far ones, so
// growing from the first Midtown slice to all five boroughs — and
// eventually anywhere OpenStreetMap is good — is a matter of widening the region below,
// not a rewrite. A tile owns what stands in its core (buildings by centroid,
// props by position, parks clipped to the border) and carries its roads a
// margin past the border, so streets, sidewalks and traffic run across seams
// instead of stopping at them. A mapped place with a host building belongs
// to that building's tile, even when its point falls across a seam: the
// building, its tenants, their fronts and their doors are one unit.

import {
defineAction,
refreshData,
refreshStatus,
refreshStatusSchema,
z,
type ActionsModule,
type Ctx,
} from "./runtime";
import { asc, eq, gte, sql } from "drizzle-orm";
import {
assembleRings,
coerceProgress,
createFeedCache,
createSerialCache,
createPullSlot,
createSingleFlight,
openDryRingKeepsCore,
osmLevels,
rescueSections,
ringIsOpen,
sanitizeElements,
sanitizeLiveCity,
seamHostFor,
withTimeout,
type LatLon,
USER_AGENT,
type RawElement,
type FetchFn,
type RescueSchema,
} from "./guards";
import { knownPlace, nearestKnownPlaces, type KnownPlace } from "./places";
import * as schema from "./schema";
import { getLiveCityData, lookupSanitation } from "./live";
import { getBuildingRecord } from "./building";
import { loadOverture, OVERTURE_RELEASE, type OvertureTiles } from "./overture";
import { enrichWithCommons, parseWikiTags, type CommonsEvidence, type WikiTags } from "./commons";
import {
  fetchFispFilings, fispAddressKey, fispLotKey, parseBbl,
  type FispLotRef, type FispRecord,
} from "./fisp";
import {
  fetchEnergyGrades, fetchLandmarkSites, fetchLotWorks, normalizeBbl,
  type EnergyGrade, type LandmarkSite, type LotWorks,
} from "./lotData";
import { rideQuote } from "./rides";
import {
  cacheTilePayload, cachedTilePayload, dropTileAnswer, tileAnswerGeneration,
} from "./tileAnswers";
import {
  enrichPlacesWithVenueSources, fetchDcwpBusinesses, fetchSlaLicenses,
  fetchWikidataInstances,
} from "./venueSources";
import {
  REPORT_LIMITS, REPORT_RATE, placeReportsCsv, reportDecision,
  sanitizeReport, type StoredPlaceReport,
} from "./placeReports";

const WORLD_REFRESH = "world";

/** The tile grid. game.ts carries the same numbers; the two must agree. */
const ORIGIN = { lat: 40.758, lon: -73.9855 };
const TILE_SIZE = 600;
/** Grid lines sit half a tile off the origin, so Times Square is the middle
 * of its tile instead of a seam. */
const TILE_OFFSET = -300;
/** Roads are carried this far past a tile's border for logic and routes.
 * 190 m, not 80: bridge and viaduct elevation is solved per tile from the
 * deck down to the at-grade intersections that anchor it, and a landing
 * just past a seam must be visible to both tiles or the two halves of a
 * deck disagree about how high they are where they meet. */
const TILE_MARGIN = 190;
/** The OSM API request box reaches much farther than the tile keeps.
 * /map returns a way only when at least one of its nodes is inside the
 * box, and bridge decks are mapped as kilometre-long two-node segments:
 * the Brooklyn Bridge roadways are single 1,054 m and 937 m segments,
 * Queensboro 1,134 m, Throgs Neck 1,088 m, Rikers Island Bridge
 * 1,294 m (the longest found in a 2026-12-17 audit of every crossing,
 * airport and elevated corridor). A 190 m margin box can be crossed
 * corner to corner by such a segment with both nodes outside, so the
 * middle Brooklyn tile simply had no highway in its payload and the
 * deck stopped in mid-air on both sides. A 520 m halo guarantees any
 * segment under about 1.47 km that crosses the 600 m core has a node
 * in the box. Ownership is unchanged: the transform still drops every
 * element whose bounds miss core+190 m and clips roads to that margin,
 * so seam ownership, hosts and drawing see exactly the old tile, only
 * complete. Dense halo boxes past the API's 50,000-node cap are split
 * into quadrants and merged before conversion (see fetchOsmApi). */
const TILE_FETCH_HALO = 520;
/** This stage's region: all five boroughs plus Fort Lee across the George
 * Washington Bridge — 3,744 possible 600 m tiles, fetched live only when
 * somebody actually goes there. Coverage is tile-rows of spans
 * ([tz, [[minTx, maxTx], ...]]) because New York is islands, bays and a
 * mainland, not a rectangle. Rows were derived from OpenStreetMap's New
 * York City boundary (relation 175905) and Fort Lee boundary (relation
 * 170618), via Nominatim, with a 220 m margin so shorelines, piers,
 * bridge landings and the first streets past a border are real too. */
const REGION_ROWS: [number, [number, number][]][] = [[-30,[[9,11]]],[-29,[[9,14],[18,19]]],[-28,[[8,16],[18,20]]],[-27,[[8,21]]],[-26,[[8,22]]],[-25,[[7,25]]],[-24,[[7,28]]],[-23,[[6,31]]],[-22,[[6,34]]],[-21,[[1,3],[6,34]]],[-20,[[1,34]]],[-19,[[0,33]]],[-18,[[-1,33]]],[-17,[[-1,33]]],[-16,[[-1,32]]],[-15,[[-1,32]]],[-14,[[-1,31]]],[-13,[[0,30]]],[-12,[[2,29]]],[-11,[[1,29]]],[-10,[[1,30]]],[-9,[[0,31]]],[-8,[[0,31]]],[-7,[[-1,32]]],[-6,[[-1,33]]],[-5,[[-2,34]]],[-4,[[-3,35]]],[-3,[[-3,36]]],[-2,[[-4,38]]],[-1,[[-4,39]]],[0,[[-5,40]]],[1,[[-5,40]]],[2,[[-5,40]]],[3,[[-5,40]]],[4,[[-5,40]]],[5,[[-5,40]]],[6,[[-6,40]]],[7,[[-6,37]]],[8,[[-6,37]]],[9,[[-6,37]]],[10,[[-8,37]]],[11,[[-8,37]]],[12,[[-9,37]]],[13,[[-9,37]]],[14,[[-8,37]]],[15,[[-8,37]]],[16,[[-9,37]]],[17,[[-9,37]]],[18,[[-10,37]]],[19,[[-15,37]]],[20,[[-29,-26],[-19,37]]],[21,[[-30,35]]],[22,[[-30,35]]],[23,[[-31,35]]],[24,[[-31,34]]],[25,[[-31,32]]],[26,[[-31,32]]],[27,[[-31,34]]],[28,[[-31,35]]],[29,[[-31,35]]],[30,[[-31,35]]],[31,[[-32,35]]],[32,[[-32,33]]],[33,[[-32,33]]],[34,[[-32,33]]],[35,[[-32,33]]],[36,[[-33,33]]],[37,[[-36,33]]],[38,[[-37,33]]],[39,[[-38,32]]],[40,[[-38,32]]],[41,[[-38,32]]],[42,[[-37,32]]],[43,[[-37,25]]],[44,[[-38,23]]],[45,[[-39,21]]],[46,[[-39,-2],[2,19]]],[47,[[-39,-7],[5,16]]],[48,[[-39,-11],[7,13]]],[49,[[-39,-15],[9,13]]],[50,[[-38,-20],[11,12]]],[51,[[-38,-24]]],[52,[[-36,-29]]],[53,[[-34,-33]]]];
function regionTiles(): { tx: number; tz: number }[] {
  const out: { tx: number; tz: number }[] = [];
  for (const [tz, spans] of REGION_ROWS) {
    for (const [minTx, maxTx] of spans) {
      for (let tx = minTx; tx <= maxTx; tx++) out.push({ tx, tz });
    }
  }
  return out;
}
/** Payload recipe version. A stored tile from an older recipe (no
 * motorways, bridge decks or house massing) is re-pulled on next approach
 * instead of quietly keeping the old city. Version 3: the wider road
 * margin elevation needs, bridge pylons no longer extruded as office
 * buildings across their own decks, pier/boardwalk ways at grade, and the
 * unnamed footway connectors that land bridge walkways. */
const TILE_VERSION = 29; // v29 re-pull: a building=roof multipolygon no longer swallows the real building mapped as its inner member (Fulton Market Building / IPIC Theaters host deleted from every Seaport tile, audit 2026-12-27); roofRelationSparesMember in both fetch paths. v28 re-pull: park barriers/gates actually arrive — v27 asked only the Overpass fallback for barrier ways, while the primary OSM API pull filtered them out, so every stored v27 tile carried barriers: [] and Central Park had no wall on either side (owner playtest 2026-12-26, measured: 73/73 v27 tiles osm-api, zero barriers); fetchOsmApi now keeps barrier ways and gate/entrance nodes, relation-member barrier ways survive, and area+barrier ways emit both. v27 re-pull: mapped park barriers (barrier=wall/fence/hedge/retaining_wall) and gates/named entrances ride the tile for the reusable park-enclosure feature (Central Park's perimeter wall with its named gates, Prospect Park and every mapped park alike); v26 re-pull: venue identity evidence rides the tile (brand:wikidata/wikidata traits, Overture match score, PLUTO land use/class/BBL on places, NY SLA liquor-license class, DCWP business category, Wikidata instance-of — each merged only above the explicit match score, weak links discarded); v25 re-pull: named buildings mapped only by building=* (school, hotel, retail, civic) ship as enterable places, and a part's recorded colour/material reaches its outline (875 Third's black tower part); v24 re-pull so no degraded v23 tile (a FISP/PLUTO feed that failed mid-pull) keeps dressing 1980s glass from the old tables; v23 lot record joined by BBL: LL84 energy grade (the posted LL33 letter), permitted sidewalk shed/scaffold standing today, LPC individual landmark name; v22 FISP facade filings joined by tax lot (the wall materials the city's inspectors recorded, over six stories); v21 opening_hours arrives whole (a 64-character trait cut French Roast to "22:0" and dropped later rules citywide); v20 aerodrome/apron/industrial/terminal ground areas claim their land (JFK, St. George read as harbor); v19 an open dry ring whose closing chord misses the tile core keeps its ground (a big park relation's mid-park tiles), open water still drops whole; v18 Commons evidence as traits only, no photograph ever mapped onto a facade
/** Where the player steps in: the Broadway pedestrian plaza. */
const SPAWN = { lat: 40.7587, lon: -73.98535 };
const SPAWN_TILE = { tx: 0, tz: 0 };

interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function tileBounds(tx: number, tz: number): Bounds {
  return {
    minX: TILE_OFFSET + tx * TILE_SIZE,
    maxX: TILE_OFFSET + (tx + 1) * TILE_SIZE,
    minZ: TILE_OFFSET + tz * TILE_SIZE,
    maxZ: TILE_OFFSET + (tz + 1) * TILE_SIZE,
  };
}
function tileId(tx: number, tz: number): string {
  return `tile:${tx},${tz}`;
}
function inRegion(tx: number, tz: number): boolean {
  const row = REGION_ROWS.find(([r]) => r === tz);
  return !!row && row[1].some(([a, b]) => tx >= a && tx <= b);
}

const tileSchema = z.object({
  areaId: z.string(),
  tx: z.number(),
  tz: z.number(),
  /** Compact JSON payload; the client parses it into geometry. */
  payload: z.string(),
  source: z.string(),
  osmTimestamp: z.string().nullable(),
  fetchedAt: z.string(),
});

const worldResponse = z.object({
  world: tileSchema.nullable(),
  discoveries: z.array(z.string()),
  status: refreshStatusSchema,
});


const progressSchema = z.object({
  health: z.number().min(0).max(100),
  lives: z.number().int().min(0).max(9),
  score: z.number().int().min(0).max(100000000),
  cash: z.number().int().min(0).max(1000000),
  wanted: z.number().min(0).max(5),
  achievements: z.array(z.string().max(120)).max(200),
  unlocks: z.array(z.string().max(120)).max(200),
  inventory: z.record(z.string().max(60), z.number().int().min(0).max(999)),
  heldItem: z.string().max(60).nullable(),
  stats: z.record(z.string().max(60), z.number().min(0).max(100000000)),
  // The city remembers you: one small record per person or counter who
  // has reason to. Optional so progress saved before this stage loads.
  memory: z.record(z.string().max(160), z.object({
    name: z.string().max(120), kind: z.string().max(40),
    affinity: z.number().min(-12).max(12), visits: z.number().int().min(0).max(100000),
    last: z.string().max(30), note: z.string().max(200),
  })).optional(),
  // Neighborhood passport: hood name -> the New York date first stamped.
  passport: z.record(z.string().max(80), z.string().max(30)).optional(),
  // Ghost races: route key -> best seconds and the run itself, flat x,z
  // sampled about twice a second, capped so progress stays small.
  ghosts: z.record(z.string().max(160), z.object({
    seconds: z.number().min(0).max(7200),
    path: z.array(z.number()).max(1600),
  })).optional(),
  // Who he is (2026-12-24): the editable name over his head, the
  // subtle marker toggle, what is in his fridge, and which mapped
  // building near spawn is his home. All optional so progress saved
  // before Fred had a name loads as Fred, marker on, fridge empty.
  name: z.string().max(24).optional(),
  marker: z.boolean().optional(),
  fridge: z.record(z.string().max(60), z.number().int().min(0).max(24)).optional(),
  homeBuildingId: z.number().int().optional(),
});
/** Monotonic reset fence, in its own row so deleting progress never
 * erases it (cross-tab race). */
async function progressEpoch(ctx: Ctx): Promise<number> {
  const db = ctx.db<typeof schema>();
  const [row] = await db.select().from(schema.playerProgress)
    .where(eq(schema.playerProgress.id, `${ctx.playerId}-epoch`));
  let n = 0;
  try { n = row ? Number(JSON.parse(row.payload)) : 0; } catch { n = 0; }
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}
/** One reset, serialized, with its epoch allocated by the database.
 * Reading the epoch and incrementing it in application code let two
 * overlapping resets both commit N+1; a delayed save carrying the
 * first reset's epoch then satisfied the save fence after the second
 * reset and resurrected the old game. The increment is a single
 * upsert that returns the value it committed, so every reset owns a
 * distinct epoch, and the in-process chain keeps the deletes from
 * interleaving with another reset's. Per player, like the progress
 * and discoveries it fences: on the public URL one visitor's reset
 * must never wipe another's game. */
let resetChain: Promise<unknown> = Promise.resolve();
export function resetProgress(ctx: Ctx): Promise<number> {
  const run = resetChain.then(async () => {
    const db = ctx.db<typeof schema>();
    const epochId = `${ctx.playerId}-epoch`;
    const row = await db.get(sql`INSERT INTO player_progress (id, payload, updated_at)
      VALUES (${epochId}, ${"1"}, ${Date.now()})
      ON CONFLICT(id) DO UPDATE SET
        payload = CAST(CAST(player_progress.payload AS INTEGER) + 1 AS TEXT),
        updated_at = excluded.updated_at
      RETURNING CAST(payload AS INTEGER) AS epoch`) as { epoch: number } | undefined;
    const epoch = row?.epoch ?? (await progressEpoch(ctx));
    db.transaction((tx) => {
      tx.delete(schema.playerProgress).where(eq(schema.playerProgress.id, ctx.playerId)).run();
      tx.delete(schema.discoveries).where(eq(schema.discoveries.playerId, ctx.playerId)).run();
    });
    return epoch;
  });
  resetChain = run.catch(() => undefined);
  return run;
}
const defaultProgress = () => ({
  health: 100, lives: 3, score: 0, cash: 80, wanted: 0,
  achievements: [] as string[], unlocks: [] as string[],
  inventory: {} as Record<string, number>, heldItem: null as string | null,
  stats: {} as Record<string, number>,
  name: "Fred", marker: true,
  fridge: {} as Record<string, number>,
});
const sanitationSchema = z.object({ district: z.string().nullable(), section: z.string().nullable(), schedule: z.string().nullable(), refuse: z.string().nullable(), recycling: z.string().nullable(), organics: z.string().nullable(), bulk: z.string().nullable() }).nullable();
const liveCitySchema = z.object({
  fetchedAt: z.string(),
  weather: z.object({
    description: z.string(), temperature: z.number().nullable(), unit: z.string(),
    airQualityIndex: z.number().nullable(), airQualityDescription: z.string().nullable(),
    sunrise: z.string().nullable(), sunset: z.string().nullable(), alerts: z.array(z.string()),
  }).nullable(),
  tide: z.object({ feet: z.number(), observedAt: z.string(), station: z.string() }).nullable(),
  citibike: z.array(z.object({
    name: z.string(), bikes: z.number(), ebikes: z.number(), docks: z.number(),
    renting: z.boolean(), returning: z.boolean(),
  })),
  citibikeAsOf: z.string().nullable(),
  construction: z.array(z.object({
    street: z.string(), from: z.string().nullable(), to: z.string().nullable(),
    purpose: z.string().nullable(), starts: z.string().nullable(), ends: z.string().nullable(),
    lines: z.array(z.array(z.tuple([z.number(), z.number()]))),
  })),
  events: z.array(z.object({
    name: z.string(), type: z.string(), location: z.string(),
    starts: z.string(), ends: z.string(), closure: z.string().nullable(),
  })),
  filmShoots: z.array(z.object({
    category: z.string(), location: z.string(), starts: z.string(), ends: z.string(),
  })),
  sports: z.array(z.object({
    title: z.string(), summary: z.string(), status: z.string().nullable(), startsAt: z.string().nullable(),
  })),
  transitAlerts: z.array(z.object({
    mode: z.enum(["subway", "bus"]), routes: z.array(z.string()), headline: z.string(),
  })),
  nearby: z.object({
    rats: z.object({ inspections: z.number(), active: z.number(),
      points: z.array(z.object({ x: z.number(), z: z.number(), activity: z.number(), date: z.string() })) }).nullable(),
    calls311: z.object({ total: z.number(), noise: z.number(), rodent: z.number(),
      top: z.array(z.object({ type: z.string(), count: z.number() })),
      recent: z.array(z.object({ type: z.string(), descriptor: z.string().nullable(),
        address: z.string().nullable(), date: z.string(), status: z.string().nullable() })) }).nullable(),
    foodGrades: z.array(z.object({ name: z.string(), grade: z.string(), score: z.number().nullable(),
      cuisine: z.string().nullable(), date: z.string(), x: z.number(), z: z.number(),
      address: z.string().nullable(), bbl: z.string().nullable() })),
    trees: z.object({ count: z.number(),
      top: z.array(z.object({ name: z.string(), count: z.number() })),
      points: z.array(z.object({ x: z.number(), z: z.number(), dbh: z.number() })) }).nullable(),
    trafficSpeeds: z.object({ asOf: z.string().nullable(), averageMph: z.number(),
      links: z.array(z.object({ name: z.string(), speed: z.number() })) }).nullable(),
    collisions: z.object({ days: z.number(), crashes: z.number(), injured: z.number(),
      killed: z.number(), latest: z.string().nullable() }).nullable(),
    counter: z.object({ name: z.string(), modes: z.string().nullable(), distM: z.number(),
      at: z.string().nullable(),
      latest: z.array(z.object({ mode: z.string(), direction: z.string().nullable(), count: z.number() })) }).nullable(),
    harbor: z.object({ station: z.string().nullable(), date: z.string(),
      temperatureC: z.number().nullable(), dissolvedOxygen: z.number().nullable(),
      salinity: z.number().nullable() }).nullable(),
    ferryRidership: z.object({ date: z.string(), whitehall: z.number().nullable(),
      stGeorge: z.number().nullable() }).nullable(),
    meters: z.object({ count: z.number(), active: z.number() }).nullable(),
    cityAtWork: z.object({ fiscalYear: z.number(), people: z.number(),
      agencies: z.array(z.object({ name: z.string(), people: z.number(), regularHours: z.number(), overtimeHours: z.number() })),
      titles: z.array(z.object({ title: z.string(), people: z.number(), avgSalary: z.number().nullable() })) }).nullable(),
    floodNet: z.array(z.object({ sensor: z.string(), started: z.string().nullable(), maxInches: z.number().nullable(), minutes: z.number().nullable() })),
    pavement: z.object({ segments: z.number(), average: z.number(),
      worst: z.array(z.object({ street: z.string(), rating: z.number(), inspection: z.string().nullable() })) }).nullable(),
    resurfacing: z.array(z.object({ date: z.string(), street: z.string(), from: z.string().nullable(), to: z.string().nullable(), work: z.string().nullable(), shift: z.string().nullable(), distM: z.number() })),
    linkNyc: z.object({ count: z.number(), generatedOn: z.string().nullable(),
      points: z.array(z.object({ x: z.number(), z: z.number(), wifi: z.string().nullable(), status: z.string().nullable() })) }).nullable(),
    markets: z.array(z.object({ name: z.string(), days: z.string().nullable(), hours: z.string().nullable(), x: z.number(), z: z.number(), distM: z.number() })),
    gardens: z.object({ count: z.number(), nearest: z.array(z.object({ name: z.string(), status: z.string().nullable(), x: z.number(), z: z.number(), distM: z.number() })) }).nullable(),
    diningOut: z.object({ count: z.number(), roadway: z.number(), sidewalk: z.number(),
      nearest: z.array(z.object({ name: z.string().nullable(), street: z.string().nullable(), licenseType: z.string().nullable(), expires: z.string().nullable(), x: z.number(), z: z.number(), distM: z.number() })) }).nullable(),
    storefronts: z.object({ year: z.number().nullable(), reported: z.number(), vacant: z.number() }).nullable(),
    restrooms: z.array(z.object({ name: z.string(), open: z.string().nullable(), hours: z.string().nullable(), x: z.number(), z: z.number(), distM: z.number() })),
    pops: z.object({ count: z.number(), nearest: z.array(z.object({ name: z.string(), type: z.string().nullable(), hours: z.string().nullable(), x: z.number(), z: z.number(), distM: z.number() })) }).nullable(),
    litterBaskets: z.object({ count: z.number() }).nullable(),
    beach: z.array(z.object({ beach: z.string(), date: z.string(), enterococci: z.number().nullable(), units: z.string().nullable() })),
    facilities: z.object({ count: z.number(), groups: z.array(z.object({ name: z.string(), count: z.number() })),
      nearest: z.array(z.object({ name: z.string(), group: z.string().nullable(), distM: z.number() })) }).nullable(),
    openStreets: z.object({ current: z.array(z.object({ street: z.string(), from: z.string().nullable(), to: z.string().nullable(), organizer: z.string().nullable(), days: z.string().nullable(), review: z.string().nullable(), starts: z.string().nullable(), ends: z.string().nullable(), hours: z.array(z.tuple([z.string(), z.string()]).nullable()), points: z.array(z.tuple([z.number(), z.number()])), distM: z.number() })), latestEnd: z.string().nullable() }).nullable(),
    publicArt: z.object({ count: z.number(), nearest: z.array(z.object({ title: z.string(), type: z.string().nullable(), year: z.number().nullable(), place: z.string().nullable(), x: z.number(), z: z.number(), distM: z.number() })) }).nullable(),
    monuments: z.object({ count: z.number(), nearest: z.array(z.object({ name: z.string(), park: z.string().nullable(), year: z.number().nullable(), materials: z.string().nullable(), x: z.number(), z: z.number(), distM: z.number() })) }).nullable(),
    drinkingFountains: z.object({ count: z.number(), nearest: z.array(z.object({ park: z.string().nullable(), position: z.string().nullable(), x: z.number(), z: z.number(), distM: z.number() })) }).nullable(),
    busShelters: z.object({ count: z.number(), nearest: z.array(z.object({ street: z.string().nullable(), cross: z.string().nullable(), corner: z.string().nullable(), busStopId: z.string().nullable(), routes: z.string().nullable(), shelters: z.number().nullable(), shelterInService: z.boolean().nullable(), bench: z.boolean().nullable(), leaningBar: z.boolean().nullable(), x: z.number(), z: z.number(), distM: z.number() })) }).nullable(),
    hydrants: z.object({ count: z.number(), nearest: z.array(z.object({ unitId: z.string().nullable(), x: z.number(), z: z.number(), distM: z.number() })) }).nullable(),
    bikeRoutes: z.object({ count: z.number(), nearest: z.array(z.object({ street: z.string().nullable(), from: z.string().nullable(), to: z.string().nullable(), facilityClass: z.string().nullable(), direction: z.string().nullable(), lanes: z.number().nullable(), points: z.array(z.tuple([z.number(), z.number()])), distM: z.number() })) }).nullable(),
    coolingTowers: z.object({ count: z.number(), nearest: z.array(z.object({ bin: z.string().nullable(), status: z.string().nullable(), x: z.number(), z: z.number(), widthM: z.number(), depthM: z.number(), distM: z.number() })) }).nullable(),
    schools: z.array(z.object({
      code: z.string(), name: z.string(), type: z.string().nullable(), category: z.string().nullable(),
      grades: z.string().nullable(), building: z.string().nullable(), address: z.string().nullable(),
      x: z.number(), z: z.number(), enrollment: z.number().nullable(), capacity: z.number().nullable(),
      utilization: z.number().nullable(), buildingEnrollment: z.number().nullable(),
      buildingCapacity: z.number().nullable(), enrollmentAsOf: z.string().nullable(),
      roomsAsOf: z.string().nullable(),
      rooms: z.object({ total: z.number(), classrooms: z.number(), science: z.number(), art: z.number(),
        music: z.number(), computer: z.number(), library: z.number(), gym: z.number(),
        auditorium: z.number(), cafeteria: z.number(), nurse: z.number(), guidance: z.number(),
        early: z.number(), culinary: z.number(), shop: z.number(), dance: z.number() }).nullable(),
    })),
    dogRuns: z.object({ count: z.number(), nearest: z.array(z.object({ name: z.string(), detail: z.string().nullable(), x: z.number(), z: z.number(), widthM: z.number(), depthM: z.number(), distM: z.number() })) }).nullable(),
    skateparks: z.object({ count: z.number(), nearest: z.array(z.object({ name: z.string(), detail: z.string().nullable(), x: z.number(), z: z.number(), widthM: z.number(), depthM: z.number(), distM: z.number() })) }).nullable(),
    pools: z.object({ count: z.number(), nearest: z.array(z.object({ name: z.string(), detail: z.string().nullable(), x: z.number(), z: z.number(), widthM: z.number(), depthM: z.number(), distM: z.number() })) }).nullable(),
    playgrounds: z.object({ count: z.number(), nearest: z.array(z.object({ name: z.string(), detail: z.string().nullable(), x: z.number(), z: z.number(), widthM: z.number(), depthM: z.number(), distM: z.number() })) }).nullable(),
    sanitation: sanitationSchema,
  }),
  holiday: z.string().nullable(),
  season: z.string(),
});
const buildingRecordSchema = z.object({
  found: z.boolean(),
  address: z.string().nullable(), bbl: z.string().nullable(),
  borough: z.string().nullable(), zip: z.string().nullable(),
  buildingClass: z.string().nullable(), classLabel: z.string().nullable(), landUse: z.string().nullable(),
  floors: z.number().nullable(), unitsResidential: z.number().nullable(),
  unitsTotal: z.number().nullable(), yearBuilt: z.number().nullable(),
  yearAltered: z.number().nullable(), buildingAreaSqFt: z.number().nullable(),
  residentialAreaSqFt: z.number().nullable(), lotAreaSqFt: z.number().nullable(),
  condoNumber: z.number().nullable(), historicDistrict: z.string().nullable(),
  landmark: z.string().nullable(), lotDistanceM: z.number().nullable(),
  buildingsOnLot: z.number().nullable(), retailAreaSqFt: z.number().nullable(),
  garageAreaSqFt: z.number().nullable(), buildingFrontFt: z.number().nullable(),
  buildingDepthFt: z.number().nullable(), basementCode: z.string().nullable(),
  complexLot: z.boolean(),
  hpd: z.object({
    registered: z.boolean(), lastRegistration: z.string().nullable(),
    registrationEnds: z.string().nullable(),
  }).nullable(),
  hpdBuilding: z.object({
    dobClass: z.string().nullable(), legalStories: z.number().nullable(),
    legalClassA: z.number().nullable(), legalClassB: z.number().nullable(),
    buildings: z.number(),
  }).nullable(),
  facade: z.object({
    materials: z.string(), wall: z.string().nullable(), summary: z.string(),
    cycle: z.number().nullable(), bin: z.string().nullable(),
  }).nullable(),
  energy: z.object({
    grade: z.enum(["A", "B", "C", "D"]), score: z.number(), year: z.number(),
  }).nullable(),
  shed: z.boolean(),
  scaffold: z.boolean(),
  landmarkSite: z.object({
    name: z.string(), type: z.string().nullable(), designated: z.number().nullable(),
  }).nullable(),
  photo: z.object({
    dataUri: z.string(), title: z.string(), artist: z.string().nullable(),
    license: z.string().nullable(), pageUrl: z.string(),
  }).nullable(),
  footprint: z.object({
    bin: z.string().nullable(), name: z.string().nullable(),
    roofHeightFt: z.number().nullable(), constructionYear: z.number().nullable(),
    baseBbl: z.string().nullable(), mapplutoBbl: z.string().nullable(),
  }).nullable(),
  elevators: z.object({
    active: z.number(), escalators: z.number(), lifts: z.number(),
    latestInspection: z.string().nullable(),
  }).nullable(),
  boilers: z.object({
    filed: z.number(), pressureType: z.string().nullable(),
    latestInspection: z.string().nullable(),
  }).nullable(),
  coolingTowers: z.object({
    registeredSystems: z.number(), activeEquipment: z.number(),
    planimetric: z.number(),
  }).nullable(),
  dob: z.array(z.object({ work: z.string(), jobType: z.string().nullable(), issued: z.string().nullable() })),
  acris: z.array(z.object({ document: z.string(), recorded: z.string().nullable(), amount: z.number().nullable() })),
  sources: z.array(z.string()),
});

export const Actions = {
  getWorld: defineAction({
    description:
      "Returns the Times Square tile of the streamed OpenStreetMap world (fetching it live the first time), the landmarks found so far, and the map-data refresh status.",
    request: z.object({}),
    response: worldResponse,
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      // Three independent reads, one wait: on a free shared-CPU host
      // the serial chain taxed every cold open for no ordering the
      // answer needs. Only the landmark column is ever read.
      const [tile, found, status] = await Promise.all([
        ensureTile(ctx, SPAWN_TILE.tx, SPAWN_TILE.tz).catch(() => null),
        db.select({ landmark: schema.discoveries.landmark }).from(schema.discoveries)
          .where(eq(schema.discoveries.playerId, ctx.playerId)),
        refreshStatus(ctx, WORLD_REFRESH),
      ]);
      return {
        world: tile,
        discoveries: found.map((d) => d.landmark),
        status,
      };
    },
  }),

  getTile: defineAction({
    description:
      "Returns one 600 m tile of the streamed city by grid coordinate, from the stored OpenStreetMap snapshot or fetched live and cached the first time it is walked toward; null outside the current region. With staleOk, a stored tile from a recent recipe answers at once while the current recipe re-pulls behind it (neighbour streets and the minimap); without it, a stale tile re-pulls before answering (the ground a teleport lands on).",
    request: z.object({
      tx: z.number().int().min(-70).max(70),
      tz: z.number().int().min(-70).max(70),
      staleOk: z.boolean().optional(),
    }),
    response: z.object({ tile: tileSchema.nullable() }),
    async handler(ctx, args) {
      // Null means one thing only: outside the mapped region. A failed
      // pull throws, so the client can tell a hole in geography from a
      // transient upstream and back off instead of retrying flat-out.
      if (!inRegion(args.tx, args.tz)) return { tile: null };
      return { tile: await ensureTile(ctx, args.tx, args.tz, {}, { staleOk: args.staleOk === true }) };
    },
  }),

  refreshWorld: defineAction({
    description:
      "Re-pulls live OpenStreetMap data and replaces the stored snapshots: only the tile at tx,tz plus its immediate neighbors when a center is given (the manual in-game re-pull), otherwise the oldest stored tiles in a bounded daily rotation (unvisited tiles are always fetched live on approach); a tile whose pull fails keeps its previous snapshot and is reported.",
    // Both coordinates or neither, in the schema: a lone tx or tz
    // used to read as no centre at all and start a full-region
    // refresh, and the handler's refusal of it surfaced as a 500.
    // A client-input error belongs in validation, where it is a 400.
    request: z.object({
      force: z.boolean().optional(),
      tx: z.number().int().min(-70).max(70).optional(),
      tz: z.number().int().min(-70).max(70).optional(),
    }).refine((args) => (args.tx == null) === (args.tz == null), {
      message: "A neighborhood re-pull needs both tile coordinates.",
    }),
    response: z.object({
      status: refreshStatusSchema,
      checked: z.number(),
      updated: z.number(),
      skipped: z.number(),
      failures: z.array(z.string()),
      /** True when only one area was pulled, and which tiles landed. */
      area: z.boolean(),
      tiles: z.array(z.object({ tx: z.number(), tz: z.number() })),
    }),
    async handler(ctx, args) {
      // Both coordinates or neither: a lone tx or tz
      // used to read as no centre at all and start a full-region
      // refresh — on a clean database, a large unnecessary import.
      if ((args.tx == null) !== (args.tz == null))
        throw new Error("A neighborhood re-pull needs both tile coordinates.");
      const center =
        args.tx != null && args.tz != null ? { tx: args.tx, tz: args.tz } : undefined;
      // No centre is the daily scheduler's full-city rotation, never
      // a player call: the client always names its neighborhood
      // (spawn on the load screen, the tile underfoot for Re-pull
      // this area), and standalone hosts refuse a centre-less player
      // call once any tile is stored. The load screen sending one
      // was the Render home-screen 500 of 2026-12-26.
      // A full-region re-pull from the public internet would let one
      // script make this server hammer OpenStreetMap for hours; the
      // daily scheduler (internal) owns that job. Area re-pulls stay.
      if (!center && !ctx.internal) {
        const stored = await ctx.db<typeof schema>().select({ areaId: schema.worldSnapshots.areaId }).from(schema.worldSnapshots).limit(1);
        if (stored.length) throw new Error("The full city re-pulls itself daily. Use Re-pull this area for the neighborhood you are standing in.");
      }
      const { status, outcome } = await pullRegion(ctx, args.force ?? false, center);
      ctx.invalidateQueries();
      return {
        status,
        checked: outcome.checked,
        updated: outcome.tiles.length,
        skipped: outcome.skipped,
        failures: outcome.failures,
        area: !!center,
        tiles: outcome.tiles.map(({ tx, tz }) => ({ tx, tz })),
      };
    },
  }),

  geocode: defineAction({
    description:
      "Resolves a typed address or place name to candidates in the world's meter space — curated known places from their own coordinates first, then OpenStreetMap Nominatim; unrelated nearby places are never suggested — each flagged for whether the mapped region covers it, so the player can teleport there.",
    request: z.object({
      query: z.string().trim().min(2).max(160),
      /** Where the player stands, so a failed lookup can still offer the
       * known places nearest them instead of a dead end. */
      near: z.object({ x: z.number(), z: z.number() }).optional(),
    }),
    response: z.object({
      results: z.array(
        z.object({
          label: z.string(),
          detail: z.string(),
          x: z.number(),
          z: z.number(),
          inCoverage: z.boolean(),
        }),
      ),
      /** Why the list is empty or partial, in player words; null when fine. */
      note: z.string().nullable(),
    }),
    async handler(_ctx, args) {
      return geocodeAddress(args.query, args.near);
    },
  }),

  getRideQuote: defineAction({
    description: "Routes a real driving trip over OpenStreetMap through the public OSRM server (cached, serialized under one request a second) and prices it: the TLC yellow-cab meter with rush, overnight, holiday and congestion surcharges, a labelled in-game rideshare estimate, or free for a car the player hopped into. Scenic and fastest surface options; road tunnels are refused honestly until they are modeled.",
    request: z.object({
      mode: z.enum(["taxi", "rideshare", "own"]),
      from: z.object({ x: z.number().min(-40000).max(40000), z: z.number().min(-40000).max(40000) }),
      to: z.object({ x: z.number().min(-40000).max(40000), z: z.number().min(-40000).max(40000) }),
      avoid: z.array(z.object({
        name: z.string().max(160),
        x: z.number().min(-40000).max(40000), z: z.number().min(-40000).max(40000),
        radius: z.number().min(10).max(160),
      })).max(16).optional(),
    }),
    response: z.object({
      conditions: z.string(),
      note: z.string().nullable(),
      options: z.array(z.object({
        id: z.enum(["scenic", "fastest"]),
        label: z.string(),
        distanceM: z.number(),
        durationS: z.number(),
        points: z.array(z.number()),
        steps: z.array(z.object({ at: z.number(), text: z.string(), name: z.string() })),
        highlights: z.array(z.string()),
        fare: z.object({
          lines: z.array(z.object({ label: z.string(), amount: z.number() })),
          total: z.number(),
          note: z.string(),
        }).nullable(),
      })),
    }),
    async handler(_ctx, args) {
      // Rides run inside the mapped city. Any point
      // within +/-40 km was accepted, so an Atlantic or New Jersey
      // destination asked OSRM for a long route and shipped back (and
      // priced) a multi-thousand-point line, occupying the shared lane.
      const inCity = (q: { x: number; z: number }) =>
        inRegion(Math.floor((q.x - TILE_OFFSET) / TILE_SIZE), Math.floor((q.z - TILE_OFFSET) / TILE_SIZE));
      if (!inCity(args.from) || !inCity(args.to)) {
        return { options: [], conditions: "", note: "Rides run inside the mapped city. Pick a destination on the map." };
      }
      return rideQuote(args.mode, args.from, args.to, args.avoid ?? []);
    },
  }),

  markDiscovery: defineAction({
    description: "Records that the player has walked to a named landmark in the world.",
    request: z.object({ landmark: z.string().trim().min(1).max(140) }),
    response: z.object({ discoveries: z.array(z.string()) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db
        .insert(schema.discoveries)
        .values({ playerId: ctx.playerId, landmark: args.landmark })
        .onConflictDoNothing();
      const found = await db.select({ landmark: schema.discoveries.landmark })
        .from(schema.discoveries)
        .where(eq(schema.discoveries.playerId, ctx.playerId));
      ctx.invalidateQueries();
      return { discoveries: found.map((d) => d.landmark) };
    },
  }),

  resetDiscoveries: defineAction({
    description: "Clears the found-landmarks list so the exploration can start over.",
    request: z.object({}),
    response: z.object({ discoveries: z.array(z.string()) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.discoveries).where(eq(schema.discoveries.playerId, ctx.playerId));
      ctx.invalidateQueries();
      return { discoveries: [] };
    },
  }),

  getLiveCity: defineAction({
    description: "Returns current New York weather, air quality, sunrise and sunset, Battery tide, nearby Citi Bike availability, construction permits, permitted events, film shoots, New York sports and the DSNY sanitation schedule at the current position (sx,sz) when given, with failed feeds omitted rather than simulated.",
    // x,z anchor the 600 m neighbourhood cell; sx,sz are the player's
    // current position, used only for the sanitation polygon under
    // their feet. The cell anchor moves every ~700 m, so answering
    // sanitation from it handed back a schedule up to 700 m stale.
    request: z.object({
      x: z.number().min(-40000).max(40000), z: z.number().min(-40000).max(40000),
      sx: z.number().min(-40000).max(40000).optional(),
      sz: z.number().min(-40000).max(40000).optional(),
    }).refine((args) => (args.sx == null) === (args.sz == null), {
      message: "sx and sz must be given together",
    }),
    response: liveCitySchema,
    async handler(_ctx, args) {
      // The assembled, sanitized, rescued answer is cached briefly
      // per neighbourhood + sanitation cell: every player in the
      // cell asks the same question every three minutes, and
      // re-walking the largest response the server builds (feed
      // assembly, bad-number sweep, schema rescue) for each of
      // them is pure shared-CPU tax on a free host. 45 s is under
      // every component feed's own TTL, and fetchedAt stays the
      // honest assembly time.
      const key = args.sx != null && args.sz != null
        ? `live:${Math.round(args.x / 600)}:${Math.round(args.z / 600)}:${args.sx}:${args.sz}`
        : `live:${args.x}:${args.z}`;
      const answer = await liveAnswerCache<z.infer<typeof liveCitySchema>>(
        key, 45_000, async () => {
      // One NaN — or one wrong-typed record — in one feed absents that
      // row or section, never the whole city.
      const data = sanitizeLiveCity(await getLiveCityData(args.x, args.z, args.sx, args.sz));
      // No explicit parse here: the action runtime
      // validates the return against liveCitySchema, and parsing the
      // largest answer the server builds twice per request was pure
      // waste. rescueSections guarantees the shape; that one parse
      // is the check.
      return rescueSections(
        liveCitySchema as unknown as RescueSchema, data,
        { fetchedAt: new Date().toISOString(),
          season: typeof data.season === "string" ? data.season : "" },
      ) as z.infer<typeof liveCitySchema>;
        });
      if (!answer) throw new Error("The live city did not answer.");
      return answer;
    },
  }),

  getSanitation: defineAction({
    description: "Returns the DSNY collection schedule for the sanitation polygon at a game position, answered at the centre of its 25 m cell, or null where no polygon covers it.",
    request: z.object({ x: z.number().min(-40000).max(40000), z: z.number().min(-40000).max(40000) }),
    response: z.object({ sanitation: sanitationSchema }),
    async handler(_ctx, args) {
      // Its own small action so crossing a 25 m cell refreshes the
      // schedule alone, never the whole live-city bundle.
      // A failed lookup is an error, not a null: null means "no polygon
      // here" and the client keeps it for 20 minutes.
      const answer = await lookupSanitation(args.x, args.z);
      if (!answer.ok) throw new Error("The DSNY schedule did not answer.");
      return { sanitation: answer.value };
    },
  }),

  getBuilding: defineAction({
    description: "Returns the NYC open-data public record of the building at a game position: PLUTO lot (address, class, floors, units, year built, areas, frontage, buildings on the lot, with a mega-lot rescue for whole complexes), HPD registration and DOB building class, the latest FISP (Local Law 11) facade filing's exterior-wall materials when one exists, the posted LL84/LL33 energy grade, a standing permitted sidewalk shed or scaffold, the LPC individual landmark designation, recent DOB NOW job filings, ACRIS recorded documents and a strict-match freely licensed Wikimedia Commons exterior photograph when one exists, with failed sections omitted.",
    request: z.object({
      x: z.number().min(-40000).max(40000), z: z.number().min(-40000).max(40000),
      /** The mapped OpenStreetMap name/address, so a multi-building lot
       * can pick its own HPD building and a Commons photograph must
       * actually be of this building. */
      name: z.string().max(160).nullable().optional(),
      address: z.string().max(160).nullable().optional(),
      height: z.number().min(0).max(600).nullable().optional(),
    }),
    response: z.object({ building: buildingRecordSchema }),
    async handler(_ctx, args) {
      return { building: await getBuildingRecord(args.x, args.z, { name: args.name, address: args.address, height: args.height }) };
    },
  }),

  getProgress: defineAction({
    description: "Returns the sandbox player's durable health, lives, score, cash, wanted level, achievements, unlocks, inventory and counters.",
    request: z.object({}),
    response: z.object({ progress: progressSchema, epoch: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const epoch = await progressEpoch(ctx);
      const [row] = await db.select().from(schema.playerProgress).where(eq(schema.playerProgress.id, ctx.playerId));
      if (!row) return { progress: defaultProgress(), epoch };
      // A corrupt row must not 500 every load, and one bad field must
      // not reset a recoverable save: coerce first, then judge.
      let stored: unknown = null;
      try { stored = JSON.parse(row.payload); } catch { /* unparseable: start fresh below */ }
      const parsed = progressSchema.safeParse(coerceProgress(stored));
      return { progress: parsed.success ? parsed.data : defaultProgress(), epoch };
    },
  }),

  saveProgress: defineAction({
    description: "Saves the sandbox player's durable progress after gameplay changes it.",
    // Coerced before the strict schema: one NaN stat or out-of-range
    // score repairs its field instead of silently failing every
    // autosave for the rest of the session.
    request: z.object({ progress: z.preprocess(coerceProgress, progressSchema),
      epoch: z.number().int().min(0).optional() }),
    response: z.object({ progress: progressSchema, epoch: z.number(), stale: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // A delayed save from another tab must not resurrect a reset
      // game, and the check and the write are one statement: the upsert only lands while the stored reset epoch
      // is still the one this tab hydrated under, so no interleaving
      // — another process included — can pass the check, pause, and
      // recreate progress after a reset commits.
      const mine = args.epoch ?? 0;
      await db.run(sql`INSERT INTO player_progress (id, payload, updated_at)
        SELECT ${ctx.playerId}, ${JSON.stringify(args.progress)}, ${Date.now()}
        WHERE COALESCE((SELECT CAST(payload AS INTEGER) FROM player_progress
          WHERE id = ${`${ctx.playerId}-epoch`}), 0) <= ${mine}
        ON CONFLICT(id) DO UPDATE SET payload = excluded.payload,
          updated_at = excluded.updated_at`);
      const epoch = await progressEpoch(ctx);
      if (mine < epoch) return { progress: defaultProgress(), epoch, stale: true };
      return { progress: args.progress, epoch, stale: false };
    },
  }),

  resetGame: defineAction({
    description: "Resets the sandbox completely, deleting player progress and landmark discoveries.",
    request: z.object({}),
    response: z.object({ progress: progressSchema, discoveries: z.array(z.string()), epoch: z.number() }),
    async handler(ctx) {
      const epoch = await resetProgress(ctx);
      ctx.invalidateQueries();
      return { progress: defaultProgress(), discoveries: [], epoch };
    },
  }),

  reportPlace: defineAction({
    description:
      "Records a player's report that a place looks wrong (accuracy Phase 4 feedback loop): the place id and name, the archetype the game resolved it to with its reasons, a category, an optional short note, and where the player stood in game metres. No personal data is stored. Rate-limited per place and citywide from the stored rows; a refused report answers ok:false with a friendly message instead of failing.",
    request: z.object({
      placeId: z.string().trim().min(1).max(REPORT_LIMITS.placeId),
      placeName: z.string().trim().min(1).max(REPORT_LIMITS.placeName),
      kind: z.string().trim().min(1).max(REPORT_LIMITS.kind),
      archetype: z.string().trim().min(1).max(REPORT_LIMITS.archetype),
      reasons: z.array(z.string().max(REPORT_LIMITS.reason))
        .max(REPORT_LIMITS.reasons),
      category: z.enum(
        ["wrong_kind", "door", "looks_wrong", "name_hours", "other"]),
      note: z.string().max(REPORT_LIMITS.note).nullable().optional(),
      playerX: z.number().min(-REPORT_LIMITS.coord).max(REPORT_LIMITS.coord),
      playerZ: z.number().min(-REPORT_LIMITS.coord).max(REPORT_LIMITS.coord),
      placeX: z.number().min(-REPORT_LIMITS.coord)
        .max(REPORT_LIMITS.coord).nullable().optional(),
      placeZ: z.number().min(-REPORT_LIMITS.coord)
        .max(REPORT_LIMITS.coord).nullable().optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      message: z.string(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const candidate = sanitizeReport({
        placeId: args.placeId, placeName: args.placeName,
        kind: args.kind, archetype: args.archetype,
        reasons: args.reasons, category: args.category,
        note: args.note ?? null,
        playerX: args.playerX, playerZ: args.playerZ,
        placeX: args.placeX ?? null, placeZ: args.placeZ ?? null,
      });
      if (!candidate.placeId || !candidate.placeName) {
        return { ok: false, message: "That report did not name a place." };
      }
      const now = Date.now();
      const recent = await db.select({
        placeId: schema.placeReports.placeId,
        category: schema.placeReports.category,
        note: schema.placeReports.note,
        createdAt: schema.placeReports.createdAt,
      }).from(schema.placeReports)
        .where(gte(schema.placeReports.createdAt,
          new Date(now - REPORT_RATE.hourMs)));
      const decision = reportDecision(candidate,
        recent.map((r) => ({ ...r, createdAt: r.createdAt.getTime() })),
        now);
      if (!decision.ok) return { ok: false, message: decision.message };
      await db.insert(schema.placeReports).values({
        placeId: candidate.placeId,
        placeName: candidate.placeName,
        kind: candidate.kind,
        archetype: candidate.archetype,
        reasons: JSON.stringify(candidate.reasons),
        category: candidate.category,
        note: candidate.note,
        playerX: candidate.playerX,
        playerZ: candidate.playerZ,
        placeX: candidate.placeX,
        placeZ: candidate.placeZ,
        createdAt: new Date(now),
      });
      return {
        ok: true,
        message: "Thanks for telling us — it is on the fix list.",
      };
    },
  }),

  exportPlaceReports: defineAction({
    description:
      "Owner-only admin export of player place reports as CSV (oldest first, capped), for folding into the offline city audit worklist. Anyone else is refused.",
    request: z.object({
      limit: z.number().int().min(1).max(5000).optional(),
    }),
    response: z.object({ csv: z.string(), count: z.number() }),
    async handler(ctx, args) {
      if (!ctx.viewer?.isOwner) {
        throw new Error("Only the owner can export place reports.");
      }
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.placeReports)
        .orderBy(asc(schema.placeReports.id))
        .limit(args.limit ?? 5000);
      const reports: StoredPlaceReport[] = rows.map((r) => {
        let reasons: string[] = [];
        try {
          const parsed: unknown = JSON.parse(r.reasons);
          if (Array.isArray(parsed)) {
            reasons = parsed.filter(
              (x): x is string => typeof x === "string");
          }
        } catch { /* a corrupt reasons cell exports empty */ }
        return {
          id: r.id, placeId: r.placeId, placeName: r.placeName,
          kind: r.kind, archetype: r.archetype, reasons,
          category: r.category, note: r.note,
          playerX: r.playerX, playerZ: r.playerZ,
          placeX: r.placeX, placeZ: r.placeZ,
          createdAt: r.createdAt.getTime(),
        };
      });
      return { csv: placeReportsCsv(reports), count: reports.length };
    },
  }),
} satisfies ActionsModule;

// ---------------------------------------------------------------------------
// Fetching and transforming the real city
// ---------------------------------------------------------------------------

interface Snapshot {
  payload: string;
  source: string;
  osmTimestamp: string | null;
  buildings: number;
  /** PLUTO or Commons failed: the tile stands, but is saved already
   * stale so the next rotation re-pulls it first. */
  degraded?: boolean;
}

interface TileRow {
  areaId: string;
  tx: number;
  tz: number;
  payload: string;
  source: string;
  osmTimestamp: string | null;
  fetchedAt: string;
}

/** A tile from the store, or pulled live and stored the first time anyone
 * walks toward it. Stale tiles are the daily refresh's job, never a reason
 * to make a player wait at a border. One live pull per tile no matter how
 * many players walk toward it at once. */
const tileFlight = createSingleFlight<TileRow | null>();
/** Assembled live-city answers, 45 s per cell (see getLiveCity). */
const liveAnswerCache = createFeedCache();
/** At most four player-triggered heavy pulls at once: a
 * recipe bump makes every stored tile stale, and N players x M tiles
 * against free IP-rate-limited services can throttle the server for
 * everyone. Refresh workers are already four. */
const withPullSlot = createPullSlot(4);
/** A failed refresh of a stale tile is remembered for five minutes; the
 * stored copy serves meanwhile instead of every client retry launching
 * another pull into the same outage. */
const staleRetryAt = new Map<string, number>();
/** Per-tile writer generations: a lazy pull that started before
 * a forced refresh may not save over it by finishing last. Only the
 * newest generation to START may persist. */
const tileWriterGen = new Map<string, number>();
const claimTileWrite = (tx: number, tz: number) => {
  const k = tileId(tx, tz); const g = (tileWriterGen.get(k) ?? 0) + 1;
  tileWriterGen.set(k, g); return g;
};
const tileWriteCurrent = (tx: number, tz: number, g: number) =>
  tileWriterGen.get(tileId(tx, tz)) === g;
/** The network seam: a tile pull takes its fetch
 * (and, for tests, its deadline and retry pause) as parameters,
 * defaulting to production values, so offline tests drive the real
 * ensureTile orchestration — single-flight, stored-copy fallback,
 * writer generations, save — with a stub upstream that answers
 * slowly, answers garbage, or answers 500. */
export interface TileFetchDeps {
  fetchFn?: FetchFn;
  /** Overall pull deadline; production keeps 40 s stored / 90 s first. */
  deadlineMs?: number;
  /** Pause before the one OSM/PLUTO retry; production keeps ~1 s. */
  retryDelayMs?: number;
}
/** Oldest recipe a stored tile may serve scenery from while the
 * current recipe re-pulls behind it (stale-while-revalidate).
 * v25 carries named-building enterable places, whole opening
 * hours, FISP and lot records; the v26 venue-identity evidence
 * it lacks is covered by the name/kind/chain identity rules
 * until the swap seconds later. The client keeps the same
 * floor (phaseF.ts STALE_SERVE_MIN_VERSION, tileStore.ts
 * TILE_STORE_MIN_VERSION — pinned equal by the guards, since
 * the server and shell share no module). Measured 2026-12-26:
 * a blocking stale re-pull is 4.4-10.9 s a tile against 14 ms
 * stored, and a recipe bump leaves most of the stored city
 * stale at once — neighbour streets must not queue behind
 * migration, and the ground a teleport lands on still waits
 * for the current recipe. */
export const STALE_SERVE_MIN_VERSION = 25;
/** Recipe version a payload names, from its prefix; null when
 * the text does not name one (corrupt or pre-versioning). */
export function tilePayloadVersion(payload: string): number | null {
  const m = /^\{"v":(\d+),/.exec(payload);
  return m ? Number(m[1]) : null;
}
/** Whether a stored payload may answer a stale-ok request at
 * once: a recent recipe, not the current one (that answers
 * outright) and never below the floor. */
export function staleTileServable(
  payload: string, currentVersion: number = TILE_VERSION,
): boolean {
  const v = tilePayloadVersion(payload);
  return v != null && v >= STALE_SERVE_MIN_VERSION && v < currentVersion;
}
export function ensureTile(
  ctx: Ctx, tx: number, tz: number, deps: TileFetchDeps = {},
  opts: { staleOk?: boolean } = {},
): Promise<TileRow | null> {
  // Flights are keyed by mode: a current request must never
  // join a stale-ok flight and receive the older recipe, and
  // scenery must not queue behind a destination's blocking
  // re-pull. The background revalidation a stale answer kicks
  // joins the current flight, so the pull itself stays single.
  const staleOk = opts.staleOk === true;
  return tileFlight(`${tileId(tx, tz)}:${staleOk ? "stale" : "current"}`,
    () => ensureTileOnce(ctx, tx, tz, deps, staleOk));
}

async function ensureTileOnce(
  ctx: Ctx, tx: number, tz: number, deps: TileFetchDeps,
  staleOk = false,
): Promise<TileRow | null> {
  const db = ctx.db<typeof schema>();
  // The hot streets answer from RAM (tileAnswers.ts): the payload
  // is immutable between saves, and saveTile drops the cached copy
  // in the same breath as the gzip answer, so this can never serve
  // a tile the store has replaced. The recipe check rides along —
  // a payload cached by an older recipe is not current city.
  const held = cachedTilePayload(tx, tz);
  if (held && held.payload.startsWith(`{"v":${TILE_VERSION},`)) return held;
  const answerGen = tileAnswerGeneration(tx, tz);
  const [row] = await db
    .select()
    .from(schema.worldSnapshots)
    .where(eq(schema.worldSnapshots.areaId, tileId(tx, tz)));
  if (row && row.payload.startsWith(`{"v":${TILE_VERSION},`)) {
    const current: TileRow = {
      areaId: row.areaId,
      tx,
      tz,
      payload: row.payload,
      source: row.source,
      osmTimestamp: row.osmTimestamp,
      fetchedAt: row.fetchedAt.toISOString(),
    };
    cacheTilePayload(current, answerGen);
    return current;
  }
  // An older recipe is re-pulled on approach. Version 12 cannot be repaired
  // from one stored tile alone: a shop whose host building's centroid sits
  // across a seam was never in the host tile's payload, and the host was
  // never in the shop's. If OpenStreetMap is unreachable, the stored city
  // is still better than a hole; the next approach or refresh tries again.
  const stored = row ? {
      areaId: row.areaId, tx, tz, payload: row.payload, source: row.source,
      osmTimestamp: row.osmTimestamp, fetchedAt: row.fetchedAt.toISOString(),
    } : null;
  if (stored && (staleRetryAt.get(tileId(tx, tz)) ?? 0) > Date.now()) return stored;
  // Stale-while-revalidate for scenery (neighbour streets, the
  // minimap): a recent-recipe stored tile answers at once and
  // the current recipe re-pulls behind it, single-flighted and
  // pull-slotted like any migration, saving over the stale copy
  // for the client's swap. The kick waits a macrotask so this
  // flight has settled and cleared; joining it would deadlock
  // on its own answer. A failed background pull remembers the
  // outage in staleRetryAt exactly as a blocking one does, so
  // scenery never stampedes a struggling upstream. Requests
  // without staleOk — spawn, a teleport destination — fall
  // through to the blocking re-pull below: identity where the
  // player lands is exact, never transient.
  if (staleOk && stored && staleTileServable(stored.payload)) {
    setTimeout(() => {
      void ensureTile(ctx, tx, tz, deps).catch(() => undefined);
    }, 0);
    return stored;
  }
  let snapshot: Snapshot;
  const gen = claimTileWrite(tx, tz);
  try {
    // Bounded concurrency and a hard ceiling: 40 s when a stored copy
    // exists to fall back on, 90 s for a first-ever pull. The client
    // deadline for getTile sits just above the longer one.
    snapshot = await withPullSlot(() =>
      fetchTile(tx, tz,
        withTimeout(new AbortController().signal, deps.deadlineMs ?? (row ? 40_000 : 90_000)),
        deps));
  } catch (error) {
    if (!row) throw error;
    staleRetryAt.set(tileId(tx, tz), Date.now() + 5 * 60_000);
    return {
      areaId: row.areaId,
      tx,
      tz,
      payload: row.payload,
      source: row.source,
      osmTimestamp: row.osmTimestamp,
      fetchedAt: row.fetchedAt.toISOString(),
    };
  }
  staleRetryAt.delete(tileId(tx, tz));
  if (!tileWriteCurrent(tx, tz, gen)) {
    // A newer writer owns this tile: the snapshot just fetched is
    // already history, and returning it would let a compressed-answer
    // cache refill with stale streets after a refresh cleared it.
    // Answer with the committed tile instead.
    const [committed] = await db.select().from(schema.worldSnapshots)
      .where(eq(schema.worldSnapshots.areaId, tileId(tx, tz)));
    if (committed) {
      const current: TileRow = {
        areaId: committed.areaId, tx, tz, payload: committed.payload,
        source: committed.source, osmTimestamp: committed.osmTimestamp,
        fetchedAt: committed.fetchedAt.toISOString(),
      };
      cacheTilePayload(current, tileAnswerGeneration(tx, tz));
      return current;
    }
  } else {
    await saveTile(ctx, tx, tz, snapshot);
  }
  const fresh: TileRow = {
    areaId: tileId(tx, tz),
    tx,
    tz,
    payload: snapshot.payload,
    source: snapshot.source,
    osmTimestamp: snapshot.osmTimestamp,
    // The stored row's own timestamp, degraded backdating included,
    // so the cached answer and a later database read agree.
    fetchedAt: new Date(
      snapshot.degraded ? Date.now() - 21 * 60 * 60 * 1000 : Date.now(),
    ).toISOString(),
  };
  // Only the writer that committed may warm the cache, under the
  // generation its own save just minted (saveTile dropped the old
  // answer, retiring every earlier generation).
  if (tileWriteCurrent(tx, tz, gen)) {
    cacheTilePayload(fresh, tileAnswerGeneration(tx, tz));
  }
  return fresh;
}

async function saveTile(ctx: Ctx, tx: number, tz: number, snapshot: Snapshot) {
  dropTileAnswer(tx, tz); // the stored tile is about to change: no stale gzip answer
  const db = ctx.db<typeof schema>();
  const row = {
    areaId: tileId(tx, tz),
    payload: snapshot.payload,
    source: snapshot.source,
    osmTimestamp: snapshot.osmTimestamp,
    fetchedAt: snapshot.degraded ? new Date(Date.now() - 21 * 60 * 60 * 1000) : new Date(),
  };
  await db
    .insert(schema.worldSnapshots)
    .values(row)
    .onConflictDoUpdate({ target: schema.worldSnapshots.areaId, set: row });
}

/** The city's own record of every lot in the tile, for facade identity.
 *
 * OSM facade facts are a rounding error: measured live 2026-12-17, the
 * Upper West Side tile held 564 buildings with 8 mapped years, 0
 * materials and 0 colours, Park Slope 1,180 with 0/1/0 — so a resolver
 * fed on OSM alone dresses nearly the whole city from a seeded generic
 * table, which is how the player kept meeting the same tan block and
 * only recognized the buildings he personally knew. PLUTO (NYC City
 * Planning, 64uk-42ks) records year built, building class, floors and
 * historic-district/landmark status for essentially every lot: the same
 * audit matched 98% of UWS buildings, 100% of Park Slope, 93% of
 * Astoria, 92% of Mott Haven, 86% of St. George and 91-95% of Midtown,
 * with a real year and class on nearly every match (Empire State O4
 * 1931, 102 floors; P.S. 321 W2 1931). One bounded Socrata query per
 * tile pull, cached in the tile payload; Fort Lee simply has no lots.
 * No owner names, no listing data — the same public record the building
 * card already reads, asked once for the tile instead of once a door. */
interface PlutoLot {
  x: number; z: number; cls: string | null; year: number | null;
  floors: number | null; hist: boolean;
  /** PLUTO land-use code and lot address, for venue identity. */
  landUse: string | null; address: string | null;
  /** Borough/block/lot from the BBL: the FISP filing's own key. */
  lotRef: FispLotRef | null;
  /** Ten-digit BBL: the join key for energy, shed and landmark. */
  bbl: string | null;
}
async function fetchPlutoLots(core: Bounds, signal: AbortSignal, deps: TileFetchDeps = {}): Promise<PlutoLot[]> {
  const b = bboxFor({
    minX: core.minX - 45, maxX: core.maxX + 45,
    minZ: core.minZ - 45, maxZ: core.maxZ + 45,
  });
  const params = new URLSearchParams({
    "$limit": "6000",
    "$select": "bbl,bldgclass,landuse,address,numfloors,yearbuilt,histdist,landmark,latitude,longitude",
    "$where": `latitude between ${b.south} and ${b.north} AND longitude between ${b.west} and ${b.east}`,
  });
  // Socrata answers a cold query with a 503 often enough to measure
  // (twice in the 2026-12-17 audit); one retry, then the tile goes
  // without rather than holding the player's only fetch slot.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await (deps.fetchFn ?? fetch)(
        `https://data.cityofnewyork.us/resource/64uk-42ks.json?${params}`,
        { signal: withTimeout(signal, 14_000),
          headers: { accept: "application/json", "user-agent": USER_AGENT } },
      );
      if (!response.ok) throw new Error(`PLUTO ${response.status}`);
      const rows = (await response.json()) as Record<string, unknown>[];
      const lots: PlutoLot[] = [];
      for (const row of rows) {
        const lat = Number(row.latitude), lon = Number(row.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        const year = Number(row.yearbuilt);
        const floors = Number(row.numfloors);
        lots.push({
          x: (lon - ORIGIN.lon) * METERS_PER_LON,
          z: -(lat - ORIGIN.lat) * METERS_PER_LAT,
          cls: typeof row.bldgclass === "string" && row.bldgclass.trim()
            ? row.bldgclass.trim().slice(0, 4) : null,
          year: Number.isFinite(year) && year >= 1600 && year <= 2100 ? Math.round(year) : null,
          floors: Number.isFinite(floors) && floors >= 1 && floors <= 200 ? floors : null,
          hist: !!(row.histdist || row.landmark),
          landUse: typeof row.landuse === "string" && row.landuse.trim()
            ? row.landuse.trim().slice(0, 2) : null,
          address: typeof row.address === "string" && row.address.trim()
            ? row.address.trim().slice(0, 80) : null,
          lotRef: parseBbl(typeof row.bbl === "string" || typeof row.bbl === "number" ? row.bbl : null),
          bbl: normalizeBbl(typeof row.bbl === "string" || typeof row.bbl === "number" ? row.bbl : null),
        });
      }
      return lots;
    } catch (error) {
      signal.throwIfAborted();
      if (attempt === 1) throw error;
      await new Promise((resolve) => setTimeout(resolve, deps.retryDelayMs ?? 1200));
    }
  }
  return [];
}

/** Match each footprint to its tax lot. A lot point inside the footprint
 * is the building's own record; a point a few metres off the wall only
 * speaks when it stands inside no other footprint, so a dense row of
 * houses never borrows the neighbour's year. Building parts keep their
 * outline's record by the same test. PLUTO fills what OSM did not map
 * and corrects only a plainly estimated height: a surveyed OSM height,
 * material or colour always outranks the lot. */
function enrichWithPluto(
  buildings: ReturnType<typeof transform>["buildings"], lots: PlutoLot[],
): Map<number, PlutoLot> {
  const matched = new Map<number, PlutoLot>();
  if (!lots.length || !buildings.length) return matched;
  const polys = buildings.map((b) => {
    const pts: [number, number][] = [];
    for (let i = 0; i + 1 < b.pts.length; i += 2) pts.push([b.pts[i] ?? 0, b.pts[i + 1] ?? 0]);
    return {
      pts,
      minX: Math.min(...pts.map((q) => q[0])), maxX: Math.max(...pts.map((q) => q[0])),
      minZ: Math.min(...pts.map((q) => q[1])), maxZ: Math.max(...pts.map((q) => q[1])),
      cx: pts.reduce((n, q) => n + q[0], 0) / Math.max(1, pts.length),
      cz: pts.reduce((n, q) => n + q[1], 0) / Math.max(1, pts.length),
    };
  });
  const inside = (x: number, z: number, pts: [number, number][]) => {
    let hit = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i] ?? [0, 0], c = pts[j] ?? [0, 0];
      if ((a[1] > z) !== (c[1] > z) && x < ((c[0] - a[0]) * (z - a[1])) / ((c[1] - a[1]) || 1e-9) + a[0]) hit = !hit;
    }
    return hit;
  };
  const edgeDist = (x: number, z: number, pts: [number, number][]) => {
    let best = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i] ?? [0, 0], c = pts[(i + 1) % pts.length] ?? a;
      const dx = c[0] - a[0], dz = c[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t)));
    }
    return best;
  };
  // Which lots already stand inside a footprint: those lots are spoken
  // for and may not dress the building next door.
  const claimed = lots.map((lot) => polys.some((q) =>
    lot.x >= q.minX && lot.x <= q.maxX && lot.z >= q.minZ && lot.z <= q.maxZ &&
    inside(lot.x, lot.z, q.pts)));
  buildings.forEach((b, bi) => {
    const q = polys[bi];
    if (!q || q.pts.length < 3) return;
    let best: { lot: PlutoLot; score: number } | null = null;
    lots.forEach((lot, li) => {
      if (lot.x < q.minX - 8 || lot.x > q.maxX + 8 || lot.z < q.minZ - 8 || lot.z > q.maxZ + 8) return;
      const inPoly = inside(lot.x, lot.z, q.pts);
      if (!inPoly && claimed[li]) return;
      const dist = inPoly ? 0 : edgeDist(lot.x, lot.z, q.pts);
      if (dist > 8) return;
      // A whole complex on one lot (the museum, a housing project) and a
      // footprint holding several lots both resolve to the lot nearest
      // the footprint's own centre, inside always beating beside.
      const score = (inPoly ? 0 : 100) + dist + Math.hypot(lot.x - q.cx, lot.z - q.cz) * 0.05;
      if (!best || score < best.score) best = { lot, score };
    });
    if (!best) return;
    const lot = (best as { lot: PlutoLot }).lot;
    matched.set(bi, lot);
    b.cls = lot.cls;
    b.hist = lot.hist;
    if (b.year == null) b.year = lot.year;
    if (b.levels == null && lot.floors != null) b.levels = Math.round(lot.floors);
    // A default slab becomes the recorded building: the city's floor
    // count at ordinary floor height. One recorded floor only lowers
    // the low commercial and industrial stock it plainly describes — a
    // one-floor church or library keeps its taller plain massing.
    if (b.estimated && !b.part && lot.floors != null) {
      if (lot.floors >= 2) {
        b.height = Math.round(Math.min(390, lot.floors * 3.15 + 1.2) * 10) / 10;
        b.estimated = false;
      } else if (/^[KEFG]/.test(lot.cls ?? "")) {
        b.height = 5.6;
        b.estimated = false;
      }
      if ((b.minHeight ?? 0) >= b.height - 0.5) b.minHeight = Math.max(0, b.height - 1);
    }
  });
  return matched;
}

/** The facade filing for every building the program covers.
 *
 * FISP (Local Law 11) filings exist only for buildings over six
 * stories, so only those footprints ask: levels when the lot or the
 * map records them, height otherwise. The join is the matched PLUTO
 * lot's borough/block/lot — the filing's own key, BIN carried as
 * provenance — and, where that misses (a condo lot in PLUTO against
 * a base-lot filing, or the reverse), the filed address against the
 * mapped address, only when exactly one filing on the fetched blocks
 * answers to it. A building no filing answers for keeps no fisp
 * field at all: the PLUTO/Commons/context layers dress it exactly as
 * before, and no material is invented for it. Fail-soft like PLUTO
 * and Commons: a feed that does not answer degrades the tile so it
 * re-pulls soon, and never holds the street closed. */
async function enrichWithFisp(
  buildings: ReturnType<typeof transform>["buildings"],
  matched: Map<number, PlutoLot>,
  signal: AbortSignal,
  deps: TileFetchDeps = {},
): Promise<void> {
  const eligible = buildings.map((b, bi) => ({ b, bi })).filter(({ b }) =>
    (b.levels != null ? b.levels > 6 : b.height > 20));
  const lots: FispLotRef[] = [];
  const seen = new Set<string>();
  for (const { bi } of eligible) {
    const ref = matched.get(bi)?.lotRef;
    if (!ref) continue;
    const key = fispLotKey(ref);
    if (!seen.has(key)) { seen.add(key); lots.push(ref); }
  }
  if (!lots.length) return;
  const filings = await fetchFispFilings(lots, {
    signal: withTimeout(signal, 14_000),
    fetchFn: deps.fetchFn,
    userAgent: USER_AGENT,
    retryDelayMs: deps.retryDelayMs,
  });
  if (!filings.size) return;
  // Filed address -> filing, only where one filing answers: the same
  // address on two fetched blocks (a river tile holding two
  // boroughs) is ambiguous and speaks for neither.
  const byAddress = new Map<string, FispRecord | null>();
  for (const record of filings.values()) {
    const key = record.houseNo && record.street
      ? fispAddressKey(`${record.houseNo} ${record.street}`) : null;
    if (!key) continue;
    byAddress.set(key, byAddress.has(key) ? null : record);
  }
  for (const { b, bi } of eligible) {
    const ref = matched.get(bi)?.lotRef;
    let record = ref ? filings.get(fispLotKey(ref)) : undefined;
    if (!record) {
      const key = fispAddressKey(b.address);
      record = (key ? byAddress.get(key) : null) ?? undefined;
      // The address fallback stays on the building's own block when
      // the lot is known: a same-address filing across the street
      // is the neighbour's wall, not this one's.
      if (record && ref &&
          (record.borough !== ref.borough || record.block !== ref.block)) {
        record = undefined;
      }
    }
    if (!record) continue;
    b.fisp = {
      m: record.m, w: record.w, o: record.o, c: record.c, bin: record.bin,
    };
  }
}

/** The lot's posted energy grade, standing shed/scaffold and landmark
 * designation, joined by the matched PLUTO lot's BBL (2026-12-23
 * citywide data audit). Three bounded Socrata pulls in parallel,
 * cached in the tile payload; measured live around 875 Third Avenue
 * a 690 m box held 521 lots with 150 energy records (128 scored),
 * 45 shed lots, 29 scaffold lots and 20 individual landmarks, each
 * pull answering in about 2.5 s. A building no record answers for
 * keeps no field at all — no grade, shed or designation is invented.
 * Each feed fails on its own; the caller degrades the tile so it
 * re-pulls soon rather than holding the street closed. */
async function enrichWithLotData(
  buildings: ReturnType<typeof transform>["buildings"],
  matched: Map<number, PlutoLot>,
  signal: AbortSignal,
  deps: TileFetchDeps = {},
): Promise<void> {
  const bbls = [...new Set(
    [...matched.values()].map((lot) => lot.bbl).filter((b): b is string => !!b),
  )];
  if (!bbls.length) return;
  const opts = {
    signal: withTimeout(signal, 14_000),
    fetchFn: deps.fetchFn,
    userAgent: USER_AGENT,
    retryDelayMs: deps.retryDelayMs,
  };
  const [energy, works, landmarks] = await Promise.all([
    fetchEnergyGrades(bbls, opts),
    fetchLotWorks(bbls, opts),
    fetchLandmarkSites(bbls, opts),
  ]);
  buildings.forEach((b, bi) => {
    const bbl = matched.get(bi)?.bbl;
    if (!bbl) return;
    const grade = energy.get(bbl);
    if (grade) b.energy = grade;
    const standing: LotWorks | undefined = works.get(bbl);
    if (standing?.shed) b.shed = true;
    if (standing?.scaffold) b.scaffold = true;
    const site = landmarks.get(bbl);
    if (site) { b.lpc = site; b.hist = true; }
  });
}

/** PLUTO lot evidence on places (Phase 2): a place standing inside
 * a footprint inherits that building's matched lot — class, land
 * use, BBL — as traits for the venue resolver. Lot-level evidence
 * only; it describes the building, never invents the tenant.
 * Buildings are bucketed on a 60 m grid so a dense tile stays
 * linear. */
function enrichPlacesWithPluto(
  world: ReturnType<typeof transform>,
  matched: Map<number, PlutoLot>,
): void {
  if (!matched.size || !world.places.length) return;
  const CELL = 60;
  const buckets = new Map<string, number[]>();
  world.buildings.forEach((b, bi) => {
    if (!matched.has(bi)) return;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i + 1 < b.pts.length; i += 2) {
      minX = Math.min(minX, b.pts[i] ?? 0); maxX = Math.max(maxX, b.pts[i] ?? 0);
      minZ = Math.min(minZ, b.pts[i + 1] ?? 0); maxZ = Math.max(maxZ, b.pts[i + 1] ?? 0);
    }
    for (let gx = Math.floor(minX / CELL); gx <= Math.floor(maxX / CELL); gx++) {
      for (let gz = Math.floor(minZ / CELL); gz <= Math.floor(maxZ / CELL); gz++) {
        const key = `${gx},${gz}`;
        const list = buckets.get(key);
        if (list) list.push(bi); else buckets.set(key, [bi]);
      }
    }
  });
  const inside = (x: number, z: number, pts: number[]) => {
    let hit = false;
    const n = Math.floor(pts.length / 2);
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = pts[i * 2] ?? 0, zi = pts[i * 2 + 1] ?? 0;
      const xj = pts[j * 2] ?? 0, zj = pts[j * 2 + 1] ?? 0;
      if ((zi > z) !== (zj > z) &&
          x < ((xj - xi) * (z - zi)) / ((zj - zi) || 1e-9) + xi) hit = !hit;
    }
    return hit;
  };
  for (const place of world.places) {
    const candidates = buckets.get(
      `${Math.floor(place.x / CELL)},${Math.floor(place.z / CELL)}`) ?? [];
    for (const bi of candidates) {
      const building = world.buildings[bi];
      const lot = matched.get(bi);
      if (!building || !lot || !inside(place.x, place.z, building.pts)) continue;
      if (lot.cls) place.traits.push(`pluto_class:${lot.cls}`);
      if (lot.landUse) place.traits.push(`pluto_landuse:${lot.landUse}`);
      if (lot.bbl) place.traits.push(`pluto_bbl:${lot.bbl}`);
      place.traits.push("pluto_match:0.90");
      break;
    }
  }
}

/** One tile, live. The OSM API answers a 600 m tile in a few seconds, which
 * is what streaming needs; Overpass is the slower fallback. */
async function fetchTile(tx: number, tz: number, signal: AbortSignal, deps: TileFetchDeps = {}): Promise<Snapshot> {
  const core = tileBounds(tx, tz);
  const bbox = bboxFor({
    minX: core.minX - TILE_FETCH_HALO,
    maxX: core.maxX + TILE_FETCH_HALO,
    minZ: core.minZ - TILE_FETCH_HALO,
    maxZ: core.maxZ + TILE_FETCH_HALO,
  });
  // Overpass bbox semantics already return ways a long segment merely
  // crosses, so the fallback keeps the small, faster box.
  const overpassBbox = bboxFor({
    minX: core.minX - TILE_MARGIN,
    maxX: core.maxX + TILE_MARGIN,
    minZ: core.minZ - TILE_MARGIN,
    maxZ: core.maxZ + TILE_MARGIN,
  });
  // PLUTO rides beside the OSM pull, never after it: measured 0.9-8 s a
  // tile, so a serial fetch would tax every first visit for evidence the
  // OSM wait already covers. A failed feed answers no lots and the tile
  // stands on OSM alone, exactly as v15 did.
  let degraded = false;
  const plutoLots = fetchPlutoLots(core, signal, deps).catch(() => { degraded = true; return []; });
  // Venue identity registers ride beside the OSM pull too (Phase
  // 2): SLA liquor licenses and DCWP businesses, bounded and
  // fail-soft — a feed that does not answer degrades the tile so
  // it re-pulls soon, and never holds the street closed.
  const venueBox = bboxFor({
    minX: core.minX - 80, maxX: core.maxX + 80,
    minZ: core.minZ - 80, maxZ: core.maxZ + 80,
  });
  const projectLatLon = (lat: number, lon: number) => ({
    x: (lon - ORIGIN.lon) * METERS_PER_LON,
    z: -(lat - ORIGIN.lat) * METERS_PER_LAT,
  });
  const venueDeps = { fetchFn: deps.fetchFn, userAgent: USER_AGENT };
  const slaLicenses = fetchSlaLicenses(
    venueBox, projectLatLon, withTimeout(signal, 14_000), venueDeps,
  ).catch(() => { if (!signal.aborted) degraded = true; return []; });
  const dcwpBusinesses = fetchDcwpBusinesses(
    venueBox, projectLatLon, withTimeout(signal, 14_000), venueDeps,
  ).catch(() => { if (!signal.aborted) degraded = true; return []; });
  // The Overture pack unpacks once per process, beside the OSM
  // pull rather than after it; later pulls read the resolved
  // record. A runtime that cannot unpack enriches nothing and
  // the tile stands on OSM alone, as it did before the extract.
  const overture = loadOverture();
  let elements: RawElement[] | null = null;
  let source = "osm-api";
  let osmTimestamp: string | null = null;
  let osmError = "no answer";
  for (let attempt = 0; attempt < 2 && !elements; attempt++) {
    try {
      elements = await fetchOsmApi(bbox, signal, deps.fetchFn);
    } catch (error) {
      signal.throwIfAborted();
      osmError = error instanceof Error ? error.message : String(error);
      // A 400 that survived quadrant splitting (see fetchOsmApi) will
      // fail identically again, so go straight to Overpass.
      const status = (error as { status?: number })?.status;
      if (status === 400 || status === 404) break;
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, deps.retryDelayMs ?? 900));
    }
  }
  if (!elements) {
    try {
      const result = await fetchOverpass(overpassBbox, signal, deps.fetchFn);
      elements = result.elements;
      osmTimestamp = result.osmTimestamp;
      source = "overpass";
    } catch (error) {
      signal.throwIfAborted();
      const overpassError = error instanceof Error ? error.message : String(error);
      throw new Error(`OpenStreetMap API: ${osmError}; Overpass: ${overpassError}`);
    }
  }
  const world = transform(tx, tz, elements);
  enrichWithOverture(world.places, tx, tz, await overture);
  const matchedLots = enrichWithPluto(world.buildings, await plutoLots);
  enrichPlacesWithPluto(world, matchedLots);
  // Commons first where a strict image exists, PLUTO as fallback. Bounded
  // and fail-soft inside; a Commons outage never blocks a tile.
  signal.throwIfAborted();
  // Cosmetic traits only, so Commons gets 15 s of the tile's own
  // deadline and the caller's signal through every stage — never an
  // unbounded tail past a refresh that was told to stop. The FISP
  // facade filings ride beside it on the same terms: one bounded
  // Socrata query over the eligible blocks, cached in the tile
  // payload, a failed feed degrading the tile rather than the street.
  await Promise.all([
    enrichWithCommons(world.buildings, core, withTimeout(signal, 15_000), deps.fetchFn)
      .catch(() => { if (!signal.aborted) degraded = true; return null; }),
    enrichWithFisp(world.buildings, matchedLots, signal, deps)
      .catch(() => { if (!signal.aborted) degraded = true; return null; }),
    enrichWithLotData(world.buildings, matchedLots, signal, deps)
      .catch(() => { if (!signal.aborted) degraded = true; return null; }),
    (async () => {
      const qids = world.places.flatMap((place) => {
        const trait = place.traits.find((t) => t.startsWith("wikidata:"));
        return trait ? [trait.slice("wikidata:".length)] : [];
      });
      const [sla, dcwp, wikidata] = await Promise.all([
        slaLicenses, dcwpBusinesses,
        qids.length
          ? fetchWikidataInstances(qids, withTimeout(signal, 14_000), venueDeps)
              .catch(() => {
                if (!signal.aborted) degraded = true;
                return new Map<string, string[]>();
              })
          : Promise.resolve(new Map<string, string[]>()),
      ]);
      const stats = enrichPlacesWithVenueSources(world.places, sla, dcwp, wikidata);
      if (stats.slaDiscarded || stats.dcwpDiscarded) {
        console.debug(
          `[venue] tile ${tx},${tz}: SLA matched ${stats.slaMatched} discarded ${stats.slaDiscarded}; ` +
          `DCWP matched ${stats.dcwpMatched} discarded ${stats.dcwpDiscarded}; ` +
          `Wikidata ${stats.wikidataMatched}`);
      }
    })().catch(() => { if (!signal.aborted) degraded = true; return null; }),
  ]);
  signal.throwIfAborted();
  // An empty tile is real geography, not a failure: the region's
  // northwest corner (-3,-2) is Hudson River water with a ferry route
  // and nothing to build. Rejecting it left that tile missing forever,
  // and every re-pull inside twelve hours then tried only that one
  // tile, failed it, and reported the whole city as unpullable. Only
  // the Times Square tile coming back empty means the source failed.
  if (tx === SPAWN_TILE.tx && tz === SPAWN_TILE.tz &&
      !world.buildings.length && !world.roads.length) {
    throw new Error("OpenStreetMap returned an empty Times Square tile");
  }
  return {
    payload: JSON.stringify(world),
    source,
    osmTimestamp,
    buildings: world.buildings.length,
    degraded,
  };
}

/** The refresh pass. Five boroughs are 3,744 possible tiles, so nobody
 * pre-downloads New York: a tile nobody has visited is pulled live the
 * first time somebody goes there, and the daily job re-pulls the oldest
 * stored tiles in a bounded rotation. A tile that fails keeps its previous snapshot and is named in
 * the outcome; the pass only fails outright when nothing at all could be
 * pulled and nothing was already current. A city that is already fresh
 * is a success with zero updates, never "the source returned no data". */
interface PullOutcome {
  tiles: { tx: number; tz: number; snapshot: Snapshot }[];
  checked: number;
  skipped: number;
  failures: string[];
}
async function pullRegion(ctx: Ctx, force: boolean, center?: { tx: number; tz: number }) {
  const db = ctx.db<typeof schema>();
  let outcome: PullOutcome = { tiles: [], checked: 0, skipped: 0, failures: [] };
  try {
    const status = await refreshData<PullOutcome>(ctx, WORLD_REFRESH, {
      label: "the map data",
      // A bounded daily rotation at a few seconds a tile, four at a time.
      // This never blocks an ordinary page open — the page serves the store.
      timeoutMs: center ? 240_000 : 570_000,
      isEmpty: (data) => data.checked === 0,
      fetch: async (signal) => {
        // Only the version prefix, never the payload itself: this ran
        // `select *` over every stored tile (each hundreds of KB to
        // MBs) on every daily run and every manual re-pull, just to
        // read `{"v":12,` and a timestamp.
        const rows = await db.select({
          areaId: schema.worldSnapshots.areaId,
          fetchedAt: schema.worldSnapshots.fetchedAt,
          payload: sql<string>`substr(${schema.worldSnapshots.payload}, 1, 12)`,
        }).from(schema.worldSnapshots);
        const current = (r: (typeof rows)[number]) =>
          r.payload.startsWith(`{"v":${TILE_VERSION},`) &&
          Date.now() - r.fetchedAt.getTime() < 20 * 60 * 60 * 1000;
        let tiles: { tx: number; tz: number }[];
        let wanted: { tx: number; tz: number }[];
        let skipped = 0;
        if (center) {
          // A manual re-pull is one neighborhood: the tile the player is
          // standing in plus its immediate neighbors, never a city.
          tiles = regionTiles().filter(
            (t) => Math.abs(t.tx - center.tx) <= 1 && Math.abs(t.tz - center.tz) <= 1,
          );
          tiles.sort((a, b) =>
            (a.tx - center.tx) ** 2 + (a.tz - center.tz) ** 2 -
            ((b.tx - center.tx) ** 2 + (b.tz - center.tz) ** 2));
          const fresh = new Set(rows.filter(current).map((r) => r.areaId));
          wanted = force ? tiles : tiles.filter(({ tx, tz }) => !fresh.has(tileId(tx, tz)));
          skipped = tiles.length - wanted.length;
        } else {
          // The scheduled daily job: every stored tile that is stale or
          // from an older recipe, oldest first, capped so one run is a
          // polite OpenStreetMap citizen and always finishes. Tiles past
          // the cap are first in line tomorrow; unvisited ground needs no
          // refresh because its first pull is live.
          const stored = rows.flatMap((r) => {
            const m = /^tile:(-?\d+),(-?\d+)$/.exec(r.areaId);
            if (!m) return [];
            const tx = Number(m[1]);
            const tz = Number(m[2]);
            return inRegion(tx, tz) ? [{ tx, tz, row: r }] : [];
          });
          tiles = stored.map(({ tx, tz }) => ({ tx, tz }));
          const stale = stored
            .filter(({ row }) => force || !current(row))
            .sort((a, b) => a.row.fetchedAt.getTime() - b.row.fetchedAt.getTime());
          wanted = stale.slice(0, 288).map(({ tx, tz }) => ({ tx, tz }));
          skipped = tiles.length - wanted.length;
          if (!tiles.length) {
            // A brand-new city: Times Square and its neighbors are enough
            // to open the doors; the boroughs arrive as they are visited.
            tiles = regionTiles().filter((t) => Math.abs(t.tx) <= 1 && Math.abs(t.tz) <= 1);
            wanted = tiles;
            skipped = 0;
          }
        }
        outcome = { tiles: [], checked: tiles.length, skipped, failures: [] };
        let next = 0;
        const worker = async () => {
          while (next < wanted.length) {
            const { tx, tz } = wanted[next++] as { tx: number; tz: number };
            signal.throwIfAborted();
            try {
              const gen = claimTileWrite(tx, tz);
              const snapshot = await fetchTile(tx, tz, signal);
              signal.throwIfAborted();
              if (!tileWriteCurrent(tx, tz, gen)) continue;
              // Saved the moment it lands: a pull that runs out of time
              // keeps every tile it already fetched, and the next pass
              // only owes the rest.
              await saveTile(ctx, tx, tz, snapshot);
              outcome.tiles.push({ tx, tz, snapshot });
            } catch (error) {
              signal.throwIfAborted();
              outcome.failures.push(
                `area ${tx},${tz}: ${error instanceof Error ? error.message : String(error)}`,
              );
            }
            await new Promise((resolve) => setTimeout(resolve, 150));
          }
        };
        await Promise.all([worker(), worker(), worker(), worker()]);
        if (!outcome.tiles.length && outcome.failures.length) {
          throw new Error(
            `OpenStreetMap could not be pulled for any of ${wanted.length} areas (${outcome.failures[0]})`,
          );
        }
        return outcome;
      },
      // Tiles save incrementally in the fetch above; nothing left to write.
      save: async () => undefined,
    });
    return { status, outcome };
  } catch (error) {
    // refreshData records the failure in its own generic sentence; the
    // player gets the actual reason.
    if (outcome.failures.length && !outcome.tiles.length) {
      throw new Error(
        `OpenStreetMap could not be pulled (${outcome.failures[0]}). Your city is unchanged — try again in a minute.`,
      );
    }
    throw error;
  }
}

type Bbox = { south: number; west: number; north: number; east: number };

const METERS_PER_LAT = 111_320;
const METERS_PER_LON = 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180);

function bboxFor(b: Bounds): Bbox {
  return {
    south: ORIGIN.lat - b.maxZ / METERS_PER_LAT,
    north: ORIGIN.lat - b.minZ / METERS_PER_LAT,
    west: ORIGIN.lon + b.minX / METERS_PER_LON,
    east: ORIGIN.lon + b.maxX / METERS_PER_LON,
  };
}

// The shared descriptive agent lives in guards.ts.

function latLonInRing(p: LatLon, ring: LatLon[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i] as LatLon, b = ring[j] as LatLon;
    if (a.lat > p.lat !== b.lat > p.lat &&
        p.lon < ((b.lon - a.lon) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lon) inside = !inside;
  }
  return inside;
}
/** One relation as building/area elements: an element per outer ring,
 * with the courtyard rings that fall inside it. */
function relationElements(
  id: number, tags: Record<string, string>,
  members: { role: string; pts: LatLon[] }[],
): RawElement[] {
  // Buildings keep the ring guard; ground areas (water, parks) arrive
  // clipped by the request box and are clipped to the tile core in the
  // transform, so their open shorelines must survive (see guards.ts).
  const isBuilding = !!(tags.building || tags["building:part"]);
  const outers = assembleRings(members
    .filter((m) => ["outer", "outline", ""].includes(m.role)).map((m) => m.pts),
    METERS_PER_LAT, METERS_PER_LON, { allowOpen: !isBuilding });
  const inners = assembleRings(members.filter((m) => m.role === "inner").map((m) => m.pts),
    METERS_PER_LAT, METERS_PER_LON);
  return outers.map((pts, i) => ({
    id: outers.length > 1 ? id * 100 + i : id,
    kind: "way" as const, tags, pts,
    open: ringIsOpen(pts, METERS_PER_LAT, METERS_PER_LON),
    holes: inners.filter((h) => h[0] && latLonInRing(h[0], pts)),
  }));
}
const isRelationWorthKeeping = (t: Record<string, string>) =>
  !!(t.building || t["building:part"] || areaKind(t));
/** A relation member is suppressed only when the relation actually
 * replaces it. Building-relation walls are the building; but the
 * American Museum of Natural History is mapped as the INNER ring of
 * Theodore Roosevelt Park, and the same class waits at the Met in
 * Central Park and every museum, zoo, campus and hospital building a
 * park or grounds relation cuts out of itself. Suppressing every
 * member deleted the whole complex and left Hayden Planetarium a
 * freestanding shop shed in a grass void. A way with its own building,
 * highway or aeroway tags survives an area relation; untagged park
 * rings still draw once, as the park. A barrier way survives too:
 * a park's outer ring that is also its mapped wall/fence is both
 * the boundary and the enclosure, and suppressing it deleted the
 * wall the relation was supposed to carry. */
const relationMemberSuppressed = (
  id: number, tags: Record<string, string>,
  buildingMembers: Set<number>, areaMembers: Set<number>,
) => buildingMembers.has(id) ||
  (areaMembers.has(id) && !tags.building && !tags["building:part"] && !tags.highway && !tags.aeroway && !tags.barrier);

/** A canopy roof relation never swallows the building under it.
 * The Fulton Market Building (OSM way 278084740, 11 Fulton
 * Street, host of IPIC Theaters) is mapped as the INNER member
 * of a building=roof multipolygon (relation 15090497): the
 * relation is the canopy ring around it, the member is the
 * building. Suppressing every building-relation member deleted
 * the host from every Seaport tile and left the cinema's door
 * with no building (audit high-severity door, 2026-12-27). A
 * member way carrying its own non-roof building tag survives a
 * roof relation; untagged courtyard rings and roof members
 * still draw once, as the relation. */
const roofRelationSparesMember = (
  relationTags: Record<string, string>,
  memberTags: Record<string, string> | undefined,
) => (relationTags.building === "roof" ||
    relationTags["building:part"] === "roof") &&
  !!memberTags?.building && memberTags.building !== "roof";

async function fetchOverpass(
  bbox: Bbox,
  signal: AbortSignal,
  fetchFn: FetchFn = fetch,
): Promise<{ elements: RawElement[]; osmTimestamp: string | null }> {
  const b = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`;
  const query =
    `[out:json][timeout:75];(` +
    `way["building"](${b});` +
    `way["building:part"](${b});` +
    `relation["building"](${b});` +
    `relation["building:part"](${b});` +
    // Area relations too: a big park/airfield mapped as a multipolygon
    // (Van Cortlandt, JFK) arrived as untagged member ways when only
    // building relations were asked for, and its ground read as harbor.
    `relation["leisure"](${b});` +
    `relation["landuse"](${b});` +
    `relation["natural"](${b});` +
    `relation["aeroway"](${b});` +
    `relation["amenity"~"^(parking|fountain|ferry_terminal|bus_station)$"](${b});` +
    `relation["tourism"~"^(zoo|aquarium|theme_park)$"](${b});` +
    `way["highway"~"^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|residential|living_street|pedestrian|unclassified|service|footway|cycleway|path|steps)$"](${b});` +
    `node["name"]["amenity"](${b});` +
    `node["name"]["shop"](${b});` +
    `node["name"]["tourism"](${b});` +
    `node["name"]["leisure"](${b});` +
    `node["name"]["office"](${b});` +
    `node["name"]["healthcare"](${b});` +
    `node["name"]["craft"](${b});` +
    `node["name"]["railway"="station"](${b});` +
    `node["name"]["historic"](${b});` +
    `node["name"]["natural"](${b});` +
    `node["name"]["man_made"](${b});` +
    // Street furniture at its real mapped spot: signals, crossings,
    // hydrants, trees, bus stops and subway entrances.
    `node["highway"~"^(traffic_signals|crossing|street_lamp|bus_stop)$"](${b});` +
    `node["emergency"="fire_hydrant"](${b});` +
    `node["natural"="tree"](${b});` +
    `node["railway"="subway_entrance"](${b});` +
    // The furniture and features that make a mapped park itself: benches,
    // fountains, statues, memorials, rocks, picnic tables, drinking water.
    `node["amenity"~"^(bench|fountain|drinking_water|waste_basket)$"](${b});` +
    `node["tourism"="artwork"](${b});` +
    `node["historic"~"^(memorial|monument|castle|fort|ruins)$"](${b});` +
    `node["natural"~"^(rock|stone|peak|spring)$"](${b});` +
    `node["leisure"~"^(picnic_table|firepit)$"](${b});` +
    `way["leisure"~"^(park|garden|pitch|playground|recreation_ground|stadium|golf_course|nature_reserve|dog_park|swimming_pool|track|ice_rink|miniature_golf|sports_centre|water_park|beach_resort)$"](${b});` +
    `way["landuse"~"^(grass|forest|meadow|cemetery|recreation_ground|reservoir|basin|flowerbed|village_green|orchard|vineyard|industrial|commercial|retail|railway|construction|brownfield|greenfield|military|port|depot)$"](${b});` +
    `way["natural"~"^(water|wood|grassland|beach|sand|wetland|scrub|heath|bare_rock|rock|stone)$"](${b});` +
    `way["tourism"~"^(zoo|aquarium|theme_park)$"](${b});` +
    `way["amenity"="fountain"](${b});` +
    `way["amenity"="parking"](${b});` +
    `way["aeroway"~"^(runway|taxiway|aerodrome|apron|helipad)$"](${b});` +
    `way["amenity"~"^(ferry_terminal|bus_station)$"](${b});` +
    `way["leisure"="common"](${b});` +
    `way["name"]["tourism"](${b});` +
    `way["name"]["historic"](${b});` +
    `way["name"]["man_made"~"^(bridge|lighthouse|tower)$"](${b});` +
    // Park enclosure: the mapped perimeter itself. Central Park's
    // schist wall, Prospect Park's fences and hedges, and the gates
    // and named entrances that break them — geometry, not invention.
    `way["barrier"~"^(wall|fence|hedge|retaining_wall)$"](${b});` +
    `node["barrier"~"^(gate|entrance)$"](${b});` +
    `node["entrance"]["name"](${b});` +
    `);out geom;`;
  const url =
    "https://lz4.overpass-api.de/api/interpreter?data=" + encodeURIComponent(query);
  const res = await fetchFn(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: withTimeout(signal, 60_000),
  });
  if (!res.ok) throw new Error(`Overpass answered ${res.status}`);
  const data = (await res.json()) as {
    osm3s?: { timestamp_osm_base?: string };
    elements?: {
      type: string;
      id: number;
      lat?: number;
      lon?: number;
      tags?: Record<string, string>;
      geometry?: LatLon[];
      members?: { type: string; ref: number; role: string; geometry?: LatLon[] }[];
    }[];
  };
  if (!Array.isArray(data.elements)) throw new Error("Overpass returned a malformed answer");
  return {
    osmTimestamp: data.osm3s?.timestamp_osm_base ?? null,
    elements: (() => {
      const buildingMembers = new Set<number>();
      const areaMembers = new Set<number>();
      const relations: RawElement[] = [];
      const wayTags = new Map((data.elements ?? [])
        .filter((e) => e.type === "way")
        .map((e) => [e.id, e.tags ?? {}] as const));
      for (const e of data.elements ?? []) {
        if (e.type !== "relation" || !isRelationWorthKeeping(e.tags ?? {})) continue;
        const membersOf = e.tags?.building || e.tags?.["building:part"] ? buildingMembers : areaMembers;
        const members = (e.members ?? [])
          .filter((m) => m.type === "way" && m.geometry && ["outer", "inner", "outline", ""].includes(m.role))
          .map((m) => {
            if (!roofRelationSparesMember(e.tags ?? {}, wayTags.get(m.ref)))
              membersOf.add(m.ref);
            return { role: m.role, pts: m.geometry as LatLon[] };
          });
        relations.push(...relationElements(e.id, e.tags ?? {}, members));
      }
      return [...relations, ...(data.elements ?? [])
        .filter((e) => e.type !== "relation" && !relationMemberSuppressed(e.id, e.tags ?? {}, buildingMembers, areaMembers))
        .map((e) => ({
          id: e.id,
          kind: e.type === "node" ? ("node" as const) : ("way" as const),
          tags: e.tags ?? {},
          pts: e.geometry ?? (e.lat != null && e.lon != null ? [{ lat: e.lat, lon: e.lon }] : []),
        }))];
    })(),
  };
}

type OsmApiElement = {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  nodes?: number[];
  members?: { type: string; ref: number; role: string }[];
  tags?: Record<string, string>;
};

/** Raw /map elements for one box. A dense 520 m halo can pass the API's
 * 50,000-node cap (400); splitting into quadrants and merging by
 * type+id BEFORE relation assembly keeps multipolygon buildings and
 * open shorelines whole, where converting each quadrant separately
 * would duplicate or truncate rings at the quadrant seams. Quadrants
 * run sequentially: the daily rotation already runs four tiles at
 * once, and sixteen simultaneous /map calls would be rude to a free
 * service and a memory spike on a small server. */
async function fetchOsmApiRaw(bbox: Bbox, signal: AbortSignal, depth = 0, fetchFn: FetchFn = fetch): Promise<OsmApiElement[]> {
  const url =
    `https://api.openstreetmap.org/api/0.6/map.json?bbox=` +
    `${bbox.west},${bbox.south},${bbox.east},${bbox.north}`;
  const res = await fetchFn(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: withTimeout(signal, 32_000),
  });
  if (res.status === 400 && depth < 2) {
    await res.body?.cancel().catch(() => undefined);
    const midLat = (bbox.south + bbox.north) / 2;
    const midLon = (bbox.west + bbox.east) / 2;
    const merged = new Map<string, OsmApiElement>();
    for (const quadrant of [
      { south: bbox.south, west: bbox.west, north: midLat, east: midLon },
      { south: bbox.south, west: midLon, north: midLat, east: bbox.east },
      { south: midLat, west: bbox.west, north: bbox.north, east: midLon },
      { south: midLat, west: midLon, north: bbox.north, east: bbox.east },
    ]) {
      for (const e of await fetchOsmApiRaw(quadrant, signal, depth + 1, fetchFn)) {
        merged.set(`${e.type}:${e.id}`, e);
      }
    }
    return [...merged.values()];
  }
  if (!res.ok) throw Object.assign(new Error(`OpenStreetMap answered ${res.status}`), { status: res.status });
  const data = (await res.json()) as { elements?: OsmApiElement[] };
  // A parseable answer with no element list is garbage, not an empty
  // tile: returning [] saved a
  // hole in the city as if the map had said "nothing here". Throwing
  // sends the pull to its retry and then to Overpass, like a 500.
  if (!Array.isArray(data.elements))
    throw new Error("OpenStreetMap returned a malformed answer");
  return data.elements;
}

async function fetchOsmApi(bbox: Bbox, signal: AbortSignal, fetchFn: FetchFn = fetch): Promise<RawElement[]> {
  const elements = await fetchOsmApiRaw(bbox, signal, 0, fetchFn);
  const nodes = new Map<number, LatLon>();
  for (const e of elements) {
    if (e.type === "node" && e.lat != null && e.lon != null) {
      nodes.set(e.id, { lat: e.lat, lon: e.lon });
    }
  }
  const out: RawElement[] = [];
  // Relation buildings and areas first, so their member ways are not
  // also extruded as separate outlines.
  const wayPts = new Map<number, LatLon[]>();
  for (const e of elements) {
    if (e.type !== "way") continue;
    wayPts.set(e.id, (e.nodes ?? [])
      .map((id) => nodes.get(id)).filter((q): q is LatLon => q != null));
  }
  const buildingMembers = new Set<number>();
  const areaMembers = new Set<number>();
  const wayTags = new Map(elements
    .filter((e) => e.type === "way")
    .map((e) => [e.id, e.tags ?? {}] as const));
  for (const e of elements) {
    const tags = e.tags ?? {};
    if (e.type !== "relation" || !isRelationWorthKeeping(tags)) continue;
    const membersOf = tags.building || tags["building:part"] ? buildingMembers : areaMembers;
    const members = (e.members ?? [])
      .filter((m) => m.type === "way" && ["outer", "inner", "outline", ""].includes(m.role))
      .flatMap((m) => {
        const pts = wayPts.get(m.ref);
        if (!pts || pts.length < 2) return [];
        if (!roofRelationSparesMember(tags, wayTags.get(m.ref)))
          membersOf.add(m.ref);
        return [{ role: m.role, pts }];
      });
    out.push(...relationElements(e.id, tags, members));
  }
  for (const e of elements) {
    const tags = e.tags ?? {};
    // Park enclosure geometry rides this path too. This is the
    // PRIMARY pull (Overpass is the fallback), and v27 added
    // barrier ways/gate nodes only to the Overpass query: every
    // stored v27 tile (73 of 73, measured 2026-12-26) came from
    // here with barriers: [] — Central Park had no wall on either
    // side while its named gates, which pass the name filter
    // below, arrived fine. Barrier ways and gate/entrance nodes
    // are kept by the same tags the Overpass query asks for.
    const barrierWay = ["wall", "fence", "hedge", "retaining_wall"].includes(tags.barrier ?? "");
    const gateNode = tags.barrier === "gate" || tags.barrier === "entrance" ||
      (!!tags.entrance && !!tags.name);
    if (e.type === "way" && !relationMemberSuppressed(e.id, tags, buildingMembers, areaMembers) && (tags.building || tags["building:part"] || tags.highway || tags.aeroway || areaKind(tags) || barrierWay || (tags.name && (tags.tourism || tags.historic || tags.man_made)))) {
      const pts = (e.nodes ?? [])
        .map((id) => nodes.get(id))
        .filter((p): p is LatLon => p != null);
      if (pts.length >= 2) out.push({ id: e.id, kind: "way", tags, pts });
    } else if (
      e.type === "node" &&
      e.lat != null &&
      e.lon != null &&
      (tags.name || propKind(tags) || gateNode)
    ) {
      out.push({ id: e.id, kind: "node", tags, pts: [{ lat: e.lat, lon: e.lon }] });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Transform: lat/lon -> local meters (x east, z south, origin at area center)
// ---------------------------------------------------------------------------

const ROAD_WIDTHS: Record<string, number> = {
  motorway: 14.5,
  motorway_link: 7,
  trunk: 15,
  trunk_link: 7,
  primary: 21,
  primary_link: 7.5,
  secondary: 17,
  secondary_link: 7.5,
  tertiary: 13,
  tertiary_link: 7,
  residential: 11.5,
  living_street: 9,
  unclassified: 10,
  service: 6,
  pedestrian: 9,
  footway: 3.6,
  cycleway: 3.2,
  path: 3.4,
  steps: 3,
  runway: 45,
  taxiway: 18,
};

/** Named nodes worth a sign in the world, by the tag that names their kind. */
const POI_KEYS = ["amenity", "shop", "tourism", "leisure", "historic", "railway", "office", "healthcare", "craft"] as const;
/** OSM subtype tags are the difference between a nail salon and a hair
 * salon (shop=beauty + beauty=nails), a sushi counter and a pizzeria,
 * a dentist and a clinic. Dropping them made the client guess. */
function poiSubtype(tags: Record<string, string>): string | null {
  const raw = tags.beauty ?? tags.cuisine ?? tags["healthcare:speciality"] ?? tags.sport ??
    tags.information ?? tags["shop:type"] ?? tags["amenity:type"] ?? tags.craft ?? tags.office;
  return raw?.trim().toLowerCase().slice(0, 48) || null;
}
/** Building values that are themselves a named, enterable place.
 * A school mapped building=school with a name and no amenity tag
 * used to ship as a named footprint with no place and no door
 * (Stephen Gaynor, 2026-12-23); the same hole swallowed named
 * hotels, retail, civic and worship buildings citywide. Generic
 * residential/office values stay out: homes and offices have
 * their own door systems, and a tenant list is not a place. */
const BUILDING_PLACE_KINDS = new Set([
  "school", "college", "university", "kindergarten", "hotel", "hostel",
  "retail", "supermarket", "department_store", "mall", "commercial",
  "hospital", "library", "museum", "theatre", "cinema", "church",
  "chapel", "mosque", "synagogue", "temple", "cathedral", "public",
  "civic", "train_station", "stadium", "sports_centre", "gymnasium",
  "fire_station", "police", "courthouse", "townhall", "post_office",
  "warehouse", "industrial", "parking", "garage", "construction",
]);
function poiKind(tags: Record<string, string>): string | null {
  const strongAmenity = new Set(["restaurant","fast_food","cafe","bar","pub","pharmacy","bank","hospital","clinic","doctors","dentist","library","theatre","cinema","place_of_worship","school","college","university","kindergarten","post_office","fuel","police","fire_station","townhall","courthouse","community_centre","social_facility","nightclub","arts_centre","marketplace","veterinary"]);
  if (tags.shop && !(tags.amenity && strongAmenity.has(tags.amenity))) return tags.shop;
  if (tags.healthcare && !tags.amenity) return tags.healthcare;
  const key = POI_KEYS.find((k) => tags[k]);
  if (key) return tags[key] ?? null;
  const building = (tags.building ?? "").trim().toLowerCase();
  return BUILDING_PLACE_KINDS.has(building) ? building : null;
}
const POI_SKIP = new Set([
  "parking",
  "parking_entrance",
  "atm",
  "waste_basket",
  "bench",
  "bicycle_parking",
  "toilets",
  "post_box",
  "telephone",
  "vending_machine",
  "clock",
  "fountain",
  "drinking_water",
  "recycling",
  "loading_dock",
  "taxi",
  "car_rental",
  "charging_station",
]);

function osmAddress(tags: Record<string,string>): string | null {
  const a = [tags["addr:housenumber"], tags["addr:street"]].filter(Boolean).join(" ").trim();
  return a.slice(0,64) || null;
}
function osmMinHeight(tags: Record<string,string>): number {
  const h = Number.parseFloat(tags.min_height ?? "");
  if (Number.isFinite(h) && h > 0) return Math.min(380,h);
  const l = Number.parseFloat(tags["building:min_level"] ?? tags.min_level ?? "");
  return Number.isFinite(l) && l > 0 ? Math.min(380,l*3.15) : 0;
}
/** Street furniture OpenStreetMap maps as nodes, kept at its real spot. */
function propKind(tags: Record<string, string>): string | null {
  if (tags.highway === "traffic_signals") return "traffic_signals";
  if (tags.highway === "crossing") return "crossing";
  if (tags.highway === "street_lamp") return "street_lamp";
  if (tags.highway === "bus_stop") return "bus_stop";
  if (tags.emergency === "fire_hydrant") return "hydrant";
  if (tags.natural === "tree") return "tree";
  if (tags.railway === "subway_entrance") return "subway_entrance";
  if (["bench","fountain","drinking_water","waste_basket"].includes(tags.amenity ?? "")) return tags.amenity ?? null;
  if (tags.tourism === "artwork") return "artwork";
  if (["memorial","monument","castle","fort","ruins"].includes(tags.historic ?? "")) return tags.historic ?? null;
  if (["rock","stone","peak","spring"].includes(tags.natural ?? "")) return tags.natural ?? null;
  if (["picnic_table","firepit"].includes(tags.leisure ?? "")) return tags.leisure ?? null;
  return null;
}

/** An OSM colour tag worth trusting: a hex value or a plain color word. */
function osmColour(value: string | undefined): string | null {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  return /^#[0-9a-f]{3}([0-9a-f]{3})?$/.test(v) || /^[a-z]{3,20}$/.test(v) ? v : null;
}

/** The year a building went up, from its OSM start_date, when mapped. */
function osmYear(value: string | undefined): number | null {
  const year = Number.parseInt((value ?? "").slice(0, 4), 10);
  return Number.isFinite(year) && year >= 1700 && year <= 2035 ? year : null;
}

/** Green and blue ground the map records, kept as the thing it actually
 * is. Collapsing woods, lawns, gardens, cemeteries, pools and dog runs
 * into one "park" is how Central Park became a flat green void: the client
 * had no way to know where the trees, open lawn or water belonged. */
function areaKind(tags: Record<string, string>): string | null {
  // A fountain basin is often tagged natural=water as well; the
  // specific thing wins over the generic water, or the Unisphere's
  // fountain arrives as harbor. The client repairs tiles stored
  // before this ordering by name, so no recipe bump rides on it.
  if (tags.amenity === "fountain" || tags.water === "fountain" ||
      tags.water === "reflecting_pool") return "fountain";
  if (tags.leisure === "swimming_pool" || tags.leisure === "water_park") return "pool";
  if (tags.natural === "water" || tags.natural === "wetland" ||
      tags.landuse === "reservoir" || tags.landuse === "basin") return "water";
  if (tags.natural === "beach" || tags.natural === "sand") return "sand";
  if (tags.leisure === "playground") return "playground";
  if (tags.leisure === "pitch") return "pitch";
  if (tags.leisure === "track") return "track";
  if (tags.leisure === "ice_rink") return "rink";
  if (tags.leisure === "dog_park") return "dog_park";
  if (tags.leisure === "golf_course" || tags.leisure === "miniature_golf") return "golf";
  if (tags.leisure === "garden" || tags.landuse === "flowerbed") return "garden";
  if (tags.landuse === "cemetery") return "cemetery";
  if (tags.natural === "wood" || tags.landuse === "forest" || tags.landuse === "orchard") return "wood";
  if (tags.natural === "scrub" || tags.natural === "heath") return "scrub";
  if (["bare_rock","rock","stone"].includes(tags.natural ?? "")) return "rock";
  if (tags.landuse === "grass" || tags.landuse === "meadow" ||
      tags.landuse === "village_green" || tags.natural === "grassland") return "lawn";
  if (["zoo","aquarium","theme_park"].includes(tags.tourism ?? "")) return tags.tourism ?? "park";
  if (tags.amenity === "parking" && !["underground", "multi-storey", "rooftop", "covered"].includes(tags.parking ?? "")) return "parking";
  if (["park","recreation_ground","nature_reserve","beach_resort","sports_centre","common"].includes(tags.leisure ?? "") ||
      tags.landuse === "recreation_ground" || tags.landuse === "vineyard") return "park";
  // Ground that is plainly land but was never fetched, so the client
  // read it as harbor: the airfield itself and its aprons (JFK's
  // runways stood in navy water), industrial/rail/port land, and
  // terminal grounds (St. George). Drawn as concrete ground and
  // claimed dry like a parking field.
  if (tags.aeroway === "aerodrome" || tags.aeroway === "apron" || tags.aeroway === "helipad") return "apron";
  if (["industrial","commercial","retail","railway","construction","brownfield","military","port","depot"].includes(tags.landuse ?? "") ||
      tags.amenity === "ferry_terminal" || tags.amenity === "bus_station") return "ground";
  if (tags.landuse === "greenfield") return "lawn";
  return null;
}

/** A mapped speed limit/** A mapped speed limit in m/s, when OpenStreetMap records one. */
function osmSpeed(value: string | undefined): number | null {
  if (!value) return null;
  const n = Number.parseFloat(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  const ms = /mph/i.test(value) ? n * 0.44704 : n / 3.6;
  return Math.round(Math.min(36, Math.max(3, ms)) * 10) / 10;
}

type Pt = [number, number];

function inBounds(x: number, z: number, b: Bounds): boolean {
  return x >= b.minX && x < b.maxX && z >= b.minZ && z < b.maxZ;
}

/** Clip a polyline to a rectangle, keeping each surviving run whole so a
 * street that leaves and re-enters a tile stays two honest pieces. */
function clipLine(pts: Pt[], b: Bounds): Pt[][] {
  const runs: Pt[][] = [];
  let run: Pt[] = [];
  const flush = () => {
    if (run.length >= 2) runs.push(run);
    run = [];
  };
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i] ?? [0, 0];
    const [bx, bz] = pts[i + 1] ?? [0, 0];
    // Liang-Barsky
    let t0 = 0;
    let t1 = 1;
    const dx = bx - ax;
    const dz = bz - az;
    let ok = true;
    for (const [p, q] of [
      [-dx, ax - b.minX],
      [dx, b.maxX - ax],
      [-dz, az - b.minZ],
      [dz, b.maxZ - az],
    ] as [number, number][]) {
      if (p === 0) {
        if (q < 0) ok = false;
        continue;
      }
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) ok = false;
    }
    if (!ok) {
      flush();
      continue;
    }
    const start: Pt = [ax + dx * t0, az + dz * t0];
    const end: Pt = [ax + dx * t1, az + dz * t1];
    const last = run[run.length - 1];
    if (!last || Math.hypot(last[0] - start[0], last[1] - start[1]) > 0.01) {
      flush();
      run.push(start);
    }
    run.push(end);
    if (t1 < 1) flush();
  }
  flush();
  return runs;
}

/** Clip a polygon to a rectangle (Sutherland-Hodgman), so Central Park can
 * be owned a tile at a time without any tile carrying the whole park. */
function clipPolygon(pts: Pt[], b: Bounds): Pt[] {
  const edges: { inside: (p: Pt) => boolean; cross: (a: Pt, c: Pt) => Pt }[] = [
    {
      inside: (p) => p[0] >= b.minX,
      cross: (a, c) => [b.minX, a[1] + ((c[1] - a[1]) * (b.minX - a[0])) / (c[0] - a[0] || 1)],
    },
    {
      inside: (p) => p[0] <= b.maxX,
      cross: (a, c) => [b.maxX, a[1] + ((c[1] - a[1]) * (b.maxX - a[0])) / (c[0] - a[0] || 1)],
    },
    {
      inside: (p) => p[1] >= b.minZ,
      cross: (a, c) => [a[0] + ((c[0] - a[0]) * (b.minZ - a[1])) / (c[1] - a[1] || 1), b.minZ],
    },
    {
      inside: (p) => p[1] <= b.maxZ,
      cross: (a, c) => [a[0] + ((c[0] - a[0]) * (b.maxZ - a[1])) / (c[1] - a[1] || 1), b.maxZ],
    },
  ];
  let out = pts;
  for (const edge of edges) {
    const next: Pt[] = [];
    for (let i = 0; i < out.length; i++) {
      const cur = out[i] ?? [0, 0];
      const prev = out[(i + out.length - 1) % out.length] ?? cur;
      if (edge.inside(cur)) {
        if (!edge.inside(prev)) next.push(edge.cross(prev, cur));
        next.push(cur);
      } else if (edge.inside(prev)) {
        next.push(edge.cross(prev, cur));
      }
    }
    out = next;
    if (!out.length) break;
  }
  return out;
}


/** Overture Maps Places enrichment (offline extract, overture.ts).
 * OpenStreetMap stays authoritative for geometry, entrances and names;
 * a confident Overture record matched by normalized name plus distance
 * only repairs a generic kind, a missing subtype (cuisine above all)
 * and a missing brand, before any generic fallback dresses the shop.
 * The same per-tile extract shape is the world-expansion basis: pin a
 * release, DuckDB-extract the new region bbox, ship its tiles. */
const OVERTURE_GENERIC = new Set(["yes","shop","general","retail","commercial","company",
  "office","building","kiosk","store","business","amenity","craft","trade",""]);
/** Broad OSM kinds a confident Overture record may make specific. OSM
 * still owns geometry, entrances and names; this only stops a mapped
 * ice-cream shop, deli or market from inheriting a seated-dining room
 * because OSM called the whole business "restaurant". */
const OVERTURE_REFINEMENTS: Record<string, Set<string>> = {
  restaurant: new Set(["ice_cream","deli","supermarket","convenience","bakery","confectionery","food_court","cafe","bar","pub","fast_food"]),
  cafe: new Set(["ice_cream","deli","bakery","confectionery","supermarket"]),
  fast_food: new Set(["ice_cream","deli","bakery","confectionery","food_court"]),
  convenience: new Set(["supermarket","deli","pharmacy","bakery","alcohol"]),
  food: new Set(["ice_cream","deli","supermarket","bakery","confectionery","butcher","seafood","greengrocer"]),
  beauty: new Set(["nail_salon","hairdresser","beauty_salon","massage"]),
  retail: new Set(["clothes","electronics","pharmacy","supermarket","hardware","books","toys","pet","jewelry"]),
};
function overtureNorm(s: string): string {
  return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/)
    .filter((t) => t && !["the","a","an","inc","llc","corp","co","ltd","nyc","new","york"].includes(t))
    .join(" ");
}
function enrichWithOverture(
  places: { name: string; kind: string; sub: string | null; brand: string | null; traits: string[]; x: number; z: number }[],
  tx: number, tz: number,
  overture: OvertureTiles | null,
): void {
  if (!overture) return;
  type Row = { x: number; z: number; kind: string; sub: string; name: string; brand: string };
  const rows: Row[] = [];
  for (let ix = tx - 1; ix <= tx + 1; ix++) for (let iz = tz - 1; iz <= tz + 1; iz++) {
    const packed = overture[`${ix},${iz}`];
    if (!packed) continue;
    const ox = TILE_OFFSET + ix * TILE_SIZE, oz = TILE_OFFSET + iz * TILE_SIZE;
    for (const line of packed.split("\n")) {
      const [head = "", name = "", brand = ""] = line.split("\t");
      const [dx = "0", dz = "0", kind = "", sub = ""] = head.split(",");
      rows.push({ x: ox + Number(dx), z: oz + Number(dz), kind, sub, name, brand });
    }
  }
  if (!rows.length) return;
  // A place only ever matches a row within 75 m, so rows are
  // bucketed on a 75 m grid and each place reads its own cell and
  // the eight around it. The full scan was places x nine tiles of
  // rows — over a million distance checks a dense tile pull, on
  // the same shared CPU that serves the streets. Candidates are
  // visited in their original row order, so a tied score still
  // keeps the row it always kept: the answer is identical, only
  // the wasted checks are gone.
  const CELL = 75;
  const buckets = new Map<string, number[]>();
  rows.forEach((r, i) => {
    const key = `${Math.floor(r.x / CELL)},${Math.floor(r.z / CELL)}`;
    const list = buckets.get(key);
    if (list) list.push(i);
    else buckets.set(key, [i]);
  });
  for (const p of places) {
    // Phase 2: every place gets its Overture evidence scored, not
    // only generic kinds — a specific OSM kind with a confident
    // Overture category is structured evidence for the resolver.
    // Mutations stay exactly as before; only traits are added.
    const n = overtureNorm(p.name);
    if (n.length < 2) continue;
    const tokens = new Set(n.split(" "));
    let best: Row | null = null, bestScore = 0, bestRaw = 0, bestDistance = Infinity;
    const gx = Math.floor(p.x / CELL), gz = Math.floor(p.z / CELL);
    const candidateIdx: number[] = [];
    for (let ix = gx - 1; ix <= gx + 1; ix++) {
      for (let iz = gz - 1; iz <= gz + 1; iz++) {
        const list = buckets.get(`${ix},${iz}`);
        if (list) candidateIdx.push(...list);
      }
    }
    candidateIdx.sort((a, b) => a - b);
    for (const ri of candidateIdx) {
      const r = rows[ri] as Row;
      const d = Math.hypot(r.x - p.x, r.z - p.z);
      if (d > 75) continue;
      let score = 0;
      if (r.name === n) score = 100;
      else if (n.length >= 6 && r.name.length >= 6 && (r.name.includes(n) || n.includes(r.name))) score = 82;
      else {
        const rt = r.name.split(" ");
        const shared = rt.filter((t) => tokens.has(t)).length;
        const j = shared / Math.max(1, new Set([...tokens, ...rt]).size);
        if (j >= 0.6) score = 55 + j * 25;
      }
      if (!score) continue;
      const raw = score;
      score -= d * 0.35;
      if (score > bestScore) { bestScore = score; best = r; bestRaw = raw; bestDistance = d; }
    }
    if (!best) continue;
    const confident = bestRaw >= 82 && bestDistance <= 50;
    if (best.kind && (OVERTURE_GENERIC.has(p.kind) ||
        (confident && OVERTURE_REFINEMENTS[p.kind]?.has(best.kind)))) p.kind = best.kind;
    if (best.sub && (!p.sub || (confident && ["food","restaurant","shop","yes"].includes(p.sub)))) p.sub = best.sub;
    if (best.kind) p.traits.push(`overture_kind:${best.kind}`);
    if (best.sub) p.traits.push(`overture_sub:${best.sub.slice(0, 48)}`);
    // Explicit match score for the venue resolver: weak links are
    // discarded there, logged in reasons[], never merged.
    p.traits.push(`overture_match:${Math.max(0, Math.min(1, bestScore / 100)).toFixed(2)}`);
    if (!p.brand && best.brand) p.brand = best.brand;
    p.traits.push(`overture:${OVERTURE_RELEASE}`);
  }
}

function transform(tx: number, tz: number, rawElements: RawElement[]) {
  const droppedOpenDry: string[] = [];
  const keptOpenDry: string[] = [];
  const core = tileBounds(tx, tz);
  const wide: Bounds = {
    minX: core.minX - TILE_MARGIN,
    maxX: core.maxX + TILE_MARGIN,
    minZ: core.minZ - TILE_MARGIN,
    maxZ: core.maxZ + TILE_MARGIN,
  };
  // One meter space for the whole grid, so tiles meet exactly.
  const project = (p: LatLon): Pt => [
    Math.round((p.lon - ORIGIN.lon) * METERS_PER_LON * 10) / 10,
    Math.round(-(p.lat - ORIGIN.lat) * METERS_PER_LAT * 10) / 10,
  ];
  // One malformed record costs that record, never the tile: non-finite
  // or out-of-range vertices drop their element whole (see guards.ts).
  // The fetch halo is wider than the tile (see TILE_FETCH_HALO), so
  // everything whose bounds miss core+margin is dropped here: a long
  // bridge segment crossing the tile keeps its place because its
  // bounds span the tile, while far buildings, places and areas the
  // halo merely glanced at never reach ownership, hosts or drawing.
  const elements = sanitizeElements(rawElements).filter((e) => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const pt of e.pts) {
      const [x, z] = project(pt);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
    return maxX >= wide.minX && minX <= wide.maxX && maxZ >= wide.minZ && minZ <= wide.maxZ;
  });
  const flat = (pts: Pt[]) =>
    pts.flatMap((p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
  const centroid = (pts: Pt[]): Pt => [
    pts.reduce((sum, p) => sum + p[0], 0) / Math.max(1, pts.length),
    pts.reduce((sum, p) => sum + p[1], 0) / Math.max(1, pts.length),
  ];
  const polygonArea = (pts: Pt[]) => {
    let twice = 0;
    pts.forEach(([x, z], i) => {
      const [nx, nz] = pts[(i + 1) % pts.length] ?? [x, z];
      twice += x * nz - nx * z;
    });
    return Math.abs(twice) / 2;
  };

  type TileBuilding = {
    id: number;
    name: string | null;
    kind: string;
    height: number;
    /** True when OSM maps no height/levels and the massing is a plain default. */
    estimated: boolean;
    /** Facade facts OSM records for some buildings; null when unmapped. */
    colour: string | null;
    material: string | null;
    roofColour: string | null;
    /** Year built (OSM start_date), when mapped — drives the facade era. */
    year: number | null;
    levels: number | null;
    roofShape: string | null;
    /** Mapped shop/amenity/office/use on the building way itself. */
    use: string | null;
    minHeight: number;
    part: boolean;
    architecture: string | null;
    address: string | null;
    /** NYC PLUTO building class of the matched tax lot (C6 walkup, D4
     * elevator apartments, O4 office...), filled after the transform. */
    cls: string | null;
    /** The lot sits in a historic district or is a designated landmark. */
    hist: boolean;
    /** Latest FISP facade filing for the lot (over six stories):
     * filed exterior-wall materials/types, filled after PLUTO. */
    fisp?: { m: string; w?: string; o?: string; c?: number; bin?: string };
    /** Posted energy grade from the lot's LL84 benchmarking score. */
    energy?: EnergyGrade;
    /** A permitted sidewalk shed / scaffold stands on this lot today. */
    shed?: boolean;
    scaffold?: boolean;
    /** LPC individual landmark designation on this lot. */
    lpc?: LandmarkSite;
    wiki?: WikiTags;
    commons?: CommonsEvidence;
    pts: number[];
    holes: number[][];
  };
  const buildings: TileBuilding[] = [];
  /** Every building the wide pull can see, owned or not. Only the owned
   * ones ship, but a seam shop can only find its host if the transform
   * looks across the border before it decides who owns what. */
  const buildingCandidates: {
    building: TileBuilding;
    cx: number; cz: number; owned: boolean;
    pts: Pt[]; holes: Pt[][]; bounds: Bounds;
  }[] = [];
  const roads: {
    /** The OpenStreetMap way, so the client can tell one street from its
     * continuation in the next tile. */
    id: number;
    name: string | null;
    cls: string;
    width: number;
    area: boolean;
    /** 1 = one-way along the line, -1 = against it, 0 = two-way. */
    oneway: number;
    /** A mapped bridge/viaduct deck and its relative layer: the client
     * turns these into real elevation, ramps and guardrails. */
    bridge: boolean;
    layer: number;
    ref: string | null;
    speed: number | null;
    pts: number[];
  }[] = [];
  // The name on the sign in the neighborhood's own language, when OSM
  // maps it — never invented from the English name.
  const osmLocalName = (t: Record<string, string>) =>
    (t["name:zh-Hant"] ?? t["name:zh"] ?? t["name:ko"] ?? t["name:ja"] ?? t["name:es"] ?? t["name:ru"] ?? t["name:el"] ?? t["name:it"])
      ?.trim().slice(0, 48) || null;
  const osmTraits = (t: Record<string, string>) => [
    "cuisine","opening_hours","wheelchair","internet_access","outdoor_seating","indoor_seating","takeaway","delivery",
    "reservation","drive_through","bar","microbrewery","brewery","real_ale","sport","air_conditioning","level","floor","capacity","capacity:persons","smoking",
    "diet:vegetarian","diet:vegan","diet:halal","diet:kosher","description","brand","operator","operator:type",
    "stars","rooms","grades","isced:level","ref","religion","school","education","short_name",
    "building:architecture","architecture","roof:shape",
    // Venue identity (Phase 2): brand:wikidata is the strongest
    // brand signal OSM carries; wikidata names the notable venue.
    "brand:wikidata","wikidata","website","contact:website",
  // Hours are a schedule, not a label: cutting every trait at 64
  // characters turned "Su 08:00-22:00" into "22:0" on the door and
  // silently dropped the later rules of any real restaurant week
  // (a live two-neighborhood sample ran to 134 characters). The
  // schedule arrives whole; labels keep their short cap.
  ].flatMap((k) => t[k] ? [`${k}:${t[k].slice(0, k === "opening_hours" ? 320 : 64)}`] : []).slice(0, 24);
  type TilePlace = { id: number; name: string; kind: string; sub: string | null; address: string | null; brand: string | null; localName: string | null; traits: string[]; x: number; z: number };
  /** Places from the whole wide pull, before host ownership is decided.
   * `host` is set only when the place is the building way itself. */
  const placeCandidates: { place: TilePlace; host: number | null }[] = [];
  // The duplicate-place checks below ask "same name within a few
  // metres" for every named element; scanning every candidate so
  // far made a dense tile quadratic in its places. Same-name
  // candidates are the only ones that can answer yes, so they are
  // indexed by name as they arrive — identical verdicts, no scan.
  const placesByName = new Map<string, TilePlace[]>();
  const addPlaceCandidate = (host: number | null, place: TilePlace) => {
    placeCandidates.push({ host, place });
    const list = placesByName.get(place.name);
    if (list) list.push(place);
    else placesByName.set(place.name, [place]);
  };
  const duplicatePlace = (name: string, x: number, z: number, within: number) =>
    (placesByName.get(name) ?? []).some(
      (q) => Math.hypot(q.x - x, q.z - z) < within);
  const props: { id: number; kind: string; x: number; z: number; desc: string | null }[] = [];
  const areas: { kind: string; name: string | null; sub: string | null; pts: number[] }[] = [];
  const barriers: { kind: string; name: string | null; pts: number[] }[] = [];
  const entrances: { name: string | null; kind: string; x: number; z: number }[] = [];
  let barrierPoints = 0;
  /** Park enclosure geometry, clipped to the tile core so seams
   * never double-draw a wall. Point cap keeps a fence-dense tile
   * inside the phone budget; stone is asked for first by the
   * client's planner, so order here is not load-bearing. A way
   * that is both an area and a barrier (a park ring that is its
   * own mapped wall) emits both — the else-if chain below would
   * otherwise keep the lawn and drop the wall. */
  const emitBarrier = (e: RawElement) => {
    const t = e.tags;
    if (!t.barrier ||
        !["wall", "fence", "hedge", "retaining_wall"].includes(t.barrier)) return;
    if (barrierPoints >= 6000) return;
    for (const run of clipLine(e.pts.map(project), core)) {
      if (run.length < 2) continue;
      barrierPoints += run.length;
      barriers.push({ kind: t.barrier, name: t.name?.slice(0, 60) ?? null, pts: flat(run) });
    }
  };

  // The unnamed footways that actually land a bridge walkway: a sidewalk
  // or stair sharing a node with a bridge/layered pedestrian way rides
  // along, so a promenade ends on a street instead of in the air. Ordinary
  // mapped sidewalks still stay out — they would double every curb.
  const deckPedNodes = new Set<string>();
  for (const e of elements) {
    const t = e.tags;
    if (e.kind !== "way" || !["footway", "cycleway", "path", "steps", "pedestrian"].includes(t.highway ?? "")) continue;
    if (!t.bridge && !(Number.parseInt(t.layer ?? "0", 10) > 0)) continue;
    for (const pt of e.pts) deckPedNodes.add(`${pt.lat},${pt.lon}`);
  }

  // Mapped green ground, unclipped, so an unnamed path can prove it is a
  // real park path rather than a sidewalk. Dropping every unnamed footway
  // erased most of Central Park's path network (and Prospect Park's, and
  // Flushing Meadows') while keeping the grass it runs through.
  const greenKinds = new Set(["park","wood","lawn","garden","cemetery","golf","scrub","zoo","aquarium","theme_park","dog_park","playground","pitch","track","pool","rink"]);
  const greenPolys = elements.flatMap((e) => {
    const kind = e.kind === "way" ? areaKind(e.tags) : null;
    if (!kind || !greenKinds.has(kind) || e.pts.length < 4) return [];
    const pts = e.pts.map(project);
    return [{ pts,
      minX: Math.min(...pts.map((q) => q[0])), maxX: Math.max(...pts.map((q) => q[0])),
      minZ: Math.min(...pts.map((q) => q[1])), maxZ: Math.max(...pts.map((q) => q[1])) }];
  });
  const inPolygon = (x: number, z: number, pts: Pt[]) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i] ?? [0,0], b = pts[j] ?? [0,0];
      if ((a[1] > z) !== (b[1] > z) && x < ((b[0]-a[0]) * (z-a[1])) / ((b[1]-a[1]) || 1e-9) + a[0]) inside = !inside;
    }
    return inside;
  };
  const onGreenGround = (pts: Pt[]) => pts.some(([x,z]) =>
    greenPolys.some((g) => x >= g.minX-3 && x <= g.maxX+3 && z >= g.minZ-3 && z <= g.maxZ+3 && inPolygon(x,z,g.pts)));

  const buildingKeys = new Set<string>();
  for (const e of elements) {
    const t = e.tags;
    if (e.kind === "way" && (t.building || t["building:part"]) && e.pts.length >= 4 &&
        // A bridge pylon or anchorage is mapped building=yes with a real
        // height — extruding it put a 94 m office tower with windows
        // across the Williamsburg Bridge deck. The client draws the real
        // towers and cables; a canopy roof is not a building either.
        !t["bridge:support"] && t.building !== "roof" && t["building:part"] !== "roof") {
      // Drop the repeated closing point.
      const pts = e.pts.slice();
      const first = pts[0];
      const last = pts[pts.length - 1];
      if (first && last && first.lat === last.lat && first.lon === last.lon) pts.pop();
      if (pts.length < 3) continue;
      const projected = pts.map(project);
      // The tile that holds the centroid owns the whole building, even when
      // a tower straddles a seam — never half a building, never two.
      const [cx, cz] = centroid(projected);
      const owned = inBounds(cx, cz, core);
      let twiceArea = 0;
      projected.forEach(([x, z], i) => {
        const [nx, nz] = projected[(i + 1) % projected.length] ?? [x, z];
        twiceArea += x * nz - nx * z;
      });
      const area = Math.abs(twiceArea) / 2;
      // A sliver or a collapsed (self-cancelling) outline has no walls
      // worth extruding; its normals are NaN and it flickers as a
      // zero-width wall.
      if (!(area >= 1)) continue;
      // OSM occasionally carries the same footprint twice (outline plus
      // part/import). Two coplanar facades are a flicker machine.
      const buildingKey = `${Math.round(cx * 2)},${Math.round(cz * 2)}:${Math.round(area)}:${projected.length}:${osmMinHeight(t)}:${t.height ?? t["building:levels"] ?? ""}`;
      if (buildingKeys.has(buildingKey)) continue;
      buildingKeys.add(buildingKey);
      const { height, estimated } = buildingHeight(t, area);
      // min_height at or above the roof (common with building:part roofs
      // mapped min_height=40 height=5) inverts the extrusion. Keep at
      // least a metre of mass.
      const rawMin = osmMinHeight(t);
      const minHeight = rawMin >= height - 0.5 ? Math.max(0, height - 1) : rawMin;
      const building: TileBuilding = {
        id: e.id,
        name: t.name ?? null,
        kind: t.building ?? t["building:part"] ?? "yes",
        height,
        estimated,
        colour: osmColour(t["building:colour"] ?? t.colour),
        material: t["building:material"]?.trim().toLowerCase().slice(0, 24) || null,
        roofColour: osmColour(t["roof:colour"]),
        year: osmYear(t.start_date),
        levels: osmLevels(t["building:levels"]),
        roofShape: t["roof:shape"]?.trim().toLowerCase().slice(0, 20) || null,
        // The TKTS booth is building=yes, one level and glass, with
        // shop=ticket on the way. Dropping that use left the client to
        // guess from height alone — and it guessed a suburban ranch.
        use: (t["building:use"] ?? t.shop ?? t.amenity ?? t.tourism ?? t.office ?? t.leisure)
          ?.trim().toLowerCase().slice(0, 32) || null,
        minHeight,
        part: !!t["building:part"] && !t.building,
        architecture: (t["building:architecture"] ?? t.architecture ?? t["roof:material"])?.trim().toLowerCase().slice(0,40) || null,
        address: osmAddress(t),
        cls: null,
        hist: false,
        wiki: parseWikiTags(t),
        pts: flat(projected),
        holes: [],
      };
      const holeRings = (e.holes ?? []).flatMap((ring) => {
        const pts = ring.slice();
        const a = pts[0], b = pts[pts.length - 1];
        if (a && b && a.lat === b.lat && a.lon === b.lon) pts.pop();
        return pts.length >= 3 ? [pts.map(project)] : [];
      });
      building.holes = holeRings.map(flat);
      const hostIndex = buildingCandidates.length;
      buildingCandidates.push({
        building, cx, cz, owned, pts: projected, holes: holeRings,
        bounds: {
          minX: Math.min(...projected.map((q) => q[0])),
          maxX: Math.max(...projected.map((q) => q[0])),
          minZ: Math.min(...projected.map((q) => q[1])),
          maxZ: Math.max(...projected.map((q) => q[1])),
        },
      });
      if (owned) buildings.push(building);
      const wayKind = poiKind(t);
      if (t.name && wayKind && !POI_SKIP.has(wayKind) && inBounds(cx, cz, wide) &&
          !duplicatePlace(t.name, cx, cz, 24)) {
        addPlaceCandidate(hostIndex, { id: e.id, name: t.name, kind: wayKind, sub: poiSubtype(t), address: osmAddress(t), brand: t.brand ?? t.operator ?? null, localName: osmLocalName(t), traits: osmTraits(t), x: cx, z: cz });
      }
    } else if (e.kind === "way" && areaKind(t) && e.pts.length >= 4) {
      // An open way is not a polygon: Sutherland-Hodgman would close
      // it with an invented chord across whatever island, lawn or
      // city block lies between its endpoints — the Roosevelt Island
      // flood, and the same invention for an open park or lawn edge.
      // Open water drops whole (unclaimed ground is water by default
      // on the client, so the river stays a river without the chord),
      // and so does an open dry ring whose chord cuts this tile. But
      // a big park relation whose far boundary fell outside the
      // request box assembles open in every mid-park tile, and
      // dropping it there left its lawns to read as harbor. When the
      // chord misses the tile core entirely it cannot change which
      // core ground is inside the polygon, so that ring keeps its
      // ground. Closed lakes, ponds, parks and lawns keep real rings.
      const openRing = ringIsOpen(e.pts, METERS_PER_LAT, METERS_PER_LON, e.open);
      if (openRing) {
        const kind = areaKind(t);
        if (!openDryRingKeepsCore(kind, openRing, e.pts.map(project), core)) {
          // Open water is expected (rivers, the harbor) and stays
          // silent. A dropped dry area is named in the log below, so
          // a missing park is found there instead of in a play-test.
          if (kind !== "water") droppedOpenDry.push(`${t.name ?? kind} (${e.pts.length} pts)`);
          continue;
        }
        keptOpenDry.push(`${t.name ?? kind} (${e.pts.length} pts)`);
      }
      const clipped = clipPolygon(e.pts.map(project), core);
      if (clipped.length >= 3 && polygonArea(clipped) >= 1) {
        areas.push({ kind: areaKind(t) ?? "park", name: t.name ?? null, sub: (t.water ?? t.sport ?? t.leisure ?? t.landuse ?? t.natural ?? t.tourism ?? t.amenity ?? null)?.slice(0, 40) ?? null, pts: flat(clipped) });
      }
      emitBarrier(e);
    } else if (
      e.kind === "way" &&
      (t.highway || t.aeroway === "runway" || t.aeroway === "taxiway") &&
      ROAD_WIDTHS[t.highway ?? t.aeroway ?? ""] &&
      e.pts.length >= 2
    ) {
      const cls = t.highway ?? t.aeroway ?? "";
      // Tunnels and indoor corridors are not surface streets; a bridge
      // deck is. Ordinary mapped sidewalks would double every curb, so
      // footways and paths ride along only when named or on a structure.
      if (t.tunnel === "yes" || t.tunnel === "building_passage" || t.indoor === "yes") continue;
      if (["footway", "cycleway", "path", "steps"].includes(cls) &&
          !t.name && !t.bridge && !(Number.parseInt(t.layer ?? "0", 10) > 0) &&
          !e.pts.some((pt) => deckPedNodes.has(`${pt.lat},${pt.lon}`)) &&
          // A real mapped park path stays; a sidewalk or crossing still
          // never doubles the curb the client already draws.
          (["sidewalk","crossing","traffic_island"].includes(t.footway ?? "") ||
            t.highway === "crossing" || !onGreenGround(e.pts.map(project)))) continue;
      if (cls === "service" && (t.service === "driveway" || t.service === "parking_aisle") && !t.name) continue;
      const lanes = Number.parseFloat(t.lanes ?? "");
      const mappedWidth = Number.parseFloat(t.width ?? "");
      const onewayRoad = ["yes","1","true","-1"].includes(t.oneway ?? "");
      // A divided avenue is two one-way roadways, not two full avenues:
      // giving each Broadway carriageway 21 m paved the mall between them.
      const fallback = onewayRoad && cls === "primary" ? 11.5
        : onewayRoad && cls === "secondary" ? 10.5
        : onewayRoad && cls === "tertiary" ? 9 : (ROAD_WIDTHS[cls] ?? 10);
      const width = Number.isFinite(mappedWidth) && mappedWidth >= 3 ? Math.min(32, mappedWidth)
        : Number.isFinite(lanes) && lanes >= 1
          ? Math.min(28, Math.max(5.5, lanes * 3.25 + (cls.includes("motorway") || cls === "trunk" ? 3.2 : 1.2)))
          : fallback;
      const closed =
        e.pts.length >= 4 &&
        e.pts[0]?.lat === e.pts[e.pts.length - 1]?.lat &&
        e.pts[0]?.lon === e.pts[e.pts.length - 1]?.lon;
      const isArea = t.area === "yes" || (closed && cls === "pedestrian");
      const projected = e.pts.map(project);
      const base = {
        id: e.id,
        name: t.name ?? null,
        cls,
        width: Math.round(width * 10) / 10,
        area: isArea,
        oneway: t.oneway === "yes" || t.oneway === "1" || t.oneway === "true" ? 1 : t.oneway === "-1" ? -1 : 0,
        // A pier or boardwalk is at the water, not a deck in the sky.
        bridge: !!t.bridge && !["no", "pier", "boardwalk"].includes(t.bridge),
        layer: ["pier", "boardwalk"].includes(t.bridge ?? "")
          ? 0
          : Math.max(-2, Math.min(6, Number.parseInt(t.layer ?? "0", 10) || 0)),
        ref: t.ref?.slice(0, 24) ?? null,
        speed: osmSpeed(t.maxspeed),
      };
      if (isArea) {
        const [cx, cz] = centroid(projected);
        if (inBounds(cx, cz, core) && polygonArea(projected) >= 1) roads.push({ ...base, pts: flat(projected) });
      } else {
        // Streets run a margin past the border so sidewalks, routes and
        // street detection never see the seam; the client draws the core.
        for (const run of clipLine(projected, wide)) {
          roads.push({ ...base, pts: flat(run) });
        }
      }
    } else if (e.kind === "way" && t.barrier &&
        ["wall", "fence", "hedge", "retaining_wall"].includes(t.barrier)) {
      emitBarrier(e);
    } else if (e.kind === "node" && e.pts[0] &&
        (t.barrier === "gate" || t.barrier === "entrance" ||
         (t.entrance && t.name && /\b(gate|entrance)\b/i.test(t.name) &&
          !["shop", "emergency", "service", "garage"].includes(t.entrance)))) {
      // A mapped gate, or a named park entrance (Naturalists Gate,
      // Engineers' Gate). Building entrances stay out: an unnamed
      // entrance=yes is a doorway, not a park gate.
      const [x = 0, z = 0] = project(e.pts[0]);
      if (inBounds(x, z, core) && entrances.length < 80) {
        entrances.push({
          name: t.name?.slice(0, 60) ?? null,
          kind: t.barrier ?? t.entrance ?? "entrance",
          x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10,
        });
      }
    } else if (e.kind === "way" && t.name && (t.tourism || t.historic || t.man_made || t.leisure === "stadium")) {
      // The Cyclone, the Unisphere, a lighthouse: named structures that are
      // not buildings still deserve their name and their landmark hunt.
      const [x, z] = centroid(e.pts.map(project));
      if (!inBounds(x, z, wide)) continue;
      if (duplicatePlace(t.name, x, z, 30)) continue;
      addPlaceCandidate(null, {
        id: e.id, name: t.name,
        kind: t.tourism ?? t.historic ?? t.man_made ?? t.leisure ?? "landmark", sub: poiSubtype(t), address: osmAddress(t), brand: t.brand ?? t.operator ?? null, localName: osmLocalName(t), traits: osmTraits(t),
        x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10,
      });
    } else if (e.kind === "node" && e.pts[0] && propKind(t)) {
      const [x = 0, z = 0] = project(e.pts[0]);
      if (!inBounds(x, z, core)) continue;
      props.push({
        id: e.id,
        kind: propKind(t) ?? "",
        x,
        z,
        // Subway entrances carry their lines here ("all B,D,F,M trains").
        desc: (propKind(t) === "subway_entrance" ? t.description : t.name ?? t.description)?.slice(0, 90) ?? null,
      });
    } else if (e.kind === "node" && t.name && e.pts[0]) {
      const kind = poiKind(t) ?? "";
      const key = POI_KEYS.find((k) => t[k] === kind) ?? POI_KEYS.find((k) => t[k]);
      if (!kind || !key) continue;
      if (POI_SKIP.has(kind)) continue;
      if (key === "railway" && kind !== "station") continue;
      const [x = 0, z = 0] = project(e.pts[0]);
      if (!inBounds(x, z, wide)) continue;
      // OSM sometimes maps the same business twice a few meters apart.
      // Dedupe over the wide pull, so a duplicate pair straddling a seam
      // resolves to the same one point in both tiles' transforms.
      if (duplicatePlace(t.name, x, z, 18)) continue;
      addPlaceCandidate(null, { id: e.id, name: t.name, kind, sub: poiSubtype(t), address: osmAddress(t), brand: t.brand ?? t.operator ?? null, localName: osmLocalName(t), traits: osmTraits(t), x, z });
    }
  }

  // --- seam-aware place ownership -----------------------------------------
  // Buildings are owned by centroid; a shop point is not. Key Food at 530
  // Amsterdam sits in tile 1,-5 while its host building's centroid sits in
  // 1,-6, so tile-local allocation could not see the host and the host tile
  // rendered a blank base with no tenants. The same class runs citywide
  // (125th Street, Fordham Road, New Dorp Lane, Northern Boulevard): any
  // tenant of a building that straddles a seam. So a place travels with its
  // host building — contained in the footprint, or mapped at its doorway a
  // few meters outside it — and only a place with no host is owned by its
  // own point. One building, one tenant list, one allocation, no duplicate
  // front in the neighboring tile, and the host tile is self-contained
  // whether or not its neighbor has built yet.
  const outdoorKinds = new Set([
    "station", "subway_entrance", "park", "playground", "pitch", "stadium",
    "memorial", "monument", "artwork", "cemetery", "viewpoint", "fountain",
    "parking", "bus_station", "pier", "bridge", "neighbourhood", "suburb",
    "quarter", "locality", "island", "square", "garden", "nature_reserve",
    "bicycle_rental", "car_sharing", "boat_rental", "scooter_rental",
    "motorcycle_rental", "bus_stop", "tram_stop", "zoo", "aquarium",
    "theme_park", "golf_course", "ruins", "archaeological_site", "shrine",
    "tomb", "wreck", "shelter", "elevator",
  ]);
  const hostFor = (place: TilePlace) => seamHostFor(place, buildingCandidates, outdoorKinds);
  const places: TilePlace[] = [];
  for (const candidate of placeCandidates) {
    const { place } = candidate;
    const host = candidate.host != null
      ? buildingCandidates[candidate.host] ?? null
      : hostFor(place);
    if (!host) {
      if (inBounds(place.x, place.z, core)) places.push(place);
      continue;
    }
    if (host.owned) { places.push(place); continue; }
    // The host tile will claim this place from its own wide pull — unless
    // the point lies beyond that pull's margin, which only a building
    // hundreds of meters long can do. Then the point's tile keeps it, the
    // old behavior, rather than the place vanishing from every tile.
    const hostTile = {
      tx: Math.floor((host.cx - TILE_OFFSET) / TILE_SIZE),
      tz: Math.floor((host.cz - TILE_OFFSET) / TILE_SIZE),
    };
    const hostCore = tileBounds(hostTile.tx, hostTile.tz);
    const hostWide: Bounds = {
      minX: hostCore.minX - TILE_MARGIN + 1, maxX: hostCore.maxX + TILE_MARGIN - 1,
      minZ: hostCore.minZ - TILE_MARGIN + 1, maxZ: hostCore.maxZ + TILE_MARGIN - 1,
    };
    if (!inBounds(place.x, place.z, hostWide) && inBounds(place.x, place.z, core)) {
      places.push(place);
    }
  }

  // A part and its outline are one building wearing one skin:
  // 875 Third Avenue's tower part is tagged colour=black while
  // its outline records nothing, and dressing the two from
  // different evidence split the tower from its base. Recorded
  // colour/material therefore crosses between a part and the
  // outline whose footprint holds its centre, whichever side
  // recorded it; a part outside every outline keeps its own.
  {
    const outlines = buildingCandidates.filter((c) => !c.building.part);
    for (const cand of buildingCandidates) {
      if (!cand.building.part) continue;
      const host = outlines.find((o) => inPolygon(cand.cx, cand.cz, o.pts));
      if (!host) continue;
      if (!host.building.colour && cand.building.colour)
        host.building.colour = cand.building.colour;
      if (!host.building.material && cand.building.material)
        host.building.material = cand.building.material;
      if (!cand.building.colour && host.building.colour)
        cand.building.colour = host.building.colour;
      if (!cand.building.material && host.building.material)
        cand.building.material = host.building.material;
      if (!cand.building.cls && host.building.cls) cand.building.cls = host.building.cls;
      if (!cand.building.year && host.building.year) cand.building.year = host.building.year;
    }
  }
  const [spawnX = 0, spawnZ = 0] = project(SPAWN);
  if (droppedOpenDry.length) {
    console.warn(`[tile ${tx},${tz}] dropped ${droppedOpenDry.length} open dry area(s): ${droppedOpenDry.slice(0, 6).join("; ")}${keptOpenDry.length ? `; kept ${keptOpenDry.length} whose chord misses the core: ${keptOpenDry.slice(0, 6).join("; ")}` : ""}`);
  } else if (keptOpenDry.length) {
    console.log(`[tile ${tx},${tz}] kept ${keptOpenDry.length} open dry area(s) whose chord misses the core: ${keptOpenDry.slice(0, 6).join("; ")}`);
  }
  return {
    v: TILE_VERSION,
    areaId: tileId(tx, tz),
    tx,
    tz,
    label: "New York City",
    center: ORIGIN,
    spawn: { x: spawnX, z: spawnZ },
    bounds: core,
    buildings,
    roads,
    places,
    props,
    areas,
    barriers,
    entrances,
  };
}

function buildingHeight(
  tags: Record<string, string>,
  footprintArea = 400,
): { height: number; estimated: boolean } {
  const raw = tags.height ?? tags["building:height"];
  if (raw) {
    let value = Number.parseFloat(raw);
    if (Number.isFinite(value) && value > 0) {
      if (/ft|feet|'/.test(raw)) value *= 0.3048;
      // Feet typed as meters and stale tower heights on low buildings:
      // when the mapped level count flatly contradicts the height, the
      // levels are the surveyed fact and win.
      const lv = osmLevels(tags["building:levels"]);
      if (lv != null && value > lv * 3.15 * 1.9 + 12) {
        return { height: Math.round(Math.min(390, lv * 3.15 + 1.2) * 10) / 10, estimated: false };
      }
      return { height: Math.round(Math.min(390, Math.max(2.6, value)) * 10) / 10, estimated: false };
    }
  }
  const levels = osmLevels(tags["building:levels"]);
  if (levels != null) {
    const roofLevels = Number.parseFloat(tags["roof:levels"] ?? "");
    const extra = Number.isFinite(roofLevels) && roofLevels > 0 && roofLevels <= 20 ? roofLevels * 2.4 : 0;
    return {
      height: Math.round(Math.min(390, levels * 3.15 + 1.2 + extra) * 10) / 10,
      estimated: false,
    };
  }
  // OSM maps the footprint but no height. Five boroughs are mostly not
  // Midtown: a detached house in Tottenville and a rowhouse in Bed-Stuy
  // must not come back as 17 m slabs. Kind and footprint pick plain,
  // flagged massing; the page never presents it as a surveyed height.
  const kind = tags.building ?? "";
  const small = footprintArea < 220;
  const medium = footprintArea < 650;
  const fallback =
    ["shed", "garage", "garages", "carport", "hut", "cabin", "bungalow"].includes(kind) ? 3.4
    : ["detached", "house", "farm", "static_caravan"].includes(kind) ? (small ? 7.2 : 8.4)
    : ["semidetached_house", "terrace", "townhouse"].includes(kind) ? 10.5
    : kind === "residential" ? (small ? 8.5 : medium ? 13 : 18)
    : kind === "apartments" ? (medium ? 15 : 21)
    : ["retail", "supermarket", "kiosk"].includes(kind) ? (medium ? 6.5 : 8)
    : ["industrial", "warehouse", "manufacture", "hangar"].includes(kind) ? 9.5
    : ["school", "kindergarten", "college", "university"].includes(kind) ? 13
    : ["church", "chapel", "cathedral", "mosque", "synagogue", "temple"].includes(kind) ? 15
    : kind === "tower" ? 55
    : kind === "hotel" || kind === "office" ? 34
    : kind === "commercial" ? (medium ? 14 : 26)
    : ["train_station", "library", "stadium", "hospital", "public", "civic"].includes(kind) ? 20
    : kind === "parking" ? 12
    : kind === "construction" ? 18
    : small ? 8.5 : medium ? 13.5 : 19;
  return { height: fallback, estimated: true };
}

// ---------------------------------------------------------------------------
// Address teleport: Nominatim, the same OpenStreetMap database as the tiles
// ---------------------------------------------------------------------------

interface GeocodeHit {
  label: string;
  detail: string;
  x: number;
  z: number;
  inCoverage: boolean;
}

/** One Nominatim search. The world is one meter space anchored at Times
 * Square, so a hit anywhere on Earth already has coordinates here — when
 * coverage grows past the five boroughs, teleport needs no new plumbing,
 * only more tile rows. */
async function nominatimRaw(query: string, bounded: boolean): Promise<GeocodeHit[]> {
  const params = new URLSearchParams({
    q: query,
    format: "jsonv2",
    limit: "8",
    addressdetails: "1",
  });
  if (bounded) {
    // The five boroughs and the Fort Lee landing, so "Broadway" and
    // "Main Street" mean the local ones first.
    params.set("viewbox", "-74.275,40.93,-73.685,40.465");
    params.set("bounded", "1");
  }
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: withTimeout(new AbortController().signal, 7_000),
  });
  if (!res.ok) throw new Error(`Nominatim answered ${res.status}`);
  const data = (await res.json()) as {
    lat: string;
    lon: string;
    name?: string;
    display_name: string;
    address?: Record<string, string>;
  }[];
  const hits: GeocodeHit[] = [];
  for (const r of data) {
    const lat = Number.parseFloat(r.lat);
    const lon = Number.parseFloat(r.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const x = Math.round((lon - ORIGIN.lon) * METERS_PER_LON * 10) / 10;
    const z = Math.round(-(lat - ORIGIN.lat) * METERS_PER_LAT * 10) / 10;
    // Radio towers on the Empire State Building are not five addresses.
    if (hits.some((h) => Math.hypot(h.x - x, h.z - z) < 40)) continue;
    const a = r.address ?? {};
    const street = [a.house_number, a.road].filter(Boolean).join(" ");
    const label = r.name?.trim() || street || r.display_name.split(",")[0]?.trim() || query;
    const detail = [
      r.name?.trim() && street ? street : null,
      a.neighbourhood ?? a.suburb ?? a.city_district,
      a.city ?? a.town ?? a.village,
      a.state,
    ]
      .filter((v): v is string => !!v)
      .filter((v, i, all) => all.indexOf(v) === i)
      .join(", ");
    const tx = Math.floor((x - TILE_OFFSET) / TILE_SIZE);
    const tz = Math.floor((z - TILE_OFFSET) / TILE_SIZE);
    hits.push({ label, detail, x, z, inCoverage: inRegion(tx, tz) });
    if (hits.length >= 5) break;
  }
  return hits;
}

/** Nominatim's usage policy is one request per second for the whole app.
 * Serialized at 1.1 s spacing, cached ten minutes, and shed past eight
 * pending — the caller falls back to curated known places when this
 * throws, which beats getting the server's IP banned for everybody. */
const nominatimGate = createSerialCache<GeocodeHit[]>({
  spacingMs: 1100, ttlMs: 10 * 60_000, maxPending: 4, maxEntries: 300,
});
function nominatim(query: string, bounded: boolean): Promise<GeocodeHit[]> {
  return nominatimGate(`${bounded ? 1 : 0}|${query.trim().toLowerCase()}`,
    () => nominatimRaw(query, bounded));
}

/** A curated known place as a lookup result. Every one sits inside the
 * mapped region — checked tile by tile when the list was made — but the
 * coverage flag is still computed, never assumed. */
function knownHit(place: KnownPlace): GeocodeHit {
  const tx = Math.floor((place.x - TILE_OFFSET) / TILE_SIZE);
  const tz = Math.floor((place.z - TILE_OFFSET) / TILE_SIZE);
  return {
    label: place.name,
    detail: place.detail,
    x: place.x,
    z: place.z,
    inCoverage: inRegion(tx, tz),
  };
}

async function geocodeAddress(
  query: string,
  _near?: { x: number; z: number },
): Promise<{ results: GeocodeHit[]; note: string | null }> {
  /** A failed lookup may offer known places the query nearly names.
   * It may not offer whatever landmark happens to be nearest: a
   * nonsense query answering "Grand Central" is a wrong result, not
   * a helpful dead end. */
  const fallback = (named: string, unnamed: string) => {
    const byName = nearestKnownPlaces(query);
    return byName.length
      ? { results: byName.map(knownHit), note: named }
      : { results: [] as GeocodeHit[], note: unnamed };
  };
  // Somewhere the game already knows answers from its own coordinates,
  // before any search engine is asked. Nominatim has no hit at all for
  // "Vessel, Hudson Yards" or the Main Street & Roosevelt Avenue corner —
  // the 2 a.m. bug — and a place the game offers by name must never error
  // because a geocoder phrased it differently.
  const known = knownPlace(query);
  if (known) return { results: [knownHit(known)], note: null };
  const q = /new york|nyc|manhattan|brooklyn|queens|bronx|staten island|fort lee|new jersey|\bny\b|\bnj\b/i.test(query)
    ? query
    : `${query}, New York, NY`;
  let hits: GeocodeHit[];
  try {
    hits = await nominatim(q, true);
  } catch {
    return fallback(
      "The address lookup didn't answer, so here are the closest known places. Try the exact address again in a moment.",
      "The address lookup didn't answer, and that isn't a place the game knows by name — Try again in a moment.",
    );
  }
  if (hits.length) return { results: hits, note: null };
  // Nothing in the city: ask the whole map, so the answer can be honest
  // about a real place the game simply hasn't grown to yet.
  try {
    const wide = await nominatim(query, false);
    if (wide.length) {
      return {
        results: wide,
        note: "Found it, but it is past the mapped city for now. All five boroughs and Fort Lee work today.",
      };
    }
  } catch {
    // The bounded answer already stands: not found here.
  }
  return fallback(
    "No exact match in OpenStreetMap — here are the closest known places.",
    "No match in OpenStreetMap for that. Try a street address (350 5th Avenue) or a corner (Main Street and Roosevelt Avenue, Flushing).",
  );
}
