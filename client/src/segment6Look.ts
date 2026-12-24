// Segment 6 — the last of the six gated segments (2026-12-23):
// minute data and the info panel, the hosting verdict, and the big
// look/feel push toward the phone-smooth reference walk the owner
// measured us at "probably 25% of the way there" against.
//
// Technique only, as every segment before it: emissive painting,
// pooled spill, env-map sheen, instanced/merged repeats, capped
// resolution. No copied assets, code, art or HUD, no reversed
// drag, no new pass, light or reflection target on any tier.
// WebGPU is an opt-in on every tier (mobile since 2026-12-23,
// grade only there); phones get the same curves and
// the same promoted detail, inside the draws that already exist.
//
// This module is the pure half: curves and decisions the guards
// can hold still while game.ts/textures.ts/App.tsx spend them.

const clamp01 = (v: number): number =>
  Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
const clamp = (v: number, lo: number, hi: number): number =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;

export interface StreetReflectionPlan {
  /** Env-map intensity for asphalt/sidewalk (plaza takes 0.85x). */
  envIntensity: number;
  /** Roughness floor the wet shader mixes toward. */
  roughnessFloor: number;
  /** Warm pooled-sign factor in the ground shader: 0 in daylight,
   * 0.05 on a dry night street, 0.38 soaked after dark. */
  poolStrength: number;
  /** Broken glint-patch factor, gated with the pools. */
  streakStrength: number;
  /** How hard wetness darkens the albedo. */
  darken: number;
}

/**
 * Wet street reflections, the reference look's loudest tell.
 * Segment 1 proved the mechanism (env sheen + pooled warmth in
 * the ground shader, no reflection target); Segment 6 turns it
 * up until a soaked night avenue mirrors its signs and a dry
 * night street still throws them back, while dry noon stays a
 * street and not a lake. Monotonic in wetness and night, bounded
 * so a phone env sample never blows the asphalt white.
 *
 * Owner correction (2026-12-24, McDonald Avenue Day preset and
 * 7th Avenue Live late morning): the glitter and light
 * reflection are liked and stay, but the ground read as wavy
 * water everywhere in daylight. The warm sign pools were gated
 * by wetness alone, so a wet or foggy noon wore night pools,
 * and the wet roughness floor was the night mirror floor at
 * every hour. Pools now need darkness, and the daytime wet
 * floor is a broad sheen rather than a mirror.
 *
 * Second owner correction later that day: after the daylight
 * and dusk-timing fixes, the watery waves still showed at dusk
 * and night. Preserving the old full-night endpoints was the
 * mistake — the broad pool/streak terms, near-mirror roughness
 * and env intensity were themselves too strong once the street
 * went dark. All three now cut hard at every dark hour (dry
 * night pool 0.22 → 0.05, soaked night 1 → 0.38, wet-night env
 * 1.98 → 0.94, roughness floor 0.045 → 0.14). The liked glitter
 * survives as fine aggregate sparkle in the normal/env response,
 * not as broad sine waves painted across the avenue.
 */
/**
 * How dark the ground itself is, as opposed to how lit the
 * windows are. The two were one number, so the Dusk preset —
 * a sunset with a 20° sun still raking the avenue — wore the
 * full-midnight ground: warm pools at their dry-night floor,
 * the night env intensity and, when any wetness lingered, the
 * lowest roughness floor. The owner read it as waves still on
 * the street at dusk (2026-12-24) after the daylight half of
 * the same bug was fixed. Windows and lamps still come on
 * early and full; the ground only reaches the (now much calmer)
 * night endpoints once the sun is properly down, so a sunset
 * keeps its glitter without the water.
 */
export function groundDarknessForElevation(elevationDeg: number): number {
  if (!Number.isFinite(elevationDeg)) return 0;
  const t = clamp01((4 - elevationDeg) / 12);
  return t * t * (3 - 2 * t);
}

/** The Dusk preset is a sunset, not a midnight: its ground
 * darkness sits where the real sun at the horizon puts it,
 * while its windows and lamps burn at full glow. */
export const DUSK_PRESET_GROUND_DARKNESS = 0.3;

