import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, Check, Copy, Mail, Volume2, VolumeX } from 'lucide-react';
import { PortfolioConfig, SocialItem } from '../../config/portfolio';
import { LiveWeatherState } from '../../hooks/useWeather';
import { useGone, useTooltipBlur } from '../../hooks/useTooltipBlur';
import { soundEngine } from '../../lib/sound';
import { pubUrl } from '../../lib/assetUrl';
import {
  getWorkRect,
  grabTooltip,
  leaveTooltip,
  markTooltipRectDirty,
  onTooltipAnchors,
  onTooltipPointer,
  onWorkSignRect,
  pointerOnTooltip,
  pointTooltip,
  registerTooltipElement,
  tooltipAnchors,
  tooltipPointer,
  TooltipRect,
  useShownTooltip,
  useWorkPressing,
} from '../../lib/tooltipStore';
import { ProjectedAnchors } from './StreetSignCanvas';

interface PolePopoversProps {
  config: PortfolioConfig;
  enabled: boolean;
  weather: LiveWeatherState;
  musicPlaying: boolean;
  onSetMusicPlaying: (v: boolean) => void;
  onMusicCardFocusChange: (focused: boolean) => void;
}

const TOOLTIP_SCALE = 0.85;
const ENTER_SPRING = { type: 'spring' as const, stiffness: 411, damping: 25, mass: 0.7 };
const EXIT_EASE = { duration: 0.1, ease: [0.84, 0.02, 0.99, 0.2] as [number, number, number, number] };
const CLOCK_EXPAND_SPRING = { type: 'spring' as const, stiffness: 360, damping: 32, mass: 0.85 };
const CLOCK_DIAL_SPRING = { type: 'spring' as const, stiffness: 460, damping: 24, mass: 0.7, delay: 0.085 };
const PILL_EXPAND_SPRING = { type: 'spring' as const, stiffness: 380, damping: 32, mass: 0.8 };
const PILL_PRESS_EASE = { duration: 0.24, ease: [0.785, 0.135, 0.15, 0.86] as [number, number, number, number] };

const SOCIALS_CLIP =
  'path("M 64 0 L 336 0 c 22.4021 0 33.6032 0 42.1596 4.3597 a 40 40 0 0 1 17.4806 17.4806 c 4.3597 8.5565 4.3597 19.7575 4.3597 42.1596 L 400 64 L 400 236 c 0 22.4021 0 33.6032 -4.3597 42.1596 a 40 40 0 0 1 -17.4806 17.4806 c -8.5565 4.3597 -19.7575 4.3597 -42.1596 4.3597 L 336 300 L 64 300 c -22.4021 0 -33.6032 0 -42.1596 -4.3597 a 40 40 0 0 1 -17.4806 -17.4806 c -4.3597 -8.5565 -4.3597 -19.7575 -4.3597 -42.1596 L 0 236 L 0 64 c 0 -22.4021 0 -33.6032 4.3597 -42.1596 a 40 40 0 0 1 17.4806 -17.4806 c 8.5565 -4.3597 19.7575 -4.3597 42.1596 -4.3597 Z")';

const WEATHER_CLIP =
  'path("M 57.6 0 L 325.16 0 c 20.1619 0 30.2428 0 37.9437 3.9238 a 36 36 0 0 1 15.7326 15.7326 c 3.9238 7.7008 3.9238 17.7818 3.9238 37.9437 L 382.76 57.6 L 382.76 108.4 c 0 20.1619 0 30.2428 -3.9238 37.9437 a 36 36 0 0 1 -15.7326 15.7326 c -7.7008 3.9238 -17.7818 3.9238 -37.9437 3.9238 L 325.16 166 L 57.6 166 c -20.1619 0 -30.2428 0 -37.9437 -3.9238 a 36 36 0 0 1 -15.7326 -15.7326 c -3.9238 -7.7008 -3.9238 -17.7818 -3.9238 -37.9437 L 0 108.4 L 0 57.6 c 0 -20.1619 0 -30.2428 3.9238 -37.9437 a 36 36 0 0 1 15.7326 -15.7326 c 7.7008 -3.9238 17.7818 -3.9238 37.9437 -3.9238 Z")';

const MUSIC_CLIP =
  'path("M 51.2 0 L 348.8 0 c 17.9217 0 26.8825 0 33.7277 3.4878 a 32 32 0 0 1 13.9845 13.9845 c 3.4878 6.8452 3.4878 15.806 3.4878 33.7277 L 400 51.2 L 400 248.8 c 0 17.9217 0 26.8825 -3.4878 33.7277 a 32 32 0 0 1 -13.9845 13.9845 c -6.8452 3.4878 -15.806 3.4878 -33.7277 3.4878 L 348.8 300 L 51.2 300 c -17.9217 0 -26.8825 0 -33.7277 -3.4878 a 32 32 0 0 1 -13.9845 -13.9845 c -3.4878 -6.8452 -3.4878 -15.806 -3.4878 -33.7277 L 0 248.8 L 0 51.2 c 0 -17.9217 0 -26.8825 3.4878 -33.7277 a 32 32 0 0 1 13.9845 -13.9845 c 6.8452 -3.4878 15.806 -3.4878 33.7277 -3.4878 Z M 399 71.5 L 400 71.5 L 407.928 77.626 C 409.482 78.827 409.482 81.173 407.928 82.374 L 400 88.5 L 399 88.5 Z")';

const CARET_PATH =
  'M6.12614 1.16566C7.32712 -0.388551 9.67287 -0.388554 10.8739 1.16566L17 9.09361H0L6.12614 1.16566Z';

const XSvg: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M17.4033 3.5H20.2852L13.989 10.701L21.396 20.5H15.5964L11.054 14.557L5.85637 20.5H2.97269L9.70709 12.7977L2.60156 3.5H8.54839L12.6544 8.93215L17.4033 3.5ZM16.3918 18.7738H17.9887L7.68067 5.13549H5.96702L16.3918 18.7738Z" />
  </svg>
);

const DiscordSvg: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M19.6361 5.02282C18.1907 4.35757 16.6648 3.88563 15.0973 3.61903C14.8828 4.00449 14.6888 4.40107 14.5159 4.80712C12.8463 4.5542 11.1484 4.5542 9.47881 4.80712C9.30587 4.40111 9.1118 4.00453 8.8974 3.61903C7.32897 3.88788 5.80205 4.36094 4.35518 5.0263C1.48276 9.29853 0.70409 13.4647 1.09342 17.5716C2.77558 18.821 4.6584 19.7713 6.66003 20.3809C7.11074 19.7716 7.50956 19.1251 7.85226 18.4483C7.20135 18.204 6.57311 17.9024 5.9748 17.5473C6.13227 17.4325 6.28627 17.3142 6.43508 17.1994C8.17601 18.0224 10.0761 18.4491 12 18.4491C13.9238 18.4491 15.8239 18.0224 17.5648 17.1994C17.7154 17.3229 17.8694 17.4412 18.0251 17.5473C17.4257 17.903 16.7963 18.2051 16.1442 18.4501C16.4865 19.1265 16.8853 19.7724 17.3364 20.3809C19.3398 19.7737 21.224 18.8239 22.9065 17.5734C23.3633 12.8106 22.1261 8.68274 19.6361 5.02282ZM8.34541 15.0459C7.26047 15.0459 6.36414 14.0561 6.36414 12.8384C6.36414 11.6208 7.22932 10.6223 8.34195 10.6223C9.45458 10.6223 10.344 11.6208 10.325 12.8384C10.3059 14.0561 9.45112 15.0459 8.34541 15.0459ZM15.6545 15.0459C14.5678 15.0459 13.675 14.0561 13.675 12.8384C13.675 11.6208 14.5401 10.6223 15.6545 10.6223C16.7689 10.6223 17.6514 11.6208 17.6323 12.8384C17.6133 14.0561 16.7602 15.0459 15.6545 15.0459Z" />
  </svg>
);

const KyodoSvg: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" className={className}>
    <path d="M5 11 C4 6, 8 4.5, 10.5 8 L13.5 8 C16 4.5, 20 6, 19 11 C21 14.5, 19 19.5, 12 19.5 C5 19.5, 3 14.5, 5 11 Z" />
    <circle cx="9.6" cy="13.2" r="1.6" fill="currentColor" stroke="none" />
    <circle cx="14.4" cy="13.2" r="1.6" fill="currentColor" stroke="none" />
  </svg>
);

const PlatformIcon: React.FC<{ id: SocialItem['id']; className?: string }> = ({ id, className }) => {
  if (id === 'x') return <XSvg className={className} />;
  if (id === 'email') return <Mail className={className} />;
  if (id === 'discord') return <DiscordSvg className={className} />;
  return <KyodoSvg className={className} />;
};

function rubberBand(raw: number, reach: number, resist: number): number {
  const abs = Math.abs(raw);
  if (abs === 0 || reach <= 0) return 0;
  return Math.sign(raw) * ((abs * resist * reach) / (abs * resist + reach));
}

function solveCubicBezier(p1x: number, p1y: number, p2x: number, p2y: number, t: number): number {
  const x = Math.max(0, Math.min(1, t));
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 16; i++) {
    const m = (lo + hi) * 0.5;
    const xm = 3 * (1 - m) * (1 - m) * m * p1x + 3 * (1 - m) * m * m * p2x + m * m * m;
    if (xm < x) lo = m;
    else hi = m;
  }
  const u = (lo + hi) * 0.5;
  return 3 * (1 - u) * (1 - u) * u * p1y + 3 * (1 - u) * u * u * p2y + u * u * u;
}

const smoothstep01 = (e: number) => {
  const c = Math.max(0, Math.min(1, e));
  return c * c * (3 - 2 * c);
};

const modWrap = (i: number, n: number) => ((i % n) + n) % n;
const DECK_OFFSETS = [-2, -1, 0, 1, 2];

/**
 * 1. Persistent DOM Socials Popover (`socials:profiles`):
 * - Stays permanently mounted (`visibility: visible/hidden` via `useGone`) -> 0ms mount latency!
 * - Verbatim `useTooltipBlur` (`shutter: 180`) directional spring motion blur!
 * - Pauses internal 60fps card-deck RAF completely while hidden -> 0 idle CPU cost!
 */
