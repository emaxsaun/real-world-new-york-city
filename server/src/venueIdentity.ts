// Canonical venue identity (accuracy Phase 2, 2026-12-26).
//
// Phase 0 proved the systemic failure: identity evidence existed
// (brand, subtype, Overture kind) but never reached the room
// builder, so known places defaulted to a generic version of
// their category. Phase 1 seeded brand/comedy resolution; this
// module is the full pipeline, pure and tested, shared by the
// server (tile enrichment matching) and the client (room choice):
//
//   1. curated overrides (venueData.ts) — win over everything
//   2. brand dictionary — brand:wikidata, then brand, then name;
//      caps tier at the chain's known ceiling
//   3. structured open data — OSM tags, Overture categories,
//      DOHMH cuisine/grade, NY SLA liquor-license class, DCWP
//      legally operating businesses, PLUTO land use/class,
//      Wikidata instance-of — merged only above an explicit match
//      score; weak links are discarded and the discard is logged
//      in reasons[]
//   4. name/keyword heuristics — fallback, not primary
//   5. category default — archetype generic, confidence low,
//      shown as generic
//
// Every resolved venue carries { archetype, tier, sources[],
// confidence, reasons[] } so any decision can be explained after
// the fact. Nothing here touches the DOM, Three.js or the network.

import {
  CURATED_VENUE_OVERRIDES, KNOWN_CHAINS,
  type ChainIdentity, type CuratedVenueOverride, type TierCeiling,
  type VenueArchetype, type VenueConfidence, type VenueTier,
} from "./venueData";
import {
  detectRestaurantFormat, RESTAURANT_FORMAT_ARCHETYPES,
} from "./restaurantFormats";

export {
  CURATED_VENUE_OVERRIDES, KNOWN_CHAINS,
  type ChainIdentity, type CuratedVenueOverride, type TierCeiling,
  type VenueArchetype, type VenueConfidence, type VenueTier,
};
export {
  detectRestaurantFormat, RESTAURANT_FORMAT_ARCHETYPES,
  type RestaurantFormatInput, type RestaurantFormatMatch,
} from "./restaurantFormats";
export {
  classifyVenueSport, venueExteriorRecipe, venueSportMismatch,
  type VenueSport, type VenueSportInput, type VenueExteriorRecipe,
} from "./venueSport";

export type VenueResolutionStage =
  | "curated" | "brand" | "structured" | "heuristic" | "default";

export interface VenueEvidence {
  /** Source label, e.g. "OSM", "Overture Places", "DOHMH",
   * "NY SLA liquor licenses", "DCWP legally operating businesses",
   * "PLUTO", "Wikidata". */
  source: string;
  /** Match score 0..1 from scoreVenueMatch; structured evidence
   * below MIN_MATCH_SCORE is discarded, never merged. */
  matchScore: number;
  kind?: string | null;
  subtype?: string | null;
  archetype?: VenueArchetype | null;
  tier?: VenueTier | null;
  /** Human-readable evidence, carried into reasons[]. */
  detail: string;
  /** Name similarity component, when scored; a same-address
   * record for a different tenant must not merge on address. */
  nameSimilarity?: number;
  bblExact?: boolean;
}

export interface VenueInput {
  id?: number | null;
  name: string;
  address?: string | null;
  bbl?: string | null;
  kind: string;
  sub?: string | null;
  brand?: string | null;
  brandWikidata?: string | null;
  traits?: readonly string[] | null;
  x?: number;
  z?: number;
  /** Structured evidence already matched by the caller (DOHMH
   * grade near the player, tile-enriched SLA/DCWP traits are read
   * from traits automatically). */
  evidence?: readonly VenueEvidence[];
  /** Legacy Phase 1 field: Overture kind carried in traits. */
  overtureKind?: string | null;
}

export interface CanonicalVenue {
  id: number | null;
  name: string;
  address: string | null;
  bbl: string | null;
  /** Legacy room kind for the interior builder. */
  kind: string;
  subtype: string | null;
  archetype: VenueArchetype;
  tier: VenueTier;
  tierCeiling: TierCeiling | null;
  sources: string[];
  confidence: VenueConfidence;
  reasons: string[];
  stage: VenueResolutionStage;
  chain: ChainIdentity | null;
  override: CuratedVenueOverride | null;
  /** Interior template id (client/src/interiorArchetypes.ts). */
  templateId: string;
}

/** Minimum score for a structured record to merge into a venue.
 * A wrong link is worse than none: below this, the record is
 * logged in reasons[] and discarded. */
export const MIN_MATCH_SCORE = 0.62;

export function normalizeVenueName(value: string): string {
  return value.toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[’‘]/g, "'")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9' ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STREET_WORDS: Record<string, string> = {
  st: "street", ave: "avenue", av: "avenue", blvd: "boulevard",
  rd: "road", dr: "drive", pl: "place", sq: "square",
  ln: "lane", ct: "court", hwy: "highway", pkwy: "parkway",
  n: "north", s: "south", e: "east", w: "west",
};

export function normalizeVenueAddress(value: string): string {
  return normalizeVenueName(value)
    .split(" ")
    .map((t) => STREET_WORDS[t] ?? t)
    .join(" ");
}

function tokens(value: string): Set<string> {
  return new Set(normalizeVenueName(value).split(" ").filter(Boolean));
}

/** 0..1 name similarity: exact, containment, then token overlap. */
export function nameSimilarity(a: string, b: string): number {
  const na = normalizeVenueName(a), nb = normalizeVenueName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.startsWith(`${nb} `) || nb.startsWith(`${na} `)) return 0.9;
  const ta = tokens(a), tb = tokens(b);
  const shared = [...ta].filter((t) => tb.has(t)).length;
  if (!shared) return 0;
  return shared / Math.max(ta.size, tb.size);
}

