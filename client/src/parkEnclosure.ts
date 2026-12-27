// Park enclosure planning: mapped OSM barriers (barrier=wall /
// fence / hedge / retaining_wall) plus mapped gates and named
// entrances become wall segments with passable gaps at the gates.
// Pure and tested; the tile builder only draws what this returns,
// so Central Park, Prospect Park and every other mapped park share
// one feature and one phone budget.
//
// Two evidence sources, kept distinct on every segment:
//  - "mapped": a barrier way OSM actually records. Nothing is
//    invented for a park with no mapped barrier.
//  - "boundary": the perimeter of a park on the curated walled
//    list below, where the wall is a documented fact of the place
//    but OSM barrier coverage is fragmentary (measured
//    2026-12-26: the Guggenheim tile holds two short wall
//    fragments east of Fifth Avenue and none on the park line;
//    the AMNH tile's barriers are Theodore Roosevelt Park fences,
//    not the Central Park perimeter). The wall follows the mapped
//    park boundary polygon the tile already carries, yields to a
//    mapped barrier wherever one stands on the line, and is cut
//    at every gate, entrance and path/road crossing — passable
//    where the real park is passable, solid where it is not.

export interface TileBarrier {
  kind: string;
  name?: string | null;
  pts: number[];
}

export interface TileEntrance {
  name?: string | null;
  kind: string;
  x: number;
  z: number;
}

export interface EnclosureSegment {
  x1: number; z1: number; x2: number; z2: number;
  kind: "wall" | "retaining_wall" | "fence" | "hedge";
  height: number;
  thickness: number;
  /** Which evidence put this segment here. */
  source: "mapped" | "boundary";
}

export interface EnclosureGate {
  name: string | null;
  x: number;
  z: number;
  /** Direction of the wall the gate breaks, radians. */
  angle: number;
  /** True when the gate stands on an enclosure segment and cuts
   * a gap in it; posts/signs only belong on those. */
  onWall: boolean;
}

export interface EnclosurePlan {
  segments: EnclosureSegment[];
  gates: EnclosureGate[];
  /** Segments dropped by the phone/desktop cap. */
  dropped: number;
  totalLength: number;
}

/** A path/road centreline that may cross the enclosure. `half` is
 * half the passable width to cut where it crosses (path half-width
 * plus margin; a transverse road cuts its full width). */
export interface EnclosureCrossing {
  ax: number; az: number; bx: number; bz: number;
  half: number;
}

export interface EnclosureOptions {
  /** Boundary edges of curated walled parks in this tile, as
   * [x1, z1, x2, z2] runs already clipped to the tile core. */
  boundary?: { name: string; edges: [number, number, number, number][] }[];
  crossings?: EnclosureCrossing[];
}

/** Parks whose perimeter wall is a documented fact, so the mapped
 * park boundary may carry the wall where OSM barrier ways are
 * missing. Curated, one entry per verified park — a park not on
 * this list gets exactly its mapped barriers and nothing invented.
 * Adding a park is a data decision: source + verifiedOn first. */
export const WALLED_PARKS: {
  name: string; treatment: EnclosureSegment["kind"];
  source: string; verifiedOn: string; confidence: "high" | "medium";
}[] = [
  {
    name: "Central Park", treatment: "wall",
    source: "Central Park Conservancy / NYC Parks: the park is " +
      "enclosed by a schist perimeter wall with named gates " +
      "(Naturalists, Vanderbilt, Engineers', Pioneers, Girls', " +
      "North/South and others as mapped in OSM); OSM barrier " +
      "coverage of the perimeter measured fragmentary 2026-12-26",
    verifiedOn: "2026-12-26", confidence: "high",
  },
];

export function walledPark(name: string | null | undefined) {
  if (!name) return null;
  return WALLED_PARKS.find((p) => p.name === name) ?? null;
}

/** Boundary edges of a tile-clipped park polygon that are real
 * park boundary, not the tile seam: an edge lying on the tile
 * core border is the clip chord, never a wall across the park.
 * Reusable for every walled park; the caller passes the areas
 * the tile carries. */
