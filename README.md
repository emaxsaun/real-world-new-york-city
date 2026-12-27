# Real World: New York City

A browser-based 3D game world of New York City built from live real-world
map data. Walk real streets past real buildings and businesses, ride the
actual subway and buses, drive the BQE, enter any address and spawn there.

**Play it:** https://real-world-new-york-city.onrender.com/ /
https://real-world-new-york-city.fly.dev/

> First load can take a bit — free hosting wakes up slowly, and the city
> pulls live map data as you explore.

![Times Square at dusk](hero.jpg)

## The idea

This idea dates to 1999: *Virtua Fighter 3* on the Dreamcast showed
interactive fighting environments where you could knock someone into
another part of the stage, and *Shenmue* showed an open world where you
could go anywhere and do anything. What if a game mapped the entire real
world — you're standing on a real street corner in New York and the
buildings, stores, and restaurants around you are the actual ones?

Back then it would have gone stale immediately, because everything was
hardcoded. Now, with live map data, the world updates itself: if a store
closes in real life, it closes in the game.

It's Shenmue meets Virtua Fighter meets GTA meets Crazy Taxi — go
anywhere, do anything, but everything has consequences. You spawn in
Times Square with $80. Earn money with tasks and deliveries, buy a hot
dog from a cart and eat it or throw it at somebody, duck into the subway
to lose the police, run the bases at Yankee Stadium, shoot hoops at
Madison Square Garden, ride the Cyclone. Die or get busted and you
respawn somewhere else in the city with everything reset.

## What's in the city

- **All five boroughs plus Fort Lee**, streamed in 600 m tiles from
  OpenStreetMap: real building footprints, heights, materials, years
  built, streets and one-ways, bridges, parks, beaches, runways.
- **Real businesses at real addresses** — chain storefronts in brand
  colours, delis, pizzerias, nail salons, ramen shops with solo booths.
  Interiors match what each place actually is, and mapped opening hours
  decide whether the lights are on, the shutter is down, or breaking in
  is about to become a police problem.
- **A city that remembers you** — cart sellers, shopkeepers, doormen and
  simulated New Yorkers remember purchases, shifts, tips, punches and
  wrecked carts. Regulars get waved over and charged less; grudges cost
  more; somebody you punched may cross the street. Memory fades over
  real days, and no real person is tracked.
- **The real city on the real day** — live sports on stadium and arena
  boards, the MTA's own subway and bus service alerts beside simulated
  arrival headways, and permitted parades and full street closures with
  barricades, crowds and traffic that actually stops. Curb-lane and
  sidewalk permits get cones without falsely closing the street.
- **Small-stakes challenges** — pizza delivery against the clock, ghost
  races against your own best run, and trying to beat a real crosstown
  bus route on foot.
- **A neighborhood passport** — 36 neighborhood anchors across the city,
  stamped with the New York date when you actually go there.
- **The sound of the place** — panning sirens with Doppler, trains
  rumbling under sidewalk grates, weather and block-by-block street
  sound, and an original procedural sax player in Washington Square on
  Tuesdays. No recordings.
- **Enterable homes** — residential buildings open from NYC open data:
  PLUTO tax lots, HPD registration and DOB building class, recent DOB
  permits, ACRIS recorded documents, and a strictly matched freely
  licensed exterior photograph when Wikimedia Commons has one. Lobbies,
  elevators and stairwells, hallways and apartments vary by era and
  typology — brownstone, old-law and new-law tenement, prewar elevator,
  garden apartment, postwar block, loft, tower. Every home is labeled a
  presentation from the building's public record, never a real unit,
  floor plan or listing. No MLS, broker feeds or listing photos.
- **Every other door, too** — offices and coworking floors, hospitals
  with emergency rooms, triage and wards, clinics and vets, police
  precincts, firehouses, post offices, courthouses, libraries, museums,
  schools, hotels, garages, warehouses, construction sites and the full
  run of shops and restaurants. Elevators, escalators and upper floors
  where the building calls for them.
- **39 landmark photo fronts** — freely licensed photographs of the
  actual buildings (Broadway theatres, Apollo, Grand Central, Trinity
  Church, NYSE), perspective-rectified onto the mapped street wall.
  Current-show identity is preserved (Aladdin at the New Amsterdam, The
  Lion King at the Minskoff); the St. James stays procedural where its
  photograph proved broken. Wikimedia Commons images elsewhere are
  facade trait evidence for the procedural building, not raw photo
  skins.
