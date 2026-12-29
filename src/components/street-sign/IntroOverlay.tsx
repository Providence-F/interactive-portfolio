import React, { useImperativeHandle, useRef } from 'react';

export type IntroSignKey = 'status' | 'mascot' | 'socials' | 'workAhead';

export interface ScreenBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface IntroOverlayHandle {
  update: (
    t: number,
    boxes: Record<IntroSignKey, ScreenBox>,
    vpW: number,
    vpH: number,
    visible: boolean,
    outWindows?: [number, number, number, number][]
  ) => void;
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

function quadBezier(ax: number, ay: number, bx: number, by: number, bow: number, t: number): [number, number] {
  const dx = bx - ax;
  const dy = by - ay;
  const cx = (ax + bx) * 0.5 - dy * bow;
  const cy = (ay + by) * 0.5 + dx * bow;
  const m = 1 - t;
  return [m * m * ax + 2 * m * t * cx + t * t * bx, m * m * ay + 2 * m * t * cy + t * t * by];
}

// Exact verbatim teki.gg intro marquee draw schedule (`ty.timing` & `ty.look.cursors` in `3_ifbp_bopq9q.js`)
export const INTRO_DRAW_SCHEDULE: {
  key: IntroSignKey;
  drawn: boolean;
  at: number;
  duration: number;
  drag: 'down-right' | 'down-left';
  from: [number, number];
  exit: [number, number];
  miss: { left: number; top: number; right: number; bottom: number };
  enterRotY: number;
  enterRotZ: number;
}[] = [
  {
    key: 'status',
    drawn: true,
    at: 1.13,
    duration: 0.8,
    drag: 'down-right',
    from: [1.3, 0.93],
    exit: [1.08, 0.4],
    miss: { left: 0.62, top: 0.27, right: -0.45, bottom: -0.09 },
    enterRotY: -30,
    enterRotZ: 26,
  },
  {
    key: 'mascot',
    drawn: true,
    at: 1.45,
    duration: 0.8,
    drag: 'down-right',
    from: [0.85, -0.25],
    exit: [0.95, -0.1],
    miss: { left: 0.04, top: -0.06, right: 0.08, bottom: 0.03 },
    enterRotY: 30,
    enterRotZ: -26,
  },
  {
    key: 'socials',
    drawn: true,
    at: 1.63,
    duration: 0.8,
    drag: 'down-left',
    from: [-0.26, -0.18],
    exit: [0.12, -0.06],
    miss: { left: 0.15, top: 0.8, right: -0.65, bottom: 0.26 },
    enterRotY: 30,
    enterRotZ: -26,
  },
  {
    key: 'workAhead',
    drawn: false, // Verbatim `ty.look.cursors.workAhead.drawn = false` (NO 4th drag box!)
    at: 1.95,
    duration: 0.8,
    drag: 'down-right',
    from: [0.62, 1.24],
    exit: [0.7, 1.1],
    miss: { left: 0, top: 0, right: 0, bottom: 0 },
    enterRotY: -30,
    enterRotZ: 26,
  },
];

// Exact verbatim cursor paths extracted from `tM` (pointer), `tC` (draw crosshair) & `tA` (move / grab hand) in `3_ifbp_bopq9q.js`
const POINTER_BORDER =
  'M3.43938 2.43938C3.85531 2.02345 4.47597 1.88901 5.02673 2.09555L16.0267 6.22055C16.6416 6.45111 17.035 7.05477 16.9976 7.71034C16.9603 8.36592 16.5009 8.921 15.8638 9.08026L11.237 10.237L10.0803 14.8638C9.921 15.5009 9.36592 15.9603 8.71034 15.9976C8.05477 16.035 7.45111 15.6416 7.22055 15.0267L3.09555 4.02673C2.88901 3.47597 3.02345 2.85531 3.43938 2.43938Z';
const POINTER_FILL =
  'M4.67558 3.03185C4.49199 2.963 4.2851 3.00782 4.14646 3.14646C4.00782 3.2851 3.963 3.49199 4.03185 3.67558L8.15685 14.6756C8.2337 14.8805 8.43492 15.0117 8.65345 14.9992C8.87197 14.9868 9.057 14.8336 9.11009 14.6213L10.4123 9.41232L15.6213 8.11009C15.8336 8.057 15.9868 7.87197 15.9992 7.65345C16.0117 7.43492 15.8805 7.2337 15.6756 7.15685L4.67558 3.03185Z';
const CROSS_BORDER =
  'M10.5 17H14V20.5C14 21.3284 14.6716 22 15.5 22C16.3284 22 17 21.3284 17 20.5V17H20.5C21.3284 17 22 16.3284 22 15.5C22 14.6716 21.3284 14 20.5 14H17V10.5C17 9.67157 16.3284 9 15.5 9C14.6716 9 14 9.67157 14 10.5V14H10.5C9.67157 14 9 14.6716 9 15.5C9 16.3284 9.67157 17 10.5 17Z';
const CROSS_FILL =
  'M10.5 15C10.2239 15 10 15.2239 10 15.5C10 15.7761 10.2239 16 10.5 16H15V20.5C15 20.7761 15.2239 21 15.5 21C15.7761 21 16 20.7761 16 20.5V16H20.5C20.7761 16 21 15.7761 21 15.5C21 15.2239 20.7761 15 20.5 15H16V10.5C16 10.2239 15.7761 10 15.5 10C15.2239 10 15 10.2239 15 10.5V15H10.5Z';
const GRAB_BORDER =
  'M23.9998 14.75L24 17.7895C24 21.7717 20.7717 25 16.7895 25H16.5C15.1181 25 13.8544 24.7159 12.7455 24.0921C11.6371 23.4686 10.8598 22.605 10.2999 21.7185C9.75648 20.858 9.39352 19.9365 9.11839 19.1369C8.96946 18.7041 8.83401 18.2693 8.70362 17.8508L8.70178 17.8449C8.59388 17.4985 8.49485 17.1808 8.39113 16.8696C7.91085 15.4288 8.68954 13.8714 10.1304 13.3911C10.4188 13.295 10.7119 13.2494 11 13.2494C11.0003 11.7309 12.2314 10.5 13.75 10.5C14.0178 10.5 14.2772 10.5385 14.5226 10.6103C14.9942 10.2292 15.5952 10 16.25 10C16.9048 10 17.5057 10.2292 17.9773 10.6103C18.2227 10.5385 18.4821 10.5 18.7498 10.5C19.8187 10.5 20.745 11.1097 21.2001 12.0004C21.2166 12.0001 21.2332 12 21.2498 12C22.7685 12 23.9997 13.2313 23.9998 14.75Z';
const GRAB_FILL =
  'M12 14.5637C11.5622 14.2594 10.9913 14.1582 10.4466 14.3398C9.52972 14.6454 9.03419 15.6365 9.33982 16.5534C9.4472 16.8755 9.54915 17.2027 9.65653 17.5475C9.78821 17.9701 9.91993 18.3929 10.064 18.8116C10.3299 19.5845 10.6632 20.421 11.1454 21.1845C11.6381 21.9646 12.3032 22.696 13.2358 23.2206C14.1686 23.7453 15.2569 24 16.5 24H16.7895C20.2195 24 23 21.2195 23 17.7895L23 16.0001L22.9998 14.75C22.9998 13.7835 22.2163 13 21.2498 13C20.9807 13 20.7258 13.0608 20.498 13.1693C20.4558 12.2403 19.6893 11.5 18.7498 11.5C18.3716 11.5 18.0214 11.62 17.7352 11.824C17.426 11.3292 16.8765 11 16.25 11C15.6235 11 15.0739 11.3292 14.7647 11.8241C14.4785 11.62 14.1283 11.5 13.75 11.5C12.7835 11.5 12 12.2835 12 13.25V14.5637Z';
const GRAB_INNER =
  'M12.043 16.8026C11.9368 16.4618 11.8275 16.1108 11.7115 15.7628C11.5805 15.3699 11.1558 15.1575 10.7628 15.2885C10.3699 15.4195 10.1575 15.8442 10.2885 16.2372C10.3995 16.5703 10.5044 16.907 10.6113 17.2501L10.6153 17.2631C10.7427 17.6721 10.8702 18.0811 11.0095 18.4862C11.2664 19.2326 11.5699 19.984 11.9909 20.6505C12.4164 21.3242 12.9693 21.9233 13.726 22.349C14.4829 22.7747 15.3958 23 16.5 23H16.7895C19.6672 23 22 20.6672 22 17.7895L21.9998 14.75C21.9998 14.3358 21.664 14 21.2498 14C20.8356 14 20.4998 14.3358 20.4998 14.75V15.2747C20.4998 15.5727 20.2408 15.8045 19.9446 15.7716C19.6914 15.7435 19.4998 15.5295 19.4998 15.2747V13.25C19.4998 12.8358 19.164 12.5 18.7498 12.5C18.3356 12.5 17.9998 12.8358 17.9998 13.25V14.997C17.9998 15.295 17.7408 15.5268 17.4447 15.4939C17.1915 15.4657 17 15.2517 17 14.997V12.75C17 12.3358 16.6642 12 16.25 12C15.8358 12 15.5 12.3358 15.5 12.75V14.7184C15.5 15.0165 15.2409 15.249 14.9448 15.2161C14.6915 15.1879 14.5 14.9739 14.5 14.7191L14.5 13.2491C14.4995 12.8353 14.1639 12.5 13.75 12.5C13.3358 12.5 13 12.8358 13 13.25V16.25L13 16.2554C13 16.3766 13.014 16.5061 12.9807 16.6243C12.9195 16.8409 12.7202 17 12.484 17C12.2648 17 12.1172 17.0409 12.043 16.8026Z';

const DEPTH_SLICES = [1, 2, 3, 4, 5];

/**
 * 1:1 Verbatim Intro Marquee & Multi-Cursor Overlay (`rT`, `rS`, `rC`, `tM`, `tC`, `tA`, `band` in `3_ifbp_bopq9q.js`):
 * - Exact cursor icon transitions (`rC` with `pressRamp = 0.205s`):
 *   Pointer (with 5-slice 3D depth swoop!) -> Draw Crosshair (ONLY during `[at - 0.205, at + duration)`)
 *   -> Grab Hand (`tA`, ONLY on `socials` during `[2.345, 3.17)`) -> Pointer exit!
 * - Outputs live dragged marquee pixel rects via `outWindows` so WebGL reveals solid cel-shaded signs IN REAL TIME inside each dragged blue box!
 */
export const IntroOverlay = React.forwardRef<IntroOverlayHandle>((_, ref) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const stripePatternRef = useRef<SVGPatternElement>(null);

  const boxGroupRefs = useRef<Record<IntroSignKey, SVGGElement | null>>({
    status: null,
    mascot: null,
    socials: null,
    workAhead: null,
  });
  const rectRefs = useRef<Record<IntroSignKey, SVGRectElement | null>>({
    status: null,
    mascot: null,
    socials: null,
    workAhead: null,
  });
  const handleRefs = useRef<Record<IntroSignKey, (SVGRectElement | null)[]>>({
    status: [null, null, null, null],
    mascot: [null, null, null, null],
    socials: [null, null, null, null],
    workAhead: [null, null, null, null],
  });
  const pillRefs = useRef<Record<IntroSignKey, HTMLDivElement | null>>({
    status: null,
    mascot: null,
    socials: null,
    workAhead: null,
  });
  const cursorWrapRefs = useRef<Record<IntroSignKey, HTMLDivElement | null>>({
    status: null,
    mascot: null,
    socials: null,
    workAhead: null,
  });
  const cursorPtrRefs = useRef<Record<IntroSignKey, HTMLDivElement | null>>({
    status: null,
    mascot: null,
    socials: null,
    workAhead: null,
  });
  const cursorSliceRefs = useRef<Record<IntroSignKey, (SVGSVGElement | null)[]>>({
    status: [],
    mascot: [],
    socials: [],
    workAhead: [],
  });
  const cursorCrossRefs = useRef<Record<IntroSignKey, SVGSVGElement | null>>({
    status: null,
    mascot: null,
    socials: null,
    workAhead: null,
  });
  const cursorGrabRefs = useRef<Record<IntroSignKey, SVGSVGElement | null>>({
    status: null,
    mascot: null,
    socials: null,
    workAhead: null,
  });

  useImperativeHandle(ref, () => ({
    update(t, boxes, vpW, vpH, visible, outWindows) {
      const root = rootRef.current;
      if (!root) return;
      if (!visible || t > 4.45) {
        root.style.display = 'none';
        if (outWindows) {
          for (let i = 0; i < 4; i++) outWindows[i] = [0, 0, 0, 0];
        }
        return;
      }
      root.style.display = 'block';
      if (stripePatternRef.current) {
        const shift = (t * 24) % 11.5;
        stripePatternRef.current.setAttribute('patternTransform', `rotate(34) translate(${shift.toFixed(2)} 0)`);
      }

      const deselectProgress = t < 3.35 ? 0 : cubicBezier(0.85, 0, 0.15, 1, Math.min(1, (t - 3.35) / 0.15));
      const frameOpacity = Math.max(0, 1 - deselectProgress);

      // Socials grab nudge (`grab.move: at 2.55, dur 0.62, bounce 0.32`)
      let grabDx = 0;
      let grabDy = 0;
      if (t >= 2.55 && t < 3.55) {
        const gt = Math.min(1, (t - 2.55) / 0.62);
        const omega = (2 * Math.PI) / (1.2 * 0.62);
        const zeta = 1 - 0.32;
        const env = Math.exp(-zeta * omega * gt * 0.62);
        const bounce = 1 - env * Math.cos(omega * Math.sqrt(1 - zeta * zeta) * gt * 0.62);
        grabDx = bounce * 18;
        grabDy = -bounce * 6;
      }

      for (let si = 0; si < INTRO_DRAW_SCHEDULE.length; si++) {
        const spec = INTRO_DRAW_SCHEDULE[si];
        const { key, drawn, at, duration, drag, from, exit, miss, enterRotY, enterRotZ } = spec;
        const b = boxes[key];
        const g = boxGroupRefs.current[key];
        const rect = rectRefs.current[key];
        const handles = handleRefs.current[key];
        const pill = pillRefs.current[key];
        const cWrap = cursorWrapRefs.current[key];
        const cPtr = cursorPtrRefs.current[key];
        const cSlices = cursorSliceRefs.current[key];
        const cCross = cursorCrossRefs.current[key];
        const cGrab = cursorGrabRefs.current[key];
        if (!b || !g || !rect || !pill || !cWrap || !cPtr || !cCross || !cGrab) continue;

        if (!drawn) {
          g.style.opacity = '0';
          pill.style.opacity = '0';
          cWrap.style.opacity = '0';
          if (outWindows) outWindows[si] = [0, 0, 0, 0];
          continue;
        }

        const pressRamp = 0.205;
        const arriveDur = 0.85;
        const arriveStart = at - pressRamp - arriveDur;
        const drawEnd = at + duration;
        const leaveStart = key === 'socials' ? 3.17 : drawEnd + 0.14;
        const leaveDur = 0.85;

        // Exact `ty.look.cursors.*.miss` subtle initial drag overshoot settling cleanly onto sign box!
        const rawBx = b.x + (key === 'socials' ? grabDx : 0);
        const rawBy = b.y + (key === 'socials' ? grabDy : 0);
        const rawBw = Math.max(2, b.w);
        const rawBh = Math.max(2, b.h);
        const missScale = 0.22;
        const bx = rawBx - miss.left * rawBw * missScale;
        const by = rawBy - miss.top * rawBh * missScale;
        const bw = Math.max(2, rawBw * (1 + (miss.left + miss.right) * missScale));
        const bh = Math.max(2, rawBh * (1 + (miss.top + miss.bottom) * missScale));

        const startX = drag === 'down-left' ? bx + bw : bx;
        const startY = by;
        const endX = drag === 'down-left' ? bx : bx + bw;
        const endY = by + bh;

        // 1. Update live marquee rectangle + 8×8 handles + W×H pill + live `outWindows` reveal box!
        if (t < at || frameOpacity <= 0.01) {
          g.style.opacity = '0';
          pill.style.opacity = '0';
          if (outWindows) outWindows[si] = [0, 0, 0, 0];
        } else {
          const p = cubicBezier(0.97, 0, 0.51, 0.99, Math.min(1, (t - at) / duration));
          const curW = Math.max(1, bw * p);
          const curH = Math.max(1, bh * p);
          const curX = drag === 'down-left' ? startX - curW : startX;
          const curY = startY;

          if (outWindows) {
            outWindows[si] = [curX, curY, curX + curW, curY + curH];
          }

          g.style.opacity = frameOpacity.toFixed(3);
          rect.setAttribute('x', curX.toFixed(1));
          rect.setAttribute('y', curY.toFixed(1));
          rect.setAttribute('width', curW.toFixed(1));
          rect.setAttribute('height', curH.toFixed(1));

          const corners: [number, number][] = [
            [curX, curY],
            [curX + curW, curY],
            [curX, curY + curH],
            [curX + curW, curY + curH],
          ];
          for (let ci = 0; ci < 4; ci++) {
            const hEl = handles[ci];
            if (hEl) {
              hEl.setAttribute('x', (corners[ci][0] - 4).toFixed(1));
              hEl.setAttribute('y', (corners[ci][1] - 4).toFixed(1));
            }
          }

          if (curW > 14 && curH > 14) {
            pill.style.opacity = frameOpacity.toFixed(3);
            pill.style.transform = `translate3d(${Math.round(curX + curW * 0.5)}px, ${Math.round(curY + curH + 8)}px, 0) translateX(-50%)`;
            pill.textContent = `${Math.round(curW)} × ${Math.round(curH)}`;
          } else {
            pill.style.opacity = '0';
          }
        }

        // 2. Exact `rC` Icon Selection & `rS` 3D Swoop Cursor!
        if (t < arriveStart || t > leaveStart + leaveDur) {
          cWrap.style.opacity = '0';
        } else {
          // Exact `rC` rule: `move` (grab hand on socials [2.345, 3.17)) > `draw` ([at - 0.205, at + duration)) > `pointer`!
          const isMove = key === 'socials' && t >= 2.345 && t < 3.17;
          const isDraw = !isMove && t >= at - pressRamp && t < drawEnd;
          const icon: 'pointer' | 'draw' | 'move' = isMove ? 'move' : isDraw ? 'draw' : 'pointer';

          let cx = startX;
          let cy = startY;
          let scale = 1;
          let lean = 0;
          let rotX = 0;
          let rotY = 0;
          let swoop = 0;
          let op = 1;

          if (t < at) {
            // Arrive swoop as POINTER (`arriveStart .. at - pressRamp`) with verbatim `enter` 3D tilt!
            const u = cubicBezier(0.3, 0.55, 0.15, 1, Math.min(1, (t - arriveStart) / arriveDur));
            const [qx, qy] = quadBezier(from[0] * vpW, from[1] * vpH, startX, startY, 0.21, u);
            cx = qx;
            cy = qy;
            swoop = Math.max(0, 1 - u);
            scale = 1 + 5.0 * Math.pow(swoop, 2.2);
            rotX = 46 * swoop;
            rotY = enterRotY * swoop;
            lean = enterRotZ * swoop + (drag === 'down-left' ? -1 : 1) * 9.7 * Math.sin(Math.PI * u);
            op = Math.min(1, u * 4.2);
          } else if (t <= drawEnd) {
            // Actively dragging out the selection rectangle with Draw Crosshair!
            const p = cubicBezier(0.97, 0, 0.51, 0.99, (t - at) / duration);
            cx = startX + (endX - startX) * p;
            cy = startY + (endY - startY) * p;
            scale = 0.91; // exact `pressScale: 0.91`
            lean = (drag === 'down-left' ? -1 : 1) * 7.5 * Math.sin(Math.PI * p);
          } else if (key === 'socials' && t < leaveStart) {
            // Reach & grab socials frame with verbatim `tA` Grab Hand!
            const holdX = bx + bw * 0.51;
            const holdY = by + bh * 0.51;
            const ru = cubicBezier(0.85, 0, 0.15, 1, Math.min(1, (t - 2.23) / 0.3));
            cx = endX + (holdX - endX) * ru;
            cy = endY + (holdY - endY) * ru;
            scale = t >= 2.55 ? 0.91 : 1;
          } else if (t < leaveStart) {
            cx = endX;
            cy = endY;
          } else {
            // Exit along quadratic Bezier arc as Pointer with 3D depth slices!
            const lu = cubicBezier(1, 0, 0.44, 0.97, Math.min(1, (t - leaveStart) / leaveDur));
            const lx0 = key === 'socials' ? bx + bw * 0.51 : endX;
            const ly0 = key === 'socials' ? by + bh * 0.51 : endY;
            const [qx, qy] = quadBezier(lx0, ly0, exit[0] * vpW, exit[1] * vpH, -0.18, lu);
            cx = qx;
            cy = qy;
            swoop = lu * 0.85;
            scale = 1 + 1.4 * Math.pow(lu, 2);
            lean = 12 * lu;
            op = Math.max(0, 1 - Math.max(0, (lu - 0.55) / 0.45));
          }

          cWrap.style.opacity = op.toFixed(3);
          const hotX = icon === 'draw' ? 15.5 : icon === 'move' ? 16 : 4.8;
          const hotY = icon === 'draw' ? 15.5 : icon === 'move' ? 18 : 3.5;
          cWrap.style.transform = `translate3d(${(cx - hotX).toFixed(1)}px, ${(cy - hotY).toFixed(1)}px, 0) perspective(160px) rotateX(${rotX.toFixed(1)}deg) rotateY(${rotY.toFixed(1)}deg) rotateZ(${lean.toFixed(1)}deg) scale(${scale.toFixed(3)})`;

          cPtr.style.display = icon === 'pointer' ? 'block' : 'none';
          cCross.style.display = icon === 'draw' ? 'block' : 'none';
          cGrab.style.display = icon === 'move' ? 'block' : 'none';

          // 5 extruded depth trail slices visible while pointer swoops (`rS` slices!)
          if (icon === 'pointer') {
            const showDepth = swoop > 0.06;
            for (let k = 0; k < DEPTH_SLICES.length; k++) {
              const sEl = cSlices[k];
              if (!sEl) continue;
              if (showDepth) {
                const offset = (k + 1) * 2.4 * swoop;
                sEl.style.display = 'block';
                sEl.style.opacity = (0.38 * (1 - k / (DEPTH_SLICES.length + 1)) * Math.min(1, swoop * 2)).toFixed(3);
                sEl.style.transform = `translate3d(${offset.toFixed(1)}px, ${(-offset * 0.85).toFixed(1)}px, 0)`;
              } else {
                sEl.style.display = 'none';
              }
            }
          }
        }
      }
    },
  }));

  return (
    <div ref={rootRef} style={{ display: 'none' }} className="pointer-events-none fixed inset-0 z-[9] overflow-hidden">
      <svg className="absolute inset-0 h-full w-full overflow-visible">
        <defs>
          <pattern
            ref={stripePatternRef}
            id="intro-marquee-stripes"
            width="11.5"
            height="11.5"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(34)"
          >
            <line x1="0" y1="0" x2="0" y2="11.5" stroke="#0d99ff" strokeWidth="2.5" strokeOpacity="0.11" />
          </pattern>
        </defs>
        {INTRO_DRAW_SCHEDULE.map(({ key }) => (
          <g
            key={key}
            ref={(el) => {
              boxGroupRefs.current[key] = el;
            }}
            style={{ opacity: 0 }}
          >
            <rect
              ref={(el) => {
                rectRefs.current[key] = el;
              }}
              fill="rgba(13, 153, 255, 0.035)"
              stroke="#0d99ff"
              strokeWidth={1.5}
            />
            {[0, 1, 2, 3].map((idx) => (
              <rect
                key={idx}
                ref={(el) => {
                  handleRefs.current[key][idx] = el;
                }}
                width={8}
                height={8}
                rx={1}
                fill="#ffffff"
                stroke="#0d99ff"
                strokeWidth={1.5}
              />
            ))}
          </g>
        ))}
      </svg>

      {INTRO_DRAW_SCHEDULE.map(({ key }) => (
        <div
          key={`pill-${key}`}
          ref={(el) => {
            pillRefs.current[key] = el;
          }}
          style={{ opacity: 0, backgroundColor: '#0d99ff' }}
          className="fixed left-0 top-0 whitespace-nowrap rounded-[2px] px-1 text-[11px] font-medium leading-[15px] tabular-nums text-white"
        />
      ))}

      {/* Hot-Pink `#ff24bd` Flying Cursors (`tM` pointer + 5 depth slices, `tC` crosshair, `tA` grab hand!) */}
      {INTRO_DRAW_SCHEDULE.map(({ key }) => (
        <div
          key={`cur-${key}`}
          ref={(el) => {
            cursorWrapRefs.current[key] = el;
          }}
          style={{ opacity: 0 }}
          className="fixed left-0 top-0 will-change-transform"
        >
          {/* Pointer (`tM`) + 5 extruded 3D swoop depth slices */}
          <div
            ref={(el) => {
              cursorPtrRefs.current[key] = el;
            }}
            className="relative"
          >
            {DEPTH_SLICES.map((sIdx, k) => (
              <svg
                key={sIdx}
                ref={(el) => {
                  cursorSliceRefs.current[key][k] = el;
                }}
                width="27"
                height="27"
                viewBox="0 0 20 20"
                fill="none"
                style={{ display: 'none' }}
                className="pointer-events-none absolute left-0 top-0 overflow-visible"
              >
                <path d={POINTER_FILL} fill="#dcd7e8" />
              </svg>
            ))}
            <svg
              width="27"
              height="27"
              viewBox="0 0 20 20"
              fill="none"
              className="relative overflow-visible"
              style={{ filter: 'drop-shadow(0px 1px 1.5px rgba(0, 0, 0, 0.35))' }}
            >
              <path d={POINTER_BORDER} fill="#ffffff" />
              <path d={POINTER_FILL} fill="#ff24bd" />
            </svg>
          </div>

          {/* Draw Crosshair (`tC`) */}
          <svg
            ref={(el) => {
              cursorCrossRefs.current[key] = el;
            }}
            width="32"
            height="32"
            viewBox="0 0 32 32"
            fill="none"
            className="overflow-visible"
            style={{ display: 'none', filter: 'drop-shadow(0px 1px 1.5px rgba(0, 0, 0, 0.35))' }}
          >
            <path d={CROSS_BORDER} fill="#ffffff" />
            <path d={CROSS_FILL} fill="#ff24bd" />
          </svg>

          {/* Verbatim 3-Path Grab Hand (`tA`) */}
          <svg
            ref={(el) => {
              cursorGrabRefs.current[key] = el;
            }}
            width="32"
            height="32"
            viewBox="0 0 32 32"
            fill="none"
            className="overflow-visible"
            style={{ display: 'none', filter: 'drop-shadow(0px 1px 1.5px rgba(0, 0, 0, 0.35))' }}
          >
            <path d={GRAB_BORDER} fillRule="evenodd" clipRule="evenodd" fill="#ffffff" />
            <path d={GRAB_FILL} fillRule="evenodd" clipRule="evenodd" fill="#ff24bd" />
            <path d={GRAB_INNER} fillRule="evenodd" clipRule="evenodd" fill="#ffffff" />
          </svg>
        </div>
      ))}
    </div>
  );
});
IntroOverlay.displayName = 'IntroOverlay';
