import * as THREE from 'three';
import { cssColor, DisplayP3ColorSpace, getP3Context2D } from '../../lib/displayP3';
import { pubUrl } from '../../lib/assetUrl';
import { MASCOT_PLATE_SVG_PATH, SOCIALS_PLATE_SVG_PATH, WORK_AHEAD_PLATE_SVG_PATH } from './svgExtrude';
import { drawWalkerOnCanvas, figureAt } from './walkerIk';

/**
 * 1:1 Verbatim Sign Artwork & LED Matrix Renderers extracted from `0ama8x0ralped.js` & `1hgx7fe7_wcp5.js`:
 * - Verbatim `applyDepth` (`26864` `raise`): 1px-stepped solid extrusion along 126° (`distance: 10, softness: 2`)
 *   composited BEHIND the unblurred razor-sharp original text/icon — ZERO `ctx.shadowBlur` halo!
 * - Verbatim `lineBaseline` (`fontBoundingBoxAscent/Descent`) & `new FontFace` (`78699`)!
 * - Exact `Socials` `x = 846 - 61.15 = 784.85`, `y = 100`, `size = 429.351`, `lineHeight = 442.23153`!
 * - Desktop texture cap `<= 2048px` (`k = 2048`) with `anisotropy = 16`!
 */

export interface LoadedSignSvgs {
  mascotMark: HTMLImageElement | null;
  chevronLeft: HTMLImageElement | null;
  workStripeMask: HTMLImageElement | null;
  workWalker: HTMLImageElement | null;
  weatherBadge: HTMLImageElement | null;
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

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = pubUrl(src);
  });
}

async function loadRecoloredWalkerSvg(src: string): Promise<HTMLImageElement | null> {
  try {
    const resp = await fetch(pubUrl(src));
    if (!resp.ok) return null;
    const raw = await resp.text();
    const fg = cssColor('#2E2E2E');
    const bg = cssColor('#FFB900');
    const recolored = raw
      .replace(/fill="white"/gi, `fill="${fg}"`)
      .replace(/stroke="white"/gi, `stroke="${fg}"`)
      .replace(/#EC31D9/gi, bg);
    const blob = new Blob([recolored], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = await loadImg(url);
    URL.revokeObjectURL(url);
    return img;
  } catch {
    return null;
  }
}

const loadedFontFaces = new Map<string, Promise<FontFace>>();
function ensureFontFace(family: string, src: string): Promise<FontFace | null> {
  if (typeof FontFace === 'undefined') return Promise.resolve(null);
  let p = loadedFontFaces.get(family);
  if (!p) {
    p = new FontFace(family, `url(${pubUrl(src)})`).load().then((f) => {
      document.fonts.add(f);
      return f;
    });
    loadedFontFaces.set(family, p);
  }
  return p.catch(() => null);
}

export async function loadAllSignSvgs(): Promise<LoadedSignSvgs> {
  const [mascotMark, chevronLeft, workStripeMask, workWalker, weatherBadge] = await Promise.all([
    loadImg('/signs/mascot-mark.svg'),
    loadImg('/signs/chevron-left.svg'),
    loadImg('/signs/work-ahead-stripe-mask.svg'),
    loadRecoloredWalkerSvg('/signs/work-ahead-walker.svg'),
    loadImg('/signs/weather-badge.svg'),
    ensureFontFace('GT Standard L Medium', '/fonts/gt-standard-l-medium.woff2'),
    ensureFontFace('GT Standard L Semibold', '/fonts/gt-standard-l-semibold.woff2'),
    ensureFontFace('Bitcount Single Semibold', '/fonts/bitcount-single-semibold.woff2'),
  ]);
  if (document.fonts) {
    try {
      await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 800))]);
    } catch {
      // ignore
    }
  }
  // Clear any frame-1 fallback font measurements once real Bitcount/GT Standard fonts are registered!
  glyphBoundsCache.clear();
  return { mascotMark, chevronLeft, workStripeMask, workWalker, weatherBadge };
}

/** Verbatim `O(ctx, text, lineHeight)` baseline alignment from `0ama8x0ralped.js`! */
function lineBaseline(ctx: CanvasRenderingContext2D, text: string, lineHeight: number): number {
  const m = ctx.measureText(text);
  if (typeof m.fontBoundingBoxAscent === 'number' && typeof m.fontBoundingBoxDescent === 'number') {
    return (lineHeight - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) * 0.5 + m.fontBoundingBoxAscent;
  }
  return lineHeight * 0.78;
}

// Reusable scratch canvases for zero-GC verbatim `applyDepth` (`26864` `raise`)!
interface ScratchPair {
  fg: HTMLCanvasElement;
  fgCtx: CanvasRenderingContext2D;
  ext: HTMLCanvasElement;
  extCtx: CanvasRenderingContext2D;
}
const depthScratchCache = new Map<string, ScratchPair>();

function getDepthScratch(key: string, w: number, h: number): ScratchPair {
  let pair = depthScratchCache.get(key);
  if (!pair || pair.fg.width !== w || pair.fg.height !== h) {
    const fg = document.createElement('canvas');
    fg.width = w;
    fg.height = h;
    const ext = document.createElement('canvas');
    ext.width = w;
    ext.height = h;
    pair = {
      fg,
      fgCtx: getP3Context2D(fg),
      ext,
      extCtx: getP3Context2D(ext),
    };
    depthScratchCache.set(key, pair);
  }
  return pair;
}