- **Enterable landmarks** — Grand Central concourse, Penn Station,
  Madison Square Garden, Yankee Stadium, Citi Field, the Vessel, Statue
  of Liberty, Coney Island (rideable Cyclone and Wonder Wheel),
  Roosevelt Island Tram.
- **Real MTA transit** — every subway line and station from GTFS, with
  enterable stations (stairs, turnstiles, platforms, arrival boards),
  transfers, elevated riding where the line really runs above ground,
  and the full 345-route bus network. Walk aboard, sit or hold a pole,
  get off at your stop.
- **The Staten Island Ferry** — two orange boats on the real Whitehall to
  St. George crossing, with walkable decks and DOT ridership in the city
  panel. The crossing is compressed game service; no live boat position
  is claimed.
- **Vehicles** — cars, taxis, buses you can ride or drive, motorcycles,
  scooters, bicycles, and 2,520 real Citi Bike docks with live
  availability. Carjacking, damage, body shops, wanted level with heat
  that builds before stars.
- **Living NPCs** — named people with homes, jobs, and daily routines
  tied to the clock; crowds flow to subway entrances at rush hour and
  delis at lunch, put umbrellas up in rain and snow, and get their
  phones out to film when you start something.
- **Pick it up and cause a problem** — street props, chairs, lamps, pans,
  bottles and more can be grabbed, carried, swung or thrown. Flip a
  table, pull a tablecloth, walk into the kitchen. Staff, witnesses,
  memory and police heat all have opinions.
- **Impairment** — drinking, cannabis and nicotine bend the controls,
  camera and steering for a while, with health and impaired-driving
  consequences. Food, coffee and time help.
- **Live city data** — real New York time (Day / Dusk / Live), weather,
  air quality, NOAA tides (the river breathes, but stays in the river),
  Citi Bike availability, DOT construction, permitted events, film
  shoots, sports scores, seasons and holidays from the real date.
- **The rest of the open-data city** — Health Department rat inspections
  behind the NYC Rat Map (street and track rats scaled by the
  neighborhood record, never claimed as tracked animals), DSNY trash and
  recycling schedules with bags out the evening before collection, 311
  street-life complaints, restaurant grades, street trees, traffic
  speeds and collision counts, pedestrian counters, harbor quality,
  ferry ridership, parking meters, aggregate city payroll, FloodNet,
  pavement and resurfacing, LinkNYC, farmers markets, gardens, Dining
  Out NYC, vacant-storefront aggregates, restrooms, privately owned
  public spaces, litter baskets, beaches, facilities, Open Streets and
  schools. Failed feeds are absent and stale feeds keep their own dates.
- **Scenic Route GPS** — hail a yellow cab (real TLC meter), order a
  rideshare estimate, or hop into a car and drive free, routed over real
  streets with scenic/fastest choices, rush/holiday pricing, aggressive
  New York lane changes, red lights, fair/closure detours, crashed-bike
  dodges, speed-up options, take-the-wheel and resume. Subway and bus
  stay manual: wait, ride, get off at your stop.
- **Dogs, cats and street life** — leashed dogs with owners you can pet,
  feed, attack or call out; poop most owners bag and some leave (step
  in it for points, clean it for karma, pick it up and throw it);
  bodega cats you can feed, park chess, pizza rats, pigeon feeding,
  Mister Softee trucks with an original jingle, Nuts 4 Nuts carts,
  stoop sitters and sales, shoe shine, alternate-side signs, cart
  steam, summer hydrants and rain doormen.
- **Flight school** — JFK and LaGuardia discovery flights with an
  instructor: real runway takeoff/landing, manual flight-stick sense
  (W nose down, S climb), scenic autopilot, and a parachute out with
  automatic canopy. An absolute envelope keeps safe altitude over every
  building and high, quiet distance from the 9/11 Memorial; ATC
  warnings, fines and suspension exact the consequences. Altitude LOD
  keeps dense Manhattan standing as mapped massing while full tiles
  stream.
- **Address teleport** — type any NYC address, corner, or place name and
  spawn on the sidewalk facing it. Locked while wanted, obviously.

