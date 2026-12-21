// Precipitation that only ever falls, and snow that lies on the ground.
//
// The winter playtest found snow drifting up as well as down. The cause
// was arithmetic, not weather: the fall was computed as elapsed time
// multiplied by a gust-varying speed, so when a gust eased, the whole
// product ran backwards — and the longer the session, the harder it
// ran. The particle cloud was also rotated as one body, which swung
// its edges up and down, and every flake shared one wrap, so the field
// thinned out and then reset all at once.
//
// Here the phase is integrated frame by frame from a speed that is
// always positive, each flake wraps on its own, and sway is horizontal
// only. Snow can slow in a lull; it cannot rise.
//
// The same sitting found people knee-deep in snow: the drift patches
// were planes floated 43 cm up to win every depth argument, which put
// them at shin height on a sidewalk whose feet stand at 6 cm, slicing
// legs off below the knee. A patch now sits a couple of centimetres
// over the surface actually sampled under its centre — asphalt and
// crosswalks poke through the way ploughed streets do, and nobody
// wades.

/** Height of the falling field, metres. */
export const PRECIP_HEIGHT = 24;

/** Fall speed in metres per second. Always positive, whatever the
 * gusts do: snow settles at a real flake's pace, rain drives. */
export function fallSpeed(kind: "snow" | "rain", heavy: boolean, gust: number): number {
  const g = Math.max(0, Math.min(1.2, Number.isFinite(gust) ? gust : 0));
  return kind === "snow" ? 1.5 + g * 0.9 + (heavy ? 0.4 : 0) : (heavy ? 15 : 10.5) + g * 1.5;
}

/** Advance the fall by one frame. Integrated, never derived from
 * elapsed time times a changing speed, so the phase is monotonic
 * between wraps however the wind breathes. */
export function advanceFall(phase: number, dt: number, speed: number): number {
  const step = Math.max(0, Math.min(0.25, Number.isFinite(dt) ? dt : 0))
    * Math.max(0, Number.isFinite(speed) ? speed : 0);
  const next = (Number.isFinite(phase) ? phase : 0) + step;
  return ((next % PRECIP_HEIGHT) + PRECIP_HEIGHT) % PRECIP_HEIGHT;
}

/** One flake's height in the field: its own start, minus the fall,
 * wrapped alone — a flake reaching the ground re-enters at the top
 * without taking the rest of the sky with it. */
export function fallingY(base: number, phase: number): number {
  const y = (base - phase) % PRECIP_HEIGHT;
  return y < 0 ? y + PRECIP_HEIGHT : y;
}

/** Horizontal sway for one flake, metres. Sideways only, by
 * construction: nothing here can lift a flake. */
export function flakeSway(seed: number, time: number, kind: "snow" | "rain", gust: number): number {
  if (kind === "rain") return Math.max(0, Math.min(1.2, gust)) * 1.6;
  return Math.sin(time * (0.7 + (seed % 5) * 0.13) + seed * 2.399963) * 0.55
    + Math.max(0, Math.min(1.2, gust)) * 1.1;
}

/** Where a drift or leaf-litter patch lies: just over the surface
 * sampled under it, layered by a few millimetres so overlapping
 * patches never share a plane. Never shin height, never a floating
 * sheet — the depth offset in the material does the rest. */
export function groundPatchY(surfaceY: number, layer: number): number {
  const y = Number.isFinite(surfaceY) ? surfaceY : 0.06;
  return y + 0.018 + (Math.abs(Math.round(layer)) % 5) * 0.004;
}

/** Snow that sits on a prop, sized by the prop it sits on.
 *
 * The old caps were one static instanced sphere for everything:
 * radius 0.55 m flattened to a disc, placed in world space where the
 * prop stood at rebuild time. A hydrant wore a 1.1 m mushroom, and
 * knocking a basket over left its white disc floating in the air
 * where the basket used to be — both in the same playtest. The bus
 * shelter, the one prop with a real roof, never got a cap at all:
 * the list asked for kind "busStop" and the prop is "bus_stop".
 *
 * A cap is now part of its prop's transform (game.ts re-poses it
 * from the prop matrix every frame, like a holiday wreath): it tips
 * with the basket, and past about fifty degrees the snow has slid
 * off, so a down basket wears nothing and nothing floats. Standing
 * the furniture back up brings the cap back with it. Sizes are the
 * props' own: a hydrant body is 0.15 m in radius with its dome top
 * at 0.86, a basket rim 0.36 at 0.95 with the tied bag to 1.03, a
 * shelter roof 1.9 by 5.0 m topping at 2.83. */
export interface SnowCapSpec {
  shape: "dome" | "slab";
  /** Centre height in prop-local metres. */
  y: number;
  /** Dome radius, before squash. */
  radius: number;
  squash: number;
  /** Slab size [x, y, z]; domes ignore it. */
  size: [number, number, number];
}
export function snowCapSpec(kind: string): SnowCapSpec | null {
  if (kind === "hydrant")
    return { shape: "dome", y: 0.83, radius: 0.14, squash: 0.6, size: [0, 0, 0] };
  if (kind === "trash")
    return { shape: "dome", y: 0.97, radius: 0.31, squash: 0.38, size: [0, 0, 0] };
  if (kind === "bus_stop")
    return { shape: "slab", y: 2.87, radius: 0, squash: 1, size: [1.7, 0.07, 4.7] };
  return null;
}
/** Past this tilt the snow has slid off. A bumped basket still
 * wearing its cap while it rocks is right; a cap stuck sideways on
 * a basket lying in the street is the floating disc again. */
export const SNOW_CAP_SHED_RAD = 0.85;
export function snowCapVisible(state: string, angle: number): boolean {
  return state !== "taken" && Number.isFinite(angle) &&
    Math.abs(angle) < SNOW_CAP_SHED_RAD;
}
