// Modeled landmark geometry as solid flight volumes, after the
// owner retest 2026-12-26: "when flying I can fly through the
// planetarium glass structure, that should be blocked, I'm ok
// landing on the museum roof" — and, clarified, landing on top
// of the glass cube itself is allowed too. Guggenheim roof the
// same: sides blocked, roof landable.
//
// Why these volumes exist: free-fly collision is the mapped
// footprint polys plus the tile colliders. The Rose Center cube
// stands in a hole carved in the AMNH footprint (amnhMassing.ts)
// and was drawn with no colliders at all, so the one volume the
// poly deliberately does not cover was the one volume flight
// passed through. The Guggenheim rotunda/annex are drawn over
// their footprint at heights the footprint does not promise
// (cap 28.95 m, skylight 29.7 m, annex 34 m) with no colliders,
// so flight above the mapped height crossed drawn cream rings.
//
// One spec per modeled volume, registered by the tile builder
// exactly where it draws the geometry (same centre, same
// dimensions — the drawing reads these constants), then spent
// three ways in game.ts: collideFreeFlyBody pushes the prone
// capsule out of the sides, supportBelow offers a landable top
// to a descending body, and surfaceAt keeps feet on that top
// while walking it. Walking colliders are added separately
// where a roof-level walker can reach the glass (Rose cube,
// Guggenheim annex); the rotunda gets none, because perimeter
// circles there could seal the Fifth Avenue entrance the
// footprint poly already guards at street level.
//
// Same-class audit of the other Tier 1 icon recipes
// (2026-12-26): Unisphere globe was basin-collider only
// (h 10 under an 18 m sphere) — volume added, top landable.
// Empire/Chrysler crowns and masts rise past any height the
// footprint promises — profile volumes added, not landable
// (a descending body slides off the crown to the roof).
// AMNH pavilion copper roof (apex 22.4 over a 20 m poly) —
// box volume, not landable. Liberty and One World Trade
// Center sit inside the restricted keep-out cylinders, so no
// volume can be reached. Vessel, Cyclone, Wonder Wheel,
// Parachute Jump and bridge cables are open lattice: flight
// between members is the structure working as built, and the
// members walking collides with (legs, posts, towers) already
// collide in flight through the same collider list. Ballpark
// bowls collide as railings/walls in both modes. Flatiron's
// tip pier stands inside its footprint poly. Alamo's cube
// already carries a full-height collider.
//
// Pure and tested (tests/accuracy-phase3.check.ts).

import { ROSE_CENTER } from "./amnhMassing";
import { AMNH_FRAME, localToWorld } from "./entranceSteps";

export interface VolumeBand {
  y0: number;
  y1: number;
  r: number;
}

export interface FlightVolume {
  id: string;
  /** Roof name for touchdown copy ("the roof of …"). */
  label: string;
  kind: "box" | "cylinder" | "sphere";
  x: number;
  z: number;
  base: number;
  top: number;
  /** Box only: unit axis of the plan, half extents along it and
   * across it. The Rose cube turns to the footprint grid. */
  ux?: number;
  uz?: number;
  halfU?: number;
  halfV?: number;
  /** Cylinder only: stacked radius bands, bottom to top. The
   * top surface at a distance is the highest band wide enough
   * to reach it, so a skylight disc over a cap ring answers
   * 29.7 at the centre and 28.95 on the ring. */
  bands?: VolumeBand[];
  /** Sphere only: centre height and radius. */
  cy?: number;
  r?: number;
  /** A descending body may land on the top and feet may walk
   * it. Crowns and the pavilion pyramid are solid but not
   * landable: the body slides off them. */
  landable: boolean;
  /** Plan reach from the centre, for a cheap reject before any
   * per-sample work. Phone budget: volumes are a handful per
   * tile and every query rejects on this first. */
  reach: number;
}

const finite = (v: number) => Number.isFinite(v);

/** Radius of a cylinder/sphere volume at a height, or null
 * where the volume does not reach that height. */
export function volumeRadiusAt(v: FlightVolume, y: number): number | null {
  if (!finite(y)) return null;
  if (v.kind === "sphere") {
    const dy = y - (v.cy ?? 0);
    const r = v.r ?? 0;
    if (Math.abs(dy) >= r) return null;
    return Math.sqrt(r * r - dy * dy);
  }
  if (v.kind !== "cylinder" || !v.bands) return null;
  let radius: number | null = null;
  for (const band of v.bands) {
    if (y >= band.y0 && y < band.y1)
      radius = radius == null ? band.r : Math.max(radius, band.r);
  }
  return radius;
}

