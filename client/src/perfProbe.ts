// Phase 1 performance instrumentation (2026-12-29): measure, do not fix.
//
// The owner reports 18-40 fps on an M4 MacBook Pro where a narrower
// comparison game holds 60, and three rounds of tweaks moved nothing
// measurable. This module is the evidence kit for that argument:
// kill-switch URL flags, per-stage sample rings (p50/p95 over the last
// ten seconds and the session), WebGL2 GPU timer queries, long-task
// observation, tile-pipeline stage records, invisible-wall hit records
// and governor change events. It changes no gameplay and no look: with
// no flag present the game allocates none of it and pays one boolean
// check where a hook sits. Every number it reports was measured in the
// session that reports it; anything the browser does not expose (GC
// pauses, power mode on most browsers) is reported as unavailable,
// never estimated into existence.
//
// Pure halves (flag parsing, statistics) import nothing and touch no
// DOM, so the guards can hold them offline. The probe class itself is
// only constructed under ?perf=1 / ?bench=1 (or any kill switch, so an
// experiment URL always carries its own evidence), or when the City
// Guide Controls Perf toggles start a session — the pane and the
// phone have no URL bar, so the same experiments live in-game and
// flip live through debug.perf.setExperiment. The baseline under
// measurement is the pushed GitHub head plus this instrumentation;
// last night's perf attempts were reverted unproven (docs/perf/LOG.md).

export type DrawLayer = "buildings" | "roads" | "props";

export interface PerfFlags {
  /** ?perf=1 (or #perf): overlay + recording. Any kill switch below
   * also turns recording on, so an experiment never runs unmeasured. */
  enabled: boolean;
  /** Run all update logic, skip the render entirely. */
  noRender: boolean;
  /** Render + streaming only; simulation (player, traffic, people,
   * gameplay, physics) frozen. Streaming keeps running so the city
   * can finish loading before the measurement means anything. */
  noUpdate: boolean;
  /** Pinned internal pixel ratio (governor pixel lever disabled). */
  dpr: number | null;
  lensOff: boolean;
  /** There is no AO pass to disable (removed 2026-12-26, polishPass.ts);
   * the flag is accepted and reported as a no-op so the matrix stays
   * honest instead of silently pretending. */
  aoOff: boolean;
  dofOff: boolean;
  bloomOff: boolean;
  /** Lens render-target MSAA samples. The canvas context's own MSAA is
   * fixed at creation and reported separately. */
  msaa: number | null;
  shadowsOff: boolean;
  shadowSize: number | null;
  /** Confirm WebGPU composite off for the session, whatever the saved
   * preference or auto-detect says. */
  webgpuOff: boolean;
  pedsOff: boolean;
  trafficOff: boolean;
  /** Cap on held built tiles (MAX_TILES). */
  tiles: number | null;
  weatherOff: boolean;
  interiorsOff: boolean;
  draw: DrawLayer | null;
  /** Every recognised flag exactly as written, for the report. */
  raw: Record<string, string>;
}

const NUMERIC_FLAGS = ["dpr", "msaa", "shadowSize", "tiles"] as const;
const BOOLEAN_FLAGS = [
  "noRender", "noUpdate", "lens", "ao", "dof", "bloom", "shadows",
  "webgpu", "peds", "traffic", "weather", "interiors",
] as const;

/** Parse ?perf=1 and the kill switches from query and hash alike (an
 * embedding shell can strip a query; #perf=1&noRender survives it). Unknown
 * parameters are ignored; malformed values disable that one flag and
 * are still recorded in raw, so a typo shows in the report instead of
 * silently measuring the wrong experiment. */
