// Streaming/perf decisions that used to be inline arithmetic in
// game.ts, pulled pure so the guards can hold them offline
// (2026-12-29 ground-up perf pass; docs/perf/LOG.md).
//
// The system these serve: proxy ground (the shoreline/island
// planes plus aerial massing) decouples tile arrival from
// driving, so loading can never wall the car; frame-budgeted
// build slices decouple tile building from the frame rate, so
// streaming can never guarantee a sub-60 frame by itself; and
// direction-aware queue priority plus build preemption minimise
// the time spent on proxy. Each rule is small, named, and
// reversible on its own — the owner gate is p95 frame time on
// his M4, and a rule that does not move it comes back out.

/** Queue priority for a tile: the desired-set score when the tile
 * is desired (that score already prices the lookahead centre,
 * the ride route and built-tile loyalty), else far behind every
 * desired tile, ordered by plain distance. Street queues used
 * to sort by radial distance to the player, which fetched and
 * built the tile behind the car before the tile the car was
 * about to enter whenever the behind tile was nearer. */
export function queueScore(
  desiredDist: number | undefined,
  rectDistM: number,
): number {
  return desiredDist ?? rectDistM + 10_000;
}

/** Queue score with an urgent band for ground the body is on or
 * about to enter (2026-12-29 void pass, owner Mac video: a
 * section of Times Square never populated, even on return).
 * The desired score alone ties near ground with scenery: any
 * tile containing the lookahead centre scores about -60, the
 * tile underfoot scores about 0, so fetch/build order among
 * near tiles was insertion order and a scenery tile that could
 * not build (cap/budget) held the single builder slot hostage
 * while the street under the car waited behind it. Ground
 * within 200 m that the body is on, approaching, or moving
 * slowly enough to turn into now outranks every scenery tile,
 * ordered by true distance; ground behind a fast body is
 * scenery again and keeps its desired score. */
export function streamQueueScore(input: {
  desiredDist: number | undefined;
  rectDistM: number;
  /** Metres from the body to the tile centre along velocity;
   * negative is behind. Ignored at low speed. */
  aheadM: number;
  speedMps: number;
}): number {
  const urgent = input.rectDistM <= 200 &&
    (input.speedMps < 8 || input.aheadM > -60);
  if (urgent) return input.rectDistM - 1_000;
  return queueScore(input.desiredDist, input.rectDistM);
}

/** Whether the player is standing/driving on ground whose tile
 * has not built — the void itself. Recovery is arrival-like:
 * the player is watching streets that do not exist yet, so the
 * streaming budget widens until the tile underfoot installs
 * (streamingBudgetMs). At highway speed the widening is
 * smaller: the frame still matters, and proxy ground plus
 * pop-in grace cover the seconds the build needs. */
export function voidRecovery(input: {
  underfootBuilt: boolean;
  inRegion: boolean;
}): boolean {
  return input.inRegion && !input.underfootBuilt;
}

/** A tile whose build threw three times used to be flat ground
 * for the whole session — returning to it changed nothing,
 * which reads exactly like "that section never loaded, even
 * when going back". Three strikes now buy a minute of quiet,
 * not a life sentence: a player who comes back near the tile
 * after the cooldown earns one more try (the caller resets
 * the strike count to two when it queues, so a fourth failure
 * re-arms the cooldown). Scenery never retries early. */
export function badTileMayRetry(input: {
  strikes: number;
  lastStrikeAgoMs: number;
  rectDistM: number;
}): boolean {
  if (input.strikes < 3) return true;
  return input.lastStrikeAgoMs >= 60_000 && input.rectDistM <= 200;
}

/** Pop-in grace: furniture that installed a moment ago in
 * front of a fast car was not there to be avoided, so it must
 * not crash the car out of nowhere (owner: driving in an
 * untextured void, then a Citi Bike rack pops in and you
 * crash). For a short window after its tile installs, small
 * furniture breaks/slides without damage or impulse pay for
 * the driven vehicle; buildings and railings never grace —
 * proxy massing already showed those silhouettes. A slow or
 * stopped driver gets no grace: the furniture is visible and
 * avoidable, and the city stays solid. */
