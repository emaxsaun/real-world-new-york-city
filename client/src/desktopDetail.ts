// Desktop detail layer: the techniques worth borrowing from the
// baked-Manhattan bike games, rebuilt in this city's own systems.
//
// Their screenshots read richer for boring, transferable reasons:
// cars wear chrome, projector lamps, plates with glyphs, brake
// discs and exhausts; people wear hats, headphones and layered
// collars; crowns are denser and dapple their own shade; the
// street itself carries manholes, drain grates and curb
// clutter; facades stand proud of their painting — piers,
// sills, lintels, dentils, storefront ledges; and the bike has
// a cockpit — bell, display,
// cables — under hands that are actually on the grips. None of
// that needs their assets, code, art or HUD, and none of it needs
// a WebGPU renderer: it is geometry and material parameters in
// the WebGL city that already ships.
//
// The layer is tied to the WebGPU opt-in the owner already
// tests: allocated only on the desktop-gloss tier (a real GPU,
// fine pointer — phones, tablets and software renderers never
// build a single detail mesh), and visible only while the
// WebGPU composite is actually presenting. Opting in therefore
// changes the picture by more than a grade, opting out (or a
// fallback) returns the exact shipped city, and the bench can
// force the layer on or off alone to price it. The street crowd
// keeps its single instanced-parts path — accessories are three
// more instanced parts on the same bodies, never a second
// rendering of a person — and the grip solve is untouched: the
// cockpit dresses the bars the hands already wrap.
//
// This file is the pure half: budgets and deterministic
// assignment the guards can hold offline. game.ts only spends
// what is allowed here.

const finite01 = (value: number): number =>
  Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

/** Deterministic 0..1 from any seed, stable across tile streams:
 * a parked car and a walker keep their detail variant when the
 * tile or the crowd slot recycles around them. */
export function detailRoll(seed: number): number {
  let h = Math.sin((Number.isFinite(seed) ? seed : 0) * 127.1 + 311.7) *
    43758.5453;
  h = h - Math.floor(h);
  return h;
}

export interface DesktopDetailPlan {
  /** Detail meshes exist at all. Desktop gloss only: a lean,
   * coarse or software session allocates nothing, so its city is
   * byte-for-byte the shipped one. */
  allocated: boolean;
  /** Detail meshes draw. Follows WebGPU presentation (the
   * opt-in), unless the bench forces the layer alone. */
  visible: boolean;
  /** Extra instanced meshes per car archetype group. One merged
   * chrome/interior/plate part; the brake discs ride the wheel
   * geometry the group already draws. */
  carDetailMeshesPerGroup: number;
  /** Instanced accessory parts on the street crowd. */
  npcAccessoryMeshes: number;
  /** Extra leaf cards per cluster, by tree kind, on top of the
   * shipped desktop counts (foliage.ts). Smaller cards than the
   * base shell: they fill the crown's gaps and edge, they do
   * not replace its silhouette. */
  extraLeafCards: { street: number; park: number; pine: number; shrub: number };
  /** Merged street-clutter pieces one tile may add (manholes,
   * grates, paper, curb clutter, crossing wear). One merged
   * mesh per tile however many pieces it holds. Leaf piles are
   * gone by owner verdict (2026-12-22): at street scale they
   * read as poop piles, not litter. */
  clutterCapPerTile: number;
  /** Merged facade-relief pieces one tile may add (piers,
   * sills, lintels, floor bands, dentils, storefront piers
   * and ledges, stoop and fire-escape iron). One merged mesh
   * per tile; the cap is what keeps a Midtown tile's relief
   * a garnish bill, not a second city. */
  facadeReliefCapPerTile: number;
  /** Extra cloud octaves in the sky shader while the layer
   * presents. 0 is the shipped sky exactly. */
  cloudDetail: number;
  /** Cockpit parts on a bicycle/Citi Bike in the layer. */
  bikeCockpitParts: number;
}

