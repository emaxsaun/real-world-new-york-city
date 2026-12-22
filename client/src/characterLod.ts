// Characters: the pure half. Who a person is lives in people.ts.
// The bodies are sculpted meshes (characterSculpt.ts, derived from
// the CC0 Quaternius Universal Base Characters — see DATA-SOURCES.md)
// wearing garment shells offset from the body surface. Faces are
// modeled — eyes, brows, beard and glasses are geometry, never a
// painted patch.
//
// How they render today (owner gate, 2026-12-22): the street crowd
// is ONE rendering path — instanced sculpt parts, one instanced
// mesh per body part for the whole crowd, the live build's crowd
// behavior — and the player plus every simplePerson is a skinned
// sculpted character. Phase D originally assigned street people
// between far parts, a mid VAT ring and a pooled near skeleton a
// few times a second; that assignment was the Times Square popping
// (it predated the sculpted bodies), so the tiers came out of the
// runtime. The budget/assignment/clip/VAT arithmetic below stays
// as guard-tested pure math for a future phase to build on — it
// must not be re-wired in a way that swaps a watched body.
//
// Nothing here imports three.js.

export type CharacterLod = "far" | "mid" | "near";
export type CharacterClip = "idle" | "walk" | "run";

export interface CharacterBudgets {
  /** Pooled skinned street people at once (player/simplePerson are
   * separate and already existed). */
  nearCap: number;
  /** Instanced VAT people at once. */
  midCap: number;
  /** Camera distance inside which a person wants the near pool. */
  nearDistance: number;
  /** Camera distance inside which a person wants the mid ring. */
  midDistance: number;
  /** Baked frames per VAT clip (idle/walk/run share the count). */
  vatFramesPerClip: number;
  /** Triangle ceilings the builders must hold (guard-checked). */
  nearTriangles: number;
  midTriangles: number;
}

export interface CharacterTierSignals {
  phone: boolean;
  lowPower: boolean;
  leanReduced: boolean;
  coarse: boolean;
  desktopGloss: boolean;
  /** Governor quality already spent, 0 (full) .. 1 (deepest cut the
   * crowd ladder reaches). Near/mid caps shrink with it; the far
   * crowd size itself is the governor's existing business. */
  qualitySpent: number;
}

const finite01 = (value: number): number =>
  Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

/** Per-tier caps. The lean numbers are the point: a 9th-gen iPad gets
 * four skinned neighbours and twenty VAT walkers, and the rings are
 * wide enough that those slots are actually spent on a phone street
 * (the first Phase D gate read as "the same people" because the
 * nearest walker was usually past the 15 m near ring, so the pool
 * sat idle while the unchanged far parts filled the frame). The caps
 * — the actual triangle/draw budget — do not move; only the reach
 * does, and assignment is nearest-first under the caps either way.
 * Desktop gloss spends its headroom on more near people, never on a
 * bigger crowd than it already had. */
export function characterBudgets(signals: CharacterTierSignals): CharacterBudgets {
  const spent = finite01(signals.qualitySpent);
  const base: CharacterBudgets = signals.lowPower
    ? { nearCap: 2, midCap: 10, nearDistance: 16, midDistance: 46,
        vatFramesPerClip: 8, nearTriangles: 5800, midTriangles: 2450 }
    : signals.phone && signals.leanReduced
    ? { nearCap: 2, midCap: 14, nearDistance: 18, midDistance: 54,
        vatFramesPerClip: 10, nearTriangles: 5800, midTriangles: 2450 }
    : signals.phone
    ? { nearCap: 4, midCap: 20, nearDistance: 22, midDistance: 64,
        vatFramesPerClip: 12, nearTriangles: 5800, midTriangles: 2450 }
    : signals.desktopGloss
    ? { nearCap: 12, midCap: 48, nearDistance: 24, midDistance: 80,
        vatFramesPerClip: 20, nearTriangles: 5800, midTriangles: 2450 }
    : signals.coarse
    ? { nearCap: 6, midCap: 28, nearDistance: 20, midDistance: 64,
        vatFramesPerClip: 14, nearTriangles: 5800, midTriangles: 2450 }
    : { nearCap: 8, midCap: 36, nearDistance: 20, midDistance: 68,
        vatFramesPerClip: 16, nearTriangles: 5800, midTriangles: 2450 };
  if (spent <= 0) return base;
  // The governor already spent quality elsewhere: hand back near
  // people first (they cost the most per head), then mid, and never
  // below one near neighbour — the person talking to you keeps a face.
  return {
    ...base,
    nearCap: Math.max(1, Math.round(base.nearCap * (1 - spent * 0.75))),
    midCap: Math.max(4, Math.round(base.midCap * (1 - spent * 0.6))),
    nearDistance: base.nearDistance * (1 - spent * 0.25),
    midDistance: base.midDistance * (1 - spent * 0.2),
  };
}

