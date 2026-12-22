// Phase H of the second polish pass: the WebGPU spike, the pure
// half. Evaluate and recommend only — WebGL stays the baseline,
// no migration, nothing in the shipped renderer changes.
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
 * where the spike reports; it never changes the renderer. */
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
    "phaseH WebGPU spike (flag-gated probe; the game still renders through WebGL)",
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
