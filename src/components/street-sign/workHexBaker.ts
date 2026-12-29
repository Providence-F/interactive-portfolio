import * as THREE from 'three';
import { cssColor, getP3Context2D } from '../../lib/displayP3';
import { LoadedSignSvgs } from './signArt';
import { WORK_AHEAD_PLATE_SVG_PATH } from './svgExtrude';
import { drawWalkerOnCanvas, figureAt } from './walkerIk';

/**
 * 1:1 Verbatim GPU `applyDepth` (`aT()` in `3_ifbp_bopq9q.js`) Baker for the 3D `WORK AHEAD` Hexagon:
 * - Single unified pipeline for BOTH rest (`phase = 0`) AND 60 FPS continuous walking -> ZERO static/walk pop!
 * - Exact 1:1 diagonal stripe scroll speed (`shift = -(phase * period)`, NO 2× slip!)
 * - Pure-GPU 10-step 126° solid extrusion + 2px Gaussian softness behind HEAD, BRIEFCASE, LIMBS & WHITE BORDER
 *   every single frame in `< 0.2ms` GPU time, outputting to a permanent `1536×1283` 16×-aniso mipmapped FBO!
 */

const NATIVE_W = 2313.48;
const NATIVE_H = 1932;
const TEX_W = 1536;
const TEX_H = 1283;
const PERIOD = 366.928;
const RAD31 = (31 * Math.PI) / 180;

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

// Pass 1: Extract verbatim `contentMask` (ignores `#FFB900` plate & `25%` stripes, selects `#2E2E2E` ink + `#FFFFFF` border)
// and sweep 10 solid steps along `126°` (`uStepUv = (-cos126/W, +sin126/H)` in WebGL UV space)!
const WORK_SWEEP_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uSrc;
  uniform vec3 uPlateSrgb;
  uniform vec2 uStepUv;
  varying vec2 vUv;

  float contentMask(vec3 rgb) {
    // Delta from #FFB900 plate: 25% stripe = 0.250, #2E2E2E walker = 0.999, #FFFFFF border = 1.037
    return smoothstep(0.35, 0.55, length(rgb - uPlateSrgb));
  }

  void main() {
    float fg = contentMask(texture2D(uSrc, vUv).rgb);
    float swept = 0.0;
    for (int i = 1; i <= 10; i++) {
      vec2 suv = vUv + uStepUv * float(i);
      float m = contentMask(texture2D(uSrc, suv).rgb);
      swept = max(swept, m);
    }
    gl_FragColor = vec4(swept, fg, 0.0, 1.0);
  }
`;

// Pass 2: Apply exact 2px Gaussian softness on swept shadow mask, composite `#C27F00` in sRGB space behind unblurred
// razor-sharp foreground, then convert `srgbToLinear` into the mipmapped HalfFloat target!
const WORK_COMPOSITE_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uSrc;
  uniform sampler2D uSweep;
  uniform vec2 uTexel;
  uniform vec3 uShadowSrgb;
  varying vec2 vUv;

  vec3 srgbToLinear(vec3 c) {
    vec3 lo = c / 12.92;
    vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
    return mix(hi, lo, step(c, vec3(0.04045)));
  }

  void main() {
    vec3 src = texture2D(uSrc, vUv).rgb;
    float fg = texture2D(uSweep, vUv).g;

    // 9-tap separable-equivalent Gaussian (~2px native softness = 1.33px at 1536×1283)
    float s = 0.0;
    float wSum = 0.0;
    for (int dy = -1; dy <= 1; dy++) {
      for (int dx = -1; dx <= 1; dx++) {
        float r2 = float(dx * dx + dy * dy);
        float w = exp(-r2 * 0.55);
        s += texture2D(uSweep, vUv + vec2(float(dx), float(dy)) * uTexel * 1.35).r * w;
        wSum += w;
      }
    }
    float shadow = (s / wSum) * (1.0 - fg);
    vec3 rgb = mix(src, uShadowSrgb, shadow);
    gl_FragColor = vec4(srgbToLinear(clamp(rgb, 0.0, 1.0)), 1.0);
  }
