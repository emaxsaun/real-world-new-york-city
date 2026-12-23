# Data sources and credits

The city is real data, the life in it is a game. This file says which is
which, and who to thank. The same credits render in the game's info panel.

## The city

- **OpenStreetMap** — buildings (footprints, heights, levels, colours,
  materials, years built, uses), streets and one-ways, bridges and viaduct
  centerlines, businesses and named places, parks and paths, beaches,
  runways, traffic signals, crossings, hydrants, trees, benches, subway
  entrances and the rest of the street furniture. Pulled per 600 m tile from
  the OpenStreetMap API 0.6 `map.json` endpoint, with the Overpass API as
  fallback, transformed server-side and cached in SQLite. Address lookup is
  OpenStreetMap **Nominatim**, behind a table of known places read from
  OpenStreetMap's own coordinates (`server/src/places.ts`). Coverage rows
  were derived from the OpenStreetMap boundary relations for New York City
  (175905) and Fort Lee (170618). Map data © OpenStreetMap contributors,
  available under the Open Database License (ODbL). If you redistribute the
  cached database, the ODbL travels with it.
- **MTA GTFS** (static feeds, downloaded 2026-12-15) — all subway routes,
  stations, transfer complexes and shapes (`client/src/transit.ts`), and the
  full bus network: 345 routes, stops and shapes (`client/src/buses.ts`).
  In-game headways are simulated on the real routes; no realtime arrivals are
  claimed. Bus Time realtime needs a key and is not wired.
- **Citi Bike GBFS** — station names, positions and capacity baked in
  (`client/src/citibike.ts`, 2,520 stations), live bike/dock availability at
  runtime.
- **Overture Maps Places** (release 2026-11-18.0, baked in
  `server/src/overture.ts`) — a street-facing places extract for the
  playable region that repairs category, subtype and brand where
  OpenStreetMap is thin. OpenStreetMap stays authoritative for geometry
  and names. Per-record source licenses are retained
  (CDLA-Permissive-2.0, Apache-2.0, CC0-1.0).
- **City map geography** (`client/src/citymap.ts`) — OpenStreetMap motorway
  through secondary roads and named parks, simplified.
- **NYC Department of City Planning Borough Boundaries** (NYC Open Data
  `gthc-hcne`, water areas excluded, fetched 2026-12-20) — the real
  shoreline (`client/src/shoreline.ts`), projected into the world's meter
  space and simplified to about 28 m, islets under two hectares dropped;
  Liberty Island and Fort Lee keep their earlier OpenStreetMap extracts.
  The map paints it and the 3D world lays neutral ground on it under
  every tile, so land that has not streamed yet never reads as open water.

## Live feeds (runtime, cached, key-free)

Every section is isolated: a feed that does not answer is omitted, never
simulated as live.

- **Open-Meteo** — current conditions, temperature, sunrise/sunset and US
  air quality index. Weather data by Open-Meteo.com, CC BY 4.0. Check their
  terms before commercial use.
- **National Weather Service** — active watches, warnings and advisories at
  the player's position.
- **NOAA tides and currents** — The Battery water level (station 8518750).
- **Citi Bike GBFS** — live station status joined to station information.
- **NYC Open Data** (Socrata) — DOT construction permits, permitted events
  and film permits. Permit windows can be part-time, so cones mark work
  without falsely closing streets; event and film locations are text.
- **MTA GTFS-Realtime service alerts** — the real subway and bus delays,
  reroutes and skipped stops right now, per route. Arrival countdowns
  stay simulated headways; the alerts beside them are the real ones.
- **NYC Open Data, the rest of the catalog** (`server/src/nearby.ts`) —
  Health Department rat inspections (the record behind the NYC Rat Map),
  an allowlist of 311 street-life complaint types, restaurant food
  grades, street trees, traffic speeds and collision counts, pedestrian
  counters, harbor and ferry ridership, parking meters, City at Work,
  FloodNet, pavement ratings and resurfacing, LinkNYC, farmers markets,
  gardens, Dining Out NYC, storefronts, restrooms, privately owned
  public spaces, litter baskets, beaches, facilities, Open Streets,
  schools and sanitation collection. City payroll is read only as
  aggregates — headcount and average annual base salary by job title,
  no name column ever selected — so fictional NPC jobs can follow the
  real workforce's proportions. Every section is isolated and dated;
  a stale feed says its own date.
