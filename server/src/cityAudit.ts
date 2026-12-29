// Citywide offline audit (accuracy Phase 4, 2026-12-26).
//
// The owner cannot keep finding accuracy problems one playtest
// at a time, so this pure module sweeps every stored tile (no
// network), resolves every place through the same venue
// identity pipeline and restaurant tier equations the game
// ships, and flags consistency problems as a ranked worklist:
// chains above their tier, venue-word names resolved to the
// wrong room, fine/upscale on weak evidence, low-score record
// links carried in tiles, landmark buildings with no curated
// entry, Tier 1 landmarks missing a reference sheet or an
// entrance, parks without enclosure, doors with no host
// building, generic-seated format mismatches, unmapped
// categories, and player reports folded in at the top.
//
// Coverage is reported honestly: resolution stage/confidence
// shares, the low-confidence default share, archetype counts,
// unmapped categories, and the tile-version census (a stored
// tile from an older recipe is evidence about the store, not
// about the live city — tiles re-pull on approach).
//
// tools/audit-city.ts feeds it the database, the shipped
// Overture extract and the reference lists; tests hand it
// synthetic tiles. Nothing here touches the network, the DOM
// or the filesystem.

import {
  archetypeForKind, isComedyClub, matchChain, normalizeVenueName,
  resolveVenue, venueSportMismatch, MIN_MATCH_SCORE,
  type CanonicalVenue, type VenueArchetype,
} from "./venueIdentity";
import { detectRestaurantFormat } from "./restaurantFormats";
import { restaurantTier, tierEvidence } from "./restaurantTier";
import { auditNeighborhood } from "./venueAudit";
import { curatedDoorContext } from "./doorContexts";
import type { StoredPlaceReport } from "./placeReports";

export interface AuditTilePlace {
  id: number; name: string; kind: string;
  sub?: string | null; address?: string | null;
  brand?: string | null; traits?: string[];
  x: number; z: number;
}
export interface AuditTileBuilding {
  id: number; name: string | null; kind: string; height: number;
  address?: string | null; cls?: string | null; hist?: boolean;
  lpc?: { name: string; type?: string | null;
    designated?: number | null } | null;
  wiki?: { q?: string; c?: string; i?: string } | null;
  commons?: unknown;
  pts: number[]; holes?: number[][];
}
export interface AuditTileArea {
  kind: string; name: string | null; sub?: string | null; pts: number[];
}
export interface AuditTile {
  areaId: string;
  version: number | null;
  source?: string | null;
  places: AuditTilePlace[];
  buildings: AuditTileBuilding[];
  areas: AuditTileArea[];
  barriers: { kind: string; name: string | null; pts: number[] }[];
  entrances: { name: string | null; kind: string; x: number; z: number }[];
  props: { kind: string; x: number; z: number }[];
}

export interface AuditReference {
  /** Normalized Tier 1 name -> reference-sheet slug. */
  tier1Sheets: Record<string, string>;
  /** Sheet slugs actually present in docs/landmarks/. */
  sheetFiles: string[];
  /** The landmark hunt list (client/src/landmarkWishes.ts). */
  landmarkWishes: string[];
  /** Parks with a documented perimeter wall (parkEnclosure.ts). */
  walledParks: string[];
  /** Normalized curated-override venue names. */
  curatedNames: string[];
}

export type AuditSeverity = "high" | "medium" | "low";

export interface AuditFlag {
  /** Stable id: rule + subject, so worklists diff cleanly. */
  id: string;
  rule: string;
  severity: AuditSeverity;
  name: string;
  placeId: string | null;
  kind: string | null;
  archetype: string | null;
  expected: string | null;
  neighborhood: string;
  borough: string;
  x: number | null;
  z: number | null;
  tile: string | null;
  /** Rank score: severity plus foot-traffic proxies. */
  score: number;
  detail: string;
  reasons: string[];
}

export interface CityAuditReport {
  tiles: number;
  tileVersions: { version: string; count: number }[];
  legacySnapshots: string[];
  places: number;
  duplicatePlaceRows: number;
  buildings: number;
  areas: number;
  barriers: number;
  entrances: number;
  coverage: {
    byStage: { key: string; count: number }[];
    byConfidence: { key: string; count: number }[];
    lowConfidenceShare: number;
    enterablePlaces: number;
    enterableLowConfidenceShare: number;
    byArchetype: { key: string; count: number }[];
    bySource: { key: string; count: number }[];
    distinctKinds: number;
    unmappedKinds: { kind: string; count: number;
      generic: number }[];
  };
  flags: AuditFlag[];
  flagCounts: { rule: string; severity: AuditSeverity;
    count: number }[];
  highSeverity: number;
  tier1: {
    sheets: number;
    wishes: number;
    wishesWithSheet: number;
    foundInTiles: number;
    missingSheetFiles: string[];
  };
  parks: {
    namedParks: number;
    walled: string[];
    enclosedByMappedBarriers: number;
    noEnclosureInCurrentTiles: number;
    onlyInPreBarrierTiles: number;
  };
  reports: { total: number; places: number };
}

/** Kinds the interior builder gives a dedicated room even
 * though they carry no venue archetype — not "unmapped". */
const DEDICATED_ROOM_KINDS = new Set([
  "place_of_worship", "church", "chapel", "mosque", "synagogue",
  "temple", "cathedral", "cosmetics", "perfumery", "copyshop",
  "hospital", "clinic", "doctors", "dentist",
  "bank", "school", "college", "university", "kindergarten",
  "police", "fire_station", "post_office", "courthouse",
  "townhall", "community_centre", "social_facility", "embassy",
  "laundry", "library", "museum", "theatre", "cinema", "hotel",
  "station", "office", "company", "diplomatic", "government",
  "public_building", "parking_garage", "warehouse",
  // Food and shop kinds the profile/builder already rooms by
  // kind and cuisine, archetype or not.
  "restaurant", "bakery", "deli", "alcohol", "clothes",
  "jewelry", "gift", "variety_store", "mobile_phone",
  "optician", "dry_cleaning", "estate_agent", "car_repair",
  "cannabis", "shoes", "electronics", "furniture", "hardware",
  "toys", "sports", "bicycle", "car", "florist", "newsagent",
  "kiosk", "general", "shop", "yes",
]);

/** Kinds a player walks into; the low-confidence share that
 * matters most is over these. */
const ENTERABLE_KINDS = new Set([
  "restaurant", "fast_food", "cafe", "bar", "pub", "nightclub",
  "bakery", "deli", "ice_cream", "confectionery", "food_court",
  "shop", "convenience", "supermarket", "pharmacy", "chemist",
  "books", "bookshop", "department_store", "mall", "clothes",
  "hairdresser", "beauty_salon", "nail_salon", "beauty",
  "fitness_centre", "sports_centre", "gym", "hotel", "hostel",
  "theatre", "theater", "cinema", "museum", "gallery", "library",
  "bank", "hospital", "clinic", "school", "place_of_worship",
  "church", "chapel", "mosque", "synagogue", "temple",
  "cathedral", "cosmetics", "perfumery", "copyshop",
  "comedy_club", "karaoke", "karaoke_box", "music_venue",
  "concert_hall", "stadium", "arena", "laundry", "alcohol",
  "variety_store", "jewelry", "mobile_phone", "optician",
  "car_repair", "dry_cleaning", "estate_agent", "cannabis",
]);

const INDOOR_KINDS = ENTERABLE_KINDS;

function traitValue(
  traits: readonly string[] | undefined, key: string,
): string | null {
  const hit = (traits ?? []).find((t) => t.startsWith(`${key}:`));
  return hit ? hit.slice(key.length + 1) : null;
}

