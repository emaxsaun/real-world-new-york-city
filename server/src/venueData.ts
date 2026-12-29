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
  // Tier 1 remainder batch, 2026-12-28: identity outranks lot
  // evidence for the sheet landmarks. A PLUTO land-use class,
  // SLA license or DCWP category on the lot must never talk
  // MoMA into retail, Radio City into a bar, or Barclays into
  // the transit tenant underneath it. Addresses read from
  // OpenStreetMap tags / the reference sheets 2026-12-28.
  {
    name: "Radio City Music Hall", address: "1260 Sixth Avenue",
    kind: "theatre", subtype: "music hall", archetype: "concert_hall",
    tier: "standard",
    notes: "Art Deco music hall; marquee entrance, raked auditorium, stage. Not a bar or generic theatre tenant.",
    source: "docs/landmarks/radio-city-music-hall.md (Wikipedia/Wikidata Q753437, OSM way 266170808)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Museum of Modern Art", address: "11 West 53rd Street",
    kind: "museum", subtype: "modern art museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Modern art museum and sculpture garden; gallery floors, not office or retail on the lot.",
    source: "docs/landmarks/museum-of-modern-art.md (Wikipedia/Wikidata Q188740)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "The Museum of Modern Art", address: "11 West 53rd Street",
    kind: "museum", subtype: "modern art museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Mapped-name variant of MoMA; same museum identity.",
    source: "docs/landmarks/museum-of-modern-art.md (Wikipedia/Wikidata Q188740)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Whitney Museum of American Art",
    address: "99 Gansevoort Street",
    kind: "museum", subtype: "American art museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "American art museum at the High Line's south end; gallery floors and terraces.",
    source: "docs/landmarks/whitney-museum-of-american-art.md (Wikipedia/Wikidata Q639791, OSM way 288749896)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "United Nations Headquarters", address: "First Avenue",
    kind: "office", subtype: "United Nations headquarters",
    archetype: "generic", tier: "standard",
    notes: "UN headquarters complex: Secretariat slab, General Assembly hall, visitor entrance. Not a generic office tenant.",
    source: "docs/landmarks/united-nations-headquarters.md (Wikipedia/Wikidata Q11297, OSM way 48869328)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "New York City Hall", address: "260 Broadway",
    kind: "townhall", subtype: "city hall", archetype: "generic",
    tier: "standard",
    notes: "City Hall in City Hall Park; civic rotunda and council rooms, front steps to Broadway.",
    source: "docs/landmarks/new-york-city-hall.md (Wikipedia/Wikidata Q1065206, OSM way 575213527)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Federal Hall", address: "26 Wall Street",
    kind: "museum", subtype: "national memorial museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Federal Hall National Memorial; Broad Street portico, rotunda, Washington statue. Entered through its Tier 1 recipe door.",
    source: "docs/landmarks/federal-hall.md (Wikipedia/Wikidata Q858689, OSM way 109337830)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Federal Hall National Memorial", address: "26 Wall Street",
    kind: "museum", subtype: "national memorial museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Mapped-name variant of Federal Hall; same memorial identity.",
    source: "docs/landmarks/federal-hall.md (Wikipedia/Wikidata Q858689, OSM way 109337830)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Barclays Center", address: "620 Atlantic Avenue",
    kind: "stadium", subtype: "arena", archetype: "arena",
    tier: "standard",
    notes: "Arena over Atlantic Terminal; oculus entrance canopy. The transit lot underneath does not make it a station tenant.",
    source: "docs/landmarks/barclays-center.md (Wikipedia/Wikidata Q807966, OSM relation 8610205)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Brooklyn Museum", address: "200 Eastern Parkway",
    kind: "museum", subtype: "art museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Beaux-Arts art museum; glass entrance pavilion, court interior. Entered through its Tier 1 recipe door.",
    source: "docs/landmarks/brooklyn-museum.md (Wikipedia/Wikidata Q632682, OSM way 1432069915)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Stephen A. Schwarzman Building",
    address: "476 Fifth Avenue",
    kind: "library", subtype: "research library",
    archetype: "generic", tier: "standard",
    notes: "NYPL flagship; Fifth Avenue steps, lions, Astor Hall. Entered through its Tier 1 recipe door; never a retail tenant on the lot.",
    source: "docs/landmarks/new-york-public-library-main-branch.md (Wikipedia/Wikidata Q7013887, OSM way 265302076)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "New York Public Library Main Branch",
    address: "476 Fifth Avenue",
    kind: "library", subtype: "research library",
    archetype: "generic", tier: "standard",
    notes: "Mapped-name variant of the Schwarzman Building; same library identity.",
    source: "docs/landmarks/new-york-public-library-main-branch.md (Wikipedia/Wikidata Q7013887, OSM way 265302076)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Columbia University", address: "116th Street",
    kind: "university", subtype: "university campus",
    archetype: "generic", tier: "standard",
    notes: "University campus around Low Memorial Library; gates on Broadway/Amsterdam at West 116th.",
    source: "docs/landmarks/columbia-university.md (Wikipedia/Wikidata Q49088, OSM way 732228095)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  // Tier 1 fourth batch + arena class, 2026-12-28: identity
  // outranks lot/retail/co-tenant evidence. The arena entries
  // are the Barclays screenshot class (owner 2026-12-28): a
  // stadium/arena name at its real address is an arena room
  // — court, bowl, concourse — never a retail store, whatever
  // tenant or land-use evidence shares the lot.
  {
    name: "Madison Square Garden", address: "4 Pennsylvania Plaza",
    kind: "stadium", subtype: "arena", archetype: "arena",
    tier: "standard",
    notes: "Arena over Penn Station; landmark door interior. The station and retail tenants below do not re-room it.",
    source: "docs/landmarks/madison-square-garden.md (OSM way 138141251, address read from OpenStreetMap 2026-12-28)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Yankee Stadium", address: "1 East 161st Street",
    kind: "stadium", subtype: "ballpark", archetype: "arena",
    tier: "standard",
    notes: "Ballpark; modeled bowl outdoors, arena room at any interior door. Never retail.",
    source: "docs/landmarks/yankee-stadium.md (OSM way 24801630, address read from OpenStreetMap 2026-12-28)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Citi Field", address: "41 Seaver Way",
    kind: "stadium", subtype: "ballpark", archetype: "arena",
    tier: "standard",
    notes: "Ballpark; modeled bowl outdoors, arena room at any interior door. Never retail.",
    source: "docs/landmarks/citi-field.md (OSM way 604023701, address read from OpenStreetMap 2026-12-28)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Arthur Ashe Stadium", address: "122-02 Roosevelt Avenue",
    kind: "stadium", subtype: "tennis stadium", archetype: "arena",
    tier: "standard",
    notes: "Tennis stadium at the USTA Billie Jean King National Tennis Center; arena room, never retail.",
    source: "docs/landmarks/arthur-ashe-stadium.md (OSM way 284859611, address read from OpenStreetMap 2026-12-28)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Low Memorial Library", address: "535 West 116th Street",
    kind: "library", subtype: "university library",
    archetype: "generic", tier: "standard",
    notes: "Columbia's Low Library; south portico and steps, Alma Mater. Entered through its Tier 1 recipe door.",
    source: "docs/landmarks/columbia-university.md (OSM way 274995757, entrance node 3347295524)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "New York Stock Exchange", address: "11 Wall Street",
    kind: "museum", subtype: "stock exchange",
    archetype: "museum_gallery", tier: "standard",
    notes: "Stock exchange; Broad Street Corinthian portico, trading floor. Entered through its Tier 1 recipe door; never an office or retail tenant on the lot.",
    source: "docs/landmarks/new-york-stock-exchange.md (OSM way 278053530)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "National September 11 Memorial & Museum",
    address: "180 Greenwich Street",
    kind: "museum", subtype: "memorial museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "9/11 memorial and museum; pools at grade, museum below. Never office or retail on the lot.",
    source: "docs/landmarks/national-september-11-memorial-museum.md (Wikipedia/Wikidata Q1136137, OSM way 129835611)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Frick Collection", address: "1 East 70th Street",
    kind: "museum", subtype: "art museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Art museum in the Frick mansion; gallery rooms, not a residence or retail tenant.",
    source: "docs/landmarks/frick-collection.md (Wikipedia/Wikidata Q682827, address read from OpenStreetMap 2026-12-28)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Morgan Library & Museum", address: "225 Madison Avenue",
    kind: "museum", subtype: "museum and research library",
    archetype: "museum_gallery", tier: "standard",
    notes: "Museum and research library; gallery and reading rooms, not an office tenant.",
    source: "docs/landmarks/morgan-library-museum.md (Wikipedia/Wikidata Q1478423, address read from OpenStreetMap 2026-12-28)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "The Morgan Library & Museum", address: "225 Madison Avenue",
    kind: "museum", subtype: "museum and research library",
    archetype: "museum_gallery", tier: "standard",
    notes: "Mapped-name variant of the Morgan; same museum identity.",
    source: "docs/landmarks/morgan-library-museum.md (Wikipedia/Wikidata Q1478423)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Museum of the City of New York",
    address: "1220 Fifth Avenue",
    kind: "museum", subtype: "history museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "History and art museum on Fifth Avenue at East 103rd Street; gallery floors.",
    source: "docs/landmarks/museum-of-the-city-of-new-york.md (Wikipedia/Wikidata Q1321141, OSM way 271220752)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Brooklyn Academy of Music", address: "Lafayette Avenue",
    kind: "theatre", subtype: "performing arts center",
    archetype: "theatre", tier: "standard",
    notes: "Multi-arts center in Fort Greene; auditorium and lobby, not a retail tenant.",
    source: "docs/landmarks/brooklyn-academy-of-music.md (Wikipedia/Wikidata Q72912)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "MoMA PS1", address: "22-01 Jackson Avenue",
    kind: "museum", subtype: "contemporary art museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Contemporary art museum in a former schoolhouse, Long Island City; gallery rooms and courtyard.",
    source: "docs/landmarks/moma-ps1.md (Wikipedia/Wikidata Q1139848, OSM way 370574294)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "New York Hall of Science", address: "47-01 111th Street",
    kind: "museum", subtype: "science museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Science museum in Flushing Meadows Corona Park; exhibit halls, not a park tenant.",
    source: "docs/landmarks/new-york-hall-of-science.md (Wikipedia/Wikidata Q2306200, OSM way 284860788)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  // Tier 1 fifth batch, 2026-12-28: identity outranks lot
  // evidence for the new sheet landmarks and the three new
  // entrance-recipe fronts. Addresses from the reference
  // sheets / OpenStreetMap tags read 2026-12-28.
  {
    name: "Central Library", address: "10 Grand Army Plaza",
    kind: "library", subtype: "central library",
    archetype: "generic", tier: "standard",
    notes: "Brooklyn Public Library Central Library; gilded screen, reading rooms. Entered through its Tier 1 recipe door; never a retail tenant on the lot.",
    source: "docs/landmarks/brooklyn-public-library-central.md (OSM way 250229992, entrance node 6168939576)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Brooklyn Public Library", address: "10 Grand Army Plaza",
    kind: "library", subtype: "central library",
    archetype: "generic", tier: "standard",
    notes: "Mapped-name variant of the Central Library at Grand Army Plaza; branch records elsewhere do not match this address.",
    source: "docs/landmarks/brooklyn-public-library-central.md (OSM way 250229992)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Saint Patrick’s Cathedral", address: "625 Fifth Avenue",
    kind: "place_of_worship", subtype: "cathedral",
    archetype: "worship", tier: "standard",
    notes: "Gothic Revival cathedral; twin spires, rose window, nave. Entered through its Tier 1 recipe door; never a retail tenant on the lot.",
    source: "docs/landmarks/st-patricks-cathedral.md (Wikipedia/Wikidata Q624556, OSM way 266010379)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "St. Patrick's Cathedral", address: "625 Fifth Avenue",
    kind: "place_of_worship", subtype: "cathedral",
    archetype: "worship", tier: "standard",
    notes: "Mapped-name variant of Saint Patrick's Cathedral; same cathedral identity.",
    source: "docs/landmarks/st-patricks-cathedral.md (Wikipedia/Wikidata Q624556, OSM way 266010379)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "General Grant National Memorial",
    address: "501 Riverside Drive",
    kind: "museum", subtype: "national memorial museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Grant's Tomb; domed mausoleum, portico, rotunda. Entered through its Tier 1 recipe door.",
    source: "docs/landmarks/grants-tomb.md (Wikipedia/Wikidata Q1025105, OSM way 271922197)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Grant's Tomb", address: "501 Riverside Drive",
    kind: "museum", subtype: "national memorial museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Mapped-name variant of the General Grant National Memorial; same memorial identity.",
    source: "docs/landmarks/grants-tomb.md (Wikipedia/Wikidata Q1025105, OSM way 271922197)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Stonewall Inn", address: "53 Christopher Street",
    kind: "bar", subtype: "gay bar",
    archetype: "bar", tier: "bar",
    notes: "Historic gay bar at the site of the 1969 Stonewall riots; bar room, never retail.",
    source: "docs/landmarks/stonewall-inn.md (Wikipedia/Wikidata Q1261362)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Tenement Museum", address: "103 Orchard Street",
    kind: "museum", subtype: "tenement museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Lower East Side Tenement Museum at 97 and 103 Orchard Street; restored tenement apartments.",
    source: "docs/landmarks/tenement-museum.md (Wikipedia/Wikidata Q901533)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Jewish Museum", address: "1109 Fifth Avenue",
    kind: "museum", subtype: "art museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Art and Jewish culture museum in the Felix Warburg mansion on Museum Mile.",
    source: "docs/landmarks/jewish-museum.md (Wikipedia/Wikidata Q592116)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Cooper Hewitt, Smithsonian Design Museum",
    address: "2 East 91st Street",
    kind: "museum", subtype: "design museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Design museum in the Andrew Carnegie Mansion on Museum Mile.",
    source: "docs/landmarks/cooper-hewitt-smithsonian-design-museum.md (Wikipedia/Wikidata Q1129820)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Castle Clinton", address: "Battery Park",
    kind: "museum", subtype: "national monument",
    archetype: "museum_gallery", tier: "standard",
    notes: "Circular sandstone fort in Battery Park; courtyard and ferry ticket hall, not a park tenant.",
    source: "docs/landmarks/castle-clinton.md (Wikipedia/Wikidata Q1049423)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Fraunces Tavern", address: "54 Pearl Street",
    kind: "bar", subtype: "tavern and museum",
    archetype: "bar", tier: "bar",
    notes: "Colonial tavern, restaurant and museum at Pearl and Broad Streets.",
    source: "docs/landmarks/fraunces-tavern.md (Wikipedia/Wikidata Q2947539)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Alexander Hamilton U.S. Custom House",
    address: "1 Bowling Green",
    kind: "museum", subtype: "museum and government building",
    archetype: "museum_gallery", tier: "standard",
    notes: "Beaux-Arts custom house housing the National Museum of the American Indian; rotunda interior.",
    source: "docs/landmarks/alexander-hamilton-us-custom-house.md (Wikipedia/Wikidata Q2068997)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Manhattan Municipal Building", address: "1 Centre Street",
    kind: "office", subtype: "municipal building",
    archetype: "generic", tier: "standard",
    notes: "Civic Center municipal tower over Chambers Street; civic lobby, not a generic office tenant.",
    source: "docs/landmarks/manhattan-municipal-building.md (Wikipedia/Wikidata Q1156778)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "New York Transit Museum",
    address: "99 Schermerhorn Street",
    kind: "museum", subtype: "transit museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Transit museum in the decommissioned Court Street station, Brooklyn Heights.",
    source: "docs/landmarks/new-york-transit-museum.md (Wikipedia/Wikidata Q1503777)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Museum of the Moving Image",
    address: "36-01 35th Avenue",
    kind: "museum", subtype: "media museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Film, television and digital media museum in Astoria.",
    source: "docs/landmarks/museum-of-the-moving-image.md (Wikipedia/Wikidata Q465765)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Louis Armstrong House Museum",
    address: "34-56 107th Street",
    kind: "museum", subtype: "house museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Louis Armstrong's Corona home and garden, preserved as a house museum.",
    source: "docs/landmarks/louis-armstrong-house-museum.md (Wikipedia/Wikidata Q6686652)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Wave Hill", address: "4900 Independence Avenue",
    kind: "museum", subtype: "public garden and cultural center",
    archetype: "museum_gallery", tier: "standard",
    notes: "Public garden and cultural center over the Hudson in Riverdale.",
    source: "docs/landmarks/wave-hill.md (Wikipedia/Wikidata Q3089144)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Roosevelt Island Tramway", address: "East 59th Street",
    kind: "train_station", subtype: "aerial tramway terminal",
    archetype: "generic", tier: "standard",
    notes: "Aerial tramway terminal at East 59th Street and Second Avenue; modeled terminal stairs, never a generic tenant.",
    source: "docs/landmarks/roosevelt-island-tramway.md (Wikipedia/Wikidata Q641980)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  // Tier 1 final batch, 2026-12-28 (100 sheets): identity
  // outranks lot evidence for the last sheet landmarks and
  // the three final entrance-recipe fronts. Addresses from
  // the reference sheets / OpenStreetMap tags read
  // 2026-12-28.
  {
    name: "Cathedral of Saint John the Divine",
    address: "1047 Amsterdam Avenue",
    kind: "place_of_worship", subtype: "cathedral",
    archetype: "worship", tier: "standard",
    notes: "Unfinished Gothic cathedral; west front, rose window, nave. Entered through its Tier 1 recipe door; never a retail tenant on the lot.",
    source: "docs/landmarks/cathedral-of-st-john-the-divine.md (Wikipedia/Wikidata Q865655, OSM relation 3624833)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Cathedral of St. John the Divine",
    address: "1047 Amsterdam Avenue",
    kind: "place_of_worship", subtype: "cathedral",
    archetype: "worship", tier: "standard",
    notes: "Mapped-name variant of the Cathedral of Saint John the Divine; same cathedral identity.",
    source: "docs/landmarks/cathedral-of-st-john-the-divine.md (Wikipedia/Wikidata Q865655, OSM relation 3624833)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "National Museum of the American Indian",
    address: "1 Bowling Green",
    kind: "museum", subtype: "museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "George Gustav Heye Center inside the Alexander Hamilton U.S. Custom House; rotunda interior. Entered through its Tier 1 recipe door.",
    source: "docs/landmarks/alexander-hamilton-us-custom-house.md (Wikipedia/Wikidata Q2068997, OSM relation 3695753)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Trinity Church", address: "89 Broadway",
    kind: "place_of_worship", subtype: "church",
    archetype: "worship", tier: "standard",
    notes: "Gothic Revival brownstone church and spire at Broadway and Wall Street; nave interior. Entered through its Tier 1 recipe door; never a retail tenant on the lot.",
    source: "docs/landmarks/trinity-church.md (Wikipedia/Wikidata Q866896, OSM way 278039453)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "New York Penn Station", address: "234 West 31st Street",
    kind: "train_station", subtype: "railroad station",
    archetype: "generic", tier: "standard",
    notes: "Penn Station concourses under Madison Square Garden; Amtrak, LIRR and NJ Transit. Never an arena or retail tenant on the lot.",
    source: "docs/landmarks/penn-station.md (Wikipedia/Wikidata Q54451, address read from OpenStreetMap 2026-12-28)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Pennsylvania Station", address: "234 West 31st Street",
    kind: "train_station", subtype: "railroad station",
    archetype: "generic", tier: "standard",
    notes: "Mapped-name variant of Penn Station; same station identity.",
    source: "docs/landmarks/penn-station.md (Wikipedia/Wikidata Q54451)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Riverside Church", address: "490 Riverside Drive",
    kind: "place_of_worship", subtype: "church",
    archetype: "worship", tier: "standard",
    notes: "Neo-Gothic interdenominational church with carillon tower over Riverside Drive at West 120th Street, across from Grant's Tomb.",
    source: "docs/landmarks/riverside-church.md (Wikipedia/Wikidata Q1156586, OSM way 274986253)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Governors Island", address: "Governors Island",
    kind: "park", subtype: "island park and historic district",
    archetype: "generic", tier: "standard",
    notes: "Ferry-served island park and historic district in the harbor; Fort Jay, Castle Williams and Nolan Park, never a tenant.",
    source: "docs/landmarks/governors-island.md (Wikipedia/Wikidata Q1190547)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "South Street Seaport Museum", address: "12 Fulton Street",
    kind: "museum", subtype: "maritime museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Maritime museum in the South Street Seaport historic district at Fulton and South Streets; gallery rooms and historic ships, not retail.",
    source: "docs/landmarks/south-street-seaport.md (Wikipedia/Wikidata Q223000, museum address read from OpenStreetMap 2026-12-28)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Kings Theatre", address: "1027 Flatbush Avenue",
    kind: "theatre", subtype: "theatre",
    archetype: "theatre", tier: "standard",
    notes: "1929 Loew's Wonder Theatre movie palace in Flatbush, restored as a live performance venue; auditorium and grand lobby, not retail.",
    source: "docs/landmarks/kings-theatre.md (Wikipedia/Wikidata Q6413028, OSM way 250132955)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Van Cortlandt House Museum", address: "Van Cortlandt Park",
    kind: "museum", subtype: "house museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Oldest surviving house in the Bronx (1748), a historic house museum in Van Cortlandt Park; never a residence tenant.",
    source: "docs/landmarks/van-cortlandt-house-museum.md (Wikipedia/Wikidata Q7913249, OSM way 276512435)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Woodlawn Cemetery", address: "Webster Avenue",
    kind: "cemetery", subtype: "cemetery",
    archetype: "generic", tier: "standard",
    notes: "Landscaped National Historic Landmark cemetery in the northern Bronx; mausoleums and monuments, never a park tenant.",
    source: "docs/landmarks/woodlawn-cemetery.md (Wikipedia/Wikidata Q2000666, OSM way 43317041)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "The Noguchi Museum", address: "9-01 33rd Road",
    kind: "museum", subtype: "art museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Isamu Noguchi's museum and sculpture garden in Long Island City; gallery rooms and garden court, not an industrial tenant.",
    source: "docs/landmarks/noguchi-museum.md (Wikipedia/Wikidata Q836080, OSM way 383689939)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Noguchi Museum", address: "9-01 33rd Road",
    kind: "museum", subtype: "art museum",
    archetype: "museum_gallery", tier: "standard",
    notes: "Mapped-name variant of The Noguchi Museum; same museum identity.",
    source: "docs/landmarks/noguchi-museum.md (Wikipedia/Wikidata Q836080, OSM way 383689939)",
    verifiedOn: "2026-12-28", confidence: "high",
  },
  {
    name: "Historic Richmond Town", address: "Richmond Road",
    kind: "museum", subtype: "museum village",
    archetype: "museum_gallery", tier: "standard",
    notes: "Farm museum complex of historic village buildings at Richmond Road and Arthur Kill Road, Staten Island; never a residential tenant.",
    source: "docs/landmarks/historic-richmond-town.md (Wikipedia/Wikidata Q5773646, OSM relation 14896256)",
    verifiedOn: "2026-12-28", confidence: "high",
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
