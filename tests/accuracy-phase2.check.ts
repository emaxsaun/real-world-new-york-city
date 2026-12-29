// Phase 2 checks for the accuracy brief (docs/ACCURACY_PLAN.md):
// the venue identity pipeline. Curated overrides win, the brand
// dictionary caps tier, structured open data merges only above an
// explicit match score, heuristics are the fallback, and the
// category default is generic at low confidence. Every resolved
// venue carries {archetype, tier, sources[], confidence,
// reasons[]}. Interior templates are data with reusable room
// parts, golden-snapshotted so migrated rooms cannot drift.
//
// Run: bun tests/accuracy-phase2.check.ts

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  CURATED_VENUE_OVERRIDES, KNOWN_CHAINS,
} from "../server/src/venueData";
import {
  capTierForIdentity, matchChain, MIN_MATCH_SCORE, resolveVenue,
  scoreVenueMatch, type VenueInput,
} from "../server/src/venueIdentity";
import { enrichPlacesWithVenueSources } from "../server/src/venueSources";
import {
  ADDITIVE_PART_KINDS, INTERIOR_TEMPLATES, planInterior,
} from "../client/src/interiorArchetypes";
import { normalizedPlaceKind } from "../client/src/game";

let checks = 0;
function check(name: string, condition: unknown): void {
  checks++;
  if (!condition) throw new Error(`FAILED: ${name}`);
  console.log(`ok - ${name}`);
}

const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
const actions = readFileSync(
  new URL("../server/src/actions.ts", import.meta.url), "utf8");

// --- Curated overrides -----------------------------------------------------

{
  const bww = resolveVenue({
    id: 6426977889, name: "Buffalo Wild Wings", kind: "restaurant",
  });
  check("curated: BWW by id is sports_bar", bww.archetype === "sports_bar");
  check("curated: BWW stage is curated", bww.stage === "curated");
  check("curated: BWW tier is bar", bww.tier === "bar");
  const bcc = resolveVenue({
    id: 2714986494, name: "Broadway Comedy Club",
    address: "318 West 53rd Street", kind: "bar", sub: "comedy",
  });
  check("curated: Broadway Comedy Club is comedy_club",
    bcc.archetype === "comedy_club" && bcc.kind === "comedy_club");
  const bccByAddress = resolveVenue({
    name: "Broadway Comedy Club", address: "318 W 53rd St", kind: "bar",
  });
  check("curated: name+address matches with abbreviations",
    bccByAddress.stage === "curated" &&
    bccByAddress.archetype === "comedy_club");
  const wrongAddress = resolveVenue({
    name: "Apollo Theater", address: "999 West 1st Street", kind: "shop",
  });
  check("curated: same name at wrong address does not inherit override",
    wrongAddress.stage !== "curated");
  for (const override of CURATED_VENUE_OVERRIDES) {
    const r = resolveVenue({
      id: override.id ?? null, name: override.name,
      address: override.address ?? null, kind: override.kind,
    });
    check(`curated: ${override.name} resolves ${override.archetype}`,
      r.archetype === override.archetype && r.stage === "curated");
    check(`curated: ${override.name} carries source/verifiedOn/confidence`,
      !!override.source && !!override.verifiedOn && !!override.confidence);
  }
}

// --- Brand dictionary + tier ceilings --------------------------------------

