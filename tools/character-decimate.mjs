// Character asset pipeline, step 2: LOD decimation + data emission.
//
// Reads step 1's transformed sculpt JSON, decimates each body/hair set
// to its LOD triangle budget with meshoptimizer (MIT, already a
// dependency), and emits client/src/characterSculpt.ts: quantized,
// base64-packed vertex/index data the runtime decodes once. Face and
// hands are expanded in the simplifier's error space so the triangle
// budget is spent where a player actually looks; eyes and eyebrows
// decimate separately so they cannot starve the body.
//
// Usage: bun tools/character-decimate.mjs <sculpt.json> <out.ts>
import { MeshoptSimplifier } from "../node_modules/meshoptimizer/index.module.js";
import { readFileSync, writeFileSync } from "node:fs";

await MeshoptSimplifier.ready;
MeshoptSimplifier.useExperimentalFeatures = true;

const data = JSON.parse(readFileSync(process.argv[2] ?? "/tmp/sculpt-full.json", "utf8"));
const outPath = process.argv[3] ?? new URL("../client/src/characterSculpt.ts", import.meta.url).pathname;

const PALETTES = ["coat", "coatDark", "shirt", "pants", "skin", "hair", "shoes",
  "accent", "bag", "forearm", "shin", "sole", "dark", "lip", "eyeWhite", "iris"];
const GARMENTS = ["none", "coatShell", "sleeveUpper", "sleeveFore",
  "pantsShell", "shinShell", "shoe"];
const BONES = ["hips", "torso", "head", "armL", "elbowL", "handL", "armR",
  "elbowR", "handR", "legL", "kneeL", "footL", "legR", "kneeR", "footR",
  "hair0", "hair1", "hair2", "hair3", "hair4", "hair5", "pack", "toteHand",
  "toteSide", "scarf", "skirt", "shirt", "beard", "glasses"];
const REGIONS = ["torso", "pelvis", "upperArmL", "upperArmR", "foreArmL", "foreArmR",
  "handL", "handR", "thighL", "thighR", "shinL", "shinR", "footL", "footR",
  "head", "neck", "eyes", "brows", "hair"];
function regionOf(v) {
  if (v.kind === "eyes") return "eyes";
  if (v.kind === "brows") return "brows";
  if (v.kind === "hair") return "hair";
  const dom = v.dom ?? "";
  const side = dom.endsWith("_l") ? "L" : "R";
  if (dom.startsWith("upperarm") || dom.startsWith("clavicle")) return `upperArm${side}`;
  if (dom.startsWith("lowerarm")) return `foreArm${side}`;
  if (/^(hand|index|middle|pinky|ring|thumb)/.test(dom)) return `hand${side}`;
  if (dom.startsWith("thigh")) return `thigh${side}`;
  if (dom.startsWith("calf")) return `shin${side}`;
  if (dom.startsWith("foot") || dom.startsWith("ball")) return `foot${side}`;
  if (dom.startsWith("Head")) return "head";
  if (dom.startsWith("neck")) return "neck";
  if (dom === "pelvis" || dom === "root" || dom === "spine_01") return "pelvis";
  return "torso";
}

const palettes = [...new Set(Object.values(data).flatMap(d => d.verts.map(v => v.palette)))];
const garments = [...new Set(Object.values(data).flatMap(d => d.verts.map(v => v.garment)))];
const doms = [...new Set(Object.values(data).flatMap(d => d.verts.map(v => v.dom)))];

function decimate(src, targetTris, emphasizeFace = false) {
  const verts = src.verts;
  const pos = new Float32Array(verts.length * 3);
  const attr = new Float32Array(verts.length * 6);
  verts.forEach((v, i) => {
    let p = v.p;
    if (emphasizeFace && v.p[1] > 1.50 && Math.abs(v.p[0]) < 0.12) {
      p = [v.p[0] * 3.2, 1.60 + (v.p[1] - 1.60) * 3.2, v.p[2] * 3.2];
    } else if (emphasizeFace && /^(hand|index|middle|pinky|ring|thumb)/.test(v.dom ?? "")) {
      p = [v.p[0] * 1.8, v.p[1] * 1.8, v.p[2] * 1.8];
    }
    pos.set(p, i * 3);
    attr.set([...v.n, palettes.indexOf(v.palette) * 0.35,
      garments.indexOf(v.garment) * 0.35, doms.indexOf(v.dom) * 0.12], i * 6);
  });
  const idx = new Uint32Array(src.tris.flat());
  const [out, err] = MeshoptSimplifier.simplifyWithAttributes(
    idx, pos, 3, attr, 6, [0.6, 0.6, 0.6, 1.0, 1.0, 0.5], null,
    targetTris * 3, 1.0, []);
  const tris = [];
  for (let i = 0; i < out.length; i += 3) tris.push([out[i], out[i + 1], out[i + 2]]);
  const used = [...new Set(out)].sort((a, b) => a - b);
  const remap = new Map(used.map((v, i) => [v, i]));
  return {
    verts: used.map(i => verts[i]),
    tris: tris.map(t => t.map(i => remap.get(i))),
    err,
  };
}

