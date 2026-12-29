// Iconic structure anchors in the world's meter space (x east, z south,
// origin at Times Square). Bridge axes and landmark centers were read from
// the named OpenStreetMap ways themselves on 2026-12-15 — the George
// Washington, Brooklyn, Williamsburg, Manhattan, Queensboro, Robert F.
// Kennedy and Verrazzano-Narrows highway ways, and Nominatim lookups for
// the Vessel, Statue of Liberty, Empire State, Chrysler, Flatiron, One
// World Trade Center, Yankee Stadium, the Cyclone, the Parachute Jump and
// the Unisphere. Map data (c) OpenStreetMap contributors (ODbL).
//
// The decks the player drives on are always the live mapped centerlines;
// this file only says where the towers, cables and crowns belong, and how
// high a named deck rides. Heights are the familiar published roadway
// heights rounded to game scale, not a survey.

export interface BridgeStructure {
  name: string;
  /** Axis endpoints from the mapped highway ways. */
  a: [number, number];
  b: [number, number];
  deck: number;
  /** Half the distance between the two cable/truss planes. */
  half: number;
  kind: "suspension" | "cantilever" | "truss" | "stone";
  /** Tower positions as fractions along the axis. */
  towers: number[];
  towerTop: number;
  color: number;
  /** Brooklyn's Gothic stone towers get arches, not steel legs. */
  stone?: boolean;
}

export const BRIDGE_STRUCTURES: BridgeStructure[] = [
  {
    name: "George Washington Bridge",
    a: [2089, -10596], b: [3720, -10185], deck: 62, half: 17,
    kind: "suspension", towers: [0.16, 0.8], towerTop: 184, color: 0x6d747c,
  },
  {
    name: "Brooklyn Bridge",
    a: [-1284, 5446], b: [-545, 6198], deck: 39, half: 13,
    kind: "stone", towers: [0.24, 0.76], towerTop: 84, color: 0x9a8b78, stone: true,
  },
  {
    name: "Williamsburg Bridge",
    a: [563, 4733], b: [1720, 5170], deck: 41, half: 15,
    kind: "suspension", towers: [0.2, 0.78], towerTop: 102, color: 0x7a6a62,
  },
  {
    name: "Manhattan Bridge",
    a: [-795, 4817], b: [-72, 6528], deck: 41, half: 15,
    kind: "suspension", towers: [0.27, 0.72], towerTop: 102, color: 0x5d6b74,
  },
  {
    name: "Queensboro Bridge",
    a: [1984, -214], b: [3678, 732], deck: 40, half: 20,
    kind: "cantilever", towers: [0.14, 0.4, 0.64, 0.88], towerTop: 96, color: 0x707a80,
  },
  {
    // The Hell Gate suspension span, Astoria to Wards Island.
    name: "Robert F. Kennedy Bridge",
    a: [4756, -2776], b: [5173, -2054], deck: 36, half: 15,
    kind: "suspension", towers: [0.18, 0.82], towerTop: 96, color: 0x66707a,
  },
  {
    // The Bronx truss span of the same crossing.
    name: "Robert F. Kennedy Bridge Bronx span",
    a: [4717, -2816], b: [5166, -3827], deck: 34, half: 14,
    kind: "truss", towers: [0.22, 0.55, 0.85], towerTop: 62, color: 0x66707a,
  },
  {
    name: "Verrazzano-Narrows Bridge",
    a: [-6222, 17376], b: [-4036, 16448], deck: 69, half: 17,
    kind: "suspension", towers: [0.14, 0.84], towerTop: 211, color: 0x7c858e,
  },
];

/** Deck height for a named mapped structure, or null for the generic
 * viaduct treatment. Levels matter: the George Washington's lower deck
 * and Brooklyn's promenade are different places to be. */
