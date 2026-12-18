// Citywide storefront frontage, solved as frontage rather than claimed in
// processing order.
//
// The old allocator gave chains the first and widest claim, then walked
// independents outward from the tile centre and, on a crowded block,
// explicitly accepted the least-overlapping narrow front. That is how a
// corner nail salon ended up a few doors down and how one sign could be
// painted through its neighbour. This module is deliberately free of
// Three.js and tile state: the game supplies every eligible tenant and
// every honest candidate wall, and the same code can be exercised offline
// against stored tile payloads and adversarial geometry.
//
// The invariants are structural:
//   * chains and independents arrive in one request list;
//   * duplicate outline/part walls on one building line are one frontage;
//   * tenants move to another candidate wall only when the whole
//     assignment improves, with addressed walls expensive to leave;
//   * order on a wall follows mapped projections, corrected by the
//     address sequence when the wall is the addressed street;
//   * a tenant mapped at a corner is pinned to that corner;
//   * widths share the available frontage and intervals are separated by
//     construction. There is no least-overlap fallback.

export interface FrontageEdge {
  a: [number, number];
  b: [number, number];
  len: number;
  dx: number;
  dz: number;
  nx: number;
  nz: number;
  mx: number;
  mz: number;
  street: boolean;
  roadName: string | null;
  roadDist: number;
  roadOut: number;
}

export interface FrontageCandidate {
  edge: FrontageEdge;
  /** Lower is a more honest wall for this tenant. */
  cost: number;
  /** Intervals in metres from edge.a that modeled entrances own. */
  blocked?: readonly (readonly [number, number])[];
  /** This wall fronts the street in the tenant's address. */
  addressed?: boolean;
  /** +1 when address numbers rise from edge.a to edge.b, -1 when they
   * fall, 0 or omitted when the tile cannot prove it. */
  addressDirection?: number;
}

export interface FrontageRequest<T> {
  id: number;
  x: number;
  z: number;
  address?: string | null;
  preferred: number;
  minimum: number;
  candidates: FrontageCandidate[];
  value: T;
}

export interface FrontageAllocation<T> {
  request: FrontageRequest<T>;
  edge: FrontageEdge;
  /** Painted interval in metres from edge.a. */
  start: number;
  end: number;
  width: number;
  /** Centre of the painted plane, 0.27 m proud of the wall. */
  center: { x: number; z: number };
  segment: [number, number];
  order: number;
  /** True only when every candidate wall was too small for a normal
   * doorway and the front had to shrink below the requested minimum. */
  compressed: boolean;
}

/** Piers stand about 0.26 m beyond each painted front. */
export const FRONTAGE_GAP = 0.58;
export const FRONTAGE_END_INSET = 0.3;
export const FRONTAGE_PLANE_OUT = 0.27;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function streetKey(value?: string | null): string {
  return (value ?? "").toLowerCase()
    .replace(/^\d+[a-z]?(?:-\d+)?\s+/, "")
    .replace(/\b(st|street)\b/g, "street")
    .replace(/\b(ave|av|avenue)\b/g, "avenue")
    .replace(/\b(blvd|boulevard)\b/g, "boulevard")
    .replace(/\b(pl|place)\b/g, "place")
    .replace(/\b(rd|road)\b/g, "road")
    .replace(/[^a-z0-9]+/g, " ").trim();
}

/** The leading house number, including Queens-style 37-10 addresses.
 * A hyphenated Queens number is ordered by block first, then house. */
export function addressNumber(address?: string | null): number | null {
  const m = (address ?? "").trim().match(/^(\d+)(?:-(\d+))?[a-z]?\b/i);
  if (!m) return null;
  const first = Number(m[1]);
  const second = m[2] ? Number(m[2]) : 0;
  if (!Number.isFinite(first) || !Number.isFinite(second)) return null;
  return m[2] ? first * 1000 + second : first;
}

const projectionOn = (edge: FrontageEdge, x: number, z: number) =>
  (x - edge.a[0]) * edge.dx + (z - edge.a[1]) * edge.dz;
