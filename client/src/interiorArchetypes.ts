// Data-driven interior archetypes (accuracy Phase 2, 2026-12-26).
//
// Interiors used to be chosen by a long chain of category
// heuristics and hand-coded room generators. This module is the
// template layer over them: every archetype is data — a detail
// line, the reusable room parts it is built from, and where those
// parts stand — and planInterior() turns a template plus a room
// size into a deterministic layout plan.
//
// Migration rule (docs/ACCURACY_PLAN.md): existing interiors keep
// their look. The hand-built branches in game.ts still draw the
// rooms they always drew; the plan records what those rooms are
// made of (golden snapshot in tests/accuracy-phase2.check.ts) and
// drives the parts for the archetypes Phase 2 adds or separates
// (music venue, concert hall dressing, karaoke private rooms,
// department-store fitting rooms, pharmacy counter, and the
// chain rooms). Seating, ordering, shifts, deliveries, hours and
// regulars ride the existing systems untouched.

import type { VenueArchetype } from "./venueIdentity";

/** Reusable room parts. The game builder knows how to draw each
 * one with colliders and seats; templates only say which parts a
 * room has and where they stand. */
export type RoomPartKind =
  | "stage" | "bar" | "booths" | "host_stand" | "counter"
  | "shelving" | "seating_cluster" | "kitchen_pass" | "tv_wall"
  | "fitting_rooms" | "box_office" | "reception" | "display"
  | "private_rooms" | "acoustic_shell" | "speaker_stacks"
  | "gallery_benches" | "lockers" | "concierge" | "waiting_bench"
  | "pharmacy_counter" | "staff_picks"
  | "grill_table" | "hot_pot_table" | "teppanyaki_griddle"
  | "dim_sum_cart" | "buffet_line" | "conveyor_belt" | "smoker"
  // Audit-cluster separating parts (2026-12-26): each new
  // archetype's room is told apart by its own furniture.
  | "taco_counter" | "steakhouse_case" | "fryer_counter"
  | "poke_line" | "izakaya_counter" | "food_stall" | "boil_table"
  | "skewer_counter" | "rodizio_station" | "fondue_table"
  // Owner spot-check classes (2026-12-26).
  | "pews" | "sanctuary" | "phone_tables" | "accessories_wall"
  | "beauty_counter" | "copier_row" | "paper_shelves";

export interface RoomPart {
  kind: RoomPartKind;
  /** Centre in room metres: u across, v from back (-d/2) to door. */
  u: number;
  v: number;
  /** Sign text the part carries, when it carries one. */
  label?: string;
}

export interface InteriorTemplate {
  archetype: VenueArchetype;
  /** Player-facing detail line for the room. */
  detail: string;
  /** Parts as fractions of room width/depth, resolved by
   * planInterior: u in [-0.5, 0.5] of width, v in [-0.5, 0.5]
   * of depth (back wall -0.5, door +0.5). */
  parts: readonly { kind: RoomPartKind; u: number; v: number; label?: string }[];
  /** True when game.ts already draws this room hand-built and the
   * plan is a record of it, not a replacement. */
  migrated: boolean;
}

export interface InteriorPlan {
  archetype: VenueArchetype;
  detail: string;
  width: number;
  depth: number;
  parts: RoomPart[];
  migrated: boolean;
}

const part = (
  kind: RoomPartKind, u: number, v: number, label?: string,
) => ({ kind, u, v, label });

/** Templates in the brief's priority order. Comedy club and
 * sports bar are Phase 1 rooms, kept exactly; theatre/concert
 * hall, music venue, karaoke, museum, hotel, gym, barber/salon,
 * bookstore, department store, pharmacy and the common chains
 * follow. */