/** What one person wants, before caps. Hysteresis keeps a person on a
 * ring boundary from flickering between renderings every assignment:
 * leaving a tier takes a longer walk than entering it. A person in a
 * social moment (paused for you, filming, hostile, fleeing, reacting,
 * under an umbrella you are watching) wants near from farther out —
 * those are the faces the player is actually looking at. */
export function wantedLod(
  distance: number,
  current: CharacterLod,
  budgets: CharacterBudgets,
  social: boolean,
): CharacterLod {
  if (!Number.isFinite(distance) || distance < 0) return "far";
  const nearIn = budgets.nearDistance * (social ? 1.45 : 1);
  const nearOut = nearIn * 1.45;
  const midIn = budgets.midDistance;
  const midOut = midIn * 1.32;
  if (distance <= (current === "near" ? nearOut : nearIn)) return "near";
  if (distance <= (current === "far" ? midIn : midOut)) return "mid";
  return "far";
}

export interface LodCandidate {
  index: number;
  distance: number;
  current: CharacterLod;
  social: boolean;
  /** In front of the camera right now. */
  inView?: boolean;
  /** In view now or within the last few seconds (the game tracks
   * it). A person the player just saw is part of the remembered
   * scene: turning away and back must find the same body, so seen
   * incumbents are retained exactly like in-view ones. */
  seen?: boolean;
  /** Current slot inside the tier, kept stable across assignments
   * so a retained person never repaints into a different pool body. */
  slot?: number;
  /** Promotion dwell: false while the person just changed tier,
   * just arrived, or an in-view promotion happened moments ago, so
   * a body cannot climb renderings in plain sight in a row. Only a
   * newcomer already at arm's length ignores it. */
  promoteOk?: boolean;
  /** Hidden people (down, routeless, past the draw ring) take no slot. */
  eligible: boolean;
  /** Pinned to the far parts whatever the rings want: a dog owner,
   * whose body must be the always-drawn instanced parts beside
   * their dog, never a near/mid slot that can fail to read. A seen
   * owner who already holds a near/mid body keeps it until unseen
   * — pinning must not itself swap a watched body to far parts. */
  pinFar?: boolean;
}

export interface LodAssignment {
  index: number;
  lod: CharacterLod;
  /** Pool/instance slot inside the tier, -1 for far (far slots are
   * the person's own crowd index, as they always were). */
  slot: number;
}

const TIER_RANK: Record<CharacterLod, number> = { far: 0, mid: 1, near: 2 };