{
  check("brand: dictionary is seeded broadly", KNOWN_CHAINS.length >= 80);
  for (const chain of KNOWN_CHAINS) {
    const r = resolveVenue({ name: chain.name, kind: "shop" });
    check(`brand: ${chain.name} resolves ${chain.archetype}`,
      r.archetype === chain.archetype &&
      (r.stage === "brand" || r.stage === "curated"));
    // Weak fine/upscale signals never lift a chain above its
    // ceiling. An upscale ceiling (rodizio/fondue chains) caps
    // fine at upscale and leaves upscale itself alone.
    const rank: Record<string, number> = {
      fine: 5, upscale: 4, casual: 3, standard: 3, cafe: 2,
      takeout: 2, fast: 1, bar: 1,
    };
    for (const weak of ["fine", "upscale"] as const) {
      const capped = capTierForIdentity(weak, r, { stars: 0 });
      check(`brand: ${chain.name} ${weak} capped at ${chain.tierCeiling}`,
        (rank[capped.tier] ?? 9) <= (rank[chain.tierCeiling] ?? 0) &&
        (weak === chain.tierCeiling || !!capped.reason));
    }
    const lifted = capTierForIdentity("fine", r, { stars: 2 });
    check(`brand: ${chain.name} explicit stars lift ceiling with reason`,
      lifted.tier === "fine" && /explicit evidence/.test(lifted.reason ?? ""));
    check(`brand: ${chain.name} carries source/verifiedOn/confidence`,
      !!chain.source && !!chain.verifiedOn && !!chain.confidence);
  }
  const byWikidata = resolveVenue({
    name: "CVS", kind: "shop", traits: ["brand:wikidata:Q2078880"],
  });
  check("brand: brand:wikidata matches pharmacy",
    byWikidata.archetype === "pharmacy" &&
    byWikidata.reasons.some((r) => r.includes("brand:wikidata")));
  check("brand: Target Practice is not Target",
    matchChain("Target Practice Range") == null);
  check("brand: McDonaldsville is not McDonald's",
    matchChain("McDonaldsville Diner") == null);
  check("brand: Buffalo Wild Wings GO matches",
    matchChain("Buffalo Wild Wings GO")?.archetype === "sports_bar");
  // Tile-load kind normalization uses identity first for chains.
  const kindOf = (name: string, kind = "shop") =>
    normalizedPlaceKind({ name, kind, sub: null });
  check("kind: CVS -> pharmacy", kindOf("CVS Pharmacy") === "pharmacy");
  check("kind: Target -> department_store",
    kindOf("Target", "supermarket") === "department_store");
  check("kind: Barnes & Noble -> books",
    kindOf("Barnes & Noble") === "books");
  check("kind: Planet Fitness -> fitness_centre",
    kindOf("Planet Fitness") === "fitness_centre");
  check("kind: Supercuts -> hairdresser",
    kindOf("Supercuts") === "hairdresser");
  check("kind: AMC -> cinema", kindOf("AMC Empire 25") === "cinema");
  check("kind: Trader Joe's -> supermarket",
    kindOf("Trader Joe's") === "supermarket");
}

// --- Match scoring ----------------------------------------------------------

{
  const exact = scoreVenueMatch(
    { name: "Joe's Pizza", address: "100 Main Street", x: 0, z: 0 },
    { name: "Joe's Pizza", address: "100 Main St", x: 10, z: 0 });
  check("match: exact name/address/near accepted",
    exact.accepted && exact.score >= MIN_MATCH_SCORE);
  const wrongTenant = scoreVenueMatch(
    { name: "Joe's Pizza", address: "100 Main Street",
      bbl: "1000010001", x: 0, z: 0 },
    { name: "Sushi Palace", address: "100 Main Street",
      bbl: "1000010001", x: 5, z: 0 });
  check("match: same address/BBL, different tenant rejected",
    !wrongTenant.accepted &&
    wrongTenant.reasons.some((r) => r.includes("no tenant proof")));
  const lot = scoreVenueMatch(
    { name: "Joe's Pizza", address: "100 Main Street",
      bbl: "1000010001", x: 0, z: 0 },
    { name: "", address: "100 Main Street", bbl: "1000010001", x: 5, z: 0 },
    { lotLevel: true });
  check("match: lot-level PLUTO accepts by BBL/address", lot.accepted);
  const weak = scoreVenueMatch(
    { name: "Joe's Pizza", x: 0, z: 0 },
    { name: "Joe's Pizza", x: 400, z: 0 });
  check("match: distant candidate below threshold discarded",
    !weak.accepted && weak.score < MIN_MATCH_SCORE);
}

// --- Structured evidence ----------------------------------------------------