export function parkBoundaryEdges(
  pts: number[],
  core: { minX: number; maxX: number; minZ: number; maxZ: number },
): [number, number, number, number][] {
  const edges: [number, number, number, number][] = [];
  const n = Math.floor(pts.length / 2);
  for (let i = 0; i < n; i++) {
    const x1 = pts[i * 2] ?? 0, z1 = pts[i * 2 + 1] ?? 0;
    const x2 = pts[((i + 1) % n) * 2] ?? 0, z2 = pts[((i + 1) % n) * 2 + 1] ?? 0;
    if (Math.hypot(x2 - x1, z2 - z1) < 1) continue;
    // Both ends on the same core border: that edge runs along the
    // tile seam, so it is the clip chord, not park boundary. A
    // diagonal edge meeting two different borders is the real
    // boundary crossing the tile corner and stays.
    const sameBorder =
      (Math.abs(x1 - core.minX) < 0.35 && Math.abs(x2 - core.minX) < 0.35) ||
      (Math.abs(x1 - core.maxX) < 0.35 && Math.abs(x2 - core.maxX) < 0.35) ||
      (Math.abs(z1 - core.minZ) < 0.35 && Math.abs(z2 - core.minZ) < 0.35) ||
      (Math.abs(z1 - core.maxZ) < 0.35 && Math.abs(z2 - core.maxZ) < 0.35);
    if (sameBorder) continue;
    edges.push([x1, z1, x2, z2]);
  }
  return edges;
}

const TREATMENT: Record<EnclosureSegment["kind"], { height: number; thickness: number }> = {
  // Central Park's perimeter is a low schist wall you can sit on;
  // fences are the black park railing; hedges stay soft and lower.
  wall: { height: 1.2, thickness: 0.5 },
  retaining_wall: { height: 1.05, thickness: 0.55 },
  fence: { height: 1.25, thickness: 0.12 },
  hedge: { height: 0.95, thickness: 0.7 },
};

const KIND_PRIORITY: Record<EnclosureSegment["kind"], number> = {
  wall: 0, retaining_wall: 1, fence: 2, hedge: 3,
};

function barrierKind(kind: string): EnclosureSegment["kind"] | null {
  return kind === "wall" || kind === "retaining_wall" ||
    kind === "fence" || kind === "hedge" ? kind : null;
}

/** Half-width of the passable gap cut at a mapped gate, metres. */
export const GATE_GAP_HALF = 2.3;
/** A gate only cuts a mapped wall it actually stands on. */
export const GATE_SNAP = 4.5;
/** A named gate node often sits on the sidewalk outside the wall
 * line (Naturalists Gate is ~7 m off the boundary polygon), so a
 * boundary wall answers a gate a little further away. */
export const BOUNDARY_GATE_SNAP = 10;
/** Long runs split so colliders, instancing and the stone texture
 * stay local; stone splits shorter than fence/hedge. */
export const MAX_SEGMENT = 12;
export const MAX_STONE_SEGMENT = 8;

function splitRun(
  x1: number, z1: number, x2: number, z2: number,
  kind: EnclosureSegment["kind"], source: EnclosureSegment["source"],
  out: EnclosureSegment[],
): void {
  const len = Math.hypot(x2 - x1, z2 - z1);
  if (len < 0.4) return;
  const max = kind === "wall" || kind === "retaining_wall"
    ? MAX_STONE_SEGMENT : MAX_SEGMENT;
  const chunks = Math.max(1, Math.ceil(len / max));
  const { height, thickness } = TREATMENT[kind];
  for (let c = 0; c < chunks; c++) {
    const a = c / chunks, b = (c + 1) / chunks;
    out.push({
      x1: x1 + (x2 - x1) * a, z1: z1 + (z2 - z1) * a,
      x2: x1 + (x2 - x1) * b, z2: z1 + (z2 - z1) * b,
      kind, height, thickness, source,
    });
  }
}

function distToSegment(
  x: number, z: number, s: EnclosureSegment,
): { dist: number; t: number; px: number; pz: number } {
  const dx = s.x2 - s.x1, dz = s.z2 - s.z1;
  const len2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - s.x1) * dx + (z - s.z1) * dz) / len2));
  const px = s.x1 + dx * t, pz = s.z1 + dz * t;
  return { dist: Math.hypot(x - px, z - pz), t, px, pz };
}