/** Assign near/mid slots under the caps; everybody else is far.
 *
 * Retention is absolute for anyone the player can see or just saw:
 * a seen near/mid incumbent keeps their tier (and slot) at any
 * distance — the hard exit only releases incumbents nobody has
 * seen lately — no matter how many closer newcomers want the
 * slot. At Times Square
 * the rings are oversubscribed many times over, and the old
 * rank-ordered retention demoted the farthest incumbents every
 * 0.2 s reassignment, so turning the camera swapped bodies in
 * plain sight (the owner's biggest remaining issue). Newcomers
 * promote only into slots retention leaves free, or by evicting an
 * incumbent nobody has seen lately; the one exception is an urgent
 * newcomer (close enough to talk to, or social and well inside the
 * ring), who may evict the farthest incumbent already past their
 * exit ring. Caps stay hard: if a cap shrinks below the seen
 * incumbents, the farthest demote one tier, never to far parts in
 * one step. Deterministic for equal inputs, NaN distances sink to
 * far.
 *
 * Promotions happen out of sight first. The live far-parts crowd
 * never pops because nobody ever swaps; every in-view tier swap is
 * a small pop, and at plaza density slots turn over constantly, so
 * promoting whoever is in view (the old fill) churned bodies in
 * plain sight all session — vanishing characters on the owner's
 * phone gate. Now a person promotes while unseen, so turning finds
 * them already detailed; in view, only an urgent close newcomer
 * promotes to near, one at a time and paced seconds apart by the
 * caller's dwell, and mid promotions wait until the person is
 * far enough that the swap is a few pixels. A crowd that arrives
 * in view stays far-parts stable, exactly like the live build,
 * until its members cycle out of sight and back. */
