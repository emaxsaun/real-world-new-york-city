// Trees the way real-time foliage is actually built.
//
// The first gloss trees were a faceted green blob with a fringe of leaf
// cards around it, and the player's screenshot said it plainly: jaggies
// and polys. The blob was doing the silhouette, the cards were too few
// and too randomly turned to hide it, and every card lit by its own
// flat plane normal, so the canopy sparkled patchy instead of shading
// like a volume.
//
// What the good-looking games do, and this does now: the cards ARE the
// canopy. Two shells of bent leaf cards stand on the cluster's surface,
// each facing outward, each carrying the cluster's own spherical
// normal (blended a little toward the sky) so the whole crown takes
// the sun as one body — bright on the sun side, dark underneath —
// with baked occlusion in the vertex colour: the heart and the
// underside are dark before any light arrives. A shrunken dark core
// stays inside only so a gap between cards shows shadow, never sky
// through the middle of a tree. Alpha-to-coverage on a desktop (see
// game.ts) anti-aliases the leaf edges themselves, which MSAA alone
// never touches, and the same cards cast the dappled shadow.
//
// Phase E: compact crowns carry more of their own silhouette — card
// counts up by half, core shrunk and darkened toward the desktop
// heart — and every card sways in the vertex shader (phaseE.ts wind
// chunks, installed in game.ts). Desktop density is unchanged.

import * as THREE from "three";

/** [x, y, z, radius] — one cluster of a crown, in tree-local metres. */
export type CanopyCenter = [number, number, number, number];

export interface LeafCardOptions {
  /** Cards per cluster. */
  per: number;
  /** Card width in metres, before per-card variation. */
  size: number;
  seed: number;
  /** Vertical squash of the shell: crowns are wider than tall, pine
   * tiers much more so. */
  squash?: number;
  /** How far card normals lean toward the sky. Broadleaf a little,
   * pine tiers a lot — their cards lie flatter, like the tiers do. */
  upBlend?: number;
  /** Vertex-colour multiplier: pine is darker and bluer than oak. */
  tint?: [number, number, number];
}

/** Card counts by tree kind and tier. The compact numbers are the ones
 * the phone gate was passed with; desktop density is what lets the
 * cards carry the silhouette instead of the blob. */
export function leafCardCount(kind: "street" | "park" | "pine" | "shrub", desktop: boolean): number {
  // Compact (Phase E): six cards a cluster broadleaf, four a pine
  // tier/shrub cluster — the cards, not the core, draw the crown edge
  // on a phone now. Each card is four triangles; a street tree goes
  // 32 -> 48 cards (+64 tris), a park tree 24 -> 36, a pine 18 -> 24,
  // a shrub 9 -> 12, paid back by the shrunken core below and by car
  // geometry no longer rebuilt per tile.
  if (!desktop) return kind === "shrub" || kind === "pine" ? 4 : 6;
  // Denser again after the reference screenshots: the crown edge is
  // where the budget shows, and a desktop GPU instancing one shared
  // geometry barely notices a fifth more cards. Phones above, exact.
  return kind === "park" ? 29 : kind === "pine" ? 20 : kind === "street" ? 22 : 17;
}

/** One crown's leaf cards as a single geometry: bent cards (a crease
 * down the middle, so a card catches light on one half like a real
 * branch of leaves) on two shells per cluster, outward normals,
 * baked occlusion. Shared by every instanced tree of its kind. */
