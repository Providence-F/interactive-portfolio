import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PortfolioConfig } from '../config/portfolio';
import { LiveWeatherState } from '../hooks/useWeather';
import { soundEngine } from '../lib/sound';
import { hideTooltip, pointTooltip, setWorkPressingStore, tooltipShown } from '../lib/tooltipStore';
import { HeroKineticText } from './HeroKineticText';
import { CheckerCameraSignal, InteractiveCheckerboard } from './InteractiveCheckerboard';
import { ProjectsView } from './ProjectsView';
import { PolePopovers } from './street-sign/PolePopovers';
import {
  PoleModuleId,
  SignMetricsBridge,
  StreetSignCanvas,
} from './street-sign/StreetSignCanvas';

interface UnifiedStageProps {
  config: PortfolioConfig;
  introReady: boolean;
  introDone: boolean;
  workOpen: boolean;
  justReturnedFromWork: boolean;
  onIntroComplete: () => void;
  onOpenWork: () => void;
  onCloseWork: () => void;
  weather: LiveWeatherState;
}

/**
 * STAGE 1 — 1:1 UNIFIED SINGLE-STAGE ARCHITECTURE (`<main>` Coexistence from `teki.gg`):
 * - Home, Work, InteractiveCheckerboard, AboutBackdrop, and 3D StreetSignCanvas ALL stay mounted inside one `<main>`!
 * - Zero unmounting/remounting of WebGL contexts on Home <-> Work transitions!
 * - Exact `AboutBackdrop` sliding curtain:
 *     Pre-intro: translate3d(0%, 0, 0)
 *     Home:      translate3d(-50%, 0, 0) (1.58s cubic-bezier(0.63, 0.01, 0.15, 1))
 *     Work open: translate3d(-28%, 0, 0) (1.2s  cubic-bezier(0.22, 1, 0.36, 1) 0.14s)
 *     Work close:translate3d(-50%, 0, 0) (0.86s cubic-bezier(0.22, 1, 0.36, 1))
 * - Exact 3D perspective About intro reveal (`rotateY(-42deg) rotateX(14deg) rotateZ(2.2deg)` -> `0`)
 *   + WAAPI line/block upward exit on Work open & smooth fade-return on Work close!
 */