/** The top surface over a plan point, or null off the volume.
 * Answered whether or not the top is landable — the flight
 * push needs it to know a body over the roof is over it, not
 * in it; support/surface callers check `landable` themselves. */
export function volumeTopAt(
  v: FlightVolume, x: number, z: number,
): number | null {
  if (!finite(x) || !finite(z)) return null;
  const dx = x - v.x, dz = z - v.z;
  if (Math.hypot(dx, dz) > v.reach) return null;
  if (v.kind === "box") {
    const ux = v.ux ?? 1, uz = v.uz ?? 0;
    const u = dx * ux + dz * uz;
    const w = -dx * uz + dz * ux;
    return Math.abs(u) <= (v.halfU ?? 0) && Math.abs(w) <= (v.halfV ?? 0)
      ? v.top : null;
  }
  const d = Math.hypot(dx, dz);
  if (v.kind === "sphere") {
    const r = v.r ?? 0;
    // Only the cap a body could actually stand on: past
    // 0.92 r the surface is a wall, not a roof — answering a
    // top there let a body beside the equator read as "over
    // the top" and pass through the globe's side.
    return d <= r * 0.92 ? (v.cy ?? 0) + Math.sqrt(r * r - d * d) : null;
  }
  let top: number | null = null;
  for (const band of v.bands ?? []) {
    if (d <= band.r && (top == null || band.y1 > top)) top = band.y1;
  }
  return top;
}

/** Horizontal push for one body sample (the prone capsule's
 * offsets in freeFly.ts): the outward normal and depth that
 * put the sample's disc clear of the volume's side, or null
 * when the sample is clear, underneath, or over the top
 * surface at its own plan point — over the glass roof is a
 * landing, not a penetration, which is the owner's rule. */
export function volumePush(
  v: FlightVolume, px: number, pz: number, y: number, radius: number,
): { nx: number; nz: number; depth: number } | null {
  if (!finite(px) || !finite(pz) || !finite(y)) return null;
  const dx = px - v.x, dz = pz - v.z;
  if (Math.hypot(dx, dz) > v.reach + radius) return null;
  // Under a raised volume the body passes beneath; over the
  // local top surface it is landing or walking, never pushed.
  if (v.base > y + 0.45) return null;
  const localTop = volumeTopAt(v, px, pz);
  // The exemption is the landing band only: feet within a
  // step of the local top are landing or standing on it. A
  // body metres above a lower tier's top but beside the
  // narrower tier over it (Chrysler crown) is beside solid
  // geometry, not over a roof, and must still be pushed.
  if (localTop != null && y >= localTop - 0.25 && y <= localTop + 0.6)
    return null;
  if (y >= v.top - 0.25) return null;
  if (v.kind === "box") {
    const ux = v.ux ?? 1, uz = v.uz ?? 0;
    const u = dx * ux + dz * uz;
    const w = -dx * uz + dz * ux;
    const pu = (v.halfU ?? 0) + radius - Math.abs(u);
    const pw = (v.halfV ?? 0) + radius - Math.abs(w);
    if (pu <= 0 || pw <= 0) return null;
    // Out through the nearer face, normal back in world axes.
    if (pu <= pw) {
      const s = u >= 0 ? 1 : -1;
      return { nx: ux * s, nz: uz * s, depth: pu };
    }
    const s = w >= 0 ? 1 : -1;
    return { nx: -uz * s, nz: ux * s, depth: pw };
  }
  const solidR = volumeRadiusAt(v, y);
  if (solidR == null) return null;
  const d = Math.hypot(dx, dz);
  const min = solidR + radius;
  if (d >= min) return null;
  if (d < 0.0001) return { nx: 1, nz: 0, depth: min };
  return { nx: dx / d, nz: dz / d, depth: min - d };
}

export interface PerimeterCollider {
  x: number; z: number; r: number; y: number; h: number;
}

/** Walking colliders just inside a modeled box's faces, the
 * massColliders pattern (entranceSteps.ts) in an arbitrary
 * plan frame: circles inset 0.3 m, spaced so the blocked
 * discs (r + walker 0.38) overlap with no gap, top at the
 * roof so feet already on the roof pass and feet below at
 * the glass are stopped by the glass they can see. */
