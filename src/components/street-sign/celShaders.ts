import * as THREE from 'three';

/**
 * 1:1 Source-Level Shaders extracted verbatim from teki.gg (`3_ifbp_bopq9q.js` & `19dsl7yknr63m.js`):
 * 1. Exact Spotlight (`rF`/`rB`): azimuth -14.8°, elevation 54.7°, angle 14.5°, stretch 0.95, softness 0.41, distance 13.5, aim 2.96
 * 2. Exact 4-Tone Studio Cel Shader (`rD`/`rz`/`rO`) with:
 *    - Real Cast Sign Shadows (`CASTER_COUNT`: `uCasterAtlas` silhouette ray-plane intersection, `#bcbcbc`, reach 1.6)
 *    - Real Collar Contact Shadows (`RING_COUNT`: `uRings`, `#d6d6d6`, depth 0.48, reach [0.2, 0.025], softness 0.6)
 *    - `USE_FACE` crisp flat front sign artwork (`vFacing > 0.99`)
 *    - Smooth architectural `uDesat` spotlight desaturation & `uReveal` intro wipe
 * 3. Exact BackSide Outline Shader (`rU`/`rI`/`rj`): `#bcbcbc`, thickness `0.008`, `uUniformDepth`, stencil-aware collars
 * 4. Exact GPU 38×38 LED Dot-Matrix + Convex Glass Dome Refraction Shader (`lampDots` + `it`):
 *    - 38×38 rounded-square LED cells (`gap: 0.16, roundness: 0.71, unlit: 0.05`) + violet LED bloom
 *    - Convex spherical lens chromatic refraction (`BENDING = 1.2, uSpread = 0.06`), rim tint (`RIM = 0.86`), crisp specular glint
 */

const AZ = THREE.MathUtils.degToRad(-14.8);
const EL = THREE.MathUtils.degToRad(54.7);

export const STUDIO_LIGHT_DIR = new THREE.Vector3(
  Math.cos(EL) * Math.sin(AZ),
  Math.sin(EL),
  Math.cos(EL) * Math.cos(AZ)
).normalize();

// Exact spotlight basis (`resolveSettings` in `19dsl7yknr63m.js`)
const spotNeg = STUDIO_LIGHT_DIR.clone().negate();
const spotRight = new THREE.Vector3().crossVectors(spotNeg, new THREE.Vector3(0, 1, 0)).normalize();
const spotUp = new THREE.Vector3().crossVectors(spotRight, spotNeg).normalize();
const coneTan = Math.tan(THREE.MathUtils.degToRad(14.5));
const stretchSqrt = Math.sqrt(0.95);

export const SPOTLIGHT_UNIFORMS = {
  direction: STUDIO_LIGHT_DIR.clone(),
  position: STUDIO_LIGHT_DIR.clone().multiplyScalar(13.5).add(new THREE.Vector3(0, 2.96, 0)),
  right: spotRight,
  up: spotUp,
  size: new THREE.Vector2(coneTan * stretchSqrt, coneTan / stretchSqrt),
  softness: 0.41,
};

export interface SharedIntroWindowUniforms {
  uUseWindows: { value: number };
  uWindows: { value: THREE.Vector4[] };
  uDpr: { value: number };
  uViewportH: { value: number };
}

export function createSharedIntroWindowUniforms(): SharedIntroWindowUniforms {
  return {
    uUseWindows: { value: 0 },
    uWindows: {
      value: [
        new THREE.Vector4(0, 0, 0, 0),
        new THREE.Vector4(0, 0, 0, 0),
        new THREE.Vector4(0, 0, 0, 0),
        new THREE.Vector4(0, 0, 0, 0),
      ],
    },
    uDpr: { value: 1 },
    uViewportH: { value: 900 },
  };
}

const WINDOW_TEST_GLSL = /* glsl */ `
  uniform float uUseWindows;
  uniform vec4 uWindows[4];
  uniform float uDpr;
  uniform float uViewportH;

  bool insideAnyIntroWindow() {
    vec2 px = vec2(gl_FragCoord.x / max(uDpr, 0.5), uViewportH - gl_FragCoord.y / max(uDpr, 0.5));
    for (int i = 0; i < 4; i++) {
      vec4 b = uWindows[i];
      if (b.z > b.x + 1.0 && b.w > b.y + 1.0) {
        if (px.x >= b.x && px.x <= b.z && px.y >= b.y && px.y <= b.w) {
          return true;
        }
      }
    }
    return false;
  }
`;

export function createIntroWireMaterial(sharedWindows: SharedIntroWindowUniforms, color = '#0d99ff') {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: 1 },
      uUseWindows: sharedWindows.uUseWindows,
      uWindows: sharedWindows.uWindows,
      uDpr: sharedWindows.uDpr,
      uViewportH: sharedWindows.uViewportH,
    },
    vertexShader: /* glsl */ `
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      ${WINDOW_TEST_GLSL}
      void main() {
        if (uOpacity <= 0.01) discard;
        if (uUseWindows > 0.5 && insideAnyIntroWindow()) discard;
        gl_FragColor = vec4(uColor, uOpacity);
        #include <colorspace_fragment>
      }
    `,
  });
}

export interface CelMaterialOptions {
  map?: THREE.Texture | null;
  color?: string;
  /** Exact 4-tone cel ramp; defaults to teki.gg's bright architectural white palette */
  tones?: [string, string, string, string];
  /** If true, front face (normal.z > 0.99) renders pure crisp map without cel bands (matches USE_FACE) */
  flatFace?: boolean;
  /** Number of sign shadow casters received by this material (0 = none) */
  casterCount?: number;
  casterAtlas?: THREE.Texture | null;
  casterMatrices?: THREE.Matrix4[];
  casterBounds?: THREE.Vector4[];
  casterRects?: THREE.Vector4[];
  /** Pole collar contact shadow rings ([centerYInLocal, halfHeight]) */
  rings?: THREE.Vector2[];
  /** Stencil write/avoid for pole vs collar clean outlines */
  stencilMark?: number;
  avoidStencil?: number;
  /** Shared intro marquee window uniforms for real-time inside-box solid reveal */
  introWindows?: SharedIntroWindowUniforms;
}

