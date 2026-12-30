// Phase F of the second polish pass: LOD and memory, the pure half.
//
// Owner gate into this phase (2026-12-22): handles good, move on;
// preserve the crowd, hands and heads exactly as approved, phones
// and tablets stay lean, no reloads, stop before Phase G
// (loading/interiors). Nothing here touches characters: the street
// crowd stays the single instanced sculpt-parts path, the player
// and simplePerson keep their skinned bodies, and no number below
// spends or saves a person.
//
// What was already true before Phase F, and stays: four built tiles
// on a phone with a density budget in building-equivalents, half-size
// procedural textures, one tile fetch at a time, sliced builds,
// disposal on unload, aerial massing for desired-but-unbuilt tiles,
// and a quality governor that spends pixels/grade/shadows/radius
// before crowd density. Phase F closes the three gaps the plan
// named and the code admitted:
//
//   1. Byte-level ceilings. Tile cost was a proxy (building-
//      equivalents); the GPU bill is bytes. Held tiles plus aerial
//      massing are now measured in distinct texture + geometry
//      bytes at install/unload, and a far tile whose projected
//      bytes would cross the tier ceiling waits as massing instead
//      of building — near ground always builds, exactly as the
//      density budget already ruled. The ceiling is a guardrail
//      above the shipped lean numbers, not a new look: it binds
//      only where the proxy undercounted (dense Brooklyn, photo
//      fronts, a full storefront atlas on every tile).
//   2. Memory-pressure fallback. The pressure stamp was classified
//      (bench.ts) but no budget read it: a squeezed device came
//      back at full weight. Now a fresh stamp — or a previous
//      session that died without a clean exit, the iOS jetsam
//      reload that never fires pagehide — starts lean-reduced:
//      shorter load radius, smaller density budget, lower byte
//      ceiling, fewer parsed tiles and sign pills held. The tile
//      cap stays four: a corner's ground is not negotiable. Two
//      clean weeks expire the stamp, so one bad afternoon does not
//      shrink the city forever.
//   3. Far LOD draw culling. A built tile whose nearest point is
//      past the fog's far edge is fully hazed yet still submitted
//      every frame (desktop holds tiles 360 m past its load radius
//      while street fog ends 230 m past it). Such tiles stop
//      drawing until the fog or the player brings them back; the
//      margin keeps the toggle inside the haze, so nothing pops.
//      Collision, routes and gameplay never read visibility.
//
// Workers were in the plan's Phase F line and are deliberately not
// shipped: the only big main-thread parse is a tile payload, and
// moving it to a worker copies the payload string in and the parsed
// city back out — peak memory rises on exactly the devices the
// no-reload rule protects, inside a single-file bundle whose worker
// would be a Blob URL. One fetch at a time on a phone already
// bounds the parse; the bench held-bytes numbers are the evidence
// any future worker proposal must beat.
//
// Nothing here imports three.js or touches the DOM, so the guards
// hold every number offline.

const clamp = (v: number, lo: number, hi: number) =>
  Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo;

// --- the memory plan ----------------------------------------------------------

export type MemoryTier =
  | "lean-reduced" | "lean" | "desktop" | "desktop-gloss" | "software";

export interface MemoryPlan {
  tier: MemoryTier;
  /** Built tiles held at once. Four on every compact tier: a
   * four-way corner's ground, never traded for memory. */
  maxTiles: number;
  /** Streamer reach in metres. Lean is the shipped 275; lean-reduced
   * comes back shorter, scenery yielding before ground does. */
  loadRadius: number;
  /** Density budget in building-equivalents (game.ts tileCost).
   * Lean is the shipped 2,350 the mobile gate passed with. */
  tileBudget: number;
  /** Combined held texture+geometry ceiling for built tiles plus
   * aerial massing, in MiB. A guardrail above the shipped city,
   * measured in real bytes; far tiles wait as massing past it. */
  heldCeilingMB: number;
  /** Fallback projected bytes per building-equivalent before any
   * tile has been measured this session. Desktop textures are
   * drawn at four times the compact texels, hence the step. */
  fallbackBytesPerCost: number;
  /** Parsed (unbuilt) tiles the streamer cache may hold. */
  parsedCacheCap: number;
  /** Place-name sign pills kept in GPU memory. */
  signCap: number;
  /** Ground aerial-massings standing at once (desired, unbuilt). */
  aerialGroundCap: number;
}