{
  const cases: [string, VenueInput, string][] = [
    ["Overture theatre",
      { name: "Some Hall", kind: "shop",
        traits: ["overture_kind:theatre", "overture_match:0.92"] },
      "theatre"],
    ["SLA legitimate theatre",
      { name: "Some Hall", kind: "shop",
        traits: ["sla_description:Legitimate theatre",
          "sla_class:0373", "sla_match:0.91"] },
      "theatre"],
    ["SLA cabaret",
      { name: "Some Room", kind: "bar",
        traits: ["sla_description:Cabaret", "sla_class:0417",
          "sla_match:0.91"] },
      "music_venue"],
    ["SLA hotel",
      { name: "Some Hotel", kind: "shop",
        traits: ["sla_description:Hotel", "sla_class:0343",
          "sla_match:0.91"] },
      "hotel_lobby"],
    ["SLA drug store",
      { name: "Some Drugs", kind: "shop",
        traits: ["sla_description:Drug Store", "sla_class:0082",
          "sla_match:0.91"] },
      "pharmacy"],
    ["SLA restaurant",
      { name: "Corner Deli", kind: "shop",
        traits: ["sla_description:Restaurant", "sla_class:0340",
          "sla_match:0.91"] },
      "casual_dining"],
    ["DCWP electronics",
      { name: "Some Electronics", kind: "shop",
        traits: ["dcwp_category:Electronics Store", "dcwp_match:0.90"] },
      "retail"],
    ["DCWP hotel",
      { name: "Some Hotel", kind: "shop",
        traits: ["dcwp_category:Hotel", "dcwp_match:0.90"] },
      "hotel_lobby"],
    ["PLUTO class J",
      { name: "Some Hall", kind: "shop",
        traits: ["pluto_class:J7", "pluto_landuse:07",
          "pluto_bbl:1000010001", "pluto_match:0.90"] },
      "theatre"],
    ["PLUTO class H",
      { name: "Some Building", kind: "shop",
        traits: ["pluto_class:H2", "pluto_landuse:05",
          "pluto_bbl:1000010002", "pluto_match:0.90"] },
      "hotel_lobby"],
    ["Wikidata concert hall",
      { name: "Some Hall", kind: "shop",
        traits: ["wikidata_instance:concert hall",
          "wikidata_match:0.95"] },
      "concert_hall"],
    ["DOHMH caller evidence",
      { name: "Corner Deli", kind: "restaurant",
        evidence: [{
          source: "DOHMH restaurant inspections", matchScore: 0.93,
          archetype: "casual_dining", subtype: "Delicatessen",
          detail: "DOHMH Delicatessen grade A",
        }] },
      "casual_dining"],
  ];
  for (const [label, input, archetype] of cases) {
    const r = resolveVenue(input);
    check(`structured: ${label} -> ${archetype}`,
      r.archetype === archetype && r.stage === "structured" &&
      r.reasons.length > 0);
  }
  const plutoGeneric = resolveVenue({
    name: "Some Shop", kind: "shop",
    traits: ["pluto_class:K2", "pluto_landuse:05",
      "pluto_bbl:1000010003", "pluto_match:0.90"],
  });
  check("structured: ordinary PLUTO lot invents no archetype",
    plutoGeneric.archetype === "generic" &&
    plutoGeneric.confidence === "low");
  const weakSla = resolveVenue({
    name: "Corner Deli", kind: "shop",
    traits: ["sla_description:Restaurant", "sla_match:0.40"],
  });
  check("structured: weak SLA link discarded with reason",
    weakSla.archetype === "generic" &&
    weakSla.reasons.some((r) => r.includes("discarded")));
  const weakOverture = resolveVenue({
    name: "Some Hall", kind: "shop",
    traits: ["overture_kind:theatre", "overture_match:0.30"],
  });
  check("structured: weak Overture link discarded with reason",
    weakOverture.archetype === "generic" &&
    weakOverture.reasons.some((r) => r.includes("discarded")));
}

// --- Heuristics + default ---------------------------------------------------

