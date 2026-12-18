// Iconic structure anchors in the world's meter space (x east, z south,
// origin at Times Square). Bridge axes and landmark centers were read from
// the named OpenStreetMap ways themselves on 2026-12-15 — the George
// Washington, Brooklyn, Williamsburg, Manhattan, Queensboro, Robert F.
// Kennedy and Verrazzano-Narrows highway ways, and Nominatim lookups for
// the Vessel, Statue of Liberty, Empire State, Chrysler, Flatiron, One
// World Trade Center, Yankee Stadium, the Cyclone, the Parachute Jump and
// the Unisphere. Map data (c) OpenStreetMap contributors (ODbL).
//
// The decks the player drives on are always the live mapped centerlines;
// this file only says where the towers, cables and crowns belong, and how
// high a named deck rides. Heights are the familiar published roadway
// heights rounded to game scale, not a survey.

export interface BridgeStructure {
  name: string;
  /** Axis endpoints from the mapped highway ways. */
  a: [number, number];
  b: [number, number];
  deck: number;
  /** Half the distance between the two cable/truss planes. */
  half: number;
  kind: "suspension" | "cantilever" | "truss" | "stone";
  /** Tower positions as fractions along the axis. */
  towers: number[];
  towerTop: number;
  color: number;
  /** Brooklyn's Gothic stone towers get arches, not steel legs. */
  stone?: boolean;
}

export const BRIDGE_STRUCTURES: BridgeStructure[] = [
  {
    name: "George Washington Bridge",
    a: [2089, -10596], b: [3720, -10185], deck: 62, half: 17,
    kind: "suspension", towers: [0.16, 0.8], towerTop: 184, color: 0x6d747c,
  },
  {
    name: "Brooklyn Bridge",
    a: [-1284, 5446], b: [-545, 6198], deck: 39, half: 13,
    kind: "stone", towers: [0.24, 0.76], towerTop: 84, color: 0x9a8b78, stone: true,
  },
  {
    name: "Williamsburg Bridge",
    a: [563, 4733], b: [1720, 5170], deck: 41, half: 15,
    kind: "suspension", towers: [0.2, 0.78], towerTop: 102, color: 0x7a6a62,
  },
  {
    name: "Manhattan Bridge",
    a: [-795, 4817], b: [-72, 6528], deck: 41, half: 15,
    kind: "suspension", towers: [0.27, 0.72], towerTop: 102, color: 0x5d6b74,
  },
  {
    name: "Queensboro Bridge",
    a: [1984, -214], b: [3678, 732], deck: 40, half: 20,
    kind: "cantilever", towers: [0.14, 0.4, 0.64, 0.88], towerTop: 96, color: 0x707a80,
  },
  {
    // The Hell Gate suspension span, Astoria to Wards Island.
    name: "Robert F. Kennedy Bridge",
    a: [4756, -2776], b: [5173, -2054], deck: 36, half: 15,
    kind: "suspension", towers: [0.18, 0.82], towerTop: 96, color: 0x66707a,
  },
  {
    // The Bronx truss span of the same crossing.
    name: "Robert F. Kennedy Bridge Bronx span",
    a: [4717, -2816], b: [5166, -3827], deck: 34, half: 14,
    kind: "truss", towers: [0.22, 0.55, 0.85], towerTop: 62, color: 0x66707a,
  },
  {
    name: "Verrazzano-Narrows Bridge",
    a: [-6222, 17376], b: [-4036, 16448], deck: 69, half: 17,
    kind: "suspension", towers: [0.14, 0.84], towerTop: 211, color: 0x7c858e,
  },
];

/** Deck height for a named mapped structure, or null for the generic
 * viaduct treatment. Levels matter: the George Washington's lower deck
 * and Brooklyn's promenade are different places to be. */
export function namedDeckHeight(
  name: string | null,
  cls: string,
  layer: number,
): number | null {
  if (!name) return null;
  const n = name.toLowerCase();
  const ped = ["footway", "cycleway", "path", "steps", "pedestrian"].includes(cls);
  if (n.includes("george washington bridge") || n === "southwalk" || n === "north walk") {
    return n.includes("lower") ? 54 : 62;
  }
  if (n.includes("brooklyn bridge")) return ped ? 45 : 39;
  if (n.includes("williamsburg bridge")) return ped ? 47 : 41;
  if (n.includes("manhattan bridge")) return ped ? 45 : 41;
  if (n.includes("queensboro bridge")) return layer >= 3 ? 47 : layer === 1 ? 35 : 40;
  if (n.includes("robert f. kennedy bridge") || n.includes("triborough")) return 36;
  if (n.includes("verrazzano")) return layer >= 3 ? 69 : 61;
  if (n.includes("throgs neck bridge")) return 43;
  if (n.includes("bronx") && n.includes("whitestone")) return 41;
  if (n.includes("henry hudson bridge")) return 43;
  if (n.includes("kosciuszko bridge")) return 38;
  if (n.includes("goethals bridge")) return 43;
  if (n.includes("bayonne bridge")) return 46;
  if (n.includes("outerbridge")) return 43;
  if (n.includes("marine parkway") || n.includes("gil hodges")) return 17;
  if (n.includes("cross bay")) return 15;
  if (n.includes("macombs dam") || n.includes("university heights") || n.includes("washington bridge")) return 24;
  if (n.includes("high bridge")) return 42;
  if (n.includes("high line")) return 9;
  if (n.includes("brooklyn heights promenade")) return 14;
  return null;
}

export interface LandmarkAnchor {
  id: string;
  x: number;
  z: number;
}

export const LANDMARK_ANCHORS: LandmarkAnchor[] = [
  { id: "vessel", x: -1393, z: 468 },
  { id: "liberty", x: -4979, z: 7653 },
  { id: "empire", x: -13, z: 1064 },
  { id: "chrysler", x: 856, z: 712 },
  { id: "flatiron", x: -349, z: 1886 },
  { id: "owtc", x: -2335, z: 5009 },
  { id: "yankee", x: 4973, z: -7969 },
  // OSM way 604023701, read 2026-12-15.
  { id: "citi-field", x: 11783, z: 108 },
  { id: "cyclone", x: 657, z: 20420 },
  { id: "parachute", x: 93, z: 20596 },
  // OSM node 4080306783, read 2026-12-15.
  { id: "wonder-wheel", x: 536, z: 20478 },
  { id: "unisphere", x: 11841, z: 1293 },
  { id: "union-square", x: -407, z: 2445 },
  { id: "alamo", x: -465, z: 3130 },
  // OSM node 4778356621, Hayden Planetarium in the Rose Center.
  { id: "amnh", x: 1027, z: -2605 },
];