export function desktopDetailPlan(input: {
  desktopGloss: boolean;
  webgpuActive: boolean;
  /** Governor shed the layer this session (pixels already at the
   * scaler floor and frames still slow). Bench override outranks. */
  governorOff?: boolean;
  /** Bench-only force: true shows the layer without the
   * composite, false hides it under the composite, null follows
   * presentation. Never allocates on a lean tier. */
  benchOverride: boolean | null;
}): DesktopDetailPlan {
  const allocated = input.desktopGloss === true;
  // Modelling realism is not a presentation reward: the layer
  // draws on the gloss tier in Auto, WebGPU and WebGL alike
  // (2026-12-29 measured-techniques pass), so a WebGPU fallback
  // changes the grade, never the city's modelling. Only the
  // governor (after the resolution scaler is spent) or the bench
  // force hides it.
  const visible = allocated &&
    (input.benchOverride ?? !input.governorOff);
  return {
    allocated,
    visible,
    carDetailMeshesPerGroup: allocated ? 1 : 0,
    npcAccessoryMeshes: allocated ? 3 : 0,
    extraLeafCards: allocated
      ? { street: 26, park: 28, pine: 16, shrub: 14 }
      : { street: 0, park: 0, pine: 0, shrub: 0 },
    clutterCapPerTile: allocated ? 1250 : 0,
    facadeReliefCapPerTile: allocated ? 8000 : 0,
    cloudDetail: allocated ? 2 : 0,
    bikeCockpitParts: allocated ? 14 : 0,
  };
}

// --- cars -------------------------------------------------------------------

export interface DetailPaintPlan {
  clearcoat: number;
  clearcoatRoughness: number;
  roughness: number;
  envMapIntensity: number;
}

/** Paint and glass while the layer is on: a tighter clearcoat
 * and a stronger sky sample than the shipped desktop plan
 * (phaseE.ts paintPlan/glassPlan), so flanks carry a hard sky
 * streak and the glasshouse reads as glass over a cabin, not a
 * dark capsule. Bounded well inside physical-material sanity;
 * toggling restores the shipped numbers exactly. */
export function detailPaintPlan(): DetailPaintPlan {
  return {
    clearcoat: 1, clearcoatRoughness: 0.018,
    roughness: 0.13, envMapIntensity: 2.35,
  };
}

export function detailGlassPlan(): DetailPaintPlan {
  return {
    clearcoat: 1, clearcoatRoughness: 0.01,
    roughness: 0.02, envMapIntensity: 2.5,
  };
}

/** Which chrome a car wears: 0 brightwork (window surround,
 * skirt strip, exhaust pair), 1 blackout (dark surround, single
 * exhaust), 2 workaday (minimal chrome, roof antenna). Seeded
 * from the car's own spot so the row does not reshuffle when
 * its tile streams back. */
export function carDetailVariant(seed: number): 0 | 1 | 2 {
  const r = detailRoll(seed);
  return r < 0.45 ? 0 : r < 0.75 ? 1 : 2;
}

// --- people -----------------------------------------------------------------

export type AccessoryKind = "hat" | "headphones" | "layer";

/** What a walker wears in the layer, from their own seed: most
 * people get one piece, some two, a few none — a crowd where
 * everybody wears everything reads as a uniform. A cap already
 * on the head (hairStyle 5) never gets a beanie over it, and
 * headphones never fight a bun. */
export function accessoriesFor(
  seed: number, hairStyle: number,
): AccessoryKind[] {
  const r = detailRoll(seed);
  const out: AccessoryKind[] = [];
  if (hairStyle !== 5 && r < 0.42) out.push("hat");
  else if (hairStyle !== 2 && r < 0.74) out.push("headphones");
  if (detailRoll(seed * 3 + 17) < 0.68) out.push("layer");
  return out;
}

/** Accessory scale by camera distance: full while a person is
 * large on screen, shrinking to nothing by the range where a
 * beanie is two pixels — the same apparent-size rule the
 * contact blob follows (phaseE.ts), so nothing pops at a ring. */
export function accessoryScale(distance: number): number {
  if (!Number.isFinite(distance) || distance <= 62) return 1;
  if (distance >= 95) return 0;
  const t = (distance - 62) / (95 - 62);
  return 1 - t * t;
}

// --- street clutter -----------------------------------------------------------

/** How many clutter pieces a tile of this road length may add,
 * under the plan cap: density follows the street network the
 * tile actually holds, never a flat scatter over a park tile. */
export function clutterBudget(roadMetres: number, cap: number): number {
  if (!Number.isFinite(roadMetres) || roadMetres <= 0) return 0;
  const want = Math.round(roadMetres / 6);
  return Math.max(0, Math.min(Math.max(0, Math.floor(cap) || 0), want));
}

