// Drive the opt-in in-game benchmark through Chrome's DevTools protocol.
// Start Chrome with --remote-debugging-port=19222 and an isolated profile.
import { mkdir, writeFile } from "node:fs/promises";

const out = process.argv[2] || "docs/perf/captures";
const base = process.env.BENCH_URL || "http://localhost:10000";
const endpoint = process.env.CDP_URL || "http://127.0.0.1:19222";
await mkdir(out, { recursive: true });
// The debugging port belongs to the isolated benchmark browser.
for (const old of await (await fetch(endpoint + "/json/list")).json()) {
  if (old.type === "page" && /^http:\/\/localhost:(10000|10001)\/\?bench=1/.test(old.url))
    await fetch(endpoint + "/json/close/" + old.id);
}
const tab = await (await fetch(endpoint + "/json/new?about:blank", { method: "PUT" })).json();
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let id = 0;
const pending = new Map();
const errors = [];
ws.onmessage = ({ data }) => {
  const msg = JSON.parse(data);
  if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error")
    errors.push(msg.params.args.map(a => a.value ?? a.description ?? "").join(" "));
  if (msg.method === "Runtime.exceptionThrown")
    errors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
  if (!msg.id) return;
  const p = pending.get(msg.id);
  if (!p) return;
  pending.delete(msg.id);
  if (msg.error) p.reject(Error(msg.error.message)); else p.resolve(msg.result);
};
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const n = ++id;
    pending.set(n, { resolve, reject });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
}
async function evaluate(expression) {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
const delay = ms => new Promise(r => setTimeout(r, ms));
await send("Page.enable");
await send("Runtime.enable");
const start = Date.now();
if (process.env.BENCH_PROFILE === "phone") {
  await send("Emulation.setDeviceMetricsOverride", { width: 430, height: 932, deviceScaleFactor: 3, mobile: true });
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await send("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });
}
await send("Page.navigate", { url: base + (process.env.BENCH_PATH || "/") + "?bench=1&perf=1&seed=" + (process.env.BENCH_SEED || "12345") });
let ready = false;
for (let i = 0; i < 180; i++) {
  try { ready = await evaluate("(() => { const m = window.__cityBench?.debug.bench.motion(); return !!m && (m.spawnReady ?? true); })()"); } catch {}
  if (ready) break;
  await delay(1000);
}
if (!ready) throw Error("Game did not initialize within 180 seconds");
const initializedMs = Date.now() - start;
const entry = await evaluate("window.__cityBench.debug.bench.motion()");
await evaluate(`(() => {
  for (const b of document.querySelectorAll("button")) {
    if (b.textContent.trim() === "Hide") {
      const panel = b.closest("section, aside");
      if (panel) panel.style.display = "none";
    }
  }
})()`);
async function screenshot(name) {
  const shot = await send("Page.captureScreenshot", { format: "png" });
  await writeFile(out + "/" + name + ".png", Buffer.from(shot.data, "base64"));
}
// Executed in the page so controls and frame collection stay on its clock.
async function route(spec) {
  const g = window.__cityBench;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const originLat = 40.758, originLon = -73.9855;
  const mx = 111320 * Math.cos(originLat * Math.PI / 180);
  const xy = ([lat, lon]) => ({ x: (lon-originLon)*mx, z: (originLat-lat)*111320 });
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  g.setMode("custom", spec.hour ?? 18.8, "2026-06-21");
  if (spec.start) {
    const p = xy(spec.start);
    // Restore is the game’s session placement path; a previous drive may
    // have earned heat, which must not cancel the next independent route.
    if (!await g.restorePlace(p.x, p.z)) throw Error("route placement failed");
  }
  const deadline = performance.now() + 3000;
  while (g.debug.bench.motion().streaming && performance.now() < deadline) await sleep(250);
  if (spec.crowd) {
    await sleep(1500);
    const shot = g.debug.bench.crowdShot();
    if (!shot) throw Error("No nearby crowd for capture");
    g.placePlayer(shot.x,shot.z,shot.yaw);
  } else if (spec.drive) {
    const p = xy(spec.start), t = xy(spec.points[0]);
    const s = g.debug.bench.roadPoint(p.x,p.z,spec.street,t.x-p.x,t.z-p.z);
    if (!s) throw Error("named road not found: " + spec.street);
    if (!g.debug.bench.prepareDrive(s.x,s.z)) throw Error("no parked car in loaded tile");
    g.debug.placeCar(s.x,s.z,Math.atan2(s.dx,s.dz),0);
    await sleep(600);
  } else if (spec.walk && spec.street) {
    const p = xy(spec.start), angle = spec.heading * Math.PI / 180;
    const dx = Math.sin(angle), dz = -Math.cos(angle);
    const road = g.debug.bench.roadPoint(p.x,p.z,spec.street,dx,dz);
    if (!road) throw Error("walking street not found: " + spec.street);
    let spot = null;
    for (const offset of [9,-9,12,-12,6,-6,15,-15]) {
      const x = road.x + road.dz * offset, z = road.z - road.dx * offset;
      const q = g.debug.probe(x,z);
      if (q.validFoot && !q.validCar && q.building == null) { spot = {x,z}; break; }
    }
    // Some mapped pedestrian plazas have no sidewalk segment. Walk on the
    // roadway there, as a player can, rather than skipping the route.
    if (!spot) {
      const q = g.debug.probe(road.x,road.z);
      if (q.validFoot && q.building == null) spot = {x:road.x,z:road.z};
    }
    if (!spot) {
      for (let r = 4; r <= 80 && !spot; r += 4) for (let a = 0; a < 16; a++) {
        const x = road.x + Math.cos(a*Math.PI/8)*r, z = road.z + Math.sin(a*Math.PI/8)*r;
        const q = g.debug.probe(x,z);
        if (q.validFoot && q.building == null) { spot = {x,z}; break; }
      }
    }
    if (!spot) throw Error("no walkable surface beside " + spec.street);
    g.placePlayer(spot.x,spot.z,Math.atan2(-road.dx,-road.dz));
  } else if (spec.start) {
    const s = g.debug.bench.motion();
    g.placePlayer(s.x,s.z,-(spec.heading || 0)*Math.PI/180);
  }
  g.debug.perf.reset();
  g.debug.bench.resetFrameSamples();
  const initial = g.debug.bench.motion();
  let prev = initial, distance = 0, maxSpeed = 0, peakQueue = 0, minPeds = Infinity;
  const t0 = performance.now();
  let target = 0;
  const wallBefore = g.debug.perf.wallHitCount();
  while (performance.now()-t0 < spec.seconds*1000) {
    if (spec.crash && !target && performance.now()-t0 > 1500) {
      g.debug.damageDriving(0.9);
      target = 1;
    }
    const s = g.debug.bench.motion();
    distance += Math.hypot(s.x-prev.x,s.z-prev.z); prev = s;
    maxSpeed = Math.max(maxSpeed,Math.abs(s.speed || 0));
    peakQueue = Math.max(peakQueue,s.streaming || 0);
    minPeds = Math.min(minPeds,s.peds);
    if (spec.drive) {
      const p = xy(spec.start), t = xy(spec.points[0]);
      const road = g.debug.bench.roadPoint(s.x,s.z,spec.street,t.x-p.x,t.z-p.z);
      if (road) {
        const qx = road.x + road.dx * 18, qz = road.z + road.dz * 18;
        g.setSteer(Math.max(-1,Math.min(1,-wrap(Math.atan2(qx-s.x,qz-s.z)-(s.car?.rot || 0))*1.4)));
      }
      g.setPedals(true,false);
    } else if (spec.walk) g.setJoystick(0,-1);
    await sleep(250);
  }
  g.setJoystick(0,0); g.setPedals(false,false); g.setSteer(0);
  const f = g.debug.bench.frameSamples().sort((a,b)=>a-b);
  const pct = p => f[Math.min(f.length-1,Math.floor(f.length*p))] ?? 0;
  const report = g.debug.perf.report();
  return { name: spec.name, elapsedMs: performance.now()-t0, distanceM: distance,
    maxSpeedMps: maxSpeed, peakQueue, minPeds, wallHits: g.debug.perf.wallHitCount()-wallBefore,
    frame: { count:f.length, p50:pct(.5),p95:pct(.95),p99:pct(.99),max:f.at(-1),
      longFrames:f.filter(x=>x>33.4).length }, snapshot:g.debug.bench.snapshot(), report };
}
const shots = [
  { name:"spawn-shot",start:[40.758,-73.9855],heading:0,hour:20.2,seconds:3 },
  { name:"times-square-shot",start:[40.7604,-73.9847],heading:200,hour:20.2,seconds:3 },
  { name:"seventh-shot",start:[40.7595,-73.9865],heading:340,hour:20.2,seconds:3 },
  { name:"brooklyn-shot",start:[40.6928,-73.9903],heading:90,hour:20.2,seconds:3 },
];
const specs = (process.env.BENCH_SHOTS ? shots.map(s => ({...s, crowd:!!process.env.BENCH_CROWD})) : [
  { name:"spawn", seconds:5 },
  { name:"broadway",start:[40.7614,-73.9847],street:"Broadway",heading:200,walk:true,seconds:15 },
  { name:"seventh",start:[40.7595,-73.9865],street:"7th Avenue",drive:true,points:[[40.77,-73.9905]],seconds:15 },
  { name:"crosstown",start:[40.7545,-73.985],street:"West 44th Street",drive:true,points:[[40.7545,-73.973]],seconds:15 },
  { name:"brooklyn",start:[40.6928,-73.9903],heading:90,walk:true,seconds:15 },
]).filter(s => !process.env.BENCH_ROUTES || process.env.BENCH_ROUTES.split(",").includes(s.name))
  .map(s => ({ ...s, hour: process.env.BENCH_HOUR ? Number(process.env.BENCH_HOUR) : s.hour,
    crash: !!process.env.BENCH_CRASH && !!s.drive,
    seconds: Number(process.env.BENCH_SECONDS) || s.seconds }));
const rows = [];
for (const spec of specs) {
  const row = await evaluate("(" + route.toString() + ")(" + JSON.stringify(spec) + ")");
  rows.push(row);
  await writeFile(out + "/results.json",JSON.stringify({ profile:process.env.BENCH_PROFILE || "desktop", seed:process.env.BENCH_SEED || "12345", initializedMs, spawnReadyAt:entry.spawnReadyAt, populatedAt:entry.populatedAt, errors, rows },null,2));
  console.log(spec.name,JSON.stringify(row.frame), "calls",row.snapshot.drawCalls,"distance",Math.round(row.distanceM));
  await screenshot(spec.name);
}
ws.close();
await fetch(endpoint + "/json/close/" + tab.id);