export function planParkEnclosure(
  barriers: TileBarrier[],
  entrances: TileEntrance[],
  maxSegments: number,
  opts: EnclosureOptions = {},
): EnclosurePlan {
  const mapped: EnclosureSegment[] = [];
  for (const barrier of barriers) {
    const kind = barrierKind(barrier.kind);
    if (!kind) continue;
    for (let i = 0; i + 3 < barrier.pts.length; i += 2) {
      splitRun(
        barrier.pts[i] ?? 0, barrier.pts[i + 1] ?? 0,
        barrier.pts[i + 2] ?? 0, barrier.pts[i + 3] ?? 0,
        kind, "mapped", mapped);
    }
  }

  // Boundary wall for curated walled parks. Duplicate park
  // polygons (relation + way) dedupe by edge; a boundary segment
  // whose midpoint already has a mapped barrier on the line
  // yields to it — one wall, the mapped one, never a double.
  const boundary: EnclosureSegment[] = [];
  const seenEdge = new Set<string>();
  for (const park of opts.boundary ?? []) {
    const treatment = walledPark(park.name)?.treatment ?? "wall";
    for (const [x1, z1, x2, z2] of park.edges) {
      const key = [x1, z1, x2, z2].map((v) => Math.round(v * 2)).join(",");
      const rev = [x2, z2, x1, z1].map((v) => Math.round(v * 2)).join(",");
      if (seenEdge.has(key) || seenEdge.has(rev)) continue;
      seenEdge.add(key);
      const pieces: EnclosureSegment[] = [];
      splitRun(x1, z1, x2, z2, treatment, "boundary", pieces);
      for (const piece of pieces) {
        const mx = (piece.x1 + piece.x2) / 2, mz = (piece.z1 + piece.z2) / 2;
        const covered = mapped.some((m) =>
          Math.abs(m.x1 - mx) < 14 && Math.abs(m.z1 - mz) < 14 &&
          distToSegment(mx, mz, m).dist < 2.4);
        if (!covered) boundary.push(piece);
      }
    }
  }

  const raw = [...boundary, ...mapped];

  // Cuts: passable gaps at gates/entrances and where a mapped
  // path or road actually crosses the line. A wall that blocks
  // the entrance the map records, or seals a transverse road, is
  // worse than no wall.
  const cuts = new Map<EnclosureSegment, [number, number][]>();
  const addCut = (seg: EnclosureSegment, centre: number, half: number) => {
    const list = cuts.get(seg) ?? [];
    list.push([centre - half, centre + half]);
    cuts.set(seg, list);
  };

  const gates: EnclosureGate[] = [];
  for (const entrance of entrances) {
    let nearest: EnclosureSegment | null = null;
    let nearestDist = Infinity;
    let nearestPx = entrance.x, nearestPz = entrance.z;
    for (const seg of raw) {
      const { dist, px, pz } = distToSegment(entrance.x, entrance.z, seg);
      if (dist < nearestDist) {
        nearestDist = dist; nearest = seg; nearestPx = px; nearestPz = pz;
      }
    }
    const angle = nearest
      ? Math.atan2(nearest.z2 - nearest.z1, nearest.x2 - nearest.x1) : 0;
    const snap = nearest?.source === "boundary" ? BOUNDARY_GATE_SNAP : GATE_SNAP;
    const onWall = nearest != null && nearestDist <= snap;
    // Posts and the name stand on the wall line the gate breaks,
    // not on the sidewalk node OSM recorded.
    gates.push({
      name: entrance.name ?? null,
      x: onWall ? nearestPx : entrance.x,
      z: onWall ? nearestPz : entrance.z,
      angle, onWall,
    });
    if (!onWall) continue;
    for (const seg of raw) {
      const segSnap = seg.source === "boundary" ? BOUNDARY_GATE_SNAP : GATE_SNAP;
      // Unclamped projection: the cut belongs to the segment the
      // gate stands on, plus a neighbour only when the gap itself
      // crosses their joint. Clamped t cut a phantom gap into
      // every segment within snap distance of the gate.
      const dx = seg.x2 - seg.x1, dz = seg.z2 - seg.z1;
      const len = Math.hypot(dx, dz) || 1;
      const centre = ((entrance.x - seg.x1) * dx +
        (entrance.z - seg.z1) * dz) / len;
      if (centre < -GATE_GAP_HALF || centre > len + GATE_GAP_HALF) continue;
      const px = seg.x1 + (dx / len) * centre;
      const pz = seg.z1 + (dz / len) * centre;
      if (Math.hypot(entrance.x - px, entrance.z - pz) > segSnap) continue;
      addCut(seg, centre, GATE_GAP_HALF);
    }
  }

  // Crossings, gridded so a fence-dense tile stays cheap: each
  // crossing centreline is filed in the 32 m cells it touches.
  const crossings = opts.crossings ?? [];
  if (crossings.length && raw.length) {
    const CELL = 32;
    const grid = new Map<string, EnclosureCrossing[]>();
    for (const c of crossings) {
      const x0 = Math.floor(Math.min(c.ax, c.bx) / CELL);
      const x1 = Math.floor(Math.max(c.ax, c.bx) / CELL);
      const z0 = Math.floor(Math.min(c.az, c.bz) / CELL);
      const z1 = Math.floor(Math.max(c.az, c.bz) / CELL);
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
        const key = `${gx},${gz}`;
        const list = grid.get(key) ?? [];
        list.push(c);
        grid.set(key, list);
      }
    }
    for (const seg of raw) {
      const dx = seg.x2 - seg.x1, dz = seg.z2 - seg.z1;
      const len = Math.hypot(dx, dz) || 1;
      const seen = new Set<EnclosureCrossing>();
      const x0 = Math.floor(Math.min(seg.x1, seg.x2) / 32);
      const x1 = Math.floor(Math.max(seg.x1, seg.x2) / 32);
      const z0 = Math.floor(Math.min(seg.z1, seg.z2) / 32);
      const z1 = Math.floor(Math.max(seg.z1, seg.z2) / 32);
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
        for (const c of grid.get(`${gx},${gz}`) ?? []) {
          if (seen.has(c)) continue;
          seen.add(c);
          const ex = c.bx - c.ax, ez = c.bz - c.az;
          const eLen = Math.hypot(ex, ez) || 1;
          const denom = dx * ez - dz * ex;
          // Near-parallel: a path along the wall is not a crossing.
          const sin = Math.abs(denom) / (len * eLen);
          if (sin < 0.42) continue;
          const t = ((c.ax - seg.x1) * ez - (c.az - seg.z1) * ex) / denom;
          const u = ((c.ax - seg.x1) * dz - (c.az - seg.z1) * dx) / denom;
          const half = Math.min(16, c.half / sin);
          // The gap may cross a segment joint: a neighbour whose
          // span the gap reaches is cut too, or a wall stub stands
          // in the middle of the transverse road.
          const margin = half / len + 0.02;
          if (t < -margin || t > 1 + margin || u < -0.02 || u > 1.02) continue;
          addCut(seg, t * len, half);
        }
      }
    }
  }

  let segments: EnclosureSegment[] = [];
  for (const seg of raw) {
    const list = cuts.get(seg);
    if (!list?.length) { segments.push(seg); continue; }
    const len = Math.hypot(seg.x2 - seg.x1, seg.z2 - seg.z1);
    const dx = (seg.x2 - seg.x1) / (len || 1), dz = (seg.z2 - seg.z1) / (len || 1);
    const merged: [number, number][] = [];
    for (const [a, b] of [...list].sort((p, q) => p[0] - q[0])) {
      const last = merged[merged.length - 1];
      if (last && a <= last[1]) last[1] = Math.max(last[1], b);
      else merged.push([a, b]);
    }
    let cursor = 0;
    for (const [a, b] of [...merged, [len, len] as [number, number]]) {
      const end = Math.min(len, a);
      if (end - cursor >= 0.8) {
        segments.push({
          ...seg,
          x1: seg.x1 + dx * cursor, z1: seg.z1 + dz * cursor,
          x2: seg.x1 + dx * end, z2: seg.z1 + dz * end,
        });
      }
      cursor = Math.max(cursor, Math.min(len, b));
    }
  }
  segments = segments.filter((s) => Math.hypot(s.x2 - s.x1, s.z2 - s.z1) >= 0.8);

  // Phone budget: boundary stone first, then mapped stone, fences,
  // hedges last; what the cap drops is counted honestly.
  let dropped = 0;
  if (segments.length > maxSegments) {
    const ranked = [...segments].sort((a, b) =>
      (a.source === "boundary" ? 0 : 1) - (b.source === "boundary" ? 0 : 1) ||
      KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind]);
    dropped = segments.length - maxSegments;
    segments = ranked.slice(0, maxSegments);
  }
  const totalLength = segments.reduce(
    (n, s) => n + Math.hypot(s.x2 - s.x1, s.z2 - s.z1), 0);
  return { segments, gates, dropped, totalLength };
}

/** Is a walker crossing the enclosure line at (x, z) blocked?
 * Mirrors the shipped segment collision: within 0.42 m of a
 * segment centreline is solid; a gate gap is not. Test helper. */
export function enclosureBlocks(plan: EnclosurePlan, x: number, z: number): boolean {
  return plan.segments.some((s) => distToSegment(x, z, s).dist < 0.42);
}
