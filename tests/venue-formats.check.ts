// Distinct-format restaurant + audit checks (owner Koreatown
// follow-up, 2026-12-26): Korean BBQ and the other formats whose
// cooking/service shape differs from seated dining resolve to
// their own archetypes from cuisine/name/category evidence
// citywide, and the audit flags generic-seated mismatches
// ranked by cluster size, grouped by neighborhood.
//
// Run: bun tests/venue-formats.check.ts

import { readFileSync } from "node:fs";
import { detectRestaurantFormat } from "../server/src/restaurantFormats";
import {
  resolveVenue, type VenueInput,
} from "../server/src/venueIdentity";
import {
  auditNeighborhood, auditReportMarkdown, auditVenueFormats,
  type AuditPlace,
} from "../server/src/venueAudit";
import {
  INTERIOR_TEMPLATES, planInterior,
} from "../client/src/interiorArchetypes";

let checks = 0;
function check(name: string, condition: unknown): void {
  checks++;
  if (!condition) throw new Error(`FAILED: ${name}`);
  console.log(`ok - ${name}`);
}

const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");

// --- Format resolution from evidence shapes --------------------------------

{
  const cases: [string, VenueInput, string][] = [
    ["KBBQ name, Korean cuisine",
      { name: "Jongro BBQ", kind: "restaurant", sub: "korean" },
      "korean_bbq"],
    ["KBBQ explicit name, broad cuisine",
      { name: "Koba Korean BBQ", kind: "restaurant", sub: "asian" },
      "korean_bbq"],
    ["KBBQ cuisine trait only",
      { name: "Miss Korea", kind: "restaurant",
        traits: ["cuisine:korean_bbq"] },
      "korean_bbq"],
    ["KBBQ + hot pot combo name",
      { name: "KPOT Korean BBQ and Hot Pot", kind: "restaurant",
        sub: "chinese" },
      "korean_bbq"],
    ["KBBQ over SLA restaurant license",
      { name: "Nangman Korean BBQ", kind: "restaurant",
        traits: ["sla_description:Restaurant", "sla_class:0340",
          "sla_match:0.91"] },
      "korean_bbq"],
    ["KBBQ over DOHMH Korean cuisine evidence",
      { name: "Baekjeong BBQ", kind: "restaurant",
        evidence: [{
          source: "DOHMH restaurant inspections", matchScore: 0.93,
          archetype: "casual_dining", subtype: "Korean",
          detail: "DOHMH Korean grade A",
        }] },
      "korean_bbq"],
    ["yakiniku name",
      { name: "Yakiniku Futago", kind: "restaurant", sub: "barbecue" },
      "japanese_bbq"],
    ["Japanese BBQ name",
      { name: "Gyu Ichiro Japanese BBQ", kind: "restaurant",
        sub: "japanese" },
      "japanese_bbq"],
    ["hot pot name, Chinese cuisine",
      { name: "Shoo Loong Kan Hot Pot", kind: "restaurant",
        sub: "chinese" },
      "hot_pot"],
    ["shabu name",
      { name: "Shabushabu Gen", kind: "restaurant", sub: "japanese" },
      "hot_pot"],
    ["teppanyaki name",
      { name: "Arirang Hibachi Steak House", kind: "restaurant",
        sub: "japanese" },
      "teppanyaki"],
    ["dim sum name",
      { name: "Dim Sum Palace", kind: "restaurant", sub: "dim_sum" },
      "dim_sum"],
    ["dumpling house name",
      { name: "DD Soup Dumpling", kind: "restaurant", sub: "chinese" },
      "dim_sum"],
    ["buffet category",
      { name: "East Ocean Buffet", kind: "restaurant", sub: "buffet" },
      "buffet"],
    ["hibachi sushi buffet is a buffet, not a griddle",
      { name: "China Hibachi and Sushi Buffet", kind: "restaurant",
        sub: "buffet" },
      "buffet"],
    ["conveyor sushi name",
      { name: "Kura Revolving Sushi Bar", kind: "restaurant",
        sub: "sushi" },
      "conveyor_sushi"],
    ["sushi cuisine",
      { name: "Sushi Seki", kind: "restaurant", sub: "sushi" },
      "sushi_bar"],
    ["ramen cuisine",
      { name: "Totto Ramen", kind: "restaurant", sub: "ramen" },
      "ramen_counter"],
    ["American BBQ category",
      { name: "Mighty Quinn's Barbeque", kind: "restaurant",
        sub: "barbecue" },
      "american_bbq"],
    ["diner category, no diner word in name",
      { name: "Galaxy", kind: "restaurant", sub: "diner" },
      "diner"],
    // Chains whose name carries no format word.
    ["Gyu-Kaku chain", { name: "Gyu-Kaku", kind: "restaurant" },
      "japanese_bbq"],
    ["Benihana chain", { name: "Benihana", kind: "restaurant" },
      "teppanyaki"],
    ["Haidilao chain", { name: "Haidilao", kind: "restaurant" },
      "hot_pot"],
    ["Din Tai Fung chain", { name: "Din Tai Fung", kind: "restaurant" },
      "dim_sum"],
    ["Gen chain", { name: "Gen Korean BBQ House", kind: "restaurant" },
      "korean_bbq"],
    // Audit clusters archetyped (2026-12-26), from evidence
    // citywide, with the ordering negatives that keep formats
    // from collapsing into each other.
    ["taqueria name, Mexican cuisine",
      { name: "Taqueria Diana", kind: "restaurant", sub: "mexican" },
      "taqueria"],
    ["taco category, no taco word in name",
      { name: "El Kucho", kind: "restaurant", sub: "taco" },
      "taqueria"],
    ["burrito counter",
      { name: "Hungry Burrito", kind: "restaurant", sub: "mexican" },
      "taqueria"],
    ["steakhouse name",
      { name: "Keens Steakhouse", kind: "restaurant", sub: "steakhouse" },
      "steakhouse"],
    ["DOHMH Steak cuisine",
      { name: "The Palm", kind: "restaurant",
        evidence: [{
          source: "DOHMH restaurant inspections", matchScore: 0.93,
          archetype: "casual_dining", subtype: "Steak",
          detail: "DOHMH Steak grade A",
        }] },
      "steakhouse"],
    ["hibachi steak house stays teppanyaki",
      { name: "Arirang Hibachi Steak House", kind: "restaurant",
        sub: "japanese" },
      "teppanyaki"],
    ["Korean steakhouse is a steakhouse, not generic Korean",
      { name: "Cote Korean Steakhouse", kind: "restaurant",
        sub: "steakhouse" },
      "steakhouse"],
    ["churrascaria is not a steakhouse or buffet",
      { name: "Plataforma Churrascaria", kind: "restaurant",
        sub: "brazilian" },
      "churrascaria"],
    ["Brazilian steakhouse is churrascaria",
      { name: "Chama Gaucha Brazilian Steakhouse", kind: "restaurant",
        sub: "brazilian" },
      "churrascaria"],
    ["Fogo de Chao chain",
      { name: "Fogo de Chao", kind: "restaurant" }, "churrascaria"],
    ["fondue cuisine, no fondue word in name",
      { name: "Taureau", kind: "restaurant", sub: "fondue" },
      "fondue"],
    ["Melting Pot chain",
      { name: "The Melting Pot", kind: "restaurant" }, "fondue"],
    ["fried chicken name",
      { name: "Bobwhite Counter Fried Chicken", kind: "restaurant" },
      "fried_chicken"],
    ["chicken wings category",
      { name: "Wing World", kind: "restaurant", sub: "chicken_wings" },
      "fried_chicken"],
    ["Korean chicken name is Korean fried chicken",
      { name: "Mad For Chicken", kind: "restaurant", sub: "korean" },
      "fried_chicken"],
    ["Bonchon chain", { name: "Bonchon", kind: "restaurant" },
      "fried_chicken"],
    ["bb.q Chicken chain is fried chicken, not BBQ",
      { name: "bb.q Chicken", kind: "restaurant", sub: "korean" },
      "fried_chicken"],
    ["poke counter",
      { name: "Pokeworks", kind: "fast_food", sub: "poke" },
      "poke_counter"],
    ["poke burrito is poke, not a taqueria",
      { name: "Poke Burrito", kind: "restaurant" }, "poke_counter"],
    ["izakaya name",
      { name: "Izakaya Nomad", kind: "restaurant", sub: "japanese" },
      "izakaya"],
    ["izakaya serving sushi stays izakaya",
      { name: "Sakagura Izakaya Sushi", kind: "restaurant",
        sub: "japanese" },
      "izakaya"],
    ["Korean pocha is the pocha/izakaya room",
      { name: "Hongdae Pocha", kind: "restaurant", sub: "korean" },
      "izakaya"],
    ["food hall name",
      { name: "Boogie Down Food Hall", kind: "restaurant" },
      "food_hall"],
    ["food court kind",
      { name: "Queens Food Court", kind: "food_court" }, "food_hall"],
    ["seafood boil name",
      { name: "The Boil", kind: "restaurant", sub: "cajun" },
      "seafood_boil"],
    ["crab boil category",
      { name: "Crab Du Jour", kind: "restaurant", sub: "seafood_boil" },
      "seafood_boil"],
    ["yakitori counter",
      { name: "Yakitori Totto", kind: "restaurant", sub: "japanese" },
      "skewer_grill"],
    ["Chinese skewer BBQ is not American BBQ",
      { name: "Lao Dong Bei Skewer BBQ", kind: "restaurant",
        sub: "chinese" },
      "skewer_grill"],
    ["galbi name is Korean BBQ evidence",
      { name: "Mapo Galbi", kind: "restaurant", sub: "korean" },
      "korean_bbq"],
    ["spaced Korean B B Q name",
      { name: "Korean B B Q Restaurant", kind: "restaurant",
        sub: "korean" },
      "korean_bbq"],
    ["mandoo house is the dumpling room",
      { name: "Daheen Wang Mandoo", kind: "restaurant", sub: "korean" },
      "dim_sum"],
    ["Korean noodle house is the noodle counter",
      { name: "Korean Noodle House", kind: "restaurant", sub: "korean" },
      "ramen_counter"],
    ["Korean tofu house is seated dining, not BBQ",
      { name: "BCD Tofu House", kind: "restaurant", sub: "korean" },
      "casual_dining"],
    ["Outback is a steakhouse with a casual ceiling",
      { name: "Outback Steakhouse", kind: "restaurant" },
      "steakhouse"],
  ];
  for (const [label, input, archetype] of cases) {
    const r = resolveVenue(input);
    check(`format: ${label} -> ${archetype}`,
      r.archetype === archetype &&
      r.kind === (archetype === "food_hall" ? "food_court" : "restaurant") &&
      r.reasons.length > 0);
  }
  // Korean cuisine alone is not guessed into BBQ: it resolves
  // to seated Korean dining on the cuisine evidence itself
  // (2026-12-27, the 331-flag cluster), banchan and shared
  // plates, no grill claimed, no casual ceiling (fine Korean
  // houses exist).
  const koreanOnly = resolveVenue({
    name: "Bossam House", kind: "restaurant", sub: "korean",
  });
  check("format: Korean cuisine alone is not guessed as KBBQ",
    koreanOnly.archetype === "korean_dining" &&
    koreanOnly.tierCeiling === null);
  check("format: Korean dining resolution explains itself",
    koreanOnly.reasons.some((r) =>
      /no tabletop-BBQ evidence/.test(r) &&
      /banchan/.test(r) && /no grill claimed/.test(r)));
  check("format: Korean bar keeps its bar room",
    resolveVenue({ name: "Seoul Bar", kind: "bar",
      sub: "korean" }).archetype === "bar");
  // A steakhouse/churrascaria/fondue is not capped into casual
  // dining; a taqueria is.
  const steak = resolveVenue({
    name: "Keens Steakhouse", kind: "restaurant", sub: "steakhouse",
  });
  check("format: steakhouse tier is upscale, no casual ceiling",
    steak.tier === "upscale" && steak.tierCeiling === null);
  const outback = resolveVenue({
    name: "Outback Steakhouse", kind: "restaurant",
  });
  check("format: known casual steakhouse chain keeps casual ceiling",
    outback.archetype === "steakhouse" &&
    outback.tierCeiling === "casual");
  const taco = resolveVenue({
    name: "Taqueria Diana", kind: "restaurant", sub: "mexican",
  });
  check("format: taqueria tier ceiling is casual",
    taco.tier === "casual" && taco.tierCeiling === "casual");
  // Mexican cuisine alone is not claimed as a taqueria.
  check("format: seated Mexican is not guessed as taqueria",
    resolveVenue({ name: "Casa Enrique", kind: "restaurant",
      sub: "mexican" }).archetype !== "taqueria");
  // Fast-food and sports-bar chains keep their known identity
  // over fried-chicken/taco evidence in the name.
  check("format: Taco Bell stays fast food",
    resolveVenue({ name: "Taco Bell", kind: "fast_food" })
      .archetype === "fast_food");
  check("format: KFC stays fast food",
    resolveVenue({ name: "KFC", kind: "fast_food" })
      .archetype === "fast_food");
  check("format: Buffalo Wild Wings stays sports bar",
    resolveVenue({ name: "Buffalo Wild Wings", kind: "restaurant",
      sub: "chicken_wings" }).archetype === "sports_bar");
  check("format: Korean cuisine alone is Korean dining",
    detectRestaurantFormat({
      name: "Bossam House", kind: "restaurant", sub: "korean",
    })?.pattern === "korean_dining");
  // Jimmy Buffett is not a buffet.
  check("format: Jimmy Buffett is not a buffet",
    resolveVenue({ name: "Jimmy Buffet Margaritaville",
      kind: "restaurant" }).archetype !== "buffet" &&
    resolveVenue({ name: "Margaritaville", kind: "restaurant" })
      .archetype === "casual_dining");
  // A format place is never fine dining on weak signals.
  const kbbq = resolveVenue({
    name: "Jongro BBQ", kind: "restaurant", sub: "korean",
  });
  check("format: KBBQ tier ceiling is casual",
    kbbq.tier === "casual" && kbbq.tierCeiling === "casual");
  // Non-food kinds never become restaurants.
  check("format: sushi-named shop stays retail/generic",
    resolveVenue({ name: "Sushi Supplies", kind: "shop" })
      .archetype !== "sushi_bar");
}

