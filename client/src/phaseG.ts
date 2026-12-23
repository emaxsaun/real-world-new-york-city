// Phase G of the second polish pass: loading and interiors, the
// pure half.
//
// Owner gate into this phase (2026-12-22): Phase F phone check
// passed with no regression, proceed Phase G loading/interiors
// only, preserve crowd/hands/heads and Phase F, phones and
// tablets stay lean, stop before Phase H (WebGPU spike). Nothing
// here touches characters, the streamer budgets or the renderer:
// the crowd stays the single instanced sculpt-parts path, the
// player and simplePerson keep their skinned bodies, and the
// Phase F byte ceiling, memory-pressure fallback and far-tile
// culling are read, never rewritten.
//
// Loading: a streamed tile used to arrive whole — massing one
// frame, full streets the next, in plain sight at the load
// radius. Phase G dithers it in with three.js alphaHash
// (stochastic discard, depth-correct, no transparency sorting,
// no extra pass): the tile's opaque materials are cloned for
// under a second, opacity eases up, then the shared originals go
// back and the clones are disposed. Clones share every texture,
// so held bytes (Phase F's measure) do not move; the only new
// GPU state is the alphaHash program variants, precompiled under
// the title screen for the shared set so the first streamed tile
// does not pay a compile hitch for its own fade. Near ground
// never fades — the street under the player, a teleport arrival
// and a replacement copy all install solid, exactly as before.
// Transparent decals, glass, glow points and sprites are not
// cloned: they already blend, and cloning them would spend the
// phone budget re-sorting what the fog already softens.
//
// Interiors: one flat ambient + hemisphere pair lit every room
// the same — a dive bar, a hospital and a station concourse at
// one temperature, ceiling panels painted but not lit, no light
// pooled on the floor under them. Phase G gives each room kind
// its own temperature and contrast from the same two lights (no
// dynamic lights on any tier, the Phase B rule stands), makes
// the ceiling panels actually read as fixtures, and pools their
// light on the floor as one merged additive mesh per room — the
// Phase B spill-decal trick indoors. A closed, broken-into room
// goes dim and cool: the lights are off because nobody is there
// to turn them on. Unknown kinds, stations and trains keep the
// exact shipped numbers, so nothing that was already judged
// changes under the owner. The outdoor sun/hemisphere rig is not
// touched; interior light eases in and out instead of snapping,
// so crossing a threshold settles like eyes adjusting.
//
// Nothing here imports three.js or touches the DOM, so the
// guards hold every number offline.

const clamp = (v: number, lo: number, hi: number) =>
  Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo;

// --- tile fade-in -------------------------------------------------------------

export interface TileFadePlan {
  /** Whether this install dithers in at all. */
  fade: boolean;
  /** Seconds from first stipple to solid. Short on compact: the
   * fade is there to soften an arrival, not to make the player
   * watch a tile assemble. */
  durationS: number;
  /** Opacity the dither starts from. Never zero: the massing
   * underlay stays through the crossfade, but a tile at zero
   * would still read as the plain city assembling itself. */
  startOpacity: number;
  /** Fades allowed at once; a third install finishes the oldest
   * instantly rather than stacking clone sets on a phone. */
  maxConcurrent: number;
  /** Distinct opaque materials a tile may clone and still fade.
   * Past this the tile installs solid — a pathological tile must
   * not turn a fade into a material-cloning hitch. */
  maxClones: number;
}

/** Whether a freshly installed tile fades, and how. The rules
 * are the streamer's own: near ground (70 m, the density and
 * byte budgets' rule) always installs solid, because that is
 * the street the player is standing on or arriving at; the
 * first tile of a session is the spawn, judged under the title
 * screen; a replacement copy swaps in place and must never
 * stipple the ground it replaces. Everything else — the tile
 * arriving at the load radius while walking, driving or flying
 * — is the pop this phase exists to soften. */
export function tileFadePlan(input: {
  phone: boolean;
  lowPower: boolean;
  /** Nearest point of the tile to the player, metres. */
  distanceM: number;
  replacement: boolean;
  heldTiles: number;
  experimentOff: boolean;
}): TileFadePlan {
  const base = {
    durationS: input.lowPower ? 0.45 : input.phone ? 0.55 : 0.8,
    startOpacity: 0.3,
    maxConcurrent: input.phone || input.lowPower ? 2 : 3,
    maxClones: input.phone || input.lowPower ? 96 : 160,
  };
  const fade = !input.experimentOff && !input.replacement &&
    input.heldTiles > 0 &&
    Number.isFinite(input.distanceM) && input.distanceM > 70;
  return { fade, ...base };
}