- **Building public records** (`server/src/building.ts`) — PLUTO tax lots
  (Dept. of City Planning), HPD multiple-dwelling registrations and DOB
  building class, DOB NOW job filings, and ACRIS recorded documents
  (dates and amounts only; no party, owner or applicant names are ever
  queried). The same tax-lot join carries the building's latest FISP
  (Local Law 11) facade filing — the exterior-wall materials and wall
  type its inspector recorded (`server/src/fisp.ts`), which dress every
  filed building over six stories citywide — its posted LL84/LL33
  energy grade, a permitted sidewalk shed or scaffold standing today
  (DOB NOW), and its LPC individual-landmark designation when it has
  one (`server/src/lotData.ts`). No MLS, no broker feeds, no listing
  photos. A freely licensed Wikimedia Commons exterior photograph is
  shown in a building record only on a strict title match for that
  building.
- **Wikimedia Commons facade cross-reference** (`server/src/commons.ts`) —
  strict matches only (OSM wiki tags, Wikidata, Commons categories and
  geosearch). The reference dresses the building from its recorded
  material, style and colour ahead of PLUTO and is credited and linked
  in About; unaligned street photographs are never mapped onto facades.
  Curated theatre/landmark fronts are the only photographs
  on walls. Buildings without a usable FISP filing or Commons
  reference fall back to PLUTO and context; the filing records
  material, not colour, so recorded year and class carry the tint
  (a 1980s glass office wears light reflective blue, thin mullions
  and all).
- **ESPN public scoreboard** — New York teams' games today and upcoming.
  Unofficial and key-free; remove it from `server/src/live.ts` if you would
  rather not depend on it.
- Seasons and holidays are computed from the real New York date and labelled
  computed. Live time is the real `America/New_York` clock with NOAA
  low-precision solar math. No free live traffic-signal phase feed exists;
  signals cycle on simulated New York-scale timing.

## Game presentation, not real claims

Pedestrians and their routines, traffic, parked cars, vendor carts and
prices, the street fair, shop, apartment, office, hospital and landmark interiors at real mapped
places (homes are seeded from the building's public record — class,
floors, units, year built — never a real household), departure boards, stadium and arena presentations, bridge deck
heights (game-scale, on the real mapped centerlines), simplified landmark
geometry at mapped anchors, ride tracks, combat, police, cash, fares,
swimming, procedural audio and car radio are game systems. Interior identity
is seeded from mapped data; unphotographed places are data-driven
interpretations, never photo-exact claims. No real individual person,
vehicle, encampment or that day's real schedule is claimed.

Chain storefronts stand only at real OpenStreetMap place locations and are
drawn locally from brand colours, wordmark text and simple motifs; no logo
files are downloaded. Trademarks belong to their owners; this is a
non-commercial fan-made city, and publishing it commercially is a different
conversation.

## Landmark photographs

Thirty-nine freely licensed photographs of the actual buildings, pinned
to the mapped street wall at each file's own aspect ratio and proved on
the GPU before any texture swap. St. James alone keeps a procedural
marquee; New Amsterdam wears an Aladdin photograph and the Minskoff
The Lion King. Other show posters are as they were when each photograph
was taken. CC BY-SA derivatives keep their license.