/** Manhole spacing along a road, seeded per road so covers do
 * not march in lockstep down every avenue. */
export function manholeSpacing(seed: number): number {
  return 42 + detailRoll(seed) * 30;
}

/** A real NYC sewer cover is about 30 inches across. The first
 * clutter pass drew 84 cm grey discs with one-way bars — on a
 * sidewalk that read as a giant brown octagon (owner
 * screenshot, 2026-12-22). Sizes live here, bounded, so the
 * guards can hold every piece to street scale. */
export const MANHOLE_RADIUS = 0.38;

/** Lateral offset of a cover from its road's centerline: seeded
 * across the travel lanes, but the cover's edge always stays at
 * least 0.55 m inside the curb, so a cover can never sit on the
 * sidewalk its own road draws. Narrow roads keep covers near
 * the centerline; a non-finite width centers them. */
export function manholeLaneOffset(roadWidth: number, roll: number): number {
  if (!Number.isFinite(roadWidth) || roadWidth <= 0) return 0;
  const maxOff = Math.max(0, Math.min(
    (roadWidth - 3.4) / 2,
    roadWidth / 2 - MANHOLE_RADIUS - 0.55,
  ));
  return (finite01(roll) - 0.5) * 2 * maxOff;
}

// --- solid street boxes ---------------------------------------------------------
//
// The second gloss phase drew bundled cardboard, a crate and
// awning planters as merged scenery with no colliders, and the
// owner walked straight through the bundle in his screenshot
// (2026-12-22). What is drawn solid is solid: every box the
// layer stands on the sidewalk carries a collider sized to its
// own footprint and top, active only while the layer is
// visible — opting out removes the boxes and their collision
// together, never one without the other. The same helpers size
// the always-drawn produce crates in Chinatown/Flushing, which
// had the same hole. Heights are the real tops, so a jump
// clears a bundle and nobody is walled in by cardboard.

export type StreetBoxKind = "bundle" | "crate" | "planter";

export interface StreetBoxCollider {
  x: number;
  z: number;
  /** Footprint radius: the drawn box's half-diagonal, eased a
   * touch so corners are solid without the sides bulging. */
  r: number;
  /** Ground the box stands on. */
  y: number;
  /** Height to its drawn top; feet above it pass. */
  h: number;
  kind: StreetBoxKind;
}

/** Drawn sizes, metres: bundle 0.72×0.52 with a 0.46×0.38 box
 * stacked on some, crate 0.44 square, planter 0.72×0.5. */
export const STREET_BOX = {
  bundle: { r: 0.42, h: 0.5, stackedH: 0.82 },
  crate: { r: 0.3, h: 0.44 },
  planter: { r: 0.42, h: 0.62 },
} as const;

export function streetBoxCollider(
  kind: StreetBoxKind, x: number, z: number, groundY: number,
  stacked = false,
): StreetBoxCollider {
  const spec = STREET_BOX[kind];
  return {
    x: Number.isFinite(x) ? x : 0,
    z: Number.isFinite(z) ? z : 0,
    r: spec.r,
    y: Number.isFinite(groundY) ? groundY : 0,
    h: kind === "bundle" && stacked ? STREET_BOX.bundle.stackedH : spec.h,
    kind,
  };
}

/** Push a body circle out of a street box. Radial, so a walker
 * whose route crosses the box slides around it; a body exactly
 * on the centre (the layer toggled on under their feet) leaves
 * along the fallback direction instead of staying trapped. */
export function resolveStreetBox(
  x: number, z: number, bodyRadius: number,
  box: StreetBoxCollider, fallbackX = 1, fallbackZ = 0,
): { x: number; z: number; pushed: boolean } {
  if (![x, z, bodyRadius, box.x, box.z, box.r].every(Number.isFinite)) {
    return { x, z, pushed: false };
  }
  const min = box.r + Math.max(0, bodyRadius);
  const dx = x - box.x, dz = z - box.z;
  const d = Math.hypot(dx, dz);
  if (d >= min) return { x, z, pushed: false };
  if (d > 0.001) {
    return { x: box.x + (dx / d) * min, z: box.z + (dz / d) * min, pushed: true };
  }
  const fl = Math.hypot(fallbackX, fallbackZ) || 1;
  const fx = Number.isFinite(fallbackX) ? fallbackX / fl : 1;
  const fz = Number.isFinite(fallbackZ) ? fallbackZ / fl : 0;
  return { x: box.x + fx * min, z: box.z + fz * min, pushed: true };
}