function inPolygon(x: number, z: number, pts: number[]): boolean {
  let inside = false;
  const n = Math.floor(pts.length / 2);
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[i * 2] ?? 0, zi = pts[i * 2 + 1] ?? 0;
    const xj = pts[j * 2] ?? 0, zj = pts[j * 2 + 1] ?? 0;
    if ((zi > z) !== (zj > z) &&
        x < ((xj - xi) * (z - zi)) / ((zj - zi) || 1e-9) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function segmentDist(
  x: number, z: number,
  x1: number, z1: number, x2: number, z2: number,
): number {
  const dx = x2 - x1, dz = z2 - z1;
  const len2 = dx * dx + dz * dz;
  let t = len2 ? ((x - x1) * dx + (z - z1) * dz) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x - (x1 + t * dx), z - (z1 + t * dz));
}

function polygonDist(x: number, z: number, pts: number[]): number {
  if (inPolygon(x, z, pts)) return 0;
  let best = Infinity;
  const n = Math.floor(pts.length / 2);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    best = Math.min(best, segmentDist(x, z,
      pts[i * 2] ?? 0, pts[i * 2 + 1] ?? 0,
      pts[j * 2] ?? 0, pts[j * 2 + 1] ?? 0));
  }
  return best;
}

function centroid(pts: number[]): { x: number; z: number } {
  const n = Math.max(1, Math.floor(pts.length / 2));
  let x = 0, z = 0;
  for (let i = 0; i < n; i++) {
    x += pts[i * 2] ?? 0;
    z += pts[i * 2 + 1] ?? 0;
  }
  return { x: x / n, z: z / n };
}

const SEVERITY_BASE: Record<AuditSeverity, number> = {
  high: 100, medium: 40, low: 10,
};

/** Venue-word / kind-implied archetype rules. A flag means the
 * place names (or is mapped as) one kind of venue and resolves
 * to a different room — the Broadway Comedy Club class. */
interface WordRule {
  word: string;
  test: (place: AuditTilePlace) => boolean;
  expected: VenueArchetype[];
  /** Generic resolution is acceptable (a dedicated room kind
   * with no archetype, e.g. a church). */
  genericOk: boolean;
}
const WORD_RULES: WordRule[] = [
  {
    word: "comedy",
    test: (p) => isComedyClub({
      name: p.name, kind: p.kind, sub: p.sub,
      overtureKind: traitValue(p.traits, "overture_kind"),
    }),
    expected: ["comedy_club"], genericOk: false,
  },
  {
    word: "karaoke",
    test: (p) => /karaoke/i.test(p.name) ||
      /\bktv\b/i.test(p.name) ||
      ["karaoke", "karaoke_box"].includes(p.kind),
    expected: ["karaoke_bar"], genericOk: false,
  },
  {
    word: "concert hall",
    test: (p) => /concert hall/i.test(p.name) ||
      p.kind === "concert_hall" || p.sub === "concert_hall",
    expected: ["concert_hall", "music_venue", "theatre"],
    genericOk: false,
  },
  {
    word: "theatre",
    test: (p) => /\b(theatre|theater|playhouse)\b/i.test(p.name) &&
      ["theatre", "theater", "arts_centre", "bar", "pub",
        "nightclub", "yes", "general"].includes(p.kind),
    expected: ["theatre", "concert_hall", "music_venue",
      "comedy_club", "cinema"],
    genericOk: false,
  },
  {
    word: "museum",
    // Museum as the head noun is an identity claim (Police
    // Museum, Tattoo Museum, Museum & Visitor Center); museum
    // as a modifier is not (Museum School, Museum Heights
    // Medical, Metropolitan Museum Historic District — the
    // school/doctors/district rules judge those). Mirrors the
    // resolver's head-noun rule (2026-12-27).
    test: (p) => (/\bmuseum\s*$/i.test(p.name.trim()) ||
        /\bmuseum\s+(?:of|at|and)\b|\bmuseum\s*&/i.test(p.name) ||
        p.kind === "museum" || p.kind === "gallery") &&
      !/\bmuseum\s+(store|shop|gift)\b/i.test(p.name) &&
      !["cafe", "fast_food", "books", "bookshop", "cinema",
        "station", "restaurant", "bar", "pub", "school",
        "college", "university", "kindergarten", "doctors",
        "clinic", "hospital", "district", "post_office",
        // A synagogue-museum is a house of worship first.
        "place_of_worship", "church", "chapel", "mosque",
        "synagogue", "temple", "cathedral"].includes(p.kind),
    expected: ["museum_gallery"], genericOk: false,
  },
  {
    word: "worship",
    test: (p) => ["place_of_worship", "church", "chapel",
      "mosque", "synagogue", "temple", "cathedral"]
      .includes(p.kind) ||
      (/\b(congregation|synagogue|masjid|mosque|cathedral)\b/i
        .test(p.name) &&
        // A cathedral school/library/station is a
        // school/library/post office: the worship word is a
        // modifier of another institution's name.
        !["school", "college", "university", "kindergarten",
          "library", "museum", "gallery", "theatre", "cinema",
          "fitness_centre", "hospital", "bank", "hotel",
          "post_office", "station", "doctors", "clinic",
          "district", "office"].includes(p.kind)),
    expected: ["worship"], genericOk: false,
  },
  {
    word: "phone store",
    test: (p) => p.kind === "mobile_phone" ||
      /\b(t-?mobile|verizon|at&t|metro by t-?mobile|metropcs|cricket wireless|boost mobile|uscellular)\b/i
        .test(p.name),
    expected: ["phone_store"], genericOk: false,
  },
  {
    word: "cosmetics store",
    test: (p) => ["cosmetics", "perfumery"].includes(p.kind) ||
      /\b(sephora|ulta|sally beauty|mac cosmetics)\b/i.test(p.name),
    expected: ["cosmetics_store"], genericOk: false,
  },
  {
    word: "copy/print shop",
    test: (p) => ["copyshop", "copy_shop", "print_shop",
      "printing"].includes(p.kind) ||
      (/\b(copy|printing|print shop|fedex office|ups store|staples)\b/i
        .test(p.name) &&
        !["place_of_worship", "hotel", "theatre", "cinema",
          "museum", "school", "hospital", "bank"].includes(p.kind)),
    expected: ["print_shop"], genericOk: false,
  },
  {
    word: "hospital",
    test: (p) => p.kind === "hospital",
    expected: [], genericOk: true,
  },
  {
    word: "bank",
    // Bank-cafés (Capital One Café) are cafés with a bank in
    // them; the cafe room is the honest one.
    test: (p) => p.kind === "bank" && p.sub !== "coffee" &&
      !/caf[eé]/i.test(p.name),
    expected: [], genericOk: true,
  },
  {
    word: "library",
    test: (p) => p.kind === "library",
    expected: ["bookstore"], genericOk: true,
  },
  {
    word: "hotel",
    test: (p) => ["hotel", "hostel", "guest_house"].includes(p.kind),
    expected: ["hotel_lobby"], genericOk: false,
  },
  {
    word: "pharmacy",
    test: (p) => ["pharmacy", "chemist"].includes(p.kind),
    expected: ["pharmacy", "convenience", "supermarket",
      "department_store", "retail"],
    genericOk: false,
  },
  {
    word: "gym",
    test: (p) => ["fitness_centre", "sports_centre", "gym"]
      .includes(p.kind) && !/sports bar/i.test(p.name),
    expected: ["gym"], genericOk: false,
  },
  {
    word: "school",
    test: (p) => ["school", "college", "university",
      "kindergarten"].includes(p.kind),
    expected: [], genericOk: true,
  },
];

const TIER_RANK: Record<string, number> = {
  fine: 5, upscale: 4, casual: 3, standard: 3, premium: 4,
  cafe: 2, bar: 2, takeout: 1, fast: 1, generic: 0,
};