/**
 * 1:1 Verbatim Port of `0ama8x0ralped.js` module `26864` `applyDepth` (`raise`):
 * 1. Draws raised foreground layers crisp onto `fg` canvas (zero shadowBlur!).
 * 2. Stamps `fg` `steps = Math.ceil(distance * scale)` times along `(-cos(126°), +sin(126°))` onto `ext`,
 *    then tints `ext` solid with `shadowColor` (`source-in`)!
 * 3. Composites `ext` onto destination `ctx` with subtle `blur(softness * scale px)` clipped to `clipPath`.
 * 4. Composites the UNBLURRED, RAZOR-SHARP `fg` directly on top!
 */
function compositeWithApplyDepth(
  dstCtx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scaleX: number,
  scaleY: number,
  scratchKey: string,
  shadowHex: string,
  clipFn: ((c: CanvasRenderingContext2D) => void) | null,
  drawForeground: (fgCtx: CanvasRenderingContext2D) => void,
  distanceNative = 10,
  angleDeg = 126,
  softnessNative = 2
) {
  const { fg, fgCtx, ext, extCtx } = getDepthScratch(scratchKey, w, h);

  // 1. Render crisp foreground elements in native coordinates
  fgCtx.save();
  fgCtx.setTransform(1, 0, 0, 1, 0, 0);
  fgCtx.clearRect(0, 0, w, h);
  fgCtx.scale(scaleX, scaleY);
  drawForeground(fgCtx);
  fgCtx.restore();

  // 2. Step solid 1px extrusion along `(-cos(angle), +sin(angle))` in pixel space (verbatim `26864`!)
  const rad = (angleDeg * Math.PI) / 180;
  const dirX = -Math.cos(rad); // +0.5878
  const dirY = Math.sin(rad);  // +0.8090
  const distPx = distanceNative * scaleX;
  const steps = Math.max(1, Math.ceil(distPx));

  extCtx.save();
  extCtx.setTransform(1, 0, 0, 1, 0, 0);
  extCtx.globalCompositeOperation = 'source-over';
  extCtx.clearRect(0, 0, w, h);
  for (let i = 1; i <= steps; i++) {
    const d = (i / steps) * distPx;
    extCtx.drawImage(fg, dirX * d, dirY * d);
  }
  extCtx.globalCompositeOperation = 'source-in';
  extCtx.fillStyle = cssColor(shadowHex);
  extCtx.fillRect(0, 0, w, h);
  extCtx.restore();

  // 3. Draw extruded shadow clipped to plate, with exact `softness * scale` Gaussian edge
  dstCtx.save();
  dstCtx.setTransform(1, 0, 0, 1, 0, 0);
  if (clipFn) {
    dstCtx.save();
    dstCtx.scale(scaleX, scaleY);
    clipFn(dstCtx);
    dstCtx.setTransform(1, 0, 0, 1, 0, 0);
    if (softnessNative > 0) {
      dstCtx.filter = `blur(${(softnessNative * scaleX).toFixed(2)}px)`;
    }
    dstCtx.drawImage(ext, 0, 0);
    dstCtx.restore();
  } else {
    if (softnessNative > 0) {
      dstCtx.filter = `blur(${(softnessNative * scaleX).toFixed(2)}px)`;
    }
    dstCtx.drawImage(ext, 0, 0);
    dstCtx.filter = 'none';
  }

  // 4. Composite razor-sharp unblurred foreground back on top!
  dstCtx.drawImage(fg, 0, 0);
  dstCtx.restore();
}

let socialsPlatePath2D: Path2D | null = null;
let workHexPlatePath2D: Path2D | null = null;
let stripeScratch: HTMLCanvasElement | null = null;
let stripeScratchCtx: CanvasRenderingContext2D | null = null;

export const SOCIALS_ANIM_DURATION = 1.56;

/**
 * 1. Exact Blue "Socials" Arrow Plate (`2355.35 × 703` UV space, capped at `2048 × 611`, verbatim `1hgx7fe7_wcp5.js`):
 * - Chevron: `x = 237.79 - 61.15 = 176.64, y = 100, w = 523.877, h = 492.374`
 * - Label `"Socials"`: `x = 846 - 61.15 = 784.85, y = 100 + lineBaseline('Socials', 442.23153)`, `size = 429.351`
 * - Solid 126° `#0A64B8` extrusion via verbatim `applyDepth`!
 */
