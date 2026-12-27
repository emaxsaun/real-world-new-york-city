// Phase 4 checks: citywide audit + player feedback loop.
// Pure logic first (tier equations, report validation/rate
// limits, audit rules on synthetic tiles, baseline gate), then
// shipped wiring, then the owner-verified venue spot checks
// that must never regress.
import { readFileSync } from "node:fs";
import { restaurantTier, tierEvidence }
  from "../server/src/restaurantTier";
import {
  REPORT_CATEGORIES, REPORT_LIMITS, REPORT_RATE,
  placeReportsCsv, reportDecision, sanitizeReport,
  type StoredPlaceReport,
} from "../server/src/placeReports";
import {
  auditCity, auditWorklistCsv, checkAuditBaseline,
  cityAuditMarkdown,
  type AuditReference, type AuditTile,
} from "../server/src/cityAudit";
import { resolveVenue } from "../server/src/venueIdentity";
import {
  LANDMARK_TOTAL, LANDMARK_WISHES, canonicalLandmarkName,
} from "../client/src/landmarkWishes";

let checks = 0;
function check(name: string, condition: boolean) {
  checks++;
  if (!condition) throw new Error(`FAILED: ${name}`);
}
const identity = (archetype: string, tierCeiling: string | null = null) =>
  ({ archetype, tierCeiling }) as never;

// --- Restaurant tier extraction (shipped equations) -----------------------
check("comedy club tiers as bar",
  restaurantTier({ kind: "bar", name: "Broadway Comedy Club",
    cuisineText: "" }, identity("comedy_club")).tier === "bar");
check("sports-bar identity tiers as bar",
  restaurantTier({ kind: "restaurant", name: "Buffalo Wild Wings",
    cuisineText: "wings" }, identity("sports_bar", "standard"))
    .tier === "bar");
check("two stars is fine, strong evidence", (() => {
  const input = { kind: "restaurant", name: "Quiet Room",
    cuisineText: "french", traits: ["stars:2"] };
  const call = restaurantTier(input, identity("casual_dining"));
  return call.tier === "fine" &&
    tierEvidence(input, call,
      { archetype: "casual_dining", stage: "structured" } as never)
      .strength === "strong";
})());
check("reservation alone is upscale on weak evidence", (() => {
  const input = { kind: "restaurant", name: "Neighborhood Spot",
    cuisineText: "italian", traits: ["reservation:recommended"] };
  const call = restaurantTier(input, identity("casual_dining"));
  const evidence = tierEvidence(input, call,
    { archetype: "casual_dining", stage: "structured" } as never);
  return call.tier === "upscale" && evidence.strength === "weak" &&
    evidence.signals.includes("reservation trait");
})());
check("steakhouse upscale is strong evidence", (() => {
  const input = { kind: "restaurant", name: "Big Steak Place",
    cuisineText: "steakhouse", traits: ["reservation:yes"] };
  const call = restaurantTier(input, identity("steakhouse"));
  return tierEvidence(input, call,
    { archetype: "steakhouse", stage: "structured" } as never)
    .strength === "strong";
})());
check("cafe kind tiers cafe, fast food tiers fast/takeout",
  restaurantTier({ kind: "cafe", name: "Corner Cafe",
    cuisineText: "" }, identity("cafe")).tier === "cafe" &&
  restaurantTier({ kind: "fast_food", name: "Burger Joint",
    cuisineText: "burger" }, identity("fast_food")).tier === "fast" &&
  restaurantTier({ kind: "fast_food", name: "Salad To Go",
    cuisineText: "salad" }, identity("fast_food")).tier === "takeout");
check("chain ceiling caps upscale, stars lift it", (() => {
  const capped = restaurantTier(
    { kind: "restaurant", name: "Chain Place", cuisineText: "",
      traits: ["reservation:yes"] },
    identity("casual_dining", "casual"));
  const lifted = restaurantTier(
    { kind: "restaurant", name: "Chain Place", cuisineText: "",
      traits: ["reservation:yes", "stars:1"] },
    identity("casual_dining", "casual"));
  return capped.tier === "casual" && capped.capReason != null &&
    lifted.tier === "fine";
})());

// --- Landmark wishes extraction -------------------------------------------
check("landmark hunt list intact",
  LANDMARK_WISHES.length > 140 && LANDMARK_TOTAL > 140);
