// People: a sculpted body wearing clothes, not primitives in a trench
// coat. The bodies, eyes, eyebrows, hairstyles and beard are sculpted
// meshes derived from Quaternius "Universal Base Characters" (CC0
// 1.0; provenance and pipeline in DATA-PLAN.md and tools/), softened
// from superhero proportions, decimated to the LOD budgets, and
// dressed at runtime with garment shells offset from the body surface
// so a jacket drapes like cloth instead of tracing muscle. Faces are
// modeled — eyes, brows, nose, lips, ears — never a painted patch.
// The lofts below remain for animals and soft accessories (backpack,
// scarf, coat skirt) that want a profile, not a sculpt.

import * as THREE from "three";
import {
  CHARACTER_PARTS, PALETTE_SLOTS, VAT_CLIPS, characterClipPose,
  characterPartVisible, paletteSlotIndex, vatLayout,
  type CharacterVariant, type PaletteSlot,
} from "./characterLod";
import { SCULPT_SETS } from "./characterSculpt";

export interface ProfileRing {
  y: number;
  /** Half width, shoulder to shoulder. */
  rx: number;
  /** Half depth, chest to back. */
  rz: number;
  /** Forward shift of the section: a chest sits ahead of a waist. */
  z?: number;
  x?: number;
}

interface LoftOptions {
  segments?: number;
  /** Super-ellipse exponent. 1 is an ellipse; lower is fuller, with
   * flatter fronts and more definite corners. */
  fullness?: number;
  capTop?: boolean;
  capBottom?: boolean;
}

/** One lofted surface. The UV seam is at the centre of the back, u runs
 * around the body (0.5 is the chest) and v follows the profile, so a
 * clothing texture wraps a person the way it wraps a cylinder. */
export function profileGeometry(rings: ProfileRing[], options: LoftOptions = {}): THREE.BufferGeometry {
  const segments = options.segments ?? 20;
  const fullness = options.fullness ?? 0.82;
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const y0 = rings[0]?.y ?? 0;
  const y1 = rings[rings.length - 1]?.y ?? 1;
  const span = Math.abs(y1 - y0) || 1;
  const shaped = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), fullness);
  rings.forEach((ring) => {
    for (let i = 0; i <= segments; i++) {
      // Start at the back (-z) and walk around, so the seam and any
      // texture join live where a jacket's own centre seam does.
      const a = -Math.PI / 2 + (i / segments) * Math.PI * 2;
      pos.push(
        (ring.x ?? 0) + shaped(Math.cos(a)) * ring.rx,
        ring.y,
        (ring.z ?? 0) + shaped(Math.sin(a)) * ring.rz,
      );
      uv.push(i / segments, Math.abs(ring.y - y0) / span);
    }
  });
  const stride = segments + 1;
  // A limb's profile runs downward from its joint; the same triangle
  // order would face it inside out, so winding follows the profile.
  const descending = y1 < y0;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < segments; i++) {
      const a = r * stride + i;
      const b = a + stride;
      if (descending) index.push(a, a + 1, b, b, a + 1, b + 1);
      else index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const cap = (ring: ProfileRing, ringIndex: number, up: boolean) => {
    const centre = pos.length / 3;
    pos.push(ring.x ?? 0, ring.y + (up ? 0.012 : -0.012), ring.z ?? 0);
    uv.push(0.5, up ? 1 : 0);
    for (let i = 0; i < segments; i++) {
      const a = ringIndex * stride + i;
      if (up) index.push(a, centre, a + 1);
      else index.push(a, a + 1, centre);
    }
  };
  const first = rings[0];
  const last = rings[rings.length - 1];
  // Rings may run downward (a limb); a cap is "up" only when it closes
  // the higher end, whichever end of the profile that is.
  if (first && (options.capBottom ?? true)) cap(first, 0, first.y > (last?.y ?? first.y));
  if (last && (options.capTop ?? true)) cap(last, rings.length - 1, last.y > (first?.y ?? last.y));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/** A jacketed torso, hem at y=0 to the neck opening at y=0.70. The
 * numbers are a person, not a barrel — and, after the phone gate
 * read the first cut as the same mannequin, a person whose outline
 * survives a phone screen: a real waist (5.5 cm narrower than the
 * chest on each side), a chest that is deeper than the waist and
 * sits forward, a shoulder line that is unmistakably the widest
 * thing on the body, then the trapezius slopes in to a neck a
 * collar can stand around. Same rings, same triangles; the shape
 * is the upgrade. */
export function torsoGeometry(segments = 22): THREE.BufferGeometry {
  return profileGeometry([
    { y: 0.0, rx: 0.168, rz: 0.114, z: -0.002 },
    { y: 0.035, rx: 0.165, rz: 0.112, z: -0.002 },
    { y: 0.11, rx: 0.148, rz: 0.102 },
    { y: 0.19, rx: 0.143, rz: 0.101, z: 0.002 },
    { y: 0.28, rx: 0.156, rz: 0.112, z: 0.006 },
    { y: 0.38, rx: 0.17, rz: 0.121, z: 0.009 },
    { y: 0.47, rx: 0.178, rz: 0.118, z: 0.006 },
    { y: 0.535, rx: 0.184, rz: 0.11, z: 0.002 },
    { y: 0.585, rx: 0.168, rz: 0.1 },
    { y: 0.625, rx: 0.14, rz: 0.089, z: -0.002 },
    { y: 0.66, rx: 0.096, rz: 0.075, z: -0.003 },
    { y: 0.685, rx: 0.062, rz: 0.058, z: -0.003 },
  ], { segments, fullness: 0.78 });
}

/** Jeans over hips: belt line, hip bones, the seat, and a taper into the
 * thighs instead of a ball the legs are stuck into. y=0 is the hip
 * joint line; the belt sits at +0.13. */
export function pelvisGeometry(segments = 20): THREE.BufferGeometry {
  return profileGeometry([
    { y: -0.165, rx: 0.11, rz: 0.082, z: -0.004 },
    { y: -0.11, rx: 0.143, rz: 0.098, z: -0.009 },
    { y: -0.04, rx: 0.163, rz: 0.111, z: -0.011 },
    { y: 0.03, rx: 0.166, rz: 0.111, z: -0.007 },
    { y: 0.09, rx: 0.156, rz: 0.104, z: -0.003 },
    { y: 0.135, rx: 0.146, rz: 0.097 },
  ], { segments, fullness: 0.78 });
}

/** One limb segment hanging from its joint: cloth with a body in it.
 * `bulge` is where the muscle (or the sleeve's drape) is fullest, as a
 * fraction of the length; the joint end is rounded in, the far end
 * narrows to the next joint instead of ending in a ball of its own. */
export function limbGeometry(
  length: number, rTop: number, rBottom: number,
  options: { bulge?: number; fullness?: number; segments?: number; depth?: number } = {},
): THREE.BufferGeometry {
  const bulge = options.bulge ?? 0.3;
  const depth = options.depth ?? 1.04;
  const at = (t: number, f: number): ProfileRing => {
    const r = (rTop + (rBottom - rTop) * Math.pow(Math.max(0, t), 1.25)) * f; // clamped: the joint ring sits above t=0
    return { y: -length * t, rx: r * 0.94, rz: r * depth };
  };
  // The ends overlap the neighbouring segment instead of tapering
  // away from it: a sleeve that ends in a point at the elbow is an
  // arm that reads disconnected the moment it swings (the owner's
  // running-arms report), on the skinned body and the instanced
  // crowd alike. Fullness at both joints, taper between them.
  return profileGeometry([
    at(-0.07, 0.88),
    at(0.02, 1.0),
    at(bulge, 1.09),
    at(Math.min(0.86, bulge + 0.36), 0.96),
    at(0.96, 0.98),
    at(1.05, 0.86),
  ], { segments: options.segments ?? 14, fullness: options.fullness ?? 0.9 });
}

/** A backpack with corners: a flat back against the jacket, a fuller
 * outer face, a lid that rounds over and a base that sags a little.
 * Centred on its own middle; -z is the face the street sees. */
export function backpackGeometry(segments = 18): THREE.BufferGeometry {
  return profileGeometry([
    { y: -0.245, rx: 0.12, rz: 0.068, z: -0.006 },
    { y: -0.205, rx: 0.148, rz: 0.086, z: -0.01 },
    { y: -0.1, rx: 0.157, rz: 0.093, z: -0.012 },
    { y: 0.05, rx: 0.155, rz: 0.091, z: -0.01 },
    { y: 0.17, rx: 0.145, rz: 0.084, z: -0.006 },
    { y: 0.228, rx: 0.12, rz: 0.07 },
    { y: 0.26, rx: 0.082, rz: 0.05, z: 0.004 },
  ], { segments, fullness: 0.58 });
}

/** Long hair as a fall, not a capsule: full at the crown, lying flatter
 * against the back, and tapering to uneven ends below the shoulders.
 * y=0 is the centre of the head. */
export function longHairGeometry(segments = 16): THREE.BufferGeometry {
  return profileGeometry([
    { y: 0.13, rx: 0.062, rz: 0.06, z: -0.026 },
    { y: 0.06, rx: 0.096, rz: 0.078, z: -0.04 },
    { y: -0.04, rx: 0.104, rz: 0.072, z: -0.052 },
    { y: -0.18, rx: 0.1, rz: 0.062, z: -0.064 },
    { y: -0.33, rx: 0.09, rz: 0.052, z: -0.07 },
    { y: -0.46, rx: 0.072, rz: 0.04, z: -0.072 },
    { y: -0.55, rx: 0.042, rz: 0.026, z: -0.07 },
  ], { segments, fullness: 0.74 });
}

/** The nape of a short haircut: hair that ends in a taper at the neck
 * instead of a helmet rim running level all the way round. y=0 is the
 * centre of the head, and only the back of it is meant to show. */
export function napeGeometry(segments = 16): THREE.BufferGeometry {
  return profileGeometry([
    { y: -0.17, rx: 0.042, rz: 0.028, z: -0.07 },
    { y: -0.11, rx: 0.076, rz: 0.048, z: -0.07 },
    { y: -0.03, rx: 0.09, rz: 0.062, z: -0.06 },
    { y: 0.04, rx: 0.093, rz: 0.072, z: -0.044 },
    { y: 0.095, rx: 0.084, rz: 0.068, z: -0.03 },
  ], { segments, fullness: 0.8 });
}

/** The head, lofted like the torso instead of stacked spheres.
 * The Phase D gate's "weirdly puffy" faces were arithmetic: a
 * 0.13 m skull sphere plus a jaw sphere plus cheek/brow/chin balls
 * made a head 23 cm wide and 35 cm tall on a 1.78 m body — five
 * heads tall, chibi proportions no texture could rescue. This is
 * one surface at human measure: 15.6 cm across the temples, 24 cm
 * chin to crown (seven and a half heads), a jaw that tapers to a
 * chin, cheekbones as a ring change rather than glued-on balls,
 * and a flatter face plane (super-ellipse sections, forward-shifted
 * at brow and cheek, falling back at the mouth). y=0 is the head
 * centre the pose code already uses (1.64 m in bind pose). */
export function headGeometry(segments = 18): THREE.BufferGeometry {
  return profileGeometry([
    { y: -0.118, rx: 0.03, rz: 0.04, z: 0.014 },
    { y: -0.104, rx: 0.048, rz: 0.056, z: 0.01 },
    { y: -0.082, rx: 0.06, rz: 0.066, z: 0.006 },
    { y: -0.052, rx: 0.068, rz: 0.074, z: 0.004 },
    { y: -0.018, rx: 0.074, rz: 0.08, z: 0.002 },
    { y: 0.018, rx: 0.078, rz: 0.084, z: 0 },
    { y: 0.052, rx: 0.077, rz: 0.086, z: -0.004 },
    { y: 0.084, rx: 0.07, rz: 0.08, z: -0.008 },
    { y: 0.108, rx: 0.054, rz: 0.064, z: -0.01 },
    { y: 0.124, rx: 0.03, rz: 0.04, z: -0.01 },
  ], { segments, fullness: 0.82 });
}

/** The painted-face patch, curved to the lofted head and a hair
 * proud of it. Relative to the head centre; the near body
 * translates it into bind pose, the far crowd instances it as-is. */

// ---------------------------------------------------------------------------
// One skeleton, three renderings
//
// A single skeleton (hips, torso, head, two-segment arms and legs
// with hands and feet, plus variant bones for hair and accessories)
// is posed by the clocks the game already has — the player's
// walk/run/jump/climb/swim/sit/drive/social code rotates these bones
// exactly where it rotated groups, a near pedestrian's bones take the
// street pose, and the mid ring's idle/walk/run cycles are baked
// from the same skeleton into a vertex-animation texture. Geometry
// is merged once and shared: palette-index vertices pick their
// colour from uniforms (near) or per-instance attributes (mid), so
// variety costs no extra draw calls and changing LOD never changes
// clothes. The same sculpted person at three budgets
// (characterLod.ts).

export const CHARACTER_BONES = [
  "hips", "torso", "head",
  "armL", "elbowL", "handL", "armR", "elbowR", "handR",
  "legL", "kneeL", "footL", "legR", "kneeR", "footR",
  "hair0", "hair1", "hair2", "hair3", "hair4", "hair5",
  "pack", "toteHand", "toteSide", "scarf", "skirt", "shirt",
  "beard", "glasses",
] as const;
export type CharacterBoneName = (typeof CHARACTER_BONES)[number];
const boneIndex = (name: CharacterBoneName): number => CHARACTER_BONES.indexOf(name);

/** Bind-pose joint positions (metres, feet at y=0, facing +z) and
 * parents, fitted to the sculpted bodies (crown ~1.76 m, shoulder
 * joints at 1.45, hips at 0.94) and matched by the far instanced
 * crowd and simplePerson pivots, so every pose clock lands on the
 * same body at every LOD. */
const BONE_BIND: Record<CharacterBoneName, {
  parent: CharacterBoneName | null; x: number; y: number; z: number;
}> = {
  hips: { parent: null, x: 0, y: 0.94, z: 0 },
  torso: { parent: "hips", x: 0, y: 0.05, z: 0 },
  head: { parent: "torso", x: 0, y: 0.56, z: 0 },
  armL: { parent: "torso", x: -0.2, y: 0.46, z: 0 },
  elbowL: { parent: "armL", x: 0, y: -0.27, z: 0 },
  handL: { parent: "elbowL", x: 0, y: -0.26, z: 0 },
  armR: { parent: "torso", x: 0.2, y: 0.46, z: 0 },
  elbowR: { parent: "armR", x: 0, y: -0.27, z: 0 },
  handR: { parent: "elbowR", x: 0, y: -0.26, z: 0 },
  legL: { parent: "hips", x: -0.11, y: -0.02, z: 0 },
  kneeL: { parent: "legL", x: 0, y: -0.43, z: 0 },
  footL: { parent: "kneeL", x: 0, y: -0.43, z: 0 },
  legR: { parent: "hips", x: 0.11, y: -0.02, z: 0 },
  kneeR: { parent: "legR", x: 0, y: -0.43, z: 0 },
  footR: { parent: "kneeR", x: 0, y: -0.43, z: 0 },
  hair0: { parent: "head", x: 0, y: 0.11, z: 0 },
  hair1: { parent: "head", x: 0, y: 0.11, z: 0 },
  hair2: { parent: "head", x: 0, y: 0.11, z: 0 },
  hair3: { parent: "head", x: 0, y: 0.11, z: 0 },
  hair4: { parent: "head", x: 0, y: 0.11, z: 0 },
  hair5: { parent: "head", x: 0, y: 0.11, z: 0 },
  pack: { parent: "torso", x: 0, y: 0.21, z: -0.2 },
  toteHand: { parent: "handR", x: 0.05, y: -0.2, z: 0 },
  toteSide: { parent: "torso", x: 0.27, y: 0.05, z: 0 },
  scarf: { parent: "torso", x: 0, y: 0.53, z: -0.01 },
  skirt: { parent: "hips", x: 0, y: 0.1, z: 0 },
  shirt: { parent: "torso", x: 0, y: 0.41, z: 0.1 },
  beard: { parent: "head", x: 0, y: 0.11, z: 0 },
  glasses: { parent: "head", x: 0, y: 0.11, z: 0 },
};

export interface CharacterSkeleton {
  root: THREE.Bone;
  bones: Record<CharacterBoneName, THREE.Bone>;
  skeleton: THREE.Skeleton;
}

/** A fresh skeleton in bind pose. The caller adds `root` to the
 * character group and binds the shared geometries to `skeleton`;
 * variant bones scale to nothing for hair/accessories not worn. */
export function createCharacterSkeleton(): CharacterSkeleton {
  const bones = {} as Record<CharacterBoneName, THREE.Bone>;
  for (const name of CHARACTER_BONES) {
    const bind = BONE_BIND[name];
    const bone = new THREE.Bone();
    bone.name = name;
    bone.rotation.order = "YXZ";
    bone.position.set(bind.x, bind.y, bind.z);
    bones[name] = bone;
  }
  for (const name of CHARACTER_BONES) {
    const parent = BONE_BIND[name].parent;
    if (parent) bones[parent].add(bones[name]);
  }
  // The street pose's resting arm roll, so a bind-pose person stands
  // like a person and not a T-pose mannequin.
  // Hand bones take XYZ order so a grip pose can pitch the fingers
  // over a bar and pronate about the forearm axis (local y) in one
  // rotation.set; every other hand pose writes x alone.
  bones.handL.rotation.order = "XYZ";
  bones.handR.rotation.order = "XYZ";
  bones.armL.rotation.z = -0.04;
  bones.armR.rotation.z = 0.04;
  bones.elbowL.rotation.x = -0.14;
  bones.elbowR.rotation.x = -0.14;
  bones.hips.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(CHARACTER_BONES.map((name) => bones[name]));
  return { root: bones.hips, bones, skeleton };
}

/** Show/hide hair and accessory variant bones for one profile. */
export function setCharacterVariant(
  bones: Record<CharacterBoneName, THREE.Bone>,
  variant: CharacterVariant,
): void {
  const hairNames: CharacterBoneName[] = ["hair0", "hair1", "hair2", "hair3", "hair4", "hair5"];
  hairNames.forEach((name, style) => {
    const worn = variant.hairStyle !== 4 && style === variant.hairStyle;
    bones[name].scale.setScalar(worn ? 1 : 0.0001);
  });
  bones.pack.scale.setScalar(variant.bag === 1 ? 1 : 0.0001);
  bones.toteHand.scale.setScalar(variant.bag === 2 ? 1 : 0.0001);
  bones.toteSide.scale.setScalar(variant.bag === 3 ? 1 : 0.0001);
  bones.scarf.scale.setScalar(variant.scarf ? 1 : 0.0001);
  bones.skirt.scale.setScalar(variant.coatLong ? 1 : 0.0001);
  bones.shirt.scale.setScalar(variant.coatLong ? 0.0001 : 1);
  bones.beard.scale.setScalar(
    variant.faceStyle === 1 || variant.faceStyle === 4 ? 1 : 0.0001);
  bones.glasses.scale.setScalar(
    variant.faceStyle === 2 || variant.faceStyle === 5 ? 1 : 0.0001);
}

// --- merged palette geometry ------------------------------------------------

interface CharacterPiece {
  geometry: THREE.BufferGeometry;
  palette: PaletteSlot;
  part?: number;
  bone: CharacterBoneName;
  /** Second bone blended in across a bind-space y range, so elbows,
   * knees, waist and neck bend instead of tearing. The range is
   * [y where the piece's own bone owns the vertex outright, y where
   * the blend bone does] — for a limb hanging from its joint that
   * is [low, high]: the parent owns the top of the segment, the
   * segment's own bone owns the bottom. Writing it [high, low]
   * inverts the blend, and the lower sleeve then follows the torso
   * while the forearm swings away from it: the disconnected arms
   * the owner saw running. The guards sample the weights at the
   * joints so the order cannot silently flip again. */
  blendBone?: CharacterBoneName;
  blendY?: [number, number];
  /** Baked shade (vertex colour multiplier), top and bottom. */
  shade?: number;
  shadeBottom?: number;
  matrix?: THREE.Matrix4;
  uvScale?: number;
}

const pieceMatrix = (
  x: number, y: number, z: number,
  rx = 0, ry = 0, rz = 0,
  sx = 1, sy = 1, sz = 1,
): THREE.Matrix4 => new THREE.Matrix4().compose(
  new THREE.Vector3(x, y, z),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")),
  new THREE.Vector3(sx, sy, sz),
);

const smoothstep = (a: number, b: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - a) / ((b - a) || 1)));
  return t * t * (3 - 2 * t);
};

