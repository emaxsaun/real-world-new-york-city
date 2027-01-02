// WebGPU composite: the live half of the Phase H spike slice
// (phaseH.ts holds the pure eligibility/A-B logic and the
// named gaps). Loaded only by dynamic import after
// webgpuCompositeEligible() has said yes and the player opted
// in — mobile included since 2026-12-23, still defaulted off —
// so an unasked or software-GPU session never downloads,
// parses or runs any of this, and never allocates a WebGPU
// adapter, device, texture or canvas.
//
// What it does, exactly: the city renders through the shipped
// WebGL path as always. Each finished frame, this module copies
// the WebGL canvas into a WebGPU texture and presents it
// through a WGSL cinematic grade (multi-scale highlight bloom,
// clamped local-contrast clarity, richer saturation, an
// open-shadow exposure lift, warm/cool split tone, sky and
// sun glow, a gentle vignette, grain —
// phaseH.ts webgpuCompositeLookFor drives it by atmosphere) on
// a pointer-events-none canvas stacked over the WebGL one. The
// first grade was too polite to see in the owner's Mac A/B;
// this one is meant to be unmistakable when toggled, and it is
// still off by default, like mouse capture. The WebGL frame underneath
// is complete at all times, so every failure — no API, no
// adapter, software fallback adapter, device loss, validation
// error, a copy that throws — is a hide-the-canvas fallback to
// plain WebGL, never a blank frame.
//
// Raw WebGPU, deliberately not three/webgpu: that build is
// ~1.8 MB unminified in a single-file bundle and would tax
// every first load, phones included, for a desktop experiment
// (phaseH.ts). The structural types below are the slice of the
// API this module uses, declared locally like webgpuSpike.ts.

import type { WebGpuCompositeLook } from "./phaseH";

export interface WebGpuCompositeStats {
  adapterInfo: string;
  format: string;
  width: number;
  height: number;
  textureMB: number;
  framesPresented: number;
  initMs: number;
  firstFrameMs: number | null;
  submitMsAvg: number | null;
  /** The atmosphere grade last presented (phaseH.ts label). */
  look: string;
}

export interface WebGpuCompositeHandle {
  /** Copy the finished WebGL frame and present it through the
   * WGSL cinematic grade for this frame's atmosphere. False
   * means the composite failed and has hidden itself; the
   * caller falls back to plain WebGL for good. */
  present: (source: HTMLCanvasElement, look: WebGpuCompositeLook) => boolean;
  stats: () => WebGpuCompositeStats;
  destroy: () => void;
}

// --- the API slice this module uses ------------------------------------------

interface GpuBufferLike { destroy(): void }
interface GpuTextureLike {
  createView(): unknown;
  destroy(): void;
}
interface GpuDeviceLike {
  lost: Promise<{ reason?: string; message?: string }>;
  onuncapturederror: ((event: { error?: { message?: string } }) => void) | null;
  queue: {
    submit(commands: unknown[]): void;
    writeBuffer(buffer: GpuBufferLike, offset: number, data: Float32Array): void;
    copyExternalImageToTexture(
      source: { source: HTMLCanvasElement; flipY?: boolean },
      destination: { texture: GpuTextureLike },
      copySize: [number, number],
    ): void;
  };
  createBuffer(desc: Record<string, unknown>): GpuBufferLike;
  createTexture(desc: Record<string, unknown>): GpuTextureLike;
  createSampler(desc: Record<string, unknown>): unknown;
  createShaderModule(desc: { code: string }): unknown;
  createRenderPipeline(desc: Record<string, unknown>): {
    getBindGroupLayout(index: number): unknown;
  };
  createBindGroup(desc: Record<string, unknown>): unknown;
  createCommandEncoder(): {
    beginRenderPass(desc: Record<string, unknown>): {
      setPipeline(pipeline: unknown): void;
      setBindGroup(index: number, group: unknown): void;
      draw(vertices: number): void;
      end(): void;
    };
    finish(): unknown;
  };
  destroy(): void;
}
interface GpuAdapterInfoLike {
  vendor?: string;
  architecture?: string;
  device?: string;
  description?: string;
}
interface GpuAdapterLike {
  info?: GpuAdapterInfoLike;
  isFallbackAdapter?: boolean;
  requestDevice(): Promise<GpuDeviceLike>;
  requestAdapterInfo?: () => Promise<GpuAdapterInfoLike>;
}
interface GpuCanvasContextLike {
  configure(desc: Record<string, unknown>): void;
  unconfigure(): void;
  getCurrentTexture(): GpuTextureLike;
}
interface GpuLike {
  requestAdapter(options?: { powerPreference?: string }):
    Promise<GpuAdapterLike | null>;
  getPreferredCanvasFormat(): string;
}