/** The budgets in force, by tier. Every lean/desktop number is the
 * shipped one; Phase F adds the byte ceiling beside them and gives
 * lean-reduced — until now only a classification — real, lighter
 * numbers to come back with. */
export function memoryPlan(input: {
  phone: boolean;
  coarse: boolean;
  lowPower: boolean;
  leanReduced: boolean;
  desktopGloss: boolean;
}): MemoryPlan {
  if (input.lowPower) {
    return {
      tier: "software", maxTiles: 4, loadRadius: 275, tileBudget: 2350,
      heldCeilingMB: 205, fallbackBytesPerCost: 42_000,
      parsedCacheCap: 3, signCap: 26, aerialGroundCap: 4,
    };
  }
  if (input.phone && input.leanReduced) {
    return {
      tier: "lean-reduced", maxTiles: 4, loadRadius: 240, tileBudget: 1750,
      heldCeilingMB: 160, fallbackBytesPerCost: 42_000,
      parsedCacheCap: 2, signCap: 20, aerialGroundCap: 3,
    };
  }
  if (input.phone) {
    return {
      // Held bytes count texture+geometry only; JS objects,
      // canvases, framebuffers and the composite live outside the
      // measure, and the Home Screen reloads of 2026-12-23
      // (Times Square <-> Chinatown, WebGPU on and off) say the
      // old 240 ceiling left iOS too little of the rest. 205
      // keeps four tiles and the 275 m reach; far scenery waits.
      tier: "lean", maxTiles: 4, loadRadius: 275, tileBudget: 2350,
      heldCeilingMB: 205, fallbackBytesPerCost: 42_000,
      parsedCacheCap: 3, signCap: 26, aerialGroundCap: 4,
    };
  }
  if (input.coarse) {
    return {
      // Resident corridor (2026-12-29 measured pass): a large
      // held world with no per-block unload is the technique;
      // coarse/tablet scales it down, phone numbers never move.
      tier: "desktop", maxTiles: 9, loadRadius: 540, tileBudget: 5600,
      heldCeilingMB: 850, fallbackBytesPerCost: 110_000,
      parsedCacheCap: 16, signCap: 96, aerialGroundCap: 6,
    };
  }
  return {
    // Resident world toward the measured ~1.6 GB total: held
    // texture+geometry ceiling 1.25 GB on gloss (framebuffers,
    // JS and the composite live outside this measure), twelve
    // detailed tiles and a deeper parsed corridor so driving
    // ahead meets built ground, not a loading edge.
    tier: input.desktopGloss ? "desktop-gloss" : "desktop",
    maxTiles: 12, loadRadius: 620, tileBudget: 7600,
    heldCeilingMB: input.desktopGloss ? 1250 : 1000,
    fallbackBytesPerCost: 110_000,
    parsedCacheCap: 20, signCap: 96, aerialGroundCap: 6,
  };
}

// --- memory-pressure fallback ---------------------------------------------------

/** How long a pressure stamp keeps the device lean-reduced. Long
 * enough that a reload loop stays lighter until it stops, short
 * enough that one squeezed afternoon is not a life sentence. */
export const PRESSURE_STAMP_TTL_MS = 14 * 24 * 60 * 60 * 1000;

/** Whether a stored pressure stamp still binds. A stamp from the
 * future (clock moved) binds: err toward the lighter city. */
export function pressureStampFresh(
  stampMs: number | null, nowMs: number,
): boolean {
  if (stampMs == null || !Number.isFinite(stampMs) || stampMs <= 0) return false;
  if (!Number.isFinite(nowMs)) return true;
  return nowMs - stampMs < PRESSURE_STAMP_TTL_MS;
}

/** Whether the previous session died instead of leaving. The game
 * records its session start in sessionStorage (which survives a
 * same-tab reload and dies with the tab) and a clean-exit time in
 * localStorage on pagehide/dispose. A refresh writes the clean
 * exit, so it never counts; an iOS memory kill writes nothing, so
 * the next load sees a recent heartbeat with no clean exit after
 * it. That is the reload the stamp alone could never catch,
 * because the kill is what prevented the stamp. */
export const SESSION_DEATH_WINDOW_MS = 10 * 60 * 1000;

