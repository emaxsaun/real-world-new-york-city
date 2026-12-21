// The camera the city is photographed with.
//
// Everything in the frame used to be equally, digitally sharp: the
// player, the cab behind them, the tower half a mile off and the sky
// behind that, all with the same hard edge. That is most of why a
// screenshot read as primitives on a backdrop instead of a place —
// real eyes and real lenses keep the subject and let the rest of the
// street fall away, and bright things spill a little light.
//
// One small pass, and only where it is free: a desktop with a real GPU
// renders the scene to a multisampled half-float target (the same MSAA
// the canvas had, so edges never get worse), blurs a half-size copy
// with the depth buffer keeping sharp foreground out of the soft
// background, and composites focus on the player, a whisper of bloom
// off the bright parts of that blur, and a gentle vignette. Tone
// mapping and colour space are three.js's own ACES and sRGB, done here
// because a render target skips them, so the city keeps the exact
// exposure every light mode was tuned for.
//
// The second sitting, after the player put our Central Park and Pinky
// beside the reference screenshots, learned what that look actually
// is: not more blur. It is sharp, bright and grounded — ambient
// occlusion where buildings meet sidewalks and under every crown and
// counter, colour ACES has not been allowed to drain, detail sharpened
// back after the lens, and depth of field kept on a much shorter leash
// (the first lens blurred the sky itself into grey lumps). So: a
// half-size depth-only occlusion pass, a gentler focus curve that
// never touches the sky, contrast-clamped sharpening in the sharp
// zone, and a modest saturation grade before the tone map.
//
// Phones, tablets, budget Android and software renderers never build
// any of this — the mobile gate is a hard-won thing and a lens is not
// worth an iPad reload. A desktop whose frames run slow loses the
// lens first, before density or pixels, and does not get it back
// mid-session.

import * as THREE from "three";

/** Who gets the lens: a desktop with a real GPU, nobody else. The
 * phone, tablet, budget-Android and software-renderer paths never
 * allocate a target. */
export function polishEligible(device: { phone: boolean; coarse: boolean; lowPower: boolean }): boolean {
  return !device.phone && !device.coarse && !device.lowPower;
}

export interface PolishFocus {
  /** Distance from the camera to the subject, metres. */
  focus: number;
  /** How far past the subject the street stays fully sharp. */
  sharp: number;
  /** 0 keeps the bloom and vignette but no depth blur (a flight). */
  strength: number;
  /** Ambient occlusion weight, 0..1. A flight has no corners. */
  ao?: number;
}

export interface PolishPass {
  enabled: boolean;
  render: (scene: THREE.Scene, camera: THREE.PerspectiveCamera, focus: PolishFocus) => void;
  disable: () => void;
  dispose: () => void;
}

/** How much of the blurred image a distance earns. Exported as plain
 * arithmetic so the guards can hold the lens to its promises: the
 * subject and the block around them are untouched, the far city is
 * soft, and a flight blurs nothing. The shader below is this same
 * curve. */
export function depthBlurAmount(distance: number, focus: number, sharp: number, strength: number): number {
  if (strength <= 0 || !Number.isFinite(distance)) return 0;
  // The sky is not background to soften: at 1,100 m it is the one thing
  // in frame that must stay exactly as painted, or clouds go to lumps.
  if (distance > 800) return 0;
  const beyond = Math.max(0, Math.log2(distance / Math.max(1, focus + sharp)));
  const far = Math.min(0.58, beyond * 0.32);
  const nearEdge = Math.max(0.6, focus * 0.5);
  const near = distance < nearEdge
    ? Math.min(1, (nearEdge - distance) / Math.max(0.3, nearEdge - focus * 0.16)) * 0.6
    : 0;
  return Math.max(far, near) * Math.min(1, strength);
}

/** How much sharpening a distance earns. The sky earns none: it is a
 * soft painting stretched over the whole horizon, and sharpening it
 * was half of the pixelated clouds — the lens was crispening texel
 * steps and gradient banding into visible blocks. Buildings and
 * leaves keep their bite; the sky stays air. */