// WebGPU usage bits (GPUTextureUsage / GPUBufferUsage), spelled
// out so the module needs no ambient WebGPU globals.
const TEXTURE_BINDING = 0x04;
const TEXTURE_COPY_DST = 0x02;
const TEXTURE_RENDER_ATTACHMENT = 0x10;
const BUFFER_UNIFORM = 0x0040;
const BUFFER_COPY_DST = 0x0008;

const INIT_TIMEOUT_MS = 8_000;

const withTimeout = <T>(work: Promise<T>, label: string): Promise<T> =>
  Promise.race([
    work,
    new Promise<T>((_, reject) => {
      setTimeout(() => reject(new Error(`${label} timed out after ${INIT_TIMEOUT_MS}ms`)),
        INIT_TIMEOUT_MS);
    }),
  ]);

// The grade, in sRGB space: the copied frame is already
// tone-mapped and colour-converted by the WebGL path, so this
// pass grades like a film print — clarity first (clamped, so
// sign text and faces keep their edges), multi-scale
// highlight bloom (signs, lamps, wet streaks, sky), sky
// richness and sun glow masked to bright sky so neither
// bleeds through a tower, warm/cool split tone, saturation
// and a gentle S-curve, then the brightness the owner's
// Broadway/50th A/B asked for: a bounded print exposure with
// a soft highlight shoulder and a shadow-only lift, so the
// richer colour stays and the shaded street opens back up.
// A vignette that leaves the centre and mid-frame readable,
// and grain that lives in the shadows. Parameters arrive per
// frame from phaseH.ts webgpuCompositeLookFor; every weight
// is bounded there, and the HUD is DOM above this canvas.
const WGSL = /* wgsl */ `
  struct Params {
    texel: vec2<f32>,
    vignette: f32,
    saturation: f32,
    contrast: f32,
    bloom: f32,
    clarity: f32,
    grain: f32,
    warm: f32,
    cool: f32,
    wet: f32,
    interior: f32,
    sunUv: vec2<f32>,
    sunStrength: f32,
    time: f32,
    dayness: f32,
    golden: f32,
    nightness: f32,
    sky: f32,
    exposure: f32,
    shadowLift: f32,
    localTone: f32,
    halation: f32,
  }
  @group(0) @binding(0) var frameTex: texture_2d<f32>;
  @group(0) @binding(1) var frameSampler: sampler;
  @group(0) @binding(2) var<uniform> params: Params;

  struct VsOut {
    @builtin(position) pos: vec4<f32>,
    @location(0) uv: vec2<f32>,
  }
  @vertex fn vs(@builtin(vertex_index) i: u32) -> VsOut {
    var p = array<vec2<f32>, 3>(
      vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
    var out: VsOut;
    out.pos = vec4<f32>(p[i], 0.0, 1.0);
    // Texture row 0 is the top of the copied canvas; clip y is up.
    out.uv = vec2<f32>((p[i].x + 1.0) * 0.5, (1.0 - p[i].y) * 0.5);
    return out;
  }

  fn sampleFrame(uv: vec2<f32>) -> vec3<f32> {
    return textureSample(frameTex, frameSampler, uv).rgb;
  }
  fn lumaOf(c: vec3<f32>) -> f32 {
    return dot(c, vec3<f32>(0.2126, 0.7152, 0.0722));
  }
  // Highlights only, so midtones stay put: a lit sign or lamp
  // blooms, a bright facade merely glows a little. The mask is
  // time-of-day aware (W46 A/Bs, 2026-12-23): by day the
  // threshold sits high and sky/cloud colours are refused —
  // bloom feeding on the sky itself was blowing it white —
  // while saturated signs and glass glints still pass. At
  // dusk/night the threshold drops so lit windows and signs
  // glow properly, and nothing is refused: the sky is dark.
  fn highlight(c: vec3<f32>) -> vec3<f32> {
    let peak = max(c.r, max(c.g, c.b));
    let low = min(c.r, min(c.g, c.b));
    let dusk = max(params.nightness, params.golden * 0.65);
    // Indoors the night threshold is a trap: a lit station's white
    // tile and the name tag are the brightest things in frame, so
    // bloom stamped ghost copies of both up the stairwell
    // (Broadway, 2026-12-25). Enclosed spaces keep a daytime-high
    // threshold and refuse neutral-bright fields like sky.
    let threshold = mix(0.56, 0.38, dusk) + params.interior * 0.2;
    var mask = smoothstep(threshold, threshold + 0.42, peak);
    let blueField = smoothstep(0.02, 0.16, c.b - max(c.r, c.g)) *
      smoothstep(0.50, 0.80, peak);
    let neutralBright = (1.0 - smoothstep(0.03, 0.14, peak - low)) *
      smoothstep(0.66, 0.90, peak);
    let skyLike = max(blueField, neutralBright * 0.9);
    mask *= 1.0 - 0.82 * skyLike *
      max(params.dayness, params.interior * 0.9) *
      (1.0 - params.golden * 0.35 * (1.0 - params.interior));
    return c * pow(mask, mix(1.6, 1.25, dusk));
  }

  @fragment fn fs(in: VsOut) -> @location(0) vec4<f32> {
    let base = sampleFrame(in.uv);
    let baseLuma = lumaOf(base);
    let basePeak = max(base.r, max(base.g, base.b));

    // Clarity: local contrast against a tight neighbour blur,
    // detail clamped so a sign's letters or a face never halo.
    // This replaces the paused desktop lens's sharpening.
    let ct = params.texel * 1.6;
    let blur = (
      sampleFrame(in.uv + vec2<f32>( ct.x, 0.0)) +
      sampleFrame(in.uv + vec2<f32>(-ct.x, 0.0)) +
      sampleFrame(in.uv + vec2<f32>(0.0,  ct.y)) +
      sampleFrame(in.uv + vec2<f32>(0.0, -ct.y))) * 0.25;
    let detail = clamp(base - blur, vec3<f32>(-0.14), vec3<f32>(0.14));
    var c = base + detail * params.clarity;
    // Night softness: blend a whisper of the neighbour blur
    // back in after dark, so the composite is the softer of
    // the two frames at night (the lens it replaces softens
    // the off frame) while daytime detail stays untouched.
    let softness = clamp(params.nightness * 0.17 +
      params.golden * 0.06, 0.0, 0.20) *
      (1.0 - params.interior * 0.45);
    c = mix(c, blur, softness);

    // Two rings share samples with the wide local-tone filter.
    // Twelve directions keep highlights round with half the samples
    // of the previous three-ring filter.
    var dirs = array<vec2<f32>, 12>(
      vec2<f32>(1.0, 0.0), vec2<f32>(-1.0, 0.0),
      vec2<f32>(0.0, 1.0), vec2<f32>(0.0, -1.0),
      vec2<f32>(0.866, 0.5), vec2<f32>(-0.866, 0.5),
      vec2<f32>(0.866, -0.5), vec2<f32>(-0.866, -0.5),
      vec2<f32>(0.5, 0.866), vec2<f32>(-0.5, 0.866),
      vec2<f32>(0.5, -0.866), vec2<f32>(-0.5, -0.866));
    var bloomColor = vec3<f32>(0.0);
    var bloomWeight = 0.0;
    // Sixth gloss phase: the outer ring doubles as the wide
    // local-tone reference. Its plain average is already
    // being sampled for bloom, so the wider separation
    // costs arithmetic, not texture taps.
    var ringAverage = vec3<f32>(0.0);
    // Rings widen after dark: a tight daytime halo for glints,
    // a broad soft one at night so a tower of lit windows
    // glows as a field instead of speckling.
    let innerR = 6.5 + params.nightness * 4.5 + params.golden * 1.5;
    let outerR = 19.0 + params.nightness * 10.0 + params.golden * 3.5;
    for (var i = 0; i < 12; i++) {
      let dir = dirs[i];
      let vertical = abs(dir.y);
      let innerW = 1.0 + params.wet * vertical * 0.35;
      bloomColor += highlight(sampleFrame(
        in.uv + dir * params.texel * innerR)) * innerW;
      bloomWeight += innerW;
      let outerW = 0.34 + params.nightness * 0.22 +
        params.wet * vertical * 0.4;
      let outerSample = sampleFrame(in.uv + dir * params.texel * outerR);
      bloomColor += highlight(outerSample) * outerW;
      bloomWeight += outerW;
      ringAverage += outerSample;
    }
    let bloomAvg = bloomColor / max(bloomWeight, 0.001);
    c += bloomAvg * params.bloom * (1.0 - params.interior * 0.45);
    // Seventh gloss phase (final): warm halation — film's red
    // fringe bleeding from true highlights, measured from the
    // same bloom taps, so it costs arithmetic, not samples.
    // Signs and lamps fringe; a bright facade, already masked
    // out of bloomColor, does not.
    let redDominance = smoothstep(0.08, 0.35, bloomAvg.r - bloomAvg.g);
    c += bloomAvg * vec3<f32>(1.0, 0.72, 0.46) * params.halation *
      (0.35 - redDominance * 0.28);
    // Local tone: clamped separation from the wide surround,
    // gentler than clarity and at a larger scale — a shaded
    // facade steps back from the sunlit street, a lit sign
    // steps forward from its wall, and neither halos because
    // the detail term is clamped like clarity's.
    let wideDetail = clamp(base - ringAverage * (1.0 / 12.0),
      vec3<f32>(-0.16), vec3<f32>(0.16));
    // Separate architectural detail mostly in luminance to avoid colored
    // fringes on window frames and signage.
    c += mix(vec3<f32>(lumaOf(wideDetail)), wideDetail, 0.35) * params.localTone * 1.6;

    // Sky richness: deepen blue sky, enrich a warm one, only
    // where the frame actually reads as sky (upper frame,
    // blue- or amber-dominant, bright) and never indoors.
    let topness = 1.0 - smoothstep(0.28, 0.72, in.uv.y);
    let blueSky = smoothstep(0.015, 0.16, base.b - max(base.r, base.g));
    let warmSky = smoothstep(0.04, 0.28, base.r - base.b) *
      smoothstep(0.25, 0.70, baseLuma);
    let skyMask = topness * max(blueSky, warmSky) * params.sky *
      (1.0 - params.interior);
    let richSky = vec3<f32>(
      base.r * (0.95 + params.golden * 0.15),
      base.g * (1.00 + params.golden * 0.05),
      min(0.97, base.b * (1.09 - params.golden * 0.20) +
        0.025 * (1.0 - params.golden)));
    c = mix(c, richSky, skyMask * 0.52);

    // Sun glow at the projected sun, masked to sky and true
    // highlights so it cannot shine through a tower.
    let aspect = params.texel.y / max(params.texel.x, 0.000001);
    let sunDelta = (in.uv - params.sunUv) * vec2<f32>(aspect, 1.0);
    let sunDist2 = dot(sunDelta, sunDelta);
    let sunMask = clamp(
      0.18 + skyMask * 1.15 + smoothstep(0.65, 1.0, basePeak),
      0.0, 1.0) * (1.0 - params.interior);
    let glow = (exp(-sunDist2 * 22.0) * 0.75 +
      exp(-sunDist2 * 4.5) * 0.25) * params.sunStrength * sunMask;
    c += vec3<f32>(1.0, 0.72, 0.42) * glow;

    // Split tone: cool shadows, warm highlights — the print
    // look that separates a graded frame from a screenshot.
    // The multipliers stay near 1.0: the first grade's 0.90
    // shadow red was part of the daytime crush.
    let toneLuma = clamp(lumaOf(c), 0.0, 1.0);
    let shadowMask = (1.0 - toneLuma) * (1.0 - toneLuma);
    let highMask = toneLuma * toneLuma;
    let coolGrade = c * vec3<f32>(0.94, 1.00, 1.10) +
      vec3<f32>(0.0, 0.003, 0.014);
    c = mix(c, coolGrade, shadowMask * params.cool);
    let warmGrade = c * vec3<f32>(1.08, 1.02, 0.94) +
      vec3<f32>(0.014, 0.005, 0.0);
    c = mix(c, warmGrade, highMask * params.warm);

    // Saturation (unchanged — the richer colour is the point),
    // a gentler contrast, then print exposure with a soft
    // shoulder so bloomed signs and bright sky roll off
    // instead of clipping to white.
    let satLuma = lumaOf(c);
    c = mix(vec3<f32>(satLuma), c, params.saturation);
    // Separate warm practicals and cool reflected light in the midtones.
    // Preserve luminance so switching renderers keeps the same exposure.
    let chroma = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
    let mid = smoothstep(0.08, 0.30, satLuma) * (1.0 - smoothstep(0.68, 0.95, satLuma));
    let warmCool = clamp((c.r - c.b) * 2.5, -1.0, 1.0) * mid *
      smoothstep(0.02, 0.18, chroma) * (1.0 - params.interior * 0.5);
    c += vec3<f32>(0.035, -0.0043, -0.06) * warmCool;
    c = (c - 0.5) * params.contrast + 0.5;
    c *= params.exposure;
    // Highlight shoulder, earlier and firmer by day so sky
    // and glass roll off instead of clipping white; later at
    // night so lit windows keep their glow.
    let knee = mix(0.80, 0.71,
      params.dayness * (1.0 - params.golden * 0.4));
    let shoulder = mix(0.42, 0.58, params.dayness);
    c -= max(c - vec3<f32>(knee), vec3<f32>(0.0)) * shoulder;
    // Shadow-only lift, every atmosphere: full at black,
    // squared falloff so midtones barely move and highlights
    // not at all. This is what opens a shaded facade, the
    // plaza in building shadow and a night street without
    // washing the blacks or flattening the bloom above it.
    let shadowRoom = 1.0 - clamp(satLuma, 0.0, 1.0);
    let lift = params.shadowLift * shadowRoom * shadowRoom;
    c += vec3<f32>(lift * 0.92, lift, lift * 1.08);

    // Vignette: the centre and mid-frame, where the player
    // reads the street, stay clear; only the corners seat
    // the subject, and at roughly half the old weight.
    let d = distance(in.uv, vec2<f32>(0.5, 0.46));
    c *= 1.0 - params.vignette * smoothstep(0.42, 0.92, d);

    // Grain, mostly in shadow and midtone, re-seeded at
    // 24 Hz so it reads as film, not as a fixed pattern.
    let seed = floor(in.pos.xy) +
      vec2<f32>(floor(params.time * 24.0) * 17.0,
        floor(params.time * 24.0) * 29.0);
    let hash = fract(sin(dot(seed, vec2<f32>(12.9898, 78.233))) *
      43758.5453);
    c += (hash - 0.5) * params.grain *
      (0.35 + 0.65 * (1.0 - clamp(satLuma, 0.0, 1.0)));

    return vec4<f32>(clamp(c, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
  }
`;

