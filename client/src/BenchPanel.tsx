// The visual benchmark panel (Phase 0 harness, Phase H WebGPU spike), mounted only under ?bench=1 / ?webgpu=1 (bench.ts / phaseH.ts).
// It teleports to the pinned bookmarks, lets the city settle, samples
// real frame intervals, reads renderer.info and the byte-level memory
// estimate, and captures PNGs — the before pictures every later phase
// is judged against. Results persist in localStorage on the device
// being measured and download as one JSON file, so the owner can run
// the same bookmarks on the iPad, the phones and the MacBook and hand
// back comparable numbers. Nothing here runs in an ordinary session.

import { useEffect, useRef, useState } from "react";
import type { GameHandle } from "./game";
import {
  BENCH_BOOKMARKS,
  TIER_BUDGETS,
  classifyTier,
  cpuProbeWorkload,
  frameStats,
  headingToCamYaw,
  latLonToGame,
  type BenchBookmark,
  type BenchResult,
  type TierSignals,
} from "./bench";
import { VISUAL_PLAN_SUMMARY } from "./visualPlan";
import {
  evaluateWebGpuSpike,
  webGpuSpikeLines,
  webgpuAbDelta,
  webgpuCompositeLines,
  webgpuSpikeEnabledFromUrl,
  type WebGpuAbDelta,
  type WebGpuAbSide,
  type WebGpuCompositeState,
  type WebGpuEvaluation,
  type WebGpuProbeFacts,
} from "./phaseH";

const RESULTS_KEY = "rwnyc-bench-results";
const DEVICE_KEY = "rwnyc-bench-device";
const WEBGPU_KEY = "rwnyc-webgpu-spike";
const WEBGPU_AB_KEY = "rwnyc-webgpu-ab";
const MEASURE_MS = 5000;
const SETTLE_TIMEOUT_MS = 30_000;

function loadResults(): BenchResult[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RESULTS_KEY) ?? "[]") as unknown;
    return Array.isArray(parsed) ? (parsed as BenchResult[]) : [];
  } catch { return []; }
}

interface WebGpuAbRow {
  bookmarkId: string;
  label: string;
  capturedAt: string;
  deviceLabel: string;
  off: WebGpuAbSide;
  on: WebGpuAbSide;
  delta: WebGpuAbDelta;
}

function loadWebGpuAb(): WebGpuAbRow[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(WEBGPU_AB_KEY) ?? "[]") as unknown;
    return Array.isArray(parsed) ? (parsed as WebGpuAbRow[]) : [];
  } catch { return []; }
}