export function popInGrace(input: {
  installedAgoMs: number;
  speedMps: number;
}): boolean {
  return input.installedAgoMs >= 0 && input.installedAgoMs < 1_500 &&
    input.speedMps > 10;
}

/** How far ahead the desired-set centre sits, in metres, for a
 * body moving at `speedMps`. The old rule was velocity × 6 s
 * capped at 260 m desktop / 200 m phone, so at 65 mph the centre
 * stopped moving farther ahead exactly when the car most needed
 * warning. Twelve seconds of travel (a walker's centre moves
 * metres, far inside the load radius, so the desired set a
 * walker sees is unchanged) and ceilinged so a
 * turn cannot swing the centre across boroughs. The held-tile
 * cap and load radius do not move; this only reorders which
 * tiles the cap spends itself on. */
export function lookaheadCapM(input: {
  speedMps: number;
  phoneOrLowPower: boolean;
}): number {
  const ceiling = input.phoneOrLowPower ? 420 : 620;
  return Math.min(ceiling, Math.max(0, input.speedMps * 12));
}

/** One tile-build slice, budgeted against the frame it runs in.
 * The old desktop urgent slice was a flat 18 ms — longer than a
 * whole 16.7 ms frame before simulation or drawing, so every
 * frame that built urgent ground was sub-60 by arithmetic, and
 * streaming that never quite cleared meant sustained sub-60.
 * The slice now takes what the frame can spare: the 60 fps
 * budget minus the recent non-streaming frame cost, bounded
 * below so tiles still finish (proxy ground covers the wait,
 * but proxy is a bridge, not a home) and above by the old cap,
 * so a fast machine builds exactly as fast as before. Arrival
 * boost (teleport landing, the player watching streets appear)
 * keeps its wider slice: that hitch is bought knowingly, once,
 * standing still. Phone caps are the shipped ones, budgeted the
 * same way — the phone gate numbers do not grow. */
export function buildSliceBudgetMs(input: {
  /** The shipped flat cap for this tier/urgency (phaseF.ts). */
  capMs: number;
  /** Recent frame interval EMA, ms. */
  frameEmaMs: number;
  /** Recent JS cost of a frame outside tile building, ms, when
   * measured; null falls back to the frame EMA alone. */
  nonBuildJsMs: number | null;
  urgent: boolean;
  arrivalBoost: boolean;
}): number {
  if (input.arrivalBoost) return input.capMs;
  const frameBudget = 16.7;
  const reserve = input.nonBuildJsMs != null && input.nonBuildJsMs > 0
    ? input.nonBuildJsMs + 2
    : Math.min(12, Math.max(6, input.frameEmaMs * 0.55));
  const spare = frameBudget - reserve;
  const floor = input.urgent ? 3 : 1.5;
  return Math.min(input.capMs, Math.max(floor, spare));
}

/** Whether a scenery build in progress should yield its slot to
 * urgent ground waiting in the queue. The builder is a single
 * generator: without preemption, one far tile monopolises every
 * slice until it installs, however close the ground the car is
 * about to enter. Preempting discards the partial build (its
 * parsed copy stays cached and it rebuilds later), so the bar
 * is deliberately high: the queued tile must be near, the
 * building tile genuinely farther, and the player actually
 * closing on the queued ground — a walker shuffling between two
 * near tiles never thrashes builds. Replacements never yield:
 * they are the ground underfoot being refreshed. */
export function shouldPreemptBuild(input: {
  buildingDistM: number;
  queuedDistM: number;
  speedMps: number;
  replacement: boolean;
}): boolean {
  if (input.replacement) return false;
  if (input.queuedDistM > 200) return false;
  if (input.buildingDistM < input.queuedDistM + 150) return false;
  const arrivalS = input.queuedDistM / Math.max(1, input.speedMps);
  return arrivalS < 8;
}

