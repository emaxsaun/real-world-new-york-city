// Phase 0 of the second polish pass: measure, decide, plan — no visual
// changes. This module is the pure half of the benchmark harness: the
// camera bookmarks every phase is judged on, the frame/memory arithmetic,
// the capability-tier classifier design, and the provisional budgets.
// Nothing here imports three.js or touches the DOM, so the guards can
// hold it to its promises offline. The live half (teleporting, sampling
// real frames, reading renderer.info) lives behind ?bench=1 in
// BenchPanel.tsx and the debug.bench hooks in game.ts; a player who
// never adds ?bench=1 runs none of it.
//
// Why bookmarks at all: "looks better" is not measurable, but the same
// sidewalk at the same hour on the same date, before and after a phase,
// is. Every bookmark pins place, facing, hour and date so screenshots
// and numbers compare across phases and devices. Crowd and traffic are
// not seeded, so counts vary run to run — the numbers that must not
// regress are frame time, draw calls, triangles and texture bytes.

/** The map's projection origin (server/src/actions.ts ORIGIN): game
 * meters convert through the same Times Square point the tiles were
 * projected with. z grows south, x grows east. */
export const BENCH_ORIGIN = { lat: 40.758, lon: -73.9855 } as const;
const METERS_PER_DEG_LAT = 111_320;
const METERS_PER_DEG_LON = 111_320 * Math.cos((BENCH_ORIGIN.lat * Math.PI) / 180);

export function latLonToGame(lat: number, lon: number): { x: number; z: number } {
  return {
    x: (lon - BENCH_ORIGIN.lon) * METERS_PER_DEG_LON,
    z: (BENCH_ORIGIN.lat - lat) * METERS_PER_DEG_LAT,
  };
}

export function gameToLatLon(x: number, z: number): { lat: number; lon: number } {
  return {
    lat: BENCH_ORIGIN.lat - z / METERS_PER_DEG_LAT,
    lon: BENCH_ORIGIN.lon + x / METERS_PER_DEG_LON,
  };
}

/** Compass heading the player faces (0 north, 90 east) to the game's
 * camYaw. The camera sits at pos + (sin(camYaw), cos(camYaw)) * dist
 * and looks back at the player, so facing north is camYaw 0 and
 * facing east is camYaw -PI/2. */
export function headingToCamYaw(headingDeg: number): number {
  return (-headingDeg * Math.PI) / 180;
}

export interface BenchBookmark {
  id: string;
  label: string;
  lat: number;
  lon: number;
  /** Compass heading faced on arrival. */
  headingDeg: number;
  /** Exact New York hour (fractional) and ISO date: the sun, season and
   * foliage are then identical on every run and device. A chosen date
   * invents no weather (seasonState), so rain is explicit below. */
  hour: number;
  date: string;
  /** Bench-only rain override; the live game has no rain switch. */
  rain?: boolean;
  /** Destination label handed to teleport's arrival logic (a bridge
   * lands on its promenade only when asked for by name). */
  destination?: string;
  /** What the owner must do by hand after arrival, when the shot is
   * somewhere teleport cannot honestly put the player (a ferry deck,
   * a station, a restaurant table). Null when arrival is the shot. */
  manual: string | null;
  /** What this bookmark is evidence for. */
  judges: string;
}