- **A production-feeling front door** — painted title screen, organized
  City Guide with Overview, Season, Right now, Your city, Money,
  Passport, Controls and Sources, and a city map with subway lines,
  stations and neighborhood context at every zoom. On the title screen
  the Guide is read-only; in the game its actions come alive.
- **Actions you can see** — sit in a pew or on a bench, tip a performer,
  pet a dog, scrape dirty shoes clean, train, wash laundry, get a
  haircut, rest, work a role-appropriate shift, or buy at a counter.
  The text bubble may explain it, but the character and the city visibly
  do it. Deliveries come from kitchens, shops, pharmacies, laundries,
  post offices and docks — not from a temple or a hotel lobby.
- **Movement with consequences** — crouch, speedy-tiptoe, jump, bail
  from a moving vehicle and carry your momentum while it rolls on,
  recover with R when wedged, and pause cleanly on phone or desktop.
  Vehicle tires squish what they actually cover; dirty shoes track
  indoors and out; pigeon specks gather where pigeons actually gather.
- **A second visual polish pass** — analytic sky and height haze,
  image-based light, shared material maps and grounding shadows,
  sculpted stylized-realistic people, shaped vehicles, lean water,
  denser trees and street detail, streamed tiles that fade in, and
  interiors lit by what each place actually is. Phones and tablets
  stay lean: no full-screen lens, measured texture/geometry ceilings,
  and memory-pressure recovery instead of a reload. The iPhone Safari
  and Home Screen versions fill the screen in portrait, with safe-area
  room for the Dynamic Island, home indicator and Guide close button.
- **Look up at the city** — drag past level at a tower base and the camera sinks toward the pavement while your gaze rises street-to-rooftop, on phone and desktop.
- **Facades from the city's own filings** — for buildings over six stories, DOB NOW Safety Façade Inspection (FISP / Local Law 11) filings drive the procedural skin: glass curtain, brick, terra cotta, stone, concrete, stucco or metal, era-true colour and mullions, joined by tax lot across all five boroughs, with PLUTO and Wikimedia Commons trait fallback. Posted LL84/LL33 energy grades, permitted sidewalk sheds and scaffolds, and LPC landmark names/dates join the same lot record; lobby plaques show the filed facade and cycle. A citywide audit of NYC's 3,000+ open datasets classified what is visibly used, what is information, and what is deferred — including aggregate payroll titles/salary bands for fictional NPC jobs, never real names.
- **WebGPU gloss** — you can opt in (City
  Guide → Controls, off by default like mouse capture, remembered per
  browser) to a richer cinematic grade — bloom and halation tuned by time of
  day (softer and glowier after dark, sky kept blue at noon), local tone — plus a detail layer: facade relief with jambs, keystones, curtains
  and AC units, storefront awnings, blade signs and door pulls,
  brownstone surrounds, fire escapes, denser tree crowns with pit
  grates, detailed cars and crowd layers, a first-person bike cockpit
  when you zoom all the way in, solid street boxes and crates, and
  moderate sidewalk texture on sidewalks only. The city still renders
  in WebGL; WebGPU presents the finished frame. On phones and tablets
  the opt-in is the composite grade only, inside the same lean scene
  budgets — verified on an iPhone 15 Pro Max and a 9th-generation iPad —
  while the detail layer stays PC/Mac. Slow frames never turn your
  opt-in off.

It is a living city, and it is still growing. OpenStreetMap has gaps, a tile can arrive
late, and a real block can occasionally expose a bug that a hundred other
blocks did not. The point is that the city is data, not a diorama: when
the data or the systems improve, every neighborhood improves with them.

## Controls

- **Move:** WASD or arrow keys; touch joystick on phone.
- **Run / gas:** Shift. **Crouch:** Ctrl or C. **Speedy tiptoe:**
  Shift + Ctrl, or RUN + CROUCH on touch.
- **Jump / brake-reverse:** Space. Holding Space does not bunny-hop.
- **Context action:** F or Enter — enter, sit, talk, tip, pet, buy,
  work and whatever else the place actually offers. **Pick up:** P.
- **Vehicles:** W/Up or Shift for gas, S/Down/Space for brake and
  reverse, A/D or Left/Right to steer, F to bail out, R to recover.
- **Camera:** drag to look — including up, street-to-rooftop at a tower base — wheel/trackpad or +/− to zoom. On desktop,
  optional mouse capture lets a click lock the cursor for look control;
  Esc releases the cursor first, then closes panels or pauses.
