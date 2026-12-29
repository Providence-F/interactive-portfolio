import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { PortfolioConfig } from '../../config/portfolio';
import { LiveWeatherState } from '../../hooks/useWeather';
import { DisplayP3ColorSpace, getP3Context2D } from '../../lib/displayP3';
import { soundEngine } from '../../lib/sound';
import {
  clearTooltipRelease,
  followTooltipRelease,
  getOnTooltip,
  getVisibleTooltipRect,
  hideTooltip,
  leaveTooltip,
  moveTooltipPointer,
  pointTooltip,
  setWorkPressingStore,
  setWorkSignRect,
  throwFromTooltip,
  tooltipGrabbed,
  tooltipReleaseActive,
  tooltipShown,
  updateTooltipAnchors,
} from '../../lib/tooltipStore';
import {
  addOutlinedMesh,
  createCelMaterial,
  createDesatBasicMaterial,
  createFlatOverlayMaterial,
  createIntroWireMaterial,
  createLedGlassMaterial,
  createOutlineMaterial,
  createSharedIntroWindowUniforms,
} from './celShaders';
import { IntroOverlay, IntroOverlayHandle, IntroSignKey, ScreenBox } from './IntroOverlay';
import { GpuLedLampBaker } from './lampRenderer';
import {
  createMascotRigState,
  drawLiveMascotMark,
  drawMinimalTemplateMascot,
  drawStaticMascotPlate,
  feedMascotPat,
  getMascotFaceFingerprint,
  stepMascotRig,
} from './mascotRig';
import {
  buildBlueprintWireGeometry,
  computeLensGlintNormal,
  createTrafficBaseFaceTex,
  createTrafficModuleFaceTex,
  cubicBezier,
  expApproach,
  makeCableSocketGeo,
  makeCapsuleArmGeo,
  makeConvexLensDome,
  makeRoundedCollarGeo,
  makeStatusBracketGeo,
  makeTaperedVisor,
} from './signGeometry';
import {
  createCasterAtlas,
  createWorkAheadPlateTex,
  drawClockMask,
  drawMusicMask,
  drawSocialsPlate,
  drawWeatherMask,
  loadAllSignSvgs,
  LoadedSignSvgs,
  SOCIALS_ANIM_DURATION,
} from './signArt';
import { GpuWorkHexDepthBaker } from './workHexBaker';
import { attachExact13740Stickers, AttachedSticker } from './stickerDecals';
import {
  attachSmoothOutlineOffset,
  buildConvexHull,
  buildMascotEdgeClips,
  extrudeExactSvgPlate,
  makeFrontZeroRoundedRectPair,
  MASCOT_PLATE_SVG_PATH,
  pointInConvexHull,
  Pt2,
  SOCIALS_PLATE_SVG_PATH,
  WORK_AHEAD_PLATE_SVG_PATH,
} from './svgExtrude';
import { CheckerCameraSignal } from '../InteractiveCheckerboard';

export type PoleModuleId =
  | null
  | 'mascot'
  | 'socials'
  | 'work'
  | 'traffic-clock'
  | 'traffic-music';

export interface ProjectedAnchors {
  socials: { x: number; y: number };
  trafficClock: { x: number; y: number };
  trafficMusic: { x: number; y: number };
}

export interface PopoverAnchorBridge {
  anchors: ProjectedAnchors;
  listeners: Set<(anchors: ProjectedAnchors) => void>;
}

export interface SignScreenQuad {
  x: number;
  y: number;
  acrossX: number;
  acrossY: number;
  downX: number;
  downY: number;
  width: number;
  height: number;
}

export interface FlatBagPose {
  opacity: number;
  transform: string;
}

export interface SignMetricsBridge {
  measureHexagon: () => SignScreenQuad | null;
  measureBag: () => SignScreenQuad | null;
  setBagOut: (hidden: boolean) => void;
  layFlatBag?: (pose: FlatBagPose | null) => void;
}

interface StreetSignCanvasProps {
  config: PortfolioConfig;
  introReady: boolean;
  introDone: boolean;
  onSwingStart: () => void;
  onIntroComplete: () => void;
  onClickModule: (mod: PoleModuleId) => void;
  weather: LiveWeatherState;
  musicPlaying: boolean;
  musicCardFocused: boolean;
  launchingWork: boolean;
  justReturnedFromWork: boolean;
  workOpen: boolean;
  checkerSignalRef: React.MutableRefObject<CheckerCameraSignal>;
  signMetricsRef: React.MutableRefObject<SignMetricsBridge>;
}

