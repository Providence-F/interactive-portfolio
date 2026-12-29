import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { animate, AnimatePresence, motion, MotionValue, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import { ArrowUpRight, Check, Copy, Mail, Volume2, VolumeX } from 'lucide-react';
import { PortfolioConfig, SocialItem } from '../../config/portfolio';
import { LiveWeatherState } from '../../hooks/useWeather';
import { sigmaFor, useGone, useTooltipBlur } from '../../hooks/useTooltipBlur';
import { generateSquirclePath } from '../../lib/lisseSquircle';
import { soundEngine } from '../../lib/sound';
import { pubUrl } from '../../lib/assetUrl';
import {
  getOnTooltip,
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
  subscribeOnTooltip,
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
  return Math.sign(raw) * (1 - 1 / ((abs * resist) / reach + 1)) * reach;
}

function invRubberBand(val: number, reach: number, resist: number): number {
  const abs = Math.min(Math.abs(val), 0.999 * reach);
  if (abs === 0 || reach <= 0) return 0;
  return (Math.sign(val) * abs * reach) / ((reach - abs) * resist);
}

function tanhCap(val: number, max: number): number {
  return max <= 0 ? 0 : max * Math.tanh(val / max);
}

let cachedMotionBlurSupport: boolean | undefined;
function supportsMotionBlur(): boolean {
  if (typeof navigator === 'undefined') return false;
  if (cachedMotionBlurSupport !== undefined) return cachedMotionBlurSupport;
  const nav = navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } };
  const brands = nav.userAgentData?.brands;
  if (brands && brands.length > 0) {
    cachedMotionBlurSupport = brands.some(({ brand }) => /Chrom(e|ium)/i.test(brand));
    return cachedMotionBlurSupport;
  }
  const ua = navigator.userAgent;
  cachedMotionBlurSupport = /Chrom(e|ium)\//.test(ua) && !/Firefox\//.test(ua);
  return cachedMotionBlurSupport;
}

const smoothstep01 = (e: number) => {
  const c = Math.max(0, Math.min(1, e));
  return c * c * (3 - 2 * c);
};

const clamp01 = (e: number) => Math.max(0, Math.min(1, e));
const modWrap = (i: number, n: number) => ((i % n) + n) % n;
const DECK_OFFSETS = [-2, -1, 0, 1, 2];
const TICKER_TICKS = Array.from({ length: 31 }, (_, i) => i - 15);

// Verbatim `1hgx7fe7_wcp5.js` `profiles.cards` parameters
const CARDS_CFG = {
  top: 100,
  width: 275,
  radius: 28,
  spacing: 89,
  depth: 176,
  perspective: 2400,
  eye: 86,
  drop: 20,
  shade: 1,
  tilt: -50,
  swing: 0,
  turn: { duration: 0.95, ease: [0.64, 0.04, 0, 1] as [number, number, number, number] },
  drag: 140,
  follow: 0.06,
  reach: 0.25,
  glide: { type: 'spring' as const, stiffness: 110, damping: 21, mass: 1 },
  stretch: { reach: 40, resist: 0.55, back: { type: 'spring' as const, stiffness: 400, damping: 30, mass: 1 } },
  pull: { reach: 14, resist: 0.12 },
  shadow: { x: 0, y: 34, blur: 79, spread: 39, strength: 1 },
};

const TICKER_ENTER_SPRING = { type: 'spring' as const, visualDuration: 0.3, bounce: 0.14 };
const TICKER_EXIT_EASE = { duration: 0.5, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] };
const COPIED_MORPH_EASE = { duration: 0.45, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] };

const squircleClipCache = new Map<string, string>();
function useElementSquircle(ref: React.RefObject<HTMLElement | null>, radius: number, smoothing = 0.6) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let lastW = -1;
    let lastH = -1;
    const apply = (w: number, h: number) => {
      if (w <= 0 || h <= 0 || (Math.abs(w - lastW) < 0.01 && Math.abs(h - lastH) < 0.01)) return;
      lastW = w;
      lastH = h;
      const key = `${w.toFixed(2)}:${h.toFixed(2)}:${radius}:${smoothing}`;
      let clip = squircleClipCache.get(key);
      if (clip === undefined) {
        clip = `path("${generateSquirclePath(w, h, { radius, smoothing })}")`;
        if (squircleClipCache.size >= 512) squircleClipCache.clear();
        squircleClipCache.set(key, clip);
      }
      el.style.setProperty('clip-path', clip);
    };
    const cs = getComputedStyle(el);
    apply(parseFloat(cs.width), parseFloat(cs.height));
    const ro = new ResizeObserver(([entry]) => {
      const box = entry.borderBoxSize?.[0];
      if (box) apply(box.inlineSize, box.blockSize);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      el.style.removeProperty('clip-path');
    };
  }, [ref, radius, smoothing]);
}