/** Dither opacity at a fade's progress: smoothstep from the
 * start opacity to solid, so the stipple resolves evenly
 * instead of rushing the first frames and crawling the last. */
export function tileFadeOpacity(progress: number, startOpacity: number): number {
  const t = clamp(progress, 0, 1);
  const eased = t * t * (3 - 2 * t);
  const start = clamp(startOpacity, 0, 1);
  return start + (1 - start) * eased;
}

// --- interior lighting ----------------------------------------------------------

export type InteriorLightCategory =
  | "warm" | "bright" | "civic" | "home" | "station" | "default";

export interface InteriorLightPlan {
  category: InteriorLightCategory;
  /** AmbientLight intensity/colour: the flat fill. Warm rooms
   * spend less of it so pools and panels carry the contrast;
   * bright rooms spend more, the way fluorescent light flattens. */
  ambientIntensity: number;
  ambientColor: number;
  /** HemisphereLight intensity and its sky/ground colours: the
   * shaped half, warm ceiling over a darker floor bounce. */
  fillIntensity: number;
  skyColor: number;
  groundColor: number;
  /** Ceiling fixture colour and how hard it reads (vertex colour
   * scale on the merged panel mesh; >1 is a lit fixture, not a
   * painted rectangle). */
  panelColor: number;
  panelBrightness: number;
  /** Floor pool colour and strength under each fixture. */
  poolColor: number;
  poolStrength: number;
  /** Seconds for the room's light to settle after crossing the
   * threshold. */
  easeInS: number;
}

/** The shipped interior numbers, kept as the default so unknown
 * kinds, stations and trains are byte-identical to the judged
 * build. Every other category is a redistribution around this
 * total, never a brighter room by default. */
export const INTERIOR_LIGHT_DEFAULT: InteriorLightPlan = {
  category: "default",
  ambientIntensity: 0.52, ambientColor: 0xfff2df,
  fillIntensity: 1.18, skyColor: 0xfff0dc, groundColor: 0x453e36,
  panelColor: 0xfff2cf, panelBrightness: 1.35,
  poolColor: 0xffe0b0, poolStrength: 0.5,
  easeInS: 0.3,
};

const WARM_KINDS = new Set([
  "restaurant", "fast_food", "cafe", "bakery", "deli", "bar", "pub",
  "nightclub", "food_court", "ice_cream", "confectionery", "hotel",
  "hostel", "theatre", "cinema", "arts_centre", "place_of_worship",
  "church", "library", "alcohol", "wine", "beverages", "casino",
  "gambling", "funeral",
]);
const BRIGHT_KINDS = new Set([
  "hospital", "clinic", "pharmacy", "chemist", "dentist", "doctors",
  "veterinary", "supermarket", "convenience", "greengrocer", "mall",
  "department_store", "marketplace", "office", "school", "college",
  "university", "kindergarten", "fitness_centre", "sports_centre",
  "laundry", "dry_cleaning", "bank", "atm", "post_office", "police",
  "fire_station", "parking_garage", "warehouse", "construction",
  "car_repair", "car_wash", "bicycle", "hardware", "electronics",
  "clothes", "shoes", "fashion", "books", "stationery", "florist",
  "garden_centre", "furniture", "kitchen", "lighting", "houseware",
  "appliance", "jewelry", "watches", "optician", "medical_supply",
  "nail_salon", "beauty_salon", "hairdresser", "massage", "spa",
  "fuel", "copyshop", "tobacco", "e-cigarette", "vape", "cannabis",
  "newsagent", "kiosk", "general", "variety_store", "gift", "souvenir",
  "toys", "antiques", "music", "video_games", "computer",
  "mobile_phone", "camera", "hifi", "sports", "outdoor", "pet",
  "car", "motorcycle", "boat", "car_parts", "tyres", "storage",
]);
const CIVIC_KINDS = new Set([
  "grand-central", "penn", "empire", "amnh", "hayden", "msg",
  "museum", "gallery", "courthouse", "townhall", "public_building",
  "community_centre", "social_facility", "embassy", "aquarium",
  "zoo", "attraction", "tourism",
]);

/** Which light a room gets, from the same kind the room itself
 * was built from. Restaurant tier sharpens it: a fine dining
 * room and a dive bar are warmer and dimmer than the casual
 * middle, a takeout counter is bright. A closed room (broken
 * into after hours) dims every category toward lights-off. */
