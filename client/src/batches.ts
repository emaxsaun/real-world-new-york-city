// Merged-geometry batches: the whole city in a few dozen draw calls.
//
// Indexed since the 2026-12-26 phone reload route (Times Square ->
// Royal Seafood, deterministic): every quad used to store six
// vertices and every merged box/cylinder was exploded to
// non-indexed triangles, so a dense tile held roughly a third more
// vertex bytes than its triangles need — in GPU buffers and in the
// CPU attribute arrays three.js retains beside them. The triangles,
// winding, UVs, colours and flat normals are the same; only the
// duplicated corners are shared through an index now. Graphics
// unchanged, held geometry smaller on every tile, phone first.

import * as THREE from "three";

export type V3 = [number, number, number];

/** Flat normal of triangle a-b-c, zero for a degenerate sliver —
 * the same answer computeVertexNormals gave the non-indexed form. */
function faceNormal(a: V3, b: V3, c: V3): V3 {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz);
  return len > 0 ? [nx / len, ny / len, nz / len] : [0, 0, 0];
}

/** Quads and triangles with UVs and vertex colors, merged into one mesh. */
export class QuadBatch {
  pos: number[] = [];
  norm: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];

  private vert(p: V3, u: number, v: number, c: THREE.Color, n: V3): number {
    const at = this.pos.length / 3;
    this.pos.push(p[0], p[1], p[2]);
    this.norm.push(n[0], n[1], n[2]);
    this.uv.push(u, v);
    this.col.push(c.r, c.g, c.b);
    return at;
  }
  triangle(a: V3, b: V3, c: V3, uvs: [number, number][], color: THREE.Color) {
    const n = faceNormal(a, b, c);
    const ia = this.vert(a, uvs[0]?.[0] ?? 0, uvs[0]?.[1] ?? 0, color, n);
    const ib = this.vert(b, uvs[1]?.[0] ?? 0, uvs[1]?.[1] ?? 0, color, n);
    const ic = this.vert(c, uvs[2]?.[0] ?? 0, uvs[2]?.[1] ?? 0, color, n);
    this.idx.push(ia, ib, ic);
  }
  quad(a: V3, b: V3, c: V3, d: V3, u0: number, v0: number, u1: number, v1: number, color: THREE.Color) {
    this.quadColors(a, b, c, d, u0, v0, u1, v1, [color, color, color, color]);
  }
  /** Per-vertex colours: baked AO bands (Phase B). The gradient is
   * only honest across the band it was split for — callers split
   * walls at the band edges instead of stretching shade over a
   * whole facade. */
  triangleColors(a: V3, b: V3, c: V3, uvs: [number, number][],
    colors: [THREE.Color, THREE.Color, THREE.Color]) {
    const n = faceNormal(a, b, c);
    const ia = this.vert(a, uvs[0]?.[0] ?? 0, uvs[0]?.[1] ?? 0, colors[0], n);
    const ib = this.vert(b, uvs[1]?.[0] ?? 0, uvs[1]?.[1] ?? 0, colors[1], n);
    const ic = this.vert(c, uvs[2]?.[0] ?? 0, uvs[2]?.[1] ?? 0, colors[2], n);
    this.idx.push(ia, ib, ic);
  }
  quadColors(a: V3, b: V3, c: V3, d: V3, u0: number, v0: number, u1: number, v1: number,
    colors: [THREE.Color, THREE.Color, THREE.Color, THREE.Color]) {
    // One normal from the quad's diagonals: identical to the two
    // triangle normals on a planar quad (walls, signs, ground),
    // and the honest average on the rare twisted ribbon quad.
    const n = faceNormal(a, c, [a[0] + d[0] - b[0], a[1] + d[1] - b[1], a[2] + d[2] - b[2]]);
    const ia = this.vert(a, u0, v0, colors[0], n);
    const ib = this.vert(b, u1, v0, colors[1], n);
    const ic = this.vert(c, u1, v1, colors[2], n);
    const id = this.vert(d, u0, v1, colors[3], n);
    this.idx.push(ia, ib, ic, ia, ic, id);
  }
  /** A wall band whose foot and head wear different AO factors. */
  wallBand(a: [number, number], b: [number, number], y0: number, y1: number,
    u0: number, v0: number, u1: number, v1: number,
    color: THREE.Color, footFactor: number, headFactor: number) {
    const foot = color.clone().multiplyScalar(footFactor);
    const head = color.clone().multiplyScalar(headFactor);
    this.quadColors(
      [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]],
      u0, v0, u1, v1, [foot, foot, head, head]);
  }
  /** A vertical wall between two ground points. */
  wall(a: [number, number], b: [number, number], y0: number, y1: number, u0: number, v0: number, u1: number, v1: number, color: THREE.Color) {
    this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], u0, v0, u1, v1, color);
  }
  /** A freestanding sign readable from BOTH sides: two faces a few
   * centimetres apart, each wound and UV-mapped for its own viewer.
   * One DoubleSide plane is how "Grand Central Terminal" came back
   * mirrored on the back — text never rides a single plane again. */
  signWall(a: [number, number], b: [number, number], y0: number, y1: number, u0: number, v0: number, u1: number, v1: number, color: THREE.Color) {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * 0.03;
    const nz = (dx / len) * 0.03;
    this.wall([a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], y0, y1, u0, v0, u1, v1, color);
    this.wall([b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz], y0, y1, u0, v0, u1, v1, color);
  }
  /** A flat ground quad whose UVs are given per corner, in meters. */
  flat(pts: [number, number][], y: number, uvs: [number, number][], color: THREE.Color) {
    const [a, b, c, d] = pts;
    if (!a || !b || !c || !d) return;
    const pa: V3 = [a[0], y, a[1]], pb: V3 = [b[0], y, b[1]];
    const pc: V3 = [c[0], y, c[1]], pd: V3 = [d[0], y, d[1]];
    const n = faceNormal(pa, pb, pc);
    const ia = this.vert(pa, uvs[0]?.[0] ?? 0, uvs[0]?.[1] ?? 0, color, n);
    const ib = this.vert(pb, uvs[1]?.[0] ?? 0, uvs[1]?.[1] ?? 0, color, n);
    const ic = this.vert(pc, uvs[2]?.[0] ?? 0, uvs[2]?.[1] ?? 0, color, n);
    const id = this.vert(pd, uvs[3]?.[0] ?? 0, uvs[3]?.[1] ?? 0, color, n);
    this.idx.push(ia, ib, ic, ia, ic, id);
  }
  get empty() {
    return this.pos.length === 0;
  }
  build(material: THREE.Material, cast = false, receive = true): THREE.Mesh {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(this.norm, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    geo.setIndex(this.idx);
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    return mesh;
  }
}

