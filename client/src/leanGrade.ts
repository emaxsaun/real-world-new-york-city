// Phase C perceptual wins for the lean tiers: the pure half.
//
// Owner decision (2026-12-21) binds this phase: phones and tablets
// stay lean, no lite lens, no extra full-screen WebGL pass — Spawn's
// earth ran badly on the owner's iPhone 15 Pro Max, and that is the
// evidence. Depth separation already comes from Phase A's aerial
// perspective and grounding from Phase B's baked AO. What Phase C
// adds is only what can ride existing draws or the compositor:
//
//   1. A vignette + warm/cool grade as ONE CSS gradient layer over
//      the canvas (under the HUD, pointer-events none, no blend
//      mode). The desktop lens already grades; this is the lean
//      stand-in, and the governor can kill it like a luxury.
//   2. Earned dynamic resolution. Compact devices still START at
//      pixel ratio 1.0 under the same ~1.05 Mpx backing-store
//      ceiling the mobile gate was passed with. Only sustained
//      measured headroom (frames at refresh rate, settled city)
//      earns steps up toward a capped ceiling; sustained slowness
//      gives the earned pixels back first, before density, and the
//      session does not earn again. Anti-aliasing stays the canvas
//      MSAA the phone already had — an FXAA/SMAA pass would be the
//      full-screen pass decision 1 forbids, so the AA budget is
//      spent on real pixels instead, chosen by measurement.
//
// Nothing here imports three.js or touches the DOM, so the guards
// hold the curves and ceilings offline: finite in, bounded out; the
// vignette never darkens the centre where the player reads the
// street; the ceiling never crosses the backing-store budget.

import type { WeatherKind } from "./atmosphere";

const clamp = (v: number, lo: number, hi: number) =>
  Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo;

// --- the grade ---------------------------------------------------------------

export interface LeanGradeInput {
  /** 0 at night, 1 in full day (atmosphere.ts). */
  dayness: number;
  /** Golden-hour weight (atmosphere.ts). */
  golden: number;
  nightness: number;
  weather: WeatherKind;
}

export interface LeanGrade {
  /** Edge darkening alpha, 0..0.25. The centre stays clear. */
  vignette: number;
  /** Warm wash alpha at the top of frame (golden hour, daylight). */
  warm: number;
  /** Cool wash alpha at the bottom of frame (night, wet streets). */
  cool: number;
}

/** The grade by sun and weather, mirroring what the desktop lens
 * composite does (vignette + a breath of warmth) at CSS prices.
 * Dusk and night seat the subject a little deeper; wet weather
 * cools the frame instead of warming it. Bounded so a street sign
 * at the frame edge stays readable on the baseline iPad. */
export function leanGradeFor(input: LeanGradeInput): LeanGrade {
  const dayness = clamp(input.dayness, 0, 1);
  const golden = clamp(input.golden, 0, 1);
  const nightness = clamp(input.nightness, 0, 1);
  const wet = input.weather === "wet" || input.weather === "fog";
  const vignette = clamp(
    0.155 + golden * 0.05 + nightness * 0.07 - (wet ? 0.02 : 0),
    0.1, 0.25,
  );
  // Night carries a breath of window warmth from the top of frame
  // (segment 1 look); wet weather still cools it back to zero.
  const warm = clamp(golden * 0.085 + dayness * 0.032 +
    nightness * 0.052 - (wet ? 0.06 : 0), 0, 0.1);
  const cool = clamp(nightness * 0.078 + (wet ? 0.042 : 0), 0, 0.115);
  return { vignette, warm, cool };
}

const alpha = (v: number) => clamp(v, 0, 0.25).toFixed(3);

/** The one compositor layer: a radial vignette clear through the
 * middle of the frame, over a vertical warm-to-cool wash. No blend
 * mode (blending over WebGL is the expensive way to do this on a
 * tile-based GPU) and no animation — the background is rewritten
 * only when the atmosphere state changes, never per frame. */
