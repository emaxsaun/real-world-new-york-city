// The city's facade database: DOB NOW: Safety – Facades Compliance
// Filings (NYC Open Data xubg-57si), the Façade Inspection & Safety
// Program (FISP, Local Law 11) record for every building over six
// stories. Each filing records the exterior wall material(s) —
// masonry, terra cotta, natural stone, concrete, stucco/EIFS, glass,
// metal — and wall type(s) — brick masonry, load-bearing masonry,
// cavity wall, curtain wall, metal & glass — an inspector actually
// saw. That is what makes an old office read as itself instead of an
// era table's guess (2026-12-23).
//
// The dataset carries no coordinates: a filing is keyed by BIN and
// borough/block/lot, with the house number and street as filed. The
// join therefore rides the PLUTO lot already matched to each
// footprint (its BBL gives borough/block/lot), with the filed address
// as fallback for the condo-lot mismatches where PLUTO records lot
// 7502 and the filing sits on the base lot. One bounded Socrata query
// per borough per tile, over the blocks that hold eligible (>6
// storey) buildings; the latest filing with materials recorded wins
// per lot, because a newer cycle corrects the old one — Chrysler's
// cycle 7/8 filings said GLASS; OTHER, cycle 9 says masonry and
// natural stone, and masonry and stone is what stands there.
// Auto-Generated placeholder filings record no materials and never
// speak. No owner or inspector names are ever selected.

export const FISP_DATASET = "xubg-57si";

export interface FispRecord {
  /** Exterior wall material(s) as filed, e.g. "GLASS; METAL". */
  m: string;
  /** Exterior wall type(s) as filed, e.g. "CURTAIN WALL". */
  w?: string;
  /** Free-text "other" descriptions, when the filing used OTHER. */
  o?: string;
  /** FISP cycle of the filing. */
  c?: number;
  /** Building Identification Number of the filing. */
  bin?: string;
  borough: string;
  block: number;
  lot: number;
  houseNo: string | null;
  street: string | null;
  /** Filing submission date (ISO), for latest-wins ordering. */
  submitted: string | null;
}

export interface FispLotRef {
  borough: string;
  block: number;
  lot: number;
}

const BOROUGH_NAMES: Record<number, string> = {
  1: "Manhattan", 2: "Bronx", 3: "Brooklyn", 4: "Queens", 5: "Staten Island",
};

export function boroughName(code: number): string | null {
  return BOROUGH_NAMES[code] ?? null;
}

/** A PLUTO BBL (borough digit + 5-digit block + 4-digit lot, condo
 * lots in the 7500s) as the filing's own key. */
export function parseBbl(bbl: string | number | null | undefined): FispLotRef | null {
  if (bbl == null) return null;
  const digits = String(Math.round(Number(bbl))).padStart(10, "0");
  if (!/^\d{10}$/.test(digits)) return null;
  const borough = boroughName(Number(digits[0]));
  const block = Number(digits.slice(1, 6));
  const lot = Number(digits.slice(6, 10));
  if (!borough || !(block > 0) || !(lot > 0)) return null;
  return { borough, block, lot };
}

export const fispLotKey = (lot: FispLotRef): string =>
  `${lot.borough}|${lot.block}|${lot.lot}`;

type Row = Record<string, unknown>;
const str = (row: Row, key: string): string | null =>
  typeof row[key] === "string" && (row[key] as string).trim()
    ? (row[key] as string).trim() : null;
const num = (row: Row, key: string): number | null => {
  const v = Number(row[key]);
  return Number.isFinite(v) && row[key] != null && row[key] !== "" ? v : null;
};

/** One filing row as a record, or null when it records no materials
 * (the Auto-Generated placeholders) or no usable lot key. */
export function fispRecordFromRow(row: Row): FispRecord | null {
  const materials = str(row, "exterior_wall_material_s_");
  const borough = str(row, "borough");
  const block = num(row, "block");
  const lot = num(row, "lot");
  if (!materials || !borough || block == null || lot == null) return null;
  const other = [
    str(row, "exterior_wall_material_other_description"),
    str(row, "exterior_wall_type_other_description"),
  ].filter(Boolean).join("; ");
  const cycle = num(row, "cycle");
  return {
    m: materials.slice(0, 120),
    w: str(row, "exterior_wall_type_s_")?.slice(0, 120) ?? undefined,
    o: other ? other.slice(0, 120) : undefined,
    c: cycle != null && cycle >= 1 && cycle <= 20 ? Math.round(cycle) : undefined,
    bin: str(row, "bin")?.slice(0, 12) ?? undefined,
    borough,
    block: Math.round(block),
    lot: Math.round(lot),
    houseNo: str(row, "house_no"),
    street: str(row, "street_name"),
    submitted: str(row, "submitted_on")?.slice(0, 10) ?? null,
  };
}

/** Latest filing with materials per tax lot. A newer submission
 * corrects an older cycle's materials; an undated row never beats a
 * dated one. */
export function latestFispByLot(rows: Row[]): Map<string, FispRecord> {
  const byLot = new Map<string, FispRecord>();
  for (const row of rows) {
    const record = fispRecordFromRow(row);
    if (!record) continue;
    const key = fispLotKey(record);
    const held = byLot.get(key);
    if (!held || (record.submitted ?? "") > (held.submitted ?? "") ||
        ((record.submitted ?? "") === (held.submitted ?? "") &&
          (record.c ?? 0) > (held.c ?? 0))) {
      byLot.set(key, record);
    }
  }
  return byLot;
}

