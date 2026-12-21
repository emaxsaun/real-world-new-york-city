// City-map hierarchy by zoom (2026-12-21). Zoomed out, the map was
// sparse: subway lines with no stations, highways shouting over flat
// land, parks and water barely separated. Zoomed in, it was clutter:
// street names printed over each other, no station names at all.
// One tier table now decides what each zoom shows, and one label
// placer decides what survives — priority first, collisions dropped,
// never printed on top of each other. Pure logic, guard-tested; the
// canvas drawing lives in App.tsx.

export type MapTier = "city" | "borough" | "neighborhood" | "street";

/** Span is metres across the screen width. */
export function mapTier(span: number): MapTier {
  if (span > 26000) return "city";
  if (span > 9000) return "borough";
  if (span > 3500) return "neighborhood";
  return "street";
}

export interface MapStyle {
  land: string;
  shore: string;
  shoreWidth: number;
  park: string;
  parkEdge: string;
  /** Road class 0..3 (motorway, trunk, primary, secondary): stroke
   * and width, or null when the class is below this zoom's floor. */
  roads: ({ stroke: string; width: number } | null)[];
  subwayWidth: number;
  subwayAlpha: number;
  stationRadius: number;
  transferRadius: number;
  /** Transfer corridors (the white link inside a complex) and the
   * station/road/neighborhood label budgets for this zoom. */
  transferLinks: boolean;
  stationLabels: number;
  roadLabels: number;
  hoodLabels: "major" | "all" | "none";
  boroughLabels: boolean;
  landmarkRadius: number;
}

const STYLES: Record<MapTier, MapStyle> = {
  city: {
    land: "#313a58", shore: "rgba(150,190,230,0.7)", shoreWidth: 1.2,
    park: "rgba(52,116,72,0.8)", parkEdge: "rgba(96,168,112,0.45)",
    roads: [
      { stroke: "rgba(238,205,145,0.95)", width: 2.4 },
      { stroke: "rgba(232,196,130,0.8)", width: 1.7 },
      { stroke: "rgba(190,202,238,0.55)", width: 1.1 },
      { stroke: "rgba(150,164,205,0.32)", width: 0.7 },
    ],
    subwayWidth: 1.7, subwayAlpha: 0.95,
    stationRadius: 1.5, transferRadius: 2.8,
    transferLinks: false, stationLabels: 0, roadLabels: 0,
    hoodLabels: "major", boroughLabels: true, landmarkRadius: 4,
  },
  borough: {
    land: "#2f3754", shore: "rgba(140,182,224,0.65)", shoreWidth: 1.3,
    park: "rgba(50,110,68,0.88)", parkEdge: "rgba(92,162,108,0.5)",
    roads: [
      { stroke: "rgba(238,205,145,0.95)", width: 2.8 },
      { stroke: "rgba(232,196,130,0.85)", width: 2.1 },
      { stroke: "rgba(196,208,242,0.7)", width: 1.4 },
      { stroke: "rgba(155,170,212,0.45)", width: 0.9 },
    ],
    subwayWidth: 2.3, subwayAlpha: 0.95,
    stationRadius: 2.1, transferRadius: 3.6,
    transferLinks: true, stationLabels: 0, roadLabels: 0,
    hoodLabels: "all", boroughLabels: true, landmarkRadius: 5,
  },
  neighborhood: {
    land: "#2c3350", shore: "rgba(132,174,218,0.6)", shoreWidth: 1.4,
    park: "rgba(48,106,66,0.9)", parkEdge: "rgba(90,158,106,0.55)",
    roads: [
      { stroke: "rgba(238,205,145,0.9)", width: 3.2 },
      { stroke: "rgba(232,196,130,0.8)", width: 2.5 },
      { stroke: "rgba(200,212,244,0.75)", width: 1.7 },
      { stroke: "rgba(160,176,218,0.55)", width: 1.1 },
    ],
    subwayWidth: 3, subwayAlpha: 0.96,
    stationRadius: 2.7, transferRadius: 4.4,
    transferLinks: true, stationLabels: 26, roadLabels: 16,
    hoodLabels: "all", boroughLabels: false, landmarkRadius: 5.5,
  },
  street: {
    land: "#2a3049", shore: "rgba(126,168,212,0.55)", shoreWidth: 1.5,
    park: "rgba(46,102,64,0.92)", parkEdge: "rgba(88,154,104,0.6)",
    roads: [
      { stroke: "rgba(238,205,145,0.85)", width: 3.6 },
      { stroke: "rgba(232,196,130,0.75)", width: 2.8 },
      { stroke: "rgba(204,216,246,0.8)", width: 2 },
      { stroke: "rgba(166,182,224,0.6)", width: 1.3 },
    ],
    subwayWidth: 3.6, subwayAlpha: 0.97,
    stationRadius: 3.2, transferRadius: 5,
    transferLinks: true, stationLabels: 40, roadLabels: 34,
    hoodLabels: "none", boroughLabels: false, landmarkRadius: 5.5,
  },
};

export function mapStyle(span: number): MapStyle {
  return STYLES[mapTier(span)];
}

/** Street-name priority: the avenues and through streets keep their
 * names when the side streets lose theirs to the collision pass. */
export function roadLabelPriority(cls: string): number {
  switch (cls) {
    case "motorway": case "trunk": return 0;
    case "primary": return 1;
    case "secondary": return 2;
    case "tertiary": return 3;
    default: return 4;
  }
}

interface LabelBox { x: number; y: number; w: number; h: number }

/**
 * Greedy label placement in priority order: a label is placed only
 * if its box (plus padding) clears every box already placed and
 * stays inside the screen. Callers feed candidates best-first —
 * boroughs, then transfers, then stations, then streets — so what
 * drops out is always the least important thing on screen.
 */
export class LabelPlacer {
  private boxes: LabelBox[] = [];
  constructor(
    private readonly width: number,
    private readonly height: number,
    private readonly pad = 3,
  ) {}

  /** Reserve a box without drawing (the player marker, a selection
   * ring, a legend plate): labels route around it. */
  reserve(x: number, y: number, w: number, h: number): void {
    this.boxes.push({ x, y, w, h });
  }

  /** Try to place a label whose box top-left is (x, y). */
  place(x: number, y: number, w: number, h: number): boolean {
    if (x < 2 || y < 2 || x + w > this.width - 2 || y + h > this.height - 2) return false;
    const pad = this.pad;
    for (const b of this.boxes) {
      if (x - pad < b.x + b.w && x + w + pad > b.x &&
          y - pad < b.y + b.h && y + h + pad > b.y) return false;
    }
    this.boxes.push({ x, y, w, h });
    return true;
  }

  get placed(): number {
    return this.boxes.length;
  }
}

/** Bounding box of a flat [x, z, x, z, …] polyline, computed once
 * per dataset row so a pan redraw culls by box instead of scanning
 * every point of every road, park and shoreline. */
export function polylineBox(pts: number[], offset = 0): [number, number, number, number] {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (let i = offset; i + 1 < pts.length; i += 2) {
    const x = pts[i] ?? 0, z = pts[i + 1] ?? 0;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return [minX, minZ, maxX, maxZ];
}

export function boxVisible(
  box: [number, number, number, number],
  cx: number, cz: number, radius: number,
): boolean {
  return box[2] >= cx - radius && box[0] <= cx + radius &&
    box[3] >= cz - radius && box[1] <= cz + radius;
}
