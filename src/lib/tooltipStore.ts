import { useSyncExternalStore } from 'react';
import type { PoleModuleId, ProjectedAnchors } from '../components/street-sign/StreetSignCanvas';

/**
 * 1:1 Verbatim External Tooltip Store (`module 66093` in `1hgx7fe7_wcp5.js`):
 * - Zero top-level React re-renders on `UnifiedStage` when hovering signs!
 * - Tracks `shown`, `onTooltip`, `pointer`, `anchors`, `workRect`, `workPressing`, and registered DOM rects.
 */

export interface TooltipRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const DEFAULT_ANCHORS: ProjectedAnchors = {
  socials: { x: 960, y: 420 },
  trafficClock: { x: 1240, y: 310 },
  trafficMusic: { x: 1200, y: 540 },
};

let shown: PoleModuleId = null;
let onTooltip = false;
let grabbed = false;
interface ReleaseGuard {
  at: { x: number; y: number };
  time: number;
  began: number;
  from: number;
  coasting: boolean;
  nearest: number;
  wandered: number;
}
let releaseGuard: ReleaseGuard | null = null;
let lastReleaseAt = -Infinity;
let pointerPos: { x: number; y: number } | null = null;
let anchors: ProjectedAnchors = { ...DEFAULT_ANCHORS };
let workRect: TooltipRect | null = null;
let workPressing = false;

const shownListeners = new Set<() => void>();
const onTooltipListeners = new Set<() => void>();
const pointerListeners = new Set<(pt: { x: number; y: number }) => void>();
const anchorListeners = new Set<(a: ProjectedAnchors) => void>();
const workRectListeners = new Set<(r: TooltipRect | null) => void>();
const workPressingListeners = new Set<() => void>();

interface RegEntry {
  element: HTMLElement;
  visible: boolean;
  rect: DOMRect | null;
  rectDirty: boolean;
}
const registered = new Map<string, RegEntry>();
let windowBound = false;

function markAllRectsDirty() {
  registered.forEach((entry) => {
    entry.rectDirty = true;
  });
}

export function markTooltipRectDirty(slotKey: string) {
  const entry = registered.get(slotKey);
  if (entry) entry.rectDirty = true;
}

export function registerTooltipElement(slotKey: string, el: HTMLElement | null, visible: boolean) {
  if (!el) {
    registered.delete(slotKey);
    return;
  }
  if (!windowBound && typeof window !== 'undefined') {
    windowBound = true;
    window.addEventListener('resize', markAllRectsDirty, { passive: true });
    window.addEventListener('scroll', markAllRectsDirty, { passive: true, capture: true });
  }
  const prev = registered.get(slotKey);
  if (prev && prev.element === el) {
    if (prev.visible !== visible) {
      prev.visible = visible;
      prev.rectDirty = true;
    }
    return;
  }
  registered.set(slotKey, { element: el, visible, rect: null, rectDirty: true });
}

export function activeTooltipSlot(mod: PoleModuleId = shown): string | null {
  if (mod === 'socials') return 'socials:profiles';
  if (mod === 'traffic-clock') return 'status:clockWeather';
  if (mod === 'traffic-music') return 'status:music';
  if (mod === 'work') return 'workAhead:pill';
  return null;
}

export function getVisibleTooltipRect(slotKey: string | null = activeTooltipSlot()): DOMRect | null {
  if (!slotKey) return null;
  const entry = registered.get(slotKey);
  if (!entry || !entry.visible) return null;
  if (entry.rectDirty || !entry.rect) {
    entry.rect = entry.element.getBoundingClientRect();
    entry.rectDirty = false;
  }
  return entry.rect;
}

export function tooltipShown(): PoleModuleId {
  return shown;
}

function distToRect(rect: TooltipRect, pt: { x: number; y: number }): number {
  const dx = Math.max(rect.left - pt.x, 0, pt.x - rect.right);
  const dy = Math.max(rect.top - pt.y, 0, pt.y - rect.bottom);
  return Math.hypot(dx, dy);
}

function startRelease(pt: { x: number; y: number }, rect: TooltipRect | null, nowMs: number): ReleaseGuard {
  const d = rect ? distToRect(rect, pt) : 0;
  return { at: pt, time: nowMs, began: nowMs, from: d, coasting: true, nearest: d, wandered: 0 };
}

function followRelease(
  g: ReleaseGuard,
  pt: { x: number; y: number },
  rect: TooltipRect,
  nowMs: number
): ReleaseGuard | null {
  const step = Math.hypot(pt.x - g.at.x, pt.y - g.at.y);
  const d = distToRect(rect, pt);
  const next: ReleaseGuard = { ...g, at: pt, time: nowMs };
  if (g.coasting) {
    if (d > g.from + 200) return null;
    const speed = (step / Math.max(nowMs - g.time, 1)) * 1000;
    next.nearest = d;
    next.coasting = nowMs - g.began < 400 && speed > 200;
    return next;
  }
  if (d < g.nearest - 3) {
    next.nearest = d;
    next.wandered = 0;
    return next;
  }
  next.wandered = g.wandered + step;
  return d > g.nearest + 56 || next.wandered > 110 ? null : next;
}

