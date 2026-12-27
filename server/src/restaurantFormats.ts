// Distinct-format restaurants (owner Koreatown follow-up,
// 2026-12-26).
//
// Korean BBQ came up as a generic seated dining room, the same
// class of failure as Buffalo Wild Wings: the format — tabletop
// grills with vents, banchan, shared plates — is the room, and
// no archetype named it. This module is the pure, tested pattern
// layer: given a venue's name, kind and cuisine/category
// evidence, it says which distinct format (if any) the evidence
// supports, or which candidate pattern an audit should flag for
// owner review because the evidence is suggestive but not
// decisive (a Korean-cuisine restaurant with no BBQ evidence may
// or may not grill at the table; it is reported, not guessed).
//
// The offline audit (docs/AUDIT_REPORT.md) swept 134,277 places
// and flagged 1,826 candidates; the clusters are now archetypes
// resolved from cuisine/name/category evidence citywide:
// taqueria/taco counter, steakhouse, fried chicken/wings, poke,
// izakaya, food hall, seafood boil, skewer/yakitori,
// churrascaria and fondue, each with a template room whose
// separating parts are in client/src/interiorArchetypes.ts.
//
// Korean cuisine with no BBQ evidence is handled honestly:
// further evidence still wins first — galbi/kalbi (grilled ribs)
// to Korean BBQ, a chicken name to Korean fried chicken, mandoo
// to the dumpling room, pocha to the izakaya/pocha room, a tofu
// house to seated dining, a noodle house to the noodle counter,
// a known chain to its identity — and what remains resolves to
// korean_dining on the cuisine evidence itself (2026-12-27, the
// 331-flag cluster): seated Korean dining with banchan and
// shared plates. The cuisine is real evidence; the tabletop
// grill would be the guess, so the room never claims one.

import type { TierCeiling, VenueArchetype } from "./venueData";

export interface RestaurantFormatMatch {
  /** Stable pattern id for audit grouping. */
  pattern: string;
  label: string;
  /** Archetype the evidence supports, or null for a candidate
   * pattern that only an audit should flag for review. */
  archetype: VenueArchetype | null;
  subtype: string;
  reason: string;
  /** Highest tier this format may reach on weak signals, or
   * null when the format is legitimately upscale/fine in some
   * houses (steakhouse, churrascaria, fondue, izakaya) and a
   * casual ceiling would lie about them. */
  tierCeiling: TierCeiling | null;
}

export interface RestaurantFormatInput {
  name: string;
  kind: string;
  sub?: string | null;
  /** Cuisine/category texts from every source that carries one:
   * OSM cuisine trait, Overture subcategory, DOHMH cuisine. */
  cuisines?: readonly (string | null | undefined)[];
}

const FOOD_KINDS = new Set([
  "restaurant", "fast_food", "cafe", "bar", "pub", "food_court",
  "deli", "bakery",
]);

function norm(value: string): string {
  return value.toLowerCase().replace(/[_-]+/g, " ");
}

/** Detect a distinct restaurant format from evidence. Pure:
 * same input, same match. Returns null when the evidence names
 * no distinct format (an ordinary seated restaurant). */