/** Build the composite over `container`, inserted before
 * `before` (the CSS grade layer, which hides while this
 * presents). Throws with a player-readable reason on any
 * failure; the caller stays on plain WebGL. `onLost` fires if
 * the device is lost or an uncaptured error lands after a
 * successful start — the handle has already hidden itself. */
export async function createWebGpuComposite(
  container: HTMLElement,
  before: HTMLElement | null,
  onLost: (reason: string) => void,
): Promise<WebGpuCompositeHandle> {
  const initStart = performance.now();
  const gpu = (navigator as Navigator & { gpu?: GpuLike }).gpu;
  if (!gpu || typeof gpu.requestAdapter !== "function") {
    throw new Error("WebGPU is not available in this browser — staying on WebGL.");
  }
  const adapter = await withTimeout(
    gpu.requestAdapter({ powerPreference: "high-performance" }),
    "requestAdapter");
  if (!adapter) {
    throw new Error("No WebGPU adapter answered — staying on WebGL.");
  }
  if (adapter.isFallbackAdapter === true) {
    throw new Error("Only a software WebGPU adapter is offered — staying on WebGL.");
  }
  let info = adapter.info;
  if (!info && adapter.requestAdapterInfo) {
    info = await withTimeout(adapter.requestAdapterInfo(), "requestAdapterInfo")
      .catch(() => undefined);
  }
  const adapterInfo = [info?.vendor, info?.architecture, info?.device,
    info?.description].filter((s) => s && s.trim()).join(" / ");
  const device = await withTimeout(adapter.requestDevice(), "requestDevice");

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.dataset.webgpuComposite = "1";
  canvas.style.cssText =
    "position:absolute;inset:0;width:100%;height:100%;display:none;" +
    "pointer-events:none;touch-action:none;user-select:none;" +
    "-webkit-user-select:none;-webkit-touch-callout:none;" +
    "-webkit-tap-highlight-color:transparent;";
  const context = canvas.getContext("webgpu") as unknown as
    GpuCanvasContextLike | null;
  if (!context) {
    try { device.destroy(); } catch { /* already gone */ }
    throw new Error("The WebGPU canvas context was refused — staying on WebGL.");
  }
  const format = gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: "opaque" });

  const sampler = device.createSampler({
    magFilter: "linear", minFilter: "linear",
    addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge",
  });
  const uniforms = device.createBuffer({
    // Six vec4 rows: the WGSL Params struct, in order.
    size: 96, usage: BUFFER_UNIFORM | BUFFER_COPY_DST,
  });
  const uniformValues = new Float32Array(24);
  const module = device.createShaderModule({ code: WGSL });
  const pipeline = device.createRenderPipeline({
    layout: "auto",
    vertex: { module, entryPoint: "vs" },
    fragment: { module, entryPoint: "fs", targets: [{ format }] },
    primitive: { topology: "triangle-list" },
  });

  let texture: GpuTextureLike | null = null;
  let bindGroup: unknown = null;
  let width = 0;
  let height = 0;
  let framesPresented = 0;
  let firstFrameMs: number | null = null;
  let submitMsAvg: number | null = null;
  let lastLook = "";
  let dead = false;
  const initMs = performance.now() - initStart;

  const teardown = () => {
    canvas.style.display = "none";
    try { texture?.destroy(); } catch { /* already gone */ }
    texture = null;
    bindGroup = null;
    try { uniforms.destroy(); } catch { /* already gone */ }
    try { context.unconfigure(); } catch { /* already gone */ }
    canvas.remove();
    try { device.destroy(); } catch { /* already gone */ }
  };
  const fail = (reason: string) => {
    if (dead) return;
    dead = true;
    teardown();
    onLost(reason);
  };
  // Device loss and uncaptured validation errors are fallback
  // events, not crashes: the WebGL frame is already underneath.
  void device.lost.then((lost) => {
    if (!dead) {
      fail(`WebGPU device lost${lost?.message ? `: ${lost.message}` : ""} — back on WebGL.`);
    }
  }).catch(() => { /* a rejected lost promise is still just a fallback */ });
  device.onuncapturederror = (event) => {
    fail(`WebGPU error${event.error?.message ? `: ${event.error.message}` : ""} — back on WebGL.`);
  };

  container.insertBefore(canvas, before);

  const present = (
    source: HTMLCanvasElement, look: WebGpuCompositeLook,
  ): boolean => {
    if (dead) return false;
    const submitStart = performance.now();
    try {
      const w = Math.max(1, source.width);
      const h = Math.max(1, source.height);
      if (!texture || w !== width || h !== height) {
        // One frame texture, recreated only when the drawing
        // buffer changes size (resize, pixel-ratio governor).
        try { texture?.destroy(); } catch { /* already gone */ }
        width = w;
        height = h;
        canvas.width = w;
        canvas.height = h;
        texture = device.createTexture({
          size: [w, h],
          format: "rgba8unorm",
          usage: TEXTURE_BINDING | TEXTURE_COPY_DST | TEXTURE_RENDER_ATTACHMENT,
        });
        bindGroup = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: texture.createView() },
            { binding: 1, resource: sampler },
            { binding: 2, resource: { buffer: uniforms } },
          ],
        });
      }
      // The atmosphere grade rides every frame (96 bytes): the
      // sun moves, weather turns, interiors warm — the look
      // follows without a pipeline or bind-group rebuild.
      uniformValues.set([
        1 / width, 1 / height, look.vignette, look.saturation,
        look.contrast, look.bloom, look.clarity, look.grain,
        look.warm, look.cool, look.wet, look.interior,
        look.sunUv[0], look.sunUv[1], look.sunStrength, look.time,
        look.dayness, look.golden, look.nightness, look.sky,
        look.exposure, look.shadowLift, look.localTone, look.halation,
      ]);
      device.queue.writeBuffer(uniforms, 0, uniformValues);
      lastLook = look.label;
      // Same task as the WebGL render that filled `source`, so
      // the drawing buffer is still valid without paying
      // preserveDrawingBuffer on every ordinary frame.
      device.queue.copyExternalImageToTexture(
        { source, flipY: false }, { texture }, [width, height]);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: context.getCurrentTexture().createView(),
          clearValue: { r: 0.04, g: 0.05, b: 0.1, a: 1 },
          loadOp: "clear",
          storeOp: "store",
        }],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
    } catch (error) {
      fail(`WebGPU composite failed: ${error instanceof Error ? error.message : String(error)} — back on WebGL.`);
      return false;
    }
    framesPresented++;
    if (firstFrameMs === null) {
      firstFrameMs = performance.now() - initStart;
      canvas.style.display = "block";
    }
    const submitMs = performance.now() - submitStart;
    submitMsAvg = submitMsAvg === null
      ? submitMs : submitMsAvg * 0.92 + submitMs * 0.08;
    return true;
  };

  return {
    present,
    stats: () => ({
      adapterInfo,
      format,
      width,
      height,
      textureMB: (width * height * 4) / 1_048_576,
      framesPresented,
      initMs,
      firstFrameMs,
      submitMsAvg,
      look: lastLook,
    }),
    destroy: () => {
      if (dead) return;
      dead = true;
      teardown();
    },
  };
}