export interface StreetRectSolid {
  x: number;
  z: number;
  rot: number;
  hw: number;
  hd: number;
  /** Drawn top; feet above it pass. */
  top: number;
}

/** The produce-crate pair a market spills onto the sidewalk:
 * two 1.0×0.72 crates side by side, fruit to about 0.82 m. */
export function produceCrateSolid(
  x: number, z: number, rot: number,
): StreetRectSolid {
  return {
    x: Number.isFinite(x) ? x : 0,
    z: Number.isFinite(z) ? z : 0,
    rot: Number.isFinite(rot) ? rot : 0,
    hw: 1.06, hd: 0.38, top: 0.82,
  };
}

/** Push a body circle out of an oriented street rectangle,
 * along whichever face is nearest — the whole crate pair, not
 * a circle at its centre that leaves the corners walk-through. */
export function resolveStreetRect(
  x: number, z: number, bodyRadius: number, rect: StreetRectSolid,
): { x: number; z: number; pushed: boolean } {
  if (![x, z, bodyRadius, rect.x, rect.z, rect.rot].every(Number.isFinite)) {
    return { x, z, pushed: false };
  }
  const body = Math.max(0, bodyRadius);
  const c = Math.cos(rect.rot), sn = Math.sin(rect.rot);
  const dx = x - rect.x, dz = z - rect.z;
  let lx = dx * c - dz * sn, lz = dx * sn + dz * c;
  const ex = rect.hw + body, ez = rect.hd + body;
  if (Math.abs(lx) >= ex || Math.abs(lz) >= ez) {
    return { x, z, pushed: false };
  }
  if (ex - Math.abs(lx) < ez - Math.abs(lz)) lx = (lx < 0 ? -1 : 1) * ex;
  else lz = (lz < 0 ? -1 : 1) * ez;
  return {
    x: rect.x + lx * c + lz * sn,
    z: rect.z - lx * sn + lz * c,
    pushed: true,
  };
}

// --- bike cockpit ---------------------------------------------------------------

/** First-person riding in the layer: the player has opted into
 * the desktop look, is on a bicycle or Citi Bike, and has
 * zoomed the camera to (near) its closest — the zoom is the
 * switch, so no new control and no surprise camera. Zooming
 * back out returns the third-person ride exactly. */
export function bikeFirstPerson(input: {
  detailVisible: boolean;
  vehicleType: string | null | undefined;
  camDist: number;
}): boolean {
  if (!input.detailVisible) return false;
  if (input.vehicleType !== "bicycle" && input.vehicleType !== "citibike") {
    return false;
  }
  return Number.isFinite(input.camDist) && input.camDist <= 4.85;
}

/** Eye point over the bars, in rider space: ahead of the head
 * the grip solve seats, high enough to see the bell and
 * display, never inside the torso. The hands stay where the
 * solve put them; only the camera moves. */
export const BIKE_EYE = { forward: 0.34, height: 1.58, lookDown: 0.14 };

/** Speedometer reading for the cockpit display: whole mph,
 * clamped to what a bicycle can honestly claim. */
export function cockpitMph(speedMps: number): number {
  if (!Number.isFinite(speedMps)) return 0;
  return Math.max(0, Math.min(45, Math.round(Math.abs(speedMps) * 2.23694)));
}

export { finite01 as detailFinite01 };

// --- facade relief (second gloss phase, deepened in the third) --------------------------------------
//
// The reference screenshots' buildings are not better textured
// than ours; they are less flat. Every bay stands proud of the
// wall, every window sits in a frame with a sill under it and a
// lintel over it, floors are separated by ledges that catch a
// shadow line, and the cornice is a row of teeth, not a stripe.
// That is geometry, and geometry is what this layer already
// spends: one merged relief mesh per tile, street walls only,
// aligned to the same bay/floor grid the facade painting uses
// (textures.ts FacadeDef), so a sill lands under its own window
// instead of floating across the brick.