// --- Templates ---------------------------------------------------------------

{
  const partsOf = (a: keyof typeof INTERIOR_TEMPLATES) =>
    planInterior(a, 16, 12).parts.map((p) => p.kind);
  check("template: KBBQ has grill tables",
    partsOf("korean_bbq").includes("grill_table"));
  check("template: yakiniku has grill tables",
    partsOf("japanese_bbq").includes("grill_table"));
  check("template: hot pot has broth-pot tables",
    partsOf("hot_pot").includes("hot_pot_table"));
  check("template: teppanyaki has chef griddles",
    partsOf("teppanyaki").includes("teppanyaki_griddle"));
  check("template: dim sum has carts",
    partsOf("dim_sum").includes("dim_sum_cart"));
  check("template: buffet has steam-table lines",
    partsOf("buffet").includes("buffet_line"));
  check("template: conveyor sushi has the belt",
    partsOf("conveyor_sushi").includes("conveyor_belt"));
  check("template: American BBQ has a smoker",
    partsOf("american_bbq").includes("smoker"));
  // Audit-cluster templates: separating parts per archetype.
  check("template: taqueria has a taco counter",
    partsOf("taqueria").includes("taco_counter"));
  check("template: steakhouse has aging case and booths",
    partsOf("steakhouse").includes("steakhouse_case") &&
    partsOf("steakhouse").includes("booths"));
  check("template: fried chicken has a fryer counter",
    partsOf("fried_chicken").includes("fryer_counter"));
  check("template: poke has the chilled line",
    partsOf("poke_counter").includes("poke_line"));
  check("template: izakaya has its counter",
    partsOf("izakaya").includes("izakaya_counter"));
  check("template: food hall has stalls and shared tables",
    partsOf("food_hall").filter((k) => k === "food_stall").length >= 3 &&
    partsOf("food_hall").includes("seating_cluster"));
  check("template: seafood boil has boil tables",
    partsOf("seafood_boil").includes("boil_table"));
  check("template: skewer grill has the charcoal counter",
    partsOf("skewer_grill").includes("skewer_counter"));
  check("template: churrascaria has the rodizio station",
    partsOf("churrascaria").includes("rodizio_station"));
  check("template: fondue has fondue tables",
    partsOf("fondue").includes("fondue_table"));
  check("template: Korean dining has banchan, no grill table",
    !partsOf("korean_dining").includes("grill_table") &&
    /banchan/.test(INTERIOR_TEMPLATES.korean_dining.detail) &&
    /no tabletop grill/.test(
      INTERIOR_TEMPLATES.korean_dining.detail));
  check("template: ice cream / candy counters recorded",
    /dipping cabinet/.test(
      INTERIOR_TEMPLATES.ice_cream_shop.detail) &&
    /candy cases/.test(INTERIOR_TEMPLATES.candy_shop.detail));
  check("template: KBBQ detail names grills/vents/banchan",
    /grill/.test(INTERIOR_TEMPLATES.korean_bbq.detail) &&
    /vent/.test(INTERIOR_TEMPLATES.korean_bbq.detail) &&
    /banchan/.test(INTERIOR_TEMPLATES.korean_bbq.detail));
  for (const needle of [
    "grill_table", "hot_pot_table", "teppanyaki_griddle",
    "dim_sum_cart", "buffet_line", "conveyor_belt", "smoker",
    "taco_counter", "steakhouse_case", "fryer_counter",
    "poke_line", "izakaya_counter", "food_stall", "boil_table",
    "skewer_counter", "rodizio_station", "fondue_table",
    "\"taqueria\"", "\"steakhouse\"", "\"food_hall\"",
    "Korean BBQ", "venueIdentity.archetype === \"dim_sum\"",
  ]) {
    check(`wiring: game builder uses ${needle}`, game.includes(needle));
  }
}