export function assignCharacterLods(
  candidates: readonly LodCandidate[],
  budgets: CharacterBudgets,
): LodAssignment[] {
  interface Entry {
    candidate: LodCandidate;
    want: CharacterLod;
    seen: boolean;
    urgent: boolean;
  }
  const entries: Entry[] = candidates
    .filter((c) => c.eligible &&
      // A pinned (dog-owner) body never promotes, but a seen one
      // already holding near/mid is retained like any incumbent:
      // excluding it outright demoted it to far parts the frame
      // the leash changed hands, in plain sight.
      (!c.pinFar || (c.current !== "far" &&
        (c.inView !== false || c.seen === true))) &&
      Number.isFinite(c.distance) && c.distance >= 0)
    .map((candidate) => ({
      candidate,
      want: wantedLod(candidate.distance, candidate.current, budgets, candidate.social),
      seen: candidate.inView !== false || candidate.seen === true,
      urgent: candidate.inView !== false &&
        (candidate.distance < budgets.nearDistance * 0.55 ||
          (candidate.social && candidate.distance < budgets.nearDistance * 0.8)),
    }));
  const byRank = (a: Entry, b: Entry) =>
    a.candidate.distance * (a.candidate.social ? 0.62 : 1) -
      b.candidate.distance * (b.candidate.social ? 0.62 : 1) ||
    a.candidate.index - b.candidate.index;
  const assigned = new Map<number, CharacterLod>();
  const slots = new Map<number, number>();
  const usedSlots: Record<"near" | "mid", Set<number>> = {
    near: new Set(), mid: new Set(),
  };
  const capOf = (tier: "near" | "mid") =>
    tier === "near" ? budgets.nearCap : budgets.midCap;
  // Promotions per assignment are rationed: unseen promotions are
  // invisible but each one repaints a pool body, and in-view
  // promotions — urgent ones included — trickle one at a time so
  // a plaza never swaps renderings in a row (the urgent step used
  // to promote every close newcomer in the same assignment, a
  // whole corner upgrading at once). Retention and demotion are
  // never rationed. The caller's dwell paces in-view promotions
  // seconds apart; only a body already at arm's length, where
  // far parts read as a mannequin, promotes through the dwell.
  const promotions: Record<"near" | "mid", number> = { near: 0, mid: 0 };
  let inViewPromotions = 0;
  const promotionRationed = (entry: Entry, tier: "near" | "mid"): boolean => {
    if (entry.candidate.inView !== false) return inViewPromotions >= 1;
    return promotions[tier] >= (tier === "near" ? 2 : 6);
  };
  const promotionHeld = (entry: Entry): boolean =>
    entry.candidate.inView !== false &&
    entry.candidate.promoteOk === false &&
    entry.candidate.distance >= budgets.nearDistance * 0.35;
  const take = (entry: Entry, tier: "near" | "mid"): boolean => {
    const { index } = entry.candidate;
    if (assigned.has(index) || usedSlots[tier].size >= capOf(tier)) return false;
    const promoting = TIER_RANK[tier] > TIER_RANK[entry.candidate.current];
    if (promoting && promotionRationed(entry, tier)) return false;
    if (promoting) {
      if (entry.candidate.inView !== false) inViewPromotions++;
      else promotions[tier]++;
    }
    assigned.set(index, tier);
    const keep = entry.candidate.current === tier ? entry.candidate.slot : undefined;
    let slot = keep !== undefined && keep >= 0 && keep < capOf(tier) &&
      !usedSlots[tier].has(keep) ? keep : 0;
    while (usedSlots[tier].has(slot)) slot++;
    usedSlots[tier].add(slot);
    slots.set(index, slot);
    return true;
  };
  const release = (entry: Entry) => {
    const tier = assigned.get(entry.candidate.index);
    if (tier === "near" || tier === "mid") {
      usedSlots[tier].delete(slots.get(entry.candidate.index) ?? -1);
    }
    assigned.delete(entry.candidate.index);
    slots.delete(entry.candidate.index);
  };
  // Hard exits release only incumbents nobody has seen lately. A
  // seen incumbent is retained at any distance: the old exit
  // demoted a watched near body to mid at ~53 m on a phone (and
  // mid to far at ~118 m) as they walked away across the plaza —
  // a swap in plain sight, still popping on the owner's gate
  // after the retention fix. Unseen incumbents past the exit
  // release their slot, so turning back after a long look away
  // may find far parts, but nobody watches that demotion happen.
  const hardExit = (tier: "near" | "mid", social: boolean) =>
    tier === "near"
      ? budgets.nearDistance * (social ? 1.45 : 1) * 2.4
      : budgets.midDistance * 1.85;
  const incumbents = (tier: "near" | "mid") => entries
    .filter((e) => e.candidate.current === tier &&
      (e.seen || e.candidate.distance <= hardExit(tier, e.candidate.social)))
    .sort(byRank);
  // 1. Seen near incumbents keep their tier. Unseen incumbents
  //    are retained too while slots last — turning back finds the
  //    same bodies — but they are the only ones a newcomer may
  //    evict. Mid retention runs after the near fill (step 4), so
  //    a mid incumbent who walks into the near ring can still
  //    promote instead of being locked into the mid slot first.
  {
    const pool = incumbents("near");
    for (const entry of pool.filter((e) => e.seen)) take(entry, "near");
    for (const entry of pool.filter((e) => !e.seen)) take(entry, "near");
  }
  const demotedNear: Entry[] = [];
  // 2. Urgent newcomers: a far-parts body at talking distance is
  //    the pop. Free slot first, then the farthest unseen
  //    incumbent, then the farthest seen incumbent already well
  //    past their exit ring (walking away, smallest on screen —
  //    the one watched demotion left, at a distance where the
  //    two renderings barely differ).
  const evictFor = (tier: "near" | "mid", urgent: boolean): boolean => {
    const holders = entries
      .filter((e) => assigned.get(e.candidate.index) === tier)
      .sort((a, b) => byRank(b, a));
    const victim = holders.find((e) => !e.seen) ??
      (urgent ? holders.find((e) =>
        e.candidate.distance > hardExit(tier, e.candidate.social) * 1.35) : undefined);
    if (!victim) return false;
    release(victim);
    // An evicted near incumbent lands in the mid ring at step 4,
    // after seen mid incumbents retain — never straight to far
    // parts, and never by stealing a watched mid body\'s slot.
    if (tier === "near") demotedNear.push(victim);
    return true;
  };
  for (const entry of entries.filter((e) => e.urgent &&
      !e.candidate.pinFar && !promotionHeld(e) &&
      e.candidate.current !== "near").sort(byRank)) {
    if (take(entry, "near")) continue;
    // Rationed this assignment: wait for the next one rather
    // than evicting an incumbent for a promotion that cannot land.
    if (promotionRationed(entry, "near")) continue;
    // The newcomer may already hold a mid slot from retention;
    // release it before evicting anyone for the near pool.
    if (assigned.get(entry.candidate.index) === "mid") release(entry);
    if (evictFor("near", true)) take(entry, "near");
    // else: the mid fill below still gives them a body.
  }
  // 3. Fill free slots with wanters, unseen first: near before
  //    mid, so a near-wanter never settles for mid while a near
  //    slot stands empty. Promotion dwell holds a just-arrived,
  //    just-changed or just-promoted-over body at its tier, urgent
  //    or not, unless it is already at arm's length. In view, a
  //    promotion is a visible swap: near waits for the urgent
  //    step, mid waits until the person is past 52 m where the
  //    swap is a few pixels. Unseen wanters anywhere in the ring
  //    promote now, so the turn back finds detailed bodies
  //    instead of watching them upgrade. A demoted incumbent
  //    keeping a body in the lower tier always fills; a pinned
  //    body never climbs.
  const fill = (tier: "near" | "mid") => {
    const wanters = entries.filter((e) => {
      if (assigned.has(e.candidate.index) ||
        TIER_RANK[e.want] < TIER_RANK[tier]) return false;
      if (TIER_RANK[e.candidate.current] >= TIER_RANK[tier]) return true;
      if (e.candidate.pinFar || promotionHeld(e) ||
        e.candidate.promoteOk === false) return false;
      if (e.urgent || e.candidate.inView === false) return true;
      return tier === "mid" && e.candidate.distance > 52;
    })
      .sort((a, b) =>
        Number(TIER_RANK[b.candidate.current] > TIER_RANK[tier]) -
          Number(TIER_RANK[a.candidate.current] > TIER_RANK[tier]) ||
        Number(a.candidate.inView !== false) -
          Number(b.candidate.inView !== false) ||
        byRank(a, b));
    for (const entry of wanters) {
      if (take(entry, tier)) continue;
      // No free slot: a wanter the player has seen lately (or is
      // looking at from past 52 m) may evict an incumbent nobody
      // has seen lately, whose demotion nobody watches. A
      // never-seen wanter behind the camera fills free slots only
      // — evicting for them churned pool bodies and palette
      // uploads every assignment for faces nobody had seen.
      // Seen incumbents are never evicted for a non-urgent
      // promotion, and nobody is evicted for a promotion the
      // ration would refuse anyway.
      const rationed = TIER_RANK[tier] > TIER_RANK[entry.candidate.current] &&
        promotionRationed(entry, tier);
      if (!rationed && entry.seen && evictFor(tier, false)) {
        take(entry, tier);
      }
    }
  };
  fill("near");
  // 4. Mid retention: seen mid incumbents first, then demoted
  //    near incumbents (one tier down, never to far parts while a
  //    mid slot stands), then unseen mid incumbents.
  {
    const pool = incumbents("mid");
    for (const entry of pool.filter((e) => e.seen)) take(entry, "mid");
    for (const entry of demotedNear) {
      // One tier down, never straight to far parts in view: if the
      // mid ring is full of seen incumbents, the demoted body
      // evicts the farthest unseen or past-exit mid holder.
      if (!take(entry, "mid") && entry.seen && evictFor("mid", true)) {
        take(entry, "mid");
      }
    }
    for (const entry of pool.filter((e) => !e.seen)) take(entry, "mid");
    // Near incumbents the near cap could not hold, and near
    // incumbents walking past their hard exit, also land here
    // before fillers — demotion is one tier at a time, so a body
    // never drops from skinned to far parts in one assignment.
    for (const entry of entries
      .filter((e) => e.candidate.current === "near" &&
        !assigned.has(e.candidate.index))
      .sort(byRank)) {
      if (!take(entry, "mid") && entry.seen && evictFor("mid", true)) {
        take(entry, "mid");
      }
    }
  }
  fill("mid");
  // 5. Anyone still holding a tier above their want out of sight
  //    simply was not retained (past hard exit): far parts, unseen.
  return candidates.map((c) => ({
    index: c.index,
    lod: assigned.get(c.index) ?? "far" as const,
    slot: slots.get(c.index) ?? -1,
  }));
}

