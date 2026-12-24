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
      tier: "desktop", maxTiles: 7, loadRadius: 460, tileBudget: 4800,
      heldCeilingMB: 650, fallbackBytesPerCost: 110_000,
      parsedCacheCap: 12, signCap: 96, aerialGroundCap: 4,
    };
  }
  return {
    tier: input.desktopGloss ? "desktop-gloss" : "desktop",
    maxTiles: 9, loadRadius: 540, tileBudget: 6400,
    heldCeilingMB: input.desktopGloss ? 900 : 750,
    fallbackBytesPerCost: 110_000,
    parsedCacheCap: 12, signCap: 96, aerialGroundCap: 4,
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
