// Phase B surfaces, grounding and local light: the pure half.
//
// Shared tileable detail maps (normal + packed AO/roughness/metalness)
// for brick, stone, concrete, asphalt, metal and glass, baked vertex
// AO curves, pooled emissive-spill specs and the wet/snow ground
// state. Nothing here imports three.js or touches the DOM, so the
// guards can hold every curve and byte count to its promise offline;
// textures.ts turns the fields into DataTextures and game.ts pools
// the decals. The owner decision that shapes it: phones and tablets
// stay lean — one small shared map set for the whole city, no dynamic
// lights, no full-screen pass, decals merged per tile under hard caps.

import { streetSheenIntensity } from "./lookPass";

export type SurfaceKind =
  | "brick" | "stone" | "concrete" | "asphalt" | "metal" | "glass";

export const SURFACE_KINDS: readonly SurfaceKind[] = [
  "brick", "stone", "concrete", "asphalt", "metal", "glass",
];

export interface SurfaceSpec {
  /** Tangent-space normal strength baked into the map. */
  normalStrength: number;
  /** Material normalScale the game pairs with the map. */
  normalScale: number;
  /** Absolute roughness the packed G channel is authored around;
   * materials using the map set roughness 1 (or a deliberate
   * multiplier) so this is the number the light sees. */
  roughness: number;
  /** Packed B channel: 0 dielectric, 1 metal. Materials scale it
   * with their own metalness, so glass can carry 1 and still read
   * as glass at metalness 0.12. */
  metalness: number;
  /** How deep the packed AO (R) bites in grooves and joints. */
  aoDepth: number;
}

export const SURFACE_SPECS: Record<SurfaceKind, SurfaceSpec> = {
  // Brick relief softened after the Phase E gate, then a little
  // more than a slight touch further ("bricks still intense — i
  // kind of like it"): courses and colour variation keep their
  // character, the mortar relief stops carving every wall into a
  // waffle. Roughly a quarter off the relief terms, nothing else.
  brick:    { normalStrength: 1.4, normalScale: 0.4, roughness: 0.93, metalness: 0, aoDepth: 0.21 },
  // Stone, concrete, asphalt and glass sit in the middle the owner
  // asked for: the pronounced Phase E strengths read as riveted
  // metal plate ("we went too far"), the pulled-back ones went
  // flat ("i liked the metallic look but not as pronounced... now
  // its a little bit too [subdued]"). Relief and sheen back up
  // roughly a quarter from subdued, well short of pronounced.
  // Grass, sand and courts never wear any of this (game.ts).
  stone:    { normalStrength: 1.45, normalScale: 0.56, roughness: 0.9, metalness: 0, aoDepth: 0.26 },
  concrete: { normalStrength: 1.35, normalScale: 0.56, roughness: 0.92, metalness: 0, aoDepth: 0.24 },
  asphalt:  { normalStrength: 1.6, normalScale: 0.62, roughness: 0.92, metalness: 0, aoDepth: 0.22 },
  metal:    { normalStrength: 1.35, normalScale: 0.55, roughness: 0.5, metalness: 0.92, aoDepth: 0.3 },
  glass:    { normalStrength: 0.55, normalScale: 0.4, roughness: 0.22, metalness: 1, aoDepth: 0.05 },
};

/** Detail tile size: 256² desktop, half on compact — the Phase B
 * brief's own numbers. One normal + one packed map per kind per
 * repeat actually used; repeats are few and named in textures.ts. */
export function detailMapSize(compact: boolean): number {
  return compact ? 128 : 256;
}

/** GPU bytes for one detail texture, mipmaps included. */
export function detailTextureBytes(size: number): number {
  const s = Math.max(0, Math.floor(size));
  return Number.isFinite(s) ? Math.ceil(s * s * 4 * (4 / 3)) : 0;
}

/** The whole shared set's ceiling: every kind, both maps, at the
 * repeat count textures.ts is allowed to mint. The guards hold the
 * real cache to this so a new repeat is a budget decision, not an
 * accident. */
