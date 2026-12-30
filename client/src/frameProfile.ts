// Per-frame cost profile (2026-12-29; retained instrumentation).
//
// The owner saw chop running on foot, which is steady-state frame
// cost, not tile arrival. This module is the honest meter for that:
// section
// EMAs measured on the main thread around the real update blocks,
// renderer draw/triangle counts read after the real render, shadow
// re-render rate, and long-frame counts. No targets, no estimates —
// every number is measured in the session that shows it, so the
// City Guide diagnostics and the FPS counter can name the top cost
// on the player's own machine instead of guessing from a desk.

export type FrameSection =
  | "streaming" | "traffic" | "people" | "sim" | "cameraHud" | "render";

export interface FrameProfileSnapshot {
  /** EMA milliseconds per section (main-thread submit time). */
  sections: Record<FrameSection, number>;
  /** EMA of the whole JS frame (sections summed by construction). */
  jsMs: number;
  drawCalls: number;
  triangles: number;
  /** Shadow-map re-renders per second, EMA. */
  shadowPerSec: number;
  /** Frames over 25 ms / over 50 ms since play started. */
  long25: number;
  long50: number;
  frames: number;
  /** Section names sorted by cost, dearest first. */
  ranked: FrameSection[];
}

const SECTIONS: FrameSection[] = [
  "streaming", "traffic", "people", "sim", "cameraHud", "render",
];

export class FrameProfile {
  private ema: Record<FrameSection, number> = {
    streaming: 0, traffic: 0, people: 0, sim: 0, cameraHud: 0, render: 0,
  };
  private shadowEma = 0;
  private drawCalls = 0;
  private triangles = 0;
  long25 = 0;
  long50 = 0;
  frames = 0;

  /** Record one section's measured milliseconds. EMA alpha 0.06:
   * about a third of a second of memory at 60 fps — steady enough
   * to read, quick enough to follow Seventh Avenue into a side
   * street. Non-finite samples are refused, never averaged in. */
  add(section: FrameSection, ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) return;
    const prev = this.ema[section];
    this.ema[section] = prev === 0 ? ms : prev * 0.94 + ms * 0.06;
  }

  /** One presented frame: interval for the long-frame counts,
   * renderer counts from the render that just happened, and
   * whether this frame re-rendered the shadow map. */
  frame(intervalMs: number, drawCalls: number, triangles: number,
    shadowRendered: boolean): void {
    if (!Number.isFinite(intervalMs) || intervalMs <= 0 || intervalMs >= 250) return;
    this.frames++;
    if (intervalMs > 25) this.long25++;
    if (intervalMs > 50) this.long50++;
    if (Number.isFinite(drawCalls) && drawCalls > 0) this.drawCalls = drawCalls;
    if (Number.isFinite(triangles) && triangles > 0) this.triangles = triangles;
    const rate = shadowRendered ? 1000 / intervalMs : 0;
    this.shadowEma = this.frames === 1 ? rate : this.shadowEma * 0.94 + rate * 0.06;
  }

  /** EMA JS cost of a frame outside tile streaming, allocation-
   * free: the reserve the build-slice budget (streamPerf.ts)
   * subtracts from the 16.7 ms frame. Zero until measured. */
  nonStreamingJsMs(): number {
    return this.ema.traffic + this.ema.people + this.ema.sim +
      this.ema.cameraHud + this.ema.render;
  }

  snapshot(): FrameProfileSnapshot {
    const sections = { ...this.ema };
    const ranked = [...SECTIONS].sort((a, b) => sections[b] - sections[a]);
    return {
      sections,
      jsMs: SECTIONS.reduce((n, s) => n + sections[s], 0),
      drawCalls: this.drawCalls,
      triangles: this.triangles,
      shadowPerSec: this.shadowEma,
      long25: this.long25,
      long50: this.long50,
      frames: this.frames,
      ranked,
    };
  }
}

const LABELS: Record<FrameSection, string> = {
  streaming: "map streaming",
  traffic: "traffic",
  people: "people",
  sim: "gameplay",
  cameraHud: "camera+HUD",
  render: "render submit",
};

/** One diagnostics line naming the costs dearest-first, e.g.
 * "people 3.1 ms · traffic 2.4 ms · render submit 2.0 ms".
 * Sections under 0.05 ms are noise and leave no text. */
export function frameProfileLine(snap: FrameProfileSnapshot): string {
  const parts = snap.ranked
    .filter((s) => snap.sections[s] >= 0.05)
    .map((s) => `${LABELS[s]} ${snap.sections[s].toFixed(1)} ms`);
  return parts.length ? parts.join(" · ") : "frame profile warming up";
}

/** Measured fps from the frame-interval EMA the governor judges.
 * Zero until a real interval exists; capped at 240 so a 1 ms
 * tab-switch artifact never headlines as a frame rate. */
export function frameRateFromEma(frameEmaMs: number): number {
  if (!Number.isFinite(frameEmaMs) || frameEmaMs <= 0) return 0;
  return Math.min(240, Math.round(1000 / frameEmaMs));
}
