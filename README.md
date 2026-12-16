# Real World: New York City

A browser-based 3D game world of New York City built from live real-world
map data. Walk real streets past real buildings and businesses, ride the
actual subway and buses, drive the BQE, enter any address and spawn there.

**Play it:** https://real-world-new-york-city.onrender.com/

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
  Interiors match what each place actually is.
- **40 landmark photo fronts** — freely licensed photographs of the
  actual buildings (Broadway theatres, Apollo, Grand Central, Trinity
  Church, NYSE), perspective-rectified onto the mapped street wall.
- **Enterable landmarks** — Grand Central concourse, Penn Station,
  Madison Square Garden, Yankee Stadium, Citi Field, the Vessel, Statue
  of Liberty, Coney Island (rideable Cyclone and Wonder Wheel),
  Roosevelt Island Tram.
- **Real MTA transit** — every subway line and station from GTFS, with
  enterable stations (stairs, turnstiles, platforms, arrival boards),
  transfers, and the full 345-route bus network. Walk aboard, sit or
  hold a pole, get off at your stop.
- **Vehicles** — cars, taxis, buses you can ride or drive, motorcycles,
  scooters, bicycles, and 2,520 real Citi Bike docks with live
  availability. Carjacking, damage, body shops, wanted level with heat
  that builds before stars.
- **Living NPCs** — named people with homes, jobs, and daily routines
  tied to the clock; crowds flow to subway entrances at rush hour and
  delis at lunch.
- **Live city data** — real New York time (Day / Dusk / Live), weather,
  air quality, NOAA tides (the river breathes, but stays in the river),
  Citi Bike availability, DOT construction, permitted events, sports
  scores, seasons and holidays from the real date.
- **Address teleport** — type any NYC address, corner, or place name and
  spawn on the sidewalk facing it. Locked while wanted, obviously.

## How it works

One Bun process serves everything: a three.js client, a typed action API,
and a SQLite database that caches the city.

```
client/   React + three.js game (~23k lines in game.ts)
server/   Bun HTTP server, action API, OSM tile pipeline, live feeds
```

- **Tile pipeline.** The server pulls 600 m tiles from the OpenStreetMap
  API 0.6 `map.json` endpoint (Overpass as fallback), transforms them
  server-side — buildings, roads, places, street furniture — and caches
  them in SQLite. The client streams tiles around the player with
  lookahead preloading, aggressive unloading, and a hard memory/texture
  budget so it stays playable on a phone. A daily in-process scheduler
  re-pulls stale tiles, so the city tracks the real one.
- **Procedural everything else.** Facades are generated from OSM colour,
  material, year built, and building kind — brick, brownstone, glass,
  limestone — with recessed windows, cornices, fire escapes, and rooftop
  water towers. Storefront signs are painted to canvas atlases. No
  photogrammetry tiles, no paid map APIs.
- **Transit from GTFS.** Subway routes, stations, transfer complexes,
  and shapes, plus all 345 bus routes with stops and shapes, baked in
  from MTA static feeds. Headways are simulated on the real routes.
- **Live feeds, key-free.** Open-Meteo weather/AQI, National Weather
  Service alerts, NOAA Battery tide, Citi Bike GBFS, NYC Open Data
  (construction, events, film permits), ESPN scoreboard. Every feed is
  isolated: one that doesn't answer is omitted, never faked.
- **Per-browser saves.** An anonymous cookie gives each browser its own
  progress — health, energy, score, cash, landmark discoveries.
- **Phone-first performance.** Time-sliced tile building, spatial grids,
  instanced meshes with proper GPU disposal on unload, and a quality
  governor that sheds pixels, shadows, and crowd density before it sheds
  frame rate.

Stack: Bun, TypeScript, React, three.js, TanStack Query, Drizzle ORM,
Zod, Tailwind CSS, SQLite.

See [DATA-SOURCES.md](DATA-SOURCES.md) for full data credits and
licenses. Map data © OpenStreetMap contributors (ODbL).

## Run it locally

Requires [Bun](https://bun.sh) 1.4+.

```bash
bun install
bun run build
bun run start        # http://localhost:10000
```

For development with watch mode:

```bash
bun run dev
```

Environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `10000` | HTTP port |
| `DATABASE_PATH` | `./app.db` | SQLite file (city cache + progress) |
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
and the service spins down when idle. Fine for a proof of concept; use a
paid instance with the disk when persistence matters.

Any Docker host works the same way: build the image, mount a volume for
`DATABASE_PATH`, expose the port.

## Roadmap

- NPC memory — shopkeepers who know your face, a hot dog guy who waves,
  someone you punched last Tuesday crossing the street.
- Real-city-real-day — live scores on stadium boards, real train delays
  on arrival boards, parades actually blocking Fifth Avenue.
- Small-stakes challenges — pizza delivery against the clock, ghost races
  across town, beat the crosstown bus on foot.
- Neighborhood passport — stamps for eating in Flushing, shooting hoops
  in Harlem, riding every line.
- Sound of the place — subway rumble through the sidewalk, panning
  sirens, a sax player in the station on Tuesdays.
- Eventually: flying planes, multiplayer (hundreds of people in one
  instance of New York causing havoc), and expanding beyond NYC to
  anywhere with a valid address.

## Credits

Map data © OpenStreetMap contributors, available under the Open Database
License. Transit data from the MTA. Landmark photographs from Wikimedia
Commons under their respective Creative Commons licenses — full credits
in [DATA-SOURCES.md](DATA-SOURCES.md). Chain storefronts are drawn
locally from brand colours and wordmarks; trademarks belong to their
owners. This is a non-commercial fan-made city.
