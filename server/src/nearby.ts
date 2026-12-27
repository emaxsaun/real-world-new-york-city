// The rest of the city's open feeds that can honestly stand in a game,
// audited live 2026-12-16 and re-swept whole in Segment 2
// (2026-12-23, see nycOpenData.ts for the NYC Open Data / opendata
// catalog registry at data.cityofnewyork.us and DATA-PLAN.md for what
// was rejected and why). Every section is isolated and dated: a feed
// that does not answer is absent, a stale feed says its own date, and
// nothing is simulated in a feed's clothes. Rats are the Health
// Department's own inspection record behind the NYC Rat Map; 311 is
// an allowlist of street-life complaint types, never people in
// distress; collisions are counts, never a spectacle.

import { createFeedCache, USER_AGENT } from "./guards";
import { nycOpenDataResourceUrl } from "./nycOpenData";

const ORIGIN = { lat: 40.758, lon: -73.9855 };
const METERS_PER_LAT = 111_320;
const METERS_PER_LON = 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180);

/** The 600 m cache cell's own half-size: 300 m an axis, 425 m to a
 * corner. Query windows carry it on top of their named radius. */
export const CELL_COVERAGE = { axis: 300, corner: 425 };

/** Sanitation answers for a 25 m cell, queried at its centre: cache
 * identity matches query scope, and the schedule is never the one
 * from wherever a 600 m neighbourhood anchor last fired. A boundary
 * inside the cell can still put the centre on the other side, which
 * is the honest limit of a 25 m answer; the cell is small enough
 * that the wrong schedule lasts a few steps, not a neighbourhood. */
export const SANITATION_CELL_M = 25;
export const sanitationCell = (x: number, z: number) => ({
  x: Number.isFinite(x) ? Math.round(x / SANITATION_CELL_M) * SANITATION_CELL_M : 0,
  z: Number.isFinite(z) ? Math.round(z / SANITATION_CELL_M) * SANITATION_CELL_M : 0,
});

/** Nearest first, then the cap: a point feed sliced in upstream order
 * kept whichever rows the database happened to return first and
 * could drop the one beside the player. Non-finite points sort last
 * rather than poisoning the comparison with NaN. */
export function nearestFirst<T extends { x: number; z: number }>(
  points: readonly T[], x: number, z: number, cap: number,
): T[] {
  const dist = (p: T) => {
    const d = Math.hypot(p.x - x, p.z - z);
    return Number.isFinite(d) ? d : Infinity;
  };
  return [...points].sort((a, b) => dist(a) - dist(b)).slice(0, Math.max(0, cap));
}

type Row = Record<string, unknown>;
const text = (row: Row, key: string): string | null =>
  typeof row[key] === "string" && row[key] ? (row[key] as string) : null;
const num = (row: Row, key: string): number | null => {
  const v = Number(row[key]);
  return row[key] == null || row[key] === "" || !Number.isFinite(v) ? null : v;
};
const gameXY = (lat: number, lon: number) => ({
  x: Math.round((lon - ORIGIN.lon) * METERS_PER_LON * 10) / 10,
  z: Math.round(-(lat - ORIGIN.lat) * METERS_PER_LAT * 10) / 10,
});
/** A GeoJSON point column (shape / the_geom / location1) as game XY,
 * or null when the row carries no usable point. Socrata answers
 * these as {type:"Point",coordinates:[lon,lat]}. */
const geoPointXY = (row: Row, key: string): { x: number; z: number } | null => {
  const geom = row[key] as { coordinates?: unknown } | null | undefined;
  const coords = geom?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const lon = Number(coords[0]), lat = Number(coords[1]);
  return Number.isFinite(lat) && Number.isFinite(lon) ? gameXY(lat, lon) : null;
};
/** Every [lon,lat] pair in a GeoJSON geometry, flattened. Line and
 * polygon feeds (bike routes, cooling towers) arrive as nested
 * arrays whose depth depends on Multi* wrapping; the pairs are the
 * only leaves that matter here. */
const geoPairs = (value: unknown, out: [number, number][] = []): [number, number][] => {
  if (!Array.isArray(value)) return out;
  if (value.length >= 2 && value.every((v) => typeof v === "number")) {
    out.push([value[0] as number, value[1] as number]);
    return out;
  }
  for (const child of value) geoPairs(child, out);
  return out;
};
/** A GeoJSON line/multiline as game-XY polylines, simplified to
 * points at least ~12 m apart so a painted lane never ships a
 * thousand vertices for one block. */
const geoLinesXY = (row: Row, key: string): [number, number][][] => {
  const geom = row[key] as { type?: unknown; coordinates?: unknown } | null | undefined;
  const rawLines: unknown[] = geom?.type === "MultiLineString" && Array.isArray(geom.coordinates)
    ? geom.coordinates
    : geom?.type === "LineString" ? [geom.coordinates] : [];
  return rawLines.flatMap((raw) => {
    const pts = geoPairs(raw).map(([lon, lat]) => {
      const p = gameXY(lat, lon);
      return [p.x, p.z] as [number, number];
    });
    const kept: [number, number][] = [];
    for (const p of pts) {
      const last = kept[kept.length - 1];
      if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) >= 12) kept.push(p);
    }
    const tail = pts[pts.length - 1];
    if (tail && kept[kept.length - 1] !== tail &&
        Math.hypot(tail[0] - (kept[kept.length - 1]?.[0] ?? tail[0]),
          tail[1] - (kept[kept.length - 1]?.[1] ?? tail[1])) >= 4) kept.push(tail);
    return kept.length >= 2 ? [kept] : [];
  });
};
/** A GeoJSON polygon's centroid and footprint size in game metres,
 * for planimetric roof equipment: where it stands and how big the
 * capture drew it, nothing invented. */
const geoPolygonXY = (row: Row, key: string):
  { x: number; z: number; widthM: number; depthM: number } | null => {
  const geom = row[key] as { coordinates?: unknown } | null | undefined;
  const pts = geoPairs(geom?.coordinates).map(([lon, lat]) => gameXY(lat, lon));
  if (pts.length < 3) return null;
  const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minZ = Math.min(...zs), maxZ = Math.max(...zs);
  return {
    x: Math.round(((minX + maxX) / 2) * 10) / 10,
    z: Math.round(((minZ + maxZ) / 2) * 10) / 10,
    widthM: Math.round(Math.max(1, maxX - minX) * 10) / 10,
    depthM: Math.round(Math.max(1, maxZ - minZ) * 10) / 10,
  };
};
/** Text that treats Socrata's literal "NULL" strings as absent
 * (the public-art inventory pads missing fields that way). */
const cleanText = (row: Row, key: string): string | null => {
  const value = text(row, key)?.trim();
  return value && value !== "NULL" ? value : null;
};

/** One NYC Open Data (opendata, data.cityofnewyork.us) Socrata pull. */
async function socrata(id: string, params: Record<string, string>): Promise<Row[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(
      `${nycOpenDataResourceUrl(id)}?${new URLSearchParams(params)}`,
      { signal: controller.signal, headers: { accept: "application/json", "user-agent": USER_AGENT } },
    );
    if (!response.ok) throw new Error(`${response.status} ${id}`);
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error(`${id} answered without rows`);
    return rows.filter((r) => !!r && typeof r === "object") as Row[];
  } finally {
    clearTimeout(timer);
  }
}
const soft = async <T,>(load: () => Promise<T>): Promise<T | null> => {
  try { return await load(); } catch { return null; }
};

