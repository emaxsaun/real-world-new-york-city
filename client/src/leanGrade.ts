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
//   2. Settled dynamic resolution. A compact device STARTS at the
//      ratio it used to earn — the capped ceiling inside the same
//      ~1.05 Mpx backing-store budget the mobile gate was passed
//      with — because the earning window itself was the artifact:
//      grazing surfaces moired into stripes and Fred's additive
//      feet ring read saturated blue until streaming finished and
//      sustained refresh-rate frames finally bought the step up,
//      86 s after entering the city on the owner's phone
//      (2026-12-26; the ring turning light was that step landing,
//      the ring's own colour never changes). The settled state was
//      already the shipped, gate-passed state; starting there only
//      moves it earlier and skips the realloc. Sustained slowness
//      still sheds pixels first, before density. The exceptions
//      keep their old starts: lean-reduced (memory-pressure
//      history) at 1.0 and never earning, budget Android at 1.15
//      earning the rest in seconds, and a compact WebGPU opt-in at
//      1.15 (bloom masks the moire; the composite copy is not
//      priced for ceiling pixels — if it falls back to WebGL,
//      earning opens and sharpens in seconds). Anti-aliasing stays
//      the canvas MSAA the phone already had — an FXAA/SMAA pass
//      would be the full-screen pass decision 1 forbids, so the AA
//      budget is spent on real pixels instead.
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
/** A strong compact device (M-series iPad class: 8+ cores, no
 * memory-pressure history) gets a larger backing-store ceiling,
 * so its settled start (compactStartPixelRatio) is sharper. At
 * the gate ceiling a big iPad pane backs at ratio ~0.98 on a
 * DPR-2 screen, and every grazing texture in the city moires
 * into stripes (2026-12-26 retest: ceiling, lobby carpet,
 * facade band and road all striped in WebGL, WebGPU's bloom
 * smoothing the same frame over). The baseline 9th-gen iPad
 * (6 cores) and every phone (6 cores) keep the gate ceiling
 * byte for byte; the governor still steps a slow session down,
 * pixels first. */
export const STRONG_COMPACT_BACKING_PIXEL_CEILING = 1_550_000;
export function compactBackingCeiling(input: {
  hardwareConcurrency: number | null;
  leanReduced: boolean;
}): number {
  return !input.leanReduced &&
    (input.hardwareConcurrency ?? 0) >= 8
    ? STRONG_COMPACT_BACKING_PIXEL_CEILING
    : COMPACT_BACKING_PIXEL_CEILING;
}
/** The most pixel ratio a compact device may earn, however small
 * the pane: past this the MSAA samples cost more than the edges
 * they smooth at phone sizes. */
export const EARNED_PIXEL_RATIO_MAX = 1.35;
export const EARNED_PIXEL_RATIO_STEP = 0.2;
/** Sustained refresh-rate frames required per earned step. The
 * frame-rate proof is the gate, not the clock: 2.5 s at refresh
 * rate is measured headroom, and earning no longer waits for
 * streaming to finish on top of it — that wait, not the step,
 * was the 86 s of striping (2026-12-26). Only the budget and
 * WebGPU-fallback starts still earn; everyone else starts
 * settled (compactStartPixelRatio). */
export const EARN_SECONDS = 2.5;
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
  backingCeiling?: number;
}): number {
  const start = clamp(input.start, 0.5, 2);
  if (!input.eligible) return start;
  const area = Number.isFinite(input.area) && input.area > 0 ? input.area : 1;
  const dpr = clamp(input.devicePixelRatio, 1, 4);
  const backing = Number.isFinite(input.backingCeiling) &&
    (input.backingCeiling ?? 0) > 0
    ? (input.backingCeiling as number)
    : COMPACT_BACKING_PIXEL_CEILING;
  const ceiling = Math.min(
    EARNED_PIXEL_RATIO_MAX,
    dpr,
    Math.sqrt(backing / area),
  );
  return Math.max(start, Math.round(ceiling * 100) / 100);
}

/** Where a compact session starts. The ordinary phone/tablet
 * starts AT its settled ceiling — cap, display ratio and the
 * backing-store budget, whichever binds — so the first frame in
 * the city is already the sharp one and there is no settling
 * window to stripe through, however long streaming takes (the
 * window varied with load, 86 s on the timed run, because
 * earning waited for streaming to finish AND refresh-rate
 * frames on top). Lean-reduced keeps the 1.0 safety start and
 * never earns; budget Android and a compact WebGPU opt-in keep
 * 1.15 and earn the rest in seconds once frames prove headroom
 * (WebGPU only once it falls back to plain WebGL). */
export function compactStartPixelRatio(input: {
  area: number;
  devicePixelRatio: number;
  backingCeiling: number;
  leanReduced: boolean;
  budgetDevice: boolean;
  webgpuOptIn: boolean;
}): number {
  if (input.leanReduced) return 1;
  if (input.budgetDevice || input.webgpuOptIn) return 1.15;
  const area = Number.isFinite(input.area) && input.area > 0 ? input.area : 1;
  const dpr = clamp(input.devicePixelRatio, 1, 4);
  const backing = Number.isFinite(input.backingCeiling) &&
    input.backingCeiling > 0
    ? input.backingCeiling
    : COMPACT_BACKING_PIXEL_CEILING;
  const settled = Math.min(
    EARNED_PIXEL_RATIO_MAX,
    dpr,
    Math.sqrt(backing / area),
  );
  return Math.max(0.7, Math.round(settled * 100) / 100);
}

/** One earned step toward the ceiling, or the current ratio when
 * the ceiling is reached (or too close to be worth a realloc). */
export function nextEarnedPixelRatio(current: number, ceiling: number): number {
  const now = clamp(current, 0.5, 2);
  const cap = clamp(ceiling, 0.5, 2);
  if (cap - now < 0.01) return now;
  return Math.min(cap, Math.round((now + EARNED_PIXEL_RATIO_STEP) * 100) / 100);
}