export function sharpenAmount(distance: number, blurAmount: number): number {
  if (!Number.isFinite(distance) || distance > 800) return 0;
  return Math.max(0, Math.min(1, 1 - blurAmount));
}

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const DEPTH = /* glsl */ `
  uniform sampler2D tDepth;
  uniform float cameraNear;
  uniform float cameraFar;
  float viewDistance(vec2 uv) {
    float depth = texture2D(tDepth, uv).x;
    float viewZ = (cameraNear * cameraFar) / ((cameraFar - cameraNear) * depth - cameraFar);
    return -viewZ;
  }
`;

// Half-size, depth-aware: a tap much closer than the centre is the
// player or a lamp post standing in front of soft background, and
// letting it in would paint a halo of jacket blue around them.
const BLUR_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tColor;
  uniform vec2 texel;
  ${DEPTH}
  void main() {
    float centre = viewDistance(vUv);
    vec3 sum = texture2D(tColor, vUv).rgb * 0.22;
    float total = 0.22;
    // Two rings of eight, turned against each other so the kernel has
    // no spokes. The outer ring is the bloom's reach as well.
    for (int ring = 0; ring < 2; ring++) {
      float radius = ring == 0 ? 2.4 : 5.2;
      float weight = ring == 0 ? 0.075 : 0.045;
      float turn = ring == 0 ? 0.0 : 0.3927;
      for (int i = 0; i < 8; i++) {
        float a = turn + float(i) * 0.785398;
        vec2 uv = vUv + vec2(cos(a), sin(a)) * texel * radius;
        float d = viewDistance(uv);
        float keep = d < centre * 0.72 ? 0.08 : 1.0;
        sum += texture2D(tColor, uv).rgb * weight * keep;
        total += weight * keep;
      }
    }
    gl_FragColor = vec4(sum / total, 1.0);
  }
