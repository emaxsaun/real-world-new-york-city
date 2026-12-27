// Structured venue sources for tile enrichment (accuracy
// Phase 2, 2026-12-26).
//
// Two open license registers join the tile pull beside PLUTO,
// FISP and Commons, each bounded, fail-soft, and cached in the
// tile payload as traits:
//
// - NY State Liquor Authority active licenses (data.ny.gov
//   9s3h-dpkz, daily): license class/description distinguishes
//   restaurant, tavern/bar, club, hotel, legitimate theatre,
//   cabaret, liquor/grocery/drug store. DBA + premises address +
//   georeference point; legal name is never selected.
// - DCWP legally operating businesses (NYC Open Data w7w3-xahh):
//   business category for regulated businesses, with BBL/BIN and
//   address. Contact phone is never selected.
//
// Records merge into places only above the explicit match score
// in venueIdentity.ts (name/address/BBL/distance); weak links are
// discarded and counted, never merged. Wikidata instance-of for
// places carrying a wikidata trait rides the same path.

import { scoreVenueMatch } from "./venueIdentity";

export interface VenueSourcePlace {
  name: string;
  kind: string;
  sub: string | null;
  address: string | null;
  brand: string | null;
  traits: string[];
  x: number;
  z: number;
}

export interface SlaLicenseRecord {
  dba: string | null;
  description: string;
  licenseClass: string | null;
  address: string | null;
  x: number;
  z: number;
}

export interface DcwpBusinessRecord {
  name: string | null;
  dba: string | null;
  category: string;
  address: string | null;
  bbl: string | null;
  x: number;
  z: number;
}

export interface VenueSourceStats {
  slaMatched: number;
  slaDiscarded: number;
  dcwpMatched: number;
  dcwpDiscarded: number;
  wikidataMatched: number;
}

interface FetchDeps {
  fetchFn?: typeof fetch;
  userAgent: string;
}

export interface LatLonBox {
  north: number; south: number; east: number; west: number;
}

type Project = (lat: number, lon: number) => { x: number; z: number };

async function fetchJson(
  url: string, signal: AbortSignal, deps: FetchDeps,
): Promise<Record<string, unknown>[]> {
  const response = await (deps.fetchFn ?? fetch)(url, {
    signal,
    headers: { accept: "application/json", "user-agent": deps.userAgent },
  });
  if (!response.ok) throw new Error(`venue source ${response.status}`);
  const rows = await response.json() as unknown;
  return Array.isArray(rows) ? rows as Record<string, unknown>[] : [];
}