function useProfileCycle(count: number, everySec: number, shown: boolean, gone: boolean) {
  const [state, setState] = useState({ shows: shown ? 1 : 0, step: 0, set: 0 });
  const prevShownRef = useRef(shown);

  useEffect(() => {
    const opening = shown && !prevShownRef.current;
    prevShownRef.current = shown;
    if ((gone && !shown) || opening) {
      const raf = requestAnimationFrame(() => {
        setState((prev) => (prev.step === 0 ? prev : { ...prev, shows: prev.shows + 1, step: 0 }));
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [shown, gone]);

  useEffect(() => {
    let timer: number | undefined;
    if (!shown || count < 2) return;
    const sync = () => {
      if (getOnTooltip()) {
        if (timer !== undefined) {
          window.clearInterval(timer);
          timer = undefined;
        }
      } else if (timer === undefined) {
        timer = window.setInterval(() => {
          setState((prev) => ({ ...prev, step: prev.step + 1 }));
        }, everySec * 1000);
      }
    };
    sync();
    const unsub = subscribeOnTooltip(sync);
    return () => {
      unsub();
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [count, everySec, shown, state.set]);

  const go = useCallback((nextStep: number) => {
    setState((prev) => ({ ...prev, step: nextStep, set: prev.set + 1 }));
  }, []);

  return { step: state.step, shows: state.shows, go };
}

const SocialCardFace: React.FC<{ item: SocialItem; profileName: string }> = React.memo(({ item, profileName }) => {
  const isDemo = Boolean(item.useDemoAssets);
  if (item.id === 'x') {
    return (
      <div className="font-inter flex h-[214px] w-full flex-col overflow-hidden bg-[#0B0B0D] text-white ring-1 ring-white/10">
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
              alt={profileName}
              draggable={false}
              className="absolute -top-7 left-3.5 h-[52px] w-[52px] rounded-full object-cover ring-[3px] ring-[#0B0B0D]"
            />
          ) : (
            <div className="absolute -top-7 left-3.5 flex h-[52px] w-[52px] items-center justify-center rounded-full bg-zinc-800 text-[15px] font-semibold text-zinc-300 ring-[3px] ring-[#0B0B0D]">
              {profileName.slice(0, 1)}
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
            <span>{profileName}</span>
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
      <div className="font-inter flex h-[214px] w-full flex-col overflow-hidden bg-[#141416] px-4 py-3 text-white ring-1 ring-white/10">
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
      <div className="font-inter flex h-[214px] w-full flex-col overflow-hidden bg-[#2a0c35] text-white ring-1 ring-fuchsia-400/20">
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
              alt={profileName}
              draggable={false}
              className="absolute -top-7 h-[56px] w-[56px] rounded-full object-cover ring-[3px] ring-[#2a0c35]"
            />
          ) : (
            <div className="absolute -top-7 flex h-[56px] w-[56px] items-center justify-center rounded-full bg-zinc-800 text-[16px] font-semibold text-zinc-200 ring-[3px] ring-[#2a0c35]">
              {profileName.slice(0, 1)}
            </div>
          )}
          <div className="text-[14px] font-semibold leading-tight text-white">{profileName}</div>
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
    <div className="font-inter relative flex h-[214px] w-full flex-col overflow-hidden bg-white text-[#111] ring-2 ring-fuchsia-300/50">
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
                alt={profileName}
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
              {profileName.slice(0, 1)}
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
          <span className="text-[14px] font-bold text-[#111]">{profileName}</span>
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
});

/**
 * 1:1 Verbatim Port of `no` (`19dsl7yknr63m.js`):
 * - All 4 card faces stay permanently mounted inside each slot via `useMemo` + `hidden={idx !== activeIdx}` -> ZERO DOM mount/unmount during drag!
 * - Subscribes directly to `turnedMV.on('change', ...)` + synchronous `useLayoutEffect` on `at` wrap -> ZERO 1-frame teleport or React re-render stutter!
 * - Resets `prevXRef` on wrap + uses exact `0.7 * sigmaFor((200/360) * deltaX)` motion blur with next-frame auto-clear!
 * - Casts front-card atmospheric shadow via sibling portal (`casters`) with `visibility: 'inherit'` when active so parent hiding leaves 0 shadow residue!
 */
const SocialDeckSlot: React.FC<{
  at: number;
  shown: boolean;
  socials: SocialItem[];
  profileName: string;
  turnedMV: MotionValue<number>;
  casters: HTMLDivElement | null;
  onCardClick: (at: number) => void;
}> = React.memo(({ at, shown, socials, profileName, turnedMV, casters, onCardClick }) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const clipRef = useRef<HTMLDivElement>(null);
  const blurRef = useRef<HTMLDivElement>(null);
  const shadeRef = useRef<HTMLDivElement>(null);
  const shadowRef = useRef<HTMLDivElement>(null);
  const atRef = useRef(at);
  const prevXRef = useRef<number | null>(null);
  const updateFnRef = useRef<((u: number) => void) | null>(null);
  const reduced = useReducedMotion();

  useElementSquircle(clipRef, CARDS_CFG.radius, 0.6);

  useLayoutEffect(() => {
    const canBlur = !reduced && supportsMotionBlur();
    prevXRef.current = null;
    let lastTime = 0;
    let clearRaf = 0;
    let lastZ = '';
    let lastCast = -1;

    const clearBlur = () => {
      clearRaf = 0;
      const b = blurRef.current;
      if (b && b.style.filter) {
        b.style.removeProperty('filter');
        b.style.removeProperty('transform');
      }
    };

    const apply = (turned: number) => {
      const rel = atRef.current - turned;
      const sgn = Math.sign(rel);
      const absR = Math.abs(rel);
      const c = Math.min(absR, 1);
      const d = Math.max(absR - 1, 0);
      const x = sgn * CARDS_CFG.spacing * (c + d);
      const rotY = sgn * (CARDS_CFG.tilt * c - CARDS_CFG.swing * Math.sin(Math.PI * c));
      const transform = `translate3d(${x}px, ${CARDS_CFG.drop * c}px, ${-CARDS_CFG.depth * (c + d)}px) rotateY(${rotY}deg)`;
      const stack = String(Math.round((4 - absR) * 100));
      const shade = c < 1 ? (1 - CARDS_CFG.shade) * c : 1 - CARDS_CFG.shade * Math.max(0, 1 - d);
      const cast = smoothstep01(Math.max(0, 1 - 2 * absR)) * CARDS_CFG.shadow.strength;

      const outer = outerRef.current;
      if (outer) {
        outer.style.transform = transform;
        if (stack !== lastZ) {
          lastZ = stack;
          outer.style.zIndex = stack;
        }
      }

      if (blurRef.current && canBlur) {
        const now = performance.now();
        const dtMs = lastTime ? now - lastTime : 0;
        const deltaX = absR < 1.35 && prevXRef.current !== null && dtMs > 0 && dtMs < 100 ? Math.abs(x - prevXRef.current) : 0;
        prevXRef.current = x;
        lastTime = now;
        const sigma = Math.min(5, 0.7 * sigmaFor((200 / 360) * deltaX));
        if (clearRaf) {
          cancelAnimationFrame(clearRaf);
          clearRaf = 0;
        }
        if (sigma >= 0.25) {
          const sx = 1 + Math.min(0.04, 0.01 * sigma);
          blurRef.current.style.filter = `blur(${sigma.toFixed(2)}px)`;
          blurRef.current.style.transform = `scaleX(${sx.toFixed(4)})`;
          clearRaf = requestAnimationFrame(clearBlur);
        } else if (blurRef.current.style.filter) {
          clearBlur();
        }
      }

      if (shadeRef.current) {
        shadeRef.current.style.opacity = String(shade);
      }

      if (shadowRef.current && (cast !== 0 || lastCast !== 0)) {
        lastCast = cast;
        shadowRef.current.style.transform = transform;
        shadowRef.current.style.opacity = String(cast);
        // Use `'inherit'` (NEVER `'visible'`) so parent `visibility: hidden` hides every shadow plane!
        shadowRef.current.style.visibility = cast > 0 ? 'inherit' : 'hidden';
      }
    };

    updateFnRef.current = apply;
    apply(turnedMV.get());
    const unsub = turnedMV.on('change', apply);
    return () => {
      updateFnRef.current = null;
      unsub();
      if (clearRaf) cancelAnimationFrame(clearRaf);
      clearBlur();
    };
  }, [turnedMV, casters, reduced]);

  // Synchronous update on slot wrap (`at` change) so wrapped slot NEVER flashes at x=0!
  useLayoutEffect(() => {
    if (atRef.current !== at) {
      atRef.current = at;
      prevXRef.current = null;
      updateFnRef.current?.(turnedMV.get());
    }
  }, [at, turnedMV]);

  useLayoutEffect(() => {
    const el = clipRef.current;
    if (!el) return;
    const syncH = (h: number) => {
      if (shadowRef.current && h > 0) {
        shadowRef.current.style.height = `${h}px`;
      }
    };
    syncH(el.offsetHeight);
    const ro = new ResizeObserver(([entry]) => {
      const box = entry.borderBoxSize?.[0];
      syncH(box ? box.blockSize : entry.contentRect.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [casters]);

  useEffect(() => {
    outerRef.current?.querySelectorAll('img').forEach((img) => {
      img.decode?.().catch(() => {});
    });
  }, []);

  const activeIdx = modWrap(at, socials.length);
  const prebuiltFaces = useMemo(
    () => socials.map((item) => <SocialCardFace key={item.id} item={item} profileName={profileName} />),
    [socials, profileName]
  );

  return (
    <>
      <div
        ref={outerRef}
        onClick={() => onCardClick(atRef.current)}
        className="absolute top-0"
        style={{ left: -CARDS_CFG.width / 2, willChange: shown ? 'transform' : undefined }}
      >
        <div ref={blurRef}>
          <div ref={clipRef} className="relative overflow-hidden" style={{ width: CARDS_CFG.width }}>
            {socials.map((item, idx) => (
              <div key={item.id} hidden={idx !== activeIdx}>
                {prebuiltFaces[idx]}
              </div>
            ))}
            <div ref={shadeRef} className="pointer-events-none absolute inset-0" style={{ background: '#191919', opacity: 0 }} />
          </div>
        </div>
      </div>
      {casters &&
        createPortal(
          <div
            ref={shadowRef}
            className="pointer-events-none absolute top-0"
            style={{
              left: -CARDS_CFG.width / 2,
              width: CARDS_CFG.width,
              borderRadius: CARDS_CFG.radius,
              boxShadow: `${CARDS_CFG.shadow.x}px ${CARDS_CFG.shadow.y}px ${CARDS_CFG.shadow.blur}px ${CARDS_CFG.shadow.spread}px #191919`,
              visibility: 'hidden',
              willChange: shown ? 'transform, opacity' : undefined,
            }}
          />,
          casters
        )}
    </>
  );
});

/**
 * 1:1 Verbatim Port of `t6` (`19dsl7yknr63m.js`):
 * - Permanently mounted 31-tick ruler + smooth icon carousel driven purely by `turnedMV` & `tickerMV` (0 React re-renders during drag!).
 */
const SocialsScrubTicker: React.FC<{
  socials: SocialItem[];
  step: number;
  turnedMV: MotionValue<number>;
  tickerMV: MotionValue<number>;
  copyingMV: MotionValue<number>;
  visible: boolean;
}> = React.memo(({ socials, step, turnedMV, tickerMV, copyingMV, visible }) => {
  const n = Math.max(1, socials.length);
  const activeIdx = modWrap(step, n);
  const tickRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const iconRefs = useRef<(HTMLDivElement | null)[]>([]);
  const rulerWrapRef = useRef<HTMLDivElement>(null);

  const updateTicker = useCallback(() => {
    const raw = turnedMV.get();
    const rounded = Math.round(raw);
    const frac = raw - rounded;
    const eased = 0.5 * Math.sign(frac) * (2 * Math.abs(frac)) ** 2;
    const u = rounded + 0.5 * frac + 0.5 * eased;

    const tk = clamp01(tickerMV.get());
    const rulerAlpha = clamp01((tk - 0.45) / 0.55);

    if (rulerWrapRef.current) {
      rulerWrapRef.current.style.opacity = rulerAlpha.toFixed(3);
    }

    const fadeEdge = (dist: number, exp: number) => Math.max(0, 1 - (Math.abs(dist) / 132) ** exp);

    if (rulerAlpha > 0) {
      const scaled = 12 * u;
      const base = Math.round(scaled);
      for (let i = 0; i < TICKER_TICKS.length; i++) {
        const el = tickRefs.current[i];
        if (!el) continue;
        const idx = base + TICKER_TICKS[i];
        const m = modWrap(idx, 12);
        if (Math.min(m, 12 - m) <= 2) {
          el.style.opacity = '0';
          continue;
        }
        const x = (idx - scaled) * 9;
        const absX = Math.abs(x);
        const edge = fadeEdge(x, 1.75);
        const bell = Math.exp(-((absX / 36) ** 2));
        const sy = 0.72 + 0.34 * bell;
        const op = (0.16 + 0.34 * bell) * edge;
        el.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0) scale(0.75, ${sy.toFixed(3)})`;
        el.style.opacity = op.toFixed(3);
      }
    }

    for (let i = 0; i < n; i++) {
      const el = iconRefs.current[i];
      if (!el) continue;
      let delta = modWrap(i - u, n);
      if (delta > n / 2) delta -= n;
      const x = 108 * delta;
      const bell = Math.exp(-((Math.abs(x) / 52) ** 2));
      const sc = 0.66 + (0.94 - 0.66) * bell;
      const op = (0.36 + 0.64 * bell) * fadeEdge(x, 2.1) * rulerAlpha;
      el.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0) scale(${sc.toFixed(3)})`;
      el.style.opacity = op.toFixed(3);
    }
  }, [n, turnedMV, tickerMV]);

  useLayoutEffect(() => {
    updateTicker();
    const u1 = turnedMV.on('change', () => {
      if (tickerMV.get() > 1e-4) updateTicker();
    });
    const u2 = tickerMV.on('change', updateTicker);
    return () => {
      u1();
      u2();
    };
  }, [turnedMV, tickerMV, updateTicker, activeIdx]);

  const iconOpacity = useTransform(copyingMV, (c) => clamp01(1 - c / 0.5));

  return (
    <>
      <div
        ref={rulerWrapRef}
        aria-hidden="true"
        className={`pointer-events-none absolute left-1/2 top-[28px] z-30 h-[44px] w-[264px] -ml-[132px] overflow-hidden ${visible ? 'will-change-transform' : ''}`}
        style={{ opacity: 0 }}
      >
        <div className="absolute left-1/2 top-1/2">
          {TICKER_TICKS.map((t, i) => (
            <span
              key={t}
              ref={(el) => {
                tickRefs.current[i] = el;
              }}
              className="absolute rounded-full bg-white"
              style={{ left: -1, top: -7.5, width: 2, height: 15, opacity: 0 }}
            />
          ))}
        </div>
      </div>
      <motion.div
        aria-hidden="true"
        className={`pointer-events-none absolute left-1/2 top-[50px] z-30 ${visible ? 'will-change-transform' : ''}`}
        style={{ opacity: iconOpacity }}
      >
        {socials.map((s, i) => (
          <div
            key={s.id}
            ref={(el) => {
              iconRefs.current[i] = el;
            }}
            className="absolute left-0 top-0 -ml-[20px] -mt-[20px] flex h-[40px] w-[40px] items-center justify-center text-white"
            style={{ opacity: 0 }}
          >
            <PlatformIcon id={s.id} className="h-[22px] w-[22px]" />
          </div>
        ))}
      </motion.div>
    </>
  );
});

/**
 * 1:1 Verbatim Port of `ns` (`19dsl7yknr63m.js`):
 * - Framer Motion `MotionValue` driven deck (`turnedMV`, `stretchMV`, `sideMV`) — zero continuous idle RAF loop!
 * - Analytical spring `glide` (`stiffness: 110, damping: 21, mass: 1`) + exponential `follow: 0.06` with `14 * dt` tanh velocity cap!
 * - Fast-scrub ticker (`totalTravel >= 1.6 && speed >= 1.15`) only activates when aggressively scrubbing!
 */
const SocialDeck: React.FC<{
  socials: SocialItem[];
  profileName: string;
  step: number;
  shown: boolean;
  go: (nextStep: number) => void;
  sideMV: MotionValue<number>;
  turnedMV: MotionValue<number>;
  onScrubbingChange: (scrubbing: boolean) => void;
}> = React.memo(({ socials, profileName, step, shown, go, sideMV, turnedMV, onScrubbingChange }) => {
  const reduced = useReducedMotion();
  const stretchMV = useMotionValue(0);
  const deckAreaRef = useRef<HTMLDivElement>(null);
  const [castersEl, setCastersEl] = useState<HTMLDivElement | null>(null);
  const [grabbing, setGrabbing] = useState(false);

  const animRef = useRef<{ stop: () => void } | null>(null);
  const stretchAnimRef = useRef<{ stop: () => void } | null>(null);
  const sideAnimRef = useRef<{ stop: () => void } | null>(null);
  const manualRef = useRef(false);
  const prevShownRef = useRef(shown);
  const stepRef = useRef(step);
  stepRef.current = step;

  interface DragSession {
    x: number;
    y: number;
    left: number;
    right: number;
    from: number;
    goal: number;
    front: number;
    moved: boolean;
    trail: { x: number; time: number }[];
    frame: number;
    last: number;
  }
  const dragRef = useRef<DragSession | null>(null);
  const lastDragMovedRef = useRef(false);
  const wheelActiveRef = useRef(false);
  const releaseVelocityNotifyRef = useRef<(vel: number) => void>(() => {});

  // Auto-turn animation when `step` advances externally (`duration: 0.95, ease: [0.64, 0.04, 0, 1]`)
  useLayoutEffect(() => {
    const opening = shown && !prevShownRef.current;
    prevShownRef.current = shown;
    if (reduced || opening || !shown) {
      manualRef.current = false;
      animRef.current?.stop();
      stretchAnimRef.current?.stop();
      stretchMV.jump(0);
      sideAnimRef.current?.stop();
      sideAnimRef.current = null;
      sideMV.jump(0);
      turnedMV.jump(step);
      return;
    }
    if (manualRef.current) return;
    const ctrl = animate(turnedMV, step, CARDS_CFG.turn);
    animRef.current = ctrl;
    return () => ctrl.stop();
  }, [turnedMV, stretchMV, sideMV, step, shown, reduced]);

  useEffect(() => {
    return () => {
      if (dragRef.current?.frame) cancelAnimationFrame(dragRef.current.frame);
      wheelActiveRef.current = false;
      onScrubbingChange(false);
    };
  }, [onScrubbingChange]);

  // Verbatim fast-scrub detector (`totalTravel >= 1.6 && smoothedSpeed >= 1.15` cards/s)
  useEffect(() => {
    let active = false;
    let lastU = turnedMV.get();
    let lastTs = 0;
    let speedEma = 0;
    let hideTimer = 0;
    let totalTravel = 0;

    const setScrub = (next: boolean) => {
      if (next !== active) {
        active = next;
        onScrubbingChange(next);
      }
    };

    releaseVelocityNotifyRef.current = (vel: number) => {
      window.clearTimeout(hideTimer);
      if (!active) return;
      const absV = Math.abs(vel);
      if (absV < 0.45) {
        speedEma = 0;
        setScrub(false);
      } else {
        speedEma = Math.max(speedEma, absV);
        hideTimer = window.setTimeout(() => {
          speedEma = 0;
          setScrub(false);
        }, 110);
      }
    };

    const unsub = turnedMV.on('change', (val) => {
      const now = performance.now();
      const dt = lastTs ? (now - lastTs) / 1000 : 0;
      const delta = Math.abs(val - lastU);
      lastU = val;
      totalTravel = now - lastTs > 400 ? 0 : totalTravel + delta;
      lastTs = now;

      if (!manualRef.current || !shown) {
        window.clearTimeout(hideTimer);
        speedEma = 0;
        totalTravel = 0;
        setScrub(false);
        return;
      }

      const alpha = dt > 0 ? 1 - Math.exp(-Math.min(dt, 0.05) / 0.035) : 1;
      const instSpeed = dt > 0.002 && dt < 0.15 ? delta / dt : 0;
      speedEma += (instSpeed - speedEma) * alpha;

      const interacting = !!dragRef.current || wheelActiveRef.current;
      if (!active) {
        if (!interacting || totalTravel < 1.6 || speedEma < 1.15) return;
        setScrub(true);
      }
      window.clearTimeout(hideTimer);
      if (!interacting && speedEma < 0.45) {
        speedEma = 0;
        setScrub(false);
        return;
      }
      hideTimer = window.setTimeout(() => {
        speedEma = 0;
        setScrub(false);
      }, dragRef.current ? 450 : wheelActiveRef.current ? 200 : 110);
    });

    return () => {
      window.clearTimeout(hideTimer);
      unsub();
      setScrub(false);
    };
  }, [turnedMV, shown, onScrubbingChange]);

  const canInteract = shown && socials.length > 1;
  const pxToCards = (px: number) => px / TOOLTIP_SCALE / CARDS_CFG.drag;

  const stepDrag = (nowMs: number) => {
    const sess = dragRef.current;
    if (!sess) return;
    sess.frame = 0;
    const dt = sess.last ? (nowMs - sess.last) / 1000 : 0;
    sess.last = nowMs;
    const cur = turnedMV.get();
    const diff = sess.goal - cur;
    if (Math.abs(diff) > 1e-4) {
      const rawStep = diff * (1 - Math.exp(-dt / Math.max(CARDS_CFG.follow, 0.001)));
      const next = cur + (dt > 0 ? tanhCap(rawStep, 14 * dt) : 0);
      turnedMV.set(next);
      const rounded = Math.round(next);
      if (rounded !== sess.front) {
        sess.front = rounded;
        soundEngine.playHover(680 + modWrap(rounded, socials.length) * 70);
        go(rounded);
      }
      sess.frame = requestAnimationFrame(stepDrag);
    } else {
      sess.last = 0;
    }
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const sess = dragRef.current;
    if (!sess) return;
    cancelAnimationFrame(sess.frame);
    lastDragMovedRef.current = sess.moved;
    dragRef.current = null;

    const hasPos = e.type !== 'pointercancel' || e.clientX !== 0 || e.clientY !== 0;
    const insideTooltip =
      e.pointerType === 'touch' ||
      Boolean(hasPos && document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-tooltip]'));

    pointerOnTooltip(insideTooltip);
    grabTooltip(false, hasPos && (sess.moved || !insideTooltip) ? { x: e.clientX, y: e.clientY } : undefined);
    setGrabbing(false);

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }

    stretchAnimRef.current = animate(stretchMV, 0, CARDS_CFG.stretch.back);
    sideAnimRef.current?.stop();
    sideAnimRef.current = animate(sideMV, 0, {
      ...CARDS_CFG.stretch.back,
      onComplete: () => {
        sideAnimRef.current = null;
      },
    });

    const first = sess.trail[0];
    const last = sess.trail[sess.trail.length - 1];
    const stale = !first || !last || e.timeStamp - last.time > 45;
    const span = first && last ? Math.max((last.time - first.time) / 1000, 0.001) : 1;
    const rawVel = stale ? 0 : -pxToCards(last.x - first.x) / span;
    const vel = tanhCap(Math.abs(rawVel) > 0.15 ? rawVel : stale ? 0 : turnedMV.getVelocity(), 14);
    releaseVelocityNotifyRef.current(vel);

    const cur = turnedMV.get();
    const curRound = Math.round(cur);
    let target = Math.round(cur + vel * CARDS_CFG.reach);
    if (target === curRound && Math.abs(vel) > 0.75) {
      target = curRound + Math.sign(vel);
    }
    target = Math.max(curRound - 4, Math.min(curRound + 4, target));
    if (e.pointerType === 'touch' && Math.abs(vel) > 0.75) {
      target = vel > 0 ? Math.floor(cur) + 1 : Math.ceil(cur) - 1;
    }

    let lastFront = sess.front;
    animRef.current = animate(turnedMV, target, {
      ...CARDS_CFG.glide,
      velocity: vel,
      onUpdate: (v) => {
        const r = Math.round(v);
        if (r !== lastFront) {
          lastFront = r;
          soundEngine.playHover(680 + modWrap(r, socials.length) * 70);
          go(r);
        }
      },
      onComplete: () => {
        if (target !== lastFront) go(target);
        manualRef.current = false;
      },
    });
  };

  // Horizontal trackpad / mouse-wheel scrubbing (verbatim `ns` wheel handler)
  useEffect(() => {
    const el = deckAreaRef.current;
    if (!el || !canInteract) return;
    let wheelFront: number | null = null;
    let reducedAccum = 0;
    let snapTimer = 0;
    let lastWheelTs = 0;

    const snap = () => {
      lastWheelTs = 0;
      wheelActiveRef.current = false;
      if (wheelFront === null) return;
      if (dragRef.current) {
        wheelFront = null;
        return;
      }
      releaseVelocityNotifyRef.current(0);
      const target = Math.round(turnedMV.get());
      if (target !== wheelFront) go(target);
      wheelFront = null;
      animRef.current = animate(turnedMV, target, {
        ...CARDS_CFG.glide,
        onComplete: () => {
          manualRef.current = false;
        },
      });
    };

    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      if (dragRef.current) return;
      const deltaCards = pxToCards(e.deltaX * (e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1));
      if (reduced) {
        reducedAccum += deltaCards;
        if (Math.abs(reducedAccum) < 1) return;
        go(stepRef.current + Math.sign(reducedAccum));
        reducedAccum = 0;
        return;
      }
      wheelActiveRef.current = true;
      if (wheelFront === null) {
        animRef.current?.stop();
        manualRef.current = true;
        wheelFront = stepRef.current;
      }
      const dt = lastWheelTs && e.timeStamp - lastWheelTs <= 80 ? Math.max(1 / 120, (e.timeStamp - lastWheelTs) / 1000) : 0.06;
      lastWheelTs = e.timeStamp;
      const next = turnedMV.get() + tanhCap(deltaCards, 14 * dt);
      turnedMV.set(next);
      const rounded = Math.round(next);
      if (rounded !== wheelFront) {
        wheelFront = rounded;
        soundEngine.playHover(680 + modWrap(rounded, socials.length) * 70);
        go(rounded);
      }
      window.clearTimeout(snapTimer);
      snapTimer = window.setTimeout(snap, 120);
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      window.clearTimeout(snapTimer);
      snap();
    };
  }, [canInteract, reduced, turnedMV, go, socials.length]);

  const handleCardClick = useCallback(
    (targetAt: number) => {
      if (lastDragMovedRef.current || targetAt === stepRef.current) return;
      animRef.current?.stop();
      manualRef.current = true;
      soundEngine.playTap();
      let lastFront = stepRef.current;
      animRef.current = animate(turnedMV, targetAt, {
        ...CARDS_CFG.glide,
        onUpdate: (v) => {
          const r = Math.round(v);
          if (r !== lastFront) {
            lastFront = r;
            go(r);
          }
        },
        onComplete: () => {
          if (targetAt !== lastFront) go(targetAt);
          manualRef.current = false;
        },
      });
    },
    [turnedMV, go]
  );

  const perspStyle = useMemo(
    () => ({
      top: CARDS_CFG.top,
      perspective: CARDS_CFG.perspective,
      perspectiveOrigin: `0 ${CARDS_CFG.eye}px`,
    }),
    []
  );

  return (
    <motion.div
      ref={deckAreaRef}
      className="absolute inset-0 touch-none select-none"
      style={{ y: stretchMV, cursor: canInteract ? (grabbing ? 'grabbing' : 'grab') : undefined }}
      onPointerDown={(e) => {
        if (!canInteract || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        animRef.current?.stop();
        stretchAnimRef.current?.stop();
        manualRef.current = true;
        const cur = turnedMV.get();
        const rect = e.currentTarget.getBoundingClientRect();
        const sidePx = sideMV.get() * TOOLTIP_SCALE;
        lastDragMovedRef.current = false;
        dragRef.current = {
          x: e.clientX,
          left: rect.left - Math.min(sidePx, 0),
          right: rect.right - Math.max(sidePx, 0),
          y: e.clientY - invRubberBand(stretchMV.get(), CARDS_CFG.stretch.reach, CARDS_CFG.stretch.resist) * TOOLTIP_SCALE,
          from: cur,
          goal: cur,
          front: stepRef.current,
          moved: false,
          trail: [{ x: e.clientX, time: e.timeStamp }],
          frame: 0,
          last: 0,
        };
        grabTooltip(true);
        setGrabbing(true);
      }}
      onPointerMove={(e) => {
        const sess = dragRef.current;
        if (!sess) return;
        const clampedX = Math.min(Math.max(e.clientX, sess.left), sess.right);
        const overX = e.clientX - clampedX;
        if (!sess.moved && Math.hypot(e.clientX - sess.x, e.clientY - sess.y) > 4) {
          sess.moved = true;
        }
        sess.goal = sess.from - pxToCards(e.clientX - sess.x);
        if (!sess.frame) {
          sess.last = 0;
          sess.frame = requestAnimationFrame(stepDrag);
        }
        stretchMV.set(rubberBand((e.clientY - sess.y) / TOOLTIP_SCALE, CARDS_CFG.stretch.reach, CARDS_CFG.stretch.resist));
        if (overX !== 0) {
          sideAnimRef.current?.stop();
          sideAnimRef.current = null;
          sideMV.set(rubberBand(overX / TOOLTIP_SCALE, CARDS_CFG.pull.reach, CARDS_CFG.pull.resist));
        } else if (!sideAnimRef.current) {
          sideMV.set(0);
        }
        sess.trail.push({ x: e.clientX, time: e.timeStamp });
        while (sess.trail.length > 2 && e.timeStamp - sess.trail[0].time > 80) {
          sess.trail.shift();
        }
      }}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <div className="absolute left-1/2" style={perspStyle}>
        {DECK_OFFSETS.map((off) => {
          const at = step + off;
          return (
            <SocialDeckSlot
              key={modWrap(at, DECK_OFFSETS.length)}
              at={at}
              shown={shown}
              socials={socials}
              profileName={profileName}
              turnedMV={turnedMV}
              casters={castersEl}
              onCardClick={handleCardClick}
            />
          );
        })}
      </div>
      <div ref={setCastersEl} className="pointer-events-none absolute left-1/2" style={perspStyle} />
    </motion.div>
  );
});

/**
 * 1. Persistent DOM Socials Popover (`socials:profiles`):
 * - 1:1 Verbatim architecture of `t9` + `ne` + `ns` + `no` + `t6` (`19dsl7yknr63m.js`)!
 * - Zero idle RAF, zero DOM mount/unmount during card swipes, analytical Framer Motion spring glide!
 */
const SocialsPopover: React.FC<{
  config: PortfolioConfig;
  shown: boolean;
}> = React.memo(({ config, shown }) => {
  const { socials, profile } = config;
  const nCards = socials.length;
  const reduced = useReducedMotion();

  const [gone, markGone] = useGone(shown, 0.1);
  const visible = !gone;

  const { step, go } = useProfileCycle(nCards, 1.8, shown, gone);
  const [scrubbing, setScrubbing] = useState(false);
  const [pillHovered, setPillHovered] = useState(false);
  const [copied, setCopied] = useState(false);

  const outerRef = useRef<HTMLDivElement>(null);
  const blurRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const pillContentRef = useRef<HTMLDivElement>(null);
  const copiedContentRef = useRef<HTMLDivElement>(null);

  const turnedMV = useMotionValue(step);
  const sideMV = useMotionValue(0);
  const tickerMV = useMotionValue(0);
  const copyingMV = useMotionValue(0);
  const pillWidthMV = useMotionValue(0);
  const copiedWidthMV = useMotionValue(0);

  useLayoutEffect(() => {
    const pEl = pillContentRef.current;
    const cEl = copiedContentRef.current;
    if (!pEl || !cEl) return;
    if (pEl.offsetWidth > 0) pillWidthMV.set(pEl.offsetWidth);
    if (cEl.offsetWidth > 0) copiedWidthMV.set(cEl.offsetWidth);
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.borderBoxSize?.[0]?.inlineSize ?? (entry.target as HTMLElement).offsetWidth;
        if (w <= 0) continue;
        if (entry.target === pEl) pillWidthMV.set(w);
        else if (entry.target === cEl) copiedWidthMV.set(w);
      }
    });
    ro.observe(pEl);
    ro.observe(cEl);
    return () => ro.disconnect();
  }, [pillWidthMV, copiedWidthMV]);

  const pulledScaleX = useTransform(sideMV, (v) => 1 + Math.abs(v) / 400);
  const pulledOriginX = useTransform(sideMV, (v) => (v < 0 ? 1 : 0));
  const pulledStyle = useMemo(() => ({ scaleX: pulledScaleX, originX: pulledOriginX }), [pulledScaleX, pulledOriginX]);

  const tickerActive = shown && scrubbing;
  useEffect(() => {
    const ctrl = animate(tickerMV, tickerActive ? 1 : 0, reduced ? { duration: 0 } : tickerActive ? TICKER_ENTER_SPRING : TICKER_EXIT_EASE);
    return () => ctrl.stop();
  }, [tickerMV, tickerActive, reduced]);

  const copyingActive = copied && !tickerActive;
  useEffect(() => {
    const ctrl = animate(copyingMV, copyingActive ? 1 : 0, reduced ? { duration: 0 } : COPIED_MORPH_EASE);
    return () => ctrl.stop();
  }, [copyingMV, copyingActive, reduced]);

  const pillWidth = useTransform([pillWidthMV, copiedWidthMV, copyingMV, tickerMV], ([pw, cw, cp, tk]: number[]) =>
    pw > 0 ? (pw + (cw - pw) * cp) * (1 - tk) + 296 * tk : 'auto'
  );
  const pillOpacity = useTransform([tickerMV, copyingMV], ([tk, cp]: number[]) => clamp01(1 - tk / 0.45) * clamp01(1 - cp / 0.5));
  const pillFilter = useTransform([tickerMV, copyingMV], ([tk, cp]: number[]) => {
    const b = Math.max((1 - clamp01(1 - tk / 0.45)) * 4, 4 * clamp01(cp / 0.5));
    return b > 0.05 ? `blur(${b.toFixed(2)}px)` : 'none';
  });
  const pillY = useTransform(copyingMV, (cp) => -12 * clamp01(cp / 0.5));
  const copiedOpacity = useTransform([tickerMV, copyingMV], ([tk, cp]: number[]) => clamp01(1 - tk / 0.45) * clamp01((cp - 0.15) / 0.7));
  const copiedY = useTransform(copyingMV, (cp) => (1 - clamp01((cp - 0.15) / 0.7)) * 12);
  const pillBg = useTransform(copyingMV, [0.12, 0.65], ['#242424', '#00aeff']);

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

  const activeSocial = socials[modWrap(step, nCards)];

  const handleCopy = useCallback(() => {
    navigator.clipboard?.writeText(activeSocial.copyText).catch(() => {});
    soundEngine.playCopy();
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1000);
  }, [activeSocial.copyText]);

  const displayParts = useMemo(() => {
    if (activeSocial.id === 'email') {
      return { lead: 'mailto:', tail: activeSocial.displayUrl };
    }
    if (activeSocial.displayUrl.includes('/')) {
      const idx = activeSocial.displayUrl.indexOf('/');
      return { lead: activeSocial.displayUrl.slice(0, idx + 1), tail: activeSocial.displayUrl.slice(idx + 1) };
    }
    return { lead: '', tail: activeSocial.displayUrl };
  }, [activeSocial]);

  const isCopyPill = activeSocial.id === 'discord' || !activeSocial.href;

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
        pointerOnTooltip(true);
        pointTooltip('socials');
      }}
      onMouseLeave={() => {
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

      <motion.div
        aria-hidden="true"
        className="teki-popover-shadow pointer-events-none absolute bottom-0 left-0 right-0 top-[9px] rounded-[40px]"
        style={pulledStyle}
      />

      <div ref={blurRef} className="will-change-transform">
        <div className="will-change-transform">
          <motion.div className="flex flex-col" style={pulledStyle}>
            <div className="flex justify-end pr-[66px]">
              <svg width="17" height="10" viewBox="0 0 17 9.09361" fill="#191919" className="-mb-[1px]">
                <path d={CARET_PATH} />
              </svg>
            </div>

            <div
              ref={panelRef}
              style={{ clipPath: SOCIALS_CLIP }}
              className="relative h-[300px] w-[400px] overflow-hidden bg-[#191919] text-white"
            >
              <SocialDeck
                socials={socials}
                profileName={profile.name}
                step={step}
                shown={shown}
                go={go}
                sideMV={sideMV}
                turnedMV={turnedMV}
                onScrubbingChange={setScrubbing}
              />

              {/* Permanently mounted URL/Copy pill (`t1`) — expands smoothly to 296px during fast-scrub ticker! */}
              <motion.div
                style={{
                  width: pillWidth,
                  backgroundColor: pillBg,
                  pointerEvents: tickerActive ? 'none' : 'auto',
                  fontVariationSettings: '"wdth" 100, "opsz" 30',
                  contain: 'layout style',
                }}
                onMouseEnter={() => setPillHovered(true)}
                onMouseLeave={() => setPillHovered(false)}
                onPointerDown={(e) => e.stopPropagation()}
                className="font-gt absolute left-1/2 top-[28px] z-20 flex h-[42px] -translate-x-1/2 items-center justify-center overflow-hidden whitespace-nowrap rounded-[46px] text-[18.5px] font-medium tracking-[-0.015em] text-white"
              >
                <motion.div
                  ref={pillContentRef}
                  style={{ opacity: pillOpacity, y: pillY, filter: pillFilter }}
                  className="flex shrink-0 items-center gap-2 px-[25px]"
                >
                  <PlatformIcon id={activeSocial.id} className="h-[18px] w-[18px] shrink-0 text-white" />
                  <span>
                    {displayParts.lead && <span className="text-[#6d6d6d]">{displayParts.lead}</span>}
                    <span>{displayParts.tail}</span>
                  </span>
                  <motion.span
                    animate={{ width: pillHovered && !tickerActive ? 20 : 0, opacity: pillHovered && !tickerActive ? 1 : 0 }}
                    transition={{ duration: 0.3, ease: [0.19, 1, 0.22, 1] }}
                    className="inline-flex items-center overflow-hidden text-[#6d6d6d]"
                  >
                    {isCopyPill ? <Copy className="h-4 w-4 shrink-0" /> : <ArrowUpRight className="h-4 w-4 shrink-0" />}
                  </motion.span>
                </motion.div>

                <motion.div
                  aria-hidden="true"
                  style={{ opacity: copiedOpacity, y: copiedY }}
                  className="pointer-events-none absolute inset-0 flex items-center justify-center text-white"
                >
                  <div ref={copiedContentRef} className="flex shrink-0 items-center gap-2 px-[25px]">
                    <span>Copied</span>
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-[#00aeff]">
                      <Check className="h-3 w-3 stroke-[3.2]" />
                    </span>
                  </div>
                </motion.div>

                {isCopyPill ? (
                  <button
                    type="button"
                    aria-label={`Copy ${activeSocial.copyText}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCopy();
                    }}
                    className="absolute inset-0 cursor-pointer rounded-[inherit] outline-none"
                  />
                ) : (
                  <a
                    href={activeSocial.href}
                    target={activeSocial.id === 'email' ? undefined : '_blank'}
                    rel={activeSocial.id === 'email' ? undefined : 'noopener noreferrer'}
                    aria-label={activeSocial.displayUrl}
                    className="absolute inset-0 cursor-pointer rounded-[inherit] outline-none"
                  />
                )}
              </motion.div>

              <SocialsScrubTicker
                socials={socials}
                step={step}
                turnedMV={turnedMV}
                tickerMV={tickerMV}
                copyingMV={copyingMV}
                visible={tickerActive}
              />
            </div>
          </motion.div>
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
