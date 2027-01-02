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
// What the lens no longer does, and why (2026-12-26): a second
// sitting had added depth-buffer ambient occlusion, contrast-clamped
// sharpening and a saturation/contrast grade. Those three were the
// striping. The occlusion pass reconstructed normals and hemisphere
// taps from depth alone; on a flat ceiling or wall seen at a grazing
// angle its bias lost to the depth gradient, taps counted occluded
// in iso-depth bands, and the surface striped in contour lines —
// horizontal on Fred's ceiling, vertical on the wall beside it.
// Sharpening crispened each band's edge, and the grade pushed the
// additive feet ring from a faint light to saturated blue. All of it
// vanished the moment the governor killed the lens, which is how the
// bug hid behind streaming: the timer only ran once streaming
// finished, so the flip read as a load settle. Keeping the lens for
// the session (game.ts) without fixing its shader kept the bug for
// the session too — his retest screenshot proved it. So the stages
// are gone, not gentler: in focus, the lens frame is the plain frame
// at settled sharpness, and only the parts he asked to keep remain —
// distant buildings soft like bloom, bright things spilling a
// little light — from the first frame, with nothing left to flip.
//
// Phones, tablets, budget Android and software renderers never build
// any of this — the mobile gate is a hard-won thing and a lens is not
// worth an iPad reload. The iPhone pane, which never allocates it,
// never reproduced the striping; that was the tell.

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
}

export interface PolishPass {
  enabled: boolean;
  /** Scene-target MSAA samples actually allocated (perf report). */
  samples: number;
  /** Bloom term multiplier actually in the shader (1 shipped, 0 = ?bloom=0). */
  bloom: number;
  render: (scene: THREE.Scene, camera: THREE.PerspectiveCamera, focus: PolishFocus) => void;
  disable: () => void;
  dispose: () => void;
}

/** Phase 1 instrumentation hooks (perfProbe.ts): kill-switch values and
 * a per-pass wrapper so GPU timer queries can bracket scene / blur /
 * composite separately. Absent in ordinary play — shipped values. */