export function namedDeckHeight(
  name: string | null,
  cls: string,
  layer: number,
): number | null {
  if (!name) return null;
  const n = name.toLowerCase();
  const ped = ["footway", "cycleway", "path", "steps", "pedestrian"].includes(cls);
  if (n.includes("george washington bridge") || n === "southwalk" || n === "north walk") {
    return n.includes("lower") ? 54 : 62;
  }
  if (n.includes("brooklyn bridge")) return ped ? 45 : 39;
  if (n.includes("williamsburg bridge")) return ped ? 47 : 41;
  if (n.includes("manhattan bridge")) return ped ? 45 : 41;
  if (n.includes("queensboro bridge")) return layer >= 3 ? 47 : layer === 1 ? 35 : 40;
  if (n.includes("robert f. kennedy bridge") || n.includes("triborough")) return 36;
  if (n.includes("verrazzano")) return layer >= 3 ? 69 : 61;
  if (n.includes("throgs neck bridge")) return 43;
  if (n.includes("bronx") && n.includes("whitestone")) return 41;
  if (n.includes("henry hudson bridge")) return 43;
  if (n.includes("kosciuszko bridge")) return 38;
  if (n.includes("goethals bridge")) return 43;
  if (n.includes("bayonne bridge")) return 46;
  if (n.includes("outerbridge")) return 43;
  if (n.includes("marine parkway") || n.includes("gil hodges")) return 17;
  if (n.includes("cross bay")) return 15;
  if (n.includes("macombs dam") || n.includes("university heights") || n.includes("washington bridge")) return 24;
  if (n.includes("high bridge")) return 42;
  if (n.includes("high line")) return 9;
  if (n.includes("brooklyn heights promenade")) return 14;
  return null;
}

export interface LandmarkAnchor {
  id: string;
  x: number;
  z: number;
}

export const LANDMARK_ANCHORS: LandmarkAnchor[] = [
  { id: "vessel", x: -1393, z: 468 },
  { id: "liberty", x: -4979, z: 7653 },
  { id: "empire", x: -13, z: 1064 },
  { id: "chrysler", x: 856, z: 712 },
  { id: "flatiron", x: -349, z: 1886 },
  { id: "owtc", x: -2335, z: 5009 },
  { id: "yankee", x: 4973, z: -7969 },
  // OSM way 604023701, read 2026-12-15.
  { id: "citi-field", x: 11783, z: 108 },
  { id: "cyclone", x: 657, z: 20420 },
  { id: "parachute", x: 93, z: 20596 },
  // OSM node 4080306783, read 2026-12-15.
  { id: "wonder-wheel", x: 536, z: 20478 },
  { id: "unisphere", x: 11841, z: 1293 },
  { id: "union-square", x: -407, z: 2445 },
  { id: "alamo", x: -465, z: 3130 },
  // OSM node 4778356621, Hayden Planetarium in the Rose Center.
  { id: "amnh", x: 1027, z: -2605 },
  // Overture place point, Solomon R. Guggenheim Museum, 1071 Fifth
  // Avenue (read from the shipped extract 2026-12-26).
  { id: "guggenheim", x: 2223, z: -2784 },
  // OSM relation 3698894 outer ring vertex at the Great Hall
  // entrance, 1000 Fifth Avenue (read 2026-12-27); the Tier 1
  // front recipe stands in this facade's own frame
  // (entranceSteps.ts MET_FRAME).
  { id: "met", x: 1941, z: -2376 },
  // Tier 1 entrance recipes, 2026-12-28: mapped main-entrance
  // nodes (NYPL OSM node 1634448982, Brooklyn Museum OSM node
  // 13162999856) and the Federal Hall front-edge midpoint
  // (OSM way 109337830); frames in entranceSteps.ts.
  { id: "nypl", x: 315, z: 555 },
  { id: "brooklyn-museum", x: 1826, z: 9623 },
  { id: "federal-hall", x: -2099, z: 5633 },
  // Tier 1 entrance recipes, 2026-12-28 (fourth batch):
  // mapped main-entrance nodes (City Hall OSM node
  // 9368527083 on way 575213527, Low Library OSM node
  // 3347295524 on way 274995757) and the NYSE Broad Street
  // facade midpoint (OSM way 278053530); frames in
  // entranceSteps.ts.
  { id: "city-hall", x: -1736, z: 5049 },
  { id: "low-library", x: 1980, z: -5565 },
  { id: "nyse", x: -2186, z: 5662 },
  // Stadium shells, 2026-12-28: footprint centers read from
  // the mapped outlines themselves (Barclays OSM relation
  // 8610205, Arthur Ashe OSM way 284859611). The modeled
  // exteriors stand on those footprints; the anchors only say
  // which tile owns the shell.
  { id: "barclays", x: 856, z: 8398 },
  { id: "arthur-ashe", x: 11675, z: 903 },
  // Tier 1 entrance recipes, 2026-12-28 (fifth batch):
  // mapped main-entrance node (Brooklyn Central Library OSM
  // node 6168939576 on way 250229992) and facade-edge
  // midpoints (St. Patrick's OSM way 266010379, Grant's Tomb
  // OSM way 271922197); frames in entranceSteps.ts.
  { id: "bpl-central", x: 1440, z: 9517 },
  { id: "st-patricks", x: 739, z: -83 },
  { id: "grants-tomb", x: 1888, z: -6161 },
  // Tier 1 entrance recipes, 2026-12-28 (final batch):
  // mapped main-entrance nodes (St. John the Divine OSM
  // node 1810077295 on relation 3624833, Custom House OSM
  // node 1693416827 on relation 3695753, Trinity Church
  // OSM node 10301699116 on way 278039453); frames in
  // entranceSteps.ts.
  { id: "st-john-divine", x: 1931, z: -5131 },
  { id: "custom-house", x: -2382, z: 5960 },
  { id: "trinity-church", x: -2222, z: 5581 },
];

