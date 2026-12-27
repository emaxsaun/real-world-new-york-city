// NYC Open Data — the city's opendata catalog at
// data.cityofnewyork.us (Socrata), swept whole for Segment 2 of the
// six-segment look + data pass (2026-12-23).
//
// Why this file exists: the game already reads dozens of NYC Open
// Data datasets, but it called them by bare Socrata IDs scattered
// across building.ts, live.ts, lotData.ts, fisp.ts and nearby.ts, so
// a repo search for "opendata" or "data.cityofnewyork.us" found
// almost nothing. This registry names the source once, in the open:
// every dataset the game uses, catalogued across Segments 2-6, or
// rejected on purpose, with its join key, coverage and privacy read.
//
// Sweep (live catalog API, 2026-12-23): 3,046 catalog assets on
// data.cityofnewyork.us, of which 2,427 are datasets (296 maps, 165
// files, the rest charts/stories/views). Dataset categories: City
// Government 683, Education 581, Transportation 286, Housing &
// Development 177, Social Services 150, Environment 147, Public
// Safety 121, uncategorized 83, Health 69, Business 69, Recreation
// 58. 1,062 datasets updated in 2026, 781 since 2026-09. Keyword
// classification by alive-feeling game use (name match, overlaps
// expected): street furniture 243, environment 227, NPC jobs 109,
// buildings 77, events 74, venues 55, minute data 44.
//
// Privacy rule for every row below: no person-level records. Payroll
// is aggregate headcount + average salary by title/agency only, with
// fictional NPCs dressed in real proportions; name columns are never
// selected. Violations on individual homes, evictions, bedbugs,
// crime incidents, health/student/social-service records, taxi trips
// and demographics are rejected, not deferred.

export const NYC_OPEN_DATA_CATALOG_URL = "https://data.cityofnewyork.us";
/** The opendata resource endpoint every dataset below is read from. */
export const nycOpenDataResourceUrl = (datasetId: string): string =>
  `https://data.cityofnewyork.us/resource/${datasetId}.json`;

/** Catalog size measured in the Segment 2 sweep (2026-12-23). */
export const NYC_OPEN_DATA_CATALOG = {
  assets: 3046,
  datasets: 2427,
  maps: 296,
  files: 165,
  updatedIn2026: 1062,
  updatedSince2026_09: 781,
  sweptOn: "2026-12-23",
} as const;

export type NycOpenDataCategory =
  | "buildings" | "street-furniture" | "npc-jobs" | "venues"
  | "events" | "environment" | "minute-data";

export type NycOpenDataStatus =
  /** Read by the game today, standing in the world or in the guide. */
  | "live"
  /** Probed feasible; scheduled for the named segment. */
  | "catalogued"
  /** Person-level, stale-as-current, or otherwise refused. */
  | "rejected";

export interface NycOpenDataDataset {
  /** Socrata dataset ID on data.cityofnewyork.us. */
  id: string;
  name: string;
  category: NycOpenDataCategory;
  status: NycOpenDataStatus;
  /** Segment that ships it (2 = this sweep; live rows may predate). */
  segment: 2 | 3 | 4 | 5 | 6;
  /** How it joins to the world: BBL, BIN, point, polygon, aggregate. */
  joinKey: string;
  /** Rows / coverage measured live, or the honest limit. */
  coverage: string;
  /** What must never be selected or shown. */
  privacy: string;
  /** What the player sees when it ships. */
  alive: string;
}

const AGGREGATE_ONLY = "Aggregate only; no name column ever selected";
const PUBLIC_PLACE = "Public place/object record; no person fields selected";