export function previousSessionDied(input: {
  /** Last heartbeat of the previous session (its start, refreshed
   * while it lived): a long session killed an hour in still
   * heartbeated seconds before the kill. */
  sessionStartMs: number | null;
  cleanExitMs: number | null;
  nowMs: number;
}): boolean {
  const start = input.sessionStartMs;
  if (start == null || !Number.isFinite(start) || start <= 0) return false;
  // Only a recent heartbeat with no clean exit after it is a death.
  // An old one is archaeology — a pane closed without pagehide and
  // reopened tomorrow must not shrink the city for a fortnight;
  // missing a background kill is the status quo, a false positive
  // is a regression the owner can see.
  if (Number.isFinite(input.nowMs) &&
      input.nowMs - start >= SESSION_DEATH_WINDOW_MS) return false;
  const clean = input.cleanExitMs;
  return clean == null || !Number.isFinite(clean) || clean < start;
}

// --- byte accounting --------------------------------------------------------------

/** GPU bytes for one RGBA8 texture, mipmaps adding a third. The
 * same arithmetic bench.ts textureBytes has always reported; kept
 * here so the ceiling and the bench can never disagree. */
export function textureGpuBytes(
  width: number, height: number, mipmaps: boolean,
): number {
  const w = Math.max(0, Math.floor(width));
  const h = Math.max(0, Math.floor(height));
  if (!Number.isFinite(w) || !Number.isFinite(h)) return 0;
  const base = w * h * 4;
  return mipmaps ? Math.ceil(base * (4 / 3)) : base;
}

/** Projected held bytes for a tile not yet built, from its density
 * cost. Once tiles are measured this session the projection uses
 * the measured bytes-per-cost of the held city (this neighborhood's
 * real price), bounded so one freak tile cannot poison it; before
 * that, the tier fallback. A replacement of a held tile projects
 * zero net: the old copy leaves as the new one installs. */
export function estimateTileBytes(input: {
  cost: number;
  heldBytes: number;
  heldCost: number;
  fallbackBytesPerCost: number;
  replacement: boolean;
}): number {
  if (input.replacement) return 0;
  const cost = clamp(input.cost, 0, 100_000);
  const fallback = clamp(input.fallbackBytesPerCost, 1_000, 1_000_000);
  let perCost = fallback;
  if (input.heldCost > 200 && input.heldBytes > 0) {
    perCost = clamp(input.heldBytes / input.heldCost,
      fallback * 0.4, fallback * 2.5);
  }
  return Math.round(cost * perCost);
}

/** Whether a far tile must wait as massing because its projected
 * bytes cross the ceiling. Near ground (the density budget's own
 * 70 m rule) always builds: a byte ceiling that took the street
 * from under the player would trade a reload risk for a hole.
 * The first tile of a session always builds too — an empty city
 * is not a memory strategy. */
export function byteCeilingBlocks(input: {
  heldBytes: number;
  projectedBytes: number;
  ceilingMB: number;
  distanceM: number;
  heldTiles: number;
  replacement: boolean;
}): boolean {
  if (input.replacement || input.heldTiles === 0) return false;
  if (!Number.isFinite(input.distanceM) || input.distanceM <= 70) return false;
  const ceiling = clamp(input.ceilingMB, 1, 100_000) * 1_048_576;
  return input.heldBytes + input.projectedBytes > ceiling;
}

/** One governor/heap-pressure cut to the byte ceiling: 15% off,
 * floored at the lean-reduced ceiling so repeated cuts converge
 * on the lighter city instead of shrinking without bound. */
export function cutByteCeiling(ceilingMB: number, floorMB: number): number {
  const floor = clamp(floorMB, 1, 100_000);
  return Math.max(floor, Math.round(clamp(ceilingMB, floor, 100_000) * 0.85));
}

// --- far LOD draw culling -----------------------------------------------------------

/** Margin past the fog's far edge before a built tile stops
 * drawing. The camera sits metres behind the player and the fog
 * is priced from the camera, so the toggle must sit deeper than
 * full haze by more than the camera offset — then a tile appears
 * and disappears only inside fog that already hides it. */
export const FAR_TILE_FOG_MARGIN_M = 60;

