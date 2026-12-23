// Phase A rendering half: the analytic sky dome, the exponential
// height fog every material shares, and the bucketed PMREM rebuild.
//
// Lean-tier shape, by the owner's decision: one sphere draw with a
// fragment shader (gradient, sun disc and glow, horizon haze, a
// scrolling cloud layer sampled from one small tileable noise tile),
// fog as arithmetic inside the materials that already draw, and a
// reflection environment rebuilt only when the atmosphere bucket
// changes. No full-screen pass anywhere; phones and tablets get the
// same sky as the desktop because it costs the same one draw.

import * as THREE from "three";
import {
  HEIGHT_FOG_SCALE_M, HEIGHT_FOG_STRENGTH, HEIGHT_FOG_TAU,
  type AtmosphereState,
} from "./atmosphere";

// --- exponential height fog, inside three.js's own fog chunks ---------------
//
// Every fogged material in the city — standard, basic, points,
// sprites, lines — includes these four chunks, so replacing them
// once, before the first program compiles, gives the whole city
// height fog with no per-material wiring and no new draw calls. The
// scene keeps a THREE.Fog object whose near/far are the clear/full
// anchors atmosphere.ts computes; the curve between them is the
// exponential height integral heightFogFactor() mirrors for the
// guards. FogExp2 keeps its density curve, height-attenuated.

let heightFogInstalled = false;
export function installHeightFog(): void {
  if (heightFogInstalled) return;
  heightFogInstalled = true;
  THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
    #ifdef USE_FOG
      varying float vFogDepth;
      varying float vFogWorldY;
    #endif
  `;
  THREE.ShaderChunk.fog_vertex = /* glsl */ `
    #ifdef USE_FOG
      vFogDepth = - mvPosition.z;
      vFogWorldY = ( cameraPosition +
        transpose( mat3( viewMatrix ) ) * mvPosition.xyz ).y;
    #endif
  `;
  THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
    #ifdef USE_FOG
      uniform vec3 fogColor;
      varying float vFogDepth;
      varying float vFogWorldY;
      #ifdef FOG_EXP2
        uniform float fogDensity;
      #else
        uniform float fogNear;
        uniform float fogFar;
      #endif
    #endif
  `;
  THREE.ShaderChunk.fog_fragment = /* glsl */ `
    #ifdef USE_FOG
      float fogY0 = clamp( cameraPosition.y, 0.0, 1200.0 );
      float fogY1 = clamp( vFogWorldY, 0.0, 1200.0 );
      float fogDy = fogY1 - fogY0;
      float fogAverage = abs( fogDy ) < 0.01
        ? exp( - fogY0 / ${HEIGHT_FOG_SCALE_M.toFixed(1)} )
        : ( ${HEIGHT_FOG_SCALE_M.toFixed(1)} / fogDy ) *
          ( exp( - fogY0 / ${HEIGHT_FOG_SCALE_M.toFixed(1)} ) -
            exp( - fogY1 / ${HEIGHT_FOG_SCALE_M.toFixed(1)} ) );
      float fogHeight = ${ (1 - HEIGHT_FOG_STRENGTH).toFixed(3) } +
        ${HEIGHT_FOG_STRENGTH.toFixed(3)} * clamp( fogAverage, 0.0, 1.0 );
      #ifdef FOG_EXP2
        float fogTau = fogDensity * fogDensity * vFogDepth * vFogDepth * fogHeight;
      #else
        float fogX = max( 0.0, vFogDepth - fogNear ) / max( 1.0, fogFar - fogNear );
        float fogTau = ${HEIGHT_FOG_TAU.toFixed(2)} * fogX * fogX * fogHeight;
      #endif
      float fogFactor = clamp( 1.0 - exp( - fogTau ), 0.0, 1.0 );
      gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
    #endif
  `;
}

// --- cloud noise tile ----------------------------------------------------------
//
// One tileable value-noise texture, generated once: two fbm fields in
// the red and green channels at different scales, so the sky shader
// scrolls them against each other for a cloud layer that drifts and
// slowly reshapes. 128² on compact (64 KB), 256² on desktop — the
// painted sky canvases it replaces were up to 2048×1024, four cached
// at a time for Live.