// --- baked clip poses -------------------------------------------------------
// One pose vocabulary for the VAT bake. Angles are the same signs the
// street pose code has always used: thigh/shoulder pitch positive
// swings the limb backward, elbow positive bends the forearm forward,
// knee positive bends the shin backward, lean positive tips the torso
// forward. The near skeleton and the far parts read the live pose;
// only the mid ring reads these baked cycles, blended by speed.

export interface ClipPose {
  hipsY: number;
  /** Lateral pelvis shift toward the stance leg. */
  hipsX: number;
  /** Pelvis roll (rotation.z), countered by the shoulders. */
  roll: number;
  lean: number;
  twist: number;
  headPitch: number;
  headYaw: number;
  thighL: number;
  thighR: number;
  kneeL: number;
  kneeR: number;
  shoulderL: number;
  shoulderR: number;
  elbowL: number;
  elbowR: number;
  /** Ankle pitch: heel strike toe-up, toe-off plantar-flexed. */
  footL: number;
  footR: number;
  armRollL: number;
  armRollR: number;
}

const TAU = Math.PI * 2;

/** Pose at a cycle phase (0..1, wraps). Walk and run are the street
 * gait at two amplitudes; idle is breathing, weight shift and a slow
 * look around, so a paused mid-ring person is not a statue. */
