import * as THREE from 'three';

/**
 * 1:1 Verbatim GPU Port of `teki.gg` LED Lamp Pipeline (`3_ifbp_bopq9q.js` `lampCells` -> `lampDots` -> `blur` -> `lampComposite`):
 * - ZERO `getImageData()` CPU readbacks (eliminates 30/sec GPU->CPU pipeline stalls!)
 * - ZERO Canvas2D `shadowBlur` CPU Gaussian passes
 * - Exact 38×38 circular rounded-square LED matrix (`gap: 0.16, roundness: 0.71, glow: 1.0, glowSize: 1.8`)
 * - Clock mask rendered at native 736×736 (`cell = 19.37px`) and sampled directly on GPU so EVERY digit
 *   `0-9` and `:` matches `teki.gg`'s exact LED bulb layout with zero DirectWrite/Skia stem clogging!
 */

const RESOLUTION = 38;
const GAP = 0.16;
const ROUNDNESS = 0.71;
const GLOW_SIZE = 1.8;
const OUT_SIZE = 256;
const BLUR_SIZE = 128;

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Verbatim `lampCells` (`3_ifbp_bopq9q.js @ 137769`) — area-averages monochrome mask pixels per 38×38 cell directly on GPU!
const LAMP_CELLS_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uIcon;
  uniform vec2 uIconSize;
  uniform float uCell;
  uniform float uRadius;
  uniform float uDotSize;

  void main() {
    float col = floor(gl_FragCoord.x);
    float row = floor(gl_FragCoord.y);
    vec2 center = (vec2(col, row) + 0.5) * uCell;
    vec2 centre = vec2(uRadius);
    if (length(center - centre) > uRadius - uDotSize * 0.5) {
      gl_FragColor = vec4(0.0);
      return;
    }

    int x0 = max(0, int(ceil(col * uCell - 0.5)) - 1);
    int x1 = min(int(uIconSize.x) - 1, int(floor((col + 1.0) * uCell - 0.5 - 1e-5)) + 1);
    int y0 = max(0, int(ceil(row * uCell - 0.5)) - 1);
    int y1 = min(int(uIconSize.y) - 1, int(floor((row + 1.0) * uCell - 0.5 - 1e-5)) + 1);

    float sum = 0.0;
    float sampled = 0.0;
    // Max cell size is 736/38 = 19.37px -> at most 22 iterations per axis (fixed compile-time cap for WebGL1/2 compatibility)
    for (int dy = 0; dy < 24; dy++) {
      int py = y0 + dy;
      if (py > y1) break;
      float cr = floor((float(py) + 0.5) / uCell);
      if (abs(cr - row) > 0.25) continue;
      float v = (float(py) + 0.5) / uIconSize.y;
      for (int dx = 0; dx < 24; dx++) {
        int px = x0 + dx;
        if (px > x1) break;
        float cc = floor((float(px) + 0.5) / uCell);
        if (abs(cc - col) > 0.25) continue;
        float u = (float(px) + 0.5) / uIconSize.x;
        sampled += 1.0;
        sum += texture2D(uIcon, vec2(u, v)).r;
      }
    }

    float cov = sampled > 0.0 ? (sum / sampled) : 0.0;
    float lit = cov >= 0.5 ? 1.0 : 0.0;
    gl_FragColor = vec4(lit, lit, lit, 1.0);
  }
`;

// Verbatim `lampDots` (`3_ifbp_bopq9q.js @ 139736`) — exact antialiased `sdRoundBox` lit LED dots
const LAMP_DOTS_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uGrid;
  uniform float uCount;
  uniform float uCell;
  uniform float uDotSize;
  uniform float uCorner;

  float sdRoundBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }

  void main() {
    vec2 px = gl_FragCoord.xy;
    float col = floor(px.x / uCell);
    float row = floor(px.y / uCell);
    if (col < 0.0 || col >= uCount || row < 0.0 || row >= uCount) {
      gl_FragColor = vec4(0.0);
      return;
    }
    vec2 gridUv = (vec2(col, row) + 0.5) / uCount;
    if (texture2D(uGrid, gridUv).r < 0.5) {
      gl_FragColor = vec4(0.0);
      return;
    }
    vec2 center = (vec2(col, row) + 0.5) * uCell;
    float d = sdRoundBox(px - center, vec2(uDotSize * 0.5), uCorner);
    float a = clamp(0.5 - d, 0.0, 1.0);
    gl_FragColor = vec4(a, a, a, 1.0);
  }
`;

// Separable 17-tap Gaussian glow pass on 128×128 half-res target (`sigma = GLOW_SIZE * cell_half * 0.5`)
const LAMP_BLUR_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uSrc;
  uniform vec2 uDir;
  uniform float uSigma;
  varying vec2 vUv;

  void main() {
    float inv2s2 = 0.5 / max(uSigma * uSigma, 1e-4);
    float sum = texture2D(uSrc, vUv).r;
    float wSum = 1.0;
    for (int i = 1; i <= 10; i++) {
      float fi = float(i);
      float w = exp(-(fi * fi) * inv2s2);
      vec2 off = uDir * fi;
      sum += (texture2D(uSrc, vUv + off).r + texture2D(uSrc, vUv - off).r) * w;
      wSum += 2.0 * w;
    }
    float v = sum / wSum;
    gl_FragColor = vec4(v, v, v, 1.0);
  }
