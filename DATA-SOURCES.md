# Data sources — Real World: New York City

The citywide audit of every data source usable for this project, classified by how it stands in the game. The City Guide's Sources section carries the same table in short form; DATA-PLAN.md is the build log behind it.

## Citywide data-source audit — applied slice (2026-12-23)

Trigger: 875 Third Avenue (1982 office, FISP GLASS;METAL curtain
wall) was "better but not 100%" — filed glass drawn near-navy with
heavy bands against the real light reflective blue glass, thin dark
mullions, bright sky reflection. The example generalized: the filing
records the material family, not the colour, so era and class must
carry the tint everywhere, and every other usable source got the
same audit FISP had missed.

### Catalog scan (live, 2026-12-23)

NYC Open Data catalog re-scanned whole: 2,427 datasets (City
Government 683, Education 581, Transportation 286, Housing &
Development 177, Social Services 150, Environment 147, Public
Safety 121, uncategorized 83, Health 69, Business 69, Recreation
58), 737 updated since 2026-09. Keyword classification by game use
(name match, overlaps expected): facades/buildings 253 (112 updated
2026), NPC jobs/payroll 32 (17), venues/culture 58 (17), transit
117 (67), street life 238 (154), interiors/housing 325 (54),
economy 115 (53), environment 143 (61), history 134 (28),
safety-aggregate 126 (94). The Dec 16 triage stands; this slice
revisited its catalog-only list the way FISP taught: a source that
names a visible trait of a real building outranks a feed about the
neighborhood.

### Applied citywide in this slice (tiles v23)

- **Facade colour from FISP + year + class.** New `glass-light`
  style (light sky-blue, thin mullions, glass spandrels) and
  era-weighted glass in every resolver path (FISP, mapped material,
  PLUTO class, era, architecture, Commons, height fallback):
  1980–1995 glass is reflective-light heavy, 1996+ mixes
  teal/light/silver, dark is the minority, pre-1980 stays bronze.
  Glass-silver/teal lightened, mullion weight and spandrel are
  per-style. 875-like filings across seeds never land half-navy
  (guard). PLUTO office lots built 1980–1995: 515 citywide — the
  reflective cohort, though not every one is glass.
  - **Follow-up (same day, tiles v24):** the player's look-up shot
    at 875 Third was unchanged. Diagnosis against live data: PLUTO
    BBL 1013260001 (O4, 1982, 29 floors) and FISP cycle 10
    (GLASS; METAL / CURTAIN WALL, BIN 1038517) were joining
    correctly, but the visible tower is an OSM building part (way
    145038501) whose seed (0.96) landed in the v23 table's remaining
    seeded `glass-dark` slot, and its OSM `building:colour=black`
    tag tinted even light styles toward navy; the `glass-light`
    texture itself was also mid-blue. Fix, citywide by class:
    1980–1995 office/hotel filed glass has no dark slot at any seed
    in any resolver path (FISP, mapped material, PLUTO, era), the
    era style ignores mapped/Commons colour tags, `glass-light`
    brightened to sky blue with 4px mullions and a gentler reflected
    -tower overlay, and tiles bumped to v24 so a degraded v23 tile
    (feed failed mid-pull) re-pulls instead of serving old tables.