export function streetReflectionPlan(wet: number, night = 0): StreetReflectionPlan {
  const w = clamp01(wet);
  const n = clamp01(night);
  return {
    envIntensity: 0.18 + n * 0.18 + w * (0.34 + n * 0.24),
    roughnessFloor: 0.3 - n * 0.16,
    poolStrength: n * (0.05 + 0.33 * w),
    streakStrength: n * (0.03 + 0.22 * w),
    darken: 0.52,
  };
}

export interface StorefrontDepthPlan {
  emissiveScale: number;
  envDay: number;
  envDusk: number;
  roughness: number;
  /** Painted interior silhouette strength behind the glass. */
  silhouette: number;
  /** Diagonal glass reflection streak strength. */
  glassStreak: number;
}

/**
 * Storefront depth: the ground floor is the warmest, deepest
 * band of the street — lit interior, people and pendants behind
 * glass that still reflects the avenue. All of it painted into
 * the canvases that already draw; the material only spends
 * emissive/env numbers, so a phone pays no new texture or draw.
 */
export function storefrontDepthPlan(): StorefrontDepthPlan {
  return {
    emissiveScale: 1.88,
    envDay: 0.78,
    envDusk: 1.22,
    roughness: 0.34,
    silhouette: 0.92,
    glassStreak: 0.2,
  };
}

export interface InteriorWarmthPlan {
  /** Pendant/sconce fixtures merged into the room's panel mesh. */
  pendants: number;
  /** Framed wall panels/posters flush to walls that collide. */
  wallPanels: number;
  /** Warm floor-pool opacity multiplier over the Phase G base. */
  poolScale: number;
  /** Counter/shelf edge highlight strength (painted/merged). */
  edgeGlow: number;
}

/**
 * Interior depth inside and out: pendants over the room, framed
 * panels on the walls, warmer pools — merged into the meshes
 * the shell already builds, overhead or flush, so no new
 * collider and no new draw. Phone rooms get fewer fixtures than
 * desktop rooms; a small room never gets a chandelier forest.
 */
export function interiorWarmthPlan(
  phone: boolean, roomWidth: number, roomHeight: number,
): InteriorWarmthPlan {
  const wide = clamp(roomWidth, 0, 40);
  const tall = clamp(roomHeight, 0, 12);
  const pendants = tall < 3.2 ? 0
    : Math.min(phone ? 4 : 7, Math.max(2, Math.floor(wide / (phone ? 6 : 4))));
  return {
    pendants,
    wallPanels: Math.min(phone ? 4 : 8, Math.max(2, Math.floor(wide / (phone ? 5 : 3.5)))),
    poolScale: phone ? 1.18 : 1.28,
    edgeGlow: 0.85,
  };
}

export interface CameraFeelPlan {
  /** Bounded speed FOV kick, degrees. */
  fovAdd: number;
  /** Gaze lead along facing, metres (outdoors only). */
  lookAheadM: number;
  /** Street-level framing scale on the chosen zoom. */
  distanceScale: number;
}

/**
 * Camera feel: closer to the street on foot, a bounded FOV kick
 * and gaze lead as speed builds, nothing indoors or in transit
 * where the clamps own the frame, and nothing at all under
 * reduced motion. Drag direction is untouched — this only
 * frames what the player's own orbit already chose, and the
 * persisted zoom keeps its meaning (the scale is framing, not
 * a new saved distance).
 */
export function cameraFeelPlan(input: {
  speed: number;
  driving: boolean;
  enclosed: boolean;
  reduced: boolean;
}): CameraFeelPlan {
  if (input.enclosed || input.reduced) {
    return { fovAdd: 0, lookAheadM: 0, distanceScale: 1 };
  }
  const speed = clamp(input.speed, 0, 40);
  const run = clamp01((speed - 3) / 9);       // on foot: walk to sprint
  const drive = clamp01((speed - 6) / 22);    // in a vehicle: street to avenue
  const t = input.driving ? drive : run;
  return {
    fovAdd: t * (input.driving ? 6 : 3.5),
    lookAheadM: t * (input.driving ? 3.2 : 1.1),
    distanceScale: input.driving ? 0.96 : 0.93,
  };
}

