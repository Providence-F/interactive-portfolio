import * as THREE from 'three';

/**
 * 1:1 Verbatim port of teki.gg's Display-P3 wide-gamut color pipeline (modules 94007, 65710, 96647):
 * - Registers DisplayP3ColorSpace ("display-p3") & LinearDisplayP3ColorSpace ("display-p3-linear") on THREE.ColorManagement
 * - Sets THREE.ColorManagement.workingColorSpace = "display-p3-linear"
 * - Patches THREE.Color.prototype.{setHex, setStyle, setColorName, getHex, getHexString, getStyle} to default to Display-P3
 * - Exports cssColor() & getP3Context2D() so 2D canvases and CSS accents match teki.gg's exact wide-gamut colors!
 */

export const DisplayP3ColorSpace = 'display-p3' as THREE.ColorSpace;
export const LinearDisplayP3ColorSpace = 'display-p3-linear' as THREE.ColorSpace;

const P3_PRIMARIES: [number, number, number, number, number, number] = [0.68, 0.32, 0.265, 0.69, 0.15, 0.06];
const P3_LUMA: [number, number, number] = [0.2289, 0.6917, 0.0793];
const D65_WHITE: [number, number] = [0.3127, 0.329];

const P3_TO_XYZ = new THREE.Matrix3().set(
  0.4865709, 0.2656677, 0.1982173,
  0.2289746, 0.6917385, 0.0792869,
  0.0, 0.0451134, 1.0439444
);

const XYZ_TO_P3 = new THREE.Matrix3().set(
  2.4934969, -0.9313836, -0.4027108,
  -0.829489, 1.7626641, 0.0236247,
  0.0358458, -0.0761724, 0.9568845
);

export const DisplayP3ColorSpaceImpl = {
  primaries: P3_PRIMARIES,
  whitePoint: D65_WHITE,
  transfer: THREE.SRGBTransfer,
  toXYZ: P3_TO_XYZ,
  fromXYZ: XYZ_TO_P3,
  luminanceCoefficients: P3_LUMA,
  outputColorSpaceConfig: { drawingBufferColorSpace: DisplayP3ColorSpace },
};

export const LinearDisplayP3ColorSpaceImpl = {
  primaries: P3_PRIMARIES,
  whitePoint: D65_WHITE,
  transfer: THREE.LinearTransfer,
  toXYZ: P3_TO_XYZ,
  fromXYZ: XYZ_TO_P3,
  luminanceCoefficients: P3_LUMA,
  workingColorSpaceConfig: { unpackColorSpace: THREE.SRGBColorSpace },
  outputColorSpaceConfig: { drawingBufferColorSpace: DisplayP3ColorSpace },
};

let initialized = false;

export function initDisplayP3ColorManagement() {
  if (initialized) return;
  initialized = true;

  const cm = THREE.ColorManagement as unknown as {
    define?: (spaces: Record<string, unknown>) => void;
    spaces?: Record<string, unknown>;
    workingColorSpace: string;
  };

  if (typeof cm.define === 'function') {
    cm.define({
      [DisplayP3ColorSpace]: DisplayP3ColorSpaceImpl,
      [LinearDisplayP3ColorSpace]: LinearDisplayP3ColorSpaceImpl,
    });
  } else if (cm.spaces) {
    cm.spaces[DisplayP3ColorSpace] = DisplayP3ColorSpaceImpl;
    cm.spaces[LinearDisplayP3ColorSpace] = LinearDisplayP3ColorSpaceImpl;
  }

  cm.workingColorSpace = LinearDisplayP3ColorSpace;

  const proto = THREE.Color.prototype;
  const origSetHex = proto.setHex;
  const origSetStyle = proto.setStyle;
  const origSetColorName = proto.setColorName;
  const origGetHex = proto.getHex;
  const origGetHexString = proto.getHexString;
  const origGetStyle = proto.getStyle;

  proto.setHex = function (hex: number, colorSpace: THREE.ColorSpace = DisplayP3ColorSpace) {
    return origSetHex.call(this, hex, colorSpace);
  };
  proto.setStyle = function (style: string, colorSpace: THREE.ColorSpace = DisplayP3ColorSpace) {
    return origSetStyle.call(this, style, colorSpace);
  };
  proto.setColorName = function (style: string, colorSpace: THREE.ColorSpace = DisplayP3ColorSpace) {
    return origSetColorName.call(this, style, colorSpace);
  };
  proto.getHex = function (colorSpace: THREE.ColorSpace = DisplayP3ColorSpace) {
    return origGetHex.call(this, colorSpace);
  };
  proto.getHexString = function (colorSpace: THREE.ColorSpace = DisplayP3ColorSpace) {
    return origGetHexString.call(this, colorSpace);
  };
  proto.getStyle = function (colorSpace: THREE.ColorSpace = DisplayP3ColorSpace) {
    return origGetStyle.call(this, colorSpace);
  };
}

// Run immediately on module import so every THREE.Color created afterwards uses Display-P3!
initDisplayP3ColorManagement();

let supportsCssP3: boolean | undefined;

function parseChannel(token: string): number {
  const s = token.trim();
  return s.endsWith('%')
    ? Math.min(Math.max(parseFloat(s) / 100, 0), 1)
    : Math.min(Math.max(parseFloat(s) / 255, 0), 1);
}

export function parseCssRgb(input: string): { r: number; g: number; b: number } | null {
  const s = input.trim();
  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : { r: r / 255, g: g / 255, b: b / 255 };
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : { r: r / 255, g: g / 255, b: b / 255 };
    }
    return null;
  }
  const rgbMatch = /^rgba?\(([^)]+)\)$/i.exec(s);
  if (rgbMatch) {
    const parts = rgbMatch[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const r = parseChannel(parts[0]);
    const g = parseChannel(parts[1]);
    const b = parseChannel(parts[2]);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : { r, g, b };
  }
  const p3Match = /^color\(\s*display-p3\s+([^)]+)\)$/i.exec(s);
  if (p3Match) {
    const parts = p3Match[1].split(/[\s/]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const r = parseFloat(parts[0]);
    const g = parseFloat(parts[1]);
    const b = parseFloat(parts[2]);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : { r, g, b };
  }
  return null;
}

/** Verbatim `96647` cssColor: interprets hex/rgb coordinates directly in `display-p3` gamut when supported */
export function cssColor(input: string): string {
  if (supportsCssP3 === undefined) {
    supportsCssP3 = typeof CSS !== 'undefined' && CSS.supports('color', 'color(display-p3 1 1 1)');
  }
  if (!supportsCssP3 || input.startsWith('url(') || input === 'none') return input;
  const rgb = parseCssRgb(input);
  if (!rgb) return input;
  const f = (v: number) => Number(v.toFixed(4));
  return `color(display-p3 ${f(rgb.r)} ${f(rgb.g)} ${f(rgb.b)})`;
}

/** Acquires a Display-P3 2D canvas context with graceful fallback to sRGB */
export function getP3Context2D(
  canvas: HTMLCanvasElement,
  options?: CanvasRenderingContext2DSettings
): CanvasRenderingContext2D {
  try {
    const ctx = canvas.getContext('2d', { ...options, colorSpace: 'display-p3' });
    if (ctx) return ctx;
  } catch {
    // Fallback to standard 2D context
  }
  return canvas.getContext('2d', options)!;
}