const LIGHT_RAY_GLSL = /* glsl */ `
  uniform vec3 uLightDirection;
  uniform float uSpotOn;
  uniform vec3 uSpotPosition;
  uniform vec3 uSpotRight;
  uniform vec3 uSpotUp;
  uniform vec2 uSpotSize;
  uniform float uSpotSoftness;

  vec3 lightRay(vec3 worldPosition, out float inCone) {
    inCone = 1.0;
    if (uSpotOn < 0.5) return uLightDirection * 1000.0;

    vec3 ray = uSpotPosition - worldPosition;
    vec3 toLight = normalize(ray);
    float along = dot(toLight, uLightDirection);
    vec2 across = vec2(dot(toLight, uSpotRight), dot(toLight, uSpotUp)) / max(along, 1e-4);
    float reach = length(across / uSpotSize);
    inCone = along > 0.0 ? 1.0 - smoothstep(1.0 - max(uSpotSoftness, 1e-3), 1.0, reach) : 0.0;
    return ray;
  }
`;

export function createCelMaterial(opts: CelMaterialOptions) {
  const casterCount = opts.casterCount ?? 0;
  const ringCount = opts.rings?.length ?? 0;
  const hasMap = Boolean(opts.map);
  const flatFace = Boolean(opts.flatFace && hasMap);

  const defines: Record<string, string | number> = {
    TONE_COUNT: 4,
  };
  if (hasMap) defines.USE_MAP = 1;
  if (flatFace) defines.USE_FLAT_FACE = 1;
  if (casterCount > 0) defines.CASTER_COUNT = casterCount;
  if (ringCount > 0) defines.RING_COUNT = ringCount;

  const vert = /* glsl */ `
    varying vec2 vUv;
    varying vec3 vWorldNormal;
    varying vec3 vWorldPosition;
    varying float vFacing;
    #ifdef RING_COUNT
      varying float vHeight;
    #endif

    void main() {
      vUv = uv;
      vWorldNormal = normalize(mat3(modelMatrix) * normal);
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPosition = wp.xyz;
      vFacing = normal.z;
      #ifdef RING_COUNT
        vHeight = position.y;
      #endif
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const frag = /* glsl */ `
    ${LIGHT_RAY_GLSL}
    ${WINDOW_TEST_GLSL}

    uniform vec3 uColors[4];
    uniform float uThresholds[4];
    uniform float uSoftness;
    uniform vec3 uBaseColor;
    uniform float uDesat;
    uniform float uReveal;
    uniform float uFlash;
    uniform float uFlashTime;

    #ifdef USE_MAP
      uniform sampler2D uMap;
    #endif

    varying vec2 vUv;
    varying vec3 vWorldNormal;
    varying vec3 vWorldPosition;
    varying float vFacing;

    #ifdef CASTER_COUNT
      uniform sampler2D uCasterAtlas;
      uniform mat4 uCasterWorldToLocal[CASTER_COUNT];
      uniform vec4 uCasterBounds[CASTER_COUNT];
      uniform vec4 uCasterAtlasRect[CASTER_COUNT];
      uniform vec3 uShadowColor;
      uniform float uShadowDepth;
      uniform float uShadowSoftness;
      uniform float uShadowReach;

      float blocked(vec3 ray) {
        float coverage = 0.0;
        for (int i = 0; i < CASTER_COUNT; i++) {
          vec4 bounds = uCasterBounds[i];
          if (bounds.x <= 0.0001) continue;
          vec3 origin = (uCasterWorldToLocal[i] * vec4(vWorldPosition, 1.0)).xyz;
          vec3 direction = mat3(uCasterWorldToLocal[i]) * ray;
          if (abs(direction.z) < 1e-6) continue;

          float t = (bounds.z - origin.z) / direction.z;
          if (t <= 0.0005 || t >= 1.0) continue;

          vec2 hit = (origin.xy + direction.xy * t) / bounds.xy + 0.5;
          if (any(lessThan(hit, vec2(0.0))) || any(greaterThan(hit, vec2(1.0)))) continue;

          float dist = t * length(ray);
          float blur = log2(max(1.0, uShadowSoftness * dist * bounds.w));
          float fade = 1.0 - smoothstep(uShadowReach * 0.6, uShadowReach, dist);

          vec4 rect = uCasterAtlasRect[i];
          vec2 atlasUv = rect.xy + vec2(hit.x, hit.y) * rect.zw;
          coverage = max(coverage, textureLod(uCasterAtlas, atlasUv, blur).r * fade);
        }
        return coverage;
      }
    #endif

    #ifdef RING_COUNT
      uniform vec2 uRings[RING_COUNT];
      uniform vec3 uContactColor;
      uniform float uContactDepth;
      uniform vec2 uContactReach;
      uniform float uContactSoftness;
      varying float vHeight;

      float contact() {
        float shade = 0.0;
        for (int i = 0; i < RING_COUNT; i++) {
          float offset = vHeight - uRings[i].x;
          float reach = offset > 0.0 ? uContactReach.y : uContactReach.x;
          float along = (abs(offset) - uRings[i].y) / max(reach, 1e-4);
          float edge = max(fwidth(along), 0.002);
          float band = 1.0 - smoothstep(1.0 - uContactSoftness - edge, 1.0 + edge, along);
          shade = max(shade, band * step(0.0, along) * step(1e-4, reach));
        }
        return shade;
      }
    #endif

    vec3 applyDesat(vec3 col) {
      if (uDesat <= 0.001) return col;
      // Exact teki.gg Display P3 luminance + 0.25 lightness lift (uc in 3_ifbp_bopq9q.js)
      float gray = dot(col, vec3(0.2290, 0.6917, 0.0793));
      gray = mix(gray, 1.0, 0.25);
      return mix(col, vec3(gray), uDesat);
    }

    void main() {
      if (uUseWindows > 0.5) {
        if (!insideAnyIntroWindow()) discard;
      } else if (uReveal < 0.999) {
        float diag = vUv.x * 0.56 + (1.0 - vUv.y) * 0.44;
        if (diag > uReveal) discard;
      }

      #ifdef USE_MAP
        // Verbatim rz (3_ifbp_bopq9q.js @ 83396): ONLY front cap (vFacing > 0.5) samples uMap; back cap renders clean cel white!
        vec4 tex = vFacing > 0.5 ? texture2D(uMap, vUv) : vec4(uBaseColor, 1.0);
        if (tex.a < 0.05) discard;
      #else
        vec4 tex = vec4(uBaseColor, 1.0);
      #endif

      #ifdef USE_FLAT_FACE
        if (vFacing > 0.99) {
          vec3 flatCol = tex.rgb;
          if (uFlash > 0.001) {
            float stripe = 1.0 - smoothstep(0.0, 0.28, abs(vUv.x + 0.32 * (1.0 - vUv.y) - 0.15 - uFlashTime * 1.9));
            flatCol = mix(flatCol, vec3(1.0), uFlash * (0.2 + 0.55 * stripe));
          }
          gl_FragColor = vec4(applyDesat(flatCol), tex.a);
          #include <colorspace_fragment>
          return;
        }
      #endif

      float inCone;
      vec3 ray = lightRay(vWorldPosition, inCone);
      float light = mix(-1.0, dot(normalize(vWorldNormal), normalize(ray)), inCone);
      float edge = max(fwidth(light), uSoftness);

      vec3 shadeCol = uColors[0];
      for (int i = 1; i < 4; i++) {
        shadeCol = mix(shadeCol, uColors[i], smoothstep(uThresholds[i] - edge, uThresholds[i] + edge, light));
      }

      vec3 color = tex.rgb * shadeCol;

      #ifdef CASTER_COUNT
        float coverage = blocked(ray);
        float shadowEdge = uShadowSoftness > 0.0 ? 0.5 : max(fwidth(coverage), 1e-3);
        float shadow = smoothstep(0.5 - shadowEdge, 0.5 + shadowEdge, coverage);
        color = mix(color, uShadowColor, shadow * uShadowDepth);
      #endif

      #ifdef RING_COUNT
        color = mix(color, uContactColor, contact() * uContactDepth);
      #endif

      if (uFlash > 0.001) {
        float stripe = 1.0 - smoothstep(0.0, 0.28, abs(vUv.x + 0.32 * (1.0 - vUv.y) - 0.15 - uFlashTime * 1.9));
        color = mix(color, vec3(1.0), uFlash * (0.2 + 0.55 * stripe));
      }

      gl_FragColor = vec4(applyDesat(color), tex.a);
      #include <colorspace_fragment>
    }
  `;

  const tones = opts.tones ?? ['#ffffff', '#f4f1f3', '#ffffff', '#ffffff'];
  const uniforms: Record<string, THREE.IUniform> = {
    uLightDirection: { value: SPOTLIGHT_UNIFORMS.direction.clone() },
    uSpotOn: { value: 1.0 },
    uSpotPosition: { value: SPOTLIGHT_UNIFORMS.position.clone() },
    uSpotRight: { value: SPOTLIGHT_UNIFORMS.right.clone() },
    uSpotUp: { value: SPOTLIGHT_UNIFORMS.up.clone() },
    uSpotSize: { value: SPOTLIGHT_UNIFORMS.size.clone() },
    uSpotSoftness: { value: SPOTLIGHT_UNIFORMS.softness },
    uColors: { value: tones.map((c) => new THREE.Color(c)) },
    uThresholds: { value: [-1.0, 0.33, 0.52, 1.015] },
    uSoftness: { value: 0.0 },
    uBaseColor: { value: new THREE.Color(opts.color ?? '#ffffff') },
    uDesat: { value: 0 },
    uReveal: { value: 1 },
    uFlash: { value: 0 },
    uFlashTime: { value: 0 },
    uUseWindows: opts.introWindows ? opts.introWindows.uUseWindows : { value: 0 },
    uWindows: opts.introWindows
      ? opts.introWindows.uWindows
      : {
          value: [
            new THREE.Vector4(0, 0, 0, 0),
            new THREE.Vector4(0, 0, 0, 0),
            new THREE.Vector4(0, 0, 0, 0),
            new THREE.Vector4(0, 0, 0, 0),
          ],
        },
    uDpr: opts.introWindows ? opts.introWindows.uDpr : { value: 1 },
    uViewportH: opts.introWindows ? opts.introWindows.uViewportH : { value: 900 },
  };

  if (hasMap) {
    uniforms.uMap = { value: opts.map };
  }

  if (casterCount > 0) {
    uniforms.uCasterAtlas = { value: opts.casterAtlas ?? null };
    uniforms.uCasterWorldToLocal = {
      value: opts.casterMatrices ?? Array.from({ length: casterCount }, () => new THREE.Matrix4()),
    };
    uniforms.uCasterBounds = {
      value: opts.casterBounds ?? Array.from({ length: casterCount }, () => new THREE.Vector4(0, 0, 0, 1)),
    };
    uniforms.uCasterAtlasRect = {
      value: opts.casterRects ?? Array.from({ length: casterCount }, () => new THREE.Vector4(0, 0, 1, 1)),
    };
    uniforms.uShadowColor = { value: new THREE.Color('#bcbcbc') };
    uniforms.uShadowDepth = { value: 1.0 };
    uniforms.uShadowSoftness = { value: 0.0 };
    uniforms.uShadowReach = { value: 1.6 };
  }

  if (ringCount > 0) {
    uniforms.uRings = { value: opts.rings };
    uniforms.uContactColor = { value: new THREE.Color('#d6d6d6') };
    uniforms.uContactDepth = { value: 0.48 };
    uniforms.uContactReach = { value: new THREE.Vector2(0.2, 0.025) };
    uniforms.uContactSoftness = { value: 0.6 };
  }

  const mat = new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    defines,
    uniforms,
    transparent: false,
  });

  if (opts.stencilMark !== undefined) {
    mat.stencilWrite = true;
    mat.stencilRef = opts.stencilMark;
    mat.stencilFunc = THREE.AlwaysStencilFunc;
    mat.stencilZPass = THREE.ReplaceStencilOp;
    mat.stencilZFail = THREE.ReplaceStencilOp;
  } else if (opts.avoidStencil !== undefined) {
    mat.stencilWrite = true;
    mat.stencilRef = opts.avoidStencil;
    mat.stencilFunc = THREE.NotEqualStencilFunc;
  }

  return mat;
}

const OUTLINE_VERT = /* glsl */ `
  uniform float uThickness;
  uniform float uUniformDepth;

  #ifdef USE_OFFSETS
    attribute vec3 outlineOffset;
  #endif

  void main() {
    #ifdef USE_OFFSETS
      vec3 direction = outlineOffset;
    #else
      vec3 direction = normal;
    #endif

    float width = uThickness;
    if (uUniformDepth > 0.0) {
      width *= -(modelViewMatrix * vec4(position, 1.0)).z / uUniformDepth;
    }
    width /= max(length(modelMatrix[0].xyz), 0.0001);
    vec3 inflated = position + direction * width;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(inflated, 1.0);
  }
`;

const OUTLINE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uDesat;
  ${WINDOW_TEST_GLSL}

  void main() {
    if (uUseWindows > 0.5) {
      if (!insideAnyIntroWindow()) discard;
    } else if (uOpacity <= 0.01) {
      discard;
    }
    vec3 col = uColor;
    if (uDesat > 0.001) {
      float gray = dot(col, vec3(0.2290, 0.6917, 0.0793));
      gray = mix(gray, 1.0, 0.25);
      col = mix(col, vec3(gray), uDesat);
    }
    gl_FragColor = vec4(col, uUseWindows > 0.5 ? 1.0 : uOpacity);
    #include <colorspace_fragment>
  }
`;

export function createOutlineMaterial(
  thickness = 0.008,
  color = '#bcbcbc',
  uniformDepth = 273.32,
  avoidStencil?: number,
  introWindows?: SharedIntroWindowUniforms,
  useOffsets = false
) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: OUTLINE_VERT,
    fragmentShader: OUTLINE_FRAG,
    defines: useOffsets ? { USE_OFFSETS: '' } : {},
    side: THREE.BackSide,
    transparent: false,
    depthWrite: true,
    uniforms: {
      uThickness: { value: thickness },
      uUniformDepth: { value: uniformDepth },
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: 1 },
      uDesat: { value: 0 },
      uUseWindows: introWindows ? introWindows.uUseWindows : { value: 0 },
      uWindows: introWindows
        ? introWindows.uWindows
        : {
            value: [
              new THREE.Vector4(0, 0, 0, 0),
              new THREE.Vector4(0, 0, 0, 0),
              new THREE.Vector4(0, 0, 0, 0),
              new THREE.Vector4(0, 0, 0, 0),
            ],
          },
      uDpr: introWindows ? introWindows.uDpr : { value: 1 },
      uViewportH: introWindows ? introWindows.uViewportH : { value: 900 },
    },
  });
  if (avoidStencil !== undefined) {
    mat.stencilWrite = true;
    mat.stencilRef = avoidStencil;
    mat.stencilFunc = THREE.NotEqualStencilFunc;
  }
  return mat;
}

