import React, { useEffect, useRef } from 'react';
import { ProjectCardType, ProjectGroup } from '../../config/portfolio';
import { pubUrl } from '../../lib/assetUrl';
import { generateSquirclePath } from '../../lib/lisseSquircle';
import { drawProjectCardTexture, isAnimatedCard } from './projectCardCanvas';

interface SingleCylinderGalleryProps {
  projects: ProjectGroup[];
  open: boolean;
  scrollContainerRef: React.RefObject<HTMLDivElement>;
  sectionMapRef: React.MutableRefObject<Record<string, HTMLElement | null>>;
  header: React.ReactNode;
}

function cubicBezier(p1x: number, p1y: number, p2x: number, p2y: number, t: number) {
  const x = Math.max(0, Math.min(1, t));
  let u = x;
  for (let i = 0; i < 6; i++) {
    const xu = 3 * (1 - u) * (1 - u) * u * p1x + 3 * (1 - u) * u * u * p2x + u * u * u;
    const dxu = 3 * (1 - u) * (1 - u) * p1x + 6 * (1 - u) * u * (p2x - p1x) + 3 * u * u * (1 - p2x);
    if (Math.abs(dxu) < 1e-5) break;
    u = Math.max(0, Math.min(1, u - (xu - x) / dxu));
  }
  return 3 * (1 - u) * (1 - u) * u * p1y + 3 * (1 - u) * u * u * p2y + u * u * u;
}

const MAX_THETA = 0.94 * Math.acos(Math.min(1, Math.max(-1, 0.5965909090909091)));
const SIN_MAX_THETA = Math.sin(MAX_THETA);
const COS_MAX_THETA = Math.cos(MAX_THETA);

const VERT_SRC = /* glsl */ `
  attribute vec2 aUv;
  uniform vec4 uCard;
  uniform vec4 uViewport;
  uniform vec3 uCyl;
  varying vec2 vUv;
  varying vec2 vMediaUv;

  const float MAX_THETA = ${MAX_THETA.toFixed(8)};
  const float SIN_MAX_THETA = ${SIN_MAX_THETA.toFixed(8)};
  const float COS_MAX_THETA = ${COS_MAX_THETA.toFixed(8)};

  void main() {
    vUv = aUv;
    float cardW = uCard.y;
    float cardH = uCard.z;
    float pad = uCard.w;
    float fullW = cardW + 2.0 * pad;
    float fullH = cardH + 2.0 * pad;

    vMediaUv = (aUv * vec2(fullW, fullH) - pad) / vec2(cardW, cardH);

    float s = uCard.x + (aUv.x - 0.5) * fullW;
    float flatY = (0.5 - aUv.y) * fullH;

    float R = uCyl.x;
    float D = uCyl.y;
    float zoom = uCyl.z;

    float theta = s / R;
    float absTheta = abs(theta);
    float signTheta = theta < 0.0 ? -1.0 : 1.0;

    float cx;
    float cz;
    if (absTheta <= MAX_THETA) {
      cx = R * sin(theta);
      cz = R * (cos(theta) - 1.0);
    } else {
      float over = absTheta - MAX_THETA;
      cx = signTheta * (R * SIN_MAX_THETA + over * R * COS_MAX_THETA);
      cz = R * (COS_MAX_THETA - 1.0) - over * R * SIN_MAX_THETA;
    }

    float depth = max(D - cz, 1.0);
    float persp = (zoom * D) / depth;

    float screenX = uViewport.z + cx * persp;
    float viewY = (flatY + uViewport.w) * persp;

    vec2 ndc = vec2(
      screenX / (uViewport.x * 0.5) - 1.0,
      viewY / (uViewport.y * 0.5)
    );
    gl_Position = vec4(ndc, 0.0, 1.0);
  }
`;

const FRAG_SRC = /* glsl */ `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif

  uniform sampler2D uMap;
  uniform sampler2D uMask;
  uniform sampler2D uIconMask;
  uniform vec4 uCard;
  uniform vec4 uCover;
  uniform float uMaskHalf;
  uniform float uHasMedia;
  uniform float uContained;

  varying vec2 vUv;
  varying vec2 vMediaUv;

  void main() {
    vec2 fullSize = uCard.yz + 2.0 * uCard.w;
    vec2 dEdge = min(vUv * fullSize, (1.0 - vUv) * fullSize);
    vec2 maskUv = min(dEdge, vec2(uMaskHalf)) / (uMaskHalf * 2.0);
    vec4 mask = texture2D(uMask, maskUv);
    float alpha = mask.r;
    if (alpha <= 0.001) discard;

    vec3 color = uContained > 0.5 ? vec3(1.0) : vec3(0.9765, 0.9765, 0.9843);
    if (uHasMedia > 0.5) {
      vec2 uv = (vMediaUv - 0.5 - uCover.zw) * uCover.xy + 0.5;
      if (uContained > 0.5) {
        vec4 im = texture2D(uIconMask, clamp(vMediaUv, 0.0, 1.0));
        float iconAlpha = im.r;
        float iconBorder = iconAlpha > 0.001 ? clamp(im.g / iconAlpha, 0.0, 1.0) : 0.0;
        vec3 sampleColor = texture2D(uMap, clamp(uv, 0.0, 1.0), -0.75).rgb;
        sampleColor = mix(sampleColor, vec3(0.0), iconBorder * 0.06);
        color = mix(vec3(1.0), sampleColor, iconAlpha);
      } else {
        color = texture2D(uMap, clamp(uv, 0.0, 1.0), -0.75).rgb;
      }
    }

    float border = clamp(mask.g / alpha, 0.0, 1.0);
    color = mix(color, vec3(0.0), border * 0.05);
    gl_FragColor = vec4(color * alpha, alpha);
  }
`;