- **Energy grade plaque (LL84 `5zyy-y8am` + LL33/95 letters).**
  Latest ENERGY STAR score per BBL (2023+), grade derived A ≥85,
  B ≥70, C ≥55, D <55 (thresholds verified against DOB's energy
  grades page, https://www.nyc.gov/site/buildings/property-or-business-owner/energy-grades.page).
  The LL33 letter dataset `355w-xvp2` froze 2022-03 and conflicts
  with current scores (875 Third: stale B/74 vs LL84 93/A), so it
  is not read. 2025 disclosure: 43,016 rows, 24,686 scored.
  Posted at the street front (shared texture per grade, cap
  90/tile) and on the lobby plaque with score and year.
- **Sidewalk shed / scaffold (DOB NOW `w9ak-ipjd`).** Permitted
  (Permit Entire/Issued), unsigned-off, first permit inside three
  years = standing. Citywide filings: shed 71,306 all-time /
  8,956 active-ish; scaffold 42,033 / 4,729 (filings, deduped by
  lot in the join). Green plywood deck, fascia, posts with
  colliders, braces; pipe scaffold frame with planks (cap 36/tile).
  No expiration date exists in the feed, so the plaque says
  "permitted and standing (DOB NOW filing)".
- **LPC individual landmarks (`buis-pvji`, 1,545 sites).** Name,
  type, designation year by BBL on the plaque; sets the historic
  flag. LPC carries designation, not style/material — facade
  identity stays FISP + Commons + PLUTO. Historic districts
  (39,392 designated buildings, `ncre-qhxs`) already ride PLUTO.
- **DOB permits fixed.** Legacy Permit Issuance `ipu4-2q9a` stopped
  issuing 2020-06-05 (max expiration 2021-06-29) while the record
  called its rows recent. Building record now reads DOB NOW job
  filings (work-type flags in plain words, job type, permit/filing
  date). No applicant/owner names or license numbers selected.
- **Payroll titles for NPC jobs (`k397-673e`).** Aggregate only:
  headcount + average annual base salary per title (per-Annum rows;
  mixed pay bases would lie), shown in the guide's city-at-work.
  Teachers lead by a mile (56,041 at ~$110k, FY2025). No name
  column is ever selected; fictional NPC routines can now follow
  real proportions in a later slice.

Join mechanics: BBL IN-list chunked at 250, three pulls in
parallel beside Commons/FISP, 14 s bound, fail-soft with tile
degrade. Measured live around 875 Third (690 m box, 521 PLUTO
lots): energy 150 lots (128 scored), shed 45, scaffold 29, LPC 20;
each pull ~2.5 s. 875 Third itself: energy A/93 (2025), no shed
(2026 alteration filings shed=NO), glass-light family.

### Classification of the rest (honest deferrals)

- **Visibly used already:** OSM, Overture Places, PLUTO, FISP,
  Commons/Wikidata traits + curated photo fronts, MTA GTFS +
  alerts, OSRM, weather/AQI, NOAA tide, Citi Bike GBFS, DOT
  construction/events/film, rodent inspections, restaurant grades,
  LinkNYC, farmers markets, GreenThumb, restrooms, POPS, DSNY
  schedule, schools (counts/rooms only), sports.
- **Information/plaque/aggregate already:** 311 allowlist, tree
  census (2015; OSM trees stand), traffic speeds (dated), collision
  counts, counters, harbor quality, meters, ferry ridership,
  payroll aggregates, FloodNet, pavement, resurfacing, Dining Out,
  vacant storefronts, litter baskets, beach samples, facilities,
  Open Streets, HPD registration/class, ACRIS documents.
- **Unused but feasible, roadmap slices:** BUILDING footprints
  `5zhs-2jue` (BIN + roof height + construction year by BBL —
  height correction, query cost to probe); elevators
  `juyv-2jek`/`e5aq-a4j2` (join key unverified); boilers
  `52dp-yji6` by BIN (plaque only, names never selected); cooling
  towers `y4fw-iqfr`/`x748-37q7` (roof equipment); parks monuments
  `6rrm-vxj9`, public art `2pg3-gcaa`, drinking fountains
  `qnv7-p7a2`, hydrants `5bgh-vtsn`, bus shelters `t4f2-8md7`,
  bike routes `mzxg-pwib`; LL97 emissions (in LL84 fields);
  NPC job routines from payroll title proportions.
- **Infeasible / rejected:** person-level records (payroll names,
  evictions, bedbugs, housing violations on homes, crime
  incidents, health/student/social-service records, taxi trips,
  dog licensing roster, ACS demographics), MLS/listing photos,
  Mapillary (token), Bus Time (key), Broadway schedules (no free
  API), live signal phases (no feed), Google photorealistic tiles
  (quality/quota, owner-rejected), stale datasets presented as
  current (LL33 letters, legacy DOB permits — both caught here).
- **Honest limits:** FISP material ≠ colour; LL84 score missing
  for ~43% of benchmarked rows; DOB NOW shed presence is
  permitted-and-recent, not guaranteed standing; LPC has no
  style/material; tree census is 2015; signals simulated; transit
  countdowns estimated; ferry boats simulated on the real route.

Guards 664/664, client + server typecheck clean. Look-up camera,
hidden free-fly secrecy, mobile-lean caps and desktop-only WebGPU
opt-in untouched.

## Segment 2 — NYC Open Data catalog sweep (2026-12-23)

Full sweep of NYC Open Data (opendata) at data.cityofnewyork.us:
3,046 catalog assets, 2,427 datasets (296 maps, 165 files), 1,062
datasets updated in 2026. Classified alive-feeling first: street
furniture 243, environment 227, NPC jobs 109, buildings 77, events
74, venues 55, minute data 44 (name match, overlaps expected).
Registry with join keys, coverage and privacy reads:
`server/src/nycOpenData.ts`; narrative in DATA-PLAN.md.

Implemented now: explicit NYC Open Data / data.cityofnewyork.us
naming in code and the Sources guide (repo search finds opendata),
plus five nearby point feeds named in Right now — public art
`2pg3-gcaa` (780), Parks monuments `6rrm-vxj9` (839), drinking
fountains `qnv7-p7a2` (3,849, 2024 inventory labelled), bus
shelters `t4f2-8md7` (3,312), hydrants `5bgh-vtsn` (109,725;
count near you). Props stand at these points in Segment 3.

Roadmap: Segment 3 buildings/street furniture (BUILDING footprints
`5zhs-2jue` 1,082,840 by BBL/BIN, elevators, boilers, cooling
towers, bike routes, bus-stop assets joined via GTFS stop);
Segment 4 NPC jobs/routines/venues (payroll `k397-673e` aggregate
proportions only, fictional NPCs, names never selected); Segment 5
events/seasonal/street life (dog runs, skateparks, pools,
playgrounds; Parks events `fudw-fgrp` rejected, rows frozen 2021);
Segment 6 minute data/info panel + Vercel verdict (Render
all-in-one stays unless the verdict changes it). Person-level
records remain rejected, not deferred.

## Segment 3 — props standing + BIN building record (2026-12-23)

Standing at recorded points, capped/instanced, deduped vs tile
props: public art `2pg3-gcaa` plinths, monuments `6rrm-vxj9`
statues, drinking fountains `qnv7-p7a2` (2024 inventory, drinkable
in game), bus shelters `t4f2-8md7` joined to Bus Stop Assets
`gkb8-hn5i` by busstopid for routes/bench/leaning bar
(bench/leaning-only stops have no coordinates in either feed —
named, never guessed), hydrants `5bgh-vtsn` points, bike routes
`mzxg-pwib` current geometry painted by facility class, cooling
towers `x748-37q7` polygons on mapped roofs only.

Building record by BIN: BUILDING footprints `5zhs-2jue`
(intersects at centre; BIN, roof height ft, construction year),
elevator compliance `e5aq-a4j2` (active elevators/escalators/
lifts, latest inspection; `juyv-2jek` rejected — no BIN), boilers
`52dp-yji6` (filed count/pressure/latest inspection, names never
selected), cooling registrations `y4fw-iqfr` (BIN sometimes
decimal-recorded; both forms queried). Plaque + elevator bank use
the recorded counts. Guards 677/677.

## Segment 4 — NPC jobs/routines/payroll/venues (2026-12-23)

Payroll `k397-673e` aggregate only (top 24 titles, per-Annum,
headcount + average base salary; name columns never selected).
FY2026 agency names unpublished at probe time, so FY2025 stands:
teachers 56,017 (~$110k avg), paraprofessionals 28,452, police
24,153, firefighters 9,187, sanitation 7,263. Fictional
municipal neighbors (~3 in 10 of the crowd) are dressed in
those proportions with salary bands, uniforms and shift
commutes. Venue doors (mapped places + DOE schools `gkd7-3vk7`
enrollment-sized lines; restaurant doors carry DOHMH grade
`43nn-pn8j` + inspection date) stand staff, queues, couriers
and service workers by the hour, with walked shift changes.
Queens Library `kh3d-xhq7` rejected for placement: coordinates
rounded to ~1 km, hours behind a URL, phones in schema.
Phone caps 6 sites/24 figures. Guards 685/685.

## Segment 5 — events/seasonal/street life (2026-12-23)

Live probes: dog runs `hxx3-bwgv` 95 active, skateparks
`8knb-zsb6` 44, pools `y5rm-wagw` 91, playgrounds `j55h-3upk`
1,013 — polygon centroid + captured size, filled by scene date
and hour (outdoor pools late June–early September, drained out
of season; playgrounds by day; dog owners at peaks; skaters to
21:00). Dining Out `fpeh-f7ci` issued/unexpired only (2,646
licenses probed), tables at frontages, roadway April–November.
Permitted events `tvpp-9vvx` stand only inside their permit
window at the scene hour on the real date, crowd sized by type,
fair tents on fair blocks. Film permits `tg4x-b46p` latest
permit ended 2026-10-06 and Open Streets `uiay-nctu` last
approved season ended 2025-07-31 (both probed live): neither
stands today; current windows dress/close their street when
they return. Parks events `fudw-fgrp` remains rejected (frozen
2021). Seasonal dressing reversible, holiday wreaths/lights
December 1–January 6 only; spring planters added. Performer
audiences by hour/weekend. Phone caps 4 anchors/26 figures/
5 dining. Guards 694/694.

## Segment 6 — minute data, panel, verdict, look/feel (2026-12-23)

Minute-data audit over feeds already live: 311 `erm2-nwe9`
street-life allowlist, last 7 days, dated recents; DOT traffic
speeds `i4gi-tjb9` dated with age, named stale past cadence;
parking meters `693u-uax6` named an inventory, not live
occupancy; ferry ridership `6eng-46dm` latest dated row; DOT
counters `6up2-gnw8` + `ct66-47at` (15-minute counts, age/stale
in panel) and FloodNet `aq7i-eu5q` (latest event dated) added
to the registry as Segment 6 live rows. Unavailable feeds are
omitted, never estimated; no person-level fields selected.

Hosting verdict: Render all-in-one stays for the real game
(persistent SQLite tile cache, long tile pulls, one actions
endpoint); Vercel would need an external database plus an
actions rewrite and is honest only as a static mirror/landing
page. Verdict only — no deployment started.

Look/feel push inside existing draws/materials/canvases:
stronger wet-street env/pooled reflections, warmer windows and
storefronts, lean car/taxi brightwork every tier, people
coat/face/hair readability, storefront pendants/silhouettes/
menus/streaks, lean awning scallops + blade signs, interior
pendants/sconces/framed panels/runner (phone-capped, merged),
closer street camera with bounded speed FOV/gaze lead. Honest
gap ranges recorded in DATA-PLAN.md; owner device smoke is the
visual gate. Guards 703/703, typecheck clean.


## Accuracy Phase 1 — venue identity sources (2026-12-26)

Buffalo Wild Wings identity (casual-dining restaurant and
sports-bar franchise, chicken wings): Wikipedia,
https://en.wikipedia.org/wiki/Buffalo_Wild_Wings (checked
2026-12-26). Broadway Comedy Club identity (stand-up showroom
venue, 318 W 53rd St, two-drink minimum): the venue's own site,
http://www.broadwaycomedyclub.com/ (checked 2026-12-26), plus
the stored OSM/Overture record (sub "comedy", Overture kind
"theatre"). The known-chain dictionary in
`client/src/venueIdentity.ts` carries source/verifiedOn/
confidence per entry; chain identities are the well-known
casual/fast/cafe formats, verified against open sources as a
class. No Google/Yelp data used.

