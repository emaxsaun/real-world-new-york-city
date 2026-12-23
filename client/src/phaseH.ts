// Phase H of the second polish pass: the WebGPU spike, the pure
// half. WebGL stays the baseline and renders the city; the only
// WebGPU rendering is the opt-in final composite at
// the bottom of this file (webgpuComposite.ts), which presents
// the finished WebGL frame through a visible WGSL cinematic
// grade and falls back to plain WebGL on any failure. No
// renderer migration.
//
// Owner gate into this phase (2026-12-22): Phase G interiors
// judged nice on the phone (Marriott, T-Mobile, Pinky, a random
// restaurant), proceed Phase H WebGPU spike behind a flag,
// evaluate/recommend only, WebGL baseline, no migration,
// preserve all. So the spike is a probe, not a second renderer:
// behind ?webgpu=1 (or #webgpu, or the bench panel's button) it
// asks this device for a raw WebGPU adapter/device, runs one
// tiny verified compute job and one tiny offscreen render in
// isolation, destroys everything it made, and reports what it
// found next to the migration cost this codebase would actually
// pay. The game never renders through it, never falls back to
// it, and an ordinary session never loads the probe code at all
// (webgpuSpike.ts is a dynamic import behind the flag).
//
// Why raw WebGPU and not three/webgpu: three r180 does ship a
// WebGPURenderer (the "three/webgpu" export), but that build is
// ~1.8 MB unminified next to the ~0.59 MB WebGL build the game
// already carries, and this is a single-file bundle — importing
// it to *evaluate* would tax every player's first load for a
// renderer nobody has decided to use. The raw probe answers the
// device question (does WebGPU exist here, with what limits,
// does compute/render actually work) for a few KB behind a flag.
// The three.js question is answered by reading, below: what in
// this city is GLSL that WebGPURenderer's node materials (TSL)
// do not accept as-is.
//
// Nothing here imports three.js or touches the DOM, so the
// guards hold the verdict logic offline. The live probe that
// fills WebGpuProbeFacts lives in webgpuSpike.ts.

/** ?webgpu=1 (or #webgpu where a pane strips the query) arms the
 * spike. Anything else — including ?webgpu=0 — is the ordinary
 * game, exactly as benchEnabledFromUrl treats ?bench. The flag
 * also opens the bench panel (App.tsx), because the panel is
 * where the spike reports; it also opts the session into the
 * WebGPU composite below, phone and tablet included since
 * 2026-12-23 (webgpuCompositeEligible). */
