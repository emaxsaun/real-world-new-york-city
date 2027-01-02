// Off-thread tile analysis (2027-01-02, measured-techniques pass).
//
// The tile builder's wall-dedup analysis — duplicate-footprint
// suppression and coplanar wall conflict detection — is pure
// arithmetic over plain numbers: building facts, footprint
// centroids/areas, and wall edges. On the main thread it ran as one
// indivisible block inside the sliced generator (worst build steps
// measured 187-259 ms), because advanceBuild can only budget
// between yields and this block had none. The same class of work
// runs in a worker in the reference implementations: unpack and
// geometry jobs are separate, small, and off the frame thread.
//
// This module is the pure half: the exact duplicate/wall algorithm
// over plain arrays, shared by the worker (below, as a Blob source
// built from this file's own function text) and by the inline
// fallback when workers are unavailable. The game.ts builder calls
// analyzeTileWalls() and yields while the worker runs; if the
// worker fails or times out, the identical computation runs inline
// in yields, so the drawn city is byte-for-byte the same either
// way. No assets, code, or art are borrowed — this is the city's
// own dedup logic, moved off the frame thread.

export interface WallAnalysisInput {
  /** Per building: [part, hasName, levels, height, minHeight, cx, cz, area]. */
  buildings: readonly (readonly number[])[];
  /** Per building, its wall edges as flat [ax,az,bx,bz,len,dx,dz,nx,nz,mx,mz] rows. */
  edges: readonly (readonly (readonly number[])[])[];
  /** Building indexes suppressed before analysis (parts coverage etc.). */
  hidden: readonly number[];
}

export interface WallAnalysisResult {
  /** Building indexes to suppress as exact duplicates. */
  hiddenBuildings: number[];
  /** Wall keys ("bi:ei") suppressed as fully covered by a neighbour. */
  hiddenWalls: string[];
  /** Partial-overlap conflict pairs [keyA, keyB] for offsetting. */
  conflictPairs: [string, string][];
  /** Kept walls [key, rank] for coplanarWallOffsets. */
  keptWalls: [string, number][];
}

/** The duplicate + coplanar-wall analysis, pure. Mirrors the block
 * that used to run inline in buildTile (game.ts, 2027-01-02): same
 * thresholds, same ranks, same pair ordering, so worker and inline
 * results agree exactly. */
