// One view budget for being high over the city.
//
// The first flight build opened the fog linearly with altitude
// (LOAD_RADIUS + 190 + y * 1.9) and changed nothing else. At a scenic
// 600 m that put full fog at about 1,870 m on a desktop, while the
// camera far plane still cut at 1,250 m and the sky sphere still stood
// at 1,100 m — so distant towers were sliced mid-tile by the far plane
// or swallowed by the sky long before the fog could hide them, and the
// slice moved with the plane. That is the flicker in the 2026-12-18
// flight screenshots, on top of whole 600 m tiles installing at only
// half fog and a shadow box centred on the plane instead of the ground.
//
// Fog is therefore budgeted in horizontal metres — how much city is
// clear, how much is fully hazed — and converted to camera distance at
// the current altitude, so the ground directly below is never fogged
// and a tile installs deep in the haze at every height. The far plane
// and the sky sphere move out with the fog, in that order, and the near
// plane spends the altitude on depth precision: nothing is near a
// plane at 300 m except the plane.

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** The tram cabin's near plane. The bus keeps 0.12 m — its walls are
 * that close — but the cabin camera is clamped at least 0.31 m from
 * the glass and 0.48 m from the ends, so the crossing can afford
 * roughly double the depth precision on the river and streets below. */
export const TRAM_NEAR = 0.25;

export interface FlightViewBudget {
  fogNear: number;
  fogFar: number;
  near: number;
  far: number;
  /** Scale for the 1,100 m sky sphere (and the stars inside it), so the
   * sky is always behind the fog and always inside the far plane. */
  skyScale: number;
}

export function flightViewBudget(
  loadRadius: number,
  altitude: number,
  cameraDistance: number,
): FlightViewBudget {
  // Max(1250, NaN) is NaN, and a NaN far plane (or fog distance) is a NaN
  // projection matrix: a black canvas with nothing to recover it. These
  // three come from the flight state, the quality step and the zoom, so
  // one non-finite value is held to a sane default instead.
  if (!Number.isFinite(loadRadius)) loadRadius = 600;
  if (!Number.isFinite(cameraDistance)) cameraDistance = 12;
  const alt = Number.isFinite(altitude) ? Math.max(0, altitude) : 0;
  const lift = clamp(alt / 220, 0, 1);
  // Horizontal metres: clear city, then haze, then nothing. Full fog
  // sits just past what the streamer can actually hold built (the load
  // radius plus a tile's worth of lookahead), never at a distance the
  // tile cap cannot furnish. A degraded load radius brings the haze in
  // with it, so quality steps never expose the edge of the world.
  const clearH = 170 + (Math.max(180, loadRadius - 150) - 170) * lift;
  const fullH = loadRadius + 190 + 250 * lift;
  const fogNear = Math.hypot(alt, clearH);
  const fogFar = Math.hypot(alt, fullH);
  // Quantized, so a climb never pumps the projection a frame at a time.
  const far = Math.max(1250, Math.ceil((fogFar + 360) / 50) * 50);
  const skyScale = Math.max(1, (fogFar + 170) / 1100);
  // On the runway this is exactly the street's near plane. With height
  // it grows toward a fifth of the camera distance — the wing and tail
  // stay metres outside it at every zoom — roughly tripling depth
  // precision on the ground stack and tower walls below.
  const streetNear = Math.round(clamp(cameraDistance * 0.32, 0.35, 1.6) * 10) / 10;
  // The floor is the street's, not the plane's: free-fly zooms to a
  // close third-person (3.2 m) at altitude, and a 2.2 m near plane
  // sliced the prone body it was framing. Plane and canopy never
  // come closer than 10 m, where 0.22 of the distance already
  // clears the old floor, so their budget is unchanged.
  const highNear = clamp(cameraDistance * 0.22, 0.35, 5);
  const near = Math.round(
    (streetNear + (highNear - streetNear) * clamp(alt / 140, 0, 1)) * 10,
  ) / 10;
  return { fogNear, fogFar, near, far, skyScale };
}

export interface AltitudeShadowBudget {
  /** Half the shadow box, metres. */
  half: number;
  far: number;
  normalBias: number;
  /** How far the player may travel before the static map re-renders. */
  moveAt: number;
  snap: number;
}

/** The street shadow box is 180 m across, re-rendered every 8 m, and
 * centred on the player's height. Carried into the sky unchanged, its
 * far plane sat right at the ground in a December afternoon (shadows
 * flickering in and out with altitude), its edge was a visible patch
 * under the plane, and at 50 m/s it re-rendered six times a second.
 * At altitude the box widens over the ground, its far plane and normal
 * bias follow the texel size, and it only re-renders after real travel
 * — a tile install still dirties it at once. Altitude 0 is the street
 * budget exactly. */