export interface FacadeReliefPlan {
  /** Vertical ribs between bays. */
  piers: number;
  /** Floors that get sill + lintel pairs (the readable ones). */
  dressedFloors: number;
  /** Lowest dressed floors that also get window side jambs —
   * the third gloss phase's frame depth, where a walker can
   * actually resolve it. */
  jambFloors: number;
  /** Horizontal floor ledges (glass/concrete/panel walls),
   * each with a spandrel shadow strip under it. */
  floorBands: number;
  /** Cornice teeth along the street edge. */
  dentils: number;
  /** Total merged pieces this edge may spend. */
  pieces: number;
}

/** Relief for one street wall, bounded by the wall itself: a
 * short party wall gets nothing, a tower gets piers and bands
 * but only its lowest floors dressed (a sill at 90 m is a
 * triangle nobody will ever resolve), and every count is
 * finite for any input the tile builder can hand it. */
export function facadeReliefPlan(input: {
  street: boolean;
  masonry: boolean;
  wall: string;
  edgeLen: number;
  bays: number;
  floors: number;
  facadeH: number;
}): FacadeReliefPlan {
  const none: FacadeReliefPlan = {
    piers: 0, dressedFloors: 0, jambFloors: 0, floorBands: 0,
    dentils: 0, pieces: 0,
  };
  if (!input.street) return none;
  const edgeLen = Number.isFinite(input.edgeLen) ? input.edgeLen : 0;
  const bays = Math.max(0, Math.min(48, Math.floor(input.bays) || 0));
  const floors = Math.max(0, Math.min(80, Math.floor(input.floors) || 0));
  const facadeH = Number.isFinite(input.facadeH) ? input.facadeH : 0;
  if (edgeLen < 4 || bays < 1 || floors < 1 || facadeH < 2.4) return none;
  const piers = Math.max(0, bays - 1);
  // Punched masonry windows earn sills and lintels; curtain
  // glass and ribbon concrete earn floor ledges instead — a
  // sill under a curtain wall is a shelf across the glass.
  const punched = input.masonry && input.wall !== "concrete";
  const dressedFloors = punched ? Math.min(floors, 9) : 0;
  const jambFloors = Math.min(dressedFloors, 4);
  const floorBands = punched ? 0 : Math.min(Math.max(0, floors - 1), 18);
  const dentils = input.masonry && facadeH > 6
    ? Math.min(80, Math.floor(edgeLen / 0.52)) : 0;
  const pieces = piers + dressedFloors * bays * 2 +
    jambFloors * bays * 2 + floorBands * 2 + dentils;
  return { piers, dressedFloors, jambFloors, floorBands, dentils, pieces };
}

/** Where a punched window sits inside its floor, as fractions
 * of the floor height from its base: the painting draws the
 * window from 15% below the floor's top (textures.ts), so the
 * sill stands at the window's foot and the lintel at its head.
 * Bounded away from both floor lines for any window height. */
export function windowReliefHeights(winH: number): {
  sill: number; lintel: number;
} {
  const h = Number.isFinite(winH)
    ? Math.min(0.82, Math.max(0.3, winH)) : 0.6;
  return {
    sill: Math.max(0.08, 0.85 - h),
    lintel: Math.min(0.94, 0.88),
  };
}

// --- surface gloss while the layer presents -----------------------------------
//
// Materials follow the layer the way car paint already does:
// on is a stronger sky sample and a tighter roughness on the
// street surfaces, deeper contact grounding, and a shadow map
// that models instead of tints; off restores the shipped
// numbers exactly. The multipliers are bounded so wet asphalt
// stays asphalt and a contact blob stays a shadow, not a hole.
// The street lean is deliberately small since the 2026-12-24
// watery-wave reports: at 1.5x env and 0.54 roughness the layer
// re-amplified exactly the broad dark-ground sheen the base
// curve had just calmed.

export interface DetailSurfacePlan {
  /** Multiplier on the street env intensity (weather owns the
   * base; this only leans on it). */
  streetEnvScale: number;
  sidewalkRoughness: number;
  asphaltRoughness: number;
  solidRoughness: number;
  trimRoughness: number;
  awningRoughness: number;
  fireEscapeEnv: number;
  contactBlobOpacity: number;
  /** Added to the sun shadow intensity the solar path chose. */
  shadowBoost: number;
  /** Sixth gloss phase: the vegetation and interior halves of
   * the material look, named here instead of literals at the
   * apply site so the guards hold on/off to one plan. Crowns
   * drink more sky while the layer presents; the interior
   * light pools deepen a touch over the framed panels. Off
   * is the shipped number in every row. */
  foliageEnv: number;
  canopyEnv: number;
  barkEnv: number;
  interiorPoolOpacity: number;
}

