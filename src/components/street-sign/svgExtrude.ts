import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * 1:1 Verbatim SVG-Path Extruder + Analytical Mitered `extrudeHull` + Mascot 3D Edge Clips (`ib` in `3_ifbp_bopq9q.js`)
 * - Solid plate uses `toCreasedNormals(40°)` so flat front sign faces preserve exact `(0, 0, 1)` normals with ZERO bevel bleeding!
 * - Outline hull uses verbatim `extrudeHull`: builds a zero-inflated base + `0.01`-inflated twin and computes exact analytical
 *   mitered `outlineOffset = (pos_inflated - pos_base) / 0.01`, eliminating ALL split-corner cracks and keeping uniform line width!
 */

const loader = new SVGLoader();

export const MASCOT_PLATE_SVG_PATH =
  'M716.765 210.094C760.89 133.702 871.158 133.702 915.283 210.094L1548.46 1306.29C1592.6 1382.71 1537.45 1478.25 1449.2 1478.25H182.846C94.5961 1478.25 39.4473 1382.71 83.5873 1306.29L716.765 210.094Z';

export const SOCIALS_PLATE_SVG_PATH =
  'M396.657 16.9496C411.729 5.93585 429.912 0 448.579 0H2267.35C2315.95 0 2355.35 39.3989 2355.35 88V615C2355.35 663.601 2315.95 703 2267.35 703H448.579C429.912 703 411.729 697.064 396.657 686.05L36.0785 422.55C-12.0262 387.397 -12.0262 315.603 36.0785 280.45L396.657 16.9496Z';

export const WORK_AHEAD_PLATE_SVG_PATH =
  'M24.5129 1052.82C-8.17103 999.553 -8.17094 932.446 24.513 879.182L515.403 79.1816C545.592 29.9839 599.169 -6.47642e-07 656.89 0L1656.59 1.12168e-05C1714.31 1.18644e-05 1767.89 29.9841 1798.08 79.1817L2288.97 879.182C2321.65 932.447 2321.65 999.554 2288.97 1052.82L1798.08 1852.82C1767.89 1902.02 1714.31 1932 1656.59 1932L656.89 1932C599.169 1932 545.592 1902.02 515.403 1852.82L24.5129 1052.82Z';

// Exact Mascot 3 straight edges for 3D mounting clips (`y.mascot.clips` in `1hgx7fe7_wcp5.js`)
export const MASCOT_CLIP_EDGES: [[number, number], [number, number]][] = [
  [[716.765, 210.094], [83.587, 1306.29]],
  [[915.283, 210.094], [1548.46, 1306.29]],
  [[182.846, 1478.25], [1449.2, 1478.25]],
];

/**
 * Attaches welded smooth-normal `outlineOffset` (`toCreasedNormals(geo, Math.PI)`) to any non-plate 3D geometry
 * (visors, clips, screws, tubes, collars, brackets, briefcase) so BackSide outlines NEVER crack at hard edges!
 */
export function attachSmoothOutlineOffset(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const posAttr = geo.getAttribute('position');
  const tmp = new THREE.BufferGeometry();
  tmp.setAttribute('position', posAttr.clone());
  if (geo.index) tmp.setIndex(geo.index.clone());
  const smoothed = toCreasedNormals(tmp, Math.PI);
  tmp.dispose();
  const smoothNormals = smoothed.getAttribute('normal');
  // `toCreasedNormals` returns non-indexed geometry if input was indexed; handle both cleanly!
  if (smoothNormals.count === posAttr.count) {
    geo.setAttribute('outlineOffset', smoothNormals.clone());
    smoothed.dispose();
    return geo;
  }
  // If `geo` was indexed, return non-indexed smoothed copy preserving UVs & original normals
  const out = geo.index ? geo.toNonIndexed() : geo;
  if (geo.index) geo.dispose();
  const outPos = out.getAttribute('position');
  const tmp2 = new THREE.BufferGeometry();
  tmp2.setAttribute('position', outPos.clone());
  const sm2 = toCreasedNormals(tmp2, Math.PI);
  tmp2.dispose();
  out.setAttribute('outlineOffset', sm2.getAttribute('normal').clone());
  sm2.dispose();
  return out;
}

/**
 * Verbatim `teki.gg` `extrudeHull` builder (`01b_extrudeHull.js`):
 * Extrudes `shapes` twice (inflate = 0 vs inflate = 0.01 world units) with identical bevel topology,
 * then computes exact analytical mitered `outlineOffset = (pos_inflated - pos_base) / 0.01`!
 */