/**
 * 1:1 Verbatim Port of `teki.gg` Convex Spherical Glass Dome Refraction Shader (`ie`/`it` in `3_ifbp_bopq9q.js`):
 * - Samples the pre-baked Display-P3 glowing 38×38 LED `uFaceMap` (`bakeGlowingLedLamp`, `shadowBlur = 1.8 * cell`)
 * - Pure optical chromatic refraction (`BENDING = 1.2, uSpread = 0.06`), rim tint (`RIM = 0.86`),
 *   exact spherical-cap `uGlintNormal` (`glint: 10°, opacity: 0.23`), and spotlight desaturation!
 */
const LED_GLASS_VERT = /* glsl */ `
  uniform vec3 uLocalCamera;

  varying vec3 vPosition;
  varying vec3 vNormal;
  varying vec3 vFromCamera;

  void main() {
    vPosition = position;
    vNormal = normal;
    vFromCamera = position - uLocalCamera;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LED_GLASS_FRAG = /* glsl */ `
  ${WINDOW_TEST_GLSL}
  uniform sampler2D uFaceMap;
  uniform float uRadius;
  uniform float uSpread;
  uniform vec3 uTint;
  uniform vec3 uDarkColor;
  uniform float uOpacity;
  uniform vec3 uGlintNormal;
  uniform float uGlintSize;
  uniform float uGlintOpacity;
  uniform float uPower;
  uniform float uDarkLevel;
  uniform float uDesat;

  varying vec3 vPosition;
  varying vec3 vNormal;
  varying vec3 vFromCamera;

  const float BENDING = 1.2;
  const float RIM = 0.86;

  vec2 seen(vec3 ray, vec3 normal, float bending) {
    vec3 bent = refract(ray, normal, 1.0 / bending);
    if (bent.z > -1e-4) bent = ray;
    vec2 hit = vPosition.xy - bent.xy * (vPosition.z / bent.z);
    return hit / (2.0 * uRadius) + 0.5;
  }

  void main() {
    if (uUseWindows > 0.5 && !insideAnyIntroWindow()) discard;
    vec3 normal = normalize(vNormal);
    vec3 ray = normalize(vFromCamera);

    vec3 color = vec3(
      texture2D(uFaceMap, seen(ray, normal, BENDING - uSpread)).r,
      texture2D(uFaceMap, seen(ray, normal, BENDING)).g,
      texture2D(uFaceMap, seen(ray, normal, BENDING + uSpread)).b
    );

    color = mix(mix(uDarkColor, color, uDarkLevel), color, uPower);

    float fromCentre = length(vPosition.xy) / uRadius;
    float rimEdge = max(fwidth(fromCentre), 1e-4);
    float rim = smoothstep(RIM - rimEdge, RIM + rimEdge, fromCentre);
    color = mix(color, uTint, mix(uOpacity, min(1.0, uOpacity * 2.5), rim));

    float facing = dot(normal, uGlintNormal);
    float glintEdge = max(fwidth(facing), 1e-4);
    float glint = smoothstep(uGlintSize - glintEdge, uGlintSize + glintEdge, facing);
    color = mix(color, vec3(1.0), glint * uGlintOpacity);

    if (uDesat > 0.001) {
      float gray = dot(color, vec3(0.2290, 0.6917, 0.0793));
      gray = mix(gray, 1.0, 0.25);
      color = mix(color, vec3(gray), uDesat);
    }

    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

const _invLensMat = new THREE.Matrix4();

export function createLedGlassMaterial(
  faceMapTex: THREE.Texture,
  radius: number,
  glintNormal: THREE.Vector3,
  introWindows?: SharedIntroWindowUniforms
) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: LED_GLASS_VERT,
    fragmentShader: LED_GLASS_FRAG,
    uniforms: {
      uLocalCamera: { value: new THREE.Vector3(0, 0, 10) },
      uFaceMap: { value: faceMapTex },
      uRadius: { value: radius },
      uSpread: { value: 0.06 },
      uTint: { value: new THREE.Color('#904cfb') },
      uDarkColor: { value: new THREE.Color('#0c0614') },
      uOpacity: { value: 0.025 },
      uGlintNormal: { value: glintNormal.clone().normalize() },
      uGlintSize: { value: Math.cos(THREE.MathUtils.degToRad(10)) },
      uGlintOpacity: { value: 0.23 },
      uPower: { value: 1.0 },
      uDarkLevel: { value: 0.05 },
      uDesat: { value: 0.0 },
      uUseWindows: introWindows ? introWindows.uUseWindows : { value: 0 },
      uWindows: introWindows
        ? introWindows.uWindows
        : {
            value: [
              new THREE.Vector4(0, 0, 0, 0),
              new THREE.Vector4(0, 0, 0, 0),
              new THREE.Vector4(0, 0, 0, 0),
              new THREE.Vector4(0, 0, 0, 0),
            ],
          },
      uDpr: introWindows ? introWindows.uDpr : { value: 1 },
      uViewportH: introWindows ? introWindows.uViewportH : { value: 900 },
    },
  });
  mat.onBeforeRender = (_renderer, _scene, camera, _geo, object) => {
    _invLensMat.copy(object.matrixWorld).invert();
    mat.uniforms.uLocalCamera.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(_invLensMat);
    mat.uniformsNeedUpdate = true;
  };
  return mat;
}