export function characterClipPose(clip: CharacterClip, phaseInput: number): ClipPose {
  const phase = Number.isFinite(phaseInput)
    ? ((phaseInput % 1) + 1) % 1
    : 0;
  const t = phase * TAU;
  const sin = Math.sin(t);
  const cos = Math.cos(t);
  if (clip === "idle") {
    const breath = Math.sin(t) * 0.5 + 0.5;
    return {
      hipsY: Math.sin(t * 2) * 0.004,
      hipsX: Math.sin(t * 0.5) * 0.012,
      roll: Math.sin(t * 0.5) * 0.02,
      lean: 0.035 + breath * 0.012,
      twist: Math.sin(t * 0.5) * 0.04,
      headPitch: 0.03 + Math.sin(t * 2 + 1) * 0.035,
      headYaw: Math.sin(t * 0.5 + 0.6) * 0.34,
      thighL: 0.035, thighR: -0.045,
      kneeL: 0.07, kneeR: 0.1,
      shoulderL: Math.sin(t) * 0.045 - 0.02,
      shoulderR: -Math.sin(t) * 0.045 - 0.02,
      elbowL: 0.34 + breath * 0.05,
      elbowR: 0.3 + breath * 0.05,
      footL: -0.04, footR: 0.03,
      armRollL: -0.14, armRollR: 0.14,
    };
  }
  const run = clip === "run";
  const stride = run ? 0.72 : 0.44;
  const kneeAmp = run ? 1.05 : 0.52;
  const armAmp = run ? 0.78 : 0.34;
  const leg = (offset: number) => {
    const s = Math.sin(t + offset);
    const knee = 0.09 + Math.max(0, Math.sin(t + offset - 0.65)) * kneeAmp + (run ? 0.16 : 0.04);
    const thigh = s * stride + (run ? 0.1 : 0.03);
    return {
      thigh, knee,
      // Foot stays flatter than the shin through stance, then
      // plantar-flexes at toe-off: local ankle pitch that mostly
      // cancels shin pitch, plus a push when the leg trails.
      foot: -(thigh + knee) * 0.72 - 0.06 + Math.max(0, s) * (run ? 0.5 : 0.3),
    };
  };
  const left = leg(0);
  const right = leg(Math.PI);
  return {
    hipsY: Math.abs(cos) * (run ? 0.055 : 0.026) - (run ? 0.02 : 0),
    hipsX: sin * (run ? 0.02 : 0.03),
    roll: sin * (run ? 0.045 : 0.06),
    lean: run ? 0.19 : 0.055,
    twist: sin * (run ? 0.11 : 0.07),
    headPitch: run ? -0.06 : 0.01,
    headYaw: -sin * 0.05,
    thighL: left.thigh, thighR: right.thigh,
    kneeL: left.knee, kneeR: right.knee,
    shoulderL: Math.sin(t + Math.PI) * armAmp,
    shoulderR: sin * armAmp,
    // Elbows bend as the arm swings forward (shoulder negative),
    // straighten as it trails — never folded behind the back.
    elbowL: (run ? 0.95 : 0.36) + Math.max(0, -Math.sin(t + Math.PI)) * 0.24,
    elbowR: (run ? 0.95 : 0.36) + Math.max(0, -sin) * 0.24,
    footL: left.foot, footR: right.foot,
    armRollL: -(0.13 + (run ? 0.08 : 0)),
    armRollR: 0.13 + (run ? 0.08 : 0),
  };
}

