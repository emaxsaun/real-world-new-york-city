// Attached signs and the one traffic cone, kept pure so the geometry
// can be proved without a renderer.
//
// Two playtest photographs (2026-12-17) named the bugs. The St. James
// and Majestic marquees floated: the name was a tall thin plane stood
// on the front edge of a thin canopy slab, with a dark board at the
// wall and nothing at all between them — no cheeks, no top, and tie
// rods too thin and dark to see at dusk. From along West 44th Street
// you saw straight through the gap. A real Broadway marquee is a
// cabinet: a soffit you walk under, a fascia carrying the name around
// the front and both sides, a cornice on top, and the whole box
// bolted to a ledger on the wall with tie rods running back and up.
// planMarquee is that box, in metres, measured from the wall face the
// storefront solver allocated the entrance on — so canopy, name and
// door always share one centre.
//
// The cone photograph showed a proper striped cone in the player's
// hand beside a plain orange spike on the street. There were five
// cones in the game: the held one (striped, square base), DOT
// construction cones (a bare ConeGeometry), steam-vent cones (a
// barrel with a band), permit-event cones (a spike with a white box
// pushed through it — the white slab in the West 44th screenshot) and
// interior site cones (another spike). TRAFFIC_CONE is the single
// model every one of them now draws, at one size, so picking a cone
// up, carrying it, throwing it and setting it down never changes the
// object.

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));

// ---------------------------------------------------------------------------
// The traffic cone

/** Origin at the underside of the base, metres. A 28-inch street cone
 * drawn a touch stout so it reads at game distance: square rubber
 * base, truncated body (never a spike), one broad reflective collar
 * standing proud of the body, and a rolled top rim to grip. */
export const TRAFFIC_CONE = {
  height: 0.82,
  baseWidth: 0.56,
  baseHeight: 0.05,
  bodyBottom: 0.05,
  bodyTop: 0.81,
  radiusBottom: 0.205,
  radiusTop: 0.062,
  bandBottom: 0.36,
  bandTop: 0.55,
  /** How far the collar stands off the body, so it can never z-fight
   * or sink into the taper at any height. */
  bandProud: 0.007,
  rimRadius: 0.07,
  rimHeight: 0.04,
  orange: 0xd96a1e,
  baseOrange: 0xb85616,
  collar: 0xf2f0e8,
} as const;

/** Body radius at a height, following the taper exactly. */
export function trafficConeRadiusAt(y: number): number {
  const c = TRAFFIC_CONE;
  const t = clamp((y - c.bodyBottom) / (c.bodyTop - c.bodyBottom), 0, 1);
  return c.radiusBottom + (c.radiusTop - c.radiusBottom) * t;
}

/** The reflective collar as a truncated cone of its own, radii taken
 * from the body taper at its own top and bottom — a stripe that hugs
 * the cone, never a box or a cylinder pushed through it. */
export function trafficConeBand(): {
  y: number; height: number; radiusBottom: number; radiusTop: number;
} {
  const c = TRAFFIC_CONE;
  return {
    y: (c.bandBottom + c.bandTop) / 2,
    height: c.bandTop - c.bandBottom,
    radiusBottom: trafficConeRadiusAt(c.bandBottom) + c.bandProud,
    radiusTop: trafficConeRadiusAt(c.bandTop) + c.bandProud,
  };
}

/** Item-space offset: carried, thrown and room props keep the origin
 * every other item uses (near the middle, base about 0.44 below it),
 * so the shared ground-origin geometry grips and rests where the old
 * held cone did. */
export const TRAFFIC_CONE_ITEM_Y = -0.44;

/** Lift for a toppling ground cone rotated about its base: upright it
 * stands on the street, on its side its axis rides one body radius
 * up instead of sinking half the cone into the asphalt. */
export function trafficConeTiltLift(tilt: number): number {
  return Math.sin(clamp(Math.abs(tilt), 0, Math.PI / 2)) * 0.17;
}

/** One dynamic street cone, whether DOT construction or a permitted
 * event put it there. The spawn is remembered separately from the
 * current position so a live-feed refresh can find the same object
 * after it has been knocked along — or leave it gone after pickup. */
export interface TrafficConeState {
  id: string;
  spawnX: number;
  spawnZ: number;
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  tilt: number;
  tiltV: number;
  dirX: number;
  dirZ: number;
  spin: number;
  taken?: boolean;
}

export interface TrafficConeSpawn {
  id: string;
  x: number;
  z: number;
  /** The mapped road centreline point, when the curb offset turns out
   * to be inside a loaded footprint and the cone needs its road back. */
  roadX?: number;
  roadZ?: number;
}

export const TRAFFIC_CONE_PICKUP_RANGE = 3.4;
/** Closer than this, two live-feed cones are the same physical cone.
 * DOT commonly carries several permits for one block; at Times Square
 * on 2026-12-17, 90 records described 32 segments and stacked as
 * many as ten identical cones in one place. */
export const TRAFFIC_CONE_MIN_SPACING = 6.5;