## Accuracy Phase 2 — venue identity pipeline (2026-12-26)

Structured venue evidence merged by address/BBL with explicit
match scoring (minimum 0.62, tenant proof required; weak links
discarded and logged). Tile data v26.

- **NY SLA liquor licenses** — Current Liquor Authority Active
  Licenses, data.ny.gov dataset `9s3h-dpkz`:
  https://data.ny.gov/Economic-Development/Current-Liquor-Authority-Active-Licenses/9s3h-dpkz
  (live-probed 2026-12-26). License description/class
  distinguishes restaurant, tavern/additional bar, club,
  hotel, legitimate theatre, cabaret, drug store, grocery and
  liquor store. Selected fields only: DBA, description, class,
  premises address, georeference. Legal name and license id are
  never selected.
- **DCWP legally operating businesses** — NYC Open Data
  dataset `w7w3-xahh` (live-probed 2026-12-26). Active licenses
  only; regulated-business partial coverage (electronics,
  hotel, laundry, garage/parking, newsstand, tobacco, pawn,
  car wash, self-storage…). Selected: business/DBA name,
  category, address, BBL, lat/lon. Contact phone and license
  number are never selected. Registered in
  `server/src/nycOpenData.ts`.
- **DOHMH restaurant inspections** (`43nn-pn8j`, existing feed):
  address (building/street/zip) and BBL now ride the payload so
  the grade merge is scored, not name-token guessed. Phone is
  never selected.