{
  const cases: [VenueInput, string][] = [
    [{ name: "Starlight Karaoke", kind: "bar" }, "karaoke_bar"],
    [{ name: "Blue Note Jazz Club", kind: "nightclub" }, "music_venue"],
    [{ name: "Carnegie Hall", kind: "theatre", sub: "concert_hall" },
      "concert_hall"],
    [{ name: "City Museum", kind: "shop" }, "museum_gallery"],
    [{ name: "Grand Hotel", kind: "shop" }, "hotel_lobby"],
    [{ name: "Iron Gym", kind: "shop" }, "gym"],
    [{ name: "Sharp Barber Shop", kind: "shop" }, "barber_salon"],
    [{ name: "Corner Bookstore", kind: "shop" }, "bookstore"],
    [{ name: "Grand Department Store", kind: "shop" }, "department_store"],
    [{ name: "Corner Pharmacy", kind: "shop" }, "pharmacy"],
    [{ name: "The Sports Bar", kind: "bar" }, "sports_bar"],
    [{ name: "Laugh Factory Comedy Club", kind: "bar" }, "comedy_club"],
  ];
  for (const [input, archetype] of cases) {
    const r = resolveVenue(input);
    check(`heuristic: ${input.name} -> ${archetype}`,
      r.archetype === archetype && r.reasons.length > 0);
  }
  const comedyBookstore = resolveVenue({
    name: "The Comedy Bookstore", kind: "books",
  });
  check("heuristic: comedy bookstore is not a comedy club",
    comedyBookstore.archetype === "bookstore");
  const fallback = resolveVenue({ name: "Mystery Place", kind: "shop" });
  check("default: generic archetype, low confidence, reasons present",
    fallback.archetype === "generic" && fallback.confidence === "low" &&
    fallback.stage === "default" && fallback.reasons.length > 0 &&
    fallback.sources.length > 0);
}

// --- Regression: broad nightlife category vs specific identity -------------
//
// Owner retest 2026-12-26: karaoke places and concert halls he
// knows in real life became generic nightclubs, which does not
// happen on the live Render/Fly build. Cause, demonstrated
// against the shipped Overture extract: Overture's category for
// karaoke bars, concert halls and music halls alike is the
// broad "nightclub" (sub "music") — 44 of its 53 karaoke-named
// records, Merkin/Kaufmann/Lefrak concert halls, Radio City and
// Music Hall of Williamsburg included. Phase 2 began carrying
// that category as scored structured evidence for every place,
// and the resolver picked the deciding evidence by match score
// alone, so the broad category (exact-name match ~0.95) outranked
// the specific identity (OSM subtype 0.85, or the name heuristic,
// which only outranked OSM-kind evidence). Specificity now
// decides before match score. Fixtures below use the actual
// evidence shapes; no name is special-cased in the resolver.