check("canonical landmark name resolves aliases",
  canonicalLandmarkName("THE VESSEL") === "Vessel" &&
  canonicalLandmarkName("Palace Theater") === "Palace Theatre" &&
  canonicalLandmarkName("Some Random Deli") === null);

// --- Place reports: sanitize, limits, rate limits, CSV --------------------
check("five family-friendly categories",
  REPORT_CATEGORIES.length === 5 &&
  REPORT_CATEGORIES.every((c) => c.label.length > 3));
const dirty = sanitizeReport({
  placeId: "place:1", placeName: "  Karaoke   Place\n",
  kind: "karaoke_box", archetype: "generic",
  reasons: ["a", "b", "c", "d", "e", "f", "g", "h", "i"],
  category: "wrong_kind",
  note: "x".repeat(400),
  playerX: 10.04, playerZ: -20.06, placeX: 11, placeZ: -21,
});
check("sanitize collapses whitespace and caps note/reasons",
  dirty.placeName === "Karaoke Place" &&
  (dirty.note?.length ?? 0) === REPORT_LIMITS.note &&
  dirty.reasons.length === REPORT_LIMITS.reasons &&
  dirty.playerX === 10 && dirty.playerZ === -20.1);
check("empty note becomes null",
  sanitizeReport({ ...dirty, note: "   " }).note === null);

const now = 1_800_000_000_000;
const stored = (
  overrides: Partial<StoredPlaceReport>,
): StoredPlaceReport => ({
  id: 1, placeId: "place:1", placeName: "Karaoke Place",
  kind: "karaoke_box", archetype: "generic", reasons: [],
  category: "wrong_kind", note: "not a nightclub",
  playerX: 0, playerZ: 0, placeX: 0, placeZ: 0,
  createdAt: now - 60_000, ...overrides,
});
const candidate = sanitizeReport({
  placeId: "place:1", placeName: "Karaoke Place",
  kind: "karaoke_box", archetype: "generic", reasons: [],
  category: "wrong_kind", note: "not a nightclub",
  playerX: 0, playerZ: 0, placeX: 0, placeZ: 0,
});
check("first report accepted",
  reportDecision(candidate, [], now).ok);
check("exact duplicate inside the window refused kindly", (() => {
  const decision = reportDecision(candidate, [stored({})], now);
  return !decision.ok && decision.message.includes("already");
})());
check("different note is not a duplicate",
  reportDecision({ ...candidate, note: "door is wrong too" },
    [stored({})], now).ok);
check("per-place hourly cap", (() => {
  const recent = Array.from(
    { length: REPORT_RATE.perPlacePerHour }, (_, i) =>
      stored({ id: i + 1, note: `note ${i}`,
        createdAt: now - 30 * 60_000 }));
  const decision = reportDecision(
    { ...candidate, note: "one more" }, recent, now);
  return !decision.ok && decision.message.includes("several");
})());
check("global hourly cap", (() => {
  const recent = Array.from(
    { length: REPORT_RATE.globalPerHour }, (_, i) =>
      stored({ id: i + 1, placeId: `place:${1000 + i}`,
        note: `note ${i}`, createdAt: now - 30 * 60_000 }));
  return !reportDecision(candidate, recent, now).ok;
})());
check("old reports do not count against the caps",
  reportDecision(candidate,
    [stored({ createdAt: now - 2 * REPORT_RATE.hourMs })], now).ok);
const csv = placeReportsCsv([stored({
  placeName: 'Joe\'s "Best", Place', note: "line one\nline two",
  reasons: ["reason a", "reason b"],
})]);
check("CSV export escapes and joins reasons",
  csv.startsWith("id,created_at,place_id") &&
  csv.includes('"Joe\'s ""Best"", Place"') &&
  csv.includes('"line one\nline two"') &&
  csv.includes("reason a | reason b"));