/**
 * Verbatim Sticker Wind-Flutter + Peel + Warm Paper Underside (`hb` in `3_ifbp_bopq9q.js`)
 * - Wind config: `{ strength: 19, speed: 2.15, gust: 0.6 }`
 * - Warm paper underside `BACK = vec3(0.969, 0.961, 0.949)` + soft peel shadow + architectural desaturation!
 */
const STICKER_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const STICKER_FRAG = /* glsl */ `
  ${WINDOW_TEST_GLSL}
  #define PI 3.14159265
  #define LIFT_SCALE 0.58
  #define RECEIVER_REACH 1.6
  #define ROLL_STEPS 12
  #define LIGHT_ELEVATION 0.87
  #define AMBIENT 0.62
  #define CREASE 0.09
  #define FOLD_WAVES 14.0
  #define CURL_GIVE 0.6
  #define BACK vec3(0.969, 0.961, 0.949)

  uniform sampler2D uMap;
  uniform sampler2D uPaper;
  uniform float uDesat;
  uniform float uOpacity;
  uniform vec2 uSize;
  uniform vec2 uDirection;
  uniform float uFold;
  uniform float uLift;
  uniform float uCurl;
  uniform float uSpan;
  uniform float uPhase;
  uniform float uTime;
  uniform float uStrength;
  uniform float uSpeed;
  uniform float uGust;
  uniform vec3 uShadowColor;
  uniform float uShadowOpacity;
  uniform vec2 uLight;
  uniform float uTexels;
  uniform float uShadowDistance;
  uniform float uShadowBlur;
  uniform float uPeelBlur;
  uniform float uLinearBlend;

  varying vec2 vUv;

  float past;
  float sharpest;

  vec2 laidAt(float along) {
    return vUv + uDirection * (along - past) / uSize;
  }

  float samplePaperA(vec2 uv) {
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
    return textureLod(uPaper, uv, sharpest).a;
  }

  vec2 windNow() {
    float time = uTime * uSpeed + uPhase;
    float gust = mix(1.0, 0.5 + 0.5 * sin(time * 0.37) * sin(time * 0.23 + 1.3), uGust);
    float alongFold = dot((vUv - 0.5) * uSize, vec2(-uDirection.y, uDirection.x));
    float swell = 0.5 - 0.5 * cos(time * 1.7 - alongFold * FOLD_WAVES * 0.5);
    float tremble = 0.88 + 0.12 * sin(time * 4.3 + alongFold * FOLD_WAVES);
    float push = radians(uStrength) * gust * swell * tremble;
    return vec2(clamp(uLift - push, 0.0, PI), 1.0 + CURL_GIVE * push);
  }

  struct Layer { float along; float height; float turn; float there; };

  void layersAt(float at, float lift, float radius, out Layer rising, out Layer falling, out Layer onwards) {
    float rolled = radius * lift;
    rising = Layer(0.0, 0.0, 0.0, 0.0);
    falling = Layer(0.0, 0.0, 0.0, 0.0);
    onwards = Layer(0.0, 0.0, 0.0, 0.0);
    if (at >= 0.0 && at <= radius) {
      float angle = asin(clamp(at / radius, 0.0, 1.0));
      if (radius * angle <= rolled) {
        rising = Layer(radius * angle, radius * (1.0 - cos(angle)), angle, 1.0);
      }
      float back = PI - angle;
      if (radius * back <= rolled) {
        falling = Layer(radius * back, radius * (1.0 - cos(back)), back, 1.0);
      }
    }
    float across = cos(lift);
    if (abs(across) > 1e-3) {
      float along = rolled + (at - radius * sin(lift)) / across;
      if (along >= rolled && along <= uSpan) {
        onwards = Layer(along, radius * (1.0 - across) + (along - rolled) * sin(lift), lift, 1.0);
      }
    }
  }

  vec4 shadeLayer(Layer layer, float rolled) {
    if (layer.there <= 0.0 || layer.along > uSpan) return vec4(0.0);
    vec2 srcUv = laidAt(layer.along);
    float paper = samplePaperA(srcUv);
    if (paper <= 0.0) return vec4(0.0);

    float turn = layer.turn;
    bool face = turn < PI * 0.5;
    vec3 normal = face
      ? vec3(-uDirection * sin(turn), cos(turn))
      : vec3(uDirection * sin(turn), -cos(turn));
    vec3 light = normalize(vec3(uLight * cos(LIGHT_ELEVATION), sin(LIGHT_ELEVATION)));
    float lit = clamp(AMBIENT + max(dot(normal, light), 0.0) * (1.0 - AMBIENT) / sin(LIGHT_ELEVATION), 0.0, 1.2);
    float highlight = pow(max(dot(normal, normalize(light + vec3(0.0, 0.0, 1.0))), 0.0), 40.0);

    if (face) {
      vec3 printCol = textureLod(uMap, srcUv, sharpest).rgb;
      return vec4(printCol * mix(1.0, lit, 0.8) + highlight * 0.05, paper);
    }
    float rim = pow(1.0 - normal.z, 3.0);
    float sheen = layer.along <= rolled ? pow(sin(turn), 1.7) * 0.05 : 0.0;
    vec3 back = BACK * mix(0.76, 1.0, clamp(lit, 0.0, 1.0)) + highlight * 0.12 + rim * 0.06 + sheen;
    return vec4(min(back, vec3(1.0)), paper);
  }

  vec4 overCol(vec4 top, vec4 under) {
    float alpha = top.a + under.a * (1.0 - top.a);
    if (alpha <= 0.0) return vec4(0.0);
    return vec4((top.rgb * top.a + under.rgb * under.a * (1.0 - top.a)) / alpha, alpha);
  }

  float softPaper(vec2 at, float softness) {
    vec2 blur = vec2(softness) / uSize;
    vec2 wide = blur * 1.85;
    float alpha = samplePaperA(at) * 0.16;
    alpha += samplePaperA(at + vec2(blur.x, 0.0)) * 0.1;
    alpha += samplePaperA(at - vec2(blur.x, 0.0)) * 0.1;
    alpha += samplePaperA(at + vec2(0.0, blur.y)) * 0.1;
    alpha += samplePaperA(at - vec2(0.0, blur.y)) * 0.1;
    alpha += samplePaperA(at + blur) * 0.075;
    alpha += samplePaperA(at - blur) * 0.075;
    alpha += samplePaperA(at + vec2(blur.x, -blur.y)) * 0.075;
    alpha += samplePaperA(at + vec2(-blur.x, blur.y)) * 0.075;
    alpha += samplePaperA(at + vec2(wide.x, 0.0)) * 0.0375;
    alpha += samplePaperA(at - vec2(wide.x, 0.0)) * 0.0375;
    alpha += samplePaperA(at + vec2(0.0, wide.y)) * 0.0375;
    alpha += samplePaperA(at - vec2(0.0, wide.y)) * 0.0375;
    return alpha;
  }

  float castFrom(float along, float height) {
    vec2 away = -uLight;
    vec2 side = vec2(-uDirection.y, uDirection.x);
    float reach = uShadowDistance + height * LIFT_SCALE;
    return softPaper(laidAt(along) - side * dot(away, side) * reach / uSize, uPeelBlur);
  }

  vec2 shadowAt(float lift, float radius) {
    vec2 away = -uLight;
    float towards = dot(away, uDirection);
    vec2 stuckAt = vUv - away * uShadowDistance / uSize;
    float stuckPast = past - towards * uShadowDistance;
    float stuck = uSpan > 0.0 && stuckPast > 0.0 ? 0.0 : softPaper(stuckAt, uShadowBlur);
    if (uSpan <= 0.0) return vec2(stuck, 0.0);

    float turned = 0.0;
    float rolled = radius * lift;
    float rate = cos(lift) + towards * LIFT_SCALE * sin(lift);
    if (abs(rate) > 1e-4) {
      float standing = radius * (1.0 - cos(lift));
      float start = radius * sin(lift) + towards * (uShadowDistance + LIFT_SCALE * standing);
      float along = rolled + (past - start) / rate;
      if (along >= rolled) {
        turned = max(turned, castFrom(along, standing + (along - rolled) * sin(lift)));
      }
    }
    float before = towards * uShadowDistance - past;
    for (int index = 1; index <= ROLL_STEPS; index++) {
      float angle = lift * float(index) / float(ROLL_STEPS);
      float height = radius * (1.0 - cos(angle));
      float here = radius * sin(angle) + towards * (uShadowDistance + LIFT_SCALE * height) - past;
      if ((before <= 0.0) != (here <= 0.0)) {
        float previous = lift * float(index - 1) / float(ROLL_STEPS);
        float crossing = mix(previous, angle, before / (before - here));
        turned = max(turned, castFrom(radius * crossing, radius * (1.0 - cos(crossing))));
      }
      before = here;
    }
    return vec2(max(stuck, turned), turned);
  }

  void main() {
    if (uUseWindows > 0.5 && !insideAnyIntroWindow()) discard;
    vec4 art = (vUv.x >= 0.0 && vUv.x <= 1.0 && vUv.y >= 0.0 && vUv.y <= 1.0)
      ? texture2D(uMap, vUv)
      : vec4(0.0);
    vec2 texel = vUv * uTexels * uSize;
    sharpest = max(0.0, log2(max(length(dFdx(texel)), length(dFdy(texel)))));
    past = uSpan > 0.0 ? dot((vUv - 0.5) * uSize, uDirection) - uFold : -1.0;
    vec2 wind = uSpan > 0.0 && uStrength > 0.0 ? windNow() : vec2(clamp(uLift, 0.0, PI), 1.0);
    float lift = wind.x;
    float resting = max(uCurl, 1e-4);
    float radius = resting * wind.y;

    if (past > 0.0) art = vec4(0.0);

    if (uSpan > 0.0) {
      vec2 shadow = shadowAt(clamp(uLift, 0.0, PI), resting);
      art = overCol(art, vec4(uShadowColor, uShadowOpacity * shadow.x));

      float nearFold = 1.0 - smoothstep(0.0, resting * RECEIVER_REACH, -past);
      if (past <= 0.0) {
        art = overCol(vec4(uShadowColor, uShadowOpacity * shadow.y * nearFold * art.a), art);
        art.rgb *= 1.0 - CREASE * (1.0 - smoothstep(0.0, resting * 0.35, -past));
      }

      float rolled = radius * lift;
      Layer rising;
      Layer falling;
      Layer onwards;
      layersAt(past, lift, radius, rising, falling, onwards);
      art = overCol(shadeLayer(rising, rolled), art);
      if (falling.height <= onwards.height) {
        art = overCol(shadeLayer(falling, rolled), art);
        art = overCol(shadeLayer(onwards, rolled), art);
      } else {
        art = overCol(shadeLayer(onwards, rolled), art);
        art = overCol(shadeLayer(falling, rolled), art);
      }
    } else if (uShadowOpacity > 0.0 && art.a < 0.999) {
      vec2 shadow = shadowAt(clamp(uLift, 0.0, PI), resting);
      art = overCol(art, vec4(uShadowColor, uShadowOpacity * shadow.x));
    }

    if (art.a < 0.004) discard;
    if (uLinearBlend > 0.5) art.a = 1.0 - pow(1.0 - art.a, 2.2);

    vec3 col = art.rgb;
    if (uDesat > 0.001) {
      float gray = dot(col, vec3(0.2290, 0.6917, 0.0793));
      // Scale lightness lift by alpha so semi-transparent peel shadows never turn into grey fog!
      gray = mix(gray, 1.0, 0.25 * art.a);
      col = mix(col, vec3(gray), uDesat);
    }
    gl_FragColor = vec4(col, art.a * (uUseWindows > 0.5 ? 1.0 : uOpacity));
    #include <colorspace_fragment>
  }
`;

