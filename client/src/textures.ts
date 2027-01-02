// Procedural city materials, drawn on canvas at load. No photo textures:
// crisp drawn detail that holds up at eye level on the sidewalk — recessed
// windows with frames and sills, brick courses, stone joints, curtain wall,
// lit interiors — in a dozen facade eras and a handful of storefronts, so
// neighbors stop looking like clones. Which era a building wears is decided
// in game.ts from its OpenStreetMap facts (year built, material, colour,
// kind, height); this file only knows how each era looks.

import * as THREE from "three";
import {
  SURFACE_SPECS, detailMapSize, detailTextureBytes,
  normalMapData, ormMapData, type SurfaceKind,
} from "./surfaceDetail";
import { storefrontDepthPlan } from "./segment6Look";
import {
  STOREFRONT_EMISSIVE_SCALE, windowEmissiveScale,
} from "./lookPass";

export type LightMode = "dusk" | "day";

/** Deterministic pseudo-random stream, so a texture looks the same every load. */
function rng(seed: number): () => number {
  let s = Math.abs(Math.floor(seed)) % 2147483647 || 1;
  return () => {
    s = (s * 48271) % 2147483647;
    return s / 2147483647;
  };
}

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
  const b = Math.min(255, Math.round((n & 255) * f));
  return `rgb(${r},${g},${b})`;
}

/**
 * Painted bloom: the soft halo a lit window spills onto its own
 * wall, drawn into the emissive canvas that already exists.
 *
 * Why painted: the softness the owner liked at first load was
 * transient — a compact device starts at pixel ratio 1.0 and
 * earns sharper steps as frames prove themselves (leanGrade.ts),
 * so the upscale blur that read as bloom sharpened away as the
 * city settled. A halo in texture space does not care what the
 * pixel ratio does: the glow is stable from first frame to
 * earned ceiling, on WebGL, with no full-screen pass a phone
 * budget refuses. It is deliberately modest — the loaded frame
 * and the WebGPU grade's sharp richness are also liked
 * (2026-12-23), so this keeps a breath of spill around lit
 * glass and leaves every edge, sign and sash exactly as sharp
 * as it was. Concentric expanded rects, not shadowBlur: the
 * same halo at phone and desktop canvas scales.
 */
function paintEmissiveBloom(
  e: CanvasRenderingContext2D, hex: string,
  x: number, y: number, w: number, h: number,
): void {
  const n = parseInt(hex.slice(1), 16);
  if (!Number.isFinite(n)) return;
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const reach = Math.max(6, Math.min(24, Math.min(w, h) * 0.2));
  const steps: readonly (readonly [number, number])[] = [
    [1, 0.018], [0.72, 0.026], [0.48, 0.036], [0.28, 0.048], [0.13, 0.06],
  ];
  for (const [fraction, alpha] of steps) {
    const pad = reach * fraction;
    e.fillStyle = `rgba(${r},${g},${b},${alpha})`;
    e.fillRect(x - pad, y - pad, w + pad * 2, h + pad * 2);
  }
}

/** The phone budget, decided once. An iPhone reload under memory pressure
 * is the browser killing the page, and the old numbers invited it: one
 * tile's storefront atlas alone was 3072x3072 (about 50 MB with mipmaps),
 * with a dozen tiles, photo fronts and sign pills on top. On a phone every
 * procedural texture is drawn at half size — the atlas becomes 1536x1536,
 * facades 512 wide — which quarters the texture memory while the drawing
 * code keeps its logical coordinates. game.ts pairs this with a hard tile
 * cap, cache eviction and smaller build slices. */
const nav = typeof navigator !== "undefined"
  ? navigator as Navigator & { deviceMemory?: number } : null;
/** Budget Android (Moto G class): little RAM and/or few cores behind a
 * coarse pointer. Chrome exposes deviceMemory in coarse buckets. */
export const BUDGET_DEVICE =
  typeof window !== "undefined" &&
  window.matchMedia("(pointer: coarse)").matches &&
  ((nav?.deviceMemory ?? 8) <= 4 || (nav?.hardwareConcurrency ?? 8) <= 4);
export const COMPACT_DEVICE =
  typeof window !== "undefined" &&
  (/iPhone|iPod|iPad/.test(navigator.userAgent) ||
    // iPadOS reports as Macintosh; touch points give it away. The 9th-gen
    // iPad (810 CSS px short side) used to miss the phone budget by
    // 210 px and reload Times Square on desktop textures and tile caps.
    (/Macintosh/.test(navigator.userAgent) && (nav?.maxTouchPoints ?? 0) > 1) ||
    BUDGET_DEVICE ||
    (window.matchMedia("(pointer: coarse)").matches &&
      Math.min(window.screen.width, window.screen.height) <= 820));
const TEXTURE_SCALE = COMPACT_DEVICE ? 0.5 : 1;

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = Math.max(2, Math.round(w * TEXTURE_SCALE));
  c.height = Math.max(2, Math.round(h * TEXTURE_SCALE));
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.scale(TEXTURE_SCALE, TEXTURE_SCALE);
  return [c, g];
}

/** The desktop detail tier. A MacBook at native pixels resolves every
 * canvas the phone budget sized: the same painting code, in the same
 * logical coordinates, on twice the texels — leaf edges, bark fissures,
 * sidewalk grain and jacket folds stop being the softest thing in the
 * frame. Compact devices get exactly the canvas they always did. */
export const DESKTOP_DETAIL = COMPACT_DEVICE ? 1 : 2;
function hiCanvas(w: number, h: number, factor = DESKTOP_DETAIL): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const [c, g] = canvas(w * factor, h * factor);
  g.scale(factor, factor);
  return [c, g];
}

function toTexture(c: HTMLCanvasElement, repeat = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  // Grazing surfaces (ceiling, carpet, facade band, road) moire
  // into regular stripes when the anisotropic footprint is
  // starved: 8 was not enough on the owner's iPad at its starting
  // pixel ratio (2026-12-26, fourth striping report, street
  // included). 16 is what Apple GPUs offer and three.js clamps
  // to the device max; the extra taps are spent only where the
  // footprint is elongated, which is exactly where the lines were.
  tex.anisotropy = BUDGET_DEVICE ? 4 : 16;
  return tex;
}

function speckle(
  g: CanvasRenderingContext2D, rand: () => number, w: number, h: number,
  count: number, alpha: number, size = 2.4,
) {
  for (let i = 0; i < count; i++) {
    g.fillStyle = rand() < 0.5 ? `rgba(0,0,0,${alpha * rand()})` : `rgba(255,255,255,${alpha * 0.7 * rand()})`;
    g.fillRect(rand() * w, rand() * h, 1 + rand() * size, 1 + rand() * size);
  }
}

// ---------------------------------------------------------------------------
// Gloss: the shared detail that stops flat colour reading as plastic
//
// Most of the city is vertex-coloured geometry — benches, counters, salon
// chairs, trunks, bridge steel — and flat colour under smooth light is
// what made it look primitive next to its own painted facades. One small
// near-white canvas rides every one of those materials: fine grain, soft
// wear, a darker foot where a thing meets the ground and a whisper of
// edge shade, so a box reads as a made object instead of a primitive.
// It is one 256 px texture shared by the whole city; no tile pays for it
// twice and no geometry changes.

let detailTex: THREE.CanvasTexture | null = null;
export function detailTexture(): THREE.CanvasTexture {
  if (detailTex) return detailTex;
  const [c, g] = hiCanvas(256, 256);
  const rand = rng(20261221);
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, 256, 256);
  // Broad tonal wear, the way real surfaces never hold one value
  for (let i = 0; i < 110; i++) {
    const x = rand() * 256, y = rand() * 256, r = 14 + rand() * 58;
    const grad = g.createRadialGradient(x, y, 1, x, y, r);
    grad.addColorStop(0, rand() < 0.58 ? `rgba(38,34,30,${0.03 + rand() * 0.06})` : `rgba(255,252,246,${0.04 + rand() * 0.05})`);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  // Fine grain at two scales — kept faint and sparse. Denser,
  // stronger speckle streaked into visible striping wherever a
  // large face wore this canvas at a grazing angle and the
  // compact starting pixel ratio (apartment ceiling and walls,
  // 2026-12-26 retest): each texel row averages differently, and
  // anisotropic sampling stretches that difference into lines.
  // The broad wear above carries the surface; grain only breaks
  // up flatness at arm's length.
  speckle(g, rand, 256, 256, 700, 0.018, 2.2);
  speckle(g, rand, 256, 256, 220, 0.014, 4);
  // No directional scuffs: stretched over a whole wall or ceiling
  // face (box UVs are 0..1 per face) the old horizontal strokes
  // became the long odd lines across apartment walls and the
  // street (2026-12-25 retest, WebGL). Wear stays isotropic.
  // The foot of a thing is darker than its top: contact shade baked into
  // the v axis, which boxes, cylinders and canopies all agree on. Canvas
  // bottom is v=0, the ground end of every face.
  const foot = g.createLinearGradient(0, 256, 0, 0);
  foot.addColorStop(0, "rgba(24,22,20,0.08)");
  foot.addColorStop(0.14, "rgba(24,22,20,0.035)");
  foot.addColorStop(0.38, "rgba(24,22,20,0)");
  foot.addColorStop(0.92, "rgba(255,255,255,0)");
  foot.addColorStop(1, "rgba(255,255,255,0.02)");
  g.fillStyle = foot;
  g.fillRect(0, 0, 256, 256);
  // Edge shade, stronger top and bottom than at the sides: a cylinder's
  // u seam must never draw a stripe down a lamp post.
  for (const [x0, y0, x1, y1, a] of [
    [0, 256, 0, 228, 0.05], [0, 0, 0, 20, 0.03], [0, 0, 14, 0, 0.02], [256, 0, 242, 0, 0.02],
  ] as [number, number, number, number, number][]) {
    const grad = g.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, `rgba(20,18,16,${a})`);
    grad.addColorStop(1, "rgba(20,18,16,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
  }
  detailTex = toTexture(c, false);
  return detailTex;
}

/** Road paint that has lived in New York: chipped edges, tire polish down
 * the middle, asphalt showing through. Lane dashes and zebra stripes are
 * each UV-mapped 0..1, so one canvas wears every marking in the city.
 * Near-white, so the marking's own colour (white, yellow) tints it and
 * the chips read as the dark road through either. */
let paintWearTex: THREE.CanvasTexture | null = null;
export function wornPaintTexture(): THREE.CanvasTexture {
  if (paintWearTex) return paintWearTex;
  const [c, g] = canvas(128, 256);
  const rand = rng(71717);
  g.fillStyle = "#f4f4f0";
  g.fillRect(0, 0, 128, 256);
  // Glass bead sparkle and grime
  speckle(g, rand, 128, 256, 2600, 0.16, 1.5);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(52,50,48,${0.06 + rand() * 0.12})`;
    g.beginPath();
    g.ellipse(rand() * 128, rand() * 256, 6 + rand() * 22, 10 + rand() * 40, 0, 0, Math.PI * 2);
    g.fill();
  }
  // Chips: dark asphalt bites, denser and bigger at the edges
  for (let i = 0; i < 520; i++) {
    const edge = rand();
    const x = edge < 0.62 ? (rand() < 0.5 ? rand() * rand() * 30 : 128 - rand() * rand() * 30) : rand() * 128;
    const y = rand() * 256;
    const r = 1 + rand() * rand() * 6.5;
    g.fillStyle = `rgba(${34 + rand() * 22},${34 + rand() * 20},${38 + rand() * 20},${0.55 + rand() * 0.45})`;
    g.beginPath();
    g.ellipse(x, y, r, r * (0.5 + rand()), rand() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // A few long cracks and a tar snake crossing the paint
  g.strokeStyle = "rgba(30,30,34,0.5)";
  for (let i = 0; i < 7; i++) {
    g.lineWidth = 1 + rand() * 1.8;
    g.beginPath();
    let x = rand() * 128, y = rand() * 60;
    g.moveTo(x, y);
    for (let k = 0; k < 5; k++) { x += (rand() - 0.5) * 34; y += 26 + rand() * 30; g.lineTo(x, y); }
    g.stroke();
  }
  // Ends fade first
  for (const [y0, y1] of [[0, 26], [256, 230]] as [number, number][]) {
    const grad = g.createLinearGradient(0, y0, 0, y1);
    grad.addColorStop(0, "rgba(58,58,62,0.34)");
    grad.addColorStop(1, "rgba(58,58,62,0)");
    g.fillStyle = grad;
    g.fillRect(0, Math.min(y0, y1), 128, 26);
  }
  paintWearTex = toTexture(c, false);
  return paintWearTex;
}

/** Windows for the distant massing. A budget-blocked tile across the park
 * used to stand as flat grey slabs — the single most primitive thing in
 * a screenshot. One neutral canvas, tinted per building by vertex
 * colour, UV-scaled in real metres by the caller: punched windows with
 * varied glass, floor lines, a little grime. Eight bays by six floors. */
export const MASSING_BAYS = 8;
export const MASSING_FLOORS = 6;
let massingTex: THREE.CanvasTexture | null = null;
export function massingTexture(): THREE.CanvasTexture {
  if (massingTex) return massingTex;
  const [c, g] = canvas(512, 512);
  const rand = rng(31337);
  g.fillStyle = "#d8d4cc";
  g.fillRect(0, 0, 512, 512);
  const bay = 512 / MASSING_BAYS;
  const floor = 512 / MASSING_FLOORS;
  for (let f = 0; f < MASSING_FLOORS; f++) {
    // Floor band shade and a lit ledge line
    g.fillStyle = "rgba(60,56,50,0.34)";
    g.fillRect(0, f * floor, 512, 2.5);
    g.fillStyle = "rgba(255,252,244,0.3)";
    g.fillRect(0, f * floor + 2.5, 512, 2);
    for (let b = 0; b < MASSING_BAYS; b++) {
      g.fillStyle = shade("#d8d4cc", 0.94 + rand() * 0.1);
      g.fillRect(b * bay + 1, f * floor + 5, bay - 2, floor - 6);
      const ww = bay * 0.46, wh = floor * 0.58;
      const x = b * bay + (bay - ww) / 2, y = f * floor + floor * 0.17;
      // Recess, glass with its own sky, sill
      g.fillStyle = "rgba(34,32,30,0.72)";
      g.fillRect(x - 3, y - 3, ww + 6, wh + 7);
      const vary = rand();
      const grad = g.createLinearGradient(x, y, x + ww * 0.6, y + wh);
      if (vary < 0.14) { grad.addColorStop(0, "#8d99a8"); grad.addColorStop(1, "#4a5462"); }
      else if (vary < 0.24) { grad.addColorStop(0, "#6e6258"); grad.addColorStop(1, "#3c3630"); }
      else { grad.addColorStop(0, "#46505e"); grad.addColorStop(0.5, "#2c333e"); grad.addColorStop(1, "#1e242e"); }
      g.fillStyle = grad;
      g.fillRect(x, y, ww, wh);
      g.fillStyle = "rgba(20,20,22,0.8)";
      g.fillRect(x + ww / 2 - 1.5, y, 3, wh);
      g.fillRect(x, y + wh * 0.32, ww, 2.5);
      if (rand() < 0.3) {
        g.fillStyle = "rgba(205,200,188,0.55)";
        g.fillRect(x + 2, y + 2, ww - 4, wh * (0.35 + rand() * 0.5));
      }
      g.fillStyle = "rgba(255,252,244,0.42)";
      g.fillRect(x - 4, y + wh + 4, ww + 8, 3);
      if (rand() < 0.55) {
        const sx = x + rand() * ww;
        const streak = g.createLinearGradient(0, y + wh + 7, 0, y + wh + 7 + floor * 0.34);
        streak.addColorStop(0, "rgba(50,46,42,0.22)");
        streak.addColorStop(1, "rgba(50,46,42,0)");
        g.fillStyle = streak;
        g.fillRect(sx, y + wh + 7, 2 + rand() * 4, floor * 0.34);
      }
    }
  }
  speckle(g, rand, 512, 512, 3200, 0.12, 1.8);
  massingTex = toTexture(c);
  return massingTex;
}

/** The city a glossy surface reflects. Phase A rebuilds this PMREM
 * from the current sky on atmosphere-bucket changes (skyDome.ts),
 * in the same render target, so materials created after the first
 * build pick it up from here and keep seeing the new sky. Only
 * glass, car paint and water sample it on compact tiers, so a
 * budget phone never pays for reflections on brick. */
let cityEnv: THREE.Texture | null = null;
/** The game registers the reflection environment once it has a
 * renderer, and clears it on dispose. */
export function setCityEnvironment(tex: THREE.Texture | null): void { cityEnv = tex; }
export function cityEnvironment(): THREE.Texture | null { return cityEnv; }

// ---------------------------------------------------------------------------
// Phase B surface detail: one shared normal + packed AO/roughness/
// metalness pair per material kind, generated once from the pure
// fields in surfaceDetail.ts (256² desktop, 128² compact). The same
// packed texture rides the aoMap, roughnessMap and metalnessMap
// slots — three reads .r/.g/.b — so brick, stone, concrete, asphalt,
// metal and glass finally answer light differently for two small
// uploads per kind and repeat, shared by every tile. Repeats are
// part of the cache key because a texture carries one transform;
// the pair count is capped in surfaceDetail.ts and held by guards,
// so a new repeat is a budget decision. Detail textures are never
// disposed with a tile: pruneMaterialCaches frees albedo/emissive
// only, and these outlive every neighborhood.

export interface SurfaceDetailMaps {
  normalMap: THREE.DataTexture;
  ormMap: THREE.DataTexture;
  normalScale: number;
}

const detailCache = new Map<string, SurfaceDetailMaps>();

function detailDataTexture(data: Uint8Array, size: number, rx: number, ry: number) {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  // The detail normal/ORM pair at anisotropy 4 was the weakest
  // link in the grazing chain: its formwork joints and aggregate
  // rows aliased into the same stripes the albedo wore. Match
  // the albedo's 16 (budget devices keep a leaner tap count).
  tex.anisotropy = BUDGET_DEVICE ? 4 : 16;
  tex.repeat.set(rx, ry);
  tex.needsUpdate = true;
  return tex;
}

export function surfaceDetailMaps(
  kind: SurfaceKind, repeatX: number, repeatY: number,
): SurfaceDetailMaps {
  const key = `${kind}:${repeatX}x${repeatY}`;
  const hit = detailCache.get(key);
  if (hit) return hit;
  const size = detailMapSize(COMPACT_DEVICE);
  const maps: SurfaceDetailMaps = {
    normalMap: detailDataTexture(normalMapData(kind, size), size, repeatX, repeatY),
    ormMap: detailDataTexture(ormMapData(kind, size), size, repeatX, repeatY),
    normalScale: SURFACE_SPECS[kind].normalScale,
  };
  detailCache.set(key, maps);
  return maps;
}

/** Dress a standard material in a kind's detail maps. Roughness and
 * metalness stay the caller's to set: the packed channels multiply
 * them, so 1 means "as authored in surfaceDetail.ts". */
export function withSurfaceDetail<T extends THREE.MeshStandardMaterial>(
  mat: T, kind: SurfaceKind, repeatX: number, repeatY: number,
  normalScale?: number,
): T {
  const maps = surfaceDetailMaps(kind, repeatX, repeatY);
  mat.normalMap = maps.normalMap;
  const scale = normalScale ?? maps.normalScale;
  mat.normalScale.set(scale, scale);
  mat.aoMap = maps.ormMap;
  mat.roughnessMap = maps.ormMap;
  mat.metalnessMap = maps.ormMap;
  return mat;
}

/** Deliberate distant softness for building skins (2026-12-26):
 * before the old earned-resolution step landed, distant towers
 * read softer — an accidental bloom the owner preferred — while
 * the settled frame's sharpness was the quality he wanted to
 * keep. Both, from entry, with no minutes-long swing between
 * them: the renderer starts at settled sharpness (leanGrade.ts)
 * and building albedo/emissive sampling takes a distance mip
 * bias, zero inside 60 m where detail is read, ramping to just
 * over half a mip level by 280 m so lit windows melt into a
 * soft glow the way bloom spreads them, silhouettes and near
 * facades staying crisp. Inside the materials that already
 * draw — no full-screen pass on any tier — and scoped to
 * building skins so alpha-tested foliage never erodes. The
 * coarser distant mip also starves grazing moire, so softness
 * and the striping fix pull the same way. */
export function withDistantSoftness<T extends THREE.MeshStandardMaterial>(
  mat: T,
): T {
  const bias = (name: string) => `
    #ifdef USE_FOG
      float ${name} = 0.55 * smoothstep( 60.0, 280.0, vFogDepth );
    #else
      float ${name} = 0.0;
    #endif`;
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <map_fragment>", `
        #ifdef USE_MAP
          ${bias("rwSoftBiasMap")}
          vec4 sampledDiffuseColor = texture2D( map, vMapUv, rwSoftBiasMap );
          #ifdef DECODE_VIDEO_TEXTURE
            sampledDiffuseColor = sRGBTransferEOTF( sampledDiffuseColor );
          #endif
          diffuseColor *= sampledDiffuseColor;
        #endif`)
      .replace("#include <emissivemap_fragment>", `
        #ifdef USE_EMISSIVEMAP
          ${bias("rwSoftBiasEmissive")}
          vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv, rwSoftBiasEmissive );
          #ifdef DECODE_VIDEO_TEXTURE_EMISSIVE
            emissiveColor = sRGBTransferEOTF( emissiveColor );
          #endif
          totalEmissiveRadiance *= emissiveColor.rgb;
        #endif`);
  };
  mat.customProgramCacheKey = () => "rwnyc-distant-soft-v1";
  return mat;
}

/** Live detail-map GPU bytes and pair count, for the bench budget. */
export function surfaceDetailStats(): { pairs: number; bytes: number } {
  const per = detailTextureBytes(detailMapSize(COMPACT_DEVICE));
  return { pairs: detailCache.size, bytes: detailCache.size * 2 * per };
}

// ---------------------------------------------------------------------------
// Windows: the detail you actually stand in front of
// ---------------------------------------------------------------------------

// Lit interiors read as soft incandescent 2700K rooms, never clipped
// white rectangles: restrained amber/cream stops and muted cool office
// tones keep the skyline cohesive under ACES tone mapping and bloom.
const LIT_WARM = ["#e6be84", "#d9aa6e", "#eccda0", "#d4a368", "#e2ba86", "#d8ab74"];
const LIT_COOL = ["#8ea6bc", "#a0b5c7", "#859cb2", "#95abbf"];

/** One pane of glass: a lit interior with blinds and furniture silhouettes,
 * or a reflective dark pane with a sky sheen. Lit panes also land on the
 * emissive canvas, so at dusk the windows glow and the walls do not.
 * Curtain glass (`curtain`) is its own drawing citywide, every era:
 * a lit office is one small warm pane inside a dark reflective bay,
 * not the whole bay lit; unlit panes stay blue-black and regular,
 * mirroring sky between thick beams rather than checkerboarding
 * pale blinds and sun-struck slabs (2026-12-23 recognition pass). */
function drawGlass(
  g: CanvasRenderingContext2D, e: CanvasRenderingContext2D | null,
  x: number, y: number, w: number, h: number,
  mode: LightMode, litRatio: number, warm: number, rand: () => number,
  tint: string,
  opts?: { curtain?: boolean },
) {
  const curtain = opts?.curtain === true;
  if (mode === "dusk" && rand() < litRatio) {
    const palette = rand() < warm ? LIT_WARM : LIT_COOL;
    const color = palette[Math.floor(rand() * palette.length)] ?? "#ffc978";
    // The lit sub-pane: on a curtain wall only part of the bay is
    // lit — one office's glass inside the dark bay around it — so
    // dusk reads as scattered small warm panes on a dark slab.
    // Punched windows light whole, as a room behind a sash does.
    let lx = x, ly = y, lw = w, lh = h;
    if (curtain) {
      const base = g.createLinearGradient(x, y, x + w * 0.7, y + h);
      base.addColorStop(0, shade(tint, 1.2));
      base.addColorStop(0.5, shade(tint, 0.82));
      base.addColorStop(1, shade(tint, 0.55));
      g.fillStyle = base;
      g.fillRect(x, y, w, h);
      lw = w * (0.52 + rand() * 0.34);
      lh = h * (0.58 + rand() * 0.32);
      lx = x + rand() * (w - lw);
      ly = y + rand() * (h - lh) * 0.75;
    }
    const grad = g.createLinearGradient(lx, ly, lx, ly + lh);
    grad.addColorStop(0, shade(color, 1.02));
    grad.addColorStop(1, shade(color, 0.74));
    g.fillStyle = grad;
    g.fillRect(lx, ly, lw, lh);
    // Blinds drawn partway, a desk or a sofa against the glass
    if (rand() < 0.55) {
      const bh = lh * (0.15 + rand() * 0.45);
      g.fillStyle = "rgba(90,70,55,0.55)";
      g.fillRect(lx, ly, lw, bh);
      g.fillStyle = "rgba(60,45,35,0.35)";
      for (let by = ly + 4; by < ly + bh; by += 5) g.fillRect(lx, by, lw, 1.4);
    }
    if (rand() < 0.6) {
      g.fillStyle = "rgba(70,48,30,0.5)";
      const fw = lw * (0.3 + rand() * 0.5);
      g.fillRect(lx + rand() * (lw - fw), ly + lh * (0.72 + rand() * 0.12), fw, lh * 0.3);
    }
    // Ceiling lights in a row, and now and then somebody still at work
    if (rand() < 0.7) {
      g.fillStyle = curtain ? "rgba(255,238,208,0.8)" : "rgba(255,252,238,0.95)";
      const lights = 2 + Math.floor(rand() * 3);
      for (let l = 0; l < lights; l++) {
        g.fillRect(lx + (lw / lights) * l + lw * 0.06, ly + lh * 0.05, lw / lights - lw * 0.12, Math.max(2, lh * 0.035));
      }
    }
    if (rand() < 0.22) {
      const px = lx + lw * (0.2 + rand() * 0.6);
      g.fillStyle = "rgba(52,38,30,0.75)";
      g.beginPath();
      g.arc(px, ly + lh * 0.62, Math.max(2.5, lw * 0.07), 0, Math.PI * 2);
      g.fill();
      g.fillRect(px - lw * 0.08, ly + lh * 0.68, lw * 0.16, lh * 0.32);
    }
    if (rand() < 0.35) {
      // A plant on the sill, a shelf of boxes — the room is somebody's
      g.fillStyle = "rgba(46,70,44,0.65)";
      const px = lx + lw * (0.1 + rand() * 0.7);
      for (let l = 0; l < 7; l++) {
        g.beginPath();
        g.ellipse(px + (rand() - 0.5) * lw * 0.2, ly + lh * (0.78 + rand() * 0.12), lw * 0.05, lh * 0.07, rand(), 0, Math.PI * 2);
        g.fill();
      }
    }
    if (e) {
      // Photographic window glow: soft vertical falloff inside the room
      // (warmer near the lower-middle, shaded under the ceiling/blinds)
      // so the shared emissive scale yields natural lit interiors rather
      // than stark pure-white rectangles against pitch-black walls.
      paintEmissiveBloom(e, color, lx, ly, lw, lh);
      const emGrad = e.createLinearGradient(lx, ly, lx, ly + lh);
      emGrad.addColorStop(0, shade(color, curtain ? 0.34 : 0.42));
      emGrad.addColorStop(0.55, shade(color, curtain ? 0.50 : 0.62));
      emGrad.addColorStop(1, shade(color, curtain ? 0.30 : 0.38));
      e.fillStyle = emGrad;
      e.fillRect(lx, ly, lw, lh);
    }
    return;
  }
  // No two panes reflect the same sky: each gets its own brightness, and
  // many carry the dark slab of the building across the street. A
  // curtain wall varies far less pane to pane — the real skin is a
  // regular grid of near-identical blue-black mirrors, and the wide
  // old spread is what checkerboarded it in daylight.
  const tn = parseInt(tint.slice(1), 16);
  const tintLum = Number.isFinite(tn)
    ? (0.3 * ((tn >> 16) & 255) + 0.55 * ((tn >> 8) & 255) +
      0.15 * (tn & 255)) / 255
    : 0.2;
  const vary = curtain ? 0.94 + rand() * 0.16 : 0.86 + rand() * 0.30;
  const grad = g.createLinearGradient(x, y, x + w * 0.7, y + h);
  if (mode === "dusk") {
    // Unlit curtain glass after dark reflects muted slate sky, not flat black.
    grad.addColorStop(0, shade(tint, (curtain ? 1.32 : 1.55) * vary));
    grad.addColorStop(0.45, shade(tint, (curtain ? 0.92 : 1.08) * vary));
    grad.addColorStop(1, shade(tint, (curtain ? 0.62 : 0.72) * vary));
  } else if (curtain) {
    // Cohesive reflective glass by day: smooth sky-to-horizon gradient
    // without harsh white-vs-black checkerboard contrast between panes.
    grad.addColorStop(0, shade(tint, 1.75 * vary));
    grad.addColorStop(0.5, shade(tint, 1.32 * vary));
    grad.addColorStop(1, shade(tint, 0.92 * vary));
  } else {
    grad.addColorStop(0, shade(tint, 1.85 * vary));
    grad.addColorStop(0.5, shade(tint, 1.38 * vary));
    grad.addColorStop(1, shade(tint, 0.98 * vary));
  }
  g.fillStyle = grad;
  g.fillRect(x, y, w, h);
  if (curtain && mode === "day") {
    const wash = Math.min(0.18, Math.max(0.04, 0.24 - tintLum * 0.34));
    const sky = g.createLinearGradient(x, y, x, y + h);
    sky.addColorStop(0, `rgba(74,128,190,${wash})`);
    sky.addColorStop(0.55, `rgba(92,126,162,${wash * 0.45})`);
    sky.addColorStop(1, "rgba(62,78,96,0.04)");
    g.fillStyle = sky;
    g.fillRect(x, y, w, h);
  }
  if (rand() < (curtain ? 0.36 : 0.55)) {
    // A light reflective curtain mirrors sky first and the tower
    // across the street second; on dark glass the reflected slab
    // is most of what the pane shows.
    g.fillStyle = mode === "dusk" ? `rgba(10,14,26,${curtain ? 0.4 : 0.5})`
      : `rgba(38,48,68,${tintLum > 0.45 ? 0.16 : curtain ? 0.3 : 0.42})`;
    const bw = w * (0.35 + rand() * 0.55);
    const bx = x + rand() * (w - bw * 0.6);
    const top = y + h * rand() * 0.45;
    g.fillRect(bx, top, bw, y + h - top);
    // The reflected tower's own lit windows, tiny and soft
    g.fillStyle = mode === "dusk" ? "rgba(255,214,150,0.42)" : "rgba(200,220,245,0.28)";
    for (let i = 0; i < (curtain ? 8 : 14); i++) {
      g.fillRect(bx + rand() * bw * 0.92, top + rand() * (y + h - top) * 0.92, Math.max(1.5, w * 0.035), Math.max(2, h * 0.045));
    }
  }
  if (rand() < (curtain ? 0.05 : 0.12)) {
    // Subtle grazing sky highlight instead of a blown white pane
    g.fillStyle = mode === "dusk"
      ? `rgba(235,192,152,${curtain ? 0.10 : 0.18})`
      : `rgba(220,232,242,${curtain ? 0.18 : 0.28})`;
    g.fillRect(x, y, w, h);
  }
  // A diagonal sky sheen, stronger on some panes than others
  if (rand() < 0.7) {
    g.fillStyle = `rgba(210,230,255,${(mode === "dusk" ? 0.04 : curtain ? 0.07 : 0.1) + rand() * (curtain ? 0.07 : 0.12)})`;
    g.beginPath();
    const sx = x + rand() * w * 0.6;
    g.moveTo(sx, y + h);
    g.lineTo(sx + w * 0.45, y);
    g.lineTo(sx + w * 0.75, y);
    g.lineTo(sx + w * 0.3, y + h);
    g.closePath();
    g.fill();
  }
  if (rand() < (curtain ? 0.12 : 0.3)) {
    // Closed blinds behind dark glass — rare and dim on a curtain
    // wall, where pale blind slabs were half the checkerboard.
    g.fillStyle = mode === "dusk"
      ? `rgba(150,145,135,${curtain ? 0.2 : 0.35})`
      : `rgba(200,198,190,${curtain ? 0.28 : 0.55})`;
    g.fillRect(x + 2, y + 2, w - 4, h * (0.4 + rand() * 0.55));
  }
}

// ---------------------------------------------------------------------------
// Facade eras
// ---------------------------------------------------------------------------

export interface FacadeDef {
  id: string;
  bays: number;
  floors: number;
  /** Meters per window bay / per floor — geometry fits whole bays and
   * whole floors to each wall, so no window is ever sliced by a corner. */
  bayW: number;
  floorH: number;
  base: string;
  masonry: boolean;
  /** Wall material family: picks the Phase B detail maps and the
   * lit-window emissive weight. */
  wall: "brick" | "stone" | "concrete" | "glass" | "panel" | "siding";
  /** Window kind and size as bay/floor fractions — the desktop
   * relief layer aligns its sills and lintels to these. */
  windows: "punched" | "curtain" | "ribbon" | "sparse";
  winW: number;
  winH: number;
  /** Guard-visible skin numbers (the style table below fills them):
   * frame/glass colour, dusk lit ratio and warmth, curtain beam
   * weight — the recognition bounds the guards assert citywide. */
  frame?: string;
  glass?: string;
  lit?: number;
  warm?: number;
  mullion?: number;
}

interface Style extends FacadeDef {
  frame: string;
  glass: string;
  lit: number;
  warm: number;
  ac: number;
  piers?: boolean;
  /** Curtain beam/mullion weight in canvas px (default 10): every
   * glass era carries a real beam grid — heaviest and blackest on
   * the black/dark/bronze towers, a step lighter on the reflective
   * stock, never the hairline the first curtain drawing used. The
   * weight is the building's own skin, chosen by colour evidence
   * and era, never one table for all. */
  mullion?: number;
  /** Spandrel is glass too (all-glass curtain), not a dark panel band. */
  spandrelGlass?: boolean;
  seed: number;
}

const STYLES: Style[] = [
  // Every glass era, one recognition rule (2026-12-23, owner
  // photographs of 875 Third at live/day/dusk vs the real tower):
  // sparser, warmer, smaller lit panes after dark; a thick regular
  // beam grid; reflective blue-black glass by day. The dark skins
  // carry it furthest, the reflective skins keep their colour —
  // but no era lights a quarter of its bays white any more, and
  // none is drawn with hairline mullions. Narrower bay modules
  // (1.4-2.0 m) are the real curtain rhythm the beams repeat at;
  // bay counts rose with them so each facade canvas keeps the
  // pixel size it had — no new texture memory on a phone.
  { id: "glass-dark", bays: 7, floors: 4, bayW: 2.0, floorH: 3.6, base: "#1e2838", masonry: false, wall: "glass", windows: "curtain", frame: "#0a0e16", glass: "#1a2a44", winW: 0.87, winH: 0.7, lit: 0.09, warm: 0.78, ac: 0, mullion: 13, seed: 1101 },
  // The black-glass tower: black beams at a narrow rhythm, a black
  // spandrel band every floor, glass that stays near-black and
  // mirrors the sky as blue-black sheen (875 Third Avenue, 1982,
  // is the type specimen the owner photographed 2026-12-23; the
  // same skin stands all over the 1970s-90s office stock, and
  // nothing here is special-cased to that address). Very few lit
  // panes, warm and small: at dusk the real building is a dark
  // slab with scattered lights, never a white checkerboard.
  { id: "glass-black", bays: 8, floors: 4, bayW: 1.4, floorH: 3.7, base: "#0d1219", masonry: false, wall: "glass", windows: "curtain", frame: "#030509", glass: "#16263c", winW: 0.8, winH: 0.66, lit: 0.07, warm: 0.8, ac: 0, mullion: 16, seed: 875875 },
  // The reflective blue curtain wall of part of the 1980s office
  // stock: sky-blue glass deepened toward blue-black, dark beams,
  // glass spandrels, bright sky reflection. It is one skin of
  // that era, not the era itself — the same years built black
  // glass in quantity (glass-black above), and a mapped or filed
  // colour outranks any era table (2026-12-23 correction).
  { id: "glass-light", bays: 8, floors: 4, bayW: 1.9, floorH: 3.6, base: "#5d7e99", masonry: false, wall: "glass", windows: "curtain", frame: "#202a35", glass: "#5d7e99", winW: 0.88, winH: 0.75, lit: 0.11, warm: 0.68, ac: 0, mullion: 9, spandrelGlass: true, seed: 24242 },
  { id: "glass-teal", bays: 7, floors: 4, bayW: 1.8, floorH: 3.4, base: "#32646c", masonry: false, wall: "glass", windows: "curtain", frame: "#16262a", glass: "#39666d", winW: 0.89, winH: 0.72, lit: 0.12, warm: 0.66, ac: 0, mullion: 10, spandrelGlass: true, seed: 2202 },
  { id: "glass-bronze", bays: 7, floors: 4, bayW: 2.0, floorH: 3.5, base: "#362e29", masonry: false, wall: "glass", windows: "curtain", frame: "#17120e", glass: "#312924", winW: 0.87, winH: 0.68, lit: 0.1, warm: 0.85, ac: 0, mullion: 13, seed: 3303 },
  { id: "limestone", bays: 6, floors: 4, bayW: 2.2, floorH: 3.4, base: "#c5b6a0", masonry: true, wall: "stone", windows: "punched", frame: "#3d3830", glass: "#2b3340", winW: 0.46, winH: 0.62, lit: 0.46, warm: 0.65, ac: 0.12, seed: 4404 },
  { id: "deco", bays: 7, floors: 4, bayW: 1.9, floorH: 3.3, base: "#aba08e", masonry: true, wall: "stone", windows: "punched", frame: "#2e2a24", glass: "#272f3d", winW: 0.5, winH: 0.66, lit: 0.5, warm: 0.6, ac: 0.08, piers: true, seed: 5505 },
  { id: "brick-red", bays: 6, floors: 4, bayW: 2.1, floorH: 3.1, base: "#8b5240", masonry: true, wall: "brick", windows: "punched", frame: "#33261e", glass: "#28303e", winW: 0.44, winH: 0.6, lit: 0.52, warm: 0.85, ac: 0.3, seed: 6606 },
  { id: "brick-brown", bays: 7, floors: 4, bayW: 1.8, floorH: 3.0, base: "#654f44", masonry: true, wall: "brick", windows: "punched", frame: "#2a1f19", glass: "#262d3a", winW: 0.46, winH: 0.6, lit: 0.56, warm: 0.9, ac: 0.38, seed: 7707 },
  { id: "brick-buff", bays: 6, floors: 4, bayW: 2.3, floorH: 3.3, base: "#b79972", masonry: true, wall: "brick", windows: "punched", frame: "#3a2f22", glass: "#2a323f", winW: 0.46, winH: 0.62, lit: 0.5, warm: 0.75, ac: 0.22, seed: 8808 },
  { id: "concrete", bays: 6, floors: 4, bayW: 2.4, floorH: 3.5, base: "#9a978f", masonry: true, wall: "concrete", windows: "ribbon", frame: "#33322e", glass: "#273140", winW: 0.96, winH: 0.46, lit: 0.2, warm: 0.65, ac: 0, seed: 9909 },
  { id: "panel", bays: 6, floors: 4, bayW: 2.3, floorH: 3.4, base: "#c4c5c0", masonry: true, wall: "panel", windows: "punched", frame: "#3a3d42", glass: "#2c3645", winW: 0.62, winH: 0.58, lit: 0.46, warm: 0.45, ac: 0.05, seed: 10101 },
  { id: "hotel", bays: 8, floors: 4, bayW: 1.7, floorH: 3.0, base: "#a0907e", masonry: true, wall: "stone", windows: "punched", frame: "#38302a", glass: "#29313f", winW: 0.52, winH: 0.58, lit: 0.66, warm: 0.95, ac: 0.5, seed: 11111 },
  { id: "glass-silver", bays: 8, floors: 4, bayW: 1.9, floorH: 3.6, base: "#6f8091", masonry: false, wall: "glass", windows: "curtain", frame: "#222b36", glass: "#5d6f82", winW: 0.88, winH: 0.73, lit: 0.11, warm: 0.65, ac: 0, mullion: 10, spandrelGlass: true, seed: 13131 },
  { id: "brick-ironspot", bays: 7, floors: 4, bayW: 1.9, floorH: 3.1, base: "#4c3a34", masonry: true, wall: "brick", windows: "punched", frame: "#241b17", glass: "#1f2739", winW: 0.44, winH: 0.62, lit: 0.54, warm: 0.9, ac: 0.34, seed: 14141 },
  { id: "terracotta", bays: 6, floors: 4, bayW: 2.1, floorH: 3.4, base: "#c98a5e", masonry: true, wall: "stone", windows: "punched", frame: "#3d2f24", glass: "#232c3e", winW: 0.5, winH: 0.66, lit: 0.48, warm: 0.7, ac: 0.14, piers: true, seed: 15151 },
  { id: "granite", bays: 6, floors: 4, bayW: 2.5, floorH: 3.7, base: "#6d6a72", masonry: true, wall: "panel", windows: "punched", frame: "#26242c", glass: "#212b42", winW: 0.58, winH: 0.62, lit: 0.44, warm: 0.4, ac: 0, seed: 16161 },
  { id: "theatre", bays: 6, floors: 3, bayW: 2.2, floorH: 4.0, base: "#7c4a3a", masonry: true, wall: "brick", windows: "sparse", frame: "#2e211b", glass: "#202839", winW: 0.34, winH: 0.4, lit: 0.3, warm: 0.9, ac: 0.1, seed: 12121 },
  // The outer boroughs: brownstones, rowhouses, siding, brick apartment
  // houses, warehouses and schoolhouses — not Midtown in a smaller hat.
  { id: "brownstone", bays: 4, floors: 4, bayW: 1.65, floorH: 3.25, base: "#6e4a3a", masonry: true, wall: "stone", windows: "punched", frame: "#2b201a", glass: "#222a3c", winW: 0.5, winH: 0.7, lit: 0.58, warm: 0.95, ac: 0.24, seed: 17171 },
  { id: "rowhouse", bays: 5, floors: 4, bayW: 1.75, floorH: 3.05, base: "#8a5a44", masonry: true, wall: "brick", windows: "punched", frame: "#33261e", glass: "#222a3c", winW: 0.48, winH: 0.66, lit: 0.56, warm: 0.92, ac: 0.34, seed: 18181 },
  { id: "house-siding", bays: 5, floors: 3, bayW: 1.8, floorH: 2.95, base: "#b9b2a2", masonry: false, wall: "siding", windows: "punched", frame: "#e6e1d4", glass: "#263248", winW: 0.52, winH: 0.6, lit: 0.52, warm: 0.95, ac: 0.16, seed: 19191 },
  { id: "house-brick", bays: 5, floors: 3, bayW: 1.85, floorH: 3.0, base: "#7d4b3c", masonry: true, wall: "brick", windows: "punched", frame: "#e0d8c8", glass: "#24304a", winW: 0.54, winH: 0.6, lit: 0.52, warm: 0.95, ac: 0.2, seed: 20202 },
  { id: "apartment", bays: 7, floors: 4, bayW: 1.9, floorH: 3.05, base: "#7a5142", masonry: true, wall: "brick", windows: "punched", frame: "#2e2620", glass: "#222c40", winW: 0.5, winH: 0.6, lit: 0.6, warm: 0.9, ac: 0.46, seed: 21212 },
  { id: "industrial", bays: 6, floors: 3, bayW: 2.6, floorH: 3.8, base: "#6f4a3e", masonry: true, wall: "brick", windows: "sparse", frame: "#26282c", glass: "#263448", winW: 0.62, winH: 0.58, lit: 0.28, warm: 0.55, ac: 0.04, seed: 22222 },
  { id: "schoolhouse", bays: 7, floors: 3, bayW: 2.1, floorH: 3.9, base: "#8a5c48", masonry: true, wall: "brick", windows: "punched", frame: "#3a342c", glass: "#2a3a52", winW: 0.62, winH: 0.68, lit: 0.4, warm: 0.7, ac: 0.08, seed: 23232 },
];

export const FACADE_DEFS: FacadeDef[] = STYLES;
export function facadeDef(id: string): FacadeDef {
  return STYLES.find((s) => s.id === id) ?? (STYLES[3] as Style);
}

function drawWall(g: CanvasRenderingContext2D, s: Style, w: number, h: number, ppm: number, rand: () => number) {
  g.fillStyle = s.base;
  g.fillRect(0, 0, w, h);
  if (s.wall === "brick") {
    g.fillStyle = shade(s.base, 0.87);
    g.fillRect(0, 0, w, h);
    const course = Math.max(5, 0.082 * ppm);
    const brick = 0.225 * ppm;
    // Narrow tone spread: real brick varies, but the old 0.72–1.16
    // checkerboard read louder than the windows (Phase E gate).
    const tones = [0.9, 0.95, 1, 1.04, 1.08, 0.86].map((f) => shade(s.base, f));
    let row = 0;
    for (let y = 0; y < h; y += course, row++) {
      const off = row % 2 ? brick / 2 : 0;
      for (let x = -brick; x < w + brick; x += brick) {
        g.fillStyle = tones[Math.floor(rand() * tones.length)] ?? s.base;
        g.fillRect(x + off + 1, y + 1, brick - 2, course - 2);
      }
    }
    // Soot and rain streaks, the honest patina of a Midtown wall
    for (let i = 0; i < 26; i++) {
      g.fillStyle = `rgba(30,22,18,${0.04 + rand() * 0.09})`;
      g.fillRect(rand() * w, rand() * h * 0.5, 3 + rand() * 14, h * (0.2 + rand() * 0.6));
    }
  } else if (s.wall === "stone") {
    const blockW = 1.15 * ppm;
    const blockH = 0.57 * ppm;
    let row = 0;
    for (let y = 0; y < h; y += blockH, row++) {
      const off = row % 2 ? blockW / 2 : 0;
      for (let x = -blockW; x < w + blockW; x += blockW) {
        g.fillStyle = shade(s.base, 0.94 + rand() * 0.11);
        g.fillRect(x + off + 1.5, y + 1.5, blockW - 3, blockH - 3);
      }
    }
    g.strokeStyle = "rgba(70,62,50,0.5)";
    g.lineWidth = 2;
    for (let y = 0; y <= h; y += blockH) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
    }
    for (let i = 0; i < 18; i++) {
      g.fillStyle = `rgba(80,72,60,${0.05 + rand() * 0.08})`;
      g.fillRect(rand() * w, 0, 2 + rand() * 8, h * (0.3 + rand() * 0.7));
    }
  } else if (s.wall === "concrete" || s.wall === "panel") {
    const bayPx = w / s.bays;
    const floorPx = h / s.floors;
    for (let f = 0; f < s.floors; f++) {
      for (let b = 0; b < s.bays; b++) {
        g.fillStyle = shade(s.base, 0.95 + rand() * 0.09);
        g.fillRect(b * bayPx + 2, f * floorPx + 2, bayPx - 4, floorPx - 4);
      }
    }
    g.fillStyle = "rgba(40,40,38,0.55)";
    for (let b = 0; b <= s.bays; b++) g.fillRect(b * bayPx - 1.5, 0, 3, h);
    for (let f = 0; f <= s.floors; f++) g.fillRect(0, f * floorPx - 1.5, w, 3);
    for (let i = 0; i < 30; i++) {
      g.fillStyle = `rgba(60,60,58,${0.05 + rand() * 0.1})`;
      g.fillRect(rand() * w, rand() * h * 0.4, 2 + rand() * 6, h * (0.2 + rand() * 0.6));
    }
  } else if (s.wall === "siding") {
    const course = Math.max(7, 0.19 * ppm);
    for (let y = 0; y < h; y += course) {
      g.fillStyle = shade(s.base, 0.94 + rand() * 0.1);
      g.fillRect(0, y, w, course);
      g.fillStyle = "rgba(255,255,255,0.32)";
      g.fillRect(0, y, w, 2);
      g.fillStyle = "rgba(52,48,42,0.42)";
      g.fillRect(0, y + course - 3, w, 3);
    }
    for (let i = 0; i < 12; i++) {
      g.fillStyle = `rgba(80,76,68,${0.05 + rand() * 0.08})`;
      g.fillRect(rand() * w, rand() * h * 0.5, 3 + rand() * 10, h * (0.2 + rand() * 0.5));
    }
  }
  // A century of weather in broad strokes: damp patches, a repointed
  // repair that never quite matched, pale efflorescence bleeding through.
  for (let i = 0; i < 16; i++) {
    const px = rand() * w;
    const py = rand() * h;
    const pw = w * (0.06 + rand() * 0.2);
    const ph = h * (0.08 + rand() * 0.3);
    const grad = g.createRadialGradient(px, py, 4, px, py, Math.max(pw, ph));
    const tone = rand();
    grad.addColorStop(0, tone < 0.55 ? `rgba(34,28,24,${0.08 + rand() * 0.12})` : tone < 0.8 ? `rgba(232,226,214,${0.06 + rand() * 0.09})` : `rgba(96,64,44,${0.07 + rand() * 0.1})`);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(px - pw, py - ph, pw * 2, ph * 2);
  }
  if (s.masonry && rand() < 0.85) {
    // The patched rectangle where a sign or a pipe used to be
    const px = rand() * w * 0.8;
    const py = rand() * h * 0.8;
    g.fillStyle = shade(s.base, rand() < 0.5 ? 0.86 : 1.1);
    g.globalAlpha = 0.5;
    g.fillRect(px, py, w * (0.08 + rand() * 0.14), h * (0.1 + rand() * 0.2));
    g.globalAlpha = 1;
  }
  speckle(g, rand, w, h, 2600, 0.16);
}

function drawPunchedWindow(
  g: CanvasRenderingContext2D, e: CanvasRenderingContext2D | null, s: Style,
  x: number, y: number, w: number, h: number, mode: LightMode, rand: () => number,
) {
  // Lintel, then the recess shadow that gives the wall its depth
  g.fillStyle = shade(s.base, 1.22);
  g.fillRect(x - 9, y - 16, w + 18, 10);
  g.fillStyle = "rgba(0,0,0,0.35)";
  g.fillRect(x - 9, y - 6, w + 18, 4);
  g.fillStyle = shade(s.base, 0.38);
  g.fillRect(x - 7, y - 4, w + 14, h + 10);
  g.fillStyle = "rgba(0,0,0,0.55)";
  g.fillRect(x - 7, y - 4, w + 14, 9); // shadow under the lintel
  g.fillStyle = s.frame;
  g.fillRect(x - 3, y, w + 6, h + 4);
  drawGlass(g, e, x, y + 3, w, h - 2, mode, s.lit, s.warm, rand, s.glass);
  // Sash bars: a transom and a center stile
  g.fillStyle = s.frame;
  g.fillRect(x, y + h * 0.3, w, 5);
  g.fillRect(x + w / 2 - 2.5, y + 3, 5, h - 2);
  if (e) {
    e.fillStyle = "#000";
    e.fillRect(x, y + h * 0.3, w, 5);
    e.fillRect(x + w / 2 - 2.5, y + 3, 5, h - 2);
  }
  // Sill with its drip shadow
  g.fillStyle = shade(s.base, 1.26);
  g.fillRect(x - 10, y + h + 6, w + 20, 8);
  g.fillStyle = "rgba(0,0,0,0.4)";
  g.fillRect(x - 10, y + h + 14, w + 20, 5);
  // Rain has been running off this sill since the building went up
  if (rand() < 0.72) {
    const streaks = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < streaks; i++) {
      const sx = x + rand() * w;
      const len = h * (0.25 + rand() * 0.8);
      const grad = g.createLinearGradient(0, y + h + 16, 0, y + h + 16 + len);
      grad.addColorStop(0, `rgba(36,30,26,${0.22 + rand() * 0.2})`);
      grad.addColorStop(1, "rgba(36,30,26,0)");
      g.fillStyle = grad;
      g.fillRect(sx, y + h + 16, 2 + rand() * 6, len);
    }
  }
  if (rand() < 0.14) {
    // A curtain half drawn, a shade pulled crooked
    g.fillStyle = "rgba(214,204,188,0.8)";
    g.beginPath();
    g.moveTo(x, y + 3);
    g.lineTo(x + w * 0.42, y + 3);
    g.lineTo(x + w * 0.2, y + h);
    g.lineTo(x, y + h);
    g.closePath();
    g.fill();
    if (e) {
      e.fillStyle = "rgba(0,0,0,0.85)";
      e.fillRect(x, y + 3, w * 0.3, h - 3);
    }
  }
  if (rand() < s.ac) {
    // The window AC unit, New York's true facade ornament
    const aw = w * 0.62;
    const ah = h * 0.2;
    const ax = x + (w - aw) / 2;
    const ay = y + h - ah + 4;
    g.fillStyle = "#8d8f8c";
    g.fillRect(ax, ay, aw, ah);
    g.fillStyle = "#6e706d";
    g.fillRect(ax, ay, aw, 5);
    g.fillStyle = "rgba(40,42,40,0.7)";
    for (let vx = ax + 6; vx < ax + aw - 6; vx += 7) g.fillRect(vx, ay + 9, 3, ah - 16);
    g.fillStyle = "rgba(0,0,0,0.35)";
    g.fillRect(ax - 3, ay + ah, aw + 6, 6);
    if (e) {
      e.fillStyle = "#000";
      e.fillRect(ax, ay, aw, ah);
    }
  }
}

function facadeCanvases(s: Style, mode: LightMode): [HTMLCanvasElement, HTMLCanvasElement | null] {
  const tileW = s.bays * s.bayW;
  const tileH = s.floors * s.floorH;
  // Desktop facade pass (2027-01-02): 1280 logical px on the
  // gloss tier (compact keeps 1024, halved again by TEXTURE_SCALE).
  // All drawing below is canvas-relative, so courses, panes and
  // piers simply gain texels; mipmaps keep the far field cheap.
  // 1536 measured +333 MB of held textures at Times Square and
  // pushed the held world over its 1250 MB ceiling, so 1280 is
  // the sharpness the byte budget can actually hold.
  const w = COMPACT_DEVICE ? 1024 : 1280;
  const h = Math.round((w * tileH) / tileW);
  const [c, g] = canvas(w, h);
  let e: CanvasRenderingContext2D | null = null;
  let ec: HTMLCanvasElement | null = null;
  if (mode === "dusk") {
    [ec, e] = canvas(w / 2, Math.round(h / 2));
    e.fillStyle = "#000";
    e.fillRect(0, 0, w / 2, h / 2);
    e.scale(0.5, 0.5);
  }
  const rand = rng(s.seed * 7 + (mode === "dusk" ? 1 : 2));
  const ppm = w / tileW;
  drawWall(g, s, w, h, ppm, rand);
  const bayPx = w / s.bays;
  const floorPx = h / s.floors;

  if (s.piers) {
    // Art Deco verticals: pale piers running the full height between bays
    for (let b = 0; b <= s.bays; b++) {
      g.fillStyle = shade(s.base, 1.14);
      g.fillRect(b * bayPx - bayPx * 0.13, 0, bayPx * 0.26, h);
      g.fillStyle = "rgba(0,0,0,0.28)";
      g.fillRect(b * bayPx + bayPx * 0.13 - 3, 0, 3, h);
    }
  }

  for (let f = 0; f < s.floors; f++) {
    const fy = f * floorPx;
    if (s.windows === "ribbon") {
      const y = fy + floorPx * 0.2;
      const wh = floorPx * s.winH;
      g.fillStyle = shade(s.base, 0.42);
      g.fillRect(0, y - 6, w, wh + 14);
      for (let b = 0; b < s.bays; b++) {
        drawGlass(g, e, b * bayPx + 5, y, bayPx - 10, wh, mode, s.lit, s.warm, rand, s.glass,
          { curtain: true });
        g.fillStyle = s.frame;
        g.fillRect(b * bayPx - 4, y - 6, 8, wh + 14);
        g.fillRect(b * bayPx + bayPx / 2 - 2, y, 4, wh);
      }
      g.fillStyle = shade(s.base, 1.18);
      g.fillRect(0, y + wh + 8, w, 7);
      continue;
    }
    for (let b = 0; b < s.bays; b++) {
      const bx = b * bayPx;
      if (s.windows === "curtain") {
        // The beam grid is the building: thick regular verticals
        // on every bay line, a horizontal beam at each floor line
        // and at the sill, a centre mullion in every bay, and the
        // vision glass inset inside that grid — smaller panes,
        // same rhythm on every floor and every glass era, heaviest
        // on the black/dark/bronze towers (2026-12-23).
        const mw = s.mullion ?? 10;
        const x = bx + mw / 2 + 3;
        const ww = Math.max(12, bayPx - mw - 6);
        const y = fy + mw * 0.5 + 4;
        const wh = floorPx * s.winH;
        drawGlass(g, e, x, y, ww, wh, mode, s.lit, s.warm, rand, s.glass,
          { curtain: true });
        // Spandrel below the vision glass: a dark panel band on
        // the black/bronze/dark curtain walls (the black beam
        // rhythm of 875 Third), glass itself on the reflective
        // stock. Near-uniform tone — a band, not a checkerboard.
        const spY = y + wh + mw * 0.45;
        const spH = Math.max(4, fy + floorPx - mw * 0.3 - spY);
        if (s.spandrelGlass) {
          drawGlass(g, null, x, spY, ww, spH,
            mode, 0, s.warm, rand, s.glass, { curtain: true });
          g.fillStyle = "rgba(6,10,18,0.24)";
          g.fillRect(x, spY, ww, spH);
        } else {
          g.fillStyle = shade(s.base, 0.82 + rand() * 0.1);
          g.fillRect(x, spY, ww, spH);
        }
        // Beams over glass, so no pane ever bleeds across the grid.
        g.fillStyle = s.frame;
        g.fillRect(bx - mw / 2, fy, mw, floorPx); // vertical beam
        g.fillRect(bx, fy - mw * 0.3, bayPx, mw * 0.6); // floor beam
        g.fillRect(bx, y + wh, bayPx, mw * 0.45); // sill beam
        g.fillRect(x + ww / 2 - mw * 0.25, y, mw * 0.5, wh + mw * 0.45);
        // The beam's lit edge: black metal still catches sky on
        // one arris, which is what makes the grid read in daylight.
        g.fillStyle = "rgba(190,214,240,0.16)";
        g.fillRect(bx + mw / 2 - 2, fy, 2, floorPx);
        g.fillRect(bx, fy + mw * 0.3 - 2, bayPx, 2);
        if (e) {
          // Emissive stops at the grid: halo and core alike are
          // masked by beams, mullion and spandrel, so a lit pane
          // stays the small warm rectangle it was painted as.
          e.fillStyle = "#000";
          e.fillRect(bx - mw / 2, fy, mw, floorPx);
          e.fillRect(bx, fy - mw * 0.3, bayPx, mw * 0.6);
          e.fillRect(bx, y + wh, bayPx, mw * 0.45 + spH + mw * 0.3);
          e.fillRect(x + ww / 2 - mw * 0.25, y, mw * 0.5, wh);
        }
      } else if (s.windows === "sparse") {
        // A theatre's mostly-blank brick: recessed panels, the odd small window
        g.strokeStyle = "rgba(0,0,0,0.4)";
        g.lineWidth = 5;
        g.strokeRect(bx + bayPx * 0.12, fy + floorPx * 0.1, bayPx * 0.76, floorPx * 0.8);
        g.strokeStyle = "rgba(255,235,210,0.16)";
        g.lineWidth = 2;
        g.strokeRect(bx + bayPx * 0.12 + 5, fy + floorPx * 0.1 + 5, bayPx * 0.76 - 10, floorPx * 0.8 - 10);
        if (rand() < 0.42) {
          const ww = bayPx * s.winW;
          const wh = floorPx * s.winH;
          drawPunchedWindow(g, e, s, bx + (bayPx - ww) / 2, fy + floorPx * 0.22, ww, wh, mode, rand);
        }
      } else {
        const ww = bayPx * s.winW;
        const wh = floorPx * s.winH;
        drawPunchedWindow(g, e, s, bx + (bayPx - ww) / 2, fy + floorPx * 0.15, ww, wh, mode, rand);
        if (s.piers) {
          // Dark spandrel between floors, the deco stripe
          g.fillStyle = "#4a3f33";
          g.fillRect(bx + bayPx * 0.2, fy + floorPx * 0.87, bayPx * 0.6, floorPx * 0.13);
        }
      }
    }
  }
  return [c, ec];
}

const facadeCache = new Map<string, THREE.MeshStandardMaterial>();
/** Desktop detail layer look (desktopDetail.ts): while it
 * presents, facades and storefronts sample the sky harder and
 * answer light tighter. Set only from the gloss opt-in path;
 * a lean session never flips it, and off restores the shipped
 * numbers below exactly, cached materials included. */
let facadeDetailLook = false;
export function applyFacadeDetailLook(on: boolean): void {
  facadeDetailLook = on;
  for (const [key, mat] of facadeCache) {
    const [id, mode] = key.split(":");
    const style = STYLES.find((x) => x.id === id);
    if (style?.wall === "glass") {
      mat.envMapIntensity = (mode === "dusk" ? 0.65 : 0.5) * (on ? 2.15 : 1);
    }
    mat.roughness = on ? 0.8 : 1;
  }
  for (const [key, mat] of shopCache) {
    const mode = key.split(":")[1];
    mat.envMapIntensity = (mode === "dusk" ? 0.52 : 0.28) * (on ? 2.25 : 1);
    mat.roughness = on ? 0.34 : 0.55;
  }
}
export function facadeMaterial(id: string, mode: LightMode): THREE.MeshStandardMaterial {
  const key = `${id}:${mode}`;
  const hit = facadeCache.get(key);
  if (hit) return hit;
  const s = STYLES.find((x) => x.id === id) ?? (STYLES[3] as Style);
  const [map, emissive] = facadeCanvases(s, mode);
  const facadeTex = toTexture(map);
  // Phase B detail: real normal + packed AO/roughness/metalness per
  // wall family, shared citywide (surfaceDetail.ts). The repeats put
  // the detail tile near two metres on a facade UV unit of bays and
  // floors, so brick courses and stone joints land at their real
  // scale. Roughness 1 reads the packed channel as authored; panel
  // walls scale the metal channel down to painted metal, glass
  // scales it to a dielectric glint and reflects the current sky
  // harder after dark, when the fresnel edge is the whole look.
  const detail: [SurfaceKind, number, number] =
    s.wall === "brick" ? ["brick", 6, 6]
    : s.wall === "stone" ? ["stone", 6, 6]
    : s.wall === "glass" ? ["glass", 3, 3]
    : s.wall === "panel" ? ["metal", 4, 4]
    : ["concrete", 4, 4];
  const mat = withDistantSoftness(withSurfaceDetail(new THREE.MeshStandardMaterial({
    map: facadeTex,
    ...(s.wall === "glass"
      ? {
          envMap: cityEnvironment() ?? undefined,
          envMapIntensity: (mode === "dusk" ? 1.2 : 0.9) *
            (facadeDetailLook ? 1.9 : 1),
        }
      : {}),
    vertexColors: true,
    roughness: facadeDetailLook ? 0.76 : 0.88,
    metalness: s.wall === "glass" ? 0.04 : s.wall === "panel" ? 0.16 : 0,
    aoMapIntensity: s.wall === "glass" ? 0.5 : s.wall === "brick" ? 0.85 : 0.82,
    side: THREE.DoubleSide,
    shadowSide: THREE.BackSide,
    ...(emissive
      ? {
          emissive: new THREE.Color(0xffffff),
          emissiveMap: toTexture(emissive),
          // Curtain glass throws its lit floors harder than punched
          // masonry windows; per-pane variation is painted in.
          emissiveIntensity: windowEmissiveScale(s.wall === "glass"),
        }
      : {}),
  }), detail[0], detail[1], detail[2]));
  // Phase 1 ?draw=buildings isolation (perfProbe.ts): material tags
  // are how a layer experiment knows a facade from a road.
  mat.userData.perfLayer = "buildings";
  facadeCache.set(key, mat);
  return mat;
}

// ---------------------------------------------------------------------------
// Storefronts: three shopfronts per tile, interiors lit at dusk
// ---------------------------------------------------------------------------

export const STOREFRONT_UNITS = 3;
export const STOREFRONT_UNIT_W = 4.4;

interface ShopDef {
  id: string;
  pier: string;
  bands: string[];
  glow: string;
  seed: number;
}
const SHOPS: ShopDef[] = [
  { id: "retail", pier: "#2b2e35", bands: ["#1d2733", "#33202a", "#20302a"], glow: "#cfe0ee", seed: 3101 },
  { id: "restaurant", pier: "#3a2c22", bands: ["#40241c", "#24301f", "#33241a"], glow: "#ffca7a", seed: 3202 },
  { id: "lobby", pier: "#23242a", bands: ["#1b1c22", "#1b1c22", "#1b1c22"], glow: "#ffe0ae", seed: 3303 },
  { id: "theatre-base", pier: "#33241f", bands: ["#3d1420", "#3d1420", "#3d1420"], glow: "#ffd9a0", seed: 3404 },
  { id: "deli", pier: "#37404a", bands: ["#14532d", "#7c2d12", "#1e3a5f"], glow: "#e6f2e2", seed: 3505 },
  { id: "plain", pier: "#4a463f", bands: ["#3c3833", "#3c3833", "#3c3833"], glow: "#8a94a4", seed: 3606 },
  { id: "stoop", pier: "#5d4034", bands: ["#4c342a", "#684638", "#573b30"], glow: "#ffd9a0", seed: 3707 },
  { id: "house-base", pier: "#8d8578", bands: ["#b9b2a2", "#7d4b3c", "#9aa3a0"], glow: "#ffe0ae", seed: 3808 },
  { id: "apartment-base", pier: "#65463a", bands: ["#573b30", "#6e4c3e", "#4e3a34"], glow: "#ffd9a0", seed: 3909 },
  { id: "industrial-base", pier: "#5d4238", bands: ["#4c3830", "#5d4238", "#44362f"], glow: "#b9c9d8", seed: 4010 },
];
export const STOREFRONT_IDS = SHOPS.map((s) => s.id);

function storefrontCanvases(s: ShopDef, mode: LightMode): [HTMLCanvasElement, HTMLCanvasElement | null] {
  const w = 1024;
  const h = 360;
  const [c, g] = canvas(w, h);
  let e: CanvasRenderingContext2D | null = null;
  let ec: HTMLCanvasElement | null = null;
  if (mode === "dusk") {
    [ec, e] = canvas(w / 2, h / 2);
    e.fillStyle = "#000";
    e.fillRect(0, 0, w / 2, h / 2);
    e.scale(0.5, 0.5);
  }
  const rand = rng(s.seed * 13 + (mode === "dusk" ? 1 : 2));
  const dusk = mode === "dusk";
  g.fillStyle = s.pier;
  g.fillRect(0, 0, w, h);
  speckle(g, rand, w, h, 900, 0.2);
  const unit = w / STOREFRONT_UNITS;

  for (let i = 0; i < STOREFRONT_UNITS; i++) {
    const x = i * unit;
    const band = s.bands[i % s.bands.length] ?? "#222";
    // Unmapped frontage gets architecture, not a blank fake sign: stone
    // cornice, transom lights and piers. Real mapped businesses overlay
    // their own named fascia; nothing here pretends to be a shop sign.
    g.fillStyle = shade(s.pier, 1.22);
    g.fillRect(x + 6, 2, unit - 12, 18);
    g.fillStyle = band;
    g.fillRect(x + 14, 24, unit - 28, 34);
    g.fillStyle = dusk ? "rgba(255,224,170,.82)" : "rgba(178,198,214,.72)";
    for (let tx=x+24; tx<x+unit-34; tx+=38) g.fillRect(tx,30,26,22);
    g.fillStyle="rgba(18,20,24,.8)";
    for (let tx=x+18; tx<x+unit-18; tx+=38) g.fillRect(tx,24,5,34);
    g.fillStyle = dusk ? shade(s.glow, 0.85) : "rgba(255,255,255,0.35)";
    g.fillRect(x + 10, 60, unit - 20, 4);
    if (e) {
      e.fillStyle = shade(band, 1.6);
      e.fillRect(x + 14, 24, unit - 28, 34);
      e.fillStyle = s.glow;
      e.fillRect(x + 10, 60, unit - 20, 4);
    }
    const gx = x + 16;
    const gw = unit - 32;
    const gy = 74;
    const gh = h - gy - 8;

    if (s.id === "plain") {
      // Service frontage: a steel door, a vent, a small wired-glass window
      g.fillStyle = shade(s.pier, 1.18);
      g.fillRect(gx, gy, gw, gh);
      g.fillStyle = "#31343a";
      g.fillRect(gx + gw * 0.08, gy + gh * 0.18, gw * 0.3, gh * 0.82);
      g.fillStyle = "rgba(255,255,255,0.14)";
      g.fillRect(gx + gw * 0.08, gy + gh * 0.18, gw * 0.3, 4);
      g.fillStyle = "#24262b";
      for (let v = 0; v < 7; v++) g.fillRect(gx + gw * 0.55, gy + 18 + v * 12, gw * 0.34, 6);
      drawGlass(g, e, gx + gw * 0.58, gy + gh * 0.52, gw * 0.28, gh * 0.3, mode, 0.35, 0.6, rand, "#232c3e");
      continue;
    }

    if (s.id === "theatre-base") {
      // Poster cases and brass doors under a bulb strip
      g.fillStyle = "#241a16";
      g.fillRect(gx, gy, gw, gh);
      for (let p = 0; p < 2; p++) {
        const px = gx + 14 + p * gw * 0.36;
        const pw = gw * 0.28;
        const posters = ["#c22e4a", "#1d6fb8", "#e8a020", "#5b2d8e", "#0e7a6d"];
        const col = posters[Math.floor(rand() * posters.length)] ?? "#c22e4a";
        g.fillStyle = "#c9a45c";
        g.fillRect(px - 5, gy + 16, pw + 10, gh * 0.72);
        const grad = g.createLinearGradient(px, gy + 20, px + pw, gy + gh * 0.8);
        grad.addColorStop(0, shade(col, 1.25));
        grad.addColorStop(1, shade(col, 0.55));
        g.fillStyle = grad;
        g.fillRect(px, gy + 21, pw, gh * 0.72 - 10);
        g.fillStyle = "rgba(255,246,225,0.92)";
        g.beginPath();
        g.arc(px + pw / 2, gy + gh * 0.34, pw * 0.24, 0, Math.PI * 2);
        g.fill();
        g.fillRect(px + pw * 0.14, gy + gh * 0.6, pw * 0.72, 9);
        g.fillRect(px + pw * 0.24, gy + gh * 0.68, pw * 0.52, 6);
        if (e) {
          e.fillStyle = shade(col, 0.8);
          e.fillRect(px, gy + 21, pw, gh * 0.72 - 10);
        }
      }
      // Doors
      const dx = gx + gw * 0.78;
      g.fillStyle = "#17110e";
      g.fillRect(dx, gy + gh * 0.12, gw * 0.19, gh * 0.88);
      drawGlass(g, e, dx + 6, gy + gh * 0.16, gw * 0.19 - 12, gh * 0.6, mode, 0.9, 1, rand, "#3a2c1c");
      g.fillStyle = "#c9a45c";
      g.fillRect(dx + gw * 0.085, gy + gh * 0.12, 5, gh * 0.88);
      // Bulbs
      for (let bx = gx + 8; bx < gx + gw; bx += 22) {
        g.fillStyle = dusk ? "#ffe6b0" : "#a89880";
        g.beginPath();
        g.arc(bx, gy + 6, 4.5, 0, Math.PI * 2);
        g.fill();
        if (e) {
          e.fillStyle = "#ffdf9e";
          e.beginPath();
          e.arc(bx, gy + 6, 5, 0, Math.PI * 2);
          e.fill();
        }
      }
      continue;
    }

    if (["stoop", "house-base", "apartment-base", "industrial-base"].includes(s.id)) {
      // A residential ground floor is not a shop with the sign taken off:
      // a door somebody comes home to, curtains, a basement window, the
      // ironwork and meters of an actual block.
      g.fillStyle = band;
      g.fillRect(x, 0, unit, h);
      // Brick or siding grain, quiet enough to sit under the facade above
      if (s.id === "house-base" && i !== 1) {
        for (let y = 0; y < h; y += 13) {
          g.fillStyle = "rgba(255,255,255,0.2)";
          g.fillRect(x, y, unit, 2);
          g.fillStyle = "rgba(50,46,40,0.28)";
          g.fillRect(x, y + 10, unit, 3);
        }
      } else {
        for (let y = 0; y < h; y += 9) {
          g.fillStyle = "rgba(30,20,16,0.22)";
          g.fillRect(x, y, unit, 2);
          for (let bx = x + ((y / 9) % 2) * 22; bx < x + unit; bx += 44) g.fillRect(bx, y, 2, 9);
        }
      }
      const win = (wx: number, wy: number, ww: number, wh: number, bars = false) => {
        g.fillStyle = s.id === "house-base" ? "#e8e2d4" : "#2e2620";
        g.fillRect(wx - 6, wy - 8, ww + 12, wh + 14);
        drawGlass(g, e, wx, wy, ww, wh, mode, 0.62, 0.95, rand, "#24304a");
        g.fillStyle = s.id === "house-base" ? "#e8e2d4" : "#2e2620";
        g.fillRect(wx + ww / 2 - 3, wy, 6, wh);
        g.fillRect(wx, wy + wh * 0.42, ww, 5);
        if (bars) {
          g.fillStyle = "rgba(18,18,20,0.88)";
          for (let bx = wx + 8; bx < wx + ww; bx += 15) g.fillRect(bx, wy - 4, 4, wh + 8);
          g.fillRect(wx - 4, wy + wh * 0.5, ww + 8, 4);
        }
        g.fillStyle = "rgba(0,0,0,0.35)";
        g.fillRect(wx - 8, wy + wh + 8, ww + 16, 6);
      };
      const door = (dx: number, dy: number, dw: number, dh: number, color: string) => {
        g.fillStyle = "#241a14";
        g.fillRect(dx - 8, dy - 10, dw + 16, dh + 10);
        g.fillStyle = color;
        g.fillRect(dx, dy, dw, dh);
        drawGlass(g, e, dx + dw * 0.16, dy + 12, dw * 0.68, dh * 0.3, mode, 0.72, 1, rand, "#3a2c1c");
        g.strokeStyle = "rgba(0,0,0,0.45)";
        g.lineWidth = 4;
        g.strokeRect(dx + dw * 0.14, dy + dh * 0.5, dw * 0.72, dh * 0.2);
        g.strokeRect(dx + dw * 0.14, dy + dh * 0.76, dw * 0.72, dh * 0.18);
        g.fillStyle = "#c9a45c";
        g.beginPath();
        g.arc(dx + dw * 0.86, dy + dh * 0.55, 5, 0, Math.PI * 2);
        g.fill();
        g.fillRect(dx + dw * 0.3, dy + dh * 0.45, dw * 0.4, 7); // mail slot
      };
      if (s.id === "industrial-base") {
        // A roll-down loading door, wired glass, a personnel door
        g.fillStyle = "#3d4149";
        g.fillRect(x + unit * 0.08, 54, unit * 0.5, h - 54);
        for (let y = 62; y < h; y += 17) {
          g.fillStyle = "rgba(255,255,255,0.16)";
          g.fillRect(x + unit * 0.08, y, unit * 0.5, 3);
          g.fillStyle = "rgba(0,0,0,0.4)";
          g.fillRect(x + unit * 0.08, y + 12, unit * 0.5, 4);
        }
        win(x + unit * 0.68, 58, unit * 0.24, 92, true);
        door(x + unit * 0.7, 188, unit * 0.18, h - 188, "#31343a");
      } else if (s.id === "house-base" && i === 2) {
        // The garage house: door, small windows, a side entry
        g.fillStyle = "#d8d2c6";
        g.fillRect(x + unit * 0.06, 92, unit * 0.52, h - 92);
        g.strokeStyle = "rgba(70,66,60,0.65)";
        g.lineWidth = 4;
        for (let r = 0; r < 4; r++) {
          for (let c = 0; c < 4; c++) {
            g.strokeRect(x + unit * (0.09 + c * 0.125), 108 + r * 58, unit * 0.1, 42);
          }
        }
        win(x + unit * 0.68, 66, unit * 0.24, 96);
        door(x + unit * 0.72, 190, unit * 0.17, h - 190, "#5a2326");
      } else {
        const doorColors = ["#26343a", "#5a2326", "#1f4034", "#2c2c30", "#6b3a24"];
        const dc = doorColors[Math.floor(rand() * doorColors.length)] ?? "#26343a";
        if (s.id === "stoop") {
          // Tall parlor windows, the door raised over a garden level
          win(x + unit * 0.08, 42, unit * 0.2, 178);
          win(x + unit * 0.36, 42, unit * 0.2, 178);
          door(x + unit * 0.68, 58, unit * 0.2, 196, dc);
          win(x + unit * 0.12, 278, unit * 0.18, 58, true);
          g.fillStyle = "#241a14";
          g.fillRect(x + unit * 0.64, 272, unit * 0.16, h - 272);
        } else if (s.id === "apartment-base") {
          win(x + unit * 0.06, 58, unit * 0.2, 128, true);
          win(x + unit * 0.74, 58, unit * 0.2, 128, true);
          // The entry: glass double door, intercom, mailboxes, canopy line
          g.fillStyle = "#1d1a18";
          g.fillRect(x + unit * 0.36, 38, unit * 0.28, 14);
          door(x + unit * 0.4, 72, unit * 0.2, h - 72, dc);
          g.fillStyle = "#8b9096";
          g.fillRect(x + unit * 0.63, 150, 14, 44);
          g.fillStyle = dusk ? "#ffe6b0" : "#c9cbc9";
          g.beginPath();
          g.arc(x + unit * 0.5, 58, 7, 0, Math.PI * 2);
          g.fill();
          win(x + unit * 0.1, 262, unit * 0.16, 54, true);
          win(x + unit * 0.76, 262, unit * 0.16, 54, true);
        } else {
          win(x + unit * 0.08, 66, unit * 0.26, 126);
          win(x + unit * 0.42, 66, unit * 0.18, 126);
          door(x + unit * 0.72, 92, unit * 0.18, h - 92, dc);
          // Porch posts and a house-number plaque
          g.fillStyle = "rgba(240,236,226,0.9)";
          g.fillRect(x + unit * 0.05, 36, 8, h - 36);
          g.fillRect(x + unit * 0.62, 36, 8, h - 36);
          g.fillRect(x + unit * 0.03, 28, unit * 0.64, 12);
          g.fillStyle = "#22242a";
          g.fillRect(x + unit * 0.66, 118, 20, 26);
        }
      }
      // Meters, a standpipe, the scuffed water table at the sidewalk
      g.fillStyle = "rgba(20,16,14,0.55)";
      g.fillRect(x, h - 18, unit, 18);
      g.fillStyle = "#6d7278";
      g.fillRect(x + unit * 0.92, h - 92, 12, 74);
      g.beginPath();
      g.arc(x + unit * 0.92 + 6, h - 96, 11, 0, Math.PI * 2);
      g.fill();
      continue;
    }

    // Glass frontage with a real interior behind it
    const grad = g.createLinearGradient(gx, gy, gx, gy + gh);
    if (dusk) {
      grad.addColorStop(0, shade(s.glow, 0.52));
      grad.addColorStop(0.4, shade(s.glow, 0.72));
      grad.addColorStop(1, shade(s.glow, 0.34));
    } else {
      grad.addColorStop(0, s.id === "lobby" ? "#7d7466" : "#4d6076");
      grad.addColorStop(1, s.id === "lobby" ? "#4c463c" : "#2c3847");
    }
    g.fillStyle = grad;
    g.fillRect(gx, gy, gw, gh);
    if (e) {
      // The ground floor spills a little onto its piers too,
      // same painted bloom as the windows above it.
      paintEmissiveBloom(e, s.glow, gx, gy, gw, gh);
      e.fillStyle = shade(s.glow, 0.5);
      e.fillRect(gx, gy, gw, gh);
    }
    { // interiors show by day too — a lobby is never an empty dark slab
      // Ceiling lights receding inside
      for (let l = 0; l < 9; l++) {
        const lx = gx + 20 + rand() * (gw - 40);
        const ly = gy + 14 + rand() * gh * 0.3;
        g.fillStyle = dusk ? "rgba(255,240,205,0.95)" : "rgba(255,255,255,0.4)";
        g.beginPath();
        g.arc(lx, ly, 3 + rand() * 4, 0, Math.PI * 2);
        g.fill();
        if (e) {
          e.fillStyle = "#fff0cd";
          e.beginPath();
          e.arc(lx, ly, 5, 0, Math.PI * 2);
          e.fill();
        }
      }
      if (s.id === "deli" || s.id === "retail") {
        // Shelves of goods, read as color at street distance
        const goods = ["#c94f38", "#e0a32e", "#3e7a4e", "#38618c", "#d8d2c4", "#7a4a72"];
        for (let shelf = 0; shelf < 3; shelf++) {
          const sy = gy + gh * (0.42 + shelf * 0.18);
          g.fillStyle = "rgba(30,28,26,0.75)";
          g.fillRect(gx + 10, sy + 26, gw * 0.62, 5);
          for (let px = gx + 14; px < gx + gw * 0.7; px += 13 + rand() * 10) {
            g.fillStyle = goods[Math.floor(rand() * goods.length)] ?? "#c94f38";
            g.globalAlpha = dusk ? 0.9 : 0.55;
            g.fillRect(px, sy + rand() * 6, 8 + rand() * 8, 26 - rand() * 6);
            g.globalAlpha = 1;
          }
        }
      } else if (s.id === "restaurant") {
        // Tables, chairs, a back bar with bottles
        g.fillStyle = "rgba(46,30,20,0.85)";
        g.fillRect(gx + gw * 0.55, gy + gh * 0.3, gw * 0.4, 8);
        for (let px = gx + gw * 0.57; px < gx + gw * 0.93; px += 11) {
          g.fillStyle = ["#7a4a1e", "#2e5a3a", "#8c2f2f", "#c9a45c"][Math.floor(rand() * 4)] ?? "#7a4a1e";
          g.fillRect(px, gy + gh * 0.3 - 20 - rand() * 8, 6, 22);
        }
        for (let t = 0; t < 3; t++) {
          const tx = gx + 26 + t * gw * 0.24;
          g.fillStyle = "rgba(240,232,218,0.92)";
          g.fillRect(tx, gy + gh * 0.72, gw * 0.15, 8);
          g.fillStyle = "rgba(40,28,20,0.9)";
          g.fillRect(tx + gw * 0.065, gy + gh * 0.72 + 8, 6, gh * 0.2);
          g.fillRect(tx - 12, gy + gh * 0.66, 9, gh * 0.26);
          g.fillRect(tx + gw * 0.15 + 4, gy + gh * 0.66, 9, gh * 0.26);
          g.fillStyle = dusk ? "#ffdf9e" : "#cbbfa8";
          g.beginPath();
          g.arc(tx + gw * 0.075, gy + gh * 0.68, 4, 0, Math.PI * 2);
          g.fill();
        }
      } else if (s.id === "lobby") {
        // Marble back wall, a desk, planters
        g.fillStyle = dusk ? "rgba(120,98,74,0.8)" : "rgba(90,96,108,0.7)";
        g.fillRect(gx + gw * 0.1, gy + gh * 0.16, gw * 0.8, gh * 0.6);
        g.fillStyle = "rgba(30,26,22,0.92)";
        g.fillRect(gx + gw * 0.32, gy + gh * 0.68, gw * 0.36, gh * 0.2);
        g.fillStyle = "#c9a45c";
        g.fillRect(gx + gw * 0.32, gy + gh * 0.68, gw * 0.36, 5);
        for (const px of [gx + gw * 0.14, gx + gw * 0.8]) {
          g.fillStyle = "#2c4a34";
          for (let leaf = 0; leaf < 9; leaf++) {
            g.beginPath();
            g.ellipse(px + (rand() - 0.5) * 34, gy + gh * 0.55 + (rand() - 0.5) * 44, 7, 16, rand() - 0.5, 0, Math.PI * 2);
            g.fill();
          }
        }
      }
    }
    { // Segment 6 depth, painted in the same canvas: pendants
      // with warm pools, staff/customer silhouettes at three
      // depths, a menu board, an awning shadow under the fascia
      // and a diagonal reflection streak — the ground floor
      // reads as a lit room behind glass, not a glowing slab.
      const depth = storefrontDepthPlan();
      g.fillStyle = "rgba(10,8,6,0.42)";
      g.fillRect(gx, gy, gw, 16); // awning/fascia shadow
      for (let l = 0; l < 3; l++) {
        const lx = gx + gw * (0.2 + l * 0.3);
        g.strokeStyle = "rgba(24,18,12,0.85)"; g.lineWidth = 3;
        g.beginPath(); g.moveTo(lx, gy); g.lineTo(lx, gy + 34); g.stroke();
        g.fillStyle = "#2c2118";
        g.beginPath();
        g.moveTo(lx - 17, gy + 52); g.lineTo(lx + 17, gy + 52);
        g.lineTo(lx + 7, gy + 32); g.lineTo(lx - 7, gy + 32);
        g.closePath(); g.fill();
        const pool = g.createRadialGradient(lx, gy + 58, 2, lx, gy + 58, 46);
        pool.addColorStop(0, dusk ? "rgba(255,214,150,0.55)" : "rgba(255,240,210,0.28)");
        pool.addColorStop(1, "rgba(255,214,150,0)");
        g.fillStyle = pool;
        g.beginPath(); g.arc(lx, gy + 58, 46, 0, Math.PI * 2); g.fill();
        if (e) {
          e.fillStyle = "#ffe0ae";
          e.beginPath(); e.arc(lx, gy + 54, 6, 0, Math.PI * 2); e.fill();
        }
      }
      // People: a counter figure, a seated pair, a passer-by
      // close to the glass — dark against the warm room.
      const figure = (fx: number, fy: number, fh: number, tone: string) => {
        g.fillStyle = tone;
        g.beginPath(); g.arc(fx, fy, fh * 0.11, 0, Math.PI * 2); g.fill();
        g.beginPath();
        g.moveTo(fx - fh * 0.16, fy + fh);
        g.quadraticCurveTo(fx - fh * 0.2, fy + fh * 0.3, fx - fh * 0.07, fy + fh * 0.16);
        g.lineTo(fx + fh * 0.07, fy + fh * 0.16);
        g.quadraticCurveTo(fx + fh * 0.2, fy + fh * 0.3, fx + fh * 0.16, fy + fh);
        g.closePath(); g.fill();
      };
      const sil = `rgba(26,18,12,${depth.silhouette})`;
      figure(gx + gw * 0.3, gy + gh * 0.42, gh * 0.42, sil);
      figure(gx + gw * 0.52, gy + gh * 0.55, gh * 0.3, "rgba(26,18,12,0.72)");
      figure(gx + gw * 0.64, gy + gh * 0.57, gh * 0.28, "rgba(26,18,12,0.66)");
      // Menu board with ruled lines beside the door bay.
      g.fillStyle = "rgba(245,240,228,0.94)";
      g.fillRect(gx + gw * 0.06, gy + gh * 0.3, gw * 0.13, gh * 0.4);
      g.fillStyle = "rgba(60,55,48,0.85)";
      for (let line = 0; line < 7; line++) {
        g.fillRect(gx + gw * 0.075, gy + gh * (0.35 + line * 0.045),
          gw * (0.1 - (line % 3) * 0.018), 3);
      }
      // Reflection streak: the avenue in the pane.
      g.fillStyle = `rgba(205,228,255,${depth.glassStreak})`;
      g.beginPath();
      g.moveTo(gx + gw * 0.08, gy + gh);
      g.lineTo(gx + gw * 0.42, gy);
      g.lineTo(gx + gw * 0.6, gy);
      g.lineTo(gx + gw * 0.26, gy + gh);
      g.closePath(); g.fill();
      g.fillStyle = `rgba(205,228,255,${depth.glassStreak * 0.55})`;
      g.beginPath();
      g.moveTo(gx + gw * 0.68, gy + gh);
      g.lineTo(gx + gw * 0.9, gy);
      g.lineTo(gx + gw * 0.97, gy);
      g.lineTo(gx + gw * 0.75, gy + gh);
      g.closePath(); g.fill();
    }
    // Mullions and the door
    g.fillStyle = s.id === "lobby" ? "#8a713f" : "#191b1f";
    for (let m = 0; m <= 4; m++) g.fillRect(gx + (gw / 4) * m - 3, gy, 6, gh);
    g.fillRect(gx, gy, gw, 6);
    const doorX = gx + gw * 0.75;
    g.strokeStyle = s.id === "lobby" ? "#c9a45c" : "#101216";
    g.lineWidth = 6;
    g.strokeRect(doorX, gy + gh * 0.14, gw * 0.22, gh * 0.86);
    g.fillStyle = "rgba(220,225,235,0.85)";
    g.fillRect(doorX + gw * 0.1, gy + gh * 0.52, 5, 34);
    // Kick plate and threshold shadow
    g.fillStyle = "rgba(12,12,14,0.85)";
    g.fillRect(gx, gy + gh - 12, gw, 12);
    if (e) {
      e.fillStyle = "#000";
      for (let m = 0; m <= 4; m++) e.fillRect(gx + (gw / 4) * m - 3, gy, 6, gh);
      e.fillRect(gx, gy + gh - 12, gw, 12);
    }
  }
  return [c, ec];
}

const shopCache = new Map<string, THREE.MeshStandardMaterial>();
export function storefrontMaterial(id: string, mode: LightMode): THREE.MeshStandardMaterial {
  const key = `${id}:${mode}`;
  const hit = shopCache.get(key);
  if (hit) return hit;
  const s = SHOPS.find((x) => x.id === id) ?? (SHOPS[0] as ShopDef);
  const [map, emissive] = storefrontCanvases(s, mode);
  const shopTex = toTexture(map);
  // Glass detail at a whisper: streaked roughness so the shopfront
  // catches the sky unevenly, relief kept low enough that piers and
  // fascia do not ripple. The reflection strengthens at dusk, when
  // the lit interior and the street compete in the same pane.
  const mat = withDistantSoftness(withSurfaceDetail(new THREE.MeshStandardMaterial({
    map: shopTex,
    envMap: cityEnvironment() ?? undefined,
    envMapIntensity: (mode === "dusk"
      ? storefrontDepthPlan().envDusk : storefrontDepthPlan().envDay) *
      (facadeDetailLook ? 1.7 : 1),
    vertexColors: true,
    roughness: facadeDetailLook ? 0.26 : storefrontDepthPlan().roughness,
    metalness: 0.04,
    aoMapIntensity: 0.7,
    side: THREE.DoubleSide,
    shadowSide: THREE.BackSide,
    ...(emissive
      ? { emissive: new THREE.Color(0xffffff), emissiveMap: toTexture(emissive), emissiveIntensity: STOREFRONT_EMISSIVE_SCALE }
      : {}),
  }), "glass", 6, 2, 0.18));
  mat.userData.perfLayer = "buildings";
  shopCache.set(key, mat);
  return mat;
}

// ---------------------------------------------------------------------------
// Ground surfaces
// ---------------------------------------------------------------------------

export function asphaltTexture(): THREE.CanvasTexture {
  const [c, g] = hiCanvas(512, 512);
  const rand = rng(4242);
  g.fillStyle = "#555961";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(${rand() < 0.5 ? "58,61,68" : "132,136,144"},${0.07 + rand() * 0.1})`;
    g.beginPath();
    g.ellipse(rand() * 512, rand() * 512, 30 + rand() * 110, 18 + rand() * 60, rand() * 3, 0, Math.PI * 2);
    g.fill();
  }
  speckle(g, rand, 512, 512, 26000, 0.15, 0.9);
  // Pale aggregate catching the light, the sparkle of real asphalt
  for (let i = 0; i < 2400; i++) {
    g.fillStyle = `rgba(206,210,218,${0.07 + rand() * 0.18})`;
    g.fillRect(rand() * 512, rand() * 512, 1 + rand() * 1.4, 1 + rand());
  }
  // Utility patches and a repaved trench, darker and smoother than the
  // street around them, with tar at the seams
  for (const [px, py, pw, ph] of [[318, 44, 150, 92], [40, 402, 196, 58], [392, 330, 86, 130]] as [number, number, number, number][]) {
    g.beginPath();
    g.moveTo(px + 2, py + 1);
    g.lineTo(px + pw * 0.52, py + 2);
    g.lineTo(px + pw - 1, py);
    g.lineTo(px + pw + 1, py + ph * 0.54);
    g.lineTo(px + pw - 2, py + ph);
    g.lineTo(px + pw * 0.42, py + ph - 1);
    g.lineTo(px, py + ph + 1);
    g.closePath();
    g.fillStyle = "rgba(39,41,47,0.22)";
    g.fill();
    g.strokeStyle = "rgba(20,22,27,0.4)";
    g.lineWidth = 1.8;
    g.stroke();
  }
  // Oil where cars actually stop, with a faint sheen rim
  for (let i = 0; i < 12; i++) {
    const x = rand() * 512, y = rand() * 512, r = 12 + rand() * 34;
    const oil = g.createRadialGradient(x, y, 1, x, y, r);
    oil.addColorStop(0, "rgba(12,13,18,0.36)");
    oil.addColorStop(0.78, "rgba(14,16,24,0.34)");
    oil.addColorStop(1, "rgba(14,16,24,0)");
    g.fillStyle = oil;
    g.beginPath(); g.ellipse(x, y, r, r * 0.62, rand() * 3, 0, Math.PI * 2); g.fill();
  }
  // Desktop near-field (Pass 5): traffic polishes two darker wheel
  // tracks into every lane, patch edges fade instead of ending in a
  // hard line, and a second, finer aggregate pass gives the 1024px
  // canvas something to resolve at walking distance. Compact devices
  // keep the painting above byte for byte.
  if (!COMPACT_DEVICE) {
    for (const trackY of [128, 384]) {
      const grad = g.createLinearGradient(0, trackY - 46, 0, trackY + 46);
      grad.addColorStop(0, "rgba(30,32,38,0)");
      grad.addColorStop(0.5, "rgba(30,32,38,0.16)");
      grad.addColorStop(1, "rgba(30,32,38,0)");
      g.fillStyle = grad;
      g.fillRect(0, trackY - 46, 512, 92);
    }
    for (const [px, py, pw, ph] of [[318, 44, 150, 92], [40, 402, 196, 58], [392, 330, 86, 130]] as [number, number, number, number][]) {
      const grad = g.createLinearGradient(px, py, px + pw, py + ph);
      grad.addColorStop(0, "rgba(196,200,208,0)");
      grad.addColorStop(0.5, "rgba(196,200,208,0.10)");
      grad.addColorStop(1, "rgba(196,200,208,0)");
      g.fillStyle = grad;
      g.fillRect(px - 6, py - 6, pw + 12, ph + 12);
    }
    speckle(g, rand, 512, 512, 14000, 0.12, 0.7);
  }
  // Tar seams and cracks
  g.strokeStyle = "rgba(16,17,20,0.26)";
  for (let i = 0; i < 5; i++) {
    g.lineWidth = 0.8 + rand() * 1.1;
    g.beginPath();
    let x = rand() * 512;
    let y = rand() * 512;
    g.moveTo(x, y);
    for (let s = 0; s < 6; s++) {
      x += (rand() - 0.5) * 160;
      y += (rand() - 0.5) * 160;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // A manhole, because it is New York: rusty cast iron, the raised
  // basket-weave grid, N.Y.C. SEWER over ACIP — not the pale
  // concentric rings that read as a target catching the light.
  {
    const mx = 150, my = 360, mr = 27;
    g.fillStyle = "#3a2c24";
    g.beginPath(); g.arc(mx, my, mr, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#5d4232";
    g.beginPath(); g.arc(mx, my, mr - 3.5, 0, Math.PI * 2); g.fill();
    // Rust mottle inside the rim
    for (let i = 0; i < 90; i++) {
      const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * (mr - 5);
      g.fillStyle = rand() < 0.5
        ? `rgba(122,76,48,${0.15 + rand() * 0.3})`
        : `rgba(46,34,28,${0.15 + rand() * 0.3})`;
      g.beginPath();
      g.ellipse(mx + Math.cos(a) * rr, my + Math.sin(a) * rr,
        1.5 + rand() * 4, 1 + rand() * 2.5, rand() * 3, 0, Math.PI * 2);
      g.fill();
    }
    // Raised grid bars, clipped to the cover, clear of the lettering
    // bands; each bar catches a worn highlight on its top edge.
    g.save();
    g.beginPath(); g.arc(mx, my, mr - 4, 0, Math.PI * 2); g.clip();
    for (let row = -4; row <= 4; row++) {
      if (row === 0 || row === 3) continue; // lettering bands
      const by = my + row * 5.6 - 1.6;
      for (let col = -3; col <= 3; col++) {
        const vertical = (row + col) % 2 === 0;
        const bx = mx + col * 7.4 + (row % 2 ? 3.7 : 0);
        const bw = vertical ? 2.6 : 5.6, bh = vertical ? 4.4 : 2.6;
        g.fillStyle = "#2e211a";
        g.fillRect(bx - bw / 2, by - bh / 2 + 0.8, bw, bh);
        g.fillStyle = "#7d5a40";
        g.fillRect(bx - bw / 2, by - bh / 2, bw, bh);
        g.fillStyle = "rgba(214,178,142,0.5)";
        g.fillRect(bx - bw / 2, by - bh / 2, bw, 0.9);
      }
    }
    g.restore();
    // Rim: dark seat, worn iron lip, two pick holes
    g.strokeStyle = "#241a14"; g.lineWidth = 2.4;
    g.beginPath(); g.arc(mx, my, mr - 1.2, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = "rgba(150,112,84,0.65)"; g.lineWidth = 1.4;
    g.beginPath(); g.arc(mx, my, mr - 3.4, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "#17110d";
    for (const hx of [mx - mr + 3.4, mx + mr - 3.4]) {
      g.beginPath(); g.arc(hx, my, 1.9, 0, Math.PI * 2); g.fill();
    }
    // Cast lettering, shadowed like the bars
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = "700 8.5px Archivo, Arial, sans-serif";
    g.fillStyle = "#2e211a";
    g.fillText("N.Y.C. SEWER", mx, my - 0.6);
    g.fillStyle = "#8a6547";
    g.fillText("N.Y.C. SEWER", mx, my - 1.5);
    g.font = "700 9px Archivo, Arial, sans-serif";
    g.fillStyle = "#2e211a";
    g.fillText("ACIP", mx, my + 17.4);
    g.fillStyle = "#8a6547";
    g.fillText("ACIP", mx, my + 16.5);
  }
  return toTexture(c);
}

export function sidewalkTexture(): THREE.CanvasTexture {
  const [c, g] = hiCanvas(512, 512);
  const rand = rng(5151);
  g.fillStyle = "#7e828a";
  g.fillRect(0, 0, 512, 512);
  const slab = 512 / 4;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      g.fillStyle = shade("#9aa0a8", 0.84 + rand() * 0.3);
      g.fillRect(i * slab + 2, j * slab + 2, slab - 4, slab - 4);
    }
  }
  // Each slab its own pour: a lit arris on two sides, shade on the other
  // two, and the broom finish running one way
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const x = i * slab, y = j * slab;
      g.fillStyle = "rgba(255,255,255,0.13)";
      g.fillRect(x + 2, y + 2, slab - 4, 2.5);
      g.fillRect(x + 2, y + 2, 2.5, slab - 4);
      g.fillStyle = "rgba(30,31,36,0.2)";
      g.fillRect(x + 2, y + slab - 5, slab - 4, 3);
      g.fillRect(x + slab - 5, y + 2, 3, slab - 4);
      g.strokeStyle = "rgba(255,255,255,0.045)";
      g.lineWidth = 1;
      for (let ly = y + 6; ly < y + slab - 4; ly += 4) {
        g.beginPath(); g.moveTo(x + 4, ly); g.lineTo(x + slab - 4, ly + (rand() - 0.5) * 2); g.stroke();
      }
      // One slab in six is a younger replacement, paler and cleaner
      if (rand() < 0.16) {
        g.fillStyle = "rgba(214,216,220,0.16)";
        g.fillRect(x + 3, y + 3, slab - 6, slab - 6);
      }
    }
  }
  speckle(g, rand, 512, 512, 24000, 0.17, 0.9);
  g.fillStyle = "rgba(38,39,43,0.72)";
  for (let i = 0; i <= 4; i++) {
    g.fillRect(i * slab - 1.5, 0, 3, 512);
    g.fillRect(0, i * slab - 1.5, 512, 3);
  }
  // Gum and aggregate dots, back at a moderate size (owner,
  // 2026-12-22: the circle/dot texture restored on sidewalks
  // only, not pronounced, not on every surface). The canvas
  // repeats every five metres, so a 3 px dot is a 6 cm gum
  // spot — readable at walking distance, short of the dinner
  // plates an earlier pass drew. Small gum first, then the
  // medium circles that carry the texture, then a few pale
  // aggregate flecks so the field is not only dark.
  for (let i = 0; i < 420; i++) {
    g.fillStyle = `rgba(34,34,38,${0.16 + rand() * 0.3})`;
    g.beginPath();
    g.arc(rand() * 512, rand() * 512, 0.7 + rand() * 1.3, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 190; i++) {
    g.fillStyle = `rgba(36,37,42,${0.18 + rand() * 0.22})`;
    g.beginPath();
    g.arc(rand() * 512, rand() * 512, 2.1 + rand() * 2.1, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(226,228,232,${0.1 + rand() * 0.14})`;
    g.beginPath();
    g.arc(rand() * 512, rand() * 512, 1.4 + rand() * 1.8, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 16; i++) {
    g.fillStyle = `rgba(52,53,58,${0.035 + rand() * 0.055})`;
    g.beginPath();
    g.ellipse(rand() * 512, rand() * 512, 20 + rand() * 70, 12 + rand() * 40, rand() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // Desktop near-field (Pass 5): spalled slab corners and damp
  // staining creeping from the joints — the wear a 1024px canvas can
  // finally show. Compact keeps the slab field above untouched.
  if (!COMPACT_DEVICE) {
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        if (rand() < 0.45) continue;
        const cx = i * slab + (rand() < 0.5 ? 4 : slab - 4);
        const cy = j * slab + (rand() < 0.5 ? 4 : slab - 4);
        const r = 5 + rand() * 9;
        const grad = g.createRadialGradient(cx, cy, 1, cx, cy, r);
        grad.addColorStop(0, "rgba(52,53,58,0.30)");
        grad.addColorStop(1, "rgba(52,53,58,0)");
        g.fillStyle = grad;
        g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      }
    }
    for (let i = 0; i < 10; i++) {
      const vertical = rand() < 0.5;
      const x = rand() * 512, y = rand() * 512, w = 40 + rand() * 90, h = 14 + rand() * 30;
      g.fillStyle = `rgba(70,74,72,${0.05 + rand() * 0.06})`;
      g.beginPath();
      g.ellipse(x, y, vertical ? h : w, vertical ? w : h, rand() * 3, 0, Math.PI * 2);
      g.fill();
    }
    speckle(g, rand, 512, 512, 9000, 0.1, 0.7);
  }
  g.fillStyle = "rgba(58,59,64,0.32)";
  g.fillRect(330, 60, 130, 84);
  g.strokeStyle = "rgba(20,20,23,0.35)";
  g.lineWidth = 2;
  g.strokeRect(330, 60, 130, 84);
  return toTexture(c);
}

export function plazaTexture(): THREE.CanvasTexture {
  const [c, g] = hiCanvas(512, 512);
  const rand = rng(6161);
  g.fillStyle = "#64514b";
  g.fillRect(0, 0, 512, 512);
  const width = 64, height = 32;
  for (let row = 0; row < 16; row++) {
    for (let col = -1; col < 8; col++) {
      const x = col * width + (row % 2) * width / 2, y = row * height;
      g.fillStyle = shade("#967567", 0.92 + rand() * 0.15);
      g.fillRect(x + 0.8, y + 0.8, width - 1.6, height - 1.6);
      g.fillStyle = "rgba(255,238,220,0.09)";
      g.fillRect(x + 1, y + 1, width - 2, 1);
      g.fillStyle = "rgba(26,18,16,0.12)";
      g.fillRect(x + 1, y + height - 2, width - 2, 1);
    }
  }
  speckle(g, rand, 512, 512, 11000, 0.32, 1.8);
  return toTexture(c);
}

/** Beach sand in its own right. The old material tinted the plaza pavers
 * tan, so Coney Island and the Rockaways wore a paver grid. */
export function sandTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 512);
  const rand = rng(6262);
  g.fillStyle = "#c9b18a";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(${rand() < 0.5 ? "226,206,168" : "168,144,104"},${0.1 + rand() * 0.18})`;
    g.beginPath();
    g.ellipse(rand() * 512, rand() * 512, 26 + rand() * 90, 10 + rand() * 34, rand() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // Wind ripples, footprints' worth of scuff, shell flecks
  for (let i = 0; i < 260; i++) {
    const x = rand() * 512, y = rand() * 512, w = 14 + rand() * 44;
    g.strokeStyle = `rgba(${rand() < 0.5 ? "238,220,182" : "150,128,92"},${0.12 + rand() * 0.2})`;
    g.lineWidth = 1.4 + rand() * 1.6;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + w / 2, y - 3 - rand() * 5, x + w, y);
    g.stroke();
  }
  speckle(g, rand, 512, 512, 8000, 0.22, 1.6);
  return toTexture(c);
}

/** Neutral fine-grained surfacing for courts, tracks, rinks and dog runs.
 * Their mapped-kind tints used to multiply the reddish plaza pavers, so an
 * ice rink came out brown and a rock outcrop wore brick. A near-white gray
 * lets the vertex tint read as the color it names. */
export function courtTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 512);
  const rand = rng(6363);
  g.fillStyle = "#bcbcbc";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 46; i++) {
    g.fillStyle = `rgba(${rand() < 0.5 ? "140,140,140" : "212,212,212"},${0.08 + rand() * 0.14})`;
    g.beginPath();
    g.ellipse(rand() * 512, rand() * 512, 24 + rand() * 90, 14 + rand() * 46, rand() * 3, 0, Math.PI * 2);
    g.fill();
  }
  speckle(g, rand, 512, 512, 9000, 0.3, 1.8);
  // Hairline cracks and worn scuff arcs, no paver grid
  g.strokeStyle = "rgba(90,90,90,0.45)";
  for (let i = 0; i < 9; i++) {
    g.lineWidth = 1 + rand() * 1.4;
    g.beginPath();
    let x = rand() * 512, y = rand() * 512;
    g.moveTo(x, y);
    for (let s = 0; s < 5; s++) { x += (rand() - 0.5) * 130; y += (rand() - 0.5) * 130; g.lineTo(x, y); }
    g.stroke();
  }
  return toTexture(c);
}

/** The plain ground a tile claims between its mapped streets: block
 * interiors, yards, the triangle of Duffy Square no ribbon covers. It used
 * to wear the sidewalk canvas, so the same dark utility cut and gum field
 * repeated every ten metres across every gap in the city. Quiet concrete
 * with broad tone shifts instead; the sidewalks keep the detail. */
export function landTexture(): THREE.CanvasTexture {
  const [c, g] = hiCanvas(512, 512);
  const rand = rng(6464);
  g.fillStyle = "#7e8187";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 60; i++) {
    g.fillStyle = `rgba(${rand() < 0.5 ? "96,99,106" : "152,155,160"},${0.08 + rand() * 0.15})`;
    g.beginPath();
    g.ellipse(rand() * 512, rand() * 512, 30 + rand() * 110, 18 + rand() * 60, rand() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // Faint large pour joints, not sidewalk slabs
  g.fillStyle = "rgba(52,54,60,0.35)";
  g.fillRect(255, 0, 3, 512);
  g.fillRect(0, 255, 512, 3);
  speckle(g, rand, 512, 512, 7000, 0.24, 1.8);
  for (let i = 0; i < 14; i++) {
    g.fillStyle = `rgba(58,59,64,${0.06 + rand() * 0.1})`;
    g.beginPath();
    g.ellipse(rand() * 512, rand() * 512, 14 + rand() * 50, 8 + rand() * 26, rand() * 3, 0, Math.PI * 2);
    g.fill();
  }
  return toTexture(c);
}

export function roofTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  const rand = rng(7171);
  g.fillStyle = "#77726c";
  g.fillRect(0, 0, 256, 256);
  speckle(g, rand, 256, 256, 6000, 0.4, 2);
  for (let i = 0; i < 14; i++) {
    g.fillStyle = `rgba(40,38,36,${0.12 + rand() * 0.2})`;
    g.beginPath();
    g.ellipse(rand() * 256, rand() * 256, 16 + rand() * 50, 10 + rand() * 30, rand() * 3, 0, Math.PI * 2);
    g.fill();
  }
  return toTexture(c);
}

export function grassTexture(): THREE.CanvasTexture {
  const [c, g] = hiCanvas(512, 512);
  const rand = rng(8181);
  g.fillStyle = "#42582f";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(${rand() < 0.55 ? "92,118,66" : "48,68,38"},${0.16 + rand() * 0.24})`;
    g.beginPath();
    g.ellipse(rand() * 512, rand() * 512, 24 + rand() * 90, 14 + rand() * 46, rand() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // Mowing stripes, worn patches and a little city dust in the lawn
  for (let i = 0; i < 8; i += 2) {
    g.fillStyle = "rgba(198,228,170,0.07)";
    g.fillRect(i * 64, 0, 64, 512);
  }
  for (let i = 0; i < 17000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    g.strokeStyle = `rgba(${rand() < 0.34 ? "140,166,96" : rand() < 0.62 ? "104,132,76" : "38,58,34"},${0.25 + rand() * 0.45})`;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rand() - 0.5) * 4, y - 2 - rand() * 5);
    g.stroke();
  }
  for (let i = 0; i < 18; i++) {
    g.fillStyle = `rgba(112,96,70,${0.08 + rand() * 0.14})`;
    g.beginPath();
    g.ellipse(rand() * 512, rand() * 512, 12 + rand() * 44, 7 + rand() * 20, rand() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // Clover drifts, pale seed heads and the odd fallen leaf: a city lawn
  // is a dozen plants arguing, not one green
  for (let i = 0; i < 60; i++) {
    const x = rand() * 512, y = rand() * 512;
    g.fillStyle = `rgba(88,116,72,${0.12 + rand() * 0.16})`;
    g.beginPath(); g.ellipse(x, y, 8 + rand() * 26, 6 + rand() * 16, rand() * 3, 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < 700; i++) {
    g.fillStyle = rand() < 0.72 ? `rgba(196,204,168,${0.14 + rand() * 0.3})` : `rgba(150,116,72,${0.16 + rand() * 0.26})`;
    g.beginPath();
    g.ellipse(rand() * 512, rand() * 512, 1 + rand() * 2.2, 0.7 + rand() * 1.2, rand() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // Desktop near-field (Pass 5): a finer, shorter blade pass and
  // dry thatch drifts so the 1024px canvas resolves as turf at
  // walking distance instead of soft green. Still albedo only —
  // grass deliberately wears no detail normal map (Phase E).
  if (!COMPACT_DEVICE) {
    for (let i = 0; i < 9000; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      g.strokeStyle = `rgba(${rand() < 0.4 ? "150,178,104" : rand() < 0.7 ? "62,84,48" : "126,110,74"},${0.18 + rand() * 0.3})`;
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rand() - 0.5) * 2.4, y - 1.5 - rand() * 3);
      g.stroke();
    }
    for (let i = 0; i < 14; i++) {
      const x = rand() * 512, y = rand() * 512, r = 14 + rand() * 40;
      const grad = g.createRadialGradient(x, y, 1, x, y, r);
      grad.addColorStop(0, `rgba(150,128,82,${0.08 + rand() * 0.08})`);
      grad.addColorStop(1, "rgba(150,128,82,0)");
      g.fillStyle = grad;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
  }
  return toTexture(c);
}

export function waterTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 512);
  const rand = rng(9191);
  g.fillStyle = "#23414f";
  g.fillRect(0, 0, 512, 512);
  // Broad tonal patches first — harbor water is depth and sky, not lines.
  for (let i = 0; i < 90; i++) {
    const x = rand() * 512, y = rand() * 512, r = 30 + rand() * 110;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    const tone = rand() < 0.5 ? "58,92,104" : rand() < 0.5 ? "26,48,62" : "44,74,82";
    grad.addColorStop(0, `rgba(${tone},${0.16 + rand() * 0.2})`);
    grad.addColorStop(1, `rgba(${tone},0)`);
    g.fillStyle = grad;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  // Short, broken chop in every direction, faint — sparkle, not streaks.
  for (let i = 0; i < 2600; i++) {
    const x = rand() * 512, y = rand() * 512;
    const a = rand() * Math.PI, w = 3 + rand() * 11;
    g.strokeStyle = `rgba(${rand() < 0.8 ? "168,200,212" : "238,226,198"},${0.05 + rand() * 0.16})`;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * w, y + Math.sin(a) * w * 0.35);
    g.stroke();
  }
  for (let i = 0; i < 500; i++) {
    g.fillStyle = `rgba(16,32,44,${0.08 + rand() * 0.14})`;
    g.fillRect(rand() * 512, rand() * 512, 2 + rand() * 7, 1.4);
  }
  return toTexture(c);
}

// ---------------------------------------------------------------------------
// Signs with the real names on them
// ---------------------------------------------------------------------------

function wrapText(g: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (g.measureText(next).width > maxW && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines; // never truncate a name to fit a sign; callers shrink instead
}

const BILLBOARDS: [string, string, string][] = [
  ["#e0115f", "#6d0530", "#ffffff"],
  ["#00a8cc", "#053a63", "#ffffff"],
  ["#f5b301", "#b3540a", "#1d1206"],
  ["#5b2d8e", "#220a45", "#ffe9ff"],
  ["#0e7a6d", "#04332e", "#e2fff8"],
  ["#d92b2b", "#5f0d0d", "#fff3e2"],
  ["#1d4ed8", "#0a1c52", "#dbeafe"],
  ["#f4f1ea", "#c9c2b2", "#14161c"],
];

/** A Times Square screen carrying a real place's real name. */
export function billboardTexture(name: string, sub: string, seed: number): THREE.CanvasTexture {
  const rand = rng(seed);
  const [c, g] = canvas(640, 420);
  const [top, bottom, ink] = BILLBOARDS[Math.floor(rand() * BILLBOARDS.length)] ?? (BILLBOARDS[0] as [string, string, string]);
  const grad = g.createLinearGradient(0, 0, 640, 420);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  g.fillStyle = grad;
  g.fillRect(0, 0, 640, 420);
  // Big graphic shapes behind the type, like a real screen ad
  g.globalAlpha = 0.22;
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.arc(90 + rand() * 460, 60 + rand() * 160, 90 + rand() * 130, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 0.16;
  g.fillStyle = "#000000";
  g.beginPath();
  g.moveTo(rand() * 300, 420);
  g.lineTo(340 + rand() * 300, 0);
  g.lineTo(640, 0);
  g.lineTo(640, 420);
  g.closePath();
  g.fill();
  g.globalAlpha = 1;
  // LED scanlines
  g.fillStyle = "rgba(0,0,0,0.13)";
  for (let y = 0; y < 420; y += 5) g.fillRect(0, y, 640, 1.6);

  const label = name.toUpperCase();
  let size = 92;
  let lines: string[] = [];
  do {
    g.font = `800 ${size}px Archivo, system-ui, sans-serif`;
    lines = wrapText(g, label, 560);
    size -= 6;
  } while ((lines.length > 2 || lines.some((l) => g.measureText(l).width > 560)) && size > 34);
  g.textAlign = "center";
  g.fillStyle = ink;
  const lineH = (size + 6) * 1.04;
  const startY = 210 - ((lines.length - 1) * lineH) / 2;
  lines.forEach((line, i) => {
    g.shadowColor = "rgba(0,0,0,0.35)";
    g.shadowBlur = 0;
    g.shadowOffsetY = 4;
    g.fillText(line, 320, startY + i * lineH, 560);
  });
  g.shadowOffsetY = 0;
  if (sub) {
    g.font = "700 30px Archivo, system-ui, sans-serif";
    g.globalAlpha = 0.88;
    g.fillText(sub.toUpperCase(), 320, 384, 560);
    g.globalAlpha = 1;
  }
  g.strokeStyle = "rgba(8,8,12,0.9)";
  g.lineWidth = 14;
  g.strokeRect(0, 0, 640, 420);
  return toTexture(c, false);
}

const MARQUEE_PALETTES: [string, string][] = [
  ["#2a0a12", "#ffd9a0"], ["#0d1b33", "#ffe9b8"], ["#1c0f2e", "#f5c86e"],
  ["#0f2a22", "#ffe2ae"], ["#330f0a", "#ffdf9e"],
];

function marqueePalette(seed: number): [string, string] {
  const rand = rng(seed);
  return MARQUEE_PALETTES[Math.floor(rand() * MARQUEE_PALETTES.length)] ??
    (MARQUEE_PALETTES[0] as [string, string]);
}

/** The cabinet behind a marquee face wears the face's own colour, a
 * shade up so cheeks and cornice read at dusk instead of going black
 * against the wall — the old dark board was half of why the St. James
 * and Majestic names looked unattached. */
export function marqueeCabinetColor(seed: number): number {
  const n = parseInt(marqueePalette(seed)[0].slice(1), 16);
  const lift = (v: number) => Math.min(255, Math.round(v * 1.9 + 18));
  return (lift(n >> 16) << 16) | (lift((n >> 8) & 255) << 8) | lift(n & 255);
}

/** A Broadway marquee face: bulbs, and the theatre's own name. */
export function marqueeTexture(name: string, seed: number): THREE.CanvasTexture {
  const [c, g] = canvas(1024, 200);
  const [bg, ink] = marqueePalette(seed);
  g.fillStyle = bg;
  g.fillRect(0, 0, 1024, 200);
  g.strokeStyle = "#c9a45c";
  g.lineWidth = 5;
  g.strokeRect(26, 26, 1024 - 52, 200 - 52);
  for (let x = 16; x < 1024; x += 32) {
    for (const y of [14, 186]) {
      const grad = g.createRadialGradient(x, y, 0, x, y, 11);
      grad.addColorStop(0, "#fff3cf");
      grad.addColorStop(0.5, "#ffca7a");
      grad.addColorStop(1, "rgba(255,170,60,0)");
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, 11, 0, Math.PI * 2);
      g.fill();
    }
  }
  const label = name.toUpperCase();
  let size = 86;
  g.font = `800 ${size}px Archivo, system-ui, sans-serif`;
  while (g.measureText(label).width > 920 && size > 30) {
    size -= 5;
    g.font = `800 ${size}px Archivo, system-ui, sans-serif`;
  }
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = "#ff9d3c";
  g.shadowBlur = 22;
  g.fillStyle = ink;
  g.fillText(label, 512, 104, 920);
  g.shadowBlur = 0;
  return toTexture(c, false);
}

const LINE_COLORS: Record<string, [string, string]> = {
  "1": ["#ee352e", "#fff"], "2": ["#ee352e", "#fff"], "3": ["#ee352e", "#fff"],
  "4": ["#00933c", "#fff"], "5": ["#00933c", "#fff"], "6": ["#00933c", "#fff"],
  "7": ["#b933ad", "#fff"],
  A: ["#0039a6", "#fff"], C: ["#0039a6", "#fff"], E: ["#0039a6", "#fff"],
  B: ["#ff6319", "#fff"], D: ["#ff6319", "#fff"], F: ["#ff6319", "#fff"], M: ["#ff6319", "#fff"],
  N: ["#fccc0a", "#000"], Q: ["#fccc0a", "#000"], R: ["#fccc0a", "#000"], W: ["#fccc0a", "#000"],
  G: ["#6cbe45", "#fff"], L: ["#a7a9ac", "#fff"], S: ["#808183", "#fff"],
  J: ["#996633", "#fff"], Z: ["#996633", "#fff"],
};

/** The black entrance sign: the real station name and its line bullets. */
export function subwaySignTexture(name: string, lines: string[]): THREE.CanvasTexture {
  const [c, g] = canvas(640, 128);
  g.fillStyle = "#101114";
  g.fillRect(0, 0, 640, 128);
  g.strokeStyle = "rgba(255,255,255,0.35)";
  g.lineWidth = 3;
  g.strokeRect(4, 4, 632, 120);
  g.fillStyle = "#f4f5f7";
  g.textBaseline = "middle";
  let size = 46;
  g.font = `700 ${size}px Archivo, system-ui, sans-serif`;
  const bullets = Math.min(lines.length, 7);
  const textMax = 600 - bullets * 52;
  while (g.measureText(name).width > textMax && size > 20) {
    size -= 3;
    g.font = `700 ${size}px Archivo, system-ui, sans-serif`;
  }
  g.fillText(name, 22, 68, textMax);
  lines.slice(0, 7).forEach((line, i) => {
    const [bg, ink] = LINE_COLORS[line] ?? ["#808183", "#fff"];
    const x = 640 - 34 - (bullets - 1 - i) * 52;
    g.fillStyle = bg;
    g.beginPath();
    g.arc(x, 64, 23, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = ink;
    g.font = "800 30px Archivo, system-ui, sans-serif";
    g.textAlign = "center";
    g.fillText(line, x, 67);
    g.textAlign = "left";
  });
  return toTexture(c, false);
}

// ---------------------------------------------------------------------------
// Small shared sprites and alpha detail
// ---------------------------------------------------------------------------

/** One floor of fire escape: platform, railing, diagonal stair. Alpha-cut. */
export function fireEscapeTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(384, 256);
  const iron = "#202228";
  const lite = "#3d4149";
  g.clearRect(0, 0, 384, 256);
  // Platform grating at the foot of the floor
  g.fillStyle = iron;
  g.fillRect(0, 238, 384, 12);
  g.fillStyle = lite;
  g.fillRect(0, 238, 384, 3);
  // Railing: top rail, mid rail, balusters
  g.fillStyle = iron;
  g.fillRect(0, 158, 384, 7);
  g.fillRect(0, 198, 384, 5);
  for (let x = 4; x < 384; x += 17) g.fillRect(x, 158, 4, 84);
  // Posts
  for (const x of [2, 128, 254, 376]) g.fillRect(x, 120, 7, 130);
  // Diagonal stair up to the next floor
  g.strokeStyle = iron;
  g.lineWidth = 8;
  g.beginPath();
  g.moveTo(30, 244);
  g.lineTo(300, 6);
  g.stroke();
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(30, 168);
  g.lineTo(300, -60);
  g.stroke();
  g.fillStyle = iron;
  for (let i = 0; i <= 11; i++) {
    const t = i / 11;
    const x = 30 + t * 270;
    const y = 244 - t * 238;
    g.fillRect(x - 4, y - 4, 34, 6); // tread
    g.fillRect(x + 2, y - 74, 4, 72); // baluster to the handrail
  }
  // Support brackets under the platform
  g.strokeStyle = iron;
  g.lineWidth = 6;
  for (const x of [40, 170, 300]) {
    g.beginPath();
    g.moveTo(x, 250);
    g.lineTo(x + 44, 256);
    g.stroke();
  }
  const tex = toTexture(c);
  return tex;
}

export function awningTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 128);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? "#e8e2d6" : "#9aa0a8";
    g.fillRect(i * 32, 0, 32, 128);
  }
  const rand = rng(8181);
  speckle(g, rand, 256, 128, 700, 0.18);
  g.fillStyle = "rgba(0,0,0,0.22)";
  g.fillRect(0, 112, 256, 16);
  return toTexture(c);
}

export function softCircleTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 128);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.4, "rgba(255,255,255,0.45)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return toTexture(c, false);
}

/** Soft optics for a cobra-head fixture. The bright lens is narrow and
 * horizontal, with a much weaker, compact halo around its housing. */
function effectCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return [c, c.getContext("2d")!];
}

export function streetLampHaloTexture(): THREE.CanvasTexture {
  const [c, g] = effectCanvas(128, 128);
  const pixels = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const dx = (x - 63.5) / 63.5, dy = (y - 63.5) / 63.5;
    const core = Math.exp(-dx * dx * 8 - dy * dy * 95);
    const halo = Math.exp(-dx * dx * 10 - dy * dy * 10) * 0.22;
    const edge = Math.max(0, 1 - Math.max(Math.abs(dx), Math.abs(dy)));
    const i = (y * 128 + x) * 4;
    pixels.data.set([255, 255, 255, Math.round(255 * Math.min(1, (core + halo) * Math.min(1, edge * 8)))], i);
  }
  g.putImageData(pixels, 0, 0);
  return toTexture(c, false);
}

/** A headlamp beam on pavement. Canvas top is the bumper, bottom is the
 * distant cutoff. Two overlapping lobes leave a soft central seam. */
export function headlightBeamTexture(): THREE.CanvasTexture {
  const [c, g] = effectCanvas(128, 256);
  const pixels = g.createImageData(128, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 128; x++) {
    const t = y / 255, u = (x - 63.5) / 63.5;
    const width = 0.16 + 0.78 * t;
    const spread = 0.10 + 0.25 * t;
    const lobe = Math.exp(-Math.pow((u - width * 0.38) / spread, 2)) +
      Math.exp(-Math.pow((u + width * 0.38) / spread, 2));
    const side = Math.max(0, Math.min(1, (width - Math.abs(u)) / (width * 0.35)));
    const fade = Math.min(1, t * 18) * Math.pow(1 - t, 1.7);
    const i = (y * 128 + x) * 4;
    pixels.data.set([255, 255, 255, Math.round(255 * Math.min(1, lobe) * side * fade)], i);
  }
  g.putImageData(pixels, 0, 0);
  return toTexture(c, false);
}

export function streetLightPoolTexture(): THREE.CanvasTexture {
  const [c, g] = effectCanvas(128, 128);
  const pixels = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const u = (x - 63.5) / 63.5, v = (y - 63.5) / 63.5;
    const edge = Math.min(1, Math.max(0, (1 - Math.max(Math.abs(u), Math.abs(v))) * 6));
    const light = Math.exp(-u * u * 3.5 - (v + 0.15) ** 2 * 6) * edge;
    const i = (y * 128 + x) * 4;
    pixels.data.set([255, 255, 255, Math.round(255 * light)], i);
  }
  g.putImageData(pixels, 0, 0);
  return toTexture(c, false);
}

let smokePuffTexture: THREE.CanvasTexture | null = null;
/** Irregular, translucent smoke with several scales of billowing detail. */
export function smokeTexture(): THREE.CanvasTexture {
  if (smokePuffTexture) return smokePuffTexture;
  const [c, g] = effectCanvas(128, 128);
  const pixels = g.createImageData(128, 128);
  const hash = (x: number, y: number) => {
    const n = Math.sin(x * 127.1 + y * 311.7 + 17.3) * 43758.5453;
    return n - Math.floor(n);
  };
  const noise = (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const sx = (x - ix) ** 2 * (3 - 2 * (x - ix));
    const sy = (y - iy) ** 2 * (3 - 2 * (y - iy));
    const a = hash(ix, iy) * (1 - sx) + hash(ix + 1, iy) * sx;
    const b = hash(ix, iy + 1) * (1 - sx) + hash(ix + 1, iy + 1) * sx;
    return a * (1 - sy) + b * sy;
  };
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const u = (x - 63.5) / 63.5, v = (y - 63.5) / 63.5;
    const n = noise(x / 28, y / 28) * 0.58 + noise(x / 12, y / 12) * 0.28 + noise(x / 5, y / 5) * 0.14;
    const r = Math.hypot(u, v);
    const alpha = Math.max(0, 1 - r) ** 1.15 * Math.max(0, Math.min(1, (n - 0.18) * 2.4));
    const shade = Math.round(185 + 65 * n - v * 9);
    pixels.data.set([shade, shade, shade, Math.round(255 * alpha)], (y * 128 + x) * 4);
  }
  g.putImageData(pixels, 0, 0);
  return smokePuffTexture = toTexture(c, false);
}

/** The player's feet ring as light, not geometry: a radial band
 * feathered on both edges, brightest just inside its rim and
 * dissolving outward the way bloom does. The hard RingGeometry
 * it replaces read as a plastic hoop (2026-12-25). */
export function markerRingTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, "rgba(255,255,255,0)");
  grad.addColorStop(0.5, "rgba(255,255,255,0)");
  grad.addColorStop(0.64, "rgba(255,255,255,0.14)");
  grad.addColorStop(0.76, "rgba(255,255,255,0.42)");
  grad.addColorStop(0.88, "rgba(255,255,255,0.16)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  return toTexture(c, false);
}

/** One drift of snow, alpha and all. Winter used to be flat white circles
 * with a hard rim — "what are the white circles?" was the whole review.
 * This is overlapping lobes with a feathered, eaten edge, thin spots,
 * blue-grey shade in the hollows and sparkle, so many of them overlapped
 * read as a snow-covered lawn and one alone still reads as snow. */
let snowPatchTex: THREE.CanvasTexture | null = null;
export function snowPatchTexture(): THREE.CanvasTexture {
  // One canvas for the session: the season group rebuilds every 95 m of
  // walking and used to leak a fresh GPU texture each time.
  if (snowPatchTex) return snowPatchTex;
  const [c, g] = canvas(256, 256);
  const rand = rng(1215);
  const lobe = (x: number, y: number, r: number, a: number) => {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(240,245,250,${a})`);
    grad.addColorStop(0.62, `rgba(233,240,247,${a * 0.92})`);
    grad.addColorStop(0.86, `rgba(226,235,244,${a * 0.45})`);
    grad.addColorStop(1, "rgba(226,235,244,0)");
    g.fillStyle = grad;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  };
  lobe(128, 128, 104, 0.98);
  for (let i = 0; i < 26; i++) {
    const a = rand() * Math.PI * 2;
    const d = 34 + rand() * 72;
    lobe(128 + Math.cos(a) * d, 128 + Math.sin(a) * d * 0.86, 26 + rand() * 52, 0.55 + rand() * 0.45);
  }
  // The edge gets eaten back in bites, and the middle has thin spots
  // where the grass nearly shows — snow is never a clean shape.
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 240; i++) {
    const a = rand() * Math.PI * 2;
    const d = 82 + rand() * 48;
    const x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d * 0.9;
    const r = 3 + rand() * 15;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(0,0,0,${0.35 + rand() * 0.6})`);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < 46; i++) {
    const x = 40 + rand() * 176, y = 40 + rand() * 176, r = 4 + rand() * 18;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(0,0,0,${0.08 + rand() * 0.2})`);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  g.globalCompositeOperation = "source-atop";
  for (let i = 0; i < 60; i++) {
    g.fillStyle = `rgba(${rand() < 0.6 ? "186,201,220" : "255,255,255"},${0.1 + rand() * 0.2})`;
    g.beginPath();
    g.ellipse(rand() * 256, rand() * 256, 12 + rand() * 52, 5 + rand() * 16, rand() * 3, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 980; i++) {
    g.fillStyle = rand() < 0.75 ? `rgba(255,255,255,${0.35 + rand() * 0.6})` : `rgba(150,168,190,${0.2 + rand() * 0.35})`;
    g.fillRect(rand() * 256, rand() * 256, 1.4, 1.4);
  }
  g.globalCompositeOperation = "source-over";
  snowPatchTex = toTexture(c, false);
  return snowPatchTex;
}

/** Snow lying on a roof: mottled, drifted against the parapets in tone,
 * a little city grey in it. Repeats, low contrast so the seams stay quiet. */
export function snowSurfaceTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  const rand = rng(7741);
  g.fillStyle = "#e7edf4";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 110; i++) {
    const x = rand() * 256, y = rand() * 256;
    const rx = 14 + rand() * 66, ry = 6 + rand() * 24, rot = rand() * 3;
    g.fillStyle = `rgba(${rand() < 0.55 ? "205,218,233" : "248,251,253"},${0.14 + rand() * 0.24})`;
    for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
      g.beginPath(); g.ellipse(x + ox, y + oy, rx, ry, rot, 0, Math.PI * 2); g.fill();
    }
  }
  for (let i = 0; i < 26; i++) {
    g.fillStyle = `rgba(140,148,158,${0.05 + rand() * 0.12})`;
    g.beginPath();
    g.ellipse(rand() * 256, rand() * 256, 6 + rand() * 30, 3 + rand() * 10, rand() * 3, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 900; i++) {
    g.fillStyle = rand() < 0.8 ? `rgba(255,255,255,${0.3 + rand() * 0.6})` : `rgba(160,178,200,${0.2 + rand() * 0.3})`;
    g.fillRect(rand() * 256, rand() * 256, 1.3, 1.3);
  }
  return toTexture(c);
}

/** One branch of leaves on transparency: twigs fanning from a stem,
 * hundreds of individual leaves lit at the tips and dark at the heart,
 * sky showing through the gaps. This is the technique behind every
 * good-looking real-time tree — the solid cluster gives the canopy its
 * dark inside, and alpha-tested cards of this canvas give it the edge,
 * the gaps and the leaf scale a faceted blob can never have. One
 * 512 px canvas (half on a phone) shared by every tree in the city. */
const foliageTexCache = new Map<string, THREE.CanvasTexture>();
export function foliageTexture(season: "green" | "spring" | "autumn" | "winter" = "green"): THREE.CanvasTexture {
  const hit = foliageTexCache.get(season);
  if (hit) return hit;
  // Twice the texels on a desktop: this one canvas is every leaf in
  // the city, and at native MacBook pixels a 512 px card a metre wide
  // was the blurriest, jaggedest thing on the street.
  const [c, g] = hiCanvas(512, 512);
  const rand = rng(20260714);
  g.clearRect(0, 0, 512, 512);
  // A real canopy's value range, not one park green: near-black in the
  // heart, blue-green in shade, yellow-green where the sun lands.
  // A season is this painting and nothing hung over it: spring is
  // yellow-green new leaf, winter is twig browns and dull olive with
  // most of the leaves gone (the branches and dark core behind the
  // cards do the rest), autumn turned, summer deep.
  const greens = season === "autumn"
    ? ["#2e1a10", "#46220f", "#5e2a10", "#763312", "#8f4214",
      "#a85418", "#c06a1e", "#d18a2c", "#e0aa44", "#ecc66a"]
    : season === "spring"
    ? ["#1d2f1c", "#284026", "#33512e", "#3f6336", "#4d753e",
      "#5d8747", "#6f9a52", "#84ae62", "#9cc276", "#b6d48e"]
    : season === "winter"
    ? ["#211a14", "#2c231a", "#372b20", "#403326", "#4a3d2c",
      "#544632", "#5c5238", "#655c40", "#6e684a", "#7a7458"]
    : ["#16261a", "#1d3320", "#25402a", "#2e4f30", "#385c36",
      "#446a3c", "#527a42", "#648c4c", "#7aa05a", "#93b26a"];
  // The cluster's outline is lobed, never a disc, and it has holes the
  // sky shows through — a round card reads as a round card however
  // many leaves are painted on it.
  const lobe = (a: number) => 0.82 + Math.sin(a * 3 + 1.7) * 0.1
    + Math.sin(a * 5 - 0.6) * 0.07 + Math.sin(a * 9 + 3.1) * 0.045;
  const holes = Array.from({ length: 7 }, () => ({
    x: 256 + (rand() - 0.5) * 300, y: 256 + (rand() - 0.5) * 280, r: 16 + rand() * 34,
  }));
  const leaf = (x: number, y: number, size: number, tone: number, tilt: number) => {
    g.save(); g.translate(x, y); g.rotate(tilt);
    g.fillStyle = greens[Math.max(0, Math.min(greens.length - 1,
      Math.floor(tone * greens.length + (rand() - 0.5) * 2.4)))] as string;
    g.beginPath();
    g.moveTo(0, -size);
    g.quadraticCurveTo(size * 0.5, -size * 0.34, size * 0.34, size * 0.42);
    g.quadraticCurveTo(size * 0.16, size * 0.92, 0, size);
    g.quadraticCurveTo(-size * 0.16, size * 0.92, -size * 0.34, size * 0.42);
    g.quadraticCurveTo(-size * 0.5, -size * 0.34, 0, -size);
    g.fill();
    // Midrib and the lit half: a leaf is a folded surface, and that
    // one bright plane is most of what the eye counts as detail.
    g.strokeStyle = "rgba(14,22,13,0.6)"; g.lineWidth = 0.9;
    g.beginPath(); g.moveTo(0, -size); g.lineTo(0, size * 1.12); g.stroke();
    g.fillStyle = `rgba(226,244,192,${0.08 + tone * 0.2})`;
    g.beginPath();
    g.moveTo(0, -size * 0.92);
    g.quadraticCurveTo(-size * 0.42, -size * 0.3, -size * 0.26, size * 0.4);
    g.quadraticCurveTo(-size * 0.1, size * 0.8, 0, size * 0.92);
    g.closePath(); g.fill();
    g.restore();
  };
  // Twigs under everything, reaching past the leaves at the rim. In
  // winter they ARE the crown: three times as many, forked, with the
  // fine branchlets a bare street tree shows against the sky.
  const twigCount = season === "winter" ? 110 : 34;
  for (let i = 0; i < twigCount; i++) {
    const a = (i / twigCount) * Math.PI * 2 + rand() * 0.4;
    const len = 235 * lobe(a) * (0.86 + rand() * 0.2);
    const x0 = 256 + (rand() - 0.5) * 70, y0 = 268 + (rand() - 0.5) * 60;
    const x1 = 256 + Math.cos(a) * len, y1 = 256 + Math.sin(a) * len * 0.94;
    g.strokeStyle = season === "winter" ? "rgba(38,30,23,0.96)" : "rgba(42,32,22,0.92)";
    g.lineWidth = season === "winter" ? 2.6 : 2;
    g.beginPath(); g.moveTo(x0, y0);
    g.quadraticCurveTo((x0 + x1) / 2 + (rand() - 0.5) * 36, (y0 + y1) / 2 + (rand() - 0.5) * 36, x1, y1);
    g.stroke();
    if (season === "winter") {
      // Forks and branchlets off the outer half, thinner each order
      for (let k = 0; k < 5; k++) {
        const t = 0.45 + rand() * 0.5;
        const bx = x0 + (x1 - x0) * t, by = y0 + (y1 - y0) * t;
        const ba = a + (rand() - 0.5) * 1.5, bl = 26 + rand() * 62;
        const ex = bx + Math.cos(ba) * bl, ey = by + Math.sin(ba) * bl * 0.94;
        g.lineWidth = 1.3;
        g.beginPath(); g.moveTo(bx, by);
        g.quadraticCurveTo((bx + ex) / 2 + (rand() - 0.5) * 14, (by + ey) / 2 + (rand() - 0.5) * 14, ex, ey);
        g.stroke();
        g.lineWidth = 0.8;
        for (let j = 0; j < 3; j++) {
          const ja = ba + (rand() - 0.5) * 1.7, jl = 10 + rand() * 24;
          g.beginPath(); g.moveTo(ex, ey);
          g.lineTo(ex + Math.cos(ja) * jl, ey + Math.sin(ja) * jl);
          g.stroke();
        }
      }
    }
  }
  // Thousands of small leaves in depth layers — dark heart, shaded
  // middle, sunlit skin — because leaf scale is the whole trick: the
  // old card carried a few hundred big leaves and read as confetti on
  // a blob. Density falls toward the lobed rim so the silhouette
  // breaks up, but the heart stays opaque enough that mip levels at
  // two blocks still hold a canopy instead of eroding to twigs.
  // Winter keeps a third of the leaves — the oaks and planes that
  // hold brown scraps into January — so sky shows through the twigs;
  // spring is a little thinner than summer, new leaf not yet closed.
  const density = season === "winter" ? 0.3 : season === "spring" ? 0.82 : season === "autumn" ? 0.9 : 1;
  const layers: [number, number, number, number][] = [
    // count, reach, tone floor, tone span
    [1150 * density, 0.86, 0.02, 0.3],
    [1250 * density, 0.97, 0.22, 0.42],
    [820 * density, 1.04, 0.48, 0.5],
  ];
  for (const [count, reach, tone0, span] of layers) {
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const t = Math.pow(rand(), 0.58); // fuller at the heart
      if (t > 0.78 && rand() < (t - 0.78) * 2.6) continue; // ragged rim
      const r = 238 * lobe(a) * reach * t;
      const x = 256 + Math.cos(a) * r + (rand() - 0.5) * 14;
      const y = 256 + Math.sin(a) * r * 0.94 + (rand() - 0.5) * 14;
      if (holes.some((h) => Math.hypot(x - h.x, y - h.y) < h.r * (0.4 + t * 0.6)) && rand() < 0.82) continue;
      // Light comes from above the card as painted; the card's own
      // outward normal does the rest in the world.
      const sun = Math.max(0, Math.min(1, (256 - y) / 300 + 0.5));
      leaf(x, y, 8.5 + rand() * 7.5 + t * 2.5,
        Math.max(0, Math.min(1, tone0 + rand() * span * 0.55 + sun * span * 0.55 + t * 0.12)),
        a + Math.PI / 2 + (rand() - 0.5) * 1.9);
    }
  }
  // A few leaves catching full sun at the crown, and the odd turning one
  for (let i = 0; i < 130 * density; i++) {
    const a = -Math.PI / 2 + (rand() - 0.5) * 2.4;
    const r = 238 * lobe(a) * (0.55 + rand() * 0.48);
    leaf(256 + Math.cos(a) * r, 256 + Math.sin(a) * r * 0.94,
      8 + rand() * 6.5, 0.82 + rand() * 0.18, rand() * Math.PI * 2);
  }
  if (season === "spring") {
    // Blossom as flecks in the leaf, the way a flowering pear or cherry
    // reads at street distance — clusters of pale dots, never a pink
    // ball hung over the crown.
    for (let i = 0; i < 150; i++) {
      const a = rand() * Math.PI * 2;
      const r = 238 * lobe(a) * (0.35 + Math.pow(rand(), 0.7) * 0.68);
      const cx = 256 + Math.cos(a) * r, cy = 256 + Math.sin(a) * r * 0.94;
      const pink = rand() < 0.55;
      for (let k = 0; k < 9; k++) {
        g.fillStyle = pink
          ? ["rgba(238,196,210,0.92)", "rgba(228,168,188,0.9)", "rgba(246,220,228,0.95)"][k % 3] as string
          : ["rgba(244,242,232,0.92)", "rgba(232,228,210,0.9)", "rgba(250,248,240,0.95)"][k % 3] as string;
        g.beginPath();
        g.ellipse(cx + (rand() - 0.5) * 26, cy + (rand() - 0.5) * 20,
          2.4 + rand() * 3.2, 1.8 + rand() * 2.4, rand() * 3, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  const tex = toTexture(c, false);
  foliageTexCache.set(season, tex);
  return tex;
}

/** Bark: long fissured plates, grey-brown ridges catching light over
 * near-black cracks, moss low down. A smooth brown cylinder is the
 * other half of why a tree read as a lollipop. */
let barkTex: THREE.CanvasTexture | null = null;
export function barkTexture(): THREE.CanvasTexture {
  if (barkTex) return barkTex;
  const [c, g] = hiCanvas(256, 512);
  const rand = rng(48151623);
  g.fillStyle = "#2e251c"; g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 340; i++) {
    const x = rand() * 256, y = rand() * 512, w = 7 + rand() * 17, h = 34 + rand() * 120;
    const tone = rand();
    g.fillStyle = tone < 0.3 ? "#4a3a2c" : tone < 0.65 ? "#5d4a38" : tone < 0.88 ? "#71604a" : "#857258";
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + w, y + h * 0.25, x + w * 0.8, y + h * 0.6);
    g.quadraticCurveTo(x + w * 0.6, y + h, x + w * 0.2, y + h);
    g.quadraticCurveTo(x - w * 0.2, y + h * 0.5, x, y);
    g.fill();
    g.fillStyle = "rgba(230,218,196,0.28)";
    g.fillRect(x + 1.5, y + 4, 2.4, h * 0.8);
    g.fillStyle = "rgba(12,9,6,0.75)";
    g.fillRect(x + w * 0.82, y + 2, 3, h * 0.92);
  }
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = `rgba(16,12,8,${0.5 + rand() * 0.4})`; g.lineWidth = 1.4 + rand() * 2.4;
    const x = rand() * 256, y = rand() * 512;
    g.beginPath(); g.moveTo(x, y);
    g.quadraticCurveTo(x + (rand() - 0.5) * 14, y + 60, x + (rand() - 0.5) * 20, y + 90 + rand() * 130);
    g.stroke();
  }
  for (let i = 0; i < 130; i++) {
    g.fillStyle = `rgba(74,96,58,${0.1 + rand() * 0.3})`;
    g.beginPath(); g.ellipse(rand() * 256, 360 + rand() * 152, 4 + rand() * 15, 3 + rand() * 9, rand() * 3, 0, Math.PI * 2); g.fill();
  }
  barkTex = toTexture(c);
  return barkTex;
}

/** A tuft of lawn grass on transparency, for the cards that stand in
 * the parks: blades with seed heads, dry tips among the green. */
let tuftTex: THREE.CanvasTexture | null = null;
export function grassTuftTexture(): THREE.CanvasTexture {
  if (tuftTex) return tuftTex;
  const [c, g] = hiCanvas(256, 256);
  const rand = rng(777001);
  g.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 460; i++) {
    const x = 28 + rand() * 200, h = 70 + rand() * 165, lean = (x - 128) * 0.35 + (rand() - 0.5) * 46;
    const dry = rand() < 0.14;
    g.strokeStyle = dry ? "rgba(178,158,96,0.95)"
      : ["#2e4f30", "#385c36", "#446a3c", "#577d44", "#6d914e", "#86a860"][Math.floor(rand() * 6)] as string;
    g.lineWidth = 1.3 + rand() * 1.7;
    g.beginPath(); g.moveTo(x, 256);
    g.quadraticCurveTo(x + lean * 0.3, 256 - h * 0.6, x + lean, 256 - h);
    g.stroke();
    if (rand() < 0.16) {
      g.fillStyle = "rgba(196,178,120,0.95)";
      g.beginPath(); g.ellipse(x + lean, 250 - h, 3.4, 11, lean / 160, 0, Math.PI * 2); g.fill();
    }
  }
  tuftTex = toTexture(c, false);
  return tuftTex;
}

/** The character's contact shadow: soft, dark, always under their feet. */
export function blobShadowTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 128);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 62);
  grad.addColorStop(0, "rgba(5,6,10,0.82)");
  grad.addColorStop(0.55, "rgba(5,6,10,0.55)");
  grad.addColorStop(1, "rgba(5,6,10,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return toTexture(c, false);
}

// ---------------------------------------------------------------------------
// Brand-true storefronts
//
// A chain is recognizable from half a block by color and lettering alone,
// and that is exactly what a generic floating name plate throws away. Each
// chain the map data actually puts on these blocks gets its own fascia
// colors, wordmark styling and lit shopfront, drawn once and reused at
// every real location. No logo files — color, type and simple motifs.
// ---------------------------------------------------------------------------

export interface BrandDef {
  id: string;
  /** Lowercase fragments of the OpenStreetMap name that mean this chain. */
  match: string[];
  display: string;
  sub?: string;
  bg: string;
  ink: string;
  accent: string;
  /** Interior glow behind the glass. */
  glow: string;
  style?: "serif" | "wide" | "script" | "plain";
  motif?: "stripes" | "checker" | "arches" | "circle" | "band";
}

export const BRANDS: BrandDef[] = [
  { id: "chipotle", match: ["chipotle"], display: "CHIPOTLE", sub: "MEXICAN GRILL", bg: "#451400", ink: "#ffffff", accent: "#a81612", glow: "#ffb86b", style: "wide", motif: "band" },
  { id: "mcdonalds", match: ["mcdonald"], display: "McDonald's", bg: "#da291c", ink: "#ffffff", accent: "#ffbc0d", glow: "#ffe0ae", motif: "arches" },
  { id: "starbucks", match: ["starbucks"], display: "STARBUCKS", bg: "#00704a", ink: "#ffffff", accent: "#ffffff", glow: "#ffca7a", style: "wide", motif: "circle" },
  { id: "dunkin", match: ["dunkin"], display: "DUNKIN'", bg: "#ffffff", ink: "#da1884", accent: "#f5821f", glow: "#ffe3b3", motif: "band" },
  { id: "cvs", match: ["cvs"], display: "CVS", sub: "pharmacy", bg: "#cc0000", ink: "#ffffff", accent: "#ffffff", glow: "#e6f2ff", motif: "circle" },
  { id: "duanereade", match: ["duane reade"], display: "DUANEreade", bg: "#0057a8", ink: "#ffffff", accent: "#8dc63f", glow: "#dbe9f5", motif: "band" },
  { id: "walgreens", match: ["walgreens"], display: "Walgreens", bg: "#e31837", ink: "#ffffff", accent: "#ffffff", glow: "#e6f2ff", style: "script" },
  { id: "shakeshack", match: ["shake shack"], display: "SHAKE SHACK", bg: "#1a1a1a", ink: "#ffffff", accent: "#60a81c", glow: "#ffe0ae", style: "wide", motif: "band" },
  { id: "tacobell", match: ["taco bell"], display: "TACO BELL", bg: "#702082", ink: "#ffffff", accent: "#a77bca", glow: "#e3d3ff", style: "wide" },
  { id: "fiveguys", match: ["five guys"], display: "FIVE GUYS", bg: "#d21034", ink: "#ffffff", accent: "#ffffff", glow: "#ffe0ae", motif: "checker" },
  { id: "canes", match: ["raising cane"], display: "Raising Cane's", sub: "CHICKEN FINGERS", bg: "#d22630", ink: "#ffffff", accent: "#ffc72c", glow: "#ffe0ae" },
  { id: "krispykreme", match: ["krispy kreme"], display: "Krispy Kreme", bg: "#007a33", ink: "#ffffff", accent: "#d22630", glow: "#fff1cf", style: "script", motif: "band" },
  { id: "pret", match: ["pret a manger", "pret "], display: "PRET", sub: "A MANGER", bg: "#5e0b15", ink: "#ffffff", accent: "#e8b64c", glow: "#ffe3b3", style: "serif" },
  { id: "olivegarden", match: ["olive garden"], display: "OLIVE GARDEN", bg: "#4a5d23", ink: "#f5ecd7", accent: "#c8a45c", glow: "#ffca7a", style: "serif" },
  { id: "hardrock", match: ["hard rock"], display: "Hard Rock", sub: "CAFE", bg: "#141414", ink: "#f5b301", accent: "#c8102e", glow: "#ffb86b", style: "script", motif: "circle" },
  { id: "bubbagump", match: ["bubba gump"], display: "BUBBA GUMP", sub: "SHRIMP CO.", bg: "#0b3d5c", ink: "#ffffff", accent: "#d22630", glow: "#ffca7a" },
  { id: "juniors", match: ["junior's", "juniors"], display: "Junior's", bg: "#e85d04", ink: "#ffffff", accent: "#7f1d1d", glow: "#ffe0ae", style: "script" },
  { id: "applebees", match: ["applebee"], display: "Applebee's", bg: "#8b1e1e", ink: "#ffffff", accent: "#4a7c2f", glow: "#ffca7a", style: "script" },
  { id: "sbarro", match: ["sbarro"], display: "Sbarro", bg: "#007a33", ink: "#ffffff", accent: "#d22630", glow: "#ffe0ae", style: "script" },
  { id: "subway", match: ["subway"], display: "SUBWAY", bg: "#008c15", ink: "#ffffff", accent: "#ffc600", glow: "#e6f2e2", style: "wide" },
  { id: "wendys", match: ["wendy"], display: "Wendy's", bg: "#e2203d", ink: "#ffffff", accent: "#ffffff", glow: "#ffe0ae", style: "script" },
  { id: "burgerking", match: ["burger king"], display: "BURGER KING", bg: "#f5ebdc", ink: "#d62300", accent: "#f8b500", glow: "#ffe0ae" },
  { id: "panera", match: ["panera"], display: "PANERA", bg: "#4c6b3c", ink: "#f5ecd7", accent: "#e8b64c", glow: "#ffca7a", style: "serif" },
  { id: "mmsworld", match: ["m&m"], display: "M&M'S", sub: "WORLD", bg: "#ffd200", ink: "#5c2e0e", accent: "#d22630", glow: "#fff1cf", motif: "circle" },
  { id: "hersheys", match: ["hershey"], display: "HERSHEY'S", sub: "CHOCOLATE WORLD", bg: "#3f000b", ink: "#c8c8c8", accent: "#8a5a3b", glow: "#ffb86b", style: "wide" },
  { id: "disney", match: ["disney"], display: "Disney", sub: "STORE", bg: "#0c2d6b", ink: "#ffffff", accent: "#7ec8e3", glow: "#dbe9f5", style: "script" },
  { id: "sephora", match: ["sephora"], display: "SEPHORA", bg: "#000000", ink: "#ffffff", accent: "#ffffff", glow: "#f2e6ee", style: "wide", motif: "stripes" },
  { id: "levis", match: ["levi"], display: "Levi's", bg: "#c41230", ink: "#ffffff", accent: "#ffffff", glow: "#dbe9f5" },
  { id: "gap", match: ["gap"], display: "GAP", bg: "#000d41", ink: "#ffffff", accent: "#ffffff", glow: "#dbe9f5", style: "wide" },
  { id: "oldnavy", match: ["old navy"], display: "OLD NAVY", bg: "#003087", ink: "#ffffff", accent: "#d22630", glow: "#dbe9f5", style: "wide", motif: "band" },
  { id: "hm", match: ["h&m"], display: "H&M", bg: "#ffffff", ink: "#e50010", accent: "#e50010", glow: "#f2f2f2", style: "serif" },
  { id: "skechers", match: ["skechers"], display: "SKECHERS", bg: "#003da5", ink: "#ffffff", accent: "#7ec8e3", glow: "#dbe9f5", style: "wide" },
  { id: "target", match: ["target"], display: "Target", bg: "#cc0000", ink: "#ffffff", accent: "#ffffff", glow: "#f2f2f2", motif: "circle" },
  { id: "nike", match: ["nike"], display: "NIKE", bg: "#111111", ink: "#ffffff", accent: "#ffffff", glow: "#dbe9f5", style: "wide" },
  { id: "adidas", match: ["adidas"], display: "adidas", bg: "#000000", ink: "#ffffff", accent: "#ffffff", glow: "#dbe9f5", motif: "stripes" },
  { id: "boa", match: ["bank of america"], display: "Bank of America", bg: "#012169", ink: "#ffffff", accent: "#e31837", glow: "#dbe9f5", motif: "band" },
  { id: "tdbank", match: ["td bank"], display: "TD Bank", bg: "#54b948", ink: "#ffffff", accent: "#003a1e", glow: "#e6f2e2" },
  { id: "citi", match: ["citibank", "citi bank"], display: "citi", bg: "#2557d6", ink: "#ffffff", accent: "#e31837", glow: "#dbe9f5" },
  { id: "chase", match: ["chase"], display: "CHASE", bg: "#117aca", ink: "#ffffff", accent: "#ffffff", glow: "#dbe9f5", style: "wide" },
  { id: "losTacos", match: ["los tacos"], display: "LOS TACOS No.1", bg: "#f5ecd7", ink: "#1a1a1a", accent: "#d22630", glow: "#ffb86b" },
  { id: "popeyes", match: ["popeyes"], display: "POPEYES", bg: "#f26522", ink: "#ffffff", accent: "#a6192e", glow: "#ffe0ae", style: "wide", motif: "band" },
  { id: "chickfila", match: ["chick-fil-a"], display: "Chick-fil-A", bg: "#e51636", ink: "#ffffff", accent: "#ffffff", glow: "#fff1cf", style: "script" },
  { id: "dominos", match: ["domino's", "dominos"], display: "Domino's", bg: "#006491", ink: "#ffffff", accent: "#e31837", glow: "#e6f2ff", motif: "band" },
  { id: "cinnabon", match: ["cinnabon"], display: "CINNABON", bg: "#0e2a47", ink: "#ffffff", accent: "#c8a45c", glow: "#ffe3b3", style: "wide" },
  { id: "benjerrys", match: ["ben & jerry"], display: "Ben & Jerry's", bg: "#7ec8e3", ink: "#1d2f4d", accent: "#ffffff", glow: "#eaf6ff", style: "script" },
  { id: "coldstone", match: ["cold stone"], display: "COLD STONE", sub: "CREAMERY", bg: "#8b1e1e", ink: "#f5ecd7", accent: "#c8a45c", glow: "#fff1cf", style: "serif" },
  { id: "jollibee", match: ["jollibee"], display: "Jollibee", bg: "#d22630", ink: "#ffffff", accent: "#ffc72c", glow: "#ffe0ae" },
  { id: "bww", match: ["buffalo wild wings"], display: "BUFFALO WILD WINGS", bg: "#1a1a1a", ink: "#ffc72c", accent: "#ffc72c", glow: "#ffb86b" },
  { id: "davebusters", match: ["dave & buster"], display: "DAVE & BUSTER'S", bg: "#0b1e3a", ink: "#ffffff", accent: "#f26522", glow: "#cfe6ff" },
  { id: "amc", match: ["amc"], display: "AMC", sub: "EMPIRE 25", bg: "#141414", ink: "#e31837", accent: "#e31837", glow: "#3a2a3a", style: "wide" },
  { id: "regal", match: ["regal"], display: "REGAL", bg: "#3a0d5c", ink: "#ffffff", accent: "#e8b64c", glow: "#2c1e44", style: "wide" },
  { id: "tussauds", match: ["tussauds"], display: "Madame Tussauds", bg: "#5c0e14", ink: "#e8b64c", accent: "#e8b64c", glow: "#ffb86b", style: "serif" },
  { id: "footlocker", match: ["foot locker"], display: "Foot Locker", bg: "#111111", ink: "#ffffff", accent: "#e31837", glow: "#dbe9f5", motif: "stripes" },
  { id: "champs", match: ["champs"], display: "CHAMPS", sub: "SPORTS", bg: "#0b2a5c", ink: "#ffffff", accent: "#e31837", glow: "#dbe9f5", style: "wide" },
  { id: "lids", match: ["lids"], display: "Lids", bg: "#003087", ink: "#ffffff", accent: "#e31837", glow: "#dbe9f5" },
  { id: "jdsports", match: ["jd sports"], display: "JD", sub: "SPORTS", bg: "#000000", ink: "#ffffff", accent: "#ffffff", glow: "#dbe9f5", style: "wide" },
  { id: "aeo", match: ["american eagle"], display: "AMERICAN EAGLE", bg: "#1d2f4d", ink: "#ffffff", accent: "#c8a45c", glow: "#dbe9f5", style: "wide" },
  { id: "express", match: ["express"], display: "EXPRESS", bg: "#111111", ink: "#ffffff", accent: "#ffffff", glow: "#f2f2f2", style: "wide" },
  { id: "aldo", match: ["aldo"], display: "ALDO", bg: "#ffffff", ink: "#111111", accent: "#111111", glow: "#f2f2f2", style: "wide" },
  { id: "swatch", match: ["swatch"], display: "swatch", bg: "#e2001a", ink: "#ffffff", accent: "#ffffff", glow: "#ffffff" },
  { id: "tissot", match: ["tissot"], display: "TISSOT", bg: "#111111", ink: "#e8e4da", accent: "#e2001a", glow: "#2a2a30", style: "wide" },
  { id: "pandora", match: ["pandora"], display: "PANDORA", bg: "#f4e9e4", ink: "#3a2c2c", accent: "#c8a45c", glow: "#fff6ee", style: "wide" },
  { id: "sunglasshut", match: ["sunglass hut"], display: "SUNGLASS HUT", bg: "#111111", ink: "#ffffff", accent: "#f26522", glow: "#dbe9f5" },
  { id: "att", match: ["at&t"], display: "AT&T", bg: "#00a8e0", ink: "#ffffff", accent: "#ffffff", glow: "#e6f6ff", motif: "circle" },
  { id: "tmobile", match: ["t-mobile"], display: "T-Mobile", bg: "#e20074", ink: "#ffffff", accent: "#ffffff", glow: "#ffe6f2" },
  { id: "verizon", match: ["verizon"], display: "verizon", bg: "#111111", ink: "#ffffff", accent: "#e31837", glow: "#e6f2ff" },
  { id: "fedex", match: ["fedex"], display: "FedEx", bg: "#ffffff", ink: "#4d148c", accent: "#ff6600", glow: "#f2f2f2", motif: "band" },
  { id: "capitalone", match: ["capital one"], display: "Capital One", bg: "#004879", ink: "#ffffff", accent: "#d22630", glow: "#dbe9f5" },
  { id: "wellsfargo", match: ["wells fargo"], display: "WELLS FARGO", bg: "#d71e2b", ink: "#ffcd41", accent: "#ffcd41", glow: "#ffe9c9", style: "serif" },
  { id: "citizens", match: ["citizens bank"], display: "Citizens", bg: "#008555", ink: "#ffffff", accent: "#ffffff", glow: "#e6f2e2" },
  { id: "wholefoods", match: ["whole foods"], display: "WHOLE FOODS", sub: "MARKET", bg: "#00674b", ink: "#ffffff", accent: "#8dc63f", glow: "#eaf5e2" },
  { id: "sweetgreen", match: ["sweetgreen"], display: "sweetgreen", bg: "#e8f0e2", ink: "#1e3a24", accent: "#4a7c2f", glow: "#f4f8ee" },
  { id: "justsalad", match: ["just salad"], display: "JUST SALAD", bg: "#4a7c2f", ink: "#ffffff", accent: "#c8e64c", glow: "#eaf5e2" },
  { id: "parisbaguette", match: ["paris baguette"], display: "PARIS BAGUETTE", bg: "#123a6b", ink: "#ffffff", accent: "#e8b64c", glow: "#ffe3b3", style: "serif" },
  { id: "gongcha", match: ["gong cha"], display: "GONG CHA", bg: "#8b1e1e", ink: "#ffffff", accent: "#e8b64c", glow: "#ffe3b3" },
  { id: "ichiran", match: ["ichiran"], display: "ICHIRAN", bg: "#5c0e14", ink: "#ffffff", accent: "#e8b64c", glow: "#ffb86b", style: "wide" },
  { id: "xian", match: ["xi'an famous"], display: "XI'AN FAMOUS FOODS", bg: "#f5ecd7", ink: "#8b1e1e", accent: "#8b1e1e", glow: "#ffe0ae" },
  { id: "dallasbbq", match: ["dallas bbq"], display: "DALLAS BBQ", bg: "#3a1c10", ink: "#f26522", accent: "#ffc72c", glow: "#ffb86b", style: "wide" },
  { id: "carmines", match: ["carmine's"], display: "Carmine's", bg: "#123524", ink: "#f5ecd7", accent: "#c8a45c", glow: "#ffca7a", style: "script" },
  { id: "sardis", match: ["sardi's"], display: "Sardi's", bg: "#4a1420", ink: "#e8b64c", accent: "#e8b64c", glow: "#ffca7a", style: "script" },
  { id: "fivebelow", match: ["five below"], display: "five BEL°W", bg: "#00a9ce", ink: "#ffffff", accent: "#ffffff", glow: "#e6f6ff" },
  { id: "itsugar", match: ["it'sugar", "itsugar"], display: "IT'SUGAR", bg: "#e20074", ink: "#ffffff", accent: "#ffc72c", glow: "#ffe6f2", style: "wide" },
  { id: "sugarfactory", match: ["sugar factory"], display: "Sugar Factory", bg: "#141414", ink: "#e8b64c", accent: "#e20074", glow: "#ffe6f2", style: "script" },
  { id: "linefriends", match: ["line friends"], display: "LINE FRIENDS", bg: "#00c300", ink: "#ffffff", accent: "#ffffff", glow: "#eafbe9", style: "wide" },
  { id: "yankees", match: ["yankees"], display: "YANKEES", sub: "CLUBHOUSE SHOP", bg: "#0c2340", ink: "#ffffff", accent: "#c4ced4", glow: "#dbe4f0", style: "serif" },
  { id: "ralphlauren", match: ["ralph lauren"], display: "RALPH LAUREN", bg: "#0c1e3a", ink: "#ffffff", accent: "#c8a45c", glow: "#e8e2d4", style: "serif" },
  { id: "superdry", match: ["superdry"], display: "Superdry", bg: "#111111", ink: "#ffffff", accent: "#f26522", glow: "#dbe9f5" },
  { id: "godiva", match: ["godiva"], display: "GODIVA", bg: "#3a2415", ink: "#e8b64c", accent: "#e8b64c", glow: "#ffe3b3", style: "serif" },
  { id: "carlos", match: ["carlo's"], display: "Carlo's", sub: "BAKERY", bg: "#6e1420", ink: "#f5ecd7", accent: "#c8a45c", glow: "#ffe3b3", style: "script" },
  { id: "yardhouse", match: ["yard house"], display: "YARD HOUSE", bg: "#1c1c1c", ink: "#e8b64c", accent: "#8a5a2c", glow: "#ffb86b", style: "wide" },
  { id: "margaritaville", match: ["margaritaville"], display: "Margaritaville", bg: "#0e5a6b", ink: "#ffc72c", accent: "#f26522", glow: "#ffe0ae", style: "script" },
  { id: "ripleys", match: ["ripley"], display: "Ripley's", sub: "BELIEVE IT OR NOT!", bg: "#3a0d5c", ink: "#ffc72c", accent: "#e20074", glow: "#2c1e44", style: "script" },
  { id: "aerie", match: ["aerie"], display: "aerie", bg: "#f4e9e4", ink: "#3a2c2c", accent: "#c8a45c", glow: "#fff6ee" },
  { id: "menswearhouse", match: ["men's wearhouse"], display: "MEN'S WEARHOUSE", bg: "#1d2f4d", ink: "#ffffff", accent: "#c8a45c", glow: "#dbe9f5" },
  { id: "fossil", match: ["fossil"], display: "FOSSIL", bg: "#2c2018", ink: "#e8e4da", accent: "#c8a45c", glow: "#ffe3b3", style: "wide" },
  { id: "joespizza", match: ["joe's pizza"], display: "JOE'S PIZZA", bg: "#f5ecd7", ink: "#c8102e", accent: "#007a33", glow: "#ffb86b", motif: "band" },
];

/** The chain a mapped place belongs to, if it is one of these. Exact-ish:
 * a short fragment like "gap" must be the whole name or a word in it. */
export function matchBrand(name: string): BrandDef | null {
  const lower = name.toLowerCase();
  for (const brand of BRANDS) {
    for (const fragment of brand.match) {
      if (fragment.length <= 4) {
        if (lower === fragment || lower.split(/[^a-z&']+/).includes(fragment)) return brand;
      } else if (lower.includes(fragment)) {
        return brand;
      }
    }
  }
  return null;
}

const brandCache = new Map<string, THREE.CanvasTexture>();

/** Free a chain's shopfront when no loaded tile wears it: exploring the
 * island must not accumulate every chain ever seen in GPU memory. */
export function releaseBrandTexture(id: string) {
  brandCache.get(id)?.dispose();
  brandCache.delete(id);
}

/** One whole shopfront: fascia with the wordmark, lit glass, door, posters.
 * Drawn once per chain; the fascia is the top 30 percent, which the blade
 * sign reuses by UV. */
/** UV layout of a brand canvas: the shopfront proper, plus a dedicated
 * blade-sign panel painted under it. The blade used to crop the middle of
 * the fascia by UV (0.24..0.76), which is exactly how a player got
 * "VELLS FAR(" hanging over the sidewalk — any wordmark wider than the
 * crop lost both ends. The blade now has its own panel, its own fit, and
 * the full name, wrapped if it needs two lines. */
export const BRAND_UV = {
  /** v of the shopfront's bottom edge (the panel sits below it). */
  shopV0: 160 / 672,
  blade: { u0: 0, v0: 0, u1: 384 / 1024, v1: 160 / 672 },
};

export function brandStorefrontTexture(brand: BrandDef): THREE.CanvasTexture {
  const hit = brandCache.get(brand.id);
  if (hit) return hit;
  const W = 1024;
  const H = 512;
  const BLADE_H = 160;
  const FASCIA = 154;
  const [c, g] = canvas(W, H + BLADE_H);
  const rand = rng(brand.id.length * 7919 + brand.display.length * 131);

  // Fascia
  g.fillStyle = brand.bg;
  g.fillRect(0, 0, W, FASCIA);
  if (brand.motif === "stripes") {
    g.fillStyle = brand.ink;
    for (let x = 0; x < W; x += 64) g.fillRect(x, 0, 26, FASCIA);
    g.fillStyle = brand.bg;
    g.fillRect(212, 18, W - 424, FASCIA - 36);
  }
  if (brand.motif === "checker") {
    for (let x = 0; x < W; x += 32) {
      for (let y = 0; y < 2; y++) {
        g.fillStyle = (x / 32 + y) % 2 ? "#ffffff" : brand.bg;
        g.fillRect(x, FASCIA - 34 + y * 17, 32, 17);
      }
    }
  }
  if (brand.motif === "band") {
    g.fillStyle = brand.accent;
    g.fillRect(0, FASCIA - 16, W, 16);
  }
  if (brand.motif === "circle") {
    g.strokeStyle = brand.accent;
    g.lineWidth = 9;
    g.beginPath();
    g.arc(92, FASCIA / 2, 52, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(92, FASCIA / 2, 26, 0, Math.PI * 2);
    g.fillStyle = brand.accent;
    g.fill();
  }
  if (brand.motif === "arches") {
    // Two golden arches, unmistakable at any distance
    g.strokeStyle = brand.accent;
    g.lineWidth = 17;
    g.lineCap = "round";
    for (const cx of [66, 118]) {
      g.beginPath();
      g.arc(cx, FASCIA - 22, 27, Math.PI, 0);
      g.stroke();
      g.beginPath();
      g.moveTo(cx - 27, FASCIA - 22);
      g.lineTo(cx - 27, FASCIA - 6);
      g.moveTo(cx + 27, FASCIA - 22);
      g.lineTo(cx + 27, FASCIA - 6);
      g.stroke();
    }
  }

  // Wordmark
  const family =
    brand.style === "serif"
      ? "Georgia, 'Times New Roman', serif"
      : brand.style === "script"
        ? "'Segoe Script', 'Brush Script MT', Georgia, serif"
        : "Archivo, system-ui, sans-serif";
  const weight = brand.style === "script" ? 700 : 800;
  let size = brand.sub ? 84 : 98;
  const setFont = () => {
    g.font = `${weight} ${size}px ${family}`;
  };
  setFont();
  const spacing = brand.style === "wide" ? size * 0.16 : 0;
  const measure = (text: string) =>
    g.measureText(text).width + spacing * Math.max(0, text.length - 1);
  while (measure(brand.display) > W - 300 && size > 34) {
    size -= 6;
    setFont();
  }
  g.fillStyle = brand.ink;
  g.textBaseline = "middle";
  const cy = brand.sub ? FASCIA / 2 - 16 : FASCIA / 2 + 2;
  if (spacing > 0) {
    let x = (W - measure(brand.display)) / 2 + 40;
    g.textAlign = "left";
    for (const ch of brand.display) {
      g.fillText(ch, x, cy);
      x += g.measureText(ch).width + spacing;
    }
  } else {
    g.textAlign = "center";
    g.fillText(brand.display, W / 2 + 40, cy, W - 260);
  }
  if (brand.sub) {
    g.font = `700 30px Archivo, system-ui, sans-serif`;
    g.textAlign = "center";
    g.globalAlpha = 0.92;
    g.fillText(brand.sub.split("").join(" "), W / 2 + 40, FASCIA - 34, W - 300);
    g.globalAlpha = 1;
  }
  g.fillStyle = "rgba(0,0,0,0.35)";
  g.fillRect(0, FASCIA, W, 8);

  // Shopfront: dark piers, warm glass, mullions, a door in the middle
  g.fillStyle = "#191b1f";
  g.fillRect(0, FASCIA + 8, W, H - FASCIA - 8);
  const glassY = FASCIA + 30;
  const glassH = H - glassY - 26;
  const bays = 5;
  const bayW = (W - 72) / bays;
  for (let i = 0; i < bays; i++) {
    const x = 36 + i * bayW + 7;
    const w = bayW - 14;
    const isDoor = i === 2;
    const grad = g.createLinearGradient(0, glassY, 0, glassY + glassH);
    grad.addColorStop(0, shade(brand.glow.startsWith("#") ? brand.glow : "#ffca7a", 0.92));
    grad.addColorStop(0.55, shade(brand.glow.startsWith("#") ? brand.glow : "#ffca7a", 0.62));
    grad.addColorStop(1, "#2a2019");
    g.fillStyle = grad;
    g.fillRect(x, glassY, w, glassH);
    // Ceiling lights and interior shapes, soft behind the glass
    g.fillStyle = "rgba(255,255,240,0.95)";
    for (let l = 0; l < 4; l++) {
      g.beginPath();
      g.ellipse(x + 24 + l * (w - 48) / 3, glassY + 22 + (l % 2) * 10, 13, 5, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "rgba(30,22,16,0.55)";
    for (let s = 0; s < 5; s++) {
      const sx = x + 12 + rand() * (w - 40);
      const sh = 50 + rand() * 90;
      g.fillRect(sx, glassY + glassH - sh, 16 + rand() * 26, sh);
    }
    // Counter line in the brand color
    g.fillStyle = brand.accent;
    g.globalAlpha = 0.85;
    g.fillRect(x, glassY + glassH * 0.62, w, 10);
    g.globalAlpha = 1;
    if (!isDoor && i % 2 === 0) {
      // Window poster
      g.fillStyle = brand.bg;
      g.fillRect(x + w * 0.18, glassY + 52, w * 0.5, 104);
      g.fillStyle = brand.ink;
      g.font = `800 25px Archivo, system-ui, sans-serif`;
      g.textAlign = "center";
      // The whole name on the poster too, wrapped to the paper — the old
      // two-words-ten-letters slice was another cut-off sign.
      const posterLines = wrapText(g, brand.display, w * 0.46);
      const lineH = Math.min(30, 78 / Math.max(1, posterLines.length));
      posterLines.forEach((line, wi) => {
        g.fillText(line, x + w * 0.43, glassY + 104 - ((posterLines.length - 1) * lineH) / 2 + wi * lineH, w * 0.46);
      });
      g.fillStyle = brand.accent;
      g.fillRect(x + w * 0.18, glassY + 140, w * 0.5, 16);
    }
    if (isDoor) {
      g.fillStyle = "rgba(12,13,16,0.88)";
      g.fillRect(x + w / 2 - 5, glassY, 10, glassH);
      g.fillStyle = "#c9ccd2";
      g.fillRect(x + w / 2 - 26, glassY + glassH * 0.48, 7, 54);
      g.fillRect(x + w / 2 + 19, glassY + glassH * 0.48, 7, 54);
      g.fillStyle = brand.accent;
      g.fillRect(x, glassY, w, 14);
    }
    // Glass sheen
    g.fillStyle = "rgba(210,228,255,0.13)";
    g.beginPath();
    g.moveTo(x + w * 0.15, glassY + glassH);
    g.lineTo(x + w * 0.55, glassY);
    g.lineTo(x + w * 0.78, glassY);
    g.lineTo(x + w * 0.38, glassY + glassH);
    g.closePath();
    g.fill();
    g.strokeStyle = "rgba(0,0,0,0.7)";
    g.lineWidth = 5;
    g.strokeRect(x, glassY, w, glassH);
  }
  g.fillStyle = "#101114";
  g.fillRect(0, H - 22, W, 22);

  // The blade sign: its own panel under the shopfront, the full name
  // fitted to it — one line when it fits at a readable size, balanced
  // two lines when it does not, and a hard maxWidth so no letter of any
  // chain can ever leave the band.
  {
    const BW = 384;
    const by = H;
    g.fillStyle = brand.bg;
    g.fillRect(0, by, BW, BLADE_H);
    g.strokeStyle = brand.accent;
    g.lineWidth = 6;
    g.strokeRect(7, by + 7, BW - 14, BLADE_H - 14);
    if (brand.motif === "band" || brand.motif === "checker") {
      g.fillStyle = brand.accent;
      g.fillRect(0, by + BLADE_H - 16, BW, 16);
    }
    const words = brand.display.split(" ");
    let lines = [brand.display];
    let bladeSize = 64;
    const fit = (candidate: string[], cap: number) => {
      let n = cap;
      const set = () => { g.font = `${weight} ${n}px ${family}`; };
      set();
      while (candidate.some((l) => g.measureText(l).width > BW - 44) && n > 16) { n -= 3; set(); }
      return n;
    };
    bladeSize = fit(lines, 68);
    if (words.length > 1 && bladeSize < 46) {
      // The split that makes the two lines most nearly equal
      let best: string[] = lines;
      let bestScore = Infinity;
      for (let i = 1; i < words.length; i++) {
        const candidate = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
        const score = Math.abs((candidate[0] ?? "").length - (candidate[1] ?? "").length);
        if (score < bestScore) { bestScore = score; best = candidate; }
      }
      lines = best;
      bladeSize = fit(lines, 58);
    }
    g.font = `${weight} ${bladeSize}px ${family}`;
    g.fillStyle = brand.ink;
    g.textAlign = "center";
    g.textBaseline = "middle";
    lines.forEach((line, i) => {
      g.fillText(line, BW / 2, by + BLADE_H / 2 + (i - (lines.length - 1) / 2) * bladeSize * 1.14, BW - 36);
    });
  }

  const tex = toTexture(c, false);
  brandCache.set(brand.id, tex);
  return tex;
}

// ---------------------------------------------------------------------------
// The independents: every deli, pub, pizzeria and gift shop the map names,
// wearing its own name over its own windows. One atlas for the whole
// neighborhood — a cell per place, fascia color and lettering seeded from
// the place itself, lit glass with tables, shelves or racks behind it
// depending on what the map says it is. This is what stops the ground floor
// reading as wallpaper between the chains and the photographs.
// ---------------------------------------------------------------------------

export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 24;
export const ATLAS_CAPACITY = ATLAS_COLS * ATLAS_ROWS;

const FASCIA_COLORS: [string, string][] = [
  ["#1d2f4d", "#f5ecd7"], ["#5c1420", "#e8b64c"], ["#123524", "#f5ecd7"],
  ["#141414", "#ffffff"], ["#f5ecd7", "#5c1420"], ["#0e3a4a", "#cfe6ff"],
  ["#6e3410", "#ffe3b3"], ["#2c1e44", "#e8d9ff"], ["#7a1e1e", "#ffffff"],
  ["#e8e4da", "#1d2f4d"], ["#3a2c18", "#e8b64c"], ["#14504e", "#d2ffe0"],
  ["#8a4a2c", "#fff1cf"], ["#22242a", "#ffd166"], ["#4a1420", "#ffd7e4"],
  ["#0b3d5c", "#ffffff"],
];

export function* storefrontAtlas(
  places: { name: string; kind: string; id: number; sub?: string | null; address?: string | null; localName?: string | null; x?: number; z?: number; frontWidth?: number }[],
): Generator<void, THREE.CanvasTexture, void> {
  const CW = 320;
  const CH = 160;
  const list = places.slice(0, ATLAS_CAPACITY);
  // Only the rows these shops fill — a full-height atlas per tile was
  // tens of megabytes of mostly empty canvas on a phone.
  const rows = Math.max(1, Math.ceil(list.length / ATLAS_COLS));
  const [c, g] = canvas(ATLAS_COLS * CW, rows * CH);
  g.fillStyle = "#191b1f";
  g.fillRect(0, 0, ATLAS_COLS * CW, rows * CH);
  for (let i = 0; i < list.length; i++) {
    const place = list[i] as (typeof list)[number];
    // A few shopfronts per slice: the player may be sprinting and jumping
    // while this tile arrives, and input must never wait on paint.
    if (i % 2 === 1) yield;
    const ox = (i % ATLAS_COLS) * CW;
    const oy = Math.floor(i / ATLAS_COLS) * CH;
    const rand = rng(place.id * 31 + 7);
    const lname = place.name.toLowerCase();
    const typePalette: Record<string,[string,string]> = {
      nail_salon:["#f3d9df","#7a2e4d"], beauty_salon:["#2c1e2e","#ffd7e4"], hairdresser:["#141414","#ffffff"],
      laundry:["#0e5a72","#ffffff"], pharmacy:["#e8f2ec","#17624a"], fitness_centre:["#14181c","#8dc63f"],
      bank:["#17456e","#ffffff"], bakery:["#f5ecd7","#6e3410"], cafe:["#2c2018","#ffe3b3"],
      bar:["#1c1420","#ffd166"], pub:["#123524","#e8b64c"], theatre:["#3a0f1c","#ffd166"],
      cinema:["#101820","#ffd166"], hotel:["#1d2f4d","#e8b64c"], books:["#4a3220","#f5ecd7"],
      florist:["#123524","#ffd7e4"], car_repair:["#22262c","#ffd166"], supermarket:["#14504e","#ffffff"],
      jewelry:["#3c3f44","#f0d9a0"], jewellery:["#3c3f44","#f0d9a0"], convenience:["#17456e","#ffd166"],
      electronics:["#101820","#9fd4e8"], clothes:["#22242a","#ffffff"], shoes:["#20242c","#ffd166"],
      hardware:["#3a2c18","#ffd166"], optician:["#e8eef2","#17456e"], pet:["#14504e","#ffe3b3"],
      furniture:["#4a3220","#f5ecd7"], gift:["#4a1420","#ffd7e4"], toys:["#17456e","#ffd166"],
      hospital:["#e8f0f2","#9e2b22"], clinic:["#e8f0f2","#17456e"], police:["#14264a","#ffffff"], fire_station:["#7a1616","#ffd166"], library:["#24351f","#f5ecd7"], museum:["#2c2620","#e8d8b0"], place_of_worship:["#3a322c","#e8d8b0"], post_office:["#17456e","#ffffff"], courthouse:["#39424a","#f5ecd7"], townhall:["#39424a","#f5ecd7"], public_building:["#39424a","#ffffff"], community_centre:["#14504e","#ffffff"], social_facility:["#14504e","#ffffff"], sports_centre:["#14181c","#8dc63f"], warehouse:["#3a3f44","#ffd166"], seafood:["#0e3a4a","#cfe6ff"], butcher:["#5c1420","#ffffff"], greengrocer:["#123524","#d2ffe0"],
    };
    const sub = (place.sub ?? "").toLowerCase();
    const inChinatown = place.x != null && place.z != null &&
      (Math.hypot(place.x + 906, place.z - 4621) < 650 || Math.hypot(place.x - 13118, place.z + 181) < 700);
    const chinese = /chinese|cantonese|dim_sum|dim sum|sichuan|hunan|shanghai|taiwanese/.test(sub) ||
      /lukfook|chow tai fook|dim sum|hot pot|dumpling|wonton|congee/.test(lname);
    const jewelry = /jewel/.test(place.kind) || /jewel|diamond|goldsmith/.test(lname);
    const named: [string,string] | undefined =
      /ichiran/.test(lname) ? ["#5c0e14","#ffffff"] :
      /kitaro|sushi|sashimi|omakase/.test(lname) ? ["#17130f","#e8d9b8"] :
      /ramen|noodle/.test(lname) ? ["#5c1420","#ffe3b3"] :
      /pizza|slice/.test(lname) ? ["#f5ecd7","#a81612"] :
      /bagel/.test(lname) ? ["#f5ecd7","#123524"] :
      /deli|delicatessen/.test(lname) ? ["#6e2230","#ffe3b3"] :
      /lukfook/.test(lname) ? ["#55585e","#ffffff"] :
      jewelry ? ["#3c3f44","#f0d9a0"] :
      chinese && ["restaurant","fast_food","cafe","bakery"].includes(place.kind) ? ["#6e1224","#ffd166"] :
      /\bdiner\b/.test(lname) ? ["#0e5a6b","#ffffff"] : undefined;
    const [bg, ink] = named ?? typePalette[place.kind] ?? FASCIA_COLORS[Math.floor(rand() * FASCIA_COLORS.length)] ?? ["#141414", "#ffffff"];
    const fascia = 52;
    g.fillStyle = bg;
    g.fillRect(ox, oy, CW, fascia);
    if (/lukfook/.test(lname) || jewelry) {
      // Cut-stone / metal lattice, not a flat painted board: the grey
      // patterned fascia a jewelry house actually wears.
      g.strokeStyle = "rgba(20,22,26,0.55)"; g.lineWidth = 1.4;
      for (let x = 0; x < CW; x += 14) for (let y = 0; y < fascia; y += 10) {
        g.strokeRect(ox + x + ((y / 10) % 2) * 7, oy + y + 1, 10, 7);
        g.beginPath(); g.moveTo(ox + x + 5, oy + y + 1); g.lineTo(ox + x + 5, oy + y + 8); g.stroke();
      }
      g.fillStyle = "rgba(255,255,255,0.10)";
      for (let x = 0; x < CW; x += 14) g.fillRect(ox + x, oy, 2, fascia);
    }
    // A painted rule and a row of fascia bulbs, the small-business marquee
    g.fillStyle = ink;
    g.globalAlpha = 0.75;
    g.fillRect(ox, oy + fascia - 5, CW, 2.5);
    g.globalAlpha = 1;
    if (rand() < 0.55) {
      // Bulbs live in the painted rule at the fascia's foot. They used to
      // sit on the subline's baseline, punching dots through INFORMATION
      // and TICKET OFFICE.
      g.fillStyle = "#ffe2b0";
      for (let x = ox + 10; x < ox + CW - 6; x += 17) {
        g.beginPath();
        g.arc(x, oy + fascia - 3.7, 1.7, 0, Math.PI * 2);
        g.fill();
      }
    }
    const serif = rand() < 0.4;
    const caps = rand() < 0.45;
    const label = caps ? place.name.toUpperCase() : place.name;
    // A short name is not a license to fill the fascia edge to edge:
    // TKTS at 34 px in a 52 px band left its cap tops inside the atlas
    // UV padding and under the 3D cornice from the raised camera.
    let size = 27;
    const setFont = () => {
      g.font = `${serif ? 700 : 800} ${size}px ${serif ? "Georgia, 'Times New Roman', serif" : "Archivo, system-ui, sans-serif"}`;
    };
    setFont();
    // The 3D piers stand over both ends of this texture. Lettering lives
    // in the clear middle, so ROYAL SEAFOOD and LUKFOOK keep every letter.
    const safe = CW - 72;
    // The cell is 2:1 but a narrow bay is not: pre-stretch lettering by
    // exactly what the 3D mapping will compress, then wrap/shrink.
    const stretch = Math.max(0.82, Math.min(2.35, 8.7 / Math.max(2.6, place.frontWidth ?? 6.5)));
    const safeText = safe / stretch;
    // OSM name:zh is a translation, not proof that the building wears
    // Chinese lettering. Madison Square Garden has one; a Chinatown or
    // Flushing shop, or a mapped Chinese-language business, is where a
    // local-language fascia belongs.
    const mappedLocal = inChinatown || chinese || /lukfook|chow tai fook/.test(lname)
      ? place.localName : null;
    const local = mappedLocal || (/lukfook/.test(lname) ? "六福珠寶" : chinese && inChinatown
      ? (jewelry ? "珠寶" : place.kind === "pharmacy" ? "藥房" : place.kind === "bakery" ? "餅家" :
         /tea/.test(lname) ? "茶" : ["supermarket","convenience","greengrocer"].includes(place.kind) ? "市場" :
         ["restaurant","fast_food","cafe"].includes(place.kind) ? "餐廳" : "")
      : "");
    while (g.measureText(label).width > safeText && size > 10) {
      size -= 2;
      setFont();
    }
    g.fillStyle = ink;
    g.textAlign = "center";
    // Center the measured glyphs, not the font's em box: middle baseline
    // put cap tops several pixels higher than the layout intended.
    const drawCentered = (text: string, centerY: number, fontSize: number) => {
      const m = g.measureText(text);
      const ascent = m.actualBoundingBoxAscent || fontSize * 0.72;
      const descent = m.actualBoundingBoxDescent || 0;
      g.textBaseline = "alphabetic";
      g.save(); g.translate(ox + CW / 2, centerY + (ascent - descent) / 2); g.scale(stretch, 1);
      // The shrink loops stop at a readable floor; maxWidth is the hard
      // guarantee that even a very long name on a solver-narrowed front
      // ends inside its own fascia instead of under the next shop.
      g.fillText(text, 0, 0, safeText); g.restore();
    };
    if (local) {
      let ls = 22;
      g.font = `800 ${ls}px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif`;
      while (g.measureText(local).width > safeText && ls > 11) { ls -= 2; g.font = `800 ${ls}px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif`; }
      drawCentered(local, oy + 15.5, ls);
      size = Math.min(size, 17); setFont();
      while (g.measureText(label).width > safeText && size > 9) { size -= 1; setFont(); }
      drawCentered(label, oy + 38.5, size);
    } else {
      // Cap tops keep roughly 9 px of painted fascia above them, so
      // neither atlas sampling nor the cornice's perspective can shave
      // the crossbar off a T.
      const words = label.split(/\s+/);
      if (stretch > 1.28 && words.length > 1 && size < 22) {
        let best = [label, ""]; let score = Infinity;
        for (let i=1;i<words.length;i++) { const a=words.slice(0,i).join(" "), b=words.slice(i).join(" ");
          const q=Math.abs(a.length-b.length); if(q<score){score=q;best=[a,b];} }
        size = 20; setFont();
        while (best.some((l) => g.measureText(l).width > safeText) && size > 10) { size--; setFont(); }
        drawCentered(best[0] ?? label, oy + 14, size); drawCentered(best[1] ?? "", oy + 36, size);
      } else drawCentered(label, oy + 19, size);
    }
    const subline = local || stretch > 1.45 ? "" : [place.address, (place.sub ?? place.kind).replace(/_/g," ")].filter(Boolean).join(" · ");
    if (subline) {
      let ss = 9.5; g.font = `700 ${ss}px Archivo, system-ui, sans-serif`;
      while (g.measureText(subline.toUpperCase()).width > safeText && ss > 7) { ss -= 0.5; g.font = `700 ${ss}px Archivo, system-ui, sans-serif`; }
      g.globalAlpha = 0.88; drawCentered(subline.toUpperCase(), oy + fascia - 11.5, ss); g.globalAlpha = 1;
    }
    // Awning in the place's own colors, not a random stripe — and not
    // over a jewelry house, bank or electronics glass front.
    for (let x=0;!jewelry && !["bank","electronics","hotel","fitness_centre"].includes(place.kind) && x<CW;x+=24) { g.fillStyle = (x/24)%2 ? bg : ink; g.globalAlpha=0.92; g.beginPath(); g.moveTo(ox+x,oy+fascia); g.lineTo(ox+x+24,oy+fascia); g.lineTo(ox+x+20,oy+fascia+13); g.lineTo(ox+x+4,oy+fascia+13); g.closePath(); g.fill(); }
    g.globalAlpha=1;
    g.fillStyle = "rgba(0,0,0,0.4)";
    g.fillRect(ox, oy + fascia, CW, 5);

    // The shopfront itself: warm glass, and what is behind it depends on
    // what the map says this place is.
    const food = ["restaurant", "cafe", "bar", "pub", "fast_food", "bakery", "ice_cream", "deli"].includes(place.kind);
    const glow = food ? "#ffca7a" : rand() < 0.5 ? "#dbe9f5" : "#ffe3b3";
    const gy = oy + fascia + 12;
    const gh = CH - fascia - 24;
    const bays = 4;
    const bayW = (CW - 24) / bays;
    for (let b = 0; b < bays; b++) {
      const x = ox + 12 + b * bayW + 4;
      const w = bayW - 8;
      const grad = g.createLinearGradient(0, gy, 0, gy + gh);
      grad.addColorStop(0, shade(glow, 0.95));
      grad.addColorStop(0.55, shade(glow, 0.6));
      grad.addColorStop(1, "#241c14");
      g.fillStyle = grad;
      g.fillRect(x, gy, w, gh);
      g.fillStyle = "rgba(255,255,240,0.95)";
      for (let l = 0; l < 3; l++) {
        g.beginPath();
        g.ellipse(x + 14 + (l * (w - 28)) / 2, gy + 10 + (l % 2) * 6, 8, 3.5, 0, 0, Math.PI * 2);
        g.fill();
      }
      if (food) {
        // Tables with people at them, a counter, hanging lamps
        g.fillStyle = "rgba(40,28,18,0.8)";
        g.fillRect(x, gy + gh * 0.66, w, 5);
        for (let t = 0; t < 3; t++) {
          const tx = x + 10 + rand() * (w - 24);
          g.fillRect(tx, gy + gh * 0.78, 18, 4);
          g.fillRect(tx + 8, gy + gh * 0.78, 3, gh * 0.2);
          if (rand() < 0.8) {
            g.beginPath();
            g.arc(tx + 4, gy + gh * 0.68, 4.5, 0, Math.PI * 2);
            g.fill();
            g.fillRect(tx, gy + gh * 0.72, 9, gh * 0.2);
          }
        }
        g.strokeStyle = "rgba(40,28,18,0.7)";
        g.lineWidth = 1.6;
        for (let l = 0; l < 3; l++) {
          const lx = x + 14 + (l * (w - 28)) / 2;
          g.beginPath();
          g.moveTo(lx, gy);
          g.lineTo(lx, gy + 16);
          g.stroke();
          g.fillStyle = "#3a2a1c";
          g.beginPath();
          g.moveTo(lx - 7, gy + 24);
          g.lineTo(lx + 7, gy + 24);
          g.lineTo(lx + 3, gy + 15);
          g.lineTo(lx - 3, gy + 15);
          g.closePath();
          g.fill();
        }
      } else if (jewelry) {
        // Dark glass, a lit case, necklace busts and ring stands — never
        // the book spines every shop used to share.
        g.fillStyle = "rgba(16,18,24,0.72)"; g.fillRect(x, gy, w, gh);
        g.fillStyle = "#6a5638"; g.fillRect(x + 3, gy + gh * 0.72, w - 6, gh * 0.24);
        g.fillStyle = "rgba(255,232,190,0.95)"; g.fillRect(x + 3, gy + gh * 0.68, w - 6, 4);
        for (let i = 0; i < 4; i++) {
          const cx = x + 11 + i * ((w - 22) / 3);
          g.fillStyle = i % 2 ? "#8a1c30" : "#e8e2d4";
          g.beginPath(); g.moveTo(cx - 7, gy + gh * 0.68); g.quadraticCurveTo(cx - 6, gy + gh * 0.42, cx - 2.5, gy + gh * 0.36);
          g.lineTo(cx + 2.5, gy + gh * 0.36); g.quadraticCurveTo(cx + 6, gy + gh * 0.42, cx + 7, gy + gh * 0.68); g.closePath(); g.fill();
          g.strokeStyle = "#f0c75c"; g.lineWidth = 2;
          g.beginPath(); g.moveTo(cx - 4, gy + gh * 0.4); g.quadraticCurveTo(cx, gy + gh * 0.58, cx + 4, gy + gh * 0.4); g.stroke();
          g.fillStyle = "#fff3c4"; g.beginPath(); g.arc(cx, gy + gh * 0.54, 2.6, 0, Math.PI * 2); g.fill();
        }
      } else if (place.kind === "laundry") {
        for (let r = 0; r < 2; r++) for (let i = 0; i < 3; i++) {
          const mx = x + 6 + i * ((w - 12) / 3), my = gy + 14 + r * gh * 0.42;
          g.fillStyle = "#dde3e8"; g.fillRect(mx, my, (w - 18) / 3, gh * 0.36);
          g.fillStyle = "#31556b"; g.beginPath(); g.arc(mx + (w - 18) / 6, my + gh * 0.19, 9, 0, Math.PI * 2); g.fill();
          g.fillStyle = "#9fc0d4"; g.beginPath(); g.arc(mx + (w - 18) / 6, my + gh * 0.19, 5.5, 0, Math.PI * 2); g.fill();
        }
      } else if (["nail_salon","beauty_salon","hairdresser"].includes(place.kind)) {
        g.fillStyle = "rgba(250,238,242,0.9)"; g.fillRect(x + 3, gy + 8, w - 6, gh - 14);
        for (let i = 0; i < 3; i++) {
          const cx = x + 13 + i * ((w - 26) / 2);
          g.fillStyle = "#9fc0d4"; g.fillRect(cx - 9, gy + 14, 18, 30);
          g.fillStyle = place.kind === "hairdresser" ? "#20242c" : "#7a2e4d";
          g.fillRect(cx - 8, gy + gh * 0.62, 16, 7); g.fillRect(cx - 8, gy + gh * 0.48, 4, 18);
        }
        for (let i = 0; i < 12; i++) { g.fillStyle = ["#c2184d","#ff7a9e","#7a3a6e","#2b6cb0","#d98a32"][i % 5] ?? "#c2184d"; g.fillRect(x + 6 + i * ((w - 12) / 12), gy + gh * 0.84, 3, 7); }
      } else if (["clothes","shoes","department_store","sports"].includes(place.kind)) {
        g.strokeStyle = "#9aa1ab"; g.lineWidth = 2.5;
        g.beginPath(); g.moveTo(x + 5, gy + 18); g.lineTo(x + w - 5, gy + 18); g.stroke();
        for (let i = 0; i < 8; i++) {
          g.fillStyle = ["#c43a32","#31556b","#e4d6c2","#2f855a","#20242c","#d98a32"][(i + b) % 6] ?? "#31556b";
          const cx = x + 7 + i * ((w - 14) / 8);
          g.beginPath(); g.moveTo(cx + 3, gy + 18); g.lineTo(cx - 2, gy + 28); g.lineTo(cx, gy + gh * 0.72); g.lineTo(cx + 7, gy + gh * 0.72); g.lineTo(cx + 9, gy + 28); g.closePath(); g.fill();
        }
        if (place.kind === "shoes" || place.kind === "sports") for (let i = 0; i < 6; i++) {
          g.fillStyle = ["#ffffff","#c43a32","#20242c","#2b6cb0"][i % 4] ?? "#fff";
          g.fillRect(x + 6 + i * ((w - 12) / 6), gy + gh * 0.84, 10, 5);
        }
      } else if (["electronics","mobile_phone","computer"].includes(place.kind)) {
        g.fillStyle = "rgba(10,16,24,0.8)"; g.fillRect(x, gy, w, gh);
        for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) {
          const sx = x + 7 + i * ((w - 14) / 4), sy = gy + 14 + r * gh * 0.28;
          g.fillStyle = "#20242c"; g.fillRect(sx, sy, 12, 17);
          g.fillStyle = ["#9fd4e8","#ffd166","#c2184d","#2f855a"][(i + r) % 4] ?? "#9fd4e8"; g.fillRect(sx + 2, sy + 2, 8, 12);
        }
      } else if (place.kind === "florist") {
        for (let i = 0; i < 5; i++) {
          const cx = x + 10 + i * ((w - 20) / 4);
          g.fillStyle = "#39424a"; g.fillRect(cx - 6, gy + gh * 0.68, 12, gh * 0.26);
          for (let j = 0; j < 7; j++) { g.fillStyle = ["#c2184d","#ffd166","#ff7a9e","#e4e0d4","#7a3a6e"][(i + j) % 5] ?? "#c2184d";
            g.beginPath(); g.arc(cx + Math.cos(j * 2.4) * 8, gy + gh * 0.5 + Math.sin(j * 2.4) * 10, 4.5, 0, Math.PI * 2); g.fill(); }
        }
      } else if (["supermarket","convenience","greengrocer","butcher","seafood","pharmacy"].includes(place.kind)) {
        for (let shelf = 0; shelf < 4; shelf++) {
          const sy = gy + gh * (0.3 + shelf * 0.18);
          g.fillStyle = "rgba(30,26,22,0.9)"; g.fillRect(x + 4, sy, w - 8, 3.5);
          for (let item = 0; item < 9; item++) {
            const cx = x + 9 + item * ((w - 18) / 8);
            if (place.kind === "greengrocer" || shelf === 3) {
              g.fillStyle = ["#d96a1e","#c43a32","#4a7c2f","#e8b64c","#7a3a6e"][(item + shelf) % 5] ?? "#d96a1e";
              g.beginPath(); g.arc(cx, sy - 6, 5, 0, Math.PI * 2); g.fill();
            } else if (place.kind === "pharmacy") {
              g.fillStyle = ["#ffffff","#2f855a","#9fd4e8","#c43a32"][(item + shelf) % 4] ?? "#fff";
              g.fillRect(cx - 3, sy - 13, 6, 13);
            } else {
              g.fillStyle = ["#c84a3a","#3a6bc8","#e8b64c","#4a7c2f","#e8e4da"][(item + shelf * 2) % 5] ?? "#c84a3a";
              g.fillRect(cx - 4, sy - 12, 8, 12); g.fillStyle = "rgba(255,255,255,0.75)"; g.fillRect(cx - 4, sy - 8, 8, 3);
            }
          }
        }
        if (place.kind === "pharmacy") { g.fillStyle = "#17624a"; g.fillRect(x + w/2 - 4, gy + 8, 8, 24); g.fillRect(x + w/2 - 12, gy + 16, 24, 8); }
      } else if (["bank","fitness_centre","sports_centre","hotel"].includes(place.kind)) {
        g.fillStyle = "rgba(24,34,46,0.66)"; g.fillRect(x, gy, w, gh);
        g.fillStyle = "rgba(232,238,242,0.9)"; g.fillRect(x + 6, gy + gh * 0.66, w - 12, 7);
        for (let i = 0; i < 3; i++) {
          const cx = x + 14 + i * ((w - 28) / 2);
          if (place.kind === "fitness_centre" || place.kind === "sports_centre") {
            g.fillStyle = "#20242c"; g.fillRect(cx - 9, gy + gh * 0.78, 18, 5); g.fillRect(cx - 9, gy + gh * 0.42, 4, gh * 0.38);
            g.fillStyle = "#31556b"; g.fillRect(cx - 10, gy + gh * 0.34, 13, 10);
          } else { g.fillStyle = "#31556b"; g.fillRect(cx - 8, gy + gh * 0.4, 16, gh * 0.34); g.fillStyle = "#9fd4e8"; g.fillRect(cx - 6, gy + gh * 0.44, 12, 10); }
        }
      } else {
        // Books only where books belong; other retail gets boxed goods,
        // tools or gifts in its own palette.
        const books = ["books","library","stationery","newsagent"].includes(place.kind);
        for (let shelf = 0; shelf < 4; shelf++) {
          const sy = gy + gh * (0.3 + shelf * 0.18);
          g.fillStyle = "rgba(30,26,22,0.85)"; g.fillRect(x + 4, sy, w - 8, 3.5);
          for (let item = 0; item < (books ? 11 : 6); item++) {
            g.fillStyle = ["#c84a3a", "#3a6bc8", "#e8b64c", "#4a7c2f", "#e8e4da", "#7a4a8c", "#2a8c8c"][Math.floor(rand() * 7)] ?? "#c84a3a";
            if (books) g.fillRect(x + 7 + item * ((w - 14) / 11), sy - 13 - rand() * 4, 4.5, 13 + rand() * 4);
            else { const bx = x + 7 + item * ((w - 14) / 6); g.fillRect(bx, sy - 12, 10, 12); g.fillStyle = "rgba(255,255,255,0.7)"; g.fillRect(bx + 2, sy - 9, 6, 3); }
          }
        }
      }
      if (b === 1) {
        // The door, with its push bar and a little OPEN glow
        g.fillStyle = "rgba(14,15,18,0.55)";
        g.fillRect(x + w * 0.22, gy, w * 0.56, gh);
        g.strokeStyle = "rgba(0,0,0,0.8)";
        g.lineWidth = 3;
        g.strokeRect(x + w * 0.22, gy, w * 0.56, gh);
        g.fillStyle = "#c9ccd2";
        g.fillRect(x + w * 0.3, gy + gh * 0.52, w * 0.4, 4);
        g.fillStyle = "#ff5d7a";
        g.font = "800 11px Archivo, system-ui, sans-serif";
        g.fillText("OPEN", x + w / 2, gy + 18);
      }
      // Menu or poster taped inside the glass
      if (rand() < 0.6) {
        g.fillStyle = "rgba(245,240,228,0.92)";
        const px = x + w * (0.08 + rand() * 0.5);
        g.fillRect(px, gy + gh * 0.3, w * 0.3, gh * 0.42);
        g.fillStyle = "rgba(60,55,48,0.8)";
        for (let line = 0; line < 6; line++) {
          g.fillRect(px + 4, gy + gh * 0.36 + line * gh * 0.055, w * 0.3 - 8 - rand() * 10, 2);
        }
      }
      // Segment 6: a figure close to the glass and a stronger
      // avenue streak, in the same atlas cell.
      if (b !== 1 && rand() < 0.75) {
        g.fillStyle = "rgba(26,18,12,0.78)";
        const fx = x + w * (0.3 + rand() * 0.4);
        g.beginPath(); g.arc(fx, gy + gh * 0.52, 5, 0, Math.PI * 2); g.fill();
        g.beginPath();
        g.moveTo(fx - 8, gy + gh);
        g.quadraticCurveTo(fx - 9, gy + gh * 0.62, fx - 3, gy + gh * 0.58);
        g.lineTo(fx + 3, gy + gh * 0.58);
        g.quadraticCurveTo(fx + 9, gy + gh * 0.62, fx + 8, gy + gh);
        g.closePath(); g.fill();
      }
      g.fillStyle = "rgba(210,228,255,0.2)";
      g.beginPath();
      g.moveTo(x + w * 0.12, gy + gh);
      g.lineTo(x + w * 0.5, gy);
      g.lineTo(x + w * 0.72, gy);
      g.lineTo(x + w * 0.34, gy + gh);
      g.closePath();
      g.fill();
      g.strokeStyle = "rgba(0,0,0,0.75)";
      g.lineWidth = 4;
      g.strokeRect(x, gy, w, gh);
    }
    g.fillStyle = "#101114";
    g.fillRect(ox, oy + CH - 10, CW, 10);
  }
  // Mipmaps stay, phones included: without them distant shopfronts
  // shimmer and pixelate, and the third-again atlas cost (~4 MB on a dense
  // tile) is already paid for by the smaller phone tile budget and the
  // exclusive teleport/interior peaks. Smooth is not where the memory was.
  return toTexture(c, false);
}


// ---------------------------------------------------------------------------
// People, cars and the subway: painted surfaces, Dreamcast-era style.
// Shenmue and GTA III did not win on polygons; they won because every
// surface was painted — folds and seams in a jacket, twill in denim,
// strands in hair, flake in car paint, tile and grime underground. These
// canvases are near-white where an instance colour has to tint them, so a
// crowd of a hundred still costs one texture per cloth.
// ---------------------------------------------------------------------------

let skinTex: THREE.CanvasTexture | null = null;
/** Near-white skin grain: pores and very soft tonal variation, tinted by
 * each person's own skin colour. Deliberately quiet — at street distance
 * it should remove the plastic smoothness, not become visible noise. */
export function skinTexture(): THREE.CanvasTexture {
  if (skinTex) return skinTex;
  const [c, g] = canvas(192, 192);
  const rand = rng(77123);
  g.fillStyle = "#f4f0ec";
  g.fillRect(0, 0, 192, 192);
  for (let i = 0; i < 90; i++) {
    const x = rand() * 192, y = rand() * 192, r = 12 + rand() * 34;
    const grad = g.createRadialGradient(x, y, 1, x, y, r);
    grad.addColorStop(0, rand() < 0.52 ? "rgba(150,104,82,0.055)" : "rgba(255,238,222,0.07)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = rand() < 0.62 ? `rgba(105,72,58,${0.035 + rand() * 0.075})` : `rgba(255,240,226,${0.05 + rand() * 0.08})`;
    g.beginPath(); g.arc(rand() * 192, rand() * 192, 0.45 + rand() * 0.75, 0, Math.PI * 2); g.fill();
  }
  skinTex = toTexture(c);
  return skinTex;
}

const clothCache = new Map<string, THREE.CanvasTexture>();
export function clothingTexture(kind: "jacket" | "denim" | "hair" | "knit"): THREE.CanvasTexture {
  const hit = clothCache.get(kind);
  if (hit) return hit;
  const [c, g] = hiCanvas(256, 256);
  const rand = rng(kind.length * 7919 + 31);
  g.fillStyle = "#f2f2f2";
  g.fillRect(0, 0, 256, 256);
  if (kind === "hair") {
    // Strands running down the head, light catching some of them
    for (let i = 0; i < 700; i++) {
      const x = rand() * 256;
      const light = rand();
      g.strokeStyle = light > 0.88 ? "rgba(255,246,232,0.38)" : `rgba(16,12,9,${0.08 + rand() * 0.18})`;
      g.lineWidth = 0.55 + rand() * 0.9;
      g.beginPath();
      g.moveTo(x, -6);
      g.quadraticCurveTo(x + (rand() - 0.5) * 22, 128, x + (rand() - 0.5) * 34, 262);
      g.stroke();
    }
    const sheen = g.createLinearGradient(0, 0, 0, 256);
    sheen.addColorStop(0, "rgba(255,255,255,0.22)");
    sheen.addColorStop(0.2, "rgba(255,244,226,0.2)");
    sheen.addColorStop(0.38, "rgba(255,255,255,0)");
    sheen.addColorStop(1, "rgba(0,0,0,0.2)");
    g.fillStyle = sheen;
    g.fillRect(0, 0, 256, 256);
  } else if (kind === "denim") {
    // Twill diagonals, faded streaks, and a stitched seam every quarter
    for (let y = -256; y < 256; y += 3) {
      g.strokeStyle = (y / 3) % 2 ? "rgba(255,255,255,0.1)" : "rgba(10,14,24,0.1)";
      g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(0, y); g.lineTo(256, y + 128); g.stroke();
    }
    for (let i = 0; i < 46; i++) {
      const x = rand() * 256;
      const grad = g.createLinearGradient(x, 0, x + 9 + rand() * 16, 0);
      grad.addColorStop(0, "rgba(255,255,255,0)");
      grad.addColorStop(0.5, `rgba(235,240,250,${0.07 + rand() * 0.15})`);
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad;
      g.fillRect(x, 0, 26, 256);
    }
    for (const x of [2, 130]) {
      g.fillStyle = "rgba(8,10,18,0.34)";
      g.fillRect(x, 0, 2.5, 256);
      g.fillStyle = "rgba(255,214,150,0.58)";
      for (let y = 2; y < 256; y += 7) g.fillRect(x + 5, y, 2, 3.6);
    }
    // Whiskering where the leg bends, darker toward the cuff
    g.strokeStyle = "rgba(240,245,255,0.28)";
    for (let i = 0; i < 12; i++) {
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(20 + rand() * 40, 58 + i * 5);
      g.quadraticCurveTo(128, 48 + i * 6, 210 + rand() * 30, 62 + i * 5);
      g.stroke();
    }
    const fall = g.createLinearGradient(0, 150, 0, 256);
    fall.addColorStop(0, "rgba(0,0,0,0)");
    fall.addColorStop(1, "rgba(0,0,0,0.18)");
    g.fillStyle = fall;
    g.fillRect(0, 150, 256, 106);
  } else {
    // A coat or a knit: woven grain, soft vertical folds with a lit edge
    // and a shadow edge, panel seams, and the shading that gathers at the
    // waist and hem. Flat colour was the mannequin; this is the cloth.
    // Woven grain at thread scale, not corduroy: the 2 px stripes at
    // full strength ribbed every jacket in the city
    for (let y = 0; y < 256; y += 3) {
      g.fillStyle = (y / 3) % 2 ? "rgba(255,255,255,0.028)" : "rgba(0,0,0,0.028)";
      g.fillRect(0, y, 256, 1);
    }
    if (kind === "knit") {
      g.strokeStyle = "rgba(0,0,0,0.075)";
      g.lineWidth = 2.2;
      for (let x = 0; x < 256; x += 10) {
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke();
      }
    }
    // Broad, irregular drape rather than a row of equal folds. The old
    // fifteen hard verticals plus four panel seams wrapped a jacket in
    // pinstripes; real seams are geometry at the zipper, pockets and cuffs,
    // while the cloth itself mostly changes tone slowly.
    for (let i = 0; i < 9; i++) {
      const x = rand() * 236;
      const w = 18 + rand() * 34;
      const fold = g.createLinearGradient(x, 0, x + w, 0);
      fold.addColorStop(0, "rgba(0,0,0,0)");
      fold.addColorStop(0.46, `rgba(0,0,0,${0.08 + rand() * 0.1})`);
      fold.addColorStop(0.62, "rgba(255,255,255,0.11)");
      fold.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = fold;
      g.fillRect(x, 0, w, 256);
    }
    for (let i = 0; i < 70; i++) {
      const x = rand() * 256, y = rand() * 256, r = 10 + rand() * 38;
      const wear = g.createRadialGradient(x, y, 1, x, y, r);
      wear.addColorStop(0, rand() < 0.5 ? "rgba(0,0,0,0.045)" : "rgba(255,255,255,0.05)");
      wear.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = wear;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    // Creases that break horizontally, and cloth darkening downward
    g.strokeStyle = "rgba(0,0,0,0.22)";
    for (let i = 0; i < 14; i++) {
      const y = 30 + rand() * 200;
      g.lineWidth = 1 + rand() * 1.6;
      g.beginPath();
      g.moveTo(rand() * 70, y);
      g.quadraticCurveTo(128, y + (rand() - 0.5) * 14, 186 + rand() * 70, y + (rand() - 0.5) * 9);
      g.stroke();
    }
    const drape = g.createLinearGradient(0, 0, 0, 256);
    drape.addColorStop(0, "rgba(255,255,255,0.08)");
    drape.addColorStop(0.55, "rgba(0,0,0,0)");
    drape.addColorStop(1, "rgba(0,0,0,0.34)");
    g.fillStyle = drape;
    g.fillRect(0, 0, 256, 256);
  }
  speckle(g, rand, 256, 256, 500, 0.06, 1.6);
  const tex = toTexture(c);
  clothCache.set(kind, tex);
  return tex;
}

/** Character atlas: jacket cloth, denim, hair and skin in
 * quadrants of one canvas, so a skinned or VAT person is one material
 * and one draw call with painted detail intact. Compact devices get
 * 256² (128² a quadrant); desktop 512². The quadrant layout is the
 * contract characterModel.ts shades against: jacket top-left, denim
 * top-right, hair bottom-left, skin bottom-right. */
let characterAtlasTex: THREE.CanvasTexture | null = null;
export function characterAtlasTexture(): THREE.CanvasTexture {
  if (characterAtlasTex) return characterAtlasTex;
  const [c, g] = canvas(512, 512);
  const draw = (tex: THREE.CanvasTexture, x: number, y: number) => {
    g.drawImage(tex.image as HTMLCanvasElement, x, y, 256, 256);
  };
  draw(clothingTexture("jacket"), 0, 0);
  draw(clothingTexture("denim"), 256, 0);
  draw(clothingTexture("hair"), 0, 256);
  draw(skinTexture(), 256, 256);
  const tex = toTexture(c, false);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  characterAtlasTex = tex;
  return tex;
}

/** Fur, near white so the coat colour tints it: thousands of short
 * strokes running one way, a paler undercoat showing through, and for
 * tabbies the soft bands a bodega cat is actually wearing. Flat colour
 * on a sphere is a plush toy; strokes with a direction read as an animal. */
const furCache = new Map<string, THREE.CanvasTexture>();
export function furTexture(tabby = false): THREE.CanvasTexture {
  const key = tabby ? "tabby" : "plain";
  const hit = furCache.get(key);
  if (hit) return hit;
  const [c, g] = canvas(256, 256);
  const rand = rng(tabby ? 8811 : 5513);
  g.fillStyle = "#f4f1ec"; g.fillRect(0, 0, 256, 256);
  if (tabby) for (let i = 0; i < 9; i++) {
    const x = i * 30 + rand() * 10;
    const band = g.createLinearGradient(x, 0, x + 18, 0);
    band.addColorStop(0, "rgba(40,30,22,0)"); band.addColorStop(0.5, "rgba(40,30,22,0.34)");
    band.addColorStop(1, "rgba(40,30,22,0)"); g.fillStyle = band; g.fillRect(x, 0, 18, 256);
  }
  for (let i = 0; i < 2600; i++) {
    const x = rand() * 256, y = rand() * 256, l = 5 + rand() * 11;
    g.strokeStyle = rand() < 0.42 ? `rgba(255,252,246,${0.12 + rand() * 0.25})` : `rgba(34,26,20,${0.07 + rand() * 0.16})`;
    g.lineWidth = 0.7 + rand() * 0.8;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rand() - 0.5) * 4, y + l); g.stroke();
  }
  const tex = toTexture(c); furCache.set(key, tex); return tex;
}

/** Fine, neutral metallic flakes. The clearcoat supplies the reflections. */
let paintTex: THREE.CanvasTexture | null = null;
export function carPaintTexture(): THREE.CanvasTexture {
  if (paintTex) return paintTex;
  const [c, g] = canvas(256, 256);
  const rand = rng(4242);
  g.fillStyle = "#f5f5f5";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = rand() < 0.5 ? "rgba(255,255,255,0.35)" : "rgba(160,160,160,0.10)";
    g.fillRect(rand() * 256, rand() * 256, 1, 1);
  }
  paintTex = toTexture(c);
  return paintTex;
}

/** Car glass with a cabin behind it: headrests, a dash, a wheel, and the
 * sky sliding across the top — not a black capsule. */
let glassTex: THREE.CanvasTexture | null = null;
export function carGlassTexture(): THREE.CanvasTexture {
  if (glassTex) return glassTex;
  const [c, g] = canvas(512, 192);
  const rand = rng(9911);
  const sky = g.createLinearGradient(0, 0, 0, 192);
  sky.addColorStop(0, "#5d748e");
  sky.addColorStop(0.4, "#2a3648");
  sky.addColorStop(1, "#141a24");
  g.fillStyle = sky;
  g.fillRect(0, 0, 512, 192);
  // Cabin: dash, wheel, seats and headrests in silhouette
  g.fillStyle = "#0d1016";
  g.fillRect(0, 138, 512, 54);
  for (const x of [86, 196, 318, 424]) {
    g.fillStyle = "#171d29";
    g.beginPath(); g.roundRect(x - 27, 92, 54, 78, 15); g.fill();
    g.fillStyle = "#1f2735";
    g.beginPath(); g.roundRect(x - 19, 58, 38, 38, 11); g.fill();
    g.strokeStyle = "rgba(190,205,225,0.28)";
    g.lineWidth = 2;
    g.beginPath(); g.roundRect(x - 19, 58, 38, 38, 11); g.stroke();
  }
  g.strokeStyle = "#05070b";
  g.lineWidth = 9;
  g.beginPath(); g.ellipse(452, 128, 30, 24, -0.25, 0, Math.PI * 2); g.stroke();
  g.fillStyle = "rgba(150,180,215,0.5)";
  g.fillRect(398, 116, 34, 15);
  // Reflected towers and a sheen
  for (let i = 0; i < 26; i++) {
    g.fillStyle = `rgba(210,228,250,${0.05 + rand() * 0.13})`;
    g.fillRect(rand() * 512, rand() * 60, 4 + rand() * 22, 40 + rand() * 90);
  }
  g.fillStyle = "rgba(225,240,255,0.2)";
  g.beginPath();
  g.moveTo(60, 192); g.lineTo(210, 0); g.lineTo(300, 0); g.lineTo(150, 192);
  g.closePath(); g.fill();
  g.fillStyle = "rgba(225,240,255,0.1)";
  g.beginPath();
  g.moveTo(330, 192); g.lineTo(440, 0); g.lineTo(478, 0); g.lineTo(368, 192);
  g.closePath(); g.fill();
  glassTex = toTexture(c);
  return glassTex;
}

/** The street seen through a doorway: sky, the buildings across, a
 * lamp, a tree, sidewalk and curb. Interior shells sit inside solid
 * footprints, so an honest opening would show the building's dark
 * inside; this painted view stands just outside the glass instead, so
 * a restaurant door, a hotel exit and the top of the subway stairs all
 * read as the street waiting there, never a black box.
 *
 * The same street at three hours, because the entrance used to glow
 * with noon at midnight (2026-12-20): Day is the bright painting,
 * Dusk is the blue hour with the windows and lamp coming on, Night is
 * what Live actually looks like after dark — dark sky, lit windows,
 * lit shop glass, the lamp pooling on the sidewalk. One seed, so it
 * is recognizably the same block in every light. */
export type EntranceLight = "day" | "dusk" | "night";

/** Which painted street an entrance shows: Day and Dusk are their own
 * hours; Live follows the real sun — day above 7 degrees, the blue
 * hour down to -3, night below that. */
export function entranceLightMode(
  timeMode: "day" | "dusk" | "live" | "custom",
  liveElevation: number,
): EntranceLight {
  if (timeMode === "day" || timeMode === "dusk") return timeMode;
  return liveElevation > 7 ? "day" : liveElevation > -3 ? "dusk" : "night";
}

const STREET_VIEW_PALETTES: Record<EntranceLight, {
  sky: [string, string, string];
  fronts: string[];
  frontShade: number;
  litRatio: number;
  darkWindow: string;
  shopGlass: string;
  tree: [string, string];
  trunk: string;
  lampGlow: number;
  sidewalk: string;
  curb: string;
  asphalt: string;
  stripe: string;
  cab: string;
}> = {
  day: {
    sky: ["#8fb6d9", "#c8d9e4", "#e8e2d2"],
    fronts: ["#8a5a44", "#a89880", "#6e4a3a", "#97a3ad"],
    frontShade: 1, litRatio: 0.3, darkWindow: "#33424f",
    shopGlass: "#b9d2de", tree: ["#3d6b45", "#2f5a3a"], trunk: "#4a3a2c",
    lampGlow: 0, sidewalk: "#b8b4aa", curb: "#8d8a82",
    asphalt: "#3c4046", stripe: "rgba(240,240,235,0.85)", cab: "#e8a812",
  },
  dusk: {
    sky: ["#2e3a68", "#7a5a72", "#d98a5c"],
    fronts: ["#5d4038", "#6e6258", "#4c342c", "#5c6672"],
    frontShade: 0.82, litRatio: 0.62, darkWindow: "#232c3d",
    shopGlass: "#e8b96a", tree: ["#274433", "#1d3527"], trunk: "#33281e",
    lampGlow: 0.55, sidewalk: "#7b766c", curb: "#5f5b54",
    asphalt: "#2b2e36", stripe: "rgba(225,220,205,0.6)", cab: "#c98f1a",
  },
  night: {
    sky: ["#0b1224", "#16233d", "#24334f"],
    fronts: ["#3a2f33", "#454049", "#32282c", "#39424e"],
    frontShade: 0.7, litRatio: 0.55, darkWindow: "#141c2a",
    shopGlass: "#d9a84e", tree: ["#16281e", "#101f16"], trunk: "#241b14",
    lampGlow: 1, sidewalk: "#4c5058", curb: "#3a3e45",
    asphalt: "#1b1e25", stripe: "rgba(200,200,195,0.4)", cab: "#a87c1e",
  },
};

const streetViewTex = new Map<EntranceLight, THREE.CanvasTexture>();
export function streetViewTexture(light: EntranceLight = "day"): THREE.CanvasTexture {
  const cached = streetViewTex.get(light);
  if (cached) return cached;
  const pal = STREET_VIEW_PALETTES[light];
  // Painted from the city's own materials, not flat shapes. The old
  // backdrop was rectangles with a window grid, a green blob and a
  // yellow box, and it showed: the subway tile around it and the wine
  // store in front of it both looked more real than the street. Now the
  // buildings across are the same brick, limestone and storefront
  // canvases the streamed city wears (already cached, so this costs a
  // composite, not new textures), the ground is the real sidewalk and
  // asphalt laid in perspective, and the cab, tree and lamp are drawn
  // at the detail the doorway shows them.
  const W = 1024, H = 1024;
  const [c, g] = canvas(W, H);
  const rand = rng(4711);
  const mode: LightMode = light === "day" ? "day" : "dusk";
  const sky = g.createLinearGradient(0, 0, 0, 660);
  sky.addColorStop(0, pal.sky[0]); sky.addColorStop(0.65, pal.sky[1]); sky.addColorStop(1, pal.sky[2]);
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  if (light === "night") {
    g.fillStyle = "rgba(230,238,255,0.7)";
    for (let i = 0; i < 70; i++) g.fillRect(rand() * W, rand() * 220, 2, 2);
  }
  const img = (t: THREE.Texture | null | undefined) => t?.image as HTMLCanvasElement | undefined;
  const tile = (src: HTMLCanvasElement | undefined, x: number, y: number, w: number, h: number, tw: number) => {
    if (!src) return;
    const th = tw * (src.height / Math.max(1, src.width));
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    for (let yy = y + h - th; yy > y - th; yy -= th)
      for (let xx = x; xx < x + w; xx += tw) g.drawImage(src, xx, yy, tw, th);
    g.restore();
  };
  const wash = (x: number, y: number, w: number, h: number, color: string) => {
    g.fillStyle = color; g.fillRect(x, y, w, h);
  };
  const hourWash = light === "day" ? "rgba(255,244,220,0.05)"
    : light === "dusk" ? "rgba(38,34,72,0.42)" : "rgba(8,12,30,0.62)";
  // Towers behind the block, eaten by haze
  for (const [x, top, w, id] of [[60, 40, 190, "glass-silver"], [430, 8, 220, "deco"], [790, 70, 180, "glass-dark"]] as [number, number, number, string][]) {
    tile(img(facadeMaterial(id, mode).map), x, top, w, 640 - top, w);
    wash(x, top, w, 640 - top, light === "day" ? "rgba(188,205,220,0.58)" : light === "dusk" ? "rgba(70,62,96,0.62)" : "rgba(16,22,44,0.72)");
    const em = img(facadeMaterial(id, mode).emissiveMap);
    if (em && light !== "day") { g.globalCompositeOperation = "lighter"; g.globalAlpha = 0.7; tile(em, x, top, w, 640 - top, w); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; }
  }
  // The far side of the street
  const fronts: [number, number, number, string, string][] = [
    [-30, 210, 290, "brick-brown", "deli"],
    [250, 120, 270, "limestone", "lobby"],
    [510, 250, 260, "brick-red", "restaurant"],
    [760, 160, 300, "brick-buff", "retail"],
  ];
  const base = 648, shopTop = 528;
  fronts.forEach(([x, top, w, facade, shop], fi) => {
    const mat = facadeMaterial(facade, mode);
    tile(img(mat.map), x, top, w, shopTop - top, w * 1.15);
    wash(x, top, w, shopTop - top, hourWash);
    // Sun side and shade side, so a front is a volume, not wallpaper
    const side = g.createLinearGradient(x, 0, x + w, 0);
    side.addColorStop(0, "rgba(20,16,14,0.34)"); side.addColorStop(0.14, "rgba(0,0,0,0)");
    side.addColorStop(0.82, "rgba(0,0,0,0)"); side.addColorStop(1, light === "day" ? "rgba(255,240,210,0.14)" : "rgba(0,0,0,0.2)");
    g.fillStyle = side; g.fillRect(x, top, w, shopTop - top);
    const em = img(mat.emissiveMap);
    if (em && light !== "day") { g.globalCompositeOperation = "lighter"; tile(em, x, top, w, shopTop - top, w * 1.15); g.globalCompositeOperation = "source-over"; }
    // Cornice, parapet shadow, a water tower on one roof
    g.fillStyle = light === "day" ? "rgba(52,44,38,0.92)" : "rgba(18,16,24,0.95)";
    g.fillRect(x - 6, top - 14, w + 12, 16);
    g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(x, top + 2, w, 14);
    g.fillStyle = "rgba(255,248,235,0.28)"; g.fillRect(x - 6, top - 14, w + 12, 4);
    if (fi === 2) {
      g.strokeStyle = "rgba(40,30,24,0.9)"; g.lineWidth = 5;
      for (const lx of [x + 70, x + 105, x + 150, x + 185]) { g.beginPath(); g.moveTo(lx, top - 12); g.lineTo(x + 128 + (lx - x - 128) * 0.55, top - 78); g.stroke(); }
      g.fillStyle = light === "day" ? "#6e5138" : "#2c2320";
      g.beginPath(); g.ellipse(x + 128, top - 82, 52, 14, 0, 0, Math.PI * 2); g.fill();
      g.fillRect(x + 76, top - 158, 104, 78);
      g.beginPath(); g.moveTo(x + 70, top - 158); g.lineTo(x + 128, top - 196); g.lineTo(x + 186, top - 158); g.closePath(); g.fill();
      g.strokeStyle = "rgba(30,22,16,0.55)"; g.lineWidth = 3;
      for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(x + 76, top - 150 + i * 17); g.lineTo(x + 180, top - 150 + i * 17); g.stroke(); }
    }
    // A fire escape on the brick fronts
    if (fi === 0 || fi === 3) {
      const fx = x + w * 0.3, fw = w * 0.42;
      g.strokeStyle = "rgba(22,22,26,0.88)"; g.lineWidth = 4;
      for (let y = top + 92; y < shopTop - 30; y += 88) {
        g.fillStyle = "rgba(22,22,26,0.9)"; g.fillRect(fx - 8, y, fw + 16, 7);
        g.lineWidth = 3;
        for (let bx = fx - 6; bx < fx + fw + 8; bx += 13) { g.beginPath(); g.moveTo(bx, y - 34); g.lineTo(bx, y); g.stroke(); }
        g.beginPath(); g.moveTo(fx - 8, y - 34); g.lineTo(fx + fw + 8, y - 34); g.stroke();
        g.lineWidth = 5;
        g.beginPath(); g.moveTo(fx + 12, y); g.lineTo(fx + fw - 20, y + 82); g.stroke();
        g.lineWidth = 2.5;
        for (let st = 1; st < 7; st++) {
          const t = st / 7, sx = fx + 12 + (fw - 32) * t, sy = y + 82 * t;
          g.beginPath(); g.moveTo(sx - 12, sy); g.lineTo(sx + 12, sy); g.stroke();
        }
      }
    }
    // Shopfronts at the far sidewalk
    const sm = storefrontMaterial(shop, mode);
    tile(img(sm.map), x, shopTop, w, base - shopTop, w * 1.5);
    wash(x, shopTop, w, base - shopTop, light === "day" ? "rgba(30,26,22,0.12)" : "rgba(10,10,22,0.3)");
    const sem = img(sm.emissiveMap);
    if (sem && light !== "day") { g.globalCompositeOperation = "lighter"; tile(sem, x, shopTop, w, base - shopTop, w * 1.5); g.globalCompositeOperation = "source-over"; }
    g.fillStyle = "rgba(0,0,0,0.4)"; g.fillRect(x + w - 5, top, 7, base - top);
  });
  // Ground in perspective: the real textures, strip by strip, each
  // strip wider and taller as it comes toward the doorway
  const ground = (src: HTMLCanvasElement | undefined, y0: number, y1: number, spread: number, tint: string) => {
    if (!src) { wash(0, y0, W, y1 - y0, tint); return; }
    const strips = 26;
    for (let i = 0; i < strips; i++) {
      const t = i / strips, t2 = (i + 1) / strips;
      const y = y0 + (y1 - y0) * Math.pow(t, 1.6);
      const yNext = y0 + (y1 - y0) * Math.pow(t2, 1.6);
      const w = W * (1 + spread * t);
      g.drawImage(src, 0, (i % 8) * (src.height / 8), src.width, src.height / 8,
        (W - w) / 2, y, w, Math.max(2, yNext - y + 1));
    }
    wash(0, y0, W, y1 - y0, tint);
  };
  const groundTint = light === "day" ? "rgba(255,242,218,0.06)"
    : light === "dusk" ? "rgba(30,28,62,0.46)" : "rgba(6,9,24,0.66)";
  const walkTex = img(sidewalkTexture());
  ground(walkTex, base, 716, 0.25, groundTint);
  g.fillStyle = pal.curb; g.fillRect(0, 712, W, 10);
  ground(img(asphaltTexture()), 720, 908, 0.8, groundTint);
  // Worn lane paint and a crosswalk coming at the viewer
  g.fillStyle = pal.stripe;
  for (let x = -40; x < W + 60; x += 150) {
    g.save(); g.translate(x, 806); g.transform(1, 0, (x - W / 2) / W * 0.5, 1, 0, 0);
    g.globalAlpha = 0.75; g.fillRect(0, 0, 86, 9); g.restore();
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 6; i++) {
    const x = 40 + i * 172;
    g.fillStyle = pal.stripe; g.globalAlpha = 0.55;
    g.beginPath();
    g.moveTo(x, 908); g.lineTo(x + 96, 908);
    g.lineTo(x + 96 + (x - W / 2) * 0.12, 856); g.lineTo(x + (x - W / 2) * 0.12, 856);
    g.closePath(); g.fill();
  }
  g.globalAlpha = 1;
  g.fillStyle = pal.curb; g.fillRect(0, 904, W, 16);
  ground(walkTex, 918, H, 0.7, groundTint);
  // The building's own shadow across the street by day; lamp pools after
  if (light === "day") {
    g.fillStyle = "rgba(34,40,58,0.3)";
    g.beginPath(); g.moveTo(0, 648); g.lineTo(560, 648); g.lineTo(300, 1024); g.lineTo(0, 1024); g.closePath(); g.fill();
    g.fillStyle = "rgba(34,40,58,0.16)";
    g.beginPath(); g.moveTo(560, 648); g.lineTo(700, 648); g.lineTo(470, 1024); g.lineTo(300, 1024); g.closePath(); g.fill();
  }
  // A cab at the far curb, drawn as a car: haunches, glasshouse,
  // checker, wheels with hubs, contact shadow
  {
    const cx = 585, cy = 742, s = 1;
    g.fillStyle = "rgba(8,8,12,0.5)";
    g.beginPath(); g.ellipse(cx + 165 * s, cy + 66 * s, 205 * s, 20 * s, 0, 0, Math.PI * 2); g.fill();
    const paint = g.createLinearGradient(0, cy - 60, 0, cy + 64);
    paint.addColorStop(0, light === "day" ? "#f6c53a" : pal.cab);
    paint.addColorStop(0.55, pal.cab); paint.addColorStop(1, light === "day" ? "#a8740c" : "#5e4a14");
    g.fillStyle = paint;
    g.beginPath();
    g.moveTo(cx, cy + 48);
    g.quadraticCurveTo(cx - 8, cy + 6, cx + 26, cy - 2);
    g.quadraticCurveTo(cx + 90, cy - 14, cx + 128, cy - 16);
    g.quadraticCurveTo(cx + 158, cy - 62, cx + 205, cy - 68);
    g.lineTo(cx + 278, cy - 68);
    g.quadraticCurveTo(cx + 330, cy - 64, cx + 356, cy - 18);
    g.quadraticCurveTo(cx + 372, cy - 10, cx + 374, cy + 14);
    g.quadraticCurveTo(cx + 376, cy + 46, cx + 356, cy + 52);
    g.lineTo(cx + 330, cy + 56); g.arc(cx + 292, cy + 56, 40, 0, Math.PI, true);
    g.lineTo(cx + 112, cy + 56); g.arc(cx + 74, cy + 56, 40, 0, Math.PI, true);
    g.closePath(); g.fill();
    // Glasshouse with pillars and a cabin in it
    g.fillStyle = light === "day" ? "#2a3a4c" : "#182233";
    g.beginPath();
    g.moveTo(cx + 142, cy - 18); g.quadraticCurveTo(cx + 168, cy - 58, cx + 208, cy - 62);
    g.lineTo(cx + 272, cy - 62); g.quadraticCurveTo(cx + 316, cy - 58, cx + 340, cy - 18);
    g.closePath(); g.fill();
    g.fillStyle = "rgba(205,228,250,0.4)";
    g.beginPath(); g.moveTo(cx + 180, cy - 18); g.lineTo(cx + 232, cy - 62); g.lineTo(cx + 268, cy - 62); g.lineTo(cx + 218, cy - 18); g.closePath(); g.fill();
    g.fillStyle = "rgba(10,13,20,0.85)";
    for (const hx of [cx + 196, cx + 262]) { g.beginPath(); g.roundRect(hx, cy - 44, 30, 28, 8); g.fill(); }
    g.fillStyle = pal.cab;
    g.fillRect(cx + 232, cy - 64, 12, 48); g.fillRect(cx + 306, cy - 58, 9, 42);
    // Roof sign, checker, seams, handles, lights, bumpers
    g.fillStyle = "#1c1e23"; g.fillRect(cx + 218, cy - 78, 58, 10);
    g.fillStyle = light === "day" ? "#f2ead2" : "#ffe2a0"; g.fillRect(cx + 210, cy - 98, 74, 22);
    g.fillStyle = "#1c1e23"; g.font = "800 15px system-ui, sans-serif"; g.textAlign = "center";
    g.fillText("TAXI", cx + 247, cy - 82);
    for (let i = 0; i < 22; i++) {
      g.fillStyle = i % 2 ? "#17181c" : "rgba(245,245,240,0.92)";
      g.fillRect(cx + 22 + i * 15.5, cy + 22, 15.5, 11);
      g.fillStyle = i % 2 ? "rgba(245,245,240,0.92)" : "#17181c";
      g.fillRect(cx + 22 + i * 15.5, cy + 33, 15.5, 11);
    }
    g.strokeStyle = "rgba(60,42,8,0.65)"; g.lineWidth = 3;
    for (const dx of [cx + 140, cx + 238, cx + 330]) { g.beginPath(); g.moveTo(dx, cy - 14); g.lineTo(dx - 4, cy + 54); g.stroke(); }
    g.fillStyle = "rgba(40,30,10,0.8)";
    for (const dx of [cx + 205, cx + 300]) g.fillRect(dx, cy + 2, 26, 6);
    g.fillStyle = "#17181c"; g.beginPath(); g.arc(cx + 190, cy + 8, 17, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#f4e8c8"; g.font = "800 11px system-ui, sans-serif"; g.fillText("NYC", cx + 190, cy + 12);
    g.fillStyle = light === "day" ? "#e8eef4" : "#ffe9b0";
    g.beginPath(); g.ellipse(cx + 368, cy + 8, 12, 8, 0.2, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#c42a24"; g.fillRect(cx + 2, cy + 4, 10, 16);
    g.fillStyle = "#22242a"; g.fillRect(cx - 4, cy + 40, 30, 15); g.fillRect(cx + 348, cy + 40, 32, 15);
    for (const wx of [cx + 74, cx + 292]) {
      g.fillStyle = "#101114"; g.beginPath(); g.arc(wx, cy + 56, 37, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#3c4046"; g.beginPath(); g.arc(wx, cy + 56, 23, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#c7ccd3"; g.lineWidth = 6;
      for (let k = 0; k < 5; k++) {
        const a = k / 5 * Math.PI * 2 + 0.4;
        g.beginPath(); g.moveTo(wx, cy + 56); g.lineTo(wx + Math.cos(a) * 20, cy + 56 + Math.sin(a) * 20); g.stroke();
      }
      g.fillStyle = "#22242a"; g.beginPath(); g.arc(wx, cy + 56, 7, 0, Math.PI * 2); g.fill();
    }
    if (pal.lampGlow > 0) {
      const beam = g.createRadialGradient(cx + 380, cy + 10, 4, cx + 380, cy + 10, 150);
      beam.addColorStop(0, `rgba(255,226,160,${0.55 * pal.lampGlow})`); beam.addColorStop(1, "rgba(255,226,160,0)");
      g.fillStyle = beam; g.beginPath(); g.arc(cx + 380, cy + 10, 150, 0, Math.PI * 2); g.fill();
    }
  }
  // A street tree in the near ground: trunk, limbs, and a canopy of
  // small clusters with sky through it, never one green blob
  {
    const tx = 878, groundY = 966;
    g.fillStyle = "rgba(10,10,12,0.35)";
    g.beginPath(); g.ellipse(tx - 60, groundY + 8, 150, 18, -0.08, 0, Math.PI * 2); g.fill();
    g.strokeStyle = pal.trunk; g.lineCap = "round";
    g.lineWidth = 22; g.beginPath(); g.moveTo(tx, groundY); g.quadraticCurveTo(tx - 8, 800, tx + 4, 690); g.stroke();
    const limbs: [number, number, number][] = [[-130, 540, 11], [-70, 470, 10], [30, 440, 10], [110, 500, 9], [150, 580, 8], [-170, 620, 8]];
    for (const [dx, ly, lw] of limbs) {
      g.lineWidth = lw;
      g.beginPath(); g.moveTo(tx + 4, 700);
      g.quadraticCurveTo(tx + dx * 0.4, (700 + ly) / 2, tx + dx, ly); g.stroke();
      g.lineWidth = Math.max(3, lw * 0.45);
      g.beginPath(); g.moveTo(tx + dx, ly); g.lineTo(tx + dx * 1.35, ly - 60); g.stroke();
      g.beginPath(); g.moveTo(tx + dx, ly); g.lineTo(tx + dx * 0.8, ly - 84); g.stroke();
    }
    for (let i = 0; i < 520; i++) {
      const a = rand() * Math.PI * 2, r = Math.pow(rand(), 0.55);
      const x = tx + Math.cos(a) * r * 235, y = 545 + Math.sin(a) * r * 165 - r * 20;
      const lit = (x - tx) / 235 * 0.5 - (y - 545) / 165 * 0.5;
      g.fillStyle = lit > 0.25 && light === "day" ? "rgba(96,138,78,0.92)"
        : rand() < 0.5 ? pal.tree[0] : pal.tree[1];
      g.globalAlpha = 0.72 + rand() * 0.28;
      g.beginPath();
      g.ellipse(x, y, 9 + rand() * 20, 6 + rand() * 13, rand() * 3, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    // Tree pit and guard
    g.fillStyle = light === "day" ? "#4c3d2e" : "#241c16"; g.fillRect(tx - 62, groundY - 6, 124, 20);
    g.strokeStyle = "#22262c"; g.lineWidth = 4;
    for (let x = tx - 60; x <= tx + 60; x += 20) { g.beginPath(); g.moveTo(x, groundY + 10); g.lineTo(x, groundY - 42); g.stroke(); }
    g.beginPath(); g.moveTo(tx - 62, groundY - 42); g.lineTo(tx + 62, groundY - 42); g.stroke();
  }
  // The lamp, cobra head and all
  {
    const lx = 118;
    g.strokeStyle = "#262b32"; g.lineCap = "round"; g.lineWidth = 11;
    g.beginPath(); g.moveTo(lx, 978); g.lineTo(lx, 470); g.stroke();
    g.lineWidth = 8;
    g.beginPath(); g.moveTo(lx, 478); g.quadraticCurveTo(lx + 30, 420, lx + 128, 408); g.stroke();
    g.fillStyle = "#1d2127"; g.fillRect(lx - 16, 930, 32, 50);
    g.beginPath(); g.ellipse(lx + 148, 410, 34, 12, 0, 0, Math.PI * 2); g.fill();
    if (pal.lampGlow > 0) {
      const halo = g.createRadialGradient(lx + 148, 420, 4, lx + 148, 420, 210);
      halo.addColorStop(0, `rgba(255,220,150,${0.8 * pal.lampGlow})`); halo.addColorStop(1, "rgba(255,220,150,0)");
      g.fillStyle = halo; g.beginPath(); g.arc(lx + 148, 420, 210, 0, Math.PI * 2); g.fill();
      const pool = g.createRadialGradient(lx + 170, 900, 8, lx + 170, 900, 260);
      pool.addColorStop(0, `rgba(255,214,140,${0.34 * pal.lampGlow})`); pool.addColorStop(1, "rgba(255,214,140,0)");
      g.fillStyle = pool; g.beginPath(); g.ellipse(lx + 170, 900, 260, 90, 0, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = light === "day" ? "#d8dde2" : "#ffe9b0";
    g.beginPath(); g.ellipse(lx + 148, 418, 24, 7, 0, 0, Math.PI * 2); g.fill();
  }
  // Air between the doorway and the far side, and the doorway's own
  // shade at the edges: a glimpse, not a mural
  const haze = g.createLinearGradient(0, 0, 0, H);
  haze.addColorStop(0, light === "day" ? "rgba(196,212,226,0.16)" : "rgba(20,24,48,0.12)");
  haze.addColorStop(0.62, "rgba(0,0,0,0)");
  haze.addColorStop(1, "rgba(0,0,0,0.1)");
  g.fillStyle = haze; g.fillRect(0, 0, W, H);
  const vig = g.createRadialGradient(W / 2, H * 0.52, H * 0.32, W / 2, H * 0.52, H * 0.78);
  vig.addColorStop(0, "rgba(0,0,0,0)"); vig.addColorStop(1, "rgba(6,6,10,0.34)");
  g.fillStyle = vig; g.fillRect(0, 0, W, H);
  const tex = toTexture(c, false);
  streetViewTex.set(light, tex);
  return tex;
}


/** White subway tile, a century of it: bevelled courses, grout, grime
 * rising from the floor and the odd replaced tile that never matched. */
let tileTex: THREE.CanvasTexture | null = null;
export function subwayTileTexture(): THREE.CanvasTexture {
  if (tileTex) return tileTex;
  const [c, g] = canvas(512, 512);
  const rand = rng(1904);
  g.fillStyle = "#5c5a52";
  g.fillRect(0, 0, 512, 512);
  const tw = 64, th = 32;
  for (let row = 0; row < 512 / th; row++) {
    const off = row % 2 ? -tw / 2 : 0;
    for (let x = off; x < 512; x += tw) {
      const tone = 0.88 + rand() * 0.14;
      const replaced = rand() < 0.035;
      g.fillStyle = replaced ? "#cfd4d2" : shade("#e6e1d2", tone);
      g.fillRect(x + 2, row * th + 2, tw - 4, th - 4);
      g.fillStyle = "rgba(255,255,255,0.5)";
      g.fillRect(x + 3, row * th + 3, tw - 6, 3);
      g.fillStyle = "rgba(60,56,48,0.3)";
      g.fillRect(x + 3, row * th + th - 6, tw - 6, 3);
      if (rand() < 0.12) {
        g.fillStyle = `rgba(90,78,60,${0.1 + rand() * 0.2})`;
        g.beginPath();
        g.ellipse(x + rand() * tw, row * th + rand() * th, 4 + rand() * 13, 2 + rand() * 6, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  for (let i = 0; i < 60; i++) {
    const x = rand() * 512;
    const grad = g.createLinearGradient(0, 300, 0, 512);
    grad.addColorStop(0, "rgba(52,46,38,0)");
    grad.addColorStop(1, `rgba(52,46,38,${0.12 + rand() * 0.25})`);
    g.fillStyle = grad;
    g.fillRect(x, 300, 3 + rand() * 12, 212);
  }
  tileTex = toTexture(c);
  return tileTex;
}

/** The station's own name in mosaic, the way the IRT signed it in 1904. */
export function mosaicTexture(name: string, color: string): THREE.CanvasTexture {
  const [c, g] = canvas(1024, 192);
  const rand = rng(name.length * 131 + 7);
  g.fillStyle = "#e8e2d0";
  g.fillRect(0, 0, 1024, 192);
  g.fillStyle = color;
  g.fillRect(0, 0, 1024, 26);
  g.fillRect(0, 166, 1024, 26);
  g.fillStyle = "#c9a45c";
  g.fillRect(0, 30, 1024, 5);
  g.fillRect(0, 157, 1024, 5);
  for (let x = 16; x < 1024; x += 42) {
    g.fillStyle = "#e8e2d0";
    g.beginPath();
    g.moveTo(x, 4); g.lineTo(x + 11, 13); g.lineTo(x, 22); g.lineTo(x - 11, 13);
    g.closePath(); g.fill();
    g.beginPath();
    g.moveTo(x, 170); g.lineTo(x + 11, 179); g.lineTo(x, 188); g.lineTo(x - 11, 179);
    g.closePath(); g.fill();
  }
  const label = name.toUpperCase();
  let size = 92;
  g.font = `700 ${size}px Georgia, 'Times New Roman', serif`;
  while (g.measureText(label).width > 900 && size > 30) {
    size -= 5;
    g.font = `700 ${size}px Georgia, 'Times New Roman', serif`;
  }
  g.fillStyle = "#1d2f4d";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(label, 512, 99, 920);
  // Tesserae: the grid of little stones everything is made of
  g.strokeStyle = "rgba(70,64,54,0.35)";
  g.lineWidth = 1;
  for (let x = 0; x <= 1024; x += 9) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 192); g.stroke(); }
  for (let y = 0; y <= 192; y += 9) { g.beginPath(); g.moveTo(0, y); g.lineTo(1024, y); g.stroke(); }
  for (let i = 0; i < 500; i++) {
    g.fillStyle = rand() < 0.5 ? "rgba(255,255,255,0.14)" : "rgba(40,36,30,0.12)";
    g.fillRect(Math.floor(rand() * 114) * 9, Math.floor(rand() * 21) * 9, 9, 9);
  }
  const tex = toTexture(c, false);
  tex.userData.owned = true; // one station's name, freed with that station
  return tex;
}

/** Platform concrete: slabs, gum, wear, and the dark line where the
 * cleaners' hose reaches. */
let floorTex: THREE.CanvasTexture | null = null;
export function stationFloorTexture(): THREE.CanvasTexture {
  if (floorTex) return floorTex;
  const [c, g] = canvas(512, 512);
  const rand = rng(7241);
  g.fillStyle = "#77736a";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(${rand() < 0.5 ? "52,50,46" : "150,146,136"},${0.08 + rand() * 0.16})`;
    g.beginPath();
    g.ellipse(rand() * 512, rand() * 512, 14 + rand() * 70, 8 + rand() * 40, rand() * 3, 0, Math.PI * 2);
    g.fill();
  }
  speckle(g, rand, 512, 512, 4200, 0.16, 2.2);
  for (let i = 0; i < 240; i++) {
    g.fillStyle = `rgba(30,28,26,${0.35 + rand() * 0.4})`;
    g.beginPath(); g.arc(rand() * 512, rand() * 512, 1.6 + rand() * 2.4, 0, Math.PI * 2); g.fill();
  }
  g.strokeStyle = "rgba(40,38,34,0.75)";
  g.lineWidth = 4;
  for (let n = 0; n <= 512; n += 128) {
    g.beginPath(); g.moveTo(n, 0); g.lineTo(n, 512); g.stroke();
    g.beginPath(); g.moveTo(0, n); g.lineTo(512, n); g.stroke();
  }
  floorTex = toTexture(c);
  return floorTex;
}


let stairTex: THREE.CanvasTexture | null = null;
/** One subway tread, after the player's reference photograph: matte
 * charcoal stone/concrete, fine aggregate, damp scuffs and gum, a narrow
 * worn anti-slip strip at the front edge only, and shadow at the back.
 * The canvas top is the front/nosing edge; game.ts orients each flight's
 * UVs to match. No diamond plate and no polished metal lanes. */
export function stairTreadTexture(): THREE.CanvasTexture {
  if (stairTex) return stairTex;
  const [c, g] = canvas(512, 128);
  const rand = rng(9182);
  g.fillStyle = "#4a4c4e"; g.fillRect(0, 0, 512, 128);
  // Broad mineral variation and damp patches, kept low-contrast so the
  // material stays stone under station light rather than blue steel.
  for (let i = 0; i < 86; i++) {
    g.fillStyle = `rgba(${rand() < 0.58 ? "31,32,34" : "96,97,94"},${0.06 + rand() * 0.13})`;
    g.beginPath();
    g.ellipse(rand() * 512, 12 + rand() * 104, 14 + rand() * 72, 5 + rand() * 18, (rand() - 0.5) * 0.18, 0, Math.PI * 2);
    g.fill();
  }
  // Foot traffic lightens the stone a little; it does not polish it bright.
  for (const x of [128, 384]) {
    const grad = g.createRadialGradient(x, 68, 8, x, 68, 112);
    grad.addColorStop(0, "rgba(154,153,146,0.13)");
    grad.addColorStop(1, "rgba(154,153,146,0)");
    g.fillStyle = grad; g.fillRect(x - 122, 8, 244, 114);
  }
  // Exposed aggregate: thousands of tiny pale, tan and near-black grains.
  for (let i = 0; i < 5200; i++) {
    const r = rand();
    g.fillStyle = r < 0.42 ? `rgba(24,25,27,${0.18 + rand() * 0.34})`
      : r < 0.82 ? `rgba(166,164,156,${0.12 + rand() * 0.28})`
        : `rgba(132,112,88,${0.1 + rand() * 0.22})`;
    g.fillRect(rand() * 512, 9 + rand() * 112, 0.8 + rand() * 1.8, 0.8 + rand() * 1.5);
  }
  // Slab joints, shoe scuffs and gum.
  g.fillStyle = "rgba(25,26,28,0.52)";
  for (const x of [0, 170, 341, 510]) g.fillRect(x, 10, 2, 110);
  g.lineCap = "round";
  for (let i = 0; i < 74; i++) {
    const x = rand() * 512, y = 18 + rand() * 94, len = 8 + rand() * 42;
    g.strokeStyle = rand() < 0.72 ? `rgba(25,25,26,${0.12 + rand() * 0.24})` : `rgba(170,168,160,${0.08 + rand() * 0.12})`;
    g.lineWidth = 1 + rand() * 2.2;
    g.beginPath(); g.moveTo(x, y);
    g.quadraticCurveTo(x + len * 0.5, y + (rand() - 0.5) * 9, x + len, y + (rand() - 0.5) * 5);
    g.stroke();
  }
  for (let i = 0; i < 42; i++) {
    g.fillStyle = `rgba(22,21,20,${0.34 + rand() * 0.42})`;
    g.beginPath(); g.arc(rand() * 512, 14 + rand() * 102, 1.4 + rand() * 2.5, 0, Math.PI * 2); g.fill();
  }
  // Narrow worn anti-slip nosing at the actual front edge. Grooves and
  // chips keep it from reading as a clean chrome bar.
  g.fillStyle = "#8d8f8c"; g.fillRect(0, 0, 512, 10);
  g.fillStyle = "rgba(196,196,188,0.55)"; g.fillRect(0, 1, 512, 2);
  g.fillStyle = "rgba(42,43,44,0.72)";
  for (let x = 3; x < 512; x += 9) g.fillRect(x, 2, 2, 7);
  for (let i = 0; i < 130; i++) {
    g.fillStyle = `rgba(54,55,56,${0.3 + rand() * 0.5})`;
    g.fillRect(rand() * 512, rand() * 9, 2 + rand() * 10, 1.5 + rand() * 3);
  }
  g.fillStyle = "rgba(20,21,22,0.78)"; g.fillRect(0, 10, 512, 3);
  // The next riser shadows the back of the tread.
  const back = g.createLinearGradient(0, 104, 0, 128);
  back.addColorStop(0, "rgba(18,19,20,0)");
  back.addColorStop(1, "rgba(18,19,20,0.62)");
  g.fillStyle = back; g.fillRect(0, 104, 512, 24);
  stairTex = toTexture(c);
  return stairTex;
}

const posterCache = new Map<number, THREE.CanvasTexture>();
/** Station advertising frames: public-service posters in the city's own
 * voice, each one a real poster rather than a coloured rectangle. */
export function adPosterTexture(variant: number): THREE.CanvasTexture {
  const v = ((variant % 6) + 6) % 6;
  const hit = posterCache.get(v);
  if (hit) return hit;
  const [c, g] = canvas(384, 256);
  const posters: [string, string, string, string][] = [
    ["#0d3b66", "#f4d35e", "CONEY ISLAND", "the Cyclone is running"],
    ["#f4f1ea", "#c22e2e", "COURTESY COUNTS", "let them off first"],
    ["#123524", "#e8e2d0", "CENTRAL PARK", "843 acres, no cars"],
    ["#1c1e24", "#ffd166", "READ", "the library is free"],
    ["#6e2230", "#ffe3b3", "BROADWAY", "curtain at eight"],
    ["#0e3a4a", "#cfe6ff", "THE FERRY", "the best quarter in town"],
  ];
  const [bg, ink, title, sub] = posters[v] ?? posters[0] as [string, string, string, string];
  g.fillStyle = bg;
  g.fillRect(0, 0, 384, 256);
  const rand = rng(v * 331 + 17);
  // A drawn skyline / wheel / sun, simple as a screen print
  g.fillStyle = ink;
  g.globalAlpha = 0.92;
  g.beginPath(); g.arc(306, 66, 38, 0, Math.PI * 2); g.fill();
  g.globalAlpha = 0.5;
  for (let x = 0; x < 384; x += 26) {
    const h = 34 + rand() * 78;
    g.fillRect(x, 256 - h, 20, h);
  }
  g.globalAlpha = 1;
  g.fillStyle = ink;
  g.textAlign = "left";
  let size = 46;
  g.font = `800 ${size}px Archivo, system-ui, sans-serif`;
  const lines = wrapText(g, title, 300);
  while (lines.some((l) => g.measureText(l).width > 310) && size > 22) {
    size -= 4;
    g.font = `800 ${size}px Archivo, system-ui, sans-serif`;
  }
  lines.forEach((line, i) => g.fillText(line, 26, 62 + i * (size + 6), 322));
  g.font = "650 21px Archivo, system-ui, sans-serif";
  g.globalAlpha = 0.9;
  g.fillText(sub, 27, 62 + lines.length * (size + 6) + 12, 322);
  g.globalAlpha = 1;
  g.strokeStyle = "rgba(0,0,0,0.55)";
  g.lineWidth = 10;
  g.strokeRect(0, 0, 384, 256);
  const tex = toTexture(c, false);
  posterCache.set(v, tex);
  return tex;
}

/** Tunnel wall: soot-dark concrete, cable runs, conduit, water stains and
 * the white clearance marks — what actually goes past the window. */
let tunnelTex: THREE.CanvasTexture | null = null;
export function tunnelWallTexture(): THREE.CanvasTexture {
  if (tunnelTex) return tunnelTex;
  const [c, g] = canvas(512, 256);
  const rand = rng(6661);
  g.fillStyle = "#2e2c2a";
  g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 120; i++) {
    g.fillStyle = `rgba(${rand() < 0.6 ? "12,12,14" : "92,88,80"},${0.08 + rand() * 0.2})`;
    g.beginPath();
    g.ellipse(rand() * 512, rand() * 256, 10 + rand() * 60, 6 + rand() * 30, 0, 0, Math.PI * 2);
    g.fill();
  }
  // Concrete form lines and columns' shadows
  g.strokeStyle = "rgba(0,0,0,0.6)";
  g.lineWidth = 3;
  for (let x = 0; x <= 512; x += 128) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
  g.beginPath(); g.moveTo(0, 128); g.lineTo(512, 128); g.stroke();
  // Cable runs on brackets, the tunnel's nervous system
  for (const [y, col, w] of [[52, "#15161a", 7], [66, "#1d1a16", 5], [78, "#3a2c1c", 4], [196, "#15161a", 6]] as [number, string, number][]) {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 512; x += 64) g.quadraticCurveTo(x + 32, y + 7, x + 64, y);
    g.stroke();
    g.strokeStyle = "rgba(200,205,215,0.18)";
    g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(0, y - w / 2); g.lineTo(512, y - w / 2); g.stroke();
  }
  for (let x = 32; x < 512; x += 128) {
    g.fillStyle = "#191b1f";
    g.fillRect(x, 38, 7, 58);
    g.fillStyle = "rgba(230,232,235,0.75)";
    g.font = "800 17px Archivo, system-ui, sans-serif";
    g.fillText(`${40 + Math.floor(x / 16)}`, x + 14, 226);
  }
  for (let i = 0; i < 34; i++) {
    const x = rand() * 512;
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, `rgba(20,18,16,${0.25 + rand() * 0.3})`);
    grad.addColorStop(1, "rgba(20,18,16,0)");
    g.fillStyle = grad;
    g.fillRect(x, 0, 2 + rand() * 8, 256);
  }
  tunnelTex = toTexture(c);
  return tunnelTex;
}

let stationCeilingTex: THREE.CanvasTexture | null = null;
/** Station ceiling only: painted concrete, form joints and stains. Tunnel
 * clearance numbers/cables belong on track walls, never overhead. */
export function stationCeilingTexture(): THREE.CanvasTexture {
  if (stationCeilingTex) return stationCeilingTex;
  const [c,g]=canvas(512,256); const rand=rng(8117);
  g.fillStyle="#565b61"; g.fillRect(0,0,512,256);
  for(let i=0;i<150;i++){g.fillStyle=`rgba(${rand()<.55?"35,38,43":"126,131,137"},${.05+rand()*.14})`;g.beginPath();g.ellipse(rand()*512,rand()*256,12+rand()*70,5+rand()*24,0,0,Math.PI*2);g.fill();}
  g.strokeStyle="rgba(24,27,31,.55)";g.lineWidth=3;
  for(let x=0;x<=512;x+=128){g.beginPath();g.moveTo(x,0);g.lineTo(x,256);g.stroke();}
  for(let y=0;y<=256;y+=128){g.beginPath();g.moveTo(0,y);g.lineTo(512,y);g.stroke();}
  g.fillStyle="rgba(30,34,38,.35)";
  for(let x=64;x<512;x+=128) for(let y=64;y<256;y+=128){g.beginPath();g.arc(x,y,4,0,Math.PI*2);g.fill();}
  stationCeilingTex=toTexture(c); return stationCeilingTex;
}

const trainSideCache = new Map<string, THREE.CanvasTexture>();
const trainInteriorCache = new Map<string, THREE.CanvasTexture>();
function rememberTrainTexture(cache: Map<string, THREE.CanvasTexture>, key: string,
  tex: THREE.CanvasTexture, cap: number): THREE.CanvasTexture {
  cache.set(key, tex);
  while (cache.size > cap) {
    const oldest = cache.keys().next().value;
    if (!oldest || oldest === key) break;
    cache.get(oldest)?.dispose();
    cache.delete(oldest);
  }
  return tex;
}

/** A subway car's flank, painted: brushed stainless, ribbing, windows with
 * riders behind them, doors, the route stripe and a car number. Cached by
 * route: every car and side of a train wears the same canvas. */
export function trainSideTexture(color: string, name: string): THREE.CanvasTexture {
  const key = `${color}|${name}`;
  const hit = trainSideCache.get(key);
  if (hit) return hit;
  const [c, g] = canvas(1024, 256);
  const rand = rng(name.length * 977 + 5);
  const steel = g.createLinearGradient(0, 0, 0, 256);
  steel.addColorStop(0, "#c8ccd2");
  steel.addColorStop(0.35, "#aeb4bc");
  steel.addColorStop(0.75, "#8d939d");
  steel.addColorStop(1, "#5c6169");
  g.fillStyle = steel;
  g.fillRect(0, 0, 1024, 256);
  for (let i = 0; i < 900; i++) {
    g.strokeStyle = rand() < 0.5 ? "rgba(255,255,255,0.12)" : "rgba(60,66,76,0.12)";
    g.lineWidth = 1;
    const y = rand() * 256;
    g.beginPath(); g.moveTo(rand() * 500, y); g.lineTo(520 + rand() * 504, y); g.stroke();
  }
  // Fluting low on the body, grime under it
  for (let y = 196; y < 240; y += 7) {
    g.fillStyle = "rgba(50,55,64,0.4)";
    g.fillRect(0, y, 1024, 2.4);
    g.fillStyle = "rgba(255,255,255,0.28)";
    g.fillRect(0, y + 2.4, 1024, 1.6);
  }
  g.fillStyle = color;
  g.fillRect(0, 168, 1024, 17);
  g.fillStyle = "rgba(0,0,0,0.35)";
  g.fillRect(0, 185, 1024, 3);
  const windowPane = (x: number, w: number) => {
    const grad = g.createLinearGradient(0, 44, 0, 140);
    grad.addColorStop(0, "#33424f");
    grad.addColorStop(0.5, "#1a242f");
    grad.addColorStop(1, "#10161e");
    g.fillStyle = grad;
    g.beginPath(); g.roundRect(x, 44, w, 96, 13); g.fill();
    // Riders, lit from inside
    const n = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < n; i++) {
      const px = x + 16 + rand() * (w - 32);
      g.fillStyle = ["#2c3e5a", "#6e2f35", "#24382e", "#8a7a5c", "#1c1e24"][Math.floor(rand() * 5)] ?? "#222";
      g.beginPath(); g.roundRect(px - 15, 96, 30, 46, 9); g.fill();
      g.fillStyle = ["#e8c39a", "#c99a78", "#8a5c40", "#5f3d2c"][Math.floor(rand() * 4)] ?? "#c99a78";
      g.beginPath(); g.arc(px, 86, 11, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#241a14";
      g.beginPath(); g.arc(px, 80, 11.5, Math.PI, Math.PI * 2); g.fill();
    }
    g.fillStyle = "rgba(255,240,208,0.75)";
    g.fillRect(x + 6, 48, w - 12, 5);
    g.fillStyle = "rgba(220,238,255,0.16)";
    g.beginPath();
    g.moveTo(x + w * 0.2, 140); g.lineTo(x + w * 0.55, 44); g.lineTo(x + w * 0.78, 44); g.lineTo(x + w * 0.42, 140);
    g.closePath(); g.fill();
    g.strokeStyle = "#23272e";
    g.lineWidth = 5;
    g.beginPath(); g.roundRect(x, 44, w, 96, 13); g.stroke();
  };
  // No painted doors: the physical sliding leaves at z -5.4/-1.8/1.8/5.4
  // are the only doors. Painted windows sit solely in the gaps between
  // them (and small end windows), so a car never shows double doors.
  for (const [x,w] of [[18,58],[214,110],[457,110],[700,110],[948,58]] as [number,number][]) windowPane(x,w);
  g.fillStyle = "#1c1e24";
  g.font = "800 25px Archivo, system-ui, sans-serif";
  g.textAlign = "left";
  g.fillText(`${7200 + Math.floor(rand() * 800)}`, 22, 30);
  g.font = "700 17px Archivo, system-ui, sans-serif";
  g.fillText("MTA  New York City Subway", 760, 30);
  g.fillStyle = "rgba(30,28,26,0.4)";
  g.fillRect(0, 240, 1024, 16);
  return rememberTrainTexture(trainSideCache, key, toTexture(c, false), 12);
}

/** The inside of the car wall: panels, ads over the windows, the strip map
 * and scratched glass — seen from two feet away, so it is painted. */
export function trainInteriorTexture(color: string): THREE.CanvasTexture {
  const hit = trainInteriorCache.get(color);
  if (hit) return hit;
  const [c, g] = canvas(1024, 256);
  const rand = rng(5150);
  g.fillStyle = "#c9ccd0";
  g.fillRect(0, 0, 1024, 256);
  for (let x = 0; x <= 1024; x += 128) {
    g.fillStyle = "rgba(70,76,86,0.55)";
    g.fillRect(x, 0, 3, 256);
    g.fillStyle = "rgba(255,255,255,0.5)";
    g.fillRect(x + 3, 0, 2, 256);
  }
  speckle(g, rand, 1024, 256, 700, 0.08, 2);
  g.fillStyle = color;
  g.fillRect(0, 218, 1024, 10);
  // Ad cards in their frames
  const cards: [string, string, string][] = [
    ["#0d3b66", "#f4d35e", "CONEY ISLAND"], ["#f4f1ea", "#c22e2e", "COURTESY COUNTS"],
    ["#123524", "#e8e2d0", "CENTRAL PARK"], ["#1c1e24", "#ffd166", "READ"],
  ];
  cards.forEach(([bg, ink, title], i) => {
    const x = 36 + i * 256;
    g.fillStyle = "#3a3f47";
    g.fillRect(x - 6, 14, 208, 78);
    g.fillStyle = bg;
    g.fillRect(x, 20, 196, 66);
    g.fillStyle = ink;
    g.font = "800 24px Archivo, system-ui, sans-serif";
    g.textAlign = "center";
    g.fillText(title, x + 98, 62, 182);
  });
  // The strip map: the line, its stops, the river it crosses
  g.fillStyle = "#f2f0e8";
  g.fillRect(300, 104, 424, 62);
  g.strokeStyle = "#3a3f47";
  g.lineWidth = 4;
  g.strokeRect(300, 104, 424, 62);
  g.fillStyle = "#bcd2e2";
  g.beginPath();
  g.moveTo(560, 104); g.quadraticCurveTo(596, 135, 572, 166); g.lineTo(612, 166);
  g.quadraticCurveTo(636, 135, 604, 104); g.closePath(); g.fill();
  g.strokeStyle = color;
  g.lineWidth = 7;
  g.beginPath(); g.moveTo(318, 148); g.quadraticCurveTo(480, 118, 706, 132); g.stroke();
  for (let i = 0; i < 15; i++) {
    const x = 322 + i * 27;
    const y = 148 - Math.sin((i / 14) * Math.PI) * 17 + i * 0.4;
    g.fillStyle = "#ffffff";
    g.beginPath(); g.arc(x, y, i % 4 === 0 ? 7 : 4.5, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#1c1e24";
    g.lineWidth = 2.4;
    g.stroke();
  }
  return rememberTrainTexture(trainInteriorCache, color, toTexture(c, false), 8);
}

/** Free every facade and storefront material no loaded tile is wearing.
 * The caches used to grow for the whole session: Manhattan paints glass
 * and limestone, Brooklyn adds brownstone, rowhouse, siding, apartment,
 * industrial and schoolhouse fronts (and their ground floors), and a
 * day/night toggle paints a second set of everything — tens of megabytes
 * of canvases a phone kept long after the neighborhood behind it was
 * unloaded. The caller passes the materials still in the scene; anything
 * else can be repainted on return, seeded identically. */
export function pruneMaterialCaches(live: Set<THREE.Material>): void {
  for (const cache of [facadeCache, shopCache]) {
    for (const [key, mat] of [...cache]) {
      if (live.has(mat)) continue;
      mat.map?.dispose();
      mat.emissiveMap?.dispose();
      mat.dispose();
      cache.delete(key);
    }
  }
}

/** Cache sizes for the playtest budget readout. */
export function materialCacheSizes(): { facades: number; shops: number; brands: number } {
  return { facades: facadeCache.size, shops: shopCache.size, brands: brandCache.size };
}

/** A New York street blade: white name on green, fitted whole. */
export function streetSignTexture(name: string): THREE.CanvasTexture {
  const [c, g] = canvas(512, 72);
  g.fillStyle = "#14532f";
  g.fillRect(0, 0, 512, 72);
  g.strokeStyle = "rgba(240,246,240,0.9)";
  g.lineWidth = 3;
  g.strokeRect(4, 4, 504, 64);
  g.fillStyle = "#f4f8f4";
  g.textAlign = "center";
  g.textBaseline = "middle";
  let size = 40;
  g.font = `700 ${size}px Archivo, system-ui, sans-serif`;
  while (g.measureText(name).width > 478 && size > 13) {
    size -= 2;
    g.font = `700 ${size}px Archivo, system-ui, sans-serif`;
  }
  g.fillText(name, 256, 38, 482);
  return toTexture(c);
}

/** A ballpark exterior bay: limestone or brick, tall arched openings,
 * cornice bands and a darker base — one bay per wall segment. */
export function stadiumWallTexture(kind: "limestone" | "brick"): THREE.CanvasTexture {
  const [c, g] = canvas(256, 384);
  const base = kind === "limestone" ? "#c9bda2" : "#8a5a48";
  const dark = kind === "limestone" ? "#a99a7e" : "#71463a";
  const light = kind === "limestone" ? "#ddd2ba" : "#cabfa6";
  g.fillStyle = base; g.fillRect(0, 0, 256, 384);
  // Masonry courses
  g.strokeStyle = "rgba(60,50,38,0.28)"; g.lineWidth = 1.4;
  const course = kind === "limestone" ? 24 : 10;
  for (let y = 0; y <= 384; y += course) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  for (let y = 0, r = 0; y < 384; y += course, r++) {
    for (let x = (r % 2) * 32; x <= 256; x += 64) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + course); g.stroke(); }
  }
  // Weathering
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(${kind === "limestone" ? "120,105,80" : "70,42,34"},${0.05 + (i % 5) * 0.02})`;
    g.fillRect((i * 73) % 256, (i * 137) % 384, 8 + (i % 4) * 7, 4 + (i % 3) * 5);
  }
  // Cornice and string courses
  g.fillStyle = light; g.fillRect(0, 0, 256, 20); g.fillRect(0, 58, 256, 9); g.fillRect(0, 300, 256, 8);
  g.fillStyle = dark; g.fillRect(0, 20, 256, 6); g.fillRect(0, 344, 256, 40);
  // The great arch
  const arch = (cx: number, w: number, top: number, bottom: number, fill: string) => {
    g.fillStyle = fill; g.beginPath();
    g.moveTo(cx - w / 2, bottom); g.lineTo(cx - w / 2, top + w / 2);
    g.arc(cx, top + w / 2, w / 2, Math.PI, 0);
    g.lineTo(cx + w / 2, bottom); g.closePath(); g.fill();
  };
  arch(128, 132, 74, 344, light);
  arch(128, 112, 84, 344, "#232b36");
  // Glass and mullions inside the arch
  g.fillStyle = "rgba(110,150,180,0.5)"; g.fillRect(78, 130, 100, 90);
  g.strokeStyle = "rgba(220,228,238,0.75)"; g.lineWidth = 3;
  for (const x of [78, 103, 128, 153, 178]) { g.beginPath(); g.moveTo(x, 96); g.lineTo(x, 344); g.stroke(); }
  for (const y of [150, 205, 262, 310]) { g.beginPath(); g.moveTo(72, y); g.lineTo(184, y); g.stroke(); }
  // Pilasters
  g.fillStyle = light; g.fillRect(0, 26, 20, 318); g.fillRect(236, 26, 20, 318);
  g.fillStyle = dark; g.fillRect(20, 26, 5, 318); g.fillRect(231, 26, 5, 318);
  return toTexture(c);
}

/** Central Park's schist perimeter wall: irregular coursed stones
 * in dark mortar, one canvas for every wall segment in the city.
 * Painted for an ~8 m x 1.2 m segment face (the planner splits
 * stone at 8 m), so courses stay stone-sized along the run; the
 * capstone is geometry, not paint. A flat grey box was the old
 * wall — next to the real thing it read as a curb, not a wall. */
let schistTex: THREE.CanvasTexture | null = null;
export function schistWallTexture(): THREE.CanvasTexture {
  if (schistTex) return schistTex;
  const [c, g] = hiCanvas(512, 128);
  const rand = rng(20261226);
  g.fillStyle = "#3a352e"; // mortar
  g.fillRect(0, 0, 512, 128);
  const tones = ["#6d655a", "#7a7062", "#5d564c", "#857a6a", "#66594a", "#74685a", "#57504a"];
  const rows = 4;
  const rowH = 128 / rows;
  for (let r = 0; r < rows; r++) {
    let x = -rand() * 40;
    while (x < 512) {
      const w = 44 + rand() * 62;
      const inset = 2.5 + rand() * 2;
      const tone = tones[Math.floor(rand() * tones.length)] ?? "#6d655a";
      g.fillStyle = tone;
      const sx = x + inset, sy = r * rowH + inset;
      const sw = w - inset * 2, sh = rowH - inset * 2;
      // Slightly irregular stone: corners knocked off by hand.
      g.beginPath();
      g.moveTo(sx + rand() * 4, sy);
      g.lineTo(sx + sw - rand() * 4, sy + rand() * 2);
      g.lineTo(sx + sw, sy + sh - rand() * 3);
      g.lineTo(sx + sw - rand() * 5, sy + sh);
      g.lineTo(sx + rand() * 4, sy + sh - rand() * 2);
      g.lineTo(sx, sy + rand() * 3);
      g.closePath(); g.fill();
      // Face light: top edge catches sun, foot sits in shade.
      g.fillStyle = "rgba(255,250,238,0.13)";
      g.fillRect(sx + 2, sy + 1, sw - 4, 3);
      g.fillStyle = "rgba(18,15,12,0.20)";
      g.fillRect(sx + 2, sy + sh - 4, sw - 4, 3.5);
      // Schist sparkle and weathering inside the stone.
      for (let i = 0; i < 26; i++) {
        g.fillStyle = rand() < 0.5
          ? `rgba(230,224,210,${0.05 + rand() * 0.1})`
          : `rgba(24,20,16,${0.05 + rand() * 0.12})`;
        g.fillRect(sx + rand() * sw, sy + rand() * sh, 1 + rand() * 3, 1 + rand() * 2);
      }
      x += w;
    }
  }
  // Ground grime at the foot, sun bleach at the cap line.
  const foot = g.createLinearGradient(0, 128, 0, 0);
  foot.addColorStop(0, "rgba(22,20,16,0.28)");
  foot.addColorStop(0.22, "rgba(22,20,16,0)");
  foot.addColorStop(0.92, "rgba(255,252,244,0)");
  foot.addColorStop(1, "rgba(255,252,244,0.10)");
  g.fillStyle = foot;
  g.fillRect(0, 0, 512, 128);
  schistTex = toTexture(c);
  return schistTex;
}

/** A detailed procedural front that is present from the first frame.
 * Photographs replace it only after they have actually decoded, so a slow
 * or failed image can never leave a landmark as a black monolith. The
 * Apollo gets its red marquee and vertical sign; other fronts get masonry,
 * real window rhythm, entrances and their full mapped name. */
export function landmarkFallbackTexture(name: string): THREE.CanvasTexture {
  const [c, g] = canvas(640, 640);
  const apollo = /apollo/i.test(name);
  const theatre = apollo || /theat|playhouse|marquee/i.test(name);
  const church = /church|chapel|cathedral|malachy|trinity/i.test(name);
  const terminal = /grand central|terminal|station/i.test(name);
  const stone = church || terminal || /stock exchange|library|museum/i.test(name);
  const base = apollo ? "#b7a58e" : stone ? "#c9bda2" : theatre ? "#8a6250" : "#a98f72";
  const dark = stone ? "#9d8d70" : "#6f4c3e";
  const light = stone ? "#e0d4bc" : "#d2b995";
  g.fillStyle = base;
  g.fillRect(0, 0, 640, 640);

  // Masonry courses and weathering: a built wall, never a flat card.
  g.strokeStyle = "rgba(62,48,36,0.24)";
  g.lineWidth = 1.2;
  const course = stone ? 28 : 13;
  for (let y = 0; y <= 640; y += course) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(640, y); g.stroke();
  }
  for (let y = 0, row = 0; y < 640; y += course, row++) {
    for (let x = (row % 2) * 36; x <= 640; x += 72) {
      g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + course); g.stroke();
    }
  }
  for (let i = 0; i < 420; i++) {
    g.fillStyle = `rgba(70,54,40,${0.035 + (i % 5) * 0.012})`;
    g.fillRect((i * 83) % 640, (i * 149) % 640, 7 + (i % 4) * 8, 3 + (i % 3) * 5);
  }

  // Cornice, pilasters and string courses.
  g.fillStyle = light;
  g.fillRect(0, 0, 640, 34);
  g.fillRect(0, 92, 640, 12);
  g.fillRect(0, 438, 640, 12);
  g.fillStyle = dark;
  g.fillRect(0, 34, 640, 9);
  g.fillRect(0, 600, 640, 40);
  for (const x of [8, 104, 212, 420, 528, 616]) {
    g.fillStyle = light; g.fillRect(x, 43, 18, 557);
    g.fillStyle = "rgba(70,56,42,0.35)"; g.fillRect(x + 18, 43, 5, 557);
  }

  const arch = (cx: number, w: number, top: number, bottom: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(cx - w / 2, bottom);
    g.lineTo(cx - w / 2, top + w / 2);
    g.arc(cx, top + w / 2, w / 2, Math.PI, 0);
    g.lineTo(cx + w / 2, bottom);
    g.closePath(); g.fill();
  };
  const windowBay = (cx: number, top: number, w: number, h: number) => {
    if (church || terminal) {
      arch(cx, w + 14, top - 7, top + h + 7, light);
      arch(cx, w, top, top + h, church ? "#31435f" : "#263442");
    } else {
      g.fillStyle = light; g.fillRect(cx - w / 2 - 7, top - 7, w + 14, h + 14);
      g.fillStyle = "#263442"; g.fillRect(cx - w / 2, top, w, h);
    }
    const grad = g.createLinearGradient(cx - w / 2, top, cx + w / 2, top + h);
    grad.addColorStop(0, "rgba(190,220,240,0.72)");
    grad.addColorStop(0.45, church ? "rgba(80,100,170,0.55)" : "rgba(70,100,130,0.45)");
    grad.addColorStop(1, "rgba(20,30,44,0.25)");
    g.fillStyle = grad;
    g.fillRect(cx - w / 2 + 5, top + 8, w - 10, h - 16);
    g.strokeStyle = "rgba(225,232,238,0.8)";
    g.lineWidth = 3;
    for (const f of [-0.25, 0, 0.25]) {
      g.beginPath(); g.moveTo(cx + w * f, top + 4); g.lineTo(cx + w * f, top + h - 4); g.stroke();
    }
    for (const f of [0.28, 0.55, 0.8]) {
      g.beginPath(); g.moveTo(cx - w / 2 + 4, top + h * f); g.lineTo(cx + w / 2 - 4, top + h * f); g.stroke();
    }
  };

  if (terminal) {
    // Grand Central's great arched windows and central clock bay.
    for (const cx of [82, 190, 450, 558]) windowBay(cx, 128, 72, 278);
    windowBay(320, 104, 112, 302);
    g.fillStyle = "#e8ddc2";
    g.beginPath(); g.arc(320, 76, 34, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#6d5b3d"; g.lineWidth = 6; g.stroke();
    g.strokeStyle = "#2d2a24"; g.lineWidth = 5;
    g.beginPath(); g.moveTo(320, 76); g.lineTo(320, 52); g.moveTo(320, 76); g.lineTo(338, 84); g.stroke();
  } else if (church) {
    for (const cx of [92, 205, 435, 548]) windowBay(cx, 150, 62, 230);
    windowBay(320, 92, 104, 300);
  } else {
    for (const y of [122, 238, 348]) {
      for (const cx of [66, 164, 262, 378, 476, 574]) windowBay(cx, y, 58, 82);
    }
  }

  const fitted = (text: string, cx: number, cy: number, maxW: number, start: number, color: string, weight = 800) => {
    let size = start;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `${weight} ${size}px Archivo, system-ui, sans-serif`;
    while (g.measureText(text).width > maxW && size > 12) {
      size -= 2;
      g.font = `${weight} ${size}px Archivo, system-ui, sans-serif`;
    }
    g.fillStyle = color;
    g.fillText(text, cx, cy, maxW);
  };

  // Entrances and lit ground floor.
  g.fillStyle = stone ? "#8f7d62" : "#5d4036";
  g.fillRect(0, 450, 640, 150);
  for (const cx of [76, 176, 464, 564]) {
    g.fillStyle = light; g.fillRect(cx - 38, 478, 76, 122);
    g.fillStyle = "#263442"; g.fillRect(cx - 30, 486, 60, 114);
    g.fillStyle = "rgba(255,214,150,0.72)"; g.fillRect(cx - 23, 500, 46, 58);
    g.strokeStyle = "rgba(230,236,240,0.85)"; g.lineWidth = 3;
    g.beginPath(); g.moveTo(cx, 486); g.lineTo(cx, 600); g.stroke();
  }
  arch(320, 132, 462, 640, light);
  arch(320, 112, 472, 640, "#1f2935");
  g.fillStyle = "rgba(255,220,165,0.88)";
  g.fillRect(276, 520, 88, 120);
  g.strokeStyle = "#3b2c22"; g.lineWidth = 6;
  for (const x of [298, 320, 342]) { g.beginPath(); g.moveTo(x, 492); g.lineTo(x, 640); g.stroke(); }

  if (theatre) {
    // A proper marquee: canopy, bulb rows, reader board and full name.
    g.fillStyle = apollo ? "#8f1020" : "#4a1622";
    g.fillRect(58, 420, 524, 104);
    g.fillStyle = apollo ? "#c8102e" : "#6e2133";
    g.fillRect(72, 432, 496, 80);
    g.fillStyle = "#fff3d6";
    g.fillRect(112, 458, 416, 42);
    fitted(apollo ? "APOLLO THEATER" : name.toUpperCase(), 320, 449, 470, apollo ? 38 : 32, "#ffffff");
    fitted(apollo ? "HARLEM" : "LIVE ON STAGE", 320, 480, 390, 25, "#5a1620", 800);
    g.fillStyle = "#ffe6a3";
    for (let x = 76; x <= 564; x += 24) {
      for (const y of [428, 516]) { g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill(); }
    }
    if (apollo) {
      g.fillStyle = "#8f1020"; g.fillRect(292, 54, 56, 366);
      g.fillStyle = "#c8102e"; g.fillRect(300, 62, 40, 350);
      g.fillStyle = "#ffe6a3";
      for (let y = 72; y <= 402; y += 22) {
        for (const x of [297, 343]) { g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); }
      }
      "APOLLO".split("").forEach((letter, i) => fitted(letter, 320, 104 + i * 52, 38, 38, "#ffffff"));
    }
  } else {
    g.fillStyle = stone ? "#6d5b3d" : "#33251f";
    g.fillRect(86, 410, 468, 42);
    fitted(name.toUpperCase(), 320, 432, 440, 29, "#f3e7cf");
  }
  return toTexture(c, false);
}


// ---------------------------------------------------------------------------
// Landmark interiors and ballparks: painted architecture, not flat slabs.
// These are cached, half-size on compact devices through canvas(), and are
// game presentation at the real mapped places rather than surveyed plans.
// ---------------------------------------------------------------------------

const landmarkInteriorCache = new Map<string, THREE.CanvasTexture>();
function cachedLandmarkTexture(id: string, make: () => THREE.CanvasTexture): THREE.CanvasTexture {
  const hit = landmarkInteriorCache.get(id);
  if (hit) return hit;
  const tex = make();
  landmarkInteriorCache.set(id, tex);
  return tex;
}

function marbleVeins(g: CanvasRenderingContext2D, rand: () => number, w: number, h: number, count: number) {
  for (let i = 0; i < count; i++) {
    const x = rand() * w, y = rand() * h;
    g.strokeStyle = `rgba(${rand() < 0.55 ? "112,96,76" : "150,138,116"},${0.08 + rand() * 0.16})`;
    g.lineWidth = 0.7 + rand() * 1.6;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 5; k++) g.lineTo(x + (k + 1) * (12 + rand() * 24), y + (rand() - 0.5) * 34);
    g.stroke();
  }
}

/** Grand Central's Tennessee-marble concourse elevation: great arched
 * windows with mullions, balcony rails, stone joints, ticket windows and
 * warm passages. One repeat is a full bay rhythm, not wallpaper noise. */
export function grandCentralWallTexture(): THREE.CanvasTexture {
  return cachedLandmarkTexture("grand-central-wall", () => {
    const [c, g] = canvas(1024, 512);
    const rand = rng(1913);
    g.fillStyle = "#cdbfa4"; g.fillRect(0, 0, 1024, 512);
    marbleVeins(g, rand, 1024, 512, 150);
    g.strokeStyle = "rgba(91,76,58,0.34)"; g.lineWidth = 2;
    for (let y = 0; y <= 512; y += 42) { g.beginPath(); g.moveTo(0, y); g.lineTo(1024, y); g.stroke(); }
    for (let y = 0, r = 0; y < 512; y += 42, r++) {
      for (let x = (r % 2) * 64; x <= 1024; x += 128) {
        g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 42); g.stroke();
      }
    }
    // Cornice, frieze and string courses.
    g.fillStyle = "#e2d5ba"; g.fillRect(0, 0, 1024, 34); g.fillRect(0, 72, 1024, 14); g.fillRect(0, 354, 1024, 16);
    g.fillStyle = "#9a8768"; g.fillRect(0, 34, 1024, 8); g.fillRect(0, 370, 1024, 7); g.fillRect(0, 488, 1024, 24);
    for (let x = 8; x < 1024; x += 32) {
      g.fillStyle = "#b3a07e"; g.fillRect(x, 44, 16, 24);
      g.fillStyle = "rgba(255,246,220,0.55)"; g.fillRect(x + 2, 46, 4, 20);
    }
    const arch = (cx: number, w: number, top: number, bottom: number, fill: string) => {
      g.fillStyle = fill; g.beginPath();
      g.moveTo(cx - w / 2, bottom); g.lineTo(cx - w / 2, top + w / 2);
      g.arc(cx, top + w / 2, w / 2, Math.PI, 0);
      g.lineTo(cx + w / 2, bottom); g.closePath(); g.fill();
    };
    for (const cx of [128, 384, 640, 896]) {
      // Pilasters and capitals between the windows.
      g.fillStyle = "#ddcfb2"; g.fillRect(cx - 128, 72, 34, 416);
      g.fillStyle = "rgba(91,76,58,0.35)"; g.fillRect(cx - 94, 72, 6, 416);
      g.fillStyle = "#e7dbc2"; g.fillRect(cx - 136, 72, 50, 22); g.fillRect(cx - 136, 344, 50, 18);
      arch(cx, 158, 88, 356, "#e7dbc2");
      arch(cx, 136, 100, 356, "#263746");
      const grad = g.createLinearGradient(cx - 68, 100, cx + 68, 356);
      grad.addColorStop(0, "rgba(205,231,246,0.95)");
      grad.addColorStop(0.45, "rgba(126,168,194,0.82)");
      grad.addColorStop(1, "rgba(52,76,96,0.9)");
      g.fillStyle = grad; g.fillRect(cx - 62, 132, 124, 218);
      // The city and warm interior reflections behind the glass.
      g.fillStyle = "rgba(35,48,66,0.42)";
      for (let i = 0; i < 7; i++) g.fillRect(cx - 58 + i * 18, 190 + (i % 3) * 28, 13, 160);
      g.fillStyle = "rgba(255,218,160,0.5)";
      for (let i = 0; i < 34; i++) g.fillRect(cx - 56 + rand() * 108, 150 + rand() * 180, 4, 6);
      g.strokeStyle = "rgba(238,242,240,0.9)"; g.lineWidth = 4;
      for (const x of [-46, -23, 0, 23, 46]) {
        g.beginPath(); g.moveTo(cx + x, 112 + Math.abs(x) * 0.45); g.lineTo(cx + x, 356); g.stroke();
      }
      for (const y of [176, 232, 288, 332]) {
        g.beginPath(); g.moveTo(cx - 66, y); g.lineTo(cx + 66, y); g.stroke();
      }
      // Balcony and brass rail across each bay.
      g.fillStyle = "#8d7a5e"; g.fillRect(cx - 82, 306, 164, 10);
      g.strokeStyle = "#6d5b3d"; g.lineWidth = 3;
      g.beginPath(); g.moveTo(cx - 80, 276); g.lineTo(cx + 80, 276); g.stroke();
      for (let x = -76; x <= 76; x += 9.5) {
        g.beginPath(); g.moveTo(cx + x, 276); g.lineTo(cx + x, 306); g.stroke();
      }
      // Ticket windows and a lit passage below.
      g.fillStyle = "#6d5b45"; g.fillRect(cx - 76, 386, 152, 102);
      g.fillStyle = "#2d2a24"; g.fillRect(cx - 66, 396, 132, 92);
      g.fillStyle = "#f0c987"; g.fillRect(cx - 58, 404, 116, 48);
      g.strokeStyle = "#b8923a"; g.lineWidth = 4;
      for (const x of [-38, -13, 13, 38]) { g.beginPath(); g.moveTo(cx + x, 398); g.lineTo(cx + x, 486); g.stroke(); }
      g.fillStyle = "#4a3826"; g.fillRect(cx - 70, 456, 140, 12);
      g.fillStyle = "#f4e4bd"; g.font = "800 17px Archivo, system-ui, sans-serif";
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(cx % 512 === 128 ? "TICKETS" : "TRAINS", cx, 382);
    }
    return toTexture(c);
  });
}

/** Empire State lobby walls, deliberately not Grand Central's arched
 * concourse: warm marble panels, dark bronze verticals, stepped Deco
 * chevrons and restrained gold string courses. Elevator doors and desks
 * are geometry in front of this elevation. */
export function empireLobbyWallTexture(): THREE.CanvasTexture {
  return cachedLandmarkTexture("empire-lobby-wall", () => {
    const [c, g] = canvas(1024, 512);
    const rand = rng(1931);
    g.fillStyle = "#b7a58c"; g.fillRect(0, 0, 1024, 512);
    marbleVeins(g, rand, 1024, 512, 190);
    g.fillStyle = "#2b2118"; g.fillRect(0, 0, 1024, 34); g.fillRect(0, 470, 1024, 42);
    g.fillStyle = "#c49a4a"; g.fillRect(0, 34, 1024, 7); g.fillRect(0, 462, 1024, 8);
    for (let x = 0; x < 1024; x += 128) {
      g.fillStyle = "#cbb99e"; g.fillRect(x + 10, 58, 108, 386);
      g.strokeStyle = "rgba(62,46,30,0.55)"; g.lineWidth = 3;
      g.strokeRect(x + 10, 58, 108, 386);
      g.fillStyle = "#34271b"; g.fillRect(x + 58, 58, 12, 386);
      g.fillStyle = "#c49a4a"; g.fillRect(x + 62, 58, 4, 386);
      // Stepped sunburst/chevron medallion, Deco rather than an arch.
      for (let i = 0; i < 5; i++) {
        const w = 76 - i * 12, y = 92 + i * 17;
        g.fillStyle = i % 2 ? "#6d532f" : "#c49a4a";
        g.beginPath();
        g.moveTo(x + 64 - w / 2, y + 22); g.lineTo(x + 64, y); g.lineTo(x + 64 + w / 2, y + 22);
        g.lineTo(x + 64 + w / 2 - 8, y + 22); g.lineTo(x + 64, y + 9); g.lineTo(x + 64 - w / 2 + 8, y + 22);
        g.closePath(); g.fill();
      }
      g.fillStyle = "rgba(43,33,24,0.72)";
      g.fillRect(x + 24, 396, 80, 10); g.fillRect(x + 34, 416, 60, 7);
    }
    return toTexture(c);
  });
}

/** The celestial ceiling as painted linework: zodiac band, constellation
 * figures suggested by connected stars, and the deep green-blue field. */
export function grandCentralCeilingTexture(): THREE.CanvasTexture {
  return cachedLandmarkTexture("grand-central-ceiling", () => {
    const [c, g] = canvas(1024, 640);
    const rand = rng(1913);
    const grad = g.createRadialGradient(512, 320, 60, 512, 320, 650);
    grad.addColorStop(0, "#1d6570"); grad.addColorStop(0.55, "#174e5a"); grad.addColorStop(1, "#0f3944");
    g.fillStyle = grad; g.fillRect(0, 0, 1024, 640);
    g.strokeStyle = "rgba(212,178,106,0.8)"; g.lineWidth = 5; g.strokeRect(24, 24, 976, 592);
    g.lineWidth = 2; g.strokeRect(48, 48, 928, 544);
    // Zodiac band.
    g.save(); g.translate(512, 320); g.scale(1.45, 0.82);
    g.strokeStyle = "rgba(232,204,140,0.72)"; g.lineWidth = 4;
    g.beginPath(); g.arc(0, 0, 292, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 246, 0, Math.PI * 2); g.stroke();
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      g.beginPath();
      g.moveTo(Math.cos(a) * 246, Math.sin(a) * 246);
      g.lineTo(Math.cos(a) * 292, Math.sin(a) * 292);
      g.stroke();
    }
    g.restore();
    const signs = ["♈", "♉", "♊", "♋", "♌", "♍", "♎", "♏", "♐", "♑", "♒", "♓"];
    g.fillStyle = "rgba(240,217,160,0.92)"; g.font = "42px Georgia, serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    signs.forEach((sign, i) => {
      const a = (i + 0.5) / 12 * Math.PI * 2;
      g.fillText(sign, 512 + Math.cos(a) * 390, 320 + Math.sin(a) * 220);
    });
    // Constellations: connected, varied stars rather than random dust.
    for (let n = 0; n < 24; n++) {
      const cx = 80 + rand() * 864, cy = 70 + rand() * 500;
      const pts: [number, number][] = [];
      for (let i = 0; i < 5 + Math.floor(rand() * 5); i++) {
        pts.push([cx + (rand() - 0.5) * 150, cy + (rand() - 0.5) * 86]);
      }
      g.strokeStyle = "rgba(220,196,140,0.48)"; g.lineWidth = 1.6;
      g.beginPath();
      pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
      g.stroke();
      for (const [x, y] of pts) {
        const r = 2 + rand() * 4;
        g.fillStyle = "#ffe9b0"; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
        g.strokeStyle = "rgba(255,233,176,0.65)";
        g.beginPath(); g.moveTo(x - r * 2.4, y); g.lineTo(x + r * 2.4, y);
        g.moveTo(x, y - r * 2.4); g.lineTo(x, y + r * 2.4); g.stroke();
      }
    }
    for (let i = 0; i < 650; i++) {
      g.fillStyle = `rgba(255,240,200,${0.3 + rand() * 0.65})`;
      g.beginPath(); g.arc(rand() * 1024, rand() * 640, 0.7 + rand() * 1.8, 0, Math.PI * 2); g.fill();
    }
    return toTexture(c, false);
  });
}

export function marbleFloorTexture(): THREE.CanvasTexture {
  return cachedLandmarkTexture("marble-floor", () => {
    const [c, g] = canvas(512, 512);
    const rand = rng(4242);
    g.fillStyle = "#b7a98f"; g.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      g.fillStyle = shade((x + y) % 2 ? "#c4b59a" : "#b3a284", 0.94 + rand() * 0.1);
      g.fillRect(x * 128 + 3, y * 128 + 3, 122, 122);
      g.strokeStyle = "rgba(74,62,48,0.55)"; g.lineWidth = 3;
      g.strokeRect(x * 128 + 10, y * 128 + 10, 108, 108);
      g.strokeStyle = "rgba(232,220,194,0.5)"; g.lineWidth = 2;
      g.strokeRect(x * 128 + 17, y * 128 + 17, 94, 94);
    }
    marbleVeins(g, rand, 512, 512, 130);
    speckle(g, rand, 512, 512, 900, 0.07, 2);
    return toTexture(c);
  });
}

/** Penn Station concourse bays: stone and steel, departure screens,
 * railroad-color bands, shopfronts, ticket windows and passages. */
export function pennConcourseTexture(): THREE.CanvasTexture {
  return cachedLandmarkTexture("penn-concourse", () => {
    const [c, g] = canvas(1024, 512);
    const rand = rng(3117);
    g.fillStyle = "#aeb4ba"; g.fillRect(0, 0, 1024, 512);
    for (let x = 0; x < 1024; x += 128) {
      g.fillStyle = shade("#b8bec4", 0.94 + rand() * 0.09); g.fillRect(x + 3, 0, 122, 512);
      g.fillStyle = "rgba(52,60,70,0.5)"; g.fillRect(x, 0, 4, 512);
    }
    marbleVeins(g, rand, 1024, 512, 55);
    g.fillStyle = "#39424a"; g.fillRect(0, 0, 1024, 58); g.fillRect(0, 478, 1024, 34);
    g.fillStyle = "#d7dde4";
    for (let x = 18; x < 1024; x += 64) g.fillRect(x, 18, 38, 8);
    const bands = ["#17456e", "#5a2c6e", "#24507f", "#17616e"];
    const labels = ["AMTRAK", "NJ TRANSIT", "LIRR", "TRAIN HALL"];
    for (let i = 0; i < 4; i++) {
      const x = i * 256;
      g.fillStyle = bands[i] ?? "#17456e"; g.fillRect(x + 18, 74, 220, 48);
      g.fillStyle = "#ffffff"; g.font = "800 27px Archivo, system-ui, sans-serif";
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(labels[i] ?? "", x + 128, 99);
      // Departure screen with rows, never a claim about a real train.
      g.fillStyle = "#101820"; g.fillRect(x + 30, 138, 196, 104);
      g.fillStyle = "#ffb020"; g.font = "800 17px Archivo, system-ui, sans-serif";
      g.fillText("DEPARTURES", x + 128, 156);
      for (let r = 0; r < 5; r++) {
        g.fillStyle = r % 2 ? "rgba(255,176,32,0.82)" : "rgba(220,232,244,0.82)";
        g.fillRect(x + 46, 176 + r * 13, 92 + ((r * 37 + i * 19) % 42), 5);
        g.fillRect(x + 190, 176 + r * 13, 20, 5);
      }
      // Lit shop / ticket front.
      g.fillStyle = "#2c3038"; g.fillRect(x + 22, 264, 212, 214);
      const grad = g.createLinearGradient(0, 282, 0, 478);
      grad.addColorStop(0, "#ffe0ae"); grad.addColorStop(0.55, "#b9824e"); grad.addColorStop(1, "#3a2a1e");
      g.fillStyle = grad; g.fillRect(x + 36, 282, 184, 196);
      g.fillStyle = "rgba(255,252,238,0.95)";
      for (let l = 0; l < 4; l++) g.fillRect(x + 52 + l * 42, 294, 28, 6);
      g.fillStyle = "rgba(45,34,24,0.82)";
      g.fillRect(x + 42, 398, 172, 18); g.fillRect(x + 58, 416, 140, 62);
      for (let s = 0; s < 3; s++) {
        g.fillRect(x + 48, 326 + s * 24, 160, 5);
        for (let k = 0; k < 9; k++) {
          g.fillStyle = ["#c43a32", "#2b6cb0", "#e8e2d4", "#2f855a", "#d8a45c"][(k + s + i) % 5] ?? "#ffffff";
          g.fillRect(x + 54 + k * 18, 308 + s * 24, 11, 17);
        }
        g.fillStyle = "rgba(45,34,24,0.82)";
      }
      g.strokeStyle = "rgba(225,232,238,0.85)"; g.lineWidth = 4;
      for (const dx of [36, 82, 128, 174, 220]) {
        g.beginPath(); g.moveTo(x + dx, 282); g.lineTo(x + dx, 478); g.stroke();
      }
    }
    return toTexture(c);
  });
}

/** Arena wall above the bowl: suites, ribbon boards, banners, catwalks and
 * lighting rigs, so the Garden does not end in a plain dark shell.
 * Variants carry each venue's own identity (owner 2026-12-28:
 * Barclays wore the Garden's NY court and banners by default):
 * the Garden keeps its blue/orange, Barclays is black-and-white
 * Nets/Liberty, Ashe is navy US Open. */
export type ArenaWallVariant = "garden" | "barclays" | "ashe" | "neutral";
export function arenaWallTexture(
  variant: ArenaWallVariant = "garden",
): THREE.CanvasTexture {
  return cachedLandmarkTexture(`arena-wall-${variant}`, () => {
    const identity = {
      garden: { banners: ["#17456e", "#d96a1e"], words: ["MSG", "NY"],
        sub: "NEW YORK", ribbon: "#0d2c4f", trim: "#d96a1e",
        ribbonText: "MADISON SQUARE GARDEN  ·  NEW YORK  ·  THE GARDEN" },
      barclays: { banners: ["#101114", "#f2f0e9"], words: ["NETS", "BKN"],
        sub: "BROOKLYN", ribbon: "#101114", trim: "#f2f0e9",
        ribbonText: "BARCLAYS CENTER  ·  BROOKLYN NETS  ·  NEW YORK LIBERTY" },
      ashe: { banners: ["#14264a", "#1d4e89"], words: ["US OPEN", "ASHE"],
        sub: "NEW YORK", ribbon: "#14264a", trim: "#7fb2d9",
        ribbonText: "ARTHUR ASHE STADIUM  ·  US OPEN  ·  PRESSURE IS A PRIVILEGE" },
      neutral: { banners: ["#2c3e5a", "#39424a"], words: ["ARENA", "NYC"],
        sub: "NEW YORK", ribbon: "#1d2733", trim: "#c8a45c",
        ribbonText: "ARENA  ·  NEW YORK CITY" },
    }[variant];
    const [c, g] = canvas(1024, 512);
    const rand = rng(1968);
    g.fillStyle = "#232936"; g.fillRect(0, 0, 1024, 512);
    for (let x = 0; x < 1024; x += 64) {
      g.fillStyle = shade("#2b3342", 0.9 + rand() * 0.16); g.fillRect(x + 2, 0, 60, 512);
      g.fillStyle = "rgba(8,12,20,0.65)"; g.fillRect(x, 0, 3, 512);
    }
    // Ceiling catwalks and lamps.
    g.strokeStyle = "rgba(180,190,202,0.55)"; g.lineWidth = 4;
    for (const y of [34, 72]) { g.beginPath(); g.moveTo(0, y); g.lineTo(1024, y); g.stroke(); }
    for (let x = 0; x <= 1024; x += 64) {
      g.beginPath(); g.moveTo(x, 34); g.lineTo(x + 64, 72); g.moveTo(x + 64, 34); g.lineTo(x, 72); g.stroke();
      g.fillStyle = "#fff2cf"; g.beginPath(); g.arc(x + 32, 88, 8, 0, Math.PI * 2); g.fill();
    }
    // Banners in the venue's own colors, generic presentation.
    for (let i = 0; i < 8; i++) {
      const x = 34 + i * 128;
      g.fillStyle = identity.banners[i % 2] ?? "#17456e";
      g.fillRect(x, 104, 72, 132);
      g.fillStyle = variant === "barclays" && i % 2
        ? "rgba(16,17,20,0.9)" : "rgba(255,255,255,0.9)";
      g.fillRect(x + 7, 112, 58, 5); g.fillRect(x + 7, 218, 58, 5);
      g.font = "800 25px Archivo, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(identity.words[i % 2] ?? "", x + 36, 158);
      g.font = "700 13px Archivo, system-ui, sans-serif";
      g.fillText(identity.sub, x + 36, 190);
    }
    // Suites with people and warm glass.
    g.fillStyle = "#101820"; g.fillRect(0, 258, 1024, 112);
    for (let i = 0; i < 8; i++) {
      const x = i * 128 + 10;
      const grad = g.createLinearGradient(0, 270, 0, 360);
      grad.addColorStop(0, "#ffe0ae"); grad.addColorStop(1, "#6e4a2c");
      g.fillStyle = grad; g.fillRect(x, 272, 108, 84);
      g.fillStyle = "rgba(255,252,238,0.95)"; g.fillRect(x + 12, 282, 84, 6);
      for (let k = 0; k < 6; k++) {
        const px = x + 16 + k * 17;
        g.fillStyle = ["#2c3e5a", "#6e2f35", "#e4e0d8", "#24382e"][(k + i) % 4] ?? "#333333";
        g.beginPath(); g.arc(px, 322, 6, 0, Math.PI * 2); g.fill();
        g.fillRect(px - 7, 328, 14, 28);
      }
      g.strokeStyle = "rgba(220,228,238,0.8)"; g.lineWidth = 3;
      g.strokeRect(x, 272, 108, 84);
      g.beginPath(); g.moveTo(x + 54, 272); g.lineTo(x + 54, 356); g.stroke();
    }
    // Ribbon board and concourse fascia.
    g.fillStyle = identity.ribbon; g.fillRect(0, 386, 1024, 58);
    g.fillStyle = identity.trim; g.fillRect(0, 386, 1024, 7); g.fillRect(0, 437, 1024, 7);
    g.fillStyle = "#ffffff"; g.font = "800 30px Archivo, system-ui, sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(identity.ribbonText, 512, 416);
    g.fillStyle = "#39424a"; g.fillRect(0, 452, 1024, 60);
    for (let x = 16; x < 1024; x += 64) { g.fillStyle = "#20262e"; g.fillRect(x, 464, 38, 36); }
    return toTexture(c);
  });
}

/** A polished basketball court: maple boards, painted lanes and lines.
 * Presentation geometry, not a claim about that day's event.
 * The Garden variant is the original; Barclays wears the Nets'
 * black-and-white, and a neutral gym court claims no team. */
export type BasketballCourtVariant = "garden" | "nets" | "neutral";
export function basketballCourtTexture(
  variant: BasketballCourtVariant = "garden",
): THREE.CanvasTexture {
  return cachedLandmarkTexture(`basketball-court-${variant}`, () => {
    const identity = {
      garden: { lane: "#24507f", center: "#24507f", word: "NY",
        wordColor: "#ffb020", baseline: "NEW YORK",
        baselineColor: "rgba(217,106,30,0.92)" },
      nets: { lane: "#101114", center: "#101114", word: "B",
        wordColor: "#f2f0e9", baseline: "BROOKLYN",
        baselineColor: "rgba(16,17,20,0.94)" },
      neutral: { lane: "#31556b", center: "#31556b", word: "",
        wordColor: "#f2f0e9", baseline: "",
        baselineColor: "rgba(49,85,107,0.9)" },
    }[variant];
    const [c, g] = canvas(1024, 548);
    const rand = rng(1946);
    g.fillStyle = "#c89858"; g.fillRect(0, 0, 1024, 548);
    for (let y = 0; y < 548; y += 18) {
      for (let x = -80; x < 1024; x += 160) {
        const ox = x + ((y / 18) % 2) * 80;
        g.fillStyle = shade("#cf9f5e", 0.9 + rand() * 0.16);
        g.fillRect(ox + 1, y + 1, 158, 16);
        g.strokeStyle = "rgba(112,72,34,0.28)"; g.lineWidth = 1;
        for (let k = 0; k < 3; k++) {
          g.beginPath(); g.moveTo(ox + 8, y + 4 + k * 5);
          g.bezierCurveTo(ox + 50, y + 2 + k * 5, ox + 105, y + 8 + k * 5, ox + 152, y + 4 + k * 5); g.stroke();
        }
      }
    }
    const line = (w = 6) => { g.strokeStyle = "#f6f0e2"; g.lineWidth = w; };
    line(8); g.strokeRect(18, 18, 988, 512);
    g.beginPath(); g.moveTo(512, 18); g.lineTo(512, 530); g.stroke();
    g.fillStyle = identity.center; g.beginPath(); g.arc(512, 274, 66, 0, Math.PI * 2); g.fill();
    line(6); g.beginPath(); g.arc(512, 274, 66, 0, Math.PI * 2); g.stroke();
    g.fillStyle = identity.wordColor; g.font = "800 34px Archivo, system-ui, sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    if (identity.word) g.fillText(identity.word, 512, 274);
    for (const side of [0, 1]) {
      const x0 = side ? 1024 : 0, dir = side ? -1 : 1;
      g.fillStyle = identity.lane;
      g.fillRect(side ? 1024 - 218 : 18, 184, 200, 180);
      line(6); g.strokeRect(side ? 1024 - 218 : 18, 184, 200, 180);
      g.beginPath(); g.arc(x0 + dir * 218, 274, 66, 0, Math.PI * 2); g.stroke();
      g.beginPath();
      g.moveTo(x0 + dir * 18, 54); g.lineTo(x0 + dir * 150, 54);
      g.arc(x0 + dir * 92, 274, 238, side ? Math.PI * 1.22 : -Math.PI * 0.22, side ? Math.PI * 0.78 : Math.PI * 0.22, side === 1);
      g.lineTo(x0 + dir * 18, 494); g.stroke();
      g.fillStyle = identity.baselineColor;
      g.font = "800 25px Archivo, system-ui, sans-serif";
      g.save(); g.translate(x0 + dir * 58, 274); g.rotate(side ? Math.PI / 2 : -Math.PI / 2);
      if (identity.baseline) g.fillText(identity.baseline, 0, 0); g.restore();
    }
    return toTexture(c, false);
  });
}


/** A US Open hard court: blue playing surface inside a green
 * surround, doubles and singles sidelines, service boxes and
 * center mark. Drawn at court-plus-runoff proportions; the
 * net, posts and umpire chair are geometry in game.ts. */
export function tennisCourtTexture(): THREE.CanvasTexture {
  return cachedLandmarkTexture("tennis-court", () => {
    const [c, g] = canvas(1024, 512);
    const rand = rng(1968);
    g.fillStyle = "#2e6b46"; g.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = shade("#2e6b46", 0.9 + rand() * 0.2);
      g.fillRect(rand() * 1024, rand() * 512, 3, 2);
    }
    // Blue court field inside the green surround.
    g.fillStyle = "#1d5fa8"; g.fillRect(92, 62, 840, 388);
    for (let i = 0; i < 1800; i++) {
      g.fillStyle = shade("#1d5fa8", 0.94 + rand() * 0.12);
      g.fillRect(92 + rand() * 840, 62 + rand() * 388, 3, 2);
    }
    g.strokeStyle = "#f6f2e8"; g.lineWidth = 7;
    // Doubles sidelines and baselines.
    g.strokeRect(150, 96, 724, 320);
    // Singles sidelines.
    g.beginPath();
    g.moveTo(150, 132); g.lineTo(874, 132);
    g.moveTo(150, 380); g.lineTo(874, 380);
    g.stroke();
    // Service lines and center service line.
    g.beginPath();
    g.moveTo(330, 132); g.lineTo(330, 380);
    g.moveTo(694, 132); g.lineTo(694, 380);
    g.moveTo(330, 256); g.lineTo(694, 256);
    g.stroke();
    // Center marks.
    g.beginPath();
    g.moveTo(150, 256); g.lineTo(168, 256);
    g.moveTo(856, 256); g.lineTo(874, 256);
    g.stroke();
    // Net shadow line across the middle.
    g.fillStyle = "rgba(10,18,28,0.35)"; g.fillRect(506, 62, 12, 388);
    return toTexture(c, false);
  });
}

/** Seat rows with cushions, backs, aisles and a sparse crowd. The mesh's
 * vertex color supplies navy, green or arena blue, so one cached texture
 * serves every bowl without another large canvas. */
export function stadiumSeatTexture(): THREE.CanvasTexture {
  return cachedLandmarkTexture("stadium-seats", () => {
    const [c, g] = canvas(512, 256);
    const rand = rng(1923);
    g.fillStyle = "#777d86"; g.fillRect(0, 0, 512, 256);
    for (let row = 0; row < 8; row++) {
      const y = row * 32;
      g.fillStyle = "#565d66"; g.fillRect(0, y + 24, 512, 8);
      g.fillStyle = "rgba(255,255,255,0.28)"; g.fillRect(0, y + 23, 512, 2);
      for (let x = 4; x < 512; x += 24) {
        if ((x + row * 24) % 192 < 24) {
          g.fillStyle = "#9aa0a6"; g.fillRect(x - 2, y, 24, 32);
          continue;
        }
        g.fillStyle = shade("#d6dbe2", 0.82 + rand() * 0.22);
        g.fillRect(x + 2, y + 3, 18, 17);
        g.fillStyle = "rgba(255,255,255,0.42)"; g.fillRect(x + 4, y + 5, 14, 3);
        g.fillStyle = shade("#aeb6c0", 0.82 + rand() * 0.2);
        g.fillRect(x + 1, y + 19, 20, 7);
        if (rand() < 0.34) {
          const colors = ["#e4e0d8", "#c9a24a", "#8a3a32", "#3a5a74", "#4a4a52", "#d8d2c4"];
          g.fillStyle = colors[Math.floor(rand() * colors.length)] ?? "#e4e0d8";
          g.beginPath(); g.arc(x + 11, y + 8, 4.5, 0, Math.PI * 2); g.fill();
          g.fillRect(x + 5, y + 12, 12, 13);
        }
      }
    }
    return toTexture(c);
  });
}

// ---------------------------------------------------------------------------
// Homes: the finishes a public record implies, drawn once and shared.
// A railroad tenement, a classic six, a postwar parquet box and a new
// glass tower must not share one flat colour and a station floor. These
// are procedural presentations — no listing photo, no Matterport scan,
// no real unit — but the wood, tile, plaster, brick, rug and art change
// with the building's own era, class and seed. One bounded cache for the
// whole family: an evening of going into buildings cannot accumulate
// canvases without limit on a phone (every canvas here is also drawn at
// half size there, like the rest of this file).

const homeTexCache = new Map<string, THREE.CanvasTexture>();
function cachedHomeTexture(key: string, make: () => THREE.CanvasTexture): THREE.CanvasTexture {
  const hit = homeTexCache.get(key);
  if (hit) return hit;
  const tex = make();
  homeTexCache.set(key, tex);
  while (homeTexCache.size > 36) {
    const oldest = homeTexCache.keys().next().value;
    if (!oldest || oldest === key) break;
    homeTexCache.get(oldest)?.dispose();
    homeTexCache.delete(oldest);
  }
  return tex;
}

/** Wood grain inside one board: long streaks, a knot now and then. */
function grain(g: CanvasRenderingContext2D, rand: () => number, x: number, y: number,
  w: number, h: number, vertical = false) {
  for (let i = 0; i < 9; i++) {
    g.strokeStyle = rand() < 0.6 ? `rgba(58,36,18,${0.08 + rand() * 0.16})` : `rgba(255,226,180,${0.06 + rand() * 0.1})`;
    g.lineWidth = 0.7 + rand() * 1.5;
    g.beginPath();
    if (vertical) {
      const gx = x + rand() * w;
      g.moveTo(gx, y);
      g.bezierCurveTo(gx + (rand() - 0.5) * 7, y + h * 0.33, gx + (rand() - 0.5) * 7, y + h * 0.66, gx + (rand() - 0.5) * 5, y + h);
    } else {
      const gy = y + rand() * h;
      g.moveTo(x, gy);
      g.bezierCurveTo(x + w * 0.33, gy + (rand() - 0.5) * 7, x + w * 0.66, gy + (rand() - 0.5) * 7, x + w, gy + (rand() - 0.5) * 5);
    }
    g.stroke();
  }
  if (rand() < 0.3) {
    const kx = x + w * (0.2 + rand() * 0.6), ky = y + h * (0.2 + rand() * 0.6);
    g.strokeStyle = "rgba(52,32,16,0.5)"; g.lineWidth = 1.4;
    g.beginPath(); g.ellipse(kx, ky, vertical ? 3.4 : 6.5, vertical ? 6.5 : 3.4, 0, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "rgba(44,27,14,0.65)";
    g.beginPath(); g.ellipse(kx, ky, 2, 2, 0, 0, Math.PI * 2); g.fill();
  }
}

export type HomeFloorKind = "herringbone" | "parquet" | "plank" | "wideplank" | "darkplank"
  | "hex" | "checker" | "terrazzo" | "marble" | "carpet" | "concrete";

/** One home floor. `variant` picks the stain / stone, so two prewar
 * buildings on the same block do not wear the identical boards. */
export function homeFloorTexture(kind: HomeFloorKind, variant = 0): THREE.CanvasTexture {
  const v = ((variant % 4) + 4) % 4;
  return cachedHomeTexture(`floor:${kind}:${v}`, () => {
    const [c, g] = canvas(512, 512);
    const rand = rng(7100 + v * 131 + kind.length * 977);
    const woods = ["#9a6c40", "#7d5633", "#b08150", "#6b4a2e"];
    const pales = ["#c4a678", "#b99a70", "#cdb088", "#a98a64"];
    const wood = kind === "wideplank" ? (pales[v] ?? "#c4a678")
      : kind === "darkplank" ? (["#5c4030", "#4e3728", "#66503a", "#543b2a"][v] ?? "#5c4030")
      : (woods[v] ?? "#9a6c40");
    if (kind === "plank" || kind === "wideplank" || kind === "darkplank") {
      const rows = kind === "wideplank" ? 6 : 10;
      const rh = 512 / rows;
      for (let r = 0; r < rows; r++) {
        let x = -Math.floor(rand() * 160);
        while (x < 512) {
          const w = 170 + rand() * 210;
          g.fillStyle = shade(wood, 0.86 + rand() * 0.28);
          g.fillRect(x, r * rh, w, rh);
          grain(g, rand, x + 4, r * rh + 3, w - 8, rh - 6);
          g.fillStyle = "rgba(40,25,12,0.75)"; g.fillRect(x + w - 2, r * rh, 2.5, rh);
          x += w;
        }
        g.fillStyle = "rgba(40,25,12,0.8)"; g.fillRect(0, r * rh, 512, 2.5);
        g.fillStyle = "rgba(255,230,190,0.13)"; g.fillRect(0, r * rh + 2.5, 512, 2);
      }
    } else if (kind === "herringbone") {
      g.fillStyle = shade(wood, 0.72); g.fillRect(0, 0, 512, 512);
      const bw = 128, bh = 32;
      for (let row = -2; row < 18; row++) for (let col = -2; col < 10; col++) {
        const vertical = (row + col) % 2 === 0;
        const x = col * 64 + (row % 2) * 32, y = row * 32;
        g.save();
        g.translate(x, y);
        g.rotate(vertical ? Math.PI / 4 : -Math.PI / 4);
        g.fillStyle = shade(wood, 0.84 + rand() * 0.32);
        g.fillRect(-bw / 2, -bh / 2, bw, bh);
        g.strokeStyle = "rgba(40,25,12,0.85)"; g.lineWidth = 2.4;
        g.strokeRect(-bw / 2, -bh / 2, bw, bh);
        grain(g, rand, -bw / 2 + 5, -bh / 2 + 4, bw - 10, bh - 8);
        g.restore();
      }
    } else if (kind === "parquet") {
      // The postwar finger-block square, four directions to a tile.
      const tile = 128;
      for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 4; tx++) {
        const vertical = (tx + ty) % 2 === 0;
        for (let i = 0; i < 6; i++) {
          const s = tile / 6;
          g.fillStyle = shade(wood, 0.82 + rand() * 0.36);
          if (vertical) { g.fillRect(tx * tile + i * s, ty * tile, s, tile); grain(g, rand, tx * tile + i * s + 2, ty * tile + 4, s - 4, tile - 8, true); }
          else { g.fillRect(tx * tile, ty * tile + i * s, tile, s); grain(g, rand, tx * tile + 4, ty * tile + i * s + 2, tile - 8, s - 4); }
          g.fillStyle = "rgba(42,27,13,0.7)";
          if (vertical) g.fillRect(tx * tile + i * s, ty * tile, 2, tile); else g.fillRect(tx * tile, ty * tile + i * s, tile, 2);
        }
        g.strokeStyle = "rgba(36,22,10,0.9)"; g.lineWidth = 3;
        g.strokeRect(tx * tile, ty * tile, tile, tile);
      }
    } else if (kind === "hex") {
      const ground = ["#d9d2c2", "#cfd4d2", "#e2dccb", "#d4c9b8"][v] ?? "#d9d2c2";
      g.fillStyle = "#8d8574"; g.fillRect(0, 0, 512, 512);
      const r = 21, dx = r * 1.5, dy = r * Math.sqrt(3);
      for (let row = -1; row < 16; row++) for (let col = -1; col < 18; col++) {
        const x = col * dx, y = row * dy + (col % 2 ? dy / 2 : 0);
        const accent = rand() < 0.055;
        g.fillStyle = accent ? (["#2f4a44", "#31556b", "#6e2230", "#22262e"][v] ?? "#2f4a44") : shade(ground, 0.92 + rand() * 0.14);
        g.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          const px = x + Math.cos(a) * (r - 2), py = y + Math.sin(a) * (r - 2);
          if (k) g.lineTo(px, py); else g.moveTo(px, py);
        }
        g.closePath(); g.fill();
      }
      speckle(g, rand, 512, 512, 500, 0.1, 2);
    } else if (kind === "checker") {
      const pairs: [string, string][] = [["#e6dfd0", "#2c3138"], ["#ded2bc", "#5a3a2c"], ["#dfe3e2", "#31556b"], ["#e8e2d2", "#3a4a3c"]];
      const [a, b] = pairs[v] ?? pairs[0] as [string, string];
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        g.fillStyle = shade((x + y) % 2 ? b : a, 0.94 + rand() * 0.1);
        g.fillRect(x * 128, y * 128, 128, 128);
        g.strokeStyle = "rgba(60,52,40,0.55)"; g.lineWidth = 3;
        g.strokeRect(x * 128, y * 128, 128, 128);
        g.save(); g.translate(x * 128, y * 128); marbleVeins(g, rand, 128, 128, 4); g.restore();
      }
    } else if (kind === "terrazzo" || kind === "concrete") {
      g.fillStyle = kind === "concrete" ? "#9aa0a2" : (["#c9c0ae", "#bfc2bd", "#d2c6b2", "#b8b4ac"][v] ?? "#c9c0ae");
      g.fillRect(0, 0, 512, 512);
      const chips = ["#6e2230", "#31556b", "#c9a45c", "#3a4a3c", "#e8e2d2", "#4a4238", "#8a5c40"];
      for (let i = 0; i < (kind === "concrete" ? 700 : 2400); i++) {
        g.fillStyle = chips[Math.floor(rand() * chips.length)] ?? "#4a4238";
        g.globalAlpha = kind === "concrete" ? 0.16 + rand() * 0.2 : 0.5 + rand() * 0.5;
        const x = rand() * 512, y = rand() * 512, s = 2 + rand() * 8;
        g.beginPath();
        g.moveTo(x, y); g.lineTo(x + s, y + rand() * 4); g.lineTo(x + s * 0.6, y + s); g.lineTo(x - 2, y + s * 0.7);
        g.closePath(); g.fill();
      }
      g.globalAlpha = 1;
      g.strokeStyle = "rgba(70,64,54,0.6)"; g.lineWidth = 3;
      g.strokeRect(0, 0, 512, 512); g.beginPath(); g.moveTo(256, 0); g.lineTo(256, 512); g.moveTo(0, 256); g.lineTo(512, 256); g.stroke();
    } else if (kind === "marble") {
      g.fillStyle = ["#e3ddd0", "#dcd8d2", "#e8e0d0", "#d4d8da"][v] ?? "#e3ddd0";
      g.fillRect(0, 0, 512, 512);
      for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
        g.save(); g.translate(x * 256, y * 256);
        g.fillStyle = `rgba(120,104,82,${0.04 + rand() * 0.07})`; g.fillRect(0, 0, 256, 256);
        marbleVeins(g, rand, 256, 256, 16);
        g.restore();
        g.strokeStyle = "rgba(96,86,70,0.7)"; g.lineWidth = 3; g.strokeRect(x * 256, y * 256, 256, 256);
      }
    } else {
      // Corridor carpet: a small repeat, worn where feet actually go.
      const base = ["#5a2c34", "#2f4054", "#3c4a3e", "#5c4a34"][v] ?? "#5a2c34";
      g.fillStyle = base; g.fillRect(0, 0, 512, 512);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        g.strokeStyle = "rgba(220,196,150,0.5)"; g.lineWidth = 2;
        g.beginPath();
        g.moveTo(x * 64 + 32, y * 64 + 8); g.lineTo(x * 64 + 56, y * 64 + 32);
        g.lineTo(x * 64 + 32, y * 64 + 56); g.lineTo(x * 64 + 8, y * 64 + 32);
        g.closePath(); g.stroke();
        g.fillStyle = "rgba(220,196,150,0.55)";
        g.beginPath(); g.arc(x * 64 + 32, y * 64 + 32, 4, 0, Math.PI * 2); g.fill();
      }
      speckle(g, rand, 512, 512, 2600, 0.16, 2);
    }
    return toTexture(c);
  });
}

export type HomeWallKind = "plaster" | "wallpaper" | "brick" | "wainscot" | "tile" | "panel" | "glassblock";

/** One home wall: warm plaster, a tenement wallpaper repeat, exposed
 * brick where a conversion would leave it, lobby wainscot and tile. */
export function homeWallTexture(kind: HomeWallKind, variant = 0): THREE.CanvasTexture {
  const v = ((variant % 6) + 6) % 6;
  return cachedHomeTexture(`wall:${kind}:${v}`, () => {
    const [c, g] = canvas(512, 512);
    const rand = rng(9100 + v * 271 + kind.length * 613);
    const plasters = ["#e7ddca", "#dfe0d4", "#e9e2d8", "#d8dee2", "#ead9c8", "#e2d8e0"];
    const base = plasters[v] ?? "#e7ddca";
    if (kind === "brick") {
      g.fillStyle = "#a89880"; g.fillRect(0, 0, 512, 512);
      const bricks = ["#8a4a36", "#7c4434", "#96604a", "#6e4034", "#a06a4e", "#7a5040"];
      const bh = 32, bw = 118;
      for (let row = 0; row < 16; row++) {
        const off = row % 2 ? -bw / 2 : 0;
        for (let x = off; x < 512; x += bw) {
          g.fillStyle = shade(bricks[(v + Math.floor(rand() * 3)) % bricks.length] ?? "#8a4a36", 0.82 + rand() * 0.36);
          g.fillRect(x + 3, row * bh + 3, bw - 6, bh - 6);
          g.fillStyle = "rgba(255,220,190,0.14)"; g.fillRect(x + 3, row * bh + 3, bw - 6, 4);
          g.fillStyle = "rgba(30,16,10,0.22)"; g.fillRect(x + 3, row * bh + bh - 8, bw - 6, 5);
        }
      }
      speckle(g, rand, 512, 512, 1500, 0.14, 2.4);
    } else if (kind === "tile") {
      const grounds = ["#dfe4dc", "#d8e2e6", "#e6ded0", "#d2ddd4", "#e2d8ce", "#dde0e8"];
      g.fillStyle = "#9a9484"; g.fillRect(0, 0, 512, 512);
      const tw = 128, th = 64;
      for (let row = 0; row < 8; row++) {
        const off = row % 2 ? -tw / 2 : 0;
        for (let x = off; x < 512; x += tw) {
          g.fillStyle = shade(grounds[v] ?? "#dfe4dc", 0.93 + rand() * 0.12);
          g.fillRect(x + 3, row * th + 3, tw - 6, th - 6);
          g.fillStyle = "rgba(255,255,255,0.4)"; g.fillRect(x + 8, row * th + 7, tw - 16, 7);
          g.fillStyle = "rgba(70,80,80,0.14)"; g.fillRect(x + 3, row * th + th - 11, tw - 6, 8);
        }
      }
    } else if (kind === "glassblock") {
      g.fillStyle = "#7e8a90"; g.fillRect(0, 0, 512, 512);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const grad = g.createLinearGradient(x * 128, y * 128, x * 128 + 128, y * 128 + 128);
        grad.addColorStop(0, "#cfe0e2"); grad.addColorStop(0.55, "#9fb8bc"); grad.addColorStop(1, "#c2d4d2");
        g.fillStyle = grad; g.fillRect(x * 128 + 6, y * 128 + 6, 116, 116);
        g.strokeStyle = "rgba(255,255,255,0.5)"; g.lineWidth = 3;
        for (let i = 1; i < 5; i++) {
          g.beginPath(); g.arc(x * 128 + 64, y * 128 + 64, i * 13, 0, Math.PI * 2); g.stroke();
        }
      }
    } else if (kind === "panel") {
      // Elevator cab and lobby panelling: book-matched veneer or stone.
      const wood = ["#6b4a30", "#7a5a3c", "#4e3a2c", "#8a6a48", "#5c4a3a", "#39424a"][v] ?? "#6b4a30";
      g.fillStyle = shade(wood, 0.7); g.fillRect(0, 0, 512, 512);
      for (let p = 0; p < 4; p++) {
        g.fillStyle = shade(wood, 0.92 + rand() * 0.18);
        g.fillRect(p * 128 + 5, 5, 118, 502);
        grain(g, rand, p * 128 + 10, 8, 108, 496, true);
        g.strokeStyle = "rgba(24,16,8,0.8)"; g.lineWidth = 4;
        g.strokeRect(p * 128 + 5, 5, 118, 502);
        g.strokeStyle = "rgba(255,224,180,0.22)"; g.lineWidth = 2;
        g.strokeRect(p * 128 + 18, 22, 92, 468);
      }
    } else {
      g.fillStyle = base; g.fillRect(0, 0, 512, 512);
      // Plaster is never one flat tone: trowel clouds and a fine tooth.
      for (let i = 0; i < 90; i++) {
        g.fillStyle = rand() < 0.5 ? "rgba(120,104,80,0.05)" : "rgba(255,252,244,0.07)";
        g.beginPath();
        g.ellipse(rand() * 512, rand() * 512, 30 + rand() * 90, 16 + rand() * 44, rand() * 3, 0, Math.PI * 2);
        g.fill();
      }
      // Faint tooth only: denser speckle streaked into vertical
      // striping down grazing walls at the starting pixel ratio
      // (2026-12-26 retest), the trowel clouds carry the plaster.
      speckle(g, rand, 512, 512, 250, 0.018, 2.4);
      if (kind === "wallpaper") {
        const inks = ["rgba(122,92,58,0.32)", "rgba(63,84,74,0.32)", "rgba(110,58,64,0.3)", "rgba(63,78,104,0.32)", "rgba(140,104,62,0.32)", "rgba(90,72,104,0.3)"];
        g.strokeStyle = inks[v] ?? inks[0] as string;
        g.fillStyle = inks[v] ?? inks[0] as string;
        for (let x = 0; x < 512; x += 64) {
          // A soft wide stripe, never a 2px pinstripe: at the
          // phone's starting pixel ratio the hard line moired
          // into vertical banding at grazing angles and only
          // settled once resolution was earned (2026-12-25).
          // Wider and fainter still after the 2026-12-26
          // fresh-load screenshot, then gone entirely: even a
          // 2% stripe read as vertical banding down the
          // apartment's right wall at the starting pixel
          // ratio. The motif alone carries the wallpaper.
          for (let y = 32; y < 512; y += 86) {
            const cx = x + 32, cy = y + ((x / 64) % 2) * 43;
            g.lineWidth = 2.2;
            g.beginPath();
            g.moveTo(cx, cy - 26); g.bezierCurveTo(cx + 18, cy - 10, cx + 18, cy + 12, cx, cy + 28);
            g.bezierCurveTo(cx - 18, cy + 12, cx - 18, cy - 10, cx, cy - 26);
            g.stroke();
            g.beginPath(); g.arc(cx, cy, 5, 0, Math.PI * 2); g.fill();
            for (const s of [-1, 1]) {
              g.beginPath();
              g.ellipse(cx + s * 17, cy + 14, 9, 4.5, s * 0.7, 0, Math.PI * 2);
              g.stroke();
            }
          }
        }
      }
      if (kind === "wainscot") {
        // The lower wall a lobby or a classic six actually has. The
        // plane is stretched over a whole wall, so the rail sits low.
        const rail = 340;
        g.fillStyle = shade(base, 0.86); g.fillRect(0, rail, 512, 512 - rail);
        g.fillStyle = "#f4eedd"; g.fillRect(0, rail - 10, 512, 14);
        g.fillStyle = "rgba(80,66,48,0.45)"; g.fillRect(0, rail + 4, 512, 4);
        for (let p = 0; p < 4; p++) {
          g.strokeStyle = "rgba(255,250,238,0.9)"; g.lineWidth = 7;
          g.strokeRect(p * 128 + 18, rail + 26, 92, 512 - rail - 52);
          g.strokeStyle = "rgba(80,66,48,0.35)"; g.lineWidth = 2.5;
          g.strokeRect(p * 128 + 26, rail + 34, 76, 512 - rail - 68);
        }
        g.fillStyle = "#efe6d4"; g.fillRect(0, 492, 512, 20);
      }
    }
    return toTexture(c);
  });
}

/** A rug with a border and a field, not a coloured slab. */
export function homeRugTexture(variant = 0): THREE.CanvasTexture {
  const v = ((variant % 8) + 8) % 8;
  return cachedHomeTexture(`rug:${v}`, () => {
    const [c, g] = canvas(512, 384);
    const rand = rng(4300 + v * 389);
    const fields = ["#6e2a30", "#2c4058", "#7a6a4c", "#33473c", "#8a5a3c", "#4a3550", "#9a8a72", "#31556b"];
    const inks = ["#d8b878", "#c8d2da", "#5a2c24", "#d8c9a0", "#2f3a44", "#c9a45c", "#6e2230", "#e0d2b0"];
    const field = fields[v] ?? "#6e2a30", ink = inks[v] ?? "#d8b878";
    g.fillStyle = field; g.fillRect(0, 0, 512, 384);
    g.strokeStyle = ink;
    for (const [inset, width] of [[10, 5], [30, 2.5], [52, 7], [68, 2]] as [number, number][]) {
      g.lineWidth = width; g.strokeRect(inset, inset * 0.78, 512 - inset * 2, 384 - inset * 1.56);
    }
    g.fillStyle = ink;
    for (let x = 42; x < 512; x += 42) for (const y of [30, 354]) {
      g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-7, -7, 14, 14); g.restore();
    }
    for (let y = 42; y < 384; y += 42) for (const x of [30, 482]) {
      g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-7, -7, 14, 14); g.restore();
    }
    if (v % 3 === 2) {
      // A flatweave: bands instead of a medallion.
      for (let y = 84; y < 320; y += 34) {
        g.globalAlpha = 0.55; g.fillRect(76, y, 360, 7); g.globalAlpha = 1;
        for (let x = 92; x < 440; x += 34) {
          g.save(); g.translate(x, y + 18); g.rotate(Math.PI / 4); g.fillRect(-6, -6, 12, 12); g.restore();
        }
      }
    } else {
      g.strokeStyle = ink; g.lineWidth = 4;
      for (const r of [118, 88, 54]) {
        g.beginPath();
        g.moveTo(256, 192 - r * 0.78); g.lineTo(256 + r, 192); g.lineTo(256, 192 + r * 0.78); g.lineTo(256 - r, 192);
        g.closePath(); g.stroke();
      }
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        g.beginPath(); g.arc(256 + Math.cos(a) * 142, 192 + Math.sin(a) * 104, 6, 0, Math.PI * 2); g.fill();
      }
      g.beginPath(); g.arc(256, 192, 17, 0, Math.PI * 2); g.fill();
    }
    speckle(g, rand, 512, 384, 3200, 0.15, 2);
    return toTexture(c, false);
  });
}

/** Nobody's real art: a skyline, a bridge, a botanical, a colour field,
 * a street grid — the kinds of thing New York walls actually carry. */
export function homeArtTexture(variant = 0): THREE.CanvasTexture {
  const v = ((variant % 10) + 10) % 10;
  return cachedHomeTexture(`art:${v}`, () => {
    const [c, g] = canvas(384, 288);
    const rand = rng(6200 + v * 457);
    const skies = ["#d8c9a8", "#b8c9d4", "#e4d6c2", "#c9d2c2", "#dcc4b0"];
    g.fillStyle = skies[v % skies.length] ?? "#d8c9a8"; g.fillRect(0, 0, 384, 288);
    if (v % 5 === 0) {
      const grad = g.createLinearGradient(0, 0, 0, 288);
      grad.addColorStop(0, "#e8b478"); grad.addColorStop(0.6, "#b86a5c"); grad.addColorStop(1, "#3a3550");
      g.fillStyle = grad; g.fillRect(0, 0, 384, 288);
      g.fillStyle = "#f4d9a0"; g.beginPath(); g.arc(80 + rand() * 220, 74, 30, 0, Math.PI * 2); g.fill();
      let x = 0;
      while (x < 384) {
        const w = 18 + rand() * 34, h = 70 + rand() * 150;
        g.fillStyle = shade("#2c2c3c", 0.8 + rand() * 0.5);
        g.fillRect(x, 288 - h, w, h);
        if (rand() < 0.3) g.fillRect(x + w / 2 - 2, 288 - h - 26, 4, 26);
        g.fillStyle = "rgba(255,214,140,0.9)";
        for (let i = 0; i < 26; i++) if (rand() < 0.6) g.fillRect(x + 4 + rand() * (w - 8), 288 - h + 8 + rand() * (h - 16), 3, 4.5);
        x += w + 3;
      }
    } else if (v % 5 === 1) {
      g.fillStyle = "#aebfc6"; g.fillRect(0, 0, 384, 190);
      g.fillStyle = "#5a707c"; g.fillRect(0, 190, 384, 98);
      g.strokeStyle = "#33414c"; g.lineWidth = 7;
      g.beginPath(); g.moveTo(0, 196); g.lineTo(384, 196); g.stroke();
      for (const tx of [92, 292]) {
        g.fillStyle = "#4a4238"; g.fillRect(tx - 15, 46, 30, 160);
        g.fillStyle = "#aebfc6";
        g.beginPath(); g.moveTo(tx - 8, 196); g.lineTo(tx - 8, 110); g.quadraticCurveTo(tx, 82, tx + 8, 110); g.lineTo(tx + 8, 196); g.closePath(); g.fill();
      }
      g.strokeStyle = "rgba(40,50,60,0.85)"; g.lineWidth = 3;
      g.beginPath(); g.moveTo(0, 150); g.quadraticCurveTo(46, 190, 92, 50);
      g.quadraticCurveTo(192, 205, 292, 50); g.quadraticCurveTo(338, 190, 384, 150); g.stroke();
      g.lineWidth = 1.4;
      for (let x = 104; x < 286; x += 14) {
        const t = (x - 92) / 200, y = 50 + Math.sin(t * Math.PI) * 128;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x, 196); g.stroke();
      }
    } else if (v % 5 === 2) {
      g.fillStyle = "#ece4d2"; g.fillRect(0, 0, 384, 288);
      g.strokeStyle = "#3c4a38"; g.lineWidth = 3.5;
      for (let s = 0; s < 5; s++) {
        const bx = 70 + s * 62 + rand() * 18;
        g.beginPath(); g.moveTo(bx, 288);
        g.bezierCurveTo(bx - 24, 200, bx + 30, 130, bx + (rand() - 0.5) * 60, 44 + rand() * 50);
        g.stroke();
        for (let i = 0; i < 9; i++) {
          const t = i / 9, x = bx + Math.sin(t * 5 + s) * 22, y = 270 - t * 205;
          g.fillStyle = shade("#4a6a4c", 0.8 + rand() * 0.5);
          g.beginPath(); g.ellipse(x + (i % 2 ? 20 : -20), y, 24, 8.5, i % 2 ? -0.55 : 0.55 + Math.PI, 0, Math.PI * 2); g.fill();
        }
      }
    } else if (v % 5 === 3) {
      const blocks = [["#c46a3a", "#31556b", "#c9a45c"], ["#6e2230", "#d8c9a8", "#2f4a44"], ["#2c3138", "#c46a3a", "#e4d6c2"]];
      const set = blocks[v % blocks.length] ?? blocks[0] as string[];
      g.fillStyle = set[2] ?? "#c9a45c"; g.fillRect(0, 0, 384, 288);
      g.fillStyle = set[0] ?? "#c46a3a"; g.fillRect(34, 30, 190, 150);
      g.fillStyle = set[1] ?? "#31556b";
      g.beginPath(); g.arc(272, 178, 82, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#22262e"; g.lineWidth = 6;
      g.beginPath(); g.moveTo(20, 262); g.bezierCurveTo(130, 190, 220, 300, 366, 210); g.stroke();
      speckle(g, rand, 384, 288, 900, 0.1, 2);
    } else {
      // A street grid, the way this city gets framed.
      g.fillStyle = "#e6dfcc"; g.fillRect(0, 0, 384, 288);
      g.fillStyle = "#9db8c2";
      g.beginPath(); g.moveTo(0, 288); g.lineTo(0, 210); g.bezierCurveTo(120, 180, 180, 240, 384, 200); g.lineTo(384, 288); g.closePath(); g.fill();
      g.fillStyle = "#7d9a72"; g.fillRect(150, 26, 62, 128);
      g.strokeStyle = "rgba(90,80,62,0.75)"; g.lineWidth = 2;
      for (let x = 12; x < 384; x += 24) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x - 30, 230); g.stroke(); }
      for (let y = 10; y < 230; y += 17) { g.beginPath(); g.moveTo(0, y); g.lineTo(384, y - 14); g.stroke(); }
      g.strokeStyle = "#b86a3c"; g.lineWidth = 5;
      g.beginPath(); g.moveTo(40, 288); g.lineTo(300, 0); g.stroke();
      g.fillStyle = "#6e2230"; g.beginPath(); g.arc(196, 128, 7, 0, Math.PI * 2); g.fill();
    }
    return toTexture(c, false);
  });
}

/** Kitchen backsplash and bath tile, era by era. */
export function homeTileTexture(variant = 0): THREE.CanvasTexture {
  const v = ((variant % 6) + 6) % 6;
  return cachedHomeTexture(`tile:${v}`, () => {
    const [c, g] = canvas(384, 256);
    const rand = rng(8100 + v * 313);
    const grounds = ["#e8ece6", "#31556b", "#dfe4dc", "#2f4a44", "#e2d4c2", "#39424a"];
    g.fillStyle = v % 2 ? "#20262c" : "#a49a86"; g.fillRect(0, 0, 384, 256);
    const tw = v % 3 === 2 ? 48 : 96, th = v % 3 === 2 ? 48 : 42;
    for (let row = 0; row * th < 256; row++) {
      const off = row % 2 && v % 3 !== 2 ? -tw / 2 : 0;
      for (let x = off; x < 384; x += tw) {
        g.fillStyle = shade(grounds[v] ?? "#e8ece6", 0.9 + rand() * 0.2);
        g.fillRect(x + 2.5, row * th + 2.5, tw - 5, th - 5);
        g.fillStyle = "rgba(255,255,255,0.34)"; g.fillRect(x + 7, row * th + 6, tw - 14, 6);
        if (v === 4 && rand() < 0.4) {
          g.strokeStyle = "rgba(140,96,62,0.6)"; g.lineWidth = 2;
          g.beginPath(); g.arc(x + tw / 2, row * th + th / 2, 9, 0, Math.PI * 2); g.stroke();
        }
      }
    }
    return toTexture(c);
  });
}