export function webgpuSpikeEnabledFromUrl(search: string, hash: string): boolean {
  try {
    const params = new URLSearchParams(search);
    if (params.get("webgpu") === "1") return true;
    if (params.get("webgpu") === "0") return false;
  } catch { /* a malformed query is not a spike session */ }
  return /(^|[#&])webgpu(=1)?(&|$)/.test(hash);
}

/** What the live probe found on this device. Every field is
 * measured or reported by the API itself; null/false means the
 * probe honestly could not get it, never a guess. */
export interface WebGpuProbeFacts {
  /** navigator.gpu exists at all. */
  apiPresent: boolean;
  /** requestAdapter returned an adapter (not null). */
  adapter: boolean;
  /** The adapter is a software/fallback adapter, when the API
   * says so (isFallbackAdapter); null when unreported. */
  fallbackAdapter: boolean | null;
  /** Adapter identity as reported (vendor/architecture/device/
   * description, whichever the browser exposes); "" when the
   * browser withholds it, which several do. */
  adapterInfo: string;
  /** requestDevice succeeded. */
  device: boolean;
  /** Device limits that bound a city renderer, as reported. */
  maxTextureDimension2D: number | null;
  maxBufferSizeMB: number | null;
  maxStorageBufferBindingSizeMB: number | null;
  maxComputeWorkgroupSizeX: number | null;
  maxBindGroups: number | null;
  /** Adapter feature names, sorted (timestamp-query, etc.). */
  features: string[];
  /** The verified compute job: 1024 floats doubled on the GPU
   * and read back equal. False if it ran and disagreed or
   * errored; null if it never ran (no device). */
  computeOk: boolean | null;
  /** Wall time for the compute job including readback, ms. A
   * capability smoke number, not a benchmark: 1024 floats is
   * nothing next to a city frame, and the verdict says so. */
  computeMs: number | null;
  /** The offscreen render job: one triangle into a 128² texture
   * with a depth attachment, submitted and completed without a
   * validation error. Null if it never ran. */
  renderOk: boolean | null;
  renderMs: number | null;
  /** First error the probe hit, verbatim-ish; null on a clean
   * run (including a clean "not available here"). */
  error: string | null;
}

export const WEBGPU_PROBE_NOT_RUN: WebGpuProbeFacts = {
  apiPresent: false, adapter: false, fallbackAdapter: null,
  adapterInfo: "", device: false,
  maxTextureDimension2D: null, maxBufferSizeMB: null,
  maxStorageBufferBindingSizeMB: null, maxComputeWorkgroupSizeX: null,
  maxBindGroups: null, features: [],
  computeOk: null, computeMs: null, renderOk: null, renderMs: null,
  error: null,
};

/** One thing a WebGPU migration would have to rewrite, grounded
 * in the shipped source. Severity is about the rewrite, not
 * about WebGPU: "blocker" means the GLSL has no drop-in node-
 * material equivalent and the effect must be re-expressed in
 * TSL and re-judged on device; "rework" means three's node
 * materials cover it but the wiring, uniforms and A/Bs move. */
export interface MigrationBlocker {
  area: string;
  where: string;
  severity: "blocker" | "rework";
  note: string;
}

export const WEBGPU_MIGRATION_BLOCKERS: readonly MigrationBlocker[] = [
  {
    area: "Height fog (Phase A)",
    where: "skyDome.ts installHeightFog",
    severity: "blocker",
    note: "Replaces three's fog ShaderChunks with GLSL. WebGPURenderer builds fog from nodes; the exponential height falloff must be re-expressed as a TSL fog node and re-judged at altitude and in weather.",
  },
  {
    area: "Sky dome + PMREM environment (Phase A)",
    where: "skyDome.ts ShaderMaterial, PMREMGenerator",
    severity: "blocker",
    note: "The analytic sky is a hand-written GLSL ShaderMaterial and the environment is PMREM from it. Both move to TSL/node equivalents; the bucketed rebuild cadence and compact no-env-scene-wide rule must survive the move.",
  },
  {
    area: "Ground weather, water, foliage wind (Phases B/E)",
    where: "game.ts onBeforeCompile injections",
    severity: "blocker",
    note: "Wet/snow ground, water chop/fresnel/sparkle and vertex wind are GLSL injected into standard materials via onBeforeCompile + customProgramCacheKey. Node materials take TSL graphs, not string surgery — each injection becomes a node graph with the same shared uniforms.",
  },
  {
    area: "Character palette + VAT crowd (Phase D)",
    where: "characterModel.ts onBeforeCompile injections",
    severity: "blocker",
    note: "The instanced sculpt-parts crowd and the skinned player carry palette/atlas-UV GLSL, and the baked vertex-animation path samples a half-float position texture in the vertex shader. This is the judged crowd/hands/heads path — a rewrite here re-opens the exact gate Phases D–G just closed.",
  },
  {
    area: "Desktop lens (polish pass)",
    where: "polishPass.ts ShaderMaterials + render targets",
    severity: "rework",
    note: "Blur/AO/composite are GLSL ShaderMaterials over WebGLRenderTargets. The node post-processing stack covers this shape, but the governor's drop-the-lens-first contract and its timings must be re-measured, not assumed.",
  },
  {
    area: "Tile fade-in (Phase G)",
    where: "game.ts alphaHash material clones",
    severity: "rework",
    note: "Stochastic-discard fade rides material.alphaHash plus cloned onBeforeCompile hooks. Whether alphaHash behaves identically under node materials — including shadow depth, which today is full from the install frame — is a device question, not a docs question.",
  },
  {
    area: "Everything three already abstracts",
    where: "instancing, skinning, shadows, canvas textures, tone mapping",
    severity: "rework",
    note: "InstancedMesh, SkinnedMesh, shadow maps, the ~100 canvas-texture sites and ACES tone mapping have WebGPURenderer equivalents. They are the bulk of the city by draw, and also the part with the least to gain: the city is draw-call and memory bound (Phases F/G), not shader bound, on the lean tiers.",
  },
  {
    area: "Bundle + dual-path cost",
    where: "single-file bundle, three r180",
    severity: "rework",
    note: "three/webgpu is ~1.8 MB unminified beside the ~0.59 MB WebGL build. Shipping both renderers taxes every first load; shipping WebGPU only abandons every device the probe below says no on — starting with whichever baseline device lacks it. A dual path also doubles the device-gate matrix Phases A–G just walked.",
  },
] as const;

/** What would have to change before a migration is even worth
 * re-proposing. Deliberately device-and-measurement shaped:
 * none of these is "WebGPU exists on the owner's MacBook". */
export const WEBGPU_REVISIT_TRIGGERS: readonly string[] = [
  "The probe says yes — adapter, device, verified compute and render — on the baseline devices themselves (iPad 9th gen first, then iPhone XR / Moto G Play), not only on desktop. Run ?bench=1&webgpu=1 on each and keep the JSON.",
  "A measured bottleneck WebGPU actually addresses: bench rows showing the lean tiers bound by draw submission or shader cost rather than memory and tile streaming, which Phases F/G measured as the real ceilings.",
  "A TSL re-expression of the four blocker areas above, judged side by side against the shipped GLSL on device — crowd/hands/heads and the Phase G interiors included, since those gates are the ones a rewrite puts back at risk.",
  "A bundle story: three/webgpu tree-shaken or split so a WebGL-only player does not download a second renderer, measured in the shipped single file, not estimated.",
] as const;

export type WebGpuVerdict =
  /** No usable WebGPU on this device: WebGL is the only path. */
  | "unavailable-here"
  /** WebGPU works here, but this is a compact/lean device:
   * the lean rules and the baseline-device question decide,
   * and one device saying yes changes neither. */
  | "works-here-stay-webgl"
  /** WebGPU works on a desktop-class device: the only place a
   * future opt-in spike could even be judged — still no
   * migration without the revisit triggers. */
  | "desktop-candidate-later";

export interface WebGpuEvaluation {
  verdict: WebGpuVerdict;
  /** The recommendation, one line, safe to quote. */
  headline: string;
  /** Why, in evidence order. */
  reasons: string[];
  blockers: readonly MigrationBlocker[];
  revisitTriggers: readonly string[];
}

/** Judge one device's probe facts. The verdict never recommends
 * migrating on probe evidence alone — a 1024-float compute job
 * and one triangle prove the API works, not that a streamed
 * city runs better through it — so the strongest outcome is
 * "desktop candidate, later, if the triggers land". Compact
 * devices resolve to stay-WebGL even when the probe passes:
 * phones/tablets stay lean by owner decision, the baseline
 * iPad is the gate, and a second renderer path is exactly the
 * memory and matrix cost Phase F spent itself removing. */
export function evaluateWebGpuSpike(
  facts: WebGpuProbeFacts,
  device: { compact: boolean; softwareGpu: boolean },
): WebGpuEvaluation {
  const base = {
    blockers: WEBGPU_MIGRATION_BLOCKERS,
    revisitTriggers: WEBGPU_REVISIT_TRIGGERS,
  };
  const works = facts.apiPresent && facts.adapter && facts.device &&
    facts.computeOk === true && facts.renderOk === true &&
    facts.fallbackAdapter !== true;
  if (!works) {
    const why = !facts.apiPresent
      ? "navigator.gpu is absent on this browser/device"
      : !facts.adapter
        ? "the API exists but requestAdapter returned no adapter"
        : facts.fallbackAdapter === true
          ? "only a software fallback adapter is offered — slower than the WebGL path it would replace"
          : !facts.device
            ? "an adapter answered but requestDevice failed"
            : facts.computeOk !== true
              ? "a device answered but the verified compute job did not pass"
              : "a device answered but the offscreen render job did not pass";
    return {
      ...base,
      verdict: "unavailable-here",
      headline: "Stay on WebGL — WebGPU is not usable on this device.",
      reasons: [
        `Probe: ${why}${facts.error ? ` (${facts.error})` : ""}.`,
        "WebGL is not a fallback here, it is the renderer; nothing to migrate to on this device.",
        "If this is a baseline device (iPad 9th gen, iPhone XR, Moto G Play), this row alone settles the question until the revisit triggers say otherwise.",
      ],
    };
  }
  if (device.compact || device.softwareGpu) {
    return {
      ...base,
      verdict: "works-here-stay-webgl",
      headline: "Stay on WebGL — WebGPU works here, and that changes nothing yet.",
      reasons: [
        "Probe passed: adapter, device, verified compute readback and an offscreen render all work on this device.",
        "Phones and tablets stay lean by owner decision, and the gate is the baseline iPad, not this device: one compact yes does not license a second renderer path with its own memory bill and device matrix.",
        "The city's measured ceilings are memory and tile streaming (Phases F/G), which WebGPU does not raise; the four GLSL blocker areas would still need TSL rewrites and re-judging, crowd/hands/heads included.",
      ],
    };
  }
  return {
    ...base,
    verdict: "desktop-candidate-later",
    headline: "Stay on WebGL for now — this desktop could host a future opt-in spike, nothing more.",
    reasons: [
      "Probe passed: adapter, device, verified compute readback and an offscreen render all work on this device.",
      "That proves the API, not a faster city: the probe is 1024 floats and one triangle, and no scene has been rendered through WebGPU to compare against the bench bookmarks.",
      "A migration still pays the four GLSL blocker rewrites, the ~1.8 MB three/webgpu bundle question, and a doubled device-gate matrix — against measured ceilings (memory, streaming) WebGPU does not move.",
      "Worth revisiting only when the triggers below land, starting with probe rows from the baseline devices.",
    ],
  };
}

/** The panel/report rendering of one spike run: facts first,
 * verdict second, blockers and triggers last, so the JSON and
 * the screen tell the same story. */
export function webGpuSpikeLines(
  facts: WebGpuProbeFacts,
  evaluation: WebGpuEvaluation,
): string[] {
  const yn = (v: boolean | null) => v === null ? "not run" : v ? "yes" : "no";
  const num = (v: number | null, unit = "") =>
    v === null ? "unreported" : `${Math.round(v * 10) / 10}${unit}`;
  const lines = [
    "phaseH WebGPU spike (flag-gated probe; the city renders through WebGL, desktop composite optional)",
    `api ${yn(facts.apiPresent)} · adapter ${yn(facts.adapter)}` +
      `${facts.fallbackAdapter === true ? " (software fallback)" : ""}` +
      ` · device ${yn(facts.device)}` +
      `${facts.adapterInfo ? ` · ${facts.adapterInfo}` : ""}`,
    `limits tex2D ${num(facts.maxTextureDimension2D)} · buffer ${num(facts.maxBufferSizeMB, "MB")}` +
      ` · storage binding ${num(facts.maxStorageBufferBindingSizeMB, "MB")}` +
      ` · compute workgroup X ${num(facts.maxComputeWorkgroupSizeX)}` +
      ` · bind groups ${num(facts.maxBindGroups)}`,
    `features ${facts.features.length ? facts.features.join(", ") : "none reported"}`,
    `compute verified ${yn(facts.computeOk)}${facts.computeMs !== null ? ` in ${num(facts.computeMs, "ms")}` : ""}` +
      ` · offscreen render ${yn(facts.renderOk)}${facts.renderMs !== null ? ` in ${num(facts.renderMs, "ms")}` : ""}`,
  ];
  if (facts.error) lines.push(`error: ${facts.error}`);
  lines.push(`verdict: ${evaluation.headline}`);
  for (const reason of evaluation.reasons) lines.push(`- ${reason}`);
  lines.push("migration blockers (what a move would rewrite):");
  for (const b of evaluation.blockers) {
    lines.push(`- [${b.severity}] ${b.area} (${b.where}): ${b.note}`);
  }
  lines.push("revisit when:");
  for (const t of evaluation.revisitTriggers) lines.push(`- ${t}`);
  return lines;
}

// --- the WebGPU composite (owner-approved spike slice) ----------------------
//
// Owner decision (2026-12-22, after the Bike NYC borrow audit):
// borrow the technique, never assets/code/art; WebGPU only on a
// PC/Mac-class device, WebGL fallback on mobile. Owner decision
// (2026-12-23) extends the opt-in to mobile, still defaulted
// off: the composite grade only, lean scene budgets untouched,
// desktop detail layer and lens still desktop-only, and a
// memory-pressure hold so a saved opt-in cannot reload-loop a
// compact tab (webgpuAutoStartHeld). The smallest
// real rendering path that honors every earlier gate is a final
// composite, not a renderer migration:
//
//   - The city still renders through the shipped WebGL path —
//     height fog, sky/PMREM, ground weather, character palette,
//     crowd/hands/heads, interiors, Phase F ceilings, all of it
//     byte-for-byte the v0.8 frame. The four GLSL blockers above
//     are exactly why the scene itself does not move.
//   - On a device that opted in (?webgpu=1, the
//     City Guide toggle, or the bench switch), each finished
//     WebGL frame is copied into a WebGPU texture and presented
//     through a WGSL cinematic grade on a canvas stacked over
//     the WebGL one. The first grade was too polite to see in
//     the owner's Mac Times Square A/B — a breath of saturation
//     and a four-tap bloom whisper, while the desktop lens it
//     replaces was paused — so the look now earns the toggle:
//     multi-scale highlight bloom, clamped local-contrast
//     clarity (the paused lens's sharpening, replaced), richer
//     saturation/contrast, warm/cool split tone, sky and sun
//     glow, an open-shadow exposure lift, a gentle vignette
//     and a whisper of grain, all
//     driven by the live atmosphere (day, golden hour, night,
//     wet weather, interior). Default off, like mouse capture:
//     only an explicit toggle, bench switch or ?webgpu=1 asks
//     for it. That is real WebGPU rendering of the real frame,
//     measurable against WebGL at the same bookmark.
//   - Nobody allocates it unasked: eligibility and the opt-in
//     are decided before any dynamic import, so an ordinary
//     session — lean or desktop — never loads the composite
//     code, and a software GPU never allocates it at all.
//   - Any failure — no API, no adapter, software fallback
//     adapter, device loss, copy/validation error, sustained
//     slow frames (the governor) — hides the WebGPU canvas and
//     the WebGL frame underneath is already the picture. There
//     is no blank frame to fall back through.
//
// Named gaps, on purpose: the desktop lens (depth blur/AO) does
// not run while the composite presents — two full-screen passes
// would price the experiment, not the API — and the copied frame
// carries no depth, so the WGSL clarity is local contrast, not
// depth of field or occlusion; depth separation stays the
// atmosphere's aerial perspective. Bench PNG captures remain
// the WebGL frame without the WGSL grade; and the copy itself
// is the cost being measured, so a slower A/B is a real answer,
// not a bug to hide.

/** The City Guide toggle's saved value ("on"/"off"), per
 * browser like the mouse-capture preference: no saved value
 * means off on first visit, a saved "on" restores the opt-in
 * on reload, and only the player's own toggle writes it. A
 * fallback never erases the opt-in; the next load tries again
 * — except a compact session that follows a memory-pressure
 * death, which holds the auto-start for that one session so a
 * composite that helped kill the tab cannot reload-loop the
 * player (game.ts; the toggle still tries on demand). The
 * ?webgpu=1 flag opts one session in without writing this. */
export const WEBGPU_COMPOSITE_STORAGE_KEY = "rwnyc-webgpu-composite";

export interface WebGpuCompositeDevice {
  /** COMPACT_DEVICE: phone, tablet, budget Android floor. */
  phone: boolean;
  /** Coarse pointer (touch laptop class included). */
  coarse: boolean;
  /** Software WebGL renderer (SwiftShader/llvmpipe class). */
  lowPower: boolean;
}

export interface WebGpuCompositeEligibility {
  eligible: boolean;
  /** Why, in one line, safe to show the player. */
  reason: string;
}

/** Who may even ask for the composite. Owner decision
 * (2026-12-23): mobile may opt in too, still defaulted off.
 * What a phone/tablet opts into is the composite grade only —
 * the scene keeps every lean budget (tiles, textures, crowd,
 * pixel-ratio ceiling), the desktop detail layer and lens stay
 * desktop-only and unallocated, and the frame texture is
 * bounded by the compact backing-store ceiling the mobile
 * gate was passed with. A software GPU still refuses before
 * any import: there the copy is pure cost and the adapter
 * check would refuse it anyway. Eligibility is not
 * availability — no adapter, a software fallback adapter or
 * device loss still falls back to plain WebGL, opt-in intact. */
export function webgpuCompositeEligible(
  device: WebGpuCompositeDevice,
): WebGpuCompositeEligibility {
  if (device.lowPower) {
    return { eligible: false, reason: "software GPU stays on WebGL — WebGPU is never allocated here" };
  }
  if (device.phone || device.coarse) {
    return { eligible: true, reason: "phone/tablet may opt into the WebGPU composite grade — lean scene budgets stay, detail layer and lens stay desktop-only" };
  }
  return { eligible: true, reason: "desktop-class device: WebGPU composite may be opted into" };
}

/** Whether a saved opt-in may auto-start this session. On a
 * compact device whose last session died or stamped memory
 * pressure, auto-start is held for one session: if the
 * composite's copy helped kill the tab, restoring it blindly
 * on every load is a reload loop with no way to reach the
 * toggle. The preference is untouched and the player's own
 * toggle tries immediately; a clean session restores as
 * before. Desktop auto-start is unchanged. */
export function webgpuAutoStartHeld(input: {
  phone: boolean;
  diedLastSession: boolean;
  pressureStamped: boolean;
}): boolean {
  return input.phone && (input.diedLastSession || input.pressureStamped);
}

/** The live atmosphere the WGSL grade answers to, as plain
 * numbers the game already computes (atmosphere.ts) plus where
 * the sun sits in frame. Nothing here imports three.js or the
 * DOM, so the guards hold every curve to its bounds offline. */
export interface WebGpuCompositeLookInput {
  /** 0 at night, 1 in full day. */
  dayness: number;
  /** Golden-hour weight, 0..1. */
  golden: number;
  nightness: number;
  weather: "clear" | "cloudy" | "wet" | "fog";
  /** Inside a room, station or train: practical lights, no sky. */
  interior: boolean;
  /** Sun position in frame UV (0,0 top-left); strength is the
   * atmosphere's sun-glow strength, already faded by the game
   * when the sun leaves the frame. */
  sunUv: readonly [number, number];
  sunStrength: number;
  /** Seconds, for grain only. */
  time: number;
}

/** One frame's WGSL grade parameters. Every value is bounded
 * by webgpuCompositeLookFor; the shader trusts them. */
export interface WebGpuCompositeLook {
  /** Which atmosphere the grade is wearing, for bench/snapshot. */
  label: string;
  /** Print exposure multiplier, applied after saturation and
   * contrast with a soft highlight shoulder in the shader. */
  exposure: number;
  /** Shadow-only lift (full at black, gone by the highlights):
   * opens shaded facades and street shadow without washing
   * the blacks or flattening the bloom. */
  shadowLift: number;
  saturation: number;
  contrast: number;
  /** Multi-scale highlight bloom weight. */
  bloom: number;
  /** Clamped local-contrast (unsharp) weight. */
  clarity: number;
  /** Sixth gloss phase: wider local-tone weight, measured
   * against the bloom ring's own average in the shader, so
   * it costs no extra texture taps. Separates a shaded
   * facade from the bright street in front of it without
   * touching exposure — the brighter rich grade stands. */
  localTone: number;
  /** Seventh gloss phase (final): warm halation weight around
   * true highlights, measured from the bloom taps already
   * sampled in the shader — film's red fringe on a lit sign,
   * at arithmetic cost only. Bounded small; fog and interiors
   * ease it so haze and practicals stay clean. */
  halation: number;
  vignette: number;
  grain: number;
  /** Warm-highlight / cool-shadow split-tone weights. */
  warm: number;
  cool: number;
  /** Wet-weather weight: cooler shadows, vertical light streaks. */
  wet: number;
  interior: number;
  /** Sky-richness weight; zero indoors. */
  sky: number;
  dayness: number;
  golden: number;
  nightness: number;
  sunUv: readonly [number, number];
  sunStrength: number;
  time: number;
}

const clampLook = (v: number, lo: number, hi: number) =>
  Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo;

/** The visible difference the toggle promises, by atmosphere.
 * The first grade (saturation 1.06, contrast 1.03, four-tap
 * bloom at 0.045, vignette 0.16) read as "exact same" in the
 * owner's Mac A/B, partly because the desktop lens pauses
 * while the composite presents. Every row here therefore sits
 * clearly past that whisper — saturation at least 1.12, bloom
 * at least 0.17, clarity replacing the lens's sharpening —
 * while staying a grade, not a filter: highlights roll off in
 * the shader, clarity detail is clamped so sign text keeps its
 * edges, the vignette leaves the centre where the player reads
 * the street, and the HUD is DOM above the canvas, untouched.
 * Day gets richer sky and split tone; golden hour leans warm;
 * night and wet weather push bloom and cool shadows (neon on
 * wet pavement); interiors warm the practical lights and drop
 * the sky and sun entirely; fog tones clarity and contrast
 * back so the haze stays haze.
 *
 * Owner A/B at Broadway/50th (2026-12-22, off vs on): richer
 * colour, but very dark. The crush was arithmetic, not the
 * detail layer — contrast 1.10 around middle grey pulled every
 * shadow down, the 0.24 vignette took another ~16% off the
 * corners, the cool split tone multiplied shadow red by 0.90,
 * and the only shadow lift ran at night/indoors/in rain, so a
 * shaded daytime facade got all of the darkening and none of
 * the opening. The rebalance keeps the quality rows exactly
 * (saturation, bloom, clarity, sky, sun, grain) and pays the
 * brightness back where it was taken: a bounded exposure per
 * atmosphere, a shadow-only lift that is gone by the
 * highlights, contrast eased to ~1.05 in day, and a vignette
 * roughly halved and pushed outward. Night keeps its mood —
 * less exposure than day, more lift, the deepest vignette of
 * the set — it just stops crushing the street to black. */
// Owner A/B at West 46th/Times Square (2026-12-23, off vs on):
// the off frame read softer and bloomier than the on frame —
// the desktop lens grades while WebGPU is off and pauses while
// the composite presents, and daytime bloom sat at its floor
// behind a strict highlight mask while clarity/contrast kept
// the on frame hard. The rebalance gives the composite the
// softness back: bloom and halation up in every atmosphere
// (day most, proportionally), clarity/local-tone/contrast
// eased, saturation and exposure untouched so the richness
// stays, and the shader's highlight mask, ring radii and
// shoulder widened to match (webgpuComposite.ts). Still a
// grade, not a wash: bloom remains highlight-masked, so
// midtone facades and sign text keep their edges.
//
// Second owner A/B, same corner (2026-12-23): the softness
// inverted by time of day — at dusk/night off was softer and
// on sharper/richer, while live daytime on was bloomier with
// the sky blown white. Clarity and local tone had no night
// term at all, so the unsharp ran at daytime strength against
// night's hard window edges, and daytime bloom was feeding on
// the sky and clouds themselves. The grade is now split by
// time of day: night/dusk bloom and halation climb well past
// day while clarity, local tone and contrast fall away (the
// shader widens the bloom rings, lowers the highlight
// threshold for lit windows and signs, and blends a whisper
// of the neighbour blur back in); day keeps its bloom for
// signs and glass glints but the shader refuses sky/cloud
// bloom, exposure eases a step with the shadow lift paying
// the street back, and highlights shoulder earlier. Richness
// (saturation, split tone) stays in both.
export function webgpuCompositeLookFor(
  input: WebGpuCompositeLookInput,
): WebGpuCompositeLook {
  const dayness = clampLook(input.dayness, 0, 1);
  const golden = clampLook(input.golden, 0, 1);
  const nightness = clampLook(input.nightness, 0, 1);
  const wet = input.weather === "wet" ? 1 : input.weather === "fog" ? 0.45 : 0;
  const fog = input.weather === "fog" ? 1 : 0;
  const interior = input.interior ? 1 : 0;
  const label = interior
    ? "interior practicals"
    : wet >= 1
      ? nightness > 0.45 ? "wet night neon" : "wet daylight"
      : fog
        ? "fog grade"
        : golden > 0.45
          ? "golden hour"
          : nightness > 0.55
            ? "night neon"
            : dayness > 0.55
              ? "day cinematic"
              : "dusk cinematic";
  return {
    label,
    // Brightness payback (owner A/B above): day and dusk get
    // the most exposure, night the least so it stays night,
    // fog and interiors sit between. The lift runs the other
    // way — deepest where the frame is darkest.
    exposure: clampLook(
      1.052 - nightness * 0.012 - wet * 0.008 - fog * 0.018 -
        interior * 0.004,
      1.02, 1.06),
    shadowLift: clampLook(
      0.048 + nightness * 0.014 + wet * 0.008 + interior * 0.008 -
        fog * 0.004,
      0.035, 0.072),
    saturation: clampLook(
      1.27 + golden * 0.05 + nightness * 0.02 - wet * 0.03 - fog * 0.02 -
        interior * 0.03,
      1.18, 1.34),
    // Contrast now falls at night instead of rising: against
    // lit-window edges it was half the dusk hardness.
    contrast: clampLook(
      1.03 - nightness * 0.018 + golden * 0.004 - fog * 0.026 -
        wet * 0.006,
      1.01, 1.06),
    // Bloom is a night effect first: day keeps enough for
    // signs and glints (the shader keeps it off the sky),
    // dusk and night climb well past it so windows and signs
    // actually glow.
    bloom: clampLook(
      0.3 + nightness * 0.28 + golden * 0.07 + wet * 0.07 +
        interior * 0.03 - fog * 0.01,
      0.26, 0.68),
    // Clarity is a day effect: full against sunlit detail,
    // nearly half at night, where the same unsharp against
    // hard window edges read as sharpness, not detail.
    clarity: clampLook(
      0.235 - nightness * 0.105 - golden * 0.02 - fog * 0.11 -
        wet * 0.03 - interior * 0.02,
      0.08, 0.25),
    // Local tone follows clarity: separation by day, soft
    // pools of light by night. Fog keeps its haze, interiors
    // keep their practicals gentle.
    localTone: clampLook(
      0.125 - nightness * 0.05 - fog * 0.055 - wet * 0.015 -
        interior * 0.03,
      0.05, 0.15),
    // Halation follows bloom's logic at a fraction of its
    // weight: night and wet streets fringe their signs,
    // fog keeps its haze uncoloured, interiors barely.
    halation: clampLook(
      0.06 + nightness * 0.06 + golden * 0.02 + wet * 0.015 -
        fog * 0.025 - interior * 0.02,
      0.02, 0.14),
    vignette: clampLook(
      0.13 + nightness * 0.05 + golden * 0.015 - interior * 0.025 -
        fog * 0.015 - wet * 0.01,
      0.10, 0.19),
    grain: clampLook(
      0.006 + nightness * 0.010 + wet * 0.003 - interior * 0.002,
      0.004, 0.018),
    warm: clampLook(
      0.34 + golden * 0.18 + interior * 0.14 + nightness * 0.04 -
        wet * 0.06 - fog * 0.04,
      0.24, 0.56),
    cool: clampLook(
      0.30 + nightness * 0.16 + wet * 0.16 - interior * 0.06 - golden * 0.04,
      0.22, 0.54),
    wet,
    interior,
    sky: interior ? 0 : clampLook(
      0.48 + dayness * 0.24 + golden * 0.12 - wet * 0.22 - fog * 0.32 -
        nightness * 0.18,
      0.12, 0.9),
    dayness,
    golden,
    nightness,
    sunUv: [
      clampLook(input.sunUv[0], -0.5, 1.5),
      clampLook(input.sunUv[1], -0.5, 1.5),
    ],
    sunStrength: interior
      ? 0
      : clampLook(input.sunStrength * 0.24 * (1 - wet * 0.55) * (1 - fog),
        0, 0.34),
    time: Number.isFinite(input.time) ? input.time : 0,
  };
}

export const WEBGPU_COMPOSITE_GAPS: readonly string[] = [
  "The city scene still renders through WebGL; WebGPU presents the finished frame through a WGSL cinematic grade (bloom, clarity, split tone, sky/sun glow). Sky, fog, weather, water, characters and interiors are the shipped WebGL frame underneath.",
  "The desktop lens (depth blur + occlusion) pauses while the composite presents and the copied frame carries no depth, so WGSL clarity is local contrast, not depth of field; far-city depth separation is aerial perspective only.",
  "Bench PNG captures are the WebGL frame; the WGSL grade is not in the PNG.",
  "Each frame pays a full-frame copy into WebGPU. If the A/B is slower, that copy is the measured answer.",
] as const;

/** Live composite state as the game reports it (snapshot/bench).
 * Every field is measured or decided, never estimated: textureMB
 * is the one frame texture's bytes, initMs is adapter+device+
 * pipeline wall time, submitMsAvg is CPU time to copy+submit. */
export interface WebGpuCompositeState {
  requested: boolean;
  eligible: boolean;
  eligibilityReason: string;
  /** "off" | "starting" | "active" | "fallback" */
  status: string;
  active: boolean;
  /** Fallback or refusal reason; "" while healthy/off by choice. */
  reason: string;
  /** The atmosphere grade presenting (webgpuCompositeLookFor
   * label); "" while off. */
  look: string;
  adapterInfo: string;
  format: string;
  width: number;
  height: number;
  textureMB: number;
  framesPresented: number;
  fallbacks: number;
  /** Why the composite last fell back (hard failure only:
   * device/context loss, validation, start failure — sustained
   * slow frames never drop an opt-in). "" if never. */
  lastFallbackReason: string;
  /** Automatic recovery attempts since the last healthy
   * presentation or explicit toggle-on. */
  retryAttempts: number;
  /** A recovery retry is scheduled; the saved opt-in stays on
   * either way, only the player's toggle turns it off. */
  retryScheduled: boolean;
  initMs: number | null;
  firstFrameMs: number | null;
  submitMsAvg: number | null;
}

export const WEBGPU_COMPOSITE_OFF: WebGpuCompositeState = {
  requested: false, eligible: false, eligibilityReason: "",
  status: "off", active: false, reason: "", look: "", adapterInfo: "",
  format: "", width: 0, height: 0, textureMB: 0,
  framesPresented: 0, fallbacks: 0,
  lastFallbackReason: "", retryAttempts: 0, retryScheduled: false,
  initMs: null, firstFrameMs: null, submitMsAvg: null,
};

/** Automatic recovery after a hard failure (device/context
 * loss, validation error, failed start): the opt-in stays on,
 * plain WebGL shows meanwhile, and the composite retries on a
 * widening delay — three attempts, then it waits for the
 * player's toggle or the next load rather than looping a
 * broken device forever. Sustained slow frames are not a
 * failure and never reach this: the governor spends pixels
 * and luxuries first, an explicit opt-in is the player's. */
export function webgpuRetryDelayMs(attemptsSoFar: number): number | null {
  if (!Number.isFinite(attemptsSoFar) || attemptsSoFar < 0) return 4000;
  if (attemptsSoFar === 0) return 4000;
  if (attemptsSoFar === 1) return 12000;
  if (attemptsSoFar === 2) return 30000;
  return null;
}

export function webgpuCompositeLines(state: WebGpuCompositeState): string[] {
  const num = (v: number | null, unit = "") =>
    v === null ? "unmeasured" : `${Math.round(v * 100) / 100}${unit}`;
  const lines = [
    `webgpu composite: ${state.status}` +
      `${state.active ? ` presenting ${state.width}x${state.height} ${state.format}` : ""}` +
      `${state.active && state.look ? ` · look ${state.look}` : ""}` +
      ` · requested ${state.requested ? "yes" : "no"}` +
      ` · eligible ${state.eligible ? "yes" : "no"} (${state.eligibilityReason})`,
  ];
  if (state.adapterInfo) lines.push(`adapter: ${state.adapterInfo}`);
  if (state.active || state.framesPresented > 0) {
    lines.push(
      `frames presented ${state.framesPresented} · frame texture ${num(state.textureMB, "MB")}` +
      ` · init ${num(state.initMs, "ms")} · first frame ${num(state.firstFrameMs, "ms")}` +
      ` · copy+submit avg ${num(state.submitMsAvg, "ms")}`,
    );
  }
  if (state.reason) lines.push(`fallback/refusal: ${state.reason}`);
  if (state.fallbacks > 0) lines.push(`fallbacks this session: ${state.fallbacks}`);
  if (state.lastFallbackReason) {
    lines.push(`last hard failure: ${state.lastFallbackReason}` +
      ` · recovery attempts ${state.retryAttempts}` +
      `${state.retryScheduled ? " · retry scheduled" : ""}` +
      ` · opt-in ${state.requested ? "stays on" : "off"}`);
  }
  for (const gap of WEBGPU_COMPOSITE_GAPS) lines.push(`- gap: ${gap}`);
  return lines;
}

/** One side of a bench A/B: the same bookmark measured with the
 * composite off (plain WebGL + lens) and on (WebGL + WGSL
 * composite, lens paused). Frame stats come from bench.ts. */
export interface WebGpuAbSide {
  p50Ms: number;
  p95Ms: number;
  fpsAtP50: number;
  heldMB: number;
  compositeTextureMB: number;
  initMs: number | null;
  active: boolean;
  reason: string;
  /** The atmosphere grade presenting on this side, when active. */
  look?: string;
}

export interface WebGpuAbDelta {
  p50DeltaMs: number;
  p95DeltaMs: number;
  fpsDelta: number;
  memoryDeltaMB: number;
  /** Plain-language reading; never claims more than two rows. */
  verdict: string;
}

export function webgpuAbDelta(off: WebGpuAbSide, on: WebGpuAbSide): WebGpuAbDelta {
  const p50DeltaMs = on.p50Ms - off.p50Ms;
  const p95DeltaMs = on.p95Ms - off.p95Ms;
  const fpsDelta = on.fpsAtP50 - off.fpsAtP50;
  const memoryDeltaMB =
    (on.heldMB + on.compositeTextureMB) - (off.heldMB + off.compositeTextureMB);
  const verdict = !on.active
    ? `Composite did not present (${on.reason || "inactive"}): this row is WebGL vs WebGL, no WebGPU evidence.`
    : Math.abs(p50DeltaMs) < 0.5 && Math.abs(p95DeltaMs) < 1
      ? "Within noise at this bookmark: the copy+grade costs no measurable frame time here."
      : p50DeltaMs > 0
        ? "Composite is slower at this bookmark: the full-frame copy is the likely bill."
        : "Composite measured faster at this bookmark — check the lens-paused gap before crediting WebGPU.";
  return { p50DeltaMs, p95DeltaMs, fpsDelta, memoryDeltaMB, verdict };
}