export const UnifiedStage: React.FC<UnifiedStageProps> = ({
  config,
  introReady,
  introDone,
  workOpen,
  justReturnedFromWork,
  onIntroComplete,
  onOpenWork,
  onCloseWork,
  weather,
}) => {
  const { profile } = config;
  const [panelRevealed, setPanelRevealed] = useState(introDone);
  const [soundEnabled, setSoundEnabled] = useState(() => soundEngine.isEnabled());
  const [discordHovered, setDiscordHovered] = useState(false);
  const [discordCopied, setDiscordCopied] = useState(false);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [musicCardFocused, setMusicCardFocused] = useState(false);
  const [launchingWork, setLaunchingWork] = useState(false);

  const checkerSignalRef = useRef<CheckerCameraSignal>({
    x: 0,
    y: 0,
    scale: 1,
    originX: 320,
    originY: 400,
  });

  const signMetricsRef = useRef<SignMetricsBridge>({
    measureHexagon: () => null,
    measureBag: () => null,
    setBagOut: () => {},
  });

  const aboutSectionRef = useRef<HTMLElement>(null);
  const aboutInnerRef = useRef<HTMLDivElement>(null);
  const prevWorkOpenRef = useRef(workOpen);

  useEffect(() => soundEngine.subscribe(setSoundEnabled), []);
  useEffect(() => {
    if (introDone) setPanelRevealed(true);
  }, [introDone]);

  // Keep left column `inert` until intro reveal begins (matches `02nfp9i0i6dc9.js`!)
  useEffect(() => {
    const sec = aboutSectionRef.current;
    if (!sec || workOpen) return;
    if (!panelRevealed) sec.setAttribute('inert', '');
    else sec.removeAttribute('inert');
  }, [panelRevealed, workOpen]);

  // Verbatim 11-element staggered `overflow-clip` reveal (`function A` in `02nfp9i0i6dc9.js @ 5672`)
  const revealStyle = (idx: number): React.CSSProperties =>
    introDone
      ? {}
      : {
          transform: panelRevealed ? 'translate3d(0, 0, 0)' : 'translate3d(0, 105%, 0)',
          opacity: panelRevealed ? 1 : 0,
          transition: `transform 1.05s cubic-bezier(0.19, 1, 0.22, 1) ${(0.44 + idx * 0.036).toFixed(3)}s, opacity 0.45s ease ${(0.44 + idx * 0.036).toFixed(3)}s`,
        };

  // Exact WAAPI About exit/enter choreography on Home <-> Work (`module 16692` in `02nfp9i0i6dc9.js`)
  useEffect(() => {
    const sec = aboutSectionRef.current;
    const inner = aboutInnerRef.current;
    if (!sec || !inner) return;

    const wasOpen = prevWorkOpenRef.current;
    prevWorkOpenRef.current = workOpen;

    if (workOpen && !wasOpen) {
      sec.setAttribute('inert', '');
      const reveals = Array.from(sec.querySelectorAll<HTMLElement>('[data-reveal]'));
      reveals.forEach((el, idx) => {
        const kind = el.getAttribute('data-reveal');
        const yTo = kind === 'line' ? '-112%' : '-22px';
        el.animate(
          [{ transform: 'translate3d(0, 0, 0)' }, { transform: `translate3d(0, ${yTo}, 0)` }],
          { duration: 420, delay: idx * 14, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' }
        );
        el.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 200,
          delay: idx * 14,
          easing: 'ease-out',
          fill: 'forwards',
        });
      });
      const hideTimer = window.setTimeout(() => {
        if (prevWorkOpenRef.current) sec.style.visibility = 'hidden';
      }, 480);
      return () => window.clearTimeout(hideTimer);
    }

    if (!workOpen && wasOpen) {
      sec.removeAttribute('inert');
      sec.style.visibility = 'visible';
      setLaunchingWork(false);
      // Cancel previous element WAAPI forwards fills
      sec.querySelectorAll<HTMLElement>('[data-reveal]').forEach((el) => {
        el.getAnimations().forEach((a) => a.cancel());
      });
      inner.animate(
        [
          { opacity: 0, transform: 'translate3d(0, -8px, 0)' },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        {
          duration: 700,
          delay: 200,
          easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
          fill: 'both',
        }
      );
    }
  }, [workOpen]);

  const triggerWorkOpen = useCallback(() => {
    soundEngine.playTransition();
    setLaunchingWork(true);
    setWorkPressingStore(false);
    hideTooltip();
    onOpenWork();
  }, [onOpenWork]);

  const handleClickModule = useCallback(
    (mod: PoleModuleId) => {
      if (workOpen) return;
      if (mod === 'work') {
        triggerWorkOpen();
      } else if (mod === 'socials' || mod === 'traffic-clock' || mod === 'traffic-music') {
        soundEngine.playTap();
        if (tooltipShown() === mod) hideTooltip();
        else pointTooltip(mod);
      }
    },
    [triggerWorkOpen, workOpen]
  );

  // Exact AboutBackdrop curtain transform & transition (`module 46518` & `WORK_TIMING`)
  const backdropTransform = !panelRevealed
    ? 'translate3d(0%, 0px, 0px)'
    : workOpen
      ? 'translate3d(-28%, 0px, 0px)'
      : 'translate3d(-50%, 0px, 0px)';

  const backdropTransition = !introDone
    ? 'transform 1.58s cubic-bezier(0.63, 0.01, 0.15, 1)'
    : workOpen
      ? 'transform 1.2s cubic-bezier(0.22, 1, 0.36, 1) 0.14s'
      : 'transform 0.86s cubic-bezier(0.22, 1, 0.36, 1)';

  return (
    <main className="relative grid min-h-svh flex-1 grid-cols-1 overflow-x-clip wide:h-svh wide:grid-cols-2">
      {/* 1. Persistent Right-Half Barrel-Projected Interactive Checkerboard (`drawChecker`) */}
      <InteractiveCheckerboard signalRef={checkerSignalRef} paused={workOpen} />

      {/* 2. Persistent `AboutBackdrop` Sliding Pure-White Curtain (0% -> -50% Home -> -28% Work!) */}
      <div
        aria-hidden="true"
        style={{
          background: 'rgb(255, 255, 255)',
          boxShadow: 'rgba(7, 9, 12, 0.03) 20px 0px 30px 0px',
          transform: backdropTransform,
          transition: backdropTransition,
        }}
        className="pointer-events-none absolute inset-y-0 left-0 z-[2] hidden w-full wide:block"
      />

      {/* 3. Persistent 100vw Telephoto 3D Street Sign Pole (NEVER unmounted across Home <-> Work!) */}
      <StreetSignCanvas
        config={config}
        introReady={introReady}
        introDone={introDone}
        workOpen={workOpen}
        onSwingStart={() => setPanelRevealed(true)}
        onIntroComplete={onIntroComplete}
        onClickModule={handleClickModule}
        weather={weather}
        musicPlaying={musicPlaying}
        musicCardFocused={musicCardFocused}
        launchingWork={launchingWork}
        justReturnedFromWork={justReturnedFromWork}
        checkerSignalRef={checkerSignalRef}
        signMetricsRef={signMetricsRef}
      />

      {/* 4. Persistent Left Home Column (`About` + 3D perspective intro reveal `module 41027` with exact y=14px & clear on settle!) */}
      <section
        ref={aboutSectionRef}
        data-over-scene="true"
        style={introDone ? undefined : { perspective: '1000px', perspectiveOrigin: '78% 45%' }}
        className="relative z-10 col-start-1 row-start-2 flex flex-col bg-white px-(--gutter) py-10 wide:row-start-1 wide:h-svh wide:bg-transparent wide:py-[calc(var(--room)*86)]"
      >
        <div
          ref={aboutInnerRef}
          style={
            introDone
              ? undefined
              : {
                  transformOrigin: '72% 45%',
                  transform: panelRevealed
                    ? 'translate3d(0px, 0px, 0px) rotateY(0deg) rotateX(0deg) rotateZ(0deg)'
                    : 'translate3d(-32px, 14px, -56px) rotateY(-42deg) rotateX(14deg) rotateZ(2.2deg)',
                  transition: 'transform 1.45s cubic-bezier(0.16, 1, 0.42, 1.04) 0.46s',
                }
          }
          className="flex h-full flex-col justify-between"
        >
          {/* Top: Hero Kinetic Headline */}
          <div style={revealStyle(0)}>
            <HeroKineticText profile={profile} playIntro={panelRevealed && !justReturnedFromWork} />
          </div>

          {/* Bottom-weighted content stack: About + Stack + 4 exact 24×24px icons */}
          <div className="mt-12 flex flex-col wide:mt-auto">
            {/* About */}
            <div>
              <div className="overflow-clip">
                <h2
                  data-reveal="line"
                  data-selectable="true"
                  style={revealStyle(2)}
                  className="text-[15px] font-medium leading-[18px] tracking-[-0.23px] text-[#111]"
                >
                  About
                </h2>
              </div>
              <div
                data-selectable="true"
                style={{
                  paddingTop: 'max(12px, calc(var(--room) * 18))',
                  gap: 'max(14px, calc(var(--room) * 24))',
                  marginBottom: 'calc(var(--room) * 78)',
                  paddingRight: 'calc(clamp(24px, 8.61vw, 124px) + 64px - var(--gutter))',
                  fontSize: 'var(--copy)',
                }}
                className="flex flex-col font-[460] leading-[21px] tracking-[-0.23px] text-black/50 wide:leading-[1.2]"
              >
                {profile.aboutParagraphs.map((para, pIdx) => (
                  <div key={pIdx} className="overflow-clip">
                    <p data-reveal="block" style={revealStyle(3 + pIdx)}>
                      {para.map((seg, sIdx) =>
                        seg.highlight ? (
                          <a
                            key={sIdx}
                            href={seg.href}
                            target={seg.href && seg.href !== '#' ? '_blank' : undefined}
                            rel="noopener noreferrer"
                            data-ruido="tap"
                            onMouseEnter={() => soundEngine.playHover(700)}
                            className="mention"
                          >
                            {seg.text}
                            <svg viewBox="0 0 9 14" fill="none" aria-hidden="true">
                              <path
                                d="M1.5 7.1L6.2 2.4M2.5 2.4H6.2V6.1"
                                stroke="currentColor"
                                strokeWidth={1.25}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </a>
                        ) : (
                          <React.Fragment key={sIdx}>{seg.text}</React.Fragment>
                        )
                      )}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Stack */}
            <div>
              <div className="overflow-clip">
                <h2
                  data-reveal="line"
                  data-selectable="true"
                  style={revealStyle(6)}
                  className="text-[15px] font-medium leading-[18px] tracking-[-0.23px] text-[#111]"
                >
                  Stack
                </h2>
              </div>
              <dl
                data-selectable="true"
                style={{
                  paddingTop: 'max(8px, calc(var(--room) * 18))',
                  marginBottom: 'calc(var(--room) * 96)',
                  fontSize: 'var(--copy)',
                }}
                className="flex flex-col tracking-[-0.23px]"
              >
                {profile.stack.map((row, rIdx) => (
                  <div key={row.category} className="overflow-clip">
                    <div
                      data-reveal="block"
                      style={{ paddingBlock: 'max(2px, calc(var(--room) * 6))', ...revealStyle(7 + rIdx) }}
                      className="flex items-baseline wide:items-center"
                    >
                      <dt className="w-[76px] shrink-0 leading-6 text-black/50 wide:w-[86px] wide:leading-[18px]">
                        {row.category}
                      </dt>
                      <dd className="min-w-0 flex-1 text-balance leading-6 text-[#111] wide:leading-[1.5]">
                        {row.items.map((item, iIdx) => (
                          <React.Fragment key={item}>
                            {iIdx > 0 && ' · '}
                            <span className="whitespace-nowrap">{item}</span>
                          </React.Fragment>
                        ))}
                      </dd>
                    </div>
                  </div>
                ))}
              </dl>
            </div>

            {/* Exact teki.gg Bottom 4 Monochrome 24×24px Icons (`module 16692`: X link, Discord->Copy->Check morph, Email link, animated Sound waves!) */}
            <div className="overflow-clip">
              <div data-reveal="block" style={revealStyle(10)} className="flex items-center gap-6">
              <a
                href={config.socials.find((s) => s.id === 'x')?.href || 'https://x.com/tekigg'}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="X"
                onClick={() => soundEngine.playTap()}
                className="relative block size-6 text-black/[0.36] transition-colors duration-150 ease-out hover:text-black focus-visible:text-black"
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M17.4033 3.5H20.2852L13.989 10.701L21.396 20.5H15.5964L11.054 14.557L5.85637 20.5H2.97269L9.70709 12.7977L2.60156 3.5H8.54839L12.6544 8.93215L17.4033 3.5ZM16.3918 18.7738H17.9887L7.68067 5.13549H5.96702L16.3918 18.7738Z"
                    fill="currentColor"
                  />
                </svg>
              </a>

              <button
                type="button"
                aria-label="Copy my Discord username, tekigg"
                onMouseEnter={() => setDiscordHovered(true)}
                onMouseLeave={() => setDiscordHovered(false)}
                onClick={() => {
                  const text = config.socials.find((s) => s.id === 'discord')?.copyText || 'tekigg';
                  navigator.clipboard?.writeText(text).catch(() => {});
                  soundEngine.playCopy();
                  setDiscordCopied(true);
                  window.setTimeout(() => setDiscordCopied(false), 1600);
                }}
                className="relative block size-6 text-black/[0.36] transition-[color,transform] duration-150 ease-out hover:scale-[1.07] hover:text-black focus-visible:text-black active:scale-[0.84]"
              >
                {/* Layer 1: Discord Icon */}
                <span
                  style={{
                    opacity: !discordHovered && !discordCopied ? 1 : 0,
                    transform: !discordHovered && !discordCopied ? 'scale(1)' : 'scale(0.6)',
                    filter: !discordHovered && !discordCopied ? 'blur(0px)' : 'blur(3px)',
                    transition: 'opacity 180ms cubic-bezier(0.23,1,0.32,1), transform 180ms cubic-bezier(0.23,1,0.32,1), filter 180ms cubic-bezier(0.23,1,0.32,1)',
                  }}
                  className="absolute inset-0 flex items-center justify-center"
                >
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                    <path
                      d="M19.6361 5.02282C18.1907 4.35757 16.6648 3.88563 15.0973 3.61903C14.8828 4.00449 14.6888 4.40107 14.5159 4.80712C12.8463 4.5542 11.1484 4.5542 9.47881 4.80712C9.30587 4.40111 9.1118 4.00453 8.8974 3.61903C7.32897 3.88788 5.80205 4.36094 4.35518 5.0263C1.48276 9.29853 0.70409 13.4647 1.09342 17.5716C2.77558 18.821 4.6584 19.7713 6.66003 20.3809C7.11074 19.7716 7.50956 19.1251 7.85226 18.4483C7.20135 18.204 6.57311 17.9024 5.9748 17.5473C6.13227 17.4325 6.28627 17.3142 6.43508 17.1994C8.17601 18.0224 10.0761 18.4491 12 18.4491C13.9238 18.4491 15.8239 18.0224 17.5648 17.1994C17.7154 17.3229 17.8694 17.4412 18.0251 17.5473C17.4257 17.903 16.7963 18.2051 16.1442 18.4501C16.4865 19.1265 16.8853 19.7724 17.3364 20.3809C19.3398 19.7737 21.224 18.8239 22.9065 17.5734C23.3633 12.8106 22.1261 8.68274 19.6361 5.02282ZM8.34541 15.0459C7.26047 15.0459 6.36414 14.0561 6.36414 12.8384C6.36414 11.6208 7.22932 10.6223 8.34195 10.6223C9.45458 10.6223 10.344 11.6208 10.325 12.8384C10.3059 14.0561 9.45112 15.0459 8.34541 15.0459ZM15.6545 15.0459C14.5678 15.0459 13.675 14.0561 13.675 12.8384C13.675 11.6208 14.5401 10.6223 15.6545 10.6223C16.7689 10.6223 17.6514 11.6208 17.6323 12.8384C17.6133 14.0561 16.7602 15.0459 15.6545 15.0459Z"
                      fill="currentColor"
                    />
                  </svg>
                </span>
                {/* Layer 2: Copy Icon on hover */}
                <span
                  style={{
                    opacity: discordHovered && !discordCopied ? 1 : 0,
                    transform: discordHovered && !discordCopied ? 'scale(1)' : 'scale(0.6)',
                    filter: discordHovered && !discordCopied ? 'blur(0px)' : 'blur(3px)',
                    transition: 'opacity 180ms cubic-bezier(0.23,1,0.32,1), transform 180ms cubic-bezier(0.23,1,0.32,1), filter 180ms cubic-bezier(0.23,1,0.32,1)',
                  }}
                  className="absolute inset-0 flex items-center justify-center"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                </span>
                {/* Layer 3: Checkmark for 1600ms after copy */}
                <span
                  style={{
                    opacity: discordCopied ? 1 : 0,
                    transform: discordCopied ? 'scale(1)' : 'scale(0.6)',
                    filter: discordCopied ? 'blur(0px)' : 'blur(3px)',
                    transition: 'opacity 180ms cubic-bezier(0.23,1,0.32,1), transform 180ms cubic-bezier(0.23,1,0.32,1), filter 180ms cubic-bezier(0.23,1,0.32,1)',
                  }}
                  className="absolute inset-0 flex items-center justify-center"
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </span>
              </button>

              <a
                href={`mailto:${config.socials.find((s) => s.id === 'email')?.copyText || 'sup@teki.gg'}`}
                aria-label="Email"
                onClick={() => soundEngine.playTap()}
                className="relative block size-6 text-black/[0.36] transition-colors duration-150 ease-out hover:text-black focus-visible:text-black"
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M16.7368 19.6541C15.361 20.5073 13.738 21 12 21C7.02944 21 3 16.9706 3 12C3 7.02944 7.02944 3 12 3C16.9706 3 21 7.02944 21 12C21 13.9262 20.0428 15.9154 17.8101 15.7125C15.9733 15.5455 14.6512 13.8737 14.9121 12.0479L15.4274 8.5M14.8581 12.4675C14.559 14.596 12.8066 16.1093 10.9442 15.8476C9.08175 15.5858 7.81444 13.6481 8.11358 11.5196C8.41272 9.39109 10.165 7.87778 12.0275 8.13953C13.8899 8.40128 15.1573 10.339 14.8581 12.4675Z"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="square"
                  />
                </svg>
              </a>

              <button
                type="button"
                aria-label="Sound"
                aria-pressed={soundEnabled}
                onClick={() => soundEngine.toggle()}
                className="relative hidden size-6 text-black/[0.36] transition-[color,transform] duration-150 ease-out hover:scale-[1.07] hover:text-black focus-visible:text-black active:scale-[0.84] wide:block"
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M10.36 4.73C11.01 4.19 12 4.65 12 5.5V18.5C12 19.35 11.01 19.81 10.36 19.27L6.4 16H4.5C3.4 16 2.5 15.1 2.5 14V10C2.5 8.9 3.4 8 4.5 8H6.4L10.36 4.73Z"
                    fill="currentColor"
                  />
                  {/* Inner sound wave (+30ms enter delay) */}
                  <path
                    d="M14.75 9.25A4 4 0 0 1 14.75 14.75"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{
                      transformOrigin: '13px 12px',
                      opacity: soundEnabled ? 1 : 0,
                      transform: soundEnabled ? 'none' : 'translateX(-3px) scale(0.6)',
                      transition: `opacity 160ms ease ${soundEnabled ? '30ms' : '0ms'}, transform 240ms cubic-bezier(0.23,1,0.32,1) ${soundEnabled ? '30ms' : '0ms'}`,
                    }}
                  />
                  {/* Outer sound wave (+80ms enter delay) */}
                  <path
                    d="M17.5 6.5A7.8 7.8 0 0 1 17.5 17.5"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{
                      transformOrigin: '13px 12px',
                      opacity: soundEnabled ? 1 : 0,
                      transform: soundEnabled ? 'none' : 'translateX(-3px) scale(0.6)',
                      transition: `opacity 160ms ease ${soundEnabled ? '80ms' : '0ms'}, transform 240ms cubic-bezier(0.23,1,0.32,1) ${soundEnabled ? '80ms' : '0ms'}`,
                    }}
                  />
                  {/* Mute X (+40ms enter delay) */}
                  <path
                    d="M15.25 9.5L20.25 14.5M20.25 9.5L15.25 14.5"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    style={{
                      transformOrigin: '17.75px 12px',
                      opacity: soundEnabled ? 0 : 1,
                      transform: soundEnabled ? 'translateX(-3px) scale(0.6)' : 'none',
                      transition: `opacity 160ms ease ${!soundEnabled ? '40ms' : '0ms'}, transform 240ms cubic-bezier(0.23,1,0.32,1) ${!soundEnabled ? '40ms' : '0ms'}`,
                    }}
                  />
                </svg>
              </button>
            </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Coexisting Counter-Translated WorkView Layer (pre-warmed silently after intro for 0ms click stall!) */}
      <ProjectsView
        config={config}
        open={workOpen}
        introDone={introDone}
        onBack={onCloseWork}
        signMetricsRef={signMetricsRef}
      />

      {/* 6. Permanently Mounted Dark Squircle Popovers driven by external tooltipStore (0 top-level re-renders!) */}
      <PolePopovers
        config={config}
        enabled={introDone && !workOpen}
        weather={weather}
        musicPlaying={musicPlaying}
        onSetMusicPlaying={setMusicPlaying}
        onMusicCardFocusChange={setMusicCardFocused}
      />
    </main>
  );
};