/** Merge pieces into one indexed geometry with position, normal, uv,
 * baked shade, palette index, part id and skin weights. Every vertex
 * is finite by construction (the guards hold it to that), weights sum
 * to one, and aVertexId remembers the merged order for the VAT bake. */
function mergeCharacterPieces(pieces: CharacterPiece[]): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const color: number[] = [];
  const palette: number[] = [];
  const part: number[] = [];
  const skinIndex: number[] = [];
  const skinWeight: number[] = [];
  const index: number[] = [];
  const vertex = new THREE.Vector3();
  const normalVec = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  for (const piece of pieces) {
    const geo = piece.geometry;
    const pos = geo.getAttribute("position");
    const nor = geo.getAttribute("normal");
    const uvAttr = geo.getAttribute("uv");
    const offset = position.length / 3;
    const matrix = piece.matrix ?? new THREE.Matrix4();
    normalMatrix.getNormalMatrix(matrix);
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      vertex.fromBufferAttribute(pos, i).applyMatrix4(matrix);
      if (vertex.y < minY) minY = vertex.y;
      if (vertex.y > maxY) maxY = vertex.y;
    }
    for (let i = 0; i < pos.count; i++) {
      vertex.fromBufferAttribute(pos, i).applyMatrix4(matrix);
      position.push(vertex.x, vertex.y, vertex.z);
      if (nor) normalVec.fromBufferAttribute(nor, i).applyMatrix3(normalMatrix).normalize();
      else normalVec.set(0, 1, 0);
      normal.push(normalVec.x, normalVec.y, normalVec.z);
      const uvScale = piece.uvScale ?? 1;
      uv.push(
        (uvAttr ? uvAttr.getX(i) : 0) * uvScale,
        (uvAttr ? uvAttr.getY(i) : 0) * uvScale,
      );
      const shadeTop = piece.shade ?? 1;
      const shadeBottom = piece.shadeBottom ?? shadeTop;
      const shade = shadeBottom + (shadeTop - shadeBottom) *
        smoothstep(minY, maxY, vertex.y);
      color.push(shade, shade, shade);
      palette.push(paletteSlotIndex(piece.palette));
      part.push(piece.part ?? CHARACTER_PARTS.body);
      let blend = 0;
      if (piece.blendBone && piece.blendY) {
        blend = smoothstep(piece.blendY[0], piece.blendY[1], vertex.y);
      }
      skinIndex.push(
        boneIndex(piece.bone),
        piece.blendBone ? boneIndex(piece.blendBone) : boneIndex(piece.bone),
        0, 0,
      );
      skinWeight.push(1 - blend, blend, 0, 0);
    }
    if (geo.index) {
      for (let i = 0; i < geo.index.count; i++) index.push(offset + geo.index.getX(i));
    } else {
      for (let i = 0; i < pos.count; i++) index.push(offset + i);
    }
    geo.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  merged.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  merged.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  merged.setAttribute("aPalette", new THREE.Float32BufferAttribute(palette, 1));
  merged.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 1));
  merged.setAttribute("aVertexId", new THREE.Float32BufferAttribute(
    Array.from({ length: position.length / 3 }, (_, i) => i), 1));
  merged.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndex, 4));
  merged.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeight, 4));
  merged.setIndex(index);
  merged.computeBoundingSphere();
  merged.userData.shared = true;
  return merged;
}

export function characterTriangles(geometry: THREE.BufferGeometry): number {
  return Math.floor((geometry.index ? geometry.index.count : geometry.getAttribute("position").count) / 3);
}

type CharacterDetail = "near" | "mid";

/** Segment counts for the soft accessory pieces that still want a
 * profile (pack, scarf, coat skirt, cap, curls, glasses). */
interface DetailSpec {
  sphere: [number, number]; small: [number, number]; torus: [number, number];
  details: boolean;
}
const DETAIL: Record<CharacterDetail, DetailSpec> = {
  near: { sphere: [9, 6], small: [7, 4], torus: [5, 11], details: true },
  mid: { sphere: [5, 4], small: [5, 3], torus: [3, 6], details: false },
};

const ballPiece = (
  spec: DetailSpec, small: boolean,
  x: number, y: number, z: number, r: number,
  sx: number, sy: number, sz: number,
  palette: PaletteSlot, bone: CharacterBoneName,
  extra: Partial<CharacterPiece> = {},
): CharacterPiece => {
  const [w, h] = small ? spec.small : spec.sphere;
  return {
    geometry: new THREE.SphereGeometry(r, w, h),
    palette, bone,
    matrix: pieceMatrix(x, y, z, 0, 0, 0, sx, sy, sz),
    ...extra,
  };
};

const boxPiece = (
  x: number, y: number, z: number,
  sx: number, sy: number, sz: number,
  palette: PaletteSlot, bone: CharacterBoneName,
  rz = 0, extra: Partial<CharacterPiece> = {},
): CharacterPiece => ({
  geometry: new THREE.BoxGeometry(sx, sy, sz),
  palette, bone,
  matrix: pieceMatrix(x, y, z, 0, 0, rz),
  ...extra,
});

// --- sculpted bodies ---------------------------------------------------------
//
// Decoded once from characterSculpt.ts. Vertex order is the pipeline's:
// position (1/20000 m), normal, uv, palette/garment/region ids, skin
// bones/weights already mapped onto CHARACTER_BONES order.

interface SculptVertex {
  p: [number, number, number];
  n: [number, number, number];
  uv: [number, number];
  palette: number;
  garment: number;
  region: number;
  bones: [number, number, number, number];
  weights: [number, number, number, number];
}
interface SculptMesh { verts: SculptVertex[]; tris: [number, number, number][] }