/** Towers taller than this keep their tile drawing past the fog
 * anchor: Phase A's height fog clears with altitude, so a skyline
 * top is honestly visible where its street is fully hazed, and
 * culling it would take the skyline out of the bridge view. */
export const FAR_TILE_SKYLINE_M = 90;

/** Whether a built tile (or its aerial massing) is worth drawing:
 * its nearest point inside the fog's reach plus the margin, or a
 * skyline tile whose tops the height fog still shows. A
 * non-finite distance or fog draws — culling on bad arithmetic
 * would blank the city, the one failure worse than a wasted draw. */
export function farTileDrawn(input: {
  rectDistanceM: number;
  fogFarM: number;
  tallestM?: number;
}): boolean {
  if (Number.isFinite(input.tallestM) &&
      (input.tallestM as number) > FAR_TILE_SKYLINE_M) return true;
  if (!Number.isFinite(input.rectDistanceM) ||
      !Number.isFinite(input.fogFarM) || input.fogFarM <= 0) return true;
  return input.rectDistanceM <= input.fogFarM + FAR_TILE_FOG_MARGIN_M;
}

// --- hard held-city cap (2026-12-26 phone reload route) ---------------------
//
// The density budget and byte ceiling above only ever refused FAR
// scenery: near ground (<=70 m) always built, and eviction protected
// everything within 70 m plus the tile underfoot. On the owner's
// deterministic Times Square -> Royal Seafood (Chinatown) phone
// route that exemption swallowed the budget whole — simulating the
// shipped streamer rules over the stored tiles' real costs, the
// held city peaked at 6,819 building-equivalents against the 2,350
// lean budget (3.9x the 1,750 lean-reduced budget a died session
// returns with), four dense tiles held at one corner, none of them
// evictable. The Royal Seafood tile plus its predecessor alone
// peaked at 6,219. No budget number could bind while the exemption
// stood, which is why three reloads in a row survived every
// earlier budget cut.
//
// The hard cap keeps the promise that matters — the tile underfoot
// and the ground within a few steps are never taken — and lets
// scenery yield before a near tile builds on top of an already
// over-budget city. Evicted tiles stand as aerial massing (their
// parsed copy is kept for it) and may not rebuild until they fit
// without evicting protected ground, or the player is nearly on
// them: evict/rebuild thrash at a corner would spend the same
// memory in churn that the cap just saved.

/** Held cost may exceed the density budget by this factor for
 * near ground, and no more: 1.35x lean is ~3,170, under half the
 * simulated 6,819 corner peak, while still holding the underfoot
 * tile plus a dense neighbor. */
export const HARD_HELD_COST_FACTOR = 1.35;
/** Held bytes may exceed the ceiling by this factor for near
 * ground, and no more. Bytes are the real bill, so the slack is
 * tighter than the cost proxy's. */
export const HARD_HELD_BYTE_FACTOR = 1.15;
/** Ground this close is never hard-evicted: the deck, ramp or
 * sidewalk surface beside the player lives here. The old 70 m
 * protection is what let four dense tiles accumulate. */
export const HARD_EVICT_PROTECT_M = 18;
/** A budget-evicted tile may rebuild when the player is this
 * close even if it does not fit: massing has no collision, and
 * ground about to be stood on outranks the cap. */
export const BUDGET_EVICT_REBUILD_M = 25;

export interface HeldTileRef {
  key: string;
  cost: number;
  /** Rect distance from the player to the tile bounds, metres. */
  distM: number;
  underfoot: boolean;
}

/** Whether held + incoming cost crosses the hard cap. */
export function hardCostCapExceeded(input: {
  heldCost: number;
  incomingCost: number;
  budget: number;
}): boolean {
  const budget = clamp(input.budget, 1, 1_000_000);
  return input.heldCost + Math.max(0, input.incomingCost) >
    budget * HARD_HELD_COST_FACTOR;
}

/** Whether held + projected bytes cross the hard byte cap. */
export function hardByteCapExceeded(input: {
  heldBytes: number;
  projectedBytes: number;
  ceilingMB: number;
}): boolean {
  const ceiling = clamp(input.ceilingMB, 1, 100_000) * 1_048_576;
  return input.heldBytes + Math.max(0, input.projectedBytes) >
    ceiling * HARD_HELD_BYTE_FACTOR;
}