export function altitudeShadowBudget(altitude: number, compact: boolean): AltitudeShadowBudget {
  const alt = Math.max(0, altitude);
  // Street box 136 m across, not 180: at the phone's 640 map the
  // old texel was ~28 cm and its acne striped walls and streets
  // at dusk (2026-12-25 retest). A tighter box and a deeper
  // normal bias trade shadow reach nobody reads for clean faces.
  const half = Math.round((68 + clamp(alt - 35, 0, 320) * (compact ? 0.34 : 0.48)) / 10) * 10;
  return {
    half,
    far: 520 + (half - 68) * 1.7,
    normalBias: Math.min(1.6, 0.85 * half / 68),
    moveAt: compact ? 36 : 8 + clamp(alt - 35, 0, 300) * 0.18,
    snap: alt > 120 ? 16 : 8,
  };
}

/** Dense Manhattan is where the full-tile budget runs out first: the
 * Sullivan/Washington Square tile alone measures about 2,940 of a
 * desktop's 6,400, so a plane over Greene Street can hold roughly three
 * such tiles while six more sit fetched, queued or budget-blocked
 * (2026-12-18 screenshot: "Streaming... 6 to go", missing city ahead,
 * flicker "pretty intense over manhattan"). Raising the full-detail
 * budget would trade that flicker for the tab deaths the budget exists
 * to prevent. Instead a desired tile whose real data has arrived but
 * whose full streets have not stands as aerial massing — its mapped
 * footprints, roofs, streets, parks and land in a handful of merged
 * geometries — until the full tile installs in the same frame. */
export const AERIAL_LOD_MIN_ALTITUDE = 100;
export const AERIAL_LOD_DROP_ALTITUDE = 88;

export function aerialLodWanted(input: {
  altitude: number;
  desired: boolean;
  built: boolean;
  cached: boolean;
}): boolean {
  return input.altitude >= AERIAL_LOD_MIN_ALTITUDE &&
    input.desired && !input.built && input.cached;
}

/** What a tile is worth to the streamer. On the street this is plain
 * distance, exactly as before. In flight the desired calculation has
 * already priced in the nose, the lookahead and built-tile loyalty, so
 * eviction must spend that number too: judging a held tile behind the
 * wing by fuselage distance alone kept it while the dense tile ahead
 * waited for budget, then swapped them in plain sight. A tile no longer
 * desired is worth least of all. */
export function streamEvictionScore(
  desiredDist: number | undefined,
  rectDist: number,
  flying: boolean,
): number {
  if (!flying) return rectDist;
  return desiredDist ?? rectDist + 1000;
}

/** Whether held ground yields its budget to new ground. Non-desired
 * ground always does; desired ground only when the new tile is worth
 * real distance more, so circling cannot thrash two near-equal tiles. */
export function tileYieldsBudget(
  heldScore: number,
  newScore: number,
  heldDesired: boolean,
  flying: boolean,
): boolean {
  return !heldDesired || heldScore > newScore + (flying ? 40 : 12);
}

/** Massing is not free: merged footprint walls and
 * roofs are a fraction of a full tile — no colliders, canvases, shops
 * or signs — but a phone at its full-tile ceiling plus unbounded
 * massing is exactly the memory the ceiling exists to prevent. Aerial
 * geometry counts at this fraction of the tile's full cost against a
 * combined ceiling a fifth above the streets' own budget: one dense
 * Washington Square massing (about 2,940 full) fits beside a full
 * phone budget, a second dense one waits, and ground that already
 * overran the budget underfoot gets no scenery at all. */
export const AERIAL_COST_FRACTION = 0.12;
export function aerialFitsBudget(
  builtCost: number, aerialHeldCost: number, nextTileCost: number, budget: number,
): boolean {
  return builtCost + aerialHeldCost + nextTileCost * AERIAL_COST_FRACTION <= budget * 1.2;
}

/** Massing is an underlay, never a twin (owner, 2026-12-23: after
 * a teleport, twice, a plain building stood underneath and the
 * detailed one loaded on top of it). Two overlaps made that
 * possible: a seam building is drawn detailed by the neighbour
 * tile's margin copy while its own tile is still massing, and a
 * fading tile dithered in over its massing's grave. The guard is
 * geometric, not a streaming change: massing walls sit a step
 * inside the mapped footprint and its roof a step below the
 * mapped height, so wherever the detailed building also stands
 * it fully covers the massing silhouette — no coplanar walls to
 * z-fight, no plain twin peeking past the facade — while
 * massing alone reads at the same size it always did. The fade
 * crossfades against this underlay and removes it on finish
 * (game.ts installTile/finishTileFade). */
export const MASSING_UNDERLAY_INSET_M = 0.4;
export const MASSING_UNDERLAY_DROP_M = 0.2;
export function massingUnderlayPoint(
  x: number, z: number, cx: number, cz: number,
): [number, number] {
  const dx = cx - x, dz = cz - z;
  const dist = Math.hypot(dx, dz);
  if (!Number.isFinite(dist) || dist < 0.01) return [x, z];
  const step = Math.min(MASSING_UNDERLAY_INSET_M, dist * 0.3);
  return [x + (dx / dist) * step, z + (dz / dist) * step];
}
export function massingUnderlayHeight(height: number): number {
  return Number.isFinite(height)
    ? Math.max(0, height - MASSING_UNDERLAY_DROP_M) : 0;
}