/** Alpha-gradient decals merged into one mesh: building-base AO,
 * inside-corner shade and pooled emissive spill (Phase B). Colour
 * and alpha ride a 4-component vertex colour, so one draw call per
 * tile per kind carries every gradient — no textures, no lights.
 * The decal materials are unlit (MeshBasicMaterial), so no normal
 * attribute is stored at all. */
export class DecalBatch {
  pos: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  quads = 0;

  private vert(p: V3, color: THREE.Color, alpha: number): number {
    const at = this.pos.length / 3;
    this.pos.push(p[0], p[1], p[2]);
    this.col.push(color.r, color.g, color.b,
      Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 0)));
    return at;
  }
  /** Corners in order a-b-c-d around the quad, alpha per corner. */
  quad(a: V3, b: V3, c: V3, d: V3, color: THREE.Color,
    alphas: [number, number, number, number]) {
    const ia = this.vert(a, color, alphas[0]);
    const ib = this.vert(b, color, alphas[1]);
    const ic = this.vert(c, color, alphas[2]);
    const id = this.vert(d, color, alphas[3]);
    this.idx.push(ia, ib, ic, ia, ic, id);
    this.quads++;
  }
  get empty() {
    return this.pos.length === 0;
  }
  build(material: THREE.Material): THREE.Mesh {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 4));
    geo.setIndex(this.idx);
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    return mesh;
  }
}