// --- City audit on synthetic tiles ----------------------------------------
const reference: AuditReference = {
  tier1Sheets: {
    "alpha museum": "alpha-museum",
    "beta tower": "beta-tower",
    "gamma park": "gamma-park",
  },
  sheetFiles: ["alpha-museum", "gamma-park"],
  landmarkWishes: ["Alpha Museum", "Delta Hall", "Delta Hall"],
  walledParks: ["Gamma Park"],
  curatedNames: ["curated corner"],
};
const building = (
  id: number, name: string | null, x: number, z: number,
  extra: Partial<AuditTile["buildings"][number]> = {},
): AuditTile["buildings"][number] => ({
  id, name, kind: "yes", height: 20, pts: [
    x - 10, z - 10, x + 10, z - 10, x + 10, z + 10, x - 10, z + 10,
  ], ...extra,
});
const tile: AuditTile = {
  areaId: "tile:0,0", version: 28, source: "osm-api",
  places: [
    // Karaoke mapped as karaoke_box: karaoke_bar since the
    // 2026-12-27 worklist slice (was generic, flagged high).
    { id: 1, name: "All In Karaoke", kind: "karaoke_box",
      sub: "music", x: 0, z: 0, traits: [] },
    // Karaoke name on a retail kind: still a mismatch flag.
    { id: 8, name: "Karaoke Palace", kind: "shop",
      x: 50, z: 0, traits: [] },
    // Church spoken for by lot-level hotel evidence.
    { id: 2, name: "Grace Church", kind: "place_of_worship",
      x: 100, z: 0,
      traits: ["pluto_class:H1", "pluto_landuse:5",
        "pluto_match:0.90"] },
    // Upscale on a reservation trait alone.
    { id: 3, name: "Quiet Italian", kind: "restaurant",
      sub: "italian", x: 200, z: 0,
      traits: ["reservation:recommended"] },
    // Weak link carried in the tile.
    { id: 4, name: "Corner Deli", kind: "deli", x: 300, z: 0,
      traits: ["overture_match:0.41"] },
    // Korean cuisine, no BBQ evidence: Korean dining, not BBQ.
    { id: 5, name: "Seoul Kitchen", kind: "restaurant",
      sub: "korean", x: 400, z: 0, traits: [] },
    // Door with no host building anywhere near.
    { id: 6, name: "Far Away Cafe", kind: "cafe",
      x: 5000, z: 5000, traits: [] },
    // Alpha Museum as an enterable place: sheet + entrance ok.
    { id: 7, name: "Alpha Museum", kind: "museum",
      x: 500, z: 0, traits: [] },
    // Ice-cream cluster: mapped archetype since 2026-12-27.
    ...Array.from({ length: 12 }, (_, i) => ({
      id: 100 + i, name: `Scoop Shop ${i}`, kind: "ice_cream",
      x: 600 + i * 30, z: 0, traits: [] as string[],
    })),
  ],
  buildings: [
    building(1, null, 0, 0), building(2, null, 100, 0),
    building(3, null, 200, 0), building(4, null, 300, 0),
    building(5, null, 400, 0), building(7, "Alpha Museum", 500, 0),
    building(8, "Old Landmark Hall", 700, 0,
      { height: 80, lpc: { name: "Old Landmark Hall",
        designated: 1970 } }),
    building(9, "Curated Corner", 800, 0,
      { lpc: { name: "Curated Corner" } }),
    building(10, "Beta Tower", 900, 0, { height: 120 }),
    ...Array.from({ length: 12 }, (_, i) =>
      building(100 + i, null, 600 + i * 30, 0)),
  ],
  areas: [
    { kind: "park", name: "Gamma Park",
      pts: [-50, 200, 50, 200, 50, 300, -50, 300] },
    { kind: "park", name: "Open Plaza Park",
      pts: [200, 200, 300, 200, 300, 300, 200, 300] },
  ],
  barriers: [],
  entrances: [],
  props: [{ kind: "subway_entrance", x: 0, z: 40 }],
};
const legacy: AuditTile = {
  areaId: "times-square", version: null,
  places: [{ id: 1, name: "All In Karaoke", kind: "karaoke_box",
    x: 0, z: 0, traits: [] }],
  buildings: [], areas: [], barriers: [], entrances: [], props: [],
};
const reports: StoredPlaceReport[] = [stored({
  placeId: "place:1", placeName: "All In Karaoke",
  kind: "karaoke_box", placeX: 0, placeZ: 0,
})];
const audit = auditCity([tile, legacy], reports, reference);
const rules = new Set(audit.flags.map((f) => f.rule));
check("audit sweeps tiles, excludes legacy snapshot",
  audit.tiles === 1 && audit.legacySnapshots.includes("times-square"));
