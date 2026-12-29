import React, { useEffect, useRef, useState } from 'react';
import { PortfolioConfig } from '../config/portfolio';
import { cssColor, getP3Context2D } from '../lib/displayP3';
import { pubUrl } from '../lib/assetUrl';
import { soundEngine } from '../lib/sound';
import { subscribeShownTooltip, tooltipShown } from '../lib/tooltipStore';
import { Briefcase3D } from './projects/Briefcase3D';
import { SingleCylinderGallery } from './projects/SingleCylinderGallery';
import { FlatBagPose, SignMetricsBridge } from './street-sign/StreetSignCanvas';
import { WORK_AHEAD_PLATE_SVG_PATH } from './street-sign/svgExtrude';
import { drawWalkerOnCanvas, figureAt } from './street-sign/walkerIk';

interface ProjectsViewProps {
  config: PortfolioConfig;
  open: boolean;
  introDone: boolean;
  onBack: () => void;
  signMetricsRef: React.MutableRefObject<SignMetricsBridge>;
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

const WORK_STRIPE_MASK_PATH =
  'M5.61451 847.879C-1.8715 835.683 -1.87151 820.316 5.61451 808.121L490.539 18.1209C497.45 6.86163 509.713 -1.48179e-07 522.924 0L1496.9 1.09243e-05C1510.11 1.10725e-05 1522.37 6.86165 1529.29 18.1209L2014.21 808.121C2021.7 820.316 2021.7 835.683 2014.21 847.879L1529.29 1637.88C1522.37 1649.14 1510.11 1656 1496.9 1656L522.924 1656C509.713 1656 497.45 1649.14 490.539 1637.88L5.61451 847.879Z';

// Exact `16213` hexagon bitmap dimensions (GPU-textured canvas = 0 vector re-rasterization mid-bloom!)
const HEX_W = 580;
const HEX_H = 484;
const FACE_W = Math.round(0.36 * 2313.48); // 833
const FACE_H = Math.round(0.36 * 1932); // 696

/**
 * Verbatim High-FPS `16213 WorkBackdrop` + `67160 WorkSignFace` & `WorkFlatBag` in Display-P3:
 * - Pre-baked GPU bitmap hexagon canvases (580×484) -> ZERO Skia SVG vector re-rasterization spikes during 3.5× bloom!
 * - Switches cleanly to plain `background: #ffffff` and HIDES canvas layers the instant `grown >= 1`!
 */
const ExactWorkHexBloom: React.FC<{
  open: boolean;
  signMetricsRef: React.MutableRefObject<SignMetricsBridge>;
}> = ({ open, signMetricsRef }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const bgHostRef = useRef<HTMLDivElement>(null);
  const hexWrapRef = useRef<HTMLDivElement>(null);
  const amberCanvasRef = useRef<HTMLCanvasElement>(null);
  const groundCanvasRef = useRef<HTMLCanvasElement>(null);
  const faceCanvasRef = useRef<HTMLCanvasElement>(null);
  const flatBagRef = useRef<HTMLCanvasElement>(null);
  const prevOpenRef = useRef(open);
  const animStateRef = useRef({ grown: 0, opacity: 0, walker: 0, ground: 0 });

  // Pre-bake solid amber & white hexagon bitmaps ONCE at mount (0ms during click bloom!)
  useEffect(() => {
    const hexPath = new Path2D(WORK_AHEAD_PLATE_SVG_PATH);
    const bake = (c: HTMLCanvasElement | null, color: string) => {
      if (!c) return;
      const ctx = getP3Context2D(c);
      ctx.setTransform(HEX_W / 2313.48, 0, 0, HEX_H / 1932, 0, 0);
      ctx.clearRect(0, 0, 2313.48, 1932);
      ctx.fillStyle = cssColor(color);
      ctx.fill(hexPath);
    };
    bake(amberCanvasRef.current, '#ffb900');
    bake(groundCanvasRef.current, '#ffffff');
  }, []);

  useEffect(() => {
    const c = faceCanvasRef.current;
    if (!c) return;
    const ctx = getP3Context2D(c);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.scale(0.36, 0.36);

    ctx.save();
    ctx.translate(220.59 - 73.76, 138);
    ctx.clip(new Path2D(WORK_STRIPE_MASK_PATH));
    ctx.translate(-(220.59 - 73.76), -138);
    ctx.beginPath();
    const rad31 = (31 * Math.PI) / 180;
    const cs = Math.cos(rad31);
    const sn = Math.sin(rad31);
    for (let i = 0; i < 9; i++) {
      const cx = 251.61 + 366.928 * i;
      const pts: [number, number][] = [
        [-82.767, -1297.501],
        [82.767, -1297.501],
        [82.767, 1297.501],
        [-82.767, 1297.501],
      ];
      pts.forEach(([px, py], idx) => {
        const rx = cx + px * cs - py * sn;
        const ry = 966.156 + px * sn + py * cs;
        if (idx === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      });
      ctx.closePath();
    }
    ctx.fillStyle = cssColor('rgb(199, 139, 0)');
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(511, 201.33);
    drawWalkerOnCanvas(ctx, figureAt(0), cssColor('#2e2e2e'), cssColor('#ffb900'), { briefcase: false, body: true });
    ctx.restore();
  }, []);

  useEffect(() => {
    const c = flatBagRef.current;
    if (!c) return;
    const ctx = getP3Context2D(c);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.save();
    ctx.translate(40, -660);
    drawWalkerOnCanvas(ctx, figureAt(0), cssColor('#2e2e2e'), cssColor('#ffb900'), { briefcase: true, body: false });
    ctx.restore();

    signMetricsRef.current.layFlatBag = (pose: FlatBagPose | null) => {
      const el = flatBagRef.current;
      if (!el) return;
      if (!pose || pose.opacity <= 0.001) {
        el.style.visibility = 'hidden';
        el.style.opacity = '0';
      } else {
        el.style.visibility = 'visible';
        el.style.opacity = pose.opacity.toFixed(3);
        el.style.transform = pose.transform;
      }
    };
    return () => {
      signMetricsRef.current.layFlatBag = undefined;
    };
  }, [signMetricsRef]);

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (open === wasOpen) return;

    const wrap = wrapRef.current;
    const bgHost = bgHostRef.current;
    const hexWrap = hexWrapRef.current;
    const amberLayer = amberCanvasRef.current;
    const groundLayer = groundCanvasRef.current;
    const faceCanvas = faceCanvasRef.current;
    if (!wrap || !bgHost || !hexWrap || !amberLayer || !groundLayer || !faceCanvas) return;

    const cachedQuad = signMetricsRef.current.measureHexagon();
    const vpW = window.innerWidth;
    const vpH = window.innerHeight;
    const initState = { ...animStateRef.current };
    const startMs = performance.now();
    const groundCss = cssColor('#ffffff');

    const OPEN_DELAY = 0.03;
    const OPEN_BLOOM = 0.88;
    const CLOSE_BLOOM = 0.72;
    const CLOSE_LANDS = 0.652;
    const CLOSE_FADE = 0.14;
    const smooth = (v: number) => {
      const c = Math.max(0, Math.min(1, v));
      return c * c * (3 - 2 * c);
    };

    wrap.style.visibility = 'visible';
    let raf = 0;

    const tick = (nowMs: number) => {
      const elapsed = Math.max(0, (nowMs - startMs) / 1000);
      const st = animStateRef.current;
      let done = false;

      if (open) {
        const u = Math.max(0, Math.min(1, (elapsed - OPEN_DELAY) / OPEN_BLOOM));
        st.grown = initState.grown + (1 - initState.grown) * cubicBezier(0.32, 0.72, 0, 1, u);
        st.opacity = Math.max(initState.opacity, smooth((elapsed - OPEN_DELAY) / 0.16));
        st.walker = Math.max(0, Math.min(1, initState.walker - elapsed / 0.12));
        st.ground = initState.opacity === 0 ? 1 : Math.max(0, Math.min(1, initState.ground + elapsed / 0.12));
        done = u >= 1;
      } else {
        const u = Math.max(0, Math.min(1, elapsed / CLOSE_BLOOM));
        const fadeU = Math.max(0, Math.min(1, (elapsed - CLOSE_LANDS) / CLOSE_FADE));
        st.grown = initState.grown * (1 - cubicBezier(0.4, 0, 0.2, 1, u));
        st.opacity = initState.opacity * (1 - smooth(fadeU));
        st.walker = Math.max(0, Math.min(1, initState.walker + elapsed / 0.12));
        st.ground = Math.max(
          Math.min(initState.ground, smooth((st.grown - 0.5) / (0.94 - 0.5))),
          initState.ground - elapsed / 0.12
        );
        done = u >= 1 && fadeU >= 1;
      }

      if (st.opacity <= 0.001) {
        wrap.style.visibility = 'hidden';
        bgHost.style.opacity = '0';
        bgHost.style.background = 'transparent';
        hexWrap.style.visibility = 'hidden';
        faceCanvas.style.visibility = 'hidden';
        faceCanvas.style.opacity = '0';
        if (!done) raf = requestAnimationFrame(tick);
        return;
      }

      wrap.style.visibility = 'visible';
      bgHost.style.opacity = st.opacity >= 0.9995 ? '1' : st.opacity.toFixed(3);

      // Verbatim `16213` fast path when fully bloomed: hide hex layers & paint plain solid background!
      if (st.grown >= 1) {
        bgHost.style.background = groundCss;
        hexWrap.style.visibility = 'hidden';
        faceCanvas.style.visibility = 'hidden';
        faceCanvas.style.opacity = '0';
        return;
      }

      bgHost.style.background = 'transparent';
      hexWrap.style.visibility = 'visible';

      // Reuse cachedQuad during open (zero per-frame 3D matrixWorld traversal!); exact 100% scale (no 0.92 shrink!)
      const liveQuad = open ? cachedQuad : signMetricsRef.current.measureHexagon() ?? cachedQuad;
      const cx0 = liveQuad ? liveQuad.x : vpW * 0.74;
      const cy0 = liveQuad ? liveQuad.y : vpH * 0.52;
      const ax0 = liveQuad ? liveQuad.acrossX : 260;
      const ay0 = liveQuad ? liveQuad.acrossY : 0;
      const dx0 = liveQuad ? liveQuad.downX : 0;
      const dy0 = liveQuad ? liveQuad.downY : 220;

      const baseW = Math.max(80, Math.hypot(ax0, ay0));
      const baseH = Math.max(80, Math.hypot(dx0, dy0));
      const minRadius = 0.46 * Math.min(baseW, baseH);
      const maxCornerDist =
        Math.hypot(Math.max(Math.abs(cx0 - vpW * 0.5), Math.abs(vpW - cx0)), Math.max(cy0, vpH - cy0)) + 24;
      const fullScale = Math.max(2.2, maxCornerDist / minRadius);
      const fullW = baseW * fullScale;
      const fullH = baseH * fullScale;

      const n = st.grown;
      const invN = 1 - n;
      const ax = ax0 * invN + fullW * n;
      const ay = ay0 * invN;
      const dx = dx0 * invN;
      const dy = dy0 * invN + fullH * n;

      const tx = cx0 - 0.5 * (ax + dx);
      const ty = cy0 - 0.5 * (ay + dy);
      hexWrap.style.transform = `matrix(${(ax / HEX_W).toFixed(5)}, ${(ay / HEX_W).toFixed(5)}, ${(dx / HEX_H).toFixed(5)}, ${(dy / HEX_H).toFixed(5)}, ${tx.toFixed(2)}, ${ty.toFixed(2)})`;
      groundLayer.style.opacity = st.ground.toFixed(3);
      const showAmber = st.ground < 0.999;
      amberLayer.style.opacity = showAmber ? '1' : '0';
      amberLayer.style.visibility = showAmber ? 'visible' : 'hidden';

      const faceAlpha = st.walker * smooth((0.9 - n) / (0.9 - 0.3));
      if (faceAlpha > 0.001) {
        faceCanvas.style.visibility = 'visible';
        faceCanvas.style.opacity = faceAlpha.toFixed(3);
        faceCanvas.style.transform = `matrix(${(ax / FACE_W).toFixed(5)}, ${(ay / FACE_W).toFixed(5)}, ${(dx / FACE_H).toFixed(5)}, ${(dy / FACE_H).toFixed(5)}, ${tx.toFixed(2)}, ${ty.toFixed(2)})`;
      } else {
        faceCanvas.style.visibility = 'hidden';
        faceCanvas.style.opacity = '0';
      }

      if (!done) {
        raf = requestAnimationFrame(tick);
      } else if (open) {
        bgHost.style.background = groundCss;
        hexWrap.style.visibility = 'hidden';
        faceCanvas.style.visibility = 'hidden';
        faceCanvas.style.opacity = '0';
      } else {
        wrap.style.visibility = 'hidden';
        bgHost.style.opacity = '0';
        hexWrap.style.visibility = 'hidden';
        faceCanvas.style.visibility = 'hidden';
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open, signMetricsRef]);

  const splitShift = open ? 72 : 50;
  const splitTrans = open
    ? 'transform 1.2s cubic-bezier(0.22, 1, 0.36, 1) 0.14s'
    : 'transform 0.86s cubic-bezier(0.22, 1, 0.36, 1)';
  const shadowTrans = open ? 'opacity 0.42s ease-out 0.2s' : 'opacity 0.28s ease-out';

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      style={{ visibility: 'hidden' }}
      className="pointer-events-none fixed inset-0 z-[4] overflow-hidden"
    >
      <div
        style={{ transform: `translate3d(${splitShift}%, 0, 0)`, transition: splitTrans }}
        className="absolute inset-0 overflow-hidden"
      >
        <div
          style={{ transform: `translate3d(${-splitShift}%, 0, 0)`, transition: splitTrans }}
          className="absolute inset-0"
        >
          <div ref={bgHostRef} className="absolute inset-0" style={{ background: 'transparent', opacity: 0 }}>
            <div
              ref={hexWrapRef}
              style={{ width: HEX_W, height: HEX_H, visibility: 'hidden', willChange: 'transform' }}
              className="absolute left-0 top-0 origin-top-left"
            >
              <canvas
                ref={amberCanvasRef}
                width={HEX_W}
                height={HEX_H}
                className="absolute inset-0 block size-full"
              />
              <canvas
                ref={groundCanvasRef}
                width={HEX_W}
                height={HEX_H}
                style={{ opacity: 0, willChange: 'opacity' }}
                className="absolute inset-0 block size-full"
              />
            </div>
            <canvas
              ref={faceCanvasRef}
              width={FACE_W}
              height={FACE_H}
              style={{ width: FACE_W, height: FACE_H, opacity: 0, visibility: 'hidden' }}
              className="absolute left-0 top-0 origin-top-left"
            />
            <canvas
              ref={flatBagRef}
              width={640}
              height={660}
              style={{ opacity: 0, visibility: 'hidden' }}
              className="absolute left-0 top-0 origin-top-left"
            />
          </div>
        </div>
        <div
          style={{
            boxShadow: '20px 0 30px 0 hsl(219deg 25.3005% 3.6358% / 0.03)',
            opacity: open ? 1 : 0,
            transition: shadowTrans,
          }}
          className="absolute -inset-y-10 -left-10 hidden w-10 wide:block"
        />
      </div>
    </div>
  );
};

/** Verbatim `4327` `y()` Back cursor pill */
const BackCursorPill: React.FC<{ active: boolean }> = ({ active }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const mouseRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      mouseRef.current.x = e.clientX;
      mouseRef.current.y = e.clientY;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || !active) return;
    const halfW = el.offsetWidth / 2;
    const target = () => ({
      x: Math.min(mouseRef.current.x, window.innerWidth - 12 - halfW),
      y: mouseRef.current.y + 24,
    });
    const cur = target();
    let prev = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = target();
      const alpha = 1 - Math.exp(-Math.max(now - prev, 0) / 1000 / 0.04);
      prev = now;
      cur.x += (t.x - cur.x) * alpha;
      cur.y += (t.y - cur.y) * alpha;
      el.style.transform = `translate3d(${(cur.x - halfW).toFixed(2)}px, ${cur.y.toFixed(2)}px, 0)`;
      raf = requestAnimationFrame(tick);
    };
    tick(prev);
    return () => cancelAnimationFrame(raf);
  }, [active]);

  const ease = 'cubic-bezier(0.23, 1, 0.32, 1)';
  return (
    <div ref={wrapRef} aria-hidden="true" className="pointer-events-none fixed left-0 top-0 z-[12]">
      <div
        className="whitespace-nowrap rounded-full px-[14px] py-[8px] font-inter text-[16px] font-medium leading-[1.2] tracking-[-0.015em] text-white"
        style={{
          background: 'rgb(25 25 25)',
          boxShadow: '0 8px 24px -4px rgba(0, 0, 0, 0.25), 0 2px 6px -1px rgba(0, 0, 0, 0.15)',
          transformOrigin: '50% -24px',
          opacity: active ? 1 : 0,
          transform: active ? 'none' : 'scale(0.9)',
          visibility: active ? 'visible' : 'hidden',
          transition: active
            ? `opacity 160ms ${ease}, transform 220ms ${ease}`
            : 'opacity 100ms ease-out, transform 100ms ease-out, visibility 0s linear 100ms',
        }}
      >
        Back
      </div>
    </div>
  );
};

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  config,
  open,
  introDone,
  onBack,
  signMetricsRef,
}) => {
  const { projects } = config;
  const workCurtainRef = useRef<HTMLDivElement>(null);
  const workIndexRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sectionMapRef = useRef<Record<string, HTMLElement | null>>({});
  const scrollTopRef = useRef(0);
  const openAtRef = useRef(0);
  const tocLockUntilRef = useRef(0);
  const activeIdxRef = useRef(0);

  const [activeIdx, setActiveIdx] = useState(0);
  const [briefcaseHovered, setBriefcaseHovered] = useState(false);
  const [visiblePanel, setVisiblePanel] = useState(open);
  const [prewarmed, setPrewarmed] = useState(false);

  // Verbatim `16213` / `43910` idle + hover pre-warm: mount & warm WebGL BEFORE click so click = 0ms stall!
  useEffect(() => {
    if (prewarmed) return;
    if (open || tooltipShown() === 'work') {
      setPrewarmed(true);
      return;
    }
    const unsubHover = subscribeShownTooltip(() => {
      if (tooltipShown() === 'work') setPrewarmed(true);
    });
    if (!introDone) return unsubHover;
    let idleId: number | null = null;
    let timerId: number | null = null;
    const trigger = () => setPrewarmed(true);
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      idleId = w.requestIdleCallback(trigger, { timeout: 350 });
    } else {
      timerId = window.setTimeout(trigger, 140);
    }
    return () => {
      unsubHover();
      if (idleId !== null && typeof w.cancelIdleCallback === 'function') w.cancelIdleCallback(idleId);
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [introDone, open, prewarmed]);

  useEffect(() => {
    const el = workCurtainRef.current;
    const idxEl = workIndexRef.current;
    if (el) {
      if (open) el.removeAttribute('inert');
      else el.setAttribute('inert', '');
    }
    if (idxEl) {
      if (open) idxEl.removeAttribute('inert');
      else idxEl.setAttribute('inert', '');
    }
    if (open) {
      openAtRef.current = performance.now();
      setVisiblePanel(true);
      setActiveIdx(0);
      activeIdxRef.current = 0;
      if (scrollRef.current) {
        scrollRef.current.scrollTop = 0;
        scrollTopRef.current = 0;
        // Auto-focus scroll container so arrow keys / Spacebar scroll immediately!
        window.requestAnimationFrame(() => scrollRef.current?.focus({ preventScroll: true }));
      }
    } else {
      setBriefcaseHovered(false);
      const t = window.setTimeout(() => setVisiblePanel(false), 440);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  useEffect(() => {
    const root = scrollRef.current;
    if (!root || !open) return;

    const onScroll = () => {
      const y = root.scrollTop;
      scrollTopRef.current = y;
      // Skip intermediate TOC highlights & notch sounds while programmatic smooth scroll from TOC click is running!
      if (performance.now() < tocLockUntilRef.current) return;
      const viewH = root.clientHeight || 1;
      const maxScroll = Math.max(1, root.scrollHeight - viewH);
      const bottomProgress = Math.max(0, Math.min(1, 1 - (maxScroll - y) / (0.5 * viewH)));
      const probeY = y + viewH * (0.4 + 0.6 * bottomProgress);

      let found = 0;
      for (let i = 0; i < projects.length; i++) {
        const el = sectionMapRef.current[projects[i].id];
        if (el && el.offsetTop <= probeY) found = i;
      }
      if (found !== activeIdxRef.current) {
        activeIdxRef.current = found;
        setActiveIdx(found);
        if (performance.now() - openAtRef.current > 400) {
          soundEngine.playNotch(found);
        }
      }
    };

    root.addEventListener('scroll', onScroll, { passive: true });
    return () => root.removeEventListener('scroll', onScroll);
  }, [projects, open]);

  const handleBack = () => {
    soundEngine.playClose();
    onBack();
  };

  const M = open ? 72 : 50;
  const splitTrans = open
    ? 'transform 1.2s cubic-bezier(0.22, 1, 0.36, 1) 0.14s'
    : 'transform 0.86s cubic-bezier(0.22, 1, 0.36, 1)';
  const easeOutQuint = 'cubic-bezier(0.23, 1, 0.32, 1)';
  const galleryMounted = prewarmed || visiblePanel || open;

  const tocItemStyle = (idx: number): React.CSSProperties => {
    const delay = 0.5 + 0.03 * idx;
    return {
      opacity: open ? 1 : 0,
      transform: open ? 'none' : 'translateY(10px)',
      transition: open
        ? `opacity 0.5s ${easeOutQuint} ${delay}s, transform 0.5s ${easeOutQuint} ${delay}s`
        : 'opacity 0.12s ease-out, transform 0s linear 0.12s',
    };
  };

  return (
    <>
      <ExactWorkHexBloom open={open} signMetricsRef={signMetricsRef} />

      <Briefcase3D
        open={open}
        prewarm={prewarmed}
        entriesCount={projects.length}
        signMetricsRef={signMetricsRef}
        scrollTopRef={scrollTopRef}
        hovered={briefcaseHovered}
        onHoverChange={setBriefcaseHovered}
        onClick={handleBack}
      />

      {/* Verbatim `43910 WorkColumn` Left 72% counter-translated clip curtain (`z-[11]`) */}
      <div
        ref={workCurtainRef}
        style={{
          visibility: visiblePanel ? 'visible' : 'hidden',
          transform: `translate3d(${(M - 100).toFixed(4)}%, 0, 0)`,
          transition: splitTrans,
          willChange: galleryMounted ? 'transform' : undefined,
        }}
        className="pointer-events-none absolute inset-0 z-[11] overflow-clip"
      >
        <div
          style={{
            transform: `translate3d(${(100 - M).toFixed(4)}%, 0, 0)`,
            transition: splitTrans,
            willChange: galleryMounted ? 'transform' : undefined,
          }}
          className="absolute inset-0"
        >
          <div
            style={{
              width: '72%',
              pointerEvents: open ? 'auto' : 'none',
            }}
            className="absolute inset-y-0 left-0 max-wide:w-full"
          >
            <div
              aria-hidden="true"
              style={{
                opacity: open ? 1 : 0,
                transition: open ? `opacity 0.24s ${easeOutQuint} 0.12s` : 'opacity 0.24s ease-out 0.14s',
                willChange: galleryMounted ? 'opacity' : undefined,
              }}
              className="absolute inset-0 bg-white"
            />

            <div
              ref={scrollRef}
              tabIndex={-1}
              style={{
                opacity: open ? 1 : 0,
                transition: open ? 'opacity 0.12s ease-out' : 'opacity 0.2s ease-out',
                contain: 'strict',
                willChange: galleryMounted ? 'opacity' : undefined,
              }}
              className="no-scrollbar sticky top-0 h-dvh max-h-full overflow-y-auto overscroll-contain font-inter outline-none"
            >
              {galleryMounted && (
                <SingleCylinderGallery
                  projects={projects}
                  open={open}
                  scrollContainerRef={scrollRef}
                  sectionMapRef={sectionMapRef}
                  header={
                    <header className="relative z-[1] flex items-center gap-6 px-(--gutter) wide:pr-[124px]">
                      <div
                        className="hidden shrink-0 wide:flex"
                        style={{
                          opacity: open ? 1 : 0,
                          transform: open ? 'none' : 'scale(0.8)',
                          transition: open
                            ? `transform 0.5s ${easeOutQuint} 0.22s, opacity 0.3s ease-out 0.22s`
                            : 'transform 0s linear 0.22s, opacity 0s linear 0.22s',
                        }}
                      >
                        <button
                          type="button"
                          aria-label="Back"
                          onClick={handleBack}
                          className="flex shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#f5f5f5] p-2 transition-[background-color,scale] duration-150 ease-out hover:bg-[#ebebeb] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111] active:scale-[0.96]"
                        >
                          <img src={pubUrl('/work/chevron-left.svg')} alt="" width={20} height={20} className="block size-5" />
                        </button>
                      </div>
                      <div className="-mb-[0.2em] -mt-[0.1em] overflow-clip pb-[0.2em] pt-[0.1em]">
                        <div
                          className="flex"
                          style={{
                            opacity: open ? 1 : 0,
                            transform: open ? 'none' : 'translate3d(0, 108%, 0)',
                            transition: open
                              ? 'transform 1.1s cubic-bezier(0.2, 0.8, 0.2, 1) 0.12s, opacity 0.3s ease-out 0.12s'
                              : 'transform 0s linear 0.22s, opacity 0s linear 0.22s',
                          }}
                        >
                          <h1
                            data-selectable="true"
                            className="display whitespace-nowrap text-[clamp(24px,7.2vw,34px)] font-medium leading-[46px] tracking-[-0.0263em] text-[#111] wide:text-[38px] wide:tracking-[-1px]"
                          >
                            Projects &amp; Work.
                          </h1>
                        </div>
                      </div>
                    </header>
                  }
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Verbatim `12326 WorkIndex` Right 28% Sticky Sidebar (`z-[6]`, `inert` when closed!) */}
      <div
        ref={workIndexRef}
        onWheel={(e) => {
          if (e.ctrlKey || !open || !scrollRef.current) return;
          const mult = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
          scrollRef.current.scrollBy({ top: e.deltaY * mult, behavior: 'instant' });
        }}
        style={{
          width: '28%',
          pointerEvents: open ? 'auto' : 'none',
          color: '#2e2e2e',
        }}
        className="absolute inset-y-0 right-0 z-[6] hidden font-inter wide:block"
      >
        <nav
          aria-label="Work"
          style={{ paddingBottom: 86 }}
          className="sticky top-0 hidden h-dvh flex-col justify-end px-[clamp(20px,11.5%,48px)] [@media(min-height:680px)_and_(min-width:893px)]:flex"
        >
          <ul className="relative text-[15px] font-medium leading-[18px] tracking-[-0.23px]">
            <li aria-hidden="true" style={{ ...tocItemStyle(0), width: 2 }} className="pointer-events-none absolute inset-y-0 left-0">
              <div className="absolute inset-0 bg-current opacity-20" />
              <div
                style={{
                  height: 32,
                  transform: `translateY(${activeIdx * 32}px)`,
                  transition: open ? `transform 260ms ${easeOutQuint}` : 'none',
                }}
                className="absolute inset-x-0 top-0 bg-current"
              />
            </li>
            {projects.map((p, idx) => (
              <li key={p.id} style={tocItemStyle(idx)}>
                <button
                  type="button"
                  aria-current={idx === activeIdx ? 'location' : undefined}
                  onClick={() => {
                    const t = sectionMapRef.current[p.id];
                    if (!t || !scrollRef.current) return;
                    soundEngine.playNotch(idx);
                    activeIdxRef.current = idx;
                    setActiveIdx(idx);
                    tocLockUntilRef.current = performance.now() + 700;
                    scrollRef.current.scrollTo({ top: idx === 0 ? 0 : Math.max(0, t.offsetTop - 86), behavior: 'smooth' });
                  }}
                  style={{ height: 32 }}
                  className={`flex w-full cursor-pointer items-center justify-between gap-4 rounded-md pl-[18px] text-left transition-[opacity] duration-150 ease-out hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2e2e2e] ${
                    idx === activeIdx ? 'opacity-100' : 'opacity-45'
                  }`}
                >
                  <span className="truncate">{p.title}</span>
                  <span className="tabular-nums" aria-label={`${p.count} pieces`}>
                    {p.count}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <BackCursorPill active={open && briefcaseHovered} />
    </>
  );
};
