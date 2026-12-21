// Rain umbrellas, held the way people hold them.
//
// The old ones were cones hung off a swinging hand at head height,
// assigned from a pool by list position — so the canopy cut through
// the walker's head, swayed with every stride, and changed colour
// whenever somebody nearer the player entered the list. The player
// photographed all three at once.
//
// An umbrella here belongs to a person: whether they carry one and
// what colour it is are hashed from who they are, so it is the same
// umbrella all day. The right arm takes a real grip pose (elbow down,
// forearm up, hand in front of the chest) and the shaft rises from
// that hand, tilted back over the head, rim a clear hand's breadth
// above the crown. The canopy is a domed eight-panel shell with a
// scalloped rim, not a party hat.

import * as THREE from "three";

/** Grip-local metres for an unscaled person. The grip is the origin;
 * the group is scaled by the walker's own scale, so a tall person's
 * umbrella clears a tall person's head by the same margin. */
export const UMBRELLA = {
  /** Canopy rim above the grip. Grip sits at ~1.01 m, crown at ~1.79 m. */
  rimY: 1.02,
  apexY: 1.24,
  radius: 0.58,
  /** Shaft below the hand, to the crook of the handle. */
  handleY: -0.17,
  tipY: 1.33,
} as const;

/** The grip pose for the instanced arm: shoulder a little back, elbow
 * bent so the forearm comes up and the hand lands in front of the
 * chest at about a metre, where a shaft belongs. */
export const UMBRELLA_POSE = { shoulder: 0.22, elbow: 1.42 } as const;

/** Where that pose puts the hand, in the arm code's own arithmetic —
 * exported so the guards can hold the canopy above the crown. */
export function umbrellaGrip(scale = 1): { y: number; forward: number } {
  const shoulderY = 1.43 * scale;
  const elbowY = shoulderY - Math.cos(UMBRELLA_POSE.shoulder) * 0.32 * scale;
  const elbowF = -Math.sin(UMBRELLA_POSE.shoulder) * 0.32 * scale;
  const fore = UMBRELLA_POSE.shoulder - UMBRELLA_POSE.elbow;
  return {
    y: elbowY - Math.cos(fore) * 0.31 * scale,
    forward: elbowF - Math.sin(fore) * 0.31 * scale,
  };
}

/** Rim height over the crown, tilt and all, at the head's own place
 * under the canopy. Must stay a clear margin at every body scale. */
export function umbrellaClearance(scale = 1, tilt = 0.22): number {
  const grip = umbrellaGrip(scale);
  const rim = grip.y + UMBRELLA.rimY * scale * Math.cos(tilt)
    - UMBRELLA.radius * scale * Math.sin(tilt) * 0.35; // head is inboard of the low edge
  return rim - 1.79 * scale; // the crown
}

function hash(text: string, salt: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

/** Most New Yorkers in the rain have one; the rest have a hood, a
 * newspaper, or regrets. The same people every time. */
export function carriesUmbrella(name: string): boolean {
  return hash(name, 0x51ab) < 0.68;
}

// A city palette, weighted the way a wet sidewalk actually is: mostly
// black and navy, the odd burgundy, forest, plum or red going past.
const PALETTE = [
  0x1d2026, 0x1d2026, 0x232830, 0x17456e, 0x1d2026, 0x2c3442,
  0x6e2230, 0x1d2026, 0x17456e, 0x2c463a, 0x232830, 0x4a2c4e,
  0x1d2026, 0x8c2b26, 0x31556b, 0x3a3f47,
];

/** This person's umbrella colour, today and tomorrow. */
export function umbrellaColor(name: string): number {
  return PALETTE[Math.floor(hash(name, 0x9e37) * PALETTE.length)] ?? 0x1d2026;
}

/** Shaft tilt from the grip: back over the head and a little inboard,
 * leaning into driven rain, breathing a degree or two as they walk —
 * never swinging with the stride, because the arm no longer does. */
export function umbrellaTilt(time: number, wind: number, phase: number): { pitch: number; roll: number } {
  const gust = Math.max(0, Math.min(1, wind));
  return {
    pitch: -0.13 + gust * 0.1 + Math.sin(time * 0.9 + phase) * 0.028 * (1 + gust),
    roll: 0.15 + Math.sin(time * 0.7 + phase * 1.7) * 0.022 * (1 + gust),
  };
}

let canopyGeo: THREE.BufferGeometry | null = null;

/** The canopy: eight panels domed from the apex to a scalloped rim,
 * ribs a shade darker than the cloth between them. Vertex greys only,
 * so one geometry wears every colour in the palette. */
export function umbrellaCanopyGeometry(): THREE.BufferGeometry {
  if (canopyGeo) return canopyGeo;
  const panels = 8;
  const per = 4; // segments per panel, so the scallop has a shape
  const steps = panels * per;
  const rings: [number, number][] = [
    [0.012, UMBRELLA.apexY],
    [0.17, UMBRELLA.apexY - 0.035],
    [0.34, UMBRELLA.apexY - 0.1],
    [0.47, UMBRELLA.rimY + 0.075],
    [UMBRELLA.radius, UMBRELLA.rimY],
  ];
  const pos: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  rings.forEach(([r, y], ring) => {
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const panelPhase = ((i % per) / per) * 2 - 1; // -1 rib, 0 cloth, 1 rib
      // Cloth sags between ribs and the rim scallops up between tips
      const sag = (1 - Math.abs(panelPhase)) * (ring / (rings.length - 1));
      const yy = y - sag * 0.018 + (ring === rings.length - 1 ? sag * 0.05 : 0);
      const rr = r * (1 - sag * 0.03);
      pos.push(Math.cos(a) * rr, yy, Math.sin(a) * rr);
      const shade = 0.82 + Math.abs(panelPhase) * 0.1 + (ring === 0 ? 0.12 : 0)
        + ((Math.floor(i / per) % 2) ? 0.045 : 0);
      col.push(shade, shade, shade);
      uv.push(i / steps, ring / (rings.length - 1));
    }
  });
  const stride = steps + 1;
  for (let ring = 0; ring < rings.length - 1; ring++) {
    for (let i = 0; i < steps; i++) {
      const a = ring * stride + i;
      const b = a + stride;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  geo.userData.shared = true;
  canopyGeo = geo;
  return geo;
}