function buildExtrudedPlateAndHull(
  shapes: THREE.Shape[],
  viewW: number,
  viewH: number,
  unitsPerPixel: number,
  depth: number,
  flipYFromSvg: boolean
): { geometry: THREE.BufferGeometry; hull: THREE.BufferGeometry; worldW: number; worldH: number } {
  const worldW = viewW * unitsPerPixel;
  const worldH = viewH * unitsPerPixel;
  const rawDepth = depth / unitsPerPixel;

  const transformGeo = (g: THREE.BufferGeometry) => {
    if (flipYFromSvg) {
      g.rotateX(Math.PI);
      g.translate(-viewW * 0.5, viewH * 0.5, 0);
    } else {
      g.translate(0, 0, -rawDepth);
    }
    g.scale(unitsPerPixel, unitsPerPixel, unitsPerPixel);
  };

  // 1. Solid plate geometry (`bevelEnabled: false`, verbatim `EXTRUDE_CURVE_SEGMENTS = 16`, `SMOOTH_ANGLE = 50°`)
  const rawSolid = new THREE.ExtrudeGeometry(shapes, {
    depth: rawDepth,
    curveSegments: 16,
    bevelEnabled: false,
  });
  transformGeo(rawSolid);
  const geometry = toCreasedNormals(rawSolid, THREE.MathUtils.degToRad(50));
  rawSolid.dispose();

  const pAttr = geometry.attributes.position;
  const uv = new Float32Array(pAttr.count * 2);
  for (let i = 0; i < pAttr.count; i++) {
    uv[i * 2] = pAttr.getX(i) / worldW + 0.5;
    uv[i * 2 + 1] = pAttr.getY(i) / worldH + 0.5;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.computeBoundingBox();

  // 2. Verbatim `extrudeHull` twin (`inflate = 0` vs `inflate = 0.01` world units, `bevelEnabled: true, bevelSegments: 1`)
  const INFLATE = 0.01;
  const rawBase = new THREE.ExtrudeGeometry(shapes, {
    depth: rawDepth,
    curveSegments: 16,
    bevelEnabled: true,
    bevelSize: 0,
    bevelThickness: 0,
    bevelOffset: 0,
    bevelSegments: 1,
  });
  const rawInf = new THREE.ExtrudeGeometry(shapes, {
    depth: rawDepth,
    curveSegments: 16,
    bevelEnabled: true,
    bevelSize: INFLATE / unitsPerPixel,
    bevelThickness: INFLATE / unitsPerPixel,
    bevelOffset: 0,
    bevelSegments: 1,
  });
  transformGeo(rawBase);
  transformGeo(rawInf);

  const baseArr = rawBase.getAttribute('position').array as Float32Array;
  const infArr = rawInf.getAttribute('position').array as Float32Array;
  const offsets = new Float32Array(baseArr.length);
  for (let i = 0; i < baseArr.length; i++) {
    offsets[i] = (infArr[i] - baseArr[i]) / INFLATE;
  }
  rawInf.dispose();
  rawBase.deleteAttribute('uv');
  rawBase.setAttribute('outlineOffset', new THREE.BufferAttribute(offsets, 3));
  rawBase.computeBoundingBox();

  return { geometry, hull: rawBase, worldW, worldH };
}

/**
 * Extrudes an exact SVG path string with crisp creased solid normals AND a seamless analytical mitered `hull`!
 * Front face sits at `z = 0`, back face sits at `z = -depth` (matching teki.gg `extrudePlate` + `extrudeHull`!).
 */
export function extrudeExactSvgPlate(
  pathD: string,
  viewW: number,
  viewH: number,
  unitsPerPixel: number,
  depth: number
): { geometry: THREE.BufferGeometry; hull: THREE.BufferGeometry; worldW: number; worldH: number } {
  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewW} ${viewH}"><path d="${pathD}" fill="#ffffff"/></svg>`;
  const parsed = loader.parse(svgMarkup);
  const shapes: THREE.Shape[] = [];
  for (const p of parsed.paths) {
    shapes.push(...SVGLoader.createShapes(p));
  }
  return buildExtrudedPlateAndHull(shapes, viewW, viewH, unitsPerPixel, depth, true);
}

/**
 * Extrudes a front-at-z=0, back-at-z=-depth rounded rectangle WITH a seamless analytical mitered `hull`!
 * Uses exact verbatim 4-arc `absarc` corners (`q()` `roundedRect` in `0ama8x0ralped.js`)!
 */
