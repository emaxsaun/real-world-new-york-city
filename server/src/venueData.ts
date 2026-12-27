// Venue identity data (accuracy Phase 2, 2026-12-26).
//
// Two curated datasets, kept as data rather than classifier code:
//
// 1. CURATED_VENUE_OVERRIDES — one entry per known venue, keyed by
//    OSM id or name+address. These win over every other signal.
//    Seeded with the owner's Phase 1 venues (Buffalo Wild Wings,
//    Broadway Comedy Club), then the most-visited enterable venues
//    the game itself offers as quick jumps (server/src/places.ts).
// 2. KNOWN_CHAINS — the brand dictionary: brand -> archetype and
//    tier ceiling. A chain can never resolve above its known tier
//    on weak signals. Seeded in Phase 1 with casual/fast/cafe
//    chains; Phase 2 adds pharmacy, department store, bookstore,
//    gym, salon, supermarket, cinema and the other common chains,
//    with brand:wikidata ids verified against Wikidata on
//    2026-12-26 where recorded.
//
// Every entry carries source, verifiedOn and confidence (data
// honesty, docs/ACCURACY_PLAN.md). An identity that cannot be
// verified does not belong here; it stays generic and labelled so.

export type VenueArchetype =
  | "sports_bar" | "comedy_club" | "casual_dining" | "fast_food"
  | "cafe" | "bar" | "karaoke_bar" | "music_venue" | "theatre"
  | "concert_hall" | "cinema" | "museum_gallery" | "hotel_lobby"
  | "gym" | "barber_salon" | "bookstore" | "department_store"
  | "pharmacy" | "supermarket" | "convenience" | "retail"
  | "arena" | "generic"
  // Distinct-format restaurants (owner Koreatown follow-up,
  // 2026-12-26): the cooking/service format is the room, not a
  // standard seated dining room. See restaurantFormats.ts.
  | "korean_bbq" | "japanese_bbq" | "hot_pot" | "teppanyaki"
  | "dim_sum" | "buffet" | "conveyor_sushi" | "sushi_bar"
  | "ramen_counter" | "american_bbq" | "diner"
  // Audit-cluster archetypes (2026-12-26, docs/AUDIT_REPORT.md):
  // the 1,826 candidate flags archetyped class by class. Korean
  // cuisine with no BBQ evidence was the last candidate cluster;
  // it is now korean_dining below (2026-12-27), resolved from the
  // cuisine evidence without claiming a tabletop grill.
  | "taqueria" | "steakhouse" | "fried_chicken" | "poke_counter"
  | "izakaya" | "food_hall" | "seafood_boil" | "skewer_grill"
  | "churrascaria" | "fondue"
  // Owner spot-check classes (2026-12-26): a synagogue opened as
  // a convenience store, a carrier store as a variety store,
  // Sephora as a beauty salon, a copy shop as a bakery. Each is
  // its own room, never the retail/food room it defaulted to.
  | "worship" | "phone_store" | "cosmetics_store" | "print_shop"
  // Audit worklist classes (2026-12-27): ice_cream/confectionery
  // were the last unmapped enterable categories (the builder
  // already roomed them by kind; now the archetype says so), and
  // Korean cuisine with no BBQ evidence resolves to seated Korean
  // dining on the cuisine evidence itself — banchan and shared
  // plates, never a guessed tabletop grill.
  | "ice_cream_shop" | "candy_shop" | "korean_dining";

export type VenueTier =
  | "fine" | "upscale" | "casual" | "cafe" | "takeout" | "fast"
  | "bar" | "standard" | "premium" | "generic";

/** The highest tier a known identity may resolve to without
 * explicit evidence. Sports bars resolve through the bar tier;
 * retail/service chains cap at standard. */
export type TierCeiling =
  | "casual" | "fast" | "cafe" | "bar" | "standard" | "upscale";

export type VenueConfidence = "high" | "medium" | "low";

export interface CuratedVenueOverride {
  /** OSM element id, when the stored record is known. */
  id?: number;
  name: string;
  /** Street address the name must also match (normalized). Omit
   * only when id is present. */
  address?: string;
  /** Legacy room kind the interior builder should use. */
  kind: string;
  subtype: string;
  archetype: VenueArchetype;
  tier: VenueTier;
  notes: string;
  source: string;
  verifiedOn: string;
  confidence: Exclude<VenueConfidence, "low">;
}