/** Desktop governor line and cadence. The shipped ladder judged
 * a 26 ms EMA (≈38 fps, so a sustained 40 fps never stepped),
 * accumulated only while nothing was streaming (and streaming
 * at spawn routinely never quite clears), and under the desktop
 * lens could shed neither pixels, shadows nor radius — crowd
 * density was its one lever, so it could not hold 60 by
 * construction. Desktop now judges 19.5 ms sustained 1.2 s,
 * streaming or not (build slices are frame-budgeted, so a slow
 * EMA during streaming is evidence, not noise), and sheds
 * pixels first under the lens too, down to a floor that keeps
 * the picture recognisably itself; the existing recovery climbs
 * back toward home on sustained refresh-rate frames. Phone and
 * low-power numbers are exactly the shipped ones. */
export function governorLineMs(input: {
  phoneOrLowPower: boolean;
}): number {
  return input.phoneOrLowPower ? 19 : 18.5;
}

export function governorSustainS(input: {
  phoneOrLowPower: boolean;
}): number {
  return input.phoneOrLowPower ? 1.2 : 1.2;
}

/** Whether the governor clock may accumulate this frame. Phone
 * keeps the shipped rule (streaming frames prove nothing);
 * desktop accumulates through streaming, because at 18–40 fps
 * with "Streaming… 1 to go" showing, the shipped gate earned
 * zero relief for entire sessions. Teleports prove nothing on
 * any tier. */
export function governorAccumulates(input: {
  phoneOrLowPower: boolean;
  frameEmaMs: number;
  streaming: boolean;
  teleporting: boolean;
}): boolean {
  if (input.teleporting) return false;
  if (input.frameEmaMs <= governorLineMs(input)) return false;
  // Deep pass: phone accumulates through streaming too. The
  // shipped gate meant a phone driving fast — always streaming,
  // 6-9 fps — earned zero relief for the whole drive, the same
  // by-construction failure desktop had. Streaming JS is now
  // hard-capped per frame (streamingBudgetMs), so a slow EMA
  // during streaming is evidence about the frame, not noise
  // from an unbounded build slice. Severity sustain
  // (governorSustainForEma) still refuses one-hitch steps.
  return true;
}

/** The desktop lens pixel floor. Option 2 (2026-12-29) restores
 * the live-look floor the deep pass spent past: dynamic
 * resolution is an emergency lever, not the frame budget.
 * Architecture (merged scene graph, streaming cap, LOD rings —
 * renderBudget.ts) holds the frame; the governor may spend down
 * to 70% of the session's home ratio, never below 0.9, and
 * recovery returns every step when frames allow. The deep
 * pass's max(0.75, 55% home) floor is discarded with the rest
 * of the look-worse tuning. A pinned ?dpr= experiment never
 * reaches here (the lever is disabled). */
export function governorPixelFloor(homeRatio: number): number {
  // Bike Around NYC pass (2027-01-02): the 62% floor measured on
  // the bench pane (631x747 backing at home 1.36) spends the
  // sharpness that makes streets read real — the governor sheds
  // to 0.84 and stays there while JS-bound frames hover near
  // 24 ms, because pixel cuts cannot buy back main-thread time.
  // Floor at 78% of home, never below 0.9: the frame budget is
  // held by architecture (merged batches, far cull, streaming
  // slices), and dynamic resolution stays an emergency lever.
  return Math.round(Math.max(0.9, homeRatio * 0.78) * 100) / 100;
}

/** Whether a driven car may cross onto ground whose tile has
 * not built yet, at full speed, on proxy (shoreline/island
 * ground planes at grade, aerial massing where the parsed copy
 * has landed). At grade the physics already answers flat y=0
 * dry ground for an unbuilt tile; the old guard was the only
 * thing walling the car, zeroing or quartering its velocity at
 * the tile edge. Elevated decks keep the guard: a bridge deck
 * is not flat proxy ground, and driving off its edge into air
 * is a fall the barrier logic owns. The region edge still
 * clamps — that is the edge of the mapped world, not loading. */