interface CityAtWork { fiscalYear: number; people: number;
  agencies: { name: string; people: number; regularHours: number; overtimeHours: number }[];
  /** Aggregate job titles with headcount and average annual base
   * salary (per-Annum rows only): the shape of the city's workforce
   * for fictional NPC jobs, never a person. No name column is ever
   * selected. */
  titles: { title: string; people: number; avgSalary: number | null }[] }
/** Feeds whose answer does not depend on where the player stands.
 * The neighbourhood bundle is cached per 600 m cell, so walking
 * into a new cell used to re-pull every one of these whole — DOT
 * traffic speeds alone are 5,000 rows with a polyline string each,
 * parsed again for every cell, on the free shared CPU that also
 * serves the tiles. They are pulled once, shared by every cell,
 * single-flighted, and derived per cell exactly as before; TTLs
 * are at or under the old per-cell bundle's 20 minutes, so no
 * section is ever staler than it was — speeds, the one minute
 * feed here, are fresher. */
const globalFeed = createFeedCache();

const STREET_311 = new Set([
  "Noise - Residential", "Noise - Street/Sidewalk", "Noise - Commercial",
  "Noise - Vehicle", "Street Condition", "Street Light Condition",
  "Blocked Driveway", "Illegal Parking", "Sanitation Condition",
  "Dirty Conditions", "Rodent", "Water System", "Traffic Signal Condition",
  "Sidewalk Condition", "Missed Collection (All Materials)", "Sewer",
  "Broken Parking Meter", "Construction", "General Construction/Plumbing",
  "Snow or Ice", "Overflowing Litter Baskets", "Dead/Dying Tree",
]);

