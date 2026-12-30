// Renderer mode + dynamic resolution, from the native Bike NYC
// measurements in the owner's Chrome on his M4 (2026-12-29;
// docs/perf/BIKE-NYC-MEASUREMENTS.md). Their numbers, verbatim:
// Perry spawn WebGPU High world 1495x736 shown 2592x1275, 57 fps,
// 1561 MB; Times Square world 2073x1020 shown 3456x1700, 60 fps,
// 1611 MB; 6th Ave world 1301x640, 120 fps, 1612 MB. Film is the
// only 1:1 tier (54 fps, 2354 MB); Low 120 fps/1242 MB, Standard
// 60/1532 MB. So smoothness there is three transferable techniques,
// implemented here in our own code: (1) WebGPU when the machine can
// do it, WebGL otherwise, the player's switch persisted; (2) the
// world renders at roughly half the displayed pixels and a scaler
// trades resolution to protect the frame rate — never 1:1 by
// default; (3) a large resident world (~1.6 GB) with no per-block
// unload, density tuned by location. Nothing of theirs is copied.
//
// Honesty note the UI repeats: our WebGPU path presents the WebGL
// city through a WGSL grade (phaseH.ts/webgpuComposite.ts); the
// scene itself is not yet a WebGPU scene graph. Auto therefore
// means "WebGPU presentation + detail layer where the device can,
// plain WebGL where it cannot", with the dynamic scaler doing the
// frame-protection work on both paths.

export type RendererMode = "auto" | "webgpu" | "webgl";

/** Stored preference -> mode. Legacy "on"/"off" (the old opt-in
 * toggle) migrate to the explicit choice the player made; no
 * stored value is Auto, the restored default. */
export function parseRendererMode(stored: string | null): RendererMode {
  if (stored === "auto" || stored === "webgpu" || stored === "webgl") {
    return stored;
  }
  if (stored === "on") return "webgpu";
  if (stored === "off") return "webgl";
  return "auto";
}

/** Whether this session should attempt WebGPU presentation.
 * Auto attempts it on every tier that is eligible (laptop, tablet
 * and phone alike — eligibility, software-GPU refusal and the
 * memory-pressure hold stay phaseH.ts's call); a failed attempt
 * falls back to WebGL for the session and the preference stands.
 * Explicit WebGL never allocates WebGPU. */
export function rendererAttemptsWebGpu(input: {
  mode: RendererMode;
  eligible: boolean;
  forceOff: boolean;
}): boolean {
  if (input.forceOff) return false;
  if (input.mode === "webgl") return false;
  return input.eligible;
}

// --- dynamic resolution ------------------------------------------------------

/** Desktop world-pixel ceiling at home ratio. Measured High-tier
 * worlds were 1.10-2.11 Mpx; 2.15 Mpx is the top of that range,
 * not the old 5.2 Mpx backing budget (which paid Film-tier pixels
 * for a High-tier frame). */
export const DESKTOP_WORLD_PIXEL_CEILING = 2_150_000;
/** The world never renders past this fraction of the displayed
 * (device) pixels at home: measured 0.50-0.60, with headroom to
 * climb back toward when frames are cheap. */
export const WORLD_TO_SHOWN_CEILING = 0.68;

/** Home pixel ratio for a desktop pane: the world-pixel ceiling
 * and the shown-fraction ceiling, whichever binds, floored so a
 * huge external display still reads as itself. A small pane keeps
 * a sharper ratio inside the same pixel budget. */
export function desktopHomePixelRatio(input: {
  areaCssPx: number;
  devicePixelRatio: number;
}): number {
  const area = Number.isFinite(input.areaCssPx) && input.areaCssPx > 0
    ? input.areaCssPx : 1;
  const dpr = Number.isFinite(input.devicePixelRatio) &&
    input.devicePixelRatio > 0 ? input.devicePixelRatio : 1;
  const byBudget = Math.sqrt(DESKTOP_WORLD_PIXEL_CEILING / area);
  const byShown = dpr * WORLD_TO_SHOWN_CEILING;
  return Math.round(Math.max(0.85, Math.min(dpr, byBudget, byShown)) * 100) / 100;
}

/** Scaler floor: how far resolution may trade to protect 60.
 * Desktop spends to ~62% of home (the measured scaler's range);
 * phone keeps a higher floor — its budgets are the protected
 * gate, and its measured comparison world was ~0.34 Mpx, a ratio
 * near 0.8 on that screen, so 0.72 is already past it. */
export function dynamicPixelFloor(input: {
  homeRatio: number;
  phoneOrLowPower: boolean;
}): number {
  if (input.phoneOrLowPower) return 0.72;
  const home = Number.isFinite(input.homeRatio) ? input.homeRatio : 1;
  return Math.round(Math.max(0.62, home * 0.62) * 100) / 100;
}

/** One scaler step down, sized by how far past the line the frame
 * EMA sits: marginal slowness trims, severe slowness (the 6-9 fps
 * drive) moves in a few bites instead of a minute of 0.08 steps.
 * Bounded so one step never reads as a cliff. */
export function dynamicPixelStep(frameEmaMs: number): number {
  if (!Number.isFinite(frameEmaMs)) return 0.08;
  if (frameEmaMs > 40) return 0.16;
  if (frameEmaMs > 26) return 0.12;
  if (frameEmaMs > 21) return 0.09;
  return 0.06;
}

/** Recovery: climb back only on real headroom (under 15.5 ms,
 * not merely under the degrade line) so the scaler cannot flap
 * around 60, and climb in slightly larger steps than it used to
 * so a dense block costs seconds of softness, not a session. */
export const DYNAMIC_RECOVERY_EMA_MS = 15.5;
export const DYNAMIC_RECOVERY_SECONDS = 2.5;
export const DYNAMIC_RECOVERY_STEP = 0.08;

// --- location-tuned density ----------------------------------------------------

/** Density profile by what the mapped ground actually is, the
 * measured pattern: a brownstone residential street is quiet
 * people, continuous parked cars and trees; a commercial/plaza
 * block is the crowd; an avenue is traffic. Multipliers ride the
 * existing urban/time scales and never cross the quality caps. */
export interface LocationDensity {
  ped: number;
  traffic: number;
  kind: "residential" | "commercial" | "mixed";
}

export function locationDensity(input: {
  residentialShare: number;
  commercialShare: number;
  places: number;
}): LocationDensity {
  const res = Number.isFinite(input.residentialShare)
    ? Math.max(0, Math.min(1, input.residentialShare)) : 0;
  const com = Number.isFinite(input.commercialShare)
    ? Math.max(0, Math.min(1, input.commercialShare)) : 0;
  if (res >= 0.55 && com < 0.3) {
    // Perry-Street class: sparse agents, the street furniture and
    // parked rows carry the realism instead of a pasted crowd.
    return { ped: 0.55, traffic: 0.72, kind: "residential" };
  }
  if (com >= 0.4 || input.places >= 90) {
    // Herald/Times class: the crowd is the place.
    return { ped: 1.12, traffic: 1.0, kind: "commercial" };
  }
  return { ped: 0.85, traffic: 0.9, kind: "mixed" };
}
