import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DisplayP3ColorSpace } from '../../lib/displayP3';
import { SignMetricsBridge, SignScreenQuad } from '../street-sign/StreetSignCanvas';

interface Briefcase3DProps {
  open: boolean;
  prewarm: boolean;
  entriesCount: number;
  signMetricsRef: React.MutableRefObject<SignMetricsBridge>;
  scrollTopRef: React.MutableRefObject<number>;
  hovered: boolean;
  onHoverChange: (v: boolean) => void;
  onClick: () => void;
}

/**
 * 1:1 Verbatim High-FPS Port of teki.gg's `69038` + `4327` Briefcase3D:
 * - Zero click-frame stall: pre-builds the 4 `69038` geometries across 4 idle frames (`yieldTask`),
 *   pre-compiles shaders via `compileAsync`, and SLEEPS at 0 RAF / 0% CPU while closed!
 * - Compact moving tile viewport (`4327` `V(e,t,n)` + `p`): renders into a tiny ~360×360px tile
 *   translated by GPU `translate3d(u, c, 0)` with `gl.setViewport(-u, c + tileH - fullH, fullW, fullH)`
 *   instead of a full-viewport 2880×1800 MSAA framebuffer (~11× less GPU fillrate per frame!).
 * - Exact `69038` geometry (4 curved corner patches, 10-seg beveled body, 6-seg U-arch handle, side-loop straps),
 *   exact `4327` `A()` + `roomForBag` sizing/centering, and exact spherical projected hit-test!
 */

const BAG_STYLE = {
  colors: { body: '#e1e1e3', handle: '#e1e1e3', straps: '#c1c1c1', patches: '#c1c1c1' },
  body: { width: 337, height: 248, radius: 54, depth: 91, roundness: 12 },
  handle: { width: 165, rise: 68, thickness: 30, depth: 36, radius: 51, roundness: 20 },
  straps: { show: true, spread: 67, width: 34, raised: 0 },
  patches: { show: true, inset: 15, size: 51, raised: 0.5 },
  motion: { size: 0.64, spin: 22, turn: 180, turnTime: 0.7, flight: 1.3, back: 0.64, pitch: -9.8, lean: 2.4 },
};

const WORK_SPLIT_SHARE = 0.72;
const BAG_TILT = THREE.MathUtils.degToRad(25.318);
const REST_ROT_Z_START = -BAG_TILT;
const SIGN_YAW = THREE.MathUtils.degToRad(-27);
const BAG_HEIGHT_RATIO = 0.4 / 0.58;
const RIGHT_CENTER_X = (WORK_SPLIT_SHARE + 1) / 2; // 0.86
const HALF_PI = Math.PI / 2;

const yieldFrame = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));

interface BagGeos {
  body: THREE.BufferGeometry;
  handle: THREE.BufferGeometry;
  straps: THREE.BufferGeometry;
  patches: THREE.BufferGeometry;
}