const sculptCache = new Map<string, SculptMesh>();
function decodeSculpt(name: string): SculptMesh {
  const cached = sculptCache.get(name);
  if (cached) return cached;
  const set = SCULPT_SETS[name]!;
  const decode = (b64: string): Uint8Array => {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  };
  const vBytes = decode(set.v);
  const view = new DataView(vBytes.buffer, vBytes.byteOffset, vBytes.byteLength);
  const verts: SculptVertex[] = [];
  for (let i = 0; i < set.n; i++) {
    const o = i * 22;
    verts.push({
      p: [view.getInt16(o, true) / 16000, view.getInt16(o + 2, true) / 16000,
        view.getInt16(o + 4, true) / 16000],
      n: [view.getInt8(o + 6) / 127, view.getInt8(o + 7) / 127,
        view.getInt8(o + 8) / 127],
      uv: [vBytes[o + 9]! / 255, vBytes[o + 10]! / 255],
      palette: vBytes[o + 11]!, garment: vBytes[o + 12]!, region: vBytes[o + 13]!,
      bones: [vBytes[o + 14]!, vBytes[o + 15]!, vBytes[o + 16]!, vBytes[o + 17]!],
      weights: [vBytes[o + 18]! / 255, vBytes[o + 19]! / 255,
        vBytes[o + 20]! / 255, vBytes[o + 21]! / 255],
    });
  }
  const tBytes = decode(set.t);
  const tView = new DataView(tBytes.buffer, tBytes.byteOffset, tBytes.byteLength);
  const tris: [number, number, number][] = [];
  for (let i = 0; i + 5 < tBytes.length; i += 6) {
    tris.push([tView.getUint16(i, true), tView.getUint16(i + 2, true),
      tView.getUint16(i + 4, true)]);
  }
  const mesh = { verts, tris };
  sculptCache.set(name, mesh);
  return mesh;
}

/** Garment shell regions (pipeline ids) and how far the cloth sits
 * proud of the body. The shell is the garment: offset along normals,
 * boundary-tapered, adjacency-smoothed so it drapes over muscle
 * instead of tracing it, with a whisper of fold displacement. */
const GARMENT_SHELLS: Record<number, {
  offset: number; palette: PaletteSlot; folds: number;
}> = {
  1: { offset: 0.026, palette: "coat", folds: 0.16 },       // coatShell
  2: { offset: 0.017, palette: "coat", folds: 0.1 },        // sleeveUpper
  3: { offset: 0.014, palette: "forearm", folds: 0.08 },    // sleeveFore
  4: { offset: 0.019, palette: "pants", folds: 0.12 },      // pantsShell
  5: { offset: 0.016, palette: "shin", folds: 0.08 },       // shinShell
  6: { offset: 0.01, palette: "shoes", folds: 0 },          // shoe
};