const STREET_WORDS: Record<string, string> = {
  AVE: "AVENUE", AV: "AVENUE", ST: "STREET", STR: "STREET",
  BLVD: "BOULEVARD", PL: "PLACE", DR: "DRIVE", RD: "ROAD",
  LN: "LANE", CT: "COURT", TER: "TERRACE", PKWY: "PARKWAY",
  HWY: "HIGHWAY", SQ: "SQUARE", EXPY: "EXPRESSWAY", FDR: "FDR",
  W: "WEST", E: "EAST", N: "NORTH", S: "SOUTH",
  // The avenues as OSM spells them against the filing's numerals.
  FIRST: "1", SECOND: "2", THIRD: "3", FOURTH: "4", FIFTH: "5",
  SIXTH: "6", SEVENTH: "7", EIGHTH: "8", NINTH: "9", TENTH: "10",
  ELEVENTH: "11", TWELFTH: "12",
};

/** "350 5th Avenue", "350 FIFTH AVENUE" and the filed "350" +
 * "5 AVENUE" must meet: house number first, ordinals stripped,
 * street-type abbreviations expanded, directionals spelled out.
 * Returns null without a house number and a street word. */
export function fispAddressKey(address: string | null | undefined): string | null {
  if (!address) return null;
  const words = address.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim().split(" ")
    .filter(Boolean)
    .map((word) => {
      const ordinal = word.match(/^(\d+)(ST|ND|RD|TH)$/);
      if (ordinal) return ordinal[1] as string;
      return STREET_WORDS[word] ?? word;
    });
  const house = words[0];
  if (!house || !/^\d+$/.test(house) || words.length < 2) return null;
  return `${house}|${words.slice(1).join(" ")}`;
}

export const FISP_SELECT =
  "bin,house_no,street_name,borough,block,lot,cycle,filing_type,submitted_on," +
  "exterior_wall_type_s_,exterior_wall_material_s_," +
  "exterior_wall_type_other_description,exterior_wall_material_other_description";

/** Every filing with materials on the blocks that hold the given
 * lots, latest per lot. Bounded: blocks chunked, one retry on a
 * cold Socrata 503 like the PLUTO pull, the caller's signal and
 * deadline over every stage. Throws when the feed does not answer —
 * the caller decides whether that degrades the tile. */
export async function fetchFispFilings(
  lots: FispLotRef[],
  opts: {
    signal: AbortSignal;
    fetchFn?: typeof fetch;
    userAgent: string;
    retryDelayMs?: number;
  },
): Promise<Map<string, FispRecord>> {
  const blocksByBorough = new Map<string, Set<number>>();
  for (const lot of lots) {
    const blocks = blocksByBorough.get(lot.borough) ?? new Set<number>();
    blocks.add(lot.block);
    blocksByBorough.set(lot.borough, blocks);
  }
  const rows: Row[] = [];
  for (const [borough, blocks] of blocksByBorough) {
    const blockList = [...blocks].sort((a, b) => a - b);
    for (let at = 0; at < blockList.length; at += 60) {
      const chunk = blockList.slice(at, at + 60);
      const params = new URLSearchParams({
        "$limit": "20000",
        "$select": FISP_SELECT,
        // block/lot are text columns in the filing dataset: an
        // unquoted IN list is a Socrata type-mismatch 400 (measured
        // live 2026-12-23, every tile would have degraded).
        "$where": `borough='${borough.replace(/'/g, "")}' AND block IN (${chunk.map((b) => `'${b}'`).join(",")})` +
          " AND exterior_wall_material_s_ IS NOT NULL",
      });
      let answered: Row[] | null = null;
      for (let attempt = 0; attempt < 2 && !answered; attempt++) {
        try {
          const response = await (opts.fetchFn ?? fetch)(
            `https://data.cityofnewyork.us/resource/${FISP_DATASET}.json?${params}`,
            { signal: opts.signal,
              headers: { accept: "application/json", "user-agent": opts.userAgent } },
          );
          if (!response.ok) throw new Error(`FISP ${response.status}`);
          const body = await response.json() as unknown;
          if (!Array.isArray(body)) throw new Error("FISP answered without rows");
          answered = body.filter((r): r is Row => !!r && typeof r === "object");
        } catch (error) {
          opts.signal.throwIfAborted();
          if (attempt === 1) throw error;
          await new Promise((resolve) => setTimeout(resolve, opts.retryDelayMs ?? 1200));
        }
      }
      rows.push(...(answered ?? []));
    }
  }
  return latestFispByLot(rows);
}

/** The filing in plain words for the building record plaque:
 * "glass and metal curtain wall", "masonry and natural stone". */
export function fispSummary(record: FispRecord): string {
  const words = record.m.toLowerCase().split(";").map((t) => t.trim())
    .filter((t) => t && t !== "other");
  const materials = words.length > 1
    ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`
    : words[0] ?? "exterior wall";
  const wall = (record.w ?? "").toLowerCase();
  const kind = wall.includes("curtain wall") ? " curtain wall"
    : wall.includes("metal & glass") ? " metal and glass wall"
    : wall.includes("brick masonry") && !words.includes("masonry") ? " brick masonry"
    : wall.includes("load-bearing") ? " load-bearing wall"
    : wall.includes("cavity") ? " cavity wall" : "";
  return `${materials}${kind}`;
}
