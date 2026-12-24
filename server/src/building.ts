// The public record of one real residential building, from NYC open data
// only — never MLS, never a broker feed, never scraped listing photos.
//
// PLUTO (Dept. of City Planning, 64uk-42ks) is the spine: the tax lot
// nearest the mapped footprint, with its real address, building class,
// floors, residential units, year built and altered, floor areas, the
// retail and garage area on the lot, its frontage and depth, basement
// and how many buildings share the lot. HPD Multiple Dwelling
// Registrations (tesw-yqqr) say whether the city registers it as a
// multiple dwelling, and Buildings Subject to HPD Jurisdiction
// (kj4p-ruqc) carries the DOB building class itself — old law tenement,
// new law tenement, garden apartments, artists' joint living-work,
// one- and two-family house — with legal stories and legal class A/B
// homes, which is the single best open signal for what kind of home is
// behind the door. DOB NOW: Build job filings (w9ak-ipjd) carry the
// recent work filed on the lot — the legacy Permit Issuance dataset
// stopped issuing in June 2020 (found in the 2026-12-23 audit, when
// its rows were still being shown as recent). LL84 benchmarking
// (5zyy-y8am) carries the posted energy grade, LPC Individual
// Landmark Sites (buis-pvji) the designation, and the same DOB NOW
// filings flag a standing sidewalk shed or scaffold. ACRIS Real
// Property Legals (8h5j-fqxa)
// Segment 3 adds the building datasets from the catalog sweep:
// BUILDING footprints (5zhs-2jue, BIN + roof height + construction
// year), DOB NOW elevator safety compliance (e5aq-a4j2, active
// devices by BIN), DOB NOW safety boilers (52dp-yji6, filed boilers
// by BIN — applicant/owner names and license numbers are never
// selected), and cooling towers (y4fw-iqfr registrations +
// x748-37q7 planimetric polygons, by BIN/BBL). ACRIS Real
// Property Legals (8h5j-fqxa)
// joined to Master (bnx9-e6tj) carries the recorded documents — deeds,
// mortgages — with dates and amounts, and no party names are ever
// queried (PLUTO's owner name is not selected either). Where Wikimedia
// Commons holds a freely licensed exterior photograph whose own title
// strictly matches the mapped building name or address, the lobby hangs
// that photograph with its artist and licence; a merely nearby picture
// is never used, because the nearest Commons file to a real building is
// usually a bus. Mapillary was probed and needs an account token, so it
// is not used. Every section is isolated: a feed that does not answer
// returns null and the interior is built from what did.

import { createSingleFlight, USER_AGENT } from "./guards";
import { boroughName, fetchFispFilings, fispLotKey, fispSummary } from "./fisp";
import {
  fetchEnergyGrades, fetchLandmarkSites, fetchLotWorks, normalizeBbl,
  type EnergyGrade, type LandmarkSite,
} from "./lotData";

const ORIGIN = { lat: 40.758, lon: -73.9855 };
const METERS_PER_LAT = 111_320;
const METERS_PER_LON = 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180);

type Row = Record<string, unknown>;
const str = (row: Row, key: string): string | null =>
  typeof row[key] === "string" && (row[key] as string).trim() ? (row[key] as string).trim() : null;
const num = (row: Row, key: string): number | null => {
  const v = Number(row[key]);
  return Number.isFinite(v) && row[key] != null && row[key] !== "" ? v : null;
};

async function socrata(dataset: string, params: Record<string, string>): Promise<Row[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 11000);
  try {
    const response = await fetch(
      `https://data.cityofnewyork.us/resource/${dataset}.json?${new URLSearchParams(params)}`,
      { signal: controller.signal, headers: { accept: "application/json", "user-agent": USER_AGENT } },
    );
    if (!response.ok) throw new Error(`${response.status} ${dataset}`);
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error(`${dataset} answered without rows`);
    return rows.filter((r) => !!r && typeof r === "object") as Row[];
  } finally {
    clearTimeout(timer);
  }
}
const soft = async <T,>(load: () => Promise<T>): Promise<T | null> => {
  try { return await load(); } catch { return null; }
};

/** One bounded fetch: a slow open-data feed must never hold a front
 * door closed, so every section past PLUTO gets seconds, not minutes. */
async function fetchBoundedJson<T>(url: string, ms: number): Promise<T> {
  // The timer covers the BODY, not just headers: a stalled .json() used
  // to hold a building lookup far past its deadline.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { accept: "application/json", "user-agent": USER_AGENT },
    });
    if (!response.ok) { await response.body?.cancel().catch(() => undefined); throw new Error(`${response.status} ${url.slice(0, 60)}`); }
    return await response.json() as T;
  } finally { clearTimeout(timer); }
}
/** Streamed bytes with the limit enforced as they arrive: an oversized
 * thumbnail is cancelled at the cap, never fully buffered first. */