function projectCyl(s: number, y: number, R: number, D: number, out: { x: number; y: number }) {
  const theta = s / R;
  const absT = Math.abs(theta);
  let cx: number;
  let cz: number;
  if (absT <= MAX_THETA) {
    cx = R * Math.sin(theta);
    cz = R * (Math.cos(theta) - 1);
  } else {
    const over = absT - MAX_THETA;
    cx = (theta < 0 ? -1 : 1) * (R * SIN_MAX_THETA + over * R * COS_MAX_THETA);
    cz = R * (COS_MAX_THETA - 1) - over * R * SIN_MAX_THETA;
  }
  const persp = D / Math.max(D - cz, 1);
  out.x = cx * persp;
  out.y = y * persp;
  return out;
}

async function decodeBitmapOffThread(
  url: string,
  signal: AbortSignal,
  resizeHeight?: number
): Promise<ImageBitmap | HTMLImageElement | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      const resp = await fetch(url, { signal });
      if (!resp.ok) return null;
      const blob = await resp.blob();
      if (signal.aborted) return null;
      const bmp =
        resizeHeight && resizeHeight > 64
          ? await createImageBitmap(blob, { resizeHeight, resizeQuality: 'high' })
          : await createImageBitmap(blob);
      if (signal.aborted) {
        bmp.close();
        return null;
      }
      return bmp;
    } catch {
      if (signal.aborted) return null;
    }
  }
  return new Promise((resolve) => {
    if (signal.aborted) return resolve(null);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(signal.aborted ? null : img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function closePending(src: ImageBitmap | HTMLImageElement | null) {
  if (src && typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap) {
    src.close();
  }
}

const CREDIT_PILL_REVEAL =
  'grid grid-cols-[0fr] opacity-0 transition-[grid-template-columns,opacity] duration-[260ms] ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:grid-cols-[1fr] group-hover:opacity-100 group-focus-visible:grid-cols-[1fr] group-focus-visible:opacity-100';

const CreditPill: React.FC<{ handle: string; innerRef: (el: HTMLDivElement | null) => void }> = ({
  handle,
  innerRef,
}) => (
  <div ref={innerRef} className="invisible absolute left-0 top-0 size-0">
    <a
      href={`https://x.com/${handle}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Made with @${handle}, on X`}
      draggable={false}
      className="group pointer-events-auto absolute bottom-0 right-0 flex h-7 w-max min-w-7 cursor-pointer select-none items-center justify-center whitespace-nowrap rounded-full bg-black/60 px-[7px] font-inter text-[13px] font-medium leading-none tracking-[-0.01em] text-white backdrop-blur-md transition-[padding] duration-[260ms] ease-[cubic-bezier(0.23,1,0.32,1)] before:absolute before:-inset-2 hover:px-[11px]"
    >
      <span className={CREDIT_PILL_REVEAL}>
        <span className="min-w-0 overflow-hidden text-white/60">SO&nbsp;</span>
      </span>
      <span className="-translate-y-px">@</span>
      <span className={CREDIT_PILL_REVEAL}>
        <span className="min-w-0 overflow-hidden">{handle}</span>
      </span>
    </a>
  </div>
);

const LOCAL_VIDEO_SLUGS = new Set([
  'circle-v3',
  'badge-demo-11',
  'full-01',
  'cygent-intro',
  'cyfrin-security-researcher-portrait-01',
  'rpv9',
  'cyfrin-security-researcher',
  'draft-04',
  'cyfrin-security-researcher-portrait-02',
  'j-test-18',
  'rpv9-cut-03',
  'cyfrin-v3-motion-1',
  'cyfrin-v3-motion-2',
  'icon-video',
  'kyodo-labs-banner',
  'kyodo-circles-reorder-dark',
  'kyodo-mentions-dark',
  'kyodo-cat-loader-light',
  'kyodo-website',
  'chats',
  'cards-twt',
  'battlechain-site',
  'cygent-motion-2',
  'cygent-motion-1',
  'jinxxy-branding',
  'jinxxy-interaction',
]);

interface CardSlot {
  card: ProjectCardType;
  mediaUrl: string | null;
  videoUrl: string | null;
  videoEl: HTMLVideoElement | null;
  videoDirty: boolean;
  lastVideoTime: number;
  aspect: number;
  mediaAspect: number;
  loaded: boolean;
  decodeStarted: boolean;
  pending: ImageBitmap | HTMLImageElement | null;
  tex: WebGLTexture;
  canvas: HTMLCanvasElement | null;
  ctx: CanvasRenderingContext2D | null;
  animated: boolean;
  contain?: { scale: number; radius?: number };
  offset?: { x?: number; y?: number };
}

interface RowRuntime {
  id: string;
  offset: number;
  velocity: number;
  dragging: boolean;
  startX: number;
  lastX: number;
  lastT: number;
  cards: CardSlot[];
  widths: number[];
  starts: number[];
  loopLen: number;
  rowTop: number;
  rowLeft: number;
  firstLeft: number;
  cardH: number;
}

/**
 * 1:1 Verbatim High-FPS Port of teki.gg's `43910` `W` Single-Cylinder WebGL Gallery:
 * - Pre-mounts & pre-warms ONLY top 3 rows (`[5, 4, 4]` = 13 cards) off-thread via `createImageBitmap`
 *   at 1 upload per idle frame BEFORE you click Explore Work -> 0ms click stall!
 * - 100% DEMAND-DRIVEN RAF (`schedule()`): runs ONLY during roll-in (`1690ms`), scroll, drag, momentum, or upload;
 *   SLEEPS at 0 RAF / 0 draw calls when settled OR when closed!
 * - Open-gate (`1480ms`): pauses background rows 4–10 decodes & caps uploads to 1/frame during open animation -> locked 60/120fps!
 */
export const SingleCylinderGallery: React.FC<SingleCylinderGalleryProps> = React.memo(({
  projects,
  open,
  scrollContainerRef,
  sectionMapRef,
  header,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const trackRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const probeRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const creditRefs = useRef<Record<string, (HTMLDivElement | null)[]>>({});
  const openRef = useRef(open);
  const onOpenToggleRef = useRef<(isOpen: boolean) => void>(() => {});

  useEffect(() => {
    const prev = openRef.current;
    openRef.current = open;
    if (prev !== open) {
      onOpenToggleRef.current(open);
    }
  }, [open]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const scroller = scrollContainerRef.current;
    if (!canvas || !scroller) return;

    const opts: WebGLContextAttributes = {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    };
    let isWebGL2 = false;
    let gl: WebGLRenderingContext | WebGL2RenderingContext | null = canvas.getContext('webgl2', opts);
    if (gl) isWebGL2 = true;
    else gl = canvas.getContext('webgl', opts);
    if (!gl) return;

    const compile = (type: number, src: string) => {
      const s = gl!.createShader(type)!;
      gl!.shaderSource(s, src);
      gl!.compileShader(s);
      return s;
    };

    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT_SRC));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG_SRC));
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const segs = 32;
    const verts: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      verts.push(u, 0, u, 1);
    }
    for (let i = 0; i < segs; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }

    const vbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);

    const ibo = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);

    const aUv = gl.getAttribLocation(prog, 'aUv');
    gl.enableVertexAttribArray(aUv);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);

    const uCard = gl.getUniformLocation(prog, 'uCard');
    const uViewport = gl.getUniformLocation(prog, 'uViewport');
    const uCyl = gl.getUniformLocation(prog, 'uCyl');
    const uMap = gl.getUniformLocation(prog, 'uMap');
    const uMask = gl.getUniformLocation(prog, 'uMask');
    const uIconMask = gl.getUniformLocation(prog, 'uIconMask');
    const uCover = gl.getUniformLocation(prog, 'uCover');
    const uMaskHalf = gl.getUniformLocation(prog, 'uMaskHalf');
    const uHasMedia = gl.getUniformLocation(prog, 'uHasMedia');
    const uContained = gl.getUniformLocation(prog, 'uContained');

    gl.uniform1i(uMap, 0);
    gl.uniform1i(uMask, 1);
    gl.uniform1i(uIconMask, 2);

    const anisoExt =
      gl.getExtension('EXT_texture_filter_anisotropic') ||
      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic') ||
      gl.getExtension('MOZ_EXT_texture_filter_anisotropic');
    const maxAniso = anisoExt ? Math.min(4, Number(gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) || 1) : 1;
    const maskAniso = Math.min(2, maxAniso);

    const makeTex = () => {
      const t = gl!.createTexture()!;
      gl!.bindTexture(gl!.TEXTURE_2D, t);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
      gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, 1, 1, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, new Uint8Array([249, 249, 251, 255]));
      return t;
    };

    const maskTex = makeTex();
    const iconMaskTex = makeTex();
    const maskCanvas = document.createElement('canvas');
    const iconMaskCanvas = document.createElement('canvas');
    let maskKey = '';
    let maskHalf = 62;
    let iconMaskKey = '';

    const updateSquircleMask = (radius: number, smoothing: number, curDpr: number) => {
      const key = `${radius}:${smoothing.toFixed(3)}:${curDpr.toFixed(2)}`;
      if (maskKey === key) return;
      maskKey = key;
      const o = Math.ceil((1 + smoothing) * radius) + 12;
      const n = 2 * o;
      const a = o + 2;
      const l = 2 * a;
      maskHalf = a;
      const px = Math.max(2, Math.round(l * curDpr));
      maskCanvas.width = px;
      maskCanvas.height = px;
      const ctx = maskCanvas.getContext('2d')!;
      const sc = px / l;
      ctx.setTransform(sc, 0, 0, sc, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, l, l);
      const p2d = new Path2D(generateSquirclePath(n, n, { radius, smoothing }));
      ctx.save();
      ctx.translate(2, 2);
      ctx.fillStyle = '#ff0000';
      ctx.fill(p2d);
      ctx.clip(p2d);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#00ff00';
      ctx.lineWidth = 2;
      ctx.stroke(p2d);
      ctx.restore();

      gl!.activeTexture(gl!.TEXTURE1);
      gl!.bindTexture(gl!.TEXTURE_2D, maskTex);
      if (isWebGL2) {
        const gl2 = gl as WebGL2RenderingContext;
        gl2.texImage2D(gl2.TEXTURE_2D, 0, gl2.RG8, gl2.RG, gl2.UNSIGNED_BYTE, maskCanvas);
        gl2.texParameteri(gl2.TEXTURE_2D, gl2.TEXTURE_MIN_FILTER, gl2.LINEAR_MIPMAP_LINEAR);
        gl2.generateMipmap(gl2.TEXTURE_2D);
        if (anisoExt && maskAniso > 1) gl2.texParameterf(gl2.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maskAniso);
      } else {
        gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, maskCanvas);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
      }
    };

    const updateIconMask = (
      cw: number,
      ch: number,
      mediaAspect: number,
      scale: number,
      radRatio: number,
      smoothing: number,
      curDpr: number
    ) => {
      const key = `${Math.round(2 * cw)}x${Math.round(2 * ch)}:${mediaAspect.toFixed(3)}:${scale.toFixed(3)}:${radRatio.toFixed(3)}:${curDpr.toFixed(2)}`;
      if (iconMaskKey === key || cw <= 0 || ch <= 0) return;
      iconMaskKey = key;
      iconMaskCanvas.width = Math.max(1, Math.ceil(cw * curDpr));
      iconMaskCanvas.height = Math.max(1, Math.ceil(ch * curDpr));
      const ctx = iconMaskCanvas.getContext('2d')!;
      const ih = ch * scale;
      const iw = ih * mediaAspect;
      const ox = (cw - iw) * 0.5;
      const oy = (ch - ih) * 0.5;
      const r = Math.min(iw, ih) * radRatio;
      ctx.setTransform(curDpr, 0, 0, curDpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, cw, ch);
      const p2d = new Path2D(generateSquirclePath(iw, ih, { radius: r, smoothing }));
      ctx.save();
      ctx.translate(ox, oy);
      ctx.fillStyle = '#ff0000';
      ctx.fill(p2d);
      ctx.clip(p2d);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#00ff00';
      ctx.lineWidth = 2;
      ctx.stroke(p2d);
      ctx.restore();

      gl!.activeTexture(gl!.TEXTURE2);
      gl!.bindTexture(gl!.TEXTURE_2D, iconMaskTex);
      if (isWebGL2) {
        const gl2 = gl as WebGL2RenderingContext;
        gl2.texImage2D(gl2.TEXTURE_2D, 0, gl2.RG8, gl2.RG, gl2.UNSIGNED_BYTE, iconMaskCanvas);
        gl2.texParameteri(gl2.TEXTURE_2D, gl2.TEXTURE_MIN_FILTER, gl2.LINEAR_MIPMAP_LINEAR);
        gl2.generateMipmap(gl2.TEXTURE_2D);
        if (anisoExt && maskAniso > 1) gl2.texParameterf(gl2.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maskAniso);
      } else {
        gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, iconMaskCanvas);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
      }
    };

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    let disposed = false;
    const abortCtrl = new AbortController();
    const pendingSet = new Set<CardSlot>();
    let decoding = 0;

    const rows: RowRuntime[] = projects.map((proj) => {
      const cards: CardSlot[] = proj.cards.map((card) => {
        const aspect = card.height ? card.width / card.height : card.width / 250;
        const tex = makeTex();
        const mediaUrl =
          card.type === 'image' ? pubUrl(card.src) : card.type === 'video' && card.poster ? pubUrl(card.poster) : null;
        const videoUrl =
          card.type === 'video' && LOCAL_VIDEO_SLUGS.has(card.id) ? pubUrl(`/work/videos/${card.id}.mp4`) : null;
        const slot: CardSlot = {
          card,
          mediaUrl,
          videoUrl,
          videoEl: null,
          videoDirty: false,
          lastVideoTime: -1,
          aspect,
          mediaAspect: aspect,
          loaded: false,
          decodeStarted: false,
          pending: null,
          tex,
          canvas: null,
          ctx: null,
          animated: false,
          contain: card.type !== 'component' ? card.contain : undefined,
          offset: card.type !== 'component' ? card.offset : undefined,
        };

        if (card.type === 'component') {
          const cw = Math.round(520 * Math.min(2.1, aspect));
          const ch = 520;
          const c = document.createElement('canvas');
          c.width = cw;
          c.height = ch;
          const ctx = c.getContext('2d')!;
          drawProjectCardTexture(ctx, cw, ch, card, 0);
          gl!.activeTexture(gl!.TEXTURE0);
          gl!.bindTexture(gl!.TEXTURE_2D, tex);
          gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, c);
          slot.loaded = true;
          slot.decodeStarted = true;
          slot.animated = isAnimatedCard(card);
          if (slot.animated) {
            slot.canvas = c;
            slot.ctx = ctx;
          }
        }
        return slot;
      });

      return {
        id: proj.id,
        offset: 0,
        velocity: 0,
        dragging: false,
        startX: 0,
        lastX: 0,
        lastT: 0,
        cards,
        widths: [],
        starts: [],
        loopLen: 1000,
        rowTop: 0,
        rowLeft: 0,
        firstLeft: 96,
        cardH: 250,
      };
    });

    const GAP = 20;
    const PAD = 2.0;
    let viewW = 0;
    let viewH = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let layoutDirty = true;
    let dirty = false;
    let raf = 0;
    let closingFrozen = false;
    let rollResetTimer = 0;
    let openGateUntil = 0;
    let videoGateTimer = 0;
    let rollStart = -1e9;
    let rollFrom = 1;
    let rolled = 1;
    let prewarmStarted = false;
    let prewarmPainted = false;
    const prewarmQueue: CardSlot[] = [];

    const pauseAllVideos = () => {
      for (const row of rows) {
        for (const slot of row.cards) {
          if (slot.videoEl && !slot.videoEl.paused) slot.videoEl.pause();
        }
      }
    };

    const ensureVideoPlaying = (slot: CardSlot) => {
      if (!slot.videoUrl || disposed || closingFrozen || !openRef.current) return;
      if (!slot.videoEl) {
        const v = document.createElement('video');
        v.crossOrigin = 'anonymous';
        v.muted = true;
        v.loop = true;
        v.playsInline = true;
        v.preload = 'metadata';
        v.src = slot.videoUrl;
        const onFrame = () => {
          if (disposed || closingFrozen || !openRef.current) return;
          slot.videoDirty = true;
          schedule();
          if (typeof v.requestVideoFrameCallback === 'function' && !v.paused) {
            v.requestVideoFrameCallback(onFrame);
          }
        };
        v.addEventListener('loadeddata', () => {
          slot.videoDirty = true;
          schedule();
        });
        v.addEventListener('playing', () => {
          if (typeof v.requestVideoFrameCallback === 'function') {
            v.requestVideoFrameCallback(onFrame);
          }
          schedule();
        });
        slot.videoEl = v;
      }
      if (slot.videoEl.paused) {
        slot.videoEl.play().catch(() => {});
      }
    };

    const requestTick = () => {
      if (!raf && !disposed && !closingFrozen) {
        raf = requestAnimationFrame(handleTick);
      }
    };

    const schedule = () => {
      if (disposed || closingFrozen) return;
      dirty = true;
      requestTick();
    };

    const roomAhead = () => decoding + pendingSet.size < 4;

    const startDecode = (slot: CardSlot) => {
      if (slot.decodeStarted || !slot.mediaUrl || disposed) return;
      slot.decodeStarted = true;
      decoding++;
      const refH = rows[0]?.cardH || 270;
      const targetH = Math.min(720, Math.max(256, Math.ceil(refH * dpr)));
      decodeBitmapOffThread(slot.mediaUrl, abortCtrl.signal, targetH)
        .then((img) => {
          if (!img) return;
          if (disposed) {
            closePending(img);
            return;
          }
          if (slot.pending) closePending(slot.pending);
          slot.pending = img;
          pendingSet.add(slot);
          schedule();
        })
        .finally(() => {
          decoding--;
          if (!disposed && !closingFrozen) {
            if (!openRef.current) schedule();
          }
        });
    };

    const uploadOneSlot = (slot: CardSlot): boolean => {
      const img = slot.pending;
      if (!img) return false;
      const iw = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
      const ih = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
      if (iw > 0 && ih > 0) slot.mediaAspect = iw / ih;
      gl!.activeTexture(gl!.TEXTURE0);
      gl!.bindTexture(gl!.TEXTURE_2D, slot.tex);
      gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, img);
      if (isWebGL2) {
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR_MIPMAP_LINEAR);
        gl!.generateMipmap(gl!.TEXTURE_2D);
        if (anisoExt && maxAniso > 1) gl!.texParameterf(gl!.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
      }
      slot.loaded = true;
      closePending(img);
      slot.pending = null;
      pendingSet.delete(slot);
      return true;
    };

    const uploadOnePending = (): boolean => {
      for (const slot of pendingSet) {
        if (uploadOneSlot(slot)) return true;
      }
      return false;
    };

    const measureAll = () => {
      layoutDirty = false;
      const sRect = scroller.getBoundingClientRect();
      viewW = Math.max(1, Math.round(scroller.clientWidth || window.innerWidth * 0.72));
      viewH = Math.max(1, Math.round(scroller.clientHeight || window.innerHeight));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.round(viewW * dpr);
      const ch = Math.round(viewH * dpr);
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }

      const scrollTop = scroller.scrollTop;
      for (const row of rows) {
        const el = trackRefs.current[row.id];
        const probe = probeRefs.current[row.id];
        if (!el) continue;
        const r = el.getBoundingClientRect();
        row.rowTop = r.top - sRect.top + scrollTop;
        row.rowLeft = r.left - sRect.left;
        row.firstLeft = probe ? probe.offsetLeft : 96;
        row.cardH = Math.max(140, Math.round(r.height || 260));
        let cursor = 0;
        row.widths = row.cards.map((c) => row.cardH * c.aspect);
        row.starts = row.widths.map((w) => {
          const st = cursor;
          cursor += w + GAP;
          return st;
        });
        row.loopLen = Math.max(1, cursor);
      }
    };

    const runPrewarmTick = () => {
      if (disposed || openRef.current || closingFrozen) return;
      if (layoutDirty) {
        measureAll();
        updateSquircleMask(viewW < 768 ? 18 : 24, 0.6, dpr);
      }
      if (!prewarmStarted && rows.length > 0) {
        prewarmStarted = true;
        // Exact `43910` prewarm counts: top 3 rows [5, 4, 4] = 13 cards ONLY!
        const counts = [5, 4, 4];
        for (let r = 0; r < counts.length && r < rows.length; r++) {
          prewarmQueue.push(...rows[r].cards.slice(0, counts[r]));
        }
      }
      while (prewarmQueue.length > 0 && roomAhead()) {
        const next = prewarmQueue.shift()!;
        if (!next.decodeStarted) startDecode(next);
      }
      if (uploadOnePending() || (prewarmQueue.length > 0 && roomAhead())) {
        schedule();
        return;
      }
      // Once top 13 cards are decoded & uploaded to GPU, paint 1 warm-up frame, clear & flush -> 0 RAF while closed!
      if (prewarmStarted && prewarmQueue.length === 0 && decoding === 0 && pendingSet.size === 0 && !prewarmPainted) {
        drawFrame(performance.now(), true);
        gl!.clear(gl!.COLOR_BUFFER_BIT);
        gl!.flush();
        prewarmPainted = true;
      }
    };

    const pA = { x: 0, y: 0 };
    const pB = { x: 0, y: 0 };
    const pC = { x: 0, y: 0 };
    let prevTime = performance.now();

    const drawFrame = (now: number, isPrewarm = false) => {
      if (disposed || closingFrozen || (!openRef.current && !isPrewarm)) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) * 0.001));
      prevTime = now;

      if (viewW <= 0 || viewH <= 0) return;

      const cardRadius = viewW < 768 ? 18 : 24;
      const smoothing = 0.6;
      updateSquircleMask(cardRadius, smoothing, dpr);

      gl!.viewport(0, 0, canvas.width, canvas.height);
      gl!.clear(gl!.COLOR_BUFFER_BIT);

      const scrollTop = isPrewarm ? 0 : scroller.scrollTop;
      const cullPad = Math.ceil(0.28 * viewH) + 60;
      const minY = scrollTop - cullPad;
      const maxY = scrollTop + viewH + cullPad;
      const rollElapsed = now - rollStart;
      let maxRoll = 0;
      let anyVelocity = false;
      let anyAnimated = false;
      let newVideosThisFrame = 0;
      const visibleVideos = new Set<CardSlot>();

      // During the 0..1480ms open roll-in gate, skip new decodes/mipmap stalls so roll-in locks to 60/120fps!
      if (!isPrewarm && now >= openGateUntil && pendingSet.size > 0) {
        uploadOnePending();
        if (pendingSet.size > 0) schedule();
      }

      gl!.useProgram(prog);
      gl!.bindBuffer(gl!.ARRAY_BUFFER, vbo);
      gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER, ibo);
      gl!.vertexAttribPointer(aUv, 2, gl!.FLOAT, false, 0, 0);
      gl!.activeTexture(gl!.TEXTURE1);
      gl!.bindTexture(gl!.TEXTURE_2D, maskTex);
      gl!.uniform1f(uMaskHalf, maskHalf);

      for (let rIdx = 0; rIdx < rows.length; rIdx++) {
        const row = rows[rIdx];

        if (!isPrewarm && !row.dragging && Math.abs(row.velocity) > 0.02) {
          row.offset = Math.max(0, row.offset + row.velocity * dt * 1000);
          row.velocity *= Math.exp(-5.2 * dt);
          if (Math.abs(row.velocity) <= 0.02) row.velocity = 0;
          else anyVelocity = true;
        }

        if (row.rowTop + row.cardH < minY || row.rowTop > maxY) continue;
        if (row.widths.length === 0) continue;

        const w0 = row.widths[0];
        const pivotX = row.rowLeft + row.firstLeft + 0.5 * w0;
        const rScale = Math.max(pivotX, viewW - pivotX, 1.2 * w0);
        const R = 2.1 * rScale;
        const D = 1.42 * rScale;
        const rowOffsetY = 0.5 * viewH - (row.rowTop - scrollTop + 0.5 * row.cardH);

        const rowFrac = Math.min(Math.max((row.rowTop - scrollTop) / Math.max(viewH, 1), 0), 1);
        const rollU = Math.max(0, Math.min(1, (rollElapsed - 40 - 150 * rowFrac) / 1500));
        const rollRem = isPrewarm ? 0 : rollFrom * (1 - cubicBezier(0.22, 0.9, 0.3, 1, rollU));
        if (!isPrewarm && rollRem > maxRoll) maxRoll = rollRem;
        const rollShift = rollRem * (R * MAX_THETA + pivotX + w0);

        gl!.uniform4f(uViewport, viewW, viewH, pivotX, rowOffsetY);
        gl!.uniform3f(uCyl, R, D, 1.0);

        const minS = -pivotX - 2.5 * row.cardH;
        const maxS = R + 2.5 * row.cardH;
        const baseOffset = (isPrewarm ? 0 : row.offset) + 0.5 * w0;
        const firstRep = Math.max(0, Math.floor((baseOffset + minS) / row.loopLen));
        const lastRep = Math.max(0, Math.floor((baseOffset + maxS) / row.loopLen));

        const drawnFirstS = new Map<number, { s: number; cw: number }>();

        const rowInStrictViewport = row.rowTop < scrollTop + viewH && row.rowTop + row.cardH > scrollTop;

        for (let rep = firstRep; rep <= lastRep; rep++) {
          const repShift = rep * row.loopLen;
          for (let ci = 0; ci < row.cards.length; ci++) {
            const slot = row.cards[ci];
            const cw = row.widths[ci];
            const rawS = repShift + row.starts[ci] + 0.5 * cw - baseOffset;
            if (rawS + 0.5 * cw < minS || rawS - 0.5 * cw > maxS) continue;

            if (!isPrewarm && now >= openGateUntil && !slot.decodeStarted && roomAhead()) {
              startDecode(slot);
            }

            const centerS = rawS + rollShift;
            // Verbatim `43910` `S()` cylinder screen-bounds culling: skip cards still off-screen during roll-in!
            if (!isPrewarm) {
              const leftX = pivotX + projectCyl(centerS - 0.5 * cw, 0, R, D, pA).x;
              const rightX = pivotX + projectCyl(centerS + 0.5 * cw, 0, R, D, pB).x;
              if (rightX < -40 || leftX > viewW + 40) continue;
            }
            if (!drawnFirstS.has(ci)) drawnFirstS.set(ci, { s: centerS, cw });

            const cardAsp = cw / row.cardH;
            const mediaAsp = slot.mediaAspect || cardAsp;
            let covX = 1;
            let covY = 1;

            if (slot.contain) {
              const sc = slot.contain.scale;
              covX = 1 / ((mediaAsp / cardAsp) * sc);
              covY = 1 / sc;
              updateIconMask(cw, row.cardH, mediaAsp, sc, slot.contain.radius ?? 0, smoothing, dpr);
              gl!.activeTexture(gl!.TEXTURE2);
              gl!.bindTexture(gl!.TEXTURE_2D, iconMaskTex);
              gl!.uniform1f(uContained, 1);
            } else {
              covX = mediaAsp > cardAsp ? cardAsp / mediaAsp : 1;
              covY = mediaAsp < cardAsp ? mediaAsp / cardAsp : 1;
              gl!.uniform1f(uContained, 0);
            }

            gl!.activeTexture(gl!.TEXTURE0);
            gl!.bindTexture(gl!.TEXTURE_2D, slot.tex);
            if (!isPrewarm && slot.videoUrl && now >= openGateUntil && rowInStrictViewport) {
              visibleVideos.add(slot);
              if (slot.videoEl || newVideosThisFrame < 1) {
                if (!slot.videoEl) newVideosThisFrame++;
                ensureVideoPlaying(slot);
              }
              const v = slot.videoEl;
              if (v && v.readyState >= 2 && (slot.videoDirty || v.currentTime !== slot.lastVideoTime)) {
                slot.videoDirty = false;
                slot.lastVideoTime = v.currentTime;
                slot.loaded = true;
                if (v.videoWidth > 0 && v.videoHeight > 0) slot.mediaAspect = v.videoWidth / v.videoHeight;
                try {
                  gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
                  gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, v);
                } catch {
                  slot.videoUrl = null;
                }
              }
            } else if (!isPrewarm && slot.animated && slot.canvas && slot.ctx) {
              anyAnimated = true;
              drawProjectCardTexture(slot.ctx, slot.canvas.width, slot.canvas.height, slot.card, now * 0.001);
              gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, slot.canvas);
            }

            gl!.uniform4f(uCover, covX, covY, slot.offset?.x ?? 0, slot.offset?.y ?? 0);
            gl!.uniform1f(uHasMedia, slot.loaded ? 1 : 0);
            gl!.uniform4f(uCard, centerS, cw, row.cardH, PAD);
            gl!.drawElements(gl!.TRIANGLES, segs * 6, gl!.UNSIGNED_SHORT, 0);
          }
        }

        if (!isPrewarm) {
          const rowCredits = creditRefs.current[row.id];
          if (rowCredits) {
            for (let ci = 0; ci < rowCredits.length; ci++) {
              const pill = rowCredits[ci];
              if (!pill) continue;
              const drawn = drawnFirstS.get(ci);
              if (!drawn) {
                if (pill.style.visibility !== 'hidden') pill.style.visibility = 'hidden';
                continue;
              }
              const sx = drawn.s + drawn.cw / 2 - 12;
              const sy = row.cardH / 2 - 12;
              const offY = -rowOffsetY;
              projectCyl(sx, sy + offY, R, D, pA);
              projectCyl(sx - 40, sy + offY, R, D, pB);
              projectCyl(sx, sy - 40 + offY, R, D, pC);
              const mat = [
                (pA.x - pB.x) / 40,
                (pA.y - pB.y) / 40,
                (pA.x - pC.x) / 40,
                (pA.y - pC.y) / 40,
                pivotX + pA.x - row.rowLeft,
                pA.y - offY + row.cardH / 2,
              ];
              const tf = `matrix(${mat.map((v) => v.toFixed(4)).join(',')})`;
              if (pill.style.transform !== tf) pill.style.transform = tf;
              if (pill.style.visibility !== 'inherit') pill.style.visibility = 'inherit';
            }
          }
        }
      }

      if (!isPrewarm && now >= openGateUntil) {
        for (const row of rows) {
          for (const slot of row.cards) {
            if (slot.videoEl && !slot.videoEl.paused && !visibleVideos.has(slot)) {
              slot.videoEl.pause();
            }
          }
        }
      }

      if (!isPrewarm) {
        rolled = maxRoll;
        // Schedule next frame ONLY if rolling, dragging, coasting, spawning a staggered video, or animated canvas!
        if (now - rollStart < 1690 || anyVelocity || anyAnimated || newVideosThisFrame > 0) {
          schedule();
        } else if (now >= openGateUntil) {
          // Warm nearby off-screen rows ONLY after open transition gate passes
          const nearMargin = Math.max(350, viewH * 0.75);
          for (const row of rows) {
            if (!roomAhead()) break;
            if (row.rowTop + row.cardH + nearMargin < scrollTop || row.rowTop - nearMargin > scrollTop + viewH) continue;
            for (const slot of row.cards) {
              if (!roomAhead()) break;
              if (!slot.decodeStarted) startDecode(slot);
            }
          }
        }
      }
    };

    const handleTick = () => {
      raf = 0;
      if (disposed || closingFrozen) return;
      if (!openRef.current) {
        dirty = false;
        runPrewarmTick();
        return;
      }
      if (dirty || layoutDirty) {
        dirty = false;
        if (layoutDirty) measureAll();
        drawFrame(performance.now(), false);
      } else if (pendingSet.size > 0) {
        uploadOnePending();
        schedule();
      }
    };

    onOpenToggleRef.current = (isOpen: boolean) => {
      if (disposed) return;
      if (!isOpen) {
        closingFrozen = true;
        window.clearTimeout(videoGateTimer);
        pauseAllVideos();
        if (raf) {
          cancelAnimationFrame(raf);
          raf = 0;
        }
        dirty = false;
        window.clearTimeout(rollResetTimer);
        rollResetTimer = window.setTimeout(() => {
          rolled = 1;
          gl!.clear(gl!.COLOR_BUFFER_BIT);
        }, 450);
        return;
      }
      window.clearTimeout(rollResetTimer);
      window.clearTimeout(videoGateTimer);
      closingFrozen = false;
      rollFrom = rolled;
      rollStart = performance.now();
      openGateUntil = rollStart + 1480;
      videoGateTimer = window.setTimeout(() => {
        if (!disposed && openRef.current && !closingFrozen) schedule();
      }, 1500);
      prevTime = rollStart;
      for (const row of rows) {
        row.offset = 0;
        row.velocity = 0;
      }
      if (viewW <= 0 || viewH <= 0) layoutDirty = true;
      schedule();
    };

    const onScroll = () => {
      if (!openRef.current || closingFrozen || disposed) return;
      schedule();
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });

    const ro = new ResizeObserver(() => {
      layoutDirty = true;
      if (!openRef.current && !closingFrozen) prewarmPainted = false;
      schedule();
    });
    ro.observe(scroller);

    const cleanups: (() => void)[] = [];
    for (const row of rows) {
      const el = trackRefs.current[row.id];
      if (!el) continue;

      let pendingPointerId: number | null = null;
      let startY = 0;
      let dragAxis: 'none' | 'x' | 'y' = 'none';

      const onDown = (e: PointerEvent) => {
        if ((e.pointerType === 'mouse' && e.button !== 0) || (e.target instanceof Element && e.target.closest('a'))) return;
        pendingPointerId = e.pointerId;
        dragAxis = e.pointerType === 'mouse' ? 'x' : 'none';
        row.startX = e.clientX;
        startY = e.clientY;
        row.lastX = e.clientX;
        row.lastT = performance.now();
        row.velocity = 0;
        if (e.pointerType === 'mouse') {
          row.dragging = true;
          el.setPointerCapture(e.pointerId);
          el.style.cursor = 'grabbing';
          schedule();
        }
      };

      const onMove = (e: PointerEvent) => {
        if (pendingPointerId === null || e.pointerId !== pendingPointerId) return;
        if (dragAxis === 'none') {
          const adx = Math.abs(e.clientX - row.startX);
          const ady = Math.abs(e.clientY - startY);
          // Verbatim 6px deadzone & vertical-vs-horizontal axis lock so touch vertical scrolling is never hijacked!
          if (adx < 6 && ady < 6) return;
          if (ady > adx) {
            dragAxis = 'y';
            pendingPointerId = null;
            return;
          }
          dragAxis = 'x';
          row.dragging = true;
          row.lastX = e.clientX;
          row.lastT = performance.now();
          try {
            el.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          el.style.cursor = 'grabbing';
        }
        if (!row.dragging) return;
        const now = performance.now();
        const dx = e.clientX - row.lastX;
        const dt = Math.max(4, now - row.lastT);
        row.offset = Math.max(0, row.offset - dx);
        row.velocity = row.velocity * 0.5 - (dx / dt) * 0.5;
        row.lastX = e.clientX;
        row.lastT = now;
        schedule();
      };

      const onUp = (e: PointerEvent) => {
        if (pendingPointerId === e.pointerId) {
          pendingPointerId = null;
          dragAxis = 'none';
        }
        if (!row.dragging) return;
        row.dragging = false;
        el.style.cursor = 'grab';
        try {
          el.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        schedule();
      };

      const onWheel = (e: WheelEvent) => {
        if (!e.shiftKey && Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
        const dx = e.deltaMode === 1 ? e.deltaX * 16 : e.deltaX;
        const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        const useX = Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 0;
        const useShift = e.shiftKey && Math.abs(dy) > 0;
        if (!useX && !useShift) return;
        e.preventDefault();
        row.velocity = 0;
        row.offset = Math.max(0, row.offset + (useX ? dx : dy));
        schedule();
      };

      el.addEventListener('pointerdown', onDown);
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onUp);
      el.addEventListener('pointercancel', onUp);
      el.addEventListener('wheel', onWheel, { passive: false });
      cleanups.push(() => {
        el.removeEventListener('pointerdown', onDown);
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerup', onUp);
        el.removeEventListener('pointercancel', onUp);
        el.removeEventListener('wheel', onWheel);
      });
    }

    // Kick off gentle idle pre-warm (or immediate open roll if already open!)
    if (openRef.current) {
      onOpenToggleRef.current(true);
    } else {
      schedule();
    }

    return () => {
      disposed = true;
      abortCtrl.abort();
      window.clearTimeout(rollResetTimer);
      window.clearTimeout(videoGateTimer);
      pauseAllVideos();
      for (const row of rows) {
        for (const slot of row.cards) {
          if (slot.videoEl) {
            slot.videoEl.removeAttribute('src');
            slot.videoEl.load();
            slot.videoEl = null;
          }
        }
      }
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      scroller.removeEventListener('scroll', onScroll);
      cleanups.forEach((fn) => fn());
      for (const slot of pendingSet) {
        closePending(slot.pending);
        slot.pending = null;
      }
      pendingSet.clear();
      gl!.deleteTexture(maskTex);
      gl!.deleteTexture(iconMaskTex);
      for (const row of rows) {
        for (const c of row.cards) {
          gl!.deleteTexture(c.tex);
        }
      }
      gl!.deleteBuffer(vbo);
      gl!.deleteBuffer(ibo);
      gl!.deleteProgram(prog);
    };
  }, [projects, scrollContainerRef]);

  return (
    <div className="relative">
      <canvas
        ref={canvasRef}
        width={1280}
        height={800}
        aria-hidden="true"
        className="pointer-events-none sticky left-0 top-0 z-0 block h-dvh w-full"
      />

      <div className="relative z-10 -mt-[100dvh] flex flex-col gap-10 pb-[max(56px,calc(env(safe-area-inset-bottom)+32px))] pt-[104px] wide:gap-24 wide:py-[86px]">
        {header}

        <div className="flex flex-col gap-11 wide:gap-12">
          {projects.map((p, idx) => (
            <section
              key={p.id}
              ref={(el) => {
                sectionMapRef.current[p.id] = el;
              }}
              data-work-client={p.id}
              data-work-count={p.count}
              style={{ contain: 'layout style' }}
              className="flex scroll-mt-24 flex-col gap-5 tracking-[-0.23px] wide:gap-8"
            >
              <div className="relative z-[1] flex flex-col px-(--gutter) text-[15px] leading-[21px] wide:pr-[188px] wide:leading-[18px]">
                <div className="-mb-[0.2em] -mt-[0.1em] overflow-clip pb-[0.2em] pt-[0.1em]">
                  <div
                    className="flex"
                    style={{
                      opacity: open ? 1 : 0,
                      transform: open ? 'none' : 'translate3d(0, 108%, 0)',
                      transition: open
                        ? `transform 1.1s cubic-bezier(0.2, 0.8, 0.2, 1) ${0.24 + 0.08 * Math.min(idx, 3)}s, opacity 0.3s ease-out ${0.24 + 0.08 * Math.min(idx, 3)}s`
                        : 'transform 0s linear 0.22s, opacity 0s linear 0.22s',
                    }}
                  >
                    <h2 data-selectable="true" className="w-fit py-[6px] font-medium text-[#111]">
                      {p.title}
                    </h2>
                  </div>
                </div>
                <div className="-mb-[0.2em] -mt-[0.1em] overflow-clip pb-[0.2em] pt-[0.1em]">
                  <div
                    style={{
                      opacity: open ? 1 : 0,
                      transform: open ? 'none' : 'translate3d(0, 108%, 0)',
                      transition: open
                        ? `transform 1.1s cubic-bezier(0.2, 0.8, 0.2, 1) ${0.29 + 0.08 * Math.min(idx, 3)}s, opacity 0.3s ease-out ${0.29 + 0.08 * Math.min(idx, 3)}s`
                        : 'transform 0s linear 0.22s, opacity 0s linear 0.22s',
                    }}
                  >
                    <p data-selectable="true" className="font-[460] text-balance text-black/50 wide:pt-2 wide:text-wrap">
                      {p.mention ? (
                        <>
                          {p.description.split(p.mention.name)[0]}
                          <a
                            href={p.mention.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-baseline gap-0.5 text-[#111] underline decoration-black/20 underline-offset-2 transition-colors hover:decoration-black/50"
                          >
                            {p.mention.name}
                            <svg viewBox="0 0 9 14" fill="none" aria-hidden="true" className="inline h-[11px] w-[7px]">
                              <path
                                d="M1.5 7.1L6.2 2.4M2.5 2.4H6.2V6.1"
                                stroke="currentColor"
                                strokeWidth={1.25}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </a>
                          {p.description.split(p.mention.name)[1]}
                        </>
                      ) : (
                        p.description
                      )}
                    </p>
                  </div>
                </div>
              </div>

              <div
                ref={(el) => {
                  trackRefs.current[p.id] = el;
                }}
                role="region"
                aria-roledescription="carousel"
                aria-label={p.title}
                style={{ touchAction: 'pan-y' }}
                className="relative w-full cursor-grab select-none active:cursor-grabbing"
              >
                <div
                  ref={(el) => {
                    probeRefs.current[p.id] = el;
                  }}
                  aria-hidden="true"
                  className="pointer-events-none invisible ml-(--gutter) block h-[clamp(140px,min(45vw,54svh),280px)] w-px wide:h-[clamp(250px,19vw,320px)]"
                />

                {p.cards.map((card, cIdx) => {
                  const handle = card.type !== 'component' ? card.with : undefined;
                  if (!handle) return null;
                  return (
                    <CreditPill
                      key={card.id}
                      handle={handle}
                      innerRef={(el) => {
                        if (!creditRefs.current[p.id]) creditRefs.current[p.id] = [];
                        creditRefs.current[p.id][cIdx] = el;
                      }}
                    />
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
});
