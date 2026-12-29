import React, { useEffect, useRef } from 'react';
import { PortfolioConfig } from '../config/portfolio';
import { soundEngine } from '../lib/sound';

type CraftKey = 'visuals' | 'code' | 'motion';

interface HeroKineticTextProps {
  profile: PortfolioConfig['profile'];
  playIntro: boolean;
  /** Increment to replay light-up after closing Work */
  replaySeq?: number;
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

function polyPath(pts: [number, number][]) {
  return (
    pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`).join('') + 'Z'
  );
}

function scalePoly(pts: [number, number][], cx: number, cy: number, s: number): [number, number][] {
  return pts.map(([x, y]) => [cx + (x - cx) * s, cy + (y - cy) * s]);
}

function smoothstep(x: number) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

const CRAFT_SPEC: Record<
  CraftKey,
  {
    wide: [number, number];
    paths: (e: number) => [string, string];
  }
> = {
  visuals: {
    wide: [27.6, 57.6],
    paths: (e) => {
      const rest = `M${(30 * e).toFixed(2)} 13.8a13.8 13.8 0 1 1 27.6 0a13.8 13.8 0 1 1 -27.6 0Z`;
      if (e <= 0.001) return [rest, ''];
      const cx = 15 * e;
      const tri = scalePoly(
        [
          [cx - 15, 27.6],
          [cx, 0],
          [cx + 15, 27.6],
        ],
        cx,
        13.8,
        e
      );
      return [rest, polyPath(tri)];
    },
  },
  code: {
    wide: [39, 55],
    paths: (e) => {
      const t = 39 + (55 - 39) * e;
      const left: [number, number][] = [
        [10, 0],
        [17.5, 0],
        [7.5, 13.8],
        [17.5, 27.6],
        [10, 27.6],
        [0, 13.8],
      ];
      const right: [number, number][] = left.map(([x, y]) => [t - x, y]);
      const rest = polyPath(left) + polyPath(right);
      if (e <= 0.001) return [rest, ''];
      const o = t / 2;
      const slash = scalePoly(
        [
          [o + 0.75, 0],
          [o + 7.25, 0],
          [o - 0.75, 27.6],
          [o - 7.25, 27.6],
        ],
        o,
        13.8,
        e
      );
      return [rest, polyPath(slash)];
    },
  },
  motion: {
    wide: [26, 48],
    paths: (e) => {
      const t = 26 + (48 - 26) * e;
      const r = smoothstep((e - 0.12) / 0.76);
      if (r <= 0.001) {
        return [
          polyPath([
            [0, 0],
            [t, 13.8],
            [0, 27.6],
          ]),
          '',
        ];
      }
      const s = t / 2;
      const o = 6.9 * (1 - r);
      const n = 6.9 + (13.8 - 6.9) * r;
      const p1 = polyPath([
        [0, 0],
        [s, 13.8 - o],
        [s, 13.8 + o],
        [0, 27.6],
      ]);
      const p2 = polyPath([
        [s - 0.3, 13.8 - n],
        [t, 13.8],
        [s - 0.3, 13.8 + n],
      ]);
      return [p1 + p2, ''];
    },
  },
};

interface AnimState {
  open: number;
  more: number;
  lit: number;
  drawnOpen: number;
  drawnMore: number;
  fromOpen: number;
  toOpen: number;
  fromMore: number;
  toMore: number;
  tStart: number;
  dur: number;
  ease: [number, number, number, number];
  active: boolean;
}

const WORDS: CraftKey[] = ['visuals', 'code', 'motion'];
const HOVER_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const INTRO_EASE: [number, number, number, number] = [0.6, 0.02, 0.12, 1];

/**
 * 1:1 Source-Level Replica of teki.gg Hero Kinetic Words (`module 16692` in `02nfp9i0i6dc9.js`):
 * - Strictly ON-DEMAND requestAnimationFrame (0% CPU when idle, instant 0ms response on pointerenter!)
 * - Dirty-check guards (`drawnOpen`, `drawnMore`) so unchanged words never touch DOM/SVG attributes
 * - `contain: layout size` + subpixel locked `h1` height while animating to eliminate page reflows
 * - Hover: 0.36s cubic-bezier(0.22, 1, 0.36, 1), 110ms asymmetric leave debounce
 * - Selection lock: keeps word open while selected & syncs custom blue handles via `selectionchange`
 */
export const HeroKineticText: React.FC<HeroKineticTextProps> = ({ profile, playIntro }) => {
  const h1Ref = useRef<HTMLHeadingElement>(null);
  const wordRefs = useRef<Record<CraftKey, HTMLSpanElement | null>>({
    visuals: null,
    code: null,
    motion: null,
  });
  const slotRefs = useRef<Record<CraftKey, HTMLSpanElement | null>>({
    visuals: null,
    code: null,
    motion: null,
  });
  const groupRefs = useRef<Record<CraftKey, SVGGElement | null>>({
    visuals: null,
    code: null,
    motion: null,
  });
  const path0Refs = useRef<Record<CraftKey, SVGPathElement | null>>({
    visuals: null,
    code: null,
    motion: null,
  });
  const path1Refs = useRef<Record<CraftKey, SVGPathElement | null>>({
    visuals: null,
    code: null,
    motion: null,
  });

  const hoveredRef = useRef<CraftKey | null>(null);
  const leaveTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number>(0);
  const layoutLockedRef = useRef<boolean>(false);

  const animsRef = useRef<Record<CraftKey, AnimState>>({
    visuals: { open: 0, more: 0, lit: 0, drawnOpen: -1, drawnMore: -1, fromOpen: 0, toOpen: 0, fromMore: 0, toMore: 0, tStart: 0, dur: 0.36, ease: HOVER_EASE, active: false },
    code: { open: 0, more: 0, lit: 0, drawnOpen: -1, drawnMore: -1, fromOpen: 0, toOpen: 0, fromMore: 0, toMore: 0, tStart: 0, dur: 0.36, ease: HOVER_EASE, active: false },
    motion: { open: 0, more: 0, lit: 0, drawnOpen: -1, drawnMore: -1, fromOpen: 0, toOpen: 0, fromMore: 0, toMore: 0, tStart: 0, dur: 0.36, ease: HOVER_EASE, active: false },
  });

  const setLayoutContain = (lock: boolean) => {
    const h1 = h1Ref.current;
    if (!h1 || layoutLockedRef.current === lock) return;
    layoutLockedRef.current = lock;
    if (lock) {
      const h = Math.round(h1.getBoundingClientRect().height * 64) / 64;
      if (h > 0) {
        h1.style.height = `${h}px`;
        h1.style.contain = 'layout size';
      }
    } else {
      h1.style.height = '';
      h1.style.contain = '';
    }
  };

  const isWordSelected = (el: HTMLElement | null) => {
    if (!el) return false;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return false;
    try {
      return sel.getRangeAt(0).intersectsNode(el);
    } catch {
      return false;
    }
  };

  const stepFrame = () => {
    rafRef.current = 0;
    const now = performance.now() * 0.001;
    let anyActive = false;
    let anyChanged = false;

    for (const key of WORDS) {
      const st = animsRef.current[key];
      if (!st.active) continue;

      const el = wordRefs.current[key];
      const slot = slotRefs.current[key];
      const g = groupRefs.current[key];
      const p0 = path0Refs.current[key];
      const p1 = path1Refs.current[key];
      if (!el || !slot || !g || !p0 || !p1) continue;

      const raw = st.dur > 0 ? Math.min(1, Math.max(0, (now - st.tStart) / st.dur)) : 1;
      const eased = cubicBezier(st.ease[0], st.ease[1], st.ease[2], st.ease[3], raw);

      const locked = isWordSelected(el);
      const targetOpen = locked && hoveredRef.current === key ? 1 : st.toOpen;

      st.open = st.fromOpen + (targetOpen - st.fromOpen) * eased;
      st.more = st.fromMore + (st.toMore - st.fromMore) * eased;

      if (raw >= 1) {
        st.open = targetOpen;
        st.more = st.toMore;
        st.active = false;
      } else {
        anyActive = true;
      }

      if (st.open > st.lit) {
        st.lit = st.open;
        el.style.color = `rgb(17 17 17 / ${(0.25 + 0.75 * st.lit).toFixed(4)})`;
      }

      const openChanged = Math.abs(st.open - st.drawnOpen) > 1e-4;
      const moreChanged = Math.abs(st.more - st.drawnMore) > 1e-4;

      if (openChanged || moreChanged) {
        anyChanged = true;
        const spec = CRAFT_SPEC[key];
        const a = spec.wide[0] + (spec.wide[1] - spec.wide[0]) * st.more;
        const widthEm = ((a + 9) * st.open) / 38;
        const scale = Math.max((st.open - 0.15) / 0.85, 0);
        const opacity = Math.max(0, Math.min(1, (st.open - 0.2) / 0.35));

        slot.style.width = `${widthEm.toFixed(4)}em`;
        g.style.opacity = opacity.toFixed(4);
        g.setAttribute('transform', `translate(0 ${(13.8 * (1 - scale)).toFixed(3)}) scale(${scale.toFixed(4)})`);

        if (moreChanged || st.drawnMore < 0) {
          const [d0, d1] = spec.paths(st.more);
          p0.setAttribute('d', d0);
          p1.setAttribute('d', d1);
          // Smoothly fade in secondary path (`p1`) instead of popping at 100% opacity!
          p1.style.opacity = Math.max(0, Math.min(1, st.more * 1.6)).toFixed(3);
        }

        st.drawnOpen = st.open;
        st.drawnMore = st.more;
      }
    }

    if (anyChanged) {
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) {
        document.dispatchEvent(new Event('selectionchange'));
      }
    }

    if (anyActive) {
      rafRef.current = requestAnimationFrame(stepFrame);
    } else {
      setLayoutContain(false);
    }
  };

  const wake = () => {
    setLayoutContain(true);
    if (!rafRef.current) {
      rafRef.current = requestAnimationFrame(stepFrame);
    }
  };

  const animateWord = (
    key: CraftKey,
    toOpen: number,
    toMore: number,
    dur: number,
    ease: [number, number, number, number]
  ) => {
    const st = animsRef.current[key];
    if (Math.abs(st.open - toOpen) < 1e-4 && Math.abs(st.more - toMore) < 1e-4 && !st.active) {
      return;
    }
    st.fromOpen = st.open;
    st.toOpen = toOpen;
    st.fromMore = st.more;
    st.toMore = toMore;
    st.tStart = performance.now() * 0.001;
    st.dur = dur;
    st.ease = ease;
    st.active = true;
    wake();
  };

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current);
      setLayoutContain(false);
    };
  }, []);

  // Latch intro once per mount so opening Work a 2nd/3rd time NEVER dims keywords back to 25% grey!
  const introHasPlayedRef = useRef(false);

  // Choreographed Intro Sequence (`after = 0.525s`, `0.4s cubic-bezier(0.6, 0.02, 0.12, 1)`)
  useEffect(() => {
    if (!playIntro || introHasPlayedRef.current) return;
    introHasPlayedRef.current = true;
    const timers: number[] = [];

    const runStep = (key: CraftKey, atMs: number) => {
      const hasSel = () => {
        const s = window.getSelection();
        return Boolean(s && !s.isCollapsed);
      };
      timers.push(
        window.setTimeout(() => {
          if (hoveredRef.current || hasSel()) return;
          animateWord(key, 1, 0, 0.4, INTRO_EASE);
          document.dispatchEvent(new Event('selectionchange'));
        }, atMs)
      );
      timers.push(
        window.setTimeout(() => {
          if (hoveredRef.current || hasSel()) return;
          animateWord(key, 1, 1, 0.4, INTRO_EASE);
          document.dispatchEvent(new Event('selectionchange'));
        }, atMs + 400)
      );
      timers.push(
        window.setTimeout(() => {
          if (hoveredRef.current === key || hasSel()) return;
          // Verbatim `02nfp9i0i6dc9.js`: hold shape 1 while collapsing smoothly to width 0!
          animateWord(key, 0, 1, 0.4, INTRO_EASE);
          document.dispatchEvent(new Event('selectionchange'));
        }, atMs + 800)
      );
    };

    runStep('visuals', 525);
    runStep('code', 925);
    runStep('motion', 1325);

    // Safety guarantee: even if interrupted by hover/selection, ensure all 3 craft words finish fully lit!
    timers.push(
      window.setTimeout(() => {
        for (const w of WORDS) {
          const st = animsRef.current[w];
          if (st.lit < 1) {
            st.lit = 1;
            const el = wordRefs.current[w];
            if (el) el.style.color = 'rgb(17 17 17)';
          }
        }
      }, 2400)
    );

    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [playIntro]);

  const handleEnter = (key: CraftKey) => {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    hoveredRef.current = key;
    soundEngine.playHover(key === 'visuals' ? 660 : key === 'code' ? 740 : 820);
    WORDS.forEach((w) => {
      if (w === key) animateWord(w, 1, 0, 0.36, HOVER_EASE);
      else animateWord(w, 0, 0, 0.32, HOVER_EASE);
    });
    window.setTimeout(() => document.dispatchEvent(new Event('selectionchange')), 180);
  };

  const handleLeave = (key: CraftKey) => {
    if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current);
    leaveTimerRef.current = window.setTimeout(() => {
      if (hoveredRef.current === key) {
        hoveredRef.current = null;
        animateWord(key, 0, 0, 0.36, HOVER_EASE);
        window.setTimeout(() => document.dispatchEvent(new Event('selectionchange')), 180);
      }
    }, 110);
  };

  const renderCraft = (key: CraftKey, label: string) => (
    <span
      ref={(el) => {
        wordRefs.current[key] = el;
      }}
      data-craft={key}
      onPointerEnter={() => handleEnter(key)}
      onPointerLeave={() => handleLeave(key)}
      style={{ color: playIntro && !introHasPlayedRef.current ? 'rgb(17 17 17 / 0.25)' : 'rgb(17 17 17)' }}
      className="motion-reduce:text-[#111]"
    >
      <span
        ref={(el) => {
          slotRefs.current[key] = el;
        }}
        data-slot="true"
        aria-hidden="true"
        style={{ width: 0, height: `${(27.6 / 38).toFixed(6)}em` }}
        className="pointer-events-none relative inline-block select-none overflow-visible"
      >
        <svg viewBox="0 0 38 38" className="absolute left-0 top-0 size-[1em] overflow-visible">
          <g
            ref={(el) => {
              groupRefs.current[key] = el;
            }}
            fill="currentColor"
            style={{ opacity: 0 }}
          >
            <path
              ref={(el) => {
                path0Refs.current[key] = el;
              }}
            />
            <path
              ref={(el) => {
                path1Refs.current[key] = el;
              }}
            />
          </g>
        </svg>
      </span>
      {label}
    </span>
  );

  return (
    <h1
      ref={h1Ref}
      data-selectable="true"
      className="display headline flex flex-col font-medium leading-[1.17] tracking-[-0.0263em] whitespace-nowrap text-[#111] sm:leading-[1.2105] wide:block"
    >
      <span data-reveal="line" className="block overflow-hidden">
        <span className="block">{profile.heroLine1}</span>
      </span>
      <span data-reveal="line" className="block overflow-hidden">
        <span className="block text-[#111]/25">
          <span>{profile.heroPrefix} </span>
          {renderCraft('visuals', profile.keywords.visuals)}
          <span>, </span>
          {renderCraft('code', profile.keywords.code)}
          <span> and </span>
          {renderCraft('motion', profile.keywords.motion)}
          <span>.</span>
        </span>
      </span>
    </h1>
  );
};