export function perimeterColliders(
  x: number, z: number, ux: number, uz: number,
  halfU: number, halfV: number, h: number,
): PerimeterCollider[] {
  const out: PerimeterCollider[] = [];
  const at = (u: number, w: number) => ({
    x: x + ux * u - uz * w,
    z: z + uz * u + ux * w,
  });
  const edges: [number, number, number, number][] = [
    [-halfU + 0.3, halfV - 0.3, halfU - 0.3, halfV - 0.3],
    [-halfU + 0.3, -halfV + 0.3, halfU - 0.3, -halfV + 0.3],
    [-halfU + 0.3, -halfV + 0.3, -halfU + 0.3, halfV - 0.3],
    [halfU - 0.3, -halfV + 0.3, halfU - 0.3, halfV - 0.3],
  ];
  for (const [u0, w0, u1, w1] of edges) {
    const span = Math.hypot(u1 - u0, w1 - w0);
    const n = Math.max(1, Math.ceil(span / 1.1));
    for (let i = 0; i <= n; i++) {
      const p = at(u0 + ((u1 - u0) * i) / n, w0 + ((w1 - w0) * i) / n);
      out.push({ x: p.x, z: p.z, r: 0.55, y: 0, h });
    }
  }
  return out;
}

// --- Rose Center / Hayden Sphere -------------------------------------------
// Drawn in game.ts from ROSE_CENTER (amnhMassing.ts); the cube
// turns to the footprint grid (gx, gz) the builder solved.

export function roseCenterVolume(gx: number, gz: number): FlightVolume {
  const half = ROSE_CENTER.cubeSide / 2;
  return {
    id: "rose-center",
    label: "the Rose Center glass cube",
    kind: "box",
    x: ROSE_CENTER.x, z: ROSE_CENTER.z,
    base: 0, top: ROSE_CENTER.cubeHeight,
    ux: gx, uz: gz, halfU: half, halfV: half,
    landable: true,
    reach: half * Math.SQRT2,
  };
}

/** The sphere inside the glass: unreachable while the cube
 * sides stand, solid in its own right if a body ever gets in
 * (the brief names the sphere explicitly). Not landable —
 * the glass roof over it is the landing. */
export function haydenSphereVolume(): FlightVolume {
  return {
    id: "hayden-sphere",
    label: "the Hayden Sphere",
    kind: "sphere",
    x: ROSE_CENTER.x, z: ROSE_CENTER.z,
    base: ROSE_CENTER.sphereY - ROSE_CENTER.sphereR,
    top: ROSE_CENTER.sphereY + ROSE_CENTER.sphereR,
    cy: ROSE_CENTER.sphereY, r: ROSE_CENTER.sphereR,
    landable: false,
    reach: ROSE_CENTER.sphereR,
  };
}

// --- Guggenheim -------------------------------------------------------------
// The drawing numbers, one truth: game.ts draws the tiers, cap,
// skylight and annex from these, and the volumes are derived
// from the same figures, so look and solidity cannot drift.

export const GUGGENHEIM = {
  tiers: 6,
  tierBaseR: 15.5,
  tierStepR: 0.85,
  tierH: 4.6,
  capR: 20.4,
  capY: 28.4,
  capH: 1.1,
  skylightR: 13,
  skylightY: 29.3,
  skylightH: 0.8,
  annexOffX: 27,
  annexW: 17,
  annexD: 20,
  annexH: 34,
} as const;

export const GUGGENHEIM_ROTUNDA_TOP = GUGGENHEIM.capY + GUGGENHEIM.capH / 2;
export const GUGGENHEIM_SKYLIGHT_TOP =
  GUGGENHEIM.skylightY + GUGGENHEIM.skylightH / 2;