export function detailSurfacePlan(on: boolean): DetailSurfacePlan {
  return on
    ? {
        streetEnvScale: 1.18, sidewalkRoughness: 0.68,
        asphaltRoughness: 0.66, solidRoughness: 0.72,
        trimRoughness: 0.72, awningRoughness: 0.6,
        fireEscapeEnv: 1, contactBlobOpacity: 0.78,
        shadowBoost: 0.18,
        foliageEnv: 1.85, canopyEnv: 1.4, barkEnv: 1.35,
        interiorPoolOpacity: 0.44,
      }
    : {
        streetEnvScale: 1, sidewalkRoughness: 0.82,
        asphaltRoughness: 0.82, solidRoughness: 0.92,
        trimRoughness: 1, awningRoughness: 0.9,
        fireEscapeEnv: 0.35, contactBlobOpacity: 0.55,
        shadowBoost: 0,
        foliageEnv: 1, canopyEnv: 1, barkEnv: 1,
        interiorPoolOpacity: 0.34,
      };
}

/** Sun shadow intensity with the layer's boost, clamped so a
 * noon canyon still reads as sky-lit shade, never a void. */
export function detailShadowIntensity(base: number, on: boolean): number {
  const b = Number.isFinite(base) ? base : 0.62;
  return Math.max(0, Math.min(0.92,
    b + detailSurfacePlan(on).shadowBoost));
}

// --- fourth gloss phase -------------------------------------------------------
//
// Owner gate (2026-12-22): boxes fixed, grade brightened, move
// to the next phase. Segmented like the three before it, and
// aimed where the reference screenshots still out-read us at
// walking distance: the asphalt itself (tar seams and utility
// trench patches, flat scars in the travel lanes), and the
// masonry ground floor (a water-table plinth, keystones over
// the readable lintels, and the window air-conditioners every
// real New York facade wears). Everything spends from the
// budgets above — clutter leftovers for the scars, a separate
// relief spend for the facade extras — so a dense tile loses
// the new garnish first, never the boxes, piers or crowns the
// earlier phases were judged on. No new colliders: scars are
// walked and driven over, AC units sit in window openings
// above head height, and the plinth hugs a wall that already
// collides.

/** Tar-seam spacing along a road, seeded per road: the sealed
 * joints where one paving pass met the next, never marching in
 * lockstep down every avenue. */
export function tarSeamSpacing(seed: number): number {
  return 26 + detailRoll(seed * 5 + 31) * 18;
}

/** A utility trench patch: the darker rectangle where the
 * street was opened and put back, sealed edges and all.
 * Bounded to a lane's width and a car's length. */
export function trenchPatchSize(seed: number): {
  width: number; length: number;
} {
  return {
    width: 1.2 + detailRoll(seed * 7 + 13) * 1.1,
    length: 2.6 + detailRoll(seed * 11 + 7) * 2.4,
  };
}

/** Whether this punched window wears an AC unit. Sparse on
 * purpose — a facade where every window has one reads as a
 * pattern, not a building — and never on the ground floor,
 * where a unit would sit in the storefront's face. */
export function windowAcUnit(seed: number, floor: number): boolean {
  if (!Number.isFinite(floor) || floor < 1) return false;
  return detailRoll(seed) < 0.16;
}

/** The water-table plinth at a masonry street wall's foot:
 * only where the ground floor is wall, not shop glass — a
 * plinth across a storefront would bar the door it dresses. */
export function plinthWanted(input: {
  street: boolean;
  masonry: boolean;
  shopId: string;
  edgeLen: number;
}): boolean {
  if (!input.street || !input.masonry) return false;
  if (!Number.isFinite(input.edgeLen) || input.edgeLen < 4) return false;
  // Allowlist, not denylist: shop glass, lobbies and the
  // stoop/house/apartment doors all keep their thresholds
  // clear; only plain and industrial ground floors, whose
  // painted base is wall, wear the plinth.
  return input.shopId === "plain" || input.shopId === "industrial-base";
}