function latticeHash(ix: number, iy: number, seed: number): number {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >> 13), 1274126177);
  // Unsigned shift: the signed one clears the top bit and the
  // whole field would cluster under 0.5 — no clouds, ever.
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function tileableNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period, y = v * period;
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const wrap = (n: number) => ((n % period) + period) % period;
  const a = latticeHash(wrap(ix), wrap(iy), seed);
  const b = latticeHash(wrap(ix + 1), wrap(iy), seed);
  const c = latticeHash(wrap(ix), wrap(iy + 1), seed);
  const d = latticeHash(wrap(ix + 1), wrap(iy + 1), seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function cloudNoiseTexture(size: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const broad = tileableNoise(u, v, 4, 11) * 0.55 +
        tileableNoise(u, v, 8, 23) * 0.3 +
        tileableNoise(u, v, 16, 37) * 0.15;
      const detail = tileableNoise(u, v, 8, 53) * 0.5 +
        tileableNoise(u, v, 16, 71) * 0.32 +
        tileableNoise(u, v, 32, 97) * 0.18;
      const i = (y * size + x) * 4;
      data[i] = Math.round(Math.max(0, Math.min(1, broad)) * 255);
      data[i + 1] = Math.round(Math.max(0, Math.min(1, detail)) * 255);
      data[i + 2] = Math.round(Math.max(0, Math.min(1,
        tileableNoise(u, v, 32, 131))) * 255);
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// --- the sky dome --------------------------------------------------------------

const SKY_VERT = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
  }
`;

const SKY_FRAG = /* glsl */ `
  varying vec3 vDirection;
  uniform vec3 zenithColor;
  uniform vec3 upperColor;
  uniform vec3 horizonColor;
  uniform vec3 groundColor;
  uniform vec3 sunColor;
  uniform vec3 sunGlowColor;
  uniform vec3 cloudLitColor;
  uniform vec3 cloudShadeColor;
  uniform vec3 sunDirection;
  uniform sampler2D cloudNoise;
  uniform float cloudCoverage;
  uniform float cloudOpacity;
  uniform float sunDiscStrength;
  uniform float sunGlowStrength;
  uniform float hazeStrength;
  uniform float timeSeconds;
  uniform float detailStrength;

  void main() {
    vec3 dir = normalize( vDirection );
    float y = dir.y;
    vec3 color = mix( horizonColor, upperColor, smoothstep( 0.0, 0.22, y ) );
    color = mix( color, zenithColor, smoothstep( 0.16, 0.72, y ) );
    color = mix( color, groundColor, smoothstep( 0.0, -0.3, y ) );

    float sunAmount = max( dot( dir, sunDirection ), 0.0 );
    // Horizon haze: the band where sky meets fog colour, brighter
    // toward the sun — the glow a real sunset throws along the
    // rooftops, and the seam the fogged city fades into.
    float horizonBand = exp( - abs( y ) * 9.0 );
    color = mix( color, horizonColor, horizonBand * hazeStrength );
    color += sunGlowColor * pow( sunAmount, 3.0 ) *
      exp( - abs( y ) * 6.0 ) * sunGlowStrength * 0.55;
    // Sun glow proper: a wide halo and a tight aureole.
    color += sunGlowColor * ( pow( sunAmount, 10.0 ) * 0.28 +
      pow( sunAmount, 90.0 ) * 0.7 +
      pow( sunAmount, 350.0 ) * 0.9 * detailStrength ) * sunGlowStrength;

    // The scrolling cloud layer: a plane projection of the noise
    // tile, two fields drifting against each other. Flattened and
    // hazed toward the horizon by the projection itself.
    float cloudAlpha = 0.0;
    if ( y > 0.012 ) {
      vec2 cloudUv = dir.xz / ( y + 0.24 );
      float broad = texture2D( cloudNoise,
        cloudUv * 0.32 + vec2( timeSeconds * 0.0022, timeSeconds * 0.0009 ) ).r;
      float detail = texture2D( cloudNoise,
        cloudUv * 0.85 - vec2( timeSeconds * 0.0016, timeSeconds * 0.0006 ) ).g;
      float field = broad * 0.62 + detail * 0.38;
      // Desktop detail layer: a third, finer octave from the
      // tile's blue channel, scrolling against both fields, so
      // cloud edges break into billows instead of blobs. Zero
      // on every lean tier — the shipped sky, byte for byte.
      if ( detailStrength > 0.5 ) {
        float fine = texture2D( cloudNoise,
          cloudUv * 2.1 + vec2( timeSeconds * 0.0028,
            -timeSeconds * 0.0011 ) ).b;
        field = field * 0.78 + fine * 0.22;
      }
      // Third gloss phase: a fourth, finest octave so cloud
      // edges keep breaking up at street zoom instead of
      // smoothing into cotton.
      if ( detailStrength > 1.2 ) {
        float finest = texture2D( cloudNoise,
          cloudUv * 4.6 - vec2( timeSeconds * 0.0036,
            timeSeconds * 0.0014 ) ).r;
        field = field * 0.86 + finest * 0.14;
      }
      // The fbm field clusters near 0.5, so coverage maps to a
      // threshold inside its real range, not 1-coverage.
      float threshold = 0.74 - cloudCoverage * 0.48;
      float density = smoothstep( threshold,
        threshold + mix( 0.22, 0.15, detailStrength ), field );
      float horizonFade = smoothstep( 0.012, 0.16, y );
      cloudAlpha = density * cloudOpacity * horizonFade;
      vec3 cloudColor = mix( cloudShadeColor, cloudLitColor,
        clamp( field * 0.85 + sunAmount * 0.3, 0.0, 1.0 ) );
      // Silver lining where thin cloud crosses the sun.
      cloudColor += sunGlowColor * pow( sunAmount, 6.0 ) *
        density * ( 1.0 - density ) * sunGlowStrength * 1.4;
      color = mix( color, cloudColor, cloudAlpha );
    }

    // The disc itself, dimmed by whatever cloud crosses it.
    float disc = smoothstep( 0.99955, 0.99985, sunAmount );
    color += sunColor * disc * sunDiscStrength * ( 1.0 - cloudAlpha * 0.88 ) * 2.4;

    // One least-significant bit of dither: gradients band in 8-bit
    // output, and banding read as pixels on the painted sky too.
    float dither = ( fract( 52.9829189 *
      fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) / 255.0;
    gl_FragColor = vec4( color + dither, 1.0 );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface SkyDome {
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  /** Cloud-noise tile bytes on the GPU, mipmaps included. */
  textureBytes: number;
  apply: (state: AtmosphereState) => void;
  setTime: (seconds: number) => void;
  /** Desktop detail layer sky: finer cloud octave, sharper
   * edges, tighter sun aureole. Off is the shipped sky. */
  setDetail: (on: boolean) => void;
  dispose: () => void;
}

export function createSkyDome(compact: boolean): SkyDome {
  const noiseSize = compact ? 128 : 256;
  const noise = cloudNoiseTexture(noiseSize);
  const uniforms: Record<string, THREE.IUniform> = {
    zenithColor: { value: new THREE.Color(0x142452) },
    upperColor: { value: new THREE.Color(0x33406e) },
    horizonColor: { value: new THREE.Color(0xc46a4e) },
    groundColor: { value: new THREE.Color(0x2a2530) },
    sunColor: { value: new THREE.Color(0xff8a4e) },
    sunGlowColor: { value: new THREE.Color(0xff8a4e) },
    cloudLitColor: { value: new THREE.Color(0xd98a72) },
    cloudShadeColor: { value: new THREE.Color(0x3a3558) },
    sunDirection: { value: new THREE.Vector3(-0.8, 0.02, 0.3).normalize() },
    cloudNoise: { value: noise },
    cloudCoverage: { value: 0.35 },
    cloudOpacity: { value: 0.8 },
    sunDiscStrength: { value: 1 },
    sunGlowStrength: { value: 1 },
    hazeStrength: { value: 0.42 },
    timeSeconds: { value: 0 },
    detailStrength: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1100, 40, 24), material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;

  const setColor = (name: string, hex: number) => {
    (uniforms[name]?.value as THREE.Color | undefined)?.setHex(hex);
  };
  return {
    mesh,
    textureBytes: Math.ceil(noiseSize * noiseSize * 4 * (4 / 3)),
    apply: (state) => {
      setColor("zenithColor", state.zenith);
      setColor("upperColor", state.upper);
      setColor("horizonColor", state.horizon);
      setColor("groundColor", state.groundBounce);
      setColor("sunColor", state.sunColor);
      setColor("sunGlowColor", state.sunGlowColor);
      setColor("cloudLitColor", state.cloudLit);
      setColor("cloudShadeColor", state.cloudShade);
      (uniforms.sunDirection?.value as THREE.Vector3 | undefined)
        ?.set(state.sunDirection[0], state.sunDirection[1], state.sunDirection[2]);
      if (uniforms.cloudCoverage) uniforms.cloudCoverage.value = state.cloudCoverage;
      if (uniforms.cloudOpacity) uniforms.cloudOpacity.value = state.cloudOpacity;
      if (uniforms.sunDiscStrength) uniforms.sunDiscStrength.value = state.sunDiscStrength;
      if (uniforms.sunGlowStrength) uniforms.sunGlowStrength.value = state.sunGlowStrength;
      if (uniforms.hazeStrength) uniforms.hazeStrength.value = state.hazeStrength;
    },
    setDetail: (on) => {
      if (uniforms.detailStrength) {
        uniforms.detailStrength.value = on ? 1.35 : 0;
      }
    },
    setTime: (seconds) => {
      if (uniforms.timeSeconds) {
        uniforms.timeSeconds.value = Number.isFinite(seconds) ? seconds % 3600 : 0;
      }
    },
    dispose: () => {
      mesh.geometry.dispose();
      material.dispose();
      noise.dispose();
    },
  };
}

// --- the reflection environment, rebuilt per bucket ----------------------------
//
// The equirect canvas is the current sky plus the city silhouette it
// stands over: towers around the horizon, lit windows after dark,
// street bounce below. Painted small (256×128 compact, 512×256
// desktop — the static canvas's exact sizes) and turned into a PMREM
// in the same render target every time, so every glossy material
// that already holds the texture sees the new sky with no material
// sweep and no second target alive. The generator is created and
// disposed per rebuild; its ping-pong target never stays resident.

const css = (hex: number, alpha = 1) => {
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  return `rgba(${r},${g},${b},${alpha})`;
};

function paintEnvironment(
  canvas: HTMLCanvasElement, state: AtmosphereState,
): void {
  const g = canvas.getContext("2d");
  if (!g) return;
  const w = canvas.width, h = canvas.height;
  const horizonY = h / 2;
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, css(state.zenith));
  sky.addColorStop(0.3, css(state.upper));
  sky.addColorStop(0.47, css(state.horizon));
  sky.addColorStop(0.52, css(state.groundBounce));
  sky.addColorStop(1, css(state.groundBounce));
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);

  // The sun, where the sky shader puts it: equirect u from
  // atan2(z, x), v from elevation. Wrapped so a sun on the seam
  // glints from both sides of it.
  const [sx, sy, sz] = state.sunDirection;
  const sunU = (Math.atan2(sz, sx) / (Math.PI * 2) + 0.5) * w;
  const sunV = (0.5 - Math.asin(Math.max(-1, Math.min(1, sy))) / Math.PI) * h;
  if (state.sunGlowStrength > 0.02) {
    for (const ox of [-w, 0, w]) {
      const glow = g.createRadialGradient(sunU + ox, sunV, 1, sunU + ox, sunV, h * 0.42);
      glow.addColorStop(0, css(state.sunGlowColor, 0.95 * state.sunGlowStrength));
      glow.addColorStop(0.18, css(state.sunGlowColor, 0.55 * state.sunGlowStrength));
      glow.addColorStop(1, css(state.sunGlowColor, 0));
      g.fillStyle = glow;
      g.fillRect(sunU + ox - h * 0.42, sunV - h * 0.42, h * 0.84, h * 0.84);
    }
  }

  // Cloud light: soft bands whose alpha follows coverage, so an
  // overcast reflection is a grey ceiling and a clear one is blue.
  let seed = 90210;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
  const bands = Math.round(10 + state.cloudCoverage * 46);
  for (let i = 0; i < bands; i++) {
    g.fillStyle = css(rand() < 0.6 ? state.cloudLit : state.cloudShade,
      0.08 + rand() * 0.2 * state.cloudOpacity);
    g.beginPath();
    g.ellipse(rand() * w, h * 0.06 + rand() * h * 0.36,
      w * (0.04 + rand() * 0.12), h * (0.012 + rand() * 0.03),
      0, 0, Math.PI * 2);
    g.fill();
  }

  // Towers around the horizon, far ones hazed into the fog colour,
  // near ones dark against it; windows light as the day leaves.
  const litAlpha = 0.12 + state.nightness * 0.55;
  for (const [tone, base, tall] of [
    [css(state.fogColor, 0.8), horizonY + h * 0.02, h * 0.2],
    [css(state.groundBounce, 0.96), horizonY + h * 0.05, h * 0.32],
  ] as [string, number, number][]) {
    let x = -w * 0.02;
    while (x < w * 1.02) {
      const tw = w * (0.025 + rand() * 0.07);
      const th = h * 0.05 + rand() * rand() * tall;
      g.fillStyle = tone;
      g.fillRect(x, base - th, tw, th + h * 0.1);
      g.fillStyle = css(0xffdcab, litAlpha);
      const windows = Math.floor((tw * th) / (w * h) * 900);
      for (let i = 0; i < windows; i++) {
        if (rand() < 0.55) {
          g.fillRect(x + 1 + rand() * Math.max(1, tw - 2),
            base - th + 2 + rand() * Math.max(1, th - 3), 1.4, 2);
        }
      }
      x += tw + 1 + rand() * w * 0.014;
    }
  }
  // Street bounce: shop glow and lamp pools below the horizon.
  for (let i = 0; i < 70; i++) {
    g.fillStyle = rand() < 0.6
      ? css(0xffce8c, (0.05 + state.nightness * 0.3) * (0.4 + rand() * 0.6))
      : css(0xaac8eb, 0.04 + rand() * 0.12);
    g.beginPath();
    g.ellipse(rand() * w, horizonY + h * 0.04 + rand() * h * 0.12,
      2 + rand() * w * 0.025, 1 + rand() * h * 0.014, 0, 0, Math.PI * 2);
    g.fill();
  }
}

export interface EnvironmentRebuilder {
  /** The PMREM texture every glossy material holds, or null where
   * the GPU refused it (the city simply keeps unreflected glass). */
  texture: () => THREE.Texture | null;
  /** Rebuild in place from the current sky. Returns build ms. */
  rebuild: (state: AtmosphereState) => number;
  /** GPU bytes of the PMREM target (half-float cube-UV). */
  textureBytes: number;
  dispose: () => void;
}

export function createEnvironmentRebuilder(
  renderer: THREE.WebGLRenderer, compact: boolean,
): EnvironmentRebuilder {
  const width = compact ? 256 : 512;
  const height = width / 2;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;
  let target: THREE.WebGLRenderTarget | null = null;
  // Cube-UV target three.js allocates for this input size:
  // 3·max(cube,112) × 4·cube half-float RGBA.
  const cube = width / 4;
  const textureBytes = 3 * Math.max(cube, 112) * 4 * cube * 8;
  return {
    texture: () => target?.texture ?? null,
    textureBytes,
    rebuild: (state) => {
      const t0 = performance.now();
      paintEnvironment(canvas, state);
      equirect.needsUpdate = true;
      const pmrem = new THREE.PMREMGenerator(renderer);
      try {
        target = pmrem.fromEquirectangular(equirect, target ?? undefined);
      } finally {
        pmrem.dispose();
      }
      return performance.now() - t0;
    },
    dispose: () => {
      target?.dispose();
      target = null;
      equirect.dispose();
    },
  };
}