export function getOnTooltip(): boolean {
  return onTooltip || grabbed || releaseGuard !== null;
}

export function tooltipGrabbed(): boolean {
  return grabbed;
}

export function tooltipReleaseActive(): boolean {
  return releaseGuard !== null;
}

export function clearTooltipRelease() {
  if (!releaseGuard) return;
  releaseGuard = null;
  onTooltipListeners.forEach((fn) => fn());
}

export function followTooltipRelease(pt: { x: number; y: number }): boolean {
  if (!releaseGuard) return false;
  const rect = getVisibleTooltipRect();
  if (!rect) return false;
  const next = followRelease(releaseGuard, pt, rect, performance.now());
  if (!next) return false;
  releaseGuard = next;
  return true;
}

export function grabTooltip(active: boolean, pt?: { x: number; y: number }) {
  if (active === grabbed && (active || !pt)) return;
  grabbed = active;
  if (active) {
    releaseGuard = null;
  } else if (!onTooltip && pt) {
    releaseGuard = startRelease(pt, getVisibleTooltipRect(), performance.now());
  } else {
    releaseGuard = null;
    if (pt) lastReleaseAt = performance.now();
    if (!onTooltip) leaveTooltip();
  }
  onTooltipListeners.forEach((fn) => fn());
}

export function throwFromTooltip(pt: { x: number; y: number }) {
  if (releaseGuard || grabbed || !onTooltip || performance.now() - lastReleaseAt > 600) return;
  releaseGuard = startRelease(pt, getVisibleTooltipRect(), performance.now());
}

export function tooltipPointer(): { x: number; y: number } | null {
  return pointerPos;
}

export function tooltipAnchors(): ProjectedAnchors {
  return anchors;
}

export function getWorkRect(): TooltipRect | null {
  return workRect;
}

export function getWorkPressing(): boolean {
  return workPressing;
}

export function pointTooltip(mod: PoleModuleId) {
  if (releaseGuard !== null) {
    releaseGuard = null;
    onTooltipListeners.forEach((fn) => fn());
  }
  if (shown === mod) return;
  shown = mod;
  shownListeners.forEach((fn) => fn());
}

export function leaveTooltip() {
  if (onTooltip || grabbed || releaseGuard !== null) return;
  hideTooltip();
}

export function hideTooltip() {
  if (shown === null || grabbed) return;
  const hadRelease = releaseGuard !== null;
  releaseGuard = null;
  lastReleaseAt = -Infinity;
  shown = null;
  shownListeners.forEach((fn) => fn());
  if (hadRelease) onTooltipListeners.forEach((fn) => fn());
}

export function pointerOnTooltip(active: boolean) {
  const cleared = active && releaseGuard !== null;
  if (onTooltip === active && !cleared) return;
  onTooltip = active;
  if (cleared) releaseGuard = null;
  onTooltipListeners.forEach((fn) => fn());
}

export function moveTooltipPointer(x: number, y: number) {
  pointerPos = { x, y };
  pointerListeners.forEach((fn) => fn(pointerPos!));
}

export function updateTooltipAnchors(next: ProjectedAnchors) {
  anchors = next;
  markAllRectsDirty();
  anchorListeners.forEach((fn) => fn(next));
}

export function setWorkSignRect(rect: TooltipRect | null) {
  workRect = rect;
  workRectListeners.forEach((fn) => fn(rect));
}

export function setWorkPressingStore(pressing: boolean) {
  if (workPressing === pressing) return;
  workPressing = pressing;
  workPressingListeners.forEach((fn) => fn());
}

export function subscribeShownTooltip(fn: () => void) {
  shownListeners.add(fn);
  return () => {
    shownListeners.delete(fn);
  };
}

export function subscribeOnTooltip(fn: () => void) {
  onTooltipListeners.add(fn);
  return () => {
    onTooltipListeners.delete(fn);
  };
}

export function onTooltipPointer(fn: (pt: { x: number; y: number }) => void) {
  pointerListeners.add(fn);
  return () => {
    pointerListeners.delete(fn);
  };
}

export function onTooltipAnchors(fn: (a: ProjectedAnchors) => void) {
  anchorListeners.add(fn);
  return () => {
    anchorListeners.delete(fn);
  };
}

export function onWorkSignRect(fn: (r: TooltipRect | null) => void) {
  workRectListeners.add(fn);
  return () => {
    workRectListeners.delete(fn);
  };
}

export function subscribeWorkPressing(fn: () => void) {
  workPressingListeners.add(fn);
  return () => {
    workPressingListeners.delete(fn);
  };
}

export function useShownTooltip(): PoleModuleId {
  return useSyncExternalStore(subscribeShownTooltip, tooltipShown, () => null);
}

export function useWorkPressing(): boolean {
  return useSyncExternalStore(subscribeWorkPressing, getWorkPressing, () => false);
}
