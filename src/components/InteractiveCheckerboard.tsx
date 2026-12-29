import React, { useEffect, useRef } from 'react';

export interface CheckerCameraSignal {
  /** Target pixel displacement from resting camera projection + intro spin */
  x: number;
  y: number;
  /** Target uniform scale around origin (clamped 0.6..3) */
  scale: number;
  originX: number;
  originY: number;
  /** Synchronous single-rAF step hook driven directly by StreetSignCanvas (verbatim `placeBackdrop` architecture!) */
  step?: (dt: number) => void;
}

interface InteractiveCheckerboardProps {
  /** Mutable ref written by the 3D camera controller (depth=3.5, spin=150) */
  signalRef: React.MutableRefObject<CheckerCameraSignal>;
  /** Pause RAF & canvas redraws while Work view covers the checkerboard */
  paused?: boolean;
}

// Precomputed 513-entry LUT: a[i] = tan(u) / u for u = (i / 512) * 1.2 (exact module 51405 in 1hgx7fe7_wcp5.js)
const LUT_STEPS = 512;
const MAX_U = 1.2;
const TAN_MAX_U = Math.tan(MAX_U);
const INV_U_SCALE = LUT_STEPS / MAX_U;
const TAN_LUT = new Float64Array(LUT_STEPS + 1);
TAN_LUT[0] = 1;
for (let i = 1; i <= LUT_STEPS; i++) {
  const u = (i / LUT_STEPS) * MAX_U;
  TAN_LUT[i] = Math.tan(u) / u;
}

function lookupBarrelFactor(dist: number, v: number): number {
  if (dist === 0) return 1;
  const e = dist / v;
  if (e >= MAX_U) return (v * TAN_MAX_U) / dist;
  const idx = e * INV_U_SCALE;
  const i0 = Math.floor(idx);
  const frac = idx - i0;
  return TAN_LUT[i0] + (TAN_LUT[i0 + 1] - TAN_LUT[i0]) * frac;
}

/**
 * 1:1 Source-Level Replica of teki.gg's `drawChecker` (`module 51405` + `function L` in `3_ifbp_bopq9q.js`):
 * - Pre-allocated vertex Float32Arrays (zero GC pressure!)
 * - Exact `tan(u)/u` spherical projection + 240Hz critically damped spring (settle: 1, bounce: 0.4)
 * - Zero canvas redraws when settled (`key === lastKey`)
 */