export interface ClipBlend { idle: number; walk: number; run: number }

/** Idle/walk/run weights from how the person is actually moving.
 * Standing (paused, filming, waiting) is idle; alarm and escape speed
 * push walk into run. Weights always sum to one and never go
 * non-finite, whatever the simulation hands in. */
export function characterClipBlend(input: {
  standing: boolean;
  speed: number;
  alarm: number;
  escapeSpeed: number;
}): ClipBlend {
  if (input.standing) return { idle: 1, walk: 0, run: 0 };
  const speed = Number.isFinite(input.speed) ? Math.abs(input.speed) : 0;
  const alarm = finite01(input.alarm);
  const escape = Number.isFinite(input.escapeSpeed) ? Math.abs(input.escapeSpeed) : 0;
  const run = Math.min(1, Math.max(0,
    alarm * 0.55 + Math.max(0, speed - 1.5) * 0.5 + escape * 0.14));
  const idle = speed < 0.12 && escape < 0.12 ? 0.75 : 0;
  const walk = Math.max(0, 1 - run - idle);
  const total = idle + walk + run || 1;
  return { idle: idle / total, walk: walk / total, run: run / total };
}

// --- VAT layout -------------------------------------------------------------
// One texture, one texel per vertex per baked frame (position xyz,
// normal octahedral-packed into w),
// clips stacked idle/walk/run. Half-float RGBA on the GPU.

export const VAT_CLIPS: readonly CharacterClip[] = ["idle", "walk", "run"];

export interface VatLayout {
  vertexCount: number;
  framesPerClip: number;
  totalFrames: number;
  /** GPU bytes for the bake texture (half-float RGBA). */
  textureBytes: number;
}

export function vatLayout(vertexCount: number, framesPerClip: number): VatLayout {
  const verts = Math.max(0, Math.floor(Number.isFinite(vertexCount) ? vertexCount : 0));
  const frames = Math.max(1, Math.floor(Number.isFinite(framesPerClip) ? framesPerClip : 1));
  const totalFrames = frames * VAT_CLIPS.length;
  return {
    vertexCount: verts,
    framesPerClip: frames,
    totalFrames,
    textureBytes: verts * totalFrames * 4 * 2,
  };
}

/** Frame interpolation for one clip at a cycle phase: the two baked
 * rows to blend and the weight between them. Row indices are absolute
 * texture rows (clip offset included), wrapping inside the clip. */
export function vatFrameBlend(
  clip: CharacterClip, phaseInput: number, framesPerClip: number,
): { rowA: number; rowB: number; weight: number } {
  const frames = Math.max(1, Math.floor(Number.isFinite(framesPerClip) ? framesPerClip : 1));
  const phase = Number.isFinite(phaseInput) ? ((phaseInput % 1) + 1) % 1 : 0;
  const clipIndex = Math.max(0, VAT_CLIPS.indexOf(clip));
  const at = phase * frames;
  const base = Math.floor(at) % frames;
  return {
    rowA: clipIndex * frames + base,
    rowB: clipIndex * frames + ((base + 1) % frames),
    weight: at - Math.floor(at),
  };
}