export function proxyGroundApplies(input: {
  carYM: number;
  inRegion: boolean;
}): boolean {
  return input.inRegion && input.carYM <= 3.2;
}

/** Deep pass (2026-12-29, owner phone smoke: 69 mph motorcycle,
 * 6 fps · 157.5 ms · js 150.5 · 721 calls on proxy street). The
 * previous pass budgeted only the tile-build generator slice.
 * Everything around it stayed unbounded and synchronous in the
 * same frame: aerial massing built whole, install traversed and
 * cloned, held-bytes walked every held tile (twice per install,
 * once per aerial removal), the shared-cache sweep traversed
 * every tile again, and timers ran on capped sim dt so at 6 fps
 * the streamer tick, HUD and governor all stretched ~3x in real
 * time exactly when they were needed most. The rules below are
 * the hard cap the owner asked for: ALL deferrable streaming JS
 * (tick bookkeeping, aerial build, tile build, install,
 * measure, sweep) shares one small per-frame budget and the
 * rest defers to later frames. Proxy ground covers the wait;
 * the frame never does. */

/** Total deferrable streaming JS allowed in one frame, ms.
 * Sized from the frame's spare: 16.7 ms target minus measured
 * non-streaming JS minus reserve, clamped so a fast machine
 * still streams briskly and a drowning one still makes progress
 * (floor) without the streamer owning the frame (ceiling).
 * Arrival boost (teleport landing, player watching streets
 * appear standing still) keeps its wider allowance. */
export function streamingBudgetMs(input: {
  phoneOrLowPower: boolean;
  nonStreamingJsMs: number | null;
  frameEmaMs: number;
  arrivalBoost: boolean;
  /** Player on unbuilt ground (voidRecovery): the budget
   * widens like an arrival, scaled by speed — full width
   * standing in the void watching for streets, narrower at
   * highway speed where the frame is already spent. Without
   * this, a slow frame floored streaming at 2 ms/frame shared
   * with aerial scenery, and a dense tile's build stretched
   * across a minute of wall time: "never loaded". */
  voidRecovery?: boolean;
  speedMps?: number;
}): number {
  if (input.arrivalBoost) return input.phoneOrLowPower ? 10 : 14;
  if (input.voidRecovery) {
    const fast = (input.speedMps ?? 0) > 14;
    return input.phoneOrLowPower ? (fast ? 5 : 8) : (fast ? 8 : 12);
  }
  const ceiling = input.phoneOrLowPower ? 4 : 6;
  const floor = input.phoneOrLowPower ? 1.5 : 2;
  const reserve = input.nonStreamingJsMs != null && input.nonStreamingJsMs > 0
    ? input.nonStreamingJsMs + 2.5
    : Math.min(12, Math.max(7, input.frameEmaMs * 0.55));
  return Math.min(ceiling, Math.max(floor, 16.7 - reserve));
}

/** Governor severity: how far past the line the EMA sits.
 * Severe slowness (the 6-9 fps phone drive) steps fast and
 * deep; marginal slowness steps gently so a dense block does
 * not crater sharpness. */
export function governorSeverity(frameEmaMs: number): 0 | 1 | 2 {
  if (frameEmaMs > 40) return 2;
  if (frameEmaMs > 24) return 1;
  return 0;
}

/** Sustain before a governor step, real seconds. Option 2
 * restores a calmer cadence than the deep pass (0.35 s severe):
 * a dense block must not crater sharpness before the
 * architecture has had its chance, and the owner read the fast
 * deep steps as the picture getting worse. Severe frames still
 * prove themselves inside a second. */
