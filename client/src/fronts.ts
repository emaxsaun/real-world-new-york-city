// Rules for things mounted on a building front.
//
// The 2026-12-17 West 44th screenshot found both halves of this file. A
// curated St. James photograph had been stretched onto whatever plane
// the registry named, because nothing in the registry knew the image's
// own aspect; and the dark slab under the Broadhurst sign was the closed
// roll-down shutter, which any mapped place with opening hours could
// receive, theatres included. A photo now fits its host without changing
// shape, and a shutter belongs to the kinds of front that really have
// one.

export interface PhotoFrontRequest {
  /** Image width / image height, from the actual file. */
  aspect: number;
  /** Desired width, or null to use the host's whole street front. */
  width: number | null;
  /** Desired height. */
  height: number;
  /** Height of the plane's bottom edge. */
  y0?: number;
  /** Centre offset along the host front, from its midpoint. */
  along?: number;
  /** The host front's measured span. */
  span: number;
  /** The host building's height. */
  buildingHeight: number;
  /** Metres the plane may exceed the mapped span in total. Only for a
   * mapped entrance sliver (the Imperial's 6.1 m front) whose real
   * facade and marquee are wider than the footprint edge; without it
   * the aspect fit shrank the whole theatre to 7 m tall with brick
   * above it (2026-12-17, "imperial cut off at top"). */
  overhang?: number;
}

export interface PhotoFrontFit {
  width: number;
  height: number;
  y0: number;
  along: number;
}

/** Fit a photograph inside its host wall, preserving aspect exactly.
 * The desired size is a ceiling, not a shape: whichever of host span,
 * desired width, desired height or remaining building height binds
 * first scales both dimensions. Returns null rather than mounting a
 * stamp when the mapped host is too small to carry the picture. */
export function fitPhotoFront(request: PhotoFrontRequest): PhotoFrontFit | null {
  const { aspect, span, buildingHeight } = request;
  if (![aspect, span, buildingHeight, request.height].every(Number.isFinite)) return null;
  if (aspect <= 0 || span < 4 || buildingHeight < 4 || request.height <= 0) return null;
  const y0 = Math.max(0, Math.min(request.y0 ?? 0, buildingHeight - 2.5));
  const maxWidth = Math.min(span - 0.3 + Math.max(0, request.overhang ?? 0), request.width ?? span - 0.3);
  const maxHeight = Math.min(request.height, buildingHeight - y0 - 0.15);
  if (maxWidth < 3.5 || maxHeight < 2.2) return null;
  let width = maxWidth;
  let height = width / aspect;
  if (height > maxHeight) {
    height = maxHeight;
    width = height * aspect;
  }
  if (width < 3.5 || height < 2.2) return null;
  const room = Math.max(0, (span - width) / 2 - 0.15);
  const along = Math.max(-room, Math.min(room, request.along ?? 0));
  return { width, height, y0, along };
}

/** Centre-crop a square fallback texture to a plane's aspect, so a slow
 * or failed photograph never leaves a stretched named facade behind. */
export function squareTextureCrop(aspect: number): {
  repeatX: number; repeatY: number; offsetX: number; offsetY: number;
} {
  const safe = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  if (safe >= 1) {
    const repeatY = 1 / safe;
    return { repeatX: 1, repeatY, offsetX: 0, offsetY: (1 - repeatY) / 2 };
  }
  return { repeatX: safe, repeatY: 1, offsetX: (1 - safe) / 2, offsetY: 0 };
}

/** Does a small RGBA readback look like one of the curated photographs,
 * rather than the pure black WebGL returns for an incomplete texture?
 * The 2026-12-17 Minskoff screenshot was exactly (0,0,0) across the
 * whole plane: the half-size picture had been seen, then the close-range
 * original replaced it with a texture the GPU would not sample. Every
 * tier is now decoded to a canvas, checked here from its source pixels,
 * uploaded and rendered to a 32x32 probe, and checked here again before
 * it may touch a wall. Thresholds are deliberately far below all 39
 * real fronts (source mean luminance 67-165, GPU-linear readback lower)
 * and far above an incomplete, transparent or flat-black texture. */
export function photoPixelsLookReal(pixels: Uint8Array | Uint8ClampedArray): boolean {
  if (pixels.length < 64 || pixels.length % 4 !== 0) return false;
  let opaque = 0;
  let lit = 0;
  let sum = 0;
  let sumSquares = 0;
  let brightest = 0;
  const count = pixels.length / 4;
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i] ?? 0;
    const g = pixels[i + 1] ?? 0;
    const b = pixels[i + 2] ?? 0;
    const a = pixels[i + 3] ?? 0;
    if (a < 200) continue;
    opaque++;
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sum += luminance;
    sumSquares += luminance * luminance;
    brightest = Math.max(brightest, luminance);
    if (luminance > 10) lit++;
  }
  if (opaque < count * 0.9 || lit < count * 0.55) return false;
  const mean = sum / opaque;
  const deviation = Math.sqrt(Math.max(0, sumSquares / opaque - mean * mean));
  return mean > 6 && brightest > 28 && deviation > 3;
}