export interface Freshness {
  /** Human age: "12 min ago", "3 h ago", "2 d ago", or null. */
  label: string | null;
  /** Older than the feed's own cadence: dated, not live. */
  stale: boolean;
}

/**
 * Minute-data honesty: a timestamp becomes an age the panel can
 * print next to the value, and anything older than its cadence
 * is named stale instead of posing as live. Unparseable or
 * future timestamps claim nothing.
 */
export function minuteDataFreshness(
  asOf: string | null | undefined, nowMs: number, cadenceMinutes: number,
): Freshness {
  if (!asOf || !Number.isFinite(nowMs)) return { label: null, stale: false };
  const at = Date.parse(asOf.includes("T") ? asOf : asOf.replace(" ", "T"));
  if (!Number.isFinite(at)) return { label: null, stale: false };
  const ageMin = (nowMs - at) / 60_000;
  if (ageMin < -5) return { label: null, stale: false };
  const mins = Math.max(0, Math.round(ageMin));
  const label = mins < 2 ? "just now"
    : mins < 90 ? `${mins} min ago`
    : mins < 60 * 36 ? `${Math.round(mins / 60)} h ago`
    : `${Math.round(mins / (60 * 24))} d ago`;
  return { label, stale: ageMin > Math.max(1, cadenceMinutes) * 3 };
}

export interface HostingVerdict {
  /** Where the real game runs. */
  game: "render-all-in-one" | "vercel";
  /** What the other host is honestly good for here. */
  mirror: string;
  reasons: readonly string[];
}

/**
 * The Segment 6 hosting verdict, from what the game actually
 * is: a Bun server with a persistent SQLite tile cache, long
 * tile pulls, and one actions endpoint. A serverless host has
 * no persistent disk for app.db and would need an external
 * database plus an actions rewrite to run the real game; it
 * can still carry a static mirror/landing page. Render keeps
 * the backend as-is, so all-in-one stays until a rewrite is
 * chosen on purpose — this is a verdict, not a deployment.
 */
export function hostingVerdict(input: {
  persistentDisk: boolean;
  longTilePulls: boolean;
  externalDbRewrite: boolean;
}): HostingVerdict {
  const needsDisk = input.persistentDisk && !input.externalDbRewrite;
  if (needsDisk || input.longTilePulls) {
    return {
      game: "render-all-in-one",
      mirror: "static mirror or landing page only",
      reasons: [
        "persistent SQLite tile cache (app.db) needs a real disk",
        "long tile pulls fit a long-running Bun server, not serverless functions",
        "moving the backend means an external database plus an actions rewrite",
      ],
    };
  }
  return {
    game: "vercel",
    mirror: "the game itself, once the backend is rewritten for it",
    reasons: ["no persistent disk or long pulls left to host"],
  };
}

/**
 * The honest remaining gap, by category, as ranges — judgement
 * from what shipped and what the reference still does better
 * (bespoke hand-placed blocks, denser bespoke props, true
 * reflection targets a phone budget here refuses), never a
 * measured percentage. The owner put us at ~25% before this
 * segment; this is where the work plausibly lands, to be
 * corrected by his device smoke, which is the visual gate.
 */
export const LOOK_GAP_ESTIMATE: readonly {
  category: string; low: number; high: number; limiter: string;
}[] = [
  { category: "cars and taxis", low: 55, high: 70, limiter: "shared archetypes, not bespoke models per car" },
  { category: "people", low: 45, high: 60, limiter: "stylized bodies; faces read at conversational range, not across the avenue" },
  { category: "storefronts and signage", low: 55, high: 70, limiter: "painted depth behind glass, not modeled interiors from the street" },
  { category: "wet street and warm windows", low: 60, high: 75, limiter: "pooled spill and env sheen, no true reflection target" },
  { category: "pavement and props density", low: 45, high: 60, limiter: "citywide caps; the reference spends its whole budget on a few blocks" },
  { category: "interiors", low: 50, high: 65, limiter: "procedural rooms from public data, not hand-dressed sets" },
  { category: "camera feel on phone", low: 60, high: 75, limiter: "collision-honest orbit over a whole city, not a staged walk" },
];