export function auditCity(
  tiles: readonly AuditTile[],
  reports: readonly StoredPlaceReport[],
  reference: AuditReference,
): CityAuditReport {
  const flags: AuditFlag[] = [];
  const legacySnapshots = tiles
    .filter((t) => !t.areaId.startsWith("tile:"))
    .map((t) => t.areaId);
  const realTiles = tiles.filter((t) => t.areaId.startsWith("tile:"));

  const versionCounts = new Map<string, number>();
  for (const tile of realTiles) {
    const key = tile.version == null ? "none" : `v${tile.version}`;
    versionCounts.set(key, (versionCounts.get(key) ?? 0) + 1);
  }

  // Foot-traffic proxies, precomputed per tile: transit props
  // and place density. Landmark-wish proximity is scored from
  // the found landmark points below.
  const transitByTile = new Map<string, { x: number; z: number }[]>();
  const densityByTile = new Map<string, number>();
  for (const tile of realTiles) {
    transitByTile.set(tile.areaId, tile.props
      .filter((p) => p.kind === "subway_entrance" ||
        p.kind === "bus_stop")
      .map((p) => ({ x: p.x, z: p.z })));
    densityByTile.set(tile.areaId, tile.places.length);
  }
  const trafficScore = (
    tileId: string | null, x: number | null, z: number | null,
  ): number => {
    if (x == null || z == null) return 0;
    let score = 0;
    const transit = tileId ? transitByTile.get(tileId) ?? [] : [];
    let nearest = Infinity;
    for (const stop of transit) {
      nearest = Math.min(nearest,
        Math.hypot(stop.x - x, stop.z - z));
    }
    if (nearest < 150) score += 30;
    else if (nearest < 300) score += 20;
    else if (nearest < 600) score += 10;
    const density = tileId ? densityByTile.get(tileId) ?? 0 : 0;
    score += Math.min(20, Math.round(density / 8));
    return score;
  };
  const pushFlag = (flag: Omit<AuditFlag, "score" | "neighborhood" |
    "borough"> & { extraScore?: number }) => {
    const hood = flag.x != null && flag.z != null
      ? auditNeighborhood(flag.x, flag.z)
      : { name: "citywide", borough: "" };
    const { extraScore, ...rest } = flag;
    flags.push({
      ...rest,
      neighborhood: hood.name, borough: hood.borough,
      score: SEVERITY_BASE[flag.severity] +
        trafficScore(flag.tile, flag.x, flag.z) + (extraScore ?? 0),
    });
  };

  // --- Places -------------------------------------------------------------
  const stageCounts = new Map<string, number>();
  const confidenceCounts = new Map<string, number>();
  const archetypeCounts = new Map<string, number>();
  const sourceCounts = new Map<string, number>();
  const kindCounts = new Map<string, { count: number; generic: number }>();
  let places = 0;
  let duplicatePlaceRows = 0;
  let enterablePlaces = 0;
  let enterableLow = 0;
  let lowConfidence = 0;
  const seenPlaceIds = new Map<number, string>();
  const duplicateIds = new Map<number, { name: string; tiles: string[] }>();
  const foundNames = new Map<string,
    { x: number; z: number; tile: string; isPlace: boolean }>();
  const resolvedByPlaceId = new Map<number, VenueArchetype>();

  // Door-host index over every stored tile, not just the
  // place's own: the streamer loads adjacent tiles, so a host
  // building across a tile boundary is a real host (the JFK
  // Terminal 4/5 tenants and the Empire Outlets H&M were
  // flagged high by the same-tile check while standing inside
  // their terminal/mall footprint in the next tile). Grid of
  // 100 m cells; very large footprints ride a short always-
  // checked list instead of flooding the grid.
  interface BuildingBox {
    b: AuditTileBuilding; tile: string;
    minX: number; maxX: number; minZ: number; maxZ: number;
  }
  const bboxOf = (pts: number[]) => {
    let minX = Infinity, maxX = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < pts.length; i += 2) {
      minX = Math.min(minX, pts[i] ?? 0);
      maxX = Math.max(maxX, pts[i] ?? 0);
      minZ = Math.min(minZ, pts[i + 1] ?? 0);
      maxZ = Math.max(maxZ, pts[i + 1] ?? 0);
    }
    return { minX, maxX, minZ, maxZ };
  };
  const buildingGrid = new Map<string, BuildingBox[]>();
  const bigBuildings: BuildingBox[] = [];
  for (const tile of realTiles) {
    for (const b of tile.buildings) {
      const box: BuildingBox = { b, tile: tile.areaId, ...bboxOf(b.pts) };
      if (box.maxX - box.minX > 400 || box.maxZ - box.minZ > 400) {
        bigBuildings.push(box);
        continue;
      }
      for (let cx = Math.floor(box.minX / 100);
           cx <= Math.floor(box.maxX / 100); cx++) {
        for (let cz = Math.floor(box.minZ / 100);
             cz <= Math.floor(box.maxZ / 100); cz++) {
          const key = `${cx},${cz}`;
          const list = buildingGrid.get(key);
          if (list) list.push(box); else buildingGrid.set(key, [box]);
        }
      }
    }
  }
  const nearestBuilding = (x: number, z: number, radius: number) => {
    let best = Infinity;
    let bestBox: BuildingBox | null = null;
    const seen = new Set<BuildingBox>();
    const consider = (box: BuildingBox) => {
      if (seen.has(box)) return;
      seen.add(box);
      if (x < box.minX - radius || x > box.maxX + radius ||
          z < box.minZ - radius || z > box.maxZ + radius) return;
      const d = polygonDist(x, z, box.b.pts);
      if (d < best) { best = d; bestBox = box; }
    };
    for (let cx = Math.floor((x - radius) / 100);
         cx <= Math.floor((x + radius) / 100); cx++) {
      for (let cz = Math.floor((z - radius) / 100);
           cz <= Math.floor((z + radius) / 100); cz++) {
        for (const box of buildingGrid.get(`${cx},${cz}`) ?? []) {
          consider(box);
        }
      }
    }
    for (const box of bigBuildings) consider(box);
    return { dist: best, box: bestBox as BuildingBox | null };
  };
  // Area polygons for the outdoor/complex door context, checked
  // lazily only for places with no host building (few).
  const areaBoxes = realTiles.flatMap((tile) =>
    tile.areas.map((area) => ({ area, ...bboxOf(area.pts) })));
  // Fuel-station points for the door context below: a fast-food
  // or cafe tenant of a gas station stands under its canopy
  // (building=roof, never extruded) beside the pumps, so no
  // host footprint can answer for its door.
  const fuelPoints = realTiles.flatMap((tile) =>
    tile.places.filter((p) => p.kind === "fuel")
      .map((p) => ({ name: p.name, x: p.x, z: p.z })));

  for (const tile of realTiles) {

    for (const place of tile.places) {
      const firstTile = seenPlaceIds.get(place.id);
      if (firstTile) {
        duplicatePlaceRows++;
        const dup = duplicateIds.get(place.id) ??
          { name: place.name, tiles: [firstTile] };
        if (!dup.tiles.includes(tile.areaId)) dup.tiles.push(tile.areaId);
        duplicateIds.set(place.id, dup);
        continue;
      }
      seenPlaceIds.set(place.id, tile.areaId);
      places++;
      const resolved: CanonicalVenue = resolveVenue({
        id: place.id, name: place.name, address: place.address,
        kind: place.kind, sub: place.sub, brand: place.brand,
        traits: place.traits, x: place.x, z: place.z,
      });
      resolvedByPlaceId.set(place.id, resolved.archetype);
      stageCounts.set(resolved.stage,
        (stageCounts.get(resolved.stage) ?? 0) + 1);
      confidenceCounts.set(resolved.confidence,
        (confidenceCounts.get(resolved.confidence) ?? 0) + 1);
      archetypeCounts.set(resolved.archetype,
        (archetypeCounts.get(resolved.archetype) ?? 0) + 1);
      for (const source of resolved.sources) {
        const key = source.split(":")[0] ?? source;
        sourceCounts.set(key, (sourceCounts.get(key) ?? 0) + 1);
      }
      const kindEntry = kindCounts.get(place.kind) ??
        { count: 0, generic: 0 };
      kindEntry.count++;
      if (resolved.archetype === "generic") kindEntry.generic++;
      kindCounts.set(place.kind, kindEntry);
      if (resolved.confidence === "low") lowConfidence++;
      if (ENTERABLE_KINDS.has(place.kind)) {
        enterablePlaces++;
        if (resolved.confidence === "low") enterableLow++;
      }
      const normalized = normalizeVenueName(place.name);
      if (!foundNames.has(normalized)) {
        foundNames.set(normalized,
          { x: place.x, z: place.z, tile: tile.areaId, isPlace: true });
      }

      const base = {
        name: place.name, placeId: `place:${place.id}`,
        kind: place.kind, archetype: resolved.archetype,
        x: place.x, z: place.z, tile: tile.areaId,
        reasons: resolved.reasons,
      };

      // Chain above its tier ceiling (profile tier, capped).
      const chain = matchChain(place.name, place.brand,
        traitValue(place.traits, "brand:wikidata"));
      const isFood = ["restaurant", "cafe", "fast_food", "bar",
        "pub", "bakery", "deli", "food_court"].includes(place.kind);
      const tierInput = {
        kind: place.kind, name: place.name,
        cuisineText: `${place.sub ?? ""} ` +
          `${traitValue(place.traits, "cuisine") ?? ""}`,
        sub: place.sub, traits: place.traits,
      };
      const tierCall = isFood
        ? restaurantTier(tierInput, resolved) : null;
      // Only the luxury axis counts: cafe/bar are room formats,
      // not claims above a fast-food ceiling.
      if (chain && tierCall &&
          ["fine", "upscale", "casual"].includes(tierCall.tier) &&
          (TIER_RANK[tierCall.tier] ?? 0) >
            (TIER_RANK[chain.tierCeiling] ?? 0) &&
          tierCall.cues.stars < 1) {
        pushFlag({
          ...base, id: `chain_above_tier:${place.id}`,
          rule: "chain_above_tier", severity: "high",
          expected: chain.archetype,
          detail: `known chain ${chain.name} (ceiling ` +
            `${chain.tierCeiling}) resolves to tier ` +
            `${tierCall.tier} with no explicit evidence`,
        });
      }

      // Venue-word / kind-implied mismatch.
      for (const rule of WORD_RULES) {
        if (!rule.test(place)) continue;
        const ok = rule.expected.includes(resolved.archetype) ||
          (rule.genericOk && resolved.archetype === "generic");
        if (!ok) {
          pushFlag({
            ...base, id: `venue_word:${rule.word}:${place.id}`,
            rule: "venue_word_mismatch", severity: "high",
            expected: rule.expected.join("/") ||
              "generic (dedicated room)",
            detail: `names itself ${rule.word} ` +
              `[${place.kind}${place.sub ? `/${place.sub}` : ""}] ` +
              `but resolves to ${resolved.archetype} via ` +
              `${resolved.stage}`,
          });
        }
        break;
      }

      // Arena-as-store sweep (owner screenshot 2026-12-28:
      // Barclays Center opened as a checkout store). A
      // stadium/arena kind, or a place naming itself an
      // arena/stadium, must resolve to the arena archetype —
      // retail, generic or co-tenant evidence re-rooming it
      // is high severity, citywide.
      // Name alone is not identity: Stadium Goods, a Regal
      // Stadium cinema and a Stadium deli are shops that
      // borrow the word. The sweep claims the arena class —
      // stadium/arena kinds, or an arena/stadium name on a
      // generic building/attraction record with no trade of
      // its own.
      if ((["stadium", "arena"].includes(place.kind) ||
          (/\b(arena|stadium)\b/i.test(place.name) &&
            ["yes", "building", "attraction", "generic"]
              .includes(place.kind))) &&
          resolved.archetype !== "arena") {
        pushFlag({
          ...base, id: `arena_as_store:${place.id}`,
          rule: "arena_as_store", severity: "high",
          expected: "arena",
          detail: `${place.name} [${place.kind}] resolves to ` +
            `${resolved.archetype} via ${resolved.stage}; ` +
            `an arena interior is court/bowl/concourse, ` +
            `never a retail store`,
        });
      }

      // Arena sport mismatch (owner 2026-12-28: Arthur Ashe,
      // a tennis stadium, opened with basketball hoops because
      // every arena built the same room). The venue's own
      // evidence — curated identity, mapped sport trait,
      // subtype — must agree with the subtype it resolved to;
      // tennis/baseball evidence building as a basketball bowl
      // is high severity, citywide.
      const sportMismatch = venueSportMismatch({
        name: place.name, kind: place.kind, sub: place.sub,
        traits: place.traits, resolvedSubtype: resolved.subtype,
      });
      if (sportMismatch && resolved.archetype === "arena") {
        pushFlag({
          ...base, id: `arena_sport_mismatch:${place.id}`,
          rule: "arena_sport_mismatch", severity: "high",
          expected: sportMismatch.expected,
          detail: `${place.name} [${place.kind}] is a ` +
            `${sportMismatch.expected} venue but resolved subtype ` +
            `"${resolved.subtype}" builds ${sportMismatch.resolved}`,
        });
      }

      // Fine/upscale on weak evidence alone.
      if (tierCall &&
          (tierCall.tier === "fine" || tierCall.tier === "upscale")) {
        const evidence = tierEvidence(tierInput, tierCall, resolved);
        if (evidence.strength !== "strong") {
          pushFlag({
            ...base, id: `fine_upscale_weak:${place.id}`,
            rule: "fine_upscale_without_evidence",
            severity: chain ? "high" : "medium",
            expected: "casual (or corroborating evidence)",
            detail: `tier ${tierCall.tier} on weak signals only: ` +
              (evidence.signals.join(", ") || "none recorded"),
          });
        }
      }

      // Generic-seated format mismatch / candidate pattern.
      const format = detectRestaurantFormat({
        name: place.name, kind: place.kind, sub: place.sub,
        cuisines: [traitValue(place.traits, "cuisine"),
          traitValue(place.traits, "overture_sub")],
      });
      if (format) {
        const mismatch = format.archetype != null &&
          resolved.archetype !== format.archetype &&
          resolved.stage !== "brand" &&
          resolved.stage !== "curated" &&
          ["generic", "casual_dining", "cafe", "fast_food",
            "bar", "retail"].includes(resolved.archetype);
        const candidate = format.archetype == null &&
          (resolved.archetype === "generic" ||
            resolved.archetype === "casual_dining") &&
          ["restaurant", "fast_food", "cafe", "food_court"]
            .includes(place.kind);
        if (mismatch || candidate) {
          pushFlag({
            ...base, id: `format:${format.pattern}:${place.id}`,
            rule: "generic_seated_format",
            severity: mismatch ? "high" : "medium",
            expected: format.archetype ?? "owner decision",
            detail: `${format.label}: ${format.reason}`,
          });
        }
      }

      // Low-score record links carried in the tile. The
      // resolver discards them; the flag is that enrichment
      // shipped a link too weak to use.
      const weakLinks: string[] = [];
      for (const key of ["overture_match", "sla_match",
        "dcwp_match", "pluto_match", "wikidata_match"]) {
        const raw = traitValue(place.traits, key);
        if (raw == null) continue;
        const score = Number.parseFloat(raw);
        if (Number.isFinite(score) && score < MIN_MATCH_SCORE) {
          weakLinks.push(`${key} ${score.toFixed(2)}`);
        }
      }
      if (weakLinks.length) {
        pushFlag({
          ...base, id: `low_score_link:${place.id}`,
          rule: "low_score_link", severity: "medium",
          expected: `match >= ${MIN_MATCH_SCORE} or no link`,
          detail: `tile carries discarded evidence: ` +
            weakLinks.join(", "),
        });
      }

      // Door host: an indoor place with no building footprint
      // near its point gets its door on the wrong building (or
      // floating on the street) when the tile builds. The check
      // is global across stored tiles (adjacent-tile hosts are
      // real), and severity is calibrated by context: a park
      // kiosk/cart, an outdoor format, a tenant inside a mapped
      // complex grounds, or a named host building just across
      // its grounds has its door at the right point with the
      // footprint absent from the store — a medium data-gap
      // flag, not a high wrong-door claim. What stays high is
      // the unexplained offset/missing host.
      if (INDOOR_KINDS.has(place.kind)) {
        const { dist: best } = nearestBuilding(place.x, place.z, 80);
        if (best > 25) {
          const outdoorAreaKinds = new Set([
            "park", "garden", "playground", "pitch", "track",
            "lawn", "forest", "wood", "meadow", "beach",
          ]);
          const containing = areaBoxes.filter((entry) =>
            place.x >= entry.minX && place.x <= entry.maxX &&
            place.z >= entry.minZ && place.z <= entry.maxZ &&
            inPolygon(place.x, place.z, entry.area.pts));
          const outdoorArea = containing.find((entry) =>
            outdoorAreaKinds.has(entry.area.kind));
          const complexArea = containing.find((entry) =>
            ["ground", "mall", "airport", "terminal"]
              .includes(entry.area.kind));
          const outdoorTrait =
            traitValue(place.traits, "outdoor_seating") === "only";
          const outdoorFormat =
            /\b(food trucks?|drive-in|art walls)\b/i
              .test(place.name);
          // Phase 5 classes (2026-12-27), each from tile
          // evidence alone: a takeaway-only counter is a kiosk
          // (Poetica Coffee at Prospect Park's Willink entrance,
          // takeaway:only, park polygon 12 m away); an
          // address-less venue beside mapped green is an outdoor
          // venue (The Glade, Little Island's bleacher theatre,
          // scrub/wood 3-7 m away); a tenant beside the pumps is
          // a fuel-station tenant under its canopy (Dunkin' at
          // the Cropsey Avenue BP, fuel point 9 m away, canopy
          // mapped building=roof). The rest carry a curated
          // evidence entry (doorContexts.ts).
          const takeawayOnly =
            traitValue(place.traits, "takeaway") === "only";
          const greenNear = !place.address
            ? areaBoxes
              .filter((entry) =>
                outdoorAreaKinds.has(entry.area.kind) &&
                place.x >= entry.minX - 20 &&
                place.x <= entry.maxX + 20 &&
                place.z >= entry.minZ - 20 &&
                place.z <= entry.maxZ + 20)
              .map((entry) => ({
                entry,
                dist: polygonDist(place.x, place.z, entry.area.pts),
              }))
              .filter((hit) => hit.dist <= 20)
              .sort((a, b) => a.dist - b.dist)[0]
            : undefined;
          const fuelNear = fuelPoints.find((fuel) =>
            Math.hypot(fuel.x - place.x, fuel.z - place.z) <= 20);
          const curated = curatedDoorContext(
            place.id, place.x, place.z);
          const normalizedPlace = normalizeVenueName(place.name);
          const hostCandidates: BuildingBox[] = [...bigBuildings];
          for (let cx = Math.floor((place.x - 60) / 100);
               cx <= Math.floor((place.x + 60) / 100); cx++) {
            for (let cz = Math.floor((place.z - 60) / 100);
                 cz <= Math.floor((place.z + 60) / 100); cz++) {
              hostCandidates.push(
                ...(buildingGrid.get(`${cx},${cz}`) ?? []));
            }
          }
          const namedHost = hostCandidates.find((box) => {
            if (!box.b.name) return false;
            if (place.x < box.minX - 60 || place.x > box.maxX + 60 ||
                place.z < box.minZ - 60 || place.z > box.maxZ + 60) {
              return false;
            }
            const normalizedBuilding =
              normalizeVenueName(box.b.name);
            const namesMatch = normalizedBuilding.length >= 5 &&
              (normalizedBuilding.includes(normalizedPlace) ||
                normalizedPlace.includes(normalizedBuilding));
            return namesMatch &&
              polygonDist(place.x, place.z, box.b.pts) <= 60;
          });
          const context = outdoorArea
            ? `inside mapped ${outdoorArea.area.kind}` +
              `${outdoorArea.area.name
                ? ` ${outdoorArea.area.name}` : ""}` +
              " (park/outdoor venue; door at its outdoor point)"
            : complexArea
              ? `inside mapped complex grounds` +
                `${complexArea.area.name
                  ? ` ${complexArea.area.name}` : ""}` +
                " (tenant point correct; host footprint absent" +
                " from the stored tiles)"
              : namedHost
                ? `named host building ${namedHost.b.name} ` +
                  "stands across its grounds"
                : outdoorTrait
                  ? "mapped outdoor seating only"
                  : outdoorFormat
                    ? "outdoor format by name"
                    : takeawayOnly
                      ? "takeaway-only counter (kiosk format; " +
                        "door at its outdoor point)"
                      : greenNear
                        ? `address-less venue beside mapped ` +
                          `${greenNear.entry.area.kind}` +
                          `${greenNear.entry.area.name
                            ? ` ${greenNear.entry.area.name}` : ""}` +
                          ` (${Math.round(greenNear.dist)} m; ` +
                          "outdoor venue, door at its outdoor point)"
                        : fuelNear
                          ? `fuel-station tenant beside ${fuelNear.name} ` +
                            "(canopy mapped building=roof, never " +
                            "extruded; door at the station point)"
                          : curated
                            ? `${curated.doorClass} — ${curated.evidence} ` +
                              `(curated evidence, verified ` +
                              `${curated.verifiedOn})`
                            : null;
          pushFlag({
            ...base, id: `door_no_host:${place.id}`,
            rule: "door_wrong_building",
            severity: context ? "medium" : "high",
            expected: "host building footprint at the door",
            detail: (best === Infinity
              ? "no building footprint within 80 m in any stored" +
                " tile; the door has no host building"
              : `nearest building footprint is ` +
                `${Math.round(best)} m away; the door lands on ` +
                "the wrong building or the street") +
              (context ? ` — ${context}` : ""),
          });
        }
      }
    }
  }

  for (const [id, dup] of duplicateIds) {
    pushFlag({
      id: `duplicate_place:${id}`, rule: "duplicate_place",
      severity: "medium", name: dup.name, placeId: `place:${id}`,
      kind: null, archetype: null, expected: "one tile owns it",
      x: null, z: null, tile: dup.tiles.join(" + "),
      detail: `same place id stored in ${dup.tiles.length} tiles ` +
        `(${dup.tiles.join(", ")}); fronts/doors can double`,
      reasons: [],
    });
  }

  // --- Buildings: landmark-designated, no curated entry -------------------
  let buildings = 0;
  let areas = 0;
  let barriers = 0;
  let entrances = 0;
  const curated = new Set(reference.curatedNames);
  const seenBuildings = new Set<string>();
  for (const tile of realTiles) {
    areas += tile.areas.length;
    barriers += tile.barriers.length;
    entrances += tile.entrances.length;
    for (const building of tile.buildings) {
      buildings++;
      if (building.name) {
        const normalized = normalizeVenueName(building.name);
        if (!foundNames.has(normalized)) {
          const c = centroid(building.pts);
          foundNames.set(normalized,
            { x: c.x, z: c.z, tile: tile.areaId, isPlace: false });
        }
      }
      const designated = !!building.lpc?.name;
      // Wiki/Commons alone is too broad (half of Midtown has a
      // Wikidata item); it counts with historic fabric or real
      // height behind it.
      const notable = designated ||
        (!!building.name && (!!building.wiki?.q || !!building.commons) &&
          (!!building.hist || building.height >= 60));
      if (!notable || !building.name) continue;
      const key = `${building.id}:${normalizeVenueName(building.name)}`;
      if (seenBuildings.has(key)) continue;
      seenBuildings.add(key);
      const normalized = normalizeVenueName(building.name);
      if (curated.has(normalized)) continue;
      if (reference.tier1Sheets[normalized]) continue;
      const c = centroid(building.pts);
      pushFlag({
        id: `landmark_no_curated:${building.id}`,
        rule: "landmark_without_curated_entry",
        severity: "medium",
        name: building.name, placeId: `building:${building.id}`,
        kind: building.kind, archetype: null,
        expected: "curated entry or Tier 1/2 recipe",
        x: c.x, z: c.z, tile: tile.areaId,
        extraScore: Math.min(25, Math.round(building.height / 6)),
        detail: designated
          ? `LPC designated landmark (${building.lpc?.name}` +
            `${building.lpc?.designated
              ? `, designated ${building.lpc.designated}` : ""}) ` +
            "with no curated venue entry and no reference sheet"
          : "Wikidata/Commons-notable building with no curated " +
            "venue entry and no reference sheet",
        reasons: [],
      });
    }
    for (const area of tile.areas) {
      if (!area.name) continue;
      const normalized = normalizeVenueName(area.name);
      if (!foundNames.has(normalized)) {
        const c = centroid(area.pts);
        foundNames.set(normalized,
          { x: c.x, z: c.z, tile: tile.areaId, isPlace: false });
      }
    }
  }

  // --- Tier 1 reference sheets and entrances ------------------------------
  const sheetSlugs = [...new Set(Object.values(reference.tier1Sheets))];
  const sheetFileSet = new Set(reference.sheetFiles);
  const missingSheetFiles = sheetSlugs
    .filter((slug) => !sheetFileSet.has(slug));
  for (const slug of missingSheetFiles) {
    pushFlag({
      id: `tier1_sheet_file_missing:${slug}`,
      rule: "tier1_missing_reference_sheet", severity: "high",
      name: slug, placeId: null, kind: null, archetype: null,
      expected: `docs/landmarks/${slug}.md`,
      x: null, z: null, tile: null,
      detail: "Tier 1 list names a reference sheet that is " +
        "not in docs/landmarks/",
      reasons: [],
    });
  }
  let wishesWithSheet = 0;
  const wishCanonical = new Set<string>();
  for (const wish of reference.landmarkWishes) {
    const normalized = normalizeVenueName(wish);
    if (wishCanonical.has(normalized)) continue;
    wishCanonical.add(normalized);
    if (reference.tier1Sheets[normalized]) {
      wishesWithSheet++;
      continue;
    }
    const found = foundNames.get(normalized);
    pushFlag({
      id: `tier1_no_sheet:${normalized}`,
      rule: "tier1_missing_reference_sheet", severity: "medium",
      name: wish, placeId: null, kind: null, archetype: null,
      expected: "reference sheet in docs/landmarks/",
      x: found?.x ?? null, z: found?.z ?? null,
      tile: found?.tile ?? null,
      extraScore: found ? 15 : 0,
      detail: found
        ? "landmark-hunt place present in stored tiles with " +
          "no Tier 1 reference sheet yet"
        : "landmark-hunt place with no Tier 1 reference sheet " +
          "yet (not in the stored tiles swept)",
      reasons: [],
    });
  }
  // Entrance check per sheet landmark: an enterable place
  // record, a curated entry, or a mapped gate/entrance near the
  // found point. Parks and bridges are landscapes/crossings,
  // not doors.
  const entranceExempt = new Set([
    "central-park", "prospect-park", "brooklyn-bridge",
    "george-washington-bridge",
    // Fourth batch landscapes/plazas (2026-12-28): a
    // cemetery, an elevated park, an island park, a plaza
    // and a traffic square are entered by walking in, not
    // through a door record.
    "green-wood-cemetery", "high-line", "little-island",
    "grand-army-plaza-brooklyn", "times-square",
  ]);
  const slugNames = new Map<string, string[]>();
  for (const [normalized, slug] of Object.entries(reference.tier1Sheets)) {
    const list = slugNames.get(slug) ?? [];
    list.push(normalized);
    slugNames.set(slug, list);
  }
  let tier1Found = 0;
  const allEntrances = realTiles.flatMap((t) => t.entrances);
  for (const [slug, names] of slugNames) {
    const found = names.map((n) => foundNames.get(n)).find(Boolean);
    if (found) tier1Found++;
    if (entranceExempt.has(slug)) continue;
    const hasCurated = names.some((n) => curated.has(n));
    if (hasCurated) continue;
    if (!found) {
      pushFlag({
        id: `tier1_not_in_tiles:${slug}`,
        rule: "tier1_missing_entrance", severity: "medium",
        name: slug, placeId: null, kind: null, archetype: null,
        expected: "stored tile with its entrance",
        x: null, z: null, tile: null,
        detail: "Tier 1 landmark not present in the stored " +
          "tiles swept, so its entrance cannot be verified " +
          "offline (its tile may simply be unvisited)",
        reasons: [],
      });
      continue;
    }
    if (found.isPlace) continue;
    const nearEntrance = allEntrances.some((e) =>
      Math.hypot(e.x - found.x, e.z - found.z) < 180);
    if (!nearEntrance) {
      pushFlag({
        id: `tier1_no_entrance:${slug}`,
        rule: "tier1_missing_entrance", severity: "high",
        name: slug, placeId: null, kind: null, archetype: null,
        expected: "enterable place record or mapped entrance",
        x: found.x, z: found.z, tile: found.tile,
        detail: "Tier 1 landmark stands in stored tiles as a " +
          "building/area with no enterable place record, no " +
          "curated entry and no mapped entrance within 180 m",
        reasons: [],
      });
    }
  }

  // --- Parks without enclosure --------------------------------------------
  interface ParkAgg {
    name: string; tiles: Set<string>; currentTiles: boolean;
    enclosed: boolean; x: number; z: number; tile: string;
  }
  const parks = new Map<string, ParkAgg>();
  for (const tile of realTiles) {
    const barrierMidpoints = tile.barriers.map((b) => centroid(b.pts));
    for (const area of tile.areas) {
      if (area.kind !== "park" || !area.name) continue;
      const c = centroid(area.pts);
      const agg = parks.get(area.name) ?? {
        name: area.name, tiles: new Set<string>(),
        currentTiles: false, enclosed: false,
        x: c.x, z: c.z, tile: tile.areaId,
      };
      agg.tiles.add(tile.areaId);
      if ((tile.version ?? 0) >= 28) agg.currentTiles = true;
      if (barrierMidpoints.some((m) =>
          polygonDist(m.x, m.z, area.pts) < 15)) {
        agg.enclosed = true;
      }
      parks.set(area.name, agg);
    }
  }
  const walled = new Set(reference.walledParks);
  let enclosedByMapped = 0;
  let noEnclosureCurrent = 0;
  let onlyPreBarrier = 0;
  for (const park of parks.values()) {
    if (walled.has(park.name)) continue;
    if (park.enclosed) { enclosedByMapped++; continue; }
    if (!park.currentTiles) { onlyPreBarrier++; continue; }
    noEnclosureCurrent++;
    pushFlag({
      id: `park_no_enclosure:${normalizeVenueName(park.name)}`,
      rule: "park_without_enclosure", severity: "medium",
      name: park.name, placeId: null, kind: "park",
      archetype: null,
      expected: "mapped barrier/gates or verified open edge",
      x: park.x, z: park.z, tile: park.tile,
      detail: "named park in current (v28+) tiles with no " +
        "mapped barrier on its boundary and no documented " +
        "perimeter wall; either OSM barrier coverage is " +
        "missing or the park truly opens to the street",
      reasons: [],
    });
  }

  // --- Unmapped categories (clusters) --------------------------------------
  const unmappedKinds = [...kindCounts.entries()]
    .filter(([kind, entry]) =>
      ENTERABLE_KINDS.has(kind) &&
      archetypeForKind(kind) == null &&
      !DEDICATED_ROOM_KINDS.has(kind) &&
      entry.generic >= Math.max(5, entry.count * 0.6))
    .map(([kind, entry]) => ({
      kind, count: entry.count, generic: entry.generic,
    }))
    .sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind));
  for (const entry of unmappedKinds) {
    if (entry.count < 10) continue;
    pushFlag({
      id: `unmapped_category:${entry.kind}`,
      rule: "unmapped_category", severity: "medium",
      name: `${entry.kind} (${entry.count} places)`,
      placeId: null, kind: entry.kind, archetype: "generic",
      expected: "archetype or dedicated room",
      x: null, z: null, tile: null,
      extraScore: Math.min(40, Math.round(entry.count / 25)),
      detail: `${entry.generic} of ${entry.count} places of ` +
        `kind ${entry.kind} resolve to the generic room; the ` +
        "category has no archetype and no dedicated room",
      reasons: [],
    });
  }

  // --- Player reports, folded in -------------------------------------------
  const reportGroups = new Map<string, StoredPlaceReport[]>();
  for (const report of reports) {
    const key = `${report.placeId}:${report.category}`;
    const list = reportGroups.get(key) ?? [];
    list.push(report);
    reportGroups.set(key, list);
  }
  for (const [key, group] of reportGroups) {
    const latest = group[group.length - 1] as StoredPlaceReport;
    // Report lifecycle: a wrong_kind report whose place now
    // resolves to a different archetype than the one reported
    // has been addressed by the pipeline (the Marriott Marquis
    // theatre report, owner-verified fixed as hotel_lobby) —
    // it stays on the worklist as a medium record, not a high
    // open flag forever. A report whose place still resolves
    // as reported, or is not in the stored tiles to check,
    // stays high.
    const numericId = Number(
      latest.placeId.replace(/^place:/, ""));
    const currentArchetype = Number.isFinite(numericId)
      ? resolvedByPlaceId.get(numericId) : undefined;
    const addressed = latest.category === "wrong_kind" &&
      currentArchetype != null &&
      currentArchetype !== latest.archetype;
    pushFlag({
      id: `player_report:${key}`,
      rule: "player_report",
      severity: addressed ? "medium" : "high",
      name: latest.placeName, placeId: latest.placeId,
      kind: latest.kind, archetype: latest.archetype,
      expected: "player-verified place",
      x: latest.placeX ?? latest.playerX,
      z: latest.placeZ ?? latest.playerZ,
      tile: null,
      extraScore: 30 + Math.min(45, (group.length - 1) * 15),
      detail: `${group.length} player report(s), category ` +
        `${latest.category}` +
        (latest.note ? `: "${latest.note}"` : "") +
        (addressed
          ? `; addressed since: reported as ${latest.archetype},` +
            ` now resolves ${currentArchetype}`
          : ""),
      reasons: latest.reasons,
    });
  }

  flags.sort((a, b) => b.score - a.score ||
    a.rule.localeCompare(b.rule) || a.name.localeCompare(b.name));
  const flagCountMap = new Map<string,
    { rule: string; severity: AuditSeverity; count: number }>();
  for (const flag of flags) {
    const key = `${flag.rule}:${flag.severity}`;
    const entry = flagCountMap.get(key) ??
      { rule: flag.rule, severity: flag.severity, count: 0 };
    entry.count++;
    flagCountMap.set(key, entry);
  }
  const sortedCounts = (map: Map<string, number>) =>
    [...map.entries()].map(([key, count]) => ({ key, count }))
      .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));

  return {
    tiles: realTiles.length,
    tileVersions: [...versionCounts.entries()]
      .map(([version, count]) => ({ version, count }))
      .sort((a, b) => a.version.localeCompare(b.version)),
    legacySnapshots,
    places,
    duplicatePlaceRows,
    buildings,
    areas,
    barriers,
    entrances,
    coverage: {
      byStage: sortedCounts(stageCounts),
      byConfidence: sortedCounts(confidenceCounts),
      lowConfidenceShare: places ? lowConfidence / places : 0,
      enterablePlaces,
      enterableLowConfidenceShare: enterablePlaces
        ? enterableLow / enterablePlaces : 0,
      byArchetype: sortedCounts(archetypeCounts),
      bySource: sortedCounts(sourceCounts),
      distinctKinds: kindCounts.size,
      unmappedKinds: unmappedKinds.slice(0, 30),
    },
    flags,
    flagCounts: [...flagCountMap.values()]
      .sort((a, b) => b.count - a.count ||
        a.rule.localeCompare(b.rule)),
    highSeverity: flags.filter((f) => f.severity === "high").length,
    tier1: {
      sheets: sheetSlugs.length,
      wishes: wishCanonical.size,
      wishesWithSheet,
      foundInTiles: tier1Found,
      missingSheetFiles,
    },
    parks: {
      namedParks: parks.size,
      walled: [...walled].filter((name) => parks.has(name)),
      enclosedByMappedBarriers: enclosedByMapped,
      noEnclosureInCurrentTiles: noEnclosureCurrent,
      onlyInPreBarrierTiles: onlyPreBarrier,
    },
    reports: { total: reports.length, places: reportGroups.size },
  };
}