export interface MountedPhotoFront {
  x: number;
  z: number;
  /** Unit vector along the wall. */
  dx: number;
  dz: number;
  halfWidth: number;
  y0: number;
  height: number;
}

/** Would a screen centred here stand across a mounted photograph?
 * Host-name exclusion alone is not enough: an unnamed building part or
 * a neighbour's wall can share the same street plane as the named host.
 * Geometry is the final word. Screens keep a metre of breathing room;
 * a marquee already confined to its own allocated front passes zero,
 * so only material overlap can refuse it — Broadway theatres stand
 * shoulder to shoulder, and a neighbour's photograph ending at the
 * lot line must not erase the next theatre's name. */
export function screenCoversPhotoFront(
  front: MountedPhotoFront,
  x: number,
  z: number,
  y: number,
  width: number,
  height: number,
  clearance = 1,
): boolean {
  if (![x, z, y, width, height, clearance].every(Number.isFinite) ||
      width <= 0 || height <= 0 || clearance < 0) return false;
  const along = (x - front.x) * front.dx + (z - front.z) * front.dz;
  // dx/dz run along the wall, so (-dz, dx) is its outward normal.
  const out = (x - front.x) * -front.dz + (z - front.z) * front.dx;
  return Math.abs(along) < front.halfWidth + width / 2 + clearance &&
    Math.abs(out) < 3 &&
    y + height / 2 > front.y0 - clearance &&
    y - height / 2 < front.y0 + front.height + clearance;
}

/** Fronts that really close behind a roll-down grille. An allowlist, so
 * a new mapped kind defaults to no shutter rather than a grey slab over
 * a theatre, church, school, hotel or museum entrance. */
const SHUTTER_KINDS = new Set([
  "restaurant", "fast_food", "cafe", "bar", "pub", "nightclub", "deli",
  "bakery", "ice_cream", "confectionery", "supermarket", "convenience",
  "clothes", "shoes", "pharmacy", "books", "electronics", "sports",
  "bicycle", "hardware", "gift", "variety_store", "laundry",
  "hairdresser", "nail_salon", "beauty_salon", "massage", "florist",
  "pet", "toys", "jewelry", "alcohol", "stationery", "copyshop",
  "repair", "optician", "photo_studio", "ticket_office", "car_repair",
  "health_food", "butcher", "seafood", "music", "department_store",
  "mobile_phone", "computer", "furniture", "interior_decoration",
  "antiques", "art", "bag", "boutique", "cosmetics", "dry_cleaning",
  "general", "greengrocer", "houseware", "kiosk", "marketplace",
  "newsagent", "outdoor", "second_hand", "shoe_repair", "tailor",
  "tattoo", "tobacco", "watches", "wholesale",
]);

export function shutterForKind(kind: string): boolean {
  return SHUTTER_KINDS.has(kind);
}

/** Would curb furniture stand in front of a mounted photograph? A bus
 * shelter is not on the wall — it is five or six metres out at the
 * curb, which is exactly where it hid the Lyric and Music Box doors
 * (2026-12-17 screenshots) — so the wall-plane screen test above can
 * never see it. Furniture keeps clear of the whole photographed front
 * plus its own half width, from the wall to past the curb; behind the
 * wall or across the street is none of this test's business. */
export function furnitureCoversPhotoFront(
  front: MountedPhotoFront,
  x: number,
  z: number,
  width: number,
): boolean {
  if (![x, z, width].every(Number.isFinite) || width <= 0) return false;
  const along = (x - front.x) * front.dx + (z - front.z) * front.dz;
  const out = (x - front.x) * -front.dz + (z - front.z) * front.dx;
  return Math.abs(along) < front.halfWidth + width / 2 + 0.5 &&
    out > -0.5 && out < 9.5;
}

/** Times Square advertising screens: who may carry one, and how big.
 * The 2026-12-19 Dos Caminos screenshot had a 16 m-wide, 10 m-tall
 * screen swallowing a low brick building over a restaurant entrance —
 * every restaurant, cafe, bar, bank and pharmacy within 190 m of the
 * spawn qualified, on any building 15 m tall, sized to two-thirds of
 * whatever wall was nearest and allowed to poke past the roof. Real
 * screens belong to flagship fronts on tall walls: theatres, hotels,
 * department stores and the like, on the building the place actually
 * occupies, sized to a fraction of that wall, clear of the storefront
 * below and the roofline above. A restaurant's sign is its fascia. */
const SCREEN_KINDS = new Set([
  "theatre", "cinema", "hotel", "attraction", "department_store",
  "clothes", "mall", "arts_centre", "nightclub",
]);