- **WebGPU gloss:** City Guide → Controls → WebGPU composite
  (off by default, remembered per browser; detail layer on PC/Mac,
  lean composite grade on phone/tablet).
- **Pause:** PAUSE button or Esc. On phone, opening a panel pauses the
  world under a translucent sheet so the city stays visible but still;
  desktop panels do not auto-pause.

## How it works

One Bun process serves everything: a three.js client, a typed action API,
and a SQLite database that caches the city.

```
client/   React + three.js game (~30k lines in game.ts)
server/   Bun HTTP server, action API, OSM tile pipeline, live feeds
```

- **Tile pipeline.** The server pulls 600 m tiles from the OpenStreetMap
  API 0.6 `map.json` endpoint (Overpass as fallback), transforms them
  server-side — buildings, roads, places, street furniture — and caches
  them in SQLite. The client streams tiles around the player with
  lookahead preloading, aggressive unloading, and a hard memory/texture
  budget so it stays playable on a phone. A daily in-process scheduler
  re-pulls stale tiles, so the city tracks the real one.
- **Overture Places enrichment.** A pinned offline extract of Overture
  Maps Places (2026-11-18.0) repairs category, subtype and brand where
  OpenStreetMap is broad or thin — the difference between a restaurant,
  an ice-cream shop, a deli and a market. OpenStreetMap stays
  authoritative for geometry, entrances and names; unmatched points are
  not spawned as floating storefronts.
- **Building records on demand.** PLUTO is the spine, joined to HPD, DOB
  and ACRIS public records only when you try a door. Owner and party
  names are deliberately never queried.
- **Procedural everything else.** Facades are generated from FISP filed
  materials where a building has them, plus OSM colour, material, year
  built, and building kind — brick, brownstone, glass,
  limestone — with recessed windows, cornices, fire escapes, and rooftop
  water towers. Storefront signs are painted to canvas atlases. No
  photogrammetry tiles, no paid map APIs.
- **Transit from GTFS.** Subway routes, stations, transfer complexes,
  and shapes, plus all 345 bus routes with stops and shapes, baked in
  from MTA static feeds. Headways are simulated on the real routes;
  service alerts are the MTA's real GTFS-Realtime alerts.
- **Live feeds, key-free.** Open-Meteo weather/AQI, National Weather
  Service alerts, NOAA Battery tide, Citi Bike GBFS, MTA alerts, NYC
  Open Data, ESPN scoreboard. Every feed is isolated: one that doesn't
  answer is omitted, never faked.
- **Per-browser saves.** Each browser keeps its own progress — health,
  energy, score, cash, city memory, passport stamps and landmark
  discoveries.
- **Phone-first performance.** Time-sliced tile building, spatial grids,
  instanced meshes with proper GPU disposal on unload, lossless-compacted
  bus, subway and city-map data, and a quality governor that sheds
  pixels, shadows, and crowd density before it sheds frame rate.
  Landmark photographs stream at half size — about 22% of the original
  bytes — and only the nearest fronts upgrade to full size when you are
  close enough to see the difference.
- **Gloss without losing the phone.** Softer clouds, leaf-card trees,
  shaped cars and bikes, furred animals, glass and marble interiors,
  contact shadows and a desktop-only lens pass — while phone, tablet
  and budget devices keep exact performance budgets and never allocate
  the desktop detail effects (their WebGPU opt-in is grade only).
  Interior floor layers carry a depth-bias ladder
  so rugs, marble and plank finishes hold at grazing camera angles.
- **Second polish, measured.** Sky/atmosphere, surfaces/local light,
  lean grade and earned resolution, sculpted characters, vehicles and
  water, LOD/memory ceilings, tile fade-in and kind-aware interior
  light were added phase by phase with device gates. Street crowds use
  one stable rendering path so Times Square stays full instead of
  swapping bodies in plain sight. A later gloss arc added an opt-in
  WebGPU composite grade and a PC/Mac detail layer in seven gated
  phases, then a lean grade-only opt-in for phones and tablets;
  WebGL remains the baseline renderer and no migration is claimed.
  Crosswalk paint is owned by one tile per zebra so
  stripes do not flicker in either renderer.
