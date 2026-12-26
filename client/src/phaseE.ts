// Phase E: vehicles, vegetation, water, street detail — the pure
// half. Archetype assignment, material/glow/water/wind plans and the
// two-wheeler grip solver live here so guards can hold the lean
// budgets offline; game.ts only spends what this file allows.
//
// Owner decisions still bind: phones and tablets stay lean, no lite
// lens, no extra full-screen pass, no reflection render target. Every
// gain below is a material parameter, a vertex-shader term on geometry
// that already draws, or detail merged into batches that already
// exist. Collision envelopes do not move: archetypes are silhouettes
// inside the sedan/SUV boxes the physics already uses.

export type CarArchetype =
  | "sedan" | "hatchback" | "wagon"
  | "crossover" | "suv" | "pickup";

export interface ArchetypeSpec {
  archetype: CarArchetype;
  /** Physics envelope: true is the SUV box, false the sedan box. */
  suv: boolean;
  length: number;
  width: number;
  wheelRadius: number;
  /** Roof crown height; the taxi sign stands on it. */
  roofY: number;
  /** A yellow cab is a sedan or a crossover, never a pickup bed. */
  taxiOk: boolean;
}

export const ARCHETYPES: Record<CarArchetype, ArchetypeSpec> = {
  sedan:     { archetype: "sedan",     suv: false, length: 4.75, width: 1.86, wheelRadius: 0.335, roofY: 1.5,  taxiOk: true },
  hatchback: { archetype: "hatchback", suv: false, length: 4.75, width: 1.86, wheelRadius: 0.335, roofY: 1.52, taxiOk: false },
  wagon:     { archetype: "wagon",     suv: false, length: 4.75, width: 1.86, wheelRadius: 0.335, roofY: 1.54, taxiOk: false },
  crossover: { archetype: "crossover", suv: true,  length: 4.85, width: 1.98, wheelRadius: 0.37,  roofY: 1.72, taxiOk: true },
  suv:       { archetype: "suv",       suv: true,  length: 4.85, width: 1.98, wheelRadius: 0.37,  roofY: 1.88, taxiOk: false },
  pickup:    { archetype: "pickup",    suv: true,  length: 4.85, width: 1.98, wheelRadius: 0.37,  roofY: 1.8,  taxiOk: false },
};

export const ARCHETYPE_LIST: CarArchetype[] = [
  "sedan", "hatchback", "wagon", "crossover", "suv", "pickup",
];

const finite01 = (value: number): number =>
  Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

/** Deterministic silhouette from the same seed that chose the colour:
 * a parked car is the same car when its tile streams back, and the
 * archetype rides through extraction/takeover unchanged. Taxis keep
 * the two silhouettes a cab actually wears. */
export function archetypeFor(
  roll: number, suv: boolean, taxi: boolean,
): CarArchetype {
  const r = finite01(roll);
  if (taxi) return r < 0.72 ? "sedan" : "crossover";
  if (!suv) return r < 0.58 ? "sedan" : r < 0.82 ? "hatchback" : "wagon";
  return r < 0.46 ? "crossover" : r < 0.86 ? "suv" : "pickup";
}

/** Instanced meshes one archetype group draws. Parked rows merge the
 * static wheels and arches into trim and skip damage/glow entirely;
 * moving pools add steering wheel pairs, one damage mesh (five
 * instances per car, hidden while nobody is hurt) and one glow mesh.
 * Six parked groups therefore cost what two groups cost before. */
export function carGroupMeshes(moving: boolean, taxiPresent: boolean): number {
  // body, glass, trim, lamps, blob
  const parked = 5 + (taxiPresent ? 1 : 0);
  // + front wheels, rear wheels, damage, glow
  return moving ? parked + 4 : parked;
}

export interface PaintPlan {
  clearcoat: number;
  clearcoatRoughness: number;
  roughness: number;
  metalness: number;
  envMapIntensity: number;
}

/** Paint is a coloured base under a sharp clear layer on every tier
 * now — compact pays a thinner coat and a dimmer env sample, not a
 * different material family, so a phone flank still picks up the sky
 * the way the desktop one does. */