export function detectRestaurantFormat(
  input: RestaurantFormatInput,
): RestaurantFormatMatch | null {
  const name = norm(input.name);
  const kind = input.kind.toLowerCase();
  const cuisine = norm([
    input.sub ?? "",
    ...(input.cuisines ?? []).map((c) => c ?? ""),
  ].join(" "));
  const both = `${name} ${cuisine}`;
  const food = FOOD_KINDS.has(kind);
  const hit = (
    pattern: string, label: string,
    archetype: VenueArchetype | null, subtype: string,
    reason: string, tierCeiling: TierCeiling | null = "casual",
  ): RestaurantFormatMatch => ({
    pattern, label, archetype, subtype, reason, tierCeiling,
  });

  if (!food) return null;

  const bbqWord = /\b(bbq|barbecue|barbeque)\b/.test(both);
  const korean = /\bkorean\b/.test(both);
  const japanese = /\bjapanese\b/.test(both);
  const hotPot = /\b(hot ?pot|huo ?guo|mala ?tang)\b/.test(both) ||
    /shabu/.test(both);
  const chickenName = /\bchicken\b/.test(name);

  // Food hall / food court: stalls around shared tables,
  // whatever any one stall sells. A mapped food_court kind is
  // the hall itself; the name saying so is the same evidence.
  if (kind === "food_court" || /\bfood (hall|court)\b/.test(name)) {
    return hit("food_hall", "Food hall / food court", "food_hall",
      "food hall",
      "food hall/court evidence in name/kind (stalls, shared tables)");
  }
  // Conveyor sushi before plain sushi: the belt is the room.
  if (/\b(conveyor|revolving|kaiten)\b/.test(name) &&
      /\b(sushi|zushi)\b/.test(both)) {
    return hit("conveyor_sushi", "Conveyor-belt sushi",
      "conveyor_sushi", "conveyor-belt sushi",
      "conveyor/revolving sushi evidence in name");
  }
  // Korean BBQ: explicit name/cuisine, Korean + BBQ/grill, or
  // galbi/kalbi/galmaegi — grilled-rib cuts that name the
  // tabletop grill. Korean cuisine alone is a candidate, not a
  // verdict (below), and "bb.q Chicken" is fried chicken: the
  // spaced "b b q" only counts with no chicken in the name.
  if (/\bkbbq\b/.test(both) || /korean (bbq|barbecue|barbeque)/.test(both) ||
      (korean && bbqWord) ||
      (korean && /\bb b q\b/.test(name) && !chickenName) ||
      /\b(galbi|kalbi|galmaegi)\b/.test(both)) {
    return hit("korean_bbq", "Korean BBQ", "korean_bbq",
      hotPot ? "Korean BBQ and hot pot" : "Korean BBQ",
      "Korean BBQ evidence in name/cuisine (tabletop grills, vents, banchan)");
  }
  // Japanese BBQ / yakiniku.
  if (/\byakiniku\b/.test(both) ||
      /japanese (bbq|barbecue|barbeque)/.test(both) ||
      (japanese && bbqWord)) {
    return hit("japanese_bbq", "Japanese BBQ / yakiniku",
      "japanese_bbq", "yakiniku",
      "yakiniku/Japanese BBQ evidence in name/cuisine (tabletop grill)");
  }
  // Churrascaria before steakhouse and buffet: rodizio skewer
  // service with a salad/market table is neither.
  if (/\b(churrascaria|rodizio)\b/.test(both) ||
      (/\bbrazilian\b/.test(cuisine) && /\bsteak/.test(both))) {
    return hit("churrascaria", "Churrascaria", "churrascaria",
      "churrascaria",
      "churrascaria evidence in name/cuisine (rodizio skewers carved tableside, market table)",
      null);
  }
  if (/\bfondue\b/.test(both)) {
    return hit("fondue", "Fondue", "fondue", "fondue",
      "fondue evidence in name/cuisine (tabletop fondue pots, shared dipping)",
      null);
  }
  if (/\b(seafood boil|crab boil)\b/.test(both) ||
      (/\bboil\b/.test(name) && /\b(seafood|cajun|creole)\b/.test(both))) {
    return hit("seafood_boil", "Seafood boil", "seafood_boil",
      "seafood boil",
      "seafood-boil evidence in name/cuisine (paper-covered tables, shared boil bags, bibs)");
  }
  // Buffet service before the cuisine it serves: a hibachi/sushi
  // buffet is steam tables and trays, not a chef griddle.
  // "Buffett" (the singer) never matches \bbuffet\b; the
  // Margaritaville chain also resolves before heuristics.
  if (/\b(buffet|all you can eat|ayce)\b/.test(both) &&
      !/margaritaville|jimmy buffet/.test(name)) {
    return hit("buffet", "Buffet", "buffet", "buffet",
      "buffet/all-you-can-eat evidence in name/category (steam-table line)");
  }
  if (hotPot) {
    return hit("hot_pot", "Hot pot", "hot_pot", "hot pot",
      "hot pot/shabu evidence in name/cuisine (broth pot at the table)");
  }
  // Teppanyaki before steakhouse: a hibachi steak house is a
  // chef griddle with seats around it.
  if (/\b(teppanyaki|hibachi)\b/.test(both)) {
    return hit("teppanyaki", "Teppanyaki / hibachi", "teppanyaki",
      /\bexpress\b/.test(name) ? "hibachi express" : "teppanyaki",
      "teppanyaki/hibachi evidence in name/cuisine (chef griddle)");
  }
  // Skewer grill: yakitori/kushiyaki/robata counters and
  // Chinese/Mongolian skewer barbecue — charcoal skewers at a
  // counter, not American smoked-meat barbecue.
  if (/\b(yakitori|kushiyaki|robata|skewer|skewers)\b/.test(both) ||
      (bbqWord && /\b(chinese|mongolian)\b/.test(both))) {
    return hit("skewer_grill", "Skewer / yakitori grill",
      "skewer_grill", "skewer grill",
      "skewer/yakitori evidence in name/cuisine (charcoal skewer counter)");
  }
  // Izakaya, and its Korean cousin the pocha: small plates and
  // drinks at a counter, not a sushi bar or a dive bar.
  if (/\bizakaya\b/.test(both)) {
    return hit("izakaya", "Izakaya", "izakaya", "izakaya",
      "izakaya evidence in name/cuisine (small plates, counter, drinks)",
      null);
  }
  if (/\bpocha\b/.test(both)) {
    return hit("korean_pocha", "Korean pocha", "izakaya",
      "pocha (Korean bar)",
      "pocha evidence in name (Korean small plates and drinks at a counter)",
      null);
  }
  if (/\b(dim ?sum|dumpling|dumplings|gyoza|wonton|mandoo|mandu)\b/.test(both)) {
    return hit("dim_sum", "Dim sum / dumpling house", "dim_sum",
      /\bdim ?sum\b/.test(both) ? "dim sum"
        : /\b(mandoo|mandu)\b/.test(both) ? "mandoo house"
        : "dumpling house",
      "dim sum/dumpling evidence in name/cuisine (steamers, carts, shared plates)");
  }
  // American barbecue: BBQ evidence with no Korean/Japanese/
  // Chinese-skewer context. Smoked meats, counter, trays,
  // communal tables — not cloth-table seated dining.
  if (bbqWord && !/\b(chinese|skewer|skewers|mongolian)\b/.test(both)) {
    return hit("american_bbq", "American BBQ", "american_bbq",
      "barbecue",
      "barbecue evidence in name/category (smoked meats, counter, trays)");
  }
  if (/\b(ramen|ramyun)\b/.test(both) ||
      (korean && /\bnoodles?\b/.test(name))) {
    return hit("ramen_counter", "Ramen counter", "ramen_counter",
      korean && !/\b(ramen|ramyun)\b/.test(both)
        ? "Korean noodle counter" : "ramen",
      "ramen/noodle evidence in name/cuisine (counter, steam, bowls)");
  }
  // Poke before sushi and taqueria: a poke burrito is an
  // assembly counter, not a taqueria.
  if (/\bpoke\b/.test(both)) {
    return hit("poke", "Poke counter", "poke_counter", "poke",
      "poke evidence in name/category (chilled assembly counter)",
      "fast");
  }
  if (/\b(sushi|sashimi|omakase)\b/.test(both)) {
    return hit("sushi_bar", "Sushi bar", "sushi_bar", "sushi",
      "sushi evidence in name/cuisine (chef counter, chilled case)");
  }
  if (/\bdiner\b/.test(both) || /\bpancake house\b/.test(cuisine)) {
    return hit("diner", "Diner", "diner", "diner",
      "diner evidence in name/category (chrome counter, booths, pie case)");
  }

  // Taqueria / taco counter: the name or the taco category
  // says counter service — trompo/plancha, salsa bar, trays —
  // not generic seated Mexican dining. Mexican cuisine alone
  // does not say that and is not claimed here.
  if (/\b(taqueria|taco|tacos|burrito|birria)\b/.test(name) ||
      /\btaco\b/.test(cuisine)) {
    return hit("taqueria", "Taqueria / taco counter", "taqueria",
      "taqueria",
      "taco/taqueria evidence in name/category (counter, plancha, salsa bar)");
  }
  // Steakhouse: the name/category says so, or DOHMH's own
  // "Steak" cuisine does. No casual ceiling: a steakhouse may
  // legitimately be upscale or fine (the chain dictionary caps
  // the known casual steakhouse chains separately).
  if (/\bsteakhouse\b|\bsteak house\b/.test(both) ||
      (/\bsteak\b/.test(cuisine) && !/\bshake\b/.test(name))) {
    return hit("steakhouse", "Steakhouse", "steakhouse",
      "steakhouse",
      "steakhouse evidence in name/category (banquettes, aging case, wine wall)",
      null);
  }
  // Fried chicken / wings: explicit fried-chicken or wings
  // evidence, a Korean-cuisine chicken name (Korean fried
  // chicken is the format), or DOHMH's "Chicken" cuisine on a
  // chicken-named place. Known fast-food and sports-bar chains
  // resolve by brand before this ever runs.
  if (/\b(fried chicken|chicken wings|crispy chicken)\b/.test(both) ||
      (korean && chickenName) ||
      (/\bchicken\b/.test(cuisine) && chickenName)) {
    return hit("fried_chicken", "Fried chicken / wings",
      "fried_chicken",
      korean ? "Korean fried chicken" : "fried chicken",
      "fried-chicken evidence in name/category (fryer counter, heat lamps, trays)");
  }
  // A Korean tofu house is seated dining with stone pots of
  // soondubu — a known answer, not a BBQ guess.
  if (/\b(tofu (house|story|haus)|dubu(haus)?)\b/.test(both) &&
      (korean || /\btofu\b/.test(name))) {
    return hit("korean_tofu_house", "Korean tofu house",
      "casual_dining", "Korean tofu house",
      "tofu-house evidence in name (seated dining, stone pots; not tabletop BBQ)");
  }

  // Candidate patterns: suggestive evidence, no archetype yet.
  // The audit flags these for owner review, ranked by cluster
  // size, instead of the resolver guessing a room.
  if (/\b(pizza|pizzeria)\b/.test(both)) {
    return hit("pizza", "Pizza (slice counter vs seated varies)",
      null, "pizza",
      "pizza evidence in name/category (slice counter room exists for name-matched places)",
      null);
  }
  if (korean &&
      ["restaurant", "fast_food", "cafe", "food_court"]
        .includes(kind)) {
    // Seated Korean dining, not BBQ: no tier ceiling either — a
    // Korean house may legitimately be fine dining (Atomix,
    // Jungsik), and the tier equations judge that on their own
    // evidence. A Korean bar/pub is not claimed here; it keeps
    // its bar room unless pocha/izakaya evidence spoke above.
    return hit("korean_dining",
      "Korean restaurant (no BBQ evidence)", "korean_dining",
      "Korean restaurant",
      "Korean cuisine on record with no tabletop-BBQ evidence; seated Korean dining with banchan and shared plates, no grill claimed",
      null);
  }
  return null;
}

/** Archetypes that are a distinct restaurant format: a venue
 * resolving to one of these is not a generic seated room. */
export const RESTAURANT_FORMAT_ARCHETYPES: ReadonlySet<VenueArchetype> =
  new Set([
    "korean_bbq", "japanese_bbq", "hot_pot", "teppanyaki",
    "dim_sum", "buffet", "conveyor_sushi", "sushi_bar",
    "ramen_counter", "american_bbq", "diner",
    "taqueria", "steakhouse", "fried_chicken", "poke_counter",
    "izakaya", "food_hall", "seafood_boil", "skewer_grill",
    "churrascaria", "fondue", "korean_dining",
  ]);
