// People, shaped rather than assembled from primitives.
//
// A capsule torso is an egg however good its jacket texture is: no waist,
// no shoulder slope, no flat of the back, and the arms hang off a barrel.
// These geometries are lofts — elliptical (slightly super-elliptical, so
// a chest is fuller across the front and a backpack has real corners)
// cross-sections stacked along a profile that follows the body: hem,
// waist, chest, shoulder line, the slope in to the neck; a thigh that is
// thick at the top and a knee that is not; a calf, an ankle, a sleeve
// that narrows to the cuff. The player, the instanced crowd and the
// people inside rooms all wear the same shapes, so nobody in the city is
// built to a different standard, and every shape costs about the
// triangles the capsule it replaces did.

import * as THREE from "three";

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
 * numbers are a person, not a barrel: the waist is 4 cm narrower than
 * the chest on each side, the chest is deeper than the waist and sits a
 * little forward, the shoulder line is the widest thing on the body and
 * then the trapezius slopes in to a neck a collar can stand around. */
export function torsoGeometry(segments = 22): THREE.BufferGeometry {
  return profileGeometry([
    { y: 0.0, rx: 0.181, rz: 0.124, z: -0.002 },
    { y: 0.035, rx: 0.179, rz: 0.122, z: -0.002 },
    { y: 0.11, rx: 0.167, rz: 0.115 },
    { y: 0.19, rx: 0.165, rz: 0.116, z: 0.002 },
    { y: 0.28, rx: 0.176, rz: 0.125, z: 0.005 },
    { y: 0.38, rx: 0.189, rz: 0.132, z: 0.007 },
    { y: 0.47, rx: 0.197, rz: 0.129, z: 0.005 },
    { y: 0.535, rx: 0.201, rz: 0.121, z: 0.002 },
    { y: 0.585, rx: 0.188, rz: 0.111 },
    { y: 0.625, rx: 0.152, rz: 0.099, z: -0.002 },
    { y: 0.66, rx: 0.104, rz: 0.083, z: -0.003 },
    { y: 0.685, rx: 0.07, rz: 0.066, z: -0.003 },
  ], { segments, fullness: 0.78 });
}

/** Jeans over hips: belt line, hip bones, the seat, and a taper into the
 * thighs instead of a ball the legs are stuck into. y=0 is the hip
 * joint line; the belt sits at +0.13. */
export function pelvisGeometry(segments = 20): THREE.BufferGeometry {
  return profileGeometry([
    { y: -0.165, rx: 0.118, rz: 0.088, z: -0.004 },
    { y: -0.11, rx: 0.152, rz: 0.104, z: -0.008 },
    { y: -0.04, rx: 0.172, rz: 0.116, z: -0.009 },
    { y: 0.03, rx: 0.176, rz: 0.117, z: -0.006 },
    { y: 0.09, rx: 0.169, rz: 0.112, z: -0.003 },
    { y: 0.135, rx: 0.163, rz: 0.108 },
  ], { segments, fullness: 0.8 });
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
  return profileGeometry([
    at(-0.035, 0.72),
    at(0.02, 0.96),
    at(bulge, 1.05),
    at(Math.min(0.86, bulge + 0.36), 0.94),
    at(0.96, 0.94),
    at(1.02, 0.78),
  ], { segments: options.segments ?? 14, fullness: options.fullness ?? 0.9 });
}

/** A backpack with corners: a flat back against the jacket, a fuller
 * outer face, a lid that rounds over and a base that sags a little.
 * Centred on its own middle; -z is the face the street sees. */
export function backpackGeometry(segments = 18): THREE.BufferGeometry {
  return profileGeometry([
    { y: -0.245, rx: 0.128, rz: 0.072, z: -0.006 },
    { y: -0.21, rx: 0.156, rz: 0.09, z: -0.01 },
    { y: -0.1, rx: 0.166, rz: 0.098, z: -0.012 },
    { y: 0.05, rx: 0.164, rz: 0.096, z: -0.01 },
    { y: 0.16, rx: 0.154, rz: 0.088, z: -0.006 },
    { y: 0.225, rx: 0.128, rz: 0.074 },
    { y: 0.26, rx: 0.088, rz: 0.054, z: 0.004 },
  ], { segments, fullness: 0.58 });
}

/** Long hair as a fall, not a capsule: full at the crown, lying flatter
 * against the back, and tapering to uneven ends below the shoulders.
 * y=0 is the centre of the head. */
export function longHairGeometry(segments = 16): THREE.BufferGeometry {
  return profileGeometry([
    { y: 0.145, rx: 0.082, rz: 0.07, z: -0.03 },
    { y: 0.08, rx: 0.126, rz: 0.088, z: -0.045 },
    { y: -0.02, rx: 0.136, rz: 0.082, z: -0.058 },
    { y: -0.16, rx: 0.128, rz: 0.068, z: -0.07 },
    { y: -0.3, rx: 0.114, rz: 0.056, z: -0.076 },
    { y: -0.42, rx: 0.09, rz: 0.042, z: -0.078 },
    { y: -0.5, rx: 0.052, rz: 0.026, z: -0.076 },
  ], { segments, fullness: 0.74 });
}

/** The nape of a short haircut: hair that ends in a taper at the neck
 * instead of a helmet rim running level all the way round. y=0 is the
 * centre of the head, and only the back of it is meant to show. */
export function napeGeometry(segments = 16): THREE.BufferGeometry {
  return profileGeometry([
    { y: -0.185, rx: 0.052, rz: 0.03, z: -0.082 },
    { y: -0.13, rx: 0.092, rz: 0.052, z: -0.082 },
    { y: -0.05, rx: 0.116, rz: 0.07, z: -0.07 },
    { y: 0.04, rx: 0.122, rz: 0.082, z: -0.052 },
    { y: 0.1, rx: 0.11, rz: 0.08, z: -0.036 },
  ], { segments, fullness: 0.8 });
}