/** Hard-eviction candidates, farthest first: never the tile
 * underfoot, never ground within the protection radius, never a
 * non-finite distance (bad arithmetic must not blank the city). */
export function hardEvictionOrder(
  held: readonly HeldTileRef[],
  protectM: number = HARD_EVICT_PROTECT_M,
): string[] {
  return held
    .filter((t) => !t.underfoot && Number.isFinite(t.distM) &&
      t.distM > protectM)
    .sort((a, b) => b.distM - a.distM)
    .map((t) => t.key);
}

/** Anti-thrash: a tile the hard cap evicted rebuilds only when it
 * fits the soft budget outright, or the player is nearly on it
 * and it fits the hard cap without evicting protected ground, or
 * it is the ground underfoot. Simulated over the reload route's
 * real tile costs, the looser "nearly on it always rebuilds" rule
 * rebuilt evicted corner tiles over a hundred times in one walk;
 * this rule keeps the same peak with a handful of rebuilds. */
export function budgetEvictedMayRebuild(input: {
  distM: number;
  underfoot: boolean;
  heldCost: number;
  cost: number;
  budget: number;
}): boolean {
  if (input.underfoot) return true;
  const budget = clamp(input.budget, 1, 1_000_000);
  if (input.heldCost + Math.max(0, input.cost) <= budget) return true;
  if (!Number.isFinite(input.distM) ||
      input.distM > BUDGET_EVICT_REBUILD_M) return false;
  return !hardCostCapExceeded({
    heldCost: input.heldCost,
    incomingCost: input.cost,
    budget: input.budget,
  });
}

/** Memory pressure iOS can actually report: the held city itself.
 * performance.memory does not exist on iOS, and the frame-quality
 * timer only accumulates while nothing streams, so on the reload
 * route the governor could shed pixels but never city. Held cost
 * at 1.6x budget or held bytes past the hard byte cap is the
 * squeeze, measured with numbers the game already keeps. */
export function heldCityPressure(input: {
  heldBytes: number;
  ceilingMB: number;
  heldCost: number;
  budget: number;
}): boolean {
  const budget = clamp(input.budget, 1, 1_000_000);
  if (input.heldCost > budget * 1.6) return true;
  return hardByteCapExceeded({
    heldBytes: input.heldBytes, projectedBytes: 0,
    ceilingMB: input.ceilingMB,
  });
}

// --- teleport arrival recovery (2026-12-26 owner retest) -------------------
//
// The reload fix worked — Times Square -> Royal Seafood no longer
// reloads — but teleports then sometimes took much longer for the
// map and streets to load in. Three of its own mechanisms stacked:
//
// 1. The held-city pressure governor cut PHONE_TILE_BUDGET 15%
//    every 5 s while a dense corner stayed over pressure, down to
//    the 1,500 floor, and nothing ever raised it again. One dense
//    arrival (held cost past 1.6x budget is normal beside a
//    2,900-cost tile) walked the budget to the floor in ~15 s;
//    every later teleport then streamed against a hard cap of
//    1,500 x 1.35, so neighbour streets stood as massing until
//    the player was nearly on them. The cut is a squeeze answer,
//    not a session sentence: it recovers toward the plan budget
//    once pressure has been gone a while. The byte ceiling — the
//    real bill — does not recover here; it stays the guardrail.
// 2. The minimap parse gate waited for streaming to reach zero.
//    After a teleport the streamer is busy for as long as the
//    neighbours take, and map tiles outside the streamer's reach
//    never fetched at all, so the map stayed dark long after
//    arrival. One parse at a time is the memory rule that
//    matters; the map may fetch whenever no fetch is in flight,
//    indoors/panel/teleport holds unchanged.
// 3. Aerial massing shed on teleport/interior entry, then rebuilt
//    one stand-in per 0.3 s streamer tick, and neighbour detail
//    built in 7 ms frame slices. Arrival is the one moment the
//    player is standing still watching streets appear: ground
//    stand-ins build together and urgent slices widen briefly.
//    Memory is unchanged — same tiles, same caps, sooner.

/** One recovery step for a governor-cut density budget: 15%
 * back toward the plan budget, never past it, always progress. */