export const StreetSignCanvas: React.FC<StreetSignCanvasProps> = (props) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const introOverlayRef = useRef<IntroOverlayHandle>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dprVal = Math.min(window.devicePixelRatio || 1, 2);
    // Verbatim `3_ifbp_bopq9q.js`: default backbuffer has no MSAA/depth/stencil; all 3D renders into explicit 4x MSAA FBO!
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: true,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    });
    const maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy() || 8);
    renderer.setPixelRatio(dprVal);
    renderer.outputColorSpace = DisplayP3ColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.debug.checkShaderErrors = false;

    // Verbatim `3_ifbp_bopq9q.js` `tt({ samples: 4, pixels: "canvas" })` + `e_()`:
    // Renders Display-P3 encoded pixels directly into 4× MSAA RGBA8 FBO (`isXRRenderTarget = true` prevents
    // Three.js from running LinearDisplayP3->LinearSRGB), then copies 1:1 to canvas without double-gamma!
    const msaaTarget = new THREE.WebGLRenderTarget(1, 1, {
      samples: 4,
      stencilBuffer: true,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    msaaTarget.texture.colorSpace = DisplayP3ColorSpace;
    msaaTarget.texture.generateMipmaps = false;
    (msaaTarget.texture as unknown as { internalFormat: string }).internalFormat = 'RGBA8';
    (msaaTarget as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    msaaTarget.resolveDepthBuffer = false;
    msaaTarget.resolveStencilBuffer = false;

    const blitScene = new THREE.Scene();
    const blitCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const blitGeo = new THREE.BufferGeometry();
    blitGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    blitGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    const blitMat = new THREE.ShaderMaterial({
      uniforms: {
        uScene: { value: msaaTarget.texture },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uScene;
        varying vec2 vUv;
        void main() {
          gl_FragColor = texture2D(uScene, vUv);
        }
      `,
      blending: THREE.NoBlending,
      depthTest: false,
      depthWrite: false,
    });
    blitScene.add(new THREE.Mesh(blitGeo, blitMat));

    const scene = new THREE.Scene();

    // --- 1:1 VERBATIM `13740` TELEPHOTO CAMERA (`y: 1.27, distance: 10.8, fov: 25, pitch: 12.7°, roll: 4°, perspective: -0.99`) ---
    const BASE_DIST = 10.8;
    const BASE_FOV = 25;
    const PITCH_RAD = THREE.MathUtils.degToRad(12.7);
    const ROLL_RAD = THREE.MathUtils.degToRad(4.0);
    const PERSPECTIVE_FACTOR = -0.99;

    const hDist = BASE_DIST / Math.cos(PITCH_RAD);
    const fHalf = Math.tan(THREE.MathUtils.degToRad(BASE_FOV) / 2);
    const pHalf = Math.tan(THREE.MathUtils.degToRad(1) / 2);
    const mTan = fHalf * Math.pow(pHalf / fHalf, Math.abs(PERSPECTIVE_FACTOR));
    const focusDist = (hDist * fHalf) / mTan;
    const gOff = focusDist - hDist;
    const camDirY = Math.sin(PITCH_RAD);
    const camDirZ = -Math.cos(PITCH_RAD);

    const CAM_BASE_Y = 1.27; // Exact `13740` camera.y!
    const baseCamPos = new THREE.Vector3(0, CAM_BASE_Y - camDirY * gOff, BASE_DIST - camDirZ * gOff);
    const baseCamQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(PITCH_RAD, 0, ROLL_RAD, 'XYZ'));

    const baseNear = Math.max(0.05, focusDist - 25);
    const baseFar = focusDist + 25;
    const camera = new THREE.PerspectiveCamera(1.03, 1, baseNear, baseFar);
    camera.position.copy(baseCamPos);
    camera.quaternion.copy(baseCamQuat);

    // Exact `13740` scale constants
    const BASE_UPP = 0.0008 * 1.09; // 0.000872
    const SIGN_THICKNESS = 0.115;
    const POLE_R = 0.185;

    const introWindows = createSharedIntroWindowUniforms();
    const sharedWindTime = { value: 0 };
    const sharedWindStrength = { value: 0 }; // Sleeps 13s at 0, gusts 2s (`hP` verbatim!)

    // --- ZERO-LAG TEXTURE ARCHITECTURE (Display-P3 wide gamut matching `teki.gg`!) ---
    const makeCanvasTex = (w: number, h: number, p3Color = true, mipmaps = false) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = p3Color ? getP3Context2D(c) : c.getContext('2d')!;
      const tex = new THREE.CanvasTexture(c);
      if (p3Color) tex.colorSpace = DisplayP3ColorSpace;
      tex.generateMipmaps = mipmaps;
      tex.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = maxAniso;
      return { c, ctx, tex };
    };

    const gpuLampBaker = new GpuLedLampBaker(renderer);
    const gpuClockLamp = gpuLampBaker.createLamp(736, 736);   // Verbatim 736×736 native Bitcount grid -> 100% exact LED clock digits!
    const gpuWeatherLamp = gpuLampBaker.createLamp(256, 256); // Pure GPU 38×38 rounded-square LED + Gaussian glow (0 getImageData!)
    const gpuMusicLamp = gpuLampBaker.createLamp(380, 380);   // Crisp 10px/cell Bitcount marquee + equalizer bars on GPU!
    const gpuWorkHexBaker = new GpuWorkHexDepthBaker(renderer, maxAniso); // Pure GPU 60 FPS `applyDepth` for WORK AHEAD!

    const live = {
      mascotStatic: makeCanvasTex(1632, 1632, true, true),  // 1:1 native SVG resolution, drawn ONCE!
      mascotFace: makeCanvasTex(512, 548, true, false),     // 2.2× supersampled live vector Mascot (3× less PCIe upload!)
      socials: makeCanvasTex(2048, 611, true, true),        // Verbatim `k = 2048` cap at rest
      socialsAnim: makeCanvasTex(1024, 305, true, false),   // 4× lighter upload during active 1.56s sweep
    };

    // Exact `13740` sign sizes (`unitsPerPixel = BASE_UPP * item.size`)
    const U_MASCOT = BASE_UPP * 1.23; // 0.00107256 -> 1632 -> 1.7504
    const U_SOCIALS = BASE_UPP * 0.85; // 0.0007412 -> 2355.35×703 -> 1.7458×0.5211
    const U_WORK = BASE_UPP * 0.62; // 0.00054064 -> hex 1.2508×1.0445, plate 1.3305×0.2698
    const U_STATUS = BASE_UPP * 0.88; // 0.00076736 -> 941×2620 -> 0.7221×2.0105

    const mascotW = 1632 * U_MASCOT;
    const socialsW = 2355.35 * U_SOCIALS;
    const socialsH = 703 * U_SOCIALS;
    const workHexW = 2313.48 * U_WORK;
    const workHexH = 1932 * U_WORK;
    const workPlateW = 2461 * U_WORK;
    const workPlateH = 499 * U_WORK;
    const statusW = 941 * U_STATUS;
    const statusH = 2620 * U_STATUS;
    const statusCornerR = 173 * U_STATUS;

    // Exact arm collar elevations from `resolveSettings` (`mod_cel_settings.js`)
    const socialsArmY = 3.8 + socialsH * 0.5 + 0.21; // 4.2706
    const statusTopY = 3.13 + statusH * 0.5 + 0.17; // 4.3052
    const statusBotY = 3.13 - statusH * 0.5 - 0.17; // 1.9548
    const statusSpan = statusTopY - statusBotY; // 2.3505

    const casterAtlasData = createCasterAtlas();
    const casterMatrices = Array.from({ length: 5 }, () => new THREE.Matrix4());
    // Verbatim `hH`: `casterBounds.z = -SIGN_THICKNESS * 0.5` (-0.0575), `w` = atlas texels per world unit!
    const casterZ = -SIGN_THICKNESS * 0.5;
    const casterBounds = [
      new THREE.Vector4(mascotW, mascotW, casterZ, (casterAtlasData.rects[0].z * casterAtlasData.atlasSize) / mascotW),
      new THREE.Vector4(socialsW, socialsH, casterZ, (casterAtlasData.rects[1].z * casterAtlasData.atlasSize) / socialsW),
      new THREE.Vector4(workHexW, workHexH, casterZ, (casterAtlasData.rects[2].z * casterAtlasData.atlasSize) / workHexW),
      new THREE.Vector4(statusW, statusH, casterZ, (casterAtlasData.rects[3].z * casterAtlasData.atlasSize) / statusW),
      new THREE.Vector4(workPlateW, workPlateH, casterZ, (casterAtlasData.rects[4].z * casterAtlasData.atlasSize) / workPlateW),
    ];

    // Exact pole collar contact shadow rings (`armCollars`)
    const poleRings = [
      new THREE.Vector2(socialsArmY - 4.0, (3 * 0.03) * 0.5),
      new THREE.Vector2(statusTopY - 4.0, (3 * 0.04) * 0.5),
      new THREE.Vector2(statusBotY - 4.0, (3 * 0.04) * 0.5),
    ];

    // --- PER-GROUP DESAT-AWARE OPAQUE OUTLINES (`rj`, `depthWrite: true`, `#2.2` synced with spotlight focus!) ---
    const poleOutlineMat = createOutlineMaterial(0.008, '#bcbcbc', focusDist, undefined, introWindows, false);
    const poleOffsetOutlineMat = createOutlineMaterial(0.008, '#bcbcbc', focusDist, undefined, introWindows, true);
    const collarOutlineMat = createOutlineMaterial(0.008, '#bcbcbc', focusDist, 1, introWindows, true);
    const mascotOutlineMat = createOutlineMaterial(0.008, '#bcbcbc', focusDist, undefined, introWindows, true);
    const socialsOutlineMat = createOutlineMaterial(0.008, '#bcbcbc', focusDist, undefined, introWindows, true);
    const workOutlineMat = createOutlineMaterial(0.008, '#bcbcbc', focusDist, undefined, introWindows, true);
    const trafficOutlineMat = createOutlineMaterial(0.008, '#bcbcbc', focusDist, undefined, introWindows, false);
    const trafficOffsetOutlineMat = createOutlineMaterial(0.008, '#bcbcbc', focusDist, undefined, introWindows, true);
    const cableOutlineMat = createOutlineMaterial(0.008 * 0.7, '#4f2a8a', focusDist, undefined, introWindows, false);
    const allOutlineMats = [
      poleOutlineMat,
      poleOffsetOutlineMat,
      collarOutlineMat,
      mascotOutlineMat,
      socialsOutlineMat,
      workOutlineMat,
      trafficOutlineMat,
      trafficOffsetOutlineMat,
      cableOutlineMat,
    ];

    const poleMat = createCelMaterial({
      color: '#ffffff',
      casterCount: 5,
      casterAtlas: casterAtlasData.texture,
      casterMatrices,
      casterBounds,
      casterRects: casterAtlasData.rects,
      rings: poleRings,
      stencilMark: 1,
      introWindows,
    });

    const armMat = createCelMaterial({ color: '#ffffff', introWindows });
    const whiteEdgeMat = createCelMaterial({ color: '#ffffff', introWindows });
    const mascotMat = createCelMaterial({ map: live.mascotStatic.tex, flatFace: true, introWindows });
    const mascotFaceOverlayMat = createFlatOverlayMaterial(live.mascotFace.tex, introWindows);
    // Verbatim `3_ifbp_bopq9q.js`: ONLY `poleMat` receives sign shadows; sign faces do NOT cast onto each other!
    const socialsMat = createCelMaterial({
      map: live.socials.tex,
      flatFace: true,
      introWindows,
    });
    const workHexMat = createCelMaterial({
      map: gpuWorkHexBaker.texture,
      flatFace: true,
      introWindows,
    });
    const workPlateMat = createCelMaterial({
      map: createWorkAheadPlateTex(maxAniso),
      flatFace: true,
      introWindows,
    });
    const trafficBaseFaceMat = createCelMaterial({
      map: createTrafficBaseFaceTex(maxAniso),
      flatFace: true,
      introWindows,
    });
    const trafficShellMat = createCelMaterial({ color: '#ffffff', introWindows });
    const trafficModuleFaceMat = createCelMaterial({
      map: createTrafficModuleFaceTex(maxAniso),
      flatFace: true,
      introWindows,
    });
    const cableMat = createCelMaterial({
      color: '#ffffff',
      tones: ['#4f2a8a', '#904cfb', '#904cfb', '#904cfb'],
      introWindows,
    });
    const screwHeadMat = createCelMaterial({ color: '#ffffff', introWindows });
    const screwSlotMat = createDesatBasicMaterial('#bcbcbc', introWindows);

    const lampRadius = 368 * U_STATUS; // 0.2824
    const lensRadius = lampRadius;     // Exact verbatim `13740` full lamp radius!
    const lensGlintNormal = computeLensGlintNormal(lensRadius, 0.57, 0.44, 0.5);
    const clockLensMat = createLedGlassMaterial(gpuClockLamp.texture, lensRadius, lensGlintNormal, introWindows);
    const weatherLensMat = createLedGlassMaterial(gpuWeatherLamp.texture, lensRadius, lensGlintNormal, introWindows);
    const musicLensMat = createLedGlassMaterial(gpuMusicLamp.texture, lensRadius, lensGlintNormal, introWindows);

    const wireMat = createIntroWireMaterial(introWindows, '#0d99ff');
    const depthOccluderMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    });
    const wireMeshes: THREE.LineSegments[] = [];
    const depthOccluders: THREE.Mesh[] = [];
    const addWire = (
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      pos?: [number, number, number],
      spacingDeg = 20,
      rot?: [number, number, number]
    ) => {
      const seg = new THREE.LineSegments(buildBlueprintWireGeometry(geo, spacingDeg), wireMat);
      if (pos) seg.position.set(...pos);
      if (rot) seg.rotation.set(...rot);
      parent.add(seg);
      wireMeshes.push(seg);

      const occ = new THREE.Mesh(geo, depthOccluderMat);
      if (pos) occ.position.set(...pos);
      if (rot) occ.rotation.set(...rot);
      parent.add(occ);
      depthOccluders.push(occ);
      return seg;
    };

    // --- BUILD EXACT `13740` POLE RIG ---
    const root = new THREE.Group();
    scene.add(root);

    const poleGeo = new THREE.CylinderGeometry(POLE_R, POLE_R, 16, 48, 1, true);
    // Verbatim `r_` in `3_ifbp_bopq9q.js`: pole writes stencilMark=1 at renderOrder = -1 BEFORE collars!
    const { mesh: poleMesh } = addOutlinedMesh(root, poleGeo, poleMat, poleOutlineMat, [0, 4.0, 0], undefined, undefined, -1);
    const poleWireGeo = new THREE.CylinderGeometry(POLE_R + 0.002, POLE_R + 0.002, 16, 16, 1, true);
    addWire(root, poleWireGeo, [0, 4.0, 0], 18);

    // 1. MASCOT (`x: -0.01, y: 5.38, yaw: -14°, size: 1.23`, front at z = POLE_R + SIGN_THICKNESS = 0.30)
    const mascotPivot = new THREE.Group();
    mascotPivot.position.set(0, 5.38, 0);
    root.add(mascotPivot);

    const mascotGroup = new THREE.Group();
    mascotGroup.position.set(-0.01, 0, POLE_R + SIGN_THICKNESS);
    mascotGroup.rotation.y = THREE.MathUtils.degToRad(-14);
    mascotPivot.add(mascotGroup);

    const mascotExtruded = extrudeExactSvgPlate(MASCOT_PLATE_SVG_PATH, 1632, 1632, U_MASCOT, SIGN_THICKNESS);
    const { mesh: mascotMesh } = addOutlinedMesh(
      mascotGroup,
      mascotExtruded.geometry,
      [mascotMat, whiteEdgeMat],
      mascotOutlineMat,
      undefined,
      undefined,
      mascotExtruded.hull
    );
    mascotMesh.userData.moduleId = 'mascot';
    addWire(mascotGroup, mascotExtruded.geometry, undefined, 20);

    // Exact `ib` 3D White Edge Mounting Clips on Mascot's 3 straight sides (front arm already at z = +16*U, zero extra -0.5 offset!)
    const mascotClipsGeo = buildMascotEdgeClips(1632, 1632, U_MASCOT, SIGN_THICKNESS);
    addOutlinedMesh(mascotGroup, mascotClipsGeo, whiteEdgeMat, mascotOutlineMat);
    addWire(mascotGroup, mascotClipsGeo, undefined, 20);

    // Live animated vector Mascot + carved inset relief (`box = { x: 409, y: 486, w: 831, h: 889 }`, padded 10% for swaying hair & stars!)
    const faceBoxW = (831 / 0.8) * U_MASCOT;
    const faceBoxH = (889 / 0.8) * U_MASCOT;
    const faceBoxCx = (409 + 831 * 0.5 - 1632 * 0.5) * U_MASCOT;
    const faceBoxCy = (1632 * 0.5 - (486 + 889 * 0.5)) * U_MASCOT;
    const mascotFaceMesh = new THREE.Mesh(new THREE.PlaneGeometry(faceBoxW, faceBoxH), mascotFaceOverlayMat);
    mascotFaceMesh.position.set(faceBoxCx, faceBoxCy, 0.002);
    mascotGroup.add(mascotFaceMesh);

    // 2. SOCIALS (`x: -1.64, y: 3.80, yaw: +29°, size: 0.85`, exact `r0` top arm + collars + 2 hangers!)
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(0, socialsArmY, 0);
    leftArmPivot.rotation.y = THREE.MathUtils.degToRad(29);
    root.add(leftArmPivot);

    // Verbatim `rH` 48-seg rounded-fillet collar + `r$` `CapsuleGeometry` arm & hangers!
    const socCollarGeo = attachSmoothOutlineOffset(makeRoundedCollarGeo(POLE_R + 0.03, 0.09, 0.43));
    addOutlinedMesh(leftArmPivot, socCollarGeo, armMat, collarOutlineMat);
    addWire(leftArmPivot, new THREE.CylinderGeometry(POLE_R + 0.032, POLE_R + 0.032, 0.09, 16), undefined, 18);

    const socArmLen = 1.64 + socialsW * 0.5; // 2.5129
    const socArmGeo = attachSmoothOutlineOffset(makeCapsuleArmGeo(0.03, socArmLen));
    addOutlinedMesh(leftArmPivot, socArmGeo, armMat, poleOffsetOutlineMat, [-socArmLen * 0.5, 0, 0], [0, 0, Math.PI * 0.5]);
    addWire(leftArmPivot, socArmGeo, [-socArmLen * 0.5, 0, 0], 20, [0, 0, Math.PI * 0.5]);

    const hangerSpread = socialsW * (0.5 - 0.21); // 0.506
    const hCollarGeo = attachSmoothOutlineOffset(makeRoundedCollarGeo(0.045, 0.072, 0.43));
    const hRodGeo = attachSmoothOutlineOffset(makeCapsuleArmGeo(0.018, 0.21));
    for (const hx of [-1.64 - hangerSpread, -1.64 + hangerSpread]) {
      addOutlinedMesh(leftArmPivot, hCollarGeo, armMat, poleOffsetOutlineMat, [hx, 0, 0], [0, 0, Math.PI * 0.5]);
      addWire(leftArmPivot, hCollarGeo, [hx, 0, 0], 20, [0, 0, Math.PI * 0.5]);
      addOutlinedMesh(leftArmPivot, hRodGeo, armMat, poleOffsetOutlineMat, [hx, -0.105, 0]);
      addWire(leftArmPivot, hRodGeo, [hx, -0.105, 0], 20);
    }

    const socialsHinge = new THREE.Group();
    socialsHinge.position.set(-1.64, 0, SIGN_THICKNESS * 0.5);
    leftArmPivot.add(socialsHinge);

    const socialsGroup = new THREE.Group();
    // Exact `1hgx7fe7_wcp5.js` plate x-offset inside `2416.5`: `(61.15 / 2) * U_SOCIALS = +30.575 * U_SOCIALS`!
    socialsGroup.position.set(30.575 * U_SOCIALS, -(socialsH * 0.5 + 0.21), 0);
    socialsHinge.add(socialsGroup);

    const socialsExtruded = extrudeExactSvgPlate(SOCIALS_PLATE_SVG_PATH, 2355.35, 703, U_SOCIALS, SIGN_THICKNESS);
    const { mesh: socialsMesh } = addOutlinedMesh(
      socialsGroup,
      socialsExtruded.geometry,
      [socialsMat, whiteEdgeMat],
      socialsOutlineMat,
      undefined,
      undefined,
      socialsExtruded.hull
    );
    socialsMesh.userData.moduleId = 'socials';
    addWire(socialsGroup, socialsExtruded.geometry, undefined, 20);

    // 3. WORK AHEAD (`x: -0.05, y: 3.34, yaw: -27°, size: 0.62`, exact hex `1.2508×1.0445` + bottom plate `1.3305×0.2698`)
    const workAnchor = new THREE.Group();
    workAnchor.position.set(-0.05, 3.34, POLE_R + SIGN_THICKNESS);
    workAnchor.rotation.y = THREE.MathUtils.degToRad(-27);
    root.add(workAnchor);

    const workGroup = new THREE.Group();
    workAnchor.add(workGroup);

    const hexOffsetY = (1290 - 966) * U_WORK; // +0.1752
    const hexGroup = new THREE.Group();
    hexGroup.position.set(0, hexOffsetY, 0);
    workGroup.add(hexGroup);

    const hexExtruded = extrudeExactSvgPlate(WORK_AHEAD_PLATE_SVG_PATH, 2313.48, 1932, U_WORK, SIGN_THICKNESS);
    const { mesh: workHexMesh } = addOutlinedMesh(
      hexGroup,
      hexExtruded.geometry,
      [workHexMat, whiteEdgeMat],
      workOutlineMat,
      undefined,
      undefined,
      hexExtruded.hull
    );
    workHexMesh.userData.moduleId = 'work';
    addWire(hexGroup, hexExtruded.geometry, undefined, 20);

    const plateOffsetY = (1290 - (2081 + 499 * 0.5)) * U_WORK; // -0.5625
    const plateGroup = new THREE.Group();
    plateGroup.position.set(0, plateOffsetY, 0);
    workGroup.add(plateGroup);
    const platePair = makeFrontZeroRoundedRectPair(workPlateW, workPlateH, 95 * U_WORK, SIGN_THICKNESS);
    const { mesh: workPlateMesh } = addOutlinedMesh(
      plateGroup,
      platePair.geometry,
      [workPlateMat, whiteEdgeMat],
      workOutlineMat,
      undefined,
      undefined,
      platePair.hull
    );
    workPlateMesh.userData.moduleId = 'work';
    addWire(plateGroup, platePair.geometry, undefined, 20);

    // 4. TRAFFIC LIGHT `status` (`x: 1.29, y: 3.13, yaw: -25°, size: 0.88`, exact U-bracket `r1` + 3 SEPARATE RAISED MODULES `F` + 12 screws + `ix` cable!)
    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0, statusTopY, 0);
    rightArmPivot.rotation.y = THREE.MathUtils.degToRad(-25);
    root.add(rightArmPivot);

    const statCollarGeo = attachSmoothOutlineOffset(makeRoundedCollarGeo(POLE_R + 0.04, 0.12, 0.24));
    const statCollarWireGeo = new THREE.CylinderGeometry(POLE_R + 0.042, POLE_R + 0.042, 0.12, 16);
    addOutlinedMesh(rightArmPivot, statCollarGeo, armMat, collarOutlineMat, [0, 0, 0]);
    addOutlinedMesh(rightArmPivot, statCollarGeo, armMat, collarOutlineMat, [0, -statusSpan, 0]);
    addWire(rightArmPivot, statCollarWireGeo, [0, 0, 0], 18);
    addWire(rightArmPivot, statCollarWireGeo, [0, -statusSpan, 0], 18);

    const bracketGeo = attachSmoothOutlineOffset(makeStatusBracketGeo(1.29, statusSpan, 0.04, 0.19));
    addOutlinedMesh(rightArmPivot, bracketGeo, armMat, poleOffsetOutlineMat);
    addWire(rightArmPivot, bracketGeo, undefined, 26);

    // Exact `ix` Purple Cable + 2 White LatheGeometry Sockets (`position-y: -statusSpan`)
    {
      const cableGroup = new THREE.Group();
      cableGroup.position.set(0, -statusSpan, 0);
      rightArmPivot.add(cableGroup);

      const n = POLE_R; // 0.185
      const l = 1.29 - (0.19 + 0.04); // 1.06
      const s = -0.7 * 0.04; // -0.028
      const uBot = -0.12 * 0.5 - 0.12; // -0.18
      const e = l - n; // 0.875
      const t = Math.min(0.4, e / 3); // 0.2917

      const rPt = new THREE.Vector3(l, s, 0);
      const iPt = new THREE.Vector3(n - 0.015, uBot, 0);
      const curve = new THREE.CubicBezierCurve3(
        rPt,
        new THREE.Vector3(l, uBot - t, 0),
        new THREE.Vector3(n + 0.54 * e, uBot - 1.14 * t, 0),
        iPt
      );
      const cableGeo = new THREE.TubeGeometry(curve, 40, 0.018, 12, false);
      addOutlinedMesh(cableGroup, cableGeo, cableMat, cableOutlineMat);
      addWire(cableGroup, cableGeo, undefined, 28);

      const sockBase = makeCableSocketGeo();
      const s1 = attachSmoothOutlineOffset(sockBase.clone().translate(l, s, 0));
      const fTan = curve.getTangent(1);
      const s2 = attachSmoothOutlineOffset(sockBase.clone().rotateZ(Math.atan2(-fTan.x, fTan.y)).translate(iPt.x, iPt.y, 0));
      addOutlinedMesh(cableGroup, s1, armMat, poleOffsetOutlineMat);
      addOutlinedMesh(cableGroup, s2, armMat, poleOffsetOutlineMat);
      addWire(cableGroup, s1, undefined, 20);
      addWire(cableGroup, s2, undefined, 20);
      sockBase.dispose();
    }

    const trafficBracket = new THREE.Group();
    trafficBracket.position.set(1.29, 3.13 - statusTopY, 0.04 + SIGN_THICKNESS);
    rightArmPivot.add(trafficBracket);

    const trafficGroup = new THREE.Group();
    trafficBracket.add(trafficGroup);

    // Base `941 × 2620` purple housing plate (`z: -SIGN_THICKNESS .. 0`) with exact white outer bevel & mitered `extrudeHull`!
    const statusBasePair = makeFrontZeroRoundedRectPair(statusW, statusH, statusCornerR, SIGN_THICKNESS);
    const { mesh: trafficBaseMesh } = addOutlinedMesh(
      trafficGroup,
      statusBasePair.geometry,
      [trafficBaseFaceMat, trafficShellMat],
      trafficOffsetOutlineMat,
      undefined,
      undefined,
      statusBasePair.hull
    );
    addWire(trafficGroup, statusBasePair.geometry, undefined, 20);

    // Exact 3 SEPARATE RAISED WHITE-OUTLINED MODULES (`F` in `mod_traffic_and_cable.js`: `house.elevation=0.24, width=0.16, gap=0.045, radius=0.34`)
    const lampSpacing = 839 * U_STATUS; // 0.6438
    const modElev = 0.24 * lampRadius; // 0.0678
    const modW = 2 * lampRadius * (1 + 0.16); // 0.6552
    const modH = (839 - 0.045 * 368) * U_STATUS; // 0.6311
    const modCornerR = 0.34 * lampRadius; // 0.0960
    const modPair = makeFrontZeroRoundedRectPair(modW, modH, modCornerR, modElev);

    const lensDomeGeo = makeConvexLensDome(lensRadius, 0.57, 48, 16);
    // Verbatim `ip` + `extrudeReshaped` thin `0.01` rounded-tip beveled visor (already has smooth `outlineOffset`!)
    const visorGeo = makeTaperedVisor(lensRadius, 206, 0.97, 0.01, 0.72);
    const screwR = 0.07 * lampRadius; // 0.0198
    const screwHeadGeo = makeConvexLensDome(screwR, 0.8, 14, 7);
    const screwSlotGeo = makeConvexLensDome(screwR, 0.8, 14, 7);
    screwSlotGeo.scale(1, 0.6, 1.04); // Exact `13740` `screws.slot: 0.6`!
    // Exact verbatim 8-entry repeating `iu` screw angle table from `3_ifbp_bopq9q.js`!
    const screwAngles = [38, -21, 74, 9, -52, 27, 63, -8];

    let screwIdx = 0;
    const trafficModuleMeshes: THREE.Mesh[] = [];
    const buildLampModule = (_idx: number, yPos: number, lensMat: THREE.ShaderMaterial) => {
      const modGroup = new THREE.Group();
      modGroup.position.set(0, yPos, modElev); // Front face sits proud at `+modElev`!
      trafficGroup.add(modGroup);

      // Raised module body (`F`) with seamless analytical mitered `#bcbcbc` outline separating all 3 modules!
      const { mesh: modMesh } = addOutlinedMesh(
        modGroup,
        modPair.geometry,
        [trafficModuleFaceMat, trafficShellMat],
        trafficOffsetOutlineMat,
        undefined,
        undefined,
        modPair.hull
      );
      trafficModuleMeshes.push(modMesh);
      addWire(modGroup, modPair.geometry, undefined, 22);

      // 4 raised spherical screw heads (`screws: size 0.07, inset 0.265, bulge 0.8, slot 0.6`, z = 0 flush!)
      const sx = (1 + 0.16 - 0.265) * lampRadius;
      const sy = modH * 0.5 - 0.265 * lampRadius;
      for (const [cx, cy] of [[-sx, sy], [sx, sy], [sx, -sy], [-sx, -sy]]) {
        const sg = new THREE.Group();
        sg.position.set(cx, cy, 0);
        sg.rotation.z = THREE.MathUtils.degToRad(screwAngles[screwIdx++ % screwAngles.length]);
        addOutlinedMesh(sg, screwHeadGeo, screwHeadMat, trafficOutlineMat);
        sg.add(new THREE.Mesh(screwSlotGeo, screwSlotMat));
        modGroup.add(sg);
      }

      // Convex glass LED dome + verbatim `0.01` tapered visor with complete blueprint wireframe!
      modGroup.add(new THREE.Mesh(lensDomeGeo, lensMat));
      addWire(modGroup, lensDomeGeo, undefined, 20);
      const { mesh: visorMesh } = addOutlinedMesh(modGroup, visorGeo, trafficShellMat, trafficOffsetOutlineMat, [0, 0, 0]);
      trafficModuleMeshes.push(visorMesh);
      addWire(modGroup, visorGeo, [0, 0, 0], 20);
      return modGroup;
    };

    const clockAnchorObj = buildLampModule(0, lampSpacing, clockLensMat);
    buildLampModule(1, 0, weatherLensMat);
    const musicAnchorObj = buildLampModule(2, -lampSpacing, musicLensMat);

    // Tight traffic-light upper (clock+weather) & lower (music) hit boxes
    const invisibleHitMat = new THREE.MeshBasicMaterial({ visible: false });
    const trafficTopHit = new THREE.Mesh(new THREE.BoxGeometry(statusW * 1.06, statusH * 0.65, 0.36), invisibleHitMat);
    trafficTopHit.position.set(0, statusH * 0.17, 0.08);
    trafficTopHit.userData.moduleId = 'traffic-clock';
    trafficGroup.add(trafficTopHit);

    const trafficBotHit = new THREE.Mesh(new THREE.BoxGeometry(statusW * 1.06, statusH * 0.35, 0.36), invisibleHitMat);
    trafficBotHit.position.set(0, -statusH * 0.33, 0.08);
    trafficBotHit.userData.moduleId = 'traffic-music';
    trafficGroup.add(trafficBotHit);

    const raycastTargets: THREE.Object3D[] = [
      mascotMesh,
      socialsMesh,
      workHexMesh,
      workPlateMesh,
      trafficTopHit,
      trafficBotHit,
    ];

    // --- ATTACH ALL 15 EXACT `13740` STICKERS VIA `hV` DECALGEOMETRY PROJECTION! ---
    const stickerMatsByGroup: Record<AttachedSticker['groupKey'], THREE.ShaderMaterial[]> = {
      pole: [],
      mascot: [],
      socials: [],
      work: [],
      traffic: [],
    };
    const attachedStickers: AttachedSticker[] = [];
    let lastStickersVisible: boolean | null = null;
    let disposed = false;

    attachExact13740Stickers(
      root,
      [
        { mesh: poleMesh, groupKey: 'pole' },
        { mesh: mascotMesh, groupKey: 'mascot' },
        { mesh: socialsMesh, groupKey: 'socials' },
        { mesh: workHexMesh, groupKey: 'work' },
        { mesh: workPlateMesh, groupKey: 'work' },
        { mesh: trafficBaseMesh, groupKey: 'traffic' },
        ...trafficModuleMeshes.map((mesh) => ({ mesh, groupKey: 'traffic' as const })),
      ],
      maxAniso,
      sharedWindTime,
      sharedWindStrength,
      introWindows
    ).then((attached) => {
      if (disposed) return;
      const show = propsRef.current.config.showStickers !== false;
      lastStickersVisible = show;
      for (const st of attached) {
        st.mesh.visible = show;
        attachedStickers.push(st);
        stickerMatsByGroup[st.groupKey].push(st.material);
      }
      sceneDirty = true;
    });

    // --- RESIZE OBSERVER (Exact 1:1 physical pixel alignment via `devicePixelContentBoxSize`, ZERO fractional-DPI blur!) ---
    let vpW = Math.max(1, window.innerWidth);
    let vpH = Math.max(1, window.innerHeight);
    let canvasLeft = 0;
    let canvasTop = 0;
    let projDirty = true;
    let wasScissored = false;
    let prevScissorX = 0;
    const dbSize = new THREE.Vector2();

    const syncViewportSize = (entries?: ResizeObserverEntry[]) => {
      const rect = canvas.getBoundingClientRect();
      const rawDpr = window.devicePixelRatio || 1;
      const dpr = Math.min(rawDpr, 2);
      // Keep exact floating CSS dimensions for camera projection & NDC (never pre-round `rect`!)
      vpW = Math.max(1, rect.width);
      vpH = Math.max(1, rect.height);
      canvasLeft = rect.left;
      canvasTop = rect.top;

      // Exact physical framebuffer size matching Chrome compositor 1:1 at 125% / 150% / 175% Windows scaling!
      // Guard against DevTools/Playwright DPR emulation where `devicePixelContentBoxSize` reports unscaled CSS pixels.
      const dpBox = entries?.[0]?.devicePixelContentBoxSize?.[0];
      const expectedPhysW = vpW * dpr;
      const expectedPhysH = vpH * dpr;
      let physW: number;
      let physH: number;
      if (
        dpBox &&
        rawDpr <= 2.001 &&
        Math.abs(dpBox.inlineSize - expectedPhysW) <= 2 &&
        Math.abs(dpBox.blockSize - expectedPhysH) <= 2
      ) {
        physW = Math.max(1, Math.round(dpBox.inlineSize));
        physH = Math.max(1, Math.round(dpBox.blockSize));
      } else {
        physW = Math.max(1, Math.round(expectedPhysW));
        physH = Math.max(1, Math.round(expectedPhysH));
      }

      // Pass physical integers with pixelRatio=1 to bypass Three.js internal `Math.floor(vpW * dpr)` truncation!
      renderer.setPixelRatio(1);
      renderer.setSize(physW, physH, false);
      renderer.getDrawingBufferSize(dbSize);
      msaaTarget.setSize(dbSize.x, dbSize.y);

      introWindows.uDpr.value = dbSize.y / Math.max(vpH, 1);
      introWindows.uViewportH.value = vpH;
      projDirty = true;
      wasScissored = false;
      sceneDirty = true;
    };
    let sceneDirty = true;
    syncViewportSize();
    const ro = new ResizeObserver((entries) => syncViewportSize(entries));
    try {
      ro.observe(canvas, { box: 'device-pixel-content-box' });
    } catch {
      ro.observe(canvas);
    }
    const onWinResize = () => syncViewportSize();
    window.addEventListener('resize', onWinResize, { passive: true });

    // --- LIVE SCREEN PROJECTORS FOR WORK TRANSITION (`measureHexagon`, `measureBag`) ---
    let externalBagOut = false;
    const projectLocalQuad = (
      obj: THREE.Object3D,
      cx: number,
      cy: number,
      cz: number,
      halfW: number,
      halfH: number
    ): SignScreenQuad => {
      obj.updateMatrixWorld(true);
      camera.updateMatrixWorld();
      const toScreen = (lx: number, ly: number, lz: number) => {
        const v = new THREE.Vector3(lx, ly, lz);
        obj.localToWorld(v);
        v.project(camera);
        return { x: ((v.x + 1) * 0.5) * vpW + canvasLeft, y: ((1 - v.y) * 0.5) * vpH + canvasTop };
      };
      const c = toScreen(cx, cy, cz);
      const r = toScreen(cx + halfW, cy, cz);
      const b = toScreen(cx, cy - halfH, cz);
      const acrossX = (r.x - c.x) * 2;
      const acrossY = (r.y - c.y) * 2;
      const downX = (b.x - c.x) * 2;
      const downY = (b.y - c.y) * 2;
      return {
        x: c.x,
        y: c.y,
        acrossX,
        acrossY,
        downX,
        downY,
        width: Math.hypot(acrossX, acrossY),
        height: Math.hypot(downX, downY),
      };
    };

    let liveBagOffsetX = 0;
    let liveBagOffsetY = 0;
    propsRef.current.signMetricsRef.current = {
      measureHexagon: () => projectLocalQuad(hexGroup, 0, 0, 0.01, workHexW * 0.5, workHexH * 0.5),
      // Verbatim `69038` `bagMetrics` + `setSignBagOffset`: tracks the walker's live swinging hand position!
      measureBag: () =>
        projectLocalQuad(
          hexGroup,
          (-351.62 + liveBagOffsetX) * U_WORK,
          (-220.77 - liveBagOffsetY) * U_WORK,
          0.02,
          158 * U_WORK,
          158 * U_WORK
        ),
      setBagOut: (hidden: boolean) => {
        externalBagOut = hidden;
        workHexTexDirty = true;
      },
    };

    // Fast world-space Box3 pre-cull for raycasting (`raycastTargets`) using cached geometry.boundingBox (8 corners, ZERO per-frame vertex walk!)
    const cullBox = new THREE.Box3();
    const cullCandidates: THREE.Object3D[] = [];
    const fastRaycastSigns = (): THREE.Intersection | undefined => {
      cullCandidates.length = 0;
      for (let i = 0; i < raycastTargets.length; i++) {
        const obj = raycastTargets[i] as THREE.Mesh;
        if (obj.geometry) {
          if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
          if (obj.geometry.boundingBox) {
            cullBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
          } else {
            cullBox.setFromObject(obj);
          }
        } else {
          cullBox.setFromObject(obj);
        }
        if (raycaster.ray.intersectsBox(cullBox)) {
          cullCandidates.push(obj);
        }
      }
      if (cullCandidates.length === 0) return undefined;
      return raycaster.intersectObjects(cullCandidates, false)[0];
    };

    // --- POINTER, SAFE CORRIDOR (TARGET BOX, ZERO LAYOUT THRASH!) & ARM DRAG ---
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(99, 99);
    let pointerClientX = -999;
    let pointerClientY = -999;
    let pointerOverTooltipEl = false;
    let prevPointerX = 0;
    let prevPointerY = 0;
    let prevPointerT = performance.now() * 0.001;
    let pointerSpeedPx = 300;
    let pointerDirty = false;
    let bridgeGraceStart = 0;
    let bridgeGraceTimer: number | null = null;
    let lastSignHitNorm: { mod: Exclude<PoleModuleId, null>; across: number; down: number } | null = null;
    let pointerMovedSinceLastClose = true;
    let lastActiveBeforeNull: PoleModuleId = null;
    let lastAnchors: ProjectedAnchors = {
      socials: { x: 960, y: 420 },
      trafficClock: { x: 1240, y: 310 },
      trafficMusic: { x: 1200, y: 540 },
    };
    const clearBridgeGrace = () => {
      bridgeGraceStart = 0;
      if (bridgeGraceTimer !== null) {
        window.clearTimeout(bridgeGraceTimer);
        bridgeGraceTimer = null;
      }
    };

    const armDrag = {
      activeSide: null as null | 'left' | 'right',
      engaged: false,
      startX: 0,
      lastX: 0,
      velX: 0,
      suppressedClick: false,
      left: { pos: 0, vel: 0, target: 0, hingeAng: 0, hingeVel: 0 },
      right: { pos: 0, vel: 0, target: 0, hingeAng: 0, hingeVel: 0 },
    };
    const saturateArm = (raw: number, sign: 1 | -1) => {
      const oriented = raw * sign;
      const limit = oriented >= 0 ? 1.5 : 0.4;
      return Math.tanh(oriented / limit) * limit * sign;
    };

    const camZoom = {
      strength: 0,
      parallax: new THREE.Vector2(0, 0),
      smoothTarget: new THREE.Vector3(0, 3.5, 0),
      targetVel: new THREE.Vector3(0, 0, 0),
      anchorNdc: new THREE.Vector2(0, 0),
      hasTarget: false,
      hasAnchor: false,
      clampAnchor: false,
      lastFocusKey: null as string | null,
    };

    const nudgeState = {
      socials: { active: false, t: 0, reachRad: 0 },
      status: { active: false, t: 0, reachRad: 0 },
    };
    const triggerNudge = (which: 'socials' | 'status', speedPx: number) => {
      const mult = which === 'status' ? 0.45 : 1.0;
      const dir = which === 'socials' ? 1 : -1;
      const rawDeg = -6.5 * dir * mult * (Math.max(160, speedPx) / 800);
      nudgeState[which] = {
        active: true,
        t: 0,
        reachRad: THREE.MathUtils.degToRad(THREE.MathUtils.clamp(rawDeg, -14 * mult, 14 * mult)),
      };
    };

    const mascotRig = createMascotRigState(performance.now() * 0.001);
    const mascotPhys = {
      angle: 0,
      speed: 0,
      pushed: 0,
      total: 0,
      taps: 0,
      lastTapTime: -10,
      flipping: false,
      flipTarget: 0,
      flipWay: 1,
      dizzyAt: Math.PI,
      period: 0.32,
      damping: 0.68,
      shudderWay: 1,
    };

    const knockMascot = (localXNorm: number) => {
      const now = performance.now() * 0.001;
      const since = now - mascotPhys.lastTapTime;
      mascotPhys.lastTapTime = now;

      if (mascotPhys.flipping) {
        mascotPhys.taps++;
        if (mascotPhys.taps % 4 === 0) mascotPhys.flipTarget += Math.PI * 2 * mascotPhys.flipWay;
        soundEngine.playKnock(localXNorm);
        return;
      }

      if (since > 0.48) {
        mascotPhys.total = 0;
        mascotPhys.taps = 0;
      }

      // Lock wind-up direction once a rapid-tap chain starts so triangle rotation under a stationary cursor never cancels out!
      const way =
        mascotPhys.total !== 0
          ? Math.sign(mascotPhys.total)
          : Math.abs(localXNorm) < 0.18
            ? -mascotPhys.shudderWay
            : Math.sign(localXNorm);
      mascotPhys.shudderWay = way;

      mascotPhys.taps++;
      const impulse = THREE.MathUtils.degToRad(14.5) * (0.85 + 0.15 * Math.min(Math.abs(localXNorm), 1)) * way;
      mascotPhys.total += impulse;

      if (Math.abs(mascotPhys.total) >= THREE.MathUtils.degToRad(54)) {
        mascotPhys.flipping = true;
        mascotPhys.flipWay = Math.sign(mascotPhys.total) || 1;
        mascotPhys.flipTarget = Math.PI * 2 * mascotPhys.flipWay;
        mascotPhys.dizzyAt = Math.PI;
        mascotPhys.period = 0.86;
        mascotPhys.damping = 0.8;
        mascotPhys.speed = Math.max(Math.abs(mascotPhys.speed), 9.6) * mascotPhys.flipWay;
        mascotPhys.taps = 0;
        soundEngine.playKnock(localXNorm);
      } else {
        mascotPhys.period = mascotPhys.taps > 1 ? 0.62 : 0.32;
        mascotPhys.damping = mascotPhys.taps > 1 ? 0.8 : 0.68;
        mascotPhys.pushed = mascotPhys.total;
        mascotPhys.speed = (mascotPhys.total - mascotPhys.angle) * 22;
        soundEngine.playKnock(localXNorm);
      }
    };

    const workPhys = {
      mode: 'idle' as 'idle' | 'pressing' | 'coiling' | 'releasing' | 'cancelled' | 'returning',
      strength: 0,
      t: 0,
      tiltX: 0,
      tiltY: 0,
      targetTiltX: 0,
      targetTiltY: 0,
      wasReturnedProp: propsRef.current.justReturnedFromWork,
      workOpenedAt: -10,
      workClosedAt: -10,
      wasWorkOpen: propsRef.current.workOpen,
    };

    let socialsAnimActive = false;
    let socialsAnimTime = 0;
    let lastActiveForTransitions: PoleModuleId = null;

    let walkCycles = 0;
    let walkSpeed = 0;
    let walkStopping = false;
    let walkStopStart = 0;
    let walkStopFrom = 0;
    let walkStopTo = 0;
    let walkStopDur = 0.3;

    const onMouseMove = (e: MouseEvent) => {
      const now = performance.now() * 0.001;
      const dtM = Math.max(0.004, now - prevPointerT);
      const dist = Math.hypot(e.clientX - prevPointerX, e.clientY - prevPointerY);
      pointerSpeedPx = THREE.MathUtils.lerp(pointerSpeedPx, Math.min(2200, dist / dtM), 0.35);
      prevPointerX = e.clientX;
      prevPointerY = e.clientY;
      prevPointerT = now;

      pointerClientX = e.clientX;
      pointerClientY = e.clientY;
      // Zero-layout DOM check (verbatim `uR` in `3_ifbp_bopq9q.js`: NO forced-layout `document.elementFromPoint`!)
      pointerOverTooltipEl = Boolean((e.target as Element | null)?.closest?.('[data-tooltip]'));
      moveTooltipPointer(e.clientX, e.clientY);
      if (dist >= 1.5) {
        pointerMovedSinceLastClose = true;
      }
      const x = ((e.clientX - canvasLeft) / vpW) * 2 - 1;
      const y = -(((e.clientY - canvasTop) / vpH) * 2 - 1);
      pointerNdc.set(x, y);
      pointerDirty = true;
      sceneDirty = true;

      if (workPhys.mode === 'pressing') {
        raycaster.setFromCamera(pointerNdc, camera);
        const hit = fastRaycastSigns();
        if (hit?.object.userData.moduleId === 'work') {
          const localPt = workGroup.worldToLocal(hit.point.clone());
          workPhys.targetTiltX = THREE.MathUtils.clamp(localPt.x / 0.7, -1, 1);
          workPhys.targetTiltY = THREE.MathUtils.clamp(localPt.y / 0.75, -1, 1);
        } else {
          workPhys.mode = 'cancelled';
          workPhys.t = 0;
          setWorkPressingStore(false);
          sceneDirty = true;
        }
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!propsRef.current.introDone || propsRef.current.workOpen) return;
      if ((e.target as Element | null)?.closest('[data-tooltip], button, a')) return;
      const x = ((e.clientX - canvasLeft) / vpW) * 2 - 1;
      const y = -(((e.clientY - canvasTop) / vpH) * 2 - 1);
      pointerNdc.set(x, y);
      raycaster.setFromCamera(pointerNdc, camera);
      const hit = fastRaycastSigns();
      if (!hit) return;
      const mod = hit.object.userData.moduleId as PoleModuleId;
      if (mod === 'work') {
        // Guard against rapid double-click while returning from Work
        if (workPhys.mode !== 'idle') return;
        const localPt = workGroup.worldToLocal(hit.point.clone());
        workPhys.mode = 'pressing';
        workPhys.targetTiltX = THREE.MathUtils.clamp(localPt.x / 0.7, -1, 1);
        workPhys.targetTiltY = THREE.MathUtils.clamp(localPt.y / 0.75, -1, 1);
        workPhys.t = 0;
        setWorkPressingStore(true);
        sceneDirty = true;
      }
    };

    const onPointerCancel = () => {
      if (workPhys.mode === 'pressing') {
        workPhys.mode = 'cancelled';
        workPhys.t = 0;
        setWorkPressingStore(false);
        sceneDirty = true;
      }
    };

    const onWindowPointerLeave = () => {
      if (tooltipShown() !== null) {
        clearBridgeGrace();
        leaveTooltip();
        document.body.style.cursor = 'auto';
        sceneDirty = true;
      }
    };

    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !propsRef.current.workOpen && tooltipShown() !== null) {
        clearBridgeGrace();
        hideTooltip();
        document.body.style.cursor = 'auto';
        sceneDirty = true;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (workPhys.mode === 'pressing') {
        const x = ((e.clientX - canvasLeft) / vpW) * 2 - 1;
        const y = -(((e.clientY - canvasTop) / vpH) * 2 - 1);
        pointerNdc.set(x, y);
        raycaster.setFromCamera(pointerNdc, camera);
        const hit = fastRaycastSigns();
        const stillOnWork = hit?.object.userData.moduleId === 'work';
        if (stillOnWork) {
          // Exact `commitWorkPress`: fast coil (`tau = 0.036s`) until `strength >= 0.78`, then `fireWorkRelease`!
          workPhys.mode = 'coiling';
          workPhys.t = 0;
        } else {
          workPhys.mode = 'cancelled';
          workPhys.t = 0;
          setWorkPressingStore(false);
          sceneDirty = true;
        }
      }
      if (armDrag.activeSide) {
        if (armDrag.engaged) {
          const st = armDrag.activeSide === 'left' ? armDrag.left : armDrag.right;
          st.vel += THREE.MathUtils.clamp(armDrag.velX * 0.45, -12, 12);
          st.target = 0;
          soundEngine.playHover(armDrag.activeSide === 'left' ? 620 : 740);
          document.body.style.cursor = 'auto';
        }
        armDrag.activeSide = null;
        armDrag.engaged = false;
      }
    };

    const onClick = (e: MouseEvent) => {
      if (armDrag.suppressedClick) {
        armDrag.suppressedClick = false;
        return;
      }
      if (!propsRef.current.introDone || propsRef.current.workOpen) return;
      if ((e.target as Element | null)?.closest('[data-tooltip], button, a')) return;
      const x = ((e.clientX - canvasLeft) / vpW) * 2 - 1;
      const y = -(((e.clientY - canvasTop) / vpH) * 2 - 1);
      pointerNdc.set(x, y);
      raycaster.setFromCamera(pointerNdc, camera);
      const hit = fastRaycastSigns();
      if (!hit) return;
      const hitMod = (hit.object.userData.moduleId as PoleModuleId) ?? null;
      if (!hitMod) return;

      if (hitMod === 'mascot') {
        const localPt = mascotGroup.worldToLocal(hit.point.clone());
        knockMascot(THREE.MathUtils.clamp(localPt.x / 0.85, -1, 1));
        sceneDirty = true;
      } else if (hitMod === 'work') {
        // Handled seamlessly by `pointerdown (pressing) -> pointerup (coiling -> releasing)`!
        // Fallback if synthetic click fired without pointerdown:
        if (workPhys.mode === 'idle') {
          workPhys.mode = 'coiling';
          workPhys.strength = Math.max(0.25, workPhys.strength);
          workPhys.t = 0;
          sceneDirty = true;
        }
      }
      // Desktop clicks on socials / traffic-clock / traffic-music keep their hover popover open (verbatim `uR`)!
    };

    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerCancel, { passive: true });
    document.documentElement.addEventListener('mouseleave', onWindowPointerLeave);
    window.addEventListener('keydown', onWindowKeyDown);
    window.addEventListener('click', onClick);

    let loadedSvgs: LoadedSignSvgs = {
      mascotMark: null,
      chevronLeft: null,
      workStripeMask: null,
      workWalker: null,
      weatherBadge: null,
    };
    let mascotStaticDirty = true;
    let socialsTexDirty = true;
    let workHexTexDirty = true;
    let lastClockKey = '';
    let lastWeatherStep = -1;
    let lastMusicStep = -1;
    let lastWalkFrame = -1;
    let lastWorkStatic = true;

    loadAllSignSvgs().then((svgs) => {
      if (disposed) return;
      loadedSvgs = svgs;
      mascotStaticDirty = true;
      socialsTexDirty = true;
      workHexTexDirty = true;
      lastClockKey = '';
      lastWeatherStep = -1;
      lastMusicStep = -1;
      sceneDirty = true;
    });

    let introStart: number | null = propsRef.current.introReady ? performance.now() * 0.001 : null;
    let swungTriggered = propsRef.current.introDone;
    let completeTriggered = propsRef.current.introDone;
    let lastCenterX = -1;
    let lastZoomMul = -1;

    const updateCameraProjection = (centerX: number, zoomMul: number) => {
      if (
        !projDirty &&
        Math.abs(centerX - lastCenterX) < 1e-5 &&
        Math.abs(zoomMul - lastZoomMul) < 1e-5 &&
        Math.abs(camera.near - baseNear) < 1e-4 &&
        Math.abs(camera.far - baseFar) < 1e-4
      ) {
        return;
      }
      projDirty = false;
      lastCenterX = centerX;
      lastZoomMul = zoomMul;

      const isWide = vpW >= 1200 || (vpW >= 1024 && vpW > vpH);
      const cx = isWide ? centerX : 0.5;
      const cy = 0.5;
      const halfW = isWide ? vpW / 2 : vpW;
      const target = 0.82 * vpH;
      // Verbatim `hH` + `t2` in `3_ifbp_bopq9q.js`: NO 1.12 multiplier!
      const fitScale = halfW < target ? target / halfW : 1.0;

      camera.near = baseNear;
      camera.far = baseFar;
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(mTan * fitScale * zoomMul));
      const hSpan = Math.max(cx, 1 - cx) * vpW;
      const vSpan = Math.max(cy, 1 - cy) * vpH;
      camera.aspect = hSpan / vSpan;
      camera.setViewOffset(2 * hSpan, 2 * vSpan, hSpan - cx * vpW, vSpan - cy * vpH, vpW, vpH);
      camera.updateProjectionMatrix();
    };

    const projectVec = new THREE.Vector3();
    const projectToScreen = (obj: THREE.Object3D, offsetY = 0, offsetX = 0) => {
      projectVec.set(offsetX, offsetY, 0);
      obj.localToWorld(projectVec);
      projectVec.project(camera);
      return { x: ((projectVec.x + 1) * 0.5) * vpW, y: ((1 - projectVec.y) * 0.5) * vpH };
    };

    const casterObjects = [mascotGroup, socialsGroup, hexGroup, trafficGroup, plateGroup];

    const checkerDepth = 3.5;
    const checkerSpin = 150;
    const camForward = new THREE.Vector3();
    const camRight = new THREE.Vector3();
    const camUp = new THREE.Vector3();
    const refMiddle = new THREE.Vector3();
    const refSide = new THREE.Vector3();
    const pMid = new THREE.Vector3();
    const pSide = new THREE.Vector3();
    const tmpBox = new THREE.Box3();
    const tmpTargetCenter = new THREE.Vector3();
    const tmpHs = new THREE.Vector3();
    const tmpHu = new THREE.Vector3();
    const tmpQuatA = new THREE.Quaternion();
    const tmpQuatB = new THREE.Quaternion();
    const tmpHe = new THREE.Vector3();
    const tmpHt = new THREE.Vector3();
    const tmpProj = new THREE.Vector3();
    const mascotPlane = new THREE.Plane();
    const mascotNormal = new THREE.Vector3();
    const mascotCenterWorld = new THREE.Vector3();
    const mascotPlaneHit = new THREE.Vector3();

    let baseCheckerFrom: { x: number; y: number } | null = null;
    let baseCheckerSpan = 100;
    let raf = 0;
    let prevTime = performance.now() * 0.001;

    const allRevealMats = [
      mascotMat,
      socialsMat,
      trafficBaseFaceMat,
      trafficModuleFaceMat,
      trafficShellMat,
      cableMat,
      workHexMat,
      workPlateMat,
      poleMat,
      armMat,
      whiteEdgeMat,
      screwHeadMat,
    ];

    const evalNudge = (st: { active: boolean; t: number; reachRad: number }, dt: number) => {
      if (!st.active) return 0;
      st.t += dt;
      const m = (2 * Math.PI) / 0.64;
      const g = 0.5;
      const env = Math.exp(-g * m * st.t);
      if (env < 0.01) {
        st.active = false;
        return 0;
      }
      return st.reachRad * env * Math.sin(m * Math.sqrt(1 - g * g) * st.t);
    };

    const LAMP_FLICKER: [number, number][] = [
      [0, 0.04],
      [0.15, 0.19],
      [0.33, 0.36],
      [0.45, 0.55],
      [0.61, 0.63],
      [0.69, 0.79],
    ];
    const evalLampPower = (t: number, idx: number) => {
      const start = 1.95 + 0.08 * idx;
      const own = 0.84;
      // Verbatim `3_ifbp_bopq9q.js @ 50114`: lamps start dark (`0.0`) before flickering ON!
      if (t < start) return 0.0;
      const n = (t - start) / own;
      if (n >= 0.86) return 1;
      for (let i = 0; i < LAMP_FLICKER.length; i++) {
        if (n >= LAMP_FLICKER[i][0] && n <= LAMP_FLICKER[i][1]) return i % 2 === 0 ? 1.0 : 0.6;
      }
      return 0.12;
    };

    const applyPressureSpring = (
      obj: THREE.Object3D,
      tSince: number,
      baseRotX: number,
      baseRotY: number,
      baseRotZ: number,
      isSocials: boolean
    ) => {
      if (tSince <= 0 || tSince > 1.05) {
        obj.scale.set(1, 1, 1);
        obj.rotation.set(baseRotX, baseRotY, baseRotZ);
        return;
      }
      const g = Math.exp(-0.78 * 9 * tSince);
      const v = (2 * Math.PI * tSince) / 0.33;
      const w = Math.exp(-9 * tSince) * (Math.cos(v) - 1.1 * Math.sin(v));
      const x = 0.44 * g * Math.sin(0.9 * v);
      obj.scale.set(1 - 0.9 * 0.15 * w, 1 - 1.25 * 0.15 * w, Math.max(0.18, 1 - 0.82 * w));
      obj.rotation.set(baseRotX + 0.62 * x, baseRotY + (isSocials ? -x : x), baseRotZ);
    };

    const boxCorner = new THREE.Vector3();
    const rootLocalBox = new THREE.Box3();
    let rootLocalBoxReady = false;
    const projectBoxCorners = (mn: THREE.Vector3, mx: THREE.Vector3, worldMat: THREE.Matrix4 | null, padPx: number): ScreenBox => {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (let ix = 0; ix < 2; ix++) {
        for (let iy = 0; iy < 2; iy++) {
          for (let iz = 0; iz < 2; iz++) {
            boxCorner.set(ix ? mx.x : mn.x, iy ? mx.y : mn.y, iz ? mx.z : mn.z);
            if (worldMat) boxCorner.applyMatrix4(worldMat);
            boxCorner.project(camera);
            const sx = ((boxCorner.x + 1) * 0.5) * vpW;
            const sy = ((1 - boxCorner.y) * 0.5) * vpH;
            if (sx < minX) minX = sx;
            if (sy < minY) minY = sy;
            if (sx > maxX) maxX = sx;
            if (sy > maxY) maxY = sy;
          }
        }
      }
      return { x: minX - padPx, y: minY - padPx, w: Math.max(12, maxX - minX + padPx * 2), h: Math.max(12, maxY - minY + padPx * 2) };
    };
    const projectScreenBox = (obj: THREE.Object3D, padPx = 8): ScreenBox => {
      tmpBox.setFromObject(obj);
      return projectBoxCorners(tmpBox.min, tmpBox.max, null, padPx);
    };
    const projectRootScissorBox = (padPx = 64): ScreenBox => {
      if (!rootLocalBoxReady) {
        // Compute local-space root AABB once at rest (with generous margin for arm swing/drag), avoiding 80k-vertex walk every frame!
        const prevMat = root.matrixWorld.clone();
        const invRoot = prevMat.clone().invert();
        rootLocalBox.setFromObject(root).applyMatrix4(invRoot).expandByScalar(0.55);
        rootLocalBoxReady = true;
      }
      return projectBoxCorners(rootLocalBox.min, rootLocalBox.max, root.matrixWorld, padPx);
    };

    const liveWindows: [number, number, number, number][] = [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ];

    /**
     * Verbatim `uR` Safe Corridor & Sign-to-Sign Bridge Geometry (`3_ifbp_bopq9q.js`):
     * - Corridor: convex hull from the exact normalized hit point on the active sign to `getVisibleTooltipRect()` (`u6`/`u4`)
     * - Bridge: convex hull between the active sign and any other sign (only here applies `uF = 120ms` grace!)
     * - Blank space exit: `0ms` IMMEDIATE `leaveTooltip()`!
     */
    const getSignObj = (mod: Exclude<PoleModuleId, null>): THREE.Object3D =>
      mod === 'socials'
        ? socialsGroup
        : mod === 'work'
          ? workAnchor
          : mod === 'mascot'
            ? mascotGroup
            : trafficGroup;

    const boxCorners = (b: ScreenBox): Pt2[] => [
      { x: b.x + canvasLeft, y: b.y + canvasTop },
      { x: b.x + b.w + canvasLeft, y: b.y + canvasTop },
      { x: b.x + b.w + canvasLeft, y: b.y + b.h + canvasTop },
      { x: b.x + canvasLeft, y: b.y + b.h + canvasTop },
    ];

    const isInsideTooltipCorridor = (px: number, py: number): boolean => {
      if (!lastSignHitNorm) return false;
      const tipRect = getVisibleTooltipRect();
      if (!tipRect) return false;
      const box = projectScreenBox(getSignObj(lastSignHitNorm.mod), 0);
      const originPt: Pt2 = {
        x: canvasLeft + box.x + lastSignHitNorm.across * box.w,
        y: canvasTop + box.y + lastSignHitNorm.down * box.h,
      };
      const hull = buildConvexHull([
        originPt,
        { x: tipRect.left, y: tipRect.top },
        { x: tipRect.right, y: tipRect.top },
        { x: tipRect.right, y: tipRect.bottom },
        { x: tipRect.left, y: tipRect.bottom },
      ]);
      return pointInConvexHull(hull, px, py);
    };

    // Verbatim `uR`: mascot has no tooltip, so exclude from inter-sign bridge!
    const BRIDGE_SIGNS: Exclude<PoleModuleId, null>[] = ['socials', 'work', 'traffic-clock'];
    const isInsideSignBridge = (px: number, py: number, activeMod: Exclude<PoleModuleId, null>): boolean => {
      const fromKey: Exclude<PoleModuleId, null> = activeMod === 'traffic-music' ? 'traffic-clock' : activeMod;
      const fromBox = projectScreenBox(getSignObj(fromKey), 0);
      const fromPts = boxCorners(fromBox);
      for (const other of BRIDGE_SIGNS) {
        if (other === fromKey) continue;
        const otherBox = projectScreenBox(getSignObj(other), 0);
        const hull = buildConvexHull([...fromPts, ...boxCorners(otherBox)]);
        if (pointInConvexHull(hull, px, py)) return true;
      }
      return false;
    };

    const animate = () => {
      const now = performance.now() * 0.001;
      const dt = Math.min(0.05, Math.max(0.001, now - prevTime));
      prevTime = now;
      const p = propsRef.current;

      // Exact `hP` sticker wind schedule: sleeps 13s, blows ONE smooth 2s gust (`sin(PI * u)^2`)!
      const windCycle = now % 15.0;
      const windBlowing = windCycle < 2.0;
      if (windBlowing) {
        const u = windCycle / 2.0;
        sharedWindStrength.value = 19.0 * Math.sin(Math.PI * u) ** 2;
        sharedWindTime.value = now;
      } else if (sharedWindStrength.value !== 0) {
        sharedWindStrength.value = 0;
        sceneDirty = true;
      }

      if (p.introReady && introStart === null) {
        introStart = now;
        sceneDirty = true;
      }

      // Track Work open/close transitions (`94487` verbatim: keep rendering 0.56s during sceneFade out, resume immediately on close!)
      if (p.workOpen && !workPhys.wasWorkOpen) {
        workPhys.workOpenedAt = now;
        clearBridgeGrace();
        hideTooltip();
        sceneDirty = true;
      } else if (!p.workOpen && workPhys.wasWorkOpen) {
        workPhys.mode = 'returning';
        workPhys.t = 0;
        workPhys.strength = 0;
        workPhys.workClosedAt = now;
        walkCycles = 0;
        walkSpeed = 0;
        walkStopping = false;
        liveBagOffsetX = 0;
        liveBagOffsetY = 0;
        workHexTexDirty = true;
        mascotRig.near = 0;
        mascotRig.rightEyeOpen = 0;
        mascotRig.lookX = 0;
        mascotRig.lookY = 0;
        mascotRig.eyeX = 0;
        mascotRig.eyeY = 0;
        mascotRig.lastFingerprint = '';
        pointerMovedSinceLastClose = false;
        sceneDirty = true;
      }
      workPhys.wasWorkOpen = p.workOpen;
      workPhys.wasReturnedProp = p.justReturnedFromWork;

      // Sync Blank Template Mode (`Shift+T`) sticker visibility reactively
      const wantStickers = p.config.showStickers !== false;
      if (attachedStickers.length > 0 && lastStickersVisible !== wantStickers) {
        lastStickersVisible = wantStickers;
        for (let i = 0; i < attachedStickers.length; i++) {
          attachedStickers[i].mesh.visible = wantStickers;
        }
        sceneDirty = true;
      }

      // Pause 3D WebGL rendering ONLY after `sceneFadeDelay (0.14s) + sceneFade (0.38s) + 0.04s = 0.56s`!
      if (p.workOpen && now - workPhys.workOpenedAt > 0.58) {
        raf = requestAnimationFrame(animate);
        return;
      }

      let frameNeedsRender = sceneDirty || !p.introDone || windBlowing || armDrag.engaged || workPhys.mode !== 'idle';
      sceneDirty = false;

      const tIntro = p.introDone ? 10 : introStart === null ? 0 : Math.max(0, now - introStart);

      // --- 1. INTRO DIRECTOR (`ty` + `sd` Live Marquee Reveal + `lV` Pressure Spring + horizontal `introCamera`) ---
      let centerX = 0.75;
      let zoomMul = 1.0;
      let poleRotY = 0;
      let wireOp = 0;
      let outlineOp = 1;
      let useWindowReveal = false;
      let introCamBlend = 1.0;

      if (!p.introDone) {
        const zp = cubicBezier(0, 0.3, 0.2, 1, Math.min(1, tIntro / 5.25));
        zoomMul = THREE.MathUtils.lerp(1.9, 1.0, zp);

        const turnP = cubicBezier(0, 0.58, 0.39, 1, Math.min(1, tIntro / 4.95));
        const swingStart = 3.81;
        const swingDur = 1.58;
        if (tIntro >= swingStart && !swungTriggered) {
          swungTriggered = true;
          p.onSwingStart();
        }
        const sp =
          tIntro < swingStart
            ? 0
            : cubicBezier(0.63, 0.01, 0.15, 1, Math.min(1, (tIntro - swingStart) / swingDur));
        // Verbatim `lV` (`3_ifbp_bopq9q.js @ 256400`): stay strictly horizontal `0..3.81s`, tilt ONLY during `swing`!
        introCamBlend = sp;
        centerX = THREE.MathUtils.lerp(0.5, 0.75, sp);
        poleRotY =
          (THREE.MathUtils.degToRad(7) * tIntro +
            THREE.MathUtils.degToRad(-196) * (1 - turnP) -
            Math.PI * 2) *
          (1 - sp);

        useWindowReveal = tIntro < 3.02;
        introWindows.uUseWindows.value = useWindowReveal ? 1.0 : 0.0;
        mascotFaceMesh.visible = true;

        if (useWindowReveal) {
          for (let i = 0; i < allRevealMats.length; i++) {
            allRevealMats[i].uniforms.uReveal.value = 1;
            allRevealMats[i].uniforms.uFlash.value = 0;
          }
          clockLensMat.uniforms.uPower.value = evalLampPower(tIntro, 0);
          weatherLensMat.uniforms.uPower.value = evalLampPower(tIntro, 1);
          musicLensMat.uniforms.uPower.value = evalLampPower(tIntro, 2);
          wireOp = 1.0;
          outlineOp = 1.0;
        } else {
          const tWork = tIntro - 3.02;
          const tSoc = tIntro - 3.063;
          const tStat = tIntro - 3.106;
          const tMasc = tIntro - 3.149;
          const tPole = tIntro - 3.04;

          const matReveal = (ts: number) => (ts <= 0 ? 1 : Math.min(1, 0.4 + ts / 0.09));
          const flashVal = (ts: number) => (ts <= 0 || ts >= 0.19 ? 0 : 1 - ts / 0.19);
          const setMatFX = (m: THREE.ShaderMaterial, ts: number) => {
            m.uniforms.uReveal.value = matReveal(ts);
            m.uniforms.uFlash.value = flashVal(ts);
            m.uniforms.uFlashTime.value = Math.max(0, ts / 0.19);
          };

          setMatFX(workHexMat, tWork);
          setMatFX(workPlateMat, tWork);
          setMatFX(socialsMat, tSoc);
          setMatFX(trafficBaseFaceMat, tStat);
          setMatFX(trafficModuleFaceMat, tStat);
          setMatFX(trafficShellMat, tStat);
          setMatFX(cableMat, tStat);
          setMatFX(screwHeadMat, tStat);
          setMatFX(mascotMat, tMasc);
          setMatFX(poleMat, tPole);
          setMatFX(armMat, tPole);
          setMatFX(whiteEdgeMat, tWork);

          clockLensMat.uniforms.uPower.value = 1;
          weatherLensMat.uniforms.uPower.value = 1;
          musicLensMat.uniforms.uPower.value = 1;

          applyPressureSpring(mascotGroup, tMasc, 0, THREE.MathUtils.degToRad(-14), 0, false);
          applyPressureSpring(socialsGroup, tSoc, 0, 0, 0, true);
          applyPressureSpring(workGroup, tWork, 0, 0, 0, false);
          applyPressureSpring(trafficGroup, tStat, 0, 0, 0, false);

          wireOp = Math.max(0, 1 - (tIntro - 3.02) / 0.24);
          outlineOp = 1.0;
        }

        if (tIntro >= swingStart + swingDur + 0.08 && !completeTriggered) {
          completeTriggered = true;
          mascotGroup.scale.set(1, 1, 1);
          mascotGroup.rotation.set(0, THREE.MathUtils.degToRad(-14), 0);
          socialsGroup.scale.set(1, 1, 1);
          socialsGroup.rotation.set(0, 0, 0);
          workGroup.scale.set(1, 1, 1);
          workGroup.rotation.set(0, 0, 0);
          trafficGroup.scale.set(1, 1, 1);
          trafficGroup.rotation.set(0, 0, 0);
          p.onIntroComplete();
        }
      } else {
        introWindows.uUseWindows.value = 0.0;
        mascotFaceMesh.visible = true;
        for (let i = 0; i < allRevealMats.length; i++) {
          allRevealMats[i].uniforms.uReveal.value = 1;
          allRevealMats[i].uniforms.uFlash.value = 0;
        }
        clockLensMat.uniforms.uPower.value = 1;
        weatherLensMat.uniforms.uPower.value = 1;
        musicLensMat.uniforms.uPower.value = 1;
        wireOp = 0;
        outlineOp = 1;
      }

      wireMat.uniforms.uOpacity.value = wireOp;
      const showWire = wireOp > 0.01;
      for (let i = 0; i < wireMeshes.length; i++) wireMeshes[i].visible = showWire;
      const showOcc = showWire && useWindowReveal;
      for (let i = 0; i < depthOccluders.length; i++) depthOccluders[i].visible = showOcc;
      for (let i = 0; i < allOutlineMats.length; i++) allOutlineMats[i].uniforms.uOpacity.value = outlineOp;

      root.rotation.set(0, poleRotY, 0);

      // --- 2. CAMERA & PROJECTION (Verbatim horizontal `introCamera` pitch 0°->12.7°, roll 0°->4°!) ---
      if (introCamBlend < 0.999) {
        const pRad = PITCH_RAD * introCamBlend;
        const rRad = ROLL_RAD * introCamBlend;
        const cdy = Math.sin(pRad);
        const cdz = -Math.cos(pRad);
        const curH = BASE_DIST / Math.cos(pRad);
        const curFocus = (curH * fHalf) / mTan;
        const curG = curFocus - curH;
        const curY = THREE.MathUtils.lerp(4.19, CAM_BASE_Y, introCamBlend);
        camera.position.set(0, curY - cdy * curG, BASE_DIST - cdz * curG);
        camera.quaternion.setFromEuler(new THREE.Euler(pRad, 0, rRad, 'XYZ'));
      } else {
        camera.position.copy(baseCamPos);
        camera.quaternion.copy(baseCamQuat);
      }
      updateCameraProjection(centerX, zoomMul);

      if (!p.introDone && p.introReady) {
        root.updateMatrixWorld(true);
        camera.updateMatrixWorld();
        const boxes: Record<IntroSignKey, ScreenBox> = {
          status: projectScreenBox(trafficGroup, 10),
          mascot: projectScreenBox(mascotGroup, 10),
          socials: projectScreenBox(socialsGroup, 10),
          workAhead: projectScreenBox(workAnchor, 10),
        };
        introOverlayRef.current?.update(tIntro, boxes, vpW, vpH, true, liveWindows);
        const wUniforms = introWindows.uWindows.value;
        for (let i = 0; i < 4; i++) {
          const r = liveWindows[i];
          wUniforms[i].set(r[0], r[1], r[2], r[3]);
        }
      } else {
        introOverlayRef.current?.update(10, {} as Record<IntroSignKey, ScreenBox>, vpW, vpH, false);
      }

      // --- 3. VERBATIM `uR` RAYCAST + EXTERNAL TOOLTIP STORE (0ms BLANK EXIT, 120ms BRIDGE + RELEASE GUARD!) ---
      let curActiveMod: PoleModuleId = p.workOpen ? null : tooltipShown();
      if (pointerDirty && p.introDone && !p.workOpen && !armDrag.engaged) {
        pointerDirty = false;
        if (tooltipGrabbed()) {
          clearBridgeGrace();
        } else {
          const hitTooltipEl = pointerOverTooltipEl || getOnTooltip();
          if (!hitTooltipEl) throwFromTooltip({ x: pointerClientX, y: pointerClientY });

          if (hitTooltipEl && !tooltipReleaseActive()) {
            clearBridgeGrace();
          } else {
            raycaster.setFromCamera(pointerNdc, camera);
            const hit = fastRaycastSigns();
            const hitMod = (hit?.object.userData.moduleId as PoleModuleId) ?? null;

            // Verbatim `51181` drag-release coasting guard: never prematurely close tooltip right after flinging cards!
            if (tooltipReleaseActive() && hitMod !== curActiveMod) {
              if (followTooltipRelease({ x: pointerClientX, y: pointerClientY })) {
                clearBridgeGrace();
                curActiveMod = p.workOpen ? null : tooltipShown();
              } else {
                clearTooltipRelease();
              }
            }

            if (!tooltipReleaseActive()) {
              if (hitMod) {
                if (curActiveMod === null && !pointerMovedSinceLastClose && hitMod === lastActiveBeforeNull) {
                  // Guard against retreating camera swinging back under a stationary cursor
                } else {
                  clearBridgeGrace();
                  clearTooltipRelease();
                  const signBox = projectScreenBox(getSignObj(hitMod), 0);
                  lastSignHitNorm = {
                    mod: hitMod,
                    across: (pointerClientX - (canvasLeft + signBox.x)) / Math.max(1, signBox.w),
                    down: (pointerClientY - (canvasTop + signBox.y)) / Math.max(1, signBox.h),
                  };
                  if (hitMod === 'work') {
                    setWorkSignRect({
                      left: canvasLeft + signBox.x,
                      top: canvasTop + signBox.y,
                      right: canvasLeft + signBox.x + signBox.w,
                      bottom: canvasTop + signBox.y + signBox.h,
                    });
                  }
                  if (curActiveMod !== hitMod) {
                    soundEngine.playHover(hitMod === 'work' ? 540 : hitMod === 'socials' ? 680 : 760);
                  }
                  if (hitMod !== 'mascot') {
                    // Verbatim `uE = 0.84s` hover cooldown right after closing Work so returning sign doesn't immediately re-pop tooltip
                    if (now - workPhys.workClosedAt >= 0.84) {
                      pointTooltip(hitMod);
                    }
                  } else if (curActiveMod !== null) {
                    leaveTooltip();
                  }
                  // Verbatim `uR`: pointer ONLY on `work` & `mascot`; `socials` & `status` keep native default cursor!
                  document.body.style.cursor = hitMod === 'work' || hitMod === 'mascot' ? 'pointer' : 'auto';

                  if (hitMod === 'mascot' && hit) {
                    const localPt = mascotGroup.worldToLocal(hit.point.clone());
                    feedMascotPat(mascotRig, localPt.x / 0.85, localPt.y / 0.85, now);
                  }
                  frameNeedsRender = true;
                }
              } else {
                document.body.style.cursor = 'auto';
                if (curActiveMod !== null) {
                  if (isInsideTooltipCorridor(pointerClientX, pointerClientY)) {
                    clearBridgeGrace();
                  } else if (isInsideSignBridge(pointerClientX, pointerClientY, curActiveMod)) {
                    const nowMs = performance.now();
                    if (!bridgeGraceStart) {
                      bridgeGraceStart = nowMs;
                      bridgeGraceTimer = window.setTimeout(() => {
                        bridgeGraceTimer = null;
                        pointerDirty = true;
                        sceneDirty = true;
                      }, 120);
                    }
                    if (nowMs - bridgeGraceStart >= 120) {
                      clearBridgeGrace();
                      lastSignHitNorm = null;
                      lastActiveBeforeNull = curActiveMod;
                      pointerMovedSinceLastClose = false;
                      leaveTooltip();
                      frameNeedsRender = true;
                    }
                  } else {
                    clearBridgeGrace();
                    lastSignHitNorm = null;
                    lastActiveBeforeNull = curActiveMod;
                    pointerMovedSinceLastClose = false;
                    leaveTooltip();
                    frameNeedsRender = true;
                  }
                }
              }
            }
          }
        }
        curActiveMod = p.workOpen ? null : tooltipShown();
      }

      // Mascot eye tracking (skipped during Work open transition & held in idle wink after return until cursor moves!)
      if (p.introDone && !p.workOpen && pointerClientX > -500 && pointerMovedSinceLastClose) {
        mascotGroup.updateMatrixWorld();
        mascotNormal.set(0, 0, 1).transformDirection(mascotGroup.matrixWorld).normalize();
        mascotCenterWorld.set(0, 0, 0).applyMatrix4(mascotGroup.matrixWorld);
        mascotPlane.setFromNormalAndCoplanarPoint(mascotNormal, mascotCenterWorld);
        raycaster.setFromCamera(pointerNdc, camera);
        if (raycaster.ray.intersectPlane(mascotPlane, mascotPlaneHit)) {
          const localLook = mascotGroup.worldToLocal(mascotPlaneHit.clone());
          const distFromCenter = Math.hypot(localLook.x, localLook.y);
          mascotRig.near = THREE.MathUtils.clamp(1 - (distFromCenter - 0.85) / 1.35, 0, 1);
          mascotRig.lookX = THREE.MathUtils.clamp(localLook.x / 1.1, -1, 1);
          mascotRig.lookY = THREE.MathUtils.clamp(-localLook.y / 1.1, -1, 1);
        }
      } else {
        mascotRig.near = 0;
      }

      if (curActiveMod !== lastActiveForTransitions) {
        const prevMod = lastActiveForTransitions;
        const nextMod = curActiveMod;
        lastActiveForTransitions = nextMod;
        frameNeedsRender = true;
        if (nextMod === 'socials') {
          triggerNudge('socials', pointerSpeedPx);
          socialsAnimActive = true;
          socialsAnimTime = 0;
        } else if (
          (nextMod === 'traffic-clock' || nextMod === 'traffic-music') &&
          prevMod !== 'traffic-clock' &&
          prevMod !== 'traffic-music'
        ) {
          triggerNudge('status', pointerSpeedPx);
        }
      }

      // --- 4. VERBATIM `hh` HOVER CAMERA FRAMING (`3_ifbp_bopq9q.js`: zoom 0.075, angle 1.9°, pan 0.1, reach 0.1, dur 0.8s, follow 0.99s) ---
      const isTraffic = curActiveMod === 'traffic-clock' || curActiveMod === 'traffic-music';
      const isWorkOpenCam = p.workOpen || p.launchingWork || workPhys.mode === 'releasing';
      const isWorkPressCam = !isWorkOpenCam && (workPhys.mode === 'pressing' || workPhys.mode === 'coiling');
      const focusKey: 'socials' | 'status' | 'workAhead' | null = !p.introDone
        ? null
        : isWorkOpenCam || isWorkPressCam
          ? 'workAhead'
          : curActiveMod === 'socials'
            ? 'socials'
            : isTraffic
              ? 'status'
              : curActiveMod === 'work'
                ? 'workAhead'
                : null;

      const focusObj =
        focusKey === 'socials'
          ? socialsGroup
          : focusKey === 'status'
            ? trafficGroup
            : focusKey === 'workAhead'
              ? workAnchor
              : null;

      let switchedSign = false;
      if (focusObj && focusKey !== camZoom.lastFocusKey) {
        switchedSign = camZoom.lastFocusKey !== null;
        camZoom.lastFocusKey = focusKey;
      }
      if (focusObj) {
        focusObj.updateMatrixWorld();
        tmpTargetCenter.set(0, 0, 0).applyMatrix4(focusObj.matrixWorld);
        if (camZoom.hasTarget) {
          if (camZoom.smoothTarget.distanceToSquared(tmpTargetCenter) > 1e-8) {
            const omega = 2 / 0.2; // duration / 4 = 0.8 / 4 = 0.2
            const r = omega * dt;
            const inv = 1 / (1 + r + 0.48 * r * r + 0.235 * r * r * r);
            tmpHs.subVectors(camZoom.smoothTarget, tmpTargetCenter);
            tmpHu.copy(camZoom.targetVel).addScaledVector(tmpHs, omega).multiplyScalar(dt);
            camZoom.targetVel.addScaledVector(tmpHu, -omega).multiplyScalar(inv);
            camZoom.smoothTarget.copy(tmpTargetCenter).add(tmpHs.add(tmpHu).multiplyScalar(inv));
          } else {
            camZoom.smoothTarget.copy(tmpTargetCenter);
            camZoom.targetVel.set(0, 0, 0);
          }
        } else {
          camZoom.smoothTarget.copy(tmpTargetCenter);
          camZoom.targetVel.set(0, 0, 0);
          camZoom.hasTarget = true;
        }
      }

      if (camZoom.hasTarget) {
        const prevStrength = camZoom.strength;
        const prevParX = camZoom.parallax.x;
        const prevParY = camZoom.parallax.y;
        const targetStrength = isWorkOpenCam ? 1.85 : isWorkPressCam ? 1.25 : focusKey !== null ? 1.0 : 0.0;
        let targetParX = 0;
        let targetParY = 0;
        if (focusKey && !isWorkOpenCam) {
          if (!camZoom.hasAnchor) {
            camera.updateMatrixWorld();
            tmpProj.copy(camZoom.smoothTarget).project(camera);
            camZoom.anchorNdc.set(tmpProj.x, tmpProj.y);
            camZoom.hasAnchor = true;
          }
          if (tooltipGrabbed()) {
            // Hold camera framing steady while user actively drags cards inside Socials popover!
            targetParX = camZoom.parallax.x;
            targetParY = camZoom.parallax.y;
          } else {
            if (switchedSign) camZoom.clampAnchor = true;
            if (camZoom.clampAnchor) {
              camZoom.anchorNdc.x = THREE.MathUtils.clamp(camZoom.anchorNdc.x, pointerNdc.x - 0.1, pointerNdc.x + 0.1);
              camZoom.anchorNdc.y = THREE.MathUtils.clamp(camZoom.anchorNdc.y, pointerNdc.y - 0.1, pointerNdc.y + 0.1);
            }
            targetParX = THREE.MathUtils.clamp((pointerNdc.x - camZoom.anchorNdc.x) / 0.1, -1, 1);
            targetParY = THREE.MathUtils.clamp((pointerNdc.y - camZoom.anchorNdc.y) / 0.1, -1, 1);
          }
        }

        const strengthTau = isWorkOpenCam ? 0.72 * 0.8 : isWorkPressCam ? 0.55 * 0.8 : 0.8;
        const nextStrength = camZoom.strength + (targetStrength - camZoom.strength) * expApproach(strengthTau, dt);
        camZoom.strength = Math.abs(targetStrength - nextStrength) < 1e-4 ? targetStrength : nextStrength;
        const followAlpha = expApproach(0.99, dt);
        const nextParX = camZoom.parallax.x + (targetParX - camZoom.parallax.x) * followAlpha;
        const nextParY = camZoom.parallax.y + (targetParY - camZoom.parallax.y) * followAlpha;
        camZoom.parallax.x = Math.abs(targetParX - nextParX) < 1e-4 ? targetParX : nextParX;
        camZoom.parallax.y = Math.abs(targetParY - nextParY) < 1e-4 ? targetParY : nextParY;

        const camMoved =
          Math.abs(camZoom.strength - prevStrength) > 1e-5 ||
          Math.abs(camZoom.parallax.x - prevParX) > 1e-5 ||
          Math.abs(camZoom.parallax.y - prevParY) > 1e-5 ||
          camZoom.targetVel.lengthSq() > 1e-8;

        const settled =
          targetStrength === 0 &&
          Math.abs(camZoom.strength) < 1e-4 &&
          Math.abs(camZoom.parallax.x) < 1e-4 &&
          Math.abs(camZoom.parallax.y) < 1e-4;

        if (settled) {
          camZoom.strength = 0;
          camZoom.parallax.set(0, 0);
          camZoom.hasTarget = false;
          camZoom.hasAnchor = false;
          camZoom.clampAnchor = false;
          camZoom.lastFocusKey = null;
          camZoom.targetVel.set(0, 0, 0);
          camera.near = baseNear;
          camera.far = baseFar;
          camera.updateProjectionMatrix();
          frameNeedsRender = true;
        } else {
          const j = THREE.MathUtils.degToRad(1.9) * camZoom.strength;
          camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
          camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
          tmpQuatA.setFromAxisAngle(camUp, -camZoom.parallax.x * j);
          tmpQuatB.setFromAxisAngle(camRight, camZoom.parallax.y * j);
          tmpQuatA.multiply(tmpQuatB);

          tmpHe.subVectors(camera.position, camZoom.smoothTarget).applyQuaternion(tmpQuatA);
          tmpHt.copy(tmpHe).multiplyScalar(1 - 0.075 * camZoom.strength);
          camera.position.copy(camZoom.smoothTarget).add(tmpHt);
          camera.quaternion.premultiply(tmpQuatA);

          const panAmt = 0.1 * camZoom.strength;
          camera.position.addScaledVector(camRight, camZoom.parallax.x * panAmt);
          camera.position.addScaledVector(camUp, camZoom.parallax.y * panAmt);

          const dist = tmpHt.length();
          camera.near = Math.max(0.05, dist - 25);
          camera.far = dist + 25;
          camera.updateProjectionMatrix();
          if (camMoved) frameNeedsRender = true;
        }
      }

      // --- 5. COUPLE `InteractiveCheckerboard` ---
      camera.updateMatrixWorld();
      camera.getWorldDirection(camForward);
      camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      refMiddle.copy(camera.position).addScaledVector(camForward, camera.position.length() + checkerDepth);
      refSide.copy(refMiddle).add(camRight);

      pMid.copy(refMiddle).project(camera);
      pSide.copy(refSide).project(camera);
      const rx = ((pMid.x + 1) * 0.5) * vpW;
      const ry = ((1 - pMid.y) * 0.5) * vpH;
      const sx = ((pSide.x + 1) * 0.5) * vpW;
      const sy = ((1 - pSide.y) * 0.5) * vpH;
      const span = Math.max(1, Math.hypot(sx - rx, sy - ry));

      if (!baseCheckerFrom && p.introDone && camZoom.strength < 0.001) {
        baseCheckerFrom = { x: rx, y: ry };
        baseCheckerSpan = span;
      }

      const introSpinPx = !p.introDone ? poleRotY * checkerSpin : 0;
      const isWide = vpW >= 1200 || (vpW >= 1024 && vpW > vpH);
      const sig = p.checkerSignalRef.current;
      sig.x = (baseCheckerFrom ? rx - baseCheckerFrom.x : 0) + introSpinPx;
      sig.y = baseCheckerFrom ? ry - baseCheckerFrom.y : 0;
      sig.scale = baseCheckerFrom ? Math.max(0.6, Math.min(3, span / baseCheckerSpan)) : 1 / zoomMul;
      sig.originX = (baseCheckerFrom ? baseCheckerFrom.x : vpW * 0.75) - (isWide ? vpW / 2 : 0);
      sig.originY = baseCheckerFrom ? baseCheckerFrom.y : vpH * 0.5;
      // Drive InteractiveCheckerboard synchronously inside the single rAF (`placeBackdrop` architecture!)
      sig.step?.(dt);

      // --- 6. ARM DRAG, HINGE SWING & WORK PRESS SPRINGS ---
      if (p.introDone) {
        const stepArmSpring = (
          arm: typeof armDrag.left,
          held: boolean,
          hingeOmega: number,
          hingeZeta: number,
          hingeCarry: number,
          hingeMaxDeg: number
        ) => {
          const omega = held ? 34 : 7.5;
          const zeta = held ? 1.0 : 0.78;
          const prevVel = arm.vel;
          const acc = omega * omega * (arm.target - arm.pos) - 2 * zeta * omega * arm.vel;
          arm.vel += acc * dt;
          arm.pos += arm.vel * dt;

          const armAccel = (arm.vel - prevVel) / Math.max(dt, 0.001);
          const hAcc =
            -hingeOmega * hingeOmega * arm.hingeAng -
            2 * hingeZeta * hingeOmega * arm.hingeVel +
            hingeCarry * armAccel * 0.06;
          arm.hingeVel += hAcc * dt;
          arm.hingeAng = THREE.MathUtils.clamp(
            arm.hingeAng + arm.hingeVel * dt,
            -THREE.MathUtils.degToRad(hingeMaxDeg),
            THREE.MathUtils.degToRad(hingeMaxDeg)
          );
        };

        if (armDrag.activeSide !== 'left') armDrag.left.target = focusKey === 'status' ? 0.1 : 0;
        if (armDrag.activeSide !== 'right') armDrag.right.target = focusKey === 'socials' ? -0.1 : 0;

        stepArmSpring(armDrag.left, armDrag.activeSide === 'left' && armDrag.engaged, 9.5, 0.24, 0.55, 26);
        stepArmSpring(armDrag.right, armDrag.activeSide === 'right' && armDrag.engaged, 17, 0.3, -0.5, 12);

        let sympWave = 0;
        if (workPhys.mode === 'releasing') {
          const P = workPhys.strength * Math.exp(-5.4 * workPhys.t);
          sympWave = THREE.MathUtils.degToRad(2.4) * P * Math.sin((2 * Math.PI * workPhys.t) / 0.56);
        }
        const socNudge = evalNudge(nudgeState.socials, dt);
        const statNudge = evalNudge(nudgeState.status, dt);

        leftArmPivot.rotation.y = THREE.MathUtils.degToRad(29) + socNudge + sympWave + armDrag.left.pos * 0.22;
        rightArmPivot.rotation.y = THREE.MathUtils.degToRad(-25) + statNudge - sympWave + armDrag.right.pos * 0.22;
        socialsHinge.rotation.x = THREE.MathUtils.clamp(-socNudge * 0.55 + armDrag.left.hingeAng, -0.45, 0.45);
        trafficBracket.rotation.z = THREE.MathUtils.clamp(armDrag.right.hingeAng, -0.22, 0.22);

        if (workPhys.mode === 'pressing' || workPhys.mode === 'coiling') {
          const tau = workPhys.mode === 'coiling' ? 0.036 : 0.082;
          workPhys.strength += (1 - workPhys.strength) * (1 - Math.exp(-dt / tau));
          workPhys.tiltX += (workPhys.targetTiltX - workPhys.tiltX) * (1 - Math.exp(-dt / 0.04));
          workPhys.tiltY += (workPhys.targetTiltY - workPhys.tiltY) * (1 - Math.exp(-dt / 0.04));
          const r = workPhys.strength;
          workGroup.scale.set(1 - 0.1 * r, 1 - 0.125 * r, 1 - 0.45 * r);
          workGroup.position.set(0, 0, -0.055 * r);
          workGroup.rotation.set(0.1 * workPhys.tiltY * r, 0.12 * workPhys.tiltX * r, 0);

          // Exact `hN` coil-to-release threshold: `r >= 0.78` fires juicy pop-out + `openWorkView`!
          if (workPhys.mode === 'coiling' && workPhys.strength >= 0.78) {
            workPhys.mode = 'releasing';
            workPhys.t = 0;
            setWorkPressingStore(false);
            p.onClickModule('work');
          }
        } else if (workPhys.mode === 'releasing' || workPhys.mode === 'cancelled') {
          const isRel = workPhys.mode === 'releasing';
          workPhys.t += dt;
          const T = workPhys.t;
          const R = isRel ? 7.8 : 8.5;
          const F = (2 * Math.PI * T) / 0.36;
          const E = workPhys.strength * Math.exp(-R * T);
          const L = E * (Math.cos(F) - (isRel ? 0.95 : 0.7) * Math.sin(F));
          const B = (isRel ? 0.2 : 0.15) * workPhys.strength * Math.exp(-0.78 * R * T) * Math.sin(0.9 * F);
          const D = isRel ? 1 + 0.55 * (1 - Math.exp(-4.5 * T)) : 1;
          const zRot = isRel ? 0.24 * (1 - Math.exp(-5 * T)) : 0;
          const zPos = isRel ? 0.32 * (1 - Math.exp(-5 * T)) : 0;

          workGroup.scale.set(
            (1 - (isRel ? 0.11 : 0.1) * L) * D,
            (1 - (isRel ? 0.135 : 0.125) * L) * D,
            (1 - (isRel ? 0.48 : 0.45) * L) * (isRel ? 1 + 0.25 * (D - 1) : 1)
          );
          workGroup.position.set(0, 0, -(isRel ? 0.06 : 0.055) * L + zPos);
          workGroup.rotation.set(0.58 * B + 0.1 * workPhys.tiltY * L, B + 0.12 * workPhys.tiltX * L + zRot, 0);

          if (T > 1.2 && !p.launchingWork && !p.workOpen) {
            workPhys.mode = 'idle';
            workPhys.strength = 0;
            workGroup.scale.set(1, 1, 1);
            workGroup.position.set(0, 0, 0);
            workGroup.rotation.set(0, 0, 0);
          }
        } else if (workPhys.mode === 'returning') {
          // Exact `WORK_TIMING.close.catchDelay = 0.5s`: sign sits still until returning briefcase lands, then catches with damped bounce!
          workPhys.t += dt;
          const e = Math.max(0, workPhys.t - 0.5);
          if (e <= 0) {
            workGroup.scale.set(1, 1, 1);
            workGroup.position.set(0, 0, 0);
            workGroup.rotation.set(0, 0, 0);
          } else {
            const env = 0.52 * Math.exp(-8.5 * e);
            const r = env * Math.sin((2 * Math.PI * e) / 0.36);
            workGroup.scale.set(1 - 0.14 * r, 1 - 0.18 * r, 1 - 0.55 * r);
            workGroup.position.set(0, 0, -0.065 * r);
            workGroup.rotation.set(0.11 * r, -0.14 * r, 0);
            if (env < 0.002) {
              workPhys.mode = 'idle';
              workGroup.scale.set(1, 1, 1);
              workGroup.position.set(0, 0, 0);
              workGroup.rotation.set(0, 0, 0);
            }
          }
        } else {
          workGroup.scale.set(1, 1, 1);
          workGroup.position.set(0, 0, 0);
          workGroup.rotation.set(0, 0, 0);
        }
        if (Math.abs(armDrag.left.pos) > 1e-4 || Math.abs(armDrag.left.vel) > 1e-4 || Math.abs(armDrag.left.hingeAng) > 1e-4 ||
            Math.abs(armDrag.right.pos) > 1e-4 || Math.abs(armDrag.right.vel) > 1e-4 || Math.abs(armDrag.right.hingeAng) > 1e-4 ||
            nudgeState.socials.active || nudgeState.status.active) {
          frameNeedsRender = true;
        }
      }

      // --- 7. MASCOT SPRING + 0-MB/s STATIC PLATE + TINY DIRTY-ONLY FACE OVERLAY! ---
      {
        const SUB = 1 / 240;
        let rem = dt;
        while (rem > 0) {
          const step = Math.min(rem, SUB);
          rem -= step;

          if (!mascotPhys.flipping) {
            const sinceTap = now - mascotPhys.lastTapTime;
            const decayTarget = sinceTap < 0.48 ? 0.82 * mascotPhys.total : 0;
            mascotPhys.pushed += (decayTarget - mascotPhys.pushed) * (1 - Math.exp(-step / 0.085));
          }

          const targetAng = mascotPhys.flipping ? mascotPhys.flipTarget : mascotPhys.pushed;
          const a = (2 * Math.PI) / mascotPhys.period;
          const diff = THREE.MathUtils.clamp(targetAng - mascotPhys.angle, -5, 5);
          mascotPhys.speed += (a * a * diff - 2 * mascotPhys.damping * a * mascotPhys.speed) * step;
          mascotPhys.angle += mascotPhys.speed * step;

          if (mascotPhys.flipping) {
            if (Math.abs(mascotPhys.angle) >= mascotPhys.dizzyAt) {
              mascotPhys.dizzyAt += Math.PI * 2;
              mascotRig.dizzyStart = now;
              mascotRig.dizzyActive = true;
              soundEngine.playDizzy();
            }
            if (Math.abs(mascotPhys.flipTarget - mascotPhys.angle) < 0.015 && Math.abs(mascotPhys.speed) < 0.15) {
              mascotPhys.flipping = false;
              mascotPhys.angle = 0;
              mascotPhys.speed = 0;
              mascotPhys.pushed = 0;
              mascotPhys.total = 0;
              mascotPhys.period = 0.32;
              mascotPhys.damping = 0.68;
            }
          }
        }
        const sinceTap = now - mascotPhys.lastTapTime;
        const shudder =
          sinceTap < 0.35
            ? THREE.MathUtils.degToRad(0.8) * mascotPhys.shudderWay * Math.exp(-sinceTap / 0.06) * Math.sin(14 * sinceTap * Math.PI * 2)
            : 0;
        mascotPivot.rotation.y = mascotPhys.angle + shudder;
        if (mascotPhys.flipping || Math.abs(mascotPhys.angle) > 1e-4 || Math.abs(mascotPhys.speed) > 1e-4 || sinceTap < 0.36) {
          frameNeedsRender = true;
        }
      }

      if (mascotStaticDirty) {
        mascotStaticDirty = false;
        drawStaticMascotPlate(live.mascotStatic.ctx, 1632, 1632);
        live.mascotStatic.tex.needsUpdate = true;
        frameNeedsRender = true;
      }

      if (!p.workOpen) {
        if (p.config.mascotStyle === 'minimal') {
          if (mascotRig.lastFingerprint !== 'minimal') {
            mascotRig.lastFingerprint = 'minimal';
            drawMinimalTemplateMascot(live.mascotFace.ctx, 512, 548);
            live.mascotFace.tex.needsUpdate = true;
            frameNeedsRender = true;
          }
        } else if (workPhys.mode !== 'returning' || mascotRig.lastFingerprint === '') {
          // Verbatim `3_ifbp_bopq9q.js @ 241886`: pause background mascot 60fps canvas redraw/upload when another tooltip (e.g. Socials) is open!
          const otherTooltipOpen = curActiveMod !== null && curActiveMod !== 'mascot';
          const mascotActive = mascotPhys.flipping || Math.abs(mascotPhys.speed) > 0.05 || mascotRig.dizzyActive;
          if (!otherTooltipOpen || mascotActive || mascotRig.lastFingerprint === '') {
            stepMascotRig(mascotRig, dt, now, mascotPhys.speed);
            const faceFp = getMascotFaceFingerprint(mascotRig, now);
            if (faceFp !== mascotRig.lastFingerprint) {
              mascotRig.lastFingerprint = faceFp;
              drawLiveMascotMark(live.mascotFace.ctx, 512, 548, mascotRig, now);
              live.mascotFace.tex.needsUpdate = true;
              frameNeedsRender = true;
            }
          }
        }
      }

      // --- 8. SPOTLIGHT DESATURATION ---
      const desatAlpha = expApproach(0.35, dt);
      const hasFocus = focusKey !== null;
      const setD = (m: THREE.ShaderMaterial, targetVal: number) => {
        const cur = m.uniforms.uDesat.value as number;
        if (cur === targetVal) return;
        const next = Math.abs(targetVal - cur) < 0.001 ? targetVal : cur + (targetVal - cur) * desatAlpha;
        m.uniforms.uDesat.value = next;
        frameNeedsRender = true;
      };

      const dMascot = hasFocus ? 1 : 0;
      const dSocials = hasFocus && focusKey !== 'socials' ? 1 : 0;
      const dWork = hasFocus && focusKey !== 'workAhead' ? 1 : 0;
      const dTraffic = hasFocus && focusKey !== 'status' ? 1 : 0;
      const dPole = hasFocus ? 1 : 0;

      setD(mascotMat, dMascot);
      setD(mascotFaceOverlayMat, dMascot);
      setD(mascotOutlineMat, dMascot);
      setD(socialsMat, dSocials);
      setD(socialsOutlineMat, dSocials);
      setD(workHexMat, dWork);
      setD(workPlateMat, dWork);
      setD(workOutlineMat, dWork);
      setD(trafficBaseFaceMat, dTraffic);
      setD(trafficModuleFaceMat, dTraffic);
      setD(trafficShellMat, dTraffic);
      setD(cableMat, dTraffic);
      setD(cableOutlineMat, dTraffic);
      setD(screwHeadMat, dTraffic);
      setD(screwSlotMat, dTraffic);
      setD(trafficOutlineMat, dTraffic);
      setD(trafficOffsetOutlineMat, dTraffic);
      setD(poleMat, dPole);
      setD(armMat, dPole);
      setD(poleOutlineMat, dPole);
      setD(poleOffsetOutlineMat, dPole);
      setD(collarOutlineMat, dPole);
      setD(clockLensMat, dTraffic);
      setD(weatherLensMat, dTraffic);
      setD(musicLensMat, dTraffic);

      for (const m of stickerMatsByGroup.pole) setD(m, dPole);
      for (const m of stickerMatsByGroup.mascot) setD(m, dMascot);
      for (const m of stickerMatsByGroup.socials) setD(m, dSocials);
      for (const m of stickerMatsByGroup.work) setD(m, dWork);
      for (const m of stickerMatsByGroup.traffic) setD(m, dTraffic);

      // --- 9. SOCIALS CHOREOGRAPHY (1024×305 4× lighter upload during 1.56s sweep; crisp 2048×611 full applyDepth at rest!) ---
      if (socialsAnimActive) {
        socialsAnimTime += dt;
        frameNeedsRender = true;
        if (socialsAnimTime >= SOCIALS_ANIM_DURATION) {
          socialsAnimActive = false;
          socialsAnimTime = 0;
          socialsMat.uniforms.uMap.value = live.socials.tex;
          if (socialsTexDirty) {
            socialsTexDirty = false;
            drawSocialsPlate(live.socials.ctx, 2048, 611, loadedSvgs, 0, false);
            live.socials.tex.needsUpdate = true;
          }
        } else {
          socialsMat.uniforms.uMap.value = live.socialsAnim.tex;
          drawSocialsPlate(live.socialsAnim.ctx, 1024, 305, loadedSvgs, socialsAnimTime, true);
          live.socialsAnim.tex.needsUpdate = true;
        }
      } else if (socialsTexDirty) {
        socialsTexDirty = false;
        socialsMat.uniforms.uMap.value = live.socials.tex;
        drawSocialsPlate(live.socials.ctx, 2048, 611, loadedSvgs, 0, false);
        live.socials.tex.needsUpdate = true;
        frameNeedsRender = true;
      }

      // --- 10. WORK AHEAD VERBATIM 60 FPS CONTINUOUS WALK + GPU `applyDepth` (`3_ifbp_bopq9q.js @ 234900` + `oR()`) ---
      const walkFrozen =
        workPhys.mode === 'coiling' || workPhys.mode === 'releasing' || p.launchingWork || p.workOpen;
      const workHov = curActiveMod === 'work' && !walkFrozen;
      let workIsMoving = false;

      if (!walkFrozen) {
        if (workHov) {
          walkStopping = false;
          walkSpeed += (1.0 - walkSpeed) * (1 - Math.exp(-dt / 0.18));
          walkCycles += walkSpeed * dt;
          workIsMoving = true;
        } else if (walkSpeed > 0.01 && !walkStopping) {
          walkStopping = true;
          walkStopStart = now;
          walkStopFrom = walkCycles;
          const frac = walkCycles - Math.floor(walkCycles);
          if (frac < 0.3 && walkSpeed < 0.6) {
            walkStopTo = Math.floor(walkCycles);
            walkStopDur = 0.3;
          } else {
            walkStopTo = Math.ceil(walkCycles);
            walkStopDur = Math.max(0.18, (2 * (walkStopTo - walkCycles)) / Math.max(walkSpeed, 0.6));
          }
        }

        if (walkStopping) {
          const u = Math.min(1, (now - walkStopStart) / walkStopDur);
          const delta = walkStopTo - walkStopFrom;
          if (delta < 0) {
            // Verbatim rewind smoothstep (`e*e*(3 - 2*e)`)
            const ease = u * u * (3 - 2 * u);
            walkCycles = walkStopFrom + delta * ease;
            walkSpeed = Math.max(0, Math.abs((6 * u * (1 - u) * delta) / walkStopDur));
          } else {
            // Verbatim forward settle `1 - (1 - e)^2` with live decaying velocity for seamless re-hover!
            const ease = 1 - (1 - u) * (1 - u);
            walkCycles = walkStopFrom + delta * ease;
            walkSpeed = Math.max(0, ((2 * delta) / walkStopDur) * (1 - u));
          }
          if (u >= 1) {
            walkStopping = false;
            walkSpeed = 0;
            walkCycles = 0;
            workIsMoving = false;
            workHexTexDirty = true; // Bake clean exact phase = 0 rest frame
          } else {
            workIsMoving = true;
          }
        }
      }

      const hideBag = p.launchingWork || externalBagOut;
      if (workIsMoving || workHexTexDirty || lastWorkStatic !== !hideBag) {
        workHexTexDirty = false;
        lastWorkStatic = !hideBag;
        const [bx, by] = gpuWorkHexBaker.bake(loadedSvgs, walkCycles, hideBag);
        liveBagOffsetX = bx;
        liveBagOffsetY = by;
        frameNeedsRender = true;
      }

      // --- 11. VERBATIM PURE-GPU LED LAMP PIPELINE (`lampCells` -> `lampDots` -> `blur` -> `lampComposite`: ZERO getImageData!) ---
      // Pause live LED baking during Work open/return transitions (`workPhys.mode !== 'idle'`) or active tooltip drag (`tooltipGrabbed()`)!
      if (!p.workOpen && workPhys.mode === 'idle' && !tooltipGrabbed()) {
        // Verbatim `3_ifbp_bopq9q.js @ 220949`: true wall-clock 0.5 Hz colon blink (`getSeconds() % 2 === 0`, 1s on / 1s off!)
        const colonOn = new Date().getSeconds() % 2 === 0;
        const clockKey = `${p.weather.timeString}|${colonOn ? 1 : 0}`;
        if (clockKey !== lastClockKey) {
          lastClockKey = clockKey;
          drawClockMask(gpuClockLamp.maskCtx, 736, 736, p.weather.timeString, colonOn);
          gpuLampBaker.bake(gpuClockLamp);
          frameNeedsRender = true;
        }

        // Verbatim `3_ifbp_bopq9q.js @ 229552`: halve background lamp bake rate when a non-status popover (e.g. Socials) is open!
        const lampBgThrottle = curActiveMod !== null && !isTraffic ? 0.5 : 1.0;

        const weatherStep = Math.floor(now * 10 * lampBgThrottle);
        if (weatherStep !== lastWeatherStep) {
          lastWeatherStep = weatherStep;
          drawWeatherMask(gpuWeatherLamp.maskCtx, 256, 256, loadedSvgs, now, p.weather.condition);
          gpuLampBaker.bake(gpuWeatherLamp);
          frameNeedsRender = true;
        }

        // Verbatim: hover never kills the music marquee; only active preview playback switches to equalizer bars!
        const mLevel: 0 | 1 | 2 = p.musicPlaying ? 2 : 0;
        const musicStep = Math.floor(now * 18 * lampBgThrottle);
        if (musicStep !== lastMusicStep) {
          lastMusicStep = musicStep;
          drawMusicMask(gpuMusicLamp.maskCtx, 380, 380, now, p.config.music.marqueeText, mLevel);
          gpuLampBaker.bake(gpuMusicLamp);
          frameNeedsRender = true;
        }
      }

      if (frameNeedsRender) {
        root.updateMatrixWorld(true);
        for (let i = 0; i < casterObjects.length; i++) {
          casterMatrices[i].copy(casterObjects[i].matrixWorld).invert();
        }

        // Dynamic Scissor Rect (`tt`/`tr` architecture): uses cached 8-corner `rootLocalBox` (ZERO 80k-vertex traversal per frame!),
        // NEVER clips `Socials` arrow tip at 16:10 / 1200px while still cutting 4× MSAA bandwidth by ~2×!
        const isWideNow = vpW >= 1200 || (vpW >= 1024 && vpW > vpH);
        const useDynamicScissor = p.introDone && isWideNow && !p.workOpen && dbSize.x > 100 && dbSize.y > 100;
        let scX = 0;
        if (useDynamicScissor) {
          const rootBox = projectRootScissorBox(64);
          const curLeftPx = Math.max(0, Math.floor((rootBox.x / Math.max(vpW, 1)) * dbSize.x));
          scX = Math.min(curLeftPx, prevScissorX);
          prevScissorX = curLeftPx;
        } else {
          prevScissorX = 0;
        }
        const scW = dbSize.x - scX;
        const scH = dbSize.y;

        // Verbatim `3_ifbp_bopq9q.js` `eG`: render 3D into 4× MSAA FBO, resolve, hardware `gl.blitFramebuffer(..., NEAREST)`, then invalidate!
        renderer.setRenderTarget(msaaTarget);
        if (useDynamicScissor && scX > 0) {
          if (!wasScissored) {
            renderer.setScissorTest(false);
            renderer.clear();
            wasScissored = true;
          }
          renderer.setScissorTest(true);
          renderer.setScissor(scX, 0, scW, scH);
        } else {
          wasScissored = false;
          renderer.setScissorTest(false);
        }
        renderer.render(scene, camera);
        renderer.setScissorTest(false);
        renderer.setRenderTarget(null);

        const gl2 = renderer.getContext() as WebGL2RenderingContext;
        const rtProps = renderer.properties.get(msaaTarget) as { __webglFramebuffer?: WebGLFramebuffer } | undefined;
        if (renderer.capabilities.isWebGL2 && rtProps?.__webglFramebuffer && dbSize.x > 0 && dbSize.y > 0) {
          renderer.state.setScissorTest(false);
          gl2.bindFramebuffer(gl2.READ_FRAMEBUFFER, rtProps.__webglFramebuffer);
          gl2.bindFramebuffer(gl2.DRAW_FRAMEBUFFER, null);
          gl2.blitFramebuffer(scX, 0, dbSize.x, scH, scX, 0, dbSize.x, scH, gl2.COLOR_BUFFER_BIT, gl2.NEAREST);
          gl2.invalidateFramebuffer(gl2.READ_FRAMEBUFFER, [gl2.COLOR_ATTACHMENT0, gl2.DEPTH_STENCIL_ATTACHMENT]);
          gl2.bindFramebuffer(gl2.READ_FRAMEBUFFER, null);
          renderer.state.bindFramebuffer(gl2.FRAMEBUFFER, null);
        } else {
          renderer.render(blitScene, blitCam);
        }

        // Imperative GPU anchor sync via external `tooltipStore` (`0` React setState calls on `UnifiedStage`!)
        if (p.introDone && !p.workOpen) {
          const nextSoc = projectToScreen(socialsGroup, -0.3, 0.25);
          const nextClk = projectToScreen(clockAnchorObj, 0.34, 0.05);
          const nextMus = projectToScreen(musicAnchorObj, 0.05, -0.34);
          const moved =
            Math.abs(nextSoc.x - lastAnchors.socials.x) >= 0.15 ||
            Math.abs(nextSoc.y - lastAnchors.socials.y) >= 0.15 ||
            Math.abs(nextClk.x - lastAnchors.trafficClock.x) >= 0.15 ||
            Math.abs(nextClk.y - lastAnchors.trafficClock.y) >= 0.15 ||
            Math.abs(nextMus.x - lastAnchors.trafficMusic.x) >= 0.15 ||
            Math.abs(nextMus.y - lastAnchors.trafficMusic.y) >= 0.15;
          if (moved) {
            lastAnchors = {
              socials: nextSoc,
              trafficClock: nextClk,
              trafficMusic: nextMus,
            };
            updateTooltipAnchors(lastAnchors);
          }
          if (curActiveMod === 'work') {
            const wb = projectScreenBox(workAnchor, 0);
            setWorkSignRect({
              left: canvasLeft + wb.x,
              top: canvasTop + wb.y,
              right: canvasLeft + wb.x + wb.w,
              bottom: canvasTop + wb.y + wb.h,
            });
          }
        }
      }

      raf = requestAnimationFrame(animate);
    };

    raf = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      clearBridgeGrace();
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', onWinResize);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      document.documentElement.removeEventListener('mouseleave', onWindowPointerLeave);
      window.removeEventListener('keydown', onWindowKeyDown);
      window.removeEventListener('click', onClick);
      document.body.style.cursor = 'auto';
      gpuWorkHexBaker.dispose();
      gpuLampBaker.dispose();
      msaaTarget.dispose();
      blitGeo.dispose();
      blitMat.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div
      style={{
        opacity: props.workOpen ? 0 : 1,
        visibility: props.workOpen ? 'hidden' : 'visible',
        transition: props.workOpen
          ? 'opacity 0.38s cubic-bezier(0.22, 1, 0.36, 1) 0.14s, visibility 0s linear 0.56s'
          : 'opacity 0.44s cubic-bezier(0.22, 1, 0.36, 1) 0.12s, visibility 0s linear 0s',
      }}
      className="pointer-events-none fixed inset-0 z-[5]"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
      <IntroOverlay ref={introOverlayRef} />
    </div>
  );
};