export function drawSocialsPlate(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  svgs: LoadedSignSvgs,
  animTime: number,
  isAnimating: boolean
) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const W = 2355.35;
  const H = 703;
  const scaleX = w / W;
  const scaleY = h / H;

  ctx.fillStyle = cssColor('#0676FC');
  ctx.fillRect(0, 0, w, h);

  if (!socialsPlatePath2D && typeof Path2D !== 'undefined') {
    socialsPlatePath2D = new Path2D(SOCIALS_PLATE_SVG_PATH);
  }

  const drawChev = (c: CanvasRenderingContext2D, cx: number, cy: number, sizeH: number, scale = 1) => {
    const sh = sizeH * scale;
    const sw = sh * (523.877 / 492.374);
    if (svgs.chevronLeft) {
      c.drawImage(svgs.chevronLeft, cx - sw * 0.5, cy - sh * 0.5, sw, sh);
    }
  };

  const drawLabel = (c: CanvasRenderingContext2D, leftX: number, topY: number, scale = 1) => {
    c.save();
    c.font = '429.351px "GT Standard L Medium", "gtStandard", "Inter", sans-serif';
    c.fillStyle = cssColor('#FFFFFF');
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    const base = lineBaseline(c, 'Socials', 442.23153);
    if (scale !== 1) {
      const cy = topY + 442.23153 * 0.5;
      c.translate(leftX, cy);
      c.scale(scale, scale);
      c.fillText('Socials', 0, base - 442.23153 * 0.5);
    } else {
      c.fillText('Socials', leftX, topY + base);
    }
    c.restore();
  };

  const restArrowX = 237.79 - 61.15 + 523.877 * 0.5; // 438.5785
  const restArrowY = 100 + 492.374 * 0.5;             // 346.187
  const restLabelX = 846 - 61.15;                     // 784.85 (exact 1hgx7fe7_wcp5.js!)
  const restLabelTopY = 100;

  const drawSocialsForeground = (fg: CanvasRenderingContext2D) => {
    // Exact 32px white border (`64` inside clip)
    if (socialsPlatePath2D) {
      fg.save();
      fg.clip(socialsPlatePath2D);
      fg.lineWidth = 64;
      fg.lineJoin = 'round';
      fg.strokeStyle = cssColor('#FFFFFF');
      fg.stroke(socialsPlatePath2D);
      fg.restore();
    }

    fg.save();
    if (socialsPlatePath2D) fg.clip(socialsPlatePath2D);
    fg.beginPath();
    fg.rect(52, 34, W - 86, H - 68);
    fg.clip();

    if (!isAnimating || animTime <= 0 || animTime >= SOCIALS_ANIM_DURATION) {
      drawChev(fg, restArrowX, restArrowY, 492.374, 1);
      drawLabel(fg, restLabelX, restLabelTopY, 1);
    } else {
      const t = animTime;
      if (t < 0.45) {
        const u = cubicBezier(0.94, -0.48, 0.65, 0.98, t / 0.45);
        drawChev(fg, restArrowX - u * 960, restArrowY, 492.374, 1 - 0.2 * u);
      } else if (t >= 0.9) {
        const u = cubicBezier(0.08, 1.3, 0.4, 1, Math.min(1, (t - 0.9) / 0.63));
        drawChev(fg, restArrowX + (1 - u) * 2180, restArrowY, 492.374, 0.8 + 0.2 * u);
      }

      if (t < 0.53) {
        const u = t < 0.08 ? 0 : cubicBezier(0.94, -0.48, 0.65, 0.98, (t - 0.08) / 0.45);
        drawLabel(fg, restLabelX - u * 2180, restLabelTopY, 1 - 0.2 * u);
      } else if (t >= 0.93) {
        const u = cubicBezier(0.08, 1.3, 0.4, 1, Math.min(1, (t - 0.93) / 0.63));
        drawLabel(fg, restLabelX + (1 - u) * 1950, restLabelTopY, 0.8 + 0.2 * u);
      }

      for (let i = 0; i < 4; i++) {
        const start = 0.08 + i * 0.08;
        const localT = (t - start) / 0.9;
        if (localT > 0 && localT < 1) {
          const u = cubicBezier(0.89, 0.03, 0.57, 1, localT);
          const scale = 0.35 + (1.09 - 0.35) * Math.sin(Math.PI * Math.max(0, Math.min(1, u)));
          const x = W + 260 - u * (W + 680);
          drawChev(fg, x, restArrowY, 460, scale);
        }
      }
    }
    fg.restore();
  };

  if (!isAnimating || animTime <= 0 || animTime >= SOCIALS_ANIM_DURATION) {
    // At rest: full 10-step verbatim `applyDepth` with soft 2px blur (runs ONCE!)
    compositeWithApplyDepth(
      ctx,
      w,
      h,
      scaleX,
      scaleY,
      'socials',
      '#0A64B8',
      socialsPlatePath2D ? (c) => c.clip(socialsPlatePath2D!) : null,
      drawSocialsForeground,
      10,
      126,
      2
    );
  } else {
    // During 1.56s active sweep: fast 1-pass crisp offset extrusion (`< 0.5ms` vs 25ms CPU blur!)
    const { fg, fgCtx, ext, extCtx } = getDepthScratch('socials', w, h);
    fgCtx.save();
    fgCtx.setTransform(1, 0, 0, 1, 0, 0);
    fgCtx.clearRect(0, 0, w, h);
    fgCtx.scale(scaleX, scaleY);
    drawSocialsForeground(fgCtx);
    fgCtx.restore();

    const rad = (126 * Math.PI) / 180;
    const dx = -Math.cos(rad) * 10 * scaleX;
    const dy = Math.sin(rad) * 10 * scaleY;
    extCtx.save();
    extCtx.setTransform(1, 0, 0, 1, 0, 0);
    extCtx.globalCompositeOperation = 'source-over';
    extCtx.clearRect(0, 0, w, h);
    extCtx.drawImage(fg, dx, dy);
    extCtx.globalCompositeOperation = 'source-in';
    extCtx.fillStyle = cssColor('#0A64B8');
    extCtx.fillRect(0, 0, w, h);
    extCtx.restore();

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (socialsPlatePath2D) {
      ctx.save();
      ctx.scale(scaleX, scaleY);
      ctx.clip(socialsPlatePath2D);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(ext, 0, 0);
      ctx.restore();
    } else {
      ctx.drawImage(ext, 0, 0);
    }
    ctx.drawImage(fg, 0, 0);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * 2. Exact Yellow "WORK AHEAD" Hexagon (`2313.48 × 1932` native plate space, capped at `2048 × 1710`):
 * - 9 diagonal bars (`width: 165.534, angle: 31°, #2e2e2e @ 0.25`) masked by `/signs/work-ahead-stripe-mask.svg`
 * - Exact `45px` white border + verbatim static walker SVG (at rest) or IK walker (when walking),
 *   raised with verbatim `applyDepth` (`#C27F00`, `10px @ 126°, softness: 2`)!
 */
export function drawWorkAheadHex(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  svgs: LoadedSignSvgs,
  walkCycles: number,
  walkActive: boolean,
  hideBriefcase = false
) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const W = 2313.48;
  const H = 1932;
  const scaleX = w / W;
  const scaleY = h / H;

  ctx.fillStyle = cssColor('#FFB900');
  ctx.fillRect(0, 0, w, h);

  if (!workHexPlatePath2D && typeof Path2D !== 'undefined') {
    workHexPlatePath2D = new Path2D(WORK_AHEAD_PLATE_SVG_PATH);
  }

  // 1. Diagonal bars + White border + Walker raised with verbatim `applyDepth` at rest (`#C27F00` solid 126° extrusion!)
  //    During 14fps interactive walk, use a fast 2-pass sharp offset (0.8ms vs 45ms) so click-to-Work stays 90+ FPS!
  if (!stripeScratch || stripeScratch.width !== w || stripeScratch.height !== h) {
    stripeScratch = document.createElement('canvas');
    stripeScratch.width = w;
    stripeScratch.height = h;
    stripeScratchCtx = getP3Context2D(stripeScratch);
  }
  const sctx = stripeScratchCtx!;
  sctx.save();
  sctx.setTransform(1, 0, 0, 1, 0, 0);
  sctx.clearRect(0, 0, w, h);
  sctx.scale(scaleX, scaleY);

  const period = 366.928;
  const shift = -((walkCycles * period * 2) % period);
  const rad31 = (31 * Math.PI) / 180;

  sctx.fillStyle = cssColor('#2E2E2E');
  sctx.globalAlpha = 0.25;
  for (let i = -2; i < 11; i++) {
    const cx = 325.37 - 73.76 + period * i + shift;
    const cy = 966.156;
    sctx.save();
    sctx.translate(cx, cy);
    sctx.rotate(rad31);
    sctx.fillRect(-165.534 * 0.5, -2595 * 0.5, 165.534, 2595);
    sctx.restore();
  }
  sctx.globalAlpha = 1;

  if (svgs.workStripeMask) {
    sctx.globalCompositeOperation = 'destination-in';
    sctx.drawImage(svgs.workStripeMask, 220.59 - 73.76, 138, 2019.82, 1656);
  } else if (workHexPlatePath2D) {
    sctx.globalCompositeOperation = 'destination-in';
    sctx.save();
    sctx.translate(W * 0.5, H * 0.5);
    sctx.scale(0.88, 0.88);
    sctx.translate(-W * 0.5, -H * 0.5);
    sctx.fillStyle = '#000';
    sctx.fill(workHexPlatePath2D);
    sctx.restore();
  }
  sctx.restore();

  ctx.drawImage(stripeScratch, 0, 0);

  if (!walkActive && !hideBriefcase) {
    compositeWithApplyDepth(
      ctx,
      w,
      h,
      scaleX,
      scaleY,
      'workHex',
      '#C27F00',
      workHexPlatePath2D ? (c) => c.clip(workHexPlatePath2D!) : null,
      (fg) => {
        if (workHexPlatePath2D) {
          fg.save();
          fg.clip(workHexPlatePath2D);
          fg.lineWidth = 90;
          fg.lineJoin = 'round';
          fg.strokeStyle = cssColor('#FFFFFF');
          fg.stroke(workHexPlatePath2D);
          fg.restore();
        }
        if (svgs.workWalker) {
          fg.drawImage(svgs.workWalker, 584.76 - 73.76, 201.33, 1213, 1547);
        } else {
          const pose = figureAt(0);
          fg.save();
          fg.translate(584.76 - 73.76, 201.33);
          drawWalkerOnCanvas(fg, pose, cssColor('#2E2E2E'), cssColor('#FFB900'), { briefcase: true, body: true });
          fg.restore();
        }
      },
      10,
      126,
      2
    );
  } else {
    const qPhase = walkActive ? Math.floor(walkCycles * 14) / 14 : 0;
    const pose = figureAt(qPhase);
    ctx.save();
    ctx.scale(scaleX, scaleY);
    // Clean `#C27F00` depth shadow cast ONLY by `#FFFFFF` border & `#2E2E2E` ink (`outlineColor = null` -> ZERO ugly brown halo!)
    const rad = (126 * Math.PI) / 180;
    const dx = -Math.cos(rad) * 10;
    const dy = Math.sin(rad) * 10;
    if (workHexPlatePath2D) {
      ctx.save();
      ctx.clip(workHexPlatePath2D);
      ctx.save();
      ctx.translate(dx, dy);
      ctx.lineWidth = 90;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = cssColor('#C27F00');
      ctx.stroke(workHexPlatePath2D);
      ctx.restore();
      ctx.lineWidth = 90;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = cssColor('#FFFFFF');
      ctx.stroke(workHexPlatePath2D);
      ctx.restore();
    }
    // Exact `19580` `drawFigure` with per-limb `#C27F00` ink-only shadow on top of clean `#FFB900` halo (ZERO brown outer halo!)
    ctx.save();
    ctx.translate(584.76 - 73.76, 201.33);
    drawWalkerOnCanvas(ctx, pose, cssColor('#2E2E2E'), cssColor('#FFB900'), {
      briefcase: !hideBriefcase,
      body: true,
      inkShadow: { color: cssColor('#C27F00'), dx, dy },
    });
    ctx.restore();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * 3. Exact `2461 × 499` Yellow "WORK AHEAD" Bottom Plate (capped at `2048 × 415`, verbatim `applyDepth` + `lineBaseline`!)
 */
export function createWorkAheadPlateTex(maxAnisotropy = 16): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 415;
  const ctx = getP3Context2D(c);

  const draw = () => {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);

    const W = 2461;
    const H = 499;
    const sx = c.width / W;
    const sy = c.height / H;

    ctx.fillStyle = cssColor('#FFB900');
    ctx.fillRect(0, 0, c.width, c.height);

    const clipPlate = (g: CanvasRenderingContext2D) => {
      g.beginPath();
      g.roundRect(0, 0, W, H, 95);
      g.clip();
    };

    compositeWithApplyDepth(
      ctx,
      c.width,
      c.height,
      sx,
      sy,
      'workPlate',
      '#C27F00',
      clipPlate,
      (fg) => {
        // Exact `45px` white inner stroke (`90` inside clip)
        fg.save();
        clipPlate(fg);
        fg.lineWidth = 90;
        fg.lineJoin = 'round';
        fg.strokeStyle = cssColor('#FFFFFF');
        fg.beginPath();
        fg.roundRect(0, 0, W, H, 95);
        fg.stroke();
        fg.restore();

        // Verbatim `1hgx7fe7_wcp5.js`: `x: 124, y: 79 + lineBaseline('WORK AHEAD', 333.91364), size: 324.188`
        fg.save();
        fg.fillStyle = cssColor('#2E2E2E');
        fg.font = '324.188px "GT Standard L Medium", "gtStandard", "Inter", sans-serif';
        fg.textAlign = 'left';
        fg.textBaseline = 'alphabetic';
        const base = lineBaseline(fg, 'WORK AHEAD', 333.91364);
        fg.fillText('WORK AHEAD', 124, 79 + base);
        fg.restore();
      },
      10,
      126,
      2
    );

    ctx.restore();
  };

  draw();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = DisplayP3ColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;

  ensureFontFace('GT Standard L Medium', '/fonts/gt-standard-l-medium.woff2').then(() => {
    draw();
    tex.needsUpdate = true;
  });
  return tex;
}