export function interiorLightPlan(input: {
  kind?: string | null | undefined;
  restaurantTier?: string | null;
  closed?: boolean;
  experimentOff?: boolean;
}): InteriorLightPlan {
  if (input.experimentOff) return { ...INTERIOR_LIGHT_DEFAULT };
  const kind = (input.kind ?? "").toLowerCase();
  let plan: InteriorLightPlan;
  if (kind.startsWith("home-") || kind === "home" || kind === "apartment") {
    plan = {
      category: "home",
      ambientIntensity: 0.42, ambientColor: 0xffe6c4,
      fillIntensity: 0.98, skyColor: 0xffdfb8, groundColor: 0x40342a,
      panelColor: 0xffdfae, panelBrightness: 1.2,
      poolColor: 0xffc98c, poolStrength: 0.55,
      easeInS: 0.35,
    };
  } else if (kind === "station" || kind === "train" || kind === "bus" ||
      kind === "tram" || kind === "ferry") {
    // Judged already and deliberately unchanged in total: the
    // black-station fix earned these numbers.
    plan = { ...INTERIOR_LIGHT_DEFAULT, category: "station" };
  } else if (WARM_KINDS.has(kind) || input.restaurantTier) {
    const tier = input.restaurantTier ?? "";
    const dim = tier === "fine" || tier === "bar" || kind === "nightclub" ||
      kind === "theatre" || kind === "cinema";
    const bright = tier === "fast" || tier === "takeout";
    plan = {
      category: "warm",
      ambientIntensity: dim ? 0.34 : bright ? 0.5 : 0.42,
      ambientColor: 0xffe3c0,
      fillIntensity: dim ? 0.92 : bright ? 1.16 : 1.04,
      skyColor: 0xffd9ae, groundColor: 0x4a3428,
      panelColor: 0xffd9a0, panelBrightness: dim ? 1.15 : 1.4,
      poolColor: 0xffbe78, poolStrength: dim ? 0.62 : 0.52,
      easeInS: 0.35,
    };
  } else if (BRIGHT_KINDS.has(kind)) {
    plan = {
      category: "bright",
      ambientIntensity: 0.58, ambientColor: 0xf2f6ff,
      fillIntensity: 1.3, skyColor: 0xeaf2ff, groundColor: 0x555c60,
      panelColor: 0xeef4ff, panelBrightness: 1.5,
      poolColor: 0xcfe0f2, poolStrength: 0.42,
      easeInS: 0.25,
    };
  } else if (CIVIC_KINDS.has(kind)) {
    plan = {
      category: "civic",
      ambientIntensity: 0.5, ambientColor: 0xfff2df,
      fillIntensity: 1.22, skyColor: 0xfff0dc, groundColor: 0x453e36,
      panelColor: 0xfff2cf, panelBrightness: 1.4,
      poolColor: 0xffe0b0, poolStrength: 0.48,
      easeInS: 0.3,
    };
  } else {
    plan = { ...INTERIOR_LIGHT_DEFAULT };
  }
  if (input.closed) {
    // After hours: nobody turned the lights on. Dim and cool,
    // never black — the player still has to read the room they
    // just broke into.
    plan = {
      ...plan,
      ambientIntensity: plan.ambientIntensity * 0.45,
      fillIntensity: plan.fillIntensity * 0.5,
      panelBrightness: plan.panelBrightness * 0.3,
      poolStrength: plan.poolStrength * 0.25,
      easeInS: 0.45,
    };
  }
  return plan;
}

/** Ceiling fixture positions across a room's width: the shipped
 * 8 m spacing, widened only when a landmark hall would otherwise
 * mint fixtures without bound. One row, as before — the pools
 * below it are what changed. */
export function ceilingPanelXs(width: number): number[] {
  const w = clamp(width, 4, 200);
  const spacing = Math.max(8, w / 8);
  const xs: number[] = [];
  for (let x = -w / 2 + spacing / 2; x < w / 2 && xs.length < 8; x += spacing) {
    xs.push(x);
  }
  return xs.length ? xs : [0];
}

/** How wide a fixture's light pools on the floor: roughly the
 * ceiling height, bounded so a tall hall does not wash the
 * whole room and a cab still gets a pool. */
export function interiorPoolRadius(ceilingH: number): number {
  return clamp(ceilingH * 0.85, 2.6, 6.5);
}

/** One exponential ease step toward a light target. Frame-rate
 * independent, never overshoots, and a bad dt holds still
 * instead of snapping — the threshold settle, not a flicker. */
export function interiorLightEase(
  current: number, target: number, dtS: number, settleS: number,
): number {
  if (!Number.isFinite(current)) return target;
  if (!Number.isFinite(target)) return current;
  const dt = clamp(dtS, 0, 0.25);
  const tau = Math.max(0.03, clamp(settleS, 0.03, 2) / 3);
  return current + (target - current) * (1 - Math.exp(-dt / tau));
}