async function fetchBoundedBytes(url: string, ms: number, cap: number): Promise<Uint8Array | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const response = await fetch(url, { signal: controller.signal,
      headers: { "user-agent": USER_AGENT } });
    if (!response.ok || !response.body) { await response.body?.cancel().catch(() => undefined); return null; }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = []; let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > cap) { await reader.cancel().catch(() => undefined); return null; }
      chunks.push(value);
    }
    const out = new Uint8Array(total); let at = 0;
    for (const c of chunks) { out.set(c, at); at += c.length; }
    return out;
  } finally { clearTimeout(timer); }
}

export interface BuildingPhoto {
  /** The thumbnail's own bytes, fetched here — the client never renders
   * a remote CDN address that could expire or refuse its origin. */
  dataUri: string;
  title: string;
  artist: string | null;
  license: string | null;
  pageUrl: string;
}

const PHOTO_STOPWORDS = new Set(["the", "apartments", "apartment", "building", "buildings",
  "residences", "residence", "condominium", "condominiums", "cooperative", "housing",
  "homes", "home", "place", "house", "tower", "towers", "lofts", "loft", "new", "york",
  "city", "street", "avenue", "road", "drive", "west", "east", "north", "south",
  "boulevard", "plaza", "square", "park", "view", "heights", "terrace", "gardens"]);
const photoTokens = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter(Boolean);

/** A freely licensed Commons exterior photograph of this building, or
 * null. Strict on purpose, measured live: the nearest Commons files to
 * Astor Court are two MTA buses, a snowy promenade and an egg salad,
 * with "Astor Court Building 2021" fourth. Proximity alone would hang a
 * bus in the lobby, so the file's own title must carry the mapped
 * building's distinctive name tokens, or its house number plus its
 * street's distinctive token. No match is the ordinary answer and the
 * lobby simply has no photograph. */
async function commonsPhoto(lat: number, lon: number,
  hint?: { name?: string | null; address?: string | null }): Promise<BuildingPhoto | null> {
  const nameTokens = hint?.name
    ? photoTokens(hint.name).filter((t) => !PHOTO_STOPWORDS.has(t) && t.length >= 3)
    : [];
  const addressTokens = hint?.address ? photoTokens(hint.address) : [];
  const houseNumber = addressTokens.find((t) => /^\d+$/.test(t)) ?? null;
  const streetRaw = addressTokens.find((t) => t !== houseNumber && !PHOTO_STOPWORDS.has(t) &&
    !["st", "ave", "blvd", "pl", "dr", "rd", "ln", "ct", "w", "e", "n", "s"].includes(t)) ?? null;
  const streetToken = streetRaw?.replace(/^(\d+)(st|nd|rd|th)$/, "$1") ?? null;
  if (!nameTokens.length && !(houseNumber && streetToken)) return null;
  const search = new URLSearchParams({
    action: "query", list: "geosearch", gscoord: `${lat}|${lon}`, gsradius: "300",
    gslimit: "40", gsnamespace: "6", format: "json",
  });
  const found = await fetchBoundedJson<{
    query?: { geosearch?: { title: string; dist: number }[] };
  }>(`https://commons.wikimedia.org/w/api.php?${search}`, 6500);
  const scored = (found.query?.geosearch ?? [])
    .filter((f) => /\.(jpe?g|png)$/i.test(f.title))
    .map((f) => {
      const tokens = new Set(photoTokens(f.title.replace(/^File:/, "").replace(/\.[a-z]+$/i, "")));
      const nameHits = nameTokens.filter((t) => tokens.has(t)).length;
      const byName = nameTokens.length >= 2
        ? nameHits >= 2 && nameHits >= nameTokens.length - 1
        : nameTokens.length === 1 && nameHits === 1 && (nameTokens[0]?.length ?? 0) >= 6;
      const byAddress = !!houseNumber && !!streetToken && tokens.has(houseNumber) &&
        (tokens.has(streetToken) || tokens.has(`${streetToken}th`) || tokens.has(`${streetToken}st`) ||
         tokens.has(`${streetToken}nd`) || tokens.has(`${streetToken}rd`));
      return { ...f, ok: byName || byAddress, hits: nameHits + (byAddress ? 2 : 0) };
    })
    .filter((f) => f.ok)
    .sort((a, b) => b.hits - a.hits || a.dist - b.dist);
  const best = scored[0];
  if (!best) return null;
  const info = new URLSearchParams({
    action: "query", titles: best.title, prop: "imageinfo",
    iiprop: "url|extmetadata", iiurlwidth: "512", format: "json",
  });
  const detail = await fetchBoundedJson<{
    query?: { pages?: Record<string, { imageinfo?: {
      thumburl?: string; descriptionurl?: string;
      extmetadata?: Record<string, { value?: string }>;
    }[] }> };
  }>(`https://commons.wikimedia.org/w/api.php?${info}`, 6500);
  const image = Object.values(detail.query?.pages ?? {})[0]?.imageinfo?.[0];
  if (!image?.thumburl || !image.descriptionurl) return null;
  const bytes = await fetchBoundedBytes(image.thumburl, 8000, 450_000);
  if (!bytes?.length) return null;
  const clean = (value?: string) => value
    ? value.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 90) || null
    : null;
  const mime = bytes[0] === 0x89 && bytes[1] === 0x50 ? "image/png" : "image/jpeg";
  return {
    dataUri: `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`,
    title: best.title.replace(/^File:/, "").replace(/\.[a-z]+$/i, "").slice(0, 120),
    artist: clean(image.extmetadata?.Artist?.value),
    license: clean(image.extmetadata?.LicenseShortName?.value),
    pageUrl: image.descriptionurl,
  };
}