export function createCasterAtlas(): {
  texture: THREE.CanvasTexture;
  rects: THREE.Vector4[];
  atlasSize: number;
} {
  // Verbatim high-res padded shadow caster atlas (`hH` in `3_ifbp_bopq9q.js`: 5×512 slots with 64px black guard band -> 4× crisper, 0 mipmap bleed!)
  const SLOT = 512;
  const PAD = 64;
  const CELL = SLOT + PAD * 2; // 640
  const W = CELL * 5;          // 3200
  const H = CELL;              // 640
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#FFFFFF';

  const hasP2D = typeof Path2D !== 'undefined';

  // Slot 0: Mascot SVG plate (`1632×1632`)
  ctx.save();
  ctx.translate(PAD, PAD);
  if (hasP2D) {
    ctx.scale(SLOT / 1632, SLOT / 1632);
    ctx.fill(new Path2D(MASCOT_PLATE_SVG_PATH));
  }
  ctx.restore();

  // Slot 1: Socials SVG plate (`2355.35×703`)
  ctx.save();
  ctx.translate(CELL + PAD, PAD);
  if (hasP2D) {
    ctx.scale(SLOT / 2355.35, SLOT / 703);
    ctx.fill(new Path2D(SOCIALS_PLATE_SVG_PATH));
  }
  ctx.restore();

  // Slot 2: WorkAhead Hex SVG plate (`2313.48×1932`)
  ctx.save();
  ctx.translate(CELL * 2 + PAD, PAD);
  if (hasP2D) {
    ctx.scale(SLOT / 2313.48, SLOT / 1932);
    ctx.fill(new Path2D(WORK_AHEAD_PLATE_SVG_PATH));
  }
  ctx.restore();

  // Slot 3: Status rounded rect (`941×2620, r=173`)
  ctx.save();
  ctx.translate(CELL * 3 + PAD, PAD);
  ctx.scale(SLOT / 941, SLOT / 2620);
  ctx.beginPath();
  ctx.roundRect(0, 0, 941, 2620, 173);
  ctx.fill();
  ctx.restore();

  // Slot 4: WorkAhead bottom plate (`2461×499, r=95`)
  ctx.save();
  ctx.translate(CELL * 4 + PAD, PAD);
  ctx.scale(SLOT / 2461, SLOT / 499);
  ctx.beginPath();
  ctx.roundRect(0, 0, 2461, 499, 95);
  ctx.fill();
  ctx.restore();

  const texture = new THREE.CanvasTexture(c);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;

  const rects = [0, 1, 2, 3, 4].map(
    (idx) => new THREE.Vector4((idx * CELL + PAD) / W, PAD / H, SLOT / W, SLOT / H)
  );
  return { texture, rects, atlasSize: SLOT };
}