// One fixed summer week so foliage and sun match across phases. Times
// Square three ways because it is the densest tile and the dusk/night
// local-light test; the rest spread across boroughs and systems.
export const BENCH_BOOKMARKS: readonly BenchBookmark[] = [
  {
    id: "times-square-day", label: "Times Square — day",
    lat: 40.758, lon: -73.9855, headingDeg: 0,
    hour: 12.5, date: "2026-06-21", manual: null,
    judges: "Densest tile in daylight: facade variety, surface detail, draw calls at the ceiling.",
  },
  {
    id: "times-square-dusk", label: "Times Square — dusk",
    lat: 40.758, lon: -73.9855, headingDeg: 0,
    hour: 20.2, date: "2026-06-21", manual: null,
    judges: "The hero comparison: sky horizon, signs and windows beginning to light the street.",
  },
  {
    id: "times-square-night", label: "Times Square — night",
    lat: 40.758, lon: -73.9855, headingDeg: 0,
    hour: 22.5, date: "2026-06-21", manual: null,
    judges: "Local light or its absence: lit windows, signs and lamps on ground and walls.",
  },
  {
    id: "brownstone-golden-hour", label: "Park Slope brownstones — golden hour",
    lat: 40.67, lon: -73.981, headingDeg: 270,
    hour: 19.6, date: "2026-06-21", manual: null,
    judges: "Residential brick at low sun: material response, grounding AO, tree canopy against sky.",
  },
  {
    id: "central-park-lawns", label: "Central Park, Sheep Meadow",
    lat: 40.7716, lon: -73.9747, headingDeg: 180,
    hour: 15, date: "2026-06-21", manual: null,
    judges: "Vegetation and distance: lawns, leaf cards, skyline haze separating near from far.",
  },
  {
    id: "brooklyn-bridge", label: "Brooklyn Bridge promenade",
    lat: 40.7061, lon: -73.9969, headingDeg: 300,
    hour: 18.8, date: "2026-06-21", destination: "Brooklyn Bridge", manual: null,
    judges: "Structure over water: cables, deck, skyline aerial perspective, far-tile fade.",
  },
  {
    id: "ferry-deck", label: "Staten Island Ferry — deck",
    lat: 40.7013, lon: -74.0131, headingDeg: 180,
    hour: 17.5, date: "2026-06-21",
    manual: "Board the ferry at Whitehall, ride out, capture from the open deck facing the harbor.",
    judges: "Water shader, shoreline, skyline from the harbor; streaming while moving over water.",
  },
  {
    id: "rainy-night", label: "West Village — rainy night",
    lat: 40.7336, lon: -74.0027, headingDeg: 45,
    hour: 22, date: "2026-06-21", rain: true, manual: null,
    judges: "Wet street response: darker albedo, lamp spill on wet ground, fog muting.",
  },
  {
    id: "subway-station", label: "Times Square subway station",
    lat: 40.7553, lon: -73.987, headingDeg: 0,
    hour: 12.5, date: "2026-06-21",
    manual: "Enter the station and capture on the platform, facing down its length.",
    judges: "Interior/underground lighting and materials; the enclosed render path.",
  },
  {
    id: "restaurant-interior", label: "Restaurant interior",
    lat: 40.7305, lon: -74.0021, headingDeg: 90,
    hour: 19, date: "2026-06-21",
    manual: "Enter the nearest restaurant interior and capture facing across the room.",
    judges: "Interior light, glass and grounding at close range; Phase G's before picture.",
  },
  {
    id: "crowded-sidewalk", label: "Fifth Avenue sidewalk — close-up",
    lat: 40.7587, lon: -73.9776, headingDeg: 180,
    hour: 12.5, date: "2026-06-22", manual: null,
    judges: "People at close range: silhouettes, faces, hands, outfit variety (Phase D).",
  },
  {
    id: "traffic-closeup", label: "Eighth Avenue traffic — close-up",
    lat: 40.7506, lon: -73.9935, headingDeg: 0,
    hour: 17.5, date: "2026-06-22", manual: null,
    judges: "Vehicles at close range: body archetypes, glass, paint reflections, lights (Phase E).",
  },
  {
    id: "battery-water", label: "The Battery — water edge",
    lat: 40.7033, lon: -74.017, headingDeg: 225,
    hour: 18.5, date: "2026-06-21", manual: null,
    judges: "Shoreline foam, water fresnel, harbor sky; the edge of the built world over water.",
  },
] as const;

export function bookmarkById(id: string): BenchBookmark | null {
  return BENCH_BOOKMARKS.find((b) => b.id === id) ?? null;
}

/** ?bench=1 (or #bench where a pane strips the query) turns the harness
 * on. Anything else — including ?bench=0 — is the ordinary game. */