- **PLUTO** (`64uk-42ks`, existing feed): `landuse` and lot
  `address` now selected; class/land use/BBL ship as traits on
  places inside the matched footprint. Owner name is never
  selected. Lot-level evidence only: class J (theatre) and H
  (hotel) name an archetype; other lots corroborate.
- **Wikidata** (CC0): `brand:wikidata` / `wikidata` OSM traits
  now ship on tiles; instance-of (P31) labels fetched for
  notable venues (bounded, cached by tile). Brand QIDs in the
  chain dictionary verified against Wikidata 2026-12-26.
- **Overture Places** (existing): match score and subtype now
  ship as traits; evidence below the match threshold is
  discarded client-side instead of refining a kind.
- **Curated overrides / brand dictionary**
  (`server/src/venueData.ts`): every entry carries source,
  verifiedOn and confidence. Owner venues verified on device
  2026-12-26; most-visited venues from the game's quick-jump
  list with OSM addresses.
- **Foursquare Open Source Places — evaluated, not adopted
  (2026-12-26).** Foursquare announces the dataset for
  commercial use under Apache 2.0:
  https://foursquare.com/resources/blog/products/foursquare-open-source-places-a-new-foundational-dataset-for-the-geospatial-community/
  The license permits this use, but access is gated through
  Foursquare's portal/partners, the global POI dataset is far
  larger than this server can ingest and refresh beside the
  tile pipeline, and Overture Places already provides
  overlapping category/chain coverage under its own licenses.
  Revisit only if a bounded NYC extract with a stable open
  download appears.