/**
 * 4. Exact `aV` Traffic Light Top LED Clock (`fontSize = cell / 0.1 = 10 * cell`, 6 LED rows tall, `colonGap: 0.1 * fontSize`)
 */
interface ClockGlyphBounds {
  left: number;
  right: number;
}
const glyphBoundsCache = new Map<string, ClockGlyphBounds>();

function measureGlyphInkBounds(family: string, ch: string): ClockGlyphBounds {
  const key = `${family}|${ch}`;
  const cached = glyphBoundsCache.get(key);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = 600;
  c.height = 800;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  let minX = Infinity;
  let maxX = -Infinity;
  if (ctx) {
    // Verbatim `3_ifbp_bopq9q.js` `aV`: measure at 400px for exact Bitcount pixel ink bounds!
    ctx.font = `400px "${family}"`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(ch, 100, 600);
    const { data, width } = ctx.getImageData(0, 0, c.width, c.height);
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 128) continue;
      const x = ((i - 3) / 4) % width;
      if (x < minX) minX = x;
      if (x + 1 > maxX) maxX = x + 1;
    }
  }
  const res = Number.isFinite(minX)
    ? { left: (minX - 100) / 400, right: (maxX - 100) / 400 }
    : { left: 0, right: 0.6 };
  glyphBoundsCache.set(key, res);
  return res;
}

