import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';

/**
 * 1:1 Verbatim Port of `teki.gg` module `60690` (`useTooltipBlur`) & `17602` (`useGone`):
 * - Computes 180° shutter motion-blur vector from spring `(x, y, scale)` velocity relative to transform origin
 * - Applies directional `filter: blur(0..6px)` + `rotate(θ) scaleX(1..1.05)` with counter-rotated child wrapper
 * - Auto-clears 24ms after motion settles with zero React re-renders!
 */

const INV_SQRT_12 = 1 / Math.sqrt(12);

export function sigmaFor(displacement: number) {
  return displacement * INV_SQRT_12;
}

function parseNumeric(val: unknown, fallback: number): number {
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const parsed = Number.parseFloat(val);
    return Number.isNaN(parsed) ? fallback : parsed;
  }
  return fallback;
}

export function useTooltipBlur(
  outerRef: React.RefObject<HTMLElement | null>,
  blurRef: React.RefObject<HTMLElement | null>,
  getOrigin: (width: number, height: number) => { x: number; y: number },
  opts: {
    shutter?: number;
    active?: boolean;
    shown?: boolean;
    onFrame?: () => void;
  } = {}
) {
  const { shutter = 180, active = true, shown = true, onFrame } = opts;
  const reduced = useReducedMotion();
  const originRef = useRef(getOrigin);
  const activeRef = useRef(active);
  const enabledRef = useRef(!reduced);
  const onFrameRef = useRef(onFrame);
  const sizeRef = useRef({ width: 0, height: 0 });
  const prevRef = useRef<{ x: number; y: number; s: number; time: number } | null>(null);
  const appliedRef = useRef(false);
  const rafRef = useRef(0);
  const lastUpdateRef = useRef(0);

  useLayoutEffect(() => {
    originRef.current = getOrigin;
    activeRef.current = active;
    enabledRef.current = !reduced;
    onFrameRef.current = onFrame;
  }, [getOrigin, active, reduced, onFrame]);

  useLayoutEffect(() => {
    if (prevRef.current) prevRef.current.time = performance.now();
  }, [shown]);

  const clear = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (!appliedRef.current) return;
    appliedRef.current = false;
    const el = blurRef.current;
    if (!el) return;
    el.style.removeProperty('filter');
    el.style.removeProperty('transform');
    const child = el.firstElementChild as HTMLElement | null;
    child?.style.removeProperty('transform');
  }, [blurRef]);

  useLayoutEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (w > 0 && h > 0) {
      sizeRef.current.width = w;
      sizeRef.current.height = h;
    }
    const ro = new ResizeObserver(([entry]) => {
      const box = entry.borderBoxSize?.[0];
      const nw = box ? box.inlineSize : entry.contentRect.width;
      const nh = box ? box.blockSize : entry.contentRect.height;
      if (nw > 0 && nh > 0) {
        sizeRef.current.width = nw;
        sizeRef.current.height = nh;
      }
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      clear();
    };
  }, [outerRef, clear]);

  useEffect(() => {
    if (!active) clear();
  }, [active, clear]);

  const onUpdate = useCallback(
    (latest: Record<string, unknown>) => {
      onFrameRef.current?.();
      const x = parseNumeric(latest.x, 0);
      const y = parseNumeric(latest.y, 0);
      const s = parseNumeric(latest.scale, 1);
      const now = performance.now();
      const prev = prevRef.current;

      if (!activeRef.current || !enabledRef.current || s <= 1e-4) {
        if (prev) {
          prev.x = x;
          prev.y = y;
          prev.s = s;
          prev.time = now;
        } else {
          prevRef.current = { x, y, s, time: now };
        }
        clear();
        return;
      }

      if (!prev) {
        prevRef.current = { x, y, s, time: now };
        return;
      }

      const dtMs = now - prev.time;
      const dx = x - prev.x;
      const dy = y - prev.y;
      const ds = s - prev.s;
      prev.x = x;
      prev.y = y;
      prev.s = s;
      prev.time = now;

      if (dtMs <= 0 || dtMs > 100) {
        clear();
        return;
      }

      const { width, height } = sizeRef.current;
      if (width <= 0 || height <= 0) return;

      const origin = originRef.current(width, height);
      const ox = 0.5 * width - origin.x;
      const oy = 0.5 * height - origin.y;
      const shutterFrac = Math.max(0, shutter) / 360;
      const invS = 1 / s;
      const vx = shutterFrac * (ds * ox + dx) * invS;
      const vy = shutterFrac * (ds * oy + dy) * invS;
      const sigma = Math.min(6, 0.75 * sigmaFor(Math.hypot(vx, vy)));

      if (sigma < 0.2) {
        clear();
        return;
      }

      const el = blurRef.current;
      if (!el) return;
      const angleDeg = (180 * Math.atan2(vy, vx)) / Math.PI;
      const stretchX = 1 + Math.min(0.05, 0.012 * sigma);
      el.style.filter = `blur(${sigma.toFixed(2)}px)`;
      el.style.transform = `rotate(${angleDeg.toFixed(1)}deg) scaleX(${stretchX.toFixed(4)})`;
      const child = el.firstElementChild as HTMLElement | null;
      if (child) {
        child.style.transform = `rotate(${(-angleDeg).toFixed(1)}deg)`;
      }
      appliedRef.current = true;
      lastUpdateRef.current = now;

      if (!rafRef.current) {
        const settleCheck = () => {
          rafRef.current = 0;
          if (performance.now() - lastUpdateRef.current >= 24) {
            clear();
          } else if (appliedRef.current) {
            rafRef.current = requestAnimationFrame(settleCheck);
          }
        };
        rafRef.current = requestAnimationFrame(settleCheck);
      }
    },
    [blurRef, shutter, clear]
  );

  return { onUpdate, clear };
}

/**
 * Verbatim `useGone` (`17602` in `0ama8x0ralped.js`):
 * Keeps popovers permanently mounted in DOM, hiding `visibility` cleanly after exit finishes!
 */
export function useGone(shown: boolean, exitDurationSec: number): [boolean, () => void] {
  const [gone, setGone] = useState(!shown);
  const [prevShown, setPrevShown] = useState(shown);

  if (prevShown !== shown) {
    setPrevShown(shown);
    if (shown) setGone(false);
  }

  useEffect(() => {
    if (shown) return;
    const t = window.setTimeout(() => setGone(true), exitDurationSec * 1000 + 150);
    return () => window.clearTimeout(t);
  }, [shown, exitDurationSec]);

  const markGone = useCallback(() => setGone(true), []);
  return [!shown && gone, markGone];
}