export function analyzeWallsPure(input: WallAnalysisInput): WallAnalysisResult {
  const buildings = input.buildings;
  const hiddenBuildings = new Set<number>(input.hidden);
  // Exact duplicate footprints: non-part outlines whose centroids
  // coincide and areas match within 12% render once (the better
  // score wins: named, more levels, taller).
  for (let i = 0; i < buildings.length; i++) {
    const a = buildings[i] as readonly number[];
    if (!a || a[0] || hiddenBuildings.has(i)) continue;
    for (let j = i + 1; j < buildings.length; j++) {
      const b = buildings[j] as readonly number[];
      if (!b || b[0] || hiddenBuildings.has(j)) continue;
      const dcx = (a[5] ?? 0) - (b[5] ?? 0), dcz = (a[6] ?? 0) - (b[6] ?? 0);
      if (Math.hypot(dcx, dcz) < 1.2 &&
          Math.abs((a[7] ?? 0) - (b[7] ?? 0)) < Math.max(a[7] ?? 0, b[7] ?? 0) * 0.12) {
        const score = (q: readonly number[]) => (q[1] ? 1000 : 0) + (q[2] ?? 0) * 20 + (q[3] ?? 0);
        hiddenBuildings.add(score(a) >= score(b) ? j : i);
        if (hiddenBuildings.has(i)) break;
      }
    }
  }
  // Cyclone/Wheel-lot suppressions are applied by the caller on the
  // main thread (they need no analysis); they join hiddenBuildings
  // before walls are collected there too — here they arrive via
  // input.hidden merged by the caller before posting. To keep the
  // worker result identical, the caller folds them in first.
  interface WallRef { bi: number; ei: number; e: readonly number[]; minH: number; h: number; rank: number }
  const walls: WallRef[] = [];
  buildings.forEach((b, bi) => {
    if (!b || hiddenBuildings.has(bi)) return;
    (input.edges[bi] ?? []).forEach((edge, ei) => {
      const len = edge[4] ?? 0;
      if (len < 2) return;
      walls.push({ bi, ei, e: edge, minH: Math.max(0, b[4] ?? 0), h: b[3] ?? 0,
        rank: (b[0] ? 4000 : 0) + (b[1] ? 500 : 0) + (b[2] ?? 0) * 12 + len });
    });
  });
  const grid = new Map<string, WallRef[]>();
  for (const w of walls) {
    const len = w.e[4] ?? 0;
    const steps = Math.max(1, Math.ceil(len / 12));
    for (let i = 0; i <= steps; i++) {
      const x = (w.e[0] ?? 0) + ((w.e[5] ?? 0) * len) * i / steps;
      const z = (w.e[1] ?? 0) + ((w.e[6] ?? 0) * len) * i / steps;
      const k = `${Math.floor(x / 24)},${Math.floor(z / 24)}`;
      const list = grid.get(k) ?? [];
      if (!list.includes(w)) list.push(w);
      grid.set(k, list);
    }
  }
  const hiddenWalls = new Set<string>();
  const seenPairs = new Set<string>();
  const conflictPairs: [string, string][] = [];
  for (const w of walls) {
    const len = w.e[4] ?? 0;
    const near = new Set<WallRef>();
    const steps = Math.max(1, Math.ceil(len / 12));
    for (let i = 0; i <= steps; i++) {
      const x = (w.e[0] ?? 0) + ((w.e[5] ?? 0) * len) * i / steps;
      const z = (w.e[1] ?? 0) + ((w.e[6] ?? 0) * len) * i / steps;
      for (let gx = Math.floor(x / 24) - 1; gx <= Math.floor(x / 24) + 1; gx++)
        for (let gz = Math.floor(z / 24) - 1; gz <= Math.floor(z / 24) + 1; gz++)
          for (const q of grid.get(`${gx},${gz}`) ?? []) near.add(q);
    }
    for (const q of near) {
      if (q.bi === w.bi) continue;
      const pair = w.bi < q.bi || (w.bi === q.bi && w.ei < q.ei)
        ? `${w.bi}:${w.ei}|${q.bi}:${q.ei}` : `${q.bi}:${q.ei}|${w.bi}:${w.ei}`;
      if (seenPairs.has(pair)) continue;
      seenPairs.add(pair);
      const a = w.e, b = q.e;
      if (Math.abs((a[5] ?? 0) * (b[5] ?? 0) + (a[6] ?? 0) * (b[6] ?? 0)) < 0.997) continue;
      const plane = Math.abs(((b[8] ?? 0) - (a[0] ?? 0)) * (a[7] ?? 0) + ((b[9] ?? 0) - (a[1] ?? 0)) * (a[8] ?? 0));
      if (plane > 0.28) continue;
      const p0 = ((b[0] ?? 0) - (a[0] ?? 0)) * (a[5] ?? 0) + ((b[1] ?? 0) - (a[1] ?? 0)) * (a[6] ?? 0);
      const p1 = ((b[2] ?? 0) - (a[0] ?? 0)) * (a[5] ?? 0) + ((b[3] ?? 0) - (a[1] ?? 0)) * (a[6] ?? 0);
      const overlap = Math.min(len, Math.max(p0, p1)) - Math.max(0, Math.min(p0, p1));
      if (overlap < 2) continue;
      if (Math.min(w.h, q.h) - Math.max(w.minH, q.minH) < 0.5) continue;
      const wCoversQ = overlap >= (b[4] ?? 0) - 0.3 && w.minH <= q.minH + 0.25 && w.h >= q.h - 0.25;
      const qCoversW = overlap >= len - 0.3 && q.minH <= w.minH + 0.25 && q.h >= w.h - 0.25;
      if (wCoversQ && qCoversW) hiddenWalls.add(w.rank >= q.rank ? `${q.bi}:${q.ei}` : `${w.bi}:${w.ei}`);
      else if (wCoversQ) hiddenWalls.add(`${q.bi}:${q.ei}`);
      else if (qCoversW) hiddenWalls.add(`${w.bi}:${w.ei}`);
      else conflictPairs.push([`${w.bi}:${w.ei}`, `${q.bi}:${q.ei}`]);
    }
  }
  return {
    hiddenBuildings: [...hiddenBuildings],
    hiddenWalls: [...hiddenWalls],
    conflictPairs,
    keptWalls: walls
      .filter((w) => !hiddenWalls.has(`${w.bi}:${w.ei}`))
      .map((w) => [`${w.bi}:${w.ei}`, w.rank] as [string, number]),
  };
}

// --- worker plumbing (same Blob pattern as tileDecode.ts) ----------
let worker: Worker | null = null;
let failed = false;
let nextId = 0;
const pending = new Map<number, {
  input: WallAnalysisInput;
  resolve: (value: WallAnalysisResult) => void;
}>();

function ensureWorker(): Worker | null {
  if (failed || worker) return worker;
  try {
    // The pure function above is self-contained (no imports, no
    // closure state), so its own source text is the worker body.
    const source =
      `const analyzeWallsPure = ${analyzeWallsPure.toString()};\n` +
      `self.onmessage = ({data:{id,input}}) => {\n` +
      `  try { self.postMessage({id, result: analyzeWallsPure(input)}); }\n` +
      `  catch { self.postMessage({id, result: null}); }\n` +
      `};`;
    const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    try { worker = new Worker(url); } finally { URL.revokeObjectURL(url); }
    worker.onmessage = ({ data }: MessageEvent<{ id: number; result: WallAnalysisResult | null }>) => {
      const job = pending.get(data.id);
      if (!job) return;
      pending.delete(data.id);
      job.resolve(data.result ?? analyzeWallsPure(job.input));
    };
    worker.onerror = () => {
      failed = true;
      worker?.terminate(); worker = null;
      for (const job of pending.values()) job.resolve(analyzeWallsPure(job.input));
      pending.clear();
    };
  } catch { failed = true; }
  return worker;
}

/** Analyze one tile's walls off-thread when a worker is available;
 * the identical pure computation inline otherwise. Never rejects:
 * a failed worker resolves with the inline result. */
export function analyzeTileWalls(input: WallAnalysisInput): Promise<WallAnalysisResult> {
  const w = ensureWorker();
  if (!w) return Promise.resolve(analyzeWallsPure(input));
  return new Promise(resolve => {
    const id = nextId++;
    pending.set(id, { input, resolve });
    try { w.postMessage({ id, input }); }
    catch { pending.delete(id); resolve(analyzeWallsPure(input)); }
  });
}

/** Test hook: is the worker path live (not fallen back)? */
export function wallWorkerLive(): boolean {
  return worker != null && !failed;
}