export const INTERIOR_TEMPLATES: Record<VenueArchetype, InteriorTemplate> = {
  comedy_club: {
    archetype: "comedy_club", migrated: true,
    detail: "Comedy club · stage · small tables facing the mic · bar at the back · two-drink minimum",
    parts: [
      part("stage", 0, -0.39, "brick backdrop · mic"),
      part("seating_cluster", -0.32, 0.05, "small tables facing the stage"),
      part("seating_cluster", 0.32, 0.05, "small tables facing the stage"),
      part("bar", -0.3, 0.43, "bar at the back"),
      part("box_office", 0.3, 0.43, "BOX OFFICE · two-drink minimum"),
    ],
  },
  sports_bar: {
    archetype: "sports_bar", migrated: true,
    detail: "Sports bar · booths · normal tables · TV walls · bar",
    parts: [
      part("bar", -0.39, -0.03, "long bar"),
      part("booths", 0.39, -0.3), part("booths", 0.39, 0.01),
      part("booths", 0.39, 0.32),
      part("seating_cluster", 0.05, -0.1, "normal tables"),
      part("tv_wall", 0.47, 0, "TV walls over the booths"),
      part("tv_wall", 0.1, -0.47, "TV wall on the back wall"),
    ],
  },
  theatre: {
    archetype: "theatre", migrated: true,
    detail: "Lobby · auditorium · stage · take a seat for the show",
    parts: [
      part("box_office", -0.29, 0.44, "BOX OFFICE"),
      part("counter", 0.29, 0.44, "SOUVENIRS"),
      part("seating_cluster", 0, 0.05, "raked seats · aisles"),
      part("stage", 0, -0.34, "proscenium · curtain"),
    ],
  },
  concert_hall: {
    archetype: "concert_hall", migrated: true,
    detail: "Concert hall · lobby · raked seats · orchestra shell · take a seat for the music",
    parts: [
      part("box_office", -0.29, 0.44, "BOX OFFICE"),
      part("counter", 0.29, 0.44, "PROGRAMS"),
      part("seating_cluster", 0, 0.05, "raked seats · aisles"),
      part("stage", 0, -0.34, "orchestra platform"),
      part("acoustic_shell", 0, -0.42, "acoustic shell · panels"),
    ],
  },
  music_venue: {
    archetype: "music_venue", migrated: false,
    detail: "Music venue · stage · speaker stacks · bar · standing floor",
    parts: [
      part("stage", 0, -0.36, "stage · backline"),
      part("speaker_stacks", -0.42, -0.3),
      part("speaker_stacks", 0.42, -0.3),
      part("bar", -0.4, 0.25, "BAR"),
      part("seating_cluster", 0.3, 0.3, "high tables"),
      part("box_office", 0.38, 0.44, "TICKETS"),
    ],
  },
  karaoke_bar: {
    archetype: "karaoke_bar", migrated: true,
    detail: "Karaoke bar · stage · lyrics screen · private rooms · bar",
    parts: [
      part("bar", -0.39, -0.03, "long bar"),
      part("stage", 0.21, -0.39, "karaoke stage · lyrics screen"),
      part("seating_cluster", 0.05, 0.1, "tables"),
      part("private_rooms", 0.28, 0.46, "PRIVATE ROOMS"),
    ],
  },
  museum_gallery: {
    archetype: "museum_gallery", migrated: true,
    detail: "Museum · admissions · galleries · benches",
    parts: [
      part("counter", 0, -0.38, "ADMISSIONS"),
      part("display", -0.3, -0.05, "gallery plinths"),
      part("display", 0.3, -0.05, "gallery plinths"),
      part("gallery_benches", 0, 0.25, "gallery benches"),
    ],
  },
  hotel_lobby: {
    archetype: "hotel_lobby", migrated: true,
    detail: "Hotel · lobby · reception · concierge · elevator",
    parts: [
      part("reception", 0, -0.38, "RECEPTION"),
      part("concierge", 0.36, -0.3, "CONCIERGE"),
      part("seating_cluster", -0.25, 0.1, "lobby couches"),
      part("seating_cluster", 0.25, 0.1, "lobby couches"),
    ],
  },
  gym: {
    archetype: "gym", migrated: true,
    detail: "Gym · front desk · machines · weights · lockers",
    parts: [
      part("reception", 0, -0.4, "FRONT DESK"),
      part("display", -0.3, -0.1, "machines"),
      part("display", 0.3, -0.1, "weight racks"),
      part("lockers", -0.34, 0.44, "LOCKERS"),
    ],
  },
  barber_salon: {
    archetype: "barber_salon", migrated: true,
    detail: "Barber / salon · reception · chairs · mirrors · waiting bench",
    parts: [
      part("reception", 0, -0.4, "RECEPTION"),
      part("seating_cluster", 0, 0.05, "barber chairs · mirrors"),
      part("shelving", -0.44, 0, "products"),
      part("waiting_bench", 0.3, 0.42, "waiting bench · price board"),
    ],
  },
  bookstore: {
    archetype: "bookstore", migrated: true,
    detail: "Bookstore · shelves · reading tables · staff picks",
    parts: [
      part("counter", 0, -0.4, "BOOKS"),
      part("shelving", -0.44, 0, "shelves"),
      part("shelving", 0.44, 0, "shelves"),
      part("seating_cluster", 0, 0.3, "reading tables"),
      part("staff_picks", 0.3, 0.44, "STAFF PICKS"),
    ],
  },
  department_store: {
    archetype: "department_store", migrated: true,
    detail: "Department store · departments · checkout · fitting rooms",
    parts: [
      part("counter", 0, -0.4, "CHECKOUT"),
      part("shelving", -0.44, 0, "departments"),
      part("shelving", 0.44, 0, "departments"),
      part("display", 0, 0.1, "clothing racks · mannequins"),
      part("fitting_rooms", -0.38, 0.43, "FITTING ROOMS"),
      part("fitting_rooms", 0.38, 0.43, "FITTING ROOMS"),
    ],
  },
  pharmacy: {
    archetype: "pharmacy", migrated: true,
    detail: "Pharmacy · aisles · pharmacy counter · checkout",
    parts: [
      part("shelving", -0.3, -0.1, "remedy shelves"),
      part("shelving", 0.05, -0.1, "aisles"),
      part("pharmacy_counter", 0, -0.4, "PHARMACY"),
      part("counter", -0.28, 0.35, "CHECKOUT"),
    ],
  },
  casual_dining: {
    archetype: "casual_dining", migrated: true,
    detail: "Seated dining · host stand · booths · kitchen pass",
    parts: [
      part("host_stand", -0.2, 0.42, "PLEASE WAIT TO BE SEATED"),
      part("booths", -0.4, 0), part("booths", 0.4, 0),
      part("seating_cluster", 0, 0, "tables"),
      part("kitchen_pass", 0.24, -0.4, "kitchen pass"),
      part("bar", -0.25, -0.42, "bar"),
    ],
  },
  fast_food: {
    archetype: "fast_food", migrated: true,
    detail: "Fast food · counter · menu boards · pickup",
    parts: [
      part("counter", -0.05, -0.38, "ORDER HERE"),
      part("seating_cluster", 0, 0.15, "tables"),
      part("kitchen_pass", 0.35, -0.38, "PICKUP"),
    ],
  },
  cafe: {
    archetype: "cafe", migrated: true,
    detail: "Cafe · espresso counter · communal table · small tables",
    parts: [
      part("counter", -0.08, -0.38, "ESPRESSO"),
      part("seating_cluster", 0, 0.05, "communal table"),
      part("seating_cluster", 0, 0.35, "small tables"),
    ],
  },
  bar: {
    archetype: "bar", migrated: true,
    detail: "Bar · long bar · booths · tables",
    parts: [
      part("bar", -0.39, -0.03, "long bar"),
      part("booths", 0.39, -0.25), part("booths", 0.39, 0.3),
      part("seating_cluster", 0.05, 0, "tables"),
    ],
  },
  cinema: {
    archetype: "cinema", migrated: true,
    detail: "Lobby · auditorium · screen · take a seat for the film",
    parts: [
      part("box_office", -0.29, 0.44, "BOX OFFICE"),
      part("counter", 0.29, 0.44, "CONCESSIONS"),
      part("seating_cluster", 0, 0.05, "raked seats"),
      part("stage", 0, -0.38, "screen"),
    ],
  },
  supermarket: {
    archetype: "supermarket", migrated: true,
    detail: "Market aisles · produce · checkout",
    parts: [
      part("shelving", -0.3, -0.1, "aisles"),
      part("shelving", 0.15, -0.1, "aisles"),
      part("display", 0.3, 0.3, "produce"),
      part("counter", -0.28, 0.35, "CHECKOUT"),
    ],
  },
  convenience: {
    archetype: "convenience", migrated: true,
    detail: "Convenience store · aisles · coolers · checkout",
    parts: [
      part("shelving", -0.3, -0.1, "aisles"),
      part("display", 0.35, -0.2, "coolers"),
      part("counter", -0.2, 0.35, "CHECKOUT"),
    ],
  },
  retail: {
    archetype: "retail", migrated: true,
    detail: "Store · shelves · displays · checkout",
    parts: [
      part("counter", 0, -0.4, "CHECKOUT"),
      part("shelving", -0.44, 0, "shelves"),
      part("shelving", 0.44, 0, "shelves"),
      part("display", 0, 0.15, "displays"),
    ],
  },
  arena: {
    // Drawn by the arena branch in game.ts since the Barclays
    // screenshot (2026-12-28): before that no room claimed
    // stadium/arena kinds and the generic retail fallback
    // (shelves + CHECKOUT) did. Migrated = the branch is the
    // record; the plan parts name what it builds.
    archetype: "arena", migrated: true,
    detail: "Arena bowl by sport · concourse · court/field · bowl seats · scoreboard",
    parts: [
      part("counter", -0.25, 0.42, "TICKETS"),
      part("counter", 0.25, 0.42, "CONCESSIONS"),
      part("seating_cluster", 0, -0.3, "bowl seats"),
      part("stage", 0, -0.05, "court"),
    ],
  },
  // Distinct-format restaurants (2026-12-26 Koreatown follow-up):
  // the cooking/service format is the room.
  korean_bbq: {
    archetype: "korean_bbq", migrated: false,
    detail: "Korean BBQ · tabletop grills · vents · banchan · shared plates",
    parts: [
      part("host_stand", -0.3, 0.42, "PLEASE WAIT TO BE SEATED"),
      part("grill_table", -0.28, -0.22, "grill · banchan"),
      part("grill_table", 0.28, -0.22, "grill · banchan"),
      part("grill_table", -0.28, 0.18, "grill · banchan"),
      part("grill_table", 0.28, 0.18, "grill · banchan"),
      part("counter", 0, -0.44, "KOREAN BBQ"),
    ],
  },
  japanese_bbq: {
    archetype: "japanese_bbq", migrated: false,
    detail: "Japanese BBQ · yakiniku tabletop grills · vents · shared plates",
    parts: [
      part("host_stand", -0.3, 0.42, "PLEASE WAIT TO BE SEATED"),
      part("grill_table", -0.28, -0.22, "yakiniku grill"),
      part("grill_table", 0.28, -0.22, "yakiniku grill"),
      part("grill_table", -0.28, 0.18, "yakiniku grill"),
      part("grill_table", 0.28, 0.18, "yakiniku grill"),
      part("counter", 0, -0.44, "YAKINIKU"),
    ],
  },
  hot_pot: {
    archetype: "hot_pot", migrated: false,
    detail: "Hot pot · broth pots at the table · sauce bar · shared plates",
    parts: [
      part("host_stand", -0.3, 0.42, "PLEASE WAIT TO BE SEATED"),
      part("hot_pot_table", -0.28, -0.18, "broth pot"),
      part("hot_pot_table", 0.28, -0.18, "broth pot"),
      part("hot_pot_table", -0.28, 0.2, "broth pot"),
      part("hot_pot_table", 0.28, 0.2, "broth pot"),
      part("counter", 0, -0.44, "SAUCE BAR"),
    ],
  },
  teppanyaki: {
    archetype: "teppanyaki", migrated: false,
    detail: "Teppanyaki · chef griddles · seats around the grill",
    parts: [
      part("host_stand", -0.3, 0.42, "PLEASE WAIT TO BE SEATED"),
      part("teppanyaki_griddle", -0.26, -0.12, "chef griddle"),
      part("teppanyaki_griddle", 0.26, -0.12, "chef griddle"),
      part("seating_cluster", 0, 0.3, "tables"),
      part("counter", 0, -0.44, "TEPPANYAKI"),
    ],
  },
  dim_sum: {
    archetype: "dim_sum", migrated: true,
    detail: "Dim sum · steamers · carts · round tables · tea",
    parts: [
      part("host_stand", -0.3, 0.42, "PLEASE WAIT TO BE SEATED"),
      part("dim_sum_cart", -0.34, -0.05, "dim sum cart"),
      part("dim_sum_cart", 0.34, 0.15, "dim sum cart"),
      part("seating_cluster", 0, -0.15, "round tables"),
      part("seating_cluster", 0, 0.25, "round tables"),
      part("counter", 0, -0.44, "DIM SUM · TEA"),
    ],
  },
  buffet: {
    archetype: "buffet", migrated: false,
    detail: "Buffet · steam-table lines · trays · shared tables",
    parts: [
      part("counter", -0.3, 0.42, "PAY FIRST"),
      part("buffet_line", -0.28, -0.25, "steam table"),
      part("buffet_line", 0.28, -0.25, "steam table"),
      part("seating_cluster", -0.25, 0.18, "tables"),
      part("seating_cluster", 0.25, 0.18, "tables"),
    ],
  },
  conveyor_sushi: {
    archetype: "conveyor_sushi", migrated: false,
    detail: "Conveyor-belt sushi · belt · plates by color · counter seats",
    parts: [
      part("host_stand", -0.3, 0.42, "PLEASE WAIT TO BE SEATED"),
      part("conveyor_belt", 0, -0.15, "conveyor belt"),
      part("seating_cluster", -0.28, 0.25, "booths"),
      part("seating_cluster", 0.28, 0.25, "booths"),
      part("counter", 0, -0.44, "SUSHI"),
    ],
  },
  sushi_bar: {
    archetype: "sushi_bar", migrated: true,
    detail: "Sushi bar · chef counter · chilled case · small tables",
    parts: [
      part("counter", 0, -0.4, "SUSHI BAR"),
      part("seating_cluster", 0, 0.1, "tables"),
      part("seating_cluster", 0, 0.35, "tables"),
    ],
  },
  ramen_counter: {
    archetype: "ramen_counter", migrated: true,
    detail: "Ramen counter · steam · noodle bowls · stools",
    parts: [
      part("counter", 0, -0.4, "RAMEN"),
      part("seating_cluster", 0, 0.1, "tables"),
      part("kitchen_pass", 0.3, -0.4, "steam pots"),
    ],
  },
  american_bbq: {
    archetype: "american_bbq", migrated: false,
    detail: "Barbecue · smoked meats · counter · trays · communal tables",
    parts: [
      part("counter", 0, -0.4, "ORDER · TRAYS"),
      part("smoker", -0.38, -0.3, "smoker"),
      part("seating_cluster", -0.25, 0.15, "communal tables"),
      part("seating_cluster", 0.25, 0.15, "communal tables"),
      part("seating_cluster", 0, 0.38, "communal tables"),
    ],
  },
  diner: {
    archetype: "diner", migrated: true,
    detail: "Diner · chrome counter · booths · pie case",
    parts: [
      part("counter", 0, -0.4, "DINER COUNTER"),
      part("booths", -0.38, 0.05), part("booths", 0.38, 0.05),
      part("booths", -0.38, 0.35), part("booths", 0.38, 0.35),
    ],
  },
  // Audit-cluster archetypes (2026-12-26): template rooms with
  // separating parts, resolved citywide from evidence.
  taqueria: {
    archetype: "taqueria", migrated: false,
    detail: "Taqueria · taco counter · plancha · salsa bar · trays",
    parts: [
      part("taco_counter", 0, -0.4, "TACOS · BURRITOS"),
      part("seating_cluster", -0.28, 0.12, "small tables"),
      part("seating_cluster", 0.28, 0.12, "small tables"),
      part("seating_cluster", 0, 0.38, "counter stools"),
    ],
  },
  steakhouse: {
    archetype: "steakhouse", migrated: false,
    detail: "Steakhouse · banquettes · dry-aging case · wine wall · host stand",
    parts: [
      part("host_stand", -0.3, 0.42, "PLEASE WAIT TO BE SEATED"),
      part("steakhouse_case", 0.25, -0.42, "DRY-AGED · WINE"),
      part("booths", -0.4, -0.18), part("booths", 0.4, -0.18),
      part("booths", -0.4, 0.22), part("booths", 0.4, 0.22),
      part("seating_cluster", 0, 0.02, "white-tablecloth tables"),
    ],
  },
  fried_chicken: {
    archetype: "fried_chicken", migrated: false,
    detail: "Fried chicken · fryer counter · heat lamps · trays · pickup",
    parts: [
      part("fryer_counter", 0, -0.4, "FRIED CHICKEN · WINGS"),
      part("seating_cluster", -0.28, 0.12, "tables"),
      part("seating_cluster", 0.28, 0.12, "tables"),
      part("seating_cluster", 0, 0.38, "tables"),
    ],
  },
  poke_counter: {
    archetype: "poke_counter", migrated: false,
    detail: "Poke counter · chilled ingredient line · build your bowl",
    parts: [
      part("poke_line", 0, -0.4, "POKE · BUILD YOUR BOWL"),
      part("seating_cluster", -0.28, 0.15, "small tables"),
      part("seating_cluster", 0.28, 0.15, "small tables"),
      part("seating_cluster", 0, 0.4, "window counter"),
    ],
  },
  izakaya: {
    archetype: "izakaya", migrated: false,
    detail: "Izakaya · counter · small plates · lanterns · drinks",
    parts: [
      part("izakaya_counter", 0, -0.38, "IZAKAYA · SMALL PLATES"),
      part("seating_cluster", -0.3, 0.15, "low tables"),
      part("seating_cluster", 0.3, 0.15, "low tables"),
    ],
  },
  food_hall: {
    archetype: "food_hall", migrated: false,
    detail: "Food hall · stalls · shared tables · tray return",
    parts: [
      part("food_stall", -0.36, -0.4, "NOODLES"),
      part("food_stall", -0.12, -0.4, "TACOS"),
      part("food_stall", 0.12, -0.4, "PIZZA"),
      part("food_stall", 0.36, -0.4, "COFFEE"),
      part("seating_cluster", -0.28, 0.1, "shared tables"),
      part("seating_cluster", 0.28, 0.1, "shared tables"),
      part("seating_cluster", 0, 0.38, "shared tables"),
    ],
  },
  seafood_boil: {
    archetype: "seafood_boil", migrated: false,
    detail: "Seafood boil · paper-covered tables · shared bags · bibs · shell buckets",
    parts: [
      part("host_stand", -0.3, 0.42, "PLEASE WAIT TO BE SEATED"),
      part("boil_table", -0.28, -0.2, "seafood boil"),
      part("boil_table", 0.28, -0.2, "seafood boil"),
      part("boil_table", -0.28, 0.2, "seafood boil"),
      part("boil_table", 0.28, 0.2, "seafood boil"),
      part("counter", 0, -0.44, "SEAFOOD BOIL · BIBS"),
    ],
  },
  skewer_grill: {
    archetype: "skewer_grill", migrated: false,
    detail: "Skewer grill · charcoal counter · skewers · small plates",
    parts: [
      part("skewer_counter", 0, -0.38, "YAKITORI · SKEWERS"),
      part("seating_cluster", -0.3, 0.18, "small tables"),
      part("seating_cluster", 0.3, 0.18, "small tables"),
    ],
  },
  churrascaria: {
    archetype: "churrascaria", migrated: false,
    detail: "Churrascaria · rodizio skewers carved tableside · market table · wine wall",
    parts: [
      part("host_stand", -0.3, 0.42, "PLEASE WAIT TO BE SEATED"),
      part("rodizio_station", 0, -0.42, "MARKET TABLE · RODIZIO"),
      part("seating_cluster", -0.3, -0.05, "tables · red/green cards"),
      part("seating_cluster", 0.3, -0.05, "tables · red/green cards"),
      part("seating_cluster", -0.3, 0.3, "tables"),
      part("seating_cluster", 0.3, 0.3, "tables"),
    ],
  },
  fondue: {
    archetype: "fondue", migrated: false,
    detail: "Fondue · tabletop pots · shared dipping · wine",
    parts: [
      part("host_stand", -0.3, 0.42, "PLEASE WAIT TO BE SEATED"),
      part("fondue_table", -0.28, -0.2, "cheese fondue"),
      part("fondue_table", 0.28, -0.2, "chocolate fondue"),
      part("fondue_table", -0.28, 0.2, "fondue pot"),
      part("fondue_table", 0.28, 0.2, "fondue pot"),
      part("counter", 0, -0.44, "FONDUE · WINE"),
    ],
  },
  // Owner spot-check classes (2026-12-26): rooms the builder
  // draws by kind (place_of_worship pews, mobile_phone display
  // tables, cosmetics counters, copyshop copiers); the plan
  // records what those rooms are made of. No checkout counter
  // in a sanctuary, no snack shelves in a carrier store.
  worship: {
    archetype: "worship", migrated: true,
    detail: "House of worship · sanctuary · pews · quiet inside",
    parts: [
      part("sanctuary", 0, -0.38, "sanctuary"),
      part("pews", -0.28, 0.05, "pews"),
      part("pews", 0.28, 0.05, "pews"),
      part("gallery_benches", 0, 0.38, "sit quietly"),
    ],
  },
  phone_store: {
    archetype: "phone_store", migrated: true,
    detail: "Phone store · display tables · plan counter · accessories wall",
    parts: [
      part("counter", 0, -0.4, "PLANS · SERVICE"),
      part("phone_tables", -0.28, 0.05, "phones on display"),
      part("phone_tables", 0.28, 0.05, "phones on display"),
      part("accessories_wall", -0.44, 0.3, "cases · chargers"),
      part("waiting_bench", 0.3, 0.42, "waiting bench"),
    ],
  },
  cosmetics_store: {
    archetype: "cosmetics_store", migrated: true,
    detail: "Cosmetics store · beauty counters · testers · fragrance wall",
    parts: [
      part("counter", 0, -0.4, "BEAUTY COUNTER"),
      part("beauty_counter", -0.3, 0.02, "makeup · testers"),
      part("beauty_counter", 0.3, 0.02, "skincare · testers"),
      part("shelving", -0.44, 0.3, "fragrance wall"),
      part("display", 0, 0.34, "new arrivals"),
    ],
  },
  print_shop: {
    archetype: "print_shop", migrated: true,
    detail: "Copy/print shop · copiers · paper · binding · pickup shelf",
    parts: [
      part("counter", 0, -0.4, "PRINTING · PICKUP"),
      part("copier_row", -0.36, 0.02, "copiers"),
      part("copier_row", 0.36, 0.02, "copiers"),
      part("paper_shelves", -0.3, 0.38, "paper · binding"),
      part("display", 0.3, 0.38, "pickup shelf"),
    ],
  },
  // Audit worklist classes (2026-12-27): the builder already
  // drew these rooms by kind (ice-cream/dessert counters, seated
  // Korean dining); the templates record what they are made of.
  // Korean dining is banchan and shared plates — no grill table,
  // because no BBQ evidence claimed one.
  ice_cream_shop: {
    archetype: "ice_cream_shop", migrated: true,
    detail: "Ice cream counter · dipping cabinet · cones · small tables",
    parts: [
      part("counter", 0, -0.4, "ICE CREAM"),
      part("display", -0.3, -0.05, "dipping cabinet · flavors"),
      part("display", 0.3, -0.05, "cones · toppings"),
      part("seating_cluster", 0, 0.3, "small tables"),
    ],
  },
  candy_shop: {
    archetype: "candy_shop", migrated: true,
    detail: "Dessert counter · chocolate and candy cases · small tables",
    parts: [
      part("counter", 0, -0.4, "DESSERTS"),
      part("display", -0.3, -0.05, "chocolate case"),
      part("display", 0.3, -0.05, "candy cases"),
      part("seating_cluster", 0, 0.3, "small tables"),
    ],
  },
  korean_dining: {
    archetype: "korean_dining", migrated: true,
    detail: "Korean restaurant · banchan · shared plates · stone pots · no tabletop grill claimed",
    parts: [
      part("host_stand", -0.32, 0.42, "PLEASE WAIT TO BE SEATED"),
      part("seating_cluster", -0.3, -0.15, "banchan · shared plates"),
      part("seating_cluster", 0.3, -0.15, "stone pots · shared plates"),
      part("seating_cluster", 0, 0.22, "tables"),
      part("counter", 0.3, -0.44, "KOREAN KITCHEN"),
    ],
  },
  generic: {
    archetype: "generic", migrated: true,
    detail: "Generic interior · counter · shelves",
    parts: [
      part("counter", 0, -0.4, "COUNTER"),
      part("shelving", -0.44, 0, "shelves"),
      part("shelving", 0.44, 0, "shelves"),
    ],
  },
};

/** Deterministic layout plan for an archetype in a room of the
 * given size. Pure: the golden snapshot test pins these plans so
 * a template edit that would move furniture in an existing room
 * is a deliberate, reviewed change. */
export function planInterior(
  archetype: VenueArchetype, width: number, depth: number,
): InteriorPlan {
  const template = INTERIOR_TEMPLATES[archetype];
  return {
    archetype,
    detail: template.detail,
    width, depth,
    migrated: template.migrated,
    parts: template.parts.map((p) => ({
      kind: p.kind,
      u: Math.round(p.u * width * 100) / 100,
      v: Math.round(p.v * depth * 100) / 100,
      label: p.label,
    })),
  };
}

/** Archetypes whose Phase 2 parts are drawn additively over the
 * migrated room (the rest of the plan records the existing room). */
export const ADDITIVE_PART_KINDS: ReadonlySet<RoomPartKind> = new Set([
  "fitting_rooms", "pharmacy_counter", "private_rooms",
  "acoustic_shell", "gallery_benches", "lockers", "concierge",
  "waiting_bench", "staff_picks",
]);
