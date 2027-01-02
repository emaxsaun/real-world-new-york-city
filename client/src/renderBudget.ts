// Render/streaming budgets for the Option 2 architecture rebuild
// (2026-12-29; docs/perf/BIKE-NYC-MEASUREMENTS.md).
//
// The owner chose architecture replacement over tuning: Bike NYC
// holds 55 fps on his Mac (1448x759, world 1633 MB) and 59 fps on
// his iPhone (451x750, world 322 MB) with more detail than the
// build that gave him 6 fps / 150 ms JS near Times Square. The
// sandbox cannot measure their WebGL (domain policy, no real
// GPU), so these ceilings are derived from that owner evidence
// plus our profiler numbers (3,456 calls / 141 programs standing,
// 113-150 ms streaming JS at speed) and are judged on the
// owner's devices by the FPS pill + profiler census. Pure
// functions so the guards hold them offline.

export interface RenderBudget {
  /** Scene-pass draw calls, dense Manhattan standing. */
  drawCalls: number;
  /** Scene-pass triangles. */
  triangles: number;
  /** Compiled programs resident. */
  programs: number;
  /** Non-streaming JS per frame, ms. */
  jsMs: number;
  /** Deferrable streaming JS per frame, ms (hard cap). */
  streamingMs: number;
  /** Backing-store ceiling, megapixels at home ratio. */
  backingMpx: number;
}

export function renderBudget(input: {
  phoneOrLowPower: boolean;
  desktopGloss: boolean;
}): RenderBudget {
  if (input.phoneOrLowPower) {
    return {
      drawCalls: 650,
      triangles: 1_400_000,
      programs: 48,
      jsMs: 8,
      streamingMs: 4,
      backingMpx: 1.05,
    };
  }
  return {
    drawCalls: input.desktopGloss ? 950 : 800,
    triangles: input.desktopGloss ? 2_600_000 : 2_000_000,
    programs: 64,
    jsMs: 10,
    streamingMs: 6,
    backingMpx: 5.2,
  };
}

/** One profiler census of the live scene graph. Counts are
 * objects, not submissions: frustum culling and visibility decide
 * what actually draws, and renderer.info carries that number.
 * The census names where the graph is fat so the next merge/
 * instance pass aims at a measured category, not a guess. */
export interface SceneCensus {
  meshes: number;
  instancedMeshes: number;
  instancedInstances: number;
  transparentMeshes: number;
  sprites: number;
  points: number;
  lines: number;
  materials: number;
  geometries: number;
  /** Triangles in resident geometry (indexed count / 3). */
  residentTriangles: number;
  /** Visible-and-in-frustum submissions by category, estimated
   * at report time from the live camera (2026-12-29 settled
   * Times Square: 3,535 calls with no attribution). Main pass
   * only — a shadow re-render adds its casters on top, and
   * multi-material meshes count once per group here as they
   * do in renderer.info. This names the next merge/LOD target
   * from the owner's own report instead of a desk guess. */
  drawnEstimate: {
    total: number;
    tile: number;
    aerial: number;
    agents: number;
    other: number;
    transparent: number;
    instanced: number;
    detail: number;
    sprites: number;
    /** Owner draw-layer isolation (2026-12-29 Times Square:
     * buildings 135 calls, roads 83, props 3,259 of 3,341;
     * noRender 120 fps js 5.3 — submission, not update). */
    layers: { buildings: number; roads: number; props: number };
    /** Visible casters a shadow re-render would submit. */
    shadowCasters: number;
    /** Most-submitted material kinds, "Type+map" → calls. */
    topMaterialKinds: Record<string, number>;
    /** Exact visible submission breakdown by pool (peds, cyclists,
     * motos, dynamicCars, buses, docks, vendors, dogs, busStops, …). */
    subCategories?: Record<string, number>;
  };
}

export interface BudgetVerdict {
  over: string[];
  within: boolean;
}

/** Judge a frame's measured numbers against the tier budget.
 * Only fields actually measured are judged; a missing reading
 * never convicts. */
export function budgetVerdict(
  budget: RenderBudget,
  measured: {
    drawCalls?: number | null;
    triangles?: number | null;
    programs?: number | null;
    jsMs?: number | null;
    streamingMs?: number | null;
    backingMpx?: number | null;
  },
): BudgetVerdict {
  const over: string[] = [];
  const judge = (name: string, value: number | null | undefined, cap: number) => {
    if (value != null && Number.isFinite(value) && value > cap) {
      over.push(`${name} ${Math.round(value)} > ${cap}`);
    }
  };
  judge("drawCalls", measured.drawCalls, budget.drawCalls);
  judge("triangles", measured.triangles, budget.triangles);
  judge("programs", measured.programs, budget.programs);
  judge("jsMs", measured.jsMs, budget.jsMs);
  judge("streamingMs", measured.streamingMs, budget.streamingMs);
  judge("backingMpx", measured.backingMpx, budget.backingMpx);
  return { over, within: over.length === 0 };
}

/** Whether a static mesh may join its tile's merged geometry.
 * The merge is the draw-call ceiling's enforcement: same
 * triangles, same material, same shadows, one submission.
 * Anything referenced elsewhere (material swaps at dusk, lamp
 * toggles), transparent (sort order is meaning), instanced,
 * userData-tagged for a reason other than the desktop-detail
 * layer (knockables, doors), or multi-material stays its own
 * mesh.
 *
 * Settled Times Square still submitted 3,535 calls (owner
 * screenshot 2026-12-29), and the exclusions were the story:
 * every primitive geometry (Plane/Box/Cylinder) carries one
 * geometry group, so grade signs and text-sign faces never
 * merged; shared geometry (the two faces of every text sign)
 * never merged; and the whole desktop-detail layer, now drawn
 * in every renderer mode, was userData-excluded. A single
 * group under a single material is not multi-material — the
 * merge drops the group and the triangles are identical.
 * Shared geometry merges as long as the merge never disposes
 * the shared original. Detail-tagged meshes merge inside
 * their own partition and the merged mesh carries the tag,
 * so the layer toggle and the far-detail LOD still own it.
 * `hasUserData`/`ancestorHasUserData` therefore mean
 * userData other than the detail tag, judged by the caller. */
export function staticMergeEligible(input: {
  isMesh: boolean;
  isInstanced: boolean;
  isSpriteOrPointsOrLine: boolean;
  referenced: boolean;
  transparent: boolean;
  multiMaterial: boolean;
  sharedGeometry: boolean;
  hasUserData: boolean;
  ancestorHasUserData: boolean;
  ancestorInvisible: boolean;
  hasPositionAndNormal: boolean;
  geometryGroups: number;
}): boolean {
  return input.isMesh &&
    !input.isInstanced &&
    !input.isSpriteOrPointsOrLine &&
    !input.referenced &&
    !input.transparent &&
    !input.multiMaterial &&
    !input.hasUserData &&
    !input.ancestorHasUserData &&
    !input.ancestorInvisible &&
    input.hasPositionAndNormal &&
    input.geometryGroups <= 1;
}