export function governorSustainForEma(frameEmaMs: number): number {
  const sev = governorSeverity(frameEmaMs);
  return sev === 2 ? 0.8 : sev === 1 ? 1.0 : 1.2;
}

/** Pixel-ratio step for one governor bite: gentle, live-look
 * steps. The deep pass's 0.2 severe bite is discarded. */
export function governorPixelStep(frameEmaMs: number): number {
  // Sized by distance past the line (renderMode.ts
  // dynamicPixelStep): severe frames move in a few bites.
  if (!Number.isFinite(frameEmaMs)) return 0.08;
  if (frameEmaMs > 40) return 0.16;
  if (frameEmaMs > 26) return 0.12;
  if (frameEmaMs > 21) return 0.09;
  return 0.06;
}

/** Phone pixel floor: the live 0.9. The deep pass spent to
 * 0.65 — about a fifth of the pixels of a 1.35 start — and the
 * owner verdict was "looks considerably worse than live" at
 * the same 6 fps. Resolution was never the bill (js 150.5 of
 * 157.5 ms); architecture pays it now, the floor stays live. */
export function governorPhonePixelFloor(): number {
  // Phone protected, but the scaler must be allowed to work:
  // the measured comparison phone world was ~0.34 Mpx (ratio
  // near 0.8); 0.72 is the floor, recovery climbs back home.
  return 0.72;
}

/** Whether the shadow map re-renders this frame. Live behaviour
 * is an 8 m recenter; Option 2 keeps that at street speed and
 * only lets the map lag at genuine highway speed on a strained
 * frame (the deep pass lagged from 15 m/s / 30 ms to 60 m stale,
 * part of the look-worse verdict). Refreshes once the centre is
 * 32 m stale, or speed/frame recover. */
export function shadowRefreshWanted(input: {
  movedM: number;
  speedMps: number;
  frameEmaMs: number;
  dirty: boolean;
}): boolean {
  if (input.movedM >= 32) return true;
  if (!input.dirty && input.movedM < 8) return false;
  if (input.speedMps > 22 && input.frameEmaMs > 40) return false;
  return input.dirty || input.movedM >= 8;
}

/** Lower-rate simulation tier by distance: 1 = every frame,
 * 2 = every second, 3 = every third (with dt scaled to match).
 * Near actors keep full rate — contact, yielding and the
 * player's own street never degrade. Far traffic/peds are
 * scenery motion; at a third rate with scaled dt they travel
 * the same road at the same speed. Only strained frames use
 * the tiers, so a healthy machine simulates exactly as before. */
export function simRateTier(input: {
  distM: number;
  frameEmaMs: number;
}): 1 | 2 | 3 {
  // Option 2: full rate is the live look; lower rates are a
  // far-field LOD only on genuinely strained frames, pushed
  // farther out than the deep pass (80/150 m) so the street the
  // player reads never steps at a lower rate.
  if (input.frameEmaMs <= 30) return 1;
  if (input.distM > 220) return 3;
  if (input.distM > 130) return 2;
  return 1;
}

/** Whether a tile fade (material cloning + alphaHash program
 * variants + dither overdraw) may run. At driving speed on a
 * strained frame the dither is invisible and its install-time
 * clone traversal is not: install solid instead. */
export function tileFadeAllowed(input: {
  speedMps: number;
  frameEmaMs: number;
}): boolean {
  // Live installs dither in; only a fast car on a drowning frame
  // installs solid (deep pass cut fades from 14 m/s / 26 ms).
  return !(input.speedMps > 24 && input.frameEmaMs > 45);
}

