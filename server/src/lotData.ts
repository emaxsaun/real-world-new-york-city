// The rest of the tax lot's public record, joined by BBL at tile pull
// beside FISP (2026-12-23 citywide data audit): the energy grade the
// law makes the building post at its entrance, the sidewalk shed or
// scaffold its current DOB NOW filing permits, and its individual
// landmark designation. Each is a fact an inspector or a filing
// recorded, never a guess, and each fails soft on its own: a feed that
// does not answer leaves the building exactly as it stood.
//
// - Energy: Local Law 84 benchmarking disclosure (Socrata 5zyy-y8am,
//   calendar 2022–present) carries the ENERGY STAR score by BBL; the
//   posted Local Law 33/95 grade is the score's letter (A ≥85, B ≥70,
//   C ≥55, D <55). The older LL33 letter dataset (355w-xvp2) froze in
//   2022, so the grade is derived from the current score, never read
//   stale. "Not Available" scores claim no grade.
// - Shed/scaffold: DOB NOW: Build job filings (w9ak-ipjd) flag shed
//   and scaffold work; a permitted (Permit Entire / Permit Issued),
//   unsigned-off filing whose first permit is inside three years is
//   the shed standing on the sidewalk today. The legacy DOB Permit
//   Issuance dataset (ipu4-2q9a) stopped issuing in June 2020 — the
//   audit found the building record calling those "recent permits".
// - Landmark: LPC Individual Landmark Sites (buis-pvji) by BBL, with
//   the designation name and date. Historic districts already ride
//   PLUTO's histdist flag; this names the individual landmark itself.
// No owner, applicant or inspector names are ever selected.

export const ENERGY_DATASET = "5zyy-y8am";
export const DOB_NOW_DATASET = "w9ak-ipjd";
export const LPC_DATASET = "buis-pvji";

export interface EnergyGrade {
  grade: "A" | "B" | "C" | "D";
  score: number;
  /** Benchmarking report year the score came from. */
  year: number;
}

export interface LotWorks {
  shed: boolean;
  scaffold: boolean;
  /** Year the standing shed/scaffold permit was first issued. */
  since: number | null;
}

export interface LandmarkSite {
  name: string;
  type: string | null;
  /** Designation year. */
  designated: number | null;
}

type Row = Record<string, unknown>;
const str = (row: Row, key: string): string | null =>
  typeof row[key] === "string" && (row[key] as string).trim()
    ? (row[key] as string).trim() : null;

/** A BBL as the datasets spell it: ten digits, no decimal tail. LPC
 * ships "1013050001.0"; PLUTO ships a float; LL84/DOB NOW ship text. */
export function normalizeBbl(value: string | number | null | undefined): string | null {
  if (value == null) return null;
  const digits = String(Math.round(Number(value))).padStart(10, "0");
  return /^\d{10}$/.test(digits) && digits !== "0000000000" ? digits : null;
}

/** The Local Law 33/95 posted grade for an ENERGY STAR score. */
export function energyGrade(score: number): EnergyGrade["grade"] | null {
  if (!Number.isFinite(score) || score < 1 || score > 100) return null;
  return score >= 85 ? "A" : score >= 70 ? "B" : score >= 55 ? "C" : "D";
}

/** Latest scored benchmarking year per lot. A newer unscored year
 * never erases an older score — the posted label is the last score
 * the building earned. */
export function latestEnergyByLot(rows: Row[]): Map<string, EnergyGrade> {
  const byLot = new Map<string, EnergyGrade>();
  for (const row of rows) {
    const bbl = normalizeBbl(str(row, "nyc_borough_block_and_lot"));
    const year = Number(row.report_year);
    const score = Number(row.energy_star_score);
    const grade = energyGrade(score);
    if (!bbl || !grade || !Number.isFinite(year)) continue;
    const held = byLot.get(bbl);
    if (!held || year > held.year) {
      byLot.set(bbl, { grade, score: Math.round(score), year: Math.round(year) });
    }
  }
  return byLot;
}

/** Standing shed/scaffold per lot from permitted, unsigned filings. */
export function worksByLot(rows: Row[]): Map<string, LotWorks> {
  const byLot = new Map<string, LotWorks>();
  for (const row of rows) {
    const bbl = normalizeBbl(str(row, "bbl"));
    if (!bbl) continue;
    const shed = str(row, "shed") === "YES";
    const scaffold = str(row, "scaffold") === "YES";
    if (!shed && !scaffold) continue;
    const permitYear = Number((str(row, "first_permit_date") ?? "").slice(0, 4));
    const held = byLot.get(bbl) ?? { shed: false, scaffold: false, since: null };
    held.shed = held.shed || shed;
    held.scaffold = held.scaffold || scaffold;
    if (Number.isFinite(permitYear) && permitYear > 2000 &&
        (held.since == null || permitYear < held.since)) {
      held.since = permitYear;
    }
    byLot.set(bbl, held);
  }
  return byLot;
}