/** PLUTO building-class letters, in plain words. The class is the city's
 * own; the words only translate it. */
function classLabel(cls: string): string {
  const head = cls[0] ?? "";
  if (head === "A") return "one-family house";
  if (head === "B") return "two-family house";
  if (head === "C") return "walkup apartment building";
  if (head === "D") return "elevator apartment building";
  if (head === "R") return "condominium";
  if (head === "S") return "mixed residential and commercial";
  if (head === "M") return "religious facility";
  if (head === "H") return "hotel";
  if (head === "O") return "office building";
  if (head === "K") return "store building";
  if (head === "F") return "factory or industrial";
  if (head === "G") return "garage";
  if (head === "W") return "educational facility";
  if (head === "I") return "hospital or health facility";
  if (head === "P") return "indoor public assembly";
  if (head === "Q") return "outdoor public facility";
  if (head === "T") return "transportation facility";
  if (head === "U") return "utility";
  if (head === "V") return "vacant land";
  if (head === "Y") return "government or city facility";
  if (head === "Z") return "miscellaneous";
  if (head === "E") return "warehouse";
  if (head === "L") return "loft building";
  if (head === "N") return "asylum or home";
  if (head === "J") return "theatre";
  return "building";
}

/** DOB NOW work-type flag columns, in plain words, most visible
 * first: a shed on the sidewalk outranks plumbing in the walls. */
const DOB_NOW_WORK: [string, string][] = [
  ["shed", "sidewalk shed"], ["scaffold", "scaffold"],
  ["sidewalk_shed_work_type_", "sidewalk shed"],
  ["suspended_scaffold_work_type_", "suspended scaffold"],
  ["general_construction_work_type_", "general construction"],
  ["structural_work_type_", "structural work"],
  ["full_demolition_work_type_", "demolition"],
  ["foundation_work_type_", "foundation"],
  ["earth_work_work_type_", "excavation"],
  ["mechanical_systems_work_type_", "mechanical work"],
  ["plumbing_work_type_", "plumbing"],
  ["sprinkler_work_type", "sprinkler"],
  ["boiler_equipment_work_type_", "boiler"],
  ["solar_work_type_", "solar"],
  ["green_roof_work_type_", "green roof"],
  ["sign", "sign"], ["fence", "fence"], ["antenna", "antenna"],
];
const DOB_NOW_SELECT = "job_type,filing_status,filing_date,first_permit_date," +
  DOB_NOW_WORK.map(([col]) => col).join(",");
const ACRIS_DOC: Record<string, string> = {
  DEED: "deed", MTGE: "mortgage", AGMT: "agreement", ASST: "assignment",
  "TL&R": "tax lien", RPTT: "transfer tax return", SAT: "satisfaction of mortgage",
  CEMA: "consolidated mortgage", LEAS: "lease", UCC1: "UCC filing", UCC3: "UCC amendment",
  DEC: "declaration", EASE: "easement", "DEEDO": "deed", CORRD: "correction deed",
};

export interface BuildingRecord {
  found: boolean;
  address: string | null;
  bbl: string | null;
  borough: string | null;
  zip: string | null;
  buildingClass: string | null;
  classLabel: string | null;
  /** PLUTO land-use code as recorded (01-04 residential/mixed, 05 office...). */
  landUse: string | null;
  floors: number | null;
  unitsResidential: number | null;
  unitsTotal: number | null;
  yearBuilt: number | null;
  yearAltered: number | null;
  buildingAreaSqFt: number | null;
  residentialAreaSqFt: number | null;
  lotAreaSqFt: number | null;
  condoNumber: number | null;
  historicDistrict: string | null;
  landmark: string | null;
  /** How many buildings share the tax lot: 1 for a rowhouse, hundreds
   * for Co-op City, whose one lot point can sit hundreds of metres from
   * a tower that is unmistakably on it. */
  buildingsOnLot: number | null;
  retailAreaSqFt: number | null;
  garageAreaSqFt: number | null;
  buildingFrontFt: number | null;
  buildingDepthFt: number | null;
  /** PLUTO basement code as recorded (0 none, 1 part, 2 full, 3 pier). */
  basementCode: string | null;
  /** True when the lot was found by the mega-lot rescue, not proximity:
   * its totals describe a whole complex, never this one building. */
  complexLot: boolean;
  /** Metres from the mapped footprint's centre to the PLUTO lot point. */
  lotDistanceM: number | null;
  hpd: { registered: boolean; lastRegistration: string | null; registrationEnds: string | null } | null;
  /** Buildings Subject to HPD Jurisdiction: the DOB class and legal
   * stories/homes. On a multi-building lot this is the mapped address's
   * own building when it can be told apart, else the lot's typical one. */
  hpdBuilding: {
    dobClass: string | null; legalStories: number | null;
    legalClassA: number | null; legalClassB: number | null; buildings: number;
  } | null;
  /** Latest FISP (Local Law 11) facade filing on the lot, when the
   * building is over six stories and a filing records materials:
   * what the exterior wall is made of, as the inspector filed it. */
  facade: {
    materials: string; wall: string | null; summary: string;
    cycle: number | null; bin: string | null;
  } | null;
  /** Posted energy grade from the lot's LL84 benchmarking score. */
  energy: EnergyGrade | null;
  /** A permitted sidewalk shed / scaffold stands on the lot today. */
  shed: boolean;
  scaffold: boolean;
  /** LPC individual landmark designation on the lot. */
  landmarkSite: LandmarkSite | null;
  photo: BuildingPhoto | null;
  /** BUILDING footprint (DoITT) at this point: BIN, roof height in
   * feet as recorded, construction year. The BIN joins elevators,
   * boilers and cooling towers below. */
  footprint: {
    bin: string | null; name: string | null; roofHeightFt: number | null;
    constructionYear: number | null; baseBbl: string | null; mapplutoBbl: string | null;
  } | null;
  /** Active elevator/escalator/lift devices on the BIN (DOB NOW
   * safety compliance), latest periodic inspection among them. */
  elevators: {
    active: number; escalators: number; lifts: number; latestInspection: string | null;
  } | null;
  /** Filed boilers on the BIN (distinct boiler ids), pressure type
   * and latest inspection on file. Names/licenses never selected. */
  boilers: {
    filed: number; pressureType: string | null; latestInspection: string | null;
  } | null;
  /** Cooling towers: registered systems/active equipment plus
   * planimetric roof polygons on the BIN. */
  coolingTowers: {
    registeredSystems: number; activeEquipment: number; planimetric: number;
  } | null;
  dob: { work: string; jobType: string | null; issued: string | null }[];
  acris: { document: string; recorded: string | null; amount: number | null }[];
  sources: string[];
}