`;

// Verbatim `lampComposite` (`3_ifbp_bopq9q.js @ 140723`):
// Mixes unlit + glow + lit dots in sRGB space (exact Canvas2D / teki.gg parity, ZERO linear-space halo bloat!),
// then applies verbatim `srgbToLinear` (`iK`) into the HalfFloat linear FBO!
const LAMP_COMPOSITE_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uDots;
  uniform sampler2D uGlow;
  uniform vec3 uBulbSrgb;
  uniform vec3 uUnlitSrgb;
  uniform vec3 uLightSrgb;
  uniform float uGlowOpacity;
  uniform float uCount;
  uniform float uCell;
  uniform float uRadius;
  uniform float uDotSize;
  uniform float uCorner;
  varying vec2 vUv;

  float sdRoundBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }

  vec3 srgbToLinear(vec3 c) {
    vec3 lo = c / 12.92;
    vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
    return mix(hi, lo, step(c, vec3(0.04045)));
  }

  void main() {
    vec2 px = gl_FragCoord.xy;
    float col = floor(px.x / uCell);
    float row = floor(px.y / uCell);
    vec2 center = (vec2(col, row) + 0.5) * uCell;
    float inCircle = step(length(center - vec2(uRadius)), uRadius - uDotSize * 0.5);
    float unlitA = inCircle * clamp(0.5 - sdRoundBox(px - center, vec2(uDotSize * 0.5), uCorner), 0.0, 1.0);

    vec3 rgb = mix(uBulbSrgb, uUnlitSrgb, unlitA);
    if (uGlowOpacity > 0.0) {
      float g = texture2D(uGlow, vUv).r * uGlowOpacity;
      rgb = mix(rgb, uLightSrgb, g);
    }
    float d = texture2D(uDots, vUv).r;
    rgb = mix(rgb, uLightSrgb, d);
    gl_FragColor = vec4(srgbToLinear(clamp(rgb, 0.0, 1.0)), 1.0);
  }
`;

export interface GpuLampHandle {
  maskCanvas: HTMLCanvasElement;
  maskCtx: CanvasRenderingContext2D;
  maskTex: THREE.CanvasTexture;
  faceTarget: THREE.WebGLRenderTarget;
  texture: THREE.Texture;
}