export function paintPlan(compact: boolean): PaintPlan {
  // Daytime sleekness is mostly reflection: a tighter clearcoat
  // and lower base roughness so flanks and roof carry a sky streak
  // instead of reading as flat coloured slabs at noon.
  return compact
    ? { clearcoat: 0.95, clearcoatRoughness: 0.045, roughness: 0.17,
        metalness: 0.14, envMapIntensity: 1.62 }
    : { clearcoat: 1, clearcoatRoughness: 0.035, roughness: 0.2,
        metalness: 0.12, envMapIntensity: 1.72 };
}

/** Glass stays opaque (the painted cabin is behind it) and gains the
 * same clear layer: sky reflection over a dark cabin, no transmission
 * pass, no transparency sorting. */
export function glassPlan(compact: boolean): PaintPlan {
  return compact
    ? { clearcoat: 0.96, clearcoatRoughness: 0.02, roughness: 0.04,
        metalness: 0.12, envMapIntensity: 2.28 }
    : { clearcoat: 1, clearcoatRoughness: 0.02, roughness: 0.035,
        metalness: 0.12, envMapIntensity: 2.42 };
}

export interface LampGlow {
  /** Multiplier on the lens vertex colours. */
  lens: number;
  /** Additive halo opacity, moving cars only. */
  halo: number;
}

/** Lamps read the same dusk curve as the streetlights. A moving car's
 * lenses brighten past 1 and wear a halo; a parked car's stay honest
 * unlit lenses, readable in daylight, never glowing in a row at
 * night. Monotonic in glow, bounded at both ends. */
export function lampGlow(glow: number, moving: boolean): LampGlow {
  const g = finite01(glow);
  if (!moving) return { lens: 0.72 + g * 0.24, halo: 0 };
  return { lens: 1.05 + g * 2.7, halo: g * 0.88 };
}

export interface WaterPlan {
  /** Sine octaves in the chop normal. The phone variant is two. */
  octaves: number;
  /** Normal perturbation strength. */
  chop: number;
  /** Fresnel sky-tint strength at grazing angles. */
  fresnel: number;
  /** Night city-light sparkle strength (scaled by dusk glow). */
  sparkle: number;
}

export function waterPlan(compact: boolean): WaterPlan {
  // Chop roughly doubled (2026-12-25 retest): at 0.085 the
  // phone surface read as static glass however the uniforms
  // ticked. Still a normal perturbation, no new pass.
  return compact
    ? { octaves: 2, chop: 0.17, fresnel: 0.46, sparkle: 0.12 }
    : { octaves: 4, chop: 0.2, fresnel: 0.52, sparkle: 0.18 };
}

/** Procedural water shading injected into the standard material both
 * water surfaces already use: world-space chop perturbs the normal,
 * a fresnel term lifts the sky tint at grazing angles, and dusk
 * sparkle streaks city light across the chop. No render target, no
 * reflection pass, no depth foam — the shoreline stays the mapped
 * shoreline. Uniforms are shared objects game.ts updates in place. */
