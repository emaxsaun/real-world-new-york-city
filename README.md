# Real World: New York City

A browser-based 3D game world of New York City built from live real-world
map data. You spawn in Times Square and walk real streets past real
buildings and businesses — all five boroughs plus Fort Lee, streamed in
600 m tiles from OpenStreetMap as you move. Go into stores, ride the actual
subway and buses, drive cars (and buses), ride a Citi Bike, enter any
address and spawn there, shoot a basketball at Madison Square Garden, ride
the Cyclone and the Wonder Wheel, fight, earn, get chased by the police.
Shenmue meets Virtua Fighter meets GTA meets Crazy Taxi: go anywhere, do
anything, everything has consequences.

The city is not hardcoded. Buildings, streets, businesses, parks, bridges
and street furniture come from OpenStreetMap, re-pulled daily, so when a
store closes in the real city it eventually closes in the game. Subway
routes and the full bus network are MTA GTFS. Weather, tide, Citi Bike
availability, construction permits, permitted events and New York scores
are live public feeds; a feed that does not answer is omitted, never faked.

This repo is the standalone export of the game originally built as a Muse
Space. The game code is the same code — `client/src/game.ts` and the city
data are byte-identical — with the platform layer (typed actions, database,
daily cron, managed weather/sports tools) replaced by ordinary code in this
repo. See [What changed in the export](#what-changed-in-the-export).

Play it [Here](https://real-world-new-york-city.onrender.com/).

## Run it locally

You need Bun (1.4.4 is what this was built and tested with).

```sh
bun install
bun run build
bun start
```

Then open <http://localhost:10000>. The first open pulls Times Square from
OpenStreetMap (a few seconds); neighborhoods arrive live the first time you
go there and are cached in `./data/app.db` after that.

Useful scripts:

| Script | What it does |
| --- | --- |
| `bun run build` | Bundle the client into `client/dist` |
| `bun start` | Serve the game and its actions (port `PORT`, default 10000) |
| `bun run dev` | Build once, then run the server with file watching (rebuild the client manually after client changes) |
| `bun run typecheck` | Strict TypeScript check of client and server |

Environment variables:

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `10000` | HTTP port; the server binds `0.0.0.0`. Render sets this. |
| `DATABASE_PATH` | `./data/app.db` | SQLite file. On Render, point it at the persistent disk. |
| `DAILY_REFRESH_HOUR` | `4` | New York hour for the daily OpenStreetMap re-pull. |
| `DAILY_REFRESH` | _(on)_ | Set to `off` to disable the daily re-pull. |

No API keys. Every external source is public and key-free.

## Put it on GitHub

Create an empty repository on GitHub (no README, no .gitignore — this repo
already has them), then from this folder:

```sh
git init -b main
git add .
git commit -m "Real World: New York City — standalone export"
git remote add origin https://github.com/YOUR-USERNAME/real-world-new-york-city.git
git push -u origin main
```

If you ran `bun install` locally first, commit the generated `bun.lock`
too: the Dockerfile notices it and switches to a frozen, reproducible
install. `.gitignore` already keeps `node_modules`, the built client and
every database file out of the repo. Decide public vs private and pick a
license deliberately — none is chosen for you here. Note that the landmark
photographs carry their own Creative Commons licenses either way (see
[DATA-SOURCES.md](DATA-SOURCES.md)).

## Deploy it on Render

The repo carries a [Render Blueprint](render.yaml), so this is mostly
clicking:

1. In Render, choose **New → Blueprint** and pick this GitHub repo.
2. Render reads `render.yaml` and proposes one Docker web service named
   `real-world-new-york-city`, in Virginia, with a 5 GB persistent disk at
   `/var/data`, `DATABASE_PATH=/var/data/app.db`, and a `/healthz` health
   check. Approve it.
3. Wait for the Docker build and the health check. The game is then live at
   `https://real-world-new-york-city.onrender.com` (or whatever name Render
   gave it). The first visit pulls Times Square live; the daily scheduler
   also warms the spawn neighborhood shortly after boot when it is past the
   refresh hour.
4. Optional: attach your own domain in the service's **Settings → Custom
   Domains**, and turn on auto-deploy so every push to `main` ships.

Things to know before you click:

- **It needs a paid instance.** The Blueprint asks for `starter`. Render's
  free tier has no persistent disk and spins down when idle, and this game
  needs both a real file (the cached city plus player progress) and an
  always-on process (the daily map refresh). The disk is billed per GB on
  top of the instance. `standard` is more comfortable if tile pulls or many
  simultaneous visitors feel tight on memory — a tile transform and the
  gzipped bundle live in RAM.
- **Exactly one instance.** A Render disk attaches to one instance and
  SQLite wants one writer, so the service cannot scale out or do
  zero-downtime deploys in this shape. Deploys are a short stop-then-start.
  That is fine for one city and private games; multiplayer is the day the
  database becomes Postgres and this changes.
- **No separate cron service.** Render cron jobs cannot share the web
  service's disk, so the server re-pulls OpenStreetMap itself once a day
  (`server/src/scheduler.ts`): the oldest stored tiles, capped per run,
  failed tiles keep their previous snapshot. Watch it in the Render logs —
  look for `[daily refresh]`.
- **The database starts empty and grows where people go.** Nobody
  pre-downloads 3,744 tiles of New York. A visited tile is a few hundred
  KB, so the 5 GB disk is roomy; Render snapshots disks daily, and you can
  grow the disk later (never shrink it).

Manual setup, if you would rather not use the Blueprint: **New → Web
Service**, this repo, runtime **Docker**, Dockerfile `./Dockerfile`,
context `.`, a paid plan, one instance, health check path `/healthz`, a
disk mounted at `/var/data`, and the environment variables from
`render.yaml`.

## How it works

```
client/src/game.ts       the 3D game: streaming, geometry, people, traffic,
                         transit, interiors, combat, physics, audio
client/src/App.tsx       HUD, panels, address teleport, minimap, city map
client/src/textures.ts   procedural facades, signs and materials
client/src/landmarks.ts  freely licensed photograph fronts, with credits
client/src/transit.ts    MTA subway GTFS extract (routes, stations, shapes)
client/src/buses.ts      MTA bus GTFS extract (345 routes)
client/src/citibike.ts   Citi Bike station extract
client/src/citymap.ts    city-map geography extract
client/src/api.ts        typed action client (types from the server, no codegen)
client/src/ui.tsx        full-screen frame and refresh status line

server/src/index.ts      HTTP: static game, POST /actions, cookies, rate limits
server/src/actions.ts    the city: OpenStreetMap tile pull and transform,
                         geocoding, discoveries, progress, live city
server/src/live.ts       weather, tide, Citi Bike, construction, events, scores
server/src/places.ts     known places at their mapped coordinates
server/src/scheduler.ts  the daily OpenStreetMap re-pull
server/src/runtime.ts    typed actions and refresh bookkeeping
server/src/db.ts         SQLite (WAL), schema bootstrap
server/src/schema.ts     world snapshots, discoveries, progress, refresh state
```

The client and server share one contract: actions are defined once with Zod
request/response schemas in `server/src/actions.ts`, the server validates
both directions, and the client imports the types only. The city is a grid
of 600 m tiles in one meter space anchored at Times Square; the server
pulls, transforms and caches each tile, the client streams tiles in around
the player and drops the far ones, with phone memory budgets deciding how
much city a phone holds at once.

There are no accounts. A random HttpOnly cookie keys each browser's
progress and landmark discoveries, so the public URL is many private games
over one shared, cached city. Clearing cookies starts a new game.

## What changed in the export

The game itself did not. These are the platform substitutions, all of them
in the small files above:

- **Muse action SDK → `server/src/runtime.ts` + `server/src/index.ts`.**
  Same action definitions, same schemas, plain HTTP.
- **Muse database → SQLite on disk** (`bun:sqlite` + Drizzle), same tables.
  One real change: discoveries and progress gained a player key. In the
  single-player Space there was one save; on a public URL a shared save
  would mean any visitor could spend your cash or reset your city, so each
  anonymous browser keeps its own.
- **Platform cron → in-process daily scheduler**, same bounded rotation of
  the oldest stored tiles, same "a failed tile keeps its previous snapshot".
- **Managed weather tool → Open-Meteo** (conditions, temperature, US AQI,
  sunrise/sunset) **plus National Weather Service alerts**. The description
  words are chosen so the game's sky, fog and precipitation read them exactly
  as before.
- **Managed sports tool → ESPN's public scoreboard**, filtered to the New
  York teams. This endpoint is unofficial and key-free; if it ever goes
  away, that section of the info panel simply comes back empty, like every
  other feed.
- **Platform shell → `client/src/ui.tsx`**: a dynamic-viewport full-screen
  frame and the refresh status line. Safe-area padding was already on the
  HUD pieces themselves.
- **A few public-internet guards** the private Space never needed: same-site
  action checks, generous per-IP rate limits (ordinary play never notices
  them; they keep one script from making your server hammer OpenStreetMap),
  and the full-city refresh is scheduler-only once the database has a city —
  the in-game "Re-pull this area" still works for everyone.

What did **not** come across: the Muse Space's database. Its cached tiles
(about 76 MB) and the original player's progress and discoveries stay in the
Space; this deployment starts with an empty database, pulls the city live,
and every browser starts at square one with $80. Nothing personal is in
this repo.

## Being a good citizen

This game stands on other people's free data. The defaults are already
polite — tiles cache forever between daily rotations, refreshes are capped
and serialized, live feeds are cached server-side — and they should stay
that way. If the game ever gets real traffic, read the
OpenStreetMap API usage policy
and the Nominatim usage policy
before raising any limit, consider your own Overpass/Nominatim instance or a
commercial provider, and check Open-Meteo's terms for commercial use.
Attribution for every source is in [DATA-SOURCES.md](DATA-SOURCES.md) and in
the game's info panel; keep both.

## Where it goes next

The foundation was built so the big things are additions, not rewrites:
publishing (this repo), flying planes, expanding beyond New York (widen the
region rows — more tiles, not a new engine), and multiplayer. Multiplayer is
the one that changes the hosting shape: player state is already separable,
but a shared instance of the city wants WebSockets, a real database server
and more than one process. Hundreds of people causing havoc in the same New
York is the dream; it is not this deploy.