/** 0..1 address similarity: house number plus street tokens. */
export function addressSimilarity(a: string, b: string): number {
  const na = normalizeVenueAddress(a), nb = normalizeVenueAddress(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const house = (s: string) => s.match(/^\d+[a-z]?(?:-\d+)?/)?.[0] ?? null;
  const ha = house(na), hb = house(nb);
  const ta = new Set(na.split(" ").filter((t) => t && t !== ha));
  const tb = new Set(nb.split(" ").filter((t) => t && t !== hb));
  const shared = [...ta].filter((t) => tb.has(t)).length;
  const street = shared / Math.max(1, Math.max(ta.size, tb.size));
  if (ha && hb) return ha === hb ? 0.45 + 0.55 * street : 0.25 * street;
  return 0.7 * street;
}

export interface VenueMatchCandidate {
  name?: string | null;
  address?: string | null;
  bbl?: string | null;
  x?: number;
  z?: number;
}

export interface VenueMatchScore {
  score: number;
  accepted: boolean;
  nameSimilarity: number;
  addressSimilarity: number;
  bblExact: boolean;
  distanceM: number | null;
  reasons: string[];
}

/** Explicit match scoring for merging a structured record into a
 * venue. Name is the strongest tenant signal; BBL/address prove
 * the lot, not the tenant, so a same-address record whose name
 * does not resemble the venue is rejected unless it is a
 * lot-level source (PLUTO). Distance only corroborates. */
export function scoreVenueMatch(
  place: VenueMatchCandidate,
  candidate: VenueMatchCandidate,
  opts: { lotLevel?: boolean } = {},
): VenueMatchScore {
  const reasons: string[] = [];
  let score = 0;
  const nameSim = place.name && candidate.name
    ? nameSimilarity(place.name, candidate.name) : 0;
  if (nameSim > 0) {
    score += 0.55 * nameSim;
    reasons.push(`name similarity ${nameSim.toFixed(2)}`);
  }
  const addrSim = place.address && candidate.address
    ? addressSimilarity(place.address, candidate.address) : 0;
  if (addrSim > 0) {
    score += 0.25 * addrSim;
    reasons.push(`address similarity ${addrSim.toFixed(2)}`);
  }
  const bblExact = !!place.bbl && !!candidate.bbl &&
    place.bbl.replace(/\D/g, "").slice(0, 10) ===
      candidate.bbl.replace(/\D/g, "").slice(0, 10);
  if (bblExact) {
    score += 0.25;
    reasons.push("BBL exact");
  } else if (place.bbl && candidate.bbl) {
    score -= 0.15;
    reasons.push("BBL differs");
  }
  let distanceM: number | null = null;
  if (place.x != null && place.z != null &&
      candidate.x != null && candidate.z != null) {
    distanceM = Math.hypot(place.x - candidate.x, place.z - candidate.z);
    const near = distanceM <= 25 ? 0.15
      : distanceM <= 75 ? 0.1
      : distanceM <= 150 ? 0.04
      : distanceM > 300 ? -0.2 : 0;
    score += near;
    reasons.push(`distance ${Math.round(distanceM)} m`);
  }
  score = Math.max(0, Math.min(1, score));
  const tenantProof = nameSim >= 0.35 || bblExact && nameSim >= 0.2 ||
    (opts.lotLevel === true && (bblExact || addrSim >= 0.8));
  const accepted = score >= MIN_MATCH_SCORE && tenantProof;
  if (!accepted) {
    reasons.push(score < MIN_MATCH_SCORE
      ? `below minimum match score ${MIN_MATCH_SCORE}`
      : "no tenant proof (name does not resemble the venue)");
  }
  return { score, accepted, nameSimilarity: nameSim,
    addressSimilarity: addrSim, bblExact, distanceM, reasons };
}

// --- Stage 1: curated overrides -------------------------------------------

const OVERRIDE_BY_ID = new Map<number, CuratedVenueOverride>(
  CURATED_VENUE_OVERRIDES.filter((o) => o.id != null)
    .map((o) => [o.id as number, o]),
);
const OVERRIDES_BY_NAME = new Map<string, CuratedVenueOverride[]>();
for (const override of CURATED_VENUE_OVERRIDES) {
  const key = normalizeVenueName(override.name);
  const list = OVERRIDES_BY_NAME.get(key);
  if (list) list.push(override); else OVERRIDES_BY_NAME.set(key, [override]);
}

export function matchCuratedOverride(input: {
  id?: number | null; name: string; address?: string | null;
}): CuratedVenueOverride | null {
  if (input.id != null) {
    const byId = OVERRIDE_BY_ID.get(input.id);
    if (byId) return byId;
  }
  const name = normalizeVenueName(input.name);
  for (const override of OVERRIDES_BY_NAME.get(name) ?? []) {
    if (!override.address) return override;
    if (!input.address) continue;
    // Name+address: the address must corroborate, so a same-named
    // venue across town never inherits the curated identity.
    if (addressSimilarity(input.address, override.address) >= 0.55 ||
        normalizeVenueAddress(input.address)
          .includes(normalizeVenueAddress(override.address))) {
      return override;
    }
  }
  return null;
}

// --- Stage 2: brand dictionary ---------------------------------------------

const CHAIN_BY_NORMALIZED = new Map<string, ChainIdentity>();
const CHAIN_BY_WIKIDATA = new Map<string, ChainIdentity>();
for (const c of KNOWN_CHAINS) {
  CHAIN_BY_NORMALIZED.set(normalizeVenueName(c.name), c);
  for (const alias of c.aliases ?? []) {
    CHAIN_BY_NORMALIZED.set(normalizeVenueName(alias), c);
  }
  if (c.brandWikidata) CHAIN_BY_WIKIDATA.set(c.brandWikidata, c);
}

const PREFIX_DISTINCTIVE = new Set([
  "bw3", "ihop", "panera", "kfc", "dunkin", "cvs", "costco", "ikea",
  "ulta", "drybar", "amc", "macy's", "lowe's",
]);

// Prefix keys indexed by first token: tile-load normalization runs
// this for every place, so it must not scan the whole dictionary.
const CHAIN_PREFIX_BY_FIRST_TOKEN = new Map<string, [string, ChainIdentity][]>();
for (const [key, identity] of CHAIN_BY_NORMALIZED) {
  const distinctive = key.includes(" ") || key.length >= 7 ||
    PREFIX_DISTINCTIVE.has(key);
  if (!distinctive) continue;
  const first = key.split(" ")[0] ?? key;
  const list = CHAIN_PREFIX_BY_FIRST_TOKEN.get(first);
  if (list) list.push([key, identity]);
  else CHAIN_PREFIX_BY_FIRST_TOKEN.set(first, [[key, identity]]);
}

/** Match a place to a known chain: brand:wikidata first (the
 * strongest brand signal OSM carries), then brand, then name. A
 * name match must be the whole name or a word-boundary prefix of
 * a distinctive (multiword or long) chain name — "Buffalo Wild
 * Wings GO", "McDonald's - Times Square" — never a substring of
 * some other business, and never a short common word ("Target
 * Practice" is not the department store). */
export function matchChain(
  name: string,
  brand?: string | null,
  brandWikidata?: string | null,
): ChainIdentity | null {
  if (brandWikidata) {
    const byQid = CHAIN_BY_WIKIDATA.get(brandWikidata.trim());
    if (byQid) return byQid;
  }
  for (const candidate of [brand ?? "", name]) {
    const normalized = normalizeVenueName(candidate);
    if (!normalized) continue;
    const exact = CHAIN_BY_NORMALIZED.get(normalized);
    if (exact) return exact;
    const firstToken = normalized.split(" ")[0] ?? normalized;
    for (const [key, identity] of
        CHAIN_PREFIX_BY_FIRST_TOKEN.get(firstToken) ?? []) {
      if (normalized.startsWith(`${key} `) ||
          normalized.startsWith(`${key}'s `)) {
        return identity;
      }
    }
  }
  return null;
}

// --- Stage 3: structured evidence ------------------------------------------

const ARCHETYPE_FOR_KIND: Record<string, VenueArchetype> = {
  theatre: "theatre", theater: "theatre", concert_hall: "concert_hall",
  music_venue: "music_venue", comedy_club: "comedy_club",
  karaoke: "karaoke_bar", karaoke_box: "karaoke_bar",
  cinema: "cinema",
  museum: "museum_gallery", gallery: "museum_gallery",
  aquarium: "museum_gallery", zoo: "museum_gallery",
  hotel: "hotel_lobby", hostel: "hotel_lobby", guest_house: "hotel_lobby",
  fitness_centre: "gym", sports_centre: "gym", gym: "gym",
  hairdresser: "barber_salon", beauty_salon: "barber_salon",
  nail_salon: "barber_salon", beauty: "barber_salon",
  books: "bookstore", bookshop: "bookstore", library: "bookstore",
  department_store: "department_store", mall: "department_store",
  pharmacy: "pharmacy", chemist: "pharmacy",
  supermarket: "supermarket", convenience: "convenience",
  bar: "bar", pub: "bar", nightclub: "bar",
  stadium: "arena", arena: "arena",
  cafe: "cafe", fast_food: "fast_food", food_court: "food_hall",
  // Houses of worship arrive under every building value OSM
  // uses (building=synagogue shipped kind "synagogue", which no
  // room claimed, so the generic CHECKOUT room did — owner
  // spot-check, 2026-12-26). All of them are the worship room.
  place_of_worship: "worship", church: "worship",
  chapel: "worship", mosque: "worship", synagogue: "worship",
  temple: "worship", cathedral: "worship",
  mobile_phone: "phone_store",
  cosmetics: "cosmetics_store", perfumery: "cosmetics_store",
  copyshop: "print_shop", copy_shop: "print_shop",
  print_shop: "print_shop", printing: "print_shop",
  // The last unmapped enterable categories (audit, 2026-12-27):
  // 205 ice_cream and 55 confectionery places resolved generic
  // even though the builder already gave them counter rooms.
  ice_cream: "ice_cream_shop", confectionery: "candy_shop",
  chocolate: "candy_shop",
};

/** Kinds whose own record already names the room, archetype or
 * not: a bank, a school, a hospital. Lot/license evidence for a
 * co-tenant (the hotel over the bank, the theatre in the hotel)
 * must never re-room them (the 146 high-severity audit class). */
export const DEDICATED_ROOM_KINDS: ReadonlySet<string> = new Set([
  "bank", "school", "college", "university", "kindergarten",
  "hospital", "clinic", "doctors", "dentist", "police",
  "fire_station", "courthouse", "townhall", "post_office",
  "community_centre", "social_facility", "embassy",
  "public_building", "veterinary", "laundry", "office",
  "parking_garage", "warehouse", "construction",
  // Specific rooms a co-tenant's evidence must not re-room
  // either: the museum in the old synagogue building, the
  // hotel over the theatre, the gym under the church.
  "museum", "gallery", "theatre", "cinema", "library",
  "fitness_centre", "sports_centre", "stadium", "arena",
  "hotel", "hostel", "place_of_worship", "church", "chapel",
  "mosque", "synagogue", "temple", "cathedral",
  "karaoke", "karaoke_box", "ice_cream", "confectionery",
]);

/** Evidence that describes the lot or a license at the address,
 * not necessarily this tenant: PLUTO building class, an SLA
 * liquor license (the Marquis Theatre's bar license inside the
 * Marriott Marquis), a DCWP business license. It corroborates;
 * it decides only when tenant-identity evidence is silent. */
const LOT_LEVEL_SOURCES: ReadonlySet<string> = new Set([
  "PLUTO", "NY SLA liquor licenses",
  "DCWP legally operating businesses",
]);

export function archetypeForKind(kind: string): VenueArchetype | null {
  return ARCHETYPE_FOR_KIND[kind.toLowerCase()] ?? null;
}

const LEGACY_KIND_FOR_ARCHETYPE: Record<VenueArchetype, string> = {
  sports_bar: "restaurant", comedy_club: "comedy_club",
  casual_dining: "restaurant", fast_food: "fast_food", cafe: "cafe",
  bar: "bar", karaoke_bar: "bar", music_venue: "nightclub",
  theatre: "theatre", concert_hall: "theatre", cinema: "cinema",
  museum_gallery: "museum", hotel_lobby: "hotel",
  gym: "fitness_centre", barber_salon: "hairdresser",
  bookstore: "books", department_store: "department_store",
  pharmacy: "pharmacy", supermarket: "supermarket",
  convenience: "convenience", retail: "shop", arena: "stadium",
  generic: "shop",
  korean_bbq: "restaurant", japanese_bbq: "restaurant",
  hot_pot: "restaurant", teppanyaki: "restaurant",
  dim_sum: "restaurant", buffet: "restaurant",
  conveyor_sushi: "restaurant", sushi_bar: "restaurant",
  ramen_counter: "restaurant", american_bbq: "restaurant",
  diner: "restaurant",
  taqueria: "restaurant", steakhouse: "restaurant",
  fried_chicken: "restaurant", poke_counter: "restaurant",
  izakaya: "restaurant", food_hall: "food_court",
  seafood_boil: "restaurant", skewer_grill: "restaurant",
  churrascaria: "restaurant", fondue: "restaurant",
  worship: "place_of_worship", phone_store: "mobile_phone",
  cosmetics_store: "cosmetics", print_shop: "copyshop",
  ice_cream_shop: "ice_cream", candy_shop: "confectionery",
  korean_dining: "restaurant",
};

export function legacyKindForArchetype(archetype: VenueArchetype): string {
  return LEGACY_KIND_FOR_ARCHETYPE[archetype];
}

const TIER_FOR_ARCHETYPE: Record<VenueArchetype, VenueTier> = {
  sports_bar: "bar", comedy_club: "bar", casual_dining: "casual",
  fast_food: "fast", cafe: "cafe", bar: "bar", karaoke_bar: "bar",
  music_venue: "bar", theatre: "standard", concert_hall: "standard",
  cinema: "standard", museum_gallery: "standard",
  hotel_lobby: "standard", gym: "standard", barber_salon: "standard",
  bookstore: "standard", department_store: "standard",
  pharmacy: "standard", supermarket: "standard",
  convenience: "standard", retail: "standard", arena: "standard",
  generic: "generic",
  korean_bbq: "casual", japanese_bbq: "casual", hot_pot: "casual",
  teppanyaki: "casual", dim_sum: "casual", buffet: "casual",
  conveyor_sushi: "casual", sushi_bar: "casual",
  ramen_counter: "casual", american_bbq: "casual", diner: "casual",
  // Audit-cluster formats: a steakhouse/churrascaria/fondue may
  // legitimately be upscale, an izakaya is a bar-format room, a
  // poke counter is takeout — none is capped into casual dining.
  taqueria: "casual", steakhouse: "upscale",
  fried_chicken: "casual", poke_counter: "takeout",
  izakaya: "bar", food_hall: "casual", seafood_boil: "casual",
  skewer_grill: "casual", churrascaria: "upscale", fondue: "upscale",
  worship: "standard", phone_store: "standard",
  cosmetics_store: "standard", print_shop: "standard",
  ice_cream_shop: "takeout", candy_shop: "takeout",
  korean_dining: "casual",
};

/** NY SLA license description/class -> archetype. The license
 * class distinguishes tavern/restaurant/club/hotel/theatre in a
 * way OSM kind often does not. */
export function archetypeForSlaLicense(
  description: string, licenseClass?: string | null,
): { archetype: VenueArchetype; subtype: string } | null {
  const d = description.toLowerCase();
  if (/legitimate theat/.test(d)) return { archetype: "theatre", subtype: "legitimate theatre" };
  if (/cabaret/.test(d)) return { archetype: "music_venue", subtype: "cabaret" };
  if (/hotel/.test(d)) return { archetype: "hotel_lobby", subtype: "hotel" };
  if (/liquor store|wine store/.test(d)) return { archetype: "retail", subtype: "liquor store" };
  if (/drug store/.test(d)) return { archetype: "pharmacy", subtype: "drug store" };
  if (/grocery/.test(d)) return { archetype: "supermarket", subtype: "grocery store" };
  if (/club/.test(d)) return { archetype: "bar", subtype: "club" };
  if (/additional bar|tavern/.test(d)) return { archetype: "bar", subtype: "bar" };
  if (/restaurant|food & beverage|food and beverage|catering/.test(d)) {
    return { archetype: "casual_dining", subtype: "licensed restaurant" };
  }
  if (licenseClass === "0373") return { archetype: "theatre", subtype: "legitimate theatre" };
  if (licenseClass === "0417") return { archetype: "music_venue", subtype: "cabaret" };
  return null;
}

/** DCWP business category -> archetype. DCWP licenses regulated
 * businesses only, so coverage is partial by design; where it
 * answers, the category is the city's own word for the business. */
export function archetypeForDcwpCategory(
  category: string,
): { archetype: VenueArchetype; subtype: string; kind: string } | null {
  const c = category.toLowerCase();
  if (/hotel/.test(c)) return { archetype: "hotel_lobby", subtype: "hotel", kind: "hotel" };
  if (/electronics/.test(c)) return { archetype: "retail", subtype: "electronics store", kind: "electronics" };
  if (/laundr/.test(c)) return { archetype: "retail", subtype: "laundry", kind: "laundry" };
  if (/garage|parking/.test(c)) return { archetype: "retail", subtype: "parking garage", kind: "parking_garage" };
  if (/newsstand|tobacco|electronic cigarette/.test(c)) {
    return { archetype: "convenience", subtype: category.toLowerCase(), kind: "convenience" };
  }
  if (/pawnbroker|secondhand/.test(c)) return { archetype: "retail", subtype: category.toLowerCase(), kind: "variety_store" };
  if (/car wash/.test(c)) return { archetype: "retail", subtype: "car wash", kind: "car_repair" };
  if (/storage/.test(c)) return { archetype: "retail", subtype: "self-storage", kind: "office" };
  return null;
}

/** PLUTO building class / land use -> corroborating archetype.
 * Lot-level evidence: it describes the building, not the tenant,
 * so only classes that name a venue type speak (J theatre,
 * H hotel); everything else is a source/reason, not a verdict. */
export function archetypeForPluto(
  buildingClass?: string | null, landUse?: string | null,
): { archetype: VenueArchetype; subtype: string } | null {
  const cls = (buildingClass ?? "").toUpperCase();
  if (cls.startsWith("J")) return { archetype: "theatre", subtype: "theatre building (PLUTO class J)" };
  if (cls.startsWith("H")) return { archetype: "hotel_lobby", subtype: "hotel building (PLUTO class H)" };
  if (landUse === "10") return { archetype: "retail", subtype: "parking lot (PLUTO land use 10)" };
  return null;
}

/** Wikidata instance-of labels -> archetype, for notable venues.
 * A nightclub is a nightclub: it must not be promoted to the
 * music-venue room, just as a karaoke bar or concert hall must
 * not be demoted to one (owner retest, 2026-12-26). */
export function archetypeForWikidataInstance(
  labels: readonly string[],
): { archetype: VenueArchetype; subtype: string; kind?: string } | null {
  const joined = labels.join("; ").toLowerCase();
  const rules: [RegExp, VenueArchetype, string, string?][] = [
    [/comedy club/, "comedy_club", "comedy club"],
    [/concert hall/, "concert_hall", "concert hall"],
    [/music venue/, "music_venue", "music venue"],
    [/nightclub/, "bar", "nightclub", "nightclub"],
    [/theatre|theater|opera house/, "theatre", "theatre"],
    [/cinema|movie theater/, "cinema", "cinema"],
    [/museum|gallery/, "museum_gallery", "museum"],
    [/hotel/, "hotel_lobby", "hotel"],
    [/gym|fitness/, "gym", "gym"],
    [/bookstore|bookshop/, "bookstore", "bookstore"],
    [/department store/, "department_store", "department store"],
    [/pharmacy|drugstore/, "pharmacy", "pharmacy"],
    [/sports bar/, "sports_bar", "sports bar"],
    [/karaoke/, "karaoke_bar", "karaoke bar"],
    [/ice cream parlor|ice cream shop|gelateria/,
      "ice_cream_shop", "ice cream shop", "ice_cream"],
    [/candy store|confectionery|chocolate shop/,
      "candy_shop", "candy shop", "confectionery"],
    [/korean restaurant/, "korean_dining", "Korean restaurant"],
    [/synagogue|church|mosque|temple|cathedral|place of worship/,
      "worship", "place of worship", "place_of_worship"],
    [/mobile phone store|cellular/, "phone_store", "phone store",
      "mobile_phone"],
    [/cosmetics/, "cosmetics_store", "cosmetics store", "cosmetics"],
    [/printing|copy shop/, "print_shop", "print shop", "copyshop"],
    [/restaurant/, "casual_dining", "restaurant"],
    [/\bbar\b|pub/, "bar", "bar"],
    [/arena|stadium/, "arena", "arena"],
  ];
  for (const [pattern, archetype, subtype, kind] of rules) {
    if (pattern.test(joined)) return { archetype, subtype, kind };
  }
  return null;
}

function traitValue(traits: readonly string[] | null | undefined, key: string): string | null {
  const hit = (traits ?? []).find((t) => t.startsWith(`${key}:`));
  return hit ? hit.slice(key.length + 1) : null;
}

/** Structured evidence carried in tile traits (server enrichment:
 * Overture, SLA, DCWP, PLUTO, Wikidata) plus the OSM record
 * itself. Match scores were computed at enrichment time and ride
 * in the traits; evidence without a score is the OSM record,
 * which is the venue itself. */
export function venueEvidenceFromTraits(input: VenueInput): VenueEvidence[] {
  const out: VenueEvidence[] = [];
  const traits = input.traits ?? [];
  const score = (key: string, fallback: number) => {
    const raw = Number.parseFloat(traitValue(traits, key) ?? "");
    return Number.isFinite(raw) ? raw : fallback;
  };
  const overtureKind = input.overtureKind ?? traitValue(traits, "overture_kind");
  if (overtureKind) {
    out.push({
      source: "Overture Places",
      matchScore: score("overture_match", 0.8),
      kind: overtureKind,
      subtype: traitValue(traits, "overture_sub"),
      archetype: archetypeForKind(overtureKind),
      detail: `Overture category ${overtureKind}`,
    });
  }
  const slaDescription = traitValue(traits, "sla_description");
  if (slaDescription) {
    const mapped = archetypeForSlaLicense(
      slaDescription, traitValue(traits, "sla_class"));
    out.push({
      source: "NY SLA liquor licenses",
      matchScore: score("sla_match", 0),
      archetype: mapped?.archetype ?? null,
      subtype: mapped?.subtype ?? slaDescription.toLowerCase(),
      detail: `SLA license ${traitValue(traits, "sla_class") ?? ""} ${slaDescription}`.trim(),
    });
  }
  const dcwpCategory = traitValue(traits, "dcwp_category");
  if (dcwpCategory) {
    const mapped = archetypeForDcwpCategory(dcwpCategory);
    out.push({
      source: "DCWP legally operating businesses",
      matchScore: score("dcwp_match", 0),
      kind: mapped?.kind ?? null,
      archetype: mapped?.archetype ?? null,
      subtype: mapped?.subtype ?? dcwpCategory.toLowerCase(),
      detail: `DCWP category ${dcwpCategory}`,
    });
  }
  const plutoClass = traitValue(traits, "pluto_class");
  const plutoLandUse = traitValue(traits, "pluto_landuse");
  if (plutoClass || plutoLandUse) {
    const mapped = archetypeForPluto(plutoClass, plutoLandUse);
    out.push({
      source: "PLUTO",
      matchScore: score("pluto_match", 0.9),
      archetype: mapped?.archetype ?? null,
      subtype: mapped?.subtype ?? null,
      detail: `PLUTO class ${plutoClass ?? "?"} land use ${plutoLandUse ?? "?"}`,
      bblExact: true,
    });
  }
  const wikidataInstance = traitValue(traits, "wikidata_instance");
  if (wikidataInstance) {
    const labels = wikidataInstance.split(";").map((s) => s.trim()).filter(Boolean);
    const mapped = archetypeForWikidataInstance(labels);
    out.push({
      source: "Wikidata",
      matchScore: score("wikidata_match", 0.95),
      kind: mapped?.kind ?? null,
      archetype: mapped?.archetype ?? null,
      subtype: mapped?.subtype ?? labels[0] ?? null,
      detail: `Wikidata instance of ${labels.join(", ")}`,
    });
  }
  return out;
}

// --- Stage 4: name/keyword heuristics --------------------------------------

/** Comedy-club evidence: the venue says so itself. A mapped
 * subtype of comedy, a name that says comedy club/cellar/theatre,
 * or a comedy name on a performance/drinking kind (bar, pub,
 * theatre, nightclub, arts centre) all count; a bookstore with
 * "comedy" in the name does not. Broadway Comedy Club (318 W 53rd
 * St) is a stand-up showroom venue — stage, small tables facing
 * it, two-drink minimum — verified against its own site
 * (http://www.broadwaycomedyclub.com/, checked 2026-12-26); the
 * stored record already carried sub "comedy" and Overture kind
 * "theatre", which the old classifier dropped. */
export function isComedyClub(input: {
  name: string;
  kind: string;
  sub?: string | null;
  overtureKind?: string | null;
}): boolean {
  const name = input.name.toLowerCase();
  const kind = input.kind.toLowerCase();
  const sub = (input.sub ?? "").toLowerCase();
  const overture = (input.overtureKind ?? "").toLowerCase();
  if (/\bcomedy\b/.test(sub)) return true;
  if (/\bcomedy\s+(club|cellar|theatre|theater|house|room)\b/.test(name)) return true;
  const performanceKind = ["bar", "pub", "theatre", "theater", "nightclub",
    "arts_centre", "comedy_club"].includes(kind) ||
    ["theatre", "theater", "nightclub", "arts_centre"].includes(overture);
  return performanceKind && /\bcomedy\b/.test(name);
}

/** A sports bar by its own evidence, chain or not: the name or
 * subtype says sports bar. */
export function isSportsBar(input: {
  name: string;
  sub?: string | null;
  brand?: string | null;
}): boolean {
  const chainHit = matchChain(input.name, input.brand);
  if (chainHit?.archetype === "sports_bar") return true;
  return /\bsports?\s*bar\b|\bsportspub\b/.test(input.name.toLowerCase()) ||
    /sports[_ ]?bar/.test((input.sub ?? "").toLowerCase());
}

function heuristicArchetype(input: VenueInput): {
  archetype: VenueArchetype; subtype: string; reason: string;
  tierCeiling?: TierCeiling | null;
} | null {
  const name = input.name.toLowerCase();
  const sub = (input.sub ?? "").toLowerCase();
  const kind = input.kind.toLowerCase();
  const drinking = ["bar", "pub", "nightclub", "restaurant", "cafe"].includes(kind);
  if (isComedyClub({ name: input.name, kind, sub,
      overtureKind: input.overtureKind })) {
    return { archetype: "comedy_club", subtype: "comedy club",
      reason: "comedy-club evidence in name/subtype/category" };
  }
  // Karaoke evidence: a mapped karaoke subtype speaks for itself
  // whatever broad kind won; a karaoke name needs a nightlife
  // context — a drinking/performance kind, or a confident
  // nightlife category from Overture (its karaoke records are
  // kind "nightclub", sub "music": 44 of 53 in the shipped
  // extract). A karaoke equipment shop with neither stays retail.
  const overtureKind = (input.overtureKind ??
    traitValue(input.traits, "overture_kind") ?? "").toLowerCase();
  const nightlife = drinking ||
    ["arts_centre", "theatre", "theater"].includes(kind) ||
    ["nightclub", "bar", "pub"].includes(overtureKind);
  // A mapped karaoke_box kind is the venue naming itself (the
  // audit's 7 karaoke flags: kind karaoke_box resolved generic
  // or bar because only "karaoke" was mapped), and KTV is the
  // same word in the name (Wave KTV, 9 Plus KTV) with a
  // nightlife context. Muse Home Theatre is a karaoke box, not
  // a theatre house: this check runs before the theatre word.
  if (["karaoke", "karaoke_box"].includes(kind) ||
      /karaoke/.test(sub) ||
      ((/karaoke/.test(name) || /\bktv\b/.test(name)) &&
        nightlife)) {
    return { archetype: "karaoke_bar", subtype: "karaoke bar",
      reason: "karaoke evidence in kind/name/subtype" };
  }
  if (isSportsBar({ name: input.name, sub, brand: input.brand })) {
    return { archetype: "sports_bar", subtype: "sports bar",
      reason: "sports-bar evidence in name/subtype" };
  }
  // Identity classes the owner spot-checked (2026-12-26): each
  // names itself in kind/subtype/name, and none may fall through
  // to a retail/food room on a co-tenant's evidence. Food kinds
  // are excluded where the word is also a food name (Church's
  // Chicken, Temple restaurant); a copy/print name is never
  // food, whatever broad kind a wrong link assigned it.
  const foodKind = ["restaurant", "cafe", "fast_food", "bar",
    "pub", "bakery", "deli", "food_court"].includes(kind);
  // A place whose own kind already names a specific room keeps
  // it against a worship word in the name: Grace Church School
  // is a school, Church Street Boxing a gym, the Museum at
  // Eldridge Street a museum (audit, 2026-12-26). "Church
  // Street" is a street name, not a congregation.
  const specificKind = ["school", "college", "university",
    "kindergarten", "museum", "gallery", "theatre", "cinema",
    "fitness_centre", "sports_centre", "gymnasium", "library",
    "hospital", "clinic", "bank", "hotel", "hostel", "stadium",
    "arena", "concert_hall", "music_venue", "comedy_club",
    "karaoke_bar", "police", "fire_station", "courthouse",
    "townhall", "post_office", "community_centre"].includes(kind);
  const worshipName = name
    .replace(/\bchurch (street|st|avenue|ave|place|pl|road|rd)\b/g, " ")
    .replace(/\bchurch school\b/g, "school");
  if (["place_of_worship", "church", "chapel", "mosque",
        "synagogue", "temple", "cathedral"].includes(kind) ||
      (!foodKind && !specificKind &&
        /\b(congregation|synagogue|masjid|mosque|cathedral|basilica|parish|shul|mandir|gurdwara|church|temple|chapel)\b/.test(worshipName))) {
    return { archetype: "worship", subtype: "place of worship",
      reason: "house-of-worship evidence in kind/name" };
  }
  if (kind === "mobile_phone" ||
      /\b(t-?mobile|verizon|at&t|metro by t-?mobile|metropcs|cricket wireless|boost mobile|uscellular|u\.s\. cellular|spectrum mobile|xfinity mobile)\b/.test(name) ||
      (!foodKind && /\b(wireless|cellular)\b/.test(name) &&
        ["shop", "general", "yes", "electronics", "variety_store",
          "convenience"].includes(kind))) {
    return { archetype: "phone_store", subtype: "phone store",
      reason: "mobile carrier evidence in kind/name" };
  }
  if (["cosmetics", "perfumery"].includes(kind) ||
      /\b(sephora|ulta|sally beauty|mac cosmetics)\b/.test(name) ||
      (!foodKind && /\bcosmetics\b/.test(name) &&
        ["shop", "general", "yes", "beauty", "beauty_salon",
          "department_store"].includes(kind))) {
    return { archetype: "cosmetics_store",
      subtype: "cosmetics store",
      reason: "cosmetics-store evidence in kind/name" };
  }
  if (["copyshop", "copy_shop", "print_shop", "printing"]
        .includes(kind) ||
      /\b(copy|printing|print shop|fedex office|ups store|staples)\b/.test(name) &&
        !["place_of_worship", "hotel", "theatre", "cinema",
          "museum", "school", "hospital", "bank"].includes(kind)) {
    return { archetype: "print_shop", subtype: "copy/print shop",
      reason: "copy/print evidence in kind/name" };
  }
  if (/\b(concert hall|philharmonic|symphony hall)\b/.test(name) ||
      /concert[_ ]?hall/.test(sub)) {
    return { archetype: "concert_hall", subtype: "concert hall",
      reason: "concert-hall evidence in name/subtype" };
  }
  if (/\b(music hall|live music|jazz club|blues club|rock club)\b/.test(name) ||
      /music[_ ]?venue/.test(sub)) {
    return { archetype: "music_venue", subtype: "music venue",
      reason: "music-venue evidence in name/subtype" };
  }
  // Distinct-format restaurants: the format is the room. Cuisine
  // evidence rides the subtype, the OSM cuisine trait, the
  // Overture subcategory and DOHMH cuisine (evidence subtype) —
  // a Korean BBQ place whose cuisine trait never reached the
  // room builder was the Koreatown generic-seated failure.
  const format = detectRestaurantFormat({
    name: input.name, kind, sub: input.sub,
    cuisines: [
      traitValue(input.traits, "cuisine"),
      traitValue(input.traits, "overture_sub"),
      ...(input.evidence ?? []).map((ev) => ev.subtype),
    ],
  });
  if (format?.archetype) {
    return { archetype: format.archetype, subtype: format.subtype,
      reason: format.reason, tierCeiling: format.tierCeiling };
  }
  if (/\b(theatre|theater|playhouse)\b/.test(name) &&
      !["cinema", "restaurant", "cafe", "bar"].includes(kind)) {
    return { archetype: "theatre", subtype: "theatre",
      reason: "theatre evidence in name" };
  }
  // Museum as the head noun names the venue (Police Museum,
  // Tattoo Museum, Barber Shop Museum, Times Square Museum &
  // Visitor Center) whatever broad/shop kind the record carries;
  // museum as a modifier does not (Museum School is a school,
  // Museum Heights Medical a doctors' office, Metropolitan
  // Museum Historic District a district). The audit's museum
  // flags were exactly this split (2026-12-27).
  const museumHead = /\bmuseum\s*$/.test(name.trim()) ||
    /\bmuseum\s+(?:of|at|and)\b|\bmuseum\s*&/.test(name);
  if (((museumHead &&
        ["museum", "gallery", "arts_centre", "attraction",
          "memorial", "information", "tattoo", "hairdresser",
          "amusement_arcade", "yes", "shop", "general",
          "building", "office"].includes(kind)) ||
      (/\bgallery\b/.test(name) &&
        ["museum", "gallery", "arts_centre", "attraction",
          "yes", "shop"].includes(kind))) &&
      // A museum gift shop is a shop; a Barber Shop Museum is
      // a museum. Only shop/store/gift after the museum word
      // (or as the head noun) disqualifies it.
      !/\bmuseum\s+(store|shop|gift)\b/.test(name) &&
      !/\b(gift shop|store|shop)\s*$/.test(name.trim())) {
    return { archetype: "museum_gallery", subtype: "museum gallery",
      reason: "museum/gallery evidence in name" };
  }
  // Ice cream / candy counters name themselves the same way:
  // the kind already maps (above), and an ice-cream or candy
  // name on a food/shop kind is the same counter, never seated
  // dining or a generic shop. A chocolate restaurant/bar keeps
  // its dining/bar room: candy needs a shop/cafe kind.
  if ((["ice_cream"].includes(kind) ||
        /\b(ice cream|gelato|creamery|frozen yogurt)\b/
          .test(name)) &&
      ["ice_cream", "cafe", "fast_food", "restaurant", "deli",
        "bakery", "shop", "yes", "general"].includes(kind)) {
    return { archetype: "ice_cream_shop",
      subtype: "ice cream shop",
      reason: "ice-cream evidence in kind/name" };
  }
  if ((["confectionery", "chocolate"].includes(kind) ||
        /\b(candy|chocolate|confectionery|sweets)\b/
          .test(name)) &&
      ["confectionery", "chocolate", "cafe", "shop", "yes",
        "general", "gift"].includes(kind)) {
    return { archetype: "candy_shop", subtype: "candy shop",
      reason: "candy/confectionery evidence in kind/name" };
  }
  if ((/\b(hotel|inn|suites|resort)\b/.test(name) &&
      ["hotel", "hostel", "yes", "building", "general"].includes(kind)) ||
      (/\b(hotel|inn|suites|resort)$/.test(name.trim()) && kind === "shop")) {
    return { archetype: "hotel_lobby", subtype: "hotel lobby",
      reason: "hotel evidence in name" };
  }
  if (/\b(gym|fitness|yoga|pilates|crossfit)\b/.test(name) &&
      !["restaurant", "cafe", "bar"].includes(kind)) {
    return { archetype: "gym", subtype: "gym",
      reason: "gym evidence in name" };
  }
  if (/\b(barber|hair salon|hair studio|salon)\b/.test(name) &&
      ["hairdresser", "beauty_salon", "beauty", "shop", "yes"].includes(kind)) {
    return { archetype: "barber_salon", subtype: "barber/salon",
      reason: "barber/salon evidence in name" };
  }
  if (/\b(books|bookstore|bookshop)\b/.test(name) &&
      ["books", "shop", "yes", "library"].includes(kind)) {
    return { archetype: "bookstore", subtype: "bookstore",
      reason: "bookstore evidence in name" };
  }
  if (/\b(department store)\b/.test(name) || /department[_ ]?store/.test(sub)) {
    return { archetype: "department_store", subtype: "department store",
      reason: "department-store evidence in name/subtype" };
  }
  if (/\b(pharmacy|drugstore|chemist)\b/.test(name)) {
    return { archetype: "pharmacy", subtype: "pharmacy",
      reason: "pharmacy evidence in name" };
  }
  return null;
}

/** How specific an archetype verdict is. Match score says how
 * sure we are a record is this venue; it does not say how much
 * the record knows about what the venue is. Overture's category
 * for karaoke bars, concert halls and music halls alike is the
 * broad "nightclub" (sub "music") — 44 of its 53 karaoke-named
 * records and nearly every concert hall in the shipped extract —
 * so when Phase 2 began carrying that category as scored
 * structured evidence, its high match score outranked the
 * specific identity and known karaoke places and concert halls
 * collapsed into generic nightclubs (owner retest, 2026-12-26;
 * the live Render/Fly build never merged that evidence). A
 * specific performance identity therefore beats a broad
 * nightlife/dining category at any accepted match score, a
 * theatre beats a nightclub, and match score decides only
 * within the same specificity. A venue with no specific
 * evidence still resolves exactly as before: a nightclub is a
 * nightclub. */
export function archetypeSpecificity(archetype: VenueArchetype): number {
  switch (archetype) {
    case "comedy_club": case "karaoke_bar": case "concert_hall":
      return 40;
    case "music_venue": case "sports_bar":
    case "worship": case "phone_store":
    case "cosmetics_store": case "print_shop":
    case "korean_bbq": case "japanese_bbq": case "hot_pot":
    case "teppanyaki": case "dim_sum": case "buffet":
    case "conveyor_sushi": case "sushi_bar": case "ramen_counter":
    case "american_bbq": case "diner":
    case "taqueria": case "steakhouse": case "fried_chicken":
    case "poke_counter": case "izakaya": case "food_hall":
    case "seafood_boil": case "skewer_grill": case "churrascaria":
    case "fondue": case "korean_dining":
    case "ice_cream_shop": case "candy_shop":
      return 30;
    case "theatre": case "cinema":
      return 20;
    case "generic":
      return 0;
    default:
      return 10;
  }
}

// --- The resolver ------------------------------------------------------------

function canonical(
  input: VenueInput,
  partial: Omit<CanonicalVenue, "id" | "name" | "address" | "bbl" | "templateId">,
): CanonicalVenue {
  return {
    id: input.id ?? null,
    name: input.name,
    address: input.address ?? null,
    bbl: input.bbl ?? traitValue(input.traits, "pluto_bbl") ??
      traitValue(input.traits, "dcwp_bbl"),
    templateId: partial.archetype,
    ...partial,
  };
}

/** Resolve a venue through the Phase 2 order. Pure: same input,
 * same canonical record, reasons included. */
export function resolveVenue(input: VenueInput): CanonicalVenue {
  const kind = input.kind.toLowerCase();
  const brandWikidata = input.brandWikidata ??
    traitValue(input.traits, "brand:wikidata");

  // 1. Curated overrides win over everything.
  const override = matchCuratedOverride(input);
  if (override) {
    return canonical(input, {
      kind: override.kind, subtype: override.subtype,
      archetype: override.archetype, tier: override.tier,
      tierCeiling: (["casual", "fast", "cafe", "bar", "standard", "upscale"] as const)
        .includes(override.tier as TierCeiling)
        ? override.tier as TierCeiling : null,
      sources: [`curated override: ${override.source}`],
      confidence: override.confidence,
      reasons: [
        `curated override for ${override.name} (${override.id != null && input.id === override.id ? "id" : "name+address"}): ${override.notes}`,
      ],
      stage: "curated", chain: null, override,
    });
  }

  // 2. Brand dictionary caps tier and selects the room — unless
  // the place's own kind already names a different specific
  // room: a restaurant chain's name on a hotel-kind record is
  // the hotel (Margaritaville Resort), not its dining room.
  const chainHit = matchChain(input.name, input.brand, brandWikidata);
  const ownSpecificKind = ["hotel", "hostel", "place_of_worship",
    "church", "chapel", "mosque", "synagogue", "temple",
    "cathedral", "theatre", "cinema", "museum", "gallery",
    "fitness_centre", "sports_centre", "school", "college",
    "university", "hospital", "bank", "library", "stadium",
    "arena", "concert_hall", "music_venue", "comedy_club"]
    .includes(kind);
  if (chainHit && !(ownSpecificKind &&
      chainHit.archetype !== archetypeForKind(kind))) {
    const via = brandWikidata && chainHit.brandWikidata === brandWikidata
      ? `brand:wikidata ${brandWikidata}`
      : input.brand && normalizeVenueName(input.brand) ===
          normalizeVenueName(chainHit.name) ? "brand" : "name";
    return canonical(input, {
      kind: chainHit.kind, subtype: chainHit.archetype.replace(/_/g, " "),
      archetype: chainHit.archetype,
      tier: chainHit.tierCeiling,
      tierCeiling: chainHit.tierCeiling,
      sources: [`brand dictionary: ${chainHit.source}`],
      confidence: chainHit.confidence,
      reasons: [
        `known chain via ${via}: ${chainHit.name} (${chainHit.archetype.replace(/_/g, " ")}), tier ceiling ${chainHit.tierCeiling}`,
      ],
      stage: "brand", chain: chainHit, override: null,
    });
  }

  // 3. Structured open data, scored. The OSM record itself is
  // structured evidence when its kind names a venue type; broad
  // kinds (restaurant, shop, yes) are not a verdict.
  const evidence: VenueEvidence[] = [
    ...(input.evidence ?? []),
    ...venueEvidenceFromTraits(input),
  ];
  const subKey = (input.sub ?? "").toLowerCase().replace(/[\s-]+/g, "_");
  const osmArchetype = subKey === "concert_hall" ? "concert_hall" as const
    : subKey === "music_venue" ? "music_venue" as const
    : subKey === "karaoke" || subKey === "karaoke_bar" ? "karaoke_bar" as const
    : subKey === "comedy" || subKey === "comedy_club" ? "comedy_club" as const
    : archetypeForKind(kind);
  if (osmArchetype && !["cafe", "fast_food", "bar"].includes(kind)) {
    evidence.push({
      source: "OpenStreetMap", matchScore: 0.85, kind,
      subtype: input.sub ?? null, archetype: osmArchetype,
      detail: `OSM kind ${kind}${input.sub ? ` / ${input.sub}` : ""}`,
    });
  }
  const reasons: string[] = [];
  const accepted: VenueEvidence[] = [];
  for (const ev of evidence) {
    const tenantProof = ev.nameSimilarity == null ||
      ev.nameSimilarity >= 0.35 || ev.bblExact;
    if (ev.matchScore >= MIN_MATCH_SCORE && tenantProof) {
      accepted.push(ev);
    } else {
      reasons.push(
        `discarded ${ev.source} evidence (${ev.detail}): match score ${ev.matchScore.toFixed(2)} below ${MIN_MATCH_SCORE} or no tenant proof`);
    }
  }
  // Lot/license evidence describes the address, not necessarily
  // this tenant: the Marquis Theatre's SLA bar license inside
  // the Marriott Marquis re-roomed the hotel as a theatre, and
  // hotel evidence at the lot re-roomed churches, banks and
  // schools (the 146 high-severity audit class, owner
  // spot-check 2026-12-26). A place whose own record names its
  // room — an archetype kind, or a dedicated-room kind like
  // bank/school/hospital — keeps that room; co-tenant evidence
  // corroborates in reasons[] and decides only when tenant
  // identity is silent (broad shop/yes/building kinds). A
  // specific tenant format (specificity 30+: karaoke, a
  // restaurant format) may still refine a broad own kind.
  const ownArchetype = osmArchetype;
  const ownDedicated = DEDICATED_ROOM_KINDS.has(kind);
  const tenantArchetypes = new Set(accepted
    .filter((ev) => ev.archetype && ev.archetype !== "generic" &&
      !LOT_LEVEL_SOURCES.has(ev.source))
    .map((ev) => ev.archetype as VenueArchetype));
  const BROAD_OWN: ReadonlySet<VenueArchetype> = new Set([
    "bar", "cafe", "fast_food", "casual_dining", "retail",
  ]);
  const decidingCandidates = accepted.filter((ev) => {
    if (!ev.archetype || ev.archetype === "generic") return false;
    if (ev.archetype === ownArchetype) return true;
    if (ownDedicated) {
      reasons.push(
        `${ev.source} evidence (${ev.detail}) describes a co-tenant; own kind ${kind} keeps its dedicated room`);
      return false;
    }
    // Broad own kinds (a bar that is really a cabaret room) may
    // still be refined by lot evidence; a named identity may not.
    if (LOT_LEVEL_SOURCES.has(ev.source) &&
        ((ownArchetype && !BROAD_OWN.has(ownArchetype)) ||
          [...tenantArchetypes].some((a) => !BROAD_OWN.has(a)))) {
      reasons.push(
        `${ev.source} lot/license evidence (${ev.detail}) does not outrank tenant identity (${[...tenantArchetypes].join(", ") || ownArchetype})`);
      return false;
    }
    if (ownArchetype && !BROAD_OWN.has(ownArchetype) &&
        archetypeSpecificity(ev.archetype) < 30) {
      reasons.push(
        `${ev.source} evidence (${ev.detail}) does not outrank own kind ${kind} (${ownArchetype})`);
      return false;
    }
    return true;
  });
  // Specificity first, match score within it: a broad category
  // ("nightclub", "bar", licensed "restaurant") never outranks a
  // specific performance identity just because its record
  // matched the name more exactly.
  const deciding = decidingCandidates
    .sort((a, b) =>
      archetypeSpecificity(b.archetype as VenueArchetype) -
        archetypeSpecificity(a.archetype as VenueArchetype) ||
      b.matchScore - a.matchScore)[0];
  // A broad structured verdict does not outrank a venue that
  // names its own specific type, whatever source carried the
  // broad category: "Karaoke Duet" is a karaoke bar and "Merkin
  // Concert Hall" a concert hall even when Overture calls both
  // nightclubs, and "Blue Note Jazz Club" is a music venue, not
  // a generic bar. Equally specific structured evidence still
  // decides (a mapped concert-hall subtype beats a music-hall
  // name), as does the OSM-kind-only yield Phase 2 shipped.
  // A place whose own kind already names its room keeps that
  // room against a name-word heuristic: a school for theatre
  // arts is a school, a hotel in the Theater District is a
  // hotel, a pharmacy college is a college, a kindergarten
  // called The Little Gym is a kindergarten (the audit's 14
  // school/hotel flags, 2026-12-27). Structured co-tenant
  // evidence was already demoted for these kinds above; the
  // heuristic fallback bypassed that demotion. Specific
  // performance identities are exempt — a comedy club or
  // karaoke box inside a hotel/school record is that room,
  // which is also the order the audit's word rules judge in.
  const OWN_IDENTITY_KINDS: ReadonlySet<string> = new Set([
    "school", "college", "university", "kindergarten",
    "hospital", "clinic", "doctors", "dentist", "bank",
    "library", "hotel", "hostel", "guest_house", "pharmacy",
    "chemist", "fitness_centre", "sports_centre", "gym",
    "museum", "gallery", "theatre", "theater", "cinema",
    "concert_hall", "music_venue", "stadium", "arena",
    "place_of_worship", "church", "chapel", "mosque",
    "synagogue", "temple", "cathedral", "post_office",
    "police", "fire_station", "courthouse", "townhall",
    "karaoke", "karaoke_box", "ice_cream", "confectionery",
    "district",
  ]);
  const PERFORMANCE_HEURISTICS: readonly VenueArchetype[] = [
    "comedy_club", "karaoke_bar", "concert_hall", "music_venue",
  ];
  const rawHeuristic = heuristicArchetype(input);
  const heuristicSuppressed = rawHeuristic != null &&
    OWN_IDENTITY_KINDS.has(kind) &&
    rawHeuristic.archetype !== ownArchetype &&
    !PERFORMANCE_HEURISTICS.includes(rawHeuristic.archetype);
  if (heuristicSuppressed && rawHeuristic) {
    reasons.push(
      `name heuristic (${rawHeuristic.subtype}) does not outrank own kind ${kind}; the mapped identity keeps its room`);
  }
  const specificHeuristic = heuristicSuppressed
    ? null : rawHeuristic;
  // A candidate pattern with no archetype (pizza: slice counter
  // vs seated varies) keeps its reason on the generic
  // resolution, so the decision is explainable instead of a
  // silent default.
  const candidate = specificHeuristic ? null : detectRestaurantFormat({
    name: input.name, kind, sub: input.sub,
    cuisines: [
      traitValue(input.traits, "cuisine"),
      traitValue(input.traits, "overture_sub"),
      ...(input.evidence ?? []).map((ev) => ev.subtype),
    ],
  });
  const candidateReason = candidate && !candidate.archetype
    ? candidate.reason : null;
  // Identity heuristics: the venue names its own type (a
  // congregation, a carrier, a copy shop, a hotel, a gym), so a
  // broad or co-tenant structured verdict does not re-room it.
  const IDENTITY_HEURISTICS: readonly VenueArchetype[] = [
    "comedy_club", "karaoke_bar", "music_venue", "concert_hall",
    "sports_bar", "worship", "phone_store", "cosmetics_store",
    "print_shop", "hotel_lobby", "theatre", "gym", "bookstore",
    "pharmacy", "museum_gallery", "ice_cream_shop", "candy_shop",
  ];
  const heuristicOutranks = specificHeuristic != null &&
    deciding?.archetype != null &&
    (IDENTITY_HEURISTICS.includes(specificHeuristic.archetype) ||
      RESTAURANT_FORMAT_ARCHETYPES.has(specificHeuristic.archetype)) &&
    specificHeuristic.archetype !== deciding.archetype &&
    (archetypeSpecificity(specificHeuristic.archetype) >
        archetypeSpecificity(deciding.archetype) ||
      deciding.source === "OpenStreetMap" ||
      LOT_LEVEL_SOURCES.has(deciding.source) ||
      (IDENTITY_HEURISTICS.includes(specificHeuristic.archetype) &&
        archetypeSpecificity(deciding.archetype) < 30));
  if (heuristicOutranks && deciding) {
    reasons.push(
      `${deciding.source} category corroborates; name/subtype names the specific venue type (${specificHeuristic?.subtype}) over the broad ${(deciding.archetype ?? "generic").replace(/_/g, " ")} verdict`);
  }
  if (deciding?.archetype && !heuristicOutranks) {
    const agreeing = accepted.filter(
      (ev) => ev.archetype === deciding.archetype).length;
    return canonical(input, {
      // A specific performance archetype carries its legacy room
      // kind, never the broad kind of the record that happened to
      // corroborate it (karaoke evidence on a nightclub-mapped
      // place is the bar room with private rooms, not the DJ
      // nightclub; comedy on a theatre record is the comedy club).
      kind: ["comedy_club", "karaoke_bar", "concert_hall", "music_venue",
          "worship", "phone_store", "cosmetics_store", "print_shop",
          "museum_gallery", "ice_cream_shop", "candy_shop",
          "korean_dining"]
          .includes(deciding.archetype)
        ? legacyKindForArchetype(deciding.archetype)
        : deciding.kind ?? legacyKindForArchetype(deciding.archetype),
      subtype: deciding.subtype ?? deciding.archetype.replace(/_/g, " "),
      archetype: deciding.archetype,
      tier: deciding.tier ?? TIER_FOR_ARCHETYPE[deciding.archetype],
      tierCeiling: null,
      sources: [...new Set(accepted.map((ev) => ev.source))],
      confidence: deciding.matchScore >= 0.85 || agreeing >= 2
        ? "high" : "medium",
      reasons: [
        ...accepted.map((ev) =>
          `${ev.source}: ${ev.detail} (match ${ev.matchScore.toFixed(2)})`),
        ...(candidateReason ? [candidateReason] : []),
        ...reasons,
      ],
      stage: "structured", chain: null, override: null,
    });
  }
  if (accepted.length && !heuristicOutranks) {
    reasons.push(
      `structured evidence corroborates but does not name an archetype (${accepted.map((ev) => ev.source).join(", ")})`);
  }

  // 4. Name/keyword heuristics, now the fallback.
  const heuristic = specificHeuristic;
  if (heuristic) {
    return canonical(input, {
      kind: legacyKindForArchetype(heuristic.archetype),
      subtype: heuristic.subtype,
      archetype: heuristic.archetype,
      tier: TIER_FOR_ARCHETYPE[heuristic.archetype],
      tierCeiling: heuristic.tierCeiling !== undefined
          ? heuristic.tierCeiling
        : heuristic.archetype === "sports_bar" ||
          heuristic.archetype === "comedy_club" ||
          heuristic.archetype === "karaoke_bar" ? "bar"
        : RESTAURANT_FORMAT_ARCHETYPES.has(heuristic.archetype)
          ? "casual" : null,
      sources: ["name/keyword heuristic"],
      confidence: "medium",
      reasons: [heuristic.reason, ...reasons],
      stage: "heuristic", chain: null, override: null,
    });
  }

  // 5. Category default, explicitly low confidence and generic.
  const fallbackArchetype = osmArchetype ?? "generic";
  return canonical(input, {
    kind,
    subtype: input.sub ?? null,
    archetype: fallbackArchetype === "bar" || fallbackArchetype === "cafe" ||
        fallbackArchetype === "fast_food" ? fallbackArchetype : "generic",
    tier: TIER_FOR_ARCHETYPE[fallbackArchetype],
    tierCeiling: null,
    sources: ["category default"],
    confidence: "low",
    reasons: [
      ...(candidateReason ? [candidateReason] : []),
      `no identity evidence; category default for kind ${kind} (generic, low confidence)`,
      ...reasons,
    ],
    stage: "default", chain: null, override: null,
  });
}

// --- Phase 1 compatibility ---------------------------------------------------

export interface VenueIdentity {
  archetype: VenueArchetype;
  chain: ChainIdentity | null;
  tierCeiling: TierCeiling | null;
  reasons: string[];
  confidence: VenueConfidence;
  source: string | null;
  verifiedOn: string | null;
  /** Phase 2 canonical fields. */
  tier: VenueTier;
  sources: string[];
  stage: VenueResolutionStage;
  kind: string;
  subtype: string | null;
  templateId: string;
}

/** Phase 1 entry point, now the canonical resolver underneath. */
export function resolveVenueIdentity(input: VenueInput): VenueIdentity {
  const venue = resolveVenue(input);
  return {
    archetype: venue.archetype,
    chain: venue.chain,
    tierCeiling: venue.tierCeiling,
    reasons: venue.reasons,
    confidence: venue.confidence,
    source: venue.sources[0] ?? null,
    verifiedOn: venue.override?.verifiedOn ?? venue.chain?.verifiedOn ?? null,
    tier: venue.tier,
    sources: venue.sources,
    stage: venue.stage,
    kind: venue.kind,
    subtype: venue.subtype,
    templateId: venue.templateId,
  };
}

export type RestaurantTier =
  | "fine" | "upscale" | "casual" | "cafe" | "takeout" | "fast" | "bar";

/** Apply a tier ceiling. Weak signals (reservation, upper floor,
 * formal cuisine words, dinner-only hours) never lift a known
 * casual chain to fine/upscale; explicit evidence — a mapped star
 * rating — may. Returns the tier to use and why. */
export function capTierForIdentity(
  tier: RestaurantTier,
  identity: Pick<VenueIdentity, "archetype" | "tierCeiling">,
  explicitEvidence: { stars: number },
): { tier: RestaurantTier; reason: string | null } {
  if (tier !== "fine" && tier !== "upscale") {
    // Identity also selects the room for chains the category
    // heuristics would seat in the wrong one (a sports-bar chain
    // mapped as a plain restaurant, a burger chain mapped as
    // seated dining).
    if (identity.archetype === "sports_bar" && tier !== "bar") {
      return { tier: "bar", reason: "sports-bar identity resolves to the sports-bar room" };
    }
    if (identity.archetype === "fast_food" && tier === "casual") {
      return { tier: "fast", reason: "fast-food chain identity caps seated dining" };
    }
    if (identity.archetype === "cafe" && tier === "casual") {
      return { tier: "cafe", reason: "cafe chain identity caps seated dining" };
    }
    // The ceiling binds at casual too, not only at fine/upscale:
    // a fast-ceiling counter chain mapped as a plain restaurant
    // (Pokeworks, the audit's 3 chain flags) is a fast counter,
    // not seated casual dining. Explicit star evidence still
    // lifts it, as above.
    if (tier === "casual" && identity.tierCeiling &&
        ["fast", "cafe", "bar"].includes(identity.tierCeiling) &&
        explicitEvidence.stars < 1) {
      return {
        tier: identity.tierCeiling as RestaurantTier,
        reason: `known identity ceiling ${identity.tierCeiling} caps seated dining; no explicit evidence`,
      };
    }
    return { tier, reason: null };
  }
  if (!identity.tierCeiling) return { tier, reason: null };
  if (explicitEvidence.stars >= 1) {
    return { tier, reason: `explicit evidence (mapped ${explicitEvidence.stars}-star rating) lifts the chain ceiling` };
  }
  const ceiling: RestaurantTier = identity.tierCeiling === "standard"
    ? "casual" : identity.tierCeiling;
  return {
    tier: ceiling,
    reason: `known casual identity caps ${tier} at ${identity.tierCeiling}; no explicit evidence`,
  };
}