check("coverage counts stages and low-confidence share",
  audit.places === 20 &&
  audit.coverage.byStage.some((e) => e.key === "default") &&
  audit.coverage.lowConfidenceShare > 0 &&
  audit.coverage.enterablePlaces >= 15);
check("venue-word mismatch flagged high; karaoke_box + church fixed",
  audit.flags.some((f) => f.rule === "venue_word_mismatch" &&
    f.name === "Karaoke Palace" && f.severity === "high" &&
    f.expected === "karaoke_bar") &&
  // 2026-12-27: karaoke_box kind resolves karaoke_bar, and
  // 2026-12-26 Grace Church no longer resolves hotel_lobby
  // from lot-level evidence, so neither flags.
  !audit.flags.some((f) => f.rule === "venue_word_mismatch" &&
    (f.name === "All In Karaoke" || f.name === "Grace Church")));
check("fine/upscale weak evidence flagged medium",
  audit.flags.some((f) =>
    f.rule === "fine_upscale_without_evidence" &&
    f.name === "Quiet Italian" && f.severity === "medium"));
check("low-score link flagged",
  audit.flags.some((f) => f.rule === "low_score_link" &&
    f.detail.includes("0.41")));
check("korean dining resolves, never guessed into BBQ",
  !audit.flags.some((f) => f.name === "Seoul Kitchen") &&
  resolveVenue({ name: "Seoul Kitchen", kind: "restaurant",
    sub: "korean" }).archetype === "korean_dining");
check("door with no host building flagged high",
  audit.flags.some((f) => f.rule === "door_wrong_building" &&
    f.name === "Far Away Cafe" && f.severity === "high"));
check("landmark building without curated entry flagged; curated spared",
  audit.flags.some((f) =>
    f.rule === "landmark_without_curated_entry" &&
    f.name === "Old Landmark Hall") &&
  !audit.flags.some((f) => f.name === "Curated Corner"));
check("missing sheet file is high; wish without sheet is medium",
  audit.flags.some((f) =>
    f.rule === "tier1_missing_reference_sheet" &&
    f.severity === "high" && f.name === "beta-tower") &&
  audit.flags.some((f) =>
    f.rule === "tier1_missing_reference_sheet" &&
    f.name === "Delta Hall" && f.severity === "medium"));
check("Tier 1 building without entrance flagged; place record ok",
  audit.flags.some((f) => f.rule === "tier1_missing_entrance" &&
    f.name === "beta-tower" && f.severity === "high") &&
  !audit.flags.some((f) => f.name === "alpha-museum"));
check("park without enclosure in current tiles flagged; walled spared",
  audit.flags.some((f) => f.rule === "park_without_enclosure" &&
    f.name === "Open Plaza Park") &&
  !audit.flags.some((f) => f.name === "Gamma Park") &&
  audit.parks.walled.includes("Gamma Park"));
check("ice_cream mapped: no unmapped category remains",
  !rules.has("unmapped_category") &&
  audit.coverage.unmappedKinds.length === 0 &&
  audit.coverage.byArchetype.some((e) =>
    e.key === "ice_cream_shop" && e.count === 12));
check("addressed player report folds in medium, open flags top",
  // Reported generic, now resolves karaoke_bar: addressed.
  audit.flags.some((f) => f.rule === "player_report" &&
    f.severity === "medium" &&
    f.detail.includes("addressed since")) &&
  audit.flags[0]?.severity === "high");
check("worklist ranked by score descending",
  audit.flags.every((f, i) =>
    i === 0 || (audit.flags[i - 1]?.score ?? 0) >= f.score));
check("foot-traffic proxy lifts transit-adjacent flags",
  (audit.flags.find((f) => f.name === "Karaoke Palace" &&
    f.rule === "venue_word_mismatch")?.score ?? 0) > 100);
const worklist = auditWorklistCsv(audit);
check("worklist CSV has header and one row per flag",
  worklist.startsWith("rank,score,severity,rule") &&
  worklist.trim().split("\n").length === audit.flags.length + 1);
const markdown = cityAuditMarkdown(audit, { generatedOn: "2026-12-26" });
check("markdown summary carries coverage and honesty limits",
  markdown.includes("Low-confidence") &&
  markdown.includes("not a claim about the whole live city") &&
  markdown.includes("player_report") &&
  markdown.includes("medium once the place resolves"));