export function recoverTileBudget(current: number, home: number): number {
  const cap = clamp(home, 1, 1_000_000);
  const now = clamp(current, 1, cap);
  if (now >= cap) return cap;
  return Math.min(cap, Math.max(now + 1, Math.ceil(now / 0.85)));
}

/** How long after a teleport arrival the arrival boost lasts:
 * stand-ins together, wider urgent build slices. */
export const ARRIVAL_BOOST_MS = 6_000;

/** Whether the minimap may fetch its next missing tile. The
 * one-parse-at-a-time rule (fetchInFlight) is the memory bound;
 * streamer activity alone no longer darkens the map. */
export function minimapFetchAllowed(input: {
  compact: boolean;
  fetchInFlight: boolean;
  enclosed: boolean;
  uiHold: boolean;
  traveling: boolean;
}): boolean {
  if (!input.compact) return true;
  return !input.fetchInFlight && !input.enclosed &&
    !input.uiHold && !input.traveling;
}

/** Frame slice for a tile build. Arrival boost widens urgent
 * ground briefly — the player just teleported and is watching
 * streets appear — without holding one byte more city. The
 * neighbour just past the 200 m urgent line is part of that
 * same watched arrival: at the scenery slice (3.5 ms, 1.5
 * strained) it built at a quarter of the urgent rate while
 * standing in plain sight, so arrival lends it the ordinary
 * urgent slice and no more. */
export function tileBuildSliceMs(input: {
  phoneOrLowPower: boolean;
  urgent: boolean;
  strained: boolean;
  arrivalBoost: boolean;
}): number {
  if (!input.phoneOrLowPower) return input.urgent ? 18 : 9;
  if (input.arrivalBoost && input.urgent) {
    return input.strained ? 9 : 12;
  }
  if (input.arrivalBoost) return input.strained ? 3.5 : 7;
  return input.strained
    ? (input.urgent ? 6 : 1.5)
    : input.urgent ? 7 : 3.5;
}

// --- enter/exit resident exterior (2026-12-26 owner retest) ----------------
//
// Teleport to the Upper West Side, streets populate, enter Copy
// Experts, exit — streets not fully loaded and populate again.
// The shed that caused it was deliberate and total: on a phone,
// entering any enclosed space (shop, landmark, office, home,
// station, train) kept exactly ONE built tile, unloaded the
// rest, deleted their parsed copies, removed every aerial
// massing stand-in, cleared both streamer queues and disposed
// every name pill; exit then held streaming another 950 ms
// with no arrival boost. The reload peak that shed answered
// (interior meshes on top of four dense tiles) is real, but a
// fixed one-tile keep ignored the budgets the streamer already
// enforces: a neighborhood that fits the soft density budget
// and byte ceiling is the city the phone was already holding
// safely on the street, with the hard cap's 1.35x/1.15x slack
// still unspent as the room's headroom.
//
// So the exterior around a venue stays resident while it fits
// those soft ceilings, nearest first, as a prefix: a nearer
// tile that does not fit sheds (to parsed copy + massing, the
// restore path below) and no farther smaller tile is kept in
// its place, because a hole beside the door is worse than
// scenery waiting. The nearest tile always stays, however
// dense — the ground under the door is never negotiable, and
// a Royal Seafood-scale tile alone over budget keeps exactly
// the one-tile shed that route was verified with. Tiles the
// plan sheds keep their parsed copy (bounded by the parsed
// cache cap) and their massing, queues for the neighborhood
// survive the visit, and exit gets the teleport arrival boost
// — massing together, wider urgent slices — so shed scenery
// restores from held state instead of refetching and
// reparsing. Anti-thrash marks are untouched: a tile the hard
// cap evicted still rebuilds only under its rule, and the
// hard cap still sheds on the first tick out if the restored
// city truly overruns. Graphics and caps unchanged.

/** How long streaming waits after an enclosed exit before
 * detail builds resume: the room's buffers get the same
 * reclaim frame the door gave the shed on entry (deferInterior),
 * not the old 950 ms during which resident streets were
 * already back but shed ones could not even re-mass. */
export const ENCLOSED_EXIT_HOLD_MS = 260;

/** Name pills kept through an enclosed visit: the ones the
 * street was showing (phone refreshSigns shows at most eight
 * within 58 m), so exit does not repaint the block's names.
 * The rest of the sign cache is still disposed at the door. */
