// Phase H live half: the raw WebGPU probe. Loaded only behind
// the flag (dynamic import from BenchPanel under ?webgpu=1 or
// the panel's spike button), so an ordinary session never
// downloads, parses or runs any of it, and the shipped WebGL
// renderer is never touched: the probe makes its own adapter,
// device, buffers and offscreen texture, verifies a tiny
// compute job by readback, submits one tiny render, then
// destroys everything. It renders nothing the player sees.
//
// Raw WebGPU, deliberately not three/webgpu: that build is
// ~1.8 MB unminified in a single-file bundle, and evaluating a
// renderer must not tax every first load (phaseH.ts). The
// structural types below are the small slice of the WebGPU API
// the probe uses, declared locally so the spike needs no new
// type package and no lib change.

import {
  WEBGPU_PROBE_NOT_RUN,
  type WebGpuProbeFacts,
} from "./phaseH";

// --- the API slice the probe uses -------------------------------------------

interface GpuLimitsLike {
  maxTextureDimension2D?: number;
  maxBufferSize?: number;
  maxStorageBufferBindingSize?: number;
  maxComputeWorkgroupSizeX?: number;
  maxBindGroups?: number;
}
interface GpuAdapterInfoLike {
  vendor?: string;
  architecture?: string;
  device?: string;
  description?: string;
}
interface GpuBufferLike {
  mapAsync(mode: number): Promise<void>;
  getMappedRange(): ArrayBuffer;
  unmap(): void;
  destroy(): void;
}
interface GpuTextureLike { destroy(): void }
interface GpuDeviceLike {
  limits: GpuLimitsLike;
  features: { forEach(cb: (name: string) => void): void };
  queue: {
    submit(commands: unknown[]): void;
    writeBuffer(buffer: GpuBufferLike, offset: number, data: Float32Array): void;
    onSubmittedWorkDone(): Promise<void>;
  };
  createBuffer(desc: Record<string, unknown>): GpuBufferLike;
  createTexture(desc: Record<string, unknown>): GpuTextureLike & {
    createView(): unknown;
  };
  createShaderModule(desc: { code: string }): unknown;
  createComputePipeline(desc: Record<string, unknown>): {
    getBindGroupLayout(index: number): unknown;
  };
  createRenderPipeline(desc: Record<string, unknown>): unknown;
  createBindGroup(desc: Record<string, unknown>): unknown;
  createCommandEncoder(): {
    beginComputePass(): {
      setPipeline(pipeline: unknown): void;
      setBindGroup(index: number, group: unknown): void;
      dispatchWorkgroups(x: number): void;
      end(): void;
    };
    beginRenderPass(desc: Record<string, unknown>): {
      setPipeline(pipeline: unknown): void;
      draw(vertices: number): void;
      end(): void;
    };
    copyBufferToBuffer(
      src: GpuBufferLike, srcOffset: number,
      dst: GpuBufferLike, dstOffset: number, size: number,
    ): void;
    finish(): unknown;
  };
  pushErrorScope(filter: string): void;
  popErrorScope(): Promise<{ message: string } | null>;
  destroy(): void;
}
interface GpuAdapterLike {
  limits: GpuLimitsLike;
  features: { forEach(cb: (name: string) => void): void };
  info?: GpuAdapterInfoLike;
  isFallbackAdapter?: boolean;
  requestDevice(): Promise<GpuDeviceLike>;
  requestAdapterInfo?: () => Promise<GpuAdapterInfoLike>;
}
interface GpuLike {
  requestAdapter(options?: { powerPreference?: string }):
    Promise<GpuAdapterLike | null>;
}

// WebGPU usage bits (GPUBufferUsage / GPUTextureUsage / GPUMapMode),
// spelled out so the probe needs no ambient WebGPU globals.
const BUFFER_STORAGE = 0x0080;
const BUFFER_COPY_SRC = 0x0004;
const BUFFER_COPY_DST = 0x0008;
const BUFFER_MAP_READ = 0x0001;
const TEXTURE_RENDER_ATTACHMENT = 0x10;
const MAP_READ = 0x0001;

const PROBE_TIMEOUT_MS = 8_000;
const COMPUTE_COUNT = 1024;

