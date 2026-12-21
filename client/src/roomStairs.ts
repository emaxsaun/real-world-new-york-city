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
