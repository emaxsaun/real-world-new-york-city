// Phase A atmosphere: the pure half of the sky.
//
// One state, derived from the sun's real elevation/azimuth and the
// live weather words, drives the analytic sky dome, the exponential
// height fog, the exposure grade and the bucketed PMREM reflection
// environment (skyDome.ts is the rendering half). Nothing here imports
// three.js or touches the DOM, so the guards can hold the curves to
// their promises offline: finite in, finite out; fog that clears the
// near street and closes over the edge of the built world; a bucket
// key that changes a few times per in-game day, never per frame.
//
// The owner decision that shapes this: phones and tablets stay lean.
// Everything here is uniforms and constants — no full-screen pass, no
// per-frame allocation, no texture bigger than the cloud-noise tile
// the painted sky canvases used to dwarf.

export type WeatherKind = "clear" | "cloudy" | "wet" | "fog";

/** The live feed's words, classified once. Bench rain reads as rain
 * here too, or the rainy-night bookmark photographs a dry sky. */
export function weatherKindFromText(text: string, benchRain = false): WeatherKind {
  if (benchRain) return "wet";
  const w = text.toLowerCase();
  if (/\bfog\b|foggy/.test(w)) return "fog";
  if (/rain|drizzle|shower|thunder|snow|sleet|blizzard|flurr/.test(w)) return "wet";
  if (/cloud|overcast|haze|smoke|mist/.test(w)) return "cloudy";
  return "clear";
}

export interface AtmosphereInput {
  /** Sun elevation in degrees; negative below the horizon. */
  elevationDeg: number;
  /** Sun azimuth in radians, from north, clockwise. */
  azimuthRad: number;
  weather: WeatherKind;
  /** How much city the streamer holds built, metres. The fog's far
   * anchor sits just past it, so the edge is never the thing seen. */
  loadRadius: number;
}

export interface AtmosphereState {
  elevationDeg: number;
  azimuthRad: number;
  weather: WeatherKind;
  /** 0 at night, 1 in full day. */
  dayness: number;
  /** Golden-hour weight, peaking with the sun just above the horizon. */
  golden: number;
  nightness: number;
  /** Unit vector toward the sun, game axes: x east, y up, z south. */
  sunDirection: readonly [number, number, number];
  zenith: number;
  upper: number;
  horizon: number;
  /** Sampled from the sky near the horizon: distant tiles fade into
   * the same colour the sky wears at eye level. */
  fogColor: number;
  groundBounce: number;
  sunColor: number;
  sunGlowColor: number;
  cloudLit: number;
  cloudShade: number;
  cloudCoverage: number;
  cloudOpacity: number;
  starOpacity: number;
  sunDiscStrength: number;
  sunGlowStrength: number;
  hazeStrength: number;
  /** Fog anchors: clear to here, fully hazed by there. The curve
   * between them is exponential height fog (heightFogFactor), not a
   * linear ramp — the anchors keep LOAD_RADIUS semantics and the
   * flight budget's ordering intact. */
  fogNear: number;
  fogFar: number;
  exposure: number;
  /** scene.environment intensity where it is allowed at all (desktop
   * gloss only; compact tiers sample the PMREM on glossy materials
   * and never pay for image-based ambient on every brick). */
  environmentIntensity: number;
  /** PMREM rebuild key: elevation band + azimuth sector + weather. */
  bucket: string;
}

const clamp = (v: number, lo: number, hi: number) =>
  Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo;