export function waterVertexChunks(): { common: string; worldpos: string } {
  return {
    common: /* glsl */ `
      varying vec3 vWaterWorld;`,
    worldpos: /* glsl */ `
      #include <worldpos_vertex>
      vWaterWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
  };
}

export function waterFragmentChunks(plan: WaterPlan): {
  common: string; normal: string; color: string;
} {
  const extra = plan.octaves > 2 ? /* glsl */ `
        chop += vec2(sin(p.x * 0.83 - t * 1.7 + p.y * 0.41),
                     cos(p.y * 0.71 + t * 1.3 - p.x * 0.33)) * 0.34;
        chop += vec2(sin(p.x * 2.3 + t * 2.6), cos(p.y * 2.7 - t * 2.2)) * 0.16;` : "";
  return {
    common: /* glsl */ `
      varying vec3 vWaterWorld;
      uniform float uWaterTime;
      uniform float uWaterGlow;
      uniform float uWaterAmp;`,
    normal: /* glsl */ `
      #include <normal_fragment_maps>
      {
        vec2 p = vWaterWorld.xz;
        float t = uWaterTime;
        vec2 chop = vec2(
          sin(p.x * 0.21 + t * 0.9) + sin(p.y * 0.13 - t * 0.7),
          cos(p.y * 0.19 - t * 0.8) + cos(p.x * 0.11 + t * 0.6));
        chop += vec2(sin(p.x * 0.47 - t * 1.4 + p.y * 0.29),
                     cos(p.y * 0.43 + t * 1.1 - p.x * 0.23)) * 0.55;
        ${extra}
        float chopAmt = ${plan.chop.toFixed(3)} * uWaterAmp;
        normal = normalize(normal + vec3(chop.x * chopAmt, 0.0, chop.y * chopAmt));
      }`,
    color: /* glsl */ `
      #include <color_fragment>
      {
        vec3 viewDirW = normalize(cameraPosition - vWaterWorld);
        float fres = pow(1.0 - max(viewDirW.y, 0.0), 3.0);
        diffuseColor.rgb = mix(diffuseColor.rgb,
          diffuseColor.rgb * 1.35 + vec3(0.05, 0.08, 0.11),
          fres * ${plan.fresnel.toFixed(2)} * uWaterAmp);
        vec2 sp = vWaterWorld.xz;
        // Irregular glints, never a dot grid: the old axis-aligned
        // sine product printed a regular lattice of dots across the
        // Hudson at dusk (owner screenshot). Rotated, incommensurate
        // frequencies warped by a low-frequency phase break the
        // lattice into broken streaks that drift like city light.
        vec2 rp = vec2(sp.x * 0.83 - sp.y * 0.55, sp.x * 0.55 + sp.y * 0.83);
        float warp = sin(sp.x * 0.061 + uWaterTime * 0.23) *
          sin(sp.y * 0.047 - uWaterTime * 0.19) * 2.4;
        float glint = sin(rp.x * 1.37 + warp + uWaterTime * 1.9) *
          sin(rp.y * 0.43 - warp * 0.6 - uWaterTime * 1.1) +
          0.55 * sin(rp.x * 2.91 - rp.y * 1.13 - uWaterTime * 2.7);
        float sparkle = pow(clamp(glint * 0.5 + 0.18, 0.0, 1.0), 7.0);
        // Daylight flow: broad warped brightness drifting across
        // the surface so motion reads at noon too, not only in
        // the dusk sparkle.
        float flow = sin(sp.x * 0.62 - uWaterTime * 1.35 +
            sin(sp.y * 0.47 + uWaterTime * 0.8) * 1.6) *
          sin(sp.y * 0.78 + uWaterTime * 1.05 +
            sin(sp.x * 0.39 - uWaterTime * 0.6) * 1.4);
        diffuseColor.rgb += vec3(0.035, 0.05, 0.06) * flow * uWaterAmp;
        diffuseColor.rgb += vec3(1.0, 0.82, 0.55) * sparkle *
          uWaterGlow * ${plan.sparkle.toFixed(2)} * uWaterAmp;
      }`,
  };
}

/** Seasonal wind response: winter twigs barely move, autumn leaves
 * flutter a little harder, spring/summer are the reference. The
 * weather term itself comes from the live description (weatherFeel),
 * never an invented wind speed. */
export function windSeasonFactor(theme: string): number {
  if (theme === "winter" || theme === "holiday") return 0.35;
  if (theme === "autumn") return 1.18;
  if (theme === "spring") return 0.92;
  return 1;
}

/** Vertex-shader wind for leaf cards, pine tiers and grass tufts.
 * Displacement is height-weighted (roots and trunks stand still) and
 * phased by the instance's own translation, so a park does not sway
 * in unison and no CPU matrix is touched. `baseY` is where sway
 * starts, `fullY` where it reaches full strength, in geometry-local
 * metres. */
export function windVertexChunks(baseY: number, fullY: number): {
  common: string; begin: string;
} {
  return {
    common: /* glsl */ `
      uniform float uWindTime;
      uniform float uWindAmp;`,
    begin: /* glsl */ `
      #include <begin_vertex>
      {
        float windW = smoothstep(${baseY.toFixed(2)}, ${fullY.toFixed(2)}, position.y);
        #ifdef USE_INSTANCING
          vec2 windPhase = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        #else
          vec2 windPhase = vec2(0.0);
        #endif
        float sway = sin(uWindTime * 1.35 + windPhase.x * 0.37 + windPhase.y * 0.29
          + position.y * 0.55)
          + 0.55 * sin(uWindTime * 2.6 + windPhase.y * 0.53 + position.x * 0.8);
        transformed.x += sway * 0.045 * uWindAmp * windW;
        transformed.z += sway * 0.03 * uWindAmp * windW;
        transformed.y -= abs(sway) * 0.012 * uWindAmp * windW;
      }`,
  };
}

/** Contact-blob scale by camera distance. The blob grounds a person
 * the static shadow map cannot reach, but at background distance the
 * dark disc read before the body did — shadow circles floating
 * around, then a body popping into them (Phase E gate, twice, and
 * again on the Times Square plaza: discs scattered across the
 * pavers with no feet in them). The fade now tracks apparent body
 * size: full only while the person is large on screen, shrinking
 * faster than the body does, and gone by the distance where a disc
 * would out-read the walker it belongs to. Shadow and body arrive
 * and leave together, at every tier. */
export function contactBlobScale(distance: number): number {
  if (!Number.isFinite(distance) || distance <= 15) return 1;
  if (distance >= 42) return 0;
  const t = (distance - 15) / (42 - 15);
  return (1 - t) * (1 - t * 0.55);
}

// --- two-wheeler grips -------------------------------------------------------
// The scooter screenshot: arms extended, palms open beside the leg
// shield, hands nowhere near the bars. The rider sat 0.34 m behind
// the vehicle centre with the grips 0.42 m ahead of it — a 0.76 m
// reach for a 0.53 m arm, so no shoulder angle could ever close the
// gap. The seat, the lean and the arm angles are solved together
// here, per vehicle, against the drawn grip positions.

export type TwoWheelerKind = "scooter" | "motorcycle" | "bicycle" | "citibike";

export interface GripSpec {
  /** Grip centre in vehicle-local metres (x is the half-width). */
  grip: { x: number; y: number; z: number };
  /** How far behind the vehicle centre the rider root sits. */
  back: number;
  /** Rider root height offset from the vehicle origin. */
  rootY: number;
  torsoLean: number;
}

// Seat offsets sit the hips on the drawn seat/saddle (scooter seat
// centre z=-0.28, motorcycle seat z=-0.4, bicycle saddle z=-0.3),
// far enough back that the arm reaches the bar the way a rider's
// does: upper arm diagonal down-forward, elbow ahead of the
// shoulder and bent ~40 degrees, forearm level into the grip.
// The previous offsets (motorcycle back 0.16, bicycle 0.28) put
// the wrist so close to the shoulder that the solve spent the
// arm's length on a tucked L — upper arm hanging vertical, elbow
// at the ribs, forearm swooping forward and up under the bar,
// hand hooking over the top from underneath (owner screenshot,
// 2026-12-22: "he is swooping his arms under instead of over
// like how people naturally hold handles"). Measured on the
// solver: elbow ahead of shoulder 3-9 cm then, 16-20 cm now;
// forearm rising to the grip then, level to falling now.
// Scooter/motorcycle back went 0.24 -> 0.26 with the measured
// palm offset (HAND_PALM): the real palm sits behind the
// forearm axis, so at 0.24 the wrist rode high and the
// forearm rose into the grip; 0.26 keeps the hips on the
// drawn seat and the forearm level, elbow bent 31-45 degrees.
export const GRIP_SPECS: Record<TwoWheelerKind, GripSpec> = {
  scooter:    { grip: { x: 0.315, y: 1.16, z: 0.42 }, back: 0.26, rootY: -0.03, torsoLean: 0.24 },
  motorcycle: { grip: { x: 0.335, y: 1.1, z: 0.44 },  back: 0.26, rootY: -0.06, torsoLean: 0.3 },
  bicycle:    { grip: { x: 0.28, y: 1.045, z: 0.29 }, back: 0.36, rootY: 0.02,  torsoLean: 0.38 },
  citibike:   { grip: { x: 0.28, y: 1.045, z: 0.29 }, back: 0.36, rootY: 0.02,  torsoLean: 0.38 },
};

export interface GripPose {
  back: number;
  rootY: number;
  torsoLean: number;
  /** Shoulder pitch (negative swings the arm forward) and roll
   * magnitude (sign by side), elbow bend (negative folds the forearm
   * forward), and the wrist: pitch drapes the fingers down the front
   * of the bar, pronation twists about the forearm axis (the hand
   * bone's local y, sign by side) so the palm lies over the grip
   * with the thumb inboard. Shoulder yaw (magnitude, sign by
   * side: left +, right -) turns the arm's pitch plane so the
   * elbow flares outboard of the wrist while the forearm angles
   * back inboard to the grip — without it the solve tucked the
   * elbows inside the wrists, against the ribs. The solve
   * targets the palm heel on the inner half of the grip and puts
   * the wrist wherever that offset requires: inboard of and
   * above the grip, elbows wider than hands, the way a rider
   * actually sits. Pronation's sign is the
   * flip the owner asked for on the scooter screenshot: at +0.42
   * the palms faced each other and the thumbs pointed up — flat
   * paddles under the bars; flipped, the palm faces down over the
   * grip and the thumb points inboard, holding the bar from
   * above. The wrist pitch decides overhand against underhand,
   * and the owner called it on the motorcycle screenshot
   * (2026-12-22: "my arms are like underhanded instead of
   * overhanded when riding a bike"): at ~1.3 the fingers drape
   * down the front of the bar with the palm facing back at the
   * rider — a hook from underneath, however well the palm heel
   * lands. An overhand grip is palm-down on top of the bar,
   * fingers reaching forward over it and curling down its
   * front, thumb inboard underneath; the open sculpted hand
   * cannot curl, so ~0.68 puts the palm normal mostly down
   * and the fingers forward-down past the bar's front face,
   * which is the overhand read. The guards hold the hand axes
   * themselves — palm down, fingers forward — so the drape
   * cannot creep back in as a "grip". Pitch came down to
   * ~0.42 with the seat-back solve, then back up to 0.8 once
   * the palm offset was measured off the skinned sculpt (see
   * HAND_PALM): at 0.42 against the real palm the fingers
   * splayed forward past the bar instead of draping its
   * front face, and the near hand read off the grip next to
   * the old build's overhand hold. */
  shoulderPitch: number;
  shoulderRoll: number;
  shoulderYaw: number;
  elbow: number;
  wristPitch: number;
  wristPronation: number;
}

// Skeleton constants (characterModel.ts BONE_BIND): hips at 0.94,
// torso +0.05, shoulder ±0.2 at +0.46, upper arm 0.27, forearm 0.26.
const SHOULDER = { x: 0.2, y: 0.94 + 0.05 + 0.46 };
const UPPER_ARM = 0.27;
const FOREARM = 0.26;

/** Forward kinematics: hand-bone position in rider-root space for a
 * lean/pitch/roll/elbow set (right side; pitch is the
 * positive-forward magnitude the solver works in, elbow the signed
 * bone rotation). This must mirror the real skeleton exactly
 * (characterModel.ts: YXZ bones, arms children of the torso): the
 * torso lean rotates the whole arm, so a hanging arm swings
 * backward by the lean and the effective forward pitch is
 * pitch − lean. The first solve ignored that and every hand landed
 * ~14 cm short of and below the grip — one hand visibly hanging
 * beside the tank on the motorcycle (owner screenshot). Roll is
 * the outer Euler angle, so the lateral component is sin(roll)
 * unscaled and the sagittal one carries cos(roll). */
const SHOULDER_YAW = 0.22;

function fkHand(
  lean: number, pitch: number, roll: number, elbow: number,
): { x: number; y: number; z: number } {
  const sx = SHOULDER.x;
  const sy = 0.94 + 0.05 + 0.46 * Math.cos(lean);
  const sz = 0.46 * Math.sin(lean);
  // Explicit Euler composition, bone chain order: forearm direction
  // is Rx(lean)·Rx(−pitch)·Rz(roll)·Rx(elbow) applied to straight
  // down; the upper arm drops the elbow term. (The elbow term also
  // scales the forearm's lateral reach by cos(elbow) — ignoring it
  // left hands a couple of centimetres wide of the grips.)
  type Vec = { x: number; y: number; z: number };
  const rotX = (v: Vec, a: number): Vec => ({
    x: v.x,
    y: v.y * Math.cos(a) - v.z * Math.sin(a),
    z: v.y * Math.sin(a) + v.z * Math.cos(a),
  });
  const rotY = (v: Vec, a: number): Vec => ({
    x: v.x * Math.cos(a) + v.z * Math.sin(a),
    y: v.y,
    z: -v.x * Math.sin(a) + v.z * Math.cos(a),
  });
  const rotZ = (v: Vec, a: number): Vec => ({
    x: v.x * Math.cos(a) - v.y * Math.sin(a),
    y: v.x * Math.sin(a) + v.y * Math.cos(a),
    z: v.z,
  });
  const down: Vec = { x: 0, y: -1, z: 0 };
  // Right side: shoulder yaw is -SHOULDER_YAW (YXZ bone order, so
  // yaw is the outer rotation, inside the torso lean).
  const upper = rotX(rotY(rotX(rotZ(down, roll), -pitch), -SHOULDER_YAW), lean);
  const ex = sx + upper.x * UPPER_ARM;
  const ey = sy + upper.y * UPPER_ARM;
  const ez = sz + upper.z * UPPER_ARM;
  const fore = rotX(rotY(rotX(rotZ(rotX(down, elbow), roll), -pitch), -SHOULDER_YAW), lean);
  return {
    x: ex + fore.x * FOREARM,
    y: ey + fore.y * FOREARM,
    z: ez + fore.z * FOREARM,
  };
}

const gripPoseCache = new Map<TwoWheelerKind, GripPose>();

/** Wrist angles every two-wheeler shares, chosen against the
 * sculpted hand's own axes on the real skeleton: palm normal
 * down on top of the bar, thumb inboard, fingers forward over
 * its front face, back of the hand up — overhand, never the
 * palm-back drape the owner called underhanded, and never the
 * long-fingered claw hanging below the bar either. Pitch 0.8
 * (up from 0.42) angles the fingers down the bar's front face
 * instead of splaying them forward past it — at 0.42 the
 * fingertips landed 9 cm ahead of and 7 cm below the grip
 * axis, the open hand hovering past the bar in the owner's
 * old-vs-new scooter comparison (2026-12-22), where the old
 * build's near hand sat on the grip overhand. Pronation
 * -1.12 (from -0.95) squares the palm to the top of the bar:
 * palm normal mostly down, thumb level and inboard. */
const WRIST_PITCH = 0.8;
const WRIST_PRONATION = -1.12;
/** Palm contact point relative to the wrist bone, in the hand
 * bone's own local frame (right hand), measured off the real
 * skinned sculpt: the palm-surface vertices (normal toward the
 * thigh, mid-hand) centroid at bind (0.241, 0.782, -0.05),
 * expressed against the wrist bone's bind world transform.
 * The z term is the one that bit: the sculpted hand sits
 * ~10 cm BEHIND the forearm axis (the arm tube and hand are
 * centred at z -0.035..-0.05 while the wrist bone rides the
 * axis, and the skeleton's bind elbow preset carries the
 * wrist itself to z +0.036), so the palm is 10.5 cm behind
 * the wrist joint in bone space. The old assumed offset
 * (+0.03, -0.12, -0.03) targeted a phantom palm ~7 cm
 * forward of the real one: the solve reported the palm on
 * the grip while the skinned palm actually sat beside and
 * below the grip axis, fingers past the bar end — the near
 * hand off the grip in the owner's comparison screenshot,
 * however clean the solver's own FK looked. This is
 * deliberately NOT the hand's centroid either (fingertips
 * ~28 cm below the wrist bone): targeting the centroid
 * pulled the wrist so close to the shoulder that the elbow
 * folded past 100 degrees, the jackknifed elbows of an
 * earlier screenshot. The palm surface on the bar, fingers
 * wrapping its front past it, is the contact that reads. */
const HAND_PALM = { x: 0.014, y: -0.128, z: -0.105 };

/** Where the palm surface should sit in rider-root space:
 * centred on the drawn grip (a centimetre inboard of its
 * centre, never outboard toward the bar end), on top of it,
 * and a touch behind its axis so the fingers drape down the
 * front face instead of reaching past it. */
export function gripPalmTarget(kind: TwoWheelerKind): {
  x: number; y: number; z: number;
} {
  const spec = GRIP_SPECS[kind];
  return {
    // Palm surface ~2 cm above the grip axis (the drawn grip
    // radius is 3.5 cm; the palm centroid of the surface
    // vertices sits a little inside the contact patch) and
    // 1 cm behind it: overhand, palm down on top of the bar
    // like the old build, fingers over the front.
    x: spec.grip.x - 0.01,
    y: spec.grip.y - spec.rootY + 0.02,
    z: spec.grip.z + spec.back - 0.01,
  };
}

/** Hand-centroid offset from the wrist bone in rider-root space for
 * a solved arm: the bone chain's rotation applied to the bind-space
 * centroid. Chain order mirrors the skeleton — torso lean, shoulder
 * pitch/roll (YXZ), elbow, then the hand bone's XYZ wrist. */
function handCentroidOffset(
  lean: number, pitch: number, roll: number, elbow: number,
): { x: number; y: number; z: number } {
  type Vec = { x: number; y: number; z: number };
  const rotX = (v: Vec, a: number): Vec => ({
    x: v.x,
    y: v.y * Math.cos(a) - v.z * Math.sin(a),
    z: v.y * Math.sin(a) + v.z * Math.cos(a),
  });
  const rotY = (v: Vec, a: number): Vec => ({
    x: v.x * Math.cos(a) + v.z * Math.sin(a),
    y: v.y,
    z: -v.x * Math.sin(a) + v.z * Math.cos(a),
  });
  const rotZ = (v: Vec, a: number): Vec => ({
    x: v.x * Math.cos(a) - v.y * Math.sin(a),
    y: v.x * Math.sin(a) + v.y * Math.cos(a),
    z: v.z,
  });
  // Innermost first: wrist pronation (local y), wrist pitch (local
  // x), elbow, shoulder roll then pitch, torso lean.
  let v: Vec = { ...HAND_PALM };
  v = rotY(v, WRIST_PRONATION);
  v = rotX(v, WRIST_PITCH);
  v = rotX(v, elbow);
  v = rotZ(v, roll);
  v = rotX(v, -pitch);
  v = rotY(v, -SHOULDER_YAW);
  v = rotX(v, lean);
  return v;
}

/** Solve shoulder pitch/roll and elbow bend so the palm centre
 * lands on the grip: two-bone IK in the sagittal plane, roll for
 * the lateral offset, refined against forward kinematics, with the
 * wrist target iterated against the hand's own centroid offset.
 * Cached per kind — the player pose asks every frame and the
 * answer never changes. */
export function gripPose(kind: TwoWheelerKind): GripPose {
  const cached = gripPoseCache.get(kind);
  if (cached) return cached;
  const spec = GRIP_SPECS[kind];
  const lean = spec.torsoLean;
  const palm = gripPalmTarget(kind);
  const sx = SHOULDER.x;
  const sy = 0.94 + 0.05 + 0.46 * Math.cos(lean);
  const sz = 0.46 * Math.sin(lean);
  // Wrist target starts at the palm and walks to wherever the hand
  // offset requires; the passes converge to a couple of centimetres
  // (the draped wrist makes the offset swing wider per pass).
  let gx = palm.x, gy = palm.y + 0.08, gz = palm.z - 0.1;
  let pitch = 0, roll = 0, elbow = 0;
  for (let pass = 0; pass < 12; pass++) {
    const dx = gx - sx;
    const dy = gy - sy;
    const dz = gz - sz;
    const dist = Math.min(
      Math.hypot(dx, dy, dz), (UPPER_ARM + FOREARM) * 0.985);
    // Elbow interior angle from the law of cosines; the elbow bone
    // rotation is the supplement, folding the forearm forward.
    const cosElbow = (UPPER_ARM ** 2 + FOREARM ** 2 - dist ** 2) /
      (2 * UPPER_ARM * FOREARM);
    const elbowInterior = Math.acos(Math.min(1, Math.max(-1, cosElbow)));
    elbow = -(Math.PI - elbowInterior);
    // Shoulder pitch: aim the upper arm at the wrist, then back off
    // by the angle the elbow bend opens, so the forearm closes the
    // rest. Bone pitch must also pay back the torso lean (fkHand),
    // so the closed form starts one lean short of the world aim.
    const aim = Math.atan2(dz, -dy); // from straight down, forward +
    const cosShoulder = (UPPER_ARM ** 2 + dist ** 2 - FOREARM ** 2) /
      (2 * UPPER_ARM * dist);
    const shoulderOff = Math.acos(Math.min(1, Math.max(-1, cosShoulder)));
    pitch = aim - shoulderOff + lean;
    roll = Math.asin(Math.min(0.6, Math.max(-0.6,
      dx / Math.max(0.2, dist))));
    for (let i = 0; i < 40; i++) {
      const hand = fkHand(lean, pitch, roll, elbow);
      const errX = gx - hand.x;
      const errY = gy - hand.y;
      const errZ = gz - hand.z;
      if (Math.hypot(errX, errY, errZ) < 0.003) break;
      roll += (errX / Math.max(0.2, dist)) * 0.8;
      // Sagittal correction: rotate the whole arm about the shoulder
      // by the angle between the hand vector and the target vector.
      const hx = hand.y - sy, hz = hand.z - sz;
      const tx = gy - sy, tz = gz - sz;
      pitch += Math.atan2(hx * tz - hz * tx, hx * tx + hz * tz) * -0.8;
    }
    const offset = handCentroidOffset(lean, pitch, roll, elbow);
    gx = palm.x - offset.x;
    gy = palm.y - offset.y;
    gz = palm.z - offset.z;
  }
  const pose: GripPose = {
    back: spec.back, rootY: spec.rootY, torsoLean: lean,
    shoulderPitch: -pitch, shoulderRoll: roll, shoulderYaw: SHOULDER_YAW, elbow,
    wristPitch: WRIST_PITCH, wristPronation: WRIST_PRONATION,
  };
  gripPoseCache.set(kind, pose);
  return pose;
}

/** Palm centre of the solved pose in rider-root space (right side),
 * for guards: wrist FK plus the hand centroid offset. */
export function gripPalmPosition(kind: TwoWheelerKind): {
  x: number; y: number; z: number;
} {
  const pose = gripPose(kind);
  const wrist = gripHandPosition(kind);
  const offset = handCentroidOffset(
    pose.torsoLean, -pose.shoulderPitch, pose.shoulderRoll, pose.elbow);
  return {
    x: wrist.x + offset.x, y: wrist.y + offset.y, z: wrist.z + offset.z,
  };
}

/** Forward kinematics of the solved pose, for guards: where the hand
 * bone lands in rider-root space (right side). Mirrors the bone
 * conventions — pitch negative forward, elbow negative folds forward,
 * roll positive outward on the right. */
export function gripHandPosition(kind: TwoWheelerKind): {
  x: number; y: number; z: number;
} {
  const pose = gripPose(kind);
  return fkHand(pose.torsoLean, -pose.shoulderPitch, pose.shoulderRoll, pose.elbow);
}

/** The grip in rider-root space, for guards. */
export function gripTarget(kind: TwoWheelerKind): {
  x: number; y: number; z: number;
} {
  const spec = GRIP_SPECS[kind];
  return {
    x: spec.grip.x,
    y: spec.grip.y - spec.rootY,
    z: spec.grip.z + spec.back,
  };
}

/** Elbow position of the solved pose in rider-root space (right
 * side), for guards: the elbow must sit outboard of the wrist
 * and well below the shoulder, never tucked inside the hand
 * against the ribs. */
export function gripElbowPosition(kind: TwoWheelerKind): {
  x: number; y: number; z: number;
} {
  const pose = gripPose(kind);
  const lean = pose.torsoLean;
  const pitch = -pose.shoulderPitch;
  const roll = pose.shoulderRoll;
  type Vec = { x: number; y: number; z: number };
  const rotX = (v: Vec, a: number): Vec => ({
    x: v.x,
    y: v.y * Math.cos(a) - v.z * Math.sin(a),
    z: v.y * Math.sin(a) + v.z * Math.cos(a),
  });
  const rotY = (v: Vec, a: number): Vec => ({
    x: v.x * Math.cos(a) + v.z * Math.sin(a),
    y: v.y,
    z: -v.x * Math.sin(a) + v.z * Math.cos(a),
  });
  const rotZ = (v: Vec, a: number): Vec => ({
    x: v.x * Math.cos(a) - v.y * Math.sin(a),
    y: v.x * Math.sin(a) + v.y * Math.cos(a),
    z: v.z,
  });
  const upper = rotX(rotY(rotX(rotZ({ x: 0, y: -1, z: 0 }, roll), -pitch),
    -SHOULDER_YAW), lean);
  return {
    x: SHOULDER.x + upper.x * UPPER_ARM,
    y: 0.94 + 0.05 + 0.46 * Math.cos(lean) + upper.y * UPPER_ARM,
    z: 0.46 * Math.sin(lean) + upper.z * UPPER_ARM,
  };
}