export const ENCLOSED_SIGN_KEEP = 8;

export interface ResidentTileRef {
  key: string;
  cost: number;
  /** Measured held bytes attributed to this tile. */
  bytes: number;
  /** Rect distance from the door to the tile bounds, metres. */
  distM: number;
}

/** Which built tiles stay resident through an enclosed visit,
 * nearest first. The nearest always stays; each next stays
 * only while the cumulative cost fits the soft density budget
 * and the cumulative bytes (plus baseBytes — kept aerial
 * massing) fit the soft byte ceiling. The first tile that
 * does not fit ends the prefix: it and everything farther
 * shed to parsed copy + massing. Bad arithmetic sheds: a
 * non-finite cost, bytes or distance never keeps a tile past
 * the nearest, because resident-on-a-guess is how the room
 * peak comes back. */
export function enclosedResidentKeep(input: {
  tiles: readonly ResidentTileRef[];
  budget: number;
  ceilingMB: number;
  baseBytes?: number;
}): string[] {
  const sorted = [...input.tiles].sort((a, b) =>
    (Number.isFinite(a.distM) ? a.distM : Infinity) -
    (Number.isFinite(b.distM) ? b.distM : Infinity));
  const budget = clamp(input.budget, 1, 1_000_000);
  const ceiling = clamp(input.ceilingMB, 1, 100_000) * 1_048_576;
  const keep: string[] = [];
  let cost = 0;
  let bytes = Math.max(0, input.baseBytes ?? 0);
  for (const tile of sorted) {
    if (keep.length === 0) {
      keep.push(tile.key);
      cost += Number.isFinite(tile.cost) ? Math.max(0, tile.cost) : 0;
      bytes += Number.isFinite(tile.bytes) ? Math.max(0, tile.bytes) : 0;
      continue;
    }
    if (!Number.isFinite(tile.distM) ||
        !Number.isFinite(tile.cost) || !Number.isFinite(tile.bytes)) break;
    const nextCost = cost + Math.max(0, tile.cost);
    const nextBytes = bytes + Math.max(0, tile.bytes);
    if (nextCost > budget || nextBytes > ceiling) break;
    keep.push(tile.key);
    cost = nextCost;
    bytes = nextBytes;
  }
  return keep;
}

// --- teleport arrival pipeline (2026-12-26 pre-zip investigation) ----------
//
// Owner, on the phone before cutting the zip: streets around a
// teleport landing build slower than in earlier pane builds, and
// the minimap (upper right) shows empty spots; maybe network.
// Measured against the stored city (871 tiles) and a live pull
// probe, the slow stage was neither the wire nor the build
// slices: it was recipe migration. TILE_VERSION reached 28
// during the accuracy arc, and only 60 of 871 stored tiles were
// v28; every other tile's first approach since the bump was a
// blocking live re-pull (OSM + PLUTO + SLA/DCWP + Commons/FISP/
// lot data) measured at 4.4-10.9 s per tile, against 14 ms for
// a stored current tile (0 ms from the RAM cache). The phone
// streamer fetches one tile at a time, so a stale neighbourhood
// arrived as destination pull + three serial neighbour pulls:
// streets and minimap populated over tens of seconds, then —
// once visited and migrated — felt fine again, which is why a
// later pane/Render/Fly comparison looked ok. Render/Fly still
// run the pre-arc recipe against their own stored tiles, so
// they never paid it; the zip would have shipped the storm to
// every live player on first approach to each neighbourhood.
//
// The fix is stale-while-revalidate for scenery, never for the
// ground the player lands on: the teleport destination (and
// spawn) still waits for the current recipe, so identity at
// arrival is exact; neighbour streets and minimap tiles serve
// the stored copy at once (a floor version, below) while the
// server re-pulls in the background, and the client swaps the
// current tile in through the replacement path when it lands.
// Secondary findings, same slice: the governor's recovery gate
// measured pressure against the CUT budget, so a dense corner
// that walked the budget to the 1,500 floor could never recover
// while held cost stayed over 1.6x the floor, and the byte
// ceiling never recovered at all (160 MB blocks far tiles the
// 205 plan ceiling admits); every held-city cut also refreshed
// the 14-day memory-pressure stamp, so one dense arrival made
// later sessions lean-reduced. Recovery now measures against
// the plan (home) numbers — it only ever returns to the plan
// the reload route was verified at — the ceiling recovers with
// the budget, and a held-city cut no longer stamps: the hard
// cap already shed the scenery, a dense corner is not a died
// session. The minimap poll (1.8 s, gated on any fetch in
// flight) could leave a map-only tile dark for several seconds
// behind streamer fetches; it now re-checks on fetch completion
// and its retention never evicts a span tile for a lookahead
// tile, which was the empty spot that refilled and re-emptied.