const cache = new Map<string, { at: number; value: BuildingRecord }>();
const buildingFlight = createSingleFlight<BuildingRecord>();

/** A building lookup's identity, structured: the old
 * colon-joined key let distinct hint tuples read the same ("1:2" in
 * an address against a boundary), and it rounded height to whole
 * metres while HPD selection spends the derived floor count, so two
 * heights that pick different buildings could share a record. */
export function buildingCacheKey(x: number, z: number,
  hint?: { name?: string | null; address?: string | null; height?: number | null }): string {
  return JSON.stringify([
    Math.round(x / 10), Math.round(z / 10),
    (hint?.address ?? "").toLowerCase().trim(),
    (hint?.name ?? "").toLowerCase().trim(),
    hint?.height ? Math.max(1, Math.round(hint.height / 3.1)) : null,
  ]);
}

/** x/z are game metres at the building's centre. PLUTO lots are points,
 * so the nearest lot within 85 m wins, preferring a lot the city records
 * homes on when two are nearly as close — a residential footprint beside
 * a sliver lot should read as the homes, not the sliver. When no lot
 * point is anywhere near, one rescue query looks for the mega-lots a
 * point cannot represent: measured live, a Co-op City tower sits 387 m
 * from its one lot point (5.0M sq ft, 250 buildings, 10,914 homes) and
 * a Stuyvesant Town building 203 m from its (2.7M sq ft, 39 buildings),
 * so both used to come back as no record at all. A rescue lot must be
 * huge and the building must sit well inside the span its own area
 * implies; its totals are flagged as a whole complex, never this tower. */
export async function getBuildingRecord(x: number, z: number,
  hint?: { name?: string | null; address?: string | null; height?: number | null }): Promise<BuildingRecord> {
  // Hints change the answer (which HPD building, which photograph), so
  // they are part of the identity — two buildings at one rounded point
  // no longer share a record for six hours. Identical concurrent
  // misses share one PLUTO/HPD/DOB/ACRIS/Commons walk instead of
  // each starting their own.
  const key = buildingCacheKey(x, z, hint);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 6 * 60 * 60_000) {
    // Recency: the buildings being read stay resident; eviction
    // below takes the ones nobody has asked about lately.
    cache.delete(key);
    cache.set(key, hit);
    return hit.value;
  }
  return buildingFlight(key, () => loadBuildingRecord(x, z, hint, key));
}