// --- Audit -------------------------------------------------------------------

{
  const place = (
    name: string, kind: string, sub: string | null,
    x: number, z: number,
  ): AuditPlace => ({
    name, kind, sub, x, z,
    traits: [`overture_kind:${kind}`,
      ...(sub ? [`overture_sub:${sub}`] : []),
      "overture_match:0.95"],
  });
  // Koreatown cluster: KBBQ and Korean dining both resolve.
  const places: AuditPlace[] = [
    place("jongro bbq", "restaurant", "korean", -186, 1124),
    place("miss korea bbq", "restaurant", "korean", -150, 1150),
    place("bossam house", "restaurant", "korean", -200, 1100),
    place("soonhan chan", "restaurant", "korean", -170, 1080),
    place("bapdoduk", "restaurant", "korean", -220, 1180),
    place("izakaya nomad", "restaurant", "japanese", 600, 900),
    place("dim sum palace", "restaurant", "dim_sum", 2570, -1946),
    place("copacabana nightclub", "nightclub", "music", 695, 591),
    place("ihop", "restaurant", "diner", 338, 3507),
  ];
  const report = auditVenueFormats(places);
  check("audit: Korean dining cluster resolved, not flagged",
    !report.groups.some((g) => g.pattern === "korean_dining") &&
    report.census.find((c) => c.pattern === "korean_dining")
      ?.resolved === 3);
  check("audit: resolved KBBQ not flagged",
    !report.groups.some((g) => g.pattern === "korean_bbq"));
  check("audit: census counts KBBQ resolved",
    report.census.find((c) => c.pattern === "korean_bbq")
      ?.resolved === 2);
  check("audit: izakaya now resolves, not flagged",
    !report.groups.some((g) => g.pattern === "izakaya") &&
    report.census.find((c) => c.pattern === "izakaya")
      ?.resolved === 1);
  check("audit: chain identity is not a mismatch (IHOP)",
    !report.groups.some((g) => g.pattern === "diner"));
  check("audit: no format groups remain in the fixture",
    report.groups.length === 0 && report.flaggedCount === 0);
  check("audit: neighborhood anchor names Koreatown",
    auditNeighborhood(-186, 1124).name === "Koreatown");
  const markdown = auditReportMarkdown(report, {
    source: "test fixture", generatedOn: "2026-12-26",
  });
  check("audit: report census carries the resolved clusters",
    markdown.includes("Pattern census") &&
    markdown.includes("Korean restaurant (no BBQ evidence)") &&
    markdown.includes("Nothing flagged"));
  // Owner-verified venues and the karaoke/concert fix stay put.
  check("audit: BWW still sports bar",
    resolveVenue({ id: 6426977889, name: "Buffalo Wild Wings",
      kind: "restaurant" }).archetype === "sports_bar");
  check("audit: karaoke still karaoke over Overture nightclub",
    resolveVenue({ name: "Karaoke Duet 35", kind: "bar",
      traits: ["overture_kind:nightclub", "overture_sub:music",
        "overture_match:0.95"] }).archetype === "karaoke_bar");
  check("audit: concert hall still concert hall",
    resolveVenue({ name: "Merkin Concert Hall", kind: "theatre",
      sub: "concert_hall",
      traits: ["overture_kind:nightclub", "overture_sub:music",
        "overture_match:0.95"] }).archetype === "concert_hall");
  check("audit: CVS/Target/Barnes & Noble/Planet Fitness unchanged",
    resolveVenue({ name: "CVS Pharmacy", kind: "shop" }).archetype === "pharmacy" &&
    resolveVenue({ name: "Target", kind: "supermarket" }).archetype === "department_store" &&
    resolveVenue({ name: "Barnes & Noble", kind: "shop" }).archetype === "bookstore" &&
    resolveVenue({ name: "Planet Fitness", kind: "shop" }).archetype === "gym");
}

console.log(`venue-formats.check: ${checks} checks passed`);
process.exit(0);