export interface StickerPeelConfig {
  amount: number;
  direction: number; // degrees
  lift: number;      // degrees
  curl: number;
}

export interface StickerPeelPhysical {
  width: number;
  height: number;
  pixels: number;
  minProj: number;
  maxProj: number;
  rotationDeg: number;
}

export function createStickerMaterial(
  map: THREE.Texture,
  peel?: StickerPeelConfig,
  phase = 0,
  sharedTimeUniform?: { value: number },
  introWindows?: SharedIntroWindowUniforms,
  phys?: StickerPeelPhysical,
  paperMap?: THREE.Texture | null
) {
  const dirRad = THREE.MathUtils.degToRad(peel?.direction ?? 45);
  const amount = peel?.amount ?? 0;
  const w = phys?.width ?? 0.4;
  const h = phys?.height ?? 0.4;
  const minP = phys?.minProj ?? -Math.max(w, h) * 0.5;
  const maxP = phys?.maxProj ?? Math.max(w, h) * 0.5;
  const fold = amount > 0 ? maxP - amount * (maxP - minP) : maxP + 1;
  const span = amount > 0 ? maxP - fold : 0;
  const curl = (peel?.curl ?? 0.12) * Math.max(w, h);
  const lightAngle = THREE.MathUtils.degToRad(148 - (phys?.rotationDeg ?? 0));
  const UPP = 0.0008;

  const mat = new THREE.ShaderMaterial({
    vertexShader: STICKER_VERT,
    fragmentShader: STICKER_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    uniforms: {
      uMap: { value: map },
      uPaper: { value: paperMap ?? map },
      uDesat: { value: 0 },
      uOpacity: { value: 1 },
      uSize: { value: new THREE.Vector2(w, h) },
      uDirection: { value: new THREE.Vector2(Math.cos(dirRad), Math.sin(dirRad)) },
      uFold: { value: fold },
      uLift: { value: THREE.MathUtils.degToRad(peel?.lift ?? 40) },
      uCurl: { value: curl },
      uSpan: { value: span },
      uPhase: { value: phase },
      uTime: sharedTimeUniform ?? { value: 0 },
      uStrength: { value: 19.0 },
      uSpeed: { value: 2.15 },
      uGust: { value: 0.6 },
      uShadowColor: { value: new THREE.Color('#000000') },
      uShadowOpacity: { value: 0.18 },
      uLight: { value: new THREE.Vector2(Math.cos(lightAngle), Math.sin(lightAngle)) },
      uTexels: { value: (phys?.pixels ?? 512) / Math.max(w, 1e-4) },
      uShadowDistance: { value: 12 * UPP },
      uShadowBlur: { value: 3 * UPP },
      uPeelBlur: { value: 3 * UPP },
      uLinearBlend: { value: 0 },
      uUseWindows: introWindows ? introWindows.uUseWindows : { value: 0 },
      uWindows: introWindows
        ? introWindows.uWindows
        : {
            value: [
              new THREE.Vector4(0, 0, 0, 0),
              new THREE.Vector4(0, 0, 0, 0),
              new THREE.Vector4(0, 0, 0, 0),
              new THREE.Vector4(0, 0, 0, 0),
            ],
          },
      uDpr: introWindows ? introWindows.uDpr : { value: 1 },
      uViewportH: introWindows ? introWindows.uViewportH : { value: 900 },
    },
  });
  mat.onBeforeRender = (renderer) => {
    const rt = renderer.getRenderTarget();
    mat.uniforms.uLinearBlend.value =
      rt &&
      !(rt as unknown as { isXRRenderTarget?: boolean }).isXRRenderTarget &&
      THREE.ColorManagement.getTransfer(rt.texture.colorSpace) === THREE.SRGBTransfer
        ? 1
        : 0;
  };
  return mat;
}