// --- Worklist + baseline ---------------------------------------------------

function csvCell(value: string | number | null | undefined): string {
  const text = value == null ? "" : String(value);
  return /[",\n\r]/.test(text)
    ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Ranked worklist CSV: one row per flag, highest score first. */
export function auditWorklistCsv(report: CityAuditReport): string {
  const header = [
    "rank", "score", "severity", "rule", "name", "place_id",
    "kind", "archetype", "expected", "neighborhood", "borough",
    "x", "z", "tile", "detail", "reasons",
  ];
  const lines = [header.join(",")];
  report.flags.forEach((flag, i) => {
    lines.push([
      i + 1, flag.score, flag.severity, flag.rule, flag.name,
      flag.placeId, flag.kind, flag.archetype, flag.expected,
      flag.neighborhood, flag.borough,
      flag.x == null ? null : Math.round(flag.x),
      flag.z == null ? null : Math.round(flag.z),
      flag.tile, flag.detail, flag.reasons.join(" | "),
    ].map(csvCell).join(","));
  });
  return lines.join("\n") + "\n";
}

export interface AuditBaseline {
  generatedOn: string;
  /** High-severity counts per corpus; the gate is that neither
   * may go up. Updating the baseline is a reviewed act
   * (tools/audit-city.ts --write-baseline), never automatic. */
  storedTiles: { tiles: number; places: number;
    highSeverity: number } | null;
  overture: { places: number; highSeverity: number } | null;
}

export function checkAuditBaseline(
  current: AuditBaseline, baseline: AuditBaseline,
): { ok: boolean; messages: string[] } {
  const messages: string[] = [];
  let ok = true;
  const compare = (
    label: string,
    now: { highSeverity: number } | null,
    before: { highSeverity: number } | null,
  ) => {
    if (!now) {
      messages.push(`${label}: corpus not swept this run; ` +
        "gate not applied");
      return;
    }
    if (!before) {
      messages.push(`${label}: no baseline recorded; ` +
        `high-severity ${now.highSeverity} unbaselined`);
      ok = false;
      return;
    }
    if (now.highSeverity > before.highSeverity) {
      ok = false;
      messages.push(`${label}: high-severity flags rose ` +
        `${before.highSeverity} -> ${now.highSeverity}; ` +
        "the count may only go down (fix flags, or update " +
        "the baseline in a reviewed change)");
    } else {
      messages.push(`${label}: high-severity ` +
        `${before.highSeverity} -> ${now.highSeverity} (gate ok)`);
    }
  };
  compare("stored tiles", current.storedTiles, baseline.storedTiles);
  compare("overture extract", current.overture, baseline.overture);
  return { ok, messages };
}

/** Markdown summary for docs/AUDIT_REPORT.md. The full ranked
 * list lives in the CSV/JSON worklist; this is the readable
 * summary plus the top of the list. */
export function cityAuditMarkdown(
  report: CityAuditReport,
  meta: { generatedOn: string; overtureSummary?: string },
): string {
  const pct = (share: number) => `${(share * 100).toFixed(1)}%`;
  const lines: string[] = [
    "# Citywide audit",
    "",
    `Generated ${meta.generatedOn} offline by ` +
      "`bun tools/audit-city.ts --write` (pure logic in " +
      "`server/src/cityAudit.ts`, no network). Stored tiles " +
      "swept: " + `${report.tiles.toLocaleString()} ` +
      `(${report.tileVersions
        .map((v) => `${v.version} ${v.count}`).join(", ")}), ` +
      `${report.places.toLocaleString()} places, ` +
      `${report.buildings.toLocaleString()} buildings, ` +
      `${report.barriers.toLocaleString()} barrier runs, ` +
      `${report.entrances.toLocaleString()} mapped entrances. ` +
      "Stored tiles are the tiles players have visited, at " +
      "the recipe version each was pulled with; older tiles " +
      "re-pull on approach, so this is a census of the store, " +
      "not a claim about the whole live city. The offline " +
      "sweep has no live DOHMH grade, so restaurant tiers are " +
      "judged without it (the game may know more at the door).",
    "",
  ];
  if (report.legacySnapshots.length) {
    lines.push(
      `Legacy snapshots excluded from the sweep: ` +
        `${report.legacySnapshots.join(", ")} ` +
        "(pre-grid store; its places duplicate tile:0,0). " +
        `Duplicate place rows across tiles: ` +
        `${report.duplicatePlaceRows}.`,
      "",
    );
  }
  lines.push(
    "## Coverage",
    "",
    "| Resolution stage | Places |",
    "|---|---:|",
    ...report.coverage.byStage.map(
      (e) => `| ${e.key} | ${e.count.toLocaleString()} |`),
    "",
    "| Confidence | Places |",
    "|---|---:|",
    ...report.coverage.byConfidence.map(
      (e) => `| ${e.key} | ${e.count.toLocaleString()} |`),
    "",
    `Low-confidence category defaults: ` +
      `${pct(report.coverage.lowConfidenceShare)} of all places, ` +
      `${pct(report.coverage.enterableLowConfidenceShare)} of ` +
      `${report.coverage.enterablePlaces.toLocaleString()} ` +
      "enterable places. A low-confidence default is labelled " +
      "generic in game, never dressed as knowledge.",
    "",
    "Sources that decided or corroborated (a place can carry " +
      "several): " +
      report.coverage.bySource
        .map((e) => `${e.key} ${e.count.toLocaleString()}`)
        .join(" · ") + ".",
    "",
    `Distinct place kinds: ${report.coverage.distinctKinds}. ` +
      "Archetypes: " +
      report.coverage.byArchetype
        .map((e) => `${e.key} ${e.count.toLocaleString()}`)
        .join(" · ") + ".",
    "",
    "### Unmapped categories (no archetype, no dedicated room)",
    "",
    ...(report.coverage.unmappedKinds.length
      ? [
          "| Kind | Places | Generic |",
          "|---|---:|---:|",
          ...report.coverage.unmappedKinds.map((e) =>
            `| ${e.kind} | ${e.count.toLocaleString()} | ` +
            `${e.generic.toLocaleString()} |`),
        ]
      : ["None: every enterable category in the stored tiles " +
          "has an archetype or a dedicated room."]),
    "",
    "## Consistency flags",
    "",
    `${report.flags.length.toLocaleString()} flags, ` +
      `${report.highSeverity.toLocaleString()} high severity. ` +
      "Ranked by severity plus foot-traffic proxies (transit " +
      "proximity, tile place density, landmark presence, " +
      "building height, player reports) in " +
      "`docs/audit-worklist.csv` / `.json`. The high-severity " +
      "count is baselined in `docs/audit-baseline.json` and " +
      "may only go down (`bun tools/audit-city.ts --check`).",
    "",
    "| Rule | Severity | Flags |",
    "|---|---|---:|",
    ...report.flagCounts.map((e) =>
      `| ${e.rule} | ${e.severity} | ${e.count.toLocaleString()} |`),
    "",
    "### Top of the worklist",
    "",
    "| # | Score | Rule | Place | Neighborhood | Detail |",
    "|---:|---:|---|---|---|---|",
    ...report.flags.slice(0, 50).map((flag, i) =>
      `| ${i + 1} | ${flag.score} | ${flag.rule} | ` +
      `${flag.name.replace(/\|/g, "/")} | ${flag.neighborhood} | ` +
      `${flag.detail.replace(/\|/g, "/")} |`),
    "",
    "## Tier 1 landmarks",
    "",
    `${report.tier1.sheets} reference sheets; ` +
      `${report.tier1.wishesWithSheet} of ` +
      `${report.tier1.wishes} landmark-hunt places have one; ` +
      `${report.tier1.foundInTiles} sheet landmarks found in ` +
      "the stored tiles swept" +
      (report.tier1.missingSheetFiles.length
        ? `; missing sheet files: ` +
          report.tier1.missingSheetFiles.join(", ")
        : "") + ".",
    "",
    "## Parks",
    "",
    `${report.parks.namedParks.toLocaleString()} named parks in ` +
      `stored tiles; documented walled parks present: ` +
      `${report.parks.walled.join(", ") || "none"}; ` +
      `${report.parks.enclosedByMappedBarriers} enclosed by ` +
      "mapped barriers; " +
      `${report.parks.noEnclosureInCurrentTiles} in current ` +
      "(v28+) tiles with no enclosure evidence (flagged); " +
      `${report.parks.onlyInPreBarrierTiles} seen only in ` +
      "pre-barrier tiles, where absence of barriers is a " +
      "recipe artifact, not a park fact (not flagged).",
    "",
    "## Player reports",
    "",
    report.reports.total
      ? `${report.reports.total} report(s) over ` +
        `${report.reports.places} place/category group(s), ` +
        "folded into the worklist as `player_report` flags " +
        "(high while open; medium once the place resolves " +
        "differently than reported)."
      : "No player reports stored yet. The in-game " +
        "\"Report a problem with this place\" action (pause " +
        "sheet, near or inside a venue) feeds this section.",
    "",
  );
  if (meta.overtureSummary) {
    lines.push(meta.overtureSummary, "");
  }
  return lines.join("\n");
}