const smoothstep = (lo: number, hi: number, v: number) => {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Hex colour interpolation in sRGB space: palettes are authored as
 * the colours the eye should meet, and three.js converts on upload. */
export function mixHex(a: number, b: number, t: number): number {
  const k = clamp(t, 0, 1);
  const channel = (shift: number) =>
    Math.round(lerp((a >> shift) & 255, (b >> shift) & 255, k)) << shift;
  return channel(16) | channel(8) | channel(0);
}

interface PaletteStop {
  elevation: number;
  zenith: number;
  upper: number;
  horizon: number;
  fog: number;
  ground: number;
  sun: number;
  glow: number;
  cloudLit: number;
  cloudShade: number;
}

// Authored keyframes from deep night to midday. The horizon carries
// the sunset; the fog colour is its muted average, because fog is
// what every direction fades into, not only the sunward one.
const PALETTE: readonly PaletteStop[] = [
  { elevation: -18, zenith: 0x030612, upper: 0x071022, horizon: 0x17203a, fog: 0x1b233c,
    ground: 0x0d0f16, sun: 0x8fa5d8, glow: 0x33415f, cloudLit: 0x2a3550, cloudShade: 0x0a0f1e },
  { elevation: -8, zenith: 0x07122c, upper: 0x12244a, horizon: 0x3a3f63, fog: 0x343a58,
    ground: 0x171722, sun: 0xb08a9a, glow: 0x8a5a68, cloudLit: 0x4a5578, cloudShade: 0x141a30 },
  { elevation: -2, zenith: 0x142452, upper: 0x33406e, horizon: 0xc46a4e, fog: 0x5d4c62,
    ground: 0x2a2530, sun: 0xff8a4e, glow: 0xff8a4e, cloudLit: 0xd98a72, cloudShade: 0x3a3558 },
  { elevation: 2, zenith: 0x274a7d, upper: 0x5d76a0, horizon: 0xe8a06a, fog: 0x9a7d78,
    ground: 0x3d3833, sun: 0xffa04e, glow: 0xffb066, cloudLit: 0xf2b183, cloudShade: 0x5d5a72 },
  { elevation: 7, zenith: 0x2f639f, upper: 0x6f96bd, horizon: 0xd9bd96, fog: 0xb3a58f,
    ground: 0x4a463e, sun: 0xffc07a, glow: 0xffd08a, cloudLit: 0xffe0bd, cloudShade: 0x7d8698 },
  { elevation: 15, zenith: 0x1c5cae, upper: 0x4d8cc4, horizon: 0xa8c4da, fog: 0x9db4c8,
    ground: 0x55534b, sun: 0xffe8bd, glow: 0xfff0c0, cloudLit: 0xffffff, cloudShade: 0x7d96b2 },
  { elevation: 35, zenith: 0x1555a4, upper: 0x3f84c2, horizon: 0x9fc0da, fog: 0x93aec6,
    ground: 0x5c594f, sun: 0xfff1d8, glow: 0xfff6d8, cloudLit: 0xffffff, cloudShade: 0x86a2bc },
];

function paletteAt(elevation: number): PaletteStop {
  const first = PALETTE[0] as PaletteStop;
  const last = PALETTE[PALETTE.length - 1] as PaletteStop;
  if (elevation <= first.elevation) return first;
  if (elevation >= last.elevation) return last;
  for (let i = 1; i < PALETTE.length; i++) {
    const b = PALETTE[i] as PaletteStop;
    if (elevation > b.elevation) continue;
    const a = PALETTE[i - 1] as PaletteStop;
    const t = (elevation - a.elevation) / (b.elevation - a.elevation);
    return {
      elevation,
      zenith: mixHex(a.zenith, b.zenith, t),
      upper: mixHex(a.upper, b.upper, t),
      horizon: mixHex(a.horizon, b.horizon, t),
      fog: mixHex(a.fog, b.fog, t),
      ground: mixHex(a.ground, b.ground, t),
      sun: mixHex(a.sun, b.sun, t),
      glow: mixHex(a.glow, b.glow, t),
      cloudLit: mixHex(a.cloudLit, b.cloudLit, t),
      cloudShade: mixHex(a.cloudShade, b.cloudShade, t),
    };
  }
  return last;
}

/** Exposure by sun elevation: the grade the tone mapper applies.
 * Night is a lit city, not a cave, so exposure rises as the sun
 * leaves; midday sits where the Day preset was tuned. */
export function exposureFor(elevationDeg: number, weather: WeatherKind): number {
  const stops: readonly (readonly [number, number])[] = [
    [-18, 1.3], [-2, 1.28], [2, 1.24], [7, 1.2], [15, 1.15], [35, 1.12],
  ];
  const e = clamp(elevationDeg, -18, 60);
  let base = 1.12;
  for (let i = 1; i < stops.length; i++) {
    const b = stops[i] as readonly [number, number];
    if (e > b[0]) continue;
    const a = stops[i - 1] as readonly [number, number];
    base = lerp(a[1], b[1], (e - a[0]) / (b[0] - a[0]));
    break;
  }
  const weatherLift = weather === "wet" ? 0.03 : weather === "clear" ? 0 : 0.02;
  return clamp(base + weatherLift, 1.05, 1.34);
}

/** The PMREM bucket: coarse enough that a day crosses it a handful
 * of times, fine enough that reflections never wear the wrong sky.
 * Azimuth sectors only matter while the sun is near enough to glint. */
export function atmosphereBucket(
  elevationDeg: number, azimuthRad: number, weather: WeatherKind,
): string {
  const e = clamp(elevationDeg, -30, 90);
  const band = e < -8 ? "night" : e < -3 ? "twilight" : e < 1 ? "sunset"
    : e < 5 ? "golden" : e < 11 ? "low" : e < 20 ? "morning" : e < 32 ? "day" : "high";
  const azimuthDeg = ((azimuthRad * 180) / Math.PI % 360 + 360) % 360;
  const sector = e > -6 ? Math.floor(azimuthDeg / 45) : 0;
  return `${band}:${sector}:${weather}`;
}

export function atmosphereState(input: AtmosphereInput): AtmosphereState {
  const elevationDeg = clamp(input.elevationDeg, -30, 90);
  const azimuthRad = Number.isFinite(input.azimuthRad) ? input.azimuthRad : 0;
  const weather = input.weather;
  const loadRadius = clamp(input.loadRadius, 180, 900);
  const dayness = clamp((elevationDeg + 6) / 20, 0, 1);
  const golden = elevationDeg > -2.5 && elevationDeg < 11
    ? Math.sin(((elevationDeg + 2.5) / 13.5) * Math.PI) : 0;
  const nightness = 1 - smoothstep(-10, -2, elevationDeg);

  const el = (elevationDeg * Math.PI) / 180;
  const sunDirection: readonly [number, number, number] = [
    Math.sin(azimuthRad) * Math.cos(el),
    Math.sin(el),
    -Math.cos(azimuthRad) * Math.cos(el),
  ];

  const pal = paletteAt(elevationDeg);
  // Weather greys the sky toward its own overcast colour: the same
  // grey the fog wears, so sky, haze and reflections agree.
  const grey = mixHex(0x232936, 0xaeb8c0, dayness);
  const greyMix = weather === "fog" ? 0.72 : weather === "wet" ? 0.58
    : weather === "cloudy" ? 0.45 : 0;
  const weathered = (color: number) => mixHex(color, grey, greyMix);
  const fogColor = weather === "clear" ? pal.fog
    : mixHex(pal.fog, grey, Math.min(1, greyMix + 0.18));
  const horizon = weather === "fog" ? fogColor : weathered(pal.horizon);

  const sunVisible = smoothstep(-3, -0.5, elevationDeg);
  const weatherSun = weather === "fog" ? 0 : weather === "wet" ? 0.06
    : weather === "cloudy" ? 0.18 : 1;
  const cloudCoverage = weather === "fog" ? 0.97 : weather === "wet" ? 0.9
    : weather === "cloudy" ? 0.78
    : 0.15 + dayness * 0.1 + golden * 0.04;
  const cloudOpacity = weather === "clear" ? 0.52 + dayness * 0.14 : 0.94;
  const starOpacity = smoothstep(-1, -8, elevationDeg) *
    (weather === "clear" ? 1 : weather === "cloudy" ? 0.15 : 0);

  // Fog anchors keep the old linear fog's distances (clear street,
  // far edge just past the built city, weather caps), so streaming,
  // flight and the governor keep their semantics; only the curve
  // between the anchors changes.
  // Option 2 (2026-12-29): live-look haze restored. The deep
  // pass tightened the clear-day anchor (130 + 45 dayness,
  // load + 180) and strengthened haze to dissolve the proxy
  // edge; the owner read the result as considerably worse than
  // live. The proxy now reads as a street (cornices, trees,
  // lamps, curbs — game.ts buildAerialTile), so the air can go
  // back to clear: near street crisp, far edge just past the
  // built city. Baked constants — zero per-frame cost.
  let fogNear = 185 + dayness * 55;
  let fogFar = loadRadius + 280 + dayness * 60;
  if (weather === "fog") {
    fogNear = Math.min(fogNear, 55);
    fogFar = Math.min(fogFar, 360);
  } else if (weather !== "clear") {
    fogNear = Math.min(fogNear, 105);
    fogFar = Math.min(fogFar, 560);
  }
  fogFar = Math.max(fogFar, fogNear + 60);

  return {
    elevationDeg, azimuthRad, weather, dayness, golden, nightness,
    sunDirection,
    zenith: weathered(pal.zenith),
    upper: weathered(pal.upper),
    horizon,
    fogColor,
    groundBounce: weathered(pal.ground),
    sunColor: pal.sun,
    sunGlowColor: pal.glow,
    cloudLit: weathered(pal.cloudLit),
    cloudShade: weathered(pal.cloudShade),
    cloudCoverage, cloudOpacity, starOpacity,
    sunDiscStrength: sunVisible * weatherSun,
    sunGlowStrength: (0.08 + golden * 0.92 + dayness * 0.35) * sunVisible *
      (weather === "clear" ? 1 : weatherSun + 0.12),
    hazeStrength: weather === "fog" ? 0.9 : weather === "clear" ? 0.2 : 0.55,
    fogNear, fogFar,
    exposure: exposureFor(elevationDeg, weather),
    environmentIntensity: weather === "clear"
      ? 0.14 + dayness * 0.06 + golden * 0.04 : 0.15,
    bucket: atmosphereBucket(elevationDeg, azimuthRad, weather),
  };
}

// --- exponential height fog ---------------------------------------------------
//
// The shader in skyDome.ts is this same arithmetic. Density falls
// with height (scale height ~150 m), so a tower top stands clearer
// than its base and a plane looks down through thinner air than the
// street looks along — aerial perspective, not a grey wall. The
// height term is floored so the far anchor still closes over the
// edge of the built world from altitude.

export const HEIGHT_FOG_SCALE_M = 150;
export const HEIGHT_FOG_STRENGTH = 0.62;
export const HEIGHT_FOG_TAU = 3.8;

export function heightFogFactor(input: {
  distance: number;
  cameraY: number;
  fragmentY: number;
  fogNear: number;
  fogFar: number;
}): number {
  const { distance, fogNear, fogFar } = input;
  if (!Number.isFinite(distance) || distance <= fogNear) return 0;
  const span = Math.max(1, fogFar - fogNear);
  const x = Math.max(0, distance - fogNear) / span;
  const y0 = clamp(input.cameraY, 0, 1200);
  const y1 = clamp(input.fragmentY, 0, 1200);
  const dy = y1 - y0;
  // Average of exp(-y/H) along the ray, integrated exactly.
  const average = Math.abs(dy) < 0.01
    ? Math.exp(-y0 / HEIGHT_FOG_SCALE_M)
    : (HEIGHT_FOG_SCALE_M / dy) *
      (Math.exp(-y0 / HEIGHT_FOG_SCALE_M) - Math.exp(-y1 / HEIGHT_FOG_SCALE_M));
  const heightFactor = 1 - HEIGHT_FOG_STRENGTH + HEIGHT_FOG_STRENGTH * clamp(average, 0, 1);
  const tau = HEIGHT_FOG_TAU * x * x * heightFactor;
  return clamp(1 - Math.exp(-tau), 0, 1);
}
