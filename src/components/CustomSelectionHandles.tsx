import React, { useEffect, useRef } from 'react';

interface EndpointRect {
  x: number;
  top: number;
  bottom: number;
}

interface Spring1D {
  pos: number;
  vel: number;
  lastBallY: number;
  lastX: number;
  lastTop: number;
  lastH: number;
}

/**
 * 1:1 Source-Level Replica of teki.gg Custom Blue Selection Handles (`modules 8991 & 17454` in `3hjpcqh_lfirk.js`):
 * - Strictly ON-DEMAND requestAnimationFrame coalescing selectionchange/pointermove/scroll/resize (0% CPU when idle!)
 * - `setPointerCapture(pointerId)` on knob drag for silky zero-drop tracking
 * - Dirty-check guards (`>= 0.01px`) before writing DOM styles
 * - Exact analytical critically damped spring (`v = 55 s⁻¹` dragging, `30 s⁻¹` snapback!)
 * - CSS `transition-transform duration-150 ease-out` for `scale(1.18)` hold + WAAPI pop-in `scale(0.55 -> 1)`
 */
export const CustomSelectionHandles: React.FC = () => {
  const startWrapRef = useRef<HTMLDivElement>(null);
  const startStemRef = useRef<HTMLDivElement>(null);
  const startKnobRef = useRef<HTMLDivElement>(null);

  const endWrapRef = useRef<HTMLDivElement>(null);
  const endStemRef = useRef<HTMLDivElement>(null);
  const endKnobRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const finePointer =
      window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
      (navigator.maxTouchPoints === 0 || navigator.maxTouchPoints === undefined);
    if (!finePointer) return;

    let visible = false;
    let startRect: EndpointRect | null = null;
    let endRect: EndpointRect | null = null;

    let activeHandle: 'start' | 'end' | null = null;
    let anchorNode: Node | null = null;
    let anchorOffset = 0;
    let dragOffsetY = 0;
    let pointerX = 0;
    let pointerY = 0;
    let pointerMovedDuringDrag = false;
    let startFlipDir: -1 | 1 = -1;
    let endFlipDir: -1 | 1 = 1;

    const startSpring: Spring1D = { pos: 0, vel: 0, lastBallY: -9999, lastX: -9999, lastTop: -9999, lastH: -1 };
    const endSpring: Spring1D = { pos: 0, vel: 0, lastBallY: -9999, lastX: -9999, lastTop: -9999, lastH: -1 };

    let raf = 0;
    let prevTime = performance.now();

    const isSelectable = (node: Node | null): boolean => {
      if (!node) return false;
      const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
      if (!el) return false;
      return Boolean(el.closest('[data-selectable="true"]')) && !el.closest('[inert]');
    };

    const caretAtPoint = (x: number, y: number): { node: Node; offset: number } | null => {
      const doc = document as Document & {
        caretPositionFromPoint?: (px: number, py: number) => { offsetNode: Node; offset: number } | null;
      };
      if (doc.caretPositionFromPoint) {
        const cp = doc.caretPositionFromPoint(x, y);
        if (cp && cp.offsetNode) return { node: cp.offsetNode, offset: cp.offset };
      }
      if (document.caretRangeFromPoint) {
        const r = document.caretRangeFromPoint(x, y);
        if (r) return { node: r.startContainer, offset: r.startOffset };
      }
      return null;
    };

    const stepSpring = (sp: Spring1D, target: number, dt: number, dragging: boolean): boolean => {
      const disp = sp.pos - target;
      if (Math.abs(disp) < 0.05 && Math.abs(sp.vel) < 0.5) {
        sp.pos = target;
        sp.vel = 0;
        return false;
      }
      const v = 6.6 / (dragging ? 0.12 : 0.22);
      const g = sp.vel + v * disp;
      const w = Math.exp(-v * dt);
      const nextDisp = (disp + g * dt) * w;
      sp.vel = (sp.vel - v * g * dt) * w;
      if (Math.abs(nextDisp) < 0.08 && Math.abs(sp.vel) < 0.8) {
        sp.pos = target;
        sp.vel = 0;
        return false;
      }
      sp.pos = target + nextDisp;
      return true;
    };

    const renderHandle = (
      which: 'start' | 'end',
      rect: EndpointRect | null,
      wrap: HTMLDivElement | null,
      stem: HTMLDivElement | null,
      knob: HTMLDivElement | null,
      sp: Spring1D,
      dt: number
    ): boolean => {
      if (!rect || !wrap || !stem || !knob) return false;
      const c = Math.max(12, rect.bottom - rect.top);
      const stemW = Math.max(1.75, Math.min(2.5, 0.055 * c));
      const dotSize = Math.round(Math.max(8, Math.min(13, 0.3 * c)));
      const neck = Math.round(Math.max(3, Math.min(7, 0.16 * c)));
      const v = dotSize / 2 - 1;
      const reach = neck + v;

      const isDraggingThis = activeHandle === which;
      const defaultDir = which === 'end' ? 1 : -1;
      let dir: -1 | 1 = which === 'end' ? endFlipDir : startFlipDir;

      let stretchTarget = 0;
      if (isDraggingThis) {
        const off = pointerY < rect.top ? -1 : pointerY > rect.bottom ? 1 : 0;
        const by = off === -1 ? rect.top - pointerY : off === 1 ? pointerY - rect.bottom : 0;
        if (off === -defaultDir && by > (Math.abs(sp.pos) > 2 ? 10 : 16)) {
          dir = (-defaultDir) as -1 | 1;
          if (which === 'end') endFlipDir = dir;
          else startFlipDir = dir;
        }
        const restAbsY = dir === -1 ? rect.top - reach : rect.bottom + reach;
        if (off === dir) {
          const e = Math.max(0, Math.min(2 * by, (pointerY - restAbsY) * dir));
          const clampedAbs = Math.max(12, Math.min(window.innerHeight - 12, restAbsY + e * dir));
          stretchTarget = clampedAbs - restAbsY;
        }
      }

      const moving = stepSpring(sp, stretchTarget, dt, isDraggingThis);

      const ballRelY = (dir === -1 ? -reach : c + reach) + sp.pos;
      const stemTop = Math.min(ballRelY + v, 0);
      const stemHeight = Math.max(ballRelY - v, c) - stemTop;

      if (Math.abs(rect.x - sp.lastX) >= 0.01 || Math.abs(rect.top - sp.lastTop) >= 0.01) {
        wrap.style.transform = `translate3d(${rect.x.toFixed(2)}px, ${rect.top.toFixed(2)}px, 0)`;
        sp.lastX = rect.x;
        sp.lastTop = rect.top;
      }

      if (Math.abs(ballRelY - sp.lastBallY) >= 0.01 || Math.abs(c - sp.lastH) >= 0.01) {
        stem.style.left = `${(-stemW / 2).toFixed(2)}px`;
        stem.style.width = `${stemW.toFixed(2)}px`;
        stem.style.top = `${stemTop.toFixed(2)}px`;
        stem.style.height = `${Math.max(c, stemHeight).toFixed(2)}px`;

        knob.style.left = `${(-dotSize / 2).toFixed(2)}px`;
        knob.style.top = `${(ballRelY - dotSize / 2).toFixed(2)}px`;
        knob.style.width = `${dotSize}px`;
        knob.style.height = `${dotSize}px`;

        sp.lastBallY = ballRelY;
        sp.lastH = c;
      }

      return moving;
    };

    const readSelectionBounds = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0 || !sel.toString().trim()) {
        if (!activeHandle) {
          startRect = null;
          endRect = null;
          if (visible) {
            visible = false;
            if (startWrapRef.current) {
              startWrapRef.current.style.opacity = '0';
              startWrapRef.current.style.visibility = 'hidden';
            }
            if (endWrapRef.current) {
              endWrapRef.current.style.opacity = '0';
              endWrapRef.current.style.visibility = 'hidden';
            }
          }
        }
        return;
      }

      const range = sel.getRangeAt(0);
      if (!isSelectable(range.startContainer) && !isSelectable(range.endContainer)) {
        return;
      }

      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0.5 && r.height > 0.5);
      if (rects.length === 0) return;

      const sr = range.cloneRange();
      sr.collapse(true);
      const sBox = sr.getClientRects()[0] || rects[0];
      const er = range.cloneRange();
      er.collapse(false);
      const eBox = er.getClientRects()[0] || rects[rects.length - 1];

      const first = rects[0];
      const last = rects[rects.length - 1];

      startRect = {
        x: sBox.width === 0 ? sBox.left : first.left,
        top: sBox.height > 2 ? sBox.top : first.top,
        bottom: sBox.height > 2 ? sBox.bottom : first.bottom,
      };
      endRect = {
        x: eBox.width === 0 ? eBox.right : last.right,
        top: eBox.height > 2 ? eBox.top : last.top,
        bottom: eBox.height > 2 ? eBox.bottom : last.bottom,
      };

      if (!visible) {
        visible = true;
        startFlipDir = -1;
        endFlipDir = 1;
        startSpring.lastX = -9999;
        endSpring.lastX = -9999;
        [startWrapRef.current, endWrapRef.current].forEach((w) => {
          if (w) {
            w.style.visibility = 'visible';
            w.style.opacity = '1';
          }
        });
        [startKnobRef.current, endKnobRef.current].forEach((k) => {
          k?.animate(
            [{ transform: 'scale(0.55)' }, { transform: 'scale(1.18)', offset: 0.65 }, { transform: 'scale(1)' }],
            {
              duration: 190,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            }
          );
        });
      }
    };

    const tick = (now: number) => {
      raf = 0;
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) * 0.001));
      prevTime = now;

      if (activeHandle && pointerMovedDuringDrag && anchorNode) {
        pointerMovedDuringDrag = false;
        const sel = window.getSelection();
        const targetCaret = caretAtPoint(pointerX, pointerY + dragOffsetY);
        if (sel && targetCaret && isSelectable(targetCaret.node)) {
          try {
            sel.setBaseAndExtent(anchorNode, anchorOffset, targetCaret.node, targetCaret.offset);
          } catch {
            // ignore
          }
        }
        readSelectionBounds();
      }

      if (!visible) return;

      const m1 = renderHandle('start', startRect, startWrapRef.current, startStemRef.current, startKnobRef.current, startSpring, dt);
      const m2 = renderHandle('end', endRect, endWrapRef.current, endStemRef.current, endKnobRef.current, endSpring, dt);

      if (m1 || m2 || activeHandle) {
        raf = requestAnimationFrame(tick);
      }
    };

    const wake = () => {
      if (!raf) {
        prevTime = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };

    const onSelectionOrLayout = () => {
      readSelectionBounds();
      if (visible) wake();
    };

    const onHandleDown = (which: 'start' | 'end') => (e: PointerEvent) => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      e.preventDefault();
      e.stopPropagation();

      const knob = which === 'start' ? startKnobRef.current : endKnobRef.current;
      try {
        knob?.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic events
      }

      const range = sel.getRangeAt(0);
      activeHandle = which;
      document.documentElement.setAttribute('data-selection-dragging', '');

      if (which === 'end') {
        anchorNode = range.startContainer;
        anchorOffset = range.startOffset;
        const r = endRect;
        dragOffsetY = r ? (r.top + r.bottom) * 0.5 - e.clientY : 0;
      } else {
        anchorNode = range.endContainer;
        anchorOffset = range.endOffset;
        const r = startRect;
        dragOffsetY = r ? (r.top + r.bottom) * 0.5 - e.clientY : 0;
      }
      pointerX = e.clientX;
      pointerY = e.clientY;
      if (knob) knob.style.transform = 'scale(1.18)';
      wake();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!activeHandle) return;
      pointerX = e.clientX;
      pointerY = e.clientY;
      pointerMovedDuringDrag = true;
      wake();
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!activeHandle) return;
      const knob = activeHandle === 'start' ? startKnobRef.current : endKnobRef.current;
      if (knob) {
        knob.style.transform = 'scale(1)';
        try {
          if (knob.hasPointerCapture(e.pointerId)) knob.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
      activeHandle = null;
      anchorNode = null;
      pointerMovedDuringDrag = false;
      document.documentElement.removeAttribute('data-selection-dragging');
      startFlipDir = -1;
      endFlipDir = 1;
      wake();
    };

    const onDocPointerDown = (e: PointerEvent) => {
      if (activeHandle) return;
      const target = e.target as Element | null;
      if (!target || target.closest('[data-handle]')) return;
      if (!target.closest('[data-selectable="true"]')) {
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed) {
          sel.removeAllRanges();
        }
      }
    };

    const startKnobEl = startKnobRef.current;
    const endKnobEl = endKnobRef.current;
    const downStart = onHandleDown('start');
    const downEnd = onHandleDown('end');
    startKnobEl?.addEventListener('pointerdown', downStart);
    endKnobEl?.addEventListener('pointerdown', downEnd);

    document.addEventListener('selectionchange', onSelectionOrLayout);
    document.addEventListener('pointerdown', onDocPointerDown);
    window.addEventListener('scroll', onSelectionOrLayout, { passive: true, capture: true });
    window.addEventListener('resize', onSelectionOrLayout, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true, capture: true });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      startKnobEl?.removeEventListener('pointerdown', downStart);
      endKnobEl?.removeEventListener('pointerdown', downEnd);
      document.removeEventListener('selectionchange', onSelectionOrLayout);
      document.removeEventListener('pointerdown', onDocPointerDown);
      window.removeEventListener('scroll', onSelectionOrLayout, true);
      window.removeEventListener('resize', onSelectionOrLayout);
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      document.documentElement.removeAttribute('data-selection-dragging');
    };
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed left-0 top-0 z-[9999] h-0 w-0">
      <div
        ref={startWrapRef}
        style={{ opacity: 0, visibility: 'hidden', transition: 'opacity 140ms ease-out' }}
        className="pointer-events-none fixed left-0 top-0 will-change-transform"
      >
        <div ref={startStemRef} style={{ backgroundColor: '#0055ff' }} className="absolute rounded-full" />
        <div
          ref={startKnobRef}
          data-handle="start"
          style={{ backgroundColor: '#0055ff' }}
          className="pointer-events-auto absolute cursor-grab rounded-full transition-transform duration-150 ease-out active:cursor-grabbing before:absolute before:-inset-2 before:content-['']"
        />
      </div>

      <div
        ref={endWrapRef}
        style={{ opacity: 0, visibility: 'hidden', transition: 'opacity 140ms ease-out' }}
        className="pointer-events-none fixed left-0 top-0 will-change-transform"
      >
        <div ref={endStemRef} style={{ backgroundColor: '#0055ff' }} className="absolute rounded-full" />
        <div
          ref={endKnobRef}
          data-handle="end"
          style={{ backgroundColor: '#0055ff' }}
          className="pointer-events-auto absolute cursor-grab rounded-full transition-transform duration-150 ease-out active:cursor-grabbing before:absolute before:-inset-2 before:content-['']"
        />
      </div>
    </div>
  );
};