// --- fifth gloss phase --------------------------------------------------------
//
// Owner gate (2026-12-22): Phase 4 amazing, next phase. The
// brighter rich grade is retained untouched — this phase is
// geometry and material depth inside the budgets the earlier
// phases already spend: denser crowns and iron tree-pit grates
// (vegetation/street), glass roofs, hood creases and reflectors
// on the one car part (vehicles), quilted construction on the
// layered crowd piece (people), venetian blinds in a sparse
// seeded few of the readable windows and a transom rail over
// the shop glass (facades), and a tighter surface/paint gloss
// (materials/lighting). Blinds and grates spend leftovers, so a
// capped tile loses Phase 5 first. No new colliders: a grate is
// flat in its pit and walked over, blinds sit recessed in the
// window frame above the sill.

/** Whether this readable window wears venetian blinds. Sparse —
 * a facade where every window is blinded reads as stripes, not
 * homes — and seeded per window so the pattern is stable when
 * the tile streams back. */
export function windowBlindWanted(seed: number, floor: number): boolean {
  if (!Number.isFinite(floor) || floor < 0) return false;
  return detailRoll(seed) < 0.24;
}

/** Whether a street tree's pit wears its iron grate. Most do;
 * the rest keep bare soil, the way real pits argue. Flat and
 * inside the drawn pit curb, so it is walked over like the
 * covers, never a collider. */
export function treePitGrateWanted(seed: number): boolean {
  return detailRoll(seed) < 0.72;
}

/** Storefronts that earn the transom rail over their glass:
 * the same allowlist the piers and fascia already dress. Plain
 * walls, stoops and house doors keep their thresholds clear. */
export function storefrontTransomWanted(shopId: string): boolean {
  return shopId === "retail" || shopId === "restaurant" ||
    shopId === "deli" || shopId === "theatre-base" ||
    shopId === "lobby";
}

// --- sixth gloss phase --------------------------------------------------------
//
// Owner gate (2026-12-22): Phase 5 on/off in Central Park, the
// Upper West Side and inside PINKY, next phase. Lighting/post,
// performance/LOD and the remaining visible depth, still inside
// the budgets the earlier phases spend: a wider local-tone step
// in the WGSL grade that reuses the bloom ring's taps (no new
// texture reads, brighter rich grade untouched — phaseH.ts),
// static merged detail meshes that stop paying per-frame matrix
// updates, denser crowns in the same instanced shells, window
// mullions and a shop-glass mid rail on relief leftovers,
// utility paint marks and pit soil on clutter leftovers, mirror
// indicators / rear wipers / roof crossbars on the one car
// part, diamond stitching on the one crowd layer, and framed
// ceiling panels with vents indoors. Everything new spends
// leftovers or rides an existing part, so a capped tile loses
// Phase 6 first and a lean tier still allocates none of it. No
// new colliders: mullions sit recessed in their frames, paint
// and soil are flat and walked over, interior trim is overhead.

/** Whether this readable window is divided by a mullion cross.
 * About half do — a facade where every window is quartered
 * reads as a grid overlay, none reads as painted glass — and
 * seeded per window so the pattern survives tile streaming. */
export function windowMullionWanted(seed: number, floor: number): boolean {
  if (!Number.isFinite(floor) || floor < 0) return false;
  return detailRoll(seed) < 0.46;
}

/** Utility locate paint on the asphalt: the coloured spray
 * lines and ticks a dig crew leaves, in the standard locate
 * colours. Sparse and seeded per road stretch; flat, proven
 * on the carriageway and off the zebra paint like every other
 * scar, so it can never flicker against a crossing. Returns
 * the paint colour, or null where this stretch is unmarked. */
// Weathered spray, never neon: the saturated blue read as a
// random glowing strip on Payson Avenue (2026-12-25), the same
// lesson the pink survey paint learned earlier.
const UTILITY_PAINT = [
  0x9a9d96, // proposed excavation, weathered white
  0x9c8438, // gas, worn yellow — the Broadway strip read as a
  // random ribbon at the old brightness (2026-12-25 retest)
  0x8f5a34, // communications, orange
  0x7e3d38, // electric, red
  0x3f5a78, // water, blue
  0xb57696, // survey, pink (weathered spray, not neon)
] as const;