function createBagBuilders() {
  const { body: eb, handle: eh, straps: es, patches: ep } = BAG_STYLE;

  const bodyHalf = Math.max(eb.width / 2, 4);
  const bodyHeight = Math.max(eb.height, 8);
  const bodyRadius = Math.min(Math.max(eb.radius, 1), bodyHalf - 1, bodyHeight / 2 - 1);
  const bodyDepth = Math.max(eb.depth, 2);
  const bodyFillet = Math.min(Math.max(eb.roundness, 0.5), bodyRadius - 0.5, bodyDepth / 2 - 0.5);

  const grip = {
    half: Math.min(Math.max(eh.width / 2, 6), bodyHalf),
    thick: 0,
    rise: 0,
    radius: 0,
    depth: Math.max(eh.depth, 2),
    fillet: 0,
    sunk: Math.min(12, bodyHeight / 2),
  };
  grip.thick = Math.min(Math.max(eh.thickness, 3), grip.half - 2);
  grip.rise = Math.max(eh.rise, grip.thick + 2);
  grip.radius = Math.min(Math.max(eh.radius, 1), grip.half, grip.rise);
  grip.fillet = Math.min(Math.max(eh.roundness, 0.5), grip.thick / 2 - 1, grip.depth / 2 - 0.5);

  const strapHalf = Math.max(es.width / 2, 1);
  const strap = {
    half: strapHalf,
    centre: Math.min(Math.max(es.spread, strapHalf), Math.max(bodyHalf - strapHalf, strapHalf)),
    proud: Math.max(es.raised, 0.2),
  };

  const patch = {
    near: Math.max(ep.inset, 0),
    far: Math.max(ep.inset, 0) + Math.max(ep.size, 4),
    proud: Math.max(ep.raised, 0.2),
  };

  const totalH = bodyHeight + grip.rise;
  const pt = (x: number, y: number): [number, number] => [x / totalH, y / totalH - 0.5];

  const roundedRectShape = (x0: number, y0: number, x1: number, y1: number, rad: number) => {
    const l = Math.max(Math.min(rad, (x1 - x0) / 2, (y1 - y0) / 2), 0.01);
    const sh = new THREE.Shape();
    sh.moveTo(...pt(x0 + l, y0));
    sh.lineTo(...pt(x1 - l, y0));
    sh.absarc(...pt(x1 - l, y0 + l), l / totalH, -HALF_PI, 0, false);
    sh.lineTo(...pt(x1, y1 - l));
    sh.absarc(...pt(x1 - l, y1 - l), l / totalH, 0, HALF_PI, false);
    sh.lineTo(...pt(x0 + l, y1));
    sh.absarc(...pt(x0 + l, y1 - l), l / totalH, HALF_PI, Math.PI, false);
    sh.lineTo(...pt(x0, y0 + l));
    sh.absarc(...pt(x0 + l, y0 + l), l / totalH, Math.PI, 3 * HALF_PI, false);
    return sh;
  };

  const extrudeCentered = (shape: THREE.Shape | THREE.Shape[], depth: number, bevel: number, bevelSegments: number) => {
    const innerDepth = Math.max(depth - 2 * bevel, 0.01);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: innerDepth / totalH,
      bevelEnabled: true,
      bevelThickness: bevel / totalH,
      bevelSize: bevel / totalH,
      bevelSegments,
      curveSegments: 14,
    });
    geo.translate(0, 0, -(innerDepth / totalH) / 2);
    geo.deleteAttribute('normal');
    geo.deleteAttribute('uv');
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  };

  const cornerPatchShape = (sx: number, sy: number, inset: number) => {
    const mapPt = (dx: number, dy: number) => pt(sx * (bodyHalf - dx), sy > 0 ? bodyHeight - dy : dy);
    const near = patch.near + inset;
    const far = patch.far - inset;
    const sh = new THREE.Shape();
    sh.moveTo(...mapPt(far, near));
    sh.quadraticCurveTo(...mapPt(near + 3, near + 3), ...mapPt(near, far));
    sh.quadraticCurveTo(...mapPt(far + 2, far + 2), ...mapPt(far, near));
    return sh;
  };

  const makeStrapGeo = (xCentre: number) => {
    const bevel = Math.min(1.6, strap.half - 0.5, strap.proud);
    const halfDepth = bodyDepth / 2 + strap.proud;
    const geo = extrudeCentered(
      roundedRectShape(
        -halfDepth + bevel,
        -strap.proud + bevel,
        halfDepth - bevel,
        bodyHeight + strap.proud - bevel,
        bodyFillet + strap.proud - bevel
      ),
      2 * strap.half,
      bevel,
      2
    );
    geo.rotateY(HALF_PI);
    geo.translate(xCentre / totalH, 0, 0);
    return geo;
  };

  const patchBevel = Math.min(1.6, patch.proud, (patch.far - patch.near) / 4);

  return {
    body: () =>
      extrudeCentered(
        roundedRectShape(
          -bodyHalf + bodyFillet,
          bodyFillet,
          bodyHalf - bodyFillet,
          bodyHeight - bodyFillet,
          bodyRadius - bodyFillet
        ),
        bodyDepth,
        bodyFillet,
        10
      ),
    handle: () => {
      const hBot = bodyHeight - grip.sunk;
      const hTop = bodyHeight + grip.rise;
      const outer = {
        half: grip.half - grip.fillet,
        top: hTop - grip.fillet,
        radius: Math.max(grip.radius - grip.fillet, 0.5),
      };
      const innerHalf = grip.half - grip.thick + grip.fillet;
      const innerTop = hTop - grip.thick + grip.fillet;
      const inner = {
        half: innerHalf,
        top: innerTop,
        radius: Math.min(Math.max(grip.radius - grip.thick + grip.fillet, 0.5), innerHalf - 0.01, innerTop - hBot - 0.01),
      };
      const sh = new THREE.Shape();
      sh.moveTo(...pt(inner.half, hBot));
      sh.lineTo(...pt(outer.half, hBot));
      sh.lineTo(...pt(outer.half, outer.top - outer.radius));
      sh.absarc(...pt(outer.half - outer.radius, outer.top - outer.radius), outer.radius / totalH, 0, HALF_PI, false);
      sh.lineTo(...pt(-outer.half + outer.radius, outer.top));
      sh.absarc(...pt(-outer.half + outer.radius, outer.top - outer.radius), outer.radius / totalH, HALF_PI, Math.PI, false);
      sh.lineTo(...pt(-outer.half, hBot));
      sh.lineTo(...pt(-inner.half, hBot));
      sh.lineTo(...pt(-inner.half, inner.top - inner.radius));
      sh.absarc(...pt(-inner.half + inner.radius, inner.top - inner.radius), inner.radius / totalH, Math.PI, HALF_PI, true);
      sh.lineTo(...pt(inner.half - inner.radius, inner.top));
      sh.absarc(...pt(inner.half - inner.radius, inner.top - inner.radius), inner.radius / totalH, HALF_PI, 0, true);
      sh.closePath();
      return extrudeCentered(sh, grip.depth, grip.fillet, 6);
    },
    straps: () => {
      const parts = [makeStrapGeo(-strap.centre), makeStrapGeo(strap.centre)];
      const merged = mergeGeometries(parts)!;
      parts.forEach((g) => g.dispose());
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      return merged;
    },
    patches: () =>
      extrudeCentered(
        [
          cornerPatchShape(1, 1, patchBevel),
          cornerPatchShape(-1, 1, patchBevel),
          cornerPatchShape(1, -1, patchBevel),
          cornerPatchShape(-1, -1, patchBevel),
        ],
        bodyDepth + 2 * patch.proud,
        patchBevel,
        2
      ),
  };
}