/** What an outline building does when grounded building:parts stand
 * inside it. Parts that truly are the whole building (near-total
 * coverage) suppress the outline, or every wall draws twice and
 * flickers. Parts covering only part of the footprint must not: the
 * uncovered remainder became an empty asphalt void with a restaurant
 * entrance standing in it (Dos Caminos, W Times Square, 2026-12-19).
 * That outline stays as a low podium mass under and around the parts,
 * which is what those buildings actually are.
 *
 * Coverage is the parts' union over the footprint, never the sum of
 * their areas: Dos Caminos' two grounded parts overlap each other, so
 * their areas summed to 122% of the outline and the first version of
 * this rule hid it anyway — the void survived its own fix, and the
 * restaurant corner neither part covers stayed empty asphalt
 * (2026-12-20). The union is sampled on a bounded grid, which is
 * exact enough at building scale and immune to overlap. */
export type OutlineFate =
  | { kind: "keep" }
  | { kind: "hide" }
  | { kind: "podium"; height: number };

export function outlineFate(opts: {
  outlineHeight: number;
  /** Union of the grounded parts over the outline, 0..1. */
  coverage: number;
  groundedCount: number;
}): OutlineFate {
  const { outlineHeight, coverage, groundedCount } = opts;
  if (!(coverage > 0) || groundedCount <= 0) return { kind: "keep" };
  const substantial = (groundedCount >= 2 && coverage > 0.42) || coverage > 0.62;
  if (!substantial) return { kind: "keep" };
  if (coverage >= 0.9) return { kind: "hide" };
  // A podium, never taller than the building it stands in for and
  // never a sliver: two storeys of mass the parts rise from.
  const height = Math.min(outlineHeight, Math.max(4.5, Math.min(7, outlineHeight * 0.22)));
  return { kind: "podium", height };
}

type Ring = readonly (readonly [number, number])[];

