import React, { useMemo } from 'react';
import {
  DEFAULT_WALK_STYLE,
  figureAt,
  pointsToSvgPath,
  WALKER_HEAD,
  WALKER_LIMB,
  WALKER_OUTLINE,
  WALKER_VIEWBOX_H,
  WALKER_VIEWBOX_W,
} from './street-sign/walkerIk';

interface PreloaderProps {
  visible: boolean;
}

/**
 * 1:1 Source-Level Replica of teki.gg First-Frame Preloader (`module 29922` & `module 532`):
 * - Uses the EXACT `figureAt` 2-bone IK solver shared with `WORK AHEAD` (100% upright, ZERO lean!)
 * - 14fps horizontal sprite strip (`height: 64px`, `cycle: 1s`, `#E2E2E6` body over `#f9f9fb` outline, briefcase hidden)
 * - Exact `.throbber` 8-spoke spinner head (`--throbber-turn: 0.8s`, `#8e8e93`) mounted at `HEAD (790.186, 191, r=162)` bobbing in lockstep!
 */
export const Preloader: React.FC<PreloaderProps> = ({ visible }) => {
  const height = 64;
  const scale = height / WALKER_VIEWBOX_H;
  const figW = (WALKER_VIEWBOX_W / WALKER_VIEWBOX_H) * height;
  const pad = Math.ceil(386.75 * scale);
  const frameW = Math.ceil(figW) + 2 * pad;
  const frameH = Math.ceil(height) + 2 * pad;
  const vb = `${(-pad / scale).toFixed(1)} ${(-pad / scale).toFixed(1)} ${(frameW / scale).toFixed(1)} ${(frameH / scale).toFixed(1)}`;

  const frames = useMemo(() => {
    const count = 14;
    return Array.from({ length: count }, (_, i) => figureAt(i / count, DEFAULT_WALK_STYLE));
  }, []);

  const headSize = 2 * WALKER_HEAD.radius * scale;
  const headLeft = WALKER_HEAD.x * scale + pad - headSize / 2;
  const headTop = WALKER_HEAD.y * scale + pad - headSize / 2;

  const bobKeyframes = useMemo(() => {
    return frames
      .map(
        (f, i) =>
          `${((i / frames.length) * 100).toFixed(3)}% { transform: translateY(${(f.rise * scale).toFixed(2)}px); }`
      )
      .join('\n');
  }, [frames, scale]);

  return (
    <div
      style={{
        opacity: visible ? 1 : 0,
        transition: 'opacity 0.4s ease',
        pointerEvents: visible ? 'auto' : 'none',
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#f9f9fb]"
    >
      <style>{`
        @keyframes teki-walk-strip {
          to { transform: translateX(${-frames.length * frameW}px); }
        }
        @keyframes teki-walk-bob {
          ${bobKeyframes}
        }
      `}</style>

      <div style={{ width: frameW, height: frameH }} className="relative overflow-hidden">
        <div
          style={{
            width: frames.length * frameW,
            height: frameH,
            animation: `teki-walk-strip 1s steps(${frames.length}, end) infinite`,
          }}
          className="flex will-change-transform"
        >
          {frames.map((pose, idx) => (
            <svg
              key={idx}
              width={frameW}
              height={frameH}
              viewBox={vb}
              fill="none"
              className="shrink-0 overflow-visible"
            >
              <path
                d={pointsToSvgPath(pose.outlineFarLeg)}
                stroke="#f9f9fb"
                strokeWidth={WALKER_OUTLINE}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={pointsToSvgPath(pose.farLeg)}
                stroke="#E2E2E6"
                strokeWidth={WALKER_LIMB}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={pointsToSvgPath(pose.outlineFarArm)}
                stroke="#f9f9fb"
                strokeWidth={WALKER_OUTLINE}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={pointsToSvgPath(pose.farArm)}
                stroke="#E2E2E6"
                strokeWidth={WALKER_LIMB}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={pointsToSvgPath(pose.outlineBody)}
                stroke="#f9f9fb"
                strokeWidth={WALKER_OUTLINE}
                strokeLinejoin="miter"
                strokeMiterlimit={2.09574}
              />
              <path
                d={pointsToSvgPath(pose.body)}
                stroke="#E2E2E6"
                strokeWidth={WALKER_LIMB}
                strokeLinejoin="miter"
                strokeMiterlimit={2.09574}
              />
            </svg>
          ))}
        </div>

        {/* Exact `.throbber` 8-spoke spinner head bobbing in exact lockstep with the 14fps stride! */}
        <div
          style={{
            left: headLeft,
            top: headTop,
            animation: 'teki-walk-bob 1s steps(1, end) infinite',
          }}
          className="pointer-events-none absolute"
        >
          <span className="throbber" style={{ width: headSize, height: headSize }}>
            {Array.from({ length: 8 }, (_, t) => (
              <span
                key={t}
                style={{
                  transform: `rotate(${t * 45}deg)`,
                  animationDelay: `calc(var(--throbber-turn) * ${(t / 8 - 1).toFixed(4)})`,
                }}
              />
            ))}
          </span>
        </div>
      </div>
    </div>
  );
};
