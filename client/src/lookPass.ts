// Segment 1 of the six-segment look + NYC Open Data pass
// (2026-12-23): the general city look, all seasons and dates.
//
// The reference that prompted it is a phone-playable Manhattan
// night walk: wet reflective asphalt, warm lit windows and
// storefronts, detailed cars and taxis, stylized people, clean
// night grade. Only the technique is borrowed — emissive painting,
// pooled spill decals, env-map sheen, instancing — never its
// assets, code, art or HUD, and never its reversed drag: our
// camera stays intuitive like Spawn's and the bike game's.
//
// Owner gate 2026-12-23: the first slice read as unchanged on
// phone and desktop alike — it only nudged night/wet values a
// few percent while the test was dry daylight. These curves are
// now strong enough to read at noon (dry sheen, warm ground
// floor) and much stronger again wet at night, still bounded
// so day highlights do not blow out.
//
// Everything here is a curve over materials and decals that
// already draw. No new pass, no dynamic light, no reflection
// target, no extra draw call on any tier; the one geometry change
// (seasonal wreaths) removes draw calls. Phones get the same
// numbers as desktop for these curves — that is the point of the
// segment — while the desktop lens/WebGPU gloss stays opt-in.

import { storefrontDepthPlan, streetReflectionPlan } from "./segment6Look";

const clamp01 = (v: number): number =>
  Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;

/** Street env reflection by wetness and night. Dry daylight barely
 * mirrors; a dry night street still throws a little sign and sky
 * back (the reference look), and soaked asphalt at night is the
 * mirror. Bounded so a phone env sample never blows the street
 * white, monotonic in both inputs. */
export function streetSheenIntensity(wet: number, night = 0): number {
  const w = clamp01(wet);
  const n = clamp01(night);
  return streetReflectionPlan(w, n).envIntensity;
}

/** Pooled spill opacity: the decals already on the sidewalk pool
 * harder after dark, and wet pavement spreads the pool instead of
 * swallowing it. One shared opacity, no per-tile work. The old
 * 0.58 floor meant a sunset at a third ground-darkness still wore
 * near-midnight spill; with the shader pools it was half of the
 * watery-wave read at dusk and night (owner, 2026-12-24), so the
 * curve now starts at zero and tops out well under the old cap. */
export function spillOpacityFor(glow: number, wet: number): number {
  const g = clamp01(glow);
  if (g <= 0) return 0;
  return Math.min(0.82, g * (0.52 + clamp01(wet) * 0.3));
}

/** Facade window emissive scale at full glow. Curtain glass throws
 * its lit floors harder than punched masonry; both sit above the
 * old 1.02/0.88 so a lit block reads warm from across the avenue
 * on a phone, not only under the desktop lens. */
export function windowEmissiveScale(glassWall: boolean): number {
  return glassWall ? 1.95 : 1.68;
}

/** Storefront emissive scale at full glow: the ground floor is the
 * warmest band of the street, a step above the windows over it. */
export const STOREFRONT_EMISSIVE_SCALE = storefrontDepthPlan().emissiveScale;

/** Streetlamp pool opacity by glow and wetness: pools deepen on
 * wet pavement the way the spill does. No high floor: at the Dusk
 * preset's third-dark ground the old 0.62 base already pooled at
 * 0.71, broad warm discs down the avenue before the street was
 * dark (owner, 2026-12-24). */
export function lampPoolOpacityFor(glow: number, wet: number): number {
  const g = clamp01(glow);
  return Math.min(0.74, 0.16 + g * 0.46 + clamp01(wet) * g * 0.12);
}

/** Seasonal wreath draw calls. The old build hung a group of ~13
 * meshes on every lamp (ring, strap, bow, ten bulbs) — up to 75
 * lamps of small draws in the holiday weeks, exactly when the
 * street is busiest. Instanced, the whole dressing is four draws
 * however many lamps wear it, posed from the props each frame so
 * a bumped lamp still takes its wreath over. */
export function wreathDrawCalls(lamps: number): number {
  return Number.isFinite(lamps) && lamps > 0 ? 4 : 0;
}
export const WREATH_BULBS_PER_LAMP = 10;