export const NYC_OPEN_DATA_DATASETS: readonly NycOpenDataDataset[] = [
  // --- Buildings (Segment 3 shipped the BIN record) ---
  { id: "64uk-42ks", name: "PLUTO tax lots", category: "buildings", status: "live", segment: 2,
    joinKey: "BBL", coverage: "Every tax lot, five boroughs", privacy: "Owner names never selected",
    alive: "Class, year, floors and historic flag dress every facade" },
  { id: "w7w3-xahh", name: "DCWP legally operating businesses", category: "venues", status: "live", segment: 6,
    joinKey: "Name/address/BBL + point, scored (venueIdentity.ts)", coverage: "Active DCWP licenses only; regulated businesses, partial by design (Accuracy Phase 2, 2026-12-26)",
    privacy: "Contact phone and license number never selected",
    alive: "The city's own business category corroborates the venue archetype (electronics, hotel, laundry, newsstand)" },
  { id: "xubg-57si", name: "FISP facade filings (Local Law 11)", category: "buildings", status: "live", segment: 2,
    joinKey: "BBL/BIN", coverage: "Buildings over six stories", privacy: PUBLIC_PLACE,
    alive: "Filed wall material (glass, brick, stone) on the real tower" },
  { id: "5zyy-y8am", name: "LL84 energy benchmarking", category: "buildings", status: "live", segment: 2,
    joinKey: "BBL", coverage: "43,016 rows in 2025 disclosure, 24,686 scored", privacy: PUBLIC_PLACE,
    alive: "Posted A-D energy grade at the entrance and lobby plaque" },
  { id: "w9ak-ipjd", name: "DOB NOW job filings", category: "buildings", status: "live", segment: 2,
    joinKey: "BBL", coverage: "8,956 shed / 4,729 scaffold filings active-ish", privacy: "Applicant/owner names and license numbers never selected",
    alive: "Sidewalk sheds and scaffolds standing on the real sidewalk" },
  { id: "buis-pvji", name: "LPC individual landmarks", category: "buildings", status: "live", segment: 2,
    joinKey: "BBL", coverage: "1,545 designated sites", privacy: PUBLIC_PLACE,
    alive: "Landmark name, type and designation year on the plaque" },
  { id: "kj4p-ruqc", name: "Buildings subject to HPD jurisdiction", category: "buildings", status: "live", segment: 2,
    joinKey: "Borough/block/lot", coverage: "Residential buildings citywide", privacy: "Typology and legal counts only; no tenant records",
    alive: "Tenement typology shapes interiors and unit counts" },
  { id: "5zhs-2jue", name: "BUILDING footprints (DoITT)", category: "buildings", status: "live", segment: 3,
    joinKey: "Point intersects the_geom at building centre; BIN", coverage: "1,082,840 footprints with roof height (ft) and construction year; no footprint at a courtyard centre, no guess",
    privacy: PUBLIC_PLACE, alive: "BIN, roof height and footprint year on the lobby plaque; BIN unlocks elevators, boilers, cooling" },
  { id: "e5aq-a4j2", name: "DOB NOW elevator safety compliance", category: "buildings", status: "live", segment: 3,
    joinKey: "BIN", coverage: "Active devices by BIN; probed live at Marriott Marquis, Empire State, Grand Central (2026 inspections)",
    privacy: PUBLIC_PLACE, alive: "Active elevator/escalator/lift count on the plaque; elevator bank sized by it" },
  { id: "juyv-2jek", name: "DOB NOW elevator device details", category: "buildings", status: "rejected", segment: 3,
    joinKey: "Job/device detail, no BIN in schema", coverage: "Probed 2026-12-23: no BIN field, cannot join a building",
    privacy: PUBLIC_PLACE, alive: "Not used: e5aq-a4j2 carries the BIN join instead" },
  { id: "52dp-yji6", name: "DOB NOW safety boiler", category: "buildings", status: "live", segment: 3,
    joinKey: "bin_number", coverage: "Filed boilers by BIN, distinct boiler_id; filed is not claimed active",
    privacy: "Plaque only; applicant/owner names and licenses never selected",
    alive: "Filed boiler count, pressure and latest inspection on the plaque" },
  { id: "x748-37q7", name: "Planimetric cooling towers", category: "buildings", status: "live", segment: 3,
    joinKey: "Polygon centroid + BIN", coverage: "Planimetric capture; stood only on a mapped building under the centroid, never floating",
    privacy: PUBLIC_PLACE, alive: "Cooling towers standing on the real roofs, sized by the captured polygon" },
  { id: "y4fw-iqfr", name: "Cooling tower registrations", category: "buildings", status: "live", segment: 3,
    joinKey: "BIN (some rows record it as a decimal, e.g. 1035381.0; both forms queried)",
    coverage: "Registered systems and active equipment by BIN", privacy: "Registrant names never selected",
    alive: "Registered cooling systems on the lobby plaque" },

  // --- Street furniture (Segment 3 stands the props at their
  // recorded points, capped and instanced for phones) ---
  { id: "2pg3-gcaa", name: "Outdoor public art inventory", category: "street-furniture", status: "live", segment: 2,
    joinKey: "Point (text lat/lon, cast)", coverage: "780 works citywide", privacy: "Artist names are public credits; no private fields",
    alive: "Plinth prop at the recorded point, named up close and in the guide" },
  { id: "6rrm-vxj9", name: "NYC Parks monuments", category: "street-furniture", status: "live", segment: 2,
    joinKey: "Point (shape)", coverage: "839 monuments, extant flag", privacy: PUBLIC_PLACE,
    alive: "Statue on a pedestal at the recorded point, named up close" },
  { id: "qnv7-p7a2", name: "NYC Parks drinking fountains", category: "street-furniture", status: "live", segment: 2,
    joinKey: "Point (the_geom)", coverage: "3,849 fountains; inventory refreshed 2024-07, labelled as inventory",
    privacy: PUBLIC_PLACE, alive: "Drinkable fountain prop at the inventory point" },
  { id: "t4f2-8md7", name: "Bus stop shelters", category: "street-furniture", status: "live", segment: 2,
    joinKey: "Point (location1) + busstopid", coverage: "3,312 shelters", privacy: PUBLIC_PLACE,
    alive: "Shelter at the recorded corner, joined to Bus Stop Assets for routes/bench/leaning bar" },
  { id: "5bgh-vtsn", name: "Hydrants", category: "street-furniture", status: "live", segment: 2,
    joinKey: "Point (lat/lon)", coverage: "109,725 hydrants citywide", privacy: PUBLIC_PLACE,
    alive: "Capped instanced hydrants at FDNY points, deduped against mapped ones" },
  { id: "8znf-7b2c", name: "DSNY litter basket inventory", category: "street-furniture", status: "live", segment: 2,
    joinKey: "Point", coverage: "Updated daily", privacy: PUBLIC_PLACE,
    alive: "Basket count near you; baskets already stand on the street" },
  { id: "mzxg-pwib", name: "NYC bike routes", category: "street-furniture", status: "live", segment: 3,
    joinKey: "Line geometry, status Current", coverage: "Citywide Class I/II/III routes; segments capped, simplified to ~12 m points",
    privacy: PUBLIC_PLACE, alive: "Worn green paint only on Class I/II lanes, broken at crossings and driveways; Class III shared routes and Class L links never paint" },
  { id: "gkb8-hn5i", name: "Bus stop assets", category: "street-furniture", status: "live", segment: 3,
    joinKey: "bus_stop_id = shelter feed busstopid (no coordinates of its own)",
    coverage: "13,641 stops; 3,211 with shelters, 1,523 benches, 312 leaning bars. Bench/leaning-only stops have no point in either feed and are not guessed onto a corner",
    privacy: PUBLIC_PLACE, alive: "Routes, bench and leaning bar at the real shelter stop" },
  { id: "hxx3-bwgv", name: "Dog runs", category: "street-furniture", status: "live", segment: 5,
    joinKey: "Polygon (the_geom)", coverage: "95 active dog runs, polygon centroid and size", privacy: PUBLIC_PLACE,
    alive: "Fenced run with owners and dogs at the real park corner, by the hour" },
  { id: "8knb-zsb6", name: "NYC Parks skateparks", category: "street-furniture", status: "live", segment: 5,
    joinKey: "Polygon (the_geom)", coverage: "44 skateparks", privacy: PUBLIC_PLACE,
    alive: "Ramps, rails and skaters where the park built them, by the hour" },
  { id: "y5rm-wagw", name: "NYC Parks pools", category: "street-furniture", status: "live", segment: 5,
    joinKey: "Polygon", coverage: "91 pools, indoor/outdoor and type", privacy: PUBLIC_PLACE,
    alive: "Pool water and swimmers in season; a drained basin out of it" },
  { id: "j55h-3upk", name: "Playgrounds with dedicated children's areas", category: "street-furniture", status: "live", segment: 5,
    joinKey: "Polygon (shape)", coverage: "1,013 playgrounds", privacy: PUBLIC_PLACE,
    alive: "Swings, slide and families at the real playground, by day" },

  // --- NPC jobs (Segment 4 shipped the routines) ---
  { id: "k397-673e", name: "Citywide payroll", category: "npc-jobs", status: "live", segment: 4,
    joinKey: "Aggregate by agency/title (top 24 titles, per-Annum)", coverage: "Fiscal-year workforce; FY2025 probed live: teachers 56,017 at ~$110k average base, paraprofessionals 28,452, police 24,153, firefighters 9,187, sanitation 7,263. FY2026 agency names not yet published, so the guide falls back a year",
    privacy: AGGREGATE_ONLY, alive: "Fictional municipal neighbors dressed in real title proportions, uniformed, commuting on their shift, salary band only; city-at-work in the guide" },
  { id: "43nn-pn8j", name: "Restaurant inspection grades", category: "npc-jobs", status: "live", segment: 4,
    joinKey: "Point + CAMIS", coverage: "Every graded restaurant, latest grade each", privacy: "Business record; no person fields",
    alive: "Host, queue and courier at the graded door, grade and inspection date on the walk-up card" },
  { id: "gkd7-3vk7", name: "School enrollment", category: "npc-jobs", status: "live", segment: 4,
    joinKey: "School code / building code", coverage: "Counts and utilization only", privacy: "Counts only; no student records ever",
    alive: "Arrival and dismissal lines at the school gate, sized by real enrollment, teachers on duty" },
  { id: "wavz-fkw8", name: "School room inventory", category: "npc-jobs", status: "live", segment: 2,
    joinKey: "Building code", coverage: "Room-type counts per building", privacy: "Room counts only",
    alive: "Gym, library, cafeteria and shop rooms where they exist" },

  // --- Venues (Segment 4) ---
  { id: "8vwk-6iz2", name: "NYC farmers markets", category: "venues", status: "live", segment: 2,
    joinKey: "Point", coverage: "Markets with days and hours", privacy: PUBLIC_PLACE,
    alive: "Market stalls on the real corner on the real day" },
  { id: "p78i-pat6", name: "GreenThumb garden info", category: "venues", status: "live", segment: 2,
    joinKey: "Point", coverage: "Community gardens citywide", privacy: PUBLIC_PLACE,
    alive: "Gardeners behind the real fence" },
  { id: "i7jb-7jku", name: "Public restrooms", category: "venues", status: "live", segment: 2,
    joinKey: "Point", coverage: "Restrooms with hours", privacy: PUBLIC_PLACE,
    alive: "Nearest restroom named in the guide" },
  { id: "rvih-nhyn", name: "Privately owned public spaces (POPS)", category: "venues", status: "live", segment: 2,
    joinKey: "Point", coverage: "Plazas and arcades open by law", privacy: PUBLIC_PLACE,
    alive: "Public plazas the law keeps open, named near you" },
  { id: "kh3d-xhq7", name: "Queens Library branches", category: "venues", status: "rejected", segment: 4,
    joinKey: "Point/address", coverage: "Probed live 2026-12-23: coordinates rounded to two decimals (~1 km), hours only behind a branch URL, phone numbers in schema. NYPL/BPL equivalents stale in catalog",
    privacy: "Branch phone numbers never selected",
    alive: "Not placed: a kilometre-rounded point cannot stand a librarian at the real door. Mapped library places get Segment 4 staff instead" },

  // --- Events and street life (Segment 5) ---
  { id: "tvpp-9vvx", name: "Permitted event information", category: "events", status: "live", segment: 2,
    joinKey: "Street/location text + dates", coverage: "Updated daily", privacy: "Event record; organizer contact fields never selected",
    alive: "Street fairs and closures on their real blocks" },
  { id: "tg4x-b46p", name: "Film permits", category: "events", status: "live", segment: 2,
    joinKey: "Location text + dates", coverage: "Probed live 2026-12-23: latest permit ended 2026-10-06, so no shoot stands today; current permits dress their street", privacy: "Production record; no personal contacts",
    alive: "Film shoots dressing the real street" },
  { id: "i6b5-j7bu", name: "Street closures due to construction", category: "events", status: "live", segment: 2,
    joinKey: "Block line geometry", coverage: "Updated daily; part-time windows respected",
    privacy: PUBLIC_PLACE, alive: "Cones and barriers where work is permitted, streets never falsely closed" },
  { id: "uiay-nctu", name: "Open Streets locations", category: "events", status: "live", segment: 2,
    joinKey: "Line geometry + approved days/hours/season", coverage: "Probed live 2026-12-23: last approved season ended 2025-07-31, so none stand today; a new season stands on its own approvals", privacy: PUBLIC_PLACE,
    alive: "Car-free blocks with tables only inside an approved season, day and hours" },
  { id: "fpeh-f7ci", name: "Dining Out NYC setups", category: "events", status: "live", segment: 2,
    joinKey: "Point/address", coverage: "Issued, unexpired licenses only; roadway setups April-November", privacy: "Business record; no person fields",
    alive: "Outdoor tables where the license stands" },
  { id: "fudw-fgrp", name: "NYC Parks events listing", category: "events", status: "rejected", segment: 5,
    joinKey: "event_id to locations table", coverage: "74,880 rows but rows frozen 2021-08; sample events are 2018",
    privacy: "Organizer phone/email in schema; never selected",
    alive: "Rejected as current: stale rows must not pose as today's park programming" },

  // --- Environment (Segments 5-6) ---
  { id: "p937-wjvj", name: "Rodent inspections", category: "environment", status: "live", segment: 2,
    joinKey: "Point", coverage: "Health Department inspection record (NYC Rat Map)", privacy: "Inspection result only",
    alive: "Rat activity where inspections failed for it" },
  { id: "uvpi-gqnh", name: "2015 street tree census", category: "environment", status: "live", segment: 2,
    joinKey: "Point", coverage: "2015 census, labelled with its year; OSM trees stand",
    privacy: PUBLIC_PLACE, alive: "Species mix near you, dated honestly" },
  { id: "2xir-kwzz", name: "Beach water samples", category: "environment", status: "live", segment: 2,
    joinKey: "Beach name", coverage: "Seasonal samples", privacy: PUBLIC_PLACE,
    alive: "Latest sample in the guide before you swim" },
  { id: "rv63-53db", name: "DSNY collection schedule", category: "environment", status: "live", segment: 2,
    joinKey: "Polygon intersect at player point", coverage: "Every collection district", privacy: PUBLIC_PLACE,
    alive: "Trash and recycling out on the real collection night" },

  // --- Minute data and information (Segment 6) ---
  { id: "erm2-nwe9", name: "311 service requests", category: "minute-data", status: "live", segment: 6,
    joinKey: "Point", coverage: "Street-life complaint allowlist, last 7 days; recent calls dated in the panel (Segment 6 audit)", privacy: "Allowlist of street types only; never people in distress",
    alive: "Noise, rodent and street-condition calls near you, dated" },
  { id: "i4gi-tjb9", name: "DOT traffic speeds", category: "minute-data", status: "live", segment: 6,
    joinKey: "Link geometry", coverage: "Dated links; panel shows source time plus age, and names the feed stale past its cadence (Segment 6 audit)",
    privacy: PUBLIC_PLACE, alive: "Average speed on the nearest links in the guide" },
  { id: "693u-uax6", name: "Parking meters locations and status", category: "minute-data", status: "live", segment: 6,
    joinKey: "Point", coverage: "Active/total near you; inventory counts, panel says so rather than claiming a live status feed (Segment 6 audit)", privacy: PUBLIC_PLACE,
    alive: "Meters standing where DOT records them" },
  { id: "6eng-46dm", name: "Staten Island Ferry ridership", category: "minute-data", status: "live", segment: 6,
    joinKey: "Terminal + date", coverage: "Daily counts by terminal; latest dated row shown with its date", privacy: AGGREGATE_ONLY,
    alive: "Ferry crowds sized by the latest real ridership" },
  { id: "6up2-gnw8", name: "DOT bicycle/pedestrian counter sensors", category: "minute-data", status: "live", segment: 6,
    joinKey: "Point", coverage: "Sensor inventory; nearest sensors tried in order", privacy: PUBLIC_PLACE,
    alive: "The nearest counter that actually reported, named with its distance" },
  { id: "ct66-47at", name: "DOT counter 15-minute counts", category: "minute-data", status: "live", segment: 6,
    joinKey: "sensor_id + timestamp", coverage: "15-minute counts; panel shows the count time plus age, stale named stale", privacy: AGGREGATE_ONLY,
    alive: "How many people walked and rode past the nearest counter" },
  { id: "aq7i-eu5q", name: "FloodNet street flooding sensors", category: "minute-data", status: "live", segment: 6,
    joinKey: "Sensor + event start", coverage: "Latest flood events with depth and duration; dated in the panel", privacy: PUBLIC_PLACE,
    alive: "The latest street flooding the sensors actually saw" },
];

/** Datasets the game reads today, by category. */
export const nycOpenDataLive = (): readonly NycOpenDataDataset[] =>
  NYC_OPEN_DATA_DATASETS.filter((d) => d.status === "live");

/** The Segment 3-6 roadmap rows, in segment order. */
export const nycOpenDataRoadmap = (): readonly NycOpenDataDataset[] =>
  NYC_OPEN_DATA_DATASETS.filter((d) => d.status === "catalogued")
    .sort((a, b) => a.segment - b.segment);