const text = (row: Record<string, unknown>, key: string): string | null => {
  const value = row[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
};

/** Active SLA licenses in the tile box. One bounded Socrata
 * query; a dense Midtown tile holds a few hundred. */
export async function fetchSlaLicenses(
  box: LatLonBox, project: Project, signal: AbortSignal, deps: FetchDeps,
): Promise<SlaLicenseRecord[]> {
  const params = new URLSearchParams({
    "$limit": "3000",
    "$select": "dba,description,class,actualaddressofpremises,georeference",
    "$where": `within_box(georeference, ${box.north}, ${box.west}, ${box.south}, ${box.east})`,
  });
  const rows = await fetchJson(
    `https://data.ny.gov/resource/9s3h-dpkz.json?${params}`, signal, deps);
  const out: SlaLicenseRecord[] = [];
  for (const row of rows) {
    const geo = row.georeference as { coordinates?: unknown } | undefined;
    const coords = Array.isArray(geo?.coordinates) ? geo.coordinates : [];
    const lon = Number(coords[0]), lat = Number(coords[1]);
    const description = text(row, "description");
    if (!description || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    out.push({
      dba: text(row, "dba"),
      description,
      licenseClass: text(row, "class"),
      address: text(row, "actualaddressofpremises"),
      ...project(lat, lon),
    });
  }
  return out;
}

/** Active DCWP licenses in the tile box, BBL included, phone and
 * license numbers never selected. */
export async function fetchDcwpBusinesses(
  box: LatLonBox, project: Project, signal: AbortSignal, deps: FetchDeps,
): Promise<DcwpBusinessRecord[]> {
  const params = new URLSearchParams({
    "$limit": "3000",
    "$select": "business_name,dba_trade_name,business_category,address_building,address_street_name,bbl,latitude,longitude",
    "$where": `license_status='Active' AND latitude between ${box.south} and ${box.north} AND longitude between ${box.west} and ${box.east}`,
  });
  const rows = await fetchJson(
    `https://data.cityofnewyork.us/resource/w7w3-xahh.json?${params}`,
    signal, deps);
  const out: DcwpBusinessRecord[] = [];
  for (const row of rows) {
    const lat = Number(row.latitude), lon = Number(row.longitude);
    const category = text(row, "business_category");
    if (!category || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const building = text(row, "address_building");
    const street = text(row, "address_street_name");
    out.push({
      name: text(row, "business_name"),
      dba: text(row, "dba_trade_name"),
      category,
      address: building && street ? `${building} ${street}` : street,
      bbl: text(row, "bbl"),
      ...project(lat, lon),
    });
  }
  return out;
}

/** Wikidata instance-of (P31) labels for places carrying a
 * wikidata trait: notable venues only, bounded, fail-soft in the
 * caller. Returns qid -> labels. */
export async function fetchWikidataInstances(
  qids: readonly string[], signal: AbortSignal, deps: FetchDeps,
): Promise<Map<string, string[]>> {
  const wanted = [...new Set(qids.filter((q) => /^Q\d+$/.test(q)))].slice(0, 40);
  const out = new Map<string, string[]>();
  if (!wanted.length) return out;
  const api = (params: Record<string, string>) =>
    `https://www.wikidata.org/w/api.php?${new URLSearchParams({
      format: "json", ...params,
    })}`;
  const claimsResponse = await (deps.fetchFn ?? fetch)(
    api({ action: "wbgetentities", ids: wanted.join("|"), props: "claims" }),
    { signal, headers: { accept: "application/json", "user-agent": deps.userAgent } },
  );
  if (!claimsResponse.ok) throw new Error(`Wikidata ${claimsResponse.status}`);
  const claimsData = await claimsResponse.json() as {
    entities?: Record<string, {
      claims?: Record<string, {
        mainsnak?: { datavalue?: { value?: { id?: string } } };
      }[]>;
    }>;
  };
  const instanceIds = new Map<string, string[]>();
  const labelIds = new Set<string>();
  for (const qid of wanted) {
    const ids = (claimsData.entities?.[qid]?.claims?.P31 ?? [])
      .map((c) => c.mainsnak?.datavalue?.value?.id)
      .filter((id): id is string => !!id && /^Q\d+$/.test(id));
    if (ids.length) {
      instanceIds.set(qid, ids);
      ids.forEach((id) => labelIds.add(id));
    }
  }
  if (!labelIds.size) return out;
  const labelsResponse = await (deps.fetchFn ?? fetch)(
    api({ action: "wbgetentities", ids: [...labelIds].slice(0, 50).join("|"),
      props: "labels", languages: "en" }),
    { signal, headers: { accept: "application/json", "user-agent": deps.userAgent } },
  );
  if (!labelsResponse.ok) throw new Error(`Wikidata ${labelsResponse.status}`);
  const labelsData = await labelsResponse.json() as {
    entities?: Record<string, { labels?: { en?: { value?: string } } }>;
  };
  for (const [qid, ids] of instanceIds) {
    const labels = ids
      .map((id) => labelsData.entities?.[id]?.labels?.en?.value)
      .filter((label): label is string => !!label);
    if (labels.length) out.set(qid, labels);
  }
  return out;
}

function bestMatch<T extends { x: number; z: number }>(
  place: VenueSourcePlace,
  records: readonly T[],
  candidate: (record: T) => {
    name: string | null; address: string | null; bbl?: string | null;
  },
): { record: T; score: number } | null {
  // Records only ever match within 150 m; bucket-free scan is
  // places x records in one tile (hundreds x hundreds), bounded
  // by the distance pre-check before any string work.
  let best: { record: T; score: number } | null = null;
  for (const record of records) {
    if (Math.abs(record.x - place.x) > 150 ||
        Math.abs(record.z - place.z) > 150) continue;
    const c = candidate(record);
    const scored = scoreVenueMatch(
      { name: place.name, address: place.address, x: place.x, z: place.z },
      { name: c.name, address: c.address, bbl: c.bbl ?? null,
        x: record.x, z: record.z },
    );
    if (scored.accepted && (!best || scored.score > best.score)) {
      best = { record, score: scored.score };
    }
  }
  return best;
}

function hasNearbyCandidate<T extends { x: number; z: number }>(
  place: VenueSourcePlace, records: readonly T[],
): boolean {
  return records.some((r) =>
    Math.abs(r.x - place.x) <= 150 && Math.abs(r.z - place.z) <= 150);
}

/** Merge SLA/DCWP/Wikidata evidence into places as traits, only
 * above the match threshold. Discards are counted so the tile
 * pull can log how much weak evidence was refused. */
export function enrichPlacesWithVenueSources(
  places: VenueSourcePlace[],
  sla: readonly SlaLicenseRecord[],
  dcwp: readonly DcwpBusinessRecord[],
  wikidata: ReadonlyMap<string, string[]>,
): VenueSourceStats {
  const stats: VenueSourceStats = {
    slaMatched: 0, slaDiscarded: 0,
    dcwpMatched: 0, dcwpDiscarded: 0, wikidataMatched: 0,
  };
  for (const place of places) {
    if (sla.length) {
      const hit = bestMatch(place, sla, (r) => ({
        name: r.dba, address: r.address,
      }));
      if (hit) {
        stats.slaMatched++;
        place.traits.push(
          `sla_description:${hit.record.description.slice(0, 48)}`,
          ...(hit.record.licenseClass
            ? [`sla_class:${hit.record.licenseClass}`] : []),
          `sla_match:${hit.score.toFixed(2)}`,
        );
      } else if (hasNearbyCandidate(place, sla)) {
        stats.slaDiscarded++;
      }
    }
    if (dcwp.length) {
      const hit = bestMatch(place, dcwp, (r) => ({
        name: r.dba ?? r.name, address: r.address, bbl: r.bbl,
      }));
      if (hit) {
        stats.dcwpMatched++;
        place.traits.push(
          `dcwp_category:${hit.record.category.slice(0, 48)}`,
          ...(hit.record.bbl ? [`dcwp_bbl:${hit.record.bbl}`] : []),
          `dcwp_match:${hit.score.toFixed(2)}`,
        );
      } else if (hasNearbyCandidate(place, dcwp)) {
        stats.dcwpDiscarded++;
      }
    }
    const qid = place.traits
      .find((t) => t.startsWith("wikidata:"))
      ?.slice("wikidata:".length);
    const labels = qid ? wikidata.get(qid) : undefined;
    if (labels?.length) {
      stats.wikidataMatched++;
      place.traits.push(
        `wikidata_instance:${labels.join("; ").slice(0, 96)}`,
        "wikidata_match:0.95",
      );
    }
  }
  return stats;
}