function ringContains(ring: Ring, x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i] as readonly [number, number];
    const b = ring[j] as readonly [number, number];
    if ((a[1] > z) !== (b[1] > z) &&
        x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** Fraction of an outline footprint covered by the union of the given
 * part footprints, sampled on a grid of at most 56x56 cell centers
 * over the outline's bounding box (courtyard holes excluded).
 * `contributing` lists the part indexes that cover at least two
 * sample cells, so a sliver of overlap never counts as a part. */
export function outlineCoverage(
  outline: Ring,
  holes: readonly Ring[],
  parts: readonly Ring[],
): { coverage: number; contributing: number[] } {
  if (!parts.length || outline.length < 3) return { coverage: 0, contributing: [] };
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of outline) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const w = maxX - minX, d = maxZ - minZ;
  if (!(w > 0) || !(d > 0)) return { coverage: 0, contributing: [] };
  const nx = Math.max(8, Math.min(56, Math.round(w / 1.1)));
  const nz = Math.max(8, Math.min(56, Math.round(d / 1.1)));
  const boxes = parts.map((ring) => {
    let a = Infinity, b = -Infinity, c = Infinity, e = -Infinity;
    for (const [x, z] of ring) {
      if (x < a) a = x;
      if (x > b) b = x;
      if (z < c) c = z;
      if (z > e) e = z;
    }
    return { minX: a, maxX: b, minZ: c, maxZ: e };
  });
  const hits = new Array<number>(parts.length).fill(0);
  let total = 0, covered = 0;
  for (let iz = 0; iz < nz; iz++) {
    const z = minZ + ((iz + 0.5) / nz) * d;
    for (let ix = 0; ix < nx; ix++) {
      const x = minX + ((ix + 0.5) / nx) * w;
      if (!ringContains(outline, x, z)) continue;
      if (holes.some((hole) => ringContains(hole, x, z))) continue;
      total++;
      let any = false;
      for (let pi = 0; pi < parts.length; pi++) {
        const box = boxes[pi] as { minX: number; maxX: number; minZ: number; maxZ: number };
        if (x < box.minX || x > box.maxX || z < box.minZ || z > box.maxZ) continue;
        if (ringContains(parts[pi] as Ring, x, z)) {
          hits[pi] = (hits[pi] ?? 0) + 1;
          any = true;
        }
      }
      if (any) covered++;
    }
  }
  if (!total) return { coverage: 0, contributing: [] };
  return {
    coverage: covered / total,
    contributing: hits.flatMap((n, i) => (n >= 2 ? [i] : [])),
  };
}

/** Where a deck's piers stand, solved from what actually carries
 * each stretch of it. The Park Avenue Viaduct is the bug report
 * (2026-12-21): its east arm runs inside Grand Central's footprint
 * for ninety metres — the terminal carries it, as the real
 * trainshed does — then emerges beside the Graybar and 450
 * Lexington. Piers planted by a fixed counter per mapped way were
 * skipped inside the building, deduped against a neighbour way's,
 * or refused at a door, and nothing noticed the stretch they left:
 * the deck came out of the terminal and floated down Depew Place
 * on whatever columns the counter happened to land. Now a stretch
 * is the elevated deck between two things that carry it (a
 * building, the ground, a pier another way already planted), and
 * every stretch gets its own evenly spaced piers — one within a
 * dozen metres of where the deck emerges, none inside a building,
 * none in a door's approach, and a short hop between two supports
 * left clear. Samples are a few metres apart along the run. */
export interface DeckSample {
  d: number;
  y: number;
  /** A building, the ground or an existing pier carries the deck here. */
  carried: boolean;
  /** No column may stand here (a landmark door's approach). */
  blocked: boolean;
}

export function pierDistances(
  samples: DeckSample[],
  spacing: number,
  minY = 3.4,
): number[] {
  const out: number[] = [];
  let i = 0;
  while (i < samples.length) {
    const s = samples[i] as DeckSample;
    if (s.y < minY || s.carried) { i++; continue; }
    let j = i;
    while (j + 1 < samples.length) {
      const next = samples[j + 1] as DeckSample;
      if (next.y < minY || next.carried) break;
      j++;
    }
    const stretch = samples.slice(i, j + 1);
    const d0 = (stretch[0] as DeckSample).d;
    const d1 = (stretch[stretch.length - 1] as DeckSample).d;
    const length = d1 - d0;
    const startCarried = i > 0;
    const endCarried = j < samples.length - 1;
    if (length >= 10 || !startCarried || !endCarried) {
      const count = Math.max(1, Math.ceil(length / spacing));
      for (let k = 0; k < count; k++) {
        const target = d0 + (length * (k + 0.5)) / count;
        const valid = stretch.filter((q) => !q.blocked);
        const best = valid.sort((a, b) => Math.abs(a.d - target) - Math.abs(b.d - target))[0];
        if (best && out.every((d) => Math.abs(d - best.d) >= 10)) out.push(best.d);
      }
    }
    i = j + 1;
  }
  return out.sort((a, b) => a - b);
}