export interface PolishOptions {
  samples?: number;
  bloom?: number;
  onPass?: (label: "scene" | "lensBlur" | "lensComposite", fn: () => void) => void;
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
    // Two staggered rings of four (9 taps total vs 17): nearly half
    // the half-res bandwidth with smooth circular bloom and depth blur.
    for (int ring = 0; ring < 2; ring++) {
      float radius = ring == 0 ? 2.4 : 5.2;
      float weight = ring == 0 ? 0.14 : 0.085;
      float turn = ring == 0 ? 0.0 : 0.785398;
      for (int i = 0; i < 4; i++) {
        float a = turn + float(i) * 1.570796;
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

const COMPOSITE_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tColor;
  uniform sampler2D tBlur;
  uniform float focus;
  uniform float sharp;
  uniform float strength;
  uniform float exposure;
  uniform float aspect;
  uniform float bloom;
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
  // Interleaved gradient noise, the dither's dice.
  float ign(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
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
    // In focus this is the plain frame, texel for texel: no
    // sharpening to crispen a gradient step, no occlusion multiply
    // to contour-band a flat wall, no saturation or contrast grade
    // to push a faint additive ring blue. Only distance earns the
    // soft copy, and the sky earns none of it.
    vec3 color = mix(sharpColor, soft, amount);
    // Bloom off the blur that already exists: only what is genuinely
    // bright in linear light — a marquee, a lamp, lit shop glass, sun
    // on glass — spills, and only a little. Daylight sky stays sky,
    // and a faint ring at the feet is far under the threshold.
    float lum = dot(soft, vec3(0.2126, 0.7152, 0.0722));
    color += soft * smoothstep(0.62, 1.4, lum) * 0.23 * bloom;
    // The corners of a lens, barely: enough to seat the subject,
    // never enough to darken a street sign the player is reading.
    vec2 centred = (vUv - 0.5) * vec2(aspect, 1.0);
    color *= 1.0 - 0.07 * smoothstep(0.55, 1.08, length(centred));
    // Triangular dither, one least-significant bit peak to peak in
    // 8-bit output, after the sRGB encode where the quantisation
    // actually happens: ceiling, wall and sky gradients dissolve
    // into grain the eye averages away instead of contour bands.
    // Two noise samples summed give the triangular distribution —
    // a single uniform sample leaves the band edges half-visible.
    float dither = (ign(gl_FragCoord.xy) + ign(gl_FragCoord.xy + 17.0) - 1.0) / 255.0;
    gl_FragColor = vec4(toSrgb(aces(max(color, vec3(0.0)))) + dither, 1.0);
  }
`;

/** Build the lens, or return null where it must not exist. The caller
 * decides eligibility (desktop, real GPU); a GPU that refuses the
 * targets simply keeps the direct render. */
export function createPolishPass(
  renderer: THREE.WebGLRenderer,
  options: PolishOptions = {},
): PolishPass | null {
  try {
    const samples = options.samples ?? 2;
    const bloom = options.bloom ?? 0.72;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    let width = Math.max(2, size.x);
    let height = Math.max(2, size.y);
    const depthTexture = new THREE.DepthTexture(width, height);
    const sceneTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples,
      depthTexture,
      depthBuffer: true,
      stencilBuffer: false,
    });
    const blurTarget = new THREE.WebGLRenderTarget(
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
    const compositeMaterial = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tColor: { value: sceneTarget.texture },
        tBlur: { value: blurTarget.texture },
        tDepth: { value: depthTexture },
        cameraNear: { value: 0.55 },
        cameraFar: { value: 1500 },
        focus: { value: 6 },
        sharp: { value: 16 },
        strength: { value: 1 },
        exposure: { value: 1.14 },
        aspect: { value: width / height },
        bloom: { value: bloom },
      },
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blurMaterial);
    quad.frustumCulled = false;
    quadScene.add(quad);

    const pass: PolishPass = {
      enabled: true,
      samples,
      bloom,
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
          (blurMaterial.uniforms.texel?.value as THREE.Vector2 | undefined)?.set(1 / width, 1 / height);
          if (compositeMaterial.uniforms.aspect) {
            compositeMaterial.uniforms.aspect.value = width / height;
          }
        }
        for (const material of [blurMaterial, compositeMaterial]) {
          if (material.uniforms.cameraNear) material.uniforms.cameraNear.value = camera.near;
          if (material.uniforms.cameraFar) material.uniforms.cameraFar.value = camera.far;
        }
        const u = compositeMaterial.uniforms;
        if (u.focus) u.focus.value = Math.max(1, focus.focus);
        if (u.sharp) u.sharp.value = Math.max(1, focus.sharp);
        if (u.strength) u.strength.value = focus.strength;
        if (u.exposure) u.exposure.value = renderer.toneMappingExposure;

        const run = options.onPass ?? ((_label, fn) => fn());
        renderer.setRenderTarget(sceneTarget);
        run("scene", () => renderer.render(scene, camera));
        quad.material = blurMaterial;
        renderer.setRenderTarget(blurTarget);
        run("lensBlur", () => renderer.render(quadScene, quadCamera));
        quad.material = compositeMaterial;
        renderer.setRenderTarget(null);
        run("lensComposite", () => renderer.render(quadScene, quadCamera));
      },
      disable: () => {
        pass.enabled = false;
        renderer.setRenderTarget(null);
        sceneTarget.dispose();
        blurTarget.dispose();
      },
      dispose: () => {
        pass.enabled = false;
        sceneTarget.dispose();
        blurTarget.dispose();
        blurMaterial.dispose();
        compositeMaterial.dispose();
        quad.geometry.dispose();
      },
    };
    return pass;
  } catch {
    return null;
  }
}