export async function getNearbyFeeds(x: number, z: number, today: string, daysAgo: (n: number) => string) {
  const lat = ORIGIN.lat - z / METERS_PER_LAT;
  const lon = ORIGIN.lon + x / METERS_PER_LON;
  // The caller queries the centre of a 600 m cache cell, and a player
  // can stand 300 m from that centre on each axis (424 m at a corner).
  // Every window below therefore carries the cell's own half-size on
  // top of its named radius: a record inside the
  // radius of any player in the cell is inside the query. Counts are
  // the cell's neighborhood, which is what the panel always showed;
  // points are still placed and distanced by their real coordinates.
  // The wider windows carry wider row limits to match: a limit a
  // dense cell can exhaust cuts the nearest rows before they reach
  // the player, and a count cut by its limit is not a count. Point
  // lists are sliced nearest-first (nearestFirst) after any
  // date-ordered dedupe, never in upstream return order.
  const circle = (field: string, metres: number) =>
    `within_circle(${field},${lat},${lon},${metres + CELL_COVERAGE.corner})`;
  const box = (metres: number) => {
    const reach = metres + CELL_COVERAGE.axis;
    const dLat = reach / METERS_PER_LAT, dLon = reach / METERS_PER_LON;
    return `latitude between ${lat - dLat} and ${lat + dLat} AND longitude between ${lon - dLon} and ${lon + dLon}`;
  };

  const ratsPromise = soft(async () => {
    const rows = await socrata("p937-wjvj", {
      "$limit": "1200", "$order": "inspection_date DESC",
      "$where": `${circle("location", 1300)} AND inspection_date > '${daysAgo(365)}T00:00:00'`,
      "$select": "inspection_date,result,latitude,longitude",
    });
    const points = rows.flatMap((row) => {
      const la = num(row, "latitude"), lo = num(row, "longitude");
      const result = text(row, "result") ?? "";
      if (la == null || lo == null) return [];
      const activity = /Failed for Rat Activity/.test(result) ? 2
        : /Bait applied|Stoppage/.test(result) ? 1 : 0;
      if (!activity) return [];
      return [{ ...gameXY(la, lo), activity, date: (text(row, "inspection_date") ?? "").slice(0, 10) }];
    });
    return {
      inspections: rows.length,
      active: points.filter((p) => p.activity === 2).length,
      points: nearestFirst(points, x, z, 160),
    };
  });

  const callsPromise = soft(async () => {
    const rows = await socrata("erm2-nwe9", {
      "$limit": "1000", "$order": "created_date DESC",
      "$where": `${circle("location", 900)} AND created_date > '${daysAgo(7)}T00:00:00'`,
      "$select": "created_date,complaint_type,descriptor,incident_address,latitude,longitude,status",
    });
    const kept = rows.filter((r) => STREET_311.has(text(r, "complaint_type") ?? ""));
    const counts = new Map<string, number>();
    for (const r of kept) {
      const k = text(r, "complaint_type") as string;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return {
      total: kept.length,
      noise: kept.filter((r) => /^Noise/.test(text(r, "complaint_type") ?? "")).length,
      rodent: kept.filter((r) => text(r, "complaint_type") === "Rodent").length,
      top: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
        .map(([type, count]) => ({ type, count })),
      recent: kept.slice(0, 6).map((r) => ({
        type: text(r, "complaint_type") ?? "311",
        descriptor: text(r, "descriptor"),
        address: text(r, "incident_address"),
        date: (text(r, "created_date") ?? "").slice(0, 10),
        status: text(r, "status"),
      })),
    };
  });

  const foodPromise = soft(async () => {
    const rows = await socrata("43nn-pn8j", {
      "$limit": "1500", "$order": "inspection_date DESC",
      "$where": `grade IN ('A','B','C') AND ${box(950)}`,
      "$select": "camis,dba,grade,score,inspection_date,latitude,longitude,cuisine_description,building,street,zipcode,bbl",
    });
    const seen = new Set<string>();
    const graded = rows.flatMap((row) => {
      const camis = text(row, "camis") ?? "";
      const la = num(row, "latitude"), lo = num(row, "longitude");
      if (!camis || seen.has(camis) || la == null || lo == null || !text(row, "dba")) return [];
      seen.add(camis);
      return [{
        name: (text(row, "dba") as string).toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()),
        grade: text(row, "grade") ?? "?", score: num(row, "score"),
        cuisine: text(row, "cuisine_description"),
        date: (text(row, "inspection_date") ?? "").slice(0, 10),
        // Address/BBL ride along so the client can score the match
        // explicitly (venueIdentity.ts) instead of guessing by
        // name tokens alone. Phone is never selected.
        address: [text(row, "building"), text(row, "street")]
          .filter(Boolean).join(" ") || null,
        bbl: text(row, "bbl"),
        ...gameXY(la, lo),
      }];
    });
    // Dedupe kept the latest inspection per restaurant (date order);
    // only then does distance decide which 48 stand nearby.
    return nearestFirst(graded, x, z, 48);
  });

  const treesPromise = soft(async () => {
    const rows = await socrata("uvpi-gqnh", {
      "$limit": "6000",
      "$where": `status='Alive' AND ${box(650)}`,
      "$select": "spc_common,health,tree_dbh,latitude,longitude",
    });
    const species = new Map<string, number>();
    for (const r of rows) {
      const k = text(r, "spc_common");
      if (k) species.set(k, (species.get(k) ?? 0) + 1);
    }
    return {
      count: rows.length,
      top: [...species.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)
        .map(([name, count]) => ({ name, count })),
      points: nearestFirst(rows.flatMap((r) => {
        const la = num(r, "latitude"), lo = num(r, "longitude");
        return la == null || lo == null ? [] : [{ ...gameXY(la, lo), dbh: num(r, "tree_dbh") ?? 8 }];
      }), x, z, 140),
    };
  });

  const speedsPromise = soft(async () => {
    const rows = await globalFeed<Row[]>("dot-speeds", 5 * 60_000, () => socrata("i4gi-tjb9", {
      "$limit": "5000", "$select": "speed,data_as_of,link_name,borough,link_points",
    }));
    if (!rows) return null;
    const links = rows.flatMap((row) => {
      const speed = num(row, "speed") ?? 0;
      const first = (text(row, "link_points") ?? "").split(" ")[0]?.split(",").map(Number);
      if (speed <= 0 || !first || first.length < 2 || !Number.isFinite(first[0])) return [];
      const p = gameXY(first[0] as number, first[1] as number);
      return [{ ...p, speed, name: text(row, "link_name") ?? "DOT link",
        asOf: text(row, "data_as_of"), dist: Math.hypot(p.x - x, p.z - z) }];
    }).sort((a, b) => a.dist - b.dist);
    const seenLinks = new Set<string>();
    const near = links.filter((l) => l.dist < 3425 && !seenLinks.has(l.name) && seenLinks.add(l.name)).slice(0, 12);
    if (!near.length) return null;
    return {
      asOf: near[0]?.asOf ?? null,
      averageMph: Math.round(near.reduce((s, l) => s + l.speed, 0) / near.length * 10) / 10,
      links: near.slice(0, 5).map(({ name, speed }) => ({ name, speed })),
    };
  });

  const crashesPromise = soft(async () => {
    const rows = await socrata("h9gi-nx95", {
      "$limit": "1500", "$order": "crash_date DESC",
      "$where": `${circle("location", 1600)} AND crash_date > '${daysAgo(30)}T00:00:00'`,
      "$select": "crash_date,number_of_persons_injured,number_of_persons_killed",
    });
    return {
      days: 30, crashes: rows.length,
      injured: rows.reduce((s, r) => s + (num(r, "number_of_persons_injured") ?? 0), 0),
      killed: rows.reduce((s, r) => s + (num(r, "number_of_persons_killed") ?? 0), 0),
      latest: (text(rows[0] ?? {}, "crash_date") ?? "").slice(0, 10) || null,
    };
  });

  const countsPromise = soft(async () => {
    const sensors = await globalFeed<Row[]>("dot-counters", 20 * 60_000, () => socrata("6up2-gnw8", {
      "$limit": "2000", "$select": "id,name,lat,lon,travelmodes,lastdata",
    }));
    if (!sensors) return null;
    const near = sensors.flatMap((s) => {
      const la = num(s, "lat"), lo = num(s, "lon");
      if (la == null || lo == null || !text(s, "id")) return [];
      const p = gameXY(la, lo);
      return [{ id: text(s, "id") as string, name: text(s, "name") ?? "DOT counter",
        modes: text(s, "travelmodes"), dist: Math.hypot(p.x - x, p.z - z) }];
    }).sort((a, b) => a.dist - b.dist);
    for (const sensor of near.slice(0, 5)) {
      const rows = await soft(() => socrata("ct66-47at", {
        "$limit": "8", "$order": "timestamp DESC",
        "$where": `sensor_id='${sensor.id.replace(/'/g, "")}'`,
        "$select": "travelmode,direction,timestamp,counts",
      }));
      if (rows?.length) {
        return {
          name: sensor.name, modes: sensor.modes, distM: Math.round(sensor.dist),
          at: text(rows[0] as Row, "timestamp"),
          latest: rows.filter((r) => text(r, "timestamp") === text(rows[0] as Row, "timestamp")).slice(0, 4).map((r) => ({
            mode: text(r, "travelmode") ?? "count", direction: text(r, "direction"),
            count: num(r, "counts") ?? 0,
          })),
        };
      }
    }
    return null;
  });

  const harborPromise = soft(async () => {
    const rows = await globalFeed<Row[]>("harbor", 20 * 60_000,
      () => socrata("5uug-f49n", { "$limit": "1", "$order": "sample_date DESC" }));
    if (!rows) return null;
    const r = rows[0];
    if (!r) return null;
    return {
      station: text(r, "sampling_location"),
      date: (text(r, "sample_date") ?? "").slice(0, 10),
      temperatureC: num(r, "top_sample_temperature_c"),
      dissolvedOxygen: num(r, "ctd_conductivity_temperature_depth_profiler_top_dissolved_oxygen_mg_l"),
      salinity: num(r, "top_salinity_psu"),
    };
  });

  const ferryPromise = soft(async () => {
    const rows = await globalFeed<Row[]>("ferry-ridership", 20 * 60_000, () => socrata("6eng-46dm", {
      "$limit": "1", "$order": "date DESC", "$where": "whitehall_terminal IS NOT NULL",
    }));
    if (!rows) return null;
    const r = rows[0];
    if (!r) return null;
    return {
      date: (text(r, "date") ?? "").slice(0, 10),
      whitehall: num(r, "whitehall_terminal"),
      stGeorge: num(r, "stgeorge_terminal"),
    };
  });

  const metersPromise = soft(async () => {
    const rows = await socrata("693u-uax6", {
      "$limit": "6000",
      "$where": `lat between ${lat - (700 + CELL_COVERAGE.axis) / METERS_PER_LAT} and ${lat + (700 + CELL_COVERAGE.axis) / METERS_PER_LAT} AND long between ${lon - (700 + CELL_COVERAGE.axis) / METERS_PER_LON} and ${lon + (700 + CELL_COVERAGE.axis) / METERS_PER_LON}`,
      "$select": "status,meter_hours,on_street",
    });
    return {
      count: rows.length,
      active: rows.filter((r) => text(r, "status") === "Active").length,
    };
  });

  // -- the catalog audit's feasible rest --------------------------------------
  // 3,046 assets / 2,427 datasets read 2026-12-16; these are the spatial
  // or alive ones that can stand in a game without naming a person.
  // Payroll is aggregate only, by agency, with no name column ever
  // selected: the city at work as a headcount, not a roster.
  // Aggregate payroll is the whole city's, not the cell's: one
  // shared pull per half day, single-flighted (the manual cache
  // let parallel cells each run the full agency+title sweep).
  const cityAtWorkPromise = globalFeed<CityAtWork>("city-at-work", 12 * 3600_000, async () => {
    const years = await socrata("k397-673e", {
      "$select": "max(fiscal_year) as y", "$limit": "1",
    });
    const year = num(years[0] ?? {}, "y");
    if (!year) throw new Error("payroll answered without a fiscal year");
    // The newest fiscal year can arrive before its agency names do
    // (2026 did, read 2026-12-16); fall back a year rather than show zero.
    let fiscalYear = Math.round(year);
    const byAgency = (y: number) => socrata("k397-673e", {
      "$select": "agency_name,count(*) as n,sum(regular_hours) as hours,sum(ot_hours) as ot",
      "$where": `fiscal_year=${y} AND agency_name IS NOT NULL`,
      "$group": "agency_name", "$order": "n DESC", "$limit": "200",
    });
    let rows = await byAgency(fiscalYear);
    if (!rows.some((r) => text(r, "agency_name"))) { fiscalYear -= 1; rows = await byAgency(fiscalYear); }
    const agencies = rows.flatMap((r) => {
      const name = text(r, "agency_name");
      return name ? [{ name, people: num(r, "n") ?? 0,
        regularHours: Math.round(num(r, "hours") ?? 0), overtimeHours: Math.round(num(r, "ot") ?? 0) }] : [];
    });
    // The workforce's shape by title (2026-12-23 audit): headcounts
    // and average annual base salary per title, aggregate only, so
    // fictional NPC jobs can follow the real city's proportions —
    // teachers first by a mile — without any person's record.
    // Segment 4 dresses fictional municipal neighbors in these
    // proportions (client/src/segment4Work.ts): the top 24 titles
    // carry teachers through traffic agents. A slow or empty year
    // falls back one fiscal year rather than leaving the crowd
    // undressed; names are never selected either way.
    const titlesFor = (y: number) => soft(() => socrata("k397-673e", {
      "$select": "title_description,count(*) as n,avg(base_salary) as avg_salary",
      "$where": `fiscal_year=${y} AND title_description IS NOT NULL AND pay_basis='per Annum'`,
      "$group": "title_description", "$order": "n DESC", "$limit": "24",
    }));
    let titleRows = await titlesFor(fiscalYear);
    if (!titleRows?.length) titleRows = await titlesFor(fiscalYear - 1);
    const titles = (titleRows ?? []).flatMap((r) => {
      const title = text(r, "title_description");
      const avg = num(r, "avg_salary");
      return title ? [{ title, people: num(r, "n") ?? 0,
        avgSalary: avg != null && avg > 0 ? Math.round(avg) : null }] : [];
    });
    const value = {
      fiscalYear,
      people: agencies.reduce((s, a) => s + a.people, 0),
      agencies: agencies.filter((a) => /SANITATION|POLICE|FIRE|PARKS|TRANSPORTATION|ENVIRONMENTAL|LIBRAR|HEALTH|BUILDINGS|DEPT OF ED PEDAGOGICAL/i.test(a.name)).slice(0, 10),
      titles,
    };
    return value;
  });

  const floodPromise = soft(async () => {
    const rows = await globalFeed<Row[]>("floodnet", 20 * 60_000, () => socrata("aq7i-eu5q", {
      "$limit": "6", "$order": "flood_start_time DESC",
      "$select": "sensor_name,flood_start_time,max_depth_inches,duration_mins",
    }));
    if (!rows) return null;
    return rows.map((r) => ({
      sensor: text(r, "sensor_name") ?? "FloodNet sensor",
      started: text(r, "flood_start_time"),
      maxInches: num(r, "max_depth_inches"), minutes: num(r, "duration_mins"),
    }));
  });

  const pavementPromise = soft(async () => {
    const rows = await socrata("6yyb-pb25", {
      "$limit": "4000",
      "$where": `${circle("the_geom", 800)}`,
      "$select": "onstreetna,systemrating,inspection,road_type",
    });
    const rated = rows.flatMap((r) => {
      const rating = num(r, "systemrating");
      return rating == null || rating <= 0 ? [] : [{ street: text(r, "onstreetna") ?? "street", rating,
        inspection: text(r, "inspection") }];
    });
    if (!rated.length) return null;
    return {
      segments: rated.length,
      average: Math.round(rated.reduce((s, r) => s + r.rating, 0) / rated.length * 10) / 10,
      worst: [...rated].sort((a, b) => a.rating - b.rating).slice(0, 3),
    };
  });

  const resurfacingPromise = soft(async () => {
    const rows = await globalFeed<Row[]>(`resurfacing:${today}`, 20 * 60_000, () => socrata("xnfm-u3k5", {
      "$limit": "40", "$order": "date DESC",
      "$where": `date >= '${daysAgo(21)}T00:00:00'`,
      "$select": "date,onstreetname,fromstreetname,tostreetname,worktype,shifttype,location_wkt,boroughname",
    }));
    if (!rows) return null;
    // location_wkt is State Plane feet, not lat/lon, so no honest
    // distance: the latest scheduled work, named and dated.
    return rows.slice(0, 6).map((r) => ({ date: (text(r, "date") ?? "").slice(0, 10),
      street: `${text(r, "onstreetname") ?? "street"}${text(r, "boroughname") ? `, ${(text(r, "boroughname") as string).toLowerCase()}` : ""}`,
      from: text(r, "fromstreetname"), to: text(r, "tostreetname"),
      work: text(r, "worktype"), shift: text(r, "shifttype"), distM: 0 }));
  });

  const linkPromise = soft(async () => {
    const rows = await socrata("n6c5-95xh", {
      "$limit": "600", "$where": `${circle("geocoded_column", 900)}`,
      "$select": "status,wifi_status,latitude,longitude,address,generated_on",
    });
    const points = rows.flatMap((r) => {
      const la = num(r, "latitude"), lo = num(r, "longitude");
      return la == null || lo == null ? [] : [{ ...gameXY(la, lo),
        wifi: text(r, "wifi_status"), status: text(r, "status") }];
    });
    return { count: points.length, generatedOn: text(rows[0] ?? {}, "generated_on"), points: nearestFirst(points, x, z, 60) };
  });

  const marketsPromise = soft(async () => {
    const rows = await socrata("8vwk-6iz2", {
      "$limit": "1000",
      "$select": "marketname,daysoperation,hoursoperations,latitude,longitude,year,open_year_round",
    });
    return rows.flatMap((r) => {
      const la = num(r, "latitude"), lo = num(r, "longitude");
      if (la == null || lo == null || !text(r, "marketname")) return [];
      const p = gameXY(la, lo);
      return [{ name: text(r, "marketname") as string, days: text(r, "daysoperation"),
        hours: text(r, "hoursoperations"), ...p, distM: Math.round(Math.hypot(p.x - x, p.z - z)) }];
    }).sort((a, b) => a.distM - b.distM)
      .filter((m, i, all) => all.findIndex((q) => Math.abs(q.x - m.x) < 30 && Math.abs(q.z - m.z) < 30) === i)
      .slice(0, 5);
  });

  const gardensPromise = soft(async () => {
    const rows = await socrata("p78i-pat6", {
      "$limit": "800",
      "$where": `lat between ${lat - (1400 + CELL_COVERAGE.axis) / METERS_PER_LAT} and ${lat + (1400 + CELL_COVERAGE.axis) / METERS_PER_LAT} AND lon between ${lon - (1400 + CELL_COVERAGE.axis) / METERS_PER_LON} and ${lon + (1400 + CELL_COVERAGE.axis) / METERS_PER_LON}`,
      "$select": "gardenname,status,lat,lon,address",
    });
    const gardens = rows.flatMap((r) => {
      const la = num(r, "lat"), lo = num(r, "lon");
      if (la == null || lo == null || !text(r, "gardenname")) return [];
      const p = gameXY(la, lo);
      return [{ name: text(r, "gardenname") as string, status: text(r, "status"), ...p,
        distM: Math.round(Math.hypot(p.x - x, p.z - z)) }];
    }).sort((a, b) => a.distM - b.distM);
    return { count: gardens.length, nearest: gardens.slice(0, 4) };
  });

  // Dining Out NYC (fpeh-f7ci): only issued, unexpired licenses
  // stand tables (Segment 5). The point is the licensed business;
  // the client sets the tables at its frontage, roadway setups
  // only in their April-November season.
  const diningPromise = soft(async () => {
    const rows = await socrata("fpeh-f7ci", {
      "$limit": "2000",
      "$where": `${box(900)} AND license_status='Issued' AND license_expiration_date >= '${today}T00:00:00'`,
      "$select": "assumed_name_s,street,license_type,license_status,license_expiration_date,latitude,longitude",
    });
    const points = rows.flatMap((r) => {
      const la = num(r, "latitude"), lo = num(r, "longitude");
      if (la == null || lo == null) return [];
      const p = gameXY(la, lo);
      return [{ name: cleanText(r, "assumed_name_s"), street: cleanText(r, "street"),
        licenseType: cleanText(r, "license_type"),
        expires: (text(r, "license_expiration_date") ?? "").slice(0, 10) || null,
        ...p, distM: Math.round(Math.hypot(p.x - x, p.z - z)) }];
    }).sort((a, b) => a.distM - b.distM);
    return {
      count: rows.length,
      roadway: rows.filter((r) => /roadway/i.test(text(r, "license_type") ?? "")).length,
      sidewalk: rows.filter((r) => /sidewalk/i.test(text(r, "license_type") ?? "")).length,
      nearest: points.slice(0, 24),
    };
  });

  const storefrontsPromise = soft(async () => {
    const rows = await socrata("92iy-9c3n", {
      "$limit": "4000", "$order": "reporting_year DESC", "$where": `vacant_on_12_31 IS NOT NULL AND ${box(900)}`,
      "$select": "reporting_year,vacant_on_12_31,primary_business_activity",
    });
    const year = num(rows[0] ?? {}, "reporting_year");
    const current = year ? rows.filter((r) => num(r, "reporting_year") === year) : rows;
    if (!current.length) return null;
    return {
      year, reported: current.length,
      vacant: current.filter((r) => /^(y|yes|true|1)/i.test(text(r, "vacant_on_12_31") ?? "")).length,
    };
  });

  const restroomsPromise = soft(async () => {
    const rows = await socrata("i7jb-7jku", {
      "$limit": "600", "$where": box(2200),
      "$select": "facility_name,open,status,latitude,longitude,hours_of_operation",
    });
    return rows.flatMap((r) => {
      const la = num(r, "latitude"), lo = num(r, "longitude");
      if (la == null || lo == null) return [];
      const p = gameXY(la, lo);
      return [{ name: text(r, "facility_name") ?? "Public restroom", open: text(r, "open"),
        hours: text(r, "hours_of_operation"), ...p, distM: Math.round(Math.hypot(p.x - x, p.z - z)) }];
    }).sort((a, b) => a.distM - b.distM).slice(0, 4);
  });

  const popsPromise = soft(async () => {
    const rows = await socrata("rvih-nhyn", {
      "$limit": "600", "$where": box(1200),
      "$select": "building_name,public_space_type,latitude,longitude,hour_of_access_required",
    });
    const spaces = rows.flatMap((r) => {
      const la = num(r, "latitude"), lo = num(r, "longitude");
      if (la == null || lo == null) return [];
      const p = gameXY(la, lo);
      return [{ name: text(r, "building_name") ?? "Privately owned public space",
        type: text(r, "public_space_type"), hours: text(r, "hour_of_access_required"), ...p,
        distM: Math.round(Math.hypot(p.x - x, p.z - z)) }];
    }).sort((a, b) => a.distM - b.distM);
    return { count: spaces.length, nearest: spaces.slice(0, 4) };
  });

  const basketsPromise = soft(async () => {
    const rows = await socrata("8znf-7b2c", {
      "$limit": "10000", "$where": box(700),
      "$select": "baskettype",
    });
    return { count: rows.length };
  });

  const beachPromise = soft(async () => {
    const rows = await globalFeed<Row[]>("beach", 20 * 60_000, () => socrata("2xir-kwzz", {
      "$limit": "5", "$order": "sample_date DESC",
      "$select": "beach_name,sample_date,enterococci_results,units_or_notes",
    }));
    if (!rows) return null;
    return rows.map((r) => ({ beach: text(r, "beach_name") ?? "Beach",
      date: (text(r, "sample_date") ?? "").slice(0, 10),
      enterococci: num(r, "enterococci_results"), units: text(r, "units_or_notes") }));
  });

  const facilitiesPromise = soft(async () => {
    const rows = await socrata("ji82-xba5", {
      "$limit": "6000", "$where": box(1100),
      "$select": "facname,facgroup,facsubgrp,latitude,longitude,overagency",
    });
    const groups = new Map<string, number>();
    for (const r of rows) {
      const k = text(r, "facgroup");
      if (k) groups.set(k, (groups.get(k) ?? 0) + 1);
    }
    return {
      count: rows.length,
      groups: [...groups.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)
        .map(([name, count]) => ({ name, count })),
      nearest: rows.flatMap((r) => {
        const la = num(r, "latitude"), lo = num(r, "longitude");
        if (la == null || lo == null || !text(r, "facname")) return [];
        const p = gameXY(la, lo);
        return [{ name: text(r, "facname") as string, group: text(r, "facgroup"),
          distM: Math.round(Math.hypot(p.x - x, p.z - z)) }];
      }).sort((a, b) => a.distM - b.distM).slice(0, 5),
    };
  });

  // Open Streets (uiay-nctu): only approvals whose season includes
  // today are current (Segment 5). Probed live 2026-12-23, the
  // dataset's last approved season ended 2025-07-31, so the honest
  // answer today is none current, with that end date named —
  // expired approvals never pose as a car-free block. When a new
  // season is approved, geometry, days and hours ride along so
  // the block stands car-free exactly when DOT said it would.
  const openStreetsPromise = soft(async () => {
    const dayFields = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
    const [rows, maxRows] = await Promise.all([
      socrata("uiay-nctu", {
        "$limit": "600",
        "$where": `${circle("the_geom", 1600)} AND apprstartd <= '${today}T00:00:00' AND apprenddat >= '${today}T00:00:00'`,
        "$select": ["appronstre,apprfromst,apprtostre,orgname,reviewstat,apprdayswe",
          "apprstartd,apprenddat,the_geom",
          ...dayFields.flatMap((d) => [`appr${d}ope`, `appr${d}clo`])].join(","),
      }),
      globalFeed<Row[]>("open-streets-latest", 60 * 60_000,
        () => socrata("uiay-nctu", { "$limit": "1", "$select": "max(apprenddat) as latest_end" })),
    ]);
    const seenStreets = new Set<string>();
    const current = rows.filter((r) => {
      const k = `${text(r, "appronstre")}|${text(r, "apprfromst")}|${text(r, "apprtostre")}`;
      return !seenStreets.has(k) && seenStreets.add(k);
    }).flatMap((r) => {
      const lines = geoLinesXY(r, "the_geom");
      const points = lines[0] ?? [];
      if (points.length < 2) return [];
      const mid = points[Math.floor(points.length / 2)] ?? [x, z];
      return [{
        street: text(r, "appronstre") ?? "Open Street",
        from: text(r, "apprfromst"), to: text(r, "apprtostre"),
        organizer: text(r, "orgname"), days: text(r, "apprdayswe"),
        review: text(r, "reviewstat"),
        starts: (text(r, "apprstartd") ?? "").slice(0, 10) || null,
        ends: (text(r, "apprenddat") ?? "").slice(0, 10) || null,
        hours: dayFields.map((d) => {
          const open = text(r, `appr${d}ope`), close = text(r, `appr${d}clo`);
          return open && close ? [open, close] as [string, string] : null;
        }),
        points,
        distM: Math.round(Math.hypot(mid[0] - x, mid[1] - z)),
      }];
    }).sort((a, b) => a.distM - b.distM).slice(0, 8);
    return {
      current,
      latestEnd: (text(maxRows?.[0] ?? {}, "latest_end") ?? "").slice(0, 10) || null,
    };
  });

  // Segment 2 street-life points from NYC Open Data
  // (data.cityofnewyork.us), stood as props in Segment 3: named art,
  // monuments, drinking fountains, bus shelters and hydrants near
  // the player, plus DOT bike routes and planimetric cooling
  // towers. Counts are the query window's; points are nearest-first
  // with real distances, capped client-side by device (segment3Props).
  const publicArtPromise = soft(async () => {
    // Latitude/longitude are text columns here; the cast is required
    // (an uncast comparison is a Socrata 400, measured live).
    const reach = 1600 + CELL_COVERAGE.axis;
    const rows = await socrata("2pg3-gcaa", {
      "$limit": "400",
      "$where": `latitude::number between ${lat - reach / METERS_PER_LAT} and ${lat + reach / METERS_PER_LAT} AND longitude::number between ${lon - reach / METERS_PER_LON} and ${lon + reach / METERS_PER_LON}`,
      "$select": "title,artwork_type1,date_dedicated,date_created,location_name,latitude,longitude",
    });
    const works = rows.flatMap((r) => {
      const la = num(r, "latitude"), lo = num(r, "longitude");
      const title = cleanText(r, "title");
      if (la == null || lo == null || !title) return [];
      const p = gameXY(la, lo);
      const year = Number(cleanText(r, "date_dedicated") ?? cleanText(r, "date_created"));
      return [{ title, type: cleanText(r, "artwork_type1"),
        year: Number.isFinite(year) && year > 0 ? year : null,
        place: cleanText(r, "location_name"), ...p,
        distM: Math.round(Math.hypot(p.x - x, p.z - z)) }];
    }).filter((w) => w.distM <= 1609).sort((a, b) => a.distM - b.distM);
    return { count: works.length, nearest: works.slice(0, 24) };
  });

  const monumentsPromise = soft(async () => {
    const rows = await socrata("6rrm-vxj9", {
      "$limit": "400",
      "$where": `${circle("shape", 1600)} AND extant='Y'`,
      "$select": "name,parkname,dedicated,materials,shape",
    });
    const sites = rows.flatMap((r) => {
      const p = geoPointXY(r, "shape");
      const name = cleanText(r, "name");
      if (!p || !name) return [];
      const dedicated = cleanText(r, "dedicated");
      const year = dedicated ? Number(dedicated.slice(0, 4)) : NaN;
      return [{ name, park: cleanText(r, "parkname"),
        year: Number.isFinite(year) && year > 0 ? year : null,
        materials: cleanText(r, "materials"), ...p,
        distM: Math.round(Math.hypot(p.x - x, p.z - z)) }];
    }).filter((w) => w.distM <= 1609).sort((a, b) => a.distM - b.distM);
    return { count: sites.length, nearest: sites.slice(0, 24) };
  });

  const fountainsPromise = soft(async () => {
    const rows = await socrata("qnv7-p7a2", {
      "$limit": "600",
      "$where": circle("the_geom", 1600),
      "$select": "propertyna,position,featuresta,the_geom",
    });
    const points = rows.flatMap((r) => {
      if (/inactive|removed/i.test(text(r, "featuresta") ?? "")) return [];
      const p = geoPointXY(r, "the_geom");
      if (!p) return [];
      return [{ park: cleanText(r, "propertyna"), position: cleanText(r, "position"), ...p,
        distM: Math.round(Math.hypot(p.x - x, p.z - z)) }];
    }).filter((w) => w.distM <= 1609).sort((a, b) => a.distM - b.distM);
    return { count: points.length, nearest: points.slice(0, 40) };
  });

  const sheltersPromise = soft(async () => {
    const rows = await socrata("t4f2-8md7", {
      "$limit": "600",
      "$where": circle("location1", 1600),
      "$select": "shelter_id,busstopid,on_street,cross_stre,corner,location1",
    });
    const points = rows.flatMap((r) => {
      const p = geoPointXY(r, "location1");
      if (!p) return [];
      return [{ street: cleanText(r, "on_street"), cross: cleanText(r, "cross_stre"),
        corner: cleanText(r, "corner"), busStopId: cleanText(r, "busstopid"), ...p,
        distM: Math.round(Math.hypot(p.x - x, p.z - z)) }];
    }).filter((w) => w.distM <= 1609).sort((a, b) => a.distM - b.distM);
    const nearest = points.slice(0, 32);
    // Bus Stop Assets (gkb8-hn5i) has no coordinates of its own; it
    // joins on the shelter's busstopid, which is also the MTA GTFS
    // stop id. Routes, bench and leaning-bar flags ride along so a
    // shelter is the stop the city records, not a generic box.
    // Bench/leaning-only stops carry no point in either feed, so
    // they are not placed from a guess.
    const ids = [...new Set(nearest.map((q) => q.busStopId).filter(Boolean) as string[])].slice(0, 32);
    const assets = ids.length ? await soft(() => socrata("gkb8-hn5i", {
      "$limit": "64",
      "$where": `bus_stop_id IN (${ids.map((id) => `'${id.replace(/'/g, "")}'`).join(",")})`,
      "$select": "bus_stop_id,routes,num_of_shelters,shelter_in_service,bench,leaning_bar",
    })) : null;
    const byStop = new Map((assets ?? []).map((r) => [cleanText(r, "bus_stop_id"), r]));
    return { count: points.length, nearest: nearest.map((q) => {
      const asset = q.busStopId ? byStop.get(q.busStopId) : undefined;
      return { ...q,
        routes: asset ? cleanText(asset, "routes") : null,
        shelters: asset ? num(asset, "num_of_shelters") : null,
        shelterInService: asset ? asset.shelter_in_service === true : null,
        bench: asset ? asset.bench === true : null,
        leaningBar: asset ? asset.leaning_bar === true : null };
    }) };
  });

  const hydrantsPromise = soft(async () => {
    const [countRows, pointRows] = await Promise.all([
      socrata("5bgh-vtsn", {
        "$select": "count(*) as n",
        "$where": `within_circle(the_geom,${lat},${lon},805)`,
      }),
      // The points themselves, nearest-first after the pull: the
      // count window is half a mile, the props stand within the
      // client's capped radius. A dense cell returns more rows
      // than any phone stands; the cap is spent nearest.
      socrata("5bgh-vtsn", {
        "$limit": "2500",
        "$where": `within_circle(the_geom,${lat},${lon},${900 + CELL_COVERAGE.corner})`,
        "$select": "unitid,latitude,longitude",
      }),
    ]);
    const count = num(countRows[0] ?? {}, "n");
    if (count == null) return null;
    const nearest = pointRows.flatMap((r) => {
      const la = num(r, "latitude"), lo = num(r, "longitude");
      if (la == null || lo == null) return [];
      const p = gameXY(la, lo);
      return [{ unitId: cleanText(r, "unitid"), ...p,
        distM: Math.round(Math.hypot(p.x - x, p.z - z)) }];
    }).filter((w) => w.distM <= 900).sort((a, b) => a.distM - b.distM).slice(0, 140);
    return { count, nearest };
  });

  // DOT bike routes (mzxg-pwib): current facility lines near the
  // player, painted where DOT built them. Facility class carries
  // protected vs painted vs shared; retired segments never paint.
  const bikeRoutesPromise = soft(async () => {
    const rows = await socrata("mzxg-pwib", {
      "$limit": "500",
      "$where": `${circle("the_geom", 900)} AND status='Current'`,
      "$select": "street,fromstreet,tostreet,facilitycl,allclasses,bikedir,lanecount,the_geom",
    });
    const routes = rows.flatMap((r) => geoLinesXY(r, "the_geom").map((points) => {
      const mid = points[Math.floor(points.length / 2)] ?? [x, z];
      return {
        street: cleanText(r, "street"), from: cleanText(r, "fromstreet"),
        to: cleanText(r, "tostreet"), facilityClass: cleanText(r, "facilitycl"),
        direction: cleanText(r, "bikedir"), lanes: num(r, "lanecount"),
        points, distM: Math.round(Math.hypot(mid[0] - x, mid[1] - z)),
      };
    })).filter((w) => w.distM <= 1100).sort((a, b) => a.distM - b.distM).slice(0, 90);
    return { count: routes.length, nearest: routes };
  });

  // Planimetric cooling towers (x748-37q7): roof equipment polygons
  // with their BIN, centroid and captured size. The client stands
  // each on the mapped building under its centroid; a polygon with
  // no building under it is not floated over the street.
  const coolingTowersPromise = soft(async () => {
    const rows = await socrata("x748-37q7", {
      "$limit": "500",
      "$where": circle("the_geom", 900),
      "$select": "bin,status,the_geom",
    });
    const towers = rows.flatMap((r) => {
      const p = geoPolygonXY(r, "the_geom");
      if (!p) return [];
      return [{ bin: cleanText(r, "bin"), status: cleanText(r, "status"), ...p,
        distM: Math.round(Math.hypot(p.x - x, p.z - z)) }];
    }).filter((w) => w.distM <= 1100).sort((a, b) => a.distM - b.distM);
    return { count: towers.length, nearest: towers.slice(0, 56) };
  });

  // Segment 5 Parks anchors: dog runs (hxx3-bwgv, 95 active),
  // skateparks (8knb-zsb6, 44), pools (y5rm-wagw, 91) and
  // playgrounds with dedicated children's areas (j55h-3upk,
  // 1,013) — polygon inventories probed live 2026-12-23. The
  // centroid and captured size stand the place; the client fills
  // it by the scene's date and hour (segment5Life.ts anchorPlan),
  // so an outdoor pool in December is a drained basin, not a
  // summer crowd in the snow.
  const anchorFeed = (
    id: string, geom: string, select: string,
    read: (r: Row) => { name: string; detail: string | null } | null,
  ) => soft(async () => {
    const rows = await socrata(id, {
      "$limit": "400",
      "$where": circle(geom, 1600),
      "$select": select,
    });
    const sites = rows.flatMap((r) => {
      const p = geoPolygonXY(r, geom);
      const named = read(r);
      if (!p || !named) return [];
      return [{ ...named, ...p,
        distM: Math.round(Math.hypot(p.x - x, p.z - z)) }];
    }).filter((w) => w.distM <= 1609).sort((a, b) => a.distM - b.distM);
    return { count: sites.length, nearest: sites.slice(0, 16) };
  });
  const dogRunsPromise = anchorFeed("hxx3-bwgv", "the_geom",
    "name,dog_area_type,surface,featurestatus,the_geom", (r) => {
      if (/inactive|closed|removed/i.test(text(r, "featurestatus") ?? "")) return null;
      const name = cleanText(r, "name");
      return name ? { name, detail: cleanText(r, "surface") } : null;
    });
  const skateparksPromise = anchorFeed("8knb-zsb6", "the_geom",
    "name,features_1,features_2,the_geom", (r) => {
      const name = cleanText(r, "name");
      const features = [cleanText(r, "features_1"), cleanText(r, "features_2")]
        .filter(Boolean).join(" · ");
      return name ? { name, detail: features || null } : null;
    });
  const poolsPromise = anchorFeed("y5rm-wagw", "polygon",
    "name,location,pooltype,polygon", (r) => {
      const name = cleanText(r, "name");
      if (!name) return null;
      const where = cleanText(r, "location");
      const type = cleanText(r, "pooltype");
      return { name, detail: [where, type].filter(Boolean).join(" · ") || null };
    });
  const playgroundsPromise = anchorFeed("j55h-3upk", "shape",
    "publicname,publiclocation,shape", (r) => {
      const name = cleanText(r, "publicname");
      return name ? { name, detail: cleanText(r, "publiclocation") } : null;
    });

  // Public schools from the DOE's own records: where each school is and
  // what kind it is (2019-20 locations, the newest point file), current
  // enrollment and capacity, and the building's actual room functions.
  // No principal names, no student-level anything: counts and rooms.
  // Sanitation is not a neighbourhood-cell feed: the schedule belongs
  // to the DSNY polygon the player is standing in, and a 600 m cell
  // can straddle a boundary. The caller asks getSanitation at the
  // centre of the player's 25 m cell; this bundle leaves the slot
  // empty for it to fill.
  const sanitationPromise: Promise<Awaited<ReturnType<typeof getSanitation>>> =
    Promise.resolve(null);

  const schoolsPromise = soft(async () => {
    // Every school location in the city, pulled once per half day
    // and shared by all cells (parallel cells used to duplicate
    // the 5,000-row pull before either finished).
    const locations = await globalFeed<Row[]>("school-locations", 12 * 3600_000,
      () => socrata("wg9x-4ke6", {
        "$limit": "5000",
        "$select": "location_code,location_name,location_type_description,location_category_description,grades_final_text,primary_building_code,primary_address_line_1,latitude,longitude",
      }));
    if (!locations) return [];
    const near = locations.flatMap((r) => {
      const la = num(r, "latitude"), lo = num(r, "longitude");
      const code = text(r, "location_code"), name = text(r, "location_name");
      if (la == null || lo == null || !code || !name) return [];
      const p = gameXY(la, lo);
      const dist = Math.hypot(p.x - x, p.z - z);
      return dist < 2125 ? [{ r, code, name, ...p, dist }] : [];
    }).sort((a, b) => a.dist - b.dist).slice(0, 30);
    if (!near.length) return [];
    const buildings = [...new Set(near.map((n) => text(n.r, "primary_building_code")).filter(Boolean) as string[])].slice(0, 14);
    const inList = buildings.map((b) => `'${b.replace(/'/g, "")}'`).join(",");
    const [enrollMax, roomsMax] = await Promise.all([
      globalFeed<Row[]>("school-enroll-asof", 60 * 60_000,
        () => socrata("gkd7-3vk7", { "$select": "max(data_as_of) as m", "$limit": "1" })),
      globalFeed<Row[]>("school-rooms-asof", 60 * 60_000,
        () => socrata("wavz-fkw8", { "$select": "max(data_as_of) as m", "$limit": "1" })),
    ]);
    const enrollAsOf = text(enrollMax?.[0] ?? {}, "m");
    const roomsAsOf = text(roomsMax?.[0] ?? {}, "m");
    const [enrollment, roomRows] = await Promise.all([
      enrollAsOf && inList ? soft(() => socrata("gkd7-3vk7", {
        "$limit": "200", "$where": `bldg_id IN (${inList}) AND data_as_of='${enrollAsOf}'`,
        "$select": "bldg_id,bldg_enroll,target_bldg_cap,org_id,org_enroll,org_target_cap,org_target_util",
      })) : null,
      roomsAsOf && inList ? soft(() => socrata("wavz-fkw8", {
        "$limit": "2000", "$where": `bldg_id IN (${inList}) AND data_as_of='${roomsAsOf}'`,
        "$select": "bldg_id,room_function,count(*) as n", "$group": "bldg_id,room_function",
      })) : null,
    ]);
    const roomsFor = (building: string | null) => {
      const rows = (roomRows ?? []).filter((r) => text(r, "bldg_id") === building);
      if (!rows.length) return null;
      const count = (re: RegExp) => rows.reduce((sum, r) =>
        sum + (re.test(text(r, "room_function") ?? "") ? num(r, "n") ?? 0 : 0), 0);
      return {
        total: rows.reduce((sum, r) => sum + (num(r, "n") ?? 0), 0),
        classrooms: count(/CLASSROOM|GRADE|KINDERGARTEN|PRE-K|ICT/i),
        science: count(/SCIENCE|BIOLOGY|CHEMISTRY|PHYSICS/i),
        art: count(/ART ROOM|ART STUDIO|CERAMICS/i),
        music: count(/MUSIC|BAND|CHORUS|ORCHESTRA/i),
        computer: count(/COMPUTER|TECHNOLOGY|ROBOTICS|STEM/i),
        library: count(/LIBRARY|MEDIA CENTER/i),
        gym: count(/GYMNASIUM|GYM |PHYSICAL EDUCATION/i),
        auditorium: count(/AUDITORIUM|THEAT/i),
        cafeteria: count(/CAFETERIA/i),
        nurse: count(/NURSE|MEDICAL/i),
        guidance: count(/GUIDANCE|COUNSEL/i),
        early: count(/PRE-K|KINDERGARTEN/i),
        culinary: count(/CULINARY|FOODS|HOME ECONOMICS/i),
        shop: count(/SHOP|VOCATIONAL|AUTO|CARPENTRY|ELECTRICAL/i),
        dance: count(/DANCE/i),
      };
    };
    return near.map((n) => {
      const building = text(n.r, "primary_building_code");
      const org = (enrollment ?? []).find((r) => text(r, "org_id") === n.code);
      const bldg = (enrollment ?? []).find((r) => text(r, "bldg_id") === building);
      return {
        code: n.code, name: n.name,
        type: text(n.r, "location_type_description"),
        category: text(n.r, "location_category_description"),
        grades: text(n.r, "grades_final_text"), building,
        address: text(n.r, "primary_address_line_1")?.replace(/\u00a0/g, " ") ?? null,
        x: n.x, z: n.z,
        enrollment: org ? num(org, "org_enroll") : null,
        capacity: org ? num(org, "org_target_cap") : null,
        utilization: org ? num(org, "org_target_util") : null,
        buildingEnrollment: bldg ? num(bldg, "bldg_enroll") : null,
        buildingCapacity: bldg ? num(bldg, "target_bldg_cap") : null,
        enrollmentAsOf: org || bldg ? (enrollAsOf ?? "").slice(0, 10) : null,
        roomsAsOf: roomsFor(building) ? (roomsAsOf ?? "").slice(0, 10) : null,
        rooms: roomsFor(building),
      };
    });
  });

  const [rats, calls311, foodGrades, trees, trafficSpeeds, collisions, counter, harbor, ferryRidership, meters,
    cityAtWork, floodNet, pavement, resurfacing, linkNyc, markets, gardens, diningOut, storefronts,
    restrooms, pops, litterBaskets, beach, facilities, openStreets, publicArt, monuments,
    drinkingFountains, busShelters, hydrants, bikeRoutes, coolingTowers, schools, sanitation,
    dogRuns, skateparks, pools, playgrounds] =
    await Promise.all([ratsPromise, callsPromise, foodPromise, treesPromise, speedsPromise,
      crashesPromise, countsPromise, harborPromise, ferryPromise, metersPromise,
      cityAtWorkPromise, floodPromise, pavementPromise, resurfacingPromise, linkPromise,
      marketsPromise, gardensPromise, diningPromise, storefrontsPromise, restroomsPromise,
      popsPromise, basketsPromise, beachPromise, facilitiesPromise, openStreetsPromise,
      publicArtPromise, monumentsPromise, fountainsPromise, sheltersPromise, hydrantsPromise,
      bikeRoutesPromise, coolingTowersPromise, schoolsPromise, sanitationPromise,
      dogRunsPromise, skateparksPromise, poolsPromise, playgroundsPromise]);
  return { rats, calls311, foodGrades: foodGrades ?? [], trees, trafficSpeeds, collisions,
    counter, harbor, ferryRidership, meters, cityAtWork, floodNet: floodNet ?? [], pavement,
    resurfacing: resurfacing ?? [], linkNyc, markets: markets ?? [], gardens, diningOut,
    storefronts, restrooms: restrooms ?? [], pops, litterBaskets, beach: beach ?? [],
    facilities, openStreets, publicArt, monuments, drinkingFountains,
    busShelters, hydrants, bikeRoutes, coolingTowers, schools: schools ?? [], sanitation,
    dogRuns, skateparks, pools, playgrounds };
}