export function parsePerfFlags(search: string, hash: string): PerfFlags {
  const params = new URLSearchParams();
  try {
    for (const [k, v] of new URLSearchParams(search)) params.set(k, v);
  } catch { /* a malformed query is not a perf session */ }
  try {
    const hashBody = hash.replace(/^#/, "");
    if (hashBody.includes("=") || BOOLEAN_FLAGS.some((f) => hashBody === f)) {
      for (const [k, v] of new URLSearchParams(hashBody)) {
        if (!params.has(k)) params.set(k, v);
      }
    }
  } catch { /* same */ }

  const raw: Record<string, string> = {};
  const present = (name: string): boolean => {
    if (!params.has(name)) return false;
    raw[name] = params.get(name) ?? "";
    return true;
  };
  const off = (name: string): boolean => {
    if (!present(name)) return false;
    const v = (params.get(name) ?? "").toLowerCase();
    return v === "0" || v === "off" || v === "false" || v === "no";
  };
  const bare = (name: string): boolean => {
    if (!present(name)) return false;
    const v = (params.get(name) ?? "").toLowerCase();
    return v === "" || v === "1" || v === "true" || v === "on";
  };
  const numeric = (name: (typeof NUMERIC_FLAGS)[number]): number | null => {
    if (!present(name)) return null;
    const v = Number(params.get(name));
    return Number.isFinite(v) && v > 0 ? v : null;
  };

  const dprRaw = numeric("dpr");
  const msaaRaw = numeric("msaa");
  const shadowRaw = numeric("shadowSize");
  const tilesRaw = numeric("tiles");
  present("perf");
  present("draw");
  const drawRaw = (params.get("draw") ?? "").toLowerCase();
  const flags: PerfFlags = {
    enabled: false,
    noRender: bare("noRender"),
    noUpdate: bare("noUpdate"),
    dpr: dprRaw != null ? Math.min(3, Math.max(0.25, dprRaw)) : null,
    lensOff: off("lens"),
    aoOff: off("ao"),
    dofOff: off("dof"),
    bloomOff: off("bloom"),
    msaa: msaaRaw != null ? [0, 2, 4, 8].includes(Math.round(msaaRaw))
      ? Math.round(msaaRaw) : null : null,
    shadowsOff: off("shadows"),
    shadowSize: shadowRaw != null
      ? [512, 1024, 1536, 2048, 3072, 4096].includes(Math.round(shadowRaw))
        ? Math.round(shadowRaw) : null
      : null,
    webgpuOff: off("webgpu"),
    pedsOff: off("peds"),
    trafficOff: off("traffic"),
    tiles: tilesRaw != null ? Math.min(20, Math.max(1, Math.round(tilesRaw))) : null,
    weatherOff: off("weather"),
    interiorsOff: off("interiors"),
    draw: drawRaw === "buildings" || drawRaw === "roads" || drawRaw === "props"
      ? drawRaw : null,
    raw,
  };
  // ?msaa=0 is a real experiment (numeric() refuses 0 as "absent").
  if (params.get("msaa") === "0") { flags.msaa = 0; raw.msaa = "0"; }
  const perfOn = params.get("perf") === "1" || params.get("perf") === "" ||
    params.get("perf") === "true";
  flags.enabled = perfOn || flags.noRender || flags.noUpdate ||
    flags.dpr != null || flags.lensOff || flags.aoOff || flags.dofOff ||
    flags.bloomOff || flags.msaa != null || flags.shadowsOff ||
    flags.shadowSize != null || flags.webgpuOff || flags.pedsOff ||
    flags.trafficOff || flags.tiles != null || flags.weatherOff ||
    flags.interiorsOff || flags.draw != null;
  return flags;
}

export function perfEnabledFromUrl(search: string, hash: string): boolean {
  return parsePerfFlags(search, hash).enabled;
}

/** The experiment matrix, documented in the overlay and FINDINGS.md.
 * Each flag disables exactly one thing; combining flags is allowed
 * but then the delta belongs to the combination, not to either flag. */
export const PERF_FLAG_DOCS: readonly { flag: string; meaning: string }[] = [
  { flag: "?perf=1", meaning: "Profiler overlay + Copy report (JSON). Recording only; nothing else changes." },
  { flag: "?bench=1", meaning: "Benchmark panel: bookmarks + scripted routes, each with a perf report." },
  { flag: "?noRender", meaning: "All update logic runs, renderer.render skipped. Frame interval here is the CPU ceiling." },
  { flag: "?noUpdate", meaning: "Render + streaming only; player/traffic/people/gameplay/physics frozen." },
  { flag: "?dpr=1|1.25|1.5|2", meaning: "Pin internal pixel ratio; governor pixel lever disabled for the session." },
  { flag: "?lens=0", meaning: "Desktop lens (half-float target + blur + composite) never allocated." },
  { flag: "?ao=0", meaning: "No-op, reported as such: the lens has no AO pass (removed 2026-12-26)." },
  { flag: "?dof=0", meaning: "Lens depth blur strength 0; bloom/vignette/composite still run." },
  { flag: "?bloom=0", meaning: "Lens bloom term 0; blur/composite still run." },
  { flag: "?msaa=0|2|4", meaning: "Lens target MSAA samples. Canvas MSAA is fixed at context creation (reported)." },
  { flag: "?shadows=0", meaning: "Shadow map disabled entirely (contact blobs stay)." },
  { flag: "?shadowSize=1024|2048|3072", meaning: "Sun shadow map size for the session." },
  { flag: "?webgpu=0", meaning: "WebGPU composite forced off, overriding saved preference and auto-detect." },
  { flag: "?peds=0", meaning: "Pedestrian update skipped (crowd still drawn, frozen)." },
  { flag: "?traffic=0", meaning: "Traffic update skipped (cars still drawn, frozen)." },
  { flag: "?tiles=N", meaning: "Held built-tile cap (MAX_TILES) set to N." },
  { flag: "?weather=0", meaning: "Weather forced clear for the session." },
  { flag: "?interiors=0", meaning: "Interior entry refused for the session." },
  { flag: "?draw=buildings|roads|props", meaning: "Render only that material layer (untagged meshes count as props; sky hidden)." },
] as const;

// --- statistics -----------------------------------------------------------

export interface SampleStats {
  count: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
}

export const EMPTY_STATS: SampleStats = {
  count: 0, meanMs: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, maxMs: 0,
};

export function statsOf(values: readonly number[]): SampleStats {
  const clean = values
    .filter((v) => Number.isFinite(v) && v >= 0)
    .sort((a, b) => a - b);
  if (clean.length === 0) return { ...EMPTY_STATS };
  const at = (p: number) =>
    clean[Math.min(clean.length - 1, Math.floor(p * clean.length))] ?? 0;
  const sum = clean.reduce((n, v) => n + v, 0);
  return {
    count: clean.length,
    meanMs: sum / clean.length,
    p50Ms: at(0.5),
    p95Ms: at(0.95),
    p99Ms: at(0.99),
    maxMs: clean[clean.length - 1] ?? 0,
  };
}

/** Timestamped ring of millisecond samples. Capacity is minutes of
 * frames; the ten-second window is what the overlay headlines, the
 * session window is what a route report keeps. */
export class SampleRing {
  private times: Float64Array;
  private values: Float64Array;
  private head = 0;
  private count = 0;

  constructor(private capacity = 7200) {
    this.times = new Float64Array(capacity);
    this.values = new Float64Array(capacity);
  }

  push(tMs: number, valueMs: number): void {
    if (!Number.isFinite(tMs) || !Number.isFinite(valueMs) || valueMs < 0) return;
    this.times[this.head] = tMs;
    this.values[this.head] = valueMs;
    this.head = (this.head + 1) % this.capacity;
    this.count = Math.min(this.count + 1, this.capacity);
  }

  reset(): void { this.head = 0; this.count = 0; }
  get size(): number { return this.count; }

  private collect(sinceMs: number | null): number[] {
    const out: number[] = [];
    const start = (this.head - this.count + this.capacity) % this.capacity;
    for (let i = 0; i < this.count; i++) {
      const idx = (start + i) % this.capacity;
      if (sinceMs != null && (this.times[idx] ?? 0) < sinceMs) continue;
      out.push(this.values[idx] ?? 0);
    }
    return out;
  }

  windowStats(nowMs: number, windowMs = 10_000): SampleStats {
    return statsOf(this.collect(nowMs - windowMs));
  }

  sessionStats(): SampleStats {
    return statsOf(this.collect(null));
  }

  lastValues(n: number): number[] {
    const all = this.collect(null);
    return all.slice(Math.max(0, all.length - n));
  }
}

/** Display refresh estimate from frame intervals: the fastest stable
 * cluster, not the single luckiest frame. Returns null until enough
 * intervals exist; the raw minimum travels beside it in the report so
 * a 120 Hz ProMotion panel is judged against 120, not assumed 60. */
export function estimateRefreshHz(intervalsMs: readonly number[]): number | null {
  const clean = intervalsMs.filter((v) => Number.isFinite(v) && v > 2 && v < 100)
    .sort((a, b) => a - b);
  if (clean.length < 30) return null;
  const tenth = clean[Math.floor(clean.length * 0.1)] ?? 0;
  if (tenth <= 0) return null;
  const hz = 1000 / tenth;
  const common = [30, 48, 50, 60, 72, 90, 120, 144, 165, 240];
  let best: number | null = null;
  for (const c of common) {
    if (Math.abs(c - hz) / c < 0.08) best = c;
  }
  return best ?? Math.round(hz);
}

// --- GPU timer queries ------------------------------------------------------

/** The slice of WebGL2 the timer needs; structural so guards can fake it. */
export interface TimerGl {
  getExtension(name: string): unknown;
  createQuery(): unknown;
  deleteQuery(query: unknown): void;
  beginQuery(target: number, query: unknown): void;
  endQuery(target: number): void;
  getQueryParameter(query: unknown, pname: number): unknown;
  getParameter(pname: number): unknown;
}

interface PendingQuery {
  label: string;
  query: unknown;
  shadow: boolean;
  issuedAt: number;
}

/** EXT_disjoint_timer_query_webgl2, one query at a time per pass
 * (TIME_ELAPSED_EXT queries cannot nest). Results are polled, never
 * waited on: a result lands a frame or two after its pass and is
 * filed under that pass's label. The shadow pass renders inside the
 * scene render, so it cannot be queried separately; scene GPU time
 * is split by whether that frame re-rendered the shadow map, and the
 * difference of the medians is reported as the derived shadow cost —
 * labelled derived, because that is what it is. */
export class GpuTimer {
  available = false;
  reason = "not probed";
  disjointCount = 0;
  private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null = null;
  private pending: PendingQuery[] = [];
  private rings = new Map<string, SampleRing>();
  private sceneShadow = new SampleRing(3600);
  private sceneNoShadow = new SampleRing(3600);

  constructor(private gl: TimerGl | null) {
    if (!gl) { this.reason = "no WebGL context"; return; }
    try {
      const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as
        { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
      if (!ext) {
        this.reason = "EXT_disjoint_timer_query_webgl2 unavailable in this browser";
        return;
      }
      this.ext = ext;
      this.available = true;
      this.reason = "EXT_disjoint_timer_query_webgl2";
    } catch {
      this.reason = "timer query extension threw on probe";
    }
  }

  private ring(label: string): SampleRing {
    let r = this.rings.get(label);
    if (!r) { r = new SampleRing(3600); this.rings.set(label, r); }
    return r;
  }

  /** Run fn inside one timer query. Without the extension fn simply
   * runs — the experiment must never depend on the meter existing. */
  wrap<T>(label: string, shadow: boolean, fn: () => T): T {
    if (!this.available || !this.gl || !this.ext || this.pending.length > 24) {
      return fn();
    }
    let query: unknown = null;
    try {
      query = this.gl.createQuery();
      this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, query);
    } catch {
      return fn();
    }
    try {
      return fn();
    } finally {
      try {
        this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
        this.pending.push({ label, query, shadow, issuedAt: performance.now() });
      } catch {
        try { this.gl.deleteQuery(query); } catch { /* already gone */ }
      }
    }
  }

  /** Collect finished results. QUERY_RESULT_AVAILABLE is 0x8867,
   * QUERY_RESULT 0x8866 in WebGL2; nanoseconds come back. */
  poll(nowMs: number): void {
    if (!this.available || !this.gl || !this.ext || this.pending.length === 0) return;
    try {
      if (this.gl.getParameter(this.ext.GPU_DISJOINT_EXT)) {
        this.disjointCount++;
        for (const p of this.pending) {
          try { this.gl.deleteQuery(p.query); } catch { /* gone */ }
        }
        this.pending = [];
        return;
      }
    } catch { /* disjoint unreadable: keep polling results */ }
    const still: PendingQuery[] = [];
    for (const p of this.pending) {
      let done = false;
      try {
        done = this.gl.getQueryParameter(p.query, 0x8867) === true;
      } catch { done = true; }
      if (!done) {
        // A query that never answers must not accumulate forever.
        if (nowMs - p.issuedAt < 2000) still.push(p);
        else { try { this.gl.deleteQuery(p.query); } catch { /* gone */ } }
        continue;
      }
      try {
        const ns = Number(this.gl.getQueryParameter(p.query, 0x8866));
        if (Number.isFinite(ns) && ns >= 0) {
          const ms = ns / 1e6;
          this.ring(p.label).push(p.issuedAt, ms);
          if (p.label === "scene" || p.label === "plainRender") {
            (p.shadow ? this.sceneShadow : this.sceneNoShadow)
              .push(p.issuedAt, ms);
          }
        }
      } catch { /* result unreadable: drop it */ }
      try { this.gl.deleteQuery(p.query); } catch { /* gone */ }
    }
    this.pending = still;
  }

  stats(nowMs: number): Record<string, { last10s: SampleStats; session: SampleStats }> {
    const out: Record<string, { last10s: SampleStats; session: SampleStats }> = {};
    for (const [label, ring] of this.rings) {
      out[label] = { last10s: ring.windowStats(nowMs), session: ring.sessionStats() };
    }
    return out;
  }

  /** Derived shadow-pass cost: median scene GPU time on frames that
   * re-rendered the shadow map minus the median on frames that did
   * not. Null until both sides have samples. */
  shadowDerived(nowMs: number): {
    withShadow: SampleStats; withoutShadow: SampleStats;
    derivedP50DeltaMs: number | null;
  } {
    const withShadow = this.sceneShadow.windowStats(nowMs, 60_000);
    const withoutShadow = this.sceneNoShadow.windowStats(nowMs, 60_000);
    return {
      withShadow,
      withoutShadow,
      derivedP50DeltaMs: withShadow.count >= 5 && withoutShadow.count >= 5
        ? withShadow.p50Ms - withoutShadow.p50Ms : null,
    };
  }

  reset(): void {
    for (const ring of this.rings.values()) ring.reset();
    this.sceneShadow.reset();
    this.sceneNoShadow.reset();
    this.disjointCount = 0;
  }
}

// --- tile pipeline + wall records -------------------------------------------

export type TileStage =
  | "built" | "building" | "build-queue" | "fetching" | "fetch-queue"
  | "parsed-cache" | "retry-backoff" | "bad-tile" | "desired-not-queued"
  | "not-requested";

/** One tile's journey from first wanted to installed. Timestamps are
 * performance.now() in the session; durations are derived in the
 * report. fetchMs covers the whole shell fetch (device-store lookup,
 * network, server pull if stale, JSON parse) because those stages
 * live inside App's fetchTile; the report says so rather than
 * inventing a split it cannot see. */
export interface TilePipelineRecord {
  key: string;
  tx: number;
  tz: number;
  desiredAt: number | null;
  fetchQueuedAt: number | null;
  fetchStartAt: number | null;
  fetchEndAt: number | null;
  fetchMode: string | null;
  fetchError: boolean;
  fromParsedCache: boolean;
  buildQueuedAt: number | null;
  buildStartAt: number | null;
  installedAt: number | null;
  buildSlices: number;
  buildSliceTotalMs: number;
  buildSliceMaxMs: number;
  lastBudgetMs: number | null;
  lastUrgent: boolean | null;
}

export function newTileRecord(key: string, tx: number, tz: number): TilePipelineRecord {
  return {
    key, tx, tz,
    desiredAt: null, fetchQueuedAt: null, fetchStartAt: null,
    fetchEndAt: null, fetchMode: null, fetchError: false,
    fromParsedCache: false, buildQueuedAt: null, buildStartAt: null,
    installedAt: null, buildSlices: 0, buildSliceTotalMs: 0,
    buildSliceMaxMs: 0, lastBudgetMs: null, lastUrgent: null,
  };
}

/** One keepOnBuiltGround activation while driving. By the owner's
 * requirement every one of these is a bug, not normal behaviour: the
 * overlay shows the count in red and a bench driving route fails on
 * any nonzero count. */
export interface WallHit {
  atMs: number;
  speedMps: number;
  speedMph: number;
  x: number;
  z: number;
  attemptedX: number;
  attemptedZ: number;
  missingTile: string;
  missingStage: TileStage;
  /** How far past the built edge the car tried to step, metres. */
  penetrationM: number;
  /** Distance from the car to the nearest built tile rect, metres. */
  nearestBuiltDistM: number;
  frameEmaMs: number;
  fps: number;
  streamingCount: number;
}

export interface GovernorEvent {
  atMs: number;
  frameEmaMs: number;
  changes: Record<string, { from: unknown; to: unknown }>;
}

// --- the probe ----------------------------------------------------------------

export class PerfProbe {
  readonly startedAt = performance.now();
  /** Recording gate: the profiler toggle off stops recording
   * (bench routes keep it on); the probe stays allocated so the
   * last report remains copyable. */
  recording = true;
  private rings = new Map<string, SampleRing>();
  longTaskCount = 0;
  longTaskTotalMs = 0;
  longTaskMaxMs = 0;
  longTaskSupported = false;
  private longTaskObserver: PerformanceObserver | null = null;
  wallHits: WallHit[] = [];
  walkWallHits = 0;
  tileRecords = new Map<string, TilePipelineRecord>();
  completedTiles: TilePipelineRecord[] = [];
  governorEvents: GovernorEvent[] = [];
  shadowRefreshCount = 0;
  private shadowRefreshTimes: number[] = [];
  heapSamplesMB: number[] = [];
  battery: { charging: boolean; level: number } | null = null;
  batterySupported = false;

  constructor(public flags: PerfFlags) {
    try {
      if (typeof PerformanceObserver !== "undefined" &&
          PerformanceObserver.supportedEntryTypes?.includes("longtask")) {
        this.longTaskSupported = true;
        this.longTaskObserver = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (entry.duration < 50) continue;
            this.longTaskCount++;
            this.longTaskTotalMs += entry.duration;
            this.longTaskMaxMs = Math.max(this.longTaskMaxMs, entry.duration);
          }
        });
        this.longTaskObserver.observe({ entryTypes: ["longtask"] });
      }
    } catch { this.longTaskSupported = false; }
    try {
      const nav = navigator as Navigator & {
        getBattery?: () => Promise<{ charging: boolean; level: number }>;
      };
      if (typeof nav.getBattery === "function") {
        this.batterySupported = true;
        void nav.getBattery().then((b) => {
          this.battery = { charging: b.charging, level: b.level };
        }).catch(() => { this.batterySupported = false; });
      }
    } catch { this.batterySupported = false; }
  }

  ring(name: string): SampleRing {
    let r = this.rings.get(name);
    if (!r) { r = new SampleRing(); this.rings.set(name, r); }
    return r;
  }

  record(name: string, ms: number, nowMs = performance.now()): void {
    if (!this.recording) return;
    this.ring(name).push(nowMs, ms);
  }

  sectionStats(nowMs: number): Record<string, { last10s: SampleStats; session: SampleStats }> {
    const out: Record<string, { last10s: SampleStats; session: SampleStats }> = {};
    for (const [name, ring] of this.rings) {
      out[name] = { last10s: ring.windowStats(nowMs), session: ring.sessionStats() };
    }
    return out;
  }

  noteShadowRefresh(nowMs: number): void {
    if (!this.recording) return;
    this.shadowRefreshCount++;
    this.shadowRefreshTimes.push(nowMs);
    if (this.shadowRefreshTimes.length > 600) {
      this.shadowRefreshTimes.splice(0, this.shadowRefreshTimes.length - 600);
    }
  }

  shadowRefreshPerSec(nowMs: number, windowMs = 10_000): number {
    const n = this.shadowRefreshTimes.filter((t) => t >= nowMs - windowMs).length;
    return n / (windowMs / 1000);
  }

  tileRecord(key: string, tx: number, tz: number): TilePipelineRecord {
    let rec = this.tileRecords.get(key);
    if (!rec) {
      rec = newTileRecord(key, tx, tz);
      this.tileRecords.set(key, rec);
      // Bounded: a long drive touches hundreds of tiles; the recent
      // pipeline is the evidence, not the whole session's archaeology.
      if (this.tileRecords.size > 400) {
        const oldest = this.tileRecords.keys().next().value;
        if (oldest && oldest !== key) this.tileRecords.delete(oldest);
      }
    }
    return rec;
  }

  completeTile(rec: TilePipelineRecord): void {
    this.completedTiles.push({ ...rec });
    if (this.completedTiles.length > 200) {
      this.completedTiles.splice(0, this.completedTiles.length - 200);
    }
  }

  /** Stage-duration distributions over completed tiles. A stage that
   * never happened (parsed-cache tiles skip fetch) contributes no
   * sample rather than a flattering zero. */
  tileStageStats(): Record<string, SampleStats> {
    const pick = (fn: (r: TilePipelineRecord) => number | null) =>
      statsOf(this.completedTiles
        .map(fn)
        .filter((v): v is number => v != null && Number.isFinite(v) && v >= 0));
    const span = (a: number | null, b: number | null) =>
      a != null && b != null ? b - a : null;
    return {
      desiredToFetchStartMs: pick((r) => span(r.desiredAt, r.fetchStartAt)),
      fetchMs: pick((r) => span(r.fetchStartAt, r.fetchEndAt)),
      fetchEndToBuildStartMs: pick((r) => span(r.fetchEndAt, r.buildStartAt)),
      buildQueueWaitMs: pick((r) => span(r.buildQueuedAt, r.buildStartAt)),
      buildWallMs: pick((r) => span(r.buildStartAt, r.installedAt)),
      buildSliceTotalMs: pick((r) => r.buildSlices > 0 ? r.buildSliceTotalMs : null),
      desiredToInstalledMs: pick((r) => span(r.desiredAt, r.installedAt)),
    };
  }

  reset(): void {
    for (const ring of this.rings.values()) ring.reset();
    this.longTaskCount = 0;
    this.longTaskTotalMs = 0;
    this.longTaskMaxMs = 0;
    this.wallHits = [];
    this.walkWallHits = 0;
    this.completedTiles = [];
    this.governorEvents = [];
    this.shadowRefreshCount = 0;
    this.shadowRefreshTimes = [];
    this.heapSamplesMB = [];
    resetUiReactSamples();
  }

  dispose(): void {
    try { this.longTaskObserver?.disconnect(); } catch { /* gone */ }
    this.longTaskObserver = null;
  }
}

// --- UI/React timing (shell side) ----------------------------------------------
// The game measures sendHud (building the HUD object + dispatching it
// into React). The shell measures dispatch-to-effect here, so the
// report can separate "the game spent" from "React spent". Samples
// only land while a perf session records; the check is one boolean.

const uiReactRing = new SampleRing(3600);
let uiReactEnabled = false;

export function setUiReactRecording(on: boolean): void {
  uiReactEnabled = on;
}

export function recordUiReactMs(ms: number): void {
  if (uiReactEnabled) uiReactRing.push(performance.now(), ms);
}

export function uiReactStats(nowMs: number): { last10s: SampleStats; session: SampleStats } {
  return {
    last10s: uiReactRing.windowStats(nowMs),
    session: uiReactRing.sessionStats(),
  };
}

export function resetUiReactSamples(): void {
  uiReactRing.reset();
}