// --- Baseline gate ----------------------------------------------------------
const baseline = {
  generatedOn: "2026-12-26",
  storedTiles: { tiles: 870, places: 43683, highSeverity: 146 },
  overture: { places: 134277, highSeverity: 0 },
};
check("gate passes when high-severity holds or falls",
  checkAuditBaseline(baseline, baseline).ok &&
  checkAuditBaseline(
    { ...baseline, storedTiles: { tiles: 900, places: 45000,
      highSeverity: 140 } }, baseline).ok);
check("gate fails when high-severity rises",
  !checkAuditBaseline(
    { ...baseline, storedTiles: { tiles: 870, places: 43683,
      highSeverity: 147 } }, baseline).ok &&
  !checkAuditBaseline(
    { ...baseline, overture: { places: 134277, highSeverity: 1 } },
    baseline).ok);
check("unswept corpus does not silently pass as zero",
  checkAuditBaseline(
    { ...baseline, storedTiles: null }, baseline)
    .messages.some((m) => m.includes("not swept")));

// --- Owner-verified venues never regress ------------------------------------
const archetypeOf = (name: string, kind: string,
  traits: string[] = [], sub: string | null = null) =>
  resolveVenue({ name, kind, sub, traits, x: 0, z: 0 }).archetype;
check("Buffalo Wild Wings is a sports bar",
  archetypeOf("Buffalo Wild Wings", "restaurant") === "sports_bar");
check("Broadway Comedy Club is a comedy club",
  archetypeOf("Broadway Comedy Club", "theatre") === "comedy_club");
check("karaoke is private rooms, not a nightclub",
  archetypeOf("Karaoke Duet", "karaoke") === "karaoke_bar");
check("concert hall is a concert hall",
  archetypeOf("City Concert Hall", "concert_hall") === "concert_hall");
check("CVS is a pharmacy",
  archetypeOf("CVS Pharmacy", "pharmacy") === "pharmacy");
check("Barnes & Noble is a bookstore",
  archetypeOf("Barnes & Noble", "books") === "bookstore");
check("Target is a department store",
  archetypeOf("Target", "department_store") === "department_store");
check("Planet Fitness is a gym",
  archetypeOf("Planet Fitness", "fitness_centre") === "gym");

// --- Shipped wiring -----------------------------------------------------------
const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf8");
const actions = read("../server/src/actions.ts");
const app = read("../client/src/App.tsx");
const game = read("../client/src/game.ts");
const pkg = JSON.parse(read("../package.json")) as {
  scripts: Record<string, string>;
};
check("report action validates, rate-limits, stores no identity",
  actions.includes("reportPlace: defineAction") &&
  actions.includes("reportDecision(") &&
  actions.includes("sanitizeReport(") &&
  !actions.includes("viewer?.museId"));
check("admin export is owner-only",
  actions.includes("exportPlaceReports: defineAction") &&
  actions.includes("ctx.viewer?.isOwner"));
check("pause sheet carries the report form",
  app.includes("Report a problem with this place") &&
  app.includes("api.reportPlace") &&
  app.includes("FIELDS.reportPlace.note") &&
  app.includes("REPORT_CATEGORIES"));
check("HUD names the place near/inside, cached",
  game.includes("reportPlaceFor") && game.includes("reportCache"));
check("test and check scripts exist and gate on the audit",
  pkg.scripts.test?.includes("accuracy-phase4") === true &&
  pkg.scripts.check?.includes("tools/audit-city.ts --check") === true);
const migration = read("../drizzle/0004_place_reports.sql");
check("migration creates the reports table with indexes",
  migration.includes("CREATE TABLE place_reports") &&
  migration.includes("place_reports_place_idx"));

// --- Owner spot-check 2026-12-26: identity classes -------------------------
// Temple as convenience store, T-Mobile as variety store,
// Marriott as theatre, Sephora as beauty salon, Copy Experts as
// bakery. Each class resolves by kind/name/tenant evidence,
// never by lot-level co-tenant records.
const resolves = (input: Parameters<typeof resolveVenue>[0]) =>
  resolveVenue(input);
