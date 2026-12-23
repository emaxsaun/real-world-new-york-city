// The rest of the city's open feeds that can honestly stand in a game,
// audited live 2026-12-16 (see DATA-SOURCES.md for what was rejected and
// why). Every section is isolated and dated: a feed that does not answer
// is absent, a stale feed says its own date, and nothing is simulated
// in a feed's clothes. Rats are the Health Department's own inspection
// record behind the NYC Rat Map; 311 is an allowlist of street-life
// complaint types, never people in distress; collisions are counts,
// never a spectacle.

import { USER_AGENT } from "./guards";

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

async function socrata(id: string, params: Record<string, string>): Promise<Row[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(
      `https://data.cityofnewyork.us/resource/${id}.json?${new URLSearchParams(params)}`,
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
let cityAtWorkCache: { at: number; value: CityAtWork } | null = null;
let schoolLocationsCache: { at: number; rows: Row[] } | null = null;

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
      "$select": "camis,dba,grade,score,inspection_date,latitude,longitude,cuisine_description",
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
    const rows = await socrata("i4gi-tjb9", {
      "$limit": "5000", "$select": "speed,data_as_of,link_name,borough,link_points",
    });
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
    const sensors = await socrata("6up2-gnw8", {
      "$limit": "2000", "$select": "id,name,lat,lon,travelmodes,lastdata",
    });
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
    const rows = await socrata("5uug-f49n", { "$limit": "1", "$order": "sample_date DESC" });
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
    const rows = await socrata("6eng-46dm", {
      "$limit": "1", "$order": "date DESC", "$where": "whitehall_terminal IS NOT NULL",
    });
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
  const cityAtWorkPromise = soft(async () => {
    if (cityAtWorkCache && Date.now() - cityAtWorkCache.at < 12 * 3600_000) return cityAtWorkCache.value;
    const years = await socrata("k397-673e", {
      "$select": "max(fiscal_year) as y", "$limit": "1",
    });
    const year = num(years[0] ?? {}, "y");
    if (!year) return null;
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
    const titleRows = await soft(() => socrata("k397-673e", {
      "$select": "title_description,count(*) as n,avg(base_salary) as avg_salary",
      "$where": `fiscal_year=${fiscalYear} AND title_description IS NOT NULL AND pay_basis='per Annum'`,
      "$group": "title_description", "$order": "n DESC", "$limit": "14",
    }));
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
    cityAtWorkCache = { at: Date.now(), value };
    return value;
  });

  const floodPromise = soft(async () => {
    const rows = await socrata("aq7i-eu5q", {
      "$limit": "6", "$order": "flood_start_time DESC",
      "$select": "sensor_name,flood_start_time,max_depth_inches,duration_mins",
    });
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
    const rows = await socrata("xnfm-u3k5", {
      "$limit": "40", "$order": "date DESC",
      "$where": `date >= '${daysAgo(21)}T00:00:00'`,
      "$select": "date,onstreetname,fromstreetname,tostreetname,worktype,shifttype,location_wkt,boroughname",
    });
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

  const diningPromise = soft(async () => {
    const rows = await socrata("fpeh-f7ci", {
      "$limit": "2000", "$where": box(900),
      "$select": "assumed_name_s,license_type,license_status,latitude,longitude",
    });
    return {
      count: rows.length,
      roadway: rows.filter((r) => /roadway/i.test(text(r, "license_type") ?? "")).length,
      sidewalk: rows.filter((r) => /sidewalk/i.test(text(r, "license_type") ?? "")).length,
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
    const rows = await socrata("2xir-kwzz", {
      "$limit": "5", "$order": "sample_date DESC",
      "$select": "beach_name,sample_date,enterococci_results,units_or_notes",
    });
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

  const openStreetsPromise = soft(async () => {
    const rows = await socrata("uiay-nctu", {
      "$limit": "600",
      "$where": `${circle("the_geom", 1600)}`,
      "$select": "appronstre,apprfromst,apprtostre,orgname,reviewstat,apprdayswe",
    });
    const seenStreets = new Set<string>();
    return rows.filter((r) => {
      const k = `${text(r, "appronstre")}|${text(r, "apprfromst")}|${text(r, "apprtostre")}`;
      return !seenStreets.has(k) && seenStreets.add(k);
    }).slice(0, 6).map((r) => ({
      street: text(r, "appronstre") ?? "Open Street",
      from: text(r, "apprfromst"), to: text(r, "apprtostre"),
      organizer: text(r, "orgname"), days: text(r, "apprdayswe"),
    }));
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
    if (!schoolLocationsCache || Date.now() - schoolLocationsCache.at > 12 * 3600_000) {
      const rows = await socrata("wg9x-4ke6", {
        "$limit": "5000",
        "$select": "location_code,location_name,location_type_description,location_category_description,grades_final_text,primary_building_code,primary_address_line_1,latitude,longitude",
      });
      schoolLocationsCache = { at: Date.now(), rows };
    }
    const near = schoolLocationsCache.rows.flatMap((r) => {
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
      soft(() => socrata("gkd7-3vk7", { "$select": "max(data_as_of) as m", "$limit": "1" })),
      soft(() => socrata("wavz-fkw8", { "$select": "max(data_as_of) as m", "$limit": "1" })),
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
    restrooms, pops, litterBaskets, beach, facilities, openStreets, schools, sanitation] =
    await Promise.all([ratsPromise, callsPromise, foodPromise, treesPromise, speedsPromise,
      crashesPromise, countsPromise, harborPromise, ferryPromise, metersPromise,
      cityAtWorkPromise, floodPromise, pavementPromise, resurfacingPromise, linkPromise,
      marketsPromise, gardensPromise, diningPromise, storefrontsPromise, restroomsPromise,
      popsPromise, basketsPromise, beachPromise, facilitiesPromise, openStreetsPromise, schoolsPromise, sanitationPromise]);
  void today;
  return { rats, calls311, foodGrades: foodGrades ?? [], trees, trafficSpeeds, collisions,
    counter, harbor, ferryRidership, meters, cityAtWork, floodNet: floodNet ?? [], pavement,
    resurfacing: resurfacing ?? [], linkNyc, markets: markets ?? [], gardens, diningOut,
    storefronts, restrooms: restrooms ?? [], pops, litterBaskets, beach: beach ?? [],
    facilities, openStreets: openStreets ?? [], schools: schools ?? [], sanitation };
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