export function utilityPaintMark(seed: number): number | null {
  // Rare as well as muted: a locate mark is an occasional find,
  // not street furniture on every stretch.
  if (detailRoll(seed) >= 0.06) return null;
  const pick = Math.floor(detailRoll(seed * 3 + 41) * UTILITY_PAINT.length);
  return UTILITY_PAINT[Math.min(UTILITY_PAINT.length - 1, Math.max(0, pick))] ??
    null;
}

/** Interior detail trim (framed panels, vents) is built only
 * where the layer allocated and the room is tall enough that
 * a frame reads as a fixture, not a stripe across a cab
 * ceiling. The trim mesh is tagged like every detail mesh, so
 * toggling the opt-in inside a room shows/hides it with the
 * rest of the layer; lean rooms never build it. */
export function interiorDetailWanted(input: {
  desktopGloss: boolean;
  roomHeight: number;
  roomWidth: number;
}): boolean {
  if (!input.desktopGloss) return false;
  if (!Number.isFinite(input.roomHeight) || input.roomHeight < 2.7) {
    return false;
  }
  return Number.isFinite(input.roomWidth) && input.roomWidth >= 5;
}

// --- seventh gloss phase (final) ----------------------------------------------
//
// Owner gate (2026-12-22): Phase 6 nice on Broadway, one final
// Phase 7 then a zip — diminishing returns, so this phase spends
// nothing new: no budget, cap, mesh, part or collider is added
// anywhere. Curtains and door pulls ride relief leftovers after
// the mullions, asphalt cracks and pit mulch ride clutter
// leftovers after the utility paint, car/crowd construction rides
// the parts that already exist, interior chair rails and wall
// reveals ride the tagged trim mesh, and the grade's warm
// halation reuses the bloom taps already sampled (phaseH.ts).
// A capped tile loses Phase 7 first; a lean tier allocates none
// of it; the brighter rich grade's exposure and shadow lift are
// untouched. After this, the remaining gap is baked assets and
// a renderer migration, not another garnish phase.

/** Whether this readable window wears side curtains. Sparser
 * than blinds — curtains plus blinds plus mullions on every
 * window would read as pattern, not homes — and seeded per
 * window so the pattern survives tile streaming. Recessed
 * inside the jamb frame, above the sill, no collider. */
export function windowCurtainWanted(seed: number, floor: number): boolean {
  if (!Number.isFinite(floor) || floor < 0) return false;
  return detailRoll(seed) < 0.2;
}

/** Storefronts that earn vertical door-pull handles on their
 * glass divisions: the shops a walker actually pulls open.
 * Theatres keep their marquee doors, plain walls and stoops
 * keep clear thresholds — allowlist, like the transom. */
export function storefrontDoorPullWanted(shopId: string): boolean {
  return shopId === "retail" || shopId === "restaurant" ||
    shopId === "deli" || shopId === "lobby";
}

/** Whether this road stretch wears a sealed asphalt crack: the
 * thin dark wandering line where the surface split and was
 * tarred over. Flat, carriageway-proven and off the zebra
 * paint like every other scar, so it can never flicker
 * against a crossing. */
export function asphaltCrackWanted(seed: number): boolean {
  return detailRoll(seed) < 0.38;
}

/** Whether a street tree pit without an iron grate wears a
 * mulch ring instead of bare soil. Most do; the rest keep
 * the soil the earlier phases drew. Flat inside the drawn
 * pit curb, walked over, stays if the tree is knocked down. */
export function treePitMulchWanted(seed: number): boolean {
  return detailRoll(seed * 3 + 29) < 0.62;
}

/** Spacing of the interior wall reveals (the shallow vertical
 * joints that stop a long room wall reading as one slab),
 * bounded so a narrow room gets none worth drawing and a
 * wide one never turns into a colonnade. */
export function interiorRevealSpacing(roomWidth: number): number {
  if (!Number.isFinite(roomWidth) || roomWidth < 8) return 0;
  return Math.min(5, Math.max(3.2, roomWidth / 4));
}

/** The whole layer's per-tile piece ceiling, for the bench
 * snapshot: clutter plus relief caps, the two merged meshes
 * a tile may add. Phase 7 adds no cap, so this number is the
 * same one Phase 6 shipped — the final phase is garnish
 * inside it, and the guards hold it there. */
export function detailPieceCeilingPerTile(plan: DesktopDetailPlan): number {
  return plan.clutterCapPerTile + plan.facadeReliefCapPerTile;
}