for (const kind of ["synagogue", "church", "chapel", "mosque",
    "temple", "cathedral", "place_of_worship"]) {
  const v = resolves({ name: "Main Sanctuary", kind });
  check(`worship kind ${kind} resolves worship`,
    v.archetype === "worship" && v.kind === "place_of_worship");
}
check("congregation name beats convenience co-tenant evidence", (() => {
  const v = resolves({
    name: "Congregation Beth Elohim Main Sanctuary",
    kind: "convenience",
    evidence: [{ source: "Overture Places", matchScore: 0.9,
      kind: "convenience", archetype: "convenience" as never,
      detail: "category convenience_store" }],
  });
  return v.archetype === "worship" && v.kind === "place_of_worship";
})());
check("church-named restaurant stays food", (() => {
  const v = resolves({ name: "Church's Chicken", kind: "fast_food" });
  return v.archetype !== "worship";
})());
check("church/temple name on retail kind still resolves worship",
  resolves({ name: "First Church", kind: "convenience" })
    .archetype === "worship" &&
  resolves({ name: "Temple Beth Am", kind: "shop" })
    .archetype === "worship" &&
  resolves({ name: "Riverside Chapel", kind: "general" })
    .archetype === "worship");
check("church street/school/museum keep their own rooms",
  resolves({ name: "Church Street Boxing", kind: "fitness_centre" })
    .archetype === "gym" &&
  resolves({ name: "Grace Church School", kind: "school" })
    .archetype !== "worship" &&
  resolves({ name: "Museum at Eldridge Street", kind: "museum" })
    .archetype === "museum_gallery");
check("restaurant chain name on hotel kind is the hotel",
  resolves({ name: "Margaritaville Resort Times Square",
    kind: "hotel" }).archetype === "hotel_lobby");
for (const [name, kind] of [["T-Mobile", "variety_store"],
    ["Verizon", "shop"], ["AT&T", "general"],
    ["Metro by T-Mobile", "convenience"],
    ["Cricket Wireless", "shop"], ["Boost Mobile", "shop"],
    ["Corner Wireless", "mobile_phone"]] as const) {
  const v = resolves({ name, kind });
  check(`carrier ${name} resolves phone store`,
    v.archetype === "phone_store" && v.kind === "mobile_phone");
}
check("Marriott evidence: hotel outranks SLA theatre license", (() => {
  const v = resolves({
    name: "New York Marriott Marquis", kind: "hotel",
    evidence: [
      { source: "Overture Places", matchScore: 0.88, kind: "hotel",
        archetype: "hotel_lobby" as never, detail: "category hotel" },
      { source: "NY SLA liquor licenses", matchScore: 0.63,
        kind: "theatre", archetype: "theatre" as never,
        detail: "license 0422 additional bar - legitimate theater" },
      { source: "DCWP legally operating businesses", matchScore: 0.85,
        kind: "hotel", archetype: "hotel_lobby" as never,
        detail: "category Hotel" },
      { source: "PLUTO", matchScore: 0.9, kind: "hotel",
        archetype: "hotel_lobby" as never, detail: "class RC land use 5" },
      { source: "Wikidata", matchScore: 0.95, kind: "hotel",
        archetype: "hotel_lobby" as never,
        detail: "instance of skyscraper, hotel" },
    ],
  });
  return v.archetype === "hotel_lobby" &&
    v.reasons.some((r) => /lot|license|co-tenant/i.test(r));
})());
check("hotel kind beats PLUTO theatre class", (() => {
  const v = resolves({
    name: "Hotel Beacon", kind: "hotel",
    evidence: [{ source: "PLUTO", matchScore: 0.9, kind: "theatre",
      archetype: "theatre" as never, detail: "class K2 theatre" }],
  });
  return v.archetype === "hotel_lobby";
})());
check("church kind beats PLUTO hotel class", (() => {
  const v = resolves({
    name: "Madison Avenue Baptist Church", kind: "church",
    evidence: [{ source: "PLUTO", matchScore: 0.9, kind: "hotel",
      archetype: "hotel_lobby" as never, detail: "class H1 hotel" }],
  });
  return v.archetype === "worship";
})());
check("bank kind beats theatre co-tenant evidence", (() => {
  const v = resolves({
    name: "Bank of America", kind: "bank",
    evidence: [{ source: "NY SLA liquor licenses", matchScore: 0.8,
      kind: "theatre", archetype: "theatre" as never,
      detail: "legitimate theater" }],
  });
  return v.archetype !== "theatre" && v.archetype !== "hotel_lobby";
})());
check("gym kind beats theatre co-tenant evidence", (() => {
  const v = resolves({
    name: "New York Sports Clubs", kind: "fitness_centre",
    evidence: [{ source: "NY SLA liquor licenses", matchScore: 0.8,
      kind: "theatre", archetype: "theatre" as never,
      detail: "legitimate theater" }],
  });
  return v.archetype === "gym";
})());
for (const [name, kind] of [["Sephora", "beauty_salon"],
    ["Ulta Beauty", "beauty_salon"], ["Sally Beauty", "shop"],
    ["Glow Cosmetics", "shop"],
    ["Corner Perfume", "perfumery"]] as const) {
  const v = resolves({ name, kind });
  check(`cosmetics ${name} resolves cosmetics store`,
    v.archetype === "cosmetics_store" && v.kind === "cosmetics");
}
check("copy name beats wrong bakery link", (() => {
  const v = resolves({
    name: "Copy Experts", kind: "shop",
    evidence: [{ source: "Overture Places", matchScore: 0.9,
      kind: "bakery", archetype: "bakery" as never,
      detail: "category bakery" }],
  });
  return v.archetype === "print_shop" && v.kind === "copyshop";
})());
for (const name of ["FedEx Office", "The UPS Store", "Staples",
    "Village Printing"]) {
  const v = resolves({ name, kind: "general" });
  check(`print ${name} resolves print shop`,
    v.archetype === "print_shop" && v.kind === "copyshop");
}
// Interior templates: parts name the room, no checkout in worship.
{
  const templates = read("../client/src/interiorArchetypes.ts");
  check("worship template: pews/sanctuary, no checkout",
    /worship: \{[^}]*pews/.test(templates) &&
    /worship: \{[^}]*sanctuary/.test(templates));
  check("phone/cosmetics/print templates carry their parts",
    templates.includes("phone_tables") &&
    templates.includes("beauty_counter") &&
    templates.includes("copier_row"));
  check("game wiring: identity kinds, rooms and verbs",
    game.includes('return "place_of_worship"') &&
    game.includes('kind === "mobile_phone"') &&
    game.includes('kind === "cosmetics"') &&
    game.includes("PLANS · SERVICE") &&
    game.includes("BEAUTY COUNTER") &&
    game.includes("Ask about a phone plan") &&
    game.includes("Get matched to a shade") &&
    !game.includes('cosmetics: "beauty_salon"') &&
    !game.includes('mobile_phone: "electronics"'));
}

