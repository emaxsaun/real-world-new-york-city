// Keeps the event loop alive: AbortSignal.timeout() timers are unref'd
// under Node, so the hung-upstream checks below exited before their
// deadlines fired. Bun was unaffected.
const keepAlive = setInterval(() => {}, 1_000);
// Offline adversarial checks for the guards and network orchestration
// the game actually ships. No real network, renderer, database or
// invented city data: small geometry and concurrency fixtures, plus
// stub-fetch integration driving the real ensureTile/rideQuote paths,
// aimed at the regressions found by the external audits and the
// 2026-12-18 play pass.

import {
  addressedFrontageEligible,
  createSaveQueue,
  sanitizeTileData,
  shallowWaterArea,
  ringSelfIntersects,
  waterClass,
} from "../client/src/guards";
import { fireEscapeChance, fireEscapeOffer } from "../client/src/climb";
import {
  TRAFFIC_CONE_MIN_SPACING,
  constructionTrafficConeSpawns,
} from "../client/src/streetFurniture";
import type { WorldData } from "../client/src/game";
import {
  createPullSlot,
  createSerialCache,
  openDryRingKeepsCore,
  openWaterMustDrop,
  rescueSections,
  ringIsOpen,
  seamHostFor,
  segmentIntersectsRect,
} from "../server/src/guards";
import { closureDetours, congestionZones, createOsrm, createRideQuoter, fareFor, routeClosure, scenicScore, trafficFactor, tunnelLike, type NyClock, validOsrmRoutes } from "../server/src/rides";
import { Actions, ensureTile, staleTileServable, STALE_SERVE_MIN_VERSION as SERVER_STALE_FLOOR, tilePayloadVersion } from "../server/src/actions";
import { cacheTileAnswer, clearTileAnswers, dropTileAnswer, tileAnswerCache, tileAnswerGeneration, tileAnswerKey } from "../server/src/tileAnswers";
import { chooseDodgeOffset, chooseLaneChangeOffset, dodgeCandidates, dodgeCorridorClear, dodgeOffsetAt, laneChangeGoals, laneMirrorClear, queuePatienceS, type DodgeCircle, type DodgeSample } from "../client/src/rideDodge";
import { AIRPORTS, approachFloor, runwayFrame, safeFloor, safeFloorAt, stepFlight, stickClimb } from "../client/src/flight";
import { streetFoodOdds } from "../client/src/combat";
import {
  aerialFitsBudget, aerialLodWanted, altitudeShadowBudget, flightViewBudget, massingUnderlayHeight,
  massingUnderlayPoint, streamEvictionScore,
  tileYieldsBudget, TRAM_NEAR,
} from "../client/src/altitudeView";
import {
  deployParachute, keepParachuteOut, parachuteEligibility, stepParachute,
} from "../client/src/parachute";
import {
  FREE_FLY_BODY_OFFSETS, FREE_FLY_BODY_RADIUS,
  freeFlyBoardPose, freeFlyCaps, freeFlyDescentCap,
  freeFlyEligibility, freeFlyHorizontalCap, freeFlyLandingGain,
  freeFlySlideVelocity, freeFlyToggleOff, freeFlyVerticalAsk,
  isFlyCodeEntry, stepFreeFly, stepFreeFlyPoseBlend,
  superFlyAltitudeOffset, superFlyCaps, superFlyCruiseAlt,
  superFlySpeedCap, superFlyStallStep, superFlyTargetAlt, superFlyWaypoint,
} from "../client/src/freeFly";
import {
  CAMERA_DEFAULT_DISTANCE, CAMERA_MAX_DISTANCE, CAMERA_MIN_DISTANCE,
  freeFlyCameraDistance,
} from "../client/src/cameraStability";
import { buildingCacheKey } from "../server/src/building";
import { CELL_COVERAGE, nearestFirst, sanitationCell } from "../server/src/nearby";
import { z } from "zod";
import { readFileSync } from "node:fs";
import { SEATED_ACTIONS, serviceStaging } from "../client/src/visibleActions";
import {
  BENCH_BOOKMARKS, TIER_BUDGETS, benchEnabledFromUrl, classifyTier,
  frameStats, gameToLatLon, headingToCamYaw, latLonToGame,
  percentile, textureBytes, textureMemoryMB,
} from "../client/src/bench";
import {
  atmosphereBucket, atmosphereState, exposureFor, heightFogFactor,
  weatherKindFromText,
} from "../client/src/atmosphere";
import {
  DETAIL_REPEAT_PAIRS, SURFACE_KINDS, SURFACE_SPECS, WINDOW_SPILL,
  advanceGroundWeather, concaveVertices, decalCaps, detailMapSize,
  detailSetBytes, groundWeatherTargets, heightAt, heightField, normalMapData,
  ormMapData, spillForShop, spillVariation, streetEnvIntensity,
} from "../client/src/surfaceDetail";
import {
  COMPACT_BACKING_PIXEL_CEILING, EARN_MIN_GAIN, EARN_SECONDS,
  EARNED_PIXEL_RATIO_MAX, STRONG_COMPACT_BACKING_PIXEL_CEILING,
  compactBackingCeiling, compactStartPixelRatio, earnedPixelRatioCeiling,
  earnedResolutionEligible, leanGradeBackground, leanGradeFor,
  leanGradeWanted, leanReducedSignals, nextEarnedPixelRatio,
} from "../client/src/leanGrade";
import {
  paletteForProfile, personProfileFor, seasonalOutfitFor,
  type PersonRolls,
} from "../client/src/people";
import {
  CHARACTER_PARTS, assignCharacterLods, characterBudgets,
  characterClipBlend, characterClipPose, characterPartVisible,
  vatFrameBlend, vatLayout, wantedLod,
} from "../client/src/characterLod";
import {
  CHARACTER_BONES, bakeCharacterVat, characterFaceDetailGeometry,
  characterFarPartGeometry, characterMidBatchGeometry,
  characterMidFullGeometry, characterNearBodyGeometry,
  characterNearHairGeometry, characterVisibleTriangles,
  createCharacterMaterial, createCharacterSkeleton, createVatMaterial,
  disposeCharacterGeometries, packOctahedralNormal, setCharacterVariant,
} from "../client/src/characterModel";
import {
  STOREFRONT_EMISSIVE_SCALE, lampPoolOpacityFor, spillOpacityFor,
  streetSheenIntensity, windowEmissiveScale, wreathDrawCalls,
} from "../client/src/lookPass";
import * as THREE from "three";

let checks = 0;
function check(name: string, condition: unknown): void {
  checks++;
  if (!condition) throw new Error(`FAILED: ${name}`);
}
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// --- Tile sanitation: no chords, no raw invalid arrays, canonical rings ---
const dirty = {
  areaId: "test", label: "Test", center: { lat: 0, lon: 0 }, spawn: { x: 0, z: 0 },
  bounds: { minX: 0, maxX: 100, minZ: 0, maxZ: 100 },
  buildings: [
    {
      id: 1, pts: [0, 0, 20, 0, 20, 0, 20, 20, 0, 20, 0, 0], height: 18,
      levels: 6, minHeight: 0,
      holes: [
        [5, 5, 9, 5, 9, 9, 5, 9, 5, 5],
        [12, 12, 16, 12, 16, 16, 12, 16, 12, 12],
        [1, 1, null, 2, 3, 3],
      ],
    },
    { id: 2, pts: [30, 0, 40, 0, null, 10, 30, 10], height: 12, levels: 4, minHeight: 0, holes: [] },
    { id: 3, pts: [50, 0, 60, 10, 60, 0, 50, 8], height: 12, levels: 4, minHeight: 0, holes: [] },
    { id: 4, pts: [70, 0, 80, 0, 80, 10], height: Number.NaN, levels: 4, minHeight: 0, holes: [] },
  ],
  roads: [
    { pts: [0, 30, 20, 30], width: 8 },
    { pts: [0, 40, null, 40], width: 8 },
    { pts: [0, 50, 10, 50, 10, 60, 0, 60, 0, 50], width: 8, area: true },
  ],
  areas: [
    { kind: "park", name: null, pts: [0, 70, 20, 70, 20, 90, 0, 90, 0, 70] },
    { kind: "water", name: "Bad", pts: [30, 70, 40, 70, null, 90, 30, 90] },
  ],
  places: [{ x: 1, z: 2 }, { x: null, z: 2 }],
  props: [{ x: 3, z: 4 }, { x: 3, z: Number.POSITIVE_INFINITY }],
} as unknown as WorldData;
const clean = sanitizeTileData(dirty);
check("non-finite building dropped whole", !clean.buildings.some((b) => b.id === 2));
check("non-finite height dropped", !clean.buildings.some((b) => b.id === 4));
check("closed and duplicate outer vertices canonicalized",
  equal(clean.buildings[0]?.pts, [0, 0, 20, 0, 20, 20, 0, 20]));
check("multiple closed courtyard holes canonicalized, bad hole dropped",
  equal(clean.buildings[0]?.holes, [
    [5, 5, 9, 5, 9, 9, 5, 9],
    [12, 12, 16, 12, 16, 16, 12, 16],
  ]));
check("self-crossing footprint explicitly skips partial roof",
  clean.buildings.find((b) => b.id === 3)?.roofSkip === true);
check("bad road dropped and area road cleaned",
  clean.roads.length === 2 && equal(clean.roads[1]?.pts, [0, 50, 10, 50, 10, 60, 0, 60]));
check("bad area dropped, closed park cleaned",
  clean.areas?.length === 1 && equal(clean.areas[0]?.pts, [0, 70, 20, 70, 20, 90, 0, 90]));
check("bad places and props dropped", clean.places.length === 1 && clean.props?.length === 1);

// --- Water identity: drawn land versus visible inland water ---
check("East River is open water",
  waterClass({ kind: "water", name: "East River", sub: "river" }, 20_000, true) === "open");
check("Hudson clip remains open",
  waterClass({ kind: "water", name: "Hudson River", sub: null }, 900, true) === "open");
check("Prospect Park Lake is inland",
  waterClass({ kind: "water", name: "Prospect Park Lake", sub: "lake" }, 240_000, false) === "inland");
check("Reservoir is inland even when clipped",
  waterClass({ kind: "water", name: "Jacqueline Kennedy Onassis Reservoir", sub: "reservoir" }, 300_000, true) === "inland");
check("small enclosed pond is inland",
  waterClass({ kind: "water", name: null, sub: null }, 8_000, false) === "inland");
check("edge-clipped unnamed body is open",
  waterClass({ kind: "water", name: null, sub: null }, 8_000, true) === "open");
check("marsh is sloggable ground",
  waterClass({ kind: "water", name: "Salt Marsh", sub: "wetland" }, 50_000, true) === "wetland");
check("fountain remains shallow",
  shallowWaterArea({ kind: "water", name: "Fountain of the Continents", sub: null }, 6_711, false));
check("lake is not shallow",
  !shallowWaterArea({ kind: "water", name: "Prospect Park Lake", sub: "lake" }, 240_000, false));

// --- Seam ownership and addressed frontage ---
const building = (id: number, x0: number, z0: number, x1: number, z1: number,
  holes: [number, number][][] = []) => ({
  id,
  pts: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as [number, number][],
  holes,
  bounds: { minX: x0, minZ: z0, maxX: x1, maxZ: z1 },
});
const hosts = [
  building(1, 0, 0, 30, 20, [[[10, 6], [18, 6], [18, 14], [10, 14]]]),
  building(2, 36, 0, 56, 20),
];
const outdoor = new Set(["bicycle_rental", "square"]);
check("contained shop travels with host",
  seamHostFor({ x: 4, z: 4, kind: "cafe" }, hosts, outdoor)?.id === 1);
check("courtyard point is not contained, nearest wall still bounded",
  seamHostFor({ x: 14, z: 10, kind: "cafe" }, hosts, outdoor) === null);
check("doorway node adopts wall within six metres",
  seamHostFor({ x: 34, z: 10, kind: "cafe" }, hosts, outdoor)?.id === 2);
check("outdoor dock never adopts a wall",
  seamHostFor({ x: 34, z: 10, kind: "bicycle_rental" }, hosts, outdoor) === null);
check("far shop has no invented host",
  seamHostFor({ x: 80, z: 10, kind: "cafe" }, hosts, outdoor) === null);
check("candidate order gives both tiles the same containing host",
  seamHostFor({ x: 4, z: 4, kind: "cafe" }, [...hosts], outdoor)?.id === 1);
check("addressed avenue wall remains eligible", addressedFrontageEligible(-90, 15.8, 15.8));
check("side wall does not become addressed frontage", !addressedFrontageEligible(-90, 15.8, 0.5));
check("wrong street does not become frontage", !addressedFrontageEligible(42, 10, 10));
check("distant road does not become frontage", !addressedFrontageEligible(-90, 31, 31));

// --- Open shoreline ---
const shoreline = [
  { lat: 40.76, lon: -73.95 }, { lat: 40.761, lon: -73.949 },
  { lat: 40.762, lon: -73.95 }, { lat: 40.763, lon: -73.949 },
];
check("open shoreline detected", ringIsOpen(shoreline, 111_320, 84_000));
check("explicit closed state wins", !ringIsOpen(shoreline, 111_320, 84_000, false));
check("open water dropped before clipping", openWaterMustDrop("water", true));
check("closed lake retained", !openWaterMustDrop("water", false));
check("dry area path unchanged", !openWaterMustDrop("park", true));

// --- Fire escapes and cones ---
check("prewar walkup usually wears iron", fireEscapeChance("C7", 1920, 18, "limestone", false) >= 0.85);
check("postwar walkup does not grow iron", fireEscapeChance("C7", 1980, 18, "brick-red", false) === 0);
check("unknown brick stock can wear iron", fireEscapeChance(null, null, 16, "brick-ironspot", false) > 0.5);
check("street fire-escape offer reaches a normal sidewalk", !!fireEscapeOffer({
  id: 1, x: 0, z: 0, dx: 1, dz: 0, nx: 0, nz: 1, width: 8, y0: 5.15,
  levels: 3, height: 18, cx: 0, cz: -8, name: null,
}, false, 0, 8.5, 0, 0));
const cones = constructionTrafficConeSpawns([
  [[0, 0], [120, 0]], [[120, 0], [0, 0]], [[0, 2], [120, 2]], [[0, 4], [120, 4]],
], { x: 60, z: 0 }, 160);
check("duplicate permit lines do not make a cone grid", cones.length <= 18);
check("cone spacing is honored", cones.every((a, i) => cones.slice(i + 1).every((b) =>
  Math.hypot(a.x - b.x, a.z - b.z) >= TRAFFIC_CONE_MIN_SPACING - 0.001)));

// --- Serial cache: identical Nominatim misses coalesce ---
{
  let calls = 0;
  const cache = createSerialCache<string>({ spacingMs: 2, ttlMs: 1_000, maxPending: 8, maxEntries: 10 });
  const load = async () => { calls++; await sleep(8); return "same"; };
  const answers = await Promise.all([cache("a", load), cache("a", load), cache("a", load)]);
  check("three identical misses make one upstream call", calls === 1 && answers.every((v) => v === "same"));
  check("cached answer makes no call", await cache("a", load) === "same" && calls === 1);
}
{
  let calls = 0;
  const cache = createSerialCache<string>({ spacingMs: 1, ttlMs: 1_000, maxPending: 8, maxEntries: 10 });
  await cache("x", async () => { calls++; throw new Error("down"); }).catch(() => undefined);
  const retry = await cache("x", async () => { calls++; return "back"; });
  check("failed serial lookup does not poison in-flight map", retry === "back" && calls === 2);
}

// --- Pull limiter: cap, fairness and release on throw ---
{
  const slot = createPullSlot(4);
  let active = 0, peak = 0;
  await Promise.all(Array.from({ length: 20 }, (_, i) => slot(async () => {
    active++; peak = Math.max(peak, active);
    await sleep(3 + (i % 4));
    active--;
    return i;
  })));
  check("20 pulls peak at four", peak === 4 && active === 0);
  await slot(async () => { throw new Error("boom"); }).catch(() => undefined);
  check("throwing pull releases its slot", await slot(async () => "ok") === "ok");
}

// --- Save queue: reset wins, failure retries newest state ---
{
  const sent: string[] = [];
  const queue = createSaveQueue<string>(async (v) => { sent.push(v); }, { delayMs: 2, retryMs: 4 });
  queue.queue("old");
  const result = await queue.reset(async () => "reset");
  await sleep(10);
  check("reset cancels pending old save", result === "reset" && sent.length === 0);
  queue.queue("new");
  await sleep(10);
  check("new save after reset lands", equal(sent, ["new"]));
}
{
  let attempts = 0;
  const sent: string[] = [];
  const queue = createSaveQueue<string>(async (v) => {
    attempts++;
    if (attempts === 1) throw new Error("offline");
    sent.push(v);
  }, { delayMs: 1, retryMs: 4 });
  queue.queue("latest");
  await sleep(20);
  check("failed save retries", attempts === 2 && equal(sent, ["latest"]));
}

// --- Scenic Route GPS pricing: the TLC meter, honestly itemized --------
{
  const clock = (hour: number, weekend = false, holiday: string | null = null): NyClock =>
    ({ date: "2026-12-18", hour, weekday: weekend ? "Sat" : "Fri", weekend, holiday });
  const midtown: [number, number][] = [[-73.9855, 40.758]];
  const brooklyn: [number, number][] = [[-73.996, 40.686]];
  const harlem: [number, number][] = [[-73.945, 40.815]];
  check("midtown is in both congestion zones",
    congestionZones(midtown).south96 && congestionZones(midtown).relief60);
  check("brooklyn is in neither zone",
    !congestionZones(brooklyn).south96 && !congestionZones(brooklyn).relief60);
  check("harlem is north of both lines",
    !congestionZones(harlem).south96 && !congestionZones(harlem).relief60);
  const midday = fareFor("taxi", 17078, 33 * 60, [...brooklyn, ...midtown], ["Brooklyn Bridge"], clock(13));
  check("cab fare itemizes initial, meter, MTA, improvement, both zones",
    midday && midday.lines.length === 6 && midday.total > 40 && midday.total < 55);
  const rush = fareFor("taxi", 17078, 33 * 60, midtown, [], clock(17.5));
  const overnight = fareFor("taxi", 17078, 33 * 60, midtown, [], clock(23));
  const holidayRush = fareFor("taxi", 17078, 33 * 60, midtown, [], clock(17.5, false, "Christmas Day"));
  check("weekday 4-8 rush surcharge applies",
    rush?.lines.some((l) => /Rush-hour/.test(l.label) && l.amount === 2.5));
  check("holiday cancels the rush surcharge",
    !holidayRush?.lines.some((l) => /Rush-hour/.test(l.label)));
  check("overnight surcharge applies",
    overnight?.lines.some((l) => /Overnight/.test(l.label) && l.amount === 1));
  check("own car is free", fareFor("own", 17078, 2000, midtown, [], clock(17.5)) === null);
  const shareRush = fareFor("rideshare", 17078, 33 * 60, midtown, [], clock(17.5));
  const shareClear = fareFor("rideshare", 17078, 33 * 60, midtown, [], clock(13));
  check("rideshare demand rises at rush",
    shareRush && shareClear && shareRush.total > shareClear.total &&
    /not a real app quote/.test(shareRush.note));
  check("tolled crossing named, not invented",
    /Tolls \(Verrazzano/.test(fareFor("taxi", 20000, 2400, brooklyn, ["Verrazzano-Narrows Bridge"], clock(13))?.note ?? ""));
  check("evening rush is the slowest traffic",
    trafficFactor(clock(17.5)).factor > trafficFactor(clock(13)).factor &&
    trafficFactor(clock(3)).factor === 1);
  check("brooklyn bridge outscores a plain street",
    scenicScore([{ name: "Brooklyn Bridge", distance: 1800 }]) >
    scenicScore([{ name: "Atlantic Avenue", distance: 1800 }]));
  check("battery tunnel shape refused",
    tunnelLike([{ name: "", distance: 3200 }]) && tunnelLike([{ name: "Hugh L. Carey Tunnel", distance: 300 }]) &&
    !tunnelLike([{ name: "", distance: 400 }, { name: "Brooklyn Bridge", distance: 1800 }]));
}
// --- Liberty pedestal and Penn blade geometry (2026-12-18 smoke) -------
{
  // The 38 m pedestal square, rotated 0.4 rad: its corners reach 26.9 m,
  // past the old inscribed 19 m circle — the perimeter segments now
  // shipped must contain every corner exactly.
  const rot = 0.4, c = Math.cos(rot), sn = Math.sin(rot);
  const corners = [[-19, -19], [19, -19], [19, 19], [-19, 19]]
    .map(([lx = 0, lz = 0]) => ({ x: lx * c + lz * sn, z: -lx * sn + lz * c }));
  check("pedestal corners past the old circle",
    corners.every((q) => Math.abs(Math.hypot(q.x, q.z) - 26.87) < 0.05));
  check("perimeter edges are 38 m",
    corners.every((q, i) => {
      const b = corners[(i + 1) % 4] as { x: number; z: number };
      return Math.abs(Math.hypot(b.x - q.x, b.z - q.z) - 38) < 0.001;
    }));
  // Penn portal: the main board (now 10.3 m) must clear the blade signs
  // centered at x = +/-5.65 that the old 11.85 m board sliced through.
  check("portal board clears its blade signs", 10.3 / 2 < 5.65 - 0.2 && 11.85 / 2 > 5.65);
}

// --- Going around what is down in the lane (Smith Street, 2026-12-18) --
// Route centerline x = 0, driver's right +x, samples the way the ride
// builds them. The fixtures are the screenshot: a fallen scooter, the
// rider queued behind it, parked rows at both curbs.
{
  const samples = (end = 34): DodgeSample[] => {
    const out: DodgeSample[] = [];
    for (let d = 3; d <= end; d += 3.5) out.push({ d, x: 0, z: d, rx: 1, rz: 0 });
    return out;
  };
  const road = (half: number) => (x: number) => Math.abs(x) <= half;
  const parked = (x: number): DodgeCircle[] =>
    Array.from({ length: 8 }, (_, i) => [-1.45, 0, 1.45].map((o) => ({ x, z: 2 + i * 6 + o, r: 1.08 }))).flat();
  const bike = (x: number, z: number): DodgeCircle[] =>
    [-0.62, 0, 0.62].map((o) => ({ x, z: z + o, r: 0.42 }));
  const smith = [...bike(2.2, 20), ...bike(2.4, 14), ...parked(4.9), ...parked(-4.9)];
  check("crashed bikes get gone around, on the left",
    Math.abs((chooseDodgeOffset(samples(), 2.2, 14, smith, road(5.2)) ?? 99) - 0.6) < 0.001);
  check("the lane itself is not clear",
    !dodgeCorridorClear(samples(), 2.2, 2.2, 14, smith, road(5.2)));
  // The game's own spacing on a one-way secondary: lane 2.2, parked
  // centers 3.95 (judged at 0.88), road half 5.25. The corridor the
  // car is already in must not reject the way out of it.
  check("a real one-way lane can still go around its bike",
    (chooseDodgeOffset(samples(), 2.2, 14,
      [...bike(2.2, 20), ...Array.from({ length: 8 }, (_, i) =>
        [-1.45, 0, 1.45].map((o) => ({ x: 3.95, z: 2 + i * 6 + o, r: 0.95 }))).flat()],
      road(4.9)) ?? 99) < 2.2);
  check("oncoming traffic closes the left, parked row the right: wait",
    chooseDodgeOffset(samples(), 2.2, 14,
      [...smith, { x: -1.2, z: 17, r: 1.08 }, { x: -1.2, z: 20, r: 1.08 }, { x: -1.2, z: 23, r: 1.08 }],
      road(5.2)) === null);
  check("a narrow street with no room says so, for the nudge",
    chooseDodgeOffset(samples(), 0.5, 12,
      [...bike(0.5, 16), ...parked(3.1), ...parked(-3.1)], road(3.4)) === null);
  const bus: DodgeCircle[] = [-4.9, -2.45, 0, 2.45, 4.9].map((o) => ({ x: 1.4, z: 22 + o, r: 1.38 }));
  check("a bus at its stop gets a full lane change, not a squeeze",
    Math.abs((chooseDodgeOffset(samples(42), 1.4, 16, [...bus, ...parked(7.2), ...parked(-7.2)], road(7.6)) ?? 1.4) - 1.4) >= 2.9);
  check("a building on the left sends the car right, not through it",
    (chooseDodgeOffset(samples(), 2.2, 14, bike(2.2, 20), (x) => x >= 1.2 && x <= 7.6) ?? 0) > 2.2);
  check("the shift is steered in, not snapped",
    dodgeOffsetAt(2.2, 0.6, 0, 14) === 2.2 &&
    Math.abs(dodgeOffsetAt(2.2, 0.6, 7, 14) - 1.4) < 0.001 &&
    Math.abs(dodgeOffsetAt(2.2, 0.6, 20, 14) - 0.6) < 0.001);
  check("candidates stay on a street, both sides",
    dodgeCandidates(2.2).every((g) => g >= -7 && g <= 7) &&
    dodgeCandidates(2.2).some((g) => g < 2.2) && dodgeCandidates(2.2).some((g) => g > 2.2));
  // Dog capsule against the drawn dog: a shepherd's nose reaches about
  // 1.03 m from center, past the old 0.35 m circle; the head circle
  // plus a walker's 0.38 m must hold feet off it.
  check("dog capsule covers the shepherd's head",
    0.6 * 1.18 + 0.16 * 1.18 + 0.38 > 1.03 && 0.3 * 1.18 + 0.38 < 1.03);
}

// --- The Manhattan Bridge queue (2026-12-18) ----------------------------
// Centre lane creeping, a lane open on either side: the driver takes a
// real lane, mirror checked, and never the oncoming side.
{
  const samples = (end = 42): DodgeSample[] => {
    const out: DodgeSample[] = [];
    for (let d = 3; d <= end; d += 3.5) out.push({ d, x: 0, z: d, rx: 1, rz: 0, y: 24 - d * 0.16 });
    return out;
  };
  const road = (x: number) => Math.abs(x) <= 5.6;
  const car = (x: number, z: number): DodgeCircle[] =>
    [-1.45, 0, 1.45].map((o) => ({ x, z: z + o, r: 1.08 }));
  const queue = [...car(0, 13), ...car(0, 21), ...car(0, 29)];
  check("a cab is quicker than rideshare, x4 quicker than both",
    queuePatienceS("taxi", 1) < queuePatienceS("rideshare", 1) &&
    queuePatienceS("own", 4) < queuePatienceS("taxi", 1) / 3);
  check("centre queue offers both adjacent lanes, not its own",
    equal(laneChangeGoals(0, 0, 0, [-3.1, 0, 3.1]), [-3.1, 3.1]));
  check("a two-way road never offers the oncoming side or a two-lane jump",
    equal(laneChangeGoals(1.55, 1.55, 1.55, [1.55, 4.65]), [4.65]) &&
    laneChangeGoals(0, 0, 0, [-6.2, -3.1, 0, 3.1, 6.2]).every((g) => Math.abs(g) <= 4.6));
  check("open lanes both sides: the left lane wins",
    chooseLaneChangeOffset(samples(), 0, [-3.1, 3.1], 9, queue, road) === -3.1);
  check("a car beside the rear door owns that lane",
    !laneMirrorClear(-3.1, [{ fwd: -1, offset: -3.1, halfLen: 2.5, speed: 2 }], 1) &&
    chooseLaneChangeOffset(samples(), 0, [-3.1, 3.1], 9, queue, road,
      [{ fwd: -1, offset: -3.1, halfLen: 2.5, speed: 2 }], 1) === 3.1);
  check("closing fast from behind blocks, stopped well back does not",
    !laneMirrorClear(3.1, [{ fwd: -18, offset: 3.1, halfLen: 2.5, speed: 14 }], 1) &&
    laneMirrorClear(3.1, [{ fwd: -14, offset: 3.1, halfLen: 2.5, speed: 0 }], 1));
  check("both lanes occupied means wait, never a squeeze",
    chooseLaneChangeOffset(samples(), 0, [-3.1, 3.1], 9,
      [...queue, ...car(-3.1, 18), ...car(3.1, 18)], road) === null);
  // The descending ramp: samples carry their own deck height, and the
  // ground check is asked about that height, not the car's.
  const heights: number[] = [];
  dodgeCorridorClear(samples(), 0, -3.1, 9, [], (_x, _z, s) => { heights.push(s.y ?? -1); return true; });
  check("a descending bridge is judged sample by sample",
    (heights[0] ?? 0) > (heights[heights.length - 1] ?? 99) + 5);
}

// --- Street fairs and permitted closures ---------------------------------
{
  const route = [{ x: 0, z: 0 }, { x: 0, z: 1000 }];
  const fair = { name: "Test street fair", x: 12, z: 500, radius: 62 };
  check("a long straight step cannot cross a fair between vertices",
    routeClosure(route, [fair])?.name === fair.name &&
    routeClosure(route, [{ ...fair, x: 300 }]) === null);
  const detours = closureDetours(route, fair);
  check("detours stand either side of the barricade",
    detours.length === 4 && (detours[0]?.x ?? 0) > 200 && (detours[1]?.x ?? 0) < -200);
  check("nuts carry the cart-food roulette like every other cart",
    streetFoodOdds("honey-peanuts", 0) > 0 && streetFoodOdds("honey-cashews", 9) <= 0.08);
}

// --- Planes, safeguards first (2026-12-18) --------------------------------
{
  const floorAt = (x: number, z: number) => safeFloor(x, z, []);
  check("the Memorial floor is high and restricted",
    floorAt(-2329, 5167).floor >= 590 && floorAt(-2329, 5167).zone?.restricted === true);
  check("a mapped tower raises the floor past its own roof",
    safeFloor(9000, 9000, [{ dist: 120, height: 300 }]).floor >= 370);
  // Dive at the Memorial for a minute, full nose down: the envelope
  // climbs or turns away every frame, and the plane is never below
  // the floor and never low inside the cylinder. There is no input
  // sequence here that reaches a building.
  const f = { x: -2329, z: 8600, y: 300, heading: Math.PI, speed: 52, vy: 0, bank: 0 };
  let held = true, lowInside = false, protectedOnce = false;
  for (let i = 0; i < 1600; i++) {
    const r = stepFlight(f, { bank: 0, climb: -1, throttle: 1 }, 0.05, floorAt);
    if (r.protectedBy) protectedOnce = true;
    if (f.y < floorAt(f.x, f.z).floor - 0.01) held = false;
    if (Math.hypot(f.x + 2329, f.z - 5167) < 750 && f.y < 580) lowInside = true;
  }
  check("full dive at the Memorial: envelope holds every frame", held && protectedOnce);
  check("never low inside the Memorial cylinder", !lowInside);
  // The same over Midtown's towers, with the obstacle scan in.
  const g = { x: 300, z: 4200, y: 260, heading: Math.PI, speed: 55, vy: 0, bank: 0 };
  const towers = (x: number, z: number) => safeFloor(x, z,
    [{ dist: Math.hypot(x - 300, z - 600), height: 380 }]);
  let towersHeld = true;
  for (let i = 0; i < 1200; i++) {
    stepFlight(g, { bank: 0.4, climb: -1, throttle: 1 }, 0.05, towers);
    if (g.y < towers(g.x, g.z).floor - 0.01) towersHeld = false;
  }
  check("no building contact over Midtown either", towersHeld);
  const slow = { x: 12000, z: 16000, y: 340, heading: 0, speed: 28, vy: 0, bank: 0 };
  for (let i = 0; i < 400; i++) stepFlight(slow, { bank: 0, climb: 1, throttle: -1 }, 0.05, floorAt);
  check("stall protection and the ceiling", slow.speed >= 26.5 && slow.y <= 760);
  // The only way down: aligned with a real JFK runway.
  const jfk = AIRPORTS.find((a) => a.id === "JFK") as typeof AIRPORTS[number];
  const runway = jfk.runways[0] as typeof jfk.runways[number];
  const frame = runwayFrame(runway, "a");
  const ax = frame.start.x - frame.dx * 1200, az = frame.start.z - frame.dz * 1200;
  check("an aligned approach lowers the floor to the glidepath",
    (approachFloor(ax, az, frame.heading, 90)?.floor ?? 999) < 80);
  check("the same point pointed elsewhere is not an approach",
    approachFloor(ax, az, frame.heading + 1.4, 90) === null);
  check("no approach corridor over Manhattan, ever",
    approachFloor(300, 600, Math.PI, 60) === null &&
    approachFloor(-2329, 5167, 0, 60) === null);
  check("real runways at both airports",
    AIRPORTS.length === 2 && AIRPORTS.every((a) => a.runways.length >= 2 &&
      a.runways.every((r) => runwayFrame(r, "a").len > 2000)));
}

// --- Altitude view: fog, sky, planes and shadows in that order --------
{
  // The 2026-12-18 flight flicker, as arithmetic: fog used to open to
  // ~1,870 m at a scenic 600 m while the far plane cut at 1,250 and the
  // sky stood at 1,100. At every altitude and device budget the order
  // is now fog < sky < far, with the camera's own offset allowed for.
  let ordered = true;
  for (const load of [275, 420, 460, 540]) {
    for (let alt = 0; alt <= 760; alt += 20) {
      for (const dist of [10, 21, 40]) {
        const v = flightViewBudget(load, alt, dist);
        const sky = v.skyScale * 1100;
        if (!(v.fogNear < v.fogFar && v.fogFar < sky - 40 && sky + 40 < v.far)) ordered = false;
        if (alt > 0 && v.fogNear <= alt) ordered = false; // ground below never fogged
      }
    }
  }
  check("flight fog always ends before the sky, sky before the far plane", ordered);
  const scenic = flightViewBudget(540, 600, 21);
  check("scenic altitude hazes at the streamer's reach, not past it",
    Math.abs(Math.sqrt(scenic.fogFar ** 2 - 600 ** 2) - 980) < 1 && scenic.far > 1250);
  check("a tile installing 800 m out is deep in the haze",
    (Math.hypot(300, 800) - flightViewBudget(540, 300, 21).fogNear) /
      (flightViewBudget(540, 300, 21).fogFar - flightViewBudget(540, 300, 21).fogNear) > 0.6);
  check("runway near plane is the street's, altitude spends it on depth",
    flightViewBudget(540, 0, 21).near === 1.6 &&
    flightViewBudget(540, 300, 21).near >= 4.4 &&
    flightViewBudget(540, 760, 10).near <= 2.4); // wing and tail stay outside it
  check("phone haze comes in with its tile budget",
    flightViewBudget(275, 600, 21).fogFar < scenic.fogFar - 150);
  check("a degraded load radius brings the haze in too",
    flightViewBudget(420, 400, 21).fogFar < flightViewBudget(540, 400, 21).fogFar);
  check("tram cabin affords double the bus near plane", TRAM_NEAR >= 0.24 && TRAM_NEAR < 0.31);
  const street = altitudeShadowBudget(0, false);
  const tram = altitudeShadowBudget(75, false);
  const flight = altitudeShadowBudget(400, false);
  check("street shadow budget tightened against acne banding",
    street.half === 70 && Math.abs(street.far - 523.4) < 0.01 && Math.abs(street.normalBias - 0.875) < 0.001 && street.moveAt === 8);
  check("tram and flight shadow boxes widen over the ground",
    tram.half > street.half && flight.half > tram.half &&
    flight.far > 700 && flight.normalBias > street.normalBias);
  check("the shadow map stops re-rendering every 8 m at 50 m/s",
    flight.moveAt > 50 && altitudeShadowBudget(400, true).half < flight.half);
}

// --- Real stick sense, flight only --------------------------------------
{
  // Shared axis: W / ArrowUp / stick-up = -1, S / ArrowDown / pull = +1.
  check("W and push forward put the nose down", stickClimb(-1) === -1 && stickClimb(-0.4) === -0.4);
  check("S and pull back climb", stickClimb(1) === 1 && stickClimb(0.4) === 0.4);
  check("stick input clamps, centre is level",
    stickClimb(0) === 0 && stickClimb(-3) === -1 && stickClimb(3) === 1);
  // And through the envelope itself, well above every floor: a held W
  // descends, a held S climbs. Walking and fighting never call this.
  const open = () => ({ floor: 0, zone: null });
  const down = { x: 0, z: 0, y: 500, heading: 0, speed: 50, vy: 0, bank: 0 };
  const up = { ...down };
  for (let i = 0; i < 80; i++) {
    stepFlight(down, { bank: 0, climb: stickClimb(-1), throttle: 0 }, 0.05, open);
    stepFlight(up, { bank: 0, climb: stickClimb(1), throttle: 0 }, 0.05, open);
  }
  check("held W descends, held S climbs", down.y < 490 && up.y > 510);
}


// --- Dense Manhattan: aerial massing and honest eviction -----------------
{
  check("aerial massing only for a desired, cached, unbuilt tile at altitude",
    aerialLodWanted({ altitude: 400, desired: true, built: false, cached: true }) &&
    !aerialLodWanted({ altitude: 75, desired: true, built: false, cached: true }) &&
    !aerialLodWanted({ altitude: 400, desired: false, built: false, cached: true }) &&
    !aerialLodWanted({ altitude: 400, desired: true, built: true, cached: true }) &&
    !aerialLodWanted({ altitude: 400, desired: true, built: false, cached: false }));
  // Layered-pop hardening (owner, 2026-12-23): massing is an
  // underlay a step inside the footprint and below the roof, so
  // a detailed copy (neighbour margin or fading tile) covers it
  // whole; the fade crossfades against it and removes it on
  // finish, solid installs still replace it in-frame, and the
  // massing cull never pulls it mid-dither.
  {
    const gameSrc = readFileSync(
      new URL("../client/src/game.ts", import.meta.url), "utf8");
    const [ix, iz] = massingUnderlayPoint(0, 0, 10, 0);
    const [jx, jz] = massingUnderlayPoint(0, 0, 0.5, 0);
    check("massing underlay: inset, dropped, crossfaded, never layered",
      Math.abs(ix - 0.4) < 1e-9 && iz === 0 &&
      jx > 0 && jx < 0.5 && jz === 0 &&
      massingUnderlayPoint(3, 4, 3, 4).join() === "3,4" &&
      massingUnderlayHeight(50) === 49.8 &&
      massingUnderlayHeight(0.1) === 0 &&
      massingUnderlayHeight(Number.NaN) === 0 &&
      gameSrc.includes("massingUnderlayPoint(x, z, p.cx, p.cz)") &&
      gameSrc.includes("const fading = beginTileFade(tile, fadePlan)") &&
      gameSrc.includes("if (!fading) removeAerialTile(tile.key)") &&
      gameSrc.includes("if (tileFades.has(key)) continue;"));
  }
  check("street eviction is still plain distance",
    streamEvictionScore(-200, 480, false) === 480 &&
    tileYieldsBudget(493, 480, true, false) &&
    !tileYieldsBudget(490, 480, true, false));
  // Greene Street in miniature: the tile behind the wing is nearer the
  // fuselage, the dense tile ahead is worth far more to the nose. The
  // old rect-distance rule kept the wrong one.
  const behind = streamEvictionScore(460, 300, true);
  const ahead = streamEvictionScore(180, 620, true);
  check("flight eviction spends the nose-aware score, not fuselage distance",
    behind === 460 && ahead === 180 && tileYieldsBudget(behind, ahead, true, true));
  check("near-equal desired tiles do not thrash while circling",
    !tileYieldsBudget(215, 180, true, true) &&
    tileYieldsBudget(900, 180, false, true) &&
    streamEvictionScore(undefined, 300, true) === 1300);
}

// --- Parachute out: fun, with the guarantees first ------------------------
{
  check("the door opens in free flight and on the scenic tour",
    parachuteEligibility({ phase: "free", x: 300, z: 600, y: 600, surfaceY: 200 }).ok &&
    parachuteEligibility({ phase: "scenic", x: -2900, z: 3200, y: 560, surfaceY: 0 }).ok);
  check("takeoff, approach, final and rollout belong to the instructor",
    ["takeoff", "landing", "final", "rollout"].every((phase) =>
      !parachuteEligibility({ phase, x: 300, z: 600, y: 600, surfaceY: 0 }).ok));
  check("no door over the Memorial or Liberty, and none without height",
    !parachuteEligibility({ phase: "free", x: -2329, z: 5167, y: 650, surfaceY: 0 }).ok &&
    !parachuteEligibility({ phase: "free", x: -4975, z: 7659, y: 500, surfaceY: 0 }).ok &&
    !parachuteEligibility({ phase: "free", x: 300, z: 600, y: 220, surfaceY: 0 }).ok &&
    !parachuteEligibility({ phase: "free", x: 300, z: 600, y: 600, surfaceY: 500 }).ok);

  // Nobody opens it: freefall from scenic altitude, no input at all.
  // The automatic device fires with height in hand and the canopy
  // flares to a landing, never a fall.
  const s = {
    x: 300, z: 600, y: 600, vx: 0, vz: 50, vy: 0,
    heading: 0, phase: "freefall" as const, t: 0, canopyT: 0,
  };
  let automaticAt = -1, lowestFreefall = 600;
  for (let i = 0; i < 4000 && s.y > 0; i++) {
    const r = stepParachute(s, null, 0.05, 0);
    if (r.automatic) automaticAt = s.y;
    if (s.phase === "freefall") lowestFreefall = s.y;
  }
  check("the automatic device opens the canopy with height in hand",
    automaticAt > 150 && automaticAt <= 172 && lowestFreefall > 165);
  check("touchdown is a flare, not a fall", s.phase === "canopy" && s.vy > -2.1 && s.vy < 0);

  // The same device judged from a roof, not sea level.
  const roof = { ...s, x: 300, z: 600, y: 620, vx: 0, vz: 20, vy: 0,
    phase: "freefall" as const, t: 0, canopyT: 0 };
  let roofDeploy = -1;
  for (let i = 0; i < 1000 && roof.phase === "freefall"; i++) {
    if (stepParachute(roof, null, 0.05, 240).automatic) roofDeploy = roof.y;
  }
  check("automatic deployment is above the roof below, not the street",
    roofDeploy > 390 && roofDeploy <= 412);

  const manual = { ...roof, y: 600, phase: "freefall" as const, t: 2, canopyT: 0 };
  check("the player may open it early, once",
    deployParachute(manual) && !deployParachute(manual) && manual.phase === "canopy");

  // Steer straight at the Memorial for two minutes: the canopy slides
  // around the boundary and never crosses it.
  const aimed = {
    x: -1400, z: 5167, y: 500, vx: -9, vz: 0, vy: -6,
    heading: -Math.PI / 2, phase: "canopy" as const, t: 5, canopyT: 3,
  };
  let closest = Infinity;
  for (let i = 0; i < 2400; i++) {
    aimed.y = 500; // hold the test at altitude; geography is the question
    stepParachute(aimed, Math.atan2(-2329 - aimed.x, 5167 - aimed.z), 0.05, 0);
    closest = Math.min(closest, Math.hypot(aimed.x + 2329, aimed.z - 5167));
  }
  check("a canopy steered at the Memorial never crosses its boundary",
    closest >= 429.9 && Math.hypot(keepParachuteOut(-2329, 5167).x + 2329,
      keepParachuteOut(-2329, 5167).z - 5167) === 430);

  const turn = { ...aimed, x: 300, z: 600, heading: 0, vx: 0, vz: 9.5 };
  for (let i = 0; i < 60; i++) stepParachute(turn, Math.PI / 2, 0.05, 0);
  check("the stick steers the canopy where it points",
    turn.heading > 1.2 && turn.vx > 5);
}


// --- Hidden free-fly: the code, the caps, the envelope -------------------
{
  check("the Go entry is exactly FLY, any case, nothing else",
    isFlyCodeEntry("FLY") && isFlyCodeEntry(" fly ") && isFlyCodeEntry("Fly") &&
    !isFlyCodeEntry("FLY to JFK") && !isFlyCodeEntry("FL") &&
    !isFlyCodeEntry("FLYY") && !isFlyCodeEntry(""));
  const base = {
    started: true, down: false, interior: false, transit: false,
    vehicle: false, flight: false, ride: false, climbing: false,
    swimming: false, seated: false, job: false, wanted: 0,
    x: 300, z: 600, airborne: false,
  };
  check("free-fly starts on an ordinary street",
    freeFlyEligibility(base).ok);
  check("no free-fly indoors, in transit, in a vehicle, or mid-flight",
    !freeFlyEligibility({ ...base, interior: true }).ok &&
    !freeFlyEligibility({ ...base, transit: true }).ok &&
    !freeFlyEligibility({ ...base, vehicle: true }).ok &&
    !freeFlyEligibility({ ...base, flight: true }).ok &&
    !freeFlyEligibility({ ...base, ride: true }).ok &&
    !freeFlyEligibility({ ...base, climbing: true }).ok &&
    !freeFlyEligibility({ ...base, swimming: true }).ok &&
    !freeFlyEligibility({ ...base, seated: true }).ok &&
    !freeFlyEligibility({ ...base, job: true }).ok &&
    !freeFlyEligibility({ ...base, down: true }).ok &&
    !freeFlyEligibility({ ...base, started: false }).ok &&
    !freeFlyEligibility({ ...base, airborne: true }).ok);
  check("no free-fly wanted, and none inside the restricted cylinders",
    !freeFlyEligibility({ ...base, wanted: 1 }).ok &&
    freeFlyEligibility({ ...base, wanted: 0.9 }).ok &&
    !freeFlyEligibility({ ...base, x: -2329, z: 5167 }).ok &&
    !freeFlyEligibility({ ...base, x: -4975, z: 7659 }).ok);

  const desk = freeFlyCaps(false), phoneCaps = freeFlyCaps(true);
  check("phones fly slower and lower than desktop, fast beats cruise",
    phoneCaps.ceiling < desk.ceiling &&
    phoneCaps.cruiseHigh < desk.cruiseHigh &&
    phoneCaps.fastHigh < desk.fastHigh &&
    phoneCaps.climb < desk.climb &&
    desk.fastHigh > desk.cruiseHigh &&
    freeFlyHorizontalCap(desk, 0, false, false) === desk.cruiseNear &&
    freeFlyHorizontalCap(desk, 90, false, false) === desk.cruiseHigh &&
    freeFlyHorizontalCap(desk, 90, true, false) === desk.fastHigh &&
    freeFlyHorizontalCap(phoneCaps, 90, true, false) === phoneCaps.fastHigh);
  check("grounded in fly mode is a walk, not a taxi",
    freeFlyHorizontalCap(desk, 0, false, true) < 5 &&
    freeFlyHorizontalCap(desk, 0, true, true) < 8);
  check("the descent flares: brisk up high, a step at the bottom",
    freeFlyDescentCap(desk, 200) === desk.descentMax &&
    freeFlyDescentCap(desk, 0) < 1.5 &&
    freeFlyDescentCap(phoneCaps, 0) < freeFlyDescentCap(desk, 0));

  // The ceiling is a lid.
  const capped = { x: 300, z: 600, y: desk.ceiling - 1, vx: 0, vz: 0, vy: 9, grounded: false };
  for (let i = 0; i < 200; i++) {
    stepFreeFly(capped, { desiredVx: 0, desiredVz: 0, vertical: 1, fast: true, compact: false, surfaceY: 0, landing: false }, 0.05);
  }
  check("free-fly will not climb past its ceiling", capped.y === desk.ceiling && capped.vy === 0);
  const cappedPhone = { ...capped, y: phoneCaps.ceiling - 1, vy: 9 };
  for (let i = 0; i < 200; i++) {
    stepFreeFly(cappedPhone, { desiredVx: 0, desiredVz: 0, vertical: 1, fast: true, compact: true, surfaceY: 0, landing: false }, 0.05);
  }
  check("the phone ceiling is lower and just as firm",
    cappedPhone.y === phoneCaps.ceiling && cappedPhone.y < capped.y);

  // Auto-landing from altitude arrives at a step, over street and roof.
  for (const surfaceY of [0, 80]) {
    const falling = { x: 300, z: 600, y: surfaceY + 200, vx: 0, vz: 0, vy: 0, grounded: false };
    for (let i = 0; i < 4000 && falling.y > surfaceY + 0.05; i++) {
      stepFreeFly(falling, { desiredVx: 0, desiredVz: 0, vertical: 0, fast: false, compact: false, surfaceY, landing: true }, 0.05);
    }
    check(`auto-landing flares onto ${surfaceY ? "a roof" : "the street"}`,
      falling.y <= surfaceY + 0.1 && falling.vy > -1.6 && falling.vy < 0);
  }

  // Steering straight at the restricted cylinders slides around them.
  for (const zone of [{ x: -2329, z: 5167, r: 430 }, { x: -4975, z: 7659, r: 280 }]) {
    const aimed = { x: zone.x + zone.r + 500, z: zone.z, y: 200, vx: 0, vz: 0, vy: 0, grounded: false };
    let closest = Infinity;
    for (let i = 0; i < 2400; i++) {
      const dx = zone.x - aimed.x, dz = zone.z - aimed.z;
      const d = Math.hypot(dx, dz) || 1;
      stepFreeFly(aimed, {
        desiredVx: dx / d * 46, desiredVz: dz / d * 46,
        vertical: 0, fast: true, compact: false, surfaceY: 0, landing: false,
      }, 0.05);
      aimed.y = 200;
      closest = Math.min(closest, Math.hypot(aimed.x - zone.x, aimed.z - zone.z));
    }
    check(`free-fly steered at a restricted cylinder never crosses it (r=${zone.r})`,
      closest >= zone.r - 0.1);
  }

  check("switching off is a landing decision, never a drop",
    freeFlyToggleOff({ grounded: true, agl: 0, vy: 0, horizontalSpeed: 0 }) === "off" &&
    freeFlyToggleOff({ grounded: false, agl: 12, vy: -1, horizontalSpeed: 4 }) === "land-off" &&
    freeFlyToggleOff({ grounded: false, agl: 120, vy: 0, horizontalSpeed: 0 }) === "refuse" &&
    freeFlyToggleOff({ grounded: false, agl: 10, vy: 3, horizontalSpeed: 0 }) === "refuse" &&
    freeFlyToggleOff({ grounded: false, agl: 10, vy: -1, horizontalSpeed: 30 }) === "refuse");

  const grounded = { x: 300, z: 600, y: 40, vx: 0, vz: 0, vy: 0, grounded: true };
  stepFreeFly(grounded, { desiredVx: 30, desiredVz: 0, vertical: 0, fast: false, compact: false, surfaceY: 40, landing: false }, 0.05);
  check("grounded feet stay on their roof and gather at foot pace",
    grounded.y === 40 && grounded.vy === 0 && grounded.vx < 5);
  stepFreeFly(grounded, { desiredVx: 0, desiredVz: 0, vertical: 1, fast: false, compact: false, surfaceY: 40, landing: false }, 0.05);
  check("a climb ask lifts grounded feet", grounded.vy > 0 && grounded.y > 40);

  const poisoned = { x: 300, z: 600, y: 100, vx: 0, vz: 0, vy: 0, grounded: false };
  stepFreeFly(poisoned, { desiredVx: Number.NaN, desiredVz: Number.NaN, vertical: Number.NaN, fast: false, compact: false, surfaceY: Number.NaN, landing: false }, Number.NaN);
  check("NaN input does not poison free-fly",
    [poisoned.x, poisoned.y, poisoned.z, poisoned.vx, poisoned.vy].every(Number.isFinite));

  check("flying is free; roofs and ballparks answer with trespass heat",
    freeFlyLandingGain("street") === 0 &&
    freeFlyLandingGain("water") === 0 &&
    freeFlyLandingGain("roof") > 0 &&
    freeFlyLandingGain("ballpark") > freeFlyLandingGain("roof"));

  // Wiring: the phone unlock, the buttons, and the guide hint exist
  // only where the design puts them.
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  check("free-fly wiring: Go code only, UP/DOWN only in mode, nothing in the guide",
    app.includes("isFlyCodeEntry(address)") &&
    app.includes("enterFreeFlyCode()") &&
    app.includes("{hud?.freeFly && (") &&
    app.includes('label="UP"') && app.includes('label="DOWN"') &&
    // Hidden means hidden: no standing City Guide instructions for
    // the mode at all, unlocked or not (2026-12-23). The in-mode
    // toast and card carry the hints.
    !app.includes("FREE_FLY_UNLOCK") &&
    !app.includes("Free-fly, the hidden one") &&
    !game.includes("advanceFlyCode") &&
    game.includes("toggleFreeFlyCode()") &&
    game.includes("updateFreeFly(dt)") &&
    game.includes("applyFreeFlyPose(dt)"));
  // The board: prone and near horizontal at hover and at boost,
  // chest arched, head up, arms straight behind along the body
  // (modest shoulder pitch in a prone body, hands past the hips,
  // nothing spread sideways), legs straight trailing. A climb
  // tips it nose-up and a settle nose-down, never upright.
  const hover = freeFlyBoardPose(0, 0, 0);
  const boosted = freeFlyBoardPose(46, 0, 0);
  const climbing = freeFlyBoardPose(10, 10, 0);
  const settling = freeFlyBoardPose(10, -8, 0);
  check("fly pose is a flat curved board, hands behind, legs trailing",
    hover.rootPitch > 1.25 && hover.rootPitch < 1.45 &&
    boosted.rootPitch > hover.rootPitch && boosted.rootPitch <= 1.5 &&
    climbing.rootPitch < hover.rootPitch &&
    settling.rootPitch > hover.rootPitch &&
    hover.torsoPitch < -0.12 && hover.headPitch < -0.5 &&
    hover.shoulderPitch > 0.35 && hover.shoulderPitch < 0.75 &&
    boosted.shoulderPitch > hover.shoulderPitch &&
    Math.abs(hover.shoulderRoll) <= 0.12 &&
    Math.abs(hover.elbowPitch) <= 0.15 &&
    Math.abs(hover.hipPitch) <= 0.2 && Math.abs(hover.kneePitch) <= 0.15 &&
    hover.backOffset > 0.5 && hover.liftOffset > 0.2);
  // Blend in over the lift, out over the settle, no snap either
  // way and grounded is fully the ordinary gait again.
  let blend = 0;
  for (let i = 0; i < 6; i++) blend = stepFreeFlyPoseBlend(blend, true, 1 / 60);
  const earlyBlend = blend;
  for (let i = 0; i < 60; i++) blend = stepFreeFlyPoseBlend(blend, true, 1 / 60);
  const fullBlend = blend;
  for (let i = 0; i < 6; i++) blend = stepFreeFlyPoseBlend(blend, false, 1 / 60);
  const settlingBlend = blend;
  for (let i = 0; i < 90; i++) blend = stepFreeFlyPoseBlend(blend, false, 1 / 60);
  check("board pose blends in on takeoff and out on landing",
    earlyBlend > 0.2 && earlyBlend < 0.85 && fullBlend > 0.99 &&
    settlingBlend > 0.15 && settlingBlend < 0.8 && blend === 0 &&
    stepFreeFlyPoseBlend(Number.NaN, true, Number.NaN) === 0 &&
    game.includes("endFreeFlyClean(true)") &&
    app.includes('hud?.freeFly && !hud.freeFly.grounded ? "BOOST" : "RUN"') &&
    desk.fastHigh > 8.6 * 4 && phoneCaps.fastHigh > 8.6 * 3 &&
    desk.cruiseHigh > 8.6 * 2);
  // Keyboard up/down: Space climbs, Ctrl settles, touch the same;
  // Q/E turn the camera while flying and never climb or settle,
  // C does nothing in the air.
  const noKeys = {
    space: false, touchUp: false, ctrl: false, touchDown: false,
  };
  check("Space climbs and Ctrl settles in free-fly; Q/E rotate",
    freeFlyVerticalAsk({ ...noKeys, space: true }).up &&
    freeFlyVerticalAsk({ ...noKeys, touchUp: true }).up &&
    freeFlyVerticalAsk({ ...noKeys, ctrl: true }).down &&
    freeFlyVerticalAsk({ ...noKeys, touchDown: true }).down &&
    !freeFlyVerticalAsk(noKeys).up && !freeFlyVerticalAsk(noKeys).down &&
    game.includes('if (keyActive("KeyQ")) camYaw += dt * 1.9') &&
    game.includes('if (keyActive("KeyE")) camYaw -= dt * 1.9') &&
    !game.includes('keys.has("KeyE")') &&
    !game.includes('keys.has("KeyQ")') &&
    !game.includes('keys.has("KeyC")') === false && // C is crouch, read elsewhere
    game.includes("Space climbs") && game.includes("Ctrl settles"));
  // Zoom: the whole chosen range travels, close third-person to
  // the old pull-back caps, default framing unchanged, monotonic
  // with no dead zone, and the near plane never slices the body
  // at closest zoom at altitude.
  const flyZoom = (chosen: number, compact: boolean) =>
    freeFlyCameraDistance(chosen, compact);
  let monotonic = true;
  for (const compact of [false, true]) {
    let prev = -Infinity;
    for (let chosen = CAMERA_MIN_DISTANCE; chosen <= CAMERA_MAX_DISTANCE; chosen += 0.25) {
      const dist = flyZoom(chosen, compact);
      if (!(dist > prev)) monotonic = false;
      prev = dist;
    }
  }
  check("free-fly zoom runs close third-person to full pull-back",
    monotonic &&
    flyZoom(CAMERA_MIN_DISTANCE, false) <= 3.4 &&
    flyZoom(CAMERA_MIN_DISTANCE, true) <= 3.6 &&
    flyZoom(CAMERA_MIN_DISTANCE, false) < CAMERA_MIN_DISTANCE &&
    Math.abs(flyZoom(CAMERA_DEFAULT_DISTANCE, false) - 15.2) < 0.01 &&
    Math.abs(flyZoom(CAMERA_DEFAULT_DISTANCE, true) - 13.8) < 0.01 &&
    flyZoom(CAMERA_MAX_DISTANCE, false) === 42 &&
    flyZoom(CAMERA_MAX_DISTANCE, true) === 30 &&
    flyZoom(Number.NaN, false) === flyZoom(CAMERA_DEFAULT_DISTANCE, false) &&
    flightViewBudget(540, 300, flyZoom(CAMERA_MIN_DISTANCE, false)).near < 1 &&
    game.includes("freeFlyCameraDistance(zoomDist, phone || lowPower)") &&
    game.includes("target.y -= 1.95 * freeFlyPoseEased"));
  // Ctrl down, touchdown, Space again: landing switches the mode
  // off (no grounded fly state to get stuck in), the code flies
  // again from the same spot, and a grounded climb ask gathers
  // real height instead of being snapped back every frame.
  const descending = { x: 300, z: 600, y: 6, vx: 0, vz: 0, vy: 0, grounded: false };
  for (let i = 0; i < 600 && descending.y > 0.08; i++) {
    stepFreeFly(descending, {
      desiredVx: 0, desiredVz: 0, vertical: -1, fast: false,
      compact: false, surfaceY: 0, landing: false,
    }, 1 / 60);
  }
  const relift = { x: 300, z: 600, y: 0, vx: 0, vz: 0, vy: 0, grounded: true };
  for (let i = 0; i < 30; i++) {
    stepFreeFly(relift, {
      desiredVx: 0, desiredVz: 0, vertical: 1, fast: false,
      compact: false, surfaceY: 0, landing: false,
    }, 1 / 60);
  }
  check("touchdown switches free-fly off; FLY re-enters, Space re-lifts",
    descending.y <= 0.08 && descending.vy > -1.6 &&
    freeFlyEligibility(base).ok &&
    relift.y > 0.08 && relift.vy > 0 &&
    !game.includes("landAndOff") &&
    !game.includes("free-fly-land-off") &&
    game.includes("FLY in Go flies again") &&
    game.includes("Touchdown switches free-fly off, always") &&
    game.includes("touchdown switches it off, and FLY in Go flies again"));
  // F is interact on the press, always: no in-game code sequence,
  // no buffer, nothing between the key and the cone/car/door. The
  // code lives only in the Go box (2026-12-23).
  check("F interacts instantly; the code is Go-box only",
    !game.includes("pendingFlyFAt") &&
    !game.includes("flyCode") &&
    !game.includes("suppressFAction") &&
    game.includes('performInteractKey(e.code === "KeyF" ? "F" : "Enter")') &&
    app.includes("isFlyCodeEntry(address)") &&
    !app.includes("Start a game to use Go") &&
    !game.includes("Start a game to use Go") &&
    app.includes("!startedRef.current && !started") &&
    app.includes("const game = gameRef.current;") &&
    app.includes('if (refusal === "") return;') &&
    !app.includes("Start the game first") &&
    !game.includes("Start the game first") &&
    !app.includes("then the code means something") &&
    !game.includes("then the code means something"));
  // The prone body is a capsule: samples head-to-heels, each with
  // a real radius, and contact spends the into-wall velocity so
  // the body slides along glass instead of re-penetrating.
  const slid = freeFlySlideVelocity(10, 4, -1, 0);
  const slidCorner = freeFlySlideVelocity(6, -8, 0.6, 0.8);
  check("free-fly facade collision is a sliding capsule, not a point",
    FREE_FLY_BODY_OFFSETS.length >= 5 &&
    Math.min(...FREE_FLY_BODY_OFFSETS) <= -0.8 &&
    Math.max(...FREE_FLY_BODY_OFFSETS) >= 0.8 &&
    FREE_FLY_BODY_RADIUS >= 0.4 &&
    slid.vx === 0 && slid.vz === 4 &&
    Math.abs(slidCorner.vx * 0.6 + slidCorner.vz * 0.8) < 0.0001 &&
    Math.hypot(slidCorner.vx, slidCorner.vz) > 0 &&
    freeFlySlideVelocity(5, 2, 1, 0).vx === 5 &&
    game.includes("collideFreeFlyBody(s)") &&
    game.includes("FREE_FLY_BODY_OFFSETS") &&
    game.includes("speed * dt / 0.3"));
  // Super-speed address flight: cruise far out, approach pace
  // near, loading guard when the built city runs out ahead,
  // phones slower and lower, glide altitude, and a waypoint that
  // bends the arc around the restricted cylinders.
  const superDesk = superFlyCaps(false), superPhone = superFlyCaps(true);
  check("super-speed arc: cruise, approach, loading guard, phone caps",
    superDesk.cruiseSpeed > desk.fastHigh * 3 &&
    superDesk.cruiseAlt >= 90 && superDesk.cruiseAlt <= 120 &&
    superPhone.cruiseAlt < superDesk.cruiseAlt && superPhone.cruiseAlt <= 90 &&
    superFlyTargetAlt({ dist: 5000, compact: false, arrivalY: 0, currentY: 285 }) === superDesk.cruiseAlt &&
    superPhone.cruiseSpeed < superDesk.cruiseSpeed &&
    superPhone.cruiseAlt < superDesk.cruiseAlt &&
    superDesk.cruiseAlt < desk.ceiling &&
    superFlySpeedCap({ dist: 5000, compact: false, loadedAhead: 5000 }) === superDesk.cruiseSpeed &&
    superFlySpeedCap({ dist: 5000, compact: false, loadedAhead: 0 }) < 12 &&
    superFlySpeedCap({ dist: 5000, compact: false, loadedAhead: 200 }) <
      superFlySpeedCap({ dist: 5000, compact: false, loadedAhead: 600 }) &&
    superFlySpeedCap({ dist: 60, compact: false, loadedAhead: 5000 }) < 40 &&
    superFlySpeedCap({ dist: 5000, compact: true, loadedAhead: 5000 }) === superPhone.cruiseSpeed &&
    superFlyTargetAlt({ dist: 5000, compact: false, arrivalY: 0, currentY: 40 }) === superDesk.cruiseAlt &&
    superFlyTargetAlt({ dist: 100, compact: false, arrivalY: 0, currentY: 285 }) < 60 &&
    superFlyTargetAlt({ dist: 0, compact: false, arrivalY: 12, currentY: 285 }) === 12 &&
    game.includes("Super-speed to ${label}") &&
    game.includes("superFlySpeedCap({") &&
    game.includes("finishSuperFlyTrip(false)"));
  const detour = superFlyWaypoint(-2329 + 900, 5167, -2329 - 900, 5167);
  check("super-speed arc bends around restricted airspace",
    detour != null &&
    Math.hypot(detour.x + 2329, detour.z - 5167) >= 430 &&
    superFlyWaypoint(300, 600, 900, 600) === null &&
    superFlyWaypoint(-2329 + 900, 5167, -2329, 5167) === null);
  // UP/DOWN move the cruise live inside a safe band; obstacle
  // clearance outranks DOWN; the offset fades on approach so a
  // landing still arrives. The stall watchdog fires on a corner
  // (real pace allowed, body barely moving) and never on a
  // loading-guard hover (the pace itself is the crawl).
  let offset = 0;
  for (let i = 0; i < 600; i++) {
    offset = superFlyAltitudeOffset({ offset, up: true, down: false, dt: 1 / 60, compact: false });
  }
  const offsetUp = offset;
  for (let i = 0; i < 1200; i++) {
    offset = superFlyAltitudeOffset({ offset, up: false, down: true, dt: 1 / 60, compact: false });
  }
  check("super-speed UP/DOWN move the cruise inside a safe band",
    offsetUp > 100 && offsetUp <= 150 && offset >= -48 && offset < 0 &&
    superFlyAltitudeOffset({ offset: 0, up: true, down: true, dt: 1, compact: false }) === 0 &&
    superFlyCruiseAlt({ dist: 3000, compact: false, arrivalY: 0, currentY: 108, offset: 60, obstacleTop: 0 }) >
      superFlyCruiseAlt({ dist: 3000, compact: false, arrivalY: 0, currentY: 108, offset: 0, obstacleTop: 0 }) &&
    superFlyCruiseAlt({ dist: 3000, compact: false, arrivalY: 0, currentY: 108, offset: -48, obstacleTop: 190 }) >= 205 &&
    superFlyCruiseAlt({ dist: 3000, compact: false, arrivalY: 0, currentY: 108, offset: -48, obstacleTop: 0 }) >= 42 &&
    superFlyCruiseAlt({ dist: 40, compact: false, arrivalY: 0, currentY: 60, offset: 150, obstacleTop: 0 }) < 45 &&
    game.includes("superFlyAltitudeOffset({") &&
    game.includes("trip.altOffset"));
  let stallT = 0, escaped = false;
  for (let i = 0; i < 180 && !escaped; i++) {
    const step = superFlyStallStep({ stallT, speed: 0.5, pace: 68, dist: 900, dt: 1 / 60 });
    stallT = step.stallT; escaped = step.escape;
  }
  let hoverT = 0, hoverEscaped = false;
  for (let i = 0; i < 600; i++) {
    const step = superFlyStallStep({ stallT: hoverT, speed: 0.5, pace: 6, dist: 900, dt: 1 / 60 });
    hoverT = step.stallT; hoverEscaped = hoverEscaped || step.escape;
  }
  const climber = { x: 300, z: 600, y: 100, vx: 0, vz: 0, vy: 0, grounded: false };
  for (let i = 0; i < 60; i++) {
    stepFreeFly(climber, {
      desiredVx: 0, desiredVz: 0, vertical: 1, fast: false,
      compact: false, surfaceY: 0, landing: false,
      speedCap: 68, climbCap: 34, descentCap: 30,
    }, 1 / 60);
  }
  check("corner stall escapes; loading hover and ordinary climb do not",
    escaped && !hoverEscaped && hoverT === 0 &&
    climber.y > 112 && climber.vy > 20 &&
    game.includes("superFlyStallStep({") &&
    game.includes("trip.escapeT = 2.4") &&
    game.includes("buildingAt(") &&
    !game.includes("s.y + 22"));
  // Shoes: a tapered footprint sole and crossed lace cords, never
  // the flat board slab and rungs (2026-12-23).
  const character = readFileSync(
    new URL("../client/src/characterModel.ts", import.meta.url), "utf8");
  check("trainer soles are footprints and laces are crossed cords",
    character.includes("trainerSoleGeometry") &&
    character.includes("Footprint width by row") &&
    !character.includes("0.094, 0.03, 0.24") &&
    character.includes("CylinderGeometry(0.0027, 0.0027, 0.042, 3, 1, true)") &&
    character.includes("side * 0.128") &&
    !character.includes("side * 0.11;") &&
    app.includes("GPS flies you to the place at super speed") &&
    app.includes("Jump teleports, as always") &&
    app.includes('flyingNow && goMode === "own"') &&
    app.includes('travelTo(hit, "gps")') &&
    game.includes('via === "gps"') &&
    game.includes("Corridor score") &&
    game.includes("aerialStreaming()") &&
    game.includes("aerialTiles.has(tileKey(pt.tx, pt.tz))"));
  check("no PAUSE on terminal setback screens",
    (app.match(/\{!hud\?\.setback && \(/g) ?? []).length >= 2 &&
    app.includes("if (hud?.setback) return;") &&
    app.includes("if (hud?.setback && pauseOpen) setPauseOpen(false)"));
}

// ---- audit round 3 (2026-12-18) --------------------------------------
{
  const w = (name: string, m2: number) => waterClass({ kind: "water", name, sub: null }, m2, false);
  check("a small pool named for a river is a pool, not the river",
    w("Riverbank State Park Pool", 900) === "inland" && w("Riverside Reflecting Pool", 600) === "inland");
  check("a fountain whose name starts with 'Bay' is not the bay",
    w("Bayard Fountain", 40) === "inland");
  check("a small 'Soundview' basin is not Long Island Sound",
    w("Soundview Basin", 3000) === "inland");
  check("the real rivers, bays and sounds are still open water",
    waterClass({ kind: "water", name: "Harlem River", sub: null }, 9e6, true) === "open" &&
    waterClass({ kind: "water", name: "Flushing Bay", sub: null }, 9e6, true) === "open" &&
    waterClass({ kind: "water", name: "Long Island Sound", sub: null }, 9e6, true) === "open" &&
    waterClass({ kind: "water", name: "Arthur Kill", sub: null }, 9e6, true) === "open" &&
    waterClass({ kind: "water", name: "Gowanus Canal", sub: null }, 9e5, true) === "open");

  const plane = { x: 0, z: 0, y: 400, heading: 0, speed: 40, vy: 0, bank: 0 };
  stepFlight(plane, { bank: 0, climb: 0, throttle: 0 }, Number.NaN, () => ({ floor: 205, zone: null }));
  check("a NaN frame time does not poison the plane",
    [plane.x, plane.y, plane.z, plane.heading, plane.speed].every(Number.isFinite));
  const jumper = { x: 0, z: 0, y: 500, vx: 0, vz: 0, vy: 0, heading: 0, phase: "freefall" as const, t: 0, canopyT: 0 };
  for (let i = 0; i < 3000; i++) stepParachute(jumper, null, 1 / 60, Number.NaN);
  check("a non-finite ground height still opens the canopy above the ground",
    (jumper as { phase: string }).phase === "canopy" && jumper.y > -50);
  const nanDt = { ...jumper, phase: "freefall" as const, y: 500, vy: 0, t: 0, canopyT: 0 };
  stepParachute(nanDt, null, Number.NaN, 0);
  check("a NaN frame time does not poison the jumper", [nanDt.x, nanDt.y, nanDt.vy].every(Number.isFinite));

  // Bank sense, in geography rather than heading arithmetic (the sign
  // was read backwards): heading is atan2(dx, dz) with z south,
  // so facing south a right turn is toward the west and the heading
  // number FALLS. Inverting the mapping on the audit's say-so would
  // have reversed controls the player has flown.
  const fly = (bank: number) => {
    const f = { x: 0, z: 0, y: 600, heading: 0, speed: 45, vy: 0, bank: 0 };
    for (let i = 0; i < 120; i++) stepFlight(f, { bank, climb: 0, throttle: 0 }, 0.05, () => ({ floor: 205, zone: null }));
    return f;
  };
  const right = fly(1), left = fly(-1);
  check("right stick facing south turns west, left turns east",
    right.x < -40 && right.heading < -0.3 && left.x > 40 && left.heading > 0.3);

  const obstacles = Array.from({ length: 80 }, (_, i) => ({
    x: (i * 173) % 2400 - 1200, z: (i * 389) % 2400 - 1200, height: 30 + (i * 37) % 300,
  }));
  check("the allocation-free flight floor is the old floor exactly",
    [[0, 0], [400, -700], [-900, 300]].every(([x, z]) => {
      const a = safeFloorAt(x as number, z as number, obstacles);
      const b = safeFloor(x as number, z as number, obstacles
        .map((q) => ({ dist: Math.hypot(q.x - (x as number), q.z - (z as number)), height: q.height }))
        .filter((q) => q.dist < 1300));
      return a.floor === b.floor;
    }));

  check("a non-adjacent endpoint on an edge is a bad roof outline",
    ringSelfIntersects([[0,0],[20,0],[20,20],[10,20],[10,0],[0,20]]));
  check("a collinear overlap is a bad roof outline",
    ringSelfIntersects([[0,0],[20,0],[20,10],[15,10],[15,0],[5,0],[5,10],[0,10]]));
  check("a real notched footprint keeps its roof",
    !ringSelfIntersects([[0,0],[20,0],[20,10],[10,10],[10,20],[0,20]]));

  const { tileAnswerCache, dropTileAnswer, tileAnswerKey } = await import("../server/src/tileAnswers");
  tileAnswerCache.set(tileAnswerKey(2, -1), { at: Date.now(), gz: new Uint8Array(1) });
  dropTileAnswer(2, -1);
  check("replacing a tile drops its cached gzip answer", !tileAnswerCache.has(tileAnswerKey(2, -1)));

  // The OSRM lane's shape: a burst of distinct keys is capped, identical keys share one call.
  const lane = createSerialCache<number>({ spacingMs: 1, ttlMs: 1000, maxPending: 6, maxEntries: 60 });
  let upstream = 0;
  const burst = await Promise.allSettled(Array.from({ length: 12 }, (_, i) =>
    lane(`route-${i}`, async () => { upstream++; return i; })));
  check("a burst of distinct quotes is capped instead of queueing without limit",
    burst.filter((r) => r.status === "rejected").length === 6 && upstream === 6);
  upstream = 0;
  await Promise.all(Array.from({ length: 5 }, () => lane("same-route", async () => { upstream++; return 1; })));
  check("identical concurrent quotes share one upstream call", upstream === 1);

  const goodRoute = {
    distance: 2400, duration: 600,
    geometry: { coordinates: [[-73.99, 40.75], [-73.98, 40.76], [-73.97, 40.77]] },
    legs: [{ steps: [{ distance: 2400, name: "Broadway", maneuver: { type: "depart" } }] }],
  };
  check("a malformed OSRM route never enters the cache, a good one beside it stands",
    validOsrmRoutes({ code: "Ok", routes: [{ distance: 1, duration: 1 }, goodRoute], waypoints: [{ distance: 4 }, { distance: 9 }] })?.routes.length === 1 &&
    validOsrmRoutes({ code: "Ok", routes: [{ ...goodRoute, legs: [] }] }) === null &&
    validOsrmRoutes({ code: "Ok", routes: [{ ...goodRoute, distance: Number.NaN }] }) === null &&
    validOsrmRoutes({ code: "Ok", routes: [{ ...goodRoute, geometry: { coordinates: [[-73.99, 40.75], [null, 40.76]] } }] }) === null &&
    validOsrmRoutes({ code: "NoRoute", routes: [goodRoute] }) === null);

  check("building cache keys cannot collide across a hint boundary",
    buildingCacheKey(0, 0, { address: "a:b", name: "c" }) !==
    buildingCacheKey(0, 0, { address: "a", name: "b:c" }));
  check("heights that pick different HPD floors pick different keys",
    buildingCacheKey(0, 0, { height: 32.5 }) !== buildingCacheKey(0, 0, { height: 32.6 }));

  check("the feed coverage envelope reaches a cell corner",
    CELL_COVERAGE.corner >= Math.hypot(CELL_COVERAGE.axis, CELL_COVERAGE.axis) &&
    CELL_COVERAGE.axis === 300);

  // One wrong-typed record costs its row, never the whole city.
  const citySchema = z.object({
    weather: z.object({ temperature: z.number() }).nullable(),
    docks: z.array(z.object({ name: z.string(), bikes: z.number() })),
    nearby: z.object({
      rats: z.object({ active: z.number() }).nullable(),
      markets: z.array(z.object({ name: z.string() })),
    }),
    season: z.string(),
  });
  const rescued = citySchema.parse(rescueSections(
    citySchema as never,
    { weather: { temperature: 41 },
      docks: [{ name: "A", bikes: 3 }, { name: null, bikes: "many" }, { name: "B", bikes: 1 }],
      nearby: { rats: { active: "lots" }, markets: [{ name: "Greenmarket" }, { name: 7 }] },
      season: "winter" },
    { season: "" }));
  check("a malformed feed record drops its row and keeps the healthy city",
    rescued.weather?.temperature === 41 && rescued.docks.length === 2 &&
    rescued.nearby.rats === null && rescued.nearby.markets.length === 1 &&
    rescued.season === "winter");
  check("aerial massing counts against a combined mobile ceiling",
    aerialFitsBudget(2350, 0, 2940, 2350) &&        // one dense massing beside a full phone budget
    !aerialFitsBudget(2350, 2940 * 0.12, 2940, 2350) && // a second dense one waits
    !aerialFitsBudget(2940, 0, 1200, 2350) &&       // overran ground gets no scenery
    aerialFitsBudget(900, 0, 1200, 2350));
}

// ---- audit round 4 (2026-12-18) --------------------------------------
// rescueSections schema-shaped fallback, and stub-fetch integration
// for the network orchestration (ensureTile, rideQuote): answering
// slowly, answering garbage, answering 500.
{
  // A schema shaped like the live city: nullable sections, lists, and
  // a required nearby whose own sections are nullable or lists.
  const city4 = z.object({
    fetchedAt: z.string(),
    weather: z.object({
      description: z.string(), temperature: z.number().nullable(),
      alerts: z.array(z.string()),
    }).nullable(),
    tide: z.object({ feet: z.number() }).nullable(),
    citibike: z.array(z.object({ name: z.string(), bikes: z.number() })),
    citibikeAsOf: z.string().nullable(),
    nearby: z.object({
      rats: z.object({ active: z.number() }).nullable(),
      markets: z.array(z.object({ name: z.string() })),
      meters: z.object({ count: z.number() }).nullable(),
    }),
    holiday: z.string().nullable(),
    season: z.string(),
  });
  const fallbacks4 = { fetchedAt: "2026-12-18T00:00:00.000Z", season: "winter" };
  const valid4 = {
    fetchedAt: "2026-12-18T01:00:00.000Z",
    weather: { description: "clear", temperature: 41, alerts: [] as string[] },
    tide: { feet: 3.2 },
    citibike: [{ name: "A", bikes: 3 }],
    citibikeAsOf: "2026-12-18T01:00:00.000Z",
    nearby: { rats: { active: 2 }, markets: [{ name: "Greenmarket" }], meters: { count: 9 } },
    holiday: null as string | null,
    season: "winter",
  };
  const rescue4 = (data: unknown) =>
    city4.parse(rescueSections(city4 as never, data, fallbacks4));

  check("a valid live city is returned unchanged",
    equal(rescue4(valid4), valid4));
  const arrayed = rescue4({ ...valid4, weather: [1, 2], tide: [1], citibikeAsOf: ["x"], holiday: [] });
  check("an array into a nullable field absents the section, never the city",
    arrayed.weather === null && arrayed.tide === null &&
    arrayed.citibikeAsOf === null && arrayed.holiday === null &&
    arrayed.citibike.length === 1 && arrayed.nearby.rats?.active === 2);
  const noNearby = rescue4({ ...valid4, nearby: undefined });
  const garbageNearby = rescue4({ ...valid4, nearby: "nope" });
  const arrayNearby = rescue4({ ...valid4, nearby: [1, 2] });
  const emptyNearby = { rats: null, markets: [], meters: null };
  check("a missing or garbage required nearby is rebuilt from empty sections",
    equal(noNearby.nearby, emptyNearby) && equal(garbageNearby.nearby, emptyNearby) &&
    equal(arrayNearby.nearby, emptyNearby) && noNearby.weather?.temperature === 41);
  const rowDropped = rescue4({
    ...valid4,
    citibike: [{ name: "A", bikes: 3 }, { name: null, bikes: "many" }, "junk"],
    nearby: { rats: [7], markets: [{ name: "Greenmarket" }, { name: 7 }], meters: "many" },
  });
  check("wrong-typed rows drop and wrong-typed sections absent, healthy rows stand",
    rowDropped.citibike.length === 1 && rowDropped.nearby.rats === null &&
    rowDropped.nearby.markets.length === 1 && rowDropped.nearby.meters === null);
  const partialWeather = rescue4({
    ...valid4,
    weather: { description: "clear", temperature: "hot", alerts: ["wind", 7] },
  });
  check("a partly bad nullable section keeps its good fields",
    partialWeather.weather?.description === "clear" &&
    partialWeather.weather?.temperature === null &&
    equal(partialWeather.weather?.alerts, ["wind"]));
  // Deterministic fuzz: every field corrupted with every
  // garbage shape, one at a time and all at once, must still parse.
  const garbage: unknown[] = [null, 7, "x", [1, 2], { bad: 1 }, true, Number.NaN, undefined];
  let fuzzOk = true;
  for (const key of Object.keys(valid4)) {
    for (const bad of garbage) {
      try { rescue4({ ...valid4, [key]: bad }); } catch { fuzzOk = false; }
    }
  }
  for (const key of Object.keys(valid4.nearby)) {
    for (const bad of garbage) {
      try { rescue4({ ...valid4, nearby: { ...valid4.nearby, [key]: bad } }); }
      catch { fuzzOk = false; }
    }
  }
  for (const bad of garbage) {
    try { rescue4(bad); } catch { fuzzOk = false; }
    try {
      rescue4(Object.fromEntries(Object.keys(valid4).map((k) => [k, bad])));
    } catch { fuzzOk = false; }
  }
  check("no corrupted live-city payload can fail the whole response", fuzzOk);

  // --- rideQuote against a stub OSRM ----------------------------------
  const goodOsrm = {
    code: "Ok",
    waypoints: [{ distance: 4 }, { distance: 9 }],
    routes: [{
      distance: 2400, duration: 600,
      geometry: { coordinates: [[-73.9855, 40.758], [-73.98, 40.756], [-73.975, 40.754], [-73.97, 40.752]] },
      legs: [{ steps: [
        { distance: 2300, name: "Broadway", maneuver: { type: "depart" } },
        { distance: 100, name: "", maneuver: { type: "arrive" } },
      ] }],
    }],
  };
  const jsonResponse = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  type Stub = (url: string, init?: { signal?: AbortSignal }) => Promise<Response>;
  const rideFrom = { x: 0, z: 0 }, rideTo = { x: 1500, z: 500 };

  { // Slow but answering; identical concurrent quotes share one call.
    let calls = 0;
    const slow: Stub = async () => { calls++; await sleep(40); return jsonResponse(goodOsrm); };
    const quote = createRideQuoter({ fetchFn: slow as never, spacingMs: 0 });
    const [a, b] = await Promise.all([
      quote("taxi", rideFrom, rideTo), quote("taxi", rideFrom, rideTo)]);
    check("a slow OSRM still quotes, and identical quotes share one upstream call",
      a.options.length >= 1 && a.note === null && (a.options[0]?.fare?.total ?? 0) > 0 &&
      b.options.length >= 1 && calls === 1);
    const cached = await quote("taxi", rideFrom, rideTo);
    check("a good route is served from the lane cache", cached.options.length >= 1 && calls === 1);
  }
  { // Garbage, then good on the same lane and route: nothing poisoned.
    let calls = 0;
    const stub: Stub = async () => {
      calls++;
      return calls === 1
        ? new Response("{{{ not json", { status: 200 })
        : jsonResponse(goodOsrm);
    };
    const quote = createRideQuoter({ fetchFn: stub as never, spacingMs: 0 });
    const bad = await quote("taxi", rideFrom, rideTo);
    const good = await quote("taxi", rideFrom, rideTo);
    check("garbage from OSRM is an honest no-route and never enters the cache",
      bad.options.length === 0 && /did not answer/.test(bad.note ?? "") &&
      good.options.length >= 1 && calls === 2);
  }
  { // Malformed shape (valid JSON, unusable route), then 500, then good.
    let calls = 0;
    const stub: Stub = async () => {
      calls++;
      if (calls === 1) return jsonResponse({ code: "Ok", routes: [{ distance: "far" }] });
      if (calls === 2) return jsonResponse({ error: "boom" }, 500);
      return jsonResponse(goodOsrm);
    };
    const quote = createRideQuoter({ fetchFn: stub as never, spacingMs: 0 });
    const malformed = await quote("rideshare", rideFrom, rideTo);
    const fiveHundred = await quote("rideshare", rideFrom, rideTo);
    const good = await quote("rideshare", rideFrom, rideTo);
    check("a malformed route and a 500 both fail honestly and cache nothing",
      malformed.options.length === 0 && fiveHundred.options.length === 0 &&
      good.options.length >= 1 && calls === 3);
  }
  { // Hung upstream: the deadline answers, and the lane recovers.
    let hang = true;
    const stub: Stub = (_url, init) => hang
      ? new Promise<Response>((_resolve, reject) =>
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))))
      : Promise.resolve(jsonResponse(goodOsrm));
    const quote = createRideQuoter({ fetchFn: stub as never, spacingMs: 0, timeoutMs: 50 });
    const started = Date.now();
    const timedOut = await quote("own", rideFrom, rideTo);
    hang = false;
    const recovered = await quote("own", rideFrom, rideTo);
    check("a hung OSRM hits the deadline and the lane recovers after it",
      timedOut.options.length === 0 && Date.now() - started < 3000 &&
      recovered.options.length >= 1);
  }

  // --- ensureTile against stub upstreams ------------------------------
  const MPLAT = 111_320, MPLON = 111_320 * Math.cos((40.758 * Math.PI) / 180);
  const latLon = (x: number, z: number) => ({
    lat: 40.758 - z / MPLAT, lon: -73.9855 + x / MPLON,
  });
  // One building and one road at a tile's centre, in OSM API shape.
  const osmFixture = (tx: number, tz: number) => {
    const cx = -300 + tx * 600 + 300, cz = -300 + tz * 600 + 300;
    const corners = [[-20, -15], [20, -15], [20, 15], [-20, 15], [-20, -15]]
      .map(([dx, dz], i) => ({ type: "node", id: i + 1, ...latLon(cx + (dx ?? 0), cz + (dz ?? 0)) }));
    return { elements: [
      ...corners,
      { type: "way", id: 10, nodes: [1, 2, 3, 4, 5],
        tags: { building: "yes", name: "Test House", "building:levels": "4" } },
      { type: "node", id: 20, ...latLon(cx - 200, cz + 60) },
      { type: "node", id: 21, ...latLon(cx + 200, cz + 60) },
      { type: "way", id: 22, nodes: [20, 21],
        tags: { highway: "residential", name: "Test Street" } },
    ] };
  };
  const overpassFixture = (tx: number, tz: number) => {
    const cx = -300 + tx * 600 + 300, cz = -300 + tz * 600 + 300;
    const ring = [[-20, -15], [20, -15], [20, 15], [-20, 15], [-20, -15]]
      .map(([dx, dz]) => latLon(cx + (dx ?? 0), cz + (dz ?? 0)));
    return { osm3s: { timestamp_osm_base: "2026-12-18T00:00:00Z" }, elements: [
      { type: "way", id: 10, geometry: ring,
        tags: { building: "yes", name: "Test House", "building:levels": "4" } },
    ] };
  };
  interface SavedRow { areaId: string; payload: string; source: string;
    osmTimestamp: string | null; fetchedAt: Date }
  const fakeCtx = (stored?: SavedRow) => {
    const saved: SavedRow[] = [];
    const db = {
      select: () => ({ from: () => ({ where: async () => (stored ? [stored] : []) }) }),
      insert: () => ({ values: (row: SavedRow) => ({
        onConflictDoUpdate: async () => { saved.push(row); },
      }) }),
    };
    return { ctx: { db: () => db } as never, saved };
  };
  const hostOf = (url: string) => new URL(url).hostname;
  const tileDeps = (fetchFn: Stub) =>
    ({ fetchFn: fetchFn as never, retryDelayMs: 1, deadlineMs: 5000 });

  { // Slow but answering: one pull, shared by concurrent callers, saved.
    const counts = { osm: 0, pluto: 0, overpass: 0 };
    const slow: Stub = async (url) => {
      await sleep(40);
      const host = hostOf(url);
      if (host === "api.openstreetmap.org") { counts.osm++; return jsonResponse(osmFixture(3, 3)); }
      if (host === "data.cityofnewyork.us") { counts.pluto++; return jsonResponse([]); }
      if (host.includes("overpass")) { counts.overpass++; return jsonResponse(overpassFixture(3, 3)); }
      return jsonResponse({});
    };
    const { ctx, saved } = fakeCtx();
    const [a, b] = await Promise.all([
      ensureTile(ctx, 3, 3, tileDeps(slow)), ensureTile(ctx, 3, 3, tileDeps(slow))]);
    const payload = JSON.parse(a?.payload ?? "{}") as { buildings?: unknown[] };
    check("a slow tile pull is shared by concurrent callers and saved once",
      a?.source === "osm-api" && b?.payload === a?.payload &&
      (payload.buildings?.length ?? 0) >= 1 && saved.length === 1 &&
      counts.osm === 1 && counts.overpass === 0);
    // The saved tile at the current recipe serves with no upstream call.
    let calls = 0;
    const counting: Stub = async () => { calls++; return jsonResponse({}, 500); };
    const again = fakeCtx(saved[0]);
    const served = await ensureTile(again.ctx, 3, 3, tileDeps(counting));
    check("a current stored tile serves without touching the network",
      served?.payload === a?.payload && calls === 0 && again.saved.length === 0);
  }
  { // Garbage from both map sources: reject, save nothing.
    const counts = { osm: 0, overpass: 0 };
    const garbageStub: Stub = async (url) => {
      const host = hostOf(url);
      if (host === "api.openstreetmap.org") { counts.osm++; return jsonResponse({ hello: "world" }); }
      if (host.includes("overpass")) { counts.overpass++; return jsonResponse({ elements: "nope" }); }
      if (host === "data.cityofnewyork.us") return jsonResponse([]);
      return jsonResponse({});
    };
    const { ctx, saved } = fakeCtx();
    let rejected = false;
    try { await ensureTile(ctx, 4, 3, tileDeps(garbageStub)); } catch { rejected = true; }
    check("garbage map answers reject after the retry and Overpass, saving no hole",
      rejected && saved.length === 0 && counts.osm === 2 && counts.overpass === 1);
  }
  { // OSM 500s, Overpass answers: the fallback tile stands.
    const stub: Stub = async (url) => {
      const host = hostOf(url);
      if (host === "api.openstreetmap.org") return jsonResponse({ error: "boom" }, 500);
      if (host.includes("overpass")) return jsonResponse(overpassFixture(5, 3));
      if (host === "data.cityofnewyork.us") return jsonResponse([]);
      return jsonResponse({});
    };
    const { ctx, saved } = fakeCtx();
    const tile = await ensureTile(ctx, 5, 3, tileDeps(stub));
    check("an OSM 500 falls back to Overpass and saves that tile",
      tile?.source === "overpass" && saved.length === 1 &&
      tile?.osmTimestamp === "2026-12-18T00:00:00Z");
  }
  { // Everything 500s with a stale stored tile: stored serves, and the
    // failure is remembered instead of re-pulled on the next approach.
    let calls = 0;
    const stub: Stub = async () => { calls++; return jsonResponse({ error: "boom" }, 500); };
    const stale: SavedRow = {
      areaId: "tile:6,3", payload: "{\"v\":1,\"old\":true}", source: "osm-api",
      osmTimestamp: null, fetchedAt: new Date(Date.now() - 86_400_000),
    };
    const { ctx, saved } = fakeCtx(stale);
    const served = await ensureTile(ctx, 6, 3, tileDeps(stub));
    const callsAfterFirst = calls;
    const servedAgain = await ensureTile(ctx, 6, 3, tileDeps(stub));
    check("a failed re-pull serves the stored tile and does not stampede the outage",
      served?.payload === stale.payload && servedAgain?.payload === stale.payload &&
      saved.length === 0 && callsAfterFirst > 0 && calls === callsAfterFirst);
  }
  { // Everything 500s with nothing stored: reject, save nothing.
    const stub: Stub = async () => jsonResponse({ error: "boom" }, 500);
    const { ctx, saved } = fakeCtx();
    let rejected = false;
    try { await ensureTile(ctx, 7, 3, tileDeps(stub)); } catch { rejected = true; }
    check("a first pull into a total outage rejects and saves nothing",
      rejected && saved.length === 0);
  }
  { // PLUTO garbage degrades the tile; the OSM city still stands, saved
    // already stale so the rotation re-pulls it first.
    const stub: Stub = async (url) => {
      const host = hostOf(url);
      if (host === "api.openstreetmap.org") return jsonResponse(osmFixture(8, 3));
      if (host === "data.cityofnewyork.us") return jsonResponse({ not: "an array" });
      return jsonResponse({});
    };
    const { ctx, saved } = fakeCtx();
    const tile = await ensureTile(ctx, 8, 3, tileDeps(stub));
    check("a garbage PLUTO answer degrades the tile instead of blocking it",
      tile?.source === "osm-api" && saved.length === 1 &&
      Date.now() - (saved[0]?.fetchedAt.getTime() ?? 0) > 20 * 3_600_000);
  }
  { // Hung upstreams: the pull deadline answers, nothing is saved.
    const hang: Stub = (_url, init) => new Promise<Response>((_resolve, reject) =>
      init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
    const { ctx, saved } = fakeCtx();
    const started = Date.now();
    let rejected = false;
    try {
      await ensureTile(ctx, 9, 3,
        { fetchFn: hang as never, retryDelayMs: 1, deadlineMs: 60 });
    } catch { rejected = true; }
    check("a hung tile pull hits its deadline instead of holding the slot",
      rejected && saved.length === 0 && Date.now() - started < 3000);
  }
}

{
  const finite = (o: object) => Object.values(o).every(Number.isFinite);
  check("flight view budget stays finite for a NaN altitude, load radius or zoom (a NaN far plane blanks the canvas)",
    finite(flightViewBudget(Number.NaN, 600, 12)) && finite(flightViewBudget(600, Number.NaN, 12)) &&
    finite(flightViewBudget(600, 300, Number.NaN)));
  check("flight view budget is unchanged for normal inputs",
    finite(flightViewBudget(600, 300, 12)) && flightViewBudget(600, 0, 12).far >= 1250);
  check("queue patience is finite for a NaN speed multiplier",
    Number.isFinite(queuePatienceS("taxi", Number.NaN)) && queuePatienceS("taxi", 4) < queuePatienceS("taxi", 1));
}

{
  const route = {
    distance: 2400, duration: 600,
    geometry: { coordinates: [[-73.99, 40.75], [-73.98, 40.76]] },
    legs: [{ steps: [{ distance: 2400, name: "Broadway", ref: "US 9", maneuver: { type: "depart", modifier: "left" } }] }],
  };
  const ok = (over: object) => validOsrmRoutes({ code: "Ok", routes: [route], waypoints: [{ distance: 4 }, { distance: 9 }], ...over });
  check("OSRM step text must be text before anything trims it",
    ok({}) !== null &&
    validOsrmRoutes({ code: "Ok", routes: [{ ...route, legs: [{ steps: [{ distance: 1, name: 7, maneuver: { type: "depart" } }] }] }], waypoints: [{ distance: 1 }, { distance: 1 }] }) === null &&
    validOsrmRoutes({ code: "Ok", routes: [{ ...route, legs: [{ steps: [{ distance: 1, ref: { x: 1 }, maneuver: { type: "depart" } }] }] }], waypoints: [{ distance: 1 }, { distance: 1 }] }) === null &&
    validOsrmRoutes({ code: "Ok", routes: [{ ...route, legs: [{ steps: [{ distance: 1, maneuver: { type: "depart", modifier: 3 } }] }] }], waypoints: [{ distance: 1 }, { distance: 1 }] }) === null);
  check("OSRM snaps are one finite nonnegative distance per waypoint asked",
    ok({ waypoints: undefined }) === null &&
    ok({ waypoints: [{ distance: 4 }] }) === null &&
    ok({ waypoints: [{ distance: 4 }, { distance: 9 }, { distance: 1 }] }) === null &&
    ok({ waypoints: [{ distance: Number.NaN }, { distance: 9 }] }) === null &&
    ok({ waypoints: [{ distance: -1 }, { distance: 9 }] }) === null &&
    validOsrmRoutes({ code: "Ok", routes: [route], waypoints: [{ distance: 1 }, { distance: 2 }, { distance: 3 }] }, 3) !== null);
  // Queue wait is charged against the deadline: the second request
  // waits behind a slow first one and fails on its own clock without
  // ever reaching the upstream.
  let upstream = 0;
  const osrm = createOsrm({
    timeoutMs: 120, spacingMs: 0,
    fetchFn: (async () => {
      upstream++;
      await sleep(200);
      return { ok: true, json: async () => ({ code: "Ok", routes: [route], waypoints: [{ distance: 1 }, { distance: 2 }] }) };
    }) as never,
  });
  const first = osrm({ lat: 40.75, lon: -73.99 }, { lat: 40.76, lon: -73.98 }).catch(() => null);
  const second = osrm({ lat: 40.80, lon: -73.95 }, { lat: 40.81, lon: -73.94 }).catch(() => null);
  check("OSRM deadline includes queue wait", (await second) === null && upstream === 1);
  await first;
}
{
  // A stale fetch cannot refill the compressed-answer cache after a
  // refresh retired its generation.
  clearTileAnswers();
  const gen = tileAnswerGeneration(3, -2);
  dropTileAnswer(3, -2);
  check("a retired tile-answer generation cannot repopulate the cache",
    cacheTileAnswer(3, -2, new Uint8Array([1]), gen) === false &&
    !tileAnswerCache.has("3,-2") &&
    cacheTileAnswer(3, -2, new Uint8Array([2]), tileAnswerGeneration(3, -2)) === true &&
    tileAnswerCache.has("3,-2"));
  clearTileAnswers();
}
{
  const schema = (Actions.refreshWorld as { request: { safeParse: (v: unknown) => { success: boolean } } }).request;
  check("a lone refresh coordinate is a validation error, never a full refresh",
    !schema.safeParse({ tx: 1 }).success && !schema.safeParse({ tz: 1 }).success &&
    schema.safeParse({}).success && schema.safeParse({ tx: 1, tz: 2 }).success);
  // Standalone shape (Render/Fly): a centre-less player refreshWorld
  // is refused once any tile is stored — the scheduler owns the
  // full-city rotation — so no load-screen call may omit the centre.
  // The Render home-screen 500 of 2026-12-26 was exactly that call,
  // taken only when the spawn tile was missing (Fly's was stored).
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const mutateCalls = [...app.matchAll(/refresh\.mutate\(\{[^}]*\}\)/g)].map((m) => m[0]);
  check("every player refresh names its neighborhood, load screen included",
    mutateCalls.length >= 3 &&
    mutateCalls.every((call) => /tx:|SPAWN_TILE/.test(call)) &&
    schema.safeParse({ force: false, tx: 0, tz: 0 }).success &&
    app.includes("const SPAWN_TILE = { tx: 0, tz: 0 }"));
}

// --- Open dry rings: the chord decides, water always drops ---
{
  const core = { minX: 0, maxX: 600, minZ: 0, maxZ: 600 };
  check("a chord north of the core misses it",
    !segmentIntersectsRect([-900, -400], [1500, -400], core));
  check("a chord across the core cuts it",
    segmentIntersectsRect([-900, 300], [1500, 300], core));
  check("a chord ending inside the core cuts it",
    segmentIntersectsRect([-900, -400], [300, 300], core));
  check("a chord touching the core edge counts as cutting it",
    segmentIntersectsRect([-900, 0], [1500, 0], core));
  check("a chord clipping only the corner still cuts it",
    segmentIntersectsRect([-100, 500], [500, -100], core));
  check("a chord passing beside the corner misses it",
    !segmentIntersectsRect([-100, 50], [50, -100], core));
  check("an unplaceable chord fails closed",
    segmentIntersectsRect([Number.NaN, 0], [1500, 300], core));
  // A big park relation through its middle: the ring runs around the
  // tile and its missing far boundary leaves both endpoints beyond
  // the core on the same side, so the invented chord stays outside.
  const midPark: [number, number][] = [
    [-900, -400], [-900, 1500], [1500, 1500], [1500, -400],
  ];
  check("an open park ring whose chord misses the core keeps its ground",
    openDryRingKeepsCore("park", true, midPark, core));
  check("an open park ring whose chord cuts the core still drops",
    !openDryRingKeepsCore("park", true,
      [[-900, 300], [-900, 1500], [1500, 1500], [1500, 300]], core));
  check("open water drops even when its chord misses the core",
    !openDryRingKeepsCore("water", true, midPark, core));
  check("a closed ring never takes the open-ring path",
    !openDryRingKeepsCore("park", false, midPark, core));
  check("an unclassified open ring keeps nothing",
    !openDryRingKeepsCore(null, true, midPark, core));
}

// --- Sanitation cells and nearest-first point lists ---
{
  check("sanitation answers at the centre of its 25 m cell",
    equal(sanitationCell(13, -13), { x: 25, z: -25 }) &&
    equal(sanitationCell(12, -12), { x: 0, z: 0 }) &&
    equal(sanitationCell(Number.NaN, Infinity), { x: 0, z: 0 }));
  const points = [
    { x: 300, z: 0, id: "far" }, { x: 30, z: 40, id: "near" },
    { x: Number.NaN, z: 0, id: "broken" }, { x: -120, z: 0, id: "mid" },
  ];
  const ordered = nearestFirst(points, 0, 0, 3);
  check("point lists slice nearest-first, broken points last",
    equal(ordered.map((p) => p.id), ["near", "mid", "far"]) &&
    points[0]?.id === "far");
  const liveSchema = (Actions.getLiveCity as { request: { safeParse: (v: unknown) => { success: boolean } } }).request;
  check("a lone sanitation coordinate is a validation error",
    !liveSchema.safeParse({ x: 0, z: 0, sx: 25 }).success &&
    !liveSchema.safeParse({ x: 0, z: 0, sz: 25 }).success &&
    liveSchema.safeParse({ x: 0, z: 0 }).success &&
    liveSchema.safeParse({ x: 0, z: 0, sx: 25, sz: -25 }).success);
}

// --- A global clear retires every in-flight tile answer ---
{
  const gz = new Uint8Array(4);
  const beforeClear = tileAnswerGeneration(41, 41); // never dropped
  clearTileAnswers();
  check("a global clear retires an in-flight fetch of a tile that was never dropped",
    cacheTileAnswer(41, 41, gz, beforeClear) === false &&
    !tileAnswerCache.has(tileAnswerKey(41, 41)));
  check("an answer begun after the clear is cached",
    cacheTileAnswer(41, 41, gz, tileAnswerGeneration(41, 41)) === true);
  const beforeDrop = tileAnswerGeneration(42, 42);
  dropTileAnswer(42, 42);
  check("dropping one tile still retires only that tile's in-flight fetch",
    cacheTileAnswer(42, 42, gz, beforeDrop) === false &&
    cacheTileAnswer(41, 41, gz, tileAnswerGeneration(41, 41)) === true);
  clearTileAnswers();
}

// --- audit round 7: sanitation failure is not "no polygon" ---
{
  const { lookupSanitation } = await import("../server/src/live");
  const row = { district: "BKN01", section: "1A", schedule: "x", refuse: "MTh", recycling: "F", organics: null, bulk: null };
  let calls = 0;
  const failing = async () => { calls++; throw new Error("DSNY down"); };
  const empty = async () => { calls++; return null; };
  const found = async () => { calls++; return row as never; };
  const failed = await lookupSanitation(9001, 9001, failing);
  check("a failed DSNY lookup is reported as a failure, not as 'no polygon here'", failed.ok === false);
  calls = 0;
  const again = await lookupSanitation(9001, 9001, found);
  check("a just-failed cell is not hammered again within the retry window", again.ok === false && calls === 0);
  const none = await lookupSanitation(9101, 9101, empty);
  check("a genuine no-polygon answer is a definitive null", none.ok === true && none.value === null);
  calls = 0;
  const noneAgain = await lookupSanitation(9101, 9101, failing);
  check("and it is cached like any answer", noneAgain.ok === true && noneAgain.value === null && calls === 0);
  const hit = await lookupSanitation(9201, 9201, found);
  check("a schedule comes through untouched", hit.ok === true && hit.value?.district === "BKN01");
}

// --- 2026-12-19 playtest: cab priority, area labels, search, framing ---
{
  const { areaLabel, cabBoardDecision, landmarkFraming } = await import("../client/src/placeLabels");
  const { knownPlace } = await import("../server/src/places");
  check("F beside a waiting hailed cab boards that cab, not the nearest taxi",
    cabBoardDecision({ ridePhase: "waiting", distToRideCar: 5, driving: false }) === "board-hailed");
  check("F while the cab is arriving never takes a different car",
    cabBoardDecision({ ridePhase: "arriving", distToRideCar: 40, driving: false }) === "wait-for-hailed" &&
    cabBoardDecision({ ridePhase: "waiting", distToRideCar: 60, driving: false }) === "wait-for-hailed");
  check("F with no ride, or while driving, keeps the old meaning",
    cabBoardDecision({ ridePhase: null, distToRideCar: Infinity, driving: false }) === "nearest-car" &&
    cabBoardDecision({ ridePhase: "waiting", distToRideCar: 5, driving: true }) === "nearest-car");
  const hoods = [
    { name: "Forest Hills", x: 11946, z: 4073 },
    { name: "Financial District", x: -2004, z: 5603 },
    { name: "Midtown", x: 695, z: 591 },
  ];
  check("Flushing Meadows is not Forest Hills and Liberty is not the Financial District",
    areaLabel(11841, 1293, hoods) === "Flushing Meadows Corona Park" &&
    areaLabel(-4979, 7653, hoods) === "Liberty Island");
  check("a real neighborhood still labels, far ground does not invent one",
    areaLabel(700, 600, hoods) === "Midtown" &&
    areaLabel(30000, 30000, hoods) === "New York City");
  check("Liberty arrival stands back with a level camera",
    (landmarkFraming("liberty")?.radii[0] ?? 0) >= 140 &&
    (landmarkFraming("liberty")?.pitch ?? 1) <= 0.08);
  check("search knows Bethesda Terrace, JFK Terminal 4 and Van Cortlandt",
    knownPlace("Bethesda Terrace, Central Park")?.name === "Bethesda Terrace" &&
    knownPlace("JFK Airport Terminal 4")?.name === "JFK Airport Terminal 4" &&
    knownPlace("Van Cortlandt Park")?.name === "Van Cortlandt Park");
  check("numbered addresses still belong to the geocoder",
    knownPlace("100 Prospect Park West") === null &&
    knownPlace("30 Hudson Yards") === null);
}

// --- 2026-12-19 Hyatt void: an elevator must not dispose its return ---
{
  const { interiorChainGroups, replacedInteriorGroups } = await import("../client/src/interiorStack");
  const lobby = { group: "lobby" };
  const guestFloor = { group: "guest-floor", parent: lobby };
  const kitchen = { group: "kitchen", parent: lobby };
  check("riding a hotel elevator up disposes nothing — the lobby is the way back down",
    replacedInteriorGroups(lobby, lobby).length === 0);
  check("a kitchen stacked on its dining room likewise keeps the parent",
    replacedInteriorGroups(lobby, kitchen.parent).length === 0);
  check("entering an unrelated room replaces the whole stack, hidden parent included",
    equal(replacedInteriorGroups(guestFloor, undefined), ["guest-floor", "lobby"]));
  check("entering from the street disposes nothing",
    replacedInteriorGroups(null, undefined).length === 0);
  check("teleport/reset chain disposal reaches every hidden ancestor",
    equal(interiorChainGroups(kitchen), ["kitchen", "lobby"]));
  const loop: { group: string; parent?: unknown } = { group: "loop" };
  loop.parent = loop;
  check("a cyclic parent chain terminates instead of hanging a frame",
    equal(interiorChainGroups(loop as never), ["loop"]));
}

// --- 2026-12-19 Hyatt overlap: one owner per HUD slot, street vehicles
// --- only on the street, F takes the vehicle beside the player --------
{
  const { bottomHudSlot, interactKeyDecision, orderPickerActions, outdoorVehicleAllowed, missionArrowDeg, taxiDestinationDrivable, topHudSlot } =
    await import("../client/src/hudLayers");
  const street = {
    interior: false, transit: false, swimming: false, climbing: false,
    flying: false, parachuting: false, cyclone: false, wheel: false,
    down: false, seated: false, roof: false,
  };
  check("a vehicle beside the player on the street is reachable",
    outdoorVehicleAllowed(street));
  check("the motorcycle outside the hotel is not reachable from its guest corridor",
    !outdoorVehicleAllowed({ ...street, interior: true }) &&
    !outdoorVehicleAllowed({ ...street, transit: true }) &&
    !outdoorVehicleAllowed({ ...street, swimming: true }) &&
    !outdoorVehicleAllowed({ ...street, climbing: true }) &&
    !outdoorVehicleAllowed({ ...street, seated: true }) &&
    !outdoorVehicleAllowed({ ...street, roof: true }));
  const bottom = {
    started: true, panelOpen: false, mapOpen: false, setback: false,
    transitCard: false, nearVehicle: false, driving: false,
    engineDead: false, stuck: false, radio: false,
  };
  check("the elevator card owns the bottom slot over a vehicle pill",
    bottomHudSlot({ ...bottom, transitCard: true, nearVehicle: true }) === "transit");
  check("the radio yields to the card, a wedged car and a dead engine",
    bottomHudSlot({ ...bottom, driving: true, radio: true, transitCard: true }) === "transit" &&
    bottomHudSlot({ ...bottom, driving: true, radio: true, stuck: true }) === "stuck" &&
    bottomHudSlot({ ...bottom, driving: true, radio: true, engineDead: true }) === "engine" &&
    bottomHudSlot({ ...bottom, driving: true, radio: true }) === "radio");
  check("panels, the map and a setback clear the bottom slot entirely",
    bottomHudSlot({ ...bottom, panelOpen: true, nearVehicle: true }) === "none" &&
    bottomHudSlot({ ...bottom, mapOpen: true, driving: true, radio: true }) === "none" &&
    bottomHudSlot({ ...bottom, setback: true, transitCard: true }) === "none");
  const top = {
    gameError: false, panelOpen: false, mapOpen: false, setback: false,
    traveling: false, refreshError: false, progressError: false,
    longNotice: false, toast: false, notice: false, fare: false,
  };
  check("top notices pick one owner instead of stacking at guessed offsets",
    topHudSlot({ ...top, toast: true, notice: true, fare: true }) === "toast" &&
    topHudSlot({ ...top, notice: true, fare: true }) === "notice" &&
    topHudSlot({ ...top, fare: true }) === "fare" &&
    topHudSlot({ ...top, refreshError: true, progressError: true }) === "refreshError" &&
    topHudSlot({ ...top, panelOpen: true, toast: true }) === "none" &&
    topHudSlot({ ...top, panelOpen: true, gameError: true }) === "gameError");
  check("F beside a vehicle takes the vehicle over the building door",
    interactKeyDecision({ key: "F", driving: false, vehicleAtHand: true, hasCardAction: true }) === "toggle-car");
  check("Enter confirms the highlighted menu row, F indoors answers the room",
    interactKeyDecision({ key: "Enter", driving: false, vehicleAtHand: true, hasCardAction: true }) === "card" &&
    interactKeyDecision({ key: "F", driving: false, vehicleAtHand: false, hasCardAction: true }) === "card" &&
    interactKeyDecision({ key: "F", driving: true, vehicleAtHand: false, hasCardAction: true }) === "toggle-car");
  const ordered = orderPickerActions([
    { id: "enter-station:x" }, { id: "home-enter:y" }, { id: "vehicle" }, { id: "citibike" },
  ]).map((a) => a.id);
  check("picker order is dock, vehicle beside the player, then doors and stairs",
    equal(ordered, ["citibike", "vehicle", "enter-station:x", "home-enter:y"]));
  const kitchenFirst = orderPickerActions([
    { id: "interior:sit" }, { id: "interior:eat" }, { id: "interior:kitchen" }, { id: "interior:shift" },
  ]).map((a) => a.id);
  check("standing at the kitchen door, going into the kitchen leads the menu",
    equal(kitchenFirst, ["interior:kitchen", "interior:sit", "interior:eat", "interior:shift"]));
  check("a taxi fare never asks for a park interior, beach, bridge deck or island",
    !taxiDestinationDrivable("Bethesda Terrace") &&
    !taxiDestinationDrivable("Roosevelt Island") &&
    !taxiDestinationDrivable("Prospect Park") &&
    !taxiDestinationDrivable("Brooklyn Bridge") &&
    !taxiDestinationDrivable("Rockaway Beach, Queens") &&
    !taxiDestinationDrivable("Statue of Liberty") &&
    taxiDestinationDrivable("Apollo Theater") &&
    taxiDestinationDrivable("Grand Central Terminal") &&
    taxiDestinationDrivable("Astoria, Queens") &&
    taxiDestinationDrivable("City Island"));
  // Camera yaw pi looks along +z: ahead is 0, screen-right (-x) is
  // +90, behind is 180.
  check("the mission arrow points ahead, right and behind correctly",
    Math.abs(missionArrowDeg(Math.PI, 0, 10)) < 0.01 &&
    Math.abs(missionArrowDeg(Math.PI, -10, 0) - 90) < 0.01 &&
    Math.abs(Math.abs(missionArrowDeg(Math.PI, 0, -10)) - 180) < 0.01 &&
    Math.abs(missionArrowDeg(0, 0, -10)) < 0.01);
}

// --- 2026-12-20 Priya and Rocky: name, pronouns and model agree ------
{
  const { FIRST_NAMES, buildFor, hairStyleFor, presentationForName, pronounsFor, scaleFor } =
    await import("../client/src/people");
  check("Priya is a woman and Marcus is a man, by the name table",
    presentationForName("Priya") === "woman" && presentationForName("Marcus") === "man" &&
    pronounsFor("woman").subject === "she" && pronounsFor("man").subject === "he");
  const rolls = [0, 0.2, 0.4, 0.55, 0.7, 0.85, 0.95, 0.999];
  check("a woman's hair is long, bun, curly or short — never bald or a cap",
    rolls.every((r) => [0, 1, 2, 3].includes(hairStyleFor("woman", r))) &&
    hairStyleFor("woman", 0.1) === 1 && hairStyleFor("woman", 0.55) === 2);
  check("a man's hair is short, curly, bald or a cap — never long or a bun",
    rolls.every((r) => [0, 3, 4, 5].includes(hairStyleFor("man", r))));
  check("build and scale ranges overlap but center on the presentation",
    buildFor("woman", 0.5) < buildFor("man", 0.5) &&
    scaleFor("woman", 0.5) < scaleFor("man", 0.5) &&
    buildFor("woman", 1) > buildFor("man", 0));
  check("the name table keeps both presentations in the crowd",
    FIRST_NAMES.filter((n) => n.presentation === "woman").length >= 10 &&
    FIRST_NAMES.filter((n) => n.presentation === "man").length >= 10);
}

// --- 2026-12-19 TKTS: mode clocks align with hours, unknown hours
// --- open in Day/Dusk and realistic in Live, 12-hour display ---------
{
  const { MODE_SCENE_HOUR, defaultHoursState, evaluateOpeningHours, formatClock12, formatOpeningHours, sceneOpeningClock } =
    await import("../client/src/openingHours");
  const tkts = "Mo,We-Sa 15:00-20:00; Tu 14:00-20:00; Su 15:00-19:00";
  const at = (hour: number, weekday = 0, month = 12, day = 21, holiday = false) =>
    ({ hour, weekday, month, day, holiday });
  // Jeffrey's Manhattan Eyeland, Mon-Fri 1:30-6:30 PM, wore a shutter
  // in Day because the player opened the game on a Sunday: the fixed
  // modes live on a representative weekday, Live keeps the real day.
  const eyeland = "Mo-Fr 13:30-18:30; Sa 13:30-17:30";
  const sunday = at(0.7, 6, 12, 20);
  check("a Mon-Fri shop is open in Day and Dusk even on a Sunday, closed in Live",
    evaluateOpeningHours(eyeland, sceneOpeningClock("day", sunday)) === "open" &&
    evaluateOpeningHours(eyeland, sceneOpeningClock("dusk", sunday)) === "closed" &&
    evaluateOpeningHours(eyeland, sceneOpeningClock("live", at(15.5, 6, 12, 20))) === "closed" &&
    sceneOpeningClock("day", sunday).weekday === 2 &&
    sceneOpeningClock("live", sunday).weekday === 6);
  check("TKTS is open in Day and Dusk, closed late at night in Live",
    evaluateOpeningHours(tkts, at(MODE_SCENE_HOUR.day)) === "open" &&
    evaluateOpeningHours(tkts, at(MODE_SCENE_HOUR.day, 6)) === "open" &&
    evaluateOpeningHours(tkts, at(MODE_SCENE_HOUR.dusk, 1)) === "open" &&
    evaluateOpeningHours(tkts, at(23)) === "closed" &&
    evaluateOpeningHours(tkts, at(12.6)) === "closed");
  check("hours display in US 12-hour form with spelled-out days",
    formatOpeningHours(tkts) === "Mon, Wed-Sat 3-8 PM; Tue 2-8 PM; Sun 3-7 PM" &&
    formatClock12(0) === "12 AM" && formatClock12(12) === "12 PM" &&
    formatClock12(15.5) === "3:30 PM" && formatClock12(18.7) === "6:42 PM" &&
    formatOpeningHours("Mo-Fr 09:30-17:00; Sa 10:00-14:00") === "Mon-Fri 9:30 AM-5 PM; Sat 10 AM-2 PM");
  check("later rules override, overnight and 24/7 parse",
    evaluateOpeningHours("Mo-Fr 09:00-17:00; We off", at(12, 2)) === "closed" &&
    evaluateOpeningHours("Mo-Fr 09:00-17:00; We off", at(12, 3)) === "open" &&
    evaluateOpeningHours("Fr-Sa 18:00-02:00", at(1, 5)) === "open" &&
    evaluateOpeningHours("Mo-Su 24/7", at(3, 6)) === "open" &&
    evaluateOpeningHours("09:00-00:00", at(23.5)) === "open");
  check("date and holiday rules apply only when they should",
    evaluateOpeningHours("Mo-Su 09:00-17:00; Dec 25 off", at(12, 4, 12, 25)) === "closed" &&
    evaluateOpeningHours("Mo-Su 09:00-17:00; Dec 25 off", at(12, 3, 12, 24)) === "open" &&
    evaluateOpeningHours("Mo-Su 09:00-17:00; PH off", at(12, 0, 12, 21, true)) === "closed" &&
    evaluateOpeningHours("Mo-Su 09:00-17:00; PH off", at(12)) === "open" &&
    evaluateOpeningHours("Jun-Aug Mo-Su 09:00-17:00", at(12, 0, 12, 21)) === "closed" &&
    evaluateOpeningHours("Jun-Aug Mo-Su 09:00-17:00", at(12, 0, 7, 21)) === "open");
  check("unparseable hours are unknown, never invented as closed",
    evaluateOpeningHours("sunrise-sunset", at(12)) === "open" &&
    evaluateOpeningHours("by appointment", at(12)) === "unknown" &&
    evaluateOpeningHours("Su[1] off", at(12, 6)) === "unknown");
  check("Live defaults are realistic by kind, with 12-hour labels",
    defaultHoursState("bank", at(3)).state === "closed" &&
    defaultHoursState("bank", at(10)).state === "open" &&
    defaultHoursState("bank", at(10, 6)).state === "closed" &&
    defaultHoursState("bar", at(1)).state === "open" &&
    defaultHoursState("cafe", at(23)).state === "closed" &&
    defaultHoursState("hotel", at(3)).state === "open" &&
    defaultHoursState("bank", at(10)).label === "typical hours Mon-Fri 9 AM-5 PM");
}

// --- 2026-12-19 Dos Caminos: no giant screen swallowing a building --
{
  const { planTimesSquareScreen } = await import("../client/src/fronts");
  const base = { buildingHeight: 60, edgeLength: 30, placeToWall: 2, hostContainsPlace: true, seed: 0.5 };
  check("a restaurant never carries a Times Square screen, however tall the wall",
    planTimesSquareScreen({ ...base, kind: "restaurant" }) === null &&
    planTimesSquareScreen({ ...base, kind: "cafe" }) === null &&
    planTimesSquareScreen({ ...base, kind: "bank" }) === null);
  check("a low building carries no screen and a neighbour's wall is not the host",
    planTimesSquareScreen({ ...base, kind: "hotel", buildingHeight: 16 }) === null &&
    planTimesSquareScreen({ ...base, kind: "hotel", hostContainsPlace: false, placeToWall: 30 }) === null);
  const plan = planTimesSquareScreen({ ...base, kind: "theatre" });
  check("a flagship screen is capped, clear of storefront and roofline",
    !!plan && plan.width <= 12 && plan.height <= 60 * 0.32 &&
    plan.y - plan.height / 2 >= 9 && plan.y + plan.height / 2 <= 60 - 1.5);
  const small = planTimesSquareScreen({ ...base, kind: "hotel", buildingHeight: 24, edgeLength: 12, seed: 1 });
  check("the smallest qualifying wall still fits its screen inside it",
    !!small && small.width <= 12 && small.y + small.height / 2 <= 24 - 1.5 &&
    small.y - small.height / 2 >= 9);
}

// --- 2026-12-19 Dos Caminos interior: entry spawn clear of furniture -
{
  const { findInteriorEntry, interiorClearance } = await import("../client/src/interiorEntry");
  const clear = findInteriorEntry({ w: 14, d: 12, obstacles: [] });
  check("an unfurnished room keeps the door-centre spawn",
    clear.u === 0 && Math.abs(clear.v - (6 - 1.35)) < 0.001);
  // A round table and chairs exactly where the old spawn stood.
  const obstacles = [
    { u: 0, v: 6 - 1.35, r: 1.05 },
    { u: -1.5, v: 6 - 1.35, r: 0.42 }, { u: 1.5, v: 6 - 1.35, r: 0.42 },
    { u: 0, v: 6 - 2.9, r: 0.42 }, { u: -3, v: 0, r: 1.05 }, { u: 3, v: 0, r: 1.05 },
  ];
  const entry = findInteriorEntry({ w: 14, d: 12, obstacles, actionU: 0, actionV: -3 });
  check("a table on the spawn point moves the entry beside it, clear and inside",
    interiorClearance(entry.u, entry.v, obstacles) >= 0.02 &&
    Math.abs(entry.u) <= 7 - 0.7 && entry.v <= 6 - 0.9 && entry.v >= -6 + 0.7);
  const walled = findInteriorEntry({
    w: 10, d: 10,
    obstacles: [{ u: 0, v: 2.5, r: 0, hw: 5, hd: 0.4 }, { u: 0, v: 5 - 1.35, r: 1.2 }],
    actionU: 0, actionV: -3,
  });
  check("a counter across the room keeps the spawn on the door side of it",
    walled.v > 2.5 && interiorClearance(walled.u, walled.v,
      [{ u: 0, v: 2.5, r: 0, hw: 5, hd: 0.4 }, { u: 0, v: 5 - 1.35, r: 1.2 }]) >= 0.02);
}

// --- 2026-12-19/20 Dos Caminos void: partial parts keep a podium ----
{
  const { outlineCoverage, outlineFate } = await import("../client/src/structures");
  const base = { outlineHeight: 60 };
  check("parts that are the whole building still suppress the outline",
    outlineFate({ ...base, coverage: 0.95, groundedCount: 3 }).kind === "hide" &&
    outlineFate({ ...base, coverage: 0.92, groundedCount: 1 }).kind === "hide");
  const podium = outlineFate({ ...base, coverage: 0.55, groundedCount: 2 });
  check("partial coverage keeps the outline as low podium mass, not a void",
    podium.kind === "podium" && podium.height >= 4.5 && podium.height <= 7);
  const podiumOne = outlineFate({ ...base, coverage: 0.7, groundedCount: 1 });
  check("one large partial part also leaves a podium, never taller than the building",
    podiumOne.kind === "podium" && podiumOne.height < base.outlineHeight);
  check("minor parts and no parts keep the full outline",
    outlineFate({ ...base, coverage: 0.3, groundedCount: 2 }).kind === "keep" &&
    outlineFate({ ...base, coverage: 0, groundedCount: 0 }).kind === "keep");
  const low = outlineFate({ outlineHeight: 5, coverage: 0.65, groundedCount: 2 });
  check("a low building's podium never exceeds the building",
    low.kind === "podium" && low.height <= 5);
  // The Dos Caminos geometry in miniature: two grounded parts overlap
  // each other, so their areas sum past the whole outline (the first
  // fix hid it on that sum and the void survived), while their union
  // leaves the restaurant corner uncovered. Coverage must be the union.
  const outline: [number, number][] = [[0, 0], [40, 0], [40, 26], [0, 26]];
  const parts: [number, number][][] = [
    [[12, 0], [40, 0], [40, 26], [12, 26]],   // 728 m2, the tower part
    [[8, 4], [36, 4], [36, 26], [8, 26]],     // 616 m2, overlapping it
  ];
  const summed = (728 + 616) / (40 * 26);
  const union = outlineCoverage(outline, [], parts);
  check("overlapping parts are unioned, never summed past the outline",
    summed > 1.2 && union.coverage > 0.65 && union.coverage < 0.85 &&
    union.contributing.length === 2 &&
    outlineFate({ outlineHeight: 160, coverage: union.coverage,
      groundedCount: union.contributing.length }).kind === "podium");
  const whole = outlineCoverage(outline, [], [[[0, 0], [40, 0], [40, 26], [0, 26]]]);
  check("a part that is the whole footprint covers it entirely",
    whole.coverage > 0.98 && whole.contributing.length === 1);
  const courtyard = outlineCoverage(outline,
    [[[15, 8], [25, 8], [25, 18], [15, 18]]],
    [[[0, 0], [40, 0], [40, 26], [0, 26]]]);
  check("a courtyard hole is not uncovered ground",
    courtyard.coverage > 0.98);
  check("no parts cover nothing",
    outlineCoverage(outline, [], []).coverage === 0);
}

// --- 2026-12-20 entrance street follows Day/Dusk/Live ----------------
{
  const { entranceLightMode } = await import("../client/src/textures");
  check("Day and Dusk entrances wear their own hour",
    entranceLightMode("day", -20) === "day" &&
    entranceLightMode("dusk", 40) === "dusk");
  check("Live entrances follow the real sun down to night",
    entranceLightMode("live", 30) === "day" &&
    entranceLightMode("live", 0) === "dusk" &&
    entranceLightMode("live", -12) === "night");
}

// --- Mister Softee: drive it, park it, serve from it -----------------
{
  const { softeeSale, softeeCanServe, softeeQueueSpot, softeeNextCustomerDelay, SOFTEE_QUEUE_MAX } =
    await import("../client/src/softee");
  let tips = 0, total = 0;
  for (let i = 0; i < 200; i++) {
    const sale = softeeSale(i / 200);
    if (sale.price !== 6 || sale.total !== 6 + sale.tip || sale.tip < 0 || sale.tip > 3 || !sale.order)
      throw new Error("FAILED: every cone is $6 plus at most a $3 tip, with an order");
    if (sale.tip > 0) tips++;
    total += sale.total;
  }
  check("every cone is $6 plus at most a $3 tip, with an order", true);
  check("about a third of the line tips, and serving earns",
    tips > 40 && tips < 95 && total > 200 * 6);
  check("the window opens only parked, claimed, at the truck, outdoors",
    softeeCanServe({ claimed: true, speed: 0, playerAtTruck: true, indoors: false }) &&
    !softeeCanServe({ claimed: false, speed: 0, playerAtTruck: true, indoors: false }) &&
    !softeeCanServe({ claimed: true, speed: 2, playerAtTruck: true, indoors: false }) &&
    !softeeCanServe({ claimed: true, speed: 0, playerAtTruck: false, indoors: false }) &&
    !softeeCanServe({ claimed: true, speed: 0, playerAtTruck: true, indoors: true }));
  const spots = Array.from({ length: SOFTEE_QUEUE_MAX }, (_, i) => softeeQueueSpot(i));
  check("the line stands off the serving flank and tails toward the rear",
    spots.every((q) => q.side > 1.5) &&
    spots.every((q, i) => i === 0 || q.along < (spots[i - 1]?.along ?? 0)) &&
    softeeQueueSpot(99).along === spots[SOFTEE_QUEUE_MAX - 1]?.along);
  check("busy corners feed the line faster than quiet ones",
    softeeNextCustomerDelay(0.5, 1.45) < softeeNextCustomerDelay(0.5, 0.5) &&
    softeeNextCustomerDelay(Number.NaN) > 0);
}

{
  const st = await import("../client/src/stabilize");
  const { SHORELINE } = await import("../client/src/shoreline");
  check("far moves clean up, short hops keep work", st.teleportCleanupNeeded(5000) && !st.teleportCleanupNeeded(120));
  check("streaming counter excludes dead and backing-off tiles",
    st.streamingWorkCounts({ desired: true, badStrikes: 0, retryInMs: 0 }) &&
    !st.streamingWorkCounts({ desired: true, badStrikes: 3, retryInMs: 0 }) &&
    !st.streamingWorkCounts({ desired: true, badStrikes: 0, retryInMs: 9000 }) &&
    !st.streamingWorkCounts({ desired: false, badStrikes: 0, retryInMs: 0 }));
  check("every borough spawn is land, the harbor is not",
    [[0,0],[11841,1293],[17488,12991],[0,20204],[-7980,12629],[13746,19706],[8061,-10456],[4657,-1560],[14172,-827]]
      .every(([x=0,z=0]) => st.onMappedLand(x, z, SHORELINE)) &&
    [[-2200,0],[-4000,10000],[12000,16000],[0,22500]].every(([x=0,z=0]) => !st.onMappedLand(x, z, SHORELINE)));
  check("pickup clock waits for the cab, dropoff always runs",
    !st.fareClockRuns({ phase: "pickup", movedM: 2, waitedS: 3 }) &&
    st.fareClockRuns({ phase: "pickup", movedM: 30, waitedS: 3 }) &&
    st.fareClockRuns({ phase: "dropoff", movedM: 0, waitedS: 0 }));
  check("mission clocks keep real time, capped", st.clockStepS(300) === 0.3 && st.clockStepS(60000) <= 0.5);
  const hoods = [{ name: "Midtown", x: 695, z: 591 }, { name: "Coney Island", x: -628, z: 20204 }, { name: "Harlem", x: 3376, z: -5550 }];
  check("Times Square stamps Midtown, the Cyclone stamps Coney, open water stamps nothing",
    st.passportHood(hoods, 0, 0)?.name === "Midtown" &&
    st.passportHood(hoods, 657, 20420)?.name === "Coney Island" &&
    st.passportHood(hoods, -4000, 10000) === null);
  check("landmark fuzzy rejects tenants, keeps the place",
    !st.landmarkFuzzyOk("bryant park restaurant", "restaurant") &&
    !st.landmarkFuzzyOk("central park hostel", "hostel") &&
    st.landmarkFuzzyOk("bryant park", "park"));
  check("one landmark distance, never negative", st.landmarkEdgeDist(100, 140) === 0 && st.landmarkEdgeDist(500, 140) === 360);
  check("teleport arrivals cannot farm landmark score", st.landmarkScore(3) < st.landmarkScore(600));
  check("ordinary bumps survive, highway crashes hurt",
    st.impactDamage(2.5) === 0 && st.impactDamage(6) < 0.2 && st.impactDamage(25) > 0.55);
  {
    let billed = 0, at = 0;
    for (let i = 0; i < 6; i++) { const r = st.incidentDamage(0.5, i === 0 ? Infinity : 100, billed); billed = r.billed; at += r.allowed; }
    check("one crash billed once however many contacts report it", at <= 0.58 + 1e-9 &&
      st.incidentDamage(0.5, 5000, billed).allowed > 0.3);
  }
  check("crash health only for serious hits", st.crashHealthLoss(0.3) === 0 && st.crashHealthLoss(0.95) > 8);
  check("nobody alive, no arrest; low health subdues faster",
    !st.arrestDecision({ aliveOfficerClose: false, boxedByCar: true, driving: false, speed: 0, health: 30, wanted: 3 }).can &&
    st.arrestDecision({ aliveOfficerClose: true, boxedByCar: false, driving: false, speed: 0, health: 100, wanted: 1 }).can &&
    st.arrestDecision({ aliveOfficerClose: true, boxedByCar: false, driving: false, speed: 0, health: 20, wanted: 3 }).seconds <
    st.arrestDecision({ aliveOfficerClose: true, boxedByCar: false, driving: false, speed: 0, health: 100, wanted: 1 }).seconds &&
    !st.arrestDecision({ aliveOfficerClose: true, boxedByCar: false, driving: false, speed: 6, health: 100, wanted: 1 }).can);
  check("buses creep out of deadlock, never through the player",
    st.busBlockedAction({ blockedS: 20, mine: false, nearStop: false, playerBlock: false }) === "creep" &&
    st.busBlockedAction({ blockedS: 20, mine: true, nearStop: true, playerBlock: true }) === "wait" &&
    st.busBlockedAction({ blockedS: 2, mine: true, nearStop: true, playerBlock: false }) === "wait");
  check("earn target holds while standing still",
    st.earnCacheHolds({ ageS: 60, movedM: 3, targetDist: 150 }) &&
    !st.earnCacheHolds({ ageS: 60, movedM: 300, targetDist: 150 }));
  check("banks and laundromats are never libraries",
    st.interiorKindFix("credit_union", "x") === "bank" && st.interiorKindFix("laundromat", "x") === "laundry");
  check("map paints water blue, parks green, unknowns nothing",
    !!st.mapAreaColor("water") && st.mapAreaColor("water") !== st.mapAreaColor("park") && st.mapAreaColor("mystery") === null);
  check("2am winter is sparse, rush hour is not", st.crowdTimeScale(2, "winter") < 0.45 && st.crowdTimeScale(8, "summer") > 1);
  check("no entering cars from across the street", st.vehicleEntryRange("traffic") < 8 && st.vehicleEntryRange("parked") < 6);
  check("scale bar and grammar", st.mapScaleBar(20000).metres > 0 && st.countOf(1, "area", "areas") === "1 area");
  check("the clock lives outside the pill: fixed scene hours, real live label",
    st.sceneClockLabel("day", "9:41 AM") === "3:30 PM" &&
    st.sceneClockLabel("dusk", "9:41 AM") === "6:42 PM" &&
    st.sceneClockLabel("live", "9:41 AM") === "9:41 AM");
  {
    const core = { minX: 0, maxX: 600, minZ: 0, maxZ: 600 };
    const terminal = { minX: 100, maxX: 1100, minZ: 200, maxZ: 420 };
    check("a terminal past its tile core still owns its wall, open ground does not",
      st.tileReachesPoint(core, terminal, 1000, 300, 230) &&
      st.tileReachesPoint(core, terminal, 300, 300, 230) &&
      !st.tileReachesPoint(core, terminal, 1000, 1200, 230) &&
      !st.tileReachesPoint(core, null, 1000, 300, 230));
  }
  {
    const shelter = { kind: "bus_stop", state: "down", height: 2.9, angle: 1.42,
      fallX: 1, fallZ: 0, slideX: 0.5, slideZ: 0,
      colliders: [{ x: 0, z: -2.3, r: 0.2 }, { x: 0, z: 0, r: 0.2 }, { x: 0, z: 2.3, r: 0.2 }] };
    const segs = st.fallenPropSegments(shelter);
    check("a downed shelter blocks feet where it lies, litter stays step-over-able",
      segs.length === 3 && segs.every((q) => q.bx - q.ax > 2 && q.ax === 0.5) &&
      st.fallenPropSegments({ ...shelter, state: "up" }).length === 0 &&
      st.fallenPropSegments({ ...shelter, kind: "cone", height: 0.7 }).length === 0);
  }
  check("ambient traffic cannot topple furniture, the player still can",
    !st.propBreakAllowed("traffic", false) &&
    st.propBreakAllowed("dynamic", false) && st.propBreakAllowed("traffic", true));  check("exact time reads 12-hour, ends included, and starts where Live is",
    st.exactTimeLabel(0) === "12:00 AM" && st.exactTimeLabel(450) === "7:30 AM" &&
    st.exactTimeLabel(720) === "12:00 PM" && st.exactTimeLabel(1439) === "11:59 PM" &&
    st.sceneClockLabel("custom", "9:41 AM", 1410) === "11:30 PM" &&
    st.clockLabelMinutes("5:44 PM") === 1064 && st.clockLabelMinutes("12:05 AM") === 5);
  {
    const oh = await import("../client/src/openingHours");
    const sunday = { hour: 17, weekday: 6, month: 12, day: 20, holiday: false };
    check("custom is today at that hour; Day keeps its representative weekday",
      oh.sceneOpeningClock("custom", sunday, 23.5).hour === 23.5 &&
      oh.sceneOpeningClock("custom", sunday, 23.5).weekday === 6 &&
      oh.sceneOpeningClock("day", sunday).weekday === 2 &&
      oh.defaultHoursState("bank", oh.sceneOpeningClock("custom", sunday, 23.5)).state === "closed");
  }
}

{
  const { stickySectionScrollTop } = await import("../client/src/hudLayers");
  // A section 900 px into the panel under a two-row pill header, the
  // same section under a three-row phone header, and one near the top:
  // the heading always lands below the pinned pills, never under them,
  // and the panel is never asked to scroll above its own top.
  check("section jumps land below the pinned pills however they wrap",
    stickySectionScrollTop({ scrollTop: 0, targetTop: 1000, scrollerTop: 100, headerHeight: 140 }) === 752 &&
    stickySectionScrollTop({ scrollTop: 0, targetTop: 1000, scrollerTop: 100, headerHeight: 178 }) === 714 &&
    stickySectionScrollTop({ scrollTop: 600, targetTop: 300, scrollerTop: 100, headerHeight: 140 }) === 652 &&
    stickySectionScrollTop({ scrollTop: 0, targetTop: 180, scrollerTop: 100, headerHeight: 140 }) === 0);
}

{
  const cm = await import("../client/src/characterModel");
  const pp = await import("../client/src/polishPass");
  const geos = [cm.torsoGeometry(), cm.pelvisGeometry(), cm.limbGeometry(0.44, 0.09, 0.06),
    cm.backpackGeometry(), cm.longHairGeometry(), cm.napeGeometry()];
  check("lofted bodies are finite, indexed and normalled",
    geos.every((geo) => {
      const pos = geo.getAttribute("position");
      return !!geo.index && !!geo.getAttribute("normal") && !!geo.getAttribute("uv") &&
        Array.from(pos.array as Float32Array).every(Number.isFinite);
    }));
  // Winding: a descending limb profile once faced inside out on paper.
  // Most side vertices must have normals pointing away from the axis.
  const outward = (geo: ReturnType<typeof cm.torsoGeometry>) => {
    const pos = geo.getAttribute("position"), nor = geo.getAttribute("normal");
    let good = 0, total = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      if (Math.hypot(x, z) < 0.03) continue;
      total++; if (nor.getX(i) * x + nor.getZ(i) * z > 0) good++;
    }
    return total > 0 && good / total > 0.85;
  };
  check("torsos and hanging limbs face outward, never inside out",
    outward(cm.torsoGeometry()) && outward(cm.limbGeometry(0.44, 0.09, 0.06)) && outward(cm.backpackGeometry()));
  {
    const torso = cm.torsoGeometry(); torso.computeBoundingBox();
    const box = torso.boundingBox;
    const pos = torso.getAttribute("position");
    const widthAt = (y: number) => Math.max(...Array.from({ length: pos.count }, (_, i) => i)
      .filter((i) => Math.abs(pos.getY(i) - y) < 0.02).map((i) => Math.abs(pos.getX(i))), 0);
    check("a person has a waist, shoulders and a neck, in that order of width",
      !!box && box.max.y > 0.66 && box.max.y < 0.72 &&
      widthAt(0.11) < widthAt(0.535) && widthAt(0.685) < widthAt(0.11) * 0.55);
  }
  check("the lens is desktop-only: phone, tablet, budget and software never allocate it",
    pp.polishEligible({ phone: false, coarse: false, lowPower: false }) &&
    !pp.polishEligible({ phone: true, coarse: true, lowPower: false }) &&
    !pp.polishEligible({ phone: false, coarse: true, lowPower: false }) &&
    !pp.polishEligible({ phone: false, coarse: false, lowPower: true }));
  check("focus keeps the subject and block sharp, softens the far city, blurs no flight",
    pp.depthBlurAmount(6, 6, 34, 1) === 0 &&
    pp.depthBlurAmount(38, 6, 34, 1) === 0 &&
    pp.depthBlurAmount(120, 6, 34, 1) > 0.3 &&
    pp.depthBlurAmount(400, 6, 34, 1) <= 0.66 &&
    pp.depthBlurAmount(120, 6, 34, 0) === 0 &&
    pp.depthBlurAmount(80, 6, 34, 1) < pp.depthBlurAmount(300, 6, 34, 1) &&
    pp.depthBlurAmount(Number.NaN, 6, 34, 1) === 0);
  check("the lens never blurs the sky into lumps",
    pp.depthBlurAmount(1100, 6, 34, 1) === 0 &&
    pp.depthBlurAmount(900, 6, 11, 0.45) === 0);
  {
    const fol = await import("../client/src/foliage");
    const centres: [number, number, number, number][] = [[0, 6.7, 0, 2.3], [1.55, 5.7, 0.55, 1.55]];
    const desk = fol.leafCardGeometry(centres, { per: fol.leafCardCount("park", true), size: 1.5, seed: 7 });
    const phoneGeo = fol.leafCardGeometry(centres, { per: fol.leafCardCount("park", false), size: 1.7, seed: 7 });
    check("desktop crowns are dense cards; compact cards carry the crown (Phase E)",
      fol.leafCardCount("park", false) === 6 && fol.leafCardCount("street", false) === 6 &&
      fol.leafCardCount("pine", false) === 4 && fol.leafCardCount("shrub", false) === 4 &&
      fol.leafCardCount("park", true) >= 20 &&
      (desk.getAttribute("position").count) >= (phoneGeo.getAttribute("position").count) * 4.5);
    // Normals are the cluster's, not the card's: they point away from
    // the crown's heart, so the crown shades as one body. Measured on
    // one cluster — two clusters against one guessed centre only
    // measured the guess, and tripped when density rose.
    const one = fol.leafCardGeometry([[0, 6.7, 0, 2.3]], { per: fol.leafCardCount("park", true), size: 1.5, seed: 7 });
    const pos = one.getAttribute("position"), nor = one.getAttribute("normal");
    let outward = 0, total = 0;
    for (let i = 0; i < pos.count; i++) {
      const dx = pos.getX(i), dy = pos.getY(i) - 6.7, dz = pos.getZ(i);
      if (Math.hypot(dx, dy, dz) < 0.5) continue;
      total++;
      if (nor.getX(i) * dx + nor.getY(i) * dy + nor.getZ(i) * dz > 0) outward++;
    }
    check("leaf cards carry outward crown normals and finite geometry",
      total > 0 && outward / total > 0.9 &&
      Array.from(pos.array as Float32Array).every(Number.isFinite) &&
      !!desk.getAttribute("color") && !!desk.index);
  }
  {
    const um = await import("../client/src/umbrella");
    check("an umbrella rim clears the crown at every body scale, tilt and all",
      [0.88, 0.95, 1, 1.06].every((sc) => um.umbrellaClearance(sc) > 0.1 * sc) &&
      um.umbrellaGrip(1).y > 0.92 && um.umbrellaGrip(1).y < 1.12 &&
      um.umbrellaGrip(1).forward > 0.12 && um.umbrellaGrip(1).forward < 0.32);
    check("the same person keeps the same umbrella, colour and all",
      um.umbrellaColor("Maya Chen") === um.umbrellaColor("Maya Chen") &&
      um.carriesUmbrella("Maya Chen") === um.carriesUmbrella("Maya Chen") &&
      new Set(["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"]
        .map((n) => um.umbrellaColor(`Person ${n}`))).size >= 3);
    const tilts = [0, 3, 9, 40].map((t) => um.umbrellaTilt(t, 1, 2.3));
    check("wind leans an umbrella, never folds it through the walker",
      tilts.every((t) => Math.abs(t.pitch) < 0.3 && Math.abs(t.roll) < 0.3));
    const canopy = um.umbrellaCanopyGeometry();
    canopy.computeBoundingBox();
    check("the canopy is a domed shell over the grip, not a cone at head height",
      (canopy.boundingBox?.min.y ?? 0) >= um.UMBRELLA.rimY - 0.02 &&
      (canopy.boundingBox?.max.y ?? 0) > um.UMBRELLA.rimY + 0.15 &&
      (canopy.boundingBox?.max.x ?? 0) > 0.5);
  }
}

{
  const wm = await import("../client/src/weatherMotion");
  const fol = await import("../client/src/foliage");
  const pp = await import("../client/src/polishPass");
  // Snow only ever falls: simulate ten minutes of breathing gusts and
  // hold every flake to it — height never rises except its own wrap
  // from the ground to the top of the field.
  {
    let phase = 0, ok = true, wraps = 0;
    const bases = [0.4, 5.2, 11.9, 18.3, 23.7];
    let prev = bases.map((b) => wm.fallingY(b, phase));
    for (let t = 0; t < 600; t += 1 / 30) {
      const gust = 0.45 * (0.7 + Math.sin(t * 0.45) * 0.3 + Math.sin(t * 1.7) * 0.12);
      const next = wm.advanceFall(phase, 1 / 30, wm.fallSpeed("snow", false, gust));
      const ys = bases.map((b) => wm.fallingY(b, next));
      ys.forEach((y, i) => {
        const before = prev[i] ?? 0;
        if (y > before + 1e-9) { wraps++; if (before > 1 || y < wm.PRECIP_HEIGHT - 1) ok = false; }
        if (y < 0 || y >= wm.PRECIP_HEIGHT) ok = false;
      });
      phase = next; prev = ys;
    }
    check("snow falls down for ten gusting minutes and never rises", ok && wraps > 20);
  }
  check("fall speed is always positive and rain outruns snow",
    [0, 0.5, 1.2, 9, -3, Number.NaN].every((g) => wm.fallSpeed("snow", false, g) > 0 && wm.fallSpeed("rain", true, g) > wm.fallSpeed("snow", true, g)) &&
    wm.fallSpeed("snow", false, 0.4) < 3 &&
    wm.advanceFall(5, -1, 2) === 5 && wm.advanceFall(5, 1 / 60, -2) === 5);
  check("snow lies centimetres over the sampled ground, never at the shin",
    [0.06, 0.15, 0.29, 0].every((y) => [0, 1, 2, 3, 4, 9].every((i) =>
      wm.groundPatchY(y, i) > y && wm.groundPatchY(y, i) < y + 0.06)) &&
    wm.groundPatchY(0.06, 4) < 0.13);
  check("a season is a painting: card texture and core tint, pines untouched",
    fol.seasonalCanopy("autumn").texture === "autumn" &&
    fol.seasonalCanopy("spring").texture === "spring" &&
    fol.seasonalCanopy("winter").texture === "winter" &&
    fol.seasonalCanopy("holiday").texture === "winter" &&
    fol.seasonalCanopy("summer").texture === "green" &&
    fol.seasonalCanopy("summer").coreTint === 0xffffff &&
    fol.seasonalCanopy("winter").coreTint !== 0xffffff &&
    fol.seasonalCanopy("autumn").coreTint !== fol.seasonalCanopy("winter").coreTint);
  // The sharpening stage is gone, not gentler: it crispened the
  // occlusion pass's contour bands on flat walls (2026-12-26).
  check("the lens has no sharpening stage left to crispen a band",
    !("sharpenAmount" in pp));
}

{
  // The 2026-12-21 screenshot pass: cone pines, the phone panel over
  // the action bar, Pinky's flickering mat, floating snow discs, the
  // Broadway curb strip, popping Citi Bike docks, the fare that
  // followed the player out of the cab.
  const fol = await import("../client/src/foliage");
  const hud = await import("../client/src/hudLayers");
  const gp = await import("../client/src/groundPaint");
  const wm = await import("../client/src/weatherMotion");
  const st = await import("../client/src/stabilize");
  check("a pine is six tiers of cards, its dark heart inside every shell",
    fol.PINE_TIERS.length === 6 &&
    fol.PINE_TIERS.length * fol.leafCardCount("pine", true) === 168 && // 6 tiers x 28 desktop cards (canopy pass 2027-01-02)
    fol.PINE_TIERS.length * fol.leafCardCount("pine", false) === 24 &&
    fol.PINE_TIERS.every(([, , , r]) => [true, false].every((desk) =>
      fol.pineCoreRadius(r, desk) < r * 0.86 &&
      fol.pineCoreRadius(r, desk) * fol.PINE_CORE_SQUASH < r * 1.12 * fol.PINE_CARD_SQUASH)) &&
    (fol.PINE_TIERS[0]?.[1] ?? 99) < 4 && (fol.PINE_TIERS[5]?.[3] ?? 9) < (fol.PINE_TIERS[0]?.[3] ?? 0) / 2);
  check("a phone panel clears the action bar it used to paint over",
    hud.panelBottomReserve({ compact: false, driving: false, cardBottom: 204, slot: "transit", cardMode: "compact" }) === 178 &&
    hud.panelBottomReserve({ compact: true, driving: false, cardBottom: 152, slot: "transit", cardMode: "compact" }) === 208 &&
    hud.panelBottomReserve({ compact: true, driving: false, cardBottom: 204, slot: "transit", cardMode: "compact" }) === 260 &&
    hud.panelBottomReserve({ compact: true, driving: false, cardBottom: 100, slot: "none", cardMode: "chip" }) === 178 &&
    hud.panelBottomReserve({ compact: true, driving: true, cardBottom: 152, slot: "engine", cardMode: "compact" }) === 254 &&
    hud.panelBottomReserve({ compact: true, driving: false, cardBottom: 152, slot: "vehicle", cardMode: "compact" }) === 206);
  {
    const f = gp.INTERIOR_FLOOR;
    const stack = [f.slab, f.shell, f.finish, f.carpet, f.inlay, f.runner];
    const span = gp.shopRunnerSpan(12);
    const matInner = 6 - (gp.ENTRY_MAT_INSET + gp.ENTRY_MAT_DEPTH / 2);
    check("no two overlapping interior floors share a plane, and the runner stops short of the mat",
      stack.every((y, i) => i === 0 || y - (stack[i - 1] ?? 0) >= 0.0099) &&
      f.mat > f.runner &&
      span.center + span.length / 2 < matInner - 0.05 &&
      span.length > 2.5 && Math.abs(gp.shopRunnerSpan(20).length - span.length) < 1e-9);
  }
  check("snow caps fit the prop they sit on and shed when it goes over",
    (wm.snowCapSpec("hydrant")?.radius ?? 9) <= 0.15 &&
    (wm.snowCapSpec("trash")?.radius ?? 9) < 0.36 &&
    wm.snowCapSpec("bus_stop")?.shape === "slab" &&
    (wm.snowCapSpec("bus_stop")?.size[0] ?? 9) < 1.9 &&
    (wm.snowCapSpec("bus_stop")?.size[2] ?? 9) < 5.0 &&
    (wm.snowCapSpec("bus_stop")?.y ?? 0) > 2.83 &&
    wm.snowCapSpec("busStop") === null && wm.snowCapSpec("mailbox") === null &&
    wm.snowCapSpec("bench") === null &&
    wm.snowCapVisible("up", 0) && wm.snowCapVisible("falling", 0.4) &&
    !wm.snowCapVisible("down", 1.5) && !wm.snowCapVisible("taken", 0) &&
    !wm.snowCapVisible("up", Number.NaN) && wm.snowCapVisible("up", 0));
  {
    // Eight ribbons all crossing each other — a divided avenue's
    // worst corner — plus ways hanging off them: every neighbour on
    // its own level, never a shared plane. Nine mutual crossings in
    // an eight-level band share exactly one seam, not a district.
    const clique = (n: number) => Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (_, j) => j).filter((j) => j !== i));
    const g = clique(8);
    g.push([0, 1, 2], [3, 4], [8, 9]);
    g[0]?.push(8); g[1]?.push(8); g[2]?.push(8); g[3]?.push(9); g[4]?.push(9);
    g[8]?.push(10); g[9]?.push(10);
    const levels = gp.colorSurfaceLevels(g, 8);
    const proper = g.every((list, i) => list.every((j) => levels[i] !== levels[j]));
    const nine = gp.colorSurfaceLevels(clique(9), 8);
    const shares = nine.filter((l, i) => nine.indexOf(l) !== i).length;
    check("crossing ribbons never share a height while the band has one",
      proper && levels.every((l) => l >= 0 && l < 8) && shares === 1 &&
      gp.colorSurfaceLevels([], 8).length === 0);
    check("a plaza with no clear level takes the clearest, never a neighbour's plane",
      gp.clearestLevel([0.27, 0.2825, 0.295], [0.27]) === 0.2825 &&
      gp.clearestLevel([0.27, 0.275], [0.27, 0.28]) === 0.275 &&
      gp.clearestLevel([0.27], []) === 0.27 &&
      gp.CROSSWALK_SEPARATION >= 0.011);
    // Bryant Park dusk strip (2026-12-23): plaza polygons share no
    // ladder with ped ribbons, and ground polygons clip to the
    // owning tile core so no seam draws the same paving twice.
    const clipped = gp.clipPolygonToRect(
      [[-50, -50], [150, -50], [150, 150], [-50, 150]],
      { minX: 0, maxX: 100, minZ: 0, maxZ: 100 });
    const gameSrc = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
    check("plaza paving owns its band and its tile core, never a ribbon's plane",
      gp.PLAZA_POLYGON_BASE_Y >= 0.27 + 0.011 &&
      gp.plazaPolygonY([]) === gp.PLAZA_POLYGON_BASE_Y &&
      Math.abs(gp.plazaPolygonY([0.284, 0.296]) - 0.284) >= 0.011 &&
      Math.abs(gp.plazaPolygonY([0.284, 0.296]) - 0.296) >= 0.011 &&
      clipped.length === 4 &&
      clipped.every(([x, z]) => x >= 0 && x <= 100 && z >= 0 && z <= 100) &&
      gp.clipPolygonToRect([[200, 200], [300, 200], [300, 300]],
        { minX: 0, maxX: 100, minZ: 0, maxZ: 100 }).length === 0 &&
      gameSrc.includes("plazaPolygonY(forbidden)") &&
      gameSrc.includes("clipPolygonToRect(pts, core)") &&
      gameSrc.split("tri.map((i): [number, number] => drawn[i]").length === 3 &&
      !gameSrc.includes("0.195 + k * 0.0125), forbidden"));
  }
  check("a Citi Bike dock only rebuilds when the bikes you see would change",
    st.displayedDockBikes(12) === 9 && st.displayedDockBikes(-2) === 0 &&
    st.displayedDockBikes(5) === 5 &&
    !st.dockGroupStale(9, 11) && !st.dockGroupStale(5, 5) &&
    st.dockGroupStale(5, 4) && st.dockGroupStale(9, 8));
  check("getting out of the cab ends the fare, riding in it never does",
    st.fareEndsWithoutTaxi({ inTaxi: false, hasFare: true }) &&
    !st.fareEndsWithoutTaxi({ inTaxi: true, hasFare: true }) &&
    !st.fareEndsWithoutTaxi({ inTaxi: false, hasFare: false }));
}

{
  const aim = await import("../client/src/aiming");
  const stairs = await import("../client/src/roomStairs");
  const seat = await import("../client/src/seating");
  // Camera south of the player looks north; that read survives
  // only for picking the hoop. A throw leaves along the
  // character's facing — the camera dictating it sent the poop
  // backwards from where the body stood facing (2026-12-21).
  const north = aim.cameraAim(0);
  const gameSrc = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  check("a throw goes where the character faces, never where the camera sits",
    Math.abs(north.x) < 1e-9 && north.z === -1 &&
    aim.cameraAim(Math.PI).z === 1 &&
    [0, 1.1, 2.6, -2.2, Math.PI].every((yaw) => {
      const a = aim.cameraAim(yaw);
      return a.x * Math.sin(yaw) + a.z * Math.cos(yaw) < -0.999 &&
        Math.abs(Math.sin(aim.aimYaw(a)) - a.x) < 1e-9;
    }) &&
    // Facing is the aim: forward (sin, cos), unit length, and its
    // yaw round-trips, so the item spawns in front of the body
    // whichever way the camera has orbited.
    [0, 0.7, -1.9, 2.8, Math.PI].every((f) => {
      const a = aim.facingAim(f);
      return Math.abs(Math.hypot(a.x, a.z) - 1) < 1e-9 &&
        Math.abs(a.x - Math.sin(f)) < 1e-9 &&
        Math.abs(a.z - Math.cos(f)) < 1e-9 &&
        Math.abs(Math.sin(aim.aimYaw(a)) - a.x) < 1e-9 &&
        Math.abs(Math.cos(aim.aimYaw(a)) - a.z) < 1e-9;
    }) &&
    gameSrc.includes("const aim = facingAim(facing)") &&
    !gameSrc.includes("facing = aimYaw(aim)"));
  const hoops = [{ u: -8, v: 0 }, { u: 8, v: 0 }];
  check("the shot takes the hoop in front of the camera, not the nearest behind",
    aim.pickHoop(hoops, 5, 0, { x: -1, z: 0 })?.u === -8 &&
    aim.pickHoop(hoops, 5, 0, { x: 1, z: 0 })?.u === 8 &&
    aim.pickHoop(hoops, -5, 0, { x: 1, z: 0 })?.u === 8 &&
    aim.pickHoop([], 0, 0, { x: 1, z: 0 }) === undefined);
  const ramp = { u: 24, hw: 3.35, v0: 18.2, v1: 32.15, end: 38, y0: 0.12, y1: 3.24 };
  const ys = [18.2, 22, 26, 30, 32.15, 36, 37.5].map((v) => stairs.roomFloorY([ramp], 24, v, 0.12));
  check("Grand Central stairs climb from the concourse to a flat landing",
    Math.abs((ys[0] ?? 9) - 0.12) < 1e-9 &&
    ys.every((y, i) => i === 0 || y >= (ys[i - 1] ?? 0)) &&
    (ys[2] ?? 0) > 1.2 && (ys[2] ?? 9) < 2.2 &&
    Math.abs((ys[4] ?? 0) - 3.24) < 1e-9 && Math.abs((ys[6] ?? 0) - 3.24) < 1e-9 &&
    stairs.roomFloorY([ramp], 10, 30, 0.12) === 0.12 &&
    stairs.roomFloorY([ramp], 24, 10, 0.12) === 0.12 &&
    stairs.roomFloorY(undefined, 24, 30, 0.12) === 0.12 &&
    stairs.rampsBlock([ramp], 24, 26) && !stairs.rampsBlock([ramp], 0, 26));
  for (const top of [0.46, 0.52, 0.72]) {
    const pose = seat.seatPose(top);
    const leg = seat.seatedLeg(pose);
    check(`sitting on a ${top} m seat rests on it, legs clear of the slab`,
      Math.abs(leg.pelvisY - (top - 0.02)) < 0.005 &&
      leg.kneeF > 0.42 && leg.kneeY > top - 0.12 &&
      leg.ankleY > -0.06 && leg.ankleY < top - 0.3 && leg.ankleF > 0.35);
  }
}

{
  // 2026-12-21 batch: opening hours citywide, info cards left
  // behind, viaduct piers, the tram bench, exact dates.
  const hours = await import("../client/src/openingHours");
  const hud = await import("../client/src/hudLayers");
  const structures = await import("../client/src/structures");
  const seat = await import("../client/src/seating");
  const dates = await import("../client/src/sceneDate");
  const clock = (mode: "day" | "dusk", month = 12, day = 25) =>
    hours.sceneOpeningClock(mode, { hour: 9, weekday: 6, month, day, holiday: true });
  // French Roast, OSM node 2297755493 read 2026-12-21, exactly as
  // mapped — Wednesday and Thursday missing and all. The example,
  // not the special case: every check below is the citywide rule.
  const french = "Mo-Tu 09:00-22:00; Fr 09:00-23:00; Sa 08:00-23:00; Su 08:00-22:00";
  check("a place open at the hour five days a week is open in Day and Dusk",
    hours.typicalDayState(french, clock("day")) === "open" &&
    hours.typicalDayState(french, clock("dusk")) === "open");
  check("Live and an exact time keep the real weekday closure",
    hours.evaluateOpeningHours(french, { hour: 15.5, weekday: 2, month: 12, day: 23, holiday: false }) === "closed" &&
    hours.evaluateOpeningHours(french, { hour: 15.5, weekday: 4, month: 12, day: 25, holiday: false }) === "open");
  check("the hour still decides: dinner, banks, lunch splits, weekends, late nights",
    hours.typicalDayState("Tu-Su 17:30-22:30", clock("day")) === "closed" &&
    hours.typicalDayState("Tu-Su 17:30-22:30", clock("dusk")) === "open" &&
    hours.typicalDayState("Mo-Fr 09:00-17:00", clock("day")) === "open" &&
    hours.typicalDayState("Mo-Fr 09:00-17:00", clock("dusk")) === "closed" &&
    hours.typicalDayState("Mo-Sa 11:30-14:30,17:00-21:00", clock("day")) === "closed" &&
    hours.typicalDayState("Sa-Su 10:00-18:00", clock("day")) === "closed" &&
    hours.typicalDayState("Tu-Su 10:00-17:00; Fr-Sa 10:00-21:00", clock("dusk")) === "closed");
  check("Day on December 25 does not shutter the city; Live honors the date",
    hours.typicalDayState("Mo-Su 09:00-21:00; Dec 25 off", clock("day")) === "open" &&
    hours.evaluateOpeningHours("Mo-Su 09:00-21:00; Dec 25 off",
      { hour: 15.5, weekday: 4, month: 12, day: 25, holiday: true }) === "closed");
  check("no raw 24-hour or truncated time reaches a door sign",
    hours.formatOpeningHours(french) ===
      "Mon-Tue 9 AM-10 PM; Fri 9 AM-11 PM; Sat 8 AM-11 PM; Sun 8 AM-10 PM" &&
    hours.formatOpeningHours("Su 08:00-22:0") === "Sun 8 AM-10 PM" &&
    hours.formatOpeningHours("Mo-Fr 09:00-22:3") === "Mon-Fri 9 AM-10:30 PM" &&
    hours.formatOpeningHours("Nov Th[4] off; Jan 01 off") === "Nov 4th Thu closed; Jan 1 closed" &&
    hours.formatOpeningHours('24/7 open "Store" || 24/7 open "Pharmacy"') === "open 24 hours Store" &&
    !/\b(1[3-9]|2[0-4]):\d/.test(hours.formatOpeningHours("Mo-Su 05:30-02:00; PH 10:00-24:00")));
  check("comma day rules are rules, not one rule wearing every interval",
    hours.evaluateOpeningHours("Mo-Fr 07:00-17:30, Sa-Su 07:00-14:30",
      { hour: 16, weekday: 5, month: 6, day: 15, holiday: false }) === "closed" &&
    hours.evaluateOpeningHours("Mo-Fr 07:00-17:30, Sa-Su 07:00-14:30",
      { hour: 16, weekday: 1, month: 6, day: 15, holiday: false }) === "open" &&
    hours.evaluateOpeningHours("Mo,We-Fr 11:30-15:00,17:00-21:00",
      { hour: 18, weekday: 2, month: 6, day: 15, holiday: false }) === "open");
  check("overnight and fallback schedules still answer",
    hours.evaluateOpeningHours("Mo-Su 05:30-02:00",
      { hour: 1, weekday: 3, month: 6, day: 15, holiday: false }) === "open" &&
    hours.evaluateOpeningHours('24/7 open "Store" || Mo-Fr 09:00-17:00',
      { hour: 3, weekday: 6, month: 6, day: 15, holiday: false }) === "open");

  // A card read at a door, then walked away from.
  const block = [[4, -20, 24, -20, 24, 4, 4, 4]]; // a building NE of the corner
  const anchor = { x: 0, z: 10, enclosed: false };
  check("an info card stays while you read it and step back in sight of it",
    !hud.noticeLeftBehind(anchor, { x: 0, z: 10, enclosed: false }, block) &&
    !hud.noticeLeftBehind(anchor, { x: 0, z: 25, enclosed: false }, block) &&
    !hud.noticeLeftBehind(anchor, { x: -6, z: 6, enclosed: false }, block));
  check("an info card closes down the block and around the corner",
    hud.noticeLeftBehind(anchor, { x: 0, z: 32, enclosed: false }, block) &&
    hud.noticeLeftBehind(anchor, { x: 16, z: 10, enclosed: false }, [[4, 4, 14, 4, 14, 16, 4, 16]]));
  check("doors end cards; a train carrying you does not",
    hud.noticeLeftBehind(anchor, { x: 0, z: 10, enclosed: true }, block) &&
    !hud.noticeLeftBehind({ x: 0, z: 0, enclosed: true }, { x: 900, z: 900, enclosed: true }, block) &&
    hud.noticeLeftBehind({ x: 0, z: 0, enclosed: true }, { x: 5, z: 5, enclosed: false }, block));

  // Piers: the viaduct inside the terminal, then out beside Depew.
  const samples = Array.from({ length: 80 }, (_, i) => {
    const d = i * 3;
    return { d, y: d < 12 ? d / 3 : 8.5, carried: d >= 30 && d < 120, blocked: d === 150 };
  });
  const piers = structures.pierDistances(samples, 26);
  check("a deck emerging from a building stands on its own piers",
    piers.length >= 4 &&
    piers.every((d) => d < 30 || d >= 120) &&
    piers.every((d) => d !== 150) &&
    (piers.find((d) => d >= 120) ?? 999) <= 136 &&
    piers.every((d, i) => i === 0 || d - (piers[i - 1] ?? 0) >= 10) &&
    Math.max(...piers.filter((d) => d >= 120).map((d, i, a) => i ? d - (a[i - 1] ?? d) : 0)) <= 34);
  check("a short hop between supports needs no column; a free end does",
    structures.pierDistances([
      { d: 0, y: 8, carried: true, blocked: false },
      { d: 3, y: 8, carried: false, blocked: false },
      { d: 6, y: 8, carried: false, blocked: false },
      { d: 9, y: 8, carried: true, blocked: false },
    ], 26).length === 0 &&
    structures.pierDistances([
      { d: 0, y: 8, carried: false, blocked: false },
      { d: 6, y: 8, carried: false, blocked: false },
    ], 26).length === 1);

  // The tram bench is a seat, clear of poles and riders.
  check("the tram player sits on a bench, never on a stanchion",
    seat.TRAM_POLES.every((z) => Math.hypot(seat.TRAM_SEAT.x, seat.TRAM_SEAT.z - z) > 0.9) &&
    seat.TRAM_POLES.every((z) => Math.hypot(seat.TRAM_AISLE.x, seat.TRAM_AISLE.z - z) > 0.6) &&
    Math.abs(seat.TRAM_SEAT.z) < seat.TRAM_BENCH_HALF &&
    seat.TRAM_RIDERS.every(([x, z]) => Math.abs(z) < seat.TRAM_BENCH_HALF &&
      Math.hypot(x - seat.TRAM_SEAT.x, z - seat.TRAM_SEAT.z) > 0.9));

  // Exact dates: real weekdays, real holiday rules, honest seasons.
  check("exact dates know their weekday and holiday",
    dates.sceneDateLabel({ year: 2026, month: 12, day: 25 }) === "Friday, December 25, 2026" &&
    dates.holidayName({ year: 2026, month: 12, day: 25 }) === "Christmas Day" &&
    dates.thanksgivingDay(2026) === 26 &&
    dates.holidayName({ year: 2026, month: 11, day: 26 }) === "Thanksgiving" &&
    dates.holidayName({ year: 2026, month: 5, day: 25 }) === "Memorial Day" &&
    dates.holidayName({ year: 2026, month: 6, day: 15 }) === null &&
    dates.parseSceneDate("2026-02-30") === null &&
    dates.parseSceneDate("nonsense") === null);
  check("date presets are one action and dress their own season",
    dates.datePresets(2026).every((q) => q.minutes >= 0 && q.minutes < 1440 &&
      dates.parseSceneDate(dates.sceneDateIso(q.date)) !== null) &&
    dates.seasonForDate({ month: 12, day: 25 }) === "holiday" &&
    dates.seasonForDate({ month: 7, day: 4 }) === "summer" &&
    dates.seasonForDate({ month: 10, day: 26 }) === "autumn" &&
    dates.seasonForDate({ month: 4, day: 25 }) === "spring" &&
    dates.dayOfYear({ year: 2026, month: 12, day: 21 }) > dates.dayOfYear({ year: 2026, month: 6, day: 21 }));
}

{
  // The 2026-12-21 dark void: deck piers (tile build, spawn tile first)
  // read LANDMARK_INTERIORS, whose const lived in the interior section
  // far below — a temporal-dead-zone throw on every tile's first road,
  // swallowed by the frame catch. Declaration order is the regression,
  // so declaration order is what is checked.
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const doors = game.indexOf("const LANDMARK_INTERIORS = [");
  check("landmark doors are declared before any tile can build",
    doors > 0 &&
    doors < game.indexOf("function* buildTile(") &&
    doors < game.indexOf("const deckStructure =") &&
    game.includes("if (!ped.route) {"));
}

{
  // 2026-12-21 remaining smoke: the viaduct inside Grand Central's
  // outline, the tram stairs' blank wall, panel height and HUD parity.
  const { insetPolygon } = await import("../client/src/structures");
  // OSM way 265947358's kept vertices and the mapped viaduct/Depew
  // centerlines around it, read 2026-12-21.
  const terminal: [number, number][] = [[667.7,640.3],[662.4,637.3],[625,616.3],[618.7,612.8],[616.7,608.2],[619.6,602.8],[645.8,557.9],[650.7,549.7],[667.2,521.5],[683.6,530.5],[694.5,536.8],[740,562.1],[752.4,569],[770.6,579.2],[757.3,602.7],[751,615],[720.7,670],[672.8,643.2]];
  const facade = insetPolygon(terminal, 12.5);
  const inside = (x: number, z: number, poly: [number, number][]) => {
    let c = false;
    poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length] as [number, number];
      if ((p[1] > z) !== (q[1] > z) && x < ((q[0] - p[0]) * (z - p[1])) / (q[1] - p[1]) + p[0]) c = !c; });
    return c;
  };
  const edgeDist = (x: number, z: number, poly: [number, number][]) => Math.min(...poly.map((p, i) => {
    const q = poly[(i + 1) % poly.length] as [number, number];
    const vx = q[0] - p[0], vz = q[1] - p[1];
    const t = Math.max(0, Math.min(1, ((x - p[0]) * vx + (z - p[1]) * vz) / (vx * vx + vz * vz || 1)));
    return Math.hypot(x - p[0] - vx * t, z - p[1] - vz * t);
  }));
  const decks: [number, number][] = [[680.9,638.3],[707.6,652.9],[723.3,649.6],[746,608],[768,568.6],[630.9,593.2],[641.9,617.8],[754.6,600.8],[734.9,637.1]];
  check("the Park Avenue Viaduct wraps Grand Central, never enters it",
    decks.some(([x, z]) => inside(x, z, terminal)) &&
    decks.every(([x, z]) => !inside(x, z, facade) && edgeDist(x, z, facade) >= 3.6) &&
    inside(688, 605, facade));
  check("every Grand Central door seed stands on the inset facade",
    ([[697.3,642.6],[643.5,586.6],[732,624]] as [number, number][])
      .every(([x, z]) => edgeDist(x, z, facade) < 2.5));
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  check("the modeled tram terminal replaces its mapped station house",
    game.includes("roosevelt island tramway$") &&
    game.includes('a.id === "grand-central" ? -1'));
  check("panels share one HUD rule, phone height and sticky headers",
    !app.includes('panel !== "landmarks"') &&
    app.includes("panelCollapsesBottomMenu(compactHud") &&
    app.includes("* 0.74") &&
    (app.match(/sticky -top-4/g) ?? []).length >= 4);
}

{
  // 2026-12-21 final polish: a moving exit keeps its momentum, the
  // score bar toggles, a phone panel collapses the bottom menu, and
  // a closed shutter's pill has an X and a walk-away rule.
  const em = await import("../client/src/exitMomentum");
  const hud = await import("../client/src/hudLayers");
  const MPH = 0.44704;
  // Distances the shipped arithmetic actually rolls and runs, stepped
  // the way the game steps them — never the constants restated.
  const rollDist = (kind: "car" | "bus" | "two-wheeler", mps: number, rot = 0) => {
    let car = { vx: Math.sin(rot) * mps, vz: Math.cos(rot) * mps, rot, angVel: 0 };
    let d = 0, t = 0;
    while (t < 30) {
      const dt = 1 / 60;
      d += Math.hypot(car.vx, car.vz) * dt; t += dt;
      const next = em.stepVehicleRollOut(car, kind, dt);
      car = { ...car, vx: next.vx, vz: next.vz, angVel: next.angVel };
      if (next.stopped) break;
    }
    return { d, t, car };
  };
  const runDist = (mps: number, desired = { x: 0, z: 0 }) => {
    let vel = em.playerExitVelocity(0, mps);
    let d = 0, t = 0;
    while (t < 30 && Math.hypot(vel.x, vel.z) > 0.3) {
      const dt = 1 / 60;
      vel = em.stepPlayerExit(vel, desired, dt);
      d += Math.hypot(vel.x, vel.z) * dt; t += dt;
      if (em.playerExitDone(vel, desired)) break;
    }
    return { d, t, vel };
  };
  check("a bailed car rolls a city distance, farther the faster it was left",
    rollDist("car", 5 * MPH).d < 2.5 &&
    rollDist("car", 15 * MPH).d > 5 && rollDist("car", 15 * MPH).d < 11 &&
    rollDist("car", 30 * MPH).d > 18 && rollDist("car", 30 * MPH).d < 32 &&
    rollDist("car", 60 * MPH).d > rollDist("car", 30 * MPH).d * 1.8 &&
    rollDist("car", 60 * MPH).d < 95 &&
    rollDist("bus", 30 * MPH).d > rollDist("car", 30 * MPH).d &&
    rollDist("two-wheeler", 30 * MPH).d < rollDist("car", 30 * MPH).d &&
    rollDist("car", 30 * MPH).t > 2 && rollDist("car", 30 * MPH).t < 7);
  check("a roll-out never reverses, sideways dies at the tires, reverse rolls back",
    (() => {
      const back = rollDist("car", -12 * MPH);
      const slide = em.stepVehicleRollOut({ vx: 8, vz: 10, rot: 0, angVel: 1.4 }, "car", 0.5);
      const slow = em.stepVehicleRollOut({ vx: 0, vz: 0.4, rot: 0, angVel: 0 }, "car", 1);
      return back.d > 3 && back.car.vz === 0 &&
        Math.abs(slide.vx) < 0.6 && slide.vz > 6 && Math.abs(slide.angVel) < 0.5 &&
        slow.stopped && slow.vz === 0 &&
        em.stepVehicleRollOut({ vx: Number.NaN, vz: 9, rot: 0, angVel: 0 }, "car", 0.1).stopped;
    })());
  check("the player carries the car's speed, capped, and the car pulls away",
    Math.hypot(em.playerExitVelocity(0, 30 * MPH).x, em.playerExitVelocity(0, 30 * MPH).z) > 11 &&
    Math.hypot(em.playerExitVelocity(0, 28.5).x, em.playerExitVelocity(0, 28.5).z) === em.PLAYER_EXIT_MAX_MPS &&
    em.playerExitVelocity(0, 1).z === 0 &&
    em.playerExitVelocity(Number.NaN, 9).z === 0 &&
    [15, 30, 45].every((mph) => runDist(mph * MPH).d < rollDist("car", mph * MPH).d) &&
    runDist(30 * MPH).d > 7 && runDist(30 * MPH).d < 18 &&
    runDist(15 * MPH).d > 2.5 && runDist(15 * MPH).d < 8);
  check("the stick steers the run-off instead of adding a sprint to a car",
    runDist(30 * MPH, { x: 0, z: -8.6 }).d < runDist(30 * MPH).d &&
    (() => {
      // Holding forward through the door: velocity only ever falls
      // toward the sprint, never sprint-plus-car.
      let vel = em.playerExitVelocity(0, 30 * MPH);
      const start = Math.hypot(vel.x, vel.z);
      for (let i = 0; i < 600; i++) {
        vel = em.stepPlayerExit(vel, { x: 0, z: 8.6 }, 1 / 60);
        if (Math.hypot(vel.x, vel.z) > start) return false;
      }
      return Math.abs(Math.hypot(vel.x, vel.z) - 8.6) < 0.5 &&
        em.playerExitDone(vel, { x: 0, z: 8.6 });
    })());
  // 2026-12-21 tweak: "the controls should let you move when
  // pressing, right now they behind kind of slow/sluggish." Stepped
  // frame by frame the way the game steps it, at bail speeds and
  // presses a playtest actually makes. The old one-line blend gave
  // a sideways press well under 1 m/s of sideways at half a second;
  // these bounds fail it outright.
  const bail = (mph: number, desired: { x: number; z: number }, dt = 1 / 60, secs = 3) => {
    let vel = em.playerExitVelocity(0, mph * MPH);
    let x = 0, z = 0, t = 0;
    const frames: { t: number; vx: number; vz: number; x: number; z: number }[] = [];
    while (t < secs) {
      vel = em.stepPlayerExit(vel, desired, dt);
      t += dt; x += vel.x * dt; z += vel.z * dt;
      frames.push({ t, vx: vel.x, vz: vel.z, x, z });
    }
    return {
      frames,
      at: (s: number) => frames.find((f) => f.t >= s - 1e-9) ?? frames[frames.length - 1]!,
      done: (s: number) => em.playerExitDone(
        { x: (frames.find((f) => f.t >= s - 1e-9) ?? frames[frames.length - 1]!).vx,
          z: (frames.find((f) => f.t >= s - 1e-9) ?? frames[frames.length - 1]!).vz }, desired),
    };
  };
  check("pressing sideways moves you sideways now, the car speed scrubbing off around it",
    (() => {
      const side = bail(30, { x: 4.3, z: 0 });
      const sprint = bail(30, { x: 8.6, z: 0 });
      const diag = bail(30, { x: 6.08, z: 6.08 });
      return side.at(0.15).vx > 4.0 &&           // full walk sideways, immediately
        side.at(0.15).vz > 5 &&                    // and the momentum is still really there
        side.at(0.5).x > 1.7 && side.at(0.5).vz < 3 &&
        side.done(0.9) &&                          // ordinary walk owns you again inside a second
        side.at(3).z > 2.5 && side.at(3).z < 4.5 && // carried a few metres down the car's line
        sprint.at(0.25).vx > 8 && sprint.done(0.9) &&
        diag.at(0.3).vx > 3 && diag.done(0.9) &&
        bail(15, { x: 4.3, z: 0 }).done(0.7) &&
        bail(60, { x: 4.3, z: 0 }).at(0.15).vx > 4.0 &&
        bail(60, { x: 4.3, z: 0 }).done(1.0);
    })());
  check("pressing back brakes hard and then moves you, running with it keeps the boost",
    (() => {
      const back = bail(30, { x: 0, z: -4.3 });
      const back60 = bail(60, { x: 0, z: -8.6 });
      const fwd = bail(30, { x: 0, z: 8.6 });
      const none = bail(30, { x: 0, z: 0 });
      const carry = Math.max(...back.frames.map((f) => f.z));
      return back.at(0.75).vz < -3 &&              // stopped and moving the pressed way
        carry > 2.5 && carry < 4.5 &&              // braked, not erased
        back60.at(0.9).vz < -6 &&
        fwd.at(0.5).vz > 9.5 &&                    // the bail boost, still above a sprint
        fwd.done(1.5) &&
        fwd.frames.every((f) => Math.hypot(f.vx, f.vz) <= 12.4) && // never car plus sprint
        none.at(3).z > 11 && none.at(3).z < 16 &&  // no input: the shipped run-off, unchanged
        none.at(0.5).vz > 8;
    })());
  check("a tilt trims the run-off, reverse and slow frames answer the same way",
    (() => {
      const tilt = bail(30, { x: 2.15, z: 0 });
      const full = bail(30, { x: 4.3, z: 0 });
      // Bailing out of a reverse: momentum is -z, pressing +z brakes it.
      let vel = em.playerExitVelocity(0, -20 * MPH);
      for (let t = 0; t < 0.9; t += 1 / 60) vel = em.stepPlayerExit(vel, { x: 0, z: 4.3 }, 1 / 60);
      const slow = bail(30, { x: 4.3, z: 0 }, 0.05);
      const thirty = bail(30, { x: 4.3, z: 0 }, 1 / 30);
      return tilt.at(0.2).vx > 1.9 && tilt.at(3).z > full.at(3).z + 1 &&
        vel.z > 3.5 &&
        slow.at(0.2).vx > 4.0 && slow.done(1.0) && Math.abs(slow.at(3).z - full.at(3).z) < 1.2 &&
        thirty.at(0.2).vx > 4.0 && thirty.done(1.0) &&
        em.stepPlayerExit({ x: Number.NaN, z: 9 }, { x: 4.3, z: 0 }, 1 / 60).z === 9;
    })());
  check("every panel door toggles, the score bar included",
    hud.toggledPanel("none", "info") === "info" &&
    hud.toggledPanel("info", "info") === "none" &&
    hud.toggledPanel("go", "info") === "info" &&
    hud.toggledPanel("time", "time") === "none");
  check("a phone panel collapses only the bottom menu, a desktop keeps both",
    hud.panelCollapsesBottomMenu(true, true) &&
    !hud.panelCollapsesBottomMenu(true, false) &&
    !hud.panelCollapsesBottomMenu(false, true) &&
    hud.bottomHudSlot({ started: true, panelOpen: hud.panelCollapsesBottomMenu(true, true),
      mapOpen: false, setback: false, transitCard: true, nearVehicle: true,
      driving: false, engineDead: false, stuck: false, radio: false }) === "none" &&
    hud.bottomHudSlot({ started: true, panelOpen: hud.panelCollapsesBottomMenu(true, false),
      mapOpen: false, setback: false, transitCard: true, nearVehicle: true,
      driving: false, engineDead: false, stuck: false, radio: false }) === "transit" &&
    hud.bottomHudSlot({ started: true, panelOpen: hud.panelCollapsesBottomMenu(false, true),
      mapOpen: false, setback: false, transitCard: true, nearVehicle: false,
      driving: false, engineDead: false, stuck: false, radio: false }) === "transit");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  check("momentum is a bail-out, never a teleport, and the cab rolls too",
    game.includes("exitCar(false)") &&
    !game.includes("r.car.vx = 0; r.car.vz = 0;") &&
    game.includes("car.rollOut = { topple:") &&
    // The body turns toward the stick during a run-off, never down
    // the car's line.
    game.includes("pressed ? Math.atan2(pressed.x, pressed.z)"));
  // 2026-12-21: bat the Yankees, cops come, take a car onto the
  // field — the officers went down properly and the nine were smoke.
  // The sweep must name every class reachable on wheels, on one
  // damage curve, and nobody may chase or stand inside bodywork.
  const vp = await import("../client/src/vehiclePeople");
  check("a car hit costs the same at the stadium as on the street",
    vp.vehicleHitDamage(1) === 24 && vp.vehicleHitDamage(3) === 62 &&
    vp.vehicleHitDamage(30 * MPH) >= 130 &&              // an athlete or officer, down
    vp.vehicleHitDamage(15 * MPH) > 90 &&                // anyone else, down or nearly
    vp.vehicleHitDamage(0) === 0 && vp.vehicleHitDamage(Number.NaN) === 0 &&
    vp.vehicleKnockback(30 * MPH) > 3 && vp.vehicleKnockback(1) < 1.2);
  check("nobody chases or stands inside bodywork",
    vp.chaseStopDistance(null) === 1.15 &&
    vp.chaseStopDistance({}) > 1.45 + 1.14 + 0.38 &&     // outside an SUV's circles
    vp.chaseStopDistance({ bus: true }) > 4.9 + 1.38 + 0.38 &&
    vp.chaseStopDistance({ vehicleType: "motorcycle" }) > 0.72 + 0.44 + 0.38 &&
    (() => {
      const circles = [{ x: 1.45, z: 0, r: 1.08 }, { x: 0, z: 0, r: 1.02 }, { x: -1.45, z: 0, r: 1.08 }];
      return [[0, 0], [1.45, 0], [0.5, 0.4], [-1, -0.5]].every(([x, z]) => {
        const out = vp.pushOutOfCircles(x!, z!, circles);
        // Out of the union, not handed circle to circle back to
        // the centre.
        return circles.every((c) => Math.hypot(out.x - c.x, out.z - c.z) >= c.r + 0.38 - 1e-9) &&
          Number.isFinite(out.x + out.z);
      }) && vp.pushOutOfCircles(9, 9, circles).x === 9;
    })());
  check("the driven sweep names every class reachable on wheels",
    (() => {
      const sweep = game.slice(game.indexOf("const collideDrivenPeople"),
        game.indexOf("const enterWater"));
      return ["peds.slice", "allVendors()", "fairPeople", "police", "allPerformers()",
        "busStopPeople", "dogs", "ejected", "ballplayers", "eventPeople",
        "iceCreamTruck?.customers", "bodegaCats", "fareState?.phase"]
        .every((name) => sweep.includes(name)) &&
        sweep.includes("vehicleHitDamage(speed)") &&
        sweep.includes("hitting ${q.label} with a vehicle") &&
        game.includes("chaseStopDistance(driving)") &&
        game.includes("eventPeople.push");
    })());
  // 2026-12-21: the FARE pill and a toast saying the same name, and
  // a flickering strip of doubled windows on West 46th.
  const st = await import("../client/src/structures");
  check("partial coplanar walls separate by level, detailed wall keeps the plane",
    (() => {
      const walls = [{ key: "part", rank: 4200 }, { key: "tower", rank: 600 },
        { key: "party", rank: 300 }, { key: "clear", rank: 100 }];
      const off = st.coplanarWallOffsets(walls,
        [["part", "tower"], ["tower", "party"], ["part", "party"]]);
      return !off.has("part") && !off.has("clear") &&
        off.get("tower") === -0.12 && off.get("party") === -0.24 &&
        // A chain never puts two fighting walls on one depth, and
        // recessing keeps storefront planes (0.27 m out) proud.
        [...off.values()].every((v) => v < 0 && v >= -0.48) &&
        st.coplanarWallOffsets(walls, []).size === 0;
    })());
  check("one fare pill, toasts only for what the pill lacks",
    !game.includes("Fare waiting at") &&
    !game.includes("and step on it") &&
    game.includes("coplanarWallOffsets(") &&
    // Wall conflicts are computed in tileAnalysisWorker.ts now
    // (2027-01-02 worker pass); game.ts consumes the result.
    game.includes("analyzeTileWalls") && game.includes("analysis.conflictPairs") &&
    app.includes("missionBanner && hud?.fare"));
  // 2026-12-21: bail a fast car and it barrels on — people, riders,
  // buildings and furniture must answer, with witnessed heat, or
  // the empty seat is a free way through a crowd.
  check("a bailed car hits people and things at driven prices, no bail exploit",
    vp.peopleSweepApplies("rollout", 30 * MPH) && vp.peopleSweepApplies("driven", 30 * MPH) &&
    !vp.peopleSweepApplies("rollout", 0.3) && !vp.peopleSweepApplies("shoved", 12) &&
    !vp.peopleSweepApplies("traffic", 12) && !vp.peopleSweepApplies("kinematic", 12) &&
    !vp.peopleSweepApplies("rollout", Number.NaN) &&
    // Witnessed crash heat is the driven number, never a discount,
    // and police eyes always cost more than an empty street.
    vp.driverlessCrashReport("building", 1).police === 0.75 + 0.55 &&
    vp.driverlessCrashReport("car", 0.5).police > vp.driverlessCrashReport("car", 0.5).crowd &&
    vp.driverlessCrashReport("car", 0.5).crowd > vp.driverlessCrashReport("car", 0.5).none &&
    vp.driverlessCrashReport("prop", 9).police === vp.driverlessCrashReport("prop", 1).police &&
    (() => {
      const sweep = game.slice(game.indexOf("const collideDrivenPeople"),
        game.indexOf("const enterWater"));
      return game.includes("for (const r of rolling) collideDrivenPeople(r.prev, r.car)") &&
        sweep.includes("came back for you") &&
        sweep.includes("with a driverless car") &&
        game.includes("driverlessCrashReport(kind, s)") &&
        game.includes("o.car === driving || !!o.car.rollOut") &&
        game.includes("roll.crashAt = gameplayTime");
    })());
  // 2026-12-21, same day, the other half: "too easy to get hit by
  // your own car after bailing, it should still be possible, but it
  // happens too easily now." Replayed frame by frame with the
  // shipped arithmetic — widened spots, run-off, roll-out, grace,
  // shoulder-aside, relative-speed damage. The old rules hit in
  // about a quarter second on a stick press toward the car (which
  // side you land on is the curb rule's coin flip), half a second
  // on a drift, inside one on a hard turn.
  const surf = await import("../client/src/surfaces");
  const bailSim = (o: {
    mph: number; ang?: number; lat?: number; desired?: { x: number; z: number };
    kind?: "car" | "bus" | "two-wheeler"; standInPath?: boolean;
  }) => {
    const dt = 1 / 60, kind = o.kind ?? "car";
    const car = { x: 0, z: 0, rot: 0, vx: o.lat ?? 0, vz: o.mph * MPH, angVel: (o.ang ?? 0) * 0.55 };
    const spots = em.movingExitOffsets(surf.vehicleExitOffsets(kind),
      Math.hypot(car.vx, car.vz), car.vz);
    const first = spots[0]!;
    let p = o.standInPath ? { x: 0, z: 14 } : { x: first.side, z: first.along };
    let pv = o.standInPath ? { x: 0, z: 0 } : em.playerExitVelocity(car.vx, car.vz);
    const circles = () => {
      const fx = Math.sin(car.rot), fz = Math.cos(car.rot);
      return (kind === "car"
        ? [[1.45, 1.08], [0, 1.02], [-1.45, 1.08]]
        : kind === "bus"
        ? [[4.9, 1.38], [2.45, 1.38], [0, 1.38], [-2.45, 1.38], [-4.9, 1.38]]
        : [[0.72, 0.44], [0, 0.41], [-0.72, 0.44]] as [number, number][])
        .map(([a, r]) => ({ x: car.x + fx * a, z: car.z + fz * a, r }));
    };
    let t = 0, armed = !!o.standInPath, everClear = false, hurt = 0, shoved = false;
    while (t < 8) {
      if (!o.standInPath) {
        if (Math.hypot(pv.x, pv.z) > 0.3) pv = em.stepPlayerExit(pv, o.desired ?? { x: 0, z: 0 }, dt);
        else pv = o.desired ?? { x: 0, z: 0 };
        p = { x: p.x + pv.x * dt, z: p.z + pv.z * dt };
      }
      const prev = { vx: car.vx, vz: car.vz };
      car.x += car.vx * dt; car.z += car.vz * dt; car.rot += car.angVel * dt; t += dt;
      const rolled = em.stepVehicleRollOut(car, kind, dt);
      car.vx = rolled.vx; car.vz = rolled.vz; car.angVel = rolled.angVel;
      if (kind === "two-wheeler" && Math.hypot(car.vx, car.vz) < em.TOPPLE_MPS) break;
      const body = circles();
      const gap = Math.min(...body.map((c) => Math.hypot(p.x - c.x, p.z - c.z) - (c.r + 0.38)));
      if (gap > em.BAIL_CLEAR_M) everClear = true;
      if (!armed && em.bailGraceOver(t, everClear)) armed = true;
      if (Math.hypot(prev.vx, prev.vz) > 2 && gap < 0) {
        const dmg = armed ? em.ownVehicleHitDamage({ x: prev.vx, z: prev.vz }, pv) : 0;
        if (dmg) { hurt = Math.max(hurt, dmg); break; }
        const clear = vp.pushOutOfCircles(p.x, p.z, body);
        if (clear.x !== p.x || clear.z !== p.z) shoved = true;
        p = clear;
      }
      if (rolled.stopped) break;
    }
    return { hurt, armed, shoved, p, car };
  };
  // Hours later, the other verdict: "now when the vehicle hits
  // you its not sensitive enough, before it happened every time,
  // now i have to deliberately do it, it needs to be in between
  // the two." The 0.9 s AND clearance grace hit in none of these
  // twenty-six; the doorstep build before it hit in fifteen. The
  // door moment alone must keep every normal bail safe and let
  // everything that runs back into the vehicle connect.
  check("a normal bail is safe at any speed, on any vehicle",
    // No input, away, forward, back, diagonal away, a moderate
    // turn, a drift the other way, walking toward a car at city
    // speed (it pulls away), a highway bail (it is gone), bike and
    // bus left alone. Armed again in every one — safe because the
    // geometry is safe, never parked immunity.
    [{ mph: 15 }, { mph: 30 }, { mph: 60 },
     { mph: 30, desired: { x: 4.3, z: 0 } },
     { mph: 60, desired: { x: 8.6, z: 0 } },
     { mph: 30, desired: { x: 6, z: -6 } },
     { mph: 30, desired: { x: -8.6, z: 0 } },
     { mph: 30, desired: { x: 0, z: 8.6 } },
     { mph: 30, desired: { x: 0, z: -8.6 } },
     { mph: 30, lat: -7 }, { mph: 30, ang: 2.2 }, { mph: 30, ang: -1.4 },
     { mph: 25, kind: "two-wheeler" as const },
     { mph: 30, kind: "bus" as const }]
      .every((o) => { const r = bailSim(o); return r.hurt === 0 && r.armed; }) &&
    // The clock alone: clear at any point gets the door moment, a
    // squeeze that never was clear gets longer, and neither is
    // forever — no clearance test at expiry to disarm a hit.
    !em.bailGraceOver(0.2, true) && em.bailGraceOver(0.3, true) &&
    !em.bailGraceOver(0.5, false) && em.bailGraceOver(0.8, false) &&
    !em.bailGraceOver(Number.NaN, true));
  check("running back into your own vehicle connects, no deliberation needed",
    // Sprinting into it at street speeds and in reverse, cutting
    // diagonally into its line, a drift across it, a hard turn's
    // arc finding you, a slow car walked into, and the two-wheeler
    // and bus versions. Every one shouldered harmlessly through
    // under the long grace.
    [{ mph: 15, desired: { x: 4.3, z: 0 } },
     { mph: 15, desired: { x: 8.6, z: 0 } },
     { mph: 30, desired: { x: 8.6, z: 0 } },
     { mph: 10, desired: { x: 8.6, z: 0 } },
     { mph: -15, desired: { x: 8.6, z: 0 } },
     { mph: 30, desired: { x: 6, z: 6 } },
     { mph: 30, lat: 7 }, { mph: 30, ang: -2.2 },
     { mph: 25, kind: "two-wheeler" as const, desired: { x: 4.3, z: 0 } },
     { mph: 25, kind: "two-wheeler" as const, desired: { x: 8.6, z: 0 } },
     { mph: 15, kind: "two-wheeler" as const, desired: { x: 8.6, z: 0 } },
     { mph: 30, kind: "bus" as const, desired: { x: 8.6, z: 0 } }]
      .every((o) => bailSim(o).hurt > 5));
  check("your own car still hits you when you put yourself in it",
    // Planted in its line after the bail: a real hit at a real
    // price, and standing in front of 30 mph costs about what the
    // absolute-speed rule always charged. A parallel brush at
    // nearly its own pace is a shove, not a run-over.
    bailSim({ mph: 30, standInPath: true }).hurt > 10 &&
    em.ownVehicleHitDamage({ x: 0, z: 30 * MPH }, { x: 0, z: 0 }) > 28 &&
    em.ownVehicleHitDamage({ x: 0, z: 15 * MPH }, { x: 0, z: 0 }) > 10 &&
    em.ownVehicleHitDamage({ x: 0, z: 13 }, { x: 0, z: 12 }) === 0 &&
    em.ownVehicleHitDamage({ x: 0, z: 13 }, { x: 0, z: -8.6 }) === 38 &&
    em.ownVehicleHitDamage({ x: Number.NaN, z: 9 }, { x: 0, z: 0 }) === 0 &&
    // Nobody else got a grace: the sweep and the street's damage
    // curve are untouched, and the player rule lives inside it.
    vp.peopleSweepApplies("rollout", 30 * MPH) &&
    vp.vehicleHitDamage(30 * MPH) >= 130 &&
    game.includes("bailGraceOver(car.rollOut.bailT ?? 0, !!car.rollOut.playerClear)") &&
    game.includes("ownVehicleHitDamage({ x: prev.vx, z: prev.vz }, mine)"));
  check("a moving exit lands wider and never in its own path",
    (() => {
      const car = surf.vehicleExitOffsets("car");
      const fast = em.movingExitOffsets(car, 30 * MPH, 30 * MPH);
      const back = em.movingExitOffsets(car, 12 * MPH, -12 * MPH);
      const bike = em.movingExitOffsets(surf.vehicleExitOffsets("two-wheeler"), 25 * MPH, 25 * MPH);
      return Math.abs(fast[0]!.side) > 3.1 &&              // jumped clear, not doorstep
        !fast.some((o) => o.side === 0 && o.along > 0) &&  // never dead ahead
        fast.some((o) => o.side === 0 && o.along < 0) &&   // trailing resort kept
        !back.some((o) => o.side === 0 && o.along < 0) &&  // reverse: never behind it
        Math.abs(bike[0]!.side) > 0.44 + 0.38 + 0.6 &&     // real air off two wheels
        fast.some((o) => o.side === -2.4) &&                // tight decks keep the old spots
        em.movingExitOffsets(car, 1, 1) === car &&          // a creep is the shipped exit
        game.includes("blocked: bodyworkAt(x, z)") &&
        game.includes("momentum ? exitSpeed : 0");
    })());
  // 2026-12-21: "if a vehicle runs over dog poop it should
  // squish, not just shoes." The tires decide, not the bodywork.
  const wh = await import("../client/src/wheels");
  check("a tire squishes what it covers and a straddle leaves it standing",
    (() => {
      const r = 0.18;
      const carRun = (x: number, z = 0) =>
        wh.tireOver({ x: 0, z: -3, rot: 0 }, { x: 0, z: 3, rot: 0 }, "car", x, z, r);
      const east = (x: number, z: number) => wh.tireOver(
        { x: -3, z: 0, rot: Math.PI / 2 }, { x: 3, z: 0, rot: Math.PI / 2 }, "car", x, z, r);
      const back = wh.tireOver({ x: 0, z: 3, rot: 0 }, { x: 0, z: -3, rot: 0 },
        "car", 0.83, 0, r);
      const bike = (x: number) => wh.tireOver(
        { x: 0, z: -2, rot: 0 }, { x: 0, z: 2, rot: 0 }, "bicycle", x, 0, r);
      const shape = wh.tireSquishShape(0.12, 8, 1);
      const block = game.slice(game.indexOf("// The tire (wheels.ts)"),
        game.indexOf("// The step. Points"));
      return !!carRun(0.83) && !!carRun(-0.83) &&       // either wheel
        !carRun(0) &&                                    // straddled: standing
        !!carRun(0.83 + 0.28) && !carRun(0.83 + 0.4) &&  // tread plus pile, no more
        !!east(0, -0.83) && !east(0, 0) &&               // the frame turns with it
        // A fast frame cannot tunnel over the pile between poses.
        !!wh.tireOver({ x: 0, z: -1.6, rot: 0 }, { x: 0, z: 1.6, rot: 0 }, "car", 0.83, 0.4, r) &&
        back != null && back.dirZ < -0.99 &&             // reverse smears backwards
        !!bike(0) && !bike(0.3) &&                       // one finger of rubber
        !!wh.tireOver({ x: 0, z: -2, rot: 0 }, { x: 0, z: 2, rot: 0 }, "scooter", 0.2, 0, r) &&
        !!wh.tireOver({ x: 0, z: -2, rot: 0 }, { x: 0, z: 2, rot: 0 }, "motorcycle", 0, 0, r) &&
        !!wh.tireOver({ x: 0, z: -3, rot: 0 }, { x: 0, z: 3, rot: 0 }, "bus", 1.18, 2, r) &&
        !wh.tireOver({ x: 0, z: -3, rot: 0 }, { x: 0, z: 3, rot: 0 }, "bus", 0, 2, r) &&
        !!wh.tireOver({ x: 0, z: -3, rot: 0 }, { x: 0, z: 3, rot: 0 }, "police", 0.92, 0, r) &&
        !!wh.tireOver({ x: 0, z: -3, rot: 0 }, { x: 0, z: 3, rot: 0 }, "softee", 1.0, 0, r) &&
        !!wh.tireOver({ x: 0, z: -2, rot: 0 }, { x: 0, z: 2, rot: 0 }, "citibike", 0, 0, r) &&
        // Parked is parked, and a teleport is not a journey.
        !wh.tireOver({ x: 0, z: 0, rot: 0 }, { x: 0, z: 0, rot: 0 }, "car", 0.83, 0, r) &&
        !wh.tireOver({ x: 0, z: -40, rot: 0 }, { x: 0, z: 40, rot: 0 }, "car", 0.83, 0, r) &&
        !wh.tireOver({ x: Number.NaN, z: 0, rot: 0 }, { x: 0, z: 3, rot: 0 }, "car", 0.83, 0, r) &&
        // Flatter than a shoe (0.32), drawn out along the tread; a
        // bicycle cuts narrower and shallower, speed stretches the
        // smear, and a second pass finishes it.
        shape.height < 0.2 && shape.along > 1.8 && shape.smear > 1 &&
        wh.tireSquishShape(0.035, 8, 1).across < shape.across &&
        wh.tireSquishShape(0.035, 8, 1).height > shape.height &&
        wh.tireSquishShape(0.12, 16, 1).smear > wh.tireSquishShape(0.12, 2, 1).smear &&
        wh.tireSquishShape(0.12, 8, 2).height < shape.height &&
        // Every road family is in the sweep, and it costs nobody
        // points, health or heat.
        block.includes("dynamicCars") && block.includes("trafficCars") &&
        block.includes("police") && block.includes("buses") &&
        block.includes("motoTraffic") && block.includes("cyclists") &&
        !block.includes("addScore") && !block.includes("damagePlayer") &&
        !block.includes("addWanted") &&
        game.includes("if (!hit.tirePasses)");
    })());
  check("the bottom menu's state survives a phone panel and every message has an X",
    app.includes("if (!compactHud)\n        setCardState") &&
    (app.match(/aria-label="Close this message"/g) ?? []).length === 2 &&
    app.includes("placeNoticeAnchor") &&
    game.includes("noticeAt = at ?? null") &&
    game.includes("dismissedNotice = { text, until: gameplayTime + 10 }"));
}


{
  // 2026-12-21: "a giant dump of information ... feels like the
  // tech demo poc ... a polished panel for a production ready
  // game", with none of the good information removed. The guide
  // keeps its sticky pills, jump targets, phone/desktop heights
  // and toggle, and every family of fact that was in the dump.
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const theme = readFileSync(new URL("../client/src/theme.css", import.meta.url), "utf8");
  const guide = app.slice(app.indexOf('id="info-panel"'),
    app.indexOf("{/* Go: any city address"));
  check("the City Guide is organized, not a dump",
    guide.includes(">City Guide<") &&
    !guide.includes("This city is the real one") &&
    ["How the city works", "Streets & traffic", "Buildings & landmarks",
      "Weather &amp; water", "Street life, within about a mile", "Traffic &amp; harbor",
      "Near you", "Score & resets", "Taxi fares", "Broke is never a dead end",
      "Small stakes", "Neighborhood passport", "Getting around",
      "Rides &amp; GPS", "Flying", "Sources & credits", "Estimates & gameplay",
      "Real facades", 'title="About"', "Performance details"]
      .every((h) => guide.includes(h)) &&
    (guide.match(/GuideStat/g) ?? []).length >= 7 &&
    theme.includes(".guide-facts > p") && theme.includes(".guide-list > li"));
  check("no information left the guide in the cleanup",
    ["Tottenville", "fitted to their mapped walls", "ODbL", "2026-11-18.0", "OSRM",
      "no free live signal feed", "slowest frame", "Refresh covers your current",
      "FloodNet", "LinkNYC", "GreenThumb", "anything unavailable is left out",
      "Mapillary", "carries over between visits", "withdraw $60", "hotel rooms",
      "beat a crosstown", "1.7 km", "PLUTO", "Cart food can be eaten", "sax player",
      "parachute", "Nuts 4 Nuts", "Photograph credits", "St. James",
      "Multiplayer is planned", "graphics quality adjusted", "Citi Bike:",
      "MTA service alerts", "311 within", "Beach water", "Reset everything"]
      .every((fact) => guide.includes(fact)));
  check("guide pills, jumps, heights and toggles are untouched",
    guide.includes("sticky -top-4") && guide.includes("style={titleGuideOpen ? undefined : tallPanel}") &&
    ["info-season", "info-live", "info-progress", "info-money", "info-passport",
      "info-controls", "info-sources"]
      .every((id) => guide.includes(`GuideHeading id="${id}"`) && app.includes(`"${id}"`)) &&
    guide.includes('id="info-overview"') &&
    app.includes("* 0.74") &&
    app.includes('openGuideSection("info-progress")') &&
    app.includes('toggledPanel(panel, "info")') &&
    // Empty feed groups leave no orphan heading behind.
    guide.includes("liveQuery.data.nearby.trafficSpeeds ||") &&
    guide.includes("liveQuery.data.nearby.linkNyc ||"));
}

{
  // 2026-12-21, second guide pass: "why is areas to explore the only
  // one in blue / the pills you scroll to should be highlighted / 3
  // more pills ... a lot of the copy feels like a poc/tech demo/ai
  // like 'the 1999 idea'". Eight pills in reading order, the section
  // on screen lit, one color for the overview stats, and the same
  // facts in shipped-game copy.
  const { activeStickySection } = await import("../client/src/hudLayers");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const guide = app.slice(app.indexOf('id="info-panel"'),
    app.indexOf("{/* Go: any city address"));
  // A panel shaped like the real one: a short Season right above a
  // long Right now, and a Sources too short to reach the reading
  // line before the scroll runs out.
  const sections = [
    { id: "info-overview", top: 150 }, { id: "info-season", top: 900 },
    { id: "info-live", top: 1030 }, { id: "info-progress", top: 2200 },
    { id: "info-money", top: 2600 }, { id: "info-passport", top: 3200 },
    { id: "info-controls", top: 3900 }, { id: "info-sources", top: 5500 },
  ];
  const at = (scrollTop: number, list = sections) => activeStickySection({
    sections: list, scrollTop, headerHeight: 140, clientHeight: 700, scrollHeight: 5800 });
  check("the lit guide pill is the section on screen",
    at(0) === "info-overview" &&
    // Every pill jump (heading 8px below the header) lights its own
    // pill, the short Season included, never the next section's.
    sections.slice(1, -1).every((s) => at(s.top - 140 - 8) === s.id) &&
    at(865) === "info-season" && at(866) === "info-live" &&
    // Sources can never reach the line; the end of the scroll, which
    // is where its jump clamps to, is Sources.
    at(5097) === "info-controls" && at(5100) === "info-sources" &&
    // Before the game has a HUD the player sections are absent, and
    // the highlight walks what is actually there.
    at(2000, sections.filter((s) =>
      !["info-progress", "info-money", "info-passport"].includes(s.id))) === "info-live" &&
    activeStickySection({ sections: [], scrollTop: 0, headerHeight: 140,
      clientHeight: 700, scrollHeight: 5800 }) === null);
  check("eight guide pills fill the header and the stats share a color",
    ["Overview", "Season", "Right now", "Your city", "Money", "Passport",
      "Controls", "Sources"].every((label, i, all) =>
        app.indexOf(`"${label}"`) > (i ? app.indexOf(`"${all[i - 1]}"`) : 0)) &&
    guide.includes("grid grid-cols-4") && guide.includes("aria-current") &&
    guide.includes("onScroll") && app.includes("guideSectionOnScreen") &&
    app.includes('id === "info-overview" ? 0') &&
    // No stat in the overview row carries a color of its own; health
    // and cash keep the semantic colors the HUD itself uses.
    !guide.slice(guide.indexOf('id="info-overview"'),
      guide.indexOf("A living map")).includes("tone=") &&
    guide.includes('label="health" tone=') && guide.includes('label="cash" tone='));
  check("the guide copy reads like a shipped game, facts intact",
    !["1999", "melted candles", "Crazy Taxi", "simulated", "Re-pull",
      "tile-build", "tiles built", "procedural", "plug in", "stage by stage",
      "tech demo", "not wired", "need keys", "frozen bagel", "plane envelope",
      "colours", "game-scale", "starting bonus", "Asking the city"]
      .some((phrase) => guide.includes(phrase)) &&
    ["All five boroughs, updated with real city data",
      "About this data", "Flight safety rules always apply",
      "never\n                  represent a real person's home",
      "Real World: New York City is an open-world game",
      "fire-dispatch data is published too late", "TLC meter",
      "1.7 km", "$75", "75 points", "$6 a cone", "$40 discovery flight"]
      .every((fact) => guide.includes(fact)));
}

{
  // 2026-12-21: "lets add shift gas, document it, and ctrl for
  // crouch, it will feel like a more polished game like halo... also
  // i found a bug which sort of comes from my CS bunny hop days, hold
  // down space = bunny hop". Space keydown never checked auto-repeat.
  // One press is one jump, Shift is gas, and crouch is a verb with a
  // body, a speed, a headroom and consequences, not a pose.
  const {
    CROUCH_HEADROOM_M, CROUCH_SPEED, JUMP_BUFFER_MS, STAND_HEADROOM_M,
    TIPTOE_SPEED, WALK_SPEED, RUN_SPEED,
    ceilingBlocksStanding, crouchEase, crouchEvasionBonus,
    detectionRanges, footTopSpeed, headroomM, isLowProfile, jumpPress,
    stepCrouchBlend, stepTiptoeBlend,
  } = await import("../client/src/footwork");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  check("holding Space is one jump, never a bunny hop",
    // The bug itself: a repeat on the ground, in the air, anywhere.
    jumpPress({ repeat: true, canJump: true, grounded: true }) === "ignore" &&
    jumpPress({ repeat: true, canJump: true, grounded: false }) === "ignore" &&
    jumpPress({ repeat: false, canJump: true, grounded: true }) === "jump" &&
    // A fresh press a beat before landing is remembered, once.
    jumpPress({ repeat: false, canJump: true, grounded: false }) === "buffer" &&
    JUMP_BUFFER_MS > 0 && JUMP_BUFFER_MS <= 200 &&
    // No verb, no buffer: Space in a car is the brake, not a stored hop.
    jumpPress({ repeat: false, canJump: false, grounded: true }) === "ignore" &&
    jumpPress({ repeat: false, canJump: false, grounded: false }) === "ignore" &&
    game.includes("doJump(e.repeat)") &&
    game.includes("jumpBufferedUntil = 0; doJump();") &&
    // The jump itself is the shipped one, indoors and out.
    game.includes("vy = interiorState || transitState ? 5.8 : 7.4;"));
  check("crouch drops fast, rises slower, and ducks real headroom",
    stepCrouchBlend(0, true, 0.16) === 1 &&
    stepCrouchBlend(1, false, 0.16) > 0 && stepCrouchBlend(1, false, 0.21) === 0 &&
    stepCrouchBlend(0.5, true, 0) === 0.5 &&
    crouchEase(0) === 0 && crouchEase(1) === 1 && crouchEase(0.5) === 0.5 &&
    CROUCH_SPEED < 4.3 / 2 + 0.1 &&
    // Standing collision is the shipped 2.2 to the centimetre; only a
    // body actually down asks for less.
    STAND_HEADROOM_M === 2.2 && headroomM(0) === 2.2 && headroomM(0.5) === 2.2 &&
    headroomM(1) === CROUCH_HEADROOM_M && CROUCH_HEADROOM_M < 2.2 &&
    !isLowProfile(0.55) && isLowProfile(0.56) &&
    // A 1.9 m underside: ducked under, and it keeps you down. A 2.4 m
    // one was always walkable, a 1.4 m one never let anyone in, and
    // the roof you are standing on is not a ceiling.
    ceilingBlocksStanding(1.9, 20, 0) && !ceilingBlocksStanding(2.4, 20, 0) &&
    !ceilingBlocksStanding(1.4, 20, 0) && !ceilingBlocksStanding(1.9, 20, 19.6) &&
    ceilingBlocksStanding(11.9, 30, 10) &&
    game.includes("headroomM(crouchBlend)") && game.includes("lowCeilingHere()"));
  check("low and quiet is noticed from less far, never not at all",
    equal(detectionRanges(false), { civilian: 26, policeSaw: 72, officerSaw: 48,
      carClose: 13, carLos: 68, officerClose: 12, officerLos: 55 }) &&
    Object.entries(detectionRanges(true)).every(([k, v]) =>
      v > 5 && v < detectionRanges(false)[k as keyof ReturnType<typeof detectionRanges>]) &&
    crouchEvasionBonus(true, 0) > 0 && crouchEvasionBonus(true, CROUCH_SPEED) > 0 &&
    crouchEvasionBonus(true, 8.6) === 0 && crouchEvasionBonus(false, 0) === 0 &&
    // On foot only, both places: a crouched driver is a car.
    (game.match(/detectionRanges\(!driving && isLowProfile\(crouchBlend\), tiptoeNow\)/g) ?? []).length === 2 &&
    game.includes("Low and quiet"));
  check("speedy tiptoe: faster crawl, slower quieter sprint, low pose",
    // The speed ladder, exact at the ends of both blends.
    CROUCH_SPEED < WALK_SPEED && WALK_SPEED < TIPTOE_SPEED &&
    TIPTOE_SPEED < RUN_SPEED &&
    footTopSpeed(false, 0, 0) === WALK_SPEED &&
    footTopSpeed(true, 0, 0) === RUN_SPEED &&
    footTopSpeed(false, 1, 0) === CROUCH_SPEED &&
    footTopSpeed(true, 1, 1) === TIPTOE_SPEED &&
    // Gathering and settling are eased, never steps: half-blends
    // land strictly between the gaits they join.
    footTopSpeed(true, 1, 0.5) > CROUCH_SPEED &&
    footTopSpeed(true, 1, 0.5) < TIPTOE_SPEED &&
    footTopSpeed(true, 0.5, 1) > TIPTOE_SPEED &&
    footTopSpeed(true, 0.5, 1) < RUN_SPEED &&
    stepTiptoeBlend(0, true, 0.16) === 1 &&
    // Stealth trade: every tiptoe range between crawl and standing,
    // half the evasion bonus at tiptoe speed, none at sprint speed.
    Object.entries(detectionRanges(true, true)).every(([k, v]) =>
      v > detectionRanges(true)[k as keyof ReturnType<typeof detectionRanges>] &&
      v < detectionRanges(false)[k as keyof ReturnType<typeof detectionRanges>]) &&
    crouchEvasionBonus(true, TIPTOE_SPEED, true) ===
      crouchEvasionBonus(true, CROUCH_SPEED) / 2 &&
    crouchEvasionBonus(true, RUN_SPEED, true) === 0 &&
    // Shift+Ctrl and RUN+CROUCH are the same gait: run held (touch
    // toggle or Shift) through a crouch however it was entered.
    game.includes("tiptoeNow = crouchedNow && running") &&
    game.includes("footTopSpeed(running, crouchBlend, tiptoeBlend)") &&
    game.includes("const tip = duck * crouchEase(tiptoeBlend)") &&
    app.includes("running || verbHeld.run || !!hud?.tiptoe") &&
    app.includes("speedy tiptoe"));
  check("shift gas, ctrl crouch and the touch toggle are wired and documented",
    // Gas keeps W and Up and gains both Shifts; Space still brakes and
    // reverses with S and Down, and steering is untouched.
    game.includes('keyActive("KeyW") || keyActive("ArrowUp") ||\n      keyActive("ShiftLeft") || keyActive("ShiftRight")') &&
    game.includes('keyActive("KeyS") || keyActive("ArrowDown") || keyActive("Space")') &&
    game.includes('"ControlLeft", "ControlRight", "KeyC"') &&
    game.includes('keys.has("ControlLeft")') &&
    // The body: hips down, knees bent, lean, eyes up, camera settled,
    // and nowhere the body is spoken for.
    game.includes("0.94 - duck * 0.34") && game.includes("const thigh = -1.12 + tip * 0.24, knee = 1.78 - tip * 0.4") &&
    game.includes("duck * 0.44") && game.includes("target.y -= duck * 0.36") &&
    game.includes("!swimming && !climbState && !cycloneRide && !wheelRide && !seatState") &&
    game.includes("setCrouch: (crouch) => { crouchHeld = crouch; }") &&
    app.includes("CROUCH") && app.includes('aria-label="Crouch"') &&
    // 48 + 10 + 56 + 10 + 72 + the 16px edge, beside a 118px stick at
    // 16: the thumb row still fits a 360px phone without touching it.
    16 + 118 + 48 + 10 + 56 + 10 + 72 + 16 <= 360 &&
    // The guide names every pedal and both new verbs, panel intact.
    ["W, Up or Shift — gas", "S, Down or Space — brake, and keep holding to reverse",
      "A and D or Left and Right — steer", "CROUCH, Ctrl or C — crouch",
      "holding Space will not bunny-hop", "let go and press again",
      "Shift is the fast key everywhere", "R recovers a wedged vehicle",
      "crouch low and quiet"].every((line) => app.includes(line)) &&
    app.includes("grid grid-cols-4") && app.includes('id="info-controls"'));
}

{
  // "i have never seen a case where R does anything actually"
  // (2026-12-21). It was vehicle-only and silent: dead on foot,
  // overwritten every frame in a cab, invisible stopped on a road,
  // and out of range in a park. R answers in every context now, and
  // a panel pauses the world behind a scrim instead of letting it
  // run — or crawl in slow motion — under the sheet.
  const { RECOVERY_RADII, recoveryDecision, recoveryLandedMessage, recoveryLevelScore } =
    await import("../client/src/recovery");
  const { worldPaused } = await import("../client/src/hudLayers");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const base = {
    started: true, down: false, flying: false, parachuting: false, onRide: false,
    climbing: false, swimming: false, driving: false, passenger: false,
    vehicleInWater: false, interior: false, interiorBusy: false,
    transit: null, airborne: false,
  } as const;
  const kind = (over: object) => recoveryDecision({ ...base, ...over }).kind;
  check("R resets where a reset is honest",
    kind({}) === "foot" &&
    kind({ driving: true }) === "vehicle" &&
    kind({ interior: true }) === "interior" &&
    kind({ transit: "station" }) === "station" &&
    // Wanted is not a gate anywhere in the decision: the stars come
    // with you, and a soft-lock while wanted is still a soft-lock.
    !("wanted" in base));
  check("R refuses out loud where it would erase a consequence",
    [
      { flying: true }, { parachuting: true }, { onRide: true }, { climbing: true },
      { swimming: true }, { driving: true, vehicleInWater: true },
      // The cab: ride kinematics overwrote the old reset every frame.
      { driving: true, passenger: true },
      { interior: true, interiorBusy: true },
      { transit: "train" }, { transit: "bus" }, { transit: "tram" }, { transit: "ferry" },
      { transit: "waitingBus" }, { transit: "waitingTram" }, { transit: "waitingFerry" },
      { airborne: true },
    ].every((over) => {
      const d = recoveryDecision({ ...base, ...over });
      return d.kind === "refuse" && d.message.length > 20;
    }) &&
    // Only the respawn beat and the attract screen own the key outright.
    kind({ down: true }) === "none" && kind({ started: false }) === "none" &&
    // Water outranks the wheel, the air outranks everything under it.
    (() => { const d = recoveryDecision({ ...base, driving: true, passenger: true, vehicleInWater: true });
      return d.kind === "refuse" && d.message.includes("river"); })());
  check("a reset says where it landed, even when you were there already",
    recoveryLandedMessage("vehicle", "West 42nd Street", 18).includes("West 42nd Street") &&
    recoveryLandedMessage("vehicle", "West 42nd Street", 0.4).includes("Already") &&
    recoveryLandedMessage("foot", null, 30).includes("nearest street") &&
    recoveryLandedMessage("vehicle", null, 30, true).includes("engine is still gone") &&
    // The park and the beach get a second, wider search.
    RECOVERY_RADII[0] === 130 && RECOVERY_RADII[1] > 300 &&
    // A walkway at your level beats the street under it; a roof with
    // no deck nearby still finds that street.
    recoveryLevelScore(12, 30, 30) < recoveryLevelScore(4, 0, 30) &&
    Number.isFinite(recoveryLevelScore(20, 0, 30)));
  check("R is wired in every context, and the wedged button sees Space",
    game.includes('if (e.code === "KeyR" && !e.repeat) recoverPlayer();') &&
    !game.includes('!e.repeat && driving) resetCarToRoad()') &&
    game.includes("resetFootToStreet") && game.includes("Back at the door of") &&
    game.includes("Back on the mezzanine") && game.includes("RECOVERY_NO_ROAD") &&
    // Upright, not just stopped; the button announces like the key;
    // gravity's automatic recovery stays silent.
    game.includes("car.pitch = 0; car.roll = 0;") &&
    game.includes("resetCarToRoad(true)") && game.includes("car.vy = 0; car.unsupportedT = 0; resetCarToRoad();") &&
    // Space stopped is reverse, so holding it against a wall is wedged.
    game.includes("const wantMove = gas || brake;") &&
    app.includes("R — recovery, and it always answers") &&
    app.includes("It will not pull you out of the river"));
  check("a panel or the map pauses the world on mobile, and only mobile",
    worldPaused(true, true, true) && !worldPaused(true, false, true) && !worldPaused(false, true, true) &&
    // Desktop, by the player's call: panels cover some controls, the
    // rest and the keyboard work fine, nothing pauses or changes.
    !worldPaused(true, true, false) &&
    // PAUSE and Esc are the player asking outright: every screen.
    worldPaused(true, true, false, true) && worldPaused(true, false, true, true) &&
    !worldPaused(false, true, true, true) &&
    // The frame holds simulation, clock, streaming and input, draws
    // the preview, keeps the HUD clock real, and never spends the
    // reading minutes as one huge step on resume.
    game.includes("if (worldPaused(started, uiHold, phone, explicitPause)) {") &&
    game.includes("pausedHudAt") && game.includes("renderScene();") &&
    game.includes("if (worldPaused(started, uiHold, phone, explicitPause)) return;") &&
    // Nothing held survives the pause; sound holds; Live catches up.
    game.includes("if (phone || explicit || wasExplicit) resetGameInput();") && game.includes("audio.setDucked(worldPaused(started, held, phone, explicit))") &&
    game.includes('if ((phone || wasExplicit) && started && timeMode === "live") { liveTimer = 0; applyLive(); }') &&
    // Scrim under the panels and the top toggles, over the controls;
    // zoom and Earn quiet; the chip says it; the Guide documents it.
    app.includes("z-[24]") && app.includes("z-[26]") && (app.match(/❚❚ PAUSED/g) ?? []).length >= 3 &&
    (app.match(/pausedChip/g) ?? []).length >= 5 &&
    app.includes('paused ? "pointer-events-none opacity-45"') &&
    app.includes("pauses the city") && app.includes("Live time catches up") &&
    app.includes("On a desktop no panel pauses") && app.includes("COMPACT_DEVICE, pauseOpen)") &&
    // The button in the player's empty slot, the driving one, the
    // sheet, and Esc — P stays pickup.
    (app.match(/aria-label="Pause"/g) ?? []).length === 2 &&
    app.includes('aria-label="Paused"') && app.includes("Resume") &&
    app.includes('openGuideSection("info-controls", false)') &&
    app.includes('e.code !== "Escape"') && app.includes("P stays pickup") &&
    game.includes('e.code === "KeyP") pickupNearestItem()'));
}

{
  // Desktop pointer lock (2026-12-21), opt-in and off by default:
  // with capture turned on, click the city and the mouse or
  // trackpad is the camera, cursor hidden, Esc releases. Panels,
  // text and the map release cleanly; mobile never asks; a refusal
  // — or never opting in at all — leaves the drag camera.
  const { pointerLockLook, pointerLockWanted } = await import("../client/src/pointerLock");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const click = { started: true, mobile: false, uiHeld: false, locked: false, pointerType: "mouse", button: 0, enabled: true };
  check("only a plain desktop click on the live city captures the mouse",
    pointerLockWanted(click) &&
    // Default off: no explicit opt-in, no capture, same click.
    !pointerLockWanted({ ...click, enabled: undefined }) &&
    !pointerLockWanted({ ...click, enabled: false }) &&
    !pointerLockWanted({ ...click, mobile: true }) &&
    !pointerLockWanted({ ...click, uiHeld: true }) &&
    !pointerLockWanted({ ...click, started: false }) &&
    !pointerLockWanted({ ...click, locked: true }) &&
    !pointerLockWanted({ ...click, pointerType: "touch" }) &&
    !pointerLockWanted({ ...click, button: 2 }));
  check("captured look keeps the drag camera's signs and limits",
    // Mouse right turns right (camYaw down, as the drag has it),
    // mouse down looks down, pitch clamped to the shipped limits,
    // one wild event cannot spin the city, NaN moves nothing.
    pointerLockLook(0, 0.5, 100, 0).camYaw < 0 &&
    pointerLockLook(0, 0.5, -100, 0).camYaw > 0 &&
    pointerLockLook(0, 0.5, 0, 100).camPitch > 0.5 &&
    pointerLockLook(0, 1.1, 0, 5000).camPitch === 1.15 &&
    // Mouse up past level keeps going to the look-up floor, no lock.
    pointerLockLook(0, -1.0, 0, -5000).camPitch === -1.08 &&
    pointerLockLook(0, 0.21, 0, -200).camPitch < 0 &&
    Math.abs(pointerLockLook(0, 0.5, 100000, 0).camYaw) < 0.5 &&
    pointerLockLook(1, 0.5, Number.NaN, Number.NaN).camYaw === 1);
  check("lock releases for UI, refuses gracefully, and is documented",
    game.includes("el.requestPointerLock()") &&
    game.includes("asked?.catch(") &&
    game.includes("if (held && document.pointerLockElement === el) document.exitPointerLock();") &&
    game.includes("Mouse captured — move to look around") &&
    game.includes("Esc again pauses") &&
    // The drag camera is untouched under the same click.
    game.includes("camYaw -= action.dx * 0.0052;") &&
    app.includes("the mouse or trackpad becomes the camera, cursor hidden") &&
    app.includes("Chrome shows its own banner the first time") &&
    app.includes("Esc only frees the cursor"));
}

{ // Look up at the building (2026-12-23): pitch used to floor at
  // +0.04 rad, near level, so dragging up locked and a tower could
  // not be looked up at from its own door. Pitch now runs to a
  // worm's-eye -1.08; the orbit sinks the camera to a knee-high
  // ground floor and raises the gaze point instead of burying the
  // lens, while above level and in the air it is the shipped orbit.
  const cam = await import("../client/src/cameraStability");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const targetY = 2.5, groundY = 0, dist = 9.5;
  const level = cam.cameraOrbit(0, dist, targetY, groundY);
  const shipped = cam.cameraOrbit(0.21, dist, targetY, groundY);
  const up = cam.cameraOrbit(-0.55, dist, targetY, groundY);
  const full = cam.cameraOrbit(cam.CAMERA_PITCH_MIN, dist, targetY, groundY);
  const gazeDeg = (o: { y: number; lookY: number; horizontal: number }) =>
    Math.atan2(o.lookY - o.y, o.horizontal) * 180 / Math.PI;
  check("look-up pitch runs street to rooftop without a level lock",
    cam.CAMERA_PITCH_MIN < -1 && cam.CAMERA_PITCH_MAX === 1.15 &&
    cam.clampCameraPitch(-9) === cam.CAMERA_PITCH_MIN &&
    cam.clampCameraPitch(9) === cam.CAMERA_PITCH_MAX &&
    cam.clampCameraPitch(Number.NaN) === 0.21 &&
    // Above level the orbit is the shipped one exactly.
    Math.abs(shipped.y - (targetY + Math.sin(0.21) * dist)) < 1e-9 &&
    shipped.lookY === targetY && shipped.lift === 0 &&
    Math.abs(level.y - targetY) < 1e-9 && level.lookY === targetY &&
    // Dragging up sinks the camera to its ground floor, never under
    // it, and the gaze tilts up the facade instead.
    up.y === groundY + cam.CAMERA_GROUND_CLEARANCE && up.lift > 0 &&
    gazeDeg(up) > 24 && gazeDeg(full) > 48 &&
    full.y === groundY + cam.CAMERA_GROUND_CLEARANCE &&
    full.horizontal < dist * 0.55 &&
    // In the air the floor never binds: free-fly keeps the plain
    // orbit, gaze on the body, below it looking up included.
    (() => {
      const fly = cam.cameraOrbit(-1.08, 15, 100, 0);
      return fly.lift === 0 && Math.abs(fly.lookY - 100) < 1e-9 &&
        Math.abs(fly.y - (100 + Math.sin(-1.08) * 15)) < 1e-9;
    })() &&
    // No jump where the floor first touches: gaze and height move
    // continuously through the threshold.
    (() => {
      let prev = cam.cameraOrbit(0.05, dist, targetY, groundY);
      for (let p = 0.04; p >= cam.CAMERA_PITCH_MIN; p -= 0.01) {
        const o = cam.cameraOrbit(p, dist, targetY, groundY);
        if (Math.abs(o.y - prev.y) > 0.12 || Math.abs(o.lookY - prev.lookY) > 0.35) return false;
        prev = o;
      }
      return true;
    })() &&
    // Drag, pointer-lock, collision and gaze all read the one solve.
    game.includes("camPitch = clampCameraPitch(camPitch + action.dy * 0.004);") &&
    !game.includes("Math.max(0.04, Math.min(1.15, camPitch") &&
    game.includes("const orbit = cameraOrbit(camPitch, dist, target.y, groundY);") &&
    game.includes("cameraOrbit(pitch, d, target.y, groundY).y") &&
    game.includes("orbit.lookY + shakeY * 0.4") &&
    app.includes("drag up past level to look up a building from the pavement"));
}

{ // FISP facade materials (2026-12-23): the Local Law 11 filing is
  // the wall an inspector recorded, joined by tax lot. Glass is
  // never brick and stone is never glass; OTHER alone says nothing
  // and falls back to PLUTO/Commons/context.
  const { fispFacadeStyle } = await import("../client/src/facadeMaterials");
  const { facadeDef } = await import("../client/src/textures");
  const fisp = await import("../server/src/fisp");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const actions = readFileSync(new URL("../server/src/actions.ts", import.meta.url), "utf8");
  const style = (m: string, w: string, cls: string, year: number, height: number, kind = "yes") =>
    fispFacadeStyle({ m, w }, { cls, year, height, kind, r: 0.3 })?.styleId ?? null;
  check("filed materials dress the wall they describe",
    // Seagram (375 Park, 1958 office): metal and glass over stone trim.
    style("METAL; GLASS; NATURAL STONE; MASONRY", "STEEL FRAME", "O4", 1958, 157) === "glass-bronze" &&
    // 200 West Street: glass and metal curtain wall.
    style("GLASS; METAL", "CURTAIN WALL", "O4", 2010, 228)?.startsWith("glass-") &&
    // Chrysler cycle 9: masonry and natural stone, deco-era office.
    ["deco", "limestone", "brick-buff", "terracotta"].includes(
      style("MASONRY; NATURAL STONE; SHEET METAL", "OTHER", "O4", 1930, 319) ?? "") &&
    // Its superseded cycle 7/8 GLASS; OTHER must not glass a prewar tower.
    style("GLASS; OTHER", "GLASS; OTHER", "O4", 1930, 319) === null &&
    // The Dakota: stone and terra trim on buff brick.
    style("NATURAL STONE; TERRA COTTA; MASONRY", "MASONRY LOAD-BEARING WALL; STEEL FRAME", "D4", 1884, 40) === "brick-buff" &&
    // 432 Park: concrete and nothing else, punched residential panel.
    style("CONCRETE", "CONCRETE FRAME", "R4", 2015, 425) === "panel" &&
    // A brick elevator apartment and a terra cotta office stay masonry.
    ["apartment", "brick-buff", "brick-red"].includes(
      style("MASONRY", "BRICK MASONRY", "D1", 1962, 36) ?? "") &&
    style("TERRA COTTA; MASONRY", "TERRA COTTA", "O4", 1913, 79) === "terracotta" &&
    style("NATURAL STONE; MASONRY", "STONE MARBLE", "D4", 1928, 45) === "limestone" &&
    style("STUCCO/EIFS", "STUCCO", "D4", 2005, 30) === "panel" &&
    style("CONCRETE; MASONRY", "CONCRETE FRAME", "O4", 1972, 90) === "concrete" &&
    ["panel", "apartment", "brick-buff"].includes(
      style("MASONRY; CONCRETE", "BRICK MASONRY", "D1", 1964, 36) ?? "") &&
    // OTHER alone, and an empty filing, claim nothing.
    style("OTHER", "OTHER", "O4", 1960, 60) === null &&
    fispFacadeStyle({ m: "" }, { cls: "O4", year: 1960, height: 60, kind: "yes", r: 0.3 }) === null &&
    // Window ratio follows the material: curtain vs punched stone.
    facadeDef("glass-dark").winW > 0.85 && facadeDef("limestone").winW < 0.55 &&
    facadeDef("brick-red").wall === "brick" && facadeDef("glass-dark").wall === "glass");
  check("the filing joins by BBL, latest cycle wins, address is the fallback",
    JSON.stringify(fisp.parseBbl("1012927502")) ===
      JSON.stringify({ borough: "Manhattan", block: 1292, lot: 7502 }) &&
    fisp.parseBbl("not a bbl") === null &&
    (() => {
      const byLot = fisp.latestFispByLot([
        { bin: "1036156", house_no: "405", street_name: "LEXINGTON AVENUE",
          borough: "Manhattan", block: "1297", lot: "23", cycle: "8",
          filing_type: "Initial", submitted_on: "2018-02-20T00:00:00.000",
          exterior_wall_type_s_: "GLASS; OTHER", exterior_wall_material_s_: "GLASS; OTHER" },
        { bin: "1036156", house_no: "405", street_name: "LEXINGTON AVENUE",
          borough: "Manhattan", block: "1297", lot: "23", cycle: "9",
          filing_type: "Auto-Generated" },
        { bin: "1036156", house_no: "405", street_name: "LEXINGTON AVENUE",
          borough: "Manhattan", block: "1297", lot: "23", cycle: "9",
          filing_type: "Initial", submitted_on: "2021-07-02T00:00:00.000",
          exterior_wall_type_s_: "OTHER",
          exterior_wall_material_s_: "SHEET METAL; MASONRY; NATURAL STONE" },
      ]);
      const record = byLot.get("Manhattan|1297|23");
      return byLot.size === 1 && record?.c === 9 &&
        record.m.includes("MASONRY") && !record.m.startsWith("GLASS");
    })() &&
    fisp.fispAddressKey("350 Fifth Avenue") === fisp.fispAddressKey("350 5 AVENUE") &&
    fisp.fispAddressKey("1 West 72nd Street") === fisp.fispAddressKey("1 WEST 72 STREET") &&
    fisp.fispAddressKey("no number here") === null &&
    fisp.fispSummary({ m: "GLASS; METAL", w: "CURTAIN WALL", borough: "Manhattan",
      block: 16, lot: 260, houseNo: "200", street: "WEST STREET", submitted: null })
      === "glass and metal curtain wall" &&
    // The tile pull asks only for eligible blocks and ships the filing.
    actions.includes("enrichWithFisp(world.buildings, matchedLots, signal, deps)") &&
    actions.includes("const TILE_VERSION = 29") &&
    game.includes('source: "fisp" as const'));
}

{ // Citywide data audit (2026-12-23): 875 Third Avenue was better
  // but not 100% — filed glass, drawn navy. The filing records the
  // material, era and class carry the colour, citywide. The lot
  // record joins beside FISP: posted energy grade, standing
  // shed/scaffold, landmark designation. Payroll stays aggregate.
  const { fispFacadeStyle } = await import("../client/src/facadeMaterials");
  const lot = await import("../server/src/lotData");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const actions = readFileSync(new URL("../server/src/actions.ts", import.meta.url), "utf8");
  const building = readFileSync(new URL("../server/src/building.ts", import.meta.url), "utf8");
  const nearby = readFileSync(new URL("../server/src/nearby.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const glassAt = (year: number, r: number) =>
    fispFacadeStyle({ m: "GLASS; METAL", w: "CURTAIN WALL" },
      { cls: "O4", year, height: 119, kind: "office", r })?.styleId;
  const seeds = [0.02, 0.18, 0.38, 0.58, 0.78, 0.95];
  const { facadeDef } = await import("../client/src/textures");
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    return (0.3 * ((n >> 16) & 255) + 0.55 * ((n >> 8) & 255) +
      0.15 * (n & 255)) / 255;
  };
  check("recorded colour is the glass skin; every era is a mix",
    // 875 Third Avenue corrected (2026-12-23): the real tower is
    // black beams and black glass, its tower part is tagged
    // colour=black, and the previous guard asserted the opposite.
    // Colour evidence now wins at any year/seed, the 1980s table
    // holds black/dark beside light/silver, and curtain lit ratios
    // stay low enough that dusk is a dark slab, not a checkerboard.
    seeds.every((r) => fispFacadeStyle({ m: "GLASS; METAL", w: "CURTAIN WALL" },
      { cls: "O4", year: 1982, height: 119, kind: "office", r, colour: "black" })?.styleId === "glass-black") &&
    seeds.every((r) => fispFacadeStyle({ m: "GLASS; METAL", w: "CURTAIN WALL" },
      { cls: "O4", year: 1982, height: 119, kind: "office", r, colour: "#101216" })?.styleId === "glass-black") &&
    fispFacadeStyle({ m: "GLASS; METAL", w: "CURTAIN WALL" },
      { cls: "O4", year: 1962, height: 119, kind: "office", r: 0.5, colour: "bronze" })?.styleId === "glass-bronze" &&
    seeds.map((r) => glassAt(1982, r)).includes("glass-black") &&
    seeds.map((r) => glassAt(1982, r)).includes("glass-light") &&
    seeds.map((r) => glassAt(1975, r)).includes("glass-black") &&
    seeds.map((r) => glassAt(1958, r)).includes("glass-bronze") &&
    seeds.map((r) => glassAt(2015, r)).filter((x) => x === "glass-black").length <= 1 &&
    lum(facadeDef("glass-black").base) < 0.12 &&
    lum(facadeDef("glass-black").glass ?? "#000") < 0.16 &&
    facadeDef("glass-black").lit <= 0.16 &&
    facadeDef("glass-light").lit <= 0.26 &&
    facadeDef("glass-dark").lit <= 0.22 &&
    facadeDef("glass-black").bayW < facadeDef("glass-light").bayW &&
    game.includes("colour: b.colour ?? cm?.colour ?? null") &&
    game.includes("EIGHT SEVENTY FIVE") &&
    !game.includes("reflectiveEra") &&
    actions.includes("BUILDING_PLACE_KINDS") &&
    actions.includes('"school", "college", "university", "kindergarten"'));
  check("every glass era is a dark slab with sparse warm panes and thick beams",
    // Recognition pass (2026-12-23): owner live/day/dusk shots of
    // 875 Third still lit too many panes too white and too large,
    // beams too thin/irregular, day glass not blue-black enough.
    // The fix is the curtain drawing and every glass skin, never
    // an 875 special case: lit ratios sparse, warmth high, beam
    // weight real, frames near-black, glass blue-dominant (bronze
    // keeps its warm tint), bay modules at curtain rhythm.
    (() => {
      const textures = readFileSync(
        new URL("../client/src/textures.ts", import.meta.url), "utf8");
      const channel = (hex: string, shift: number) =>
        (parseInt(hex.slice(1), 16) >> shift) & 255;
      const glassIds = ["glass-black", "glass-dark", "glass-bronze",
        "glass-light", "glass-teal", "glass-silver"];
      return glassIds.every((id) => {
        const def = facadeDef(id);
        return (def.lit ?? 1) <= 0.12 && (def.warm ?? 0) >= 0.65 &&
          (def.mullion ?? 0) >= 9 && def.bayW <= 2.0 &&
          lum(def.frame ?? "#fff") < 0.2 &&
          (id === "glass-bronze" ||
            channel(def.glass ?? "#000", 0) > channel(def.glass ?? "#000", 16));
      }) &&
      (facadeDef("glass-black").lit ?? 1) <= 0.08 &&
      (facadeDef("glass-black").warm ?? 0) >= 0.75 &&
      (facadeDef("glass-black").mullion ?? 0) >= 14 &&
      (facadeDef("glass-dark").mullion ?? 0) >= 12 &&
      (facadeDef("glass-bronze").mullion ?? 0) >= 12 &&
      // Smaller lit panes and beam-masked emissive are drawn, and
      // the day wash is blue over dark glass.
      textures.includes("lw = w * (0.52 + rand() * 0.34)") &&
      textures.includes("Emissive stops at the grid") &&
      textures.includes("rgba(74,128,190,") &&
      textures.includes("{ curtain: true }");
    })());
  check("named buildings are enterable by footprint, class and name",
    game.includes('for (const kind of ["school","college","university","kindergarten",') &&
    game.includes('W: "school", M: "place_of_worship", I: "hospital", J: "theatre"') &&
    game.includes("shopCoversSpecial") &&
    game.includes('school: "School · main hall · lockers · classrooms"'));
  check("far phone teleport sheds the old city before fetching",
    (() => {
      const pre = game.indexOf("sheds the old neighborhood BEFORE");
      const fetch = game.indexOf("options.fetchTile(t.tx, t.tz, \"current\"),");
      const main = readFileSync(new URL("../client/src/main.tsx", import.meta.url), "utf8");
      const theme = readFileSync(new URL("../client/src/theme.css", import.meta.url), "utf8");
      return pre > 0 && fetch > pre &&
        game.includes("sweepSharedCaches();\n  };") &&
        main.includes("--rw-shell-gap") &&
        main.includes('display-mode: standalone') &&
        theme.includes("html.rw-standalone") &&
        theme.includes("var(--rw-app-height, 100dvh)");
    })());
  check("the posted energy grade follows the LL84 score",
    lot.energyGrade(93) === "A" && lot.energyGrade(85) === "A" &&
    lot.energyGrade(84) === "B" && lot.energyGrade(70) === "B" &&
    lot.energyGrade(69) === "C" && lot.energyGrade(55) === "C" &&
    lot.energyGrade(54) === "D" && lot.energyGrade(0) === null &&
    (() => {
      const byLot = lot.latestEnergyByLot([
        { nyc_borough_block_and_lot: "1013260001", report_year: "2024", energy_star_score: "92" },
        { nyc_borough_block_and_lot: "1013260001", report_year: "2025", energy_star_score: "93" },
        { nyc_borough_block_and_lot: "1013260001", report_year: "2026", energy_star_score: "Not Available" },
        { nyc_borough_block_and_lot: "1000010001", report_year: "2025", energy_star_score: "Not Available" },
      ]);
      const grade = byLot.get("1013260001");
      return grade?.grade === "A" && grade.score === 93 && grade.year === 2025 &&
        !byLot.has("1000010001");
    })());
  check("shed, scaffold and landmark join by BBL, no names selected",
    lot.normalizeBbl("1013050001.0") === "1013050001" &&
    lot.normalizeBbl(1013260001) === "1013260001" &&
    lot.normalizeBbl("nope") === null &&
    (() => {
      const works = lot.worksByLot([
        { bbl: "1013260001", shed: "YES", scaffold: "NO", first_permit_date: "2025-03-01" },
        { bbl: "1013260001", shed: "NO", scaffold: "YES", first_permit_date: "2024-06-01" },
        { bbl: "1000010001", shed: "NO", scaffold: "NO", first_permit_date: "2025-01-01" },
      ]);
      const held = works.get("1013260001");
      return held?.shed === true && held.scaffold === true && held.since === 2024 &&
        !works.has("1000010001");
    })() &&
    (() => {
      const sites = lot.landmarkByLot([
        { bbl: "1013050001.0", lpc_name: "Saint Bartholomew's Church",
          landmarkty: "Individual Landmark", desdate: "1967-03-16T00:00:00.000" },
      ]);
      return sites.get("1013050001")?.designated === 1967;
    })() &&
    actions.includes("enrichWithLotData(world.buildings, matchedLots, signal, deps)") &&
    game.includes("permitted sheds, scaffolds and posted energy grades") &&
    game.includes("Energy grade ${r.energy.grade}") &&
    // The stale permit feed is gone; DOB NOW is the record now.
    !building.includes('"ipu4-2q9a"') && building.includes('"w9ak-ipjd"') &&
    // Payroll: titles and salary bands aggregate, name never selected.
    nearby.includes("title_description,count(*) as n,avg(base_salary)") &&
    !nearby.includes("last_name") && !nearby.includes("first_name") &&
    app.includes("2,427 NYC Open Data"));
}

{ // Segment 2 NYC Open Data sweep (2026-12-23): the catalog is named
  // in the open so a repo search for opendata finds it, the registry
  // carries join keys/coverage/privacy for Segments 3-6, and the five
  // street-life point feeds are wired nearest-first. Payroll stays
  // aggregate; stale Parks events stay rejected.
  const registry = await import("../server/src/nycOpenData");
  const nearby = readFileSync(new URL("../server/src/nearby.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const ids = registry.NYC_OPEN_DATA_DATASETS.map((d) => d.id);
  check("NYC Open Data is named, swept and roadmapped",
    registry.NYC_OPEN_DATA_CATALOG_URL === "https://data.cityofnewyork.us" &&
    registry.nycOpenDataResourceUrl("2pg3-gcaa") ===
      "https://data.cityofnewyork.us/resource/2pg3-gcaa.json" &&
    registry.NYC_OPEN_DATA_CATALOG.assets === 3046 &&
    registry.NYC_OPEN_DATA_CATALOG.datasets === 2427 &&
    new Set(ids).size === ids.length &&
    ids.every((id) => /^[a-z0-9]{4}-[a-z0-9]{4}$/.test(id)) &&
    registry.NYC_OPEN_DATA_DATASETS.every((d) =>
      d.joinKey.length > 0 && d.coverage.length > 0 && d.privacy.length > 0) &&
    // Every alive-feeling category has live rows and a roadmap.
    ["buildings", "street-furniture", "npc-jobs", "venues", "events",
      "environment", "minute-data"].every((category) =>
      registry.nycOpenDataLive().some((d) => d.category === category)) &&
    // Segment 5 shipped; the remaining roadmap is Segment 6.
    registry.nycOpenDataRoadmap().every((d) => d.segment === 6) &&
    // Stale Parks events are rejected, never live.
    registry.NYC_OPEN_DATA_DATASETS.find((d) => d.id === "fudw-fgrp")?.status === "rejected" &&
    // Payroll is aggregate-only in the registry and the query.
    registry.NYC_OPEN_DATA_DATASETS.find((d) => d.id === "k397-673e")?.privacy
      .includes("no name column") === true &&
    !nearby.includes("last_name") && !nearby.includes("first_name") &&
    // The five Segment 2 feeds are wired and guide-named.
    ["2pg3-gcaa", "6rrm-vxj9", "qnv7-p7a2", "t4f2-8md7", "5bgh-vtsn"]
      .every((id) => nearby.includes(`"${id}"`)) &&
    nearby.includes("latitude::number between") &&
    nearby.includes("nycOpenDataResourceUrl") &&
    app.includes("https://data.cityofnewyork.us") &&
    app.includes("3,046 NYC Open Data") &&
    app.includes("nearby.publicArt") && app.includes("nearby.monuments") &&
    app.includes("nearby.drinkingFountains") && app.includes("nearby.busShelters") &&
    app.includes("nearby.hydrants"));
}

{ // Interior furniture is solid where it is drawn (2026-12-21): the
  // church altar had no collider, six metre pews had a 1.5 m circle,
  // the congregation stood in the altar and the fallback chair was
  // placed inside it.
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  check("the altar and every pew are solid rectangles with real seats",
    game.includes("solidRect(0,-6,2.3,0.68);") &&
    game.includes("solidRect(x,z+0.02,3.05,0.48,1.24);") &&
    game.includes('addRoomSeat(g,"pew"') &&
    !game.includes("solid(x,-2.5+r*1.6,1.5)") &&
    game.includes("peopleSpots=[[-3.4,-4.6,0.4]"));
  check("long furniture colliders are the rectangle drawn, citywide",
    game.includes("solidRect(x,0.5,0.44,2.82);") && // library stacks
    game.includes("solidRect(-7.5,d/2-1.5,2.65,0.56);") && // box office
    game.includes("solidRect(3.9,4,1.02,2.26);") && // the car in the shop
    game.includes("solidRect(side*6.7,-0.4,0.62,3.75);") && // laundry machines
    game.includes("solidRect(6.5,-4,0.76,0.56);") && // diner pie case
    game.includes("solidRect(x,z+0.05,1.56,0.64);")); // hotel couches
  check("no fallback chair or sideboard stands inside furniture",
    game.includes("if (clearance(u, v) < 0.28) return;") &&
    game.includes("clearance(u, v) >= 0.5") &&
    game.includes("if (!best) return;") &&
    game.includes("Stand onto clear floor"));
}

{ // No bubble-only actions (2026-12-21): "Sit quietly" sits in the pew.
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  check("every service stages the body where the thing happens",
    serviceStaging("place_of_worship", "Sit quietly a while") === "quiet" &&
    serviceStaging("library", "Read in the stacks") === "read" &&
    serviceStaging("laundry", "Wash and fold") === "wash" &&
    serviceStaging("hairdresser", "Get a haircut") === "groom" &&
    serviceStaging("hospital", "ER triage") === "treat" &&
    serviceStaging("karaoke", "Sing a song") === "sing" &&
    serviceStaging("warehouse", "Work the loading dock") === "work" &&
    serviceStaging("post_office", "Mail a package") === "counter" &&
    serviceStaging("museum", "Look at the work") === "look" &&
    SEATED_ACTIONS.has("quiet") && !SEATED_ACTIONS.has("train"));
  check("the bubble stays and the action happens, repeat included",
    game.includes("stageVisibleAction(s, serviceStaging(s.kind, service.label));") &&
    game.includes("no score twice, but it is still yours to do") &&
    game.includes('stageVisibleAction(s, "work");') &&
    game.includes('stageVisibleAction(s, "train");') &&
    game.includes('stageVisibleAction(s, "rest");') &&
    game.includes("never sitting on air") &&
    game.includes("they turn to you"));
}

{ // A title screen, not a loading card (2026-12-21).
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  check("key art, the name and one door in, loading included",
    app.includes('import keyArt from "./assets/key-art.webp";') &&
    app.includes("REAL WORLD") && app.includes("NEW YORK CITY") &&
    app.includes("Step into the city") && app.includes("Opening the city") &&
    app.includes("City Guide") && app.includes("autoFocus") &&
    !app.includes("Pulling the real streets") &&
    !app.includes("Pull the city"));
}

{ // Title-screen doors go to sections, not just the panel
  // (2026-12-21): "if i open controls and then click city guide,
  // nothing happens but if i close it first and then click city
  // guide it opens up. and maybe clicking again should close?"
  const { guideSectionDoor } = await import("../client/src/hudLayers");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const door = (panel: string, activeSection: string | null, wanted: string, toggle?: boolean) =>
    guideSectionDoor({ panel, activeSection, wanted, toggle });
  check("City Guide and Controls switch directly, active closes",
    // Closed, or another panel up: open at the wanted section.
    door("none", null, "info-overview") === "open" &&
    door("none", null, "info-controls") === "open" &&
    door("go", null, "info-controls") === "open" &&
    door("landmarks", null, "info-overview") === "open" &&
    // The reported bug, both ways round: never a no-op.
    door("info", "info-controls", "info-overview") === "jump" &&
    door("info", "info-overview", "info-controls") === "jump" &&
    // Clicking the lit door again closes back to the title.
    door("info", "info-overview", "info-overview") === "close" &&
    door("info", "info-controls", "info-controls") === "close" &&
    // Scrolled away by hand, a door is a way back, not a close.
    door("info", "info-money", "info-overview") === "jump" &&
    door("info", "info-sources", "info-controls") === "jump" &&
    door("info", null, "info-overview") === "jump" &&
    // The pause sheet hands over: picking a section always lands.
    door("info", "info-controls", "info-controls", false) === "jump" &&
    door("info", "info-overview", "info-overview", false) === "jump" &&
    door("none", null, "info-controls", false) === "open");
  check("every section door shares the one rule, in game included",
    app.includes('["info-overview", "City Guide"], ["info-controls", "Controls"]') &&
    app.includes("onClick={() => openGuideSection(section)}") &&
    app.includes('openGuideSection("info-overview", false)') &&
    app.includes('openGuideSection("info-controls", false)') &&
    app.includes('openGuideSection("info-progress")') &&
    // No door left that only opens the shared panel and hopes.
    !app.includes('onClick={() => showPanel("info")}') &&
    !app.includes('setPauseOpen(false); showPanel("info")') &&
    // A fast second tap reads the pending jump, not the resting top.
    app.includes("pending?.section ?? guideSectionOnScreen()") &&
    // The plain toggles stay plain: i, clock, Landmarks, Go, map.
    app.includes('toggledPanel(panel, "info")') &&
    app.includes('toggledPanel(panel, "time")') &&
    app.includes('toggledPanel(panel, "landmarks")') &&
    app.includes('toggledPanel(panel, "go")') &&
    app.includes("setMapOpen((open) => !open)"));
  // The numbers carry the color, the labels stay muted
  // (2026-12-21): health, score and cash green in the HUD bar and
  // Your city alike, energy cyan, low health still red.
  check("health score and cash are green, energy cyan, labels muted",
    app.includes('label="score" tone="text-[#2ee06e]"') &&
    app.includes('text-[#2ee06e] tabular-nums">{hud.progress.score.toLocaleString()}') &&
    app.includes('text-[#2ee06e] tabular-nums">${hud.progress.cash}') &&
    app.includes('hud.progress.health < 30 ? "text-[#ff8a8a]" : "text-[#2ee06e]"') &&
    app.includes('block h-full bg-[#22d3ee]') &&
    app.includes('tracking-[0.14em] text-[#aab4d4]">SCORE</span>'));
  check("a phone guide never covers the title doors that close it",
    app.includes("!started && compactHud") &&
    app.includes("noticeTop + 148") &&
    app.includes("pb-[calc(0.6rem+var(--bottom-padding,0px)+var(--rw-bottom-lift))]") &&
    app.includes('mt-2 text-center text-[10.5px] leading-relaxed text-[#aab4d4] sm:mt-3.5'));
  // Optional capture, off by default, layered Esc (2026-12-21):
  // first Esc frees the cursor only, second closes or pauses; a
  // pane refusal, the off switch and never opting in all leave the
  // drag camera, and Esc with capture off is the old rule.
  const { escapeDecision, pointerLockWanted } = await import("../client/src/pointerLock");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const esc = (over: Record<string, unknown>) => escapeDecision({
    locked: false, msSinceRelease: Infinity, mapOpen: false,
    pauseOpen: false, panelOpen: false, started: true, ...over } as Parameters<typeof escapeDecision>[0]);
  check("Esc peels one layer: cursor, then panel or pause",
    esc({ locked: true }) === "release-cursor" &&
    esc({ locked: true, panelOpen: true }) === "release-cursor" &&
    esc({ locked: true, mapOpen: true }) === "release-cursor" &&
    // The same press delivered just after a browser release.
    esc({ msSinceRelease: 40 }) === "swallow" &&
    esc({ msSinceRelease: 299, panelOpen: true }) === "swallow" &&
    // A real second press: the old rule, untouched.
    esc({ msSinceRelease: 600 }) === "pause" &&
    esc({ msSinceRelease: 600, panelOpen: true }) === "close-panel" &&
    esc({ pauseOpen: true }) === "resume" &&
    esc({ mapOpen: true }) === "none" &&
    esc({ started: false }) === "none" &&
    esc({ started: false, panelOpen: true }) === "close-panel");
  check("capture is optional, off by default, remembered, and refusal is drag",
    !pointerLockWanted({ started: true, mobile: false, uiHeld: false, locked: false,
      pointerType: "mouse", button: 0, enabled: false }) &&
    // Omitted means never opted in: the default, and it is off.
    !pointerLockWanted({ started: true, mobile: false, uiHeld: false, locked: false,
      pointerType: "mouse", button: 0 }) &&
    pointerLockWanted({ started: true, mobile: false, uiHeld: false, locked: false,
      pointerType: "mouse", button: 0, enabled: true }) &&
    app.includes("Mouse capture") && app.includes("rwnyc-mouse-capture") &&
    app.includes("setMouseCapture(on)") &&
    // Only an explicit saved "on" enables it — new players, existing
    // players who never flipped the switch, and no-storage all start
    // off, in the shell and in the game alike; the old default-on
    // read is gone from both.
    app.includes('localStorage.getItem("rwnyc-mouse-capture") === "on"') &&
    game.includes('localStorage.getItem("rwnyc-mouse-capture") === "on"') &&
    !app.includes('localStorage.getItem("rwnyc-mouse-capture") !== "off"') &&
    !game.includes('localStorage.getItem("rwnyc-mouse-capture") !== "off"') &&
    game.includes("let mouseCapture = false;") &&
    game.includes("enabled: mouseCapture") &&
    // Turning it off mid-capture releases at once.
    game.includes("if (!enabled && document.pointerLockElement === el) document.exitPointerLock();") &&
    // Panels release (setUiHold), refusals are caught, drag remains.
    game.includes("if (held && document.pointerLockElement === el) document.exitPointerLock();") &&
    game.includes("asked?.catch(") &&
    // The Guide says so: drag default, capture opt-in, Esc unchanged.
    app.includes("Off by default · drag to look, cursor always yours") &&
    app.includes("mouse capture is off unless you turn it on above") &&
    app.includes("with capture off, Esc closes and pauses exactly the same way") &&
    app.includes("Inside an embedded pane the browser may refuse capture") &&
    app.includes("one layer at a time"));
  // Social verbs seen happening, PAUSE anchored (2026-12-21).
  check("tip, pet, offer and scatter are gestures, answered in kind",
    game.includes('socialGesture("tip",q.x,q.z,1.5)') &&
    game.includes('socialGesture("tip", saxPerformer.x') &&
    game.includes('startPersonReaction(q.g,"thanks")') &&
    game.includes('r.kind === "thanks"') &&
    (game.match(/socialGesture\("pet"/g) ?? []).length >= 5 &&
    game.includes('socialGesture("offer", n.x, n.z, 1.3)') &&
    game.includes('socialGesture("scatter"') &&
    game.includes('socialGesture("talk", owner.rx, owner.rz, 1.5)') &&
    game.includes('socialGesture("play", board.x, board.z, 1.1)') &&
    game.includes("the whole dog answers") &&
    // Gestures never override a vehicle or a train, movement ends them.
    game.includes("if (actAnim && !driving && !transitState)") &&
    game.includes("if (actAnim && mag > 0.35) actAnim = null;") &&
    // Arm's length only onto real, clear ground.
    game.includes("!buildingAt(nx, nz) && validSurface(nx, nz, groundY)"));
  check("PAUSE never rides the USE/THROW row",
    app.includes("absolute right-[168px] bottom-[100px] z-[21] h-11 w-12") &&
    app.includes("absolute bottom-[116px] left-4") &&
    (app.match(/aria-label="Pause"/g) ?? []).length === 2 &&
    // Out of the stacked column entirely: the fight row is two buttons.
    !app.includes("the row ends flush with CROUCH"));
  // Venue-appropriate work (2026-12-21): no couriers out of Temple
  // Beth-El, no pizza counter in a hotel lobby.
  const { venueWork } = await import("../client/src/venueWork");
  check("deliveries leave kitchens and shops, never worship or hotels",
    venueWork("restaurant").delivery && venueWork("deli").delivery &&
    venueWork("supermarket").delivery && venueWork("pharmacy").delivery &&
    venueWork("laundry").delivery && venueWork("post_office").delivery &&
    venueWork("warehouse").delivery && venueWork("florist").delivery &&
    !venueWork("place_of_worship", "Temple Beth-El").delivery &&
    !venueWork("church").delivery && !venueWork("hotel").delivery &&
    !venueWork("hostel").delivery && !venueWork("hospital").delivery &&
    !venueWork("library").delivery && !venueWork("theatre").delivery &&
    !venueWork("bank").delivery && !venueWork("bar").delivery);
  check("shifts name the job, worship volunteers and keeps the service",
    venueWork("place_of_worship", "Temple Beth-El").shift?.paid === false &&
    venueWork("place_of_worship", "Temple Beth-El").extra === "service" &&
    /pantry/.test(venueWork("church").shift?.label ?? "") &&
    /bell desk/.test(venueWork("hotel").shift?.label ?? "") &&
    /Usher/.test(venueWork("theatre").shift?.label ?? "") &&
    /coat check/.test(venueWork("museum").shift?.label ?? "") &&
    /kitchen/.test(venueWork("restaurant").shift?.label ?? "") &&
    venueWork("library").shift?.paid === false &&
    venueWork("police").shift === null && venueWork("atm").shift === null &&
    venueWork("funeral").shift === null && venueWork("courthouse").shift === null &&
    game.includes('id: "interior:worship-service"') &&
    game.includes("if (venueWork(s.kind, s.name).delivery) startDelivery(s.name);") &&
    !game.includes("Work a shift here"));
  // The rug clip and the dead PAUSE button (2026-12-21). Esc worked;
  // the button did not, on either screen, because the cluster
  // column's empty top-left box sat over its anchored slot.
  check("PAUSE is anchored and tappable: no invisible box over it",
    // The column takes no touches, its buttons all do, PAUSE is a
    // layer over it on foot and in a vehicle, same pixels as before.
    app.includes("pointer-events-none absolute right-4 bottom-5 z-20 flex touch-none flex-col items-end gap-2 [&_button]:pointer-events-auto") &&
    app.includes("absolute right-[168px] bottom-[100px] z-[21]") &&
    app.includes("absolute bottom-[116px] left-4 z-[21]") &&
    // Both buttons still open the sheet on pointerdown, Esc is the
    // layered rule above, and the sheet's own scrim still resumes.
    (app.match(/aria-label="Pause" aria-pressed=\{pauseOpen\} onPointerDown=\{\(e\) => \{ e\.preventDefault\(\); openPause\(\); \}\}/g) ?? []).length === 2 &&
    app.includes('onClick={resumeGame} className="absolute inset-0 z-[34]') &&
    esc({}) === "pause" && esc({ pauseOpen: true }) === "resume");
  {
    const gp = await import("../client/src/groundPaint");
    const f = gp.INTERIOR_FLOOR, sole = gp.INTERIOR_SOLE_Y;
    const stack = [f.slab, f.shell, f.finish, f.carpet, f.inlay, f.runner];
    check("every flat interior floor sits under the sole, pile excepted",
      // Marble, boards and carpet never reach the shoe's underside;
      // an inlay presses millimetres, a runner or mat a centimetre
      // or two of pile — never the 6-22 cm the old numbers took.
      f.finish < sole && f.carpet <= sole &&
      f.inlay - sole <= 0.01 && f.runner - sole <= 0.02 && f.mat - sole <= 0.025 &&
      // The flicker bargain is kept exactly: 10 mm a layer.
      stack.every((y, i) => i === 0 || y - (stack[i - 1] ?? 0) >= 0.0099) &&
      gp.INTERIOR_FEET_Y - sole > 0.02 && gp.INTERIOR_FEET_Y - sole < 0.035 &&
      game.includes("interiorState.u, interiorState.v, INTERIOR_FEET_Y)"));
    check("no venue keeps a private floor number",
      // Shell, shop and landmark and home finishes, home rugs and
      // bath tile, casual carpet, school court, parking paint, the
      // wheelchair pad, exercise mats, Penn, the Garden court.
      game.includes("INTERIOR_FLOOR.slab - 0.1") &&
      game.includes("0, INTERIOR_FLOOR.shell, 0") &&
      (game.match(/INTERIOR_FLOOR\.finish/g) ?? []).length >= 4 &&
      (game.match(/INTERIOR_FLOOR\.inlay/g) ?? []).length >= 12 &&
      game.includes("theme.accent)") && game.includes("INTERIOR_FLOOR.carpet - 0.0175, 0, w - 1.2") &&
      game.includes("gs * 8.7, INTERIOR_FLOOR.carpet - 0.025") &&
      (game.match(/INTERIOR_FLOOR\.carpet ?- ?0\.0125/g) ?? []).length >= 4 &&
      game.includes("2.45,INTERIOR_FLOOR.mat-0.02") &&
      game.includes("INTERIOR_FLOOR.inlay-0.04,5.2") &&
      game.includes("INTERIOR_FLOOR.carpet - 0.03, 0, w - 2") &&
      game.includes("INTERIOR_FLOOR.finish - 0.05, 0, 38") &&
      game.includes("28.65, 15.24, 0, INTERIOR_FLOOR.inlay") &&
      // Balls rest on the court they are drawn on, all four courts
      // (gym, Garden, school, and the arena class room 2026-12-28).
      (game.match(/floor: ?INTERIOR_FLOOR\.inlay ?\+ ?0\.24/g) ?? []).length === 4 &&
      // The old private heights are gone, not shadowed.
      !game.includes("0, 0.185,") && !game.includes("x, 0.185,") &&
      !game.includes("0, 0.165, 0") && !game.includes("0, 0.145, 0") &&
      !game.includes("0, 0.34, 0, 0, -Math.PI / 2") &&
      !game.includes("tBox(g, 0, 0.2, 0, w - 2") &&
      !game.includes("tBox(g,2.1,0.2,") && !game.includes("floor:0.43") &&
      !game.includes("floor:0.58") &&
      // Room people's contact shadows sit on the ladder too.
      game.includes("INTERIOR_FLOOR.runner + 0.003 - 0.13"));
    const { roomFloorY, theatreAisleRamps } = await import("../client/src/roomStairs");
    const ramps = theatreAisleRamps(gp.INTERIOR_FEET_Y);
    check("the theatre rake is walked down its aisle, seats untouched",
      ramps.length === 7 &&
      // On every platform top, root a sole's depth over it.
      ramps.every((r, row) => Math.abs(
        roomFloorY(ramps, 0, 6.5 - row * 1.55, gp.INTERIOR_FEET_Y) -
        (0.24 + row * 0.03 + 0.028)) < 1e-9) &&
      // Never a dip between rows, flat lobby before, flat pit after.
      [7.4, 6.5, 5.7, 4.95, 3.4, 1.85, 0.3, -1.25, -2.8].every((v, i, all) =>
        i === 0 || roomFloorY(ramps, 0, v, gp.INTERIOR_FEET_Y) >=
          roomFloorY(ramps, 0, all[i - 1] ?? v, gp.INTERIOR_FEET_Y) - 1e-9) &&
      roomFloorY(ramps, 0, 9.5, gp.INTERIOR_FEET_Y) === gp.INTERIOR_FEET_Y &&
      roomFloorY(ramps, 0, -4.5, gp.INTERIOR_FEET_Y) === gp.INTERIOR_FEET_Y &&
      // The seats at +-2.1 are off the aisle: sitting is unchanged.
      roomFloorY(ramps, 2.1, 0.3, gp.INTERIOR_FEET_Y) === gp.INTERIOR_FEET_Y &&
      roomFloorY(ramps, -2.1, -2.8, gp.INTERIOR_FEET_Y) === gp.INTERIOR_FEET_Y &&
      game.includes("theatreAisleRamps(INTERIOR_FEET_Y)"));
  }
  // Held-item verbs, shoe scrape, map hierarchy (2026-12-21).
  const { heldVerb, heldVerbPhrase } = await import("../client/src/heldVerbs");
  check("the held button names the verb it will actually do",
    // Set down: bulky, durable, and the poop goes back.
    heldVerb("trash-can", false) === "SET DOWN" &&
    heldVerb("traffic-cone", false) === "SET DOWN" &&
    heldVerb("book", false) === "SET DOWN" &&
    heldVerb("newspaper", false) === "SET DOWN" &&
    heldVerb("dog-poop", false) === "SET DOWN" &&
    heldVerb("baseball-bat", false) === "SET DOWN" &&
    // Eat and drink are different verbs.
    heldVerb("hot-dog", true) === "EAT" &&
    heldVerb("pizza-slice", true) === "EAT" &&
    heldVerb("coffee", true) === "DRINK" &&
    heldVerb("drink", true) === "DRINK" &&
    heldVerb("alcohol", true) === "DRINK" &&
    // Taken, worn, given, consumed: USE, and only those.
    heldVerb("remedy", true) === "USE" &&
    heldVerb("first-aid", true) === "USE" &&
    heldVerb("clothes", false) === "USE" &&
    heldVerb("flowers", false) === "USE" &&
    heldVerb("vape", false) === "USE" &&
    heldVerb("cannabis", false) === "USE" &&
    // A tool repairs only with a damaged car in reach.
    heldVerb("tool", false, false) === "SET DOWN" &&
    heldVerb("tool", false, true) === "USE" &&
    heldVerb(null, false) === null &&
    heldVerbPhrase("EAT") === "eats it" &&
    heldVerbPhrase("SET DOWN") === "sets it down" &&
    // The HUD carries the verb, computed with the tool's context,
    // and the button renders it instead of a fixed USE.
    game.includes("heldVerb: heldVerb(progress.heldItem") &&
    game.includes('progress.heldItem === "tool" && dynamicCars.some') &&
    app.includes("{hud.heldVerb ?? \"USE\"}") &&
    // The verb button keeps its 68px: PAUSE anchored at right-168
    // keeps its 8px gap for every label, SET DOWN included.
    app.includes("h-11 w-[68px] touch-none rounded-full border border-[#2ee06e]/70") &&
    !app.includes("w-[86px]") &&
    !game.includes("USE eats it") && !game.includes("USE sets it down"));
  check("scraping shoes clean is seen: curb strokes, fading poop, climbing percent",
    game.includes('actAnim = { kind: "scrape", t: ACTION_SECONDS.scrape }') &&
    game.includes("scrapeFrom = cleanliness()") &&
    game.includes("setCleanliness(scrapeFrom + (100 - scrapeFrom) * u)") &&
    // No instant 100 from the street card any more.
    !/scrape-shoes[\s\S]{0,200}setCleanliness\(100\)/.test(game) &&
    // Smears land where the sole worked and prints fade out.
    game.includes("dirtyPrints.push({ g: smear, t: 3.6 })") &&
    game.includes("m.opacity = 0.75 * Math.min(1, q.t / 4)") &&
    // The pose alternates shoes, eyes on the work.
    game.includes('a === "scrape"') &&
    game.includes("const work = side ? player.legR : player.legL;") &&
    // The bubble stays; it just stops being the whole event.
    game.includes("Scraping them clean"));
  const cms = await import("../client/src/cityMapStyle");
  check("map tiers: density zoomed out, labels zoomed in, never both fighting",
    cms.mapTier(56000) === "city" && cms.mapTier(17000) === "borough" &&
    cms.mapTier(6000) === "neighborhood" && cms.mapTier(2000) === "street" &&
    // Every road class draws at city zoom now; minor roads are
    // faint, highways carry the hierarchy.
    cms.mapStyle(56000).roads.every((r) => r != null) &&
    (cms.mapStyle(56000).roads[0]?.width ?? 0) >
      (cms.mapStyle(56000).roads[3]?.width ?? 9) &&
    // Station dots at every zoom, bigger and ringed for transfers;
    // labels only where there is room for them.
    cms.mapStyle(56000).stationRadius > 0 &&
    cms.mapStyle(56000).transferRadius > cms.mapStyle(56000).stationRadius &&
    cms.mapStyle(56000).stationLabels === 0 &&
    cms.mapStyle(17000).stationLabels === 0 &&
    cms.mapStyle(6000).stationLabels > 0 &&
    cms.mapStyle(2000).stationLabels > cms.mapStyle(6000).stationLabels &&
    cms.mapStyle(2000).hoodLabels === "none" &&
    cms.mapStyle(56000).boroughLabels &&
    // Subway over tiles, transfer corridors, tappable stations,
    // legend and whole-city control all wired.
    app.includes("drawSubway(g, px, pz, view.cx, view.cz, view.span)") &&
    app.includes("TRANSFER_COMPLEXES") && app.includes("STATION_ROUTES") &&
    app.includes("Show the whole city") && app.includes("transfer") &&
    app.includes("consider(station.name"));
  check("label placer drops collisions, keeps priority order, stays on screen",
    (() => {
      const placer = new cms.LabelPlacer(400, 300);
      const first = placer.place(100, 100, 80, 16);
      const overlap = placer.place(120, 104, 80, 16);
      const clear = placer.place(100, 140, 80, 16);
      const offscreen = placer.place(360, 100, 80, 16);
      placer.reserve(0, 0, 100, 60);
      const reserved = placer.place(10, 10, 50, 16);
      return first && !overlap && clear && !offscreen && !reserved;
    })() &&
    cms.roadLabelPriority("primary") < cms.roadLabelPriority("residential") &&
    cms.boxVisible([0, 0, 10, 10], 100, 100, 50) === false &&
    cms.boxVisible([0, 0, 10, 10], 30, 30, 50) === true &&
    equal(cms.polylineBox([5, 7, -3, 20, 9, -1]), [-3, -1, 9, 20]));

  check("a splat is a smear with droplets, wiped and shaken off, never a torso egg",
    // Human-scale smear cluster replaces both smooth spheres.
    game.includes("const makeSplat = (color: number)") &&
    game.includes("blob(0.085, 0, 0, 1.3, 1.05)") &&
    !game.includes("new THREE.SphereGeometry(0.16, 12, 9)") &&
    !game.includes("new THREE.SphereGeometry(0.13, 12, 9)") &&
    // Droplets burst on the hit, on peds and group people alike.
    game.includes("splatBurst(x: number, y: number, z: number, color: number") &&
    (game.match(/effects\.splatBurst/g) ?? []).length === 2 &&
    // Wipe/shake reactions: instanced peds and group people.
    game.includes("ped.wipeT = 2.4") &&
    game.includes('startPersonReaction(g, "wipe", 1)') &&
    game.includes('r.kind === "wipe"') &&
    // Pile and thrown poop at real scale, not 1.9x.
    game.includes('id === "dog-poop" ? 1 : 1.9') &&
    game.includes("new THREE.SphereGeometry(0.125, 11, 8)") &&
    // Consequence named, wanted/memory/flee already run.
    game.includes("wiping dog poop off their face"));

  // Esc pills, pigeon specks, rug depth, shoe tracks, phone title
  // sheet (2026-12-21): the batch after the targeted smoke.
  check("Esc puts a pill message away, layers preserved",
    // The pill is its own layer: below cursor, map, pause sheet and
    // panel, above opening pause.
    esc({ pillOpen: true }) === "dismiss-pill" &&
    esc({ pillOpen: true, locked: true }) === "release-cursor" &&
    esc({ pillOpen: true, msSinceRelease: 40 }) === "swallow" &&
    esc({ pillOpen: true, mapOpen: true }) === "none" &&
    esc({ pillOpen: true, pauseOpen: true }) === "resume" &&
    esc({ pillOpen: true, panelOpen: true }) === "close-panel" &&
    esc({ pillOpen: false }) === "pause" &&
    // Wired to every pill the player did not ask for, in top-slot
    // order, and only while it is the thing on top.
    app.includes("const pillOpen =") &&
    app.includes("visibleLongNotice || toast || (noticeText && !isLongNotice(noticeText))") &&
    app.includes('decision === "dismiss-pill"') &&
    app.includes("puts a pill message away"));
  {
    const ps = await import("../client/src/pigeonSpecks");
    const a = ps.pigeonSpecks(12345, 22), b = ps.pigeonSpecks(12345, 22),
      c = ps.pigeonSpecks(999, 22);
    check("pigeons leave white specks, same bench same pattern",
      a.length === 22 && equal(a, b) && !equal(a, c) &&
      // Specks, not splats: centimetres wide, clustered at the perch.
      a.every((q) => q.r >= 0.018 && q.r <= 0.056 &&
        Math.hypot(q.dx, q.dz) <= 4.2 && q.tone >= 0 && q.tone <= 1) &&
      a.filter((q) => Math.hypot(q.dx, q.dz) < 2).length >= 6 &&
      // Fresh white to weathered grey, never paint-bright.
      ps.pigeonSpeckColor(0)[0] > ps.pigeonSpeckColor(1)[0] &&
      ps.pigeonSpeckColor(0)[0] <= 0.78 &&
      // One instanced mesh in the street-life pool, day and night,
      // anchored only where pigeons gather — benches and plazas —
      // with the density capped: few anchors, few specks each.
      game.includes("const speckAnchors=[...benches,...plazaPts]") &&
      game.includes(".slice(0,phone||lowPower?8:12)") &&
      game.includes("const perAnchor=phone||lowPower?8:12") &&
      game.includes("pigeonSpecks(seed,perAnchor)") &&
      game.includes("new THREE.InstancedMesh(") &&
      game.includes("specks.count=n") &&
      game.indexOf("pigeonSpecks(seed,perAnchor)") <
        game.indexOf("if(!day){bodegaCats=[]"));
  }
  {
    const gp = await import("../client/src/groundPaint");
    const f = gp.INTERIOR_FLOOR;
    const bias = (y: number) => gp.interiorFloorDepthBias(y) ?? 99;
    check("the rug wins at every angle: bias agrees with the ladder",
      // Shell and finish pushed back behind the boxes over them;
      // each rung strictly ahead of the one below, so no overlapping
      // pair shares height or bias. The slab is the bottom rung: an
      // unbiased slab box won the far floor back at a grazing angle
      // (T-Mobile green-grey mid-room, Marriott marble into burgundy).
      bias(f.slab) > bias(f.shell) &&
      bias(f.shell) > bias(f.finish) && bias(f.finish) > 0 &&
      bias(f.finish) > bias(f.carpet) && bias(f.carpet) > bias(f.inlay) &&
      bias(f.inlay) === 0 && bias(f.inlay) > bias(f.runner) &&
      bias(f.runner) > bias(f.mat) &&
      // Off the ladder is not a rung: station platforms, train
      // floors and walls keep the old decal bias.
      gp.interiorFloorDepthBias(0.018) === null &&
      gp.interiorFloorDepthBias(-13) === null &&
      // texPlane applies it to floor planes only, cache keyed by it.
      game.includes("interiorFloorDepthBias(y)") &&
      game.includes("const cacheKey = `${tex.uuid}|${factor}`") &&
      game.includes("polygonOffsetFactor: factor") &&
      // The slab box wears the ladder's bottom bias and stays out of
      // the static-box merge that would strip it.
      game.includes("slab.material = slabMat(floor)") &&
      game.includes("slab.userData.noMerge = true") &&
      game.includes("!o.userData.noMerge") &&
      game.includes("interiorFloorDepthBias(INTERIOR_FLOOR.slab)"));
  }
  {
    const st = await import("../client/src/shoeTracks");
    const base = { dirty: true, driving: false, swimming: false,
      flying: false, parachuting: false, interior: false,
      transitKind: null as string | null, airY: 0, speed: 1.4 };
    check("dirty shoes track anywhere a shoe touches a floor",
      st.shoeTrackAllowed(base) &&
      st.shoeTrackAllowed({ ...base, interior: true }) &&
      st.shoeTrackAllowed({ ...base, transitKind: "station" }) &&
      st.shoeTrackAllowed({ ...base, transitKind: "waitingBus" }) &&
      // Moving decks are floors too — subway, bus, ferry, tram
      // (2026-12-21: "poo shoes do not track subway floors fix all
      // floor surfaces"). Air, water and a driven car are not.
      st.shoeTrackAllowed({ ...base, transitKind: "train" }) &&
      st.shoeTrackAllowed({ ...base, transitKind: "bus" }) &&
      st.shoeTrackAllowed({ ...base, transitKind: "ferry" }) &&
      st.shoeTrackAllowed({ ...base, transitKind: "tram" }) &&
      !st.shoeTrackAllowed({ ...base, driving: true }) &&
      !st.shoeTrackAllowed({ ...base, swimming: true }) &&
      !st.shoeTrackAllowed({ ...base, flying: true }) &&
      !st.shoeTrackAllowed({ ...base, riding: true }) &&
      !st.shoeTrackAllowed({ ...base, airY: 0.4 }) &&
      !st.shoeTrackAllowed({ ...base, dirty: false }) &&
      !st.shoeTrackAllowed({ ...base, speed: 0.2 }) &&
      // Indoors the print centres on the mat rung, over rug and
      // runner; outdoors it rests over the drawn ground as before.
      Math.abs(st.shoePrintY(0.135, true) - 0.13) < 1e-9 &&
      Math.abs(st.shoePrintY(2.5, false) - 2.52) < 1e-9 &&
      // The update runs enclosed now; piles still sleep there.
      game.includes("shoeTrackAllowed({") &&
      game.includes("updateDogPoop(dt);\n      return;") &&
      game.includes("p.g.visible = !enclosed"));
    // Deck prints are anchored to the vehicle frame, stored in its
    // own coordinates and re-placed every frame, so they ride the
    // floor instead of shedding onto the tracks; spacing is deck
    // metres, never world metres at train speed.
    const frame = { x: 100, z: -40, y: -13.05, yaw: 0.7 };
    const local = st.deckLocal(frame, 103.2, -36.5);
    const back = st.deckWorld(frame, local.lx, local.lz);
    const turned = { ...frame, x: 400, z: 220, yaw: 0.7 + Math.PI / 2 };
    const rode = st.deckWorld(turned, local.lx, local.lz);
    const rodeLocal = st.deckLocal(turned, rode.x, rode.z);
    check("deck prints ride the vehicle floor, anchored in its frame",
      st.isDeckKind("train") && st.isDeckKind("bus") &&
      st.isDeckKind("ferry") && st.isDeckKind("tram") &&
      !st.isDeckKind("station") && !st.isDeckKind(null) &&
      Math.abs(back.x - 103.2) < 1e-9 && Math.abs(back.z + 36.5) < 1e-9 &&
      // After the vehicle moves and turns, the print is still at
      // the same spot on its floor.
      Math.abs(rodeLocal.lx - local.lx) < 1e-9 &&
      Math.abs(rodeLocal.lz - local.lz) < 1e-9 &&
      game.includes("const deckFrameOf = (d: DeckPrint)") &&
      game.includes("dirtyPrints.push({ g, t: 26, deck })") &&
      game.includes("const w = deckWorld(f, q.deck.lx, q.deck.lz)") &&
      game.includes("deckKey !== lastPrint.key"));
  }
  check("phone title guide hides everything: full opaque sheet",
    app.includes('const titleGuideOpen = !started && compactHud && panel === "info"') &&
    // Full-screen opaque sheet, no scrim, no floating edge landing
    // on the doors; desktop keeps the tall floating panel.
    app.includes('"guide-sheet absolute inset-0 z-40 w-full overflow-x-hidden overflow-y-auto bg-[#0b0e1a]') &&
    !app.includes('bg-[#05070f]/62') &&
    app.includes("style={titleGuideOpen ? undefined : tallPanel}") &&
    // The whole lower title stack hides, doors included.
    (app.match(/titleGuideOpen \? "invisible" : ""/g) ?? []).length === 3 &&
    app.includes('titleGuideOpen ? "invisible pointer-events-none" : ""') &&
    // The home guide is read-only: pills scroll, close closes, and
    // no world-action buttons — Step/Refresh/Back, seasons, reset,
    // earn, challenges — until the game has started, when they all
    // return. The title's own Step is the only Step.
    (app.match(/Step into the city/g) ?? []).length === 1 &&
    app.includes("Back to the city") &&
    app.includes("Refresh this area") &&
    app.includes("Back to Times Square") &&
    // Step/Refresh/Back stay in-game only; season/reset/earn/
    // challenge stay visible but greyed + disabled on home.
    (app.match(/disabled=\{!started\}/g) ?? []).length >= 4 &&
    (app.match(/In game only/g) ?? []).length >= 4 &&
    app.includes("cursor-not-allowed opacity-40 saturate-0") &&
    // No title spill: the top HUD band is invisible and inert
    // before the start, and toasts/word pills/fare/error cards
    // wait for the game (a city that cannot start still speaks).
    app.includes("inert={!started}") &&
    app.includes('started ? "" : "invisible"') &&
    app.includes("toast: started && !!toast") &&
    app.includes("notice: started && !!hud?.notice") &&
    app.includes("longNotice: started && !!visibleLongNotice") &&
    app.includes("traveling: started && !!traveling") &&
    // The on-screen verbs answer the keyboard: Shift lights RUN,
    // Ctrl/C lights CROUCH, Space/J/K light JUMP/PUNCH/KICK, and
    // PAUSE shows its pressed state while the sheet is up.
    app.includes("const [verbHeld, setVerbHeld]") &&
    app.includes('code === "ShiftLeft"') &&
    app.includes('code === "ControlLeft"') &&
    app.includes("aria-pressed={crouching || verbHeld.crouch") &&
    app.includes("aria-pressed={running || verbHeld.run") &&
    app.includes("aria-pressed={verbHeld.jump}") &&
    app.includes("aria-pressed={verbHeld.punch}") &&
    app.includes("aria-pressed={verbHeld.kick}") &&
    (app.match(/aria-pressed=\{pauseOpen\}/g) ?? []).length === 2);

}

{
  // Home-screen icons (2026-12-21): iPhone Safari ignored the webp
  // favicon and used a screenshot for Add to Home Screen. The head
  // now carries PNG favicons, a 180px apple-touch-icon and a
  // manifest, all cut from the title key art; the bundler hashes
  // the file names, which is the cache-busting. The manifest's
  // icon paths name the hashed siblings the bundler emits beside
  // it (verified against the built dist and the standalone build,
  // same Bun, same hashes) — regenerate an icon and these names
  // must be re-pinned from a fresh build.
  const html = readFileSync(new URL("../client/index.html", import.meta.url), "utf8");
  const manifest = JSON.parse(readFileSync(
    new URL("../client/src/assets/manifest.webmanifest", import.meta.url), "utf8")) as {
    name?: string; short_name?: string; display?: string; start_url?: string;
    theme_color?: string;
    icons?: { src: string; sizes: string; type: string }[];
  };
  const pngSize = (name: string) => {
    const bytes = readFileSync(new URL(`../client/src/assets/${name}`, import.meta.url));
    const isPng = bytes.subarray(0, 8).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    return isPng ? [bytes.readUInt32BE(16), bytes.readUInt32BE(20)] : [0, 0];
  };
  check("home-screen icons: favicon, apple-touch, manifest from the key art",
    html.includes('<link rel="icon" type="image/png" sizes="32x32" href="./src/assets/favicon-32.png" />') &&
    html.includes('<link rel="icon" type="image/png" sizes="16x16" href="./src/assets/favicon-16.png" />') &&
    html.includes('<link rel="apple-touch-icon" sizes="180x180" href="./src/assets/apple-touch-icon.png" />') &&
    html.includes('<link rel="manifest" href="./src/assets/manifest.webmanifest" />') &&
    html.includes('<meta name="apple-mobile-web-app-title" content="Real World: NYC" />') &&
    html.includes('<meta name="theme-color" content="#0d1230" />') &&
    !html.includes('href="data:,"') &&
    pngSize("favicon-16.png").join("x") === "16x16" &&
    pngSize("favicon-32.png").join("x") === "32x32" &&
    pngSize("apple-touch-icon.png").join("x") === "180x180" &&
    pngSize("icon-192.png").join("x") === "192x192" &&
    pngSize("icon-512.png").join("x") === "512x512" &&
    manifest.name === "Real World: New York City" &&
    manifest.short_name === "Real World: NYC" &&
    manifest.display === "standalone" &&
    manifest.start_url === "." &&
    manifest.theme_color === "#0d1230" &&
    (manifest.icons ?? []).length === 2 &&
    /^\.\/icon-192-[a-z0-9]+\.png$/.test(manifest.icons?.[0]?.src ?? "") &&
    manifest.icons?.[0]?.sizes === "192x192" &&
    /^\.\/icon-512-[a-z0-9]+\.png$/.test(manifest.icons?.[1]?.src ?? "") &&
    manifest.icons?.[1]?.sizes === "512x512");
}

{
  // iOS Safari / Home Screen viewport (2026-12-22): OneScreen's
  // height subtracted the safe-area insets from a game that starts
  // at the physical top, leaving a white block at the bottom that
  // only a swipe or rotation cleared; the light page background
  // tinted Safari's toolbars white; and the full-screen guide
  // sheet's close sat under the Dynamic Island. The shell now
  // fills dvh minus only the host pane's chrome, the page is dark
  // from the first paint, the sheet pads its safe areas, and the
  // bottom controls lift by the home-indicator inset only where
  // no host bar already reserves it.
  const theme = readFileSync(new URL("../client/src/theme.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("../client/index.html", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  check("ios viewport: shell fills dvh, page dark, no white block",
    theme.includes("color-scheme: dark") && theme.includes("--bg: #0b0e1a") &&
    !theme.includes("--bg: #f2f2f7") &&
    theme.includes("height: calc(var(--rw-app-height, 100dvh) - var(--header-height, 0px) - var(--bottom-padding, 0px)) !important") &&
    theme.includes("padding-bottom: var(--bottom-padding, 0px)") &&
    theme.includes("[data-generated-space-root]") && theme.includes("overflow: hidden") &&
    html.includes('<meta name="color-scheme" content="dark" />') &&
    html.includes("html, body { background: #0b0e1a; margin: 0; }") &&
    html.includes("viewport-fit=cover") &&
    html.includes('<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />'));
  check("ios safe areas: guide close clear of the island, thumbs lifted once",
    app.includes('"guide-sheet absolute inset-0') &&
    app.includes('titleGuideOpen ? "guide-sheet-header bg-[#0b0e1a]"') &&
    // The pinned guide header is opaque in both shapes and, on the
    // title sheet, flush to the top edge: the sheet takes no top
    // padding for scrolled text to show through above it, the
    // header carries the inset as its own padding, and its square
    // corners leave no notch for text to peek through either.
    app.includes(': "bg-[#0b0e1a]"}`}>') &&
    !app.includes('guide-sheet-header bg-[#0b0e1a]/') &&
    theme.includes(".guide-sheet {\n  padding:\n    0\n") &&
    theme.includes(".guide-sheet .guide-sheet-header {\n  top: 0;\n  margin-top: 0;") &&
    theme.includes("border-radius: 0;") &&
    theme.includes("calc(env(safe-area-inset-top, 0px) + 16px)") &&
    theme.includes("calc(env(safe-area-inset-bottom, 0px) + 16px)") &&
    theme.includes("--rw-bottom-lift: max(0px, calc(env(safe-area-inset-bottom, 0px) - var(--bottom-padding, 0px)))") &&
    theme.includes(".game-shell .bottom-5 { bottom: calc(20px + var(--rw-bottom-lift) + var(--rw-shell-gap, 0px)); }") &&
    theme.includes(".game-shell .bottom-\\[168px\\] { bottom: calc(168px + var(--rw-bottom-lift) + var(--rw-shell-gap, 0px)); }") &&
    (app.match(/calc\(\$\{cardBottom\}px \+ var\(--rw-bottom-lift\) \+ var\(--rw-shell-gap, 0px\)\)/g) ?? []).length === 2);
  // Home Screen portrait regression (2026-12-23): iOS launches
  // the app one status bar short (873 of 932pt) with an
  // unpaintable strip below the page. A root at 100dvh stays
  // short; a root pinned to screen.height in pixels with a
  // fixed body never grew, killed the rotate workaround and
  // cut the bottom buttons off at the visible edge. The root
  // is 100vh in standalone/fullscreen so iOS grows the app to
  // the full screen, and --rw-shell-gap lifts the thumbs above
  // the visible bottom until it does. No pixel app height, no
  // fixed html/body may return.
  const main = readFileSync(new URL("../client/src/main.tsx", import.meta.url), "utf8");
  check("home screen portrait: 100vh root grows, thumbs never cut off",
    theme.includes("@media (display-mode: standalone), (display-mode: fullscreen)") &&
    theme.includes("html, body { height: 100vh; }") &&
    theme.includes(":root { --rw-app-height: 100vh; }") &&
    theme.includes("html.rw-standalone, html.rw-standalone body {\n  height: 100vh;") &&
    !theme.includes("html.rw-standalone, html.rw-standalone body {\n  position: fixed;") &&
    !main.includes('setProperty(\n      "--rw-app-height"') &&
    main.includes('"(display-mode: fullscreen)"') &&
    main.includes("screenSide - window.innerHeight") &&
    main.includes('"--rw-shell-gap"') &&
    theme.includes("--rw-shell-gap: 0px;"));
}

// --- Phase 0 bench harness: bookmarks, arithmetic, tiers ------------------
// The harness is how every polish phase proves it did not regress a
// phone; its own math gets the same adversarial treatment.
{
  const ids = new Set(BENCH_BOOKMARKS.map((b) => b.id));
  check("bench: 13 unique bookmarks", BENCH_BOOKMARKS.length === 13 && ids.size === 13);
  check("bench: every bookmark pins place, hour and date inside the region",
    BENCH_BOOKMARKS.every((b) =>
      b.lat > 40.49 && b.lat < 40.92 && b.lon > -74.27 && b.lon < -73.68 &&
      b.hour >= 0 && b.hour < 24 && /^\d{4}-\d{2}-\d{2}$/.test(b.date) &&
      Number.isFinite(b.headingDeg) && b.judges.length > 10));
  check("bench: Times Square day/dusk/night share one spot, three hours",
    ["times-square-day", "times-square-dusk", "times-square-night"].every((id) => ids.has(id)));
  check("bench: manual bookmarks say what hands must do",
    BENCH_BOOKMARKS.filter((b) => b.manual).length === 3 &&
    BENCH_BOOKMARKS.every((b) => !b.manual || b.manual.length > 20));
  const ts = latLonToGame(40.758, -73.9855);
  check("bench: origin projects to 0,0", Math.abs(ts.x) < 0.01 && Math.abs(ts.z) < 0.01);
  const roundTrip = gameToLatLon(...(() => { const p = latLonToGame(40.67, -73.981); return [p.x, p.z] as const; })());
  check("bench: lat/lon round-trips through game meters",
    Math.abs(roundTrip.lat - 40.67) < 1e-9 && Math.abs(roundTrip.lon - -73.981) < 1e-9);
  check("bench: Brooklyn is south-east of Times Square in game meters",
    latLonToGame(40.67, -73.981).z > 9000 && latLonToGame(40.67, -73.981).x > 0);
  check("bench: facing north is camYaw 0, east is -PI/2",
    headingToCamYaw(0) === 0 && Math.abs(headingToCamYaw(90) + Math.PI / 2) < 1e-12);
  check("bench: only ?bench=1 or #bench enables the harness",
    benchEnabledFromUrl("?bench=1", "") && benchEnabledFromUrl("", "#bench") &&
    benchEnabledFromUrl("?x=1&bench=1", "") &&
    !benchEnabledFromUrl("?bench=0", "") && !benchEnabledFromUrl("", "") &&
    !benchEnabledFromUrl("?bench=10", "#benchmark"));
  const stats = frameStats([16, 16, 17, 16, 33, 16, 17, 16, 16, 100, Number.NaN, 900]);
  check("bench: frame stats exclude gaps and non-finite samples",
    stats.count === 10 && stats.p50Ms === 16 && stats.worstMs === 100 &&
    stats.hitchShare === 0.1 && Math.abs(stats.fpsAtP50 - 62.5) < 0.01);
  check("bench: empty frame stats are zeros, never NaN",
    frameStats([]).p95Ms === 0 && frameStats([Number.NaN]).count === 0);
  check("bench: percentile clamps", percentile([1, 2, 3], 2) === 3 && percentile([], 0.5) === 0);
  check("bench: texture bytes count mipmaps as a third again",
    textureBytes(1024, 1024) === Math.ceil(1024 * 1024 * 4 * 4 / 3) &&
    textureBytes(1024, 1024, { mipmaps: false }) === 1024 * 1024 * 4 &&
    textureBytes(-5, Number.NaN) === 0);
  check("bench: texture memory sums in MB",
    Math.abs(textureMemoryMB([{ width: 512, height: 512, mipmaps: false }]) - 1) < 1e-9);
  const base = {
    compactFloor: false, coarsePointer: false, softwareGpu: false,
    gpuRenderer: "Apple M4 Pro", deviceMemoryGB: null,
    hardwareConcurrency: 12, maxTextureSize: 16384,
    reloadedUnderPressure: false, cpuProbeMs: null, gpuRenderMs: null,
  };
  check("bench: desktop with real GPU is gloss, still no lite lens flag",
    classifyTier(base).tier === "desktop-gloss" && !classifyTier(base).liteLens);
  check("bench: software renderer is its own tier",
    classifyTier({ ...base, softwareGpu: true }).tier === "software");
  check("bench: coarse non-compact is desktop without the lens",
    classifyTier({ ...base, coarsePointer: true }).tier === "desktop");
  check("bench: every compact device stays lean, probe or no probe",
    classifyTier({ ...base, compactFloor: true, coarsePointer: true }).tier === "lean" &&
    classifyTier({ ...base, compactFloor: true, coarsePointer: true, cpuProbeMs: 5, gpuRenderMs: 2 }).tier === "lean" &&
    !classifyTier({ ...base, compactFloor: true, coarsePointer: true }).liteLens);
  check("bench: a memory-pressure reload forces lean-reduced",
    classifyTier({ ...base, compactFloor: true, coarsePointer: true, reloadedUnderPressure: true }).tier === "lean-reduced");
  check("bench: budget Android signals force lean-reduced",
    classifyTier({ ...base, compactFloor: true, coarsePointer: true, deviceMemoryGB: 2, hardwareConcurrency: 8 }).tier === "lean-reduced" &&
    classifyTier({ ...base, compactFloor: true, coarsePointer: true, deviceMemoryGB: 4, hardwareConcurrency: 4 }).tier === "lean-reduced");
  check("bench: budgets exist for every tier and lean is the strictest phone promise",
    Object.values(TIER_BUDGETS).every((b) => b.p95FrameMs > 0 && b.textureMB > 0) &&
    TIER_BUDGETS.lean.p95FrameMs <= 33.3 &&
    TIER_BUDGETS["lean-reduced"].textureMB < TIER_BUDGETS.lean.textureMB);
}

// --- Phase A atmosphere: sky, height fog, exposure, PMREM buckets ----------
// The pure curves every tier shares; the rendering half is held by
// source checks below because no GPU exists in this suite.
{
  check("atmosphere: weather words classify once",
    weatherKindFromText("Light rain") === "wet" &&
    weatherKindFromText("Patchy fog") === "fog" &&
    weatherKindFromText("Mostly cloudy") === "cloudy" &&
    weatherKindFromText("Sunny") === "clear" &&
    weatherKindFromText("", true) === "wet");
  const states = [-30, -18, -8, -2, 0, 2, 7, 15, 35, 60, 90].flatMap((elevationDeg) =>
    (["clear", "cloudy", "wet", "fog"] as const).map((weather) =>
      atmosphereState({ elevationDeg, azimuthRad: 4.2, weather, loadRadius: 275 })));
  check("atmosphere: every sun/weather state is finite and ordered",
    states.every((st) =>
      [st.dayness, st.golden, st.nightness, st.cloudCoverage, st.cloudOpacity,
        st.starOpacity, st.sunDiscStrength, st.sunGlowStrength, st.exposure,
        st.environmentIntensity, st.fogNear, st.fogFar].every(Number.isFinite) &&
      st.fogFar > st.fogNear && st.exposure >= 1.05 && st.exposure <= 1.34 &&
      st.environmentIntensity > 0 && st.environmentIntensity <= 0.24 &&
      Math.abs(Math.hypot(...st.sunDirection) - 1) < 1e-9 &&
      [st.zenith, st.upper, st.horizon, st.fogColor, st.groundBounce]
        .every((c) => Number.isInteger(c) && c >= 0 && c <= 0xffffff)));
  const day = atmosphereState({ elevationDeg: 35, azimuthRad: 3.8, weather: "clear", loadRadius: 540 });
  const dusk = atmosphereState({ elevationDeg: 0, azimuthRad: 4.4, weather: "clear", loadRadius: 275 });
  const night = atmosphereState({ elevationDeg: -14, azimuthRad: 0, weather: "clear", loadRadius: 275 });
  const rainyNight = atmosphereState({ elevationDeg: -14, azimuthRad: 0, weather: "wet", loadRadius: 275 });
  check("atmosphere: day, dusk, night and rainy night read differently",
    day.dayness === 1 && dusk.golden > 0.5 && night.nightness > 0.9 &&
    day.sunDiscStrength === 1 && night.sunDiscStrength === 0 &&
    night.starOpacity > 0.9 && rainyNight.starOpacity === 0 &&
    rainyNight.cloudCoverage > night.cloudCoverage &&
    // Option 2 live-look haze: clear anchors restored past the
    // deep pass's tightened 760/495 (owner: considerably worse).
    day.fogFar === 880 && day.fogNear === 240 && dusk.fogFar <= 600);
  check("atmosphere: weather caps the fog anchors, never the near street",
    atmosphereState({ elevationDeg: 20, azimuthRad: 3, weather: "fog", loadRadius: 540 }).fogFar === 360 &&
    atmosphereState({ elevationDeg: 20, azimuthRad: 3, weather: "wet", loadRadius: 540 }).fogFar === 560 &&
    atmosphereState({ elevationDeg: 20, azimuthRad: 3, weather: "fog", loadRadius: 540 }).fogNear === 55);
  check("atmosphere: exposure rises as the sun leaves",
    exposureFor(-14, "clear") > exposureFor(35, "clear") &&
    exposureFor(2, "wet") >= exposureFor(2, "clear"));
  check("atmosphere: PMREM bucket is coarse, weather-aware, night-stable",
    atmosphereBucket(20, 3.0, "clear") === atmosphereBucket(24, 3.1, "clear") &&
    atmosphereBucket(20, 3.0, "clear") !== atmosphereBucket(20, 3.0, "wet") &&
    atmosphereBucket(-14, 0, "clear") === atmosphereBucket(-14, 3, "clear") &&
    atmosphereBucket(0, 4.4, "clear") !== atmosphereBucket(20, 3.8, "clear"));
  const fogAt = (distance: number, cameraY = 2, fragmentY = 0) =>
    heightFogFactor({ distance, cameraY, fragmentY, fogNear: 140, fogFar: 455 });
  check("height fog: clear near street, closed far edge, monotonic",
    fogAt(100) === 0 && fogAt(140) === 0 && fogAt(455) > 0.95 &&
    fogAt(200) < fogAt(300) && fogAt(300) < fogAt(455) &&
    heightFogFactor({ distance: Number.NaN, cameraY: 2, fragmentY: 0, fogNear: 140, fogFar: 455 }) === 0);
  check("height fog: tower tops and altitude stand clearer than the street",
    fogAt(455, 2, 220) < fogAt(455, 2, 0) &&
    heightFogFactor({ distance: 600, cameraY: 600, fragmentY: 0, fogNear: 715, fogFar: 1149 }) === 0 &&
    heightFogFactor({ distance: 1149, cameraY: 600, fragmentY: 0, fogNear: 715, fogFar: 1149 }) > 0.8);
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const skyDome = readFileSync(new URL("../client/src/skyDome.ts", import.meta.url), "utf8");
  const textures = readFileSync(new URL("../client/src/textures.ts", import.meta.url), "utf8");
  check("phase A: height fog installs before the first program compiles",
    game.indexOf("installHeightFog();") < game.indexOf("new THREE.WebGLRenderer"));
  check("phase A: painted sky and static environment are gone",
    !game.includes("skyTexture") && !game.includes("liveSkyTexture") &&
    !game.includes("cityEnvironmentCanvas") && !textures.includes("paintSky"));
  check("phase A: scene.environment is desktop-gloss only, compact stays lean",
    game.includes("? benchEnvOverride : desktopGloss") &&
    game.includes("scene.environment = on ? environment.texture() : null"));
  check("phase A: PMREM rebuilds debounced, in place, and disposes",
    game.includes("performance.now() + 650") &&
    skyDome.includes("pmrem.fromEquirectangular(equirect, target ?? undefined)") &&
    skyDome.includes("target?.dispose()") && game.includes("skyDome.dispose()") &&
    game.includes("environment.dispose()"));
}

// --- Phase B surfaces, grounding, local light -------------------------------
// Pure fields and curves; the rendering half is held by source checks
// because no GPU exists in this suite. The lean promise: shared maps
// under a byte ceiling, decals under quad caps, no dynamic lights.
{
  check("surfaces: six kinds, compact maps half the desktop size",
    SURFACE_KINDS.length === 6 &&
    detailMapSize(true) === 128 && detailMapSize(false) === 256);
  check("surfaces: the whole shared set fits its byte ceiling",
    detailSetBytes(true) < 1.8 * 1_048_576 &&
    detailSetBytes(false) < 6.5 * 1_048_576 &&
    DETAIL_REPEAT_PAIRS <= 9);
  for (const kind of SURFACE_KINDS) {
    const size = 64;
    const height = heightField(kind, size);
    const normal = normalMapData(kind, size);
    const orm = ormMapData(kind, size);
    check(`surfaces: ${kind} fields are finite, sized and in range`,
      height.length === size * size &&
      normal.length === size * size * 4 && orm.length === size * size * 4 &&
      [...height].every((v) => Number.isFinite(v) && v >= 0 && v <= 1.2));
    // The field is periodic at the wrap itself, or every wall in
    // the city wears a seam stripe.
    let seam = 0;
    for (let i = 0; i < 32; i++) {
      const t = i / 32;
      seam = Math.max(seam,
        Math.abs(heightAt(kind, 0, t) - heightAt(kind, 1, t)),
        Math.abs(heightAt(kind, t, 0) - heightAt(kind, t, 1)));
    }
    check(`surfaces: ${kind} height field tiles without a seam`, seam < 0.02);
    // Packed channels: AO never crushes to black, roughness stays
    // near its spec, metalness is the spec's own word.
    let aoMin = 255, roughMin = 255, roughMax = 0, metalOk = true;
    for (let i = 0; i < orm.length; i += 4) {
      aoMin = Math.min(aoMin, orm[i] ?? 255);
      roughMin = Math.min(roughMin, orm[i + 1] ?? 255);
      roughMax = Math.max(roughMax, orm[i + 1] ?? 0);
      if (Math.abs((orm[i + 2] ?? 0) - SURFACE_SPECS[kind].metalness * 255) > 1) metalOk = false;
    }
    check(`surfaces: ${kind} packed AO/roughness/metalness are sane`,
      aoMin > 90 && metalOk &&
      roughMin / 255 >= SURFACE_SPECS[kind].roughness - 0.3 &&
      roughMax / 255 <= SURFACE_SPECS[kind].roughness + 0.3);
    // Normal map decodes to unit vectors facing out of the wall.
    let unit = true;
    for (let i = 0; i < normal.length; i += 4 * 37) {
      const nx = (normal[i] ?? 128) / 127.5 - 1;
      const ny = (normal[i + 1] ?? 128) / 127.5 - 1;
      const nz = (normal[i + 2] ?? 255) / 127.5 - 1;
      if (nz <= 0 || Math.abs(Math.hypot(nx, ny, nz) - 1) > 0.06) unit = false;
    }
    check(`surfaces: ${kind} normals are unit and outward`, unit);
  }
  check("surfaces: brick relief bites harder than glass",
    SURFACE_SPECS.brick.normalStrength > SURFACE_SPECS.glass.normalStrength * 2 &&
    SURFACE_SPECS.glass.roughness < SURFACE_SPECS.asphalt.roughness - 0.5 &&
    SURFACE_SPECS.metal.metalness > 0.8 && SURFACE_SPECS.brick.metalness === 0);
  // Inside corners: an L footprint has exactly one, either winding;
  // a rectangle and a collinear wall have none.
  const ell: [number, number][] = [[0, 0], [10, 0], [10, 6], [5, 6], [5, 12], [0, 12]];
  check("grounding: concave vertices find the notch, either winding",
    concaveVertices(ell).filter(Boolean).length === 1 &&
    concaveVertices([...ell].reverse()).filter(Boolean).length === 1 &&
    concaveVertices([[0, 0], [10, 0], [10, 8], [0, 8]]).every((v) => !v) &&
    concaveVertices([[0, 0], [5, 0], [10, 0], [10, 8], [0, 8]]).every((v) => !v) &&
    concaveVertices([[0, 0], [Number.NaN, 1], [4, 4]]).every((v) => !v));
  check("local light: spill specs are bounded and ordered by glow",
    spillForShop("theatre-base").alpha > spillForShop("restaurant").alpha &&
    spillForShop("restaurant").alpha > spillForShop("plain").alpha &&
    spillForShop("no-such-shop").alpha === spillForShop("plain").alpha &&
    WINDOW_SPILL.alpha < spillForShop("plain").alpha + 0.05 &&
    SURFACE_KINDS.length > 0 &&
    ["theatre-base", "retail", "lobby", "plain"].every((id) => {
      const s = spillForShop(id);
      return s.alpha > 0 && s.alpha <= 0.75 && s.widthM >= 2 && s.widthM <= 9 &&
        s.washAlpha >= 0 && s.washAlpha < s.alpha;
    }));
  check("local light: spill variation is deterministic and bounded",
    spillVariation(12345) === spillVariation(12345) &&
    [0, 1, 999, 424242].every((seed) =>
      spillVariation(seed) >= 0.7 && spillVariation(seed) <= 1.25));
  check("local light: decal caps keep compact below desktop",
    decalCaps(true).spillQuads < decalCaps(false).spillQuads &&
    decalCaps(true).aoQuads <= 1400 && decalCaps(true).glowPoints <= 240);
  check("ground weather: targets follow falling, ground snow and sky word",
    groundWeatherTargets({ falling: "rain", groundSnow: false, weather: "wet" }).wet === 1 &&
    groundWeatherTargets({ falling: null, groundSnow: true, weather: "clear" }).snow === 1 &&
    groundWeatherTargets({ falling: null, groundSnow: false, weather: "clear" }).wet === 0 &&
    groundWeatherTargets({ falling: null, groundSnow: false, weather: "fog" }).wet > 0.15 &&
    groundWeatherTargets({ falling: null, groundSnow: false, weather: "fog" }).wet < 0.3 &&
    groundWeatherTargets({ falling: "snow", groundSnow: false, weather: "wet" }).snow > 0);
  let soaked = { wet: 0, snow: 0 };
  let dried = { wet: 1, snow: 1 };
  for (let i = 0; i < 90; i++) {
    soaked = advanceGroundWeather(soaked, { wet: 1, snow: 1 }, 1);
    dried = advanceGroundWeather(dried, { wet: 0, snow: 0 }, 1);
  }
  check("ground weather: easing is bounded, monotonic and NaN-safe",
    soaked.wet > 0.5 && soaked.wet <= 1 && soaked.snow > 0.3 && soaked.snow <= 1 &&
    dried.wet < 0.5 && dried.wet >= 0 && dried.snow === 0 &&
    advanceGroundWeather({ wet: Number.NaN, snow: 2 }, { wet: 1, snow: 0 }, Number.NaN).wet >= 0 &&
    advanceGroundWeather({ wet: 0.4, snow: 0.4 }, { wet: 1, snow: 1 }, 0).wet === 0.4);
  check("ground weather: street reflection rises with wetness only",
    streetEnvIntensity(0) > 0.12 && streetEnvIntensity(0) < 0.25 &&
    streetEnvIntensity(1) > 0.45 && streetEnvIntensity(1) < 0.6 &&
    streetEnvIntensity(Number.NaN) === streetEnvIntensity(0));
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const textures = readFileSync(new URL("../client/src/textures.ts", import.meta.url), "utf8");
  check("phase B: detail maps wire normal/AO/roughness/metalness, shared",
    textures.includes("mat.normalMap = maps.normalMap") &&
    textures.includes("mat.aoMap = maps.ormMap") &&
    textures.includes("mat.roughnessMap = maps.ormMap") &&
    textures.includes("mat.metalnessMap = maps.ormMap") &&
    textures.includes("detailCache.set(key, maps)"));
  check("phase B: facade families pick their own detail kind",
    textures.includes('s.wall === "brick" ? ["brick", 6, 6]') &&
    textures.includes('s.wall === "glass" ? ["glass", 3, 3]') &&
    textures.includes('s.wall === "panel" ? ["metal", 4, 4]'));
  check("phase B: no dynamic lights were added for local light",
    !game.includes("new THREE.PointLight") &&
    !game.includes("new THREE.SpotLight") &&
    game.includes("spillDecals.build(shared.spillDecal)") &&
    game.includes("tile.spill.visible = lampsOn"));
  check("phase B: baked AO bands and base strips are in the tile build",
    game.includes("AO_GROUND_LINE") && game.includes("AO_CORNICE") &&
    game.includes("addAoBaseStrip(edge.a, edge.b, edge.nx, edge.nz)") &&
    game.includes("concaveVertices(ring)"));
  check("phase B: one wet/snow uniform pair drives the ground",
    game.includes("uGroundWet") && game.includes("uGroundSnow") &&
    game.includes("advanceGroundWeather(groundWeather, target, dt)") &&
    game.includes("streetEnvIntensity(next.wet, groundGlow)"));
  check("phase B: glass reflects harder at dusk and emits per family",
    textures.includes('envMapIntensity: (mode === "dusk" ? 1.2 : 0.9)') &&
    game.includes('windowEmissiveScale(facadeDef(id).wall === "glass")'));
  check("phase B: bench reports the surface budget",
    game.includes("detailTextureMB: surfaceDetailStats().bytes") &&
    game.includes("groundWet: groundWeather.wet"));
}

// --- Phase C lean perceptual wins: CSS grade, earned resolution ------------
// No lite lens, no full-screen pass. Depth is Phase A's aerial
// perspective and grounding Phase B's baked AO (guarded above); this
// block holds the grade curves, the earned-resolution ceilings, and
// the governor order — lens first, earned pixels next, grade next.
{
  const day = leanGradeFor({ dayness: 1, golden: 0, nightness: 0, weather: "clear" });
  const dusk = leanGradeFor({ dayness: 0.3, golden: 1, nightness: 0.2, weather: "clear" });
  const night = leanGradeFor({ dayness: 0, golden: 0, nightness: 1, weather: "clear" });
  const rainyNight = leanGradeFor({ dayness: 0, golden: 0, nightness: 1, weather: "wet" });
  check("lean grade: dusk warms, night cools and seats deeper, rain cools",
    dusk.warm > day.warm && dusk.warm > night.warm &&
    night.vignette > day.vignette && night.cool > day.cool &&
    rainyNight.cool > night.cool && rainyNight.warm === 0);
  check("lean grade: every weight bounded and NaN-safe",
    [day, dusk, night, rainyNight,
      leanGradeFor({ dayness: Number.NaN, golden: 9, nightness: -3, weather: "fog" })]
      .every((g) => [g.vignette, g.warm, g.cool].every(Number.isFinite) &&
        g.vignette >= 0.1 && g.vignette <= 0.25 &&
        g.warm >= 0 && g.warm <= 0.1 && g.cool >= 0 && g.cool <= 0.115));
  const background = leanGradeBackground(dusk);
  check("lean grade: one gradient layer, clear centre, no blend mode",
    background.includes("radial-gradient") && background.includes("linear-gradient") &&
    background.includes("rgba(8,10,22,0) 56%") && !background.includes("blend"));
  check("lean grade: hides under the lens, returns when it drops, bench outranks",
    !leanGradeWanted({ lensEnabled: true, governorOff: false, benchOverride: null }) &&
    leanGradeWanted({ lensEnabled: false, governorOff: false, benchOverride: null }) &&
    !leanGradeWanted({ lensEnabled: false, governorOff: true, benchOverride: null }) &&
    leanGradeWanted({ lensEnabled: true, governorOff: true, benchOverride: true }) &&
    !leanGradeWanted({ lensEnabled: false, governorOff: false, benchOverride: false }));
  // Earned resolution ceilings by device shape: a phone pane binds
  // on the cap, a full-screen iPad pane binds on area below the
  // minimum gain (it simply never earns), desktop never earns.
  const phoneCeiling = earnedPixelRatioCeiling({
    start: 1, area: 393 * 700, devicePixelRatio: 3, eligible: true });
  const ipadCeiling = earnedPixelRatioCeiling({
    start: 1, area: 820 * 1180, devicePixelRatio: 2, eligible: true });
  check("earned resolution: phone pane caps, iPad pane area-binds below min gain",
    phoneCeiling === EARNED_PIXEL_RATIO_MAX &&
    ipadCeiling - 1 < EARN_MIN_GAIN &&
    393 * 700 * phoneCeiling * phoneCeiling <= COMPACT_BACKING_PIXEL_CEILING &&
    820 * 1180 * ipadCeiling * ipadCeiling <= COMPACT_BACKING_PIXEL_CEILING * 1.02);
  check("earned resolution: ineligible and non-finite inputs stay at start",
    earnedPixelRatioCeiling({ start: 1, area: 100_000, devicePixelRatio: 3, eligible: false }) === 1 &&
    earnedPixelRatioCeiling({ start: 0.7, area: Number.NaN, devicePixelRatio: Number.NaN, eligible: true }) >= 0.7 &&
    earnedPixelRatioCeiling({ start: 1.25, area: 2_000_000, devicePixelRatio: 2, eligible: true }) === 1.25);
  check("earned resolution: steps climb and stop at the ceiling",
    nextEarnedPixelRatio(1.15, 1.35) === 1.35 &&
    nextEarnedPixelRatio(1.3, 1.35) === 1.35 &&
    nextEarnedPixelRatio(1.35, 1.35) === 1.35 &&
    EARN_SECONDS >= 2 && EARN_SECONDS <= 5);
  // 2026-12-26, fifth striping report: the lines cleared exactly
  // when Fred's ring turned blue-to-light, a load-dependent
  // 86 s after entering — the earned step landing after earning
  // waited for streaming AND refresh-rate frames. Compact WebGL
  // now starts AT the settled ceiling inside the same backing
  // budget; lean-reduced, budget and WebGPU opt-in keep their
  // protected starts and earn in seconds.
  check("settled start: phone starts at ceiling, protected starts unmoved",
    compactStartPixelRatio({ area: 932 * 430, devicePixelRatio: 3,
      backingCeiling: COMPACT_BACKING_PIXEL_CEILING,
      leanReduced: false, budgetDevice: false, webgpuOptIn: false }) ===
      EARNED_PIXEL_RATIO_MAX &&
    932 * 430 * EARNED_PIXEL_RATIO_MAX * EARNED_PIXEL_RATIO_MAX <=
      COMPACT_BACKING_PIXEL_CEILING &&
    compactStartPixelRatio({ area: 820 * 1180, devicePixelRatio: 2,
      backingCeiling: COMPACT_BACKING_PIXEL_CEILING,
      leanReduced: false, budgetDevice: false, webgpuOptIn: false }) === 1.04 &&
    compactStartPixelRatio({ area: 1297 * 837, devicePixelRatio: 2,
      backingCeiling: STRONG_COMPACT_BACKING_PIXEL_CEILING,
      leanReduced: false, budgetDevice: false, webgpuOptIn: false }) >= 1.19 &&
    compactStartPixelRatio({ area: 932 * 430, devicePixelRatio: 3,
      backingCeiling: COMPACT_BACKING_PIXEL_CEILING,
      leanReduced: true, budgetDevice: false, webgpuOptIn: false }) === 1 &&
    compactStartPixelRatio({ area: 800 * 360, devicePixelRatio: 2,
      backingCeiling: COMPACT_BACKING_PIXEL_CEILING,
      leanReduced: false, budgetDevice: true, webgpuOptIn: false }) === 1.15 &&
    compactStartPixelRatio({ area: 932 * 430, devicePixelRatio: 3,
      backingCeiling: COMPACT_BACKING_PIXEL_CEILING,
      leanReduced: false, budgetDevice: false, webgpuOptIn: true }) === 1.15 &&
    Number.isFinite(compactStartPixelRatio({ area: Number.NaN,
      devicePixelRatio: Number.NaN, backingCeiling: Number.NaN,
      leanReduced: false, budgetDevice: false, webgpuOptIn: false })));
  check("earned resolution: lean-reduced signals never earn",
    leanReducedSignals({ deviceMemoryGB: null, hardwareConcurrency: 6, reloadedUnderPressure: true }) &&
    leanReducedSignals({ deviceMemoryGB: 2, hardwareConcurrency: 8, reloadedUnderPressure: false }) &&
    leanReducedSignals({ deviceMemoryGB: 4, hardwareConcurrency: 4, reloadedUnderPressure: false }) &&
    !leanReducedSignals({ deviceMemoryGB: null, hardwareConcurrency: 6, reloadedUnderPressure: false }) &&
    earnedResolutionEligible({ phone: true, lowPower: false, leanReduced: false }) &&
    !earnedResolutionEligible({ phone: true, lowPower: false, leanReduced: true }) &&
    !earnedResolutionEligible({ phone: false, lowPower: false, leanReduced: false }) &&
    !earnedResolutionEligible({ phone: true, lowPower: true, leanReduced: false }));
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  check("phase C: grade layer is pointer-transparent, aria-hidden, disposed",
    game.includes('gradeOverlay.setAttribute("aria-hidden", "true")') &&
    game.includes("pointer-events:none") &&
    game.includes("gradeOverlay.remove()") &&
    game.includes("refreshGradeOverlay(); // the lean vignette/wash follows the same sun"));
  // 2026-12-26, sixth report: the flip was the lens dying.
  // qualityTimer only accumulates once streaming finishes, so
  // lens-first made bloom/DOF vanish and Fred's ring turn
  // blue-to-light seconds after "Streaming… 1 to go" cleared,
  // on the web/desktop path compact earning never touches
  // (his iPhone pane never reproduced it). The lens now stays
  // for the session once presented, and the governor may not
  // shed pixels, shadows or load radius under it: web quality
  // does not step down mid-session, so entry look is settled
  // look and streaming completion changes nothing visual.
  check("phase C: lens retained for the session, no quality step-down under it",
    !game.includes("polish.disable()") &&
    !game.includes("lensPixelFloor") &&
    // Measured scaler floor with or without the lens.
    game.includes("pixelRatio > governorPixelFloor(pixelRatioHome) + 0.001") &&
    game.includes("!polish?.enabled && sun.castShadow") &&
    game.includes("!polish?.enabled && LOAD_RADIUS > 300") &&
    game.indexOf("pixelRatio > pixelRatioStart + 0.001") <
      game.indexOf("gradeGovernorOff = true") &&
    game.indexOf("gradeGovernorOff = true") <
      game.indexOf("pixelRatio > governorPhonePixelFloor()"));
  {
    const polishSrc = readFileSync(
      new URL("../client/src/polishPass.ts", import.meta.url), "utf8");
    // Keeping the lens for the session kept its shader's bug for
    // the session (his ceiling screenshot, 2026-12-26): the depth
    // occlusion contour-banded flat ceilings/walls at grazing
    // angles, sharpening crispened the bands, and the saturation/
    // contrast grade pushed the feet ring saturated blue. Those
    // stages are removed outright; bloom, depth softness and a
    // triangular dither are the whole lens, so the in-focus frame
    // is the plain settled frame and nothing can flip.
    check("lens fixed, not just kept: no occlusion/sharpen/grade stages",
      polishSrc.includes("smoothstep(0.62, 1.4, lum) * 0.23") &&
      polishSrc.includes("mix(sharpColor, soft, amount)") &&
      polishSrc.includes("ign(gl_FragCoord.xy) + ign(gl_FragCoord.xy + 17.0) - 1.0) / 255.0") &&
      !polishSrc.includes("AO_FRAG") &&
      !polishSrc.includes("tAo") &&
      !polishSrc.includes("aoTarget") &&
      !polishSrc.includes("aoWeight") &&
      !polishSrc.includes("occluded +=") &&
      !polishSrc.includes("vec3 crisp") &&
      !polishSrc.includes("mix(vec3(grey)") &&
      !polishSrc.includes("0.04 * (color - 0.32)"));
  }
  check("phase C: earning needs refresh-rate frames, not finished streaming",
    game.includes("frameEma < 17.4") &&
    game.includes("earnTimer > EARN_SECONDS") &&
    game.includes("earnedRevoked = true;") &&
    game.includes("(!benchMode || benchResolutionOverride === true)") &&
    // The 86 s striping window: earning waited for the streamer.
    // Refresh-rate frames during streaming are the proof now.
    !game.includes("transitState?.kind !== \"tram\" &&\n          streamingCount() === 0 &&\n          (!benchMode") &&
    game.includes("compactStartPixelRatio({") &&
    game.includes("webgpuOptIn: false")); // Auto default: settled phone start stands 
  check("phase C: AA is recorded MSAA, no FXAA pass was added",
    game.includes("antialiasActual = gl.getContextAttributes()?.antialias") &&
    !game.includes("FXAAShader") && !game.includes("SMAAPass") &&
    !game.includes("EffectComposer"));
  check("phase C: bench experiments refuse outside bench and snapshot reports perceptual",
    game.includes("gradeExperiment: (on) => {\n      if (!benchMode) return false;") &&
    game.includes("resolutionExperiment: (on) => {\n      if (!benchMode) return false;") &&
    game.includes("perceptual: {") && game.includes("backingPixels:"));
}

// --- Characters: profile truth, LOD budgets, sculpted skinned/VAT bodies ---
// people.ts decides who somebody is once; characterLod.ts decides how
// much of them a tier draws; characterModel.ts builds the shared
// skeleton, sculpted geometry (CC0 Quaternius base, see DATA-PLAN.md)
// and VAT. Phones/tablets stay lean: small near/mid caps, crowd size
// unchanged, no lite lens, no full-screen pass. Faces are modeled;
// no painted face patch or atlas may return.
{
  const rolls = (v: number): PersonRolls => ({
    build: v, scale: v, age: v, hair: v, face: v, bag: v, coat: v,
    pants: v, skin: v, hairColor: v, shoes: v, shirt: v, bagColor: v,
    accent: v, coatLong: v, scarf: v, bareArms: v, shorts: v,
  });
  let profileOk = true;
  for (const v of [0, 0.17, 0.38, 0.55, 0.73, 0.91, 0.999]) {
    const woman = personProfileFor("woman", "office", rolls(v));
    const man = personProfileFor("man", "office", rolls(v));
    profileOk &&= [0, 1, 2, 3].includes(woman.hairStyle) &&
      ![1, 4].includes(woman.faceStyle) &&
      [0, 3, 4, 5].includes(man.hairStyle) &&
      woman.build >= 0.82 && woman.build <= 1.06 &&
      man.build >= 0.94 && man.build <= 1.24 &&
      woman.scale >= 0.9 && woman.scale <= 1.03 &&
      man.scale >= 0.94 && man.scale <= 1.08 &&
      woman.bag >= 0 && woman.bag <= 3;
  }
  check("characters profile: presentation owns hair, face, build, scale, bag", profileOk);
  const retiree = personProfileFor("woman", "retiree", rolls(0.5));
  const student = personProfileFor("man", "student", rolls(0.5));
  check("characters profile: age follows role, grey/lean/stride follow age",
    retiree.age >= 0.78 && retiree.ageBand === "senior" &&
    retiree.lean === 0.085 && retiree.stride === 0.72 &&
    student.age <= 0.28 && student.ageBand === "young" &&
    student.lean === 0 && student.stride === 1);
  const summer = seasonalOutfitFor(rolls(0), "summer");
  const winter = seasonalOutfitFor(rolls(0), "winter");
  check("characters seasonal: summer bare, winter coated, never both",
    summer.bareArms && summer.shorts && !summer.coatLong && !summer.scarf &&
    winter.coatLong && winter.scarf && !winter.bareArms && !winter.shorts &&
    seasonalOutfitFor(rolls(0.99), "summer").coatLong === false);
  const profile = personProfileFor("woman", "teacher", rolls(0.42));
  const summerPal = paletteForProfile(profile, "summer");
  const winterPal = paletteForProfile(profile, "winter");
  check("characters palette: identity colours stable across seasons",
    summerPal.skin === winterPal.skin && summerPal.hair === winterPal.hair &&
    summerPal.pants === winterPal.pants && summerPal.shoes === winterPal.shoes &&
    summerPal.bag === winterPal.bag);

  const lean = characterBudgets({ phone: true, lowPower: false, leanReduced: false, coarse: true, desktopGloss: false, qualitySpent: 0 });
  const leanReduced = characterBudgets({ phone: true, lowPower: false, leanReduced: true, coarse: true, desktopGloss: false, qualitySpent: 0 });
  const software = characterBudgets({ phone: false, lowPower: true, leanReduced: false, coarse: false, desktopGloss: false, qualitySpent: 0 });
  const gloss = characterBudgets({ phone: false, lowPower: false, leanReduced: false, coarse: false, desktopGloss: true, qualitySpent: 0 });
  const squeezed = characterBudgets({ phone: true, lowPower: false, leanReduced: false, coarse: true, desktopGloss: false, qualitySpent: 1 });
  check("characters budgets: lean caps small, squeezed tiers smaller, gloss spends headroom",
    lean.nearCap === 4 && lean.midCap === 20 && lean.nearDistance === 22 &&
    lean.midDistance === 64 && leanReduced.nearDistance === 18 &&
    leanReduced.nearCap === 2 && leanReduced.midCap < lean.midCap &&
    software.nearCap === 2 && software.vatFramesPerClip === 8 &&
    gloss.nearCap === 12 && gloss.midCap === 48 &&
    squeezed.nearCap >= 1 && squeezed.nearCap < lean.nearCap &&
    squeezed.midCap < lean.midCap &&
    lean.nearTriangles === 5800 && lean.midTriangles === 2450);
  check("characters LOD: hysteresis, social reach, NaN sinks far",
    wantedLod(21, "far", lean, false) === "near" &&
    wantedLod(27, "near", lean, false) === "near" &&
    wantedLod(27, "far", lean, false) === "mid" &&
    wantedLod(30, "far", lean, true) === "near" &&
    wantedLod(70, "mid", lean, false) === "mid" &&
    wantedLod(90, "mid", lean, false) === "far" &&
    wantedLod(Number.NaN, "near", lean, true) === "far");
  const candidates = Array.from({ length: 40 }, (_, index) => ({
    index, distance: 5 + index, current: "far" as const,
    social: index === 39, eligible: index !== 0,
    // Out of sight: promotions happen behind the camera first, so
    // caps fill over successive assignments without a single
    // in-view swap (owner phone gate: vanishing characters).
    inView: false, seen: true,
  }));
  candidates.push({ index: 40, distance: Number.NaN, current: "far" as const, social: true, eligible: true, inView: false, seen: true });
  const assigned = assignCharacterLods(candidates, lean);
  // Promotions are rationed per assignment, so caps fill over
  // successive assignments, never overshoot, and ineligible/NaN
  // stay far.
  let settled = assigned;
  for (let tick = 0; tick < 6; tick++) {
    settled = assignCharacterLods(candidates.map((c, i) => ({
      ...c, current: settled[i]?.lod ?? "far" as const,
      slot: settled[i]?.slot,
    })), lean);
  }
  check("characters assignment: caps hard, ineligible/NaN far, near-wanters fall to mid",
    assigned.filter((a) => a.lod === "near").length <= lean.nearCap &&
    assigned.filter((a) => a.lod === "mid").length <= lean.midCap &&
    settled.filter((a) => a.lod === "near").length === lean.nearCap &&
    settled.filter((a) => a.lod === "mid").length === lean.midCap &&
    assigned[0]?.lod === "far" && assigned[40]?.lod === "far" &&
    new Set(settled.filter((a) => a.lod === "near").map((a) => a.slot)).size === lean.nearCap);
  check("characters assignment: deterministic for equal inputs",
    JSON.stringify(assignCharacterLods(candidates, lean)) === JSON.stringify(assigned));
  // The phone gate: the crowd in front of the camera must not swap
  // bodies; detail arrives out of sight or at talking distance.
  const viewCandidates = [
    { index: 0, distance: 6, current: "far" as const, social: false, eligible: true, inView: false },
    { index: 1, distance: 9, current: "far" as const, social: false, eligible: true, inView: true },
    { index: 2, distance: 12, current: "far" as const, social: false, eligible: true, inView: true },
    { index: 3, distance: 15, current: "far" as const, social: false, eligible: true, inView: true },
    { index: 4, distance: 18, current: "far" as const, social: false, eligible: true, inView: true },
  ];
  const viewFirst = assignCharacterLods(viewCandidates, lean);
  // Stability over detail in view: urgent close newcomers (9 m,
  // 12 m) take near slots at once and the unseen 6 m person
  // promotes behind the camera, but the in-view 15 m and 18 m
  // people hold their far bodies — no swap under the player's
  // eyes until they come close or cycle out of sight.
  let viewAssigned = viewFirst;
  for (let tick = 0; tick < 3; tick++) {
    viewAssigned = assignCharacterLods(viewCandidates.map((c, i) => ({
      ...c, current: viewAssigned[i]?.lod ?? "far" as const,
      slot: viewAssigned[i]?.slot,
    })), lean);
  }
  check("characters assignment: in-view crowd holds its bodies, urgent and unseen promote",
    viewAssigned[0]?.lod === "near" &&
    viewAssigned[1]?.lod === "near" && viewAssigned[2]?.lod === "near" &&
    viewAssigned[3]?.lod === "far" && viewAssigned[4]?.lod === "far");

  let clipsOk = true;
  for (const clip of ["idle", "walk", "run"] as const) {
    for (const phase of [0, 0.25, 0.5, 0.83, 1, 2.25, Number.NaN]) {
      const pose = characterClipPose(clip, phase);
      clipsOk &&= Object.values(pose).every(Number.isFinite);
    }
    const a = characterClipPose(clip, 0.3);
    const b = characterClipPose(clip, 1.3);
    clipsOk &&= Math.abs(a.thighL - b.thighL) < 1e-9 &&
      Math.abs(a.shoulderR - b.shoulderR) < 1e-9;
  }
  const walkA = characterClipPose("walk", 0.25);
  const walkB = characterClipPose("walk", 0.75);
  check("characters clips: finite, periodic, legs counter-swing",
    clipsOk && walkA.thighL > 0.3 && walkA.thighR < -0.3 &&
    walkB.thighL < -0.3 && walkB.thighR > 0.3 &&
    characterClipPose("run", 0.25).lean > characterClipPose("walk", 0.25).lean);
  const blendStanding = characterClipBlend({ standing: true, speed: 5, alarm: 1, escapeSpeed: 5 });
  const blendRun = characterClipBlend({ standing: false, speed: 4.7, alarm: 0.8, escapeSpeed: 2 });
  const blendWalk = characterClipBlend({ standing: false, speed: 1.2, alarm: 0, escapeSpeed: 0 });
  check("characters blend: standing idle, hostile runs, weights sum to one",
    blendStanding.idle === 1 && blendRun.run > 0.8 && blendWalk.walk > 0.9 &&
    [blendStanding, blendRun, blendWalk].every(
      (b) => Math.abs(b.idle + b.walk + b.run - 1) < 1e-9));
  const layout = vatLayout(2499, 12);
  const frame = vatFrameBlend("walk", 0.99, 12);
  check("characters VAT layout: one half-float texture, frames wrap in clip",
    layout.totalFrames === 36 &&
    layout.textureBytes === 2499 * 36 * 8 &&
    frame.rowA === 23 && frame.rowB === 12 && frame.weight > 0.8);
  check("characters parts: bald wears no hair, accessories follow variant",
    !characterPartVisible(CHARACTER_PARTS.hair4, { hairStyle: 4, bag: 0, coatLong: false, scarf: false, bareArms: false, shorts: false }) &&
    characterPartVisible(CHARACTER_PARTS.hair5, { hairStyle: 5, bag: 0, coatLong: false, scarf: false, bareArms: false, shorts: false }) &&
    characterPartVisible(CHARACTER_PARTS.pack, { hairStyle: 0, bag: 1, coatLong: false, scarf: false, bareArms: false, shorts: false }) &&
    !characterPartVisible(CHARACTER_PARTS.toteHand, { hairStyle: 0, bag: 1, coatLong: false, scarf: false, bareArms: false, shorts: false }) &&
    !characterPartVisible(CHARACTER_PARTS.shirt, { hairStyle: 0, bag: 0, coatLong: true, scarf: false, bareArms: false, shorts: false }) &&
    characterPartVisible(CHARACTER_PARTS.beard, { hairStyle: 4, bag: 0, coatLong: false, scarf: false, bareArms: false, shorts: false, presentation: "man", faceStyle: 1 }) &&
    !characterPartVisible(CHARACTER_PARTS.beard, { hairStyle: 1, bag: 0, coatLong: false, scarf: false, bareArms: false, shorts: false, presentation: "woman", faceStyle: 0 }) &&
    characterPartVisible(CHARACTER_PARTS.glasses, { hairStyle: 0, bag: 0, coatLong: false, scarf: false, bareArms: false, shorts: false, faceStyle: 2 }) &&
    characterPartVisible(CHARACTER_PARTS.bodyWoman, { hairStyle: 1, bag: 0, coatLong: false, scarf: false, bareArms: false, shorts: false, presentation: "woman" }) &&
    !characterPartVisible(CHARACTER_PARTS.bodyMan, { hairStyle: 1, bag: 0, coatLong: false, scarf: false, bareArms: false, shorts: false, presentation: "woman" }) &&
    !characterPartVisible(CHARACTER_PARTS.sleeveForeWoman, { hairStyle: 1, bag: 0, coatLong: false, scarf: false, bareArms: true, shorts: false, presentation: "woman" }));

  let nearWorst = 0;
  let nearMin = Infinity;
  let midWorst = 0;
  for (const presentation of ["woman", "man"] as const) {
   for (const hairStyle of presentation === "woman" ? [0, 1, 2, 3] : [0, 3, 4, 5]) {
    for (const bag of [0, 1, 2, 3]) {
      for (const coatLong of [false, true]) {
        const variant = { hairStyle, bag, coatLong, scarf: true, bareArms: false, shorts: false, presentation, faceStyle: presentation === "man" ? 1 : 2 };
        nearWorst = Math.max(nearWorst, characterVisibleTriangles("near", variant));
        midWorst = Math.max(midWorst, characterVisibleTriangles("mid", variant));
        nearMin = Math.min(nearMin, characterVisibleTriangles("near",
          { ...variant, bag: 0, scarf: false, coatLong: false }));
       }
      }
    }
  }
  check("characters geometry: near sculpt visible triangles, mid under ceiling",
    nearMin >= 3000 && nearWorst <= lean.nearTriangles &&
    midWorst <= lean.midTriangles);
  const body = characterNearBodyGeometry();
  const full = characterMidFullGeometry();
  let geometryOk = true;
  for (const geometry of [body, full, characterMidBatchGeometry(1)]) {
    for (const name of ["position", "normal", "uv", "color", "aPalette", "aPart", "skinWeight"]) {
      const attr = geometry.getAttribute(name);
      for (let i = 0; i < attr.count * attr.itemSize; i++) {
        if (!Number.isFinite(attr.array[i] as number)) geometryOk = false;
      }
    }
    const weights = geometry.getAttribute("skinWeight");
    for (let v = 0; v < weights.count; v++) {
      const sum = weights.getX(v) + weights.getY(v) +
        weights.getZ(v) + weights.getW(v);
      if (Math.abs(sum - 1) > 0.001) geometryOk = false;
    }
  }
  check("characters geometry: finite attributes, skin weights sum to one", geometryOk);
  // The disconnected-arms regression: at each limb joint the parent
  // bone must own the top of the segment and the segment's own bone
  // the bottom. Sample the merged weights by bind-space region —
  // an inverted blend range fails here before it reaches a phone.
  {
    const pos = body.getAttribute("position");
    const idx = body.getAttribute("skinIndex");
    const wgt = body.getAttribute("skinWeight");
    const boneWeight = (v: number, name: string) => {
      const target = CHARACTER_BONES.indexOf(name as never);
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        if (idx.getComponent(v, k) === target) sum += wgt.getComponent(v, k);
      }
      return sum;
    };
    const region = (
      xMin: number, xMax: number, yMin: number, yMax: number,
    ) => {
      const totals = new Map<string, number>();
      let count = 0;
      for (let v = 0; v < pos.count; v++) {
        const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v);
        if (x < xMin || x > xMax || y < yMin || y > yMax ||
            z < -0.09 || z > 0.09) continue;
        count++;
        for (const name of CHARACTER_BONES) {
          totals.set(name, (totals.get(name) ?? 0) + boneWeight(v, name));
        }
      }
      const avg = (name: string) => count ? (totals.get(name) ?? 0) / count : 0;
      return { count, avg };
    };
    // Lower upper-arm (just above the elbow): the arm bone, not torso.
    const upperArmLow = region(0.2, 0.32, 1.2, 1.3);
    // Upper forearm (just below the elbow): elbow/arm, not torso,
    // and the elbow owns more of it than the shoulder does lower down.
    const forearmLow = region(0.24, 0.32, 0.96, 1.06);
    const shinLow = region(0.04, 0.2, 0.16, 0.28);
    check("characters joints: limb blends own the right end of each segment",
      upperArmLow.count > 8 && upperArmLow.avg("armR") > 0.55 &&
      upperArmLow.avg("torso") < 0.3 &&
      forearmLow.count > 2 && forearmLow.avg("elbowR") > 0.6 &&
      forearmLow.avg("torso") < 0.05 &&
      shinLow.count > 4 && shinLow.avg("kneeR") > 0.6 &&
      shinLow.avg("legR") < 0.3);
  }
  // The sculpt gate, as dimensions: crown at human height, shoe toe
  // past the shin, sole on the ground, long hair past the shoulders,
  // and a head at human measure — the puffy stacked-sphere head and
  // the painted face patch are both gone for good.
  {
    const bounds = (geo: THREE.BufferGeometry) => {
      geo.computeBoundingBox();
      return geo.boundingBox as THREE.Box3;
    };
    const bodyBox = bounds(body);
    const hairBox = bounds(characterNearHairGeometry(1) as THREE.BufferGeometry);
    const pos = body.getAttribute("position");
    let headMinX = 9, headMaxX = -9, headMinY = 9, headMaxY = -9;
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v), y = pos.getY(v);
      if (y > 1.58 && Math.abs(x) < 0.1) {
        headMinX = Math.min(headMinX, x); headMaxX = Math.max(headMaxX, x);
        headMinY = Math.min(headMinY, y); headMaxY = Math.max(headMaxY, y);
      }
    }
    check("characters silhouette: sculpt crown, shoe, hair volume",
      bodyBox.max.y > 1.7 && bodyBox.max.y < 1.82 &&
      bodyBox.max.z > 0.15 &&
      bodyBox.min.y < 0.005 &&
      hairBox.min.y < 1.56 &&
      hairBox.max.x > 0.11);
    check("characters rebuild: modeled head at human measure, not puffy",
      headMaxX - headMinX < 0.21 && headMaxX - headMinX > 0.13 &&
      headMaxY > 1.7 && headMaxY - headMinY > 0.12 &&
      characterFaceDetailGeometry().index!.count > 300);
    const farHead = characterFarPartGeometry("head") as THREE.BufferGeometry;
    const farEyes = characterFarPartGeometry("eyes") as THREE.BufferGeometry;
    const farBrows = characterFarPartGeometry("brows") as THREE.BufferGeometry;
    check("characters far: sculpt head and modeled face parts exist",
      farHead.index!.count > 600 && farEyes.index!.count > 200 &&
      farBrows.index!.count > 200 &&
      characterFarPartGeometry("hair4") === null &&
      (characterFarPartGeometry("torso") as THREE.BufferGeometry).index!.count > 50);
    // Owner gate 2026-12-22: "something is off with heads of
    // NPCs". The crowd head was the far-decimated sculpt (98
    // triangles, pointed crown), eyes+brows one part instanced
    // near-black, the neck region's trapezius hanging skin
    // spikes from the collar, buns decimated to elf-ear cones,
    // cap brims rotated sideways, hexagonal glasses, long hair
    // masking the face, cap-coloured hair under caps. Held as
    // dimensions so none of it creeps back.
    check("npc heads: mid head, split eyes/brows, no spikes or elf ears",
      (() => {
        const bounds = (name: string) => {
          const geo = characterFarPartGeometry(name) as THREE.BufferGeometry;
          geo.computeBoundingBox();
          return geo.boundingBox as THREE.Box3;
        };
        const neck = bounds("neck"), buns = bounds("hair2");
        const cap = bounds("cap"), long = bounds("hair1");
        const glasses = bounds("glasses"), beard = bounds("beard");
        const model = readFileSync(
          new URL("../client/src/characterModel.ts", import.meta.url), "utf8");
        const gameSrc = readFileSync(
          new URL("../client/src/game.ts", import.meta.url), "utf8");
        return neck.max.x < 0.075 && neck.min.x > -0.075 &&
          buns.max.x < 0.155 && buns.min.x > -0.155 &&
          cap.max.z > 0.15 && cap.max.x < 0.1 && cap.min.x > -0.1 &&
          long.max.z < 0.1 &&
          glasses.max.x < 0.07 && glasses.min.x > -0.07 &&
          beard.max.x < 0.095 &&
          model.includes('appendFarSegment(b, [14], undefined, false, "manMid")') &&
          model.includes("filterBuilderByPalette") &&
          gameSrc.includes("pedParts.eyes") &&
          gameSrc.includes("pedParts.brows") &&
          gameSrc.includes("pedParts.capHair") &&
          !gameSrc.includes("pedParts.face");
      })());
  }
  const { bones } = createCharacterSkeleton();
  setCharacterVariant(bones, { hairStyle: 4, bag: 2, coatLong: true, scarf: false, bareArms: true, shorts: true, presentation: "man", faceStyle: 1 });
  check("characters skeleton: variant bones collapse unworn hair/accessories",
    bones.hair4.scale.x < 0.001 && bones.pack.scale.x < 0.001 &&
    bones.toteHand.scale.x === 1 && bones.skirt.scale.x === 1 &&
    bones.shirt.scale.x < 0.001 && bones.beard.scale.x === 1 &&
    bones.glasses.scale.x < 0.001);
  const packed = packOctahedralNormal(new THREE.Vector3(0.3, -0.5, 0.81).normalize());
  check("characters VAT normal packing: half-float-safe code range",
    packed >= 0 && packed <= 1023 / 1024 &&
    Math.abs(packed * 1024 - Math.round(packed * 1024)) < 1e-9);
  const vat = bakeCharacterVat(4);
  const vatData = vat.positionTexture.image.data as Uint16Array;
  let vatFinite = vat.vertexCount === full.getAttribute("position").count &&
    vatData.length === vat.vertexCount * 12 * 4;
  for (let i = 0; i < vatData.length; i += 97) {
    if (!Number.isFinite(THREE.DataUtils.fromHalfFloat(vatData[i] as number))) {
      vatFinite = false;
    }
  }
  check("characters VAT bake: dimensions and finite half-float data", vatFinite);
  const fakeShader = () => ({
    uniforms: {} as Record<string, unknown>,
    vertexShader: "#include <common>\n#include <uv_vertex>\n#include <beginnormal_vertex>\n#include <begin_vertex>",
    fragmentShader: "#include <common>\n#include <map_fragment>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <opaque_fragment>",
  });
  const paletteMaterial = createCharacterMaterial(new THREE.Texture());
  const paletteShader = fakeShader();
  paletteMaterial.material.onBeforeCompile(
    paletteShader as never, null as never);
  const vatMaterial = createVatMaterial(new THREE.Texture(), vat);
  const vatShader = fakeShader();
  vatMaterial.onBeforeCompile(vatShader as never, null as never);
  check("characters shaders: palette uniforms, VAT decode, modeled-face parts",
    paletteShader.vertexShader.includes("uCharacterPalette") &&
    paletteShader.vertexShader.includes("characterAtlasUv") &&
    vatShader.vertexShader.includes("vatDecodeNormal") &&
    vatShader.vertexShader.includes("aVatBlend") &&
    vatShader.vertexShader.includes("vatPartVisible") &&
    !vatShader.fragmentShader.includes("FaceAtlas") &&
    !paletteShader.fragmentShader.includes("FaceAtlas"));
  paletteMaterial.material.dispose();
  vatMaterial.dispose();
  vat.dispose();
  disposeCharacterGeometries();

  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../client/src/BenchPanel.tsx", import.meta.url), "utf8");
  // Owner gate 2026-12-22: the Phase D tier assignment was the
  // Times Square popping (it arrived with the first Phase D build,
  // before the sculpted bodies). The street crowd is the live
  // build's single rendering path again — instanced sculpt parts
  // for everybody, always — and no tier machinery may be wired
  // back into the runtime. Player/simplePerson stay skinned.
  check("characters wiring: single-path sculpt crowd, no tier assignment",
    game.includes("const character = createSkinnedCharacter(characterAtlasTexture(), cityEnvironment())") &&
    game.includes("markSeenPeds(dt)") &&
    game.includes("single-instanced-sculpt-parts") &&
    !game.includes("assignCharacterLods") &&
    !game.includes("nearPool") &&
    !game.includes("midBatches") &&
    !game.includes("bakeCharacterVat(") &&
    !game.includes("drawingLod") &&
    !game.includes("ped.lod"));
  check("characters wiring: profile truth, seasonal repaint, disposal",
    game.includes("personProfileFor(presentation, role,") &&
    game.includes("seasonalOutfitFor(ped.profile.rolls, season)") &&
    game.includes("ped.appearanceVersion++") &&
    game.includes("disposeCharacterGeometries()") &&
    game.includes("o.skeleton.dispose()"));
  check("characters bench: characters snapshot reports the single crowd path",
    game.includes("characters: {") &&
    game.includes("crowdPath: \"single-instanced-sculpt-parts\"") &&
    !panel.includes("peopleFarOnly") &&
    panel.includes("VISUAL BENCHMARK · PHASE H"));
  const textures = readFileSync(new URL("../client/src/textures.ts", import.meta.url), "utf8");
  const sculpt = readFileSync(new URL("../client/src/characterSculpt.ts", import.meta.url), "utf8");
  check("characters far crowd: sculpt parts, modeled face, seen marking",
    game.includes('characterFarPartGeometry(name)') &&
    game.includes("pedParts.beard") && game.includes("pedParts.glasses") &&
    game.includes("ped.lastSeenAt = crowdClock") &&
    !game.includes("faceTexture") && !textures.includes("export function faceTexture") &&
    sculpt.includes("CC0 1.0") && sculpt.includes("Quaternius"));
  check("characters lean: no lite lens or full-screen pass added for characters",
    !game.includes("liteLens") && !game.includes("FXAAShader") &&
    lean.nearCap + lean.midCap <= 24);
  // Pop-in: incumbents keep slots against slightly closer newcomers,
  // and dog/leash visibility follows the owner's drawn state.
  const churn = assignCharacterLods([
    { index: 0, distance: 14, current: "near", social: false, eligible: true, inView: true },
    { index: 1, distance: 11, current: "far", social: false, eligible: true, inView: true },
    { index: 2, distance: 12, current: "far", social: false, eligible: true, inView: true },
    { index: 3, distance: 13, current: "far", social: false, eligible: true, inView: true },
    { index: 4, distance: 10.5, current: "far", social: false, eligible: true, inView: true },
  ], lean);
  check("characters rebuild: LOD incumbency stops slot churn pop-in",
    churn[0]?.lod === "near");
  check("characters rebuild: dog, leash and owner are one picture",
    game.includes("const ownerRendered = !!owner && peds.indexOf(owner) < pedLimit") &&
    game.includes("d.g.visible = ownerRendered && !apart && !enclosed") &&
    game.includes("ped.pose.drawn && !npcInView(ped.rx, ped.rz, 340) && !sectorRecentlySeen(ped.rx, ped.rz)") &&
    game.includes("ownerRendered && !apart && !enclosed") &&
    game.includes("else if (ped.route) return; // nowhere unseen to land"));
  check("characters rebuild: gait has foot roll and pelvis sway",
    Number.isFinite(characterClipPose("walk", 0.25).footL) &&
    characterClipPose("walk", 0.25).hipsX !== characterClipPose("walk", 0.75).hipsX &&
    game.includes("const footPitch = -(thigh + knee) * 0.72"));
}

{
  // Phase E: vehicles, vegetation, water, street detail — lean.
  const pe = await import("../client/src/phaseE");
  const fol = await import("../client/src/foliage");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../client/src/BenchPanel.tsx", import.meta.url), "utf8");
  // Archetypes: deterministic, envelope-preserving, taxis restricted.
  check("phaseE archetypes: deterministic inside the physics envelopes",
    pe.ARCHETYPE_LIST.every((kind) => {
      const spec = pe.ARCHETYPES[kind];
      return spec.length === (spec.suv ? 4.85 : 4.75) &&
        spec.width === (spec.suv ? 1.98 : 1.86) &&
        spec.wheelRadius === (spec.suv ? 0.37 : 0.335);
    }) &&
    [0, 0.25, 0.5, 0.75, 0.99].every((r) =>
      pe.archetypeFor(r, false, false) === pe.archetypeFor(r, false, false) &&
      !pe.ARCHETYPES[pe.archetypeFor(r, false, false)].suv &&
      pe.ARCHETYPES[pe.archetypeFor(r, true, false)].suv &&
      pe.ARCHETYPES[pe.archetypeFor(r, false, true)].taxiOk &&
      pe.ARCHETYPES[pe.archetypeFor(r, true, true)].taxiOk) &&
    pe.archetypeFor(Number.NaN, false, false) === "sedan");
  check("phaseE archetypes: all six silhouettes reachable, sedan/crossover lead",
    new Set([0.1, 0.7, 0.9].map((r) => pe.archetypeFor(r, false, false))).size === 3 &&
    new Set([0.1, 0.6, 0.95].map((r) => pe.archetypeFor(r, true, false))).size === 3);
  check("phaseE draw calls: six parked groups cost what two groups cost",
    pe.carGroupMeshes(false, true) === 6 && pe.carGroupMeshes(false, false) === 5 &&
    pe.carGroupMeshes(true, true) === 10 && pe.carGroupMeshes(true, false) === 9 &&
    6 * pe.carGroupMeshes(false, false) <= 2 * 15);
  check("phaseE paint/glass: clearcoat on compact, thinner than desktop",
    pe.paintPlan(true).clearcoat > 0.4 && pe.paintPlan(true).clearcoat < pe.paintPlan(false).clearcoat &&
    pe.glassPlan(true).clearcoat > 0.5 && pe.glassPlan(true).envMapIntensity > 1.2 &&
    pe.paintPlan(true).envMapIntensity <= pe.paintPlan(false).envMapIntensity);
  check("phaseE lamps: dusk curve monotonic, parked lenses never glow",
    pe.lampGlow(0, true).lens < pe.lampGlow(0.5, true).lens &&
    pe.lampGlow(0.5, true).lens < pe.lampGlow(1, true).lens &&
    pe.lampGlow(1, true).halo > 0.3 && pe.lampGlow(0, true).halo === 0 &&
    pe.lampGlow(1, false).halo === 0 && pe.lampGlow(1, false).lens < 1 &&
    pe.lampGlow(Number.NaN, true).lens === pe.lampGlow(0, true).lens);
  check("phaseE water: phone variant is two octaves, no reflection pass",
    pe.waterPlan(true).octaves === 2 && pe.waterPlan(false).octaves === 4 &&
    pe.waterFragmentChunks(pe.waterPlan(true)).normal.includes("uWaterTime") &&
    pe.waterFragmentChunks(pe.waterPlan(true)).color.includes("uWaterGlow") &&
    !pe.waterFragmentChunks(pe.waterPlan(false)).color.includes("texture2D") &&
    game.includes("installWaterShader(new THREE.MeshStandardMaterial") &&
    game.includes("phase-e-water-"));
  check("phaseE wind: height-weighted, instance-phased, seasonal",
    pe.windVertexChunks(0.35, 5.5).begin.includes("smoothstep(0.35, 5.50, position.y)") &&
    pe.windVertexChunks(0.35, 5.5).begin.includes("instanceMatrix[3]") &&
    pe.windSeasonFactor("winter") < pe.windSeasonFactor("summer") &&
    pe.windSeasonFactor("autumn") > pe.windSeasonFactor("summer") &&
    game.includes("installWindShader(new THREE.MeshStandardMaterial") &&
    game.includes("weatherFeel().wind * windSeasonFactor(seasonTheme())"));
  check("phaseE vegetation: compact cards up, core shrunk inside the shell",
    fol.leafCardCount("street", false) === 6 && fol.leafCardCount("park", false) === 6 &&
    fol.leafCardCount("pine", false) === 4 && fol.leafCardCount("shrub", false) === 4 &&
    fol.pineCoreRadius(1.8, false) < 1.8 * 0.7 &&
    game.includes("else { r *= 0.84; color = color.clone().multiplyScalar(0.72); }"));
  check("phaseE vehicles wiring: archetype carried, shared geometry/materials",
    game.includes("archetype: archetypeFor(seeded(seed * 11 + 4), suv, taxi)") &&
    game.includes("archetype: spot.archetype") &&
    game.includes("archetype: traffic.archetype") &&
    game.includes("const carGeoCache = new Map<string, CarGeos>()") &&
    game.includes("`${kind}:detail`") &&
    game.includes("mat.userData.shared = true") &&
    game.includes("!m.userData.shared") &&
    game.includes("setCarLampGlow(glow, benchPhaseEOff ? 0 : 1)"));
  check("phaseE street detail: furniture and rooftops merged/instanced, capped",
    game.includes("access panel") && game.includes("side cap") &&
    game.includes("bench slats") && game.includes("ad frame") &&
    game.includes("const ventCount = phone || lowPower ? 1 : 2;") &&
    game.includes("fan grille") && game.includes("skylight"));
  check("phaseE bench: snapshot section and A/B refuse outside bench",
    game.includes("phaseE: (() => {") &&
    game.includes("phaseEExperiment: (off) => {\n      if (!benchMode) return false;") &&
    panel.includes("Phase E: {phaseEOff ? \"amplitude off\" : \"shipped\"}") &&
    panel.includes("VISUAL BENCHMARK · PHASE H"));
  check("phaseE lean: no lite lens, FXAA or reflection target added",
    !game.includes("liteLens") && !game.includes("FXAAShader") &&
    !game.includes("phase-e-water-reflection"));
  // Owner addenda: shadow circles / invisible people, dog without
  // owner, scooter hands off the bars.
  check("pop-in fix: contact blob fades before the body reads",
    pe.contactBlobScale(12) === 1 && pe.contactBlobScale(15) === 1 &&
    pe.contactBlobScale(30) < 0.35 && pe.contactBlobScale(42) === 0 &&
    pe.contactBlobScale(105) === 0 &&
    game.includes("sc * contactBlobScale(Math.hypot(x - camera.position.x") &&
    game.includes("new THREE.PlaneGeometry(0.62, 0.62)") &&
    game.includes("spot.x, 0.078, spot.z"));
  check("pop-in fix: one body per person, rendered flag follows it",
    !game.includes("drawingLod") &&
    game.includes("rendered: true") &&
    game.includes("owner.pose.rendered || (owner.downT ?? 0) > 0") &&
    game.includes("Math.hypot(owner.rx - pos.x, owner.rz - pos.z) < 320"));
  check("pop-in fix: incumbents keep slots through a camera swing",
    (() => {
      const lean = characterBudgets({ phone: true, lowPower: false,
        leanReduced: false, coarse: true, desktopGloss: false, qualitySpent: 0 });
      const swung = assignCharacterLods([
        { index: 0, distance: 30, current: "mid", social: false, eligible: true, inView: false },
        ...Array.from({ length: 24 }, (_, i) => ({
          index: i + 1, distance: 40 + i, current: "far" as const,
          social: false, eligible: true, inView: true,
        })),
      ], lean);
      return swung[0]?.lod === "mid";
    })());
  check("hair coverage: buzzed scalp under the simple shell, no nape patch",
    readFileSync(new URL("../client/src/characterModel.ts", import.meta.url), "utf8")
      .includes("Buzzed scalp under the simple shell too"));
  check("hair coverage: scalp underlay fills shell gaps, no skin dot",
    readFileSync(new URL("../client/src/characterModel.ts", import.meta.url), "utf8")
      .includes("Scalp underlay: a hair-coloured ellipsoid"));
  // Phase E gate addenda: retention, density admission, water dots,
  // metallic grass/sand, brick intensity.
  check("pop-in fix: near/mid incumbents retained over closer fillers",
    (() => {
      const lean = characterBudgets({ phone: true, lowPower: false,
        leanReduced: false, coarse: true, desktopGloss: false, qualitySpent: 0 });
      const assigned = assignCharacterLods([
        ...Array.from({ length: 4 }, (_, i) => ({
          index: i, distance: 26 + i, current: "near" as const,
          social: false, eligible: true, inView: true,
        })),
        ...Array.from({ length: 8 }, (_, i) => ({
          index: 10 + i, distance: 12 + i, current: "far" as const,
          social: false, eligible: true, inView: true,
        })),
      ], lean);
      return [0, 1, 2, 3].every((i) => assigned[i]?.lod === "near");
    })());
  check("pop-in fix: density admission recycles unseen, shrink spares visible",
    game.includes("Admission is a spawn, not a resurrection") &&
    game.includes("!npcInView(q.x, q.z, 420) && !sectorRecentlySeen(q.x, q.z)") &&
    game.includes("npcInView(ped.rx, ped.rz, 340) ||"));
  check("phaseE water: dusk sparkle is irregular glints, not a dot grid",
    !pe.waterFragmentChunks(pe.waterPlan(true)).color.includes("sin(sp.x * 1.9") &&
    pe.waterFragmentChunks(pe.waterPlan(true)).color.includes("warp") &&
    pe.waterPlan(true).sparkle <= 0.13 && pe.waterPlan(true).chop >= 0.15);
  check("surfaces: grass/sand/court wear no concrete detail, brick softened",
    game.includes('grass: groundMatOf(grassTexture(), 8, null)') &&
    game.includes('sand: groundMatOf(sandTexture(), 3, null)') &&
    game.includes('court: groundMatOf(courtTexture(), 8, null)') &&
    game.includes("envMapIntensity: detail ? 1 : 0") &&
    SURFACE_SPECS.brick.normalScale <= 0.42 &&
    SURFACE_SPECS.brick.normalStrength <= 1.45 &&
    SURFACE_SPECS.brick.aoDepth <= 0.22);
  // Phase E gate, second round: stone/concrete/asphalt/glass detail
  // pulled back from riveted-metal, sidewalk tie-hole circles and
  // stain discs toned down, and the manhole is rusty cast iron with
  // its grid and lettering instead of pale target rings.
  check("surfaces: metallic detail pulled back, NYC sewer manhole",
    // Metallic middle: above the subdued pull-back, below pronounced.
    SURFACE_SPECS.stone.normalScale > 0.45 && SURFACE_SPECS.stone.normalScale <= 0.56 &&
    SURFACE_SPECS.concrete.normalScale > 0.45 && SURFACE_SPECS.concrete.aoDepth <= 0.27 &&
    SURFACE_SPECS.asphalt.normalScale > 0.5 && SURFACE_SPECS.asphalt.normalScale <= 0.62 &&
    SURFACE_SPECS.glass.roughness >= 0.18 && SURFACE_SPECS.glass.roughness <= 0.26 &&
    SURFACE_SPECS.metal.roughness >= 0.45 && SURFACE_SPECS.metal.roughness <= 0.55 &&
    (() => {
      const tex = readFileSync(new URL("../client/src/textures.ts", import.meta.url), "utf8");
      const sd = readFileSync(new URL("../client/src/surfaceDetail.ts", import.meta.url), "utf8");
      return tex.includes("N.Y.C. SEWER") && tex.includes('"ACIP"') &&
        !tex.includes('g.arc(150, 360, 12') &&
        tex.includes("0.035 + rand() * 0.055") &&
        sd.includes("tie * 0.03") && sd.includes("tie * 0.04");
    })());
  check("bike grip: palm heel on inner grip, elbows open and flared",
    (["scooter", "motorcycle", "bicycle", "citibike"] as const).every((kind) => {
      const hand = pe.gripHandPosition(kind);
      const elbowPos = pe.gripElbowPosition(kind);
      const palm = pe.gripPalmPosition(kind);
      const palmTarget = pe.gripPalmTarget(kind);
      const target = pe.gripTarget(kind);
      const pose = pe.gripPose(kind);
      // The palm heel lands on the inner half of the drawn grip
      // (hands closer together than the bar ends, never outboard
      // of them) and the fingers wrap the front of the bar past
      // it. Targeting the whole hand's centroid instead pulled
      // the wrist so close to the shoulder that the elbow folded
      // to 104-114 degrees, pinned to the ribs (owner side-view
      // screenshot, 2026-12-22: "on bikes the elbows are looking
      // wrong"); seated back on the drawn seat with the palm
      // heel targeted, the elbow opens. Then the seat crept
      // forward again in effect: wrist close to shoulder, upper
      // arm hanging vertical, elbow at the ribs, forearm
      // swooping up under the bar (owner, 2026-12-22: "swooping
      // his arms under instead of over like how people
      // naturally hold handles"). Seated properly back, the
      // elbow sits ahead of the shoulder bent ~40 degrees and
      // the forearm runs level into the grip — held here as
      // geometry, not angles alone. Pronation stays negative,
      // the flip the owner asked for on the scooter screenshot.
      const shoulderZ = 0.46 * Math.sin(pose.torsoLean);
      return Math.hypot(palm.x - palmTarget.x, palm.y - palmTarget.y,
          palm.z - palmTarget.z) < 0.03 &&
        palm.x < target.x && palm.x > target.x - 0.05 &&
        hand.x < target.x - 0.03 && hand.y > target.y + 0.04 &&
        hand.z < target.z - 0.03 &&
        elbowPos.z > shoulderZ + 0.12 &&
        hand.y < elbowPos.y + 0.03 &&
        pose.elbow < -0.5 && pose.elbow > -1.0 &&
        pose.shoulderYaw > 0.12 && pose.shoulderYaw < 0.35 &&
        pose.wristPronation < -0.95 &&
        pose.wristPronation > -1.3 && pose.wristPitch > 0.65 &&
        pose.wristPitch < 0.95 &&
        pose.back > 0.2 && pose.back < 0.4;
    }) &&
    game.includes("const grip = gripPose(vt);") &&
    game.includes("player.armL.joint.rotation.y = grip.shoulderYaw;") &&
    game.includes("al.rotation.y=grip.shoulderYaw") &&
    game.includes("grip.wristPitch, -grip.wristPronation, 0") &&
    game.includes("grip.wristPitch,-grip.wristPronation,0") &&
    !game.includes("wristRoll") &&
    game.includes("const grip=gripPose(type);"));
  // The solver's FK must match the real skeleton, torso lean and
  // all: the first solve ignored the lean rotating the arms and
  // every hand hung short of the grip on every bike, player and
  // NPC riders alike (owner screenshots, all kinds).
  check("bike grips: both hands on the grips on the real skeleton, all kinds",
    (["scooter", "motorcycle", "bicycle", "citibike"] as const).every((kind) => {
      const grip = pe.gripPose(kind);
      const target = pe.gripTarget(kind);
      const { bones, root } = createCharacterSkeleton();
      bones.torso.rotation.x = grip.torsoLean;
      bones.armL.rotation.set(grip.shoulderPitch, grip.shoulderYaw, -grip.shoulderRoll);
      bones.armR.rotation.set(grip.shoulderPitch, -grip.shoulderYaw, grip.shoulderRoll);
      bones.elbowL.rotation.x = grip.elbow;
      bones.elbowR.rotation.x = grip.elbow;
      root.updateMatrixWorld(true);
      // Wrists inboard of, above and behind the grips on the real
      // skeleton, both sides mirrored — the palm surface (skinned
      // geometry, checked below) is what lands on the bar. The
      // wrist sits ~12 cm inboard of the grip centre because the
      // sculpted palm is behind the forearm axis (HAND_PALM).
      const wristOk = (bone: typeof bones.handL, side: number) => {
        const e = bone.matrixWorld.elements;
        return side * (e[12] ?? 0) < target.x - 0.03 &&
          side * (e[12] ?? 0) > target.x - 0.14 &&
          (e[13] ?? 0) > target.y + 0.05 &&
          (e[14] ?? 0) < target.z - 0.03;
      };
      return wristOk(bones.handL, -1) && wristOk(bones.handR, 1);
    }));
}


{
  // Times Square turn: oversubscribed rings, sector memory, shadow
  // sync, grip pronation, nape/collar. Retention is absolute for
  // seen incumbents; promotions rationed; nobody spawns or
  // despawns in a direction looked at seconds ago.
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const model = readFileSync(new URL("../client/src/characterModel.ts", import.meta.url), "utf8");
  const lean = characterBudgets({ phone: true, lowPower: false,
    leanReduced: false, coarse: true, desktopGloss: false, qualitySpent: 0 });
  const pe = await import("../client/src/phaseE");
  const plaza = assignCharacterLods([
    ...Array.from({ length: 4 }, (_, i) => ({
      index: i, distance: 26 + i, current: "near" as const,
      social: false, eligible: true, inView: true, seen: true, slot: i,
    })),
    ...Array.from({ length: 20 }, (_, i) => ({
      index: 10 + i, distance: 30 + i, current: "mid" as const,
      social: false, eligible: true, inView: true, seen: true, slot: i,
    })),
    ...Array.from({ length: 30 }, (_, i) => ({
      index: 40 + i, distance: 12 + i, current: "far" as const,
      social: false, eligible: true, inView: true, seen: true,
    })),
  ], lean);
  check("times square turn: seen incumbents never demote for closer newcomers",
    plaza.slice(0, 4).every((a, i) => a.lod === "near" && a.slot === i) &&
    plaza.slice(4, 24).every((a, i) => a.lod === "mid" && a.slot === i));
  const turned = assignCharacterLods([
    ...Array.from({ length: 20 }, (_, i) => ({
      index: i, distance: 40 + i, current: "mid" as const,
      social: false, eligible: true, inView: false, seen: false, slot: i,
    })),
    ...Array.from({ length: 20 }, (_, i) => ({
      index: 30 + i, distance: 25 + i, current: "far" as const,
      social: false, eligible: true, inView: true, seen: true,
    })),
  ], lean);
  // Turning into a crowd: the in-view far people at 25–44 m hold
  // their bodies (no swap under the player's eyes); mid
  // promotions in view wait until past 52 m, so nobody here
  // trickles up and no unseen incumbent is evicted for them.
  check("times square turn: in-view crowd holds, distant trickle evicts unseen",
    turned.slice(20).filter((a) => a.lod === "mid").length === 0 &&
    turned.slice(0, 20).filter((a) => a.lod === "mid").length === 20);
  // Behind the camera the opposite: unseen wanters promote into
  // free slots so the turn back finds detailed bodies, and a
  // never-seen wanter never evicts an incumbent for the privilege.
  const behind = assignCharacterLods([
    ...Array.from({ length: 4 }, (_, i) => ({
      index: i, distance: 30 + i, current: "near" as const,
      social: false, eligible: true, inView: false, seen: false, slot: i,
    })),
    { index: 30, distance: 15, current: "far" as const,
      social: false, eligible: true, inView: false, seen: false },
    { index: 31, distance: 15, current: "far" as const,
      social: false, eligible: true, inView: false, seen: true },
  ], lean);
  check("times square turn: seen-lately unseen promotes, never-seen waits for a free slot",
    behind[5]?.lod === "near" && behind[4]?.lod !== "near");
  const dwell = assignCharacterLods([
    { index: 0, distance: 7, current: "far", social: false,
      eligible: true, inView: true, seen: true, promoteOk: false },
    { index: 1, distance: 30, current: "far", social: false,
      eligible: true, inView: true, seen: true, promoteOk: false },
  ], lean);
  check("times square turn: promotion dwell holds, urgent close still promotes",
    dwell[0]?.lod === "near" && dwell[1]?.lod === "far");
  check("times square turn: sector memory guards spawn, recycle, density",
    game.includes("sectorRecentlySeen(q.x, q.z)") &&
    game.includes("crowdClock - (ped.lastSeenAt ?? -1e9) < 25 && dist <= 420") &&
    game.includes("sectorRecentlySeen(ped.x, ped.z)") &&
    game.includes("markViewedSectors()") &&
    game.includes("markSeenPeds(dt)"));
  check("shadow sync: blob smaller, softer, surface-hugging, body always with it",
    game.includes("blobGeo.translate(0, 0.02, 0)") &&
    game.includes("opacity: 0.42") &&
    !game.includes("drawingLod"));
  check("grips: pronation about forearm axis, hand bones XYZ order",
    model.includes('bones.handL.rotation.order = "XYZ"') &&
    game.includes("grip.wristPitch, grip.wristPronation, 0"));
  check("hair/neckline: no ponytail nape, raised collar with back panel",
    !model.includes("1.598, -0.052") &&
    model.includes("No nape piece at all") &&
    model.includes("detail === \"near\" ? 10 : 8") &&
    model.includes("TorusGeometry(0.078, 0.028") &&
    model.includes("1.505, -0.082"));
  check("cars sleeker: raked glass, tumblehome, stalk mirrors, swept lamps",
    game.includes("Sleeker silhouettes inside the same envelopes") &&
    game.includes("extrudedProfile(profile.glass, W - 0.3, 0.09)") &&
    game.includes("extrudedProfile(profile.roof, W - 0.4, 0.07, true)") &&
    game.includes("Mirror on a stalk with a slim housing") &&
    game.includes("Swept-back lamp clusters"));
  check("crowd stability: density shrink rationed, plaza floor, small governor bites",
    game.includes("let hidden = 0;") &&
    game.includes("hidden < 2") &&
    game.includes("urban > 1.05 && sceneHour >= 6") &&
    game.includes("pedQualityCap - 8") &&
    game.includes("streamingCount() === 0 && teleportInFlight === 0") &&
    !game.includes("pedQualityCap - 22"));
  check("lean smoothness: placement collects matches tile by tile",
    game.includes("Collect matches tile by tile"));
  // Owner phone gate, guards-555 build: hands too far apart and
  // characters still vanishing. The governor no longer spends the
  // crowd's bodies — near/mid caps are constant all session,
  // density gives last and climbs back, and in-view promotions
  // are paced seconds apart.
  check("crowd stability: no character caps for the governor to shrink, density recovers",
    !game.includes("characterBudgets(") &&
    game.includes("Crowd density gives last") &&
    game.includes("crowdRecoveryTimer > 6") &&
    game.includes("pedQualityCap = Math.min(PED_COUNT, pedQualityCap + 4)"));
  check("crowd stability: no promotions exist to pace — one rendering path",
    !game.includes("lastInViewPromotionAt") &&
    game.includes("markSeenPeds(dt)"));
  // Owner gate, guards-558 build: scooter hands needed flipping,
  // popping half fixed. The flip is measured on the real
  // skeleton's hand axes (bind: fingers -y, palm toward the
  // thigh, thumb +z), both hands, every two-wheeler: palm down
  // over the grip, thumb inboard, fingers forward and draping
  // down — never palms facing each other with thumbs up.
  check("bike hands overhand: palm down on top, fingers forward, all kinds",
    (["scooter", "motorcycle", "bicycle", "citibike"] as const).every((kind) => {
      const grip = pe.gripPose(kind);
      const { bones, root } = createCharacterSkeleton();
      bones.torso.rotation.x = grip.torsoLean;
      bones.armL.rotation.set(grip.shoulderPitch, grip.shoulderYaw, -grip.shoulderRoll);
      bones.armR.rotation.set(grip.shoulderPitch, -grip.shoulderYaw, grip.shoulderRoll);
      bones.elbowL.rotation.x = grip.elbow;
      bones.elbowR.rotation.x = grip.elbow;
      bones.handL.rotation.set(grip.wristPitch, -grip.wristPronation, 0);
      bones.handR.rotation.set(grip.wristPitch, grip.wristPronation, 0);
      root.updateMatrixWorld(true);
      const axis = (bone: typeof bones.handL, x: number, y: number, z: number) =>
        new THREE.Vector3(x, y, z).transformDirection(bone.matrixWorld);
      // palmX is the bind palm direction (toward the thigh:
      // +x for the left hand, -x for the right); the thumb must
      // end up pointing the same inboard way.
      const handOk = (bone: typeof bones.handL, palmX: number) => {
        const finger = axis(bone, 0, -1, 0);
        const palm = axis(bone, palmX, 0, 0);
        const thumb = axis(bone, 0, 0, 1);
        // Overhand, measured on the axes: palm normal mostly
        // DOWN on top of the bar (never facing back at the
        // rider — the 1.3 drape the owner called underhanded,
        // 2026-12-22), thumb inboard underneath, fingers
        // reaching forward over the bar and down its front.
        // The bicycle's deeper torso lean tips the palm axis
        // further back (y -0.57, z -0.76) than the scooter's
        // (y -0.72, z -0.59); both are palm-down over the bar,
        // and the 1.3 drape (palm y above -0.4) still fails.
        return palm.y < -0.5 && palm.z > -0.85 &&
          palmX * thumb.x > 0.75 &&
          finger.z > 0.6 && finger.y < -0.3 && finger.y > -0.85 &&
          Math.abs(finger.x) < 0.3;
      };
      return handOk(bones.handL, 1) && handOk(bones.handR, -1);
    }));
  // Owner old-vs-new scooter comparison (2026-12-22): the old
  // build's near hand sat on the grip overhand, the new one's
  // hung off it — while the solver's own FK reported the palm
  // on the bar. The assumed palm offset missed that the
  // sculpted hand sits ~10 cm behind the forearm axis, so the
  // skinned palm actually landed beside and below the grip
  // axis with fingertips past the bar end. Held here on the
  // real skinned geometry, both hands, every two-wheeler: the
  // palm-surface centroid on top of the grip, fingertips
  // draped past its front face but inside the grip's span,
  // never splayed ahead of the bar.
  check("bike grip: skinned palm on top of grip, fingertips draped, all kinds",
    (["scooter", "motorcycle", "bicycle", "citibike"] as const).every((kind) => {
      const grip = pe.gripPose(kind);
      const target = pe.gripTarget(kind);
      const { bones, root, skeleton } = createCharacterSkeleton();
      bones.torso.rotation.x = grip.torsoLean;
      bones.armL.rotation.set(grip.shoulderPitch, grip.shoulderYaw, -grip.shoulderRoll);
      bones.armR.rotation.set(grip.shoulderPitch, -grip.shoulderYaw, grip.shoulderRoll);
      bones.elbowL.rotation.x = grip.elbow;
      bones.elbowR.rotation.x = grip.elbow;
      bones.handL.rotation.set(grip.wristPitch, -grip.wristPronation, 0);
      bones.handR.rotation.set(grip.wristPitch, grip.wristPronation, 0);
      root.updateMatrixWorld(true);
      skeleton.update();
      const geo = characterNearBodyGeometry("man");
      const pos = geo.getAttribute("position");
      const nor = geo.getAttribute("normal");
      const skinI = geo.getAttribute("skinIndex");
      const skinW = geo.getAttribute("skinWeight");
      const centroid = (side: "handL" | "handR", palm: boolean) => {
        const bone = CHARACTER_BONES.indexOf(side);
        const sign = side === "handR" ? 1 : -1;
        const sum = new THREE.Vector3();
        let n = 0;
        for (let i = 0; i < pos.count; i++) {
          let w = 0;
          for (let k = 0; k < 4; k++) {
            if (skinI.getComponent(i, k) === bone) w = skinW.getComponent(i, k);
          }
          if (w < 0.5) continue;
          const bindY = pos.getY(i);
          const wanted = palm
            ? sign * nor.getX(i) < -0.6 && bindY > 0.72 && bindY < 0.86
            : bindY < 0.7;
          if (!wanted) continue;
          const v = new THREE.Vector3(pos.getX(i), bindY, pos.getZ(i));
          const out = new THREE.Vector3();
          for (let k = 0; k < 4; k++) {
            const b = skinI.getComponent(i, k);
            const wt = skinW.getComponent(i, k);
            if (wt) {
              out.add(v.clone().applyMatrix4(
                new THREE.Matrix4().fromArray(skeleton.boneMatrices, b * 16),
              ).multiplyScalar(wt));
            }
          }
          sum.add(out);
          n++;
        }
        return n ? sum.divideScalar(n) : null;
      };
      const handOk = (side: "handL" | "handR") => {
        const sign = side === "handR" ? 1 : -1;
        const palm = centroid(side, true);
        const tips = centroid(side, false);
        if (!palm || !tips) return false;
        // Palm surface centred on the grip, on top of its axis,
        // at or just behind it; fingertips below the axis and
        // past the front face, inside the drawn grip's span
        // (centre ±4.5 cm), never beyond the bar end.
        return Math.abs(sign * palm.x - target.x) < 0.03 &&
          palm.y > target.y + 0.005 && palm.y < target.y + 0.04 &&
          palm.z < target.z + 0.01 && palm.z > target.z - 0.03 &&
          sign * tips.x > target.x - 0.01 &&
          sign * tips.x < target.x + 0.045 &&
          tips.y < target.y - 0.02 && tips.y > target.y - 0.09 &&
          tips.z > target.z + 0.03 && tips.z < target.z + 0.1;
      };
      return handOk("handL") && handOk("handR");
    }));
  // Owner NPC-arms screenshot (2026-12-22): stiff straight arms
  // with flat paddle hands. Three causes, all held here: the
  // crowd elbow folded as the arm trailed instead of as it swung
  // forward, the instanced hand was placed flat with no roll,
  // pronation or wrist droop, and every mirrored right-side part
  // had inverted triangle winding — invisible under double-sided
  // cloth, but the single-sided skin material rendered right
  // hands inside-out, palm and back swapped.
  check("npc arms: connected joints, elbow folds forward, hands relaxed",
    // The older crowd stayed connected with joint balls and
    // overlapping sleeve ends; the sculpt segmentation lost
    // both and the flat 7 cm elbow offset placed the forearm
    // off the sleeve's end (owner, twice: "npcs arms a bit
    // disconnected"). The far arm parts overlap every joint
    // they own, the hand bridges its own wrist, and the pose
    // math lands each joint on the previous segment's end.
    game.includes("Math.sin(roll) * 0.27") &&
    game.includes("Math.sin(foreRoll) * 0.26") &&
    !game.includes("side * 0.07 * sc") &&
    (() => {
      const bounds = (name: string) => {
        const geo = characterFarPartGeometry(name) as THREE.BufferGeometry;
        geo.computeBoundingBox();
        return geo.boundingBox as THREE.Box3;
      };
      const upper = bounds("upperArm"), fore = bounds("foreArm");
      const hand = bounds("hand"), upperR = bounds("upperArmR");
      return upper.max.y > 0.05 && upper.min.y < -0.3 &&
        upper.max.x > 0.06 && upperR.min.x < -0.06 &&
        fore.max.y > 0.04 && fore.min.y < -0.29 &&
        hand.max.y > 0;
    })() &&
    game.includes("0.34 + run * 0.62 + Math.max(0, -Math.sin(phase)) * 0.3") &&
    game.includes("yaw + twist - side * 0.32 * relaxed") &&
    game.includes("forePitch + 0.16 * relaxed, sc, roll * 0.85") &&
    game.includes('set("elbowL", -0.32 - Math.max(0, swing) * 0.55') &&
    (() => {
      const windingAgrees = (name: string) => {
        const geo = characterFarPartGeometry(name) as THREE.BufferGeometry;
        const pos = geo.getAttribute("position");
        const nor = geo.getAttribute("normal");
        const idx = geo.getIndex();
        if (!idx) return 0;
        let agree = 0, total = 0;
        for (let t = 0; t + 2 < idx.count; t += 3) {
          const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
          const ux = pos.getX(b) - pos.getX(a), uy = pos.getY(b) - pos.getY(a),
            uz = pos.getZ(b) - pos.getZ(a);
          const vx = pos.getX(c) - pos.getX(a), vy = pos.getY(c) - pos.getY(a),
            vz = pos.getZ(c) - pos.getZ(a);
          const dot = (uy * vz - uz * vy) * nor.getX(a) +
            (uz * vx - ux * vz) * nor.getY(a) +
            (ux * vy - uy * vx) * nor.getZ(a);
          total++;
          if (dot > 0) agree++;
        }
        return total ? agree / total : 0;
      };
      // Both hands wind the same way (a few sculpt boundary
      // triangles disagree on either side).
      return windingAgrees("hand") > 0.8 && windingAgrees("handR") > 0.8 &&
        windingAgrees("foreArmR") > 0.8;
    })() &&
    (() => {
      // Clip elbows bend most at the arm's forward extreme.
      const fwd = characterClipPose("walk", 0.75);
      const back = characterClipPose("walk", 0.25);
      return fwd.elbowR > back.elbowR && back.shoulderR > 0;
    })());
  // Remaining popping, assigner half: a seen incumbent walking
  // away past the old hard exit keeps their body; a dog owner
  // who already holds near/mid keeps it while seen and never
  // promotes; urgent newcomers promote one at a time and respect
  // the pacing dwell unless at arm's length.
  const walkedAway = assignCharacterLods([
    { index: 0, distance: 90, current: "near", social: false,
      eligible: true, inView: true, seen: true, slot: 0 },
    { index: 1, distance: 200, current: "mid", social: false,
      eligible: true, inView: true, seen: true, slot: 0 },
    { index: 2, distance: 90, current: "near", social: false,
      eligible: true, inView: false, seen: false, slot: 1 },
  ], lean);
  check("pop fix: seen incumbents retained past hard exit, unseen released",
    walkedAway[0]?.lod === "near" && walkedAway[1]?.lod === "mid" &&
    walkedAway[2]?.lod !== "near");
  const dogOwner = assignCharacterLods([
    { index: 0, distance: 30, current: "mid", social: true,
      eligible: true, inView: true, seen: true, slot: 3, pinFar: true },
    { index: 1, distance: 10, current: "far", social: true,
      eligible: true, inView: true, seen: true, pinFar: true },
  ], lean);
  check("pop fix: seen dog owner keeps body, pinned body never promotes",
    dogOwner[0]?.lod === "mid" && dogOwner[1]?.lod === "far");
  const urgentRow = assignCharacterLods([
    ...Array.from({ length: 4 }, (_, i) => ({
      index: i, distance: 9 + i, current: "far" as const,
      social: false, eligible: true, inView: true, seen: true,
    })),
  ], lean);
  const paced = assignCharacterLods([
    { index: 0, distance: 10, current: "far", social: false,
      eligible: true, inView: true, seen: true, promoteOk: false },
    { index: 1, distance: 6, current: "far", social: false,
      eligible: true, inView: true, seen: true, promoteOk: false },
  ], lean);
  check("pop fix: urgent promotions one at a time, dwell paced",
    urgentRow.filter((a) => a.lod === "near").length === 1 &&
    paced[0]?.lod !== "near" && paced[1]?.lod === "near");
  // Remaining popping, game half: no watched body is recycled,
  // density-hidden or draw-ringed away, and nothing spawns in
  // view at any distance.
  check("pop fix: spawn/recycle/density/draw ring unseen-only",
    game.includes("!npcInView(q.x, q.z, 420) && !sectorRecentlySeen(q.x, q.z)") &&
    !game.includes("Math.hypot(q.x - cx, q.z - cz) > 170") &&
    game.includes("dist < 80 || npcInView(ped.x, ped.z, 420)") &&
    game.includes("streamingCount() === 0 && teleportInFlight === 0") &&
    !game.includes("ped.rz - pos.z) < 175") &&
    game.includes("Math.hypot(x - px, z - pz) > 340") &&
    game.includes("candidateDist <= 130") &&
    game.includes("d <= 130"));
}

{
  // Phase F: LOD/memory only — byte ceilings, memory-pressure
  // fallback, far-tile draw culling. Crowd/hands/heads preserved:
  // nothing here may spend or save a person.
  const pf = await import("../client/src/phaseF");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../client/src/BenchPanel.tsx", import.meta.url), "utf8");
  const phaseFSrc = readFileSync(new URL("../client/src/phaseF.ts", import.meta.url), "utf8");
  const leanPlan = pf.memoryPlan({ phone: true, coarse: true, lowPower: false, leanReduced: false, desktopGloss: false });
  const reducedPlan = pf.memoryPlan({ phone: true, coarse: true, lowPower: false, leanReduced: true, desktopGloss: false });
  const glossPlan = pf.memoryPlan({ phone: false, coarse: false, lowPower: false, leanReduced: false, desktopGloss: true });
  check("phaseF plan: lean and desktop numbers are the shipped gate numbers",
    leanPlan.tier === "lean" && leanPlan.maxTiles === 4 &&
    leanPlan.loadRadius === 275 && leanPlan.tileBudget === 2350 &&
    leanPlan.parsedCacheCap === 3 && leanPlan.signCap === 26 && leanPlan.heldCeilingMB === 205 &&
    glossPlan.maxTiles === 12 && glossPlan.loadRadius === 620 &&
    glossPlan.tileBudget === 7600 && glossPlan.parsedCacheCap === 20 &&
    glossPlan.heldCeilingMB === 1250);
  check("phaseF plan: lean-reduced comes back lighter, corner ground kept",
    reducedPlan.tier === "lean-reduced" && reducedPlan.maxTiles === 4 &&
    reducedPlan.loadRadius < leanPlan.loadRadius &&
    reducedPlan.tileBudget < leanPlan.tileBudget &&
    reducedPlan.heldCeilingMB < leanPlan.heldCeilingMB &&
    reducedPlan.parsedCacheCap < leanPlan.parsedCacheCap &&
    reducedPlan.signCap < leanPlan.signCap &&
    reducedPlan.aerialGroundCap < leanPlan.aerialGroundCap);
  const now = 1_800_000_000_000;
  check("phaseF stamp: fresh binds, two clean weeks expire, future binds",
    pf.pressureStampFresh(now - 1000, now) &&
    pf.pressureStampFresh(now - pf.PRESSURE_STAMP_TTL_MS + 1, now) &&
    !pf.pressureStampFresh(now - pf.PRESSURE_STAMP_TTL_MS, now) &&
    pf.pressureStampFresh(now + 60_000, now) &&
    !pf.pressureStampFresh(null, now) && !pf.pressureStampFresh(NaN, now));
  check("phaseF died session: kill counts, refresh and archaeology do not",
    pf.previousSessionDied({ sessionStartMs: now - 60_000, cleanExitMs: null, nowMs: now }) &&
    pf.previousSessionDied({ sessionStartMs: now - 60_000, cleanExitMs: now - 120_000, nowMs: now }) &&
    !pf.previousSessionDied({ sessionStartMs: now - 60_000, cleanExitMs: now - 1000, nowMs: now }) &&
    !pf.previousSessionDied({ sessionStartMs: null, cleanExitMs: null, nowMs: now }) &&
    !pf.previousSessionDied({ sessionStartMs: now - pf.SESSION_DEATH_WINDOW_MS, cleanExitMs: null, nowMs: now }));
  check("phaseF bytes: texture arithmetic matches the bench estimate",
    pf.textureGpuBytes(1536, 1536, true) === Math.ceil(1536 * 1536 * 4 * 4 / 3) &&
    pf.textureGpuBytes(512, 512, false) === 512 * 512 * 4 &&
    pf.textureGpuBytes(NaN, 512, true) === 0);
  check("phaseF estimate: measured price, bounded, replacement free",
    pf.estimateTileBytes({ cost: 1000, heldBytes: 0, heldCost: 0, fallbackBytesPerCost: 42_000, replacement: false }) === 42_000_000 &&
    pf.estimateTileBytes({ cost: 1000, heldBytes: 84_000_000, heldCost: 1000, fallbackBytesPerCost: 42_000, replacement: false }) === 84_000_000 &&
    pf.estimateTileBytes({ cost: 1000, heldBytes: 10_000_000_000, heldCost: 1000, fallbackBytesPerCost: 42_000, replacement: false }) === 105_000_000 &&
    pf.estimateTileBytes({ cost: 1000, heldBytes: 84_000_000, heldCost: 1000, fallbackBytesPerCost: 42_000, replacement: true }) === 0);
  const MB = 1_048_576;
  check("phaseF ceiling: far waits, near/first/replacement always build",
    pf.byteCeilingBlocks({ heldBytes: 230 * MB, projectedBytes: 20 * MB, ceilingMB: 240, distanceM: 200, heldTiles: 4, replacement: false }) &&
    !pf.byteCeilingBlocks({ heldBytes: 230 * MB, projectedBytes: 20 * MB, ceilingMB: 240, distanceM: 70, heldTiles: 4, replacement: false }) &&
    !pf.byteCeilingBlocks({ heldBytes: 230 * MB, projectedBytes: 20 * MB, ceilingMB: 240, distanceM: 200, heldTiles: 0, replacement: false }) &&
    !pf.byteCeilingBlocks({ heldBytes: 230 * MB, projectedBytes: 20 * MB, ceilingMB: 240, distanceM: 200, heldTiles: 4, replacement: true }) &&
    !pf.byteCeilingBlocks({ heldBytes: 100 * MB, projectedBytes: 20 * MB, ceilingMB: 240, distanceM: 200, heldTiles: 4, replacement: false }));
  check("phaseF ceiling cut: 15% toward the lean-reduced floor, never past",
    pf.cutByteCeiling(240, 190) === 204 &&
    pf.cutByteCeiling(200, 190) === 190 &&
    pf.cutByteCeiling(190, 190) === 190);
  check("phaseF far LOD: past fog culls, skyline and bad math draw",
    pf.farTileDrawn({ rectDistanceM: 400, fogFarM: 505 }) &&
    pf.farTileDrawn({ rectDistanceM: 565, fogFarM: 505 }) &&
    !pf.farTileDrawn({ rectDistanceM: 566, fogFarM: 505 }) &&
    pf.farTileDrawn({ rectDistanceM: 900, fogFarM: 505, tallestM: 120 }) &&
    !pf.farTileDrawn({ rectDistanceM: 900, fogFarM: 505, tallestM: 90 }) &&
    pf.farTileDrawn({ rectDistanceM: NaN, fogFarM: 505 }) &&
    pf.farTileDrawn({ rectDistanceM: 900, fogFarM: NaN }));
  check("phaseF wiring: plan, ceiling, fallback and culling reach the streamer",
    game.includes("const plan = memoryPlan({ phone, coarse, lowPower, leanReduced, desktopGloss })") &&
    game.includes("let LOAD_RADIUS = plan.loadRadius") &&
    game.includes("let PHONE_TILE_BUDGET = plan.tileBudget") &&
    game.includes("const measureHeldBytes = () => {") &&
    game.includes("while (builtCost() + tileCost(data) > PHONE_TILE_BUDGET || byteBlocked())") &&
    game.includes("previousSessionDied({") &&
    game.includes("pressureStampFresh(") &&
    game.includes("farTileDrawn({") &&
    game.includes("phaseF: {") &&
    game.includes("phaseFExperiment: (off) => {\n      if (!benchMode) return false;") &&
    panel.includes("Phase F: {phaseFOff ? \"ceiling off\" : \"shipped\"}"));
  check("phaseF arrival: budget recovers to plan, never past, always progress",
    pf.recoverTileBudget(1500, 2350) === 1765 &&
    pf.recoverTileBudget(2350, 2350) === 2350 &&
    pf.recoverTileBudget(3000, 2350) === 2350 &&
    pf.recoverTileBudget(2349, 2350) === 2350 &&
    (() => { let b = 1500; for (let i = 0; i < 6; i++) b = pf.recoverTileBudget(b, 2350); return b === 2350; })());
  check("phaseF arrival: minimap waits for parses, not for streaming",
    pf.minimapFetchAllowed({ compact: true, fetchInFlight: false, enclosed: false, uiHold: false, traveling: false }) &&
    !pf.minimapFetchAllowed({ compact: true, fetchInFlight: true, enclosed: false, uiHold: false, traveling: false }) &&
    !pf.minimapFetchAllowed({ compact: true, fetchInFlight: false, enclosed: true, uiHold: false, traveling: false }) &&
    !pf.minimapFetchAllowed({ compact: true, fetchInFlight: false, enclosed: false, uiHold: true, traveling: false }) &&
    !pf.minimapFetchAllowed({ compact: true, fetchInFlight: false, enclosed: false, uiHold: false, traveling: true }) &&
    pf.minimapFetchAllowed({ compact: false, fetchInFlight: true, enclosed: true, uiHold: true, traveling: true }));
  check("phaseF arrival: urgent slices widen briefly, shipped numbers otherwise",
    pf.tileBuildSliceMs({ phoneOrLowPower: true, urgent: true, strained: false, arrivalBoost: true }) === 12 &&
    pf.tileBuildSliceMs({ phoneOrLowPower: true, urgent: true, strained: true, arrivalBoost: true }) === 9 &&
    pf.tileBuildSliceMs({ phoneOrLowPower: true, urgent: true, strained: false, arrivalBoost: false }) === 7 &&
    pf.tileBuildSliceMs({ phoneOrLowPower: true, urgent: false, strained: true, arrivalBoost: true }) === 3.5 &&
    pf.tileBuildSliceMs({ phoneOrLowPower: true, urgent: false, strained: false, arrivalBoost: true }) === 7 &&
    pf.tileBuildSliceMs({ phoneOrLowPower: true, urgent: false, strained: true, arrivalBoost: false }) === 1.5 &&
    pf.tileBuildSliceMs({ phoneOrLowPower: false, urgent: true, strained: false, arrivalBoost: true }) === 18 &&
    pf.ARRIVAL_BOOST_MS === 6000);
  check("phaseF preserves crowd/hands/heads: no character path touched",
    game.includes("crowdPath: \"single-instanced-sculpt-parts\"") &&
    !phaseFSrc.includes('from "./character') &&
    !phaseFSrc.includes('from "./people') &&
    !phaseFSrc.includes("import ") &&
    !game.includes("new Worker"));
}

{
  // Phase G: loading/interiors only — tile fade-in, interior
  // lighting. Crowd/hands/heads and Phase F preserved: nothing
  // here may spend a person or rewrite a memory budget.
  const pg = await import("../client/src/phaseG");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../client/src/BenchPanel.tsx", import.meta.url), "utf8");
  const phaseGSrc = readFileSync(new URL("../client/src/phaseG.ts", import.meta.url), "utf8");
  const fadeIn = { phone: true, lowPower: false, distanceM: 220, replacement: false, heldTiles: 3, experimentOff: false };
  check("phaseG fade: far streamed tile dithers, lean numbers bounded",
    pg.tileFadePlan(fadeIn).fade &&
    pg.tileFadePlan(fadeIn).durationS === 0.55 &&
    pg.tileFadePlan(fadeIn).startOpacity === 0.3 &&
    pg.tileFadePlan(fadeIn).maxConcurrent === 2 &&
    pg.tileFadePlan(fadeIn).maxClones === 96 &&
    pg.tileFadePlan({ ...fadeIn, phone: false }).durationS === 0.8 &&
    pg.tileFadePlan({ ...fadeIn, lowPower: true }).durationS === 0.45);
  check("phaseG fade: near ground, spawn, replacement and A/B install solid",
    !pg.tileFadePlan({ ...fadeIn, distanceM: 70 }).fade &&
    !pg.tileFadePlan({ ...fadeIn, distanceM: 0 }).fade &&
    pg.tileFadePlan({ ...fadeIn, distanceM: 71 }).fade &&
    !pg.tileFadePlan({ ...fadeIn, heldTiles: 0 }).fade &&
    !pg.tileFadePlan({ ...fadeIn, replacement: true }).fade &&
    !pg.tileFadePlan({ ...fadeIn, experimentOff: true }).fade &&
    !pg.tileFadePlan({ ...fadeIn, distanceM: NaN }).fade);
  check("phaseG fade opacity: smoothstep from start to solid, clamped",
    pg.tileFadeOpacity(0, 0.3) === 0.3 &&
    pg.tileFadeOpacity(1, 0.3) === 1 &&
    Math.abs(pg.tileFadeOpacity(0.5, 0.3) - 0.65) < 1e-9 &&
    pg.tileFadeOpacity(-1, 0.3) === 0.3 &&
    pg.tileFadeOpacity(2, 0.3) === 1 &&
    pg.tileFadeOpacity(NaN, 0.3) === 0.3);
  const def = pg.interiorLightPlan({ kind: "something-unmapped" });
  const station = pg.interiorLightPlan({ kind: "station" });
  check("phaseG interior: unknown and station keep shipped totals exactly",
    def.category === "default" && def.ambientIntensity === 0.52 &&
    def.fillIntensity === 1.18 && def.ambientColor === 0xfff2df &&
    def.skyColor === 0xfff0dc && def.groundColor === 0x453e36 &&
    station.category === "station" &&
    station.ambientIntensity === def.ambientIntensity &&
    station.fillIntensity === def.fillIntensity &&
    pg.interiorLightPlan({ kind: "restaurant", experimentOff: true }).ambientIntensity === 0.52);
  const warm = pg.interiorLightPlan({ kind: "restaurant", restaurantTier: "casual" });
  const fine = pg.interiorLightPlan({ kind: "restaurant", restaurantTier: "fine" });
  const fast = pg.interiorLightPlan({ kind: "fast_food", restaurantTier: "fast" });
  const bright = pg.interiorLightPlan({ kind: "hospital" });
  const civic = pg.interiorLightPlan({ kind: "grand-central" });
  const home = pg.interiorLightPlan({ kind: "home-apartment" });
  check("phaseG interior: room kinds get their own temperature and contrast",
    warm.category === "warm" && warm.ambientIntensity < def.ambientIntensity &&
    fine.ambientIntensity < warm.ambientIntensity &&
    fine.poolStrength > warm.poolStrength &&
    fast.ambientIntensity > warm.ambientIntensity &&
    bright.category === "bright" && bright.fillIntensity > def.fillIntensity &&
    bright.skyColor === 0xeaf2ff &&
    civic.category === "civic" && civic.fillIntensity > def.fillIntensity &&
    home.category === "home" && home.fillIntensity < def.fillIntensity &&
    warm.skyColor !== bright.skyColor);
  const closed = pg.interiorLightPlan({ kind: "restaurant", restaurantTier: "casual", closed: true });
  check("phaseG interior: broken-into room dims toward lights-off, never black",
    closed.ambientIntensity < warm.ambientIntensity &&
    closed.ambientIntensity > 0.1 &&
    closed.fillIntensity < warm.fillIntensity &&
    closed.panelBrightness < warm.panelBrightness &&
    closed.poolStrength < warm.poolStrength);
  check("phaseG interior: panels bounded, pool radius bounded",
    pg.ceilingPanelXs(16).length === 2 &&
    pg.ceilingPanelXs(30).length === 4 &&
    pg.ceilingPanelXs(200).length <= 8 &&
    pg.ceilingPanelXs(NaN).length >= 1 &&
    pg.interiorPoolRadius(4.6) > 3.8 && pg.interiorPoolRadius(4.6) < 4 &&
    pg.interiorPoolRadius(1) === 2.6 && pg.interiorPoolRadius(30) === 6.5);
  check("phaseG interior ease: settles without overshoot, bad dt holds",
    pg.interiorLightEase(0, 1, 0.016, 0.3) > 0 &&
    pg.interiorLightEase(0, 1, 0.016, 0.3) < 0.3 &&
    pg.interiorLightEase(0.9, 1, 1, 0.3) <= 1 &&
    pg.interiorLightEase(0.5, 1, NaN, 0.3) === 0.5 &&
    pg.interiorLightEase(NaN, 0.52, 0.016, 0.3) === 0.52);
  check("phaseG wiring: fade, fixtures, pools and rig reach the game",
    game.includes("beginTileFade(tile, fadePlan)") &&
    game.includes("updateTileFades(dt)") &&
    game.includes("clone.alphaHash = true") &&
    game.includes("clone.onBeforeCompile = source.onBeforeCompile") &&
    game.includes("renderer.compile(group, camera, scene)") &&
    game.includes("shared.interiorPanel") &&
    game.includes("shared.interiorPool") &&
    game.includes("interiorLightPlan({") &&
    game.includes("interiorLightEase(") &&
    game.includes("phaseG: {") &&
    game.includes("phaseGExperiment: (off) => {\n      if (!benchMode) return false;") &&
    panel.includes("Phase G: {phaseGOff ? \"fade/light off\" : \"shipped\"}"));
  check("phaseG preserves crowd/hands/heads/F: no character or budget path touched",
    game.includes("crowdPath: \"single-instanced-sculpt-parts\"") &&
    !phaseGSrc.includes('from "./character') &&
    !phaseGSrc.includes('from "./people') &&
    !phaseGSrc.includes('from "./phaseF') &&
    !phaseGSrc.includes("import ") &&
    !game.includes("new THREE.PointLight") &&
    !game.includes("new THREE.SpotLight"));
}

{
  // Phase H: WebGPU spike behind a flag, evaluate/recommend
  // only. WebGL baseline, no migration: the probe must never
  // reach the renderer, the crowd or a budget.
  const ph = await import("../client/src/phaseH");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../client/src/BenchPanel.tsx", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const phaseHSrc = readFileSync(new URL("../client/src/phaseH.ts", import.meta.url), "utf8");
  const spikeSrc = readFileSync(new URL("../client/src/webgpuSpike.ts", import.meta.url), "utf8");
  const compositeSrc = readFileSync(new URL("../client/src/webgpuComposite.ts", import.meta.url), "utf8");
  check("phaseH flag: only ?webgpu=1 / #webgpu arms the spike",
    ph.webgpuSpikeEnabledFromUrl("?webgpu=1", "") &&
    ph.webgpuSpikeEnabledFromUrl("?bench=1&webgpu=1", "") &&
    ph.webgpuSpikeEnabledFromUrl("", "#webgpu") &&
    ph.webgpuSpikeEnabledFromUrl("", "#bench&webgpu") &&
    !ph.webgpuSpikeEnabledFromUrl("?webgpu=0", "#webgpu") &&
    !ph.webgpuSpikeEnabledFromUrl("", "") &&
    !ph.webgpuSpikeEnabledFromUrl("?bench=1", "#bench"));
  const works = {
    ...ph.WEBGPU_PROBE_NOT_RUN,
    apiPresent: true, adapter: true, fallbackAdapter: false,
    adapterInfo: "test / gpu", device: true,
    maxTextureDimension2D: 8192, maxBufferSizeMB: 256,
    maxStorageBufferBindingSizeMB: 128, maxComputeWorkgroupSizeX: 256,
    maxBindGroups: 4, features: ["timestamp-query"],
    computeOk: true, computeMs: 3, renderOk: true, renderMs: 2,
  };
  check("phaseH verdict: unavailable or fallback stays WebGL",
    ph.evaluateWebGpuSpike(ph.WEBGPU_PROBE_NOT_RUN,
      { compact: false, softwareGpu: false }).verdict === "unavailable-here" &&
    ph.evaluateWebGpuSpike({ ...works, adapter: false },
      { compact: true, softwareGpu: false }).verdict === "unavailable-here" &&
    ph.evaluateWebGpuSpike({ ...works, fallbackAdapter: true },
      { compact: false, softwareGpu: false }).verdict === "unavailable-here" &&
    ph.evaluateWebGpuSpike({ ...works, computeOk: false },
      { compact: false, softwareGpu: false }).verdict === "unavailable-here" &&
    ph.evaluateWebGpuSpike({ ...works, renderOk: null },
      { compact: false, softwareGpu: false }).verdict === "unavailable-here");
  check("phaseH verdict: compact yes still stays WebGL, desktop is candidate only",
    ph.evaluateWebGpuSpike(works,
      { compact: true, softwareGpu: false }).verdict === "works-here-stay-webgl" &&
    ph.evaluateWebGpuSpike(works,
      { compact: false, softwareGpu: true }).verdict === "works-here-stay-webgl" &&
    ph.evaluateWebGpuSpike(works,
      { compact: false, softwareGpu: false }).verdict === "desktop-candidate-later" &&
    ph.evaluateWebGpuSpike(works,
      { compact: false, softwareGpu: false }).headline.includes("Stay on WebGL"));
  check("phaseH blockers: the four GLSL areas are named, triggers are device-shaped",
    ph.WEBGPU_MIGRATION_BLOCKERS.filter((b) => b.severity === "blocker").length === 4 &&
    ph.WEBGPU_MIGRATION_BLOCKERS.some((b) => b.where.includes("skyDome")) &&
    ph.WEBGPU_MIGRATION_BLOCKERS.some((b) => b.where.includes("characterModel")) &&
    ph.WEBGPU_REVISIT_TRIGGERS.some((t) => t.includes("iPad 9th")) &&
    ph.webGpuSpikeLines(works,
      ph.evaluateWebGpuSpike(works, { compact: true, softwareGpu: false }))
      .join("\n").includes("verdict: Stay on WebGL"));
  check("phaseH wiring: flag opens panel, probe is dynamic, row exports",
    app.includes("webgpuSpikeEnabledFromUrl(window.location.search, window.location.hash)") &&
    panel.includes('await import("./webgpuSpike")') &&
    panel.includes("Run Phase H WebGPU spike") &&
    panel.includes("phaseH: webgpuSpike") &&
    spikeSrc.includes("requestAdapter") &&
    spikeSrc.includes("device?.destroy()"));
  check("phaseH preserves all: no migration, renderer/crowd/budgets untouched",
    game.includes("new THREE.WebGLRenderer") &&
    !game.includes("WebGPURenderer") &&
    !game.includes("navigator.gpu") &&
    !phaseHSrc.includes('from "') &&
    !spikeSrc.includes('from "three') &&
    !spikeSrc.includes('import("three') &&
    !panel.includes('from "./webgpuSpike"') &&
    game.includes('crowdPath: "single-instanced-sculpt-parts"'));
  // Composite slice (owner-approved 2026-12-22, mobile opt-in
  // 2026-12-23): real WebGPU presentation of the finished
  // WebGL frame, off by default on every tier.
  check("webgpu composite eligibility: mobile may opt in, software never",
    ph.webgpuCompositeEligible({ phone: false, coarse: false, lowPower: false }).eligible &&
    ph.webgpuCompositeEligible({ phone: true, coarse: false, lowPower: false }).eligible &&
    ph.webgpuCompositeEligible({ phone: false, coarse: true, lowPower: false }).eligible &&
    !ph.webgpuCompositeEligible({ phone: false, coarse: false, lowPower: true }).eligible &&
    !ph.webgpuCompositeEligible({ phone: true, coarse: true, lowPower: true }).eligible &&
    ph.webgpuCompositeEligible({ phone: true, coarse: true, lowPower: true })
      .reason.includes("never allocated") &&
    ph.webgpuCompositeEligible({ phone: true, coarse: true, lowPower: false })
      .reason.includes("lean scene budgets stay"));
  check("webgpu composite gaps are named, lines report state honestly",
    ph.WEBGPU_COMPOSITE_GAPS.length >= 4 &&
    ph.WEBGPU_COMPOSITE_GAPS.some((g) => g.includes("lens")) &&
    ph.WEBGPU_COMPOSITE_GAPS.some((g) => g.includes("PNG")) &&
    ph.webgpuCompositeLines({
      ...ph.WEBGPU_COMPOSITE_OFF, requested: true, eligible: true,
      eligibilityReason: "desktop", status: "fallback",
      reason: "no adapter", fallbacks: 1,
    }).join("\n").includes("fallback/refusal: no adapter"));
  check("webgpu A/B delta: slower, noise and inactive read honestly",
    ph.webgpuAbDelta(
      { p50Ms: 16, p95Ms: 20, fpsAtP50: 62, heldMB: 300, compositeTextureMB: 0, initMs: null, active: false, reason: "" },
      { p50Ms: 19, p95Ms: 26, fpsAtP50: 52, heldMB: 300, compositeTextureMB: 20, initMs: 120, active: true, reason: "" },
    ).verdict.includes("slower") &&
    ph.webgpuAbDelta(
      { p50Ms: 16, p95Ms: 20, fpsAtP50: 62, heldMB: 300, compositeTextureMB: 0, initMs: null, active: false, reason: "" },
      { p50Ms: 16.2, p95Ms: 20.4, fpsAtP50: 61, heldMB: 301, compositeTextureMB: 20, initMs: 90, active: true, reason: "" },
    ).verdict.includes("Within noise") &&
    ph.webgpuAbDelta(
      { p50Ms: 16, p95Ms: 20, fpsAtP50: 62, heldMB: 300, compositeTextureMB: 0, initMs: null, active: false, reason: "" },
      { p50Ms: 16, p95Ms: 20, fpsAtP50: 62, heldMB: 300, compositeTextureMB: 0, initMs: null, active: false, reason: "no adapter" },
    ).verdict.includes("no WebGPU evidence"));
  // The visible-difference grade (owner Mac A/B, 2026-12-22:
  // the first grade read as "exact same"): every atmosphere
  // row sits clearly past the old whisper (saturation 1.06,
  // bloom 0.045, no clarity), bounded so it stays a grade.
  const lookRows = [
    ph.webgpuCompositeLookFor({ dayness: 1, golden: 0, nightness: 0, weather: "clear", interior: false, sunUv: [0.5, 0.3], sunStrength: 0.43, time: 1 }),
    ph.webgpuCompositeLookFor({ dayness: 0.4, golden: 1, nightness: 0.1, weather: "clear", interior: false, sunUv: [0.5, 0.45], sunStrength: 1.35, time: 1 }),
    ph.webgpuCompositeLookFor({ dayness: 0.2, golden: 0.6, nightness: 0.4, weather: "clear", interior: false, sunUv: [0.5, 0.5], sunStrength: 0.8, time: 1 }),
    ph.webgpuCompositeLookFor({ dayness: 0, golden: 0, nightness: 1, weather: "clear", interior: false, sunUv: [0.5, 0.5], sunStrength: 0, time: 1 }),
    ph.webgpuCompositeLookFor({ dayness: 0, golden: 0, nightness: 1, weather: "wet", interior: false, sunUv: [0.5, 0.5], sunStrength: 0, time: 1 }),
    ph.webgpuCompositeLookFor({ dayness: 0.8, golden: 0, nightness: 0, weather: "fog", interior: false, sunUv: [0.5, 0.5], sunStrength: 0.4, time: 1 }),
    ph.webgpuCompositeLookFor({ dayness: 1, golden: 0.5, nightness: 0, weather: "clear", interior: true, sunUv: [0.5, 0.3], sunStrength: 1.35, time: 1 }),
  ];
  check("webgpu look: every atmosphere is visibly past the old whisper, bounded",
    lookRows.every((r) =>
      r.saturation >= 1.18 && r.saturation <= 1.34 &&
      r.contrast >= 1.01 && r.contrast <= 1.08 &&
      r.bloom >= 0.26 && r.bloom <= 0.68 &&
      r.clarity >= 0.08 && r.clarity <= 0.25 &&
      r.vignette >= 0.10 && r.vignette <= 0.19 &&
      r.exposure >= 1.02 && r.exposure <= 1.08 &&
      r.shadowLift >= 0.035 && r.shadowLift <= 0.07 &&
      r.grain >= 0.004 && r.grain <= 0.018 &&
      r.warm >= 0.24 && r.cool >= 0.22) &&
    lookRows.map((r) => r.label).join("|") ===
      "day cinematic|golden hour|golden hour|night neon|wet night neon|fog grade|interior practicals");
  // Owner A/B at Broadway/50th (2026-12-22): richer but very
  // dark. Brightness is paid back per atmosphere — day the
  // most exposure, night the deepest lift and vignette but
  // still the least exposure, interiors open and barely
  // vignetted — while the quality rows (saturation, bloom,
  // clarity) keep their floors exactly.
  check("webgpu look: brightness payback by atmosphere, quality rows kept",
    (lookRows[0]?.exposure ?? 0) > (lookRows[3]?.exposure ?? 1) &&
    (lookRows[0]?.exposure ?? 0) >= 1.045 &&
    (lookRows[3]?.shadowLift ?? 0) > (lookRows[0]?.shadowLift ?? 1) &&
    (lookRows[4]?.shadowLift ?? 0) > (lookRows[3]?.shadowLift ?? 1) &&
    (lookRows[3]?.vignette ?? 0) > (lookRows[0]?.vignette ?? 1) &&
    (lookRows[0]?.vignette ?? 1) <= 0.14 &&
    (lookRows[6]?.vignette ?? 1) < (lookRows[0]?.vignette ?? 0) &&
    (lookRows[6]?.shadowLift ?? 0) > (lookRows[0]?.shadowLift ?? 1) &&
    (lookRows[0]?.contrast ?? 1) <= 1.03 &&
    (lookRows[0]?.saturation ?? 0) >= 1.18 &&
    // W46 A/B (2026-12-23): off (lens) read softer/bloomier
    // than on — daytime bloom/halation up, clarity eased.
    (lookRows[0]?.bloom ?? 0) >= 0.26 &&
    (lookRows[0]?.halation ?? 0) >= 0.06 &&
    (lookRows[0]?.clarity ?? 1) <= 0.24 &&
    (lookRows[0]?.clarity ?? 0) >= 0.20);
  check("webgpu look: night/wet bloom harder, fog calms clarity, interior kills sky/sun",
    (lookRows[3]?.bloom ?? 0) > (lookRows[0]?.bloom ?? 0) &&
    (lookRows[4]?.bloom ?? 0) > (lookRows[3]?.bloom ?? 0) &&
    (lookRows[4]?.wet ?? 0) === 1 &&
    (lookRows[5]?.clarity ?? 1) < (lookRows[0]?.clarity ?? 0) &&
    (lookRows[5]?.sunStrength ?? 1) === 0 &&
    (lookRows[6]?.sky ?? 1) === 0 &&
    (lookRows[6]?.sunStrength ?? 1) === 0 &&
    (lookRows[6]?.warm ?? 0) > (lookRows[0]?.warm ?? 0) &&
    (lookRows[1]?.sunStrength ?? 0) > 0.25 &&
    ph.webgpuCompositeLookFor({ dayness: Number.NaN, golden: 9, nightness: -3, weather: "wet", interior: false, sunUv: [9, -9], sunStrength: Number.POSITIVE_INFINITY, time: Number.NaN })
      .sunUv[0] === 1.5);
  // Second W46 A/B (2026-12-23): softness inverted by time of
  // day — dusk/night on was sharper than off, live day on blew
  // the sky. Night must bloom/halate well past day while
  // clarity, local tone and contrast fall away; dusk sits
  // between; the shader refuses daytime sky/cloud bloom,
  // widens its rings and softens after dark.
  check("webgpu look: night softer and bloomier than day, sky refused bloom",
    (lookRows[3]?.bloom ?? 0) >= (lookRows[0]?.bloom ?? 1) * 1.6 &&
    (lookRows[3]?.halation ?? 0) >= (lookRows[0]?.halation ?? 1) * 1.7 &&
    (lookRows[3]?.clarity ?? 1) <= (lookRows[0]?.clarity ?? 0) * 0.65 &&
    (lookRows[3]?.localTone ?? 1) < (lookRows[0]?.localTone ?? 0) &&
    (lookRows[3]?.contrast ?? 1) < (lookRows[0]?.contrast ?? 0) &&
    (lookRows[2]?.bloom ?? 0) > (lookRows[0]?.bloom ?? 1) &&
    (lookRows[2]?.clarity ?? 1) < (lookRows[0]?.clarity ?? 0) &&
    (lookRows[0]?.sky ?? 1) <= 0.75 &&
    compositeSrc.includes("skyLike") &&
    compositeSrc.includes("params.dayness") &&
    compositeSrc.includes("softness") &&
    // Night bloom still widens the two-ring filter.
    compositeSrc.includes("params.nightness * 10.0") &&
    compositeSrc.includes("i < 12") && compositeSrc.includes("outerR"));
  check("webgpu look wiring: shader grades, game feeds atmosphere, auto default",
    compositeSrc.includes("params.clarity") &&
    compositeSrc.includes("params.bloom") &&
    compositeSrc.includes("skyMask") &&
    compositeSrc.includes("params.sunStrength") &&
    compositeSrc.includes("params.grain") &&
    compositeSrc.includes("params.exposure") &&
    compositeSrc.includes("params.shadowLift") &&
    compositeSrc.includes("size: 96") &&
    game.includes("webgpuCompositeLookFor({") &&
    game.includes("currentAtmosphere.sunDirection") &&
    game.includes("webgpuState.look = look.label") &&
    app.includes("parseRendererMode(localStorage.getItem(WEBGPU_COMPOSITE_STORAGE_KEY))") &&
    app.includes("Auto by default") &&
    panel.includes("look ${wg.look") &&
    ph.webgpuCompositeLines({
      ...ph.WEBGPU_COMPOSITE_OFF, requested: true, eligible: true,
      eligibilityReason: "desktop", status: "active", active: true,
      look: "day cinematic", width: 1600, height: 900, format: "bgra8unorm",
    }).join("\n").includes("look day cinematic"));
  check("webgpu composite wiring: dynamic, gated, fallback, bench A/B",
    game.includes('void import("./webgpuComposite")') &&
    !game.includes('from "./webgpuComposite";\nimport { createWebGpuComposite') &&
    game.includes("webgpuCompositeEligible(") &&
    game.includes("webgpuHandle.present(renderer.domElement, look)") &&
    game.includes("webgpuFallback(") &&
    game.includes("webgpuExperiment: (on) => {") &&
    game.includes("setWebGpuComposite,") &&
    compositeSrc.includes("copyExternalImageToTexture") &&
    compositeSrc.includes("isFallbackAdapter") &&
    compositeSrc.includes("device.lost") &&
    !compositeSrc.includes('from "three') &&
    panel.includes("WebGPU A/B bookmarks") &&
    panel.includes("times-square-night") &&
    panel.includes("rainy-night") &&
    panel.includes("webgpuAb,") &&
    app.includes("WEBGPU_COMPOSITE_STORAGE_KEY") &&
    app.includes("Renderer"));
}

{
  // Desktop detail layer (desktopDetail.ts): borrowed technique,
  // own systems. Lean allocates nothing; gloss allocates hidden
  // and shows only while the WebGPU opt-in presents (bench may
  // force it alone); budgets bounded; assignment deterministic.
  const dd = await import("../client/src/desktopDetail");
  const pe = await import("../client/src/phaseE");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../client/src/BenchPanel.tsx", import.meta.url), "utf8");
  const lean = dd.desktopDetailPlan({ desktopGloss: false, webgpuActive: true, benchOverride: true });
  const glossOff = dd.desktopDetailPlan({ desktopGloss: true, webgpuActive: false, benchOverride: null });
  const glossOn = dd.desktopDetailPlan({ desktopGloss: true, webgpuActive: true, benchOverride: null });
  check("detail plan: lean allocates nothing, gloss modelling draws in every renderer mode",
    !lean.allocated && !lean.visible &&
    lean.carDetailMeshesPerGroup === 0 && lean.npcAccessoryMeshes === 0 &&
    lean.clutterCapPerTile === 0 && lean.bikeCockpitParts === 0 &&
    lean.facadeReliefCapPerTile === 0 && lean.cloudDetail === 0 &&
    lean.extraLeafCards.street === 0 && lean.extraLeafCards.park === 0 &&
    glossOff.allocated && glossOff.visible &&
    glossOn.allocated && glossOn.visible &&
    dd.desktopDetailPlan({ desktopGloss: true, webgpuActive: false, benchOverride: true }).visible &&
    !dd.desktopDetailPlan({ desktopGloss: true, webgpuActive: true, benchOverride: false }).visible);
  check("detail budgets: one car part, three accessory parts, bounded crowns/clutter",
    glossOn.carDetailMeshesPerGroup === 1 &&
    glossOn.npcAccessoryMeshes === 3 &&
    glossOn.extraLeafCards.street > 14 && glossOn.extraLeafCards.street <= 60 &&
    glossOn.extraLeafCards.park > 16 && glossOn.extraLeafCards.park <= 64 &&
    glossOn.extraLeafCards.pine > 0 && glossOn.extraLeafCards.shrub > 0 &&
    glossOn.clutterCapPerTile > 0 && glossOn.clutterCapPerTile <= 1400 &&
    glossOn.facadeReliefCapPerTile > 0 &&
    glossOn.facadeReliefCapPerTile <= 8000 &&
    glossOn.cloudDetail === 2 &&
    glossOn.bikeCockpitParts > 0 && glossOn.bikeCockpitParts <= 24);
  check("detail paint/glass: stronger than shipped desktop, bounded",
    dd.detailPaintPlan().clearcoat >= pe.paintPlan(false).clearcoat &&
    dd.detailPaintPlan().envMapIntensity > pe.paintPlan(false).envMapIntensity &&
    dd.detailPaintPlan().roughness < pe.paintPlan(false).roughness &&
    dd.detailGlassPlan().envMapIntensity > pe.glassPlan(false).envMapIntensity &&
    dd.detailPaintPlan().clearcoat <= 1 && dd.detailGlassPlan().clearcoat <= 1 &&
    dd.detailPaintPlan().envMapIntensity <= 2.5 && dd.detailGlassPlan().envMapIntensity <= 2.5);
  const variants = new Set(Array.from({ length: 400 }, (_, i) => dd.carDetailVariant(i * 13.7)));
  check("detail car variant: deterministic, all three reachable",
    variants.size === 3 &&
    dd.carDetailVariant(123.4) === dd.carDetailVariant(123.4));
  let hatOverCap = false, phonesOnBun = false, none = 0, some = 0;
  for (let i = 0; i < 600; i++) {
    const cap = dd.accessoriesFor(i * 7.3, 5);
    if (cap.includes("hat")) hatOverCap = true;
    const bun = dd.accessoriesFor(i * 7.3, 2);
    if (bun.includes("headphones")) phonesOnBun = true;
    const worn = dd.accessoriesFor(i * 7.3, 0);
    if (worn.length === 0) none++; else some++;
  }
  check("detail accessories: no hat over cap, no headphones on bun, mixed crowd",
    !hatOverCap && !phonesOnBun && none > 0 && some > 300 &&
    dd.accessoriesFor(42, 0).join() === dd.accessoriesFor(42, 0).join());
  check("detail accessory scale: full near, gone far, monotonic, NaN-safe",
    dd.accessoryScale(10) === 1 && dd.accessoryScale(55) === 1 &&
    dd.accessoryScale(95) === 0 && dd.accessoryScale(200) === 0 &&
    dd.accessoryScale(80) < dd.accessoryScale(65) &&
    dd.accessoryScale(80) > 0 &&
    Number.isFinite(dd.accessoryScale(Number.NaN)));
  check("detail clutter: budget follows roads under cap, spacing seeded/bounded",
    dd.clutterBudget(0, 900) === 0 && dd.clutterBudget(-5, 900) === 0 &&
    dd.clutterBudget(600, 900) === 100 &&
    dd.clutterBudget(999999, 900) === 900 &&
    dd.clutterBudget(Number.NaN, 900) === 0 &&
    dd.manholeSpacing(7) >= 42 && dd.manholeSpacing(7) <= 72 &&
    dd.manholeSpacing(7) === dd.manholeSpacing(7));
  // Street scale (owner screenshots, 2026-12-22): covers are
  // 30-inch, edge always inside the curb. Leaf piles are gone
  // entirely — they read as poop piles — in the plan, the
  // geometry and the copy.
  let coverOnSidewalk = false;
  for (let i = 0; i < 800; i++) {
    const width = 4 + (i % 40) * 0.7;
    const off = Math.abs(dd.manholeLaneOffset(width, dd.detailRoll(i * 3.1)));
    if (off + dd.MANHOLE_RADIUS > width / 2 - 0.5) coverOnSidewalk = true;
  }
  check("detail clutter scale: covers inside curb, no leaf piles anywhere",
    dd.MANHOLE_RADIUS >= 0.34 && dd.MANHOLE_RADIUS <= 0.4 &&
    !coverOnSidewalk &&
    dd.manholeLaneOffset(Number.NaN, 0.9) === 0 &&
    !("leafDriftPieces" in dd) &&
    !game.includes("leafDrift") &&
    !game.includes("Leaf litter") &&
    game.includes("onAsphalt(x, z, MANHOLE_RADIUS + 0.2)") &&
    game.includes("they read as poop piles") &&
    !game.includes("0.55 + roll * 0.5"));
  // Second gloss phase: facade relief aligned to the painted
  // bay/floor grid, bounded per wall and per tile; surface
  // gloss stronger on, shipped numbers off; shadow boost
  // clamped; sky detail only in the layer.
  const reliefMasonry = dd.facadeReliefPlan({
    street: true, masonry: true, wall: "brick",
    edgeLen: 21, bays: 10, floors: 6, facadeH: 18.6 });
  const reliefGlass = dd.facadeReliefPlan({
    street: true, masonry: false, wall: "glass",
    edgeLen: 28, bays: 10, floors: 20, facadeH: 72 });
  const reliefTower = dd.facadeReliefPlan({
    street: true, masonry: true, wall: "stone",
    edgeLen: 40, bays: 18, floors: 40, facadeH: 124 });
  check("detail relief: piers/sills on masonry, bands on glass, bounded",
    reliefMasonry.piers === 9 && reliefMasonry.dressedFloors === 6 &&
    reliefMasonry.floorBands === 0 && reliefMasonry.dentils > 0 &&
    reliefGlass.dressedFloors === 0 && reliefGlass.floorBands > 0 &&
    reliefGlass.floorBands <= 18 && reliefGlass.dentils === 0 &&
    reliefMasonry.jambFloors === 4 && reliefGlass.jambFloors === 0 &&
    reliefTower.dressedFloors <= 9 && reliefTower.jambFloors <= 4 &&
    reliefTower.pieces === reliefTower.piers +
      reliefTower.dressedFloors * 18 * 2 +
      reliefTower.jambFloors * 18 * 2 + reliefTower.dentils &&
    reliefGlass.pieces === reliefGlass.piers +
      reliefGlass.floorBands * 2 &&
    dd.facadeReliefPlan({ street: false, masonry: true, wall: "brick",
      edgeLen: 21, bays: 10, floors: 6, facadeH: 18 }).pieces === 0 &&
    dd.facadeReliefPlan({ street: true, masonry: true, wall: "brick",
      edgeLen: Number.NaN, bays: Number.NaN, floors: Number.NaN,
      facadeH: Number.NaN }).pieces === 0 &&
    dd.windowReliefHeights(0.6).sill < dd.windowReliefHeights(0.6).lintel &&
    dd.windowReliefHeights(Number.NaN).sill > 0 &&
    dd.windowReliefHeights(9).lintel <= 0.94);
  const surfaceOn = dd.detailSurfacePlan(true);
  const surfaceOff = dd.detailSurfacePlan(false);
  check("detail surface: gloss on, shipped numbers off, shadow clamped",
    surfaceOn.streetEnvScale > 1 && surfaceOn.streetEnvScale <= 1.25 &&
    surfaceOn.asphaltRoughness < surfaceOff.asphaltRoughness &&
    surfaceOn.asphaltRoughness >= 0.62 &&
    surfaceOn.contactBlobOpacity > surfaceOff.contactBlobOpacity &&
    surfaceOn.contactBlobOpacity <= 0.8 &&
    surfaceOff.streetEnvScale === 1 && surfaceOff.shadowBoost === 0 &&
    surfaceOff.solidRoughness === 0.92 &&
    surfaceOff.contactBlobOpacity === 0.55 &&
    dd.detailShadowIntensity(0.72, true) > 0.72 &&
    dd.detailShadowIntensity(0.72, true) <= 0.92 &&
    dd.detailShadowIntensity(0.72, false) === 0.72 &&
    dd.detailShadowIntensity(Number.NaN, true) > 0);
  check("detail bike FP: only layer on, only bicycles, only closest zoom",
    dd.bikeFirstPerson({ detailVisible: true, vehicleType: "bicycle", camDist: 4.5 }) &&
    dd.bikeFirstPerson({ detailVisible: true, vehicleType: "citibike", camDist: 4.85 }) &&
    !dd.bikeFirstPerson({ detailVisible: true, vehicleType: "bicycle", camDist: 6 }) &&
    !dd.bikeFirstPerson({ detailVisible: false, vehicleType: "bicycle", camDist: 4.5 }) &&
    !dd.bikeFirstPerson({ detailVisible: true, vehicleType: "scooter", camDist: 4.5 }) &&
    !dd.bikeFirstPerson({ detailVisible: true, vehicleType: "motorcycle", camDist: 4.5 }) &&
    !dd.bikeFirstPerson({ detailVisible: true, vehicleType: null, camDist: 4.5 }) &&
    !dd.bikeFirstPerson({ detailVisible: true, vehicleType: "bicycle", camDist: Number.NaN }) &&
    dd.cockpitMph(0) === 0 && dd.cockpitMph(4.47) === 10 &&
    dd.cockpitMph(999) === 45 && dd.cockpitMph(Number.NaN) === 0 &&
    dd.BIKE_EYE.forward > 0 && dd.BIKE_EYE.height > 1.4 && dd.BIKE_EYE.height < 1.8);
  check("detail wiring: tagged, gated on gloss, bench A/B, snapshot, guide copy",
    game.includes('from "./desktopDetail"') &&
    game.includes("desktopDetailAllocated = desktopGloss") &&
    game.includes("tagDesktopDetail") &&
    game.includes("applyDesktopDetail()") &&
    game.includes("detailExperiment: (on) => {") &&
    game.includes("if (!benchMode || !desktopDetailAllocated) return false;") &&
    game.includes("desktopDetail: (() => {") &&
    game.includes("bikeFpActive = bikeFirstPerson({") &&
    game.includes("facadeReliefPlan({") &&
    game.includes("spendRelief(") &&
    game.includes("detailRelief.build(shared.solid, true, true)") &&
    game.includes("applyFacadeDetailLook(plan.visible)") &&
    game.includes("skyDome.setDetail(on)") &&
    game.includes("detailShadowIntensity(") &&
    app.includes("facade piers, sills, lintels, window jambs, keystones and dentils") &&
    panel.includes("reliefCap") &&
    panel.includes("Detail layer:") &&
    panel.includes("detailExperiment") &&
    app.includes("detail layer") &&
    app.includes("first-person over the bars") &&
    app.includes("Auto by default"));
  // Third gloss phase, owner screenshot: the bundle he clipped
  // through is solid while drawn, sized to its drawn top, and
  // its collision leaves with the layer. Produce crates too.
  {
    const bundle = dd.streetBoxCollider("bundle", 10, 20, 0.1);
    const stacked = dd.streetBoxCollider("bundle", 10, 20, 0.1, true);
    const crate = dd.streetBoxCollider("crate", 0, 0, 0);
    const planter = dd.streetBoxCollider("planter", 0, 0, 0);
    const center = dd.resolveStreetBox(10, 20, 0.38, bundle, 1, 0);
    const near = dd.resolveStreetBox(10.3, 20, 0.38, bundle);
    const outside = dd.resolveStreetBox(30, 20, 0.38, bundle);
    const nan = dd.resolveStreetBox(Number.NaN, 20, 0.38, bundle);
    const produce = dd.produceCrateSolid(5, 5, 0);
    const inProduce = dd.resolveStreetRect(5, 5.2, 0.38, produce);
    const outProduce = dd.resolveStreetRect(9, 5, 0.38, produce);
    check("detail street boxes: drawn size is solid size, resolver frees the centre",
      bundle.r >= 0.38 && bundle.r <= 0.46 && bundle.h >= 0.44 && bundle.h <= 0.55 &&
      stacked.h > bundle.h && stacked.h <= 0.9 &&
      crate.r >= 0.26 && crate.r <= 0.34 && crate.h <= 0.5 &&
      planter.h >= 0.55 && planter.h <= 0.7 &&
      center.pushed && Math.hypot(center.x - 10, center.z - 20) >= bundle.r + 0.38 - 0.001 &&
      near.pushed && Math.hypot(near.x - 10, near.z - 20) >= bundle.r + 0.38 - 0.001 &&
      !outside.pushed && outside.x === 30 &&
      !nan.pushed &&
      produce.hw >= 1 && produce.top >= 0.7 && produce.top <= 0.9 &&
      inProduce.pushed && Math.abs(inProduce.z - 5) >= produce.hd + 0.38 - 0.001 &&
      !outProduce.pushed &&
      dd.streetBoxCollider("bundle", Number.NaN, Number.NaN, Number.NaN).x === 0);
  }
  check("detail street boxes wiring: solid only while visible, every body answers",
    game.includes("detailColliders: StreetBoxCollider[]") &&
    game.includes("desktopDetailVisible ? gridItems(tile.detailColliderGrid") &&
    game.includes('streetBoxCollider("bundle"') &&
    game.includes('streetBoxCollider("crate"') &&
    game.includes('streetBoxCollider("planter"') &&
    game.includes("resolveStreetBox(pos.x, pos.z, 0.38, c,") &&
    game.includes("detailCollidersNear(tile, circle.x, circle.z)") &&
    game.includes("detailCollidersNear(tile, ped.x + ped.escX") &&
    game.includes("detailCollidersNear(tile, rx, rz)") &&
    game.includes("neighborhoodSolids.push(produceCrateSolid(") &&
    game.includes("neighborhoodSolids = [];") &&
    game.includes("...neighborhoodSolids,") &&
    game.includes("streetBoxesSolid: desktopDetailVisible ? streetBoxes : 0") &&
    panel.includes("boxes ${dd.streetBoxesSolid") &&
    app.includes("bundles, crates and planters you walk around, not through") &&
    !game.includes("No colliders: clutter is read, not argued"));
  // Fourth gloss phase (owner gate 2026-12-22): asphalt scars
  // and masonry ground-floor depth, spending leftovers and a
  // separate relief spend so earlier phases keep their draw.
  // Plus the sidewalk dot texture restored moderate, on the
  // sidewalk canvas only.
  {
    const texturesSrc = readFileSync(
      new URL("../client/src/textures.ts", import.meta.url), "utf8");
    const sidewalkFn = texturesSrc.slice(
      texturesSrc.indexOf("export function sidewalkTexture"),
      texturesSrc.indexOf("export function plazaTexture"));
    const acCount = Array.from({ length: 400 }, (_, i) =>
      dd.windowAcUnit(i * 7 + 3, 2)).filter(Boolean).length;
    check("detail phase4: scars bounded, AC sparse, plinth allowlisted, dots sidewalk-only",
      dd.tarSeamSpacing(1) >= 26 && dd.tarSeamSpacing(1) <= 44 &&
      dd.tarSeamSpacing(Number.NaN) >= 26 &&
      dd.trenchPatchSize(5).width >= 1.2 &&
      dd.trenchPatchSize(5).width <= 2.3 &&
      dd.trenchPatchSize(5).length >= 2.6 &&
      dd.trenchPatchSize(5).length <= 5 &&
      acCount > 20 && acCount < 110 &&
      !dd.windowAcUnit(3, 0) && !dd.windowAcUnit(3, Number.NaN) &&
      dd.plinthWanted({ street: true, masonry: true, shopId: "plain", edgeLen: 12 }) &&
      dd.plinthWanted({ street: true, masonry: true, shopId: "industrial-base", edgeLen: 12 }) &&
      !dd.plinthWanted({ street: true, masonry: true, shopId: "retail", edgeLen: 12 }) &&
      !dd.plinthWanted({ street: true, masonry: true, shopId: "stoop", edgeLen: 12 }) &&
      !dd.plinthWanted({ street: false, masonry: true, shopId: "plain", edgeLen: 12 }) &&
      !dd.plinthWanted({ street: true, masonry: false, shopId: "plain", edgeLen: 12 }) &&
      sidewalkFn.includes("2.1 + rand() * 2.1") &&
      game.includes("tarSeamSpacing(seed)") &&
      game.includes("trenchPatchSize(seed") &&
      game.includes("windowAcUnit(") &&
      game.includes("plinthWanted({") &&
      app.includes("window air-conditioners") &&
      app.includes("tar seams and trench patches"));
  }
  // Fifth gloss phase (owner gate 2026-12-22): blinds, grates,
  // transoms, glass roofs and quilted layers inside the existing
  // budgets; brighter grade untouched.
  {
    const blindCount = Array.from({ length: 400 }, (_, i) =>
      dd.windowBlindWanted(i * 11 + 5, 2)).filter(Boolean).length;
    const grateCount = Array.from({ length: 400 }, (_, i) =>
      dd.treePitGrateWanted(i * 7 + 1)).filter(Boolean).length;
    check("detail phase5: blinds/grates sparse-seeded, transom allowlisted, wired",
      blindCount > 40 && blindCount < 160 &&
      !dd.windowBlindWanted(3, -1) && !dd.windowBlindWanted(3, Number.NaN) &&
      grateCount > 200 && grateCount < 340 &&
      dd.storefrontTransomWanted("retail") &&
      dd.storefrontTransomWanted("lobby") &&
      !dd.storefrontTransomWanted("stoop") &&
      !dd.storefrontTransomWanted("plain") &&
      game.includes("windowBlindWanted(") &&
      game.includes("treePitGrateWanted(pit.seed)") &&
      game.includes("storefrontTransomWanted(shopId)") &&
      game.includes("glass roof panel") &&
      game.includes("quilted bands") &&
      app.includes("window air-conditioners and blinds") &&
      app.includes("glass roofs") &&
      app.includes("iron pit grates"));
  }
  // Sixth gloss phase (owner gate 2026-12-22): local tone in
  // the grade reusing the bloom ring, static merged detail
  // meshes, mullions/mid rails, utility paint, pit soil,
  // car/crowd construction and interior panel frames — all
  // on leftovers or existing parts, brighter grade untouched.
  {
    const ph6 = await import("../client/src/phaseH");
    const composite6 = readFileSync(
      new URL("../client/src/webgpuComposite.ts", import.meta.url), "utf8");
    const mullionCount = Array.from({ length: 400 }, (_, i) =>
      dd.windowMullionWanted(i * 13 + 7, 2)).filter(Boolean).length;
    const paintMarks = Array.from({ length: 400 }, (_, i) =>
      dd.utilityPaintMark(i * 17 + 3));
    const paintCount = paintMarks.filter((p) => p !== null).length;
    const paintColors = new Set(paintMarks.filter((p) => p !== null));
    const lookDay = ph6.webgpuCompositeLookFor({
      dayness: 1, golden: 0, nightness: 0, weather: "clear",
      interior: false, sunUv: [0.5, 0.3], sunStrength: 0.4, time: 1 });
    const lookFog = ph6.webgpuCompositeLookFor({
      dayness: 0.8, golden: 0, nightness: 0, weather: "fog",
      interior: false, sunUv: [0.5, 0.3], sunStrength: 0.4, time: 1 });
    check("detail phase6: local tone bounded, mullions/paint seeded, interior gated, wired",
      lookDay.localTone >= 0.08 && lookDay.localTone <= 0.19 &&
      lookFog.localTone < lookDay.localTone &&
      lookDay.exposure >= 1.045 && lookDay.shadowLift >= 0.035 &&
      composite6.includes("params.localTone") &&
      composite6.includes("ringAverage") &&
      composite6.includes("look.localTone") &&
      mullionCount > 120 && mullionCount < 260 &&
      !dd.windowMullionWanted(3, -1) &&
      !dd.windowMullionWanted(3, Number.NaN) &&
      paintCount > 5 && paintCount < 70 &&
      paintColors.size >= 4 &&
      dd.utilityPaintMark(123) === dd.utilityPaintMark(123) &&
      dd.interiorDetailWanted({ desktopGloss: true, roomHeight: 3.4, roomWidth: 12 }) &&
      !dd.interiorDetailWanted({ desktopGloss: false, roomHeight: 3.4, roomWidth: 12 }) &&
      !dd.interiorDetailWanted({ desktopGloss: true, roomHeight: 2.4, roomWidth: 12 }) &&
      !dd.interiorDetailWanted({ desktopGloss: true, roomHeight: Number.NaN, roomWidth: 12 }) &&
      surfaceOn.interiorPoolOpacity > surfaceOff.interiorPoolOpacity &&
      surfaceOff.interiorPoolOpacity === 0.34 &&
      surfaceOn.foliageEnv > surfaceOff.foliageEnv &&
      surfaceOff.foliageEnv === 1 &&
      game.includes("windowMullionWanted(") &&
      game.includes("utilityPaintMark(seed") &&
      game.includes("interiorDetailWanted({") &&
      game.includes("tagStaticDesktopDetail(mesh)") &&
      game.includes("matrixAutoUpdate = false") &&
      game.includes("mirror indicator") &&
      game.includes("diamond stitching") &&
      game.includes("dark soil under the grate") &&
      app.includes("window mullions") &&
      app.includes("utility paint marks") &&
      app.includes("framed ceiling panels"));
  }
  // Seventh gloss phase, final (owner gate 2026-12-22): no new
  // budget, cap, mesh, part or collider — curtains/door pulls
  // on relief leftovers, cracks/mulch on clutter leftovers,
  // construction on the existing car/crowd parts, chair rails
  // in the tagged interior trim, warm halation reusing the
  // bloom taps. Brighter grade exposure/lift untouched.
  {
    const ph7 = await import("../client/src/phaseH");
    const composite7 = readFileSync(
      new URL("../client/src/webgpuComposite.ts", import.meta.url), "utf8");
    const curtainCount = Array.from({ length: 400 }, (_, i) =>
      dd.windowCurtainWanted(i * 11 + 5, 2)).filter(Boolean).length;
    const crackCount = Array.from({ length: 400 }, (_, i) =>
      dd.asphaltCrackWanted(i * 13 + 3)).filter(Boolean).length;
    const mulchCount = Array.from({ length: 400 }, (_, i) =>
      dd.treePitMulchWanted(i * 7 + 1)).filter(Boolean).length;
    const lookDay7 = ph7.webgpuCompositeLookFor({
      dayness: 1, golden: 0, nightness: 0, weather: "clear",
      interior: false, sunUv: [0.5, 0.3], sunStrength: 0.4, time: 1 });
    const lookNight7 = ph7.webgpuCompositeLookFor({
      dayness: 0, golden: 0, nightness: 1, weather: "clear",
      interior: false, sunUv: [0.5, 0.3], sunStrength: 0, time: 1 });
    const lookFog7 = ph7.webgpuCompositeLookFor({
      dayness: 0.8, golden: 0, nightness: 0, weather: "fog",
      interior: false, sunUv: [0.5, 0.3], sunStrength: 0.4, time: 1 });
    check("detail phase7 final: no new caps, sparse seeded garnish, halation bounded, wired",
      glossOn.clutterCapPerTile === 1250 &&
      glossOn.facadeReliefCapPerTile === 8000 &&
      glossOn.carDetailMeshesPerGroup === 1 &&
      glossOn.npcAccessoryMeshes === 3 &&
      dd.detailPieceCeilingPerTile(glossOn) === 9250 &&
      dd.detailPieceCeilingPerTile(lean) === 0 &&
      curtainCount > 30 && curtainCount < 130 &&
      !dd.windowCurtainWanted(3, -1) &&
      !dd.windowCurtainWanted(3, Number.NaN) &&
      crackCount > 90 && crackCount < 220 &&
      mulchCount > 180 && mulchCount < 320 &&
      dd.storefrontDoorPullWanted("retail") &&
      dd.storefrontDoorPullWanted("lobby") &&
      !dd.storefrontDoorPullWanted("theatre-base") &&
      !dd.storefrontDoorPullWanted("stoop") &&
      dd.interiorRevealSpacing(16) >= 3.2 &&
      dd.interiorRevealSpacing(16) <= 5 &&
      dd.interiorRevealSpacing(6) === 0 &&
      dd.interiorRevealSpacing(Number.NaN) === 0 &&
      lookDay7.halation >= 0.06 && lookDay7.halation <= 0.11 &&
      lookNight7.halation > lookDay7.halation &&
      lookFog7.halation < lookDay7.halation &&
      lookDay7.exposure >= 1.045 && lookDay7.shadowLift >= 0.035 &&
      composite7.includes("params.halation") &&
      composite7.includes("look.halation") &&
      composite7.includes("bloomAvg") &&
      game.includes("windowCurtainWanted(") &&
      game.includes("storefrontDoorPullWanted(shopId)") &&
      game.includes("asphaltCrackWanted(seed") &&
      game.includes("treePitMulchWanted(pit.seed)") &&
      game.includes("interiorRevealSpacing(w)") &&
      game.includes("detailPieceCeilingPerTile(plan)") &&
      game.includes("charge-port door") &&
      game.includes("chest\n      // pocket zip") &&
      panel.includes("pieceCeiling") &&
      app.includes("warm halation") &&
      app.includes("window mullions and curtains") &&
      app.includes("door pulls") &&
      app.includes("sealed cracks") &&
      app.includes("mulch rings") &&
      app.includes("chair rails and wall reveals"));
  }
  // Crosswalk stripe flicker (owner screenshot 2026-12-22, both
  // renderers): one owner tile per zebra and dash, lifts and
  // units-only bias clear of the asphalt, detail scars off paint.
  {
    const gp = await import("../client/src/groundPaint");
    const rect = { cx: 10, cz: 20, dx: 1, dz: 0, halfLength: 1.7, halfWidth: 6 };
    check("paint flicker: owner tile, lift/bias separation, scars off zebra",
      gp.CROSSWALK_LIFT >= 0.02 && gp.CROSSWALK_LIFT <= 0.026 &&
      gp.LANE_PAINT_LIFT >= 0.016 && gp.LANE_PAINT_LIFT < gp.CROSSWALK_LIFT &&
      gp.BIKE_PAINT_LIFT > gp.LANE_PAINT_LIFT &&
      gp.BIKE_PAINT_LIFT < gp.CROSSWALK_LIFT &&
      gp.BIKE_PAINT_DEPTH_UNITS < -24 && gp.BIKE_PAINT_DEPTH_UNITS > -40 &&
      gp.CROSSWALK_SEPARATION >= 0.014 &&
      gp.crosswalkPlaneY(0.15, [0.172]) >= 0.172 + gp.CROSSWALK_SEPARATION - 1e-9 &&
      gp.pointInPaintRect(10, 20, rect) &&
      gp.pointInPaintRect(11.8, 20, rect, 0.2) &&
      !gp.pointInPaintRect(13, 20, rect) &&
      !gp.pointInPaintRect(10, 27, rect) &&
      game.includes("if (!inCore(spot.cx, spot.cz)) continue;") &&
      game.includes("if (!inCore((x0 + x1) / 2, (z0 + z1) / 2)) continue;") &&
      game.includes("polygonOffsetUnits: -40") &&
      game.includes("polygonOffsetUnits: -24") &&
      game.includes("offZebra(x, z, MANHOLE_RADIUS + 0.1)") &&
      game.includes("off += 0.625"));
  }
  check("detail crowd: single instanced path kept, accessories are parts not people",
    game.includes("pedAccessories") &&
    game.includes("accessoriesFor(") &&
    !game.includes("nearPool") && !game.includes("vatMesh"));
  // Persisted opt-ins: WebGPU and mouse capture, same rule —
  // default off, saved "on" restores, only the toggle writes,
  // a WebGPU fallback never erases the preference.
  check("persistence: renderer mode remembered, fallback keeps it, switch writes it",
    app.includes("parseRendererMode(localStorage.getItem(WEBGPU_COMPOSITE_STORAGE_KEY))") &&
    app.includes("localStorage.setItem(WEBGPU_COMPOSITE_STORAGE_KEY, mode)") &&
    !game.includes("WEBGPU_COMPOSITE_STORAGE_KEY") &&
    app.includes("your choice is remembered on this browser"));
  {
    const ph = await import("../client/src/phaseH");
    check("webgpu recovery: hard failure retries widening, then waits; never frame-time drop",
      ph.webgpuRetryDelayMs(0) === 4000 &&
      ph.webgpuRetryDelayMs(1) === 12000 &&
      ph.webgpuRetryDelayMs(2) === 30000 &&
      ph.webgpuRetryDelayMs(3) === null &&
      ph.webgpuRetryDelayMs(Number.NaN) === 4000 &&
      !game.includes("dropped for frame time") &&
      game.includes("scheduleWebGpuRetry") &&
      !game.includes('say("WebGPU') &&
      !game.includes("say(webgpuState.reason") &&
      !game.includes("opt-in stays on — retrying") &&
      game.includes("lastFallbackReason") &&
      panel.includes("lastFailure"));
  }
  check("persistence: mouse capture remembered, default off, toggle writes it",
    app.includes('localStorage.getItem("rwnyc-mouse-capture") === "on"') &&
    app.includes('localStorage.setItem("rwnyc-mouse-capture", on ? "on" : "off")') &&
    game.includes('localStorage.getItem("rwnyc-mouse-capture") === "on"'));
}

// --- Segment 1 look pass (2026-12-23): general city, phone-safe --------
// Curves over existing materials/decals only: no new pass, light or
// draw; wreaths instanced down to four draws. Camera direction is
// untouched by this segment (intuitive drag, never reversed).
{
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  check("look: street sheen rises with wetness and night, bounded, NaN-safe",
    streetSheenIntensity(0, 0) > 0.12 && streetSheenIntensity(0, 0) < 0.25 &&
    streetSheenIntensity(0, 1) > streetSheenIntensity(0, 0) &&
    streetSheenIntensity(1, 1) > streetSheenIntensity(1, 0) &&
    // Calmer dark endpoints (owner watery waves at dusk/night,
    // 2026-12-24): soaked midnight env under 1, not the old 1.98.
    streetSheenIntensity(1, 1) > 0.85 && streetSheenIntensity(1, 1) <= 1.05 &&
    streetSheenIntensity(0, 1) > 0.3 && streetSheenIntensity(0, 1) < 0.45 &&
    streetSheenIntensity(1, 0) > 0.45 && streetSheenIntensity(1, 0) < 0.6 &&
    streetSheenIntensity(Number.NaN, Number.NaN) === streetSheenIntensity(0, 0) &&
    streetEnvIntensity(1, 1) === streetSheenIntensity(1, 1));
  check("look: spill and lamp pools deepen wet, vanish unlit, stay bounded",
    spillOpacityFor(0, 1) === 0 &&
    spillOpacityFor(1, 1) > spillOpacityFor(1, 0) &&
    spillOpacityFor(1, 1) <= 0.82 && spillOpacityFor(Number.NaN, 1) === 0 &&
    spillOpacityFor(0.3, 1) < 0.3 && spillOpacityFor(1, 0) < 0.6 &&
    lampPoolOpacityFor(1, 1) > lampPoolOpacityFor(1, 0) &&
    lampPoolOpacityFor(1, 1) <= 0.74 && lampPoolOpacityFor(0.3, 1) < 0.4);
  check("look: warm windows and storefronts sit above the old scales",
    windowEmissiveScale(true) >= 1.9 && windowEmissiveScale(false) >= 1.6 &&
    STOREFRONT_EMISSIVE_SCALE >= 1.8 &&
    windowEmissiveScale(true) > windowEmissiveScale(false) &&
    STOREFRONT_EMISSIVE_SCALE > windowEmissiveScale(false));
  check("look: wreaths are four instanced draws at any lamp count",
    wreathDrawCalls(0) === 0 && wreathDrawCalls(1) === 4 &&
    wreathDrawCalls(75) === 4 && wreathDrawCalls(Number.NaN) === 0 &&
    game.includes("poseSeasonWreaths()") &&
    !game.includes("seasonAttachments"));
  check("look: no new dynamic light or reflection target for the slice",
    !game.includes("new THREE.PointLight") &&
    !game.includes("new THREE.SpotLight") &&
    game.includes("spillOpacityFor(groundDarkness, groundWeather.wet)") &&
    game.includes("lampPoolOpacityFor(groundDarkness, groundWeather.wet)"));
  check("look: dry day reads too — sky, spill reach, ground glow wired",
    (() => {
      const day = atmosphereState({ elevationDeg: 22, azimuthRad: 3.6,
        weather: "clear", loadRadius: 540 });
      return day.cloudCoverage < 0.3 && day.hazeStrength < 0.3 &&
        (day.zenith & 255) > ((day.zenith >> 16) & 255) * 2 &&
        spillForShop("theatre-base").alpha >= 0.65 &&
        spillForShop("restaurant").widthM >= 6 &&
        game.includes("groundWeatherUniforms.uGroundGlow.value = groundDarkness") &&
        game.includes("uGroundGlow") &&
        game.includes("Math.max(0.55, windowGlow)");
    })());
}

// --- Segment 3 buildings + street furniture (2026-12-23) --------------
// Real points stand as capped instanced props; BIN record joins
// footprint/elevators/boilers/cooling. Phone caps below desktop,
// dedupe against tile props, no person fields selected.
{
  const registry = await import("../server/src/nycOpenData");
  const props = await import("../client/src/segment3Props");
  const nearby = readFileSync(new URL("../server/src/nearby.ts", import.meta.url), "utf8");
  const building = readFileSync(new URL("../server/src/building.ts", import.meta.url), "utf8");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const phone = props.segment3Caps(true), desk = props.segment3Caps(false);
  const pts = Array.from({ length: 30 }, (_, i) => ({ x: i * 10, z: 0 }));
  const picked = props.selectSegment3Points(pts, { x: 0, z: 0 }, 5, 520, [{ x: 0, z: 0 }], 6, 14);
  check("segment3: phone caps sit below desktop, selection nearest/capped/deduped",
    phone.hydrants < desk.hydrants && phone.busShelters < desk.busShelters &&
    phone.radiusM < desk.radiusM && picked.length === 5 &&
    picked.every((q) => Math.hypot(q.x, q.z) >= 14) &&
    picked[0]!.x === 20 &&
    props.segment3Facing(10, 20, 3) === props.segment3Facing(10, 20, 3) &&
    props.bikeLaneWidthM("I") > props.bikeLaneWidthM("III") &&
    props.bikeFacilityLabel("I").includes("protected"));
  check("segment3: registry datasets live, elevator join corrected",
    ["5zhs-2jue", "e5aq-a4j2", "52dp-yji6", "x748-37q7", "y4fw-iqfr",
      "mzxg-pwib", "gkb8-hn5i"].every((id) =>
      registry.NYC_OPEN_DATA_DATASETS.find((d) => d.id === id)?.status === "live") &&
    registry.NYC_OPEN_DATA_DATASETS.find((d) => d.id === "juyv-2jek")?.status === "rejected" &&
    !registry.nycOpenDataRoadmap().some((d) => d.segment === 3));
  check("segment3: feeds wired, building names never selected",
    ["gkb8-hn5i", "mzxg-pwib", "x748-37q7"].every((id) => nearby.includes(`"${id}"`)) &&
    nearby.includes("bus_stop_id IN") && nearby.includes("geoLinesXY") &&
    ["5zhs-2jue", "e5aq-a4j2", "52dp-yji6", "y4fw-iqfr", "x748-37q7"]
      .every((id) => building.includes(`"${id}"`)) &&
    !building.includes("applicant_first_name") && !building.includes("owner_business_name") &&
    !building.includes("license_number") &&
    building.includes("intersects(the_geom"));
  // 7th Avenue green carpet (2026-12-23): only Class I/II paint,
  // real width, broken at crossings/driveways, sparse symbols.
  {
    const lane: [number, number][] = [[0, 0], [200, 0]];
    const gaps = props.bikeCrossingGaps(lane, [
      { ax: 100, az: -30, bx: 100, bz: 30, width: 14, cls: "secondary" },
      { ax: 150, az: -8, bx: 150, bz: 8, width: 5, cls: "service" },
      { ax: 0, az: 3, bx: 200, bz: 3, width: 18, cls: "primary" },
      { ax: 60, az: -10, bx: 60, bz: 10, width: 3, cls: "footway" },
    ]);
    const pieces = props.bikePaintPieces(lane, [
      ...gaps, { x: 40, z: 0, radiusM: 3.6 }]);
    const symbols = props.bikeSymbolSpots(pieces);
    check("segment3: bike paint only Class I/II, worn pieces broken at crossings",
      props.bikeLanePainted("I") && props.bikeLanePainted("II") &&
      !props.bikeLanePainted("III") && !props.bikeLanePainted("L") &&
      !props.bikeLanePainted(null) && !props.bikeLanePainted("x") &&
      // Painted band ~1 m in world units, narrower than the lane:
      // the full-width solid band read as a pale carpet on 7th
      // Avenue even after the first narrowing (2026-12-23).
      props.bikeLaneWidthM("I") >= 1.3 && props.bikeLaneWidthM("I") <= 1.6 &&
      props.bikeLaneWidthM("II") >= 1.1 && props.bikeLaneWidthM("II") < props.bikeLaneWidthM("I") &&
      props.bikePaintSurvives(0) && props.bikePaintSurvives(0.5) &&
      !props.bikePaintSurvives(0.8) && !props.bikePaintSurvives(1) &&
      props.bikeLaneWidthM("III") === 0 && props.bikeLaneWidthM("L") === 0 &&
      gaps.length === 2 &&
      pieces.length > 10 &&
      pieces.every((q) => Math.abs(q.mx - 100) > 8 && Math.abs(q.mx - 150) > 3 &&
        Math.abs(q.mx - 40) > 3 && q.wear >= 0 && q.wear <= 1) &&
      props.bikeLaneWear(10, 20) === props.bikeLaneWear(10, 20) &&
      symbols.length >= 1 && symbols.length <= 4 &&
      game.includes("bikeLanePainted(route.facilityClass)") &&
      game.includes("bikeCrossingGaps(route.points, roadsNear)") &&
      game.includes("bikeSymbolSpots(ordered.map") &&
      game.includes("bikePaintSurvives(piece.wear)") &&
      game.includes("opacity: 0.5, depthWrite: false") &&
      // Clipping while walking forward (owner, 2026-12-24):
      // sampled footprint plane, units-only bias between lane
      // paint and zebra, and a recentring cell far under the
      // live props' 400 m so the cap boundary recedes.
      props.BIKE_LANE_RECENTER_M >= 40 && props.BIKE_LANE_RECENTER_M <= 100 &&
      game.includes("BIKE_PAINT_DEPTH_UNITS") &&
      game.includes("polygonOffsetFactor: 0,") &&
      game.includes("acrossY(piece.mx, piece.mz") &&
      game.includes("rebuildBikeLanes(near ?? null)") &&
      game.includes("pos.x / BIKE_LANE_RECENTER_M") &&
      game.includes("0x4a7a68") && game.includes("0xc7a83c") &&
      !game.includes("0x2e7d4f") && !game.includes("0x9db8a4") &&
      !game.includes("0x40684c") && !game.includes("0x5c6a5c"));
  }
  check("segment3: props stand instanced, fountain drinkable, guide honest",
    game.includes("segment3Caps(phone || lowPower)") &&
    game.includes("propGeos.publicArt.solid") && game.includes("propGeos.monument.solid") &&
    game.includes("propGeos.drinkingFountain.solid") && game.includes('"fountain-drink"') &&
    game.includes("bikeLaneWidthM(route.facilityClass)") &&
    game.includes("home.record?.elevators?.active") &&
    app.includes("nearby.bikeRoutes") && app.includes("nearby.coolingTowers") &&
    !app.includes("props stand at those points in the next slice"));
}

// --- Segment 4 NPC jobs/routines/payroll/venues (2026-12-23) ------------
{
  const registry = await import("../server/src/nycOpenData");
  const work = await import("../client/src/segment4Work");
  const nearby = readFileSync(new URL("../server/src/nearby.ts", import.meta.url), "utf8");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  // FY2025 top titles probed live 2026-12-23 (aggregate only).
  const titles = [
    { title: "TEACHER", people: 56017, avgSalary: 110330 },
    { title: "TEACHER SPECIAL EDUCATION", people: 30058, avgSalary: 102432 },
    { title: "ANNUAL ED PARA", people: 28452, avgSalary: 43511 },
    { title: "POLICE OFFICER", people: 24153, avgSalary: 85299 },
    { title: "FIREFIGHTER", people: 9187, avgSalary: 94424 },
    { title: "SANITATION WORKER", people: 7263, avgSalary: 78336 },
    { title: "SCHOOL SAFETY AGENT", people: 4017, avgSalary: 52273 },
    { title: "TRAFFIC ENFORCEMENT AGENT", people: 2508, avgSalary: 50966 },
  ];
  const families = work.municipalFamilies(titles);
  const teacher = families.find((f) => f.family === "teacher");
  check("segment4: payroll families aggregate in real proportions, bands not salaries",
    families[0]?.family === "teacher" &&
    teacher?.people === 56017 + 30058 &&
    teacher?.band === "$100k–$125k band" &&
    families.find((f) => f.family === "school-support")?.band === "under $50k band" &&
    families.find((f) => f.family === "sanitation")?.uniform != null &&
    teacher?.uniform === null &&
    work.salaryBand(null) === "salary band not published" &&
    work.municipalFamilies([]).length === 0 &&
    work.pickMunicipalJob([], 0.5) === null &&
    work.pickMunicipalJob(families, 0.01)?.family === "teacher" &&
    work.municipalFamilyForTitle("SCHOOL SAFETY AGENT") === "school-safety" &&
    work.municipalFamilyForTitle("SCHOOL SECRETARY") === "clerical");
  const sanitation = work.pickMunicipalJob(
    families.filter((f) => f.family === "sanitation"), 0.5);
  const nightTour = work.pickMunicipalJob(
    families.filter((f) => f.family === "police"), 0.5, 0.9);
  check("segment4: shifts commute on their own hours, night tours wrap",
    !!sanitation && work.jobPhaseAt(sanitation, 5.5) === "commute-in" &&
    work.jobPhaseAt(sanitation, 9) === "on-shift" &&
    work.jobPhaseAt(sanitation, 14.5) === "commute-home" &&
    work.jobPhaseAt(sanitation, 20) === "off" &&
    !!nightTour && nightTour.shiftStart === 23 &&
    work.jobPhaseAt(nightTour, 2) === "on-shift" &&
    work.jobPhaseAt(nightTour, 22.5) === "commute-in" &&
    work.shiftPhaseAt(8).id === "morning" &&
    work.shiftPhaseAt(19).id === "evening" &&
    work.shiftPhaseAt(2).id === "night");
  check("segment4: venue doors staffed by the hour, closed doors empty",
    work.venueWorkPlan("theatre", 19)?.queueCount === 5 &&
    work.venueWorkPlan("theatre", 3) === null &&
    work.venueWorkPlan("cafe", 8)?.courier === true &&
    work.venueWorkPlan("cafe", 23) === null &&
    work.venueWorkPlan("school", 8)?.municipalFamily === "teacher" &&
    work.venueWorkPlan("school", 15)?.queueCount === 5 &&
    work.venueWorkPlan("school", 23) === null &&
    work.venueWorkPlan("hotel", 2)?.staffRole === "night bell desk" &&
    work.venueWorkPlan("place_of_worship", 10) === null &&
    work.venueWorkPlan("atm", 10) === null &&
    work.venueWorkPlan("restaurant", 19)?.courier === true);
  const phone = work.segment4Caps(true), desk = work.segment4Caps(false);
  check("segment4: phone caps below desktop, figures counted honestly",
    phone.sites < desk.sites && phone.figures < desk.figures &&
    phone.radiusM < desk.radiusM &&
    work.venueFigureCount(work.venueWorkPlan("theatre", 19)!) === 7);
  check("segment4: registry live, Queens Library honestly rejected",
    ["k397-673e", "43nn-pn8j", "gkd7-3vk7"].every((id) =>
      registry.NYC_OPEN_DATA_DATASETS.find((d) => d.id === id)?.status === "live" &&
      registry.NYC_OPEN_DATA_DATASETS.find((d) => d.id === id)?.segment === 4) &&
    registry.NYC_OPEN_DATA_DATASETS.find((d) => d.id === "kh3d-xhq7")?.status === "rejected" &&
    !registry.nycOpenDataRoadmap().some((d) => d.segment === 4));
  check("segment4: payroll aggregate-only wired, worklife solid and talkable",
    nearby.includes('"$limit": "24"') &&
    !nearby.includes("first_name") && !nearby.includes("last_name") &&
    game.includes("dressMunicipalPeds(data.nearby.cityAtWork.titles") &&
    game.includes("segment4Caps(phone || lowPower)") &&
    game.includes("shiftChangeWorklife") &&
    game.includes("worklife:${workSite.s.id}") &&
    game.includes("payrollFamilies.find") &&
    app.includes("fictional city job in those proportions") &&
    !app.includes("NPC jobs, routines and venues from payroll proportions next"));
}

// --- Segment 5 events/seasonal/street life (2026-12-23) -------------------
{
  const registry = await import("../server/src/nycOpenData");
  const life = await import("../client/src/segment5Life");
  const dates = await import("../client/src/sceneDate");
  const nearby = readFileSync(new URL("../server/src/nearby.ts", import.meta.url), "utf8");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const dec = { year: 2026, month: 12, day: 23, weekday: 2, hour: 15 };
  const jul = { year: 2026, month: 7, day: 18, weekday: 5, hour: 14 };
  check("segment5: permits stand only in window on the real date",
    life.permitActiveAt("2026-12-23T09:00:00", "2026-12-23T17:00:00", dec, true) &&
    !life.permitActiveAt("2026-12-23T09:00:00", "2026-12-23T17:00:00", { ...dec, hour: 23 }, true) &&
    !life.permitActiveAt("2026-12-23T09:00:00", "2026-12-23T17:00:00", dec, false) &&
    !life.permitActiveAt("2026-09-23T11:00:00", "2026-10-06T23:59:00", dec, true));
  const openRecord = {
    days: "sat,sun",
    hours: [null, null, null, null, null, ["10:00", "16:00"], ["10:00", "16:00"]] as ([string, string] | null)[],
    starts: "2025-04-05", ends: "2025-07-31",
  };
  check("segment5: Open Streets only inside approved season, day and hours",
    life.openStreetActiveAt(openRecord,
      { year: 2025, month: 7, day: 26, weekday: 5, hour: 12 }, true) &&
    !life.openStreetActiveAt(openRecord, dec, true) &&
    !life.openStreetActiveAt(openRecord,
      { year: 2025, month: 7, day: 26, weekday: 5, hour: 18 }, true) &&
    !life.openStreetActiveAt(openRecord,
      { year: 2025, month: 7, day: 28, weekday: 0, hour: 12 }, true) &&
    nearby.includes("apprenddat >= '${today}T00:00:00'") &&
    nearby.includes("latest_end"));
  check("segment5: Dining Out under live license, roadway seasonal",
    life.diningActiveAt("Sidewalk", "2030-05-29", dec) &&
    !life.diningActiveAt("Roadway", "2030-05-29", dec) &&
    life.diningActiveAt("Roadway", "2030-05-29", jul) &&
    !life.diningActiveAt("Sidewalk", "2026-01-01", dec) &&
    !life.diningActiveAt("Sidewalk", "2030-05-29", { ...dec, hour: 3 }) &&
    nearby.includes("license_status='Issued'") &&
    nearby.includes("license_expiration_date >= '${today}T00:00:00'"));
  check("segment5: anchors fill by date and hour, pools seasonal",
    life.anchorPlan("pool", "Outdoor · Intermediate", jul).people > 0 &&
    life.anchorPlan("pool", "Outdoor · Intermediate", dec).inSeason === false &&
    life.anchorPlan("pool", "Outdoor · Intermediate", dec).people === 0 &&
    life.anchorPlan("pool", "Indoor · Intermediate", dec).people > 0 &&
    life.anchorPlan("playground", null, jul).people >
      life.anchorPlan("playground", null, { ...jul, weekday: 2, hour: 10 }).people &&
    life.anchorPlan("playground", null, { ...jul, hour: 3 }).people === 0 &&
    life.anchorPlan("dog-run", null, { ...dec, hour: 8 }).dogs > 0 &&
    life.anchorPlan("dog-run", null, { ...dec, hour: 3 }).people === 0 &&
    life.anchorPlan("skatepark", null, jul).people > 0 &&
    life.outdoorPoolInSeason({ month: 12, day: 25 }) === false &&
    life.outdoorPoolInSeason({ month: 8, day: 1 }) === true);
  check("segment5: seasonal dressing reversible, no Christmas lock-in",
    dates.seasonForDate({ month: 12, day: 25 }) === "holiday" &&
    dates.seasonForDate({ month: 1, day: 20 }) === "winter" &&
    dates.seasonForDate({ month: 7, day: 4 }) === "summer" &&
    life.seasonalDressing("holiday").includes("wreaths") &&
    !life.seasonalDressing("spring").includes("wreaths") &&
    !life.seasonalDressing("summer").includes("tree-lights") &&
    life.seasonalDressing("spring").includes("flower-planters") &&
    game.includes('theme === "holiday" && lamps.length') &&
    game.includes("Flower planters at the lamps"));
  check("segment5: audiences and event crowds sized by the record",
    life.performerAudience(12.5, false) === 4 &&
    life.performerAudience(12, true) === 5 &&
    life.performerAudience(3, true) === 0 &&
    life.eventCrowd("Fifth Avenue Parade", "Parade", true) >
      life.eventCrowd("Holiday Installation", "Plaza Event", false) &&
    life.eventCrowd("Load-in", "Street Event", false) === 0);
  const phone = life.segment5Caps(true), desk = life.segment5Caps(false);
  check("segment5: phone caps below desktop",
    phone.anchors < desk.anchors && phone.figures < desk.figures &&
    phone.dining < desk.dining && phone.radiusM < desk.radiusM);
  check("segment5: registry anchors live, stale windows named",
    ["hxx3-bwgv", "8knb-zsb6", "y5rm-wagw", "j55h-3upk"].every((id) =>
      registry.NYC_OPEN_DATA_DATASETS.find((d) => d.id === id)?.status === "live" &&
      registry.NYC_OPEN_DATA_DATASETS.find((d) => d.id === id)?.segment === 5) &&
    (registry.NYC_OPEN_DATA_DATASETS.find((d) => d.id === "uiay-nctu")?.coverage ?? "")
      .includes("2025-07-31") &&
    (registry.NYC_OPEN_DATA_DATASETS.find((d) => d.id === "tg4x-b46p")?.coverage ?? "")
      .includes("2026-10-06") &&
    registry.NYC_OPEN_DATA_DATASETS.find((d) => d.id === "fudw-fgrp")?.status === "rejected");
  check("segment5: anchors, dining, film and open streets stand in world",
    game.includes("segment5Caps(phone || lowPower)") &&
    game.includes("anchorPlan(kind, site.detail, moment)") &&
    game.includes("diningActiveAt(spot.licenseType, spot.expires, moment)") &&
    game.includes("permitActiveAt(shoot.starts, shoot.ends, moment, real)") &&
    game.includes("openStreetActiveAt(open, moment, real)") &&
    game.includes("performerAudience(sceneHour, moment.weekday >= 5)") &&
    game.includes("segment5Solids") &&
    nearby.includes('anchorFeed("hxx3-bwgv"') &&
    nearby.includes('anchorFeed("j55h-3upk"') &&
    app.includes("Expired approvals do not close streets here") &&
    app.includes("outdoor pools drained out of season") &&
    !app.includes("Next, events and seasonal street life"));
}

// --- Segment 6 minute data / panel / verdict / look+feel (2026-12-23) ----
{
  const registry = await import("../server/src/nycOpenData");
  const seg6 = await import("../client/src/segment6Look");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const textures = readFileSync(new URL("../client/src/textures.ts", import.meta.url), "utf8");
  const nearby = readFileSync(new URL("../server/src/nearby.ts", import.meta.url), "utf8");
  const wetNight = seg6.streetReflectionPlan(1, 1);
  const dryDay = seg6.streetReflectionPlan(0, 0);
  // Wavy-water corrections (2026-12-24, three reports): glitter
  // stays as fine aggregate sparkle; daylight loses the night
  // pools, dusk ground darkness lags window glow, and — after
  // waves still showed at dusk and night — the dark endpoints
  // themselves cut hard (dry pool 0.05, soaked 0.38, env 0.94,
  // roughness floor 0.14) with irregular noise replacing every
  // sine term in the ground shader.
  check("segment6: dark street keeps glitter, not watery sine waves",
    wetNight.envIntensity > 0.85 && wetNight.envIntensity <= 1.05 &&
    dryDay.envIntensity < 0.3 &&
    seg6.streetReflectionPlan(0, 1).envIntensity > dryDay.envIntensity &&
    wetNight.roughnessFloor >= 0.12 && wetNight.roughnessFloor <= 0.16 &&
    seg6.streetReflectionPlan(1, 0).roughnessFloor >= 0.28 &&
    seg6.streetReflectionPlan(1, 0).poolStrength === 0 &&
    Math.abs(seg6.streetReflectionPlan(0, 1).poolStrength - 0.05) < 1e-9 &&
    Math.abs(wetNight.poolStrength - 0.38) < 1e-9 &&
    Math.abs(wetNight.streakStrength - 0.25) < 1e-9 &&
    seg6.streetReflectionPlan(Number.NaN, Number.NaN).envIntensity === dryDay.envIntensity &&
    // Dusk is a sunset, not a midnight (owner, 2026-12-24):
    // ground darkness lags window glow, so the preset and a
    // real horizon sun sit near a third dark.
    seg6.groundDarknessForElevation(24) === 0 &&
    seg6.groundDarknessForElevation(0) > 0.15 &&
    seg6.groundDarknessForElevation(0) < 0.45 &&
    seg6.groundDarknessForElevation(-8) === 1 &&
    seg6.groundDarknessForElevation(-20) === 1 &&
    seg6.groundDarknessForElevation(Number.NaN) === 0 &&
    seg6.DUSK_PRESET_GROUND_DARKNESS > 0.15 &&
    seg6.DUSK_PRESET_GROUND_DARKNESS < 0.5 &&
    seg6.streetReflectionPlan(0, seg6.DUSK_PRESET_GROUND_DARKNESS).poolStrength <
      seg6.streetReflectionPlan(0, 1).poolStrength / 2 &&
    seg6.streetReflectionPlan(1, seg6.DUSK_PRESET_GROUND_DARKNESS).poolStrength < 0.15 &&
    seg6.streetReflectionPlan(1, seg6.DUSK_PRESET_GROUND_DARKNESS).roughnessFloor > 0.22 &&
    game.includes("rwnyc-ground-weather-v7") &&
    game.includes("groundDarknessForElevation(elevation)") &&
    game.includes("DUSK_PRESET_GROUND_DARKNESS") &&
    game.includes("float gwWarm = uGroundGlow * ( 0.05 + 0.33 * uGroundWet )") &&
    game.includes("float gwRoughFloor = mix( 0.3, 0.14, uGroundGlow )") &&
    game.includes('( 0.505 + 0.03 * gwBlotch )') &&
    game.includes("gwNoise( vMapUv * 0.42") &&
    !game.includes("sin( vMapUv") &&
    game.includes('next === "dusk" ? DUSK_PRESET_GROUND_DARKNESS : 0') &&
    game.includes('["asphalt", 3, 0.26]') &&
    game.includes('["concrete", 3, 0.24]'));
  const shop = seg6.storefrontDepthPlan();
  check("segment6: storefront depth painted in existing canvases",
    shop.emissiveScale >= 1.8 && shop.envDusk > shop.envDay &&
    shop.silhouette > 0.8 && shop.glassStreak > 0.15 &&
    textures.includes("Segment 6 depth, painted in the same canvas") &&
    textures.includes("storefrontDepthPlan().envDusk") &&
    game.includes("Segment 6 lean depth, in the tile batches"));
  check("segment6: lean car detail inside existing instanced parts",
    game.includes("Segment 6 lean brightwork, inside the trim part") &&
    game.includes("Segment 6 promotes it to every tier") &&
    !game.includes("taxiTrim.box(x,") && !game.includes("profile.pillars") &&
    game.includes("envMapIntensity: 0.72"));
  const phoneRoom = seg6.interiorWarmthPlan(true, 20, 5);
  const deskRoom = seg6.interiorWarmthPlan(false, 20, 5);
  check("segment6: interior warmth capped, flush or overhead",
    phoneRoom.pendants > 0 && phoneRoom.pendants < deskRoom.pendants &&
    phoneRoom.wallPanels < deskRoom.wallPanels &&
    seg6.interiorWarmthPlan(true, 16, 2.9).pendants === 0 &&
    game.includes("interiorWarmthPlan(phone || lowPower, w, h)") &&
    game.includes("Framed panels on the back and side walls"));
  const sprint = seg6.cameraFeelPlan({ speed: 9, driving: false, enclosed: false, reduced: false });
  const drive = seg6.cameraFeelPlan({ speed: 24, driving: true, enclosed: false, reduced: false });
  const still = seg6.cameraFeelPlan({ speed: 0, driving: false, enclosed: false, reduced: false });
  check("segment6: camera feel retired neutral at every speed",
    sprint.fovAdd === 0 && sprint.lookAheadM === 0 && sprint.distanceScale === 1 &&
    drive.fovAdd === 0 && drive.lookAheadM === 0 && drive.distanceScale === 1 &&
    still.fovAdd === 0 && still.distanceScale === 1 &&
    seg6.cameraFeelPlan({ speed: 24, driving: true, enclosed: true, reduced: false }).fovAdd === 0 &&
    seg6.cameraFeelPlan({ speed: 24, driving: true, enclosed: false, reduced: true }).distanceScale === 1 &&
    game.includes("cameraFeelPlan({") && game.includes("feel.lookAheadM"));
  const now = Date.parse("2026-12-23T21:40:00Z");
  check("segment6: minute data ages honestly, stale named stale",
    seg6.minuteDataFreshness("2026-12-23T21:35:00Z", now, 15).label === "5 min ago" &&
    seg6.minuteDataFreshness("2026-12-23T21:35:00Z", now, 15).stale === false &&
    seg6.minuteDataFreshness("2026-12-23T18:40:00Z", now, 15).stale === true &&
    seg6.minuteDataFreshness(null, now, 15).label === null &&
    seg6.minuteDataFreshness("not a date", now, 15).label === null &&
    app.includes("freshNote(liveQuery.data.nearby.trafficSpeeds.asOf, 15)") &&
    app.includes("not a live occupancy feed") &&
    app.includes("street types only") &&
    !app.includes("Catalogued for later slices"));
  check("segment6: registry minute data live at segment 6, allowlist kept",
    ["erm2-nwe9", "i4gi-tjb9", "693u-uax6", "6eng-46dm", "6up2-gnw8", "ct66-47at", "aq7i-eu5q"].every((id) =>
      registry.NYC_OPEN_DATA_DATASETS.find((d) => d.id === id)?.status === "live" &&
      registry.NYC_OPEN_DATA_DATASETS.find((d) => d.id === id)?.segment === 6) &&
    nearby.includes("STREET_311.has") &&
    !nearby.includes("first_name") && !nearby.includes("last_name"));
  const verdict = seg6.hostingVerdict({
    persistentDisk: true, longTilePulls: true, externalDbRewrite: false,
  });
  check("segment6: hosting verdict keeps the real game all-in-one",
    verdict.game === "render-all-in-one" &&
    verdict.mirror.includes("static mirror") &&
    verdict.reasons.some((r) => r.includes("app.db")) &&
    seg6.hostingVerdict({ persistentDisk: false, longTilePulls: false, externalDbRewrite: true }).game === "vercel");
  check("segment6: honest gap ranges, no parity claim",
    seg6.LOOK_GAP_ESTIMATE.length >= 6 &&
    seg6.LOOK_GAP_ESTIMATE.every((g) => g.low >= 25 && g.high <= 80 && g.low < g.high && g.limiter.length > 10));
}

// --- Soft bloom / rug + fountain flicker / mobile WebGPU (2026-12-23) -----
{
  const gp = await import("../client/src/groundPaint");
  const seg3 = await import("../client/src/segment3Props");
  const ph = await import("../client/src/phaseH");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const textures = readFileSync(new URL("../client/src/textures.ts", import.meta.url), "utf8");
  const f = gp.INTERIOR_FLOOR;
  check("shell runner: own rung, no coplanar pair, clear of the mat",
    f.shellRunner > f.inlay && f.shellRunner < f.runner &&
    f.shellRunner - f.inlay >= 0.004 && f.runner - f.shellRunner >= 0.004 &&
    (gp.interiorFloorDepthBias(f.inlay) ?? 99) >
      (gp.interiorFloorDepthBias(f.shellRunner) ?? 99) &&
    (gp.interiorFloorDepthBias(f.shellRunner) ?? 99) >
      (gp.interiorFloorDepthBias(f.runner) ?? 99) &&
    game.includes("INTERIOR_FLOOR.shellRunner") &&
    game.includes("never an inner box coplanar") &&
    !game.includes("INTERIOR_FLOOR.runner - 0.012, d * 0.16") &&
    game.includes("INTERIOR_FLOOR.runner + 0.0025") &&
    game.includes("INTERIOR_FLOOR.runner + 0.0045"));
  const placed = [{ x: 0, z: 0, r: 2.7 }];
  check("fountains: one basin however many sources name it",
    seg3.fountainTooClose(placed, 1.5, 0, 2.7) &&
    seg3.fountainTooClose(placed, 0, 0, 5.2) &&
    !seg3.fountainTooClose(placed, 12, 0, 2.7) &&
    seg3.fountainTooClose(placed, Number.NaN, 0, 2.7) &&
    seg3.fountainLift(0) === 0 &&
    seg3.fountainLift(1) - seg3.fountainLift(0) >= 0.01 &&
    seg3.fountainLift(5) === 0 &&
    game.includes("fountainTooClose(fountainSpots, x, z, r)") &&
    game.includes("fountainLift(fountainSpots.length)") &&
    game.includes("if (inCore(a.cx, a.cz)) fountain(a.cx,a.cz"));
  check("painted bloom: stable WebGL spill, WebGPU grade untouched",
    textures.includes("paintEmissiveBloom(e, color, lx, ly, lw, lh)") &&
    textures.includes("paintEmissiveBloom(e, s.glow, gx, gy, gw, gh)") &&
    textures.includes("the glow is stable from first frame to") &&
    // The earned-resolution climb that made load softness
    // transient stays: sharpness is earned, bloom is painted.
    game.includes("nextEarnedPixelRatio(pixelRatio, pixelRatioCeiling)"));
  check("mobile webgpu: opt-in held after pressure, lean budgets stay",
    ph.webgpuAutoStartHeld({ phone: true, diedLastSession: true, pressureStamped: false }) &&
    ph.webgpuAutoStartHeld({ phone: true, diedLastSession: false, pressureStamped: true }) &&
    !ph.webgpuAutoStartHeld({ phone: true, diedLastSession: false, pressureStamped: false }) &&
    !ph.webgpuAutoStartHeld({ phone: false, diedLastSession: true, pressureStamped: true }) &&
    game.includes("webgpuAutoStartHeld({ phone, diedLastSession, pressureStamped })") &&
    game.includes("!(phone && webgpuState.active)") &&
    game.includes("desktopGloss && !perfFlags?.lensOff") &&
    app.includes("on a phone or tablet it is the grade only") &&
    app.includes("Auto by default"));
}


// --- 2026-12-24 performance pass (Render/Fly free CPU) ---------------------
{
  const ta = await import("../server/src/tileAnswers");
  ta.clearTileAnswers();
  const row = (tx: number, tz: number, bytes: number) => ({
    areaId: `tile:${tx},${tz}`, tx, tz,
    payload: `{"v":25,${"x".repeat(Math.max(0, bytes - 8))}}`,
    source: "osm-api", osmTimestamp: null, fetchedAt: new Date().toISOString(),
  });
  const gen = ta.tileAnswerGeneration(61, 61);
  check("tile payload cache: held, generation-fenced, dropped with the gzip answer",
    ta.cacheTilePayload(row(61, 61, 100), gen, 1000) &&
    ta.cachedTilePayload(61, 61)?.tx === 61 &&
    !ta.cacheTilePayload(row(62, 61, 100), gen + 99, 1000) &&
    ta.cachedTilePayload(62, 61) === null &&
    (ta.dropTileAnswer(61, 61), ta.cachedTilePayload(61, 61) === null) &&
    !ta.cacheTilePayload(row(61, 61, 100), gen, 1000));
  ta.clearTileAnswers();
  // LRU by bytes: touching the oldest keeps it; the untouched
  // middle tile leaves when the cap is crossed.
  ta.cacheTilePayload(row(63, 61, 400), ta.tileAnswerGeneration(63, 61), 1000);
  ta.cacheTilePayload(row(64, 61, 400), ta.tileAnswerGeneration(64, 61), 1000);
  ta.cachedTilePayload(63, 61);
  ta.cacheTilePayload(row(65, 61, 400), ta.tileAnswerGeneration(65, 61), 1000);
  check("tile payload cache: byte cap evicts least-recently-used, never the new tile",
    ta.cachedTilePayload(63, 61) !== null &&
    ta.cachedTilePayload(64, 61) === null &&
    ta.cachedTilePayload(65, 61) !== null &&
    ta.tilePayloadCacheSize().bytes <= 1000 &&
    !ta.cacheTilePayload(row(66, 61, 5000), ta.tileAnswerGeneration(66, 61), 1000));
  ta.clearTileAnswers();

  const overture = await import("../server/src/overture");
  const tiles = await overture.loadOverture();
  const placeCount = tiles
    ? Object.values(tiles).reduce((n, v) => n + v.split("\n").length, 0)
    : 0;
  check("overture pack: exact round trip, one decompression",
    tiles !== null &&
    Object.keys(tiles).length === overture.OVERTURE_TILES &&
    placeCount === overture.OVERTURE_COUNT &&
    (await overture.loadOverture()) === tiles);

  const store = await import("../client/src/tileStore");
  const now = Date.now();
  const entry = {
    key: "3,-2", tx: 3, tz: -2, v: 25,
    payload: '{"v":25,"buildings":[]}', storedAt: now - 60_000, bytes: 24,
  };
  check("device tile store: version, age and label fences",
    store.storedTileUsable(entry, 3, -2, 25, now) &&
    // Floor-to-current answers as revalidating scenery (the
    // fetch mode decides); below the floor or newer than the
    // session never answers.
    store.storedTileUsable(entry, 3, -2, 28, now) &&
    !store.storedTileUsable(entry, 3, -2, 24, now) &&
    !store.storedTileUsable({ ...entry, v: 24, payload: '{"v":24,"buildings":[]}' }, 3, -2, 28, now) &&
    !store.storedTileUsable(entry, 4, -2, 25, now) &&
    !store.storedTileUsable({ ...entry, storedAt: now - store.TILE_STORE_TTL_MS - 1 }, 3, -2, 25, now) &&
    !store.storedTileUsable({ ...entry, payload: '{"v":24}' }, 3, -2, 25, now) &&
    !store.storedTileUsable(null, 3, -2, 25, now) &&
    !store.storedTileUsable(entry, 3, -2, undefined, now));
  check("device tile store: evictions oldest first, keeper survives",
    JSON.stringify(store.tileStoreEvictions([
      { key: "a", storedAt: 1, bytes: 600 },
      { key: "b", storedAt: 2, bytes: 600 },
      { key: "keep", storedAt: 0, bytes: 600 },
    ], "keep", 1000)) === JSON.stringify(["a", "b"]) &&
    store.tileStoreEvictions([{ key: "a", storedAt: 1, bytes: 10 }], "a", 1000).length === 0);

  const dirtyTile = {
    v: 25, areaId: "tile:0,0", tx: 0, tz: 0, label: "x",
    center: { lat: 0, lon: 0 }, spawn: { x: 0, z: 0 },
    bounds: { minX: 0, maxX: 600, minZ: 0, maxZ: 600 },
    buildings: [{ id: 1, height: 10, pts: [0, 0, 10, 0, 10, 10, 0, 10], holes: [] }],
    roads: [], places: [], props: [], areas: [],
  } as unknown as WorldData;
  check("sanitize: one verdict per parsed tile, reused by identity",
    sanitizeTileData(dirtyTile) === sanitizeTileData(dirtyTile) &&
    sanitizeTileData(sanitizeTileData(dirtyTile)) === sanitizeTileData(dirtyTile));

  // Global feeds are pulled once for every cell: stub the wire,
  // ask two neighbourhoods, and count dataset pulls.
  const nearby = await import("../server/src/nearby");
  const pulls = new Map<string, number>();
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: unknown) => {
    const url = String(input);
    const id = /\/resource\/([a-z0-9-]+)\.json/.exec(url)?.[1] ?? url;
    pulls.set(id, (pulls.get(id) ?? 0) + 1);
    return { ok: true, json: async () => [] };
  }) as typeof fetch;
  try {
    await nearby.getNearbyFeeds(0, 0, "2026-12-24", (n) => `2026-12-${24 - n}`);
    await nearby.getNearbyFeeds(6000, -6000, "2026-12-24", (n) => `2026-12-${24 - n}`);
  } finally {
    globalThis.fetch = realFetch;
  }
  check("nearby: global feeds shared across cells, local feeds stay local",
    pulls.get("i4gi-tjb9") === 1 && // DOT speeds, 5,000 rows
    pulls.get("6up2-gnw8") === 1 && // counter sensors
    pulls.get("5uug-f49n") === 1 && // harbor
    pulls.get("6eng-46dm") === 1 && // ferry ridership
    pulls.get("aq7i-eu5q") === 1 && // FloodNet
    pulls.get("xnfm-u3k5") === 1 && // resurfacing
    pulls.get("2xir-kwzz") === 1 && // beach
    pulls.get("wg9x-4ke6") === 1 && // school locations
    pulls.get("p937-wjvj") === 2); // rat inspections are the cell's own

  const buses = await import("../client/src/buses");
  const transit = await import("../client/src/transit");
  check("transit decode: whole network, raw tuples released",
    buses.BUS_ROUTES.length === 345 &&
    buses.BUS_ROUTES.reduce((n, r) =>
      n + r.directions.reduce((m, d) => m + d.stops.length, 0), 0) === 22194 &&
    transit.SUBWAY_LINES.length === 29 &&
    Object.keys(transit.SUBWAY_STATIONS).length === 496);
}


// --- 2026-12-24 Fred, home, floating signs, camera gather -----------
{
  const home = await import("../client/src/playerHome");
  check("the character is Fred until renamed, and a name is cleaned, never trusted",
    home.sanitizePlayerName(undefined) === "Fred" &&
    home.sanitizePlayerName("  ") === "Fred" &&
    home.sanitizePlayerName("  Ada   Lovelace ") === "Ada Lovelace" &&
    home.sanitizePlayerName("<b>Fred</b>") === "b Fred /b" &&
    home.sanitizePlayerName("x".repeat(40)).length === 24 &&
    home.possessiveName("Fred") === "Fred's" &&
    home.possessiveName("James") === "James'");
  let fridge: Record<string, number> = {};
  fridge = home.fridgeStore(fridge, "hot-dog") ?? fridge;
  fridge = home.fridgeStore(fridge, "hot-dog") ?? fridge;
  fridge = home.fridgeStore(fridge, "coffee") ?? fridge;
  check("the fridge really holds things, counts them, and gives them back",
    home.fridgeCount(fridge) === 3 && fridge["hot-dog"] === 2 &&
    home.fridgeTake(fridge, "pizza") === null &&
    home.fridgeCount(home.fridgeTake(fridge, "coffee") ?? {}) === 2);
  let full: Record<string, number> = {};
  for (let i = 0; i < home.FRIDGE_CAPACITY; i++) full = home.fridgeStore(full, "soda") ?? full;
  check("a full fridge refuses honestly and cleaning repairs any save",
    home.fridgeStore(full, "soda") === null &&
    home.fridgeCount(home.cleanFridge({ soda: 99, junk: -2, coffee: 1.5 })) === 24 &&
    home.fridgeCount(home.cleanFridge("nope")) === 0);
  const cand = (id: number, dist: number, explicit = false, named = false) =>
    ({ id, dist, height: 30, area: 600, explicit, named });
  check("home is the near residential building, and a saved home never moves",
    home.choosePlayerHome([cand(1, 80), cand(2, 160, true)], undefined) === 2 &&
    home.choosePlayerHome([cand(1, 80), cand(2, 160, true)], 1) === 1 &&
    home.choosePlayerHome([cand(3, 900, true)], undefined) === null &&
    home.choosePlayerHome([{ id: 4, dist: 40, height: 4, area: 600, explicit: true, named: false }], undefined) === null);
  check("his unit is a real floor of the building, clamped to it",
    home.playerHomeUnit(12).floor === 4 && home.playerHomeUnit(2).floor === 2 &&
    home.playerHomeUnit(1).floor === 1 && home.playerHomeUnit(12).index === 0);
  // 2026-12-25 playtest batch, wiring checks: rest recharges
  // without moving the date, the marker defaults on but subtle
  // and hides in flight, home is a portal, the fridge stands in
  // the kitchen run, and no NPC state glides without legs.
  {
    const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
    const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
    const composite = readFileSync(new URL("../client/src/webgpuComposite.ts", import.meta.url), "utf8");
    const foot = readFileSync(new URL("../client/src/footwork.ts", import.meta.url), "utf8");
    check("rest recharges on the same day and clock, staged not teleported",
      !game.includes("sleepWake") && !game.includes("onSleep") &&
      game.includes("same day, same clock") && game.includes("fromU") &&
      game.includes("sitU") && !app.includes("onSleep"));
    check("marker defaults on, softer than address pills, hidden flying",
      game.includes("marker: next.marker !== false") &&
      game.includes("rgba(10,12,22,0.34)") && game.includes("markerRingTexture") &&
      game.includes("freeFlyState && !freeFlyState.grounded"));
    check("home portal from Go, door and lobby; fridge inside the kitchen",
      game.includes("goHome: () =>") && app.includes("gameRef.current?.goHome()") &&
      game.includes("direct && home.players") &&
      game.includes("fridgeZ = z + len / 2 - 0.46") &&
      game.includes("Leave · back to the street"));
    check("interior walls/ceiling carry no concrete formwork lines; Go home only in pause",
      game.includes("batch.build(shared.interiorSolid") &&
      game.includes("0xe6e0d2); // a pale ceiling") &&
      (app.match(/goHome\(\)/g) ?? []).length === 1);
    check("run is a touch faster, walk unchanged",
      foot.includes("RUN_SPEED = 9.3") && foot.includes("WALK_SPEED = 4.3"));
    check("camera release has no bounce: lead and FOV settle with the feet",
      game.includes("Math.min(1, sp / WALK_SPEED)") &&
      game.includes("driving ? 5.5 : 14"));
    check("WebGPU bloom smears instead of stamping echoes",
      composite.includes("outerR") && composite.includes("1.0 / 12.0") &&
      composite.includes("mix(0.56, 0.38, dusk)"));
    check("knocked-off riders and reacting bodies keep their legs",
      game.includes("animatePersonWalk(e.g, e.t * 11.5, 1)") &&
      game.includes("gaitLegs()") && game.includes("actualSpeed * 4.3"));
    check("boxes kick over, umbrella folds, swings and slide register",
      game.includes("box.kick = {") && game.includes("Folded, like a sword") &&
      game.includes("playEquipment.swings.push") &&
      game.includes('actions.unshift(...rides.map') &&
      game.includes("nearPlayEquipment"));
    check("performers spaced and stable, seated heights kept, bar settled",
      game.includes("stages.some((o) => Math.hypot(o.x - cand.x, o.z - cand.z) < 30)") &&
      game.includes("userData.seatY") && game.includes("settledRoom") &&
      !game.includes("${tileInstalls}:${tileUnloads}`;\n    // Cats"));
    check("trash bags pick up and throw like everything else",
      game.includes('"trash-bag": { label: "trash bag"') &&
      game.includes("found.bag.taken = true") &&
      game.includes("takenTrashBags"));
    check("sanitation worker can be hit off the back step",
      game.includes("knocking a sanitation worker off his truck") &&
      game.includes("scene.attach(crew)"));
    check("pizza rat drags the slice from its teeth, crust trailing",
      game.includes("slice.position.set(0.24, 0.01, 0.12)"));
    check("cars burst curb trash bags instead of clipping them",
      game.includes("b.burst = true") && game.includes("Trash bag. It bursts"));
    check("interior bloom refuses neutral tile and tag ghosts",
      composite.includes("params.interior * 0.2") &&
      composite.includes("max(params.dayness, params.interior * 0.9)"));
    check("counter appliances recess clear of the sideboard face",
      game.includes("inward.x * 0.2") && game.includes("near-coplanar faces"));
    check("hotel and hospital rest share the staged no-date sleep",
      game.includes("Room booked") && game.includes("On the treatment bed") &&
      (game.match(/startSleep\(bed/g) ?? []).length >= 3);
    check("hotel bed is in a private room, corridor crowd kept out",
      game.includes("205 · YOUR ROOM") && game.includes("privateRect") &&
      game.includes("your room, door ajar"));
    check("utility paint is weathered, short and rare",
      game.includes("0.04, 0.01, 0.62, C(paint)"));
    check("water tower tank is solid to flight",
      game.includes("colliders.push({ x, z, r: 1.95, y: deck, h: 4.95 })"));
    check("swimming is prone freestyle, treading when still",
      game.includes("prone freestyle when moving") &&
      game.includes("player.root.rotation.set(-0.08 + swimK * 1.4"));
    check("bike lane paint only on a real street carriageway",
      game.includes("Lane paint belongs on a street") &&
      game.includes("c.dist > seg.width / 2 - 0.2"));
    check("umbrella grip sits in the palm, fingers curled",
      game.includes("heldMesh.position.set(0.05, -0.49, 0.03)") &&
      game.includes("fingers curl around it"));
    check("subway exit signs hang clear of the header beam",
      game.includes("exitSign.position.set(0, topY + 2.35, -56.2)") &&
      game.includes("streetSign.position.set(0, M + 2.7, -40)"));
  }

  const { stepFootVelocity } = await import("../client/src/footwork");
  const start = stepFootVelocity({ x: 0, z: 0 }, { x: 0, z: 3 }, 1 / 60);
  check("a move start gathers instead of stepping to full speed",
    start.z > 0 && start.z < 1.2);
  let v = { x: 0, z: 3 };
  for (let i = 0; i < 90; i++) v = stepFootVelocity(v, { x: 0, z: 0 }, 1 / 60);
  check("a stop settles to exact rest, no creep", v.x === 0 && v.z === 0);
  const turn = stepFootVelocity({ x: 0, z: 3 }, { x: 3, z: 0 }, 1 / 60);
  check("a direction change swings through an arc, never snaps sideways",
    turn.z > 2 && turn.x > 0 && turn.x < 1.2);
  const coarse = stepFootVelocity({ x: 0, z: 0 }, { x: 0, z: 3 }, 1 / 20);
  let fine = { x: 0, z: 0 };
  for (let i = 0; i < 3; i++) fine = stepFootVelocity(fine, { x: 0, z: 3 }, 1 / 60);
  check("gather is frame-rate independent", Math.abs(coarse.z - fine.z) < 0.05);

  const { mountWallSupported } = await import("../client/src/fronts");
  const wall = [{ pts: [[-10, 0], [10, 0], [10, 12], [-10, 12]] as [number, number][], height: 40 }];
  const mount = { x: 0, z: 0, dx: 1, dz: 0, nx: 0, nz: -1, width: 8, y: 15, height: 6 };
  check("a sign on a real drawn wall is supported",
    mountWallSupported(wall, mount) === true);
  check("a sign on a hidden outline floats, and is refused",
    mountWallSupported([{ ...wall[0]!, hidden: true }], mount) === false);
  check("a sign above a capped podium floats, and is refused",
    mountWallSupported([{ ...wall[0]!, height: 6 }], mount) === false);
  check("a sign below an elevated part floats, and is refused",
    mountWallSupported([{ ...wall[0]!, minHeight: 24 }], mount) === false);
  check("a party wall drawn by the neighbour still carries the sign",
    mountWallSupported([
      { pts: [[-10, 0], [0, 0], [0, 12], [-10, 12]] as [number, number][], height: 40 },
      { pts: [[0, 0], [10, 0], [10, 12], [0, 12]] as [number, number][], height: 40 },
    ], mount) === true);
  check("a sign wider than its wall overhangs, and is refused",
    mountWallSupported(wall, { ...mount, width: 30 }) === false);

  const { coerceProgress } = await import("../server/src/guards");
  const repaired = coerceProgress({
    name: "  <Ada>  ", marker: "yes", fridge: { soda: 99, bad: -1 },
    homeBuildingId: 12345.6,
  }) as Record<string, unknown>;
  check("a save repairs name, marker, fridge and home id",
    repaired.name === "Ada" && !("marker" in repaired) &&
    (repaired.fridge as Record<string, number>).soda === 24 &&
    !("homeBuildingId" in repaired));
  const kept = coerceProgress({ name: "Fred", marker: false, fridge: { coffee: 2 }, homeBuildingId: 777 }) as Record<string, unknown>;
  check("a good save keeps identity, fridge and home exactly",
    kept.name === "Fred" && kept.marker === false &&
    (kept.fridge as Record<string, number>).coffee === 2 && kept.homeBuildingId === 777);
}

// --- 2026-12-25 retest-fix batch ---------------------------------------
{
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  check("retest: canopy discs registered and solid",
    game.includes("segment5Canopies.push") && game.includes("seasonCanopies.push") &&
    game.includes("allCanopies()") && game.includes("head bonk") &&
    game.includes("landed on the canopy"));
  check("retest: trash bags physical vs cars and kickable",
    game.includes("curbBag") && game.includes("Kicked the trash bag over") &&
    game.includes("tile.parked.some") && game.includes("pushOutOfCircles(x, z"));
  check("retest: swim phase integrated, legs smoothed, water flows",
    game.includes("swimPhase += dt") && game.includes("walkSmooth") &&
    game.includes("riverTex.offset.set") &&
    !game.includes("gameplayTime * (2.6 + swimK"));
  check("retest: exit light clear of sign, hotel door slides",
    game.includes("[0.3, 0.52, 0.74, 0.92]") &&
    game.includes("hotelDoor") && game.includes("door.slider.position.z"));
  check("retest: sanitation truck never teleports or respawns crew",
    game.includes("truckNear") && game.includes("crewOff = true") &&
    game.includes("${st?.collecting ?? false}`;"));
  check("retest: home first, no public-record line, season snaps",
    game.includes("actions.unshift(homeAction)") &&
    game.includes("landingUpArmed"));
}
// Trevor campus side from address/geography, pizza slice flat,
// Weather picker (2026-12-25 late reports).
{
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  check("campus side derives from address, never x > 600",
    game.includes("const eastCampus = addrSide ?? place.x > 1900;") &&
    !game.includes("const eastCampus = place.x > 600;"));
  check("pizza slice is a flat extruded triangle, tip to rat",
    game.includes("new THREE.ExtrudeGeometry(tri") &&
    game.includes("cheese.rotation.x = Math.PI / 2; // shape plane lies flat, tip +z") &&
    !game.includes("ConeGeometry(0.17, 0.42, 3)"));
  check("weather modes live/clear/cloudy/rain/storm/snow/fog persist",
    game.includes('export type WeatherMode = "live" | "clear" | "cloudy" | "rain" | "storm" | "snow" | "fog";') &&
    game.includes('localStorage.setItem("rw-weather-mode", next)') &&
    app.includes('title="Weather"') && app.includes("setWeatherMode(mode)"));
  check("fixed rain falls, fixed snow covers, clear restores",
    game.includes('if (weatherMode === "rain" || weatherMode === "storm")') &&
    game.includes('if (weatherMode === "snow")') &&
    game.includes('if (weatherMode !== "live")\n      return { theme, groundSnow: false, falling: null };'));
}

// 2026-12-25 full retest fix build.
{
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const tex = readFileSync(new URL("../client/src/textures.ts", import.meta.url), "utf8");
  check("playground ride owns body: no gravity/collision/damage",
    game.includes("if (playgroundRide) vy = 0; // the ride owns height") &&
    game.includes("!roofRide && !playgroundRide) collideGameplay()") &&
    game.includes("ride.phase += dt * 1.55") &&
    game.includes("safeLanding();\n        }\n        return true;"));
  check("mapped playground equipment not doubled or suppressed",
    game.includes("const mappedHere =") &&
    !game.includes("Math.hypot(o.x - q.x, o.z - q.z) < 14"));
  check("thrown things hit transit buses, roof and sign panels",
    game.includes("buses.some((b) => hitCar({") &&
    game.includes("c.bus ? 3.45") &&
    game.includes("base: 2.04") &&
    game.includes("segment5Solids.some((d) => hitRect(d, d.y + (d.base ?? 0), d.y + d.top))"));
  check("swim prone face-down, tread upright",
    game.includes("player.root.rotation.set(-0.08 + swimK * 1.4, facing, roll") &&
    !game.includes("-(0.5 + swimK * 0.82)"));
  check("held umbrella flipped to handle grip",
    game.includes('heldMesh.rotation.z = progress.heldItem === "umbrella" ? Math.PI : 0'));
  check("pizza rat drags slice from teeth",
    game.includes("slice.position.set(0.24, 0.01, 0.12); slice.rotation.y = -0.35;"));
  check("ring peak halved, wallpaper stripe gone entirely",
    tex.includes('grad.addColorStop(0.76, "rgba(255,255,255,0.42)")') &&
    !tex.includes("g.globalAlpha = 0.02; g.fillRect(x, 0, 12, 512)"));
  check("hotel sliding door opens for sleep staging, bed rests on mattress",
    game.includes("Math.hypot(s.u - door.x, s.v - door.z) < 1.9 || !!sleepState") &&
    game.includes("(st.bedY + 0.055) * lie"));
  check("theatre first seat columns solid, aisles open",
    game.includes("solidRect(-2.625,z,2.1,0.55);solidRect(2.625,z,2.1,0.55)"));
  check("dining canopy vetoed by post in cone",
    game.includes("const postInCone =") && game.includes("!postInCone"));
  check("counter flicker class: strips proud, appliances never clamp into overlap",
    game.includes("z+0.63,0.06,0.92,0.04") &&
    game.includes("if (Math.abs(au - au0) > 0.05 || Math.abs(av - av0) > 0.05) return;"));
  check("fly landing cancels on Space only, never UP",
    game.includes("const spaceUp = keys.has(\"Space\");") &&
    game.includes("s.landing && spaceUp && s.landingUpArmed") &&
    !game.includes("Space or UP press"));
  check("teleport fetch bounded, search shows elapsed, defer newest wins",
    game.includes("new Promise<null>((r) => setTimeout(() => r(null), 25_000))") &&
    app.includes("Looking… ${searchSecs}s") &&
    game.includes("if (pendingInterior) window.clearTimeout(pendingInterior);"));
  check("sanitation follows scene weekday, truck window in guide",
    game.includes("const today = (sceneMoment().weekday + 1) % 7;") &&
    app.includes("truck works the block 5–11am on collection day"));
  check("knocked-off riders stay attackable",
    game.includes("const ejectedHit = ejected") &&
    game.includes("assaulting a knocked-off rider"));
  check("reset and go home gated while wanted",
    app.includes("Reset everything — not while you're wanted") &&
    app.includes("Not while you're wanted — lose the heat first") &&
    game.includes('say("Not while you\'re wanted — lose the heat first, then home will answer."'));
}
// 2026-12-26 retest fix build.
{
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const tex = readFileSync(new URL("../client/src/textures.ts", import.meta.url), "utf8");
  const { steeringRadius, steeringYawRate, steerSmoothingRate } =
    await import("../client/src/steering");
  // Cars and buses keep their shipped geometry exactly.
  check("car steering unchanged by two-wheeler tuning",
    Math.abs(Math.abs(steeringYawRate("car", 5, 1)) -
      (5 / 2.75) * Math.tan(0.58 / (1 + 5 * 0.078))) < 1e-9 &&
    Math.abs(Math.abs(steeringYawRate("bus", 5, 1)) -
      (5 / 6.1) * Math.tan(0.46 / (1 + 5 * 0.11))) < 1e-9);
  // Two-wheelers: calmer than the old 2.28 rad/s at 5 m/s, radius
  // grows with speed, nimble at low speed, gentle at street speed.
  check("two-wheeler turning calm, tight, speed-sensitive",
    Math.abs(steeringYawRate("scooter", 5, 1)) < 1.15 &&
    Math.abs(steeringYawRate("motorcycle", 10, 1)) < 1.25 &&
    Math.abs(steeringYawRate("bicycle", 3, 1)) < 1.1 &&
    steeringRadius("bicycle", 3) < steeringRadius("car", 3) &&
    steeringRadius("scooter", 10) > steeringRadius("scooter", 5) &&
    steeringRadius("motorcycle", 20) > steeringRadius("motorcycle", 10) &&
    steeringRadius("motorcycle", 20) > 12 &&
    steerSmoothingRate("scooter", 1, 0) < steerSmoothingRate("car", 1, 0) &&
    steerSmoothingRate("scooter", 0, 1) > steerSmoothingRate("scooter", 1, 0) &&
    game.includes("steeringYawRate(steerKind, vf, steer, pull)"));
  check("ceiling/wall striping: no grain map on merged interiors, faint speckle",
    !/interiorSolid: new THREE\.MeshStandardMaterial\(\{\s*map:/.test(game) &&
    tex.includes("speckle(g, rand, 256, 256, 700, 0.018, 2.2)") &&
    tex.includes("speckle(g, rand, 512, 512, 250, 0.018, 2.4)"));
  check("two mapped slides, both rideable, neither through a pole",
    game.includes("[[cz - 5, 0xf2b705], [cz - 1.6, 0x2e8f86]]") &&
    game.includes("playEquipment.slides.push({ x: cx + 2.2, z: sz, rot: Math.PI / 2 })"));
  check("swing seat solid walking, rider seated on the arc",
    game.includes("pushRect(sx, sz, q.rot, 0.34, 0.2)") &&
    game.includes("pos.y = 0.46 + (1 - Math.cos(a)) * 1.85") &&
    game.includes("pos.y = Math.max(0.1, ride.y0 - along * ride.drop)"));
  check("permit sign panel stops thrown things, segment-5 panel full width",
    game.includes("eventColliders.some((c) =>") &&
    game.includes("base:1.55,top:2.85") &&
    game.includes("segment5Solid(x, z, rot, 2.1, 0.08, 2.55, y, 1.45)") &&
    game.includes("pos.y + headroomM(crouchBlend) <= (d.base ?? 0) + 0.05"));
  check("swim depth at surface prone, head/shoulders out treading",
    game.includes("player.root.position.y += -0.3 + swimK * 1.2") &&
    game.includes("eggbeater"));
  check("small animals scatter from vehicles, never clip",
    game.includes("const animalThreat =") &&
    game.includes("const animalDart =") &&
    game.includes("Pizza rat darts clear, slice and all") &&
    game.includes("Pigeons burst up off the hood line") &&
    game.includes("for (const r of rats) {\n      if (r.station"));
  check("pizza rat: nearest night street rat carries the slice",
    game.includes("const pizzaIndex = night && candidates.length") &&
    game.includes("q.dist < (candidates[best]?.dist ?? Infinity)") &&
    game.includes("const cap = (night ? (phone || lowPower ? 9 : 12) : 2) + (trashBags.length ? 4 : 0)") &&
    game.includes("Math.round(pos.x / 140)") &&
    game.includes("slice.position.set(0.24, 0.01, 0.12); slice.rotation.y = -0.35;"));
  const { defaultHoursState } = await import("../client/src/openingHours");
  const at = (hour: number, weekday = 2) =>
    ({ hour, weekday, month: 12, day: 23, holiday: false });
  check("school and sibling venue defaults close at night, open in hours",
    defaultHoursState("school", at(22.23)).state === "closed" &&
    defaultHoursState("school", at(15.5)).state === "open" &&
    defaultHoursState("school", at(12, 5)).state === "closed" &&
    defaultHoursState("kindergarten", at(22.23)).state === "closed" &&
    defaultHoursState("college", at(22.23)).state === "closed" &&
    defaultHoursState("university", at(12)).state === "open" &&
    defaultHoursState("museum", at(22)).state === "closed" &&
    defaultHoursState("library", at(22)).state === "closed" &&
    defaultHoursState("theatre", at(20)).state === "open" &&
    defaultHoursState("theatre", at(23.5)).state === "closed" &&
    defaultHoursState("office", at(22)).state === "closed" &&
    defaultHoursState("townhall", at(22)).state === "closed" &&
    defaultHoursState("mall", at(21.5)).state === "closed" &&
    defaultHoursState("retail", at(20.5)).state === "closed" &&
    defaultHoursState("stadium", at(23.5)).state === "closed" &&
    defaultHoursState("sports_centre", at(23.5)).state === "closed" &&
    defaultHoursState("warehouse", at(22.5)).state === "closed" &&
    defaultHoursState("train_station", at(3)).state === "open" &&
    defaultHoursState("observatory", at(23)).state === "open" &&
    defaultHoursState("observatory", at(3)).state === "closed" &&
    defaultHoursState("hospital", at(3)).state === "open" &&
    defaultHoursState("hotel", at(3)).state === "open");
  check("special, office and landmark doors gate entry on hours",
    game.includes("const specialBuildingPlace =") &&
    game.includes("const hours = openingState(place);\n    if (hours.state === \"closed\" && !force)") &&
    game.includes("special-breakin:${special.b.id}") &&
    game.includes("const hours = officeHours(found.b.name") &&
    game.includes("office-breakin:${office.b.id}") &&
    game.includes("const landmarkHours =") &&
    game.includes("interior-breakin:${door.d.id}") &&
    game.includes("if (closed && !force)") &&
    game.includes("buildShopInterior(place, found.x, found.z, found.nx, found.nz,\n      false, hours.state === \"closed\")"));
  check("closed interiors stay dark and empty upstairs and in the kitchen",
    game.includes("if (!parent.closed) obstacles.push(...interiorPeople(g, [\"hotel\",\"hostel\"]") &&
    game.includes("closed: parent.closed") &&
    game.includes("if (!parent.closed) obstacles.push(...interiorPeople(g,\n      [[-2.6, -d / 2 + 2.6, Math.PI]") &&
    game.includes("if (!closed) obstacles.push(...interiorPeople(g, door.kind === \"msg\""));
  check("thrown things answer every NPC family, encampment included",
    game.includes("Venue staff, queues, couriers and service workers: melee") &&
    game.includes("const segment5 = [...segment5People, ...segment5Audience].find") &&
    game.includes("for (const crowd of [fairPeople, eventPeople])") &&
    game.includes("const softee = (iceCreamTruck?.customers ?? []).find") &&
    game.includes("knocking a sanitation worker off his truck") &&
    game.includes("const runDog = segment5Dogs.find") &&
    game.includes("const rat = rats.find") &&
    game.includes("const animal = animals.find") &&
    game.includes("rect(-0.7, 0.7, -1.3, 1.4)") &&
    game.includes("scatterNeighborProps(n, p.vx / sp, p.vz / sp, 0.35)") &&
    game.includes("hurtNeighbor(n, def.damage, p.vx / sp, p.vz / sp, \"throwing things at a neighbor\")"));
  // 2026-12-26 01:23 retest batch.
  check("striping is gradient banding: dithered interior materials, no wallpaper stripe",
    game.includes("dithering: true,") &&
    game.includes("map: detailTexture(), dithering: true") &&
    game.includes("map: tex, roughness: 0.9, dithering: true") &&
    !tex.includes("g.globalAlpha = 0.02; g.fillRect(x, 0, 12, 512)"));
  // 2026-12-26 01:46 retest: striping everywhere in WebGL (street
  // too, every hour), pigeons jump. Grazing moire starved of
  // anisotropy, a sky PMREM reflected off indoor plaster, and a
  // big iPad pane starting at ratio ~0.98 with no way to earn.
  check("striping: full anisotropy on albedo and detail maps, no sky env indoors",
    tex.includes("tex.anisotropy = BUDGET_DEVICE ? 4 : 16;") &&
    !tex.includes("COMPACT_DEVICE ? 4 : 8") &&
    game.includes("aoMapIntensity: 0.6, envMapIntensity: 0,") &&
    !/interiorSolid: new THREE\.MeshStandardMaterial\(\{[^}]*envMap:/.test(game));
  check("striping: strong compact ceiling larger, baseline ceiling unmoved",
    compactBackingCeiling({ hardwareConcurrency: 10, leanReduced: false }) ===
      STRONG_COMPACT_BACKING_PIXEL_CEILING &&
    compactBackingCeiling({ hardwareConcurrency: 8, leanReduced: false }) ===
      STRONG_COMPACT_BACKING_PIXEL_CEILING &&
    compactBackingCeiling({ hardwareConcurrency: 6, leanReduced: false }) ===
      COMPACT_BACKING_PIXEL_CEILING &&
    compactBackingCeiling({ hardwareConcurrency: 10, leanReduced: true }) ===
      COMPACT_BACKING_PIXEL_CEILING &&
    compactBackingCeiling({ hardwareConcurrency: null, leanReduced: false }) ===
      COMPACT_BACKING_PIXEL_CEILING &&
    earnedPixelRatioCeiling({ start: 1.2, area: 1297 * 837,
      devicePixelRatio: 2, eligible: true,
      backingCeiling: STRONG_COMPACT_BACKING_PIXEL_CEILING }) >= 1.19);
  // 2026-12-26: ring invisible until first move — groundY stayed
  // 0 (ring buried under the sidewalk) because the surface solve
  // lived in the movement branch. Spawn solves it, idle standing
  // re-solves it, so entry/teleport show the ring before moving.
  // 2026-12-26 art direction: settled sharpness PLUS the soft
  // distant-building bloom he liked pre-settle, from entry.
  // Distance mip bias on building skins only, near detail clear.
  check("distant softness: building skins soften by distance, near stays clear",
    tex.includes("export function withDistantSoftness") &&
    tex.includes("0.55 * smoothstep( 60.0, 280.0, vFogDepth )") &&
    tex.includes("texture2D( map, vMapUv, rwSoftBiasMap )") &&
    tex.includes("texture2D( emissiveMap, vEmissiveMapUv, rwSoftBiasEmissive )") &&
    tex.includes("withDistantSoftness(withSurfaceDetail(new THREE.MeshStandardMaterial({\n    map: facadeTex,") &&
    game.includes("massing: withDistantSoftness("));
  check("ring visible at spawn: ground solved before first move",
    game.includes("groundY = spawnYAt(pos.x, pos.z);") &&
    game.includes("const idleSurface = validSurface(pos.x, pos.z, groundY);") &&
    game.includes("pos.x === prevX && pos.z === prevZ")); 
  check("bed legs/ankles clear the mattress both beds",
    game.includes("(st.bedY + 0.055) * lie") &&
    game.includes("thigh - 0.07 * lie") &&
    game.includes("knee + 0.02 * lie"));
  check("swing rider and seat share one phase, same side of the arc",
    game.includes("const reach = -Math.sin(a) * 1.85;") &&
    !game.includes("const reach = Math.sin(a) * 1.85;"));
  check("slide exit lands clear of the chute end",
    game.includes("const along = u * u * 3.85;") &&
    game.includes("pos.x += Math.sin(ride.rot) * 1.15;"));
  check("rats commit to one dart, contact push cannot flip sides",
    game.includes("One committed dart per scare") &&
    game.includes("r.fleeT = 0.9;") &&
    game.includes("const push = (clear - threat.dist) * (threat.vehicle ? 0.75 : 1);") &&
    !game.includes("r.x += fz * side * clear * 0.55;"));
  check("pigeon scatter reverted to the old quick burst, squirrel and rat speeds down",
    game.includes("Math.min(d,12*dt)") &&
    game.includes("Math.sin(flown*Math.PI)*4.2+0.25") &&
    game.includes("a.flyT=2.4;") &&
    !game.includes("Math.pow(flown,0.55)") &&
    game.includes('a.kind==="squirrel"?(scared?5.6:2.8)') &&
    game.includes("scared ? 4.8 + Math.min(1.6, (threat?.speed ?? 0) * 0.06) : 1.9"));
  check("Dusk preset and manual 6:42 agree: kind defaults in every mode",
    !game.includes('if (timeMode === "day" || timeMode === "dusk") {\n      return { state: "open"') &&
    game.includes("Missing data keeps the kind's realistic defaults in EVERY") &&
    defaultHoursState("school", at(18.7)).state === "closed" &&
    defaultHoursState("school", at(18.63)).state === "closed" &&
    defaultHoursState("school", at(15.5)).state === "open" &&
    defaultHoursState("museum", at(18.7)).state === "closed" &&
    defaultHoursState("library", at(18.7)).state === "closed" &&
    defaultHoursState("office", at(18.7)).state === "closed" &&
    defaultHoursState("theatre", at(18.7)).state === "open" &&
    defaultHoursState("restaurant", at(18.7)).state === "open");
  check("court ball shootable during forced entry, services still gated",
    game.indexOf("if (currentCourt()) return gardenShot") <
      game.indexOf("if (s.kitchen || s.closed) return chaosActions(s);") &&
    game.includes("A ball on a court is shootable however you got in"));
  check("teleport cancels the playground ride, arrival actually moves",
    game.includes("playgroundRide = null; sleepState = null; actAnim = null;") &&
    game.includes("teleporting to\n    // Pinky off the swing reported arrival"));
}

{
  // 2026-12-26 phone reload route: Times Square -> Royal Seafood
  // (Chinatown), deterministic, three reloads in a row. Root cause
  // demonstrated by simulating the shipped streamer rules over the
  // stored tiles' real costs: near-ground exemption + 70 m
  // eviction protection let four dense tiles accumulate to 6,819
  // building-equivalents against the 2,350 lean budget (3.9x the
  // lean-reduced budget), and no governor path could shed city on
  // iOS. The hard held-city cap (phaseF.ts), indexed batches
  // (batches.ts), minimap parse gating and tile-store accounting
  // are pinned here; the owner's phone is the decisive gate.
  const pf = await import("../client/src/phaseF");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const store = readFileSync(new URL("../client/src/tileStore.ts", import.meta.url), "utf8");
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

  check("hard cap: cost and byte factors bind past the exemption",
    !pf.hardCostCapExceeded({ heldCost: 2350, incomingCost: 800, budget: 2350 }) &&
    pf.hardCostCapExceeded({ heldCost: 2350, incomingCost: 900, budget: 2350 }) &&
    !pf.hardByteCapExceeded({ heldBytes: 200 * 1048576, projectedBytes: 30 * 1048576, ceilingMB: 205 }) &&
    pf.hardByteCapExceeded({ heldBytes: 200 * 1048576, projectedBytes: 40 * 1048576, ceilingMB: 205 }));
  check("hard cap: eviction order never takes underfoot or near ground",
    JSON.stringify(pf.hardEvictionOrder([
      { key: "here", cost: 4000, distM: 0, underfoot: true },
      { key: "deck", cost: 2000, distM: 12, underfoot: false },
      { key: "near", cost: 2000, distM: 40, underfoot: false },
      { key: "far", cost: 2000, distM: 190, underfoot: false },
      { key: "bad", cost: 2000, distM: NaN, underfoot: false },
    ])) === JSON.stringify(["far", "near"]));
  check("hard cap: evicted tile rebuilds only fitting or underfoot",
    pf.budgetEvictedMayRebuild({ distM: 300, underfoot: true, heldCost: 6000, cost: 4000, budget: 2350 }) &&
    pf.budgetEvictedMayRebuild({ distM: 300, underfoot: false, heldCost: 1000, cost: 1000, budget: 2350 }) &&
    pf.budgetEvictedMayRebuild({ distM: 20, underfoot: false, heldCost: 2000, cost: 1000, budget: 2350 }) &&
    !pf.budgetEvictedMayRebuild({ distM: 20, underfoot: false, heldCost: 4000, cost: 2000, budget: 2350 }) &&
    !pf.budgetEvictedMayRebuild({ distM: 60, underfoot: false, heldCost: 2000, cost: 1000, budget: 2350 }));
  check("held-city pressure: iOS-visible squeeze signal",
    pf.heldCityPressure({ heldBytes: 0, ceilingMB: 205, heldCost: 6819, budget: 2350 }) &&
    pf.heldCityPressure({ heldBytes: 300 * 1048576, ceilingMB: 205, heldCost: 1000, budget: 2350 }) &&
    !pf.heldCityPressure({ heldBytes: 150 * 1048576, ceilingMB: 205, heldCost: 2350, budget: 2350 }));

  // Route simulation over real stored tile costs (app.db snapshot,
  // 2026-12-26; tileCost formula from game.ts), straight line
  // Times Square (0,0) -> Royal Seafood (-1018.7, 4524.2), 5 m
  // steps, shipped desired/cap/budget/near-ground rules, instant
  // builds to expose peak held cost. A model, not a device proof.
  const COST: Record<string, number> = {"0,0":1193,"0,-1":1145,"-1,0":1121,"1,0":1513,"0,1":2176,"-1,-1":1039,"1,-1":1402,"-1,1":1477,"1,1":1848,"-2,0":1190,"0,2":1495,"-2,-1":705,"-2,1":2526,"-1,2":1269,"1,2":1473,"-2,2":1112,"-3,0":530,"-3,-1":73,"-3,1":865,"-3,2":1181,"0,3":1682,"-1,3":1056,"-2,3":1246,"1,3":1362,"0,4":1422,"-1,4":1556,"1,4":1882,"-3,3":1468,"-2,4":1472,"-3,4":1545,"0,5":1644,"-1,5":1373,"1,5":3851,"-2,5":2973,"-3,5":1330,"0,6":1765,"-1,6":1525,"1,6":1441,"-2,6":1336,"0,7":1819,"-3,6":1675,"-1,7":2115,"1,7":941,"-2,7":1843,"-3,7":2240,"0,8":1172,"1,8":553,"-1,8":2364,"-2,8":4375,"-3,8":2391,"0,9":621,"-1,9":1337,"1,9":191,"-2,9":3411,"-3,9":3582};
  const simulateRoute = (budget: number, radius: number, fix: boolean) => {
    const TS = 600, OFF = -300, MAX = 4;
    const bounds = (tx: number, tz: number) => ({
      minX: OFF + tx * TS, maxX: OFF + (tx + 1) * TS,
      minZ: OFF + tz * TS, maxZ: OFF + (tz + 1) * TS,
    });
    const rd = (x: number, z: number, b: ReturnType<typeof bounds>) =>
      Math.hypot(Math.max(b.minX - x, 0, x - b.maxX),
        Math.max(b.minZ - z, 0, z - b.maxZ));
    const held = new Set<string>(["0,0"]);
    const evicted = new Set<string>();
    let peak = 0, peakEarly = 0, builds = 0;
    const from = { x: 0, z: 0 }, to = { x: -1018.7, z: 4524.2 };
    const dist = Math.hypot(to.x - from.x, to.z - from.z);
    const builtCost = () => [...held].reduce((n, k) => n + (COST[k] ?? 0), 0);
    for (let s = 0; s <= dist; s += 5) {
      const x = from.x + (to.x - from.x) * s / dist;
      const z = from.z + (to.z - from.z) * s / dist;
      const cx = x + (to.x - from.x) / dist * 48;
      const cz = z + (to.z - from.z) / dist * 48;
      const hereTx = Math.floor((x - OFF) / TS);
      const hereTz = Math.floor((z - OFF) / TS);
      const hereKey = `${hereTx},${hereTz}`;
      const distOf = (k: string) => {
        const [tx = 0, tz = 0] = k.split(",").map(Number);
        return rd(x, z, bounds(tx, tz));
      };
      const out: { key: string; dist: number }[] = [];
      for (let tz = hereTz - 2; tz <= hereTz + 2; tz++)
        for (let tx = hereTx - 2; tx <= hereTx + 2; tx++) {
          const b = bounds(tx, tz), key = `${tx},${tz}`;
          if (!(key in COST)) continue;
          const d = Math.min(rd(x, z, b), rd(cx, cz, b) - 60) -
            (held.has(key) ? 60 : 0);
          if (rd(cx, cz, b) <= radius || rd(x, z, b) <= radius * 0.82)
            out.push({ key, dist: d });
        }
      if (!out.some((t) => t.key === hereKey))
        out.push({ key: hereKey, dist: -1000 });
      const wanted = out.sort((a, b) => a.dist - b.dist).slice(0, MAX);
      const desired = new Set(wanted.map((t) => t.key));
      for (const k of [...held]) {
        if (k === hereKey) continue;
        if (distOf(k) > radius + 175) held.delete(k);
      }
      while (held.size > MAX) {
        const far = [...held].filter((k) => k !== hereKey && distOf(k) > 70)
          .sort((a, b) => distOf(b) - distOf(a))[0];
        if (!far) break;
        held.delete(far);
      }
      const hardEvict = (incoming: number, keep: string) => {
        if (!fix) return;
        while (pf.hardCostCapExceeded({
          heldCost: builtCost(), incomingCost: incoming, budget,
        })) {
          const order = pf.hardEvictionOrder([...held]
            .filter((k) => k !== keep)
            .map((k) => ({
              key: k, cost: COST[k] ?? 0, distM: distOf(k),
              underfoot: k === hereKey,
            })));
          const victim = order[0];
          if (!victim) break;
          held.delete(victim);
          evicted.add(victim);
        }
      };
      hardEvict(0, "");
      for (let iter = 0; iter < 8; iter++) {
        const cand = wanted.filter((t) => !held.has(t.key))
          .filter((t) => !fix || !evicted.has(t.key) ||
            pf.budgetEvictedMayRebuild({
              distM: distOf(t.key), underfoot: t.key === hereKey,
              heldCost: builtCost(), cost: COST[t.key] ?? 0, budget,
            }))
          .sort((a, b) => distOf(a.key) - distOf(b.key))[0];
        if (!cand) break;
        const nd = distOf(cand.key);
        if (held.size >= MAX) {
          const ev = [...held]
            .filter((k) => k !== hereKey && k !== cand.key && distOf(k) > 70)
            .sort((a, b) =>
              (Number(desired.has(a)) - Number(desired.has(b))) ||
              distOf(b) - distOf(a))[0];
          if (ev && (nd < 120 || !desired.has(ev) || distOf(ev) > nd + 12))
            held.delete(ev);
          else if (!fix) break;
          else {
            hardEvict(COST[cand.key] ?? 0, cand.key);
            if (held.size >= MAX) break;
          }
        }
        while (builtCost() + (COST[cand.key] ?? 0) > budget) {
          const far = [...held]
            .filter((k) => k !== hereKey && k !== cand.key && distOf(k) > 70 &&
              (!desired.has(k) || distOf(k) > nd + 12))
            .sort((a, b) => distOf(b) - distOf(a))[0];
          if (!far) break;
          held.delete(far);
        }
        hardEvict(COST[cand.key] ?? 0, cand.key);
        if (builtCost() + (COST[cand.key] ?? 0) > budget && nd > 70 &&
            held.size > 0) break;
        held.add(cand.key);
        evicted.delete(cand.key);
        builds++;
        const bc = builtCost();
        if (bc > peak) peak = bc;
        if (z < 4300 && bc > peakEarly) peakEarly = bc;
      }
    }
    return { peak, peakEarly, builds };
  };
  const leanOld = simulateRoute(2350, 275, false);
  const leanFix = simulateRoute(2350, 275, true);
  const reducedOld = simulateRoute(1750, 240, false);
  const reducedFix = simulateRoute(1750, 240, true);
  check("reload route: shipped rules peaked at 2.9x lean budget (regression pinned)",
    leanOld.peak >= 6500 && reducedOld.peak >= 6500);
  check("reload route: hard cap cuts the corner peak, Royal pair is the remainder",
    leanFix.peakEarly <= 4100 && reducedFix.peakEarly <= 4100 &&
    leanFix.peak < leanOld.peak && reducedFix.peak < reducedOld.peak &&
    leanFix.builds < 80 && reducedFix.builds < 40);

  // Indexed batches: same triangles, fewer held bytes.
  const batches = await import("../client/src/batches");
  const THREE = await import("three");
  const geoBytes = (g: InstanceType<typeof THREE.BufferGeometry>) => {
    let n = g.index ? g.index.array.byteLength : 0;
    for (const name of Object.keys(g.attributes))
      n += g.getAttribute(name).array.byteLength;
    return n;
  };
  const quad = new batches.QuadBatch();
  for (let i = 0; i < 100; i++)
    quad.quad([i, 0, 0], [i + 1, 0, 0], [i + 1, 3, 0], [i, 3, 0],
      0, 0, 1, 1, new THREE.Color(0.5, 0.4, 0.3));
  const quadGeo = quad.build(new THREE.MeshBasicMaterial()).geometry;
  check("batches: quad batch indexed, flat normals, winding kept",
    quadGeo.index?.count === 600 &&
    quadGeo.getAttribute("position").count === 400 &&
    Math.abs(quadGeo.getAttribute("normal").getZ(0) - 1) < 1e-6 &&
    geoBytes(quadGeo) < 100 * 6 * 44 * 0.75);
  const geo = new batches.GeoBatch();
  for (let i = 0; i < 50; i++) {
    geo.box(i * 2, 1, 0, 1, 2, 1, new THREE.Color(0.6, 0.5, 0.4));
    geo.cyl(i * 2, 1, 3, 0.3, 2, new THREE.Color(0.3, 0.3, 0.3), 10);
  }
  const geoGeo = geo.geometry();
  check("batches: merged primitives keep their index (box 24 verts, not 36)",
    geoGeo.getAttribute("position").count < 50 * (36 + 72) &&
    (geoGeo.index?.count ?? 0) > 0);
  const decal = new batches.DecalBatch();
  decal.quad([0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1],
    new THREE.Color(0, 0, 0), [0.5, 0.5, 0, 0]);
  const decalGeo = decal.build(new THREE.MeshBasicMaterial()).geometry;
  check("batches: decal batch indexed, no unused normals stored",
    decalGeo.getAttribute("position").count === 4 &&
    decalGeo.getAttribute("normal") === undefined &&
    decalGeo.index?.count === 6);
  check("batches: game imports the shared indexed batches",
    game.includes('from "./batches"') &&
    !game.includes("class QuadBatch") &&
    !game.includes("toNonIndexed() : geometry;\n    if (matrix) geo.applyMatrix4(matrix);\n    const p = geo.getAttribute(\"position\");\n    const n = geo.getAttribute(\"normal\");\n    const t = geo.getAttribute(\"uv\");"));

  // Tile-store accounting: no full-store clone per download.
  const ts = await import("../client/src/tileStore");
  const acc0 = ts.storeAccountingFromEntries([
    { key: "0,0", bytes: 500_000 }, { key: "-2,8", bytes: 800_000 },
  ]);
  const acc1 = ts.storeAccountingAfterWrite(acc0, "0,0", 600_000);
  const acc2 = ts.storeAccountingFromEntries(
    [{ key: "0,0", bytes: 600_000 }, { key: "-2,8", bytes: 800_000 }],
    ["-2,8"]);
  check("tileStore: accounting arithmetic replaces getAll per write",
    acc0.total === 1_300_000 && acc1.total === 1_400_000 &&
    acc2.total === 600_000 && !acc2.sizes.has("-2,8") &&
    store.includes("storeAccountingAfterWrite(accounting, entry.key, entry.bytes)") &&
    store.includes("TILE_STORE_RECONCILE_WRITES"));

  check("reload route wiring: hard eviction, governor, aerial shed, minimap gate",
    game.includes("const hardEvictToCap = (incomingCost: number, incomingBytes: number,") &&
    game.includes("if (!flightState && !superFlyTrip) hardEvictToCap(0, 0, \"\");") &&
    game.includes("budgetEvictedMayRebuild({") &&
    game.includes("heldCityPressure({") &&
    game.includes("for (const key of [...aerialTiles.keys()]) removeAerialTile(key);") &&
    app.includes("minimapFetchAllowed({") &&
    !app.includes("(at.streaming ?? 0) > 0") &&
    game.includes("recoverTileBudget(") &&
    game.includes("teleportArrivalAt = performance.now()") &&
    game.includes("plan.aerialGroundCap + (speedMps > 14 ? 2 : 0)"));
  check("package scripts: bun run test and check exist and cover the suites",
    typeof pkg.scripts?.test === "string" &&
    pkg.scripts.test.includes("tests/guards.check.ts") &&
    pkg.scripts.test.includes("tests/accuracy-phase4.check.ts") &&
    pkg.scripts.test.includes("tests/venue-formats.check.ts") &&
    typeof pkg.scripts?.check === "string" &&
    pkg.scripts.check.includes("bun run test") &&
    pkg.scripts.check.includes("typecheck"));
}

{
  // 2026-12-26 owner retest: teleport to the Upper West Side,
  // streets populate, enter Copy Experts, exit — streets not
  // fully loaded and populate again. Root cause in code: every
  // enclosed entry on a phone kept exactly one built tile,
  // deleted the others' parsed copies, removed all massing,
  // cleared both queues and disposed every name pill, and exit
  // held streaming 950 ms with no arrival boost. The exterior
  // that fits the soft budget/ceiling now stays resident
  // (phaseF.ts enclosedResidentKeep); only over-budget scenery
  // sheds, to parsed copy + massing + kept queues, and exit
  // restores under the teleport arrival boost. Caps, hard cap,
  // anti-thrash and graphics unchanged; owner phone retest is
  // the gate, including the Royal Seafood route staying good.
  const pf = await import("../client/src/phaseF");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const MB = 1_048_576;
  const tile = (key: string, cost: number, mb: number, distM: number) =>
    ({ key, cost, bytes: mb * MB, distM });
  // A populated neighborhood that fits the lean soft ceilings
  // stays whole: exit is the same streets, no re-population.
  check("resident exterior: fitting neighborhood stays resident whole",
    JSON.stringify(pf.enclosedResidentKeep({
      tiles: [tile("door", 800, 45, 0), tile("west", 700, 40, 60),
        tile("north", 600, 35, 140), tile("far", 200, 15, 320)],
      budget: 2350, ceilingMB: 205,
    })) === JSON.stringify(["door", "west", "north", "far"]));
  // Prefix rule: the first tile that does not fit sheds with
  // everything farther, even a smaller tile that would fit —
  // no hole beside the door kept open for distant scenery.
  check("resident exterior: first non-fit ends the prefix",
    JSON.stringify(pf.enclosedResidentKeep({
      tiles: [tile("door", 1200, 60, 0), tile("near", 1300, 60, 40),
        tile("small-far", 100, 10, 300)],
      budget: 2350, ceilingMB: 205,
    })) === JSON.stringify(["door"]));
  // Byte ceiling binds beside the cost budget, and kept
  // massing bytes (baseBytes) count against it.
  check("resident exterior: byte ceiling and massing bytes bind",
    JSON.stringify(pf.enclosedResidentKeep({
      tiles: [tile("door", 500, 120, 0), tile("near", 500, 100, 40)],
      budget: 2350, ceilingMB: 205,
    })) === JSON.stringify(["door"]) &&
    JSON.stringify(pf.enclosedResidentKeep({
      tiles: [tile("door", 500, 90, 0), tile("near", 500, 90, 40)],
      budget: 2350, ceilingMB: 205, baseBytes: 40 * MB,
    })) === JSON.stringify(["door"]));
  // The nearest tile always stays, however dense: a Royal
  // Seafood-scale tile alone over budget keeps exactly the
  // one-tile shed that route was verified with, and its
  // predecessor sheds to parsed copy + massing restore.
  check("resident exterior: dense door tile keeps the verified one-tile shed",
    JSON.stringify(pf.enclosedResidentKeep({
      tiles: [tile("royal", 4375, 150, 0), tile("predecessor", 1843, 80, 30)],
      budget: 2350, ceilingMB: 205,
    })) === JSON.stringify(["royal"]));
  // Lean-reduced (died session / pressure stamp) keeps less:
  // the same streets that fit lean shed under reduced numbers.
  check("resident exterior: lean-reduced keeps a shorter prefix",
    JSON.stringify(pf.enclosedResidentKeep({
      tiles: [tile("door", 800, 45, 0), tile("west", 700, 40, 60),
        tile("north", 600, 35, 140)],
      budget: 1750, ceilingMB: 160,
    })) === JSON.stringify(["door", "west"]));
  // Bad arithmetic sheds past the nearest, never keeps on a
  // guess; empty and single-tile cities are themselves.
  check("resident exterior: non-finite sheds, empty/single stand",
    JSON.stringify(pf.enclosedResidentKeep({
      tiles: [tile("door", 800, 45, 0), tile("bad", NaN, 40, 60),
        tile("far", 100, 10, 300)],
      budget: 2350, ceilingMB: 205,
    })) === JSON.stringify(["door"]) &&
    pf.enclosedResidentKeep({ tiles: [], budget: 2350, ceilingMB: 205 }).length === 0 &&
    JSON.stringify(pf.enclosedResidentKeep({
      tiles: [tile("only", 9000, 400, 0)], budget: 2350, ceilingMB: 205,
    })) === JSON.stringify(["only"]));
  check("resident exterior: exit hold and sign keep are the shipped numbers",
    pf.ENCLOSED_EXIT_HOLD_MS === 260 && pf.ENCLOSED_SIGN_KEEP === 8);
  // Wiring: every enclosed entry shares the resident plan (no
  // fixed one-tile keep remains), shed tiles keep parsed
  // copies, queues/massing/signs for the neighborhood survive,
  // and both street exits (venue, station) get the arrival
  // boost with immediate massing. Teleport's own shed is a
  // different transition and stays.
  check("resident exterior wiring: door keeps, shed restores, exit boosts",
    game.includes("const prepareEnclosedMemory = (x: number, z: number) => {") &&
    !game.includes("prepareEnclosedMemory(anchorX, anchorZ, 1)") &&
    !game.includes("prepareEnclosedMemory(door.x, door.z, 1)") &&
    game.includes("enclosedResidentKeep({") &&
    game.includes("budget: PHONE_TILE_BUDGET,") &&
    game.includes("for (const tile of sorted) if (!keep.has(tile.key)) unloadTile(tile, true);") &&
    game.includes("parsed.slice(plan.parsedCacheCap)") &&
    game.includes("while (parsedCacheCount() > plan.parsedCacheCap) {") &&
    game.includes("i < ENCLOSED_SIGN_KEEP") &&
    game.includes("while (keep.size > 1 && heldBytesTotal() > ceilingBytes)") &&
    !game.includes("performance.now() + 950") &&
    game.includes("streamingHoldUntil = performance.now() + ENCLOSED_EXIT_HOLD_MS;") &&
    (game.match(/teleportArrivalAt = performance\.now\(\);/g) ?? []).length >= 3 &&
    (game.match(/updateAerialTiles\(/g) ?? []).length >= 3);
}

{
  // 2026-12-26 pre-zip arrival investigation. Owner: streets
  // around a teleport landing build slower than earlier pane
  // builds, minimap empty spots, maybe network; later comparison
  // pane/Render/Fly seemed ok. Measured: only 60 of 871 stored
  // tiles were at the current recipe (v28) after the accuracy
  // arc's bumps, and a stale tile's first approach was a
  // blocking live re-pull of 4.4-10.9 s against 14 ms stored —
  // destination plus three serial neighbour pulls on the phone.
  // Once a neighbourhood migrated it felt fine again (the later
  // comparison), and Render/Fly never paid it because they run
  // the pre-arc recipe; the zip would have shipped the storm.
  // Fix: stale-while-revalidate scenery (destination current),
  // governor recovery against plan numbers with ceiling
  // recovery and no pressure stamp on a dense corner, minimap
  // completion re-check + span-first retention, arrival fetch
  // lane. Caps, hard cap, anti-thrash and graphics unchanged;
  // owner phone retest is the gate, Royal Seafood route included.
  const pf = await import("../client/src/phaseF");
  const ts = await import("../client/src/tileStore");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
  const MB = 1_048_576;

  check("arrival: stale floor agrees across server, shell and device store",
    SERVER_STALE_FLOOR === 25 &&
    pf.STALE_SERVE_MIN_VERSION === SERVER_STALE_FLOOR &&
    ts.TILE_STORE_MIN_VERSION === SERVER_STALE_FLOOR &&
    tilePayloadVersion('{"v":25,"x":1}') === 25 &&
    tilePayloadVersion('{"x":1}') === null &&
    staleTileServable('{"v":25,', 28) &&
    staleTileServable('{"v":27,', 28) &&
    !staleTileServable('{"v":24,', 28) &&
    !staleTileServable('{"v":28,', 28) &&
    !staleTileServable('{"v":29,', 28) &&
    pf.tileNeedsRevalidation(25, 28) &&
    !pf.tileNeedsRevalidation(28, 28) &&
    !pf.tileNeedsRevalidation(24, 28) &&
    !pf.tileNeedsRevalidation(undefined, 28));
  check("arrival: fetch lanes — phone one, arrival two, desktop shipped",
    pf.tileFetchConcurrency({ phone: true, superFly: false, arrivalBoost: false }) === 1 &&
    pf.tileFetchConcurrency({ phone: true, superFly: false, arrivalBoost: true }) === 2 &&
    pf.tileFetchConcurrency({ phone: false, superFly: false, arrivalBoost: true }) === 3 &&
    pf.tileFetchConcurrency({ phone: false, superFly: true, arrivalBoost: false }) === 4 &&
    // Urgent ground waiting earns one extra lane on every tier.
    pf.tileFetchConcurrency({ phone: true, superFly: false, arrivalBoost: false, urgentWaiting: true }) === 2 &&
    pf.tileFetchConcurrency({ phone: false, superFly: false, arrivalBoost: false, urgentWaiting: true }) === 4);
  // Minimap retention: span tiles outrank a just-arrived
  // lookahead tile, so a four-tile phone memory keeps the whole
  // span; the lookahead tile is the one that drops.
  const span = [0, 1, 2, 3].map((i) => ({
    key: `span${i}`, dist: 100 + i * 100, inSpan: true, justArrived: false,
  }));
  const lookahead = { key: "look", dist: 50, inSpan: false, justArrived: true };
  check("arrival: minimap retention never evicts span for lookahead",
    JSON.stringify(pf.minimapRetentionOrder([...span, lookahead])
      .slice(0, 4).map((t) => t.key)) ===
      JSON.stringify(["span0", "span1", "span2", "span3"]) &&
    pf.minimapRetentionOrder([lookahead,
      { key: "dest", dist: 3000, inSpan: false, justArrived: true }])[0]?.key === "look");
  // Governor recovery simulation with the shipped equations:
  // a Royal-scale held city walks budget and ceiling to the
  // floor; once the player leaves it for an ordinary dense
  // neighbourhood, plan-referenced recovery restores both.
  // Against the cut budget the gate never opened (held 2,600 >
  // 1.6 x 1,500) and the ceiling never recovered at all.
  const governorSim = (heldCost: number, heldMB: number, secs: number,
    budget0: number, ceiling0: number) => {
    let budget = budget0, ceiling = ceiling0, last = -99_999;
    for (let t = 0; t <= secs * 1000; t += 250) {
      if (t - last > 5000 &&
          pf.heldCityPressure({ heldBytes: heldMB * MB, ceilingMB: ceiling, heldCost, budget }) &&
          (budget > 1500 || ceiling > 160)) {
        last = t;
        budget = Math.max(1500, Math.round(budget * 0.85));
        ceiling = pf.cutByteCeiling(ceiling, 160);
      }
      if ((budget < 2350 || ceiling < 205) && t - last > 20_000 &&
          !pf.heldCityPressure({ heldBytes: heldMB * MB, ceilingMB: 205, heldCost, budget: 2350 })) {
        last = t - 15_000;
        budget = pf.recoverTileBudget(budget, 2350);
        ceiling = pf.recoverTileBudget(ceiling, 205);
      }
    }
    return { budget, ceiling };
  };
  const royal = governorSim(3958, 210, 30, 2350, 205);
  const after = governorSim(2600, 170, 60, royal.budget, royal.ceiling);
  check("arrival: governor cuts at Royal scale, recovers to plan after",
    royal.budget === 1500 && royal.ceiling === 160 &&
    after.budget === 2350 && after.ceiling === 205 &&
    // The old gate, for the record: pressure against the cut
    // budget stays true in the same ordinary neighbourhood.
    pf.heldCityPressure({ heldBytes: 170 * MB, ceilingMB: 160, heldCost: 2600, budget: 1500 }) &&
    !pf.heldCityPressure({ heldBytes: 170 * MB, ceilingMB: 205, heldCost: 2600, budget: 2350 }) &&
    // And the cut ceiling blocked far tiles the plan admits.
    pf.byteCeilingBlocks({ heldBytes: 150 * MB, projectedBytes: 42_000_000, ceilingMB: 160, distanceM: 100, heldTiles: 2, replacement: false }) &&
    !pf.byteCeilingBlocks({ heldBytes: 150 * MB, projectedBytes: 42_000_000, ceilingMB: 205, distanceM: 100, heldTiles: 2, replacement: false }));

  // ensureTile stale-while-revalidate against a stub upstream:
  // a stale-ok request answers the stored tile at once while
  // the re-pull runs behind it and saves the current recipe;
  // a current request waits for the pull; below-floor waits too.
  const MPLAT = 111_320, MPLON = 111_320 * Math.cos((40.758 * Math.PI) / 180);
  const latLon = (x: number, z: number) => ({
    lat: 40.758 - z / MPLAT, lon: -73.9855 + x / MPLON,
  });
  const osmFixture = (tx: number, tz: number) => {
    const cx = tx * 600, cz = tz * 600;
    const corners = [[-20, -15], [20, -15], [20, 15], [-20, 15], [-20, -15]]
      .map(([dx, dz], i) => ({ type: "node", id: i + 1, ...latLon(cx + (dx ?? 0), cz + (dz ?? 0)) }));
    return { elements: [...corners,
      { type: "way", id: 10, nodes: [1, 2, 3, 4, 5],
        tags: { building: "yes", name: "Test House", "building:levels": "4" } }] };
  };
  interface SavedRow { areaId: string; payload: string; source: string;
    osmTimestamp: string | null; fetchedAt: Date }
  const fakeCtx = (stored?: SavedRow) => {
    const saved: SavedRow[] = [];
    const db = {
      select: () => ({ from: () => ({ where: async () => (stored ? [stored] : []) }) }),
      insert: () => ({ values: (row: SavedRow) => ({
        onConflictDoUpdate: async () => { saved.push(row); },
      }) }),
    };
    return { ctx: { db: () => db } as never, saved };
  };
  const sleepMs = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const slowStub = (tx: number, tz: number, counter: { osm: number }) =>
    async (url: string) => {
      await sleepMs(60);
      const host = new URL(url).hostname;
      if (host === "api.openstreetmap.org") {
        counter.osm++;
        return new Response(JSON.stringify(osmFixture(tx, tz)),
          { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response("[]",
        { status: 200, headers: { "content-type": "application/json" } });
    };
  const deps = (fetchFn: unknown) =>
    ({ fetchFn: fetchFn as never, retryDelayMs: 1, deadlineMs: 5000 });
  const staleRow = (tx: number, tz: number, v: number): SavedRow => ({
    areaId: `tile:${tx},${tz}`, payload: `{"v":${v},"old":true}`,
    source: "osm-api", osmTimestamp: null,
    fetchedAt: new Date(Date.now() - 86_400_000),
  });
  {
    const counter = { osm: 0 };
    const { ctx, saved } = fakeCtx(staleRow(11, 3, 25));
    const t0 = Date.now();
    const served = await ensureTile(ctx, 11, 3,
      deps(slowStub(11, 3, counter)), { staleOk: true });
    const answeredMs = Date.now() - t0;
    await sleepMs(400);
    check("arrival: stale scenery answers at once, current saves behind it",
      served?.payload === '{"v":25,"old":true}' && answeredMs < 60 &&
      counter.osm === 1 && saved.length === 1 &&
      (tilePayloadVersion(saved[0]?.payload ?? "") ?? 0) > 25);
  }
  {
    const counter = { osm: 0 };
    const { ctx, saved } = fakeCtx(staleRow(12, 3, 25));
    const t0 = Date.now();
    const served = await ensureTile(ctx, 12, 3, deps(slowStub(12, 3, counter)));
    check("arrival: destination ground waits for the current recipe",
      Date.now() - t0 >= 60 && saved.length === 1 &&
      (tilePayloadVersion(served?.payload ?? "") ?? 0) > 25);
  }
  {
    const counter = { osm: 0 };
    const { ctx, saved } = fakeCtx(staleRow(13, 3, 24));
    const t0 = Date.now();
    const served = await ensureTile(ctx, 13, 3,
      deps(slowStub(13, 3, counter)), { staleOk: true });
    check("arrival: below-floor scenery still blocks on the re-pull",
      Date.now() - t0 >= 60 && saved.length === 1 &&
      (tilePayloadVersion(served?.payload ?? "") ?? 0) > 25);
  }
  {
    // Concurrent modes never share a flight: scenery answers
    // stale at once, arrival ground waits for current, and the
    // pull itself still happens once.
    const counter = { osm: 0 };
    const { ctx, saved } = fakeCtx(staleRow(14, 3, 25));
    const stub = slowStub(14, 3, counter);
    const t0 = Date.now();
    const stalePromise = ensureTile(ctx, 14, 3, deps(stub), { staleOk: true });
    const currentPromise = ensureTile(ctx, 14, 3, deps(stub));
    const staleServed = await stalePromise;
    const staleMs = Date.now() - t0;
    const currentServed = await currentPromise;
    await sleepMs(300);
    check("arrival: concurrent stale and current flights stay separate",
      staleServed?.payload === '{"v":25,"old":true}' && staleMs < 60 &&
      (tilePayloadVersion(currentServed?.payload ?? "") ?? 0) > 25 &&
      counter.osm === 1 && saved.length === 1);
  }
  check("arrival wiring: modes, revalidation, governor, minimap re-check",
    game.includes("options.fetchTile(next.tx, next.tz, \"stale-ok\")") &&
    game.includes("options.fetchTile(t.tx, t.tz, \"current\")") &&
    game.includes("options.fetchTile(tx, tz, \"force\")") &&
    game.includes("tileFetchConcurrency({") &&
    game.includes("ceilingMB: BYTE_CEILING_HOME_MB") &&
    game.includes("byteCeilingMB = recoverTileBudget(") &&
    // Held-city cut no longer stamps: died session, context
    // loss and heap squeeze are the three stamps that remain.
    (game.match(/noteMemoryPressure\(\);/g) ?? []).length === 3 &&
    app.includes("staleOk: mode === \"stale-ok\"") &&
    // Dedupe never lets arrival ground join a stale-ok fetch.
    app.includes("mode === \"current\" && inFlight.mode !== \"stale-ok\"") &&
    app.includes("mode === \"force\" && inFlight.mode === \"force\"") &&
    app.includes("tileNeedsRevalidation(parsed.v, world.v)") &&
    app.includes("replaceTiles([{ tx, tz }], true)") &&
    app.includes("minimapRetentionOrder(") &&
    app.includes("minimapEnsureRef.current?.()") &&
    app.includes("window.setInterval(ensure, 900)"));
}

// Retained instrumentation on the reverted baseline (2026-12-29):
// FPS pill + frame profile + Phase 1 profiler/flags/bench + City
// Guide Perf toggles, over the pushed GitHub head. Last night's
// perf attempts are reverted unproven (docs/perf/LOG.md); the pins
// below keep them from creeping back without evidence.
{
  const fp = await import("../client/src/frameProfile");
  const prof = new fp.FrameProfile();
  prof.add("people", 4); prof.add("traffic", 2); prof.add("render", 1);
  prof.add("people", NaN);
  prof.frame(16.7, 900, 1_200_000, true);
  prof.frame(40, 950, 1_300_000, false);
  prof.frame(80, 0, 0, false);
  const snap = prof.snapshot();
  check("frame profile: ranks measured sections, counts long frames",
    snap.ranked[0] === "people" && snap.long25 === 2 &&
    snap.long50 === 1 && snap.drawCalls === 950 &&
    fp.frameProfileLine(snap).startsWith("people 4.0 ms") &&
    fp.frameRateFromEma(16.7) === 60 &&
    fp.frameRateFromEma(NaN) === 0);

  const pp = await import("../client/src/perfProbe");
  check("perf flags: plain session is not a perf session",
    pp.parsePerfFlags("", "").enabled === false &&
    pp.parsePerfFlags("?x=1", "").enabled === false);
  check("perf flags: ?perf=1 and hash form both enable",
    pp.parsePerfFlags("?perf=1", "").enabled === true &&
    pp.parsePerfFlags("", "#perf=1&noRender").noRender === true);
  check("perf flags: a kill switch alone enables recording",
    pp.parsePerfFlags("?noRender", "").enabled === true &&
    pp.parsePerfFlags("?lens=0", "").lensOff === true);
  check("perf flags: numeric switches validate their values",
    pp.parsePerfFlags("?dpr=1.25", "").dpr === 1.25 &&
    pp.parsePerfFlags("?dpr=9", "").dpr === 3 &&
    pp.parsePerfFlags("?msaa=0", "").msaa === 0 &&
    pp.parsePerfFlags("?msaa=3", "").msaa === null &&
    pp.parsePerfFlags("?shadowSize=2048", "").shadowSize === 2048 &&
    pp.parsePerfFlags("?tiles=12", "").tiles === 12 &&
    pp.parsePerfFlags("?tiles=0", "").tiles === null);
  check("perf flags: draw layer and webgpu=0 parse",
    pp.parsePerfFlags("?draw=roads", "").draw === "roads" &&
    pp.parsePerfFlags("?draw=sky", "").draw === null &&
    pp.parsePerfFlags("?webgpu=0", "").webgpuOff === true);
  const stats = pp.statsOf([10, 20, 30, 40, 100]);
  check("perf stats: p50/p95/max from real samples",
    stats.p50Ms === 30 && stats.p95Ms === 100 && stats.maxMs === 100 &&
    stats.count === 5);
  check("perf stats: refresh estimate reads the fastest cluster",
    pp.estimateRefreshHz(Array(40).fill(8.33)) === 120 &&
    pp.estimateRefreshHz([...Array(35).fill(16.7), ...Array(5).fill(33.3)]) === 60 &&
    pp.estimateRefreshHz([16.7, 16.6]) === null);
  const ring = new pp.SampleRing();
  for (let i = 0; i < 20; i++) ring.push(i * 1000, 10 + i);
  check("perf ring: last-10s window excludes old samples",
    ring.windowStats(19_000).count === 11 &&
    ring.sessionStats().count === 20);
  const queries: { result: number; disjoint: boolean }[] = [];
  const fakeGl = {
    getExtension: (name: string) =>
      name === "EXT_disjoint_timer_query_webgl2" ? {
        TIME_ELAPSED_EXT: 0x88bf, GPU_DISJOINT_EXT: 0x8fbb,
      } : null,
    createQuery: () => { const q = { result: 5_000_000, disjoint: false }; queries.push(q); return q; },
    deleteQuery: () => {},
    beginQuery: () => {},
    endQuery: () => {},
    getQueryParameter: (_q: unknown, pname: number) =>
      pname === 0x8867 ? true : 5_000_000,
    getParameter: () => queries.some((q) => q.disjoint),
  };
  const timer = new pp.GpuTimer(fakeGl as never);
  timer.wrap("scene", false, () => {});
  timer.wrap("scene", true, () => {});
  timer.poll(1000);
  const gpuStats = timer.stats(1000);
  check("perf gpu timer: sequential queries resolve to ms stats",
    timer.available === true &&
    gpuStats.scene?.last10s.count === 2 &&
    Math.abs((gpuStats.scene?.last10s.p50Ms ?? 0) - 5) < 0.01);
  check("perf gpu timer: shadow split is derived, labeled as such",
    timer.shadowDerived(1000).withShadow.count === 1 &&
    timer.shadowDerived(1000).withoutShadow.count === 1 &&
    timer.shadowDerived(1000).derivedP50DeltaMs === null);
  const probe = new pp.PerfProbe(pp.parsePerfFlags("?perf=1", ""));
  probe.record("frameInterval", 16.7, 100);
  probe.wallHits.push({
    atMs: 100, speedMps: 29, speedMph: 65, x: 0, z: 0,
    attemptedX: 1, attemptedZ: 0, missingTile: "1,2",
    missingStage: "building", penetrationM: 1, nearestBuiltDistM: 0,
    frameEmaMs: 33, fps: 30, streamingCount: 2,
  });
  check("perf probe: wall hits and sections record",
    probe.wallHits.length === 1 &&
    probe.sectionStats(200).frameInterval?.last10s.count === 1);
  probe.dispose();

  const game = await Bun.file("client/src/game.ts").text();
  const app = await Bun.file("client/src/App.tsx").text();
  const overlay = await Bun.file("client/src/PerfOverlay.tsx").text();
  const benchPanel = await Bun.file("client/src/BenchPanel.tsx").text();
  const phaseF = await Bun.file("client/src/phaseF.ts").text();
  const phaseH = await Bun.file("client/src/phaseH.ts").text();
  const altitude = await Bun.file("client/src/altitudeView.ts").text();
  const composite = await Bun.file("client/src/webgpuComposite.ts").text();
  const foliage = await Bun.file("client/src/foliage.ts").text();

  check("perf wiring: probe allocated only for perf/bench/toggle sessions",
    game.includes("if (perfFlags || benchMode) ensureProbe();") &&
    game.includes("if (perfFlags?.noRender) return;") &&
    game.includes("if (perfFlags?.noUpdate) {") &&
    game.includes("setExperiment: setPerfExperiment"));
  check("perf wiring: wall hit logs loudly with stage and speed",
    game.includes("INVISIBLE WALL HIT while driving") &&
    game.includes("missingStage: perfTileStage("));
  check("perf wiring: FPS pill shows fps/ms/js/calls, toggle remembered",
    app.includes("hud.perf.jsMs") && app.includes("hud.perf.drawCalls") &&
    app.includes('localStorage.getItem("rwnyc-show-fps")') &&
    game.includes("fps: frameRateFromEma(frameEma)") &&
    game.includes('profileMark("people")') &&
    game.includes("frameProfile.frame(intervalMs"));
  check("perf wiring: overlay copies JSON, app mounts it from the toggle",
    overlay.includes("Copy report") &&
    overlay.includes("navigator.clipboard.writeText") &&
    app.includes("{perfUi.profiler && (") &&
    app.includes("perf: perfFlags"));
  check("perf wiring: City Guide Perf toggles flip experiments live",
    app.includes("Perf — measure, one switch at a time") &&
    app.includes("debug.perf.setExperiment(experiment)") &&
    app.includes('"noRender", "noRender"') &&
    app.includes('"bench", "Bench routes"') &&
    app.includes('"webgpuOff", "WebGPU force off"'));
  check("perf wiring: bench routes include owner Seventh Avenue scenario",
    benchPanel.includes("seventh-avenue-drive") &&
    benchPanel.includes("zero invisible-wall hits") &&
    benchPanel.includes("perfRoutes: routeResults"));

  // Baseline pins: the pushed GitHub head, not last night's attempts.
  check("renderer: Auto default restored, switch persisted",
    app.includes("Auto by default") &&
    app.includes("parseRendererMode") &&
    !phaseH.includes("rendererChoice") &&
    !phaseH.includes("webgpuAutoDetected"));
  check("revert: original radio tempo, resolution and look",
    game.includes("this.radioAt = now + (mix.station === 1 ? 0.31 : 0.42)") &&
    !phaseF.includes("radioSchedulePlan") &&
    game.includes("desktopHomePixelRatio({") &&
    !phaseF.includes("desktopInternalRatio") &&
    composite.includes("for (var i = 0; i < 12; i++)") &&
    altitude.includes("moveAt: compact ? 36 : 8 +"));
  check("revert: no governor/streaming/planting attempts",
    !phaseF.includes("driveStreamScore") &&
    !phaseF.includes("corridorPrefetchDistancesM") &&
    !phaseF.includes("governorMayShedUnderLens") &&
    !foliage.includes("streetTreePlanting") &&
    !game.includes("pedGrid") &&
    !game.includes("corridorBehind") &&
    game.includes("let lx = playerVel.x * 6;"));

  const findings = await Bun.file("docs/perf/FINDINGS.md").text().catch(() => "");
  const log = await Bun.file("docs/perf/LOG.md").text().catch(() => "");
  check("perf docs: FINDINGS and LOG carry the revert and phone evidence",
    findings.includes("GitHub head") && log.includes("reverted") &&
    findings.includes("9 fps"));
}

{
  // Ground-up perf pass (2026-12-29, streamPerf.ts): proxy
  // ground, direction-aware queues, build preemption,
  // frame-budgeted slices, desktop governor. Pure decisions
  // here; owner-device p95 is the gate in docs/perf/LOG.md.
  const sp = await import("../client/src/streamPerf");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  // Queue priority follows the desired score (lookahead/route),
  // never radial distance alone; non-desired waits behind all.
  check("streamPerf queue: desired score orders, stale waits",
    sp.queueScore(120, 400) < sp.queueScore(300, 50) &&
    sp.queueScore(undefined, 10) > sp.queueScore(900, 900));
  // Lookahead: 12 s of travel, ceilinged; walker centre near.
  check("streamPerf lookahead: highway warning, walker unchanged",
    sp.lookaheadCapM({ speedMps: 29, phoneOrLowPower: false }) === 348 &&
    sp.lookaheadCapM({ speedMps: 60, phoneOrLowPower: false }) === 620 &&
    sp.lookaheadCapM({ speedMps: 29, phoneOrLowPower: true }) === 348 &&
    sp.lookaheadCapM({ speedMps: 1.4, phoneOrLowPower: false }) < 20);
  // Slice budget: never the old flat 18 ms inside a 16.7 ms
  // frame; fast machine keeps the cap; arrival keeps its boost;
  // urgent floor keeps tiles finishing.
  check("streamPerf slice: frame-budgeted, capped, floored",
    sp.buildSliceBudgetMs({ capMs: 18, frameEmaMs: 30, nonBuildJsMs: 10, urgent: true, arrivalBoost: false }) <= 6.7 &&
    sp.buildSliceBudgetMs({ capMs: 18, frameEmaMs: 16, nonBuildJsMs: 2, urgent: true, arrivalBoost: false }) === 12.7 &&
    sp.buildSliceBudgetMs({ capMs: 12, frameEmaMs: 40, nonBuildJsMs: 30, urgent: true, arrivalBoost: true }) === 12 &&
    sp.buildSliceBudgetMs({ capMs: 7, frameEmaMs: 114, nonBuildJsMs: 60, urgent: true, arrivalBoost: false }) === 3 &&
    sp.buildSliceBudgetMs({ capMs: 9, frameEmaMs: 40, nonBuildJsMs: 60, urgent: false, arrivalBoost: false }) === 1.5);
  // Preemption: urgent near ground, scenery genuinely farther,
  // closing fast; replacements and walkers never thrash.
  check("streamPerf preempt: urgent yields scenery only",
    sp.shouldPreemptBuild({ buildingDistM: 420, queuedDistM: 120, speedMps: 29, replacement: false }) &&
    !sp.shouldPreemptBuild({ buildingDistM: 420, queuedDistM: 120, speedMps: 29, replacement: true }) &&
    !sp.shouldPreemptBuild({ buildingDistM: 260, queuedDistM: 190, speedMps: 29, replacement: false }) &&
    !sp.shouldPreemptBuild({ buildingDistM: 500, queuedDistM: 180, speedMps: 1.4, replacement: false }) &&
    !sp.shouldPreemptBuild({ buildingDistM: 500, queuedDistM: 260, speedMps: 29, replacement: false }));
  // Governor: both tiers accumulate through streaming past
  // the line; teleport never counts. Option 2 restores the
  // live-look floors/steps the deep pass spent past (phone
  // 0.65, desktop 55% home, 0.2 bites — owner: considerably
  // worse than live at the same 6 fps).
  check("streamPerf governor: both tiers step, live floors restored",
    sp.governorAccumulates({ phoneOrLowPower: false, frameEmaMs: 25, streaming: true, teleporting: false }) &&
    !sp.governorAccumulates({ phoneOrLowPower: false, frameEmaMs: 18, streaming: false, teleporting: false }) &&
    sp.governorAccumulates({ phoneOrLowPower: true, frameEmaMs: 25, streaming: true, teleporting: false }) &&
    sp.governorAccumulates({ phoneOrLowPower: true, frameEmaMs: 25, streaming: false, teleporting: false }) &&
    !sp.governorAccumulates({ phoneOrLowPower: false, frameEmaMs: 40, streaming: false, teleporting: true }) &&
    Math.abs(sp.governorPixelFloor(1.5) - 1.17) < 1e-9 &&
    sp.governorPixelFloor(1.1) === 0.9 &&
    sp.governorPhonePixelFloor() === 0.72 &&
    sp.governorSustainForEma(157) === 0.8 &&
    sp.governorSustainForEma(30) === 1.0 &&
    sp.governorSustainForEma(20) === 1.2 &&
    sp.governorPixelStep(157) === 0.16);
  // Deep pass hard cap: total deferrable streaming JS per
  // frame is small, floored so tiles finish, ceilinged so the
  // streamer never owns a drowning frame; arrival wider.
  check("streamPerf deep: streaming budget capped and floored",
    sp.streamingBudgetMs({ phoneOrLowPower: true, nonStreamingJsMs: 60, frameEmaMs: 157, arrivalBoost: false }) === 1.5 &&
    sp.streamingBudgetMs({ phoneOrLowPower: true, nonStreamingJsMs: 4, frameEmaMs: 16, arrivalBoost: false }) === 4 &&
    sp.streamingBudgetMs({ phoneOrLowPower: false, nonStreamingJsMs: 4, frameEmaMs: 16, arrivalBoost: false }) === 6 &&
    sp.streamingBudgetMs({ phoneOrLowPower: true, nonStreamingJsMs: 60, frameEmaMs: 157, arrivalBoost: true }) === 10 &&
    // Option 2 softened gates: live shadow/fade/sim behaviour
    // at street speed, LOD only far/fast/strained.
    sp.shadowRefreshWanted({ movedM: 20, speedMps: 31, frameEmaMs: 80, dirty: true }) === false &&
    sp.shadowRefreshWanted({ movedM: 40, speedMps: 31, frameEmaMs: 80, dirty: false }) === true &&
    sp.shadowRefreshWanted({ movedM: 9, speedMps: 1.4, frameEmaMs: 16, dirty: false }) === true &&
    sp.shadowRefreshWanted({ movedM: 9, speedMps: 16, frameEmaMs: 35, dirty: true }) === true &&
    sp.simRateTier({ distM: 260, frameEmaMs: 16 }) === 1 &&
    sp.simRateTier({ distM: 260, frameEmaMs: 80 }) === 3 &&
    sp.simRateTier({ distM: 160, frameEmaMs: 80 }) === 2 &&
    sp.simRateTier({ distM: 100, frameEmaMs: 80 }) === 1 &&
    sp.tileFadeAllowed({ speedMps: 31, frameEmaMs: 80 }) === false &&
    sp.tileFadeAllowed({ speedMps: 16, frameEmaMs: 35 }) === true &&
    sp.tileFadeAllowed({ speedMps: 1.4, frameEmaMs: 80 }) === true);
  check("streamPerf deep wiring: budget, deferred install, aerial gen, merge, tiers",
    game.includes("streamingBudgetMs({") &&
    game.includes("merge: mergeStaticMeshes(step.value)") &&
    game.includes("runDeferredStreamingWork(left())") &&
    game.includes("function* buildAerialTile") &&
    game.includes("function* mergeStaticMeshes") &&
    game.includes("agentSimTier({") &&
    game.includes("governorPhonePixelFloor()") &&
    game.includes("updateStreaming(dt, realDt)"));
  // Proxy ground: at grade in region only; decks keep guard.
  check("streamPerf proxy: grade crosses, deck does not",
    sp.proxyGroundApplies({ carYM: 0, inRegion: true }) &&
    sp.proxyGroundApplies({ carYM: 3.2, inRegion: true }) &&
    !sp.proxyGroundApplies({ carYM: 12, inRegion: true }) &&
    !sp.proxyGroundApplies({ carYM: 0, inRegion: false }));
  check("streamPerf wiring: proxy, priority, preempt, slice, freeze, governor, route prefetch",
    game.includes("proxyGroundApplies({") &&
    game.includes("proxy-ground crossing: tile late, car unslowed") &&
    game.includes("fetchQueue.sort(byDesired)") &&
    game.includes("shouldPreemptBuild({") &&
    game.includes("buildSliceBudgetMs({") &&
    game.includes("freezeStaticGroup(tile.group)") &&
    game.includes("governorPixelFloor(pixelRatioHome)") &&
    game.includes("rideSample(rideState, rideState.dist + ahead)"));
  // Void/pop-in pass (2026-12-29, owner Mac video: Times
  // Square section never populated even on return; void
  // driving then a Citi Bike rack pops in and crashes).
  // Urgent ground outranks scenery by true distance; ground
  // behind a fast body is scenery again.
  check("streamPerf void: urgent band orders near ground first",
    sp.streamQueueScore({ desiredDist: 0, rectDistM: 0, aheadM: 100, speedMps: 29 }) <
      sp.streamQueueScore({ desiredDist: -60, rectDistM: 500, aheadM: 500, speedMps: 29 }) &&
    sp.streamQueueScore({ desiredDist: -60, rectDistM: 30, aheadM: 200, speedMps: 29 }) <
      sp.streamQueueScore({ desiredDist: -60, rectDistM: 150, aheadM: 300, speedMps: 29 }) &&
    sp.streamQueueScore({ desiredDist: 40, rectDistM: 150, aheadM: -400, speedMps: 29 }) ===
      sp.queueScore(40, 150) &&
    sp.streamQueueScore({ desiredDist: 40, rectDistM: 150, aheadM: -400, speedMps: 1.4 }) < 0);
  // Void recovery widens the streaming budget like an
  // arrival, narrower at highway speed, phone protected.
  check("streamPerf void: recovery budget widens on unbuilt ground",
    sp.voidRecovery({ underfootBuilt: false, inRegion: true }) &&
    !sp.voidRecovery({ underfootBuilt: true, inRegion: true }) &&
    !sp.voidRecovery({ underfootBuilt: false, inRegion: false }) &&
    sp.streamingBudgetMs({ phoneOrLowPower: false, nonStreamingJsMs: 30, frameEmaMs: 40, arrivalBoost: false, voidRecovery: true, speedMps: 0 }) === 12 &&
    sp.streamingBudgetMs({ phoneOrLowPower: false, nonStreamingJsMs: 30, frameEmaMs: 40, arrivalBoost: false, voidRecovery: true, speedMps: 29 }) === 8 &&
    sp.streamingBudgetMs({ phoneOrLowPower: true, nonStreamingJsMs: 30, frameEmaMs: 40, arrivalBoost: false, voidRecovery: true, speedMps: 0 }) === 8 &&
    sp.streamingBudgetMs({ phoneOrLowPower: true, nonStreamingJsMs: 30, frameEmaMs: 40, arrivalBoost: false, voidRecovery: true, speedMps: 29 }) === 5);
  // Three build strikes rest a tile for a cooldown, not the
  // session; returning near it earns one more try.
  check("streamPerf void: bad tile retries after cooldown near ground",
    sp.badTileMayRetry({ strikes: 2, lastStrikeAgoMs: 0, rectDistM: 900 }) &&
    !sp.badTileMayRetry({ strikes: 3, lastStrikeAgoMs: 30_000, rectDistM: 0 }) &&
    sp.badTileMayRetry({ strikes: 3, lastStrikeAgoMs: 61_000, rectDistM: 0 }) &&
    !sp.badTileMayRetry({ strikes: 3, lastStrikeAgoMs: 61_000, rectDistM: 500 }));
  // Pop-in grace: fresh furniture in front of a fast driven
  // vehicle does not crash it; slow drivers get no grace.
  check("streamPerf void: pop-in grace window and speed gate",
    sp.popInGrace({ installedAgoMs: 200, speedMps: 29 }) &&
    !sp.popInGrace({ installedAgoMs: 2_000, speedMps: 29 }) &&
    !sp.popInGrace({ installedAgoMs: 200, speedMps: 5 }) &&
    !sp.popInGrace({ installedAgoMs: -1, speedMps: 29 }));
  check("streamPerf void wiring: urgent queues, recovery, retry, grace, dock gate",
    game.includes("streamScoreFor(tileKey(a.tx, a.tz), tileBounds(a.tx, a.tz))") &&
    game.includes("voidRecovery: voidNow") &&
    game.includes("badTileMayRetry({") &&
    game.includes("popInGraceAt(q.x, q.z") &&
    game.includes("tiles.has(tileKey(tileAt(x, z).tx, tileAt(x, z).tz))") &&
    game.includes("tryStartBuild(candidate)") &&
    game.includes("urgentWaiting: urgentFetchWaiting") &&
    game.includes("advanceDetailedBuild();"));
  const rm = await import("../client/src/renderMode");
  // Settled-frame pass (2026-12-29, owner Mac standing
  // Broadway/Times Square dusk: settled ~40 fps, 42 fps ·
  // 23.6 ms · js 23 · 3,535 calls; spikes 15/42/23/30/7 while
  // settling). Far agents tier once the desktop frame is past
  // budget; phone keeps the shipped tier exactly.
  check("streamPerf settled: far agents tier, near and phone full rate",
    sp.agentSimTier({ distM: 260, frameEmaMs: 23.6, phoneOrLowPower: false }) === 3 &&
    sp.agentSimTier({ distM: 160, frameEmaMs: 23.6, phoneOrLowPower: false }) === 2 &&
    sp.agentSimTier({ distM: 60, frameEmaMs: 23.6, phoneOrLowPower: false }) === 1 &&
    sp.agentSimTier({ distM: 260, frameEmaMs: 16, phoneOrLowPower: false }) === 1 &&
    sp.agentSimTier({ distM: 260, frameEmaMs: 23.6, phoneOrLowPower: true }) === 1 &&
    sp.agentSimTier({ distM: 260, frameEmaMs: 80, phoneOrLowPower: true }) === 3);
  // Dirty-only shadow refreshes coalesce while settling;
  // a settled healthy frame refreshes immediately.
  check("streamPerf settled: shadow dirty coalesces while streaming",
    !sp.shadowDirtyDue({ sinceLastMs: 100, streamingBusy: true, frameEmaMs: 23.6 }) &&
    sp.shadowDirtyDue({ sinceLastMs: 400, streamingBusy: true, frameEmaMs: 23.6 }) &&
    sp.shadowDirtyDue({ sinceLastMs: 0, streamingBusy: false, frameEmaMs: 16 }) &&
    !sp.shadowDirtyDue({ sinceLastMs: 100, streamingBusy: false, frameEmaMs: 40 }));
  // Scenery installs pace on strained frames; urgent ground
  // (underfoot/arrival/void/near) never waits.
  check("streamPerf settled: scenery installs pace, urgent never waits",
    !sp.sceneryInstallDue({ rectDistM: 420, underfoot: false, arrivalBoost: false, voidRecovery: false, frameEmaMs: 40, sinceLastInstallMs: 100 }) &&
    sp.sceneryInstallDue({ rectDistM: 420, underfoot: false, arrivalBoost: false, voidRecovery: false, frameEmaMs: 40, sinceLastInstallMs: 400 }) &&
    sp.sceneryInstallDue({ rectDistM: 420, underfoot: true, arrivalBoost: false, voidRecovery: false, frameEmaMs: 40, sinceLastInstallMs: 0 }) &&
    sp.sceneryInstallDue({ rectDistM: 420, underfoot: false, arrivalBoost: false, voidRecovery: true, frameEmaMs: 40, sinceLastInstallMs: 0 }) &&
    sp.sceneryInstallDue({ rectDistM: 120, underfoot: false, arrivalBoost: false, voidRecovery: false, frameEmaMs: 40, sinceLastInstallMs: 0 }) &&
    sp.sceneryInstallDue({ rectDistM: 420, underfoot: false, arrivalBoost: false, voidRecovery: false, frameEmaMs: 16, sinceLastInstallMs: 0 }));
  // Far-tile detail rests past 340 m with hysteresis; phone
  // behaviour is the shipped one.
  check("streamPerf settled: far detail LOD hysteresis, phone untouched",
    sp.detailLodShown({ rectDistM: 200, wasShown: true, phoneOrLowPower: false }) &&
    !sp.detailLodShown({ rectDistM: 420, wasShown: true, phoneOrLowPower: false }) &&
    sp.detailLodShown({ rectDistM: 320, wasShown: true, phoneOrLowPower: false }) &&
    !sp.detailLodShown({ rectDistM: 320, wasShown: false, phoneOrLowPower: false }) &&
    sp.detailLodShown({ rectDistM: 280, wasShown: false, phoneOrLowPower: false }) &&
    sp.detailLodShown({ rectDistM: 900, wasShown: false, phoneOrLowPower: true }));
  check("streamPerf settled wiring: merge partition, LOD, pacing, census",
    game.includes("detail ? 1 : 0].join") &&
    game.includes("tagDesktopDetail(mesh)") &&
    game.includes("detailLodShown({") &&
    game.includes("sceneryInstallDue({") &&
    game.includes("shadowDirtyDue({") &&
    game.includes("drawnEstimate") &&
    game.includes("tile.detailMeshes = detailMeshes"));
  // Owner clue, same pass: small textured sign faces and
  // steam sprites submitted alone. Marquee/screen/subway
  // faces and street blades atlas per tile with caps; steam
  // is one instanced billboard mesh per tile.
  check("settled signs: atlas flushes, caps, instanced steam",
    game.includes("yield* flushSignAtlas(screenQuads, true)") &&
    game.includes("yield* flushSignAtlas(streetQuads, false)") &&
    game.includes("screenQuads.length >= (phone || lowPower ? 34 : 52)") &&
    game.includes("marquees >= (phone || lowPower ? 16 : 26)") &&
    game.includes("const bladeCap = phone || lowPower ? 64 : 110") &&
    game.includes("steam.puffs.push({") &&
    game.includes("new THREE.InstancedMesh(\n          geo, shared.steam, steam.puffs.length)") &&
    !game.includes("puff.sprite"));
  // Owner draw-layer isolation: props 3,259 of 3,341 calls,
  // noRender 120 fps js 5.3. Small instanced furniture rests
  // far; census attributes by the same layers.
  check("settled props: far furniture rests, census by layer",
    game.includes("mesh.userData.farProp = true") &&
    game.includes("object.userData.farProp") &&
    game.includes("drawn.layers.props += calls") &&
    game.includes("drawn.shadowCasters += calls") &&
    game.includes("topMaterialKinds"));
  check("renderMode: auto default, legacy migration, webgl never allocates",
    rm.parseRendererMode(null) === "auto" &&
    rm.parseRendererMode("on") === "webgpu" &&
    rm.parseRendererMode("off") === "webgl" &&
    rm.parseRendererMode("auto") === "auto" &&
    rm.rendererAttemptsWebGpu({ mode: "auto", eligible: true, forceOff: false }) &&
    !rm.rendererAttemptsWebGpu({ mode: "auto", eligible: false, forceOff: false }) &&
    !rm.rendererAttemptsWebGpu({ mode: "webgl", eligible: true, forceOff: false }) &&
    !rm.rendererAttemptsWebGpu({ mode: "webgpu", eligible: true, forceOff: true }));
  check("renderMode: measured world-pixel ceiling and scaler range",
    rm.desktopHomePixelRatio({ areaCssPx: 1728 * 1117, devicePixelRatio: 2 }) <= 1.1 &&
    rm.desktopHomePixelRatio({ areaCssPx: 800 * 600, devicePixelRatio: 2 }) <= 1.36 &&
    rm.dynamicPixelFloor({ homeRatio: 1.05, phoneOrLowPower: false }) === 0.65 &&
    rm.dynamicPixelFloor({ homeRatio: 1.35, phoneOrLowPower: true }) === 0.72 &&
    rm.dynamicPixelStep(60) > rm.dynamicPixelStep(20));
  check("renderMode: location density sparse residential, crowded commercial",
    rm.locationDensity({ residentialShare: 0.8, commercialShare: 0.05, places: 10 }).ped < 0.7 &&
    rm.locationDensity({ residentialShare: 0.05, commercialShare: 0.6, places: 40 }).ped > 1 &&
    game.includes("locationDensity({") &&
    game.includes("detailGovernorOff = true"));
}

{
  // Option 2 architecture budgets (renderBudget.ts;
  // docs/perf/BIKE-NYC-MEASUREMENTS.md): ceilings derived from
  // owner Bike NYC evidence + our profiler, judged on owner
  // devices. Recursive static merge enforces the call ceiling;
  // proxy realism rides merged batches.
  const rb = await import("../client/src/renderBudget");
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  const phoneBudget = rb.renderBudget({ phoneOrLowPower: true, desktopGloss: false });
  const deskBudget = rb.renderBudget({ phoneOrLowPower: false, desktopGloss: true });
  check("renderBudget: tier ceilings ordered and bounded",
    phoneBudget.drawCalls === 650 && deskBudget.drawCalls === 950 &&
    phoneBudget.programs < deskBudget.programs &&
    phoneBudget.streamingMs === 4 && deskBudget.streamingMs === 6 &&
    phoneBudget.backingMpx < deskBudget.backingMpx);
  check("renderBudget verdict: over named, missing never convicts",
    rb.budgetVerdict(phoneBudget, { drawCalls: 3456, programs: 141 }).over.length === 2 &&
    rb.budgetVerdict(phoneBudget, { drawCalls: 600 }).within &&
    rb.budgetVerdict(phoneBudget, {}).within &&
    rb.budgetVerdict(phoneBudget, { jsMs: null, streamingMs: 3 }).within);
  const eligible = {
    isMesh: true, isInstanced: false, isSpriteOrPointsOrLine: false,
    referenced: false, transparent: false, multiMaterial: false,
    sharedGeometry: false, hasUserData: false,
    ancestorHasUserData: false, ancestorInvisible: false,
    hasPositionAndNormal: true, geometryGroups: 0,
  };
  check("renderBudget merge eligibility: static opaque only",
    rb.staticMergeEligible(eligible) &&
    !rb.staticMergeEligible({ ...eligible, referenced: true }) &&
    !rb.staticMergeEligible({ ...eligible, transparent: true }) &&
    !rb.staticMergeEligible({ ...eligible, isInstanced: true }) &&
    !rb.staticMergeEligible({ ...eligible, ancestorHasUserData: true }) &&
    // Settled Times Square (3,535 calls): single-group
    // primitives and shared geometry merge; multi-group does not.
    rb.staticMergeEligible({ ...eligible, sharedGeometry: true }) &&
    rb.staticMergeEligible({ ...eligible, geometryGroups: 1 }) &&
    !rb.staticMergeEligible({ ...eligible, geometryGroups: 2 }));
  check("renderBudget wiring: recursive merge, census, proxy realism",
    game.includes("staticMergeEligible({") &&
    game.includes("sceneCensus: sceneCensus()") &&
    game.includes("budgetVerdict(budget, {") &&
    game.includes("proxyTrees") &&
    game.includes("Cornice shadow line") &&
    game.includes("desktopHomePixelRatio({"));
  const bike = await Bun.file("docs/perf/BIKE-NYC-MEASUREMENTS.md").text().catch(() => "");
  check("perf docs: Bike NYC measurements honest about sandbox limits",
    bike.includes("WebGL domain policy") &&
    bike.includes("55 fps") && bike.includes("59 fps") &&
    bike.includes("unverified until then") &&
    bike.includes("Clean-base disposition"));
  const characterSrc = readFileSync(
    new URL("../client/src/characterModel.ts", import.meta.url), "utf8");
  check("option2 realism: cars and characters, same instanced parts",
    game.includes("segmented LED projectors") &&
    game.includes("tread blocks around the circumference") &&
    game.includes("const glass = extrudedProfile(profile.glass") &&
    game.includes("createSkinnedCharacter(characterAtlasTexture(), cityEnvironment())") &&
    characterSrc.includes("envMapIntensity: 0.5"));
}

clearInterval(keepAlive);
console.log(`guards.check: ${checks} checks passed`);