function download(name: string, href: string): void {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function BenchPanel(props: {
  getGame: () => GameHandle | null;
  started: boolean;
  onStart: () => void;
}) {
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState("Bench session. Pick a bookmark, or run all.");
  const [deviceLabel, setDeviceLabel] = useState(() => {
    try { return localStorage.getItem(DEVICE_KEY) ?? ""; } catch { return ""; }
  });
  const [results, setResults] = useState<BenchResult[]>(loadResults);
  const [probeText, setProbeText] = useState<string | null>(null);
  /** null = shipped look (desktop gloss env on low, compact off);
   * true/false force scene.environment for comparison captures. */
  const [envOverride, setEnvOverride] = useState<boolean | null>(null);
  /** Phase C A/Bs: null = shipped rule; true/false force the CSS
   * grade layer / the earned-resolution ceiling for a measured
   * bookmark each way on this device. */
  const [gradeOverride, setGradeOverride] = useState<boolean | null>(null);
  const [resolutionOverride, setResolutionOverride] = useState<boolean | null>(null);
  /** Phase E A/B: null/false = shipped water/wind/lamp glow; true
   * zeroes their amplitude for the traffic/water/park delta. */
  const [phaseEOff, setPhaseEOff] = useState<boolean | null>(null);
  /** Phase F A/B: null/false = shipped held-bytes ceiling; true
   * lifts it so a bookmark row prices the unguarded city. */
  const [phaseFOff, setPhaseFOff] = useState<boolean | null>(null);
  /** Phase G A/B: null/false = shipped tile fade + room light;
   * true installs tiles solid and lights interiors flat. */
  const [phaseGOff, setPhaseGOff] = useState<boolean | null>(null);
  /** A manual bookmark arrived at and waiting for hands: the deck, the
   * platform, the table. Measuring waits for the explicit tap. */
  const [pendingManual, setPendingManual] = useState<BenchBookmark | null>(null);
  const [captureEach, setCaptureEach] = useState(true);
  /** Phase H: the last WebGPU spike run on this device (facts +
   * verdict), persisted so Download JSON carries it even after a
   * reload. Null until the spike runs; the game renders through
   * WebGL regardless (phaseH.ts). */
  const [webgpuSpike, setWebgpuSpike] = useState<{
    capturedAt: string;
    facts: WebGpuProbeFacts;
    evaluation: WebGpuEvaluation;
  } | null>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(WEBGPU_KEY) ?? "null") as unknown;
      return parsed && typeof parsed === "object"
        ? parsed as { capturedAt: string; facts: WebGpuProbeFacts; evaluation: WebGpuEvaluation }
        : null;
    } catch { return null; }
  });
  const [webgpuBusy, setWebgpuBusy] = useState(false);
  /** WebGPU composite switch + A/B rows (phaseH.ts).
   * Rows persist beside the bookmark results so Download JSON
   * carries the off/on evidence together. */
  const [webgpuOn, setWebgpuOn] = useState<boolean | null>(null);
  /** Desktop detail layer A/B (desktopDetail.ts): null follows
   * WebGPU presentation (shipped), true forces the geometry on
   * alone, false forces it off under the composite — so a row
   * can price geometry and grade separately. */
  const [detailOverride, setDetailOverride] = useState<boolean | null>(null);
  const [webgpuAb, setWebgpuAb] = useState<WebGpuAbRow[]>(loadWebGpuAb);
  const cancelRef = useRef(false);

  useEffect(() => {
    try { localStorage.setItem(RESULTS_KEY, JSON.stringify(results)); } catch { /* best effort */ }
  }, [results]);
  useEffect(() => {
    try { localStorage.setItem(DEVICE_KEY, deviceLabel); } catch { /* best effort */ }
  }, [deviceLabel]);
  useEffect(() => {
    try { localStorage.setItem(WEBGPU_AB_KEY, JSON.stringify(webgpuAb)); } catch { /* best effort */ }
  }, [webgpuAb]);

  const game = () => props.getGame();

  // The ?webgpu=1 flag may have opted the session in before the
  // panel mounted; reflect the game's actual state on the switch.
  useEffect(() => {
    let tries = 0;
    const timer = window.setInterval(() => {
      tries++;
      const wg = game()?.debug.bench.snapshot().webgpu as
        WebGpuCompositeState | undefined;
      if (wg && wg.status !== "starting") {
        setWebgpuOn(wg.active);
        window.clearInterval(timer);
      } else if (tries > 40) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Arrive at a bookmark: rain and season first (so fog muting and
   * decorations agree), exact hour/date, teleport, then pin the facing
   * on whatever clear ground arrival chose. */
  const goTo = async (bookmark: BenchBookmark): Promise<boolean> => {
    const g = game();
    if (!g) { setStatus("City not built yet — wait for the title screen."); return false; }
    if (!props.started) props.onStart();
    g.debug.bench.setRain(bookmark.rain === true);
    g.setSeasonMode("auto");
    g.setMode("custom", bookmark.hour, bookmark.date);
    const { x, z } = latLonToGame(bookmark.lat, bookmark.lon);
    const ok = await g.teleport(x, z, undefined, bookmark.destination ?? bookmark.label);
    if (!ok) { setStatus(`${bookmark.label}: teleport refused (outside coverage or tile failed).`); return false; }
    const state = g.debug.state();
    const px = typeof state.x === "number" ? state.x : x;
    const pz = typeof state.z === "number" ? state.z : z;
    g.placePlayer(px, pz, headingToCamYaw(bookmark.headingDeg));
    return true;
  };

  /** Wait until streaming stops, twice in a row, so a quiet half-second
   * between tiles is not mistaken for a settled city. */
  const settle = async (): Promise<void> => {
    const g = game();
    if (!g) return;
    const deadline = Date.now() + SETTLE_TIMEOUT_MS;
    let quiet = 0;
    while (Date.now() < deadline && !cancelRef.current) {
      const streaming = Number(g.debug.state().streaming ?? 0);
      quiet = streaming === 0 ? quiet + 1 : 0;
      if (quiet >= 2) break;
      await sleep(500);
    }
    await sleep(1200); // signs, crowds and shadows find their places
  };

  const measure = async (bookmark: BenchBookmark, manualDone = false): Promise<BenchResult | null> => {
    const g = game();
    if (!g) return null;
    setStatus(`${bookmark.label}: settling…`);
    await settle();
    if (cancelRef.current) return null;
    setStatus(`${bookmark.label}: measuring ${MEASURE_MS / 1000}s — hold still.`);
    g.debug.bench.resetFrameSamples();
    await sleep(MEASURE_MS);
    const stats = frameStats(g.debug.bench.frameSamples());
    const snap = g.debug.bench.snapshot();
    const memory = g.debug.bench.memoryEstimate();
    const signals = g.debug.bench.probeSignals();
    const tier = classifyTier({
      compactFloor: signals.compactFloor === true,
      coarsePointer: signals.coarsePointer === true,
      softwareGpu: signals.softwareGpu === true,
      gpuRenderer: String(signals.gpuRenderer ?? ""),
      deviceMemoryGB: typeof signals.deviceMemoryGB === "number" ? signals.deviceMemoryGB : null,
      hardwareConcurrency: typeof signals.hardwareConcurrency === "number" ? signals.hardwareConcurrency : null,
      maxTextureSize: typeof signals.maxTextureSize === "number" ? signals.maxTextureSize : null,
      reloadedUnderPressure: signals.reloadedUnderPressure === true,
      cpuProbeMs: null,
      gpuRenderMs: null,
    }).tier;
    const state = g.debug.state();
    const result: BenchResult = {
      bookmarkId: bookmark.id,
      capturedAt: new Date().toISOString(),
      deviceLabel: deviceLabel.trim() || "unlabeled device",
      tier,
      stats,
      drawCalls: Number(snap.drawCalls ?? 0),
      triangles: Number(snap.triangles ?? 0),
      textureCount: Number(memory.textureCount ?? 0),
      geometryCount: Number(memory.geometryCount ?? 0),
      textureMB: Number(memory.textureMB ?? 0),
      geometryMB: Number(memory.geometryMB ?? 0),
      pixelRatio: Number(snap.pixelRatio ?? 0),
      canvasWidth: Number(snap.canvasWidth ?? 0),
      canvasHeight: Number(snap.canvasHeight ?? 0),
      loadedTiles: Number(snap.loadedTiles ?? 0),
      worstBuildStepMs: Number(snap.worstBuildStepMs ?? 0),
      heapMB: typeof snap.heapMB === "number" ? snap.heapMB : null,
      notes: [
        `at ${Number(state.x ?? 0).toFixed(0)},${Number(state.z ?? 0).toFixed(0)}`,
        bookmark.manual
          ? manualDone ? "manual step done by hand" : `ARRIVAL ONLY, manual step pending: ${bookmark.manual}`
          : "arrival shot",
        `lens ${snap.lensEnabled ? "on" : "off"}`,
        `atmosphere ${String((snap.atmosphere as { bucket?: string } | undefined)?.bucket ?? "?")}` +
          ` envRebuilds ${String((snap.atmosphere as { envRebuilds?: number } | undefined)?.envRebuilds ?? "?")}`,
        `surfaces detail ${String((snap.surfaces as { detailPairs?: number } | undefined)?.detailPairs ?? "?")} pairs ` +
          `${Number((snap.surfaces as { detailTextureMB?: number } | undefined)?.detailTextureMB ?? 0).toFixed(2)}MB ` +
          `wet ${Number((snap.surfaces as { groundWet?: number } | undefined)?.groundWet ?? 0).toFixed(2)} ` +
          `snow ${Number((snap.surfaces as { groundSnow?: number } | undefined)?.groundSnow ?? 0).toFixed(2)}`,
        `shadow ${String(snap.shadowMapSize)}`,
        `perceptual AA ${(snap.perceptual as { antialias?: boolean } | undefined)?.antialias ? "MSAA" : "none"} ` +
          `grade ${(snap.perceptual as { gradeOn?: boolean } | undefined)?.gradeOn ? "on" : "off"} ` +
          `PR ${Number(snap.pixelRatio ?? 0).toFixed(2)}` +
          `/${Number((snap.perceptual as { pixelRatioCeiling?: number } | undefined)?.pixelRatioCeiling ?? 0).toFixed(2)} ` +
          `earned ${String((snap.perceptual as { earnedSteps?: number } | undefined)?.earnedSteps ?? 0)}` +
          `${(snap.perceptual as { earnedRevoked?: boolean } | undefined)?.earnedRevoked ? " revoked" : ""} ` +
          `backing ${String((snap.perceptual as { backingPixels?: number } | undefined)?.backingPixels ?? 0)}px`,
        `characters crowd ${String((snap.characters as { counts?: { far?: number } } | undefined)?.counts?.far ?? "?")}` +
          ` single-path instanced sculpt parts`,
        `phaseE traffic ${JSON.stringify((snap.phaseE as { trafficArchetypes?: unknown } | undefined)?.trafficArchetypes ?? {})} ` +
          `meshes ${String((snap.phaseE as { trafficMeshes?: number } | undefined)?.trafficMeshes ?? "?")}` +
          `/${String((snap.phaseE as { parkedMeshes?: number } | undefined)?.parkedMeshes ?? "?")} parked ` +
          `water ${String((snap.phaseE as { water?: { octaves?: number } } | undefined)?.water?.octaves ?? "?")} oct ` +
          `wind ${Number((snap.phaseE as { windAmp?: number } | undefined)?.windAmp ?? 0).toFixed(2)}` +
          `${(snap.phaseE as { experimentOff?: boolean } | undefined)?.experimentOff ? " PHASE-E OFF" : ""}`,
        `phaseF ${String((snap.phaseF as { tier?: string } | undefined)?.tier ?? "?")} ` +
          `held ${Number((snap.phaseF as { heldMB?: number } | undefined)?.heldMB ?? 0).toFixed(0)}MB` +
          `/${String((snap.phaseF as { ceilingMB?: number } | undefined)?.ceilingMB ?? "?")} ceiling ` +
          `(tex ${Number((snap.phaseF as { heldTextureMB?: number } | undefined)?.heldTextureMB ?? 0).toFixed(0)} ` +
          `geo ${Number((snap.phaseF as { heldGeometryMB?: number } | undefined)?.heldGeometryMB ?? 0).toFixed(0)} ` +
          `aerial ${Number((snap.phaseF as { aerialMB?: number } | undefined)?.aerialMB ?? 0).toFixed(1)})` +
          `${(snap.phaseF as { ceilingOff?: boolean } | undefined)?.ceilingOff ? " CEILING OFF" : ""}` +
          `${(snap.phaseF as { diedLastSession?: boolean } | undefined)?.diedLastSession ? " DIED-LAST-SESSION" : ""}`,
        `tile cost ${String(snap.builtTileCost)}/${String(snap.tileBudget)}`,
        (() => {
          const wg = snap.webgpu as WebGpuCompositeState | undefined;
          return wg
            ? `webgpu ${wg.status}${wg.active ? ` ${wg.width}x${wg.height} look ${wg.look || "?"} tex ${wg.textureMB.toFixed(1)}MB init ${wg.initMs?.toFixed(0) ?? "?"}ms submit ${wg.submitMsAvg?.toFixed(2) ?? "?"}ms` : wg.reason ? ` (${wg.reason})` : ""}${wg.lastFallbackReason ? ` lastFailure "${wg.lastFallbackReason}" retries ${wg.retryAttempts ?? 0}${wg.retryScheduled ? " scheduled" : ""}` : ""}`
            : "webgpu unreported";
        })(),
        (() => {
          const dd = snap.desktopDetail as {
            allocated?: boolean; visible?: boolean;
            taggedMeshes?: number; bikeFirstPerson?: boolean;
            streetBoxes?: number; streetBoxesSolid?: number;
            shadowIntensity?: number;
            budgets?: { facadeReliefCapPerTile?: number;
              pieceCeilingPerTile?: number;
              cloudDetail?: number };
          } | undefined;
          return dd
            ? `detail ${dd.allocated ? "allocated" : "none"} ${dd.visible ? "visible" : "hidden"} meshes ${dd.taggedMeshes ?? 0} boxes ${dd.streetBoxesSolid ?? 0}/${dd.streetBoxes ?? 0} reliefCap ${dd.budgets?.facadeReliefCapPerTile ?? 0} pieceCeiling ${dd.budgets?.pieceCeilingPerTile ?? 0} cloud ${dd.budgets?.cloudDetail ?? 0} shadow ${(dd.shadowIntensity ?? 0).toFixed(2)}${dd.bikeFirstPerson ? " bikeFP" : ""}`
            : "detail unreported";
        })(),
      ].join("; "),
    };
    setResults((prev) => [...prev.filter(
      (r) => !(r.bookmarkId === result.bookmarkId && r.deviceLabel === result.deviceLabel),
    ), result]);
    if (captureEach) capture(bookmark.id);
    const budget = TIER_BUDGETS[tier];
    setStatus(
      `${bookmark.label}: p50 ${stats.p50Ms.toFixed(1)}ms p95 ${stats.p95Ms.toFixed(1)}ms ` +
      `(budget p95 ${budget.p95FrameMs}), ${result.drawCalls} calls, ` +
      `${Math.round(result.triangles / 1000)}k tris, ${result.textureMB.toFixed(0)}MB textures.`,
    );
    return result;
  };

  const capture = (bookmarkId: string) => {
    const g = game();
    const png = g?.debug.bench.capturePng();
    if (!png) { setStatus("Capture failed on this device."); return; }
    const device = (deviceLabel.trim() || "device").replace(/[^a-z0-9]+/gi, "-").toLowerCase();
    download(`${bookmarkId}-${device}.png`, png);
  };

  const runOne = async (bookmark: BenchBookmark) => {
    if (busy) return;
    cancelRef.current = false;
    setBusy(bookmark.id);
    try {
      if (await goTo(bookmark)) {
        if (bookmark.manual) {
          // Arrival is not the shot. Pause here; the owner finishes the
          // deck/platform/table step by hand and taps Measure here, so
          // the recorded row is the place the bookmark names.
          setPendingManual(bookmark);
          setStatus(`${bookmark.label}: ${bookmark.manual} Then tap “Measure here”.`);
        } else {
          setPendingManual(null);
          await measure(bookmark);
        }
      }
    } finally { setBusy(null); }
  };

  const measurePending = async () => {
    if (!pendingManual || busy) return;
    cancelRef.current = false;
    setBusy(pendingManual.id);
    try {
      await measure(pendingManual, true);
      setPendingManual(null);
    } finally { setBusy(null); }
  };

  const runAll = async () => {
    if (busy) return;
    cancelRef.current = false;
    setBusy("all");
    try {
      for (const bookmark of BENCH_BOOKMARKS) {
        if (cancelRef.current) break;
        // Manual bookmarks still get an arrival measurement, labeled as
        // such; the deck/platform/table shot is the owner's to finish.
        if (await goTo(bookmark)) await measure(bookmark);
      }
      setStatus("Run complete. Download the JSON and keep the PNGs with it.");
    } finally { setBusy(null); }
  };

  // --- Phase 1 scripted perf routes -----------------------------------------
  // Fixed paths with the full ?perf=1 report captured per route. The
  // driving routes' pass condition is zero invisible-wall hits; the
  // result records actual distance/speed/nudges so a route that got
  // stuck says so instead of posing as a clean run. Reports download
  // as JSON named for docs/perf/ (a browser cannot write the repo).
  interface PerfRouteResult {
    routeId: string;
    label: string;
    capturedAt: string;
    deviceLabel: string;
    durationS: number;
    distanceM: number;
    maxSpeedMph: number;
    avgSpeedMph: number;
    nudges: number;
    wallHits: number;
    proxyCrossings: number;
    pass: boolean | null;
    note: string;
    report: Record<string, unknown>;
  }
  const PERF_ROUTES_KEY = "rwnyc-perf-routes";
  const [routeResults, setRouteResults] = useState<PerfRouteResult[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(PERF_ROUTES_KEY) ?? "[]") as unknown;
      return Array.isArray(parsed) ? (parsed as PerfRouteResult[]) : [];
    } catch { return []; }
  });
  const [routeDurationS, setRouteDurationS] = useState(60);
  useEffect(() => {
    try { localStorage.setItem(PERF_ROUTES_KEY, JSON.stringify(routeResults)); } catch { /* best effort */ }
  }, [routeResults]);

  const wrapAngle = (a: number) => {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  };

  const finishRoute = (
    routeId: string, label: string, startedAt: number,
    track: { distanceM: number; maxSpeedMps: number; nudges: number },
    wallHitsBefore: number, drivingRoute: boolean, note: string,
    proxyBefore = 0,
  ) => {
    const g = game();
    if (!g) return;
    g.setJoystick(0, 0);
    g.setRun(false);
    g.setPedals(false, false);
    g.setSteer(0);
    const durationS = Math.max(1, Math.round((performance.now() - startedAt) / 1000));
    const wallHits = g.debug.perf.wallHitCount() - wallHitsBefore;
    const result: PerfRouteResult = {
      routeId, label,
      capturedAt: new Date().toISOString(),
      deviceLabel: deviceLabel.trim() || "unlabeled device",
      durationS,
      distanceM: Math.round(track.distanceM),
      maxSpeedMph: Math.round(track.maxSpeedMps * 2.236936),
      avgSpeedMph: Math.round((track.distanceM / durationS) * 2.236936),
      nudges: track.nudges,
      wallHits,
      proxyCrossings: g.debug.perf.proxyCrossingCount() - proxyBefore,
      pass: drivingRoute ? wallHits === 0 : null,
      note,
      report: g.debug.perf.report(),
    };
    setRouteResults((prev) => [...prev.filter((r) => r.routeId !== routeId), result]);
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    download(`perf-route-${routeId}-${result.capturedAt.replace(/[:.]/g, "-")}.json`, url);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setStatus(
      `${label}: ${result.distanceM} m in ${durationS}s, max ${result.maxSpeedMph} mph, ` +
      `wall hits ${wallHits}, proxy crossings ${result.proxyCrossings}` +
      `${drivingRoute ? (wallHits === 0 ? " — PASS" : " — FAIL (each hit is a bug)") : ""}. ` +
      `JSON downloaded; file it under docs/perf/.`,
    );
  };

  /** Sample position/speed while a route runs; returns the track. */
  const trackRoute = async (
    durationS: number,
    onTick: (state: Record<string, unknown>, elapsedS: number) => void,
  ) => {
    const g = game();
    const track = { distanceM: 0, maxSpeedMps: 0, nudges: 0 };
    if (!g) return track;
    let prev: { x: number; z: number } | null = null;
    const t0 = performance.now();
    while (!cancelRef.current && performance.now() - t0 < durationS * 1000) {
      const state = g.debug.state();
      const x = typeof state.x === "number" ? state.x : 0;
      const z = typeof state.z === "number" ? state.z : 0;
      const speed = Math.abs(typeof state.speed === "number" ? state.speed : 0);
      if (prev) track.distanceM += Math.hypot(x - prev.x, z - prev.z);
      prev = { x, z };
      track.maxSpeedMps = Math.max(track.maxSpeedMps, speed);
      onTick(state, (performance.now() - t0) / 1000);
      await sleep(250);
    }
    return track;
  };

  const runStandingRoute = async (bookmarkId: string, routeId: string, label: string) => {
    if (busy) return;
    const bookmark = BENCH_BOOKMARKS.find((b) => b.id === bookmarkId);
    const g = game();
    if (!bookmark || !g) return;
    cancelRef.current = false;
    setBusy(routeId);
    try {
      if (!(await goTo(bookmark))) return;
      setStatus(`${label}: settling…`);
      await settle();
      g.debug.perf.reset();
      const wallBefore = g.debug.perf.wallHitCount();
      const t0 = performance.now();
      setStatus(`${label}: standing ${routeDurationS}s — hold still.`);
      const track = await trackRoute(routeDurationS, () => {});
      finishRoute(routeId, label, t0, track, wallBefore, false,
        "Standing still after settle; flags in the report say which experiment this was.");
    } finally { setBusy(null); }
  };

  const runWalkRoute = async () => {
    if (busy) return;
    const g = game();
    if (!g) return;
    cancelRef.current = false;
    setBusy("broadway-walk");
    try {
      if (!props.started) props.onStart();
      g.setMode("custom", 18.8, "2026-06-21");
      const start = latLonToGame(40.7614, -73.9847); // Broadway at West 47th
      if (!(await g.teleport(start.x, start.z, undefined, "Broadway"))) {
        setStatus("Broadway walk: teleport refused.");
        return;
      }
      const state = g.debug.state();
      g.placePlayer(
        typeof state.x === "number" ? state.x : start.x,
        typeof state.z === "number" ? state.z : start.z,
        headingToCamYaw(200));
      await settle();
      g.debug.perf.reset();
      const wallBefore = g.debug.perf.wallHitCount();
      const t0 = performance.now();
      setStatus(`Walking Broadway south ${routeDurationS}s…`);
      g.setRun(false);
      g.setJoystick(0, -1);
      const track = await trackRoute(routeDurationS, () => {
        g.setJoystick(0, -1);
      });
      finishRoute("broadway-walk", "Walking Broadway", t0, track, wallBefore, false,
        "Walk speed, joystick held forward; distance/speed in the result say how far it actually got.");
    } finally { setBusy(null); }
  };

  const runDriveRoute = async (
    routeId: string, label: string,
    startLatLon: [number, number],
    waypoints: [number, number][],
    note: string,
  ) => {
    if (busy) return;
    const g = game();
    if (!g) return;
    cancelRef.current = false;
    trackNudges.nudges = 0;
    setBusy(routeId);
    try {
      if (!props.started) props.onStart();
      g.setMode("custom", 18.8, "2026-06-21");
      const start = latLonToGame(startLatLon[0], startLatLon[1]);
      if (!(await g.teleport(start.x, start.z, undefined, label))) {
        setStatus(`${label}: teleport refused.`);
        return;
      }
      await settle();
      if (!g.debug.enterNearestCar()) {
        setStatus(`${label}: no car to enter near the start — route not run.`);
        return;
      }
      const street = g.streetPoint(start.x, start.z);
      const first = latLonToGame(waypoints[0]?.[0] ?? startLatLon[0], waypoints[0]?.[1] ?? startLatLon[1]);
      const rot = Math.atan2(first.x - street.x, first.z - street.z);
      g.debug.placeCar(street.x, street.z, rot, 0);
      await sleep(600);
      g.debug.perf.reset();
      const wallBefore = g.debug.perf.wallHitCount();
      const proxyBefore = g.debug.perf.proxyCrossingCount();
      const t0 = performance.now();
      setStatus(`${label}: driving ${routeDurationS}s, full gas. Pass = zero wall hits.`);
      g.setPedals(true, false);
      let wpIndex = 0;
      let stuckSince: number | null = null;
      const track = await trackRoute(routeDurationS, (state, elapsedS) => {
        const x = typeof state.x === "number" ? state.x : 0;
        const z = typeof state.z === "number" ? state.z : 0;
        const speed = Math.abs(typeof state.speed === "number" ? state.speed : 0);
        const car = state.car as { rot?: number } | null;
        const wp = waypoints[Math.min(wpIndex, waypoints.length - 1)];
        if (wp) {
          const target = latLonToGame(wp[0], wp[1]);
          if (Math.hypot(target.x - x, target.z - z) < 60 && wpIndex < waypoints.length - 1) {
            wpIndex++;
          }
          const desired = Math.atan2(target.x - x, target.z - z);
          const diff = wrapAngle(desired - (car?.rot ?? 0));
          // Right steer (+1) turns the car right; rot grows toward
          // east, which is left when facing south, hence the sign.
          g.setSteer(Math.max(-1, Math.min(1, -diff * 1.4)));
        }
        g.setPedals(true, false);
        if (speed < 0.6 && elapsedS > 4) {
          if (stuckSince == null) stuckSince = elapsedS;
          else if (elapsedS - stuckSince > 3) {
            // Blocked by traffic/geometry: count the nudge honestly
            // instead of pretending the route flowed.
            if (g.debug.resetCarToRoad()) trackNudges.nudges++;
            stuckSince = null;
          }
        } else stuckSince = null;
      });
      track.nudges = trackNudges.nudges;
      finishRoute(routeId, label, t0, track, wallBefore, true, note, proxyBefore);
    } finally { setBusy(null); }
  };
  const trackNudges = { nudges: 0 };

  const runInteriorRoute = async () => {
    if (busy) return;
    const bookmark = BENCH_BOOKMARKS.find((b) => b.id === "restaurant-interior");
    const g = game();
    if (!bookmark || !g) return;
    cancelRef.current = false;
    setBusy("interior");
    try {
      if (!(await goTo(bookmark))) return;
      setStatus("Interior: walk inside by hand, then tap “Measure interior now”.");
      setPendingInterior(true);
    } finally { setBusy(null); }
  };
  const [pendingInterior, setPendingInterior] = useState(false);
  const measureInteriorNow = async () => {
    const g = game();
    if (!g || busy) return;
    cancelRef.current = false;
    setBusy("interior-measure");
    setPendingInterior(false);
    try {
      g.debug.perf.reset();
      const wallBefore = g.debug.perf.wallHitCount();
      const t0 = performance.now();
      setStatus(`Interior: measuring ${routeDurationS}s — look around slowly.`);
      const track = await trackRoute(routeDurationS, () => {});
      finishRoute("interior", "Interior", t0, track, wallBefore, false,
        "Manual entry; the report's entities.interior names the room (null means the measure ran outside).");
    } finally { setBusy(null); }
  };

  const runProbe = () => {
    const g = game();
    if (!g) return;
    const t0 = performance.now();
    const sink = cpuProbeWorkload();
    const cpuMs = performance.now() - t0;
    const gpu = g.debug.bench.timeRender({ frames: 20 });
    const signalsRaw = g.debug.bench.probeSignals();
    const signals: TierSignals = {
      compactFloor: signalsRaw.compactFloor === true,
      coarsePointer: signalsRaw.coarsePointer === true,
      softwareGpu: signalsRaw.softwareGpu === true,
      gpuRenderer: String(signalsRaw.gpuRenderer ?? ""),
      deviceMemoryGB: typeof signalsRaw.deviceMemoryGB === "number" ? signalsRaw.deviceMemoryGB : null,
      hardwareConcurrency: typeof signalsRaw.hardwareConcurrency === "number" ? signalsRaw.hardwareConcurrency : null,
      maxTextureSize: typeof signalsRaw.maxTextureSize === "number" ? signalsRaw.maxTextureSize : null,
      reloadedUnderPressure: signalsRaw.reloadedUnderPressure === true,
      cpuProbeMs: cpuMs,
      gpuRenderMs: gpu?.perFrameMs ?? null,
    };
    const decision = classifyTier(signals);
    setProbeText([
      `tier: ${decision.tier} (lite lens: ${decision.liteLens ? "yes" : "no"})`,
      ...decision.reasons,
      `GPU: ${signals.gpuRenderer || "unreported"}`,
      `deviceMemory: ${signals.deviceMemoryGB ?? "unreported (iOS)"} · cores: ${signals.hardwareConcurrency ?? "?"}`,
      `memory-pressure history: ${signals.reloadedUnderPressure ? "YES — lean-reduced" : "none recorded"}`,
      `CPU probe: ${cpuMs.toFixed(1)}ms · scene render: ${gpu ? `${gpu.perFrameMs.toFixed(2)}ms/frame (finish-timed)` : "unmeasured"}`,
      `probe sink: ${sink.toFixed(2)}`,
    ].join("\n"));
  };

  const runExperiments = () => {
    const g = game();
    if (!g) return;
    const bench = g.debug.bench;
    const lines: string[] = [];
    const lensOn = bench.timeRender({ frames: 30, lens: true });
    const lensOff = bench.timeRender({ frames: 30, lens: false });
    if (lensOn && lensOff) {
      lines.push(`render with lens ${lensOn.perFrameMs.toFixed(2)}ms vs without ${lensOff.perFrameMs.toFixed(2)}ms ` +
        `(delta ${(lensOn.perFrameMs - lensOff.perFrameMs).toFixed(2)}ms; identical on lean tiers, which have no lens)`);
    }
    const skyOff = bench.timeRender({ frames: 30, sky: false });
    const fogOff = bench.timeRender({ frames: 30, fog: false });
    if (lensOff && skyOff) lines.push(`sky sphere cost ≈ ${(lensOff.perFrameMs - skyOff.perFrameMs).toFixed(2)}ms/frame`);
    if (lensOff && fogOff) lines.push(`fog cost ≈ ${(lensOff.perFrameMs - fogOff.perFrameMs).toFixed(2)}ms/frame`);
    // Phase A shipped scene.environment on desktop gloss only, at
    // low intensity. The experiment forces it off, then on at 0.35,
    // so the delta is the image-based ambient cost on this device —
    // on compact tiers the shipped look is the off side.
    if (bench.envExperiment(false)) {
      const envOff = bench.timeRender({ frames: 30, lens: false });
      bench.envExperiment(true, 0.35);
      const envTimed = bench.timeRender({ frames: 30, lens: false });
      if (envOff && envTimed) {
        lines.push(`scene.environment @0.35 delta ≈ ${(envTimed.perFrameMs - envOff.perFrameMs).toFixed(2)}ms/frame — ` +
          "left forced ON for your eyes; cycle Env back to shipped when done");
      }
      setEnvOverride(true);
    } else {
      lines.push("scene.environment experiment unavailable (no PMREM on this device)");
    }
    // Phase C: AA is the canvas MSAA (no FXAA pass on lean); the
    // grade layer is compositor work timeRender cannot see, and
    // earned resolution is a frame-interval question — both are
    // measured by running a bookmark each way with the toggles.
    const snap = bench.snapshot();
    const perceptual = snap.perceptual as {
      antialias?: boolean; gradeOn?: boolean; pixelRatioStart?: number;
      pixelRatioCeiling?: number; earnedEligible?: boolean; leanReduced?: boolean;
      backingPixels?: number;
    } | undefined;
    if (perceptual) {
      lines.push(
        `AA ${perceptual.antialias ? "canvas MSAA granted" : "NO MSAA on this device"}; ` +
        `grade layer ${perceptual.gradeOn ? "on" : "off"}; ` +
        `pixel ratio ${Number(snap.pixelRatio ?? 0).toFixed(2)} ` +
        `(start ${Number(perceptual.pixelRatioStart ?? 0).toFixed(2)}, ` +
        `earned ceiling ${Number(perceptual.pixelRatioCeiling ?? 0).toFixed(2)}, ` +
        `${perceptual.earnedEligible ? "eligible" : perceptual.leanReduced ? "lean-reduced, never earns" : "not a compact tier"}), ` +
        `backing ${String(perceptual.backingPixels ?? 0)}px. ` +
        "Measure one bookmark with Grade off vs shipped, and Res at ceiling vs start, for the Phase C deltas.",
      );
    }
    // Characters: the street crowd is one instanced sculpt-parts
    // body per person — the live build's single rendering path, no
    // tier assignment to churn bodies in plain sight. The skinned
    // sculpted body (player, simplePerson) worst case is the
    // triangle number that remains.
    const characters = snap.characters as {
      counts?: { far?: number };
      crowdPath?: string;
      nearWorstTriangles?: number;
    } | undefined;
    if (characters) {
      lines.push(
        `characters crowd ${characters.counts?.far ?? "?"} ` +
        `(${characters.crowdPath ?? "single path"}), ` +
        `skinned body worst ${characters.nearWorstTriangles ?? "?"} tris.`,
      );
    }
    // Phase E: archetype mix in the loaded fleet, group mesh counts,
    // water variant and wind amplitude in force.
    const phaseE = snap.phaseE as {
      trafficArchetypes?: Record<string, number>;
      parkedArchetypes?: Record<string, number>;
      trafficMeshes?: number; parkedMeshes?: number;
      parkedGroupMeshes?: number; movingGroupMeshes?: number;
      water?: { octaves?: number }; windAmp?: number;
      leafCardsCompact?: Record<string, number>;
    } | undefined;
    if (phaseE) {
      lines.push(
        `phaseE traffic ${JSON.stringify(phaseE.trafficArchetypes ?? {})} ` +
        `parked ${JSON.stringify(phaseE.parkedArchetypes ?? {})}; ` +
        `meshes traffic ${phaseE.trafficMeshes ?? "?"} parked ${phaseE.parkedMeshes ?? "?"} ` +
        `(group ${phaseE.parkedGroupMeshes ?? "?"} parked / ${phaseE.movingGroupMeshes ?? "?"} moving); ` +
        `water ${phaseE.water?.octaves ?? "?"} octaves, wind amp ${Number(phaseE.windAmp ?? 0).toFixed(2)}, ` +
        `compact leaf cards ${JSON.stringify(phaseE.leafCardsCompact ?? {})}. ` +
        "Measure traffic-closeup, battery-water and central-park-lawns shipped vs Phase E off.",
      );
    }
    // Phase F: memory plan in force and held bytes against the ceiling.
    const phaseF = snap.phaseF as {
      tier?: string; heldMB?: number; ceilingMB?: number;
      heldTextureMB?: number; heldGeometryMB?: number; aerialMB?: number;
      aerialTiles?: number; loadRadius?: number; tileBudget?: number;
      builtTileCost?: number; parsedCache?: number; parsedCacheCap?: number;
      pressureStamped?: boolean; diedLastSession?: boolean;
      tileMB?: Record<string, number>;
    } | undefined;
    if (phaseF) {
      lines.push(
        `phaseF ${phaseF.tier ?? "?"} held ${Number(phaseF.heldMB ?? 0).toFixed(1)}MB ` +
        `(tex ${Number(phaseF.heldTextureMB ?? 0).toFixed(1)}, geo ${Number(phaseF.heldGeometryMB ?? 0).toFixed(1)}, ` +
        `aerial ${Number(phaseF.aerialMB ?? 0).toFixed(2)} in ${phaseF.aerialTiles ?? 0}) ` +
        `of ${phaseF.ceilingMB ?? "?"}MB ceiling; radius ${phaseF.loadRadius ?? "?"}m, ` +
        `tile cost ${Math.round(phaseF.builtTileCost ?? 0)}/${phaseF.tileBudget ?? "?"}, ` +
        `parsed cache ${phaseF.parsedCache ?? "?"}/${phaseF.parsedCacheCap ?? "?"}; ` +
        `tiles ${JSON.stringify(Object.fromEntries(Object.entries(phaseF.tileMB ?? {}).map(([k, v]) => [k, Math.round(v)])))}MB` +
        `${phaseF.pressureStamped ? "; pressure stamp fresh" : ""}` +
        `${phaseF.diedLastSession ? "; previous session died" : ""}. ` +
        "Measure times-square-day and brownstone-golden-hour shipped vs Phase F ceiling off; " +
        "ten teleports then re-measure — held MB back to baseline proves disposal.",
      );
    }
    // Phase G: fades run, clone peak, precompiled programs and
    // the interior light plan in force.
    const phaseG = snap.phaseG as {
      fadesRun?: number; fadesActive?: number; fadeClonesPeak?: number;
      fadeProgramsPrecompiled?: number;
      interior?: { category?: string; ambientIntensity?: number; fillIntensity?: number } | null;
    } | undefined;
    if (phaseG) {
      lines.push(
        `phaseG fades ${phaseG.fadesRun ?? 0} run, ${phaseG.fadesActive ?? 0} active, ` +
        `clones peak ${phaseG.fadeClonesPeak ?? 0}, programs precompiled ${phaseG.fadeProgramsPrecompiled ?? 0}; ` +
        `interior ${phaseG.interior ? `${phaseG.interior.category ?? "?"} ambient ${phaseG.interior.ambientIntensity ?? "?"} fill ${phaseG.interior.fillIntensity ?? "?"}` : "street"}. ` +
        "Walk/drive across a tile boundary and enter a restaurant, a hospital and a station shipped vs Phase G off.",
      );
    }
    setProbeText(lines.join("\n") || "Experiments produced no numbers here.");
  };

  const toggleEnv = () => {
    const g = game();
    if (!g) return;
    const next = envOverride === null ? true : envOverride ? false : null;
    if (g.debug.bench.envExperiment(next, 0.35)) {
      setEnvOverride(next);
      setStatus(next === null
        ? "Environment: shipped look (desktop gloss low, compact off)."
        : next
          ? "Environment forced ON @0.35. Capture to compare."
          : "Environment forced OFF. Capture to compare.");
    }
  };

  const toggleGrade = () => {
    const g = game();
    if (!g) return;
    const next = gradeOverride === null ? false : gradeOverride ? true : null;
    if (g.debug.bench.gradeExperiment(next)) {
      setGradeOverride(next);
      setStatus(next === null
        ? "Grade: shipped rule (on wherever the lens is not grading)."
        : next
          ? "Grade layer forced ON. Measure a bookmark to compare."
          : "Grade layer forced OFF. Measure the same bookmark to compare.");
    }
  };

  const toggleResolution = () => {
    const g = game();
    if (!g) return;
    const next = resolutionOverride === null ? true : resolutionOverride ? false : null;
    if (g.debug.bench.resolutionExperiment(next)) {
      setResolutionOverride(next);
      setStatus(next === null
        ? "Resolution: shipped rule (earn by sustained headroom; bench waits)."
        : next
          ? "Resolution at the earned ceiling. Measure a bookmark to compare."
          : "Resolution back at the start ratio. Measure the same bookmark.");
    }
  };

  const togglePhaseE = () => {
    const g = game();
    if (!g) return;
    const next = phaseEOff === null ? true : phaseEOff ? false : null;
    if (g.debug.bench.phaseEExperiment(next)) {
      setPhaseEOff(next);
      setStatus(next
        ? "Phase E amplitude OFF (water/wind/lamp glow). Measure traffic-closeup to compare."
        : "Phase E: shipped water/wind/lamp glow. Measure the same bookmark.");
    }
  };

  const togglePhaseG = () => {
    const g = game();
    if (!g) return;
    const next = phaseGOff === null ? true : phaseGOff ? false : null;
    if (g.debug.bench.phaseGExperiment(next)) {
      setPhaseGOff(next);
      setStatus(next
        ? "Phase G OFF (tiles install solid, interiors flat). Walk a tile boundary / enter a restaurant to compare."
        : "Phase G: shipped tile fade and room light. Same walk, same room.");
    }
  };

  const toggleDetail = () => {
    const g = game();
    if (!g) return;
    const next = detailOverride === null ? true : detailOverride ? false : null;
    if (g.debug.bench.detailExperiment(next)) {
      setDetailOverride(next);
      setStatus(next === true
        ? "Detail layer forced ON without the composite (chrome, accessories, crowns, clutter, cockpit). Measure traffic-closeup."
        : next === false
          ? "Detail layer forced OFF (composite grade alone). Measure the same bookmark."
          : "Detail layer shipped: follows WebGPU presentation.");
    } else {
      setStatus("Detail layer refused: lean tier allocated nothing to show.");
    }
  };

  const togglePhaseF = () => {
    const g = game();
    if (!g) return;
    const next = phaseFOff === null ? true : phaseFOff ? false : null;
    if (g.debug.bench.phaseFExperiment(next)) {
      setPhaseFOff(next);
      setStatus(next
        ? "Phase F byte ceiling OFF. Measure a bookmark to price the unguarded city."
        : "Phase F: shipped byte ceiling. Measure the same bookmark.");
    }
  };

  /** Phase H spike: dynamic-import the raw probe (ordinary and
   * bench-only sessions never load it), run it in isolation,
   * judge it against this device's tier signals, and keep the
   * row for the JSON. The WebGL city is not touched. */
  const runWebgpuSpike = async () => {
    if (webgpuBusy) return;
    setWebgpuBusy(true);
    setStatus("Phase H: probing WebGPU in isolation — the city renders in WebGL either way…");
    try {
      const { runWebGpuSpike } = await import("./webgpuSpike");
      const facts = await runWebGpuSpike();
      const signals = game()?.debug.bench.probeSignals() ?? {};
      const evaluation = evaluateWebGpuSpike(facts, {
        compact: signals.compactFloor === true,
        softwareGpu: signals.softwareGpu === true,
      });
      const row = { capturedAt: new Date().toISOString(), facts, evaluation };
      setWebgpuSpike(row);
      try { localStorage.setItem(WEBGPU_KEY, JSON.stringify(row)); } catch { /* best effort */ }
      setProbeText(webGpuSpikeLines(facts, evaluation).join("\n"));
      setStatus(`Phase H: ${evaluation.headline}`);
    } catch (error) {
      setStatus(`Phase H spike failed to load: ${error instanceof Error ? error.message : String(error)}`);
    } finally { setWebgpuBusy(false); }
  };

  // ?webgpu=1 arms the spike: run it once on mount so the flag
  // alone produces the row, no hunting for the button. The
  // button below re-runs it by hand on any bench session.
  const webgpuAutoRan = useRef(false);
  useEffect(() => {
    if (webgpuAutoRan.current) return;
    webgpuAutoRan.current = true;
    if (webgpuSpikeEnabledFromUrl(window.location.search, window.location.hash)) {
      void runWebgpuSpike();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** One side of the WebGPU A/B at wherever the player stands:
   * settle, sample real frame intervals, read held memory and
   * the composite's own stats from the same snapshot. */
  const measureWebGpuSide = async (): Promise<WebGpuAbSide | null> => {
    const g = game();
    if (!g) return null;
    await settle();
    if (cancelRef.current) return null;
    g.debug.bench.resetFrameSamples();
    await sleep(MEASURE_MS);
    const stats = frameStats(g.debug.bench.frameSamples());
    const snap = g.debug.bench.snapshot();
    const wg = snap.webgpu as WebGpuCompositeState | undefined;
    const phaseF = snap.phaseF as { heldMB?: number } | undefined;
    return {
      p50Ms: stats.p50Ms,
      p95Ms: stats.p95Ms,
      fpsAtP50: stats.fpsAtP50,
      heldMB: Number(phaseF?.heldMB ?? 0),
      compositeTextureMB: Number(wg?.textureMB ?? 0),
      initMs: typeof wg?.initMs === "number" ? wg.initMs : null,
      active: wg?.active === true,
      reason: String(wg?.reason ?? ""),
      look: String(wg?.look ?? ""),
    };
  };

  /** Wait for the composite to present (or honestly fall back)
   * after the switch flips; adapter/device init is async. */
  const waitWebGpu = async (wantActive: boolean): Promise<WebGpuCompositeState | null> => {
    const g = game();
    if (!g) return null;
    const deadline = Date.now() + 12_000;
    while (Date.now() < deadline && !cancelRef.current) {
      const wg = g.debug.bench.snapshot().webgpu as WebGpuCompositeState | undefined;
      if (wg && (wantActive
        ? wg.active || wg.status === "fallback"
        : !wg.active && wg.status !== "starting")) return wg;
      await sleep(250);
    }
    return (g.debug.bench.snapshot().webgpu as WebGpuCompositeState | undefined) ?? null;
  };

  const toggleWebGpu = async () => {
    const g = game();
    if (!g || webgpuBusy) return;
    const next = webgpuOn !== true;
    setWebgpuBusy(true);
    try {
      const accepted = g.debug.bench.webgpuExperiment(next);
      const wg = await waitWebGpu(next);
      setWebgpuOn(wg?.active === true);
      if (wg) setProbeText(webgpuCompositeLines(wg).join("\n"));
      setStatus(!accepted
        ? "WebGPU composite refused on this tier — plain WebGL, nothing allocated."
        : next
          ? wg?.active
            ? "WebGPU look presenting (bloom, clarity, richer color). Measure a bookmark, or run the A/B."
            : `WebGPU composite fell back: ${wg?.reason ?? "unknown"}`
          : "WebGPU composite off — plain WebGL (lens back).");
    } finally { setWebgpuBusy(false); }
  };

  /** Off/on at the current spot. Works inside an interior too:
   * walk in by hand, then run this — the row is labeled by the
   * caller, so an interior row says so. Leaves the composite
   * off, so the next bookmark starts from the shipped frame. */
  const runWebGpuAbAt = async (
    bookmarkId: string, label: string,
  ): Promise<WebGpuAbRow | null> => {
    const g = game();
    if (!g) return null;
    setStatus(`${label}: WebGPU A/B — measuring plain WebGL first, hold still…`);
    g.debug.bench.webgpuExperiment(false);
    await waitWebGpu(false);
    const off = await measureWebGpuSide();
    if (!off || cancelRef.current) return null;
    setStatus(`${label}: WebGPU A/B — switching the composite on…`);
    const accepted = g.debug.bench.webgpuExperiment(true);
    const wg = await waitWebGpu(true);
    let on: WebGpuAbSide;
    if (!accepted || !wg?.active) {
      on = {
        ...off, active: false,
        compositeTextureMB: Number(wg?.textureMB ?? 0),
        initMs: typeof wg?.initMs === "number" ? wg.initMs : null,
        reason: wg?.reason || "composite did not present on this device",
      };
    } else {
      setStatus(`${label}: WebGPU A/B — measuring with the composite, hold still…`);
      const measured = await measureWebGpuSide();
      if (!measured) return null;
      on = measured;
    }
    g.debug.bench.webgpuExperiment(false);
    await waitWebGpu(false);
    setWebgpuOn(false);
    const row: WebGpuAbRow = {
      bookmarkId, label,
      capturedAt: new Date().toISOString(),
      deviceLabel: deviceLabel.trim() || "unlabeled device",
      off, on, delta: webgpuAbDelta(off, on),
    };
    setWebgpuAb((prev) => [...prev.filter(
      (r) => !(r.bookmarkId === row.bookmarkId && r.deviceLabel === row.deviceLabel),
    ), row]);
    setProbeText([
      `${label} — WebGPU composite A/B`,
      `WebGL  p50 ${off.p50Ms.toFixed(1)}ms p95 ${off.p95Ms.toFixed(1)}ms ` +
        `${off.fpsAtP50.toFixed(0)}fps held ${off.heldMB.toFixed(0)}MB`,
      `WebGPU${on.look ? ` (${on.look})` : ""} p50 ${on.p50Ms.toFixed(1)}ms p95 ${on.p95Ms.toFixed(1)}ms ` +
        `${on.fpsAtP50.toFixed(0)}fps held ${on.heldMB.toFixed(0)}MB ` +
        `+ frame texture ${on.compositeTextureMB.toFixed(1)}MB ` +
        `init ${on.initMs === null ? "unmeasured" : `${on.initMs.toFixed(0)}ms`}`,
      `delta p50 ${row.delta.p50DeltaMs >= 0 ? "+" : ""}${row.delta.p50DeltaMs.toFixed(1)}ms ` +
        `p95 ${row.delta.p95DeltaMs >= 0 ? "+" : ""}${row.delta.p95DeltaMs.toFixed(1)}ms ` +
        `fps ${row.delta.fpsDelta >= 0 ? "+" : ""}${row.delta.fpsDelta.toFixed(0)} ` +
        `memory ${row.delta.memoryDeltaMB >= 0 ? "+" : ""}${row.delta.memoryDeltaMB.toFixed(1)}MB`,
      row.delta.verdict,
      "Lens pauses while the composite presents; PNG captures stay the WebGL frame.",
    ].join("\n"));
    setStatus(`${label}: A/B done. ${row.delta.verdict}`);
    return row;
  };

  const runWebGpuAbHere = async () => {
    if (busy || webgpuBusy) return;
    cancelRef.current = false;
    setBusy("webgpu-ab-here");
    try {
      const state = game()?.debug.state();
      const interior = state?.roadmap as { interior?: { name?: string } | null } | undefined;
      const label = interior?.interior?.name
        ? `Interior — ${interior.interior.name}`
        : "Current spot";
      await runWebGpuAbAt(
        interior?.interior?.name ? "interior-current" : "current-spot", label);
    } finally { setBusy(null); }
  };

  /** The named A/B set: Times Square day + night and the rainy
   * night, off/on at each. Interiors join by hand via A/B here
   * (teleport cannot honestly put the player at a table). */
  const runWebGpuAbBookmarks = async () => {
    if (busy || webgpuBusy) return;
    cancelRef.current = false;
    setBusy("webgpu-ab-bookmarks");
    try {
      for (const id of ["times-square-day", "times-square-night", "rainy-night"]) {
        if (cancelRef.current) break;
        const bookmark = BENCH_BOOKMARKS.find((b) => b.id === id);
        if (!bookmark) continue;
        if (await goTo(bookmark)) {
          await runWebGpuAbAt(bookmark.id, bookmark.label);
        }
      }
      setStatus("WebGPU A/B bookmarks done. Enter a restaurant or station and run A/B here for the interior row, then Download JSON.");
    } finally { setBusy(null); }
  };

  const exportJson = () => {
    const g = game();
    const payload = {
      exportedAt: new Date().toISOString(),
      deviceLabel: deviceLabel.trim() || "unlabeled device",
      probe: g?.debug.bench.probeSignals() ?? null,
      snapshot: g?.debug.bench.snapshot() ?? null,
      budgets: TIER_BUDGETS,
      phaseH: webgpuSpike,
      webgpuComposite:
        (g?.debug.bench.snapshot().webgpu as WebGpuCompositeState | undefined) ?? null,
      webgpuAb,
      results,
      perfRoutes: routeResults,
      perfReport: g?.debug.perf.enabled ? g.debug.perf.report() : null,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    download(`visual-benchmark-${(deviceLabel.trim() || "device").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.json`, url);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const buttonClass =
    "rounded-full border border-white/16 bg-white/8 px-2.5 py-1 text-[11px] font-bold text-[#eef1ff] active:scale-95 disabled:opacity-40";

  if (!open) {
    return (
      <button
        type="button" aria-label="Open benchmark panel" onClick={() => setOpen(true)}
        className="absolute right-3 top-3 z-40 rounded-full bg-[#0b0e1a]/90 px-3 py-1.5 text-[11px] font-extrabold text-[#ffd166]"
      >
        BENCH
      </button>
    );
  }

  return (
    <section
      aria-label="Visual benchmark panel"
      className="absolute right-2 top-2 z-40 flex max-h-[calc(100%-16px)] w-[min(340px,calc(100vw-16px))] flex-col overflow-hidden rounded-2xl border border-[#ffd166]/40 bg-[#0b0e1a]/94 text-[#eef1ff] shadow-[0_8px_30px_rgba(0,0,0,0.5)]"
    >
      <header className="flex items-center gap-2 px-3 pt-2.5">
        <h2 className="flex-1 text-[12px] font-extrabold tracking-wide text-[#ffd166]">
          VISUAL BENCHMARK · PHASE H
        </h2>
        <button type="button" aria-label="Collapse benchmark panel" className={buttonClass} onClick={() => setOpen(false)}>
          Hide
        </button>
      </header>
      <div className="overflow-y-auto px-3 pb-3">
        <label className="mt-2 block text-[11px] font-bold text-[#aab4d4]">
          Device label
          <input
            aria-label="Device label"
            value={deviceLabel}
            onChange={(e) => setDeviceLabel(e.target.value)}
            placeholder="e.g. iPad 9th gen, iPhone 15 Pro Max"
            className="mt-1 w-full rounded-lg border border-white/16 bg-white/8 px-2 py-1.5 text-[12px] text-[#eef1ff]"
          />
        </label>
        <p role="status" className="mt-2 text-[11.5px] leading-snug text-[#c3cbe6]">{status}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {!props.started && (
            <button type="button" className={buttonClass} onClick={props.onStart}>Step in</button>
          )}
          <button type="button" className={buttonClass} disabled={busy != null} onClick={() => void runAll()}>
            Run all bookmarks
          </button>
          {busy != null && (
            <button type="button" className={buttonClass} onClick={() => { cancelRef.current = true; }}>
              Stop
            </button>
          )}
          {pendingManual && busy == null && (
            <button
              type="button" className={`${buttonClass} border-[#ffd166]/60 text-[#ffd166]`}
              aria-label={`Measure here for ${pendingManual.label}`}
              onClick={() => void measurePending()}
            >
              Measure here — {pendingManual.label}
            </button>
          )}
          <label className="flex items-center gap-1 text-[11px] font-bold text-[#aab4d4]">
            <input
              type="checkbox" aria-label="Capture PNG after each measure"
              checked={captureEach} onChange={(e) => setCaptureEach(e.target.checked)}
            />
            PNG each
          </label>
        </div>
        <ul className="mt-2 space-y-1">
          {BENCH_BOOKMARKS.map((bookmark) => {
            const done = results.some(
              (r) => r.bookmarkId === bookmark.id &&
                r.deviceLabel === (deviceLabel.trim() || "unlabeled device"),
            );
            return (
              <li key={bookmark.id} className="flex items-center gap-1.5">
                <button
                  type="button" disabled={busy != null}
                  aria-label={`Go to and measure ${bookmark.label}`}
                  className={`${buttonClass} flex-1 text-left`}
                  onClick={() => void runOne(bookmark)}
                >
                  {done ? "✓ " : ""}{bookmark.label}{bookmark.manual ? " · manual" : ""}
                </button>
                <button
                  type="button" aria-label={`Capture PNG at ${bookmark.label}`}
                  className={buttonClass} onClick={() => capture(bookmark.id)}
                >
                  PNG
                </button>
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <button type="button" className={buttonClass} onClick={runProbe}>Capability probe</button>
          <button type="button" className={buttonClass} onClick={runExperiments}>Diagnosis experiments</button>
          <button type="button" className={buttonClass} onClick={toggleEnv}>
            Env: {envOverride === null ? "shipped" : envOverride ? "on" : "off"}
          </button>
          <button type="button" className={buttonClass} onClick={toggleGrade}>
            Grade: {gradeOverride === null ? "shipped" : gradeOverride ? "on" : "off"}
          </button>
          <button type="button" className={buttonClass} onClick={toggleResolution}>
            Res: {resolutionOverride === null ? "shipped" : resolutionOverride ? "ceiling" : "start"}
          </button>
          <button type="button" className={buttonClass} onClick={togglePhaseE}>
            Phase E: {phaseEOff ? "amplitude off" : "shipped"}
          </button>
          <button type="button" className={buttonClass} onClick={togglePhaseF}>
            Phase F: {phaseFOff ? "ceiling off" : "shipped"}
          </button>
          <button type="button" className={buttonClass} onClick={togglePhaseG}>
            Phase G: {phaseGOff ? "fade/light off" : "shipped"}
          </button>
          <button
            type="button" className={buttonClass} disabled={webgpuBusy}
            aria-label="Run Phase H WebGPU spike"
            onClick={() => void runWebgpuSpike()}
          >
            Phase H: {webgpuBusy ? "probing…" : webgpuSpike ? webgpuSpike.evaluation.verdict : "WebGPU spike"}
          </button>
          <button
            type="button" className={buttonClass} disabled={webgpuBusy || busy != null}
            aria-label="Toggle WebGPU composite"
            onClick={() => void toggleWebGpu()}
          >
            WebGPU composite: {webgpuOn === null ? "?" : webgpuOn ? "on" : "off"}
          </button>
          <button
            type="button" className={buttonClass}
            aria-label="Toggle desktop detail layer"
            onClick={toggleDetail}
          >
            Detail layer: {detailOverride === null ? "shipped" : detailOverride ? "forced on" : "forced off"}
          </button>
          <button
            type="button" className={buttonClass} disabled={webgpuBusy || busy != null}
            aria-label="Run WebGPU composite A/B here"
            onClick={() => void runWebGpuAbHere()}
          >
            WebGPU A/B here
          </button>
          <button
            type="button" className={buttonClass} disabled={webgpuBusy || busy != null}
            aria-label="Run WebGPU composite A/B at Times Square and rainy night bookmarks"
            onClick={() => void runWebGpuAbBookmarks()}
          >
            WebGPU A/B bookmarks
          </button>
          <button type="button" className={buttonClass} onClick={exportJson}>Download JSON</button>
          <button
            type="button" className={buttonClass}
            onClick={() => { setResults([]); setStatus("Results cleared on this device."); }}
          >
            Clear results
          </button>
        </div>
        {probeText && (
          <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-white/6 p-2 text-[11px] leading-snug text-[#c3cbe6]">
            {probeText}
          </pre>
        )}
        <div className="mt-3 border-t border-white/10 pt-2">
          <p className="text-[11px] font-extrabold tracking-wide text-[#7ef0c9]">
            PHASE 1 PERF ROUTES
          </p>
          <p className="mt-1 text-[11px] leading-snug text-[#aab4d4]">
            Scripted paths; each downloads the full perf JSON for docs/perf/.
            Driving pass = zero invisible-wall hits. Same kill-switch flags
            work here (?bench=1&amp;noRender etc.).
          </p>
          <label className="mt-2 flex items-center gap-2 text-[11px] font-bold text-[#aab4d4]">
            Route length
            <select
              aria-label="Perf route length in seconds"
              value={routeDurationS}
              onChange={(e) => setRouteDurationS(Number(e.target.value))}
              className="rounded-lg border border-white/16 bg-white/8 px-2 py-1 text-[11px] text-[#eef1ff]"
            >
              <option value={15}>15 s (smoke)</option>
              <option value={30}>30 s</option>
              <option value={60}>60 s (spec)</option>
            </select>
          </label>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" className={buttonClass} disabled={busy != null}
              onClick={() => void runStandingRoute("times-square-dusk", "times-square-standing", "Times Square standing")}>
              Times Square standing
            </button>
            <button type="button" className={buttonClass} disabled={busy != null}
              onClick={() => void runWalkRoute()}>
              Walk Broadway
            </button>
            <button type="button" className={buttonClass} disabled={busy != null}
              onClick={() => void runDriveRoute(
                "seventh-avenue-drive", "Seventh Avenue drive (owner scenario)",
                [40.7595, -73.9865],
                [[40.7575, -73.9858], [40.7545, -73.9848], [40.7505, -73.9835], [40.7465, -73.9822], [40.7425, -73.9810]],
                "Owner scenario: West 46th south on Seventh Avenue past 42nd at full gas. Cold cache first, then warm.",
              )}>
              Drive Seventh Ave past 42nd
            </button>
            <button type="button" className={buttonClass} disabled={busy != null}
              onClick={() => void runDriveRoute(
                "bqe-drive", "BQE drive",
                [40.7050, -73.9900],
                [[40.6950, -73.9900], [40.6850, -73.9930], [40.6750, -73.9970], [40.6650, -74.0000]],
                "Highway streaming stress south on the BQE corridor.",
              )}>
              Drive BQE
            </button>
            <button type="button" className={buttonClass} disabled={busy != null}
              onClick={() => void runStandingRoute("crowded-sidewalk", "crowded-sidewalk", "Crowded sidewalk close-up")}>
              Crowded sidewalk
            </button>
            <button type="button" className={buttonClass} disabled={busy != null}
              onClick={() => void runInteriorRoute()}>
              Interior (manual entry)
            </button>
            {pendingInterior && busy == null && (
              <button type="button" className={`${buttonClass} border-[#7ef0c9]/60 text-[#7ef0c9]`}
                onClick={() => void measureInteriorNow()}>
                Measure interior now
              </button>
            )}
          </div>
          {routeResults.length > 0 && (
            <ul className="mt-2 space-y-1 text-[11px] text-[#c3cbe6]">
              {routeResults.map((r) => (
                <li key={r.routeId} className="border-t border-white/8 pt-1">
                  {r.label}: {r.distanceM} m · max {r.maxSpeedMph} mph ·{" "}
                  wall hits {r.wallHits}
                  {r.pass != null ? (r.pass ? " · PASS" : " · FAIL") : ""}
                  {r.nudges > 0 ? ` · ${r.nudges} nudge(s)` : ""}
                </li>
              ))}
            </ul>
          )}
        </div>
        {results.length > 0 && (
          <table className="mt-2 w-full text-left text-[10.5px] text-[#c3cbe6]">
            <thead>
              <tr className="text-[#8b95b8]">
                <th className="py-1 pr-1">Bookmark</th><th className="pr-1">p50</th>
                <th className="pr-1">p95</th><th className="pr-1">calls</th>
                <th className="pr-1">tris</th><th>tex MB</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={`${r.bookmarkId}-${r.deviceLabel}`} className="border-t border-white/8">
                  <td className="py-1 pr-1">{r.bookmarkId}</td>
                  <td className="pr-1">{r.stats.p50Ms.toFixed(1)}</td>
                  <td className="pr-1">{r.stats.p95Ms.toFixed(1)}</td>
                  <td className="pr-1">{r.drawCalls}</td>
                  <td className="pr-1">{Math.round(r.triangles / 1000)}k</td>
                  <td>{r.textureMB.toFixed(0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {webgpuAb.length > 0 && (
          <table className="mt-2 w-full text-left text-[10.5px] text-[#c3cbe6]">
            <thead>
              <tr className="text-[#8b95b8]">
                <th className="py-1 pr-1">WebGPU A/B</th><th className="pr-1">p50 off→on</th>
                <th className="pr-1">p95 off→on</th><th>Δmem</th>
              </tr>
            </thead>
            <tbody>
              {webgpuAb.map((r) => (
                <tr key={`${r.bookmarkId}-${r.deviceLabel}`} className="border-t border-white/8">
                  <td className="py-1 pr-1">{r.label}</td>
                  <td className="pr-1">{r.off.p50Ms.toFixed(1)}→{r.on.p50Ms.toFixed(1)}</td>
                  <td className="pr-1">{r.off.p95Ms.toFixed(1)}→{r.on.p95Ms.toFixed(1)}</td>
                  <td>{r.delta.memoryDeltaMB >= 0 ? "+" : ""}{r.delta.memoryDeltaMB.toFixed(0)}MB</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <details className="mt-2">
          <summary aria-label="Visual plan summary" className="cursor-pointer text-[11px] font-bold text-[#ffd166]">
            Visual plan (WebGPU composite)
          </summary>
          <pre className="mt-1 whitespace-pre-wrap rounded-lg bg-white/6 p-2 text-[10.5px] leading-snug text-[#c3cbe6]">
            {VISUAL_PLAN_SUMMARY}
          </pre>
        </details>
        <p className="mt-2 text-[10.5px] leading-snug text-[#8b95b8]">
          Bench teleports do not award landmarks or move your saved place.
          Manual bookmarks pause on arrival: finish the deck, platform or
          table step by hand, then tap Measure here. Run-all records them
          as labeled arrival-only rows. Plan: docs/VISUAL_PLAN.md.
        </p>
      </div>
    </section>
  );
}