export const InteractiveCheckerboard: React.FC<InteractiveCheckerboardProps> = ({ signalRef, paused = false }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const COLOR1 = '#f9f9fb';
    const COLOR2 = '#ffffff';
    const SQUARE = 60;
    const RADIUS = 1.9;
    const SETTLE = 1.0;
    const BOUNCE = 0.4;
    const OMEGA = (2 * Math.PI) / SETTLE;
    const OMEGA2 = OMEGA * OMEGA;
    const DAMPING = 2 * (1 - Math.max(0, Math.min(0.95, BOUNCE))) * OMEGA;
    const SUBSTEP = 1 / 240;

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let S = 640;
    let M = 800;

    // Reusable typed buffers (zero per-frame heap allocation)
    let bufCap = 0;
    let vx = new Float32Array(0);
    let vy = new Float32Array(0);

    const pos = [0, 0, 1];
    const vel = [0, 0, 0];
    let lastKey = '';

    const drawChecker = (stateX: number, stateY: number, scale: number, originX: number, originY: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = COLOR1;
      ctx.fillRect(0, 0, S, M);

      const cx = S * 0.5;
      const cy = M * 0.5;
      const v = Math.hypot(S * 0.5, cy) * Math.max(RADIUS, 0.1);

      const T = -v * Math.atan(cx / v);
      const E = v * Math.atan((S - cx) / v);
      const L = -v * Math.atan(cy / v);
      const P = v * Math.atan((M - cy) / v);

      const W = Math.max(SQUARE, 2) * scale;
      const A = originX * (1 - scale) + stateX - cx;
      const O = originY * (1 - scale) + stateY - cy;

      const B = Math.floor((T - A) / W);
      const R = Math.ceil((E - A) / W);
      const F = Math.floor((L - O) / W);
      const C = Math.ceil((P - O) / W);

      const colCount = R - B + 1;
      const rowCount = C - F + 1;
      if (colCount <= 1 || rowCount <= 1) return;

      const needed = colCount * rowCount;
      if (needed > bufCap) {
        bufCap = needed + 128;
        vx = new Float32Array(bufCap);
        vy = new Float32Array(bufCap);
      }

      for (let ri = 0; ri < rowCount; ri++) {
        const t = O + (F + ri) * W;
        const rowOff = ri * colCount;
        for (let ci = 0; ci < colCount; ci++) {
          const r = A + (B + ci) * W;
          const dist = Math.hypot(r, t);
          const factor = lookupBarrelFactor(dist, v);
          vx[rowOff + ci] = cx + r * factor;
          vy[rowOff + ci] = cy + t * factor;
        }
      }

      ctx.beginPath();
      for (let ri = 0; ri < rowCount - 1; ri++) {
        const r0 = ri * colCount;
        const r1 = (ri + 1) * colCount;
        const parityRow = (B + F + ri) & 1;
        for (let ci = parityRow; ci < colCount - 1; ci += 2) {
          const x0 = vx[r0 + ci];
          const x1 = vx[r0 + ci + 1];
          const x2 = vx[r1 + ci + 1];
          const x3 = vx[r1 + ci];
          if ((x0 < 0 && x1 < 0 && x2 < 0 && x3 < 0) || (x0 > S && x1 > S && x2 > S && x3 > S)) continue;
          const y0 = vy[r0 + ci];
          const y1 = vy[r0 + ci + 1];
          const y2 = vy[r1 + ci + 1];
          const y3 = vy[r1 + ci];
          if ((y0 < 0 && y1 < 0 && y2 < 0 && y3 < 0) || (y0 > M && y1 > M && y2 > M && y3 > M)) continue;
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.lineTo(x3, y3);
          ctx.closePath();
        }
      }
      ctx.fillStyle = COLOR2;
      ctx.fill();
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      S = Math.max(1, Math.round(rect.width));
      M = Math.max(1, Math.round(rect.height));
      canvas.width = Math.round(S * dpr);
      canvas.height = Math.round(M * dpr);
      lastKey = '';
      drawChecker(0, 0, 1, S * 0.5, M * 0.5);
    };

    const stepAndDraw = (dtRaw: number) => {
      if (pausedRef.current) return;
      const dt = Math.min(0.05, Math.max(0.0001, dtRaw));
      const sig = signalRef.current;
      const tx = sig.x;
      const ty = sig.y;
      const ts = Math.max(0.6, Math.min(3, sig.scale));

      const moving =
        Math.abs(tx - pos[0]) > 0.15 ||
        Math.abs(ty - pos[1]) > 0.15 ||
        Math.abs(ts - pos[2]) > 2e-4 ||
        Math.abs(vel[0]) > 2 ||
        Math.abs(vel[1]) > 2 ||
        Math.abs(vel[2]) > 0.004;

      if (moving) {
        let remaining = dt;
        while (remaining > 0) {
          const step = Math.min(remaining, SUBSTEP);
          remaining -= step;

          const ax = (tx - pos[0]) * OMEGA2;
          vel[0] += (ax - vel[0] * DAMPING) * step;
          pos[0] += vel[0] * step;

          const ay = (ty - pos[1]) * OMEGA2;
          vel[1] += (ay - vel[1] * DAMPING) * step;
          pos[1] += vel[1] * step;

          const as = (ts - pos[2]) * OMEGA2;
          vel[2] += (as - vel[2] * DAMPING) * step;
          pos[2] += vel[2] * step;
        }

        if (Math.abs(tx - pos[0]) <= 0.15 && Math.abs(vel[0]) <= 2) {
          pos[0] = tx;
          vel[0] = 0;
        }
        if (Math.abs(ty - pos[1]) <= 0.15 && Math.abs(vel[1]) <= 2) {
          pos[1] = ty;
          vel[1] = 0;
        }
        if (Math.abs(ts - pos[2]) <= 2e-4 && Math.abs(vel[2]) <= 0.004) {
          pos[2] = ts;
          vel[2] = 0;
        }
      }

      const scale = Math.max(0.6, Math.min(3, pos[2]));
      const period = 2 * SQUARE * scale;
      // Quantize to 0.25px so imperceptible spring tails never trigger redundant 1440×1800 GPU redraws
      const qx = Math.round((pos[0] - Math.round(pos[0] / period) * period) * 4) / 4;
      const qy = Math.round((pos[1] - Math.round(pos[1] / period) * period) * 4) / 4;
      const qs = Math.round(scale * 4000) / 4000;
      const ox = Math.round(sig.originX || S * 0.5);
      const oy = Math.round(sig.originY || M * 0.5);

      const key = `${qx}|${qy}|${qs}|${ox}|${oy}`;
      if (key !== lastKey) {
        lastKey = key;
        drawChecker(qx, qy, qs, ox, oy);
      }
    };

    resize();
    const roWake = new ResizeObserver(resize);
    roWake.observe(canvas);
    signalRef.current.step = stepAndDraw;

    return () => {
      roWake.disconnect();
      if (signalRef.current.step === stepAndDraw) {
        signalRef.current.step = undefined;
      }
    };
  }, [signalRef]);

  useEffect(() => {
    if (!paused) {
      signalRef.current.step?.(0.016);
    }
  }, [paused, signalRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ background: '#f9f9fb' }}
      className="pointer-events-none sticky top-0 col-start-1 row-start-1 h-(--stage) w-full self-start wide:col-start-2 wide:h-svh"
    />
  );
};
