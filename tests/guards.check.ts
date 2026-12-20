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

clearInterval(keepAlive);
console.log(`guards.check: ${checks} checks passed`);
