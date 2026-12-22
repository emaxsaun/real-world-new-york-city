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
  schools and sanitation collection. Every section is isolated and
  dated; a stale feed says its own date.
- **Building public records** (`server/src/building.ts`) — PLUTO tax lots
  (Dept. of City Planning), HPD multiple-dwelling registrations and DOB
  building class, DOB permit issuance, and ACRIS recorded documents
  (dates and amounts only; no party or owner names are ever queried).
  No MLS, no broker feeds, no listing photos. A freely licensed
  Wikimedia Commons exterior photograph is shown in a building record
  only on a strict title match for that building.
- **Wikimedia Commons facade cross-reference** (`server/src/commons.ts`) —
  strict matches only (OSM wiki tags, Wikidata, Commons categories and
  geosearch). The reference dresses the building from its recorded
  material, style and colour ahead of PLUTO and is credited and linked
  in About; unaligned street photographs are never mapped onto facades.
  Curated theatre/landmark fronts are the only photographs
  on walls. Unmatched buildings fall back to PLUTO and context.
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