const lineDistance = (edge: FrontageEdge, x: number, z: number) =>
  Math.abs((x - edge.a[0]) * edge.nx + (z - edge.a[1]) * edge.nz);

/** Pool-adjacent-violators isotonic regression. Used twice: to make
 * addressed projections agree with the address sequence without throwing
 * away the mapped points, and to place ordered fronts as near their
 * desired centres as the separation constraints allow. */
function isotonic(values: number[], weights: number[], lo: number, hi: number): number[] {
  const blocks: { sum: number; weight: number; count: number }[] = [];
  values.forEach((value, i) => {
    const weight = Math.max(0.001, weights[i] ?? 1);
    let block = { sum: value * weight, weight, count: 1 };
    while (blocks.length) {
      const prev = blocks[blocks.length - 1] as typeof block;
      if (prev.sum / prev.weight <= block.sum / block.weight) break;
      blocks.pop();
      block = {
        sum: prev.sum + block.sum,
        weight: prev.weight + block.weight,
        count: prev.count + block.count,
      };
    }
    blocks.push(block);
  });
  const out: number[] = [];
  for (const block of blocks) {
    const value = clamp(block.sum / block.weight, lo, hi);
    for (let i = 0; i < block.count; i++) out.push(value);
  }
  return out;
}

interface Candidate<T> {
  request: FrontageRequest<T>;
  edge: FrontageEdge;
  cost: number;
  addressed: boolean;
  addressDirection: number;
  projection: number;
}

interface EdgeState<T> {
  edge: FrontageEdge;
  segments: [number, number][];
  usable: number;
  tenants: Candidate<T>[];
}

/** One building line, however many outlines and parts describe it.
 * OSM outlines and building:part walls can be exact duplicates or a short
 * part wall inside a long outline wall. Treating those as different
 * frontage would reintroduce overlap through the back door. Adjacent
 * buildings whose fronts merely touch at a party wall do not overlap
 * enough to merge. */