- Richard Rodgers Theatre — Ajay Suresh, 2019, CC BY 2.0 — https://commons.wikimedia.org/wiki/File:Rodgers_Theater_-_Hamilton_(48193460677).jpg
- Minskoff Theatre, One Astor Place — Ajay Suresh, 2019, CC BY 2.0 — https://commons.wikimedia.org/wiki/File:The_Lion_King_at_the_Minskoff_Theatre_(48105883758).jpg
- Broadhurst Theatre — Epicgenius, 2025, CC BY-SA 4.0 — https://commons.wikimedia.org/wiki/File:W_44_St_Jun_2025_12.jpg
- Winter Garden Theatre — Ajay Suresh, 2019, CC BY 2.0 — https://commons.wikimedia.org/wiki/File:Winter_Garden_-_Beetlejuice_the_Musical_(48193414951).jpg
- Helen Hayes Theatre — Ajay Suresh, 2021, CC BY 2.0 — https://commons.wikimedia.org/wiki/File:Hayes_Theater_(51495253685).jpg
- Lena Horne Theatre — Epicgenius, 2022, CC BY-SA 4.0 — https://commons.wikimedia.org/wiki/File:W_47_St_Nov_2022_08.jpg
- Samuel J. Friedman Theatre — Epicgenius, 2021, CC BY-SA 4.0 — https://commons.wikimedia.org/wiki/File:W_47_St_Dec_2021_19.jpg
- Lyric Theatre — Americasroof, 2008, CC BY-SA 3.0 — https://commons.wikimedia.org/wiki/File:Ny-lyric-theatre.jpg
- New Victory Theater — Ajay Suresh, 2019, CC BY 2.0 — https://commons.wikimedia.org/wiki/File:New_Victory_Theater_(48296064687).jpg
- Trinity Church, Broadway tower — Gryffindor, 2010, CC BY-SA 3.0 — https://commons.wikimedia.org/wiki/File:Trinity_Church_NYC_003.JPG
- Music Box Theatre — Ajay Suresh, 2019, CC BY 2.0 — https://commons.wikimedia.org/wiki/File:Music_Box_Theater_-_Dear_Evan_Hansen_(48193412871).jpg
- Eugene O'Neill Theatre — Ajay Suresh, 2019, CC BY 2.0 — https://commons.wikimedia.org/wiki/File:Eugene_O%27Neill_Theatre_-_Book_of_Mormon_(48295951286).jpg
- Longacre Theatre — Ajay Suresh, 2019, CC BY 2.0 — https://commons.wikimedia.org/wiki/File:The_Longacre_Theatre_-_The_Prom_(48193461707).jpg
- Todd Haimes Theatre — Ajay Suresh, 2026, CC BY 4.0 — https://commons.wikimedia.org/wiki/File:Todd_Haimes_Theatre_(55283572766).jpg
- Apollo Theater, Harlem — Ajay Suresh, 2019, CC BY 2.0 — https://commons.wikimedia.org/wiki/File:Harlem_-_Apollo_Theater_(48555309512).jpg
- New York Stock Exchange colonnade — Arild Vågen, 2017, CC BY-SA 4.0 — https://commons.wikimedia.org/wiki/File:New_York_Stock_Exchange_August_2017_01.jpg
- Hudson Theatre — Epicgenius, 2021, CC BY-SA 4.0 — https://commons.wikimedia.org/wiki/File:W_44_St_Oct_2021_183.jpg
- Church of Saint Mary the Virgin — Americasroof, 2008, CC BY-SA 3.0 — https://commons.wikimedia.org/wiki/File:Church_of_St._Mary_the_Virgin_139_West_46th_Street.jpg
- Lyceum Theatre — Ajay Suresh, 2019, CC BY 2.0 — https://commons.wikimedia.org/wiki/File:Lyceum_Theatre_(48295950156).jpg
- Lunt-Fontanne Theatre — Ajay Suresh, 2019, CC BY 2.0 — https://commons.wikimedia.org/wiki/File:Lunt-Fontanne_Theatre_-_Dave_Chappelle_(48296060697).jpg
- Shubert Theatre — Ajay Suresh, 2019, CC BY 2.0 — https://commons.wikimedia.org/wiki/File:Shubert_Theatre_(48295953896).jpg
- Walter Kerr Theatre — Ajay Suresh, 2019, CC BY 2.0 — https://commons.wikimedia.org/wiki/File:Walter_Kerr_Theatre_-_Hadestown_(48295952136).jpg
- Majestic Theatre — Epicgenius, 2021, CC BY-SA 4.0 — https://commons.wikimedia.org/wiki/File:W_44_St_Oct_2021_260.jpg
- Imperial Theatre — Epicgenius, 2021, CC BY-SA 4.0 — https://commons.wikimedia.org/wiki/File:W_45_St_Oct_2021_100.jpg
- New Amsterdam Theatre, Aladdin — BroadwaySpain, 2020, CC BY-SA 4.0 — https://commons.wikimedia.org/wiki/File:Aladdin_at_New_Amsterdam_Theatre_in_Broadway.jpg
- Al Hirschfeld Theatre — Ajay Suresh, 2019, CC BY 2.0 — https://commons.wikimedia.org/wiki/File:Al_Hirschfeld_Theatre_-_Moulin_Rouge_(48296061427).jpg
- Gerald Schoenfeld Theatre — Ajay Suresh, 2019, CC BY 2.0 — https://commons.wikimedia.org/wiki/File:Schoenfeld_Theater_-_Come_From_Away_(48193460457).jpg
- Bernard B. Jacobs Theatre — Ajay Suresh, 2019, CC BY 2.0 — https://commons.wikimedia.org/wiki/File:Jacobs_Theater_-_The_Ferryman_(48193412316).jpg
- John Golden Theatre — Ajay Suresh, 2026, CC BY 4.0 — https://commons.wikimedia.org/wiki/File:John_Golden_Theatre_-_Operation_Mincemeat_(55282653092).jpg
- Belasco Theatre — Jazz Guy, 2008, CC BY 2.0 — https://commons.wikimedia.org/wiki/File:A_great_day_in_Manhattan,_NYC._(2954271497).jpg
- Saint Malachy's Church — Jim Henderson, 2008, Public domain — https://commons.wikimedia.org/wiki/File:Saint_Malachy%27s_Roman_Catholic_Church_239_W_49_St_jeh.jpg
- Booth Theatre — Epicgenius, 2022, CC BY-SA 4.0 — https://commons.wikimedia.org/wiki/File:W_45_St_Nov_2022_13.jpg
- The Algonquin Hotel — Epicgenius, 2021, CC BY-SA 4.0 — https://commons.wikimedia.org/wiki/File:W_44_St_Sep_2021_14.jpg
- New York Marriott Marquis — Epicgenius, 2021, CC BY-SA 4.0 — https://commons.wikimedia.org/wiki/File:Times_Sq_Nov_2021_09.jpg
- Ambassador Theatre — OptimumPx, 2010, Public domain — https://commons.wikimedia.org/wiki/File:Ambassador_Theatre_May_2010.jpg
- Ethel Barrymore Theatre — Andreas Praefcke, 2007, CC BY 3.0 — https://commons.wikimedia.org/wiki/File:Ethel_Barrymore_Theatre_NYC.jpg
- Nederlander Theatre — BallofyaRn, 2023, CC0 — https://commons.wikimedia.org/wiki/File:Shucked_Marquee.jpg
- New 42nd Street Building above the Todd Haimes Theatre — Beyond My Ken, 2010, CC BY-SA 4.0 — https://commons.wikimedia.org/wiki/File:New_42nd_Street_Building.jpg
- Grand Central Terminal, 42nd Street front — Fcb981, 2008, CC BY-SA 3.0 — https://commons.wikimedia.org/wiki/File:Grand_central_Station_Outside_Night.jpg