- **Audit-cluster chains (verified 2026-12-26):** Bonchon, bb.q
  Chicken and Pelicana are Korean fried-chicken franchises
  (https://www.eatthis.com/restaurant-chains-best-korean-fried-chicken/);
  Fogo de Chao is a Brazilian rodizio churrascaria chain
  (https://en.wikipedia.org/wiki/Fogo_de_Ch%C3%A3o); Texas de
  Brazil likewise; The Melting Pot is a franchised fondue chain
  (https://en.wikipedia.org/wiki/The_Melting_Pot_(restaurant));
  Pokeworks is fast-casual poke; BCD Tofu House is seated Korean
  tofu-house dining, explicitly not tabletop BBQ. Entries carry
  source/verifiedOn/confidence in `server/src/venueData.ts`.
- **OSM park barriers/gates (tile v27 Overpass, v28 primary
  pull, ODbL):** Overpass asks
  `way["barrier"~"^(wall|fence|hedge|retaining_wall)$"]`,
  `node["barrier"~"^(gate|entrance)$"]` and named
  `node["entrance"]["name"]` (filtered to gate/entrance names,
  shop/emergency/service/garage excluded). Correction
  2026-12-26: the earlier claim that "the OSM API fallback
  already returns them" was wrong in the way that mattered —
  the OSM API is the *primary* tile pull (Overpass is the
  fallback) and its way/node filter dropped barrier ways and
  unnamed gate nodes. Measured on the stored tiles that day:
  871 tiles, 826 osm-api / 45 overpass; all 73 stored v27 tiles
  were osm-api and every one carried `barriers: []` (AMNH tile
  `tile:2,-4` and Guggenheim tile `tile:4,-5` included, each
  with only its named gate node surviving). That is why no
  Central Park wall rendered on either side. Tile v28:
  `fetchOsmApi` keeps barrier ways and gate/entrance nodes,
  relation-member suppression exempts barrier ways, and a way
  that is both an area and a barrier emits both. OSM perimeter
  coverage is also fragmentary (live check 2026-12-26: the
  Guggenheim tile holds only 3 fence + 3 wall ways, none a
  continuous Fifth Avenue perimeter), so Central Park's wall
  additionally stands on its mapped boundary polygon from the
  tile's park area, cut at gates/crossings and yielding to
  mapped barriers on the line — curated in
  `client/src/parkEnclosure.ts` (`WALLED_PARKS`, source /
  verifiedOn / confidence per park; Central Park only until
  another park's wall is verified the same way). Other parks
  render exactly their mapped barriers. Measured 2026-12-26: Central Park bbox
  holds 118 wall ways (~6.2 km), 265 fence, 36 hedge, 102
  retaining-wall ways and 147 gate nodes including Naturalists,
  Vanderbilt, Emily Mumford, Pioneers, Engineers', Girls', North
  and South Gates; Prospect Park bbox holds 48 fence, 23 wall,
  19 hedge ways and named Flatbush Ave / Prospect Park West /
  Eastern Parkway / Washington Ave entrances.
- **NYC Parks Properties (`enfh-gkve`, NYC Open Data):** catalog
  read 2026-12-26 (updated 2026-12-25); Central Park row
  signname "Central Park", borough M, 840.01 acres. Used as
  corroborating park identity/boundary evidence in reference
  sheets; per-tile multipolygon geometry is not fetched (it
  duplicates the OSM park polygon and would break the phone
  budget) — enclosure geometry is OSM barriers/gates plus, for
  curated walled parks, the OSM park boundary polygon.
- **Tier 1 reference sheets (2026-12-26):** Wikipedia article
  extracts (CC BY-SA), Wikidata claims (CC0) and Wikimedia
  Commons category photos with per-file author/license recorded
  in `docs/landmarks/*.md`. One Wikidata claim was discarded as
  unverified (Empire State architect) in favour of the article
  text; Brooklyn Public Library's entity is the system, so its
  sheet is marked medium confidence.