`;

// Ambient occlusion from the depth buffer alone, at half size: sixteen
// taps in a hemisphere over the reconstructed normal, a two-thirds of
// a metre radius — building feet, cornices, the shade a crown holds
// over its own trunk, counters against walls, a car sitting in its
// shadow instead of on a decal. Conservative on purpose: capped
// darkening, a range check so a lamp post cannot halo the tower behind
// it, and a fade that hands the far city back to the fog.
const AO_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform vec2 texel;
  uniform float aspect;
  uniform float tanHalfFov;
  uniform float aoWeight;
  ${DEPTH}
  vec3 viewPos(vec2 uv) {
    float d = viewDistance(uv);
    vec2 ndc = uv * 2.0 - 1.0;
    return vec3(ndc.x * aspect * tanHalfFov * d, ndc.y * tanHalfFov * d, -d);
  }
  void main() {
    vec3 P = viewPos(vUv);
    float d = -P.z;
    // Reach down the block: the reference look grounds the far
    // building feet and crowns too, not just the subject's corner.
    float fade = (1.0 - smoothstep(56.0, 112.0, d)) * aoWeight;
    if (fade <= 0.003 || d > 300.0) { gl_FragColor = vec4(1.0); return; }
    // The nearer neighbour on each axis, so a silhouette edge does not
    // invent a normal facing down the street.
    vec3 Pr = viewPos(vUv + vec2(texel.x * 2.0, 0.0));
    vec3 Pl = viewPos(vUv - vec2(texel.x * 2.0, 0.0));
    vec3 Pu = viewPos(vUv + vec2(0.0, texel.y * 2.0));
    vec3 Pd = viewPos(vUv - vec2(0.0, texel.y * 2.0));
    vec3 dX = abs(Pr.z - P.z) < abs(P.z - Pl.z) ? Pr - P : P - Pl;
    vec3 dY = abs(Pu.z - P.z) < abs(P.z - Pd.z) ? Pu - P : P - Pd;
    vec3 N = normalize(cross(dX, dY));
    if (N.z < 0.0) N = -N;
    vec3 T = normalize(abs(N.y) < 0.9 ? cross(vec3(0.0, 1.0, 0.0), N) : cross(vec3(1.0, 0.0, 0.0), N));
    vec3 B = cross(N, T);
    // Interleaved gradient noise: the tap pattern turns per pixel, so
    // sixteen taps read as grain the half-size bilinear then settles,
    // never as banding.
    float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float radius = 0.68;
    float bias = 0.025 + d * 0.0035;
    float occluded = 0.0;
    for (int i = 0; i < 16; i++) {
      float f = (float(i) + 0.5) / 16.0;
      float a = noise * 6.2831853 + float(i) * 2.3999632;
      float cosT = 1.0 - f * 0.86;
      float sinT = sqrt(max(0.0, 1.0 - cosT * cosT));
      vec3 dir = T * (cos(a) * sinT) + B * (sin(a) * sinT) + N * cosT;
      vec3 S = P + N * 0.02 + dir * radius * (0.22 + 0.78 * f * f + noise * 0.12);
      if (S.z >= -0.1) continue;
      vec2 ndc = vec2(S.x / (aspect * tanHalfFov * -S.z), S.y / (tanHalfFov * -S.z));
      vec2 suv = ndc * 0.5 + 0.5;
      if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
      float sceneD = viewDistance(suv);
      float range = 1.0 - smoothstep(0.0, 1.0, abs(d - sceneD) / (radius * 2.4));
      occluded += (sceneD < -S.z - bias ? 1.0 : 0.0) * range;
    }
    float ao = 1.0 - (occluded / 16.0) * 0.72 * fade;
    gl_FragColor = vec4(vec3(clamp(ao, 0.62, 1.0)), 1.0);
  }
`;
const COMPOSITE_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tColor;
  uniform sampler2D tBlur;
  uniform sampler2D tAo;
  uniform vec2 texel;
  uniform float focus;
  uniform float sharp;
  uniform float strength;
  uniform float exposure;
  uniform float aspect;
  ${DEPTH}

  vec3 rrtAndOdtFit(vec3 v) {
    vec3 a = v * (v + 0.0245786) - 0.000090537;
    vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
    return a / b;
  }
  // three.js's ACES, verbatim in substance: the render target skipped
  // it, so it happens here or the exposure of every tuned light mode
  // quietly changes.
  vec3 aces(vec3 color) {
    const mat3 inputMat = mat3(
      vec3(0.59719, 0.07600, 0.02840),
      vec3(0.35458, 0.90834, 0.13383),
      vec3(0.04823, 0.01566, 0.83777));
    const mat3 outputMat = mat3(
      vec3(1.60475, -0.10208, -0.00327),
      vec3(-0.53108, 1.10813, -0.07276),
      vec3(-0.07367, -0.00605, 1.07602));
    color *= exposure / 0.6;
    color = inputMat * color;
    color = rrtAndOdtFit(color);
    color = outputMat * color;
    return clamp(color, 0.0, 1.0);
  }
  vec3 toSrgb(vec3 c) {
    return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055,
      step(vec3(0.0031308), c));
  }

  void main() {
    vec3 sharpColor = texture2D(tColor, vUv).rgb;
    vec3 soft = texture2D(tBlur, vUv).rgb;
    float d = viewDistance(vUv);
    float beyond = max(0.0, log2(d / max(1.0, focus + sharp)));
    float far = d > 800.0 ? 0.0 : min(0.58, beyond * 0.32);
    float nearEdge = max(0.6, focus * 0.5);
    float near = d < nearEdge
      ? min(1.0, (nearEdge - d) / max(0.3, nearEdge - focus * 0.16)) * 0.6
      : 0.0;
    float amount = d > 800.0 ? 0.0 : max(far, near) * min(1.0, strength);
    // Sharpening only where the lens is in focus, clamped to the
    // neighbourhood so a sign edge gains bite without a halo. The
    // reference look is crisp first and soft second; a half-float
    // target and ACES between them eat exactly this much detail.
    vec3 n0 = texture2D(tColor, vUv + vec2(texel.x, 0.0)).rgb;
    vec3 n1 = texture2D(tColor, vUv - vec2(texel.x, 0.0)).rgb;
    vec3 n2 = texture2D(tColor, vUv + vec2(0.0, texel.y)).rgb;
    vec3 n3 = texture2D(tColor, vUv - vec2(0.0, texel.y)).rgb;
    vec3 lo = min(min(n0, n1), min(n2, n3));
    vec3 hi = max(max(n0, n1), max(n2, n3));
    vec3 crisp = clamp(
      sharpColor + (sharpColor - (n0 + n1 + n2 + n3) * 0.25) * 0.52,
      min(lo, sharpColor) - 0.02, max(hi, sharpColor) + 0.02);
    // Never sharpen the sky (see sharpenAmount): a soft painting over
    // the horizon, crispened, is pixelated clouds.
    float sharpen = d > 800.0 ? 0.0 : 1.0 - amount;
    vec3 color = mix(mix(sharpColor, crisp, sharpen), soft, amount);
    // The occlusion, settled with its neighbours so half-size grain
    // never crawls across a facade.
    float ao = texture2D(tAo, vUv).r * 0.5
      + (texture2D(tAo, vUv + vec2(texel.x * 2.0, 0.0)).r
       + texture2D(tAo, vUv - vec2(texel.x * 2.0, 0.0)).r
       + texture2D(tAo, vUv + vec2(0.0, texel.y * 2.0)).r
       + texture2D(tAo, vUv - vec2(0.0, texel.y * 2.0)).r) * 0.125;
    color *= ao;
    // Bloom off the blur that already exists: only what is genuinely
    // bright in linear light — a marquee, a lamp, lit shop glass, sun
    // on glass — spills, and only a little. Daylight sky stays sky.
    float lum = dot(soft, vec3(0.2126, 0.7152, 0.0722));
    color += soft * smoothstep(0.62, 1.4, lum) * 0.27;
    // The corners of a lens, barely: enough to seat the subject,
    // never enough to darken a street sign the player is reading.
    vec2 centred = (vUv - 0.5) * vec2(aspect, 1.0);
    color *= 1.0 - 0.1 * smoothstep(0.55, 1.08, length(centred));
    // The grade, before the tone map: ACES drains saturation as it
    // rolls off highlights, which is half of why a sunny street
    // photographed grey. Put back what the curve takes, and a breath
    // of warmth in the light — never enough to move a lit window or a
    // taxi off its colour.
    float grey = dot(color, vec3(0.2126, 0.7152, 0.0722));
    color = mix(vec3(grey), color, 1.18) * vec3(1.025, 1.0, 0.98);
    // A breath of contrast around middle grey, before ACES: pale
    // sidewalks stay pale, shade keeps its depth, nothing clips.
    color = color * (1.0 + 0.07 * (color - 0.32));
    // One least-significant bit of dither: sky gradients and cloud
    // bellies band in 8-bit output, and banding read as pixels too.
    float dither = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
    gl_FragColor = vec4(toSrgb(aces(max(color, vec3(0.0)))) + dither, 1.0);
  }