/** How a tile fetch may answer. "current": the ground the
 * player lands on — held/device copies answer only at the
 * session recipe, the server re-pulls a stale tile before
 * answering. "stale-ok": neighbour streets and the minimap —
 * a stored copy at or past the floor version stands at once
 * while the current recipe re-pulls behind it and swaps in.
 * "force": a replacement copy regardless of what is held
 * (manual re-pull, stale-tile revalidation). */
export type TileFetchMode = "stale-ok" | "current" | "force";

/** Oldest recipe a stored tile may serve scenery from while it
 * revalidates. v25 carries named-building enterable places,
 * whole opening hours, FISP and lot records; what it lacks is
 * the v26 venue-identity evidence, which the name/kind/chain
 * identity rules cover for the minutes — seconds, measured —
 * until the swap. Older tiles still block on the re-pull, as
 * they always have. The server keeps the same floor. */
export const STALE_SERVE_MIN_VERSION = 25;

/** Whether a parsed tile is scenery from an older recipe that
 * must revalidate toward the session version. */
export function tileNeedsRevalidation(
  tileVersion: number | undefined, sessionVersion: number | undefined,
): boolean {
  return typeof tileVersion === "number" &&
    typeof sessionVersion === "number" &&
    tileVersion >= STALE_SERVE_MIN_VERSION &&
    tileVersion < sessionVersion;
}

/** Concurrent tile fetches. One large parse at a time is the
 * phone memory rule while walking; at a teleport arrival the
 * neighbours are independent network waits (a first-pull
 * neighbourhood measured 4.4-10.9 s a tile), so arrival lends
 * a second lane and the parses still land one at a time on the
 * main thread, bounded by the same desired-tile cap. Desktop
 * and the super-speed corridor keep their shipped lanes. */
export function tileFetchConcurrency(input: {
  phone: boolean;
  superFly: boolean;
  arrivalBoost: boolean;
  speedMps?: number;
  /** The head of the fetch queue is ground the body is on or
   * about to enter, and every lane is busy with scenery: one
   * extra lane so urgent ground never waits behind a corridor
   * prefetch it cannot preempt (2026-12-29 void pass). The
   * extra lane closes as soon as the urgent tile is in
   * flight; parses still land one promise at a time. */
  urgentWaiting?: boolean;
}): number {
  const extra = input.urgentWaiting ? 1 : 0;
  if (!input.phone) return (input.superFly ? 4 : 3) + extra;
  // Deep pass: a phone driving fast gets the second lane too.
  // One fetch at a time meant the tile ahead waited on the
  // tile beside, at 69 mph, while proxy street stretched on.
  // Parses still land one promise at a time; the lane overlaps
  // network/server waits, which is where the time was.
  return (input.arrivalBoost || (input.speedMps ?? 0) > 12 ? 2 : 1) + extra;
}

/** Minimap retention order for the shell's parsed-tile memory:
 * tiles the map span currently shows first (nearest first),
 * then the tile that just arrived, then the rest by distance.
 * The just-arrived tile used to rank first unconditionally, so
 * a streamer lookahead tile outside the span evicted the far
 * span tile from a four-tile phone memory — the empty spot in
 * the corner of the map — and the minimap's refetch evicted
 * the lookahead tile in turn. A teleport destination outside
 * the old span ranks after the shown tiles and may drop from
 * shell memory; the game holds its parsed copy, and the map
 * re-asks on arrival, answered from the device/server store. */
export function minimapRetentionOrder<T extends {
  dist: number; inSpan: boolean; justArrived: boolean;
}>(tiles: readonly T[]): T[] {
  return [...tiles].sort((a, b) =>
    Number(b.inSpan) - Number(a.inSpan) ||
    Number(b.justArrived) - Number(a.justArrived) ||
    a.dist - b.dist);
}