/** Boxes, cylinders and rods with vertex colors, merged into one mesh. */
export class GeoBatch {
  pos: number[] = [];
  norm: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];

  add(geometry: THREE.BufferGeometry, color: THREE.Color, matrix?: THREE.Matrix4,
    tint?: (x: number, y: number, z: number) => number) {
    // Clone, never explode: the source keeps its index (a box is
    // 24 vertices, not 36; a cylinder far fewer), the batch index
    // offsets it, and a shared source geometry is never mutated
    // by the placement matrix.
    const geo = geometry.clone();
    if (matrix) geo.applyMatrix4(matrix);
    const p = geo.getAttribute("position");
    const n = geo.getAttribute("normal");
    const t = geo.getAttribute("uv");
    const c = geo.getAttribute("color");
    const base = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.norm.push(n ? n.getX(i) : 0, n ? n.getY(i) : 1, n ? n.getZ(i) : 0);
      this.uv.push(t ? t.getX(i) : 0, t ? t.getY(i) : 0);
      // A canopy or a rock is never one value: the tint lets a caller
      // shade a merged part by where each vertex actually sits. A
      // source geometry that already carries vertex colours (a wheel
      // merging into parked trim) keeps them, multiplied by the
      // caller's colour.
      const f = tint ? tint(p.getX(i), p.getY(i), p.getZ(i)) : 1;
      this.col.push(
        color.r * f * (c ? c.getX(i) : 1),
        color.g * f * (c ? c.getY(i) : 1),
        color.b * f * (c ? c.getZ(i) : 1));
    }
    if (geo.index) {
      for (let i = 0; i < geo.index.count; i++) this.idx.push(base + geo.index.getX(i));
    } else {
      for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    }
  }
  private place(x: number, y: number, z: number, rotY = 0, rotX = 0, rotZ = 0): THREE.Matrix4 {
    return new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ)),
      new THREE.Vector3(1, 1, 1),
    );
  }
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: THREE.Color, rotY = 0) {
    this.add(new THREE.BoxGeometry(sx, sy, sz), color, this.place(x, y, z, rotY));
  }
  cyl(x: number, y: number, z: number, r: number, h: number, color: THREE.Color, seg = 10, rTop = r) {
    this.add(new THREE.CylinderGeometry(rTop, r, h, seg), color, this.place(x, y, z));
  }
  cone(x: number, y: number, z: number, r: number, h: number, color: THREE.Color, seg = 12) {
    this.add(new THREE.ConeGeometry(r, h, seg), color, this.place(x, y, z));
  }
  sphere(x: number, y: number, z: number, r: number, color: THREE.Color, squash = 1) {
    const geo = new THREE.SphereGeometry(r, 12, 9);
    geo.scale(1, squash, 1);
    this.add(geo, color, this.place(x, y, z));
  }
  /** A rod between two points — railings, braces, mast arms, legs. */
  rod(a: V3, b: V3, r: number, color: THREE.Color) {
    const from = new THREE.Vector3(...a);
    const to = new THREE.Vector3(...b);
    const dir = to.clone().sub(from);
    const len = dir.length();
    if (len < 0.01) return;
    const matrix = new THREE.Matrix4().compose(
      from.add(to).multiplyScalar(0.5),
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()),
      new THREE.Vector3(1, 1, 1),
    );
    this.add(new THREE.CylinderGeometry(r, r, len, 7), color, matrix);
  }
  geometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(this.norm, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    geo.setIndex(this.idx);
    return geo;
  }
  get empty() {
    return this.pos.length === 0;
  }
  build(material: THREE.Material, cast = true, receive = true): THREE.Mesh {
    const mesh = new THREE.Mesh(this.geometry(), material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    return mesh;
  }
}