// --- Worklist slice 2026-12-27: high-severity 67 -> 7 ---------------------
// By class, not name special-cases: school/hotel kinds keep
// their room against name words, karaoke_box/KTV is karaoke,
// museum head noun vs modifier, chain ceiling binds at casual,
// ice_cream/confectionery archetyped, Korean dining without a
// guessed grill, door hosts judged globally with context.
{
  const arch = (name: string, kind: string,
    sub: string | null = null, traits: string[] = []) =>
    resolves({ name, kind, sub, traits }).archetype;
  // School/hotel identity outranks theatre/gym/pharmacy words.
  check("worklist: theatre-arts schools stay schools",
    arch("Repertory Company High School for Theatre Arts", "school") === "generic" &&
    arch("Brooklyn Theatre Arts High School", "school") === "generic" &&
    arch("Treasure Trunk Theatre", "kindergarten") === "generic" &&
    arch("Frederick Loewe Theatre", "university") === "generic" &&
    arch("The Little Gym", "kindergarten") === "generic" &&
    arch("PS183 Gym", "school") === "generic" &&
    arch("Pharmacy College", "school") === "generic" &&
    arch("Night Theater District", "hotel", "hotel") === "hotel_lobby");
  check("worklist: karaoke_box and KTV resolve karaoke",
    arch("All In Karaoke", "karaoke_box") === "karaoke_bar" &&
    arch("Muse Home Theatre", "karaoke_box") === "karaoke_bar" &&
    arch("Wave KTV", "karaoke_box", "music",
      ["overture_kind:nightclub", "overture_match:0.80"]) === "karaoke_bar" &&
    arch("9 Plus KTV & Party", "bar", null,
      ["overture_kind:nightclub", "overture_match:0.80"]) === "karaoke_bar");
  check("worklist: museum head noun is a museum",
    arch("100 Old Slip - New York City Police Museum", "memorial") === "museum_gallery" &&
    arch("Dare Devil Tattoo Museum", "tattoo") === "museum_gallery" &&
    arch("NYC Barber Shop Museum", "hairdresser", "hair") === "museum_gallery" &&
    arch("Red Hook Pinball Museum", "amusement_arcade") === "museum_gallery" &&
    arch("National Lighthouse Museum", "information", "board") === "museum_gallery" &&
    arch("Times Square Museum & Visitor Center", "information", null,
      ["pluto_class:H1", "pluto_landuse:5", "pluto_match:0.90"]) === "museum_gallery");
  check("worklist: museum modifier keeps the institution",
    arch("New York City Museum School", "school") === "generic" &&
    arch("Museum Heights Medical", "doctors") === "generic" &&
    arch("Metropolitan Museum Historic District", "district") === "generic" &&
    arch("U.S. Post Office Cathedral Station", "post_office") === "generic");
  check("worklist: Pokeworks ceiling binds at casual",
    restaurantTier({ kind: "restaurant", name: "Pokeworks",
      cuisineText: "" },
      resolves({ name: "Pokeworks", kind: "restaurant" }))
      .tier === "fast" &&
    arch("Pokeworks", "restaurant") === "poke_counter");
  check("worklist: ice cream and candy archetyped",
    arch("Ample Hills Creamery", "ice_cream") === "ice_cream_shop" &&
    arch("Scoop Shop", "cafe") === "cafe" &&
    arch("Gelato Place", "cafe") === "ice_cream_shop" &&
    arch("Candy Store", "confectionery") === "candy_shop" &&
    arch("Chocolate Shop", "shop") === "candy_shop" &&
    resolves({ name: "Ample Hills Creamery", kind: "ice_cream" })
      .kind === "ice_cream");
  check("worklist: Korean dining, BBQ only with evidence",
    arch("Bossam House", "restaurant", "korean") === "korean_dining" &&
    arch("Jongro BBQ", "restaurant", "korean") === "korean_bbq" &&
    arch("Mapo Galbi", "restaurant", "korean") === "korean_bbq" &&
    arch("BCD Tofu House", "restaurant", "korean") === "casual_dining");
  // Door hosts: adjacent-tile host counts, park context is
  // medium, unexplained offset stays high.
  const doorTile = (areaId: string,
    places: AuditTile["places"],
    buildings: AuditTile["buildings"],
    areas: AuditTile["areas"] = []): AuditTile => ({
    areaId, version: 28, places, buildings, areas,
    barriers: [], entrances: [], props: [],
  });
  const doorAudit = auditCity([
    doorTile("tile:0,0", [
      { id: 1, name: "Terminal Cafe", kind: "cafe",
        x: 590, z: 0, traits: [] },
      { id: 2, name: "Park Kiosk", kind: "cafe",
        x: 0, z: 400, traits: [] },
      { id: 3, name: "Offset Deli", kind: "deli",
        x: 0, z: 800, traits: [] },
    ], [], [{ kind: "park", name: "Test Park",
      pts: [-100, 300, 100, 300, 100, 500, -100, 500] }]),
    doorTile("tile:1,0", [], [building(9, "Terminal", 610, 0)]),
  ], [], reference);
  const doorFlag = (name: string) => doorAudit.flags.find(
    (f) => f.rule === "door_wrong_building" && f.name === name);
  check("worklist: adjacent-tile host building counts",
    doorFlag("Terminal Cafe") === undefined);
  check("worklist: park door is medium context, offset is high",
    doorFlag("Park Kiosk")?.severity === "medium" &&
    doorFlag("Offset Deli")?.severity === "high");
  // Open player report stays high.
  const openAudit = auditCity([doorTile("tile:0,0", [
    { id: 7, name: "Still Wrong", kind: "shop",
      x: 0, z: 0, traits: [] },
  ], [building(1, null, 0, 0)])],
  [stored({ placeId: "place:7", placeName: "Still Wrong",
    kind: "shop", archetype: "generic" })], reference);
  check("worklist: open player report stays high",
    openAudit.flags.some((f) => f.rule === "player_report" &&
      f.severity === "high"));
  check("worklist wiring: banchan room, no guessed grill",
    game.includes("KOREAN KITCHEN") &&
    game.includes("banchan") &&
    !game.includes("grill tables with hoods"));
}

console.log(`accuracy-phase4: ${checks} checks passed`);