export function trafficConeSpawnId(context: string, x: number, z: number): string {
  return `${context}:${Math.round(x * 2) / 2},${Math.round(z * 2) / 2}`;
}

/**
 * Construction cones from DOT permit lines, without permit duplicates.
 *
 * Segments are canonicalised before any cone is placed, so record
 * order and a reversed duplicate cannot move the line to the other
 * curb on the next refresh. A spatial pass then removes overlaps from
 * subsegments and intersections. The cap is spent nearest the player,
 * not on whichever records Socrata happened to return first.
 */
export function constructionTrafficConeSpawns(
  lines: readonly (readonly (readonly [number, number])[])[],
  center: { x: number; z: number },
  cap = 240,
): TrafficConeSpawn[] {
  const segments = new Map<string, [[number, number], [number, number]]>();
  for (const line of lines) {
    for (let i = 0; i + 1 < line.length; i++) {
      const rawA = line[i];
      const rawB = line[i + 1];
      if (!rawA || !rawB || ![...rawA, ...rawB].every(Number.isFinite)) continue;
      const a: [number, number] = [rawA[0], rawA[1]];
      const b: [number, number] = [rawB[0], rawB[1]];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) <= 4) continue;
      const ordered = a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1])
        ? [a, b] as [[number, number], [number, number]]
        : [b, a] as [[number, number], [number, number]];
      const key = ordered.flat().map((v) => Math.round(v * 10) / 10).join(",");
      if (!segments.has(key)) segments.set(key, ordered);
    }
  }

  const spawns: TrafficConeSpawn[] = [];
  const grid = new Map<string, TrafficConeSpawn[]>();
  const cell = TRAFFIC_CONE_MIN_SPACING;
  const tooClose = (x: number, z: number) => {
    const gx = Math.floor(x / cell);
    const gz = Math.floor(z / cell);
    for (let ix = gx - 1; ix <= gx + 1; ix++) {
      for (let iz = gz - 1; iz <= gz + 1; iz++) {
        if ((grid.get(`${ix},${iz}`) ?? []).some((q) =>
          Math.hypot(q.x - x, q.z - z) < TRAFFIC_CONE_MIN_SPACING)) return true;
      }
    }
    return false;
  };
  for (const key of [...segments.keys()].sort()) {
    const segment = segments.get(key);
    if (!segment) continue;
    const [a, b] = segment;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (b[0] - a[0]) / len;
    const dz = (b[1] - a[1]) / len;
    for (let d = 5; d < len; d += 15) {
      const roadX = a[0] + dx * d;
      const roadZ = a[1] + dz * d;
      const x = roadX - dz * 3.4;
      const z = roadZ + dx * 3.4;
      if (tooClose(x, z)) continue;
      const spawn = { id: trafficConeSpawnId("construction", x, z), x, z, roadX, roadZ };
      spawns.push(spawn);
      const gridKey = `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
      const list = grid.get(gridKey) ?? [];
      list.push(spawn);
      grid.set(gridKey, list);
    }
  }
  return spawns
    .sort((a, b) => Math.hypot(a.x - center.x, a.z - center.z) -
      Math.hypot(b.x - center.x, b.z - center.z) || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, cap));
}

/**
 * Reconcile a fresh live-feed spawn list with the cones already met
 * this session. Exact ids win; a representative that shifts a little
 * when overlapping permits change is still found by its spawn. Taken
 * cones stay taken, knocked cones stay where physics left them, and
 * only genuinely new spawns are created.
 */
export function reconcileTrafficCones(
  memory: Map<string, TrafficConeState>,
  spawns: readonly TrafficConeSpawn[],
  yFor: (x: number, z: number) => number,
): TrafficConeState[] {
  const used = new Set<TrafficConeState>();
  const out: TrafficConeState[] = [];
  for (const spawn of spawns) {
    const context = spawn.id.split(":")[0];
    let cone = memory.get(spawn.id);
    if (!cone || used.has(cone)) {
      cone = [...memory.values()]
        .filter((q) => !used.has(q) && q.id.split(":")[0] === context)
        .map((q) => ({ q, d: Math.hypot(q.spawnX - spawn.x, q.spawnZ - spawn.z) }))
        .filter((q) => q.d < TRAFFIC_CONE_MIN_SPACING)
        .sort((a, b) => a.d - b.d)[0]?.q;
    }
    if (!cone) {
      cone = {
        id: spawn.id, spawnX: spawn.x, spawnZ: spawn.z,
        x: spawn.x, z: spawn.z, y: yFor(spawn.x, spawn.z),
        vx: 0, vz: 0, tilt: 0, tiltV: 0, dirX: 1, dirZ: 0, spin: 0,
      };
      memory.set(cone.id, cone);
    } else if (!cone.taken) {
      const untouched = cone.x === cone.spawnX && cone.z === cone.spawnZ &&
        cone.tilt === 0 && cone.vx === 0 && cone.vz === 0 && cone.tiltV === 0;
      if (untouched) {
        // A tile streaming in can prove the curb offset was inside a
        // footprint and move the honest spawn back to the road. Only
        // an untouched cone follows; physics and the player outrank
        // a feed refresh.
        cone.spawnX = spawn.x;
        cone.spawnZ = spawn.z;
        cone.x = spawn.x;
        cone.z = spawn.z;
      }
      cone.y = yFor(cone.x, cone.z);
    }
    used.add(cone);
    out.push(cone);
  }
  return out;
}

export function trafficConeInReach(
  cone: TrafficConeState,
  x: number,
  z: number,
  y: number,
  range = TRAFFIC_CONE_PICKUP_RANGE,
): boolean {
  return !cone.taken && Math.hypot(cone.x - x, cone.z - z) < range &&
    Math.abs(cone.y - y) < 3;
}

/** Advance one knocked street cone. Construction and permit-event
 * cones share this exactly, so neither is scenery. */
export function stepTrafficCone(cone: TrafficConeState, dt: number): boolean {
  if (cone.taken || Math.abs(cone.vx) + Math.abs(cone.vz) + Math.abs(cone.tiltV) < 0.01) {
    return false;
  }
  cone.x += cone.vx * dt;
  cone.z += cone.vz * dt;
  const friction = Math.max(0, 1 - dt * 3.2);
  cone.vx *= friction;
  cone.vz *= friction;
  cone.tilt = Math.min(1.48, cone.tilt + cone.tiltV * dt);
  cone.tiltV = cone.tilt >= 1.48 ? 0 : cone.tiltV + dt * 7;
  return true;
}

// ---------------------------------------------------------------------------
// The theatre marquee

export interface MarqueePlan {
  /** Cabinet width along the wall, inside the allocated front. */
  width: number;
  /** How far the cabinet projects from the wall face. */
  depth: number;
  /** Back of the cabinet, negative: embedded in the wall, so no
   * viewing angle finds a gap. */
  back: number;
  soffitY: number;
  faceBottom: number;
  faceHeight: number;
  topY: number;
  /** Where the tie rods meet the wall, or null when the mapped
   * building is too low to carry them honestly. */
  rodWallY: number | null;
  /** Tie-rod positions along the cabinet, from its centre. */
  rodAlongs: number[];
}

/**
 * Is this mapped building a theatre, whatever one field says?
 *
 * The 22-front audit found the regression this guards: OpenStreetMap
 * maps the New Amsterdam and the Belasco as `kind: "yes"`, so a
 * kind-only marquee rule took their photographs away and gave them
 * nothing back. Their mapped use and PLUTO tax-lot class (J is
 * theatres, except J6 television studios) say what they are, and a
 * theatre place of the same name is the same fact from the other side.
 */
export function isTheatreBuilding(
  b: { kind: string; use?: string | null; cls?: string | null; name: string | null },
  theatrePlaceNames: ReadonlySet<string>,
): boolean {
  if (!b.name) return false;
  return b.kind === "theatre" || b.kind === "cinema" ||
    b.use === "theatre" || b.use === "cinema" ||
    /^J[1-57-9]$/.test(b.cls ?? "") ||
    theatrePlaceNames.has(b.name);
}

/** The marquee texture is 1024x200; the fascia follows its aspect so
 * the name is never stretched into a billboard or squeezed flat. */
export const MARQUEE_FACE_ASPECT = 1024 / 200;

/**
 * Plan one marquee cabinet over an entrance.
 *
 * `frontWidth` is the storefront solver's allocated width when
 * `anchored`, otherwise the mapped wall's length. The cabinet never
 * outruns the front it belongs to, never rises past the mapped roof,
 * and is refused outright when the building cannot carry it — a
 * missing marquee reads better than one floating over a low roof.
 */
export function planMarquee(
  frontWidth: number,
  buildingHeight: number,
  anchored: boolean,
): MarqueePlan | null {
  if (!Number.isFinite(frontWidth) || !Number.isFinite(buildingHeight)) return null;
  const width = Math.min(
    anchored ? Math.min(11.5, frontWidth * 0.94)
      : clamp(frontWidth * 0.62, 5.5, 11.5),
    frontWidth - 0.3,
  );
  if (width < 2.8) return null;
  // Soffit clear of the doors and of a tall player, fascia above it.
  const soffitY = 3.68;
  const trim = 0.14;
  const cornice = 0.16;
  const maxFace = buildingHeight - 0.35 - (soffitY + trim + cornice);
  if (maxFace < 0.55) return null;
  const faceHeight = Math.min(
    clamp(width / MARQUEE_FACE_ASPECT, 0.82, 1.72),
    maxFace,
  );
  const faceBottom = soffitY + trim;
  const topY = faceBottom + faceHeight + cornice;
  const rodWallY = Math.min(buildingHeight - 0.35, topY + 1.9);
  return {
    width,
    depth: 2.35,
    back: -0.18,
    soffitY,
    faceBottom,
    faceHeight,
    topY,
    rodWallY: rodWallY > topY + 0.45 ? rodWallY : null,
    rodAlongs: width > 7.5
      ? [-width * 0.42, 0, width * 0.42]
      : [-width * 0.42, width * 0.42],
  };
}