export function createDesatBasicMaterial(
  color = '#bcbcbc',
  introWindows?: SharedIntroWindowUniforms
) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uDesat: { value: 0 },
      uUseWindows: introWindows ? introWindows.uUseWindows : { value: 0 },
      uWindows: introWindows
        ? introWindows.uWindows
        : {
            value: [
              new THREE.Vector4(0, 0, 0, 0),
              new THREE.Vector4(0, 0, 0, 0),
              new THREE.Vector4(0, 0, 0, 0),
              new THREE.Vector4(0, 0, 0, 0),
            ],
          },
      uDpr: introWindows ? introWindows.uDpr : { value: 1 },
      uViewportH: introWindows ? introWindows.uViewportH : { value: 900 },
    },
    vertexShader: /* glsl */ `
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uDesat;
      ${WINDOW_TEST_GLSL}
      void main() {
        if (uUseWindows > 0.5 && !insideAnyIntroWindow()) discard;
        vec3 col = uColor;
        if (uDesat > 0.001) {
          float g = dot(col, vec3(0.2290, 0.6917, 0.0793));
          g = mix(g, 1.0, 0.25);
          col = mix(col, vec3(g), uDesat);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

export function createFlatOverlayMaterial(
  map: THREE.Texture,
  introWindows?: SharedIntroWindowUniforms
) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    uniforms: {
      uMap: { value: map },
      uDesat: { value: 0 },
      uUseWindows: introWindows ? introWindows.uUseWindows : { value: 0 },
      uWindows: introWindows
        ? introWindows.uWindows
        : {
            value: [
              new THREE.Vector4(0, 0, 0, 0),
              new THREE.Vector4(0, 0, 0, 0),
              new THREE.Vector4(0, 0, 0, 0),
              new THREE.Vector4(0, 0, 0, 0),
            ],
          },
      uDpr: introWindows ? introWindows.uDpr : { value: 1 },
      uViewportH: introWindows ? introWindows.uViewportH : { value: 900 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uDesat;
      varying vec2 vUv;
      ${WINDOW_TEST_GLSL}
      void main() {
        if (uUseWindows > 0.5 && !insideAnyIntroWindow()) discard;
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.01) discard;
        vec3 col = tex.rgb;
        if (uDesat > 0.001) {
          float g = dot(col, vec3(0.2290, 0.6917, 0.0793));
          g = mix(g, 1.0, 0.25);
          col = mix(col, vec3(g), uDesat);
        }
        gl_FragColor = vec4(col, tex.a);
        #include <colorspace_fragment>
      }
    `,
  });
}

export function addOutlinedMesh(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material | THREE.Material[],
  outlineMat: THREE.ShaderMaterial,
  position?: [number, number, number],
  rotation?: [number, number, number],
  outlineGeo?: THREE.BufferGeometry,
  renderOrder = 0
) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = renderOrder;
  if (position) mesh.position.set(...position);
  if (rotation) mesh.rotation.set(...rotation);
  parent.add(mesh);

  const outline = new THREE.Mesh(outlineGeo ?? geometry, outlineMat);
  if (position) outline.position.set(...position);
  if (rotation) outline.rotation.set(...rotation);
  parent.add(outline);

  return { mesh, outline };
}