const SocialsPopover: React.FC<{
  config: PortfolioConfig;
  shown: boolean;
}> = React.memo(({ config, shown }) => {
  const { socials, profile } = config;
  const nCards = socials.length;

  const [gone, markGone] = useGone(shown, 0.1);
  const visible = !gone;

  const [frontIndex, setFrontIndex] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [popoverHovered, setPopoverHovered] = useState(false);
  const [pillHovered, setPillHovered] = useState(false);
  const [copied, setCopied] = useState(false);

  const outerRef = useRef<HTMLDivElement>(null);
  const blurRef = useRef<HTMLDivElement>(null);
  const panelStretchRef = useRef<HTMLDivElement>(null);
  const deckWrapRef = useRef<HTMLDivElement>(null);
  const rulerTrackRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const blurCardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const shadeRefs = useRef<(HTMLDivElement | null)[]>([]);
  const shadowRefs = useRef<(HTMLDivElement | null)[]>([]);

  const getOrigin = useCallback(() => ({ x: 325.5, y: 0 }), []);
  const onFrame = useCallback(() => markTooltipRectDirty('socials:profiles'), []);
  const { onUpdate: onBlurUpdate, clear: clearBlur } = useTooltipBlur(outerRef, blurRef, getOrigin, {
    shutter: 180,
    active: visible,
    shown,
    onFrame,
  });

  useLayoutEffect(() => {
    registerTooltipElement('socials:profiles', outerRef.current, visible);
    return () => registerTooltipElement('socials:profiles', null, false);
  }, [visible]);

  const physRef = useRef({
    u: 0,
    v: 0,
    goal: 0,
    front: 0,
    mode: 'idle' as 'idle' | 'drag' | 'glide' | 'turn',
    turnFrom: 0,
    turnTo: 0,
    turnStart: 0,
    stretchY: 0,
    stretchVelY: 0,
    pullX: 0,
    pullVelX: 0,
    startX: 0,
    startY: 0,
    fromU: 0,
    leftBound: 0,
    rightBound: 0,
    moved: false,
    trail: [] as { x: number; time: number }[],
    prevCardX: [0, 0, 0, 0, 0],
    hovered: false,
    copied: false,
    autoNextAt: performance.now() * 0.001 + 1.8,
  });

  physRef.current.hovered = popoverHovered;
  physRef.current.copied = copied;

  const activeSocial = socials[modWrap(frontIndex, nCards)];

  const handleCopy = () => {
    navigator.clipboard?.writeText(activeSocial.copyText).catch(() => {});
    soundEngine.playCopy();
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1000);
  };

  useEffect(() => {
    if (!visible) return;
    let raf = 0;
    let lastT = performance.now() * 0.001;
    physRef.current.autoNextAt = lastT + 1.8;

    const applyDom = (dt: number) => {
      const p = physRef.current;
      const u = p.u;

      if (deckWrapRef.current) {
        deckWrapRef.current.style.transform = `translate3d(${p.pullX.toFixed(2)}px, ${p.stretchY.toFixed(2)}px, 0)`;
      }
      if (panelStretchRef.current) {
        const stretchScaleX = 1 + Math.min(0.05, Math.abs(p.pullX) / 280);
        const shiftX = p.pullX * 0.45;
        panelStretchRef.current.style.transform =
          Math.abs(p.pullX) > 0.05
            ? `translate3d(${shiftX.toFixed(2)}px, 0, 0) scaleX(${stretchScaleX.toFixed(4)})`
            : '';
      }

      if (rulerTrackRef.current) {
        const wrappedCont = modWrap(u, nCards);
        rulerTrackRef.current.style.transform = `translate3d(${(1.5 - wrappedCont) * 86}px, 0, 0)`;
      }

      for (let slot = 0; slot < DECK_OFFSETS.length; slot++) {
        const at = p.front + DECK_OFFSETS[slot];
        const rel = at - u;
        const absR = Math.abs(rel);
        const sgn = Math.sign(rel);
        const c = Math.min(absR, 1);
        const d = Math.max(absR - 1, 0);

        const x = sgn * 89 * (c + d);
        const y = 20 * c;
        const z = -176 * (c + d);
        const rotY = sgn * (-50 * c);
        const transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, ${z.toFixed(2)}px) rotateY(${rotY.toFixed(2)}deg)`;
        const stack = String(Math.round((4 - absR) * 100));
        // Verbatim `19dsl7yknr63m.js`: immediate neighbors (`±1`) have 0% darkening; only cards further back dim!
        const shade = d > 0 ? Math.min(1, d) : 0;
        const cast = smoothstep01(Math.max(0, 1 - 2 * absR));

        const cardEl = cardRefs.current[slot];
        if (cardEl) {
          cardEl.style.transform = transform;
          cardEl.style.zIndex = stack;
          cardEl.style.opacity = absR > 2.05 ? '0' : '1';
        }

        const blurEl = blurCardRefs.current[slot];
        if (blurEl) {
          const speedPx = absR < 1.35 && dt > 0 ? Math.abs(x - p.prevCardX[slot]) : 0;
          const sigma = Math.min(4.2, speedPx * 0.055);
          if (sigma >= 0.35) {
            const sx = 1 + Math.min(0.035, 0.009 * sigma);
            blurEl.style.filter = `blur(${sigma.toFixed(2)}px)`;
            blurEl.style.transform = `scaleX(${sx.toFixed(4)})`;
          } else if (blurEl.style.filter) {
            blurEl.style.filter = '';
            blurEl.style.transform = '';
          }
        }
        p.prevCardX[slot] = x;

        const shadeEl = shadeRefs.current[slot];
        if (shadeEl) shadeEl.style.opacity = shade.toFixed(3);

        const shadowEl = shadowRefs.current[slot];
        if (shadowEl) {
          shadowEl.style.transform = transform;
          shadowEl.style.opacity = cast.toFixed(3);
          // CRITICAL CSS spec: use `'inherit'` (NEVER `'visible'`) so parent `visibility: hidden` hides all card shadows!
          shadowEl.style.visibility = cast > 0.01 ? 'inherit' : 'hidden';
        }
      }
    };

    const tick = () => {
      const now = performance.now() * 0.001;
      const dt = Math.min(0.05, Math.max(0.001, now - lastT));
      lastT = now;
      const p = physRef.current;

      if (p.mode === 'drag') {
        const prevU = p.u;
        const alpha = 1 - Math.exp(-dt / 0.06);
        p.u += (p.goal - p.u) * alpha;
        p.v = (p.u - prevU) / dt;
        const rounded = Math.round(p.u);
        if (rounded !== p.front) {
          p.front = rounded;
          soundEngine.playHover(680 + modWrap(rounded, nCards) * 70);
          setFrontIndex(rounded);
        }
      } else if (p.mode === 'glide') {
        const acc = 110 * (p.goal - p.u) - 21 * p.v;
        p.v += acc * dt;
        p.u += p.v * dt;
        const rounded = Math.round(p.u);
        if (rounded !== p.front) {
          p.front = rounded;
          soundEngine.playHover(680 + modWrap(rounded, nCards) * 70);
          setFrontIndex(rounded);
        }
        if (Math.abs(p.goal - p.u) < 0.0015 && Math.abs(p.v) < 0.01) {
          p.u = p.goal;
          p.v = 0;
          p.mode = 'idle';
          p.autoNextAt = now + 1.8;
        }
      } else if (p.mode === 'turn') {
        const prog = Math.min(1, (now - p.turnStart) / 0.95);
        const eased = solveCubicBezier(0.64, 0.04, 0, 1, prog);
        p.u = p.turnFrom + (p.turnTo - p.turnFrom) * eased;
        const rounded = Math.round(p.u);
        if (rounded !== p.front) {
          p.front = rounded;
          setFrontIndex(rounded);
        }
        if (prog >= 1) {
          p.u = p.turnTo;
          p.v = 0;
          p.mode = 'idle';
          p.autoNextAt = now + 1.8;
        }
      } else {
        if (!p.hovered && !p.copied && now >= p.autoNextAt) {
          p.mode = 'turn';
          p.turnFrom = p.u;
          p.turnTo = Math.round(p.u) + 1;
          p.turnStart = now;
        } else if (p.hovered || p.copied) {
          p.autoNextAt = now + 1.4;
        }
      }

      if (p.mode !== 'drag') {
        if (Math.abs(p.stretchY) > 0.05 || Math.abs(p.stretchVelY) > 0.1) {
          const ay = -400 * p.stretchY - 30 * p.stretchVelY;
          p.stretchVelY += ay * dt;
          p.stretchY += p.stretchVelY * dt;
        } else {
          p.stretchY = 0;
          p.stretchVelY = 0;
        }
        if (Math.abs(p.pullX) > 0.05 || Math.abs(p.pullVelX) > 0.1) {
          const ax = -400 * p.pullX - 30 * p.pullVelX;
          p.pullVelX += ax * dt;
          p.pullX += p.pullVelX * dt;
        } else {
          p.pullX = 0;
          p.pullVelX = 0;
        }
      }

      const isSettledIdle =
        p.mode === 'idle' &&
        Math.abs(p.stretchY) < 1e-4 &&
        Math.abs(p.pullX) < 1e-4 &&
        Math.abs(p.v) < 1e-4;
      if (!isSettledIdle || !domSettled) {
        applyDom(dt);
        domSettled = isSettledIdle;
      }
      raf = requestAnimationFrame(tick);
    };

    let domSettled = false;
    applyDom(0);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [nCards, visible]);

  useEffect(() => {
    const el = deckWrapRef.current;
    if (!el || !visible) return;
    let snapTimer: number | null = null;
    const onWheel = (e: WheelEvent) => {
      // Only handle horizontal wheel gestures so vertical page scrolling is never hijacked!
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) return;
      const rawDelta = e.deltaX;
      if (Math.abs(rawDelta) < 2) return;
      e.preventDefault();
      const p = physRef.current;
      if (p.mode === 'drag') return;
      const step = (rawDelta * (e.deltaMode === 1 ? 16 : 1)) / (140 * TOOLTIP_SCALE);
      p.mode = 'glide';
      p.u += Math.tanh(step / 0.85) * 0.85;
      p.goal = p.u;
      p.v = 0;
      const rounded = Math.round(p.u);
      if (rounded !== p.front) {
        p.front = rounded;
        soundEngine.playHover(680 + modWrap(rounded, nCards) * 70);
        setFrontIndex(rounded);
      }
      if (snapTimer !== null) window.clearTimeout(snapTimer);
      snapTimer = window.setTimeout(() => {
        snapTimer = null;
        if (physRef.current.mode !== 'drag') {
          physRef.current.goal = Math.round(physRef.current.u);
          physRef.current.mode = 'glide';
        }
      }, 120);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      if (snapTimer !== null) window.clearTimeout(snapTimer);
    };
  }, [nCards, visible]);

  const renderCard = (item: SocialItem) => {
    const isDemo = Boolean(item.useDemoAssets);
    if (item.id === 'x') {
      return (
        <div className="font-inter flex h-full w-full flex-col overflow-hidden rounded-[26px] bg-[#0B0B0D] text-white shadow-xl ring-1 ring-white/10">
          <div className="relative h-[78px] w-full shrink-0 overflow-hidden bg-[#18181b]">
            {isDemo ? (
              <img src={pubUrl('/tooltips/x/banner.jpg')} alt="" draggable={false} className="h-full w-full object-cover" />
            ) : (
              <div className="h-full w-full bg-gradient-to-br from-zinc-700 to-zinc-900" />
            )}
          </div>
          <div className="relative flex-1 px-3.5 pb-3 pt-1">
            {isDemo ? (
              <img
                src={pubUrl('/tooltips/x/avatar.jpg')}
                alt={profile.name}
                draggable={false}
                className="absolute -top-7 left-3.5 h-[52px] w-[52px] rounded-full object-cover ring-[3px] ring-[#0B0B0D]"
              />
            ) : (
              <div className="absolute -top-7 left-3.5 flex h-[52px] w-[52px] items-center justify-center rounded-full bg-zinc-800 text-[15px] font-semibold text-zinc-300 ring-[3px] ring-[#0B0B0D]">
                {profile.name.slice(0, 1)}
              </div>
            )}
            <div className="flex justify-end gap-1.5 pt-1">
              <span className="flex h-6 w-6 items-center justify-center rounded-full border border-white/15">
                <img src={pubUrl('/tooltips/x/notify.svg')} alt="" className="h-3.5 w-3.5 opacity-85" />
              </span>
              <span className="flex h-6 w-6 items-center justify-center rounded-full border border-white/15">
                <img src={pubUrl('/tooltips/x/share.svg')} alt="" className="h-3.5 w-3.5 opacity-85" />
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-1 text-[13.5px] font-bold leading-tight">
              <span>{profile.name}</span>
              <img src={pubUrl('/tooltips/x/verified.svg')} alt="" className="h-3.5 w-3.5" />
              {isDemo && <img src={pubUrl('/tooltips/x/affiliate.jpg')} alt="" className="h-3.5 w-3.5 rounded-[3px] object-cover" />}
            </div>
            <div className="text-[11px] text-[#71767b]">{item.handle}</div>
            <div className="mt-1.5 line-clamp-2 text-[10.5px] leading-[1.32] text-[#e7e9ea]">{item.bio}</div>
            <div className="mt-1.5 flex items-center gap-2.5 text-[9.5px] text-[#71767b]">
              <span className="inline-flex items-center gap-1">
                <img src={pubUrl('/tooltips/x/briefcase.svg')} alt="" className="h-2.5 w-2.5 opacity-70" />
                Design
              </span>
              <span className="inline-flex items-center gap-1">
                <img src={pubUrl('/tooltips/x/joined.svg')} alt="" className="h-2.5 w-2.5 opacity-70" />
                Joined 2020
              </span>
            </div>
          </div>
        </div>
      );
    }

    if (item.id === 'email') {
      const em = item.emailPreview!;
      return (
        <div className="font-inter flex h-full w-full flex-col overflow-hidden rounded-[26px] bg-[#141416] px-4 py-3 text-white shadow-xl ring-1 ring-white/10">
          <div className="flex items-center justify-between">
            <img src={pubUrl('/tooltips/mail/close.png')} alt="" draggable={false} className="h-6 w-6 rounded-full object-contain" />
            <div className="flex items-center gap-2">
              <img src={pubUrl('/tooltips/mail/bell.svg')} alt="" draggable={false} className="h-3.5 w-3.5 opacity-60" />
              <img src={pubUrl('/tooltips/mail/send.png')} alt="" draggable={false} className="h-6 w-6 rounded-full object-contain" />
            </div>
          </div>
          <div className="mt-2.5 truncate text-[15px] font-semibold tracking-tight text-white">{em.subject}</div>
          <div className="mt-2 space-y-1 border-b border-white/10 pb-2 text-[10.5px] text-zinc-400">
            <div>
              To: <span className="text-[#38bdf8]">{em.to}</span>
            </div>
            <div className="truncate">Cc/Bcc, From: {em.from}</div>
            <div className="truncate">
              Subject: <span className="text-zinc-200">{em.subject}</span>
            </div>
          </div>
          <div className="mt-2 text-[11px] leading-[1.4] text-zinc-300">{em.body}</div>
        </div>
      );
    }

    if (item.id === 'kyodo') {
      return (
        <div className="font-inter flex h-full w-full flex-col overflow-hidden rounded-[26px] bg-[#2a0c35] text-white shadow-xl ring-1 ring-fuchsia-400/20">
          <div className="relative h-[86px] w-full shrink-0 overflow-hidden bg-[#3c124d]">
            {isDemo ? (
              <img src={pubUrl('/tooltips/kyodo/banner.webp')} alt="" draggable={false} className="h-full w-full object-cover" />
            ) : (
              <div className="h-full w-full bg-gradient-to-tr from-zinc-800 to-zinc-700" />
            )}
          </div>
          <div className="relative flex flex-1 flex-col items-center px-4 pb-3 pt-8 text-center">
            {isDemo ? (
              <img
                src={pubUrl('/tooltips/kyodo/avatar.webp')}
                alt={profile.name}
                draggable={false}
                className="absolute -top-7 h-[56px] w-[56px] rounded-full object-cover ring-[3px] ring-[#2a0c35]"
              />
            ) : (
              <div className="absolute -top-7 flex h-[56px] w-[56px] items-center justify-center rounded-full bg-zinc-800 text-[16px] font-semibold text-zinc-200 ring-[3px] ring-[#2a0c35]">
                {profile.name.slice(0, 1)}
              </div>
            )}
            <div className="text-[14px] font-semibold leading-tight text-white">{profile.name}</div>
            <div className="text-[10.5px] text-fuchsia-200/70">{item.handle}</div>
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[9.5px] text-fuchsia-100">
              <img src={pubUrl('/tooltips/kyodo/calendar.svg')} alt="" className="h-2.5 w-2.5 opacity-80" />
              <span>{item.kyodoPreview?.memberSince}</span>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="font-inter relative flex h-full w-full flex-col overflow-hidden rounded-[26px] bg-white text-[#111] shadow-xl ring-2 ring-fuchsia-300/50">
        <div className="relative h-[74px] w-full shrink-0 overflow-hidden bg-fuchsia-50">
          {isDemo ? (
            <img src={pubUrl('/tooltips/discord/banner.webp')} alt="" draggable={false} className="h-full w-full object-cover" />
          ) : (
            <div className="h-full w-full bg-gradient-to-r from-zinc-100 to-zinc-200" />
          )}
        </div>
        <div className="relative flex-1 px-3.5 pb-3 pt-6">
          <div className="absolute -top-7 left-3 h-[54px] w-[54px]">
            {isDemo ? (
              <>
                <img
                  src={pubUrl('/tooltips/discord/avatar.webp')}
                  alt={profile.name}
                  draggable={false}
                  className="h-full w-full rounded-full object-cover ring-[3px] ring-white"
                />
                <img
                  src={pubUrl('/tooltips/discord/decoration.png')}
                  alt=""
                  draggable={false}
                  className="pointer-events-none absolute -inset-1.5 h-[66px] w-[66px] object-contain"
                />
              </>
            ) : (
              <div className="flex h-full w-full items-center justify-center rounded-full bg-zinc-200 text-[16px] font-bold text-zinc-600 ring-[3px] ring-white">
                {profile.name.slice(0, 1)}
              </div>
            )}
            <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-[#f23f43] ring-2 ring-white" />
          </div>

          {isDemo && (
            <div className="absolute right-3 top-1.5 flex items-center gap-1">
              <img src={pubUrl('/tooltips/discord/badge-nitro.png')} alt="" className="h-3.5 w-3.5 object-contain" />
              <img src={pubUrl('/tooltips/discord/badge-boost.png')} alt="" className="h-3.5 w-3.5 object-contain" />
            </div>
          )}

          <div className="mt-1 flex items-center gap-1.5">
            <span className="text-[14px] font-bold text-[#111]">{profile.name}</span>
            {isDemo && <img src={pubUrl('/tooltips/discord/status-emoji.webp')} alt="" className="h-3.5 w-3.5 object-contain" />}
          </div>
          <div className="text-[10.5px] text-zinc-500">
            {item.handle} · {item.discordPreview?.pronouns}
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-zinc-50 px-2 py-1 text-[9.5px] text-zinc-700">
            {isDemo && <img src={pubUrl('/tooltips/discord/bio-emoji.webp')} alt="" className="h-3.5 w-3.5 shrink-0 object-contain" />}
            <span className="truncate">{item.discordPreview?.status}</span>
            <img src={pubUrl('/tooltips/discord/x-icon.png')} alt="" className="ml-auto h-3 w-3 shrink-0 opacity-70" />
          </div>
        </div>
      </div>
    );
  };

  return (
    <motion.div
      ref={outerRef}
      data-tooltip="socials:profiles"
      initial={false}
      animate={
        shown
          ? { opacity: 1, scale: TOOLTIP_SCALE, y: 0, transition: ENTER_SPRING }
          : gone
            ? { opacity: 0, scale: TOOLTIP_SCALE * 0.5, y: -20, transition: { duration: 0 } }
            : { opacity: 0, scale: TOOLTIP_SCALE * 0.5, y: 0, transition: EXIT_EASE }
      }
      onUpdate={onBlurUpdate}
      onAnimationComplete={() => {
        markTooltipRectDirty('socials:profiles');
        clearBlur();
        if (!shown && !gone && outerRef.current) {
          outerRef.current.style.visibility = 'hidden';
          markGone();
        }
      }}
      style={{
        transformOrigin: '325.5px 0px',
        visibility: visible ? 'visible' : 'hidden',
        pointerEvents: shown ? 'auto' : 'none',
      }}
      onMouseEnter={() => {
        setPopoverHovered(true);
        pointerOnTooltip(true);
        pointTooltip('socials');
      }}
      onMouseLeave={() => {
        setPopoverHovered(false);
        pointerOnTooltip(false);
        leaveTooltip();
      }}
      className="font-gt relative w-[400px]"
    >
      <motion.div
        aria-hidden="true"
        initial={{ opacity: 0 }}
        animate={
          shown
            ? { opacity: 1, transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] } }
            : gone
              ? { opacity: 0, transition: { duration: 0 } }
              : { opacity: 0, transition: EXIT_EASE }
        }
        style={{
          inset: '-32px -140px -140px -140px',
          background:
            'radial-gradient(ellipse 50% 50% at 50% 48%, rgb(255 255 255 / 0.96) 0%, rgb(255 255 255 / 0.9) 45%, rgb(255 255 255 / 0.64) 68%, rgb(255 255 255 / 0.24) 84%, rgb(255 255 255 / 0) 100%)',
        }}
        className="pointer-events-none absolute -z-10"
      />

      <div ref={blurRef} className="will-change-transform">
        <div className="will-change-transform">
          <div className="flex justify-end pr-[66px]">
            <svg width="17" height="10" viewBox="0 0 17 9.09361" fill="#191919" className="-mb-[1px]">
              <path d={CARET_PATH} />
            </svg>
          </div>

          <div ref={panelStretchRef} className="teki-popover-shadow relative h-[300px] w-[400px] rounded-[40px] will-change-transform">
            <div style={{ clipPath: SOCIALS_CLIP }} className="relative h-[300px] w-[400px] bg-[#191919] text-white">
              <div className="absolute inset-x-0 top-[28px] z-20 flex h-[44px] items-center justify-center px-6">
                <AnimatePresence mode="wait">
                  {copied ? (
                    <motion.button
                      key="copied"
                      initial={{ scale: 0.86, opacity: 0, filter: 'blur(3px)' }}
                      animate={{ scale: 1, opacity: 1, filter: 'blur(0px)' }}
                      exit={{ scale: 0.92, opacity: 0 }}
                      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                      style={{ fontVariationSettings: '"wdth" 100, "opsz" 30' }}
                      className="font-gt flex h-[42px] items-center gap-2 rounded-full bg-[#00aeff] px-7 text-[18.5px] font-medium text-white"
                    >
                      <span>Copied</span>
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-[#00aeff]">
                        <Check className="h-3 w-3 stroke-[3.2]" />
                      </span>
                    </motion.button>
                  ) : isDragging ? (
                    <motion.div
                      key="ruler"
                      initial={{ opacity: 0, filter: 'blur(4px)' }}
                      animate={{ opacity: 1, filter: 'blur(0px)' }}
                      exit={{ opacity: 0, filter: 'blur(4px)' }}
                      transition={{ duration: 0.16 }}
                      style={{
                        maskImage: 'linear-gradient(to right, transparent 0%, black 18%, black 82%, transparent 100%)',
                        WebkitMaskImage: 'linear-gradient(to right, transparent 0%, black 18%, black 82%, transparent 100%)',
                      }}
                      className="relative flex h-[42px] w-[310px] items-center justify-center overflow-hidden rounded-full bg-[#242424]"
                    >
                      <div ref={rulerTrackRef} className="flex items-center will-change-transform">
                        {socials.map((s, i) => (
                          <React.Fragment key={s.id}>
                            <div
                              className={`flex w-[32px] shrink-0 items-center justify-center transition-transform ${
                                i === modWrap(frontIndex, nCards) ? 'scale-125 text-white' : 'scale-95 text-zinc-500'
                              }`}
                            >
                              <PlatformIcon id={s.id} className="h-[17px] w-[17px]" />
                            </div>
                            {i < socials.length - 1 && (
                              <div className="flex w-[54px] shrink-0 items-center justify-evenly opacity-45">
                                {[0, 1, 2, 3, 4].map((tk) => (
                                  <span key={tk} className={`w-[1.5px] rounded-full bg-zinc-300 ${tk === 2 ? 'h-3.5' : 'h-2'}`} />
                                ))}
                              </div>
                            )}
                          </React.Fragment>
                        ))}
                      </div>
                    </motion.div>
                  ) : activeSocial.id === 'discord' || !activeSocial.href ? (
                    <motion.button
                      key={`pill-${activeSocial.id}`}
                      initial={{ opacity: 0, filter: 'blur(4px)' }}
                      animate={{ opacity: 1, filter: 'blur(0px)' }}
                      exit={{ opacity: 0, filter: 'blur(4px)' }}
                      transition={{ duration: 0.22, ease: [0.19, 1, 0.22, 1] }}
                      onMouseEnter={() => setPillHovered(true)}
                      onMouseLeave={() => setPillHovered(false)}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCopy();
                      }}
                      style={{ fontVariationSettings: '"wdth" 100, "opsz" 30' }}
                      className="font-gt flex h-[42px] items-center gap-2 rounded-[46px] bg-[#242424] px-[25px] text-[18.5px] font-medium tracking-[-0.015em] text-white transition-colors hover:bg-[#2E2E30]"
                    >
                      <PlatformIcon id={activeSocial.id} className="h-[18px] w-[18px] text-white" />
                      <span>
                        <span className="text-[#6d6d6d]">
                          {activeSocial.displayUrl.includes('/') ? activeSocial.displayUrl.split('/')[0] + '/' : ''}
                        </span>
                        <span>
                          {activeSocial.displayUrl.includes('/') ? activeSocial.displayUrl.split('/')[1] : activeSocial.displayUrl}
                        </span>
                      </span>
                      <motion.span
                        animate={{ width: pillHovered ? 20 : 0, opacity: pillHovered ? 1 : 0 }}
                        transition={{ duration: 0.3, ease: [0.19, 1, 0.22, 1] }}
                        className="inline-flex items-center overflow-hidden text-[#6d6d6d]"
                      >
                        <Copy className="h-4 w-4 shrink-0" />
                      </motion.span>
                    </motion.button>
                  ) : (
                    <motion.a
                      key={`pill-${activeSocial.id}`}
                      href={activeSocial.href}
                      target={activeSocial.id === 'email' ? undefined : '_blank'}
                      rel={activeSocial.id === 'email' ? undefined : 'noopener noreferrer'}
                      initial={{ opacity: 0, filter: 'blur(4px)' }}
                      animate={{ opacity: 1, filter: 'blur(0px)' }}
                      exit={{ opacity: 0, filter: 'blur(4px)' }}
                      transition={{ duration: 0.22, ease: [0.19, 1, 0.22, 1] }}
                      onMouseEnter={() => setPillHovered(true)}
                      onMouseLeave={() => setPillHovered(false)}
                      onPointerDown={(e) => e.stopPropagation()}
                      style={{ fontVariationSettings: '"wdth" 100, "opsz" 30' }}
                      className="font-gt flex h-[42px] items-center gap-2 rounded-[46px] bg-[#242424] px-[25px] text-[18.5px] font-medium tracking-[-0.015em] text-white transition-colors hover:bg-[#2E2E30]"
                    >
                      <PlatformIcon id={activeSocial.id} className="h-[18px] w-[18px] text-white" />
                      <span>
                        {activeSocial.id === 'email' ? (
                          <>
                            <span className="text-[#6d6d6d]">mailto:</span>
                            <span>{activeSocial.displayUrl}</span>
                          </>
                        ) : (
                          <>
                            <span className="text-[#6d6d6d]">
                              {activeSocial.displayUrl.includes('/') ? activeSocial.displayUrl.split('/')[0] + '/' : ''}
                            </span>
                            <span>
                              {activeSocial.displayUrl.includes('/') ? activeSocial.displayUrl.split('/')[1] : activeSocial.displayUrl}
                            </span>
                          </>
                        )}
                      </span>
                      <motion.span
                        animate={{ width: pillHovered ? 20 : 0, opacity: pillHovered ? 1 : 0 }}
                        transition={{ duration: 0.3, ease: [0.19, 1, 0.22, 1] }}
                        className="inline-flex items-center overflow-hidden text-[#6d6d6d]"
                      >
                        <ArrowUpRight className="h-4 w-4 shrink-0" />
                      </motion.span>
                    </motion.a>
                  )}
                </AnimatePresence>
              </div>

              <div
                ref={deckWrapRef}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  const p = physRef.current;
                  const rect = e.currentTarget.getBoundingClientRect();
                  p.mode = 'drag';
                  p.startX = e.clientX;
                  p.startY = e.clientY;
                  p.fromU = p.u;
                  p.goal = p.u;
                  p.leftBound = rect.left;
                  p.rightBound = rect.right;
                  p.moved = false;
                  p.trail = [{ x: e.clientX, time: e.timeStamp }];
                  setIsDragging(true);
                  grabTooltip(true);
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  const p = physRef.current;
                  if (p.mode !== 'drag') return;
                  if (!p.moved && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > 4) {
                    p.moved = true;
                  }
                  p.goal = p.fromU - (e.clientX - p.startX) / (140 * TOOLTIP_SCALE);
                  p.stretchY = rubberBand((e.clientY - p.startY) / TOOLTIP_SCALE, 40, 0.55);
                  const clampedX = Math.min(Math.max(e.clientX, p.leftBound), p.rightBound);
                  const overX = e.clientX - clampedX;
                  p.pullX = overX !== 0 ? rubberBand(overX / TOOLTIP_SCALE, 14, 0.12) : 0;

                  p.trail.push({ x: e.clientX, time: e.timeStamp });
                  while (p.trail.length > 2 && e.timeStamp - p.trail[0].time > 80) {
                    p.trail.shift();
                  }
                }}
                onPointerUp={(e) => {
                  const p = physRef.current;
                  if (p.mode !== 'drag') return;
                  setIsDragging(false);
                  grabTooltip(false, { x: e.clientX, y: e.clientY });
                  try {
                    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
                  } catch {
                    /* ignore */
                  }
                  const first = p.trail[0];
                  const last = p.trail[p.trail.length - 1];
                  const stale = !first || !last || e.timeStamp - last.time > 45;
                  const spanSec = first && last ? Math.max((last.time - first.time) / 1000, 0.001) : 1;
                  const rawVel = stale ? 0 : -((last.x - first.x) / (140 * TOOLTIP_SCALE)) / spanSec;
                  const vCand = Math.abs(rawVel) > 0.15 ? rawVel : stale ? 0 : p.v;
                  const clampedVel = Math.tanh(vCand / 14) * 14;
                  const cur = p.u;
                  const curRound = Math.round(cur);
                  let target = Math.round(cur + clampedVel * 0.25);
                  if (target === curRound && Math.abs(clampedVel) > 0.75) {
                    target = curRound + Math.sign(clampedVel);
                  }
                  target = Math.max(curRound - 4, Math.min(curRound + 4, target));
                  p.goal = target;
                  p.v = clampedVel;
                  p.mode = 'glide';
                }}
                onPointerCancel={(e) => {
                  const p = physRef.current;
                  if (p.mode !== 'drag') return;
                  setIsDragging(false);
                  grabTooltip(false, { x: e.clientX, y: e.clientY });
                  p.goal = Math.round(p.u);
                  p.mode = 'glide';
                }}
                style={{ perspective: '2400px', perspectiveOrigin: '50% 86px' }}
                className={`absolute inset-x-0 bottom-0 top-[100px] touch-none select-none overflow-hidden will-change-transform ${
                  isDragging ? 'cursor-grabbing' : 'cursor-grab'
                }`}
              >
                {DECK_OFFSETS.map((off, slot) => (
                  <div
                    key={`shadow-${slot}`}
                    ref={(el) => {
                      shadowRefs.current[slot] = el;
                    }}
                    style={{
                      borderRadius: '28px',
                      boxShadow: '0px 34px 79px 39px #191919',
                      zIndex: Math.round((3.5 - Math.abs(off)) * 100),
                    }}
                    className="pointer-events-none absolute bottom-0 left-1/2 top-0 -ml-[137.5px] w-[275px] will-change-transform"
                  />
                ))}

                {DECK_OFFSETS.map((off, slot) => {
                  const at = frontIndex + off;
                  const item = socials[modWrap(at, nCards)];
                  return (
                    <div
                      key={`slot-${modWrap(at, DECK_OFFSETS.length)}`}
                      ref={(el) => {
                        cardRefs.current[slot] = el;
                      }}
                      onClick={() => {
                        const p = physRef.current;
                        if (p.moved || off === 0) return;
                        p.mode = 'glide';
                        p.goal = p.front + off;
                        soundEngine.playTap();
                      }}
                      style={{ transformStyle: 'preserve-3d' }}
                      className="absolute bottom-0 left-1/2 top-0 -ml-[137.5px] w-[275px] select-none will-change-transform"
                    >
                      <div
                        ref={(el) => {
                          blurCardRefs.current[slot] = el;
                        }}
                        className="relative h-full w-full overflow-hidden rounded-[28px]"
                      >
                        {renderCard(item)}
                        <div
                          ref={(el) => {
                            shadeRefs.current[slot] = el;
                          }}
                          style={{ background: '#191919', opacity: 0 }}
                          className="pointer-events-none absolute inset-0 rounded-[28px]"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
});

/**
 * 2. Persistent DOM Clock & Weather Popover (`status:clockWeather`):
 * - Verbatim `useTooltipBlur` (`shutter: 180`) + independent `clip-path` panel unfold (`spring(360,32,0.85)`)
 *   + 85ms-delayed analog clock dial spring (`spring(460,24,0.7)`) + sun-arc draw (`0.56s @ 0.07s`)!
 */
const WeatherClockPopover: React.FC<{
  config: PortfolioConfig;
  weather: LiveWeatherState;
  shown: boolean;
}> = React.memo(({ config, weather, shown }) => {
  const { city, airportCode, utcOffsetLabel, sunriseMinutes, sunsetMinutes } = config.weather;
  const reduced = useReducedMotion();
  const [gone, markGone] = useGone(shown, 0.1);
  const visible = !gone;

  const outerRef = useRef<HTMLDivElement>(null);
  const blurRef = useRef<HTMLDivElement>(null);
  const shadowBoxRef = useRef<HTMLDivElement>(null);
  const clipBoxRef = useRef<HTMLDivElement>(null);
  const secHandRef = useRef<SVGLineElement>(null);
  const expandMV = useMotionValue(0);

  // Verbatim `53917` rounded-square ray-intersection tick marks (corner ticks reach snugly into squircle corners!)
  const clockTicks = React.useMemo(() => {
    const outerLimit = 60 - 7.5; // 52.5
    const cornerR = Math.max(0, (24 / 138) * 120 - 7.5); // ~13.37
    const straight = outerLimit - cornerR;
    const ticks: { x1: number; y1: number; x2: number; y2: number; stroke: string; width: number }[] = [];
    for (let i = 0; i < 60; i++) {
      const isHour = i % 5 === 0;
      const isCard = i % 15 === 0;
      const ang = (i / 60) * Math.PI * 2 - Math.PI * 0.5;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const ax = Math.abs(ca);
      const ay = Math.abs(sa);
      let rOut = Math.min(ax > 1e-6 ? outerLimit / ax : Infinity, ay > 1e-6 ? outerLimit / ay : Infinity);
      if (cornerR > 0 && ax * rOut > straight && ay * rOut > straight) {
        const u = ax * straight + ay * straight;
        const disc = Math.max(0, u * u - (2 * straight * straight - cornerR * cornerR));
        rOut = u + Math.sqrt(disc);
      }
      const len = isCard ? 9.5 : isHour ? 16.5 : 5.5;
      const rIn = Math.max(8, rOut - len);
      ticks.push({
        x1: 60 + ca * rIn,
        y1: 60 + sa * rIn,
        x2: 60 + ca * rOut,
        y2: 60 + sa * rOut,
        stroke: isHour ? '#ffffff' : '#565656',
        width: isHour ? 1.3 : 1.05,
      });
    }
    return ticks;
  }, []);

  const getOrigin = useCallback((w: number, h: number) => ({ x: w * 0.85, y: h }), []);
  const onFrame = useCallback(() => markTooltipRectDirty('status:clockWeather'), []);
  const { onUpdate: onBlurUpdate, clear: clearBlur } = useTooltipBlur(outerRef, blurRef, getOrigin, {
    shutter: 180,
    active: visible,
    shown,
    onFrame,
  });

  useLayoutEffect(() => {
    registerTooltipElement('status:clockWeather', outerRef.current, visible);
    return () => registerTooltipElement('status:clockWeather', null, false);
  }, [visible]);

  // Independent `clip-path` right-to-left horizontal panel unfold spring + synchronized shadow scaleX!
  useEffect(() => {
    const applyClip = (v: number) => {
      const el = clipBoxRef.current;
      const sh = shadowBoxRef.current;
      const clamped = Math.max(0, Math.min(1, v));
      if (el) {
        if (clamped >= 0.995) {
          el.style.clipPath = 'none';
        } else {
          const leftInset = (1 - clamped) * 210;
          el.style.clipPath = `inset(0px 0px 0px ${leftInset.toFixed(1)}px round 36px)`;
        }
      }
      if (sh) {
        const sx = (382.76 - (1 - clamped) * 210) / 382.76;
        sh.style.transform = clamped >= 0.995 ? '' : `scaleX(${sx.toFixed(4)})`;
      }
    };
    const unsub = expandMV.on('change', applyClip);
    applyClip(expandMV.get());
    return unsub;
  }, [expandMV]);

  useLayoutEffect(() => {
    if (shown) {
      if (reduced) {
        expandMV.jump(1);
        return;
      }
      const ctrl = animate(expandMV, 1, CLOCK_EXPAND_SPRING);
      return () => ctrl.stop();
    } else if (gone || reduced) {
      expandMV.jump(0);
    } else {
      const ctrl = animate(expandMV, 0, EXIT_EASE);
      return () => ctrl.stop();
    }
  }, [shown, gone, reduced, expandMV]);

  // Pure CSS compositor second-hand sweep (ZERO 60fps JS rAF / SVG attribute mutation inside blurred popover!)
  const secDelaySec = React.useMemo(() => {
    const now = new Date();
    return -(now.getSeconds() + now.getMilliseconds() / 1000);
  }, [visible]);

  const hourDeg = ((weather.hours % 12) + weather.minutes / 60) * 30;
  const minDeg = (weather.minutes + weather.seconds / 60) * 6;
  const frac = (weather.minutesOfDay % 1440) / 1440;
  const sunX = 10 + frac * 160;
  const sunY = 23 + Math.cos(frac * Math.PI * 2) * 15.5;
  const isDay = weather.minutesOfDay >= sunriseMinutes && weather.minutesOfDay <= sunsetMinutes;

  return (
    <motion.div
      ref={outerRef}
      data-tooltip="status:clockWeather"
      initial={false}
      animate={
        shown
          ? { opacity: 1, scale: TOOLTIP_SCALE, y: 0, transition: ENTER_SPRING }
          : gone
            ? { opacity: 0, scale: TOOLTIP_SCALE * 0.5, y: 20, transition: { duration: 0 } }
            : { opacity: 0, scale: TOOLTIP_SCALE * 0.5, y: 0, transition: EXIT_EASE }
      }
      onUpdate={onBlurUpdate}
      onAnimationComplete={() => {
        markTooltipRectDirty('status:clockWeather');
        clearBlur();
        if (!shown && !gone && outerRef.current) {
          outerRef.current.style.visibility = 'hidden';
          markGone();
        }
      }}
      style={{
        transformOrigin: '85% 100%',
        visibility: visible ? 'visible' : 'hidden',
        pointerEvents: shown ? 'auto' : 'none',
      }}
      onMouseEnter={() => {
        pointerOnTooltip(true);
        pointTooltip('traffic-clock');
      }}
      onMouseLeave={() => {
        pointerOnTooltip(false);
        leaveTooltip();
      }}
      className="font-gt relative w-[382.76px]"
    >
      <motion.div
        aria-hidden="true"
        initial={{ opacity: 0 }}
        animate={
          shown
            ? { opacity: 0.62, transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] } }
            : gone
              ? { opacity: 0, transition: { duration: 0 } }
              : { opacity: 0, transition: EXIT_EASE }
        }
        style={{
          inset: '-100px -45px -25px -140px',
          background:
            'radial-gradient(ellipse 50% 50% at 50% 48%, rgb(255 255 255 / 0.94) 0%, rgb(255 255 255 / 0.6) 55%, rgb(255 255 255 / 0) 100%)',
        }}
        className="pointer-events-none absolute -z-10"
      />
      <div ref={blurRef} className="will-change-transform">
        <div className="will-change-transform">
          <div className="relative h-[166px] w-[382.76px] rounded-[36px]">
            <div
              ref={shadowBoxRef}
              aria-hidden="true"
              style={{ transformOrigin: '100% 50%' }}
              className="teki-popover-shadow pointer-events-none absolute inset-0 rounded-[36px]"
            />
            <div
              ref={clipBoxRef}
              className="relative h-[166px] w-[382.76px] overflow-hidden rounded-[36px]"
            >
              <div
                style={{ clipPath: WEATHER_CLIP }}
                className="relative flex h-[166px] w-[382.76px] items-center gap-[18px] rounded-[36px] bg-[#191919] p-[14px] pr-[24px] text-white"
              >
              <motion.div
                initial={false}
                animate={
                  shown
                    ? { scale: 1, opacity: 1, transition: CLOCK_DIAL_SPRING }
                    : { scale: 0.82, opacity: 0, transition: { duration: gone ? 0 : 0.1 } }
                }
                className="relative h-[138px] w-[138px] shrink-0 overflow-hidden rounded-[24px] bg-[#222222]"
              >
                <svg viewBox="0 0 120 120" className="font-gt block h-full w-full">
                  {clockTicks.map((tk, i) => (
                    <line
                      key={i}
                      x1={tk.x1.toFixed(2)}
                      y1={tk.y1.toFixed(2)}
                      x2={tk.x2.toFixed(2)}
                      y2={tk.y2.toFixed(2)}
                      stroke={tk.stroke}
                      strokeWidth={tk.width}
                      strokeLinecap="round"
                    />
                  ))}
                  <text x="60" y="30" textAnchor="middle" dominantBaseline="central" fill="#FFFFFF" fontSize="15.5" fontWeight="700">12</text>
                  <text x="60" y="43.5" textAnchor="middle" dominantBaseline="central" fill="#8e8e93" fontSize="10" fontWeight="700" letterSpacing="0.03em">{airportCode}</text>
                  <text x="60" y="75.5" textAnchor="middle" dominantBaseline="central" fill="#8e8e93" fontSize="10.5" fontWeight="600">{utcOffsetLabel}</text>
                  <text x="90.5" y="60.5" textAnchor="middle" dominantBaseline="central" fill="#FFFFFF" fontSize="15.5" fontWeight="700">3</text>
                  <text x="60" y="90.5" textAnchor="middle" dominantBaseline="central" fill="#FFFFFF" fontSize="15.5" fontWeight="700">6</text>
                  <text x="29.5" y="60.5" textAnchor="middle" dominantBaseline="central" fill="#FFFFFF" fontSize="15.5" fontWeight="700">9</text>
                  <line x1="60" y1="60" x2="60" y2="29" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" transform={`rotate(${hourDeg} 60 60)`} />
                  <line x1="60" y1="60" x2="60" y2="11.5" stroke="#FFFFFF" strokeWidth="3.1" strokeLinecap="round" transform={`rotate(${minDeg} 60 60)`} />
                  <line
                    x1="60"
                    y1="70.5"
                    x2="60"
                    y2="8"
                    stroke="#904cfb"
                    strokeWidth="1.15"
                    strokeLinecap="round"
                    style={{
                      transformOrigin: '60px 60px',
                      animation: visible ? `teki-clock-sec 60s linear infinite` : 'none',
                      animationDelay: `${secDelaySec.toFixed(2)}s`,
                    }}
                  />
                  <circle cx="60" cy="60" r="3.2" fill="#FFFFFF" />
                  <circle cx="60" cy="60" r="2.05" fill="#904cfb" />
                  <circle cx="60" cy="60" r="0.85" fill="#FFFFFF" />
                </svg>
              </motion.div>

              <div className="flex flex-1 flex-col justify-between py-1">
                <div>
                  <div className="text-[23px] font-medium leading-[28px] tracking-[-0.02em] text-white">
                    {weather.tempC}°C <span className="text-[#8a8a8e]">now in</span> {city}
                  </div>
                  <div className="text-[23px] font-medium leading-[28px] tracking-[-0.02em] text-[#8a8a8e]">
                    Feels like <span className="text-white">{weather.feelsLikeC}°C</span>
                  </div>
                </div>

                {/* Verbatim mathematical cosine curve so `(sunX, sunY)` ALWAYS sits strictly on the curve; day=white, night=#904cfb! */}
                {(() => {
                  const fullPts: string[] = [];
                  const dayPts: string[] = [];
                  const srF = sunriseMinutes / 1440;
                  const ssF = sunsetMinutes / 1440;
                  for (let i = 0; i <= 48; i++) {
                    const t = i / 48;
                    const px = 10 + t * 160;
                    const py = 23 + Math.cos(t * Math.PI * 2) * 15.5;
                    fullPts.push(`${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`);
                    if (t >= srF && t <= ssF) {
                      dayPts.push(`${dayPts.length === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`);
                    }
                  }
                  const fullD = fullPts.join(' ');
                  const dayD = dayPts.join(' ');
                  const dayAreaD = dayPts.length > 1 ? `${dayD} L ${(10 + ssF * 160).toFixed(1)} 23 L ${(10 + srF * 160).toFixed(1)} 23 Z` : '';
                  return (
                    <svg width="180" height="44" viewBox="0 0 180 44" className="mt-2 overflow-visible">
                      <defs>
                        <linearGradient id="sun-day-fill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.16" />
                          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                        </linearGradient>
                        <linearGradient id="sun-edge-fade" x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0%" stopColor="#000" stopOpacity="0" />
                          <stop offset="12%" stopColor="#fff" stopOpacity="1" />
                          <stop offset="88%" stopColor="#fff" stopOpacity="1" />
                          <stop offset="100%" stopColor="#000" stopOpacity="0" />
                        </linearGradient>
                        <mask id="sun-fade-mask">
                          <rect x="0" y="0" width="180" height="44" fill="url(#sun-edge-fade)" />
                        </mask>
                      </defs>
                      <g mask="url(#sun-fade-mask)">
                        <line x1="6" y1="23" x2="174" y2="23" stroke="#52525b" strokeOpacity="0.45" strokeWidth="1" />
                        {dayAreaD && <path d={dayAreaD} fill="url(#sun-day-fill)" opacity={shown ? 1 : 0} />}
                        <motion.path
                          d={fullD}
                          fill="none"
                          stroke="#3b3b40"
                          strokeWidth="2"
                          strokeLinecap="round"
                          pathLength={100}
                          initial={false}
                          animate={{
                            strokeDasharray: 101,
                            strokeDashoffset: shown ? 0 : 101,
                          }}
                          transition={shown ? { duration: 0.56, delay: 0.07, ease: [0.22, 1, 0.36, 1] } : { duration: 0 }}
                        />
                        {dayD && (
                          <motion.path
                            d={dayD}
                            fill="none"
                            stroke="#787880"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            pathLength={100}
                            initial={false}
                            animate={{
                              strokeDasharray: 101,
                              strokeDashoffset: shown ? 0 : 101,
                            }}
                            transition={shown ? { duration: 0.56, delay: 0.12, ease: [0.22, 1, 0.36, 1] } : { duration: 0 }}
                          />
                        )}
                      </g>
                      <motion.g
                        initial={false}
                        animate={
                          shown
                            ? { scale: 1, opacity: 1, transition: { type: 'spring', stiffness: 360, damping: 22, mass: 0.7, delay: 0.28 } }
                            : { scale: 0, opacity: 0, transition: { duration: 0 } }
                        }
                        style={{ transformOrigin: `${sunX}px ${sunY}px` }}
                      >
                        <circle
                          cx={sunX}
                          cy={sunY}
                          r="7.5"
                          fill={isDay ? '#FFFFFF' : '#904cfb'}
                          opacity={isDay ? 0.24 : 0.38}
                        />
                        <circle
                          cx={sunX}
                          cy={sunY}
                          r="4"
                          fill={isDay ? '#FFFFFF' : '#904cfb'}
                          stroke="#191919"
                          strokeWidth="1.2"
                        />
                      </motion.g>
                    </svg>
                  );
                })()}
              </div>
              </div>
            </div>
          </div>
          <div className="flex justify-end pr-[48.5px]">
            <svg width="17" height="10" viewBox="0 0 17 9.09361" fill="#191919" className="-mt-[1px] rotate-180">
              <path d={CARET_PATH} />
            </svg>
          </div>
        </div>
      </div>
    </motion.div>
  );
});

/**
 * 3. Persistent DOM Music MV Popover (`status:music`):
 * - Verbatim `useTooltipBlur` (`shutter: 180`), pauses timers & procedural canvas cleanly when hidden!
 */
const MusicMvPopover: React.FC<{
  config: PortfolioConfig;
  shown: boolean;
  musicPlaying: boolean;
  onSetMusicPlaying: (v: boolean) => void;
  onFocusChange: (focused: boolean) => void;
}> = React.memo(({ config, shown, musicPlaying, onSetMusicPlaying, onFocusChange }) => {
  const { music } = config;
  const [gone, markGone] = useGone(shown, 0.1);
  const visible = !gone;

  const [elapsed, setElapsed] = useState(music.initialElapsedSec);
  const [videoVisible, setVideoVisible] = useState(false);
  const [cardHovered, setCardHovered] = useState(false);

  const outerRef = useRef<HTMLDivElement>(null);
  const blurRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const getOrigin = useCallback((w: number, h: number) => ({ x: w, y: h * 0.27 }), []);
  const onFrame = useCallback(() => markTooltipRectDirty('status:music'), []);
  const { onUpdate: onBlurUpdate, clear: clearBlur } = useTooltipBlur(outerRef, blurRef, getOrigin, {
    shutter: 180,
    active: visible,
    shown,
    onFrame,
  });

  useLayoutEffect(() => {
    registerTooltipElement('status:music', outerRef.current, visible);
    return () => registerTooltipElement('status:music', null, false);
  }, [visible]);

  useEffect(() => {
    if (!shown) {
      setCardHovered(false);
      onFocusChange(false);
      soundEngine.stopMusicPreview();
      onSetMusicPlaying(false);
      return;
    }
    const t = window.setTimeout(() => setVideoVisible(true), 240);
    const id = window.setInterval(() => setElapsed((p) => (p + 1 >= music.durationSec ? 0 : p + 1)), 1000);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(id);
    };
  }, [shown, music.durationSec, onFocusChange, onSetMusicPlaying]);

  useEffect(() => {
    if (!visible || music.videoUrl) return;
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    let raf = 0;
    const start = performance.now();
    let lastDraw = 0;
    const render = (now: number) => {
      if (now - lastDraw >= 33) {
        lastDraw = now;
        const t = (now - start) * 0.001;
        const w = c.width;
        const h = c.height;
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, `hsl(${28 + Math.sin(t * 0.6) * 14}, 36%, 48%)`);
        g.addColorStop(0.5, `hsl(${215 + Math.cos(t * 0.4) * 18}, 20%, 34%)`);
        g.addColorStop(1, '#121216');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);

        const fx = w * (0.52 + Math.sin(t * 0.85) * 0.16);
        const fy = h * (0.36 + Math.cos(t * 0.7) * 0.08);
        const fl = ctx.createRadialGradient(fx, fy, 4, fx, fy, 150);
        fl.addColorStop(0, 'rgba(255,244,214,0.82)');
        fl.addColorStop(0.35, 'rgba(251,191,36,0.28)');
        fl.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = fl;
        ctx.fillRect(0, 0, w, h);

        const sw = Math.sin(t * 2.2) * 8;
        ctx.fillStyle = 'rgba(18,17,22,0.82)';
        ctx.beginPath();
        ctx.arc(w * 0.34 + sw * 0.5, h * 0.44, 28, 0, Math.PI * 2);
        ctx.arc(w * 0.68 - sw * 0.4, h * 0.42, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(w * 0.32 + sw * 0.3, h * 0.82, 50, 78, -0.1, 0, Math.PI * 2);
        ctx.ellipse(w * 0.7 - sw * 0.25, h * 0.82, 48, 76, 0.12, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [visible, music.videoUrl]);

  const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

  return (
    <motion.div
      ref={outerRef}
      data-tooltip="status:music"
      initial={false}
      animate={
        shown
          ? { opacity: 1, scale: TOOLTIP_SCALE, x: 0, transition: ENTER_SPRING }
          : gone
            ? { opacity: 0, scale: TOOLTIP_SCALE * 0.5, x: 20, transition: { duration: 0 } }
            : { opacity: 0, scale: TOOLTIP_SCALE * 0.5, x: 0, transition: EXIT_EASE }
      }
      onUpdate={onBlurUpdate}
      onAnimationComplete={() => {
        markTooltipRectDirty('status:music');
        clearBlur();
        if (!shown && !gone && outerRef.current) {
          outerRef.current.style.visibility = 'hidden';
          markGone();
        }
      }}
      style={{
        transformOrigin: '100% 27%',
        visibility: visible ? 'visible' : 'hidden',
        pointerEvents: shown ? 'auto' : 'none',
      }}
      onMouseEnter={() => {
        pointerOnTooltip(true);
        pointTooltip('traffic-music');
        setCardHovered(true);
        onFocusChange(true);
      }}
      onMouseLeave={() => {
        setCardHovered(false);
        onFocusChange(false);
        pointerOnTooltip(false);
        leaveTooltip();
      }}
      className="font-gt relative h-[300px] w-[410px]"
    >
      <div ref={blurRef} className="will-change-transform">
        <div className="will-change-transform">
          <div className="teki-popover-shadow h-[300px] w-[400px] rounded-[32px]" />
          <div style={{ clipPath: MUSIC_CLIP }} className="absolute inset-0 h-[300px] w-[410px] bg-[#191919] text-white">
            <motion.div
              initial={false}
              animate={{ opacity: videoVisible && shown ? 1 : 0 }}
              transition={{ duration: 0.55 }}
              className="absolute inset-y-0 left-0 w-[400px]"
            >
              {music.videoUrl ? (
                <video src={music.videoUrl} autoPlay loop muted={!musicPlaying} playsInline className="h-full w-full object-cover" />
              ) : (
                <canvas ref={canvasRef} width={400} height={300} className="h-full w-full object-cover" />
              )}
              {videoVisible && shown && (
                <motion.div
                  animate={{ y: cardHovered ? 44 : 0 }}
                  transition={{ duration: 0.38, ease: [0.25, 0.46, 0.45, 0.94] }}
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[168px]"
                >
                  <div
                    style={{
                      height: '168px',
                      backdropFilter: 'blur(1.5px)',
                      maskImage: 'linear-gradient(to bottom, transparent 0%, black 40%)',
                      WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 40%)',
                    }}
                    className="absolute inset-x-0 bottom-0"
                  />
                  <div
                    style={{
                      height: '132px',
                      backdropFilter: 'blur(4px)',
                      maskImage: 'linear-gradient(to bottom, transparent 0%, black 55%)',
                      WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 55%)',
                    }}
                    className="absolute inset-x-0 bottom-0"
                  />
                  <div
                    style={{
                      height: '96px',
                      backdropFilter: 'blur(9px)',
                      maskImage: 'linear-gradient(to bottom, transparent 0%, black 70%)',
                      WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 70%)',
                    }}
                    className="absolute inset-x-0 bottom-0"
                  />
                </motion.div>
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
            </motion.div>

            <motion.button
              animate={{ opacity: cardHovered || musicPlaying ? 1 : 0, scale: cardHovered || musicPlaying ? 1 : 0.82 }}
              transition={{ type: 'spring', stiffness: 460, damping: 28 }}
              onClick={(e) => {
                e.stopPropagation();
                if (musicPlaying) {
                  soundEngine.stopMusicPreview();
                  onSetMusicPlaying(false);
                } else {
                  if (!soundEngine.isEnabled()) soundEngine.setEnabled(true);
                  soundEngine.startMusicPreview();
                  onSetMusicPlaying(true);
                }
              }}
              style={{ background: 'rgba(18, 18, 20, 0.52)' }}
              className="absolute left-4 top-4 z-20 flex h-[34px] w-[34px] items-center justify-center rounded-full text-white backdrop-blur-md"
            >
              {musicPlaying ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </motion.button>

            <motion.div
              animate={{ y: cardHovered ? 24 : 0 }}
              transition={{ duration: 0.35, ease: 'circOut' }}
              className="absolute bottom-[22px] left-[26px] right-[36px] z-10"
            >
              <div className="flex items-center gap-3.5">
                <motion.div
                  animate={{ scale: cardHovered ? 0.76 : 1 }}
                  transition={{ duration: 0.35, ease: 'circOut' }}
                  style={{ transformOrigin: 'bottom left' }}
                  className="relative h-[76px] w-[76px] shrink-0 overflow-hidden rounded-[14px] bg-gradient-to-b from-sky-200 via-sky-100 to-emerald-700 shadow-lg ring-1 ring-white/20"
                >
                  <div className="absolute inset-x-0 bottom-0 h-5 bg-emerald-900/75" />
                </motion.div>
                <motion.div
                  animate={{ x: cardHovered ? -14 : 0, scale: cardHovered ? 0.86 : 1 }}
                  transition={{ duration: 0.35, ease: 'circOut' }}
                  style={{ transformOrigin: 'left center' }}
                  className="min-w-0"
                >
                  <div className="truncate text-[23px] font-medium text-white">{music.title}</div>
                  <div className="truncate text-[19px] text-[#a0a0a5]">{music.artist}</div>
                </motion.div>
              </div>
              <div className="font-gt-mono mt-[14px] flex items-center gap-3 text-[15.5px] tabular-nums text-zinc-400">
                <motion.span animate={{ opacity: cardHovered ? 0 : 1, width: cardHovered ? 0 : 'auto' }} transition={{ duration: 0.08, ease: 'circOut' }} className="overflow-hidden">
                  {fmt(elapsed)}
                </motion.span>
                <motion.div
                  animate={{ scaleY: cardHovered ? 5 / 8 : 1 }}
                  transition={{ duration: 0.35, ease: 'circOut' }}
                  className="relative h-[8px] flex-1 overflow-hidden rounded-full bg-white/15"
                >
                  <div
                    style={{ width: `${(elapsed / music.durationSec) * 100}%` }}
                    className="absolute inset-y-0 left-0 rounded-full bg-white/90 transition-all duration-700"
                  />
                </motion.div>
                <motion.span animate={{ opacity: cardHovered ? 0 : 1, width: cardHovered ? 0 : 'auto' }} transition={{ duration: 0.08, ease: 'circOut' }} className="overflow-hidden">
                  -{fmt(Math.max(0, music.durationSec - elapsed))}
                </motion.span>
              </div>
            </motion.div>
          </div>
        </div>
      </div>
    </motion.div>
  );
});

/**
 * Verbatim `Y(rect, x, y)` cursor-distance scale for `Explore work` pill (`ui_pill_wrapper.js`):
 * Returns `1.0` near sign center, smoothly attenuating down to `0.82` toward the sign perimeter!
 */
function evalPillDistanceScale(rect: TooltipRect | null, x: number, y: number): number {
  if (!rect) return 1;
  const cx = (rect.left + rect.right) * 0.5;
  const cy = (rect.top + rect.bottom) * 0.5;
  const rx = Math.max(1, (rect.right - rect.left) * 0.5);
  const ry = Math.max(1, (rect.bottom - rect.top) * 0.5);
  const d = Math.min(1, Math.hypot((x - cx) / rx, (y - cy) / ry));
  const s = Math.max(0, Math.min(1, (d - 0.28) / 0.72));
  return 1 - s * s * (3 - 2 * s) * 0.18;
}

/**
 * 4. Verbatim `G` Persistent `Explore work` Cursor Pill (`ui_pill_wrapper.js`):
 * - Permanently mounted (`visibility: visible/hidden` via `useGone`)
 * - Center-out `clip-path: inset(0px Spx 0px Spx round 9999px)` spring (`stiffness: 380, damping: 32, mass: 0.8`)
 * - Synchronized shadow `scaleX(i / width)` + cursor-distance scale `1.0 -> 0.82` + exponential `0.04s` follow!
 */
const ExploreWorkCursorPill: React.FC<{ shown: boolean }> = React.memo(({ shown }) => {
  const pressing = useWorkPressing();
  const reduced = useReducedMotion();
  const [gone, markGone] = useGone(shown, 0.1);
  const visible = !gone;

  const wrapRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const shadowRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);

  const dimsRef = useRef({ width: 170, height: 42 });
  const expandMV = useMotionValue(0);
  const rectRef = useRef<TooltipRect | null>(getWorkRect());
  const visibleRef = useRef(visible);
  const reducedRef = useRef(!!reduced);
  const curRef = useRef({ x: -500, y: -500, s: 1 });
  const tgtRef = useRef({ x: -500, y: -500, s: 1 });
  const rafRef = useRef(0);
  const lastTRef = useRef(0);
  const prevShownRef = useRef(false);

  const applyExpand = useCallback((v: number) => {
    const { width, height } = dimsRef.current;
    const minW = Math.min(width, Math.max(height, 36));
    const curW = minW + (width - minW) * Math.max(0, Math.min(1, v));
    const inset = Math.max(0, (width - curW) * 0.5);
    if (pillRef.current) {
      if (inset <= 0.25) pillRef.current.style.removeProperty('clip-path');
      else pillRef.current.style.clipPath = `inset(0px ${inset.toFixed(2)}px 0px ${inset.toFixed(2)}px round 9999px)`;
    }
    if (shadowRef.current) {
      const ratio = width > 0 ? curW / width : 1;
      shadowRef.current.style.transform = ratio >= 0.999 ? '' : `scaleX(${ratio.toFixed(4)})`;
    }
  }, []);

  useLayoutEffect(() => {
    const el = pillRef.current;
    if (!el) return;
    const sync = () => {
      if (el.offsetWidth > 0 && el.offsetHeight > 0) {
        dimsRef.current = { width: el.offsetWidth, height: el.offsetHeight };
        applyExpand(expandMV.get());
      }
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [applyExpand, expandMV]);

  useEffect(() => expandMV.on('change', applyExpand), [expandMV, applyExpand]);

  useLayoutEffect(() => {
    if (shown) {
      if (reduced) {
        expandMV.jump(1);
        applyExpand(1);
        return;
      }
      const ctrl = animate(expandMV, 1, PILL_EXPAND_SPRING);
      return () => ctrl.stop();
    } else if (gone || reduced) {
      expandMV.jump(0);
      applyExpand(0);
    } else {
      const ctrl = animate(expandMV, 0, EXIT_EASE);
      return () => ctrl.stop();
    }
  }, [shown, gone, reduced, expandMV, applyExpand]);

  useEffect(() => {
    const writeTransform = (x: number, y: number, s: number) => {
      if (wrapRef.current) {
        wrapRef.current.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${s.toFixed(4)})`;
      }
    };

    const tick = (now: number) => {
      rafRef.current = 0;
      if (!visibleRef.current) return;
      const dt = lastTRef.current > 0 ? Math.min(0.05, (now - lastTRef.current) / 1000) : 1 / 120;
      lastTRef.current = now;
      const dx = tgtRef.current.x - curRef.current.x;
      const dy = tgtRef.current.y - curRef.current.y;
      const ds = tgtRef.current.s - curRef.current.s;
      if (reducedRef.current || (Math.hypot(dx, dy) <= 0.05 && Math.abs(ds) <= 5e-4)) {
        curRef.current.x = tgtRef.current.x;
        curRef.current.y = tgtRef.current.y;
        curRef.current.s = tgtRef.current.s;
        writeTransform(curRef.current.x, curRef.current.y, curRef.current.s);
        return;
      }
      const alpha = 1 - Math.exp(-dt / 0.04);
      curRef.current.x += dx * alpha;
      curRef.current.y += dy * alpha;
      curRef.current.s += ds * alpha;
      writeTransform(curRef.current.x, curRef.current.y, curRef.current.s);
      rafRef.current = requestAnimationFrame(tick);
    };

    const schedule = () => {
      if (!visibleRef.current) return;
      tgtRef.current.s = evalPillDistanceScale(rectRef.current, tgtRef.current.x, tgtRef.current.y);
      if (reducedRef.current) {
        curRef.current = { ...tgtRef.current };
        writeTransform(curRef.current.x, curRef.current.y, curRef.current.s);
        return;
      }
      if (!rafRef.current) {
        lastTRef.current = performance.now();
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    const unsubRect = onWorkSignRect((r) => {
      rectRef.current = r;
      schedule();
    });
    const unsubPtr = onTooltipPointer((pt) => {
      tgtRef.current.x = pt.x;
      tgtRef.current.y = pt.y;
      schedule();
    });

    return () => {
      unsubRect();
      unsubPtr();
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
  }, []);

  useLayoutEffect(() => {
    const justShown = shown && !prevShownRef.current;
    prevShownRef.current = shown;
    visibleRef.current = visible;
    reducedRef.current = !!reduced;

    if (justShown) {
      rectRef.current = getWorkRect() ?? rectRef.current;
      const pt = tooltipPointer();
      if (pt) {
        const s = evalPillDistanceScale(rectRef.current, pt.x, pt.y);
        curRef.current = { x: pt.x, y: pt.y, s };
        tgtRef.current = { x: pt.x, y: pt.y, s };
        if (wrapRef.current) {
          wrapRef.current.style.transform = `translate3d(${pt.x.toFixed(2)}px, ${pt.y.toFixed(2)}px, 0) scale(${s.toFixed(4)})`;
        }
      }
    } else if (!visible) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  }, [shown, visible, reduced]);

  const hiddenScale = TOOLTIP_SCALE * 0.5;
  return (
    <div ref={wrapRef} className="pointer-events-none fixed left-0 top-0 z-[80] will-change-transform">
      <motion.div
        ref={innerRef}
        className="pointer-events-none absolute left-0 top-0"
        style={{
          paddingTop: 26,
          translate: '-50% 0',
          transformOrigin: '50% 26px',
          visibility: visible ? 'visible' : 'hidden',
        }}
        initial={false}
        animate={
          shown
            ? {
                opacity: 1,
                scale: pressing && !reduced ? 0.91 * TOOLTIP_SCALE : TOOLTIP_SCALE,
                y: pressing && !reduced ? 2 : 0,
                transition: pressing && !reduced ? PILL_PRESS_EASE : ENTER_SPRING,
              }
            : gone
              ? { opacity: 0, scale: hiddenScale, y: -11, transition: { duration: 0 } }
              : { opacity: 0, scale: hiddenScale, y: -4, transition: EXIT_EASE }
        }
        onAnimationComplete={() => {
          if (!shown && !gone && innerRef.current) {
            innerRef.current.style.visibility = 'hidden';
            markGone();
          }
        }}
      >
        <motion.div
          ref={shadowRef}
          aria-hidden="true"
          className="teki-popover-shadow pointer-events-none absolute bottom-0 left-0 right-0 rounded-full"
          style={{ top: 26, transformOrigin: '50% 50%' }}
          initial={false}
          animate={
            shown
              ? { opacity: 1, transition: ENTER_SPRING }
              : gone
                ? { opacity: 0, transition: { duration: 0 } }
                : { opacity: 0, transition: EXIT_EASE }
          }
        />
        <div
          ref={pillRef}
          className="font-inter teki-cursor-pill relative inline-flex select-none items-center justify-center whitespace-nowrap rounded-full px-[16px] py-[10px] text-[18.5px] font-medium leading-[1.2] tracking-[-0.015em] text-white"
        >
          Explore work
        </div>
      </motion.div>
    </div>
  );
});

function computePopoverPlacement(kind: 'socials' | 'traffic-clock' | 'traffic-music', anchors: ProjectedAnchors) {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  // Verbatim `fitTooltip` responsive scale (`0.78..1.0` when viewport shrinks below 1320×800!)
  const fitScale = Math.max(0.78, Math.min(1, vw / 1320, vh / 780));
  if (kind === 'socials') {
    return {
      x: Math.max(vw * 0.43, Math.min(vw - 416 * fitScale, anchors.socials.x - 355 * fitScale)),
      y: Math.max(16, Math.min(vh - 300 * fitScale, anchors.socials.y + 18)),
      scale: fitScale,
    };
  }
  if (kind === 'traffic-clock') {
    return {
      x: Math.max(16, Math.min(vw - 398 * fitScale, anchors.trafficClock.x - 328 * fitScale)),
      y: Math.max(16, anchors.trafficClock.y - 186 * fitScale),
      scale: fitScale,
    };
  }
  return {
    x: Math.max(16, anchors.trafficMusic.x - 418 * fitScale),
    y: Math.max(16, Math.min(vh - 316 * fitScale, anchors.trafficMusic.y - 82 * fitScale)),
    scale: fitScale,
  };
}

const AnchoredSlot: React.FC<{
  kind: 'socials' | 'traffic-clock' | 'traffic-music';
  children: React.ReactNode;
}> = React.memo(({ kind, children }) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const apply = (a: ProjectedAnchors) => {
      const el = ref.current;
      if (!el) return;
      const { x, y, scale } = computePopoverPlacement(kind, a);
      el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)${scale < 0.999 ? ` scale(${scale.toFixed(4)})` : ''}`;
    };
    apply(tooltipAnchors());
    return onTooltipAnchors(apply);
  }, [kind]);

  const initPos = computePopoverPlacement(kind, tooltipAnchors());

  return (
    <div
      ref={ref}
      style={{
        left: 0,
        top: 0,
        transformOrigin: '0 0',
        transform: `translate3d(${initPos.x.toFixed(2)}px, ${initPos.y.toFixed(2)}px, 0)${initPos.scale < 0.999 ? ` scale(${initPos.scale.toFixed(4)})` : ''}`,
      }}
      className="fixed will-change-transform"
    >
      {children}
    </div>
  );
});

export const PolePopovers: React.FC<PolePopoversProps> = React.memo(
  ({ config, enabled, weather, musicPlaying, onSetMusicPlaying, onMusicCardFocusChange }) => {
    const shown = useShownTooltip();
    const active = enabled ? shown : null;

    return (
      <div className="pointer-events-none fixed inset-0 z-30">
        <AnchoredSlot kind="socials">
          <SocialsPopover config={config} shown={active === 'socials'} />
        </AnchoredSlot>

        <AnchoredSlot kind="traffic-clock">
          <WeatherClockPopover config={config} weather={weather} shown={active === 'traffic-clock'} />
        </AnchoredSlot>

        <AnchoredSlot kind="traffic-music">
          <MusicMvPopover
            config={config}
            shown={active === 'traffic-music'}
            musicPlaying={musicPlaying}
            onSetMusicPlaying={onSetMusicPlaying}
            onFocusChange={onMusicCardFocusChange}
          />
        </AnchoredSlot>

        <ExploreWorkCursorPill shown={active === 'work'} />
      </div>
    );
  }
);
