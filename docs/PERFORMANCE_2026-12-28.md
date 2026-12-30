> **Superseded 2026-12-29:** this attempt was reverted-unproven
> under the 5% / 1.5 ms at p95 rule (docs/perf/LOG.md). The pane
> is back on the pushed GitHub head plus instrumentation. This
> file stays as history; the code described here is not in the tree.

# Performance slice — 2026-12-28

Pane-only. No zip, no push. Owner device verdict is the gate.

## Exact line count before this slice (pushed pane copy)

Excluding audits, harness files, databases, dist output, binary assets:

- **146,903 lines of TS/TSX** — TypeScript 140,753 lines / 130 files,
  TSX 6,150 lines / 3 files
- Client: 96,664 lines / 95 files (`game.ts` 57,729; `textures.ts`
  5,839; `App.tsx` 4,991)
- Server: 36,590 lines / 24 files (`overture.ts` 22,851, mostly packed
  extract data; `actions.ts` 3,190)
- Tests: 13,347 lines / 13 files · Tools: 752 lines
- CSS 275 · HTML 43 · SQL 51 · Markdown 12,064 / 113 files ·
  JSON 42,601 (mostly audit worklist) · CSV 2,164
- `client/src/buses.ts` is 41 lines but ~1.8 MB of packed route data.

## What changed

- Corridor-first ground streaming at bike speed and faster
  (`phaseF.ts` helpers, `game.ts` queues/eviction/lookahead).
- Frame-paced tile builds: desktop urgent slice 18→8 ms, scenery
  9→4.5 ms; phone 7→5.5 / 3.5→3 ms; finer generator yields.
- Stale-tile revalidation and minimap fetches defer while driving
  fast (`App.tsx`).
- Weak-device governor floor: severe sustained slowness degrades
  progressively even while streaming; capable hardware unchanged.
- Street-tree planting where the map has no trees (`foliage.ts`),
  Perry Street comparison.
- Renderer auto-detect with persisted override (`phaseH.ts`,
  `App.tsx` Auto/On/Off): WebGPU where offered on any device,
  WebGL otherwise, saved choice never silently switched.
- `package.json` `test`/`check` scripts restored.

No graphics advancement removed. Nothing copied from Bike NYC,
Christmas Walk Manhattan, or Spawn — technique only.

## Verification

- Full suite green: guards 863, accuracy phases 1–5, Tier 1
  batches 3–6, venue formats/sport, friendly (2,889 checks).
- Client typecheck clean. City audit high-severity 0→0,
  low-confidence unchanged 57.3% / 41.5%.
- Audit browser timed out at 180 s on the unmodified baseline and
  on this build alike; driven taxi/landmark/SAY HI/Royal/phone
  smokes and the standalone Render/Fly path are owner-device
  verdict items, listed in DATA-PLAN.md with port notes.