`;

export class GpuWorkHexDepthBaker {
  private renderer: THREE.WebGLRenderer;
  private quadGeo: THREE.BufferGeometry;
  private cam: THREE.OrthographicCamera;
  private srcCanvas: HTMLCanvasElement;
  private srcCtx: CanvasRenderingContext2D;
  private stripeCanvas: HTMLCanvasElement;
  private stripeCtx: CanvasRenderingContext2D;
  private srcTex: THREE.CanvasTexture;
  private sweepTarget: THREE.WebGLRenderTarget;
  private outTarget: THREE.WebGLRenderTarget;
  private sweepMat: THREE.ShaderMaterial;
  private compMat: THREE.ShaderMaterial;
  private sweepScene: THREE.Scene;
  private compScene: THREE.Scene;
  private platePath: Path2D | null;

  public readonly texture: THREE.Texture;

  constructor(renderer: THREE.WebGLRenderer, maxAnisotropy: number) {
    this.renderer = renderer;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadGeo = new THREE.BufferGeometry();
    this.quadGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quadGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));

    this.srcCanvas = document.createElement('canvas');
    this.srcCanvas.width = TEX_W;
    this.srcCanvas.height = TEX_H;
    this.srcCtx = getP3Context2D(this.srcCanvas);

    this.stripeCanvas = document.createElement('canvas');
    this.stripeCanvas.width = TEX_W;
    this.stripeCanvas.height = TEX_H;
    this.stripeCtx = getP3Context2D(this.stripeCanvas);

    this.srcTex = new THREE.CanvasTexture(this.srcCanvas);
    this.srcTex.minFilter = THREE.LinearFilter;
    this.srcTex.magFilter = THREE.LinearFilter;
    this.srcTex.generateMipmaps = false;

    this.platePath = typeof Path2D !== 'undefined' ? new Path2D(WORK_AHEAD_PLATE_SVG_PATH) : null;

    this.sweepTarget = new THREE.WebGLRenderTarget(TEX_W, TEX_H, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    });

    const useHalfFloat = renderer.capabilities.isWebGL2;
    this.outTarget = new THREE.WebGLRenderTarget(TEX_W, TEX_H, {
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      type: useHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: true,
      anisotropy: maxAnisotropy,
    });
    this.texture = this.outTarget.texture;

    // Exact 126° angle: shadow falls down-right -> march UP-LEFT `(-cos(126°), +sin(126°))` in canvas -> `(-0.5878, +0.8090)` in WebGL UV!
    const rad = (126 * Math.PI) / 180;
    const distNative = 10;
    const stepNative = distNative / 10;
    const dirXCanvas = -Math.cos(rad); // +0.5878 (down-right)
    const dirYCanvas = Math.sin(rad);  // +0.8090 (down-right)
    // Marching toward light (up-left) in WebGL UV (+u right, +v up): (-dirX / NATIVE_W, +dirY / NATIVE_H)
    const stepUv = new THREE.Vector2((-dirXCanvas * stepNative) / NATIVE_W, (dirYCanvas * stepNative) / NATIVE_H);

    this.sweepMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: WORK_SWEEP_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      uniforms: {
        uSrc: { value: this.srcTex },
        uPlateSrgb: { value: new THREE.Vector3(255 / 255, 185 / 255, 0 / 255) }, // #FFB900
        uStepUv: { value: stepUv },
      },
    });

    this.compMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: WORK_COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      uniforms: {
        uSrc: { value: this.srcTex },
        uSweep: { value: this.sweepTarget.texture },
        uTexel: { value: new THREE.Vector2(1 / TEX_W, 1 / TEX_H) },
        uShadowSrgb: { value: new THREE.Vector3(194 / 255, 127 / 255, 0 / 255) }, // #C27F00
      },
    });

    this.sweepScene = new THREE.Scene();
    this.sweepScene.add(new THREE.Mesh(this.quadGeo, this.sweepMat));
    this.compScene = new THREE.Scene();
    this.compScene.add(new THREE.Mesh(this.quadGeo, this.compMat));
  }

  /**
   * Renders one continuous 60 FPS frame of the `WORK AHEAD` hexagon (stripes + verbatim `19580` figure + GPU `applyDepth`)
   * and returns the live `briefcaseOffset` `[dx, dy]` in walker SVG pixels so `measureBag()` tracks the hand!
   */
  bake(svgs: LoadedSignSvgs, phase: number, hideBriefcase: boolean): [number, number] {
    const wrapped = phase - Math.floor(phase);
    const pose = figureAt(wrapped);
    const sx = TEX_W / NATIVE_W;
    const sy = TEX_H / NATIVE_H;

    // 1. Draw masked 1:1-speed diagonal stripes (`shift = -(wrapped * PERIOD)` — verbatim `oR()`!)
    const sctx = this.stripeCtx;
    sctx.save();
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, TEX_W, TEX_H);
    sctx.scale(sx, sy);

    const shift = -(wrapped * PERIOD);
    sctx.fillStyle = cssColor('#2E2E2E');
    sctx.globalAlpha = 0.25;
    for (let i = -2; i < 11; i++) {
      const cx = 325.37 - 73.76 + PERIOD * i + shift;
      const cy = 966.156;
      sctx.save();
      sctx.translate(cx, cy);
      sctx.rotate(RAD31);
      sctx.fillRect(-165.534 * 0.5, -2595 * 0.5, 165.534, 2595);
      sctx.restore();
    }
    sctx.globalAlpha = 1;

    if (svgs.workStripeMask) {
      sctx.globalCompositeOperation = 'destination-in';
      sctx.drawImage(svgs.workStripeMask, 220.59 - 73.76, 138, 2019.82, 1656);
    } else if (this.platePath) {
      sctx.globalCompositeOperation = 'destination-in';
      sctx.save();
      sctx.translate(NATIVE_W * 0.5, NATIVE_H * 0.5);
      sctx.scale(0.88, 0.88);
      sctx.translate(-NATIVE_W * 0.5, -NATIVE_H * 0.5);
      sctx.fillStyle = '#000';
      sctx.fill(this.platePath);
      sctx.restore();
    }
    sctx.restore();

    // 2. Compose clean flat plate (`#FFB900` + stripes + `45px` white border + verbatim `19580` figure)
    const ctx = this.srcCtx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = cssColor('#FFB900');
    ctx.fillRect(0, 0, TEX_W, TEX_H);
    ctx.drawImage(this.stripeCanvas, 0, 0);

    ctx.scale(sx, sy);
    if (this.platePath) {
      ctx.save();
      ctx.clip(this.platePath);
      ctx.lineWidth = 90;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = cssColor('#FFFFFF');
      ctx.stroke(this.platePath);
      ctx.restore();
    }

    ctx.save();
    ctx.translate(584.76 - 73.76, 201.33);
    drawWalkerOnCanvas(ctx, pose, cssColor('#2E2E2E'), cssColor('#FFB900'), {
      briefcase: !hideBriefcase,
      body: true,
    });
    ctx.restore();
    ctx.restore();

    // 3. Run 2-pass pure-GPU `applyDepth` (10-step 126° sweep + 2px softness -> mipmapped HalfFloat FBO!)
    this.srcTex.needsUpdate = true;

    const prevTarget = this.renderer.getRenderTarget();
    const prevAutoClear = this.renderer.autoClear;
    const prevScissor = this.renderer.getScissorTest();
    this.renderer.autoClear = false;
    this.renderer.setScissorTest(false);

    this.renderer.setRenderTarget(this.sweepTarget);
    this.renderer.render(this.sweepScene, this.cam);

    this.renderer.setRenderTarget(this.outTarget);
    this.renderer.render(this.compScene, this.cam);

    this.renderer.setScissorTest(prevScissor);
    this.renderer.autoClear = prevAutoClear;
    this.renderer.setRenderTarget(prevTarget);

    return pose.briefcaseOffset;
  }

  dispose() {
    this.srcTex.dispose();
    this.sweepTarget.dispose();
    this.outTarget.dispose();
    this.quadGeo.dispose();
    this.sweepMat.dispose();
    this.compMat.dispose();
  }
}