## Driving routes and cab fares

Yellow-cab, rideshare and GPS routes are real driving routes over
OpenStreetMap from the public OSRM demo server
(https://github.com/Project-OSRM/osrm-backend/wiki/Demo-server), used
for explicit player requests only, serialized under one request a
second and cached. Map data (c) OpenStreetMap contributors (ODbL);
routing by OSRM. Yellow-cab fares follow the NYC TLC meter
(https://www.nyc.gov/site/tlc/passengers/taxi-fare.page, read
2026-12-18) including rush, overnight, holiday and congestion
surcharges; rideshare prices are a labelled in-game estimate, not a
real app quote.

## People

The sculpted bodies, eyes, eyebrows, hairstyles and beard
(`client/src/characterSculpt.ts`) are derived from Quaternius
"Universal Base Characters" (free Standard pack,
https://quaternius.com/packs/universalbasecharacters.html), dedicated
to the public domain under CC0 1.0 Universal
(https://creativecommons.org/publicdomain/zero/1.0/); credit is given
in the game's City Guide, though CC0 does not require it. The
transform and decimation pipeline is `tools/character-pipeline.py`
then `tools/character-decimate.mjs`; proportions are softened,
garments are runtime shells, and no other game's assets are used.

## Software

The title screen's painted key art (`client/src/assets/key-art.webp`) is a
generated illustration, not a photograph of the city.

Bun, React, TanStack Query, three.js, Drizzle ORM, Zod, Tailwind CSS and
TypeScript, under their own licenses. The Archivo typeface is loaded from
Google Fonts.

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
`server/src/nycOpenData.ts`; narrative in DATA-SOURCES.md.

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
gap ranges recorded in DATA-SOURCES.md; owner device smoke is the
visual gate. Guards 703/703, typecheck clean.