export function landmarkByLot(rows: Row[]): Map<string, LandmarkSite> {
  const byLot = new Map<string, LandmarkSite>();
  for (const row of rows) {
    const bbl = normalizeBbl(str(row, "bbl"));
    const name = str(row, "lpc_name");
    if (!bbl || !name || byLot.has(bbl)) continue;
    const year = Number((str(row, "desdate") ?? "").slice(0, 4));
    byLot.set(bbl, {
      name: name.slice(0, 90),
      type: str(row, "landmarkty")?.slice(0, 40) ?? null,
      designated: Number.isFinite(year) && year > 1800 ? year : null,
    });
  }
  return byLot;
}

interface FetchOpts {
  signal: AbortSignal;
  fetchFn?: typeof fetch;
  userAgent: string;
  retryDelayMs?: number;
}

/** Bounded Socrata IN-list pull over the tile's lots, chunked so the
 * URL stays sane, chunks in parallel, one retry on a cold 503 like
 * the PLUTO/FISP pulls. Throws when the feed does not answer. */
async function fetchByBbl(
  dataset: string, field: string, bbls: string[],
  select: string, extraWhere: string, opts: FetchOpts,
): Promise<Row[]> {
  const chunks: string[][] = [];
  for (let at = 0; at < bbls.length; at += 250) chunks.push(bbls.slice(at, at + 250));
  const pull = async (chunk: string[]): Promise<Row[]> => {
    const params = new URLSearchParams({
      "$limit": "5000",
      "$select": select,
      "$where": `${field} IN (${chunk.map((b) => `'${b}'`).join(",")})${extraWhere}`,
    });
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await (opts.fetchFn ?? fetch)(
          `https://data.cityofnewyork.us/resource/${dataset}.json?${params}`,
          { signal: opts.signal,
            headers: { accept: "application/json", "user-agent": opts.userAgent } },
        );
        if (!response.ok) throw new Error(`${dataset} ${response.status}`);
        const body = await response.json() as unknown;
        if (!Array.isArray(body)) throw new Error(`${dataset} answered without rows`);
        return body.filter((r): r is Row => !!r && typeof r === "object");
      } catch (error) {
        opts.signal.throwIfAborted();
        if (attempt === 1) throw error;
        await new Promise((resolve) => setTimeout(resolve, opts.retryDelayMs ?? 1200));
      }
    }
  };
  return (await Promise.all(chunks.map(pull))).flat();
}

export async function fetchEnergyGrades(
  bbls: string[], opts: FetchOpts,
): Promise<Map<string, EnergyGrade>> {
  if (!bbls.length) return new Map();
  const rows = await fetchByBbl(ENERGY_DATASET, "nyc_borough_block_and_lot", bbls,
    "nyc_borough_block_and_lot,report_year,energy_star_score",
    " AND report_year >= 2023", opts);
  return latestEnergyByLot(rows);
}

export async function fetchLotWorks(
  bbls: string[], opts: FetchOpts, today = new Date(),
): Promise<Map<string, LotWorks>> {
  if (!bbls.length) return new Map();
  const since = new Date(today.getTime() - 3 * 365.25 * 24 * 3600_000)
    .toISOString().slice(0, 10);
  const rows = await fetchByBbl(DOB_NOW_DATASET, "bbl", bbls,
    "bbl,shed,scaffold,first_permit_date",
    " AND (shed='YES' OR scaffold='YES')" +
    " AND filing_status IN ('Permit Entire','Permit Issued')" +
    ` AND signoff_date IS NULL AND first_permit_date >= '${since}'`, opts);
  return worksByLot(rows);
}

export async function fetchLandmarkSites(
  bbls: string[], opts: FetchOpts,
): Promise<Map<string, LandmarkSite>> {
  if (!bbls.length) return new Map();
  const rows = await fetchByBbl(LPC_DATASET, "bbl", bbls,
    "bbl,lpc_name,landmarkty,desdate", "", opts);
  // LPC answers the ten-digit IN list and returns the BBL with a
  // decimal tail ("1013050001.0"); normalizeBbl meets it halfway.
  return landmarkByLot(rows);
}
