// Walkable stairs inside a room. The interior floor used to be one
// level, so a drawn staircase could only be a solid block with an
// invisible wall at its foot. A ramp is a smooth height over the
// drawn treads (the same trick the street stoops use), flat across
// its landing, and only inside its own rails.

export interface RoomRamp {
  /** Center across the room, and walkable half-width. */
  u: number; hw: number;
  /** Foot and top along the room; the surface runs foot..end. */
  v0: number; v1: number; end: number;
  y0: number; y1: number;
}

export function onRamp(ramp: RoomRamp, u: number, v: number, pad = 0): boolean {
  return Math.abs(u - ramp.u) <= ramp.hw + pad &&
    v >= Math.min(ramp.v0, ramp.end) - pad && v <= Math.max(ramp.v0, ramp.end) + pad;
}

export function roomFloorY(ramps: RoomRamp[] | undefined, u: number, v: number, base: number): number {
  let y = base;
  for (const ramp of ramps ?? []) {
    if (!onRamp(ramp, u, v)) continue;
    const span = ramp.v1 - ramp.v0;
    const t = span === 0 ? 1 : Math.min(1, Math.max(0, (v - ramp.v0) / span));
    y = Math.max(y, ramp.y0 + (ramp.y1 - ramp.y0) * t);
  }
  return y;
}

/** The theatre rake's centre aisle. The row platforms are real
 * raised floors — tops at 0.24 + row * 0.03, z = 6.5 - row * 1.55,
 * 1.25 deep, solid under the seats and open down the middle — so
 * the aisle used to bury the player to the knee by the front row
 * (the rug-clip audit, 2026-12-21). One short ramp per row, rising
 * over the gap before it and flat across its top; roomFloorY takes
 * the highest, so overlapping approaches never dip. The aisle the
 * solids leave is |u| < 1.48, and the seats at +-2.1 stay off it,
 * so sitting is exactly what it was. */
export function theatreAisleRamps(feetY: number): RoomRamp[] {
  const ramps: RoomRamp[] = [];
  for (let row = 0; row < 7; row++) {
    const z = 6.5 - row * 1.55;
    const y1 = 0.24 + row * 0.03 + 0.028; // root on the platform top
    ramps.push({
      u: 0, hw: 1.6, v0: z + 0.95, v1: z + 0.35, end: z - 0.75,
      y0: row === 0 ? feetY : y1 - 0.03, y1,
    });
  }
  return ramps;
}

/** People who are not the player stay off the treads: they have no
 * stair height of their own, and a commuter sunk in the marble is
 * worse than one who walks around it. */
export function rampsBlock(ramps: RoomRamp[] | undefined, u: number, v: number): boolean {
  return (ramps ?? []).some((ramp) => onRamp(ramp, u, v, 0.35));
}

/** A helical ramp around a central void — the Guggenheim's
 * spiral gallery. The same (u, v) point stands under several
 * turns at once, so the surface cannot be a pure function of
 * position: it is the turn nearest the feet's current height,
 * continuity-gated like every modeled stair. Walking the ramp,
 * each frame's height hands the next frame its turn; standing
 * on the rotunda floor under the ramp, no turn is within reach
 * and the floor answers. The seam where the angle wraps is
 * where the turn index shifts, and the nearest-height rule
 * crosses it without a step. */
export interface SpiralRamp {
  /** Walkable annulus, metres from the room centre. */
  innerR: number; outerR: number;
  /** Full turns from the foot to the top landing. */
  turns: number;
  /** Height gained per full turn. */
  risePerTurn: number;
  /** Angle of the ramp foot, atan2(v, u) convention. Height
   * grows as the angle increases from here. */
  startAngle: number;
  /** Feet height at the foot (the room's floor level). */
  baseY: number;
}

/** Candidate feet heights over a point: one per turn whose
 * ramp passes over it, foot to top. Empty off the annulus. */
export function spiralCandidates(
  spiral: SpiralRamp, u: number, v: number,
): number[] {
  const r = Math.hypot(u, v);
  if (r < spiral.innerR || r > spiral.outerR) return [];
  const twoPi = Math.PI * 2;
  let rel = (Math.atan2(v, u) - spiral.startAngle) % twoPi;
  if (rel < 0) rel += twoPi;
  const frac = rel / twoPi;
  const out: number[] = [];
  for (let k = 0; k < spiral.turns; k++)
    out.push(spiral.baseY + (k + frac) * spiral.risePerTurn);
  // The top landing: the last turn arrives back over the foot.
  if (frac < 0.08)
    out.push(spiral.baseY + spiral.turns * spiral.risePerTurn);
  return out;
}

/** Feet height at a point given where the feet already are:
 * the nearest turn within one continuity window, else the
 * room floor. The window clears a frame's climb at any run
 * speed and refuses every other turn (a full rise away). */
export function spiralFloorY(
  spiral: SpiralRamp, u: number, v: number,
  base: number, currentY: number,
): number {
  let best: number | null = null;
  for (const y of spiralCandidates(spiral, u, v)) {
    if (Math.abs(y - currentY) > 1.6) continue;
    if (best == null || Math.abs(y - currentY) < Math.abs(best - currentY))
      best = y;
  }
  return best ?? base;
}

/** On the ramp (feet above the floor it winds over), the
 * parapet and the outer wall bound the walk to the annulus:
 * nobody steps off a turn into the void or through the art
 * wall. At floor level the same ground is open rotunda. */
export function spiralClamp(
  spiral: SpiralRamp, u: number, v: number, currentY: number,
): { u: number; v: number } {
  if (currentY <= spiral.baseY + 0.55) return { u, v };
  const r = Math.hypot(u, v);
  if (r < 0.001) return { u, v };
  const clamped = Math.min(spiral.outerR - 0.38,
    Math.max(spiral.innerR + 0.38, r));
  if (clamped === r) return { u, v };
  return { u: u / r * clamped, v: v / r * clamped };
}