interface GeoBuilder {
  position: number[]; normal: number[]; uv: number[]; color: number[];
  palette: number[]; part: number[]; skinIndex: number[]; skinWeight: number[];
  index: number[];
}
const newGeoBuilder = (): GeoBuilder => ({
  position: [], normal: [], uv: [], color: [], palette: [], part: [],
  skinIndex: [], skinWeight: [], index: [],
});
function finishGeoBuilder(b: GeoBuilder): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(b.position, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(b.normal, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(b.uv, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(b.color, 3));
  geometry.setAttribute("aPalette", new THREE.Float32BufferAttribute(b.palette, 1));
  geometry.setAttribute("aPart", new THREE.Float32BufferAttribute(b.part, 1));
  geometry.setAttribute("aVertexId", new THREE.Float32BufferAttribute(
    Array.from({ length: b.position.length / 3 }, (_, i) => i), 1));
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(b.skinIndex, 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(b.skinWeight, 4));
  geometry.setIndex(b.index);
  geometry.computeBoundingSphere();
  geometry.userData.shared = true;
  return geometry;
}

/** Baked shade for a sculpt vertex: soft top-light and a hem gradient
 * on cloth, so garments have value structure before the lights do. */
function sculptShade(v: SculptVertex, shell: boolean): number {
  let shade = 0.9 + 0.1 * Math.max(0, v.n[1]);
  if (shell && (v.garment === 1 || v.garment === 4)) {
    shade *= 0.86 + 0.14 * smoothstep(0.8, 1.45, v.p[1]);
  }
  if (!shell && v.palette === paletteSlotIndex("skin")) shade *= 0.98;
  return shade;
}

function pushSculptVertex(
  b: GeoBuilder, v: SculptVertex, part: number,
  p: [number, number, number], n: [number, number, number],
  shade: number, uvScale = 1,
): number {
  const id = b.position.length / 3;
  b.position.push(p[0], p[1], p[2]);
  b.normal.push(n[0], n[1], n[2]);
  b.uv.push(v.uv[0] * uvScale, v.uv[1] * uvScale);
  b.color.push(shade, shade, shade);
  b.palette.push(v.palette);
  b.part.push(part);
  b.skinIndex.push(...v.bones);
  const total = v.weights[0] + v.weights[1] + v.weights[2] + v.weights[3] || 1;
  b.skinWeight.push(v.weights[0] / total, v.weights[1] / total,
    v.weights[2] / total, v.weights[3] / total);
  return id;
}

/** Append a sculpt mesh (body, hair or beard) plus its garment
 * shells. `partFor` decides the part id per vertex class: the base
 * body, each seasonal shell, hair, beard. Shells for bare arms /
 * shorts are omitted when `season` says so (near geometry is built
 * per season; the shared mid geometry keeps both and collapses by
 * part in the shader). */
function appendSculpt(
  b: GeoBuilder, mesh: SculptMesh,
  partFor: (garment: number) => number,
  season?: { bareArms: boolean; shorts: boolean },
  paletteOverride?: PaletteSlot,
): void {
  const baseIds = mesh.verts.map((v) => {
    const id = pushSculptVertex(b, v, partFor(0), v.p, v.n, sculptShade(v, false));
    if (paletteOverride) b.palette[id] = paletteSlotIndex(paletteOverride);
    return id;
  });
  for (const tri of mesh.tris) {
    b.index.push(baseIds[tri[0]]!, baseIds[tri[1]]!, baseIds[tri[2]]!);
  }
  // Garment shells, one region at a time.
  for (const [garmentKey, shell] of Object.entries(GARMENT_SHELLS)) {
    const garment = Number(garmentKey);
    if (season && garment === 3 && season.bareArms) continue;
    if (season && garment === 5 && season.shorts) continue;
    const shellTris = mesh.tris.filter((tri) =>
      tri.every((i) => mesh.verts[i]!.garment === garment));
    if (!shellTris.length) continue;
    const inShell = new Set(shellTris.flat());
    const boundary = new Set<number>();
    for (const tri of mesh.tris) {
      const inside = tri.filter((i) => mesh.verts[i]!.garment === garment);
      if (inside.length > 0 && inside.length < 3) {
        for (const i of inside) boundary.add(i);
      }
    }
    // Offset positions, then drape: three smoothing passes over the
    // shell's own adjacency so cloth bridges hollows.
    const positions = new Map<number, [number, number, number]>();
    for (const i of inShell) {
      const v = mesh.verts[i]!;
      const fold = 1 + shell.folds *
        Math.sin(Math.atan2(v.p[2], v.p[0]) * 9 + v.p[1] * 5);
      const offset = shell.offset * fold * (boundary.has(i) ? 0.3 : 1);
      positions.set(i, [
        v.p[0] + v.n[0] * offset,
        v.p[1] + v.n[1] * offset,
        v.p[2] + v.n[2] * offset,
      ]);
    }
    const neighbours = new Map<number, Set<number>>();
    for (const tri of shellTris) {
      for (const i of tri) {
        if (!neighbours.has(i)) neighbours.set(i, new Set());
        for (const j of tri) if (j !== i) neighbours.get(i)!.add(j);
      }
    }
    for (let pass = 0; pass < 3; pass++) {
      const next = new Map<number, [number, number, number]>();
      for (const [i, p] of positions) {
        const near = [...(neighbours.get(i) ?? [])];
        if (!near.length) { next.set(i, p); continue; }
        let ax = 0, ay = 0, az = 0;
        for (const j of near) {
          const q = positions.get(j)!;
          ax += q[0]; ay += q[1]; az += q[2];
        }
        next.set(i, [
          p[0] * 0.55 + (ax / near.length) * 0.45,
          p[1] * 0.55 + (ay / near.length) * 0.45,
          p[2] * 0.55 + (az / near.length) * 0.45,
        ]);
      }
      for (const [i, p] of next) positions.set(i, p);
    }
    // Smooth shell normals from the shell triangles themselves.
    const normals = new Map<number, [number, number, number]>();
    for (const i of inShell) normals.set(i, [0, 0, 0]);
    const edgeA = new THREE.Vector3();
    const edgeB = new THREE.Vector3();
    const face = new THREE.Vector3();
    for (const tri of shellTris) {
      const a = positions.get(tri[0])!;
      const c = positions.get(tri[1])!;
      const d = positions.get(tri[2])!;
      edgeA.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
      edgeB.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
      face.crossVectors(edgeA, edgeB);
      for (const i of tri) {
        const n = normals.get(i)!;
        n[0] += face.x; n[1] += face.y; n[2] += face.z;
      }
    }
    const shellIds = new Map<number, number>();
    for (const i of inShell) {
      const v = mesh.verts[i]!;
      const n = normals.get(i)!;
      const length = Math.hypot(n[0], n[1], n[2]) || 1;
      const id = pushSculptVertex(b, v, partFor(garment), positions.get(i)!,
        [n[0] / length, n[1] / length, n[2] / length],
        sculptShade(v, true), 3);
      b.palette[id] = paletteSlotIndex(shell.palette);
      shellIds.set(i, id);
    }
    for (const tri of shellTris) {
      b.index.push(shellIds.get(tri[0])!, shellIds.get(tri[1])!, shellIds.get(tri[2])!);
    }
  }
}

function appendPieces(b: GeoBuilder, pieces: CharacterPiece[]): void {
  const merged = mergeCharacterPieces(pieces);
  const offset = b.position.length / 3;
  const pos = merged.getAttribute("position");
  const nor = merged.getAttribute("normal");
  const uv = merged.getAttribute("uv");
  const col = merged.getAttribute("color");
  const pal = merged.getAttribute("aPalette");
  const part = merged.getAttribute("aPart");
  const skinI = merged.getAttribute("skinIndex");
  const skinW = merged.getAttribute("skinWeight");
  for (let i = 0; i < pos.count; i++) {
    b.position.push(pos.getX(i), pos.getY(i), pos.getZ(i));
    b.normal.push(nor.getX(i), nor.getY(i), nor.getZ(i));
    b.uv.push(uv.getX(i), uv.getY(i));
    b.color.push(col.getX(i), col.getY(i), col.getZ(i));
    b.palette.push(pal.getX(i));
    b.part.push(part.getX(i));
    b.skinIndex.push(skinI.getX(i), skinI.getY(i), skinI.getZ(i), skinI.getW(i));
    b.skinWeight.push(skinW.getX(i), skinW.getY(i), skinW.getZ(i), skinW.getW(i));
  }
  const index = merged.index!;
  for (let i = 0; i < index.count; i++) b.index.push(offset + index.getX(i));
  merged.dispose();
}

/** A trainer sole as a footprint, sized to the sculpted shoe shell
 * itself (measured: shell x centre ±0.128, width 0.107, heel z
 * -0.142 to toe z 0.124, underside y ~0.01). The previous sole sat
 * 20 mm medial and 47 mm forward of that shell, so prone in
 * free-fly it read as a white board strapped under — and past —
 * each shoe, heel unsupported (owner screenshots, 2026-12-23,
 * twice). This one is inset from the shell on every side: 86 mm
 * at the ball, narrower heel and waist, toe rounding in, 11 mm
 * thick, shaded well down — from behind in flight the pale slab
 * was the whole shoe (2026-12-23, again) — both faces chamfered
 * so no flat slab edge shows, and
 * the toe thinning and springing up. Local space: x across, z
 * heel (-0.122) to toe (+0.122), y centred. */
function trainerSoleGeometry(detail: CharacterDetail): THREE.BufferGeometry {
  const rows = detail === "near" ? 5 : 1;
  const geometry = new THREE.BoxGeometry(0.086, 0.011, 0.232, 1, 1, rows);
  const pos = geometry.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    const t = z / 0.232 + 0.5; // 0 heel, 1 toe
    // Footprint width by row: round heel, pinched waist, wide
    // ball, toe rounding in to a point-ish front.
    const width = t < 0.18 ? 0.72 + 0.75 * t
      : t < 0.45 ? 0.855 + 0.18 * (t - 0.18)
      : t < 0.8 ? 0.904 + 0.27 * (t - 0.45)
      : 1 - 2.6 * (t - 0.8) * (t - 0.8) - 1.5 * (t - 0.8);
    x *= Math.max(0.42, width);
    // Chamfer both faces: the widest line is the midsole stripe,
    // top tucked under the shell, tread narrower than the stripe.
    x *= y > 0 ? 0.88 : 0.9;
    // Thickness: full at the heel, thinning to the toe, which
    // springs up instead of ploughing flat.
    if (t > 0.72) {
      const k = (t - 0.72) / 0.28;
      y = y * (1 - 0.45 * k) + 0.006 * k * k;
    }
    if (t < 0.1) y *= 0.82 + 1.8 * t;
    pos.setXYZ(i, x, y, z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Soft accessories and garment details over the sculpt: collar and
 * hem bands that close the shell boundaries, a shirt inset, zipper,
 * backpack with cloth straps, totes, scarf, long-coat skirt, shoe
 * soles. Sized to the sculpt (shoulders 1.45, chest front ~0.13). */
function accessoryPieces(detail: CharacterDetail): CharacterPiece[] {
  const spec = DETAIL[detail];
  const pieces: CharacterPiece[] = [];
  const add = (piece: CharacterPiece) => pieces.push(piece);
  // Collar ring closing the coat shell at the neck, raised and
  // widened with a back panel: from behind at sitting distance the
  // old low ring left a wide skin trapezoid from jaw to shoulders
  // (owner screenshot, Pinky) — the neckline read as a scoop back.
  add({
    geometry: new THREE.TorusGeometry(0.078, 0.028,
      detail === "near" ? 4 : 3, detail === "near" ? 9 : 6),
    palette: "coatDark", bone: "torso",
    matrix: pieceMatrix(0, 1.535, -0.004, Math.PI / 2 - 0.14, 0, 0, 1.08, 0.82, 1),
  });
  add({
    geometry: new THREE.SphereGeometry(0.075,
      detail === "near" ? 6 : 5, detail === "near" ? 3 : 3),
    palette: "coatDark", bone: "torso", shade: 0.96,
    matrix: pieceMatrix(0, 1.505, -0.082, 0, 0, 0, 1.35, 0.72, 0.62),
  });
  // Hem band at the jacket's lower edge.
  add({
    geometry: new THREE.CylinderGeometry(0.16, 0.167, 0.07, detail === "near" ? 14 : 8, 1, true),
    palette: "coatDark", bone: "torso", blendBone: "hips", blendY: [0.97, 0.87],
    matrix: pieceMatrix(0, 0.92, -0.004, 0, 0, 0, 1, 1, 0.68), shade: 0.92,
  });
  // Shirt inset: a small soft V above the zipper, its own piece so
  // palette interpolation never smears it into a diamond.
  add(ballPiece(spec, true, 0, 1.452, 0.106, 0.04, 0.66, 0.98, 0.28, "shirt", "shirt",
    { part: CHARACTER_PARTS.shirt }));
  add(boxPiece(0, 1.17, 0.128, 0.016, 0.4, 0.014, "dark", "torso"));
  if (spec.details) {
    for (const side of [-1, 1]) {
      // Lapel fall and pocket flaps, thin and cloth-coloured.
      add(boxPiece(side * 0.048, 1.45, 0.118, 0.026, 0.12, 0.012, "coatDark", "torso",
        side * -0.16, { shade: 1.12 }));
      add(boxPiece(side * 0.098, 1.03, 0.112, 0.085, 0.026, 0.014, "coatDark", "torso",
        side * -0.14));
      // Backpack straps in bag cloth over the shoulders.
      add(boxPiece(side * 0.092, 1.31, 0.12, 0.022, 0.3, 0.012, "bag", "pack",
        side * 0.06, { part: CHARACTER_PARTS.pack, shade: 1.05 }));
    }
  }
  // Long coat skirt.
  add({
    geometry: new THREE.CylinderGeometry(0.182, 0.232, 0.5, detail === "near" ? 14 : 9, 2, true),
    palette: "coat", part: CHARACTER_PARTS.skirt, bone: "skirt",
    blendBone: "torso", blendY: [0.82, 1.14],
    matrix: pieceMatrix(0, 1.04, -0.004, 0, 0, 0, 1.06, 1, 0.76),
    shade: 0.97, shadeBottom: 0.8,
  });
  // Scarf.
  add({
    geometry: new THREE.TorusGeometry(0.09, 0.034, spec.torus[0], spec.torus[1]),
    palette: "accent", part: CHARACTER_PARTS.scarf, bone: "scarf",
    matrix: pieceMatrix(0, 1.52, -0.01, Math.PI / 2 - 0.14, 0, 0, 1.02, 0.82, 1),
  });
  if (spec.details) {
    add(boxPiece(0.064, 1.35, 0.118, 0.07, 0.25, 0.028, "accent", "scarf", 0.08,
      { part: CHARACTER_PARTS.scarf }));
  }
  // Backpack with pocket, handle, zip and stripe.
  add({
    geometry: backpackGeometry(detail === "near" ? 10 : 8),
    palette: "bag", part: CHARACTER_PARTS.pack, bone: "pack",
    matrix: pieceMatrix(0, 1.2, -0.19, 0, 0, 0, 0.92, 0.94, 0.92),
    shade: 0.98, shadeBottom: 0.82,
  });
  add(boxPiece(0, 1.09, -0.292, 0.16, 0.19, 0.045, "bag", "pack", 0,
    { part: CHARACTER_PARTS.pack, shade: 0.86 }));
  if (spec.details) {
    add({
      geometry: new THREE.TorusGeometry(0.05, 0.012, 4, 8),
      palette: "dark", part: CHARACTER_PARTS.pack, bone: "pack",
      matrix: pieceMatrix(0, 1.475, -0.192),
    });
    add(boxPiece(0, 1.27, -0.304, 0.016, 0.3, 0.012, "dark", "pack", 0,
      { part: CHARACTER_PARTS.pack }));
    add(boxPiece(0, 0.98, -0.29, 0.175, 0.026, 0.012, "sole", "pack", 0,
      { part: CHARACTER_PARTS.pack }));
    for (const side of [-1, 1]) {
      add({
        geometry: new THREE.SphereGeometry(0.04, 6, 3),
        palette: "bag", part: CHARACTER_PARTS.pack, bone: "pack",
        shade: 0.88,
        matrix: pieceMatrix(side * 0.148, 1.08, -0.192, 0, 0, 0,
          0.62, 1.45, 0.88),
      });
    }
  }
  // Totes: in the right hand, or on the shoulder.
  for (const [part, bone, cx, cy] of [
    [CHARACTER_PARTS.toteHand, "toteHand", 0.26, 0.56],
    [CHARACTER_PARTS.toteSide, "toteSide", 0.27, 1.04],
  ] as const) {
    add(boxPiece(cx, cy, 0, 0.3, 0.33, 0.1, "bag", bone, 0,
      { part, shade: 0.98, shadeBottom: 0.84 }));
    add(boxPiece(cx - 0.09, cy + 0.25, 0, 0.022, 0.18, 0.022, "bag", bone, 0, { part }));
    add(boxPiece(cx + 0.09, cy + 0.25, 0, 0.022, 0.18, 0.022, "bag", bone, 0, { part }));
    add(boxPiece(cx, cy + 0.34, 0, 0.19, 0.022, 0.022, "bag", bone, 0, { part }));
  }
  // Trainer soles and laces, registered to the sculpted shoe
  // shell (see trainerSoleGeometry for the measured shell): sole
  // centred under it and inset all round, laces flush on the
  // tongue. The old placement floated the cords 2-5 cm above the
  // shell top — rungs sticking out in air beside the shoe, prone
  // and walking alike (2026-12-23).
  for (const side of [-1, 1] as const) {
    const foot = side < 0 ? "footL" : "footR";
    const hx = side * 0.128;
    add({
      geometry: trainerSoleGeometry(detail),
      palette: "sole", bone: foot, shade: 0.72, shadeBottom: 0.4,
      matrix: pieceMatrix(hx, 0.011, -0.006, -0.02, 0, 0),
    });
    if (spec.details) {
      // Three crossed pairs lying on the tongue, ankle to toe:
      // the shell top falls from y ~0.055 at the ankle (z -0.04)
      // to ~0.03 over the toes (z 0.03), and the cords follow it
      // down, ends tucked inside the shell's width.
      for (let i = 0; i < 3; i++) {
        const z = -0.038 + i * 0.03;
        const y = 0.052 - i * 0.01;
        for (const lean of [-1, 1] as const) {
          add({
            geometry: new THREE.CylinderGeometry(0.0027, 0.0027, 0.042, 3, 1, true),
            palette: "sole", bone: foot, shade: 0.82,
            matrix: pieceMatrix(hx, y, z, 0.32, 0,
              Math.PI / 2 + lean * 0.3),
          });
        }
      }
    }
  }
  return pieces;
}

/** Glasses: thin frames, bridge and temples, modeled — the face
 * variants that wear them no longer paint them on. Round at every
 * detail: the mid ring's six-segment torus read as hexagonal
 * goggles on every street NPC who wore them (owner screenshot,
 * 2026-12-22), and the street crowd is the only crowd now. */
function glassesPieces(detail: CharacterDetail): CharacterPiece[] {
  const pieces: CharacterPiece[] = [];
  for (const side of [-1, 1]) {
    pieces.push({
      geometry: new THREE.TorusGeometry(0.025, 0.0032,
        detail === "near" ? 4 : 3, detail === "near" ? 10 : 9),
      palette: "dark", part: CHARACTER_PARTS.glasses, bone: "glasses",
      matrix: pieceMatrix(side * 0.033, 1.68, 0.098, 0, 0, 0, 1.06, 0.9, 1),
    });
    pieces.push(boxPiece(side * 0.063, 1.692, 0.046, 0.0045, 0.0045, 0.096, "dark",
      "glasses", 0, { part: CHARACTER_PARTS.glasses }));
  }
  pieces.push(boxPiece(0, 1.688, 0.1, 0.018, 0.0045, 0.0045, "dark", "glasses", 0,
    { part: CHARACTER_PARTS.glasses }));
  return pieces;
}

/** Hair geometry per style: sculpted sets for short/long/buns, a
 * buzzed scalp under long/buns/curly so decimation gaps never show
 * bald patches, clustered curls, and a soft cap. Bald is the head. */
function appendHair(
  b: GeoBuilder, style: number, detail: CharacterDetail,
): void {
  const bone = (`hair${Math.min(5, Math.max(0, style))}`) as CharacterBoneName;
  const part = CHARACTER_PARTS.hair0 + Math.min(5, Math.max(0, style));
  const suffix = detail === "near" ? "Near" : "Mid";
  const sculptHair = (name: string, shift?: {
    xScale?: number; z?: number;
  }) => {
    const mesh = decodeSculpt(name);
    const ids = mesh.verts.map((v) => {
      const p: [number, number, number] = [
        v.p[0] * (shift?.xScale ?? 1), v.p[1], v.p[2] + (shift?.z ?? 0),
      ];
      const id = pushSculptVertex(b, v, part, p, v.n,
        0.72 + 0.28 * smoothstep(1.5, 1.78, v.p[1]), 2);
      b.palette[id] = paletteSlotIndex("hair");
      // Hair rides its variant bone whole, so hiding a style is a
      // bone scale, exactly like the accessories.
      b.skinIndex.splice(id * 4, 4, boneIndex(bone), boneIndex(bone), 0, 0);
      b.skinWeight.splice(id * 4, 4, 1, 0, 0, 0);
      return id;
    });
    for (const tri of mesh.tris) b.index.push(ids[tri[0]]!, ids[tri[1]]!, ids[tri[2]]!);
  };
  if (style === 4) return;
  // Scalp underlay: a hair-coloured ellipsoid just inside the
  // short and curly shells, so a decimation gap in the sculpt
  // reads as shadowed hair instead of a skin dot on the back of
  // the head (owner screenshot: one little dot, better but still
  // there). Long/buns already cover the back and the cap covers
  // the crown, so they skip it — the near triangle ceiling is
  // real. Slightly darker than the shell so it never competes
  // with it where both draw.
  if (style === 0 || style === 3) {
    // Fine segments, not the coarse small-ball spec: a 7x4
    // ellipsoid's facets dip inside the shell and the dip read as
    // the skin dot on the back of the head, build after build.
    // No nape piece at all: the taper sphere hung below the shell
    // as a dark ponytail column down the neck (owner screenshot) —
    // short hair ends at the shell edge, the neck stays a neck.
    appendPieces(b, [{
      geometry: new THREE.SphereGeometry(0.092,
        detail === "near" ? 9 : 6, detail === "near" ? 6 : 4),
      palette: "hair", bone, part, shade: 0.88, shadeBottom: 0.76,
      matrix: pieceMatrix(0, 1.685, -0.018, 0, 0, 0, 0.95, 1.08, 1.02),
    }]);
  }
  if (style === 5) {
    sculptHair(`hairBuzzed${suffix}`);
    // The brim is a flattened ellipsoid in front of the forehead,
    // tilted down a touch. The old cylinder sector was rotated a
    // quarter turn from where its theta range put it, so every
    // cap in the city wore its brim sticking out sideways over
    // one ear (owner screenshot, 2026-12-22).
    const pieces: CharacterPiece[] = [{
      geometry: new THREE.SphereGeometry(
        0.098, detail === "near" ? 12 : 10, detail === "near" ? 7 : 6,
        0, Math.PI * 2, 0, Math.PI * 0.5),
      palette: "accent", part, bone,
      matrix: pieceMatrix(0, 1.7, 0, -0.06, 0, 0, 0.98, 1.08, 1.08),
      shade: 1, shadeBottom: 0.84,
    }, {
      geometry: new THREE.SphereGeometry(0.074,
        detail === "near" ? 12 : 10, detail === "near" ? 6 : 5),
      palette: "accent", part, bone,
      matrix: pieceMatrix(0, 1.712, 0.1, 0.2, 0, 0, 1.02, 0.14, 1.02),
      shade: 0.94,
    }];
    appendPieces(b, pieces);
    return;
  }
  if (style === 3) {
    sculptHair(`hairBuzzed${suffix}`);
    const pieces: CharacterPiece[] = [];
    const curls = detail === "near" ? 9 : 7;
    for (let i = 0; i < curls; i++) {
      const a = (i / curls) * Math.PI * 2;
      // Rounder balls than the coarse small spec: at 5x3 the
      // curls were grey blocks stacked into a helmet (owner
      // screenshot). Lower and tighter, so the crown is hair
      // volume, not a second head.
      pieces.push({
        geometry: new THREE.SphereGeometry(
          detail === "near" ? 0.036 : 0.04, detail === "near" ? 8 : 6,
          4),
        palette: "hair", part, bone,
        matrix: pieceMatrix(Math.cos(a) * 0.066,
          1.695 + Math.sin(i * 2.7) * 0.034,
          Math.sin(a) * 0.066 - 0.014),
        shade: 0.88 + (i % 3) * 0.07,
      });
    }
    pieces.push({
      geometry: new THREE.SphereGeometry(0.046, detail === "near" ? 8 : 6, 4),
      palette: "hair", part, bone,
      matrix: pieceMatrix(0, 1.752, -0.012, 0, 0, 0, 1, 0.88, 1),
    });
    appendPieces(b, pieces);
    return;
  }
  if (style === 1) {
    sculptHair(`hairBuzzed${suffix}`);
    // The sculpt's front locks fall over the cheeks and forehead;
    // pulled back and narrowed, the fall frames the face instead
    // of masking it (owner screenshots: hair across the eyes).
    sculptHair(`hairLong${suffix}`, { xScale: 0.94, z: -0.03 });
  } else if (style === 2) {
    sculptHair(`hairBuzzed${suffix}`);
    sculptHair(`hairSimple${suffix}`);
    // Two round buns, modeled. The sculpted buns decimated to
    // pointed cones sticking sideways past the ears — elf ears
    // on every bun wearer in the crowd (owner screenshot).
    const pieces: CharacterPiece[] = [];
    for (const side of [-1, 1]) {
      pieces.push({
        geometry: new THREE.SphereGeometry(0.046,
          detail === "near" ? 10 : 7, detail === "near" ? 7 : 5),
        palette: "hair", part, bone,
        matrix: pieceMatrix(side * 0.102, 1.745, -0.038, 0, 0, side * 0.2,
          1, 0.92, 1),
        shade: 0.94, shadeBottom: 0.8,
      });
    }
    appendPieces(b, pieces);
  } else {
    // Buzzed scalp under the simple shell too: without it the shell's
    // back edge left a skin patch at the nape on the player and every
    // short-haired NPC (owner screenshot, train).
    sculptHair(`hairBuzzed${suffix}`);
    sculptHair(`hairSimple${suffix}`);
  }
}

function appendBeard(b: GeoBuilder, detail: CharacterDetail): void {
  const mesh = decodeSculpt(detail === "near" ? "beardNear" : "beardMid");
  const ids = mesh.verts.map((v) => {
    const id = pushSculptVertex(b, v, CHARACTER_PARTS.beard, v.p, v.n, 0.86, 2);
    b.palette[id] = paletteSlotIndex("hair");
    b.skinIndex.splice(id * 4, 4, boneIndex("beard"), boneIndex("beard"), 0, 0);
    b.skinWeight.splice(id * 4, 4, 1, 0, 0, 0);
    return id;
  });
  for (const tri of mesh.tris) b.index.push(ids[tri[0]]!, ids[tri[1]]!, ids[tri[2]]!);
}

const bodyPartFor = (presentation: "woman" | "man") => (garment: number): number => {
  if (garment === 3) {
    return presentation === "woman"
      ? CHARACTER_PARTS.sleeveForeWoman : CHARACTER_PARTS.sleeveFore;
  }
  if (garment === 5) {
    return presentation === "woman"
      ? CHARACTER_PARTS.shinShellWoman : CHARACTER_PARTS.shinShell;
  }
  return presentation === "woman"
    ? CHARACTER_PARTS.bodyWoman : CHARACTER_PARTS.bodyMan;
};

// --- shared geometries -------------------------------------------------------

const nearBodyGeometries = new Map<string, THREE.BufferGeometry>();
const nearHairGeometries = new Map<number, THREE.BufferGeometry>();
const midBatchGeometries = new Map<number, THREE.BufferGeometry>();
let midFullGeometry: THREE.BufferGeometry | null = null;
let faceDetailGeometry: THREE.BufferGeometry | null = null;

/** The near/player body for one presentation and season (hair is
 * per-style geometry; beard/glasses ride the face-detail mesh). */
export function characterNearBodyGeometry(
  presentation: "woman" | "man" = "man",
  bareArms = false, shorts = false,
): THREE.BufferGeometry {
  const key = `${presentation}|${bareArms}|${shorts}`;
  let geometry = nearBodyGeometries.get(key);
  if (!geometry) {
    const b = newGeoBuilder();
    appendSculpt(b, decodeSculpt(presentation === "woman" ? "womanNear" : "manNear"),
      bodyPartFor(presentation), { bareArms, shorts });
    appendPieces(b, accessoryPieces("near"));
    geometry = finishGeoBuilder(b);
    nearBodyGeometries.set(key, geometry);
  }
  return geometry;
}

/** Near hair for one style, or null for bald. */
export function characterNearHairGeometry(style: number): THREE.BufferGeometry | null {
  if (style === 4) return null;
  let geometry = nearHairGeometries.get(style);
  if (!geometry) {
    const b = newGeoBuilder();
    appendHair(b, style, "near");
    geometry = finishGeoBuilder(b);
    nearHairGeometries.set(style, geometry);
  }
  return geometry;
}

/** Beard + glasses as one skinned mesh; variant bones show whichever
 * the face style wears. Replaces the painted face patch draw. */
export function characterFaceDetailGeometry(): THREE.BufferGeometry {
  if (!faceDetailGeometry) {
    const b = newGeoBuilder();
    appendBeard(b, "near");
    appendPieces(b, glassesPieces("near"));
    faceDetailGeometry = finishGeoBuilder(b);
  }
  return faceDetailGeometry;
}

/** The full mid geometry: both sculpted bodies, every hair variant,
 * beard and glasses — the VAT bake source. Batches draw subsets of
 * it; aVertexId keeps the bake addressing; unworn parts collapse in
 * the shader. */
export function characterMidFullGeometry(): THREE.BufferGeometry {
  if (!midFullGeometry) {
    const b = newGeoBuilder();
    appendSculpt(b, decodeSculpt("manMid"), bodyPartFor("man"));
    appendSculpt(b, decodeSculpt("womanMid"), bodyPartFor("woman"));
    appendPieces(b, accessoryPieces("mid"));
    for (let style = 0; style < 6; style++) appendHair(b, style, "mid");
    appendBeard(b, "mid");
    appendPieces(b, glassesPieces("mid"));
    midFullGeometry = finishGeoBuilder(b);
  }
  return midFullGeometry;
}

/** One hair style's mid batch geometry: the full geometry's triangles
 * for that haircut (plus bodies/accessories), vertices compacted,
 * aVertexId still addressing the shared VAT bake. */
export function characterMidBatchGeometry(style: number): THREE.BufferGeometry {
  let batch = midBatchGeometries.get(style);
  if (batch) return batch;
  const full = characterMidFullGeometry();
  const part = full.getAttribute("aPart");
  const wantedHair = CHARACTER_PARTS.hair0 + style;
  const sourceIndex = full.index!;
  const keptTriangles: number[] = [];
  for (let i = 0; i < sourceIndex.count; i += 3) {
    const a = sourceIndex.getX(i);
    const partId = part.getX(a);
    const isHair = partId >= CHARACTER_PARTS.hair0 && partId <= CHARACTER_PARTS.hair5;
    if (!isHair || partId === wantedHair) {
      keptTriangles.push(a, sourceIndex.getX(i + 1), sourceIndex.getX(i + 2));
    }
  }
  const remap = new Map<number, number>();
  const order: number[] = [];
  for (const vertexId of keptTriangles) {
    if (!remap.has(vertexId)) {
      remap.set(vertexId, order.length);
      order.push(vertexId);
    }
  }
  batch = new THREE.BufferGeometry();
  for (const name of Object.keys(full.attributes)) {
    const attribute = full.getAttribute(name);
    const itemSize = attribute.itemSize;
    const values = new Float32Array(order.length * itemSize);
    order.forEach((source, target) => {
      for (let k = 0; k < itemSize; k++) {
        values[target * itemSize + k] = attribute.getComponent(source, k);
      }
    });
    batch.setAttribute(name, new THREE.BufferAttribute(values, itemSize));
  }
  batch.setIndex(keptTriangles.map((vertexId) => remap.get(vertexId)!));
  batch.computeBoundingSphere();
  batch.userData.shared = true;
  midBatchGeometries.set(style, batch);
  return batch;
}

/** Visible triangles for one person at a detail level: the triangles
 * whose part the variant wears. The budget guard reads this, not
 * the merged total with unworn variants. */
export function characterVisibleTriangles(
  detail: CharacterDetail, variant: CharacterVariant,
): number {
  const countWorn = (geometry: THREE.BufferGeometry): number => {
    const part = geometry.getAttribute("aPart");
    const index = geometry.index!;
    let triangles = 0;
    for (let i = 0; i < index.count; i += 3) {
      if (characterPartVisible(part.getX(index.getX(i)), variant)) triangles++;
    }
    return triangles;
  };
  if (detail === "mid") {
    return countWorn(characterMidBatchGeometry(variant.hairStyle));
  }
  let triangles = countWorn(characterNearBodyGeometry(
    variant.presentation ?? "man", variant.bareArms, variant.shorts));
  const hair = characterNearHairGeometry(variant.hairStyle);
  if (hair) triangles += characterTriangles(hair);
  triangles += countWorn(characterFaceDetailGeometry());
  return triangles;
}

/** Dispose every shared character geometry. Called on game teardown;
 * the next game rebuilds them, so a disposed GPU buffer is never
 * reused by a rebuilt world. */
export function disposeCharacterGeometries(): void {
  for (const geometry of nearBodyGeometries.values()) geometry.dispose();
  nearBodyGeometries.clear();
  midFullGeometry?.dispose();
  midFullGeometry = null;
  for (const geometry of nearHairGeometries.values()) geometry.dispose();
  nearHairGeometries.clear();
  for (const geometry of midBatchGeometries.values()) geometry.dispose();
  midBatchGeometries.clear();
  faceDetailGeometry?.dispose();
  faceDetailGeometry = null;
  for (const geometry of farPartGeometries.values()) geometry.dispose();
  farPartGeometries.clear();
}

// --- far instanced parts -----------------------------------------------------
//
// The far crowd is one instanced mesh per body part for everybody,
// segmented from the far sculpt so the silhouette matches the near
// and mid bodies it hands off to. Region ids are the pipeline's:
// 0 torso, 1 pelvis, 2/3 upperArm L/R, 4/5 foreArm, 6/7 hand,
// 8/9 thigh, 10/11 shin, 12/13 foot, 14 head, 15 neck, 16 eyes,
// 17 brows. Garment shells ride with their limb; the coat shell is
// the torso, the pants shell the pelvis/thighs. Coordinates stay in
// bind space; game.ts places each part by its pivot offsets below.

export const FAR_PIVOTS = {
  pelvisY: 0.97, torsoY: 1.2, skirtY: 1.04, shoulderY: 1.45,
  headY: 1.66, neckY: 1.52, armX: 0.2, legX: 0.11,
  upperArm: 0.27, foreArm: 0.26, thigh: 0.43, shin: 0.43,
  packY: 1.2, toteSideY: 1.04,
} as const;

/** Bind-space pivot each far part is translated to its origin by, so
 * the crowd pose math places parts by joint, as it always has. */
const FAR_PART_PIVOTS: Record<string, [number, number, number]> = {
  torso: [0, 1.2, 0], detail: [0, 1.2, 0], shirt: [0, 1.2, 0],
  pelvis: [0, 0.97, 0], skirt: [0, 1.04, 0], scarf: [0, 1.52, 0],
  pack: [0, 1.2, 0], tote: [0.27, 1.04, 0],
  head: [0, 1.66, 0], neck: [0, 1.52, 0], face: [0, 1.66, 0],
  eyes: [0, 1.66, 0], brows: [0, 1.66, 0],
  beard: [0, 1.66, 0], glasses: [0, 1.66, 0],
  hair0: [0, 1.66, 0], hair1: [0, 1.66, 0], hair2: [0, 1.66, 0],
  hair3: [0, 1.66, 0], hair5: [0, 1.66, 0],
  cap: [0, 1.66, 0], capHair: [0, 1.66, 0],
  upperArm: [-0.2, 1.45, 0], foreArm: [-0.27, 1.18, 0],
  hand: [-0.27, 0.95, 0],
  thigh: [-0.11, 0.92, 0], shin: [-0.11, 0.49, 0], shoe: [-0.11, 0.06, 0],
};

const farPartGeometries = new Map<string, THREE.BufferGeometry>();

function farGeometry(
  name: string,
  build: (b: GeoBuilder) => void,
): THREE.BufferGeometry {
  let geometry = farPartGeometries.get(name);
  if (!geometry) {
    const b = newGeoBuilder();
    build(b);
    geometry = finishGeoBuilder(b);
    const pivot = FAR_PART_PIVOTS[name.replace(/R$/, "")];
    if (pivot) geometry.translate(-pivot[0], -pivot[1], -pivot[2]);
    if (name.endsWith("R")) {
      geometry.scale(-1, 1, 1);
      // Mirroring flips triangle winding: without reversing it
      // every right-side part is inside-out. The cloth materials
      // are double-sided so sleeves hid it, but the crowd's
      // skin material is single-sided — right hands rendered
      // through their own backs, palm and back swapped, the
      // wrong-looking NPC hands of the owner's screenshot.
      const index = geometry.getIndex();
      if (index) {
        for (let t = 0; t + 2 < index.count; t += 3) {
          const b = index.getX(t + 1);
          index.setX(t + 1, index.getX(t + 2));
          index.setX(t + 2, b);
        }
        index.needsUpdate = true;
      }
    }
    farPartGeometries.set(name, geometry);
  }
  return geometry;
}

/** Sculpt triangles whose vertices all sit in `regions` (and garment
 * in `garments` when given), optionally only the garment shell.
 * Head and face segments read the mid sculpt, not the far one: at
 * far decimation the head is 98 triangles with a pointed crown and
 * diamond eyes, and the street crowd is now the only crowd — every
 * close NPC wears this head (owner screenshots, 2026-12-22:
 * "something is off with heads of NPCs"). The body keeps the far
 * budget; a head is where a person is read. */
function appendFarSegment(
  b: GeoBuilder, regions: number[], garments?: number[], shellOnly = false,
  source = "manFar",
): void {
  const mesh = decodeSculpt(source);
  const wanted = (v: SculptVertex) =>
    regions.includes(v.region) && (!garments || garments.includes(v.garment));
  if (!shellOnly) {
    const ids = new Map<number, number>();
    for (const tri of mesh.tris) {
      // Majority rule: boundary triangles belong to both neighbours,
      // so segmented parts overlap at joints instead of gapping.
      if (tri.filter((i) => wanted(mesh.verts[i]!)).length < 2) continue;
      for (const i of tri) {
        if (!ids.has(i)) {
          const v = mesh.verts[i]!;
          ids.set(i, pushSculptVertex(b, v, CHARACTER_PARTS.body, v.p, v.n,
            sculptShade(v, false)));
        }
      }
      b.index.push(ids.get(tri[0])!, ids.get(tri[1])!, ids.get(tri[2])!);
    }
  }
  if (garments) appendFarShell(b, mesh, regions, garments);
}

function appendFarShell(
  b: GeoBuilder, mesh: SculptMesh, regions: number[], garments: number[],
): void {
  for (const garment of garments) {
    const shell = GARMENT_SHELLS[garment];
    if (!shell) continue;
    const shellTris = mesh.tris.filter((tri) =>
      tri.every((i) => mesh.verts[i]!.garment === garment) &&
      tri.filter((i) => regions.includes(mesh.verts[i]!.region)).length >= 2);
    const ids = new Map<number, number>();
    for (const tri of shellTris) {
      for (const i of tri) {
        if (ids.has(i)) continue;
        const v = mesh.verts[i]!;
        const p: [number, number, number] = [
          v.p[0] + v.n[0] * shell.offset,
          v.p[1] + v.n[1] * shell.offset,
          v.p[2] + v.n[2] * shell.offset,
        ];
        const id = pushSculptVertex(b, v, CHARACTER_PARTS.body, p, v.n,
          sculptShade(v, true), 3);
        b.palette[id] = paletteSlotIndex(shell.palette);
        ids.set(i, id);
      }
      b.index.push(ids.get(tri[0])!, ids.get(tri[1])!, ids.get(tri[2])!);
    }
  }
}

/** Keep only the builder triangles whose first vertex wears one of
 * `palettes`. The instanced crowd colours a whole part with one
 * instance colour, so a part that carries two palette slots (eyes
 * and brows, cap and the hair under it) must ship as two parts or
 * one slot's colour paints the other — the crowd's eyes and brows
 * were both near-black, its cap wearers' hair the cap's accent. */
function filterBuilderByPalette(b: GeoBuilder, palettes: number[]): void {
  const kept: number[] = [];
  for (let t = 0; t + 2 < b.index.length; t += 3) {
    if (palettes.includes(b.palette[b.index[t]!]!)) {
      kept.push(b.index[t]!, b.index[t + 1]!, b.index[t + 2]!);
    }
  }
  b.index = kept;
}

/** Bake a palette slot's colour into the vertex colours (times the
 * shade already there), for parts the crowd instances white: the
 * eyes keep their whites and irises instead of taking the brows'
 * instance colour. */
function bakePaletteVertexColors(
  b: GeoBuilder, colors: Record<number, [number, number, number]>,
): void {
  for (let i = 0; i < b.palette.length; i++) {
    const c = colors[b.palette[i]!];
    if (!c) continue;
    b.color[i * 3] = b.color[i * 3]! * c[0];
    b.color[i * 3 + 1] = b.color[i * 3 + 1]! * c[1];
    b.color[i * 3 + 2] = b.color[i * 3 + 2]! * c[2];
  }
}

/** One far part geometry by name, in bind space (game.ts offsets it
 * to its pivot). Names: torso, detail, pelvis, shirt, skirt, scarf,
 * pack, tote, head, neck, eyes, brows, beard, glasses,
 * hair0..5, cap, capHair, upperArm, foreArm, hand, thigh, shin,
 * shoe, plus mirrored right-side limbs (upperArmR, foreArmR,
 * handR, thighR, shinR, shoeR). Geometry is pivot-local: place it
 * at the joint. */
export function characterFarPartGeometry(name: string): THREE.BufferGeometry | null {
  if (name === "hair4") return null;
  return farGeometry(name, (b) => {
    switch (name.replace(/R$/, "")) {
      case "torso":
        appendFarSegment(b, [0, 1], [1]);
        break;
      case "detail": {
        const pieces = accessoryPieces("mid").filter((piece) =>
          (piece.part ?? CHARACTER_PARTS.body) === CHARACTER_PARTS.body &&
          piece.palette !== "sole");
        appendPieces(b, pieces);
        break;
      }
      case "pelvis":
        appendFarSegment(b, [1], [4]);
        break;
      case "shirt": case "skirt": case "scarf": case "pack": case "tote": {
        const part = name === "shirt" ? CHARACTER_PARTS.shirt
          : name === "skirt" ? CHARACTER_PARTS.skirt
          : name === "scarf" ? CHARACTER_PARTS.scarf
          : name === "pack" ? CHARACTER_PARTS.pack
          : CHARACTER_PARTS.toteSide;
        appendPieces(b, accessoryPieces("mid").filter(
          (piece) => piece.part === part));
        break;
      }
      case "head": {
        appendFarSegment(b, [14], undefined, false, "manMid");
        // Lips keep a tint against the skin instance colour; the
        // whole head was one skin colour, mouth included.
        bakePaletteVertexColors(b, {
          [paletteSlotIndex("lip")]: [0.62, 0.36, 0.34],
        });
        break;
      }
      case "neck": {
        // A lofted neck, not the sculpt's neck region: that region
        // carries the trapezius out to ±17.8 cm, and segmented on
        // its own it hung skin spikes sideways from every NPC's
        // collar (owner screenshots). The coat shell and collar
        // already dress the shoulders; the neck only has to be a
        // neck, jaw to collar.
        appendPieces(b, [{
          geometry: profileGeometry([
            { y: 1.44, rx: 0.062, rz: 0.056, z: -0.004 },
            { y: 1.5, rx: 0.054, rz: 0.05, z: -0.002 },
            { y: 1.56, rx: 0.052, rz: 0.048 },
            { y: 1.62, rx: 0.056, rz: 0.052, z: 0.002 },
          ], { segments: 10, fullness: 0.9 }),
          palette: "skin", bone: "head", shade: 0.96, shadeBottom: 0.86,
        }]);
        break;
      }
      case "eyes": {
        appendFarSegment(b, [16], undefined, false, "manMid");
        bakePaletteVertexColors(b, {
          [paletteSlotIndex("eyeWhite")]: [0.95, 0.93, 0.9],
          [paletteSlotIndex("iris")]: [0.44, 0.32, 0.22],
          [paletteSlotIndex("hair")]: [0.16, 0.12, 0.09],
        });
        // Open the eyes a touch: at street distance the sculpt's
        // lids read as angry slits under the brow shelf.
        for (let i = 1; i < b.position.length; i += 3) {
          b.position[i] = 1.68 + (b.position[i]! - 1.68) * 1.08;
        }
        break;
      }
      case "brows": {
        appendFarSegment(b, [17], undefined, false, "manMid");
        // Thinner, a hair higher: the sculpt brows are a heavy
        // shelf that made every NPC scowl.
        for (let i = 1; i < b.position.length; i += 3) {
          b.position[i] = 1.698 + (b.position[i]! - 1.694) * 0.72;
          b.position[i + 1] = b.position[i + 1]! - 0.01;
        }
        break;
      }
      case "beard": {
        // Near detail: the mid beard is a 120-triangle chin strap
        // with a shard up each cheek; the near set wraps the jaw.
        // Tucked in and back so its cheek edge sits on the jaw
        // instead of standing off it.
        appendBeard(b, "near");
        for (let i = 0; i < b.position.length; i += 3) {
          b.position[i] = b.position[i]! * 0.96;
          b.position[i + 2] = b.position[i + 2]! - 0.006;
        }
        break;
      }
      case "glasses": appendPieces(b, glassesPieces("mid")); break;
      case "cap": case "capHair": {
        appendHair(b, 5, "mid");
        filterBuilderByPalette(b, [
          paletteSlotIndex(name === "cap" ? "accent" : "hair"),
        ]);
        break;
      }
      case "upperArm": case "foreArm": {
        // The older crowd's arms stayed connected because each
        // segment was a loft with joint balls and overlapping
        // ends (visualPlan.ts, Phase D phone-gate fix). The
        // sculpt segmentation lost both: at far decimation the
        // upper sleeve, forearm and hand are three chunky shells
        // whose end centres sit centimetres apart, so every
        // swing opened a notch at the shoulder, elbow and wrist
        // (owner screenshots, 2026-12-22, twice: "npcs arms a
        // bit disconnected"). Restore the older construction at
        // the sculpt's own measures — a tapered sleeve loft
        // centred on the joint axis, a ball at each joint it
        // owns, ends overlapping the next segment — and keep
        // the sculpted hand. Bind-space centres: the arm axis
        // sits 3.5 cm behind the torso centre, where the
        // sculpt's arm tube and hand already are.
        const upper = name.replace(/R$/, "") === "upperArm";
        const cx = upper ? -0.2 : -0.27;
        const cy = upper ? 1.45 : 1.18;
        const length = upper ? 0.27 : 0.26;
        appendPieces(b, [
          {
            geometry: limbGeometry(length,
              upper ? 0.07 : 0.052, upper ? 0.052 : 0.04,
              { bulge: upper ? 0.32 : 0.3, segments: 8 }),
            palette: upper ? "coat" : "forearm",
            bone: upper ? "armL" : "elbowL",
            matrix: pieceMatrix(cx, cy, -0.035),
            shade: 1.02, shadeBottom: 0.88, uvScale: 2,
          },
          {
            // The joint ball this segment owns: shoulder cap
            // overlapping the torso, elbow ball the forearm's
            // top wraps, cuff ball the hand emerges from.
            geometry: new THREE.SphereGeometry(
              upper ? 0.078 : 0.054, 7, 5),
            palette: upper ? "coat" : "forearm",
            bone: upper ? "armL" : "elbowL",
            matrix: pieceMatrix(cx, cy + (upper ? 0.005 : 0), -0.035,
              0, 0, 0, 1, upper ? 0.94 : 1, 1.04),
            shade: 1.0, uvScale: 2,
          },
          {
            geometry: new THREE.SphereGeometry(
              upper ? 0.054 : 0.043, 7, 5),
            palette: upper ? "coat" : "forearm",
            bone: upper ? "elbowL" : "handL",
            matrix: pieceMatrix(cx, cy - length, -0.035,
              0, 0, 0, 1, 1.08, 1.04),
            shade: 0.92, uvScale: 2,
          },
        ]);
        break;
      }
      case "hand":
        appendFarSegment(b, [6]);
        // The sculpt hand segment starts 6 cm below its pivot
        // (the forearm region owned the wrist in the full
        // sculpt), so on its own it floats under the cuff. A
        // skin wrist bridge from the pivot into the palm back
        // closes that gap at every wrist angle.
        appendPieces(b, [{
          geometry: new THREE.SphereGeometry(0.037, 7, 5),
          palette: "skin", bone: "handL",
          matrix: pieceMatrix(-0.255, 0.915, -0.05, 0, 0, 0, 0.9, 1.3, 0.95),
          shade: 0.98,
        }]);
        break;
      case "thigh": appendFarSegment(b, [8], [4]); break;
      case "shin":
        appendFarSegment(b, [10]);
        appendFarShell(b, decodeSculpt("manFar"), [10], [5]);
        break;
      case "shoe": {
        appendFarSegment(b, [12], [6]);
        appendPieces(b, accessoryPieces("mid").filter(
          (piece) => piece.palette === "sole" &&
            (piece.matrix?.elements[12] ?? 0) < 0));
        break;
      }
      default: {
        const style = Number(name.replace("hair", ""));
        if (Number.isInteger(style) && style >= 0 && style <= 5) {
          appendHair(b, style, "mid");
        }
      }
    }
  });
}

// --- palette materials -------------------------------------------------------

export interface CharacterPaletteColors {
  coat: THREE.Color; coatDark: THREE.Color; shirt: THREE.Color;
  pants: THREE.Color; skin: THREE.Color; hair: THREE.Color;
  shoes: THREE.Color; accent: THREE.Color; bag: THREE.Color;
  forearm: THREE.Color; shin: THREE.Color; sole: THREE.Color;
  dark: THREE.Color; lip: THREE.Color;
  eyeWhite: THREE.Color; iris: THREE.Color;
}

export const characterPaletteColors = (
  hex: Record<PaletteSlot, string>,
): CharacterPaletteColors => {
  const out = {} as CharacterPaletteColors;
  for (const slot of PALETTE_SLOTS) out[slot] = new THREE.Color(hex[slot]);
  return out;
};

export interface CharacterMaterial {
  material: THREE.MeshStandardMaterial;
  /** Linear colors used by the renderer, in PALETTE_SLOTS order. */
  paletteColors(): readonly THREE.Color[];
  setPalette(colors: CharacterPaletteColors): void;
  setSkinExposure(bareArms: boolean, shorts: boolean): void;
  cloneMaterial(): CharacterMaterial;
}

/** Atlas quadrant per palette slot: jacket cloth, denim, hair, skin.
 * Forearm/shin follow the summer flags so bare skin gets skin detail,
 * not jacket folds. Slot order is PALETTE_SLOTS. */
const PALETTE_GLSL = /* glsl */ `
  varying vec3 vCharacterPalette;
  varying float vCharacterRoughness;
  varying float vCharacterSlot;
  vec2 characterAtlasUv(vec2 uv, float slot, float bareArms, float shorts) {
    vec2 quadrant = vec2(0.0, 0.5);              // jacket cloth
    if (slot > 2.5 && slot < 3.5) quadrant = vec2(0.5, 0.5);        // pants: denim
    else if (slot > 4.5 && slot < 5.5) quadrant = vec2(0.0, 0.0);   // hair
    else if (slot > 3.5 && slot < 4.5) quadrant = vec2(0.5, 0.0);   // skin
    else if (slot > 8.5 && slot < 9.5 && bareArms > 0.5) quadrant = vec2(0.5, 0.0);
    else if (slot > 9.5 && slot < 10.5) quadrant = shorts > 0.5 ? vec2(0.5, 0.0) : vec2(0.5, 0.5);
    else if (slot > 12.5) quadrant = vec2(0.5, 0.0);                // lips, eyes: skin detail
    return quadrant + (0.02 + fract(uv) * 0.96) * 0.5;
  }
  float characterRoughness(float slot) {
    if (slot > 13.5) return 0.16;                 // eyes: wet gloss
    if (slot > 4.5 && slot < 5.5) return 0.36;    // hair
    if (slot > 3.5 && slot < 4.5) return 0.5;     // skin
    if (slot > 12.5 && slot < 13.5) return 0.42;  // lips
    if (slot > 5.5 && slot < 6.5) return 0.42;    // shoes
    if (slot > 10.5 && slot < 11.5) return 0.58;  // sole
    return 0.84;                                  // cloth
  }
`;

/** Fragment-side skin/hair life, shared by near and mid materials:
 * a warm wrap at grazing angles on skin (the cheapest subsurface
 * fake there is) and a soft sheen band on hair, both from the view
 * and normal the standard material already computed. No extra pass,
 * no lens — a few ALU on character pixels only. */
const CHARACTER_FRAGMENT_GLSL = /* glsl */ `
  varying vec3 vCharacterPalette;
  varying float vCharacterRoughness;
  varying float vCharacterSlot;
`;
const CHARACTER_FRAGMENT_APPLY = /* glsl */ `
  {
    vec3 characterView = normalize(vViewPosition);
    float characterFresnel = pow(1.0 - abs(dot(normal, characterView)), 3.0);
    // Segment 6: faces and hair carry a stronger warm wrap,
    // and coats catch a cool street rim, so a person reads by
    // silhouette, coat colour and hair across the avenue —
    // the reference crowd read — for a few ALU, no new pass.
    if (vCharacterSlot > 3.5 && vCharacterSlot < 4.5) {
      outgoingLight += vCharacterPalette * vec3(0.4, 0.17, 0.09)
        * characterFresnel * 0.8;
    } else if (vCharacterSlot > 4.5 && vCharacterSlot < 5.5) {
      outgoingLight += (vCharacterPalette * 0.7 + vec3(0.14, 0.12, 0.1))
        * characterFresnel * 0.75;
    } else if (vCharacterSlot < 2.5) {
      outgoingLight += (vCharacterPalette * 0.55 + vec3(0.05, 0.07, 0.11))
        * characterFresnel * 0.42;
    }
  }
`;

/** One standard material for a whole person: painted cloth/denim/
 * hair/skin detail from the shared atlas, colour from the palette
 * uniforms, baked shade from vertex colour. Fog, shadows, env light
 * and tone mapping all stay the renderer's — this only teaches the
 * material where its colours live. */
export function createCharacterMaterial(
  atlas: THREE.Texture,
  envMap?: THREE.Texture | null,
): CharacterMaterial {
  const paletteUniform = {
    value: PALETTE_SLOTS.map(() => new THREE.Color(0x888888)),
  };
  const bareArmsUniform = { value: 0 };
  const shortsUniform = { value: 0 };
  const material = new THREE.MeshStandardMaterial({
    map: atlas,
    bumpMap: atlas,
    bumpScale: 0.022,
    vertexColors: true,
    roughness: 0.88,
    metalness: 0,
    side: THREE.DoubleSide,
    // Option 2 character realism: sky environment reflection at
    // modest intensity so skin, hair, eyes and coat shoulders
    // carry the same light as the street (glossy-material env
    // sampling is the compact-lean rule; no scene-wide pass).
    ...(envMap ? { envMap } : {}),
    envMapIntensity: 0.5,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCharacterPalette = paletteUniform;
    shader.uniforms.uCharacterBareArms = bareArmsUniform;
    shader.uniforms.uCharacterShorts = shortsUniform;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", /* glsl */ `#include <common>
        attribute float aPalette;
        uniform vec3 uCharacterPalette[${PALETTE_SLOTS.length}];
        uniform float uCharacterBareArms;
        uniform float uCharacterShorts;
        ${PALETTE_GLSL}`)
      .replace("#include <uv_vertex>", /* glsl */ `#include <uv_vertex>
        #ifdef USE_MAP
          vMapUv = characterAtlasUv(vMapUv, aPalette, uCharacterBareArms, uCharacterShorts);
        #endif
        #ifdef USE_BUMPMAP
          vBumpMapUv = characterAtlasUv(vBumpMapUv, aPalette, uCharacterBareArms, uCharacterShorts);
        #endif
        vCharacterPalette = uCharacterPalette[int(aPalette + 0.5)];
        vCharacterRoughness = characterRoughness(aPalette);
        vCharacterSlot = aPalette;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        ${CHARACTER_FRAGMENT_GLSL}`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        diffuseColor.rgb *= vCharacterPalette;`)
      .replace("#include <roughnessmap_fragment>", /* glsl */ `#include <roughnessmap_fragment>
        roughnessFactor = vCharacterRoughness;`)
      .replace("#include <opaque_fragment>", /* glsl */ `
        ${CHARACTER_FRAGMENT_APPLY}
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => "character-palette-v3";
  const api: CharacterMaterial = {
    material,
    paletteColors: () => paletteUniform.value,
    setPalette(colors) {
      PALETTE_SLOTS.forEach((slot, i) => paletteUniform.value[i]!.copy(colors[slot]));
    },
    setSkinExposure(bareArms, shorts) {
      bareArmsUniform.value = bareArms ? 1 : 0;
      shortsUniform.value = shorts ? 1 : 0;
    },
    cloneMaterial() {
      // Material.clone() drops the palette shader; rebuild it and
      // carry the colours across (the ghost's translucent copy).
      const copy = createCharacterMaterial(atlas, envMap);
      const colors = {} as CharacterPaletteColors;
      PALETTE_SLOTS.forEach((slot, i) => {
        colors[slot] = paletteUniform.value[i]!.clone();
      });
      copy.setPalette(colors);
      copy.setSkinExposure(bareArmsUniform.value > 0.5, shortsUniform.value > 0.5);
      return copy;
    },
  };
  material.userData.characterMaterial = api;
  return api;
}

export interface SkinnedCharacter {
  group: THREE.Group;
  bones: Record<CharacterBoneName, THREE.Bone>;
  skeleton: THREE.Skeleton;
  body: THREE.SkinnedMesh;
  hair: THREE.SkinnedMesh;
  /** Beard + glasses; variant bones show whichever is worn. */
  face: THREE.SkinnedMesh;
  palette: CharacterMaterial;
  setVariant(variant: CharacterVariant): void;
  dispose(): void;
}

/** A near-range person: sculpted body + hair + modeled face detail,
 * three draw calls, one skeleton. The group is the caller's to
 * place; bones are the caller's to pose; geometry and atlas are
 * shared and survive. */
export function createSkinnedCharacter(
  atlas: THREE.Texture,
  envMap?: THREE.Texture | null,
): SkinnedCharacter {
  const group = new THREE.Group();
  const { root, bones, skeleton } = createCharacterSkeleton();
  group.add(root);
  const palette = createCharacterMaterial(atlas, envMap);
  const body = new THREE.SkinnedMesh(characterNearBodyGeometry(), palette.material);
  const hair = new THREE.SkinnedMesh(
    characterNearHairGeometry(0)!, palette.material);
  const face = new THREE.SkinnedMesh(characterFaceDetailGeometry(), palette.material);
  for (const mesh of [body, hair, face]) {
    mesh.frustumCulled = false;
    // No shadow-map casting, like every person before: the map is
    // static between refreshes and the contact blob follows exactly.
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.bind(skeleton);
    group.add(mesh);
  }
  return {
    group, bones, skeleton, body, hair, face, palette,
    setVariant(variant) {
      setCharacterVariant(bones, variant);
      const bodyGeometry = characterNearBodyGeometry(
        variant.presentation ?? "man", variant.bareArms, variant.shorts);
      if (body.geometry !== bodyGeometry) body.geometry = bodyGeometry;
      const hairGeometry = characterNearHairGeometry(variant.hairStyle);
      hair.visible = !!hairGeometry;
      if (hairGeometry && hair.geometry !== hairGeometry) hair.geometry = hairGeometry;
      face.visible = variant.faceStyle === 1 || variant.faceStyle === 4 ||
        variant.faceStyle === 2 || variant.faceStyle === 5;
      palette.setSkinExposure(variant.bareArms, variant.shorts);
    },
    dispose() {
      skeleton.dispose();
      palette.material.dispose();
    },
  };
}

// --- baked vertex animation (mid ring) --------------------------------------

export interface CharacterVat {
  positionTexture: THREE.DataTexture;
  vertexCount: number;
  framesPerClip: number;
  textureBytes: number;
  dispose(): void;
}

const toHalf = (value: number): number => THREE.DataUtils.toHalfFloat(
  Number.isFinite(value) ? value : 0);

/** Octahedral-pack a unit normal into one half-float-safe code:
 * two 5-bit components in a value k/1024, which half floats hold
 * exactly. Five bits a component is a few degrees of normal error —
 * invisible at mid range, and it halves the bake's texture bytes. */
export function packOctahedralNormal(normal: THREE.Vector3): number {
  const length = Math.abs(normal.x) + Math.abs(normal.y) + Math.abs(normal.z) || 1;
  let x = normal.x / length;
  let y = normal.y / length;
  if (normal.z < 0) {
    const ox = x;
    x = (1 - Math.abs(y)) * Math.sign(ox || 1);
    y = (1 - Math.abs(ox)) * Math.sign(y || 1);
  }
  const qx = Math.round((x * 0.5 + 0.5) * 31);
  const qy = Math.round((y * 0.5 + 0.5) * 31);
  return (qx * 32 + qy) / 1024;
}

/** Bake idle/walk/run from the skeleton into half-float textures:
 * one texel per vertex per frame, clips stacked. CPU skinning runs
 * once at first use; the GPU then animates the whole mid ring in one
 * instanced draw per hair batch. */
export function bakeCharacterVat(framesPerClip: number): CharacterVat {
  const geometry = characterMidFullGeometry();
  const layout = vatLayout(geometry.getAttribute("position").count, framesPerClip);
  const positionData = new Uint16Array(layout.vertexCount * layout.totalFrames * 4);
  const { root, bones, skeleton } = createCharacterSkeleton();
  const holder = new THREE.Group();
  holder.add(root);
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
  mesh.bind(skeleton);
  holder.add(mesh);
  const pos = geometry.getAttribute("position");
  const nor = geometry.getAttribute("normal");
  const skinIndex = geometry.getAttribute("skinIndex");
  const skinWeight = geometry.getAttribute("skinWeight");
  // Raw arrays and per-frame bone matrices: the bake runs at startup
  // behind the title screen, and per-vertex clones made it the
  // slowest thing there. Bone matrices are rigid (no scale in the
  // bake), so the upper 3x3 transforms normals directly.
  const posArray = pos.array as Float32Array;
  const norArray = nor.array as Float32Array;
  const indexArray = skinIndex.array as Uint16Array;
  const weightArray = skinWeight.array as Float32Array;
  const skinnedNormal = new THREE.Vector3();
  let frame = 0;
  for (const clip of VAT_CLIPS) {
    for (let f = 0; f < framesPerClip; f++, frame++) {
      const pose = characterClipPose(clip, f / framesPerClip);
      bones.hips.position.set(pose.hipsX, 0.94 + pose.hipsY, 0);
      bones.hips.rotation.set(0, pose.twist * 0.4, pose.roll);
      bones.torso.rotation.set(pose.lean, pose.twist, -pose.roll * 0.7);
      bones.head.rotation.set(pose.headPitch, pose.headYaw, 0);
      bones.legL.rotation.x = pose.thighL;
      bones.kneeL.rotation.x = pose.kneeL;
      bones.legR.rotation.x = pose.thighR;
      bones.kneeR.rotation.x = pose.kneeR;
      bones.armL.rotation.set(pose.shoulderL, 0, pose.armRollL);
      bones.elbowL.rotation.x = -pose.elbowL;
      bones.armR.rotation.set(pose.shoulderR, 0, pose.armRollR);
      bones.elbowR.rotation.x = -pose.elbowR;
      bones.footL.rotation.x = pose.footL;
      bones.footR.rotation.x = pose.footR;
      bones.handL.rotation.x = pose.shoulderL * 0.18;
      bones.handR.rotation.x = pose.shoulderR * 0.18;
      // Secondary motion, baked free: hair, pack, totes and scarf
      // lag the torso twist and roll a beat behind the gait.
      const lag = -pose.twist * 0.35;
      for (const name of ["hair0", "hair1", "hair2", "hair3", "hair5",
        "beard", "glasses"] as const) {
        bones[name].rotation.set(pose.headPitch * -0.12, lag * 0.4, pose.roll * 0.3);
      }
      bones.pack.rotation.set(pose.lean * -0.25, lag, pose.roll * 0.55);
      bones.toteSide.rotation.z = pose.roll * 0.8;
      bones.toteHand.rotation.x = pose.shoulderR * 0.3;
      bones.scarf.rotation.z = pose.roll * 0.6;
      // Variant bones stay at scale 1 in the bake: visibility is a
      // per-instance part collapse in the shader, not baked away.
      for (const name of CHARACTER_BONES) bones[name].scale.setScalar(1);
      holder.updateMatrixWorld(true);
      skeleton.update();
      const matrices = skeleton.boneMatrices;
      const base = frame * layout.vertexCount * 4;
      for (let v = 0; v < layout.vertexCount; v++) {
        const px = posArray[v * 3] as number;
        const py = posArray[v * 3 + 1] as number;
        const pz = posArray[v * 3 + 2] as number;
        const nx = norArray[v * 3] as number;
        const ny = norArray[v * 3 + 1] as number;
        const nz = norArray[v * 3 + 2] as number;
        let sx = 0, sy = 0, sz = 0, snx = 0, sny = 0, snz = 0;
        for (let k = 0; k < 4; k++) {
          const weight = weightArray[v * 4 + k] as number;
          if (weight <= 0) continue;
          const m = (indexArray[v * 4 + k] as number) * 16;
          const m0 = matrices[m] as number, m1 = matrices[m + 1] as number;
          const m2 = matrices[m + 2] as number, m4 = matrices[m + 4] as number;
          const m5 = matrices[m + 5] as number, m6 = matrices[m + 6] as number;
          const m8 = matrices[m + 8] as number, m9 = matrices[m + 9] as number;
          const m10 = matrices[m + 10] as number;
          sx += weight * (m0 * px + m4 * py + m8 * pz + (matrices[m + 12] as number));
          sy += weight * (m1 * px + m5 * py + m9 * pz + (matrices[m + 13] as number));
          sz += weight * (m2 * px + m6 * py + m10 * pz + (matrices[m + 14] as number));
          snx += weight * (m0 * nx + m4 * ny + m8 * nz);
          sny += weight * (m1 * nx + m5 * ny + m9 * nz);
          snz += weight * (m2 * nx + m6 * ny + m10 * nz);
        }
        skinnedNormal.set(snx, sny, snz).normalize();
        const o = base + v * 4;
        positionData[o] = toHalf(sx);
        positionData[o + 1] = toHalf(sy);
        positionData[o + 2] = toHalf(sz);
        positionData[o + 3] = toHalf(packOctahedralNormal(skinnedNormal));
      }
    }
  }
  mesh.material.dispose();
  skeleton.dispose();
  const makeTexture = (data: Uint16Array): THREE.DataTexture => {
    const texture = new THREE.DataTexture(
      data, layout.vertexCount, layout.totalFrames,
      THREE.RGBAFormat, THREE.HalfFloatType);
    texture.minFilter = THREE.NearestFilter;
    texture.magFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    return texture;
  };
  const positionTexture = makeTexture(positionData);
  return {
    positionTexture,
    vertexCount: layout.vertexCount,
    framesPerClip,
    textureBytes: layout.textureBytes,
    dispose() {
      positionTexture.dispose();
    },
  };
}

/** Per-instance VAT attributes, shared by every hair batch (each
 * batch owns its copy sized to the mid cap). Palette colours ride as
 * fourteen vec3 instanced attributes — variety with no texture and
 * no extra draw call. */
export interface VatInstanceAttributes {
  phase: THREE.InstancedBufferAttribute;
  blend: THREE.InstancedBufferAttribute;
  variant: THREE.InstancedBufferAttribute;
  palette: THREE.InstancedBufferAttribute[];
}

export function createVatInstanceAttributes(cap: number): VatInstanceAttributes {
  const make = (itemSize: number) => {
    const attribute = new THREE.InstancedBufferAttribute(
      new Float32Array(cap * itemSize), itemSize);
    attribute.setUsage(THREE.DynamicDrawUsage);
    return attribute;
  };
  return {
    phase: make(1),
    blend: make(3),
    variant: make(4),
    palette: PALETTE_SLOTS.map(() => make(3)),
  };
}

export function writeVatPalette(
  attributes: VatInstanceAttributes, slot: number,
  colors: CharacterPaletteColors,
): void {
  PALETTE_SLOTS.forEach((paletteSlot, i) => {
    const attribute = attributes.palette[i]!;
    const color = colors[paletteSlot];
    attribute.setXYZ(slot, color.r, color.g, color.b);
    attribute.needsUpdate = true;
  });
}

/** The mid-ring material: standard lighting/fog/shadows, position and
 * normal from the VAT bake, colour from per-instance palette
 * attributes, unworn parts collapsed. One program for every batch. */
export function createVatMaterial(
  atlas: THREE.Texture, vat: CharacterVat,
  envMap?: THREE.Texture | null,
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    map: atlas,
    bumpMap: atlas,
    bumpScale: 0.022,
    vertexColors: true,
    roughness: 0.88,
    metalness: 0,
    side: THREE.DoubleSide,
    // Same sky reflection as the near material (Option 2), so
    // the crowd ring and the main character share one light.
    ...(envMap ? { envMap } : {}),
    envMapIntensity: 0.5,
  });
  const paletteDeclarations = PALETTE_SLOTS
    .map((_, i) => `attribute vec3 aVatPalette${i};`).join("\n");
  const paletteSelect = PALETTE_SLOTS
    .map((_, i) => `if (slot < ${i}.5) return aVatPalette${i};`).join("\n");
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uVatPosition = { value: vat.positionTexture };
    shader.uniforms.uVatSize = {
      value: new THREE.Vector2(vat.vertexCount, vat.framesPerClip * VAT_CLIPS.length),
    };
    shader.uniforms.uVatFrames = { value: vat.framesPerClip };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", /* glsl */ `#include <common>
        attribute float aPalette;
        attribute float aPart;
        attribute float aVertexId;
        attribute float aVatPhase;
        attribute vec3 aVatBlend;
        attribute vec4 aVatVariant;
        ${paletteDeclarations}
        uniform sampler2D uVatPosition;
        uniform vec2 uVatSize;
        uniform float uVatFrames;
        ${PALETTE_GLSL}
        vec3 vatPaletteColor(float slot) {
          ${paletteSelect}
          return aVatPalette${PALETTE_SLOTS.length - 1};
        }
        bool vatPartVisible(float part) {
          float hairStyle = aVatVariant.x;
          float bag = aVatVariant.y;
          float flags = aVatVariant.z;
          float faceStyle = aVatVariant.w;
          float scarf = mod(flags, 2.0);
          float coatLong = mod(floor(flags / 2.0), 2.0);
          float bareArms = mod(floor(flags / 4.0), 2.0);
          float shorts = mod(floor(flags / 8.0), 2.0);
          float woman = mod(floor(flags / 16.0), 2.0);
          if (part > 0.5 && part < 6.5) {
            return hairStyle < 3.5 || hairStyle > 4.5
              ? abs(part - 1.0 - hairStyle) < 0.5 : false;
          }
          if (part > 6.5 && part < 7.5) return abs(bag - 1.0) < 0.5;
          if (part > 7.5 && part < 8.5) return abs(bag - 2.0) < 0.5;
          if (part > 8.5 && part < 9.5) return abs(bag - 3.0) < 0.5;
          if (part > 9.5 && part < 10.5) return scarf > 0.5;
          if (part > 10.5 && part < 11.5) return coatLong > 0.5;
          if (part > 11.5 && part < 12.5) return coatLong < 0.5;
          if (part > 13.5 && part < 14.5) {
            return abs(faceStyle - 1.0) < 0.5 || abs(faceStyle - 4.0) < 0.5;
          }
          if (part > 14.5 && part < 15.5) {
            return abs(faceStyle - 2.0) < 0.5 || abs(faceStyle - 5.0) < 0.5;
          }
          if (part > 15.5 && part < 16.5) return woman < 0.5 && bareArms < 0.5;
          if (part > 16.5 && part < 17.5) return woman < 0.5 && shorts < 0.5;
          if (part > 17.5 && part < 18.5) return woman < 0.5;
          if (part > 18.5 && part < 19.5) return woman > 0.5;
          if (part > 19.5 && part < 20.5) return woman > 0.5 && bareArms < 0.5;
          if (part > 20.5 && part < 21.5) return woman > 0.5 && shorts < 0.5;
          return true;
        }
        vec4 vatSample(float frame) {
          vec2 uv = vec2((aVertexId + 0.5) / uVatSize.x,
                         (frame + 0.5) / uVatSize.y);
          return texture2D(uVatPosition, uv);
        }
        vec3 vatDecodeNormal(float packed) {
          float code = floor(packed * 1024.0 + 0.5);
          float qx = floor(code / 32.0);
          float qy = code - qx * 32.0;
          vec2 oct = vec2(qx, qy) / 31.0 * 2.0 - 1.0;
          vec3 n = vec3(oct.x, oct.y, 1.0 - abs(oct.x) - abs(oct.y));
          if (n.z < 0.0) {
            n.xy = (1.0 - abs(n.yx)) * sign(n.xy + vec2(0.0001));
          }
          return normalize(n);
        }
        void vatClip(float clip, float phase, float weight,
                     inout vec3 pos, inout vec3 nor) {
          if (weight <= 0.001) return;
          float frameFloat = fract(phase) * uVatFrames;
          float frameA = floor(frameFloat);
          float frameB = mod(frameA + 1.0, uVatFrames);
          float mixAmount = frameFloat - frameA;
          float base = clip * uVatFrames;
          vec4 a = vatSample(base + frameA);
          vec4 b = vatSample(base + frameB);
          pos += weight * mix(a.xyz, b.xyz, mixAmount);
          nor += weight * mix(vatDecodeNormal(a.w), vatDecodeNormal(b.w), mixAmount);
        }`)
      .replace("#include <uv_vertex>", /* glsl */ `#include <uv_vertex>
        float vatFlags = aVatVariant.z;
        float vatBareArms = mod(floor(vatFlags / 4.0), 2.0);
        float vatShorts = mod(floor(vatFlags / 8.0), 2.0);
        #ifdef USE_MAP
          vMapUv = characterAtlasUv(vMapUv, aPalette, vatBareArms, vatShorts);
        #endif
        #ifdef USE_BUMPMAP
          vBumpMapUv = characterAtlasUv(vBumpMapUv, aPalette, vatBareArms, vatShorts);
        #endif
        vCharacterPalette = vatPaletteColor(aPalette);
        vCharacterRoughness = characterRoughness(aPalette);`)
      .replace("#include <beginnormal_vertex>", /* glsl */ `
        vec3 vatPosition = vec3(0.0);
        vec3 vatNormal = vec3(0.0);
        vatClip(0.0, aVatPhase, aVatBlend.x, vatPosition, vatNormal);
        vatClip(1.0, aVatPhase, aVatBlend.y, vatPosition, vatNormal);
        vatClip(2.0, aVatPhase, aVatBlend.z, vatPosition, vatNormal);
        if (!vatPartVisible(aPart)) vatPosition = vec3(0.0);
        vec3 objectNormal = normalize(vatNormal + vec3(0.0, 0.0001, 0.0));
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3( tangent.xyz );
        #endif`)
      .replace("#include <begin_vertex>", /* glsl */ `
        vec3 transformed = vatPosition;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", /* glsl */ `#include <common>
        ${CHARACTER_FRAGMENT_GLSL}`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        diffuseColor.rgb *= vCharacterPalette;`)
      .replace("#include <roughnessmap_fragment>", /* glsl */ `#include <roughnessmap_fragment>
        roughnessFactor = vCharacterRoughness;`)
      .replace("#include <opaque_fragment>", /* glsl */ `
        ${CHARACTER_FRAGMENT_APPLY}
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => "character-vat-v3";
  return material;
}