export function drawClockMask(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeString: string,
  showColon: boolean
) {
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, h);

  // Verbatim `3_ifbp_bopq9q.js @ 220949` (`grid: { pitch: 0.1, rows: 6 }, colonGap: 0.1`, native 736×736):
  const cell = w / 38;
  const fontSize = cell / 0.1;
  const family = 'Bitcount Single Semibold';
  const parts = timeString.split(':');
  const hh = parts[0] ?? '00';
  const mm = parts[1] ?? '00';

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `${fontSize}px "${family}"`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  const snap = (v: number) => Math.round(v / cell) * cell;
  const b0 = measureGlyphInkBounds(family, '0');
  const bC = measureGlyphInkBounds(family, ':');
  const adv0 = ctx.measureText('0').width;
  const gap = 0.1 * fontSize;

  const colonX = snap(adv0 + b0.right * fontSize + gap - bC.left * fontSize);
  const minutesX = snap(colonX + bC.right * fontSize + gap - b0.left * fontSize);
  const inkLeft = b0.left * fontSize;
  const inkRight = minutesX + adv0 + b0.right * fontSize;

  const hoursX = snap(w * 0.5 - (inkLeft + inkRight) * 0.5);
  const baseY = snap(h * 0.5 + (6 * cell) * 0.5);

  ctx.fillText(hh, hoursX, baseY);
  if (showColon) {
    ctx.fillText(':', hoursX + colonX, baseY);
  }
  ctx.fillText(mm, hoursX + minutesX, baseY);
}

/**
 * 5. Exact Middle Weather LED Lamp (`lamp 1`, `weather.size: 0.8`)
 */
const LOTTIE_CLOUD_V: [number, number][] = [
  [-100.3, -34.328],
  [-0.01, -134.638],
  [100.301, -34.328],
  [100.309, -34.398],
  [184.32, 50.389],
  [134.504, 127.783],
  [100.231, 134.638],
  [-100.35, 134.638],
  [-134.424, 127.685],
  [-184.32, 50.389],
  [-100.29, -34.398],
];
const LOTTIE_CLOUD_I: [number, number][] = [
  [0, 0],
  [-74.067, 0],
  [0, -33.436],
  [0, 0],
  [0, -53.164],
  [29.411, -13.289],
  [9.366, 0],
  [0, 0],
  [12.374, 5.022],
  [0, 34.394],
  [-46.469, 0.418],
];
const LOTTIE_CLOUD_O: [number, number][] = [
  [0, -33.436],
  [74.068, 0],
  [0, 0],
  [46.469, 0.418],
  [0, 34.394],
  [-12.534, 5.022],
  [0, 0],
  [-9.366, 0],
  [-29.411, -13.292],
  [0, -53.164],
  [0, 0],
];

let exactLottieCloudPath: Path2D | null = null;
function getExactLottieCloudPath(): Path2D {
  if (exactLottieCloudPath) return exactLottieCloudPath;
  const p = new Path2D();
  const n = LOTTIE_CLOUD_V.length;
  p.moveTo(LOTTIE_CLOUD_V[0][0], LOTTIE_CLOUD_V[0][1]);
  for (let k = 0; k < n; k++) {
    const next = (k + 1) % n;
    const v0 = LOTTIE_CLOUD_V[k];
    const o0 = LOTTIE_CLOUD_O[k];
    const v1 = LOTTIE_CLOUD_V[next];
    const i1 = LOTTIE_CLOUD_I[next];
    p.bezierCurveTo(v0[0] + o0[0], v0[1] + o0[1], v1[0] + i1[0], v1[1] + i1[1], v1[0], v1[1]);
  }
  p.closePath();
  exactLottieCloudPath = p;
  return p;
}