export function leanGradeBackground(grade: LeanGrade): string {
  const vignette =
    `radial-gradient(ellipse 118% 92% at 50% 46%, ` +
    `rgba(8,10,22,0) 56%, rgba(8,10,22,${alpha(grade.vignette * 0.45)}) 82%, ` +
    `rgba(8,10,22,${alpha(grade.vignette)}) 100%)`;
  const wash =
    `linear-gradient(to bottom, rgba(255,166,88,${alpha(grade.warm)}) 0%, ` +
    `rgba(255,166,88,0) 42%, rgba(64,92,168,0) 62%, ` +
    `rgba(64,92,168,${alpha(grade.cool)}) 100%)`;
  return `${vignette}, ${wash}`;
}

/** Whether the grade layer shows. The desktop lens grades in its
 * composite, so the layer hides while the lens lives and returns
 * when the governor drops the lens (the lens still loses first).
 * A governor kill is for the session; a bench override outranks
 * both so the owner can A/B the layer on real hardware. */
export function leanGradeWanted(input: {
  lensEnabled: boolean;
  governorOff: boolean;
  benchOverride: boolean | null;
}): boolean {
  if (input.benchOverride != null) return input.benchOverride;
  return !input.lensEnabled && !input.governorOff;
}

// --- earned dynamic resolution ------------------------------------------------

/** The compact backing-store ceiling the mobile gate was passed
 * with. Earned resolution spends inside it, never past it. */
export const COMPACT_BACKING_PIXEL_CEILING = 1_050_000;
/** The most pixel ratio a compact device may earn, however small
 * the pane: past this the MSAA samples cost more than the edges
 * they smooth at phone sizes. */
export const EARNED_PIXEL_RATIO_MAX = 1.35;
export const EARNED_PIXEL_RATIO_STEP = 0.15;
/** Sustained refresh-rate frames required per earned step. Long
 * enough that a quiet block cannot buy pixels the next dense one
 * pays for, short enough that a playtest actually reaches it. */
export const EARN_SECONDS = 8;
/** A ceiling this close to the start is not worth a realloc. */
export const EARN_MIN_GAIN = 0.08;

/** The lean-reduced signals, mirroring bench.ts classifyTier's
 * compact branch: a memory-pressure history, very little reported
 * memory, or few cores with little memory (Moto G class). Such a
 * device never earns resolution — it is the one the gate protects. */
export function leanReducedSignals(input: {
  deviceMemoryGB: number | null;
  hardwareConcurrency: number | null;
  reloadedUnderPressure: boolean;
}): boolean {
  if (input.reloadedUnderPressure) return true;
  if (input.deviceMemoryGB != null && input.deviceMemoryGB <= 2) return true;
  return input.hardwareConcurrency != null && input.hardwareConcurrency <= 4 &&
    input.deviceMemoryGB != null && input.deviceMemoryGB <= 4;
}

/** Only compact devices earn. Desktop keeps its area-budgeted ratio
 * and the lens exactly as shipped; software renderers keep 0.7. */
export function earnedResolutionEligible(input: {
  phone: boolean;
  lowPower: boolean;
  leanReduced: boolean;
}): boolean {
  return input.phone && !input.lowPower && !input.leanReduced;
}

/** The ceiling earned steps may reach: the backing-store budget and
 * the earned cap and the display's own ratio, whichever binds
 * first — and never below the start ratio the gate was passed at.
 * A full-screen iPad pane binds on area (≈1.04, below the minimum
 * gain, so it simply never earns); a phone pane binds on the cap. */
export function earnedPixelRatioCeiling(input: {
  start: number;
  area: number;
  devicePixelRatio: number;
  eligible: boolean;
}): number {
  const start = clamp(input.start, 0.5, 2);
  if (!input.eligible) return start;
  const area = Number.isFinite(input.area) && input.area > 0 ? input.area : 1;
  const dpr = clamp(input.devicePixelRatio, 1, 4);
  const ceiling = Math.min(
    EARNED_PIXEL_RATIO_MAX,
    dpr,
    Math.sqrt(COMPACT_BACKING_PIXEL_CEILING / area),
  );
  return Math.max(start, Math.round(ceiling * 100) / 100);
}

/** One earned step toward the ceiling, or the current ratio when
 * the ceiling is reached (or too close to be worth a realloc). */
export function nextEarnedPixelRatio(current: number, ceiling: number): number {
  const now = clamp(current, 0.5, 2);
  const cap = clamp(ceiling, 0.5, 2);
  if (cap - now < 0.01) return now;
  return Math.min(cap, Math.round((now + EARNED_PIXEL_RATIO_STEP) * 100) / 100);
}