function splitKind(src, kind) {
  const tris = src.tris.filter(t => src.verts[t[0]].kind === kind);
  const used = [...new Set(tris.flat())].sort((a, b) => a - b);
  const remap = new Map(used.map((v, i) => [v, i]));
  return { verts: used.map(i => src.verts[i]), tris: tris.map(t => t.map(i => remap.get(i))) };
}

const sets = {};
function bodySet(sex, name, targets) {
  let verts = [], tris = [];
  for (const kind of ["body", "eyes", "brows"]) {
    const r = decimate(splitKind(data[sex], kind), targets[kind],
      kind === "body" && name !== "far");
    const off = verts.length;
    verts.push(...r.verts);
    tris.push(...r.tris.map(t => t.map(i => i + off)));
    console.log(sex, name, kind, r.verts.length, "verts", r.tris.length, "tris");
  }
  sets[`${sex}${name[0].toUpperCase()}${name.slice(1)}`] = { verts, tris };
}
bodySet("man", "near", { body: 2600, eyes: 170, brows: 190 });
bodySet("woman", "near", { body: 2600, eyes: 170, brows: 190 });
bodySet("man", "mid", { body: 1050, eyes: 85, brows: 90 });
bodySet("woman", "mid", { body: 1050, eyes: 85, brows: 90 });
bodySet("man", "far", { body: 900, eyes: 50, brows: 60 });

const HAIR_SETS = [
  ["Hair_SimpleParted", "hairSimple", 380, 190],
  ["Hair_Long", "hairLong", 600, 240],
  ["Hair_Buns", "hairBuns", 600, 240],
  ["Hair_Buzzed", "hairBuzzed", 240, 120],
  ["Hair_Beard", "beard", 260, 120],
];
for (const [file, name, near, mid] of HAIR_SETS) {
  for (const [suffix, target] of [["Near", near], ["Mid", mid]]) {
    const r = decimate(data[file], target);
    sets[`${name}${suffix}`] = r;
    console.log(name, suffix, r.verts.length, "verts", r.tris.length, "tris");
  }
}

// Quantized packing: 22 bytes/vertex.
// pos int16 x3 (1/16000 m), normal int8 x3, uv uint8 x2,
// palette/garment/region uint8, bone indices uint8 x4, weights uint8 x4.
function pack({ verts, tris }) {
  const buf = Buffer.alloc(verts.length * 22);
  verts.forEach((v, i) => {
    const o = i * 22;
    for (let k = 0; k < 3; k++) {
      buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v.p[k] * 16000))), o + k * 2);
      buf.writeInt8(Math.max(-127, Math.min(127, Math.round(v.n[k] * 127))), o + 6 + k);
    }
    buf.writeUInt8(Math.round(Math.min(1, Math.max(0, ((v.uv[0] % 1) + 1) % 1)) * 255), o + 9);
    buf.writeUInt8(Math.round(Math.min(1, Math.max(0, ((v.uv[1] % 1) + 1) % 1)) * 255), o + 10);
    buf.writeUInt8(Math.max(0, PALETTES.indexOf(v.palette)), o + 11);
    buf.writeUInt8(Math.max(0, GARMENTS.indexOf(v.garment)), o + 12);
    buf.writeUInt8(Math.max(0, REGIONS.indexOf(regionOf(v))), o + 13);
    const bones = Object.entries(v.bones).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = bones.reduce((s, [, w]) => s + w, 0) || 1;
    for (let k = 0; k < 4; k++) {
      const [name, w] = bones[k] ?? ["hips", 0];
      buf.writeUInt8(Math.max(0, BONES.indexOf(name)), o + 14 + k);
      buf.writeUInt8(Math.round((w / total) * 255), o + 18 + k);
    }
  });
  const idx = Buffer.alloc(tris.length * 3 * 2);
  tris.flat().forEach((v, i) => idx.writeUInt16LE(v, i * 2));
  return { v: buf.toString("base64"), t: idx.toString("base64"), n: verts.length };
}

const lines = [];
for (const [name, set] of Object.entries(sets)) {
  const p = pack(set);
  lines.push(`  ${name}: { n: ${p.n}, v: "${p.v}", t: "${p.t}" },`);
  console.log(name, "packed", p.v.length + p.t.length, "b64 chars");
}
const ts = `// GENERATED by tools/character-pipeline.py + tools/character-decimate.mjs.
// Do not edit by hand; rerun the pipeline (see DATA-SOURCES.md).
//
// Sculpted character bodies, eyes, eyebrows, hairstyles and beard,
// derived from Quaternius "Universal Base Characters" (free Standard
// pack), dedicated to the public domain under CC0 1.0 Universal:
// https://quaternius.com/packs/universalbasecharacters.html
// Transformed onto this game's skeleton and proportions, classified
// by palette/garment/region, and decimated to the LOD budgets.
// Vertex stride 22 bytes: pos int16x3 (1/16000 m), normal int8x3,
// uv uint8x2, palette/garment/region uint8, bone uint8x4, weight uint8x4.

export interface SculptSet { n: number; v: string; t: string }

export const SCULPT_SETS: Record<string, SculptSet> = {
${lines.join("\n")}
};
`;
writeFileSync(outPath, ts);
console.log("wrote", outPath, ts.length, "bytes");