{
  const overtureNightclub = (match: string) => [
    "overture_kind:nightclub", "overture_sub:music",
    `overture_match:${match}`,
  ];
  const cases: [string, VenueInput, string, string][] = [
    // Karaoke: every shape the extract and OSM actually carry.
    ["karaoke name, OSM bar, Overture nightclub",
      { name: "Karaoke Duet 35", kind: "bar",
        traits: overtureNightclub("0.95") },
      "karaoke_bar", "bar"],
    ["karaoke name, OSM nightclub, Overture nightclub",
      { name: "Gagopa Karaoke", kind: "nightclub",
        traits: overtureNightclub("0.93") },
      "karaoke_bar", "bar"],
    ["karaoke subtype, OSM nightclub, Overture nightclub",
      { name: "Sing Sing", kind: "nightclub", sub: "karaoke",
        traits: overtureNightclub("0.90") },
      "karaoke_bar", "bar"],
    ["karaoke name, OSM restaurant, SLA restaurant license",
      { name: "California Red Karaoke", kind: "restaurant",
        traits: ["sla_description:Restaurant", "sla_class:0340",
          "sla_match:0.91"] },
      "karaoke_bar", "bar"],
    ["karaoke name, OSM shop, Overture nightclub",
      { name: "Aux Karaoke Box", kind: "shop",
        traits: overtureNightclub("0.92") },
      "karaoke_bar", "bar"],
    ["karaoke name, SLA cabaret license",
      { name: "Pulse Karaoke", kind: "bar",
        traits: ["sla_description:Cabaret", "sla_class:0417",
          "sla_match:0.91"] },
      "karaoke_bar", "bar"],
    ["karaoke fused into the name token, Overture nightclub",
      { name: "Open Karaokeinc", kind: "nightclub",
        traits: overtureNightclub("0.95") },
      "karaoke_bar", "bar"],
    ["karaoke name, Wikidata nightclub instance",
      { name: "Karaoke City", kind: "bar",
        traits: ["wikidata_instance:nightclub",
          "wikidata_match:0.95"] },
      "karaoke_bar", "bar"],
    // Concert halls: subtype, name, and theatre-kind shapes.
    ["concert-hall subtype, Overture nightclub",
      { name: "Merkin Concert Hall", kind: "theatre",
        sub: "concert_hall", traits: overtureNightclub("0.95") },
      "concert_hall", "theatre"],
    ["concert-hall name, OSM theatre, Overture nightclub",
      { name: "Kaufmann Concert Hall", kind: "theatre",
        traits: overtureNightclub("0.92") },
      "concert_hall", "theatre"],
    ["concert-hall subtype, Overture theatre",
      { name: "Carnegie Hall", kind: "theatre", sub: "concert_hall",
        traits: ["overture_kind:theatre", "overture_match:0.95"] },
      "concert_hall", "theatre"],
    ["concert-hall name, Overture theatre",
      { name: "Lefrak Concert Hall", kind: "theatre",
        traits: ["overture_kind:theatre", "overture_match:0.94"] },
      "concert_hall", "theatre"],
    ["hall name with no concert word, OSM theatre, Overture nightclub",
      { name: "David Geffen Hall", kind: "theatre",
        traits: overtureNightclub("0.95") },
      "theatre", "theatre"],
    ["PLUTO theatre class, Overture nightclub",
      { name: "Alice Tully Hall", kind: "shop",
        traits: [...overtureNightclub("0.95"),
          "pluto_class:J7", "pluto_landuse:07",
          "pluto_bbl:1011320001", "pluto_match:0.90"] },
      "theatre", "theatre"],
    // Music venues keep their room over the broad category.
    ["music-hall name, OSM nightclub, Overture nightclub",
      { name: "Music Hall of Williamsburg", kind: "nightclub",
        traits: overtureNightclub("0.94") },
      "music_venue", "nightclub"],
    ["jazz-club name, OSM nightclub, Overture nightclub",
      { name: "Birdland Jazz Club", kind: "nightclub",
        traits: overtureNightclub("0.94") },
      "music_venue", "nightclub"],
    ["music-hall name, OSM theatre, Overture nightclub",
      { name: "Radio City Music Hall", kind: "theatre",
        traits: overtureNightclub("0.96") },
      "music_venue", "nightclub"],
    // A nightclub with no specific evidence is still a nightclub.
    ["generic nightclub, OSM + Overture nightclub",
      { name: "Copacabana Nightclub", kind: "nightclub",
        traits: overtureNightclub("0.95") },
      "bar", "nightclub"],
    ["generic club, OSM shop, Overture nightclub",
      { name: "Club 51", kind: "shop",
        traits: overtureNightclub("0.93") },
      "bar", "nightclub"],
    ["Wikidata nightclub instance stays a nightclub",
      { name: "Some Dance Club", kind: "nightclub",
        traits: ["wikidata_instance:nightclub",
          "wikidata_match:0.95"] },
      "bar", "nightclub"],
    ["karaoke equipment shop with no nightlife evidence stays retail",
      { name: "Karaoke Equipment Store", kind: "shop" },
      "generic", "shop"],
  ];
  for (const [label, input, archetype, kind] of cases) {
    const r = resolveVenue(input);
    check(`regression: ${label} -> ${archetype}/${kind}`,
      r.archetype === archetype && r.kind === kind &&
      r.reasons.length > 0);
  }
  // Tile-load kind normalization agrees with the resolver.
  check("regression: normalized karaoke shop + Overture nightclub -> bar",
    normalizedPlaceKind({ name: "Aux Karaoke Box", kind: "shop",
      sub: null, traits: overtureNightclub("0.92") }) === "bar");
  check("regression: normalized concert hall -> theatre",
    normalizedPlaceKind({ name: "Merkin Concert Hall",
      kind: "theatre", sub: "concert_hall" }) === "theatre");
  check("regression: normalized generic nightclub stays nightclub",
    normalizedPlaceKind({ name: "Copacabana Nightclub",
      kind: "nightclub", sub: null }) === "nightclub");
  // Owner-verified Phase 2 rooms must not regress.
  const verified: [VenueInput, string][] = [
    [{ name: "CVS Pharmacy", kind: "shop" }, "pharmacy"],
    [{ name: "Target", kind: "supermarket" }, "department_store"],
    [{ name: "Barnes & Noble", kind: "shop" }, "bookstore"],
    [{ name: "Planet Fitness", kind: "shop" }, "gym"],
    [{ id: 6426977889, name: "Buffalo Wild Wings",
      kind: "restaurant" }, "sports_bar"],
    [{ id: 2714986494, name: "Broadway Comedy Club",
      address: "318 West 53rd Street", kind: "bar",
      sub: "comedy" }, "comedy_club"],
  ];
  for (const [input, archetype] of verified) {
    check(`regression: owner-verified ${input.name} -> ${archetype}`,
      resolveVenue(input).archetype === archetype);
  }
  // The separating template parts ride the restored archetypes.
  check("regression: karaoke template has private rooms",
    planInterior("karaoke_bar", 16, 12).parts
      .some((p) => p.kind === "private_rooms"));
  check("regression: concert-hall template has acoustic shell",
    planInterior("concert_hall", 26, 24).parts
      .some((p) => p.kind === "acoustic_shell"));
}