export function drawWeatherMask(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  _svgs: LoadedSignSvgs,
  time: number,
  condition: 'cloudy' | 'clear' = 'cloudy'
) {
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, h);

  if (condition === 'cloudy') {
    const cloudPath = getExactLottieCloudPath();
    const scale = (w * 0.8) / 512;

    const cycle = (time * 0.35) % 1;
    let swapAngle = 0;
    let scaleDip = 0;
    if (cycle > 0.72) {
      const u = (cycle - 0.72) / 0.28;
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      swapAngle = e * Math.PI;
      scaleDip = Math.sin(Math.PI * u) * 0.16;
    }
    const ca = Math.cos(swapAngle);
    const sa = Math.sin(swapAngle);

    const bob = Math.sin(time * 2.1) * 5;
    const pBackX = -48.5 * ca + 56.2 * sa;
    const pBackY = -48.5 * sa - 56.2 * ca + bob;
    const pFrontX = 46.5 * ca - 17.8 * sa;
    const pFrontY = 46.5 * sa + 17.8 * ca - bob;

    const cScale = 0.94 * (1 - scaleDip);

    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.scale(scale, scale);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawOneCloud = (cx: number, cy: number, occludeBack: boolean) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(cScale, cScale);
      if (occludeBack) {
        ctx.fillStyle = '#000000';
        ctx.fill(cloudPath);
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 48;
        ctx.stroke(cloudPath);
      }
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 30.72;
      ctx.stroke(cloudPath);
      ctx.restore();
    };

    if (pBackY < pFrontY) {
      drawOneCloud(pBackX, pBackY, false);
      drawOneCloud(pFrontX, pFrontY, true);
    } else {
      drawOneCloud(pFrontX, pFrontY, false);
      drawOneCloud(pBackX, pBackY, true);
    }
    ctx.restore();
    return;
  }

  const s = w / 190;
  const pulse = 1 + 0.04 * Math.sin(time * 2.2);
  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  ctx.scale(s, s);
  ctx.rotate(time * 0.35);
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 8.0;
  ctx.beginPath();
  ctx.arc(0, 0, 27 * pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 7.2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const r0 = 42 * pulse;
    const r1 = 58 * pulse;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * 6. Verbatim `aH` / `a0` / `aJ` Bottom Music LED Lamp
 */
const MUSIC_BAR_HEIGHTS = [1, 3, 1, 5, 2, 4, 2, 3, 1].map((v) => v * 1.85);
const MUSIC_BEAT_PATTERN = [1, 2, 1, 4, 2, 3, 1, 6];

function evalVerbatimBeatAJ(barIdx: number, count: number, elapsedSec: number, bpm = 140, depth = 1.35, peak = 2): number {
  const l = count > 1 ? barIdx / (count - 1) : 0.5;
  const s = (bpm / 60) * Math.max(0, elapsedSec);
  const u = s % 4;
  const decay = (t: number, k: number) => Math.exp(-t * k);
  const kick = decay(u, 3) * Math.pow(1 - l, 1.5);
  const snare = (u >= 2 ? decay(u - 2, 2.5) : 0) * (0.35 + 0.65 * Math.sin(Math.PI * l));
  const hat = decay((s + 0.5) % 1, 6) * l * l * 0.6;
  const pat = MUSIC_BEAT_PATTERN[Math.floor(s / 4) % MUSIC_BEAT_PATTERN.length];
  const melody = Math.pow(0.5 - 0.5 * Math.cos(2 * Math.PI * s * pat), 1.5) * Math.exp(-Math.pow((l - 0.3) / 0.3, 2));
  const rawHash = 43758.5453 * Math.sin(127.1 * Math.floor(24 * elapsedSec) + 311.7 * barIdx);
  const jitter = (rawHash - Math.floor(rawHash) - 0.5) * 0.15;
  const energy = Math.min(peak, Math.max(0, 0.12 + 0.9 * kick + 0.7 * snare + hat + 0.85 * melody + jitter));
  return 1 + depth * (energy - 1);
}

const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

function drawArrowHead(ctx: CanvasRenderingContext2D, x: number, y: number, ang: number, armLen: number) {
  ctx.beginPath();
  for (const sgn of [-1, 1]) {
    const a = ang + Math.PI + sgn * (Math.PI / 4);
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * armLen, y + Math.sin(a) * armLen);
  }
  ctx.stroke();
}

