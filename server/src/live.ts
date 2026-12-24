// Real-city feeds for the sandbox. Every section is isolated: a feed that
// does not answer returns null/empty and the game keeps its labelled
// simulation. Nothing here invents a current value.
//
// All of these are public, key-free sources: weather and air quality are
// Open-Meteo, alerts are the National Weather Service, scores are ESPN's
// public (unofficial) scoreboard, and the rest are NOAA, Citi Bike, the
// MTA and NYC Open Data.

import { CELL_COVERAGE, getNearbyFeeds, getSanitation, sanitationCell } from "./nearby";
import { createFeedCache, geoJsonLines, USER_AGENT } from "./guards";

const ORIGIN = { lat: 40.758, lon: -73.9855 };
const METERS_PER_LAT = 111_320;
const METERS_PER_LON = 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180);

// Single-flight per key, negative caching, a 6 h stale cap and a bounded
// sweep (see guards.ts): a lapsed TTL must not stampede an upstream, and
// a weather alert must not outlive an outage by days.
const cached = createFeedCache();

async function fetchJson<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { accept: "application/json", "user-agent": USER_AGENT },
    });
    if (!response.ok) throw new Error(`${response.status} ${url}`);
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function nyDate(offsetDays = 0): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const date = new Date(`${parts}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

function nthWeekday(year: number, month: number, weekday: number, nth: number): number {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return 1 + ((weekday - first + 7) % 7) + (nth - 1) * 7;
}

function lastWeekday(year: number, month: number, weekday: number): number {
  const last = new Date(Date.UTC(year, month, 0));
  return last.getUTCDate() - ((last.getUTCDay() - weekday + 7) % 7);
}

export function computedHoliday(date: string): string | null {
  const [year = 2026, month = 1, day = 1] = date.split("-").map(Number);
  const fixed: Record<string, string> = {
    "1-1": "New Year's Day", "2-12": "Lincoln's Birthday", "6-19": "Juneteenth",
    "7-4": "Independence Day", "11-11": "Veterans Day", "12-25": "Christmas Day",
  };
  if (fixed[`${month}-${day}`]) return fixed[`${month}-${day}`] ?? null;
  if (month === 1 && day === nthWeekday(year, 1, 1, 3)) return "Martin Luther King Jr. Day";
  if (month === 2 && day === nthWeekday(year, 2, 1, 3)) return "Washington's Birthday";
  if (month === 5 && day === lastWeekday(year, 5, 1)) return "Memorial Day";
  if (month === 9 && day === nthWeekday(year, 9, 1, 1)) return "Labor Day";
  if (month === 10 && day === nthWeekday(year, 10, 1, 2)) return "Indigenous Peoples' Day / Columbus Day";
  if (month === 11 && day === nthWeekday(year, 11, 4, 4)) return "Thanksgiving";
  return null;
}

function computedSeason(date: string): string {
  const [, month = 1, day = 1] = date.split("-").map(Number);
  const md = month * 100 + day;
  if (md >= 320 && md < 621) return "Spring";
  if (md >= 621 && md < 923) return "Summer";
  if (md >= 923 && md < 1221) return "Fall";
  return "Winter";
}

interface GbfsInfo {
  data: { stations: { station_id: string; name: string; lat: number; lon: number }[] };
}
interface GbfsStatus {
  last_updated?: number;
  data: { stations: {
    station_id: string; num_bikes_available: number; num_ebikes_available?: number;
    num_docks_available: number; is_renting: number | boolean; is_returning: number | boolean;
  }[] };
}
type SocrataRow = Record<string, unknown>;
const text = (row: SocrataRow, key: string): string | null =>
  typeof row[key] === "string" && row[key] ? (row[key] as string) : null;

/** WMO weather codes in words the game already understands: its sky, fog and
 * precipitation read the description for rain, snow, cloud and fog. */
function weatherWords(code: number): string {
  const words: Record<number, string> = {
    0: "Clear", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast clouds",
    45: "Fog", 48: "Freezing fog",
    51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle",
    56: "Freezing drizzle", 57: "Freezing drizzle",
    61: "Light rain", 63: "Rain", 65: "Heavy rain",
    66: "Freezing rain", 67: "Freezing rain",
    71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains",
    80: "Light rain showers", 81: "Rain showers", 82: "Violent rain showers",
    85: "Snow showers", 86: "Snow showers",
    95: "Thunderstorm", 96: "Thunderstorm with hail", 99: "Thunderstorm with hail",
  };
  return words[code] ?? "Current conditions";
}

function aqiWords(aqi: number): string {
  if (aqi <= 50) return "Good";
  if (aqi <= 100) return "Moderate";
  if (aqi <= 150) return "Unhealthy for sensitive groups";
  if (aqi <= 200) return "Unhealthy";
  if (aqi <= 300) return "Very unhealthy";
  return "Hazardous";
}

/** "2026-12-15T07:12" (already New York local) as "7:12 AM". */
function clockWords(localIso: string | undefined): string | null {
  const m = /T(\d{2}):(\d{2})/.exec(localIso ?? "");
  if (!m) return null;
  const hour = Number(m[1]);
  const suffix = hour >= 12 ? "PM" : "AM";
  return `${hour % 12 || 12}:${m[2]} ${suffix}`;
}

const NEW_YORK_TEAMS = new Set([
  "New York Yankees", "New York Mets", "New York Knicks", "Brooklyn Nets",
  "New York Rangers", "New York Islanders", "New York Giants",
  "New York Jets", "New York Liberty",
]);

interface EspnEvent {
  name?: string;
  date?: string;
  status?: { type?: { state?: string; detail?: string; shortDetail?: string } };
  competitions?: {
    competitors?: { score?: string; team?: { displayName?: string } }[];
  }[];
}

/** The sanitation schedule for the 25 m cell containing (x, z),
 * queried at the cell centre so the cache key names exactly the
 * ground the answer describes. */
type Sanitation = Awaited<ReturnType<typeof getSanitation>>;
const NO_POLYGON = { none: true } as const;
/** "No polygon covers this cell" is an answer; "DSNY did not answer" is
 * not. The feed cache hands a failure back as null, the same value as a
 * real no-polygon result, and the client keeps any answer for 20 minutes:
 * a 30-second DSNY hiccup hid the sanitation line for that cell for 20
 * minutes. A sentinel keeps the two apart through the cache. */
export async function lookupSanitation(
  x: number, z: number, load: (x: number, z: number) => Promise<Sanitation> = getSanitation,
): Promise<{ ok: true; value: Sanitation } | { ok: false }> {
  const cell = sanitationCell(x, z);
  const found: NonNullable<Sanitation> | typeof NO_POLYGON | null =
    await cached<NonNullable<Sanitation> | typeof NO_POLYGON>(
    `sanitation:${cell.x}:${cell.z}`, 20 * 60_000,
    async () => (await load(cell.x, cell.z)) ?? NO_POLYGON);
  if (found === null) return { ok: false };
  return { ok: true, value: "none" in found ? null : found };
}
export async function getSanitationAt(x: number, z: number): Promise<Sanitation> {
  const answer = await lookupSanitation(x, z);
  return answer.ok ? answer.value : null;
}

export async function getLiveCityData(
  x: number, z: number, sx?: number, sz?: number,
) {
  const today = nyDate();
  const areaKey = `${Math.round(x / 600)}:${Math.round(z / 600)}`;
  // Cache identity matches query scope:
  // every point-dependent loader queries the deterministic centre of
  // the cell its key names, never the first caller's precise point.
  // Weather does not vary at 600 m, so its cell is 3 km; radius feeds
  // widen by the cell half-diagonal so no caller loses coverage.
  const centre = (cell: number) => ({ x: Math.round(x / cell) * cell, z: Math.round(z / cell) * cell });
  const cell600 = centre(600);
  const lat600 = ORIGIN.lat - cell600.z / METERS_PER_LAT;
  const lon600 = ORIGIN.lon + cell600.x / METERS_PER_LON;
  const weatherCell = centre(3000);
  const lat = ORIGIN.lat - weatherCell.z / METERS_PER_LAT;
  const lon = ORIGIN.lon + weatherCell.x / METERS_PER_LON;

  const weatherPromise = cached(`weather:${weatherCell.x}:${weatherCell.z}`, 5 * 60_000, async () => {
    const at = `latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&timezone=America%2FNew_York`;
    const [forecast, air, nws] = await Promise.all([
      fetchJson<{
        current?: { temperature_2m?: number; weather_code?: number };
        daily?: { sunrise?: string[]; sunset?: string[] };
      }>(
        `https://api.open-meteo.com/v1/forecast?${at}&current=temperature_2m,weather_code&daily=sunrise,sunset&temperature_unit=fahrenheit&forecast_days=1`,
      ),
      // Air quality and alerts are garnish on the weather: either can fail
      // without taking the conditions down with it.
      fetchJson<{ current?: { us_aqi?: number } }>(
        `https://air-quality-api.open-meteo.com/v1/air-quality?${at}&current=us_aqi`,
      ).catch(() => null),
      fetchJson<{ features?: { properties?: { headline?: string; event?: string } }[] }>(
        `https://api.weather.gov/alerts/active?point=${lat.toFixed(4)},${lon.toFixed(4)}`,
      ).catch(() => null),
    ]);
    const aqi = air?.current?.us_aqi;
    const alerts = [
      ...new Set(
        (nws?.features ?? []).flatMap((f) => {
          const line = f.properties?.headline ?? f.properties?.event;
          return line ? [line] : [];
        }),
      ),
    ].slice(0, 4);
    return {
      description: weatherWords(forecast.current?.weather_code ?? -1),
      temperature: forecast.current?.temperature_2m ?? null,
      unit: "F",
      airQualityIndex: typeof aqi === "number" ? Math.round(aqi) : null,
      airQualityDescription: typeof aqi === "number" ? aqiWords(aqi) : null,
      sunrise: clockWords(forecast.daily?.sunrise?.[0]),
      sunset: clockWords(forecast.daily?.sunset?.[0]),
      alerts,
    };
  });

  const tidePromise = cached("tide:battery", 5 * 60_000, async () => {
    const data = await fetchJson<{ data?: { t: string; v: string }[] }>(
      "https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=water_level&format=json&time_zone=gmt&units=english&datum=MLLW&station=8518750&date=latest&application=RealWorldNYC",
    );
    const row = data.data?.[0];
    if (!row || !Number.isFinite(Number(row.v))) throw new Error("NOAA returned no water level");
    return { feet: Number(row.v), observedAt: `${row.t} GMT`, station: "The Battery (NOAA 8518750)" };
  });

  // The GBFS files are the whole system — thousands of stations —
  // however small the neighbourhood asking. They are pulled once
  // a minute for the whole server and derived per area below;
  // keying the download by area re-fetched and re-parsed both
  // files for every 600 m cell a player crossed.
  const citiRaw = cached("citibike:gbfs", 60_000, async () => {
    const [info, status] = await Promise.all([
      fetchJson<GbfsInfo>("https://gbfs.citibikenyc.com/gbfs/en/station_information.json"),
      fetchJson<GbfsStatus>("https://gbfs.citibikenyc.com/gbfs/en/station_status.json"),
    ]);
    return { info, status };
  });
  const citiPromise = cached(`citibike:${areaKey}`, 60_000, async () => {
    const raw = await citiRaw;
    if (!raw) throw new Error("Citi Bike GBFS did not answer");
    const { info, status } = raw;
    const byId = new Map(status.data.stations.map((s) => [s.station_id, s]));
    const docks = info.data.stations.flatMap((station) => {
      const sx = (station.lon - ORIGIN.lon) * METERS_PER_LON;
      const sz = -(station.lat - ORIGIN.lat) * METERS_PER_LAT;
      const s = byId.get(station.station_id);
      if (!s || Math.hypot(sx - cell600.x, sz - cell600.z) > 3650 + CELL_COVERAGE.corner) return [];
      return [{
        dist: Math.hypot(sx - cell600.x, sz - cell600.z),
        name: station.name,
        bikes: s.num_bikes_available,
        ebikes: s.num_ebikes_available ?? 0,
        docks: s.num_docks_available,
        renting: s.is_renting === true || s.is_renting === 1,
        returning: s.is_returning === true || s.is_returning === 1,
      }];
    });
    // Nearest dock first; the count is every dock in reach either way.
    docks.sort((a, b) => a.dist - b.dist);
    return {
      docks: docks.map(({ dist: _dist, ...dock }) => dock),
      asOf: status.last_updated ? new Date(status.last_updated * 1000).toISOString() : new Date().toISOString(),
    };
  });

  const constructionPromise = cached(`construction:${areaKey}:${today}`, 60 * 60_000, async () => {
    const params = new URLSearchParams({
      "$limit": "400",
      "$where": `within_circle(the_geom,${lat600},${lon600},${1550 + CELL_COVERAGE.corner}) AND work_start_date <= '${today}T00:00:00' AND work_end_date >= '${today}T00:00:00'`,
    });
    const rows = await fetchJson<SocrataRow[]>(`https://data.cityofnewyork.us/resource/i6b5-j7bu.json?${params}`);
    const permits = rows.flatMap((row) => {
      // Lines stay lines: a MultiLineString permit must not acquire a
      // fictional segment between two separate streets. The record
      // also stays one permit, so the nearby-permit count stays true.
      const lines = geoJsonLines(row.the_geom).slice(0, 12).map((line) =>
        line.slice(0, 80).map(([lon, lat]): [number, number] => [
          Math.round((lon - ORIGIN.lon) * METERS_PER_LON * 10) / 10,
          Math.round(-(lat - ORIGIN.lat) * METERS_PER_LAT * 10) / 10,
        ]));
      if (!lines.length) return [];
      return [{
        street: text(row, "onstreetname") ?? "Mapped street",
        from: text(row, "fromstreetname"),
        to: text(row, "tostreetname"),
        purpose: text(row, "purpose"),
        starts: text(row, "work_start_date"),
        ends: text(row, "work_end_date"),
        lines,
      }];
    });
    // The window widened with the cache cell, so the fetch is wider
    // than the answer: the 140 permits nearest the cell centre stand,
    // not whichever 140 the database returned first.
    const nearest = (permit: (typeof permits)[number]) => permit.lines
      .flatMap((line) => line.map(([px, pz]) => Math.hypot(px - cell600.x, pz - cell600.z)))
      .reduce((best, d) => Math.min(best, d), Infinity);
    return permits
      .map((permit) => ({ permit, dist: nearest(permit) }))
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 140)
      .map(({ permit }) => permit);
  });

  const eventsPromise = cached(`events:${today}`, 60 * 60_000, async () => {
    const params = new URLSearchParams({
      "$limit": "600",
      "$order": "start_date_time ASC",
      "$where": `end_date_time >= '${today}T00:00:00' AND start_date_time <= '${nyDate(3)}T00:00:00' AND start_date_time >= '${nyDate(-21)}T00:00:00'`,
    });
    const rows = await fetchJson<SocrataRow[]>(`https://data.cityofnewyork.us/resource/tvpp-9vvx.json?${params}`);
    const mapped = rows
      .filter((row) => text(row, "event_name") && text(row, "start_date_time") && text(row, "end_date_time"))
      .map((row) => ({
        name: text(row, "event_name") ?? "Permitted event",
        type: text(row, "event_type") ?? "Event",
        // The first street segments are what the game can stand
        // barricades on; a parade permit can list a hundred.
        location: (text(row, "event_location") ?? text(row, "event_borough") ?? "New York City").slice(0, 1800),
        starts: text(row, "start_date_time") ?? today,
        ends: text(row, "end_date_time") ?? today,
        closure: text(row, "street_closure_type"),
      }));
    // Today first, street closures before sidewalk permits: the parade
    // actually blocking Fifth Avenue must never be crowded out of the
    // list by next week's load-ins.
    const weight = (e: (typeof mapped)[number]) => {
      const active = e.starts.slice(0, 10) <= today && e.ends.slice(0, 10) >= today;
      const closes = /full|street closure/i.test(e.closure ?? "") || /parade|march|marathon|street fair|festival/i.test(`${e.type} ${e.name}`);
      return (active ? 0 : 4) + (closes ? 0 : e.closure && e.closure !== "N/A" ? 1 : 2);
    };
    return mapped.sort((a, b) => weight(a) - weight(b) || a.starts.localeCompare(b.starts)).slice(0, 40);
  });

  // The MTA's own GTFS-Realtime service alerts, keyless JSON: what is
  // actually delayed, rerouted or skipped right now, per route. Arrival
  // countdowns in game stay simulated headways; the alerts on the board
  // beside them are the real ones.
  const alertsPromise = cached("mta-alerts", 3 * 60_000, async () => {
    interface AlertFeed {
      header?: { timestamp?: number };
      entity?: { alert?: {
        active_period?: { start?: number; end?: number }[];
        informed_entity?: { route_id?: string }[];
        header_text?: { translation?: { text?: string; language?: string }[] };
      } }[];
    }
    const read = async (url: string, mode: "subway" | "bus") => {
      const feed = await fetchJson<AlertFeed>(url);
      const now = feed.header?.timestamp ?? Math.floor(Date.now() / 1000);
      return (feed.entity ?? []).flatMap((entity) => {
        const alert = entity.alert;
        if (!alert) return [];
        const periods = alert.active_period ?? [];
        if (periods.length && !periods.some((p) => (p.start ?? 0) <= now && (p.end == null || p.end >= now))) return [];
        const routes = [...new Set((alert.informed_entity ?? []).map((i) => i.route_id).filter((v): v is string => !!v))];
        const headline = (alert.header_text?.translation ?? [])
          .find((t) => t.language === "en" && t.text && !t.text.includes("<"))?.text
          ?? alert.header_text?.translation?.[0]?.text?.replace(/<[^>]+>/g, "");
        if (!routes.length || !headline) return [];
        return [{ mode, routes, headline: headline.replace(/\s+/g, " ").trim().slice(0, 280) }];
      });
    };
    const [subway, bus] = await Promise.all([
      read("https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/camsys%2Fsubway-alerts.json", "subway").catch(() => []),
      read("https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/camsys%2Fbus-alerts.json", "bus").catch(() => []),
    ]);
    if (!subway.length && !bus.length) throw new Error("MTA alerts returned nothing active");
    return [...subway.slice(0, 30), ...bus.slice(0, 30)];
  });

  const filmPromise = cached(`film:${today}`, 60 * 60_000, async () => {
    const params = new URLSearchParams({
      "$limit": "80",
      "$order": "startdatetime ASC",
      "$where": `enddatetime >= '${today}T00:00:00' AND startdatetime <= '${nyDate(3)}T00:00:00' AND startdatetime >= '${nyDate(-7)}T00:00:00'`,
    });
    const rows = await fetchJson<SocrataRow[]>(`https://data.cityofnewyork.us/resource/tg4x-b46p.json?${params}`);
    return rows.slice(0, 12).map((row) => ({
      category: text(row, "category") ?? text(row, "subcategoryname") ?? "Film permit",
      location: text(row, "parkingheld") ?? text(row, "borough") ?? "New York City",
      starts: text(row, "startdatetime") ?? today,
      ends: text(row, "enddatetime") ?? today,
    }));
  });

  const sportsPromise = cached(`sports:${today}`, 30 * 60_000, async () => {
    // ESPN's public scoreboard, filtered to the New York teams. Unofficial
    // and key-free: if it ever goes away, this section simply comes back
    // empty like every other feed here. The window keeps next February's
    // spring training out of "the city right now".
    const leagues = [
      "baseball/mlb", "basketball/nba", "hockey/nhl",
      "football/nfl", "basketball/wnba",
    ];
    const boards = await Promise.all(
      leagues.map((league) =>
        fetchJson<{ events?: EspnEvent[] }>(
          `https://site.api.espn.com/apis/site/v2/sports/${league}/scoreboard`,
        ).catch(() => null),
      ),
    );
    const now = Date.now();
    return boards
      .flatMap((board) => board?.events ?? [])
      .flatMap((event) => {
        const sides = event.competitions?.[0]?.competitors ?? [];
        const names = sides.map((c) => c.team?.displayName ?? "");
        const starts = event.date ? Date.parse(event.date) : NaN;
        if (!names.some((name) => NEW_YORK_TEAMS.has(name))) return [];
        if (!Number.isFinite(starts) || starts < now - 36 * 3_600_000 || starts > now + 14 * 86_400_000) return [];
        const played = event.status?.type?.state !== "pre";
        const score = played
          ? sides.map((c) => `${c.team?.displayName ?? ""} ${c.score ?? ""}`.trim()).join(", ")
          : "";
        return [{
          title: event.name ?? names.filter(Boolean).join(" at "),
          summary: score,
          status: event.status?.type?.shortDetail ?? event.status?.type?.detail ?? null,
          startsAt: event.date ?? null,
          starts,
        }];
      })
      .sort((a, b) => a.starts - b.starts)
      .slice(0, 10)
      .map(({ starts: _starts, ...item }) => item);
  });

  const nearbyPromise = cached(`nearby:${areaKey}:${today}`, 20 * 60_000,
    () => getNearbyFeeds(cell600.x, cell600.z, today, (n) => nyDate(-n)));
  // The one feed that may not share the neighbourhood cell: the DSNY
  // polygon under the player's own feet. It answers for the current
  // position (sx, sz) at 25 m precision, not the cell anchor (x, z),
  // which only moves after ~700 m of travel. Callers that give no
  // current position get the anchor's own cell, as before.
  const sanitationPromise = getSanitationAt(sx ?? x, sz ?? z);
  const [weather, tide, citi, construction, events, filmShoots, sports, transitAlerts, nearby, sanitation] = await Promise.all([
    weatherPromise, tidePromise, citiPromise, constructionPromise,
    eventsPromise, filmPromise, sportsPromise, alertsPromise, nearbyPromise, sanitationPromise,
  ]);
  // Never mutate the cached bundle: it is shared by every player
  // in the cell, and the sanitation slot belongs to this caller's
  // own 25 m cell. A shallow copy carries the slot instead.

  return {
    fetchedAt: new Date().toISOString(),
    weather,
    tide,
    citibike: citi?.docks ?? [],
    citibikeAsOf: citi?.asOf ?? null,
    construction: construction ?? [],
    events: events ?? [],
    filmShoots: filmShoots ?? [],
    sports: sports ?? [],
    transitAlerts: transitAlerts ?? [],
    nearby: nearby ? { ...nearby, sanitation: sanitation ?? null } : { rats: null, calls311: null, foodGrades: [], trees: null,
      trafficSpeeds: null, collisions: null, counter: null, harbor: null,
      ferryRidership: null, meters: null, cityAtWork: null, floodNet: [], pavement: null,
      resurfacing: [], linkNyc: null, markets: [], gardens: null, diningOut: null,
      storefronts: null, restrooms: [], pops: null, litterBaskets: null, beach: [],
      facilities: null, openStreets: null, publicArt: null, monuments: null,
      drinkingFountains: null, busShelters: null, hydrants: null,
      bikeRoutes: null, coolingTowers: null,
      dogRuns: null, skateparks: null, pools: null, playgrounds: null,
      schools: [], sanitation: null },
    holiday: computedHoliday(today),
    season: computedSeason(today),
  };
}