`;

/** Build the lens, or return null where it must not exist. The caller
 * decides eligibility (desktop, real GPU); a GPU that refuses the
 * targets simply keeps the direct render. */
export function createPolishPass(renderer: THREE.WebGLRenderer): PolishPass | null {
  try {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    let width = Math.max(2, size.x);
    let height = Math.max(2, size.y);
    const depthTexture = new THREE.DepthTexture(width, height);
    const sceneTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples: 4,
      depthTexture,
      depthBuffer: true,
      stencilBuffer: false,
    });
    const blurTarget = new THREE.WebGLRenderTarget(
      Math.max(2, Math.round(width / 2)), Math.max(2, Math.round(height / 2)),
      { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false },
    );
    const aoTarget = new THREE.WebGLRenderTarget(
      Math.max(2, Math.round(width / 2)), Math.max(2, Math.round(height / 2)),
      { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false },
    );
    const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadScene = new THREE.Scene();
    const blurMaterial = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tColor: { value: sceneTarget.texture },
        tDepth: { value: depthTexture },
        texel: { value: new THREE.Vector2(1 / width, 1 / height) },
        cameraNear: { value: 0.55 },
        cameraFar: { value: 1500 },
      },
    });
    const aoMaterial = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: AO_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDepth: { value: depthTexture },
        texel: { value: new THREE.Vector2(1 / width, 1 / height) },
        cameraNear: { value: 0.55 },
        cameraFar: { value: 1500 },
        aspect: { value: width / height },
        tanHalfFov: { value: 0.55 },
        aoWeight: { value: 1 },
      },
    });
    const compositeMaterial = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tColor: { value: sceneTarget.texture },
        tBlur: { value: blurTarget.texture },
        tAo: { value: aoTarget.texture },
        texel: { value: new THREE.Vector2(1 / width, 1 / height) },
        tDepth: { value: depthTexture },
        cameraNear: { value: 0.55 },
        cameraFar: { value: 1500 },
        focus: { value: 6 },
        sharp: { value: 16 },
        strength: { value: 1 },
        exposure: { value: 1.14 },
        aspect: { value: width / height },
      },
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blurMaterial);
    quad.frustumCulled = false;
    quadScene.add(quad);

    const pass: PolishPass = {
      enabled: true,
      render: (scene, camera, focus) => {
        // The drawing buffer is the one truth about size: a resize, a
        // governor pixel-ratio step and a context-loss recovery all
        // land there first, and the targets follow before rendering.
        const now = renderer.getDrawingBufferSize(new THREE.Vector2());
        if (now.x !== width || now.y !== height) {
          width = Math.max(2, now.x);
          height = Math.max(2, now.y);
          sceneTarget.setSize(width, height);
          blurTarget.setSize(Math.max(2, Math.round(width / 2)), Math.max(2, Math.round(height / 2)));
          aoTarget.setSize(Math.max(2, Math.round(width / 2)), Math.max(2, Math.round(height / 2)));
          for (const material of [blurMaterial, aoMaterial, compositeMaterial]) {
            (material.uniforms.texel?.value as THREE.Vector2 | undefined)?.set(1 / width, 1 / height);
            if (material.uniforms.aspect) material.uniforms.aspect.value = width / height;
          }
        }
        for (const material of [blurMaterial, aoMaterial, compositeMaterial]) {
          if (material.uniforms.cameraNear) material.uniforms.cameraNear.value = camera.near;
          if (material.uniforms.cameraFar) material.uniforms.cameraFar.value = camera.far;
        }
        const u = compositeMaterial.uniforms;
        if (u.focus) u.focus.value = Math.max(1, focus.focus);
        if (u.sharp) u.sharp.value = Math.max(1, focus.sharp);
        if (u.strength) u.strength.value = focus.strength;
        if (u.exposure) u.exposure.value = renderer.toneMappingExposure;
        if (aoMaterial.uniforms.tanHalfFov) {
          aoMaterial.uniforms.tanHalfFov.value = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
        }
        if (aoMaterial.uniforms.aoWeight) aoMaterial.uniforms.aoWeight.value = focus.ao ?? 1;

        renderer.setRenderTarget(sceneTarget);
        renderer.render(scene, camera);
        quad.material = blurMaterial;
        renderer.setRenderTarget(blurTarget);
        renderer.render(quadScene, quadCamera);
        quad.material = aoMaterial;
        renderer.setRenderTarget(aoTarget);
        renderer.render(quadScene, quadCamera);
        quad.material = compositeMaterial;
        renderer.setRenderTarget(null);
        renderer.render(quadScene, quadCamera);
      },
      disable: () => {
        pass.enabled = false;
        renderer.setRenderTarget(null);
        sceneTarget.dispose();
        blurTarget.dispose();
        aoTarget.dispose();
      },
      dispose: () => {
        pass.enabled = false;
        sceneTarget.dispose();
        blurTarget.dispose();
        aoTarget.dispose();
        blurMaterial.dispose();
        aoMaterial.dispose();
        compositeMaterial.dispose();
        quad.geometry.dispose();
      },
    };
    return pass;
  } catch {
    return null;
  }
}