export function drawMusicMask(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  time: number,
  marqueeText: string,
  level: 0 | 1 | 2
) {
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#FFFFFF';

  const cell = w / 38;
  const snap = (v: number) => Math.round(v / cell) * cell;
  const cy = snap(h * 0.5);

  const drawEqBars = (elapsed: number, scaleMult: number, growT: number, shrinkT: number) => {
    const cols = MUSIC_BAR_HEIGHTS.length;
    const colW = 2 * cell;
    const gap = 1 * cell;
    const totalW = cols * colW + (cols - 1) * gap;
    const startColX = Math.floor((38 - (cols * 2 + (cols - 1))) / 2) * cell;
    const baseLeft = Number.isFinite(startColX) ? startColX : (w - totalW) * 0.5;

    for (let i = 0; i < cols; i++) {
      const tIn = clamp01((growT - i * 0.05) / 1.0);
      const tOut = clamp01((shrinkT - (cols - 1 - i) * 0.05) / 1.0);
      if (tIn <= 0 || tOut >= 1) continue;
      const env = easeOutCubic(tIn) * (1 - easeOutCubic(tOut));
      const beat = evalVerbatimBeatAJ(i, cols, elapsed, 140, 1.35 * scaleMult, 2.0);
      const hCells = Math.max(1, Math.min(24, Math.round(MUSIC_BAR_HEIGHTS[i] * env * beat * scaleMult)));
      const barH = hCells * cell;
      ctx.fillRect(baseLeft + i * (colW + gap), snap((h - barH) * 0.5), colW, barH);
    }
  };

  if (level > 0) {
    drawEqBars(time, level === 2 ? 1.55 : 1.05, 10, -10);
    return;
  }

  const upper = marqueeText.toUpperCase();
  const fontSize = cell / 0.1;
  ctx.font = `${fontSize}px "Bitcount Single Semibold", "gtStandardMono", monospace`;
  const titleLights = Math.max(18, Math.ceil(ctx.measureText(upper).width / cell));
  const stopCol = Math.round(38 - titleLights - 10);
  const marqueeSpeed = 22;
  const exitPickup = 40;
  const marqueeDur = Math.max(2.6, (38 - stopCol) / marqueeSpeed);
  const clearGap = 0.55;
  const loopStart = marqueeDur + clearGap;
  const loopDur = 1.1;
  const curlDur = 0.35;
  const loopedT = loopStart + loopDur;
  const curledT = loopedT + curlDur;
  const barsInT = curledT + 0.08;
  const barsHeld = 11.0;
  const barsOutT = barsInT + barsHeld;
  const cycleT = barsOutT + 1.0 + 8 * 0.05 + 0.6;

  const v = time % cycleT;
  const wExit = v < marqueeDur ? 0 : v - marqueeDur;
  const titleCol =
    v < marqueeDur
      ? stopCol + Math.ceil((marqueeDur - v) * marqueeSpeed)
      : stopCol - Math.floor(wExit * marqueeSpeed + (exitPickup * wExit * wExit) / 2);

  if (titleCol + titleLights > 0 && v < loopStart + 0.12) {
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(upper, titleCol * cell, cy + cell * 0.35);
  }

  if (v < loopStart) {
    const tipCol = titleCol + titleLights + 1.5 + 7.5;
    const tailCol = tipCol - 7.5;
    if (tailCol < 39 && tipCol > -2) {
      ctx.lineWidth = 1.1 * cell;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tailCol * cell, cy);
      ctx.lineTo(tipCol * cell, cy);
      ctx.stroke();
      drawArrowHead(ctx, tipCol * cell, cy, 0, 3 * cell);
    }
  }

  if (v >= loopStart && v < curledT) {
    const wLoop = v - loopStart;
    const u = clamp01(wLoop / loopDur);
    const easeU = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    const speedNorm = v < loopedT ? (u < 0.5 ? 12 * u * u : 12 * (1 - u) * (1 - u)) : 0;
    const sweepRad = (215 * Math.PI) / 180;
    const rad = w * 0.5 * 0.55;
    const startAng = Math.PI * 0.5;
    const shaftAng = (7.5 * cell) / rad;
    const headAng = startAng - easeU * sweepRad;
    const curlU = v < loopedT ? 0 : easeOutCubic(clamp01((v - loopedT) / curlDur));
    const tailAng = headAng + shaftAng * (1 - curlU);

    const cx = w * 0.5;
    const ccy = h * 0.5;

    ctx.save();
    ctx.lineCap = 'round';
    const smearCells = Math.min(8, ((sweepRad * rad * speedNorm) / loopDur / cell) * 0.12);
    if (smearCells >= 1) {
      const smearAng = (smearCells * cell) / rad;
      ctx.lineWidth = 1.0 * cell;
      ctx.beginPath();
      ctx.arc(cx, ccy, rad, tailAng, tailAng + smearAng, false);
      ctx.stroke();

      let specAng = tailAng + smearAng;
      for (let s = 0; s < 3; s++) {
        specAng += cell / rad;
        const len = ((smearCells * 0.45 * (1 - s / 3)) * cell) / rad;
        if (len < (0.4 * cell) / rad) break;
        ctx.beginPath();
        ctx.arc(cx, ccy, rad, specAng, specAng + len, false);
        ctx.stroke();
        specAng += len;
      }
    }

    if (tailAng > headAng + 0.02) {
      ctx.lineWidth = 1.15 * cell;
      ctx.beginPath();
      ctx.arc(cx, ccy, rad, headAng, tailAng, false);
      ctx.stroke();
    }
    const tipX = cx + Math.cos(headAng) * rad;
    const tipY = ccy + Math.sin(headAng) * rad;
    drawArrowHead(ctx, tipX, tipY, headAng - Math.PI * 0.5, 3 * cell);
    ctx.restore();
  }

  if (v >= barsInT) {
    drawEqBars(v - barsInT, 1.0, v - barsInT, v - barsOutT);
  }
}