export function makeFrontZeroRoundedRectPair(
  w: number,
  h: number,
  r: number,
  depth: number
): { geometry: THREE.BufferGeometry; hull: THREE.BufferGeometry } {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const rr = Math.min(r, hw, hh);
  const s = new THREE.Shape();
  if (rr <= 0) {
    s.moveTo(-hw, -hh);
    s.lineTo(hw, -hh);
    s.lineTo(hw, hh);
    s.lineTo(-hw, hh);
    s.closePath();
  } else {
    s.moveTo(-hw + rr, -hh);
    s.lineTo(hw - rr, -hh);
    s.absarc(hw - rr, -hh + rr, rr, -Math.PI * 0.5, 0, false);
    s.lineTo(hw, hh - rr);
    s.absarc(hw - rr, hh - rr, rr, 0, Math.PI * 0.5, false);
    s.lineTo(-hw + rr, hh);
    s.absarc(-hw + rr, hh - rr, rr, Math.PI * 0.5, Math.PI, false);
    s.lineTo(-hw, -hh + rr);
    s.absarc(-hw + rr, -hh + rr, rr, Math.PI, Math.PI * 1.5, false);
  }

  // Use unitsPerPixel = 1 directly in world space!
  const { geometry, hull } = buildExtrudedPlateAndHull([s], w, h, 1, depth, false);
  return { geometry, hull };
}

/**
 * Verbatim `ib` Mascot 3D White Edge Mounting Clips (`iy = { along:[0.5], length:250, reach:34, band:9, gap:7, bend:26, bevel:2 }`)
 */
export function buildMascotEdgeClips(
  viewW: number,
  viewH: number,
  unitsPerPixel: number,
  thickness: number
): THREE.BufferGeometry {
  const length = 250;
  const reach = 34;
  const band = 9;
  const gap = 7;
  const bend = 26;
  const bevel = 2;

  const m = -gap - band;
  const g = thickness / unitsPerPixel + gap + band;
  const v = gap + band;
  const w = Math.max(1, bend - band);

  const shape = new THREE.Shape()
    .moveTo(m, -reach)
    .lineTo(m, v - bend)
    .absarc(m + bend, v - bend, bend, Math.PI, Math.PI / 2, true)
    .lineTo(g - bend, v)
    .absarc(g - bend, v - bend, bend, Math.PI / 2, 0, true)
    .lineTo(g, -reach)
    .lineTo(g - band, -reach)
    .lineTo(g - band, gap - w)
    .absarc(g - band - w, gap - w, w, 0, Math.PI / 2, false)
    .lineTo(m + band + w, gap)
    .absarc(m + band + w, gap - w, w, Math.PI / 2, Math.PI, false)
    .lineTo(m + band, -reach);

  const rawClip = new THREE.ExtrudeGeometry(shape, {
    depth: length - 2 * bevel,
    curveSegments: 14,
    bevelSegments: 3,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelOffset: -bevel,
  });
  rawClip.translate(0, 0, bevel - length / 2);
  rawClip.rotateY(Math.PI / 2);
  const baseClip = toCreasedNormals(rawClip, 1.0);
  rawClip.dispose();

  const center = new THREE.Vector2();
  for (const [a, b] of MASCOT_CLIP_EDGES) {
    center.x += (a[0] + b[0]) * 0.5;
    center.y += (a[1] + b[1]) * 0.5;
  }
  center.divideScalar(MASCOT_CLIP_EDGES.length);

  const parts: THREE.BufferGeometry[] = [];
  for (const [pA, pB] of MASCOT_CLIP_EDGES) {
    const a = new THREE.Vector2(pA[0], pA[1]);
    const dir = new THREE.Vector2(pB[0] - pA[0], pB[1] - pA[1]);
    const n = new THREE.Vector2(dir.y, -dir.x).normalize();
    const mid = a.clone().addScaledVector(dir, 0.5);
    if (n.dot(mid.clone().sub(center)) < 0) n.negate();
    const rotZ = Math.atan2(-n.y, n.x) - Math.PI / 2;
    const part = baseClip.clone();
    part.rotateZ(rotZ);
    part.translate(mid.x - viewW * 0.5, viewH * 0.5 - mid.y, 0);
    parts.push(part);
  }
  baseClip.dispose();

  const merged = mergeGeometries(parts, false);
  for (const pt of parts) pt.dispose();
  merged.scale(unitsPerPixel, unitsPerPixel, unitsPerPixel);
  return attachSmoothOutlineOffset(merged);
}

/**
 * Exact 2D Convex Hull & Point-in-Convex-Polygon test (`u6` & `u4` in `3_ifbp_bopq9q.js`)
 */
export interface Pt2 {
  x: number;
  y: number;
}

export function buildConvexHull(points: Pt2[]): Pt2[] {
  if (points.length <= 3) return points;
  const pts = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  const cross = (o: Pt2, a: Pt2, b: Pt2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: Pt2[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Pt2[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

export function pointInConvexHull(hull: Pt2[], px: number, py: number): boolean {
  const n = hull.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % n];
    const c = (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
    if (c < -0.5) return false;
  }
  return true;
}
