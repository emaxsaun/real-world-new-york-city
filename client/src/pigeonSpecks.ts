// Pigeon poop: the city's white punctuation.
//
// Benches and plazas — where the flocks actually gather — are
// speckled with it; the pigeons were already pooled at exactly
// those anchors, they just left nothing behind (2026-12-21:
// "pigeons should leave little white pigeon poop specs, the city has
// a ton of that stuff"). Only pigeon places, and capped: not every
// trash line and station entrance, not a snowfall. The specks are
// ambient, not simulated: a deterministic scatter around each flock
// anchor, drawn as one instanced mesh per street-life rebuild, so
// it costs one draw call and no per-frame work at all. Deterministic
// per anchor, so the same bench is speckled the same way every time
// the pool rebuilds around it — the evidence does not reshuffle.

export interface PigeonSpeck {
  /** Offset from the anchor, metres. */
  dx: number;
  dz: number;
  /** Radius, metres: a speck, not a splat. */
  r: number;
  /** 0 fresh white … 1 old grey, for the instance colour. */
  tone: number;
  /** Stretch along the scatter direction, 1 round … 1.8 smeared. */
  stretch: number;
  rot: number;
}

/** The same seeded hash the street life uses, kept local so this
 * module stands alone in the offline suite. */
function seeded(id: number): number {
  let n = Math.abs(Math.floor(id)) % 2147483647 || 1;
  n = (n * 48271) % 2147483647;
  n = (n * 48271) % 2147483647;
  return n / 2147483647;
}

/** One anchor's worth of specks: clustered tight under the perch and
 * thinning out across the pavement, the way a flock actually signs
 * a bench. `seed` is the anchor's own, so two benches never share a
 * pattern and one bench never changes its. */
export function pigeonSpecks(seed: number, count: number): PigeonSpeck[] {
  const specks: PigeonSpeck[] = [];
  for (let i = 0; i < count; i++) {
    const a = seeded(seed + i * 137) * Math.PI * 2;
    // Squared falloff: most specks within a metre or two of the
    // anchor, a thinning tail out to the edge of the scatter.
    const dist = Math.pow(seeded(seed + i * 293 + 7), 1.6) * 4.2;
    specks.push({
      dx: Math.cos(a) * dist,
      dz: Math.sin(a) * dist,
      r: 0.035 + seeded(seed + i * 419 + 3) * 0.075,
      tone: seeded(seed + i * 531 + 11),
      stretch: 1 + seeded(seed + i * 677 + 5) * 0.8,
      rot: seeded(seed + i * 713 + 9) * Math.PI,
    });
  }
  return specks;
}

/** Instance colour for a tone: fresh white through weathered grey,
 * never bright enough to read as paint. */
export function pigeonSpeckColor(tone: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, tone));
  const v = 0.92 - t * 0.34;
  return [v, v * 0.99, v * 0.94];
}