// --- is there a wall behind it? --------------------------------------------
// The 2026-12-24 free-fly screenshots over 7th Avenue at West 47th:
// the TEMPO HOTEL and PALACE THEATER screens hung in open air,
// connected to nothing. Their hosts were outlines the building pass
// had suppressed or capped — a tower set back behind a low podium
// keeps the podium's wall plane in the data, and the screen solver
// mounted on that plane at tower height, where no drawn wall is.
// Every wall-mounted thing now has to prove the wall: sample points
// across its width and height, a hand's breadth inside the mount
// plane, and every sample must stand inside a drawn building volume
// whose own vertical span covers that height. A party wall drawn by
// the neighbour counts — the wall is there whoever drew it. A hidden
// outline, a capped podium, an elevated part floating over the
// sample, a chamfer the mount overhangs: none of them count, and
// the sign is not mounted rather than floated.

export interface MountWallVolume {
  pts: [number, number][];
  holes?: [number, number][][];
  /** Bottom of the drawn volume (elevated parts start in the air). */
  minHeight?: number;
  /** Top of the drawn volume. */
  height: number;
  /** Suppressed outline: in the data, not in the city. */
  hidden?: boolean;
}

export interface WallMount {
  /** Centre of the mount on its wall plane. */
  x: number;
  z: number;
  /** Unit vector along the wall. */
  dx: number;
  dz: number;
  /** Unit outward normal of the wall. */
  nx: number;
  nz: number;
  width: number;
  /** Centre height of the mount. */
  y: number;
  height: number;
}

const pointInRing = (x: number, z: number, ring: [number, number][]): boolean => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (!a || !b) continue;
    if ((a[1] > z) !== (b[1] > z) &&
        x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) {
      inside = !inside;
    }
  }
  return inside;
};

/** True when drawn building volume stands behind the whole mount.
 * Samples run across the width (ends included, so an overhang past
 * a corner fails) and up the height (so a screen taller than its
 * podium fails), each a little inside the wall plane so a mount on
 * the face of a thin part still finds its wall. */
export function mountWallSupported(
  volumes: MountWallVolume[],
  mount: WallMount,
): boolean {
  const { x, z, dx, dz, nx, nz, width, y, height } = mount;
  if (![x, z, dx, dz, nx, nz, width, y, height].every(Number.isFinite)) return false;
  if (width <= 0 || height <= 0) return false;
  const drawn = volumes.filter((v) => !v.hidden && v.pts.length >= 3);
  if (!drawn.length) return false;
  const across = Math.max(2, Math.min(9, Math.ceil(width / 1.6) + 1));
  const up = Math.max(2, Math.min(5, Math.ceil(height / 1.8) + 1));
  const inset = 0.32; // inside the wall plane, past the proud part face
  for (let i = 0; i < across; i++) {
    const along = across === 1 ? 0 : (i / (across - 1) - 0.5) * (width - 0.24);
    const sx = x + dx * along - nx * inset;
    const sz = z + dz * along - nz * inset;
    // Volumes covering this column, whatever their height.
    const column = drawn.filter((v) =>
      pointInRing(sx, sz, v.pts) &&
      !(v.holes ?? []).some((hole) => pointInRing(sx, sz, hole)));
    if (!column.length) return false;
    for (let j = 0; j < up; j++) {
      const sy = up === 1 ? y : y + (j / (up - 1) - 0.5) * (height - 0.24);
      const held = column.some((v) =>
        sy >= (v.minHeight ?? 0) - 0.05 && sy <= v.height + 0.05);
      if (!held) return false;
    }
  }
  return true;
}

export interface TimesSquareScreenPlan { width: number; height: number; y: number }

export function planTimesSquareScreen(input: {
  kind: string;
  buildingHeight: number;
  edgeLength: number;
  /** Metres from the place's mapped point to the candidate wall. */
  placeToWall: number;
  /** The place's mapped point lies inside the candidate building. */
  hostContainsPlace: boolean;
  /** 0..1 placement seed along the wall's available height. */
  seed: number;
}): TimesSquareScreenPlan | null {
  const { kind, buildingHeight, edgeLength, placeToWall, hostContainsPlace } = input;
  if (!SCREEN_KINDS.has(kind)) return null;
  if (![buildingHeight, edgeLength, placeToWall].every(Number.isFinite)) return null;
  if (buildingHeight < 24 || edgeLength < 12) return null;
  // The screen is the place's own front, not a neighbour's wall the
  // nearest-edge search happened to find within 42 m.
  if (!hostContainsPlace && placeToWall > 6) return null;
  let width = Math.min(12, Math.max(6, edgeLength * 0.5), buildingHeight * 0.55);
  let height = width * 0.56;
  const maxHeight = buildingHeight * 0.32;
  if (height > maxHeight) {
    height = maxHeight;
    width = height / 0.56;
  }
  if (width < 5 || height < 2.8) return null;
  const bottom = 9; // clear of storefront, fascia and marquee
  const top = buildingHeight - 1.5; // clear of the roofline
  if (top - bottom < height) return null;
  const seed = Number.isFinite(input.seed) ? Math.max(0, Math.min(1, input.seed)) : 0.5;
  const y = bottom + height / 2 + seed * (top - bottom - height);
  return { width, height, y };
}