/** A footprint pulled in by `d` metres on every side: each edge moves
 * inward along its own normal and neighbouring edges meet again, with
 * the miter clamped so a sharp corner cannot throw a spike. Vertices
 * closer than 5 m to the last kept one go first — a curve mapped in
 * half-metre steps would fold over itself at this depth.
 *
 * Grand Central is the case (2026-12-21): OpenStreetMap way 265947358
 * is the terminal PLUS the Park Avenue Viaduct apron around it — the
 * mapped viaduct centerlines run a uniform ~7.6 m inside the outline
 * on the south, east and west, so extruding the outline whole stood a
 * 45.8 m slab over the roadway and the deck simply vanished into the
 * building, its doors in the leftover slivers. Inset 12.5 m, the walls
 * stand where the facade stands: behind the deck, with Vanderbilt,
 * Depew Place and the 42nd Street front open ground a player can walk
 * in from without teleporting. */
export function insetPolygon(pts: [number, number][], d: number): [number, number][] {
  const kept: [number, number][] = [];
  for (const p of pts) {
    const last = kept[kept.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) >= 5) kept.push(p);
  }
  if (kept.length < 3) return pts;
  let area = 0;
  kept.forEach((p, i) => {
    const q = kept[(i + 1) % kept.length] as [number, number];
    area += p[0] * q[1] - q[0] * p[1];
  });
  const s = area > 0 ? 1 : -1;
  const lines = kept.map((a, i) => {
    const b = kept[(i + 1) % kept.length] as [number, number];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const vx = (b[0] - a[0]) / len, vz = (b[1] - a[1]) / len;
    return { x: a[0] - vz * s * d, z: a[1] + vx * s * d, vx, vz };
  });
  return kept.map((v, i) => {
    const a = lines[(i + lines.length - 1) % lines.length] as (typeof lines)[number];
    const b = lines[i] as (typeof lines)[number];
    const den = a.vx * b.vz - a.vz * b.vx;
    if (Math.abs(den) < 1e-6) return [b.x, b.z] as [number, number];
    const t = ((b.x - a.x) * b.vz - (b.z - a.z) * b.vx) / den;
    let x = a.x + a.vx * t, z = a.z + a.vz * t;
    const dist = Math.hypot(x - v[0], z - v[1]);
    if (dist > d * 2.2) {
      x = v[0] + ((x - v[0]) / dist) * d * 2.2;
      z = v[1] + ((z - v[1]) / dist) * d * 2.2;
    }
    return [x, z] as [number, number];
  });
}

/** Separation for walls that share a plane but neither covers the
 * other — a part strip across a tower face, party walls of unequal
 * height, two outlines overlapping in part. Whole-wall suppression
 * cannot touch these without leaving a hole, so both used to draw
 * coplanar and the strip flickered as the player walked (West 46th,
 * 2026-12-21: doubled, offset windows in a vertical band). The
 * detailed wall keeps the plane; each wall it fights recesses
 * 12 cm into its own building per conflict level, so decals and
 * storefronts stay proud, nothing vanishes, and no two drawn walls
 * in a conflict chain ever share a depth. */
export function coplanarWallOffsets(
  walls: readonly { key: string; rank: number }[],
  pairs: readonly (readonly [string, string])[],
): Map<string, number> {
  const conflicts = new Map<string, Set<string>>();
  for (const [a, b] of pairs) {
    if (a === b) continue;
    for (const [x, y] of [[a, b], [b, a]] as const) {
      const set = conflicts.get(x) ?? new Set<string>();
      set.add(y);
      conflicts.set(x, set);
    }
  }
  const levels = new Map<string, number>();
  // Highest rank first: it keeps the plane, and every later wall
  // sits one level behind the deepest wall it actually fights.
  const ordered = [...walls].sort((a, b) => b.rank - a.rank || (a.key < b.key ? -1 : 1));
  for (const w of ordered) {
    let level = 0;
    for (const other of conflicts.get(w.key) ?? []) {
      const seen = levels.get(other);
      if (seen != null) level = Math.max(level, seen + 1);
    }
    levels.set(w.key, Math.min(level, 4));
  }
  const offsets = new Map<string, number>();
  for (const [key, level] of levels) if (level > 0) offsets.set(key, -level * 0.12);
  return offsets;
}