- **Hardening pass.** External code audits were reviewed finding by finding; the real issues were ported into the
  current code rather than applied as a stale patch, then regression-
  tested citywide. That pass covered save-state validation, geometry and
  tile-eviction safety, single-flight tile loading, teleport generation
  guards, atomic world resets, weather/audio/traffic edge cases, bridge
  and arrival handling, storefront placement across tile seams, and
  camera stability on phone and trackpad. Fixes are verified by
  deterministic suites against live tiles plus in-game playtesting;
  hardening that would create new gameplay regressions does not ship on
  technical superiority alone.

Stack: Bun, TypeScript, React, three.js, TanStack Query, Drizzle ORM,
Zod, Tailwind CSS, SQLite.

See [DATA-SOURCES.md](DATA-SOURCES.md) for full data credits and
licenses. Map data © OpenStreetMap contributors (ODbL).

## Run it locally

Requires [Bun](https://bun.sh) 1.4+.

```
bun install
bun run build
bun run start        # http://localhost:10000
```

For development with watch mode:

```
bun run dev
```

Environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `10000` | HTTP port |
| `DATABASE_PATH` | `./data/app.db` | SQLite file (city cache + progress) |
| `DAILY_REFRESH_HOUR` | `4` | New York hour for the daily OSM re-pull |
| `NODE_ENV` | — | Set to `production` when deploying |

The database starts empty and pulls the city live as you explore.

## Deploy

A `Dockerfile` and a Render Blueprint (`render.yaml`) are included.

**Render (Blueprint):** New → Blueprint → pick this repo. The Blueprint
creates a Docker web service with a 5 GB persistent disk for the SQLite
database and a `/healthz` health check. Exactly one instance — SQLite
wants one writer.

**Render (free tier, for testing):** New → Web Service → Docker, health
check path `/healthz`, and set `DATABASE_PATH=/tmp/app.db`. No persistent
disk on the free tier, so the city cache and progress reset on restart
and the service spins down when idle. Fine for testing; use a
paid instance with the disk when persistence matters.

Any Docker host works the same way: build the image, mount a volume for `DATABASE_PATH`, expose the port.

## Roadmap

The last roadmap — NPC memory, real-city-real-day, small-stakes
challenges, the neighborhood passport, and the sound of the place — is
in the game now, along with enterable homes and just about every other
door in the city.

Next, eventually:

- Expanding flight beyond discovery lessons.
- Multiplayer — hundreds of people in one instance of New York causing
  havoc. The hardening pass and the single-instance Render shape
  (persistent disk, health check, one SQLite writer) are groundwork for
  that, not multiplayer itself: shared state, accounts and presence are
  still to come, and the free tier remains a testing shape, not the final home.
- Expanding beyond NYC to anywhere with a valid address.

## Segments 1–6: open data, jobs, events, look/feel

- NYC Open Data (data.cityofnewyork.us) swept citywide: public art, monuments, drinking fountains, bus shelters, hydrants, bike lanes, cooling towers, BIN elevators/boilers.
- NPC municipal jobs from aggregate payroll proportions/bands (no names), venue staff/queues by hour.
- Permit events/film, dog runs, skateparks, pools, playgrounds, Dining Out, seasonal dressing reversible.
- Look/feel push inside/out, painted bloom, mobile WebGPU opt-in default off.

## Credits

Map data © OpenStreetMap contributors, available under the Open Database
License. Places enrichment from Overture Maps, with per-record source
licenses retained. Transit data from the MTA. Building and city-life
records from NYC Open Data. Landmark photographs from Wikimedia Commons
under their respective Creative Commons licenses — full credits in
[DATA-SOURCES.md](DATA-SOURCES.md). Sculpted character bodies derive
from Quaternius Universal Base Characters (CC0). Chain storefronts are drawn locally
from brand colours and wordmarks; trademarks belong to their owners.
This is a non-commercial fan-made city.

## Facade recognition, enterable named buildings, mobile fixes

- Recorded colour outranks era citywide; black/dark glass towers with thick beams, sparse warm lit panes, reflective blue-black day glass.
- Named schools/hotels/civic/worship buildings enterable.
- Mobile Home Screen reload peak-shaving and full-display portrait blue-bar fix.

## Performance pass
RAM tile cache, packed Overture, shared global feeds, on-device tile store, deferred live bundle. Render and Fly.io test links.

## Fred moves in, weather, hours, lens fix

- You are Fred: a name tag and a soft ring at his feet (toggleable, on by
  default, so you always know who you are), name changeable for future
  online play. Go Home lives in pause/guide — not while wanted.
- Fred's apartment, 3A near first spawn: enter the building, you're home;
  leave through the door, you're back on the street. Fridge in the kitchen,
  bed you actually lie on, free rest at home. Hotel rest is a private room
  with a sliding door and always costs money. Fountain drinking, fridge,
  sleep — physically performed, never bubble-only, and sleep does not
  change the date.
- Weather joins Season in the City Guide: Live, Clear, Cloudy, Rain,
  Storm, Snow, Fog (Live by default, remembered per browser), and
  Season's first option is Live too. Rain brings the umbrellas out — and
  you can take one, folded, held by the handle like a sword.
- Opening hours actually gate, in every time mode: schools, museums,
  libraries, theatres and offices are closed at night, forcing a door is
  a break-in with consequences, and forced venues are dark and empty
  inside — though the basketball at Madison Square Garden still shoots.
  Grand Central, Penn, hospitals and hotels stay open.
- Playgrounds work: swings you sit on and slide chutes you ride, no
  health lost. Sanitation workers can be knocked off the truck and fought
  (no replacement pops in), knocked-off riders fight back, thrown bags,
  cones and boxes stop at buses and signs, and rats, pigeons and
  squirrels scatter instead of clipping through vehicles. The pizza rat
  drags its slice from its teeth and can actually be found at night.
- Consequences tightened: Reset everything, Go Home and teleport are
  disabled while wanted — lose the heat first, or travel physically and
  keep the police. Bicycle, scooter and motorcycle steering calmed to
  car-like control.
- WebGL lens fix: the desktop polish lens no longer stripes ceilings,
  walls and facades or turns Fred's ring blue while the city streams,
  and it no longer flips off when streaming finishes. Settled sharpness
  up close, soft bloom on distant buildings, from the first second —
  web quality not reduced, phones untouched.

## Accuracy arc: every place is that place

- Venue identity pipeline: curated overrides, a chain/brand dictionary
  with tier ceilings, scored open data (OSM, Overture, health grades,
  liquor and consumer-affairs records, PLUTO, Wikidata) merged only with
  tenant proof, then name evidence — every venue carries its archetype,
  tier, sources, confidence and reasons. A Buffalo Wild Wings is a
  sports bar, a comedy club is a comedy club, karaoke is not a
  nightclub, Korean barbecue has tabletop grills and vents while Korean
  home-style dining has banchan and no grills, and a synagogue, carrier
  store, hotel, cosmetics shop or copy shop can no longer be re-roomed
  by a co-tenant's record on the same lot.
- Distinct-format interiors citywide: Korean and Japanese barbecue, hot
  pot, teppanyaki, dim sum, buffet, conveyor sushi, sushi bar, ramen
  counter, American barbecue, diner, taqueria, steakhouse, fried
  chicken, poke, izakaya, food hall, seafood boil, skewer grill,
  churrascaria, fondue, ice-cream and confectionery shops, worship
  sanctuaries, phone stores, cosmetics stores and print shops.
- Tier 1 landmarks as mapped recipes, not dressing: the American Museum
  of Natural History front on Central Park West (portico, grand stair,
  terrace, bronze doors, inscription, Rose Center glass cube and Hayden
  Sphere solid to flight and landable on top), the Guggenheim spiral
  rotunda and annex, and Central Park's schist perimeter wall with named
  gates on both the Central Park West and Fifth Avenue sides.
- Citywide audit: an offline sweep of every stored tile (43,681 places)
  with coverage by resolution source and confidence, ranked consistency
  flags, and a CI gate so high-severity mismatches only go down —
  146 to 7 in this arc. In game, pause near or inside a place and use
  "Report a problem with this place"; reports fold into the audit
  worklist. Set `REPORT_EXPORT_TOKEN` to export them as CSV.
- Roof falls are falls: stepping off any roof free-falls to the highest
  surface below with impact consequences, never a teleport to the street.
- Phone stability: the deterministic Times Square to Chinatown reload is
  fixed (hard held-city cap, indexed geometry, pressure governor with
  recovery), teleport arrival and minimap fill promptly even into
  neighborhoods whose tiles predate the current recipe, and streets
  around a venue stay resident when you go in and come back out.
