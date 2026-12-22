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
import { Actions, ensureTile } from "../server/src/actions";
import { cacheTileAnswer, clearTileAnswers, dropTileAnswer, tileAnswerCache, tileAnswerGeneration, tileAnswerKey } from "../server/src/tileAnswers";
import { chooseDodgeOffset, chooseLaneChangeOffset, dodgeCandidates, dodgeCorridorClear, dodgeOffsetAt, laneChangeGoals, laneMirrorClear, queuePatienceS, type DodgeCircle, type DodgeSample } from "../client/src/rideDodge";
import { AIRPORTS, approachFloor, runwayFrame, safeFloor, safeFloorAt, stepFlight, stickClimb } from "../client/src/flight";
import { streetFoodOdds } from "../client/src/combat";
import {
  aerialFitsBudget, aerialLodWanted, altitudeShadowBudget, flightViewBudget, streamEvictionScore,
  tileYieldsBudget, TRAM_NEAR,
} from "../client/src/altitudeView";
import {
  deployParachute, keepParachuteOut, parachuteEligibility, stepParachute,
} from "../client/src/parachute";
import { buildingCacheKey } from "../server/src/building";
import { CELL_COVERAGE, nearestFirst, sanitationCell } from "../server/src/nearby";
import { z } from "zod";
import { readFileSync } from "node:fs";
import { SEATED_ACTIONS, serviceStaging } from "../client/src/visibleActions";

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
  check("street shadow budget unchanged",
    street.half === 90 && street.far === 520 && street.normalBias === 0.55 && street.moveAt === 8);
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
    check("desktop crowns are dense cards; phone card counts never moved",
      fol.leafCardCount("park", false) === 4 && fol.leafCardCount("street", false) === 4 &&
      fol.leafCardCount("pine", false) === 3 && fol.leafCardCount("shrub", false) === 3 &&
      fol.leafCardCount("park", true) >= 20 &&
      (desk.getAttribute("position").count) >= (phoneGeo.getAttribute("position").count) * 5);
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
  check("the lens never sharpens the sky into pixelated clouds",
    pp.sharpenAmount(1100, 0) === 0 && pp.sharpenAmount(900, 0) === 0 &&
    pp.sharpenAmount(20, 0) === 1 && pp.sharpenAmount(20, 0.66) < 0.4 &&
    pp.sharpenAmount(Number.NaN, 0) === 0);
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
    fol.PINE_TIERS.length * fol.leafCardCount("pine", true) === 120 &&
    fol.PINE_TIERS.length * fol.leafCardCount("pine", false) === 18 &&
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
  // Camera south of the player looks north; a throw goes north.
  const north = aim.cameraAim(0);
  check("a throw goes where the camera looks, never behind the player",
    Math.abs(north.x) < 1e-9 && north.z === -1 &&
    aim.cameraAim(Math.PI).z === 1 &&
    [0, 1.1, 2.6, -2.2, Math.PI].every((yaw) => {
      const a = aim.cameraAim(yaw);
      return a.x * Math.sin(yaw) + a.z * Math.cos(yaw) < -0.999 &&
        Math.abs(Math.sin(aim.aimYaw(a)) - a.x) < 1e-9;
    }));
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
    game.includes("conflictPairs.push") &&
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
    game.includes("0.96 - duck * 0.34") && game.includes("const thigh = -1.12 + tip * 0.24, knee = 1.78 - tip * 0.4") &&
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
    pointerLockLook(0, 0.1, 0, -5000).camPitch === 0.04 &&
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

{ // Interior furniture is solid where it is drawn (2026-12-21): the
  // church altar had no collider, six metre pews had a 1.5 m circle,
  // the congregation stood in the altar and the fallback chair was
  // placed inside it.
  const game = readFileSync(new URL("../client/src/game.ts", import.meta.url), "utf8");
  check("the altar and every pew are solid rectangles with real seats",
    game.includes("solidRect(0,-6,2.3,0.68);") &&
    game.includes("solidRect(x,z+0.02,3.05,0.48);") &&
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
    app.includes("pb-[max(0.6rem,env(safe-area-inset-bottom))] sm:pb-[max(1.2rem,env(safe-area-inset-bottom))]") &&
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
      // Balls rest on the court they are drawn on, all three courts.
      (game.match(/floor: ?INTERIOR_FLOOR\.inlay ?\+ ?0\.24/g) ?? []).length === 3 &&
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
      a.every((q) => q.r >= 0.035 && q.r <= 0.11 &&
        Math.hypot(q.dx, q.dz) <= 4.2 && q.tone >= 0 && q.tone <= 1) &&
      a.filter((q) => Math.hypot(q.dx, q.dz) < 2).length >= 6 &&
      // Fresh white to weathered grey, never paint-bright.
      ps.pigeonSpeckColor(0)[0] > ps.pigeonSpeckColor(1)[0] &&
      ps.pigeonSpeckColor(0)[0] <= 0.92 &&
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
      // Riding decks, air and water leave no prints behind.
      !st.shoeTrackAllowed({ ...base, transitKind: "train" }) &&
      !st.shoeTrackAllowed({ ...base, transitKind: "bus" }) &&
      !st.shoeTrackAllowed({ ...base, transitKind: "ferry" }) &&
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
  }
  check("phone title guide hides everything: full opaque sheet",
    app.includes('const titleGuideOpen = !started && compactHud && panel === "info"') &&
    // Full-screen opaque sheet, no scrim, no floating edge landing
    // on the doors; desktop keeps the tall floating panel.
    app.includes('"absolute inset-0 z-40 w-full overflow-x-hidden overflow-y-auto bg-[#0b0e1a]') &&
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

clearInterval(keepAlive);
console.log(`guards.check: ${checks} checks passed`);