// --- Canonical record sweep -------------------------------------------------

{
  const fixtures: VenueInput[] = [
    { id: 6426977889, name: "Buffalo Wild Wings", kind: "restaurant" },
    { name: "Starbucks", kind: "cafe" },
    { name: "Corner Deli", kind: "shop",
      traits: ["sla_description:Restaurant", "sla_match:0.91"] },
    { name: "Starlight Karaoke", kind: "bar" },
    { name: "Mystery Place", kind: "shop" },
    { name: "Some Bar", kind: "bar" },
    ...KNOWN_CHAINS.map((c) => ({ name: c.name, kind: "shop" })),
    ...CURATED_VENUE_OVERRIDES.map((o) => ({
      id: o.id ?? null, name: o.name, address: o.address ?? null,
      kind: o.kind,
    })),
  ];
  for (const fixture of fixtures) {
    const r = resolveVenue(fixture);
    check(`canonical: ${fixture.name} carries archetype/tier/sources/` +
      "confidence/reasons",
      !!r.archetype && !!r.tier && r.sources.length > 0 &&
      !!r.confidence && r.reasons.length > 0 && !!r.templateId);
  }
}

// --- Interior templates -----------------------------------------------------

{
  const archetypes = Object.keys(INTERIOR_TEMPLATES);
  check("templates: every archetype has a template", archetypes.length >= 23);
  for (const priority of [
    "comedy_club", "sports_bar", "theatre", "concert_hall",
    "music_venue", "karaoke_bar", "museum_gallery", "hotel_lobby",
    "gym", "barber_salon", "bookstore", "department_store", "pharmacy",
  ] as const) {
    check(`templates: priority archetype ${priority} exists`,
      !!INTERIOR_TEMPLATES[priority]);
  }
  const partKinds = new Set(
    archetypes.flatMap((a) =>
      INTERIOR_TEMPLATES[a as keyof typeof INTERIOR_TEMPLATES]
        .parts.map((p) => p.kind)));
  for (const required of [
    "stage", "bar", "booths", "host_stand", "counter", "shelving",
    "seating_cluster", "kitchen_pass", "tv_wall", "fitting_rooms",
  ] as const) {
    check(`templates: reusable part ${required} used`, partKinds.has(required));
  }
  check("templates: additive parts cover the separated archetypes",
    ["fitting_rooms", "pharmacy_counter", "private_rooms",
      "acoustic_shell", "gallery_benches", "lockers", "concierge",
      "waiting_bench", "staff_picks"]
      .every((k) => ADDITIVE_PART_KINDS.has(
        k as Parameters<typeof ADDITIVE_PART_KINDS.has>[0])));
  // Golden snapshot: migrated rooms' template plans at standard
  // dimensions. Changing a template layout must update this hash
  // deliberately, with the room re-checked by eye.
  const snapshot = archetypes.map((a) =>
    planInterior(a as keyof typeof INTERIOR_TEMPLATES, 20, 16));
  const hash = createHash("sha256")
    .update(JSON.stringify(snapshot)).digest("hex");
  // Hash updated deliberately 2026-12-26: eleven distinct-format
  // restaurant archetypes added (Koreatown follow-up), then ten
  // audit-cluster archetypes (taqueria, steakhouse, fried
  // chicken, poke, izakaya, food hall, seafood boil, skewer
  // grill, churrascaria, fondue); existing templates unchanged
  // (old-archetypes-only snapshot still hashes to the prior
  // 74f333cf… value). Hash updated again 2026-12-26 evening:
  // worship, phone_store, cosmetics_store and print_shop added
  // (owner spot-check); old-archetypes-only snapshot still
  // hashes to 587fe16f…, existing rooms untouched. Hash
  // updated 2026-12-27: ice_cream_shop, candy_shop and
  // korean_dining added (worklist slice); old-archetypes-only
  // snapshot still hashes to ac0b9586…, existing rooms untouched.
  // Hash updated 2026-12-28: arena template now records the
  // real arena room (tickets/concessions/court/bowl) after the
  // Barclays-as-store screenshot; no other template changed.
  // Hash updated again 2026-12-28: arena detail now names the
  // sport-class bowl (Barclays/Ashe generic-room screenshot);
  // template parts unchanged.
  check("templates: golden snapshot unchanged",
    hash === "50345ce07a811449d00a5b5552bb0a397ce16c81a241d134add0a53e32ff94f4");
  const music = planInterior("music_venue", 20, 16);
  check("templates: music venue has stage/speakers/bar/tickets",
    ["stage", "speaker_stacks", "bar", "box_office"]
      .every((k) => music.parts.some((p) => p.kind === k)));
}