const OWNER_VERIFIED = "2026-12-26";
const KNOWN_PLACES_SOURCE =
  "game quick-jump list (server/src/places.ts), coordinates/address read from OpenStreetMap";

export const CURATED_VENUE_OVERRIDES: readonly CuratedVenueOverride[] = [
  // The owner's Phase 1 venues first: verified on device
  // 2026-12-26, none may regress.
  {
    id: 6426977889, name: "Buffalo Wild Wings",
    kind: "restaurant", subtype: "sports bar", archetype: "sports_bar",
    tier: "bar",
    notes: "Casual sports bar/restaurant: normal tables and booths, TV walls, bar. Never cloth-table seated dining.",
    source: "Wikipedia: American casual dining restaurant and sports bar franchise specializing in chicken wings; owner-verified on device",
    verifiedOn: OWNER_VERIFIED, confidence: "high",
  },
  {
    id: 2611479030, name: "Buffalo Wild Wings",
    kind: "restaurant", subtype: "sports bar", archetype: "sports_bar",
    tier: "bar",
    notes: "Second stored location; same sports-bar identity at every location.",
    source: "Wikipedia (as above); owner-verified on device",
    verifiedOn: OWNER_VERIFIED, confidence: "high",
  },
  {
    id: 2714986494, name: "Broadway Comedy Club",
    address: "318 West 53rd Street",
    kind: "comedy_club", subtype: "stand-up comedy club",
    archetype: "comedy_club", tier: "bar",
    notes: "Stand-up showroom: low ceiling, stage, brick backdrop, rows of small tables facing the mic, light rig, bar at the back, two-drink minimum. Not a dive bar.",
    source: "venue's own site (broadwaycomedyclub.com) checked 2026-12-26; owner-verified on device",
    verifiedOn: OWNER_VERIFIED, confidence: "high",
  },
  // Most-visited enterable venues (the game's own quick jumps).
  {
    name: "Apollo Theater", address: "253 West 125th Street",
    kind: "theatre", subtype: "music theatre", archetype: "theatre",
    tier: "standard",
    notes: "Harlem theatre house; lobby, raked seats, stage.",
    source: KNOWN_PLACES_SOURCE, verifiedOn: OWNER_VERIFIED, confidence: "high",
  },
  {
    name: "American Museum of Natural History",
    address: "200 Central Park West",
    kind: "museum", subtype: "natural history museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Museum galleries and admissions, Central Park West front.",
    source: KNOWN_PLACES_SOURCE, verifiedOn: OWNER_VERIFIED, confidence: "high",
  },
  {
    name: "Hayden Planetarium", address: "West 81st Street",
    kind: "museum", subtype: "planetarium", archetype: "museum_gallery",
    tier: "standard",
    notes: "Rose Center planetarium; museum gallery treatment.",
    source: KNOWN_PLACES_SOURCE, verifiedOn: OWNER_VERIFIED, confidence: "medium",
  },
  {
    name: "Madison Square Garden", address: "Pennsylvania Plaza",
    kind: "stadium", subtype: "arena", archetype: "arena",
    tier: "standard",
    notes: "Arena bowl and concourse, entered through its own portal system.",
    source: KNOWN_PLACES_SOURCE, verifiedOn: OWNER_VERIFIED, confidence: "high",
  },
  {
    name: "Yankee Stadium", address: "East 161st Street",
    kind: "stadium", subtype: "ballpark", archetype: "arena",
    tier: "standard",
    notes: "Ballpark; modeled grounds and gates.",
    source: KNOWN_PLACES_SOURCE, verifiedOn: OWNER_VERIFIED, confidence: "high",
  },
  {
    name: "Citi Field", address: "Flushing",
    kind: "stadium", subtype: "ballpark", archetype: "arena",
    tier: "standard",
    notes: "Ballpark; modeled grounds and Jackie Robinson Rotunda gate.",
    source: KNOWN_PLACES_SOURCE, verifiedOn: OWNER_VERIFIED, confidence: "high",
  },
  {
    name: "Empire State Building", address: "350 Fifth Avenue",
    kind: "office", subtype: "office lobby", archetype: "hotel_lobby",
    tier: "premium",
    notes: "Signed Fifth Avenue lobby portal; lobby treatment, not a generic office.",
    source: KNOWN_PLACES_SOURCE, verifiedOn: OWNER_VERIFIED, confidence: "high",
  },
];