let cachedGeosPromise: Promise<BagGeos> | null = null;
let cachedGeosSync: BagGeos | null = null;

function prepareBagGeometriesAsync(): Promise<BagGeos> {
  if (cachedGeosSync) return Promise.resolve(cachedGeosSync);
  if (cachedGeosPromise) return cachedGeosPromise;
  cachedGeosPromise = (async () => {
    const b = createBagBuilders();
    const body = b.body();
    await yieldFrame();
    const handle = b.handle();
    await yieldFrame();
    const straps = b.straps();
    await yieldFrame();
    const patches = b.patches();
    cachedGeosSync = { body, handle, straps, patches };
    return cachedGeosSync;
  })();
  return cachedGeosPromise;
}

function bagRadiusNormalized() {
  const { body: e, handle: t, straps: a, patches: r } = BAG_STYLE;
  const n = 2 * Math.max(a.show ? a.raised : 0, r.show ? r.raised : 0, 0.2);
  const i = Math.max(e.height + t.rise, 1);
  return Math.hypot(Math.max(e.width, t.width) + n, i + n, Math.max(e.depth, t.depth) + n) / 2 / i;
}

function bagColor(hex: string) {
  return new THREE.Color().setStyle(hex, THREE.SRGBColorSpace);
}

function createFlatBagMat(hex: string) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: bagColor(hex) } },
    vertexShader: /* glsl */ `
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

function roomForBag(rightWidth: number, vh: number, entriesCount: number) {
  if (vh < 680 || rightWidth < 250) return vh;
  return vh - 86 - entriesCount * 32;
}

function frustumAtZ0(fullW: number, fullH: number) {
  const h = 10 * Math.tan(THREE.MathUtils.degToRad(15));
  return { w: (fullW / Math.max(fullH, 1)) * h, h };
}

function computeBagTarget(fullW: number, fullH: number, entriesCount: number) {
  const { w, h } = frustumAtZ0(fullW, fullH);
  const room = roomForBag((1 - WORK_SPLIT_SHARE) * fullW, fullH, entriesCount);
  return {
    x: (RIGHT_CENTER_X - 0.5) * w,
    y: (0.5 - room / 2 / fullH) * h,
    scale: Math.min(
      Math.min(h * BAG_HEIGHT_RATIO, (1 - WORK_SPLIT_SHARE) * w) * BAG_STYLE.motion.size,
      ((0.54 * room) / fullH) * h
    ),
  };
}

function smoothstep(x: number, edge0: number, edge1: number) {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(edge1 - edge0, 1e-5)));
  return t * t * (3 - 2 * t);
}

function inOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export const Briefcase3D: React.FC<Briefcase3DProps> = (props) => {
  // Mount as soon as prewarm=true (after intro settles) OR open=true — NEVER unmounted on close (0ms re-open!)
  if (!props.prewarm && !props.open) return null;
  return <Briefcase3DRuntime {...props} />;
};

const Briefcase3DRuntime: React.FC<Briefcase3DProps> = ({
  open,
  entriesCount,
  signMetricsRef,
  scrollTopRef,
  onHoverChange,
  onClick,
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const tileRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const openRef = useRef(open);
  const entriesRef = useRef(entriesCount);
  entriesRef.current = entriesCount;
  const onHoverRef = useRef(onHoverChange);
  onHoverRef.current = onHoverChange;
  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;
  const wakeRef = useRef<() => void>(() => {});
  const resetStateRef = useRef<() => void>(() => {});

  const flightRef = useRef<{
    phase: 'hidden' | 'opening' | 'closing';
    startTime: number;
    fromQuad: SignScreenQuad | null;
    cur: {
      x: number;
      y: number;
      z: number;
      scaleXY: number;
      scaleZ: number;
      rotX: number;
      rotY: number;
      rotZ: number;
      colorT: number;
    };
    exitStart: {
      x: number;
      y: number;
      z: number;
      scaleXY: number;
      scaleZ: number;
      rotX: number;
      rotY: number;
      rotZ: number;
      colorT: number;
    } | null;
  }>({
    phase: open ? 'opening' : 'hidden',
    startTime: performance.now() * 0.001,
    fromQuad: open ? signMetricsRef.current.measureBag() : null,
    cur: { x: 0, y: 0, z: 0, scaleXY: 0.25, scaleZ: 0.05, rotX: 0, rotY: SIGN_YAW, rotZ: REST_ROT_Z_START, colorT: 0 },
    exitStart: null,
  });

  useEffect(() => {
    const prevOpen = openRef.current;
    openRef.current = open;
    const f = flightRef.current;
    const now = performance.now() * 0.001;

    if (open && (!prevOpen || f.phase !== 'opening')) {
      f.fromQuad = signMetricsRef.current.measureBag();
      signMetricsRef.current.setBagOut(true);
      resetStateRef.current();
      f.phase = 'opening';
      f.startTime = now;
      f.exitStart = null;
      if (wrapRef.current) wrapRef.current.style.visibility = 'visible';
      wakeRef.current();
    } else if (!open && prevOpen && f.phase !== 'hidden' && f.phase !== 'closing') {
      f.phase = 'closing';
      f.startTime = now;
      f.fromQuad = signMetricsRef.current.measureBag() ?? f.fromQuad;
      const snap = { ...f.cur };
      const halfTurns = Math.round((snap.rotY - SIGN_YAW) / Math.PI);
      snap.rotY -= halfTurns * Math.PI;
      if (halfTurns % 2 !== 0) snap.rotZ = -snap.rotZ;
      f.exitStart = snap;
      wakeRef.current();
    }
  }, [open, signMetricsRef]);

  useEffect(() => {
    const wrap = wrapRef.current;
    const tile = tileRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !tile || !canvas) return;

    let disposed = false;
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      depth: true,
      stencil: false,
      powerPreference: 'low-power',
    });
    renderer.outputColorSpace = DisplayP3ColorSpace;
    renderer.debug.checkShaderErrors = false;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 30);
    camera.position.set(0, 0, 5);

    const bodyMat = createFlatBagMat('#2e2e2e');
    const handleMat = createFlatBagMat('#2e2e2e');
    const strapsMat = createFlatBagMat('#2e2e2e');
    const patchesMat = createFlatBagMat('#2e2e2e');
    const group = new THREE.Group();
    scene.add(group);

    const boxSize = new THREE.Vector3(1.1, 1.0, 0.3);
    let meshesReady = false;

    // Measure right-half host + compute compact moving tile dimensions (`4327` verbatim!)
    let halfW = Math.max(1, window.innerWidth * 0.5);
    let fullH = Math.max(1, window.innerHeight);
    let tileW = Math.min(440, halfW);
    let tileH = Math.min(440, fullH);
    let tileStep = 1;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let lastTileX = NaN;
    let lastTileY = NaN;
    const bagRad = bagRadiusNormalized();

    const syncViewport = () => {
      const rect = wrap.getBoundingClientRect();
      halfW = Math.max(1, Math.round(rect.width || window.innerWidth * 0.5));
      fullH = Math.max(1, Math.round(rect.height || window.innerHeight));
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      const fullW = 2 * halfW;
      const target = computeBagTarget(fullW, fullH, entriesRef.current);
      const rad = bagRad * target.scale * 1.035;
      const zPlane = 4.82;
      const focal = fullH / 2 / Math.tan(THREE.MathUtils.degToRad(15));
      const spanFor = (coord: number) => {
        const ang = Math.atan2(Math.abs(coord), zPlane);
        const reach = Math.asin(Math.min(rad / Math.hypot(coord, zPlane), 0.9));
        return Math.ceil(2 * (focal * (Math.tan(ang + reach) - Math.tan(ang)) + 4));
      };
      const f = frustumAtZ0(fullW, fullH);
      const candW = spanFor(target.x);
      const candH = spanFor(Math.max(Math.abs(target.y), f.h / 4));
      tileW = Math.min(halfW, Math.max(200, candW));
      tileH = Math.min(fullH, Math.max(200, candH));
      tileStep = 1;

      tile.style.width = `${tileW}px`;
      tile.style.height = `${tileH}px`;
      renderer.setPixelRatio(dpr);
      renderer.setSize(tileW, tileH, false);

      // Verbatim `4327` `X`: right-half camera offset!
      camera.aspect = (2 * halfW) / fullH;
      camera.setViewOffset(2 * halfW, fullH, halfW, 0, halfW, fullH);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      lastTileX = NaN;
      lastTileY = NaN;
    };

    syncViewport();
    const ro = new ResizeObserver(syncViewport);
    ro.observe(wrap);
    window.addEventListener('resize', syncViewport, { passive: true });

    const startColor = bagColor('#2e2e2e');
    const bodyTarget = bagColor(BAG_STYLE.colors.body);
    const handleTarget = bagColor(BAG_STYLE.colors.handle);
    const strapTarget = bagColor(BAG_STYLE.colors.straps);
    const patchTarget = bagColor(BAG_STYLE.colors.patches);

    let lastColorT = -1;
    const applyColor = (t: number) => {
      if (t === lastColorT) return;
      lastColorT = t;
      (bodyMat.uniforms.uColor.value as THREE.Color).lerpColors(startColor, bodyTarget, t);
      (handleMat.uniforms.uColor.value as THREE.Color).lerpColors(startColor, handleTarget, t);
      (strapsMat.uniforms.uColor.value as THREE.Color).lerpColors(startColor, strapTarget, t);
      (patchesMat.uniforms.uColor.value as THREE.Color).lerpColors(startColor, patchTarget, t);
    };

    // Build geometries across 4 idle frames & pre-compile shaders BEFORE user ever clicks!
    prepareBagGeometriesAsync().then((geos) => {
      if (disposed) return;
      const unionBox = new THREE.Box3();
      if (geos.body.boundingBox) unionBox.union(geos.body.boundingBox);
      if (geos.handle.boundingBox) unionBox.union(geos.handle.boundingBox);
      if (geos.straps.boundingBox) unionBox.union(geos.straps.boundingBox);
      if (geos.patches.boundingBox) unionBox.union(geos.patches.boundingBox);
      unionBox.getSize(boxSize);

      group.add(new THREE.Mesh(geos.body, bodyMat));
      group.add(new THREE.Mesh(geos.handle, handleMat));
      group.add(new THREE.Mesh(geos.straps, strapsMat));
      group.add(new THREE.Mesh(geos.patches, patchesMat));
      meshesReady = true;

      const warmRender = () => {
        if (disposed) return;
        if (flightRef.current.phase === 'hidden') {
          // One tiny warm-up draw while hidden so first visible frame has 0 shader compile stall!
          renderer.render(scene, camera);
        } else {
          wakeRef.current();
        }
      };
      if (typeof renderer.compileAsync === 'function') {
        renderer.compileAsync(scene, camera).then(warmRender).catch(() => {});
      } else {
        renderer.compile(scene, camera);
        warmRender();
      }
    });

    // --- VERBATIM `4327` SPHERICAL HIT-TEST & POINTER VELOCITY INTERACTION ---
    const pointerVel = { x: 0, y: 0 };
    const prevPtr = { x: 0, y: 0 };
    let isHovered = false;
    let isPressed = false;
    let downInfo: { id: number; x: number; y: number } | null = null;
    const hitVecA = new THREE.Vector3();
    const hitVecB = new THREE.Vector3();
    const tileProj = new THREE.Vector3();

    const setHoveredState = (next: boolean) => {
      if (isHovered === next) return;
      isHovered = next;
      if (!next) pointerVel.y = 0;
      document.body.style.cursor = next ? 'pointer' : '';
      onHoverRef.current(next);
    };

    const hitTestBag = (clientX: number, clientY: number, target: EventTarget | null): boolean => {
      const f = flightRef.current;
      if (f.phase !== 'opening' || !openRef.current || window.innerWidth < 1024) return false;
      // Verbatim `4327`: wait until flight settles (`1.05s`) before enabling click-to-close!
      if (performance.now() * 0.001 - f.startTime < 1.05) return false;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const fracX = clientX / vw;
      const fracY = clientY / vh;
      if (fracX < WORK_SPLIT_SHARE || fracX > 1 || fracY < 0 || fracY > 1) return false;
      if (target instanceof Element && target.closest('a, button, input, textarea, [data-tooltip]')) return false;

      const radius = (Math.hypot(boxSize.x, boxSize.y) / 2) * 0.92 * group.scale.y;
      hitVecA.copy(group.position).project(camera);
      hitVecB.copy(group.position).setY(group.position.y + radius).project(camera);
      // Camera renders right half [halfW..2*halfW], so NDC x in [-1..1] maps to [halfW..2*halfW] on screen!
      const sx = halfW + ((hitVecA.x + 1) / 2) * halfW;
      const sy = ((1 - hitVecA.y) / 2) * fullH;
      const screenR = ((hitVecB.y - hitVecA.y) / 2) * fullH;
      return Math.hypot(clientX - sx, clientY - sy) <= Math.max(screenR, 26);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || !openRef.current) return;
      const hit = hitTestBag(e.clientX, e.clientY, e.target);
      if (hit && isHovered) {
        pointerVel.x += (e.clientX - prevPtr.x) * 0.0015;
        pointerVel.y = THREE.MathUtils.clamp(pointerVel.y + (e.clientY - prevPtr.y) * 0.0007, -0.08, 0.08);
      }
      prevPtr.x = e.clientX;
      prevPtr.y = e.clientY;
      setHoveredState(hit);
    };

    const onPointerLeave = () => setHoveredState(false);

    const onPointerDown = (e: PointerEvent) => {
      if (!openRef.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (isHovered || hitTestBag(e.clientX, e.clientY, e.target)) {
        downInfo = { id: e.pointerId, x: e.clientX, y: e.clientY };
        isPressed = true;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!downInfo || downInfo.id !== e.pointerId) return;
      const ok =
        Math.hypot(e.clientX - downInfo.x, e.clientY - downInfo.y) <= 16 || hitTestBag(e.clientX, e.clientY, e.target);
      downInfo = null;
      isPressed = false;
      if (ok) {
        setHoveredState(false);
        onClickRef.current();
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      if (downInfo?.id === e.pointerId) {
        downInfo = null;
        isPressed = false;
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerCancel, { passive: true });
    document.documentElement.addEventListener('pointerleave', onPointerLeave, { passive: true });

    let prev = performance.now() * 0.001;
    let smoothedScroll = scrollTopRef.current;
    let pressVal = 0;
    let leanX = 0;
    let leanY = 0;
    let raf = 0;

    // Reset all interactive motion state cleanly on every Work open (eliminates cross-session velocity leak!)
    resetStateRef.current = () => {
      pointerVel.x = 0;
      pointerVel.y = 0;
      leanX = 0;
      leanY = 0;
      pressVal = 0;
      smoothedScroll = 0;
      isPressed = false;
      downInfo = null;
      setHoveredState(false);
    };

    const projOrigin = new THREE.Vector3();
    const projRight = new THREE.Vector3();
    const projDown = new THREE.Vector3();

    const positionTileAndViewport = () => {
      tileProj.copy(group.position).project(camera);
      const clampStep = (centerPx: number, tSize: number, hostSize: number) =>
        Math.min(Math.max(Math.round((centerPx - tSize / 2) / tileStep), 0), Math.max(Math.ceil((hostSize - tSize) / tileStep), 0)) *
        tileStep;
      const u = clampStep(((tileProj.x + 1) / 2) * halfW, tileW, halfW);
      const c = clampStep(((1 - tileProj.y) / 2) * fullH, tileH, fullH);
      if (u !== lastTileX || c !== lastTileY) {
        lastTileX = u;
        lastTileY = c;
        tile.style.transform = `translate3d(${u}px, ${c}px, 0)`;
      }
      const fW = Math.floor(halfW * dpr) / dpr;
      const fH = Math.floor(fullH * dpr) / dpr;
      renderer.setViewport(-u, c + tileH - fH, fW, fH);
    };

    const loop = () => {
      raf = 0;
      if (disposed) return;

      const f = flightRef.current;
      if (f.phase === 'hidden') {
        wrap.style.visibility = 'hidden';
        wrap.style.opacity = '0';
        return;
      }

      const now = performance.now() * 0.001;
      const dt = Math.min(0.05, Math.max(0.001, now - prev));
      prev = now;

      if (window.innerWidth < 1024 || !meshesReady) {
        raf = requestAnimationFrame(loop);
        return;
      }

      const fullW = 2 * halfW;
      const { w: fW, h: fH } = frustumAtZ0(fullW, fullH);
      const { x: Wx, y: Wy, scale: restScale } = computeBagTarget(fullW, fullH, entriesRef.current);

      const srcQuad = f.phase === 'closing' ? signMetricsRef.current.measureBag() ?? f.fromQuad : f.fromQuad;
      const srcScreenX = srcQuad ? srcQuad.x : fullW * 0.74;
      const srcScreenY = srcQuad ? srcQuad.y : fullH * 0.52;
      const Tx = (srcScreenX / fullW - 0.5) * fW;
      const Ty = (0.5 - srcScreenY / fullH) * fH;
      const bagPxHeight = srcQuad ? Math.hypot(srcQuad.downX, srcQuad.downY) : 0.16 * fullH * (316 / 1932);
      const Tscale = Math.max(0.02, (bagPxHeight / fullH) * fH);
      const Tyaw = srcQuad
        ? -Math.acos(THREE.MathUtils.clamp(Math.hypot(srcQuad.acrossX, srcQuad.acrossY) / Math.max(bagPxHeight, 0.001), 0, 1))
        : SIGN_YAW;

      const elapsed = Math.max(0, now - f.startTime);

      if (f.phase === 'opening') {
        const { flight, spin, turn, turnTime, pitch, lean } = BAG_STYLE.motion;
        const c = Math.min(1, elapsed / flight);
        let px: number;
        let py: number;
        let pz: number;
        let ease: number;
        if (c >= 1) {
          ease = 1;
          px = Wx;
          py = Wy;
          pz = 0;
        } else {
          const inv = 1 - c;
          ease = 1 - inv * inv * inv;
          const arc = Math.sin(Math.PI * c) * (1 - c * c);
          px = THREE.MathUtils.lerp(Tx, Wx, ease);
          py = THREE.MathUtils.lerp(Ty, Wy, ease) + 0.055 * arc;
          pz = 0.18 * arc;
        }

        const hBounce =
          elapsed > 3 ? 1 : 1 - Math.exp(-5.4 * elapsed) * (Math.cos(4.8 * elapsed) + 0.68 * Math.sin(4.8 * elapsed));
        pressVal += ((isPressed ? 1 : 0) - pressVal) * (1 - Math.exp(-dt / 0.07));
        const scaleXY = Math.max(0.02, THREE.MathUtils.lerp(Tscale, restScale, hBounce)) * (1 - 0.07 * pressVal);

        let scaleZ: number;
        if (elapsed >= 0.72) scaleZ = scaleXY;
        else {
          const invZ = 1 - Math.min(1, elapsed / 0.72);
          scaleZ = scaleXY * THREE.MathUtils.lerp(0.05, 1, 1 - invZ * invZ * invZ);
        }

        const spinRad = THREE.MathUtils.degToRad(spin);
        const turnDelta = THREE.MathUtils.degToRad(turn) - Tyaw - spinRad * flight;
        const clampedTurnTime = THREE.MathUtils.clamp(turnTime, 0.05, flight);
        const scrollTarget = elapsed >= clampedTurnTime ? scrollTopRef.current : 0;
        smoothedScroll += (scrollTarget - smoothedScroll) * (1 - Math.exp(-dt / 0.16));

        leanX += (pointerVel.x - leanX) * (1 - Math.exp(-dt / 0.18));
        leanY += (pointerVel.y - leanY) * (1 - Math.exp(-dt / (pointerVel.y === 0 ? 0.6 : 0.18)));

        const rotY =
          THREE.MathUtils.degToRad(0.14 * smoothedScroll) +
          (elapsed >= clampedTurnTime
            ? Tyaw + spinRad * elapsed + turnDelta
            : Tyaw + spinRad * elapsed + turnDelta * (1 - Math.pow(1 - Math.pow(elapsed / clampedTurnTime, 1.2), 3))) +
          leanX * lean;
        const rotX = THREE.MathUtils.degToRad(pitch) * ease + leanY * lean;
        const rotZ = REST_ROT_Z_START * (1 - ease) + (-0.025 + 0.016 * Math.sin(0.75 * elapsed)) * ease;

        const colorT = elapsed >= 0.55 ? 1 : smoothstep(elapsed, 0.08, 0.55);
        applyColor(colorT);
        wrap.style.visibility = 'visible';
        wrap.style.opacity = (elapsed >= 0.04 ? 1 : smoothstep(elapsed, 0, 0.04)).toFixed(3);

        group.position.set(px, py, pz);
        group.scale.set(scaleXY, scaleXY, scaleZ);
        group.rotation.set(rotX, rotY, rotZ);
        f.cur = { x: px, y: py, z: pz, scaleXY, scaleZ, rotX, rotY, rotZ, colorT };
      } else {
        const D = f.exitStart ?? f.cur;
        const q = Math.min(1, elapsed / BAG_STYLE.motion.back);
        const J = inOutCubic(q);

        const px = THREE.MathUtils.lerp(D.x, Tx, J);
        const py = THREE.MathUtils.lerp(D.y, Ty, J) + 0.035 * Math.sin(Math.PI * q);
        const pz = THREE.MathUtils.lerp(D.z, 0, J);
        const scaleXY = THREE.MathUtils.lerp(D.scaleXY, Tscale, J);
        const scaleZ = THREE.MathUtils.lerp(D.scaleZ, 0.05 * Tscale, smoothstep(q, 0.2, 0.92));
        const rotX = THREE.MathUtils.lerp(D.rotX, 0, J);
        const rotY = THREE.MathUtils.lerp(D.rotY, Tyaw, J);
        const rotZ = THREE.MathUtils.lerp(D.rotZ, REST_ROT_Z_START, J);

        const colorT = D.colorT * (1 - smoothstep(q, 0.1, 0.68));
        applyColor(colorT);

        group.position.set(px, py, pz);
        group.scale.set(scaleXY, scaleXY, scaleZ);
        group.rotation.set(rotX, rotY, rotZ);
        f.cur = { x: px, y: py, z: pz, scaleXY, scaleZ, rotX, rotY, rotZ, colorT };

        const eo = smoothstep(q, 0.58, 0.84);
        // Verbatim `WORK_CLOSE_LANDS = 0.652s` (`2zpurycz1z2da.js`)
        const fadeOut = 1 - smoothstep(elapsed, 0.652, 0.79);
        wrap.style.opacity = Math.max(0, (1 - eo) * fadeOut).toFixed(3);

        if (eo > 0) {
          // Verbatim `4327`: project the FLYING 3D briefcase's live `matrixWorld` so the 2D flat briefcase
          // cross-fades locked 1:1 onto the flying 3D briefcase (ZERO double-bag ghost on the road sign!)
          group.updateMatrixWorld(true);
          camera.updateMatrixWorld();
          const toScreenPt = (v: THREE.Vector3) => {
            v.applyMatrix4(group.matrixWorld).project(camera);
            return {
              x: halfW + ((v.x + 1) * 0.5) * halfW,
              y: ((1 - v.y) * 0.5) * fullH,
            };
          };
          // Bag body center in normalized `group` units = (0, 0, 0), half-span = 0.5 (height = 316px in 1213×1547 walker space!)
          const scC = toScreenPt(projOrigin.set(0, 0, 0));
          const scR = toScreenPt(projRight.set(0.5, 0, 0));
          const scD = toScreenPt(projDown.set(0, -0.5, 0));
          // Walker briefcase SVG bounds: width=482, height=496 centered at ~(279.5, 989.7) -> normalize by 316px height
          const a = ((scR.x - scC.x) * 2) / 316;
          const b = ((scR.y - scC.y) * 2) / 316;
          const c = ((scD.x - scC.x) * 2) / 316;
          const d = ((scD.y - scC.y) * 2) / 316;
          const tx = scC.x - (a * 279.5 + c * 989.7);
          const ty = scC.y - (b * 279.5 + d * 989.7);
          signMetricsRef.current.layFlatBag?.({
            opacity: eo,
            transform: `matrix(${a.toFixed(5)}, ${b.toFixed(5)}, ${c.toFixed(5)}, ${d.toFixed(5)}, ${tx.toFixed(2)}, ${ty.toFixed(2)})`,
          });
        } else {
          signMetricsRef.current.layFlatBag?.(null);
        }

        if (q >= 1 || elapsed >= 0.652) {
          signMetricsRef.current.setBagOut(false);
        }
        if (q >= 1 && elapsed >= 0.79) {
          f.phase = 'hidden';
          wrap.style.visibility = 'hidden';
          wrap.style.opacity = '0';
          signMetricsRef.current.layFlatBag?.(null);
          signMetricsRef.current.setBagOut(false);
          setHoveredState(false);
          return; // SLEEP AT 0 RAF!
        }
      }

      positionTileAndViewport();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };

    wakeRef.current = () => {
      if (!raf && !disposed && flightRef.current.phase !== 'hidden') {
        prev = performance.now() * 0.001;
        raf = requestAnimationFrame(loop);
      }
    };

    if (flightRef.current.phase !== 'hidden') {
      wakeRef.current();
    }

    return () => {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      document.documentElement.removeEventListener('pointerleave', onPointerLeave);
      document.body.style.cursor = '';
      signMetricsRef.current.layFlatBag?.(null);
      signMetricsRef.current.setBagOut(false);
      bodyMat.dispose();
      handleMat.dispose();
      strapsMat.dispose();
      patchesMat.dispose();
      renderer.dispose();
    };
  }, [scrollTopRef, signMetricsRef]);

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      style={{ visibility: 'hidden', opacity: 0 }}
      className="pointer-events-none fixed inset-y-0 right-0 z-[5] hidden w-1/2 wide:block"
    >
      <div ref={tileRef} className="absolute left-0 top-0 will-change-transform">
        <canvas ref={canvasRef} className="block h-full w-full" />
      </div>
    </div>
  );
};