// --- Venue-source enrichment ------------------------------------------------

{
  const places = [
    { name: "Corner Deli", address: "100 Main Street", x: 0, z: 0,
      traits: [] as string[] },
    { name: "Far Away Deli", address: "900 Main Street", x: 0, z: 0,
      traits: [] as string[] },
    { name: "Notable Hall", address: null, x: 0, z: 0,
      traits: ["wikidata:Q12345"] },
  ];
  const stats = enrichPlacesWithVenueSources(
    places,
    [{ dba: "Corner Deli", description: "Restaurant", class: "0340",
       address: "100 Main St", x: 8, z: 0 },
     { dba: "Far Away Deli", description: "Restaurant", class: "0340",
       address: "900 Main Street", x: 400, z: 0 }],
    [{ name: "Corner Deli", category: "Electronics Store",
       address: "100 Main Street", bbl: "1000010001", x: 6, z: 0 }],
    new Map([["Q12345", ["concert hall"]]]),
  );
  check("sources: accepted SLA record adds traits",
    places[0]?.traits.some((t) => t.startsWith("sla_description:")) === true &&
    stats.slaMatched === 1);
  check("sources: weak/distant SLA record discarded and counted",
    places[1]?.traits.length === 0 && stats.slaDiscarded >= 1);
  check("sources: DCWP record adds category/BBL traits",
    places[0]?.traits.some((t) => t.startsWith("dcwp_category:")) === true &&
    stats.dcwpMatched === 1);
  check("sources: Wikidata instance traits added",
    places[2]?.traits.some((t) => t.startsWith("wikidata_instance:")) === true &&
    stats.wikidataMatched === 1);
}

// --- Shipped wiring (source assertions) -------------------------------------

{
  check("wiring: tile version bumped (v29 roof-relation host fix; v28 park barriers, identity evidence v26)",
    /TILE_VERSION = 29/.test(actions));
  for (const needle of [
    "fetchSlaLicenses", "fetchDcwpBusinesses", "fetchWikidataInstances",
    "enrichPlacesWithVenueSources", "enrichPlacesWithPluto",
    "brand:wikidata", "overture_match",
  ]) {
    check(`wiring: server tile pull uses ${needle}`, actions.includes(needle));
  }
  for (const needle of [
    "planInterior", "buildRoomPart", "ADDITIVE_PART_KINDS",
    "musicVenue", "g.userData.venue", "[venue]",
    "scoreVenueMatch", "generic category match",
  ]) {
    check(`wiring: client uses ${needle}`, game.includes(needle));
  }
  // Phase 1 rooms still present verbatim in the builder.
  for (const needle of ["two-drink minimum", "Sports bar"]) {
    check(`wiring: Phase 1 room copy kept (${needle})`,
      game.includes(needle));
  }
}

console.log(`accuracy-phase2.check: ${checks} checks passed`);

process.exit(0);