export interface ChainIdentity {
  /** Canonical display name. */
  name: string;
  archetype: Exclude<VenueArchetype, "generic" | "comedy_club">;
  /** Legacy room kind for this archetype. */
  kind: string;
  tierCeiling: TierCeiling;
  /** OSM brand:wikidata value, when verified against Wikidata. */
  brandWikidata?: string;
  aliases?: readonly string[];
  source: string;
  verifiedOn: string;
  confidence: Exclude<VenueConfidence, "low">;
}

const CHAIN_SOURCE = "chain identity verified against open sources (Wikipedia / company descriptions)";
const WIKIDATA_SOURCE = "Wikidata label/description verified 2026-12-26";
const VERIFIED = "2026-12-26";

const KIND_FOR_ARCHETYPE: Partial<Record<VenueArchetype, string>> = {
  sports_bar: "restaurant", casual_dining: "restaurant",
  fast_food: "fast_food", cafe: "cafe", bar: "bar",
  karaoke_bar: "bar", music_venue: "nightclub", theatre: "theatre",
  concert_hall: "theatre", cinema: "cinema",
  museum_gallery: "museum", hotel_lobby: "hotel",
  gym: "fitness_centre", barber_salon: "hairdresser",
  bookstore: "books", department_store: "department_store",
  pharmacy: "pharmacy", supermarket: "supermarket",
  convenience: "convenience", retail: "shop", arena: "stadium",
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

function chain(
  name: string,
  archetype: ChainIdentity["archetype"],
  tierCeiling: TierCeiling,
  extra: Partial<Pick<ChainIdentity, "brandWikidata" | "aliases" | "source" | "kind">> = {},
): ChainIdentity {
  return {
    name, archetype, tierCeiling,
    kind: extra.kind ?? KIND_FOR_ARCHETYPE[archetype] ?? "shop",
    brandWikidata: extra.brandWikidata,
    aliases: extra.aliases,
    source: extra.source ?? CHAIN_SOURCE,
    verifiedOn: VERIFIED, confidence: "high",
  };
}

/** Known chains and what they actually are. Buffalo Wild Wings is
 * an American casual-dining restaurant and sports-bar franchise
 * specializing in chicken wings (Wikipedia, checked 2026-12-26:
 * https://en.wikipedia.org/wiki/Buffalo_Wild_Wings) — normal
 * tables and booths, TV walls, a bar; never cloth-table dining.
 * The rest are the same class of well-known chains whose identity
 * is not in dispute; the guard's job is that none of them can be
 * talked into fine dining (or a wrong room) by a stray trait. */
export const KNOWN_CHAINS: readonly ChainIdentity[] = [
  // Sports bars / casual sports-bar restaurants.
  chain("Buffalo Wild Wings", "sports_bar", "bar", {
    brandWikidata: "Q509255",
    aliases: ["Buffalo Wild Wings Grill & Bar", "BW3", "B-Dubs"],
    source: "Wikipedia: American casual dining restaurant and sports bar franchise specializing in chicken wings (checked 2026-12-26)",
  }),
  chain("Hooters", "sports_bar", "bar"),
  chain("Miller's Ale House", "sports_bar", "bar"),
  chain("Twin Peaks", "sports_bar", "bar"),
  chain("Walk-On's", "sports_bar", "bar"),
  chain("Dave & Buster's", "sports_bar", "bar", {
    aliases: ["Dave and Buster's", "Dave & Busters"],
  }),
  chain("Yard House", "sports_bar", "bar"),
  // Casual dining.
  chain("Applebee's", "casual_dining", "casual"),
  chain("Chili's", "casual_dining", "casual"),
  chain("TGI Fridays", "casual_dining", "casual", {
    aliases: ["TGI Friday's", "Fridays"],
  }),
  chain("Olive Garden", "casual_dining", "casual"),
  chain("Red Lobster", "casual_dining", "casual"),
  chain("Outback Steakhouse", "steakhouse", "casual"),
  chain("Texas Roadhouse", "steakhouse", "casual"),
  chain("The Cheesecake Factory", "casual_dining", "casual", {
    aliases: ["Cheesecake Factory"],
  }),
  chain("BJ's Restaurant & Brewhouse", "casual_dining", "casual", {
    aliases: ["BJ's Restaurant"],
  }),
  chain("Red Robin", "casual_dining", "casual"),
  chain("Denny's", "casual_dining", "casual"),
  chain("IHOP", "casual_dining", "casual"),
  chain("Waffle House", "casual_dining", "casual"),
  chain("Cracker Barrel", "casual_dining", "casual"),
  chain("Ruby Tuesday", "casual_dining", "casual"),
  chain("Uno Pizzeria & Grill", "casual_dining", "casual", {
    aliases: ["Uno Pizzeria"],
  }),
  chain("Hard Rock Cafe", "casual_dining", "casual"),
  chain("Bubba Gump Shrimp Co.", "casual_dining", "casual", {
    aliases: ["Bubba Gump"],
  }),
  chain("Margaritaville", "casual_dining", "casual"),
  chain("LongHorn Steakhouse", "steakhouse", "casual"),
  chain("Bonefish Grill", "casual_dining", "casual"),
  chain("P.F. Chang's", "casual_dining", "casual", {
    aliases: ["PF Chang's", "P F Chang's"],
  }),
  chain("California Pizza Kitchen", "casual_dining", "casual"),
  chain("Panera Bread", "cafe", "cafe", { aliases: ["Panera"] }),
  // Distinct-format restaurant chains: the format is the identity
  // even when the name carries no format word.
  chain("Gyu-Kaku Japanese BBQ", "japanese_bbq", "casual", {
    aliases: ["Gyu-Kaku", "Gyu Kaku"],
  }),
  chain("Benihana", "teppanyaki", "casual"),
  chain("Haidilao Hot Pot", "hot_pot", "casual", {
    aliases: ["Haidilao"],
  }),
  chain("Din Tai Fung", "dim_sum", "casual"),
  chain("Gen Korean BBQ House", "korean_bbq", "casual", {
    aliases: ["Gen Korean BBQ"],
  }),
  chain("Kura Revolving Sushi Bar", "conveyor_sushi", "casual", {
    aliases: ["Kura Sushi"],
  }),
  // Audit-cluster chains (2026-12-26): Korean fried-chicken
  // franchises are a fried-chicken counter/seated format, not
  // generic Korean dining and not tabletop BBQ; rodizio and
  // fondue chains name their format only through identity.
  chain("Bonchon", "fried_chicken", "casual", {
    source: "Korean fried-chicken franchise (double-fried wings/drumsticks), verified 2026-12-26",
  }),
  chain("bb.q Chicken", "fried_chicken", "casual", {
    aliases: ["bbq Chicken", "BBQ Chicken"],
    source: "South Korean fried-chicken franchise; the name is not barbecue, verified 2026-12-26",
  }),
  chain("Pelicana Chicken", "fried_chicken", "casual", {
    aliases: ["Pelicana"],
    source: "Korean fried-chicken franchise, verified 2026-12-26",
  }),
  chain("Fogo de Chao", "churrascaria", "upscale", {
    aliases: ["Fogo de Chão"],
    source: "Brazilian rodizio-style steakhouse (churrascaria) chain, Wikipedia verified 2026-12-26",
  }),
  chain("Texas de Brazil", "churrascaria", "upscale", {
    source: "Brazilian-American churrascaria/rodizio chain, verified 2026-12-26",
  }),
  chain("The Melting Pot", "fondue", "upscale", {
    aliases: ["Melting Pot"],
    source: "Franchised fondue restaurant chain, Wikipedia verified 2026-12-26",
  }),
  chain("Pokeworks", "poke_counter", "fast", {
    source: "Fast-casual build-your-own poke bowl chain, verified 2026-12-26",
  }),
  chain("BCD Tofu House", "casual_dining", "casual", {
    source: "Korean tofu-house (soondubu) seated-dining chain; not tabletop BBQ",
  }),
  // Fast food / counter service.
  chain("McDonald's", "fast_food", "fast", { aliases: ["McDonalds"] }),
  chain("Burger King", "fast_food", "fast"),
  chain("Wendy's", "fast_food", "fast"),
  chain("Taco Bell", "fast_food", "fast"),
  chain("KFC", "fast_food", "fast"),
  chain("Popeyes", "fast_food", "fast"),
  chain("Chick-fil-A", "fast_food", "fast"),
  chain("Five Guys", "fast_food", "fast"),
  chain("Shake Shack", "fast_food", "fast"),
  chain("Chipotle", "fast_food", "fast"),
  chain("Subway", "fast_food", "fast"),
  chain("Domino's", "fast_food", "fast"),
  chain("Pizza Hut", "fast_food", "fast"),
  chain("Little Caesars", "fast_food", "fast"),
  chain("Wingstop", "fast_food", "fast"),
  chain("Jersey Mike's", "fast_food", "fast"),
  chain("Jimmy John's", "fast_food", "fast"),
  chain("Panda Express", "fast_food", "fast"),
  chain("Raising Cane's", "fast_food", "fast", {
    aliases: ["Raising Cane's Chicken Fingers"],
  }),
  chain("Whataburger", "fast_food", "fast"),
  chain("Sonic Drive-In", "fast_food", "fast", { aliases: ["Sonic"] }),
  chain("Arby's", "fast_food", "fast"),
  chain("Sweetgreen", "fast_food", "fast"),
  // Coffee / cafe chains.
  chain("Starbucks", "cafe", "cafe"),
  chain("Dunkin'", "cafe", "cafe", { aliases: ["Dunkin", "Dunkin' Donuts"] }),
  chain("Tim Hortons", "cafe", "cafe"),
  chain("Pret A Manger", "cafe", "cafe", { aliases: ["Pret"] }),
  chain("Gregorys Coffee", "cafe", "cafe"),
  chain("Joe & The Juice", "cafe", "cafe"),
  // Pharmacy / drugstore chains (Phase 2).
  chain("CVS Pharmacy", "pharmacy", "standard", {
    brandWikidata: "Q2078880", aliases: ["CVS"], source: WIKIDATA_SOURCE,
  }),
  chain("Walgreens", "pharmacy", "standard", {
    brandWikidata: "Q1591889", source: WIKIDATA_SOURCE,
  }),
  chain("Duane Reade", "pharmacy", "standard", {
    brandWikidata: "Q5310380", source: WIKIDATA_SOURCE,
  }),
  chain("Rite Aid", "pharmacy", "standard", {
    brandWikidata: "Q3433273", source: WIKIDATA_SOURCE,
  }),
  // Department / big-box stores (Phase 2).
  chain("Target", "department_store", "standard", {
    brandWikidata: "Q1046951", source: WIKIDATA_SOURCE,
  }),
  chain("Walmart", "department_store", "standard", {
    brandWikidata: "Q483551", source: WIKIDATA_SOURCE,
  }),
  chain("Macy's", "department_store", "standard", {
    brandWikidata: "Q629269", source: WIKIDATA_SOURCE,
  }),
  chain("Bloomingdale's", "department_store", "standard", {
    brandWikidata: "Q283383", source: WIKIDATA_SOURCE,
  }),
  chain("Costco", "department_store", "standard", {
    brandWikidata: "Q715583", aliases: ["Costco Wholesale"],
    source: WIKIDATA_SOURCE,
  }),
  chain("IKEA", "retail", "standard", {
    brandWikidata: "Q54078", kind: "hardware", source: WIKIDATA_SOURCE,
  }),
  chain("Best Buy", "retail", "standard", {
    brandWikidata: "Q533415", kind: "electronics", source: WIKIDATA_SOURCE,
  }),
  chain("Apple Store", "retail", "standard", {
    brandWikidata: "Q421253", kind: "electronics", source: WIKIDATA_SOURCE,
  }),
  chain("The Home Depot", "retail", "standard", {
    brandWikidata: "Q864407", aliases: ["Home Depot"], kind: "hardware",
    source: WIKIDATA_SOURCE,
  }),
  chain("Lowe's", "retail", "standard", {
    brandWikidata: "Q1373493", kind: "hardware", source: WIKIDATA_SOURCE,
  }),
  // Cosmetics stores sell makeup/skincare from display counters;
  // they are not beauty salons (no chairs, no treatments). The
  // old retail/beauty_salon identity is what put Sephora in the
  // nail-salon room (owner spot-check, 2026-12-26).
  chain("Sephora", "cosmetics_store", "standard", {
    brandWikidata: "Q2408041", kind: "cosmetics", source: WIKIDATA_SOURCE,
  }),
  chain("Ulta Beauty", "cosmetics_store", "standard", {
    brandWikidata: "Q7880076", aliases: ["Ulta"], kind: "cosmetics",
    source: WIKIDATA_SOURCE,
  }),
  chain("Sally Beauty", "cosmetics_store", "standard", {
    kind: "cosmetics",
  }),
  chain("MAC Cosmetics", "cosmetics_store", "standard", {
    kind: "cosmetics",
  }),
  // Mobile carrier stores: display tables, plan/service counter,
  // accessories wall. Never a variety store with snack shelves
  // (T-Mobile Times Square, owner spot-check 2026-12-26).
  chain("T-Mobile", "phone_store", "standard", {
    kind: "mobile_phone", aliases: ["T Mobile"],
  }),
  chain("Verizon", "phone_store", "standard", {
    kind: "mobile_phone", aliases: ["Verizon Wireless"],
  }),
  chain("AT&T", "phone_store", "standard", {
    kind: "mobile_phone", aliases: ["AT&T Mobility", "ATT"],
  }),
  chain("Metro by T-Mobile", "phone_store", "standard", {
    kind: "mobile_phone", aliases: ["MetroPCS", "Metro PCS"],
  }),
  chain("Cricket Wireless", "phone_store", "standard", {
    kind: "mobile_phone", aliases: ["Cricket"],
  }),
  chain("Boost Mobile", "phone_store", "standard", {
    kind: "mobile_phone",
  }),
  chain("UScellular", "phone_store", "standard", {
    kind: "mobile_phone", aliases: ["U.S. Cellular"],
  }),
  // Copy/print shops: copiers, paper, binding, pickup shelf.
  // Never a bakery/food room (Copy Experts, Upper West Side,
  // owner spot-check 2026-12-26).
  chain("FedEx Office", "print_shop", "standard", {
    kind: "copyshop",
  }),
  chain("The UPS Store", "print_shop", "standard", {
    kind: "copyshop", aliases: ["UPS Store"],
  }),
  chain("Staples", "print_shop", "standard", {
    kind: "copyshop",
    source: "office-supply chain with print/copy center; print-shop room (copiers, paper, binding)",
  }),
  // Bookstores (Phase 2).
  chain("Barnes & Noble", "bookstore", "standard", {
    brandWikidata: "Q795454", source: WIKIDATA_SOURCE,
  }),
  // Gyms (Phase 2).
  chain("Planet Fitness", "gym", "standard", {
    brandWikidata: "Q7201095", source: WIKIDATA_SOURCE,
  }),
  chain("Blink Fitness", "gym", "standard", {
    brandWikidata: "Q65621568", source: WIKIDATA_SOURCE,
  }),
  chain("Crunch Fitness", "gym", "standard", {
    brandWikidata: "Q5190093", aliases: ["Crunch"], source: WIKIDATA_SOURCE,
  }),
  chain("SoulCycle", "gym", "standard", {
    brandWikidata: "Q17084730", source: WIKIDATA_SOURCE,
  }),
  chain("Orangetheory Fitness", "gym", "standard", {
    brandWikidata: "Q25005163", aliases: ["OrangeTheory"],
    source: WIKIDATA_SOURCE,
  }),
  chain("Anytime Fitness", "gym", "standard", {
    brandWikidata: "Q4778364", source: WIKIDATA_SOURCE,
  }),
  chain("LA Fitness", "gym", "standard", {
    brandWikidata: "Q6457180", source: WIKIDATA_SOURCE,
  }),
  chain("Equinox", "gym", "standard"),
  // Barber / salon chains (Phase 2).
  chain("Supercuts", "barber_salon", "standard", {
    brandWikidata: "Q7643239", source: WIKIDATA_SOURCE,
  }),
  chain("Great Clips", "barber_salon", "standard", {
    brandWikidata: "Q5598967", source: WIKIDATA_SOURCE,
  }),
  chain("Drybar", "barber_salon", "standard", {
    brandWikidata: "Q18352685", source: WIKIDATA_SOURCE,
  }),
  // Supermarkets (Phase 2).
  chain("Trader Joe's", "supermarket", "standard", {
    brandWikidata: "Q688825", source: WIKIDATA_SOURCE,
  }),
  chain("Whole Foods Market", "supermarket", "standard", {
    brandWikidata: "Q1809448", aliases: ["Whole Foods"],
    source: WIKIDATA_SOURCE,
  }),
  // Cinemas (Phase 2).
  chain("AMC Theatres", "cinema", "standard", {
    brandWikidata: "Q294721", aliases: ["AMC"], source: WIKIDATA_SOURCE,
  }),
  chain("Regal Cinemas", "cinema", "standard", {
    brandWikidata: "Q835638", aliases: ["Regal"], source: WIKIDATA_SOURCE,
  }),
];