export function leafCardGeometry(centers: CanopyCenter[], options: LeafCardOptions): THREE.BufferGeometry {
  const squash = options.squash ?? 0.86;
  const upBlend = options.upBlend ?? 0.3;
  const tint = options.tint ?? [1, 1, 1];
  let seed = options.seed;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const zAxis = new THREE.Vector3(0, 0, 1);

  for (const [cx, cy, cz, r] of centers) {
    for (let i = 0; i < options.per; i++) {
      // A direction on the sphere, thinned at the very bottom: nobody
      // stands under a crown and sees cards hanging at trunk height.
      let dir = new THREE.Vector3();
      do {
        const a = rand() * Math.PI * 2;
        const y = rand() * 2 - 1;
        const ring = Math.sqrt(Math.max(0, 1 - y * y));
        dir.set(Math.cos(a) * ring, y, Math.sin(a) * ring);
      } while (dir.y < -0.82 && rand() < 0.75);
      const inner = i % 10 >= 7; // three in ten fill the gaps behind the skin
      const d = r * (inner ? 0.6 + rand() * 0.24 : 0.86 + rand() * 0.26);
      const centre = new THREE.Vector3(
        cx + dir.x * d, cy + dir.y * d * squash, cz + dir.z * d);
      // The cluster's normal, not the card's: this one line is why a
      // crown shades as a body instead of confetti.
      const normal = dir.clone().multiplyScalar(1 - upBlend)
        .addScaledVector(up, upBlend).normalize();
      // Face outward, roll freely, tilt only a little — a card turned
      // edge-on to the crown is a card that is not there.
      const q = new THREE.Quaternion().setFromUnitVectors(zAxis, dir);
      q.multiply(new THREE.Quaternion().setFromAxisAngle(zAxis, rand() * Math.PI * 2));
      q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(
        (rand() - 0.5) * 0.62, (rand() - 0.5) * 0.62, 0)));
      const w = options.size * (0.78 + rand() * 0.55) * (inner ? 0.85 : 1);
      const h = w * (0.86 + rand() * 0.22);
      const flip = rand() < 0.5;
      // Baked occlusion: dark heart, dark underside, lit crown, and a
      // little per-card argument so no two clusters agree exactly.
      const lit = (inner ? 0.52 : 0.72)
        + Math.max(0, dir.y) * 0.42
        - Math.max(0, -dir.y) * 0.2
        + (rand() - 0.5) * 0.14;
      const base = pos.length / 3;
      // Two columns of bend: the crease stands proud, the edges fall
      // back, the top tips away — a branch, not a playing card.
      const bend = w * (0.16 + rand() * 0.14);
      for (const [row, ly] of [[0, -0.5], [1, 0.5]] as [number, number][]) {
        for (const lx of [-0.5, 0, 0.5]) {
          const local = new THREE.Vector3(
            lx * w, ly * h,
            bend * (1 - Math.abs(lx) * 2) - (row ? bend * 0.55 : 0));
          const world = local.applyQuaternion(q).add(centre);
          pos.push(world.x, world.y, world.z);
          norm.push(normal.x, normal.y, normal.z);
          uv.push(flip ? 0.5 - lx : 0.5 + lx, row);
          const shade = lit * (row ? 1.06 : 0.86);
          col.push(shade * tint[0], shade * tint[1], shade * tint[2]);
        }
      }
      index.push(base, base + 1, base + 3, base + 1, base + 4, base + 3,
        base + 1, base + 2, base + 4, base + 2, base + 5, base + 4);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(index);
  return geo;
}

/** How a season dresses a broadleaf crown: the painted leaf card and
 * the tint of the dark heart behind it, and nothing else. The old
 * season pass hung smooth coloured spheres over the cards — yellow
 * balloons in autumn, green and pink ones in spring and summer, white
 * domes and brown cones in winter — which the player rightly called
 * absurd next to real leaf cards. A season is a painting now, never a
 * second canopy: the cards, branches and shrunken dark core that look
 * right in Central Park are the tree in every month. Pines keep their
 * own green material and are not dressed here at all. */
export interface SeasonalCanopy {
  texture: "green" | "spring" | "autumn" | "winter";
  /** Multiplier on the core's vertex greens: brown-dark when the
   * leaves have turned or gone, so a gap in the cards shows shadow
   * and twig colour, never summer green. */
  coreTint: number;
}
export function seasonalCanopy(theme: string): SeasonalCanopy {
  if (theme === "spring") return { texture: "spring", coreTint: 0xb8c4a0 };
  if (theme === "autumn") return { texture: "autumn", coreTint: 0x7d5636 };
  if (theme === "winter" || theme === "holiday") return { texture: "winter", coreTint: 0x4c423a };
  return { texture: "green", coreTint: 0xffffff };
}

/** An evergreen's tiers, bottom to top: [x, y, z, card-shell radius].
 * The old pine was three roughened cones with leaf cards hung over the
 * top of them, and the playtest screenshot showed exactly what that
 * is — realistic cards above, a smooth dark party hat flaring out
 * underneath, because the lowest cone reached a metre below the
 * lowest card shell and, on a phone, wider than it. There is no cone
 * at any tier, in any season, on any device now: six tiers of cards
 * run from the skirt to the leader, and the only solid inside each is
 * a roughened dark cluster held well within its own card shell, the
 * same heart a broadleaf keeps so a gap shows shadow, never sky.
 * Slight offsets keep the tiers from stacking like a wedding cake. */
export const PINE_TIERS: CanopyCenter[] = [
  [0, 3.5, 0, 1.8], [0.12, 4.7, -0.08, 1.62], [-0.1, 5.85, 0.1, 1.4],
  [0.08, 6.95, 0, 1.14], [0, 8.0, -0.06, 0.86], [0, 8.95, 0, 0.56],
];
/** Card shells squash flatter than a broadleaf crown: drooping tiers. */
export const PINE_CARD_SQUASH = 0.55;
/** The dark heart inside a tier, as a share of the card shell. The
 * outer cards stand at 0.86-1.12 of the shell before their own width,
 * so even a phone's core (0.64 of shell since Phase E, with four
 * cards a tier carrying the edge) never reaches the silhouette, and
 * its squashed top and skirt stay inside the shell's vertical reach
 * too. */
export function pineCoreRadius(shellRadius: number, desktop: boolean): number {
  return shellRadius * (desktop ? 0.58 : 0.64);
}
export const PINE_CORE_SQUASH = 0.62;