const withTimeout = <T>(work: Promise<T>, label: string): Promise<T> =>
  Promise.race([
    work,
    new Promise<T>((_, reject) => {
      setTimeout(() => reject(new Error(`${label} timed out after ${PROBE_TIMEOUT_MS}ms`)),
        PROBE_TIMEOUT_MS);
    }),
  ]);

const mb = (bytes: number | undefined): number | null =>
  typeof bytes === "number" && Number.isFinite(bytes)
    ? Math.round((bytes / 1_048_576) * 10) / 10
    : null;
const plain = (v: number | undefined): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

/** Run the spike once and report facts; never throws. Every
 * resource it creates is destroyed before it returns, including
 * on the error paths, so a phone that just proved WebGPU works
 * is not left holding a second GPU device beside the game's. */
export async function runWebGpuSpike(): Promise<WebGpuProbeFacts> {
  const facts: WebGpuProbeFacts = { ...WEBGPU_PROBE_NOT_RUN, features: [] };
  const gpu = (navigator as Navigator & { gpu?: GpuLike }).gpu;
  if (!gpu || typeof gpu.requestAdapter !== "function") return facts;
  facts.apiPresent = true;

  let device: GpuDeviceLike | null = null;
  const buffers: GpuBufferLike[] = [];
  const textures: GpuTextureLike[] = [];
  try {
    const adapter = await withTimeout(
      gpu.requestAdapter({ powerPreference: "high-performance" }),
      "requestAdapter");
    if (!adapter) return facts;
    facts.adapter = true;
    facts.fallbackAdapter = typeof adapter.isFallbackAdapter === "boolean"
      ? adapter.isFallbackAdapter : null;
    // Identity is best-effort: several browsers withhold it, and
    // an empty string in the report is the honest answer there.
    let info = adapter.info;
    if (!info && adapter.requestAdapterInfo) {
      info = await withTimeout(adapter.requestAdapterInfo(), "requestAdapterInfo")
        .catch(() => undefined);
    }
    facts.adapterInfo = [info?.vendor, info?.architecture, info?.device,
      info?.description].filter((s) => s && s.trim()).join(" / ");
    adapter.features?.forEach((name) => facts.features.push(name));
    facts.features.sort();

    device = await withTimeout(adapter.requestDevice(), "requestDevice");
    facts.device = true;
    const limits = device.limits ?? adapter.limits ?? {};
    facts.maxTextureDimension2D = plain(limits.maxTextureDimension2D);
    facts.maxBufferSizeMB = mb(limits.maxBufferSize);
    facts.maxStorageBufferBindingSizeMB = mb(limits.maxStorageBufferBindingSize);
    facts.maxComputeWorkgroupSizeX = plain(limits.maxComputeWorkgroupSizeX);
    facts.maxBindGroups = plain(limits.maxBindGroups);

    // Verified compute: double 1024 known floats on the GPU and
    // read them back. Passing means shader compile, dispatch,
    // storage buffers and readback all genuinely work here —
    // the minimum a city renderer would ask of the API.
    const computeStart = performance.now();
    device.pushErrorScope("validation");
    const input = new Float32Array(COMPUTE_COUNT);
    for (let i = 0; i < COMPUTE_COUNT; i++) input[i] = i + 0.5;
    const storage = device.createBuffer({
      size: input.byteLength,
      usage: BUFFER_STORAGE | BUFFER_COPY_SRC | BUFFER_COPY_DST,
    });
    buffers.push(storage);
    device.queue.writeBuffer(storage, 0, input);
    const readback = device.createBuffer({
      size: input.byteLength,
      usage: BUFFER_MAP_READ | BUFFER_COPY_DST,
    });
    buffers.push(readback);
    const computeModule = device.createShaderModule({
      code: `
        @group(0) @binding(0) var<storage, read_write> data: array<f32>;
        @compute @workgroup_size(64)
        fn main(@builtin(global_invocation_id) id: vec3<u32>) {
          if (id.x < ${COMPUTE_COUNT}u) { data[id.x] = data[id.x] * 2.0; }
        }`,
    });
    const computePipeline = device.createComputePipeline({
      layout: "auto",
      compute: { module: computeModule, entryPoint: "main" },
    });
    const bindGroup = device.createBindGroup({
      layout: computePipeline.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: storage } }],
    });
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(computePipeline);
    pass.setBindGroup(0, bindGroup);
    pass.dispatchWorkgroups(COMPUTE_COUNT / 64);
    pass.end();
    encoder.copyBufferToBuffer(storage, 0, readback, 0, input.byteLength);
    device.queue.submit([encoder.finish()]);
    await withTimeout(device.queue.onSubmittedWorkDone(), "compute submit");
    await withTimeout(readback.mapAsync(MAP_READ), "compute readback");
    const out = new Float32Array(readback.getMappedRange());
    let computeOk = out.length === COMPUTE_COUNT;
    for (let i = 0; computeOk && i < COMPUTE_COUNT; i++) {
      if (out[i] !== (i + 0.5) * 2) computeOk = false;
    }
    readback.unmap();
    const computeError = await device.popErrorScope();
    facts.computeOk = computeOk && !computeError;
    facts.computeMs = performance.now() - computeStart;
    if (computeError && !facts.error) facts.error = computeError.message;

    // Offscreen render: one triangle into a 128² colour texture
    // with a depth attachment — the shape of a city frame's
    // target, at a size that costs a phone nothing. Completion
    // without a validation error is the pass; pixels are not
    // read back, because the verdict never claims more than
    // "the render path works here".
    const renderStart = performance.now();
    device.pushErrorScope("validation");
    const colour = device.createTexture({
      size: [128, 128],
      format: "bgra8unorm",
      usage: TEXTURE_RENDER_ATTACHMENT,
    });
    textures.push(colour);
    const depth = device.createTexture({
      size: [128, 128],
      format: "depth24plus",
      usage: TEXTURE_RENDER_ATTACHMENT,
    });
    textures.push(depth);
    const renderModule = device.createShaderModule({
      code: `
        @vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
          var pos = array<vec2<f32>, 3>(
            vec2<f32>(0.0, 0.5), vec2<f32>(-0.5, -0.5), vec2<f32>(0.5, -0.5));
          return vec4<f32>(pos[i], 0.0, 1.0);
        }
        @fragment fn fs() -> @location(0) vec4<f32> {
          return vec4<f32>(1.0, 0.82, 0.4, 1.0);
        }`,
    });
    const renderPipeline = device.createRenderPipeline({
      layout: "auto",
      vertex: { module: renderModule, entryPoint: "vs" },
      fragment: {
        module: renderModule, entryPoint: "fs",
        targets: [{ format: "bgra8unorm" }],
      },
      depthStencil: { format: "depth24plus", depthWriteEnabled: true, depthCompare: "less" },
    });
    const renderEncoder = device.createCommandEncoder();
    const renderPass = renderEncoder.beginRenderPass({
      colorAttachments: [{
        view: colour.createView(),
        clearValue: { r: 0.04, g: 0.05, b: 0.1, a: 1 },
        loadOp: "clear",
        storeOp: "store",
      }],
      depthStencilAttachment: {
        view: depth.createView(),
        depthClearValue: 1,
        depthLoadOp: "clear",
        depthStoreOp: "store",
      },
    });
    renderPass.setPipeline(renderPipeline);
    renderPass.draw(3);
    renderPass.end();
    device.queue.submit([renderEncoder.finish()]);
    await withTimeout(device.queue.onSubmittedWorkDone(), "render submit");
    const renderError = await device.popErrorScope();
    facts.renderOk = !renderError;
    facts.renderMs = performance.now() - renderStart;
    if (renderError && !facts.error) facts.error = renderError.message;
  } catch (error) {
    facts.error = error instanceof Error ? error.message : String(error);
    // A job that threw mid-flight did not pass — say so, rather
    // than leaving it "not run" beside the error that stopped it.
    if (facts.device && facts.computeOk === null) facts.computeOk = false;
    else if (facts.computeOk === true && facts.renderOk === null) {
      facts.renderOk = false;
    }
  } finally {
    for (const buffer of buffers) { try { buffer.destroy(); } catch { /* already gone */ } }
    for (const texture of textures) { try { texture.destroy(); } catch { /* already gone */ } }
    try { device?.destroy(); } catch { /* already gone */ }
  }
  return facts;
}