export class GpuLedLampBaker {
  private renderer: THREE.WebGLRenderer;
  private quadGeo: THREE.BufferGeometry;
  private cam: THREE.OrthographicCamera;
  private gridTarget: THREE.WebGLRenderTarget;
  private dotsTarget: THREE.WebGLRenderTarget;
  private blurHTarget: THREE.WebGLRenderTarget;
  private blurVTarget: THREE.WebGLRenderTarget;
  private cellsMat: THREE.ShaderMaterial;
  private dotsMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private compMat: THREE.ShaderMaterial;
  private cellsScene: THREE.Scene;
  private dotsScene: THREE.Scene;
  private blurScene: THREE.Scene;
  private compScene: THREE.Scene;
  private handles: GpuLampHandle[] = [];

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadGeo = new THREE.BufferGeometry();
    this.quadGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quadGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));

    this.gridTarget = new THREE.WebGLRenderTarget(RESOLUTION, RESOLUTION, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    });
    this.dotsTarget = new THREE.WebGLRenderTarget(OUT_SIZE, OUT_SIZE, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    });
    this.blurHTarget = new THREE.WebGLRenderTarget(BLUR_SIZE, BLUR_SIZE, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    });
    this.blurVTarget = new THREE.WebGLRenderTarget(BLUR_SIZE, BLUR_SIZE, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    });

    const outCell = OUT_SIZE / RESOLUTION;
    const outDot = outCell * (1 - GAP);
    const outCorner = outDot * 0.5 * ROUNDNESS;
    const blurSigmaHalf = GLOW_SIZE * outCell * 0.5 * (BLUR_SIZE / OUT_SIZE);

    this.cellsMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: LAMP_CELLS_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      uniforms: {
        uIcon: { value: null },
        uIconSize: { value: new THREE.Vector2(190, 190) },
        uCell: { value: 190 / RESOLUTION },
        uRadius: { value: 95 },
        uDotSize: { value: (190 / RESOLUTION) * (1 - GAP) },
      },
    });
    this.dotsMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: LAMP_DOTS_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      uniforms: {
        uGrid: { value: this.gridTarget.texture },
        uCount: { value: RESOLUTION },
        uCell: { value: outCell },
        uDotSize: { value: outDot },
        uCorner: { value: outCorner },
      },
    });
    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: LAMP_BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      uniforms: {
        uSrc: { value: this.dotsTarget.texture },
        uDir: { value: new THREE.Vector2(1 / BLUR_SIZE, 0) },
        uSigma: { value: blurSigmaHalf },
      },
    });
    this.compMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: LAMP_COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      uniforms: {
        uDots: { value: this.dotsTarget.texture },
        uGlow: { value: this.blurVTarget.texture },
        // Verbatim sRGB channels (`#0c0614`, `#181220`, `#f4edff`, `glow: 1.0`) matching `3_ifbp_bopq9q.js` `lampComposite`!
        uBulbSrgb: { value: new THREE.Vector3(12 / 255, 6 / 255, 20 / 255) },
        uUnlitSrgb: { value: new THREE.Vector3(24 / 255, 18 / 255, 32 / 255) },
        uLightSrgb: { value: new THREE.Vector3(244 / 255, 237 / 255, 255 / 255) },
        uGlowOpacity: { value: 1.0 },
        uCount: { value: RESOLUTION },
        uCell: { value: outCell },
        uRadius: { value: OUT_SIZE * 0.5 },
        uDotSize: { value: outDot },
        uCorner: { value: outCorner },
      },
    });

    this.cellsScene = new THREE.Scene();
    this.cellsScene.add(new THREE.Mesh(this.quadGeo, this.cellsMat));
    this.dotsScene = new THREE.Scene();
    this.dotsScene.add(new THREE.Mesh(this.quadGeo, this.dotsMat));
    this.blurScene = new THREE.Scene();
    this.blurScene.add(new THREE.Mesh(this.quadGeo, this.blurMat));
    this.compScene = new THREE.Scene();
    this.compScene.add(new THREE.Mesh(this.quadGeo, this.compMat));
  }

  createLamp(maskW: number, maskH: number): GpuLampHandle {
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = maskW;
    maskCanvas.height = maskH;
    const maskCtx = maskCanvas.getContext('2d')!;
    const maskTex = new THREE.CanvasTexture(maskCanvas);
    maskTex.minFilter = THREE.NearestFilter;
    maskTex.magFilter = THREE.NearestFilter;
    maskTex.generateMipmaps = false;

    const useHalfFloat = this.renderer.capabilities.isWebGL2;
    const faceTarget = new THREE.WebGLRenderTarget(OUT_SIZE, OUT_SIZE, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: useHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    });
    const handle: GpuLampHandle = {
      maskCanvas,
      maskCtx,
      maskTex,
      faceTarget,
      texture: faceTarget.texture,
    };
    this.handles.push(handle);
    return handle;
  }

  bake(handle: GpuLampHandle) {
    handle.maskTex.needsUpdate = true;

    const mw = handle.maskCanvas.width;
    const mh = handle.maskCanvas.height;
    const cell = mw / RESOLUTION;
    this.cellsMat.uniforms.uIcon.value = handle.maskTex;
    this.cellsMat.uniforms.uIconSize.value.set(mw, mh);
    this.cellsMat.uniforms.uCell.value = cell;
    this.cellsMat.uniforms.uRadius.value = mw * 0.5;
    this.cellsMat.uniforms.uDotSize.value = cell * (1 - GAP);

    const prevTarget = this.renderer.getRenderTarget();
    const prevAutoClear = this.renderer.autoClear;
    this.renderer.autoClear = false;

    // 1. Monochrome mask -> 38×38 binary LED grid (pure GPU, ZERO getImageData!)
    this.renderer.setRenderTarget(this.gridTarget);
    this.renderer.render(this.cellsScene, this.cam);

    // 2. 38×38 grid -> 256×256 antialiased rounded-square LED dots
    this.renderer.setRenderTarget(this.dotsTarget);
    this.renderer.render(this.dotsScene, this.cam);

    // 3. 256×256 dots -> 128×128 separable Gaussian H + V glow
    this.blurMat.uniforms.uSrc.value = this.dotsTarget.texture;
    this.blurMat.uniforms.uDir.value.set(1 / BLUR_SIZE, 0);
    this.renderer.setRenderTarget(this.blurHTarget);
    this.renderer.render(this.blurScene, this.cam);

    this.blurMat.uniforms.uSrc.value = this.blurHTarget.texture;
    this.blurMat.uniforms.uDir.value.set(0, 1 / BLUR_SIZE);
    this.renderer.setRenderTarget(this.blurVTarget);
    this.renderer.render(this.blurScene, this.cam);

    // 4. Composite bulb + unlit + glow + lit dots into per-lamp HalfFloat faceTarget
    this.renderer.setRenderTarget(handle.faceTarget);
    this.renderer.render(this.compScene, this.cam);

    this.renderer.autoClear = prevAutoClear;
    this.renderer.setRenderTarget(prevTarget);
  }

  dispose() {
    for (const h of this.handles) {
      h.maskTex.dispose();
      h.faceTarget.dispose();
    }
    this.handles.length = 0;
    this.gridTarget.dispose();
    this.dotsTarget.dispose();
    this.blurHTarget.dispose();
    this.blurVTarget.dispose();
    this.quadGeo.dispose();
    this.cellsMat.dispose();
    this.dotsMat.dispose();
    this.blurMat.dispose();
    this.compMat.dispose();
  }
}