function canonicalEdges(edges: FrontageEdge[]): Map<FrontageEdge, FrontageEdge> {
  const parent = edges.map((_, i) => i);
  const find = (i: number): number => {
    let root = i;
    while ((parent[root] ?? root) !== root) root = parent[root] ?? root;
    while ((parent[i] ?? i) !== root) {
      const next = parent[i] ?? i;
      parent[i] = root;
      i = next;
    }
    return root;
  };
  const union = (a: number, b: number) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  // Hash points along each wall, not just midpoints: a short part wall
  // near the end of a long outline still has to meet it.
  const cells = new Map<string, number[]>();
  edges.forEach((edge, i) => {
    const steps = Math.max(1, Math.ceil(edge.len / 8));
    const seen = new Set<string>();
    for (let k = 0; k <= steps; k++) {
      const s = edge.len * k / steps;
      const x = edge.a[0] + edge.dx * s, z = edge.a[1] + edge.dz * s;
      const key = `${Math.floor(x / 18)},${Math.floor(z / 18)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const list = cells.get(key) ?? [];
      list.push(i);
      cells.set(key, list);
    }
  });
  const checked = new Set<string>();
  for (const list of cells.values()) {
    for (let ai = 0; ai < list.length; ai++) for (let bi = ai + 1; bi < list.length; bi++) {
      const i = list[ai] ?? 0, j = list[bi] ?? 0;
      const key = i < j ? `${i}:${j}` : `${j}:${i}`;
      if (checked.has(key)) continue;
      checked.add(key);
      const a = edges[i] as FrontageEdge, b = edges[j] as FrontageEdge;
      if (a.nx * b.nx + a.nz * b.nz < 0.995) continue;
      if (a.dx * b.dx + a.dz * b.dz < 0.995) continue;
      if (lineDistance(a, b.mx, b.mz) > 0.38 || lineDistance(b, a.mx, a.mz) > 0.38) continue;
      const b0 = projectionOn(a, b.a[0], b.a[1]);
      const b1 = projectionOn(a, b.b[0], b.b[1]);
      const overlap = Math.min(a.len, Math.max(b0, b1)) - Math.max(0, Math.min(b0, b1));
      if (overlap > 1.0) union(i, j);
    }
  }

  const groups = new Map<number, FrontageEdge[]>();
  edges.forEach((edge, i) => {
    const root = find(i);
    const list = groups.get(root) ?? [];
    list.push(edge);
    groups.set(root, list);
  });
  const out = new Map<FrontageEdge, FrontageEdge>();
  for (const group of groups.values()) {
    const rep = [...group].sort((a, b) => b.len - a.len)[0] as FrontageEdge;
    let lo = 0, hi = rep.len;
    for (const edge of group) {
      lo = Math.min(lo, projectionOn(rep, edge.a[0], edge.a[1]), projectionOn(rep, edge.b[0], edge.b[1]));
      hi = Math.max(hi, projectionOn(rep, edge.a[0], edge.a[1]), projectionOn(rep, edge.b[0], edge.b[1]));
    }
    const a: [number, number] = [rep.a[0] + rep.dx * lo, rep.a[1] + rep.dz * lo];
    const b: [number, number] = [rep.a[0] + rep.dx * hi, rep.a[1] + rep.dz * hi];
    const named = group.find((e) => e.roadName) ?? rep;
    const canonical: FrontageEdge = {
      a, b, len: hi - lo, dx: rep.dx, dz: rep.dz, nx: rep.nx, nz: rep.nz,
      mx: (a[0] + b[0]) / 2, mz: (a[1] + b[1]) / 2,
      street: group.some((e) => e.street), roadName: named.roadName,
      roadDist: Math.min(...group.map((e) => e.roadDist)),
      roadOut: Math.max(...group.map((e) => e.roadOut)),
    };
    for (const edge of group) out.set(edge, canonical);
  }
  return out;
}

function usableSegments(edge: FrontageEdge, blocked: [number, number][]): [number, number][] {
  const lo = Math.min(FRONTAGE_END_INSET, edge.len / 4);
  const hi = Math.max(lo, edge.len - lo);
  const cuts = blocked
    .map(([a, b]) => [clamp(Math.min(a, b) - 0.28, lo, hi), clamp(Math.max(a, b) + 0.28, lo, hi)] as [number, number])
    .filter(([a, b]) => b > a)
    .sort((a, b) => a[0] - b[0]);
  const segments: [number, number][] = [];
  let at = lo;
  for (const [a, b] of cuts) {
    if (a > at) segments.push([at, a]);
    at = Math.max(at, b);
  }
  if (hi > at) segments.push([at, hi]);
  return segments.filter(([a, b]) => b - a >= 1.15);
}

interface Ordered<T> {
  candidate: Candidate<T>;
  desired: number;
  number: number | null;
}

function orderTenants<T>(tenants: Candidate<T>[]): Ordered<T>[] {
  const rows: Ordered<T>[] = tenants.map((candidate) => ({
    candidate,
    desired: clamp(candidate.projection, 0, candidate.edge.len),
    number: candidate.addressed ? addressNumber(candidate.request.address) : null,
  }));
  const addressed = rows.filter((r) => r.number != null);
  if (addressed.length >= 2) {
    let direction = addressed.map((r) => r.candidate.addressDirection).find((d) => d !== 0) ?? 0;
    if (!direction) {
      // No tile-wide proof: use the concordance of the mapped points
      // themselves. This cannot invent a direction for a lone pair, but
      // it keeps a longer sequence from being sorted backwards.
      let score = 0;
      for (let i = 0; i < addressed.length; i++) for (let j = i + 1; j < addressed.length; j++) {
        const a = addressed[i] as Ordered<T>, b = addressed[j] as Ordered<T>;
        score += Math.sign(((b.number ?? 0) - (a.number ?? 0)) * (b.desired - a.desired));
      }
      direction = score < 0 ? -1 : 1;
    }
    const sequence = [...addressed].sort((a, b) =>
      direction * ((a.number ?? 0) - (b.number ?? 0)) || a.desired - b.desired || a.candidate.request.id - b.candidate.request.id);
    const adjusted = isotonic(
      sequence.map((r) => r.desired),
      sequence.map(() => 1),
      0,
      Math.max(...sequence.map((r) => r.candidate.edge.len)),
    );
    sequence.forEach((row, i) => { row.desired = adjusted[i] ?? row.desired; });
    const rank = new Map(sequence.map((row, i) => [row, i]));
    return rows.sort((a, b) => {
      if (Math.abs(a.desired - b.desired) > 0.001) return a.desired - b.desired;
      const ar = rank.get(a), br = rank.get(b);
      if (ar != null && br != null) return ar - br;
      return a.candidate.request.id - b.candidate.request.id;
    });
  }
  return rows.sort((a, b) => a.desired - b.desired || a.candidate.request.id - b.candidate.request.id);
}

interface Packed<T> {
  rows: Ordered<T>[];
  starts: number[];
  widths: number[];
  segment: [number, number];
  cost: number;
}

function packSegment<T>(rows: Ordered<T>[], segment: [number, number], edgeLen: number): Packed<T> {
  const [lo, hi] = segment;
  const n = rows.length;
  if (!n) return { rows, starts: [], widths: [], segment, cost: 0 };
  const length = Math.max(0.1, hi - lo);
  // The gap yields before the wall does: even the documented compressed
  // case must end inside its segment, never borrow metres from a corner
  // or a modeled entrance.
  const gap = n > 1 ? clamp((length - n * 1.6) / (n - 1), 0, FRONTAGE_GAP) : 0;
  const available = Math.max(0.05, length - gap * (n - 1));
  const preferred = rows.map((r) => Math.max(1.6, r.candidate.request.preferred));
  const minimum = rows.map((r) => Math.min(r.candidate.request.preferred, Math.max(1.6, r.candidate.request.minimum)));
  const sumPreferred = preferred.reduce((a, b) => a + b, 0);
  const sumMinimum = minimum.reduce((a, b) => a + b, 0);
  let widths: number[];
  if (sumPreferred <= available) widths = preferred;
  else if (sumMinimum > available) {
    // No overlap outranks a handsome doorway. Assignment has already
    // tried every other wall; this is the documented compressed case.
    widths = minimum.map((w) => available * w / sumMinimum);
  } else {
    // Water-filling: every front gives up the same proportion of its
    // preferred width until it reaches its minimum, then the larger
    // fronts keep giving. A chain cannot keep 11 m by starving a deli.
    let low = 0, high = 1;
    for (let i = 0; i < 42; i++) {
      const mid = (low + high) / 2;
      const sum = preferred.reduce((total, w, j) => total + clamp(w * mid, minimum[j] ?? 1.6, w), 0);
      if (sum < available) low = mid; else high = mid;
    }
    widths = preferred.map((w, j) => clamp(w * ((low + high) / 2), minimum[j] ?? 1.6, w));
    const drift = available - widths.reduce((a, b) => a + b, 0);
    if (Math.abs(drift) > 0.0001) {
      const j = widths.findIndex((w, k) => drift > 0 ? w < (preferred[k] ?? w) - 0.001 : w > (minimum[k] ?? 0) + 0.001);
      if (j >= 0) widths[j] = (widths[j] ?? 0) + drift;
    }
  }

  const span = widths.reduce((a, b) => a + b, 0) + gap * (n - 1);
  const prefix: number[] = [];
  let at = 0;
  widths.forEach((w) => { prefix.push(at); at += w + gap; });
  const upper = Math.max(lo, hi - span);

  // Corner priority is a pin, not a preference that a later tenant can
  // outbid. Only a real building corner qualifies, not the edge of a
  // modeled-entrance clear zone in the middle of a wall.
  const first = rows[0] as Ordered<T>, last = rows[n - 1] as Ordered<T>;
  const pinFirst = lo <= FRONTAGE_END_INSET + 0.16 && first.desired <= 7.2;
  const pinLast = hi >= edgeLen - FRONTAGE_END_INSET - 0.16 && last.desired >= edgeLen - 7.2;
  const desiredY = rows.map((row, i) => row.desired - (widths[i] ?? 0) / 2 - (prefix[i] ?? 0));
  const weights = rows.map((row, i) =>
    (row.number != null ? 1.25 : 1) * ((i === 0 && pinFirst) || (i === n - 1 && pinLast) ? 2.2 : 1));
  let ys: number[];
  if (n === 1) {
    ys = [pinFirst && (!pinLast || first.desired <= edgeLen - first.desired) ? lo
      : pinLast ? upper : clamp(desiredY[0] ?? lo, lo, upper)];
  } else if (pinFirst || pinLast) {
    const start = pinFirst ? 1 : 0;
    const end = pinLast ? n - 1 : n;
    const middle = isotonic(desiredY.slice(start, end), weights.slice(start, end), lo, upper);
    ys = [
      ...(pinFirst ? [lo] : []),
      ...middle,
      ...(pinLast ? [upper] : []),
    ];
  } else ys = isotonic(desiredY, weights, lo, upper);
  const starts = ys.map((y, i) => y + (prefix[i] ?? 0));

  let cost = 0;
  rows.forEach((row, i) => {
    const center = (starts[i] ?? lo) + (widths[i] ?? 0) / 2;
    cost += (center - row.desired) ** 2;
    cost += Math.max(0, (preferred[i] ?? 0) - (widths[i] ?? 0)) * 14;
    cost += Math.max(0, (minimum[i] ?? 0) - (widths[i] ?? 0)) * 900;
    cost += Math.max(0, 2.05 - (widths[i] ?? 0)) * 2400;
  });
  return { rows, starts, widths, segment, cost };
}

function packEdge<T>(state: EdgeState<T>): Packed<T>[] {
  const rows = orderTenants(state.tenants);
  if (!rows.length) return [];
  const segments = state.segments.length ? state.segments
    : [[Math.min(FRONTAGE_END_INSET, state.edge.len / 4), Math.max(0.1, state.edge.len - FRONTAGE_END_INSET)] as [number, number]];
  if (segments.length === 1) return [packSegment(rows, segments[0] as [number, number], state.edge.len)];

  // Modeled entrances split a wall. Ordered tenants stay in contiguous
  // groups, chosen by dynamic programming rather than by whichever shop
  // happened to be processed before the portal was noticed.
  type Choice = { cost: number; packed: Packed<T>[] };
  let dp = new Map<number, Choice>([[0, { cost: 0, packed: [] }]]);
  for (const segment of segments) {
    const next = new Map<number, Choice>();
    for (const [used, choice] of dp) {
      for (let take = 0; take <= rows.length - used; take++) {
        const group = rows.slice(used, used + take);
        const packed = packSegment(group, segment, state.edge.len);
        const candidate = {
          cost: choice.cost + packed.cost,
          packed: take ? [...choice.packed, packed] : choice.packed,
        };
        const old = next.get(used + take);
        if (!old || candidate.cost < old.cost) next.set(used + take, candidate);
      }
    }
    dp = next;
  }
  return dp.get(rows.length)?.packed ?? [packSegment(rows, segments[0] as [number, number], state.edge.len)];
}

export function solveStorefronts<T>(
  requests: FrontageRequest<T>[],
): Map<FrontageRequest<T>, FrontageAllocation<T>> {
  const rawEdges = [...new Set(requests.flatMap((r) => r.candidates.map((c) => c.edge)))];
  const canonical = canonicalEdges(rawEdges);
  const blockedByEdge = new Map<FrontageEdge, [number, number][]>();
  for (const request of requests) for (const candidate of request.candidates) {
    const edge = canonical.get(candidate.edge) ?? candidate.edge;
    const list = blockedByEdge.get(edge) ?? [];
    for (const [a, b] of candidate.blocked ?? []) {
      const pa: [number, number] = [candidate.edge.a[0] + candidate.edge.dx * a, candidate.edge.a[1] + candidate.edge.dz * a];
      const pb: [number, number] = [candidate.edge.a[0] + candidate.edge.dx * b, candidate.edge.a[1] + candidate.edge.dz * b];
      list.push([projectionOn(edge, pa[0], pa[1]), projectionOn(edge, pb[0], pb[1])]);
    }
    blockedByEdge.set(edge, list);
  }

  const states = new Map<FrontageEdge, EdgeState<T>>();
  const stateFor = (edge: FrontageEdge) => {
    let state = states.get(edge);
    if (!state) {
      const segments = usableSegments(edge, blockedByEdge.get(edge) ?? []);
      state = {
        edge, segments,
        usable: segments.reduce((total, [a, b]) => total + b - a, 0),
        tenants: [],
      };
      states.set(edge, state);
    }
    return state;
  };

  const candidatesByRequest = new Map<FrontageRequest<T>, Candidate<T>[]>();
  for (const request of requests) {
    const byEdge = new Map<FrontageEdge, Candidate<T>>();
    for (const raw of request.candidates) {
      const edge = canonical.get(raw.edge) ?? raw.edge;
      const candidate: Candidate<T> = {
        request, edge, cost: raw.cost,
        addressed: !!raw.addressed,
        addressDirection: Math.sign(raw.addressDirection ?? 0),
        projection: projectionOn(edge, request.x, request.z),
      };
      const old = byEdge.get(edge);
      if (!old || candidate.cost < old.cost) {
        candidate.addressed = candidate.addressed || !!old?.addressed;
        candidate.addressDirection = candidate.addressDirection || old?.addressDirection || 0;
        byEdge.set(edge, candidate);
      } else {
        old.addressed = old.addressed || candidate.addressed;
        old.addressDirection = old.addressDirection || candidate.addressDirection;
      }
    }
    let candidates = [...byEdge.values()].sort((a, b) => a.cost - b.cost);
    const viable = candidates.filter((c) => stateFor(c.edge).usable >= 1.8);
    if (viable.length) candidates = viable;
    candidatesByRequest.set(request, candidates);
  }

  const assigned = new Map<FrontageRequest<T>, Candidate<T>>();
  for (const request of requests) {
    const candidate = candidatesByRequest.get(request)?.[0];
    if (!candidate) continue;
    assigned.set(request, candidate);
    stateFor(candidate.edge).tenants.push(candidate);
  }

  const edgePenalty = (state: EdgeState<T>, tenants = state.tenants) => {
    const n = tenants.length;
    if (!n) return 0;
    const capacity = state.usable - FRONTAGE_GAP * (n - 1);
    const minimum = tenants.reduce((total, c) => total + c.request.minimum, 0);
    const preferred = tenants.reduce((total, c) => total + c.request.preferred, 0);
    return Math.max(0, minimum - capacity) * 1200
      + Math.max(0, n * 2.05 - capacity) * 3200
      + Math.max(0, preferred - capacity) * 7
      + (state.segments.length ? 0 : 100000);
  };

  // Local search over whole assignments. A move must pay for leaving a
  // more honest wall with real frontage relief; addressed tenants are
  // therefore the last to move, and no tenant moves merely because it was
  // processed late. The cap is a phone-build guard, far above the number
  // of improving moves a tile produces.
  for (let pass = 0; pass < 240; pass++) {
    let best: { request: FrontageRequest<T>; from: Candidate<T>; to: Candidate<T>; delta: number } | null = null;
    for (const request of requests) {
      const from = assigned.get(request);
      if (!from) continue;
      const fromState = stateFor(from.edge);
      const fromBefore = edgePenalty(fromState);
      if (fromBefore <= 0.001) continue;
      const fromAfter = edgePenalty(fromState, fromState.tenants.filter((c) => c !== from));
      for (const to of candidatesByRequest.get(request) ?? []) {
        if (to.edge === from.edge) continue;
        const toState = stateFor(to.edge);
        const delta = (fromAfter - fromBefore)
          + (edgePenalty(toState, [...toState.tenants, to]) - edgePenalty(toState))
          + (to.cost - from.cost);
        if (delta < -0.01 && (!best || delta < best.delta)) best = { request, from, to, delta };
      }
    }
    if (!best) break;
    const fromState = stateFor(best.from.edge);
    fromState.tenants = fromState.tenants.filter((c) => c !== best?.from);
    stateFor(best.to.edge).tenants.push(best.to);
    assigned.set(best.request, best.to);
  }

  const out = new Map<FrontageRequest<T>, FrontageAllocation<T>>();
  for (const state of states.values()) {
    let order = 0;
    for (const packed of packEdge(state)) {
      packed.rows.forEach((row, i) => {
        const start = packed.starts[i] ?? packed.segment[0];
        const width = packed.widths[i] ?? 0;
        const along = start + width / 2;
        out.set(row.candidate.request, {
          request: row.candidate.request,
          edge: state.edge,
          start,
          end: start + width,
          width,
          center: {
            x: state.edge.a[0] + state.edge.dx * along + state.edge.nx * FRONTAGE_PLANE_OUT,
            z: state.edge.a[1] + state.edge.dz * along + state.edge.nz * FRONTAGE_PLANE_OUT,
          },
          segment: packed.segment,
          order: order++,
          compressed: width < row.candidate.request.minimum - 0.001,
        });
      });
    }
  }
  return out;
}

/** The sealed volume behind one painted front.
 *
 * A front used to get two 2.5 m side returns and a header whenever any
 * probe found a building behind it, and a full box only when none did.
 * That left the whole class the player photographed at JCDecaux on
 * Broadway (2026-12-17): a front standing metres off its wall, open at
 * the back, daylight and sidewalk visible behind the sign from either
 * side. Every front now gets one closed box whose face sits just behind
 * the painted plane. On its own wall the box is a shallow lining inside
 * the host; off the wall it runs back into the host as a real annex; with
 * no host in reach it is the small shop volume itself. There is no angle
 * from which a shopfront is a slab with a gap behind it.
 *
 * `gaps` are the inward distance from the painted plane to the first
 * building at samples across the width, null where no building is in
 * reach. The median decides, so a corner sample that misses a notched
 * host cannot stretch the annex, and a stray neighbouring footprint at
 * one end cannot shorten it. */
export interface StorefrontBacking {
  /** Depth of the closed box, from just behind the painted plane. */
  depth: number;
  /** No building in reach at any sample: the box is the building. */
  freestanding: boolean;
  /** The front stood off its wall and the box bridges back into it. */
  annex: boolean;
  /** Median inward gap to a building, or null when there is none. */
  gap: number | null;
}

export const BACKING_FACE_IN = 0.07;
export const BACKING_LINING_DEPTH = 1.35;
export const BACKING_FREESTANDING_DEPTH = 6.4;

export function storefrontBacking(gaps: (number | null)[]): StorefrontBacking {
  const found = gaps.filter((g): g is number => g != null && Number.isFinite(g))
    .sort((a, b) => a - b);
  if (!found.length) {
    return { depth: BACKING_FREESTANDING_DEPTH, freestanding: true, annex: false, gap: null };
  }
  const mid = Math.floor(found.length / 2);
  const gap = found.length % 2
    ? found[mid] ?? 0
    : ((found[mid - 1] ?? 0) + (found[mid] ?? 0)) / 2;
  // The painted plane stands 0.27 m proud of its own wall, so a gap under
  // about half a metre is a front at home. Anything more is a front the
  // map set off the building line, and the box must reach the wall and
  // bite into it, never stop politely in the gap.
  if (gap <= 0.55) {
    return { depth: BACKING_LINING_DEPTH, freestanding: false, annex: false, gap };
  }
  return {
    depth: Math.min(8.5, Math.max(BACKING_LINING_DEPTH, gap + 0.85)),
    freestanding: false,
    annex: true,
    gap,
  };
}