async function loadBuildingRecord(x: number, z: number,
  hint: { name?: string | null; address?: string | null; height?: number | null } | undefined,
  key: string): Promise<BuildingRecord> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 6 * 60 * 60_000) return hit.value;

  const empty: BuildingRecord = {
    found: false, address: null, bbl: null, borough: null, zip: null,
    buildingClass: null, classLabel: null, landUse: null, floors: null, unitsResidential: null,
    unitsTotal: null, yearBuilt: null, yearAltered: null, buildingAreaSqFt: null,
    residentialAreaSqFt: null, lotAreaSqFt: null, condoNumber: null,
    historicDistrict: null, landmark: null, buildingsOnLot: null,
    retailAreaSqFt: null, garageAreaSqFt: null, buildingFrontFt: null,
    buildingDepthFt: null, basementCode: null, complexLot: false,
    lotDistanceM: null, hpd: null, hpdBuilding: null, facade: null,
    energy: null, shed: false, scaffold: false, landmarkSite: null, photo: null,
    footprint: null, elevators: null, boilers: null, coolingTowers: null,
    dob: [], acris: [], sources: [],
  };
  const lat = ORIGIN.lat - z / METERS_PER_LAT;
  const lon = ORIGIN.lon + x / METERS_PER_LON;
  const PLUTO_FIELDS = "address,bbl,borough,borocode,block,lot,bldgclass,landuse,numfloors,unitsres,unitstotal,yearbuilt,yearalter1,bldgarea,resarea,lotarea,latitude,longitude,condono,zipcode,histdist,landmark,numbldgs,retailarea,garagearea,bldgfront,bldgdepth,bsmtcode";
  const box = (metres: number) => {
    const dLat = metres / METERS_PER_LAT, dLon = metres / METERS_PER_LON;
    return `latitude between ${lat - dLat} and ${lat + dLat} AND longitude between ${lon - dLon} and ${lon + dLon}`;
  };
  const scoreLots = (lots: Row[]) => lots.map((row) => {
    const lx = ((num(row, "longitude") ?? lon) - ORIGIN.lon) * METERS_PER_LON;
    const lz = -((num(row, "latitude") ?? lat) - ORIGIN.lat) * METERS_PER_LAT;
    const dist = Math.hypot(lx - x, lz - z);
    const homes = (num(row, "unitsres") ?? 0) > 0;
    return { row, dist, score: dist - (homes ? 14 : 0) };
  });
  // BUILDING footprint at the mapped centre, in parallel with
  // PLUTO: intersects() is exact where the centre stands inside
  // the footprint (verified live: Marriott Marquis, Grand Central,
  // Empire State). A courtyard centre answers nothing here and the
  // BIN sections below simply stay absent — never a neighbour's.
  const footprintPromise = soft(async () => {
    const rows = await socrata("5zhs-2jue", {
      "$limit": "3",
      "$where": `intersects(the_geom,'POINT (${lon} ${lat})')`,
      "$select": "name,bin,base_bbl,mappluto_bbl,height_roof,construction_year",
    });
    const r = rows[0];
    if (!r) return null;
    const cleanBin = (v: string | null) => v && v !== "0" ? v.replace(/\.0$/, "") : null;
    const year = num(r, "construction_year");
    return {
      bin: cleanBin(str(r, "bin")), name: str(r, "name"),
      roofHeightFt: (num(r, "height_roof") ?? 0) > 0 ? num(r, "height_roof") : null,
      constructionYear: year && year > 1600 ? Math.round(year) : null,
      baseBbl: str(r, "base_bbl"), mapplutoBbl: str(r, "mappluto_bbl"),
    };
  });
  const lots = await soft(() => socrata("64uk-42ks", {
    "$limit": "200", "$where": box(95), "$select": PLUTO_FIELDS,
  }));
  if (!lots) return empty; // a failed feed is not a six-hour fact
  let complexLot = false;
  let best = scoreLots(lots).filter((q) => q.dist < 85).sort((a, b) => a.score - b.score)[0];
  if (!best) {
    const mega = await soft(() => socrata("64uk-42ks", {
      "$limit": "60",
      "$where": `${box(850)} AND lotarea > 140000`,
      "$select": PLUTO_FIELDS,
    }));
    const candidates = scoreLots(mega ?? [])
      .map((q) => ({ ...q, span: Math.sqrt((num(q.row, "lotarea") ?? 0) * 0.092903) }))
      .filter((q) => q.span > 110 && q.dist < q.span * 0.82)
      .sort((a, b) => a.dist / a.span - b.dist / b.span);
    // A tower inside Co-op City also sits inside the span of the school
    // campus beside it (verified: 750 Baychester won on ratio alone).
    // This rescue exists for homes, so a residential complex speaks
    // first; a non-residential mega-lot only answers when no homes do.
    const chosen = candidates.find((q) => (num(q.row, "unitsres") ?? 0) > 0) ?? candidates[0];
    if (chosen) { best = chosen; complexLot = true; }
  }
  if (!best) {
    // Thin data still gets its door in the client; a strict-match
    // photograph is the one section that does not need a tax lot.
    const [photo, footprint] = await Promise.all([
      soft(() => commonsPhoto(lat, lon, hint)), footprintPromise,
    ]);
    return { ...empty, photo: photo ?? null, footprint: footprint ?? null,
      sources: [...(footprint ? ["BUILDING footprints (DoITT)"] : []),
        ...(photo ? ["Wikimedia Commons photograph"] : [])] };
  }
  const row = best.row;
  const boro = num(row, "borocode");
  const block = num(row, "block");
  const lot = num(row, "lot");
  const bblNum = num(row, "bbl");
  const cls = str(row, "bldgclass");
  const yearBuilt = num(row, "yearbuilt");
  const yearAltered = num(row, "yearalter1");

  const bbl = normalizeBbl(bblNum);
  const lotOpts = () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 11000);
    return { controller, timer, opts: { signal: controller.signal, userAgent: USER_AGENT } };
  };
  const [hpdRows, hpdBuildingRows, dobRows, acrisDocs, photo, facade,
    energy, works, landmarkSite, footprint] = await Promise.all([
    boro != null && block != null && lot != null
      ? soft(() => socrata("tesw-yqqr", {
          "$limit": "2",
          "$order": "lastregistrationdate DESC",
          "$where": `boroid=${boro} AND block=${block} AND lot=${lot}`,
          "$select": "lastregistrationdate,registrationenddate,boro",
        }))
      : Promise.resolve(null),
    boro != null && block != null && lot != null
      ? soft(() => socrata("kj4p-ruqc", {
          "$limit": "300",
          "$where": `boroid=${boro} AND block=${block} AND lot=${lot}`,
          "$select": "housenumber,streetname,dobbuildingclass,legalstories,legalclassa,legalclassb,lifecycle",
        }))
      : Promise.resolve(null),
    bbl
      ? soft(() => socrata("w9ak-ipjd", {
          "$limit": "60",
          "$order": "filing_date DESC",
          "$where": `bbl='${bbl}'`,
          "$select": DOB_NOW_SELECT,
        }))
      : Promise.resolve(null),
    boro != null && block != null && lot != null && boro !== 5
      ? soft(async () => {
          // ACRIS covers four boroughs; Staten Island records with its
          // county clerk, so no ACRIS section there rather than a guess.
          const legals = await socrata("8h5j-fqxa", {
            "$limit": "160",
            "$where": `borough=${boro} AND block=${block} AND lot=${lot}`,
            "$select": "document_id",
          });
          const ids = [...new Set(legals.map((r) => str(r, "document_id")).filter((v): v is string => !!v))].slice(0, 120);
          if (!ids.length) return [];
          return socrata("bnx9-e6tj", {
            "$limit": "40",
            "$order": "recorded_datetime DESC",
            "$where": `document_id IN (${ids.map((id) => `'${id.replace(/'/g, "")}'`).join(",")})`,
            "$select": "doc_type,document_amt,recorded_datetime",
          });
        })
      : Promise.resolve(null),
    soft(() => commonsPhoto(lat, lon, hint)),
    // The facade filing on this lot: FISP covers buildings over six
    // stories, so a low building simply has no section here.
    boro != null && block != null && lot != null && boroughName(boro)
      ? soft(async () => {
          const ref = { borough: boroughName(boro) as string, block, lot };
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 11000);
          try {
            const filings = await fetchFispFilings([ref], {
              signal: controller.signal, userAgent: USER_AGENT,
            });
            const record = filings.get(fispLotKey(ref));
            return record ? {
              materials: record.m,
              wall: record.w ?? null,
              summary: fispSummary(record),
              cycle: record.c ?? null,
              bin: record.bin ?? null,
            } : null;
          } finally {
            clearTimeout(timer);
          }
        })
      : Promise.resolve(null),
    // The posted energy grade, the standing shed/scaffold and the
    // landmark designation on this lot — the same BBL joins the tile
    // pull makes, asked once for the door being opened.
    bbl
      ? soft(async () => {
          const { timer, opts } = lotOpts();
          try { return (await fetchEnergyGrades([bbl], opts)).get(bbl) ?? null; }
          finally { clearTimeout(timer); }
        })
      : Promise.resolve(null),
    bbl
      ? soft(async () => {
          const { timer, opts } = lotOpts();
          try { return (await fetchLotWorks([bbl], opts)).get(bbl) ?? null; }
          finally { clearTimeout(timer); }
        })
      : Promise.resolve(null),
    bbl
      ? soft(async () => {
          const { timer, opts } = lotOpts();
          try { return (await fetchLandmarkSites([bbl], opts)).get(bbl) ?? null; }
          finally { clearTimeout(timer); }
        })
      : Promise.resolve(null),
    footprintPromise,
  ]);

  // BIN-joined building systems (Segment 3): elevators, boilers
  // and cooling towers for the footprint's own BIN. Cooling
  // registrations sometimes record the BIN with a trailing ".0"
  // (measured live at Grand Central), so both spellings join.
  // Applicant/owner names and license numbers are never selected.
  const bin = footprint?.bin ?? facade?.bin ?? null;
  const binList = bin ? `'${bin}','${bin}.0'` : null;
  const [elevatorRows, boilerRows, coolingRegRows, coolingPolyRows] = bin && binList
    ? await Promise.all([
        soft(() => socrata("e5aq-a4j2", {
          "$limit": "400", "$where": `bin IN (${binList})`,
          "$select": "device_number,device_type,device_status,equipment_type,periodic_latest_inspection",
        })),
        soft(() => socrata("52dp-yji6", {
          "$limit": "400", "$where": `bin_number IN (${binList})`,
          "$select": "boiler_id,pressure_type,inspection_type,inspection_date,report_status",
        })),
        soft(() => socrata("y4fw-iqfr", {
          "$limit": "100", "$where": `bin IN (${binList})`,
          "$select": "system_id,activeequipment,date_registered",
        })),
        soft(() => socrata("x748-37q7", {
          "$limit": "100", "$where": `bin IN (${binList})`,
          "$select": "bin,status",
        })),
      ])
    : [null, null, null, null];
  const elevators = elevatorRows ? (() => {
    const active = elevatorRows.filter((r) => /active/i.test(str(r, "device_status") ?? ""));
    const devices = new Map<string, Row>();
    for (const r of active) {
      const id = str(r, "device_number") ?? `${str(r, "device_type")}-${devices.size}`;
      if (!devices.has(id)) devices.set(id, r);
    }
    const rows = [...devices.values()];
    const inspections = rows.map((r) => str(r, "periodic_latest_inspection")?.slice(0, 10))
      .filter(Boolean).sort() as string[];
    return {
      active: rows.filter((r) => /elevator/i.test(str(r, "device_type") ?? "") &&
        !/lift/i.test(str(r, "device_type") ?? "")).length,
      escalators: rows.filter((r) => /escalator/i.test(str(r, "device_type") ?? "")).length,
      lifts: rows.filter((r) => /lift/i.test(str(r, "device_type") ?? "")).length,
      latestInspection: inspections[inspections.length - 1] ?? null,
    };
  })() : null;
  const boilers = boilerRows ? (() => {
    const byId = new Map<string, Row>();
    for (const r of boilerRows) {
      const id = str(r, "boiler_id");
      if (id && !byId.has(id)) byId.set(id, r);
    }
    const dates = boilerRows.map((r) => {
      const raw = str(r, "inspection_date");
      const parsed = raw ? Date.parse(raw) : NaN;
      return Number.isFinite(parsed) ? new Date(parsed).toISOString().slice(0, 10) : null;
    }).filter(Boolean).sort() as string[];
    const pressure = [...byId.values()].map((r) => str(r, "pressure_type")).find(Boolean) ?? null;
    return {
      filed: byId.size, pressureType: pressure,
      latestInspection: dates[dates.length - 1] ?? null,
    };
  })() : null;
  const coolingTowers = coolingRegRows || coolingPolyRows ? {
    registeredSystems: new Set((coolingRegRows ?? [])
      .map((r) => str(r, "system_id")).filter(Boolean)).size,
    activeEquipment: (coolingRegRows ?? [])
      .reduce((sum, r) => sum + (num(r, "activeequipment") ?? 0), 0),
    planimetric: (coolingPolyRows ?? []).length,
  } : null;

  // The HPD building itself. A rowhouse lot has one row; Co-op City's
  // has hundreds, so the mapped house number picks its own building
  // when it can, and otherwise the lot's typical residential building
  // (median legal stories among rows that record homes) speaks for the
  // type without pretending to be this tower's own line. The mapped
  // height chooses among them: Co-op City's lot also holds its
  // townhouses, and a median row called a 26-storey tower a 2-family
  // house when this was first driven live.
  const hpdBuilding = (() => {
    const rows = (hpdBuildingRows ?? []).filter((r) => (str(r, "lifecycle") ?? "Building") === "Building");
    if (!rows.length) return null;
    const wanted = hint?.address ? photoTokens(hint.address).find((t) => /^\d+$/.test(t)) : null;
    const exact = wanted ? rows.filter((r) => str(r, "housenumber") === wanted) : [];
    const homes = rows.filter((r) => (num(r, "legalclassa") ?? 0) + (num(r, "legalclassb") ?? 0) > 0);
    const pool = exact.length ? exact : homes.length ? homes : rows;
    const mappedFloors = hint?.height ? Math.max(1, Math.round(hint.height / 3.1)) : null;
    const sorted = [...pool].sort((a, b) => (num(a, "legalstories") ?? 0) - (num(b, "legalstories") ?? 0));
    const pick = mappedFloors && pool.length > 1
      ? [...pool].sort((a, b) =>
          Math.abs((num(a, "legalstories") ?? 0) - mappedFloors) -
          Math.abs((num(b, "legalstories") ?? 0) - mappedFloors))[0]
      : sorted[Math.floor(sorted.length / 2)] ?? sorted[0];
    if (!pick) return null;
    const dobClass = str(pick, "dobbuildingclass");
    return {
      dobClass: dobClass && dobClass !== "NOT AVAILABLE" ? dobClass.replace(/\s+/g, " ") : null,
      legalStories: (num(pick, "legalstories") ?? 0) > 0 ? Math.round(num(pick, "legalstories") as number) : null,
      legalClassA: num(pick, "legalclassa"),
      legalClassB: num(pick, "legalclassb"),
      buildings: rows.length,
    };
  })();
  const dob = (dobRows ?? [])
    .map((r) => {
      const issued = str(r, "first_permit_date") ?? str(r, "filing_date");
      const parsed = issued ? Date.parse(issued) : NaN;
      const flagged = DOB_NOW_WORK.find(([col]) => str(r, col) === "YES")?.[1];
      return {
        work: flagged ?? (str(r, "job_type") ?? "permitted work").toLowerCase(),
        jobType: str(r, "job_type"),
        issued: Number.isFinite(parsed) ? new Date(parsed).toISOString().slice(0, 10) : issued,
        at: Number.isFinite(parsed) ? parsed : 0,
      };
    })
    .sort((a, b) => b.at - a.at)
    .filter((r, i, all) => all.findIndex((q) => q.work === r.work && q.issued === r.issued) === i)
    .slice(0, 5)
    .map(({ work, jobType, issued }) => ({ work, jobType, issued }));
  const acris = (acrisDocs ?? []).slice(0, 5).map((r) => ({
    document: ACRIS_DOC[str(r, "doc_type") ?? ""] ?? (str(r, "doc_type") ?? "recorded document").toLowerCase(),
    recorded: str(r, "recorded_datetime")?.slice(0, 10) ?? null,
    amount: (num(r, "document_amt") ?? 0) > 0 ? num(r, "document_amt") : null,
  }));
  const hpdRow = hpdRows?.[0];
  const sources = ["PLUTO (NYC City Planning)"];
  if (hpdRows) sources.push("HPD registrations");
  if (hpdBuilding) sources.push("HPD building class");
  if (facade) sources.push("DOB facade filing (FISP)");
  if (energy) sources.push("LL84 energy benchmarking");
  if (landmarkSite) sources.push("LPC landmark designation");
  if (dobRows) sources.push("DOB NOW job filings");
  if (acrisDocs) sources.push("ACRIS recorded documents");
  if (footprint) sources.push("BUILDING footprints (DoITT)");
  if (elevators) sources.push("DOB NOW elevator compliance");
  if (boilers) sources.push("DOB NOW boiler filings");
  if (coolingTowers) sources.push("Cooling tower registrations");
  if (photo) sources.push("Wikimedia Commons photograph");

  const value: BuildingRecord = {
    found: true,
    address: str(row, "address"),
    bbl: bblNum != null ? String(Math.round(bblNum)) : null,
    borough: str(row, "borough"),
    zip: str(row, "zipcode") ?? (num(row, "zipcode") != null ? String(Math.round(num(row, "zipcode") as number)) : null),
    buildingClass: cls,
    classLabel: cls ? classLabel(cls) : null,
    landUse: str(row, "landuse") ?? (num(row, "landuse") != null ? String(Math.round(num(row, "landuse") as number)).padStart(2, "0") : null),
    floors: (num(row, "numfloors") ?? 0) > 0 ? Math.round(num(row, "numfloors") as number) : null,
    unitsResidential: num(row, "unitsres"),
    unitsTotal: num(row, "unitstotal"),
    yearBuilt: yearBuilt && yearBuilt > 1600 ? Math.round(yearBuilt) : null,
    yearAltered: yearAltered && yearAltered > 1600 ? Math.round(yearAltered) : null,
    buildingAreaSqFt: num(row, "bldgarea"),
    residentialAreaSqFt: num(row, "resarea"),
    lotAreaSqFt: num(row, "lotarea"),
    condoNumber: (num(row, "condono") ?? 0) > 0 ? num(row, "condono") : null,
    historicDistrict: str(row, "histdist"),
    landmark: str(row, "landmark"),
    buildingsOnLot: (num(row, "numbldgs") ?? 0) > 0 ? Math.round(num(row, "numbldgs") as number) : null,
    retailAreaSqFt: num(row, "retailarea"),
    garageAreaSqFt: num(row, "garagearea"),
    buildingFrontFt: (num(row, "bldgfront") ?? 0) > 0 ? num(row, "bldgfront") : null,
    buildingDepthFt: (num(row, "bldgdepth") ?? 0) > 0 ? num(row, "bldgdepth") : null,
    basementCode: str(row, "bsmtcode"),
    complexLot,
    lotDistanceM: Math.round(best.dist),
    hpd: hpdRows ? {
      registered: !!hpdRow,
      lastRegistration: hpdRow ? str(hpdRow, "lastregistrationdate")?.slice(0, 10) ?? null : null,
      registrationEnds: hpdRow ? str(hpdRow, "registrationenddate")?.slice(0, 10) ?? null : null,
    } : null,
    hpdBuilding,
    facade: facade ?? null,
    energy: energy ?? null,
    shed: !!works?.shed,
    scaffold: !!works?.scaffold,
    landmarkSite: landmarkSite ?? null,
    photo: photo ?? null,
    footprint: footprint ?? null,
    elevators, boilers, coolingTowers,
    dob,
    acris,
    sources,
  };
  // A cached record may carry a lobby photograph now (up to
  // ~600 KB of base64), so the cache is bounded by bytes as well
  // as count: a hundred buildings or 16 MiB, whichever comes
  // first, oldest out. On a 512 MiB free instance a hundred
  // photographs was a memory line item nobody had budgeted.
  cache.delete(key);
  cache.set(key, { at: Date.now(), value });
  const recordBytes = (v: BuildingRecord) => 4096 + (v.photo?.dataUri.length ?? 0);
  let heldBytes = 0;
  for (const entry of cache.values()) heldBytes += recordBytes(entry.value);
  while (cache.size > 100 || heldBytes > 16 * 1024 * 1024) {
    const oldest = cache.keys().next().value as string | undefined;
    if (oldest === undefined || oldest === key) break;
    const evicted = cache.get(oldest);
    cache.delete(oldest);
    if (evicted) heldBytes -= recordBytes(evicted.value);
  }
  return value;
}