export function guggenheimVolumes(
  cx: number, cz: number, annexDrawn: boolean,
): FlightVolume[] {
  const bands: VolumeBand[] = [];
  for (let i = 0; i < GUGGENHEIM.tiers; i++) {
    bands.push({
      y0: i * GUGGENHEIM.tierH,
      // The top tier carries up to the cap underside; the
      // shadow line between rings (+0.18 m) is inside the
      // blocked disc's margin and needs no band of its own.
      y1: i === GUGGENHEIM.tiers - 1
        ? GUGGENHEIM.capY - GUGGENHEIM.capH / 2
        : (i + 1) * GUGGENHEIM.tierH,
      r: GUGGENHEIM.tierBaseR + i * GUGGENHEIM.tierStepR,
    });
  }
  bands.push({
    y0: GUGGENHEIM.capY - GUGGENHEIM.capH / 2,
    y1: GUGGENHEIM_ROTUNDA_TOP,
    r: GUGGENHEIM.capR,
  });
  bands.push({
    y0: GUGGENHEIM.skylightY - GUGGENHEIM.skylightH / 2,
    y1: GUGGENHEIM_SKYLIGHT_TOP,
    r: GUGGENHEIM.skylightR,
  });
  const volumes: FlightVolume[] = [{
    id: "guggenheim-rotunda",
    label: "the Solomon R. Guggenheim Museum",
    kind: "cylinder",
    x: cx, z: cz,
    base: 0, top: GUGGENHEIM_SKYLIGHT_TOP,
    bands,
    landable: true,
    reach: GUGGENHEIM.capR,
  }];
  if (annexDrawn) {
    volumes.push({
      id: "guggenheim-annex",
      label: "the Solomon R. Guggenheim Museum annex",
      kind: "box",
      x: cx + GUGGENHEIM.annexOffX, z: cz,
      base: 0, top: GUGGENHEIM.annexH,
      ux: 1, uz: 0,
      halfU: GUGGENHEIM.annexW / 2, halfV: GUGGENHEIM.annexD / 2,
      landable: true,
      reach: Math.hypot(GUGGENHEIM.annexW, GUGGENHEIM.annexD) / 2,
    });
  }
  return volumes;
}

// --- Same-class audit volumes ------------------------------------------------

export const UNISPHERE = { cy: 24, r: 18 } as const;

export function unisphereVolume(x: number, z: number): FlightVolume {
  return {
    id: "unisphere",
    label: "the Unisphere",
    kind: "sphere",
    x, z,
    base: UNISPHERE.cy - UNISPHERE.r,
    top: UNISPHERE.cy + UNISPHERE.r,
    cy: UNISPHERE.cy, r: UNISPHERE.r,
    landable: true,
    reach: UNISPHERE.r,
  };
}

/** Empire State crown + mast and Chrysler crown + spire, at
 * the dimensions game.ts draws them. Solid, not landable. */
export function crownVolume(
  id: "empire" | "chrysler", cx: number, cz: number,
): FlightVolume {
  if (id === "empire") {
    return {
      id: "empire-crown",
      label: "the Empire State Building",
      kind: "cylinder",
      x: cx, z: cz, base: 317, top: 386,
      bands: [
        { y0: 317, y1: 351, r: 7.5 },
        { y0: 350, y1: 386, r: 2.2 },
      ],
      landable: false,
      reach: 7.5,
    };
  }
  const bands: VolumeBand[] = [];
  for (let i = 0; i < 7; i++) {
    bands.push({
      y0: 242 + i * 8.5 - 4.25,
      y1: 242 + i * 8.5 + 4.25,
      r: 13.5 - i * 1.65,
    });
  }
  bands.push({ y0: 296, y1: 348, r: 1.5 });
  return {
    id: "chrysler-crown",
    label: "the Chrysler Building",
    kind: "cylinder",
    x: cx, z: cz, base: 237.75, top: 348,
    bands,
    landable: false,
    reach: 13.5,
  };
}

/** The Roosevelt pavilion copper pyramid (amnhMassing.ts
 * AMNH_PAVILION_ROOF: u ±18.4, v -6.4..0.4, base 19.2, apex
 * 22.4) as a box volume in the facade frame. Solid, not
 * landable: a descending body slides off the slope to the
 * museum roof beside it. */
export function pavilionRoofVolume(): FlightVolume {
  const centre = localToWorld(AMNH_FRAME, 0, -3);
  return {
    id: "amnh-pavilion-roof",
    label: "the American Museum of Natural History",
    kind: "box",
    x: centre.x, z: centre.z,
    base: 19.2, top: 22.4,
    ux: AMNH_FRAME.ax, uz: AMNH_FRAME.az,
    halfU: 18.4, halfV: 3.4,
    landable: false,
    reach: Math.hypot(18.4, 3.4),
  };
}