export const DETAIL_REPEAT_PAIRS = 9;
export function detailSetBytes(compact: boolean): number {
  return detailTextureBytes(detailMapSize(compact)) * 2 * DETAIL_REPEAT_PAIRS;
}

// --- tileable fields ---------------------------------------------------------
//
// Every pattern wraps: lattice noise with wrapped indices, grooves
// from fractional position, streaks from wrapped 1-D noise. A seam
// in a normal map is a stripe down every wall in the city, so the
// guards check opposite edges agree.

function latticeHash(ix: number, iy: number, seed: number): number {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Tileable value noise, period in lattice cells across the tile. */
export function tileableNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period, y = v * period;
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const wrap = (n: number) => ((n % period) + period) % period;
  const a = latticeHash(wrap(ix), wrap(iy), seed);
  const b = latticeHash(wrap(ix + 1), wrap(iy), seed);
  const c = latticeHash(wrap(ix), wrap(iy + 1), seed);
  const d = latticeHash(wrap(ix + 1), wrap(iy + 1), seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

const clamp01 = (v: number) =>
  Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
const smooth = (lo: number, hi: number, v: number) => {
  const t = clamp01((v - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};
/** Distance from a fractional position to the nearest cell edge. */
const edgeDist = (f: number) => Math.min(f, 1 - f);

interface FieldSample {
  /** Relief height, 0 grooves to 1 face. */
  height: number;
  /** Roughness offset around the spec value. */
  roughDelta: number;
  /** Extra AO beyond the height-derived term, 0..1. */
  aoExtra: number;
}

function sampleField(kind: SurfaceKind, u: number, v: number): FieldSample {
  switch (kind) {
    case "brick": {
      // 24 courses and 10 bricks per tile: at the facade repeat the
      // course lands near a real 8 cm with its mortar joint.
      const rows = 24, cols = 10;
      const row = Math.floor(v * rows);
      const offset = row % 2 ? 0.5 : 0;
      const fu = ((u * cols + offset) % 1 + 1) % 1;
      const fv = (v * rows) % 1;
      const mortar = Math.min(
        smooth(0.02, 0.16, edgeDist(fv)),
        smooth(0.015, 0.09, edgeDist(fu)),
      );
      const face = tileableNoise(u, v, 48, 101) * 0.35 +
        tileableNoise(u, v, 12, 103) * 0.3;
      const brickTone = latticeHash(
        Math.floor(u * cols + offset) % cols, row, 107);
      return {
        height: 0.22 + mortar * (0.58 + face * 0.2),
        roughDelta: (brickTone - 0.5) * 0.07 + (1 - mortar) * 0.05,
        aoExtra: (1 - mortar) * 0.55,
      };
    }
    case "stone": {
      // Ashlar blocks, 2 across by 4 down, joints recessed, faces
      // pitted and weather-streaked.
      const cols = 2, rows = 4;
      const row = Math.floor(v * rows);
      const offset = row % 2 ? 0.5 : 0;
      const fu = ((u * cols + offset) % 1 + 1) % 1;
      const fv = (v * rows) % 1;
      const joint = Math.min(
        smooth(0.008, 0.05, edgeDist(fv)),
        smooth(0.008, 0.045, edgeDist(fu)),
      );
      const pit = tileableNoise(u, v, 64, 211);
      const streak = tileableNoise(u, 0.5, 24, 223) *
        (0.4 + 0.6 * tileableNoise(u, v, 6, 227));
      return {
        height: 0.34 + joint * (0.48 + pit * 0.08),
        roughDelta: (pit - 0.5) * 0.05 + streak * 0.025,
        aoExtra: (1 - joint) * 0.45 + streak * 0.04,
      };
    }
    case "concrete": {
      // Formwork panels with tie holes, broom grain and rain streaks.
      const fu = (u * 2) % 1, fv = (v * 2) % 1;
      const joint = Math.min(
        smooth(0.006, 0.035, edgeDist(fv)),
        smooth(0.006, 0.035, edgeDist(fu)),
      );
      const tieU = Math.abs(((u * 4) % 1) - 0.5);
      const tieV = Math.abs(((v * 4) % 1) - 0.5);
      const tie = smooth(0.16, 0.05, Math.hypot(tieU, tieV));
      const grain = tileableNoise(u, v, 96, 307) * 0.5 +
        tileableNoise(u, v, 24, 311) * 0.5;
      const streak = tileableNoise(u, 0.25, 32, 313) *
        tileableNoise(u, v, 4, 317);
      // Joints are a whisper, not a grid: at full depth the
      // formwork lines printed across every concrete face in
      // the city — the odd lines inside and out (2026-12-25
      // retest). Grain carries the surface now.
      return {
        height: 0.44 + joint * (0.16 + grain * 0.12) - tie * 0.03,
        roughDelta: (grain - 0.5) * 0.04 + streak * 0.02,
        aoExtra: (1 - joint) * 0.13 + tie * 0.04 + streak * 0.05,
      };
    }
    case "asphalt": {
      // Aggregate at two scales, tar-snake cracks from a ridged
      // field, and smoother repaved patches that shine first when wet.
      const agg = tileableNoise(u, v, 128, 401) * 0.55 +
        tileableNoise(u, v, 48, 409) * 0.45;
      const ridge = 1 - Math.abs(tileableNoise(u, v, 7, 419) * 2 - 1);
      const crack = smooth(0.985, 0.998, ridge);
      const patch = smooth(0.58, 0.78, tileableNoise(u, v, 3, 421));
      return {
        height: 0.46 + agg * 0.26 - crack * 0.15 - patch * 0.04,
        roughDelta: (agg - 0.5) * 0.04 - patch * 0.14 + crack * 0.02,
        aoExtra: crack * 0.22 + (1 - agg) * 0.06,
      };
    }
    case "metal": {
      // Brushed panels: vertical streaks, seams, a rivet row's worth
      // of dips along the seam.
      const fu = (u * 2) % 1, fv = (v * 2) % 1;
      const seam = Math.min(
        smooth(0.01, 0.05, edgeDist(fv)),
        smooth(0.01, 0.05, edgeDist(fu)),
      );
      const brush = tileableNoise(u, 0.5, 160, 503) * 0.6 +
        tileableNoise(u, v, 40, 509) * 0.4;
      const rivetU = Math.abs(((u * 16) % 1) - 0.5);
      const rivet = smooth(0.2, 0.06, Math.hypot(rivetU, edgeDist(fv) * 2)) *
        (edgeDist(fv) < 0.09 ? 1 : 0);
      return {
        height: 0.4 + seam * (0.4 + brush * 0.2) + rivet * 0.16,
        roughDelta: (brush - 0.5) * 0.2 + (1 - seam) * 0.06,
        aoExtra: (1 - seam) * 0.55,
      };
    }
    case "glass": {
      // Old glass waviness and rain streaks: relief barely there,
      // roughness is where the variation lives.
      const wave = tileableNoise(u, v, 5, 601) * 0.6 +
        tileableNoise(u, v, 11, 607) * 0.4;
      const streak = tileableNoise(u, 0.5, 56, 613);
      const grime = smooth(0.62, 0.9, tileableNoise(u, v, 4, 617));
      return {
        height: 0.5 + (wave - 0.5) * 0.3,
        roughDelta: (streak - 0.5) * 0.09 + grime * 0.1,
        aoExtra: grime * 0.25,
      };
    }
  }
}

/** Relief height at one uv: periodic in both axes by construction,
 * which the guards check at the wrap itself. */
export function heightAt(kind: SurfaceKind, u: number, v: number): number {
  return sampleField(kind, u, v).height;
}

/** Relief field for one kind at one size, row-major, v upward. */
export function heightField(kind: SurfaceKind, size: number): Float32Array {
  return fieldGrid(kind, size).height;
}

// The normal and packed maps for a kind are minted back to back;
// sampling the field twice would double the startup cost for the
// same numbers. One entry is cached — the last kind asked for —
// so memory stays at one grid, never the whole set.
interface FieldGrid {
  height: Float32Array;
  roughDelta: Float32Array;
  aoExtra: Float32Array;
}
let lastGrid: { key: string; grid: FieldGrid } | null = null;
function fieldGrid(kind: SurfaceKind, size: number): FieldGrid {
  const s = Math.max(2, Math.floor(size));
  const key = `${kind}:${s}`;
  if (lastGrid?.key === key) return lastGrid.grid;
  const grid: FieldGrid = {
    height: new Float32Array(s * s),
    roughDelta: new Float32Array(s * s),
    aoExtra: new Float32Array(s * s),
  };
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const f = sampleField(kind, x / s, y / s);
      const i = y * s + x;
      grid.height[i] = f.height;
      grid.roughDelta[i] = f.roughDelta;
      grid.aoExtra[i] = f.aoExtra;
    }
  }
  lastGrid = { key, grid };
  return grid;
}

/** Tangent-space normal map RGBA (OpenGL green-up), derived from the
 * height field with wrapped Sobel taps so the tile seams agree. */
export function normalMapData(kind: SurfaceKind, size: number): Uint8Array {
  const s = Math.max(2, Math.floor(size));
  const h = heightField(kind, s);
  const strength = SURFACE_SPECS[kind].normalStrength;
  const out = new Uint8Array(s * s * 4);
  const at = (x: number, y: number) =>
    h[(((y % s) + s) % s) * s + (((x % s) + s) % s)] ?? 0.5;
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)) -
        (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
      const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)) -
        (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      const i = (y * s + x) * 4;
      out[i] = Math.round((nx * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }
  return out;
}

/** Packed occlusion/roughness/metalness RGBA: R is AO (three.js
 * reads .r), G roughness (.g), B metalness (.b) — one texture in
 * three material slots, one upload. */
export function ormMapData(kind: SurfaceKind, size: number): Uint8Array {
  const s = Math.max(2, Math.floor(size));
  const spec = SURFACE_SPECS[kind];
  const grid = fieldGrid(kind, s);
  const out = new Uint8Array(s * s * 4);
  for (let p = 0; p < s * s; p++) {
    const ao = clamp01(1 - spec.aoDepth *
      clamp01((1 - (grid.height[p] ?? 0.5)) * 0.9 + (grid.aoExtra[p] ?? 0)));
    const rough = clamp01(spec.roughness + (grid.roughDelta[p] ?? 0));
    const i = p * 4;
    out[i] = Math.round(ao * 255);
    out[i + 1] = Math.round(rough * 255);
    out[i + 2] = Math.round(clamp01(spec.metalness) * 255);
    out[i + 3] = 255;
  }
  return out;
}

// --- baked vertex AO -----------------------------------------------------------
//
// Buildings sit on the ground because their bases are darker, their
// cornices shadow the wall under them, and inside corners collect
// shade. All of it is vertex colour at tile build: free at render
// time, the mobile stand-in for the desktop AO pass. Bands are split
// geometry (a gradient across a 30 m wall is a stain, not AO), so
// these factors are only ever interpolated across their own band.

/** Ground-line factor at the foot of a storefront wall. */
export const AO_GROUND_LINE = 0.6;
/** Top of the ground band, metres above the sidewalk. */
export const AO_GROUND_BAND_M = 1.15;
/** Factor where the ground band meets the wall above it. */
export const AO_GROUND_BAND_TOP = 0.92;
/** Factor at the top of a storefront, under the string course. */
export const AO_STRING_COURSE = 0.86;
/** Factor at the foot of the facade above the string course. */
export const AO_FACADE_FOOT = 0.9;
/** Factor under a cornice or parapet band. */
export const AO_CORNICE = 0.78;
/** Height of the cornice shadow band below the band itself. */
export const AO_CORNICE_BAND_M = 1.1;
/** Inside-corner decal strength at the corner line. */
export const AO_CORNER_ALPHA = 0.3;
/** Building-base ground strip: alpha at the wall, width outward. */
export const AO_BASE_STRIP_ALPHA = 0.34;
export const AO_BASE_STRIP_WIDTH_M = 1.15;

/** Which vertices of a footprint ring are inside (concave) corners:
 * the notch of an L, where two walls shade each other. Winding is
 * read from the ring itself, so either orientation answers the same. */
export function concaveVertices(
  pts: readonly (readonly [number, number])[],
): boolean[] {
  const n = pts.length;
  if (n < 4) return pts.map(() => false);
  let twice = 0;
  for (let i = 0; i < n; i++) {
    const [x, z] = pts[i] as [number, number];
    const [nx, nz] = pts[(i + 1) % n] as [number, number];
    twice += x * nz - nx * z;
  }
  const winding = twice >= 0 ? 1 : -1;
  return pts.map((p, i) => {
    const prev = pts[(i - 1 + n) % n] as [number, number];
    const next = pts[(i + 1) % n] as [number, number];
    const ax = p[0] - prev[0], az = p[1] - prev[1];
    const bx = next[0] - p[0], bz = next[1] - p[1];
    const cross = ax * bz - az * bx;
    const dot = ax * bx + az * bz;
    if (!Number.isFinite(cross) || !Number.isFinite(dot)) return false;
    // A real notch turns against the winding by a clear angle;
    // collinear mapped points along a wall are not corners.
    return cross * winding < -0.08 * Math.hypot(ax, az) * Math.hypot(bx, bz);
  });
}

// --- pooled local light --------------------------------------------------------
//
// Lit windows, signs and storefronts light the ground and the wall
// above them as merged additive decals plus a points glow — pooled
// per tile, capped, and never a dynamic light on any tier. Alpha is
// baked per vertex; one shared opacity follows the window glow.

export interface SpillSpec {
  /** Glow colour the shop throws on the sidewalk. */
  color: number;
  /** Peak alpha at the glass line, before the shared opacity. */
  alpha: number;
  /** How far the pool reaches from the facade, metres. */
  widthM: number;
  /** Wall wash above the storefront, alpha at its foot. */
  washAlpha: number;
}

const SPILL_BY_SHOP: Record<string, SpillSpec> = {
  "theatre-base": { color: 0xffc978, alpha: 0.72, widthM: 8.4, washAlpha: 0.34 },
  restaurant: { color: 0xffbe78, alpha: 0.64, widthM: 6.2, washAlpha: 0.28 },
  retail: { color: 0xd8e4f2, alpha: 0.56, widthM: 5.8, washAlpha: 0.24 },
  deli: { color: 0xe2eeda, alpha: 0.54, widthM: 5.4, washAlpha: 0.24 },
  lobby: { color: 0xffd9a0, alpha: 0.56, widthM: 6.4, washAlpha: 0.26 },
  "apartment-base": { color: 0xffd9a0, alpha: 0.3, widthM: 4.6, washAlpha: 0.13 },
  stoop: { color: 0xffd9a0, alpha: 0.24, widthM: 3.8, washAlpha: 0.1 },
  "house-base": { color: 0xffe0ae, alpha: 0.2, widthM: 3.4, washAlpha: 0.08 },
  "industrial-base": { color: 0xb9c9d8, alpha: 0.18, widthM: 4.0, washAlpha: 0.08 },
  plain: { color: 0xffd9a0, alpha: 0.16, widthM: 4.2, washAlpha: 0.07 },
};

/** Spill for a storefront kind; unknown kinds get the plain pool. */
export function spillForShop(shopId: string): SpillSpec {
  return SPILL_BY_SHOP[shopId] ?? (SPILL_BY_SHOP.plain as SpillSpec);
}

/** Lit upper windows over a quiet base: a wide, faint warm pool. */
export const WINDOW_SPILL: SpillSpec = {
  color: 0xffca8a, alpha: 0.2, widthM: 8.6, washAlpha: 0,
};

/** Per-tile decal ceilings. A dense tile stops adding pools rather
 * than growing draw cost; the caps are quads, merged into one mesh
 * per kind, so the ceiling is triangles, never draw calls. */
export interface DecalCaps {
  aoQuads: number;
  spillQuads: number;
  glowPoints: number;
}
export function decalCaps(compact: boolean): DecalCaps {
  return compact
    ? { aoQuads: 1400, spillQuads: 1100, glowPoints: 240 }
    : { aoQuads: 2600, spillQuads: 2200, glowPoints: 480 };
}

/** Deterministic per-segment variation so a long frontage pools in
 * patches the way real shopfronts do, identical every stream-in. */
export function spillVariation(seed: number): number {
  const h = latticeHash(Math.floor(seed) % 100000, 7919, 907);
  return 0.72 + h * 0.5;
}

// --- ground weather: one wet/snow state for every ground material -------------
//
// Rain darkens albedo, drops roughness and lets the street reflect
// the sky; snow tints through the same uniform pair. The state eases
// toward its target so a weather flip is a street slowly soaking,
// not a texture swap. Pure arithmetic; game.ts writes two uniforms.

export interface GroundWeather {
  /** 0 dry to 1 soaked. */
  wet: number;
  /** 0 bare to 1 snow-covered. */
  snow: number;
}

export function groundWeatherTargets(input: {
  falling: "rain" | "snow" | null;
  groundSnow: boolean;
  /** Atmosphere weather word: wet streets outlast the shower. */
  weather: "clear" | "cloudy" | "wet" | "fog";
}): GroundWeather {
  // Fog dampens pavement; it does not soak it. The old 0.38 fog
  // wetness plus the night mirror floor turned a dry Live late
  // morning into wavy water everywhere (owner, 2026-12-24), so
  // fog and snowmelt sit at a damp whisper and only rain soaks.
  const wet = input.falling === "rain" ? 1
    : input.weather === "wet" ? 0.72
    : input.weather === "fog" ? 0.24
    : input.groundSnow ? 0.12 : 0;
  const snow = input.groundSnow ? 1 : input.falling === "snow" ? 0.55 : 0;
  return { wet: clamp01(wet), snow: clamp01(snow) };
}

/** Ease toward the target at a soaking/drying rate; finite in,
 * finite out, and a huge frame gap lands on the target, never past. */
export function advanceGroundWeather(
  state: GroundWeather, target: GroundWeather, dtSeconds: number,
): GroundWeather {
  const dt = Number.isFinite(dtSeconds)
    ? Math.max(0, Math.min(2, dtSeconds)) : 0;
  const step = (from: number, to: number, rate: number) => {
    const a = clamp01(from), b = clamp01(to);
    const k = 1 - Math.exp(-rate * dt);
    const next = clamp01(a + (b - a) * k);
    // Land exactly: an exponential tail held the ground visibly
    // white for minutes after winter was switched away
    // (2026-12-25 retest) because it never quite reached bare.
    return Math.abs(next - b) < 0.02 ? b : next;
  };
  return {
    // Streets soak in about half a minute and dry in about one;
    // snow settles over a minute and melts in well under one —
    // a season the player switched away from is gone, not a
    // bright white floor that outstays it.
    wet: step(state.wet, target.wet, target.wet > state.wet ? 0.09 : 0.06),
    snow: step(state.snow, target.snow, target.snow > state.snow ? 0.05 : 0.09),
  };
}

/** Street env reflection by wetness and night (lookPass.ts owns
 * the curve; this name stays for the callers that already read
 * it). Dry asphalt barely mirrors, a dry night street throws a
 * little sign back, soaked asphalt at night is the mirror. */
export function streetEnvIntensity(wet: number, night = 0): number {
  return streetSheenIntensity(wet, night);
}