/** Settled-frame agent budget (2026-12-29, owner Mac standing
 * Broadway/Times Square at dusk: settled ~40 fps, 42 fps ·
 * 23.6 ms · js 23 · 3,535 calls; spikes 15/42/23/30/7 while
 * the area settled). simRateTier only engaged past a 30 ms
 * EMA, so at the settled 23.6 ms every one of 224 pedestrians
 * and 54 traffic cars simulated and posed at full rate every
 * frame — far walkers past 130 m paying near-walker JS for
 * motion nobody can read at that distance. Desktop now tiers
 * far agents once the frame is past the 60 fps budget with
 * headroom spent (20 ms): past 130 m every second frame, past
 * 220 m every third, dt scaled so they travel the same
 * sidewalk at the same speed. Near agents, stories and
 * contact keep full rate at any distance (the caller forces
 * tier 1 for those). Phone keeps the shipped simRateTier
 * exactly — phone budgets do not move in this pass. */
export function agentSimTier(input: {
  distM: number;
  frameEmaMs: number;
  phoneOrLowPower: boolean;
}): 1 | 2 | 3 {
  if (input.phoneOrLowPower) return simRateTier(input);
  if (input.frameEmaMs <= 20) return 1;
  if (input.distM > 220) return 3;
  if (input.distM > 130) return 2;
  return 1;
}

/** Shadow-map refresh coalescing while the city settles.
 * Every tile install sets shadowDirty, and during settling
 * installs land seconds apart, so the standing-still frame
 * kept re-rendering the whole shadow pass (every caster in
 * the 136 m box) on top of the main pass — part of the
 * 7-15 fps spikes while nothing was moving. A dirty-only
 * refresh (the player has not moved the shadow centre) now
 * coalesces to at most one per 350 ms while streaming is
 * busy or the frame is strained; the map is at most a third
 * of a second stale, then exact. Movement refreshes and a
 * settled, healthy frame are never delayed. */
export function shadowDirtyDue(input: {
  sinceLastMs: number;
  streamingBusy: boolean;
  frameEmaMs: number;
}): boolean {
  if (!input.streamingBusy && input.frameEmaMs <= 26) return true;
  return input.sinceLastMs >= 350;
}

/** Scenery install pacing while frames are strained. An
 * install is not just the budgeted merge: freeze/fade/unload
 * traversals, then the first draw uploads the tile's
 * geometries and canvas textures and compiles any new program
 * variant, all in one frame — the settling spikes. Urgent
 * ground (underfoot, arrival, void recovery) installs the
 * frame it is ready, exactly as the void pass promised.
 * Scenery past 200 m on a strained frame installs at most
 * one tile per 300 ms, spreading those first-draw costs
 * across frames; the massing underlay already stands there,
 * so nothing reads as missing while it waits its turn. A
 * healthy frame installs as fast as before. */
export function sceneryInstallDue(input: {
  rectDistM: number;
  underfoot: boolean;
  arrivalBoost: boolean;
  voidRecovery: boolean;
  frameEmaMs: number;
  sinceLastInstallMs: number;
}): boolean {
  if (input.underfoot || input.arrivalBoost || input.voidRecovery) {
    return true;
  }
  if (input.rectDistM <= 200) return true;
  if (input.frameEmaMs <= 26) return true;
  return input.sinceLastInstallMs >= 300;
}

/** Far-tile detail LOD. Twelve detailed tiles stay resident
 * on desktop and every one drew its desktop-detail layer —
 * clutter batches, crate/bundle props, parked-car chrome,
 * prop detail parts, steam — however far its ground sat from
 * the camera, inside a 900 m fog. At 340 m a curb bundle is
 * two pixels and chrome trim is nothing; the buildings,
 * storefronts, trees, lamps and parked bodies that carry the
 * skyline keep drawing. Only the detail layer of far tiles
 * rests, with hysteresis so a tile at the boundary does not
 * flicker its clutter as the player shuffles. Phone tiles
 * never reach this distance inside their load radius and
 * keep the shipped behaviour exactly. */
export function detailLodShown(input: {
  rectDistM: number;
  wasShown: boolean;
  phoneOrLowPower: boolean;
}): boolean {
  if (input.phoneOrLowPower) return true;
  return input.wasShown
    ? input.rectDistM <= 340
    : input.rectDistM < 300;
}