export function benchEnabledFromUrl(search: string, hash: string): boolean {
  try {
    const params = new URLSearchParams(search);
    if (params.get("bench") === "1") return true;
  } catch { /* a malformed query is not a bench session */ }
  return /(^|[#&])bench(=1)?(&|$)/.test(hash);
}

// --- frame statistics -------------------------------------------------------

export interface FrameStats {
  count: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  worstMs: number;
  /** Frames per second at the median frame; the honest headline, since
   * a mean hides the hitches a player feels. */
  fpsAtP50: number;
  /** Share of frames slower than two refresh intervals at 60 Hz. */
  hitchShare: number;
}

export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const clamped = Math.min(1, Math.max(0, p));
  const index = Math.min(sorted.length - 1, Math.floor(clamped * sorted.length));
  return sorted[index] ?? 0;
}

/** Frame intervals in, distribution out. Non-finite and tab-switch gaps
 * (>= 250 ms, the governor's own cutoff) are excluded and reported via
 * count, never silently averaged in. */
export function frameStats(samples: readonly number[]): FrameStats {
  const clean = samples
    .filter((ms) => Number.isFinite(ms) && ms > 0 && ms < 250)
    .sort((a, b) => a - b);
  if (clean.length === 0) {
    return { count: 0, meanMs: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, worstMs: 0, fpsAtP50: 0, hitchShare: 0 };
  }
  const sum = clean.reduce((n, ms) => n + ms, 0);
  const p50 = percentile(clean, 0.5);
  return {
    count: clean.length,
    meanMs: sum / clean.length,
    p50Ms: p50,
    p95Ms: percentile(clean, 0.95),
    p99Ms: percentile(clean, 0.99),
    worstMs: clean[clean.length - 1] ?? 0,
    fpsAtP50: p50 > 0 ? 1000 / p50 : 0,
    hitchShare: clean.filter((ms) => ms > 33.4).length / clean.length,
  };
}

// --- memory arithmetic ------------------------------------------------------

/** Bytes one texture holds on the GPU. Canvas textures are RGBA8;
 * mipmaps add a third again. Half-float targets (the desktop lens)
 * pass bytesPerPixel 8. Compressed formats would pass their real
 * block rate — that is Phase B's decision, recorded here when made. */
export function textureBytes(
  width: number, height: number,
  options: { bytesPerPixel?: number; mipmaps?: boolean } = {},
): number {
  const w = Math.max(0, Math.floor(width));
  const h = Math.max(0, Math.floor(height));
  if (!Number.isFinite(w) || !Number.isFinite(h)) return 0;
  const bpp = options.bytesPerPixel ?? 4;
  const base = w * h * bpp;
  return options.mipmaps === false ? base : Math.ceil(base * (4 / 3));
}

export interface TextureFact {
  width: number;
  height: number;
  bytesPerPixel?: number;
  mipmaps?: boolean;
}

export function textureMemoryMB(textures: readonly TextureFact[]): number {
  const bytes = textures.reduce((n, t) => n + textureBytes(t.width, t.height, t), 0);
  return bytes / 1_048_576;
}

// --- capability tiers -------------------------------------------------------
//
// Owner decision (2026-12-21): phones and tablets stay on the lean path.
// Spawn's earth ran badly on the owner's iPhone 15 Pro Max, so there is
// no lite lens for compact devices in this pass, capable or not. The
// probe therefore has a narrower job than first drafted: (1) confirm a
// compact device belongs on lean and catch the ones that need lean-
// reduced (budget Android, a device that has already reloaded under
// memory pressure), and (2) gather the measured evidence — GPU, memory,
// probe timings — that any future reconsideration would need. It never
// promotes a compact device past lean on its own. Desktop keeps today's
// rule exactly: gloss only with a real GPU and a fine pointer.
//
// The classifier is pure and conservative: unknown signals resolve to
// the safer tier, a memory-pressure reload outranks every other signal,
// and the UA floor (COMPACT_DEVICE in textures.ts) can only be confirmed
// or tightened, never loosened, by measurement.

export type BenchTier = "lean-reduced" | "lean" | "desktop" | "desktop-gloss" | "software";

export interface TierSignals {
  /** COMPACT_DEVICE today: iPhone/iPad UA, iPadOS-as-Mac touch, budget
   * Android, or a coarse pointer on a small screen. The floor. */
  compactFloor: boolean;
  coarsePointer: boolean;
  /** Software renderer (SwiftShader/llvmpipe): the lowPower path. */
  softwareGpu: boolean;
  gpuRenderer: string;
  /** navigator.deviceMemory in GB where exposed (Chrome/Android);
   * null on iOS, which never reports it. */
  deviceMemoryGB: number | null;
  hardwareConcurrency: number | null;
  maxTextureSize: number | null;
  /** A previous session on this device reloaded under memory pressure
   * (the game already comes back lighter; the probe must agree). */
  reloadedUnderPressure: boolean;
  /** Milliseconds for the fixed CPU workload in cpuProbeMs, or null
   * when not yet measured. Lower is faster. */
  cpuProbeMs: number | null;
  /** Milliseconds to render the current scene N times offscreen with
   * gl.finish, from debug.bench.timeRender; null when not measured. */
  gpuRenderMs: number | null;
}

export interface TierDecision {
  tier: BenchTier;
  /** Always false for compact tiers in this pass (owner decision). */
  liteLens: boolean;
  reasons: string[];
}

export function classifyTier(signals: TierSignals): TierDecision {
  const reasons: string[] = [];
  if (signals.softwareGpu) {
    reasons.push("software renderer: the lowPower path, no lens, smallest budgets");
    return { tier: "software", liteLens: false, reasons };
  }
  if (signals.coarsePointer && !signals.compactFloor) {
    reasons.push("coarse pointer but not compact (touch laptop class): desktop budgets, no lens");
    return { tier: "desktop", liteLens: false, reasons };
  }
  if (signals.compactFloor) {
    reasons.push("compact device: lean path by owner decision, no lite lens");
    if (signals.reloadedUnderPressure) {
      reasons.push("reloaded under memory pressure before: lean-reduced, never promoted");
      return { tier: "lean-reduced", liteLens: false, reasons };
    }
    if (signals.deviceMemoryGB != null && signals.deviceMemoryGB <= 2) {
      reasons.push(`deviceMemory ${signals.deviceMemoryGB} GB: lean-reduced`);
      return { tier: "lean-reduced", liteLens: false, reasons };
    }
    if (signals.hardwareConcurrency != null && signals.hardwareConcurrency <= 4 &&
        signals.deviceMemoryGB != null && signals.deviceMemoryGB <= 4) {
      reasons.push("few cores and little memory (Moto G class): lean-reduced");
      return { tier: "lean-reduced", liteLens: false, reasons };
    }
    if (signals.cpuProbeMs != null || signals.gpuRenderMs != null) {
      reasons.push("probe timings recorded as evidence only; they do not promote a compact device");
    }
    return { tier: "lean", liteLens: false, reasons };
  }
  reasons.push("desktop with a real GPU and fine pointer: the gloss tier, lens included");
  return { tier: "desktop-gloss", liteLens: false, reasons };
}

/** A fixed CPU workload (~tens of ms) whose only job is comparability
 * across devices: tile building is CPU work, so this is the number
 * that predicts build-step hitches. Pure arithmetic, no allocation in
 * the loop, result returned so the JIT cannot delete the work. */
export function cpuProbeWorkload(iterations = 2_000_000): number {
  let acc = 0;
  for (let i = 1; i <= iterations; i++) {
    acc += Math.sin(i * 0.001) * Math.cos(i * 0.0007);
    if (acc > 1e9) acc *= 0.5;
  }
  return acc;
}

// --- provisional budgets ----------------------------------------------------
//
// Conservative defaults proposed in Phase 0, to be confirmed or tightened
// against the first real-device captures — not discovered facts. The
// lean tier is the 9th-gen iPad baseline: it must hold 30 fps at p95 in
// Times Square and never reload. Triangle ceiling echoes the one public
// number available (Spawn's changelog: ~527k triangles on a phone).
// Texture ceilings are estimates from the current half-size compact
// canvases; the harness's byte-level count replaces them with evidence.

export interface TierBudget {
  p50FrameMs: number;
  p95FrameMs: number;
  drawCalls: number;
  triangles: number;
  textureMB: number;
  note: string;
}

export const TIER_BUDGETS: Record<BenchTier, TierBudget> = {
  "lean-reduced": {
    p50FrameMs: 33.3, p95FrameMs: 50, drawCalls: 350, triangles: 450_000, textureMB: 140,
    note: "Moto G Play / reloaded devices: playable and reload-free beats pretty.",
  },
  lean: {
    p50FrameMs: 16.7, p95FrameMs: 33.3, drawCalls: 450, triangles: 600_000, textureMB: 180,
    note: "9th-gen iPad baseline, iPhone XR, 15 Pro Max: same lean look, frame headroom is the reward.",
  },
  desktop: {
    p50FrameMs: 16.7, p95FrameMs: 25, drawCalls: 700, triangles: 1_500_000, textureMB: 400,
    note: "Coarse-pointer or older desktop (Ryzen/GTX class) without the lens.",
  },
  "desktop-gloss": {
    p50FrameMs: 16.7, p95FrameMs: 20, drawCalls: 900, triangles: 2_500_000, textureMB: 600,
    note: "M4 Pro MacBook class: the lens and full detail, governor still drops the lens first.",
  },
  software: {
    p50FrameMs: 50, p95FrameMs: 100, drawCalls: 350, triangles: 450_000, textureMB: 140,
    note: "Headless/software renderer: correctness evidence only, never a frame-time claim.",
  },
};

/** One measured bookmark on one device: the row every phase gate
 * compares against the Phase 0 baseline. */
export interface BenchResult {
  bookmarkId: string;
  capturedAt: string;
  deviceLabel: string;
  tier: BenchTier;
  stats: FrameStats;
  drawCalls: number;
  triangles: number;
  textureCount: number;
  geometryCount: number;
  textureMB: number;
  geometryMB: number;
  pixelRatio: number;
  canvasWidth: number;
  canvasHeight: number;
  loadedTiles: number;
  worstBuildStepMs: number;
  heapMB: number | null;
  notes: string;
}