/** DSNY collection frequencies for the polygon at this point
 * (dataset rv63-53db, tested 2026-12-16: intersects() point lookup;
 * Times Square returned MN05 refuse Mon/Wed/Fri). No polygon, no
 * claim. Callers pass the centre of the player's 25 m cell
 * (sanitationCell), never a 600 m neighbourhood anchor: that anchor
 * only moves after ~700 m of travel, so its schedule could belong
 * to a polygon streets away. An upstream failure throws rather
 * than answering null: the caller's feed cache negative-caches a
 * failure for 30 s and can serve a stale schedule, while a null
 * success would be cached as "no polygon here" for the full TTL. */
export async function getSanitation(x: number, z: number) {
  const lat = ORIGIN.lat - z / METERS_PER_LAT;
  const lon = ORIGIN.lon + x / METERS_PER_LON;
  const rows = await socrata("rv63-53db", {
    "$limit": "1",
    "$where": `intersects(multipolygon,'POINT (${lon} ${lat})')`,
    "$select": "district,section,schedulecode,frequency,freq_refuse,freq_recycling,freq_organics,freq_bulk",
  });
  const r = rows[0]; if (!r) return null;
  return { district: text(r, "district"), section: text(r, "section"),
    schedule: text(r, "schedulecode"), refuse: text(r, "freq_refuse"),
    recycling: text(r, "freq_recycling"), organics: text(r, "freq_organics"),
    bulk: text(r, "freq_bulk") };
}