// --- palette slots and parts ------------------------------------------------
// One vocabulary across the near palette uniforms, the mid per-instance
// palette attributes and the geometry's aPalette attribute. Forearm and
// shin are their own slots so seasonal bare arms/shorts are a palette
// decision, not a geometry variant.

export const PALETTE_SLOTS = [
  "coat", "coatDark", "shirt", "pants", "skin", "hair", "shoes",
  "accent", "bag", "forearm", "shin", "sole", "dark", "lip",
  "eyeWhite", "iris",
] as const;
export type PaletteSlot = (typeof PALETTE_SLOTS)[number];
export const paletteSlotIndex = (slot: PaletteSlot): number =>
  PALETTE_SLOTS.indexOf(slot);

/** Geometry part ids for variant visibility (hair styles and
 * accessories). Body parts are 0; the rest collapse when the person's
 * profile does not wear them. */
export const CHARACTER_PARTS = {
  body: 0,
  hair0: 1, hair1: 2, hair2: 3, hair3: 4, hair4: 5, hair5: 6,
  pack: 7, toteHand: 8, toteSide: 9, scarf: 10, skirt: 11, shirt: 12,
  /** Reserved: the painted face patch this pipeline retired. */
  face: 13,
  beard: 14, glasses: 15,
  /** Garment shells that come off with the season. */
  sleeveFore: 16, shinShell: 17,
  /** The two sculpted bodies inside the shared mid VAT geometry,
   * with their seasonal shells (a vertex carries one part id, so
   * presentation and season combine). */
  bodyMan: 18, bodyWoman: 19,
  sleeveForeWoman: 20, shinShellWoman: 21,
} as const;
export type CharacterPart = (typeof CHARACTER_PARTS)[keyof typeof CHARACTER_PARTS];

export interface CharacterVariant {
  hairStyle: number;
  bag: number;
  coatLong: boolean;
  scarf: boolean;
  bareArms: boolean;
  shorts: boolean;
  /** Which sculpted body wears the profile (people.ts owns it). */
  presentation?: "woman" | "man";
  /** Face variant 0..5: 1/4 beard, 2/5 glasses (people.ts). */
  faceStyle?: number;
}

/** Whether a part is worn by this variant. Bald (4) wears no hair
 * geometry at all; the cap (5) is its own part. */
export function characterPartVisible(part: number, variant: CharacterVariant): boolean {
  if (part >= CHARACTER_PARTS.hair0 && part <= CHARACTER_PARTS.hair5) {
    return variant.hairStyle !== 4 && part === CHARACTER_PARTS.hair0 + variant.hairStyle;
  }
  switch (part) {
    case CHARACTER_PARTS.pack: return variant.bag === 1;
    case CHARACTER_PARTS.toteHand: return variant.bag === 2;
    case CHARACTER_PARTS.toteSide: return variant.bag === 3;
    case CHARACTER_PARTS.scarf: return variant.scarf;
    case CHARACTER_PARTS.skirt: return variant.coatLong;
    case CHARACTER_PARTS.shirt: return !variant.coatLong;
    case CHARACTER_PARTS.beard:
      return variant.faceStyle === 1 || variant.faceStyle === 4;
    case CHARACTER_PARTS.glasses:
      return variant.faceStyle === 2 || variant.faceStyle === 5;
    case CHARACTER_PARTS.sleeveFore:
      return variant.presentation !== "woman" && !variant.bareArms;
    case CHARACTER_PARTS.shinShell:
      return variant.presentation !== "woman" && !variant.shorts;
    case CHARACTER_PARTS.bodyMan: return variant.presentation !== "woman";
    case CHARACTER_PARTS.bodyWoman: return variant.presentation === "woman";
    case CHARACTER_PARTS.sleeveForeWoman:
      return variant.presentation === "woman" && !variant.bareArms;
    case CHARACTER_PARTS.shinShellWoman:
      return variant.presentation === "woman" && !variant.shorts;
    default: return true;
  }
}
